function isCjkCodePoint(cp: number): boolean {
  return (
    (cp >= 0x3400 && cp <= 0x9fff) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0x3040 && cp <= 0x30ff) ||
    (cp >= 0xac00 && cp <= 0xd7af) ||
    (cp >= 0x20000 && cp <= 0x2fa1f) ||
    (cp >= 0x3000 && cp <= 0x303f) ||
    (cp >= 0xff00 && cp <= 0xffef)
  );
}

/**
 * Tokenizer-agnostic rough estimate: one token per CJK character, ~4 ASCII
 * characters per token. Used only for budgeting/warnings, never exact billing.
 */
export function estimateTokens(text: string): number {
  let cjk = 0;
  let other = 0;
  for (const char of text) {
    const cp = char.codePointAt(0) ?? 0;
    if (isCjkCodePoint(cp)) cjk += 1;
    else other += 1;
  }
  return cjk + Math.ceil(other / 4);
}

export function truncateTextToTokenBudget(
  text: string,
  maxTokens: number,
): { text: string; truncated: boolean } {
  if (maxTokens <= 0) return { text: '', truncated: text.length > 0 };
  if (estimateTokens(text) <= maxTokens) return { text, truncated: false };

  let used = 0;
  let end = 0;
  for (const char of text) {
    const cp = char.codePointAt(0) ?? 0;
    const cost = isCjkCodePoint(cp) ? 1 : 0.25;
    if (used + cost > maxTokens) break;
    used += cost;
    end += char.length;
  }
  return { text: text.slice(0, end), truncated: true };
}
