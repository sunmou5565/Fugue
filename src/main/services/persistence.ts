import { app, dialog, shell, type BrowserWindow } from 'electron';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import {
  chatMessageSchema,
  flowGraphSchema,
  type ChatMessage,
  type FlowGraph,
} from '@shared/schemas';
import { validateFlowGraph } from '@shared/flow';
import type { FlowExportResult, FlowImportResult, GraphSaveResult } from '@shared/api';
import { readJsonFile, writeJsonFileAtomic } from '../utils/jsonFile';
import { pickWritableDirectory } from '../utils/exportDirectory';

function flowPath(): string {
  return join(app.getPath('userData'), 'flow', 'current.json');
}

function chatPath(): string {
  return join(app.getPath('userData'), 'chat', 'current.json');
}

export function loadFlow(): FlowGraph | null {
  const raw = readJsonFile(flowPath());
  const parsed = flowGraphSchema.safeParse(raw);
  if (!parsed.success) return null;
  if (validateFlowGraph(parsed.data).length > 0) return null;
  return parsed.data;
}

export function saveFlow(graph: FlowGraph): GraphSaveResult {
  const parsed = flowGraphSchema.safeParse(graph);
  if (!parsed.success) return { ok: false, error: '流程数据结构无效' };
  const issues = validateFlowGraph(parsed.data);
  if (issues.length > 0) return { ok: false, error: issues.join('；') };
  try {
    writeJsonFileAtomic(flowPath(), parsed.data);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: `保存流程失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export function loadChat(): ChatMessage[] {
  const raw = readJsonFile(chatPath());
  const parsed = z.array(chatMessageSchema).max(500).safeParse(raw);
  return parsed.success ? parsed.data : [];
}

export function saveChat(messages: ChatMessage[]): GraphSaveResult {
  const parsed = z.array(chatMessageSchema).max(500).safeParse(messages);
  if (!parsed.success) return { ok: false, error: '对话数据无效或消息过多' };
  try {
    writeJsonFileAtomic(chatPath(), parsed.data);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: `保存对话失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

function defaultExportName(): string {
  const date = new Date().toISOString().slice(0, 10);
  return `Fugue-flow-${date}.json`;
}

function exportDirectory(): string {
  const candidates: string[] = [];
  for (const key of ['downloads', 'documents', 'desktop'] as const) {
    try {
      candidates.push(app.getPath(key));
    } catch {
      // Some platforms may not define every user directory.
    }
  }
  candidates.push(join(app.getPath('userData'), 'exports'));
  try {
    candidates.push(app.getPath('temp'));
  } catch {
    // Temp is a last-resort candidate.
  }
  return pickWritableDirectory(candidates) ?? join(app.getPath('userData'), 'exports');
}

export async function exportFlow(
  parent: BrowserWindow | null,
  graph: FlowGraph,
): Promise<FlowExportResult> {
  const parsed = flowGraphSchema.safeParse(graph);
  if (!parsed.success) return { ok: false, error: '流程数据结构无效' };
  const issues = validateFlowGraph(parsed.data);
  if (issues.length > 0) return { ok: false, error: issues.join('；') };
  const exportDir = exportDirectory();
  const options = {
    title: '导出流程 JSON',
    defaultPath: join(exportDir, defaultExportName()),
    filters: [{ name: 'Fugue 流程 (JSON)', extensions: ['json'] }],
  };
  const result = parent
    ? await dialog.showSaveDialog(parent, options)
    : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  const filePath = result.filePath.toLowerCase().endsWith('.json')
    ? result.filePath
    : `${result.filePath}.json`;
  try {
    writeJsonFileAtomic(filePath, {
      app: 'Fugue',
      schema: 'fugue.flow',
      version: 1,
      exportedAt: new Date().toISOString(),
      graph: parsed.data,
    });
    try {
      shell.showItemInFolder(filePath);
    } catch {
      // Showing the file in the OS file manager is best-effort.
    }
    return { ok: true, path: filePath };
  } catch (error) {
    return {
      ok: false,
      error: `导出失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

export async function importFlow(parent: BrowserWindow | null): Promise<FlowImportResult> {
  const options = {
    title: '导入流程 JSON',
    properties: ['openFile' as const],
    filters: [{ name: 'Fugue 流程 (JSON)', extensions: ['json'] }],
  };
  const result = parent
    ? await dialog.showOpenDialog(parent, options)
    : await dialog.showOpenDialog(options);
  const filePath = result.filePaths[0];
  if (result.canceled || !filePath) return { ok: false, canceled: true };
  try {
    const raw = JSON.parse(readFileSync(filePath, 'utf8')) as unknown;
    let candidate: unknown = raw;
    if (typeof raw === 'object' && raw !== null && 'graph' in raw) {
      candidate = (raw as Record<string, unknown>)['graph'];
    }
    const parsed = flowGraphSchema.safeParse(candidate);
    if (!parsed.success) return { ok: false, error: '文件不是有效的 Fugue 流程 JSON' };
    const issues = validateFlowGraph(parsed.data);
    if (issues.length > 0) return { ok: false, error: issues.join('；') };
    return { ok: true, graph: parsed.data };
  } catch (error) {
    return {
      ok: false,
      error: `导入失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
