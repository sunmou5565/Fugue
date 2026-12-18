import { randomUUID } from 'node:crypto';
import type {
  DebugLogEntry,
  FlowEdge,
  FlowNode,
  FlowNodeStatusEvent,
  FlowRunOutput,
  FlowRunRequest,
  FlowRunResult,
  GlobalLlmSettings,
  LlmModelConfig,
  MemoryEntry,
} from '@shared/schemas';
import { getConnectionDataType, topologicalOrder, validateFlowGraph } from '@shared/flow';
import { estimateTokens, truncateTextToTokenBudget } from '@shared/text';
import type { ChatMessageInput } from './modelDiscovery';
import type { KnowledgeContent } from './knowledgeService';

export interface ModelCallRequest {
  baseUrl: string;
  apiKey?: string;
  model: LlmModelConfig;
  messages: ChatMessageInput[];
  reasoningValue?: string;
  timeoutMs: number;
}

export interface FlowRunnerHooks {
  getSettings(): GlobalLlmSettings;
  resolveApiKey(nodeId: string, useGlobal: boolean): string | undefined;
  readKnowledge(kbId: string): KnowledgeContent;
  readMemory(nodeId: string): MemoryEntry[];
  appendMemory(nodeId: string, input: { prompt: string; response: string }): void;
  callModel(request: ModelCallRequest): Promise<string>;
  sendStatus(event: FlowNodeStatusEvent): void;
}

function messageOverhead(messages: ChatMessageInput[]): number {
  return messages.reduce((sum, message) => sum + 4 + estimateTokens(message.content), 0);
}

function asMessage(role: 'system' | 'user' | 'assistant', content: string): ChatMessageInput {
  return { role, content };
}

function addEdge(map: Map<string, FlowEdge[]>, key: string, edge: FlowEdge): void {
  const list = map.get(key);
  if (list) list.push(edge);
  else map.set(key, [edge]);
}

