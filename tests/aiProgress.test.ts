import { describe, expect, test } from 'bun:test';
import { isChunkBeforeResumeCheckpoint, normalizeResumeCheckpoint } from '../services/ai/chunkProgress';

describe('AI chunk resume progress', () => {
    test('clamps a valid resume checkpoint to the available chunk count', () => {
        expect(normalizeResumeCheckpoint(3, 10)).toBe(3);
        expect(normalizeResumeCheckpoint(20, 10)).toBe(10);
        expect(normalizeResumeCheckpoint(-4, 10)).toBe(0);
    });

    test('normalizes missing and malformed checkpoints safely', () => {
        expect(normalizeResumeCheckpoint(undefined, 10)).toBe(0);
        expect(normalizeResumeCheckpoint(Number.NaN, 10)).toBe(0);
        expect(normalizeResumeCheckpoint('3', 10)).toBe(3);
    });

    test('keeps the original checkpoint immutable while the next batch is processed', () => {
        const checkpoint = normalizeResumeCheckpoint(3, 10);
        expect([0, 1, 2].every(index => isChunkBeforeResumeCheckpoint(index, checkpoint))).toBe(true);
        expect(isChunkBeforeResumeCheckpoint(3, checkpoint)).toBe(false);
        expect(isChunkBeforeResumeCheckpoint(4, checkpoint)).toBe(false);
        expect(isChunkBeforeResumeCheckpoint(5, checkpoint)).toBe(false);
    });

    test('handles empty documents and invalid chunk indexes', () => {
        expect(normalizeResumeCheckpoint(3, 0)).toBe(0);
        expect(isChunkBeforeResumeCheckpoint(-1, 3)).toBe(false);
    });
});
