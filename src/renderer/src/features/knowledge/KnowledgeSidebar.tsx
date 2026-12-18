import { useEffect, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { DropdownMenu, type DropdownMenuOption } from '@astryxdesign/core/DropdownMenu';
import { HStack, Layout, LayoutContent, LayoutFooter, VStack } from '@astryxdesign/core/Layout';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Spinner } from '@astryxdesign/core/Spinner';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TreeList, type TreeListItemData } from '@astryxdesign/core/TreeList';
import type {
  KnowledgeBaseInfo,
  KnowledgeEntryKind,
  KnowledgeMutationResult,
  KnowledgeTreeEntry,
} from '@shared/schemas';
import {
  BookIcon,
  FileTextIcon,
  FolderIcon,
  MoreIcon,
  PanelIcon,
  PlusIcon,
} from '../../components/Icons';
import styles from './KnowledgeSidebar.module.css';

interface Props {
  knowledgeBases: KnowledgeBaseInfo[];
  onCollapse: () => void;
}

interface ActiveFile {
  kbId: string;
  path: string;
}

type DialogTarget =
  | { kind: 'createKb' }
  | { kind: 'createFolder'; kbId: string; parentPath: string }
  | { kind: 'createMarkdown'; kbId: string; parentPath: string }
  | {
      kind: 'rename';
      kbId: string;
      path: string;
      entryKind: KnowledgeEntryKind;
    }
  | { kind: 'deleteKb'; kbId: string; name: string }
  | {
      kind: 'deleteEntry';
      kbId: string;
      path: string;
      entryKind: KnowledgeEntryKind;
      name: string;
    };

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function kbExpansionKey(kbId: string): string {
  return `kb:${kbId}`;
}

function folderExpansionKey(kbId: string, path: string): string {
  return `folder:${kbId}:${path}`;
}

function dialogTitle(dialog: DialogTarget): string {
  switch (dialog.kind) {
    case 'createKb':
      return '新建知识库';
    case 'createFolder':
      return '新建文件夹';
    case 'createMarkdown':
      return '新建 Markdown';
    case 'rename':
      return '重命名';
    case 'deleteKb':
      return '删除知识库';
    case 'deleteEntry':
      return dialog.entryKind === 'folder' ? '删除文件夹' : '删除 Markdown';
  }
}

function dialogFieldLabel(dialog: DialogTarget): string {
  switch (dialog.kind) {
    case 'createKb':
      return '知识库名称';
    case 'createFolder':
      return '文件夹名称';
    case 'createMarkdown':
      return '文件名';
    case 'rename':
      return dialog.entryKind === 'folder' ? '文件夹名称' : '文件名';
    case 'deleteKb':
    case 'deleteEntry':
      return '';
  }
}

function dialogMessage(dialog: DialogTarget): string {
  switch (dialog.kind) {
    case 'deleteKb':
      return `删除知识库「${dialog.name}」及其全部内容？此操作无法撤销。`;
    case 'deleteEntry':
      return dialog.entryKind === 'folder'
        ? `删除文件夹「${dialog.name}」及其中全部内容？此操作无法撤销。`
        : `删除「${dialog.name}」？此操作无法撤销。`;
    default:
      return '';
  }
}

function dialogConfirmLabel(dialog: DialogTarget): string {
  if (dialog.kind === 'deleteKb' || dialog.kind === 'deleteEntry') return '删除';
  if (dialog.kind === 'rename') return '保存';
  return '创建';
}

