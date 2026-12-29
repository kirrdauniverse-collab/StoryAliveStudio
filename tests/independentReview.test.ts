import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndependentReviewBatchPrompt, buildIndependentReviewPrompt, parseIndependentReviewBatchDecision, parseIndependentReviewDecision, retainSuggestionAfterIndependentReview, shouldRunIndependentReview } from '../services/ai/independentReview.ts';

describe('independent AI review', () => {
  it('selective mode reviews punctuation changes when enabled', () => {
    assert.equal(shouldRunIndependentReview('Hello world.', 'Hello world!', 'selective'), true);
    assert.equal(shouldRunIndependentReview('Hello world.', 'Hello world!', 'selective', { punctuation: false }), false);
  });
  it('selective mode reviews lexical and word-boundary changes', () => {
    assert.equal(shouldRunIndependentReview('oda vezette', 'odavezette', 'selective'), true);
    assert.equal(shouldRunIndependentReview('sarkany', 'sarkanyy', 'selective'), true);
  });
  it('all mode reviews punctuation-only suggestions', () => assert.equal(shouldRunIndependentReview('Hello.', 'Hello!', 'all'), true));
  it('accepts only explicit approve/hold decisions with a reason', () => {
    assert.deepEqual(parseIndependentReviewDecision('{"decision":"approve","reason":"Valid correction."}'), { decision: 'approve', reason: 'Valid correction.' });
    assert.equal(parseIndependentReviewDecision('{"decision":"maybe","reason":"unclear"}'), null);
    assert.equal(parseIndependentReviewDecision('not json'), null);
  });
  it('does not instruct the reviewer to invent hypothetical reasons to reject ordinary Hungarian corrections', () => {
    const prompt = buildIndependentReviewPrompt('haza ment', 'hazament');
    assert.match(prompt, /Do not invent hypothetical meanings/);
    assert.match(prompt, /concrete context-based risk/);
  });
  it('builds one review prompt for multiple suggestions', () => {
    const prompt = buildIndependentReviewBatchPrompt([
      { id: '0', original: 'fojton', suggested: 'folyton' },
      { id: '1', original: 'hidon', suggested: 'hídon' }
    ]);
    assert.match(prompt, /"id":"0"/);
    assert.match(prompt, /"id":"1"/);
    assert.match(prompt, /Do NOT invent hypothetical alternate meanings/);
  });
  it('parses a complete batch decision and fails closed if any id is missing', () => {
    const raw = JSON.stringify({ decisions: [
      { id: '0', decision: 'approve', reason: 'Egyértelmű helyesírási javítás.' },
      { id: '1', decision: 'hold', reason: 'A szövegben szereplő név.' }
    ] });
    const parsed = parseIndependentReviewBatchDecision(raw, ['0', '1']);
    assert.equal(parsed?.get('0')?.decision, 'approve');
    assert.equal(parsed?.get('1')?.decision, 'hold');
    assert.equal(parseIndependentReviewBatchDecision(raw, ['0', '1', '2']), null);
  });
  it('retains a held suggestion for the author instead of dropping it', () => {
    const item = { originalSnippet: 'fojton', suggestedSnippet: 'folyton' };
    const retained = retainSuggestionAfterIndependentReview(item, {
      decision: 'hold', reason: 'A reviewer could not confirm the spelling.'
    });
    assert.equal(retained.originalSnippet, 'fojton');
    assert.equal(retained.suggestedSnippet, 'folyton');
    assert.equal(retained.independentReviewWarning, 'A reviewer could not confirm the spelling.');
  });
  it('retains a candidate with a warning when the independent review is unavailable', () => {
    const retained = retainSuggestionAfterIndependentReview(
      { suggestedSnippet: 'folyton' }, null
    );
    assert.equal(retained.suggestedSnippet, 'folyton');
    assert.ok(retained.independentReviewWarning);
  });
  it('does not add a warning to an approved suggestion', () => {
    const item = { suggestedSnippet: 'folyton' };
    assert.equal(retainSuggestionAfterIndependentReview(item, {
      decision: 'approve', reason: 'Clear correction.'
    }), item);
  });
  it('includes only enabled review dimensions', () => {
    const prompt=buildIndependentReviewPrompt('Anna left.','Anna left!',{meaning:true,names:false,wordBoundaries:false,style:false,punctuation:true});
    assert.match(prompt,/MEANING/); assert.match(prompt,/PUNCTUATION/);
    assert.doesNotMatch(prompt,/NAMES:/); assert.doesNotMatch(prompt,/WORD BOUNDARIES/);
  });
});
