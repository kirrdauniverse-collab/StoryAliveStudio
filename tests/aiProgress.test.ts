import { describe, expect, test } from 'bun:test';
import { advanceContiguousCompletedPrefix, isChunkBeforeResumeCheckpoint, normalizeResumeCheckpoint } from '../services/ai/chunkProgress';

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
    test('out-of-order completion does not advance the completed prefix across a gap', () => {
        const pending = new Set<number>();
        let completed = 0;
        completed = advanceContiguousCompletedPrefix(completed, pending, 1);
        expect(completed).toBe(0);
        expect(pending.has(1)).toBe(true);
        completed = advanceContiguousCompletedPrefix(completed, pending, 0);
        expect(completed).toBe(2);
        expect(pending.size).toBe(0);
    });

    test('resume checkpoint advances only after the next missing chunk completes', () => {
        const pending = new Set<number>();
        let completed = 3;
        completed = advanceContiguousCompletedPrefix(completed, pending, 4);
        expect(completed).toBe(3);
        completed = advanceContiguousCompletedPrefix(completed, pending, 3);
        expect(completed).toBe(5);
        expect(pending.size).toBe(0);
    });

    test('duplicate and invalid completions do not corrupt progress', () => {
        const pending = new Set<number>();
        let completed = 2;
        completed = advanceContiguousCompletedPrefix(completed, pending, Number.NaN);
        expect(completed).toBe(2);
        completed = advanceContiguousCompletedPrefix(completed, pending, 2);
        expect(completed).toBe(3);
        completed = advanceContiguousCompletedPrefix(completed, pending, 2);
        expect(completed).toBe(3);
    });

});
