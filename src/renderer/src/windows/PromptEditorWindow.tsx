import { useEffect, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Markdown } from '@astryxdesign/core/Markdown';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import type { PromptEditorBootstrap } from '@shared/api';
import { EyeIcon } from '../components/Icons';
import layout from './WindowLayout.module.css';
import styles from './PromptEditorWindow.module.css';

export function PromptEditorWindow() {
  const [bootstrap, setBootstrap] = useState<PromptEditorBootstrap | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    window.fugue.promptEditor
      .getBootstrap()
      .then((loaded) => {
        if (!active) return;
        setBootstrap(loaded);
        setDraft(loaded.systemPrompt);
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      active = false;
    };
  }, []);

  if (loadError) {
    return (
      <div className={layout.errorScreen}>
        <Banner status="error" title="加载系统提示词失败" description={loadError} />
      </div>
    );
  }

  if (!bootstrap) {
    return (
      <div className={layout.loading}>
        <Spinner size="md" label="正在加载系统提示词" />
        <Text color="secondary">正在加载系统提示词…</Text>
      </div>
    );
  }

  const submit = async (): Promise<void> => {
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      await window.fugue.promptEditor.submit({ systemPrompt: draft });
    } catch (error) {
      setSaving(false);
      setNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const cancel = (): void => {
    void window.fugue.promptEditor.cancel().catch(() => undefined);
  };

  return (
    <div className={styles.window}>
      <div className={styles.workspace}>
        {notice ? (
          <div className={styles.notice}>
            <Banner
              status="error"
              title="保存失败"
              description={notice}
              isDismissable
              onDismiss={() => setNotice(null)}
            />
          </div>
        ) : null}
        <div className={styles.panes}>
          <div className={styles.editorPane}>
            <TextArea
              label="系统提示词"
              isLabelHidden
              value={draft}
              onChange={(value) => setDraft(value)}
              rows={24}
              maxLength={50_000}
              htmlMaxLength={50_000}
              hasSpellCheck={false}
              width="100%"
              containerClassName={styles.editorField}
              hasAutoFocus
            />
          </div>
          {showPreview ? (
            <section className={styles.previewPane} aria-label="Markdown 预览">
              {draft.trim() ? (
                <Markdown
                  className={styles.markdown}
                  density="compact"
                  contentWidth="100%"
                  onLinkClick={(href) => {
                    void window.fugue.openExternal(href).catch(() => undefined);
                    return false;
                  }}
                >
                  {draft}
                </Markdown>
              ) : (
                <Text color="secondary">暂无内容</Text>
              )}
            </section>
          ) : null}
        </div>
      </div>
      <footer className={styles.statusbar}>
        <Text type="supporting" color="secondary">
          {draft.length.toLocaleString()} / 50,000
        </Text>
        <div className={styles.statusActions}>
          <Button
            variant={showPreview ? 'secondary' : 'ghost'}
            size="sm"
            label={showPreview ? '收起预览' : 'Markdown 预览'}
            icon={<EyeIcon />}
            aria-pressed={showPreview}
            onClick={() => setShowPreview((visible) => !visible)}
          />
          <Button variant="ghost" size="sm" label="取消" onClick={cancel} />
          <Button
            variant="primary"
            size="sm"
            label="保存"
            isLoading={saving}
            onClick={() => void submit()}
          />
        </div>
      </footer>
    </div>
  );
}
