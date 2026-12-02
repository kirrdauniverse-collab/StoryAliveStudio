// ============================================================
// aiOutline.ts — Task C1 (2026-11-06): VÁZLAT-KONTEXTUS NAGY MUNKÁKHOZ
// ------------------------------------------------------------
// CÉL: az olyan nagy munkáknál, mint a TELJES ELEMZÉS, a FORMÁZÁS vagy
// a TELJES KÖNYV ÍRÁSA, a tartalom több kisebb csomagra törik. A kismodellek
// (pl. Llama 3 8b) így veszítenek a kontextusból: minden csomagot "vakon"
// látnak. Ez a modul:
//   1. Elkészíti a TÖRTÉNET VÁZLATÁT (a történethez igazodva) — EGY hívással,
//      gyorsítótárazza (tartalom-hash alapján), így nem fut újra minden csomagnál.
//   2. Minden kisebb csomag elé egy TÖMÖR kontextus-bevezetőt ad:
//      a vázlat + az EDDIGI EREDMÉNYEK rövid kivonata — így a kismodell
//      minden csomagnál "tudja, hol jár" a nagy munkában.
//
// A vázlat KOMPAKT (max ~1200 karakter) — a kismodellek kis
// kontextusablakát kímélve. A felhasználó a Modell választóban
// (Modell Kezelő → modell beállítások → "Vázlat-kontextus") kapcsolja.
// ============================================================

import { logger } from '../loggerService';
import { getAIResponse, getProviderSettings } from './aiBase';
import { buildPromptLanguagePolicy, getLanguageName } from './promptLanguagePolicy';

export interface StoryOutline {
    /** Egy-két mondat: miről szól a mű. */
    logline: string;
    /** Téma, hangnem, műfaj. */
    theme: string;
    /** Stílusjegyek (idő-, térkezelés, narratíva). */
    style: string;
    /** Fő karakterek (név + 1 mondat). */
    characters: string[];
    /** Fő cselekményszálak / események időrendben. */
    plotPoints: string[];
    /** Fejezet-/részszintű rövid összefoglalók (ha vannak fejezetcímek). */
    chapterSummaries: string[];
    /** Készítés ideje. */
    createdAt: number;
    /** Melyik modell készítette. */
    sourceModel: string;
    /** A tartalom-hash, amihez a vázlat készült (érvényesség-ellenőrzés). */
    contentHash: string;
}

const OUTLINE_STORAGE_PREFIX = 'sa_story_outline_';

/** Egyszerű, gyors tartalom-hash (djb2) a gyorsítótár-érvényességhez. */
export const hashContent = (text: string): string => {
    let h = 5381;
    // A teljes tartalomra számoljuk, de hosszú szövegnél is gyors.
    for (let i = 0; i < text.length; i++) {
        h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    }
    return (h >>> 0).toString(36) + '_' + text.length.toString(36);
};

/** Betölti a gyorsítótárazott vázlatot; ha a tartalom megváltozott, null. */
export const getCachedOutline = (projectId: string, content: string): StoryOutline | null => {
    try {
        const raw = localStorage.getItem(OUTLINE_STORAGE_PREFIX + projectId);
        if (!raw) return null;
        const outline = JSON.parse(raw) as StoryOutline;
        if (!outline || outline.contentHash !== hashContent(content)) return null;
        return outline;
    } catch {
        return null;
    }
};

/** Vázlat mentése / törlése. */
export const setCachedOutline = (projectId: string, outline: StoryOutline | null): void => {
    try {
        if (outline) localStorage.setItem(OUTLINE_STORAGE_PREFIX + projectId, JSON.stringify(outline));
        else localStorage.removeItem(OUTLINE_STORAGE_PREFIX + projectId);
    } catch { /* kvóta vagy private mode — nem kritikus */ }
};

/** A fejezetcímek (h1/h2) kinyerése a HTML tartalomból. */
const extractHeadings = (html: string): string[] => {
    const headings: string[] = [];
    try {
        const re = /<(h1|h2)[^>]*>([\s\S]*?)<\/\1>/gi;
        let m: RegExpExecArray | null;
        while ((m = re.exec(html)) !== null) {
            const t = (m[2] || '').replace(/<[^>]*>/g, '').trim();
            if (t) headings.push(t);
            if (headings.length >= 30) break;
        }
    } catch { /* ignore */ }
    return headings;
};

const stripHtmlToText = (html: string): string =>
    html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Elkészíti (vagy a gyorsítótárból betölti) a történet vázlatát.
 * A vázlat az AKTUÁLIS modelllel készül (ugyanaz, ami a nagy munkát végzi),
 * így a kismodellek is "saját nyelvükön" kapják a kontextust.
 */
