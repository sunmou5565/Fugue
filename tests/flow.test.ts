import { describe, expect, it } from 'vitest';
import type { FlowEdge, FlowGraph } from '@shared/schemas';
import {
  getDebugNodeDataType,
  isValidFlowConnection,
  topologicalOrder,
  validateFlowGraph,
  wouldCreateCycle,
} from '@shared/flow';

const promptEdge = (id: string, source: string, target: string): FlowEdge => ({
  id,
  source,
  target,
  sourceHandle: 'prompt',
  targetHandle: 'prompt',
});

const knowledgeEdge = (id: string, source: string, target: string): FlowEdge => ({
  id,
  source,
  target,
  sourceHandle: 'knowledge',
  targetHandle: 'knowledge',
});

const memoryEdge = (id: string, source: string, target: string): FlowEdge => ({
  id,
  source,
  target,
  sourceHandle: 'memory',
  targetHandle: 'memory',
});

function makeGraph(edges: FlowEdge[]): FlowGraph {
  return {
    version: 1,
    nodes: [
      { id: 'input-1', type: 'input', position: { x: 0, y: 0 }, data: {} },
      {
        id: 'llm-1',
        type: 'llm',
        position: { x: 200, y: 0 },
        data: { useGlobal: true },
      },
      { id: 'output-1', type: 'output', position: { x: 400, y: 0 }, data: {} },
      {
        id: 'knowledge-1',
        type: 'knowledge',
        position: { x: 200, y: 200 },
        data: { kbId: 'sample-kb' },
      },
    ],
    edges,
  };
}

describe('flow graph validation', () => {
  it('accepts a linear prompt chain with a knowledge edge', () => {
    const graph = makeGraph([
      promptEdge('e1', 'input-1', 'llm-1'),
      promptEdge('e2', 'llm-1', 'output-1'),
      knowledgeEdge('e3', 'knowledge-1', 'llm-1'),
    ]);
    expect(validateFlowGraph(graph)).toEqual([]);
    expect(topologicalOrder(graph).map((node) => node.id)).toEqual([
      'input-1',
      'knowledge-1',
      'llm-1',
      'output-1',
    ]);
  });

  it('rejects mismatched handles and dangling references', () => {
    const graph = makeGraph([
      {
        id: 'bad',
        source: 'knowledge-1',
        target: 'output-1',
        sourceHandle: 'knowledge',
        targetHandle: 'prompt',
      },
      promptEdge('missing', 'input-1', 'does-not-exist'),
    ]);
    const issues = validateFlowGraph(graph);
    expect(issues.some((issue) => issue.includes('端口类型不匹配'))).toBe(true);
    expect(issues.some((issue) => issue.includes('不存在的终点节点'))).toBe(true);
  });

  it('rejects cycles but accepts multiple knowledge inputs', () => {
    const graph = makeGraph([
      promptEdge('a', 'input-1', 'llm-1'),
      promptEdge('b', 'llm-1', 'output-1'),
      {
        id: 'back',
        source: 'output-1',
        target: 'llm-1',
        sourceHandle: 'prompt',
        targetHandle: 'prompt',
      },
      knowledgeEdge('k1', 'knowledge-1', 'llm-1'),
    ]);
    graph.nodes.push({
      id: 'knowledge-2',
      type: 'knowledge',
      position: { x: 200, y: 300 },
      data: { kbId: 'second' },
    });
    graph.edges.push(knowledgeEdge('k2', 'knowledge-2', 'llm-1'));
    const issues = validateFlowGraph(graph);
    expect(issues.some((issue) => issue.includes('环路'))).toBe(true);
    expect(issues.some((issue) => issue.includes('知识库输入'))).toBe(false);

    const acyclic = makeGraph([
      promptEdge('a', 'input-1', 'llm-1'),
      promptEdge('b', 'llm-1', 'output-1'),
      knowledgeEdge('k1', 'knowledge-1', 'llm-1'),
      knowledgeEdge('k2', 'knowledge-2', 'llm-1'),
    ]);
    acyclic.nodes.push({
      id: 'knowledge-2',
      type: 'knowledge',
      position: { x: 200, y: 300 },
      data: { kbId: 'second' },
    });
    expect(validateFlowGraph(acyclic)).toEqual([]);
  });
});

