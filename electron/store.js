// 配置存储：连接、仓库书签、已知主机指纹。敏感信息使用系统加密 (safeStorage)。
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app, safeStorage } = require('electron');

let cache = null;

function file() {
  return path.join(app.getPath('userData'), 'inkgit-config.json');
}

function load() {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(file(), 'utf8'));
  } catch {
    cache = {};
  }
  cache.connections = cache.connections || [];
  cache.knownHosts = cache.knownHosts || {};
  if (!cache.connections.find((c) => c.id === 'local')) {
    cache.connections.unshift({ id: 'local', type: 'local', name: '本机', repos: [] });
  }
  return cache;
}

function save() {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(cache, null, 2));
}

function encrypt(s) {
  if (!s) return '';
  if (safeStorage.isEncryptionAvailable()) return 'enc:' + safeStorage.encryptString(s).toString('base64');
  return 'plain:' + Buffer.from(s, 'utf8').toString('base64');
}

function decrypt(s) {
  if (!s) return '';
  try {
    if (s.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(s.slice(4), 'base64'));
    if (s.startsWith('plain:')) return Buffer.from(s.slice(6), 'base64').toString('utf8');
  } catch {
    return '';
  }
  return s;
}

function publicView() {
  return load().connections.map((c) => {
    const { password, passphrase, ...rest } = c;
    return { ...rest, repos: c.repos || [], hasPassword: !!password, hasPassphrase: !!passphrase };
  });
}

function getConnection(id) {
  return load().connections.find((c) => c.id === id);
}

function getConnectionSecrets(id) {
  const c = getConnection(id);
  if (!c) return null;
  return { ...c, password: decrypt(c.password), passphrase: decrypt(c.passphrase) };
}

// 用于“测试连接”：表单中未填写的密码沿用已保存的值
function resolveSecrets(input) {
  const base = input.id ? getConnectionSecrets(input.id) || {} : {};
  const merged = { ...base, ...input };
  if (!input.password) merged.password = base.password || '';
  if (!input.passphrase) merged.passphrase = base.passphrase || '';
  return merged;
}

const FIELDS = ['name', 'host', 'port', 'username', 'authType', 'privateKeyPath', 'agentPath'];

function saveConnection(input) {
  const data = load();
  let c = input.id && data.connections.find((x) => x.id === input.id);
  if (!c) {
    c = { id: crypto.randomUUID(), type: 'ssh', repos: [] };
    data.connections.push(c);
  }
  for (const f of FIELDS) if (input[f] !== undefined) c[f] = input[f];
  if (input.password) c.password = encrypt(input.password);
  if (input.passphrase) c.passphrase = encrypt(input.passphrase);
  if (c.authType !== 'password') delete c.password;
  if (c.authType !== 'key') delete c.passphrase;
  save();
  return c.id;
}

function deleteConnection(id) {
  if (id === 'local') throw new Error('不能删除本机连接');
  const data = load();
  data.connections = data.connections.filter((c) => c.id !== id);
  save();
}

function addRepo(connId, repo) {
  const c = getConnection(connId);
  if (!c) throw new Error('连接不存在');
  c.repos = c.repos || [];
  let r = c.repos.find((x) => x.path === repo.path);
  if (!r) {
    r = { id: crypto.randomUUID(), name: repo.name, path: repo.path };
    c.repos.push(r);
    save();
  }
  return r;
}

function removeRepo(connId, repoId) {
  const c = getConnection(connId);
  if (!c) return;
  c.repos = (c.repos || []).filter((r) => r.id !== repoId);
  save();
}

function getHostKey(id) {
  return load().knownHosts[id];
}

function setHostKey(id, fp) {
  load().knownHosts[id] = fp;
  save();
}

module.exports = {
  publicView,
  getConnection,
  getConnectionSecrets,
  resolveSecrets,
  saveConnection,
  deleteConnection,
  addRepo,
  removeRepo,
  getHostKey,
  setHostKey,
};
