import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/**
 * electron-builder's portable target always runs its embedded app without
 * forwarding a compatibility switch. Electron 45.7.0 on Windows 11 build
 * 26200+ crashes its sandboxed GPU helper before the app main script can run,
 * and the switch must be present before Electron starts (a JS or app.asar
 * workaround is too late). Patch the NSIS template used by this build so the
 * single-file portable forwards --no-sandbox only on affected Windows builds.
 *
 * The patch is idempotent and lives only in the installed build tool; no
 * generated installer is modified after compilation.
 */
const marker = 'FUGUE_PORTABLE_WINDOWS_GPU_SANDBOX_FALLBACK';
const require = createRequire(import.meta.url);
const builderDirectory = dirname(require.resolve('app-builder-lib/package.json'));
const templatePath = join(builderDirectory, 'templates', 'nsis', 'portable.nsi');
const source = readFileSync(templatePath, 'utf8');

if (source.includes(marker)) {
  console.log('Portable NSIS template already has the Windows GPU sandbox fallback.');
} else {
  const originalLine = '\tExecWait "$INSTDIR\\${APP_EXECUTABLE_FILENAME} $R0" $0';
  const occurrences = source.split(originalLine).length - 1;
  if (occurrences !== 1) {
    throw new Error(
      `Unexpected electron-builder portable.nsi template (found ${occurrences} ExecWait lines).`,
    );
  }
  const patchedLine = [
    `\t# ${marker}: Electron 45.7.0 on Windows 11 build 26200+ crashes its`,
    '\t# sandboxed GPU helper before the app main script can run. The flag must',
    '\t# be present before Electron starts; JS/app.asar workarounds are too late.',
    '\t${If} ${AtLeastBuild} 26200',
    '\t\tStrCpy $R0 "--no-sandbox $R0"',
    '\t${EndIf}',
    originalLine,
  ].join('\n');
  writeFileSync(templatePath, source.replace(originalLine, patchedLine), 'utf8');
  console.log('Patched the electron-builder portable NSIS template for Windows 11 26200+.');
}
