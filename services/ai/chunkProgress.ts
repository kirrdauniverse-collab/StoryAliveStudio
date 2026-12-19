/**
 * Progress/checkpoint helpers for chunked AI editor jobs.
 * A resume checkpoint is an immutable count of chunks completed before this run.
 */
export const normalizeResumeCheckpoint = (value: unknown, totalChunks: number): number => {
    const total = Number.isFinite(totalChunks) ? Math.max(0, Math.floor(totalChunks)) : 0;
    const parsed = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(parsed)) return 0;
    return Math.min(total, Math.max(0, Math.floor(parsed)));
};

/** True only for chunk indexes already completed before the current resume run. */
export const isChunkBeforeResumeCheckpoint = (chunkIndex: number, checkpoint: number): boolean =>
    Number.isFinite(chunkIndex) && Math.floor(chunkIndex) >= 0
    && Math.floor(chunkIndex) < Math.max(0, Math.floor(checkpoint));


/**
 * Advance only the contiguous completed prefix. Out-of-order completions are
 * held in the set until every preceding chunk has also completed.
 */
export const advanceContiguousCompletedPrefix = (
    completedPrefix: number,
    completedIndexes: Set<number>,
    completedIndex: number
): number => {
    let next = Number.isFinite(completedPrefix) ? Math.max(0, Math.floor(completedPrefix)) : 0;
    if (!Number.isFinite(completedIndex)) return next;
    const index = Math.floor(completedIndex);
    if (index < next) return next;
    completedIndexes.add(index);
    while (completedIndexes.delete(next)) next++;
    return next;
};


/**
 * Records a terminal attempt separately from a successful chunk completion.
 * Failed attempts count toward visible progress, but never advance the resume
 * checkpoint. This prevents a resumed job from silently skipping failed text.
 */
export const recordChunkOutcome = (
    processedIndexes: Set<number>,
    successfulIndexes: Set<number>,
    resumeCheckpoint: number,
    chunkIndex: number,
    succeeded: boolean
): { processedCount: number; resumeCheckpoint: number } => {
    if (!Number.isFinite(chunkIndex) || Math.floor(chunkIndex) < 0) {
        return { processedCount: processedIndexes.size, resumeCheckpoint };
    }
    const index = Math.floor(chunkIndex);
    processedIndexes.add(index);
    if (!succeeded) {
        return { processedCount: processedIndexes.size, resumeCheckpoint };
    }
    return {
        processedCount: processedIndexes.size,
        resumeCheckpoint: advanceContiguousCompletedPrefix(resumeCheckpoint, successfulIndexes, index)
    };
};


/**
 * Legacy 0.197 checkpoints did not distinguish successful chunks from failed
 * attempts. Missing/older versions are therefore not safe resume positions.
 */
export const getTrustedResumeCheckpoint = (
    value: unknown,
    version: unknown,
    totalChunks: number
): number => Number(version) >= 2
    ? normalizeResumeCheckpoint(value, totalChunks)
    : 0;
