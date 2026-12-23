import React, { useMemo } from 'react';

const MAX_LINES = 5000;

function parseDiff(text) {
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  const out = [];
  let o = 0, n = 0, inHunk = false;
  for (const l of lines) {
    if (l.startsWith('diff --git') || l.startsWith('diff --cc')) {
      inHunk = false;
      const m = /^diff --git a\/(.*) b\/(.*)$/.exec(l);
      out.push({ type: 'file', text: m ? m[2] : l });
      continue;
    }
    if (l.startsWith('@@')) {
      const m = /^@@+ -(\d+)(?:,\d+)? (?:-\d+(?:,\d+)? )*\+(\d+)(?:,\d+)? @@/.exec(l);
      if (m) { o = +m[1]; n = +m[2]; }
      inHunk = true;
      out.push({ type: 'hunk', text: l });
      continue;
    }
    if (!inHunk) {
      if (l.startsWith('Binary files')) out.push({ type: 'meta', text: '二进制文件已更改' });
      else if (/^(new file|deleted file|rename |similarity|old mode|new mode)/.test(l)) out.push({ type: 'meta', text: l });
      continue;
    }
    if (l.startsWith('+')) out.push({ type: 'add', text: l.slice(1), n: n++ });
    else if (l.startsWith('-')) out.push({ type: 'del', text: l.slice(1), o: o++ });
    else if (l.startsWith('\\')) out.push({ type: 'meta', text: l });
    else out.push({ type: 'ctx', text: l.slice(1), o: o++, n: n++ });
  }
  return out;
}

export default function DiffView({ text, loading, title, empty = '选择一个文件以查看差异' }) {
  const rows = useMemo(() => (text ? parseDiff(text) : []), [text]);
  const truncated = rows.length > MAX_LINES;
  const shown = truncated ? rows.slice(0, MAX_LINES) : rows;

  return (
    <div className="diff-wrap">
      {title && <div className="diff-title">{title}</div>}
      <div className="diff-view">
        {loading ? <div className="muted pad">加载中…</div>
          : !text ? <div className="muted pad center">{empty}</div>
            : rows.length === 0 ? <div className="muted pad">{text.startsWith('错误') ? text : '没有可显示的文本差异'}</div>
              : (
                <table className="diff">
                  <tbody>
                    {shown.map((r, i) => {
                      if (r.type === 'file') return <tr key={i} className="file"><td colSpan={3}>{r.text}</td></tr>;
                      if (r.type === 'hunk') return <tr key={i} className="hunk"><td colSpan={2} /><td className="code">{r.text}</td></tr>;
                      if (r.type === 'meta') return <tr key={i} className="meta"><td colSpan={2} /><td className="code">{r.text}</td></tr>;
                      return (
                        <tr key={i} className={r.type}>
                          <td className="ln">{r.o ?? ''}</td>
                          <td className="ln">{r.n ?? ''}</td>
                          <td className="code"><span className="sign">{r.type === 'add' ? '+' : r.type === 'del' ? '-' : ' '}</span>{r.text}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
        {truncated && <div className="muted pad">差异过大，仅显示前 {MAX_LINES} 行</div>}
      </div>
    </div>
  );
}
