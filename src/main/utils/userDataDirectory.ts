import { dirname, join } from 'node:path';

export const FUGUE_DATA_DIRECTORY_NAME = 'FugueData';

export interface UserDataDirectoryOptions {
  env: NodeJS.ProcessEnv;
  isPackaged: boolean;
  execPath: string;
}

export function resolveUserDataDirectory({
  env,
  isPackaged,
  execPath,
}: UserDataDirectoryOptions): string | null {
  const customDirectory = (env['FUGUE_USER_DATA_DIR'] ?? env['AIFLOW_USER_DATA_DIR'])?.trim();
  if (customDirectory) return customDirectory;
  if (!isPackaged) return null;
  const portableDirectory = env['PORTABLE_EXECUTABLE_DIR']?.trim();
  const executableDirectory = portableDirectory || dirname(execPath);
  return join(executableDirectory, FUGUE_DATA_DIRECTORY_NAME);
}
