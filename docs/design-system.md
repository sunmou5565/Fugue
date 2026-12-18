# Fugue 设计系统与 UI 规范

- 版本：0.2（2026-12-18）
- 适用范围：`src/renderer` 下所有界面代码与后续新增 UI 功能
- 依据：Astryx 0.7.27 官方文档（`principles`、`layout`、`styling-overview`、`styling`、`styling-libraries/css-and-stylex`、`styling-libraries/non-css-processing`、`typography/font-setup`、`use-a-theme`、`working-with-ai`）及 `@astryxdesign/richtext` 0.7.27 README
- 状态标记：`已确认` / `暂定` / `建议` / `待定`
- 相关文档：[requirements.md](requirements.md)、[engineering-standards.md](engineering-standards.md)、[decisions.md](decisions.md)

> **实施状态（2026-12-18，D-016 / D-020 / D-027）**：Astryx Theme、本地主题构建、自托管字体和主要 UI 已落地。当前 `<Theme theme={fugueTheme} mode="dark">`（`src/renderer/src/main.tsx`）；导入顺序为 `@astryxdesign/core/reset.css` → `@astryxdesign/core/astryx.css` → `./theme/fugueTheme.css` → `./styles/fonts.css` → `./styles/global.css`。主题源为 `theme-src/fugueTheme.ts`（继承 `theme-neutral`，覆写 typography 与字重 tokens），由 `bun run theme:build` 生成 `src/renderer/src/theme/`：`fugue.js` / `fugueTheme.css` 及类型声明；不手改生成物。字体**当前为 TTF** 300 / 400 / 500 / 700，位于 `src/renderer/src/assets/fonts/lxgw975hei/`；WOFF2 分片仍为待办。画布用 `@xyflow/react` 13.1.0（ADR 0001）。MVP 的窗口壳 / 画布节点为自建 feature 组件，使用 CSS Modules + Astryx tokens，并含原生 `div` / `span`、少量内联宽度（对话比例、动态位置）及自建 SVG 图标；这是本轮的已知规则差距，`astryx doctor --built .` 为 0 fail、2 warn（Astryx 源文件纯度建议与 PATH 同名命令），尚未达到本文件第 14 节的完全纯 Astryx 自评。后续应优先把布局壳迁移到 Astryx 布局组件 / 主题图标体系。
>
> **2026-12-18 后续修订（D-021 ~ D-055）**：全界面清除了未经请求的解释 / 引导文案，新增文案须遵守 1.3；设置窗为单页 AI 设置（默认连接 + 模型与推理两卡片同页滚动，无分类导航，D-038）；LLM 节点内的系统提示词使用 Astryx `Collapsible` 默认折叠的展开区（触发器「系统提示词」，展开后为 `TextArea`，D-025），输入使用节点局部草稿修复光标 / 符号重复（D-026）；节点右上角为齿轮 `IconButton`，点击直接打开模态节点设置子窗体（D-026，已移除下拉菜单与「完整设置」项）；顶部「添加节点」为 Astryx `DropdownMenu` 的两级菜单（一级分类：交互 / 模型 / 记忆 / 知识，二级为对应节点）；连线默认无按钮，悬停或选中时在连线上方显示轻量的 Astryx `IconButton`「断开连接」（D-024）；导入 / 导出移到原生应用菜单；知识库连接为多对多；节点被选中或获得键盘焦点时显示强调色边框与外环（D-028）；画布左上角提供撤销 / 重做按钮与快捷键（D-028）；节点输入 / 输出 Handle 保持 10×10 圆点（单端口仍可多连线；D-029 条形方案已由 D-030 恢复）；Prompt 与知识库两类数据分别使用蓝 / 紫数据色，仅应用于 Handle 与端口标签（D-031）；连线保持统一白色（D-032）；LLM 节点系统提示词标题行提供带铅笔 SVG 的 Edit 按钮，使用 Astryx `useCollapsible` 自定义头部并打开模态「系统提示词」编辑器，右侧 Markdown 预览可展开 / 收起（D-033）；编辑器为 VS Code 风格全窗布局（无边框圆角全宽 TextArea、等宽字体、底部状态栏，D-034）；不设重复的内部标题栏，预览按钮在底部状态栏，编辑区从原生标题栏下方直接铺满（D-035）；全局滚动条统一细样式、无箭头、透明轨道，TextArea 取消原生 resize 把手（D-036）；主窗口不设顶栏，全局设置入口在原生「文件 → 设置…」菜单（D-037）；全局 AI 设置为单页滚动布局，不设左侧分类导航（D-038）；新增记忆节点（绿色记忆端口、多入多出、节点右上角记忆管理按钮）与模态记忆管理窗口（搜索列表 + Markdown 查看 + 增删改查，D-039）；连线支持可拖动布局点与圆角折线（悬停 / 选中显示、双击重置、持久化并进入撤销，D-040）；新增可透传的调试输出节点（Prompt 进出 + 调试日志）和节点图下方可展开 / 收起的控制台面板（自动展开 / 清空 / 会话内日志，D-041）；调试输出节点支持 Prompt / 知识库 / 记忆三种数据类型（端口形态由 D-042 的六端口改为 D-043 的单输入 / 单输出「任意」端口，保留透传与控制台类型徽标）；单输入类型时调试节点标签 / Handle 颜色 / 输出校验跟随该类型，删掉连接或混合输入恢复中性「任意」（D-044）；左侧对话栏头部增加轻量「清空」操作，仅清理对话，不触碰节点记忆与控制台（D-045）；控制台头部提供「弹出」，可在独立非模态窗口查看同一份实时日志，弹出期间 dock 隐藏、关闭后恢复（D-046）；控制台弹出 / 清空与对话栏清空使用纯 SVG 图标按钮（D-047）；对话输入采用 Astryx ChatComposer / ChatComposerInput，初始两行、超出自动增高至 8 行后滚动，圆形向上箭头发送按钮内嵌于输入容器右下角（D-048）；聊天记录与输入框之间不设分割线，底部以 48px 向上透明度渐隐过渡到输入区背景（D-049）；聊天栏右上角增加面板样式图标按钮，带动画切换聊天全屏 / 分栏（D-050）；全屏时消息记录与输入框成为最大 960px 的居中列（D-051）。全局字级 / 字重收紧为 base 13、ratio 1.15，标题 medium，normal→300 / medium→400 / semibold→500 / bold→700，节点标题与折叠触发器 normal（D-027）。
>
> **2026-12-18 知识库管理修订（D-062）**：主窗口采用「最左知识库栏（默认 292px，可折叠为图标轨）+ 对话 + 分割条 + 画布」布局，聊天全屏时隐藏知识库栏以保持原全屏语义；知识库与文件夹使用 Astryx `TreeList`（紧凑密度、连接线、整行展开），每行操作为 `DropdownMenu`，行操作按钮在悬停 / 聚焦 / 选中时显示；命名、重命名与删除确认使用 `Dialog`，不允许未经确认删除或覆盖；仅暴露 Markdown 创建入口（自动补 `.md`）。Markdown 编辑器为独立模态 Electron 子窗口：沿用提示词编辑器的全窗 `TextArea` + 可选右侧 `Markdown` 预览 + 底部状态栏（路径、未保存 / 已保存、字符数、预览 / 关闭 / 保存），不重复原生窗口标题；未保存关闭先弹确认。图标继续用自建 `Icons.tsx` 的内联 SVG，不引入其他图标库。
>
> **2026-12-18 知识库栏位置更正（D-063）**：用户明确更正知识库管理栏在右侧。最终布局为「对话 + 分割条 + 画布 / 控制台 + 知识库栏」：知识库栏固定在工作区最右（默认 292px，可折叠为 40px 图标轨），左边界以 `border-left` 分隔；对话分栏比例仍按不含知识库栏的主区域计算；聊天全屏时隐藏知识库栏并保持原全屏语义。折叠 / 展开按钮使用与右侧面板一致的 `PanelIcon`，不再使用左侧面板图标。其余 D-062 的组件、风格与交互规范不变。
>
> **2026-12-18 Markdown 编辑器外观与快捷键修订（D-064）**：编辑子窗不再重复原生窗口标题，改为顶部单行文件上下文工具栏：左侧 `FileTextIcon` + 当前文件名（`Text weight="medium"`）+ 知识库 / 文件夹路径（`Text type="supporting"`，窄宽时省略并带 tooltip），右侧仅保留 `IconButton`：预览切换（`EyeIcon`，选中变 secondary）与主操作保存（`SaveIcon` 软盘 SVG、`variant="primary"`、`label="保存"`、`tooltip="保存 (Ctrl+S)"`，无可见文字）；底部状态栏去掉全部按钮，只留保存状态字（未修改 / 未保存 / 正在保存… / 已保存）和字符数。工具栏与状态栏均使用语义 token、细边框与紧凑高度，不使用常驻说明文案；Ctrl+S / Meta+S 在窗口任意焦点触发保存并阻止默认行为。原生窗口关闭控件仍负责关闭，脏数据时沿用 `Dialog` 确认。

