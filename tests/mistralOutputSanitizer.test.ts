import { describe, expect, test } from 'bun:test';
import { stripIntroducedMarkdownEmphasis } from '../services/ai/mistralOutputSanitizer';

describe('Mistral Markdown emphasis cleanup', () => {
    test('removes bold and italic wrappers introduced around edited words', () => {
        expect(stripIntroducedMarkdownEmphasis(
            'a hangszóró **n** keresztül, és **kezdte** szopni',
            'a hangszórón keresztül, és kezdett szopni'
        )).toBe('a hangszóró n keresztül, és kezdte szopni');
    });

    test('preserves asterisk emphasis already present in the source quote', () => {
        const source = 'Ez egy *szándékosan kiemelt* szó.';
        expect(stripIntroducedMarkdownEmphasis(
            'Ez egy *szándékosan kiemelt* szó, javítva.',
            source
        )).toBe('Ez egy *szándékosan kiemelt* szó, javítva.');
    });

    test('removes triple Markdown emphasis but leaves ordinary multiplication alone', () => {
        expect(stripIntroducedMarkdownEmphasis('***kiemelt*** és 2*2=4', 'kiemelt és 2*2=4'))
            .toBe('kiemelt és 2*2=4');
    });

    test('does not change text without Markdown emphasis', () => {
        const text = 'A robot visszahúzta a karját.';
        expect(stripIntroducedMarkdownEmphasis(text, text)).toBe(text);
    });
});
