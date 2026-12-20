/** Guards for distinguishing a real no-op result from malformed AI output. */

/**
 * Only a literal JSON empty array (or a known wrapper containing one) means
 * "there are no corrections". Empty, truncated, prose, and malformed JSON
 * responses must be treated as failed model output so fallback can run.
 */
export function isExplicitEmptySuggestionArray(raw: string): boolean {
  const text = String(raw ?? '')
    .trim()
    .replace(/^\uFEFF/, '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  try {
    const parsed: unknown = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.length === 0;
    if (parsed && typeof parsed === 'object') {
      const record = parsed as Record<string, unknown>;
      for (const key of ['suggestions', 'results', 'items', 'data', 'changes', 'edits', 'output']) {
        if (Object.prototype.hasOwnProperty.call(record, key)) {
          return Array.isArray(record[key]) && (record[key] as unknown[]).length === 0;
        }
      }
    }
  } catch {
    // Invalid JSON is not a valid "nothing to change" response.
  }
  return false;
}

/** True only for invalid/empty model output, not rate limits or network errors. */
export function isInvalidAIOutputError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /\bINVALID_AI_OUTPUT\b|\bEMPTY_RESPONSE\b|üres választ adott|empty response/i.test(message);
}
