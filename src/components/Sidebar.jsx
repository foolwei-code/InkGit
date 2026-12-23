import React, { useState } from 'react';
import Icon from '../icons.jsx';
import { useUI } from '../ui.jsx';

export default function Sidebar({ connections, activeKey, onOpen, onNewConn, onEditConn, onDeleteConn, onAddRepo, onRemoveRepo, onDisconnect }) {
  const ui = useUI();
  const [collapsed, setCollapsed] = useState({});

  return (
    <div className="sidebar">
      <div className="sidebar-header">
        <span className="brand">InkGit</span>
        <button className="icon-btn" title="新建 SSH 连接" onClick={onNewConn}><Icon name="plus" /></button>
      </div>
      <div className="sidebar-body">
        {connections.map((c) => {
          const open = !collapsed[c.id];
          const ssh = c.type === 'ssh';
          return (
            <div key={c.id} className="conn">
              <div className="conn-row"
                onClick={() => setCollapsed((s) => ({ ...s, [c.id]: open }))}
                onContextMenu={(e) => ui.showMenu(e, [
                  { label: '添加仓库…', onClick: () => onAddRepo(c) },
                  ssh && { label: '编辑连接…', onClick: () => onEditConn(c) },
                  ssh && { label: '断开连接', onClick: () => onDisconnect(c) },
                  ssh && '-',
                  ssh && { label: '删除连接', danger: true, onClick: () => onDeleteConn(c) },
                ])}>
                <Icon name={open ? 'chevron-down' : 'chevron-right'} size={12} />
                <Icon name={ssh ? 'server' : 'monitor'} size={14} className={ssh ? 'conn-icon ssh' : 'conn-icon'} />
                <div className="conn-name">
                  <div>{c.name}</div>
                  {ssh && <small>{c.username}@{c.host}{c.port && Number(c.port) !== 22 ? ':' + c.port : ''}</small>}
                </div>
                <button className="icon-btn hover-show" title="添加仓库" onClick={(e) => { e.stopPropagation(); onAddRepo(c); }}>
                  <Icon name="plus" size={13} />
                </button>
              </div>
              {open && (
                <div className="repo-list">
                  {c.repos.length === 0 && <div className="empty-hint" onClick={() => onAddRepo(c)}>+ 添加仓库</div>}
                  {c.repos.map((r) => {
                    const key = c.id + '::' + r.path;
                    return (
                      <div key={r.id} className={'repo-row' + (activeKey === key ? ' active' : '')} title={r.path}
                        onClick={() => onOpen(c, r)}
                        onContextMenu={(e) => ui.showMenu(e, [
                          { label: '打开', onClick: () => onOpen(c, r) },
                          { label: '复制路径', onClick: () => navigator.clipboard.writeText(r.path) },
                          '-',
                          { label: '从列表中移除', danger: true, onClick: () => onRemoveRepo(c, r) },
                        ])}>
                        <Icon name="repo" size={13} />
                        <div className="repo-name">
                          <div>{r.name}</div>
                          <small>{r.path}</small>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="sidebar-footer">
        <button className="btn block" onClick={onNewConn}><Icon name="server" size={14} /> 新建 SSH 连接</button>
      </div>
    </div>
  );
}
