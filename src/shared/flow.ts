import type { FlowEdge, FlowGraph, FlowNode } from './schemas';

export const HANDLE = {
  prompt: 'prompt',
  knowledge: 'knowledge',
  memory: 'memory',
  any: 'any',
} as const;

export type FlowDataType = 'prompt' | 'knowledge' | 'memory';

export interface ConnectionLike {
  source: string | null;
  target: string | null;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

function isPromptTarget(node: FlowNode): boolean {
  return node.type === 'llm' || node.type === 'output';
}

function isPromptSource(node: FlowNode): boolean {
  return node.type === 'input' || node.type === 'llm';
}

/** Memory edges are stateful read/write links; they may form feedback loops with an LLM. */
export function isMemoryEdge(edge: Pick<FlowEdge, 'sourceHandle' | 'targetHandle'>): boolean {
  return edge.sourceHandle === HANDLE.memory || edge.targetHandle === HANDLE.memory;
}

export function isHandleConnectionValid(
  sourceNode: FlowNode | undefined,
  targetNode: FlowNode | undefined,
  sourceHandle: string | null | undefined,
  targetHandle: string | null | undefined,
  edges: readonly Pick<FlowEdge, 'source' | 'target' | 'sourceHandle' | 'targetHandle'>[] = [],
): boolean {
  return getConnectionDataType(sourceNode, targetNode, sourceHandle, targetHandle, edges) !== null;
}

/**
 * A debug node follows its inputs: with one distinct input type its output is that type;
 * with no inputs (or mixed input types) it stays a neutral wildcard.
 */
export function getDebugNodeDataType(
  nodeId: string,
  edges: readonly Pick<FlowEdge, 'source' | 'target' | 'sourceHandle' | 'targetHandle'>[],
): FlowDataType | null {
  let found: FlowDataType | null = null;
  for (const edge of edges) {
    if (edge.target !== nodeId || edge.targetHandle !== HANDLE.any) continue;
    let type: FlowDataType | null = null;
    if (edge.sourceHandle === HANDLE.prompt) type = 'prompt';
    else if (edge.sourceHandle === HANDLE.knowledge) type = 'knowledge';
    else if (edge.sourceHandle === HANDLE.memory) type = 'memory';
    if (!type) continue;
    if (found !== null && found !== type) return null;
    found = type;
  }
  return found;
}

/** Resolves the data type carried by a connection, including debug nodes' wildcard ports. */
export function getConnectionDataType(
  sourceNode: FlowNode | undefined,
  targetNode: FlowNode | undefined,
  sourceHandle: string | null | undefined,
  targetHandle: string | null | undefined,
  edges: readonly Pick<FlowEdge, 'source' | 'target' | 'sourceHandle' | 'targetHandle'>[] = [],
): FlowDataType | null {
  if (!sourceNode || !targetNode) return null;
  if (sourceNode.id === targetNode.id) return null;
  if (sourceNode.type === 'debug' && targetNode.type === 'debug') return null;
  if (sourceNode.type === 'debug') {
    if (sourceHandle !== HANDLE.any) return null;
    let targetType: FlowDataType | null = null;
    if (targetHandle === HANDLE.prompt && isPromptTarget(targetNode)) targetType = 'prompt';
    else if (targetHandle === HANDLE.knowledge && targetNode.type === 'llm')
      targetType = 'knowledge';
    else if (
      targetHandle === HANDLE.memory &&
      (targetNode.type === 'llm' || targetNode.type === 'memory')
    )
      targetType = 'memory';
    if (!targetType) return null;
    const debugType = getDebugNodeDataType(sourceNode.id, edges);
    if (debugType !== null && debugType !== targetType) return null;
    return targetType;
  }
  if (targetNode.type === 'debug') {
    if (targetHandle !== HANDLE.any) return null;
    if (sourceHandle === HANDLE.prompt && isPromptSource(sourceNode)) return 'prompt';
    if (sourceHandle === HANDLE.knowledge && sourceNode.type === 'knowledge') return 'knowledge';
    if (
      sourceHandle === HANDLE.memory &&
      (sourceNode.type === 'llm' || sourceNode.type === 'memory')
    ) {
      return 'memory';
    }
    return null;
  }
  if (sourceHandle === HANDLE.prompt && targetHandle === HANDLE.prompt) {
    return isPromptSource(sourceNode) && isPromptTarget(targetNode) ? 'prompt' : null;
  }
  if (sourceHandle === HANDLE.knowledge && targetHandle === HANDLE.knowledge) {
    return sourceNode.type === 'knowledge' && targetNode.type === 'llm' ? 'knowledge' : null;
  }
  if (sourceHandle === HANDLE.memory && targetHandle === HANDLE.memory) {
    if (sourceNode.type === 'llm' && targetNode.type === 'memory') return 'memory';
    if (sourceNode.type === 'memory' && targetNode.type === 'llm') return 'memory';
    return null;
  }
  return null;
}

export function wouldCreateCycle(
  edges: readonly Pick<FlowEdge, 'source' | 'target'>[],
  source: string,
  target: string,
): boolean {
  if (source === target) return true;
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    const list = adjacency.get(edge.source);
    if (list) list.push(edge.target);
    else adjacency.set(edge.source, [edge.target]);
  }
  const stack = [target];
  const visited = new Set<string>();
  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) continue;
    if (current === source) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const next of adjacency.get(current) ?? []) stack.push(next);
  }
  return false;
}

