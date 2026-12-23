// Git 操作层：所有函数第一个参数为执行器 (本地/SSH)，第二个为仓库路径
const path = require('path');

const US = '\x1f';
const RS = '\x1e';

async function run(ex, cwd, args, { input, okCodes = [0] } = {}) {
  const r = await ex.git(args.filter((a) => a !== null && a !== undefined && a !== false), { cwd, input });
  if (!okCodes.includes(r.code)) {
    throw new Error(r.stderr.trim() || r.stdout.trim() || `git ${args[0]} 失败 (退出码 ${r.code})`);
  }
  return r;
}
const out = async (...a) => (await run(...a)).stdout;
const both = async (...a) => {
  const r = await run(...a);
  return [r.stdout.trim(), r.stderr.trim()].filter(Boolean).join('\n');
};
const hasHead = async (ex, repo) => (await ex.git(['rev-parse', '-q', '--verify', 'HEAD'], { cwd: repo })).code === 0;

function parseDecorations(s) {
  if (!s) return [];
  const res = [];
  for (let r of s.split(', ')) {
    r = r.trim();
    if (r.startsWith('HEAD -> ')) {
      res.push({ type: 'head', name: 'HEAD' });
      res.push({ type: 'branch', name: r.slice(8).replace(/^refs\/heads\//, ''), current: true });
    } else if (r === 'HEAD') res.push({ type: 'head', name: 'HEAD' });
    else if (r.startsWith('tag: ')) res.push({ type: 'tag', name: r.slice(5).replace(/^refs\/tags\//, '') });
    else if (r.startsWith('refs/heads/')) res.push({ type: 'branch', name: r.slice(11) });
    else if (r.startsWith('refs/remotes/')) {
      if (!r.endsWith('/HEAD')) res.push({ type: 'remote', name: r.slice(13) });
    }
  }
  return res;
}

// ---------- 仓库级 ----------
async function validate(ex, p) {
  if (!p) throw new Error('请输入仓库路径');
  const r = await ex.git(['rev-parse', '--show-toplevel'], { cwd: p });
  if (r.code !== 0) {
    throw new Error(/not a git repository/i.test(r.stderr) ? '该目录不是 Git 仓库' : (r.stderr.trim() || '无法访问该目录'));
  }
  return r.stdout.trim();
}

async function clone(ex, parent, url, dir) {
  if (!parent || !url || !dir) throw new Error('请填写完整的克隆信息');
  await run(ex, parent, ['clone', url, dir]);
  return ex.kind === 'local' ? path.join(parent, dir) : parent.replace(/\/+$/, '') + '/' + dir;
}

// ---------- 读取 ----------
async function log(ex, repo, opts = {}) {
  const limit = opts.limit || 500;
  const args = ['log', '--date-order', '--decorate=full', `--max-count=${limit}`,
    '--pretty=format:%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%s%x1e',
    '--branches', '--tags', '--remotes', 'HEAD'];
  let s;
  try {
    s = await out(ex, repo, args);
  } catch (e) {
    if (!(await hasHead(ex, repo))) return [];
    throw e;
  }
  return s.split(RS).map((x) => x.replace(/^\n/, '')).filter(Boolean).map((rec) => {
    const [hash, parents, author, email, time, refs, subject] = rec.split(US);
    return {
      hash,
      parents: parents ? parents.split(' ') : [],
      author, email,
      time: Number(time) * 1000,
      refs: parseDecorations(refs),
      subject,
    };
  });
}

async function refs(ex, repo) {
  const fmt = ['%(refname)', '%(objectname)', '%(upstream:short)', '%(upstream:track)', '%(HEAD)', '%(*objectname)'].join('%1f');
  const s = await out(ex, repo, ['for-each-ref', `--format=${fmt}`, 'refs/heads', 'refs/remotes', 'refs/tags']);
  const res = { branches: [], remotes: [], tags: [], current: null, detached: null, remoteNames: [] };
  for (const line of s.split('\n')) {
    if (!line) continue;
    const [ref, hash, upstream, track, head, peeled] = line.split(US);
    if (ref.startsWith('refs/heads/')) {
      const name = ref.slice(11);
      const ahead = Number((/ahead (\d+)/.exec(track) || [])[1] || 0);
      const behind = Number((/behind (\d+)/.exec(track) || [])[1] || 0);
      res.branches.push({ name, hash, upstream, ahead, behind, gone: track.includes('gone'), current: head === '*' });
      if (head === '*') res.current = name;
    } else if (ref.startsWith('refs/remotes/')) {
      const name = ref.slice(13);
      if (name.endsWith('/HEAD')) continue;
      const i = name.indexOf('/');
      res.remotes.push({ name, remote: name.slice(0, i), branch: name.slice(i + 1), hash });
    } else if (ref.startsWith('refs/tags/')) {
      res.tags.push({ name: ref.slice(10), hash: peeled || hash });
    }
  }
  res.tags.reverse();
  res.remoteNames = (await out(ex, repo, ['remote'])).split('\n').map((x) => x.trim()).filter(Boolean);
  if (!res.current) {
    const r = await ex.git(['rev-parse', '--short', 'HEAD'], { cwd: repo });
    res.detached = r.code === 0 ? r.stdout.trim() : null;
  }
  return res;
}

async function status(ex, repo) {
  const s = await out(ex, repo, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
  const parts = s.split('\0');
  const staged = [], unstaged = [];
  let conflicts = 0;
  for (let i = 0; i < parts.length; i++) {
    const e = parts[i];
    if (!e) continue;
    const x = e[0], y = e[1], p = e.slice(3);
    let oldPath = null;
    if (x === 'R' || x === 'C') oldPath = parts[++i];
    if (x === '?' && y === '?') { unstaged.push({ path: p, status: '?', untracked: true }); continue; }
    if (x === '!') continue;
    if (x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D')) {
      unstaged.push({ path: p, status: '!', conflict: true });
      conflicts++;
      continue;
    }
    if (x !== ' ') staged.push({ path: p, status: x, oldPath });
    if (y !== ' ') unstaged.push({ path: p, status: y });
  }
  const m = await ex.git(['rev-parse', '-q', '--verify', 'MERGE_HEAD'], { cwd: repo });
  return { staged, unstaged, conflicts, merging: m.code === 0 };
}

async function diffFile(ex, repo, file, opts = {}) {
  if (opts.untracked) {
    return (await run(ex, repo, ['diff', '--no-color', '--no-index', '--', '/dev/null', file], { okCodes: [0, 1] })).stdout;
  }
  return out(ex, repo, ['diff', '--no-color', '-M', opts.staged && '--cached', '--', file, opts.oldPath]);
}

async function commitDetail(ex, repo, hash) {
  const s = await out(ex, repo, ['show', '-s', '--pretty=format:%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%cn%x1f%ce%x1f%ct%x1f%B', hash]);
  const [h, p, author, email, at, committer, cemail, ct, ...msg] = s.split(US);
  const parents = p ? p.split(' ') : [];
  const args = parents.length
    ? ['diff', '--name-status', '-M', '-z', parents[0], h]
    : ['diff-tree', '--root', '-r', '--name-status', '-M', '-z', '--no-commit-id', h];
  const parts = (await out(ex, repo, args)).split('\0');
  const files = [];
  for (let i = 0; i < parts.length;) {
    const st = parts[i];
    if (!st) { i++; continue; }
    if (st[0] === 'R' || st[0] === 'C') {
      files.push({ status: st[0], oldPath: parts[i + 1], path: parts[i + 2] });
      i += 3;
    } else {
      files.push({ status: st[0], path: parts[i + 1] });
      i += 2;
    }
  }
  return {
    hash: h, parents, author, email, time: Number(at) * 1000,
    committer, committerEmail: cemail, commitTime: Number(ct) * 1000,
    message: msg.join(US).trim(), files,
  };
}

async function commitFileDiff(ex, repo, hash, parent, file, oldPath) {
  if (parent) return out(ex, repo, ['diff', '--no-color', '-M', parent, hash, '--', file, oldPath]);
  return out(ex, repo, ['show', '--no-color', '--pretty=format:', hash, '--', file]);
}

async function lastCommitMessage(ex, repo) {
  return (await out(ex, repo, ['log', '-1', '--pretty=%B'])).trim();
}

async function stashList(ex, repo) {
  const r = await ex.git(['stash', 'list', '--pretty=format:%gd%x1f%H%x1f%at%x1f%s'], { cwd: repo });
  if (r.code !== 0) return [];
  return r.stdout.split('\n').filter(Boolean).map((l) => {
    const [ref, hash, t, message] = l.split(US);
    return { ref, hash, time: Number(t) * 1000, message };
  });
}

const stashShow = (ex, repo, ref) => out(ex, repo, ['stash', 'show', '-p', '--no-color', ref]);

// ---------- 工作区 ----------
const stage = (ex, repo, paths) => run(ex, repo, ['add', '-A', '--', ...paths]).then(() => '');

async function unstage(ex, repo, paths) {
  if (await hasHead(ex, repo)) await run(ex, repo, ['reset', '-q', 'HEAD', '--', ...paths], { okCodes: [0, 1] });
  else await run(ex, repo, ['rm', '--cached', '-r', '-q', '--', ...paths]);
  return '';
}

async function discard(ex, repo, files) {
  const tracked = files.filter((f) => !f.untracked).map((f) => f.path);
  const untracked = files.filter((f) => f.untracked).map((f) => f.path);
  if (tracked.length) await run(ex, repo, ['checkout', '--', ...tracked]);
  if (untracked.length) await run(ex, repo, ['clean', '-f', '-q', '--', ...untracked]);
  return '';
}

async function checkoutSide(ex, repo, file, side) {
  await run(ex, repo, ['checkout', side === 'theirs' ? '--theirs' : '--ours', '--', file]);
  await run(ex, repo, ['add', '--', file]);
  return '';
}

const commit = (ex, repo, message, opts = {}) =>
  both(ex, repo, ['commit', opts.amend && '--amend', '-F', '-'], { input: message });

// ---------- 分支 / 标签 ----------
const checkout = (ex, repo, ref) => both(ex, repo, ['checkout', ref]);
const checkoutTrack = (ex, repo, local, remoteRef) => both(ex, repo, ['checkout', '-b', local, '--track', remoteRef]);
const createBranch = (ex, repo, name, start, doCheckout) =>
  both(ex, repo, doCheckout ? ['checkout', '-b', name, start || 'HEAD'] : ['branch', name, start || 'HEAD']);
const deleteBranch = (ex, repo, name, force) => both(ex, repo, ['branch', force ? '-D' : '-d', name]);
const merge = (ex, repo, ref, opts = {}) => both(ex, repo, ['merge', opts.noFF && '--no-ff', '--no-edit', ref]);
const abortMerge = (ex, repo) => both(ex, repo, ['merge', '--abort']);
const rebase = (ex, repo, ref) => both(ex, repo, ['rebase', ref]);
const createTag = (ex, repo, name, ref, message) =>
  both(ex, repo, message ? ['tag', '-a', name, '-m', message, ref || 'HEAD'] : ['tag', name, ref || 'HEAD']);
const deleteTag = (ex, repo, name) => both(ex, repo, ['tag', '-d', name]);
const reset = (ex, repo, hash, mode) => both(ex, repo, ['reset', '--' + (mode || 'mixed'), hash], { okCodes: [0, 1] });
const revert = (ex, repo, hash) => both(ex, repo, ['revert', '--no-edit', hash]);
const cherryPick = (ex, repo, hash) => both(ex, repo, ['cherry-pick', hash]);

// ---------- 远程 ----------
const fetch = (ex, repo, opts = {}) => both(ex, repo, ['fetch', opts.remote || '--all', opts.prune && '--prune']);
const pull = (ex, repo, opts = {}) =>
  both(ex, repo, ['pull', opts.rebase ? '--rebase' : '--no-rebase', opts.remote, opts.remote && opts.branch]);
const push = (ex, repo, opts = {}) =>
  both(ex, repo, ['push', opts.setUpstream && '-u', opts.tags && '--tags', opts.force && '--force-with-lease', opts.remote, opts.branch]);

// ---------- 贮藏 ----------
const stashSave = (ex, repo, message, untracked) =>
  both(ex, repo, ['stash', 'push', untracked && '-u', message && '-m', message || null]);
const stashApply = (ex, repo, ref) => both(ex, repo, ['stash', 'apply', ref]);
const stashPop = (ex, repo, ref) => both(ex, repo, ['stash', 'pop', ref]);
const stashDrop = (ex, repo, ref) => both(ex, repo, ['stash', 'drop', ref]);

module.exports = {
  validate,
  clone,
  repoOps: {
    log, refs, status, diffFile, commitDetail, commitFileDiff, lastCommitMessage,
    stashList, stashShow, stage, unstage, discard, checkoutSide, commit,
    checkout, checkoutTrack, createBranch, deleteBranch, merge, abortMerge, rebase,
    createTag, deleteTag, reset, revert, cherryPick,
    fetch, pull, push, stashSave, stashApply, stashPop, stashDrop,
  },
};
