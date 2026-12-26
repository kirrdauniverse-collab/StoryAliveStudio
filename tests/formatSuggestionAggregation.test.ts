import test from 'node:test';
import assert from 'node:assert/strict';
import {
    aggregateFormatSuggestions,
    mergeFormatChunkItems
} from '../services/ai/formatSuggestionAggregation';
import type { AIFixSuggestion } from '../types';

const suggestion = (id: string, chunkIndex: number, originalSnippet: string, suggestedSnippet: string): AIFixSuggestion => ({
    id, chunkIndex, originalSnippet, suggestedSnippet, explanation: 'Formázva.', type: 'Formázás'
});

test('one model chunk with multiple exact non-overlapping edits is merged and untouched gaps survive', () => {
    const source = '<p>Első bekezdés.</p><p>Változatlan középső rész.</p><p>Utolsó bekezdés.</p>';
    const merged = mergeFormatChunkItems(source, [
        { originalSnippet: '<p>Első bekezdés.</p>', suggestedSnippet: '<h1>Első bekezdés.</h1>' },
        { originalSnippet: '<p>Utolsó bekezdés.</p>', suggestedSnippet: '<h2>Utolsó bekezdés.</h2>' }
    ]);
    assert.equal(
        merged?.suggestedSnippet,
        '<h1>Első bekezdés.</h1><p>Változatlan középső rész.</p><h2>Utolsó bekezdés.</h2>'
    );
});

test('overlapping, duplicate, missing, or non-exact source anchors are rejected', () => {
    const source = '<p>Azonos.</p><p>Azonos.</p>';
    assert.equal(mergeFormatChunkItems(source, [
        { originalSnippet: '<p>Azonos.</p>', suggestedSnippet: '<h1>Azonos.</h1>' }
    ]), null);
    assert.equal(mergeFormatChunkItems('<p>ABC DEF</p>', [
        { originalSnippet: 'ABC', suggestedSnippet: 'A' },
        { originalSnippet: 'ABC DEF', suggestedSnippet: 'B' }
    ]), null);
    assert.equal(mergeFormatChunkItems('<p>ABC</p>', [
        { originalSnippet: '<p>ABC</p>', suggestedSnippet: '' }
    ]), null);
});

test('complete aggregation preserves unchanged chunks and returns one full-document replacement', () => {
    const result = aggregateFormatSuggestions([
        suggestion('a', 0, '<p>A</p>', '<h1>A</h1>'),
        suggestion('c', 2, '<p>C</p>', '<h2>C</h2>')
    ], '<p>A</p><p>B</p><p>C</p>', 0, 3, ['<p>A</p>', '<p>B</p>', '<p>C</p>']);
    assert.equal(result.length, 1);
    assert.equal(result[0].originalSnippet, '<p>A</p><p>B</p><p>C</p>');
    assert.equal(result[0].suggestedSnippet, '<h1>A</h1><p>B</p><h2>C</h2>');
});

test('format aggregation rejects failed or missing chunk maps rather than exposing partial replacements', () => {
    assert.deepEqual(aggregateFormatSuggestions([
        suggestion('a', 0, '<p>A</p>', '<h1>A</h1>')
    ], '<p>A</p><p>B</p>', 1, 2, ['<p>A</p>', '<p>B</p>']), []);
    assert.deepEqual(aggregateFormatSuggestions([
        suggestion('a', 0, '<p>A</p>', '<h1>A</h1>')
    ], '<p>A</p><p>B</p>', 0, 2, []), []);
});

test('duplicate output suggestions for the same chunk are rejected', () => {
    assert.deepEqual(aggregateFormatSuggestions([
        suggestion('a', 0, '<p>A</p>', '<h1>A</h1>'),
        suggestion('b', 0, '<p>A</p>', '<h2>A</h2>')
    ], '<p>A</p>', 0, 1, ['<p>A</p>']), []);
});

test('an all-unchanged document does not invent a suggestion', () => {
    assert.deepEqual(aggregateFormatSuggestions([], '<p>A</p>', 0, 1, ['<p>A</p>']), []);
});
