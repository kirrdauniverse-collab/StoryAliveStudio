import { describe, expect, test } from 'bun:test';
import { validateEditSuggestions, validateEditSuggestionsTiered, safeSuggestionText, isExplicitEmptySuggestionArray, isLikelyForeignLanguageReplacement } from './suggestionValidation';
describe('validateEditSuggestions',()=>{
 test('keeps exact-source genuine correction',()=>{expect(validateEditSuggestions([{originalSnippet:'Ez egy hibás mondat.',suggestedSnippet:'Ez egy helyes mondat.',explanation:'Nyelvtani hiba javítása.'}],'Ez egy hibás mondat.','proofread').length).toBe(1);});
 test('rejects unchanged and invented quote',()=>{expect(validateEditSuggestions([{originalSnippet:'A szöveg jó.',suggestedSnippet:'A szöveg jó.',explanation:'Minden rendben.'},{originalSnippet:'Nem található.',suggestedSnippet:'Nem található!',explanation:'Javítás.'}],'A szöveg jó.','proofread').length).toBe(0);});
 test('accepts empty list as valid no-error outcome',()=>{expect(validateEditSuggestions([],'Minden helyes.','proofread')).toEqual([]);});
 test('keeps a genuine correction when the explanation contains the word helyesírási',()=>{
  const item={originalSnippet:'A robot megálot.',suggestedSnippet:'A robot megállt.',explanation:'A helyesírási hiba javítva.'};
  expect(validateEditSuggestions([item],item.originalSnippet,'fix')).toEqual([item]);
 });
 test('keeps a genuine correction when the explanation mentions correct wording',()=>{
  const item={originalSnippet:'This are wrong.',suggestedSnippet:'This is wrong.',explanation:'The correct verb form is used.'};
  expect(validateEditSuggestions([item],item.originalSnippet,'fix')).toEqual([item]);
 });
 test('recognizes only an explicit empty JSON array as no corrections',()=>{
  expect(isExplicitEmptySuggestionArray('[]')).toBe(true);
  expect(isExplicitEmptySuggestionArray('  ```json\n[]\n```  ')).toBe(true);
  expect(isExplicitEmptySuggestionArray('The text is correct.')).toBe(false);
  expect(isExplicitEmptySuggestionArray('')).toBe(false);
 });
 test('flags even short complete Hungarian-to-English translations',()=>{
  expect(isLikelyForeignLanguageReplacement('A robot megállt a kapunál.', 'A robot stopped at the gate.')).toBe(true);
 });
 test('flags only a clearly English replacement of a Hungarian passage',()=>{
  expect(isLikelyForeignLanguageReplacement(
   'A robot megállt a kapunál, és figyelte az éjszakai utcát, miközben a lámpák lassan kialudtak.',
   'The robot stopped at the gate and watched the empty street while the lights slowly faded away into the darkness.'
  )).toBe(true);
 });
 test('does not enforce proofread guard on other modes',()=>{const item={originalSnippet:'not in source',suggestedSnippet:'new passage',explanation:'x'};expect(validateEditSuggestions([item],'unrelated','expand')).toEqual([item]);});
});
describe('non-text suggestion fields (2026-12-16 local model log)',()=>{
 const source='Ez egy hibás mondat.';
 test('object explanation does not crash and is accepted with warning',()=>{
  const r=validateEditSuggestionsTiered([{originalSnippet:source,suggestedSnippet:'Ez egy helyes mondat.',explanation:{reason:'grammar'}}],source,'fix','lenient');
  expect(r.accepted.length).toBe(1);
  expect(typeof r.accepted[0].explanation).toBe('string');
  expect(r.accepted[0].explanation.length).toBeGreaterThan(0);
  expect(r.accepted[0].validationWarning).toBe('non-text-field-normalized');
  // A korábbi összeomlási pont: .replace szövegen hívható.
  expect(() => r.accepted[0].explanation.replace(/<[^>]*>/g,'')).not.toThrow();
 });
 test('numeric and array explanations become text',()=>{
  expect(safeSuggestionText(42)).toBe('42');
  expect(safeSuggestionText(['Nyelvtani','hiba'])).toBe('Nyelvtani hiba');
  expect(safeSuggestionText({x:1},'AI Suggestion')).toBe('AI Suggestion');
  expect(safeSuggestionText(null,'AI Suggestion')).toBe('AI Suggestion');
 });
 test('object snippets without a usable source anchor are rejected without crashing',()=>{
  const r=validateEditSuggestionsTiered([{originalSnippet:{a:1},suggestedSnippet:['x'],explanation:7}],source,'fix','lenient');
  expect(r.accepted).toHaveLength(0);
  expect(r.rejected).toHaveLength(1);
  expect(r.rejected[0]?.reason).toBe('missing-required-field');
 });
 test('one malformed item does not block the valid ones',()=>{
  const r=validateEditSuggestionsTiered([
   {originalSnippet:source,suggestedSnippet:'Ez egy helyes mondat.',explanation:{bad:true}},
   'not-an-object',
   null,
   {originalSnippet:source,suggestedSnippet:'Ez egy javított mondat.',explanation:'Javítás.'},
  ],source,'fix','lenient');
  expect(r.accepted.length).toBe(2);
  expect(r.rejected.length).toBe(2);
 });
 test('balanced mode warns instead of silently rejecting a large length-ratio fix',()=>{
  const item={originalSnippet:'A robot megállt a kapunál.',suggestedSnippet:'A robot megállt a kapunál, teljesen mozdulatlanul.',explanation:'A mondat nyelvtani szerkezete javítva.'};
  const r=validateEditSuggestionsTiered([item],item.originalSnippet,'fix','balanced');
  expect(r.accepted).toHaveLength(1);
  expect(r.accepted[0].validationWarning).toBe('fix-change-too-large');
  expect(r.rejected).toHaveLength(0);
 });
 test('strict mode still rejects a fix with an excessive length ratio',()=>{
  const item={originalSnippet:'A robot megállt a kapunál.',suggestedSnippet:'A robot megállt a kapunál, teljesen mozdulatlanul.',explanation:'A mondat nyelvtani szerkezete javítva.'};
  const r=validateEditSuggestionsTiered([item],item.originalSnippet,'fix','strict');
  expect(r.accepted).toHaveLength(0);
  expect(r.rejected[0]?.reason).toBe('fix-change-too-large');
 });
});
