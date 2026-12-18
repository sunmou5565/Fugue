# ADR 0001：节点画布采用 `@xyflow/react`

- 日期：2026-12-18
- 状态：已采纳（对应 D-017）
- 相关：[decisions.md](../decisions.md)、[requirements.md](../requirements.md)

## 背景

Fugue 的 MVP 需要一个可在 Electron 渲染层运行的节点画布：节点可拖动、画布可平移缩放、端口可拖线连接、节点与连线可删除，并支持自定义的四种节点内容（输入 / LLM / 知识库 / 输出）。工程同时要求：

- 前端为 React 19 + TypeScript strict，使用 electron-vite 构建；
- 通用 UI 控件只用 Astryx；专用能力库必须封装并写 ADR；
- 节点图的业务语义（端口类型、环检测、执行顺序、JSON 格式）由 Fugue 自己定义并可单测。

## 决定

引入 [`@xyflow/react`](https://reactflow.dev) **13.1.0**（MIT，依赖 `@xyflow/system` 1.0.2）作为画布专用库；封装在 `src/renderer/src/features/flow/` 内。通用控件（按钮、选择器、输入框、图标按钮、设置窗口等）保持 Astryx，不自建第二套通用组件库。

封装边界：

1. `FlowCanvas.tsx` 是唯一组合 React Flow 的地方；其他 feature 不直接依赖其内部。
2. 四种节点使用 React Flow 自定义节点渲染，节点内容由 Astryx 控件与 CSS Modules（Astryx tokens）组成；不使用 React Flow 内置的 `default` 节点样式。
3. 业务规则放在 `src/shared/flow.ts`：端口合法性、`isValidFlowConnection`、`wouldCreateCycle`、`validateFlowGraph`、`topologicalOrder`。React Flow 仅负责交互与渲染，不充当业务正确性的唯一保障。
4. 图数据在 `src/shared/schemas.ts` 以 zod 定义；画布状态序列化时只保留 `id / type / position / data / source / target / sourceHandle / targetHandle`，不把 React Flow 的运行态字段保存进流程 JSON。
5. 自定义节点编辑：LLM 节点设置打开 Electron 模态子窗体（`window.fugue.nodeSettings.open`），知识库节点用 Astryx `Selector`。
6. 保留 React Flow 默认的 attribution（左下角 / 右下角版权标识），不启用隐藏 attribution 的选项。

## 考虑过的替代方案

| 方案 | 不选择的理由 |
| --- | --- |
| 自建画布（SVG / DOM + 自己实现 drag、zoom、viewport、edge routing） | 需要额外处理命中测试、连接策略、无障碍键盘、缩放与性能；MVP 时间成本高，容易产生不易维护的交互代码 |
| Rete.js 等节点编辑器框架 | 更偏可视化编程 / 执行引擎，和 React 19 的整合及 Astryx 封装成本需要另外验证；Fugue 只需要画布交互，执行引擎仍自建 |
| 只做表单式节点编排（无画布） | 不满足用户明确要求的类 ComfyUI / UE 蓝图节点画布 |

## 后果与约束

- 多一个运行时依赖；体积约数 MB（已进入渲染层 bundle）。后续升级需按锁定的精确版本评估并回归连线、受控状态、fitView 行为。
- React Flow v13 的 API 与 v11/v12 有差异（例如受控节点 / 边变更采用 changeset 对象；`fitView` 的 padding 数值单位是像素，百分比使用字符串如 `'8%'`；内置 `input` / `output` 节点类名自带宽度，需要覆写为 `width: auto`）。实现中以 13.1.0 的类型定义与实测为准。
- 需要自行保证：节点类型与端口语义、环检测、重复知识库连接替换、删除节点时清理边、键盘删除节点不误删输入中的文字。相应纯函数已有单元测试（`tests/flow.test.ts`）。
- 画布交互与节点内容使用 CSS Modules 与 Astryx tokens；Astryx doctor 可运行并 0 fail，其源文件“纯 Astryx”建议项会报告自建节点 / 图标 / CSS Modules 封装（已记录为 MVP 的已知提示项）。
- 若后续需要撤销 / 重做、对齐、分组、自动布局等能力，优先评估 React Flow 既有扩展，再决定是否自建；新增长期依赖仍需 ADR。

## 验证

- `bun run typecheck`、`bun run lint`、`bun run test`（包含图校验 / 环检测 / 拓扑排序 / 连线合法性）。
- Playwright Electron E2E：测试夹具示例图渲染、从知识库节点拖线到 LLM 的「知识库」输入、发送对话并断言上游请求；另验证全新 profile 在缺少知识库目录时显示空白画布。
- `bun run package`（Windows win-unpacked）确认 React Flow 静态资源进入渲染层构建产物。
