import React from 'react';

export const basename = (p) => p.replace(/\/+$/, '').split('/').pop();
export const dirname = (p) => { const i = p.lastIndexOf('/'); return i > 0 ? p.slice(0, i) : ''; };

const pad = (n) => String(n).padStart(2, '0');
export function fmtDate(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fmtDateFull(ms) {
  const d = new Date(ms);
  return `${fmtDate(ms)}:${pad(d.getSeconds())}`;
}

const STATUS_TITLES = {
  M: '已修改', A: '新增', D: '已删除', R: '重命名', C: '复制', T: '类型变更', '?': '未跟踪', '!': '冲突', U: '冲突',
};

export function StatusIcon({ s }) {
  const cls = { M: 'mod', A: 'add', D: 'del', R: 'ren', C: 'ren', '?': 'unt', '!': 'conf', U: 'conf' }[s] || 'mod';
  return <span className={'status-icon ' + cls} title={STATUS_TITLES[s] || s}>{s === '?' ? '?' : s}</span>;
}

export function FilePath({ f }) {
  return (
    <span className="file-path" title={f.oldPath ? `${f.oldPath} → ${f.path}` : f.path}>
      <span className="fname">{basename(f.path)}</span>
      <span className="fdir">{dirname(f.path)}</span>
    </span>
  );
}
