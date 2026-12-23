import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectJsonArray, hasEditSuggestionPayload } from '../services/ai/aiUtils';

test('inspectJsonArray distinguishes an explicit empty array from malformed JSON', () => {
    assert.deepEqual(inspectJsonArray('[]'), { status: 'valid-empty', value: [] });
    const invalid = inspectJsonArray('[{"text":');
    assert.equal(invalid.status, 'invalid');
    assert.equal(invalid.value.length, 0);
});

test('edit suggestion shape rejects schema-only output but leaves mixed arrays for item-level validation', () => {
    const schemaObject = [{ type: 'OBJECT', properties: { originalSnippet: '...', suggestedSnippet: '...' } }];
    assert.equal(hasEditSuggestionPayload(schemaObject), false);
    assert.equal(hasEditSuggestionPayload([{ originalSnippet: 'hibás', suggestedSnippet: 'helyes' }]), true);
    assert.equal(hasEditSuggestionPayload([]), true);
    assert.equal(hasEditSuggestionPayload([
        schemaObject[0],
        { originalSnippet: 'hibás', suggestedSnippet: 'helyes' }
    ]), true);
});

test('inspectJsonArray preserves recovered and wrapped data', () => {
    const direct = inspectJsonArray('[{"id":1}]');
    assert.equal(direct.status, 'valid-data');
    assert.deepEqual(direct.value, [{ id: 1 }]);
    assert.deepEqual(inspectJsonArray('{"suggestions":[]}'), { status: 'valid-empty', value: [] });
});
