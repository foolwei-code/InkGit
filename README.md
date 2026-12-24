<div align="center">

<img src="./build/icon.png" alt="InkGit Logo" width="96" height="96" />

# InkGit

**A SourceTree-inspired Git GUI client with native SSH remote repository management**

[![GitHub](https://img.shields.io/badge/GitHub-foolwei--code%2FInkGit-181717?style=flat-square&logo=github)](https://github.com/foolwei-code/InkGit)
[![GitHub Release](https://img.shields.io/github/v/release/foolwei-code/InkGit?style=flat-square&logo=github&color=3d8bfd)](https://github.com/foolwei-code/InkGit/releases)
[![GitHub Stars](https://img.shields.io/github/stars/foolwei-code/InkGit?style=flat-square&logo=github)](https://github.com/foolwei-code/InkGit/stargazers)
[![License: MIT](https://img.shields.io/badge/License-MIT-57ab5a?style=flat-square)](./LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20x64-0078D6?style=flat-square&logo=windows)](https://github.com/foolwei-code/InkGit/releases)
[![Electron](https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)

**English** | [简体中文](./README.zh-CN.md)

</div>

---

**InkGit** is a desktop Git GUI client inspired by SourceTree. Its core advantage is **managing Git repositories directly on remote Linux servers over SSH** — inspect commit history, stage files, commit, branch, merge, stash, pull, and push just like a local repository, without cloning code to your local machine. Local repositories are also fully supported.

## Features

| Feature | Description |
| --- | --- |
| **Connection Manager** | Manage both local machine and multiple SSH servers; supports **Password**, **Private Key**, and **SSH Agent** (Windows OpenSSH Agent / Pageant) authentication with built-in connection testing |
| **Repository Bookmarks** | Save multiple repositories per connection; built-in **Remote Directory Browser** (auto-highlights `.git` repositories); supports `git clone` directly on remote servers |
| **Commit Graph & History** | Multi-lane colored SVG branch graph, branch/tag/remote ref badges, search filter, pagination, commit metadata, and file-level diff viewer |
| **File Status & Commit** | Staged / unstaged lists, single or batch stage/unstage/discard, inline diff preview, commit with `--amend` and "Push immediately after commit" |
| **Branches & Tags** | Create, checkout, merge (`--no-ff`), rebase, delete (local & remote), track remote branches, create/push/delete tags |
| **Remote Sync** | Fetch (`--prune`), Pull (merge or rebase), Push (`-u` / `--tags` / `--force-with-lease`), with ahead/behind counters on the toolbar |
| **Stash** | Save stash (including untracked files), inspect stash diff, apply, pop, and drop |
| **More Tools** | Reset (`soft` / `mixed` / `hard`), revert, cherry-pick, merge conflict banner with quick `ours`/`theirs` resolution, abort merge, multi-tab workspace |

## Download

Prebuilt Windows x64 binaries are available on [GitHub Releases](https://github.com/foolwei-code/InkGit/releases):

- **`InkGit-Setup-<version>.exe`** — Standard NSIS installer (custom install path, Desktop & Start Menu shortcuts)
- **`InkGit-Portable-<version>.exe`** — Single-file portable executable (no installation required)

## Development & Build

**Prerequisites:** Node.js 18+, Git (locally for local repos, and on the remote server for SSH repos).

```bash
npm install
npm run dev      # Development mode with Vite HMR
npm start        # Build frontend and launch Electron
npm run dist     # Package Windows installer & portable .exe into release/
```

> **Tip (China Mirror):** If Electron binaries download slowly, set the mirror before installing:
> ```powershell
> $env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
> ```

**Shortcuts:** `F12` DevTools · `F5` / `Ctrl+R` Reload · `Ctrl+Enter` Commit · `↑` / `↓` Navigate commits

## Architecture

```text
electron/
  main.js        Main process: window lifecycle and unified 'inkgit' IPC router
  preload.js     Exposes window.inkgit.invoke via contextBridge
  executors.js   LocalExecutor (child_process) & SshExecutor (ssh2 pool + concurrency semaphore)
  git.js         Git command layer shared seamlessly by both local and SSH executors
  store.js       Config persistence (userData/inkgit-config.json) with safeStorage encryption
src/
  App.jsx        Sidebar and multi-tab workspace
  components/    RepoView (toolbar & ref tree), HistoryView, StatusView, DiffView, Dialogs
  graph.js       Commit graph lane layout algorithm
  actions.js     Shared Git actions for toolbar and context menus
```

Remote Git commands execute via SSH `exec` channels as `sh -c 'cd <repo> && git ...'` with strict shell argument quoting and commit messages passed through `stdin`.

## Security

- Passwords and private key passphrases are encrypted locally using OS-level encryption (`safeStorage` / Windows DPAPI).
- First connection records the SSH server host key fingerprint (TOFU); subsequent fingerprint mismatches are rejected automatically.
- Remote network operations (`fetch`, `pull`, `push`, `clone`) run on the remote server using the server's own credentials, with interactive terminal prompts disabled (`GIT_TERMINAL_PROMPT=0`).

## License

This project is licensed under the [MIT License](./LICENSE).
