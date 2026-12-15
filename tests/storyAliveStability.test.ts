import { describe, expect, test } from 'bun:test';
import { resolveNightShiftEnabled, recordNightShiftAttempt, clearNightShiftStatus, getNightShiftStatusSnapshot } from '../services/ai/normalModeBudget';
import { inferProviderFromModelId, stripProviderPrefix } from '../services/ai/aiBase';

describe('Kör A stabilitás', () => {
  test('éjjeli mód alapérték egységes: hiányzó = bekapcsolt', () => {
    expect(resolveNightShiftEnabled(undefined)).toBe(true);
    expect(resolveNightShiftEnabled(null)).toBe(true);
    expect(resolveNightShiftEnabled(true)).toBe(true);
    expect(resolveNightShiftEnabled(false)).toBe(false);
  });
  test('éjjeli státusz mozdul: modell, próbálkozás, hiba', () => {
    clearNightShiftStatus();
    recordNightShiftAttempt('local:qwen/qwen3.5-4b');
    recordNightShiftAttempt('local:qwen/qwen3.5-4b', 'timeout');
    const s = getNightShiftStatusSnapshot();
    expect(s.active).toBe(true);
    expect(s.attempts).toBe(1);
    expect(s.status).toContain('Éjjeli mód');
    expect(s.status).toContain('qwen');
    expect(s.status).toContain('timeout');
    clearNightShiftStatus();
    expect(getNightShiftStatusSnapshot().active).toBe(false);
  });
  test('local: prefix helyi provider, felhőminta nem nyeli el', () => {
    expect(inferProviderFromModelId('local:qwen/qwen3.5-4b')).toBe('local');
    expect(inferProviderFromModelId('local:mistral-7b')).toBe('local');
    expect(stripProviderPrefix('local:qwen/qwen3.5-4b')).toBe('qwen/qwen3.5-4b');
  });
});
