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
    // Sample the beginning, middle and end so a long work's outline does not
    // mistake its opening setup for the complete narrative.
    const excerpt = text.length > 7500
        ? '[BEGINNING]\n' + text.substring(0, 2500) +
          '\n[MIDDLE]\n' + text.substring(Math.max(0, Math.floor(text.length / 2) - 1250), Math.floor(text.length / 2) + 1250) +
          '\n[ENDING]\n' + text.substring(text.length - 2500)
        : text;

    const settings = getProviderSettings();
    const prompt = `Create a CONCISE outline of the following story so that an AI manuscript editor can understand the overall narrative and retain context across separate editing chunks.

Return ONLY a valid JSON object (no Markdown, no prose) with exactly this structure:
{
  "logline": "1-2 sentences describing what the work is about",
  "theme": "theme, tone and genre in one sentence",
  "style": "narrative style, time handling and language characteristics in one sentence",
  "characters": ["Name: one sentence describing the character's role", "... maximum 6 characters"],
  "plotPoints": ["event in chronological order", "... maximum 8 points"],
  "chapterSummaries": ["chapter: one-sentence summary", "... maximum 10 entries, only if chapters exist"]
}
If a field is not supported by the source, use an empty array or empty string. NEVER invent details.

${headings.length > 0 ? 'CHAPTER HEADINGS:\n' + headings.map(h => '- ' + h).join('\n') + '\n\n' : ''}BEGINNING AND END OF THE WORK (excerpted):
"""
${excerpt}
"""`;

    logger.info(`[AIOutline] Vázlat generálása indul (${modelId || 'auto'}, ${text.length} karakter alapján)...`, "AIOutline");
    const reply = await getAIResponse(prompt, {
        modelId: modelId || undefined,
        systemPrompt: 'You are a professional literary analysis assistant. Return only a valid JSON object, concisely and without Markdown or commentary. Preserve source-language names and facts; never invent details.',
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
    parts.push('=== MUNKA-VÁZLAT (kontextus a nagy egészhez — NEM szerkesztendő) ===');
    if (outline.logline) parts.push(`MŰ: ${outline.logline}`);
    if (outline.theme) parts.push(`TÉMA/HANGNEM: ${outline.theme}`);
    if (outline.style) parts.push(`STÍLUS: ${outline.style}`);
    if (outline.characters.length > 0) parts.push(`KARAKTEREK: ${outline.characters.join(' | ')}`);
    if (outline.plotPoints.length > 0) parts.push(`CSELEKMÉNY: ${outline.plotPoints.join(' | ')}`);
    if (previousDigests.length > 0) {
        parts.push(`EDDIGI EREDMÉNYEK RÖVIDEN (a ${previousDigests.length}. eddig feldolgozott csomagból): ${previousDigests.slice(-3).join(' | ')}`);
    }
    parts.push(`EZ A ${chunkIndex + 1}. RÉSZ (összesen ${totalChunks} csomag) — az itt következő SZÖVEGRÉSZETET dolgozd fel a fenti kontextus ismeretében!`);
    parts.push('=== VÁZLAT VÉGE ===');
    return parts.join('\n').substring(0, 1400);
};
