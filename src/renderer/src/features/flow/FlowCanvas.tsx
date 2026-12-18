import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  Controls,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeTypes,
  type Node,
  type NodeTypes,
  type OnBeforeDelete,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Banner } from '@astryxdesign/core/Banner';
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu';
import { IconButton } from '@astryxdesign/core/IconButton';
import { getDebugNodeDataType, isValidFlowConnection, type FlowDataType } from '@shared/flow';
import type {
  EdgeBendPoint,
  FlowEdge,
  FlowGraph,
  FlowNode,
  FlowNodeKind,
  GlobalLlmSettings,
  KnowledgeBaseInfo,
  LlmNodeData,
  MemoryNodeData,
  NodeRunStatus,
} from '@shared/schemas';
import { PlusIcon, RedoIcon, UndoIcon } from '../../components/Icons';
import { CanvasContext } from './canvasContext';
import styles from './FlowCanvas.module.css';
import { DisconnectableEdge } from './FlowEdges';
import { DebugNode, InputNode, KnowledgeNode, LlmNode, MemoryNode, OutputNode } from './FlowNodes';

type CanvasNode = Node<Record<string, unknown>, FlowNodeKind>;
type CanvasEdge = Edge<{ bendPoint?: EdgeBendPoint }>;

const nodeTypes = {
  debug: DebugNode,
  input: InputNode,
  llm: LlmNode,
  knowledge: KnowledgeNode,
  memory: MemoryNode,
  output: OutputNode,
} as unknown as NodeTypes;

const edgeTypes = {
  disconnectable: DisconnectableEdge,
} as unknown as EdgeTypes;

interface Props {
  initialGraph: FlowGraph;
  settings: GlobalLlmSettings;
  knowledgeBases: KnowledgeBaseInfo[];
  nodeStatuses: Record<string, NodeRunStatus>;
  onGraphChange: (graph: FlowGraph) => void;
}

function toCanvasNodes(graph: FlowGraph): CanvasNode[] {
  return graph.nodes.map((node) => ({
    id: node.id,
    type: node.type,
    position: { ...node.position },
    data: { ...node.data } as Record<string, unknown>,
  }));
}

function toCanvasEdges(graph: FlowGraph): CanvasEdge[] {
  return graph.edges.map((edge) => ({
    id: edge.id,
    type: 'disconnectable',
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.sourceHandle ?? null,
    targetHandle: edge.targetHandle ?? null,
    ...(edge.bendPoint ? { data: { bendPoint: { ...edge.bendPoint } } } : {}),
  }));
}

function compactNodeData(node: CanvasNode): FlowNode {
  const data = node.data;
  const position = { x: node.position.x, y: node.position.y };
  if (node.type === 'llm') {
    const llm = data as unknown as LlmNodeData;
    const clean: LlmNodeData = {
      useGlobal: Boolean(llm.useGlobal),
    };
    if (typeof llm.label === 'string' && llm.label.trim()) clean.label = llm.label;
    if (typeof llm.baseUrlOverride === 'string' && llm.baseUrlOverride.trim()) {
      clean.baseUrlOverride = llm.baseUrlOverride;
    }
    if (llm.modelOverride && typeof llm.modelOverride === 'object') {
      clean.modelOverride = llm.modelOverride;
    }
    if (llm.reasoningLevel === null || typeof llm.reasoningLevel === 'string') {
      clean.reasoningLevel = llm.reasoningLevel;
    }
    if (typeof llm.systemPrompt === 'string') clean.systemPrompt = llm.systemPrompt;
    return { id: node.id, type: 'llm', position, data: clean };
  }
  if (node.type === 'knowledge') {
    const kbId = typeof data.kbId === 'string' && data.kbId ? data.kbId : null;
    const clean: { kbId: string | null; label?: string } = { kbId };
    if (typeof data.label === 'string' && data.label.trim()) clean.label = data.label;
    return { id: node.id, type: 'knowledge', position, data: clean };
  }
  if (node.type === 'memory') {
    const memory = data as unknown as MemoryNodeData;
    const clean: MemoryNodeData = {};
    if (typeof memory.label === 'string' && memory.label.trim()) clean.label = memory.label;
    return { id: node.id, type: 'memory', position, data: clean };
  }
  if (node.type === 'debug') {
    const label = typeof data.label === 'string' && data.label.trim() ? data.label : undefined;
    return { id: node.id, type: 'debug', position, data: label ? { label } : {} };
  }
  const label = typeof data.label === 'string' && data.label.trim() ? data.label : undefined;
  if (node.type === 'output') {
    return { id: node.id, type: 'output', position, data: label ? { label } : {} };
  }
  return { id: node.id, type: 'input', position, data: label ? { label } : {} };
}