export function isValidFlowConnection(
  nodes: readonly FlowNode[],
  edges: readonly FlowEdge[],
  connection: ConnectionLike,
): boolean {
  const { source, target, sourceHandle, targetHandle } = connection;
  if (!source || !target) return false;
  const sourceNode = nodes.find((node) => node.id === source);
  const targetNode = nodes.find((node) => node.id === target);
  const dataType = getConnectionDataType(sourceNode, targetNode, sourceHandle, targetHandle, edges);
  if (!dataType) return false;

  const duplicate = edges.some(
    (edge) =>
      edge.source === source &&
      edge.target === target &&
      (edge.sourceHandle ?? null) === (sourceHandle ?? null) &&
      (edge.targetHandle ?? null) === (targetHandle ?? null),
  );
  if (duplicate) return false;

  if (dataType === 'prompt' && wouldCreateCycle(edges, source, target)) return false;
  return true;
}

export function validateFlowGraph(graph: FlowGraph): string[] {
  const errors: string[] = [];
  const nodeById = new Map<string, FlowNode>();
  for (const node of graph.nodes) {
    if (nodeById.has(node.id)) errors.push(`节点 id 重复：${node.id}`);
    nodeById.set(node.id, node);
  }
  const edgeIds = new Set<string>();
  for (const edge of graph.edges) {
    if (edgeIds.has(edge.id)) errors.push(`连线 id 重复：${edge.id}`);
    edgeIds.add(edge.id);
    const sourceNode = nodeById.get(edge.source);
    const targetNode = nodeById.get(edge.target);
    if (!sourceNode) {
      errors.push(`连线 ${edge.id} 引用了不存在的起点节点：${edge.source}`);
      continue;
    }
    if (!targetNode) {
      errors.push(`连线 ${edge.id} 引用了不存在的终点节点：${edge.target}`);
      continue;
    }
    if (
      !isHandleConnectionValid(
        sourceNode,
        targetNode,
        edge.sourceHandle,
        edge.targetHandle,
        graph.edges,
      )
    ) {
      errors.push(`连线 ${edge.id} 的端口类型不匹配（${sourceNode.type} → ${targetNode.type}）`);
      continue;
    }
  }

  const indegree = new Map<string, number>();
  for (const node of graph.nodes) indegree.set(node.id, 0);
  for (const edge of graph.edges) {
    if (isMemoryEdge(edge)) continue;
    if (nodeById.has(edge.source) && nodeById.has(edge.target)) {
      indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
    }
  }
  const queue = [...indegree.entries()].filter(([, value]) => value === 0).map(([id]) => id);
  const adjacency = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (isMemoryEdge(edge)) continue;
    const list = adjacency.get(edge.source);
    if (list) list.push(edge.target);
    else adjacency.set(edge.source, [edge.target]);
  }
  let visited = 0;
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) continue;
    visited += 1;
    for (const next of adjacency.get(current) ?? []) {
      const nextDegree = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, nextDegree);
      if (nextDegree === 0) queue.push(next);
    }
  }
  if (visited !== graph.nodes.length) errors.push('节点图中存在环路');
  return errors;
}

export function topologicalOrder(
  graph: FlowGraph,
  options: { ignoreMemory?: boolean } = {},
): FlowNode[] {
  const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
  const indegree = new Map<string, number>();
  for (const node of graph.nodes) indegree.set(node.id, 0);
  const adjacency = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (options.ignoreMemory && isMemoryEdge(edge)) continue;
    if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) continue;
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
    const list = adjacency.get(edge.source);
    if (list) list.push(edge.target);
    else adjacency.set(edge.source, [edge.target]);
  }
  const queue = graph.nodes
    .filter((node) => (indegree.get(node.id) ?? 0) === 0)
    .map((node) => node.id);
  const ordered: FlowNode[] = [];
  while (queue.length > 0) {
    const id = queue.shift();
    if (id === undefined) continue;
    const node = nodeById.get(id);
    if (node) ordered.push(node);
    for (const next of adjacency.get(id) ?? []) {
      const degree = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, degree);
      if (degree === 0) queue.push(next);
    }
  }
  return ordered;
}
