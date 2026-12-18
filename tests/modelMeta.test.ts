import { describe, expect, it } from 'vitest';
import {
  extractModelItems,
  inferContextWindow,
  inferReasoningSupport,
  normalizeFetchedModel,
  parseReasoningLevels,
} from '@shared/modelMeta';
import {
  buildApiUrls,
  extractChatContent,
  normalizeApiBase,
} from '../src/main/services/modelDiscovery';

describe('model metadata inference', () => {
  it('normalizes OpenAI-compatible model entries', () => {
    const model = normalizeFetchedModel({
      id: 'deepseek-reasoner',
      context_length: 128000,
      max_output_tokens: 8192,
      reasoning_levels: ['low', 'high'],
    });
    expect(model).toMatchObject({
      id: 'deepseek-reasoner',
      contextWindow: 128000,
      maxOutputTokens: 8192,
      reasoningEnabled: true,
      reasoningLevels: [
        { label: 'low', value: 'low' },
        { label: 'high', value: 'high' },
      ],
    });
  });

  it('infers metadata from model ids when the API gives none', () => {
    expect(inferContextWindow('gemini-2.5-pro')).toBe(1_000_000);
    expect(inferContextWindow('claude-sonnet')).toBe(200_000);
    expect(inferContextWindow('custom-model')).toBe(128_000);
    expect(inferReasoningSupport('o3-mini')).toBe(true);
    expect(inferReasoningSupport('deepseek-reasoner')).toBe(true);
    expect(inferReasoningSupport('deepseek-chat')).toBe(false);
    const model = normalizeFetchedModel({ id: 'plain-model' });
    expect(model?.reasoningEnabled).toBe(false);
    expect(model?.reasoningLevels).toEqual([]);
  });

  it('parses string/object reasoning levels and extracts list payloads', () => {
    expect(parseReasoningLevels(['low', { label: '高', value: 'high' }])).toEqual([
      { label: 'low', value: 'low' },
      { label: '高', value: 'high' },
    ]);
    expect(parseReasoningLevels(null)).toBeNull();
    expect(extractModelItems({ data: [{ id: 'a' }] })).toEqual([{ id: 'a' }]);
    expect(extractModelItems({ models: ['a'] })).toEqual(['a']);
    expect(extractModelItems({ unexpected: true })).toBeNull();
  });
});

describe('chat completions helpers', () => {
  it('normalizes base urls and tries versioned paths first', () => {
    expect(normalizeApiBase('https://api.example.com/v1/')).toBe('https://api.example.com/v1');
    expect(normalizeApiBase('https://api.example.com/v1/chat/completions')).toBe(
      'https://api.example.com/v1',
    );
    expect(buildApiUrls('https://api.example.com', 'models')).toEqual([
      'https://api.example.com/v1/models',
      'https://api.example.com/models',
    ]);
    expect(buildApiUrls('https://api.example.com/v1', 'chat/completions')).toEqual([
      'https://api.example.com/v1/chat/completions',
    ]);
    expect(
      buildApiUrls('https://generativelanguage.googleapis.com/v1beta/openai/', 'models'),
    ).toEqual(['https://generativelanguage.googleapis.com/v1beta/openai/models']);
  });

  it('extracts text from common completion response shapes', () => {
    expect(extractChatContent({ choices: [{ message: { content: 'hello' } }] })).toBe('hello');
    expect(
      extractChatContent({
        choices: [
          {
            message: {
              content: [
                { type: 'text', text: 'a' },
                { type: 'text', text: 'b' },
              ],
            },
          },
        ],
      }),
    ).toBe('ab');
    expect(extractChatContent({ choices: [{ text: 'legacy' }] })).toBe('legacy');
    expect(extractChatContent({ choices: [] })).toBeNull();
  });
});
