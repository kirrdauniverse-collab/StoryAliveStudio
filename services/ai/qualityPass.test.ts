import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
    filterObjectiveQualitySuggestions,
    mergeNonOverlappingQualitySuggestions,
    scoreFormattingQuality
} from './qualityPass';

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

    test('allows one-character spelling repair and rejects paraphrase/style suggestions', () => {
        const source = 'A könyel mellett; többi többi nap is eljött.';
        const result = filterObjectiveQualitySuggestions(source, [
            { type: 'fix', originalSnippet: 'könyel', suggestedSnippet: 'könyvel' },
            { type: 'fix', originalSnippet: 'többi többi nap', suggestedSnippet: 'többi nap' },
            { type: 'style', originalSnippet: 'többi többi nap', suggestedSnippet: 'többi nap' },
            { type: 'style', originalSnippet: 'A könyel mellett', suggestedSnippet: 'A könyvel közelében' },
            { type: 'fix', originalSnippet: 'A könyel mellett', suggestedSnippet: 'A könyvel közelében' }
        ]);
        assert.equal(result.accepted.length, 3);
        assert.equal(result.rejectedCount, 2);
    });

    test('rejects non-unique source quotes in later passes', () => {
        const result = filterObjectiveQualitySuggestions('könyel és könyel', [
            { type: 'fix', originalSnippet: 'könyel', suggestedSnippet: 'könyvel' }
        ]);
        assert.equal(result.accepted.length, 0);
        assert.equal(result.rejectedCount, 1);
    });

    test('formatting score rewards semantic blocks and penalizes redundant breaks', () => {
        const plain = '<p>Első.</p><p>Második.</p>';
        const structured = '<h1>Cím</h1><p>Első.</p><blockquote><p>Második.</p></blockquote>';
        const noisy = '<p>Első.<br><br></p><p></p>';
        assert.ok(scoreFormattingQuality(structured) > scoreFormattingQuality(plain));
        assert.ok(scoreFormattingQuality(plain) > scoreFormattingQuality(noisy));
    });
});
