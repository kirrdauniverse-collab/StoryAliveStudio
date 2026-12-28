import { describe, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body></body></html>');
(globalThis as any).DOMParser = dom.window.DOMParser;
const { validateEditSuggestions, validateEditSuggestionsTiered } = await import('../services/ai/suggestionValidation');
describe('format suggestion validation', () => {
    const source = '<p>Árnyék borult a <span style="color:red">régi házra</span>.</p><p><img alt="hold" src="data:image/png;base64,AAAA"></p><p><span class="instruction-highlight" data-instruction="slow" data-instruction-type="audio">[[AUDIO:anna]]</span></p>';
    test('allows typography changes when all manuscript words and media remain', () => {
        const item = {
            originalSnippet: source,
            suggestedSnippet: '<h2>Árnyék borult a <strong>régi házra</strong>.</h2><p><img alt="hold" src="data:image/png;base64,AAAA"></p><p><span class="instruction-highlight" data-instruction="slow" data-instruction-type="audio">[[AUDIO:anna]]</span></p>',
            explanation: 'A címsor tipográfiai rendezése.'
        };
        expect(validateEditSuggestions([item], source, 'format')).toHaveLength(1);
    });
    test('rejects silent word loss or substitution', () => {
        const item = {
            originalSnippet: source,
            suggestedSnippet: '<p>Árnyék borult a házra.</p><p><img alt="hold" src="data:image/png;base64,AAAA"></p><p><span class="instruction-highlight" data-instruction="slow" data-instruction-type="audio">[[AUDIO:anna]]</span></p>',
            explanation: 'Formázás.'
        };
        expect(validateEditSuggestions([item], source, 'format')).toHaveLength(0);
    });
    test('keeps every manuscript word and its order immutable even in lenient mode', () => {
        const originalSnippet = '<p>A régi ház áll.</p>';
        const changedWord = { originalSnippet, suggestedSnippet: '<p>Az régi ház áll.</p>', explanation: 'Formázás.' };
        const changedOrder = { originalSnippet, suggestedSnippet: '<p>A ház régi áll.</p>', explanation: 'Formázás.' };
        expect(validateEditSuggestions([changedWord], originalSnippet, 'format')).toHaveLength(0);
        const legacyOverride = validateEditSuggestionsTiered([changedWord], originalSnippet, 'format', 'lenient', { allowFormattingWordChanges: true });
        expect(legacyOverride.accepted).toHaveLength(0);
        expect(legacyOverride.rejected[0]?.reason).toBe('format-changed-manuscript-words');
        expect(validateEditSuggestionsTiered([changedOrder], originalSnippet, 'format', 'lenient').accepted).toHaveLength(0);
    });
    test('rejects a no-op formatting suggestion even when the model invents an explanation', () => {
        const item = { originalSnippet: '<p>Változatlan szöveg.</p>', suggestedSnippet: '<p>Változatlan szöveg.</p>', explanation: 'A felesleges szóközök javítva.' };
        expect(validateEditSuggestions([item], item.originalSnippet, 'format')).toHaveLength(0);
    });
    test('rejects removal of an existing image or instruction marker', () => {
        const item = { originalSnippet: source, suggestedSnippet: '<p>Árnyék borult a régi házra.</p>', explanation: 'Formázás.' };
        expect(validateEditSuggestions([item], source, 'format')).toHaveLength(0);
    });
});