## 1. 设计原则

项目目标：**简洁、干净、功能优先**。可执行的含义：

- 每个界面只服务明确任务；先保证主流程，不添加装饰性模块。
- 先定布局框架和区域预算，再填内容；避免“卡片套卡片”。
- 优先复用 Astryx；自建只做 Astryx 没有的领域能力，并遵循同样的 token、组合、键盘与可访问性约定。
- 任何视觉决定必须落到语义 token；不写死颜色 / 字号 / 间距，除非是结构性尺寸（面板宽度、最小窗口等）。
- 中文优先、桌面密度、键盘优先；所有异步与错误状态可见、可恢复。

### 1.1 Astryx 官方规则（必须遵守）

依据官方 `docs principles`：

- **组件优先于原生元素**：Astryx 覆盖的能力先用组件。
- **语义 token 优先于硬编码值**：应用代码不绑定具体颜色 / 尺寸，让主题与深浅色自动生效。
- **主题无关代码**；开放内部结构，先组合，不轻易 fork / swizzle。
- **页面布局 frame-first**：先选壳（`AppShell` / `Layout`）与区域，再写内容。
- **密集数据用行**（`Table`、`List` / `Item`）；`Card` 只用于自包含 widget 或明确边界；设置分组用 `Section`。
- **表单输入受控**（`value` + `onChange`）。
- **导航用 `useLinkComponent()` / `LinkProvider`**，不直接写 `<a>`。
- 不做官方反模式：原生元素内联样式、硬编码颜色 / 间距、用 `Card` 包裹所有内容、把 `Badge` 当装饰、臆造组件 props。

### 1.2 禁止事项

- 硬编码颜色（如 `#fff`）与硬编码间距（如 `16px`）；必须使用 `var(--color-*)` / spacing token（结构尺寸除外）。
- 建立第二套主题 / 深色状态，与 Astryx `Theme` 不一致。
- 引入第二套通用 UI 库、图标库或并行主题色板。
- 不查文档自行给 Astryx 组件加不存在的 props。
- 为“可能以后需要”预埋半成品 UI 或未确认功能。

### 1.3 文案克制（2026-12-18 用户确认，D-021，硬性）

- **不写“自以为是”的提示**：不写未经请求的解释、教学、劝说、指导、建议或猜测性文案。界面只保留必要标签、当前状态、校验 / 错误 / 成功反馈和必要操作文案。
- 不采用的做法（已在 MVP 删除）：窗口副标题、区块说明、开关 / 选择器的 `description`、节点内解释性正文、空状态教学句（如“还没有模型。填写地址后点击…即可”）、角色扮演式 placeholder（如“你是一名严谨的助手…”）、获取成功后的“请在下方确认或修改”等。
- 允许：字段标签、状态（运行中 / 已完成 / 运行失败）、事实性校验 / 错误 / 告警（如“尚未配置全局默认模型”“知识库内容超出模型上下文窗口，已截断注入内容”）、字段格式示例或输入状态 placeholder（如 `https://api.openai.com/v1`、`输入 API Key`、`已保存（留空保持不变）`）、可访问名称和 tooltip（“断开连接”等）。
- 文案短、直接、事实性；不复述显而易见的操作，不替用户下结论，不主动给建议。示例：用“已从 … 获取 N 个模型”，不用“接口未提供的上下文窗口与推理档位会按模型名推断，请…”。
- 代码评审时把此条与第 14 节 DoD 一起检查；新增 `description` / 长文案 / 说明性 placeholder 必须有明确必要理由。

### 1.4 窗口标题与 chrome（2026-12-18 用户确认，D-035，硬性）

- **原生窗口标题栏已表达的标题，内容区不得再重复一套**：Electron 子窗体在原生标题栏显示「系统提示词」「LLM 节点设置」等窗口标题后，页面内部不再绘制同名标题栏、标签栏或大标题；不要再出现“原生标题栏 + 内部同名标题”的重复 chrome。
- 内部标题 / 工具栏只有在表达**额外信息**时才有理由存在（例如与窗口标题不同的文档名、路径或上下文）；不要用装饰性大标题、窗口内 header 重复窗口名。
- **窗口 chrome 最少化**：标题交给原生窗口标题栏；页面内部只保留确有必要的工具、状态与操作。全局设置等应用级入口优先放原生 Menu，不为单个图标保留整条顶栏（D-037：主窗口移除顶栏，设置并入「文件 → 设置…」）。编辑类窗口（如系统提示词编辑器）的内容区应直接铺到窗口边缘 / 原生标题栏下方，不套一层大卡片、外边距或重复的标题区域；操作按钮与状态信息可合并到底部状态栏等紧凑位置。
- **检查方式**：新增或修改 Electron 子窗口时，对照实际窗口截图检查——原生标题栏 + 页面内容放在一起看，确认没有重复的窗口名、没有为了装饰而同义重复的 header；不要把“页面截图里看不到原生标题栏”误当成页面内可以再放一遍标题。
- 参考实现（D-035）：系统提示词编辑器只保留原生窗口标题「系统提示词」；页面内无 heading，TextArea 从窗口内容顶部开始铺到底部状态栏；「Markdown 预览」/「取消」/「保存」与字符计数都在底部状态栏。E2E 已断言窗口标题存在、页面无 heading、TextArea 贴满窗口。

