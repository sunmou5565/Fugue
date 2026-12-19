# Fugue 工程规范

- 版本：0.2（2026-12-18）
- 适用范围：整个仓库（主进程、预加载、渲染层、共享代码、脚本、测试、打包）
- 状态标记：`已确认` / `暂定` / `建议` / `待定`
- 相关文档：[requirements.md](requirements.md)、[design-system.md](design-system.md)、[decisions.md](decisions.md)
- 实施状态：工程已于 2026-12-18 初始化并实现 MVP。下文最初规划与当前实现不一致处，以 1.4、2.4、4.1、5、7、8、11 的“已落地 / 暂缓”说明为准。

## 1. 技术栈基线

### 1.1 已确认

- Electron 桌面应用；Windows 单机；以 Apache License 2.0 开源（D-065），产出便携版（原生启动器 + Electron 运行时）与目录版。
- 前端 React；UI 使用 Astryx；只以 Astryx 作为通用组件库。
- 全 TypeScript；严格工程化。
- 存储使用 SQLite 3。
- 知识库采用基于文件的知识库体系：Markdown 源文件位于仓库根目录 `knowledge/<kbId>/`（每个直接、非隐藏子目录是一个知识库），知识内容不存入 SQLite。
- 包管理器使用 Bun（不使用 pnpm / npm 作为包管理）。
- 中文字体为本地自托管的霞鹜 975 黑体；默认深色主题。

### 1.2 规划选型（原始建议；已落地版本见 1.4）

| 领域 | 选型 | 状态 | 说明 |
| --- | --- | --- | --- |
| 包管理 / 脚本 | Bun（初始化时锁定版本；提交 `bun.lock`） | 已确认方向 | 本机已装 Bun 1.4.4；不生成 npm / pnpm / yarn 锁文件 |
| 配套运行时 | Node 24 LTS（≥22.13；本机 v24.22.0） | 建议 | Astryx CLI 要求 Node ≥22.13；Electron 原生模块工具也用 Node |
| 桌面运行时 | Electron 稳定大版本（精确锁定） | 建议 | 初始化时确认稳定版本及 Windows 支持 |
| 构建 | electron-vite（Vite） | 建议 | 统一 main / preload / renderer 三段构建 |
| 打包 | electron-builder；Windows 目标；后续 portable 单文件 exe | 建议 | 具体 target 后续确认 |
| 前端 | React 19.x + TypeScript（strict） | 建议（React 19 为 Astryx 要求） | 版本初始化时精确锁定 |
| 组件库 | `@astryxdesign/core`、`richtext`、`theme-neutral`、`cli` 0.7.27；`@stylexjs/stylex` ^0.19 | 建议 | 同版本精确锁定；Beta，升级需单独 PR |
| 样式 | CSS Modules + Astryx CSS 变量 / tokens | 建议 | 不启用 StyleX / Tailwind 编译插件 |
| 数据 | `better-sqlite3`（主进程独占） | 建议（MVP 暂未接入，D-018） | 原生模块，按 Electron ABI 重建 |
| 知识库 | 文件型 Markdown（根目录 `knowledge/`）；索引 / 上下文包为可重建文件缓存 | 已确认方向 | 知识库目录为本地私有（不纳入 Git，D-058）；缓存放 `userData`；不建数据库存知识 |
| 边界校验 | zod | 建议 | IPC、文件、数据库 JSON 等外部输入校验 |
| 测试 | Vitest + React Testing Library + Playwright（Electron） | 建议 | 核心流程 E2E；不在测试中调用真实模型 |
| 静态质量 | `tsc --noEmit`、ESLint（flat config）+ Prettier | 建议 | 依赖边界用 lint 强制 |
| 日志 | 主进程写文件日志、轮转、脱敏 | 建议 | 具体库初始化时定 |
| 富文本 | `@astryxdesign/richtext` 0.7.27 + Lexical `^0.52.0` 及官方列出的 `@lexical/*` peers | 建议 | optional peers 需显式安装 |
| 画布 | `@xyflow/react` 13.1.0 | 已采用（D-017 / ADR 0001） | 外层 UI 用 Astryx；图语义自建纯函数 |
| 图表 | 暂不引入 | 待定 | Astryx charts 目前无稳定版；有需求再评估 |

### 1.3 Bun 与 Node 的分工

- Bun 是包管理器与默认脚本运行器：`bun install`、`bun add`、`bun run <script>`、`bunx <tool>`；锁定 Bun 版本并写进 README / `.bun-version`。
- Node 仅用于明确要求 Node 的工具与原生模块流程：Astryx CLI（engines：Node ≥22.13）、Electron 原生模块重建 / 打包工具。不要为了 Node 再引入第二套锁文件。
- `package.json` 模板中为 Astryx 提供脚本：
  `"astryx": "node node_modules/@astryxdesign/cli/clients/cli/bin/astryx.mjs"`，然后 `bun run astryx -- component Button`。
- **M0 必须验证**：Bun 安装 Electron / electron-vite / electron-builder / better-sqlite3 后，postinstall 与原生模块重建是否正常（必要时配置 Bun `trustedDependencies` 或改用 `electron-builder install-app-deps` / `@electron/rebuild`），并把结论写入 ADR。

### 1.4 已落地版本与实现状态（2026-12-18，D-016）

