// Projektfüggetlen szöveges elemzés (2026-12-19, ChatGPT #010 utasítás).
//
// Ez az útvonal kizárólag a hívó által megadott szöveget dolgozza fel.
// Nem olvassa a projekt tartalmát, nem hívja az analyzeStoryForBible
// függvényt, nem ír a Story Bible-be, nem ment javítási javaslatot, és
// az eredményt kizárólag a hívónak adja vissza. Így az AI Író Elemzés
// felület külön szövegmezője biztonságosan tesztelhető anélkül, hogy a
// megnyitott kézirat vagy a projekt adatai módosulnának.
import { extractJson } from './aiUtils';
import { callAIWithModel } from './storyAnalyzer';

export interface AnalyzeTextOnlyInput {
    /** Kizárólag ez a szöveg kerül a modellhívásba. */
    text: string;
    /** A felhasználó egyéni utasítása (opcionális). */
    prompt?: string;
    /** Az elemzés típusa, például "Karakter és Helyszín kinyerés". */
    analysisType: string;
    /** A kiválasztott modell azonosítója. */
    modelId: string;
    signal?: AbortSignal;
}

export interface AnalyzeTextOnlyResult {
    /** A modell nyers válasza, változtatás nélkül. */
    rawText: string;
    /** A válaszból kinyert JSON-elemek, ha az elemzés JSON-t kért. */
    json: any[];
}

/** Tesztelhetőség: a modellhívás lecserélhető, valódi hívás nélkül. */
export type TextOnlyModelCaller = (
    modelId: string,
    prompt: string,
    signal?: AbortSignal,
    jsonMode?: boolean
) => Promise<string>;

const JSON_ANALYSIS_TYPES = new Set(['Karakter és Helyszín kinyerés']);

/**
 * A modellnek küldött prompt összeállítása. Csak a megadott szöveg és a
 * megadott utasítás szerepel benne, projektadat soha.
 */
export const buildTextOnlyPrompt = (input: AnalyzeTextOnlyInput): string => {
    const wantsJson = JSON_ANALYSIS_TYPES.has(input.analysisType);
    const parts = [
        `Elemzés típusa: ${input.analysisType}`,
        wantsJson
            ? 'Válaszolj kizárólag érvényes JSON formátumban, magyarázat és kódblokk nélkül.'
            : 'Válaszolj magyarul, a megadott szöveg alapján.',
    ];
    if (input.prompt?.trim()) parts.push(`Egyéni utasítás: ${input.prompt.trim()}`);
    parts.push(`SZÖVEG:\n${input.text}`);
    return parts.join('\n\n');
};

export const stripEmbeddedBinary = (text: string): string => text
    .replace(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g, '[kép]')
    .replace(/<img[^>]*>/gi, '[kép]')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ');

export const analyzeTextOnly = async (
    input: AnalyzeTextOnlyInput,
    callModel: TextOnlyModelCaller = callAIWithModel
): Promise<AnalyzeTextOnlyResult> => {
    const cleanedText = stripEmbeddedBinary(input.text || '');
    if (!cleanedText.trim()) throw new Error('Az elemzéshez megadott szöveg üres.');
    if (cleanedText.length > 90000) throw new Error('A kérés túl nagy a helyi modell kontextusához. Rövidítsd a szöveget, vagy használj részletelemzést!');
    if (!input.modelId) throw new Error('Az elemzéshez nincs kiválasztott modell.');
    const wantsJson = JSON_ANALYSIS_TYPES.has(input.analysisType);
    const rawText = await callModel(
        input.modelId,
        buildTextOnlyPrompt({ ...input, text: cleanedText }),
        input.signal,
        wantsJson
    );
    if (!rawText || !rawText.trim()) {
        throw new Error('A modell üres választ adott, elemzési eredmény nem készült. Próbáld újra, vagy válassz másik modellt!');
    }
    return {
        rawText,
        json: wantsJson ? extractJson(rawText || '') : [],
    };
};
