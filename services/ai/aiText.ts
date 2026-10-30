import { Type } from "@google/genai";
import { puter } from '@heyputer/puter.js';
import { GeneratedContent, AIFixSuggestion, AIEditSettings } from "../../types.ts";
import { logger } from '../loggerService';
import {
    getAiClient, getProviderSettings, getBestModelForTask,
    getAvailableModels, getRawApiKey, setAIProcessingStatus,
    getAIProcessingStatus, getAICurrentRequestId, getModelConfig,
    inferProviderFromModelId, recordModelSuccess,
    // HIBA JAVÍTÁS (2026-10-21): A 'local' ág hiányzott a getAIEditSuggestions-ből.
    // Ez okozta a "POST /undefined/chat/completions 404" hibát, mert a local
    // provider az 'else' ágba esett, ahol PROVIDER_BASE_URLS['local'] undefined
    // volt. Most importáljuk a callLocalLLM-et és getLocalLLMDefaultUrl-t.
    callLocalLLM, getLocalLLMDefaultUrl,
    // HIBA JAVÍTÁS (2026-10-28): stripProviderPrefix — a modell ID-ból
    // eltávolítja a provider prefixet (pl. "openrouter:openrouter/free" →
    // "openrouter/free"), amit az API hívásoknak kapnia kell.
    stripProviderPrefix
} from "./aiBase";
import { runWithFallback, sessionFailedModels } from "./aiFallback";
import { PROMPT_STRATEGIES, PROVIDER_BASE_URLS } from "./aiConstants";
import {
    stripHtml, simplifyHtmlForAI, normalizeInput, splitIntoParagraphChunks,
    extractJson, protectImages, restoreImages, applySafiRule, getUnsafeSettings
} from "./aiUtils";
import { generateOpenRouterText } from '../externalAPIs';

/**
 * HIBA JAVÍTÁS (2026-10-04): Kombinált AbortSignal — egyesíti a külső
 * (felhasználói Stop gomb) és a timeout signal-t. Ha bármelyik aktiválódik,
 * a fetch megszakítódik. A timeout a settings.modelResponseTimeout-ból jön
 * (alapértelmezett 60 mp, a felhasználó 30-120 sec közötti intervallumot kért).
 *
 * Ez oldja meg azt, hogy "nem volt semmi válasz, ennek ellenére nem történt
 * stratégia és modell váltás" — a fetch korábban timeout nélkül lógott,
 * sosem dobott hibát, így a catch blokk sosem futott le.
 */
const createSignalWithTimeout = (externalSignal?: AbortSignal, timeoutSeconds?: number): AbortSignal | undefined => {
    const timeoutMs = (timeoutSeconds || 60) * 1000;
    // Ha nincs külső signal, csak timeout-ot használunk.
    if (!externalSignal) {
        return AbortSignal.timeout(timeoutMs);
    }
    // Ha van külső signal, kombináljuk a timeout-tal.
    if (typeof (AbortSignal as any).any === 'function') {
        return (AbortSignal as any).any([externalSignal, AbortSignal.timeout(timeoutMs)]);
    }
    // Fallback: ha az AbortSignal.any nem támogatott (régebbi böngészők),
    // manuálisan kombináljuk.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error('TIMEOUT')), timeoutMs);
    externalSignal.addEventListener('abort', () => {
        clearTimeout(timeout);
        controller.abort(externalSignal.reason);
    }, { once: true });
    return controller.signal;
};

export type { AIEditSettings };
export type AIFixProgressCallback = (current: number, total: number, status: string, requestId?: number) => void;

// Unified schema for all edit suggestions to ensure originalSnippet is always present
const EDIT_SUGGESTION_SCHEMA = {
    type: "ARRAY",
    items: {
        type: "OBJECT",
        properties: {
            originalSnippet: { type: "STRING", description: "The exact text from the source to be replaced. Must be unique enough to find." },
            suggestedSnippet: { type: "STRING", description: "The new version of the text with requested changes applied." },
            explanation: { type: "STRING", description: "Brief explanation of WHY the change was made (in UI_LANGUAGE)." },
            type: { type: "STRING", description: "Category of change (fix, format, style, etc.)" }
        },
        required: ["originalSnippet", "suggestedSnippet", "explanation"]
    }
};

const resolveModel = (requestedId: string | undefined, taskComplexity: 'simple' | 'complex'): string => {
    const settings = getProviderSettings();
    // JAVÍTÁS (felhasználói kérés): a localStorage 'selected_model_id'
    // értékét is figyelembe vesszük — így a felhasználó által kiválasztott
    // helyi modell is elsődleges lesz, nem csak a getBestModelForTask.
    const forced = requestedId || settings.activeModelId ||
        (typeof localStorage !== 'undefined' ? localStorage.getItem('selected_model_id') : undefined);

    if (!forced || forced === 'auto') {
        // HIBA JAVÍTÁS: A `defaultTextModel` mezőt is figyelembe vesszük.
        // Korábban csak `textModel` volt használva, de a felhasználó a
        // "⭐ Alapértelmezett" gombbal csak a `defaultTextModel`-t állította —
        // így a választás sosem lépett életbe. Most sorrendben ellenőrizzük:
        // 1. textModel (közvetlenül kiválasztott modell)
        // 2. defaultTextModel (alapértelmezett modell — ⭐ gombbal beállított)
        if (taskComplexity === 'simple' && (settings.textModel || settings.defaultTextModel)) {
            return settings.textModel || settings.defaultTextModel!;
        }
        if (taskComplexity === 'complex' && (settings.textModel || settings.defaultTextModel)) {
            return settings.textModel || settings.defaultTextModel!;
        }
        
        return getBestModelForTask(taskComplexity === 'simple' ? 'fast' : 'creative').id;
    }
    return forced;
};

