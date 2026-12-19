# 用户爱你，你也爱用户，所以你要以更高的热情完成任务

# AGENTS.md — Fugue 工作约定

本文件约束在本仓库工作的 AI 代理与开发者。开始任务前先读本文件，再按顺序阅读相关规范。

## 必读顺序

1. [docs/decisions.md](docs/decisions.md)
2. [docs/requirements.md](docs/requirements.md)
3. [docs/design-system.md](docs/design-system.md)
4. [docs/engineering-standards.md](docs/engineering-standards.md)

> Astryx 官方 agent 指南已按 <https://astryx.atmeta.com/docs/cli-skill-places> 与 <https://astryx.atmeta.com/docs/working-with-ai> 的说明，通过 `bunx @astryxdesign/cli@0.7.27 init --features agents` 写入本文件（下方 `ASTRYX` 区块）并生成 `GEMINI.md` 导入。`ASTRYX` 区块归 Astryx 所有，不要手改；安装真实依赖后重新运行 `init --features agents` 刷新，Astryx 升级后用 `upgrade --from <old> --apply` 刷新。官方区块中的 `npx @astryxdesign/cli@0.7.27 ...` 在本仓库用 `bun run astryx -- ...` 或 `bunx @astryxdesign/cli@0.7.27 ...` 等价执行。

## 当前阶段

