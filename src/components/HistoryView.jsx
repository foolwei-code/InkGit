import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useUI } from '../ui.jsx';
import { computeGraph, laneColor } from '../graph.js';
import DiffView from './DiffView.jsx';
import { StatusIcon, FilePath, fmtDate, fmtDateFull } from './common.jsx';

const ROW_H = 26;
const LANE = 14;
const PAD = 10;

function GraphCell({ row, width, merge }) {
  const x = (i) => PAD + i * LANE;
  const y = (v) => v * ROW_H;
  return (
    <svg className="graph" width={width} height={ROW_H}>
      {row.segs.map((s, k) => {
        const c = laneColor(s.c);
        const x1 = x(s.x1), y1 = y(s.y1), x2 = x(s.x2), y2 = y(s.y2);
        if (x1 === x2) return <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke={c} strokeWidth="2" />;
        const my = (y1 + y2) / 2;
        return <path key={k} d={`M${x1} ${y1} C${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`} stroke={c} strokeWidth="2" fill="none" />;
      })}
      <circle cx={x(row.col)} cy={ROW_H / 2} r={merge ? 3.5 : 4.5}
        fill={merge ? 'var(--bg)' : laneColor(row.color)} stroke={laneColor(row.color)} strokeWidth="2" />
    </svg>
  );
}

function RefBadge({ r }) {
  return <span className={'ref-badge ' + r.type + (r.current ? ' current' : '')} title={r.name}>{r.type === 'tag' ? '🏷 ' : ''}{r.name}</span>;
}

