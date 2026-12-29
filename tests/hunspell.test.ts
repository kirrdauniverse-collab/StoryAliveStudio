import { describe, expect, test } from 'bun:test';
import { buildHunspellHints, getHunspellGuidance, isConfidentHungarianSpellingCorrection, HunspellChecker } from '../services/ai/hunspell';

const fakeChecker: HunspellChecker = {
    correct: (word) => ['helyes', 'magyar', 'szöveg', 'és', 'ez', 'egy', 'mondat', 'kirrda', 'a', 'bolygó'].includes(word),
    suggest: (word) => word === 'helytelen' ? ['helyes'] : []
};

describe('Hungarian Hunspell guidance', () => {
    test('returns spelling hints without changing the manuscript', () => {
        const source = 'Ez egy helytelen szöveg.';
        const hints = buildHunspellHints(source, fakeChecker);
        expect(hints.length).toBe(1);
        expect(hints[0]).toContain('helytelen');
        expect(hints[0]).toContain('helyes');
        expect(source).toBe('Ez egy helytelen szöveg.');
    });

    test('does not flag capitalized proper names inside sentences', () => {
        const hints = buildHunspellHints('A Kirrda bolygó magyar szöveg.', fakeChecker);
        expect(hints.some((hint) => hint.startsWith('- Gyanús szó: "Kirrda"'))).toBe(false);
    });

    test('recognizes Hungarian accented capitals when protecting proper names', () => {
        const hints = buildHunspellHints('A robot látta Árnyék alakját a folyosón.', fakeChecker);
        expect(hints.some((hint) => hint.includes('"Árnyék"'))).toBe(false);
    });

    test('ignores HTML tags and image placeholders', () => {
        const hints = buildHunspellHints('<p>Ez egy helytelen szöveg.</p>[IMAGE:cover.png]', fakeChecker);
        expect(hints.length).toBe(1);
        expect(hints[0]).toContain('helytelen');
        expect(hints[0]).not.toContain('cover');
    });

    test('is opt-in and does not run for non-Hungarian content', async () => {
        expect(await getHunspellGuidance('helo world', 'en', false)).toEqual({ language: '', hints: [] });
        expect(await getHunspellGuidance('helo world', 'en', true)).toEqual({ language: 'en', hints: [] });
    });

    test('adds a contextual accent hint when a dictionary-valid word is likely misspelled', async () => {
        const guidance = await getHunspellGuidance('Anna koran felkelt. A Korán könyvet olvasta.', 'hu', true);
        expect(guidance.hints.some((hint) => hint.includes('koran') && hint.includes('korán'))).toBe(true);
        expect(guidance.hints.filter((hint) => hint.startsWith('- Kontextusfüggő ékezetellenőrzés'))).toHaveLength(1);
    });

    test('recognizes a confident dictionary-backed typo correction but not ambiguous word-boundary edits', async () => {
        expect(await isConfidentHungarianSpellingCorrection('sárkanyt', 'sárkányt')).toBe(true);
        expect(await isConfidentHungarianSpellingCorrection('haza ment', 'hazament')).toBe(false);
        expect(await isConfidentHungarianSpellingCorrection('Anna', 'anna')).toBe(false);
    });

    test('uses the real bundled Hungarian dictionary and protects dictionary-valid hyphenated forms', async () => {
        const guidance = await getHunspellGuidance(
            'Anna látta a sárkanyt, majd a gyer-mekek felé fordult.',
            'hu',
            true
        );
        expect(guidance.language).toBe('hu-HU');
        expect(guidance.hints.some((hint) => hint.includes('sárkany') && hint.includes('sárkány'))).toBe(true);
        expect(guidance.hints.some((hint) => hint.includes('gyer-mekek') && hint.includes('gyermekek'))).toBe(true);
        expect(guidance.hints.some((hint) => hint.includes('Gyanús szó: "Anna"'))).toBe(false);
        expect(guidance.hints.some((hint) => hint.includes('Gyanús szó: "gyer"'))).toBe(false);
        expect(guidance.hints.some((hint) => hint.includes('Gyanús szó: "mekek"'))).toBe(false);
    });
});
