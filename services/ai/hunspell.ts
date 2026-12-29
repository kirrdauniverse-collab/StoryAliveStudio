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
    const preservationHints: string[] = [];
    const protectedHyphenatedRanges: Array<{ start: number; end: number }> = [];
    // A dictionary-valid joined form may be a line-break hyphenation or a
    // deliberate compound. Do not feed its fragments to the model as two typos.
    for (const match of text.matchAll(/([\p{L}]+)-\s*([\p{L}]+)/gu)) {
        const joined = (match[1] + match[2]).toLocaleLowerCase('hu-HU');
        if (!checker.correct(joined)) continue;
        const start = match.index ?? 0;
        const end = start + match[0].length;
        protectedHyphenatedRanges.push({ start, end });
        const context = text.slice(Math.max(0, start - 65), Math.min(text.length, end + 65)).replace(/\s+/g, ' ').trim();
        preservationHints.push(`- Lehetséges szóelválasztás/kötőjelezés: "${match[0]}" | A szótár elfogadja az egybeírt "${match[1] + match[2]}" alakot. Ne cseréld másik szóra; csak akkor vond össze, ha a kötőjel valóban sorvégi elválasztás. | Környezet: "${context}"`);
    }
    // A few frequent accent ambiguities are dictionary-valid in another
    // meaning. Add a contextual hint only when nearby grammar strongly favors
    // the common Hungarian adverb; never treat the word alone as an error.
    for (const match of text.matchAll(/\bkoran\b(?=\s+(?:felkelt|indult|elindult|érkezett|elment|jött|ébredt|kelt|kezdődött|lefeküdt))/gu)) {
        const index = match.index ?? 0;
        const context = text.slice(Math.max(0, index - 65), Math.min(text.length, index + match[0].length + 85)).replace(/\s+/g, ' ').trim();
        preservationHints.push(`- Kontextusfüggő ékezetellenőrzés: "${match[0]}" | Az igei környezetben valószínűleg a "korán" határozószó szerepel. Ellenőrizd a jelentést; ne módosítsd, ha tulajdonnév vagy más szándékos alak. | Környezet: "${context}"`);
    }
    const tokenPattern = /[\p{L}]+(?:['’][\p{L}]+)*/gu;
    for (const match of text.matchAll(tokenPattern)) {
        const word = match[0];
        const index = match.index ?? 0;
        if (word.length < 2 || /\d/.test(word)) continue;
        if (protectedHyphenatedRanges.some(range => index >= range.start && index < range.end)) continue;
        const isCapitalized = /^[A-ZÁÉÍÓÖŐÚÜŰ]/.test(word);
        if (isCapitalized && !isSentenceInitial(text, index)) continue;
        const lookup = word.toLocaleLowerCase('hu-HU');
        if (checker.correct(lookup)) continue;
        if (matches.has(lookup)) continue;
        const suggestions = (checker.suggest(lookup) || []).slice(0, 3);
        // Sentence-initial proper names are common. Only report a capitalized
        // first word when Hunspell offers a plausible non-hyphenated correction.
        if (isCapitalized && suggestions.length > 0 && suggestions.every(item => item.includes('-'))) continue;
        const context = text.slice(Math.max(0, index - 65), Math.min(text.length, index + word.length + 65)).replace(/\s+/g, ' ').trim();
        matches.set(lookup, { word, suggestions, context });
        if (matches.size >= limit) break;
    }
    const spellingHints = Array.from(matches.values()).map(({ word, suggestions, context }) =>
        `- Gyanús szó: "${word}"${suggestions.length ? ` | Szótári javaslatok: ${suggestions.join(' / ')}` : ' | Nincs közeli szótári javaslat'} | Környezet: "${context}"`
    );
    return [...preservationHints, ...spellingHints].slice(0, limit);
};

export const isConfidentHungarianSpellingCorrection = async (
    original: string,
    suggested: string
): Promise<boolean> => {
    try {
        const checker = await loadHungarianChecker();
        const sourceText = cleanText(original).trim();
        const targetText = cleanText(suggested).trim();
        const sourceWords = sourceText.match(/[\p{L}]+(?:-[\p{L}]+)?/gu) || [];
        const targetWords = targetText.match(/[\p{L}]+(?:-[\p{L}]+)?/gu) || [];
        if (sourceWords.length !== 1 || targetWords.length !== 1) return false;
        const source = sourceWords[0];
        const target = targetWords[0];
        // Never bypass review for capitalized names or invented proper nouns.
        if (/^[A-ZÁÉÍÓÖŐÚÜŰ]/u.test(source) || /^[A-ZÁÉÍÓÖŐÚÜŰ]/u.test(target)) return false;
        const sourceLower = source.toLocaleLowerCase('hu-HU');
        const targetLower = target.toLocaleLowerCase('hu-HU');
        if (sourceLower === targetLower) return false;
        if (checker.correct(sourceLower) || !checker.correct(targetLower)) return false;
        const suggestions = checker.suggest(sourceLower).map(word => word.toLocaleLowerCase('hu-HU'));
        return suggestions.includes(targetLower);
    } catch {
        // Dictionary load failure must never weaken independent review.
        return false;
    }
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
