import { describe, expect, mock, test } from 'bun:test';

const settings: Record<string, any> = {
  enableAutoFallback: false,
  nightShiftEnabled: false,
  apiRetryInterval: 0.001,
  apiMaxRetries: 3,
};

mock.module('./aiBase', () => ({
  getProviderSettings: () => settings,
  getAvailableModels: () => [],
  getBestModelForTask: () => ({ id: 'test-model' }),
  inferProviderFromModelId: () => 'openai',
  getRawApiKey: () => null,
}));

mock.module('../loggerService', () => ({
  logger: {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
    system: () => undefined,
  },
}));

const { runWithFallback } = await import('./aiFallback');

describe('runWithFallback prompt strategy counter', () => {
  test('technical retries keep the same strategy and the selected model', async () => {
    const attempts: Array<{ modelId: string; retryCount: number }> = [];
    let calls = 0;

    const result = await runWithFallback(async (modelId, retryCount) => {
      attempts.push({ modelId, retryCount });
      calls++;
      if (calls === 1) throw new Error('fetch failed');
      return 'ok';
    }, 'local:test-model');

    expect(result).toBe('ok');
    expect(attempts).toEqual([
      { modelId: 'local:test-model', retryCount: 0 },
      { modelId: 'local:test-model', retryCount: 0 },
    ]);
  });

  test('only an explicit refusal advances strategy; later technical retry keeps it', async () => {
    const attempts: Array<{ modelId: string; retryCount: number }> = [];
    let calls = 0;

    const result = await runWithFallback(async (modelId, retryCount) => {
      attempts.push({ modelId, retryCount });
      calls++;
      if (calls === 1) throw new Error('AI_REFUSAL: content blocked');
      if (calls === 2) throw new Error('timeout');
      return 'ok';
    }, 'local:test-model');

    expect(result).toBe('ok');
    expect(attempts).toEqual([
      { modelId: 'local:test-model', retryCount: 0 },
      { modelId: 'local:test-model', retryCount: 1 },
      { modelId: 'local:test-model', retryCount: 1 },
    ]);
  });
});
