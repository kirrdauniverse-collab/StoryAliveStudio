import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeNonOverlappingQualitySuggestions } from './qualityPass';

describe('quality-pass suggestion merge', () => {
    test('adds new exact non-overlapping corrections without replacing accepted work', () => {
        const first = [{ originalSnippet: 'koran', suggestedSnippet: 'korán' }];
        const second = [{ originalSnippet: 'kenyeret vesz', suggestedSnippet: 'kenyeret venni' }];
        const result = mergeNonOverlappingQualitySuggestions(
            'Anna koran felkelt, majd elment kenyeret vesz.',
            first,
            second
        );
        assert.equal(result.addedCount, 1);
        assert.equal(result.skippedCount, 0);
        assert.equal(result.suggestions.length, 2);
        assert.equal(result.suggestions[0], first[0]);
    });

    test('rejects overlapping and ambiguous later suggestions', () => {
        const first = [{ originalSnippet: 'a kutya', suggestedSnippet: 'a kutya' }];
        const second = [
            { originalSnippet: 'kutya mellett', suggestedSnippet: 'mellette' },
            { originalSnippet: 'nincs ilyen', suggestedSnippet: 'valami' }
        ];
        const result = mergeNonOverlappingQualitySuggestions('a kutya mellett', first, second);
        assert.equal(result.addedCount, 0);
        assert.equal(result.skippedCount, 2);
        assert.equal(result.suggestions.length, 1);
    });

    test('fails closed if an existing accepted suggestion has no unique exact source anchor', () => {
        const existing = [{ originalSnippet: 'ismétlődő', suggestedSnippet: 'javított' }];
        const result = mergeNonOverlappingQualitySuggestions(
            'ismétlődő és ismétlődő',
            existing,
            [{ originalSnippet: 'másik', suggestedSnippet: 'jobb' }]
        );
        assert.equal(result.addedCount, 0);
        assert.equal(result.suggestions, existing);
    });
});
