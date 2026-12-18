import { createDefaultReasoningLevels, type LlmModelConfig, type ReasoningLevel } from './schemas';

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function firstString(record: JsonRecord, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

function asPositiveInt(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.round(value);
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
  }
  return undefined;
}

function firstNumber(record: JsonRecord, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = asPositiveInt(record[key]);
    if (value !== undefined) return value;
  }
  return undefined;
}

const CONTEXT_HINTS: ReadonlyArray<[RegExp, number]> = [
  [/gemini/i, 1_000_000],
  [/gpt-4\.1/i, 1_000_000],
  [/claude/i, 200_000],
  [/kimi|moonshot/i, 256_000],
  [/deepseek/i, 128_000],
  [/qwen/i, 131_072],
  [/llama/i, 131_072],
  [/glm/i, 128_000],
];

export function inferContextWindow(modelId: string): number {
  for (const [pattern, value] of CONTEXT_HINTS) {
    if (pattern.test(modelId)) return value;
  }
  return 128_000;
}

export function inferReasoningSupport(modelId: string): boolean {
  return /(^|[/:_.-])(o1|o3|o4|r1|reasoner|thinking|reasoning|qwq)([/:_.-]|$)|gpt-5|deepseek-r1|qwen3.*(thinking|r1)|claude.*(thinking|extended)/i.test(
    modelId,
  );
}

export function parseReasoningLevels(raw: unknown): ReasoningLevel[] | null {
  if (!Array.isArray(raw)) return null;
  const levels: ReasoningLevel[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    let label: string | undefined;
    let value: string | undefined;
    if (typeof item === 'string') {
      label = item.trim();
      value = item.trim();
    } else if (isRecord(item)) {
      value = firstString(item, ['value', 'id', 'name', 'effort']);
      label = firstString(item, ['label', 'displayName', 'name', 'title']) ?? value;
    }
    if (!label || !value) continue;
    if (seen.has(label)) continue;
    seen.add(label);
    levels.push({ label, value });
    if (levels.length >= 30) break;
  }
  return levels.length > 0 ? levels : null;
}

export function normalizeFetchedModel(raw: unknown): LlmModelConfig | null {
  const item: unknown = typeof raw === 'string' ? { id: raw } : raw;
  if (!isRecord(item)) return null;
  const id = firstString(item, ['id', 'name', 'model', 'model_name']);
  if (!id) return null;

  const contextWindow =
    firstNumber(item, [
      'context_window',
      'context_length',
      'max_context_length',
      'max_context_tokens',
      'max_input_tokens',
      'input_token_limit',
      'contextWindow',
      'contextLength',
    ]) ?? inferContextWindow(id);
  const maxOutputTokens = firstNumber(item, [
    'max_output_tokens',
    'max_completion_tokens',
    'maxOutputTokens',
  ]);

  let levels = parseReasoningLevels(
    item['reasoning_levels'] ??
      item['reasoningLevels'] ??
      item['reasoning_efforts'] ??
      item['reasoningEfforts'],
  );
  let reasoningEnabled: boolean;
  if (levels && levels.length > 0) {
    reasoningEnabled = true;
  } else {
    const flag = item['supports_reasoning'] ?? item['supportsReasoning'] ?? item['reasoning'];
    if (typeof flag === 'boolean') reasoningEnabled = flag;
    else reasoningEnabled = inferReasoningSupport(id);
    levels = reasoningEnabled ? createDefaultReasoningLevels() : [];
  }

  const model: LlmModelConfig = {
    id,
    contextWindow,
    reasoningEnabled,
    reasoningLevels: levels ?? [],
  };
  if (maxOutputTokens !== undefined) model.maxOutputTokens = maxOutputTokens;
  return model;
}

export function extractModelItems(payload: unknown): unknown[] | null {
  if (Array.isArray(payload)) return payload;
  if (!isRecord(payload)) return null;
  if (Array.isArray(payload['data'])) return payload['data'];
  if (Array.isArray(payload['models'])) return payload['models'];
  if (isRecord(payload['data']) && Array.isArray(payload['data']['models'])) {
    return payload['data']['models'];
  }
  return null;
}
