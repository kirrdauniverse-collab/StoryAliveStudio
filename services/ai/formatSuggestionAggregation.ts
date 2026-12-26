import type { AIFixSuggestion } from '../../types';

export interface FormatChunkMergeResult {
    suggestedSnippet: string;
    reason?: string;
}

/**
 * Merge one chunk's model suggestions without duplicating or dropping source.
 * Every originalSnippet must be an exact, unique, non-overlapping source range.
 * Text between suggested ranges is copied from the original chunk unchanged.
 */
export const mergeFormatChunkItems = (
    sourceChunk: string,
    items: Array<{ originalSnippet?: unknown; suggestedSnippet?: unknown }>
): FormatChunkMergeResult | null => {
    if (!Array.isArray(items) || items.length === 0) return null;
    const source = String(sourceChunk ?? '');
    const ranges: Array<{ start: number; end: number; replacement: string }> = [];

    for (const item of items) {
        const original = typeof item?.originalSnippet === 'string' ? item.originalSnippet : '';
        const replacement = typeof item?.suggestedSnippet === 'string' ? item.suggestedSnippet : '';
        if (!original || !replacement) return null;

        const start = source.indexOf(original);
        if (start < 0 || source.indexOf(original, start + 1) >= 0) return null;
        ranges.push({ start, end: start + original.length, replacement });
    }

    ranges.sort((a, b) => a.start - b.start);
    let cursor = 0;
    let output = '';
    for (const range of ranges) {
        if (range.start < cursor) return null;
        output += source.slice(cursor, range.start) + range.replacement;
        cursor = range.end;
    }
    output += source.slice(cursor);
    return { suggestedSnippet: output };
};

/**
 * FORMAT prompts request one complete-chunk replacement. For this one-item
 * shape, the echoed source quote may be truncated or normalized by a provider.
 * Bind the candidate to the captured source chunk; the downstream integrity
 * validator still checks every manuscript word, punctuation mark and token.
 * Multi-item responses still require exact, unique and non-overlapping quotes.
 */
export const resolveFormatChunkResult = (
    sourceChunk: string,
    items: Array<{ originalSnippet?: unknown; suggestedSnippet?: unknown }>
): FormatChunkMergeResult | null => {
    if (!Array.isArray(items) || items.length === 0) return null;
    if (items.length === 1) {
        const suggestedSnippet = items[0]?.suggestedSnippet;
        if (typeof suggestedSnippet !== 'string' || !suggestedSnippet.trim()) return null;
        return { suggestedSnippet };
    }
    return mergeFormatChunkItems(sourceChunk, items);
};

/**
 * Build exactly one whole-document replacement. Missing suggestions mean that
 * the model explicitly made no change to that chunk, so its original content
 * is retained. Any failed chunk blocks the whole-document result.
 */
export const aggregateFormatSuggestions = (
    suggestions: AIFixSuggestion[],
    originalContent: string,
    failedChunks: number,
    totalChunks: number,
    originalChunks: string[] = []
): AIFixSuggestion[] => {
    if (failedChunks > 0 || totalChunks <= 0 || originalChunks.length !== totalChunks) return [];

    const byChunk = new Map<number, AIFixSuggestion[]>();
    for (const suggestion of suggestions) {
        const index = Number(suggestion.chunkIndex);
        if (!Number.isInteger(index) || index < 0 || index >= totalChunks) return [];
        const group = byChunk.get(index) || [];
        group.push(suggestion);
        byChunk.set(index, group);
    }

    const output: string[] = [];
    for (let index = 0; index < totalChunks; index++) {
        const group = byChunk.get(index) || [];
        if (group.length > 1) return [];
        output.push(group.length === 1 ? group[0].suggestedSnippet : originalChunks[index]);
    }

    const suggestedSnippet = output.join('');
    if (!suggestedSnippet || suggestedSnippet === originalContent) return [];
    const diagnosticChunks = suggestions
        .flatMap(suggestion => suggestion.diagnosticExport?.chunks || [])
        .sort((a, b) => a.chunkIndex - b.chunkIndex);

    return [{
        id: 'merged-format-' + Date.now(),
        originalSnippet: originalContent,
        suggestedSnippet,
        explanation: 'A teljes dokumentum tipográfiai és strukturális formázása.',
        type: 'Formázás',
        diagnosticExport: diagnosticChunks.length
            ? { version: 1, temporary: true, chunks: diagnosticChunks }
            : undefined
    }];
};
