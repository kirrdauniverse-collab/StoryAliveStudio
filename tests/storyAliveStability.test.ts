import { describe, expect, test } from 'bun:test';
import { resolveNightShiftEnabled, recordNightShiftAttempt, clearNightShiftStatus, getNightShiftStatusSnapshot } from '../services/ai/normalModeBudget';
import { inferProviderFromModelId, stripProviderPrefix } from '../services/ai/aiBase';

describe('Kör A stabilitás', () => {
  test('éjjeli mód alapérték egységes: hiányzó = bekapcsolt', () => {
    expect(resolveNightShiftEnabled(undefined)).toBe(true);
    expect(resolveNightShiftEnabled(null)).toBe(true);
    expect(resolveNightShiftEnabled(true)).toBe(true);
    expect(resolveNightShiftEnabled(false)).toBe(false);
  });
  test('éjjeli státusz mozdul: modell, próbálkozás, hiba', () => {
    clearNightShiftStatus();
    recordNightShiftAttempt('local:qwen/qwen3.5-4b');
    recordNightShiftAttempt('local:qwen/qwen3.5-4b', 'timeout');
    const s = getNightShiftStatusSnapshot();
    expect(s.active).toBe(true);
    expect(s.attempts).toBe(1);
    expect(s.status).toContain('Éjjeli mód');
    expect(s.status).toContain('qwen');
    expect(s.status).toContain('timeout');
    clearNightShiftStatus();
    expect(getNightShiftStatusSnapshot().active).toBe(false);
  });
  test('local: prefix helyi provider, felhőminta nem nyeli el', () => {
    expect(inferProviderFromModelId('local:qwen/qwen3.5-4b')).toBe('local');
    expect(inferProviderFromModelId('local:mistral-7b')).toBe('local');
    expect(stripProviderPrefix('local:qwen/qwen3.5-4b')).toBe('qwen/qwen3.5-4b');
  });
});

import { validateEditSuggestionsTiered, resolveValidationMode, salvageSuggestion } from '../services/ai/suggestionValidation';
describe('Kör B lépcsős validáció', () => {
  test('auto: helyi engedékeny, online kiegyensúlyozott', () => {
    expect(resolveValidationMode('auto', true)).toBe('lenient');
    expect(resolveValidationMode('auto', false)).toBe('balanced');
    expect(resolveValidationMode('strict', true)).toBe('strict');
    expect(resolveValidationMode(undefined, true)).toBe('lenient');
  });
  test('hiányzó indoklás L0 mentéssel átmegy', () => {
    const r = validateEditSuggestionsTiered([{originalSnippet:'A robot megálot.',suggestedSnippet:'A robot megállt.'}], 'A robot megálot.', 'fix', 'balanced');
    expect(r.accepted.length).toBe(1);
    expect(r.accepted[0].explanation.length).toBeGreaterThan(0);
  });
  test('nem betűpontos idézet menthető, kitalált idézet L2 figyelmeztetés, szigorúban elutasítva', () => {
    const item = {originalSnippet:'A robot   megálot.',suggestedSnippet:'A robot megállt.',explanation:'Javítás.'};
    expect(salvageSuggestion(item, 'A robot megálot.').originalSnippet).toBe('A robot megálot.');
    const invented = {originalSnippet:'Nem található mondat.',suggestedSnippet:'Nem található mondat!',explanation:'Javítás.'};
    const bal = validateEditSuggestionsTiered([invented], 'Más szöveg.', 'proofread', 'balanced');
    expect(bal.accepted.length).toBe(1);
    expect(bal.accepted[0].validationWarning).toBe('source-quote-not-exact');
    const strict = validateEditSuggestionsTiered([invented], 'Más szöveg.', 'proofread', 'strict');
    expect(strict.accepted.length).toBe(0);
    expect(strict.rejected[0].reason).toBe('source-quote-not-exact');
  });
  test('változatlan javaslat kemény elutasítás minden módban', () => {
    const item = {originalSnippet:'A szöveg jó.',suggestedSnippet:'A szöveg jó.',explanation:'Rendben.'};
    for (const m of ['lenient','balanced','strict'] as const) {
      expect(validateEditSuggestionsTiered([item], 'A szöveg jó.', 'fix', m).accepted.length).toBe(0);
    }
  });
});