## 2. Astryx 基线、初始化与升级

### 2.1 版本（已锁定，2026-12-18）

| 包 | 版本 | 说明 |
| --- | --- | --- |
| `@astryxdesign/core` | 0.7.27（精确） | 2026-12-17 npm latest；Beta |
| `@astryxdesign/cli` | 0.7.27（精确，devDependency） | 与 core 同版本；要求 Node ≥22.13.0 |
| `@astryxdesign/theme-neutral` | 0.7.27（精确） | 暂定基底主题 |
| `@astryxdesign/richtext` | 0.7.27（精确，**规划 / 尚未安装**） | Lexical 富文本；peer 要求 core 0.7.27；MVP 无富文本编辑 |
| `@stylexjs/stylex` | 0.19.2（精确） | Astryx peer 依赖；即使只用 CSS Modules 也已安装 |
| `react` / `react-dom` | 19.3.1（精确） | Astryx peer ≥19 |

- 所有 Astryx 包保持同一版本；以 `bun.lock` 提交锁定。
- 本规范基于 2026-12-17 的 npm 信息与 CLI 0.7.27 文档；初始化前重新核对版本并按需更新本表。
- Astryx 处于 Beta：升级只能单独 PR，统一升级后用 `upgrade --from <old> --apply` 运行 codemod 并刷新 agent 指南（必要时再运行 `init --features agents`），然后 `doctor` 检查与关键界面回归（组件 API / 样式 / 主题 / RichText 与 Lexical peers）。详见 [engineering-standards.md](engineering-standards.md) 第 9 节。

### 2.2 初始化顺序（工程启动时执行）

1. 用 Bun 安装依赖（见 engineering-standards.md）。
2. **已完成（2026-12-17）**：已按 <https://astryx.atmeta.com/docs/cli-skill-places> 与 <https://astryx.atmeta.com/docs/working-with-ai> 的约定，运行 `bunx @astryxdesign/cli@0.7.27 init --features agents`：官方指南写入 `AGENTS.md` 的 `ASTRYX` 区块（与项目约定共存），并生成 `GEMINI.md` 导入。注意：这是工程依赖尚未安装时的“carried”版本；工程初始化并安装 Astryx 依赖后必须再次运行 `init --features agents`，基于已安装项目刷新指南。不要手改 `ASTRYX` 区块；改位置 / 删除用 `--to` / `--remove-agents` 并记入决策。
3. 运行 `theme add neutral`（暂定）生成 `astryx-themes` 模块；应用根用生成模块接线，不手改生成文件。
4. 用本地 `defineTheme` 扩展主题，先只覆盖 typography（字体），后续主题设计再扩展颜色等。生产使用 built 输出 + `theme.css`；本地主题修改期间用 `theme build --watch`。
5. 全局样式导入顺序按官方 `styling-overview`：`reset.css` → `astryx.css` → `richtext.css`（如使用）→ 主题 CSS → 本地字体 CSS。**不引入** `theme-neutral/fonts.css` 的 Figtree（我们使用 975 黑体，自托管 CSS 代替）。
6. 根节点：`<Theme theme={...} mode="dark">`，页面外壳用 `AppShell`；应用内链接用 `LinkProvider`；国际化接 Astryx `InternationalizationProvider` 并加载 `zh-CN` locale（API 以 0.7.27 文档为准）。

> **实际落地差异（2026-12-18）**：未运行 `theme add neutral`；用 `theme build theme-src/fugueTheme.ts --out src/renderer/src/theme/fugueTheme.css` 生成 built 主题并在 `main.tsx` 导入 `theme/fugue.js` 与 `theme/fugueTheme.css`。未接入 `LinkProvider` / `InternationalizationProvider`（当前中文硬编码），未使用 `AppShell`（主窗体 / 设置窗体使用自建 CSS Modules 壳，顶栏 / 分栏由 MainWindow 管理）。本地主题只覆写 typography；颜色、圆角、间距继承 neutral。`docs/_tmp_astryx/` 研究资料已于初始化后清除。

### 2.3 写 UI 前必须阅读 / 使用的官方资料

- 先读 `AGENTS.md` 的 `ASTRYX` 区块（由 `init --features agents` 生成；`GEMINI.md` 只是导入它）。
- **官方 3 步工作流**（见 <https://astryx.atmeta.com/docs/working-with-ai>）：1）`astryx build "<idea>"` 选最接近的模板并列出缺失部件；2）`astryx template <name> <path>` 落模板，保留 frame / gap / padding 并替换内容（改现有页面则跳过此步、保留原结构）；3）`astryx component <Name>` 读 import / 用法 / props（可一次传多个组件名）。**页面不得从零手写。**
- CLI 输出控制：`--detail brief` 一行签名、`--detail full` 完整文档、`--dense` 短文本；`astryx search "<query>"` 可查组件 / hook / 文档 / 模板。
- 组件 / API：`bunx @astryxdesign/cli@0.7.27 component <Name>`（props、变体、示例、最佳实践）；可先 `component --list`。
- 页面 / 模板：`bunx @astryxdesign/cli@0.7.27 build "<页面描述>"` 与 `template <name>`。
- 规范：`docs principles`、`docs layout`、`docs styling-overview`、`docs styling`、`docs styling-libraries/css-and-stylex`、`docs tokens`、`docs typography`、`docs use-a-theme`。
- 自检：`bunx @astryxdesign/cli@0.7.27 doctor --built .`；能力缺口可运行 `gap-report`。
- 项目内 CLI 脚本用 Node 执行（Astryx CLI 要求 Node ≥22.13），模板：
  `"astryx": "node node_modules/@astryxdesign/cli/clients/cli/bin/astryx.mjs"`，
  然后 `bun run astryx -- component Button`。
- MCP（`astryx mcp`）仅在 AI 工具无法运行 CLI 时考虑；当前项目的代理可直接运行 CLI，不额外配置 MCP。

## 3. 样式方案（暂定：CSS Modules + CSS 变量）

Astryx 预编译 CSS，不需要 StyleX 构建插件；官方记录了 Plain CSS / CSS Modules 配合 token 变量的路径（`styling-libraries/css-and-stylex`）。本项目：

