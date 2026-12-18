import { app } from 'electron';
import { join } from 'node:path';
import { z } from 'zod';
import {
  llmModelSchema,
  type GlobalLlmSettings,
  type LlmModelConfig,
  type LlmSettingsUpdate,
} from '@shared/schemas';
import { readJsonFile, writeJsonFileAtomic } from '../utils/jsonFile';
import * as secretStore from './secretStore';

export const DEFAULT_REQUEST_TIMEOUT_MS = 120_000;

const persistedSettingsSchema = z.object({
  version: z.literal(1).optional(),
  baseUrl: z.string(),
  models: z.array(llmModelSchema),
  defaultModelId: z.string().nullable(),
  requestTimeoutMs: z.number().int().min(5_000).max(600_000),
});

interface PersistedSettings {
  baseUrl: string;
  models: LlmModelConfig[];
  defaultModelId: string | null;
  requestTimeoutMs: number;
}

function settingsPath(): string {
  return join(app.getPath('userData'), 'settings', 'llm.json');
}

function defaultSettings(): PersistedSettings {
  return {
    baseUrl: '',
    models: [],
    defaultModelId: null,
    requestTimeoutMs: DEFAULT_REQUEST_TIMEOUT_MS,
  };
}

function readSettings(): PersistedSettings {
  const raw = readJsonFile(settingsPath());
  if (!raw) return defaultSettings();
  const parsed = persistedSettingsSchema.safeParse(raw);
  if (!parsed.success) return defaultSettings();
  const { baseUrl, models, defaultModelId, requestTimeoutMs } = parsed.data;
  return { baseUrl, models, defaultModelId, requestTimeoutMs };
}

function validateModels(models: LlmModelConfig[], defaultModelId: string | null): void {
  const seenIds = new Set<string>();
  for (const model of models) {
    if (seenIds.has(model.id)) throw new Error(`模型 ID 重复：${model.id}`);
    seenIds.add(model.id);
    if (model.reasoningEnabled && model.reasoningLevels.length === 0) {
      throw new Error(`模型 ${model.id} 已启用推理等级，但没有任何档位`);
    }
    const seenLabels = new Set<string>();
    for (const level of model.reasoningLevels) {
      if (seenLabels.has(level.label)) {
        throw new Error(`模型 ${model.id} 的推理档位名称重复：${level.label}`);
      }
      seenLabels.add(level.label);
    }
  }
  if (defaultModelId && !seenIds.has(defaultModelId)) {
    throw new Error('默认模型不在模型列表中');
  }
}

export function getPublicSettings(): GlobalLlmSettings {
  const settings = readSettings();
  return {
    ...settings,
    apiKeySet: secretStore.hasGlobalApiKey(),
  };
}

export function saveSettings(input: LlmSettingsUpdate): GlobalLlmSettings {
  validateModels(input.models, input.defaultModelId);
  if (input.apiKey?.trim()) {
    secretStore.setGlobalApiKey(input.apiKey.trim());
  } else if (input.clearApiKey) {
    secretStore.clearGlobalApiKey();
  }
  const next: PersistedSettings = {
    baseUrl: input.baseUrl.trim(),
    models: input.models,
    defaultModelId: input.defaultModelId,
    requestTimeoutMs: input.requestTimeoutMs,
  };
  writeJsonFileAtomic(settingsPath(), { version: 1, ...next });
  return getPublicSettings();
}

export function resolveKeyForModelFetch(input: {
  apiKey?: string;
  nodeId?: string;
}): string | undefined {
  if (input.apiKey?.trim()) return input.apiKey.trim();
  if (input.nodeId) {
    const nodeKey = secretStore.getNodeApiKey(input.nodeId);
    if (nodeKey) return nodeKey;
  }
  return secretStore.getGlobalApiKey();
}

export function resolveNodeApiKey(nodeId: string, useGlobal: boolean): string | undefined {
  if (!useGlobal) {
    const nodeKey = secretStore.getNodeApiKey(nodeId);
    if (nodeKey) return nodeKey;
  }
  return secretStore.getGlobalApiKey();
}

export function hasNodeApiKey(nodeId: string): boolean {
  return secretStore.hasNodeApiKey(nodeId);
}

export function saveNodeApiKey(nodeId: string, plain: string): void {
  secretStore.setNodeApiKey(nodeId, plain);
}

export function clearNodeApiKey(nodeId: string): void {
  secretStore.clearNodeApiKey(nodeId);
}
