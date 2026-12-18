import { BrowserWindow, ipcMain } from 'electron';
import { randomUUID } from 'node:crypto';
import { EVENTS, IPC } from '@shared/channels';
import type {
  ChatMessage,
  FlowGraph,
  GlobalLlmSettings,
  KnowledgeMutationResult,
  LlmNodeData,
} from '@shared/schemas';
import {
  chatMessageSchema,
  fetchModelsInputSchema,
  flowGraphSchema,
  flowRunRequestSchema,
  knowledgeCreateBaseInputSchema,
  knowledgeCreateFolderInputSchema,
  knowledgeCreateMarkdownInputSchema,
  knowledgeDeleteEntryInputSchema,
  knowledgeEditorOpenInputSchema,
  knowledgeEditorSaveInputSchema,
  knowledgeKbInputSchema,
  knowledgeRenameEntryInputSchema,
  llmSettingsUpdateSchema,
  memoryManagerOpenInputSchema,
  memoryManagerSaveInputSchema,
  memoryNodeInputSchema,
  nodeSettingsOpenInputSchema,
  nodeSettingsSubmitSchema,
  promptEditorOpenInputSchema,
  promptEditorSubmitSchema,
} from '@shared/schemas';
import * as settingsService from './services/settingsService';
import * as persistence from './services/persistence';
import * as knowledgeService from './services/knowledgeService';
import * as knowledgeStore from './services/knowledgeStore';
import * as memoryService from './services/memoryService';
import { appendDebugLogs, clearDebugLogs, getDebugLogs } from './services/debugConsoleStore';
import { chatCompletion, fetchModelsFromApi } from './services/modelDiscovery';
import { runFlow } from './services/flowRunner';
import {
  createNodeSettingsWindow,
  createDebugConsoleWindow,
  createKnowledgeEditorWindow,
  createMemoryManagerWindow,
  createPromptEditorWindow,
  createSettingsWindow,
  getMainWindow,
  isDebugConsoleWindowOpen,
  openExternalSafe,
} from './windows';

interface NodeSettingsSession {
  dialog: BrowserWindow;
  nodeId: string;
  data: LlmNodeData;
  settled: boolean;
  resolve: (result: { data: LlmNodeData } | null) => void;
}

const nodeSessions = new Map<number, NodeSettingsSession>();

interface PromptEditorSession {
  dialog: BrowserWindow;
  nodeId: string;
  systemPrompt: string;
  settled: boolean;
  resolve: (result: { systemPrompt: string } | null) => void;
}

const promptEditorSessions = new Map<number, PromptEditorSession>();

interface MemoryManagerSession {
  dialog: BrowserWindow;
  nodeId: string;
  label?: string;
}

const memoryManagerSessions = new Map<number, MemoryManagerSession>();

interface KnowledgeEditorSession {
  dialog: BrowserWindow;
  kbId: string;
  kbName: string;
  path: string;
  content: string;
}

const knowledgeEditorSessions = new Map<number, KnowledgeEditorSession>();

function settleNodeSession(
  session: NodeSettingsSession,
  result: { data: LlmNodeData } | null,
): void {
  if (session.settled) return;
  session.settled = true;
  session.resolve(result);
  if (!session.dialog.isDestroyed()) {
    setTimeout(() => {
      if (!session.dialog.isDestroyed()) session.dialog.close();
    }, 30);
  }
}

function settlePromptEditorSession(
  session: PromptEditorSession,
  result: { systemPrompt: string } | null,
): void {
  if (session.settled) return;
  session.settled = true;
  session.resolve(result);
  if (!session.dialog.isDestroyed()) {
    setTimeout(() => {
      if (!session.dialog.isDestroyed()) session.dialog.close();
    }, 30);
  }
}

