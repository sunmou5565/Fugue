import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createKnowledgeBase,
  createKnowledgeFolder,
  createKnowledgeMarkdown,
  deleteKnowledgeBase,
  deleteKnowledgeEntry,
  listKnowledgeTree,
  readKnowledgeMarkdown,
  renameKnowledgeEntry,
  writeKnowledgeMarkdown,
} from '../src/main/services/knowledgeStore';

const tempRoots: string[] = [];

afterEach(() => {
  for (const root of tempRoots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function createRoot(): string {
  const root = mkdtempSync(join(process.cwd(), '.tmp-knowledge-test-'));
  tempRoots.push(root);
  return root;
}

describe('knowledge store', () => {
  it('creates knowledge bases, nested folders and Markdown, and lists them as a tree', () => {
    const root = join(createRoot(), 'knowledge');
    expect(() => listKnowledgeTree(root, { kbId: '项目资料' })).toThrow('知识库不存在');

    expect(createKnowledgeBase(root, { name: '项目资料' })).toBe('项目资料');
    expect(listKnowledgeTree(root, { kbId: '项目资料' })).toEqual([]);
    expect(createKnowledgeFolder(root, { kbId: '项目资料', parentPath: '', name: '章节' })).toBe(
      '章节',
    );
    expect(
      createKnowledgeFolder(root, { kbId: '项目资料', parentPath: '章节', name: '附录' }),
    ).toBe('章节/附录');
    expect(
      createKnowledgeMarkdown(root, { kbId: '项目资料', parentPath: '章节', name: 'intro' }),
    ).toBe('章节/intro.md');
    expect(
      createKnowledgeMarkdown(root, { kbId: '项目资料', parentPath: '', name: 'README.MD' }),
    ).toBe('README.MD');
    expect(
      createKnowledgeMarkdown(root, { kbId: '项目资料', parentPath: '章节', name: 'notes.txt' }),
    ).toBe('章节/notes.txt.md');

    const kbDir = join(root, '项目资料');
    expect(existsSync(join(kbDir, '章节', 'intro.md'))).toBe(true);
    expect(readKnowledgeMarkdown(root, { kbId: '项目资料', path: '章节/intro.md' })).toEqual({
      kbId: '项目资料',
      kbName: '项目资料',
      path: '章节/intro.md',
      content: '',
    });
    writeKnowledgeMarkdown(root, {
      kbId: '项目资料',
      path: '章节/intro.md',
      content: '# 第一章\n\n正文',
    });
    expect(readKnowledgeMarkdown(root, { kbId: '项目资料', path: '章节/intro.md' }).content).toBe(
      '# 第一章\n\n正文',
    );

    // Non-Markdown files and hidden entries are not part of the editable tree.
    writeFileSync(join(kbDir, 'readme.txt'), '不是 Markdown');
    writeFileSync(join(kbDir, '.hidden.md'), '# hidden');
    writeFileSync(join(kbDir, 'kb.json'), JSON.stringify({ name: '显示名称' }));
    mkdirSync(join(kbDir, '.private'));
    expect(readKnowledgeMarkdown(root, { kbId: '项目资料', path: 'README.MD' }).kbName).toBe(
      '显示名称',
    );

    const tree = listKnowledgeTree(root, { kbId: '项目资料' });
    expect(tree).toEqual([
      {
        name: '章节',
        path: '章节',
        kind: 'folder',
        children: [
          {
            name: '附录',
            path: '章节/附录',
            kind: 'folder',
            children: [],
          },
          { name: 'intro.md', path: '章节/intro.md', kind: 'file' },
          { name: 'notes.txt.md', path: '章节/notes.txt.md', kind: 'file' },
        ],
      },
      { name: 'README.MD', path: 'README.MD', kind: 'file' },
    ]);
    expect(readdirSync(join(kbDir, '章节')).sort()).toEqual(['intro.md', 'notes.txt.md', '附录']);
  });

  it('renames and deletes Markdown, folders and knowledge bases', () => {
    const root = join(createRoot(), 'knowledge');
    createKnowledgeBase(root, { name: '资料' });
    createKnowledgeFolder(root, { kbId: '资料', parentPath: '', name: '草稿' });
    createKnowledgeMarkdown(root, { kbId: '资料', parentPath: '草稿', name: 'old' });
    writeKnowledgeMarkdown(root, {
      kbId: '资料',
      path: '草稿/old.md',
      content: '保留内容',
    });

    expect(
      renameKnowledgeEntry(root, {
        kbId: '资料',
        path: '草稿/old.md',
        kind: 'file',
        name: 'new',
      }),
    ).toBe('草稿/new.md');
    expect(existsSync(join(root, '资料', '草稿', 'old.md'))).toBe(false);
    expect(readKnowledgeMarkdown(root, { kbId: '资料', path: '草稿/new.md' }).content).toBe(
      '保留内容',
    );

    expect(
      renameKnowledgeEntry(root, {
        kbId: '资料',
        path: '草稿',
        kind: 'folder',
        name: '归档',
      }),
    ).toBe('归档');
    expect(readKnowledgeMarkdown(root, { kbId: '资料', path: '归档/new.md' }).content).toBe(
      '保留内容',
    );

    deleteKnowledgeEntry(root, { kbId: '资料', path: '归档/new.md', kind: 'file' });
    expect(existsSync(join(root, '资料', '归档', 'new.md'))).toBe(false);
    createKnowledgeMarkdown(root, { kbId: '资料', parentPath: '归档', name: 'second' });
    deleteKnowledgeEntry(root, { kbId: '资料', path: '归档', kind: 'folder' });
    expect(existsSync(join(root, '资料', '归档'))).toBe(false);

    deleteKnowledgeBase(root, { kbId: '资料' });
    expect(existsSync(join(root, '资料'))).toBe(false);
    expect(() => listKnowledgeTree(root, { kbId: '资料' })).toThrow('知识库不存在');
  });

  it('rejects duplicate destinations and missing entries without overwriting files', () => {
    const root = join(createRoot(), 'knowledge');
    createKnowledgeBase(root, { name: '笔记' });
    createKnowledgeFolder(root, { kbId: '笔记', parentPath: '', name: '草稿' });
    createKnowledgeMarkdown(root, { kbId: '笔记', parentPath: '', name: 'a' });
    createKnowledgeMarkdown(root, { kbId: '笔记', parentPath: '', name: 'b' });
    writeKnowledgeMarkdown(root, { kbId: '笔记', path: 'a.md', content: 'A' });
    writeKnowledgeMarkdown(root, { kbId: '笔记', path: 'b.md', content: 'B' });

    expect(() => createKnowledgeBase(root, { name: '笔记' })).toThrow('知识库已存在');
    expect(() =>
      createKnowledgeFolder(root, { kbId: '笔记', parentPath: '', name: '草稿' }),
    ).toThrow('已存在同名项目');
    expect(() =>
      createKnowledgeMarkdown(root, { kbId: '笔记', parentPath: '', name: 'a' }),
    ).toThrow('文件已存在');
    expect(() =>
      renameKnowledgeEntry(root, {
        kbId: '笔记',
        path: 'a.md',
        kind: 'file',
        name: 'b.md',
      }),
    ).toThrow('文件已存在');
    expect(readKnowledgeMarkdown(root, { kbId: '笔记', path: 'b.md' }).content).toBe('B');
    expect(() =>
      writeKnowledgeMarkdown(root, {
        kbId: '笔记',
        path: 'missing.md',
        content: '不应创建',
      }),
    ).toThrow('文件或文件夹不存在');
    expect(existsSync(join(root, '笔记', 'missing.md'))).toBe(false);
    expect(() => deleteKnowledgeBase(root, { kbId: 'missing' })).toThrow('知识库不存在');

    // Saving leaves only the Markdown file, not the temporary atomic-write artifact.
    writeKnowledgeMarkdown(root, { kbId: '笔记', path: 'a.md', content: 'A2' });
    expect(readdirSync(join(root, '笔记')).sort()).toEqual(['a.md', 'b.md', '草稿']);
  });

  it('rejects traversal, absolute paths, hidden names and invalid names', () => {
    const base = createRoot();
    const root = join(base, 'knowledge');
    const outside = join(base, 'outside');
    mkdirSync(outside);
    createKnowledgeBase(root, { name: '安全' });

    for (const invalid of ['../escape', 'a/b', 'a\\b', '.hidden', 'CON', 'bad:name', 'trail.']) {
      expect(() => createKnowledgeBase(root, { name: invalid })).toThrow();
    }
    expect(existsSync(join(base, 'escape'))).toBe(false);
    expect(() =>
      createKnowledgeMarkdown(root, {
        kbId: '安全',
        parentPath: '../outside',
        name: 'escape',
      }),
    ).toThrow('无效的相对路径');
    expect(() =>
      createKnowledgeFolder(root, { kbId: '安全', parentPath: '', name: '../outside' }),
    ).toThrow('包含无效字符');
    expect(() =>
      createKnowledgeMarkdown(root, { kbId: '../安全', parentPath: '', name: 'x' }),
    ).toThrow('无效的知识库名称');
    expect(() =>
      readKnowledgeMarkdown(root, { kbId: '安全', path: '../outside/escape.md' }),
    ).toThrow('无效的相对路径');
    expect(() =>
      writeKnowledgeMarkdown(root, {
        kbId: '安全',
        path: '../outside/escape.md',
        content: 'escape',
      }),
    ).toThrow('无效的相对路径');
    expect(existsSync(join(outside, 'escape.md'))).toBe(false);
    expect(() =>
      createKnowledgeMarkdown(root, { kbId: '安全', parentPath: '', name: '.hidden' }),
    ).toThrow();
    expect(() => listKnowledgeTree(root, { kbId: '../安全' })).toThrow('无效的知识库名称');

    const kbDir = join(root, '安全');
    writeFileSync(join(outside, 'escape.md'), 'outside');
    let linkCreated = false;
    try {
      symlinkSync(outside, join(kbDir, 'outside-link'), 'junction');
      linkCreated = true;
    } catch {
      // Creating junctions may be unavailable on some hosts; the traversal checks above still run.
    }
    if (linkCreated) {
      const linkPath = join(kbDir, 'outside-link');
      // Some test sandboxes materialize a junction as a regular directory; only assert
      // the escape boundary when the host actually created a link.
      if (lstatSync(linkPath).isSymbolicLink()) {
        expect(
          listKnowledgeTree(root, { kbId: '安全' }).some((entry) => entry.name === 'outside-link'),
        ).toBe(false);
        expect(() =>
          readKnowledgeMarkdown(root, { kbId: '安全', path: 'outside-link/escape.md' }),
        ).toThrow('文件或文件夹不存在');
      }
    }
  });
});
