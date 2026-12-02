import { describe, expect, test } from 'bun:test';
import { validateEditSuggestions } from './suggestionValidation';
describe('validateEditSuggestions',()=>{
 test('keeps exact-source genuine correction',()=>{expect(validateEditSuggestions([{originalSnippet:'Ez egy hibás mondat.',suggestedSnippet:'Ez egy helyes mondat.',explanation:'Nyelvtani hiba javítása.'}],'Ez egy hibás mondat.','proofread').length).toBe(1);});
 test('rejects unchanged and invented quote',()=>{expect(validateEditSuggestions([{originalSnippet:'A szöveg jó.',suggestedSnippet:'A szöveg jó.',explanation:'Minden rendben.'},{originalSnippet:'Nem található.',suggestedSnippet:'Nem található!',explanation:'Javítás.'}],'A szöveg jó.','proofread').length).toBe(0);});
 test('accepts empty list as valid no-error outcome',()=>{expect(validateEditSuggestions([],'Minden helyes.','proofread')).toEqual([]);});
 test('does not enforce proofread guard on other modes',()=>{const item={originalSnippet:'a',suggestedSnippet:'b',explanation:'x'};expect(validateEditSuggestions([item],'unrelated','expand')).toEqual([item]);});
});