import { useEffect, useMemo, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Markdown } from '@astryxdesign/core/Markdown';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import type { MemoryManagerBootstrap } from '@shared/api';
import type { MemoryEntry } from '@shared/schemas';
import { EditIcon, MemoryIcon, PlusIcon, TrashIcon } from '../components/Icons';
import layout from './WindowLayout.module.css';
import styles from './MemoryManagerWindow.module.css';

function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

function sortEntries(entries: MemoryEntry[]): MemoryEntry[] {
  return [...entries].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function matchesQuery(entry: MemoryEntry, query: string): boolean {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return true;
  return (
    entry.title.toLocaleLowerCase().includes(normalized) ||
    entry.content.toLocaleLowerCase().includes(normalized)
  );
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function previewText(content: string): string {
  return content
    .replace(/[#>*_`~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function MemoryManagerWindow() {
  const [bootstrap, setBootstrap] = useState<MemoryManagerBootstrap | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [entries, setEntries] = useState<MemoryEntry[]>([]);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | 'new' | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    window.fugue.memory
      .getBootstrap()
      .then((loaded) => {
        if (!active) return;
        setBootstrap(loaded);
        setEntries(loaded.entries);
        setSelectedId(sortEntries(loaded.entries)[0]?.id ?? null);
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      active = false;
    };
  }, []);

  const orderedEntries = useMemo(() => sortEntries(entries), [entries]);
  const normalizedQuery = query.trim();
  const visibleEntries = normalizedQuery
    ? orderedEntries.filter((entry) => matchesQuery(entry, normalizedQuery))
    : orderedEntries;
  const selectedEntry = visibleEntries.find((entry) => entry.id === selectedId) ?? null;
  const isEditing = editingId !== null;

  const persistEntries = async (nextEntries: MemoryEntry[]): Promise<boolean> => {
    if (!bootstrap || saving) return false;
    setSaving(true);
    setNotice(null);
    try {
      const result = await window.fugue.memory.saveEntries({
        nodeId: bootstrap.nodeId,
        entries: nextEntries,
      });
      if (!result.ok) {
        setNotice(result.error);
        return false;
      }
      setEntries(result.entries);
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const selectEntry = (entry: MemoryEntry): void => {
    if (isEditing) return;
    setSelectedId(entry.id);
    setConfirmDeleteId(null);
    setFormError(null);
  };

  const startAdd = (): void => {
    setEditingId('new');
    setFormTitle('');
    setFormContent('');
    setFormError(null);
    setConfirmDeleteId(null);
  };

  const startEdit = (entry: MemoryEntry): void => {
    setEditingId(entry.id);
    setFormTitle(entry.title);
    setFormContent(entry.content);
    setFormError(null);
    setConfirmDeleteId(null);
  };

  const cancelEdit = (): void => {
    setEditingId(null);
    setFormError(null);
  };

  const saveForm = async (): Promise<void> => {
    if (!bootstrap || saving || editingId === null) return;
    const title = formTitle.trim();
    const content = formContent.trim();
    if (!title) {
      setFormError('标题不能为空');
      return;
    }
    if (!content) {
      setFormError('内容不能为空');
      return;
    }
    if (title.length > 200) {
      setFormError('标题不能超过 200 个字符');
      return;
    }
    if (content.length > 50_000) {
      setFormError('内容不能超过 50,000 个字符');
      return;
    }
    const now = new Date().toISOString();
    let targetId: string;
    let nextEntries: MemoryEntry[];
    if (editingId === 'new') {
      if (entries.length >= 500) {
        setFormError('记忆数量已达上限（500 条）');
        return;
      }
      targetId = crypto.randomUUID();
      nextEntries = [...entries, { id: targetId, title, content, createdAt: now, updatedAt: now }];
    } else {
      const existing = entries.find((entry) => entry.id === editingId);
      if (!existing) {
        setFormError('记忆不存在');
        return;
      }
      targetId = existing.id;
      nextEntries = entries.map((entry) =>
        entry.id === existing.id ? { ...entry, title, content, updatedAt: now } : entry,
      );
    }
    const saved = await persistEntries(nextEntries);
    if (!saved) return;
    setEditingId(null);
    setFormError(null);
    setSelectedId(targetId);
    if (editingId === 'new') setQuery('');
  };

  const deleteEntry = async (entryId: string): Promise<void> => {
    if (saving) return;
    const nextEntries = entries.filter((entry) => entry.id !== entryId);
    const saved = await persistEntries(nextEntries);
    if (!saved) return;
    setConfirmDeleteId(null);
    const remaining = sortEntries(nextEntries).filter((entry) => matchesQuery(entry, query));
    setSelectedId(remaining[0]?.id ?? null);
  };

  if (loadError) {
    return (
      <div className={layout.errorScreen}>
        <Banner status="error" title="加载记忆失败" description={loadError} />
      </div>
    );
  }

  if (!bootstrap) {
    return (
      <div className={layout.loading}>
        <Spinner size="md" label="正在加载记忆" />
        <Text color="secondary">正在加载记忆…</Text>
      </div>
    );
  }

  return (
    <div className={styles.window}>
      <div className={styles.toolbar}>
        <div className={styles.searchField}>
          <TextInput
            label="搜索记忆"
            isLabelHidden
            size="sm"
            width="100%"
            value={query}
            onChange={(value) => setQuery(value)}
            placeholder="搜索记忆"
            autoComplete="off"
          />
        </div>
        <Button
          variant="secondary"
          size="sm"
          label="新建记忆"
          icon={<PlusIcon />}
          isDisabled={isEditing || saving}
          onClick={startAdd}
        />
      </div>
      {notice ? (
        <div className={styles.notice}>
          <Banner
            status="error"
            title="保存记忆失败"
            description={notice}
            isDismissable
            onDismiss={() => setNotice(null)}
          />
        </div>
      ) : null}
      <div className={styles.workspace}>
        <aside className={styles.listPane} aria-label="记忆列表">
          <div className={styles.listHeader}>
            <Text type="supporting" color="secondary">
              {normalizedQuery ? `${visibleEntries.length} 条匹配` : '全部记忆'}
            </Text>
          </div>
          <div className={styles.list}>
            {visibleEntries.length === 0 ? (
              <div className={styles.listEmpty}>
                <Text type="supporting" color="secondary">
                  {normalizedQuery ? '没有匹配的记忆' : '暂无记忆'}
                </Text>
              </div>
            ) : (
              visibleEntries.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={cx(styles.item, selectedId === entry.id && styles.itemSelected)}
                  aria-pressed={selectedId === entry.id}
                  disabled={isEditing}
                  onClick={() => selectEntry(entry)}
                >
                  <span className={styles.itemTitle}>{entry.title}</span>
                  <span className={styles.itemPreview}>{previewText(entry.content)}</span>
                  <span className={styles.itemMeta}>{formatTime(entry.updatedAt)}</span>
                </button>
              ))
            )}
          </div>
        </aside>
        <section className={styles.detailPane} aria-label="记忆内容">
          {isEditing ? (
            <div className={styles.editorPane}>
              <Heading level={2}>{editingId === 'new' ? '新建记忆' : '编辑记忆'}</Heading>
              {formError ? (
                <Banner status="error" title="无法保存记忆" description={formError} />
              ) : null}
              <div className={styles.editorFields}>
                <TextInput
                  label="标题"
                  value={formTitle}
                  onChange={(value) => setFormTitle(value)}
                  autoComplete="off"
                />
                <TextArea
                  label="内容"
                  value={formContent}
                  onChange={(value) => setFormContent(value)}
                  rows={16}
                  maxLength={50_000}
                  htmlMaxLength={50_000}
                  width="100%"
                  containerClassName={styles.contentField}
                  hasAutoFocus
                />
              </div>
              <div className={styles.editorActions}>
                <Button
                  variant="secondary"
                  size="sm"
                  label="取消"
                  isDisabled={saving}
                  onClick={cancelEdit}
                />
                <Button
                  variant="primary"
                  size="sm"
                  label="保存"
                  isLoading={saving}
                  isDisabled={saving}
                  onClick={() => void saveForm()}
                />
              </div>
            </div>
          ) : selectedEntry ? (
            <div className={styles.viewerPane}>
              <div className={styles.detailHeader}>
                <div className={styles.detailHeading}>
                  <Heading level={2} className={styles.detailTitle}>
                    {selectedEntry.title}
                  </Heading>
                  <Text type="supporting" color="secondary">
                    更新于 {formatTime(selectedEntry.updatedAt)}
                  </Text>
                </div>
                <div className={styles.detailActions}>
                  {confirmDeleteId === selectedEntry.id ? (
                    <>
                      <Text color="secondary">删除这条记忆？</Text>
                      <Button
                        variant="ghost"
                        size="sm"
                        label="取消"
                        isDisabled={saving}
                        onClick={() => setConfirmDeleteId(null)}
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        label="删除"
                        isLoading={saving}
                        isDisabled={saving}
                        onClick={() => void deleteEntry(selectedEntry.id)}
                      />
                    </>
                  ) : (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        label="编辑"
                        icon={<EditIcon />}
                        isDisabled={saving}
                        onClick={() => startEdit(selectedEntry)}
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        label="删除"
                        icon={<TrashIcon size={15} />}
                        isDisabled={saving}
                        onClick={() => setConfirmDeleteId(selectedEntry.id)}
                      />
                    </>
                  )}
                </div>
              </div>
              <div className={styles.viewer}>
                <Markdown
                  className={styles.markdown}
                  density="compact"
                  contentWidth="100%"
                  onLinkClick={(href) => {
                    void window.fugue.openExternal(href).catch(() => undefined);
                    return false;
                  }}
                >
                  {selectedEntry.content}
                </Markdown>
              </div>
            </div>
          ) : (
            <div className={styles.placeholder}>
              <MemoryIcon size={32} />
              <Text color="secondary">
                {visibleEntries.length === 0
                  ? normalizedQuery
                    ? '没有匹配的记忆'
                    : '暂无记忆'
                  : '选择一条记忆'}
              </Text>
            </div>
          )}
        </section>
      </div>
      <footer className={styles.statusbar}>
        <Text type="supporting" color="secondary">
          {entries.length} 条记忆
        </Text>
        <Button
          variant="secondary"
          size="sm"
          label="关闭"
          isDisabled={saving}
          onClick={() => window.close()}
        />
      </footer>
    </div>
  );
}
