/**
 * tests/fallbackPolicy.test.ts
 *
 * A 4. javítási kör 1. részének regressziós tesztjei:
 *  - típusos ProviderError besorolás (401/403/429/402/400, Retry-After, üres válasz),
 *  - normál mód: 401 → modellváltás, 429 → ugyanazon modell retry-ja,
 *  - éjjeli mód: 429 → először ugyanaz a modell; fallback-küszöb után válthat,
 *  - éjjeli mód: 401/refusal → modellváltás, ha a tartalék aktív; leállás, ha nem,
 *  - éjjeli mód: üres válasz / 5xx → ugyanazon modell retry-ja.
 *
 * Futtatás: `npm test` (bun test).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    ProviderError,
    assertNonEmptyResponse,
    classifyProviderError,
    createEmptyResponseError,
    getRetryAfterMs
} from '../services/ai/providerError';
import { decideFallbackAction, selectNextNightShiftModel, shouldAllowInvalidJsonModelRecovery, shouldRetryNightShiftInvalidJson, shouldRetryNightShiftRefusal, shouldSwitchModelAfterNightShiftRefusals, shouldSwitchNightShiftModelOnTransient } from '../services/ai/fallbackPolicy';

const night = (fallbackEnabled: boolean, attempt = 1) => ({
    nightShift: true,
    fallbackEnabled,
    attempt,
    retryIntervalMs: 5_000,
    backoffSchedule: [5, 10, 20, 60, 120, 240]
});

const normal = (fallbackEnabled = true, attempt = 1) => ({
    nightShift: false,
    fallbackEnabled,
    attempt,
    retryIntervalMs: 5_000
});

// ────────────────────────────────────────────────────────────────────────
// ProviderError besorolás
// ────────────────────────────────────────────────────────────────────────

test('401/403 → végleges (permanent), AUTH_FAILED', () => {
    for (const status of [401, 403]) {
        const err = classifyProviderError(new Error(`API hiba (${status}) [openai]: unauthorized`));
        assert.equal(err.status, status);
        assert.equal(err.kind, 'permanent');
        assert.equal(err.code, 'AUTH_FAILED');
        assert.equal(err.retryable, false);
    }
});

test('429 → átmeneti (transient), RATE_LIMIT', () => {
    const err = classifyProviderError(new Error('API hiba (429) [openrouter]: rate limit exceeded'));
    assert.equal(err.status, 429);
    assert.equal(err.kind, 'transient');
    assert.equal(err.code, 'RATE_LIMIT');
    assert.equal(err.retryable, true);
});

test('Retry-After fejléc másodpercben → retryAfterMs', () => {
    const error: any = new Error('too many requests');
    error.status = 429;
    error.response = { headers: { get: (name: string) => name.toLowerCase() === 'retry-after' ? '45' : null } };
    assert.equal(getRetryAfterMs(error), 45_000);
    assert.equal(classifyProviderError(error).retryAfterMs, 45_000);
});

test('Retry-After szövegből ("wait 30 seconds") → retryAfterMs', () => {
    const err = classifyProviderError(new Error('Rate limit exceeded. Please wait 30 seconds before your next request.'));
    assert.equal(err.status, 429);
    assert.equal(err.retryAfterMs, 30_000);
});

test('Pollinations 402 "free limit" → átmeneti rate limit, nem fizetési hiba', () => {
    const err = classifyProviderError(new Error('402 Free limit reached: 1 reply every 45 seconds per IP'));
    assert.equal(err.kind, 'transient');
    assert.equal(err.code, 'RATE_LIMIT');
    assert.ok((err.retryAfterMs || 0) >= 45_000);
});

test('400 "exhausted its output token limit" → átmeneti token limit', () => {
    const err = classifyProviderError(new Error('400 exhausted its output token limit'));
    assert.equal(err.kind, 'transient');
    assert.equal(err.code, 'TOKEN_LIMIT');
});

test('AI_REFUSAL → refusal kategória', () => {
    const err = classifyProviderError(new Error('AI_REFUSAL: Nem áll módomban ezt megírni.'));
    assert.equal(err.kind, 'refusal');
    assert.equal(err.code, 'AI_REFUSAL');
});

test('éjjeli 18+ refusal rotation: exactly three strategies, then model switch in both mode', () => {
    assert.equal(shouldRetryNightShiftRefusal('both', 1), true);
    assert.equal(shouldRetryNightShiftRefusal('both', 2), true);
    assert.equal(shouldRetryNightShiftRefusal('both', 3), false);
    assert.equal(shouldSwitchModelAfterNightShiftRefusals('both'), true);
});

test('éjjeli refusal strategy-only mode stops after three strategies without switching model', () => {
    assert.equal(shouldRetryNightShiftRefusal('retry_strategies', 1), true);
    assert.equal(shouldRetryNightShiftRefusal('retry_strategies', 2), true);
    assert.equal(shouldRetryNightShiftRefusal('retry_strategies', 3), false);
    assert.equal(shouldSwitchModelAfterNightShiftRefusals('retry_strategies'), false);
});

test('éjjeli model-only refusal mode skips strategy retries', () => {
    assert.equal(shouldRetryNightShiftRefusal('switch_model', 1), false);
    assert.equal(shouldSwitchModelAfterNightShiftRefusals('switch_model'), true);
});

test('éjjeli átmeneti hálózati/kvóta hibák ugyanazt a modellt tartják a fallback küszöbig', () => {
    for (const message of ['429 Too Many Requests / temporary quota', 'Failed to fetch', 'ECONNRESET', 'Network error', '503 Service Unavailable']) {
        for (const attempt of [1, 2, 20, 100]) {
            const decision = decideFallbackAction(new Error(message), night(true, attempt));
            assert.equal(decision.action, 'retry-same', `${message}, attempt ${attempt}`);
            assert.equal(decision.kind, 'transient');
        }
    }
    assert.equal(shouldSwitchNightShiftModelOnTransient(true, 1, 3), false);
    assert.equal(shouldSwitchNightShiftModelOnTransient(true, 2, 3), false);
    assert.equal(shouldSwitchNightShiftModelOnTransient(true, 3, 3), true);
    assert.equal(shouldSwitchNightShiftModelOnTransient(false, 3, 3), false);
});

test('AbortError → aborted, nem próbálható újra', () => {
    const abort = new Error('Aborted');
    abort.name = 'AbortError';
    const err = classifyProviderError(abort);
    assert.equal(err.kind, 'aborted');
});

test('TimeoutError → NEM aborted (átmeneti időtúllépés)', () => {
    const timeout = new Error('The operation was aborted due to timeout');
    timeout.name = 'TimeoutError';
    const err = classifyProviderError(timeout);
    assert.equal(err.kind, 'transient');
});

test('üres és csak whitespace válasz → EMPTY_RESPONSE hiba', () => {
    assert.throws(() => assertNonEmptyResponse('', 'google', 'gemini'), (e: any) => {
        assert.ok(e instanceof ProviderError);
        assert.equal(e.kind, 'empty');
        assert.equal(e.code, 'EMPTY_RESPONSE');
        return true;
    });
    assert.throws(() => assertNonEmptyResponse('   \n\t  ', 'openai', 'gpt'), (e: any) => e.kind === 'empty');
    assert.throws(() => assertNonEmptyResponse(null, 'puter'), (e: any) => e.kind === 'empty');
    assert.equal(assertNonEmptyResponse('ok', 'google'), 'ok');
});

test('createEmptyResponseError üzenete tartalmazza a modellt', () => {
    const err = createEmptyResponseError('mistral', 'open-mistral-nemo');
    assert.match(err.message, /open-mistral-nemo/);
    assert.equal(err.provider, 'mistral');
});

// ────────────────────────────────────────────────────────────────────────
// Normál mód
// ────────────────────────────────────────────────────────────────────────

test('normál mód: 401 → modellváltás', () => {
    const decision = decideFallbackAction(new Error('401 Unauthorized'), normal());
    assert.equal(decision.action, 'switch-model');
});

test('normál mód: 403 → modellváltás', () => {
    const decision = decideFallbackAction(new Error('403 Forbidden'), normal());
    assert.equal(decision.action, 'switch-model');
});

test('normál mód: 429 → ugyanazon modell retry-ja (majd a lánc vált)', () => {
    const decision = decideFallbackAction(new Error('429 rate limit'), normal());
    assert.equal(decision.action, 'retry-same');
    assert.ok(decision.waitMs >= 10_000);
});

test('normál mód: üres válasz → retry', () => {
    const decision = decideFallbackAction(new Error('A modell üres választ adott.'), normal());
    assert.equal(decision.action, 'retry-same');
});

// ────────────────────────────────────────────────────────────────────────
// Éjjeli mód
// ────────────────────────────────────────────────────────────────────────

test('éjjeli mód: egy 429 döntés ugyanazzal a modellel próbálkozik újra', () => {
    const decision = decideFallbackAction(new Error('429 rate limit'), night(true));
    assert.equal(decision.action, 'retry-same');
    assert.equal(decision.kind, 'transient');
});

test('éjjeli mód: 429 + Retry-After → a várakozás tiszteletben tartja', () => {
    const error: any = new Error('429 rate limit');
    error.status = 429;
    error.retryAfterMs = 45_000;
    const decision = decideFallbackAction(error, night(true, 1));
    assert.equal(decision.action, 'retry-same');
    assert.ok(decision.waitMs >= 45_000, `várakozás=${decision.waitMs}`);
});

test('éjjeli mód: 5xx → UGYANAZ a modell', () => {
    const decision = decideFallbackAction(new Error('503 Service Unavailable'), night(true));
    assert.equal(decision.action, 'retry-same');
});

test('éjjeli mód: 401 + tartalék aktív → modellváltás', () => {
    const decision = decideFallbackAction(new Error('401 Invalid API key'), night(true));
    assert.equal(decision.action, 'switch-model');
});

test('éjjeli mód: 401 + tartalék kikapcsolva → leállás', () => {
    const decision = decideFallbackAction(new Error('401 Invalid API key'), night(false));
    assert.equal(decision.action, 'stop');
});

test('éjjeli mód: megtagadás + tartalék aktív → modellváltás', () => {
    const decision = decideFallbackAction(new Error('AI_REFUSAL: I cannot do that.'), night(true));
    assert.equal(decision.action, 'switch-model');
    assert.equal(decision.kind, 'refusal');
});

test('éjjeli mód: megtagadás + tartalék kikapcsolva → leállás', () => {
    const decision = decideFallbackAction(new Error('AI_REFUSAL: I cannot do that.'), night(false));
    assert.equal(decision.action, 'stop');
});

test('éjjeli mód: üres válasz → UGYANAZ a modell retry-ja', () => {
    const decision = decideFallbackAction(new Error('A modell üres választ adott.'), night(true));
    assert.equal(decision.action, 'retry-same');
    assert.equal(decision.kind, 'empty');
});

test('éjjeli mód: megszakítás → azonnali leállás (nem fallback)', () => {
    const abort = new Error('Aborted');
    abort.name = 'AbortError';
    const decision = decideFallbackAction(abort, night(true));
    assert.equal(decision.action, 'stop');
    assert.equal(decision.kind, 'aborted');
});


test('Night Shift retries invalid JSON only once before exhausting that model', () => {
    assert.equal(shouldRetryNightShiftInvalidJson(1), true);
    assert.equal(shouldRetryNightShiftInvalidJson(2), false);
    assert.equal(shouldRetryNightShiftInvalidJson(3), false);
});

test('Night Shift may rotate models to recover malformed JSON even when general fallback is disabled', () => {
    assert.equal(shouldAllowInvalidJsonModelRecovery(true, false, true), true);
    assert.equal(shouldAllowInvalidJsonModelRecovery(true, false), false);
    assert.equal(shouldAllowInvalidJsonModelRecovery(true, true, true), true);
    assert.equal(shouldAllowInvalidJsonModelRecovery(false, false, true), false);
    assert.equal(shouldAllowInvalidJsonModelRecovery(false, true, true), true);
});

test('Night Shift keeps retrying transient failures indefinitely when automatic model fallback is disabled', () => {
    assert.equal(shouldSwitchNightShiftModelOnTransient(false, 6, 3), false);
    assert.equal(shouldSwitchNightShiftModelOnTransient(false, 20, 3), false);
    assert.equal(shouldSwitchNightShiftModelOnTransient(false, 1000, 3), false);
});

test('Night Shift never rotates back to a model exhausted in the current run', () => {
    const candidates = ['model-a', 'model-b', 'model-c'];
    const exhausted = new Set(['model-a', 'model-b']);
    assert.equal(selectNextNightShiftModel(candidates, 'model-c', id => exhausted.has(id)), null);
    assert.equal(selectNextNightShiftModel(candidates, 'model-a', id => exhausted.has(id)), 'model-c');
});

test('Night Shift does not exhaust the current model merely because a transient retry is pending', () => {
    const exhausted = new Set<string>();
    assert.equal(selectNextNightShiftModel(['model-a', 'model-b'], 'model-a', id => exhausted.has(id)), 'model-b');
    assert.equal(exhausted.has('model-a'), false);
});
