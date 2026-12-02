import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLocalLLMPromptDirectives } from './localLLMPromptDirectives';

test('adds /no_think to the final user message for Qwen3', () => {
    const input = [
        { role: 'system' as const, content: 'English instructions.' },
        { role: 'user' as const, content: 'Proofread this Hungarian text.' }
    ];
    const output = applyLocalLLMPromptDirectives('local:qwen3-4b', input);
    assert.equal(output[1].content, 'Proofread this Hungarian text.\n/no_think');
    assert.equal(input[1].content, 'Proofread this Hungarian text.');
});

test('does not alter non-Qwen3 models', () => {
    const input = [{ role: 'user' as const, content: 'Proofread this text.' }];
    assert.equal(applyLocalLLMPromptDirectives('sambalingo-hungarian-chat', input), input);
    assert.equal(input[0].content, 'Proofread this text.');
});

test('does not duplicate an existing /no_think directive', () => {
    const input = [{ role: 'user' as const, content: 'Proofread this text.\n/no_think' }];
    assert.equal(applyLocalLLMPromptDirectives('qwen3-4b', input), input);
});

test('adds the directive to the last user message only', () => {
    const input = [
        { role: 'user' as const, content: 'First user message.' },
        { role: 'assistant' as const, content: 'Intermediate answer.' },
        { role: 'user' as const, content: 'Final user message.' }
    ];
    const output = applyLocalLLMPromptDirectives('qwen3-4b', input);
    assert.equal(output[0].content, 'First user message.');
    assert.equal(output[2].content, 'Final user message.\n/no_think');
    assert.equal(input[2].content, 'Final user message.');
});
