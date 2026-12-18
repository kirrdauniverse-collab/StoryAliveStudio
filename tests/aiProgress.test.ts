import { describe, expect, test } from 'bun:test';
import { advanceContiguousCompletedPrefix, getTrustedResumeCheckpoint, isChunkBeforeResumeCheckpoint, normalizeResumeCheckpoint, recordChunkOutcome } from '../services/ai/chunkProgress';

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

    test('failed chunk is visible as processed but does not advance the resume checkpoint', () => {
        const processed = new Set<number>();
        const successful = new Set<number>();
        const failed = recordChunkOutcome(processed, successful, 0, 0, false);
        expect(failed.processedCount).toBe(1);
        expect(failed.resumeCheckpoint).toBe(0);
        expect(isChunkBeforeResumeCheckpoint(0, failed.resumeCheckpoint)).toBe(false);
    });

    test('a later successful chunk cannot make the resume checkpoint skip an earlier failure', () => {
        const processed = new Set<number>();
        const successful = new Set<number>();
        const failedFirst = recordChunkOutcome(processed, successful, 0, 0, false);
        const succeededSecond = recordChunkOutcome(processed, successful, failedFirst.resumeCheckpoint, 1, true);
        expect(succeededSecond.processedCount).toBe(2);
        expect(succeededSecond.resumeCheckpoint).toBe(0);
        expect(isChunkBeforeResumeCheckpoint(0, succeededSecond.resumeCheckpoint)).toBe(false);
        expect(isChunkBeforeResumeCheckpoint(1, succeededSecond.resumeCheckpoint)).toBe(false);
    });

    test('retrying the failed first chunk advances across already successful later chunks', () => {
        const processed = new Set<number>();
        const successful = new Set<number>();
        const failedFirst = recordChunkOutcome(processed, successful, 0, 0, false);
        const succeededSecond = recordChunkOutcome(processed, successful, failedFirst.resumeCheckpoint, 1, true);
        const retriedFirst = recordChunkOutcome(processed, successful, succeededSecond.resumeCheckpoint, 0, true);
        expect(retriedFirst.processedCount).toBe(2);
        expect(retriedFirst.resumeCheckpoint).toBe(2);
        expect(processed.size).toBe(2);
    });

    test('trusts only version-2 successful resume checkpoints', () => {
        expect(getTrustedResumeCheckpoint(4, 2, 10)).toBe(4);
        expect(getTrustedResumeCheckpoint(4, 1, 10)).toBe(0);
        expect(getTrustedResumeCheckpoint(4, undefined, 10)).toBe(0);
        expect(getTrustedResumeCheckpoint(14, 2, 10)).toBe(10);
    });

});
