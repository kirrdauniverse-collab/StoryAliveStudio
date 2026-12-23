import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findOversizedChunk, findOversizedLocalChunk, resolveAdaptiveChunkPlan } from './adaptiveChunking';

test('local auto mode blocks a single oversized structural block', () => {
  assert.equal(findOversizedLocalChunk(['x'.repeat(12000)], 1000)?.length, 12000);
  assert.equal(findOversizedLocalChunk(['x'.repeat(8000)], 1000), null);
});
test('adaptive chunking gives unknown 4B local models a tested 2000-character ceiling', () => {
  const plan = resolveAdaptiveChunkPlan({ modelId: 'local:qwen3-4b', providerId: 'local' });
  assert.equal(plan.chunkSize, 2000);
  assert.equal(plan.concurrency, 1);
  assert.equal(plan.maxOutputTokens, 1024);
});
test('the tested Gemma 3 1B local model receives the 2000-character AUTO profile', () => {
  const plan = resolveAdaptiveChunkPlan({
    modelId: 'local:gemma-3-1b-it-glm-4.7-flash-heretic-uncensored-thinking_gguf',
    providerId: 'local'
  });
  assert.equal(plan.chunkSize, 2000);
  assert.equal(plan.maxOutputTokens, 1024);
  assert.equal(plan.concurrency, 1);
});
test('adaptive chunking caps local models by model profile and context metadata', () => {
  const plan = resolveAdaptiveChunkPlan({ modelId: 'local:llama-8b', providerId: 'local', contextWindowTokens: 2048 });
  assert.equal(plan.chunkSize, 1600);
  assert.equal(plan.maxOutputTokens, 1536);
});
test('adaptive chunking does not send huge chunks to an unknown local model', () => {
  const plan = resolveAdaptiveChunkPlan({ modelId: 'local:custom-model', providerId: 'local', configuredChunkSize: 50000 });
  assert.equal(plan.chunkSize, 1200);
});
test('adaptive chunking reserves more headroom for formatting output', () => {
  const base = resolveAdaptiveChunkPlan({ modelId: 'local:qwen3-4b', providerId: 'local' });
  const format = resolveAdaptiveChunkPlan({ modelId: 'local:qwen3-4b', providerId: 'local', mode: 'format' });
  assert.equal(format.chunkSize, Math.floor(base.chunkSize / 2));
});
test('adaptive chunking uses remote context metadata and caps at 30000 chars', () => {
  const plan = resolveAdaptiveChunkPlan({ modelId: 'remote-large', providerId: 'openai', contextWindowTokens: 200000 });
  assert.equal(plan.chunkSize, 30000);
  assert.equal(plan.concurrency, 0);
});
test('adaptive chunking uses a safe default when remote context metadata is missing', () => {
  assert.equal(resolveAdaptiveChunkPlan({ modelId: 'custom-x', providerId: 'custom-x' }).chunkSize, 4000);
});

test('oversized unsplittable blocks are blocked for manual and remote requests too', () => {
  assert.equal(findOversizedChunk(['x'.repeat(100000)], 2000)?.length, 100000);
  assert.equal(findOversizedChunk(['x'.repeat(8000)], 2000), null);
});
