import { z } from 'zod';

export const reasoningLevelSchema = z.object({
  label: z.string().trim().min(1).max(60),
  value: z.string().trim().min(1).max(160),
});
export type ReasoningLevel = z.infer<typeof reasoningLevelSchema>;

export const DEFAULT_REASONING_LEVELS: readonly ReasoningLevel[] = [
  { label: 'low', value: 'low' },
  { label: 'medium', value: 'medium' },
  { label: 'high', value: 'high' },
  { label: 'max', value: 'max' },
];

export function createDefaultReasoningLevels(): ReasoningLevel[] {
  return DEFAULT_REASONING_LEVELS.map((level) => ({ ...level }));
}

export const llmModelSchema = z.object({
  id: z.string().trim().min(1).max(200),
  displayName: z.string().trim().max(200).optional(),
  contextWindow: z.number().int().min(1024).max(100_000_000),
  maxOutputTokens: z.number().int().min(1).max(10_000_000).optional(),
  reasoningEnabled: z.boolean(),
  reasoningLevels: z.array(reasoningLevelSchema).max(30),
});
export type LlmModelConfig = z.infer<typeof llmModelSchema>;

/** Settings safe to send to renderer windows. Secrets never cross IPC. */
export const globalLlmSettingsSchema = z.object({
  baseUrl: z.string(),
  apiKeySet: z.boolean(),
  models: z.array(llmModelSchema),
  defaultModelId: z.string().nullable(),
  requestTimeoutMs: z.number().int().min(5_000).max(600_000),
});
export type GlobalLlmSettings = z.infer<typeof globalLlmSettingsSchema>;

export const llmSettingsUpdateSchema = z.object({
  baseUrl: z.string().max(2000),
  apiKey: z.string().max(20_000).optional(),
  clearApiKey: z.boolean().optional(),
  models: z.array(llmModelSchema).max(200),
  defaultModelId: z.string().nullable(),
  requestTimeoutMs: z.number().int().min(5_000).max(600_000),
});
export type LlmSettingsUpdate = z.infer<typeof llmSettingsUpdateSchema>;

export const fetchModelsInputSchema = z.object({
  baseUrl: z.string().trim().min(1).max(2000),
  apiKey: z.string().max(20_000).optional(),
  nodeId: z.string().min(1).max(160).optional(),
});
export type FetchModelsInput = z.infer<typeof fetchModelsInputSchema>;

export const inputNodeDataSchema = z.object({
  label: z.string().max(120).optional(),
});
export type InputNodeData = z.infer<typeof inputNodeDataSchema>;

export const outputNodeDataSchema = z.object({
  label: z.string().max(120).optional(),
});
export type OutputNodeData = z.infer<typeof outputNodeDataSchema>;

export const knowledgeNodeDataSchema = z.object({
  kbId: z.string().nullable(),
  label: z.string().max(120).optional(),
});
export type KnowledgeNodeData = z.infer<typeof knowledgeNodeDataSchema>;

export const memoryNodeDataSchema = z.object({
  label: z.string().max(120).optional(),
});
export type MemoryNodeData = z.infer<typeof memoryNodeDataSchema>;

export const debugNodeDataSchema = z.object({
  label: z.string().max(120).optional(),
});
export type DebugNodeData = z.infer<typeof debugNodeDataSchema>;

export const llmNodeDataSchema = z.object({
  label: z.string().max(120).optional(),
  useGlobal: z.boolean(),
  baseUrlOverride: z.string().max(2000).optional(),
  modelOverride: llmModelSchema.optional(),
  reasoningLevel: z.string().nullable().optional(),
  systemPrompt: z.string().max(50_000).optional(),
});
export type LlmNodeData = z.infer<typeof llmNodeDataSchema>;

const positionSchema = z.object({ x: z.number(), y: z.number() });
const nodeBase = { id: z.string().min(1).max(160), position: positionSchema };

