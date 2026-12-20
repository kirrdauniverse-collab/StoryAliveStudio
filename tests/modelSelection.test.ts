import { describe, expect, test } from 'bun:test';
import { buildInitialModelCandidates } from '../services/ai/modelSelection';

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
