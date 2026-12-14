import { afterEach, describe, expect, test } from 'bun:test';
import { beginNormalModeBudget, endNormalModeBudget, recordNormalModeAttempt, recordNormalModeError, getNormalModeBudgetSnapshot, NORMAL_MODE_MAX_ATTEMPTS, NORMAL_MODE_MAX_DURATION_MS, raceWithNormalModeDeadline } from '../services/ai/normalModeBudget';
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
  test('status exposes elapsed time, model and last error', () => {
    scope = beginNormalModeBudget();
    recordNormalModeAttempt('model-status');
    recordNormalModeError('HTTP 503');
    const status = getNormalModeBudgetSnapshot().status;
    expect(status).toContain('model-status');
    expect(status).toContain('HTTP 503');
    expect(status).toContain('perc');
  });
  test('has a fixed thirty-minute deadline', () => {
    expect(NORMAL_MODE_MAX_DURATION_MS).toBe(30 * 60 * 1000);
  });
  test('ending the last scope deactivates the budget', () => {
    scope = beginNormalModeBudget(); endNormalModeBudget(scope); scope = null;
    expect(getNormalModeBudgetSnapshot().active).toBe(false);
  });
});