- 本地组件样式写在 `*.module.css`；取值来自 Astryx CSS 变量，例如 `var(--color-background-surface)`、`var(--color-text-primary)`、`var(--color-border)`、`var(--radius-container)`、`var(--spacing-4)`。
- 普通 DOM 样式使用 CSS 变量；只有无法消费 CSS 变量的 JS 场景（Canvas / SVG 属性需要字符串、图表配置、颜色计算）才使用 `resolveThemeTokens()` / `resolveThemeToken()` 或 `useTheme()` 取当前主题与模式下的 token 值。
- **默认不启用 StyleX 编译器、不引入 Tailwind、不使用 `xstyle`**（它只接受 `stylex.create()` 生成的样式，需要 StyleX 编译插件）。如确需 `xstyle` 或 `swizzle`：先写 ADR，并按官方文档接入 `@stylexjs/unplugin`（Vite）等编译方案。
- 不混用多套样式方案；不复制第二份主题色板。Sass 变量不能用于主题值（编译期固定，不能随主题切换）。
- 全局 CSS 只保留：Astryx 样式导入、字体 `@font-face`、极少量不可归组的基础规则；业务样式进 CSS Modules 或主题。
- 禁止对 Astryx 组件写页面级覆盖选择器；全站外观调整用 `defineTheme` 组件覆盖；局部差异用官方 props / `className` 并说明原因。
- 不要用 `style` 传主题值；只有第三方库必须接收对象形式的动态值时才用 token 解析结果。

## 4. 主题与颜色

- **默认深色（已确认）**：根 `<Theme>` 传 `mode="dark"`。`mode` 可选 `'system' | 'light' | 'dark'`，只在根 `Theme` 设置，不另造主题状态。
- **初始基底主题（暂定）**：`theme-neutral`（中性、克制，适合功能优先的内部工具）。Astryx 另有 butter / chocolate / gothic / matcha / stone / y2k 内置主题。最终主题后续决定；切换用 CLI `theme add` / `theme use`，不手改生成模块。
- 主题最终确定后，通过 `defineTheme({extends: ...})` 统一管理颜色、字体、组件覆盖；生产走 built 输出（不要用 runtime source 主题）。不要独立造第二套 dark mode provider；`Theme` 会同步 `data-theme` 与 `data-astryx-theme`。
- 颜色只用语义 token（背景、表面、文字、边框、强调、状态、数据可视化）；原始色值只允许出现在主题定义 / 调色板定义中。
- 状态（成功 / 失败 / 警告 / 运行中 / 等待）用语义状态色 + 图标 / 文字，不单靠颜色；Astryx 组件用 `StatusDot` / `Token` / `Banner`，`Badge` 仅用于计数或枚举状态。
- 画布 / 第三方库需要颜色时，统一从 token 解析（见第 7 节），不复制 hex；主题或模式变化时更新。
- 深色是当前默认，但所有自建组件只依赖 token，保证未来切浅色 / 换主题无需改组件。

## 5. 字体与排版

### 5.1 字体来源（已确认）

- 使用工作目录归档中的 **LXGW 975 Hei SC（霞鹜 975 黑体）**。
- 已核对：仅简体 SC；5 个静态字重 200W / 300W / 400W / 500W / 700W；SIL OFL 1.1。
- 上游 README 声明项目已停止维护；用户确认坚持使用。已知风险：不再更新；仅 SC；缺失字形回退系统字体。
- 许可：随应用分发需附 `OFL.txt` 与版权声明；保留字体名与 OFL 中的保留名称约定；不单独售卖字体；格式转换 / 子集化按 OFL 与上游 README 的说明执行。许可文本放 `licenses/`，并在“关于 / 第三方许可”页展示。

### 5.2 自托管与打包

- **运行时不依赖远程字体**。不把 `@import url("https://fontsapi.zeoseven.com/185/main/result.css")` 作为主路径或运行时依赖（内网 / 离线不可用）。该 CSS 仅作为字体族命名与 `cn-font-split` 分片方式的参考。
- **当前状态（D-020 / D-027）**：已从归档解压 **300 / 400 / 500 / 700** 到 `src/renderer/src/assets/fonts/lxgw975hei/`（`LXGW975HeiSC-300W.ttf` 等，每个约 9–11 MB），由 `src/renderer/src/styles/fonts.css` 用四条 `@font-face` 自托管（`font-display: swap`）。归档中的 200 暂不使用。**WOFF2 分片与 `unicode-range` 生成尚未执行**（曾尝试在环境里安装 fonttools / brotli 但网络超时）；后续仍按原计划转换（`cn-font-split` 或等价工具），并把生成命令写入 `scripts/` 与文档。
- `@font-face` 使用统一排版族名 **`LXGW 975 Hei SC`**，声明 300 / 400 / 500 / 700 四个 face（每个 face 对应一个 weight 文件，不使用 `local()` 依赖系统安装的字体）。D-027 起主题 tokens 映射为 `--font-weight-normal: 300`、`--font-weight-medium: 400`、`--font-weight-semibold: 500`（bold 仍 700），Astryx 语义 normal / medium / semibold / bold 分别落到这些 token。
- 上游 CSS 的字体族名带字重后缀（例如 `LXGW 975 Hei SC 400W`；用户提供的 CSS 片段即使用该名字）。可注册 `LXGW 975 Hei SC 400W` / `500W` / `700W` 作为兼容别名，方便复用官方 / 社区片段；**业务代码与主题统一使用 `LXGW 975 Hei SC`**，不写权重后缀族名。
- 实现注意：归档内 700W 的 legacy family 字段与 400W 同名（排版族名 / 全名仍为 700W）。因此不要依赖系统安装字体名或 `local()`；一律用显式 `@font-face` 的 weight 声明。
- 字体族 / 字重通过主题 typography 配置写入 `--font-family-body` / `--font-family-heading` / `--font-family-code` 等 token；组件与业务样式不得自写字体族。

### 5.3 字体栈（暂定）

- body / heading：`"LXGW 975 Hei SC", "Microsoft YaHei UI", "Microsoft YaHei", "Source Han Sans SC", "Noto Sans CJK SC", sans-serif`
- code：`"Cascadia Code", "Cascadia Mono", Consolas, "Courier New", monospace`（不使用 975 黑体）
- 回退用于字体加载失败、非简体字与字体未覆盖字符；回退不改变字号 / 间距。

### 5.4 排版规则

- 文本统一用 `Heading`（标题）与 `Text`（其余）；用语义 `type` 与命名 `weight`，**禁止直接写 font-size / line-height / 数字字重**。
- 标题的 `level` 按文档大纲选择，不按视觉大小；视觉大小用 `type` / `weight` 调整。
- 时间戳、说明、次要信息用 `type="supporting"`；展示型大字（display）只用于 hero / 大数字，不用于正文。
- 代码用 `Code` / `CodeBlock`；正文不使用装饰性彩色文字。
- 需要整体更密或更松时，在 `defineTheme` 中调 base / ratio（官方示例：base 12、ratio 1.125 适合高密度界面），不要零散改单个字号。
- **当前落地（D-027）**：`theme-src/fugueTheme.ts` 的 `typography.scale` 为 `{ base: 13, ratio: 1.15 }`；`heading.weight` 与 1–6 级 heading weights 统一为 `medium`；`tokens` 映射 `--font-weight-normal/medium/semibold` 为 300 / 400 / 500。业务 CSS 使用 `var(--font-weight-normal)` 等语义 token，不写数字字重；节点标题与折叠触发器已使用 normal。

