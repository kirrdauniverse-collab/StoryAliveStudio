// TAKARÍTÁS (2026-11-07, kódelemzés): a "Type" import (@google/genai) halott
// kód volt — a sémák natív objektumliterálok (EDIT_SUGGESTION_SCHEMA), a Type
// enum sehol nem volt használatban. Az SDK amúgy is ki van véve a hívási
// útvonalból (aiBase, 2026-10) — ezzel a bundle-be sem húzódik bele többé.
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
// Task C1 (2026-11-06): vázlat-kontextus nagy munkákhoz (teljes elemzés,
// formázás, teljes könyv) — a történet vázlata + eddigi eredmények kivonata
// minden kisebb csomag elé, hogy a kismodellek megőrizzék a kontextust.
import { ensureStoryOutline, buildContextPreamble, hashContent, StoryOutline } from './aiOutline';
import { PROMPT_STRATEGIES, PROVIDER_BASE_URLS, isPollinationsRateLimitText, isPollinationsRateLimitStrict, callPollinations, fetchPollinationsModels } from "./aiConstants";
// TASK-5: Egyéni szolgáltatók baseUrl kikeresése a getAIResponse "else" ágában.
// Az aiBase.ts már importálja, de az aiText.ts külön modul, így ide is be kell
// hozni — amikor a providerId "custom-..." formátumú, a PROVIDER_BASE_URLS
// térkép nem tartalmazza az URL-t, így a customProviders.ts-ből kell kikeresni.
import { getCustomProviderBaseUrl } from './customProviders';
import {
    stripHtml, simplifyHtmlForAI, normalizeInput, splitIntoParagraphChunks,
    extractJson, protectImages, restoreImages, applySafiRule, getUnsafeSettings,
    cleanRawTextSnippet, isTechnicalArtifact, formatContinuationSnippet,
    replaceNonTextWithPlaceholders, htmlToCleanText
} from "./aiUtils";
import { generateOpenRouterText } from '../externalAPIs';
import { validateEditSuggestions } from './suggestionValidation';
import { isExplicitEmptySuggestionArray } from './aiOutputValidation';
import { getLanguageToolGuidance, resolveLanguageToolCode } from './languageTool';
import { getHunspellGuidance } from './hunspell';

/**
 * HIBA JAVÍTÁS (2026-10-04): Kombinált AbortSignal — egyesíti a külső
 * (felhasználói Stop gomb) és a timeout signal-t. Ha bármelyik aktiválódik,
 * a fetch megszakítódik. A timeout a settings.modelResponseTimeout-ból jön
 * (alapértelmezett 60 mp, a felhasználó 30-120 sec közötti intervallumot kért).
 *
 * JAVÍTÁS (2026-11-05, helyi modellek és éjjeli műszak timeout): A helyi
 * modellek (local: prefix) és az éjjeli műszak (nightShiftEnabled) lassabbak,
 * mint a felhős modellek. A felhasználó kérése: 5 perc (300mp) timeout az
 * éjjeli műszak esetén. MOST: ha a modell helyi (local:) VAGY az éjjeli
 * műszak be van kapcsolva, a timeout 300mp (5 perc), különben a beállított
 * modelResponseTimeout (alapértelmezett 60mp).
 */
const createSignalWithTimeout = (externalSignal?: AbortSignal, timeoutSeconds?: number): AbortSignal | undefined => {
    const effectiveTimeout = timeoutSeconds || 60;
    const timeoutMs = effectiveTimeout * 1000;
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
    // JAVÍTÁS (2026-11-07, kódelemzés): ha a külső signal MÁR aborted, amikor
    // ideérünk, az 'abort' esemény soha nem tüzel újra → a timeout nem törlődött,
    // és a controller soha nem abortált (a Stop gomb ezen az útvonalon hatástalan
    // volt). Most előre ellenőrizzük az aborted állapotot, és a timeout-vezérelt
    // abort után sem hívunk másodszor abort-ot.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(new Error('TIMEOUT')), timeoutMs);
    const onExternalAbort = () => {
        clearTimeout(timeout);
        if (!controller.signal.aborted) controller.abort(externalSignal.reason);
    };
    if (externalSignal.aborted) onExternalAbort();
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true });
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