export const flowNodeSchema = z.discriminatedUnion('type', [
  z.object({ ...nodeBase, type: z.literal('input'), data: inputNodeDataSchema }),
  z.object({ ...nodeBase, type: z.literal('llm'), data: llmNodeDataSchema }),
  z.object({ ...nodeBase, type: z.literal('knowledge'), data: knowledgeNodeDataSchema }),
  z.object({ ...nodeBase, type: z.literal('memory'), data: memoryNodeDataSchema }),
  z.object({ ...nodeBase, type: z.literal('debug'), data: debugNodeDataSchema }),
  z.object({ ...nodeBase, type: z.literal('output'), data: outputNodeDataSchema }),
]);
export type FlowNode = z.infer<typeof flowNodeSchema>;
export type FlowNodeKind = FlowNode['type'];

export const edgeBendPointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});
export type EdgeBendPoint = z.infer<typeof edgeBendPointSchema>;

export const flowEdgeSchema = z.object({
  id: z.string().min(1).max(200),
  source: z.string().min(1).max(160),
  target: z.string().min(1).max(160),
  sourceHandle: z.string().max(60).nullable().optional(),
  targetHandle: z.string().max(60).nullable().optional(),
  bendPoint: edgeBendPointSchema.optional(),
});
export type FlowEdge = z.infer<typeof flowEdgeSchema>;

export const flowGraphSchema = z.object({
  version: z.literal(1),
  nodes: z.array(flowNodeSchema).max(500),
  edges: z.array(flowEdgeSchema).max(2000),
});
export type FlowGraph = z.infer<typeof flowGraphSchema>;

export const chatMessageSchema = z.object({
  id: z.string().min(1).max(160),
  role: z.enum(['user', 'assistant']),
  content: z.string().max(1_000_000),
  createdAt: z.string().max(80),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const memoryEntrySchema = z.object({
  id: z.string().min(1).max(160),
  title: z.string().trim().min(1).max(200),
  content: z.string().trim().min(1).max(50_000),
  createdAt: z.string().max(80),
  updatedAt: z.string().max(80),
});
export type MemoryEntry = z.infer<typeof memoryEntrySchema>;

export const memoryEntriesSchema = z.array(memoryEntrySchema).max(500);

export const memoryNodeInputSchema = z.object({
  nodeId: z.string().min(1).max(160),
});
export type MemoryNodeInput = z.infer<typeof memoryNodeInputSchema>;

export const memoryManagerOpenInputSchema = memoryNodeInputSchema.extend({
  label: z.string().max(120).optional(),
});
export type MemoryManagerOpenInput = z.infer<typeof memoryManagerOpenInputSchema>;

export const memoryManagerSaveInputSchema = memoryNodeInputSchema.extend({
  entries: memoryEntriesSchema,
});
export type MemoryManagerSaveInput = z.infer<typeof memoryManagerSaveInputSchema>;

export interface MemoryUpdatedEvent {
  nodeId: string;
  count: number;
}

export const nodeSettingsOpenInputSchema = z.object({
  nodeId: z.string().min(1).max(160),
  data: llmNodeDataSchema,
});

export const nodeSettingsSubmitSchema = z.object({
  data: llmNodeDataSchema,
  apiKey: z.string().max(20_000).optional(),
  clearApiKey: z.boolean().optional(),
});
export type NodeSettingsSubmit = z.infer<typeof nodeSettingsSubmitSchema>;

export const promptEditorOpenInputSchema = z.object({
  nodeId: z.string().min(1).max(160),
  systemPrompt: z.string().max(50_000),
});

export const promptEditorSubmitSchema = z.object({
  systemPrompt: z.string().max(50_000),
});
export type PromptEditorSubmit = z.infer<typeof promptEditorSubmitSchema>;

export const flowRunRequestSchema = z.object({
  graph: flowGraphSchema,
  userInput: z.string().max(200_000),
  history: z.array(chatMessageSchema).max(500),
});
export type FlowRunRequest = z.infer<typeof flowRunRequestSchema>;

export interface FlowRunOutput {
  nodeId: string;
  text: string;
}

export interface DebugLogEntry {
  id: string;
  runId: string;
  nodeId: string;
  nodeLabel: string;
  dataType: 'prompt' | 'knowledge' | 'memory';
  content: string;
  timestamp: string;
}

export interface FlowRunResult {
  runId: string;
  ok: boolean;
  outputs: FlowRunOutput[];
  debugLogs: DebugLogEntry[];
  error?: string;
  warnings: string[];
}

export type NodeRunStatus = 'running' | 'success' | 'error';

export interface FlowNodeStatusEvent {
  runId: string;
  nodeId: string;
  status: NodeRunStatus;
  error?: string;
}

export interface KnowledgeBaseInfo {
  id: string;
  name: string;
  description?: string;
  markdownCount: number;
  totalChars: number;
  approxTokens: number;
}

export type KnowledgeEntryKind = 'folder' | 'file';

export interface KnowledgeTreeEntry {
  name: string;
  path: string;
  kind: KnowledgeEntryKind;
  children?: KnowledgeTreeEntry[];
}

export type KnowledgeTreeResult =
  { ok: true; entries: KnowledgeTreeEntry[] } | { ok: false; error: string };

export type KnowledgeMutationResult = { ok: true; path?: string } | { ok: false; error: string };

export const knowledgeKbInputSchema = z.object({
  kbId: z.string().min(1).max(160),
});
export type KnowledgeKbInput = z.infer<typeof knowledgeKbInputSchema>;

export const knowledgeCreateBaseInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
});
export type KnowledgeCreateBaseInput = z.infer<typeof knowledgeCreateBaseInputSchema>;

