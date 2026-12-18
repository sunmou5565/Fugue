import { expect, test } from '@playwright/test';
import {
  _electron as electron,
  type ElectronApplication,
  type Locator,
  type Page,
} from 'playwright';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';

async function openRowMenu(
  main: Page,
  sidebar: Locator,
  rowName: string,
  action: string,
): Promise<void> {
  const row = sidebar.getByRole('treeitem', { name: rowName, exact: true });
  await expect(row).toBeVisible();
  await row.hover();
  await sidebar.getByRole('button', { name: `操作：${rowName}`, exact: true }).click();
  const item = main.getByRole('menuitem', { name: action, exact: true });
  await expect(item).toBeVisible();
  await item.click();
}

async function requestEditorClose(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ BrowserWindow }) => {
    const editor = BrowserWindow.getAllWindows().find(
      (window) => window.getTitle() === 'Markdown 编辑',
    );
    if (!editor) throw new Error('Markdown 编辑窗口不存在');
    editor.close();
  });
}

async function closeEditor(app: ElectronApplication, editor: Page): Promise<void> {
  const closed = editor.waitForEvent('close', { timeout: 10_000 });
  await requestEditorClose(app);
  await closed;
}

async function windowStates(app: ElectronApplication) {
  return app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((window) => ({
      title: window.getTitle(),
      isModal: window.isModal(),
      hasParent: window.getParentWindow() !== null,
      visible: window.isVisible(),
    })),
  );
}

