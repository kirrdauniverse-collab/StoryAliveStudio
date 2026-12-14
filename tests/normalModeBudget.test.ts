import { afterEach, describe, expect, test } from 'bun:test';
import { beginNormalModeBudget, endNormalModeBudget, recordNormalModeAttempt, recordNormalModeError, getNormalModeBudgetSnapshot, NORMAL_MODE_MAX_ATTEMPTS, NORMAL_MODE_MAX_DURATION_MS, raceWithNormalModeDeadline, runDirectNormalModeOperation, raceWithAbort, registerActiveGeneration, getActiveGenerationSnapshot, abortAllActiveGenerations } from '../services/ai/normalModeBudget';
describe('normalModeBudget', () => {
  let scope: string | null = null;
  afterEach(() => { if (scope) endNormalModeBudget(scope); scope = null; });
  test('shares one visible attempt counter across joined calls', () => {
    scope = beginNormalModeBudget(); const first = recordNormalModeAttempt('model-a');
    const nested = beginNormalModeBudget(); const second = recordNormalModeAttempt('model-b');
    expect(first?.attempts).toBe(1); expect(second?.attempts).toBe(2); expect(second?.currentModel).toBe('model-b');
    endNormalModeBudget(nested);
  });
  test('tracks last error and bounded defaults', () => {
    scope = beginNormalModeBudget(); recordNormalModeAttempt('model-a'); recordNormalModeError('HTTP 429 quota');
    const current = getNormalModeBudgetSnapshot();
    expect(current.lastError).toContain('429'); expect(current.maxAttempts).toBe(NORMAL_MODE_MAX_ATTEMPTS);
    expect(current.maxDurationMs).toBe(NORMAL_MODE_MAX_DURATION_MS);
  });
  test('refuses attempts after the global attempt budget is exhausted', () => {
    scope = beginNormalModeBudget();
    for (let i = 0; i < NORMAL_MODE_MAX_ATTEMPTS; i++) expect(recordNormalModeAttempt('model-a')).not.toBeNull();
    expect(recordNormalModeAttempt('model-a')).toBeNull();
    expect(getNormalModeBudgetSnapshot().attempts).toBe(NORMAL_MODE_MAX_ATTEMPTS);
  });
  test('deadline wrapper leaves fast responses intact', async () => {
    scope = beginNormalModeBudget(); await expect(raceWithNormalModeDeadline(Promise.resolve('ok'))).resolves.toBe('ok');
  });
  test('direct generation enters the shared budget and reports its model', async () => {
    const result = await runDirectNormalModeOperation('direct-image-model', async () => 'image-data');
    expect(result).toBe('image-data');
    expect(getNormalModeBudgetSnapshot().active).toBe(false);
  });
  test('direct generation bypasses the normal budget during night shift', async () => {
    scope = beginNormalModeBudget();
    const before = getNormalModeBudgetSnapshot().attempts;
    await runDirectNormalModeOperation('night-video-model', async () => 'video-data', { nightShift: true });
    expect(getNormalModeBudgetSnapshot().attempts).toBe(before);
  });
  test('direct generation receives cancellation signal', async () => {
    const controller = new AbortController();
    const pending = runDirectNormalModeOperation('direct-audio-model', signal => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
    }), { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toHaveProperty('name', 'AbortError');
  });
  test('abort race returns promptly when a provider ignores its signal', async () => {
    const controller = new AbortController();
    const pending = raceWithAbort(new Promise<string>(() => {}), controller.signal);
    controller.abort();
    await expect(pending).rejects.toHaveProperty('name', 'AbortError');
  });
  test('global stop interrupts all registered direct generation controllers', () => {
    const controller = new AbortController(); const unregister = registerActiveGeneration(controller, 'global-stop-test', true);
    expect(getActiveGenerationSnapshot().activeCount).toBe(1); expect(abortAllActiveGenerations()).toBe(1);
    expect(controller.signal.aborted).toBe(true); unregister(); expect(getActiveGenerationSnapshot().activeCount).toBe(0);
  });
  test('has a fixed thirty-minute deadline', () => { expect(NORMAL_MODE_MAX_DURATION_MS).toBe(30 * 60 * 1000); });
  test('ending the last scope deactivates the budget', () => {
    scope = beginNormalModeBudget(); endNormalModeBudget(scope); scope = null;
    expect(getNormalModeBudgetSnapshot().active).toBe(false);
  });
});