- **包管理**：Bun 1.4.4（`.bun-version`）；提交 `bun.lock`；没有 npm / pnpm / yarn 锁文件。`engines.node >= 22.13.0`；当前 Node v24.22.0 仅用于 Astryx CLI、类型检查、测试与打包工具。
- **运行时依赖**：Electron 45.7.0、React 19.3.1、React DOM 19.3.1、`@astryxdesign/core` 0.7.27、`@astryxdesign/theme-neutral` 0.7.27、`@stylexjs/stylex` 0.19.2、`@xyflow/react` 13.1.0、zod 4.6.7。
- **开发依赖**：electron-vite 6.0.0、Vite 8.4.4、electron-builder 26.18.0、TypeScript **6.0.3**、ESLint 10.17.0、typescript-eslint 8.76.0、Vitest 5.1.2、Playwright 1.66.0（`@playwright/test`）、Prettier 3.10.3、`@testing-library/react` 16.3.3、jsdom 31.3.0、`@types/node` 26.6.12。TypeScript 固定 6.0.3 的原因：typescript-eslint 8.76.0 不支持 TypeScript 7.0（安装时曾为 7.0.2）。
- **未安装 / 未接入**：`@astryxdesign/richtext` 与 Lexical、`better-sqlite3`（MVP 没有富文本编辑或数据库需求，D-018）；RTL 测试工具虽安装但当前自动化测试只用了 Vitest 纯函数与 Playwright E2E。
- **脚本**：`dev`、`build`、`preview`、`typecheck`、`lint`、`test`、`test:e2e`、`theme:build`、`astryx`、`package`、`package:portable`。`typecheck` 对 `tsconfig.node.json` 与 `tsconfig.web.json` 分别执行 `tsc --noEmit --composite false`；`lint` 对全仓库运行 ESLint。
- **主题 / 字体**：`theme-src/fugueTheme.ts` 继承 neutral，仅覆盖 typography；`theme:build` 生成 `src/renderer/src/theme/`；当前自托管 TTF 400/500/700（D-020），WOFF2 待办。
- **已验证**：D-062 ~ D-065 运行 `typecheck`、`lint`、Vitest 44 项（10 文件）、Playwright Electron E2E 3 项（主功能全流程、无知识库目录空白启动、知识库管理栏与编辑器全流程）、`build`、Astryx doctor（0 fail，2 个 warn：源文件 Astryx 纯度建议、PATH 上同名 `astryx` 命令）；按用户明确指示完成 `bun run package`（`release/win-unpacked/Fugue.exe`）与 `bun run package:portable`（`release/Fugue.exe`），并以隔离数据烟测目录版（右侧栏 / 编辑器 / Ctrl+S）与便携版窗口启动；审计确认打包资源含 `LICENSE`（Apache-2.0）与字体 OFL、不含 `knowledge` / `FugueData` / 用户数据。D-066（2026-12-19）复跑 typecheck、lint、Vitest 44 项 / 10 文件、E2E 3 项、build 与 `bun run package:portable`；新增 Windows 原生启动器并烟测目录版 / 便携版无参数启动（主窗口响应、FugueData 同级写入）、打包运行时右侧栏 / 独立 Markdown 编辑窗 / Ctrl+S 落盘。D-067（2026-12-19）：用户反馈双文件不优雅；改为在 electron-builder portable NSIS 模板按 Windows 构建号注入 `--no-sandbox`，重建并烟测单文件 `release/Fugue.exe`（无参数隔离启动、主窗口响应、截图与隔离数据目录）；完整 `bun run package:portable` exit 0。

## 2. 架构与目录

### 2.1 进程边界

| 层 | 运行环境 | 职责 | 禁止 |
| --- | --- | --- | --- |
| `main` | Electron 主进程 / Node | 窗口生命周期、IPC handler、SQLite、文件、知识库 IO / 编译、网络 / 模型调用、密钥、日志、更新 | 承载 React UI |
| `preload` | 隔离环境 | 仅通过 `contextBridge` 暴露白名单、类型化的 API | 暴露 `ipcRenderer` 本体、承载业务逻辑、拼接任意 channel |
| `renderer` | Chromium | React + Astryx UI；通过 preload API 取数 | 直接访问 Node / fs / DB / 密钥、发起模型请求 |
| `shared` | 纯 TS | IPC 契约、zod schema、领域类型与常量、纯函数 | import electron / node / 渲染层代码 |

数据流：

```text
renderer UI
  → window.fugue（preload 暴露的类型化 API）
  → ipcRenderer.invoke(channel)
  → main IPC handler（zod 校验）
  → service（业务规则 / 事务）
  → repository / SQLite 或 provider（模型 / 网络）
  → 类型化结果或结构化错误
```

### 2.2 目录结构（初始化时按脚手架微调）

```text
Fugue/
  knowledge/<kbId>/       # 文件型 Markdown 知识库子目录（工程内英文根路径；不存数据库；D-019）
  src/
    main/
      index.ts
      windows/
      ipc/
      services/
      db/
        migrations/
        repositories/
      providers/          # 模型供应商适配（后续）
    preload/
      index.ts
    renderer/
      index.html
      src/
        app/              # 入口、Providers、路由
        theme/            # 本地主题定义与接线
        styles/           # 全局样式与字体 CSS
        assets/fonts/     # 自托管字体（WOFF2 分片）
        components/ui/    # 自建通用组件
        features/         # 按领域划分：canvas / richtext / markdown / flows ...
        lib/              # 纯工具（非 UI）
    shared/
      ipc/                # 频道常量、zod schema、类型
      domain/             # 纯领域类型与函数
  docs/
    adr/
  tests/e2e/
  resources/              # 图标、打包资源
  scripts/
  AGENTS.md
  README.md
```

- 每个 feature 通过 `index.ts` 暴露公共 API，其他 feature 不深引用内部文件；跨 feature 协调放 app 层、shared 或主进程 service。
- `components/ui` 只做通用展示 / 交互，不发 IPC、不依赖领域 store；领域组件放 `features/*/components`。
- 业务逻辑不写在 React 组件里；可复用的流程转换 / 校验实现为纯函数，便于单测。
- 大文件 / 大量 IO / 网络访问放主进程；渲染层只获取所需数据。
- 依赖方向用 ESLint 强制（见 3.3）。

### 2.3 状态与模块化原则

- 状态就近：先用局部 state；确需跨组件共享再提升或用 context；全局状态库在确有跨 feature 需求时再选型，不预置重型框架。
- IPC 只暴露业务用例，不暴露“执行任意 SQL / 任意 channel / 任意文件路径”。
- 路由、表单方案等随需求引入并写 ADR；MVP 不预置未确认功能的基础设施。
- 知识库源文件仅由主进程经受控服务读写（D-062 起界面可在 `knowledge/` 根内创建 / 编辑 / 删除 Markdown 与文件夹）；渲染层不直接访问 fs；索引 / 上下文包缓存写 `userData/kb-cache/`，可删除重建，不写回 `knowledge/`。

### 2.4 已落地目录（MVP，2026-12-18）

