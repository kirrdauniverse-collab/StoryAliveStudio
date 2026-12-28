import { describe, expect, test } from 'bun:test';
import { getLanguageToolGuidance, resolveLanguageToolCode } from '../services/ai/languageTool';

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
        expect(resolveLanguageToolCode('Angol (brit)')).toBe('en-GB');
        expect(resolveLanguageToolCode('Angol (amerikai)')).toBe('en-US');
        expect(resolveLanguageToolCode('Portugál (brazil)')).toBe('pt-BR');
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

    test('is opt-in and performs no request when disabled', async () => {
        await expect(getLanguageToolGuidance('This is a test.', 'en', { enabled: false })).resolves.toEqual({ language: '', hints: [] });
    });

    test('blocks the public anonymous endpoint and insecure remote servers', async () => {
        await expect(getLanguageToolGuidance('This is a test.', 'en', { enabled: true, baseUrl: 'https://api.languagetool.org/v2' })).rejects.toThrow(/tiltja az automatizált kéréseket/i);
        await expect(getLanguageToolGuidance('This is a test.', 'en', { enabled: true, baseUrl: 'http://example.com/v2' })).rejects.toThrow(/HTTPS szükséges/i);
    });
});
