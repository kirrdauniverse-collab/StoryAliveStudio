/**
 * tests/aiHelperSilentFailure.test.ts — regresszió (2026-12-15):
 * ha az AI-segéd (korrektúra/formázás) MINDEN csomagja elbukik
 * (pl. 429 rate-limit, 401), a getAIEditSuggestions korábban üres
 * listát adott vissza, amit a UI „Az AI nem talált javítani valót"
 * üzenetként mutatott — néma hiba sikernek álcázva.
 *
 * Elvárt viselkedés:
 *  - minden csomag hibája → őszinte Error (a UI hibaüzenetet mutat);
 *  - explicit [] válasz (a modell szerint nincs hiba) → üres lista,
 *    hiba nélkül (ez érvényes „nincs javítani való" eredmény).
 */
import { test, expect, describe, beforeEach } from 'bun:test';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
const w = dom.window as unknown as Record<string, any>;
(globalThis as any).window = w;
(globalThis as any).document = w.document;
(globalThis as any).DOMParser = w.DOMParser;
(globalThis as any).Node = w.Node;
(globalThis as any).NodeFilter = w.NodeFilter;
(globalThis as any).navigator = w.navigator;
(globalThis as any).localStorage = w.localStorage;
(globalThis as any).Image = w.Image;
(globalThis as any).FileReader = w.FileReader;

localStorage.setItem('provider_settings', JSON.stringify({
    uiLanguage: 'hu',
    contentLanguage: 'hu',
    nightShiftEnabled: false,
    enableAutoFallback: false,
    suggestionValidationMode: 'balanced',
    modelResponseTimeout: 10,
    apiMaxRetries: 1,
    apiRetryInterval: 0.001,
}));
localStorage.setItem('api_key_mistral', 'teszt-kulcs-nem-valodi');

const { getAIEditSuggestions } = await import('../services/ai/aiText');
const { sessionFailedModels, providerCircuitBreaker } = await import('../services/ai/aiFallback');

const settings: any = {
    creativity: 0.2, depth: 1, mode: 'proofread', variationCount: 1,
    autoHyphenate: false, dialogueIndent: false, keepEmptyLines: true,
    headerText: '', autoParagraphs: false, insertEmptyLines: false,
    removeEmptyLines: false, forcedModel: 'mistral-small-latest',
};
const INPUT = '<p>A kapitány csendessen állt a fedélzeten.</p>';
const realFetch = globalThis.fetch;

