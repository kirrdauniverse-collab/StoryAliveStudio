import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEditUserPrompt } from './editPromptBuilder';

test('user custom instruction is included exactly once', () => {
    const customInstruction = 'Only correct clear Hungarian spelling errors.';
    const prompt = buildEditUserPrompt({
        strategyContext: 'Keep the author voice.',
        customInstruction,
        schema: { type: 'array' },
        inputText: '<p>Ez a szöveg.</p>'
    });
    assert.equal(prompt.split(customInstruction).length - 1, 1);
    assert.match(prompt, /USER'S ADDITIONAL INSTRUCTIONS/);
});

test('mandatory system language policy is not duplicated into the user message', () => {
    const prompt = buildEditUserPrompt({
        strategyContext: 'Conservative proofreading.',
        customInstruction: 'Explain in Hungarian.',
        schema: { type: 'array' },
        inputText: 'A source passage.'
    });
    assert.doesNotMatch(prompt, /MANDATORY LANGUAGE POLICY/);
    assert.doesNotMatch(prompt, /INTERNAL PROMPT LANGUAGE/);
    assert.match(prompt, /SCHEMA:/);
    assert.match(prompt, /INPUT TEXT:/);
});

test('continuity and outline context remain present and separate from source input', () => {
    const prompt = buildEditUserPrompt({
        strategyContext: 'Editorial context.',
        continuityContext: 'PREVIOUS CHUNK: previous text.',
        outlineContext: 'STORY OUTLINE: the protagonist is Dante.',
        schema: { type: 'array' },
        inputText: 'The exact source.'
    });
    assert.ok(prompt.indexOf('PREVIOUS CHUNK') < prompt.indexOf('INPUT TEXT'));
    assert.ok(prompt.indexOf('STORY OUTLINE') < prompt.indexOf('INPUT TEXT'));
    assert.ok(prompt.endsWith('"""The exact source."""'));
});
