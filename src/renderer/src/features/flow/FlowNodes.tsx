import { useEffect, useState } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Button } from '@astryxdesign/core/Button';
import { useCollapsible } from '@astryxdesign/core/Collapsible';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import type {
  DebugNodeData,
  InputNodeData,
  KnowledgeNodeData,
  LlmNodeData,
  MemoryNodeData,
  NodeRunStatus,
  OutputNodeData,
} from '@shared/schemas';
import { ChevronDownIcon, EditIcon, GearIcon, MemoryIcon } from '../../components/Icons';
import { useCanvasContext } from './canvasContext';
import styles from './FlowNodes.module.css';

const statusClass: Record<NodeRunStatus, string> = {
  running: styles.statusRunning ?? '',
  success: styles.statusSuccess ?? '',
  error: styles.statusError ?? '',
};

function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

function StatusRow({ status }: { status: NodeRunStatus | undefined }) {
  if (!status) return null;
  const label = status === 'running' ? '运行中…' : status === 'success' ? '已完成' : '运行失败';
  return <span className={cx(styles.statusRow, statusClass[status])}>{label}</span>;
}

export function InputNode({ id, data, selected }: NodeProps) {
  const { nodeStatuses } = useCanvasContext();
  const nodeData = data as unknown as InputNodeData;
  const status = nodeStatuses[id];
  return (
    <div
      className={cx(
        styles.node,
        styles.nodeNarrow,
        selected && styles.nodeSelected,
        status ? statusClass[status] : undefined,
      )}
    >
      <div className={styles.header}>
        <span className={styles.kind}>输入</span>
        <span className={styles.title}>{nodeData.label?.trim() || '用户输入'}</span>
      </div>
      <StatusRow status={status} />
      <span className={cx(styles.portLabel, styles.portPrompt, styles.portInputOut)}>Prompt</span>
      <Handle
        type="source"
        position={Position.Right}
        id="prompt"
        className={cx(styles.handle, styles.handlePrompt, styles.handleInputOut)}
      />
    </div>
  );
}

export function OutputNode({ id, data, selected }: NodeProps) {
  const { nodeStatuses } = useCanvasContext();
  const nodeData = data as unknown as OutputNodeData;
  const status = nodeStatuses[id];
  return (
    <div
      className={cx(
        styles.node,
        styles.nodeNarrow,
        selected && styles.nodeSelected,
        status ? statusClass[status] : undefined,
      )}
    >
      <div className={styles.header}>
        <span className={styles.kind}>输出</span>
        <span className={styles.title}>{nodeData.label?.trim() || '对话输出'}</span>
      </div>
      <StatusRow status={status} />
      <span className={cx(styles.portLabel, styles.portPrompt, styles.portOutputIn)}>Prompt</span>
      <Handle
        type="target"
        position={Position.Left}
        id="prompt"
        className={cx(styles.handle, styles.handlePrompt, styles.handleOutputIn)}
      />
    </div>
  );
}

export function DebugNode({ id, data, selected }: NodeProps) {
  const { nodeStatuses, debugNodeTypes } = useCanvasContext();
  const nodeData = data as unknown as DebugNodeData;
  const status = nodeStatuses[id];
  const dataType = debugNodeTypes[id] ?? null;
  const portLabel =
    dataType === 'prompt'
      ? 'Prompt'
      : dataType === 'knowledge'
        ? '知识库'
        : dataType === 'memory'
          ? '记忆'
          : '任意';
  const portClass =
    dataType === 'prompt'
      ? styles.portPrompt
      : dataType === 'knowledge'
        ? styles.portKnowledge
        : dataType === 'memory'
          ? styles.portMemory
          : styles.portAny;
  const handleClass =
    dataType === 'prompt'
      ? styles.handlePrompt
      : dataType === 'knowledge'
        ? styles.handleKnowledge
        : dataType === 'memory'
          ? styles.handleMemory
          : undefined;
  return (
    <div
      data-port-type={dataType ?? 'any'}
      className={cx(
        styles.node,
        styles.nodeNarrow,
        selected && styles.nodeSelected,
        status ? statusClass[status] : undefined,
      )}
    >
      <div className={styles.header}>
        <span className={styles.kind}>调试</span>
        <span className={styles.title}>{nodeData.label?.trim() || '调试输出'}</span>
      </div>
      <StatusRow status={status} />
      <span className={cx(styles.portLabel, portClass, styles.portOutputIn)}>{portLabel}</span>
      <span className={cx(styles.portLabel, portClass, styles.portInputOut)}>{portLabel}</span>
      <Handle
        type="target"
        position={Position.Left}
        id="any"
        className={cx(styles.handle, styles.handleOutputIn, handleClass)}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="any"
        className={cx(styles.handle, styles.handleInputOut, handleClass)}
      />
    </div>
  );
}

