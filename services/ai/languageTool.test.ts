import { describe, expect, test } from 'bun:test';
import { resolveLanguageToolCode } from './languageTool';

describe('LanguageTool content-language mapping', () => {
    test('maps the editor language choices to their LanguageTool locales', () => {
        expect(resolveLanguageToolCode('en')).toBe('en-US');
        expect(resolveLanguageToolCode('de')).toBe('de-DE');
        expect(resolveLanguageToolCode('fr')).toBe('fr');
        expect(resolveLanguageToolCode('es')).toBe('es');
        expect(resolveLanguageToolCode('it')).toBe('it');
    });

    test('maps localized language names as well as language codes', () => {
        expect(resolveLanguageToolCode('Angol')).toBe('en-US');
        expect(resolveLanguageToolCode('Német')).toBe('de-DE');
        expect(resolveLanguageToolCode('Francia')).toBe('fr');
        expect(resolveLanguageToolCode('Spanyol')).toBe('es');
        expect(resolveLanguageToolCode('Olasz')).toBe('it');
    });

    test('preserves explicit English regional variants', () => {
        expect(resolveLanguageToolCode('en-GB')).toBe('en-GB');
        expect(resolveLanguageToolCode('en-AU')).toBe('en-AU');
    });

    test('does not send unsupported Hungarian or unknown languages to LanguageTool', () => {
        expect(resolveLanguageToolCode('hu')).toBeNull();
        expect(resolveLanguageToolCode('hu-HU')).toBeNull();
        expect(resolveLanguageToolCode('Hungarian')).toBeNull();
        expect(resolveLanguageToolCode('unknown-language')).toBeNull();
    });
});
