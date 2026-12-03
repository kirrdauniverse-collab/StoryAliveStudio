import test from 'node:test';
import assert from 'node:assert/strict';
import {
    appendNoThinkDirective,
    getThinkingControlSupport,
    getThinkingRequestOverrides
} from './thinkingControl';

test('Qwen3 local and cloud hybrid models use prompt-level no-think adapter', () => {
    assert.equal(getThinkingControlSupport('local', 'local:qwen3-4b').adapter, 'qwen-no-think');
    assert.equal(getThinkingControlSupport('qwen', 'qwen3.5-plus').adapter, 'qwen-no-think');
    assert.equal(getThinkingControlSupport('qwen', 'qwen4-max').adapter, 'qwen-no-think');
});

test('thinking-only QwQ and explicit thinking models are not offered a switch', () => {
    assert.equal(getThinkingControlSupport('local', 'qwq-32b', true).supported, false);
    assert.equal(getThinkingControlSupport('qwen', 'qwen3-8b-thinking', true).supported, false);
});

test('OpenRouter reasoning models receive the documented disabled flag', () => {
    const support = getThinkingControlSupport('openrouter', 'deepseek/deepseek-r1', true);
    assert.equal(support.adapter, 'openrouter-reasoning-off');
    assert.deepEqual(getThinkingRequestOverrides(support.adapter!).body, { reasoning: { enabled: false } });
});

test('OpenAI only offers reasoning_effort none for confirmed GPT-5 families', () => {
    const support = getThinkingControlSupport('openai', 'gpt-5.4', true);
    assert.equal(support.adapter, 'openai-reasoning-none');
    assert.deepEqual(getThinkingRequestOverrides(support.adapter!).body, { reasoning_effort: 'none' });
    assert.equal(getThinkingControlSupport('openai', 'gpt-6.2-astra', true).supported, false);
});

test('Gemini 2.5 Flash uses a zero thinking budget, not newer Gemini models', () => {
    const support = getThinkingControlSupport('google', 'models/gemini-2.5-flash', true);
    assert.equal(support.adapter, 'gemini-thinking-budget-zero');
    assert.deepEqual(getThinkingRequestOverrides(support.adapter!).googleConfig, { thinkingConfig: { thinkingBudget: 0 } });
    assert.equal(getThinkingControlSupport('google', 'gemini-2.5-pro', true).supported, false);
    assert.equal(getThinkingControlSupport('google', 'gemini-3.8-flash-thinking', true).supported, false);
});

test('unsupported providers fail closed without request parameters', () => {
    const support = getThinkingControlSupport('puter', 'claude-3-7-sonnet', true);
    assert.equal(support.supported, false);
    assert.deepEqual(getThinkingRequestOverrides('qwen-no-think'), { appendNoThink: true });
});

test('the no-think directive is appended only to the last user message', () => {
    const messages = [
        { role: 'system', content: 'System instructions' },
        { role: 'user', content: 'First question' },
        { role: 'assistant', content: 'Interim reply' },
        { role: 'user', content: 'Final question' }
    ];
    const result = appendNoThinkDirective(messages);
    assert.equal(result[1].content, 'First question');
    assert.equal(result[3].content, 'Final question\n/no_think');
    assert.equal(messages[3].content, 'Final question');
    assert.equal(appendNoThinkDirective(result), result);
});
