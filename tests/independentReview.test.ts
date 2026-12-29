import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndependentReviewPrompt, parseIndependentReviewDecision, shouldRunIndependentReview } from '../services/ai/independentReview.ts';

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
  it('includes only enabled review dimensions', () => {
    const prompt=buildIndependentReviewPrompt('Anna left.','Anna left!',{meaning:true,names:false,wordBoundaries:false,style:false,punctuation:true});
    assert.match(prompt,/MEANING/); assert.match(prompt,/PUNCTUATION/);
    assert.doesNotMatch(prompt,/NAMES:/); assert.doesNotMatch(prompt,/WORD BOUNDARIES/);
  });
});
