import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseInlineMediaInstructions } from './mediaInstructions';

describe('inline media instructions', () => {
    it('extracts audio voice and pacing settings without leaving markup in narration', () => {
        const parsed = parseInlineMediaInstructions('Nyitány. [[AUDIO: voice=Kore; speed=0.8; pitch=1.2]] A történet folytatódik.');
        assert.equal(parsed.text, 'Nyitány.\nA történet folytatódik.');
        assert.equal(parsed.voiceName, 'Kore');
        assert.equal(parsed.rate, 0.8);
        assert.equal(parsed.pitch, 1.2);
    });

    it('extracts video direction and clamps unsafe speech settings', () => {
        const parsed = parseInlineMediaInstructions('[[VIDEO: camera=close-up; mood=tense]][[AUDIO: speed=9]]Jelenet.');
        assert.deepEqual(parsed.videoInstructions, ['camera=close-up; mood=tense']);
        assert.equal(parsed.rate, 2);
        assert.equal(parsed.text, 'Jelenet.');
    });
});
