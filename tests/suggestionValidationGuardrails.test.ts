import { describe, expect, test } from 'bun:test';
import {
    getEditSuggestionValidationReason,
    isLikelyForeignLanguageReplacement,
    resolveValidationMode,
    validateEditSuggestionsTiered
} from '../services/ai/suggestionValidation';

const hungarianChunk =
    'Ezzel kezdetét vette a hajsza. A férfi még nem tudta, hogy merre meneküljön, és a nő közben figyelte az utcát.';

describe('AI editor language and source-integrity guardrails', () => {
    test('detects a short English translation using the whole Hungarian chunk as context', () => {
        expect(isLikelyForeignLanguageReplacement(
            'Ezzel kezdetét vette a hajsza.',
            'This marked the beginning of the chase.',
            hungarianChunk
        )).toBe(true);
    });

    test('rejects a Hungarian-to-English translation even in explicit lenient mode', () => {
        const result = validateEditSuggestionsTiered([{
            originalSnippet: 'Ezzel kezdetét vette a hajsza.',
            suggestedSnippet: 'This marked the beginning of the chase.',
            explanation: 'A mondat angol fordítása.',
            type: 'fix'
        }], hungarianChunk, 'fix', 'lenient');

        expect(result.accepted).toHaveLength(0);
        expect(result.rejected[0]?.reason).toBe('foreign-language-replacement');
    });

    test('keeps a small, genuine Hungarian punctuation correction', () => {
        const source = 'Azt mondta hogy visszajön. A férfi még nem válaszolt.';
        const result = getEditSuggestionValidationReason({
            originalSnippet: 'Azt mondta hogy visszajön.',
            suggestedSnippet: 'Azt mondta, hogy visszajön.',
            explanation: 'A tagmondatot vessző választja el.',
            type: 'fix'
        }, source, 'fix');

        expect(result).toBeNull();
    });

    test('rejects a fabricated or inexact source quote even in lenient mode', () => {
        const source = 'A férfi még nem tudta, hogy merre meneküljön.';
        const result = validateEditSuggestionsTiered([{
            originalSnippet: 'A férfi nem tudta merre menekülni.',
            suggestedSnippet: 'A férfi nem tudta, merre meneküljön.',
            explanation: 'Nyelvtani javítás.',
            type: 'fix'
        }], source, 'fix', 'lenient');

        expect(result.accepted).toHaveLength(0);
        expect(result.rejected[0]?.reason).toBe('source-quote-not-exact');
    });

    test('rejects excessive content expansion in fix mode', () => {
        const original = 'Vera bólintott, majd apró adatkristályt nyomott a robot kezébe.';
        const source = original + ' A férfi még nem tudta, hogy mit tegyen.';
        const reason = getEditSuggestionValidationReason({
            originalSnippet: original,
            suggestedSnippet: original + ' Dante ezután újabb, részletes és hosszú cselekvéssorba kezdett a szobában.',
            explanation: 'Stílusjavítás.',
            type: 'fix'
        }, source, 'fix');

        expect(reason).toBe('fix-change-too-large');
    });

    test('uses the balanced baseline for automatic validation, including local models', () => {
        expect(resolveValidationMode('auto', true)).toBe('balanced');
        expect(resolveValidationMode(undefined, false)).toBe('balanced');
        expect(resolveValidationMode('lenient', true)).toBe('lenient');
    });
});
