const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');
const store = require('./store');
const executors = require('./executors');
const git = require('./git');

let win;

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1000,
    minHeight: 600,
    title: 'InkGit',
    icon: path.join(__dirname, '..', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    backgroundColor: '#1e1f22',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  Menu.setApplicationMenu(null);
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('before-input-event', (_e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12') win.webContents.toggleDevTools();
    if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) win.webContents.reload();
  });
}

const handlers = {
  'config:list': () => store.publicView(),
  'config:saveConnection': (conn) => {
    const id = store.saveConnection(conn);
    executors.reset(id);
    return id;
  },
  'config:deleteConnection': (id) => {
    store.deleteConnection(id);
    executors.reset(id);
  },
  'config:addRepo': (connId, repo) => store.addRepo(connId, repo),
  'config:removeRepo': (connId, repoId) => store.removeRepo(connId, repoId),

  'conn:test': async (input) => {
    const ex = new executors.SshExecutor(store.resolveSecrets(input));
    try {
      const r = await ex.exec('git --version');
      if (r.code !== 0) throw new Error('SSH 已连接，但服务器上未找到 git：' + r.stderr.trim());
      return r.stdout.trim();
    } finally {
      ex.close();
    }
  },
  'conn:disconnect': (id) => executors.reset(id),

  'fs:pickDirectory': async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  },
  'fs:pickFile': async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'showHiddenFiles'] });
    return r.canceled ? null : r.filePaths[0];
  },
  'fs:listRemote': (connId, p) => executors.get(connId).listDir(p),

  'repo:validate': (connId, p) => git.validate(executors.get(connId), p),
  'repo:clone': (connId, parent, url, dir) => git.clone(executors.get(connId), parent, url, dir),
};

for (const [name, fn] of Object.entries(git.repoOps)) {
  handlers['git:' + name] = (connId, repo, ...args) => fn(executors.get(connId), repo, ...args);
}

ipcMain.handle('inkgit', async (_e, method, args) => {
  const h = handlers[method];
  if (!h) return { ok: false, error: '未知方法：' + method };
  try {
    return { ok: true, data: await h(...(args || [])) };
  } catch (err) {
    return { ok: false, error: (err && err.message) || String(err) };
  }
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  executors.closeAll();
  if (process.platform !== 'darwin') app.quit();
});
