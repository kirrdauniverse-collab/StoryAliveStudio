import { describe, expect, test } from 'bun:test';
import {
    safeSuggestionText,
    validateEditSuggestionsTiered,
    resolveValidationMode
} from '../services/ai/suggestionValidation';

/**
 * Determinisztikus, hálózat nélküli modell-szimuláció.
 * Nem állítja, hogy valódi helyi LLM-et futtat: tipikus helyi modell
 * kimeneteket ad át ugyanannak a normalizáló/validáló rétegnek, amely
 * a valódi válaszokat is kezeli.
 */
const manuscript = [
    'Nem volt ember, és ezt nem is próbálta titolni.',
    'Dante egyenesen Elena felé vette az irányat.',
    'A robot a város központjában várakozott.'
].join('\n');

describe('Local model response simulations (offline)', () => {
    test('accepts a minimal Hungarian typo correction from a local model', () => {
        const simulatedLocalResponse = [{
            originalSnippet: 'tit olni'.replace(' ', ''),
            suggestedSnippet: 'titkolni',
            explanation: 'Elgépelés javítása.',
            type: 'Helyesírás'
        }];
        const result = validateEditSuggestionsTiered(simulatedLocalResponse, manuscript, 'fix', 'balanced');
        expect(result.accepted).toHaveLength(1);
        expect(result.rejected).toHaveLength(0);
    });

    test('rejects a local model that quotes a passage not present in the manuscript', () => {
        const simulatedLocalResponse = [{
            originalSnippet: 'A város központjában várakozott.',
            suggestedSnippet: 'A város központjában csendben várakozott.',
            explanation: 'Stílusjavítás.',
            type: 'Javítás'
        }];
        const result = validateEditSuggestionsTiered(simulatedLocalResponse, manuscript, 'fix', 'balanced');
        expect(result.accepted).toHaveLength(0);
        expect(result.rejected[0]?.reason).toBe('source-quote-not-exact');
    });

    test('rejects a local model that translates Hungarian prose into English', () => {
        const simulatedLocalResponse = [{
            originalSnippet: 'Nem volt ember, és ezt nem is próbálta titolni.',
            suggestedSnippet: 'There was no human, and it did not even try to hide it.',
            explanation: 'Translation.',
            type: 'Javítás'
        }];
        const result = validateEditSuggestionsTiered(simulatedLocalResponse, manuscript, 'fix', 'balanced');
        expect(result.accepted).toHaveLength(0);
        expect(result.rejected[0]?.reason).toBe('foreign-language-replacement');
    });

    test('rejects a local model that adds invented content words', () => {
        const simulatedLocalResponse = [{
            originalSnippet: 'A robot a város központjában várakozott.',
            suggestedSnippet: 'A robot a város központjában csendben, türelmesen és egyedül várakozott.',
            explanation: 'A mondat részletesebbé tétele.',
            type: 'Javítás'
        }];
        const result = validateEditSuggestionsTiered(simulatedLocalResponse, manuscript, 'fix', 'balanced');
        expect(result.accepted).toHaveLength(0);
        expect(result.rejected[0]?.reason).toBe('fix-added-content');
    });

    test('normalizes malformed non-text fields without crashing the batch', () => {
        const simulatedLocalResponse = [{
            originalSnippet: { text: 'tit olni' },
            suggestedSnippet: ['titkolni'],
            explanation: { reason: 'typo' },
            type: 'Helyesírás'
        }];
        const result = validateEditSuggestionsTiered(simulatedLocalResponse, manuscript, 'fix', 'balanced');
        expect(result.accepted).toHaveLength(0);
        expect(result.rejected).toHaveLength(1);
        expect(result.rejected[0]?.reason).toBe('missing-required-field');
        expect(safeSuggestionText({ unexpected: true }, '')).toBe('');
    });

    test('uses the same balanced integrity baseline for local and cloud providers', () => {
        expect(resolveValidationMode(undefined, true)).toBe('balanced');
        expect(resolveValidationMode(undefined, false)).toBe('balanced');
    });

    test('accepts an explicit empty array as a valid no-change model result', () => {
        const simulatedLocalResponse: unknown[] = [];
        const result = validateEditSuggestionsTiered(simulatedLocalResponse, manuscript, 'fix', 'balanced');
        expect(result.accepted).toHaveLength(0);
        expect(result.rejected).toHaveLength(0);
    });
});
