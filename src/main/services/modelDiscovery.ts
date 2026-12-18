import type { LlmModelConfig } from '@shared/schemas';
import { extractModelItems, normalizeFetchedModel } from '@shared/modelMeta';

export interface ChatMessageInput {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface FetchModelsResponse {
  models: LlmModelConfig[];
  endpoint: string;
  messages: string[];
}

export function normalizeApiBase(raw: string): string {
  return raw
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/(chat\/completions|completions|models)$/i, '')
    .replace(/\/+$/, '');
}

export function buildApiUrls(baseUrl: string, suffix: 'models' | 'chat/completions'): string[] {
  const base = normalizeApiBase(baseUrl);
  if (!base) return [];
  if (/\/v\d+(?:\.\d+)?(?:beta\d*)?$/i.test(base) || /\/openai$/i.test(base)) {
    return [`${base}/${suffix}`];
  }
  return [`${base}/v1/${suffix}`, `${base}/${suffix}`];
}

function extractErrorDetail(payload: unknown): string | null {
  if (typeof payload === 'string') return payload.trim() || null;
  if (typeof payload !== 'object' || payload === null) return null;
  const record = payload as Record<string, unknown>;
  const error = record['error'];
  if (typeof error === 'string' && error.trim()) return error.trim();
  if (typeof error === 'object' && error !== null) {
    const message = (error as Record<string, unknown>)['message'];
    if (typeof message === 'string' && message.trim()) return message.trim();
  }
  for (const key of ['message', 'detail', 'msg']) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

async function describeHttpError(response: Response): Promise<string> {
  let detail = '';
  try {
    const text = await response.text();
    if (text) {
      try {
        detail = extractErrorDetail(JSON.parse(text) as unknown) ?? text.slice(0, 300);
      } catch {
        detail = text.slice(0, 300);
      }
    }
  } catch {
    // ignore body read failures; status still explains the failure
  }
  return `模型接口返回 ${response.status}${detail ? `：${detail}` : ''}`;
}

async function fetchJsonWithFallback(
  urls: string[],
  init: RequestInit,
  timeoutMs: number,
): Promise<{ payload: unknown; endpoint: string }> {
  if (urls.length === 0) throw new Error('未填写模型 API 地址');
  let lastError: string | null = null;
  for (const url of urls) {
    let response: Response;
    try {
      response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      const name = error instanceof Error ? error.name : '';
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new Error('模型接口请求超时', { cause: error });
      }
      throw new Error(
        `无法连接模型接口：${error instanceof Error ? error.message : String(error)}`,
        {
          cause: error,
        },
      );
    }
    if (response.ok) {
      try {
        return { payload: (await response.json()) as unknown, endpoint: url };
      } catch {
        throw new Error('模型接口返回的内容不是有效 JSON');
      }
    }
    if (response.status === 404 || response.status === 405) {
      lastError = await describeHttpError(response);
      continue;
    }
    throw new Error(await describeHttpError(response));
  }
  throw new Error(lastError ?? '模型接口请求失败');
}

export async function fetchModelsFromApi(params: {
  baseUrl: string;
  apiKey?: string;
  timeoutMs?: number;
}): Promise<FetchModelsResponse> {
  const urls = buildApiUrls(params.baseUrl, 'models');
  if (urls.length === 0) throw new Error('未填写模型 API 地址');
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (params.apiKey) headers['Authorization'] = `Bearer ${params.apiKey}`;
  const { payload, endpoint } = await fetchJsonWithFallback(
    urls,
    { method: 'GET', headers },
    params.timeoutMs ?? 30_000,
  );
  const items = extractModelItems(payload);
  if (!items) throw new Error('模型接口响应中没有找到模型列表');
  const models: LlmModelConfig[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const model = normalizeFetchedModel(item);
    if (!model || seen.has(model.id)) continue;
    seen.add(model.id);
    models.push(model);
  }
  if (models.length === 0) throw new Error('模型接口没有返回任何模型');
  return {
    models,
    endpoint,
    messages: [`已从 ${endpoint} 获取 ${models.length} 个模型`],
  };
}

export function extractChatContent(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const choices = (payload as Record<string, unknown>)['choices'];
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const first = choices[0];
  if (typeof first !== 'object' || first === null) return null;
  const message = (first as Record<string, unknown>)['message'];
  if (typeof message === 'object' && message !== null) {
    const content = (message as Record<string, unknown>)['content'];
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      return content
        .map((part) => {
          if (typeof part === 'string') return part;
          if (typeof part === 'object' && part !== null) {
            const text = (part as Record<string, unknown>)['text'];
            return typeof text === 'string' ? text : '';
          }
          return '';
        })
        .join('');
    }
  }
  const text = (first as Record<string, unknown>)['text'];
  return typeof text === 'string' ? text : null;
}

export async function chatCompletion(params: {
  baseUrl: string;
  apiKey?: string;
  model: LlmModelConfig;
  messages: ChatMessageInput[];
  reasoningValue?: string;
  timeoutMs: number;
}): Promise<string> {
  const urls = buildApiUrls(params.baseUrl, 'chat/completions');
  if (urls.length === 0) throw new Error('未填写模型 API 地址');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.apiKey) headers['Authorization'] = `Bearer ${params.apiKey}`;
  const body: Record<string, unknown> = {
    model: params.model.id,
    messages: params.messages,
    stream: false,
  };
  if (params.model.reasoningEnabled && params.reasoningValue) {
    body['reasoning_effort'] = params.reasoningValue;
  }
  const { payload } = await fetchJsonWithFallback(
    urls,
    { method: 'POST', headers, body: JSON.stringify(body) },
    params.timeoutMs,
  );
  const content = extractChatContent(payload);
  if (content === null) throw new Error('模型响应中没有可用的文本内容');
  return content;
}
