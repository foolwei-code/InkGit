import { useMemo } from 'react';
import { useUI } from './ui.jsx';

const short = (r) => (/^[0-9a-f]{40}$/.test(r) ? r.slice(0, 7) : r);
const splitUp = (u) => { const i = u.indexOf('/'); return [u.slice(0, i), u.slice(i + 1)]; };

// 仓库操作集合（工具栏、右键菜单共用）
export function useRepoActions({ g, op, refs }) {
  const ui = useUI();
  return useMemo(() => {
    const remoteNames = refs?.remoteNames || [];
    const branches = refs?.branches || [];
    const cur = branches.find((b) => b.current);
    const current = refs?.current;
    const defRemote = () => (cur?.upstream ? splitUp(cur.upstream)[0] : (remoteNames.includes('origin') ? 'origin' : remoteNames[0]));
    const needRemote = () => {
      if (!remoteNames.length) { ui.toast('此仓库没有配置任何远程仓库', 'warn'); return false; }
      return true;
    };

    const a = {
      async fetch() {
        if (!needRemote()) return;
        await op('获取', () => g('fetch', { prune: true }));
      },

      async pull() {
        if (!needRemote()) return;
        if (!current) return ui.toast('当前处于分离 HEAD 状态，无法拉取', 'warn');
        const v = await ui.form({
          title: '拉取', okText: '拉取', fields: [
            { name: 'remote', label: '远程仓库', type: 'select', options: remoteNames, default: defRemote() },
            { name: 'branch', label: '要拉取的远程分支', required: true, default: cur?.upstream ? splitUp(cur.upstream)[1] : current },
            { name: 'rebase', label: '使用变基代替合并 (--rebase)', type: 'checkbox' },
          ],
        });
        if (v) await op('拉取', () => g('pull', v));
      },

      async push() {
        if (!needRemote()) return;
        if (!branches.length) return ui.toast('没有可推送的本地分支', 'warn');
        const v = await ui.form({
          title: '推送', okText: '推送', fields: [
            { name: 'remote', label: '推送到远程仓库', type: 'select', options: remoteNames, default: defRemote() },
            { name: 'branch', label: '本地分支', type: 'select', options: branches.map((b) => b.name), default: current || branches[0].name },
            { name: 'setUpstream', label: '设置为上游跟踪分支 (-u)', type: 'checkbox', default: !cur?.upstream },
            { name: 'tags', label: '同时推送所有标签 (--tags)', type: 'checkbox' },
            { name: 'force', label: '强制推送 (--force-with-lease)', type: 'checkbox' },
          ],
        });
        if (v) await op('推送', () => g('push', v));
      },

      pushCurrentRaw() {
        if (!remoteNames.length) throw new Error('没有配置远程仓库');
        if (!current) throw new Error('分离 HEAD 状态无法推送');
        return g('push', { remote: defRemote(), branch: current, setUpstream: !cur?.upstream });
      },

      async pushBranch(b) {
        if (!needRemote()) return;
        const remote = b.upstream ? splitUp(b.upstream)[0] : defRemote();
        await op('推送', () => g('push', { remote, branch: b.name, setUpstream: !b.upstream }));
      },

      async newBranch(start) {
        const v = await ui.form({
          title: '新建分支', okText: '创建', fields: [
            { name: 'name', label: '新分支名称', required: true, placeholder: 'feature/xxx' },
            { name: 'start', label: '起点（分支 / 标签 / 提交）', default: start ? short(start) : (current || 'HEAD') },
            { name: 'checkout', label: '创建后检出该分支', type: 'checkbox', default: true },
          ],
        });
        if (v) await op('新建分支', () => g('createBranch', v.name.trim(), v.start.trim() || 'HEAD', v.checkout), { quiet: true });
      },

      async merge(ref) {
        let v;
        const noFF = { name: 'noFF', label: '总是创建合并提交 (--no-ff)', type: 'checkbox' };
        if (ref) {
          v = await ui.form({ title: '合并', okText: '合并', message: `将 ${short(ref)} 合并到当前分支 ${current || '(分离 HEAD)'}？`, fields: [noFF] });
          if (v) v.ref = ref;
        } else {
          const opts = [...branches.filter((b) => !b.current).map((b) => b.name), ...(refs?.remotes || []).map((r) => r.name)];
          if (!opts.length) return ui.toast('没有可合并的分支', 'warn');
          v = await ui.form({
            title: '合并', okText: '合并', message: `选择要合并到当前分支 ${current || ''} 的分支：`,
            fields: [{ name: 'ref', label: '分支', type: 'select', options: opts }, noFF],
          });
        }
        if (v) await op('合并', () => g('merge', v.ref, { noFF: v.noFF }));
      },

      async rebase(ref) {
        if (!(await ui.confirm(`将当前分支 ${current || 'HEAD'} 变基到 ${short(ref)}？`))) return;
        await op('变基', () => g('rebase', ref));
      },

      async abortMerge() {
        if (!(await ui.confirm('确定中止合并吗？合并中的更改将被丢弃。', { danger: true, okText: '中止合并' }))) return;
        await op('中止合并', () => g('abortMerge'), { quiet: true });
      },

      async stash() {
        const v = await ui.form({
          title: '贮藏更改', okText: '贮藏', fields: [
            { name: 'message', label: '说明（可选）' },
            { name: 'untracked', label: '包含未跟踪文件 (-u)', type: 'checkbox' },
          ],
        });
        if (v) await op('贮藏', () => g('stashSave', v.message.trim(), v.untracked), { quiet: true });
      },
      stashApply: (ref) => op('应用贮藏', () => g('stashApply', ref)),
      stashPop: (ref) => op('弹出贮藏', () => g('stashPop', ref)),
      async stashDrop(ref) {
        if (!(await ui.confirm(`确定删除贮藏 ${ref} 吗？`, { danger: true, okText: '删除' }))) return;
        await op('删除贮藏', () => g('stashDrop', ref), { quiet: true });
      },

      async newTag(ref) {
        const v = await ui.form({
          title: '新建标签', okText: '创建', fields: [
            { name: 'name', label: '标签名称', required: true, placeholder: 'v1.0.0' },
            { name: 'ref', label: '目标提交', default: ref ? short(ref) : 'HEAD' },
            { name: 'message', label: '标签说明（填写则创建附注标签）', type: 'textarea', rows: 3 },
            { name: 'push', label: '创建后推送到远程', type: 'checkbox' },
          ],
        });
        if (!v) return;
        const name = v.name.trim();
        await op('新建标签', async () => {
          await g('createTag', name, v.ref.trim() || 'HEAD', v.message.trim());
          if (v.push) {
            if (!remoteNames.length) throw new Error('标签已创建，但没有远程仓库可推送');
            return g('push', { remote: defRemote(), branch: 'refs/tags/' + name });
          }
        });
      },
      async deleteTag(name) {
        const v = await ui.form({
          title: '删除标签', okText: '删除', danger: true, message: `确定删除标签 ${name} 吗？`,
          fields: remoteNames.length ? [{ name: 'remote', label: `同时从远程仓库 ${defRemote()} 删除`, type: 'checkbox' }] : [],
        });
        if (!v) return;
        await op('删除标签', async () => {
          await g('deleteTag', name);
          if (v.remote) await g('push', { remote: defRemote(), branch: ':refs/tags/' + name });
        }, { quiet: true });
      },
      async pushTag(name) {
        if (!needRemote()) return;
        await op('推送标签', () => g('push', { remote: defRemote(), branch: 'refs/tags/' + name }));
      },

      checkoutBranch: (name) => op('检出', () => g('checkout', name), { quiet: true }),
      async checkoutRemote(r) {
        if (branches.find((b) => b.name === r.branch)) return a.checkoutBranch(r.branch);
        const v = await ui.form({
          title: '检出远程分支', okText: '检出', message: `基于 ${r.name} 创建本地跟踪分支`,
          fields: [{ name: 'name', label: '本地分支名称', default: r.branch, required: true }],
        });
        if (v) await op('检出', () => g('checkoutTrack', v.name.trim(), r.name), { quiet: true });
      },
      async checkoutCommit(hash) {
        if (!(await ui.confirm(`检出提交 ${short(hash)} 将使仓库进入“分离 HEAD”状态，确定继续吗？`))) return;
        await op('检出', () => g('checkout', hash), { quiet: true });
      },
      async deleteBranch(name) {
        const v = await ui.form({
          title: '删除分支', okText: '删除', danger: true, message: `确定删除本地分支 ${name} 吗？`,
          fields: [{ name: 'force', label: '强制删除（即使尚未合并）', type: 'checkbox' }],
        });
        if (v) await op('删除分支', () => g('deleteBranch', name, v.force), { quiet: true });
      },
      async deleteRemoteBranch(r) {
        if (!(await ui.confirm(`确定从远程仓库 ${r.remote} 删除分支 ${r.branch} 吗？`, { danger: true, okText: '删除' }))) return;
        await op('删除远程分支', () => g('push', { remote: r.remote, branch: ':' + r.branch }));
      },

      async resetTo(hash) {
        const v = await ui.form({
          title: '重置当前分支', okText: '重置', message: `将 ${current || 'HEAD'} 重置到 ${short(hash)}`,
          fields: [{
            name: 'mode', label: '重置模式', type: 'select', default: 'mixed', options: [
              { value: 'soft', label: '软重置 (soft) — 保留工作区和暂存区' },
              { value: 'mixed', label: '混合重置 (mixed) — 保留工作区，重置暂存区' },
              { value: 'hard', label: '硬重置 (hard) — 丢弃所有本地更改' },
            ],
          }],
        });
        if (!v) return;
        if (v.mode === 'hard' && !(await ui.confirm('硬重置会丢弃所有未提交的更改且无法恢复，确定继续吗？', { danger: true, okText: '确定重置' }))) return;
        await op('重置', () => g('reset', hash, v.mode), { quiet: true });
      },
      async revert(hash) {
        if (!(await ui.confirm(`创建一个新提交来撤销 ${short(hash)} 的更改？`))) return;
        await op('还原提交', () => g('revert', hash));
      },
      async cherryPick(hash) {
        if (!(await ui.confirm(`将提交 ${short(hash)} 拣选到当前分支？`))) return;
        await op('拣选', () => g('cherryPick', hash));
      },
    };
    return a;
  }, [g, op, refs, ui]);
}