/** Validate formatting output without confusing HTML markup with manuscript words. */
const getFormatWordSequence = (value: string): string[] =>
    htmlToCleanText(String(value || '')).normalize('NFC').match(/[\p{L}\p{N}]+(?:[’'][\p{L}\p{N}]+)*/gu) || [];

const getImagePlaceholderSequence = (value: string): string[] =>
    String(value || '').match(/\[IMAGE:[^\]]*\]/gi) || [];

const validateFormatSuggestions = (items: any[], source: string): any[] => {
    if (!Array.isArray(items)) return [];
    const expectedWords = getFormatWordSequence(source);
    const expectedImages = getImagePlaceholderSequence(source);
    const sameSequence = (a: string[], b: string[]) =>
        a.length === b.length && a.every((word, index) => word === b[index]);

    return items.filter((item: any) => {
        if (!item || typeof item !== 'object') return false;
        const original = typeof item.originalSnippet === 'string' ? item.originalSnippet : '';
        const suggested = typeof item.suggestedSnippet === 'string' ? item.suggestedSnippet : '';
        const explanation = typeof item.explanation === 'string' ? item.explanation : '';
        if (!original.trim() || !suggested.trim() || !explanation.trim()) return false;
        if (original.trim() === suggested.trim()) return false;
        if (!sameSequence(getFormatWordSequence(original), expectedWords)) return false;
        if (!sameSequence(getFormatWordSequence(suggested), expectedWords)) return false;
        if (!sameSequence(getImagePlaceholderSequence(original), expectedImages)) return false;
        if (!sameSequence(getImagePlaceholderSequence(suggested), expectedImages)) return false;
        return true;
    });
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
        // TAKARÍTÁS (2026-11-07, kódelemzés): a korábbi KÉT if-ág (simple és
        // complex) teljesen azonos volt — összevonva. A viselkedés SZÁNDÉKOS:
        // ha a felhasználó textModel/defaultTextModel-t állított be (⭐ gomb),
        // az elsőbbséget élvezi a getBestModelForTask előtt — ez 2026-11-01-i
        // felhasználói kérés volt (a ⭐ választás nem lépett életbe). NE módosítsd
        // anélkül, hogy ezt a szándékot felülírnád!
        if (settings.textModel || settings.defaultTextModel) {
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
        // JAVÍTÁS (2026-11-02, Prompt mód opció): A useEditorAsBasis határozza meg,
        // hogy a szerkesztő tartalom (params.contextText) bekerül-e a promptba.
        // - Ha params.contextText jelen van (szerkesztő-alapú mód): az AI a
        //   meglévő tartalmat folytatja/bővíti. A contextText-et lecsökkentjük
        //   az utolsó 8000 karakterre, hogy ne lépje túl a context window-t.
        // - Ha params.contextText undefined (izolált mód): az AI csak a megadott
        //   prompt alapján generál nulláról.
        const editorContext = params.contextText && typeof params.contextText === 'string' && params.contextText.trim().length > 0
            ? params.contextText.trim().substring(Math.max(0, params.contextText.length - 8000))
            : '';
        const contextBlock = editorContext
            ? `\n\nFOLYTATÁS/BŐVÍTÉS ALAPJA (a szerkesztőben lévő tartalom utolsó része):\n"""${editorContext}"""\n\nA fenti szöveg alapján folytasd vagy bővítsd a tartalmat a megadott témával/stílussal. Őrizd meg a hangnemet, stílust és a szereplőket.`
            : '';
        userPromptBase = `TASK: Generate a story. GENRE: ${params.genre}. STYLE: ${params.style}. TOPIC: "${params.prompt || 'Freestyle'}".${contextBlock}${customInstructionText}`;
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
            // JAVÍTÁS (2026-11-01, Pollinations nem működik): A korábbi kód KÉT
            // különböző végpontot használt (text.pollinations.ai/openai/v1/...
            // és gen.pollinations.ai/v1/...), és OpenAI JSON választ várt
            // (choices[0].message.content). A Pollinations API azonban a Gemini
            // változat specifikációja szerint:
            //   - Végpont: POST https://text.pollinations.ai/  (NEM /openai/v1/...)
            //   - Válasz: NYERS SZÖVEG (res.text()), NEM OpenAI JSON
            //   - seed paraméter a cache-busting-hoz
            // MOSTANTÓL az egységes callPollinations() helper-t használjuk, ami
            // a megfelelő végpontot hívja és nyers szövegként adja vissza a választ.
            const polliKey = getRawApiKey('pollinations');
            const polliResult = await callPollinations({
                model: stripProviderPrefix(modelId),
                messages: [
                    { role: 'system', content: currentContext },
                    { role: 'user', content: userPromptBase }
                ],
                temperature: strategy.temperature,
                apiKey: polliKey,
                signal,
            });
            // Hibakezelés: ha a hívás nem sikerült (429/4xx/5xx), 429 vagy más
            // hibát dobunk, hogy a runWithFallback modellt váltson vagy backoff-oljon.
            if (!polliResult.ok) {
                const errText = polliResult.errorText || polliResult.text || '';
                if (polliResult.status === 429 || isPollinationsRateLimitText(errText) || errText.toLowerCase().includes('rate limit')) {
                    throw new Error(`429 Pollinations rate limit (POST ${polliResult.status}): ${errText.substring(0, 150)}`);
                }
                throw new Error(`Pollinations API hiba (${polliResult.status}): ${errText.substring(0, 150)}`);
            }
            accumulatedContent = polliResult.text || "";
            // JAVÍTÁS (2026-11-01, "várj 45mp" hiba): a Pollinations "soft rate
            // limit" esetén HTTP 200-at ad, de a válasz tartalma maga a rate
            // limit üzenet. Ha accumulatedContent rate limit üzenet, 429 hibát dobunk.
            if (isPollinationsRateLimitStrict(accumulatedContent) || isPollinationsRateLimitText(accumulatedContent)) {
                logger.warn(`[Pollinations] Soft rate limit érzékelve (HTTP 200, de content = rate limit üzenet): "${accumulatedContent.substring(0, 150)}"`, "AIText");
                throw new Error(`429 Pollinations rate limit (soft, HTTP 200 content): ${accumulatedContent.substring(0, 120)}`);
            }
            // Ha a válasz JSON formátumban jön (egyes Pollinations végpontok így
            // adnak választ), kinyerjük a content mezőt. Ha nyers szöveg, úgy hagyjuk.
            const trimmed = accumulatedContent.trim();
            if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
                try {
                    const jsonData = JSON.parse(trimmed);
                    const choice = jsonData.choices?.[0];
                    const contentText = choice?.message?.content || "";
                    const reasoningText = choice?.message?.reasoning || "";
                    if (contentText) {
                        accumulatedContent = contentText;
                    } else if (reasoningText) {
                        accumulatedContent = reasoningText;
                    }
                } catch { /* nem JSON — nyers szövegként hagyjuk */ }
            }
        } else {
            // HIBA JAVÍTÁS (2026-11-01, /undefined URL): ugyanaz a védelem, mint a
            // getAIEditSuggestions-ben — ha a provider 'unknown', a baseUrl undefined
            // lenne, és a fetch "undefined/chat/completions"-re menne → 404.
            let genProviderId = providerId;
            let baseUrl = PROVIDER_BASE_URLS[providerId];
            if (!baseUrl) {
                // TASK-5: Egyéni szolgáltatók (custom-<id>) baseUrl-jének kikeresése.
                // Ha a providerId "custom-..." formátumú, a PROVIDER_BASE_URLS nem
                // tartalmazza az URL-t — próbáljuk meg a localStorage.custom_providers
                // tömbből kikeresni a getCustomProviderBaseUrl segédfüggvénnyel.
                // Ha találunk egyéni baseUrl-t, azt használjuk (az OpenAI-kompatibilis
                // hívás ugyanúgy ${baseUrl}/chat/completions lesz).
                const customBaseUrl = getCustomProviderBaseUrl(providerId);
                if (customBaseUrl) {
                    baseUrl = customBaseUrl;
                } else if (modelId.includes('/')) {
                    // "gyártó/modell" formátum → OpenRouter
                    genProviderId = 'openrouter';
                    baseUrl = PROVIDER_BASE_URLS.openrouter;
                    logger.warn(`[AIText] Ismeretlen provider ("${providerId}") a "${modelId}" modellhez — OpenRouterként kezeljük.`, "AIText");
                } else {
                    throw new Error(`ISMERETLEN SZOLGÁLTATÓ: A "${modelId}" modell provider-e nem határozható meg. Frissítsd a modelllistát vagy válassz másik modellt.`);
                }
            }
            const apiKey = getRawApiKey(genProviderId);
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
            // HIBA JAVÍTÁS (2026-11-01): res.ok ellenőrzés — korábban res.json()
            // futott hibás válaszon is, ami értelmezhetetlen "üres válasz" hibát
            // adott. Most a HTTP hibakód és a szerver hibaüzenete kerül a logba.
            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                const errMsg = errData?.error?.message || res.statusText || 'ismeretlen hiba';
                throw new Error(`API hiba (${res.status}) [${genProviderId}/${stripProviderPrefix(modelId)}]: ${errMsg}`);
            }
            const data = await res.json();
            accumulatedContent = data.choices?.[0]?.message?.content || "";
            // HIBA JAVÍTÁS (2026-11-01): reasoning modelleknél a content lehet null,
            // a válasz a reasoning mezőben — biztonsági kinyerés.
            if (!accumulatedContent && data.choices?.[0]?.message?.reasoning) {
                accumulatedContent = data.choices[0].message.reasoning;
            }
        }

        // --- POLLINATIONS RATE LIMIT DETECTION (2026-11-01, "várj 45mp" hiba) ---
        // HIBA: A Pollinations API néha HTTP 200-at ad vissza, de a `content`
        // mező a rate limit üzenetet tartalmazza (pl. "Rate limit exceeded.
        // Please wait 45 seconds before your next request."). Ez a "soft rate
        // limit" minta — az API elfogadja a kérést (200), de a válasz tartalma
        // maga a hibaüzenet. Korábban ez "sikeres" válaszként jutott el a
        // felhasználóhoz, aki folyton a "várj 45 másodpercet" üzenetet látta.
        //
        // MOST: ha az accumulatedContent rate limit üzenet, 429 hibát dobunk,
        // amit a runWithFallback 429-ként kezel (modell váltás + backoff).
        // A strict ellenőrzés (regex) specifikusabb — a "Rate limit exceeded.
        // Please wait N seconds" mintát keresi. A laza ellenőrzés általánosabb
        // mintákat is felismer (rövid szövegek esetén).
        if (isPollinationsRateLimitStrict(accumulatedContent) || isPollinationsRateLimitText(accumulatedContent)) {
            logger.warn(`[Pollinations] Soft rate limit érzékelve (HTTP 200, de content = rate limit üzenet): "${accumulatedContent.substring(0, 150)}"`, "AIText");
            throw new Error(`429 Pollinations rate limit (soft, HTTP 200 content): ${accumulatedContent.substring(0, 120)}`);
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
        // JAVÍTÁS (2026-11-01, Gemini specifikáció): A nehéz média tartalmat
        // (SVG, audio, video, iframe, Base64) könnyű leíró címkékre cseréljük,
        // mielőtt a szöveg az AI-hoz kerül. A protectImages már kezeli a képeket,
        // de a replaceNonTextWithPlaceholders kiegészíti a többi média típussal.
        // Ez csökkenti a token fogyasztást és megakadályozza, hogy a modell a
        // média tartalmat próbálja értelmezni.
        const mediaPlaceholdered = replaceNonTextWithPlaceholders(protectedHtml);

        // JAVÍTÁS (2026-11-04, formázó színezés/képek engedélyezése): A format
        // és proofread módoknál a HTML formázást (style, span, b, i, img, stb.)
        // MEG KELL TARTANI, mert a formázó célja pont a HTML módosítása — ha a
        // felhasználó színezést vagy képet kér, a formázónak látnia kell a
        // meglévő HTML struktúrát, és módosítania kell tudnia. A simplifyHtmlForAI
        // túl agresszív (kicsomagolja a span/b/i tageket, eltávolítja a style
        // attribútumot) — a format/proofread módoknál ez NEM jó.
        //
        // MEGOLDÁS: format és proofread módoknál CSAK a HTML megjegyzéseket és
        // script/style tageket távolítjuk el (ezek valóban zavaróak), de a
        // többi HTML-t MEGTARTJUK (style, span, b, i, img, class, stb.). Így a
        // formázó látja a meglévő formázást és módosíthatja — beleértve a
        // színezést és a képeket, ha a felhasználó egyedi utasításban kéri.
        //
        // A fix/expand/continue módoknál továbbra is a simplifyHtmlForAI-t
        // használjuk (ott a modell csak a szöveget módosítja, a HTML formázás
        // nem lényeges).
        let normalizedInput: string;
        if (mode === 'format' || mode === 'proofread') {
            // Format/proofread: HTML megjegyzések + script/style eltávolítása,
            // de a formázó HTML megtartása.
            const tempDiv = document.createElement('div');
            tempDiv.innerHTML = mediaPlaceholdered;
            // HTML megjegyzések eltávolítása (TreeWalker).
            try {
                const walker = document.createTreeWalker(tempDiv, NodeFilter.SHOW_COMMENT);
                const commentNodes: Comment[] = [];
                while (walker.nextNode()) commentNodes.push(walker.currentNode as Comment);
                commentNodes.forEach(c => c.remove());
            } catch {}
            // Script/style/noscript tagek eltávolítása.
            tempDiv.querySelectorAll('script, style, noscript').forEach(el => el.remove());
            normalizedInput = normalizeInput(tempDiv.innerHTML);
        } else {
            // fix/expand/continue: teljes simplifyHtmlForAI (HTML tagek kicsomagolva).
            normalizedInput = normalizeInput(simplifyHtmlForAI(mediaPlaceholdered));
        }
        const targetModelId = resolveModel(settings?.forcedModel, (mode === 'proofread' || mode === 'format') ? 'simple' : 'complex');
        const modelConfig = getModelConfig(targetModelId) as ReturnType<typeof getModelConfig> & { providerId?: string; contextOutline?: boolean };
        // TÍPUSJAVÍTÁS (2026-11-07): a getModelConfig visszatérési típusa csak a
        // hangolási mezőket tartalmazza, de a Modell Kezelő által mentett extra
        // mezők (providerId, contextOutline) futásidőben szintén rajta vannak az
        // objektumon (ai_model_settings localStorage-ből terítődnek be) — a fenti
        // típusbővítés ezt jelzi a fordítónak.

        // ═══ Task L1 + C1 (2026-11-06) ═════════════════════════════════
        // L1: helyi modell azonnali folytatása sikeres válasz után.
        // C1: vázlat-kontextus a kisebb csomagoknak (ha a modellnél be van
        // kapcsolva a "Vázlat-kontextus" a Modell Kezelőben).
        const isLocalTargetModel = targetModelId.startsWith('local:') || modelConfig.providerId === 'local';
        let storyOutline: StoryOutline | null = null;
        if (modelConfig.contextOutline) {
            try {
                // A vázlat gyorsítótárazott (tartalom-hash alapján) — csak az első
                // futásnál készül EGY extra hívással, utána ingyen újrahasznosítható.
                storyOutline = await ensureStoryOutline(
                    'content:' + hashContent(textOrHtml),
                    textOrHtml,
                    targetModelId,
                    signal
                );
            } catch (e: any) {
                logger.warn(`[AIText] Vázlat-kontextus generálás sikertelen (${e?.message || e}) — a munka vázlat NÉLKÜL fut`, "AIText");
                // JAVÍTÁS (2026-11-07, kódelemzés): a hiba eddig CSAK a logba
                // íródott — a felhasználó nem tudta, hogy a hosszú szöveg
                // feldolgozása korlátozott kontextussal folyik. Most a meglévő
                // progress-csatornán is jelezzük (átmeneti állapotüzenet,
                // az első csomag üzenete felülírja).
                if (onProgress) {
                    onProgress(0, 0, `⚠️ Vázlat-kontextus generálása sikertelen (${e?.message || e}) — a munka korlátozott kontextussal folytatódik`);
                }
            }
        }
        // Az eddigi (sikeres) csomagok eredményeinek rövid kivonatai —
        // a következő csomagok kontextusához (C1).
        const chunkDigests: string[] = [];

        // JAVÍTÁS (2026-11-01, Pollinations 30mp hiba): A Pollinations rate
        // limit IP-alapú (~5 kérés/perc). Ha a felhasználó Pollinations modellt
        // használ (pl. 'openai', 'mistral', 'llama', 'pollinations:*'), a
        // párhuzamos csomagok azonnal 429-et kapnak. Ezért Pollinations esetén:
        // (1) a párhuzamosságot 1-re csökkentjük (soros feldolgozás);
        // (2) minimális 2 másodperc várakozás a batch-ek között.
        const targetProviderId = inferProviderFromModelId(targetModelId);
        const isPollinationsProvider = targetProviderId === 'pollinations';

        // HIBA JAVÍTÁS (2026-11-01, CSOMAGMÉRET): A felhasználó panasza:
        // "a formázás esetében bármekkora csomagot állítok be, akkor is másként
        // darabolja". OKA: (1) a format mód KÉNYSZERŰEN 3000-re vágta le a
        // csomagméretet (Math.min(chunkSize, 3000)), figyelmen kívül hagyva a
        // felhasználó beállítását; (2) az 50-csomagos limit ÚJRADARABOLTA a
        // szöveget nagyobb csomagokra — szintén a beállítás felülírásával.
        //
        // ÚJ LOGIKA:
        // - KÉZI mód (autoChunkSize = ki): a felhasználó által beállított
        //   csomagméret SZENT ÉS SÉRTHETETLEN — sem format cap, sem újradarabolás
        //   NEM módosíthatja. A rugalmas mondathatár-logika (splitIntoParagraphChunks)
        //   természetesen érvényesül (rövid mondat áthúzása a határon), de a
        //   beállított méret a kiindulópont.
        // - AUTO mód (autoChunkSize = be): intelligens méretezés a modell context
        //   window-jához (legfeljebb 30 000 kar.), format módban a fele (a HTML
        //   kimenet nagyobb, mint a bemenet), és az 50-csomagos limit itt érvényes.
        const isManualChunkMode = globalSettings.autoChunkSize === false;
        let chunkSize: number;
        if (isManualChunkMode) {
            // KÉZI mód: a felhasználó beállítása pontosan így érvényesül.
            chunkSize = globalSettings.aiChunkSize || modelConfig.chunkSize;
        } else {
            // AUTO mód: a modell context window-jához alkalmazkodunk
            // (legfeljebb 30 000 karakter — minőség és válaszidő miatt).
            if (modelConfig.contextWindowChars > 0) {
                chunkSize = Math.min(modelConfig.contextWindowChars, 30000);
            } else {
                chunkSize = modelConfig.chunkSize;
            }
            // Format módban (AUTO módban) a csomagméret fele — a formázott HTML
            // kimenet jóval nagyobb a bemenetnél, a kimenet csonkolásának elkerülésére.
            // (Kézi módban EZ NEM ÉRVÉNYESÜL — a felhasználó dönt!)
            if (mode === 'format') chunkSize = Math.max(Math.floor(chunkSize / 2), 2000);
        }

        const chunks = splitIntoParagraphChunks(normalizedInput, chunkSize);

        // LIMIT: Max 50 csomag a túl hosszú szövegeknél — CSAK AUTO módban!
        // Kézi módban a felhasználó beállítása felülír minden limitet
        // (maximum figyelmeztetünk a naplóban, de NEM darabolunk újra).
        let finalChunks = chunks;
        if (!isManualChunkMode && chunks.length > 50) {
            const newChunkSize = Math.ceil(normalizedInput.length / 48); // Kicsit kevesebb mint 50-re vesszük
            finalChunks = splitIntoParagraphChunks(normalizedInput, newChunkSize);
            logger.warn(`[AIText] Túl sok csomag (${chunks.length}). Újraméretezés: ${newChunkSize} kar. Új csomagszám: ${finalChunks.length}`, "AIText");
        } else if (isManualChunkMode && chunks.length > 50) {
            logger.warn(`[AIText] FIGYELMEZTETÉS: ${chunks.length} csomag készült a kézi csomagmérettel (${chunkSize} kar.). Ez sok API hívást jelenthet, de a beállításod tiszteletben tartva. (Auto mód bekapcsolásával a rendszer optimalizálhat.)`, "AIText");
        }

        logger.info(`[AIText] Bemenet: ${textOrHtml.length} kar (normalizálva: ${normalizedInput.length} kar). Modell: ${targetModelId}. Csomagok: ${finalChunks.length} | Chunk: ${chunkSize} kar. (${isManualChunkMode ? `KÉZI: ${globalSettings.aiChunkSize}` : 'AUTO'}) | Szálak: ${modelConfig.concurrency} | CtxWindow: ${modelConfig.contextWindowTokens || 'ismeretlen'} tok.`, "AIText");

        // JAVÍTÁS (2026-11-04, teljes tartalom feldolgozásának ellenőrzése):
        // A felhasználó panasza szerint "csak a tartalom fele lett feldolgozva".
        // Ez lehet, ha a splitIntoParagraphChunks túl kevés csomagot hoz létre,
        // vagy ha csomagok tartalma csonka. MOST: ellenőrizzük, hogy a csomagok
        // összhossza megközelítőleg megegyezik-e a normalizedInput hosszával.
        // Ha jelentős eltérés van, figyelmeztetjük a felhasználót és logoljuk
        // a részleteket — ez segít diagnosztizálni a csomagbontási hibákat.
        const totalChunksLength = finalChunks.reduce((sum, c) => sum + c.length, 0);
        const coveragePct = normalizedInput.length > 0 ? Math.round((totalChunksLength / normalizedInput.length) * 100) : 100;
        if (coveragePct < 90) {
            logger.warn(`[AIText] FIGYELMEZTETÉS: A csomagok összhossza (${totalChunksLength} kar.) csak ${coveragePct}%-a a normalizált bemenetnek (${normalizedInput.length} kar.). Lehet, hogy a csomagbontás tartalmat veszít! Csomagok: ${finalChunks.length}, első csomag hossza: ${finalChunks[0]?.length || 0} kar., utolsó: ${finalChunks[finalChunks.length - 1]?.length || 0} kar.`, "AIText");
        } else {
            logger.debug(`[AIText] Csomagolás ellenőrzés: ${finalChunks.length} csomag, összhossz ${totalChunksLength} kar. (bemenet: ${normalizedInput.length} kar., fedezet: ${coveragePct}%).`, "AIText");
        }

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
        const spellingAssistEnabled = (mode === 'fix' || mode === 'proofread');
        const hunspellEnabled = globalSettings.hunspellEnabled === true && spellingAssistEnabled;
        const languageToolEnabled = globalSettings.languageToolEnabled === true && (mode === 'fix' || mode === 'proofread');
        if (languageToolEnabled && !resolveLanguageToolCode(contentLang)) {
            logger.warn(`[AIText] A LanguageTool nem kínál ellenőrzést ehhez a tartalmi nyelvhez: ${contentLang}. A javító modell ettől függetlenül a kézirat nyelvén dolgozik.`, "AIText");
        }

        let totalSuccessful = 0;
        let totalFailed = 0;
        let totalRefused = 0;
        let lastChunkError = '';
        // A `lastStrategyName` és `lastModelId` azért vannak a cikluson KÍVÜL,
        // hogy a batch-ek között is megőrizzük az állapotot — így észleljük,
        // ha a runWithFallback egy modellváltás után új stratégiára vált.
        let lastStrategyName: string | null = null;
        // M21 (2026-11-15): az előző operation-hívás AI_REFUSAL volt-e —
        // csak ez számít valódi megtagadásnak a statisztikában (a stratégia-
        // váltás önmagában lehet üres-válasz retry is).
        let lastErrorWasRefusal = false;
        let lastModelId: string | null = null;
        const totalBatches = Math.ceil(finalChunks.length / (modelConfig.concurrency || 1));

        // Resume logikája: betöltjük a korábbi javaslatokat, ha vannak
        if (resumeState && resumeState.suggestions) {
            allSuggestions = [...resumeState.suggestions];
            completedCount = resumeState.completedCount || 0;
            logger.info(`[RESUME] Folytatás a ${completedCount}. csomagtól...`, "AIText");
        }

        let concurrencyLimit = isPollinationsProvider ? 1 : (modelConfig.concurrency || 1);
        // M22 (LM Playground Android, 2026-11-16): az LM Playground szervere
        // kéréseket EGYMÁS UTÁN, egyszerre EGYET szolgál ki (forráskódból
        // igazolva: "requests are served one at a time"). Ha párhuzamosan
        // küldenénk neki csomagokat, a többlet kérések megaknának/várakoznának.
        // Ezért LM Playground típusnál a szálat 1-re kényszerítjük.
        // M23 (PocketPal AI): a PocketPal szervere egyszerre max. 2 kérést
        // szolgál ki (PR #990; felette 503-at ad). 1 szál biztonságos
        // (modellfrissítés GET-jével együtt is a limit alatt maradunk).
        const isLMPlaygroundServer = targetModelId.startsWith('local:') &&
            globalSettings.localLLMType === 'lmplayground';
        const isPocketPalServer = targetModelId.startsWith('local:') &&
            globalSettings.localLLMType === 'pocketpal';
        if ((isLMPlaygroundServer || isPocketPalServer) && concurrencyLimit > 1) {
            logger.info(`[AIText] ${isLMPlaygroundServer ? 'LM Playground (egyszálas szerver)' : 'PocketPal AI (max 2 párhuzamos kérés)'}: párhuzamos szálak 1-re korlátozva (eredetileg ${concurrencyLimit}).`, "AIText");
            concurrencyLimit = 1;
        }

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
                    // A nyelvi ellenőrzés csomagonként egyszer fut, a modellváltások
                    // előtt. Így nem küldjük el ugyanazt a szöveget minden retry-nál.
                    // Csak fix/proofread módban és csak külön felhasználói engedéllyel.
                    let languageGuidanceContext = '';
                    if (hunspellEnabled && /^(hu|hu-hu|hungarian|magyar|magyar nyelv)$/i.test(String(contentLang || '').trim())) {
                        try {
                            const hunspellGuidance = await getHunspellGuidance(stripHtml(chunk), contentLang, true);
                            if (hunspellGuidance.hints.length > 0) {
                                languageGuidanceContext += `\n\nOPTIONAL HUNSPELL SPELLING CHECK (Hungarian; advisory only):\nThe following words were not found in the Hungarian Hunspell dictionary. They may be valid names, fictional terms, dialect forms or specialized vocabulary. Verify each one in context; do not change a word merely because it is absent from the dictionary. Use a suggestion only when clearly correct:\n${hunspellGuidance.hints.join('\n')}\n`;
                                logger.info(`[AIText] Hunspell: ${hunspellGuidance.hints.length} magyar helyesírási támpont a(z) ${globalIdx + 1}. csomaghoz.`, "AIText");
                            } else {
                                logger.debug(`[AIText] Hunspell: nincs gyanús szó a(z) ${globalIdx + 1}. csomagban.`, "AIText");
                            }
                        } catch (hunspellError: any) {
                            if (signal?.aborted) throw new Error("ABORTED");
                            logger.warn(`[AIText] Hunspell nem érhető el; a modell helyesírási támpont nélkül folytatja: ${hunspellError?.message || hunspellError}`, "AIText");
                        }
                    }
                    if (languageToolEnabled && resolveLanguageToolCode(contentLang)) {
                        try {
                            const languageGuidance = await getLanguageToolGuidance(
                                stripHtml(chunk),
                                contentLang,
                                {
                                    enabled: true,
                                    baseUrl: globalSettings.languageToolBaseUrl,
                                    username: globalSettings.languageToolUsername,
                                    apiKey: globalSettings.languageToolApiKey
                                },
                                signal
                            );
                            if (languageGuidance.hints.length > 0) {
                                languageGuidanceContext = `\n\nOPTIONAL LANGUAGE RULE CHECK (LanguageTool, ${languageGuidance.language}; advisory only):\nThe following are external grammar/spelling diagnostics for this exact chunk. Verify each one against the actual sentence, context, names, dialect and literary voice. Do not apply a suggestion blindly. Use only clearly correct findings:\n${languageGuidance.hints.join('\n')}\n`;
                                logger.info(`[AIText] LanguageTool: ${languageGuidance.hints.length} nyelvi támpont a(z) ${globalIdx + 1}. csomaghoz (${languageGuidance.language}).`, "AIText");
                            } else {
                                logger.debug(`[AIText] LanguageTool: nincs találat a(z) ${globalIdx + 1}. csomagban (${languageGuidance.language}).`, "AIText");
                            }
                        } catch (languageToolError: any) {
                            if (signal?.aborted) throw new Error("ABORTED");
                            logger.warn(`[AIText] LanguageTool nem érhető el; a helyi modell nyelvi támpont nélkül folytatja: ${languageToolError?.message || languageToolError}`, "AIText");
                        }
                    }

                    const result = await runWithFallback(async (modelId, rc) => {
                        if (signal?.aborted) throw new Error("ABORTED");
                        // HIBA JAVÍTÁS (2026-11-01, PROVIDER FELISMERÉS): A korábbi
                        // kód CSAK az inferProviderFromModelId-t használta, ami a
                        // nem regisztrált modell ID-knál 'unknown'-t adott vissza —
                        // így a PROVIDER_BASE_URLS['unknown'] === undefined miatt
                        // "POST /undefined/chat/completions 404" hiba keletkezett!
                        // EZ volt a "teszten működik, de munkát nem végez" hiba
                        // gyökere: a teszt a ModelManager-ből a model.providerId-t
                        // kapja közvetlenül, a szerkesztő AI viszont csak találgatott.
                        //
                        // MOST: először a modell listában keressük (ott a providerId
                        // mindig pontos — ugyanaz a minta, mint a generateBlurb-ben),
                        // és csak utána fut az inferProviderFromModelId fallback.
                        const modelInfo = getAvailableModels().find(m => m.id === modelId);
                        const providerId = modelInfo?.providerId || modelConfig.providerId || inferProviderFromModelId(modelId);
                        if (providerId === 'unknown') {
                            logger.warn(`[AIText] Ismeretlen provider a "${modelId}" modellhez! A modell nem található a listában és a minták sem illeszkednek. Próbáld meg frissíteni a modelllistát (Modell Kezelő → Frissítés).`, "AIText");
                        }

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
                        // Javítás/korrektúra/formázás közben az újrapróbálkozás
                        // nem válthat olyan kreatív stratégiára (pl. Technikai Robot),
                        // amely ellentmond a szerkesztési feladatnak. Ezek a módok
                        // minden próbálkozásnál ugyanazt a szerkesztői kontextust kapják.
                        const isEditorCorrectionMode = mode === 'fix' || mode === 'proofread' || mode === 'format';
                        const strategy = isEditorCorrectionMode
                            ? PROMPT_STRATEGIES[0]
                            : (isMature ? PROMPT_STRATEGIES[rc % PROMPT_STRATEGIES.length] : PROMPT_STRATEGIES[0]);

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
                        // M21 (2026-11-15) PONTOSÍTÁS: a stratégia-váltás önmagában
                        // NEM feltétlen megtagadás — a runWithFallback ÜRES VÁLASZ
                        // vagy TIMEOUT után is stratégiát vált (retryCount++). A
                        // felhasználó jelzése alapján („az online modellek is
                        // gyengék... a Mistral soha nem tagadott meg munkát")
                        // a napló és a statisztika most MEGKÜLÖNBÖZTETI: a
                        // megtagadás kizárólag AI_REFUSAL hiba után számít, a
                        // többi stratégia-váltás „újrapróbálkozás".
                        if (lastStrategyName !== null && strategy.name !== lastStrategyName) {
                            const wasRefusal = lastErrorWasRefusal;
                            if (wasRefusal) {
                                logger.warn(`[AIText] AI megtagadás! Kapu váltás: ${lastStrategyName} → ${strategy.name}`, "AIText");
                                totalRefused++;
                            } else {
                                logger.info(`[AIText] Stratégia váltás (nem megtagadás): ${lastStrategyName} → ${strategy.name} — üres válasz / hiba után újrapróbálkozás`, "AIText");
                            }
                        }
                        lastStrategyName = strategy.name;
                        lastErrorWasRefusal = false;

                        if (isMature && !isEditorCorrectionMode && rc > 0) {
                            logger.system(`[18+ ROTATION] Új stratégia alkalmazása: ${strategy.name}`, "AIText");
                        }

                    // JAVÍTÁS (2026-11-01, Gemini változat specifikációja): A korábbi
                    // angol, egyszerű promptok helyett magyar, strukturáltabb promptokat
                    // használunk, amelyek specifikus szabályokat tartalmaznak (pl. "TILOS
                    // HTML címkéket javasolni", gondolatjeles párbeszéd szabály). Ezek a
                    // promptok jobban illeszkednek a magyar irodalmi szövegekhez és csökkentik
                    // a modell "vádolódását" (prompt instrukciók keverése a válaszba).
                    let taskDescription = "";
                    let strictModeRules = "";
                    let schema = EDIT_SUGGESTION_SCHEMA;

                    if (mode === 'fix') {
                        taskDescription = `EDITING: Identify only justified corrections: spelling, grammar, punctuation, accidental repetition and genuinely awkward or unclear phrasing. Do not synonym-swap or rewrite correct text. Preserve meaning, author voice, literary tone, dialect, names and terminology. Every change must be necessary and minimal.`;
                        strictModeRules = `Use the spelling, grammar, punctuation and dialogue conventions of the CONTENT LANGUAGE (${contentLang}) and its appropriate regional variant. Do not apply Hungarian rules to non-Hungarian text. Only flag concrete, demonstrable errors or clarity problems. Do not invent errors, translate, or alter meaning. originalSnippet must be an exact quote from INPUT TEXT. suggestedSnippet must be a minimal corrected version. Explain the specific change in the UI language (${uiLang}), even when the source text is in another language. If uncertain, omit it.`;
                    } else if (mode === 'proofread') {
                        taskDescription = `STRICT PROOFREADING: Correct only obvious typos, spelling, punctuation and unequivocal grammar errors. Do not alter style, vocabulary, sentence structure or formatting.`;
                        strictModeRules = `Use the spelling, grammar, punctuation and dialogue conventions of the CONTENT LANGUAGE (${contentLang}) and its appropriate regional variant. Do not apply Hungarian rules to non-Hungarian text. Minimal corrections only. No stylistic polish, synonyms, rewriting or subjective preferences. Respect literary phrasing, dialect, names and technical terms. originalSnippet must be exact source text. Explain briefly in the UI language. If no genuine error exists, return no suggestion.`;
                    } else if (mode === 'expand') {
                        taskDescription = `EXPANSION: Enrich the provided passage in the CONTENT LANGUAGE (${contentLang}). Deepen atmosphere, sensory detail and description while preserving the author's voice and narrative direction. Suggest focused sentence- or phrase-level expansions instead of rewriting the entire chunk. Do not invent plot events or characters.`;
                        strictModeRules = `- Add only details supported by the existing passage; do not introduce new plot points, characters, facts or changes in viewpoint.
- Preserve chronology, meaning, names, terminology, dialect and the author's voice.
- Use dialogue punctuation and spelling conventions appropriate to the CONTENT LANGUAGE (${contentLang}); do not impose Hungarian conventions on other languages.
- originalSnippet must be an exact source excerpt. suggestedSnippet must be its expanded replacement.
- Keep HTML and technical placeholders intact. Explanations and category labels must use the UI language (${uiLang}).`;
                    } else if (mode === 'continue') {
                        taskDescription = `CONTINUATION: Continue the existing story in the CONTENT LANGUAGE (${contentLang}), starting directly after the supplied passage. Match its tone, narrative voice, point of view, established characters and facts. Aim for approximately 300–500 words in several complete paragraphs. Use dialogue and punctuation conventions appropriate to the content language. Return only one valid JSON array containing one suggestion object; do not add commentary outside the JSON.`;
                        strictModeRules = `- suggestedSnippet must contain only new continuation text, not a rewrite of the existing passage.
- originalSnippet must quote the final sentence or a short exact ending excerpt as the continuation anchor.
- Do not change any existing story events, characters or facts. Do not add an introduction or closing note to the reader.
- Write the new story content in the CONTENT LANGUAGE (${contentLang}); explanations and category labels must use the UI language (${uiLang}).`;
                    } else if (mode === 'format') {
                        taskDescription = `FORMATTING TASK: Apply typography and HTML structure only: paragraph breaks, heading levels, dialogue punctuation, quotation marks, indentation and scene spacing. Follow the established typographic and dialogue conventions of the CONTENT LANGUAGE (${contentLang}) and its regional variant; do not impose Hungarian dialogue dashes on other languages. Never change, correct, translate, remove or reorder any words. Follow a user-requested styling instruction only when it is explicit.`;
                        strictModeRules = `- This is a formatting task, not a writing or proofreading task.
- Preserve every word, its spelling, punctuation meaning and order exactly. Do not paraphrase, translate, correct grammar or substitute synonyms.
- Allowed changes: HTML paragraph/heading structure, dialogue punctuation according to the content language, quotation-mark typography, indentation and scene spacing. Preserve the established dialogue style when uncertain; do not force Hungarian dialogue dashes.
- Preserve all existing HTML elements and attributes unless an explicit user instruction requests a specific formatting change.
- Preserve every image and every [IMAGE: ...] placeholder exactly, including its position and filename.
- Return one suggestion for the complete input chunk. originalSnippet must be an exact copy of the complete input chunk; suggestedSnippet contains the formatted HTML with the same words in the same order.`;
                    }

                    // HIBA 2 JAVÍTÁS: A hőmérséklet a feladat típusához igazodik.
                    // Format és proofread módoknál alacsony hőmérséklet (determinisztikus),
                    // egyébként a stratégia (strategy.temperature) értéke.
                    const effectiveTemperature =
                        mode === 'format' ? 0.0 :
                        (mode === 'proofread' || mode === 'fix') ? 0.1 :
                        strategy.temperature;

                    const fullSystemInstruction = `
ROLE: Professional editor of literary manuscripts.
Task: ${taskDescription}
Editing language: ${contentLang}. Source text and edited text must remain in this language.
Explanation language: ${uiLang}. Every explanation and user-facing category label MUST be written in the UI language, regardless of the source language.
UI language: ${uiLang}. Explanations and category labels must use the UI language.
OUTPUT: Return ONLY a valid JSON array. No markdown, no preamble, no afterword. If no valid change is needed for the requested task, return [].
STRICT RULES:
${strictModeRules}
- Preserve the author's voice, meaning, style, dialect, names and valid unusual expressions.
- Do not translate or rewrite correct text.
- Preserve image placeholders exactly.
- originalSnippet must be copied verbatim from the input.
- suggestedSnippet must contain the actual requested edit. For proofreading/fix tasks, make only a real, minimal correction; for formatting, preserve every word and change only permitted presentation.
- explanations must be plain text, specific and in the UI language (${uiLang}).
- type/category labels must also use the UI language (${uiLang}).
- If uncertain, do not suggest a change.
`;

                    // JAVÍTÁS (2026-11-01, Gemini specifikáció): Folytonossági puffer
                    // (previousContext / nextContext) a korrektúra és formázás módoknál.
                    // A Gemini változat specifikációja szerint: ha a dokumentum több
                    // darabra van vágva, az éppen szerkesztett szakasz elé a modell
                    // megkapja az előző csomag utolsó 400 karakterét (previousContext)
                    // és a rákövetkező csomag első 250 karakterét (nextContext), hogy a
                    // hangnem, a bekezdéstördelés és a stílus tökéletesen összeérjen.
                    let continuityContext = '';
                    if ((mode === 'proofread' || mode === 'format') && finalChunks.length > 1) {
                        const prevChunk = globalIdx > 0 ? finalChunks[globalIdx - 1] : '';
                        const nextChunk = globalIdx < finalChunks.length - 1 ? finalChunks[globalIdx + 1] : '';
                        const previousContext = prevChunk ? prevChunk.substring(Math.max(0, prevChunk.length - 400)) : '';
                        const nextContext = nextChunk ? nextChunk.substring(0, 250) : '';
                        if (previousContext || nextContext) {
                            continuityContext = `\n\nFOLYTONOSSÁGI KONTEXTUS (nem szerkesztendő, csak tájékoztató):\nELŐZŐ CSOMAG VÉGE: """${previousContext}"""\nKÖVETKEZŐ CSOMAG KEZDETE: """${nextContext}"""\n`;
                        }
                    }
                    // JAVÍTÁS (2026-11-01, Gemini specifikáció): continue mód esetén
                    // a legutolsó mondat (horgony) explicit megadása, hogy a modell
                    // pontosan tudja, hová illeszkedik a folytatás.
                    let lastSentenceAnchor = '';
                    if (mode === 'continue') {
                        const sentences = chunk.split(/[.!?…]\s*/).filter(s => s.trim().length > 0);
                        lastSentenceAnchor = sentences.length > 0 ? sentences[sentences.length - 1].trim() : chunk.substring(chunk.length - 200).trim();
                        if (lastSentenceAnchor) {
                            continuityContext = `\n\nLEGUTOLSÓ MONDAT (horgony, ehhez illeszkedik a folytatás): """${lastSentenceAnchor}"""\n`;
                        }
                    }

                    // Task C1: vázlat-kontextus — a korábbi csomagok eredményeinek
                    // kivonatával. Tömör (max ~1400 karakter), hogy a kismodellek
                    // kontextusablakát ne töltse meg.
                    let outlineContext = '';
                    if (storyOutline) {
                        try {
                            outlineContext = '\n\n' + buildContextPreamble(storyOutline, globalIdx, finalChunks.length, chunkDigests.slice(0, globalIdx));
                        } catch { /* a kontextus hiánya nem állíthatja le a munkát */ }
                    }

                    const fullPrompt = `${fullSystemInstruction}\n\n${strategy.context}${continuityContext}${outlineContext}${languageGuidanceContext}\n\nSCHEMA: ${JSON.stringify(schema)}\n\nINPUT TEXT:\n"""${chunk}"""`;
                    // A helyi modellek külön system/user üzenetet kapnak, ezért a
                    // system utasítást nem ismételjük meg a user üzenetben.
                    const localUserPrompt = `${strategy.context}${continuityContext}${outlineContext}${languageGuidanceContext}\n\nSCHEMA: ${JSON.stringify(schema)}\n\nINPUT TEXT:\n\"\"\"${chunk}\"\"\"`;
                    let resultJson: any[] = [];
                    let rawModelResponse = '';
                    // HIBA JAVÍTÁS (2026-11-01): reasoningExhausted flag — akkor
                    // igaz, ha a modell kifogyott a tokenekből (finish_reason: length)
                    // és a content üres volt (a gondolkodás minden tokent elhasznált).
                    let reasoningExhausted = false;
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
                        rawModelResponse = response.text || '';
                        resultJson = extractJson(rawModelResponse);
                    }
 else if (providerId === 'puter') {
                        // Puter API call with explicit model and options
                        // HIBA JAVÍTÁS (2026-11-01, PUTER SZÖVEGKINYERÉS): A Puter
                        // válaszának `message.content` mezője TÖMB is lehet
                        // (content blocks formátum: [{ type: 'text', text: '...' }]).
                        // A korábbi kód ilyenkor objektumot adott tovább az
                        // extractJson-nek, ami "text.replace is not a function"
                        // hibával elszállt. Most biztonságosan nyerjük ki a szöveget
                        // (ugyanaz a logika, mint az aiBase.ts extractPuterText).
                        const resp = await puter.ai.chat(fullPrompt, { model: stripProviderPrefix(modelId) });
                        let puterContent = '';
                        if (typeof resp === 'string') {
                            puterContent = resp;
                        } else {
                            const pc = (resp as any)?.message?.content;
                            if (typeof pc === 'string') {
                                puterContent = pc;
                            } else if (Array.isArray(pc)) {
                                // Content blocks formátum: [{ type: 'text', text: '...' }]
                                const textPart = pc.find((p: any) => p?.type === 'text' && typeof p?.text === 'string');
                                puterContent = textPart ? textPart.text : pc.map((p: any) => typeof p?.text === 'string' ? p.text : '').join('');
                            } else if (pc && typeof pc === 'object') {
                                puterContent = pc.text || pc.content || '';
                            } else {
                                try { puterContent = JSON.stringify(resp); } catch { puterContent = String(resp); }
                            }
                        }
                        rawModelResponse = puterContent || '';
                        resultJson = extractJson(rawModelResponse);
                    } else if (providerId === 'pollinations') {
                        // JAVÍTÁS (2026-11-01, Pollinations nem működik): A korábbi kód a
                        // gen.pollinations.ai/v1/chat/completions végpontot használta, ami
                        // NEM működik megbízhatóan — ez okozta, hogy "a teszt működik, de
                        // a szerkesztés nem". MOSTANTÓL az egységes callPollinations() helper-t
                        // használjuk, ami a text.pollinations.ai/ végpontot hívja (Gemini
                        // specifikáció szerint), és NYERS SZÖVEGként adja vissza a választ.
                        const polliKey = getRawApiKey('pollinations');
                        const polliResult = await callPollinations({
                            model: stripProviderPrefix(modelId),
                            messages: [
                                { role: 'system', content: fullSystemInstruction },
                                { role: 'user', content: fullPrompt }
                            ],
                            temperature: effectiveTemperature,
                            maxTokens: modelConfig.maxTokens,
                            apiKey: polliKey,
                            stop: (modelConfig.stopSequences && Array.isArray(modelConfig.stopSequences) && modelConfig.stopSequences.length > 0)
                                ? modelConfig.stopSequences : undefined,
                            signal,
                        });
                        if (!polliResult.ok) {
                            const errText = polliResult.errorText || polliResult.text || '';
                            if (polliResult.status === 429 || isPollinationsRateLimitText(errText) || errText.toLowerCase().includes('rate limit')) {
                                throw new Error(`429 Pollinations rate limit (POST ${polliResult.status}): ${errText.substring(0, 150)}`);
                            }
                            throw new Error(`Pollinations API hiba (${polliResult.status}): ${errText.substring(0, 150)}`);
                        }
                        let responseText = polliResult.text || "";
                        // Ha a válasz JSON formátumban jön (choices[0].message.content),
                        // kinyerjük a content mezőt. Ha nyers szöveg, úgy hagyjuk.
                        const trimmed = responseText.trim();
                        if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
                            try {
                                const jsonData = JSON.parse(trimmed);
                                const choice = jsonData.choices?.[0];
                                const contentText = choice?.message?.content || "";
                                const reasoningText = choice?.message?.reasoning || "";
                                if (contentText) {
                                    responseText = contentText;
                                } else if (reasoningText) {
                                    responseText = ''; // a reasoning nem végső válasz
                                }
                            } catch { /* nem JSON — nyers szövegként hagyjuk */ }
                        }
                        // JAVÍTÁS (2026-11-01, "várj 45mp" hiba): soft rate limit detekció.
                        // A Pollinations HTTP 200-at adhat a rate limit üzenettel a content-ben.
                        if (isPollinationsRateLimitStrict(responseText) || isPollinationsRateLimitText(responseText)) {
                            throw new Error(`429 Pollinations rate limit (soft, HTTP 200 content): ${(responseText || '').substring(0, 120)}`);
                        }
                        rawModelResponse = responseText || '';
                        resultJson = extractJson(rawModelResponse);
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
                        // JAVÍTÁS (2026-11-05): Helyi modellek lassabbak, nagyobb
                        // timeout szükséges. Task L1 (2026-11-06): a válaszvárakozás
                        // ÁLLÍTHATÓ (localLLMResponseTimeout, 30–3600 mp = max 1 óra),
                        // alap 300 mp — a gyenge gépen futó helyi modelleknek.
                        const isNightShiftLocal = globalSettings.nightShiftEnabled === true;
                        // HIBA JAVÍTÁS (2026-11-15, naplóelemzés): thinking/reasoning
                        // helyi modelleknél az alap 300 mp nem elég (a gondolkodás is
                        // idő) — ha a felhasználó nem állított be kifejezetten
                        // timeoutot, thinking jelű modellnél az alap 900 mp.
                        const defaultLocalTimeoutSec = /thinking|reasoning|heretic/i.test(modelId) ? 900 : 300;
                        // Provider-ID alapján is azonosítjuk a helyi modellt: a ModelManager
                        // által regisztrált helyi modellek ID-ja nem mindig tartalmaz
                        // "local:" prefixet. Ezek is a helyi, hosszabb timeoutot kapják.
                        const isActuallyLocal = providerId === 'local' || modelConfig.providerId === 'local' || modelId.startsWith('local:');
                        const localTimeout = (isNightShiftLocal || isActuallyLocal)
                            ? (globalSettings.localLLMResponseTimeout || defaultLocalTimeoutSec)
                            : (globalSettings.modelResponseTimeout || 60);
                        // M21 (2026-11-15): az időkorlát NEM signal (a signal a
                        // response body-ra is hatna → levágná a lassú streamet),
                        // hanem timeoutMs paraméter: a callLocalLLM a fetch
                        // Promise-versenyén alkalmazza; a stream-et inaktivitási
                        // óra védi. A signal CSAK a Stop (külső megszakítás).
                        const localReply = await callLocalLLM({
                            baseUrl,
                            model: cleanModel,
                            messages: [
                                { role: 'system', content: fullSystemInstruction },
                                { role: 'user', content: localUserPrompt }
                            ],
                            temperature: effectiveTemperature,
                            maxTokens: modelConfig.maxTokens,
                            signal,
                            timeoutMs: localTimeout * 1000
                        });
                        rawModelResponse = localReply || '';
                        resultJson = extractJson(rawModelResponse);
                    } else {
                        // HIBA JAVÍTÁS (2026-11-01, /undefined URL): Ha a providerId
                        // 'unknown' (nem regisztrált modell), a PROVIDER_BASE_URLS
                        // lookup undefined-et adott, és a fetch a relatív
                        // "undefined/chat/completions" URL-re ment → 404. Ez volt az
                        // egyik oka annak, hogy "a teszten működik, de munkát nem végez".
                        //
                        // MOST: (1) Ha a modell ID tartalmaz "/"-t (pl. "openrouter/free",
                        // "microsoft/phi-4"), az OpenRouter formátum — openrouter
                        // baseURL-t és API kulcsot használunk. (2) Egyébként világos
                        // hibát dobunk, hogy a fallback rendszer a következő modellre
                        // válthasson érthető okkal.
                        let effectiveProviderId = providerId;
                        let baseUrl = PROVIDER_BASE_URLS[providerId];
                        if (!baseUrl) {
                            // TASK-5: Egyéni szolgáltatók baseUrl-jének kikeresése.
                            // Az aiBase.ts-hez hasonlóan: ha a providerId "custom-..."
                            // formátumú, próbáljuk a localStorage.custom_providers
                            // tömbből kikeresni a getCustomProviderBaseUrl segédfüggvénnyel.
                            const customBaseUrl = getCustomProviderBaseUrl(providerId);
                            if (customBaseUrl) {
                                baseUrl = customBaseUrl;
                            } else if (modelId.includes('/')) {
                                effectiveProviderId = 'openrouter';
                                baseUrl = PROVIDER_BASE_URLS.openrouter;
                                logger.warn(`[AIText] Ismeretlen provider ("${providerId}") a "${modelId}" modellhez — az ID formátuma ("gyártó/modell") alapján OpenRouterként kezeljük. Ha ez hibás, frissítsd a modelllistát!`, "AIText");
                            } else {
                                throw new Error(`ISMERETLEN SZOLGÁLTATÓ: A "${modelId}" modell provider-e nem határozható meg. A modell nem érhető el API híváshoz. Megoldás: frissítsd a modelllistát (Modell Kezelő → 🔄), vagy válassz másik modellt.`);
                            }
                        }
                        const apiKey = getRawApiKey(effectiveProviderId);
                        const headers: Record<string, string> = { 
                            'Authorization': `Bearer ${apiKey}`, 
                            'Content-Type': 'application/json' 
                        };

                        if (effectiveProviderId === 'openrouter') {
                            headers['HTTP-Referer'] = window.location.origin;
                            headers['X-Title'] = 'Story Alive Studio';
                        }

                        // HIBA 6 JAVÍTÁS: Egységes JSON kérés a user üzenetben is.
                        // HIBA JAVÍTÁS (2026-10-04): Timeout signal hozzáadása —
                        // ha a modell nem válaszol a megadott időn belül
                        // (modelResponseTimeout, alapértelmezett 60 mp), a fetch
                        // megszakítódik és a catch blokk lefut, így újrapróbálkozás /
                        // stratégia váltás / modell váltás történhet.
                        // JAVÍTÁS (2026-11-05): Éjjeli műszak esetén 300mp (5 perc)
                        // timeout — a lassúbb modellek és a nagyobb csomagok miatt.
                        const isNightShiftOpenAI = globalSettings.nightShiftEnabled === true;
                        const openaiTimeout = isNightShiftOpenAI ? 300 : (globalSettings.modelResponseTimeout || 60);
                        const timeoutSignal = createSignalWithTimeout(signal, openaiTimeout);
                        // HIBA JAVÍTÁS (2026-10-23): A `reasoning: { effort: "low" }`
                        // paraméter 404-es hibát okozott az OpenRouter API-n (nem támogatja).
                        // Visszaállítva: nem küldünk reasoning paramétert.
                        // Helyette a `max_tokens` növelésével próbáljuk biztosítani, hogy
                        // a reasoning modellek is kapjanak elég tokenet a válaszra.
                        // A modelConfig.maxTokens alapértelmezetten 4096, de a reasoning
                        // modellek (pl. OpenRouter free) ennél többet igényelnek.
                        // HIBA JAVÍTÁS (2026-11-01): 8000-ről 16000-re emelve.
                        // A reasoning modellek (pl. nvidia/nemotron-*) a gondolkodási
                        // tokeneket is a max_tokens keretből fogyasztják — 8000 token
                        // alatt a modell minden tokenjét a GONDOLKODÁSRA használja
                        // egy összetett szerkesztési feladatnál (JSON válasz egy
                        // 30000 kar. csomaghoz), és nem marad token a válaszra.
                        // Ez okozta a "content üres, reasoning mezőből kinyerés
                        // (finish_reason: length)" + "Nem érkezett javaslat" hibát.
                        const effectiveMaxTokens = Math.max(modelConfig.maxTokens || 4096, 16000);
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
                                // A reasoning belső gondolatmenet, nem végső JSON-válasz.
                                // Ha nincs content, hagyjuk üresen és engedjük a fallbacket.
                                reasoningExhausted = true;
                            }
                            rawModelResponse = responseText || '';
                            resultJson = extractJson(rawModelResponse);
                        } else {
                            throw new Error(`API error: ${res.status}`);
                        }
                    }
                    if (Array.isArray(resultJson) && resultJson.length === 0 &&
                        (mode === 'proofread' || mode === 'fix' || mode === 'format') &&
                        isExplicitEmptySuggestionArray(rawModelResponse)) {
                        return []; // csak a valódi JSON [] jelent „nincs javítanivalót”
                    } else if (Array.isArray(resultJson) && resultJson.length > 0) {
                        logger.info(`[AIText] SIKER: ${globalIdx + 1}. csomag kész (${resultJson.length} javaslat). Típusok: ${[...new Set(resultJson.map((r: any) => r.type))].join(', ')}`, "AIText");
                    } else {
                        // HIBA JAVÍTÁS (2026-11-01): Ha a modell kifogyott a
                        // tokenekből (finish_reason: length), egyértelmű hibaüzenetet
                        // adunk — a "Nem érkezett javaslat" túl homályos volt.
                        // A reasoningExhausted flaget az OpenAI kompatibilis ág
                        // állítja be, amikor a reasoning mező a gondolkodási
                        // szöveget tartalmazza (nem a JSON választ).
                        if (reasoningExhausted) {
                            throw new Error(`INVALID_AI_OUTPUT: A modell kifogyott a tokenekből (reasoning modell): a gondolkodás minden tokent elhasznált, a JSON válasz nem készült el. Megoldás: (1) kisebb csomagméret, (2) nem-reasoning modell, (3) nagyobb max_tokens a modell beállításokban.`);
                        }
                        // JAVÍTÁS (2026-11-02, "nem végzett semmit pedig a teszt
                        // sikeres volt"): Korábban a kód CSAK logolta, hogy "Nem
                        // érkezett javaslat", és visszatért üres tömbbel — a hívó
                        // kód (batchResults.forEach) ezt "sikeres" csomagnak tekintette
                        // (mert nem volt hiba). A felhasználó így látta, hogy a teszt
                        // sikeres (1 rövid kérésre volt válasz), de a szerkesztés "nem
                        // végzett semmit" (a nagy csomagra üres válasz jött, de a kód
                        // nem jelezte hibaként).
                        //
                        // MOST: ha a resultJson üres (0 javaslat) és nem reasoning
                        // kimerülés, HIBÁT dobunk, amit a runWithFallback elkap. Így
                        // a rendszer újrapróbálkozik (esetleg kisebb csomaggal, másik
                        // stratégiával), vagy modellt vált. Ha minden retry sikertelen,
                        // a felhasználó érthető hibaüzenetet kap ahelyett, hogy
                        // csendben "nem végez semmit".
                        const inputLen = chunk.length;
                        const responseEmpty = !resultJson || resultJson.length === 0;
                        logger.warn(`[AIText] ${globalIdx + 1}. csomag: Nem érkezett javaslat (modell: ${modelId}, csomagméret: ${inputLen} kar.). Hibát dobunk a runWithFallback-nek.`, "AIText");
                        throw new Error(
                            `INVALID_AI_OUTPUT: A modell (${modelId}) nem adott érvényes javaslatlistát a ${inputLen} karakteres csomagra. ` +
                            `Lehetséges okok: (1) a csomag túl nagy a modell számára (${inputLen} kar.), ` +
                            `(2) a modell nem értette a JSON formátum utasítást, ` +
                            `(3) a modell üres tömbbel ([] ) válaszolt (nincs javítanivaló). ` +
                            `Megoldás: (1) kisebb csomagméret, (2) másik modell, (3) próbáld újra.`
                        );
                    }

                    // A technikailag sikeres válasz még lehet használhatatlan:
                    // például a modell visszamásolja az eredetit. Validáljunk MÉG
                    // a runWithFallback belsejében, hogy ilyen esetben másik modell
                    // is próbálkozhasson, ne csak a későbbi UI-szűrés dobja el.
                    if (Array.isArray(resultJson) && resultJson.length > 0) {
                        const checkedSuggestions = mode === 'format'
                            ? validateFormatSuggestions(resultJson, chunk)
                            : validateEditSuggestions(resultJson, chunk, mode);
                        if (checkedSuggestions.length === 0) {
                            throw new Error(`INVALID_AI_OUTPUT: A modell (${modelId}) választ adott, de egyetlen használható ${mode} javaslat sem maradt a validálás után.`);
                        }
                        resultJson = checkedSuggestions;
                    }

                    // Task C1: a sikeres csomag eredményének RÖVID kivonata —
                    // a következő csomagok vázlat-kontextusába kerül ("eddig mi történt").
                    if (storyOutline) {
                        try {
                            const digest = resultJson
                                .slice(0, 2)
                                .map((r: any) => ((r?.suggestedSnippet || r?.explanation || '') + '')
                                    .replace(/<[^>]*>/g, ' ')
                                    .replace(/\s+/g, ' ')
                                    .trim()
                                    .substring(0, 140))
                                .filter(Boolean)
                                .join(' / ');
                            if (digest) chunkDigests[globalIdx] = digest;
                        } catch { /* a kivonat készítése nem állíthatja le a munkát */ }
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
                    if (result && Array.isArray(result)) {
                        // A valódi [] a korrektúra/fix érvényes "nincs javítanivaló"
                        // eredménye, nem sikertelen modellhívás.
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
                    lastChunkError = errMsg;
                    if (errMsg.includes("ABORTED")) {
                        throw e;
                    }
                    // M21: jegyezzük meg, hogy AI-megtagadás volt-e — a
                    // stratégia-váltás statisztikája ezt használja (különben
                    // minden üres-válasz retry-t is 'megtagadásnak' könyveltünk).
                    lastErrorWasRefusal = errMsg.includes("AI_REFUSAL");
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
            // JAVÍTÁS (2026-11-07, kódelemzés + tsc): a batchResults.forEach-ben
            // a 'chunk' változó NEM volt hatókörben (csak a fenti batch.map-ben
            // létezett) → ReferenceError, ha a continue-fallback ág valaha futott.
            // Most a forEach indexéből visszanyerjük az eredeti csomagszöveget.
            batchResults.forEach((chunkRes, resIdx) => {
                const chunk = batch[resIdx] || '';
                if (!chunkRes) return; // Skip skipped chunks

                // JAVÍTÁS (2026-11-01, Gemini specifikáció): Ha a modell elfelejti a
                // JSON tömböt és sima szöveggel válaszol (continue mód), a formatContinuationSnippet
                // fallback-ként bekezdésekre bontja és beilleszthető javaslattá alakítja.
                // Ez a folytatás módra vonatkozik, ahol a modell gyakran a JSON formátum helyett
                // közvetlenül a folytatás szövegét adja vissza.
                if (!Array.isArray(chunkRes) || chunkRes.length === 0) {
                    // Ha a chunkRes nem tömb (pl. nyers szöveg), és a mód 'continue',
                    // próbáljuk meg formázni folytatásként.
                    if (mode === 'continue' && typeof chunkRes === 'string' && (chunkRes as string).trim().length > 0) {
                        // A horgony: a chunk utolsó mondata
                        const lastSentence = chunk.split(/[.!?…]\s*/).filter(s => s.trim().length > 0).pop() || chunk.substring(chunk.length - 200);
                        const fallback = formatContinuationSnippet(chunkRes as unknown as string, lastSentence);
                        if (fallback) {
                            const suggestion: AIFixSuggestion = {
                                ...fallback,
                                id: Math.random().toString(36).substr(2, 9),
                                suggestedSnippet: restoreImages(applySafiRule(fallback.suggestedSnippet || ""), imageMap),
                                originalSnippet: restoreImages(fallback.originalSnippet || "", imageMap),
                                explanation: (fallback.explanation || "AI Suggestion").replace(/<[^>]*>/g, ""),
                                type: (fallback.type || mode) as AIFixSuggestion['type']
                            };
                            allSuggestions.push(suggestion);
                            batchSuggestions.push(suggestion);
                            batchSuccessful++;
                        }
                    }
                    return;
                }

                chunkRes.forEach((item: any) => {
                    // JAVÍTÁS (2026-11-01, Gemini specifikáció): Technika artefaktum
                    // szűrés — ha a modell HTML tag-et vagy JSON szintaxist javasol
                    // (pl. <p>, </span>, "id": "fix-1"), automatikusan eldobja.
                    const validItems = validateEditSuggestions([item], chunk, mode);
                    if (validItems.length === 0) { batchFailed++; return; }
                    item = validItems[0];
                    const suggestedRaw = item.suggestedSnippet || "";
                    const originalRaw = item.originalSnippet || "";

                    // Csak a suggestedSnippet-en ellenőrizzük, mert az originalSnippet
                    // tartalmazhat HTML-t (pl. format mód).
                    if (isTechnicalArtifact(suggestedRaw) && mode !== 'format' && mode !== 'proofread') {
                        logger.warn(`[AIText] Technika artefaktum eldobva: "${suggestedRaw.substring(0, 80)}"`, "AIText");
                        batchFailed++;
                        return;
                    }

                    // JAVÍTÁS (2026-11-01): cleanRawTextSnippet alkalmazása a suggestedSnippet-re
                    // és originalSnippet-re — vezérlőkarakterek, markdown kódblokkok,
                    // AI csevegő bevezetők/záró megjegyzések levágása.
                    const cleanedSuggested = (mode === 'format' || mode === 'proofread')
                        ? suggestedRaw  // format/proofread módban megtartjuk a HTML-t
                        : cleanRawTextSnippet(suggestedRaw);
                    const cleanedOriginal = cleanRawTextSnippet(originalRaw);

                    // JAVÍTÁS (2026-11-05, angol fordítások kiszűrése): A Llama 3 8b Lexi
                    // (és más kismodellek) néha ANGOLRA FORDÍTJÁK a magyar szöveget a
                    // javítás helyett (pl. "„hardwer”" → "a 'hardware'", vagy "A robotlány
                    // letérdelt..." → "The robot girl knelt..."). Ezek a javaslatok
                    // értéktelenek — a felhasználó MAGYAR szöveget szerkeszt, nem fordítást
                    // kér. MOST: nyelv-ellenőrzés — ha a suggestedSnippet túlnyomórészt
                    // angol, a javaslatot eldobjuk.
                    //
                    // A nyelv-ellenőrzés heurisztikus: megszámoljuk a magyar specifikus
                    // karaktereket (á, é, í, ó, ö, ő, ú, ü, ű) és tipikus magyar szavakat
                    // (és, hogy, nem, volt, van, lesz, este, most, itt), és összehasonlítjuk
                    // a tipikus angol szavakkal (the, and, was, is, are, that, with, for).
                    // Ha az angol szavak aránya magasabb, mint a magyar, a javaslat angol.
                    if (mode !== 'format') {
                        const hungarianMarkers = (cleanedOriginal.match(/[áéíóöőúüű]/gi) || []).length;
                        const hungarianWords = (cleanedOriginal.toLowerCase().match(/\b(és|hogy|nem|volt|van|lesz|este|most|itt|igen|nagy|vagy|még|csak|meg)\b/g) || []).length;
                        const hungarianScore = hungarianMarkers + hungarianWords * 2;
                        const englishWords = (cleanedSuggested.toLowerCase().match(/\b(the|and|was|is|are|that|with|for|not|but|his|her|from|they|this|have|will|your)\b/g) || []).length;
                        const hungarianMarkersInSuggested = (cleanedSuggested.match(/[áéíóöőúüű]/gi) || []).length;
                        const hungarianWordsInSuggested = (cleanedSuggested.toLowerCase().match(/\b(és|hogy|nem|volt|van|lesz|este|most|itt|igen|nagy|vagy|még|csak|meg)\b/g) || []).length;
                        const hungarianScoreInSuggested = hungarianMarkersInSuggested + hungarianWordsInSuggested * 2;
                        // Ha az EREDETI szöveg magyar (hungarianScore > 5), de a JAVASOLT
                        // szöveg angol (hungarianScoreInSuggested < englishWords * 2),
                        // a modell fordított — eldobjuk.
                        if (hungarianScore > 5 && hungarianScoreInSuggested < englishWords * 2 && englishWords >= 3) {
                            logger.warn(`[AIText] Angol fordítás javaslat eldobva: original="${cleanedOriginal.substring(0, 50)}..." → suggested="${cleanedSuggested.substring(0, 50)}..."`, "AIText");
                            return; // Értéktelen javaslat — a modell fordított a javítás helyett
                        }
                    }

                    // JAVÍTÁS (2026-11-04, felesleges javaslatok szűrése): A felhasználó
                    // panasza szerint a Mistral (és más) modellek a prompt finomhangolás
                    // ellenére is "Szükségtelen a javítás", "Nyelvtanilag helyes" típusú
                    // javaslatokat adnak vissza, ahol a suggestedSnippet megegyezik az
                    // originalSnippet-tel. Bár a tokenek már elmentek, legalább a
                    // felesleges javaslatok ne jelenjenek meg a felhasználónak.
                    //
                    // CSAK fix és proofread módoknál szűrünk — expand/continue módoknál
                    // a suggestedSnippet mindig tartalmaz új tartalmat, ott a hasonlóság
                    // nem jelenti a feleslegességet.
                    if ((mode === 'fix' || mode === 'proofread') && cleanedSuggested && cleanedOriginal) {
                        // Normalizált összehasonlítás: whitespace, íráselemek, kisbetűsítés.
                        // Ez elkapja azokat az eseteket, ahol a modell csak whitespace-t
                        // vagy íráselemet változtatott, de a tartalom azonos.
                        const normalizeForCompare = (s: string) => s
                            .replace(/\s+/g, ' ')
                            .replace(/["'""'']/g, '"')
                            .replace(/[–—]/g, '-')
                            .trim()
                            .toLowerCase();
                        const normalizedSuggested = normalizeForCompare(cleanedSuggested);
                        const normalizedOriginal = normalizeForCompare(cleanedOriginal);
                        // Ha a normalizált suggested megegyezik az original-lel, a javaslat
                        // felesleges (nincs tényleges változás).
                        if (normalizedSuggested === normalizedOriginal) {
                            logger.debug(`[AIText] Felesleges javaslat eldobva (nincs tényleges változás): original="${cleanedOriginal.substring(0, 60)}..."`, "AIText");
                            return; // Nem adjuk hozzá a javaslatot, de batchFailed sem — nem hiba, csak felesleges
                        }
                        // JAVÍTÁS (2026-11-04): Szűrjük az "explanation" mezőben lévő
                        // "helyes", "nincs hiba", "szükségtelen" típusú javaslatokat is.
                        // Ha az explanation ilyen, és a suggested megegyezik az original-lel,
                        // az is felesleges.
                        const explanation = (item.explanation || '').toLowerCase();
                        const isNoChangeExplanation = (
                            explanation.includes('helyes') ||
                            explanation.includes('nincs hiba') ||
                            explanation.includes('nincs szükség') ||
                            explanation.includes('szükségtelen') ||
                            explanation.includes('nincs módosítás') ||
                            explanation.includes('megfelelő') ||
                            explanation.includes('correct') ||
                            explanation.includes('no change') ||
                            explanation.includes('no need')
                        );
                        if (isNoChangeExplanation) {
                            logger.debug(`[AIText] Felesleges javaslat eldobva (explanation: "${(item.explanation || '').substring(0, 60)}..."): original="${cleanedOriginal.substring(0, 60)}..."`, "AIText");
                            return;
                        }
                    }

                    const suggestion: AIFixSuggestion = {
                        ...item,
                        id: Math.random().toString(36).substr(2, 9),
                        suggestedSnippet: restoreImages(applySafiRule(cleanedSuggested || ""), imageMap),
                        originalSnippet: restoreImages(cleanedOriginal || "", imageMap),
                        explanation: cleanRawTextSnippet((item.explanation || "AI Suggestion").replace(/<[^>]*>/g, "")),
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
            // JAVÍTÁS (2026-11-01, Pollinations 30mp hiba): Pollinations esetén
            // minimális 2 másodperc várakozás a batch-ek között, hogy a rate
            // limit ne merüljön ki (a Pollinations rate limit IP-alapú ~5
            // kérés/perc, és a csomagok egymás utáni gyors kérése azonnal 429-et
            // kapna). Ez jelentősen csökkenti a "várj 30 másodpercet" hibát.
            let throttleDelay = (modelConfig.delay || 0) * 1000;
            if (isPollinationsProvider) {
                throttleDelay = Math.max(throttleDelay, 2000);
            }
            // ═══ Task L1 (2026-11-06): SIKERES VÁLASZ UTÁN AZONNALI FOLYTATÁS ═══
            // Ha a beállítás be van kapcsolva (Beállítások → "Sikeres válasz után
            // azonnali folytatás") és a modell HELYI, akkor a sikeres batch után
            // NEM várjuk le a beállított szünetet — a következő feladat AZONNAL megy.
            // Sikertelen batch után a szünet továbbra is érvényes (hogy a modell
            // magához térjen / a rate limit regenerálódjon).
            if (isLocalTargetModel && globalSettings.localLLMFastForward === true && batchSuccessful > 0) {
                if (throttleDelay > 0) {
                    logger.debug(`[AIText] Fast-forward: sikeres batch — a ${Math.round(throttleDelay / 1000)}mp szünet kihagyva (azonnali folytatás)`, "AIText");
                }
                throttleDelay = 0;
            }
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

        // Ha minden csomag hibával végződött, az AI nem "nem talált hibát":
        // a művelet nem sikerült. A valódi [] válaszokat fent sikeresnek számoljuk.
        if (!signal?.aborted && totalProcessed > 0 && totalSuccessful === 0 && allSuggestions.length === 0) {
            throw new Error(
                `AI_EDIT_ALL_CHUNKS_FAILED: Az AI-segéd egyik szövegcsomagot sem tudta feldolgozni. ` +
                `Modell: ${targetModelId}. Utolsó hiba: ${lastChunkError || 'ismeretlen hiba'}`
            );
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
