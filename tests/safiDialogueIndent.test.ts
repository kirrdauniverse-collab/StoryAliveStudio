import { describe, expect, test } from 'bun:test';
import { formatContinuationSnippet } from '../services/ai/aiUtils';
import { getEditSuggestionValidationReason } from '../services/ai/suggestionValidation';

describe('Safi dialogue indentation preference', () => {
    test('does not indent dialogue when the optional setting is disabled', () => {
        const result = formatContinuationSnippet('– Szia, megjöttem.', 'Elindultam.', false);
        expect(result?.suggestedSnippet).toContain('<p data-type="normal">– Szia, megjöttem.</p>');
        expect(result?.suggestedSnippet).not.toContain('&nbsp;&nbsp;');
    });

    test('adds the two-space dialogue indent when the setting is enabled', () => {
        const result = formatContinuationSnippet('– Szia, megjöttem.', 'Elindultam.', true);
        expect(result?.suggestedSnippet).toContain('<p data-type="normal">&nbsp;&nbsp;– Szia, megjöttem.</p>');
    });

    test('does not treat a removed dialogue indent as a language correction', () => {
        const original = '<p>\u00A0\u00A0– Helló, világ.</p>';
        const suggested = '<p>– Helló, világ.</p>';
        expect(getEditSuggestionValidationReason({
            originalSnippet: original,
            suggestedSnippet: suggested,
            explanation: 'Próba'
        }, original, 'fix')).toBeNull();
    });
});
