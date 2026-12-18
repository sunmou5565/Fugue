import { join } from 'node:path';

export interface AppIconPathOptions {
  isPackaged: boolean;
  resourcesPath: string;
  appPath: string;
}

export function resolveAppIconPath({
  isPackaged,
  resourcesPath,
  appPath,
}: AppIconPathOptions): string {
  return isPackaged ? join(resourcesPath, 'icon.png') : join(appPath, 'resources', 'icon.png');
}
