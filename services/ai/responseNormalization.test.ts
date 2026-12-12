import { describe, expect, test } from 'bun:test';
import { normalizeAudioAsset, normalizeGeneratedCode, normalizeModelText } from './responseNormalization';

describe('model response normalization', () => {
    test('extracts text parts from OpenAI-style content arrays', () => {
        expect(normalizeModelText([
            { type: 'text', text: 'const answer = ' },
            { type: 'image_url', image_url: { url: 'data:image/png;base64,abc' } },
            { type: 'text', text: '42;' }
        ])).toBe('const answer = 42;');
    });

    test('unwraps object-shaped code and removes any language fence', () => {
        expect(normalizeGeneratedCode({ code: '```javascript\nconsole.log("ok");\n```' }))
            .toBe('console.log("ok");');
    });

    test('preserves audio MIME type, wraps PCM as WAV, and rejects text as audio', () => {
        expect(normalizeAudioAsset({ data: 'AQID', mimeType: 'audio/wav' }))
            .toBe('data:audio/wav;base64,AQID');
        expect(normalizeAudioAsset({ data: 'AQID', mimeType: 'audio/L16;rate=24000' }))
            .toMatch(/^data:audio\/wav;base64,/);
        expect(() => normalizeAudioAsset('not audio')).toThrow('nem adott vissza lejátszható hangfájlt');
    });
});
