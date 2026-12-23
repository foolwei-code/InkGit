import React, { useState, useEffect } from 'react';
import Icon from '../icons.jsx';
import { useUI } from '../ui.jsx';
import DiffView from './DiffView.jsx';
import { StatusIcon, FilePath } from './common.jsx';

function FileSection({ title, files, staged, sel, onSelect, onAll, allLabel, onItem, itemIcon, itemTitle, onMenu, extra }) {
  return (
    <div className="file-section">
      <div className="section-head">
        <span>{title}</span><span className="count">{files.length}</span>
        <span className="grow" />
        {files.length > 0 && extra}
        {files.length > 0 && <button className="btn small" onClick={onAll}>{allLabel}</button>}
      </div>
      <div className="file-list">
        {files.length === 0 ? <div className="muted pad">无</div> : files.map((f) => (
          <div key={f.path}
            className={'file-row' + (sel && sel.staged === staged && sel.path === f.path ? ' selected' : '')}
            onClick={() => onSelect({ ...f, staged })}
            onDoubleClick={() => onItem(f)}
            onContextMenu={(e) => { onSelect({ ...f, staged }); onMenu(e, f); }}>
            <StatusIcon s={f.status} />
            <FilePath f={f} />
            <button className="icon-btn hover-show" title={itemTitle} onClick={(e) => { e.stopPropagation(); onItem(f); }}>
              <Icon name={itemIcon} size={13} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function StatusView({ g, op, status, version, actions }) {
  const ui = useUI();
  const [sel, setSel] = useState(null);
  const [diff, setDiff] = useState('');
  const [diffLoading, setDiffLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [amend, setAmend] = useState(false);
  const [pushAfter, setPushAfter] = useState(false);
  const staged = status?.staged || [];
  const unstaged = status?.unstaged || [];

  // 状态刷新后保持选择有效（文件可能已在另一个列表）
  useEffect(() => {
    if (!sel) return;
    const same = (sel.staged ? staged : unstaged).find((x) => x.path === sel.path);
    if (same) return;
    const other = (sel.staged ? unstaged : staged).find((x) => x.path === sel.path);
    setSel(other ? { ...other, staged: !sel.staged } : null);
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!sel) { setDiff(''); return; }
    let dead = false;
    setDiffLoading(true);
    g('diffFile', sel.path, { staged: sel.staged, untracked: sel.untracked, oldPath: sel.oldPath })
      .then((t) => !dead && setDiff(t))
      .catch((e) => !dead && setDiff('错误：' + e.message))
      .finally(() => !dead && setDiffLoading(false));
    return () => { dead = true; };
  }, [sel, version, g]);

  const paths = (files) => files.flatMap((f) => (f.oldPath ? [f.path, f.oldPath] : [f.path]));
  const stage = (files) => op('暂存', () => g('stage', paths(files)), { quiet: true });
  const unstage = (files) => op('取消暂存', () => g('unstage', paths(files)), { quiet: true });
  const discard = async (files) => {
    const what = files.length === 1 ? `“${files[0].path}”` : `${files.length} 个文件`;
    if (!(await ui.confirm(`确定丢弃 ${what} 的所有未暂存更改吗？未跟踪的文件将被删除，此操作无法撤销。`, { danger: true, okText: '丢弃' }))) return;
    await op('丢弃更改', () => g('discard', files.map((f) => ({ path: f.path, untracked: !!f.untracked }))), { quiet: true });
  };

  const unstagedMenu = (e, f) => ui.showMenu(e, [
    { label: f.conflict ? '标记为已解决（暂存）' : '暂存', onClick: () => stage([f]) },
    f.conflict && { label: '使用我的版本解决 (ours)', onClick: () => op('解决冲突', () => g('checkoutSide', f.path, 'ours'), { quiet: true }) },
    f.conflict && { label: '使用他们的版本解决 (theirs)', onClick: () => op('解决冲突', () => g('checkoutSide', f.path, 'theirs'), { quiet: true }) },
    '-',
    !f.conflict && { label: '丢弃更改…', danger: true, onClick: () => discard([f]) },
    { label: '复制路径', onClick: () => navigator.clipboard.writeText(f.path) },
  ]);
  const stagedMenu = (e, f) => ui.showMenu(e, [
    { label: '取消暂存', onClick: () => unstage([f]) },
    { label: '复制路径', onClick: () => navigator.clipboard.writeText(f.path) },
  ]);

  const toggleAmend = async (v) => {
    setAmend(v);
    if (v && !msg.trim()) {
      try { setMsg(await g('lastCommitMessage')); } catch { /* 空仓库 */ }
    }
  };

  const doCommit = async () => {
    if (!msg.trim()) return ui.toast('请输入提交信息', 'warn');
    if (!staged.length && !amend) return ui.toast('没有已暂存的文件。请先暂存要提交的更改。', 'warn');
    const ok = await op(pushAfter ? '提交并推送' : '提交', async () => {
      const out = await g('commit', msg, { amend });
      if (pushAfter) return out + '\n' + (await actions.pushCurrentRaw());
      return out;
    });
    if (ok) { setMsg(''); setAmend(false); }
  };

  return (
    <div className="status-view">
      <div className="status-main">
        <div className="status-left">
          <FileSection title="已暂存文件" files={staged} staged sel={sel} onSelect={setSel}
            allLabel="全部取消暂存" onAll={() => unstage(staged)}
            onItem={(f) => unstage([f])} itemIcon="minus" itemTitle="取消暂存" onMenu={stagedMenu} />
          <FileSection title="未暂存文件" files={unstaged} staged={false} sel={sel} onSelect={setSel}
            allLabel="全部暂存" onAll={() => stage(unstaged)}
            onItem={(f) => stage([f])} itemIcon="plus" itemTitle="暂存" onMenu={unstagedMenu}
            extra={<button className="btn small" onClick={() => discard(unstaged.filter((f) => !f.conflict))}>全部丢弃</button>} />
        </div>
        <div className="status-right">
          <DiffView text={diff} loading={diffLoading} title={sel ? `${sel.path}${sel.staged ? '（已暂存）' : ''}` : ''}
            empty={staged.length + unstaged.length === 0 ? '工作区是干净的，没有需要提交的更改 ✓' : '选择一个文件以查看差异'} />
        </div>
      </div>
      <div className="commit-box">
        <textarea value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="提交信息（Ctrl+Enter 提交）"
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); doCommit(); } }} />
        <div className="commit-actions">
          <label className="checkbox"><input type="checkbox" checked={amend} onChange={(e) => toggleAmend(e.target.checked)} /> 修改最后一次提交 (amend)</label>
          <label className="checkbox"><input type="checkbox" checked={pushAfter} onChange={(e) => setPushAfter(e.target.checked)} /> 提交后立即推送</label>
          <span className="grow" />
          <span className="muted">{staged.length} 个文件已暂存</span>
          <button className="btn primary" onClick={doCommit} disabled={!msg.trim()}>提交</button>
        </div>
      </div>
    </div>
  );
}
