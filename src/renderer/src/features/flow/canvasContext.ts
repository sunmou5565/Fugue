import { createContext, useContext } from 'react';
import type {
  EdgeBendPoint,
  GlobalLlmSettings,
  KnowledgeBaseInfo,
  NodeRunStatus,
} from '@shared/schemas';
import type { FlowDataType } from '@shared/flow';

export interface CanvasContextValue {
  settings: GlobalLlmSettings;
  knowledgeBases: KnowledgeBaseInfo[];
  nodeStatuses: Record<string, NodeRunStatus>;
  debugNodeTypes: Record<string, FlowDataType | null>;
  openLlmSettings: (nodeId: string) => void;
  openPromptEditor: (nodeId: string, systemPrompt: string) => void;
  openMemoryManager: (nodeId: string, label?: string) => void;
  updateKnowledge: (nodeId: string, kbId: string | null) => void;
  updateSystemPrompt: (nodeId: string, value: string) => void;
  removeEdge: (edgeId: string) => void;
  beginEdgeBendEdit: (edgeId: string) => void;
  updateEdgeBendPoint: (edgeId: string, point: EdgeBendPoint) => void;
  finishEdgeBendEdit: () => void;
  resetEdgeBendPoint: (edgeId: string) => void;
}

export const CanvasContext = createContext<CanvasContextValue | null>(null);

export function useCanvasContext(): CanvasContextValue {
  const context = useContext(CanvasContext);
  if (!context) throw new Error('CanvasContext 未提供');
  return context;
}