```text
src/
  main/
    index.ts                 # app 生命周期、单实例锁、权限默认拒绝、FUGUE_USER_DATA_DIR
    windows.ts               # 主窗体 + 设置（非模态 child）+ LLM 节点设置（modal child）
    menu.ts                  # 原生应用菜单：文件（导入 / 导出流程 JSON…、设置…、退出）、编辑、视图
    ipc.ts                   # 白名单 IPC handler、zod 入参校验、节点设置会话生命周期
    services/
      secretStore.ts         # safeStorage 加密的 global / node API Key
      settingsService.ts     # 全局 LLM 设置持久化与 Key 解析
      modelDiscovery.ts      # OpenAI 兼容 /models 与 /chat/completions
      knowledgeService.ts    # knowledge/<kbId>/ 扫描、kb.json、Markdown 读取
      flowRunner.ts          # 拓扑执行、Prompt/记忆/知识库组装、预算截断
      memoryService.ts      # 记忆节点存储（userData/memory/<hash>.json）、自动追加
      persistence.ts         # 流程 / 对话 JSON、导出 / 导入对话框
    utils/jsonFile.ts        # 读 JSON + 临时文件 rename 原子写
  preload/index.ts           # contextBridge 暴露 window.fugue；不暴露 ipcRenderer
  renderer/
    index.html               # CSP meta、#root、/src/main.tsx
    src/
      main.tsx               # Theme(dark) + 本地主题 + 按 ?window= 选择窗口
      windows/               # MainWindow / SettingsWindow / NodeSettingsWindow
      features/flow/         # FlowCanvas、FlowNodes、canvasContext、defaultFlow
      features/chat/         # ChatPanel
      components/            # ReasoningLevelsEditor、Icons（自建 SVG）
      styles/                # fonts.css（TTF @font-face）、global.css
      theme/                 # Astryx theme build 生成物（fugue.ts/js/css/d.ts）
      assets/fonts/lxgw975hei/
  shared/
    channels.ts              # IPC 频道 / 事件常量
    schemas.ts               # zod 领域 schema 与类型
    api.ts                   # FugueApi、NodeSettingsBootstrap、结果类型
    flow.ts                  # 端口 / 连线校验、环检测、图校验、拓扑排序
    modelMeta.ts             # 模型名推断、模型列表与推理档位解析
    text.ts                  # token 估算与按预算截断
tests/                       # 9 个 Vitest 文件 + tests/e2e/app.spec.ts
theme-src/fugueTheme.ts
playwright.config.ts
electron-builder.yml
```

- 与规划骨架的差异：`windows/`、`ipc/`、`shared/ipc/` 为简化未拆目录（分别收口在 `windows.ts`、`ipc.ts`、`channels.ts` + `schemas.ts` + `api.ts`）；当前无 `db/`、`providers/` 目录（SQLite 与供应商适配尚未接入）；主题目录由 Astryx CLI 生成，不含手写 `theme.ts` 入口。
- `src/renderer/src/features/flow/FlowCanvas.tsx` 是唯一 import `@xyflow/react` 视图 API 的地方；`@xyflow/react/dist/style.css` 也在该文件导入。`src/shared/flow.ts` 不依赖 React 或 Electron。
- 主进程服务通过构造 / 注入 hooks 解耦：`flowRunner.ts` 只依赖 `FlowRunnerHooks` 接口（`tests/flowRunner.test.ts` 用 fake hooks），模型网络调用集中在 `modelDiscovery.ts`。

## 3. TypeScript 规范

### 3.1 编译器

- 所有业务代码使用 `.ts` / `.tsx`（配置、脚本可用 `.mjs` / `.cjs`，但业务逻辑必须是 TS）。
- `tsconfig` 按 main / preload / renderer / shared 拆分并用项目引用；开启：
  `strict`、`noUncheckedIndexedAccess`、`noImplicitOverride`、`noFallthroughCasesInSwitch`、`forceConsistentCasingInFileNames`；模块解析用 bundler。
- 禁止显式 / 隐式 `any`；禁止无说明的 `@ts-ignore` / `@ts-expect-error`；避免无理由的非空断言 `!`。
- 外部数据（IPC、文件、数据库 JSON、模型输出、网络响应）先当 `unknown`，经 zod 校验后使用。
- 类型导入使用 `import type`；优先联合类型 / 字面量类型；公共 API 显式标注返回类型（库回调、局部变量可推断）。
- 路径别名：`@shared/*`、`@main/*`、`@preload/*`、`@renderer/*`，tsconfig 与 vite 配置保持一致。
- 避免循环依赖；不导出未使用的公共 API。

### 3.2 IPC 契约

- 单一来源：channel 常量、zod schema、`z.infer` 类型、preload API 类型。**已落地**在 `src/shared/channels.ts`、`schemas.ts`、`api.ts`（规划中的 `src/shared/ipc/` 目录未单独拆出）；preload 与 main 共用，渲染层不复制接口定义。

```ts
// src/shared/ipc/flow.ts（示意，命名以实际领域为准）
import {z} from 'zod';

export const FLOW_GET = 'flow:get' as const;

export const flowGetInput = z.object({flowId: z.string().min(1)});
export type FlowGetInput = z.infer<typeof flowGetInput>;
```

- main 侧 handler 必须校验入参（`schema.safeParse`），校验失败返回结构化错误。
- 返回结果使用可判别联合，例如 `{ok: true, data} | {ok: false, error: {code, message, details?}}`；不把原始异常 / 堆栈发给渲染层。
- 不暴露通用 `invoke(channel, ...args)`；preload 提供具名方法；事件订阅要有取消函数，禁止泄漏监听器。

### 3.3 依赖边界（lint 强制）

- `renderer` 禁止 import：`electron`、`fs`、`path`、`child_process`、`node:*`、`@main/*`、`@preload/*`。
- `preload` 只允许 import `electron`、`@shared/*` 与自身代码。
- `shared` 禁止 import `electron` / Node 模块 / React / 渲染层代码。
- 通过 ESLint `no-restricted-imports`（或等价规则）实施；越界需在评审中说明并调整架构，而不是加 disable 注释。

### 3.4 React 约定

