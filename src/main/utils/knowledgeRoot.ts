import { dirname, join, resolve } from 'node:path';

export interface KnowledgeRootOptions {
  env: NodeJS.ProcessEnv;
  isPackaged: boolean;
  userDataDir: string;
  appPath: string;
  cwd: string;
  exists: (path: string) => boolean;
}

export function resolveKnowledgeRoot({
  env,
  isPackaged,
  userDataDir,
  appPath,
  cwd,
  exists,
}: KnowledgeRootOptions): string {
  const fromEnv = (env['FUGUE_KNOWLEDGE_DIR'] ?? env['AIFLOW_KNOWLEDGE_DIR'])?.trim();
  const primary = isPackaged ? join(dirname(userDataDir), 'knowledge') : join(appPath, 'knowledge');
  const candidates = [fromEnv, primary, ...(isPackaged ? [] : [join(cwd, 'knowledge')])].filter(
    (candidate): candidate is string => Boolean(candidate),
  );
  for (const candidate of candidates) {
    if (exists(candidate)) return resolve(candidate);
  }
  return resolve(candidates[0] ?? primary);
}
