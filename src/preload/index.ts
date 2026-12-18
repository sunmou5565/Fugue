import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { FugueApi } from '@shared/api';
import { EVENTS, IPC } from '@shared/channels';

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T): void => {
    listener(payload);
  };
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

const api: FugueApi = {
  openExternal: (url) => ipcRenderer.invoke(IPC.openExternal, url) as Promise<void>,
  settings: {
    get: () => ipcRenderer.invoke(IPC.settingsGet),
    save: (input) => ipcRenderer.invoke(IPC.settingsSave, input),
    fetchModels: (input) => ipcRenderer.invoke(IPC.settingsFetchModels, input),
    openWindow: () => ipcRenderer.invoke(IPC.settingsOpenWindow) as Promise<void>,
    onUpdated: (listener) => subscribe(EVENTS.settingsUpdated, listener),
  },
  nodeSettings: {
    open: (input) => ipcRenderer.invoke(IPC.nodeSettingsOpen, input),
    getBootstrap: () => ipcRenderer.invoke(IPC.nodeSettingsGetBootstrap),
    submit: (input) => ipcRenderer.invoke(IPC.nodeSettingsSubmit, input) as Promise<void>,
    cancel: () => ipcRenderer.invoke(IPC.nodeSettingsCancel) as Promise<void>,
  },
  promptEditor: {
    open: (input) => ipcRenderer.invoke(IPC.promptEditorOpen, input),
    getBootstrap: () => ipcRenderer.invoke(IPC.promptEditorGetBootstrap),
    submit: (input) => ipcRenderer.invoke(IPC.promptEditorSubmit, input) as Promise<void>,
    cancel: () => ipcRenderer.invoke(IPC.promptEditorCancel) as Promise<void>,
  },
  memory: {
    list: (input) => ipcRenderer.invoke(IPC.memoryList, input),
    openManager: (input) => ipcRenderer.invoke(IPC.memoryOpenManager, input) as Promise<void>,
    getBootstrap: () => ipcRenderer.invoke(IPC.memoryManagerGetBootstrap),
    saveEntries: (input) => ipcRenderer.invoke(IPC.memorySaveEntries, input),
    onUpdated: (listener) => subscribe(EVENTS.memoryUpdated, listener),
  },
  flow: {
    load: () => ipcRenderer.invoke(IPC.flowLoad),
    save: (graph) => ipcRenderer.invoke(IPC.flowSave, graph),
    exportGraph: (graph) => ipcRenderer.invoke(IPC.flowExport, graph),
    importGraph: () => ipcRenderer.invoke(IPC.flowImport),
    run: (request) => ipcRenderer.invoke(IPC.flowRun, request),
    onNodeStatus: (listener) => subscribe(EVENTS.flowNodeStatus, listener),
    onMenuAction: (listener) => subscribe(EVENTS.flowMenuAction, listener),
  },
  debugConsole: {
    getState: () => ipcRenderer.invoke(IPC.debugConsoleGetState),
    clear: () => ipcRenderer.invoke(IPC.debugConsoleClear) as Promise<void>,
    openWindow: () => ipcRenderer.invoke(IPC.debugConsoleOpenWindow) as Promise<void>,
    getWindowState: () => ipcRenderer.invoke(IPC.debugConsoleGetWindowState),
    onUpdated: (listener) => subscribe(EVENTS.debugConsoleUpdated, listener),
    onWindowState: (listener) => subscribe(EVENTS.debugConsoleWindowState, listener),
  },
  chat: {
    load: () => ipcRenderer.invoke(IPC.chatLoad),
    save: (messages) => ipcRenderer.invoke(IPC.chatSave, messages),
  },
  knowledge: {
    list: () => ipcRenderer.invoke(IPC.knowledgeList),
    tree: (input) => ipcRenderer.invoke(IPC.knowledgeTree, input),
    createBase: (input) => ipcRenderer.invoke(IPC.knowledgeCreateBase, input),
    deleteBase: (input) => ipcRenderer.invoke(IPC.knowledgeDeleteBase, input),
    createFolder: (input) => ipcRenderer.invoke(IPC.knowledgeCreateFolder, input),
    createMarkdown: (input) => ipcRenderer.invoke(IPC.knowledgeCreateMarkdown, input),
    renameEntry: (input) => ipcRenderer.invoke(IPC.knowledgeRenameEntry, input),
    deleteEntry: (input) => ipcRenderer.invoke(IPC.knowledgeDeleteEntry, input),
    openEditor: (input) => ipcRenderer.invoke(IPC.knowledgeEditorOpen, input),
    getEditorBootstrap: () => ipcRenderer.invoke(IPC.knowledgeEditorGetBootstrap),
    saveEditor: (input) => ipcRenderer.invoke(IPC.knowledgeEditorSave, input),
    onChanged: (listener) => subscribe<void>(EVENTS.knowledgeChanged, () => listener()),
  },
};

contextBridge.exposeInMainWorld('fugue', api);
