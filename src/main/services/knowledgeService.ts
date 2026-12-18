import { app } from 'electron';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import type { KnowledgeBaseInfo } from '@shared/schemas';
import { estimateTokens } from '@shared/text';
import { resolveKnowledgeRoot as resolveKnowledgeDirectory } from '../utils/knowledgeRoot';

export interface KnowledgeContent {
  id: string;
  name: string;
  text: string;
  fileCount: number;
  chars: number;
  approxTokens: number;
}

interface KbMeta {
  name?: string;
  description?: string;
}

export function resolveKnowledgeRoot(): string {
  return resolveKnowledgeDirectory({
    env: process.env,
    isPackaged: app.isPackaged,
    userDataDir: app.getPath('userData'),
    appPath: app.getAppPath(),
    cwd: process.cwd(),
    exists: existsSync,
  });
}

function readKbMeta(kbDir: string): KbMeta {
  const metaPath = join(kbDir, 'kb.json');
  if (!existsSync(metaPath)) return {};
  try {
    const parsed = JSON.parse(readFileSync(metaPath, 'utf8')) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return {};
    const record = parsed as Record<string, unknown>;
    const meta: KbMeta = {};
    if (typeof record['name'] === 'string' && record['name'].trim())
      meta.name = record['name'].trim();
    if (typeof record['description'] === 'string' && record['description'].trim()) {
      meta.description = record['description'].trim();
    }
    return meta;
  } catch {
    return {};
  }
}

function collectMarkdownFiles(dir: string): Array<{ rel: string; content: string }> {
  const files: Array<{ rel: string; content: string }> = [];
  const walk = (current: string): void => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = join(current, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue;
      try {
        files.push({
          rel: relative(dir, fullPath).split(sep).join('/'),
          content: readFileSync(fullPath, 'utf8'),
        });
      } catch {
        // skip unreadable files; validation surfaces missing content via counts
      }
    }
  };
  walk(dir);
  files.sort((a, b) => a.rel.localeCompare(b.rel));
  return files;
}

function resolveKbDir(kbId: string): { id: string; dir: string } {
  const id = kbId.trim();
  if (!id || id.startsWith('.') || id.includes('/') || id.includes('\\') || id.includes('..')) {
    throw new Error('无效的知识库名称');
  }
  const root = resolveKnowledgeRoot();
  const dir = resolve(root, id);
  if (!dir.startsWith(root + sep)) throw new Error('无效的知识库路径');
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`知识库不存在：${id}`);
  return { id, dir };
}

export function listKnowledgeBases(): KnowledgeBaseInfo[] {
  const root = resolveKnowledgeRoot();
  if (!existsSync(root)) return [];
  let entries;
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const result: KnowledgeBaseInfo[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const dir = join(root, entry.name);
    const meta = readKbMeta(dir);
    const files = collectMarkdownFiles(dir);
    const totalChars = files.reduce((sum, file) => sum + file.content.length, 0);
    const totalText = files.map((file) => file.content).join('\n');
    const info: KnowledgeBaseInfo = {
      id: entry.name,
      name: meta.name ?? entry.name,
      markdownCount: files.length,
      totalChars,
      approxTokens: estimateTokens(totalText),
    };
    if (meta.description) info.description = meta.description;
    result.push(info);
  }
  result.sort((a, b) => a.name.localeCompare(b.name));
  return result;
}

export function getKnowledgeContent(kbId: string): KnowledgeContent {
  const { id, dir } = resolveKbDir(kbId);
  const meta = readKbMeta(dir);
  const name = meta.name ?? id;
  const files = collectMarkdownFiles(dir);
  if (files.length === 0) throw new Error(`知识库为空：${name}`);
  const parts: string[] = [`# 知识库：${name}`];
  if (meta.description) parts.push(meta.description);
  parts.push('> 以下是该知识库的 Markdown 原文，按文件路径排列；引用时请注明来源文件。');
  for (const file of files) {
    parts.push(`\n\n---\n\n## 来源文件：${file.rel}\n\n${file.content.trim()}`);
  }
  const text = parts.join('\n');
  return {
    id,
    name,
    text,
    fileCount: files.length,
    chars: text.length,
    approxTokens: estimateTokens(text),
  };
}