## 6. 组件规范

### 6.1 组件盘点（core 0.7.27 导出，具体以锁定版本 CLI 为准）

- **壳与布局**：AppShell、SideNav、TopNav、Layout、LayoutHeader、LayoutContent、LayoutFooter、LayoutPanel、Section、Stack / HStack / VStack、Grid、Divider、Resizable、ScrollableArea、Center、AspectRatio
- **操作与输入**：Button、IconButton、ButtonGroup、ToggleButton、Toolbar、TextInput、TextArea、NumberInput、Selector、MultiSelector、CheckboxInput、CheckboxList、RadioList、Slider、Switch、DateInput、TimeInput、FileInput、Field、FieldStatus、FormLayout、InputGroup、Typeahead、Tokenizer
- **数据展示**：Table、List / Item、TreeList、Card、Badge、Token、StatusDot、Avatar、Timestamp、MetadataList、Pagination、ProgressBar、Skeleton、Spinner、EmptyState
- **导航与浮层**：TabList、Breadcrumbs、CommandPalette、PowerSearch、Dialog、AlertDialog、Drawer、Popover、Tooltip、ContextMenu、DropdownMenu、MoreMenu、HoverCard、InfoTip、MobileNav、BottomSheet
- **内容**：Heading、Text、Code、CodeBlock、Markdown、Blockquote、Kbd、Icon、Banner、Toast / useToast、Lightbox、Carousel、Citation、Thumbnail
- **富文本（独立包 `@astryxdesign/richtext` 0.7.27）**：RichTextEditor、RichTextView、RichTextEditorToolbar、markdownToEditorStateJSON、editorStateJSONToMarkdown、sanitizeUrl、validateUrl
- **无稳定图表**：`@astryxdesign/charts` 目前无稳定版（npm latest 为 bootstrap 占位版本，另有 canary）。需要图表时单独评估 / ADR。
- 如列表与 CLI 输出不一致，以锁定版本 `component --list` 与各组件文档为准。

### 6.2 选择顺序

1. Astryx 组件（core / richtext）。
2. 官方模板 / 页面模式（`astryx template` / `astryx build`）。
3. 用 Astryx 组件与 primitives 组合。
4. 在 `src/renderer/src/components/ui/` 自建通用组件（见 6.3）。
5. 领域专用库（仅画布 / 图表等 Astryx 不提供的能力），封装在对应 feature 内并写 ADR。
6. `swizzle` 最后手段（见 6.4）。

### 6.3 自建组件规范

- 目录：`components/ui/<ComponentName>/`，包含 `<ComponentName>.tsx`、`<ComponentName>.module.css`、`<ComponentName>.test.tsx`、`index.ts`（需要时再拆）。
- 只做展示与交互，不发 IPC、不访问数据库 / 文件 / 网络；业务数据由 `features/` 传入。
- 遵循 Astryx 同类组件的 props 命名与组合方式（如受控输入 `value` + `onChange`），支持 `className` 透传（如适用），不发明与 Astryx 重叠的组件（自建 Button / Select / Modal 等）。
- 样式全部来自 CSS 变量 / token；不写死颜色 / 字号 / 圆角 / 阴影；布局间距用 spacing token。
- 交互组件必须具备：键盘可达、可见焦点、可访问名称 / 角色、禁用态、错误态（如适用）、中文 IME 兼容。
- 新增前先检索是否已有同功能自建组件或 Astryx 组件；一种能力只保留一种实现。
- 必须配测试（至少覆盖状态渲染与关键交互）与简短使用示例 / 注释。

### 6.4 swizzle 规则

`swizzle` 会复制 Astryx 组件源码，等于由项目长期维护，并需要 StyleX 编译配置。除非“组合 / 主题 / props 都无法满足”且写入 ADR，否则不使用。若使用：输出到单独文件夹（官方默认 `components/astryx`），按官方指南接入 StyleX 编译；ADR 记录版本、原因、维护负责人与升级策略。

### 6.5 缺组件 / 缺能力流程

1. 先查 Astryx 组件、模板与文档（`component --list`、`build`、`docs`），确认确实不能覆盖。
2. 在 `docs/component-gaps.md` 记录一行（模板）：

   | 日期 | 需求 / 场景 | 已检索的 Astryx 能力 | 结论 | 方案（自建 / 专用库 / swizzle） | 决策记录 |
   | --- | --- | --- | --- | --- | --- |

3. 优先组合 / 自建；领域专用库需 ADR（评估维护状态、许可证、体积、安全、主题适配、可替换性）。
4. 可用官方 `gap-report` 反馈缺失能力；内部缺口仍以 `component-gaps.md` 为准。
5. 新组件并入 UI DoD（第 14 节）。

### 6.6 使用细则

- **布局**：应用级壳用 `AppShell` + `SideNav`（浅导航可用 `TopNav`）；工具型多栏用 `Layout` + `LayoutPanel`；文本 / 表单列宽受 `Layout` 的 contentWidth 约束（官方建议：640 文本 / 表单，960 混合内容）；一个区域一个主操作；区域默认用 `Section`（无边框），密集记录用 `Table` / `List` 行，`Card` 只用于自包含 widget / 硬边界。
- **表单**：`Field` + 输入组件；可见标签；错误就近展示；提交时 / 失焦校验；提交中禁用；键盘顺序正确；受控输入。
- **弹层**：统一用 Astryx `Dialog` / `AlertDialog` / `Drawer` / `Popover` / `Tooltip` / `ContextMenu` / `DropdownMenu`；禁止 `alert()` / `confirm()` / `prompt()`；破坏性操作使用 `AlertDialog` 并写清后果。
- **反馈**：加载用 `Skeleton`（结构化占位）或 `Spinner`（短时）；错误用 `Banner` 或字段内错误；成功用 `useToast` 或内联反馈；长任务可取消并展示进度 / 状态；不静默失败。
- **图标**：图标按钮必须有可访问名称与 `Tooltip`；只使用主题图标体系（neutral 为 Lucide），不混用其他图标库。
- **链接**：应用内导航用 `useLinkComponent()` / `LinkProvider`；外部链接只走安全协议并经 preload API 交给系统浏览器打开；禁止直接放行任意 `window.open`。
- **状态**：不把 `Badge` 当装饰；状态用 `StatusDot` / `Token` 或语义文字。
- **表格**：密集数据用 `Table`；大数据量验证虚拟化 / 分页；行高、密度与空状态统一。

