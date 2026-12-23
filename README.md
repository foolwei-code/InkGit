# InkGit

InkGit 是一个参考 SourceTree 设计的 Git 图形化管理工具，**核心特色是支持通过 SSH 直接管理远程服务器上的 Git 仓库**——无需把代码拉到本地，就能像操作本地仓库一样查看历史、暂存、提交、分支、合并、推送和拉取。

技术栈：Electron + React (Vite) + [ssh2](https://github.com/mscdex/ssh2)

## 功能

| 功能 | 说明 |
| --- | --- |
| 连接管理 | 本机 + 多个 SSH 服务器；支持密码 / 私钥文件 / SSH Agent（Windows OpenSSH Agent 或 Pageant）认证；“测试连接” |
| 仓库书签 | 每个连接下保存多个仓库；远程目录浏览器（自动标记 Git 仓库）；支持在服务器上直接克隆 |
| 提交历史 | 分支图谱（泳道彩色绘制）、分支/标签/远程引用徽标、搜索、加载更多、提交详情与文件差异 |
| 文件状态 | 已暂存/未暂存列表，暂存、取消暂存、丢弃，差异查看，提交（支持 amend、提交后推送） |
| 分支/标签 | 新建、检出、合并、变基、删除（本地与远程）、检出远程分支为跟踪分支、标签推送/删除 |
| 远程 | 获取（fetch --prune）、拉取（merge/rebase）、推送（-u / --tags / --force-with-lease），工具栏显示领先/落后数 |
| 贮藏 | 贮藏（可含未跟踪文件）、查看内容、应用、弹出、删除 |
| 其他 | 重置（soft/mixed/hard）、还原、拣选、合并冲突提示与 ours/theirs 解决、中止合并、多标签页 |

## 运行

需要 Node.js 18+，本机运行本地仓库需要安装 Git；远程服务器上需要安装 git。

```bash
npm install
npm run dev      # 开发模式（热更新）
npm start        # 构建前端并启动
npm run dist     # 打包 Windows 安装包与绿色免安装版 .exe（输出到 release/）
```

> 如果 Electron 下载缓慢，可设置镜像：`$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"` 后重新 `npm install`。

快捷键：`F12` 开发者工具，`F5` / `Ctrl+R` 重新加载，提交框中 `Ctrl+Enter` 提交，历史列表中 `↑/↓` 切换提交。

## 架构

```
electron/
  main.js        主进程：窗口与 IPC 分发（单一 'inkgit' 通道）
  preload.js     contextBridge 暴露 window.inkgit.invoke
  executors.js   执行器：LocalExecutor (child_process) / SshExecutor (ssh2，连接池 + 并发限制)
  git.js         Git 操作层，所有操作通过执行器运行，本地/远程共用同一套逻辑
  store.js       配置存储（userData/inkgit-config.json），密码经 safeStorage 加密
src/
  App.jsx        侧栏 + 标签页
  components/    RepoView（工具栏/引用面板）、HistoryView、StatusView、DiffView、Dialogs
  graph.js       提交图谱泳道布局算法
  actions.js     仓库操作（工具栏与右键菜单共用）
```

远程执行方式：每个 git 命令通过 SSH `exec` 通道以 `sh -c 'cd <repo> && git ...'` 运行，参数全部做 shell 转义，提交信息通过 stdin 传入，避免注入问题。

## 安全

- 密码与私钥口令使用操作系统加密（Windows DPAPI）存储在本机。
- 首次连接记录服务器主机密钥指纹（TOFU），之后指纹变化会拒绝连接并提示。
- 推送/拉取等网络操作在服务器上执行，使用服务器自身配置的凭据；禁用了交互式凭据提示以避免卡住。