function serializeGraph(nodes: CanvasNode[], edges: CanvasEdge[]): FlowGraph {
  return {
    version: 1,
    nodes: nodes.map(compactNodeData),
    edges: edges.map((edge) => {
      const bendPoint = edge.data?.bendPoint;
      return {
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: edge.sourceHandle ?? null,
        targetHandle: edge.targetHandle ?? null,
        ...(bendPoint ? { bendPoint: { x: bendPoint.x, y: bendPoint.y } } : {}),
      };
    }),
  };
}

const NODE_DIMENSIONS: Record<FlowNodeKind, { width: number; height: number }> = {
  debug: { width: 210, height: 78 },
  input: { width: 210, height: 78 },
  output: { width: 210, height: 78 },
  llm: { width: 248, height: 196 },
  knowledge: { width: 248, height: 165 },
  memory: { width: 248, height: 96 },
};

function findOpenNodePosition(
  kind: FlowNodeKind,
  nodes: CanvasNode[],
  center: { x: number; y: number },
): { x: number; y: number } {
  const size = NODE_DIMENSIONS[kind];
  const base = { x: center.x - size.width / 2, y: center.y - size.height / 2 };
  const offsets = [
    [0, 0],
    [0, 230],
    [0, -230],
    [290, 0],
    [-290, 0],
    [290, 230],
    [-290, 230],
    [290, -230],
    [-290, -230],
    [0, 460],
    [0, -460],
  ] as const;
  const occupied = nodes.map((node) => {
    const nodeSize = NODE_DIMENSIONS[node.type as FlowNodeKind] ?? { width: 248, height: 160 };
    return {
      x: node.position.x - 16,
      y: node.position.y - 16,
      width: nodeSize.width + 32,
      height: nodeSize.height + 32,
    };
  });
  for (const [dx, dy] of offsets) {
    const candidate = { x: base.x + dx, y: base.y + dy };
    const overlaps = occupied.some(
      (rect) =>
        candidate.x < rect.x + rect.width &&
        candidate.x + size.width > rect.x &&
        candidate.y < rect.y + rect.height &&
        candidate.y + size.height > rect.y,
    );
    if (!overlaps) return candidate;
  }
  return { x: base.x, y: base.y + 460 };
}