describe('AI-segéd néma hiba regresszió', () => {
    beforeEach(() => { localStorage.removeItem('sa_rejected_suggestions'); sessionFailedModels.clear(); providerCircuitBreaker.reset(); });

    test('minden csomag hibája (401) őszinte hibát dob, nem üres listát', async () => {
        globalThis.fetch = (async () => new Response(
            JSON.stringify({ error: { message: 'Unauthorized' } }),
            { status: 401, headers: { 'Content-Type': 'application/json' } }
        )) as any;
        try {
            await expect(getAIEditSuggestions(INPUT, 'proofread', settings))
                .rejects.toThrow(/nem tudta feldolgozni/);
        } finally {
            globalThis.fetch = realFetch;
        }
    });

    test('JSON Schema leírás nem kerülhet valódi javaslatlistaként a felületre', async () => {
        const schema = {
            type: 'OBJECT',
            properties: {
                originalSnippet: { type: 'STRING' },
                suggestedSnippet: { type: 'STRING' }
            }
        };
        globalThis.fetch = (async () => new Response(
            JSON.stringify({
                choices: [{ message: { content: JSON.stringify(schema) }, finish_reason: 'stop' }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
        )) as any;
        try {
            await expect(getAIEditSuggestions(INPUT, 'proofread', settings))
                .rejects.toThrow(/nem tudta feldolgozni/);
        } finally {
            globalThis.fetch = realFetch;
        }
    });

    test('Night Shift végtelen beállítás mellett is két hibás JSON után leállítja ugyanazt a modellt', async () => {
        const current = JSON.parse(localStorage.getItem('provider_settings') || '{}');
        localStorage.setItem('provider_settings', JSON.stringify({
            ...current,
            nightShiftEnabled: true,
            nightShiftMaxRetries: 0,
            enableAutoFallback: false
        }));
        let calls = 0;
        const schema = {
            type: 'OBJECT',
            properties: {
                originalSnippet: { type: 'STRING' },
                suggestedSnippet: { type: 'STRING' }
            }
        };
        globalThis.fetch = (async () => {
            calls++;
            return new Response(
                JSON.stringify({
                    choices: [{ message: { content: JSON.stringify(schema) }, finish_reason: 'stop' }],
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
        }) as any;
        try {
            await expect(getAIEditSuggestions(INPUT, 'proofread', settings))
                .rejects.toThrow(/nem tudta feldolgozni/);
            expect(calls).toBe(2);
        } finally {
            globalThis.fetch = realFetch;
            localStorage.setItem('provider_settings', JSON.stringify({ ...current, nightShiftEnabled: false }));
        }
    });

    test('Night Shift skips an unauthorized fallback model after malformed formatting JSON and continues to a valid model', async () => {
        const current = JSON.parse(localStorage.getItem('provider_settings') || '{}');
        localStorage.setItem('provider_settings', JSON.stringify({
            ...current,
            nightShiftEnabled: true,
            nightShiftMaxRetries: 0,
            enableAutoFallback: false,
            nightShiftFallbackModels: 'deepseek-chat,gpt-4o'
        }));
        localStorage.setItem('api_key_deepseek', 'teszt-deepseek-kulcs');
        localStorage.setItem('api_key_openai', 'teszt-openai-kulcs');
        let mistralCalls = 0;
        let deepseekCalls = 0;
        let openaiCalls = 0;
        const schema = {
            type: 'OBJECT',
            properties: {
                originalSnippet: { type: 'STRING' },
                suggestedSnippet: { type: 'STRING' }
            }
        };
        globalThis.fetch = (async (input: any) => {
            const url = String(input);
            if (url.includes('mistral')) {
                mistralCalls++;
                return new Response(JSON.stringify({
                    choices: [{ message: { content: JSON.stringify(schema) }, finish_reason: 'stop' }]
                }), { status: 200, headers: { 'Content-Type': 'application/json' } });
            }
            if (url.includes('deepseek')) {
                deepseekCalls++;
                return new Response(JSON.stringify({ error: { message: 'Unauthorized' } }), {
                    status: 401,
                    headers: { 'Content-Type': 'application/json' }
                });
            }
            openaiCalls++;
            const formatted = [{
                originalSnippet: INPUT,
                suggestedSnippet: "<p style='text-align: center;'>A kapit\u00e1ny csendessen \u00e1llt a fed\u00e9lzeten.</p>",
                explanation: 'Typography formatting only.'
            }];
            return new Response(JSON.stringify({
                choices: [{ message: { content: JSON.stringify(formatted) }, finish_reason: 'stop' }]
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }) as any;
        try {
            const result = await getAIEditSuggestions(INPUT, 'format', { ...settings, mode: 'format', formatRecoveryEnabled: true });
            expect(mistralCalls).toBeGreaterThanOrEqual(3);
            expect(deepseekCalls).toBe(1);
            expect(openaiCalls).toBeGreaterThan(0);
            expect(result).toHaveLength(1);
        } finally {
            globalThis.fetch = realFetch;
            localStorage.setItem('provider_settings', JSON.stringify({ ...current, nightShiftEnabled: false }));
            localStorage.removeItem('api_key_deepseek');
            localStorage.removeItem('api_key_openai');
        }
    });
    test('explicit [] válasz érvényes üres eredmény, hiba nélkül', async () => {
        globalThis.fetch = (async () => new Response(
            JSON.stringify({
                choices: [{ message: { content: '[]' }, finish_reason: 'stop' }],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
        )) as any;
        try {
            const result = await getAIEditSuggestions(INPUT, 'proofread', settings);
            expect(result).toEqual([]);
        } finally {
            globalThis.fetch = realFetch;
        }
    });
});
