import { describe, expect, test } from 'bun:test';
import {
  advancePromptStrategyCount,
  buildInitialModelCandidates,
  getRefusalStrategyAction,
  isAiRefusalError,
} from '../services/ai/modelSelection';

describe('AI retry strategy policy', () => {
  test('advances prompt strategy only for a recognized content refusal', () => {
    expect(isAiRefusalError(new Error('AI_REFUSAL: content policy'))).toBe(true);
    expect(isAiRefusalError(new Error('I cannot help with that request.'))).toBe(true);
    expect(isAiRefusalError(new Error('Nem áll módomban ezt a kérést teljesíteni.'))).toBe(true);
    expect(isAiRefusalError(new Error('fetch failed'))).toBe(false);
    expect(isAiRefusalError(new Error('429 rate limit'))).toBe(false);
    expect(isAiRefusalError(new Error('The character says: I cannot leave.'))).toBe(false);
  });

  test('keeps the same strategy through technical retries and advances after refusal', () => {
    let strategyCount = 0;
    strategyCount = advancePromptStrategyCount(strategyCount, new Error('fetch failed'));
    expect(strategyCount).toBe(0);
    strategyCount = advancePromptStrategyCount(strategyCount, new Error('AI_REFUSAL: blocked'));
    expect(strategyCount).toBe(1);
    strategyCount = advancePromptStrategyCount(strategyCount, new Error('timeout'));
    expect(strategyCount).toBe(1);
  });
});

describe('AI refusal strategy actions', () => {
  test('retry_strategies never requests a model switch, regardless of refusal count', () => {
    expect(getRefusalStrategyAction('retry_strategies', 1)).toBe('retry_strategy');
    expect(getRefusalStrategyAction('retry_strategies', 50)).toBe('retry_strategy');
  });

  test('both mode tries three strategies before switching, while switch_model switches immediately', () => {
    expect(getRefusalStrategyAction('both', 1)).toBe('retry_strategy');
    expect(getRefusalStrategyAction('both', 3)).toBe('retry_strategy');
    expect(getRefusalStrategyAction('both', 4)).toBe('switch_model');
    expect(getRefusalStrategyAction('switch_model', 1)).toBe('switch_model');
  });
});

describe('AI model selection policy', () => {
  test('disabled fallback retries only the explicitly requested model', () => {
    expect(buildInitialModelCandidates({
      requestedModelId: 'local:qwen3-4b',
      selectedModelId: 'gemini-2.5-flash',
      bestModelId: 'openai',
      hasAnyApiKey: false,
      fallbackEnabled: false,
    })).toEqual(['local:qwen3-4b']);
  });

  test('disabled fallback uses the saved selection for auto requests, without adding Pollinations', () => {
    expect(buildInitialModelCandidates({
      requestedModelId: 'auto',
      selectedModelId: 'local:qwen3-4b',
      bestModelId: 'openai',
      hasAnyApiKey: false,
      fallbackEnabled: false,
    })).toEqual(['local:qwen3-4b']);
  });

  test('disabled fallback uses the best model only when no saved selection exists', () => {
    expect(buildInitialModelCandidates({
      requestedModelId: 'auto-efficient',
      selectedModelId: null,
      bestModelId: 'gemini-2.5-flash',
      hasAnyApiKey: false,
      fallbackEnabled: false,
    })).toEqual(['gemini-2.5-flash']);
  });

  test('enabled fallback retains the requested model first and appends fallback candidates', () => {
    expect(buildInitialModelCandidates({
      requestedModelId: 'local:qwen3-4b',
      selectedModelId: 'gemini-2.5-flash',
      bestModelId: 'openai',
      hasAnyApiKey: false,
      fallbackEnabled: true,
    })).toEqual(['local:qwen3-4b', 'openai', 'gemini-2.5-flash']);
  });
});
