import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveAdaptiveChunkPlan } from '../services/ai/adaptiveChunking';

test('custom localhost provider gets conservative local adaptive limits', () => {
    const plan = resolveAdaptiveChunkPlan({ modelId: 'custom:my-model', providerId: 'local', configuredChunkSize: 9000 });
    assert.ok(plan.chunkSize <= 1200);
    assert.equal(plan.concurrency, 1);
    assert.ok(plan.maxOutputTokens <= 1024);
});
