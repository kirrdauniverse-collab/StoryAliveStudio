import { describe, expect, test } from 'bun:test';
import { ALL_STATIC_MODELS } from '../services/ai/staticRegistry';
import { PROVIDER_BASE_URLS } from '../services/ai/aiConstants';
import { getProviderApiBaseUrl, getRawApiKey, inferProviderFromModelId } from '../services/ai/aiBase';

describe('Ox Alpha provider routing', () => {
    test('Tokenra uses its documented OpenAI-compatible endpoint', () => {
        expect(PROVIDER_BASE_URLS.tokenra).toBe('https://tokenra.io/v1');
        expect(getProviderApiBaseUrl('tokenra')).toBe('/api/tokenra');
        expect(inferProviderFromModelId('ox-alpha')).toBe('tokenra');
        expect(inferProviderFromModelId('tokenra:ox-alpha')).toBe('tokenra');
        expect(ALL_STATIC_MODELS.some(model => model.id === 'ox-alpha' && model.providerId === 'tokenra')).toBe(true);
    });

    test('TokenRa credentials are represented in browser code only by a proxy sentinel', () => {
        const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
        const values: Record<string, string> = { api_key_tokenra: 'sk-test-secret-tokenra-key' };
        Object.defineProperty(globalThis, 'localStorage', {
            configurable: true,
            value: {
                getItem: (key: string) => values[key] ?? null,
                setItem: (key: string, value: string) => { values[key] = value; },
                removeItem: (key: string) => { delete values[key]; }
            }
        });
        try {
            expect(getRawApiKey('tokenra')).toBeNull();
            values.api_key_tokenra = 'local-proxy';
            expect(getRawApiKey('tokenra')).toBe('local-proxy');
        } finally {
            if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
            else delete (globalThis as any).localStorage;
        }
    });

    test('the public GLM-5.3 Flash route is available through OpenRouter, not the old stealth alias', () => {
        expect(inferProviderFromModelId('z-ai/glm-5.3-flash')).toBe('openrouter');
        expect(ALL_STATIC_MODELS.some(model => model.id === 'z-ai/glm-5.3-flash' && model.providerId === 'openrouter')).toBe(true);
        expect(ALL_STATIC_MODELS.some(model => model.id === 'stealth/ox-alpha')).toBe(false);
    });
});
