import { useEffect, useRef, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { ChatComposer, ChatComposerInput } from '@astryxdesign/core/Chat';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Markdown } from '@astryxdesign/core/Markdown';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import type { ChatMessage } from '@shared/schemas';
import { PanelIcon, TrashIcon } from '../../components/Icons';
import styles from './ChatPanel.module.css';

interface Props {
  messages: ChatMessage[];
  running: boolean;
  error: string | null;
  warnings: string[];
  onSend: (text: string) => void;
  onClear: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

export function ChatPanel({
  messages,
  running,
  error,
  warnings,
  onSend,
  onClear,
  isFullscreen,
  onToggleFullscreen,
}: Props) {
  const [input, setInput] = useState('');
  const messagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = messagesRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
  }, [messages, running, error, warnings]);

  const submit = (value: string): void => {
    const text = value.trim();
    if (!text || running) return;
    onSend(text);
    setInput('');
  };

  return (
    <section
      className={`${styles.chat} ${isFullscreen ? styles.chatFullscreen : ''}`}
      aria-label="对话"
      data-chat-fullscreen={isFullscreen ? 'true' : 'false'}
    >
      <div className={styles.header}>
        <Text weight="semibold">对话</Text>
        <div className={styles.headerActions}>
          <IconButton
            variant="ghost"
            size="sm"
            label={isFullscreen ? '退出全屏' : '全屏聊天'}
            tooltip={isFullscreen ? '退出全屏' : '全屏聊天'}
            icon={
              <span className={`${styles.panelIcon} ${isFullscreen ? styles.panelIconActive : ''}`}>
                <PanelIcon />
              </span>
            }
            onClick={onToggleFullscreen}
          />
          <IconButton
            variant="ghost"
            size="sm"
            label="清空"
            tooltip="清空对话"
            icon={<TrashIcon size={16} />}
            isDisabled={running || messages.length === 0}
            onClick={onClear}
          />
        </div>
      </div>

      <div className={styles.messagesArea} data-testid="chat-history">
        <div className={styles.messages} data-testid="chat-messages" ref={messagesRef}>
          {messages.length === 0 && !running ? (
            <div className={styles.empty}>
              <Text color="secondary">暂无消息</Text>
            </div>
          ) : null}
          {messages.map((message) =>
            message.role === 'user' ? (
              <div className={styles.userRow} key={message.id}>
                <div className={styles.userBubble}>
                  <Text as="p">{message.content}</Text>
                </div>
              </div>
            ) : (
              <div className={styles.assistantRow} key={message.id}>
                <Markdown
                  className={styles.markdown}
                  density="compact"
                  contentWidth="100%"
                  onLinkClick={(href) => {
                    void window.fugue.openExternal(href).catch(() => undefined);
                    return false;
                  }}
                >
                  {message.content}
                </Markdown>
              </div>
            ),
          )}
          {running ? (
            <div className={styles.runningRow}>
              <Spinner size="sm" label="流程运行中" />
              <Text color="secondary">流程运行中…</Text>
            </div>
          ) : null}
          {error || warnings.length > 0 ? (
            <div className={styles.banners}>
              {error ? <Banner status="error" title="运行失败" description={error} /> : null}
              {warnings.map((warning, index) => (
                <Banner
                  key={`${index}-${warning}`}
                  status="warning"
                  title="运行提示"
                  description={warning}
                />
              ))}
            </div>
          ) : null}
        </div>
        <div className={styles.fade} data-testid="chat-fade" aria-hidden="true" />
      </div>

      <div className={styles.composer}>
        <ChatComposer
          value={input}
          onChange={setInput}
          onSubmit={submit}
          placeholder="输入消息"
          isDisabled={running}
          input={
            <ChatComposerInput
              label="输入消息"
              maxRows={8}
              hasHistory={false}
              className={styles.composerInput}
            />
          }
          data-testid="chat-composer"
        />
      </div>
    </section>
  );
}
