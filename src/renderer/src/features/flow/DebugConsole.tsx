import { useEffect, useRef, useState } from 'react';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Text } from '@astryxdesign/core/Text';
import type { DebugLogEntry } from '@shared/schemas';
import { ChevronDownIcon, PopOutIcon, TrashIcon } from '../../components/Icons';
import styles from './DebugConsole.module.css';

interface DebugConsoleProps {
  logs: DebugLogEntry[];
  onClear: () => void;
  onPopOut?: () => void;
  standalone?: boolean;
}

function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

const DATA_TYPE_LABEL: Record<DebugLogEntry['dataType'], string> = {
  prompt: 'Prompt',
  knowledge: '知识库',
  memory: '记忆',
};

function formatTime(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return timestamp;
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

export function DebugConsole({ logs, onClear, onPopOut, standalone = false }: DebugConsoleProps) {
  const [expanded, setExpanded] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const previousCountRef = useRef(logs.length);
  const isExpanded = standalone || expanded;

  useEffect(() => {
    if (logs.length > previousCountRef.current) setExpanded(true);
    previousCountRef.current = logs.length;
  }, [logs.length]);

  useEffect(() => {
    if (!isExpanded) return;
    const body = bodyRef.current;
    if (body) body.scrollTop = body.scrollHeight;
  }, [isExpanded, logs.length]);

  return (
    <section
      className={cx(styles.console, standalone && styles.consoleStandalone)}
      aria-label="控制台"
    >
      <div className={styles.header}>
        {standalone ? (
          <div className={styles.titleGroup}>
            <span className={styles.label}>控制台</span>
            <span className={styles.count}>{logs.length}</span>
          </div>
        ) : (
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={expanded}
            aria-label={expanded ? '收起控制台' : '展开控制台'}
            onClick={() => setExpanded((value) => !value)}
          >
            <span className={cx(styles.chevron, expanded && styles.chevronOpen)} aria-hidden="true">
              <ChevronDownIcon />
            </span>
            <span className={styles.label}>控制台</span>
            <span className={styles.count}>{logs.length}</span>
          </button>
        )}
        <div className={styles.actions}>
          {!standalone && onPopOut ? (
            <IconButton
              variant="ghost"
              size="sm"
              label="弹出"
              tooltip="弹出为独立窗口"
              icon={<PopOutIcon />}
              onClick={onPopOut}
            />
          ) : null}
          <IconButton
            variant="ghost"
            size="sm"
            label="清空"
            tooltip="清空"
            icon={<TrashIcon size={16} />}
            isDisabled={logs.length === 0}
            onClick={onClear}
          />
        </div>
      </div>
      {isExpanded ? (
        <div
          className={styles.body}
          ref={bodyRef}
          role="log"
          aria-label="调试输出"
          aria-live="polite"
        >
          {logs.length === 0 ? (
            <div className={styles.empty}>
              <Text type="supporting" color="secondary">
                暂无调试输出
              </Text>
            </div>
          ) : (
            logs.map((entry) => (
              <div className={styles.entry} key={entry.id}>
                <div className={styles.entryHeader}>
                  <span
                    className={cx(
                      styles.type,
                      entry.dataType === 'prompt' && styles.typePrompt,
                      entry.dataType === 'knowledge' && styles.typeKnowledge,
                      entry.dataType === 'memory' && styles.typeMemory,
                    )}
                  >
                    {DATA_TYPE_LABEL[entry.dataType]}
                  </span>
                  <span className={styles.source}>{entry.nodeLabel}</span>
                  <time className={styles.time} dateTime={entry.timestamp}>
                    {formatTime(entry.timestamp)}
                  </time>
                </div>
                <pre className={styles.content}>{entry.content}</pre>
              </div>
            ))
          )}
        </div>
      ) : null}
    </section>
  );
}
