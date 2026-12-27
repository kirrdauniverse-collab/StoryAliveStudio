export interface QualityPassSuggestion {
    originalSnippet?: string;
    suggestedSnippet?: string;
    [key: string]: unknown;
}

export interface QualityPassMergeResult<T extends QualityPassSuggestion> {
    suggestions: T[];
    addedCount: number;
    skippedCount: number;
}

/**
 * Add only independently located, non-overlapping suggestions from a later
 * review pass. Existing accepted edits are never replaced or weakened.
 * Ambiguous source quotes fail closed.
 */
export const mergeNonOverlappingQualitySuggestions = <T extends QualityPassSuggestion>(
    source: string,
    existing: T[],
    additions: T[]
): QualityPassMergeResult<T> => {
    const ranges: Array<{ start: number; end: number }> = [];
    const locate = (quote: string | undefined) => {
        if (!quote?.trim()) return null;
        const start = source.indexOf(quote);
        if (start < 0 || source.indexOf(quote, start + 1) >= 0) return null;
        return { start, end: start + quote.length };
    };

    for (const item of existing) {
        const range = locate(item.originalSnippet);
        if (!range) return { suggestions: existing, addedCount: 0, skippedCount: additions.length };
        ranges.push(range);
    }

    const merged = [...existing];
    let addedCount = 0;
    let skippedCount = 0;
    for (const item of additions) {
        const range = locate(item.originalSnippet);
        if (!range || ranges.some(current => range.start < current.end && current.start < range.end)) {
            skippedCount++;
            continue;
        }
        ranges.push(range);
        merged.push(item);
        addedCount++;
    }
    return { suggestions: merged, addedCount, skippedCount };
};