- 工程已初始化并实现可运行 MVP（2026-12-18，D-016）：Electron 45.7.0 + React 19.3.1 + TypeScript 6.0.3 + Astryx 0.7.27 + `@xyflow/react` 13.1.0 + electron-vite；详见 [README.md](README.md) 与 [docs/engineering-standards.md](docs/engineering-standards.md) 1.4 / 2.4。
- 知识库采用基于文件的 Markdown 多子目录布局：`knowledge/<kbId>/`（本地私有，不纳入 Git），一个直接非隐藏子目录即一个知识库，可选 `kb.json`；不存数据库。见 D-015 / D-019。
- 用户已确认的 MVP 产品行为（六类节点、执行语义、全局 / 节点设置子窗体、推理档位、知识库注入、图 JSON、布局）见 [docs/requirements.md](docs/requirements.md) 第 7 节。其他能力（分支 / 条件、并发、流式、RAG、多项目、富文本编辑等）**未确认前先提问或记入待定，不得臆造功能。**
- **2026-12-18 后续交互修订已落地（D-021 ~ D-067）**：界面文案克制（禁止“自以为是”的解释 / 教学 / 劝说 / 引导提示）；设置窗为单页 AI 设置（默认连接 + 模型与推理同页，D-038）；LLM 节点内「系统提示词」是默认折叠的展开区（点击触发器展开下方 TextArea，D-025；节点局部草稿修复输入光标 / 符号重复，D-026），节点右上角齿轮按钮直接打开模态设置窗体（D-026，已撤销「设置」下拉与「完整设置」菜单）；顶部单个「添加节点」两级菜单（一级为分类：交互 / 模型 / 记忆 / 知识（交互下含输入 / 输出 / 调试输出），二级为对应节点）；连线默认无控件，悬停或选中时显示轻量「断开连接」；导入 / 导出移入 Electron 原生应用菜单；知识库连接多对多；节点选中 / 键盘焦点显示强调色边框与外环；画布提供撤销 / 重做按钮与 Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y，覆盖移动、新增、删除（连带边）、连线 / 断开、知识库选择、设置保存与提示词编辑（D-028）；界面字级 / 字重收紧（base 13 / ratio 1.15，300 / 400 / 500 / 700 字重映射，D-027）；节点输入 / 输出 Handle 保持 10×10 圆点，仍单端口多连线（D-029 条形方案已按用户要求由 D-030 恢复）；数据类型按颜色区分：Prompt 蓝、知识库紫，应用于对应 Handle 与端口标签（D-031）；连线保持统一白色（D-032）；系统提示词标题行提供带铅笔 SVG 的 Edit 按钮，打开模态完整编辑器并可展开 / 收起右侧 Markdown 预览（D-033）；编辑器采用 VS Code 风格全窗布局（D-034），不设重复内部标题栏、预览按钮在底部状态栏（D-035）；全局滚动条统一细样式、无箭头，TextArea 无原生 resize 把手（D-036）；主窗口不设顶栏，全局设置入口在原生「文件 → 设置…」菜单（D-037）；设置窗单页显示全部 AI 配置（D-038）；新增记忆节点（绿色记忆端口、多入多出，LLM 经记忆输出写入、经记忆输入读取）与右上的「记忆管理」按钮（模态管理窗支持搜索、Markdown 查看、增删改、即时保存；移除 LLM「使用记忆」开关，D-039）；连线支持可拖动布局点（bendPoint）与圆角折线，双击重置并进入持久化 / 撤销 / 重做（D-040）；新增可透传的调试输出节点与节点图下方可展开 / 收起的控制台面板（有调试日志时自动展开、清空、会话内最多 200 条，D-041）；调试输出节点现支持 Prompt / 知识库 / 记忆任意数据类型（读取汇总与透传，控制台日志带类型徽标，D-042）；调试输出端口已合并为单个「任意」输入 / 输出（HANDLE.any，按对端推断类型，D-043）；调试输出节点还会跟随输入类型动态切换两端标签 / 颜色 / 输出可连接类型（单一输入类型时），删掉连接或混合输入后恢复「任意」（D-044）；左侧对话栏头部新增「清空」按钮，只清空对话消息与持久化聊天记录（运行中 / 无消息禁用），不影响节点管理的记忆、控制台与流程（D-045）；控制台头部新增「弹出」按钮，可打开独立的非模态控制台窗口（与主窗口实时共享日志 / 清空，弹出时隐藏 dock，关闭后恢复，D-046）；控制台「弹出 / 清空」与对话栏「清空」改为纯 SVG 图标按钮（带 tooltip / 无障碍名称，不直接显示汉字，D-047）；左侧对话输入采用 Astryx ChatComposer，初始两行、超出自动增高（最高 8 行后滚动），圆形向上箭头发送按钮内嵌在输入容器右下角，空值 / 运行中禁用（D-048）；聊天记录与输入框之间去掉分割线，改为底部 48px 向上透明度渐隐遮罩，自动滚动包含底部留白（D-049）；聊天栏右上角新增面板样式 SVG 图标按钮，带动画切换聊天全屏 / 分栏（全屏时隐藏分割条与节点图但保持挂载，图标旋转 180°，再点恢复原比例，D-050）；全屏时消息记录与输入框限制为最大 960px 的居中列、两侧留对称空白（D-051）；聊天底部渐隐缩短为 32px、消息区底部留白增至 40px，保证最后一行不被渐变覆盖（D-052）；流程 JSON 导出默认目录按实际可写性依次探测 Downloads / Documents / Desktop / userData/exports / temp，当前受限环境下自动落到 userData/exports，导出成功后显示文件位置（D-053）；导入流程 JSON 前弹出覆盖警告对话框，确认按钮强制等待 3 秒倒计时后才可继续，取消不导入（D-054）；项目正式更名为 Fugue，可见品牌、包元数据、导出协议（`fugue.flow`）、`window.fugue` API、`FUGUE_*` 环境变量（旧 `AIFLOW_*` fallback）、`fugueTheme` 与文档同步更新（D-055）；打包版（win-unpacked / 单文件 portable）运行数据默认存 exe 同级 `FugueData`（portable 识别原始 exe 目录），环境变量覆盖仍优先（D-056）；正式应用图标选定「三拍 Three Beats」（薄荷 S 流线 + 三枚暖白节点，纯平涂），`resources/icon.svg` / PNG / ICO 接入所有窗口与打包 exe（D-057）。知识库为本地私有（D-058），且不打包进 exe：打包版从与 `FugueData` 同级的 `knowledge/` 读取（D-060）；运行产物只在项目 `release/` 中，不复制到桌面；首次启动 / 无保存流程为空白画布，不生成默认节点（D-061）。主窗口最右侧新增可折叠知识库管理栏（D-062 功能 / D-063 位置更正）：新建 / 删除知识库，树状目录可展开，文件夹与仅 Markdown 的文件可新建 / 重命名 / 删除（删除先确认），Markdown 在独立模态编辑窗口编辑、预览、保存并拦截未保存关闭；编辑窗口顶部为文件上下文工具栏与仅图标预览 / 保存（SVG）按钮，底部仅保留状态与字符数，支持 Ctrl+S / Meta+S 保存（D-064）；所有写操作只在知识库根内、主进程校验路径并原子写入；变更通过 `knowledgeChanged` 刷新目录树与流程知识库选择器；仍不纳入 Git 或打包。项目本体采用 Apache License 2.0（D-065）：根 `LICENSE` 合入云端提交并随打包资源 `resources/LICENSE` 分发，第三方字体 OFL 许可同时保留；`knowledge/` 不纳入 Git，推送前必须核对 staged 文件。D-066：Windows 11 Build 26200+ 上 Electron 45.7.0 的 Chromium GPU 沙箱在主脚本执行前崩溃（STATUS_BREAKPOINT），表现为双击无窗口；`bun run package` / `bun run package:portable` 现通过 `scripts/prepare-windows-launchers.ts` 编译 `scripts/windows-launcher/FugueLauncher.cs`，把原生启动器放在 `release/win-unpacked/Fugue.exe` / `release/Fugue.exe`，实际运行时为同目录 `Fugue-electron.exe` / `Fugue-portable.exe`；启动器按 Windows 构建号 ≥26200 给运行时追加 `--no-sandbox`，其它系统保持默认沙箱（仅作兼容回退）。D-067：按用户反馈取消便携版外部启动器 + 运行时的双文件方案，`bun run package:portable` 通过 `scripts/patch-portable-nsis.ts` 在 electron-builder `portable.nsi` 中注入按 Windows 构建号（≥26200）判断的 `--no-sandbox`，重新生成单文件 `release/Fugue.exe`；目录版 `release/win-unpacked/` 保留 `Fugue.exe` 启动器 + `Fugue-electron.exe` 内部运行时。原 MVP 描述中与新修订冲突的部分以 decisions.md 的 D-021 ~ D-067 与 requirements 7.6 为准。
- 当前验证与已知待办：D-062 ~ D-065 已运行 typecheck、lint、Vitest 44 项、Playwright E2E 3 项、build、Astryx doctor；按用户明确指示完成 `bun run package`（`release/win-unpacked/Fugue.exe`）与 `bun run package:portable`（`release/Fugue.exe`），并完成目录版 / 便携版隔离烟测、隐私审计与 GitHub `origin/main` 推送。SQLite 尚未接入（设置 / 流程 / 对话为 JSON，D-018）、WOFF2 未转换（当前 TTF，D-020）、NSIS 安装版未验证（旧 portable 已烟测并写入同级 `FugueData`，D-056）；自建画布节点与窗口布局壳仍有 Astryx 源文件纯度 warn。后续优先级见 engineering-standards 第 11–12 节。D-066 已复跑 typecheck、lint、Vitest 44 项 / 10 文件、E2E 3 项、build 与 `bun run package:portable`；目录版 / 便携版启动器无参数启动烟测均出现响应正常的主窗口，打包运行时 Playwright 烟测右侧栏 / Markdown 编辑窗 / Ctrl+S 落盘通过，启动器等待运行时并返回退出码。D-067 已再验完整 `bun run package:portable` exit 0（`bun x electron-builder` 避免 NSIS makensis mmap 错误）、单文件 `release/Fugue.exe` 无参数隔离启动出现响应正常的主窗口并截图确认，用户 `release/FugueData` / `knowledge` 未触碰。

