import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectJsonArray } from '../services/ai/aiUtils';

test('inspectJsonArray distinguishes an explicit empty array from malformed JSON', () => {
    assert.deepEqual(inspectJsonArray('[]'), { status: 'valid-empty', value: [] });
    const invalid = inspectJsonArray('[{"text":');
    assert.equal(invalid.status, 'invalid');
    assert.equal(invalid.value.length, 0);
});

test('inspectJsonArray preserves recovered and wrapped data', () => {
    const direct = inspectJsonArray('[{"id":1}]');
    assert.equal(direct.status, 'valid-data');
    assert.deepEqual(direct.value, [{ id: 1 }]);
    assert.deepEqual(inspectJsonArray('{"suggestions":[]}'), { status: 'valid-empty', value: [] });
});
