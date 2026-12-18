import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Theme } from '@astryxdesign/core/theme';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import './theme/fugueTheme.css';
import './styles/fonts.css';
import './styles/global.css';
import { fugueTheme } from './theme/fugue.js';
import { DebugConsoleWindow } from './windows/DebugConsoleWindow';
import { KnowledgeEditorWindow } from './windows/KnowledgeEditorWindow';
import { MainWindow } from './windows/MainWindow';
import { MemoryManagerWindow } from './windows/MemoryManagerWindow';
import { NodeSettingsWindow } from './windows/NodeSettingsWindow';
import { PromptEditorWindow } from './windows/PromptEditorWindow';
import { SettingsWindow } from './windows/SettingsWindow';

const windowKind = new URLSearchParams(window.location.search).get('window') ?? 'main';
document.title =
  windowKind === 'settings'
    ? 'Fugue 设置'
    : windowKind === 'node-settings'
      ? 'LLM 节点设置'
      : windowKind === 'prompt-editor'
        ? '系统提示词'
        : windowKind === 'knowledge-editor'
          ? 'Markdown 编辑'
          : windowKind === 'memory-manager'
            ? '记忆管理'
            : windowKind === 'debug-console'
              ? '控制台'
              : 'Fugue';

function WindowRoot() {
  if (windowKind === 'settings') return <SettingsWindow />;
  if (windowKind === 'node-settings') return <NodeSettingsWindow />;
  if (windowKind === 'prompt-editor') return <PromptEditorWindow />;
  if (windowKind === 'knowledge-editor') return <KnowledgeEditorWindow />;
  if (windowKind === 'memory-manager') return <MemoryManagerWindow />;
  if (windowKind === 'debug-console') return <DebugConsoleWindow />;
  return <MainWindow />;
}

const container = document.getElementById('root');
if (!container) throw new Error('缺少 #root 容器');

createRoot(container).render(
  <StrictMode>
    <Theme theme={fugueTheme} mode="dark">
      <WindowRoot />
    </Theme>
  </StrictMode>,
);
