import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';

describe('AI szerkesztési prompt-paritás a szolgáltatók között', () => {
  const source = readFileSync(new URL('../services/ai/aiText.ts', import.meta.url), 'utf8');

  test('Gemini is megkapja a közös szigorú szerkesztési rendszerutasítást', () => {
    const googleStart = source.indexOf("if (providerId === 'google')", source.indexOf('const fullSystemInstruction'));
    const googleEnd = source.indexOf("else if (providerId === 'puter')", googleStart);
    const googleBranch = source.slice(googleStart, googleEnd);
    expect(googleBranch).toContain('systemInstruction: fullSystemInstruction');
    expect(googleBranch).toContain('responseMimeType: \'application/json\'');
  });

  test('Puter sem hagyja el a közös rendszerutasítást az egyszöveges API-hívásnál', () => {
    const puterStart = source.indexOf("else if (providerId === 'puter')", source.indexOf('const fullSystemInstruction'));
    const puterEnd = source.indexOf("else if (providerId === 'pollinations')", puterStart);
    const puterBranch = source.slice(puterStart, puterEnd);
    expect(puterBranch).toContain('const puterPrompt =');
    expect(puterBranch).toContain('${fullSystemInstruction}');
    expect(puterBranch).toContain('puter.ai.chat(puterPrompt');
    expect(puterBranch).not.toContain('puter.ai.chat(fullPrompt');
  });

  test('a többi OpenAI-kompatibilis útvonal is külön system üzenetben küldi a közös szabályokat', () => {
    const requestStart = source.indexOf('const editMessages = [');
    const requestEnd = source.indexOf('const body: any =', requestStart);
    const request = source.slice(requestStart, requestEnd);
    expect(request).toContain("role: 'system' as const, content: fullSystemInstruction");
    expect(request).toContain('role: \'user\' as const, content:');
  });
});
