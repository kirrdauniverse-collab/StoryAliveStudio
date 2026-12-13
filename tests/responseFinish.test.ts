/**
 * tests/responseFinish.test.ts
 *
 * A 4. javítási kör 2. részének regressziós tesztjei:
 *  - finish_reason értelmezés (stop / length / MAX_TOKENS / safety / tool_calls),
 *  - a reasoning mező SOHA nem lesz végső válasz,
 *  - finish_reason: length → egyértelmű TOKEN_LIMIT hiba,
 *  - csonkolt válasz → TOKEN_LIMIT, csak-gondolkodás → REASONING_ONLY,
 *  - üres válasz → EMPTY_RESPONSE,
 *  - szerkesztői token-minimum és felső korlát (gondolkodó modellek 16384),
 *  - MAX_TOKENS folytatáshoz nagyobb token-keret,
 *  - gondolkodó modell felismerése.
 *
 * Futtatás: `npm test` (bun test).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    normalizeFinishReason,
    isTruncatedFinishReason,
    describeFinishReason,
    readAssistantParts,
    requireFinalContent,
    createTruncatedResponseError,
    createReasoningOnlyError,
    resolveEditingTokenBudget,
    growTokenBudget,
    isThinkingModelId,
    EDITING_TOKEN_MINIMUM,
    THINKING_TOKEN_MINIMUM,
    MAX_OUTPUT_TOKEN_CAP
} from '../services/ai/responseFinish';
import { ProviderError } from '../services/ai/providerError';

// ────────────────────────────────────────────────────────────────────────
// finish_reason normalizálás
// ────────────────────────────────────────────────────────────────────────

test('finish_reason: a szolgáltatói írásmódok egységesen normalizálódnak', () => {
    assert.equal(normalizeFinishReason('stop'), 'stop');
    assert.equal(normalizeFinishReason('STOP'), 'stop');
    assert.equal(normalizeFinishReason('end_turn'), 'stop');
    assert.equal(normalizeFinishReason('length'), 'length');
    assert.equal(normalizeFinishReason('max_tokens'), 'length');
    assert.equal(normalizeFinishReason('MAX_TOKENS'), 'length');
    assert.equal(normalizeFinishReason('content_filter'), 'content_filter');
    assert.equal(normalizeFinishReason('SAFETY'), 'content_filter');
    assert.equal(normalizeFinishReason('tool_calls'), 'tool_calls');
    assert.equal(normalizeFinishReason(undefined), 'unknown');
});

test('isTruncatedFinishReason: csak a token-kimerülés számít csonkolásnak', () => {
    assert.equal(isTruncatedFinishReason('length'), true);
    assert.equal(isTruncatedFinishReason('max_tokens'), true);
    assert.equal(isTruncatedFinishReason('stop'), false);
    assert.equal(isTruncatedFinishReason('content_filter'), false);
    assert.equal(isTruncatedFinishReason(undefined), false);
});

test('describeFinishReason: magyar leírás', () => {
    assert.match(describeFinishReason('length'), /token/);
    assert.match(describeFinishReason('content_filter'), /szűrő/);
    assert.match(describeFinishReason('stop'), /befejeződött/);
});

// ────────────────────────────────────────────────────────────────────────
// readAssistantParts / reasoning soha nem végső válasz
// ────────────────────────────────────────────────────────────────────────

test('readAssistantParts: content és reasoning külön csatornán', () => {
    const parts = readAssistantParts({
        message: { content: 'A válasz.', reasoning: 'Gondolkodás...' },
        finish_reason: 'stop'
    });
    assert.equal(parts.content, 'A válasz.');
    assert.equal(parts.reasoning, 'Gondolkodás...');
    assert.equal(parts.normalizedFinishReason, 'stop');
});

test('readAssistantParts: content-block tömböt is kezel', () => {
    const parts = readAssistantParts({
        message: { content: [{ type: 'text', text: 'Első' }, { type: 'text', text: ' második' }] }
    });
    assert.equal(parts.content, 'Első második');
});

test('requireFinalContent: tartalmat ad vissza, ha van', () => {
    const parts = readAssistantParts({ message: { content: 'Kész', reasoning: 'gondolat' }, finish_reason: 'stop' });
    assert.equal(requireFinalContent(parts, 'openai', 'gpt'), 'Kész');
});

test('requireFinalContent: csonkolt üres válasz → TOKEN_LIMIT', () => {
    const parts = readAssistantParts({
        message: { content: '', reasoning: 'gondolkodás...' },
        finish_reason: 'length'
    });
    assert.throws(
        () => requireFinalContent(parts, 'openrouter', 'nemotron'),
        (e: any) => {
            assert.ok(e instanceof ProviderError);
            assert.equal(e.code, 'TOKEN_LIMIT');
            assert.equal(e.kind, 'transient');
            assert.equal(e.status, undefined);
            return true;
        }
    );
});

test('requireFinalContent: csak reasoning → REASONING_ONLY (nem végső válasz)', () => {
    const parts = readAssistantParts({
        message: { content: null, reasoning: 'Csak gondolkodás.' },
        finish_reason: 'stop'
    });
    assert.throws(
        () => requireFinalContent(parts, 'google', 'gemini'),
        (e: any) => {
            assert.equal(e.code, 'REASONING_ONLY');
            assert.match(e.message, /reasoning/i);
            return true;
        }
    );
});

test('requireFinalContent: teljesen üres → EMPTY_RESPONSE', () => {
    const parts = readAssistantParts({ message: { content: '   ' }, finish_reason: 'stop' });
    assert.throws(
        () => requireFinalContent(parts, 'mistral', 'nemo'),
        (e: any) => e.code === 'EMPTY_RESPONSE'
    );
});

test('createTruncatedResponseError: explicit, érthető üzenet', () => {
    const err = createTruncatedResponseError('openai', 'gpt-4o', 'length');
    assert.equal(err.code, 'TOKEN_LIMIT');
    assert.match(err.message, /token/i);
    assert.match(err.message, /gpt-4o/);
});

test('createReasoningOnlyError: jelzi, hogy a reasoning nem használható', () => {
    const err = createReasoningOnlyError('puter', 'gpt-4o-mini', 'stop');
    assert.equal(err.code, 'REASONING_ONLY');
    assert.match(err.message, /nem használja fel/);
});

// ────────────────────────────────────────────────────────────────────────
// Token-keret
// ────────────────────────────────────────────────────────────────────────

test('resolveEditingTokenBudget: normál modellnél legalább 16000', () => {
    assert.equal(resolveEditingTokenBudget(4096, false), EDITING_TOKEN_MINIMUM);
    assert.equal(resolveEditingTokenBudget(undefined, false), EDITING_TOKEN_MINIMUM);
});

test('resolveEditingTokenBudget: gondolkodó modellnél legalább 16384', () => {
    assert.equal(resolveEditingTokenBudget(4096, true), THINKING_TOKEN_MINIMUM);
    assert.ok(THINKING_TOKEN_MINIMUM >= 16_384);
});

test('resolveEditingTokenBudget: a nagyobb beállított értéket megtartja', () => {
    assert.equal(resolveEditingTokenBudget(32_000, false), 32_000);
});

test('resolveEditingTokenBudget: a felső korlátot (cap) tiszteletben tartja', () => {
    assert.equal(resolveEditingTokenBudget(32_000, false, 20_000), 20_000);
    assert.equal(resolveEditingTokenBudget(1, false), EDITING_TOKEN_MINIMUM);
    assert.equal(resolveEditingTokenBudget(1, false, 8_000), 8_000);
    assert.equal(resolveEditingTokenBudget(999_999, false), MAX_OUTPUT_TOKEN_CAP);
});

test('growTokenBudget: MAX_TOKENS folytatáshoz nagyobb keret, cap alatt', () => {
    assert.ok(growTokenBudget(16_000) > 16_000);
    assert.equal(growTokenBudget(16_000, 20_000), 20_000);
    assert.equal(growTokenBudget(65_536, 65_536), 65_536);
});

test('isThinkingModelId: felismeri a gondolkodó modelleket', () => {
    assert.equal(isThinkingModelId('o1-mini'), true);
    assert.equal(isThinkingModelId('deepseek-r1'), true);
    assert.equal(isThinkingModelId('deepseek/deepseek-r1:free'), true);
    assert.equal(isThinkingModelId('qwq-32b'), true);
    assert.equal(isThinkingModelId('local:llama3.1-thinking'), true);
    assert.equal(isThinkingModelId('gpt-4o'), false);
    assert.equal(isThinkingModelId('mistral-small'), false);
});
