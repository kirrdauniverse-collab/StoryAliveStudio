import { describe, expect, test } from 'bun:test';
import { validateEditSuggestions, isExplicitEmptySuggestionArray, isLikelyForeignLanguageReplacement } from './suggestionValidation';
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
 test('does not flag short mixed-language corrections as translations',()=>{
  expect(isLikelyForeignLanguageReplacement('A robot megállt a kapunál.', 'A robot stopped at the gate.')).toBe(false);
 });
 test('flags only a clearly English replacement of a Hungarian passage',()=>{
  expect(isLikelyForeignLanguageReplacement(
   'A robot megállt a kapunál, és figyelte az éjszakai utcát, miközben a lámpák lassan kialudtak.',
   'The robot stopped at the gate and watched the empty street while the lights slowly faded away into the darkness.'
  )).toBe(true);
 });
 test('does not enforce proofread guard on other modes',()=>{const item={originalSnippet:'not in source',suggestedSnippet:'new passage',explanation:'x'};expect(validateEditSuggestions([item],'unrelated','expand')).toEqual([item]);});
});