### 6.7 页面与 API 规则（来自官方 working-with-ai / ASTRYX 区块）

- 页面从官方模板 / 现有页面结构开始，不从零手写；新增页面按 3 步工作流（build → template → component）。改现有页面保留其 frame、gap、padding，只替换内容。
- 页面代码不使用原生 `<div>` / `<span>` 做布局（用 Astryx 布局组件）；不写 `style={{}}`；不直接导入零散 `.css` / `@apply`；不写 raw hex / px。自建通用组件内部如必须用原生元素，封装在组件内部并按第 3 节 CSS Modules 约定，页面层不得散落。
- 样式优先级：组件 props → 语义 tokens。调色板、密度、某类部件的统一改动走主题（`defineTheme` / 官方主题工作流），不要逐页改 gap / padding，也不要写 `:root` 覆盖。
- 组件 API 命名（官方）：Button / Badge / Token / Tabs 等文本用 `label`；Text / Heading / Link 用 children；布尔 props 以 `is` / `has` 开头（如 `isOpen`、`isDisabled`）；输入用 `value` + `onChange`。一切以 `component <Name>` 输出为准。
- 不使用 `xstyle` / Tailwind utility（本项目未启用 StyleX / Tailwind 编译器）；若脚手架模板自带 StyleX、运行时提示需要编译插件，按官方 `astryx docs styling-overview` 接入并记 ADR（不静默绕过）。
- 自检：保存前重读文件，把 raw `<div>` / `<span>`、硬编码 hex / px、散落 CSS 替换为组件或 token；`astryx doctor --built .` 检查通过。

## 7. 画布（Canvas）

状态：MVP 已落地。节点图画布采用 `@xyflow/react` 13.1.0（D-017 / [ADR 0001](adr/0001-xyflow-react-flow.md)）；代码在 `src/renderer/src/features/flow/`（规划中的 `features/canvas/` 未采用）。已实现六种自定义节点（输入 / LLM / 知识库 / 记忆 / 输出 / 调试输出；调试输出为单个「任意」输入 / 输出端口，可承载 Prompt / 知识库 / 记忆）、Prompt / 知识库 / 记忆端口连线（记忆端口为绿色，LLM 与记忆节点可多入多出并形成记忆反馈环）、环 / 端口 / 重复连接规则、节点与连线删除、画布平移缩放、添加节点按钮、导入 / 导出、自动 fitView、运行中 / 成功 / 失败状态（边框 + 文字）。知识库节点用 Astryx `Selector`，LLM 节点设置用 Electron 模态子窗体。以下是仍需遵守的长期规范；未确认的分组、复制粘贴、撤销重做等仍未实现。

- **选型**：节点图编辑内核使用领域专用库（候选 `@xyflow/react`，非最终决定）或自建；选型后写 ADR。外层工具栏、侧栏、属性面板、菜单、弹窗、提示必须用 Astryx；节点卡片优先用 Astryx 组件 + tokens，不沿用第三方库的默认视觉。
- **封装**：放在 `features/canvas/`，适配层隔离库 API 与业务节点模型；外部只依赖项目自己的节点 / 连线类型，便于替换或升级库。
- **数据**：Flow 文档（节点、连线、节点数据、视图状态）有明确 JSON schema 与版本号；数据库存应用模型，而非库的内部实例；图变换（增删节点 / 连线、校验、序列化）做成纯函数并单测。
- **执行展示**：节点状态（空闲 / 运行中 / 等待 / 成功 / 失败 / 已取消）用语义状态 + 图标 / 文字，不仅靠颜色；错误信息在属性面板 / 节点内可读；长流程可取消。
- **性能**：拖动 / 缩放 / 平移时避免每个指针事件触发 React 全树重渲染；节点组件 memo 化；大图按视口渲染 / 虚拟化；持久化防抖；节点数据更新局部化。目标见 requirements.md 性能章节。
- **键盘与可访问性**：画布必须有非指针完成核心操作的路径（至少键盘选择 / 移动 / 连线 / 删除，或提供可操作的节点 / 连线列表视图）；快捷键在输入框、富文本、IME 组合输入期间不触发；焦点可见。
- **主题**：节点 / 连线 / 背景 / 选中态颜色通过 `useTheme()` / `resolveThemeTokens()` 从当前主题 token 解析，并在主题或模式变化时更新；禁止复制 hex。
- **连线布局点（D-040）**：边控件属于悬停 / 选中态：悬停或选中连线时显示「断开连接」按钮与圆形布局点。布局点默认位于曲线 t=0.5 处；拖动产生 / 更新 `bendPoint`，路径改为经过该点的圆角折线（圆角半径限于结构尺寸）；双击重置回默认贝塞尔曲线。边控件所在标签层的 z-index 必须高于 React Flow 选中边 SVG 层（1000），布局点在拖动时使用 pointer capture 保持捕获。每条边一个布局点；`bendPoint` 进入流程 JSON、导出与撤销 / 重做，但不改变执行语义。
- 缩放范围、吸附对齐、撤销重做、复制粘贴、多选、分组 / 子流程、自动布局、小地图、导入导出等逐项在画布需求中确认后实现，未确认不预埋半成品 UI。

## 8. 富文本与 Markdown

### 8.1 组件基线（建议，初始化时验证）

- **富文本**：使用 Astryx 一方包 **`@astryxdesign/richtext` 0.7.27**（Lexical 内核，MIT），不另引第二套编辑器。导入 `@astryxdesign/richtext/richtext.css`（放在 `astryx.css` 之后、主题 CSS 之前；以官方 styling-overview 为准）。
- **peer 依赖**：安装 `lexical` 与 README 列出的 `@lexical/*`（0.7.27 为 `^0.52.0`；均为 optional peer，需要显式安装），版本与 richtext 对齐并锁定。
- **Markdown**：Astryx core 的 `Markdown` + `CodeBlock`；RichText 系列提供只读 `RichTextView` 与无头转换 `markdownToEditorStateJSON` / `editorStateJSONToMarkdown`。官方说明 RichTextView 与 core `Markdown` 渲染同一文档一致，落地时用测试验证。
- `RichTextEditor` 的 `onChange(editorState, editor)` 返回 Lexical 序列化状态；存储 JSON 还是 Markdown 由产品 / 数据模型决定，但必须能稳定互转并做往返测试（官方称未编辑时字节级往返，需验证）。
- 扩展走官方 `nodes` / `plugins`（Lexical），不 fork；工具栏使用 `RichTextEditorToolbar` 组合，只保留需求确认的格式。

### 8.2 安全与内容规则

