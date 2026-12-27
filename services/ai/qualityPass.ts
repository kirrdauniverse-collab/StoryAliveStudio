export interface QualityPassSuggestion {
    originalSnippet?: string;
    suggestedSnippet?: string;
    type?: string;
    [key: string]: unknown;
}

export interface QualityPassMergeResult<T extends QualityPassSuggestion> {
    suggestions: T[];
    addedCount: number;
    skippedCount: number;
}

const tokenize = (value: string): string[] =>
    value.match(/[\p{L}\p{N}_]+|[^\s]/gu) || [];

const editDistance = (left: string, right: string): number => {
    const row = Array.from({ length: right.length + 1 }, (_, index) => index);
    for (let i = 1; i <= left.length; i++) {
        let diagonal = row[0];
        row[0] = i;
        for (let j = 1; j <= right.length; j++) {
            const above = row[j];
            row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (left[i - 1] === right[j - 1] ? 0 : 1));
            diagonal = above;
        }
    }
    return row[right.length];
};

/**
 * Later language-review passes may add only objectively verifiable, minimal
 * corrections. Subjective style edits and sentence-level paraphrases fail closed.
 */
export const filterObjectiveQualitySuggestions = <T extends QualityPassSuggestion>(
    source: string,
    additions: T[]
): { accepted: T[]; rejectedCount: number } => {
    const accepted: T[] = [];
    let rejectedCount = 0;
    const allowedTypes = new Set(['fix', 'correction', 'proofread', 'spelling', 'grammar', 'punctuation', 'typo', 'error', 'style']);

    for (const item of additions) {
        const original = item.originalSnippet;
        const suggested = item.suggestedSnippet;
        const type = String(item.type || '').trim().toLowerCase();
        if (!original || !suggested || !allowedTypes.has(type)) {
            rejectedCount++;
            continue;
        }
        const start = source.indexOf(original);
        if (start < 0 || source.indexOf(original, start + 1) >= 0) {
            rejectedCount++;
            continue;
        }

        // The only allowed word deletion is removal of one immediately repeated token.
        const before = tokenize(original);
        const after = tokenize(suggested);
        const duplicateWordOnly = before.some((token, index) => {
            if (index >= before.length - 1 || !/^[\p{L}\p{N}_]+$/u.test(token) || token.toLocaleLowerCase() !== before[index + 1].toLocaleLowerCase()) return false;
            const reduced = before.filter((_, tokenIndex) => tokenIndex !== index);
            return reduced.length === after.length && reduced.every((value, tokenIndex) => value === after[tokenIndex]);
        });
        let oneTokenCorrection = false;
        if (before.length === after.length) {
            const changed = before.map((token, index) => token === after[index] ? -1 : index).filter(index => index >= 0);
            if (changed.length === 1) {
                const index = changed[0];
                const oldToken = before[index];
                const newToken = after[index];
                const bothWords = /^[\p{L}\p{N}_]+$/u.test(oldToken) && /^[\p{L}\p{N}_]+$/u.test(newToken);
                const bothPunctuation = !/[\p{L}\p{N}_]/u.test(oldToken) && !/[\p{L}\p{N}_]/u.test(newToken);
                oneTokenCorrection = bothWords
                    ? editDistance(oldToken.toLocaleLowerCase(), newToken.toLocaleLowerCase()) <= 3
                    : bothPunctuation;
            }
        }

        if (duplicateWordOnly || (type !== 'style' && oneTokenCorrection)) accepted.push(item);
        else rejectedCount++;
    }

    return { accepted, rejectedCount };
};

/**
 * A compact, deterministic score for formatting structure. Text integrity is
 * checked separately by resolveFormatChunkResult and the tiered validator.
 */
export const scoreFormattingQuality = (html: string): number => {
    const value = String(html || '');
    const count = (pattern: RegExp) => (value.match(pattern) || []).length;
    const headings = count(/<h[1-4]\b/gi);
    const paragraphs = count(/<p\b/gi);
    const quotes = count(/<blockquote\b/gi);
    const emptyParagraphs = count(/<p\b[^>]*>\s*(?:&nbsp;|\s|<br\s*\/?\s*>)*\s*<\/p>/gi);
    const breakCount = count(/<br\s*\/?\s*>/gi);
    const redundantBreakRuns = count(/(?:<br\s*\/?\s*>\s*){2,}/gi);
    return Math.min(headings, 8) * 4 + Math.min(paragraphs, 80) + Math.min(quotes, 8) * 2
        - emptyParagraphs * 3 - breakCount - redundantBreakRuns * 2;
};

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