describe('connection helpers', () => {
  it('detects cycles for prompt connections', () => {
    const edges = [promptEdge('a', 'input-1', 'llm-1'), promptEdge('b', 'llm-1', 'output-1')];
    expect(wouldCreateCycle(edges, 'output-1', 'llm-1')).toBe(true);
    expect(wouldCreateCycle(edges, 'llm-1', 'output-1')).toBe(false);
    expect(wouldCreateCycle(edges, 'input-1', 'llm-1')).toBe(false);
    expect(wouldCreateCycle([], 'a', 'b')).toBe(false);
  });

  it('only allows knowledge output into an LLM knowledge input', () => {
    const graph = makeGraph([]);
    graph.nodes.push({
      id: 'llm-2',
      type: 'llm',
      position: { x: 400, y: 100 },
      data: { useGlobal: true },
    });
    expect(
      isValidFlowConnection(graph.nodes, [], {
        source: 'knowledge-1',
        target: 'llm-1',
        sourceHandle: 'knowledge',
        targetHandle: 'knowledge',
      }),
    ).toBe(true);
    expect(
      isValidFlowConnection(graph.nodes, [knowledgeEdge('k1', 'knowledge-1', 'llm-1')], {
        source: 'knowledge-1',
        target: 'llm-2',
        sourceHandle: 'knowledge',
        targetHandle: 'knowledge',
      }),
    ).toBe(true);
    expect(
      isValidFlowConnection(graph.nodes, [], {
        source: 'knowledge-1',
        target: 'output-1',
        sourceHandle: 'knowledge',
        targetHandle: 'prompt',
      }),
    ).toBe(false);
    expect(
      isValidFlowConnection(graph.nodes, [], {
        source: 'input-1',
        target: 'output-1',
        sourceHandle: 'prompt',
        targetHandle: 'prompt',
      }),
    ).toBe(true);
  });

  it('allows many-to-many memory links and memory feedback loops', () => {
    const graph = makeGraph([
      promptEdge('p1', 'input-1', 'llm-1'),
      promptEdge('p2', 'llm-1', 'output-1'),
    ]);
    graph.nodes.push(
      {
        id: 'llm-2',
        type: 'llm',
        position: { x: 400, y: 100 },
        data: { useGlobal: true },
      },
      { id: 'memory-1', type: 'memory', position: { x: 200, y: 300 }, data: { label: '长期记忆' } },
      { id: 'memory-2', type: 'memory', position: { x: 300, y: 300 }, data: {} },
    );
    graph.edges.push(
      memoryEdge('write-1', 'llm-1', 'memory-1'),
      memoryEdge('write-2', 'llm-2', 'memory-1'),
      memoryEdge('read-1', 'memory-1', 'llm-1'),
      memoryEdge('read-2', 'memory-1', 'llm-2'),
      memoryEdge('read-3', 'memory-2', 'llm-2'),
    );
    expect(validateFlowGraph(graph)).toEqual([]);
    expect(topologicalOrder(graph, { ignoreMemory: true })).toHaveLength(graph.nodes.length);

    expect(
      isValidFlowConnection(graph.nodes, graph.edges, {
        source: 'llm-1',
        target: 'memory-1',
        sourceHandle: 'memory',
        targetHandle: 'memory',
      }),
    ).toBe(false);
    expect(
      isValidFlowConnection(graph.nodes, graph.edges, {
        source: 'memory-2',
        target: 'memory-1',
        sourceHandle: 'memory',
        targetHandle: 'memory',
      }),
    ).toBe(false);
    expect(
      isValidFlowConnection(graph.nodes, graph.edges, {
        source: 'llm-1',
        target: 'memory-2',
        sourceHandle: 'memory',
        targetHandle: 'memory',
      }),
    ).toBe(true);
    expect(
      isValidFlowConnection(graph.nodes, graph.edges, {
        source: 'memory-2',
        target: 'llm-1',
        sourceHandle: 'memory',
        targetHandle: 'memory',
      }),
    ).toBe(true);
  });

  it('accepts every data type through one debug input and one debug output', () => {
    const graph = makeGraph([]);
    graph.nodes.push(
      {
        id: 'debug-1',
        type: 'debug',
        position: { x: 300, y: 100 },
        data: { label: '调试输出' },
      },
      {
        id: 'memory-1',
        type: 'memory',
        position: { x: 300, y: 240 },
        data: {},
      },
    );
    const connection = (
      source: string,
      target: string,
      sourceHandle: string,
      targetHandle: string,
    ) => ({ source, target, sourceHandle, targetHandle });
    // Prompt: input / LLM -> debug(any) -> LLM / output.
    expect(
      isValidFlowConnection(graph.nodes, [], connection('input-1', 'debug-1', 'prompt', 'any')),
    ).toBe(true);
    expect(
      isValidFlowConnection(graph.nodes, [], connection('debug-1', 'llm-1', 'any', 'prompt')),
    ).toBe(true);
    expect(
      isValidFlowConnection(graph.nodes, [], connection('debug-1', 'output-1', 'any', 'prompt')),
    ).toBe(true);
    expect(
      isValidFlowConnection(graph.nodes, [], connection('debug-1', 'debug-1', 'any', 'any')),
    ).toBe(false);
    // Debug only accepts wildcard handles; a typed debug handle is rejected.
    expect(
      isValidFlowConnection(
        graph.nodes,
        [],
        connection('knowledge-1', 'debug-1', 'knowledge', 'knowledge'),
      ),
    ).toBe(false);
    // Knowledge: knowledge -> debug(any) -> LLM(knowledge).
    expect(
      isValidFlowConnection(
        graph.nodes,
        [],
        connection('knowledge-1', 'debug-1', 'knowledge', 'any'),
      ),
    ).toBe(true);
    expect(
      isValidFlowConnection(graph.nodes, [], connection('debug-1', 'llm-1', 'any', 'knowledge')),
    ).toBe(true);
    expect(
      isValidFlowConnection(graph.nodes, [], connection('debug-1', 'memory-1', 'any', 'knowledge')),
    ).toBe(false);
    // Memory: memory/LLM readers and writers all enter debug's single target.
    expect(
      isValidFlowConnection(graph.nodes, [], connection('memory-1', 'debug-1', 'memory', 'any')),
    ).toBe(true);
    expect(
      isValidFlowConnection(graph.nodes, [], connection('llm-1', 'debug-1', 'memory', 'any')),
    ).toBe(true);
    expect(
      isValidFlowConnection(graph.nodes, [], connection('debug-1', 'llm-1', 'any', 'memory')),
    ).toBe(true);
    expect(
      isValidFlowConnection(graph.nodes, [], connection('debug-1', 'memory-1', 'any', 'memory')),
    ).toBe(true);
    graph.edges.push(
      {
        id: 'through-in',
        source: 'input-1',
        target: 'debug-1',
        sourceHandle: 'prompt',
        targetHandle: 'any',
      },
      {
        id: 'through-out',
        source: 'debug-1',
        target: 'llm-1',
        sourceHandle: 'any',
        targetHandle: 'prompt',
      },
      {
        id: 'through-kb',
        source: 'knowledge-1',
        target: 'debug-1',
        sourceHandle: 'knowledge',
        targetHandle: 'any',
      },
      {
        id: 'through-kb-out',
        source: 'debug-1',
        target: 'llm-1',
        sourceHandle: 'any',
        targetHandle: 'knowledge',
      },
    );
    expect(validateFlowGraph(graph)).toEqual([]);
  });

  it('derives a debug output type from its inputs and falls back to wildcard', () => {
    const anyInput = (sourceHandle: string) => ({
      source: 'source-1',
      target: 'debug-1',
      sourceHandle,
      targetHandle: 'any',
    });
    expect(getDebugNodeDataType('debug-1', [])).toBeNull();
    expect(getDebugNodeDataType('debug-1', [anyInput('knowledge')])).toBe('knowledge');
    expect(getDebugNodeDataType('debug-1', [anyInput('knowledge'), anyInput('knowledge')])).toBe(
      'knowledge',
    );
    expect(getDebugNodeDataType('debug-1', [anyInput('memory')])).toBe('memory');
    expect(getDebugNodeDataType('debug-1', [anyInput('prompt')])).toBe('prompt');
    expect(getDebugNodeDataType('debug-1', [anyInput('knowledge'), anyInput('memory')])).toBeNull();
    // Removing the last input edge reverts the node to its neutral wildcard state.
    const connected = [anyInput('knowledge')];
    expect(getDebugNodeDataType('debug-1', connected)).toBe('knowledge');
    expect(getDebugNodeDataType('debug-1', connected.slice(0, 0))).toBeNull();
  });

  it('locks a typed debug output to its derived type and unlocks it after inputs are removed', () => {
    const graph = makeGraph([]);
    graph.nodes.push(
      { id: 'debug-1', type: 'debug', position: { x: 300, y: 100 }, data: {} },
      { id: 'memory-1', type: 'memory', position: { x: 300, y: 240 }, data: {} },
    );
    const knowledgeInput: FlowEdge = {
      id: 'kb-to-debug',
      source: 'knowledge-1',
      target: 'debug-1',
      sourceHandle: 'knowledge',
      targetHandle: 'any',
    };
    const output = (target: string, targetHandle: string) => ({
      source: 'debug-1',
      target,
      sourceHandle: 'any',
      targetHandle,
    });
    expect(isValidFlowConnection(graph.nodes, [knowledgeInput], output('llm-1', 'prompt'))).toBe(
      false,
    );
    expect(isValidFlowConnection(graph.nodes, [knowledgeInput], output('output-1', 'prompt'))).toBe(
      false,
    );
    expect(isValidFlowConnection(graph.nodes, [knowledgeInput], output('memory-1', 'memory'))).toBe(
      false,
    );
    expect(isValidFlowConnection(graph.nodes, [knowledgeInput], output('llm-1', 'knowledge'))).toBe(
      true,
    );
    // Once the input is deleted, the same debug output accepts any target type again.
    expect(isValidFlowConnection(graph.nodes, [], output('llm-1', 'prompt'))).toBe(true);
    expect(isValidFlowConnection(graph.nodes, [], output('llm-1', 'knowledge'))).toBe(true);
    expect(isValidFlowConnection(graph.nodes, [], output('llm-1', 'memory'))).toBe(true);
    expect(isValidFlowConnection(graph.nodes, [], output('memory-1', 'memory'))).toBe(true);
    // A stored graph with a mismatched debug output is rejected by graph validation.
    graph.edges.push(knowledgeInput, {
      id: 'bad-out',
      source: 'debug-1',
      target: 'llm-1',
      sourceHandle: 'any',
      targetHandle: 'prompt',
    });
    expect(validateFlowGraph(graph).some((issue) => issue.includes('bad-out'))).toBe(true);
  });
});
