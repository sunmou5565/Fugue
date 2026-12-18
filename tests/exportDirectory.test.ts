import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { canWriteDirectory, pickWritableDirectory } from '../src/main/utils/exportDirectory';

const tempRoots: string[] = [];

afterEach(() => {
  for (const root of tempRoots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('export directory selection', () => {
  it('skips a blocked candidate and selects the next writable directory', () => {
    const root = mkdtempSync(join(process.cwd(), '.tmp-export-test-'));
    tempRoots.push(root);
    const regularFile = join(root, 'not-a-directory');
    writeFileSync(regularFile, 'x');
    const blocked = join(regularFile, 'child');
    const fallback = join(root, 'exports');
    expect(canWriteDirectory(blocked)).toBe(false);
    expect(pickWritableDirectory([blocked, fallback])).toBe(fallback);
    expect(canWriteDirectory(fallback)).toBe(true);
  });

  it('returns null when no candidate is writable', () => {
    const root = mkdtempSync(join(process.cwd(), '.tmp-export-test-'));
    tempRoots.push(root);
    const regularFile = join(root, 'not-a-directory');
    writeFileSync(regularFile, 'x');
    expect(pickWritableDirectory([join(regularFile, 'child')])).toBeNull();
  });
});
