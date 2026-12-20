import { describe, expect, test } from 'bun:test';
import { buildHunspellHints, getHunspellGuidance, HunspellChecker } from './hunspell';

const fakeChecker: HunspellChecker = {
    // Include every ordinary word in the proper-name regression sentence.
    // Otherwise "bolygó" is flagged and its context misleadingly contains "Kirrda".
    correct: (word) => ['helyes', 'magyar', 'szöveg', 'és', 'ez', 'egy', 'mondat', 'kirrda', 'a', 'bolygó'].includes(word),
    suggest: (word) => word === 'helytelen' ? ['helyes'] : []
};

describe('Hungarian Hunspell guidance', () => {
    test('returns spelling hints without changing the manuscript', () => {
        const hints = buildHunspellHints('Ez egy helytelen szöveg.', fakeChecker);
        expect(hints.length).toBe(1);
        expect(hints[0]).toContain('helytelen');
        expect(hints[0]).toContain('helyes');
    });

    test('does not flag capitalized proper names inside sentences', () => {
        const hints = buildHunspellHints('A Kirrda bolygó magyar szöveg.', fakeChecker);
        expect(hints.some((hint) => hint.includes('Kirrda'))).toBe(false);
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
});