export function LlmNode({ id, data, selected }: NodeProps) {
  const { settings, nodeStatuses, openLlmSettings, openPromptEditor, updateSystemPrompt } =
    useCanvasContext();
  const nodeData = data as unknown as LlmNodeData;
  const status = nodeStatuses[id];
  const [promptDraft, setPromptDraft] = useState(nodeData.systemPrompt ?? '');
  useEffect(() => {
    setPromptDraft(nodeData.systemPrompt ?? '');
  }, [nodeData.systemPrompt]);
  const promptDisclosure = useCollapsible({
    isCollapsible: { defaultIsOpen: false },
  });
  const effectiveModel = nodeData.useGlobal
    ? settings.models.find((model) => model.id === settings.defaultModelId)
    : nodeData.modelOverride;
  const modelLabel =
    effectiveModel?.id ?? (nodeData.useGlobal ? '未配置全局模型' : '未配置节点模型');
  const reasoningLabel = !effectiveModel?.reasoningEnabled
    ? '推理未启用'
    : nodeData.reasoningLevel
      ? `推理 ${nodeData.reasoningLevel}`
      : '推理默认';
  return (
    <div
      className={cx(
        styles.node,
        styles.nodeWide,
        selected && styles.nodeSelected,
        status ? statusClass[status] : undefined,
      )}
    >
      <div className={styles.header}>
        <span className={styles.kind}>LLM</span>
        <span className={styles.title}>{nodeData.label?.trim() || '模型调用'}</span>
        <span className={cx(styles.action, 'nodrag')}>
          <IconButton
            variant="ghost"
            size="sm"
            label="设置"
            tooltip="设置"
            icon={<GearIcon size={15} />}
            onClick={() => openLlmSettings(id)}
          />
        </span>
      </div>
      <div className={styles.body}>
        <span className={styles.modelName} title={modelLabel}>
          {modelLabel}
        </span>
        <div className={styles.metaRow}>
          <span className={styles.chip}>{nodeData.useGlobal ? '全局模型' : '独立模型'}</span>
          <span className={styles.chip}>{reasoningLabel}</span>
        </div>
        <div className={cx(styles.promptField, 'nodrag', 'nowheel')}>
          <div className={styles.promptHeader}>
            <button
              type="button"
              className={styles.promptToggle}
              {...promptDisclosure.triggerProps}
            >
              <span className={styles.promptTrigger}>系统提示词</span>
              <span
                className={cx(
                  styles.promptChevron,
                  promptDisclosure.isOpen && styles.promptChevronOpen,
                )}
                aria-hidden="true"
              >
                <ChevronDownIcon />
              </span>
            </button>
            <Button
              variant="ghost"
              size="sm"
              label="Edit"
              icon={<EditIcon />}
              onClick={() => openPromptEditor(id, promptDraft)}
            />
          </div>
          {promptDisclosure.isOpen ? (
            <div {...promptDisclosure.regionProps} className={styles.promptInput}>
              <TextArea
                label="系统提示词"
                isLabelHidden
                size="sm"
                width="100%"
                rows={2}
                value={promptDraft}
                onChange={(value) => {
                  setPromptDraft(value);
                  updateSystemPrompt(id, value);
                }}
              />
            </div>
          ) : null}
        </div>
      </div>
      <StatusRow status={status} />
      <span className={cx(styles.portLabel, styles.portPrompt, styles.portLlmPromptIn)}>
        Prompt
      </span>
      <span className={cx(styles.portLabel, styles.portKnowledge, styles.portLlmKnowledgeIn)}>
        知识库
      </span>
      <span className={cx(styles.portLabel, styles.portPrompt, styles.portLlmPromptOut)}>输出</span>
      <span className={cx(styles.portLabel, styles.portMemory, styles.portLlmMemoryIn)}>记忆</span>
      <span className={cx(styles.portLabel, styles.portMemory, styles.portLlmMemoryOut)}>记忆</span>
      <Handle
        type="target"
        position={Position.Left}
        id="prompt"
        className={cx(styles.handle, styles.handlePrompt, styles.handleLlmPromptIn)}
      />
      <Handle
        type="target"
        position={Position.Left}
        id="knowledge"
        className={cx(styles.handle, styles.handleKnowledge, styles.handleLlmKnowledgeIn)}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="prompt"
        className={cx(styles.handle, styles.handlePrompt, styles.handleLlmPromptOut)}
      />
      <Handle
        type="target"
        position={Position.Left}
        id="memory"
        className={cx(styles.handle, styles.handleMemory, styles.handleLlmMemoryIn)}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="memory"
        className={cx(styles.handle, styles.handleMemory, styles.handleLlmMemoryOut)}
      />
    </div>
  );
}