export function KnowledgeSidebar({ knowledgeBases, onCollapse }: Props) {
  const [trees, setTrees] = useState<Record<string, KnowledgeTreeEntry[]>>({});
  const [loading, setLoading] = useState(true);
  const [activeFile, setActiveFile] = useState<ActiveFile | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [autoExpandKeys, setAutoExpandKeys] = useState<string[]>([]);
  const [dialog, setDialog] = useState<DialogTarget | null>(null);
  const [dialogValue, setDialogValue] = useState('');
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const loadTrees = async (): Promise<void> => {
      const results = await Promise.all(
        knowledgeBases.map(async (kb) => ({
          kb,
          result: await window.fugue.knowledge.tree({ kbId: kb.id }),
        })),
      );
      if (!active) return;
      const next: Record<string, KnowledgeTreeEntry[]> = {};
      const errors: string[] = [];
      for (const { kb, result } of results) {
        if (result.ok) next[kb.id] = result.entries;
        else errors.push(result.error);
      }
      setTrees(next);
      setLoading(false);
      if (errors.length > 0) setNotice(errors[0] ?? null);
    };
    void loadTrees().catch((error: unknown) => {
      if (!active) return;
      setLoading(false);
      setNotice(errorMessage(error));
    });
    return () => {
      active = false;
    };
  }, [knowledgeBases]);

  useEffect(() => {
    if (activeFile && !knowledgeBases.some((kb) => kb.id === activeFile.kbId)) {
      setActiveFile(null);
    }
  }, [activeFile, knowledgeBases]);

  const finishDialog = (): void => {
    setDialog(null);
    setDialogError(null);
    setDialogValue('');
  };

  const closeDialog = (): void => {
    if (busy) return;
    finishDialog();
  };

  const markExpanded = (...keys: string[]): void => {
    setAutoExpandKeys((previous) => {
      if (keys.every((key) => previous.includes(key))) return previous;
      return [...new Set([...previous, ...keys])];
    });
  };

  const openDialog = (target: DialogTarget, initialValue = ''): void => {
    if (target.kind === 'createMarkdown' || target.kind === 'createFolder') {
      markExpanded(
        target.parentPath
          ? folderExpansionKey(target.kbId, target.parentPath)
          : kbExpansionKey(target.kbId),
      );
    }
    setNotice(null);
    setDialogError(null);
    setDialogValue(initialValue);
    setDialog(target);
  };

  const openEditor = async (kbId: string, path: string): Promise<void> => {
    setNotice(null);
    setActiveFile({ kbId, path });
    try {
      const result = await window.fugue.knowledge.openEditor({ kbId, path });
      if (!result.ok) {
        setActiveFile(null);
        setNotice(result.error);
      }
    } catch (error) {
      setActiveFile(null);
      setNotice(errorMessage(error));
    }
  };

  const submitDialog = async (): Promise<void> => {
    if (!dialog || busy) return;
    const name = dialogValue.trim();
    if (
      dialog.kind !== 'deleteKb' &&
      dialog.kind !== 'deleteEntry' &&
      !name
    ) {
      setDialogError('名称不能为空');
      return;
    }
    setBusy(true);
    setDialogError(null);
    setNotice(null);
    try {
      let result: KnowledgeMutationResult;
      switch (dialog.kind) {
        case 'createKb':
          result = await window.fugue.knowledge.createBase({ name });
          if (result.ok) markExpanded(kbExpansionKey(result.path ?? name));
          break;
        case 'createFolder':
          result = await window.fugue.knowledge.createFolder({
            kbId: dialog.kbId,
            parentPath: dialog.parentPath,
            name,
          });
          break;
        case 'createMarkdown':
          result = await window.fugue.knowledge.createMarkdown({
            kbId: dialog.kbId,
            parentPath: dialog.parentPath,
            name,
          });
          if (result.ok && result.path) {
            setDialog(null);
            setDialogError(null);
            setDialogValue('');
            setActiveFile({ kbId: dialog.kbId, path: result.path });
            const opened = await window.fugue.knowledge.openEditor({
              kbId: dialog.kbId,
              path: result.path,
            });
            if (!opened.ok) {
              setActiveFile(null);
              setNotice(opened.error);
            }
            return;
          }
          break;
        case 'rename':
          result = await window.fugue.knowledge.renameEntry({
            kbId: dialog.kbId,
            path: dialog.path,
            kind: dialog.entryKind,
            name,
          });
          if (
            result.ok &&
            result.path &&
            activeFile?.kbId === dialog.kbId &&
            (activeFile.path === dialog.path ||
              (dialog.entryKind === 'folder' &&
                activeFile.path.startsWith(`${dialog.path}/`)))
          ) {
            setActiveFile({
              kbId: activeFile.kbId,
              path: `${result.path}${activeFile.path.slice(dialog.path.length)}`,
            });
          }
          if (result.ok && result.path && dialog.entryKind === 'folder') {
            const oldPrefix = folderExpansionKey(dialog.kbId, dialog.path);
            const newPrefix = folderExpansionKey(dialog.kbId, result.path);
            setAutoExpandKeys((previous) => {
              let changed = false;
              const next = previous.map((key) => {
                if (key === oldPrefix || key.startsWith(`${oldPrefix}/`)) {
                  changed = true;
                  return `${newPrefix}${key.slice(oldPrefix.length)}`;
                }
                return key;
              });
              if (!next.includes(newPrefix)) {
                next.push(newPrefix);
                changed = true;
              }
              return changed ? next : previous;
            });
          }
          break;
        case 'deleteKb':
          result = await window.fugue.knowledge.deleteBase({ kbId: dialog.kbId });
          if (result.ok) {
            if (activeFile?.kbId === dialog.kbId) setActiveFile(null);
            setAutoExpandKeys((previous) =>
              previous.filter(
                (key) =>
                  key !== kbExpansionKey(dialog.kbId) &&
                  !key.startsWith(`folder:${dialog.kbId}:`),
              ),
            );
          }
          break;
        case 'deleteEntry':
          result = await window.fugue.knowledge.deleteEntry({
            kbId: dialog.kbId,
            path: dialog.path,
            kind: dialog.entryKind,
          });
          if (
            result.ok &&
            activeFile?.kbId === dialog.kbId &&
            (activeFile.path === dialog.path ||
              (dialog.entryKind === 'folder' &&
                activeFile.path.startsWith(`${dialog.path}/`)))
          ) {
            setActiveFile(null);
          }
          if (result.ok && dialog.entryKind === 'folder') {
            const removedPrefix = folderExpansionKey(dialog.kbId, dialog.path);
            setAutoExpandKeys((previous) =>
              previous.filter(
                (key) =>
                  key !== removedPrefix && !key.startsWith(`${removedPrefix}/`),
              ),
            );
          }
          break;
      }
      if (!result.ok) {
        setDialogError(result.error);
        return;
      }
      finishDialog();
    } catch (error) {
      setDialogError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const buildEntryItems = (kbId: string, entries: KnowledgeTreeEntry[]): TreeListItemData[] =>
    entries.map((entry) => {
      const isFolder = entry.kind === 'folder';
      const childItems = isFolder ? buildEntryItems(kbId, entry.children ?? []) : undefined;
      const folderKey = folderExpansionKey(kbId, entry.path);
      const actions: DropdownMenuOption[] = isFolder
        ? [
            {
              id: 'new-markdown',
              label: '新建 Markdown',
              onClick: () =>
                openDialog({ kind: 'createMarkdown', kbId, parentPath: entry.path }),
            },
            {
              id: 'new-folder',
              label: '新建文件夹',
              onClick: () => openDialog({ kind: 'createFolder', kbId, parentPath: entry.path }),
            },
            {
              id: 'rename',
              label: '重命名',
              onClick: () =>
                openDialog(
                  { kind: 'rename', kbId, path: entry.path, entryKind: entry.kind },
                  entry.name,
                ),
            },
            {
              id: 'delete',
              label: '删除文件夹',
              variant: 'destructive',
              onClick: () =>
                openDialog({
                  kind: 'deleteEntry',
                  kbId,
                  path: entry.path,
                  entryKind: entry.kind,
                  name: entry.name,
                }),
            },
          ]
        : [
            { id: 'edit', label: '编辑', onClick: () => void openEditor(kbId, entry.path) },
            {
              id: 'rename',
              label: '重命名',
              onClick: () =>
                openDialog(
                  { kind: 'rename', kbId, path: entry.path, entryKind: entry.kind },
                  entry.name,
                ),
            },
            {
              id: 'delete',
              label: '删除',
              variant: 'destructive',
              onClick: () =>
                openDialog({
                  kind: 'deleteEntry',
                  kbId,
                  path: entry.path,
                  entryKind: entry.kind,
                  name: entry.name,
                }),
            },
          ];

      return {
        id: `${entry.kind}:${kbId}:${entry.path}`,
        label: (
          <Text maxLines={1} hasTruncateTooltip>
            {entry.name}
          </Text>
        ),
        startContent: isFolder ? <FolderIcon /> : <FileTextIcon />,
        endContent: (
          <HStack gap={0} className={styles.rowActions}>
            <DropdownMenu
              button={{
                label: `操作：${entry.name}`,
                variant: 'ghost',
                size: 'sm',
                isIconOnly: true,
                icon: <MoreIcon />,
                tooltip: '操作',
              }}
              items={actions}
              presentation="popover"
              placement="below"
              alignment="end"
              menuWidth={176}
            />
          </HStack>
        ),
        ...(isFolder
          ? {
              children: childItems,
              ...(childItems &&
              childItems.length > 0 &&
              autoExpandKeys.includes(folderKey)
                ? { isExpanded: true }
                : {}),
              className: styles.treeRow,
            }
          : {
              onClick: () => {
                void openEditor(kbId, entry.path);
              },
              isSelected: activeFile?.kbId === kbId && activeFile.path === entry.path,
              className: styles.treeRow,
            }),
      };
    });

  const treeItems: TreeListItemData[] = knowledgeBases.map((kb) => {
        const kbKey = kbExpansionKey(kb.id);
        const actions: DropdownMenuOption[] = [
          {
            id: 'new-markdown',
            label: '新建 Markdown',
            onClick: () => openDialog({ kind: 'createMarkdown', kbId: kb.id, parentPath: '' }),
          },
          {
            id: 'new-folder',
            label: '新建文件夹',
            onClick: () => openDialog({ kind: 'createFolder', kbId: kb.id, parentPath: '' }),
          },
          {
            id: 'delete-kb',
            label: '删除知识库',
            variant: 'destructive',
            onClick: () => openDialog({ kind: 'deleteKb', kbId: kb.id, name: kb.name }),
          },
        ];
        const children = buildEntryItems(kb.id, trees[kb.id] ?? []);
        return {
          id: `kb:${kb.id}`,
          label: (
            <Text weight="medium" maxLines={1} hasTruncateTooltip>
              {kb.name}
            </Text>
          ),
          startContent: <BookIcon />,
          endContent: (
            <HStack gap={0} className={styles.rowActions}>
              <DropdownMenu
                button={{
                  label: `操作：${kb.name}`,
                  variant: 'ghost',
                  size: 'sm',
                  isIconOnly: true,
                  icon: <MoreIcon />,
                  tooltip: '操作',
                }}
                items={actions}
                presentation="popover"
                placement="below"
                alignment="end"
                menuWidth={176}
              />
            </HStack>
          ),
          ...(children.length > 0 ? { children } : {}),
          ...(autoExpandKeys.includes(kbKey) && children.length > 0 ? { isExpanded: true } : {}),
          className: styles.treeRow,
        } satisfies TreeListItemData;
      });

  const fieldLabel = dialog ? dialogFieldLabel(dialog) : '';
  const isDeleteDialog =
    dialog?.kind === 'deleteKb' || dialog?.kind === 'deleteEntry';

  return (
    <aside className={styles.sidebar} aria-label="知识库管理">
      <div className={styles.header}>
        <Text weight="semibold">知识库</Text>
        <HStack gap={0} vAlign="center">
          <IconButton
            variant="ghost"
            size="sm"
            label="收起知识库栏"
            tooltip="收起知识库栏"
            icon={<PanelIcon />}
            onClick={onCollapse}
          />
          <IconButton
            variant="ghost"
            size="sm"
            label="新建知识库"
            tooltip="新建知识库"
            icon={<PlusIcon />}
            onClick={() => openDialog({ kind: 'createKb' })}
          />
        </HStack>
      </div>
      {notice ? (
        <div className={styles.notice}>
          <Banner
            status="error"
            title="操作失败"
            description={notice}
            isDismissable
            onDismiss={() => setNotice(null)}
          />
        </div>
      ) : null}
      <div className={styles.body}>
        {loading ? (
          <div className={styles.centerState}>
            <Spinner size="sm" label="正在加载知识库" />
          </div>
        ) : knowledgeBases.length === 0 ? (
          <div className={styles.centerState}>
            <Text type="supporting" color="secondary">
              暂无知识库
            </Text>
          </div>
        ) : (
          <div className={styles.treeScroll}>
            <TreeList
              items={treeItems}
              density="compact"
              variant="lineGuides"
              aria-label="知识库文件"
              data-testid="knowledge-tree"
            />
          </div>
        )}
      </div>
      <Dialog
        isOpen={dialog !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) closeDialog();
        }}
        width={420}
        purpose="form"
      >
        {dialog ? (
          <Layout
            header={<DialogHeader title={dialogTitle(dialog)} />}
            content={
              <LayoutContent>
                <VStack gap={3}>
                  {isDeleteDialog ? <Text>{dialogMessage(dialog)}</Text> : null}
                  {!isDeleteDialog ? (
                    <TextInput
                      label={fieldLabel}
                      value={dialogValue}
                      onChange={(value) => setDialogValue(value)}
                      onEnter={() => void submitDialog()}
                      isDisabled={busy}
                      hasAutoFocus
                      autoComplete="off"
                      hasSpellCheck={false}
                      {...(dialog.kind === 'createMarkdown'
                        ? { placeholder: 'guide.md' }
                        : {})}
                    />
                  ) : null}
                  {dialog.kind === 'createMarkdown' ? (
                    <Text type="supporting" color="secondary">
                      未填写 .md 时自动补全
                    </Text>
                  ) : null}
                  {dialogError ? (
                    <Banner status="error" title="操作失败" description={dialogError} />
                  ) : null}
                </VStack>
              </LayoutContent>
            }
            footer={
              <LayoutFooter>
                <HStack gap={2} hAlign="end">
                  <Button
                    variant="secondary"
                    label="取消"
                    isDisabled={busy}
                    onClick={closeDialog}
                  />
                  <Button
                    variant={isDeleteDialog ? 'destructive' : 'primary'}
                    label={dialogConfirmLabel(dialog)}
                    isLoading={busy}
                    isDisabled={busy}
                    onClick={() => void submitDialog()}
                  />
                </HStack>
              </LayoutFooter>
            }
          />
        ) : null}
      </Dialog>
    </aside>
  );
}