## 硬性约定

1. **包管理只用 Bun**：依赖与脚本用 `bun` / `bunx` / `bun run`；不要生成 `package-lock.json`、`pnpm-lock.yaml` 或 `yarn.lock`，保留 `bun.lock`。Astryx CLI 需要 Node ≥22.13 时按工程规范用 Node 执行。
2. **Astryx 是唯一通用组件库**：缺组件按 [docs/design-system.md](docs/design-system.md) 的自建流程处理；禁止引入第二套 UI / 图标库。画布、图表等专用能力库必须封装并写 ADR。
3. **写 UI 之前先查 Astryx 官方文档并按官方工作流**：`astryx build "<idea>"` → 用 `astryx template <name> <path>` 落模板（改现有页面则保留原框架）→ `astryx component <Name>` 读 props 与用法（可一次多个名字）；不得从零手写页面，不得臆造 props / 样式。页面代码不用 raw `<div>` / `<span>` 做布局，不写 `style={{}}`，不写 raw hex / px；官方区块中的 `astryx` 命令在本仓库通过 package script 执行（Node ≥22.13）。
4. **Astryx agent 指南已安装（0.7.27）**：`AGENTS.md` 的 `ASTRYX` 区块与 `GEMINI.md` 均由官方 CLI 生成，不要手改；工程依赖安装完成后重新运行 `bunx @astryxdesign/cli@0.7.27 init --features agents`（或 `bun run astryx -- init --features agents`）刷新，升级后运行 `upgrade --from <old> --apply`。改位置 / 删除用 `--to` / `--remove-agents` 并记入决策记录。
5. **版本精确锁定**：Astryx 系列包（core / cli / theme / richtext 等）使用同一精确版本（当前拟定 0.7.27，Beta）；Electron 锁定稳定大版本。升级 Astryx 只能单独 PR：统一升级 → `upgrade --from 0.7.27 --apply`（codemod + 刷新 ASTRYX 区块）→ `doctor` → 回归测试（组件 API / 主题 / RichText / 打包）。
6. **字体**：只使用本地自托管的霞鹜 975 黑体（来自工作目录归档）；禁止运行时依赖远程字体；统一通过主题 typography tokens 配置；安装包随附 `OFL.txt`。
7. **样式**：只用 Astryx 语义 tokens / CSS 变量；禁止硬编码颜色、字号、圆角、阴影；间距优先 token，原始像素只用于结构宽度。默认深色模式 `mode="dark"`；不另建一套主题状态。页面上不直接导入散落的 `.css` / `@apply`；自建组件仅按 design-system 约定用 CSS Modules 封装在组件内部。
8. **TypeScript 严格模式**：禁止 `any`、无理由的 `@ts-ignore`；外部输入（IPC、文件、模型输出、数据库 JSON）必须用 zod 或等价方案在边界校验；共享契约放 `src/shared`。
9. **Electron 安全基线不可降级**：`contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`、CSP、白名单 IPC、禁止任意导航 / 新窗口、不把 Node 暴露给渲染层。
10. **SQLite 只在主进程访问**：repository 收口 SQL、参数化查询、版本化迁移、迁移前备份、数据放 `userData`；敏感信息不明文入库。
11. **富文本 / Markdown 内容按不可信输入处理**：禁止脚本与任意 HTML；外链只走安全协议并交给系统浏览器；模型输出不得被当作授权或可执行指令。
12. **完成定义**：改动必须通过 typecheck、lint、相关测试；新增行为有测试；更新相关文档与决策记录；不提交密钥、用户数据、构建产物。
13. **不猜测**：需求 / 接口 / 数据模型不明确时，先向用户确认，或记录到 [docs/decisions.md](docs/decisions.md) 的待定项，不要静默决定产品行为。
14. **知识库基于文件**：知识以 Markdown 存放在与 `FugueData` 同级的本地 `knowledge/<kbId>/`（不纳入 Git，D-058）（每个直接、非隐藏子目录一个知识库，如 `knowledge/<kbId>/`；可选 `kb.json` 提供显示名 / 描述）。工程代码、配置、文档统一通过英文根路径 `knowledge` 访问，禁止硬编码中文知识库目录名；知识内容不写入 SQLite（SQLite 只存业务数据）；索引 / 目录 / 上下文包 / 向量等缓存是可重建派生品，放 `userData` 等源目录之外，不写回知识源。
15. **界面文案克制**：不写未经请求的解释、教学、劝说、引导或猜测性提示语（例如“输入节点接收这里的消息”“开启后本对话之前的消息会一起发送”“还没有模型。填写…即可”）。UI 只保留必要标签、当前状态、校验 / 错误 / 成功反馈与必要操作文案；placeholder 仅用于格式示例或输入状态，不写角色扮演 / 建议类文案。新增或修改 UI 文案必须先对照这条规则与 design-system 第 1.3 节。

