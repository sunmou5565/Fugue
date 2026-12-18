import { app, BrowserWindow, shell } from 'electron';
import { join } from 'node:path';
import { resolveAppIconPath } from './utils/appIcon';

let mainWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
let debugConsoleWindow: BrowserWindow | null = null;

function appIconPath(): string {
  return resolveAppIconPath({
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    appPath: app.getAppPath(),
  });
}

function windowWebPreferences(): Electron.WebPreferences {
  return {
    preload: join(__dirname, '../preload/index.js'),
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    webSecurity: true,
    spellcheck: false,
  };
}

export async function openExternalSafe(rawUrl: string): Promise<void> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('无效的链接');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('只允许打开 http / https 链接');
  }
  await shell.openExternal(url.toString());
}

function attachWebContentsSecurity(window: BrowserWindow): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  let allowedDevOrigin: string | null = null;
  if (devUrl) {
    try {
      allowedDevOrigin = new URL(devUrl).origin;
    } catch {
      allowedDevOrigin = null;
    }
  }

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void openExternalSafe(url).catch(() => undefined);
    }
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (allowedDevOrigin) {
      try {
        if (new URL(url).origin === allowedDevOrigin) return;
      } catch {
        // fall through to block
      }
    }
    event.preventDefault();
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void openExternalSafe(url).catch(() => undefined);
    }
  });
  window.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
}

function loadRenderer(
  window: BrowserWindow,
  windowKind?:
    | 'settings'
    | 'node-settings'
    | 'prompt-editor'
    | 'knowledge-editor'
    | 'memory-manager'
    | 'debug-console',
): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL'];
  if (devUrl) {
    try {
      const url = new URL(devUrl);
      if (windowKind) url.searchParams.set('window', windowKind);
      void window.loadURL(url.toString());
    } catch {
      void window.loadURL(devUrl);
    }
    return;
  }
  const filePath = join(__dirname, '../renderer/index.html');
  if (windowKind) void window.loadFile(filePath, { query: { window: windowKind } });
  else void window.loadFile(filePath);
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
}

export function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    title: 'Fugue',
    backgroundColor: '#0f1115',
    icon: appIconPath(),
    autoHideMenuBar: false,
    webPreferences: windowWebPreferences(),
  });
  mainWindow = window;
  attachWebContentsSecurity(window);
  window.once('ready-to-show', () => window.show());
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null;
  });
  loadRenderer(window);
  if (
    !app.isPackaged &&
    (process.env['FUGUE_DEVTOOLS'] ?? process.env['AIFLOW_DEVTOOLS']) === '1'
  ) {
    window.webContents.openDevTools({ mode: 'detach' });
  }
  return window;
}

export function createSettingsWindow(): BrowserWindow {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (settingsWindow.isMinimized()) settingsWindow.restore();
    settingsWindow.focus();
    return settingsWindow;
  }
  const parent = getMainWindow();
  const window = new BrowserWindow({
    width: 900,
    height: 800,
    minWidth: 760,
    minHeight: 640,
    show: false,
    title: 'Fugue 设置',
    backgroundColor: '#0f1115',
    icon: appIconPath(),
    autoHideMenuBar: true,
    ...(parent ? { parent } : {}),
    webPreferences: windowWebPreferences(),
  });
  settingsWindow = window;
  attachWebContentsSecurity(window);
  window.once('ready-to-show', () => window.show());
  window.on('closed', () => {
    if (settingsWindow === window) settingsWindow = null;
  });
  loadRenderer(window, 'settings');
  return window;
}

export function isDebugConsoleWindowOpen(): boolean {
  return debugConsoleWindow !== null && !debugConsoleWindow.isDestroyed();
}

export function createDebugConsoleWindow(): BrowserWindow {
  if (debugConsoleWindow && !debugConsoleWindow.isDestroyed()) {
    if (debugConsoleWindow.isMinimized()) debugConsoleWindow.restore();
    debugConsoleWindow.focus();
    return debugConsoleWindow;
  }
  const parent = getMainWindow();
  const window = new BrowserWindow({
    width: 760,
    height: 620,
    minWidth: 460,
    minHeight: 300,
    show: false,
    title: '控制台',
    backgroundColor: '#0f1115',
    icon: appIconPath(),
    autoHideMenuBar: true,
    ...(parent ? { parent } : {}),
    webPreferences: windowWebPreferences(),
  });
  debugConsoleWindow = window;
  attachWebContentsSecurity(window);
  window.once('ready-to-show', () => window.show());
  window.on('closed', () => {
    if (debugConsoleWindow === window) debugConsoleWindow = null;
  });
  loadRenderer(window, 'debug-console');
  return window;
}

export function createNodeSettingsWindow(parent: BrowserWindow): BrowserWindow {
  const window = new BrowserWindow({
    width: 760,
    height: 820,
    minWidth: 680,
    minHeight: 680,
    parent,
    modal: true,
    show: false,
    title: 'LLM 节点设置',
    backgroundColor: '#0f1115',
    icon: appIconPath(),
    autoHideMenuBar: true,
    webPreferences: windowWebPreferences(),
  });
  attachWebContentsSecurity(window);
  window.once('ready-to-show', () => window.show());
  loadRenderer(window, 'node-settings');
  return window;
}

export function createPromptEditorWindow(parent: BrowserWindow): BrowserWindow {
  const window = new BrowserWindow({
    width: 1040,
    height: 760,
    minWidth: 820,
    minHeight: 560,
    parent,
    modal: true,
    show: false,
    title: '系统提示词',
    backgroundColor: '#0f1115',
    icon: appIconPath(),
    autoHideMenuBar: true,
    webPreferences: windowWebPreferences(),
  });
  attachWebContentsSecurity(window);
  window.once('ready-to-show', () => window.show());
  loadRenderer(window, 'prompt-editor');
  return window;
}

export function createKnowledgeEditorWindow(parent: BrowserWindow): BrowserWindow {
  const window = new BrowserWindow({
    width: 1040,
    height: 760,
    minWidth: 820,
    minHeight: 560,
    parent,
    modal: true,
    show: false,
    title: 'Markdown 编辑',
    backgroundColor: '#0f1115',
    icon: appIconPath(),
    autoHideMenuBar: true,
    webPreferences: windowWebPreferences(),
  });
  attachWebContentsSecurity(window);
  window.once('ready-to-show', () => window.show());
  loadRenderer(window, 'knowledge-editor');
  return window;
}

export function createMemoryManagerWindow(parent: BrowserWindow): BrowserWindow {
  const window = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 900,
    minHeight: 600,
    parent,
    modal: true,
    show: false,
    title: '记忆管理',
    backgroundColor: '#0f1115',
    icon: appIconPath(),
    autoHideMenuBar: true,
    webPreferences: windowWebPreferences(),
  });
  attachWebContentsSecurity(window);
  window.once('ready-to-show', () => window.show());
  loadRenderer(window, 'memory-manager');
  return window;
}
