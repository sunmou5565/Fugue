import { randomUUID } from 'node:crypto';
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function canWriteDirectory(dir: string): boolean {
  let probePath: string | null = null;
  try {
    mkdirSync(dir, { recursive: true });
    probePath = join(dir, `.fugue-write-test-${process.pid}-${randomUUID()}.tmp`);
    writeFileSync(probePath, '');
    return true;
  } catch {
    return false;
  } finally {
    if (probePath) {
      try {
        unlinkSync(probePath);
      } catch {
        // The probe may never have been created when the directory was denied.
      }
    }
  }
}

export function pickWritableDirectory(candidates: readonly string[]): string | null {
  for (const dir of candidates) {
    if (canWriteDirectory(dir)) return dir;
  }
  return null;
}
