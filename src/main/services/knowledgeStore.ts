import { randomUUID } from 'node:crypto';
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import type { Stats } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type {
  KnowledgeCreateBaseInput,
  KnowledgeCreateFolderInput,
  KnowledgeCreateMarkdownInput,
  KnowledgeDeleteEntryInput,
  KnowledgeEditorBootstrap,
  KnowledgeEntryKind,
  KnowledgeKbInput,
  KnowledgeRenameEntryInput,
  KnowledgeTreeEntry,
} from '@shared/schemas';

const MAX_KB_NAME_LENGTH = 80;
const MAX_ENTRY_NAME_LENGTH = 160;
const MAX_MARKDOWN_CHARS = 1_000_000;
const MAX_TREE_DEPTH = 64;
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;
const INVALID_NAME_CHARS = /[<>:"/\\|?*]/;
const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

function fail(message: string): never {
  throw new Error(message);
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

function lstatIfExists(path: string): Stats | null {
  try {
    return lstatSync(path);
  } catch (error) {
    if (errorCode(error) === 'ENOENT' || errorCode(error) === 'ENOTDIR') return null;
    throw error;
  }
}

function pathExists(path: string): boolean {
  return lstatIfExists(path) !== null;
}

function hasControlCharacters(value: string): boolean {
  return [...value].some((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return codePoint < 0x20 || codePoint === 0x7f;
  });
}

function resolveInside(base: string, ...segments: string[]): string {
  const root = resolve(base);
  const target = resolve(root, ...segments);
  if (target !== root && !target.startsWith(root + sep)) fail('路径超出知识库目录');
  return target;
}

function ensureRealPathInside(base: string, target: string): void {
  const realBase = realpathSync(base);
  const realTarget = realpathSync(target);
  const offset = relative(realBase, realTarget);
  if (offset === '..' || offset.startsWith(`..${sep}`) || isAbsolute(offset)) {
    fail('路径超出知识库目录');
  }
}

function assertSafeEntryName(name: string, maxLength: number): void {
  if (!name) fail('名称不能为空');
  if ([...name].length > maxLength) fail(`名称不能超过 ${maxLength} 个字符`);
  if (name === '.' || name === '..' || name.startsWith('.')) fail('名称不能以句点开头');
  if (INVALID_NAME_CHARS.test(name) || hasControlCharacters(name)) fail('名称包含无效字符');
  if (name.endsWith('.') || name.endsWith(' ')) fail('名称不能以句点或空格结尾');
  if (WINDOWS_RESERVED_NAME.test(name)) fail('名称为系统保留名称');
}

function validateEntryName(raw: string, label: string, maxLength = MAX_ENTRY_NAME_LENGTH): string {
  const name = raw.trim();
  if (!name) fail(`${label}不能为空`);
  if ([...name].length > maxLength) fail(`${label}不能超过 ${maxLength} 个字符`);
  if (INVALID_NAME_CHARS.test(name) || hasControlCharacters(name)) fail(`${label}包含无效字符`);
  assertSafeEntryName(name, maxLength);
  return name;
}

export function normalizeKnowledgeBaseId(raw: string): string {
  const id = raw.trim();
  if (!id || id === '.' || id === '..' || id.startsWith('.')) fail('无效的知识库名称');
  if (INVALID_NAME_CHARS.test(id) || hasControlCharacters(id)) fail('无效的知识库名称');
  return id;
}

function normalizeMarkdownName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) fail('文件名不能为空');
  const withExtension = /\.md$/i.test(trimmed) ? trimmed : `${trimmed}.md`;
  return validateEntryName(withExtension, '文件名');
}

function parseRelativePath(raw: string): string[] {
  if (!raw) return [];
  if (raw.includes('\\') || raw.includes('\0')) fail('无效的相对路径');
  if (raw.startsWith('/') || raw.endsWith('/')) fail('无效的相对路径');
  const segments = raw.split('/');
  for (const segment of segments) {
    if (!segment || segment === '.' || segment === '..' || segment.startsWith('.')) {
      fail('无效的相对路径');
    }
    if (
      INVALID_NAME_CHARS.test(segment) ||
      hasControlCharacters(segment) ||
      WINDOWS_RESERVED_NAME.test(segment)
    ) {
      fail('无效的相对路径');
    }
  }
  return segments;
}

function relativePath(segments: string[]): string {
  return segments.join('/');
}

