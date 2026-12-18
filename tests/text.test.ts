import { describe, expect, it } from 'vitest';
import { estimateTokens, truncateTextToTokenBudget } from '@shared/text';

describe('token estimation helpers', () => {
  it('counts CJK characters heavier than ASCII', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('你好')).toBe(2);
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('你好abcd')).toBe(3);
  });

  it('truncates text to a token budget', () => {
    const text = '你好世界abcd';
    const budgeted = truncateTextToTokenBudget(text, 3);
    expect(budgeted.truncated).toBe(true);
    expect(budgeted.text).toBe('你好世');
    expect(truncateTextToTokenBudget(text, 100)).toEqual({ text, truncated: false });
  });
});
