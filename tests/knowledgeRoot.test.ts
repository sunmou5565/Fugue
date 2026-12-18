import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveKnowledgeRoot } from '../src/main/utils/knowledgeRoot';

const appPath = join('/apps', 'Fugue');
const userDataDir = join('/apps', 'Fugue', 'FugueData');
const cwd = join('/work', 'Fugue');

describe('knowledge root resolution', () => {
  it('uses FUGUE_KNOWLEDGE_DIR or the legacy AIFLOW_KNOWLEDGE_DIR override first', () => {
    for (const key of ['FUGUE_KNOWLEDGE_DIR', 'AIFLOW_KNOWLEDGE_DIR']) {
      expect(
        resolveKnowledgeRoot({
          env: { [key]: ' /private/kb ' },
          isPackaged: true,
          userDataDir,
          appPath,
          cwd,
          exists: () => true,
        }),
      ).toBe(resolve('/private/kb'));
    }
  });

  it('keeps packaged knowledge outside the bundle as a sibling of FugueData', () => {
    expect(
      resolveKnowledgeRoot({
        env: {},
        isPackaged: true,
        userDataDir,
        appPath,
        cwd,
        exists: () => false,
      }),
    ).toBe(resolve(join(userDataDir, '..'), 'knowledge'));
  });

  it('uses the project knowledge directory in development, with cwd as fallback', () => {
    expect(
      resolveKnowledgeRoot({
        env: {},
        isPackaged: false,
        userDataDir,
        appPath,
        cwd,
        exists: (path) => path === join(cwd, 'knowledge'),
      }),
    ).toBe(resolve(cwd, 'knowledge'));
  });

  it('falls back to the primary default directory when nothing exists yet', () => {
    expect(
      resolveKnowledgeRoot({
        env: {},
        isPackaged: false,
        userDataDir,
        appPath,
        cwd,
        exists: () => false,
      }),
    ).toBe(resolve(appPath, 'knowledge'));
  });
});
