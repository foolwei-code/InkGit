import React, { useState, useEffect, useCallback, useRef } from 'react';
import Icon from '../icons.jsx';
import { useUI } from '../ui.jsx';
import { git } from '../api.js';
import { useRepoActions } from '../actions.js';
import HistoryView from './HistoryView.jsx';
import StatusView from './StatusView.jsx';
import DiffView from './DiffView.jsx';

function ToolBtn({ icon, label, onClick, badge, disabled }) {
  return (
    <button className="tool-btn" onClick={onClick} disabled={disabled}>
      <span className="tool-icon"><Icon name={icon} size={20} />{badge ? <span className="tool-badge">{badge}</span> : null}</span>
      <span>{label}</span>
    </button>
  );
}

function Section({ title, count, open, onToggle, children, icon }) {
  return (
    <div className="ref-section">
      <div className="ref-section-head" onClick={onToggle}>
        <Icon name={open ? 'chevron-down' : 'chevron-right'} size={11} />
        <Icon name={icon} size={13} />
        <span>{title}</span>
        {count != null && <span className="count">{count}</span>}
      </div>
      {open && <div className="ref-section-body">{children}</div>}
    </div>
  );
}

function RefsPanel({ refs, status, stashes, view, setView, actions, onJump }) {
  const ui = useUI();
  const [open, setOpen] = useState({ branches: true, tags: false, remotes: true, stashes: true });
  const toggle = (k) => () => setOpen((s) => ({ ...s, [k]: !s[k] }));
  const changes = status ? status.staged.length + status.unstaged.length : 0;
  const remoteGroups = {};
  for (const r of refs.remotes) (remoteGroups[r.remote] = remoteGroups[r.remote] || []).push(r);
  const go = (hash) => { setView('history'); onJump(hash); };

  return (
    <div className="refs-panel">
      <div className="ref-section">
        <div className="ref-section-title">工作区</div>
        <div className={'ref-item nav' + (view === 'status' ? ' active' : '')} onClick={() => setView('status')}>
          <Icon name="file" size={13} /> 文件状态 {changes > 0 && <span className="count accent">{changes}</span>}
        </div>
        <div className={'ref-item nav' + (view === 'history' ? ' active' : '')} onClick={() => setView('history')}>
          <Icon name="clock" size={13} /> 历史
        </div>
      </div>

      <Section title="分支" icon="git-branch" count={refs.branches.length} open={open.branches} onToggle={toggle('branches')}>
        {refs.detached && <div className="ref-item current" title="分离 HEAD">● HEAD ({refs.detached})</div>}
        {refs.branches.map((b) => (
          <div key={b.name} className={'ref-item' + (b.current ? ' current' : '')} title={b.upstream ? `跟踪 ${b.upstream}` : '无上游分支'}
            onClick={() => go(b.hash)}
            onDoubleClick={() => !b.current && actions.checkoutBranch(b.name)}
            onContextMenu={(e) => ui.showMenu(e, [
              { label: `检出 ${b.name}`, disabled: b.current, onClick: () => actions.checkoutBranch(b.name) },
              { label: `将 ${b.name} 合并到当前分支`, disabled: b.current, onClick: () => actions.merge(b.name) },
              { label: `将当前分支变基到 ${b.name}`, disabled: b.current, onClick: () => actions.rebase(b.name) },
              '-',
              { label: '从此分支新建分支…', onClick: () => actions.newBranch(b.name) },
              { label: '推送到远程', onClick: () => actions.pushBranch(b) },
              '-',
              { label: `删除 ${b.name}…`, danger: true, disabled: b.current, onClick: () => actions.deleteBranch(b.name) },
            ])}>
            <span className="ref-dot">{b.current ? '●' : ''}</span>
            <span className="ref-name">{b.name}</span>
            {b.ahead > 0 && <span className="ab up">↑{b.ahead}</span>}
            {b.behind > 0 && <span className="ab down">↓{b.behind}</span>}
            {b.gone && <span className="ab gone" title="上游分支已删除">gone</span>}
          </div>
        ))}
      </Section>

      <Section title="标签" icon="tag" count={refs.tags.length} open={open.tags} onToggle={toggle('tags')}>
        {refs.tags.map((t) => (
          <div key={t.name} className="ref-item" onClick={() => go(t.hash)}
            onContextMenu={(e) => ui.showMenu(e, [
              { label: '检出此标签…', onClick: () => actions.checkoutCommit(t.hash) },
              { label: '推送标签到远程', onClick: () => actions.pushTag(t.name) },
              '-',
              { label: '删除标签…', danger: true, onClick: () => actions.deleteTag(t.name) },
            ])}>
            <span className="ref-dot" /><span className="ref-name">{t.name}</span>
          </div>
        ))}
      </Section>

      <Section title="远程" icon="cloud" count={refs.remoteNames.length} open={open.remotes} onToggle={toggle('remotes')}>
        {refs.remoteNames.map((rn) => (
          <div key={rn}>
            <div className="ref-sub">{rn}</div>
            {(remoteGroups[rn] || []).map((r) => (
              <div key={r.name} className="ref-item indent" onClick={() => go(r.hash)}
                onDoubleClick={() => actions.checkoutRemote(r)}
                onContextMenu={(e) => ui.showMenu(e, [
                  { label: '检出为本地分支…', onClick: () => actions.checkoutRemote(r) },
                  { label: `将 ${r.name} 合并到当前分支`, onClick: () => actions.merge(r.name) },
                  { label: '从此分支新建分支…', onClick: () => actions.newBranch(r.name) },
                  '-',
                  { label: '删除远程分支…', danger: true, onClick: () => actions.deleteRemoteBranch(r) },
                ])}>
                <span className="ref-dot" /><span className="ref-name">{r.branch}</span>
              </div>
            ))}
          </div>
        ))}
      </Section>

      <Section title="贮藏" icon="archive" count={stashes.length} open={open.stashes} onToggle={toggle('stashes')}>
        {stashes.map((s) => (
          <div key={s.ref} className={'ref-item' + (view === 'stash:' + s.ref ? ' active' : '')} title={s.message}
            onClick={() => setView('stash:' + s.ref)}
            onContextMenu={(e) => ui.showMenu(e, [
              { label: '应用贮藏', onClick: () => actions.stashApply(s.ref) },
              { label: '弹出贮藏（应用并删除）', onClick: () => actions.stashPop(s.ref) },
              '-',
              { label: '删除贮藏…', danger: true, onClick: () => actions.stashDrop(s.ref) },
            ])}>
            <span className="ref-dot" /><span className="ref-name">{s.message}</span>
          </div>
        ))}
      </Section>
    </div>
  );
}

