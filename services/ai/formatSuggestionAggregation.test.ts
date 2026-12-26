import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveFormatChunkResult } from './formatSuggestionAggregation';

describe('format chunk result resolution', () => {
    test('accepts a single full-chunk result even when the echoed source quote was truncated', () => {
        const source = '<p>Az eredeti teljes mondat.</p><p>A második bekezdés.</p>';
        const result = resolveFormatChunkResult(source, [{
            originalSnippet: '<p>Az eredeti',
            suggestedSnippet: '<h2>Az eredeti teljes mondat.</h2><p>A második bekezdés.</p>'
        }]);
        assert.equal(result?.suggestedSnippet, '<h2>Az eredeti teljes mondat.</h2><p>A második bekezdés.</p>');
    });

    test('still merges multiple exact non-overlapping source ranges losslessly', () => {
        const source = 'Első bekezdés. Második bekezdés.';
        const result = resolveFormatChunkResult(source, [
            { originalSnippet: 'Első bekezdés.', suggestedSnippet: '<p>Első bekezdés.</p>' },
            { originalSnippet: 'Második bekezdés.', suggestedSnippet: '<p>Második bekezdés.</p>' }
        ]);
        assert.equal(result?.suggestedSnippet, '<p>Első bekezdés.</p> <p>Második bekezdés.</p>');
    });

    test('rejects overlapping or ambiguous multi-item source ranges', () => {
        assert.equal(resolveFormatChunkResult('azonos szöveg és azonos szöveg', [
            { originalSnippet: 'azonos szöveg', suggestedSnippet: 'egyik' },
            { originalSnippet: 'szöveg és', suggestedSnippet: 'másik' }
        ]), null);
    });

    test('rejects empty or malformed full-chunk replacements', () => {
        assert.equal(resolveFormatChunkResult('forrás', [{ originalSnippet: 'forrás', suggestedSnippet: '  ' }]), null);
        assert.equal(resolveFormatChunkResult('forrás', []), null);
    });
});
