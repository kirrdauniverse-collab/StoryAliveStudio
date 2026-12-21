import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateFormatSuggestions } from '../services/ai/formatSuggestionAggregation';
import type { AIFixSuggestion } from '../types';

const suggestion = (id: string, originalSnippet: string, suggestedSnippet: string): AIFixSuggestion => ({
    id, originalSnippet, suggestedSnippet, explanation: 'Formázva.', type: 'Formázás'
});

test('format aggregation merges only when all source chunks succeeded', () => {
        const result = aggregateFormatSuggestions([
            suggestion('a', '<p>A</p>', '<h1>A</h1>'),
            suggestion('b', '<p>B</p>', '<h2>B</h2>')
        ], '<p>A</p><p>B</p>', 0, 2);
        assert.equal(result.length, 1);
        assert.equal(result[0].originalSnippet, '<p>A</p><p>B</p>');
        assert.equal(result[0].suggestedSnippet, '<h1>A</h1><h2>B</h2>');
});

test('format aggregation keeps successful chunks separate when any source chunk failed', () => {
        const result = aggregateFormatSuggestions([
            suggestion('a', '<p>A</p>', '<h1>A</h1>'),
            suggestion('c', '<p>C</p>', '<h2>C</h2>')
        ], '<p>A</p><p>B</p><p>C</p>', 1, 3);
        assert.equal(result.length, 2);
        assert.deepEqual(result.map(item => item.originalSnippet), ['<p>A</p>', '<p>C</p>']);
        assert.equal(result.every(item => item.validationWarning?.includes('1 / 3')), true);
        assert.equal(result.some(item => item.originalSnippet === '<p>A</p><p>B</p><p>C</p>'), false);
});

test('format aggregation does not invent a successful empty result', () => {
        assert.deepEqual(aggregateFormatSuggestions([], '<p>A</p>', 1, 1), []);
});
