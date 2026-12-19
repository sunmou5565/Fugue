import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const releaseDirectory = join(projectRoot, 'release');
const unpackedDirectory = join(releaseDirectory, 'win-unpacked');
const minimumRuntimeBytes = 20 * 1024 * 1024;

function promotePackagedRuntime(executablePath: string, runtimePath: string): void {
  if (!existsSync(executablePath) || statSync(executablePath).size < minimumRuntimeBytes) return;
  rmSync(runtimePath, { force: true });
  renameSync(executablePath, runtimePath);
}

function findCsc(): string {
  const windowsDirectory = process.env['WINDIR'] ?? 'C:\\Windows';
  const candidates = [
    join(windowsDirectory, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    join(windowsDirectory, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(
    'Windows .NET Framework 4 csc.exe was not found. Install the .NET Framework 4.x compiler to build the Fugue launcher.',
  );
}

if (!existsSync(join(unpackedDirectory, 'Fugue.exe'))) {
  throw new Error('release/win-unpacked/Fugue.exe is missing. Run electron-builder first.');
}

const unpackedExecutable = join(unpackedDirectory, 'Fugue.exe');
const unpackedRuntime = join(unpackedDirectory, 'Fugue-electron.exe');
promotePackagedRuntime(unpackedExecutable, unpackedRuntime);

const launcherSource = join(projectRoot, 'scripts', 'windows-launcher', 'FugueLauncher.cs');
const launcherIcon = join(projectRoot, 'resources', 'icon.ico');
execFileSync(
  findCsc(),
  [
    '/nologo',
    '/target:winexe',
    '/optimize+',
    '/codepage:65001',
    `/win32icon:${launcherIcon}`,
    `/out:${unpackedExecutable}`,
    launcherSource,
  ],
  { cwd: projectRoot, stdio: 'inherit' },
);

const portableExecutable = join(releaseDirectory, 'Fugue.exe');
const portableRuntime = join(releaseDirectory, 'Fugue-portable.exe');
promotePackagedRuntime(portableExecutable, portableRuntime);
if (existsSync(portableRuntime)) {
  copyFileSync(unpackedExecutable, portableExecutable);
}

console.log('Windows launchers prepared for release/win-unpacked and, when present, portable.');
