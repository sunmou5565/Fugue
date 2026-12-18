import { app, safeStorage } from 'electron';
import { join } from 'node:path';
import { readJsonFile, writeJsonFileAtomic } from '../utils/jsonFile';

interface SecretFile {
  version: 1;
  globalApiKey?: string;
  nodeApiKeys?: Record<string, string>;
}

function secretPath(): string {
  return join(app.getPath('userData'), 'secrets.json');
}

function normalize(raw: unknown): SecretFile {
  if (typeof raw !== 'object' || raw === null) return { version: 1 };
  const record = raw as Record<string, unknown>;
  const file: SecretFile = { version: 1 };
  if (typeof record['globalApiKey'] === 'string') file.globalApiKey = record['globalApiKey'];
  const rawNodeKeys = record['nodeApiKeys'];
  if (typeof rawNodeKeys === 'object' && rawNodeKeys !== null) {
    const nodeApiKeys: Record<string, string> = {};
    for (const [nodeId, value] of Object.entries(rawNodeKeys as Record<string, unknown>)) {
      if (typeof value === 'string') nodeApiKeys[nodeId] = value;
    }
    if (Object.keys(nodeApiKeys).length > 0) file.nodeApiKeys = nodeApiKeys;
  }
  return file;
}

function readSecrets(): SecretFile {
  return normalize(readJsonFile(secretPath()));
}

function writeSecrets(file: SecretFile): void {
  writeJsonFileAtomic(secretPath(), { ...file, version: 1 });
}

function encryptSecret(plain: string): string {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('系统安全存储（safeStorage）不可用，无法保存 API Key');
  }
  return `enc1:${safeStorage.encryptString(plain).toString('base64')}`;
}

function decryptSecret(stored: string | undefined): string | undefined {
  if (!stored?.startsWith('enc1:')) return undefined;
  try {
    return safeStorage.decryptString(Buffer.from(stored.slice('enc1:'.length), 'base64'));
  } catch {
    return undefined;
  }
}

export function getGlobalApiKey(): string | undefined {
  return decryptSecret(readSecrets().globalApiKey);
}

export function hasGlobalApiKey(): boolean {
  return Boolean(getGlobalApiKey());
}

export function setGlobalApiKey(plain: string): void {
  const file = readSecrets();
  file.globalApiKey = encryptSecret(plain);
  writeSecrets(file);
}

export function clearGlobalApiKey(): void {
  const file = readSecrets();
  delete file.globalApiKey;
  writeSecrets(file);
}

export function getNodeApiKey(nodeId: string): string | undefined {
  return decryptSecret(readSecrets().nodeApiKeys?.[nodeId]);
}

export function hasNodeApiKey(nodeId: string): boolean {
  return Boolean(getNodeApiKey(nodeId));
}

export function setNodeApiKey(nodeId: string, plain: string): void {
  const file = readSecrets();
  const nodeApiKeys = { ...(file.nodeApiKeys ?? {}) };
  nodeApiKeys[nodeId] = encryptSecret(plain);
  file.nodeApiKeys = nodeApiKeys;
  writeSecrets(file);
}

export function clearNodeApiKey(nodeId: string): void {
  const file = readSecrets();
  if (!file.nodeApiKeys || !(nodeId in file.nodeApiKeys)) return;
  const nodeApiKeys = { ...file.nodeApiKeys };
  delete nodeApiKeys[nodeId];
  file.nodeApiKeys = Object.keys(nodeApiKeys).length > 0 ? nodeApiKeys : undefined;
  if (!file.nodeApiKeys) delete file.nodeApiKeys;
  writeSecrets(file);
}
