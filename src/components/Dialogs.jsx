import React, { useState, useEffect } from 'react';
import Icon from '../icons.jsx';
import { Modal, useUI } from '../ui.jsx';
import { call } from '../api.js';

export function ConnectionDialog({ initial, close }) {
  const ui = useUI();
  const [f, setF] = useState(() => ({
    id: initial?.id,
    name: initial?.name || '',
    host: initial?.host || '',
    port: initial?.port || 22,
    username: initial?.username || '',
    authType: initial?.authType || 'password',
    password: '',
    privateKeyPath: initial?.privateKeyPath || '',
    passphrase: '',
    agentPath: initial?.agentPath || '',
  }));
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState(null);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const valid = f.host.trim() && f.username.trim() && (f.authType !== 'key' || f.privateKeyPath.trim());
  const payload = () => ({
    ...f,
    name: f.name.trim() || `${f.username.trim()}@${f.host.trim()}`,
    host: f.host.trim(),
    username: f.username.trim(),
    port: Number(f.port) || 22,
  });

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      setResult({ ok: true, msg: '连接成功！服务器 ' + (await call('conn:test', payload())) });
    } catch (e) {
      setResult({ ok: false, msg: e.message });
    } finally {
      setTesting(false);
    }
  };
  const save = async () => {
    try { close(await call('config:saveConnection', payload())); } catch (e) { ui.toast(e.message, 'error'); }
  };

  return (
    <Modal
      title={initial ? '编辑 SSH 连接' : '新建 SSH 连接'}
      width={520}
      onClose={() => close(null)}
      footer={<>
        <button className="btn" style={{ marginRight: 'auto' }} disabled={!valid || testing} onClick={test}>{testing ? '测试中…' : '测试连接'}</button>
        <button className="btn" onClick={() => close(null)}>取消</button>
        <button className="btn primary" disabled={!valid} onClick={save}>保存</button>
      </>}
    >
      <div className="form">
        <label className="field"><span>名称</span><input value={f.name} onChange={set('name')} placeholder="例如：开发服务器（留空则使用 用户名@主机）" autoFocus /></label>
        <div className="row">
          <label className="field grow"><span>主机</span><input value={f.host} onChange={set('host')} placeholder="192.168.1.10 或 example.com" spellCheck={false} /></label>
          <label className="field" style={{ width: 100 }}><span>端口</span><input type="number" value={f.port} onChange={set('port')} /></label>
        </div>
        <label className="field"><span>用户名</span><input value={f.username} onChange={set('username')} placeholder="root" spellCheck={false} /></label>
        <label className="field">
          <span>认证方式</span>
          <select value={f.authType} onChange={set('authType')}>
            <option value="password">密码</option>
            <option value="key">私钥文件</option>
            <option value="agent">SSH Agent</option>
          </select>
        </label>
        {f.authType === 'password' && (
          <label className="field"><span>密码</span>
            <input type="password" value={f.password} onChange={set('password')} placeholder={initial?.hasPassword ? '（已保存，留空则保持不变）' : ''} />
          </label>
        )}
        {f.authType === 'key' && <>
          <div className="field"><span>私钥文件</span>
            <div className="row">
              <input className="grow" value={f.privateKeyPath} onChange={set('privateKeyPath')} placeholder="~/.ssh/id_ed25519" spellCheck={false} />
              <button type="button" className="btn" onClick={async () => { const p = await call('fs:pickFile'); if (p) setF((s) => ({ ...s, privateKeyPath: p })); }}>浏览…</button>
            </div>
          </div>
          <label className="field"><span>私钥密码（可选）</span>
            <input type="password" value={f.passphrase} onChange={set('passphrase')} placeholder={initial?.hasPassphrase ? '（已保存，留空则保持不变）' : ''} />
          </label>
        </>}
        {f.authType === 'agent' && (
          <label className="field"><span>Agent 地址（可选）</span>
            <input value={f.agentPath} onChange={set('agentPath')} spellCheck={false}
              placeholder={window.inkgit.platform === 'win32' ? '默认 \\\\.\\pipe\\openssh-ssh-agent；填 pageant 使用 Pageant' : '默认 $SSH_AUTH_SOCK'} />
          </label>
        )}
        <small className="muted">密码等敏感信息使用系统加密存储在本机。首次连接时会记录服务器指纹，之后若指纹变化将拒绝连接。</small>
        {result && <div className={'test-result ' + (result.ok ? 'ok' : 'fail')}>{result.msg}</div>}
      </div>
    </Modal>
  );
}

