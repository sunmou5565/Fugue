import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveUserDataDirectory } from '../src/main/utils/userDataDirectory';

const appDir = join('/apps', 'Fugue');
const exePath = join(appDir, 'Fugue.exe');
const portableDir = join('/Users', 'demo', 'Desktop');

describe('executable-relative user data directory', () => {
  it('keeps an explicit FUGUE_USER_DATA_DIR override, including the legacy alias', () => {
    expect(
      resolveUserDataDirectory({
        env: { FUGUE_USER_DATA_DIR: ' /custom/data ', AIFLOW_USER_DATA_DIR: '/legacy' },
        isPackaged: true,
        execPath: exePath,
      }),
    ).toBe('/custom/data');
    expect(
      resolveUserDataDirectory({
        env: { AIFLOW_USER_DATA_DIR: '/legacy/data' },
        isPackaged: true,
        execPath: exePath,
      }),
    ).toBe('/legacy/data');
  });

  it('stores packaged unpacked-build data in FugueData next to the executable', () => {
    expect(
      resolveUserDataDirectory({
        env: {},
        isPackaged: true,
        execPath: exePath,
      }),
    ).toBe(join(appDir, 'FugueData'));
  });

  it('uses PORTABLE_EXECUTABLE_DIR for a single-file portable executable instead of its temp extraction path', () => {
    expect(
      resolveUserDataDirectory({
        env: { PORTABLE_EXECUTABLE_DIR: portableDir },
        isPackaged: true,
        execPath: join('/tmp', 'extracted', 'Fugue.exe'),
      }),
    ).toBe(join(portableDir, 'FugueData'));
  });

  it('leaves development launches on the default userData path unless explicitly overridden', () => {
    expect(
      resolveUserDataDirectory({
        env: {},
        isPackaged: false,
        execPath: exePath,
      }),
    ).toBeNull();
  });
});
