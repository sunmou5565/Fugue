import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveAppIconPath } from '../src/main/utils/appIcon';

describe('application icon path', () => {
  it('loads the packed runtime icon from extraResources when packaged', () => {
    expect(
      resolveAppIconPath({
        isPackaged: true,
        resourcesPath: join('/opt', 'Fugue', 'resources'),
        appPath: join('/opt', 'Fugue', 'resources', 'app.asar'),
      }),
    ).toBe(join('/opt', 'Fugue', 'resources', 'icon.png'));
  });

  it('loads the icon from the project resources directory in development', () => {
    expect(
      resolveAppIconPath({
        isPackaged: false,
        resourcesPath: join('/tmp', 'electron', 'resources'),
        appPath: join('/workspace', 'Fugue'),
      }),
    ).toBe(join('/workspace', 'Fugue', 'resources', 'icon.png'));
  });
});
