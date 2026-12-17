import { describe, expect, test } from 'bun:test';
import { inferModelTask, googleImageRoute, extractGoogleImageDataUrl, puterTxt2ImgModelCandidates, extractPuterImageUrl } from '../services/ai/aiConstants';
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
    // 2026-12-17: a token fejlécben utazik, nem URL query-ben.
    expect(branch).toContain('x-pollinations-token');
    expect(branch).not.toContain('&token=${');
    expect(branch).not.toContain('image.pollinations.ai/prompt/${encodeURIComponent(testPrompt)}');
  });

  // Puter Gemini 2.5 flash image: szöveg kép helyett (2026-12-15)
  test('Puter txt2img jelöltek: csupasz név elöl, lista-azonosító utána', () => {
    expect(puterTxt2ImgModelCandidates('google/gemini-2.5-flash-image-preview')).toEqual([
      'gemini-2.5-flash-image-preview',
      'google/gemini-2.5-flash-image-preview',
      'google/gemini-2.5-flash-image',
      'gemini-2.5-flash-image',
    ]);
    expect(puterTxt2ImgModelCandidates('puter:google/gemini-2.5-flash-image-preview')[0])
      .toBe('gemini-2.5-flash-image-preview');
    expect(puterTxt2ImgModelCandidates('gpt-image-1')).toEqual(['gpt-image-1']);
    expect(inferModelTask('google/gemini-2.5-flash-image-preview')).toBe('image');
  });

  test('Puter válaszból kép kinyerése; szöveges válasz nem kép', () => {
    expect(extractPuterImageUrl({ src: 'data:image/png;base64,AAAA' })).toBe('data:image/png;base64,AAAA');
    expect(extractPuterImageUrl('https://example.com/kep.png')).toBe('https://example.com/kep.png');
    expect(extractPuterImageUrl({ message: { content: [{ type: 'text', text: 'kész' }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,BBBB' } }] } }))
      .toBe('data:image/jpeg;base64,BBBB');
    expect(extractPuterImageUrl({ message: { content: [{ inlineData: { mimeType: 'image/png', data: 'CCCC' } }] } }))
      .toBe('data:image/png;base64,CCCC');
    // A képernyőkép esete: csak szöveg — null, nem „sikeres kép"
    expect(extractPuterImageUrl({ message: { content: "Here's that cinematic night scene you requested: " } })).toBeNull();
    expect(extractPuterImageUrl("Here's that cinematic night scene you requested: ")).toBeNull();
  });

  test('Puter képteszt: nincs néma szöveges fallback, lista besorolva, valós ág létezik', () => {
    const base = readFileSync(new URL('../services/ai/aiBase.ts', import.meta.url), 'utf8');
    expect(base).not.toContain('Puter txt2img hiba, fallback szöveges tesztre');
    expect(base).toContain('szövegben válaszolt kép helyett');
    expect(base).toContain('puterTxt2ImgModelCandidates(targetModel)');
    const listStart = base.indexOf("(puter as any).ai.listModels()");
    const listBranch = base.slice(listStart, base.indexOf("ALL_STATIC_MODELS.filter(m => m.providerId === 'puter')", listStart));
    expect(listBranch).toContain('inferModelTask');
    expect(listBranch).not.toContain("testTask: 'text' as const");
    const img = readFileSync(new URL('../services/ai/aiImage.ts', import.meta.url), 'utf8');
    expect(img).toContain("if (providerId === 'puter')");
    expect(img).toContain('puterTxt2ImgModelCandidates(currentModelId)');
    expect(img).toContain('extractPuterImageUrl(imgResp)');
  });
});
