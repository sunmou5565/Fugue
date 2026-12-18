import type {
  ChatMessage,
  DebugLogEntry,
  FetchModelsInput,
  FetchModelsResult,
  FlowGraph,
  FlowNodeStatusEvent,
  FlowRunRequest,
  FlowRunResult,
  GlobalLlmSettings,
  KnowledgeBaseInfo,
  KnowledgeCreateBaseInput,
  KnowledgeCreateFolderInput,
  KnowledgeCreateMarkdownInput,
  KnowledgeDeleteEntryInput,
  KnowledgeEditorBootstrap,
  KnowledgeEditorOpenInput,
  KnowledgeEditorSaveInput,
  KnowledgeKbInput,
  KnowledgeMutationResult,
  KnowledgeRenameEntryInput,
  KnowledgeTreeResult,
  LlmNodeData,
  LlmSettingsUpdate,
  MemoryEntry,
  MemoryManagerOpenInput,
  MemoryManagerSaveInput,
  MemoryNodeInput,
  MemoryUpdatedEvent,
  NodeSettingsSubmit,
  PromptEditorSubmit,
} from './schemas';

export interface SettingsSaveResult {
  ok: boolean;
  settings?: GlobalLlmSettings;
  error?: string;
}

export interface NodeSettingsBootstrap {
  nodeId: string;
  data: LlmNodeData;
  settings: GlobalLlmSettings;
  hasCustomApiKey: boolean;
}

export interface PromptEditorBootstrap {
  nodeId: string;
  systemPrompt: string;
}

export interface MemoryManagerBootstrap {
  nodeId: string;
  label?: string;
  entries: MemoryEntry[];
}

export type MemorySaveResult = { ok: true; entries: MemoryEntry[] } | { ok: false; error: string };

export interface GraphSaveResult {
  ok: boolean;
  error?: string;
}

export type FlowMenuAction = 'import' | 'export' | 'undo' | 'redo';

export type FlowExportResult =
  { ok: true; path: string } | { ok: false; canceled?: boolean; error?: string };

export type FlowImportResult =
  { ok: true; graph: FlowGraph } | { ok: false; canceled?: boolean; error?: string };

export interface FugueApi {
  openExternal(url: string): Promise<void>;
  settings: {
    get(): Promise<GlobalLlmSettings>;
    save(input: LlmSettingsUpdate): Promise<SettingsSaveResult>;
    fetchModels(input: FetchModelsInput): Promise<FetchModelsResult>;
    openWindow(): Promise<void>;
    onUpdated(listener: (settings: GlobalLlmSettings) => void): () => void;
  };
  nodeSettings: {
    open(input: { nodeId: string; data: LlmNodeData }): Promise<{ data: LlmNodeData } | null>;
    getBootstrap(): Promise<NodeSettingsBootstrap>;
    submit(input: NodeSettingsSubmit): Promise<void>;
    cancel(): Promise<void>;
  };
  promptEditor: {
    open(input: { nodeId: string; systemPrompt: string }): Promise<{ systemPrompt: string } | null>;
    getBootstrap(): Promise<PromptEditorBootstrap>;
    submit(input: PromptEditorSubmit): Promise<void>;
    cancel(): Promise<void>;
  };
  memory: {
    list(input: MemoryNodeInput): Promise<MemoryEntry[]>;
    openManager(input: MemoryManagerOpenInput): Promise<void>;
    getBootstrap(): Promise<MemoryManagerBootstrap>;
    saveEntries(input: MemoryManagerSaveInput): Promise<MemorySaveResult>;
    onUpdated(listener: (event: MemoryUpdatedEvent) => void): () => void;
  };
  flow: {
    load(): Promise<FlowGraph | null>;
    save(graph: FlowGraph): Promise<GraphSaveResult>;
    exportGraph(graph: FlowGraph): Promise<FlowExportResult>;
    importGraph(): Promise<FlowImportResult>;
    run(request: FlowRunRequest): Promise<FlowRunResult>;
    onNodeStatus(listener: (event: FlowNodeStatusEvent) => void): () => void;
    onMenuAction(listener: (action: FlowMenuAction) => void): () => void;
  };
  debugConsole: {
    getState(): Promise<DebugLogEntry[]>;
    clear(): Promise<void>;
    openWindow(): Promise<void>;
    getWindowState(): Promise<boolean>;
    onUpdated(listener: (logs: DebugLogEntry[]) => void): () => void;
    onWindowState(listener: (isOpen: boolean) => void): () => void;
  };
  chat: {
    load(): Promise<ChatMessage[]>;
    save(messages: ChatMessage[]): Promise<GraphSaveResult>;
  };
  knowledge: {
    list(): Promise<KnowledgeBaseInfo[]>;
    tree(input: KnowledgeKbInput): Promise<KnowledgeTreeResult>;
    createBase(input: KnowledgeCreateBaseInput): Promise<KnowledgeMutationResult>;
    deleteBase(input: KnowledgeKbInput): Promise<KnowledgeMutationResult>;
    createFolder(input: KnowledgeCreateFolderInput): Promise<KnowledgeMutationResult>;
    createMarkdown(input: KnowledgeCreateMarkdownInput): Promise<KnowledgeMutationResult>;
    renameEntry(input: KnowledgeRenameEntryInput): Promise<KnowledgeMutationResult>;
    deleteEntry(input: KnowledgeDeleteEntryInput): Promise<KnowledgeMutationResult>;
    openEditor(input: KnowledgeEditorOpenInput): Promise<KnowledgeMutationResult>;
    getEditorBootstrap(): Promise<KnowledgeEditorBootstrap>;
    saveEditor(input: KnowledgeEditorSaveInput): Promise<KnowledgeMutationResult>;
    onChanged(listener: () => void): () => void;
  };
}
