const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');

const TEST = process.env.ASTARTES_TEST === '1';

app.commandLine.appendSwitch('ignore-gpu-blocklist');
if (process.platform === 'linux') app.commandLine.appendSwitch('no-sandbox');
if (TEST) {
  app.commandLine.appendSwitch('remote-debugging-port', process.env.ASTARTES_CDP_PORT || '9222');
  app.commandLine.appendSwitch('remote-allow-origins', '*');
}

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    x: TEST ? -10000 : undefined,
    y: TEST ? -10000 : undefined,
    focusable: !TEST,
    show: TEST,
    backgroundColor: '#050608',
    title: 'ASTARTES II — RETRIBUTORS',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false
    }
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.once('ready-to-show', () => {
    if (!TEST) mainWindow.show();
  });
  mainWindow.loadFile(path.join(__dirname, 'index.html'));

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      event.preventDefault();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