test('knowledge sidebar manages local folders and Markdown in a separate editor window', async () => {
  const project = process.cwd();
  const tempRoot = path.join(
    project,
    '.tmp-e2e',
    `knowledge-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  const userData = path.join(tempRoot, 'userdata');
  const knowledgeRoot = path.join(tempRoot, 'knowledge');
  const kbDir = path.join(knowledgeRoot, '项目资料');
  mkdirSync(knowledgeRoot, { recursive: true });
  const requireFromProject = createRequire(path.join(project, 'package.json'));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    FUGUE_USER_DATA_DIR: userData,
    FUGUE_KNOWLEDGE_DIR: knowledgeRoot,
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({
    executablePath: requireFromProject('electron') as string,
    args: [project, '--no-sandbox'],
    cwd: project,
    env,
    timeout: 30_000,
  });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const watchPage = (page: Page, label: string): void => {
    page.setDefaultTimeout(8_000);
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(`${label}: ${message.text()}`);
    });
    page.on('pageerror', (error) => pageErrors.push(`${label}: ${error.message}`));
  };

  try {
    const main = await app.firstWindow({ timeout: 30_000 });
    watchPage(main, 'main');
    await main.waitForLoadState('domcontentloaded');
    const sidebar = main.getByRole('complementary', { name: '知识库管理' });
    const workspace = main.getByTestId('workspace');
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByText('暂无知识库', { exact: true })).toBeVisible();
    await expect(sidebar.locator('textarea')).toHaveCount(0);

    const workspaceBox = await workspace.boundingBox();
    const sidebarBox = await sidebar.boundingBox();
    const chatBox = await main.getByTestId('chat-pane').boundingBox();
    const flowBox = await main.getByTestId('flow-pane').boundingBox();
    if (!workspaceBox || !sidebarBox || !chatBox || !flowBox) {
      throw new Error('main layout is not measurable');
    }
    expect(Math.abs(chatBox.x - workspaceBox.x)).toBeLessThan(2);
    expect(sidebarBox.x).toBeGreaterThanOrEqual(flowBox.x + flowBox.width - 1);
    expect(
      Math.abs(sidebarBox.x + sidebarBox.width - (workspaceBox.x + workspaceBox.width)),
    ).toBeLessThan(2);

    // The right pane can collapse to a rail and reopen without losing its state.
    await sidebar.getByRole('button', { name: '收起知识库栏', exact: true }).click();
    const expandButton = main.getByRole('button', { name: '展开知识库栏', exact: true });
    await expect(expandButton).toBeVisible();
    await expandButton.click();
    await expect(sidebar.getByRole('button', { name: '新建知识库', exact: true })).toBeVisible();

    // Create a knowledge base through the header dialog.
    await sidebar.getByRole('button', { name: '新建知识库', exact: true }).click();
    const createKbDialog = main.getByRole('dialog', { name: '新建知识库' });
    await expect(createKbDialog).toBeVisible();
    await createKbDialog.getByRole('textbox', { name: '知识库名称' }).fill('项目资料');
    await createKbDialog.getByRole('button', { name: '创建', exact: true }).click();
    const kbRow = sidebar.getByRole('treeitem', { name: '项目资料', exact: true });
    await expect(kbRow).toBeVisible();
    await expect.poll(() => existsSync(kbDir)).toBe(true);

    // Creating Markdown asks for a name (appending .md) and opens the separate editor window.
    await openRowMenu(main, sidebar, '项目资料', '新建 Markdown');
    const createMdDialog = main.getByRole('dialog', { name: '新建 Markdown' });
    await expect(createMdDialog).toBeVisible();
    await expect(createMdDialog).toContainText('未填写 .md 时自动补全');
    await createMdDialog.getByRole('textbox', { name: '文件名' }).fill('说明');
    const editorPromise = app.waitForEvent('window', { timeout: 15_000 });
    await createMdDialog.getByRole('button', { name: '创建', exact: true }).click();
    const editor = await editorPromise;
    watchPage(editor, 'knowledge-editor');
    await editor.waitForLoadState('domcontentloaded');
    await expect(editor.locator('textarea')).toBeVisible();
    expect(await editor.title()).toBe('Markdown 编辑');
    const editorToolbar = editor.getByTestId('knowledge-editor-toolbar');
    await expect(editorToolbar.getByText('说明.md', { exact: true })).toBeVisible();
    await expect(editorToolbar.getByText('项目资料', { exact: true })).toBeVisible();
    const saveButton = editor.getByRole('button', { name: '保存', exact: true });
    await expect(editor.getByRole('button', { name: '关闭', exact: true })).toHaveCount(0);
    await expect(editor.getByRole('contentinfo').getByRole('button')).toHaveCount(0);
    await expect(saveButton.locator('svg')).toBeVisible();
    expect((await saveButton.textContent())?.trim()).toBe('');
    const saveBox = await saveButton.boundingBox();
    const textareaBox = await editor.locator('textarea').boundingBox();
    if (!saveBox || !textareaBox) throw new Error('editor toolbar geometry is missing');
    expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(textareaBox.y + 1);
    const editorWindow = (await windowStates(app)).find(
      (window) => window.title === 'Markdown 编辑',
    );
    expect(editorWindow).toMatchObject({ isModal: true, hasParent: true, visible: true });
    const introPath = path.join(kbDir, '说明.md');
    expect(readFileSync(introPath, 'utf8')).toBe('');
    await expect(saveButton).toBeDisabled();

    const introContent = '# 说明\n\n第一版内容';
    await editor.locator('textarea').fill(introContent);
    await expect(editor.getByText('未保存', { exact: true })).toBeVisible();
    await expect(saveButton).toBeEnabled();
    await requestEditorClose(app);
    const unsavedDialog = editor.getByRole('dialog', { name: '未保存的更改' });
    await expect(unsavedDialog).toBeVisible();
    await expect(unsavedDialog).toContainText('关闭后，未保存的更改将丢失。');
    await unsavedDialog.getByRole('button', { name: '继续编辑', exact: true }).click();
    await expect(unsavedDialog).toHaveCount(0);
    await editor.getByRole('button', { name: 'Markdown 预览', exact: true }).click();
    await expect(editor.getByRole('heading', { name: '说明', exact: true })).toBeVisible();
    await expect(editor.getByText('第一版内容', { exact: true })).toBeVisible();
    await editor.keyboard.press('Control+s');
    await expect(editor.getByText('已保存', { exact: true })).toBeVisible();
    expect(readFileSync(introPath, 'utf8')).toBe(introContent);
    await expect(saveButton).toBeDisabled();

    const revisedContent = `${introContent}\n\n第二版`;
    await editor.locator('textarea').fill(revisedContent);
    await expect(editor.getByText('未保存', { exact: true })).toBeVisible();
    await saveButton.click();
    await expect(editor.getByText('已保存', { exact: true })).toBeVisible();
    expect(readFileSync(introPath, 'utf8')).toBe(revisedContent);
    await closeEditor(app, editor);

    const introRow = sidebar.getByRole('treeitem', { name: '说明.md', exact: true });
    await expect(introRow).toBeVisible();
    await expect(kbRow).toHaveAttribute('aria-expanded', 'true');

    // Create a folder at the root and a Markdown file inside it.
    await openRowMenu(main, sidebar, '项目资料', '新建文件夹');
    const createFolderDialog = main.getByRole('dialog', { name: '新建文件夹' });
    await createFolderDialog.getByRole('textbox', { name: '文件夹名称' }).fill('章节');
    await createFolderDialog.getByRole('button', { name: '创建', exact: true }).click();
    const folderRow = sidebar.getByRole('treeitem', { name: '章节', exact: true });
    await expect(folderRow).toBeVisible();
    expect(existsSync(path.join(kbDir, '章节'))).toBe(true);

    await openRowMenu(main, sidebar, '章节', '新建 Markdown');
    const nestedMdDialog = main.getByRole('dialog', { name: '新建 Markdown' });
    await nestedMdDialog.getByRole('textbox', { name: '文件名' }).fill('附录.md');
    const nestedEditorPromise = app.waitForEvent('window', { timeout: 15_000 });
    await nestedMdDialog.getByRole('button', { name: '创建', exact: true }).click();
    const nestedEditor = await nestedEditorPromise;
    watchPage(nestedEditor, 'knowledge-editor');
    await nestedEditor.waitForLoadState('domcontentloaded');
    await expect(nestedEditor.locator('textarea')).toBeVisible();
    const nestedToolbar = nestedEditor.getByTestId('knowledge-editor-toolbar');
    await expect(nestedToolbar.getByText('附录.md', { exact: true })).toBeVisible();
    await expect(nestedToolbar.getByText('项目资料 / 章节', { exact: true })).toBeVisible();
    const nestedPath = path.join(kbDir, '章节', '附录.md');
    expect(readFileSync(nestedPath, 'utf8')).toBe('');
    await nestedEditor.locator('textarea').fill('附录正文');
    await nestedEditor.getByRole('button', { name: '保存', exact: true }).click();
    await expect(nestedEditor.getByText('已保存', { exact: true })).toBeVisible();
    expect(readFileSync(nestedPath, 'utf8')).toBe('附录正文');
    await closeEditor(app, nestedEditor);

    await expect(folderRow).toHaveAttribute('aria-expanded', 'true');
    await expect(sidebar.getByRole('treeitem', { name: '附录.md', exact: true })).toBeVisible();

    // Rename a folder and a file; contents and nesting stay on disk.
    await openRowMenu(main, sidebar, '章节', '重命名');
    const renameFolderDialog = main.getByRole('dialog', { name: '重命名' });
    const renameFolderInput = renameFolderDialog.getByRole('textbox', {
      name: '文件夹名称',
      exact: true,
    });
    await expect(renameFolderInput).toHaveValue('章节');
    await renameFolderInput.fill('附录章节');
    await renameFolderDialog.getByRole('button', { name: '保存', exact: true }).click();
    const renamedFolderRow = sidebar.getByRole('treeitem', { name: '附录章节', exact: true });
    await expect(renamedFolderRow).toBeVisible();
    const renamedFolderPath = path.join(kbDir, '附录章节');
    await expect.poll(() => existsSync(path.join(renamedFolderPath, '附录.md'))).toBe(true);

    await openRowMenu(main, sidebar, '附录.md', '重命名');
    const renameFileDialog = main.getByRole('dialog', { name: '重命名' });
    const renameFileInput = renameFileDialog.getByRole('textbox', {
      name: '文件名',
      exact: true,
    });
    await expect(renameFileInput).toHaveValue('附录.md');
    await renameFileInput.fill('附录二');
    await renameFileDialog.getByRole('button', { name: '保存', exact: true }).click();
    const renamedFileRow = sidebar.getByRole('treeitem', { name: '附录二.md', exact: true });
    await expect(renamedFileRow).toBeVisible();
    const renamedFilePath = path.join(renamedFolderPath, '附录二.md');
    await expect.poll(() => existsSync(renamedFilePath)).toBe(true);
    expect(readFileSync(renamedFilePath, 'utf8')).toBe('附录正文');

    // Clicking a file opens it in a new editor window with the saved content.
    const reopenedPromise = app.waitForEvent('window', { timeout: 15_000 });
    await sidebar.getByRole('button', { name: '附录二.md', exact: true }).click();
    const reopened = await reopenedPromise;
    watchPage(reopened, 'knowledge-editor');
    await reopened.waitForLoadState('domcontentloaded');
    const reopenedToolbar = reopened.getByTestId('knowledge-editor-toolbar');
    await expect(reopenedToolbar.getByText('附录二.md', { exact: true })).toBeVisible();
    await expect(reopenedToolbar.getByText('项目资料 / 附录章节', { exact: true })).toBeVisible();
    await expect(reopened.locator('textarea')).toHaveValue('附录正文');
    await closeEditor(app, reopened);

    // Delete a file and then a folder with confirmation.
    await openRowMenu(main, sidebar, '附录二.md', '删除');
    const deleteFileDialog = main.getByRole('dialog', { name: '删除 Markdown' });
    await expect(deleteFileDialog).toContainText('删除「附录二.md」？');
    await deleteFileDialog.getByRole('button', { name: '删除', exact: true }).click();
    await expect(renamedFileRow).toHaveCount(0);
    expect(existsSync(renamedFilePath)).toBe(false);

    await openRowMenu(main, sidebar, '附录章节', '删除文件夹');
    const deleteFolderDialog = main.getByRole('dialog', { name: '删除文件夹' });
    await expect(deleteFolderDialog).toContainText('删除文件夹「附录章节」及其中全部内容？');
    await deleteFolderDialog.getByRole('button', { name: '删除', exact: true }).click();
    await expect(renamedFolderRow).toHaveCount(0);
    expect(existsSync(renamedFolderPath)).toBe(false);
    await expect(introRow).toBeVisible();

    // The graph's knowledge node sees the refreshed library and its Markdown count.
    await main.getByRole('button', { name: '添加节点', exact: true }).click();
    const addMenu = main.getByRole('menu', { name: '添加节点' });
    await addMenu.getByText('知识', { exact: true }).click();
    await main.getByText('知识库节点', { exact: true }).click();
    const knowledgeNode = main.locator('.react-flow__node-knowledge');
    await expect(knowledgeNode).toContainText('1 篇 Markdown');
    await expect(knowledgeNode).toContainText('项目资料');

    // Deleting the knowledge base removes its whole folder and updates the sidebar and graph.
    await openRowMenu(main, sidebar, '项目资料', '删除知识库');
    const deleteKbDialog = main.getByRole('dialog', { name: '删除知识库' });
    await expect(deleteKbDialog).toContainText('删除知识库「项目资料」及其全部内容？');
    await deleteKbDialog.getByRole('button', { name: '删除', exact: true }).click();
    await expect(sidebar.getByText('暂无知识库', { exact: true })).toBeVisible();
    await expect(kbRow).toHaveCount(0);
    await expect.poll(() => existsSync(kbDir)).toBe(false);
    expect(await main.evaluate(() => window.fugue.knowledge.list())).toEqual([]);
    await expect(knowledgeNode).toContainText('没有可用知识库');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  } finally {
    await app.close().catch(() => undefined);
    rmSync(tempRoot, { recursive: true, force: true });
  }
});