function FlowCanvasInner({
  initialGraph,
  settings,
  knowledgeBases,
  nodeStatuses,
  onGraphChange,
}: Props) {
  const initialNodes = useMemo(() => toCanvasNodes(initialGraph), [initialGraph]);
  const initialEdges = useMemo(() => toCanvasEdges(initialGraph), [initialGraph]);
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<CanvasEdge>(initialEdges);
  const [canvasError, setCanvasError] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const reactFlow = useReactFlow();
  const reactFlowRef = useRef(reactFlow);
  reactFlowRef.current = reactFlow;
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  nodesRef.current = nodes;
  edgesRef.current = edges;
  const historyRef = useRef<{ past: FlowGraph[]; future: FlowGraph[] }>({
    past: [],
    future: [],
  });
  const [, setHistoryVersion] = useState(0);
  const promptEditRef = useRef<{ nodeId: string; at: number } | null>(null);
  const dragStartRef = useRef<FlowGraph | null>(null);
  const bendDragStartRef = useRef<FlowGraph | null>(null);

  const bumpHistory = useCallback(() => setHistoryVersion((version) => version + 1), []);

  const pushPastGraph = useCallback(
    (snapshot: FlowGraph): void => {
      const history = historyRef.current;
      history.past.push(snapshot);
      if (history.past.length > 50) history.past.shift();
      history.future = [];
      promptEditRef.current = null;
      bumpHistory();
    },
    [bumpHistory],
  );

  const takeSnapshot = useCallback((): void => {
    pushPastGraph(serializeGraph(nodesRef.current, edgesRef.current));
  }, [pushPastGraph]);

  const restoreGraph = useCallback(
    (graph: FlowGraph): void => {
      const nextNodes = toCanvasNodes(graph);
      const nextEdges = toCanvasEdges(graph);
      nodesRef.current = nextNodes;
      edgesRef.current = nextEdges;
      promptEditRef.current = null;
      dragStartRef.current = null;
      setNodes(nextNodes);
      setEdges(nextEdges);
    },
    [setEdges, setNodes],
  );

  const undo = useCallback((): void => {
    const history = historyRef.current;
    const previous = history.past.pop();
    if (!previous) return;
    history.future.push(serializeGraph(nodesRef.current, edgesRef.current));
    restoreGraph(previous);
    bumpHistory();
  }, [bumpHistory, restoreGraph]);

  const redo = useCallback((): void => {
    const history = historyRef.current;
    const next = history.future.pop();
    if (!next) return;
    history.past.push(serializeGraph(nodesRef.current, edgesRef.current));
    restoreGraph(next);
    bumpHistory();
  }, [bumpHistory, restoreGraph]);

  const canUndo = historyRef.current.past.length > 0;
  const canRedo = historyRef.current.future.length > 0;

  const handleNodeDragStart = useCallback((): void => {
    dragStartRef.current = serializeGraph(nodesRef.current, edgesRef.current);
  }, []);

  const handleNodeDragStop = useCallback((): void => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!start) return;
    window.setTimeout(() => {
      const current = serializeGraph(nodesRef.current, edgesRef.current);
      if (JSON.stringify(current) !== JSON.stringify(start)) pushPastGraph(start);
    }, 0);
  }, [pushPastGraph]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing || event.altKey) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if ((key === 'z' && event.shiftKey) || key === 'y') {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [redo, undo]);

  useEffect(
    () =>
      window.fugue.flow.onMenuAction((action) => {
        if (action === 'undo') undo();
        else if (action === 'redo') redo();
      }),
    [redo, undo],
  );

  useEffect(() => {
    onGraphChange(serializeGraph(nodes, edges));
  }, [nodes, edges, onGraphChange]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void reactFlowRef.current.fitView({ padding: '8%' });
    }, 300);
    return () => window.clearTimeout(timer);
  }, []);

  const validateConnection = useCallback(
    (connection: Connection | Edge): boolean => {
      return isValidFlowConnection(
        nodes as unknown as FlowNode[],
        edges as unknown as FlowEdge[],
        connection,
      );
    },
    [nodes, edges],
  );

  const handleConnect = useCallback(
    (connection: Connection): void => {
      if (
        !isValidFlowConnection(
          nodesRef.current as unknown as FlowNode[],
          edgesRef.current as unknown as FlowEdge[],
          connection,
        )
      ) {
        return;
      }
      takeSnapshot();
      const nextEdge: CanvasEdge = {
        id: `edge-${crypto.randomUUID()}`,
        type: 'disconnectable',
        source: connection.source,
        target: connection.target,
        sourceHandle: connection.sourceHandle ?? null,
        targetHandle: connection.targetHandle ?? null,
      };
      setEdges((previous) => [...previous, nextEdge]);
    },
    [setEdges, takeSnapshot],
  );

  const handleNodesDelete = useCallback(
    (deleted: CanvasNode[]): void => {
      const ids = new Set(deleted.map((node) => node.id));
      setEdges((previous) =>
        previous.filter((edge) => !ids.has(edge.source) && !ids.has(edge.target)),
      );
    },
    [setEdges],
  );

  const handleBeforeDelete = useCallback<OnBeforeDelete<CanvasNode, CanvasEdge>>(
    async ({ nodes: deletedNodes, edges: deletedEdges }) => {
      if (deletedNodes.length > 0 || deletedEdges.length > 0) takeSnapshot();
      return true;
    },
    [takeSnapshot],
  );

  const openLlmSettings = useCallback(
    async (nodeId: string): Promise<void> => {
      const node = nodesRef.current.find((candidate) => candidate.id === nodeId);
      if (!node || node.type !== 'llm') return;
      try {
        const result = await window.fugue.nodeSettings.open({
          nodeId,
          data: node.data as unknown as LlmNodeData,
        });
        if (!result) return;
        const current = nodesRef.current.find(
          (candidate) => candidate.id === nodeId && candidate.type === 'llm',
        );
        if (!current || JSON.stringify(current.data) === JSON.stringify(result.data)) return;
        takeSnapshot();
        setNodes((previous) =>
          previous.map((candidate) =>
            candidate.id === nodeId && candidate.type === 'llm'
              ? { ...candidate, data: result.data as unknown as Record<string, unknown> }
              : candidate,
          ),
        );
      } catch (error) {
        setCanvasError(error instanceof Error ? error.message : String(error));
      }
    },
    [setNodes, takeSnapshot],
  );

  const openPromptEditor = useCallback(
    async (nodeId: string, systemPrompt: string): Promise<void> => {
      try {
        const result = await window.fugue.promptEditor.open({ nodeId, systemPrompt });
        if (!result) return;
        const current = nodesRef.current.find(
          (candidate) => candidate.id === nodeId && candidate.type === 'llm',
        );
        if (!current || (current.data.systemPrompt ?? '') === result.systemPrompt) return;
        takeSnapshot();
        setNodes((previous) =>
          previous.map((candidate) =>
            candidate.id === nodeId && candidate.type === 'llm'
              ? { ...candidate, data: { ...candidate.data, systemPrompt: result.systemPrompt } }
              : candidate,
          ),
        );
      } catch (error) {
        setCanvasError(error instanceof Error ? error.message : String(error));
      }
    },
    [setNodes, takeSnapshot],
  );

  const openMemoryManager = useCallback(async (nodeId: string, label?: string): Promise<void> => {
    try {
      await window.fugue.memory.openManager({ nodeId, ...(label ? { label } : {}) });
    } catch (error) {
      setCanvasError(error instanceof Error ? error.message : String(error));
    }
  }, []);

  const updateKnowledge = useCallback(
    (nodeId: string, kbId: string | null): void => {
      const current = nodesRef.current.find((node) => node.id === nodeId);
      if (current?.type === 'knowledge' && (current.data.kbId ?? null) === (kbId ?? null)) {
        return;
      }
      if (!current || current.type !== 'knowledge') return;
      takeSnapshot();
      setNodes((previous) =>
        previous.map((node) =>
          node.id === nodeId && node.type === 'knowledge'
            ? { ...node, data: { ...node.data, kbId } }
            : node,
        ),
      );
    },
    [setNodes, takeSnapshot],
  );

  const updateSystemPrompt = useCallback(
    (nodeId: string, value: string): void => {
      const now = Date.now();
      const lastEdit = promptEditRef.current;
      if (!lastEdit || lastEdit.nodeId !== nodeId || now - lastEdit.at > 600) {
        takeSnapshot();
      }
      promptEditRef.current = { nodeId, at: now };
      setNodes((previous) =>
        previous.map((node) =>
          node.id === nodeId && node.type === 'llm'
            ? { ...node, data: { ...node.data, systemPrompt: value } }
            : node,
        ),
      );
    },
    [setNodes, takeSnapshot],
  );

  const removeEdge = useCallback(
    (edgeId: string): void => {
      if (!edgesRef.current.some((edge) => edge.id === edgeId)) return;
      takeSnapshot();
      setEdges((previous) => previous.filter((edge) => edge.id !== edgeId));
    },
    [setEdges, takeSnapshot],
  );

  const beginEdgeBendEdit = useCallback((edgeId: string): void => {
    if (!edgesRef.current.some((edge) => edge.id === edgeId)) return;
    bendDragStartRef.current = serializeGraph(nodesRef.current, edgesRef.current);
  }, []);

  const updateEdgeBendPoint = useCallback(
    (edgeId: string, point: EdgeBendPoint): void => {
      setEdges((previous) => {
        const next = previous.map((edge) =>
          edge.id === edgeId
            ? { ...edge, data: { ...edge.data, bendPoint: { x: point.x, y: point.y } } }
            : edge,
        );
        edgesRef.current = next;
        return next;
      });
    },
    [setEdges],
  );

  const finishEdgeBendEdit = useCallback((): void => {
    const start = bendDragStartRef.current;
    bendDragStartRef.current = null;
    if (!start) return;
    window.setTimeout(() => {
      const current = serializeGraph(nodesRef.current, edgesRef.current);
      if (JSON.stringify(current) !== JSON.stringify(start)) pushPastGraph(start);
    }, 0);
  }, [pushPastGraph]);

  const resetEdgeBendPoint = useCallback(
    (edgeId: string): void => {
      const edge = edgesRef.current.find((candidate) => candidate.id === edgeId);
      if (!edge?.data?.bendPoint) return;
      takeSnapshot();
      setEdges((previous) =>
        previous.map((candidate) =>
          candidate.id === edgeId
            ? { ...candidate, data: { ...candidate.data, bendPoint: undefined } }
            : candidate,
        ),
      );
    },
    [setEdges, takeSnapshot],
  );

  const addNode = useCallback(
    (kind: FlowNodeKind): void => {
      const bounds = wrapperRef.current?.getBoundingClientRect();
      const center = bounds
        ? reactFlow.screenToFlowPosition({
            x: bounds.left + bounds.width / 2,
            y: bounds.top + bounds.height / 2,
          })
        : { x: 240, y: 160 };
      const id = `${kind}-${crypto.randomUUID().slice(0, 8)}`;
      let data: Record<string, unknown> = {};
      if (kind === 'llm') data = { useGlobal: true, systemPrompt: '' };
      else if (kind === 'knowledge') data = { kbId: knowledgeBases[0]?.id ?? null };
      else if (kind === 'memory') data = {};
      takeSnapshot();
      setNodes((previous) => [
        ...previous,
        {
          id,
          type: kind,
          position: findOpenNodePosition(kind, previous, center),
          data,
        },
      ]);
    },
    [knowledgeBases, reactFlow, setNodes, takeSnapshot],
  );

  const debugNodeTypes = useMemo(() => {
    const result: Record<string, FlowDataType | null> = {};
    for (const node of nodes as unknown as FlowNode[]) {
      if (node.type === 'debug') {
        result[node.id] = getDebugNodeDataType(node.id, edges as unknown as FlowEdge[]);
      }
    }
    return result;
  }, [nodes, edges]);

  const contextValue = useMemo(
    () => ({
      settings,
      knowledgeBases,
      nodeStatuses,
      debugNodeTypes,
      openLlmSettings: (nodeId: string) => {
        void openLlmSettings(nodeId);
      },
      openPromptEditor: (nodeId: string, systemPrompt: string) => {
        void openPromptEditor(nodeId, systemPrompt);
      },
      openMemoryManager: (nodeId: string, label?: string) => {
        void openMemoryManager(nodeId, label);
      },
      updateKnowledge,
      updateSystemPrompt,
      removeEdge,
      beginEdgeBendEdit,
      updateEdgeBendPoint,
      finishEdgeBendEdit,
      resetEdgeBendPoint,
    }),
    [
      settings,
      knowledgeBases,
      nodeStatuses,
      debugNodeTypes,
      openLlmSettings,
      openPromptEditor,
      openMemoryManager,
      updateKnowledge,
      updateSystemPrompt,
      removeEdge,
      beginEdgeBendEdit,
      updateEdgeBendPoint,
      finishEdgeBendEdit,
      resetEdgeBendPoint,
    ],
  );

  return (
    <div className={styles.flowRoot} ref={wrapperRef}>
      <CanvasContext.Provider value={contextValue}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={handleConnect}
          onNodesDelete={handleNodesDelete}
          onBeforeDelete={handleBeforeDelete}
          onNodeDragStart={handleNodeDragStart}
          onNodeDragStop={handleNodeDragStop}
          onSelectionDragStart={handleNodeDragStart}
          onSelectionDragStop={handleNodeDragStop}
          isValidConnection={validateConnection}
          fitView
          fitViewOptions={{ padding: '8%' }}
          minZoom={0.3}
          maxZoom={2}
          deleteKeyCode={['Delete', 'Backspace']}
        >
          <Background gap={24} size={1} color="var(--color-border)" />
          <Controls showInteractive={false} fitViewOptions={{ padding: '8%' }} />
          <Panel position="top-left" className={styles.panel}>
            <div className={styles.panelRow}>
              <DropdownMenu
                button={{
                  label: '添加节点',
                  variant: 'secondary',
                  size: 'sm',
                  icon: <PlusIcon />,
                }}
                presentation="popover"
                placement="below"
                alignment="start"
                menuWidth={200}
                items={[
                  {
                    id: 'add-interaction',
                    label: '交互',
                    items: [
                      { id: 'add-input', label: '输入节点', onClick: () => addNode('input') },
                      { id: 'add-output', label: '输出节点', onClick: () => addNode('output') },
                      {
                        id: 'add-debug',
                        label: '调试输出节点',
                        onClick: () => addNode('debug'),
                      },
                    ],
                  },
                  {
                    id: 'add-model',
                    label: '模型',
                    items: [{ id: 'add-llm', label: 'LLM 节点', onClick: () => addNode('llm') }],
                  },
                  {
                    id: 'add-memory',
                    label: '记忆',
                    items: [
                      {
                        id: 'add-memory-node',
                        label: '记忆节点',
                        onClick: () => addNode('memory'),
                      },
                    ],
                  },
                  {
                    id: 'add-knowledge',
                    label: '知识',
                    items: [
                      {
                        id: 'add-knowledge-node',
                        label: '知识库节点',
                        onClick: () => addNode('knowledge'),
                      },
                    ],
                  },
                ]}
              />
              <IconButton
                variant="ghost"
                size="sm"
                label="撤销"
                tooltip="撤销 (Ctrl+Z)"
                icon={<UndoIcon />}
                isDisabled={!canUndo}
                onClick={undo}
              />
              <IconButton
                variant="ghost"
                size="sm"
                label="重做"
                tooltip="重做 (Ctrl+Shift+Z)"
                icon={<RedoIcon />}
                isDisabled={!canRedo}
                onClick={redo}
              />
            </div>
          </Panel>
          {canvasError ? (
            <Panel position="top-center">
              <Banner
                status="error"
                title="节点操作失败"
                description={canvasError}
                isDismissable
                onDismiss={() => setCanvasError(null)}
              />
            </Panel>
          ) : null}
        </ReactFlow>
      </CanvasContext.Provider>
    </div>
  );
}

export function FlowCanvas(props: Props) {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
