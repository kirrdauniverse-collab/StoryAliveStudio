import test from 'node:test';
import assert from 'node:assert/strict';
import {
    getSuggestionFingerprint,
    isNoChangeExplanation,
    normalizeSuggestionCategory,
    validateEditSuggestions
} from './suggestionValidation';


test('keeps legitimate Hungarian explanations containing the word helyes', () => {
    const result = validateEditSuggestions([{
        originalSnippet: 'unatozó',
        suggestedSnippet: 'unatkozó',
        explanation: "A 'unatozó' szó helyesen 'unatkozó'.",
        type: 'typos'
    }], 'A nő unatozó volt.', 'fix');
    assert.equal(result.length, 1);
    assert.equal(isNoChangeExplanation("A 'unatozó' szó helyesen 'unatkozó'."), false);
});

test('rejects explicit no-change explanations, but not a correct-form explanation', () => {
    assert.equal(isNoChangeExplanation('Nincs szükség javításra.'), true);
    assert.equal(isNoChangeExplanation('A szöveg helyes, nincs benne hiba.'), true);
    assert.equal(isNoChangeExplanation('A szó helyes alakja „unatkozó”.'), false);
});

test('proofread guard keeps a genuine source-anchored correction', () => {
    const result = validateEditSuggestions([{
        originalSnippet: 'unatozó',
        suggestedSnippet: 'unatkozó',
        explanation: 'A szó helyes alakja „unatkozó”.',
        type: 'typos'
    }], 'A nő unatozó volt.', 'proofread');
    assert.equal(result.length, 1);
});

test('proofread guard rejects no-op and no-error model suggestions', () => {
    const result = validateEditSuggestions([
        { originalSnippet: 'A mondat jó.', suggestedSnippet: 'A mondat jó.', explanation: 'Nincs hiba.', type: 'no_error' },
        { originalSnippet: 'A mondat jó.', suggestedSnippet: 'A mondat jó!', explanation: 'Nincs szükség javításra.', type: 'punctuation' }
    ], 'A mondat jó.', 'proofread');
    assert.deepEqual(result, []);
});

test('category codes are localized to Hungarian UI', () => {
    assert.equal(normalizeSuggestionCategory('typos', 'hu', 'proofread'), 'Helyesírás');
    assert.equal(normalizeSuggestionCategory('punctuation', 'hu', 'fix'), 'Központozás');
});

test('category codes are localized to German UI even for Hungarian content', () => {
    assert.equal(normalizeSuggestionCategory('grammar', 'de-DE', 'fix'), 'Grammatik');
    assert.equal(normalizeSuggestionCategory('typos', 'de-DE', 'proofread'), 'Rechtschreibung');
});

test('unknown model category cannot leak English into a Hungarian UI', () => {
    assert.equal(normalizeSuggestionCategory('invented-model-label', 'hu', 'fix'), 'Javítás');
});

test('suggestion fingerprint is stable across whitespace and quote variants', () => {
    const a = getSuggestionFingerprint({ originalSnippet: 'Ez  egy „mondat”.', suggestedSnippet: 'Ez egy "mondat".' });
    const b = getSuggestionFingerprint({ originalSnippet: 'Ez egy "mondat".', suggestedSnippet: 'Ez egy „mondat”.' });
    assert.equal(a, b);
});
