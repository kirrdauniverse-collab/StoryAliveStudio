import type { AIFixSuggestion } from '../../types';

/**
 * Merge formatting chunks into a full-document replacement only when every
 * required chunk succeeded. Partial runs retain their independently scoped
 * chunk suggestions so accepting them cannot erase content from failed chunks.
 */
export const aggregateFormatSuggestions = (
    suggestions: AIFixSuggestion[],
    originalContent: string,
    failedChunks: number,
    totalChunks: number
): AIFixSuggestion[] => {
    if (suggestions.length === 0) return [];
    if (failedChunks > 0) {
        return suggestions.map(suggestion => ({
            ...suggestion,
            explanation: `Részleges formázási eredmény: ${failedChunks} / ${totalChunks} csomag nem sikerült. Ez a javaslat csak a saját forrásrészletére vonatkozik. ${suggestion.explanation}`,
            validationWarning: `Nem teljes dokumentum: ${failedChunks} / ${totalChunks} csomag sikertelen. A javaslat csak külön, részletenként fogadható el.`
        }));
    }

    return [{
        id: 'merged-format-' + Date.now(),
        originalSnippet: originalContent,
        suggestedSnippet: suggestions.map(suggestion => suggestion.suggestedSnippet).join(''),
        explanation: 'A teljes dokumentum tipográfiai és strukturális formázása.',
        type: 'Formázás'
    }];
};
