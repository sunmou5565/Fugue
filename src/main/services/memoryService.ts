import { app } from 'electron';
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { z } from 'zod';
import { memoryEntriesSchema, type MemoryEntry } from '@shared/schemas';
import { readJsonFile, writeJsonFileAtomic } from '../utils/jsonFile';

const MAX_MEMORY_ENTRIES = 500;
const MAX_MEMORY_CONTENT_LENGTH = 50_000;

const persistedMemorySchema = z.object({
  version: z.literal(1),
  nodeId: z.string(),
  entries: memoryEntriesSchema,
});

function memoryFilePath(nodeId: string): string {
  const key = createHash('sha256').update(nodeId).digest('hex');
  return join(app.getPath('userData'), 'memory', `${key}.json`);
}

export function getMemoryEntries(nodeId: string): MemoryEntry[] {
  const raw = readJsonFile(memoryFilePath(nodeId));
  const parsed = persistedMemorySchema.safeParse(raw);
  if (!parsed.success || parsed.data.nodeId !== nodeId) return [];
  return parsed.data.entries;
}

export function saveMemoryEntries(nodeId: string, rawEntries: unknown): MemoryEntry[] {
  const parsed = memoryEntriesSchema.safeParse(rawEntries);
  if (!parsed.success) throw new Error('记忆数据格式无效');
  const ids = new Set<string>();
  for (const entry of parsed.data) {
    if (ids.has(entry.id)) throw new Error('记忆 id 重复');
    ids.add(entry.id);
  }
  writeJsonFileAtomic(memoryFilePath(nodeId), {
    version: 1,
    nodeId,
    entries: parsed.data,
  });
  return parsed.data;
}

export interface ConversationMemoryInput {
  prompt: string;
  response: string;
}

export function appendConversationMemory(
  nodeId: string,
  input: ConversationMemoryInput,
): MemoryEntry[] {
  const now = new Date().toISOString();
  const firstLine =
    input.prompt
      .trim()
      .split(/\r?\n/)
      .find((line) => line.trim().length > 0)
      ?.trim() ?? '';
  const title = firstLine.slice(0, 80) || '对话记忆';
  const rawContent = `**用户**\n\n${input.prompt}\n\n**助手**\n\n${input.response}`;
  const content =
    rawContent.length > MAX_MEMORY_CONTENT_LENGTH
      ? `${rawContent.slice(0, MAX_MEMORY_CONTENT_LENGTH - 1)}…`
      : rawContent;
  const entry: MemoryEntry = {
    id: randomUUID(),
    title,
    content,
    createdAt: now,
    updatedAt: now,
  };
  const next = [...getMemoryEntries(nodeId), entry].slice(-MAX_MEMORY_ENTRIES);
  return saveMemoryEntries(nodeId, next);
}
