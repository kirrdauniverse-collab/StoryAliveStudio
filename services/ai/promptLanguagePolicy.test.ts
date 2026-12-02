import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildMediaLanguagePolicy,
    buildPromptLanguagePolicy,
    getLanguageName,
} from './promptLanguagePolicy';

test('English internal prompts keep Hungarian UI and German content separate', () => {
    const policy = buildPromptLanguagePolicy('hu-HU', 'de-DE');
    assert.match(policy, /INTERNAL PROMPT LANGUAGE: English/);
    assert.match(policy, /SELECTED CONTENT LANGUAGE \(default for new content\): German/);
    assert.match(policy, /UI LANGUAGE: Hungarian/);
    assert.match(policy, /Never translate source content/);
});

test('corrections preserve source language while explanations follow the UI language', () => {
    const policy = buildPromptLanguagePolicy('hu', 'de');
    assert.match(policy, /detect the language of the supplied text and preserve it/);
    assert.match(policy, /explanations, correction reasons/);
    assert.match(policy, /UI LANGUAGE: Hungarian/);
    assert.match(policy, /CONTENT LANGUAGE.*German/);
});

test('reverse language pair is supported', () => {
    const policy = buildPromptLanguagePolicy('de', 'hu');
    assert.match(policy, /UI LANGUAGE: German/);
    assert.match(policy, /SELECTED CONTENT LANGUAGE \(default for new content\): Hungarian/);
    assert.match(policy, /INTERNAL PROMPT LANGUAGE: English/);
});

test('common locale codes map to stable English language names', () => {
    assert.equal(getLanguageName('hu-HU'), 'Hungarian');
    assert.equal(getLanguageName('de_DE'), 'German');
    assert.equal(getLanguageName('en'), 'English');
    assert.equal(getLanguageName('unknown-language'), 'unknown-language');
});

test('detected source language takes precedence for existing documents', () => {
    const policy = buildPromptLanguagePolicy('hu', 'hu');
    assert.match(policy, /The detected source language takes precedence over the CONTENT LANGUAGE setting when they differ/);
    assert.match(policy, /do not silently translate the document/);
});

test('media prompts keep internal instructions English and visible text in source language', () => {
    const policy = buildMediaLanguagePolicy('hu', 'de');
    assert.match(policy, /All internal instructions and model-facing production guidance are in English/);
    assert.match(policy, /CONTENT LANGUAGE \(German\)/);
    assert.match(policy, /UI LANGUAGE \(Hungarian\)/);
});
