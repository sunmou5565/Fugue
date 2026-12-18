import { useCallback, useEffect, useRef, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { HStack, Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import type {
  ChatMessage,
  DebugLogEntry,
  FlowGraph,
  FlowNodeStatusEvent,
  GlobalLlmSettings,
  KnowledgeBaseInfo,
  NodeRunStatus,
} from '@shared/schemas';
import { PanelIcon } from '../components/Icons';
import { ChatPanel } from '../features/chat/ChatPanel';
import { DebugConsole } from '../features/flow/DebugConsole';
import { FlowCanvas } from '../features/flow/FlowCanvas';
import { KnowledgeSidebar } from '../features/knowledge/KnowledgeSidebar';
import styles from './MainWindow.module.css';

const MIN_RATIO = 0.22;
const MAX_RATIO = 0.55;
const DEFAULT_RATIO = 0.3;
const RATIO_STORAGE_KEY = 'fugue.chatRatio';
const KNOWLEDGE_PANE_STORAGE_KEY = 'fugue.knowledgePaneOpen';
const IMPORT_CONFIRM_WAIT_MS = 3000;

function clampRatio(value: number): number {
  return Math.min(MAX_RATIO, Math.max(MIN_RATIO, value));
}

function initialRatio(): number {
  const stored = Number(window.localStorage.getItem(RATIO_STORAGE_KEY));
  return Number.isFinite(stored) && stored > 0 ? clampRatio(stored) : DEFAULT_RATIO;
}

export function MainWindow() {
  const [settings, setSettings] = useState<GlobalLlmSettings | null>(null);
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBaseInfo[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [flowInit, setFlowInit] = useState<{ graph: FlowGraph; key: number } | null>(null);
  const [nodeStatuses, setNodeStatuses] = useState<Record<string, NodeRunStatus>>({});
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [debugLogs, setDebugLogs] = useState<DebugLogEntry[]>([]);
  const [consolePopped, setConsolePopped] = useState(false);
  const [chatFullscreen, setChatFullscreen] = useState(false);
  const [knowledgePaneOpen, setKnowledgePaneOpen] = useState(
    () => window.localStorage.getItem(KNOWLEDGE_PANE_STORAGE_KEY) !== '0',
  );
  const [importPromptOpen, setImportPromptOpen] = useState(false);
  const [importWaitSeconds, setImportWaitSeconds] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [ratio, setRatio] = useState(initialRatio);
  const [dragging, setDragging] = useState(false);

  const workspaceRef = useRef<HTMLDivElement>(null);
  const graphRef = useRef<FlowGraph | null>(null);
  const flowKeyRef = useRef(0);
  const saveTimerRef = useRef<number | null>(null);
  const draggingRef = useRef(false);
  const runningRef = useRef(false);
  const importConfirmDeadlineRef = useRef(0);

  useEffect(() => {
    let active = true;
    const load = async (): Promise<void> => {
      try {
        const [nextSettings, nextKnowledgeBases, nextMessages, savedFlow] = await Promise.all([
          window.fugue.settings.get(),
          window.fugue.knowledge.list(),
          window.fugue.chat.load(),
          window.fugue.flow.load(),
        ]);
        if (!active) return;
        const graph: FlowGraph = savedFlow ?? { version: 1, nodes: [], edges: [] };
        flowKeyRef.current += 1;
        graphRef.current = graph;
        setSettings(nextSettings);
        setKnowledgeBases(nextKnowledgeBases);
        setMessages(nextMessages);
        setFlowInit({ graph, key: flowKeyRef.current });
      } catch (error) {
        if (active) setLoadError(error instanceof Error ? error.message : String(error));
      }
    };
    void load();

    const offSettings = window.fugue.settings.onUpdated((updated) => setSettings(updated));
    const offKnowledge = window.fugue.knowledge.onChanged(() => {
      void window.fugue.knowledge
        .list()
        .then(setKnowledgeBases)
        .catch(() => undefined);
    });
    const offNodeStatus = window.fugue.flow.onNodeStatus((event: FlowNodeStatusEvent) => {
      setNodeStatuses((previous) => ({ ...previous, [event.nodeId]: event.status }));
    });
    return () => {
      active = false;
      offSettings();
      offKnowledge();
      offNodeStatus();
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    window.localStorage.setItem(RATIO_STORAGE_KEY, String(ratio));
  }, [ratio]);

  useEffect(() => {
    window.localStorage.setItem(KNOWLEDGE_PANE_STORAGE_KEY, knowledgePaneOpen ? '1' : '0');
  }, [knowledgePaneOpen]);

  useEffect(() => {
    if (!importPromptOpen) return;
    const tick = (): void => {
      setImportWaitSeconds(
        Math.max(0, Math.ceil((importConfirmDeadlineRef.current - Date.now()) / 1000)),
      );
    };
    tick();
    const timer = window.setInterval(tick, 100);
    return () => window.clearInterval(timer);
  }, [importPromptOpen]);

  useEffect(() => {
    let active = true;
    const offLogs = window.fugue.debugConsole.onUpdated((logs) => setDebugLogs(logs));
    const offWindowState = window.fugue.debugConsole.onWindowState((isOpen) =>
      setConsolePopped(isOpen),
    );
    void Promise.all([
      window.fugue.debugConsole.getState(),
      window.fugue.debugConsole.getWindowState(),
    ])
      .then(([logs, isOpen]) => {
        if (!active) return;
        setDebugLogs(logs);
        setConsolePopped(isOpen);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      offLogs();
      offWindowState();
    };
  }, []);

  const handleGraphChange = useCallback((graph: FlowGraph) => {
    graphRef.current = graph;
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void window.fugue.flow.save(graph).then((result) => {
        setSaveError(result.ok ? null : (result.error ?? '流程保存失败'));
      });
    }, 400);
  }, []);

  const handleSend = useCallback(
    async (text: string): Promise<void> => {
      const graph = graphRef.current;
      if (!graph || runningRef.current) return;
      runningRef.current = true;
      setRunning(true);
      setRunError(null);
      setWarnings([]);
      setNodeStatuses({});

      const history = messages;
      const userMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'user',
        content: text,
        createdAt: new Date().toISOString(),
      };
      const messagesWithUser = [...history, userMessage];
      setMessages(messagesWithUser);
      void window.fugue.chat.save(messagesWithUser);

      try {
        const result = await window.fugue.flow.run({ graph, userInput: text, history });
        setWarnings(result.warnings ?? []);
        if (!result.ok) {
          setRunError(result.error ?? '流程运行失败');
          return;
        }
        const outputText = result.outputs.map((output) => output.text).join('\n\n');
        if (!outputText.trim()) {
          setRunError('流程没有产生输出');
          return;
        }
        const assistantMessage: ChatMessage = {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: outputText,
          createdAt: new Date().toISOString(),
        };
        setMessages((previous) => {
          const next = [...previous, assistantMessage];
          void window.fugue.chat.save(next);
          return next;
        });
      } catch (error) {
        setRunError(error instanceof Error ? error.message : String(error));
      } finally {
        runningRef.current = false;
        setRunning(false);
      }
    },
    [messages],
  );

  const handleExport = useCallback(async (): Promise<void> => {
    const graph = graphRef.current;
    if (!graph) return;
    const result = await window.fugue.flow.exportGraph(graph);
    if (!result.ok && !result.canceled) setRunError(result.error ?? '导出失败');
  }, []);

  const handleClearChat = useCallback((): void => {
    if (runningRef.current) return;
    setMessages([]);
    setRunError(null);
    setWarnings([]);
    void window.fugue.chat.save([]).then((result) => {
      if (!result.ok) setRunError(result.error ?? '清空对话失败');
    });
  }, []);

  const handleClearDebugConsole = useCallback((): void => {
    void window.fugue.debugConsole.clear();
  }, []);

  const handlePopOutDebugConsole = useCallback((): void => {
    void window.fugue.debugConsole.openWindow();
  }, []);

  const toggleChatFullscreen = useCallback((): void => {
    setChatFullscreen((value) => !value);
  }, []);

  const handleImport = useCallback(async (): Promise<void> => {
    const result = await window.fugue.flow.importGraph();
    if (!result.ok) {
      if (!result.canceled) setRunError(result.error ?? '导入失败');
      return;
    }
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    flowKeyRef.current += 1;
    graphRef.current = result.graph;
    setFlowInit({ graph: result.graph, key: flowKeyRef.current });
    setRunError(null);
    setWarnings([]);
    void window.fugue.debugConsole.clear();
    setNodeStatuses({});
  }, []);

  const requestImportPrompt = useCallback((): void => {
    importConfirmDeadlineRef.current = Date.now() + IMPORT_CONFIRM_WAIT_MS;
    setImportWaitSeconds(Math.ceil(IMPORT_CONFIRM_WAIT_MS / 1000));
    setImportPromptOpen(true);
  }, []);

  const cancelImportPrompt = useCallback((): void => {
    importConfirmDeadlineRef.current = 0;
    setImportWaitSeconds(0);
    setImportPromptOpen(false);
  }, []);

  const confirmImport = useCallback((): void => {
    if (Date.now() < importConfirmDeadlineRef.current) return;
    importConfirmDeadlineRef.current = 0;
    setImportWaitSeconds(0);
    setImportPromptOpen(false);
    void handleImport();
  }, [handleImport]);

  useEffect(
    () =>
      window.fugue.flow.onMenuAction((action) => {
        if (action === 'import') requestImportPrompt();
        else if (action === 'export') void handleExport();
      }),
    [handleExport, requestImportPrompt],
  );

  if (loadError) {
    return (
      <div className={styles.loadError}>
        <Banner status="error" title="加载 Fugue 失败" description={loadError} />
      </div>
    );
  }

  if (!flowInit || !settings) {
    return (
      <div className={styles.loadingScreen}>
        <Spinner size="md" label="正在加载" />
        <Text color="secondary">正在加载…</Text>
      </div>
    );
  }

  return (
    <div className={styles.app}>
      <div
        className={`${styles.workspace} ${dragging ? styles.workspaceDragging : ''} ${
          chatFullscreen ? styles.workspaceChatFullscreen : ''
        }`}
        data-testid="workspace"
      >
        <div className={styles.mainArea} ref={workspaceRef}>
          <section
            className={styles.chatPane}
            data-testid="chat-pane"
            data-fullscreen={chatFullscreen ? 'true' : 'false'}
            style={{ width: chatFullscreen ? '100%' : `${ratio * 100}%` }}
          >
            <ChatPanel
              messages={messages}
              running={running}
              error={runError}
              warnings={warnings}
              onClear={handleClearChat}
              isFullscreen={chatFullscreen}
              onToggleFullscreen={toggleChatFullscreen}
              onSend={(text) => {
                void handleSend(text);
              }}
            />
          </section>
          <div
            className={`${styles.splitter} ${chatFullscreen ? styles.splitterHidden : ''}`}
            role="separator"
            aria-label="调整对话与节点图宽度"
            aria-orientation="vertical"
            aria-hidden={chatFullscreen || undefined}
            aria-valuemin={Math.round(MIN_RATIO * 100)}
            aria-valuemax={Math.round(MAX_RATIO * 100)}
            aria-valuenow={Math.round(ratio * 100)}
            tabIndex={chatFullscreen ? -1 : 0}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              draggingRef.current = true;
              setDragging(true);
            }}
            onPointerMove={(event) => {
              if (!draggingRef.current) return;
              const rect = workspaceRef.current?.getBoundingClientRect();
              if (!rect || rect.width <= 0) return;
              setRatio(clampRatio((event.clientX - rect.left) / rect.width));
            }}
            onPointerUp={(event) => {
              if (!draggingRef.current) return;
              draggingRef.current = false;
              setDragging(false);
              if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                event.currentTarget.releasePointerCapture(event.pointerId);
              }
            }}
            onPointerCancel={() => {
              draggingRef.current = false;
              setDragging(false);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft') {
                event.preventDefault();
                setRatio((current) => clampRatio(current - 0.02));
              } else if (event.key === 'ArrowRight') {
                event.preventDefault();
                setRatio((current) => clampRatio(current + 0.02));
              }
            }}
          />
          <section
            className={`${styles.flowPane} ${chatFullscreen ? styles.flowPaneHidden : ''}`}
            data-testid="flow-pane"
            inert={chatFullscreen || undefined}
          >
            <div className={styles.canvasArea}>
              <FlowCanvas
                key={flowInit.key}
                initialGraph={flowInit.graph}
                settings={settings}
                knowledgeBases={knowledgeBases}
                nodeStatuses={nodeStatuses}
                onGraphChange={handleGraphChange}
              />
              {saveError ? (
                <div className={styles.saveError}>
                  <Banner
                    status="error"
                    title="流程保存失败"
                    description={saveError}
                    isDismissable
                    onDismiss={() => setSaveError(null)}
                  />
                </div>
              ) : null}
            </div>
            {consolePopped ? null : (
              <DebugConsole
                logs={debugLogs}
                onClear={handleClearDebugConsole}
                onPopOut={handlePopOutDebugConsole}
              />
            )}
          </section>
        </div>
        <div
          className={`${styles.knowledgePane} ${
            knowledgePaneOpen ? styles.knowledgePaneOpen : styles.knowledgePaneCollapsed
          } ${chatFullscreen ? styles.knowledgePaneHidden : ''}`}
          data-testid="knowledge-pane"
          data-open={knowledgePaneOpen ? 'true' : 'false'}
          inert={chatFullscreen || undefined}
        >
          {knowledgePaneOpen ? (
            <KnowledgeSidebar
              knowledgeBases={knowledgeBases}
              onCollapse={() => setKnowledgePaneOpen(false)}
            />
          ) : (
            <div className={styles.knowledgeRail}>
              <IconButton
                variant="ghost"
                size="sm"
                label="展开知识库栏"
                tooltip="展开知识库栏"
                icon={<PanelIcon />}
                onClick={() => setKnowledgePaneOpen(true)}
              />
            </div>
          )}
        </div>
      </div>
      <Dialog
        isOpen={importPromptOpen}
        onOpenChange={(isOpen) => {
          if (!isOpen) cancelImportPrompt();
        }}
        width={440}
        purpose="required"
      >
        <Layout
          header={<DialogHeader title="导入流程 JSON" />}
          content={
            <LayoutContent>
              <Text type="body">导入将覆盖当前流程图，当前画布的节点与连线将被替换。</Text>
            </LayoutContent>
          }
          footer={
            <LayoutFooter>
              <HStack gap={2} hAlign="end">
                <Button
                  variant="secondary"
                  label="取消"
                  data-testid="import-overwrite-cancel"
                  onClick={cancelImportPrompt}
                />
                <Button
                  variant="destructive"
                  label={importWaitSeconds > 0 ? `等待 ${importWaitSeconds} 秒` : '继续导入'}
                  isDisabled={importWaitSeconds > 0}
                  data-testid="import-overwrite-confirm"
                  onClick={confirmImport}
                />
              </HStack>
            </LayoutFooter>
          }
        />
      </Dialog>
    </div>
  );
}
