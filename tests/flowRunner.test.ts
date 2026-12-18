import { describe, expect, it } from 'vitest';
import {
  runFlow,
  type FlowRunnerHooks,
  type ModelCallRequest,
} from '../src/main/services/flowRunner';
import type { FlowGraph, GlobalLlmSettings, LlmNodeData } from '@shared/schemas';
import type { KnowledgeContent } from '../src/main/services/knowledgeService';

const settings: GlobalLlmSettings = {
  baseUrl: 'https://api.example.com/v1',
  apiKeySet: true,
  models: [
    {
      id: 'demo-model',
      contextWindow: 128_000,
      reasoningEnabled: true,
      reasoningLevels: [
        { label: 'low', value: 'low' },
        { label: 'high', value: 'high' },
      ],
    },
  ],
  defaultModelId: 'demo-model',
  requestTimeoutMs: 120_000,
};

function makeGraph(llm: LlmNodeData, withKnowledge = false): FlowGraph {
  return {
    version: 1,
    nodes: [
      { id: 'input-1', type: 'input', position: { x: 0, y: 0 }, data: {} },
      { id: 'llm-1', type: 'llm', position: { x: 100, y: 0 }, data: llm },
      { id: 'output-1', type: 'output', position: { x: 200, y: 0 }, data: {} },
      { id: 'kb-1', type: 'knowledge', position: { x: 100, y: 100 }, data: { kbId: 'sample-kb' } },
    ],
    edges: [
      {
        id: 'e1',
        source: 'input-1',
        target: 'llm-1',
        sourceHandle: 'prompt',
        targetHandle: 'prompt',
      },
      {
        id: 'e2',
        source: 'llm-1',
        target: 'output-1',
        sourceHandle: 'prompt',
        targetHandle: 'prompt',
      },
      ...(withKnowledge
        ? [
            {
              id: 'e3',
              source: 'kb-1',
              target: 'llm-1',
              sourceHandle: 'knowledge',
              targetHandle: 'knowledge',
            },
          ]
        : []),
    ],
  };
}

const knowledge: KnowledgeContent = {
  id: 'sample-kb',
  name: '测试知识库',
  text: 'KB-RULE：这是一条知识库规则。',
  fileCount: 1,
  chars: 20,
  approxTokens: 20,
};

function makeHooks(overrides: Partial<FlowRunnerHooks> = {}): {
  hooks: FlowRunnerHooks;
  requests: ModelCallRequest[];
  statusEvents: string[];
  appended: Array<{ nodeId: string; prompt: string; response: string }>;
} {
  const requests: ModelCallRequest[] = [];
  const statusEvents: string[] = [];
  const appended: Array<{ nodeId: string; prompt: string; response: string }> = [];
  const hooks: FlowRunnerHooks = {
    getSettings: () => settings,
    resolveApiKey: () => 'test-key',
    readKnowledge: () => knowledge,
    readMemory: () => [],
    appendMemory: (nodeId, input) => {
      appended.push({ nodeId, ...input });
    },
    callModel: async (request) => {
      requests.push(request);
      return '模型回答';
    },
    sendStatus: (event) => statusEvents.push(`${event.nodeId}:${event.status}`),
    ...overrides,
  };
  return { hooks, requests, statusEvents, appended };
}