- 函数组件 + hooks；按 feature 组织；组件文件与样式 / 测试同目录。
- 先局部状态，派生值不放进 `useEffect`；列表使用稳定 key；避免不必要的重渲染（画布等性能敏感区域显式 memo 化）。
- 界面必须覆盖加载 / 空 / 错误 / 禁用状态（详见 design-system.md）。
- 错误边界至少按应用级，关键 feature 可加局部边界。
- 文案集中管理（中文优先），避免散落硬编码字符串导致后续多语言困难（实现方式初始化时定）。
- **文案克制（D-021）**：不写未经请求的解释 / 教学 / 劝说 / 引导提示；只保留标签、状态、校验 / 错误 / 成功反馈与必要操作文案。新增 `description`、长占位文案或说明段前先看 design-system 第 1.3 节与 AGENTS 硬性约定 15。

## 4. Electron 安全基线

### 4.1 窗口与内容

- `BrowserWindow.webPreferences` 至少：
  - `contextIsolation: true`
  - `sandbox: true`
  - `nodeIntegration: false`
  - `webSecurity: true`
  - 指定本地 `preload` 路径
- 生产环境只加载打包后的本地页面（文件 / 自定义安全协议）；开发环境只加载本地开发服务器；**禁止**在主窗口加载任意外部 URL。
- 配置 CSP（meta 或响应头）：禁止 `unsafe-eval` 与远程脚本；`style-src` / `connect-src` 等按实际需要收紧到最小，并在真实打包环境验证。若模型调用都在主进程，渲染层无需开放任意外部连接。
- 禁止 `webview`、`@electron/remote`；禁用或严格限制 `shell.openExternal` 的参数（仅允许 http / https 等安全协议，并校验）。
- 拦截 `will-navigate`；`setWindowOpenHandler` 默认拒绝，外链交给系统浏览器。
- 权限请求（摄像头、麦克风、通知、定位、剪贴板等）默认拒绝；需要时按场景显式申请并记录。
- 生产环境默认关闭 DevTools（通过显式调试开关开启）；禁用不安全内容与混合内容。
- 启用单实例锁；窗口位置 / 尺寸持久化并校验不越界。
- **已落地（D-016）**：主窗体 1440×900、最小 1100×700，主窗体显示原生菜单栏（子窗体 `autoHideMenuBar: true` 隐藏），`show:false` → `ready-to-show` 显示；原生应用菜单位于 `src/main/menu.ts`（文件：导入流程 JSON… / 导出流程 JSON…；编辑；视图），通过 `flow:menuAction` 事件通知主窗体执行导入 / 导出（D-022）；全局设置窗口为非模态 `parent=mainWindow` 的子窗体（单例）；LLM 节点设置窗口为 `parent=mainWindow, modal:true` 的子窗体，由主进程 `nodeSettings:open` 的 Promise 在 submit / cancel / closed 时结算；渲染层通过 preload 的具名 API 调用，不接触 `ipcRenderer`。窗口安全配置：`contextIsolation:true`、`sandbox:true`、`nodeIntegration:false`、`webSecurity:true`，指定本地 preload；拦截 `will-navigate` 与 `will-attach-webview`，`setWindowOpenHandler` 拒绝新窗口，http/https 外链交系统浏览器；`session.setPermissionRequestHandler` 默认拒绝；CSP 在 `index.html` 的 meta 中设置（允许 Vite 开发服务器必要的本地连接与样式，不使用 `unsafe-eval`；打包后仍应复核）。

### 4.2 IPC 与数据

- 仅注册白名单 `ipcMain.handle`；校验调用来源窗口；对所有入参运行时校验（zod）；不接受渲染层传来的任意路径并直接访问（文件选择走系统对话框后再用返回路径）。
- 不把 `ipcRenderer` 或 `webContents` 直接暴露给渲染层；preload API 只包含必需方法。
- 凭据：API Key 等只存在主进程，使用 `safeStorage` 加密后存储；不写日志、不返回给渲染层（渲染层只显示“已配置”等状态）。
- 模型 / 网络请求在主进程发起：统一超时、取消、限流、重试、错误分类与日志脱敏。
- 外部链接通过主进程校验后调用 `shell.openExternal`。

### 4.3 内容安全

- 模型输出、Markdown、富文本、导入文件均为不可信输入：禁止内嵌脚本与任意 HTML；不执行代码块内容；外链仅允许安全协议；默认不加载远程图片 / 资源（如需要须有开关、告知与 ADR）。
- 若未来流程会执行工具、读写文件、运行命令或联网：模型输出不等同于用户授权，必须定义权限范围与显式审批，并把授权结果记录到日志（不含敏感内容）。
- 依赖治理：新增依赖前检查维护状态、许可证、体积与安全记录；避免重复能力（一个领域只保留一个库）。

## 5. SQLite 数据规范

- **当前实现（2026-12-18，D-018）**：MVP 尚未引入 SQLite / `better-sqlite3`。设置、流程、对话以 JSON 文件保存在 `app.getPath('userData')`：`settings/llm.json`（不含 Key）、`flow/current.json`、`chat/current.json`；`secrets.json` 用 `safeStorage` 加密保存全局 / 各节点 API Key（`enc1:` 前缀，仅在主进程解密）。写入用同目录临时文件 + `rename` 的原子写；流程 / 对话读取与保存前用 zod 校验；流程额外走图规则校验；导出 JSON 用包装对象 `{app:'Fugue', schema:'fugue.flow', version:1, exportedAt, graph}`。D-056：打包版启动前将 `userData` 指向 exe 同级 `FugueData`（portable 用 `PORTABLE_EXECUTABLE_DIR`），环境变量覆盖仍优先。以下条目是后续接入 SQLite 时必须遵守的长期规范，不是当前已经存在的表 / 迁移。
- **不存知识库内容**：知识库以 Markdown 存放于 `knowledge/`，通过文件 IO 读取与编译（知识库目录为本地私有，不纳入 Git，D-058）；SQLite 仅存业务数据、设置、运行记录等。
- 驱动：`better-sqlite3`，只在主进程打开与访问；版本初始化时锁定；打包前按 Electron ABI 重建（`electron-builder install-app-deps` 或 `@electron/rebuild`），并在打包后的 exe 中验证加载。
- 数据文件：`app.getPath('userData')/data/fugue.db`（目录可调整，但要稳定且不在安装目录 / 临时解压目录）。
- 连接：单实例、单连接；启动后设置
  `journal_mode = WAL`、`foreign_keys = ON`、`busy_timeout = 5000`、`synchronous = NORMAL`（建议）。