function resolveKnowledgeBase(rootPath: string, rawKbId: string): { id: string; dir: string } {
  const id = normalizeKnowledgeBaseId(rawKbId);
  const root = resolve(rootPath);
  const dir = resolveInside(root, id);
  const stat = lstatIfExists(dir);
  if (!stat || stat.isSymbolicLink() || !stat.isDirectory()) fail(`知识库不存在：${id}`);
  try {
    ensureRealPathInside(root, dir);
  } catch {
    fail(`知识库不存在：${id}`);
  }
  return { id, dir };
}

function resolveFolder(kbDir: string, parentPath: string): { absolute: string; relative: string } {
  const segments = parseRelativePath(parentPath);
  let current = kbDir;
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    if (!segment) fail('无效的相对路径');
    current = resolveInside(current, segment);
    const stat = lstatIfExists(current);
    if (!stat || stat.isSymbolicLink() || !stat.isDirectory()) {
      fail(`文件夹不存在：${relativePath(segments.slice(0, index + 1))}`);
    }
  }
  try {
    ensureRealPathInside(kbDir, current);
  } catch {
    fail(`文件夹不存在：${parentPath}`);
  }
  return { absolute: current, relative: relativePath(segments) };
}

interface ResolvedEntry {
  absolute: string;
  relative: string;
  segments: string[];
  stat: Stats;
}

function resolveEntry(kbDir: string, rawPath: string): ResolvedEntry {
  const segments = parseRelativePath(rawPath);
  if (segments.length === 0) fail('路径不能为空');
  let current = kbDir;
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    if (!segment) fail('无效的相对路径');
    current = resolveInside(current, segment);
    const stat = lstatIfExists(current);
    if (!stat || stat.isSymbolicLink()) fail(`文件或文件夹不存在：${rawPath}`);
    if (index < segments.length - 1 && !stat.isDirectory()) {
      fail(`文件夹不存在：${rawPath}`);
    }
    if (index === segments.length - 1) {
      try {
        ensureRealPathInside(kbDir, current);
      } catch {
        fail(`文件或文件夹不存在：${rawPath}`);
      }
      return { absolute: current, relative: relativePath(segments), segments, stat };
    }
  }
  fail('无效的相对路径');
}

function assertFileKind(entry: ResolvedEntry, kind: KnowledgeEntryKind): void {
  if (kind === 'folder') {
    if (!entry.stat.isDirectory()) fail(`不是文件夹：${entry.relative}`);
    return;
  }
  const name = entry.segments.at(-1) ?? '';
  if (!entry.stat.isFile() || !name.toLowerCase().endsWith('.md')) {
    fail(`不是 Markdown 文件：${entry.relative}`);
  }
}

function readKbName(kbDir: string, fallback: string): string {
  try {
    const parsed: unknown = JSON.parse(readFileSync(join(kbDir, 'kb.json'), 'utf8'));
    if (typeof parsed === 'object' && parsed !== null) {
      const name = (parsed as { name?: unknown }).name;
      if (typeof name === 'string' && name.trim()) return name.trim();
    }
  } catch {
    // Optional metadata: a missing or invalid kb.json falls back to the directory name.
  }
  return fallback;
}

