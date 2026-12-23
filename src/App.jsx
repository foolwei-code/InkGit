import React, { useState, useEffect, useCallback } from 'react';
import Icon from './icons.jsx';
import { UIProvider, useUI } from './ui.jsx';
import { call } from './api.js';
import Sidebar from './components/Sidebar.jsx';
import RepoView from './components/RepoView.jsx';
import { ConnectionDialog, AddRepoDialog } from './components/Dialogs.jsx';

export default function App() {
  return <UIProvider><Main /></UIProvider>;
}

function loadTabs() {
  try { return JSON.parse(localStorage.getItem('inkgit.tabs')) || []; } catch { return []; }
}

function Main() {
  const ui = useUI();
  const [connections, setConnections] = useState([]);
  const [tabs, setTabs] = useState(loadTabs);
  const [active, setActive] = useState(() => localStorage.getItem('inkgit.active'));

  const reload = useCallback(async () => {
    try { setConnections(await call('config:list')); } catch (e) { ui.toast(e.message, 'error'); }
  }, [ui]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    localStorage.setItem('inkgit.tabs', JSON.stringify(tabs));
    if (active) localStorage.setItem('inkgit.active', active);
  }, [tabs, active]);

  const open = (c, r) => {
    const key = c.id + '::' + r.path;
    setTabs((t) => (t.some((x) => x.key === key) ? t : [...t, { key, connId: c.id, connName: c.name, path: r.path, name: r.name }]));
    setActive(key);
  };
  const closeTab = (key) => {
    setTabs((t) => {
      const i = t.findIndex((x) => x.key === key);
      const nt = t.filter((x) => x.key !== key);
      if (active === key) setActive(nt[Math.min(i, nt.length - 1)]?.key || null);
      return nt;
    });
  };

  const newConn = async () => {
    const id = await ui.custom((close) => <ConnectionDialog close={close} />);
    if (!id) return;
    await reload();
    ui.toast('连接已保存。点击连接旁的 + 添加服务器上的仓库', 'success');
  };
  const editConn = async (c) => {
    const id = await ui.custom((close) => <ConnectionDialog close={close} initial={c} />);
    if (id) reload();
  };
  const deleteConn = async (c) => {
    if (!(await ui.confirm(`确定删除连接“${c.name}”吗？（不会删除服务器上的任何文件）`, { danger: true, okText: '删除' }))) return;
    await call('config:deleteConnection', c.id);
    setTabs((t) => t.filter((x) => x.connId !== c.id));
    reload();
  };
  const addRepo = async (c) => {
    const repo = await ui.custom((close) => <AddRepoDialog conn={c} close={close} />);
    if (!repo) return;
    await reload();
    open(c, repo);
  };
  const removeRepo = async (c, r) => {
    if (!(await ui.confirm(`从列表中移除“${r.name}”？（不会删除任何文件）`, { okText: '移除' }))) return;
    await call('config:removeRepo', c.id, r.id);
    closeTab(c.id + '::' + r.path);
    reload();
  };
  const disconnect = async (c) => {
    await call('conn:disconnect', c.id);
    ui.toast('已断开 ' + c.name);
  };

  const activeKey = tabs.some((t) => t.key === active) ? active : tabs[0]?.key;
  const localConn = connections.find((c) => c.id === 'local');

  return (
    <div className="app">
      <Sidebar connections={connections} activeKey={activeKey} onOpen={open}
        onNewConn={newConn} onEditConn={editConn} onDeleteConn={deleteConn}
        onAddRepo={addRepo} onRemoveRepo={removeRepo} onDisconnect={disconnect} />
      <div className="main">
        {tabs.length > 0 && (
          <div className="tabbar">
            {tabs.map((t) => (
              <div key={t.key} className={'tab' + (t.key === activeKey ? ' active' : '')} title={`${t.connName}: ${t.path}`}
                onClick={() => setActive(t.key)}
                onMouseDown={(e) => { if (e.button === 1) { e.preventDefault(); closeTab(t.key); } }}>
                <Icon name={t.connId === 'local' ? 'monitor' : 'server'} size={12} />
                <span>{t.name}</span>
                {t.connId !== 'local' && <small className="muted">@{t.connName}</small>}
                <button className="tab-close" onClick={(e) => { e.stopPropagation(); closeTab(t.key); }}><Icon name="x" size={11} /></button>
              </div>
            ))}
          </div>
        )}
        <div className="tab-content">
          {tabs.length === 0 ? (
            <div className="welcome">
              <div className="welcome-logo">Ink<span>Git</span></div>
              <p>一个支持 SSH 远程仓库的 Git 图形化管理工具</p>
              <div className="welcome-actions">
                <button className="btn primary big" onClick={newConn}><Icon name="server" /> 新建 SSH 连接</button>
                {localConn && <button className="btn big" onClick={() => addRepo(localConn)}><Icon name="monitor" /> 添加本地仓库</button>}
              </div>
              <ol className="welcome-steps">
                <li>新建 SSH 连接（密码 / 私钥 / SSH Agent）</li>
                <li>在连接下添加服务器上的仓库，或直接在服务器上克隆</li>
                <li>像在本地一样查看历史、暂存、提交、分支、合并、推送、拉取</li>
              </ol>
            </div>
          ) : tabs.map((t) => (
            <div key={t.key} className="tab-pane" style={{ display: t.key === activeKey ? 'flex' : 'none' }}>
              <RepoView tab={t} active={t.key === activeKey} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