export default function HistoryView({ g, version, actions, jump }) {
  const ui = useUI();
  const [commits, setCommits] = useState([]);
  const [limit, setLimit] = useState(500);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [file, setFile] = useState(null);
  const [diff, setDiff] = useState('');
  const [diffLoading, setDiffLoading] = useState(false);
  const listRef = useRef();

  useEffect(() => {
    let dead = false;
    setLoading(true);
    g('log', { limit })
      .then((c) => { if (!dead) { setCommits(c); setErr(null); } })
      .catch((e) => !dead && setErr(e.message))
      .finally(() => !dead && setLoading(false));
    return () => { dead = true; };
  }, [g, version, limit]);

  const graph = useMemo(() => computeGraph(commits), [commits]);
  const graphW = Math.min(Math.max(graph.maxLanes, 1) * LANE + PAD * 2 - LANE / 2, 280);

  const visible = useMemo(() => {
    const all = commits.map((c, i) => ({ c, i }));
    const q = filter.trim().toLowerCase();
    if (!q) return all;
    return all.filter(({ c }) => c.subject.toLowerCase().includes(q) || c.author.toLowerCase().includes(q) || c.hash.startsWith(q));
  }, [commits, filter]);

  useEffect(() => {
    if (commits.length && (!selected || !commits.some((c) => c.hash === selected))) {
      const head = commits.find((c) => c.refs.some((r) => r.type === 'head')) || commits[0];
      setSelected(head.hash);
    }
  }, [commits]); // eslint-disable-line react-hooks/exhaustive-deps

  const scrollTo = (hash) => {
    requestAnimationFrame(() => listRef.current?.querySelector(`[data-hash="${hash}"]`)?.scrollIntoView({ block: 'center' }));
  };
  const jumpTo = (hash) => {
    if (!commits.some((c) => c.hash === hash)) return ui.toast('该提交不在已加载的列表中，请加载更多提交', 'warn');
    setFilter('');
    setSelected(hash);
    scrollTo(hash);
  };
  useEffect(() => { if (jump && commits.length) jumpTo(jump.hash); }, [jump]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!selected) return;
    let dead = false;
    setDetail(null);
    setFile(null);
    setDiff('');
    g('commitDetail', selected)
      .then((d) => { if (!dead) { setDetail(d); setFile(d.files[0] || null); } })
      .catch((e) => !dead && setDetail({ error: e.message }));
    return () => { dead = true; };
  }, [selected, g]);

  useEffect(() => {
    if (!file || !detail?.hash) return;
    let dead = false;
    setDiffLoading(true);
    g('commitFileDiff', detail.hash, detail.parents[0] || null, file.path, file.oldPath || null)
      .then((t) => !dead && setDiff(t))
      .catch((e) => !dead && setDiff('错误：' + e.message))
      .finally(() => !dead && setDiffLoading(false));
    return () => { dead = true; };
  }, [file, detail, g]);

  const onKey = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const i = visible.findIndex((v) => v.c.hash === selected);
    const n = visible[Math.max(0, Math.min(visible.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (n) { setSelected(n.c.hash); listRef.current?.querySelector(`[data-hash="${n.c.hash}"]`)?.scrollIntoView({ block: 'nearest' }); }
  };

  const commitMenu = (c) => [
    { label: '检出此提交…', onClick: () => actions.checkoutCommit(c.hash) },
    { label: '合并到当前分支…', onClick: () => actions.merge(c.hash) },
    { label: '将当前分支变基到此提交…', onClick: () => actions.rebase(c.hash) },
    '-',
    { label: '从此提交新建分支…', onClick: () => actions.newBranch(c.hash) },
    { label: '在此提交新建标签…', onClick: () => actions.newTag(c.hash) },
    '-',
    { label: '将当前分支重置到此提交…', onClick: () => actions.resetTo(c.hash) },
    { label: '还原提交 (revert)…', onClick: () => actions.revert(c.hash) },
    { label: '拣选 (cherry-pick)…', onClick: () => actions.cherryPick(c.hash) },
    '-',
    { label: '复制提交哈希', onClick: () => { navigator.clipboard.writeText(c.hash); ui.toast('已复制 ' + c.hash.slice(0, 7)); } },
    { label: '复制提交信息', onClick: () => navigator.clipboard.writeText(c.subject) },
  ];

  return (
    <div className="history-view">
      <div className="history-top">
        <div className="view-bar">
          <span className="view-title">提交历史</span>
          <span className="muted">{commits.length} 个提交{loading ? ' · 加载中…' : ''}</span>
          <span className="grow" />
          <input className="search" placeholder="搜索提交信息 / 作者 / 哈希" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </div>
        {err ? <div className="error pad">{err}</div> : (
          <div className="commit-table" ref={listRef} tabIndex={0} onKeyDown={onKey}>
            <div className="commit-head">
              {!filter && <div style={{ width: graphW, flexShrink: 0 }}>图谱</div>}
              <div className="grow c-subject-h">描述</div>
              <div className="c-date">日期</div>
              <div className="c-author">作者</div>
              <div className="c-hash">提交</div>
            </div>
            {!loading && commits.length === 0 && <div className="muted pad">此仓库还没有任何提交</div>}
            {visible.map(({ c, i }) => (
              <div key={c.hash} data-hash={c.hash}
                className={'commit-row' + (selected === c.hash ? ' selected' : '')}
                onClick={() => setSelected(c.hash)}
                onContextMenu={(e) => { setSelected(c.hash); ui.showMenu(e, commitMenu(c)); }}>
                {!filter && <div style={{ width: graphW, flexShrink: 0, overflow: 'hidden' }}><GraphCell row={graph.rows[i]} width={graphW} merge={c.parents.length > 1} /></div>}
                <div className="c-subject grow">
                  {c.refs.filter((r) => r.type !== 'head').map((r) => <RefBadge key={r.type + r.name} r={r} />)}
                  <span className="subject-text">{c.subject}</span>
                </div>
                <div className="c-date">{fmtDate(c.time)}</div>
                <div className="c-author" title={c.email}>{c.author}</div>
                <div className="c-hash">{c.hash.slice(0, 7)}</div>
              </div>
            ))}
            {commits.length >= limit && (
              <div className="load-more"><button className="btn" onClick={() => setLimit((l) => l + 500)}>加载更多提交</button></div>
            )}
          </div>
        )}
      </div>
      <div className="detail-pane">
        <div className="detail-left">
          {detail?.error && <div className="error pad">{detail.error}</div>}
          {detail && !detail.error && <>
            <div className="commit-meta">
              <div><b>提交：</b><span className="mono selectable">{detail.hash}</span></div>
              {detail.parents.length > 0 && (
                <div><b>父提交：</b>{detail.parents.map((p) => <a key={p} className="mono link" onClick={() => jumpTo(p)}>{p.slice(0, 7)}</a>)}</div>
              )}
              <div><b>作者：</b>{detail.author} &lt;{detail.email}&gt;</div>
              <div><b>日期：</b>{fmtDateFull(detail.time)}</div>
              {detail.committer !== detail.author && <div><b>提交者：</b>{detail.committer}</div>}
              <pre className="commit-msg selectable">{detail.message}</pre>
            </div>
            <div className="file-list">
              {detail.files.length === 0 && <div className="muted pad">没有文件更改（合并提交相对第一个父提交）</div>}
              {detail.files.map((f) => (
                <div key={f.path} className={'file-row' + (file === f ? ' selected' : '')} onClick={() => setFile(f)}>
                  <StatusIcon s={f.status} /><FilePath f={f} />
                </div>
              ))}
            </div>
          </>}
        </div>
        <div className="detail-right">
          <DiffView text={diff} loading={diffLoading} title={file?.path} empty={detail ? '选择文件查看差异' : ''} />
        </div>
      </div>
    </div>
  );
}
