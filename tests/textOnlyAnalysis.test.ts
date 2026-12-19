import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { analyzeTextOnly, buildTextOnlyPrompt } from '../services/ai/textOnlyAnalysis';
import { isLocalEndpointUrl } from '../services/ai/responseFinish';
import { extractJson } from '../services/ai/aiUtils';

const TEST_TEXT = 'Anna reggel a régi pályaudvar peronján állt, kezében egy lezárt borítékkal. Amikor a vonat megérkezett, Bálint leszállt, és csendben átvette tőle a borítékot.';

// A két kérés-összeállító fájlban a response_format csak nem helyi
// végpontnál és JSON-módban szerepelhet (Bionic HTTP 400 javítása).
describe('response_format helyi végponton (2026-12-19)', () => {
  for (const file of ['services/ai/storyAnalyzer.ts', 'services/ai/aiMedia.ts']) {
    test(`${file}: json_object csak nem helyi végpontnál`, () => {
      const src = readFileSync(file, 'utf8');
      expect(src).toContain(
        "jsonMode && providerId !== 'local' && !isLocalEndpointUrl(baseUrl) ? { response_format: { type: 'json_object' } }"
      );
    });
  }

  test('helyi címek felismerése, felhőcímek kizárása', () => {
    expect(isLocalEndpointUrl('http://localhost:1234/v1')).toBe(true);
    expect(isLocalEndpointUrl('http://127.0.0.1:1235/v1')).toBe(true);
    expect(isLocalEndpointUrl('http://192.168.1.10:1234/v1')).toBe(true);
    expect(isLocalEndpointUrl('https://openrouter.ai/api/v1')).toBe(false);
    expect(isLocalEndpointUrl('https://example.com/v1')).toBe(false);
  });

  test('request body szimuláció: helyi JSON módban nincs response_format kulcs', () => {
    const build = (providerId: string, baseUrl: string, jsonMode: boolean) => ({
      model: 'phi-4-mini-instruct',
      ...(jsonMode && providerId !== 'local' && !isLocalEndpointUrl(baseUrl)
        ? { response_format: { type: 'json_object' } }
        : {}),
    });
    expect('response_format' in build('custom-1', 'http://localhost:1234/v1', true)).toBe(false);
    expect('response_format' in build('custom-1', 'http://localhost:1234/v1', false)).toBe(false);
    expect(build('openrouter', 'https://openrouter.ai/api/v1', true).response_format)
      .toEqual({ type: 'json_object' });
    expect('response_format' in build('openrouter', 'https://openrouter.ai/api/v1', false)).toBe(false);
    expect('response_format' in build('custom-2', 'https://example.com/v1', true)).toBe(true);
    expect('response_format' in build('local', 'http://localhost:1234/v1', true)).toBe(false);
  });
});

describe('analyzeTextOnly projektfüggetlen elemzés (2026-12-19)', () => {
  test('pontosan a megadott rövid szöveget küldi, a kéziratot nem', async () => {
    const project = { content: 'TELJES KÉZIRAT SZÖVEGE', storyBible: { characters: ['Régi'] } };
    const before = JSON.stringify(project);
    let receivedPrompt = '';
    const result = await analyzeTextOnly(
      {
        text: TEST_TEXT,
        prompt: 'Csak érvényes JSON-objektumot adj vissza.',
        analysisType: 'Karakter és Helyszín kinyerés',
        modelId: 'phi-4-mini-instruct',
      },
      async (_modelId, prompt) => {
        receivedPrompt = prompt;
        return '{"szereplok":["Anna","Bálint"],"helyszinek":["régi pályaudvar peronja"],"osszefoglalo":"Anna átadja a borítékot Bálintnak."}';
      }
    );
    expect(receivedPrompt).toContain(TEST_TEXT);
    expect(receivedPrompt).not.toContain(project.content);
    expect(JSON.stringify(project)).toBe(before);
    expect(result.json[0].szereplok).toEqual(['Anna', 'Bálint']);
  });

  test('a prompt csak a megadott szöveget és utasítást tartalmazza', () => {
    const prompt = buildTextOnlyPrompt({
      text: TEST_TEXT,
      prompt: 'Röviden válaszolj.',
      analysisType: 'Összefoglaló',
      modelId: 'phi-4-mini-instruct',
    });
    expect(prompt).toContain(TEST_TEXT);
    expect(prompt).toContain('Röviden válaszolj.');
  });

  test('extractJson feldolgozza a prompt alapján kapott JSON-választ', () => {
    const parsed = extractJson('{"szereplok":["Anna","Bálint"]}');
    expect(parsed[0].szereplok).toEqual(['Anna', 'Bálint']);
  });

  test('üres szöveg hibát ad, modellhívás nélkül', async () => {
    let called = false;
    await expect(analyzeTextOnly(
      { text: '   ', analysisType: 'Összefoglaló', modelId: 'phi-4-mini-instruct' },
      async () => { called = true; return ''; }
    )).rejects.toThrow();
    expect(called).toBe(false);
  });
});

describe('local szolgáltató útvonal (2026-12-19, #013)', () => {
  test('mindkét hívófüggvényben local ág előzi meg az OpenRouter visszaesést', () => {
    for (const file of ['services/ai/storyAnalyzer.ts', 'services/ai/aiMedia.ts']) {
      const src = readFileSync(file, 'utf8');
      const localIdx = src.indexOf("providerId === 'local'");
      const fallbackIdx = src.indexOf("modelId.includes('/')");
      expect(localIdx).toBeGreaterThan(-1);
      expect(localIdx).toBeLessThan(fallbackIdx);
      expect(src).toContain('settings.localLLMUrl');
      expect(src).toContain('settings.localLLMEnabled');
      expect(src).toContain("modelId.replace(/^local:/, '')");
      expect(src).toContain('callLocalLLM({');
    }
  });

  test('perjeles helyi modellnév változatlan marad az előtag levágása után', () => {
    expect('local:qwen/qwen3.5-4b'.replace(/^local:/, '')).toBe('qwen/qwen3.5-4b');
    expect('local:phi-4-mini-instruct'.replace(/^local:/, '')).toBe('phi-4-mini-instruct');
  });
});

describe('üres modellválasz kezelése (2026-12-19, #030)', () => {
  test('üres válasz érthető hibát ad', async () => {
    await expect(analyzeTextOnly({ text: 'Anna állt.', analysisType: 'Összefoglaló', modelId: 'local:phi-4-mini-instruct' }, async () => '   ')).rejects.toThrow('üres választ');
  });
});

describe('beágyazott kép kiszűrése (2026-12-19, #036)', () => {
  test('base64 képadat kimarad, szöveg megmarad', async () => {
    const { stripEmbeddedBinary } = await import('../services/ai/textOnlyAnalysis');
    const out = stripEmbeddedBinary('Anna állt. data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB Bálint leszállt.');
    expect(out).toContain('Anna állt.');
    expect(out).toContain('Bálint leszállt.');
    expect(out).not.toContain('iVBORw0KGgo');
  });
  test('túl nagy kérés modellhívás nélkül hibát ad', async () => {
    let called = false;
    await expect(analyzeTextOnly({ text: 'a'.repeat(100000), analysisType: 'Összefoglaló', modelId: 'local:phi-4-mini-instruct' }, async () => { called = true; return 'x'; })).rejects.toThrow('túl nagy');
    expect(called).toBe(false);
  });
});
