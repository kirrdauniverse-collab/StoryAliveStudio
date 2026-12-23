/**
 * Optional Hungarian Hunspell spelling hints for editor AI tasks.
 * The dictionary is bundled with the application; manuscript text is never
 * sent to a third-party spelling service. Results are advisory only.
 */
import { Espells } from '@dcoffey/espells';

export interface HunspellChecker {
    correct(word: string): boolean;
    suggest(word: string): string[];
}

export interface HunspellGuidance {
    language: string;
    hints: string[];
}

let checkerPromise: Promise<HunspellChecker> | null = null;

const loadHungarianChecker = async (): Promise<HunspellChecker> => {
    if (!checkerPromise) {
        checkerPromise = Promise.all([
            import('../../node_modules/dictionary-hu/index.aff?raw'),
            import('../../node_modules/dictionary-hu/index.dic?raw')
        ]).then(([affModule, dicModule]) => {
            const aff = (affModule as any).default;
            const dic = (dicModule as any).default;
            if (typeof aff !== 'string' || typeof dic !== 'string') {
                throw new Error('A magyar Hunspell-szótár nem tölthető be.');
            }
            // nspell expands Hungarian affix combinations eagerly and can exhaust
            // several GB of memory. Espells parses the same Hunspell files without
            // that expansion, keeping the dictionary practical on modest machines.
            const spell = new Espells({ aff, dic });
            return {
                correct: (word: string) => spell.lookup(word).correct,
                suggest: (word: string) => spell.suggest(word)
            } satisfies HunspellChecker;
        }).catch((error) => {
            checkerPromise = null;
            throw error;
        });
    }
    return checkerPromise;
};

const cleanText = (value: string): string => String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\[IMAGE:[^\]]*\]/gi, ' ');

const isSentenceInitial = (text: string, index: number): boolean => {
    const prefix = text.slice(0, index);
    return !prefix.trim() || /[.!?…][\s"'„”»)]*$/.test(prefix);
};

/** Pure helper exported for tests; it never changes the source text. */
export const buildHunspellHints = (sourceText: string, checker: HunspellChecker, limit = 15): string[] => {
    const text = cleanText(sourceText);
    const matches = new Map<string, { word: string; suggestions: string[]; context: string }>();
    const tokenPattern = /[\p{L}]+(?:['’][\p{L}]+)*/gu;
    for (const match of text.matchAll(tokenPattern)) {
        const word = match[0];
        const index = match.index ?? 0;
        if (word.length < 2 || /\d/.test(word)) continue;
        const isCapitalized = /^[A-ZÁÉÍÓÖŐÚÜŰ]/.test(word);
        if (isCapitalized && !isSentenceInitial(text, index)) continue;
        const lookup = word.toLocaleLowerCase('hu-HU');
        if (checker.correct(lookup)) continue;
        if (matches.has(lookup)) continue;
        const suggestions = (checker.suggest(lookup) || []).slice(0, 3);
        const context = text.slice(Math.max(0, index - 65), Math.min(text.length, index + word.length + 65)).replace(/\s+/g, ' ').trim();
        matches.set(lookup, { word, suggestions, context });
        if (matches.size >= limit) break;
    }
    return Array.from(matches.values()).map(({ word, suggestions, context }) =>
        `- Gyanús szó: "${word}"${suggestions.length ? ` | Szótári javaslatok: ${suggestions.join(' / ')}` : ' | Nincs közeli szótári javaslat'} | Környezet: "${context}"`
    );
};

export const getHunspellGuidance = async (
    sourceText: string,
    contentLanguage: string,
    enabled: boolean
): Promise<HunspellGuidance> => {
    if (!enabled) return { language: '', hints: [] };
    const normalized = String(contentLanguage || '').trim().toLowerCase().replace(/_/g, '-');
    if (!['hu', 'hu-hu', 'hungarian', 'magyar', 'magyar nyelv'].includes(normalized)) {
        return { language: contentLanguage || '', hints: [] };
    }
    const text = cleanText(sourceText);
    if (!text.trim()) return { language: 'hu-HU', hints: [] };
    const checker = await loadHungarianChecker();
    return { language: 'hu-HU', hints: buildHunspellHints(text, checker) };
};