export const ensureStoryOutline = async (
    projectId: string,
    contentHtml: string,
    modelId: string | undefined,
    signal?: AbortSignal,
    forceRefresh: boolean = false
): Promise<StoryOutline | null> => {
    const hash = hashContent(contentHtml);
    if (!forceRefresh) {
        const cached = getCachedOutline(projectId, contentHtml);
        if (cached) {
            logger.info(`[AIOutline] Vázlat a gyorsítótárból (${projectId}, ${hash})`, "AIOutline");
            return cached;
        }
    }

    const text = stripHtmlToText(contentHtml);
    if (!text || text.length < 200) {
        logger.info(`[AIOutline] A tartalom túl rövid a vázlathoz (${text.length} karakter) — kihagyva`, "AIOutline");
        return null;
    }

    const headings = extractHeadings(contentHtml);
    // Az elemzett ablak: eleje (4000) + vége (3000) — így a kezdet ÉS a jelenlegi irány is látszik.
    const excerpt = text.length > 7000
        ? text.substring(0, 4000) + '\n[... A MŰ KÖZEPE KIHAGYVA ...]\n' + text.substring(text.length - 3000)
        : text;

    const settings = getProviderSettings();
    const uiLang = settings.uiLanguage || 'hu';
    const contentLang = settings.contentLanguage || 'hu';
    const uiLanguageName = getLanguageName(uiLang);
    const contentLanguageName = getLanguageName(contentLang);
    const languagePolicy = buildPromptLanguagePolicy(uiLang, contentLang);
    const prompt = `
${languagePolicy}
TASK: Create a concise outline of the supplied work so that an editing AI can preserve global continuity while processing individual sections.

Return ONLY one valid JSON object (no markdown or prose) with exactly this structure:
{
  "logline": "1-2 sentences describing the work",
  "theme": "theme, tone and genre in one sentence",
  "style": "narrative style, point of view, time handling and language characteristics in one sentence",
  "characters": ["name and one-sentence role; maximum 6 characters"],
  "plotPoints": ["event in chronological order; maximum 8 points"],
  "chapterSummaries": ["one-sentence chapter summary; maximum 10 entries, when chapters exist"]
}
If a field is not supported by the source, return an empty array or empty string. Never invent information.
Keep all story-derived values and summaries in the detected source language of the supplied work. Use selected CONTENT_LANGUAGE (${contentLanguageName}) only when no reliable source language can be detected. Do not translate names, quotations or story facts.

${headings.length > 0 ? 'CHAPTER HEADINGS:\n' + headings.map(h => '- ' + h).join('\n') + '\n\n' : ''}BEGINNING AND END OF THE WORK (excerpt):
"""
${excerpt}
"""
`;

    const reply = await getAIResponse(prompt, {
        modelId: modelId || undefined,
        systemPrompt: `${languagePolicy}\nYou are a professional literary analyst. Return only the requested valid JSON object. Keep all source-derived values in the detected source language of the supplied work. Any explanations outside the structured content must use UI_LANGUAGE (${uiLanguageName}).`,
        signal,
        temperature: 0.2,
        maxTokens: settings.maxTokens ?? 2048
    });

    // JSON kinyerés: az első { ... } blokk.
    let parsed: any = null;
    try {
        const start = reply.indexOf('{');
        const end = reply.lastIndexOf('}');
        if (start !== -1 && end > start) {
            parsed = JSON.parse(reply.substring(start, end + 1));
        }
    } catch { /* az alábbi fallback kezeli */ }

    if (!parsed || typeof parsed !== 'object') {
        logger.warn(`[AIOutline] A vázlat-válasz nem értelmezhető JSON (${(reply || '').substring(0, 80)}...) — a munka vázlat NÉLKÜL fut`, "AIOutline");
        return null;
    }

    const arr = (v: any): string[] =>
        Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim()).slice(0, 10) : [];

    const outline: StoryOutline = {
        logline: typeof parsed.logline === 'string' ? parsed.logline.substring(0, 300) : '',
        theme: typeof parsed.theme === 'string' ? parsed.theme.substring(0, 200) : '',
        style: typeof parsed.style === 'string' ? parsed.style.substring(0, 200) : '',
        characters: arr(parsed.characters),
        plotPoints: arr(parsed.plotPoints),
        chapterSummaries: arr(parsed.chapterSummaries),
        createdAt: Date.now(),
        sourceModel: modelId || 'auto',
        contentHash: hash
    };

    setCachedOutline(projectId, outline);
    logger.info(`[AIOutline] Vázlat kész és gyorsítótárazva (${outline.plotPoints.length} cselekménypont, ${outline.characters.length} karakter)`, "AIOutline");
    return outline;
};

/**
 * Tömör kontextus-bevezető egy adott csomaghoz: a vázlat + az eddigi
 * eredmények kivonata. Max ~1400 karakter — a kismodellek ablakát kímélve.
 */
export const buildContextPreamble = (
    outline: StoryOutline | null,
    chunkIndex: number,
    totalChunks: number,
    previousDigests: string[]
): string => {
    if (!outline) return '';
    const parts: string[] = [];
    parts.push('=== STORY OUTLINE (global continuity reference; DO NOT EDIT) ===');
    if (outline.logline) parts.push(`WORK SUMMARY: ${outline.logline}`);
    if (outline.theme) parts.push(`THEME AND TONE: ${outline.theme}`);
    if (outline.style) parts.push(`STYLE: ${outline.style}`);
    if (outline.characters.length > 0) parts.push(`CHARACTERS: ${outline.characters.join(' | ')}`);
    if (outline.plotPoints.length > 0) parts.push(`PLOT POINTS: ${outline.plotPoints.join(' | ')}`);
    if (previousDigests.length > 0) {
        parts.push(`PREVIOUS RESULTS (${previousDigests.length} earlier chunks; most recent summaries): ${previousDigests.slice(-3).join(' | ')}`);
    }
    parts.push(`CURRENT SECTION: ${chunkIndex + 1} of ${totalChunks}. Process the following source section using this outline for context.`);
    parts.push('=== END STORY OUTLINE ===');
    return parts.join('\n').substring(0, 1400);
};