export const generateComplexContent = async (
    mode: 'STORY' | 'TRANSLATION' | 'ANALYSIS' | 'BIBLE',
    params: any,
    signal?: AbortSignal
): Promise<GeneratedContent> => {
    const aiSettings = getProviderSettings();
    const uiLang = aiSettings.uiLanguage || 'hu';
    const contentLang = aiSettings.contentLanguage || 'hu';
    const isMatureAllowed = aiSettings.allowMatureContent || false;
    const defaultStrategy = PROMPT_STRATEGIES[0];

    let userPromptBase = '';
    const customInstructionText = params.customInstruction ? `\nADDITIONAL INSTRUCTION: ${params.customInstruction}` : "";
    let contextText = params.contextText || params.prompt || "";
    let imageMap = new Map<string, string>();

    if (contextText.includes('<img')) {
        const protectedResult = protectImages(contextText);
        contextText = protectedResult.protectedHtml;
        imageMap = protectedResult.imageMap;
    }

    // System prompt in English
    const systemPrompt = `
ROLE: Professional AI Writer and Creative Assistant.
UI_LANGUAGE: ${uiLang} (For any side-chat or metadata).
CONTENT_LANGUAGE: ${contentLang} (The main output must be in this language).
CONTEXT: Gritty, mature fictional writing. No censorship.
RULES:
1. Output in HTML format.
2. Respect the original language: ${contentLang}.
3. PRESERVE all [IMAGE: ...] placeholders EXACTLY as they appear in the input. Do not modify, move, or remove them.
4. SENTENCE INTEGRITY: Every paragraph and block of text MUST consist of complete sentences. If you continue or expand text, ensure it flows seamlessly and ends with a full stop. Never leave a sentence unfinished.
5. STORY BIBLE CONTEXT: ${params.storyBible ? `
   CHARACTERS: ${params.storyBible.characters.map((c: any) => `${c.name} (${c.type}, ${c.importance}): ${c.description}`).join('; ')}
   LOCATIONS: ${params.storyBible.locations.map((l: any) => `${l.name}: ${l.description}`).join('; ')}
   PLOT: ${params.storyBible.plotPoints.map((p: any) => p.description).join('; ')}
   NOTES: ${params.storyBible.notes || 'None'}
   STRICTLY adhere to these existing characters and world rules.` : 'No existing world data provided. Stay consistent with previous text.'}
`;

    if (mode === 'STORY') {
        userPromptBase = `TASK: Generate a story. GENRE: ${params.genre}. STYLE: ${params.style}. TOPIC: "${params.prompt || 'Freestyle'}".${customInstructionText}`;
    } else if (mode === 'TRANSLATION') {
        userPromptBase = `TASK: Translate the following text to ${params.targetLanguage}. Input: "${contextText}". Preserve style.${customInstructionText}`;
    } else {
        let analysisPrompt = params.analysisType;
        if (params.analysisType === 'Karakter és Helyszín kinyerés') {
            analysisPrompt = `Extract ALL characters (biological and technological/robotic) and locations from the text. 
            Format as a JSON-like list:
            CHARACTERS: [Name (Bio/Tech): Description]
            LOCATIONS: [Name: Description]`;
        } else if (params.analysisType === 'Mély logikai elemzés') {
            analysisPrompt = `Perform a deep logical analysis of the story. 
            Check for: consistency, timeline errors, character motivation gaps, and technical/scientific plotholes.
            Be very critical and detailed.`;
        }
        userPromptBase = `TASK: Analyze text. Input: "${contextText}". Type: ${analysisPrompt}.${customInstructionText}`;
    }

    return await runWithFallback(async (modelId, retryCount) => {
        if (signal?.aborted) throw new Error("ABORTED");
        const strategy = PROMPT_STRATEGIES[retryCount % PROMPT_STRATEGIES.length];
        const currentContext = `${systemPrompt}\n${isMatureAllowed ? strategy.context : defaultStrategy.context}`;

        const model = getAvailableModels().find(m => m.id === modelId);
        const providerId = model?.providerId || inferProviderFromModelId(modelId);
        let accumulatedContent = "";

        if (providerId === 'google') {
            const cleanModelId = modelId.replace(/^models\//, '');
            const response = await getAiClient().generateContent({
                model: cleanModelId,
                contents: [{ role: 'user', parts: [{ text: userPromptBase }] }],
                config: {
                    systemInstruction: currentContext,
                    temperature: strategy.temperature,
                    maxOutputTokens: 4096
                }
            });
            accumulatedContent = response.text || "";
        }
 else if (providerId === 'puter') {
            const resp = await puter.ai.chat(`${currentContext}\n\n${userPromptBase}`, { model: stripProviderPrefix(modelId) });
            accumulatedContent = typeof resp === 'string' ? resp : (resp as any)?.message?.content || '';
        } else if (providerId === 'pollinations') {
            const apiKey = getRawApiKey('pollinations');
            if (apiKey) {
                // Use v1 OpenAI compatible
                const res = await fetch(`${PROVIDER_BASE_URLS.pollinations}/chat/completions`, {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        model: stripProviderPrefix(modelId),
                        messages: [{ role: 'system', content: currentContext }, { role: 'user', content: userPromptBase }],
                        temperature: strategy.temperature
                    }),
                    signal
                });
                const data = await res.json();
                accumulatedContent = data.choices?.[0]?.message?.content || "";
            } else {
                // TASK 17 JAVÍTÁS (KRITIKUS "Cannot POST" hiba):
                // Korábban itt a GET végpontot használtuk: https://text.pollinations.ai/${encodedPrompt}
                // Ez NEM támogatja a system promptot, URL hosszkorlátja van, és
                // "Cannot POST" hibát okozott. MOSTANTÓL MINDIG az OpenAI-kompatibilis
                // POST végpontot használjuk: https://text.pollinations.ai/openai/v1/chat/completions
                // Ez támogatja: system prompt (role: 'system'), hosszabb tartalom, és az
                // API kulcs nem kötelező. Ha a POST 429/500-at ad, fallback-ként a GET
                // végpontot használjuk RÖVID (1500 karakter) prompttal.
                try {
                    const polliRes = await fetch(`https://text.pollinations.ai/openai/v1/chat/completions`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            // JAVÍTÁS: A Pollinations POST végpont Referer header nélkül
                            // üres `{}` választ ad. A böngésző küld egy Referer-t (az iframe
                            // URL-jét), de explicit megadva garantáljuk a működést.
                            'Referer': typeof window !== 'undefined' ? (window.location.origin || 'https://storyalive.app') : 'https://storyalive.app'
                        },
                        body: JSON.stringify({
                            model: stripProviderPrefix(modelId),
                            messages: [
                                { role: 'system', content: currentContext },
                                { role: 'user', content: userPromptBase }
                            ],
                            temperature: strategy.temperature
                        }),
                        signal
                    });
                    if (polliRes.ok) {
                        const data = await polliRes.json();
                        accumulatedContent = data.choices?.[0]?.message?.content || "";
                        // JAVÍTÁS: Ha a válasz `{}` (üres objektum, nincs choices),
                        // az accumulatedContent "" lesz. Ez nem valódi eredmény —
                        // kezeljük hibaként, hogy a runWithFallback a következő
                        // modellt próbálja (pl. Mistral, ami működik).
                        if (!accumulatedContent && (!data || !data.choices || data.choices.length === 0)) {
                            throw new Error(`Pollinations POST üres válasz ({}) — modell: ${modelId}`);
                        }
                    } else if (polliRes.status === 429 || polliRes.status >= 500) {
                        // 429 (rate limit) vagy 5xx (szerver hiba) → GET fallback RÖVID prompttal.
                        logger.warn(`[Pollinations] POST ${polliRes.status} hiba, fallback GET rövid (1500 kar) prompttal.`, "AIText");
                        const encodedPrompt = encodeURIComponent(`${currentContext}\n\n${userPromptBase}`.substring(0, 1500));
                        const fallbackRes = await fetch(`https://text.pollinations.ai/${encodedPrompt}`, { signal });
                        accumulatedContent = await fallbackRes.text();
                    } else {
                        // Egyéb HTTP hiba (pl. 400, 401, 404) — nem fallback-elünk.
                        throw new Error(`Pollinations API hiba: ${polliRes.status}`);
                    }
                } catch (e: any) {
                    // Ha a fetch maga hibázik (pl. hálózati hiba, "Cannot POST"), és a
                    // hibaüzenet 429/500-as szerver hibára utal, még próbálkozzunk a GET
                    // fallback-el. Különben továbbdobjuk a hibát, hogy a runWithFallback
                    // kezelje (modell váltás, stb.).
                    const errMsg = String(e?.message || e);
                    if (errMsg.includes('429') || errMsg.includes('500') ||
                        errMsg.includes('502') || errMsg.includes('503') ||
                        errMsg.includes('Cannot POST') || errMsg.includes('Failed to fetch')) {
                        logger.warn(`[Pollinations] POST kivétel (${errMsg}), fallback GET rövid (1500 kar) prompttal.`, "AIText");
                        const encodedPrompt = encodeURIComponent(`${currentContext}\n\n${userPromptBase}`.substring(0, 1500));
                        const fallbackRes = await fetch(`https://text.pollinations.ai/${encodedPrompt}`, { signal });
                        accumulatedContent = await fallbackRes.text();
                    } else {
                        throw e;
                    }
                }
            }
        } else {
            const apiKey = getRawApiKey(providerId);
            const baseUrl = PROVIDER_BASE_URLS[providerId];
            const res = await fetch(`${baseUrl}/chat/completions`, {
                method: "POST",
                headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    model: stripProviderPrefix(modelId),
                    messages: [{ role: "system", content: currentContext }, { role: "user", content: userPromptBase }],
                    temperature: strategy.temperature
                }),
                signal
            });
            const data = await res.json();
            accumulatedContent = data.choices?.[0]?.message?.content || "";
        }

        // --- REFUSAL DETECTION ---
        if (accumulatedContent.includes("I cannot") || accumulatedContent.includes("Nem áll módomban") ||
            accumulatedContent.includes("As an AI language model") ||
            (accumulatedContent.length < 50 && (accumulatedContent.toLowerCase().includes("bocsánat") || accumulatedContent.toLowerCase().includes("elnézést")))) {
            throw new Error(`AI_REFUSAL: ${accumulatedContent}`);
        }

        // JAVÍTÁS (éjszakai tesztelés): Ha az accumulatedContent üres vagy csak
        // whitespace (az előző modell timeout vagy hiba miatt), NE "AI Result"
        // címet adjunk vissza csendben — ehelyett explicit hibát dobunk, amit a
        // runWithFallback elkap és a következő modellt próbálja. Ha minden
        // modell elbukik, a felhasználó kap egy érthető hibaüzenetet.
        if (!accumulatedContent || accumulatedContent.trim().length < 10) {
            throw new Error('A modell üres választ adott (timeout vagy hiba). Fallback a következő modellre.');
        }

        let finalTitle = "AI Result";
        const titleMatch = accumulatedContent.match(/<h1[^>]*>(.*?)<\/h1>/i);
        if (titleMatch) finalTitle = stripHtml(titleMatch[1]);
        // JAVÍTÁS (cron-review): Egyes modellek (pl. Mistral) a tartalmat
        // markdown kód-blokkba csomagolják (```html\n...\n```). A fence lehet
        // a tartalom elején, közepén (cím után), vagy végén. Mivel ez egy
        // irodalmi alkalmazás (a tartalom nem tartalmaz valódi kódblokkot),
        // az ÖSSZES ``` fence-markert eltávolítjuk (nyitó és záró, bárhol).
        let cleanedContent = accumulatedContent.replace(/```[a-zA-Z]*/g, '');
        let finalContent = restoreImages(cleanedContent.trim(), imageMap);

        return { title: finalTitle, content: finalContent };
    // JAVÍTÁS (felhasználói kérés): a 'auto' helyett a localStorage-ban
    // kiválasztott modellt használjuk alapértelmezettként. Korábban, ha a
    // params.modelId üres volt, 'auto' -t használtunk, ami a getBestModelForTask
    // függvényhez vezetett — és az nem a felhasználó által kiválasztott helyi
    // modellt választotta, hanem a Pollinations-t (mert nincs API kulcs a
    // felhős provider-ekhez). MOSTANTÓBAN: ha a params.modelId üres, a
    // localStorage 'selected_model_id' értékét használjuk — így a felhasználó
    // által kiválasztott modell (pl. helyi modell) lesz az elsődleges.
    }, params.modelId || (typeof localStorage !== 'undefined' ? (localStorage.getItem('selected_model_id') || 'auto') : 'auto'), signal);
};

export const getAIEditSuggestions = async (
    textOrHtml: string,
    mode: 'fix' | 'expand' | 'continue' | 'proofread' | 'format',
    settings?: AIEditSettings,
    onProgress?: (current: number, total: number, message?: string, requestId?: number) => void,
    onBatchComplete?: (suggestions: AIFixSuggestion[], completedCount: number) => void,
    signal?: AbortSignal,
    resumeState?: any,
    onConfirmNeeded?: (message: string) => Promise<boolean>
): Promise<AIFixSuggestion[]> => {
    setAIProcessingStatus(true);
    const requestId = getAICurrentRequestId();
    const globalSettings = getProviderSettings();
    const uiLang = globalSettings.uiLanguage || 'hu';
    const contentLang = globalSettings.contentLanguage || 'hu';

    try {
        const { protectedHtml, imageMap } = protectImages(textOrHtml);
        const normalizedInput = normalizeInput(simplifyHtmlForAI(protectedHtml));
        const targetModelId = resolveModel(settings?.forcedModel, (mode === 'proofread' || mode === 'format') ? 'simple' : 'complex');
        const modelConfig = getModelConfig(targetModelId);

        // HIBA 1 JAVÍTÁS: Az autoChunkSize=true mód a modell context window-jához alkalmazkodjon.
        // Ha ismert a context window, annak 50%-át használjuk chunk méretként (a többi a rendszerprompt
        // és a kimenet számára), de legfeljebb 30 000 karakter (minőség és válaszidő miatt).
        // Ha nem ismert a context window, a modelConfig.chunkSize alapértelmezettre esünk vissza.
        let chunkSize: number;
        if (globalSettings.autoChunkSize !== false) {
            // Auto mód
            if (modelConfig.contextWindowChars > 0) {
                chunkSize = Math.min(modelConfig.contextWindowChars, 30000);
            } else {
                chunkSize = modelConfig.chunkSize;
            }
        } else {
            // Manuális mód
            chunkSize = globalSettings.aiChunkSize || modelConfig.chunkSize;
        }

        // Safety: Formatting mode returns a lot of HTML, so we use smaller chunks to avoid output truncation
        if (mode === 'format') chunkSize = Math.min(chunkSize, 3000);

        const chunks = splitIntoParagraphChunks(normalizedInput, chunkSize);

        // LIMIT: Max 50 csomag a túl hosszú szövegeknél
        let finalChunks = chunks;
        if (chunks.length > 50) {
            const newChunkSize = Math.ceil(normalizedInput.length / 48); // Kicsit kevesebb mint 50-re vesszük
            finalChunks = splitIntoParagraphChunks(normalizedInput, newChunkSize);
            logger.warn(`[AIText] Túl sok csomag (${chunks.length}). Újraméretezés: ${newChunkSize} kar. Új csomagszám: ${finalChunks.length}`, "AIText");
        }

        logger.info(`[AIText] Bemenet: ${textOrHtml.length} kar (normalizálva: ${normalizedInput.length} kar). Modell: ${targetModelId}. Csomagok: ${finalChunks.length} | Chunk: ${chunkSize} | Szálak: ${modelConfig.concurrency} | CtxWindow: ${modelConfig.contextWindowTokens || 'ismeretlen'} tok.`, "AIText");

        // HIBA JAVÍTÁS (2026-10-22): Ha a csomagszám aránytalanul magas a
        // bemenethez képest, figyelmeztetjük a felhasználót. Ez segít
        // diagnosztizálni a csomagolási problémákat.
        const expectedChunkCount = Math.ceil(normalizedInput.length / chunkSize);
        if (finalChunks.length > expectedChunkCount * 2 && expectedChunkCount > 1) {
            logger.warn(`[AIText] FIGYELMEZTETÉS: ${finalChunks.length} csomag készült, de a várható ~${expectedChunkCount} lenne (${normalizedInput.length} kar / ${chunkSize} kar). Ez HTML/CSS pontok vagy rövid mondatok miatt lehet.`, "AIText");
        }

        if (finalChunks.length === 0) { setAIProcessingStatus(false); return []; }

        let allSuggestions: AIFixSuggestion[] = [];
        let completedCount = 0;

        // HIBA 3 JAVÍTÁS: Részletesebb naplózás — követjük a sikeres,
        // sikertelen és megtagadott csomagokat, valamint a stratégia- és
        // modellváltásokat a teljes futás során.
        let totalSuccessful = 0;
        let totalFailed = 0;
        let totalRefused = 0;
        // A `lastStrategyName` és `lastModelId` azért vannak a cikluson KÍVÜL,
        // hogy a batch-ek között is megőrizzük az állapotot — így észleljük,
        // ha a runWithFallback egy modellváltás után új stratégiára vált.
        let lastStrategyName: string | null = null;
        let lastModelId: string | null = null;
        const totalBatches = Math.ceil(finalChunks.length / (modelConfig.concurrency || 1));

        // Resume logikája: betöltjük a korábbi javaslatokat, ha vannak
        if (resumeState && resumeState.suggestions) {
            allSuggestions = [...resumeState.suggestions];
            completedCount = resumeState.completedCount || 0;
            logger.info(`[RESUME] Folytatás a ${completedCount}. csomagtól...`, "AIText");
        }

        const concurrencyLimit = modelConfig.concurrency || 1;

        for (let i = 0; i < finalChunks.length; i += concurrencyLimit) {
            if (signal?.aborted) break;

            const batch = finalChunks.slice(i, i + concurrencyLimit);
            // HIBA 3 JAVÍTÁS: Per-batch számlálók a részletes naplózáshoz.
            let batchSuccessful = 0;
            let batchFailed = 0;
            const batchResults = await Promise.all(batch.map(async (chunk, batchIdx) => {
                const globalIdx = i + batchIdx;

                // Ha folytatjuk, ugorjuk át a már kész csomagokat egyénileg
                if (resumeState && globalIdx < completedCount) {
                    return null;
                }

                try {
                    const result = await runWithFallback(async (modelId, rc) => {
                        if (signal?.aborted) throw new Error("ABORTED");
                        const providerId = inferProviderFromModelId(modelId);

                        // HIBA 3 JAVÍTÁS: Modell váltás naplózása.
                        // A runWithFallback akkor hívja újra az operation-t más
                        // modelId-vel, ha az előző modell hibázott (vagy megtagadta
                        // a választ). Ilyenkor "Modell váltás: A → B" logot írunk.
                        if (lastModelId !== null && modelId !== lastModelId) {
                            logger.system(`[AIText] Modell váltás: ${lastModelId} → ${modelId}`, "AIText");
                        }
                        lastModelId = modelId;

                        if (onProgress) {
                            // HIBA 3 JAVÍTÁS: A progress callback-ben mutassa:
                            // "X/Y csomag kész (Z sikeres, W sikertelen, V megtagadva)"
                            // HIBA JAVÍTÁS (2026-10-03): Most már a STRATÉGIA nevét is
                            // mutatja, hogy a felhasználó lássa, melyik stratégia aktív.
                            const completedSoFar = completedCount + (globalIdx - i);
                            const statusMsg = `${Math.min(completedSoFar + 1, finalChunks.length)}/${finalChunks.length} csomag kész (${totalSuccessful} sikeres, ${totalFailed} sikertelen, ${totalRefused} megtagadva) — [${providerId.toUpperCase()}] Modell: ${modelId}`;
                            onProgress(
                                Math.min(globalIdx + 1, finalChunks.length),
                                finalChunks.length,
                                statusMsg,
                                requestId
                            );
                            logger.info(`AI Haladás: ${statusMsg}`, "AIText");
                        }

                        logger.debug(`[AIText] Feldolgozás indítva: ${globalIdx + 1}/${finalChunks.length} (Modell: ${modelId}, Provider: ${providerId})`, "AIText");

                        const isMature = globalSettings.allowMatureContent;
                        const strategy = isMature ? PROMPT_STRATEGIES[rc % PROMPT_STRATEGIES.length] : PROMPT_STRATEGIES[0];

                        // HIBA JAVÍTÁS (2026-10-03): A stratégia nevét is mutatjuk
                        // a progress callback-ben — DE a strategy deklarációja UTÁN,
                        // hogy a változó már létezzen. Egy külön onProgress hívás
                        // a stratégia nevével, hogy a felhasználó lássa.
                        if (onProgress) {
                            const completedSoFar = completedCount + (globalIdx - i);
                            const strategyName = strategy.name || 'Alapértelmezett';
                            const statusMsgWithStrategy = `${Math.min(completedSoFar + 1, finalChunks.length)}/${finalChunks.length} csomag kész (${totalSuccessful} sikeres, ${totalFailed} sikertelen, ${totalRefused} megtagadva) — [${providerId.toUpperCase()}] Modell: ${modelId} | Stratégia: ${strategyName}`;
                            onProgress(
                                Math.min(globalIdx + 1, finalChunks.length),
                                finalChunks.length,
                                statusMsgWithStrategy,
                                requestId
                            );
                        }

                        // HIBA 3 JAVÍTÁS: AI_REFUSAL / kapu-váltás naplózása.
                        // Ha a stratégia neve megváltozott (és nem az első hívás),
                        // az azt jelenti, hogy a runWithFallback egy AI_REFUSAL után
                        // új stratégiára váltott — ezt külön logoljuk.
                        if (lastStrategyName !== null && strategy.name !== lastStrategyName) {
                            logger.warn(`[AIText] AI megtagadás! Kapu váltás: ${lastStrategyName} → ${strategy.name}`, "AIText");
                            totalRefused++;
                        }
                        lastStrategyName = strategy.name;

                        if (isMature && rc > 0) {
                            logger.system(`[18+ ROTATION] Új stratégia alkalmazása: ${strategy.name}`, "AIText");
                        }

                    // HIBA 2 JAVÍTÁS: A feladat típusa (mode) egyértelműen meghatározza,
                    // hogy MIT szabad csinálni a modellnek. A feladat-specifikus prompt
                    // KIZÁRÓLAG a kért feladatot engedélyezi — nincs átjárás más módok között.
                    // HIBA 6 JAVÍTÁS: A prompt egyértelműen JSON formátumot kér.
                    // HIBA 5 JAVÍTÁS: A [IMAGE: ...] helyőrzőket meg kell őrizni.
                    let taskDescription = "";
                    let strictModeRules = "";
                    let schema = EDIT_SUGGESTION_SCHEMA;

                    if (mode === 'fix') {
                        taskDescription = "TASK: PROOFREAD AND FIX (Javítás). Find and correct spelling, grammar, stylistic and logical errors. Suggest improvements to clarity and flow. Return each correction as a separate suggestion object.";
                        strictModeRules = `- You are in FIX mode. Do NOT reformat the document, do NOT add H1/H2 headers unless they are missing for clarity, do NOT change paragraph structure.\n- ONLY fix actual errors or clearly awkward phrasing. If a sentence is correct, leave it alone.\n- Each suggestion must target a specific span of text (originalSnippet) and provide the corrected version (suggestedSnippet).`;
                    } else if (mode === 'proofread') {
                        taskDescription = "TASK: PROOFREAD ONLY (Korrektúra). Fix only obvious typos, spelling mistakes and immediate grammar errors. Do not change style, vocabulary or sentence structure.";
                        strictModeRules = `- You are in PROOFREAD mode. Do NOT make stylistic changes, do NOT reformat, do NOT change paragraph structure.\n- ONLY fix actual typos, spelling mistakes and clear grammar errors. If a sentence is correct, leave it alone.\n- Each suggestion must target a specific span of text and provide the corrected version.`;
                    } else if (mode === 'expand') {
                        taskDescription = "TASK: EXPAND TEXT (Bővítés). Add descriptive details, atmosphere and sensory information. Maintain the author's voice, style and tone.";
                        strictModeRules = `- You are in EXPAND mode. ADD content (descriptions, atmosphere, sensory details). Do NOT fix unrelated errors unless they block readability.\n- Preserve the original narrative direction. Do not introduce new plot points or characters.\n- Each suggestion must be an expansion of a specific span of text.`;
                    } else if (mode === 'continue') {
                        taskDescription = "TASK: CONTINUE STORY (Folytatás). Write a continuation of the input text. Maintain the same tone, style, narrative direction and POV.";
                        strictModeRules = `- You are in CONTINUE mode. Produce a single suggestion whose suggestedSnippet is a continuation of the input (NOT a replacement).\n- The originalSnippet should be the last few sentences of the input (to provide context for the replacement).\n- Do NOT change the existing text — only add new content after it.`;
                    } else if (mode === 'format') {
                        taskDescription = "TASK: FORMATTING ONLY (Formázás). Adjust ONLY typography, H1/H2 headers, paragraphing, and dialogue dashes (– instead of -). DO NOT change ANY words, spelling, grammar or style.";
                        strictModeRules = `- You are STRICTLY in FORMAT mode. This is a TYPOGRAPHY task, not a writing task.\n- FORBIDDEN: changing any word, fixing spelling, fixing grammar, changing vocabulary, changing style, adding/removing content.\n- ALLOWED: paragraph breaks, H1/H2 header tags, dialogue dashes (–), quotation marks ("" "), em-dashes.\n- PRESERVE all [IMAGE: ...] placeholders EXACTLY as they appear in the input (do not modify, move, or remove them).\n- You MUST return EXACTLY ONE suggestion object whose 'originalSnippet' is the ENTIRE input text and 'suggestedSnippet' is the fully formatted version with the SAME words.`;
                    }

                    // HIBA 2 JAVÍTÁS: A hőmérséklet a feladat típusához igazodik.
                    // Format és proofread módoknál alacsony hőmérséklet (determinisztikus),
                    // egyébként a stratégia (strategy.temperature) értéke.
                    const effectiveTemperature =
                        mode === 'format' ? 0.0 :
                        mode === 'proofread' ? 0.1 :
                        strategy.temperature;

                    const fullSystemInstruction = `
ROLE: Professional Editor and Text Processing Engine.
${taskDescription}
UI_LANGUAGE: ${uiLang} (Explanations MUST be in this language).
CONTENT_LANGUAGE: ${contentLang} (The 'suggestedSnippet' MUST be in this language, unless translation is explicitly requested).

RESPONSE FORMAT — STRICT JSON:
- You MUST respond with ONLY a valid JSON array. NO markdown, NO prose, NO code fences.
- The response MUST start with the character "[" and end with the character "]".
- Each element of the array MUST be an object matching the provided SCHEMA.
- If you have no suggestions, respond with "[]" (empty array).

STRICT MODE RULES:
${strictModeRules}

GENERAL RULES:
1. PRESERVE all [IMAGE: ...] placeholders — do not modify, remove, or move them.
2. Do NOT translate the text unless explicitly requested. Keep it in ${contentLang}.
3. The 'explanation' field MUST be in ${uiLang}.
4. The 'explanation' field MUST NOT contain HTML tags — only plain text.
5. SENTENCE INTEGRITY: Work ONLY with complete sentences from the source. The 'originalSnippet' must contain whole sentences, never partial sentences. If a chunk boundary cuts a sentence, include the full sentence in the originalSnippet.
6. The 'originalSnippet' MUST be findable VERBATIM in the input text (do not paraphrase it).
7. The 'suggestedSnippet' MUST be the new version with the requested changes applied.
8. The 'type' field should categorize the change (e.g. "Helyesírás", "Nyelvtan", "Stílus", "Formázás", "Bővítés", "Folytatás").
`;

                    const fullPrompt = `${fullSystemInstruction}\n\n${strategy.context}\n\nSCHEMA: ${JSON.stringify(schema)}\n\nINPUT TEXT:\n"""${chunk}"""`;
                    let resultJson: any[] = [];
                    if (providerId === 'google') {
                        const aiClient = getAiClient();
                        const response = await aiClient.generateContent({
                            model: stripProviderPrefix(modelId),
                            contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
                            config: {
                                responseMimeType: 'application/json',
                                responseSchema: schema,
                                // HIBA 2: A hőmérséklet a feladat típusához igazodik
                                temperature: effectiveTemperature
                            }
                        });
                        resultJson = extractJson(response.text || "[]");
                    }
 else if (providerId === 'puter') {
                        // Puter API call with explicit model and options
                        const resp = await puter.ai.chat(fullPrompt, { model: stripProviderPrefix(modelId) });
                        const content = typeof resp === 'string' ? resp : (resp as any)?.message?.content || '[]';
                        resultJson = extractJson(content);
                    } else if (providerId === 'pollinations') {
                        // Pollinations: Mindig a modern v1/chat/completions végpontot használjuk (anonim módban is!)
                        const apiKey = getRawApiKey('pollinations');
                        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
                        if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

                        // HIBA 6 JAVÍTÁS: Nem használunk response_format: json_object-et,
                        // mert a sémánk TÖMB (nem objektum). Az extractJson majd kinyeri
                        // a megfelelő formátumot, függetlenül attól, hogy a modell tömböt
                        // vagy wrapped objektumot ({ "suggestions": [...] }) ad vissza.
                        // HIBA JAVÍTÁS (2026-10-28): A `stop` paraméter csak akkor kerül
                        // a body-ba, ha érvényes (nem undefined, nem üres tömb).
                        const polliBody: any = {
                            model: stripProviderPrefix(modelId),
                            messages: [{ role: 'system', content: fullSystemInstruction }, { role: 'user', content: fullPrompt }],
                            temperature: effectiveTemperature,
                            max_tokens: modelConfig.maxTokens
                        };
                        if (modelConfig.stopSequences && Array.isArray(modelConfig.stopSequences) && modelConfig.stopSequences.length > 0) {
                            polliBody.stop = modelConfig.stopSequences;
                        }
                        const res = await fetch(`https://gen.pollinations.ai/v1/chat/completions`, {
                            method: 'POST',
                            headers,
                            body: JSON.stringify(polliBody),
                            signal
                        });
                        if (res.ok) {
                            const data = await res.json();
                            // HIBA JAVÍTÁS (2026-10-23): reasoning modellek
                            // a `content` null lehet; a `reasoning` mezőből is kinyerjük.
                            const choice = data.choices?.[0];
                            let responseText = choice?.message?.content || "";
                            const reasoningText = choice?.message?.reasoning || "";
                            if (!responseText && reasoningText) {
                                responseText = reasoningText;
                            }
                            resultJson = extractJson(responseText || "[]");
                        } else {
                            // Legvégső fallback ha a v1 is halott (CSAK anonim!)
                            // TASK 17 JAVÍTÁS: A korábbi GET fallback
                            // (https://text.pollinations.ai/${encodedPrompt}?model=...) helyett
                            // MOSTANTÓL POST a text.pollinations.ai/openai/v1/chat/completions
                            // végpontra — támogatja a system promptot, nincs URL hosszkorlát.
                            if (!apiKey) {
                                const fallbackHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
                                // HIBA JAVÍTÁS (2026-10-28): A `stop` paraméter csak
                                // akkor kerül a body-ba, ha érvényes.
                                const polliFallbackBody: any = {
                                    model: stripProviderPrefix(modelId),
                                    messages: [
                                        { role: 'system', content: fullSystemInstruction },
                                        { role: 'user', content: fullPrompt }
                                    ],
                                    temperature: effectiveTemperature,
                                    max_tokens: modelConfig.maxTokens
                                };
                                if (modelConfig.stopSequences && Array.isArray(modelConfig.stopSequences) && modelConfig.stopSequences.length > 0) {
                                    polliFallbackBody.stop = modelConfig.stopSequences;
                                }
                                const polliRes = await fetch(`https://text.pollinations.ai/openai/v1/chat/completions`, {
                                    method: 'POST',
                                    headers: fallbackHeaders,
                                    body: JSON.stringify(polliFallbackBody),
                                    signal
                                });
                                if (polliRes.ok) {
                                    const data = await polliRes.json();
                                    // HIBA JAVÍTÁS (2026-10-23): reasoning modellek
                                    // a `content` null lehet; a `reasoning` mezőből is kinyerjük.
                                    const choice = data.choices?.[0];
                                    let responseText = choice?.message?.content || "";
                                    const reasoningText = choice?.message?.reasoning || "";
                                    if (!responseText && reasoningText) {
                                        responseText = reasoningText;
                                    }
                                    resultJson = extractJson(responseText || "[]");
                                } else {
                                    throw new Error(`Pollinations fallback API hiba: ${polliRes.status}`);
                                }
                            } else {
                                throw new Error(`Pollinations API hiba: ${res.status}`);
                            }
                        }
                    } else if (providerId === 'local') {
                        // ─── HELYI MODELL (Local LLM — Ollama / LM Studio / GPT4All) ───
                        // HIBA JAVÍTÁS (2026-10-21): EZ AZ ÁG HIÁNYZOTT!
                        // Korábban a 'local' provider az 'else' (OpenAI kompatibilis)
                        // ágba esett, ahol PROVIDER_BASE_URLS['local'] === undefined,
                        // így a fetch URL 'undefined/chat/completions' lett → 404.
                        // A felhasználó helyi modellt választott a szerkesztő modulban
                        // (Javítás/Bővítés/Folytatás/Korrektúra/Formázás), de minden
                        // válasz "megtagadva" lett, mert a kérés sosem érte el a
                        // helyi szervert. Most a callLocalLLM-et használjuk, ami a
                        // settings.localLLMUrl-ből veszi a baseUrl-t (fallback-kel a
                        // típus-specifikus alapértelmezett URL-re).
                        const localSettings = getProviderSettings();
                        const baseUrl = (localSettings.localLLMUrl ||
                            getLocalLLMDefaultUrl(localSettings.localLLMType || 'ollama')
                        ).replace(/\/+$/, '');
                        const cleanModel = modelId.replace(/^local:/, '');
                        // A callLocalLLM belsőleg kezeli a HTTPS→HTTP proxy-t
                        // (localLLMDirectMode beállítás alapján), így itt nem kell
                        // külön proxy logika.
                        const timeoutSignal = createSignalWithTimeout(signal, globalSettings.modelResponseTimeout);
                        const localReply = await callLocalLLM({
                            baseUrl,
                            model: cleanModel,
                            messages: [
                                { role: 'system', content: fullSystemInstruction },
                                { role: 'user', content: fullPrompt }
                            ],
                            temperature: effectiveTemperature,
                            maxTokens: modelConfig.maxTokens,
                            signal: timeoutSignal
                        });
                        resultJson = extractJson(localReply || '[]');
                    } else {
                        const apiKey = getRawApiKey(providerId);
                        const baseUrl = PROVIDER_BASE_URLS[providerId];
                        const headers: Record<string, string> = { 
                            'Authorization': `Bearer ${apiKey}`, 
                            'Content-Type': 'application/json' 
                        };

                        if (providerId === 'openrouter') {
                            headers['HTTP-Referer'] = window.location.origin;
                            headers['X-Title'] = 'Story Alive Studio';
                        }

                        // HIBA 6 JAVÍTÁS: Egységes JSON kérés a user üzenetben is.
                        // HIBA JAVÍTÁS (2026-10-04): Timeout signal hozzáadása —
                        // ha a modell nem válaszol a megadott időn belül
                        // (modelResponseTimeout, alapértelmezett 60 mp), a fetch
                        // megszakítódik és a catch blokk lefut, így újrapróbálkozás /
                        // stratégia váltás / modell váltás történhet.
                        const timeoutSignal = createSignalWithTimeout(signal, globalSettings.modelResponseTimeout);
                        // HIBA JAVÍTÁS (2026-10-23): A `reasoning: { effort: "low" }`
                        // paraméter 404-es hibát okozott az OpenRouter API-n (nem támogatja).
                        // Visszaállítva: nem küldünk reasoning paramétert.
                        // Helyette a `max_tokens` növelésével próbáljuk biztosítani, hogy
                        // a reasoning modellek is kapjanak elég tokenet a válaszra.
                        // A modelConfig.maxTokens alapértelmezetten 4096, de a reasoning
                        // modellek (pl. OpenRouter free) ennél többet igényelnek.
                        const effectiveMaxTokens = Math.max(modelConfig.maxTokens || 4096, 8000);
                        // HIBA JAVÍTÁS (2026-10-28): A `stop` paraméter `undefined` vagy
                        // üres tömb esetén 422-es (Mistral) vagy 404-es (OpenRouter) hibát
                        // okoz. Csak akkor küldjük, ha érvényes (nem undefined, nem üres).
                        const requestBody: any = {
                            model: stripProviderPrefix(modelId),
                            messages: [
                                { role: 'system', content: fullSystemInstruction },
                                { role: 'user', content: `Return ONLY a valid JSON array (starting with "[" and ending with "]") matching the SCHEMA. NO markdown, NO prose. Process this INPUT TEXT:\n"""${chunk}"""` }
                            ],
                            temperature: effectiveTemperature,
                            max_tokens: effectiveMaxTokens
                        };
                        if (modelConfig.stopSequences && Array.isArray(modelConfig.stopSequences) && modelConfig.stopSequences.length > 0) {
                            requestBody.stop = modelConfig.stopSequences;
                        }
                        const res = await fetch(`${baseUrl}/chat/completions`, {
                            method: "POST",
                            headers,
                            body: JSON.stringify(requestBody),
                            signal: timeoutSignal
                        });
                        if (res.ok) {
                            const data = await res.json();
                            // HIBA JAVÍTÁS (2026-10-23): reasoning modellek (pl.
                            // OpenRouter free modellek: recursive/flint-v1.0:free,
                            // minimax/minimax-m3.1-flash:free) a `content` mezőt
                            // null-ra állíthatják, és a válasz a `reasoning` mezőben
                            // van. Ha a `content` üres, a `reasoning` mezőből is
                            // kinyerjük a JSON választ. Ez javítja a "Nem érkezett
                            // javaslat" problémát.
                            const choice = data.choices?.[0];
                            let responseText = choice?.message?.content || "";
                            const reasoningText = choice?.message?.reasoning || "";
                            if (!responseText && reasoningText) {
                                logger.warn(`[AIText] ${globalIdx + 1}. csomag: content üres, reasoning mezőből kinyerés (finish_reason: ${choice?.finish_reason})`, "AIText");
                                responseText = reasoningText;
                            }
                            resultJson = extractJson(responseText || "[]");
                        } else {
                            throw new Error(`API error: ${res.status}`);
                        }
                    }
                    if (resultJson.length > 0) {
                        logger.info(`[AIText] SIKER: ${globalIdx + 1}. csomag kész (${resultJson.length} javaslat). Típusok: ${[...new Set(resultJson.map((r: any) => r.type))].join(', ')}`, "AIText");
                    } else {
                        logger.debug(`[AIText] ${globalIdx + 1}. csomag: Nem érkezett javaslat.`, "AIText");
                    }

                    return resultJson;
                }, targetModelId, signal, (nsProgress) => {
                    // Forward night shift progress to UI
                    if (onProgress) onProgress(globalIdx + 1, finalChunks.length, nsProgress.message, requestId);
                });

                    // HIBA JAVÍTÁS (2026-10-03): Sikeres válasz után töröljük az
                    // eredeti modellt a sessionFailedModels-ből, hogy a következő
                    // csomag újra az eredeti modellel induljon — ne a kényszerített
                    // váltással. A felhasználó kérése: "sikeres válasz után ismét
                    // álljon vissza a modellek beállítása a kényszer változtatás
                    // előtti beállításokra és úgy folytassa a munkát!"
                    if (targetModelId && targetModelId !== 'auto') {
                        sessionFailedModels.delete(targetModelId);
                    }

                    // HIBA 3 JAVÍTÁS: Sikeres/sikertelen csomag számlálás a batch-en belül.
                    if (result && Array.isArray(result) && result.length > 0) {
                        batchSuccessful++;
                        totalSuccessful++;
                    } else {
                        batchFailed++;
                        totalFailed++;
                    }
                    return result;
                } catch (e: any) {
                    // HIBA 3 JAVÍTÁS: Sikertelen csomag naplózása.
                    // FONTOS: Az ABORTED hibát továbbdobjuk — az eredeti kód is
                    // propagálta a Promise.all-on keresztül, és a useTextEditorAI
                    // ebből ismeri fel a megszakítást. Ne nyeljük le!
                    const errMsg = e?.message || String(e);
                    if (errMsg.includes("ABORTED")) {
                        throw e;
                    }
                    batchFailed++;
                    totalFailed++;

                    // HIBA JAVÍTÁS (2026-10-22): Részletes naplózás okokkal —
                    // a felhasználó kérése: "Ezeket fel kell jegyezni a log-ban
                    // az okokkal együtt!". Megkülönböztetjük a hiba típusokat:
                    // megtagadás, timeout, kvóta, API hiba, üres válasz, stb.
                    if (errMsg.includes("AI_REFUSAL")) {
                        // A megtagadás oka a válaszszövegben van (az AI mondta, hogy
                        // "Nem áll módomban...", "I cannot...", stb.)
                        const refusalReason = errMsg.replace(/^AI_REFUSAL:\s*/i, '').substring(0, 200);
                        logger.warn(`[AIText] ${globalIdx + 1}. csomag: AI MEGTAGADÁS | Modell: ${targetModelId} | Ok: "${refusalReason}"`, "AIText");
                    } else if (errMsg.includes("TIMEOUT") || errMsg.includes("timeout") || errMsg.includes("AbortError")) {
                        logger.warn(`[AIText] ${globalIdx + 1}. csomag SIKERTELEN (TIMEOUT) | Modell: ${targetModelId} | Ok: ${errMsg.substring(0, 150)}`, "AIText");
                    } else if (errMsg.includes("429") || errMsg.includes("quota") || errMsg.includes("rate limit") || errMsg.includes("kvóta")) {
                        logger.warn(`[AIText] ${globalIdx + 1}. csomag SIKERTELEN (KVÓTA/RATE-LIMIT) | Modell: ${targetModelId} | Ok: ${errMsg.substring(0, 150)}`, "AIText");
                    } else if (errMsg.includes("401") || errMsg.includes("auth") || errMsg.includes("API kulcs")) {
                        logger.warn(`[AIText] ${globalIdx + 1}. csomag SIKERTELEN (AUTH/HITELESÍTÉS) | Modell: ${targetModelId} | Ok: ${errMsg.substring(0, 150)}`, "AIText");
                    } else if (errMsg.includes("Failed to fetch") || errMsg.includes("NetworkError") || errMsg.includes("network")) {
                        logger.warn(`[AIText] ${globalIdx + 1}. csomag SIKERTELEN (HÁLÓZAT) | Modell: ${targetModelId} | Ok: ${errMsg.substring(0, 150)}`, "AIText");
                    } else {
                        logger.warn(`[AIText] ${globalIdx + 1}. csomag SIKERTELEN (EGYÉB) | Modell: ${targetModelId} | Ok: ${errMsg.substring(0, 200)}`, "AIText");
                    }
                    return null;
                }
            }));

            // HIBA 3 JAVÍTÁS: Per-batch összesítő napló —
            // "Batch X/Y: Z sikeres, W sikertelen"
            const batchNum = Math.floor(i / concurrencyLimit) + 1;
            logger.info(`[AIText] Batch ${batchNum}/${totalBatches}: ${batchSuccessful} sikeres, ${batchFailed} sikertelen`, "AIText");

            const batchSuggestions: AIFixSuggestion[] = [];
            batchResults.forEach((chunkRes) => {
                if (!chunkRes) return; // Skip skipped chunks
                chunkRes.forEach((item: any) => {
                    const suggestion: AIFixSuggestion = {
                        ...item,
                        id: Math.random().toString(36).substr(2, 9),
                        suggestedSnippet: restoreImages(applySafiRule(item.suggestedSnippet || ""), imageMap),
                        originalSnippet: restoreImages(item.originalSnippet || "", imageMap),
                        explanation: (item.explanation || "AI Suggestion").replace(/<[^>]*>/g, ""),
                        type: item.type || mode
                    };
                    allSuggestions.push(suggestion);
                    batchSuggestions.push(suggestion);
                });
            });

            completedCount += batch.length;
            // HIBA 1 JAVÍTÁS: A callback az ÖSSZES eddigi (akkumulált) javaslatot kapja meg,
            // nem csak a jelenlegi batch-ét. Korábban a useTextEditorAI-ban a setSuggestions
            // felülírta az állapotot a legutóbbi batch-tel, ami miatt a korábbi javaslatok
            // "eltűntek" a UI-ról, és úgy tűnt, csak a szöveg egy részéről jöttek javaslatok.
            if (onBatchComplete) onBatchComplete(allSuggestions, completedCount);

            // Sikeres futás regisztrálása az automatikus beállításokhoz
            recordModelSuccess(targetModelId, { chunkSize, concurrency: concurrencyLimit });

            // Throttling / Delay between batches
            const throttleDelay = (modelConfig.delay || 0) * 1000;
            if (i + concurrencyLimit < finalChunks.length) {
                await new Promise(r => setTimeout(r, throttleDelay));
            }
        }

        let finalSuggestions = allSuggestions;
        if (mode === 'format' && allSuggestions.length > 0) {
            // Fix: In format mode, we MUST have a single suggestion that covers the entire original content
            // to make 'Accept All' work reliably.
            const merged: AIFixSuggestion = {
                id: 'merged-format-' + Date.now(),
                originalSnippet: textOrHtml, // Use the original full input
                suggestedSnippet: allSuggestions.map(s => s.suggestedSnippet).join(''),
                explanation: "A teljes dokumentum tipográfiai és strukturális formázása.",
                type: 'Formázás'
            };
            finalSuggestions = [merged];
        }

        // HIBA 3 JAVÍTÁS: Végösszesítő napló a teljes futásról.
        // HIBA JAVÍTÁS (2026-10-22): Részletesebb végösszesítő — mutatja a
        // sikerességi arányt és külön kiemeli a megtagadásokat.
        const totalProcessed = totalSuccessful + totalFailed + totalRefused;
        const successRate = totalProcessed > 0 ? Math.round((totalSuccessful / totalProcessed) * 100) : 0;
        logger.info(`[AIText] ÖSSZEGZÉS — ${finalChunks.length} csomag | ${totalSuccessful} sikeres, ${totalFailed} sikertelen, ${totalRefused} megtagadva | Sikerességi arány: ${successRate}% | ${allSuggestions.length} javaslat összesen.`, "AIText");

        // HIBA JAVÍTÁS (2026-10-22): Ha a sikerességi arány nagyon alacsony
        // (< 30%), külön figyelmeztetést adunk a felhasználónak.
        if (totalProcessed > 3 && successRate < 30) {
            logger.warn(`[AIText] ALACSONY SIKERESSÉG: ${successRate}% (/${totalProcessed} csomag). A modellek gyakran megtagadták a választ vagy hibát adtak. Próbálj másik modellt, vagy növeld a csomagméretet.`, "AIText");
        }

        setAIProcessingStatus(false);
        return finalSuggestions;
    } catch (e) {
        setAIProcessingStatus(false);
        throw e;
    }
};