describe('flow runner', () => {
  it('passes the user prompt through input → llm → output', async () => {
    const { hooks, requests, statusEvents } = makeHooks();
    const result = await runFlow(
      {
        graph: makeGraph({ useGlobal: true, reasoningLevel: 'high' }),
        userInput: '你好',
        history: [],
      },
      hooks,
    );
    expect(result.ok).toBe(true);
    expect(result.outputs).toEqual([{ nodeId: 'output-1', text: '模型回答' }]);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.messages.at(-1)).toEqual({ role: 'user', content: '你好' });
    expect(requests[0]?.reasoningValue).toBe('high');
    expect(statusEvents).toContain('llm-1:running');
    expect(statusEvents).toContain('llm-1:success');
  });

  it('injects connected memory-node entries instead of raw chat history', async () => {
    const history = [
      {
        id: 'm1',
        role: 'user' as const,
        content: '上一轮问题',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'm2',
        role: 'assistant' as const,
        content: '上一轮回答',
        createdAt: '2026-01-01T00:00:01.000Z',
      },
    ];
    const memoryEntries = [
      {
        id: 'memory-entry-1',
        title: '既往史',
        content: '患者对青霉素过敏。',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    const graph = makeGraph({ useGlobal: true });
    graph.nodes.push({
      id: 'memory-1',
      type: 'memory',
      position: { x: 200, y: 300 },
      data: { label: '长期记忆' },
    });
    graph.edges.push({
      id: 'memory-read-1',
      source: 'memory-1',
      target: 'llm-1',
      sourceHandle: 'memory',
      targetHandle: 'memory',
    });
    const { hooks, requests } = makeHooks({
      readMemory: (nodeId) => (nodeId === 'memory-1' ? memoryEntries : []),
    });
    const result = await runFlow({ graph, userInput: '新问题', history }, hooks);
    expect(result.ok).toBe(true);
    const messages = requests[0]?.messages ?? [];
    expect(messages[0]?.role).toBe('system');
    expect(messages[0]?.content).toContain('长期记忆');
    expect(messages[0]?.content).toContain('既往史');
    expect(messages[0]?.content).toContain('青霉素过敏');
    expect(messages.map((message) => message.content).join('\n')).not.toContain('上一轮问题');
    expect(messages.at(-1)).toEqual({ role: 'user', content: '新问题' });

    const withoutMemory = makeHooks();
    await runFlow(
      { graph: makeGraph({ useGlobal: true }), userInput: '新问题', history },
      withoutMemory.hooks,
    );
    expect(
      withoutMemory.requests[0]?.messages.map((message) => message.content).join('\n'),
    ).not.toContain('上一轮回答');
  });

  it('writes each LLM response to connected memory nodes after the call', async () => {
    const graph = makeGraph({ useGlobal: true });
    graph.nodes.push({
      id: 'memory-1',
      type: 'memory',
      position: { x: 200, y: 300 },
      data: { label: '长期记忆' },
    });
    graph.edges.push({
      id: 'memory-write-1',
      source: 'llm-1',
      target: 'memory-1',
      sourceHandle: 'memory',
      targetHandle: 'memory',
    });
    const { hooks, appended } = makeHooks();
    const result = await runFlow({ graph, userInput: '新问题', history: [] }, hooks);
    expect(result.ok).toBe(true);
    expect(appended).toEqual([{ nodeId: 'memory-1', prompt: '新问题', response: '模型回答' }]);
  });

  it('supports a memory read/write feedback loop with the same LLM', async () => {
    const graph = makeGraph({ useGlobal: true });
    graph.nodes.push({
      id: 'memory-1',
      type: 'memory',
      position: { x: 200, y: 300 },
      data: { label: '长期记忆' },
    });
    graph.edges.push(
      {
        id: 'memory-write-1',
        source: 'llm-1',
        target: 'memory-1',
        sourceHandle: 'memory',
        targetHandle: 'memory',
      },
      {
        id: 'memory-read-1',
        source: 'memory-1',
        target: 'llm-1',
        sourceHandle: 'memory',
        targetHandle: 'memory',
      },
    );
    const entries = [
      {
        id: 'memory-entry-1',
        title: '旧记忆',
        content: '这条记忆应在调用前被读取。',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    const { hooks, requests, appended } = makeHooks({
      readMemory: (nodeId) => (nodeId === 'memory-1' ? entries : []),
    });
    const result = await runFlow({ graph, userInput: '继续', history: [] }, hooks);
    expect(result.ok).toBe(true);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.messages[0]?.content).toContain('旧记忆');
    expect(appended).toEqual([{ nodeId: 'memory-1', prompt: '继续', response: '模型回答' }]);
  });

  it('injects a connected knowledge base into the model messages', async () => {
    const { hooks, requests } = makeHooks();
    const result = await runFlow(
      {
        graph: makeGraph({ useGlobal: true }, true),
        userInput: '症状',
        history: [],
      },
      hooks,
    );
    expect(result.ok).toBe(true);
    expect(requests[0]?.messages[0]?.role).toBe('system');
    expect(requests[0]?.messages[0]?.content).toContain('KB-RULE');
  });

  it('injects every connected knowledge base into one LLM node', async () => {
    const graph = makeGraph({ useGlobal: true }, true);
    graph.nodes.push({
      id: 'kb-2',
      type: 'knowledge',
      position: { x: 200, y: 100 },
      data: { kbId: 'second' },
    });
    graph.edges.push({
      id: 'e4',
      source: 'kb-2',
      target: 'llm-1',
      sourceHandle: 'knowledge',
      targetHandle: 'knowledge',
    });
    const secondKnowledge: KnowledgeContent = {
      ...knowledge,
      id: 'second',
      name: '第二知识库',
      text: 'SECOND-KB-RULE：第二条知识库规则。',
    };
    const { hooks, requests } = makeHooks({
      readKnowledge: (kbId) => (kbId === 'second' ? secondKnowledge : knowledge),
    });
    const result = await runFlow({ graph, userInput: '综合判断', history: [] }, hooks);
    expect(result.ok).toBe(true);
    const system = requests[0]?.messages[0]?.content ?? '';
    expect(system).toContain('KB-RULE');
    expect(system).toContain('第二知识库');
    expect(system).toContain('SECOND-KB-RULE');
  });

  it('reports a structured error when credentials are missing', async () => {
    const { hooks, statusEvents } = makeHooks({ resolveApiKey: () => undefined });
    const result = await runFlow(
      { graph: makeGraph({ useGlobal: true }), userInput: '你好', history: [] },
      hooks,
    );
    expect(result.ok).toBe(false);
    expect(result.error).toContain('API Key');
    expect(statusEvents).toContain('llm-1:error');
  });

  it('logs content at a debug output node and passes it through unchanged', async () => {
    const graph = makeGraph({ useGlobal: true });
    graph.nodes.push({
      id: 'debug-1',
      type: 'debug',
      position: { x: 250, y: 100 },
      data: { label: '查看请求' },
    });
    graph.edges = graph.edges.filter((edge) => edge.id !== 'e1');
    graph.edges.push(
      {
        id: 'debug-in',
        source: 'input-1',
        target: 'debug-1',
        sourceHandle: 'prompt',
        targetHandle: 'any',
      },
      {
        id: 'debug-out',
        source: 'debug-1',
        target: 'llm-1',
        sourceHandle: 'any',
        targetHandle: 'prompt',
      },
    );
    const { hooks, requests } = makeHooks();
    const result = await runFlow({ graph, userInput: '调试输入', history: [] }, hooks);
    expect(result.ok).toBe(true);
    expect(result.outputs).toEqual([{ nodeId: 'output-1', text: '模型回答' }]);
    expect(requests[0]?.messages.at(-1)).toEqual({ role: 'user', content: '调试输入' });
    expect(result.debugLogs).toHaveLength(1);
    expect(result.debugLogs[0]).toMatchObject({
      nodeId: 'debug-1',
      nodeLabel: '查看请求',
      dataType: 'prompt',
      content: '调试输入',
    });
  });

  it('logs and passes knowledge through a debug output node', async () => {
    const graph = makeGraph({ useGlobal: true }, true);
    graph.edges = graph.edges.filter((edge) => edge.id !== 'e3');
    graph.nodes.push({
      id: 'debug-1',
      type: 'debug',
      position: { x: 210, y: 100 },
      data: { label: '查看知识' },
    });
    graph.edges.push(
      {
        id: 'kb-debug',
        source: 'kb-1',
        target: 'debug-1',
        sourceHandle: 'knowledge',
        targetHandle: 'any',
      },
      {
        id: 'debug-kb-llm',
        source: 'debug-1',
        target: 'llm-1',
        sourceHandle: 'any',
        targetHandle: 'knowledge',
      },
    );
    const { hooks, requests } = makeHooks();
    const result = await runFlow({ graph, userInput: '症状', history: [] }, hooks);
    expect(result.ok).toBe(true);
    expect(result.debugLogs).toHaveLength(1);
    expect(result.debugLogs[0]).toMatchObject({
      nodeId: 'debug-1',
      nodeLabel: '查看知识',
      dataType: 'knowledge',
    });
    expect(result.debugLogs[0]?.content).toContain('KB-RULE');
    expect(requests[0]?.messages[0]?.content).toContain('KB-RULE');
  });

  it('logs and passes memory reads and writes through debug output nodes', async () => {
    const graph = makeGraph({ useGlobal: true });
    graph.nodes.push(
      { id: 'memory-1', type: 'memory', position: { x: 160, y: 300 }, data: {} },
      {
        id: 'debug-read',
        type: 'debug',
        position: { x: 280, y: 300 },
        data: { label: '读取记忆' },
      },
      {
        id: 'debug-write',
        type: 'debug',
        position: { x: 400, y: 300 },
        data: { label: '写入记忆' },
      },
    );
    graph.edges.push(
      {
        id: 'memory-to-debug',
        source: 'memory-1',
        target: 'debug-read',
        sourceHandle: 'memory',
        targetHandle: 'any',
      },
      {
        id: 'debug-to-llm-memory',
        source: 'debug-read',
        target: 'llm-1',
        sourceHandle: 'any',
        targetHandle: 'memory',
      },
      {
        id: 'llm-to-debug-write',
        source: 'llm-1',
        target: 'debug-write',
        sourceHandle: 'memory',
        targetHandle: 'any',
      },
      {
        id: 'debug-write-to-memory',
        source: 'debug-write',
        target: 'memory-1',
        sourceHandle: 'any',
        targetHandle: 'memory',
      },
    );
    const entries = [
      {
        id: 'memory-entry-1',
        title: '旧记忆',
        content: '这条记忆会经过调试节点。',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    const { hooks, requests, appended } = makeHooks({
      readMemory: (nodeId) => (nodeId === 'memory-1' ? entries : []),
    });
    const result = await runFlow({ graph, userInput: '继续', history: [] }, hooks);
    expect(result.ok).toBe(true);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.messages[0]?.content).toContain('旧记忆');
    expect(appended).toEqual([{ nodeId: 'memory-1', prompt: '继续', response: '模型回答' }]);
    const memoryLogs = result.debugLogs.filter((entry) => entry.dataType === 'memory');
    expect(memoryLogs).toHaveLength(2);
    expect(memoryLogs.find((entry) => entry.nodeId === 'debug-read')?.content).toContain('旧记忆');
    expect(memoryLogs.find((entry) => entry.nodeId === 'debug-write')?.content).toContain(
      '**用户**\n\n继续',
    );
  });
});