function StashView({ g, stash, actions }) {
  const [diff, setDiff] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let dead = false;
    setLoading(true);
    g('stashShow', stash.ref)
      .then((t) => !dead && setDiff(t))
      .catch((e) => !dead && setDiff('错误：' + e.message))
      .finally(() => !dead && setLoading(false));
    return () => { dead = true; };
  }, [stash.ref, g]);
  return (
    <div className="stash-view">
      <div className="view-bar">
        <span className="view-title">{stash.ref}</span>
        <span className="muted ellipsis">{stash.message}</span>
        <span className="grow" />
        <button className="btn small" onClick={() => actions.stashApply(stash.ref)}>应用</button>
        <button className="btn small" onClick={() => actions.stashPop(stash.ref)}>弹出</button>
        <button className="btn small danger" onClick={() => actions.stashDrop(stash.ref)}>删除</button>
      </div>
      <DiffView text={diff} loading={loading} empty="（贮藏中没有已跟踪文件的更改）" />
    </div>
  );
}

export default function RepoView({ tab, active }) {
  const ui = useUI();
  const { connId, path } = tab;
  const g = useCallback((name, ...args) => git(name, connId, path, ...args), [connId, path]);
  const [refs, setRefs] = useState(null);
  const [status, setStatus] = useState(null);
  const [stashes, setStashes] = useState([]);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [view, setView] = useState('history');
  const [jump, setJump] = useState(null);
  const inflight = useRef(false);
  const pending = useRef(false);

  const refresh = useCallback(async () => {
    if (inflight.current) { pending.current = true; return; }
    inflight.current = true;
    try {
      do {
        pending.current = false;
        try {
          const [r, s, st] = await Promise.all([g('refs'), g('status'), g('stashList')]);
          setRefs(r); setStatus(s); setStashes(st); setLoadError(null);
          setVersion((v) => v + 1);
        } catch (e) {
          setLoadError(e.message);
        }
      } while (pending.current);
    } finally {
      inflight.current = false;
    }
  }, [g]);

  useEffect(() => { if (active) refresh(); }, [active, refresh]);
  useEffect(() => {
    if (!active) return;
    const h = () => refresh();
    window.addEventListener('focus', h);
    return () => window.removeEventListener('focus', h);
  }, [active, refresh]);

  const op = useCallback(async (label, fn, { quiet } = {}) => {
    setBusy(label + '…');
    try {
      const res = await fn();
      if (!quiet) {
        const text = typeof res === 'string' ? res.trim() : '';
        ui.toast(text ? `${label}完成\n${text.slice(0, 800)}` : `${label}完成`, 'success');
      }
      return res ?? true;
    } catch (e) {
      ui.toast(`${label}失败\n${e.message}`, 'error');
      return undefined;
    } finally {
      setBusy(null);
      refresh();
    }
  }, [ui, refresh]);

  const actions = useRepoActions({ g, op, refs });

  const stash = view.startsWith('stash:') ? stashes.find((s) => 'stash:' + s.ref === view) : null;
  useEffect(() => { if (view.startsWith('stash:') && !stash) setView('history'); }, [view, stash]);

  if (!refs) {
    return loadError ? (
      <div className="center-box">
        <h3>无法打开仓库</h3>
        <div className="muted">{tab.connName} · {tab.path}</div>
        <pre className="error-box">{loadError}</pre>
        <button className="btn primary" onClick={refresh}>重试</button>
      </div>
    ) : <div className="center-box"><span className="spinner" /> 正在连接并加载仓库…</div>;
  }

  const cur = refs.branches.find((b) => b.current);
  const changes = status ? status.staged.length + status.unstaged.length : 0;

  return (
    <div className="repo-view">
      <div className="toolbar">
        <ToolBtn icon="git-commit" label="提交" badge={changes || null} onClick={() => setView('status')} disabled={!!busy} />
        <ToolBtn icon="arrow-down" label="拉取" badge={cur?.behind || null} onClick={actions.pull} disabled={!!busy} />
        <ToolBtn icon="arrow-up" label="推送" badge={cur?.ahead || null} onClick={actions.push} disabled={!!busy} />
        <ToolBtn icon="download-cloud" label="获取" onClick={actions.fetch} disabled={!!busy} />
        <div className="tool-sep" />
        <ToolBtn icon="git-branch" label="分支" onClick={() => actions.newBranch()} disabled={!!busy} />
        <ToolBtn icon="git-merge" label="合并" onClick={() => actions.merge()} disabled={!!busy} />
        <ToolBtn icon="archive" label="贮藏" onClick={actions.stash} disabled={!!busy || changes === 0} />
        <ToolBtn icon="tag" label="标签" onClick={() => actions.newTag()} disabled={!!busy} />
        <div className="tool-sep" />
        <ToolBtn icon="refresh-cw" label="刷新" onClick={refresh} disabled={!!busy} />
        <div className="toolbar-info">
          {busy ? <span className="busy"><span className="spinner" />{busy}</span> : <>
            <div className="repo-title">
              {tab.name}
              <span className="branch-pill"><Icon name="git-branch" size={11} /> {refs.current || `HEAD (${refs.detached || '无提交'})`}</span>
            </div>
            <div className="repo-sub"><Icon name={connId === 'local' ? 'monitor' : 'server'} size={11} /> {tab.connName} · {tab.path}</div>
          </>}
        </div>
      </div>
      {loadError && <div className="banner error">刷新失败：{loadError}</div>}
      {status?.merging && (
        <div className="banner warn">
          正在合并{status.conflicts ? `，有 ${status.conflicts} 个冲突文件需要解决` : ''}。解决后暂存并提交，或
          <button className="link-btn" onClick={actions.abortMerge}>中止合并</button>
        </div>
      )}
      <div className="repo-body">
        <RefsPanel refs={refs} status={status} stashes={stashes} view={view} setView={setView} actions={actions}
          onJump={(hash) => setJump({ hash, t: Date.now() })} />
        <div className="repo-content">
          {view === 'status' && <StatusView g={g} op={op} status={status} version={version} actions={actions} />}
          {view === 'history' && <HistoryView g={g} version={version} actions={actions} jump={jump} />}
          {stash && <StashView g={g} stash={stash} actions={actions} />}
        </div>
      </div>
    </div>
  );
}
