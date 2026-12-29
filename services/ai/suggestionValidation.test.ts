import { describe, expect, test } from 'bun:test';
import { validateEditSuggestions, validateEditSuggestionsTiered, safeSuggestionText, isExplicitEmptySuggestionArray, isLikelyForeignLanguageReplacement, restoreFormattingSourceWords } from './suggestionValidation';
import { extractJson, inspectJsonArray } from './aiUtils';
describe('validateEditSuggestions',()=>{
 test('rejects an unrelated long-word substitution in fix mode',()=>{
  const source='A k\u00far\u00e1l\u00e1s ut\u00e1n t\u00e1vozott.';
  const item={originalSnippet:source,suggestedSnippet:'A k\u00ednoz\u00e1s ut\u00e1n t\u00e1vozott.',explanation:'Jav?t?s.'};
  const result=validateEditSuggestionsTiered([item],source,'fix','balanced');
  expect(result.accepted).toHaveLength(0);
  expect(result.rejected[0]?.reason).toBe('fix-unrelated-word-replacement');
 });
 test('allows a similar inflection correction in fix mode',()=>{
  const source='A robot a m\u00e1rv\u00e1nyasztalra tette.';
  const item={originalSnippet:source,suggestedSnippet:'A robot a m\u00e1rv\u00e1nyasztalon tette.',explanation:'Ragjav?t?s.'};
  expect(validateEditSuggestions([item],source,'fix')).toHaveLength(1);
 });
 test('recovers an exact source anchor across line breaks, nonbreaking spaces and dash variants',()=>{
  const source='Hol voltál ilyen sokáig?\u00A0–\u2060 kérdezte Péter tele szájjal.';
  const item={originalSnippet:'Hol voltál ilyen sokáig? - kérdezte Péter tele szájjal.',suggestedSnippet:'Hol voltál ilyen sokáig? — kérdezte Péter tele szájjal.',explanation:'A gondolatjel és a szóköz egységesítése.'};
  const result=validateEditSuggestionsTiered([item],source,'format','balanced',{allowFormattingPunctuationChanges:true});
  expect(result.accepted).toHaveLength(1);
  expect(result.accepted[0].originalSnippet).toBe(source);
 });
 test('still rejects ambiguous normalized source anchors',()=>{
  const source='Anna hazament.\nAnna\u00A0hazament.';
  const item={originalSnippet:'Anna hazament.',suggestedSnippet:'Anna hazament!',explanation:'Írásjel javítása.'};
  const result=validateEditSuggestionsTiered([item],source,'fix','balanced');
  expect(result.accepted).toHaveLength(0);
  expect(result.rejected[0]?.reason).toBe('source-quote-not-exact');
 });
 test('allows exact Hungarian preverb and verb joining in fix mode',()=>{
  const source='Anna előre ment a peronon, de valahogy mégis hátra haladt.';
  const item={originalSnippet:source,suggestedSnippet:'Anna előrement a peronon, de valahogy mégis hátrahaladt.',explanation:'Az igekötős igék helyesírásának javítása.'};
  const result=validateEditSuggestionsTiered([item],source,'fix','balanced');
  expect(result.accepted).toHaveLength(1);
  expect(result.rejected).toHaveLength(0);
 });
 test('keeps dash typography changes as real edits in fix mode',()=>{
  const source='- Hol voltál ilyen sokáig? - kérdezte Péter.';
  const item={originalSnippet:source,suggestedSnippet:'– Hol voltál ilyen sokáig? – kérdezte Péter.',explanation:'A párbeszéd gondolatjeleinek egységesítése.'};
  const result=validateEditSuggestionsTiered([item],source,'fix','balanced');
  expect(result.accepted).toHaveLength(1);
  expect(result.rejected).toHaveLength(0);
 });
 test('still rejects a whitespace-only no-op in fix mode',()=>{
  const source='Anna hazament.';
  const item={originalSnippet:source,suggestedSnippet:'Anna  hazament.',explanation:'A szóközök egységesítése.'};
  const result=validateEditSuggestionsTiered([item],source,'fix','balanced');
  expect(result.accepted).toHaveLength(0);
  expect(result.rejected[0]?.reason).toBe('unchanged-snippet');
 });
 test('fix mode allows a clearly user-requested content addition without weakening source and language checks',()=>{
  const source='A robot megállt a kapunál.';
  const item={originalSnippet:source,suggestedSnippet:'A robot megállt a kapunál, majd lassan visszafordult és belépett az udvarra.',explanation:'A kért kiegészítés.'};
  const defaultResult=validateEditSuggestionsTiered([item],source,'fix','balanced');
  expect(defaultResult.accepted).toHaveLength(0);
  expect(defaultResult.rejected[0]?.reason).toBe('fix-added-content');
  const requestedResult=validateEditSuggestionsTiered([item],source,'fix','balanced',{allowExplicitUserRequestedExpansion:true});
  expect(requestedResult.accepted).toHaveLength(1);
 });
 test('explicit expansion permission does not allow invented source anchors or language changes',()=>{
  const source='A robot megállt a kapunál.';
  const item={originalSnippet:source,suggestedSnippet:'The robot stopped at the gate and then entered the yard.',explanation:'Requested addition.'};
  const result=validateEditSuggestionsTiered([item],source,'fix','balanced',{allowExplicitUserRequestedExpansion:true});
  expect(result.accepted).toHaveLength(0);
  expect(result.rejected[0]?.reason).toBe('foreign-language-replacement');
 });
 test('format mode allows punctuation changes when explicitly requested',()=>{
  const source='\u201eSz\u00e9p est\u00e9t!\u201d';
  const item={originalSnippet:source,suggestedSnippet:'"Sz\u00e9p est\u00e9t!"',explanation:'Form?z?s.'};
  const result=validateEditSuggestionsTiered([item],source,'format','balanced',{allowFormattingPunctuationChanges:true});
  expect(result.accepted).toHaveLength(1);
 });
 test('format mode at lenient tier permits punctuation and whitespace changes but preserves every word',()=>{
  const source='<p>Hol voltál ilyen sokáig? - kérdezte Péter tele szájjal.</p><p>– A boltban – mondta Anna.</p>';
  const item={originalSnippet:source,suggestedSnippet:'<p>„Hol voltál ilyen sokáig? – kérdezte Péter tele szájjal.”</p>\n<p>— A boltban — mondta Anna.</p>',explanation:'Párbeszédjelek és bekezdéstörések egységesítése.'};
  const result=validateEditSuggestionsTiered([item],source,'format','lenient',{allowFormattingPunctuationChanges:true});
  expect(result.accepted).toHaveLength(1);
 });
 test('format mode never permits word-level differences, even with the legacy override',()=>{
  const source='Anna bement a boltba.';
  const item={originalSnippet:source,suggestedSnippet:'Anna gyorsan bement a boltba.',explanation:'Formázási javaslat.'};
  const result=validateEditSuggestionsTiered([item],source,'format','lenient',{allowFormattingPunctuationChanges:true,allowFormattingWordChanges:true});
  expect(result.accepted).toHaveLength(0);
  expect(result.rejected[0]?.reason).toBe('format-changed-manuscript-words');
 });
 test('formatting must preserve every manuscript word even at the lowest slider setting',()=>{
  const source='Anna bement a boltba.';
  const item={originalSnippet:source,suggestedSnippet:'Anna gyorsan bement a boltba.',explanation:'Formázás.'};
  // The format pipeline never enables lexical changes; typo/spelling edits belong in Fix.
  const result=validateEditSuggestionsTiered([item],source,'format','lenient',{allowFormattingPunctuationChanges:true});
  expect(result.accepted).toHaveLength(0);
  expect(result.rejected[0]?.reason).toBe('format-changed-manuscript-words');
 });
 test('format mode still protects words above the lowest slider position',()=>{
  const source='Anna bement a boltba.';
  const item={originalSnippet:source,suggestedSnippet:'Anna gyorsan bement a boltba.',explanation:'Formázás.'};
  const result=validateEditSuggestionsTiered([item],source,'format','lenient',{allowFormattingPunctuationChanges:true});
  expect(result.accepted).toHaveLength(0);
  expect(result.rejected[0]?.reason).toBe('format-changed-manuscript-words');
 });
 test('format mode rejects unrequested quote and punctuation changes',()=>{
  const source='\u201eSz\u00e9p est\u00e9t!\u201d';
  const item={originalSnippet:source,suggestedSnippet:'"Sz\u00e9p est\u00e9t!"',explanation:'Form?z?s.'};
  const result=validateEditSuggestionsTiered([item],source,'format','balanced');
  expect(result.accepted).toHaveLength(0);
  expect(result.rejected[0]?.reason).toBe('format-changed-punctuation');
 });
 test('keeps exact-source genuine correction',()=>{expect(validateEditSuggestions([{originalSnippet:'Ez egy hibás mondat.',suggestedSnippet:'Ez egy helyes mondat.',explanation:'Nyelvtani hiba javítása.'}],'Ez egy hibás mondat.','proofread').length).toBe(1);});
 test('rejects unchanged and invented quote',()=>{expect(validateEditSuggestions([{originalSnippet:'A szöveg jó.',suggestedSnippet:'A szöveg jó.',explanation:'Minden rendben.'},{originalSnippet:'Nem található.',suggestedSnippet:'Nem található!',explanation:'Javítás.'}],'A szöveg jó.','proofread').length).toBe(0);});
 test('accepts empty list as valid no-error outcome',()=>{expect(validateEditSuggestions([],'Minden helyes.','proofread')).toEqual([]);});
 test('rejects invented image placeholders in every AI editing mode',()=>{
  const original='A robot megállt. [IMAGE:0: embedded-image-0]';
  const item={originalSnippet:original,suggestedSnippet:original+' [IMAGE:1: invented-image]',explanation:'Javítás.'};
  const result=validateEditSuggestionsTiered([item],original,'fix','balanced');
  expect(result.accepted).toHaveLength(0);
  expect(result.rejected[0]?.reason).toBe('suggestion-changed-image-placeholder');
 });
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
 test('restores changed manuscript words while preserving generated formatting',()=>{
  const source='<p>A régi állomás titka.</p>';
  const formatted='<h1>A modern állomás titka.</h1>';
  const result=restoreFormattingSourceWords(source,formatted);
  expect(result?.html).toBe('<h1>A régi állomás titka.</h1>');
  expect(result?.replacements).toBe(1);
 });
 test('ignores punctuation, HTML changes and ordinary hyphenation when checking manuscript words',()=>{
  const source='<p>Az ál-lomás titka, régi tábla.</p>';
  const formatted='<h1>Az állomás titka! <strong>régi</strong> tábla?</h1>';
  const result=restoreFormattingSourceWords(source,formatted);
  expect(result?.html).toBe(formatted);
  expect(result?.replacements).toBe(0);
 });
 test('treats adjacent block boundaries as word separators even when HTML structure changes',()=>{
  const source='<p>Az</p><p>alma k\u00F6rte</p>';
  const formatted='<p>Az alma</p><p>k\u00F6rte</p>';
  const result=restoreFormattingSourceWords(source,formatted);
  expect(result?.html).toBe(formatted);
  expect(result?.replacements).toBe(0);
 });
 test('uses the same hyphen-aware tokenizer when restoring manuscript words',()=>{
  const source='<p>Az \u00E1l-lom\u00E1s titka.</p>';
  const formatted='<p>Az \u00E1llom\u00E1s titka!</p>';
  const result=restoreFormattingSourceWords(source,formatted);
  expect(result?.html).toBe(formatted);
  expect(result?.replacements).toBe(0);
 });
 test('restores words across inline formatting elements without flattening markup',()=>{
  const source='<p>Az öreg állomás.</p>';
  const formatted='<p>A <em>régi</em> állomás.</p>';
  const result=restoreFormattingSourceWords(source,formatted);
  expect(result?.html).toBe('<p>Az <em>öreg</em> állomás.</p>');
 });
 test('refuses automatic word restoration when the model adds or drops words',()=>{
  const result=restoreFormattingSourceWords('<p>A régi állomás.</p>','<p>A nagyon modern állomás.</p>');
  expect(result).toBeNull();
 });
 test('JSON recovery keeps complete suggestions before a truncated final object',()=>{
  const raw='[{"originalSnippet":"A {régi} állomás","suggestedSnippet":"<h1>A {régi} állomás</h1>","explanation":"Cím","meta":{"parts":[1,2]}},{"originalSnippet":"félbemaradt';
  const result=extractJson(raw);
  expect(result).toHaveLength(1);
  expect(result[0].suggestedSnippet).toBe('<h1>A {régi} állomás</h1>');
 });
 test('JSON recovery repairs trailing commas in a complete suggestion object',()=>{
  const raw='[{"originalSnippet":"A régi állomás.","suggestedSnippet":"<p>A régi állomás.</p>","explanation":"Formázás",}]';
  const result=extractJson(raw);
  expect(result).toHaveLength(1);
  expect(result[0].explanation).toBe('Formázás');
 });
 test('JSON recovery respects nested braces and brackets inside quoted manuscript text',()=>{
  const raw='[{"originalSnippet":"A {jel} [nem utasítás] marad.","suggestedSnippet":"<blockquote>A {jel} [nem utasítás] marad.</blockquote>","explanation":"Idézet","meta":{"nested":{"value":"x"}}}]';
  const result=inspectJsonArray(raw);
  expect(result.status).toBe('valid-data');
  if (result.status === 'valid-data') {
   expect(result.value).toHaveLength(1);
   expect(result.value[0].originalSnippet).toBe('A {jel} [nem utasítás] marad.');
  }
 });
});