function broadcast(channel: string, payload?: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function knowledgeMutation(action: () => string | void): KnowledgeMutationResult {
  try {
    const path = action();
    broadcast(EVENTS.knowledgeChanged);
    return path ? { ok: true, path } : { ok: true };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}

function parentWindowOf(event: Electron.IpcMainInvokeEvent): BrowserWindow | null {
  return BrowserWindow.fromWebContents(event.sender) ?? getMainWindow();
}

export function registerIpcHandlers(): void {
  ipcMain.handle(IPC.settingsGet, (): GlobalLlmSettings => settingsService.getPublicSettings());

  ipcMain.handle(IPC.settingsSave, (_event, rawInput: unknown) => {
    const parsed = llmSettingsUpdateSchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: '设置数据格式无效' };
    try {
      const settings = settingsService.saveSettings(parsed.data);
      broadcast(EVENTS.settingsUpdated, settings);
      return { ok: true, settings };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  ipcMain.handle(IPC.settingsFetchModels, async (_event, rawInput: unknown) => {
    const parsed = fetchModelsInputSchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: '获取模型参数无效' };
    try {
      const apiKey = settingsService.resolveKeyForModelFetch(parsed.data);
      const result = await fetchModelsFromApi({
        baseUrl: parsed.data.baseUrl,
        ...(apiKey ? { apiKey } : {}),
      });
      return { ok: true, ...result };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  ipcMain.handle(IPC.settingsOpenWindow, () => {
    createSettingsWindow();
  });

  ipcMain.handle(IPC.debugConsoleGetState, () => getDebugLogs());

  ipcMain.handle(IPC.debugConsoleClear, () => {
    const logs = clearDebugLogs();
    broadcast(EVENTS.debugConsoleUpdated, logs);
  });

  ipcMain.handle(IPC.debugConsoleGetWindowState, () => isDebugConsoleWindowOpen());

  ipcMain.handle(IPC.debugConsoleOpenWindow, () => {
    const consoleWindow = createDebugConsoleWindow();
    broadcast(EVENTS.debugConsoleWindowState, true);
    consoleWindow.once('closed', () => {
      broadcast(EVENTS.debugConsoleWindowState, isDebugConsoleWindowOpen());
    });
  });

  ipcMain.handle(IPC.nodeSettingsOpen, (event, rawInput: unknown) => {
    const parsed = nodeSettingsOpenInputSchema.safeParse(rawInput);
    if (!parsed.success) throw new Error('节点设置参数无效');
    const parent = parentWindowOf(event);
    if (!parent) throw new Error('无法找到主窗口');
    for (const session of nodeSessions.values()) settleNodeSession(session, null);
    return new Promise<{ data: LlmNodeData } | null>((resolve) => {
      const dialog = createNodeSettingsWindow(parent);
      const id = dialog.webContents.id;
      const session: NodeSettingsSession = {
        dialog,
        nodeId: parsed.data.nodeId,
        data: parsed.data.data,
        settled: false,
        resolve,
      };
      nodeSessions.set(id, session);
      dialog.on('closed', () => {
        nodeSessions.delete(id);
        if (!session.settled) {
          session.settled = true;
          session.resolve(null);
        }
      });
    });
  });

  ipcMain.handle(IPC.nodeSettingsGetBootstrap, (event) => {
    const session = nodeSessions.get(event.sender.id);
    if (!session) throw new Error('当前窗口不是节点设置窗口');
    return {
      nodeId: session.nodeId,
      data: session.data,
      settings: settingsService.getPublicSettings(),
      hasCustomApiKey: settingsService.hasNodeApiKey(session.nodeId),
    };
  });

  ipcMain.handle(IPC.nodeSettingsSubmit, (event, rawInput: unknown) => {
    const session = nodeSessions.get(event.sender.id);
    if (!session) throw new Error('当前窗口不是节点设置窗口');
    const parsed = nodeSettingsSubmitSchema.safeParse(rawInput);
    if (!parsed.success) throw new Error('节点设置数据格式无效');
    try {
      if (parsed.data.apiKey?.trim()) {
        settingsService.saveNodeApiKey(session.nodeId, parsed.data.apiKey.trim());
      } else if (parsed.data.clearApiKey) {
        settingsService.clearNodeApiKey(session.nodeId);
      }
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : String(error), { cause: error });
    }
    settleNodeSession(session, { data: parsed.data.data });
  });

  ipcMain.handle(IPC.nodeSettingsCancel, (event) => {
    const session = nodeSessions.get(event.sender.id);
    if (session) settleNodeSession(session, null);
  });

  ipcMain.handle(IPC.promptEditorOpen, (event, rawInput: unknown) => {
    const parsed = promptEditorOpenInputSchema.safeParse(rawInput);
    if (!parsed.success) throw new Error('系统提示词编辑器参数无效');
    const parent = parentWindowOf(event);
    if (!parent) throw new Error('无法找到主窗口');
    for (const session of promptEditorSessions.values()) {
      settlePromptEditorSession(session, null);
    }
    return new Promise<{ systemPrompt: string } | null>((resolve) => {
      const dialog = createPromptEditorWindow(parent);
      const id = dialog.webContents.id;
      const session: PromptEditorSession = {
        dialog,
        nodeId: parsed.data.nodeId,
        systemPrompt: parsed.data.systemPrompt,
        settled: false,
        resolve,
      };
      promptEditorSessions.set(id, session);
      dialog.on('closed', () => {
        promptEditorSessions.delete(id);
        if (!session.settled) {
          session.settled = true;
          session.resolve(null);
        }
      });
    });
  });

  ipcMain.handle(IPC.promptEditorGetBootstrap, (event) => {
    const session = promptEditorSessions.get(event.sender.id);
    if (!session) throw new Error('当前窗口不是系统提示词编辑器窗口');
    return { nodeId: session.nodeId, systemPrompt: session.systemPrompt };
  });

  ipcMain.handle(IPC.promptEditorSubmit, (event, rawInput: unknown) => {
    const session = promptEditorSessions.get(event.sender.id);
    if (!session) throw new Error('当前窗口不是系统提示词编辑器窗口');
    const parsed = promptEditorSubmitSchema.safeParse(rawInput);
    if (!parsed.success) throw new Error('系统提示词数据格式无效');
    settlePromptEditorSession(session, { systemPrompt: parsed.data.systemPrompt });
  });

  ipcMain.handle(IPC.promptEditorCancel, (event) => {
    const session = promptEditorSessions.get(event.sender.id);
    if (session) settlePromptEditorSession(session, null);
  });

  ipcMain.handle(IPC.memoryList, (_event, rawInput: unknown) => {
    const parsed = memoryNodeInputSchema.safeParse(rawInput);
    if (!parsed.success) throw new Error('记忆节点参数无效');
    return memoryService.getMemoryEntries(parsed.data.nodeId);
  });

  ipcMain.handle(IPC.memoryOpenManager, (event, rawInput: unknown) => {
    const parsed = memoryManagerOpenInputSchema.safeParse(rawInput);
    if (!parsed.success) throw new Error('记忆管理参数无效');
    const parent = parentWindowOf(event);
    if (!parent) throw new Error('无法找到主窗口');
    for (const existing of memoryManagerSessions.values()) {
      if (!existing.dialog.isDestroyed()) existing.dialog.close();
    }
    const dialog = createMemoryManagerWindow(parent);
    const id = dialog.webContents.id;
    const session: MemoryManagerSession = {
      dialog,
      nodeId: parsed.data.nodeId,
      ...(parsed.data.label ? { label: parsed.data.label } : {}),
    };
    memoryManagerSessions.set(id, session);
    dialog.on('closed', () => {
      memoryManagerSessions.delete(id);
    });
  });

  ipcMain.handle(IPC.memoryManagerGetBootstrap, (event) => {
    const session = memoryManagerSessions.get(event.sender.id);
    if (!session) throw new Error('当前窗口不是记忆管理窗口');
    return {
      nodeId: session.nodeId,
      ...(session.label ? { label: session.label } : {}),
      entries: memoryService.getMemoryEntries(session.nodeId),
    };
  });

  ipcMain.handle(IPC.memorySaveEntries, (event, rawInput: unknown) => {
    const session = memoryManagerSessions.get(event.sender.id);
    if (!session) return { ok: false, error: '当前窗口不是记忆管理窗口' };
    const parsed = memoryManagerSaveInputSchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: '记忆数据格式无效' };
    if (parsed.data.nodeId !== session.nodeId) return { ok: false, error: '记忆节点不匹配' };
    try {
      const entries = memoryService.saveMemoryEntries(parsed.data.nodeId, parsed.data.entries);
      broadcast(EVENTS.memoryUpdated, { nodeId: parsed.data.nodeId, count: entries.length });
      return { ok: true, entries };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });

  ipcMain.handle(IPC.flowLoad, (): FlowGraph | null => persistence.loadFlow());

  ipcMain.handle(IPC.flowSave, (_event, rawGraph: unknown) => {
    const parsed = flowGraphSchema.safeParse(rawGraph);
    if (!parsed.success) return { ok: false, error: '流程数据结构无效' };
    return persistence.saveFlow(parsed.data);
  });

  ipcMain.handle(IPC.flowExport, async (event, rawGraph: unknown) => {
    const parsed = flowGraphSchema.safeParse(rawGraph);
    if (!parsed.success) return { ok: false, error: '流程数据结构无效' };
    return persistence.exportFlow(parentWindowOf(event), parsed.data);
  });

  ipcMain.handle(IPC.flowImport, async (event) => {
    return persistence.importFlow(parentWindowOf(event));
  });

  ipcMain.handle(IPC.flowRun, async (event, rawRequest: unknown) => {
    const parsed = flowRunRequestSchema.safeParse(rawRequest);
    if (!parsed.success) {
      return {
        runId: randomUUID(),
        ok: false,
        outputs: [],
        debugLogs: [],
        error: '流程请求数据无效',
        warnings: [],
      };
    }
    const result = await runFlow(parsed.data, {
      getSettings: () => settingsService.getPublicSettings(),
      resolveApiKey: (nodeId, useGlobal) => settingsService.resolveNodeApiKey(nodeId, useGlobal),
      readKnowledge: (kbId) => knowledgeService.getKnowledgeContent(kbId),
      readMemory: (nodeId) => memoryService.getMemoryEntries(nodeId),
      appendMemory: (nodeId, input) => {
        const entries = memoryService.appendConversationMemory(nodeId, input);
        broadcast(EVENTS.memoryUpdated, { nodeId, count: entries.length });
      },
      callModel: (request) => chatCompletion(request),
      sendStatus: (statusEvent) => {
        if (!event.sender.isDestroyed()) event.sender.send(EVENTS.flowNodeStatus, statusEvent);
      },
    });
    if (result.debugLogs.length > 0) {
      const logs = appendDebugLogs(result.debugLogs);
      broadcast(EVENTS.debugConsoleUpdated, logs);
    }
    return result;
  });

  ipcMain.handle(IPC.chatLoad, (): ChatMessage[] => persistence.loadChat());

  ipcMain.handle(IPC.chatSave, (_event, rawMessages: unknown) => {
    const parsed = chatMessageSchema.array().max(500).safeParse(rawMessages);
    if (!parsed.success) return { ok: false, error: '对话数据无效' };
    return persistence.saveChat(parsed.data);
  });

  ipcMain.handle(IPC.knowledgeList, () => knowledgeService.listKnowledgeBases());

  ipcMain.handle(IPC.knowledgeTree, (_event, rawInput: unknown) => {
    const parsed = knowledgeKbInputSchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: '知识库参数无效' };
    try {
      return {
        ok: true,
        entries: knowledgeStore.listKnowledgeTree(
          knowledgeService.resolveKnowledgeRoot(),
          parsed.data,
        ),
      };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(IPC.knowledgeCreateBase, (_event, rawInput: unknown) => {
    const parsed = knowledgeCreateBaseInputSchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: '知识库名称无效' };
    return knowledgeMutation(() =>
      knowledgeStore.createKnowledgeBase(knowledgeService.resolveKnowledgeRoot(), parsed.data),
    );
  });

  ipcMain.handle(IPC.knowledgeDeleteBase, (_event, rawInput: unknown) => {
    const parsed = knowledgeKbInputSchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: '知识库参数无效' };
    return knowledgeMutation(() => {
      knowledgeStore.deleteKnowledgeBase(knowledgeService.resolveKnowledgeRoot(), parsed.data);
    });
  });

  ipcMain.handle(IPC.knowledgeCreateFolder, (_event, rawInput: unknown) => {
    const parsed = knowledgeCreateFolderInputSchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: '文件夹名称无效' };
    return knowledgeMutation(() =>
      knowledgeStore.createKnowledgeFolder(knowledgeService.resolveKnowledgeRoot(), parsed.data),
    );
  });

  ipcMain.handle(IPC.knowledgeCreateMarkdown, (_event, rawInput: unknown) => {
    const parsed = knowledgeCreateMarkdownInputSchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: '文件名无效' };
    return knowledgeMutation(() =>
      knowledgeStore.createKnowledgeMarkdown(knowledgeService.resolveKnowledgeRoot(), parsed.data),
    );
  });

  ipcMain.handle(IPC.knowledgeRenameEntry, (_event, rawInput: unknown) => {
    const parsed = knowledgeRenameEntryInputSchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: '重命名参数无效' };
    return knowledgeMutation(() =>
      knowledgeStore.renameKnowledgeEntry(knowledgeService.resolveKnowledgeRoot(), parsed.data),
    );
  });

  ipcMain.handle(IPC.knowledgeDeleteEntry, (_event, rawInput: unknown) => {
    const parsed = knowledgeDeleteEntryInputSchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: '删除参数无效' };
    return knowledgeMutation(() => {
      knowledgeStore.deleteKnowledgeEntry(knowledgeService.resolveKnowledgeRoot(), parsed.data);
    });
  });

  ipcMain.handle(IPC.knowledgeEditorOpen, (event, rawInput: unknown) => {
    const parsed = knowledgeEditorOpenInputSchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: '编辑器参数无效' };
    const parent = parentWindowOf(event);
    if (!parent) return { ok: false, error: '无法找到主窗口' };
    for (const session of knowledgeEditorSessions.values()) {
      if (session.dialog.isDestroyed()) continue;
      if (session.kbId === parsed.data.kbId && session.path === parsed.data.path) {
        if (session.dialog.isMinimized()) session.dialog.restore();
        session.dialog.focus();
        return { ok: true, path: session.path };
      }
      session.dialog.focus();
      return { ok: false, error: '已有打开的 Markdown 编辑窗口' };
    }
    try {
      const document = knowledgeStore.readKnowledgeMarkdown(
        knowledgeService.resolveKnowledgeRoot(),
        parsed.data,
      );
      const dialog = createKnowledgeEditorWindow(parent);
      const id = dialog.webContents.id;
      const session: KnowledgeEditorSession = {
        dialog,
        kbId: document.kbId,
        kbName: document.kbName,
        path: document.path,
        content: document.content,
      };
      knowledgeEditorSessions.set(id, session);
      dialog.on('closed', () => {
        knowledgeEditorSessions.delete(id);
      });
      return { ok: true, path: document.path };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(IPC.knowledgeEditorGetBootstrap, (event) => {
    const session = knowledgeEditorSessions.get(event.sender.id);
    if (!session) throw new Error('当前窗口不是 Markdown 编辑窗口');
    return {
      kbId: session.kbId,
      kbName: session.kbName,
      path: session.path,
      content: session.content,
    };
  });

  ipcMain.handle(IPC.knowledgeEditorSave, (event, rawInput: unknown) => {
    const session = knowledgeEditorSessions.get(event.sender.id);
    if (!session) return { ok: false, error: '当前窗口不是 Markdown 编辑窗口' };
    const parsed = knowledgeEditorSaveInputSchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: 'Markdown 内容格式无效' };
    return knowledgeMutation(() => {
      knowledgeStore.writeKnowledgeMarkdown(knowledgeService.resolveKnowledgeRoot(), {
        kbId: session.kbId,
        path: session.path,
        content: parsed.data.content,
      });
      session.content = parsed.data.content;
    });
  });

  ipcMain.handle(IPC.openExternal, async (_event, rawUrl: unknown) => {
    if (typeof rawUrl !== 'string') throw new Error('无效链接');
    await openExternalSafe(rawUrl);
  });
}
