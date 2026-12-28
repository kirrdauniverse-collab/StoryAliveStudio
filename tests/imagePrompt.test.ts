import { describe, expect, test } from 'bun:test';
import { buildImagePromptMessages } from '../services/ai/imagePrompt';

describe('continuity-first image prompt builder', () => {
  test('uses an English system prompt and asks for an English image prompt', () => {
    const result = buildImagePromptMessages({ text: 'A hajó belép a ködbe.', style: 'cinematic' });
    expect(result.systemPrompt).toContain('written in English');
    expect(result.userPrompt).toContain('One fluent English image prompt');
    expect(result.userPrompt).toContain('<scene_source>');
  });

  test('includes all visual context inputs instead of silently dropping them', () => {
    const result = buildImagePromptMessages({
      text: 'A szereplő belép a kupolavárosba.',
      style: 'watercolour',
      visualContext: 'Tau-Ceti, űrkorszak',
      settingDetails: 'Kék üvegkupolák, esős éjszaka',
      mainCharacter: 'Kirrda: ezüst haj, kék kabát',
      adultThemes: ['mature romantic tension'],
      customInstruction: 'Wide establishing shot.'
    });
    expect(result.userPrompt).toContain('VISUAL STYLE: watercolour');
    expect(result.userPrompt).toContain('Tau-Ceti, űrkorszak');
    expect(result.userPrompt).toContain('Kék üvegkupolák, esős éjszaka');
    expect(result.userPrompt).toContain('Kirrda: ezüst haj, kék kabát');
    expect(result.userPrompt).toContain('mature romantic tension');
    expect(result.userPrompt).toContain('Wide establishing shot.');
  });

  test('protects continuity and forbids unsupported visual invention', () => {
    const result = buildImagePromptMessages({ text: 'A lány kinyitja az ajtót.', style: 'noir' });
    expect(result.userPrompt).toContain('Preserve established character identity');
    expect(result.userPrompt).toContain('Do not invent extra characters');
    expect(result.userPrompt).toContain('If a visual fact is unknown, keep it neutral');
    expect(result.userPrompt).toContain('No captions, lettering');
  });

  test('limits very long scene input while retaining its beginning', () => {
    const longText = 'A'.repeat(5000);
    const result = buildImagePromptMessages({ text: longText, style: 'cinematic' });
    expect(result.userPrompt.length).toBeLessThan(6000);
    expect(result.userPrompt).toContain('A'.repeat(100));
  });
});
