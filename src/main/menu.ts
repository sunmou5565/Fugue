import { BrowserWindow, Menu, type BaseWindow, type MenuItemConstructorOptions } from 'electron';
import type { FlowMenuAction } from '@shared/api';
import { EVENTS } from '@shared/channels';
import { createSettingsWindow, getMainWindow } from './windows';

function sendFlowAction(action: FlowMenuAction): void {
  const window = getMainWindow();
  if (!window || window.isDestroyed()) return;
  window.webContents.send(EVENTS.flowMenuAction, action);
}

const EDITABLE_ELEMENT_CHECK = `(() => {
  const element = document.activeElement;
  if (!element) return false;
  if (element.isContentEditable) return true;
  const tag = element.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
})()`;

function handleHistoryCommand(
  action: 'undo' | 'redo',
  target: BaseWindow | undefined,
  event: Electron.KeyboardEvent,
): void {
  // Keyboard accelerators reach the renderer first. The renderer handles graph history
  // shortcuts and lets editable fields keep their native text undo/redo.
  if (event.triggeredByAccelerator) return;
  const window = target && !target.isDestroyed() ? target : BrowserWindow.getFocusedWindow();
  if (!window || window.isDestroyed()) return;
  const webContents = (window as BrowserWindow).webContents;
  if (!webContents) return;
  const mainWindow = getMainWindow();
  if (!mainWindow || window.id !== mainWindow.id) {
    if (action === 'undo') webContents.undo();
    else webContents.redo();
    return;
  }
  void webContents
    .executeJavaScript(EDITABLE_ELEMENT_CHECK)
    .then((isEditable: unknown) => {
      if (window.isDestroyed()) return;
      if (isEditable === true) {
        if (action === 'undo') webContents.undo();
        else webContents.redo();
      } else {
        webContents.send(EVENTS.flowMenuAction, action);
      }
    })
    .catch(() => undefined);
}

export function installApplicationMenu(): void {
  const template: MenuItemConstructorOptions[] = [
    {
      label: '文件',
      submenu: [
        {
          id: 'flow-import',
          label: '导入流程 JSON…',
          accelerator: 'CmdOrCtrl+O',
          click: () => sendFlowAction('import'),
        },
        {
          id: 'flow-export',
          label: '导出流程 JSON…',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => sendFlowAction('export'),
        },
        { type: 'separator' },
        {
          id: 'app-settings',
          label: '设置…',
          accelerator: 'CmdOrCtrl+,',
          click: () => {
            createSettingsWindow();
          },
        },
        { type: 'separator' },
        { label: '退出', role: 'quit' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        {
          id: 'edit-undo',
          label: '撤销',
          accelerator: 'CmdOrCtrl+Z',
          click: (_item, window, event) => handleHistoryCommand('undo', window, event),
        },
        {
          id: 'edit-redo',
          label: '重做',
          accelerator: 'CmdOrCtrl+Shift+Z',
          click: (_item, window, event) => handleHistoryCommand('redo', window, event),
        },
        { type: 'separator' },
        { label: '剪切', role: 'cut' },
        { label: '复制', role: 'copy' },
        { label: '粘贴', role: 'paste' },
        { label: '全选', role: 'selectAll' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { label: '实际大小', role: 'resetZoom' },
        { label: '放大', role: 'zoomIn' },
        { label: '缩小', role: 'zoomOut' },
        { type: 'separator' },
        { label: '切换全屏', role: 'togglefullscreen' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
