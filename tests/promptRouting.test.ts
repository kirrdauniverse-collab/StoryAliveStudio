import { describe, expect, test } from 'bun:test';
import { inferModelTask, googleImageRoute, extractGoogleImageDataUrl } from '../services/ai/aiConstants';
import { GOOGLE_MODELS } from '../services/ai/staticRegistry';
import { readFileSync } from 'fs';

describe('Promptolás és képi útvonal (2026-12-15)', () => {
  test('Google képi modellek generateContent útvonalra mennek, Imagen predict-re', () => {
    expect(googleImageRoute('gemini-3.1-flash-image')).toBe('gemini-image');
    expect(googleImageRoute('models/nano-banana-pro-preview')).toBe('gemini-image');
    expect(googleImageRoute('gemini-2.5-flash-image')).toBe('gemini-image');
    expect(googleImageRoute('imagen-4.0-generate-001')).toBe('imagen');
    expect(googleImageRoute('gemini-3.8-flash')).toBeNull();
  });

  test('besorolás: banana/image képi, tts hang, szöveg marad szöveg', () => {
    expect(inferModelTask('models/gemini-3.1-flash-image')).toBe('image');
    expect(inferModelTask('nano-banana-pro-preview')).toBe('image');
    expect(inferModelTask('flux')).toBe('image');
    expect(inferModelTask('gemini-3.1-flash-tts-preview')).toBe('audio');
    expect(inferModelTask('gemini-3.8-flash')).toBe('text');
    expect(inferModelTask('gemini-robotics-er-2-preview')).toBe('text');
  });

  test('Google válaszból kép data URL kinyerése', () => {
    const data = { candidates: [{ content: { parts: [{ text: 'kész' }, { inlineData: { mimeType: 'image/png', data: 'AAAA' } }] } }] };
    expect(extractGoogleImageDataUrl(data)).toBe('data:image/png;base64,AAAA');
    expect(extractGoogleImageDataUrl({ candidates: [{ content: { parts: [{ text: 'csak szöveg' }] } }] })).toBeNull();
  });

  test('statikus Google lista: élő banana modellek, halott Imagen nincs', () => {
    const ids = GOOGLE_MODELS.map(m => m.id);
    expect(ids).toContain('models/nano-banana-pro-preview');
    expect(ids).toContain('models/gemini-2.5-flash-image');
    expect(ids).not.toContain('models/imagen-4.0-generate-001');
  });

  test('kép/videó tesztpromptok angolul mennek ki', () => {
    const src = readFileSync(new URL('../services/ai/aiBase.ts', import.meta.url), 'utf8');
    expect(src).toContain('A city street at night, neon lights, rainy streets');
    expect(src).not.toContain("prompt: 'Egy város éjszaka, neonfények, esős utak'");
  });

  test('Pollinations képesteszt proxyn, tokennel, valódi képnél sikeres', () => {
    const src = readFileSync(new URL('../services/ai/aiBase.ts', import.meta.url), 'utf8');
    const start = src.indexOf("if (providerId === 'pollinations') {", src.indexOf('export const testConnection'));
    const branch = src.slice(start, start + 4000);
    expect(branch).toContain('/api/image-gen?prompt=');
    expect(branch).toContain('tokenParam');
    expect(branch).not.toContain('image.pollinations.ai/prompt/${encodeURIComponent(testPrompt)}');
  });
});