- 迁移：
  - `src/main/db/migrations/NNNN_<name>.sql`，只追加不修改已应用文件。
  - `schema_migrations` 表记录版本；启动时在事务中按序执行；迁移前备份数据库文件。
  - 失败可恢复：保留备份，给出错误提示与恢复 / 导出路径，不静默删库。
  - 新库与“旧版本升级”两条路径都要测。
- 访问层：
  - repository 收口 SQL（prepared statements）；service 负责业务规则与事务；IPC handler 只调用 service。
  - 只用参数化查询，不拼接 SQL 字符串。
  - 多语句写入用事务；典型查询走索引；列表分页 / `LIMIT`；避免在主进程执行会长时间阻塞界面的同步查询。
  - 数据库中的 JSON 字段（如流程文档）写入前用 zod 校验并带 schema 版本号。
- 类型约定：ID 用 UUID / ULID（选定一种）；时间戳统一为 ISO 8601 UTC 字符串（或整型 epoch 毫秒，二选一并写入 ADR）；布尔用 0 / 1；不混用。
- 备份 / 导出：提供手动备份 / 导出与恢复（至少导出 SQLite 文件或 JSON）；用 SQLite backup API 或 `VACUUM INTO` / checkpoint 后复制；恢复前校验完整性与 schema 版本。自动备份策略后续确定。
- 敏感信息：API Key 等不以明文入库；使用 `safeStorage` 加密；日志与导出不包含明文密钥。
- 测试：每个测试使用独立临时数据库；覆盖迁移、repository、事务与错误路径；不提交数据库文件。

## 6. 错误处理与日志

- 错误分类：用户错误（输入 / 校验）、环境错误（文件、数据库、网络、模型服务）、程序错误（不应发生）。UI 展示可读信息与下一步；完整诊断写本地日志。
- IPC 边界返回结构化错误（含稳定 error code 与 correlation id）；不向 UI 返回堆栈。
- 主进程日志：分级、带时间戳与来源模块、文件轮转、保存在 `userData/logs`；默认脱敏，不记录密钥、完整用户内容 / 提示词。
- 注册 `unhandledRejection` / `uncaughtException` 处理并落日志；渲染层错误经错误边界与 IPC 汇报摘要。
- 提供“导出诊断信息”（版本、日志、配置摘要，不含密钥）；默认无遥测。
- 用户可恢复的失败必须可重试；不可恢复的失败必须给出明确后续步骤。

## 7. 测试策略

| 层级 | 工具 | 覆盖 |
| --- | --- | --- |
| 单元 | Vitest | 纯领域函数、zod 校验、图变换、Markdown / 富文本互转、迁移与 repository（真实临时 SQLite） |
| 组件 | Vitest + React Testing Library | 状态渲染（空 / 加载 / 错误 / 禁用）、关键交互、可访问名称 |
| E2E | Playwright（Electron） | 启动、创建 / 保存 / 重新打开流程、设置密钥（假 provider）、画布基本操作、深色主题与字体加载 |
| 打包烟测 | 手动 + 脚本 | 打包后的 exe（含 portable）在干净环境启动、字体离线加载、数据库路径、单实例、原生模块 |

- 测试中禁止真实调用模型 API：使用 stub / fake provider 与固定 fixtures；流式输出用可控事件驱动。
- 不对实现细节做脆弱快照；断言用户可见行为、数据结果与安全边界。
- 覆盖率：不追求全局数字；对核心模块（图变换、迁移、IPC 校验、关键 service）设定阈值（建议 ≥80%，初始化时确定）。关键用户流程由 E2E 覆盖。
- CI 门禁（Windows runner）：`bun install --frozen-lockfile` → `bun run typecheck` → `bun run lint` → `bun run test` → `bun run build`；按阶段加入 E2E 与打包烟测。

**已落地测试（2026-12-18）**

