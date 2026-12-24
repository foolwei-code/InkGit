<div align="center">

<img src="./build/icon.png" alt="InkGit Logo" width="96" height="96" />

# InkGit

**参考 SourceTree 设计的桌面端 Git 图形化管理工具，原生支持 SSH 直连管理远程仓库**

[![GitHub](https://img.shields.io/badge/GitHub-foolwei--code%2FInkGit-181717?style=flat-square&logo=github)](https://github.com/foolwei-code/InkGit)
[![GitHub Release](https://img.shields.io/github/v/release/foolwei-code/InkGit?style=flat-square&logo=github&color=3d8bfd)](https://github.com/foolwei-code/InkGit/releases)
[![GitHub Stars](https://img.shields.io/github/stars/foolwei-code/InkGit?style=flat-square&logo=github)](https://github.com/foolwei-code/InkGit/stargazers)
[![License: MIT](https://img.shields.io/badge/License-MIT-57ab5a?style=flat-square)](./LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20x64-0078D6?style=flat-square&logo=windows)](https://github.com/foolwei-code/InkGit/releases)
[![Electron](https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)

[English](./README.md) | **简体中文**

</div>

---

**InkGit** 是一个参考 SourceTree 交互设计的 Git 图形化管理工具，**核心特色是支持通过 SSH 直接管理远程 Linux 服务器上的 Git 仓库**——无需把代码拉到本地，就能像操作本地仓库一样查看历史、暂存、提交、分支、合并、推送和拉取；同时也完整支持本机仓库管理。

## 核心功能

| 功能 | 说明 |
| --- | --- |
| **连接管理** | 本机 + 多个 SSH 服务器；支持密码 / 私钥文件 / SSH Agent（Windows OpenSSH Agent 或 Pageant）认证，内置“测试连接” |
| **仓库书签** | 每个连接下保存多个仓库；内置**远程目录浏览器**（自动高亮标记 Git 仓库）；支持在服务器上直接执行 `git clone` |
| **提交历史** | 多泳道彩色 SVG 分支图谱、分支/标签/远程引用徽标、搜索过滤、加载更多、提交详情与文件级差异查看 |
| **文件状态** | 已暂存/未暂存分区列表，单文件或批量暂存、取消暂存、丢弃，差异查看，提交（支持 `amend` 与提交后立即推送） |
| **分支与标签** | 新建、检出、合并（`--no-ff`）、变基、删除（本地与远程）、检出远程分支为跟踪分支、标签推送/删除 |
| **远程同步** | 获取（`fetch --prune`）、拉取（merge/rebase）、推送（`-u` / `--tags` / `--force-with-lease`），工具栏实时显示领先/落后数 |
| **贮藏（Stash）** | 贮藏更改（支持包含未跟踪文件）、查看差异、应用、弹出、删除 |
| **更多工具** | 重置（`soft` / `mixed` / `hard`）、还原（revert）、拣选（cherry-pick）、合并冲突提示与 `ours`/`theirs` 快速解决、中止合并、多标签页 |

## 下载安装

前往 [GitHub Releases](https://github.com/foolwei-code/InkGit/releases) 下载 Windows x64 构建产物：

- **`InkGit-Setup-<version>.exe`** — Windows 安装包（支持自定义安装路径、创建桌面与开始菜单快捷方式）
- **`InkGit-Portable-<version>.exe`** — 绿色免安装单文件便携版（下载后双击即可运行）

## 本地开发与打包

需要 Node.js 18+，管理本机仓库需安装 Git；管理远程仓库需确保远程服务器已安装 `git`。

```bash
npm install
npm run dev      # 开发模式（Vite 热更新）
npm start        # 构建前端并启动桌面端
npm run dist     # 打包 Windows 安装包与绿色免安装版 .exe（输出到 release/）
```

> **提示：** 如果 Electron 下载缓慢，可先设置镜像再执行 `npm install`：
> ```powershell
> $env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
> ```

**快捷键：** `F12` 开发者工具 · `F5` / `Ctrl+R` 重新加载 · 提交框内 `Ctrl+Enter` 提交 · 历史列表 `↑` / `↓` 切换提交

## 项目架构

```text
electron/
  main.js        主进程：窗口管理与统一 IPC 分发（'inkgit' 通道）
  preload.js     通过 contextBridge 暴露 window.inkgit.invoke
  executors.js   执行器：LocalExecutor (child_process) / SshExecutor (ssh2 连接池 + 并发限制)
  git.js         Git 操作层，所有操作通过执行器运行，本地/远程共用同一套逻辑
  store.js       配置存储（userData/inkgit-config.json），敏感信息经 safeStorage 加密
src/
  App.jsx        侧栏与多标签页
  components/    RepoView（工具栏/引用面板）、HistoryView、StatusView、DiffView、Dialogs
  graph.js       提交图谱泳道布局算法
  actions.js     仓库操作集合（工具栏与右键菜单共用）
```

远程执行方式：每个 git 命令通过 SSH `exec` 通道以 `sh -c 'cd <repo> && git ...'` 运行，参数全部做严格 Shell 转义，提交信息通过 `stdin` 传入，避免命令注入问题。

## 安全性

- 密码与私钥口令使用操作系统加密（Windows DPAPI）存储在本机。
- 首次连接记录服务器主机密钥指纹（TOFU），之后指纹变化会拒绝连接并提示。
- 推送/拉取等网络操作在服务器上执行，使用服务器自身配置的凭据，并禁用交互式凭据提示（`GIT_TERMINAL_PROMPT=0`）以避免卡住。

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