- 所有模型输出、导入内容、粘贴内容视为不可信输入：禁止执行内嵌 HTML / 脚本；不启用危险插件；链接只用 `sanitizeUrl` / `validateUrl` 允许的协议（http / https / mailto / tel），外链经确认后在系统浏览器打开。
- Markdown 渲染不自动加载远程图片 / 资源（CSP 限制并显式告知），避免隐私外泄与离线失效；若产品需要远程图片，必须有开关 / 策略与 ADR。
- 富文本粘贴需清理不支持的格式；不执行代码块内容；表格、公式、Mermaid 等扩展按需求确认后再引入，并做安全与体积评估。
- 流式输出（模型逐 token 产出）：按帧 / 时间片批量更新，避免每个 token 重解析整篇 Markdown 造成卡顿；明确滚动位置与“跟随输出”策略；流式期间允许停止 / 取消。

### 8.3 待产品细化

- 富文本编辑器使用位置、支持格式、是否支持图片 / 附件、存储格式；
- Markdown 支持范围（GFM、表格、任务列表、代码高亮语言、数学、Mermaid 等）；
- 复制 / 导出 / 导入格式与选区行为；
- 与画布节点内容的关系（节点内富文本、说明面板、运行日志等）。

## 9. 布局、异步状态与反馈

- **骨架**：主窗口使用 `AppShell`；导航与面板区域在需求明确后定稿。允许多栏工具布局（`Layout` + `LayoutPanel`），但先定区域预算再填内容。
- **桌面窗口**：默认尺寸、最小尺寸与比例待产品确认（建议默认 1280×800，最小 1024×700）；记住窗口位置 / 大小并校验不越界。
- **窗口标题与 chrome**：原生窗口标题栏已经显示的窗口标题，内容区不再重复同名的标题栏 / 标签栏 / 大标题；编辑类窗口的内容区直接铺到窗口边缘（详见 1.4，D-035）。
- **每个异步界面必须覆盖**：
  - 加载：`Skeleton` / `Spinner`（超过约 300ms 才显示，避免闪烁）
  - 空：`EmptyState` 说明原因与下一步
  - 错误：原因 + 重试 / 修复入口
  - 禁用：控件禁用并说明原因
  - 成功：Toast 或内联确认
- **写操作**：提交中禁用重复提交；危险操作二次确认；可撤销的提供撤销；失败不吞错。
- **错误展示**：局部错误优先内联；全局错误用 `Banner` 或 Toast；应用级与关键 feature 级 React Error Boundary。
- **滚动条（D-036）**：不要在页面或组件里使用浏览器默认滚动条外观。全局 `global.css` 统一定义：10px 命中区、透明 track / corner、隐藏 `::-webkit-scrollbar-button`、2px 透明边距 + `background-clip: padding-box` + 圆角滑块；滑块静止 `--color-border-emphasized`，悬停 / 拖动 `--color-text-secondary`。聊天消息、设置窗内容、节点内提示词、全窗系统提示词编辑器、Markdown 预览等所有滚动容器共用此样式，不单独覆盖。TextArea 不使用浏览器原生 resize 把手（`textarea { resize:none }`），尺寸由布局承担，内容超出滚动；全窗编辑器与节点内 TextArea 都遵循此规则。
- **信息层级**：每区域一个主操作；正文默认 `Text`，不用缩小字号表达次要（用 secondary 色 / weight）；文案简短。
- **调试节点端口（D-043 / D-044）**：节点对外呈现时，同一能力不要铺成多个重复端口；调试输出用单个输入和单个输出承载所有数据类型。端口没有固定类型时显示中性「任意」；当它只接到一种输入类型时，两端标签与圆点颜色自动跟随该类型（Prompt 蓝 / 知识库紫 / 记忆绿），输出校验也锁定为该类型。无输入、混合输入或删掉输入连接后恢复中性「任意」。保持节点紧凑。
- **对话输入框（D-048）**：使用 Astryx `ChatComposer` + `ChatComposerInput`（ai-chat 模板），不要自行拼 TextArea + 外部发送按钮。输入区最小高度 2 行（44px），内容超过两行自动增高，最多 8 行（176px）后内部滚动，清空 / 发送后回落；发送按钮为同一圆角 composer 内右下角的圆形向上箭头（ChatSendButton，ARIA 名 Send），空值或运行中禁用。Enter 发送、Shift+Enter 换行由组件处理。
- **聊天记录底部渐隐（D-049）**：聊天记录滚动区与输入框之间不要画横线分隔；在滚动区底部放置不拦截交互的向上渐隐遮罩（底部 `--color-background-card` 不透明，向上透明，高度 32px），配合消息区底部留白（40px）让消息自然淡入输入区背景，并确保滚动到底时最后一行位于渐隐层上方不被覆盖。
- **聊天全屏切换（D-050）**：聊天栏右上角（清空图标左侧）放面板样式图标（圆角方框 + 靠右竖线），点击切换聊天全屏 / 分栏；全屏时聊天栏宽度缓动至 100%、分割条与节点图渐隐，图标 180° 旋转且 tooltip / 无障碍名改为「退出全屏」；节点图只隐藏不卸载，退出恢复原比例。拖拽分栏时禁用宽度过渡，reduced-motion 下禁用动画。全屏时消息列与输入框列 `max-width:960px; margin-inline:auto` 水平居中，两侧留对称空白；顶部标题栏保持全宽，退出全屏恢复分栏。
- **导入覆盖确认（D-054）**：破坏性覆盖操作前必须弹出 Astryx Dialog（`purpose="required"`）说明「导入将覆盖当前流程图」，并提供明确的取消与需等待 3 秒倒计时后才可用的继续按钮；等待期间同时用状态与 deadline 校验防绕过；取消不得触发后续文件选择。
- **头部图标操作（D-047）**：控制台「弹出 / 清空」与对话栏「清空」等紧凑头部操作只显示 SVG 图标（弹出 = 外框 + 右上箭头，清空 = 垃圾桶），不要把汉字直接写在按钮上；必须保留 `label` 无障碍名称与 hover tooltip，同名「清空」用所在 region 区分。
- **对话栏清空（D-045）**：对话区头部标题右侧放置 ghost 小号「清空」，无消息或运行中禁用；同一区域不要放第二个重名「清空」（右侧控制台已有同名操作，测试按 region 区分）。清空只清对话历史与提示，不触碰节点管理的记忆、流程与调试控制台。
- **调试控制台（D-041，多类型徽标 D-042，弹出 D-046）**：控制台停靠于节点图下方（不悬浮遮挡画布），默认收起为单行头部；头部显示「控制台」、日志条数徽标和「清空」，点击头部展开 / 收起；有新日志到达时自动展开。展开后的日志区用等宽字体逐条显示数据类型徽标（Prompt 蓝 / 知识库紫 / 记忆绿，与端口配色一致）、来源节点、时间和完整文本（保留换行、可滚动），新日志到达时滚到底部；空态只显示「暂无调试输出」。日志仅会话内保存（最多 200 条），不进入流程数据。头部另有 ghost 小号「弹出」：点击打开独立的非模态「控制台」窗口（标题 + 条数 + 清空，无折叠箭头、日志区铺满窗口），与 dock 共享主进程日志状态并实时更新；弹出期间主窗口隐藏 dock，关闭窗口后恢复默认收起的 dock。
- **记忆管理窗口（D-039）**：管理类模态子窗体不重复原生窗口标题。顶部为搜索与主操作，左列是可选择的条目列表（标题 / 预览 / 更新时间），右侧是主查看区并用 Astryx `Markdown` 渲染正文；新建 / 编辑在同一右侧区域进行（标题单行 + 全高 Markdown TextArea）；删除需二次确认。空态只保留事实性「暂无记忆 / 没有匹配的记忆」，不写引导文案。记忆等外部存储的数据不进入图撤销栈，保存操作即时持久化并广播刷新节点计数。
- **设置页（D-038）**：当设置项都属于同一主题（如 AI 配置：连接 + 模型与推理）时，使用一个可滚动页面，按逻辑分组为 section 卡片并加 H2 标题；不要为少量同类内容拆出左侧导航 / 分 tab。仅当设置类别明显独立且内容量大时才考虑分栏，并在需求确认后再加。

