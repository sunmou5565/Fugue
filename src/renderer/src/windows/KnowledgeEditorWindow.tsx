import { useEffect, useRef, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { HStack, Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Markdown } from '@astryxdesign/core/Markdown';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import type { KnowledgeEditorBootstrap } from '@shared/schemas';
import { EyeIcon, FileTextIcon, SaveIcon } from '../components/Icons';
import layout from './WindowLayout.module.css';
import styles from './KnowledgeEditorWindow.module.css';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function KnowledgeEditorWindow() {
  const [bootstrap, setBootstrap] = useState<KnowledgeEditorBootstrap | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [savedContent, setSavedContent] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [savedOnce, setSavedOnce] = useState(false);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const allowCloseRef = useRef(false);
  const dirtyRef = useRef(false);
  const saveRef = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    let active = true;
    window.fugue.knowledge
      .getEditorBootstrap()
      .then((loaded) => {
        if (!active) return;
        setBootstrap(loaded);
        setDraft(loaded.content);
        setSavedContent(loaded.content);
      })
      .catch((error: unknown) => {
        if (active) setLoadError(errorMessage(error));
      });
    return () => {
      active = false;
    };
  }, []);

  const dirty = bootstrap !== null && draft !== savedContent;
  dirtyRef.current = dirty;

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent): void => {
      if (!dirtyRef.current || allowCloseRef.current) return;
      event.preventDefault();
      event.returnValue = '';
      setConfirmCloseOpen(true);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      void saveRef.current();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, []);

  if (loadError) {
    return (
      <div className={layout.errorScreen}>
        <Banner status="error" title="加载 Markdown 失败" description={loadError} />
      </div>
    );
  }

  if (!bootstrap) {
    return (
      <div className={layout.loading}>
        <Spinner size="md" label="正在加载 Markdown" />
        <Text color="secondary">正在加载 Markdown…</Text>
      </div>
    );
  }

  const pathSegments = bootstrap.path.split('/');
  const fileName = pathSegments.at(-1) ?? bootstrap.path;
  const folderPath = [bootstrap.kbName, ...pathSegments.slice(0, -1)].join(' / ');
  const displayPath = `${folderPath} / ${fileName}`;
  const save = async (): Promise<void> => {
    if (saving || !dirty || confirmCloseOpen) return;
    setSaving(true);
    setNotice(null);
    try {
      const result = await window.fugue.knowledge.saveEditor({ content: draft });
      if (!result.ok) {
        setNotice(result.error);
        return;
      }
      setSavedContent(draft);
      setSavedOnce(true);
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };
  saveRef.current = save;

  const discardAndClose = (): void => {
    allowCloseRef.current = true;
    window.close();
  };

  return (
    <div className={styles.window}>
      <header className={styles.toolbar} data-testid="knowledge-editor-toolbar">
        <HStack gap={2} vAlign="center" className={styles.fileContext}>
          <span className={styles.fileIcon} aria-hidden="true">
            <FileTextIcon size={16} />
          </span>
          <Text weight="medium" maxLines={1} hasTruncateTooltip className={styles.fileName}>
            {fileName}
          </Text>
          <Text
            type="supporting"
            color="secondary"
            maxLines={1}
            hasTruncateTooltip
            className={styles.fileLocation}
          >
            {folderPath}
          </Text>
        </HStack>
        <HStack gap={1} vAlign="center" className={styles.toolbarActions}>
          <IconButton
            variant={showPreview ? 'secondary' : 'ghost'}
            size="sm"
            label={showPreview ? '收起预览' : 'Markdown 预览'}
            tooltip={showPreview ? '收起预览' : 'Markdown 预览'}
            icon={<EyeIcon />}
            aria-pressed={showPreview}
            onClick={() => setShowPreview((visible) => !visible)}
          />
          <IconButton
            variant="primary"
            size="sm"
            label="保存"
            tooltip="保存 (Ctrl+S)"
            icon={<SaveIcon />}
            isDisabled={saving || !dirty}
            isLoading={saving}
            aria-keyshortcuts="Control+S"
            data-testid="knowledge-editor-save"
            onClick={() => void save()}
          />
        </HStack>
      </header>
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
              label={displayPath}
              isLabelHidden
              value={draft}
              onChange={(value) => {
                setDraft(value);
                setSavedOnce(false);
              }}
              rows={24}
              maxLength={1_000_000}
              htmlMaxLength={1_000_000}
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
        <Text type="supporting" color={dirty ? 'primary' : 'secondary'}>
          {saving ? '正在保存…' : dirty ? '未保存' : savedOnce ? '已保存' : '未修改'}
        </Text>
        <Text type="supporting" color="secondary" className={styles.charCount}>
          {draft.length.toLocaleString()} / 1,000,000
        </Text>
      </footer>
      <Dialog
        isOpen={confirmCloseOpen}
        onOpenChange={(isOpen) => {
          if (!isOpen) setConfirmCloseOpen(false);
        }}
        width={400}
        purpose="form"
      >
        <Layout
          header={<DialogHeader title="未保存的更改" />}
          content={
            <LayoutContent>
              <Text>关闭后，未保存的更改将丢失。</Text>
            </LayoutContent>
          }
          footer={
            <LayoutFooter>
              <HStack gap={2} hAlign="end">
                <Button
                  variant="secondary"
                  label="继续编辑"
                  onClick={() => setConfirmCloseOpen(false)}
                />
                <Button variant="destructive" label="放弃更改" onClick={discardAndClose} />
              </HStack>
            </LayoutFooter>
          }
        />
      </Dialog>
    </div>
  );
}