export async function runFlow(
  request: FlowRunRequest,
  hooks: FlowRunnerHooks,
): Promise<FlowRunResult> {
  const runId = randomUUID();
  const warnings: string[] = [];
  const outputs: FlowRunOutput[] = [];
  const debugLogs: DebugLogEntry[] = [];
  const issues = validateFlowGraph(request.graph);
  if (issues.length > 0) {
    return {
      runId,
      ok: false,
      outputs,
      debugLogs,
      error: `流程无效：${issues.join('；')}`,
      warnings,
    };
  }
  let ordered = topologicalOrder(request.graph);
  if (ordered.length !== request.graph.nodes.length) {
    // Memory links may form read/write feedback loops; execute by non-memory dependencies then.
    ordered = topologicalOrder(request.graph, { ignoreMemory: true });
  }
  if (ordered.length !== request.graph.nodes.length) {
    return { runId, ok: false, outputs, debugLogs, error: '节点图中存在环路', warnings };
  }

  const nodeById = new Map<string, FlowNode>(request.graph.nodes.map((node) => [node.id, node]));
  const promptInputs = new Map<string, FlowEdge[]>();
  const knowledgeInputs = new Map<string, FlowEdge[]>();
  const memoryBySource = new Map<string, FlowEdge[]>();
  const memoryByTarget = new Map<string, FlowEdge[]>();
  const knowledgeOutputs = new Map<string, KnowledgeContent[]>();
  for (const edge of request.graph.edges) {
    const dataType = getConnectionDataType(
      nodeById.get(edge.source),
      nodeById.get(edge.target),
      edge.sourceHandle,
      edge.targetHandle,
      request.graph.edges,
    );
    if (dataType === 'knowledge') {
      addEdge(knowledgeInputs, edge.target, edge);
    } else if (dataType === 'memory') {
      addEdge(memoryBySource, edge.source, edge);
      addEdge(memoryByTarget, edge.target, edge);
    } else if (dataType === 'prompt') {
      addEdge(promptInputs, edge.target, edge);
    }
  }

  const inputNodes = request.graph.nodes.filter((node) => node.type === 'input');
  const outputNodes = request.graph.nodes.filter((node) => node.type === 'output');
  if (inputNodes.length === 0) {
    return { runId, ok: false, outputs, debugLogs, error: '流程缺少输入节点', warnings };
  }
  if (outputNodes.length === 0) {
    return { runId, ok: false, outputs, debugLogs, error: '流程缺少输出节点', warnings };
  }

  const nodeOutputs = new Map<string, string>();
  let currentNode: FlowNode | null = null;

  const emitStatus = (
    node: FlowNode,
    status: FlowNodeStatusEvent['status'],
    error?: string,
  ): void => {
    try {
      const event: FlowNodeStatusEvent = { runId, nodeId: node.id, status };
      if (error !== undefined) event.error = error;
      hooks.sendStatus(event);
    } catch {
      // UI status updates must never break a running flow
    }
  };

  const collectKnowledgeEntries = (sourceNode: FlowNode | undefined): KnowledgeContent[] => {
    if (!sourceNode) throw new Error('知识库连接无效');
    if (sourceNode.type === 'knowledge') {
      if (!sourceNode.data.kbId) throw new Error('知识库节点尚未选择知识库');
      const content = hooks.readKnowledge(sourceNode.data.kbId);
      if (!content.text.trim()) throw new Error(`知识库内容为空：${content.name}`);
      return [content];
    }
    if (sourceNode.type === 'debug') {
      return knowledgeOutputs.get(sourceNode.id) ?? [];
    }
    throw new Error('知识库连接无效');
  };

  const collectMemoryEntries = (
    nodeId: string,
    visited: Set<string> = new Set<string>(),
  ): MemoryEntry[] => {
    if (visited.has(nodeId)) return [];
    const node = nodeById.get(nodeId);
    if (!node) return [];
    if (node.type === 'memory') return hooks.readMemory(node.id);
    if (node.type === 'debug') {
      visited.add(nodeId);
      const collected: MemoryEntry[] = [];
      for (const edge of memoryByTarget.get(nodeId) ?? []) {
        const sourceNode = nodeById.get(edge.source);
        if (sourceNode?.type === 'memory' || sourceNode?.type === 'debug') {
          collected.push(...collectMemoryEntries(sourceNode.id, visited));
        }
      }
      return collected;
    }
    return [];
  };

  try {
    for (const node of ordered) {
      currentNode = node;
      emitStatus(node, 'running');

      if (node.type === 'input') {
        nodeOutputs.set(node.id, request.userInput);
        emitStatus(node, 'success');
        currentNode = null;
        continue;
      }

      if (node.type === 'knowledge') {
        emitStatus(node, 'success');
        currentNode = null;
        continue;
      }

      if (node.type === 'memory') {
        emitStatus(node, 'success');
        currentNode = null;
        continue;
      }

      if (node.type === 'debug') {
        const nodeLabel = node.data.label?.trim() || '调试输出';
        let hasIncoming = false;
        const incomingPrompt = promptInputs.get(node.id) ?? [];
        if (incomingPrompt.length > 0) {
          hasIncoming = true;
          const text = incomingPrompt
            .map((edge) => nodeOutputs.get(edge.source) ?? '')
            .filter((part) => part.trim().length > 0)
            .join('\n\n');
          if (!text.trim()) throw new Error('调试输出节点收到的 Prompt 内容为空');
          nodeOutputs.set(node.id, text);
          debugLogs.push({
            id: randomUUID(),
            runId,
            nodeId: node.id,
            nodeLabel,
            dataType: 'prompt',
            content: text,
            timestamp: new Date().toISOString(),
          });
        }

        const incomingKnowledge = knowledgeInputs.get(node.id) ?? [];
        if (incomingKnowledge.length > 0) {
          hasIncoming = true;
          const entries: KnowledgeContent[] = [];
          for (const edge of incomingKnowledge) {
            entries.push(...collectKnowledgeEntries(nodeById.get(edge.source)));
          }
          knowledgeOutputs.set(node.id, entries);
          if (entries.length > 0) {
            const content = entries
              .map(
                (entry) =>
                  `以下是知识库「${entry.name}」读取的资料（${entry.fileCount} 篇 Markdown 原文）：\n\n${entry.text}`,
              )
              .join('\n\n');
            debugLogs.push({
              id: randomUUID(),
              runId,
              nodeId: node.id,
              nodeLabel,
              dataType: 'knowledge',
              content,
              timestamp: new Date().toISOString(),
            });
          }
        }

        const incomingMemory = memoryByTarget.get(node.id) ?? [];
        if (incomingMemory.length > 0) {
          hasIncoming = true;
          const entries: MemoryEntry[] = [];
          for (const edge of incomingMemory) {
            const sourceNode = nodeById.get(edge.source);
            if (sourceNode?.type === 'memory' || sourceNode?.type === 'debug') {
              entries.push(...collectMemoryEntries(sourceNode.id));
            }
          }
          if (entries.length > 0) {
            const content = entries
              .map((entry) => `## ${entry.title}\n\n${entry.content}`)
              .join('\n\n---\n\n');
            debugLogs.push({
              id: randomUUID(),
              runId,
              nodeId: node.id,
              nodeLabel,
              dataType: 'memory',
              content,
              timestamp: new Date().toISOString(),
            });
          }
        }

        if (!hasIncoming) throw new Error('调试输出节点没有输入连接');
        emitStatus(node, 'success');
        currentNode = null;
        continue;
      }

      if (node.type === 'output') {
        const incoming = promptInputs.get(node.id) ?? [];
        if (incoming.length === 0) throw new Error('输出节点没有输入连接');
        const text = incoming
          .map((edge) => nodeOutputs.get(edge.source) ?? '')
          .filter((part) => part.trim().length > 0)
          .join('\n\n');
        if (!text.trim()) throw new Error('输出节点收到的内容为空');
        outputs.push({ nodeId: node.id, text });
        nodeOutputs.set(node.id, text);
        emitStatus(node, 'success');
        currentNode = null;
        continue;
      }

      if (node.type === 'llm') {
        const data = node.data;
        const incomingPrompts = promptInputs.get(node.id) ?? [];
        if (incomingPrompts.length === 0) throw new Error('LLM 节点没有 Prompt 输入连接');
        const prompt = incomingPrompts
          .map((edge) => nodeOutputs.get(edge.source) ?? '')
          .filter((part) => part.trim().length > 0)
          .join('\n\n');
        if (!prompt.trim()) throw new Error('LLM 节点收到的输入为空');

        const settings = hooks.getSettings();
        let baseUrl: string;
        let model: LlmModelConfig | undefined;
        if (data.useGlobal) {
          baseUrl = settings.baseUrl.trim();
          model = settings.models.find((candidate) => candidate.id === settings.defaultModelId);
          if (!model) throw new Error('尚未配置全局默认模型');
        } else {
          baseUrl = data.baseUrlOverride?.trim() || settings.baseUrl.trim();
          model = data.modelOverride;
          if (!model) throw new Error('LLM 节点尚未配置独立模型');
        }
        if (!baseUrl) throw new Error('尚未配置模型 API 地址');
        const apiKey = hooks.resolveApiKey(node.id, data.useGlobal);
        if (!apiKey) throw new Error('尚未配置 API Key');

        let reasoningValue: string | undefined;
        if (model.reasoningEnabled && data.reasoningLevel) {
          const level = model.reasoningLevels.find((item) => item.label === data.reasoningLevel);
          if (level) reasoningValue = level.value;
          else
            warnings.push(
              `LLM 节点 ${node.id} 选择的推理等级「${data.reasoningLevel}」在当前模型中不存在，已忽略`,
            );
        }

        const knowledgeEntries: KnowledgeContent[] = [];
        for (const kbEdge of knowledgeInputs.get(node.id) ?? []) {
          knowledgeEntries.push(...collectKnowledgeEntries(nodeById.get(kbEdge.source)));
        }

        const systemPrompt = data.systemPrompt?.trim() ?? '';
        const contextWindow = model.contextWindow;
        const reserveOutput = Math.min(
          model.maxOutputTokens ?? 4096,
          Math.max(512, Math.floor(contextWindow / 4)),
        );
        const inputBudget = Math.max(512, contextWindow - reserveOutput);

        const systemMessage: ChatMessageInput | null = systemPrompt
          ? asMessage('system', systemPrompt)
          : null;
        const userMessage = asMessage('user', prompt);
        const buildMessages = (): ChatMessageInput[] => {
          const result: ChatMessageInput[] = [];
          if (systemMessage) result.push(systemMessage);
          result.push(userMessage);
          return result;
        };
        let messages = buildMessages();
        if (messageOverhead(messages) > inputBudget) {
          throw new Error('输入内容超出模型上下文窗口');
        }

        if (knowledgeEntries.length > 0) {
          const names = knowledgeEntries.map((entry) => `「${entry.name}」`).join('');
          const combined = knowledgeEntries
            .map((entry) => {
              const header = `以下是从知识库「${entry.name}」读取的资料（${entry.fileCount} 篇 Markdown 原文）：\n\n`;
              return header + entry.text;
            })
            .join('\n\n');
          const remaining = inputBudget - messageOverhead(messages) - 4;
          if (remaining > 64) {
            const fit = truncateTextToTokenBudget(combined, remaining);
            if (fit.truncated) {
              warnings.push(`知识库${names}内容超出模型上下文窗口，已截断注入内容`);
            }
            const content = fit.truncated
              ? `${fit.text}\n\n[知识库内容因上下文窗口限制已截断]`
              : fit.text;
            if (systemMessage) {
              systemMessage.content = `${systemPrompt}\n\n${content}`;
              messages = buildMessages();
            } else {
              messages = [asMessage('system', content), ...messages];
            }
          } else {
            warnings.push(`模型上下文窗口不足以注入知识库${names}，本次未注入知识库内容`);
          }
        }

        const memoryBlocks: Array<{ label: string; text: string }> = [];
        for (const memoryEdge of memoryByTarget.get(node.id) ?? []) {
          const sourceNode = nodeById.get(memoryEdge.source);
          if (sourceNode?.type !== 'memory' && sourceNode?.type !== 'debug') continue;
          const entries = collectMemoryEntries(sourceNode.id);
          if (entries.length === 0) continue;
          const label = sourceNode.data.label?.trim() || '记忆';
          const text = entries
            .map((entry) => `## ${entry.title}\n\n${entry.content}`)
            .join('\n\n---\n\n');
          memoryBlocks.push({ label, text });
        }
        if (memoryBlocks.length > 0) {
          const names = [...new Set(memoryBlocks.map((block) => `「${block.label}」`))].join('');
          const combined = memoryBlocks
            .map((block) => `以下是从记忆节点「${block.label}」读取的记忆：\n\n${block.text}`)
            .join('\n\n');
          const remaining = inputBudget - messageOverhead(messages) - 4;
          if (remaining > 64) {
            const fit = truncateTextToTokenBudget(combined, remaining);
            if (fit.truncated) {
              warnings.push(`记忆${names}内容超出模型上下文窗口，已截断注入内容`);
            }
            const content = fit.truncated
              ? `${fit.text}\n\n[记忆内容因上下文窗口限制已截断]`
              : fit.text;
            if (systemMessage) {
              systemMessage.content = `${systemMessage.content}\n\n${content}`;
              messages = buildMessages();
            } else {
              messages = [asMessage('system', content), ...messages];
            }
          } else {
            warnings.push(`模型上下文窗口不足以注入记忆${names}，本次未注入记忆内容`);
          }
        }

        const text = await hooks.callModel({
          baseUrl,
          apiKey,
          model,
          messages,
          ...(reasoningValue ? { reasoningValue } : {}),
          timeoutMs: settings.requestTimeoutMs,
        });
        nodeOutputs.set(node.id, text);
        const writeContent = `**用户**\n\n${prompt}\n\n**助手**\n\n${text}`;
        const visitedMemoryTargets = new Set<string>([node.id]);
        const forwardMemoryWrites = (sourceId: string): void => {
          for (const memoryEdge of memoryBySource.get(sourceId) ?? []) {
            const targetNode = nodeById.get(memoryEdge.target);
            if (!targetNode) continue;
            if (targetNode.type === 'memory') {
              hooks.appendMemory(targetNode.id, { prompt, response: text });
            } else if (targetNode.type === 'debug') {
              if (visitedMemoryTargets.has(targetNode.id)) continue;
              visitedMemoryTargets.add(targetNode.id);
              debugLogs.push({
                id: randomUUID(),
                runId,
                nodeId: targetNode.id,
                nodeLabel: targetNode.data.label?.trim() || '调试输出',
                dataType: 'memory',
                content: writeContent,
                timestamp: new Date().toISOString(),
              });
              forwardMemoryWrites(targetNode.id);
            }
          }
        };
        forwardMemoryWrites(node.id);
        emitStatus(node, 'success');
        currentNode = null;
        continue;
      }
    }

    return {
      runId,
      ok: true,
      outputs,
      debugLogs,
      warnings: [...new Set(warnings)],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (currentNode) emitStatus(currentNode, 'error', message);
    return {
      runId,
      ok: false,
      outputs,
      debugLogs,
      error: message,
      warnings: [...new Set(warnings)],
    };
  }
}