export function KnowledgeNode({ id, data, selected }: NodeProps) {
  const { knowledgeBases, nodeStatuses, updateKnowledge } = useCanvasContext();
  const nodeData = data as unknown as KnowledgeNodeData;
  const status = nodeStatuses[id];
  const selectedKb = knowledgeBases.find((kb) => kb.id === nodeData.kbId);
  const options = knowledgeBases.map((kb) => ({ value: kb.id, label: kb.name }));
  return (
    <div
      className={cx(
        styles.node,
        styles.nodeWide,
        selected && styles.nodeSelected,
        status ? statusClass[status] : undefined,
      )}
    >
      <div className={styles.header}>
        <span className={styles.kind}>知识库</span>
        <span className={styles.title}>{nodeData.label?.trim() || '知识库'}</span>
      </div>
      <div className={styles.body}>
        <Selector
          label="选择知识库"
          size="sm"
          width="100%"
          options={options}
          value={selectedKb ? selectedKb.id : null}
          placeholder={options.length > 0 ? '选择知识库' : '没有可用知识库'}
          emptyText="knowledge/ 下暂无知识库"
          isDisabled={options.length === 0}
          hasClear
          onChange={(value) => updateKnowledge(id, value)}
        />
        {selectedKb ? (
          <Text type="supporting" color="secondary">
            {selectedKb.markdownCount} 篇 Markdown · 约 {selectedKb.approxTokens.toLocaleString()}{' '}
            tokens
          </Text>
        ) : null}
      </div>
      <StatusRow status={status} />
      <span className={cx(styles.portLabel, styles.portKnowledge, styles.portKnowledgeOut)}>
        知识库
      </span>
      <Handle
        type="source"
        position={Position.Right}
        id="knowledge"
        className={cx(styles.handle, styles.handleKnowledge, styles.handleKnowledgeOut)}
      />
    </div>
  );
}

export function MemoryNode({ id, data, selected }: NodeProps) {
  const { nodeStatuses, openMemoryManager } = useCanvasContext();
  const nodeData = data as unknown as MemoryNodeData;
  const status = nodeStatuses[id];
  const [count, setCount] = useState(0);

  useEffect(() => {
    let active = true;
    const refresh = (): void => {
      void window.fugue.memory
        .list({ nodeId: id })
        .then((entries) => {
          if (active) setCount(entries.length);
        })
        .catch(() => undefined);
    };
    refresh();
    const off = window.fugue.memory.onUpdated((event) => {
      if (event.nodeId === id) refresh();
    });
    return () => {
      active = false;
      off();
    };
  }, [id]);

  return (
    <div
      className={cx(
        styles.node,
        styles.nodeWide,
        selected && styles.nodeSelected,
        status ? statusClass[status] : undefined,
      )}
    >
      <div className={styles.header}>
        <span className={styles.kind}>记忆</span>
        <span className={styles.title}>{nodeData.label?.trim() || '记忆'}</span>
        <span className={cx(styles.action, 'nodrag')}>
          <IconButton
            variant="ghost"
            size="sm"
            label="记忆管理"
            tooltip="记忆管理"
            icon={<MemoryIcon size={15} />}
            onClick={() => openMemoryManager(id, nodeData.label?.trim())}
          />
        </span>
      </div>
      <div className={styles.body}>
        <span className={styles.memoryCount}>{count} 条记忆</span>
      </div>
      <StatusRow status={status} />
      <span className={cx(styles.portLabel, styles.portMemory, styles.portMemoryIn)}>记忆</span>
      <span className={cx(styles.portLabel, styles.portMemory, styles.portMemoryOut)}>记忆</span>
      <Handle
        type="target"
        position={Position.Left}
        id="memory"
        className={cx(styles.handle, styles.handleMemory, styles.handleMemoryIn)}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="memory"
        className={cx(styles.handle, styles.handleMemory, styles.handleMemoryOut)}
      />
    </div>
  );
}