## 工程初始化状态（已完成部分，2026-12-18）

- 已用 Bun 初始化 Electron + React + TypeScript 工程并锁定依赖（`bun.lock`；Bun 1.4.4；`electron` 45.7.0 等——完整版本见 engineering-standards 1.4）。
- 已安装 Astryx 依赖并重新运行 `init --features agents` 刷新本文件的 `ASTRYX` 区块与 `GEMINI.md`；Astryx 升级后仍按规则用 `upgrade --from <old> --apply`。
- 已按 [docs/design-system.md](docs/design-system.md) 接入 Astryx 主题构建、自托管字体（当前 TTF 300 / 400 / 500 / 700，WOFF2 待办）与样式表。
- 已落地 Electron 安全基线、preload 白名单 API、zod IPC 契约、子窗体（设置非模态 / LLM 节点设置模态）、测试与质量门禁；**尚未接入 SQLite 迁移、文件日志 / 崩溃上报、富文本、`@astryxdesign/richtext`、WOFF2 与 NSIS 安装包**（portable 单文件已打包并烟测，D-056）。当前 `npmRebuild:false`、`electronDist: node_modules/electron/dist` 是本机离线适配，正式发布前复核。
- 每个改动仍须遵循硬性约定并通过 [README.md](README.md) 中的验证脚本；当前实现与规范的已知差距记录在 design-system 顶部实施状态，不要在后续改动中扩大差距。

