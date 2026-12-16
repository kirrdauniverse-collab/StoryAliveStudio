/** 2026-12-16 laptopos teszt javításainak regressziós tesztjei. */
import { describe, expect, test } from 'bun:test';

// A getModelConfig a szolgáltatóbeállításokat is olvassa, ezért a tesztnek
// saját localStorage-stub kell, nem függhet más tesztfájlok betöltési sorrendjétől.
const store = new Map<string, string>();
(globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
};
import {
    abortAllActiveGenerations, clearUserAbortRequest, isUserAbortRequested,
    recordNightShiftAttempt, getNightShiftStatusSnapshot, registerActiveGeneration,
} from '../services/ai/normalModeBudget';
import { summarizeRun } from '../services/ai/runLog';
import { getModelConfig } from '../services/ai/aiBase';

describe('felhasználói megszakítás', () => {
    test('a Megszakítás jelzőt állít és eltünteti az éjjeli sávot', () => {
        clearUserAbortRequest();
        recordNightShiftAttempt('teszt-modell');
        expect(getNightShiftStatusSnapshot().active).toBe(true);
        const controller = new AbortController();
        const unregister = registerActiveGeneration(controller, 'teszt-modell', true);
        abortAllActiveGenerations();
        expect(isUserAbortRequested()).toBe(true);
        expect(controller.signal.aborted).toBe(true);
        expect(getNightShiftStatusSnapshot().active).toBe(false);
        unregister();
        clearUserAbortRequest();
        expect(isUserAbortRequested()).toBe(false);
    });
});

describe('futásösszegzés csomagonként', () => {
    test('öt csomagból öt rendben, nem kötegszám', () => {
        const chunks = [0, 1, 2, 3, 4].map(i => ({
            index: i, model: 'm', status: 'ok' as const, startedAt: 0, finishedAt: 1,
            inputLength: 10, inputHash: 'x', suggestionCount: 1,
        }));
        const s = summarizeRun({ id: 'r', mode: 'fix', model: 'm', startedAt: 0, totalChunks: 5, chunks });
        expect(s).toContain('5 csomag: 5 rendben');
    });
});

describe('modellosztályozás', () => {
    test('a ministral nem flash/mini osztályú', () => {
        expect(getModelConfig('ministral-8b-latest').concurrency).toBe(1);
    });
    test('a valódi mini modell gyors osztályú marad', () => {
        expect(getModelConfig('gpt-4o-mini').concurrency).toBe(3);
    });
});