export const knowledgeCreateFolderInputSchema = z.object({
  kbId: z.string().min(1).max(160),
  parentPath: z.string().max(2000),
  name: z.string().trim().min(1).max(160),
});
export type KnowledgeCreateFolderInput = z.infer<typeof knowledgeCreateFolderInputSchema>;

export const knowledgeCreateMarkdownInputSchema = knowledgeCreateFolderInputSchema;
export type KnowledgeCreateMarkdownInput = z.infer<typeof knowledgeCreateMarkdownInputSchema>;

export const knowledgeRenameEntryInputSchema = z.object({
  kbId: z.string().min(1).max(160),
  path: z.string().min(1).max(2000),
  kind: z.enum(['folder', 'file']),
  name: z.string().trim().min(1).max(160),
});
export type KnowledgeRenameEntryInput = z.infer<typeof knowledgeRenameEntryInputSchema>;

export const knowledgeDeleteEntryInputSchema = z.object({
  kbId: z.string().min(1).max(160),
  path: z.string().min(1).max(2000),
  kind: z.enum(['folder', 'file']),
});
export type KnowledgeDeleteEntryInput = z.infer<typeof knowledgeDeleteEntryInputSchema>;

export const knowledgeEditorOpenInputSchema = z.object({
  kbId: z.string().min(1).max(160),
  path: z.string().min(1).max(2000),
});
export type KnowledgeEditorOpenInput = z.infer<typeof knowledgeEditorOpenInputSchema>;

export const knowledgeEditorSaveInputSchema = z.object({
  content: z.string().max(1_000_000),
});
export type KnowledgeEditorSaveInput = z.infer<typeof knowledgeEditorSaveInputSchema>;

export const knowledgeEditorBootstrapSchema = z.object({
  kbId: z.string(),
  kbName: z.string(),
  path: z.string(),
  content: z.string(),
});
export type KnowledgeEditorBootstrap = z.infer<typeof knowledgeEditorBootstrapSchema>;

export type FetchModelsResult =
  | { ok: true; models: LlmModelConfig[]; endpoint: string; messages: string[] }
  | { ok: false; error: string };