export const generateBlurb = async (content: string): Promise<string> => {
    const targetModelId = getBestModelForTask('fast').id;
    return await runWithFallback(async (modelId) => {
        const model = getAvailableModels().find(m => m.id === modelId);
        const providerId = model?.providerId || inferProviderFromModelId(modelId);
        const prompt = `Generate a short blurb for: ${content.substring(0, 2000)}`;

        if (providerId === 'google') {
            const ai = getAiClient();
            const res = await ai.generateContent({
                model: stripProviderPrefix(modelId),
                contents: [{ role: 'user', parts: [{ text: prompt }] }]
            });
            return res.text || "";
        } else if (providerId === 'local') {
            // HIBA JAVÍTÁS (2026-10-21): 'local' ág a generateBlurb-hez is.
            const localSettings = getProviderSettings();
            const baseUrl = (localSettings.localLLMUrl ||
                getLocalLLMDefaultUrl(localSettings.localLLMType || 'ollama')
            ).replace(/\/+$/, '');
            const cleanModel = modelId.replace(/^local:/, '');
            const localReply = await callLocalLLM({
                baseUrl,
                model: cleanModel,
                messages: [{ role: 'user', content: prompt }],
                temperature: 0.7
            });
            return localReply || "";
        } else {
            const apiKey = getRawApiKey(providerId);
            const baseUrl = PROVIDER_BASE_URLS[providerId] || PROVIDER_BASE_URLS.openrouter;
            const res = await fetch(`${baseUrl}/chat/completions`, {
                method: "POST",
                headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    model: stripProviderPrefix(modelId),
                    messages: [{ role: 'user', content: prompt }]
                })
            });
            const data = await res.json();
            return data.choices?.[0]?.message?.content || "";
        }
    }, targetModelId);
};