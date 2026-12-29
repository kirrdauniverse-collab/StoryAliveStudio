import { describe, expect, test } from 'bun:test';
import {
    getEditSuggestionValidationReason,
    isLikelyForeignLanguageReplacement,
    resolveValidationMode,
    validateEditSuggestionsTiered,
    localizeSuggestionExplanation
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

    test('hard-rejects a changed year or numeric story fact even in lenient mode', () => {
        const source = 'Anna az 1979-es ládát kereste a padláson.';
        const result = validateEditSuggestionsTiered([{
            originalSnippet: 'Anna az 1979-es ládát kereste a padláson.',
            suggestedSnippet: 'Anna az 1983-as ládát kereste a padláson.',
            explanation: 'A dátum javítása.',
            type: 'fix'
        }], source, 'fix', 'lenient');

        expect(result.accepted).toHaveLength(0);
        expect(result.rejected[0]?.reason).toBe('fix-changed-number-or-date');
    });

    test('marks a joined/split word-boundary change for human review', () => {
        const source = 'A professzor odavezette Annát az ajtóhoz.';
        const result = validateEditSuggestionsTiered([{
            originalSnippet: 'A professzor odavezette Annát az ajtóhoz.',
            suggestedSnippet: 'A professzor oda vezette Annát az ajtóhoz.',
            explanation: 'A szó elválasztása szükséges.',
            type: 'fix'
        }], source, 'fix', 'balanced');

        expect(result.accepted).toHaveLength(1);
        expect(result.accepted[0]?.validationWarning).toBe('fix-ambiguous-word-boundary');
        expect(result.rejected).toHaveLength(0);
    });

    test('marks a rewritten hyphenated word for human review', () => {
        const source = 'A gyer-mekek megtalálták a régi állomást.';
        const result = validateEditSuggestionsTiered([{
            originalSnippet: 'A gyer-mekek megtalálták a régi állomást.',
            suggestedSnippet: 'A gyerekek megtalálták a régi állomást.',
            explanation: 'A hibás szó javítása.',
            type: 'fix'
        }], source, 'fix', 'balanced');

        expect(result.accepted).toHaveLength(1);
        expect(result.accepted[0]?.validationWarning).toBe('fix-hyphenated-word-rewrite');
        expect(result.rejected).toHaveLength(0);
    });

    test('retains a possible proper-name change as a warning at the beginning of a sentence', () => {
        const source = 'Anna belépett a szobába.';
        const result = validateEditSuggestionsTiered([{
            originalSnippet: 'Anna belépett a szobába.',
            suggestedSnippet: 'Anya belépett a szobába.',
            explanation: 'Helyesírási javítás.',
            type: 'fix'
        }], source, 'fix', 'balanced');

        expect(result.accepted).toHaveLength(1);
        expect(result.accepted[0]?.validationWarning).toBe('fix-possible-proper-name-change');
        expect(result.rejected).toHaveLength(0);
    });

    test('retains an internal proper-name change as a warning for the author', () => {
        const source = 'A professzor Annát szólította.';
        const result = validateEditSuggestionsTiered([{
            originalSnippet: 'A professzor Annát szólította.',
            suggestedSnippet: 'A professzor Anyát szólította.',
            explanation: 'Helyesírási javítás.',
            type: 'fix'
        }], source, 'fix', 'balanced');

        expect(result.accepted).toHaveLength(1);
        expect(result.accepted[0]?.validationWarning).toBe('fix-possible-proper-name-change');
        expect(result.rejected).toHaveLength(0);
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

    test('rejects several invented content words in fix mode before applying length heuristics', () => {
        const original = '– Istenem, te gépállat! – nyögte a nő, miközben a körmeit a robot fémvállába vájta.';
        const source = original + ' A férfi még nem válaszolt.';
        const reason = getEditSuggestionValidationReason({
            originalSnippet: original,
            suggestedSnippet: original.replace('.', ', és a szemei fennakadtak.'),
            explanation: 'A leírás kibővítése.',
            type: 'fix'
        }, source, 'fix');

        expect(reason).toBe('fix-added-content');
    });

    test('allows a minimal missing-word grammar correction in fix mode', () => {
        const source = 'A férfi próbált válaszolni. A nő közben figyelte az utcát.';
        const reason = getEditSuggestionValidationReason({
            originalSnippet: 'A férfi próbált válaszolni.',
            suggestedSnippet: 'A férfi megpróbált válaszolni.',
            explanation: 'Az igekötős alak javítása.',
            type: 'fix'
        }, source, 'fix');

        expect(reason).toBeNull();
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

        expect(['fix-added-content', 'fix-change-too-large']).toContain(reason);
    });

    test('uses the balanced baseline for automatic validation, including local models', () => {
        expect(resolveValidationMode('auto', true)).toBe('balanced');
        expect(resolveValidationMode(undefined, false)).toBe('balanced');
        expect(resolveValidationMode('lenient', true)).toBe('lenient');
    });

    test('replaces clearly English explanations with a Hungarian UI-language notice', () => {
        const result = localizeSuggestionExplanation('Removed unnecessary whitespace characters.', 'hu');
        expect(result.warning).toBe('explanation-language-mismatch');
        expect(result.text).toContain('nem magyar nyelven');
        expect(result.original).toBe('Removed unnecessary whitespace characters.');
    });

    test('keeps Hungarian explanations unchanged in a Hungarian UI', () => {
        const explanation = 'A mondat végéről hiányzó kérdőjel javítása.';
        const result = localizeSuggestionExplanation(explanation, 'hu');
        expect(result.text).toBe(explanation);
        expect(result.warning).toBeUndefined();
    });

    test('replaces clearly Hungarian explanations with an English UI-language notice', () => {
        const result = localizeSuggestionExplanation('A helyesírási hiba javítása.', 'en');
        expect(result.warning).toBe('explanation-language-mismatch');
        expect(result.text).toContain('not provided in English');
        expect(result.original).toBe('A helyesírási hiba javítása.');
    });
});
