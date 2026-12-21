import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getLanguageToolGuidance } from '../services/ai/languageTool';

test('LanguageTool splits oversized text into compliant sequential requests', async () => {
    const originalFetch = globalThis.fetch;
    const lengths: number[] = [];
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
        const body = init?.body as URLSearchParams;
        lengths.push(body.get('text')?.length || 0);
        return new Response(JSON.stringify({ language: { code: 'en-US' }, matches: [] }), {
            status: 200, headers: { 'Content-Type': 'application/json' }
        });
    }) as typeof fetch;
    try {
        const result = await getLanguageToolGuidance('sentence '.repeat(2600), 'en', {
            enabled: true, baseUrl: 'http://localhost:8081/v2'
        });
        assert.ok(lengths.length > 1, 'expected multiple LanguageTool requests');
        assert.ok(lengths.every(length => length > 0 && length <= 20000));
        assert.equal(result.language, 'en-US');
        assert.deepEqual(result.hints, []);
    } finally {
        globalThis.fetch = originalFetch;
    }
});