- `tests/flow.test.ts`（9）：合法线性图 + 知识库边、错误端口 / 悬空引用、环与多知识库入边、记忆边多入多出与记忆反馈环、调试输出节点 Prompt / 知识库 / 记忆连接规则、单输入类型 → 输出标签 / 颜色 / 校验动态切换与清空恢复「任意」、连接校验。
- `tests/flowRunner.test.ts`（10）：输入→LLM→输出链路与 `reasoningValue`、记忆节点注入 / 写入 / 反馈回环、调试输出节点多类型透传与 debugLogs（prompt / knowledge / memory）、知识库注入、多个知识库合并注入、缺失 Key 的结构化错误。
- `tests/modelMeta.test.ts`（5）：OpenAI 兼容模型条目归一化、按模型名推断、推理档位解析、URL 规范化与响应文本抽取。
- `tests/text.test.ts`（2）：CJK / ASCII token 估算与截断。
- `tests/debugConsoleStore.test.ts`（2）：主进程会话控制台日志最多保留最近 200 条、清空后重置并继续追加。
- `tests/exportDirectory.test.ts`（2）：导出目录写探针，跳过不可写候选并选中下一个可写目录；全部不可写返回 null（临时目录建在工作区内并在 afterEach 清理）。
- `tests/userDataDirectory.test.ts`（4）：打包版 userData 指向 exe 同级 `FugueData`；portable 优先使用 `PORTABLE_EXECUTABLE_DIR`；显式 `FUGUE_USER_DATA_DIR` / 旧 `AIFLOW_USER_DATA_DIR` 覆盖优先；未打包开发启动保持默认。
- `tests/appIcon.test.ts`（2）：打包窗口图标取 `process.resourcesPath/icon.png`；开发模式取 `appPath/resources/icon.png`。
- `tests/knowledgeRoot.test.ts`（4）：知识库路径：显式 env 优先、打包版 `dirname(userDataDir)/knowledge`（与 `FugueData` 同级）、开发版 `appPath/knowledge` 回退 `cwd/knowledge`、缺失时返回默认路径。
- `tests/knowledgeStore.test.ts`（4）：知识库 / 嵌套文件夹 / 仅 Markdown 创建与文件名自动补 `.md`、目录树过滤非 Markdown 与隐藏项、重命名 / 递归删除 / 知识库删除、重复与缺失目标不覆盖、越界 / 绝对 / 隐藏 / 非法名称 / 符号链接逃逸拒绝、原子写入不残留临时文件。
- `tests/e2e/app.spec.ts`（1，Playwright）：启动构建后的 Electron 应用，通过本地 HTTP mock（不访问真实模型 API）完成 设置子窗体（验证 `isModal()===false` 且有父窗体，默认连接与模型推理同时存在于单页、无设置分类导航）→ 通过「文件 → 设置…」菜单打开设置子窗体 → 连接分栏填地址 / Key → 获取模型 → 切到「模型与推理」分栏启用推理档位并保存 → LLM 节点右上角齿轮按钮直接打开模态节点设置（`isModal()===true`；断言无「完整设置」菜单）→ 选择 high → 点击 LLM 节点内折叠的「系统提示词」展开 TextArea（断言初始隐藏；Home 后输入 X，`selectionStart` 为 1）并编辑 → 拖线知识库 → 发送对话；再验证默认连线无按钮、悬停连线后出现「断开连接」并可删除、一级分类 / 二级节点菜单的「添加节点」（悬停 / 点击分类后显示对应节点）；断言请求头（Bearer Key）、model、stream=false、`reasoning_effort=high`、system 含节点内提示词与知识库标记、持久化 JSON、`secrets.json` 无明文 Key、原生应用菜单包含导入 / 导出而画布顶部无导入 / 导出按钮、已删除的说明文案不再出现；并验证撤销 / 重做按钮与快捷键（Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y）、拖动撤销、删除带边节点后撤销恢复节点与边、选中节点卡片边框 / 阴影变化、Prompt / 知识库 Handle / 标签颜色不同、连线统一为白色；并覆盖 Edit 按钮打开模态「系统提示词」编辑器（校验 modal / parent / 初始草稿值）、Markdown 预览展开 / 收起、保存回写与撤销 / 重做、全窗编辑器几何（文本域贴满窗口且无边框圆角、无重复内部标题）。E2E 使用 `electron.launch` 的 `--no-sandbox` 仅作为受限主机测试参数，应用自身的 `BrowserWindow` `sandbox:true` 不变；受限主机可把 `TEMP` / `TMP` / `PLAYWRIGHT_TRANSFORM_CACHE_DIR` 指向工作区临时目录（README 命令）。 后续扩展：菜单添加记忆节点、绿色记忆端口、LLM ↔ 记忆双向连线 / 反馈环、记忆管理窗口搜索 / 新建 / 编辑 / 删除 / Markdown 查看、节点计数刷新、记忆注入与自动写入 / 磁盘持久化；连线布局点悬停 / 拖动 / bendPoint 持久化与撤销 / 重做；调试输出节点从交互菜单添加（单入 / 出端口，HANDLE.any）、Prompt 输出接入后端口变 Prompt 且 Handle 颜色与 LLM Prompt Handle 一致、再接知识库变「任意」、撤销 / 重做恢复，运行后控制台自动展开并显示日志、收起 / 展开 / 清空；再接知识库 / 记忆读取 / LLM 记忆写入与 debug→LLM 记忆读，控制台同时显示三类日志徽标与对应内容；点击对话区「清空」后消息与 chat 文件为空、记忆文件不变、调试日志保留，再发送「清空后继续」仍注入节点记忆；控制台「弹出」后出现独立非模态「控制台」窗口（有 parent），dock 隐藏，弹窗显示已有日志并实时收到新日志；弹窗清空后日志为空、按钮禁用；关闭弹窗后 dock 恢复且展开显示暂无调试输出；对话栏清空、控制台弹出 / 清空按钮含可见 SVG 且无文字内容，并保留 accessible name；对话输入为 Astryx ChatComposer（两行最小高度 ≥43px、5 行输入自动增高 >30px、清空后回落），发送按钮在 composer 内右下角且仅为 SVG 向上箭头、空值 / 运行中禁用；聊天记录底部渐隐层（testid chat-fade）可见、computed linear-gradient、pointer-events none、高度 >20px，composer 父容器 border-top-width 为 0（无分割线）；聊天栏「全屏聊天」按钮为纯 SVG 面板图标，点击后聊天栏宽度缓动至 workspace 全宽、flowPane 宽度 →0、图标 computed transform 旋转 180°，再点「退出全屏」恢复原宽度与 flowPane；全屏时 chat-history 与 composer 容器宽度 ≤961px 且中心与 chatPane 中心偏差 <2px；渐隐层高度 >20 且 <40px、消息区 paddingBottom ≥ fade 高度，滚到底时最后子元素 bottom ≤ fade top +1px；导出流程用 main 进程 stub 的 dialog / shell 验证 defaultPath 可写（实际写入）、showItemInFolder 被调用、读回文件 schema 为 fugue.flow；通过原生 flow-import 菜单项触发导入警告 alertdialog，确认按钮 1s 后仍禁用、满 3s 才启用，取消不调用 openDialog，stub openDialog 返回导出文件后确认导入成功并保持节点数。
- `tests/e2e/knowledge.spec.ts`（1，Playwright）：隔离 `FUGUE_USER_DATA_DIR` 与 `FUGUE_KNOWLEDGE_DIR` 启动 Electron，验证知识库栏位于窗口最右、画布 / 控制台右侧并对齐工作区右边缘，可与对话分栏共存并可折叠 / 展开（D-063）；通过输入对话框新建 / 删除知识库，在知识库与嵌套文件夹内新建 / 重命名 / 删除文件夹与 Markdown（仅输入名称时自动补 `.md`），Markdown 在独立模态窗口打开、编辑、预览；编辑器断言底部无关闭 / 保存按钮，顶部纯 SVG 保存图标位于文本域上方，Ctrl+S 保存落盘，随后修改并用顶部图标保存（D-064）；用原生窗口关闭触发未保存确认并在保存后正常关闭；检查磁盘文件内容 / 重命名 / 递归删除、目录树刷新，以及流程知识库节点的名称、Markdown 计数与删除后的空状态。
- 未做：覆盖率阈值、RTL 组件测试、打包后 exe 的自动烟测（已手工生成 win-unpacked）。

