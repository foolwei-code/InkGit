// 命令执行器：本地 (child_process) 与远程 (SSH)。上层 git 逻辑对两者一视同仁。
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

const GIT_BASE = [
  '-c', 'core.quotepath=false',
  '-c', 'color.ui=false',
  '-c', 'core.pager=cat',
  '-c', 'i18n.logOutputEncoding=utf-8',
];

function shQuote(s) {
  s = String(s);
  if (s !== '' && /^[A-Za-z0-9_\-.,/:=@%+]+$/.test(s)) return s;
  return "'" + s.replace(/'/g, "'\\''") + "'";
}

// 远程路径，支持 ~ 展开
function remotePath(p) {
  if (p === '~') return '"$HOME"';
  if (p.startsWith('~/')) return '"$HOME"/' + shQuote(p.slice(2));
  return shQuote(p);
}

function expandHome(p) {
  if (!p) return p;
  if (p === '~' || p.startsWith('~/') || p.startsWith('~\\')) return os.homedir() + p.slice(1);
  return p;
}

class Semaphore {
  constructor(n) { this.n = n; this.q = []; }
  async acquire() {
    if (this.n > 0) { this.n--; return; }
    await new Promise((r) => this.q.push(r));
  }
  release() {
    const r = this.q.shift();
    if (r) r(); else this.n++;
  }
}

class LocalExecutor {
  get kind() { return 'local'; }

  git(args, { cwd, input } = {}) {
    return new Promise((resolve, reject) => {
      if (cwd && !fs.existsSync(cwd)) return reject(new Error(`目录不存在：${cwd}`));
      const p = spawn('git', [...GIT_BASE, ...args], {
        cwd,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
        windowsHide: true,
      });
      const out = [], err = [];
      p.stdout.on('data', (d) => out.push(d));
      p.stderr.on('data', (d) => err.push(d));
      p.on('error', (e) => reject(e.code === 'ENOENT' ? new Error('未找到 git，请先安装 Git 并加入 PATH') : e));
      p.on('close', (code) => resolve({
        code,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
      }));
      if (input != null) p.stdin.end(input); else p.stdin.end();
    });
  }

  close() {}
}

class SshExecutor {
  constructor(cfg) {
    this.cfg = cfg;
    this.client = null;
    this.ready = null;
    this.sem = new Semaphore(6); // OpenSSH 默认 MaxSessions=10
  }

  get kind() { return 'ssh'; }

  connect() {
    if (this.ready) return this.ready;
    const { Client } = require('ssh2');
    const store = require('./store');
    const cfg = this.cfg;
    this.ready = new Promise((resolve, reject) => {
      const c = new Client();
      let hostKeyError = null;
      const port = Number(cfg.port) || 22;
      const opts = {
        host: cfg.host,
        port,
        username: cfg.username,
        readyTimeout: 20000,
        keepaliveInterval: 15000,
        keepaliveCountMax: 4,
        hostVerifier: (key) => {
          const fp = 'SHA256:' + crypto.createHash('sha256').update(key).digest('base64');
          const id = `${cfg.host}:${port}`;
          const known = store.getHostKey(id);
          if (!known) { store.setHostKey(id, fp); return true; }
          if (known !== fp) {
            hostKeyError = `主机密钥已变化！可能存在中间人攻击。\n已保存：${known}\n当前：${fp}`;
            return false;
          }
          return true;
        },
      };
      try {
        if (cfg.authType === 'key') {
          opts.privateKey = fs.readFileSync(expandHome(cfg.privateKeyPath));
          if (cfg.passphrase) opts.passphrase = cfg.passphrase;
        } else if (cfg.authType === 'agent') {
          opts.agent = cfg.agentPath ||
            (process.platform === 'win32' ? '\\\\.\\pipe\\openssh-ssh-agent' : process.env.SSH_AUTH_SOCK);
        } else {
          opts.password = cfg.password;
          opts.tryKeyboard = true;
        }
      } catch (e) {
        this.ready = null;
        return reject(new Error('读取私钥失败：' + e.message));
      }
      c.on('keyboard-interactive', (_n, _i, _l, prompts, finish) => finish(prompts.map(() => cfg.password || '')));
      c.on('ready', () => { this.client = c; resolve(c); });
      c.on('error', (err) => {
        this.ready = null;
        this.client = null;
        let msg = hostKeyError || err.message;
        if (/authentication methods failed/i.test(msg)) msg = 'SSH 认证失败，请检查用户名、密码或密钥';
        reject(new Error(msg));
      });
      c.on('close', () => { this.ready = null; this.client = null; });
      c.connect(opts);
    });
    return this.ready;
  }

  async exec(command, { input } = {}) {
    const c = await this.connect();
    await this.sem.acquire();
    try {
      return await new Promise((resolve, reject) => {
        c.exec(command, (err, stream) => {
          if (err) { this.ready = null; return reject(err); }
          const out = [], errb = [];
          let exitCode = null;
          stream.on('data', (d) => out.push(d));
          stream.stderr.on('data', (d) => errb.push(d));
          stream.on('exit', (code) => { exitCode = code; });
          stream.on('close', (code) => {
            let stderr = Buffer.concat(errb).toString('utf8');
            const finalCode = exitCode ?? code ?? -1;
            if (finalCode === -1 && !stderr) stderr = 'SSH 连接已断开';
            resolve({ code: finalCode, stdout: Buffer.concat(out).toString('utf8'), stderr });
          });
          if (input != null) stream.end(input); else stream.end();
        });
      });
    } finally {
      this.sem.release();
    }
  }

  // 统一用 sh 执行，兼容 fish/csh 等登录 shell
  sh(script, opts) {
    return this.exec('sh -c ' + shQuote(script), opts);
  }

  git(args, { cwd, input } = {}) {
    const cmd = `${cwd ? `cd ${remotePath(cwd)} && ` : ''}GIT_TERMINAL_PROMPT=0 GIT_PAGER=cat git ${[...GIT_BASE, ...args].map(shQuote).join(' ')}`;
    return this.sh(cmd, { input });
  }

  async listDir(p) {
    const target = p && p.trim() ? p.trim() : '~';
    const script = `cd ${remotePath(target)} && pwd && for f in .* *; do ` +
      `if [ -d "$f" ] && [ "$f" != "." ] && [ "$f" != ".." ]; then ` +
      `if [ -e "$f/.git" ]; then echo "G:$f"; else echo "D:$f"; fi; fi; done`;
    const r = await this.sh(script);
    if (r.code !== 0) throw new Error(r.stderr.trim() || '无法读取目录');
    const lines = r.stdout.split('\n').filter(Boolean);
    const cwd = lines.shift();
    const entries = lines
      .map((l) => ({ name: l.slice(2), isRepo: l[0] === 'G' }))
      .sort((a, b) => (a.name.startsWith('.') - b.name.startsWith('.')) || (b.isRepo - a.isRepo) || a.name.localeCompare(b.name));
    return { path: cwd, entries };
  }

  close() {
    try { this.client?.end(); } catch { /* ignore */ }
    this.client = null;
    this.ready = null;
  }
}

const local = new LocalExecutor();
const pool = new Map();

function get(connId) {
  if (connId === 'local') return local;
  let e = pool.get(connId);
  if (!e) {
    const cfg = require('./store').getConnectionSecrets(connId);
    if (!cfg) throw new Error('连接不存在或已被删除');
    e = new SshExecutor(cfg);
    pool.set(connId, e);
  }
  return e;
}

function reset(connId) {
  const e = pool.get(connId);
  if (e) { e.close(); pool.delete(connId); }
}

function closeAll() {
  for (const e of pool.values()) e.close();
  pool.clear();
}

module.exports = { LocalExecutor, SshExecutor, get, reset, closeAll, shQuote };
