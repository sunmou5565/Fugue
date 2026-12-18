import { app, BrowserWindow, session } from 'electron';
import { mkdirSync } from 'node:fs';
import { registerIpcHandlers } from './ipc';
import { installApplicationMenu } from './menu';
import { resolveUserDataDirectory } from './utils/userDataDirectory';
import { createMainWindow, getMainWindow } from './windows';

const userDataDirectory = resolveUserDataDirectory({
  env: process.env,
  isPackaged: app.isPackaged,
  execPath: process.execPath,
});
if (userDataDirectory) {
  mkdirSync(userDataDirectory, { recursive: true });
  app.setPath('userData', userDataDirectory);
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  if (process.platform === 'win32') app.setAppUserModelId('com.fugue.desktop');

  app.on('second-instance', () => {
    const window = getMainWindow();
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  });

  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
      callback(false);
    });
    registerIpcHandlers();
    createMainWindow();
    installApplicationMenu();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