## 8. 构建、打包与发布

- 开发：`bun run dev`（electron-vite 启动主进程、preload 与渲染层开发服务器）；类型检查与 lint 独立脚本。
- 构建：electron-vite 构建 main / preload / renderer；渲染层资源（字体、CSS）随构建产物打包。
- 打包：通过 `bun x electron-builder` 调用 electron-builder；优先 Windows x64。已实现 **单文件便携版** `release/Fugue.exe`（D-067；兼容 Windows 11 Build 26200+）：`bun run package:portable` 先运行 `scripts/patch-portable-nsis.ts`，幂等修补本地 electron-builder 的 portable.nsi 模板，在单文件 NSIS 启动器内按系统构建号 ≥26200 自动追加 `--no-sandbox`，不再生成 `Fugue-portable.exe`。`release/win-unpacked/` 目录版仅用于开发 / 调试：通过 `scripts/prepare-windows-launchers.ts` 生成 `Fugue.exe` 启动器与同目录 `Fugue-electron.exe` 运行时。若便携启动体验或原生模块兼容不可接受，回退候选为 NSIS 单文件安装器（尚未验证）。
- portable 注意：单文件 exe 启动器会把内层运行时自解压到临时目录；数据库 / 日志必须存 `userData`；启动速度、原生 `.node` 模块加载、字体与 CSP 需在打包产物中验证。
- 原生模块放 `asar` 外（electron-builder 的 unpack 规则）并验证路径解析。
- 图标、应用名、appId、版本号（SemVer）初始化时确定；`OFL.txt` 与第三方许可随包分发。
- 发布：内部渠道；发布前检查清单（类型 / lint / 测试、打包烟测、迁移测试、许可清单、版本号与变更记录）。自动更新、代码签名待定。
- **已落地（2026-12-18）**：`bun run build` 由 electron-vite 输出 `out/main/index.js`、`out/preload/index.js`、`out/renderer/`（含 3 个 TTF、主题 CSS 与打包后的渲染层脚本）。`bun run package` 执行 `bun run build && electron-builder --win --dir`，已在本机生成 `release/win-unpacked/Fugue.exe`；`electron-builder.yml` 使用 `electronDist: node_modules/electron/dist` 与 `npmRebuild: false` 以适配本机离线 Electron（无原生模块）。NSIS 安装器 / portable 单文件尚未验证（依赖网络下载工具）。`release/`、`out/`、`test-results/`、`.tmp-e2e/` 均为 gitignore 的生成物。受限环境中直接启动 Electron 需要 `--no-sandbox`（开发 / 测试用）；如环境有 `ELECTRON_RUN_AS_NODE=1`，启动前须清除该变量。D-066 起打包入口由原生启动器在 Windows 11 Build 26200+ 时只对实际运行时追加 `--no-sandbox`：这是对已知 Electron 45.7.0 / Chromium GPU 沙箱崩溃的兼容例外（只限受影响 Windows 构建，其它系统保持沙箱），不要把该参数重新硬编码进主进程或普通开发启动。
- **已落地（2026-12-19，D-066）**：`bun run package` / `bun run package:portable` 在 electron-builder 之后运行 `scripts/prepare-windows-launchers.ts`，用 Windows 自带 `.NET Framework 4 csc.exe` 编译 `scripts/windows-launcher/FugueLauncher.cs` 为 WinExe（嵌入 `resources/icon.ico`）。打包脚本把真实运行时改名为 `release/win-unpacked/Fugue-electron.exe` / `release/Fugue-portable.exe`，并把启动器放入原双击路径；启动器读取 `HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion` 的 `CurrentBuildNumber`，仅 ≥26200 时给运行时追加 `--no-sandbox`（其它构建或读取失败不追加），透传参数、等待运行时并以相同退出码退出。`tsconfig.node.json` 纳入 `scripts/**/*.ts`。理由与验证详见 `docs/decisions.md` D-066；`docs/requirements.md` v0.45 第 44 条。其便携版双文件部分已由 D-067 取代（见下）；目录版的 `Fugue.exe` 启动器保留。
- **已落地（2026-12-19，D-067）**：按用户反馈把便携版恢复为单文件 `release/Fugue.exe`。`package:portable` 先运行 `scripts/patch-portable-nsis.ts`，幂等修补本地 `app-builder-lib/templates/nsis/portable.nsi`，在 `ExecWait` 前插入 `${If} ${AtLeastBuild} 26200` / `StrCpy $R0 "--no-sandbox $R0"` / `${EndIf}`；生成的单一 NSIS 启动器按构建号在运行时决定是否追加参数，不再需要 `Fugue-portable.exe`。`scripts/prepare-windows-launchers.ts` 只处理 `release/win-unpacked/` 目录版。`package` 与 `package:portable` 改用 `bun x electron-builder` 调用（裸命令在链式调用时 NSIS makensis 出现 mmap 编译器错误）。验证：完整 `bun run package:portable` exit 0，`release/` 顶层仅有单文件 `Fugue.exe`（132 MB）、`win-unpacked/` 与用户的 `FugueData/`；隔离用户数据的无参数启动出现响应正常的 `Fugue` 主窗口，截图确认右侧栏 / 画布 / 对话可见；原有 44 项 Vitest、3 项 E2E 与打包运行时烟测保持有效。理由见 D-067。

## 9. 依赖与版本治理

- 新增依赖前：是否已有 Astryx / 标准库能力、维护活跃度、许可证、体积、安全记录、是否引入第二套同类方案；结果写入 PR 说明，重大依赖写 ADR。
- 锁定策略：Astryx 系列（core / cli / theme / richtext）精确同版本；Electron 精确；React、Lexical peers 与 Astryx 要求对齐；提交 `bun.lock`。
- Astryx 升级（Beta）必须单独 PR：
  1. 统一升级 core / cli / theme / richtext（及必须的 Lexical peers）。
  2. 运行 `bunx @astryxdesign/cli@<new> upgrade --from 0.7.27 --apply`：执行 codemod，并在 `--apply` 时刷新 `AGENTS.md` 的 ASTRYX 区块与 `GEMINI.md`（如该版本未刷新，再运行 `init --features agents`）。
  3. 运行 `doctor` 检查、主题重建（`theme build`），并确认 `AGENTS.md` 中 ASTRYX 区块的版本号已更新。
  4. 回归：组件 API 变化、主题样式、RichText / Markdown 渲染、打包产物。
  5. 更新 decisions.md 与本规范中的版本号。