function RemoteBrowser({ connId, onSelect }) {
  const [cwd, setCwd] = useState('');
  const [input, setInput] = useState('');
  const [entries, setEntries] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(null);

  const load = async (p) => {
    setLoading(true);
    setErr(null);
    try {
      const r = await call('fs:listRemote', connId, p);
      setCwd(r.path);
      setInput(r.path);
      setEntries(r.entries);
      setSelected(null);
      onSelect(r.path);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load('~'); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const join = (name) => (cwd === '/' ? '' : cwd) + '/' + name;
  const up = () => load(cwd.replace(/\/[^/]+\/?$/, '') || '/');

  return (
    <div className="remote-browser">
      <div className="rb-bar">
        <button className="icon-btn" title="上级目录" onClick={up} disabled={!cwd || cwd === '/'}><Icon name="up" size={14} /></button>
        <input value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); load(input); } }} />
        <button className="btn small" onClick={() => load(input)}>前往</button>
      </div>
      <div className="rb-list">
        {loading ? <div className="muted pad">正在连接服务器…</div>
          : err ? <div className="error pad">{err}</div>
            : entries.length === 0 ? <div className="muted pad">（没有子目录）</div>
              : entries.map((e) => (
                <div key={e.name} className={'rb-item' + (e.isRepo ? ' repo' : '') + (selected === e.name ? ' selected' : '')}
                  onClick={() => { setSelected(e.name); onSelect(join(e.name)); }}
                  onDoubleClick={() => load(join(e.name))}>
                  <Icon name={e.isRepo ? 'repo' : 'folder'} size={14} />
                  <span>{e.name}</span>
                  {e.isRepo && <span className="badge">git</span>}
                </div>
              ))}
      </div>
      <small className="muted">单击选择，双击进入目录。带 git 标记的是 Git 仓库。</small>
    </div>
  );
}

export function AddRepoDialog({ conn, close }) {
  const isLocal = conn.type === 'local';
  const [mode, setMode] = useState('open');
  const [path, setPath] = useState('');
  const [url, setUrl] = useState('');
  const [parent, setParent] = useState('');
  const [dir, setDir] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const onUrl = (v) => {
    setUrl(v);
    const m = /([^/:\\]+?)(\.git)?\/?$/.exec(v.trim());
    if (m) setDir(m[1]);
  };
  const addPath = async (p) => {
    const top = await call('repo:validate', conn.id, p);
    const name = top.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
    return call('config:addRepo', conn.id, { name, path: top });
  };
  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      if (mode === 'open') close(await addPath(path.trim()));
      else close(await addPath(await call('repo:clone', conn.id, parent.trim(), url.trim(), dir.trim())));
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  };
  const valid = mode === 'open' ? path.trim() : url.trim() && parent.trim() && dir.trim();

  return (
    <Modal
      title={`添加仓库 — ${conn.name}`}
      width={600}
      onClose={() => close(null)}
      footer={<>
        <button className="btn" onClick={() => close(null)}>取消</button>
        <button className="btn primary" disabled={!valid || busy} onClick={submit}>
          {busy ? (mode === 'open' ? '验证中…' : '克隆中…') : (mode === 'open' ? '添加' : '克隆')}
        </button>
      </>}
    >
      <div className="seg">
        <button className={mode === 'open' ? 'active' : ''} onClick={() => setMode('open')}>打开已有仓库</button>
        <button className={mode === 'clone' ? 'active' : ''} onClick={() => setMode('clone')}>克隆仓库</button>
      </div>
      <div className="form">
        {mode === 'open' ? <>
          <div className="field"><span>仓库路径{isLocal ? '' : '（服务器上的路径）'}</span>
            <div className="row">
              <input className="grow" value={path} onChange={(e) => setPath(e.target.value)} spellCheck={false}
                placeholder={isLocal ? 'D:\\projects\\my-repo' : '/home/user/my-repo'} />
              {isLocal && <button className="btn" onClick={async () => { const p = await call('fs:pickDirectory'); if (p) setPath(p); }}>浏览…</button>}
            </div>
          </div>
          {!isLocal && <RemoteBrowser connId={conn.id} onSelect={setPath} />}
        </> : <>
          <label className="field"><span>仓库地址</span>
            <input value={url} onChange={(e) => onUrl(e.target.value)} placeholder="https://github.com/user/repo.git 或 git@host:user/repo.git" spellCheck={false} autoFocus />
          </label>
          {!isLocal && <small className="muted">克隆在服务器上执行，使用服务器自身的凭据（SSH 密钥 / 凭据助手）。</small>}
          <div className="field"><span>克隆到目录（父目录）</span>
            <div className="row">
              <input className="grow" value={parent} onChange={(e) => setParent(e.target.value)} spellCheck={false} />
              {isLocal && <button className="btn" onClick={async () => { const p = await call('fs:pickDirectory'); if (p) setParent(p); }}>浏览…</button>}
            </div>
          </div>
          {!isLocal && <RemoteBrowser connId={conn.id} onSelect={setParent} />}
          <label className="field"><span>文件夹名称</span><input value={dir} onChange={(e) => setDir(e.target.value)} spellCheck={false} /></label>
        </>}
        {err && <div className="test-result fail">{err}</div>}
      </div>
    </Modal>
  );
}
