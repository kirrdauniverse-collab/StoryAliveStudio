import { describe, expect, test } from 'bun:test';
import {
  parsePollinationsModelList,
  normalizePollinationsChatText,
  pollinationsClassicModel,
  isPollinationsRateLimitText,
  PROVIDER_BASE_URLS,
} from '../services/ai/aiConstants';
import { GOOGLE_MODELS } from '../services/ai/staticRegistry';

describe('Pollinations gen végpont (2026-12-15)', () => {
  test('base URL a gen.pollinations.ai/v1', () => {
    expect(PROVIDER_BASE_URLS.pollinations).toBe('https://gen.pollinations.ai/v1');
  });

  test('gen modellista: csak szöveges modellek, title/paid/context megmarad', () => {
    const models = parsePollinationsModelList({
      data: [
        { id: 'openai/gpt-5.4-nano', title: 'GPT-5.4 Nano', category: 'text', paid_only: false, context_length: 400000, reasoning: true },
        { id: 'black-forest-labs/flux.1-schnell', title: 'FLUX', category: 'image', paid_only: false },
        { id: 'paid/model', title: 'Paid', category: 'text', paid_only: true },
      ],
    });
    expect(models.map((m: any) => m.id)).toEqual(['openai/gpt-5.4-nano', 'paid/model']);
    expect(models[0].title).toBe('GPT-5.4 Nano');
    expect(models[0].context_length).toBe(400000);
    expect(models[1].paid_only).toBe(true);
  });

  test('classic modellista (name mező) továbbra is feldolgozható', () => {
    const models = parsePollinationsModelList([{ name: 'openai-fast', reasoning: true }]);
    expect(models).toHaveLength(1);
    expect(models[0].id).toBe('openai-fast');
  });

  test('OpenAI JSON válaszból a content jön ki, nyers szöveg változatlan', () => {
    expect(normalizePollinationsChatText('{"choices":[{"message":{"content":"Szia"}}]}')).toBe('Szia');
    expect(normalizePollinationsChatText('Szia világ')).toBe('Szia világ');
    // content nélküli JSON változatlan (reasoning-only felismeréshez)
    const reasoningOnly = '{"choices":[{"message":{"reasoning":"gondolkodom"}}]}';
    expect(normalizePollinationsChatText(reasoningOnly)).toBe(reasoningOnly);
  });

  test('Classic tartalék csak ismert aliasnál', () => {
    expect(pollinationsClassicModel('openai')).toBe('openai');
    expect(pollinationsClassicModel('openai-fast')).toBe('openai');
    expect(pollinationsClassicModel('mistral')).toBe('openai');
    expect(pollinationsClassicModel('openai/gpt-5.4-nano')).toBeNull();
  });

  test('üres egyenleg 200-as üzenete kvótahiba, nem modellválasz (2026-12-15 élő teszt)', () => {
    const balanceMsg = 'This request needs about $0.0005 available. That is more than your balance. '
      + '[Complete a Quest](https://enter.pollinations.ai/quests?ref=agent_low_balance_quests) or top up.';
    expect(isPollinationsRateLimitText(balanceMsg)).toBe(true);
    // Valódi rövid magyar válasz nem esik bele
    expect(isPollinationsRateLimitText('Igen, a teszt működik.')).toBe(false);
  });
});

describe('Google statikus lista élő nevekkel (2026-12-15)', () => {
  const ids = GOOGLE_MODELS.map(m => m.id);
  test('Robotics ER 2 szerepel, a halott 1.5/1.6 nem', () => {
    expect(ids).toContain('models/gemini-robotics-er-2-preview');
    expect(ids).not.toContain('models/gemini-robotics-er-1.5-preview');
    expect(ids).not.toContain('models/gemini-robotics-er-1.6-preview');
  });
  test('halott sorozatok nincsenek a listában', () => {
    for (const dead of ['models/gemini-1.5-pro-latest', 'models/gemini-1.0-pro', 'models/med-gemini-l', 'models/gemini-3.8-flash-exp']) {
      expect(ids).not.toContain(dead);
    }
  });
});