## 10. 可访问性

- 目标：WCAG 2.1 AA（建议）。Astryx 组件自带的可访问性行为不得削弱；自建组件按 WAI-ARIA APG 模式实现。
- **键盘**：核心流程可全键盘完成；焦点顺序合理、焦点可见；Dialog / Drawer 的焦点陷阱与还原用官方组件；Esc 关闭；画布提供键盘或列表替代。
- **语义**：表单控件有 label；图标按钮有 accessible name；状态变化有可读提示；不用 placeholder 替代 label。
- **颜色**：正文对比度 ≥ 4.5:1（大号文本按标准），非文本 UI / 图形边界 ≥ 3:1；状态不只用颜色。
- **IME**：组合输入期间不触发画布快捷键 / 全局快捷键；输入组件不破坏中文候选窗。
- **动效**：尊重 `prefers-reduced-motion`。
- **验证**：每个功能交付前做一次键盘走查；组件测试用 accessible name / role 查询；关键页面可用 axe 类自动检查。

## 11. 动效与图标

- 动效只表达因果与状态（出现 / 消失 / 加载）；使用 Astryx motion tokens；不做装饰性动画；拖动、输入、流式刷新等高频操作优先即时响应。
- 产品图标：**三拍 Three Beats**（D-057）——纯平涂深墨圆角底（`#0E131B`）、薄荷 S 流线（`#6BD4B7`）与三枚暖白节点（`#F5EFE3`）；窗口与打包图标统一用此版，不混用旧图标。
- 图标使用主题图标体系（neutral 为 Lucide）；同一视图不混用其他图标库；大小与颜色用 token；纯图标按钮必须有 Tooltip 与可访问名称；Astryx 图标含义见官方 `docs icons`。
- 当前 MVP 在 `src/renderer/src/components/Icons.tsx` 自建了 Gear / Trash / Plus 三个小 SVG；它们只通过 Astryx `IconButton` / `Button` 的 `icon` prop 使用，但这仍是与“统一主题图标”规则的已知差距（见顶部实施状态）。替换为 Astryx 图标时需保留 `aria-label` / tooltip 与顶部栏只有一个设置按钮的要求。

## 12. 文案

- 界面默认简体中文（暂定）；术语统一：节点、连线、流程、运行、模型、供应商、密钥、版本 等。
- 动作文案动词开头；按钮与结果一致（“保存”后提示“已保存”）；错误文案写“发生了什么 + 怎么办”，不只写“出错了”。
- 日期 / 时间 / 数字用 `Intl` 本地化；存储格式见 engineering-standards.md，显示用本地时区。
- 英文仅用于专有名词 / 技术标识；不中英混杂造词。

## 13. 字体与主题的待定事项

- 最终主题配色（当前 neutral + dark 暂定）；是否提供浅色 / 跟随系统切换及入口。
- 字体分片由构建脚本生成还是提交生成产物；加载优先级与预加载策略。
- 图标集最终选择（neutral 的 Lucide 暂定）。
- 最小窗口尺寸、多栏布局在各宽度下的行为。

## 14. UI 完成定义（DoD）

- [ ] 使用 Astryx 组件；无第二套通用组件库；缺组件已记录 / 评估。
- [ ] 无硬编码颜色 / 字号 / 圆角 / 阴影；间距用 token（结构尺寸除外）；无页面级覆盖 Astryx 样式。
- [ ] 覆盖加载 / 空 / 错误 / 禁用状态；破坏性操作有确认；错误可恢复。
- [ ] 键盘可达、焦点可见、可访问名称齐全；IME 正常；状态不只靠颜色。
- [ ] 原生窗口标题与页面内容对照检查：不重复同名标题栏 / 大标题；窗口 chrome 最少化，编辑类窗口内容撑满可用区域（1.4，D-035）。
- [ ] 滚动条与文本域：无原生箭头滚动条 / resize 把手，使用全局细滚动条样式；溢出内容可滚动（D-036）。
- [ ] 默认深色模式检查通过；只依赖 token，未绑定具体色值。
- [ ] 新增 / 修改组件有测试；关键交互有组件或 E2E 测试。
- [ ] 通过 `astryx doctor --built .` 相关检查（初始化后接入本地 / CI 流程）。
- [ ] 已更新相关文档 / 决策；需要时写 ADR。
- [ ] 页面从模板 / 现有结构开始；无 raw `<div>` / `<span>` 布局、无 `style={{}}`、无硬编码 hex / px。

## 15. 参考

- Astryx 官网：<https://astryx.atmeta.com/>
- 文档入口：<https://astryx.atmeta.com/docs/getting-started>
- Agent 指南位置约定（cli-skill-places）：<https://astryx.atmeta.com/docs/cli-skill-places>
- 与 AI 协作（working-with-ai）：<https://astryx.atmeta.com/docs/working-with-ai>
- GitHub：<https://github.com/meta/astryx>
- 锁定版本 CLI 文档（0.7.27）：`docs principles`、`docs layout`、`docs styling-overview`、`docs styling`、`docs styling-libraries/css-and-stylex`、`docs styling-libraries/non-css-processing`、`docs typography/font-setup`、`docs use-a-theme`、`docs working-with-ai`
- `@astryxdesign/richtext` README：<https://github.com/meta/astryx/blob/main/packages/richtext/README.md>
- 字体归档：`霞鹜+975+黑体.7z`（本地）；字体内附 `README.md` 与 `OFL.txt`
- 已生成的 agent 指南：`AGENTS.md`（`ASTRYX` 区块，CLI 0.7.27）、`GEMINI.md`（导入 AGENTS.md）

> 本文档基于 2026-12-17 的 Astryx 0.7.27 文档整理。初始化与升级前请用锁定版本 CLI 复核 API 与指南。