function collectTree(dir: string, relativeDir: string, depth: number): KnowledgeTreeEntry[] {
  if (depth > MAX_TREE_DEPTH) return [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const folders: KnowledgeTreeEntry[] = [];
  const files: KnowledgeTreeEntry[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    if (entry.isSymbolicLink()) continue;
    const relativeName = relativeDir ? `${relativeDir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      folders.push({
        name: entry.name,
        path: relativeName,
        kind: 'folder',
        children: collectTree(join(dir, entry.name), relativeName, depth + 1),
      });
      continue;
    }
    if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      files.push({ name: entry.name, path: relativeName, kind: 'file' });
    }
  }
  folders.sort((a, b) => collator.compare(a.name, b.name));
  files.sort((a, b) => collator.compare(a.name, b.name));
  return [...folders, ...files];
}

export function listKnowledgeTree(rootPath: string, input: KnowledgeKbInput): KnowledgeTreeEntry[] {
  const { dir } = resolveKnowledgeBase(rootPath, input.kbId);
  return collectTree(dir, '', 0);
}

export function readKnowledgeMarkdown(
  rootPath: string,
  input: { kbId: string; path: string },
): KnowledgeEditorBootstrap {
  const { id, dir } = resolveKnowledgeBase(rootPath, input.kbId);
  const entry = resolveEntry(dir, input.path);
  assertFileKind(entry, 'file');
  let content: string;
  try {
    content = readFileSync(entry.absolute, 'utf8');
  } catch (error) {
    if (errorCode(error) === 'ENOENT') fail(`文件不存在：${input.path}`);
    throw error;
  }
  return {
    kbId: id,
    kbName: readKbName(dir, id),
    path: entry.relative,
    content,
  };
}

export function writeKnowledgeMarkdown(
  rootPath: string,
  input: { kbId: string; path: string; content: string },
): void {
  if (input.content.length > MAX_MARKDOWN_CHARS) {
    fail(`Markdown 内容不能超过 ${MAX_MARKDOWN_CHARS.toLocaleString()} 个字符`);
  }
  const { dir } = resolveKnowledgeBase(rootPath, input.kbId);
  const entry = resolveEntry(dir, input.path);
  assertFileKind(entry, 'file');
  const temporary = resolveInside(
    dirname(entry.absolute),
    `.${basename(entry.absolute)}.${process.pid}.${randomUUID()}.tmp`,
  );
  try {
    writeFileSync(temporary, input.content, 'utf8');
    renameSync(temporary, entry.absolute);
  } catch (error) {
    try {
      unlinkSync(temporary);
    } catch {
      // The temporary file may not exist when the initial write failed.
    }
    throw error;
  }
}

export function createKnowledgeBase(rootPath: string, input: KnowledgeCreateBaseInput): string {
  const name = validateEntryName(input.name, '知识库名称', MAX_KB_NAME_LENGTH);
  const root = resolve(rootPath);
  mkdirSync(root, { recursive: true });
  const dir = resolveInside(root, name);
  if (pathExists(dir)) fail(`知识库已存在：${name}`);
  mkdirSync(dir);
  return name;
}

export function deleteKnowledgeBase(rootPath: string, input: KnowledgeKbInput): void {
  const { dir } = resolveKnowledgeBase(rootPath, input.kbId);
  rmSync(dir, { recursive: true, force: false });
}

export function createKnowledgeFolder(rootPath: string, input: KnowledgeCreateFolderInput): string {
  const { dir } = resolveKnowledgeBase(rootPath, input.kbId);
  const parent = resolveFolder(dir, input.parentPath);
  const name = validateEntryName(input.name, '文件夹名称');
  const target = resolveInside(parent.absolute, name);
  if (pathExists(target)) fail(`已存在同名项目：${name}`);
  mkdirSync(target);
  return relativePath([...parseRelativePath(parent.relative), name]);
}

export function createKnowledgeMarkdown(
  rootPath: string,
  input: KnowledgeCreateMarkdownInput,
): string {
  const { dir } = resolveKnowledgeBase(rootPath, input.kbId);
  const parent = resolveFolder(dir, input.parentPath);
  const name = normalizeMarkdownName(input.name);
  const target = resolveInside(parent.absolute, name);
  if (pathExists(target)) fail(`文件已存在：${name}`);
  try {
    writeFileSync(target, '', { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    if (errorCode(error) === 'EEXIST') fail(`文件已存在：${name}`);
    throw error;
  }
  return relativePath([...parseRelativePath(parent.relative), name]);
}

export function renameKnowledgeEntry(rootPath: string, input: KnowledgeRenameEntryInput): string {
  const { dir } = resolveKnowledgeBase(rootPath, input.kbId);
  const entry = resolveEntry(dir, input.path);
  assertFileKind(entry, input.kind);
  const newName =
    input.kind === 'file'
      ? normalizeMarkdownName(input.name)
      : validateEntryName(input.name, '文件夹名称');
  const parentSegments = entry.segments.slice(0, -1);
  const destination = resolveInside(dir, ...parentSegments, newName);
  const samePath =
    process.platform === 'win32'
      ? entry.absolute.toLowerCase() === destination.toLowerCase()
      : entry.absolute === destination;
  if (!samePath && pathExists(destination)) {
    fail(input.kind === 'file' ? `文件已存在：${newName}` : `已存在同名项目：${newName}`);
  }
  if (entry.absolute !== destination) renameSync(entry.absolute, destination);
  return relativePath([...parentSegments, newName]);
}

export function deleteKnowledgeEntry(rootPath: string, input: KnowledgeDeleteEntryInput): void {
  const { dir } = resolveKnowledgeBase(rootPath, input.kbId);
  const entry = resolveEntry(dir, input.path);
  assertFileKind(entry, input.kind);
  if (input.kind === 'folder') {
    rmSync(entry.absolute, { recursive: true, force: false });
  } else {
    unlinkSync(entry.absolute);
  }
}
