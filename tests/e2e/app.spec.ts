import { expect, test } from '@playwright/test';
import {
  _electron as electron,
  type ElectronApplication,
  type Locator,
  type Page,
} from 'playwright';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

interface CapturedRequest {
  authorization?: string;
  body: {
    model?: string;
    stream?: boolean;
    reasoning_effort?: string;
    messages?: Array<{ role?: string; content?: string }>;
  } | null;
}

interface MockApi {
  baseUrl: string;
  requests: CapturedRequest[];
  close: () => Promise<void>;
}

interface PersistedModel {
  id: string;
  contextWindow: number;
  reasoningEnabled: boolean;
  reasoningLevels: Array<{ label: string; value: string }>;
}

interface PersistedSettings {
  baseUrl: string;
  defaultModelId: string | null;
  models: PersistedModel[];
}

interface PersistedFlow {
  nodes: Array<{ id: string; type: string; data: Record<string, unknown> }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    targetHandle?: string | null;
    bendPoint?: { x: number; y: number };
  }>;
}

interface PersistedMessage {
  role: string;
  content: string;
}

async function startMockApi(): Promise<MockApi> {
  const requests: CapturedRequest[] = [];
  const server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      if (request.url === '/v1/models') {
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(
          JSON.stringify({
            data: [{ id: 'mock-e2e-model', context_window: 400000, max_output_tokens: 4096 }],
          }),
        );
        return;
      }
      if (request.url === '/v1/chat/completions') {
        let parsed: unknown = null;
        try {
          parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          // keep parsed as null for malformed request bodies
        }
        const body =
          typeof parsed === 'object' && parsed !== null
            ? (parsed as NonNullable<CapturedRequest['body']>)
            : null;
        requests.push({
          ...(request.headers.authorization
            ? { authorization: request.headers.authorization }
            : {}),
          body,
        });
        const messages = body?.messages ?? [];
        const system = messages.find((message) => message.role === 'system')?.content ?? '';
        const reply = [
          'MOCK_E2E_REPLY',
          `model=${body?.model ?? ''}`,
          `reasoning=${body?.reasoning_effort ?? 'none'}`,
          `msgCount=${messages.length}`,
          `kb=${system.includes('E2E_KB_SENTINEL') ? 'yes' : 'no'}`,
          `system=${system.includes('E2E_INLINE_PROMPT') ? 'yes' : 'no'}`,
        ].join(' | ');
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(
          JSON.stringify({ choices: [{ message: { role: 'assistant', content: reply } }] }),
        );
        return;
      }
      response.writeHead(404, { 'content-type': 'application/json' });
      response.end('{}');
    });
  });
  // The long E2E pauses longer than Node's 5s keep-alive default between model calls.
  server.keepAliveTimeout = 120_000;
  server.headersTimeout = 125_000;
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('mock server did not bind a port');
  return {
    baseUrl: `http://127.0.0.1:${address.port}/v1`,
    requests,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

async function readJsonFile<T>(filePath: string): Promise<T | null> {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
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

test('settings, node settings, knowledge connection and chat run end-to-end', async () => {
  const project = process.cwd();
  const tempRoot = path.join(
    project,
    '.tmp-e2e',
    `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  const userData = path.join(tempRoot, 'userdata');
  const knowledgeRoot = path.join(tempRoot, 'knowledge');
  const kbDir = path.join(knowledgeRoot, 'e2e-kb');
  mkdirSync(kbDir, { recursive: true });
  writeFileSync(
    path.join(kbDir, 'kb.json'),
    JSON.stringify({ name: 'E2E 测试知识库', description: '仅用于自动化测试的小知识库' }),
  );
  writeFileSync(
    path.join(kbDir, 'rule.md'),
    '# E2E 规则\n\nE2E_KB_SENTINEL：测试知识库内容，回答时请包含该标记。\n',
  );
  // Seed a populated sample graph for the feature test; a fresh profile now starts empty.
  mkdirSync(path.join(userData, 'flow'), { recursive: true });
  writeFileSync(
    path.join(userData, 'flow', 'current.json'),
    JSON.stringify({
      version: 1,
      nodes: [
        {
          id: 'input-1',
          type: 'input',
          position: { x: 40, y: 170 },
          data: { label: '用户输入' },
        },
        {
          id: 'llm-1',
          type: 'llm',
          position: { x: 330, y: 120 },
          data: { useGlobal: true, systemPrompt: '' },
        },
        {
          id: 'output-1',
          type: 'output',
          position: { x: 660, y: 180 },
          data: { label: '对话输出' },
        },
        {
          id: 'knowledge-1',
          type: 'knowledge',
          position: { x: 330, y: 390 },
          data: { kbId: 'e2e-kb' },
        },
      ],
      edges: [
        {
          id: 'edge-input-llm',
          source: 'input-1',
          target: 'llm-1',
          sourceHandle: 'prompt',
          targetHandle: 'prompt',
        },
        {
          id: 'edge-llm-output',
          source: 'llm-1',
          target: 'output-1',
          sourceHandle: 'prompt',
          targetHandle: 'prompt',
        },
      ],
    }),
  );

  const api = await startMockApi();
  const requireFromProject = createRequire(path.join(project, 'package.json'));
  const electronPath = requireFromProject('electron') as string;
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    FUGUE_USER_DATA_DIR: userData,
    FUGUE_KNOWLEDGE_DIR: knowledgeRoot,
  };
  delete env.ELECTRON_RUN_AS_NODE;

  // The test runner adds --no-sandbox for restricted hosts such as CI containers.
  // The application's own BrowserWindow preferences (sandbox, contextIsolation) are unchanged.
  const app = await electron.launch({
    executablePath: electronPath,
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
  let succeeded = false;

  try {
    const main = await app.firstWindow({ timeout: 30_000 });
    watchPage(main, 'main');
    await main.waitForLoadState('domcontentloaded');
    await expect(main.getByText('对话', { exact: true })).toBeVisible();
    await expect(main.locator('.react-flow__node')).toHaveCount(4);
    await expect(main.locator('.react-flow__edge')).toHaveCount(2);
    await expect(main.locator('.react-flow__node-knowledge')).toContainText('E2E 测试知识库');
    await expect(main.locator('header')).toHaveCount(0);
    await expect(main.getByRole('button', { name: '打开设置' })).toHaveCount(0);
    await expect(main.getByText('输入节点接收这里的消息，输出节点把结果写回这里')).toHaveCount(0);
    await expect(main.getByText('接收左侧对话框的用户消息')).toHaveCount(0);
    await expect(main.getByRole('button', { name: '导入 JSON' })).toHaveCount(0);
    await expect(main.getByRole('button', { name: '导出 JSON' })).toHaveCount(0);
    const appMenu = await app.evaluate(({ Menu }) =>
      (Menu.getApplicationMenu()?.items ?? []).map((item) => ({
        label: item.label,
        submenu: (item.submenu?.items ?? []).map((child) => ({
          id: child.id,
          label: child.label,
        })),
      })),
    );
    const fileMenu = appMenu.find((item) => item.label === '文件');
    expect(fileMenu?.submenu.map((item) => item.label)).toEqual(
      expect.arrayContaining(['导入流程 JSON…', '导出流程 JSON…', '设置…']),
    );
    expect(fileMenu?.submenu.map((item) => item.id)).toEqual(
      expect.arrayContaining(['flow-import', 'flow-export', 'app-settings']),
    );

    // Global settings: a non-modal Electron child window.
    const settingsPromise = app.waitForEvent('window', { timeout: 15_000 });
    await app.evaluate(({ Menu }) => {
      const settingsItem = Menu.getApplicationMenu()?.getMenuItemById('app-settings');
      if (!settingsItem?.click) throw new Error('设置菜单项不存在');
      settingsItem.click();
    });
    const settings = await settingsPromise;
    watchPage(settings, 'settings');
    await settings.waitForLoadState('domcontentloaded');
    await expect(settings.getByRole('heading', { name: 'Fugue 设置' })).toBeVisible();
    await expect
      .poll(async () => (await windowStates(app)).some((window) => window.title === 'Fugue 设置'))
      .toBe(true);
    const settingsWindow = (await windowStates(app)).find(
      (window) => window.title === 'Fugue 设置',
    );
    expect(settingsWindow).toMatchObject({ isModal: false, hasParent: true, visible: true });

    await settings.getByLabel('API 地址').fill(api.baseUrl);
    await settings.getByLabel('API Key').fill('sk-e2e-test-key');
    await settings.getByRole('button', { name: '从地址获取模型' }).click();
    await expect(settings.getByText(/已从 .* 获取 1 个模型/)).toBeVisible();
    await expect(settings.getByRole('heading', { name: '默认连接' })).toBeVisible();
    await expect(settings.getByRole('heading', { name: '模型与推理' })).toBeVisible();
    await expect(settings.getByRole('navigation', { name: '设置分类' })).toHaveCount(0);
    await expect(settings.getByLabel('API 地址')).toHaveValue(api.baseUrl);
    await expect(settings.getByRole('combobox', { name: '默认模型' })).toContainText(
      'mock-e2e-model',
    );
    await settings.getByRole('switch', { name: /启用推理等级/ }).click();
    await expect(settings.getByLabel('档位 1', { exact: true })).toHaveValue('low');
    await expect(settings.getByLabel('档位 4', { exact: true })).toHaveValue('max');
    await expect(settings.getByLabel('API 参数值 4', { exact: true })).toHaveValue('max');

    const settingsClosed = settings.waitForEvent('close', { timeout: 10_000 });
    await settings.getByRole('button', { name: '保存', exact: true }).click();
    await settingsClosed;
    await expect(main.locator('.react-flow__node-llm')).toContainText('mock-e2e-model');
    await expect(main.locator('.react-flow__node-llm')).toContainText('推理默认');

    // LLM node settings: a modal Electron child window.
    const llmNode = main.locator('.react-flow__node-llm');
    const nodeSettingsPromise = app.waitForEvent('window', { timeout: 15_000 });
    await llmNode.getByRole('button', { name: '设置', exact: true }).click();
    const nodeSettings = await nodeSettingsPromise;
    await expect(main.getByText('完整设置', { exact: true })).toHaveCount(0);
    watchPage(nodeSettings, 'node-settings');
    await nodeSettings.waitForLoadState('domcontentloaded');
    await expect(nodeSettings.getByRole('heading', { name: 'LLM 节点设置' })).toBeVisible();
    await expect
      .poll(async () => (await windowStates(app)).some((window) => window.title === 'LLM 节点设置'))
      .toBe(true);
    const nodeSettingsWindow = (await windowStates(app)).find(
      (window) => window.title === 'LLM 节点设置',
    );
    expect(nodeSettingsWindow).toMatchObject({ isModal: true, hasParent: true, visible: true });

    const reasoningBox = nodeSettings.getByRole('combobox', { name: '推理等级' });
    await reasoningBox.click();
    await expect(nodeSettings.getByRole('option', { name: /high/ })).toBeVisible();
    await expect(nodeSettings.getByRole('option')).toHaveCount(4);
    await nodeSettings.getByRole('option', { name: /high/ }).click();
    await expect(reasoningBox).toContainText('high');
    await nodeSettings.getByLabel('系统提示词（可选）').fill('E2E_SYSTEM_PROMPT 请简短回答。');

    const nodeSettingsClosed = nodeSettings.waitForEvent('close', { timeout: 10_000 });
    await nodeSettings.getByRole('button', { name: '保存', exact: true }).click();
    await nodeSettingsClosed;
    await expect(main.locator('.react-flow__node-llm')).toContainText('推理 high');

    // The system prompt disclosure is collapsed by default and expands the textarea.
    const inlinePrompt = main.locator('.react-flow__node-llm textarea');
    const promptDisclosure = main
      .locator('.react-flow__node-llm')
      .getByRole('button', { name: /系统提示词/ });
    await expect(inlinePrompt).toBeHidden();
    await promptDisclosure.click();
    await expect(inlinePrompt).toBeVisible();
    await expect(inlinePrompt).toHaveValue('E2E_SYSTEM_PROMPT 请简短回答。');
    await inlinePrompt.click();
    await main.keyboard.press('Home');
    await main.keyboard.type('X');
    await expect(inlinePrompt).toHaveValue('XE2E_SYSTEM_PROMPT 请简短回答。');
    expect(await inlinePrompt.evaluate((el) => (el as HTMLTextAreaElement).selectionStart)).toBe(1);
    await inlinePrompt.fill('E2E_INLINE_PROMPT');
    await expect(inlinePrompt).toHaveValue('E2E_INLINE_PROMPT');

    // Connect the knowledge node's output handle to the LLM knowledge input.
    const sourceHandle = main.locator('.react-flow__node-knowledge .react-flow__handle');
    const targetHandle = main.locator('.react-flow__node-llm [data-handleid="knowledge"]');
    const sourceBox = await sourceHandle.boundingBox();
    const targetBox = await targetHandle.boundingBox();
    if (!sourceBox || !targetBox) throw new Error('knowledge handles are not visible');
    await main.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
    await main.mouse.down();
    await main.mouse.move(
      sourceBox.x + sourceBox.width / 2 + 15,
      sourceBox.y + sourceBox.height / 2,
      { steps: 4 },
    );
    await main.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, {
      steps: 20,
    });
    await main.mouse.up();
    await expect(main.locator('.react-flow__edge')).toHaveCount(3);
    const connectedEdgeColors = await main.evaluate(() =>
      [...document.querySelectorAll('.react-flow__edge-path')].map(
        (path) => getComputedStyle(path).stroke,
      ),
    );
    expect(connectedEdgeColors).toHaveLength(3);
    expect(new Set(connectedEdgeColors).size).toBe(1);
    expect(connectedEdgeColors[0]).toBe('rgb(241, 241, 241)');

    const flowPath = path.join(userData, 'flow', 'current.json');
    await expect
      .poll(async () => {
        const flow = await readJsonFile<PersistedFlow>(flowPath);
        return (
          flow?.edges.filter(
            (edge) =>
              edge.source === 'knowledge-1' &&
              edge.target === 'llm-1' &&
              edge.targetHandle === 'knowledge',
          ).length ?? 0
        );
      })
      .toBe(1);

    // Chat input: the two-line composer grows with its draft and the up-arrow send button lives inside it.
    const chatComposer = main.getByTestId('chat-composer');
    const chatInput = chatComposer.getByRole('textbox', { name: '输入消息' });
    const sendButton = chatComposer.getByRole('button', { name: 'Send', exact: true });
    await expect(chatComposer).toBeVisible();
    await expect(chatInput).toBeVisible();
    const chatFade = main.getByTestId('chat-fade');
    await expect(chatFade).toBeVisible();
    const chatFadeStyle = await chatFade.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        backgroundImage: style.backgroundImage,
        pointerEvents: style.pointerEvents,
        height: element.getBoundingClientRect().height,
      };
    });
    expect(chatFadeStyle.backgroundImage).toContain('linear-gradient');
    expect(chatFadeStyle.pointerEvents).toBe('none');
    expect(chatFadeStyle.height).toBeGreaterThan(20);
    expect(chatFadeStyle.height).toBeLessThan(40);
    const chatMessagesPaddingBottom = await main
      .getByTestId('chat-messages')
      .evaluate((element) => parseFloat(getComputedStyle(element).paddingBottom));
    expect(chatMessagesPaddingBottom).toBeGreaterThanOrEqual(chatFadeStyle.height);
    const composerShellBorder = await chatComposer.evaluate((element) => {
      const parent = element.parentElement;
      return parent ? getComputedStyle(parent).borderTopWidth : null;
    });
    expect(composerShellBorder).toBe('0px');
    await expect(sendButton.locator('svg')).toBeVisible();
    expect((await sendButton.textContent())?.trim()).toBe('');
    await expect(sendButton).toBeDisabled();
    const composerBox = await chatComposer.boundingBox();
    const initialInputBox = await chatInput.boundingBox();
    const sendButtonBox = await sendButton.boundingBox();
    if (!composerBox || !initialInputBox || !sendButtonBox) {
      throw new Error('chat composer geometry is missing');
    }
    expect(initialInputBox.height).toBeGreaterThanOrEqual(43);
    expect(sendButtonBox.x).toBeGreaterThanOrEqual(composerBox.x);
    expect(sendButtonBox.x + sendButtonBox.width).toBeLessThanOrEqual(
      composerBox.x + composerBox.width + 1,
    );
    expect(sendButtonBox.y + sendButtonBox.height).toBeLessThanOrEqual(
      composerBox.y + composerBox.height + 1,
    );
    await chatInput.fill('第一行\n第二行\n第三行\n第四行\n第五行');
    await expect(sendButton).toBeEnabled();
    await expect
      .poll(async () => (await chatInput.boundingBox())?.height ?? 0)
      .toBeGreaterThan(initialInputBox.height + 30);
    const expandedInputHeight = (await chatInput.boundingBox())?.height ?? 0;
    await chatInput.fill('');
    await expect
      .poll(async () => (await chatInput.boundingBox())?.height ?? Infinity)
      .toBeLessThan(expandedInputHeight);
    await expect(sendButton).toBeDisabled();

    // Send a chat message: input → LLM (with system prompt, KB, reasoning level) → output.
    await chatInput.fill('你好，E2E 测试');
    await sendButton.click();
    await expect(main.getByText(/MOCK_E2E_REPLY/)).toBeVisible({ timeout: 20_000 });
    await expect(main.getByText('你好，E2E 测试', { exact: true })).toBeVisible();

    expect(api.requests).toHaveLength(1);
    const request = api.requests[0];
    expect(request?.authorization).toBe('Bearer sk-e2e-test-key');
    expect(request?.body?.model).toBe('mock-e2e-model');
    expect(request?.body?.stream).toBe(false);
    expect(request?.body?.reasoning_effort).toBe('high');
    expect(request?.body?.messages?.map((message) => message.role)).toEqual(['system', 'user']);
    const systemMessage = request?.body?.messages?.[0]?.content ?? '';
    expect(systemMessage).toContain('E2E_INLINE_PROMPT');
    expect(systemMessage).not.toContain('E2E_SYSTEM_PROMPT');
    expect(systemMessage).toContain('E2E_KB_SENTINEL');
    expect(request?.body?.messages?.at(-1)?.content).toBe('你好，E2E 测试');

    const settingsFile = await readJsonFile<PersistedSettings>(
      path.join(userData, 'settings', 'llm.json'),
    );
    expect(settingsFile?.defaultModelId).toBe('mock-e2e-model');
    expect(settingsFile?.models[0]?.contextWindow).toBe(400_000);
    expect(settingsFile?.models[0]?.reasoningEnabled).toBe(true);
    expect(settingsFile?.models[0]?.reasoningLevels.map((level) => level.label)).toEqual([
      'low',
      'medium',
      'high',
      'max',
    ]);
    const secretText = readFileSync(path.join(userData, 'secrets.json'), 'utf8');
    expect(secretText).toContain('enc1:');
    expect(secretText).not.toContain('sk-e2e-test-key');

    const savedFlow = await readJsonFile<PersistedFlow>(flowPath);
    const savedLlm = savedFlow?.nodes.find((node) => node.type === 'llm');
    expect(savedLlm?.data['reasoningLevel']).toBe('high');
    expect(savedLlm?.data['systemPrompt']).toBe('E2E_INLINE_PROMPT');
    expect(savedFlow?.edges).toHaveLength(3);

    const chatPath = path.join(userData, 'chat', 'current.json');
    await expect
      .poll(async () => (await readJsonFile<PersistedMessage[]>(chatPath))?.length ?? 0)
      .toBe(2);
    const savedChat = await readJsonFile<PersistedMessage[]>(chatPath);
    expect(savedChat?.map((message) => message.role)).toEqual(['user', 'assistant']);
    expect(savedChat?.[1]?.content).toContain('MOCK_E2E_REPLY');

    // Edges are clean until hovered; the disconnect action appears above the hovered edge.
    const disconnectButtons = main.getByRole('button', { name: '断开连接' });
    await expect(disconnectButtons).toHaveCount(0);
    const edgeMidpoint = await main.evaluate(() => {
      const path = document.querySelector('.react-flow__edge-path');
      if (!(path instanceof SVGPathElement)) return null;
      const matrix = path.getScreenCTM();
      if (!matrix) return null;
      const point = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(matrix);
      return { x: point.x, y: point.y };
    });
    if (!edgeMidpoint) throw new Error('edge path is not visible');
    await main.mouse.move(edgeMidpoint.x, edgeMidpoint.y);
    await expect(disconnectButtons).toHaveCount(1);
    await expect(disconnectButtons).toBeVisible();
    const disconnectBox = await disconnectButtons.boundingBox();
    if (!disconnectBox) throw new Error('disconnect action is not visible');
    await main.mouse.move(
      disconnectBox.x + disconnectBox.width / 2,
      disconnectBox.y + disconnectBox.height / 2,
    );
    await disconnectButtons.click();
    await expect(main.locator('.react-flow__edge')).toHaveCount(2);
    await expect(disconnectButtons).toHaveCount(0);

    // Undo/redo buttons restore and re-apply the edge removal.
    const undoButton = main.getByRole('button', { name: '撤销' });
    const redoButton = main.getByRole('button', { name: '重做' });
    await undoButton.click();
    await expect(main.locator('.react-flow__edge')).toHaveCount(3);
    await redoButton.click();
    await expect(main.locator('.react-flow__edge')).toHaveCount(2);

    // Adding nodes: categories at the first level, node types in their submenus.
    await main.getByRole('button', { name: '添加节点' }).click();
    await expect(main.getByText('交互', { exact: true })).toBeVisible();
    await expect(main.getByText('模型', { exact: true })).toBeVisible();
    await expect(main.getByText('知识', { exact: true })).toBeVisible();
    await expect(main.getByText('输入节点', { exact: true })).toBeHidden();
    await expect(main.getByText('LLM 节点', { exact: true })).toBeHidden();
    await main.getByText('交互', { exact: true }).click();
    await expect(main.getByText('输入节点', { exact: true })).toBeVisible();
    await expect(main.getByText('输出节点', { exact: true })).toBeVisible();
    await main.getByText('模型', { exact: true }).click();
    await expect(main.getByText('LLM 节点', { exact: true })).toBeVisible();
    await main.getByText('LLM 节点', { exact: true }).click();
    await expect(main.locator('.react-flow__node')).toHaveCount(5);

    // History: add can be undone and redone via buttons and keyboard shortcuts.
    await undoButton.click();
    await expect(main.locator('.react-flow__node')).toHaveCount(4);
    await main.keyboard.press('Control+Shift+z');
    await expect(main.locator('.react-flow__node')).toHaveCount(5);
    await main.keyboard.press('Control+z');
    await expect(main.locator('.react-flow__node')).toHaveCount(4);
    await main.keyboard.press('Control+y');
    await expect(main.locator('.react-flow__node')).toHaveCount(5);

    // History: moving a node is undoable.
    const knowledgeNode = main.locator('.react-flow__node-knowledge');
    const originalTransform = await knowledgeNode.evaluate(
      (el) => (el as HTMLElement).style.transform,
    );
    const knowledgeBox = await knowledgeNode.boundingBox();
    if (!knowledgeBox) throw new Error('knowledge node is not visible');
    await main.mouse.move(knowledgeBox.x + 30, knowledgeBox.y + 18);
    await main.mouse.down();
    await main.mouse.move(knowledgeBox.x + 110, knowledgeBox.y + 70, { steps: 8 });
    await main.mouse.up();
    await main.waitForTimeout(80);
    await expect
      .poll(async () => knowledgeNode.evaluate((el) => (el as HTMLElement).style.transform))
      .not.toBe(originalTransform);
    await undoButton.click();
    await expect
      .poll(async () => knowledgeNode.evaluate((el) => (el as HTMLElement).style.transform))
      .toBe(originalTransform);

    // History: deleting a connected node also removes its edge, and undo restores both.
    await knowledgeNode.click({ position: { x: 30, y: 18 } });
    await expect(knowledgeNode).toHaveClass(/selected/);
    await main.keyboard.press('Delete');
    await expect(main.locator('.react-flow__node')).toHaveCount(4);
    await expect(main.locator('.react-flow__edge')).toHaveCount(1);
    await undoButton.click();
    await expect(main.locator('.react-flow__node')).toHaveCount(5);
    await expect(main.locator('.react-flow__edge')).toHaveCount(2);

    // Selection is visible as an accent border and ring on the node card.
    const firstLlm = main.locator('.react-flow__node-llm').first();
    const readNodeCardStyle = async (): Promise<{
      borderColor: string;
      boxShadow: string;
    }> => {
      return firstLlm.evaluate((node) => {
        const card = node.firstElementChild;
        if (!(card instanceof HTMLElement)) {
          return { borderColor: '', boxShadow: '' };
        }
        const style = getComputedStyle(card);
        return { borderColor: style.borderColor, boxShadow: style.boxShadow };
      });
    };
    const cardStyleBefore = await readNodeCardStyle();
    await firstLlm.click({ position: { x: 40, y: 18 } });
    await expect(firstLlm).toHaveClass(/selected/);
    const cardStyleAfter = await readNodeCardStyle();
    expect(cardStyleAfter.borderColor).not.toBe(cardStyleBefore.borderColor);
    expect(cardStyleAfter.boxShadow).not.toBe(cardStyleBefore.boxShadow);

    // Input / output data types use distinct colors for handles and labels.
    const llmTypeColors = await main.evaluate(() => {
      const handles = [...document.querySelectorAll('.react-flow__node-llm .react-flow__handle')];
      const handleColor = (el: Element): string => getComputedStyle(el).backgroundColor;
      const findHandle = (id: string, side: string): Element | undefined =>
        handles.find(
          (el) =>
            el.getAttribute('data-handleid') === id &&
            el.classList.contains(`react-flow__handle-${side}`),
        );
      const promptIn = findHandle('prompt', 'left');
      const knowledgeIn = findHandle('knowledge', 'left');
      const promptOut = findHandle('prompt', 'right');
      if (!promptIn || !knowledgeIn || !promptOut) return null;
      const labels = [...document.querySelectorAll('.react-flow__node-llm span')];
      const labelColor = (text: string): string => {
        const label = labels.find((el) => el.textContent?.trim() === text);
        return label ? getComputedStyle(label).color : '';
      };
      return {
        promptHandle: handleColor(promptIn),
        knowledgeHandle: handleColor(knowledgeIn),
        promptOutHandle: handleColor(promptOut),
        promptLabel: labelColor('Prompt'),
        knowledgeLabel: labelColor('知识库'),
        outputLabel: labelColor('输出'),
      };
    });
    expect(llmTypeColors).not.toBeNull();
    expect(llmTypeColors?.knowledgeHandle).not.toBe(llmTypeColors?.promptHandle);
    expect(llmTypeColors?.promptOutHandle).toBe(llmTypeColors?.promptHandle);
    expect(llmTypeColors?.knowledgeLabel).not.toBe(llmTypeColors?.promptLabel);
    expect(llmTypeColors?.outputLabel).toBe(llmTypeColors?.promptLabel);

    // Prompt editor modal: current value, toggleable Markdown preview, save back to the node.
    const inlinePromptAtEnd = firstLlm.locator('textarea');
    if ((await inlinePromptAtEnd.count()) === 0) {
      await firstLlm.getByRole('button', { name: /系统提示词/ }).click();
    }
    await expect(inlinePromptAtEnd).toHaveValue('E2E_INLINE_PROMPT');
    expect(await inlinePromptAtEnd.evaluate((el) => getComputedStyle(el).resize)).toBe('none');
    const promptEditorPromise = app.waitForEvent('window', { timeout: 15_000 });
    await firstLlm.getByRole('button', { name: 'Edit', exact: true }).click();
    const promptEditor = await promptEditorPromise;
    watchPage(promptEditor, 'prompt-editor');
    await promptEditor.waitForLoadState('domcontentloaded');
    await expect(promptEditor.locator('textarea')).toBeVisible();
    expect(await promptEditor.title()).toBe('系统提示词');
    await expect(promptEditor.getByRole('heading')).toHaveCount(0);
    await expect
      .poll(async () => (await windowStates(app)).some((window) => window.title === '系统提示词'))
      .toBe(true);
    const promptEditorWindow = (await windowStates(app)).find(
      (window) => window.title === '系统提示词',
    );
    expect(promptEditorWindow).toMatchObject({ isModal: true, hasParent: true, visible: true });
    const promptEditorArea = promptEditor.locator('textarea');
    await expect(promptEditorArea).toHaveValue('E2E_INLINE_PROMPT');
    const editorGeometry = await promptEditorArea.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const control = el.closest('.astryx-text-area');
      return {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        controlBorder: control ? getComputedStyle(control).borderTopWidth : '',
        controlRadius: control ? getComputedStyle(control).borderTopLeftRadius : '',
        textareaResize: getComputedStyle(el).resize,
      };
    });
    expect(editorGeometry.left).toBe(0);
    expect(editorGeometry.top).toBe(0);
    expect(editorGeometry.right).toBeGreaterThan(editorGeometry.innerWidth - 1);
    expect(editorGeometry.bottom).toBeGreaterThan(editorGeometry.innerHeight - 60);
    expect(editorGeometry.controlBorder).toBe('0px');
    expect(editorGeometry.controlRadius).toBe('0px');
    expect(editorGeometry.textareaResize).toBe('none');
    await expect(promptEditor.getByRole('heading', { name: '标题' })).toHaveCount(0);
    const editorPrompt = '# 标题\n\n这是一段 **Markdown** 文本。\n\n- 条目一\n- 条目二';
    await promptEditorArea.fill(editorPrompt);
    await promptEditor.getByRole('button', { name: 'Markdown 预览' }).click();
    await expect(promptEditor.getByRole('heading', { name: '标题' })).toBeVisible();
    await expect(promptEditor.getByText('这是一段 Markdown 文本。')).toBeVisible();
    await promptEditor.getByRole('button', { name: '收起预览' }).click();
    await expect(promptEditor.getByRole('heading', { name: '标题' })).toHaveCount(0);
    await promptEditor.getByRole('button', { name: 'Markdown 预览' }).click();
    await expect(promptEditor.getByRole('heading', { name: '标题' })).toBeVisible();
    const promptEditorClosed = promptEditor.waitForEvent('close', { timeout: 10_000 });
    await promptEditor.getByRole('button', { name: '保存', exact: true }).click();
    await promptEditorClosed;
    await expect(inlinePromptAtEnd).toHaveValue(editorPrompt);
    await expect
      .poll(
        async () =>
          (await readJsonFile<PersistedFlow>(flowPath))?.nodes.find((node) => node.type === 'llm')
            ?.data['systemPrompt'],
      )
      .toBe(editorPrompt);
    await undoButton.click();
    await expect(inlinePromptAtEnd).toHaveValue('E2E_INLINE_PROMPT');
    await redoButton.click();
    await expect(inlinePromptAtEnd).toHaveValue(editorPrompt);

    // Remove the extra unconnected LLM so the memory-enabled graph can run.
    const extraLlm = main.locator('.react-flow__node-llm').nth(1);
    await expect(extraLlm).toHaveCount(1);
    await extraLlm.click({ position: { x: 40, y: 18 } });
    await main.keyboard.press('Delete');
    await expect(main.locator('.react-flow__node')).toHaveCount(4);

    // Memory node: added from its own menu category, with green memory ports.
    await main.getByRole('button', { name: '添加节点' }).click();
    const addMenu = main.getByRole('menu', { name: '添加节点' });
    await expect(addMenu.getByText('记忆', { exact: true })).toBeVisible();
    await addMenu.getByText('记忆', { exact: true }).click();
    await main.getByText('记忆节点', { exact: true }).click();
    const memoryNode = main.locator('.react-flow__node-memory');
    await expect(memoryNode).toHaveCount(1);
    await expect(memoryNode).toContainText('0 条记忆');
    await expect(memoryNode.getByRole('button', { name: '记忆管理' })).toBeVisible();
    const memoryHandleColors = await main.evaluate(() => {
      const llm = document.querySelector('.react-flow__node-llm');
      const memory = document.querySelector('.react-flow__node-memory');
      if (!llm || !memory) return null;
      const color = (root: Element, side: string, handleId: string): string => {
        const handle = root.querySelector(
          `.react-flow__handle-${side}[data-handleid="${handleId}"]`,
        );
        return handle ? getComputedStyle(handle).backgroundColor : '';
      };
      return {
        llmOut: color(llm, 'right', 'memory'),
        llmIn: color(llm, 'left', 'memory'),
        memoryIn: color(memory, 'left', 'memory'),
        memoryOut: color(memory, 'right', 'memory'),
        prompt: color(llm, 'right', 'prompt'),
        knowledge: color(llm, 'left', 'knowledge'),
      };
    });
    expect(memoryHandleColors?.llmOut).toBe(memoryHandleColors?.llmIn);
    expect(memoryHandleColors?.llmOut).toBe(memoryHandleColors?.memoryIn);
    expect(memoryHandleColors?.llmOut).toBe(memoryHandleColors?.memoryOut);
    expect(memoryHandleColors?.llmOut).not.toBe(memoryHandleColors?.prompt);
    expect(memoryHandleColors?.llmOut).not.toBe(memoryHandleColors?.knowledge);

    const dragHandle = async (from: Locator, to: Locator): Promise<void> => {
      const fromBox = await from.boundingBox();
      const toBox = await to.boundingBox();
      if (!fromBox || !toBox) throw new Error('memory handles are not visible');
      await main.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2);
      await main.mouse.down();
      await main.mouse.move(fromBox.x + fromBox.width / 2 + 15, fromBox.y + fromBox.height / 2, {
        steps: 4,
      });
      await main.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, {
        steps: 20,
      });
      await main.mouse.up();
    };
    // The earlier disconnect test removed input → LLM; restore it for the memory-enabled run.
    await dragHandle(
      main.locator('.react-flow__node-input .react-flow__handle-right[data-handleid="prompt"]'),
      firstLlm.locator('.react-flow__handle-left[data-handleid="prompt"]'),
    );
    await expect(main.locator('.react-flow__edge')).toHaveCount(3);
    await dragHandle(
      firstLlm.locator('.react-flow__handle-right[data-handleid="memory"]'),
      memoryNode.locator('.react-flow__handle-left[data-handleid="memory"]'),
    );
    await expect(main.locator('.react-flow__edge')).toHaveCount(4);
    await dragHandle(
      memoryNode.locator('.react-flow__handle-right[data-handleid="memory"]'),
      firstLlm.locator('.react-flow__handle-left[data-handleid="memory"]'),
    );
    await expect(main.locator('.react-flow__edge')).toHaveCount(5);
    await expect
      .poll(async () => {
        const flow = await readJsonFile<PersistedFlow>(flowPath);
        return flow?.edges.filter((edge) => edge.targetHandle === 'memory').length ?? 0;
      })
      .toBe(2);

    // Memory manager: CRUD, search, Markdown viewer, and immediate persistence.
    const managerPromise = app.waitForEvent('window', { timeout: 15_000 });
    await memoryNode.getByRole('button', { name: '记忆管理' }).click();
    const manager = await managerPromise;
    watchPage(manager, 'memory-manager');
    await manager.waitForLoadState('domcontentloaded');
    await expect(manager.getByRole('button', { name: '新建记忆' })).toBeVisible();
    expect(await manager.title()).toBe('记忆管理');
    await expect
      .poll(async () => (await windowStates(app)).some((window) => window.title === '记忆管理'))
      .toBe(true);
    const managerWindow = (await windowStates(app)).find((window) => window.title === '记忆管理');
    expect(managerWindow).toMatchObject({ isModal: true, hasParent: true, visible: true });
    await expect(manager.getByText('暂无记忆').last()).toBeVisible();

    await manager.getByRole('button', { name: '新建记忆' }).click();
    await manager.getByRole('textbox', { name: '标题', exact: true }).fill('发布安排');
    await manager
      .getByRole('textbox', { name: '内容', exact: true })
      .fill('## 下次发布\n\n- 时间：周五上午\n- 带好 **发布清单**');
    await manager.getByRole('button', { name: '保存', exact: true }).click();
    await expect(manager.getByRole('heading', { name: '发布安排' })).toBeVisible();
    await expect(manager.getByRole('heading', { name: '下次发布' })).toBeVisible();
    await expect(manager.getByText('1 条记忆', { exact: true })).toBeVisible();

    const memorySearch = manager.getByPlaceholder('搜索记忆');
    await memorySearch.fill('不存在的关键字');
    await expect(manager.getByText('没有匹配的记忆').last()).toBeVisible();
    await expect(manager.getByRole('button', { name: /发布安排/ })).toHaveCount(0);
    await memorySearch.fill('发布');
    await expect(manager.getByRole('button', { name: /发布安排/ })).toHaveCount(1);
    await memorySearch.fill('');

    await manager.getByRole('button', { name: '编辑', exact: true }).click();
    await manager.getByRole('textbox', { name: '标题', exact: true }).fill('发布安排（已更新）');
    await manager
      .getByRole('textbox', { name: '内容', exact: true })
      .fill('## 下次发布\n\n- 时间改为周六\n- 带好发布清单');
    await manager.getByRole('button', { name: '保存', exact: true }).click();
    await expect(manager.getByRole('heading', { name: '发布安排（已更新）' })).toBeVisible();

    await manager.getByRole('button', { name: '新建记忆' }).click();
    await manager.getByRole('textbox', { name: '标题', exact: true }).fill('会议记录');
    await manager.getByRole('textbox', { name: '内容', exact: true }).fill('- 每周复盘一次');
    await manager.getByRole('button', { name: '保存', exact: true }).click();
    await expect(manager.getByRole('heading', { name: '会议记录' })).toBeVisible();
    await expect(manager.getByText('2 条记忆', { exact: true })).toBeVisible();

    await manager.getByRole('button', { name: /发布安排（已更新）/ }).click();
    await expect(manager.getByRole('heading', { name: '发布安排（已更新）' })).toBeVisible();
    await manager.getByRole('button', { name: '删除', exact: true }).click();
    await expect(manager.getByText('删除这条记忆？')).toBeVisible();
    await manager.getByRole('button', { name: '删除', exact: true }).click();
    await expect(manager.getByRole('heading', { name: '会议记录' })).toBeVisible();
    await expect(manager.getByText('1 条记忆', { exact: true })).toBeVisible();

    const managerClosed = manager.waitForEvent('close', { timeout: 10_000 });
    await manager.getByRole('button', { name: '关闭' }).click();
    await managerClosed;
    await expect(memoryNode).toContainText('1 条记忆');

    // Running the graph injects the stored memory and writes the new exchange back.
    const requestsBeforeMemoryRun = api.requests.length;
    await main.getByRole('textbox', { name: '输入消息' }).fill('继续整理会议记录');
    await main.getByRole('button', { name: 'Send', exact: true }).click();
    await expect
      .poll(() => api.requests.length, { timeout: 20_000 })
      .toBe(requestsBeforeMemoryRun + 1);
    const memoryRunRequest = api.requests.at(-1);
    const memoryRunSystem =
      memoryRunRequest?.body?.messages?.find((message) => message.role === 'system')?.content ?? '';
    expect(memoryRunSystem).toContain('会议记录');
    expect(memoryRunSystem).toContain('每周复盘一次');
    await expect(memoryNode).toContainText('2 条记忆');

    await expect
      .poll(async () =>
        (await readJsonFile<PersistedFlow>(flowPath))?.nodes.some((node) => node.type === 'memory'),
      )
      .toBe(true);
    const persistedMemoryNodeId = (await readJsonFile<PersistedFlow>(flowPath))?.nodes.find(
      (node) => node.type === 'memory',
    )?.id;
    if (!persistedMemoryNodeId) throw new Error('memory node was not persisted');
    const memoryFilePath = path.join(
      userData,
      'memory',
      `${createHash('sha256').update(persistedMemoryNodeId).digest('hex')}.json`,
    );
    const persistedMemory = await readJsonFile<{ entries: Array<{ title: string }> }>(
      memoryFilePath,
    );
    expect(persistedMemory?.entries.map((entry) => entry.title)).toEqual([
      '会议记录',
      '继续整理会议记录',
    ]);

    // Edges have a draggable layout point: dragging bends the route and persists; undo/redo covers it.
    const memoryWriteEdgeId = (await readJsonFile<PersistedFlow>(flowPath))?.edges.find(
      (edge) => edge.target === persistedMemoryNodeId,
    )?.id;
    if (!memoryWriteEdgeId) throw new Error('memory write edge was not persisted');
    const memoryWritePath = main.locator(
      `[data-testid="rf__edge-${memoryWriteEdgeId}"] path.react-flow__edge-path`,
    );
    const memoryWriteMidpoint = await memoryWritePath.evaluate((path) => {
      if (!(path instanceof SVGPathElement)) return null;
      const matrix = path.getScreenCTM();
      if (!matrix) return null;
      const point = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(matrix);
      return { x: point.x, y: point.y };
    });
    if (!memoryWriteMidpoint) throw new Error('memory write edge path is not visible');
    await main.mouse.move(memoryWriteMidpoint.x, memoryWriteMidpoint.y);
    const bendHandle = main.getByRole('button', { name: '调整连线布局点', exact: true });
    await expect(bendHandle).toHaveCount(1);
    await expect(bendHandle).toBeVisible();
    const bendHandleBox = await bendHandle.boundingBox();
    if (!bendHandleBox) throw new Error('bend handle is not visible');
    await main.mouse.move(
      bendHandleBox.x + bendHandleBox.width / 2,
      bendHandleBox.y + bendHandleBox.height / 2,
    );
    await main.waitForTimeout(100);
    await main.mouse.down();
    await main.waitForTimeout(80);
    await main.mouse.move(
      bendHandleBox.x + bendHandleBox.width / 2 + 110,
      bendHandleBox.y + bendHandleBox.height / 2 + 70,
      { steps: 16 },
    );
    await main.waitForTimeout(80);
    await main.mouse.up();
    await expect
      .poll(async () =>
        (await readJsonFile<PersistedFlow>(flowPath))?.edges.some((edge) => edge.bendPoint),
      )
      .toBe(true);
    const bentEdge = (await readJsonFile<PersistedFlow>(flowPath))?.edges.find(
      (edge) => edge.bendPoint,
    );
    const bentEdgeId = bentEdge?.id;
    const bentEdgePoint = bentEdge?.bendPoint;
    if (!bentEdgeId || !bentEdgePoint) throw new Error('bend point was not persisted');
    expect(Number.isFinite(bentEdgePoint.x)).toBe(true);
    expect(Number.isFinite(bentEdgePoint.y)).toBe(true);
    await undoButton.click();
    await expect
      .poll(
        async () =>
          (await readJsonFile<PersistedFlow>(flowPath))?.edges.find(
            (edge) => edge.id === bentEdgeId,
          )?.bendPoint,
      )
      .toBeUndefined();
    await redoButton.click();
    await expect
      .poll(
        async () =>
          (await readJsonFile<PersistedFlow>(flowPath))?.edges.find(
            (edge) => edge.id === bentEdgeId,
          )?.bendPoint,
      )
      .toEqual(bentEdgePoint);

    // Debug output node: insertable pass-through that feeds the docked console below the graph.
    await expect(main.getByRole('button', { name: '展开控制台' })).toBeVisible();
    const collapsedConsoleBox = await main.getByRole('region', { name: '控制台' }).boundingBox();
    const graphBox = await main.locator('.react-flow').boundingBox();
    if (!collapsedConsoleBox || !graphBox) throw new Error('console dock or graph is not visible');
    expect(collapsedConsoleBox.y).toBeGreaterThanOrEqual(graphBox.y + graphBox.height - 1);
    await main.getByRole('button', { name: '添加节点' }).click();
    const debugMenu = main.getByRole('menu', { name: '添加节点' });
    await debugMenu.getByText('交互', { exact: true }).click();
    await expect(main.getByText('调试输出节点', { exact: true })).toBeVisible();
    await main.getByText('调试输出节点', { exact: true }).click();
    const debugNode = main.locator('.react-flow__node-debug');
    await expect(debugNode).toHaveCount(1);
    await expect(debugNode).toContainText('调试输出');
    const debugCard = debugNode.locator('[data-port-type]');
    await expect(debugCard).toHaveAttribute('data-port-type', 'any');
    await expect(debugNode).toContainText('任意');
    await dragHandle(
      firstLlm.locator('.react-flow__handle-right[data-handleid="prompt"]'),
      debugNode.locator('.react-flow__handle-left[data-handleid="any"]'),
    );
    await expect(main.locator('.react-flow__edge')).toHaveCount(6);
    await expect(debugCard).toHaveAttribute('data-port-type', 'prompt');
    await expect(debugNode).toContainText('Prompt');
    const promptHandleColor = await firstLlm
      .locator('.react-flow__handle-left[data-handleid="prompt"]')
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    const debugHandleColors = await debugNode
      .locator('.react-flow__handle')
      .evaluateAll((elements) =>
        elements.map((element) => getComputedStyle(element).backgroundColor),
      );
    expect(debugHandleColors).toEqual([promptHandleColor, promptHandleColor]);

    const requestsBeforeDebugRun = api.requests.length;
    await main.getByRole('textbox', { name: '输入消息' }).fill('调试验证内容');
    await main.getByRole('button', { name: 'Send', exact: true }).click();
    await expect
      .poll(() => api.requests.length, { timeout: 20_000 })
      .toBe(requestsBeforeDebugRun + 1);
    await expect(main.getByRole('button', { name: '收起控制台' })).toBeVisible();
    const debugLog = main.getByRole('log', { name: '调试输出' });
    await expect(debugLog).toBeVisible();
    await expect(debugLog).toContainText('调试输出');
    await expect(debugLog).toContainText('MOCK_E2E_REPLY');
    await main.getByRole('button', { name: '收起控制台' }).click();
    await expect(main.getByRole('log', { name: '调试输出' })).toHaveCount(0);
    await main.getByRole('button', { name: '展开控制台' }).click();
    await expect(main.getByRole('log', { name: '调试输出' })).toContainText('MOCK_E2E_REPLY');
    const clearConsole = main
      .getByRole('region', { name: '控制台' })
      .getByRole('button', { name: '清空', exact: true });
    await clearConsole.click();
    await expect(debugLog).toContainText('暂无调试输出');
    await expect(clearConsole).toBeDisabled();

    // A debug node accepts every data type and labels each console entry by type.
    await main.getByRole('button', { name: '收起控制台' }).click();
    await expect(main.getByRole('log', { name: '调试输出' })).toHaveCount(0);
    await dragHandle(
      main.locator(
        '.react-flow__node-knowledge .react-flow__handle-right[data-handleid="knowledge"]',
      ),
      debugNode.locator('.react-flow__handle-left[data-handleid="any"]'),
    );
    await expect(main.locator('.react-flow__edge')).toHaveCount(7);
    // Mixed input types make the debug node a neutral wildcard again.
    await expect(debugCard).toHaveAttribute('data-port-type', 'any');
    await expect(debugNode).toContainText('任意');
    // Removing the knowledge edge via undo reverts the type to the remaining prompt input.
    await undoButton.click();
    await expect(main.locator('.react-flow__edge')).toHaveCount(6);
    await expect(debugCard).toHaveAttribute('data-port-type', 'prompt');
    await redoButton.click();
    await expect(main.locator('.react-flow__edge')).toHaveCount(7);
    await expect(debugCard).toHaveAttribute('data-port-type', 'any');
    await dragHandle(
      memoryNode.locator('.react-flow__handle-right[data-handleid="memory"]'),
      debugNode.locator('.react-flow__handle-left[data-handleid="any"]'),
    );
    await expect(main.locator('.react-flow__edge')).toHaveCount(8);
    await dragHandle(
      firstLlm.locator('.react-flow__handle-right[data-handleid="memory"]'),
      debugNode.locator('.react-flow__handle-left[data-handleid="any"]'),
    );
    await expect(main.locator('.react-flow__edge')).toHaveCount(9);
    await dragHandle(
      debugNode.locator('.react-flow__handle-right[data-handleid="any"]'),
      firstLlm.locator('.react-flow__handle-left[data-handleid="memory"]'),
    );
    await expect(main.locator('.react-flow__edge')).toHaveCount(10);
    const requestsBeforeTypedDebugRun = api.requests.length;
    await main.getByRole('textbox', { name: '输入消息' }).fill('调试验证2');
    await main.getByRole('button', { name: 'Send', exact: true }).click();
    await expect
      .poll(() => api.requests.length, { timeout: 20_000 })
      .toBe(requestsBeforeTypedDebugRun + 1);
    await expect(debugLog.getByText('Prompt', { exact: true })).toBeVisible();
    await expect(debugLog.getByText('知识库', { exact: true })).toBeVisible();
    await expect(debugLog.getByText('记忆', { exact: true }).first()).toBeVisible();
    await expect(debugLog).toContainText('E2E_KB_SENTINEL');
    await expect(debugLog).toContainText('每周复盘一次');
    await expect(debugLog).toContainText('调试验证2');

    // Clearing the left chat keeps node-managed memory and the debug console intact.
    const chatRegion = main.getByRole('region', { name: '对话' });
    const chatClear = chatRegion.getByRole('button', { name: '清空', exact: true });
    await expect(chatClear.locator('svg')).toBeVisible();
    expect((await chatClear.textContent())?.trim()).toBe('');
    await expect(chatClear).toBeEnabled();
    const memoryBeforeChatClear = await readJsonFile<{ entries: unknown[] }>(memoryFilePath);
    await chatClear.click();
    await expect(chatRegion).toContainText('暂无消息');
    await expect(chatRegion).not.toContainText('MOCK_E2E_REPLY');
    await expect(chatClear).toBeDisabled();
    await expect
      .poll(async () => (await readJsonFile<PersistedMessage[]>(chatPath))?.length ?? -1)
      .toBe(0);
    expect(await readJsonFile(memoryFilePath)).toEqual(memoryBeforeChatClear);
    await expect(debugLog).toContainText('调试验证2');

    // A new message after clearing still receives the node-managed memory.
    const requestsBeforeClearFollowUp = api.requests.length;
    await main.getByRole('textbox', { name: '输入消息' }).fill('清空后继续');
    await main.getByRole('button', { name: 'Send', exact: true }).click();
    await expect
      .poll(() => api.requests.length, { timeout: 20_000 })
      .toBe(requestsBeforeClearFollowUp + 1);
    const clearFollowUpSystem =
      api.requests.at(-1)?.body?.messages?.find((message) => message.role === 'system')?.content ??
      '';
    expect(clearFollowUpSystem).toContain('会议记录');
    expect(clearFollowUpSystem).toContain('每周复盘一次');
    await expect(chatRegion).toContainText('清空后继续');
    await expect(chatRegion).toContainText('MOCK_E2E_REPLY');
    await expect(chatClear).toBeEnabled();

    // The console pops out into its own non-modal live window; the dock hides until it closes.
    const mainConsole = main.getByRole('region', { name: '控制台' });
    const popOutButton = mainConsole.getByRole('button', { name: '弹出', exact: true });
    const mainConsoleClear = mainConsole.getByRole('button', { name: '清空', exact: true });
    await expect(popOutButton.locator('svg')).toBeVisible();
    await expect(mainConsoleClear.locator('svg')).toBeVisible();
    expect((await popOutButton.textContent())?.trim()).toBe('');
    expect((await mainConsoleClear.textContent())?.trim()).toBe('');
    await expect(mainConsoleClear).toBeEnabled();
    const consoleWindowPromise = app.waitForEvent('window', { timeout: 15_000 });
    await popOutButton.click();
    const consoleWindow = await consoleWindowPromise;
    watchPage(consoleWindow, 'debug-console');
    await consoleWindow.waitForLoadState('domcontentloaded');
    expect(await consoleWindow.title()).toBe('控制台');
    await expect
      .poll(async () => (await windowStates(app)).some((window) => window.title === '控制台'))
      .toBe(true);
    const consoleWindowState = (await windowStates(app)).find(
      (window) => window.title === '控制台',
    );
    expect(consoleWindowState).toMatchObject({
      isModal: false,
      hasParent: true,
      visible: true,
    });
    const popupConsole = consoleWindow.getByRole('region', { name: '控制台' });
    const popupLog = consoleWindow.getByRole('log', { name: '调试输出' });
    await expect(popupConsole).toBeVisible();
    await expect(popupLog).toContainText('调试验证2');
    await expect(popupConsole.getByRole('button', { name: '弹出', exact: true })).toHaveCount(0);
    await expect(mainConsole).toHaveCount(0);

    const requestsBeforePopoutRun = api.requests.length;
    await main.getByRole('textbox', { name: '输入消息' }).fill('控制台弹出后');
    await main.getByRole('button', { name: 'Send', exact: true }).click();
    await expect
      .poll(() => api.requests.length, { timeout: 20_000 })
      .toBe(requestsBeforePopoutRun + 1);
    await expect(popupLog).toContainText('控制台弹出后');
    await expect(popupLog).toContainText('MOCK_E2E_REPLY');

    const popupClear = popupConsole.getByRole('button', { name: '清空', exact: true });
    await popupClear.click();
    await expect(popupLog).toContainText('暂无调试输出');
    await expect(popupClear).toBeDisabled();
    const consoleClosed = consoleWindow.waitForEvent('close', { timeout: 10_000 });
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find((window) => window.getTitle() === '控制台')
        ?.close();
    });
    await consoleClosed;
    await expect(mainConsole).toBeVisible();
    await expect(main.getByRole('button', { name: '展开控制台' })).toBeVisible();
    await main.getByRole('button', { name: '展开控制台' }).click();
    await expect(main.getByRole('log', { name: '调试输出' })).toContainText('暂无调试输出');

    // The chat header panel button expands chat to the full workspace with a width transition.
    const workspace = main.getByTestId('workspace');
    const chatPane = main.getByTestId('chat-pane');
    const flowPane = main.getByTestId('flow-pane');
    const workspaceBox = await workspace.boundingBox();
    const chatBoxBefore = await chatPane.boundingBox();
    const flowBoxBefore = await flowPane.boundingBox();
    if (!workspaceBox || !chatBoxBefore || !flowBoxBefore) {
      throw new Error('workspace geometry is missing');
    }
    expect(chatBoxBefore.width).toBeLessThan(workspaceBox.width * 0.6);
    expect(flowBoxBefore.width).toBeGreaterThan(100);
    const chatPaneTransition = await chatPane.evaluate((element) => {
      const style = getComputedStyle(element);
      return { property: style.transitionProperty, duration: style.transitionDuration };
    });
    expect(chatPaneTransition.property).toContain('width');
    expect(parseFloat(chatPaneTransition.duration)).toBeGreaterThan(0.05);
    const fullscreenButton = chatRegion.getByRole('button', { name: '全屏聊天', exact: true });
    await expect(fullscreenButton.locator('svg')).toBeVisible();
    expect((await fullscreenButton.textContent())?.trim()).toBe('');
    const panelIcon = fullscreenButton.locator('svg').locator('..');
    const panelIconTransition = await panelIcon.evaluate((element) => {
      const style = getComputedStyle(element);
      return { property: style.transitionProperty, duration: style.transitionDuration };
    });
    expect(panelIconTransition.property).toContain('transform');
    expect(parseFloat(panelIconTransition.duration)).toBeGreaterThan(0.05);

    await fullscreenButton.click();
    const exitFullscreenButton = chatRegion.getByRole('button', { name: '退出全屏', exact: true });
    await expect(exitFullscreenButton).toBeVisible();
    await expect(chatPane).toHaveAttribute('data-fullscreen', 'true');
    await expect
      .poll(async () => (await chatPane.boundingBox())?.width ?? 0)
      .toBeGreaterThan(workspaceBox.width - 2);
    await expect.poll(async () => (await flowPane.boundingBox())?.width ?? 999).toBeLessThan(2);
    await expect(chatRegion).toHaveAttribute('data-chat-fullscreen', 'true');
    const fullscreenPaneBox = await chatPane.boundingBox();
    const fullscreenHistoryBox = await main.getByTestId('chat-history').boundingBox();
    const fullscreenComposerShellBox = await chatComposer.locator('..').boundingBox();
    if (!fullscreenPaneBox || !fullscreenHistoryBox || !fullscreenComposerShellBox) {
      throw new Error('fullscreen chat column geometry is missing');
    }
    expect(fullscreenHistoryBox.width).toBeLessThanOrEqual(961);
    expect(fullscreenComposerShellBox.width).toBeLessThanOrEqual(961);
    expect(fullscreenHistoryBox.width).toBeGreaterThan(500);
    expect(fullscreenComposerShellBox.width).toBeGreaterThan(500);
    const paneCenterX = fullscreenPaneBox.x + fullscreenPaneBox.width / 2;
    expect(
      Math.abs(fullscreenHistoryBox.x + fullscreenHistoryBox.width / 2 - paneCenterX),
    ).toBeLessThan(2);
    expect(
      Math.abs(fullscreenComposerShellBox.x + fullscreenComposerShellBox.width / 2 - paneCenterX),
    ).toBeLessThan(2);
    const activePanelIcon = exitFullscreenButton.locator('svg').locator('..');
    await expect
      .poll(async () => activePanelIcon.evaluate((element) => getComputedStyle(element).transform))
      .toMatch(/^matrix\(-1/);

    await exitFullscreenButton.click();
    await expect(chatRegion.getByRole('button', { name: '全屏聊天', exact: true })).toBeVisible();
    await expect(chatPane).toHaveAttribute('data-fullscreen', 'false');
    await expect(chatRegion).toHaveAttribute('data-chat-fullscreen', 'false');
    await expect
      .poll(async () => Math.round((await chatPane.boundingBox())?.width ?? 0))
      .toBe(Math.round(chatBoxBefore.width));
    await expect
      .poll(async () => (await flowPane.boundingBox())?.width ?? 0)
      .toBeGreaterThan(flowBoxBefore.width * 0.8);
    await expect(main.getByRole('log', { name: '调试输出' })).toContainText('暂无调试输出');

    // At the bottom of the history the last line stays fully above the shortened fade.
    const chatScroll = main.getByTestId('chat-messages');
    await chatScroll.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
    const lastMessageBox = await chatScroll.locator(':scope > *').last().boundingBox();
    const settledFadeBox = await main.getByTestId('chat-fade').boundingBox();
    if (!lastMessageBox || !settledFadeBox)
      throw new Error('chat fade clearance geometry is missing');
    expect(lastMessageBox.y + lastMessageBox.height).toBeLessThanOrEqual(settledFadeBox.y + 1);

    // Export uses a writable default directory and reveals the saved file in the OS file manager.
    await app.evaluate(({ dialog, shell }) => {
      const dialogStub = dialog as unknown as {
        showSaveDialog: (...args: unknown[]) => Promise<{ canceled: boolean; filePath?: string }>;
      };
      dialogStub.showSaveDialog = async (...args: unknown[]) => {
        const options = (args.length > 1 ? args[1] : args[0]) as { defaultPath?: string };
        if (!options.defaultPath) throw new Error('missing default export path');
        process.env.FUGUE_E2E_DEFAULT_EXPORT_PATH = options.defaultPath;
        return { canceled: false, filePath: options.defaultPath };
      };
      const shellStub = shell as unknown as { showItemInFolder: (filePath: string) => void };
      shellStub.showItemInFolder = () => {
        process.env.FUGUE_E2E_SHOW_EXPORTED_CALLED = '1';
      };
    });
    const exportResult = await main.evaluate(async () => {
      const graph = await window.fugue.flow.load();
      return graph ? window.fugue.flow.exportGraph(graph) : null;
    });
    expect(exportResult?.ok).toBe(true);
    if (!exportResult || !exportResult.ok) throw new Error('flow export did not succeed');
    const exportProbe = await app.evaluate(() => ({
      defaultPath: process.env.FUGUE_E2E_DEFAULT_EXPORT_PATH ?? '',
      showCalled: process.env.FUGUE_E2E_SHOW_EXPORTED_CALLED ?? '0',
    }));
    expect(exportProbe.defaultPath).toBe(exportResult.path);
    expect(exportProbe.showCalled).toBe('1');
    const exportedFlow = await readJsonFile<{ schema: string; graph: { nodes: unknown[] } }>(
      exportResult.path,
    );
    expect(exportedFlow?.schema).toBe('fugue.flow');
    expect(exportedFlow?.graph.nodes.length).toBeGreaterThan(0);

    // Importing warns before overwriting the flow and keeps the confirm action disabled for 3 seconds.
    const triggerImport = async (): Promise<void> => {
      await app.evaluate(({ Menu }) => {
        const item = Menu.getApplicationMenu()?.getMenuItemById('flow-import');
        if (!item) throw new Error('flow-import menu item missing');
        (item as unknown as { click: () => void }).click();
      });
    };
    await app.evaluate(({ dialog }) => {
      const dialogStub = dialog as unknown as {
        showOpenDialog: (...args: unknown[]) => Promise<{ canceled: boolean; filePaths: string[] }>;
      };
      process.env.FUGUE_E2E_IMPORT_OPEN_CALLED = '0';
      dialogStub.showOpenDialog = async () => {
        process.env.FUGUE_E2E_IMPORT_OPEN_CALLED = '1';
        return { canceled: false, filePaths: [String(process.env.FUGUE_E2E_EXPORT_PATH)] };
      };
    });
    await app.evaluate((_electron, exportPath) => {
      process.env.FUGUE_E2E_EXPORT_PATH = exportPath;
    }, exportResult.path);
    const importDialog = main.getByRole('alertdialog', { name: '导入流程 JSON' });
    const importConfirm = main.getByTestId('import-overwrite-confirm');
    const importCancel = main.getByTestId('import-overwrite-cancel');
    await triggerImport();
    await expect(importDialog).toBeVisible();
    await expect(importDialog).toContainText('导入将覆盖当前流程图');
    await expect(importConfirm).toBeDisabled();
    await expect(importConfirm).toContainText('等待');
    await importCancel.click();
    await expect(importDialog).toHaveCount(0);
    expect(await app.evaluate(() => process.env.FUGUE_E2E_IMPORT_OPEN_CALLED ?? '0')).toBe('0');

    const importWaitStartedAt = Date.now();
    await triggerImport();
    await expect(importDialog).toBeVisible();
    await expect(importConfirm).toBeDisabled();
    await main.waitForTimeout(1000);
    await expect(importConfirm).toBeDisabled();
    await expect(importConfirm).toBeEnabled({ timeout: 5000 });
    expect(Date.now() - importWaitStartedAt).toBeGreaterThanOrEqual(2950);
    await expect(importConfirm).toContainText('继续导入');
    await importConfirm.click();
    await expect(importDialog).toHaveCount(0);
    await expect
      .poll(async () => app.evaluate(() => process.env.FUGUE_E2E_IMPORT_OPEN_CALLED ?? '0'))
      .toBe('1');
    await expect(main.locator('.react-flow__node')).toHaveCount(6);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    succeeded = true;
  } finally {
    await app.close().catch(() => undefined);
    await api.close().catch(() => undefined);
    if (succeeded) rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('fresh profile without a knowledge directory starts with an empty canvas', async () => {
  const project = process.cwd();
  const tempRoot = path.join(
    project,
    '.tmp-e2e',
    `empty-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  const userData = path.join(tempRoot, 'userdata');
  const requireFromProject = createRequire(path.join(project, 'package.json'));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    FUGUE_USER_DATA_DIR: userData,
    FUGUE_KNOWLEDGE_DIR: path.join(tempRoot, 'missing-knowledge'),
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({
    executablePath: requireFromProject('electron') as string,
    args: [project, '--no-sandbox'],
    cwd: project,
    env,
    timeout: 30_000,
  });
  try {
    const main = await app.firstWindow({ timeout: 30_000 });
    await main.waitForLoadState('domcontentloaded');
    await expect(main.getByText('对话', { exact: true })).toBeVisible();
    await expect(main.locator('.react-flow__node')).toHaveCount(0);
    await expect(main.locator('.react-flow__edge')).toHaveCount(0);
    await expect(main.locator('.react-flow__node-knowledge')).toHaveCount(0);
  } finally {
    await app.close().catch(() => undefined);
    rmSync(tempRoot, { recursive: true, force: true });
  }
});
