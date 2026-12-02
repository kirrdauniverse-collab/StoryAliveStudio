import { describe, expect, test } from 'bun:test';
import {
    buildMediaLanguagePolicy,
    buildPromptLanguagePolicy,
    getLanguageName,
} from './promptLanguagePolicy';

describe('global AI prompt language policy', () => {
    test('keeps internal instructions English when Hungarian UI edits German content', () => {
        const policy = buildPromptLanguagePolicy('hu-HU', 'de-DE');
        expect(policy).toContain('INTERNAL PROMPT LANGUAGE: English');
        expect(policy).toContain('SELECTED CONTENT LANGUAGE (default for new content): German');
        expect(policy).toContain('UI LANGUAGE: Hungarian');
        expect(policy).toContain('Never translate source content');
    });

    test('keeps corrections in the source language while explanations follow the UI', () => {
        const policy = buildPromptLanguagePolicy('hu', 'de');
        expect(policy).toContain('detect the language of the supplied text and preserve it');
        expect(policy).toContain('explanations, correction reasons');
        expect(policy).toContain('UI LANGUAGE: Hungarian');
        expect(policy).toContain('CONTENT LANGUAGE: German');
    });

    test('supports a different UI and content language in reverse', () => {
        const policy = buildPromptLanguagePolicy('de', 'hu');
        expect(policy).toContain('UI LANGUAGE: German');
        expect(policy).toContain('SELECTED CONTENT LANGUAGE (default for new content): Hungarian');
        expect(policy).toContain('INTERNAL PROMPT LANGUAGE: English');
    });

    test('maps common locale codes to stable English language names', () => {
        expect(getLanguageName('hu-HU')).toBe('Hungarian');
        expect(getLanguageName('de_DE')).toBe('German');
        expect(getLanguageName('en')).toBe('English');
        expect(getLanguageName('unknown-language')).toBe('unknown-language');
    });

    test('preserves detected source language when it differs from the selected content language', () => {
        const policy = buildPromptLanguagePolicy('hu', 'hu');
        expect(policy).toContain('The detected source language takes precedence over the CONTENT LANGUAGE setting when they differ');
        expect(policy).toContain('do not silently translate the document');
    });

    test('uses the same language separation for image and video prompts', () => {
        const policy = buildMediaLanguagePolicy('hu', 'de');
        expect(policy).toContain('All internal instructions and model-facing production guidance are in English');
        expect(policy).toContain('CONTENT LANGUAGE (German)');
        expect(policy).toContain('UI LANGUAGE (Hungarian)');
    });
});
