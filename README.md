<p align="right">
  <img src="resources/icon.png" width="112" alt="Fugue — Three Beats 图标" />
</p>

# Fugue

**节点化的大语言模型工作流桌面应用。**

用画布组织 Prompt、模型、知识库与记忆，把一次性的对话变成可保存、可调试、可复用的流程。

`Electron 45` · `React 19` · `TypeScript 6` · `Astryx 0.7` · `React Flow 13`

---

## 功能

- **流程画布**：拖拽六类节点（输入、LLM、知识库、记忆、调试输出、输出）、连接数据流、调整连线布局点；支持撤销 / 重做与快捷键。**首次启动 / 无保存流程时显示空白画布，不预置默认节点。**
- **LLM 节点**：可继承全局模型配置，也可单独设置接口地址、API Key、模型、上下文窗口与推理档位。系统提示词支持独立编辑窗口与 Markdown 预览。
- **知识库**：从本地 `knowledge/<kbId>/` 选择 Markdown 知识库，整库内容注入上下文；支持多个知识库同时连接。主窗口最右侧提供可折叠的知识库管理栏：新建 / 删除知识库，展开树状目录，新建 / 重命名 / 删除文件夹和 Markdown 文件（创建仅支持 Markdown，自动补全 `.md`）；点击 Markdown 在独立的模态编辑窗口中编辑、预览、顶部图标保存（支持 Ctrl+S），未保存关闭时先确认。**知识库只保存在本机，不进入 Git，也不打包进可执行文件。** 开发模式读取项目根目录 `knowledge/`；打包版读取 `FugueData` 同级的 `knowledge/`（例如 `release/knowledge/`；也可用 `FUGUE_KNOWLEDGE_DIR` 指定）。
- **记忆**：记忆节点随流程读写问答记录，并提供独立的记忆管理窗口（搜索、查看、新建、编辑、删除）。
- **调试**：调试输出节点可透传 Prompt / 知识库 / 记忆内容；控制台可停靠或独立弹出，按类型记录本次会话的调试日志。
- **对话**：左侧对话区与节点图协同工作，支持自动滚动的消息列表、自适应输入框、全屏聊天与清空会话。
- **导入 / 导出**：原生菜单操作；导入前提示覆盖当前流程图并强制等待 3 秒；导出文件可被再次导入，旧版本导出的流程也保持兼容。
- **单文件便携版**：`bun run package:portable` 只生成一个 Windows 可执行文件 `release/Fugue.exe`。运行数据保存在 exe 同级的 `FugueData/`，配置、流程、对话与记忆可随文件夹一起移动。

## 快速开始

环境要求：Windows 10 / 11 x64、Bun 1.4+；Astryx CLI 需要 Node.js 22.13+。打包脚本使用 Windows 自带的 .NET Framework 4 C# 编译器生成启动器。

```bash
bun install
bun run dev
```

常用命令：

```bash
bun run build              # 构建 main / preload / renderer
bun run package            # 生成目录版 release/win-unpacked/（Fugue.exe 启动器 + Fugue-electron.exe 运行时）
bun run package:portable   # 生成单文件便携版 release/Fugue.exe（同次构建的目录版在 release/win-unpacked/）
bun run theme:build        # 重新生成 Astryx 主题
```

### Windows 11 Build 26200+ 的启动兼容

Electron 45.7.0 的 Chromium GPU 沙箱在 Windows 11 Build 26200 / 26300 上会在主脚本执行前以 `STATUS_BREAKPOINT` 崩溃（表现为双击后没有窗口）。`bun run package:portable` 会先通过 `scripts/patch-portable-nsis.ts` 给 electron-builder 的 portable NSIS 模板注入构建号判断，最终产物仍只有**一个** `release/Fugue.exe`：这个单文件启动器先读取 Windows 构建号，仅在 ≥26200 时给内层应用追加 `--no-sandbox`，再解压并启动；其他系统保持默认沙箱设置。

目录版 `release/win-unpacked/` 是内部调试用目录，包含原生启动器 `Fugue.exe` 与同目录运行时 `Fugue-electron.exe`（请双击 `Fugue.exe`）。

`--no-sandbox` 只关闭 Chromium 的系统进程沙箱，是本机 Electron 45.7.0 / Chromium 与 Windows 11 该构建版本的兼容回退；`contextIsolation`、`nodeIntegration: false`、CSP 与白名单 IPC 等应用层安全设置不变。Electron 修复该问题后应移除回退。

## 本地数据与隐私

- `knowledge/` 为本地私有知识库目录，已加入 `.gitignore`，**不在仓库或提交历史中，也不会进入打包产物**。
- 打包版知识库默认位于 `FugueData` 同级的 `knowledge/`（**不在 `FugueData` 内部**）；`electron-builder` 不再复制 `knowledge/` 为 `extraResources`。
- 打包版的运行数据默认写入 exe 同级的 `FugueData/`：
  - `flow/current.json`、`chat/current.json`
  - `settings/llm.json`、`memory/*.json`
  - `secrets.json`（API Key 由 Electron `safeStorage` 加密）
  - Chromium profile、localStorage 与导出回退目录
- 知识库独立于 `FugueData`：`FugueData` 同级 `knowledge/`。
- 开发模式可使用 `FUGUE_USER_DATA_DIR` 指定独立的本地数据目录；`FUGUE_KNOWLEDGE_DIR` 可指定知识库根目录。
- `.gitignore` 已排除 `knowledge/`、`FugueData/`、`.tmp-*/`、`flow/`、`chat/`、`memory/`、`settings/`、`exports/`、`secrets.json`、数据库、日志、环境文件与构建产物。提交或上传前请先审核 `git status`。

## 项目结构

```text
src/
  main/                 Electron 主进程：窗口、菜单、IPC、服务与持久化
  preload/              白名单 contextBridge API（window.fugue）
  renderer/             React 界面：画布、对话、设置与各类子窗口
  shared/               zod schema、IPC 通道、图算法与模型元数据
tests/                  Vitest 单元测试 + Playwright Electron E2E
scripts/                Windows 启动器源码与打包后处理
resources/              应用图标、字体许可
theme-src/              Astryx 主题源
docs/                   需求、设计系统、工程规范、决策记录
knowledge/              本地私有知识库（不纳入 Git）
```

## 质量检查

```bash
bun run typecheck
bun run lint
bun run test
bun run test:e2e
bunx prettier --check .
bun run astryx -- doctor --built .
```

当前有 **44 项 Vitest 单元测试**与 3 条 Electron E2E 流程，覆盖知识库目录与 Markdown 读写安全、图校验、流程执行、记忆与调试、窗口行为、导入导出、图标路径，以及缺少知识库目录时的空白启动。

## 文档

- [需求基线](docs/requirements.md)
- [设计系统](docs/design-system.md)
- [工程规范](docs/engineering-standards.md)
- [决策记录](docs/decisions.md)
- [画布 ADR](docs/adr/0001-xyflow-react-flow.md)

## 许可

本项目采用 [Apache License 2.0](LICENSE) 开源。第三方字体等依赖保留各自的许可，详见 [resources/licenses](resources/licenses/)。