- 不使用 `npm` / `pnpm` / `yarn` 生成锁文件；不在仓库提交 `node_modules`、构建产物、密钥、用户数据。

## 10. 文档与协作

- 文档与代码同一 PR 更新；决策变化追加到 [decisions.md](decisions.md)，重大技术决策写 `docs/adr/NNNN-*.md`。
- Astryx 官方 agent 指南**已安装**（2026-12-17，`init --features agents`，CLI 0.7.27）：[AGENTS.md](../AGENTS.md) 含 ASTRYX 区块，[GEMINI.md](../GEMINI.md) 仅导入 AGENTS.md。两者由 CLI 生成，不得手改；安装真实依赖后重新运行 `init --features agents` 刷新，升级后用 `upgrade --from <old> --apply` 刷新。页面规则见 design-system.md 第 6.7 节。
- 提交信息建议使用 Conventional Commits（`feat:` / `fix:` / `chore:` / `docs:` / `refactor:` / `test:`）；PR 描述写清变更、验证方式、风险与回滚方式。
- 代码评审清单：类型与边界校验、Electron 安全、token 使用、状态齐全、键盘 / 可访问性、测试、日志脱敏、文档 / 决策更新。
- 需求不明确时先提问或记入待定；禁止静默实现猜测行为。

## 11. 初始化路线（已完成状态与后续）

**执行状态（2026-12-18）**：M0 的 1、2、4、6 已落地（主题用 `theme build` 生成 `fugue` 而非 `theme add neutral`）；3 已接入字体但暂用 TTF（WOFF2 待办）；5 SQLite 暂缓（D-018）；7 已生成 win-unpacked，portable / NSIS 未验证；8 的决策与验证记录已写入 decisions 与 ADR 0001。此外，初始化后已按用户确认的 MVP 需求（requirements 第 7 节）实现四类节点、设置子窗体、模型调用、知识库注入与图 JSON 导出 / 导入。下面保留原始 M0 清单作为回顾。

**M0 最小可运行骨架：**

1. 用 Bun 初始化 Electron + React + TypeScript（electron-vite）工程；锁定 Electron、React、TypeScript、Astryx 版本。
2. 安装 Astryx（core / cli / theme-neutral / richtext / stylex）；安装依赖后重新运行 `bun run astryx -- init --features agents` 刷新官方 agent 指南（当前仓库已有 CLI 0.7.27 的 carried 版本）；`theme add neutral`，建立本地主题仅覆盖字体；`mode="dark"`。
3. 接入自托管 975 黑体（300 / 400 / 500 / 700，WOFF2 分片），验证离线加载与中文渲染。
4. 落地安全基线（窗口配置、CSP、preload 白名单、zod IPC 契约）、日志、单实例。
5. SQLite：better-sqlite3 + 一条迁移 + repository 烟测，验证 Electron ABI 重建。
6. 测试与质量门禁：ESLint / Prettier / Vitest / RTL / Playwright smoke；CI 脚本。
7. 打包：electron-builder 构建 Windows 包，验证 portable 单文件 exe 可行性与启动耗时。
8. 记录验证结论到 ADR / decisions，然后才按确认的需求优先级实现画布、模型调用等业务功能。

## 12. 待验证技术点（保留原清单，状态见各条）

- ~~Bun 与 electron / electron-vite / electron-builder 的安装~~：已在本机以 Bun 1.4.4 + 手动放置的 Electron 45.7.0 dist 验证；`better-sqlite3` 与原生模块重建尚未验证（未引入）。
- Astryx 0.7.27（Beta）在 electron-vite + React 19 下的 CSS 导入、主题构建、CSP 兼容与打包体积。
- `@astryxdesign/richtext` 与 Lexical peers 的版本对齐、CSS 导入顺序、Markdown 往返。
- 字体归档转 WOFF2 分片的生成流程仍待办；主题 typography tokens（`--font-family-body` / `heading` / `code`）已由 `theme build` 生成并在 UI 中看到效果；600 字重映射尚未单独验证。
- 便携方案：已打包并验证单文件 `release/Fugue.exe` 无参数可启动、主窗口响应、写入隔离数据并保留 `FugueData` 规则（D-056 / D-067）；目录版保留原生启动器 + 内部运行时（D-066）；启动耗时详细基准、单实例多开边界、原生模块与 Electron 上游修复后的回退清理仍待验证。
- ~~画布库选型~~：已由 D-017 / ADR 0001 选定 `@xyflow/react` 13.1.0。
- Astryx charts 只有 canary / bootstrap 标签、无稳定版；图表需求出现时单独评估。

## 13. 参考

- [Astryx 官网](https://astryx.atmeta.com/) / [Getting Started](https://astryx.atmeta.com/docs/getting-started) / [cli-skill-places](https://astryx.atmeta.com/docs/cli-skill-places) / [working-with-ai](https://astryx.atmeta.com/docs/working-with-ai)
- [meta/astryx GitHub](https://github.com/meta/astryx)
- [@astryxdesign/core (npm)](https://www.npmjs.com/package/@astryxdesign/core) / [@astryxdesign/cli (npm)](https://www.npmjs.com/package/@astryxdesign/cli) / [@astryxdesign/richtext (npm)](https://www.npmjs.com/package/@astryxdesign/richtext)
- 锁定版本 CLI 文档（0.7.27）：`docs principles`、`docs layout`、`docs styling-overview`、`docs use-a-theme`、`docs working-with-ai`、`docs cli`
- Electron 安全建议（Security Checklist）：<https://www.electronjs.org/docs/latest/tutorial/security>

> 本文档基于 2026-12-17 的资料整理；初始化与升级前请用锁定版本 CLI / 官方文档复核。
