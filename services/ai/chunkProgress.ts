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