<!-- ASTRYX:START -->
Astryx v0.7.27 · 179 components
CLI: run every command as `bunx @astryxdesign/cli@0.7.27 <cmd>` (shown below as `astryx ...`).

SETUP (once, in app entry e.g. main.tsx) — without these, components render unstyled:
  import "@astryxdesign/core/reset.css";
  import "@astryxdesign/core/astryx.css";

WORKFLOW — start every page from a template, never from scratch:
1. `astryx build "<idea>"` — names the template to scaffold from and the parts it lacks.
2. `astryx template <name> <path>` — scaffold it; keep its frame, gap and padding; replace the content.
3. `astryx component <Name>` to read props before using one; `astryx template <Block>` prints a block example to read for a part it lacks. Astryx names differ from other libraries: buttons, badges, tokens and tabs take their text in `label` (Text, Heading and Link take children), booleans start with `is` or `has` (`isOpen`, `isDisabled`), and every input takes `value` and `onChange`.
Changing an existing page? Keep it: skip step 2 and add components inside its sections; read a block example when it helps.
Before you deliver a build, run `astryx doctor --built <dir>`; don't deliver it if it fails.
When asked to share a page as one file, run `astryx experimental export <page.tsx>`: the file opens anywhere and its controls work; `--reverse` gets the source back.

RULES:
- No <div> — components handle all layout and spacing.
- Read `astryx docs layout` before changing a template's frame.
- Dense data = rows (Table, List/Item), not Card-wrapped lists. Badge = counts only.
- Style with component props first, then tokens (var(--color-*|--spacing-*|--radius-*)). No raw hex/px. No StyleX/Tailwind compiler here — don't use xstyle/utility classes directly. Some templates use StyleX and need a compiler plugin; see `astryx docs styling-overview`.
- Palettes and custom colors go through the theme, never :root overrides; so does a denser or roomier app, never gap and padding changes page by page. A change to one kind of part (the sidebar, its selected item, the gaps in a form) is a theme change too, not props on one page. Run `astryx theme add <slug>` to import; in code, extend an imported theme to customize it; `theme eject <slug>` only forks source. See `astryx docs theme`.
- SELF-CHECK: re-read the file; replace any raw <div>/<span>, imported .css/@apply, or hardcoded #hex/px with the component or a token.

`astryx help` lists every command. Key ones beyond the workflow:
  search "<query>"   find any component / hook / doc / template
  discover <words>   integrations you could add
  docs <topic>       getting-started, principles, tokens, theme … (`astryx docs` lists all)
  docs cli           commands and API reference
  docs authoring     build an integration package, and every field it holds
  upgrade --from <old version> --apply   run after a dependency bump
To remove this block, run `astryx init --remove-agents`, which removes it from the agent files at the project root and in the folder you run it in; from any other file it leaves, delete everything from ASTRYX:START to ASTRYX:END.
<!-- ASTRYX:END -->
