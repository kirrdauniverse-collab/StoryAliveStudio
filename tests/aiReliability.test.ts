import { describe, expect, test } from 'bun:test';
import { isExplicitEmptySuggestionArray, isInvalidAIOutputError } from '../services/ai/aiOutputValidation';
import {
  needsThinkingSuppression,
  prepareLocalMessages,
  localThinkingRequestFields,
  resolveLocalMaxTokens,
} from '../services/ai/localModelGuard';

describe('AI output validation', () => {
  test('accepts only an explicit empty JSON array as a no-corrections result', () => {
    expect(isExplicitEmptySuggestionArray('[]')).toBe(true);
    expect(isExplicitEmptySuggestionArray('  []  ')).toBe(true);
    expect(isExplicitEmptySuggestionArray('```json\n[]\n```')).toBe(true);
    expect(isExplicitEmptySuggestionArray('{"suggestions":[]}')).toBe(true);
    expect(isExplicitEmptySuggestionArray('{"suggestions":[{"id":"x"}],"data":[]}')).toBe(false);
    expect(isExplicitEmptySuggestionArray('')).toBe(false);
    expect(isExplicitEmptySuggestionArray('A szöveg rendben van.')).toBe(false);
    expect(isExplicitEmptySuggestionArray('[{bad json]')).toBe(false);
    expect(isExplicitEmptySuggestionArray('[{"originalSnippet":"x"}]')).toBe(false);
  });

  test('identifies invalid model output without classifying rate limits', () => {
    expect(isInvalidAIOutputError(new Error('INVALID_AI_OUTPUT: bad JSON'))).toBe(true);
    expect(isInvalidAIOutputError(new Error('EMPTY_RESPONSE'))).toBe(true);
    expect(isInvalidAIOutputError(new Error('A modell üres választ adott.'))).toBe(true);
    expect(isInvalidAIOutputError(new Error('429 rate limit'))).toBe(false);
    expect(isInvalidAIOutputError(new Error('fetch failed'))).toBe(false);
  });
});

describe('local model safeguards', () => {
  test('detects Qwen3 and thinking models, but leaves ordinary models alone', () => {
    expect(needsThinkingSuppression('Qwen3-8B-Instruct')).toBe(true);
    expect(needsThinkingSuppression('llama3.1:8b')).toBe(false);
    expect(needsThinkingSuppression('uncensored-thinking_gguf')).toBe(true);
  });

  test('adds a no-think instruction without mutating the input', () => {
    const original = [{ role: 'user' as const, content: 'Return JSON.' }];
    const prepared = prepareLocalMessages(original, 'Qwen3-8B');
    expect(prepared[0].role).toBe('system');
    expect(prepared[0].content).toContain('/no_think');
    expect(prepared[1].content).toBe('Return JSON.');
    expect(original).toHaveLength(1);
  });

  test('sets the compatible thinking flag only for thinking models', () => {
    expect(localThinkingRequestFields('Qwen3-8B')).toEqual({
      chat_template_kwargs: { enable_thinking: false },
    });
    expect(localThinkingRequestFields('llama3.1')).toEqual({});
  });

  test('caps local output tokens and supplies a safe default', () => {
    expect(resolveLocalMaxTokens(16_384)).toBe(8_192);
    expect(resolveLocalMaxTokens(2_000)).toBe(2_000);
    expect(resolveLocalMaxTokens(undefined)).toBe(4_096);
    expect(resolveLocalMaxTokens(1)).toBe(64);
  });
});
