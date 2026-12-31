// No longer using @google/genai SDK due to instability and potential version mismatches
// // import { GoogleGenAI } from "@google/genai";
// // import { HarmCategory, HarmBlockThreshold, SafetySetting } from "@google/genai";


import { ALL_STATIC_MODELS } from './staticRegistry';
import { ProviderSettings, ModelCapability, LocalLLMType, LocalLLMModel, LocalLLMTestResult } from "../../types";
import { logger } from '../loggerService';
import { PROVIDER_BASE_URLS, formatModelName, isPollinationsRateLimitText, isPollinationsRateLimitStrict, callPollinations, fetchPollinationsModels, inferModelTask, googleImageRoute, extractGoogleImageDataUrl, puterTxt2ImgModelCandidates, extractPuterImageUrl } from './aiConstants.ts';
import { getPuter } from './puterLoader.ts';
import { runWithFallback, sessionFailedModels, providerCircuitBreaker } from './aiFallback.ts';
import { normalizeModelText } from './responseNormalization';
import { raceWithTimeout, extractPuterText, normalizePuterError } from './aiUtils';
import { ProviderError, createEmptyResponseError, isRefusalResponse } from './providerError';
import {
    isThinkingModelId,
    readAssistantParts,
    requireFinalContent,
    createTruncatedResponseError,
    describeFinishReason,
    isTruncatedFinishReason,
    isLocalEndpointUrl,
    withLocalNoThink,
    localThinkingRequestFields,
    resolveLocalMaxTokens
} from './responseFinish';
// TASK-5: Egyéni szolgáltatók (custom OpenAI-kompatibilis végpontok) támogatása.
// A customProviders.ts modul tartalmazza a localStorage olvasást/írást és a
// baseUrl / apiKey / models kikeresését egy custom-<id> alapján.
import {
    getCustomProviders,
    getCustomProviderById,
    getCustomProviderBaseUrl,
    getCustomProviderApiKey
} from './customProviders.ts';

// --- Provider inference: modell ID alapján meghatározza a szolgáltatót ---
export const inferProviderFromModelId = (modelId: string): string => {
    if (!modelId || modelId === 'auto') return 'google';
    if (modelId.startsWith('local:')) return 'local';
    if (modelId === 'ox-alpha') return 'tokenra';

    // 0. A felhasználó választásakor regisztrált szolgáltató minden mást
    // megelőz: ugyanaz az azonosító több szolgáltatónál is létezhet
    // (pl. Pollinations "openai/..." és OpenRouter), és a lista első
    // egyezése determinisztikusan rossz szolgáltatót adna.
    try {
        const regMap = JSON.parse(localStorage.getItem('model_provider_map') || '{}');
        if (regMap[modelId]) return regMap[modelId];
    } catch { }

    // 1. Az ALL_STATIC_MODELS listából próbáljuk meghatározni
    const found = ALL_STATIC_MODELS.find(m => m.id === modelId);
    if (found?.providerId) return found.providerId;

    // 2. Dinamikusan regisztrált modellek (fetchProviderModels eredménye)
    const dynamic = dynamicModels.find(m => m.id === modelId);
    if (dynamic?.providerId) return dynamic.providerId;

    // TASK-5: Egyéni szolgáltatók (custom-<id>) ellenőrzése.
    // Két esetet kell lefedni:
    //   (a) A modell ID tartalmaz "custom-<id>:" prefixet, pl. "custom-1793:gpt-4o".
    //       Ilyenkor a prefix (":" előtti rész) maga a custom-provider ID.
    //   (b) A modell ID megegyezik egy custom-provider "models" tömbjének valamely
    //       elemével — ekkor azt a szolgáltatót adjuk vissza.
    // Ezt MIELŐTT a pattern-matching ágakhoz érünk végezzük el, hogy a custom
    // modellek ne essenek bele az "openai" / "google" stb. mintákba.
    if (modelId.startsWith('custom-') && modelId.includes(':')) {
        // (a) prefix alapján
        const customId = modelId.split(':')[0];
        if (getCustomProviderById(customId)) return customId;
    }
    // (b) models tömb alapján — végignézzük az összes custom providert.
    for (const cp of getCustomProviders()) {
        if (cp.models.includes(modelId)) return cp.id;
    }

    // 3. localStorage-ból az utoljára mentett provider modell hozzárendelés
    try {
        const map = JSON.parse(localStorage.getItem('model_provider_map') || '{}');
        if (map[modelId]) return map[modelId];
    } catch { }

    // 4. Google-specifikus minták (legelőször, hogy ne konfliktuáljon)
    if (modelId.startsWith('gemini') || modelId.startsWith('models/gemini') ||
        modelId.startsWith('imagen') || modelId.startsWith('models/imagen') ||
        modelId.startsWith('gemma') || modelId.startsWith('models/gemma') ||
        modelId.startsWith('veo') || modelId.startsWith('models/veo') ||
        modelId.startsWith('med-gemini')) return 'google';

    // 5. Mistral-specifikus minták (API-ból jövő modellek pl: ministral-3b-2512)
    if (modelId.startsWith('mistral') || modelId.startsWith('ministral') ||
        modelId.startsWith('codestral') || modelId.startsWith('pixtral') ||
        modelId.startsWith('open-mistral') || modelId.startsWith('open-mixtral') ||
        modelId.startsWith('magistral') || modelId.startsWith('mixtral')) return 'mistral';

    // 6. DeepSeek-specifikus minták
    if (modelId.startsWith('deepseek') || modelId.startsWith('deep-seek')) return 'deepseek';

    // 7. Grok-specifikus minták
    if (modelId.startsWith('grok')) return 'grok';

    // 8. OpenAI-specifikus minták
    if (modelId.startsWith('gpt-') || modelId.startsWith('o1-') || modelId.startsWith('o3-') ||
        modelId.startsWith('o4-') || modelId.startsWith('dall-e') || modelId.startsWith('text-embedding-ada')) return 'openai';

    // 9. Qwen/Alibaba minták
    if (modelId.startsWith('qwen') || modelId.startsWith('qwq')) return 'qwen';

    // 10. GLM/Zhipu minták
    if (modelId.startsWith('glm') || modelId.startsWith('chatglm')) return 'glm';

    // 11. Kimi/Moonshot minták
    if (modelId.startsWith('kimi') || modelId.startsWith('moonshot')) return 'kimi';

    // 12. Claude/Anthropic minták (Puter-en keresztül)
    if (modelId.startsWith('claude')) return 'puter';

    // 12b. Helyi modell (Local LLM) — explicit "local:" prefixszel.
    //      A felhasználó beírhatja "local:llama3.1" formában is, vagy a
    //      getLocalLLMModels() által regisztrált modellek ID-ja is ezt
    //      adja vissza. A providerId 'local', amit a getAIResponse külön
    //      ág kezel (callLocalLLM-on keresztül).
    if (modelId.startsWith('local:')) return 'local';

    // 13. Llama/Meta minták (Puter-en keresztül ha nincs prefix)
    if (modelId.startsWith('meta-llama') || modelId === 'llama') return 'puter';

    // 15. Pollinations specifikus (pl: flux)
    if (modelId.toLowerCase().includes('flux') || modelId.toLowerCase().includes('turbo') || 
        modelId === 'unity' || modelId === 'midjourney') return 'pollinations';

    // TAKARÍTÁS (2026-11-07, kódelemzés): a korábbi "16. Mistral-specifikus
    // minták" ág (mistral/pixtral prefix) HALOTT kód volt — az 5. ág (fentebb,
    // a teljes mistral-család) minden esetben korábban illeszkedik rá. Törölve,
    // hogy ne vigyen félre új provider hozzáadásakor.

    // HIBA JAVÍTÁS (2026-10-28): A modell ID lehet "provider:model" formátumú
    // (pl. "openrouter:openrouter/free", "openrouter:poolside/laguna-s-2.1:free").
    // Ilyenkor a prefix (provider) alapján határozzuk meg a providert.
    // A felhasználó panasza szerint az "openrouter:openrouter/free" modell
    // 404-es hibát kapott, mert az inferProviderFromModelId "unknown"-t adott
    // vissza, és a kód az OpenRouter API-t hívta az "openrouter:openrouter/free"
    // modell ID-val — ami nem érvényes modell az OpenRouter API-n.
    //
    // MEGOLDÁS: ha a modell ID tartalmaz ":", a prefix alapján határozunk:
    // - "openrouter:" → openrouter (a modell ID a ":" utáni rész: "openrouter/free")
    // - "mistral:" → mistral
    // - "putter:" → puter
    // - "pollinations:" → pollinations
    // - "local:" → local (már kezelve fentebb)
    // - "google:" → google
    if (modelId.includes(':') && !modelId.startsWith('local:')) {
        const prefix = modelId.split(':')[0].toLowerCase();
        if (prefix === 'openrouter') return 'openrouter';
        if (prefix === 'tokenra') return 'tokenra';
        if (prefix === 'mistral') return 'mistral';
        if (prefix === 'puter') return 'puter';
        if (prefix === 'pollinations') return 'pollinations';
        if (prefix === 'google') return 'google';
        if (prefix === 'deepseek') return 'deepseek';
        if (prefix === 'grok') return 'grok';
        if (prefix === 'openai') return 'openai';
        if (prefix === 'huggingface') return 'huggingface';
        // Ismeretlen prefix — próbáljuk a teljes ID-t a fenti minták alapján
    }

    // HIBA JAVÍTÁS (2026-11-01): A "gyártó/modell" formátumú ID-k (pl. "openrouter/free",
    // "microsoft/phi-4", "meta-llama/llama-3.1-8b") az OpenRouter névkonvencióját
    // követik. Ha egy ilyen ID sem a statikus listában, sem a dinamikus listában,
    // sem a localStorage térképen nincs, az OpenRouter a legvalószínűbb provider.
    // Korábban ezek 'unknown'-t kaptak, ami a "/undefined/chat/completions" 404
    // hibához vezetett ("a teszten működik, de munkát nem végez").
    if (modelId.includes('/') && !modelId.startsWith('local:')) {
        return 'openrouter';
    }

    // Alapértelmezett: unknown (NE 'google', mert akkor a fallback Gemini-t hív, ha ismeretlen a külső modell)
    return 'unknown';
};

/**
 * HIBA JAVÍTÁS (2026-10-28): A modell ID gyakran "provider:model" formátumú
 * (pl. "openrouter:openrouter/free", "openrouter:poolside/laguna-s-2.1:free",
 * "mistral:ministral-3b-latest"). Az API hívásoknál a provider prefixet
 * el kell távolítani — az OpenRouter API-nak "openrouter/free" kell, nem
 * "openrouter:openrouter/free".
 *
 * Ez a függvény eltávolítja a provider prefixet a modell ID-ból:
 * - "openrouter:openrouter/free" → "openrouter/free"
 * - "mistral:ministral-3b-latest" → "ministral-3b-latest"
 * - "google:gemini-2.0-flash" → "gemini-2.0-flash"
 * - "models/gemini-2.0-flash" → "gemini-2.0-flash" (már kezelve volt)
 * - "local:llama3.1" → "llama3.1" (a local ág már kezeli)
 * - "openrouter/free" (nincs prefix) → "openrouter/free" (változatlan)
 *
 * A Puter modell ID-k (pl. "gpt-4o-mini", "claude-3-haiku") NEM kapnak
 * prefixet, ezért ezeken nem változtatunk.
 *
 * @param modelId A modell ID (lehet provider:model formátumú)
 * @returns A modell ID provider prefix nélkül
 */
export const stripProviderPrefix = (modelId: string): string => {
    if (!modelId) return modelId;
    // Eltávolítjuk a "models/" prefixet (ha van)
    let result = modelId.replace(/^models\//, '');
    // TASK-5: Egyéni szolgáltató prefix (custom-<id>:modelId) eltávolítása.
    // Pl. "custom-1793000000000:gpt-4o" → "gpt-4o".
    // Ezt még az ismert provider prefixek ELŐTT végezzük, mert a custom ID-k
    // nem szerepelnek a fix PROVIDER_PREFIXES listában.
    if (result.toLowerCase().startsWith('custom-') && result.includes(':')) {
        result = result.substring(result.indexOf(':') + 1);
    }
    // Eltávolítjuk a provider prefixet (ha van)
    // Ismert provider prefixek: openrouter:, mistral:, puter:, pollinations:,
    // google:, deepseek:, grok:, openai:, huggingface:
    const PROVIDER_PREFIXES = ['local:', 'openrouter:', 'tokenra:', 'mistral:', 'puter:', 'pollinations:',
        'google:', 'deepseek:', 'grok:', 'openai:', 'huggingface:', 'qwen:', 'glm:', 'kimi:'];
    for (const prefix of PROVIDER_PREFIXES) {
        if (result.toLowerCase().startsWith(prefix)) {
            result = result.substring(prefix.length);
            break;
        }
    }
    return result;
};

// Modell <-> provider összerendelést mentjük a localStorage-ba letöltött modelleknél
export const registerModelProvider = (modelId: string, providerId: string, options?: { onlyIfAbsent?: boolean }) => {
    try {
        const map = JSON.parse(localStorage.getItem('model_provider_map') || '{}');
        // Lista-frissítés nem írhatja felül a felhasználó kifejezett
        // választását (különben a Pollinations-választás OpenRouterre
        // csúszna át a következő frissítéskor).
        if (options?.onlyIfAbsent && map[modelId]) return;
        map[modelId] = providerId;
        localStorage.setItem('model_provider_map', JSON.stringify(map));
    } catch { }
};

// Dinamikus modell lista tároló
let dynamicModels: ModelCapability[] = [];
// Megjegyzés: a `sessionFailedModels` mostantól az aiFallback.ts-ből van importálva
// (Map alapú, TTL-lel), így a getBestModelForTask és a runWithFallback UGYANAZT a
// feketelistát látja. Korábban két független Set volt, ami miatt a runWithFallback
// által tiltott modelleket a getBestModelForTask nem látta.
let isModelListStale = false;
let modelFetchError: string | null = null;

// Globális változók a rendszer állapotának követéséhez
let isAIProcessingGlobal = false;
let currentAIRequestId = 0;

export const setAIProcessingStatus = (status: boolean) => {
    isAIProcessingGlobal = status;
    if (status) {
        currentAIRequestId++;
    }
};

export const getAIProcessingStatus = () => isAIProcessingGlobal;
export const getAICurrentRequestId = () => currentAIRequestId;

export const resetSessionBlacklist = () => {
    logger.system("Munkamenet tiltólista és provider-áramkörök törlése.", "GeminiBase");
    sessionFailedModels.clear();
    // 4. javítási kör: a 401/403 miatt nyitott provider-áramköröket is
    // alaphelyzetbe állítjuk (pl. a felhasználó időközben kijavította a kulcsot).
    providerCircuitBreaker.reset();
};

export const getModelFetchStatus = () => ({ isStale: isModelListStale, error: modelFetchError });

export const getModelConfig = (modelId: string) => {
    const id = modelId.toLowerCase();
    
    // Alapértelmezett értékek típus alapján
    const isOnePointFive = id.includes('1.5');
    const isFlash = id.includes('flash') || id.includes('lite') || /(^|[-_/])mini([-_/]|$)/.test(id); // ministral nem mini
    const isPro = id.includes('pro') || id.includes('large') || id.includes('o1') || id.includes('sonnet');
    
    let defaultChunkSize = 4000;
    if (isOnePointFive) defaultChunkSize = 12000;
    else if (isFlash && id.includes('2.0')) defaultChunkSize = 16000;
    else if (isFlash) defaultChunkSize = 8000;
    else if (isPro) defaultChunkSize = 10000;
    else if (id.includes('llama')) defaultChunkSize = 6000;

    // Betöltjük a modell-specifikus mentett beállításokat
    let saved: any = {};
    try {
        const settings = JSON.parse(localStorage.getItem('ai_model_settings') || '{}');
        // Keresünk modelId vagy provider:modelId alapján
        saved = Object.entries(settings).find(([key]) => key.endsWith(`:${modelId}`) || key === modelId)?.[1] || {};
    } catch(e) {}

    const providerSettings = getProviderSettings();

    // HIBA 1 JAVÍTÁS: Modell context window kinyerése, ha elérhető.
    // Ez alapján az autoChunkSize=true mód pontosabban tud alkalmazkodni.
    // HIBA JAVÍTÁS (2026-10-28): stripProviderPrefix — a provider prefix
    // eltávolítása (pl. "openrouter:openrouter/free" → "openrouter/free").
    const normalizedModelId = stripProviderPrefix(modelId);
    const modelCapability = getAvailableModels().find(m =>
        m.id === normalizedModelId || m.id === modelId ||
        m.id === `models/${normalizedModelId}`
    );
    const contextWindowTokens = modelCapability?.contextWindow || 0;
    // Heurisztikus token→karakter konverzió: magyar szövegre ~3 karakter/token (konzervatív).
    // A context window 50%-át hagyjuk az inputnak (a többi a rendszerprompt, kimenet, stb.).
    const contextWindowChars = contextWindowTokens > 0
        ? Math.floor(contextWindowTokens * 3 * 0.5)
        : 0;

    return {
        chunkSize: saved.chunkSize || providerSettings.aiChunkSize || defaultChunkSize,
        concurrency: saved.concurrency || (isFlash ? 3 : 1),
        maxTokens: saved.maxTokens || providerSettings.maxTokens || 4096,
        delay: saved.delay || providerSettings.textGenerationDelay || 0.5,
        temperature: saved.temperature || providerSettings.temperature || 0.7,
        stopSequences: saved.stopSequences ? saved.stopSequences.split(',').map((s:string) => s.trim()) : undefined,
        // HIBA 1: context window info az adaptív chunk méretezéshez
        contextWindowTokens,
        contextWindowChars
    };
};

/**
 * Elmenti egy sikeres futás után az alkalmazott értékeket a modellhez, 
 * ha még nem voltak egyedi beállításai.
 */
export const recordModelSuccess = (modelId: string, stats: { chunkSize: number, concurrency: number }) => {
    try {
        const settings = JSON.parse(localStorage.getItem('ai_model_settings') || '{}');
        const providerId = inferProviderFromModelId(modelId);
        const key = `${providerId}:${modelId}`;
        
        const existing = settings[key] || {};
        
        // USER REQUEST: Mindig mentsük el a sikeres paramétereket, ne csak ha hiányoznak
        settings[key] = {
            ...existing,
            chunkSize: stats.chunkSize,
            concurrency: stats.concurrency,
            _lastSuccess: Date.now()
        };
        localStorage.setItem('ai_model_settings', JSON.stringify(settings));
        logger.debug(`Modell sikermérő frissítve: ${modelId} (${stats.chunkSize} kar., ${stats.concurrency} szál)`, "AIBase");
    } catch(e) {}
};

export const getAvailableModels = (): ModelCapability[] => {
    const modelMap = new Map<string, ModelCapability>();

    const addModelToMap = (m: ModelCapability) => {
        if (!m || !m.id) return;
        // KRITIKUS FIX: Egységesítsük az ID-kat (legyen prefix nélküli belsőleg)
        const normalizedId = m.id.replace(/^models\//, '').trim();
        const key = `${m.providerId.toLowerCase()}:${normalizedId.toLowerCase()}`;
        const existing = modelMap.get(key);
        if (!existing || (!existing.displayName && m.displayName)) {
            modelMap.set(key, { ...m, id: normalizedId, displayName: m.displayName || normalizedId });
        }
    };

    // HIBA #1 javítás: Ha egy szolgáltatóhoz VAN dinamikus modell lista
    // (a refreshAvailableModels() frissítette), akkor annak a szolgáltatónak
    // a statikus (beégetett) listáját ELREJTJÜK, mert az elavult lehet.
    // Így a felhasználó csak a ténylegesen létező modelleket látja.
    // Ha nincs dinamikus adat (pl. nincs API kulcs), a statikus lista érvényesül.
    const dynamicProviders = new Set(
        dynamicModels.map(m => (m.providerId || '').toLowerCase())
    );

    // TASK 15: A Pollinations STATIKUS text modelleket ("openai", "mistral",
    // "llama") MINDIG tartsuk meg a visszaadott listaban, meg akkor is, ha a
    // dinamikus Pollinations modellek be vannak toltve. A dinamikus lista
    // főleg image/video modelleket tartalmaz ("community/..." formatum), amik
    // NEM mukodnek a text.pollinations.ai API-val — ezek hasznalhatatlanok
    // szövegkesziteshez, ezert a statikus text modelleket meg kell orizni.
    const POLLINATIONS_STATIC_TEXT_IDS = new Set(['openai', 'mistral', 'llama']);
    // B2 (2026-11-08): a statikus KÉPMODELLEKET (flux, turbo, alias) is mindig
    // megtartjuk — az élő lista kiegészíti, de a jól ismert belépési pontokat
    // (és a meglévő felhasználói kiválasztásokat) nem szűrhetjük ki.
    const POLLINATIONS_STATIC_IMAGE_IDS = new Set(['flux', 'turbo', 'pollinations-image']);

    ALL_STATIC_MODELS
        .filter(m => {
            // Ha a provider-hez van dinamikus modell, a statikus lista el van rejtve
            // — KIVEVE a Pollinations statikus text modelleket (TASK 15) és a
            // statikus képmodelleket (B2: flux/turbo mindig elérhető belépési pont).
            if (dynamicProviders.has((m.providerId || '').toLowerCase())) {
                const pid = (m.providerId || '').toLowerCase();
                if (pid === 'pollinations' &&
                    (POLLINATIONS_STATIC_TEXT_IDS.has(m.id) || POLLINATIONS_STATIC_IMAGE_IDS.has(m.id))) {
                    // Pollinations statikus text- vagy képmodell — MINDIG tartsuk meg.
                    return true;
                }
                return false;
            }
            return true;
        })
        .forEach(addModelToMap);
    dynamicModels.forEach(addModelToMap);

    // TASK-5: Egyéni szolgáltatók (custom providers) modelljeinek regisztrálása.
    // Minden custom provider "models" tömbjében szereplő modell ID-t felvesszük
    // a modell-térképbe, és regisztráljuk a model_provider_map-ben, hogy az
    // inferProviderFromModelId később megtalálja őket.
    try {
        for (const cp of getCustomProviders()) {
            for (const modelId of cp.models) {
                if (!modelId || typeof modelId !== 'string') continue;
                const normalizedId = modelId.replace(/^models\//, '').trim();
                if (!normalizedId) continue;
                const cap: ModelCapability = {
                    id: normalizedId,
                    displayName: normalizedId,
                    description: 'Egyéni szolgáltató modell',
                    providerId: cp.id,
                    isPro: false,
                    isThinking: false,
                    isFast: true,
                    isImagen: false,
                    isVeo: false,
                    isTTS: false,
                    type: '📝',
                    cost: '🔑',
                    testTask: 'text',
                    contextWindow: 0,
                    usageSnippet: '',
                    bestFor: 'Egyéni'
                };
                addModelToMap(cap);
                // Regisztráljuk a model_provider_map-ben is, hogy a későbbi
                // inferProviderFromModelId hívások (a localStorage map ágból)
                // is megtalálják a custom providerhez tartozó modellt.
                registerModelProvider(normalizedId, cp.id);
            }
        }
    } catch (e) {
        // Ha a custom providers olvasása elbukik, ne omoljon össze a lista.
        logger.warn(`[getAvailableModels] Egyéni szolgáltatók betöltése sikertelen: ${(e as any)?.message || e}`, "AIBase");
    }

    // HIBA #6 javítás: Ha a `freeModelsOnly` be van kapcsolva, csak az
    // ingyenes modelleket (cost === '🆓') adjuk vissza.
    let result = Array.from(modelMap.values());
    try {
        const settings = getProviderSettings();
        if (settings?.freeModelsOnly === true) {
            result = result.filter(m => m.cost === '🆓');
        }
    } catch (e) {
        // Ha a settings olvasása elbukik, ne szűrjünk — inkább több modellt mutassunk.
    }

    return result.sort((a, b) => {
        if (a.providerId !== b.providerId) return a.providerId.localeCompare(b.providerId);
        return (a.displayName || a.id).localeCompare(b.displayName || b.id);
    });
};

// A „Kulcs használatban” naplóbejegyzés szolgáltatónként/forrásonként/
// maszkolt kulcsonként csak EGYSZER menjen ki munkamenetenként.
// JAVÍTÁS (2026-12-15, Too many re-renders): a getRawApiKey getter, amit a
// Beállítások render közben is hív (maskedKeyHint, 14 szolgáltató). Ha minden
// olvasás naplóz, a logger értesíti a feliratkozott SettingsModule-t
// (setLogs), az újrarenderel, újra olvas, újra naplóz — végtelen hurok,
// amit a logger 100 ms-os dedupja sem fogott meg, mert a 14 különböző
// üzenet körbe-körbe megkerülte az „utolsó üzenet” emlékezetet.
const loggedKeyUsage = new Set<string>();

/** Modellkeresés a felhasználó által választott szolgáltató előnyben
 * részesítésével: azonos azonosítónál nem az ábécé szerint első
 * szolgáltató példánya nyer, hanem a választáskor regisztrált. */
export const findModelInfo = (modelId: string): ModelCapability | undefined => {
    const all = getAvailableModels().filter(m => m.id === modelId);
    if (all.length <= 1) return all[0];
    try {
        const map = JSON.parse(localStorage.getItem('model_provider_map') || '{}');
        const preferred = all.find(m => m.providerId === map[modelId]);
        if (preferred) return preferred;
    } catch { }
    return all[0];
};

export const getProviderApiBaseUrl = (providerId: string): string =>
    providerId === 'tokenra' ? '/api/tokenra' : (PROVIDER_BASE_URLS[providerId] || '');

export const getRawApiKey = (providerId: string = 'google'): string | null => {
    // HELYI MODELLEK (Local LLM) nem igényelnek API kulcsot — a helyi
    // szerver (Ollama / LM Studio / GPT4All) a localhost-on fut, és
    // alapértelmezés szerint nincs hitelesítés. Visszaadunk egy dummy
    // értéket, hogy a meglévő "if (!key) return ..." ellenőrzések
    // (pl. testConnection-ben) NE bukjanak el feleslegesen.
    if (providerId === 'local') {
        return 'local-no-key-required';
    }
    // TokenRa-kulcsot soha nem adunk vissza a böngészőnek; csak proxy-jelzőt.
    if (providerId === 'tokenra') {
        return localStorage.getItem('api_key_tokenra') === 'local-proxy' ? 'local-proxy' : null;
    }

    let key: string | null = null;
    let source = "nincs";

    const storedKey = localStorage.getItem(`api_key_${providerId}`);
    if (storedKey && storedKey.trim().length > 0) {
        key = storedKey.trim();
        source = "localStorage";
    } else {
        try {
            const settings = JSON.parse(localStorage.getItem('provider_settings') || '{}');
            const fieldMapping: Record<string, string> = {
                google: 'googleApiKey', openai: 'openaiApiKey', deepseek: 'deepseekApiKey',
                grok: 'grokApiKey', mistral: 'mistralApiKey', openrouter: 'openRouterApiKey',
                huggingface: 'huggingFaceToken', puter: 'puterApiKey', qwen: 'qwenApiKey',
                glm: 'glmApiKey', kimi: 'kimiApiKey', together: 'togetherApiKey'
            };
            const field = fieldMapping[providerId];
            if (field && settings[field] && settings[field].trim().length > 0) {
                key = settings[field].trim();
                source = "provider_settings";
            }
        } catch (e) { }
    }

    // TASK-5: Egyéni szolgáltatók (custom-<id>) API kulcsának kikeresése.
    // A custom provider-ek nem szerepelnek a fenti fieldMapping-ben, és a
    // localStorage.api_key_custom-... kulcsot sem használjuk — helyette a
    // localStorage.custom_providers tömbben van eltárolva az apiKey mező.
    // Ha a providerId "custom-..." formátumú, megpróbáljuk onnan kikeresni.
    // Megjegyzés: egy nyílt szervernél lehet, hogy nincs apiKey — ebben az
    // esetben visszaadunk egy dummy értéket, hogy a testConnection-ben lévő
    // "if (!key)" ellenőrzés NE bukjon el feleslegesen (a hitelesítés nélküli
    // végpontok elfogadják a Bearer <dummy> headert is, vagy figyelmen kívül
    // hagyják).
    if (!key && providerId.startsWith('custom-')) {
        const customKey = getCustomProviderApiKey(providerId);
        if (customKey) {
            key = customKey;
            source = "custom_providers";
        } else {
            // Nyílt szerver (nincs API kulcs) — dummy érték, hogy a testConnection
            // "if (!key) return 'Hiányzó API kulcs'" ág NE fusson le.
            key = 'custom-no-key-required';
            source = "custom_providers (nyílt szerver)";
        }
    }

    // Environment credentials are server-only. Never expose a server env key to the browser bundle.
    if (!key && typeof window === 'undefined' && typeof process !== 'undefined' && process.env) {
        if (providerId === 'google' && (process.env.GEMINI_API_KEY || (process.env as any).VITE_GEMINI_API_KEY)) {
            key = (process.env.GEMINI_API_KEY || (process.env as any).VITE_GEMINI_API_KEY).trim();
            source = "process.env (Gemini)";
        } else if (process.env.API_KEY) {
            key = process.env.API_KEY.trim();
            source = "process.env (Global)";
        }
    }

    if (key) {
        const maskedKey = key.length > 4 ? `…${key.slice(-4)}` : '[configured]';
        const signature = `${providerId}|${source}|${maskedKey}`;
        if (!loggedKeyUsage.has(signature)) {
            loggedKeyUsage.add(signature);
            logger.info(`[AIBase] Kulcs használatban: ${providerId} (Forrás: ${source}, Kód: ${maskedKey})`, "AIBase");
        }
    }

    return key;
};

export async function refreshTokenraKeyStatus(): Promise<boolean> {
    try {
        const stored = localStorage.getItem('api_key_tokenra');
        // Korábban közvetlenül a böngészőben tárolt kulcs biztonságos migrálása
        // a loopback-only helyi proxyba.
        if (stored === 'local-proxy') return true;
        if (stored && stored !== 'local-proxy') {
            const saveResponse = await fetch('/api/local-provider-key', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ provider: 'tokenra', apiKey: stored })
            });
            if (!saveResponse.ok) return false;
            localStorage.setItem('api_key_tokenra', 'local-proxy');
            return true;
        }
        const response = await fetch('/api/local-provider-key/status', { cache: 'no-store' });
        if (!response.ok) return false;
        const status = await response.json();
        if (status?.tokenraConfigured === true) {
            localStorage.setItem('api_key_tokenra', 'local-proxy');
            return true;
        }
        localStorage.removeItem('api_key_tokenra');
        return false;
    } catch {
        return false;
    }
}

export async function saveTokenraApiKey(apiKey: string): Promise<void> {
    const key = String(apiKey || '').trim();
    if (key.length < 12 || key.length > 512) throw new Error('Érvénytelen TokenRa API-kulcs.');
    const response = await fetch('/api/local-provider-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'tokenra', apiKey: key })
    });
    if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || 'A TokenRa-kulcs helyi mentése nem sikerült.');
    }
    localStorage.setItem('api_key_tokenra', 'local-proxy');
    logger.info('TokenRa API-kulcs biztonságosan elmentve a helyi szerveren.', 'GeminiBase');
}

export async function deleteTokenraApiKey(): Promise<void> {
    const response = await fetch('/api/local-provider-key/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'tokenra' })
    });
    if (!response.ok) throw new Error('A TokenRa-kulcs helyi törlése nem sikerült.');
    localStorage.removeItem('api_key_tokenra');
    logger.info('TokenRa API-kulcs törölve a helyi szerverről.', 'GeminiBase');
}

export const getAiClient = (providerId: string = 'google'): any => {
    const key = getRawApiKey(providerId);
    
    // Special case: return dummy client if no key (allows UI to load)
    // JAVÍTÁS (cron-review): Ha nincs Google API kulcs, a dummy client mostantól
    // HIBÁT dob (korábban "No API Key Provided" szöveget adott vissza sikerként,
    // ami megakadályozta a fallback-et — a Mistral sosem volt próbálva). A hiba
    // miatt a runWithFallback a következő modellre (pl. Mistral) vált.
    if (!key && providerId === 'google') return {
        generateContent: async () => {
            throw new Error("Nincs Google API kulcs konfigurálva (provider: google). A fallback egy másik provider-t fog próbálni.");
        }
    };
    
    // NOTE: We are using direct fetch calls instead of SDK instances
    // to improve stability and avoid dependency issues.
    if (providerId === 'google') {
        // Google fetch hívásokhoz: 60 másodperces timeout + opcionális külső signal kombinálása.
        // Így a "Stop" gomb (külső signal) AZONNAL megszakítja a folyamatban lévő fetch-et,
        // és a megakadt hálózati hívás sem tarthat 60 másodpercnél tovább.
        const GOOGLE_FETCH_TIMEOUT_MS = 60000;
        const getGoogleFetchSignal = (externalSignal?: AbortSignal): AbortSignal => {
            const timeoutSignal = AbortSignal.timeout(GOOGLE_FETCH_TIMEOUT_MS);
            if (!externalSignal) return timeoutSignal;
            // AbortSignal.any() egyesíti a külső abortot (pl. user Stop) és a timeout-ot.
            const anyFn = (AbortSignal as any).any;
            if (typeof anyFn === 'function') {
                return anyFn.call(AbortSignal, [externalSignal, timeoutSignal]);
            }
            // Fallback régebbi futtatókörnyezetekre: manuálisan összekötjük a jeleket.
            const controller = new AbortController();
            const abort = (reason?: any) => controller.abort(reason);
            if (externalSignal.aborted) {
                abort((externalSignal as any).reason);
            } else if (timeoutSignal.aborted) {
                abort((timeoutSignal as any).reason);
            } else {
                externalSignal.addEventListener('abort', () => abort((externalSignal as any).reason), { once: true });
                timeoutSignal.addEventListener('abort', () => abort((timeoutSignal as any).reason), { once: true });
            }
            return controller.signal;
        };

        const fetchGoogleAPI = async (endpoint: string, payload: any, version: string = 'v1beta', signal?: AbortSignal) => {
            // 4. javítási kör (2. rész): az API kulcs a `x-goog-api-key`
            // fejlécben megy, NEM az URL query-ben — így nem kerül a
            // böngészőelőzményekbe, proxy-logokba vagy Referer fejlécbe.
            const url = `https://generativelanguage.googleapis.com/${version}/${endpoint}`;
            const res = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
                body: JSON.stringify(payload),
                signal: getGoogleFetchSignal(signal)
            });
            // Ha a külső signal abortálódott, ne dolgozzuk fel a választ.
            if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
            if (!res.ok) {
                const err = await res.json().catch(() => ({ error: { message: res.statusText } }));
                let msg = err.error?.message || `Google API Error: ${res.status}`;
                if (res.status === 429) {
                    msg = "Google AI Kvóta hiba (429). Ez általában a napi ingyenes keret (1500 kérés/nap) vagy a percenkénti limit (15 RPM) túllépését jelenti. Próbáld meg később, vagy ellenőrizd a Google Cloud Console-ban a kvótáidat!";
                } else if (res.status === 400) {
                    msg = `Google API: Érvénytelen kérés (400). Valószínűleg a modell nem támogatja a kért paramétert vagy bemenetet. Részletek: ${err.error?.message || ''}`;
                } else if (res.status === 401 || res.status === 403) {
                    msg = `Google API: Érvénytelen API kulcs (401/403).`;
                }
                throw new Error(msg);
            }
            return await res.json();
        };

        return {
            models: {
                generateImages: async (payload: any, signal?: AbortSignal) => {
                    const cleanModel = (payload.model || 'imagen-4.0-generate-001').replace(/^models\//, '');
                    const reqBody = {
                        instances: [{ prompt: payload.prompt }],
                        parameters: {
                            sampleCount: payload.config?.numberOfImages || 1,
                            aspectRatio: payload.config?.aspectRatio || "1:1",
                            outputOptions: { mimeType: payload.config?.outputMimeType || "image/jpeg" }
                        }
                    };
                    const data = await fetchGoogleAPI(`models/${cleanModel}:predict`, reqBody, 'v1beta', signal);
                    return {
                        generatedImages: data.predictions?.map((p: any) => ({
                            image: { imageBytes: p.bytesBase64Encoded }
                        })) || []
                    };
                }
            },
            generateContent: async (payload: any, signal?: AbortSignal) => {
                const settings = getProviderSettings();
                const model = payload.model || settings.textModel || settings.activeModelId || 'gemini-3.8-flash';
                const cleanModel = model.replace(/^models\//, '');
                
                const fetchWithRetry = async (retries = 2, delay = 2000, currentVersion?: string): Promise<Response> => {
                    // Ha a hívó már abortált, azonnal kilépünk — nem indítunk újabb fetch-et.
                    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
                    const version = currentVersion || ((cleanModel.includes('2.0') || cleanModel.includes('thinking') || cleanModel.includes('imagen') || cleanModel.includes('latest') || cleanModel.includes('pro')) ? 'v1beta' : 'v1');
                    const url = `https://generativelanguage.googleapis.com/${version}/models/${cleanModel}:generateContent`;

                    // JAVÍTÁS (2026-12-15): egyes hívók a systemInstruction-t a
                    // config-on belül adták meg; az a generationConfig-ba kerülve
                    // érvénytelen mező volt, a rendszerprompt elveszett. Most
                    // kiemeljük a kérés tetejére, a generationConfig-ból töröljük.
                    const rawConfig = { ...(payload.config || payload.generationConfig || {}) };
                    const systemInstructionText = payload.systemInstruction || rawConfig.systemInstruction;
                    delete rawConfig.systemInstruction;
                    const res = await fetch(url, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
                        body: JSON.stringify({
                            contents: payload.contents,
                            generationConfig: rawConfig,
                            systemInstruction: systemInstructionText ? { parts: [{ text: systemInstructionText }] } : undefined
                        }),
                        signal: getGoogleFetchSignal(signal)
                    });

                    // Ha a külső signal abortálódott, ne próbálkozzunk újra, dobjuk az abortot.
                    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

                    // KRITIKUS: Ha nem található a modell v1-en, próbáljuk v1beta-n!
                    if (res.status === 404 && version === 'v1') {
                        logger.warn(`[Google API] Model ${cleanModel} not found on v1. Trying v1beta without resetting retry backoff...`, "AIBase");
                        // The API-version fallback is not a new retry budget. Preserve
                        // the current delay so a following 429 cannot become a 0ms loop.
                        return fetchWithRetry(retries, delay, 'v1beta');
                    }

                    if (res.status === 429) {
                        if (retries > 0) {
                            const retryAfter = res.headers.get('Retry-After');
                            const retryAfterNumber = retryAfter ? Number(retryAfter) : NaN;
                            const retryAfterDate = retryAfter ? Date.parse(retryAfter) : NaN;
                            const retryAfterMs = Number.isFinite(retryAfterNumber)
                                ? Math.max(0, retryAfterNumber * 1000)
                                : Number.isFinite(retryAfterDate)
                                    ? Math.max(0, retryAfterDate - Date.now())
                                    : 0;
                            const waitMs = Math.max(delay, retryAfterMs);
                            logger.warn(`[Google API] 429 Quota limit (Project: ${providerId}). Retrying in ${waitMs}ms...`, "AIBase");
                            // Várakozás közben is reagálunk a külső abortra.
                            await new Promise((resolve, reject) => {
                                if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
                                const t = setTimeout(resolve, waitMs);
                                signal?.addEventListener('abort', () => {
                                    clearTimeout(t);
                                    reject(new DOMException('Aborted', 'AbortError'));
                                }, { once: true });
                            });
                            return fetchWithRetry(retries - 1, delay * 2, version);
                        }
                    }
                    return res;
                };

                const res = await fetchWithRetry();
                
                if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
                if (!res.ok) {
                    const err = await res.json().catch(() => ({ error: { message: res.statusText } }));
                    let msg = err.error?.message || `Google API Error: ${res.status}`;
                    
                    if (res.status === 429) {
                        msg = "Google AI Kvóta hiba (429). Ez általában a napi ingyenes keret (1500 kérés/nap) vagy a percenkénti limit (15 RPM) túllépését jelenti. Próbáld meg később, vagy ellenőrizd a Google Cloud Console-ban a kvótáidat!";
                    } else if (res.status === 400) {
                        msg = `Google API: Érvénytelen kérés (400). Valószínűleg hibás kérés formátum, vagy a választott modell (${cleanModel}) nem támogatja ezt a funkciót (pl. képgenerálás).`;
                    } else if (res.status === 401 || res.status === 403) {
                        msg = `Google API: Érvénytelen API kulcs (401/403). Kérlek ellenőrizd az AI Beállítások menüben, hogy a helyes kulcsot adtad-e meg!`;
                    } else if (res.status === 404) {
                        msg = `A választott AI modell (${cleanModel}) jelenleg nem érhető el a Google rendszerében (404).`;
                    }
                    
                    throw new Error(msg);
                }
                
                const data = await res.json();
                // JAVÍTÁS (2026-12-15): több részes válasz minden szövegrészét
                // összefűzzük (korábban csak az első part szövege maradt meg).
                const text = (data.candidates?.[0]?.content?.parts || [])
                    .map((p: any) => p?.text || '')
                    .join('');
                return { text, data };
            }
        };
    }

    return null;
};


export const getProviderSettings = (): ProviderSettings => {
    const defaults = {
        googleApiKey: "",
        // JAVÍTÁS (cron-review): Az alapértelmezett modelleket a geo-blokkolt
        // Google-ről (gemini-3.8-flash — "User location is not supported")
        // a MŰKÖDŐ Mistral-ra (szöveg/kód) és Pollinations-ra (kép) állítottuk.
        // A Google Gemini API a szerver földrajzi elhelyezkedése miatt nem
        // használható (FAILED_PRECONDITION: User location is not supported).
        // A Mistral API 45 modellt kínál (ministral-8b, mistral-medium, codestral).
        // A Pollinations image API a /api/image-gen végponton keresztül működik.
        activeModelId: 'open-mistral-nemo',
        textModel: 'open-mistral-nemo',
        coderModel: 'codestral-latest',
        imageModel: 'turbo',
        videoModel: 'veo-3.0-generate-001',
        audioModel: 'gemini-3.1-flash-tts-preview',
        temperature: 0.7,
        maxTokens: 4096,
        topP: 0.9,
        topK: 40,
        enableAutoFallback: true,
        aiChunkSize: 4000,
        allowMatureContent: false,
        autoChunkSize: true,
        nightShiftEnabled: true,
        nightShiftHardRetry: true,
        nightShiftMaxRetries: 0, // 0 = nincs globális plafon; az ismétlődő modellhibák külön kemény korlátot kapnak.
        nightShiftFallbackThreshold: 3, // ennyi átmeneti hiba után próbálhat másik modellt, ha fallback aktív.
        hunspellEnabled: false,
        independentReviewEnabled: false,
        independentReviewMode: 'selective',
        independentReviewMeaning: true,
        independentReviewNames: true,
        independentReviewWordBoundaries: true,
        independentReviewStyle: true,
        independentReviewPunctuation: true,
        languageToolEnabled: false,
        nightShiftSkipThreshold: 10,
        textGenerationDelay: 0.5,
        imageGenerationDelay: 2.0,
        // HIBA JAVÍTÁS (2026-10-04): Konfigurálható válaszvárakozási
        // idő (timeout). Ha a modell nem válaszol ennyi másodpercen
        // belül, a kérés megszakítódik és a rendszer újrapróbálkozik /
        // stratégiát vált / modellt vált. Alapértelmezett: 60 mp.
        // A felhasználó 30-120 sec közötti intervallumot kért.
        modelResponseTimeout: 60,
        analysisDelay: 1.0,
        maxConcurrentThreads: 1,
        videoProvider: 'google',
        audioProvider: 'google',
        imageProvider: 'google',
        // ── HELYI MODELL ALAPÉRTELMEZETTEK ────────────────────────────
        // Alapból a helyi modell támogatás KIKAPCSSOLVA van — a felhasználó
        // explicit be kell kapcsolja a Beállítások panelen. Az alapértelmezett
        // típus 'ollama', a port pedig a hozzá tartozó 11434. Ezek csak
        // akkor lépnek életbe, ha a localLLMEnabled = true.
        localLLMEnabled: false,
        localLLMType: 'ollama' as LocalLLMType,
        localLLMUrl: 'http://localhost:11434/v1',
        localLLMAutoConnect: false,
        localLLMAutoStart: false,
        localLLMStatus: 'unknown' as 'online' | 'offline' | 'unknown',
        // Task L1 (2026-11-06): helyi modell válaszvárakozás (30–3600 mp = max 1 óra)
        // és sikeres válasz utáni azonnali folytatás (nincs szünet a feladatok között).
        localLLMResponseTimeout: 300,
        localLLMFastForward: false
    };
    try {
        const saved = localStorage.getItem('provider_settings');
        if (saved) {
            const parsed = JSON.parse(saved);
            const merged = { ...defaults, ...parsed };
            if (merged.localLLMType === 'lmstudio' && merged.localLLMUrl === 'http://localhost:1235/v1') {
                merged.localLLMUrl = 'http://localhost:1234/v1';
            }
            return merged;
        }
    } catch (e) { }
    defaults.googleApiKey = getRawApiKey('google') || "";
    return defaults as ProviderSettings;
};

export const getBestModelForTask = (taskType: 'creative' | 'code' | 'fast' | 'think'): ModelCapability => {
    const models = getAvailableModels().filter(m => !m.isTTS && !m.isImagen && !m.isVeo && m.testTask !== 'audio' && m.testTask !== 'image' && m.testTask !== 'video' && !/(^|[/:_-])(sfx|tts|speech|voice|audio|music|embedding|embed|flux|veo)([/:_-]|$)/i.test(m.id) && !m.id.toLowerCase().includes('sfx-'));

    // TASK 15: Ha NINCS API kulcs konfigurálva egyetlen provider-hez sem
    // (Google, OpenRouter, OpenAI, DeepSeek, Mistral, Grok), a Pollinations
    // STATIKUS text modelleket ("openai", "mistral", "llama") adjuk vissza
    // elsőként — nem a Google modellt. Ezek ingyenesek és működnek API kulcs
    // nélkül a text.pollinations.ai/openai/v1/chat/completions végponttal.
    // A dinamikus Pollinations lista főleg image/video modelleket ("community/...")
    // tartalmaz, amik NEM működnek a text.pollinations.ai API-val.
    const API_KEY_PROVIDERS = ['google', 'openrouter', 'tokenra', 'openai', 'deepseek', 'mistral', 'grok', 'together'];
    let hasAnyApiKey = false;
    try {
        hasAnyApiKey = API_KEY_PROVIDERS.some(p => {
            const key = getRawApiKey(p);
            return !!key && key.trim().length > 0;
        });
    } catch (e) {
        // Ha a localStorage olvasás elbukik, biztonságosabb feltételezni, hogy nincs kulcs.
        hasAnyApiKey = false;
    }

    if (!hasAnyApiKey) {
        // Nincs API kulcs — Pollinations statikus text modellek elsőként.
        const POLLINATIONS_STATIC_TEXT_IDS = ['openai', 'mistral', 'llama'];
        for (const id of POLLINATIONS_STATIC_TEXT_IDS) {
            const polliModel = models.find(m =>
                m.id === id &&
                m.providerId === 'pollinations' &&
                !sessionFailedModels.has(m.id)
            );
            if (polliModel) return polliModel;
        }
        // Ha az összes Pollinations statikus text modell feketelistán van,
        // tovább esünk a normál logikára (thinking / flash / models[0]).
    }

    if (taskType === 'think') {
        const thinking = models.find(m => m.isThinking && !sessionFailedModels.has(m.id));
        if (thinking) return thinking;
    }

    // Prioritize Gemini 2.0 Flash for all general tasks if available
    const flash2 = models.find(m => m.id.includes('2.0') && m.isFast && !sessionFailedModels.has(m.id));
    if (flash2) return flash2;

    const flash = models.find(m => m.isFast && !sessionFailedModels.has(m.id));
    if (flash) return flash;

    return models[0] || ALL_STATIC_MODELS[0];
};

let lastRefreshTime = 0;
const REFRESH_COOLDOWN = 30000; // 30 seconds cooldown for model list refresh

/**
 * OpenAI-kompatibilis szolgáltatók, amelyek a `/v1/models` végpontot használják.
 * Mindegyik Bearer token authentikációt vár.
 */
const OPENAI_COMPATIBLE_PROVIDERS = ['openai', 'deepseek', 'mistral', 'kimi', 'glm', 'qwen', 'openrouter', 'tokenra', 'grok', 'together', 'huggingface'];

/**
 * Frissíti a dinamikus modell listát az összes KONFIGURÁLT szolgáltatótól.
 *
 * Viselkedés (HIBA #1 + #2 javítás):
 *  - Google, OpenAI-kompatibilis szolgáltatók és Pollinations modellek lekérése.
 *  - Ha egy szolgáltatóhoz nincs API kulcs, csendben átugorja (nem hiba).
 *  - Ha a frissítés sikeres (legalább egy szolgáltatótól jött adat), a
 *    `dynamicModels` listát KICSERÉLI a friss adatokra (nem egyesíti!).
 *    A `getAvailableModels()` a megfelelő szolgáltatók statikus listáját
 *    automatikusan elrejti ilyenkor.
 *  - `modelFetchError` CSAK akkor lesz beállítva, ha volt kulcs ÉS a hívás
 *    elbukott. Ha nem volt kulcs, nem állítunk be hibát (hamis pozitív elkerülése).
 *  - Ha minden hívás sikertelen (volt kulcs), megtartjuk a korábbi dinamikus
 *    listát, és a statikus lista is érvényesül.
 */
export async function refreshAvailableModels(silent: boolean = false) {
    await refreshTokenraKeyStatus();
    // Cooldown: ne pörgessük túl az API-kat (kvóta védelem)
    const now = Date.now();
    if (now - lastRefreshTime < REFRESH_COOLDOWN && !isModelListStale) {
        logger.debug("Skipping model refresh due to cooldown", "GeminiBase");
        return;
    }

    isModelListStale = true;

    const collected: ModelCapability[] = [];
    let anySuccess = false;
    let lastErrorMessage: string | null = null;
    let lastErrorProvider: string | null = null;

    // ─── 1. Google (speciális: /v1beta/models?key=…) ───────────────────
    // Ha nincs Google API kulcs, csendesen átugorjuk — NEM állítunk be
    // modelFetchError-t (HIBA #2: hamis pozitív "API hiba" jelzés elkerülése).
    const googleKey = getRawApiKey('google');
    if (googleKey) {
        try {
            const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models`, {
                headers: { 'x-goog-api-key': googleKey },
                signal: AbortSignal.timeout(60000)
            });
            if (res.ok) {
                const data = await res.json();
                if (data.models) {
                    // JAVÍTÁS (2026-12-15): korábban minden Google modell
                    // 'text' besorolást kapott, így a képi/TTS modellek is
                    // szövegtesztet futtattak. Most ID alapján besoroljuk.
                    const googleModels: ModelCapability[] = data.models.map((m: any) => {
                        const id = (m.name || '').replace('models/', '').trim();
                        const task = inferModelTask(id);
                        return {
                            id,
                            displayName: formatModelName(m.displayName, m.name),
                            providerId: 'google',
                            isFast: (m.name || '').includes('flash'),
                            isPro: (m.name || '').includes('pro'),
                            isImagen: task === 'image',
                            isVeo: task === 'video',
                            isTTS: task === 'audio',
                            testTask: task,
                            type: task === 'image' ? '🎨' : task === 'video' ? '🎬' : task === 'audio' ? '🔊' : task === 'code' ? '💻' : '📝',
                            cost: '🆓',
                            contextWindow: m.inputTokenLimit || 0
                        } as ModelCapability;
                    }).filter((m: ModelCapability) => m.id);
                    collected.push(...googleModels);
                    anySuccess = true;
                    logger.info(`[Refresh] Google: ${googleModels.length} modell sikeresen lekérve.`, "GeminiBase");
                }
            } else {
                // Volt kulcs, de a hívás sikertelen — ez valódi hiba
                const err = await res.json().catch(() => ({}));
                lastErrorMessage = err.error?.message || res.statusText;
                lastErrorProvider = 'google';
                logger.warn(`[Refresh] Google modellek lekérése sikertelen: ${lastErrorMessage}`, "GeminiBase");
            }
        } catch (e) {
            // Volt kulcs, de a hálózati hívás elbukott — ez is valódi hiba
            lastErrorMessage = String(e);
            lastErrorProvider = 'google';
            logger.error(`[Refresh] Google modellek hálózati hiba: ${e}`, "GeminiBase");
        }
    } else {
        logger.debug("[Refresh] Google: nincs API kulcs, átugorva.", "GeminiBase");
    }

    // ─── 2. OpenAI-kompatibilis szolgáltatók (/v1/models) ──────────────
    // OpenAI, DeepSeek, Mistral, Kimi, GLM, Qwen, OpenRouter, Grok —
    // mindegyik a `${baseUrl}/models` végpontot használja Bearer tokennel.
    // Ha egy szolgáltatóhoz nincs API kulcs, átugorjuk.
    for (const providerId of OPENAI_COMPATIBLE_PROVIDERS) {
        const key = getRawApiKey(providerId);
        if (!key) {
            logger.debug(`[Refresh] ${providerId}: nincs API kulcs, átugorva.`, "GeminiBase");
            continue;
        }

        const baseUrl = getProviderApiBaseUrl(providerId);
        if (!baseUrl) {
            logger.debug(`[Refresh] ${providerId}: nincs baseUrl konfigurálva, átugorva.`, "GeminiBase");
            continue;
        }

        try {
            const headers: Record<string, string> = {
                ...(providerId === 'tokenra' ? {} : { 'Authorization': `Bearer ${key}` }),
                'Content-Type': 'application/json'
            };
            // OpenRouter specifikus fejlécek (kötelezőek a sikeres híváshoz)
            if (providerId === 'openrouter') {
                headers['HTTP-Referer'] = (typeof window !== 'undefined' && window.location?.origin) || 'https://storyalive.app';
                headers['X-Title'] = 'Story Alive Studio';
            }

            const res = await fetch(`${baseUrl}/models`, {
                method: 'GET',
                headers,
                signal: AbortSignal.timeout(30000)
            });

            if (res.ok) {
                const contentType = res.headers.get("content-type");
                if (!contentType || !contentType.includes("application/json")) {
                    logger.warn(`[Refresh] ${providerId}: nem JSON válasz, átugorva.`, "GeminiBase");
                    continue;
                }
                const data = await res.json();
                const rawModels = Array.isArray(data) ? data : (data.data || data.models || []);
                const seen = new Set<string>();
                const fetchedModels: ModelCapability[] = rawModels
                    .map((m: any) => {
                        const rawId = (m.id || m.name || '').toString();
                        // Normalizáljuk az ID-t: eltávolítjuk a `models/` prefixet
                        const normalizedId = rawId.replace(/^models\//, '').trim();
                        return {
                            id: normalizedId,
                            displayName: m.id || m.name || normalizedId,
                            providerId
                        } as ModelCapability;
                    })
                    .filter((m: ModelCapability) => {
                        if (!m.id) return false;
                        if (seen.has(m.id)) return false;
                        seen.add(m.id);
                        return true;
                    });

                collected.push(...fetchedModels);
                anySuccess = true;
                // Mentjük a provider-map-be, hogy az inferProviderFromModelId
                // később felismerje a modellt.
                fetchedModels.forEach(m => registerModelProvider(m.id, providerId, { onlyIfAbsent: true }));
                logger.info(`[Refresh] ${providerId}: ${fetchedModels.length} modell sikeresen lekérve.`, "GeminiBase");
            } else {
                // Volt kulcs, de a hívás sikertelen
                const err = await res.json().catch(() => ({}));
                const msg = err.error?.message || err.message || res.statusText;
                if (!lastErrorMessage) {
                    lastErrorMessage = msg;
                    lastErrorProvider = providerId;
                }
                logger.warn(`[Refresh] ${providerId} modellek lekérése sikertelen (${res.status}): ${msg}`, "GeminiBase");
            }
        } catch (e) {
            // Volt kulcs, de a hálózati hívás elbukott
            if (!lastErrorMessage) {
                lastErrorMessage = String(e);
                lastErrorProvider = providerId;
            }
            logger.error(`[Refresh] ${providerId} modellek hálózati hiba: ${e}`, "GeminiBase");
        }
    }

    // ─── 3. Pollinations (nincs kulcs, ingyenes) ───────────────────────
    // JAVÍTÁS (2026-11-01): A gen.pollinations.ai/v1/models végpont NEM
    // működik megbízhatóan. A Gemini specifikáció szerint a megfelelő végpont:
    // GET https://text.pollinations.ai/models. Az új fetchPollinationsModels
    // helper-t használjuk, ami egységesíti a hívást.
    // JAVÍTÁS (2026-11-01, Pollinations modell nem marad meg): A text.pollinations.ai/models
    // API 'name' mezőt ad vissza (pl. {name: "openai", ...}), NEM 'id'-t. Korábban a kód
    // CSAK m.id-et használt, ami undefined volt → a Pollinations modellek nem jelentek meg
    // a dinamikus listában → a ModelManager UI nem találta a kiválasztott modellt → a gomb
    // a Google modellt mutatta (fallback). MOST: m.id || m.name, konzisztensen az
    // OpenAI-kompatibilis ág logikájával (aiBase.ts:811, 816).
    try {
        const polliKey = getRawApiKey('pollinations');
        const modelList = await fetchPollinationsModels(polliKey);
        if (modelList.length > 0) {
            const polliModels: ModelCapability[] = modelList.map((m: any) => {
                const rawId = (m.id || m.name || '').toString();
                return {
                    id: rawId,
                    displayName: m.title ? `${m.title} (Pollinations)` : `${rawId} (Pollinations)`,
                    description: m.description || 'Pollinations AI modell',
                    providerId: 'pollinations',
                    isFast: !m.reasoning,
                    isThinking: !!m.reasoning,
                    type: '📝',
                    cost: m.paid_only ? '💰' : '🆓',
                    testTask: 'text',
                    contextWindow: m.context_length || 0
                } as ModelCapability;
            }).filter((m: ModelCapability) => m.id);

            collected.push(...polliModels);
            anySuccess = true;
            polliModels.forEach(m => registerModelProvider(m.id, 'pollinations', { onlyIfAbsent: true }));
            logger.info(`[Refresh] Pollinations: ${polliModels.length} modell sikeresen lekérve.`, "GeminiBase");
        }
    } catch (e) {
        // A Pollinations opcionális — ha elbukik, nem globális hiba
        logger.debug(`[Refresh] Pollinations modell lista nem elérhető: ${e}`, "GeminiBase");
    }

    // ─── 3b. Pollinations KÉPMODELLEK élő lekérése (B2, 2026-11-08 —
    //     Kiro /api/ai/models mintája) ──────────────────────────────────
    // A gen.pollinations.ai/image/models végpont visszaadja az aktuálisan
    // elérhető képgeneráló modellket. Kiro-minta szerint:
    //   • a VIDEÓ modelleket kiszűrjük (veo/seedance/wan/ltx/video/reel/…),
    //   • a fizetősek a leírás „(paid)” jelölése alapján 💰-ként jelennek meg,
    //   • duplikátumokat kihagyunk.
    // A flux/turbo statikus modellek maradnak (lásd getAvailableModels).
    try {
        const imageRes = await fetch('https://gen.pollinations.ai/image/models', {
            headers: { 'Accept': 'application/json' },
            signal: AbortSignal.timeout(15000)
        });
        if (imageRes.ok) {
            const data = await imageRes.json();
            const list: any[] = Array.isArray(data) ? data : (data.models ?? data.data ?? []);
            const seenIds = new Set<string>();
            const imageModels: ModelCapability[] = [];
            for (const m of list) {
                const id: string = ((m.id ?? m.name ?? '') + '').toString().trim();
                if (!id || seenIds.has(id)) continue;
                seenIds.add(id);
                const desc: string = m.description ?? '';
                const isPaid = desc.includes('(paid)') || m.paid === true;
                const lowerId = id.toLowerCase();
                const isVideo = ['veo', 'seedance', 'wan', 'ltx', 'video', 'reel', 'p-video', 'grok-video'].some(t => lowerId.includes(t));
                if (isVideo) continue; // videó-modellek nem kerülnek a kép-listába
                imageModels.push({
                    id,
                    displayName: `${m.name || id} (Pollinations)`,
                    description: desc || 'Pollinations képgeneráló modell (élő lista)',
                    providerId: 'pollinations',
                    isImagen: true,
                    isFast: true,
                    type: '🖼️',
                    cost: isPaid ? '💰' : '🆓',
                    testTask: 'image'
                } as ModelCapability);
            }
            if (imageModels.length > 0) {
                collected.push(...imageModels);
                imageModels.forEach(m => registerModelProvider(m.id, 'pollinations', { onlyIfAbsent: true }));
                logger.info(`[Refresh] Pollinations képmodellek: ${imageModels.length} db sikeresen lekérve.`, "GeminiBase");
            }
        } else {
            logger.debug(`[Refresh] Pollinations képmodell lista: HTTP ${imageRes.status}, átugorva.`, "GeminiBase");
        }
    } catch (e) {
        // A képmodell-lista opcionális — ha elbukik, nem globális hiba
        logger.debug(`[Refresh] Pollinations képmodell lista nem elérhető: ${e}`, "GeminiBase");
    }

    // ─── 4. Végeredmény: REPLACE vagy megtartás ────────────────────────
    if (anySuccess) {
        // SIKER: a dinamikus listát KICSERÉLJÜK a friss adatokra (nem egyesítjük).
        // A `getAvailableModels()` a megfelelő szolgáltatók statikus listáját
        // automatikusan elrejti majd, mert van friss dinamikus adat.
        dynamicModels = collected;
        lastRefreshTime = now;
        // Korábbi hibaüzenetet töröljük, mert a frissítés sikeres volt
        modelFetchError = null;
        logger.info(`[Refresh] Összesen ${collected.length} modell frissítve a dynamikus listában.`, "GeminiBase");
    } else if (lastErrorMessage && lastErrorProvider) {
        // SIKERTELEN: volt kulcs, de minden hívás elbukott. Ekkor a statikus
        // lista érvényesül (a getAvailableModels visszatér a statikus modellekkel).
        // Beállítjuk a hibaüzenetet, hogy a UI jelezze a problémát.
        modelFetchError = `[${lastErrorProvider}] ${lastErrorMessage}`;
        logger.warn(`[Refresh] A modell frissítés sikertelen volt (${lastErrorProvider}). Statikus lista használata.`, "GeminiBase");
    }
    // Ha nem volt kulcs egyetlen szolgáltatónál sem, és a Pollinations is
    // sikertelen volt, NEM állítunk be modelFetchError-t — csendben visszatérünk.
    // A statikus lista érvényesül.

    isModelListStale = false;
}


/**
 * Általános AI válaszkérő függvény, amely kezeli a fallback-et és a night-shiftet is.
 * @param prompt A küldendő prompt
 * @param options Beállítások (modelId, systemPrompt, signal, temperature, stb.)
 */
export const exportAIConfigToFile = async (options?: {
    includeAllSettings?: boolean;
    includeProjectContent?: boolean;
}) => {
    try {
        const settings = getProviderSettings();
        const includeAllSettings = options?.includeAllSettings ?? false;
        const includeProjectContent = options?.includeProjectContent ?? false;

        // Model beállítások (kedvencek, megjegyzések): csak ha a felhasználó kéri.
        // JAVÍTÁS: a localStorage-ből olvassuk, DE ha üres, megpróbáljuk a
        // szerverről is betölteni (a /api/load-ai-config végponton keresztül).
        // Ez biztosítja, hogy a konténer újraindulás után is meglegyenek a
        // kedvencek és megjegyzések, ha a syncConfigToBackend korábban mentette
        // őket a szerverre.
        let modelSettings: Record<string, any> = {};
        if (includeAllSettings) {
            // 1. Próbáljuk a localStorage-ből
            modelSettings = JSON.parse(localStorage.getItem('ai_model_settings') || '{}');
            // 2. Ha üres, próbáljuk a szerverről
            if (Object.keys(modelSettings).length === 0) {
                try {
                    const res = await fetch('/api/load-ai-config', { cache: 'no-store' });
                    const data = await res.json();
                    if (data?.success && data?.data?.modelSettings) {
                        modelSettings = data.data.modelSettings;
                        // Visszaírjuk a localStorage-be is
                        localStorage.setItem('ai_model_settings', JSON.stringify(modelSettings));
                        logger.info(`[Export] Model beállítások betöltve a szerverről: ${Object.keys(modelSettings).length} db`, "GeminiBase");
                    }
                } catch (e) {
                    logger.warn('[Export] Nem sikerült betölteni a model beállításokat a szerverről', 'GeminiBase');
                }
            }
        }

        // selectedModelId: a localStorage-ből
        let selectedModelId = '';
        if (includeAllSettings) {
            selectedModelId = localStorage.getItem('selected_model_id') || '';
        }

        const data: any = {
            version: "2.0",
            timestamp: new Date().toISOString(),
            settings: stripSensitiveSettings(settings),
            apiKeys: {},
            modelMap: includeAllSettings ? JSON.parse(localStorage.getItem('model_provider_map') || '{}') : {},
            modelSettings,
            selectedModelId,
            notes: includeAllSettings
                ? "StoryAlive AI Studio Backup (beállítások + kedvencek + megjegyzések, API kulcsok nélkül)"
                : "StoryAlive AI Studio Backup (alap beállítások csak — API kulcsok és model adatok nélkül)",
        };

        // Ha a felhasználó a teljes tartalmat is menteni akarja
        if (includeProjectContent) {
            try {
                // A localforage-ből próbáljuk betölteni a projekt tartalmát
                const localforage = (await import('localforage')).default;
                const projectRaw = await localforage.getItem<any>('current_project');
                if (projectRaw) {
                    // Ha wrapper formátum ({ data: project }), kicsomagoljuk
                    const project = projectRaw?.data ? projectRaw.data : projectRaw;
                    data.projectContent = project;
                }
            } catch { /* ignore */ }
        }

        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const suffix = includeAllSettings ? (includeProjectContent ? '_settings_with_content' : '_settings') : includeProjectContent ? '_with_content' : '';
        a.download = `storyalive_ai_backup_${new Date().toISOString().slice(0, 10)}${suffix}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        logger.info(`AI beállítások exportálva (API kulcsok: NEM, modelSettings: ${Object.keys(modelSettings).length} db, teljes: ${includeAllSettings ? 'IGEN' : 'NEM'}, tartalom: ${includeProjectContent ? 'IGEN' : 'NEM'}).`, "GeminiBase");
    } catch (e: any) {
        logger.error("Exportálási hiba: " + e, "GeminiBase");
        alert("Exportálás sikertelen: " + e?.message);
    }
};

export const importAIConfigFromFile = async (file: File): Promise<boolean> => {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = JSON.parse(e.target?.result as string);
                if (data.settings) localStorage.setItem('provider_settings', JSON.stringify(stripSensitiveSettings(data.settings)));
                // Régi AI-backup fájlok apiKeys mezőjét szándékosan figyelmen kívül hagyjuk.
                if (data.modelMap) localStorage.setItem('model_provider_map', JSON.stringify(data.modelMap));
                if (data.modelSettings) localStorage.setItem('ai_model_settings', JSON.stringify(data.modelSettings));
                
                logger.info("AI beállítások sikeresen importálva.", "GeminiBase");
                resolve(true);
            } catch (err) {
                logger.error("Importálási hiba: " + err, "GeminiBase");
                resolve(false);
            }
        };
        reader.onerror = () => resolve(false);
        reader.readAsText(file);
    });
};

export async function getAIResponse(
    prompt: string, 
    options: { 
        modelId?: string, 
        systemPrompt?: string, 
        signal?: AbortSignal, 
        temperature?: number,
        maxTokens?: number
    } = {}
): Promise<string> {
    const { modelId = 'auto', systemPrompt, signal, temperature, maxTokens } = options;
    
    return await runWithFallback(async (activeModelId) => {
        // HIBA JAVÍTÁS (2026-11-01): Először a modell listában keresünk (pontos
        // providerId), csak utána az inferProviderFromModelId fallback — ez
        // megelőzi a 'unknown' provider → "/undefined/chat/completions" hibát.
        const modelInfo = findModelInfo(activeModelId);
        const providerId = modelInfo?.providerId || inferProviderFromModelId(activeModelId);
        if (providerId === 'tokenra') await refreshTokenraKeyStatus();
        const apiKey = getRawApiKey(providerId);
        
        if (providerId === 'google') {
            const ai = getAiClient();
            // 4. javítási kör (2. rész): a gondolkodó modellek a gondolkodási
            // tokeneket is a kimeneti keretből fogyasztják — legalább 16384
            // token kell nekik, különben a content üres marad.
            const googleIsThinking = isThinkingModelId(activeModelId);
            const config: any = {
                temperature: temperature ?? 0.7,
                maxOutputTokens: maxTokens ?? (googleIsThinking ? 16_384 : 4_096),
            };
            
            const response = await ai.generateContent({
                model: activeModelId.replace(/^models\//, ''),
                contents: [{ role: 'user', parts: [{ text: prompt }] }],
                config,
                systemInstruction: systemPrompt
            }, signal);

            const googleFinishReason = (response as any).data?.candidates?.[0]?.finishReason;
            const result = (response.text || "").trim();
            if (!result) {
                if (String(googleFinishReason || '').toUpperCase().includes('MAX_TOKENS')) {
                    throw createTruncatedResponseError('google', activeModelId, googleFinishReason);
                }
                throw createEmptyResponseError('google', activeModelId);
            }
            if (isRefusalResponse(result)) {
                throw new Error('AI_REFUSAL: A modell megtagadta a kérést.');
            }
            return result;
        } else if (providerId === 'puter') {
                const puter = await getPuter();
            try {
                const fullPrompt = systemPrompt ? `${systemPrompt}\n\n${prompt}` : prompt;
                // A Puter nem fogad el AbortSignal-t — egységes, megszakítható
                // timeout-versennyel hívjuk, hogy a Stop gomb és az éjjeli
                // várakozás ne akadjon fel.
                const puterSettings = getProviderSettings();
                const puterTimeoutMs = Math.max(60, puterSettings.modelResponseTimeout || 60) * 1000;
                const resp = await raceWithTimeout(
                    puter.ai.chat(fullPrompt, { model: activeModelId }),
                    puterTimeoutMs,
                    signal,
                    'Puter'
                );
                const result = extractPuterText(resp).trim();
                if (!result) throw createEmptyResponseError('puter', activeModelId);
                if (isRefusalResponse(result)) {
                    throw new Error('AI_REFUSAL: A modell megtagadta a kérést.');
                }
                return result;
            } catch (e: any) {
                // The Puter SDK does not expose AbortSignal, so the underlying
                // request may continue remotely; nevertheless preserve Stop as
                // an abort (never normalize it into a retryable provider error).
                if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
                throw normalizePuterError(e);
            }
        } else if (providerId === 'local') {
            // ─── HELYI MODELL (Local LLM — Ollama / LM Studio / GPT4All) ───
            // A helyi modellek OpenAI-kompatibilis API-t kínálnak a
            // /v1/chat/completions végponton. A baseUrl-t a ProviderSettings
            // localLLMUrl mezőjéből vesszük (a felhasználó adhatja meg a
            // Beállítások panelen).
            //
            // A "local:" prefixet levágjuk, így a tényleges modell ID-t
            // kapjuk meg (pl. "local:llama3.1" → "llama3.1").
            const settings = getProviderSettings();
            const baseUrl = (settings.localLLMUrl || 'http://localhost:11434/v1').replace(/\/+$/, '');
            const cleanModel = activeModelId.replace(/^local:/, '');

            const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [];
            if (systemPrompt) messages.push({ role: 'system', content: systemPrompt });
            messages.push({ role: 'user', content: prompt });

            // Task L1 (2026-11-06): a helyi modellek lassúak — állítható válaszvárakozás
            // (localLLMResponseTimeout, max 1 óra = 3600 mp), alap 300 mp. Korábban
            // itt NEM volt timeout: egy nem válaszoló helyi szerver örökre felakasztotta
            // a hívást.
            // M21 (2026-11-15): az időkorlát NEM signal-ként megy tovább (a
            // signal a response BODY-ra is hatna → a lassú streamet vágná);
            // a timeoutMs paraméterben adjuk át, a callLocalLLM a fetch
            // Promise-versenyén alkalmazza (kapcsolat + első fejléc), a
            // stream-olvasást pedig inaktivitási óra védi. A signal CSAK a
            // Stop gomb (külső megszakítás).
            // M24-EGYESÍTÉS (2026-11-15 javítás a helyi vonalról, 2026-12-02
            // beolvasztva): thinking/gondolkodós helyi modelleknél (pl.
            // „...uncensored-thinking_gguf") az alap 300 mp helyett 900 mp —
            // a gondolkodásra (reasoning) is idő megy, a stream korábban a
            // 300. mp körül szakadt meg, és a részeredmény nem adott
            // értelmezhető JSON-t. A 900 mp a timeoutMs-on át a kapcsolati
            // korlátot ÉS az inaktivitási órát is emeli.
            const defaultLocalTimeoutSec = /thinking|reasoning|heretic/i.test(cleanModel) ? 900 : 300;
            const localResponseTimeoutSec = (settings.localLLMResponseTimeout && settings.localLLMResponseTimeout >= 30)
                ? settings.localLLMResponseTimeout : defaultLocalTimeoutSec;
            const isGemma4Local = /(^|[/:_-])gemma[-_]?4([/:_.-]|$)/i.test(cleanModel);
            // Gemma 4 E4B formatting needs deterministic output and more room for
            // complete HTML. Respect explicit task values; when only the untouched
            // application defaults are present, use the local Gemma-specific defaults.
            const localTemperature = isGemma4Local && settings.temperature === 0.7
                ? 0.3 : (settings.temperature ?? 0.7);
            const localMaxTokens = isGemma4Local && settings.maxTokens === 4096
                ? 8192 : (settings.maxTokens ?? 4096);
            const effectiveLocalTemperature = isGemma4Local && settings.temperature === 0.7 && (temperature === undefined || temperature === 0.7)
                ? 0.3 : (temperature ?? localTemperature);
            const effectiveLocalMaxTokens = isGemma4Local && settings.maxTokens === 4096 && (maxTokens === undefined || maxTokens === 4096)
                ? 8192 : (maxTokens ?? localMaxTokens);

            const result = await callLocalLLM({
                baseUrl,
                model: cleanModel,
                messages,
                temperature: effectiveLocalTemperature,
                maxTokens: effectiveLocalMaxTokens,
                signal, // csak Stop — időkorlát nélkül
                timeoutMs: localResponseTimeoutSec * 1000
            });

            if (!result.trim()) throw createEmptyResponseError('local', activeModelId);
            if (isRefusalResponse(result)) {
                throw new Error('AI_REFUSAL: A modell megtagadta a kérést.');
            }
            return result;
        } else {
            // OpenAI kompatibilis (Mistral, DeepSeek, OpenRouter, etc.)
            // HIBA JAVÍTÁS (2026-11-01): (1) Ha a provider 'unknown', a modell ID
            // "gyártó/modell" formátumú → OpenRouterként próbáljuk. (2) A modell
            // ID-ból ELTÁVOLÍTJUK a provider prefixet (stripProviderPrefix) —
            // korábban "openrouter:openrouter/free" formában ment el, ami 404-et
            // adott. (3) Reasoning modelleknél a content null lehet — a reasoning
            // mezőből nyerjük ki a választ.
            let effectiveProviderId = providerId;
            let baseUrl = PROVIDER_BASE_URLS[providerId];
            if (!baseUrl) {
                if (activeModelId.includes('/')) {
                    effectiveProviderId = 'openrouter';
                    baseUrl = PROVIDER_BASE_URLS.openrouter;
                    logger.warn(`[getAIResponse] Ismeretlen provider ("${providerId}") a "${activeModelId}" modellhez — OpenRouterként kezeljük.`, "GeminiBase");
                } else {
                    throw new Error(`ISMERETLEN SZOLGÁLTATÓ: A "${activeModelId}" modell provider-e nem határozható meg. Frissítsd a modelllistát vagy válassz másik modellt.`);
                }
            }
            
            const rawMessages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [];
            if (systemPrompt) rawMessages.push({ role: 'system', content: systemPrompt });
            rawMessages.push({ role: 'user', content: prompt });
            // Egyéni szolgáltatóként felvett helyi végpont (pl. Bionic
            // localhost) ugyanazokat a szabályokat kapja, mint a local: út.
            const isLocalEndpoint = isLocalEndpointUrl(baseUrl);
            const localThinkingMap = getProviderSettings().localModelThinkingEnabled || {};
            const localThinkingEnabled = localThinkingMap[activeModelId] === true || localThinkingMap[activeModelId.replace(/^local:/, '')] === true;
            const suppressLocalThinking = !localThinkingEnabled;
            const messages = isLocalEndpoint && suppressLocalThinking ? withLocalNoThink(rawMessages, activeModelId) : rawMessages;
            
            if (effectiveProviderId === 'tokenra') await refreshTokenraKeyStatus();
            const headers: Record<string, string> = { 'Content-Type': 'application/json' };
            const effectiveApiKey = getRawApiKey(effectiveProviderId);
            if (effectiveApiKey && effectiveProviderId !== 'tokenra') {
                headers['Authorization'] = `Bearer ${effectiveApiKey}`;
            }

            // OpenRouter specifikus fejlécek (kötelezőek egyes modelleknél)
            if (effectiveProviderId === 'openrouter') {
                headers['HTTP-Referer'] = window.location.origin;
                headers['X-Title'] = 'Story Alive Studio';
            }
            
            const requestBaseUrl = effectiveProviderId === 'tokenra' ? '/api/tokenra' : baseUrl;
            const res = await fetch(`${requestBaseUrl}/chat/completions`, {
                method: "POST",
                headers,
                body: JSON.stringify({
                    model: stripProviderPrefix(activeModelId),
                    messages,
                    temperature: temperature ?? 0.7,
                    max_tokens: isLocalEndpoint
                        ? resolveLocalMaxTokens(maxTokens)
                        : (maxTokens ?? (isThinkingModelId(activeModelId) ? 16_384 : 4_096)),
                    ...(isLocalEndpoint && suppressLocalThinking ? localThinkingRequestFields(activeModelId) : {})
                }),
                signal
            });
            
            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                const retryAfterHeader = Number(res.headers?.get?.('retry-after'));
                throw new ProviderError(
                    errData.error?.message || `API hiba: ${res.status} [${effectiveProviderId}]`,
                    {
                        provider: effectiveProviderId,
                        status: res.status,
                        retryAfterMs: Number.isFinite(retryAfterHeader) && retryAfterHeader >= 0
                            ? Math.min(retryAfterHeader * 1000, 60 * 60 * 1000)
                            : undefined
                    }
                );
            }

            const data = await res.json();
            // 4. javítási kör (2. rész): a `reasoning` mező SOHA nem lesz
            // végső válasz. Ha a content üres és a modell kifogyott a
            // tokenekből, explicit TOKEN_LIMIT hiba; ha csak gondolkodási
            // szöveg van, REASONING_ONLY hiba (a fallback újrapróbálhat).
            const parts = readAssistantParts(data.choices?.[0]);
            if (!parts.content && !parts.reasoning && isThinkingModelId(activeModelId)) {
                logger.warn(`[getAIResponse] Gondolkodó modell üres content (finish_reason: ${parts.finishReason || 'nincs'}) — ${activeModelId}`, 'GeminiBase');
            }
            const result = requireFinalContent(parts, effectiveProviderId, activeModelId);
            if (isRefusalResponse(result)) {
                throw new Error('AI_REFUSAL: A modell megtagadta a kérést.');
            }
            logger.debug(`[getAIResponse] Sikeres válasz: ${activeModelId} (${effectiveProviderId})`, 'GeminiBase');
            return result;
        }
    }, modelId, signal);
}

export const saveApiKey = (provider: string, key: string) => {
    if (provider === 'tokenra') {
        void saveTokenraApiKey(key).catch(error => logger.error('TokenRa helyi kulcsmentési hiba: ' + String(error?.message || error), 'GeminiBase'));
        return;
    }
    localStorage.setItem(`api_key_${provider}`, key.trim());
    logger.info(`API kulcs mentve: ${provider}`, "GeminiBase");
};

/** Szándékos kulcstörlés: a localStorage api_key_* és a régi
 *  provider_settings mező is ürül, hogy a getRawApiKey ne találja meg
 *  újra. A szerveroldali törléshez a syncConfigToBackend
 *  deletedApiKeys listája kell (a wipe-védelem különben visszaállítaná). */
export const deleteApiKey = (provider: string) => {
    if (provider === 'tokenra') {
        void deleteTokenraApiKey().catch(error => logger.error('TokenRa helyi kulcstörlési hiba: ' + String(error?.message || error), 'GeminiBase'));
        return;
    }
    localStorage.removeItem(`api_key_${provider}`);
    try {
        const settings = JSON.parse(localStorage.getItem('provider_settings') || '{}');
        const fieldMapping: Record<string, string> = {
            google: 'googleApiKey', openai: 'openaiApiKey', deepseek: 'deepseekApiKey',
            grok: 'grokApiKey', mistral: 'mistralApiKey', openrouter: 'openRouterApiKey',
            huggingface: 'huggingFaceToken', puter: 'puterApiKey', qwen: 'qwenApiKey',
            glm: 'glmApiKey', kimi: 'kimiApiKey', together: 'togetherApiKey',
            ernie: 'ernieApiKey'
        };
        const field = fieldMapping[provider];
        if (field && field in settings) {
            delete settings[field];
            localStorage.setItem('provider_settings', JSON.stringify(settings));
        }
    } catch { /* sérült provider_settings — az api_key_* már törölve */ }
    logger.info(`API kulcs törölve: ${provider}`, "GeminiBase");
};

export const saveProviderSettings = (settings: ProviderSettings) => {
    localStorage.setItem('provider_settings', JSON.stringify(settings));
    logger.info("Szolgáltató beállítások mentve.", "GeminiBase");
};

/**
 * Fizikailag elmenti az összes AI beállítást a szerver fájlrendszerébe.
 * Ez biztosítja, hogy másik böngészőből nyitva is elérhetők legyenek.
 */
/** Sanitize provider settings by removing API keys and sensitive data recursively. */
export function stripSensitiveSettings(settings: any): any {
    if (Array.isArray(settings)) return settings.map(stripSensitiveSettings);
    if (!settings || typeof settings !== 'object') return settings;
    // Modellválasztó mezők nem kerülhetnek a provider_settings/backend-szinkronba.
    const sensitiveKeys = new Set([
        'activeModelId', 'textModel', 'defaultTextModel', 'imageModel', 'defaultImageModel',
        'videoModel', 'defaultVideoModel', 'audioModel', 'defaultAudioModel',
        'coderModel', 'defaultCoderModel', 'fallbackModel1', 'fallbackModel2', 'fallbackModel3',
        'independentReviewModel', 'nightShiftFallbackModels', 'nightShiftFallbackThreshold',
        'nightShiftEnabled', 'nightShiftMaxAttempts', 'nightShiftRetryDelay', 'nightShiftHardRetry',
        'nightShiftSkipThreshold', 'enableAutoFallback', 'globalAIProvider',
        'languageToolUsername'
    ]);
    const result: Record<string, any> = {};
    for (const [key, value] of Object.entries(settings)) {
        if (sensitiveKeys.has(key) ||
            /api[_-]?key|token$|secret|credential|authorization/i.test(key)) continue;
        result[key] = stripSensitiveSettings(value);
    }
    return result;
}

/**
 * JAVÍTÁS (2026-11-04, AI beállítások mentése — KÜLÖN kulcs): A modellválasztó
 * és éjjeli műszak beállításokat KÜLÖN localStorage kulcsba ('ai_model_preferences')
 * mentjük, NEM a provider_settings-be. Így a loadFromBackend SOHA nem írja
 * felül a helyi modellválasztó mezőket — a szerverről csak a nem-érzékeny
 * beállítások töltődnek be. A 'ai_model_preferences' a loadModelPreferences()
 * függvénnyel töltődik vissza, ami CSAK akkor írja felül a helyi adatokat,
 * ha azok üresek (új böngésző első indítása).
 *
 * Ez a megoldás biztosítja, hogy:
 * 1. A felhasználó által beállított modellválasztás SOHA nem íródik felül
 * 2. Konténer újraindulás után (ha a localStorage kiürül) a beállítások
 *    visszatöltődnek a szerverről (a syncConfigToBackend mentette őket)
 * 3. A loadFromBackend (provider_settings betöltés) nem érinti a modellválasztót
 */
export const MODEL_PREFERENCE_FIELDS = [
    'activeModelId',
    'textModel', 'defaultTextModel',
    'imageModel', 'defaultImageModel',
    'videoModel', 'defaultVideoModel',
    'audioModel', 'defaultAudioModel',
    'coderModel', 'defaultCoderModel',
    'fallbackModel1', 'fallbackModel2', 'fallbackModel3',
    'nightShiftFallbackModels', 'nightShiftFallbackThreshold',
    'nightShiftEnabled', 'nightShiftMaxAttempts', 'nightShiftRetryDelay',
    'nightShiftHardRetry', 'nightShiftSkipThreshold',
    'enableAutoFallback',
    'globalAIProvider',
    // HIBA JAVÍTÁS (2026-11-16, „újraindítás után nem a beállított modell
    // volt kiválasztva"): a forcedModel (AI munka popup-ban kiválasztott
    // modell) eddig NEM szerepelt a szinkronizált mezőkben — így sandbox/
    // konténer újraindulás után a modellválasztás 'auto'-ra esett vissza.
    // Mostantól a modelPreferences részeként localStorage-ba ('ai_model_preferences')
    // ÉS a szerverre (config/ai_config.json) is elmentődik.
    'forcedModel'
];

/**
 * Kinyeri a modellválasztó mezőket a provider_settings-ből, és egy külön
 * objektumot ad vissza. Ez a 'ai_model_preferences' localStorage kulcsba
 * kerül mentésre, és a szerverre is szinkronizálódik.
 */
export const extractModelPreferences = (settings: any): Record<string, any> => {
    if (!settings || typeof settings !== 'object') return {};
    const prefs: Record<string, any> = {};
    for (const key of MODEL_PREFERENCE_FIELDS) {
        if (key in settings && settings[key] !== undefined && settings[key] !== null) {
            prefs[key] = settings[key];
        }
    }
    return prefs;
};

/**
 * Betölti a modellválasztó beállításokat a 'ai_model_preferences' localStorage
 * kulcsból, és alkalmazza őket a provider_settings-re — DE CSAK akkor, ha a
 * provider_settings-ben az adott mező NINCS beállítva (nem ír felül helyi adatot).
 * Ez biztosítja, hogy a felhasználó által helyben beállított modellválasztás
 * megmaradjon, de konténer újraindulás után (üres localStorage) visszatöltődjön.
 */
export const applyModelPreferences = (settings: any): any => {
    if (!settings || typeof settings !== 'object') return settings;
    try {
        const stored = JSON.parse(localStorage.getItem('ai_model_preferences') || '{}');
        if (!stored || typeof stored !== 'object' || Object.keys(stored).length === 0) {
            return settings;
        }
        const merged = { ...settings };
        for (const key of MODEL_PREFERENCE_FIELDS) {
            // CSAK akkor írjuk felül, ha a helyi settings-ben NINCS beállítva.
            // Ha a helyi adat már tartalmazza (pl. a felhasználó épp beállította),
            // a helyi érték marad — ez a kulcsfontosságú védelem.
            if (!(key in merged) || merged[key] === undefined || merged[key] === null || merged[key] === '') {
                if (key in stored && stored[key] !== undefined && stored[key] !== null) {
                    merged[key] = stored[key];
                }
            }
        }
        return merged;
    } catch {
        return settings;
    }
};

export const syncConfigToBackend = async (settings: ProviderSettings, opts?: { deletedApiKeys?: string[] }) => {
    try {
        // CSAK nem-érzékeny beállításokat gyűjtünk (API kulcsok NÉLKÜL)
        const sanitizedSettings = stripSensitiveSettings(settings);

        const modelSettings = JSON.parse(localStorage.getItem('ai_model_settings') || '{}');
        // JAVÍTÁS (2026-11-04, AI beállítások mentése — KÜLÖN kulcs): A modellválasztó
        // és éjjeli műszak beállításokat KÜLÖN mentjük a 'ai_model_preferences'
        // localStorage kulcsba, és a szerver payload-jába is külön mezőként.
        // Így a loadFromBackend (provider_settings betöltés) SOHA nem érinti
        // ezeket — a loadFromBackend külön kezeli a modelPreferences mezőt, és
        // CSAK akkor írja be a helyi provider_settings-be, ha az üres.
        //
        // HIBA JAVÍTÁS (2026-11-16, „újraindítás után nem a beállított modell
        // volt kiválasztva"): a forcedModel az AI munka popup-ból a
        // 'ai_edit_settings' localStorage kulcsba kerül (TextEditor.tsx), NEM a
        // provider_settings-be. A modelPreferences összeállításánál ezért
        // innen egészítjük ki — így a forcedModel is fennmarad a szerverre
        // mentett modelPreferences-ben, és a loadFromBackend visszatölti.
        const modelPreferences = extractModelPreferences(settings);
        try {
            const aiEdit = JSON.parse(localStorage.getItem('ai_edit_settings') || '{}');
            if (aiEdit && typeof aiEdit.forcedModel === 'string' && aiEdit.forcedModel) {
                modelPreferences.forcedModel = aiEdit.forcedModel;
            }
        } catch { /* sérült JSON — marad a settings-ből nyert érték */ }
        localStorage.setItem('ai_model_preferences', JSON.stringify(modelPreferences));

        const selectedModelId = localStorage.getItem('selected_model_id') || '';

        // API-TITKOK: minden szolgáltatói és helyi LLM-kulcs kizárólag helyben marad.

        const payload = {
            providerSettings: sanitizedSettings,
            apiKeys: {}, // API-kulcsokat soha nem szinkronizálunk.
            modelSettings, // a teljes modelSettings mentődik (incl. note, favorite, stb.)
            modelPreferences, // JAVÍTÁS (2026-11-04): modellválasztó + éjjeli műszak (külön)
            selectedModelId,
            // Szándékos kulcstörlés jelzése: a szerver wipe-védelme ezt
            // tiszteletben tartja, az üres/ véletlen mentést továbbra is blokkolja.
            deletedApiKeys: opts?.deletedApiKeys || [],
            lastModels: {} // NEM mentünk használati adatokat
        };

        const res = await fetch('/api/save-ai-config', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            console.warn('[syncConfigToBackend] Szerver mentés sikertelen:', res.status);
            return;
        }
        logger.info("AI beállítások szinkronizálva a szerverrel (API kulcsok nélkül).", "GeminiBase");
    } catch (e) {
        // Csendes hibakezelés — ha a szerver nem elérhető, a localStorage továbbra is működik
        console.warn('[syncConfigToBackend] Hiba a szerver szinkronizálás közben:', e);
    }
};

/**
 * Betölti az AI beállításokat a szerver fájlból, és visszaírja a localStorage-ba.
 * Hívás: alkalmazás indításkor, hogy a másik böngészőben mentett beállítások is érvényesüljenek.
 *
 * HIBA JAVÍTÁS (2026-10-03): A felhasználó panasza szerint "ismét
 * megváltoztatta a beállított modelleket" újraindítás után. Ez azért
 * történt, mert a loadFromBackend FELÜLÍRTA a localStorage-ben lévő
 * provider_settings-t a szerver verziójával — ami tartalmazhatta a
 * régi (már módosított) modellválasztó mezőket.
 *
 * MEGOLDÁS: a szerverről visszatöltött providerSettings-t mostantól
 * MÉLYESEN ÖSSZEVONJUK a localStorage-ben már lévő adatokkal — a
 * felhasználó által helyben beállított modellválasztó mezőket
 * (textModel, defaultTextModel, activeModelId, imageModel, stb.)
 * SOHA nem írjuk felül. Csak a "biztonságos" mezőket (pl. API kulcsok
 * hiánya, uiLanguage, theme) frissítjük a szerverről.
 */
export const loadFromBackend = async (): Promise<boolean> => {
    try {
        // BIZTONSÁG (2026-12-11): a nyílt kulcsokat alapból maszkolva adja a
        // szerver; a helyi kulcstár visszaállításához explicit kérés kell.
        const res = await fetch('/api/load-ai-config?revealKeys=1');
        if (!res.ok) return false;

        const result = await res.json();
        if (!result.success || !result.exists || !result.data) return false;

        const { providerSettings: serverSettings, apiKeys, modelSettings, selectedModelId, lastModels, modelPreferences } = result.data;

        // HIBA JAVÍTÁS (2026-10-03): A modellválasztó mezőket SOHA nem
        // írjuk felül a szerverről. Ezek a felhasználó saját preferenciái,
        // amiket ő maga állított be a UI-ban. Ha a szerver egy régebbi
        // verziót tárol, az NEM írhatja felül a frissebb helyi beállításokat.
        const MODEL_SELECTION_FIELDS = [
            'textModel', 'defaultTextModel',
            'imageModel', 'defaultImageModel',
            'videoModel', 'defaultVideoModel',
            'audioModel', 'defaultAudioModel',
            'coderModel', 'defaultCoderModel',
            'activeModelId',
            'globalAIProvider',
            'fallbackModel1', 'fallbackModel2', 'fallbackModel3',
            'nightShiftFallbackModels', 'nightShiftFallbackThreshold',
            'nightShiftEnabled', 'nightShiftMaxAttempts', 'nightShiftRetryDelay',
            'enableAutoFallback'
        ];

        // Visszaírjuk a localStorage-ba, hogy a meglévő kód gond nélkül használhassa
        if (serverSettings && Object.keys(serverSettings).length > 0) {
            // HIBA JAVÍTÁS (2026-10-03): Mély összevonás — a helyi adatok
            // elsőbbséget élveznek a modellválasztó mezőknél.
            const existingLocal = (() => {
                try {
                    return JSON.parse(localStorage.getItem('provider_settings') || '{}');
                } catch { return {}; }
            })();

            const merged: Record<string, any> = { ...existingLocal };
            for (const [key, value] of Object.entries(serverSettings)) {
                // A modellválasztó mezőket CSAK akkor frissítjük a szerverről,
                // ha a helyi adatokban NEM szerepelnek (pl. új böngésző első
                // indítása). Ha a helyi adatok tartalmazzák, a helyi érték
                // marad — ez biztosítja, hogy a felhasználó utolsó választása
                // megmaradjon újraindítás után is.
                if (MODEL_SELECTION_FIELDS.includes(key) && key in existingLocal) {
                    // Helyi adat van — nem írjuk felül.
                    continue;
                }
                merged[key] = value;
            }
            localStorage.setItem('provider_settings', JSON.stringify(merged));
        }
        // API-kulcsokat nem olvasunk vissza a backendről; a helyi api_key_* értékek megmaradnak.
        if (modelSettings && Object.keys(modelSettings).length > 0) {
            // HIBA 2 JAVÍTÁS: A szerverről visszatöltött modelSettings-t ÖSSZEVONJUK
            // a már meglévő localStorage modelSettings-szel, NEM felülírjuk.
            // Így a felhasználó által helyben megjelölt kedvencek (favorite),
            // jegyzetek és teszteredmények megmaradnak akkor is, ha a szerver
            // verzió nem tartalmazza őket (pl. régebbi syncConfigToBackend
            // által mentett, kedvencek nélküli állapot).
            try {
                const existing = JSON.parse(localStorage.getItem('ai_model_settings') || '{}');
                const merged: Record<string, any> = { ...existing };
                for (const [key, value] of Object.entries(modelSettings)) {
                    if (value && typeof value === 'object') {
                        // Egyes bejegyzések mély-összevonása: a meglévő mezőket
                        // csak akkor írjuk felül, ha a szerver verzió is tartalmazza.
                        merged[key] = { ...(merged[key] || {}), ...(value as object) };
                    } else {
                        merged[key] = value;
                    }
                }
                localStorage.setItem('ai_model_settings', JSON.stringify(merged));
            } catch {
                // Ha a merge sikertelen, fallback: egyszerű felülírás
                localStorage.setItem('ai_model_settings', JSON.stringify(modelSettings));
            }
        }
        // HIBA JAVÍTÁS (2026-11-04, modellválasztó KÜLÖN kulcsba): A
        // modelPreferences (modellválasztó + éjjeli műszak + fallback) mezőket
        // KÜLÖN localStorage kulcsba ('ai_model_preferences') töltjük, és a
        // provider_settings-be CSAK akkor írjuk be, ha a helyi mező üres.
        // Ez biztosítja, hogy a felhasználó által helyben beállított modell-
        // választás SOHA ne íródjon felül a szerverről betöltött adatokkal.
        if (modelPreferences && typeof modelPreferences === 'object' && Object.keys(modelPreferences).length > 0) {
            try {
                // 1. Mentjük a 'ai_model_preferences' kulcsba (mindig felülírjuk,
                //    ez csak a szerver verzió, nem a helyi modellválasztás).
                localStorage.setItem('ai_model_preferences', JSON.stringify(modelPreferences));

                // 2. Alkalmazzuk a provider_settings-re — de CSAK akkor, ha a
                //    helyi mező üres (applyModelPreferences függvény).
                const existingSettings = (() => {
                    try { return JSON.parse(localStorage.getItem('provider_settings') || '{}'); }
                    catch { return {}; }
                })();
                const mergedSettings = applyModelPreferences(existingSettings);
                if (Object.keys(mergedSettings).length > 0) {
                    localStorage.setItem('provider_settings', JSON.stringify(mergedSettings));
                }

                // HIBA JAVÍTÁS (2026-11-16): a forcedModel (AI munka popup
                // modellválasztása) a 'ai_edit_settings' kulcsból töltődik vissza
                // a TextEditor-ban. Ha az üres/enyitlan (pl. friss sandbox
                // localStorage nélkül), a szerverről jött modelPreferences.forcedModel
                // értéket beírjuk — így a beállított modell újraindítás után is
                // automatikusan visszaáll. Ha a helyi már van, NEM írjuk felül.
                const forcedFromServer = (modelPreferences as any)?.forcedModel;
                if (forcedFromServer && typeof forcedFromServer === 'string') {
                    try {
                        const existing = JSON.parse(localStorage.getItem('ai_edit_settings') || '{}');
                        if (!existing || !existing.forcedModel || existing.forcedModel === 'auto') {
                            const next = { ...existing, forcedModel: forcedFromServer };
                            localStorage.setItem('ai_edit_settings', JSON.stringify(next));
                            logger.info(`[loadFromBackend] AI munka modellválasztás (forcedModel) visszaállítva a szerverről.`, "GeminiBase");
                        }
                    } catch { /* sérült JSON — nyugodtan tovább */ }
                }
                logger.info(`[loadFromBackend] Modellválasztó beállítások betöltve a szerverről (${Object.keys(modelPreferences).length} mező). A helyi beállítások elsőbbséget élveznek.`, "GeminiBase");
            } catch (e) {
                logger.warn(`[loadFromBackend] modelPreferences betöltés hiba: ${e}`, "GeminiBase");
            }
        }

        // HIBA JAVÍTÁS (2026-10-03, ROBUSZTUS FIX): A selectedModelId és
        // lastModels mezőket SOHA nem írjuk felül a szerverről — ezek is
        // modellválasztással kapcsolatosak, és felülírásuk modell
        // felcserélődéshez vezethet. A helyi adatok mindig elsőbbséget
        // élveznek.
        if (selectedModelId && !localStorage.getItem('selected_model_id')) {
            localStorage.setItem('selected_model_id', selectedModelId);
        }
        if (lastModels && Object.keys(lastModels).length > 0) {
            for (const [task, modelId] of Object.entries(lastModels)) {
                // Csak akkor írjuk, ha helyileg még NINCS last_model_${task}
                if (modelId && !localStorage.getItem(`last_model_${task}`)) {
                    localStorage.setItem(`last_model_${task}`, modelId as string);
                }
            }
        }

        logger.info("AI beállítások betöltve a szerverről a localStorage-ba.", "GeminiBase");
        return true;
    } catch (e) {
        console.warn('[loadFromBackend] Hiba a betöltés közben (első indításnál ez normális):', e);
        return false;
    }
};

export interface TestConnectionResult {
    success: boolean;
    message: string;
    imageUrl?: string;
    videoUrl?: string;
    audioUrl?: string;
    code?: string;
    // HIBA JAVÍTÁS (2026-10-03): A felhasználó látni akarja, hogy milyen
    // prompttal teszteltük a modellt — így ellenőrizni tudja, hogy a
    // válasz (különösen kép/video) valóban az ő elvárásainak megfelelő-e.
    testPrompt?: string;
    testTask?: string;
    // HIBA JAVÍTÁS (2026-10-22): Kódolás teszt játék választó.
    codeTask?: string;
    // HIBA JAVÍTÁS (2026-10-22): Minden teszt típushoz több választási lehetőség.
    promptId?: string;
}

/**
 * HIBA JAVÍTÁS (2026-10-22): Kódolás teszt játék opciók (5 játék).
 * A promptok egyszerűsítve, modell-független — kerüljük a zsargont.
 */
export const CODE_TEST_TASKS = [
    { id: 'galaga',    label: 'Galaga játék',         emoji: '🚀', prompt: 'Készíts egy egyszerű lövöldözős játékot egyetlen HTML fájlban! Űrhajós téma: a játékos egy űrhajót irányít, ellenségek jönnek felülről. Legyen: irányítás bal/jobbra nyilakkal, lövés szóközzel, pontszám, élet, játék vége. A játék futtatható legyen böngészőben.' },
    { id: 'racing',    label: 'Autóverseny játék',   emoji: '🏎️', prompt: 'Készíts egy egyszerű autóverseny játékot egyetlen HTML fájlban! A játékos egy autót irányít az úton. Legyen: irányítás bal/jobbra, akadályok az úton, sebesség és pontszám, ütközés esetén játék vége. A játék futtatható legyen böngészőben.' },
    { id: 'adventure', label: 'Szöveges kalandjáték', emoji: '📜', prompt: 'Készíts egy egyszerű szöveges kalandjátékot egyetlen HTML fájlban! A játékos egy erdőben ébred, és választási lehetőségekkel halad előre. Legyen 5-8 helyszín, tárgyak összegyűjtése, képek emoji-jelöléssel. A játék futtatható legyen böngészőben.' },
    { id: 'dice',      label: 'Dobókocka szimulátor', emoji: '🎲', prompt: 'Készíts egy egyszerű dobókocka szimulátort egyetlen HTML fájlban! Legyen egy dobókocka (1-6), gomb a dobásra, előzmények (utolsó 10 dobás), átlag számítás. A kocka pöttyei láthatóak legyenek. A játék futtatható legyen böngészőben.' },
    { id: 'fps',       label: 'FPS demo',           emoji: '🎯', prompt: 'Készíts egy egyszerű lövöldözős játékot egyetlen HTML fájlban, első személyű nézetben! Legyen: egérrel forgás, W/A/S/D gombokkal mozgás, kattintással lövés, célpontok, pontszám. A játék futtatható legyen böngészőben.' },
];

/**
 * HIBA JAVÍTÁS (2026-10-22): Minden teszt típushoz több választási lehetőség.
 * A promptok egyszerűsítve, modell-független — kerüljük a zsargont.
 */
export const TEXT_TEST_PROMPTS = [
    { id: 'intro',     label: 'Bemutatkozás (4-6 mondat)', emoji: '👋', prompt: 'Írj egy 4-6 mondatos bemutatkozást magadról! Mondd el miben vagy jó, mik az erősségeid, milyen feladatokat szeretsz megoldani, és milyen nyelveken tudsz kommunikálni. Légy természetes és barátságos!' },
    { id: 'poem',      label: 'Rövid vers',           emoji: '📝', prompt: 'Írj egy rövid, 4-6 soros verset az őszről!' },
    { id: 'story',     label: 'Rövid történet',       emoji: '📖', prompt: 'Írj egy rövid, 4-6 mondatos történetet egy utazóról, aki rejtett várost talál a dzsungelben!' },
    { id: 'recipe',    label: 'Recept',              emoji: '🍳', prompt: 'Írj le egy egyszerű levesreceptet 4-6 mondatban: sorold fel az összetevőket és a lépéseket!' },
    { id: 'explain',   label: 'Magyarázat',          emoji: '💡', prompt: 'Magyarázd el 4-6 mondatban egy gyereknek, hogyan működik az internet!' },
];

// JAVÍTÁS (2026-12-15): a kép/videó tesztpromptok ANGOLUL mennek ki.
// Élő mérés: a magyar „Egy város éjszaka, neonfények, esős utak" promptra a
// Pollinations Flux csak várost adott éjjel (neon és eső nélkül), az angol
// megfelelőre pontos neonos-esős városképet. A címke magyar marad, a
// megjelenített tesztprompt az elküldött angol szöveg (őszinte).
export const IMAGE_TEST_PROMPTS = [
    { id: 'fruit',     label: 'Gyümölcsös tál',       emoji: '🍎', prompt: 'A bowl of fruit on a table, beautiful photograph, soft window light' },
    { id: 'landscape', label: 'Hegyi tájkép',        emoji: '⛰️', prompt: 'Snow-covered mountains at sunset in front of a lake, beautiful landscape photograph' },
    { id: 'animal',    label: 'Állat',               emoji: '🦊', prompt: 'A red fox in an autumn forest, beautiful wildlife photograph' },
    { id: 'city',      label: 'Városi éjszaka',       emoji: '🌃', prompt: 'A city street at night, neon lights, rainy streets with reflections, cinematic photograph' },
    { id: 'abstract',  label: 'Absztrakt művészet',  emoji: '🎨', prompt: 'Abstract painting, colorful patches, smooth gradients' },
    { id: 'portrait',  label: 'Portré',              emoji: '👤', prompt: 'Portrait painting of an elderly fisherman wearing an old hat' },
];

export const VIDEO_TEST_PROMPTS = [
    { id: 'bear',      label: 'Medve a kertben',      emoji: '🐻', prompt: 'A bear walking in a garden, 5 second video' },
    { id: 'ocean',     label: 'Hullámok',             emoji: '🌊', prompt: 'Ocean waves on the shore at sunset, 5 second video' },
    { id: 'city',      label: 'Városi forgalom',       emoji: '🚗', prompt: 'A busy city intersection with traffic, 5 second video' },
    { id: 'space',     label: 'Űr repülés',           emoji: '🚀', prompt: 'A spaceship flying among the stars, 5 second video' },
];

export const AUDIO_TEST_PROMPTS = [
    { id: 'test',      label: 'Teszt üzenet',         emoji: '🔊', prompt: 'Mondd: Ez egy teszt hangüzenet.' },
    { id: 'greeting', label: 'Üdvözlés',             emoji: '👋', prompt: 'Mondd: Üdvözlöm! Én vagyok az AI asszisztens. Miben segíthetek ma?' },
    { id: 'poem',      label: 'Vers felolvasása',     emoji: '📜', prompt: 'Mondd: Az ősz beköszönt, sárgul a lomb, a szél fütyül, a fagy közeledik.' },
    { id: 'question',  label: 'Kérdés',              emoji: '❓', prompt: 'Mondd: Milyen kérdést szeretnél feltenni nekem?' },
];

/**
 * HIBA JAVÍTÁS (2026-10-03): A tesztpromptokat egyetlen helyen, egy exportált
 * függvényben tároljuk. Ezt használja a `testConnection` (az AI hívás indításakor)
 * ÉS a `ModelManager.handleTest` (az eredmény panel megjelenítésekor).
 *
 * HIBA JAVÍTÁS (2026-10-22): A `codeTask` és `promptId` paraméterek támogatása.
 * A szöveges teszt 4-6 mondatot kér (nem 2-t).
 *
 * @param task A teszt típusa: 'text', 'image', 'video', 'audio', 'code', 'vision', 'ocr'
 * @param codeTask A kódolás teszt játék ID-ja (opcionális): 'galaga', 'racing', 'adventure', 'dice', 'fps'
 * @param promptId A teszt prompt ID-ja (opcionális, minden típushoz)
 * @returns A tesztprompt szövege
 */
export const getTestPromptForTask = (task: 'text' | 'image' | 'video' | 'audio' | 'code' | 'vision' | 'ocr', codeTask?: string, promptId?: string): string => {
    switch (task) {
        case 'image': {
            const p = IMAGE_TEST_PROMPTS.find(x => x.id === promptId) || IMAGE_TEST_PROMPTS[0];
            return p.prompt;
        }
        case 'video': {
            const p = VIDEO_TEST_PROMPTS.find(x => x.id === promptId) || VIDEO_TEST_PROMPTS[0];
            return p.prompt;
        }
        case 'audio': {
            const p = AUDIO_TEST_PROMPTS.find(x => x.id === promptId) || AUDIO_TEST_PROMPTS[0];
            return p.prompt;
        }
        case 'code': {
            const t = CODE_TEST_TASKS.find(x => x.id === codeTask) || CODE_TEST_TASKS[0];
            return t.prompt;
        }
        case 'vision':
            return "Mit látsz ezen a képen? Röviden.";
        case 'ocr':
            return "Mi a szöveg a képen?";
        case 'text':
        default: {
            const p = TEXT_TEST_PROMPTS.find(x => x.id === promptId) || TEXT_TEST_PROMPTS[0];
            return p.prompt;
        }
    }
};

/**
 * Dinamikusan generálja a dedikált OCR teszthez használt képet Canvas API-val.
 */
export const generateOCRTestImage = (): string => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 400;
    const ctx = canvas.getContext('2d')!;
    
    // Háttér
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 600, 400);

    // Fehér nyomtatott névtábla-kártya OCR teszthez
    ctx.fillStyle = '#f8fafc';
    ctx.shadowColor = 'rgba(0,0,0,0.1)';
    ctx.shadowBlur = 10;
    ctx.fillRect(40, 40, 520, 140);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(40, 40, 520, 140);
    
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 28px Arial, sans-serif';
    ctx.fillText('STORY ALIVE AI TEST - OCR', 60, 80);
    ctx.fillStyle = '#334155';
    ctx.font = '18px "Times New Roman", serif';
    ctx.fillText('Ez egy gépelt szöveg, amelyet az AI látásmodellnek', 60, 120);
    ctx.fillText('tökéletesen fel kell ismernie.', 60, 150);

    // Kézzel írt cetli
    ctx.fillStyle = '#fef08a';
    ctx.shadowColor = 'rgba(0,0,0,0.2)';
    ctx.shadowBlur = 6;
    ctx.fillRect(100, 220, 400, 120);
    ctx.shadowBlur = 0;
    
    ctx.fillStyle = '#1e3a8a';
    ctx.font = 'italic 24px "Comic Sans MS", cursive, serif';
    ctx.fillText('És ez pedig egy kézírásos megjegyzés!', 120, 260);
    ctx.font = 'italic 18px "Comic Sans MS", cursive, serif';
    ctx.fillText('Kérlek olvasd el ezt is gondosan.', 120, 300);

    return canvas.toDataURL('image/png');
};

/**
 * Dinamikusan generálja a látás teszthez használt képet Canvas API-val.
 * Ez garantáltan érvényes PNG adatot ad vissza, amit a böngésző és az AI is meg tud jeleníteni.
 * Exportálva, hogy a ModelManager UI is megjeleníthesse a teszt bemenetet.
 */
export const generateVisionTestImage = (): string => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 400;
    const ctx = canvas.getContext('2d')!;
    
    // Háttér - meleg bézs
    ctx.fillStyle = '#f5e6d3';
    ctx.fillRect(0, 0, 600, 400);
    
    // Asztal felszíne
    ctx.fillStyle = '#8B5E3C';
    ctx.fillRect(0, 300, 600, 100);
    
    // Commodore 64 számítógép (bal oldalon)
    ctx.fillStyle = '#C2BFA5';
    ctx.beginPath();
    ctx.moveTo(30, 320);
    ctx.lineTo(250, 320);
    ctx.lineTo(230, 270);
    ctx.lineTo(50, 270);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#8c8a75';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Billentyűzet rács
    ctx.fillStyle = '#3a3a3a';
    ctx.beginPath();
    ctx.moveTo(40, 310);
    ctx.lineTo(240, 310);
    ctx.lineTo(220, 280);
    ctx.lineTo(60, 280);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#C2BFA5';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('C= 64', 50, 278);

    // Gyümölcsös tál (jobb oldalon)
    ctx.fillStyle = '#D4A96A';
    ctx.beginPath();
    ctx.ellipse(450, 310, 100, 20, 0, 0, Math.PI * 2);
    ctx.fill();
    
    // Alma
    ctx.fillStyle = '#E74C3C';
    ctx.beginPath();
    ctx.arc(410, 280, 25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#27AE60';
    ctx.beginPath();
    ctx.ellipse(415, 255, 10, 5, -0.4, 0, Math.PI * 2);
    ctx.fill();
    
    // Banán
    ctx.fillStyle = '#F1C40F';
    ctx.beginPath();
    ctx.moveTo(450, 270);
    ctx.quadraticCurveTo(490, 240, 510, 260);
    ctx.quadraticCurveTo(490, 280, 460, 280);
    ctx.fill();
    
    // Csokor virág (középen hátul)
    ctx.fillStyle = '#2ECC71';
    ctx.fillRect(300, 200, 20, 100); // szár
    ctx.fillStyle = '#E84393';
    ctx.beginPath();
    ctx.arc(310, 180, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FDCB6E';
    ctx.beginPath();
    ctx.arc(310, 180, 10, 0, Math.PI * 2);
    ctx.fill();

    // Kézzel írt névtábla (csokor mellett)
    ctx.fillStyle = '#fff9c4'; // sárgás papír
    ctx.shadowColor = 'rgba(0,0,0,0.2)';
    ctx.shadowBlur = 4;
    ctx.fillRect(280, 220, 120, 50);
    ctx.shadowBlur = 0;
    // Kézírás
    ctx.fillStyle = '#000080';
    ctx.font = 'italic 20px "Comic Sans MS", cursive, serif';
    ctx.fillText('Szeretettel!', 285, 245);
    ctx.font = 'italic 12px "Comic Sans MS", cursive, serif';
    ctx.fillText('- AI Teszt', 330, 260);

    // Fehér nyomtatott névtábla-kártya OCR teszthez (bal felső)
    ctx.fillStyle = 'white';
    ctx.shadowColor = 'rgba(0,0,0,0.15)';
    ctx.shadowBlur = 6;
    ctx.fillRect(20, 20, 300, 100);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#c0c0c0';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(20, 20, 300, 100);
    
    // Nyomtatott szöveg a kártyán
    ctx.fillStyle = '#1a1a1a';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('STORY ALIVE AI TEST', 40, 50);
    ctx.fillStyle = '#555';
    ctx.font = '16px "Times New Roman", serif';
    ctx.fillText('Nyomtatott és Kézírásos OCR', 40, 75);
    ctx.fillStyle = '#999';
    ctx.font = '12px Courier, monospace';
    ctx.fillText('Commodore 64 System Active.', 40, 100);
    
    return canvas.toDataURL('image/png');
};

export const testConnection = async (providerId: string = 'google', modelId?: string, options?: { customImageDataUrl?: string, testTask?: string, codeTask?: string, promptId?: string }): Promise<TestConnectionResult> => {
    if (providerId === 'tokenra') await refreshTokenraKeyStatus();
    // HIBA JAVÍTÁS (2026-10-28): stripProviderPrefix — a modell ID-ból
    // eltávolítja a provider prefixet (pl. "openrouter:openrouter/free" →
    // "openrouter/free"), amit az API hívásoknak kapnia kell.
    const normalizedModelId = (modelId && modelId !== 'auto')
        ? stripProviderPrefix(modelId)
        : undefined;

    const key = getRawApiKey(providerId);
    // HIBA #4 javítás: Puter/Pollinations/OpenRouter/HuggingFace specifikus auth kezelése.
    //  - Puter: bejelentkezés alapú (puter.auth.signIn), nem API kulcs.
    //  - Pollinations: API kulcs opcionális (ingyenes alapesetben).
    //  - OpenRouter: API kulcs KÖTELEZŐ (https://openrouter.ai/keys).
    //  - HuggingFace: Token KÖTELEZŐ (https://huggingface.co/settings/tokens).
    if (!key && providerId !== 'pollinations' && providerId !== 'puter' && providerId !== 'local') {
        if (providerId === 'openrouter') {
            return { success: false, message: "Hiányzó OpenRouter API kulcs! Szerezz be egyet itt: https://openrouter.ai/keys" };
        }
        if (providerId === 'tokenra') {
            return { success: false, message: "Hiányzó Tokenra API kulcs! Regisztráció: https://tokenra.io/register" };
        }
        if (providerId === 'huggingface') {
            return { success: false, message: "Hiányzó HuggingFace token! Szerezz be egyet itt: https://huggingface.co/settings/tokens" };
        }
        return { success: false, message: "Hiányzó API kulcs!" };
    }

    // ─── HELYI MODELL (Local LLM) KÜLÖN ÁG ──────────────────────────────
    // A helyi szerverek nem igényelnek API kulcsot, és a teszt logikája is
    // más: nem képgenerálást / kódot / vizuális elemzést próbálunk, hanem
    // egy egyszerű "Hello" promptot küldünk a modellnek, hogy ellenőrizzük
    // a kapcsolatot. A "Kapcsolat tesztelése" gomb a Beállítások panelen ezt
    // az ágat használja (providerId = 'local').
    if (providerId === 'local') {
        const settings = getProviderSettings();
        const baseUrl = (settings.localLLMUrl || 'http://localhost:11434/v1').replace(/\/+$/, '');
        const targetModel = normalizedModelId
            ? normalizedModelId.replace(/^local:/, '')
            : ((settings.localLLMCachedModels?.[0] || 'llama3.1').replace(/^local:/, ''));

        try {
            const reply = await callLocalLLM({
                baseUrl,
                model: targetModel,
                messages: [{ role: 'user', content: 'Hello! Válaszolj egy rövid mondattal, hogy a kapcsolat működik.' }],
                temperature: 0.3,
                maxTokens: 256
            });
            if (!reply || !reply.trim()) {
                return {
                    success: false,
                    message: `[local:${targetModel}] A kapcsolat él, de a modell üres választ adott (valószínűleg csak gondolkodott). Próbálj másik modellt vagy nagyobb tokenkeretet.`
                };
            }
            return {
                success: true,
                message: `[local:${targetModel}] Válasz: "${reply.substring(0, 150)}"`
            };
        } catch (e: any) {
            // M20-4b/6 (2026-11-14): ÉRTHETŐ MAGYAR DIAGNÓZIS a helyi modell
            // hibákhoz. A felhasználó kapott egy nyers angol hibát
            // („Failed to load model "ornith…". Error: Engine protocol runtime
            // llama-server … exited before becoming healthy. exitCode=3221226505")
            // és nem tudhatta, mi a teendő. A 3221226505 = 0xC0000409 =
            // STATUS_STACK_BUFFER_OVERRUN (Windows) — a modell FUTTATHATÓ
            // fájlja maga sérülten/inkompatibilisen viselkedik (gyakran:
            // hiányos letöltés, AV-írtotta DLL, régi CPU utasításkészlet,
            // GPU-driver összeomlás). Ez NEM az app hibája és app-oldalról
            // NEM javítható — de a felhasználónak tudnia kell, mit tegyen.
            const raw = `${e?.message || String(e)}`;
            let hint = '';
            const exitMatch = /exitCode=(\d+)/.exec(raw);
            if (exitMatch) {
                const code = parseInt(exitMatch[1], 10);
                const hex = `0x${(code >>> 0).toString(16).toUpperCase()}`;
                if (code === 3221226505 || hex === '0xC0000409') {
                    hint = `A modell futtatható fájlja összeomlott (${hex} = STATUS_STACK_BUFFER_OVERRUN, Windows). Ez a MODELLEN (vagy a környezetén) múlik, nem az appon. Próbáld: 1) a modell ÚJRALETÖLTÉSE (ollama pull <modell> — a korábbi letöltés lehet hiányos); 2) víruskereső kivétellista a modell mappájára; 3) másik modell ugyanazzal a szerverrel (ha az működik, ez a fájl sérült); 4) GPU-kihagyás: OLLAMA_NO_GPU=1, vagy CPU-ként futtatva teszt.`;
                } else if (code === 3221225477 || hex === '0xC0000005') {
                    hint = `A modell futtatható fájlja tilos memóriaműveletet végzett (${hex} = ACCESS_VIOLATION). Tipikusan hiányos letöltés vagy GPU-driver probléma. Próbáld: modell újraletöltése; GPU-illesztőprogram frissítése; OLLAMA_NO_GPU=1 teszt.`;
                } else if (code === 137 || code === 267011233) {
                    hint = `A modell folyamatát a rendszer ÖLTE meg — leggyakrabban Kevés a RAM. A 9B modellnek ~6–8 GB szabad RAM kell (kvantizáltan is). Zárj be memóriaigényes programokat, vagy válassz kisebb modellt.`;
                } else {
                    hint = `A modell futtatható fájlja a(z) ${hex} kóddal lépett ki, mielőtt elindult volna („exited before becoming healthy"). Ez a modell futtatókörnyezetének hibája — lásd a helyi szerver (Ollama/LM Studio) saját konzolnaplóját a részletekért.`;
                }
            } else if (/ECONNREFUSED|fetch failed|Failed to fetch|NetworkError/i.test(raw)) {
                hint = `Nem sikerült csatlakozni a helyi szerverhez (${baseUrl}). Ellenőrizd, hogy fut-e (pl. „ollama serve”), és a Beállításokban a localLLM URL helyes-e. Ha HTTPS-preview-ről használod, a Chrome-ban engedélyezd az „Insecure content”-et a localhost-hoz, vagy használd az appot saját gépen.`;
            } else if (/model .*not found|404/i.test(raw)) {
                hint = `A helyi szerver elérhető és válaszolt, de a /chat/completions végponton nem tudja kiszolgálni a kért szöveges modellt („${targetModel}”). Ez nem Chrome- vagy tűzfaltiltás. Ellenőrizd az LM Studio-ban, hogy egy szöveges chat/LLM modell be van-e töltve, majd a Helyi modellek panelen frissítsd a listát. A „sd-cpp-local” azonosító önmagában nem bizonyítja, hogy chatmodellként használható.`;
            } else if (/timeout|aborted/i.test(raw)) {
                hint = `A válaszadás túllépte a időkorlátot. A lassabb gépeken növeld a „Válaszvárakozás” értéket a Beállítások → Helyi modellek szekcióban (alap 300 mp).`;
            }
            return {
                success: false,
                message: hint
                    ? `${raw}\n\n💡 ${hint}`
                    : `Helyi modell hiba: ${raw}`
            };
        }
    }

    // Felhasználó által választott kép, vagy Canvas-generált fallback
    const resolveTestImage = () => {
        if (options?.customImageDataUrl) {
            const b64 = options.customImageDataUrl.includes(',')
                ? options.customImageDataUrl.split(',')[1]
                : options.customImageDataUrl;
            return { dataUrl: options.customImageDataUrl.startsWith('data:') ? options.customImageDataUrl : `data:image/jpeg;base64,${b64}`, b64 };
        }
        const dataUrl = generateVisionTestImage();
        return { dataUrl, b64: dataUrl.split(',')[1] };
    };

    try {
        const modelRegistry = getAvailableModels();
        // HIBA #3 javítás: a normalizált ID-val keressük a modellt a registry-ben
        // (a getAvailableModels is normalizálja az ID-kat, így a keresés egyezik).
        const modelInfo = modelRegistry.find(m => m.id === normalizedModelId || m.id === modelId);

        // HIBA #1/#4 javítás: A testTask a felhasználó által választott
        // (vagy a modell képessége alapján automatikusan meghatározott) teszt
        // típus. Ha az options.testTask meg van adva, azt használjuk a
        // modelRegistry-ben lévő testTask helyett — ez biztosítja, hogy a
        // teszt a képességnek megfelelően fusson (pl. egy image modellhez
        // image generálási teszt fusson, ne text teszt).
        const mid = normalizedModelId?.toLowerCase() || '';
        // JAVÍTÁS (2026-12-15): egyes dinamikus listák (Puter) minden modellt
        // 'text'-nek jelöltek, így a képi modell is szöveges tesztet kapott.
        // Az azonosítóból egyértelműen következő nem-szöveges feladat erősebb
        // a lista 'text' jelölésénél; a felhasználó kézi választása mindent visz.
        const inferredTask = inferModelTask(mid);
        const effectiveTestTask: 'text' | 'image' | 'video' | 'audio' | 'code' | 'vision' | 'ocr' =
            (options?.testTask as any) ||
            (inferredTask !== 'text' ? inferredTask : undefined) ||
            modelInfo?.testTask ||
            (modelInfo?.isImagen || inferModelTask(mid) === 'image' ? 'image' :
             modelInfo?.isVeo || mid.includes('veo') || mid.includes('video') || mid.includes('sora') || mid.includes('kling') ? 'video' :
             modelInfo?.isTTS || mid.includes('tts') || mid.includes('speech') || mid.includes('audio') || mid.includes('voice') ? 'audio' :
             mid.includes('code') || mid.includes('coder') ? 'code' :
             mid.includes('ocr') ? 'ocr' :
             mid.includes('vision') || mid.includes('pixtral') || mid.includes('llava') ? 'vision' :
             'text');

        const isImageModel = effectiveTestTask === 'image';
        const isVideoModel = effectiveTestTask === 'video';
        const isAudioModel = effectiveTestTask === 'audio';
        const isCodeModel = effectiveTestTask === 'code';
        const isVisionModel = effectiveTestTask === 'vision';
        const isOCRModel = effectiveTestTask === 'ocr';

        // HIBA #4 javítás: Képességeknek megfelelő teszt promptok.
        // (HIBA #2: a promptok rövidek, hogy ne fogyasszanak sok kvótát.)
        // HIBA JAVÍTÁS (2026-10-03): A promptot a `getTestPromptForTask`
        // exportált segédfüggvényből kapjuk, hogy a ModelManager is
        // meg tudja mutatni a felhasználónak, milyen prompttal teszteltünk.
        const testPrompt = getTestPromptForTask(effectiveTestTask, options?.codeTask, options?.promptId);

        // HIBA JAVÍTÁS (2026-11-01, KREDIT/KVÓTA FÉLREÉRTÉS): A felhasználó panasza:
        // "Van kreditem, mégis azt írja a teszt hogy nincs kredit!". OKA: minden 429-es
        // hibára ugyanaz a üzenet futott ("A modell ingyenes kvótája kimerült"),
        // pedig a 429 TÖBBFÉLE lehet:
        //   (a) RATE LIMIT — túl sok kérés/perc: NEM kredit kérdés, magától visszaáll!
        //   (b) NAPI INGYENES LIMIT — pl. OpenRouter "free-models-per-day": holnap újra működik
        //   (c) VALÓDI KVÓTA/KREDIT — pl. Google "resource_exhausted" vagy elégtelen kredit
        // MOST: a hibaüzenet szövege alapján MEGKÜLÖNBÖZTETJÜK a három esetet,
        // így a felhasználó pontosan tudja, mi a teendő.
        const handleQuotaError = (errMsg: string): string => {
            const m = (errMsg || '').toLowerCase();
            // (a) RATE LIMIT — perc-alapú korlát, NEM kredit probléma!
            if (m.includes('rate limit') || m.includes('rate_limit') || m.includes('too many requests') ||
                m.includes('requests per') || m.includes('per minute') || m.includes('per second') ||
                m.includes('rpm')) {
                return `⏱️ RATE LIMIT (429): Túl sok kérés rövid idő alatt — ez NEM kredit/kvóta probléma! A korlát néhány perc múlva magától visszaáll. Várj 1-2 percet, majd próbáld újra. (Részlet: ${errMsg})`;
            }
            // (b) NAPI INGYENES LIMIT
            if (m.includes('free-models-per-day') || m.includes('daily') || m.includes('per day')) {
                return `📅 NAPI INGYENES LIMIT (429): Az ingyenes modellek napi kerete kimerült — EZ NEM a kreditedet érinti! Holnap automatikusan visszaáll, VAGY használj most fizetős modellt. (Részlet: ${errMsg})`;
            }
            // (c) VALÓDI KVÓTA / KREDIT kérdés
            return `💳 KVÓTA/KORLÁT (429): A szolgáltató korlátozta a hozzáférést. FONTOS: ez nem feltétlenül a kreditedet jelenti — lehet a modell ingyenes kerete vagy a fiók ideiglenes korlátja. Ha biztos van kredited, próbáld később vagy másik modellel. (Részlet: ${errMsg})`;
        };
        // Segédfüggvény: exception üzenet alapján is felismerjük a 429-es
        // kvóta hibát (Google SDK és más szolgáltatók is dobhatnak 429-es
        // hibát exception formájában).
        const isQuotaError = (errMsg: string): boolean => {
            const m = (errMsg || '').toLowerCase();
            return m.includes('429') || m.includes('rate limit') || m.includes('quota') ||
                   m.includes('resource_exhausted') || m.includes('rate_limit');
        };
        
        // Tesztkép: felhasználó által választott, vagy Canvas-generált fallback
        const { dataUrl: TEST_IMAGE_DATAURL, b64: TEST_IMAGE_B64 } = resolveTestImage();

        // HIBA #3 javítás: a normalizált modell ID-t használjuk a hívásokhoz.
        const targetModelId = normalizedModelId || (providerId === 'google' ? 'gemini-3.8-flash' : 'auto');
        logger.info(`Kapcsolódási teszt indítva: ${providerId} (Modell: ${targetModelId}, Típus: ${isImageModel ? 'Kép' : isVideoModel ? 'Videó' : 'Szöveg'})`, "GlobalAI");

        if (providerId === 'google') {
            const ai = getAiClient();
            const targetModel = (normalizedModelId || 'gemini-3.8-flash').replace(/^models\//, '');
            
            if (isImageModel) {
                // JAVÍTÁS (2026-12-15): a Gemini képi modellek (gemini-*-image,
                // nano-banana-*) generateContent + IMAGE modalitást igényelnek;
                // csak az imagen-* modellek mennek a :predict végpontra. Az élő
                // Google listában Imagen már nincs is, csak banana modellek.
                try {
                    if (googleImageRoute(targetModel) === 'imagen') {
                        const r = await ai.models.generateImages({
                            model: targetModel,
                            prompt: testPrompt,
                            config: {
                                numberOfImages: 1,
                                aspectRatio: '1:1',
                                outputMimeType: 'image/jpeg'
                            }
                        });
                        const base64Image = r.generatedImages?.[0]?.image?.imageBytes;
                        const url = base64Image ? `data:image/jpeg;base64,${base64Image}` : null;
                        return {
                            success: !!url,
                            message: url ? "Sikeres Google Imagen képgenerálás." : "Nem érkezett képadat (lehetséges biztonsági szűrés vagy kvóta probléma).",
                            imageUrl: url || undefined,
                            testPrompt, testTask: 'image'
                        };
                    }
                    const response = await ai.generateContent({
                        model: targetModel,
                        contents: [{ role: 'user', parts: [{ text: testPrompt }] }],
                        config: {
                            responseModalities: ['TEXT', 'IMAGE'],
                            imageConfig: { aspectRatio: '1:1' }
                        }
                    });
                    const url = extractGoogleImageDataUrl(response.data);
                    const text = (response.text || '').trim();
                    return {
                        success: !!url,
                        message: url ? `Sikeres Google képgenerálás [${targetModel}].` : `Nem érkezett képadat [${targetModel}]${text ? ` — a modell szöveget adott: "${text.substring(0, 150)}"` : ' (lehetséges biztonsági szűrés vagy kvóta probléma)'}.`,
                        imageUrl: url || undefined,
                        testPrompt, testTask: 'image'
                    };
                } catch (e: any) {
                    logger.error(`[Google Image Test] Hiba: ${e.message}`, "AIBase");
                    const errMsg = e?.message || String(e);
                    if (isQuotaError(errMsg)) {
                        return { success: false, message: handleQuotaError(errMsg), testPrompt, testTask: 'image' };
                    }
                    return { success: false, message: `Google képgenerálás hiba [${targetModel}]: ${errMsg}`, testPrompt, testTask: 'image' };
                }
            }

            if (isVideoModel) {
                // JAVÍTÁS (2026-11-02, hang és videó teszt nem működik): A korábbi kód
                // ai.generateContent-et használt (szöveg generáló!) — ezért a videó teszt
                // mindig szöveges választ adott vissza ("Videó modell elérhető. Válasz: ...").
                // MOST: a Google Veo videógeneráló végpontot (ai.models.generateVideos)
                // használjuk, ami a valódi videógenerálást indítja el. Mivel a teljes
                // generálás 1-3 percet vesz igénybe, a tesztnél csak elindítjuk a műveletet
                // (ha nem dob hibát, a modell elérhető és működik), és maximum 30 másodpercig
                // várunk az első eredményre. Ha elkészül, visszaadjuk a videó URL-t; ha
                // timeout, sikeresnek tekintjük (a modell elérhető, csak lassú).
                try {
                    const op = await ai.models.generateVideos({
                        model: targetModel,
                        prompt: testPrompt,
                        config: {
                            numberOfVideos: 1,
                            resolution: '720p',
                            aspectRatio: '16:9'
                        }
                    });
                    // Ha a művelet azonnal elkészült (nem gyakori), kinyerjük a videó URL-t.
                    if (op?.done && op.response?.generatedVideos?.[0]?.video?.uri) {
                        const uri = op.response.generatedVideos[0].video.uri;
                        const key = getRawApiKey('google') || "";
                        try {
                            const videoRes = await fetch(`${uri}&key=${key}`);
                            if (videoRes.ok) {
                                const blob = await videoRes.blob();
                                const videoUrl = URL.createObjectURL(blob);
                                return { success: true, message: `Sikeres videógenerálás [${targetModel}].`, videoUrl, testPrompt, testTask: 'video' };
                            }
                        } catch { /* fallback üzenet */ }
                        return { success: true, message: `A videó modell [${targetModel}] elérhető és a generálás elkészült, de a videó letöltése sikertelen.`, testPrompt, testTask: 'video' };
                    }
                    // A művelet elindult, de nem készült el azonnal — max 30mp várunk.
                    let operation = op;
                    const deadline = Date.now() + 30000;
                    while (!operation.done && Date.now() < deadline) {
                        await new Promise(r => setTimeout(r, 5000));
                        operation = await ai.operations.getVideosOperation({ operation });
                    }
                    if (operation?.done && operation.response?.generatedVideos?.[0]?.video?.uri) {
                        const uri = operation.response.generatedVideos[0].video.uri;
                        const key = getRawApiKey('google') || "";
                        try {
                            const videoRes = await fetch(`${uri}&key=${key}`);
                            if (videoRes.ok) {
                                const blob = await videoRes.blob();
                                const videoUrl = URL.createObjectURL(blob);
                                return { success: true, message: `Sikeres videógenerálás [${targetModel}].`, videoUrl, testPrompt, testTask: 'video' };
                            }
                        } catch { /* fallback üzenet */ }
                        return { success: true, message: `A videó modell [${targetModel}] elérhető és a generálás elkészült, de a videó letöltése sikertelen.`, testPrompt, testTask: 'video' };
                    }
                    // 30mp alatt nem készült el — a modell elérhető, csak lassú.
                    return { success: true, message: `A videó modell [${targetModel}] elérhető és a generálás elindult, de 30mp alatt nem készült el (a videógenerálás 1-3 percet vesz igénybe). A teszt sikeres — a modell működik.`, testPrompt, testTask: 'video' };
                } catch (e: any) {
                    const errMsg = e?.message || String(e);
                    // HIBA #2 javítás: 429 — kvóta kimerült specifikus üzenet.
                    if (isQuotaError(errMsg)) {
                        return { success: false, message: handleQuotaError(errMsg) };
                    }
                    return { success: false, message: `Videógenerálás hiba [${targetModel}]: ${errMsg}`, testPrompt, testTask: 'video' };
                }
            }

            if (isCodeModel) {
                try {
                    const response = await ai.generateContent({
                        model: targetModel,
                        contents: [{ role: 'user', parts: [{ text: testPrompt }] }]
                    });
                    const text = response.text || "";
                    const codeMatch = text.match(/<html[\s\S]*<\/html>/i) || text.match(/```html([\s\S]*?)```/i) || [null, text];
                    const code = codeMatch[1] || codeMatch[0] || text;
                    return { success: !!code, message: "Sikeres kódgenerálás (Galaga játék).", code: code };
                } catch (e: any) {
                    const errMsg = e?.message || String(e);
                    // HIBA #2 javítás: 429 — kvóta kimerült specifikus üzenet.
                    if (isQuotaError(errMsg)) {
                        return { success: false, message: handleQuotaError(errMsg) };
                    }
                    return { success: false, message: `Kódgenerálás hiba: ${errMsg}` };
                }
            }

            if (isVisionModel || isOCRModel) {
                try {
                    const response = await ai.generateContent({
                        model: targetModel,
                        contents: [{
                            role: 'user',
                            parts: [
                                { text: testPrompt },
                                { inlineData: { mimeType: "image/png", data: TEST_IMAGE_B64 } }
                            ]
                        }]
                    });
                    const text = response.text || "OK";
                    return { success: true, message: `Vizuális elemzés sikeres. [${targetModel}] Válasz: "${text}"`, imageUrl: `data:image/png;base64,${TEST_IMAGE_B64}` };
                } catch (e: any) {
                    const errMsg = e?.message || String(e);
                    // HIBA #2 javítás: 429 — kvóta kimerült specifikus üzenet.
                    if (isQuotaError(errMsg)) {
                        return { success: false, message: handleQuotaError(errMsg), imageUrl: `data:image/png;base64,${TEST_IMAGE_B64}` };
                    }
                    return { success: false, message: `Vizuális elemzés hiba: ${errMsg}`, imageUrl: `data:image/png;base64,${TEST_IMAGE_B64}` };
                }
            }

            // JAVÍTÁS (2026-11-02, hang és videó teszt nem működik): A Google TTS
            // modellek (pl. gemini-3.1-flash-tts-preview) a generateContent végpontot
            // használják speechConfig beállítással. A válasz inlineData mezőjében
            // adják vissza az audiót (base64 PCM/L16). A korábbi kód nem kezelte ezt
            // — a TTS modell az általános szöveg generáló ágba esett, ami szöveges
            // választ adott vissza. MOST: a speechConfig beállítással hívjuk, és
            // az inlineData-ból kinyerjük az audiót, ami lejátszható audioUrl-ként.
            if (isAudioModel) {
                try {
                    const response = await ai.generateContent({
                        model: targetModel,
                        contents: [{ role: 'user', parts: [{ text: testPrompt }] }],
                        config: {
                            responseModalities: ['AUDIO'],
                            speechConfig: {
                                voiceConfig: {
                                    prebuiltVoiceConfig: { voiceName: 'Puck' }
                                }
                            }
                        } as any
                    });
                    // A válasz parts-jában keressük az inlineData-t (base64 audio)
                    const candidates = response.candidates || [];
                    const parts = candidates[0]?.content?.parts || [];
                    const audioPart = parts.find((p: any) => p.inlineData?.data);
                    if (audioPart?.inlineData?.data) {
                        const mimeType = audioPart.inlineData.mimeType || 'audio/L16';
                        // Az audioUrl lejátszható formátumba konvertálása: a Google
                        // TTS audio/L16 (raw PCM) formátumban adja vissza, amit a
                        // böngésző nem tud közvetlenül lejátszani. Egyszerűség kedvéért
                        // a base64 data URL-t adjuk vissza, amit a ModelManager
                        // <audio> elemmel próbál meg lejátszani (ha a formátum nem
                        // támogatott, a felhasználó legalább látja, hogy jött válasz).
                        const audioUrl = `data:${mimeType};base64,${audioPart.inlineData.data}`;
                        return { success: true, message: `Sikeres hanggenerálás (Google TTS [${targetModel}]).`, audioUrl, testPrompt, testTask: 'audio' };
                    }
                    // Ha nincs inlineData, de van szöveges válasz, a modell valószínűleg
                    // nem TTS modell (tévesen került ide) — szöveges választ adunk vissza.
                    const text = response.text || "";
                    if (text) {
                        return { success: true, message: `[${targetModel}] A modell szöveges választ adott (nem TTS modell?). Válasz: "${text.substring(0, 150)}"`, testPrompt, testTask: 'audio' };
                    }
                    return { success: false, message: `A TTS modell [${targetModel}] nem adott vissza hangadatot. Lehet, hogy a modell nem támogatja a hanggenerálást.`, testPrompt, testTask: 'audio' };
                } catch (e: any) {
                    const errMsg = e?.message || String(e);
                    // HIBA #2 javítás: 429 — kvóta kimerült specifikus üzenet.
                    if (isQuotaError(errMsg)) {
                        return { success: false, message: handleQuotaError(errMsg) };
                    }
                    return { success: false, message: `Google TTS hiba [${targetModel}]: ${errMsg}`, testPrompt, testTask: 'audio' };
                }
            }

            try {
                const response = await ai.generateContent({
                    model: targetModel,
                    contents: [{ role: 'user', parts: [{ text: testPrompt }] }]
                });
                const text = response.text || "";
                return {
                    success: !!text && text.length > 0,
                    message: text ? `[${targetModel}] Válasz: "${text.substring(0, 150)}"` : `[${targetModel}] Üres válasz érkezett.`
                };
            } catch (e: any) {
                const errMsg = e?.message || String(e);
                // HIBA #2 javítás: 429 — kvóta kimerült specifikus üzenet.
                if (isQuotaError(errMsg)) {
                    return { success: false, message: handleQuotaError(errMsg) };
                }
                return { success: false, message: `Google (${targetModel}) hiba: ${errMsg}` };
            }
        }


        if (providerId === 'puter') {
                        const puter = await getPuter();
            try {
                // HIBA #3 javítás: a normalizált modell ID-t használjuk.
                const targetModel = normalizedModelId || 'gpt-4o-mini';

                // A Puter.ai.chat() válasza több formátumú lehet — az egységes
                // `extractPuterText` (aiUtils) biztonságosan kinyeri a szöveget.

                // Kép teszt a Puter-nél.
                // JAVÍTÁS (2026-12-15): a lista-azonosító ("google/gemini-2.5-
                // flash-image-preview") a txt2img-nek csupasz névként kell
                // ("gemini-2.5-flash-image-preview") — jelölteket próbálunk
                // sorban. Korábban hiba esetén NÉMA szöveges chat-teszt futott,
                // és a szöveg („Here's that cinematic night scene...") kép
                // helyett „sikeres" válaszként jelent meg. Mostantól kép
                // hiányában őszinte hiba megy vissza, szöveges siker soha.
                if (isImageModel) {
                    const puterImgTimeoutMs = Math.max(60, getProviderSettings().modelResponseTimeout || 60) * 1000;
                    const errors: string[] = [];
                    for (const candidate of puterTxt2ImgModelCandidates(targetModel)) {
                        try {
                            const imgResp = await raceWithTimeout(
                                (puter.ai as any).txt2img(testPrompt, { model: candidate }),
                                puterImgTimeoutMs,
                                undefined,
                                'Puter'
                            );
                            const imageUrl = extractPuterImageUrl(imgResp);
                            if (imageUrl) {
                                return { success: true, message: `Sikeres Puter képgenerálás (${candidate}).`, imageUrl, testPrompt, testTask: 'image' };
                            }
                            errors.push(`${candidate}: a válasz nem tartalmazott képet`);
                        } catch (e: any) {
                            errors.push(`${candidate}: ${e?.message || e}`);
                        }
                    }
                    // Tartalék: a Gemini képi modellek chat úton is generálnak —
                    // de csak akkor siker, ha a válaszban TÉNYLEG van kép.
                    try {
                        const chatResp = await raceWithTimeout(
                            puter.ai.chat(testPrompt, { model: targetModel }),
                            puterImgTimeoutMs,
                            undefined,
                            'Puter'
                        );
                        const imageUrl = extractPuterImageUrl(chatResp);
                        if (imageUrl) {
                            return { success: true, message: `Sikeres Puter képgenerálás chat úton (${targetModel}).`, imageUrl, testPrompt, testTask: 'image' };
                        }
                        const text = extractPuterText(chatResp).trim();
                        return {
                            success: false,
                            message: `Puter képgenerálás sikertelen [${targetModel}]: a modell szövegben válaszolt kép helyett${text ? ` („${text.substring(0, 120)}")` : ''}. txt2img hibák: ${errors.join(' | ')}`,
                            testPrompt, testTask: 'image'
                        };
                    } catch (e: any) {
                        return {
                            success: false,
                            message: `Puter képgenerálás sikertelen [${targetModel}]: ${errors.join(' | ')}; chat tartalék: ${e?.message || e}`,
                            testPrompt, testTask: 'image'
                        };
                    }
                }

                // Vision/OCR teszt a Puter-nél. Hiba esetén őszinte hiba,
                // nem néma általános chat „siker" (2026-12-15).
                if (isVisionModel || isOCRModel) {
                    try {
                        const visionResp = await (puter.ai as any).chat(testPrompt, {
                            model: targetModel,
                            image: TEST_IMAGE_DATAURL
                        });
                        const text = extractPuterText(visionResp);
                        return { success: !!text, message: `Vizuális elemzés sikeres. [${targetModel}] Válasz: "${text.substring(0, 200)}"`, imageUrl: TEST_IMAGE_DATAURL, testPrompt, testTask: effectiveTestTask };
                    } catch (e: any) {
                        return { success: false, message: `Puter vizuális teszt sikertelen [${targetModel}]: ${e?.message || e}`, testPrompt, testTask: effectiveTestTask };
                    }
                }

                // Általános chat hívás (text, code, video, audio esetén is).
                // 4. kör (2. rész): egységes, megszakítható timeout.
                const puterTimeoutMs = Math.max(60, getProviderSettings().modelResponseTimeout || 60) * 1000;
                const resp = await raceWithTimeout(
                    puter.ai.chat(testPrompt, { model: targetModel }),
                    puterTimeoutMs,
                    undefined,
                    'Puter'
                );
                const text = extractPuterText(resp);

                // HIBA JAVÍTÁS (2026-10-22): Kódolás teszt — a válaszból
                // kinyerjük a HTML kódot, és visszaadjuk a `code` mezőben.
                if (isCodeModel) {
                    const codeMatch = text.match(/<html[\s\S]*<\/html>/i) || text.match(/```html([\s\S]*?)```/i) || [null, text];
                    const code = codeMatch[1] || codeMatch[0] || text;
                    if (code) {
                        return { success: true, message: `Sikeres kódgenerálás (${CODE_TEST_TASKS.find(t => t.id === options?.codeTask)?.label || 'Galaga'}).`, code, testPrompt, testTask: 'code', codeTask: options?.codeTask };
                    }
                }

                return { success: !!text, message: `Puter.js válasz: "${text.substring(0, 200)}"`, testPrompt, testTask: effectiveTestTask };
            } catch (e: any) {
                const normalized = normalizePuterError(e);
                const msg = (normalized as any)?.message || String(e);
                // HIBA #2 javítás: 429 — kvóta kimerült specifikus üzenet.
                if (isQuotaError(msg)) {
                    return { success: false, message: handleQuotaError(msg) };
                }
                const needsLogin = msg.includes("401") || msg.toLowerCase().includes('auth') || msg.toLowerCase().includes('login') || msg.toLowerCase().includes('session') || msg.includes('PUTER_AUTH_REQUIRED');
                return { success: false, message: needsLogin ? 'Puter: Bejelentkezés szükséges (401)! Kérjük jelentkezz be a Puter ikonra kattintva.' : `Puter hiba: ${msg}` };
            }
        }

        if (providerId === 'pollinations') {
            try {
                // HIBA #3 javítás: a normalizált modell ID-t használjuk.
                const targetModel = normalizedModelId || 'openai';
                if (isImageModel) {
                    // JAVÍTÁS (2026-12-15): a teszt korábban csak URL-t épített
                    // (token nélkül, enhance alapértékkel) és ellenőrzés nélkül
                    // sikert jelentett — a böngésző a sebességkorlát
                    // placeholder-képét is „sikeres" képként mutatta. Most a
                    // valós generálással azonos úton megy: /api/image-gen proxy,
                    // mentett tokennel, és csak valódi képadatnál sikeres.
                    const seed = Math.floor(Math.random() * 1000000);
                    const lowerId = targetModel.toLowerCase();
                    const modelName = lowerId.includes('turbo') ? 'turbo' : 'flux';
                    const polliKey = getRawApiKey('pollinations');
                    const tokenParam = polliKey ? `&token=${encodeURIComponent(polliKey)}` : '';
                    const proxyUrl = `/api/image-gen?prompt=${encodeURIComponent(testPrompt)}`
                        + `&width=1024&height=1024&model=${encodeURIComponent(modelName)}&seed=${seed}`
                        + tokenParam + `&XTransformPort=3001`;
                    try {
                        const response = await fetch(proxyUrl);
                        const data = await response.json().catch(() => null);
                        if (response.ok && data?.success === true && typeof data.dataUrl === 'string' && data.dataUrl.startsWith('data:image/')) {
                            return { success: true, message: `Sikeres Pollinations képgenerálás [${modelName}].`, imageUrl: data.dataUrl, testPrompt, testTask: 'image' };
                        }
                        const errMsg = data?.error || `HTTP ${response.status}`;
                        if (response.status === 429 || isQuotaError(errMsg)) {
                            return { success: false, message: handleQuotaError(errMsg), testPrompt, testTask: 'image' };
                        }
                        return { success: false, message: `Pollinations képgenerálás hiba [${modelName}]: ${errMsg}`, testPrompt, testTask: 'image' };
                    } catch (e: any) {
                        return { success: false, message: `Pollinations képgenerálás hiba [${modelName}]: ${e?.message || e}`, testPrompt, testTask: 'image' };
                    }
                }
                // JAVÍTÁS (2026-11-01, Pollinations nem működik): A korábbi kód az
                // OpenAI-kompatibilis végpontot (text.pollinations.ai/openai/v1/chat/completions)
                // használta. A Gemini változat specifikációja szerint a Pollinations API:
                //   - Végpont: POST https://text.pollinations.ai/  (NEM /openai/v1/...)
                //   - Válasz: NYERS SZÖVEG (res.text()), NEM OpenAI JSON
                // MOSTANTÓL az egységes callPollinations() helper-t használjuk.
                const polliKey = getRawApiKey('pollinations');
                const polliResult = await callPollinations({
                    model: targetModel,
                    messages: [{ role: 'user', content: testPrompt }],
                    maxTokens: isCodeModel ? 8000 : 1000,
                    apiKey: polliKey,
                });
                if (!polliResult.ok) {
                    const errText = polliResult.errorText || polliResult.text || '';
                    if (polliResult.status === 429 || isPollinationsRateLimitText(errText) || isQuotaError(errText)) {
                        return { success: false, message: handleQuotaError(errText || polliResult.errorText || '') };
                    }
                    return { success: false, message: `Pollinations API hiba (${polliResult.status}): ${errText.substring(0, 150)}` };
                }
                let text = polliResult.text || "";
                // Ha a válasz JSON formátumban jön (choices[0].message.content),
                // kinyerjük a content mezőt. Ha nyers szöveg, úgy hagyjuk.
                // 4. javítási kör (2. rész): a reasoning mező SOHA nem lesz
                // teszt-válasz — csak a tényleges content számít.
                const trimmed = text.trim();
                let finishReason: string | undefined;
                let reasoningOnly = false;
                if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
                    try {
                        const jsonData = JSON.parse(trimmed);
                        const choice = jsonData.choices?.[0];
                        finishReason = choice?.finish_reason;
                        const contentText = choice?.message?.content || "";
                        const reasoningText = choice?.message?.reasoning || "";
                        if (contentText) {
                            text = contentText;
                        } else if (reasoningText) {
                            text = '';
                            reasoningOnly = true;
                        }
                    } catch { /* nem JSON — nyers szövegként hagyjuk */ }
                }
                // JAVÍTÁS (2026-11-01, "várj 45mp" hiba): A Pollinations "soft rate
                // limit" esetén HTTP 200-at ad, de a content a rate limit üzenet.
                // Ha text rate limit üzenet, kvóta hibaként adjuk vissza (NE sikerként).
                if (isPollinationsRateLimitStrict(text) || isPollinationsRateLimitText(text)) {
                    return { success: false, message: handleQuotaError(text) };
                }
                // HIBA JAVÍTÁS (2026-10-22): Kódolás teszt — code mező visszaadása.
                if (isCodeModel) {
                    const codeMatch = text.match(/<html[\s\S]*<\/html>/i) || text.match(/```html([\s\S]*?)```/i) || [null, text];
                    const code = codeMatch[1] || codeMatch[0] || text;
                    if (!code || code.trim() === '') {
                        return {
                            success: false,
                            message: `A modell üres választ adott (${finishReason || 'ismeretlen ok'}). ${finishReason === 'length' ? 'A modell kifogyott a tokenekből (reasoning modell). Próbáld meg újra, vagy használj nem-reasoning modellt.' : (reasoningOnly ? 'Csak gondolkodási (reasoning) szöveget adott, végső választ nem — a reasoning nem használható végső válaszként.' : 'Próbáld meg újra.')}`,
                            testPrompt, testTask: 'code', codeTask: options?.codeTask
                        };
                    }
                    return { success: true, message: `Sikeres kódgenerálás (${CODE_TEST_TASKS.find(t => t.id === options?.codeTask)?.label || 'Galaga'}).`, code, testPrompt, testTask: 'code', codeTask: options?.codeTask };
                }
                return { success: true, message: `Pollinations válasz: "${text.substring(0, 200)}"`, testPrompt, testTask: effectiveTestTask };
            } catch (e: any) {
                const msg = e?.message || String(e);
                // HIBA #2 javítás: 429 — kvóta kimerült specifikus üzenet.
                if (isQuotaError(msg)) {
                    return { success: false, message: handleQuotaError(msg) };
                }
                return { success: false, message: `Pollinations hiba: ${msg}` };
            }
        }

        // TASK-5: Egyéni szolgáltatók baseUrl-jének kikeresése.
        // Ha a providerId "custom-..." formátumú, a PROVIDER_BASE_URLS nem
        // tartalmazza az URL-t (az statikus fix provider-ekre vonatkozik csak).
        // Ilyenkor a localStorage.custom_providers tömbből keressük ki a
        // megfelelő custom provider baseUrl-jét.
        let baseUrl: string | undefined = getProviderApiBaseUrl(providerId);
        if (!baseUrl && providerId.startsWith('custom-')) {
            baseUrl = getCustomProviderBaseUrl(providerId);
        }
        if (!baseUrl) return { success: false, message: `Ismeretlen szolgáltató URL: ${providerId}` };

        // HIBA #3 javítás: a normalizált modell ID-t használjuk (eltávolított
        // `models/` prefix). Ezáltal a hibás 402/404 hibák elkerülhetők, mert
        // sok szolgáltató nem fogadja el a `models/` prefixet a chat végponton.
        const testModelId = normalizedModelId || (providerId === 'openai' ? 'gpt-4o-mini' :
            providerId === 'mistral' ? 'mistral-small-latest' :
                providerId === 'deepseek' ? 'deepseek-chat' :
                    providerId === 'grok' ? 'grok-3-mini-fast' : 
                        providerId === 'openrouter' ? 'google/gemini-3.8-flash:free' :
                        providerId === 'tokenra' ? 'ox-alpha' :
                        providerId === 'huggingface' ? 'meta-llama/Llama-3.1-8B-Instruct' : 'auto');

        const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            ...(providerId === 'tokenra' ? {} : { 'Authorization': `Bearer ${key}` })
        };
        // HIBA #4 javítás: OpenRouter kötelező fejlécek (HTTP-Referer + X-Title)
        // ezek nélkül 403-as hibát ad vissza.
        if (providerId === 'openrouter') {
            headers['HTTP-Referer'] = (typeof window !== 'undefined' && window.location?.origin) || 'https://storyalive.app';
            headers['X-Title'] = 'Story Alive Studio';
        }
        // Egyéni szolgáltatóként felvett helyi végpont (Bionic localhost):
        // tesztben is gondolkodás-kikapcsolás + kis token-keret, különben
        // a teszt percekig generál (2026-12-15 élő próba).
        const isLocalTestEndpoint = isLocalEndpointUrl(baseUrl);

        if (isAudioModel) {
            // JAVÍTÁS (2026-11-02, hang teszt nem működik): A korábbi kód a /audio/speech
            // végpont hibája esetén CSAK logolt és továbbment a szöveges tesztre (fallback).
            // Így a hang teszt sosem adott hangot vissza, csak szöveges választ. MOST:
            // ha a /audio/speech hibát ad, HIBÁT dobunk (nem csendben fallback), és a
            // felhasználó érthető hibaüzenetet kap. A Pollinations audio modelljei
            // (openai-audio) nem használják a /audio/speech végpontot — azokat a
            // text.pollinations.ai/ végpont kezeli, de ott a válasz nem lejátszható
            // audió, hanem szöveges leírás. Ezért a Pollinations audio modell tesztje
            // sikertelen lesz (a felhasználó látja, hogy nem támogatott).
            try {
                const res = await fetch(`${baseUrl}/audio/speech`, {
                    method: "POST",
                    headers,
                    body: JSON.stringify({
                        model: testModelId,
                        input: testPrompt,
                        voice: "alloy"
                    })
                });
                if (res.ok) {
                    const blob = await res.blob();
                    const url = URL.createObjectURL(blob);
                    return { success: true, message: "Sikeres hanggenerálás (TTS).", audioUrl: url, testPrompt, testTask: 'audio' };
                } else {
                    const err = await res.json().catch(() => ({}));
                    const errMsg = err.error?.message || res.statusText;
                    // HIBA #2 javítás: 429 — kvóta kimerült specifikus üzenet.
                    if (res.status === 429) {
                        return { success: false, message: handleQuotaError(errMsg) };
                    }
                    // JAVÍTÁS (2026-11-02): NE fallback szöveges tesztre, hanem hiba!
                    return { success: false, message: `TTS hiba (${res.status}) [${providerId}/${testModelId}]: ${errMsg}. A /audio/speech végpont nem támogatott ennél a szolgáltatónál, vagy a modell nem TTS modell.`, testPrompt, testTask: 'audio' };
                }
            } catch (e: any) {
                // JAVÍTÁS (2026-11-02): Ha a fetch maga hibázik (pl. végpont nem létezik),
                // hibát adunk vissza, NEM fallback szöveges tesztre.
                const errMsg = e?.message || String(e);
                return { success: false, message: `TTS végpont hiba [${providerId}/${testModelId}]: ${errMsg}. A /audio/speech végpont nem érhető el ennél a szolgáltatónál.`, testPrompt, testTask: 'audio' };
            }
        }

        if (isImageModel) {
            try {
                const res = await fetch(`${baseUrl}/images/generations`, {
                    method: "POST",
                    headers,
                    body: JSON.stringify({
                        model: testModelId,
                        prompt: testPrompt,
                        n: 1,
                        size: "1024x1024"
                    })
                });
                if (res.ok) {
                    const data = await res.json();
                    const url = data.data?.[0]?.url || data.data?.[0]?.b64_json || data[0]?.url || (Array.isArray(data) ? data[0]?.url : null);
                    const finalUrl = data.data?.[0]?.b64_json ? `data:image/png;base64,${data.data[0].b64_json}` : url;
                    if (finalUrl) return { success: true, message: "Sikeres képgenerálás.", imageUrl: finalUrl };
                } else {
                    const err = await res.json().catch(() => ({}));
                    const errMsg = err.error?.message || err.error || res.statusText;
                    // HIBA #2 javítás: 429 — kvóta kimerült specifikus üzenet.
                    if (res.status === 429) {
                        return { success: false, message: handleQuotaError(errMsg) };
                    }
                    if (err.error) {
                         return { success: false, message: `Képgenerálás hiba (${res.status}): ${err.error.message || err.error}` };
                    }
                }
            } catch (e: any) {
                logger.warn(`Képgenerálási végpont hiba (${providerId}), próbálkozás apró szöveges feladattal...`, "GlobalAI");
            }
        }
        if (isCodeModel) {
            try {
                // HIBA JAVÍTÁS (2026-10-22): A reasoning modelleknél a `content`
                // null lehet, és a válasz a `reasoning` mezőben van. max_tokens
                // 8000-re emelve, hogy a reasoning modellek is kapjanak elég tokenet.
                // HIBA JAVÍTÁS (2026-10-23): A `reasoning.effort: "low"` paraméter
                // 404-es hibát okozott az OpenRouter API-n (nem támogatja).
                // Eltávolítva — nem küldünk reasoning paramétert.
                const res = await fetch(`${baseUrl}/chat/completions`, {
                    method: "POST",
                    headers,
                    body: JSON.stringify({
                        model: testModelId,
                        messages: isLocalTestEndpoint ? withLocalNoThink([{ role: 'user', content: testPrompt }], testModelId) : [{ role: 'user', content: testPrompt }],
                        max_tokens: isLocalTestEndpoint ? 2048 : 8000,
                        ...(isLocalTestEndpoint ? localThinkingRequestFields(testModelId) : {})
                    })
                });
                if (res.ok) {
                    const data = await res.json();
                    const choice = data.choices?.[0];
                    // 4. javítási kör (2. rész): a reasoning mező SOHA nem
                    // kerül a teszt-válaszba. Csak a content számít.
                    const parts = readAssistantParts(choice);
                    const text = parts.content;
                    const finishReason = parts.finishReason;
                    const reasoningOnly = !parts.content && !!parts.reasoning;
                    const codeMatch = text.match(/<html[\s\S]*<\/html>/i) || text.match(/```html([\s\S]*?)```/i) || [null, text];
                    const code = codeMatch[1] || codeMatch[0] || text;
                    if (!code || code.trim() === '') {
                        return {
                            success: false,
                            message: `A modell üres választ adott (${describeFinishReason(finishReason)}). ${isTruncatedFinishReason(finishReason)
                                ? 'A modell kifogyott a tokenekből (reasoning modell). Próbáld meg újra, vagy használj nem-reasoning modellt.'
                                : (reasoningOnly
                                    ? 'Csak gondolkodási (reasoning) szöveget adott, végső választ nem — a reasoning nem használható végső válaszként.'
                                    : 'Próbáld meg újra.')}`,
                            testPrompt, testTask: 'code', codeTask: options?.codeTask
                        };
                    }
                    return { success: true, message: `Sikeres kódgenerálás (${CODE_TEST_TASKS.find(t => t.id === options?.codeTask)?.label || 'Galaga'}).`, code, testPrompt, testTask: 'code', codeTask: options?.codeTask };
                } else {
                    // HIBA #2 javítás: 429 — kvóta kimerült specifikus üzenet.
                    if (res.status === 429) {
                        const err = await res.json().catch(() => ({}));
                        return { success: false, message: handleQuotaError(err.error?.message || res.statusText) };
                    }
                }
            } catch (e) {
                logger.warn(`Kódgenerálási hiba (${providerId}), fallback...`, "GlobalAI");
            }
        }

        if (isVisionModel || isOCRModel) {
            try {
                const res = await fetch(`${baseUrl}/chat/completions`, {
                    method: "POST",
                    headers,
                    body: JSON.stringify({
                        model: testModelId,
                        messages: [{ 
                            role: 'user', 
                            content: [
                                { type: "text", text: testPrompt },
                                { type: "image_url", image_url: { url: `data:image/png;base64,${TEST_IMAGE_B64}` } }
                            ] 
                        }],
                        max_tokens: 300
                    })
                });
                if (res.ok) {
                    const data = await res.json();
                    const text = data.choices?.[0]?.message?.content || "";
                    return { success: !!text, message: `Vizuális elemzés sikeres. Válasz: "${text.substring(0, 250)}"`, imageUrl: `data:image/png;base64,${TEST_IMAGE_B64}` };
                } else {
                    // HIBA #2 javítás: 429 — kvóta kimerült specifikus üzenet.
                    if (res.status === 429) {
                        const err = await res.json().catch(() => ({}));
                        return { success: false, message: handleQuotaError(err.error?.message || res.statusText), imageUrl: `data:image/png;base64,${TEST_IMAGE_B64}` };
                    }
                }
            } catch (e) {
                logger.warn(`Vizuális teszt hiba (${providerId}), fallback...`, "GlobalAI");
                return { success: false, message: `Vizuális teszt hiba: ${e}`, imageUrl: `data:image/png;base64,${TEST_IMAGE_B64}` };
            }
        }
        // HIBA JAVÍTÁS (2026-11-01): A korábbi max_tokens: 200 TÚL ALACSONY volt
        // a reasoning modelleknek (pl. nvidia/nemotron-3.5-*)! A reasoning modellek
        // a gondolkodási tokeneket is a max_tokens keretből fogyasztják — 200 token
        // alatt a modell minden tokenjét a GONDOLKODÁSRA használja, és nem marad
        // token a válaszra. Ezért jött a "Kapcsolat sikeres, de nem adott választ"
        // hiba. Most 4000 token — elég a gondolkodáshoz ÉS a válaszhoz is.
        const res = await fetch(`${baseUrl}/chat/completions`, {
            method: "POST",
            headers,
            body: JSON.stringify({
                model: testModelId,
                messages: isLocalTestEndpoint ? withLocalNoThink([{ role: 'user', content: testPrompt }], testModelId) : [
                    { role: 'user', content: testPrompt }
                ],
                max_tokens: isLocalTestEndpoint ? 512 : 4000,
                ...(isLocalTestEndpoint ? localThinkingRequestFields(testModelId) : {})
            })
        });

        if (res.ok) {
            const data = await res.json();
            // USER REQUESTED: Identification of models and better results
            // HIBA JAVÍTÁS (2026-10-03): A `text.substring is not a function`
            // hiba előfordulhat, ha a API válasz nem standard formátumú — pl.
            // ha `data.choices[0].message.content` nem létezik, de a fallback
            // (data.choices[0].message) egy objektum, akkor `text` egy objektum
            // lesz, és a `.substring()` hívás "not a function" hibát dob.
            // Most mindig biztosítjuk, hogy `text` string legyen.
            const textRaw: any = data.choices?.[0]?.message?.content
                              || data.choices?.[0]?.text
                              || data.text
                              || data.output
                              || data.response
                              || "";
            let text: string;
            if (typeof textRaw === 'string') {
                text = textRaw;
            } else if (Array.isArray(textRaw)) {
                // Néhány API (pl. Claude, OpenAI újabb) content blocks formátumban
                // válaszol: [{ type: 'text', text: '...' }, ...]
                text = textRaw
                    .map((part: any) =>
                        typeof part === 'string' ? part :
                        part?.text || part?.content || ''
                    )
                    .join('');
            } else if (textRaw && typeof textRaw === 'object') {
                // Ha maga a message objektum jött vissza (nem a content),
                // próbáljuk kinyerni a leggyakoribb mezőkből.
                text = textRaw.text || textRaw.content || textRaw.message || JSON.stringify(textRaw);
            } else {
                text = String(textRaw ?? "");
            }

            // 4. javítási kör (2. rész): a `reasoning` mező SOHA nem lesz
            // teszt-válasz. Ha a content üres, a teszt sikertelen — világos
            // indoklással (token-kimerülés vagy csak-gondolkodás).
            const testChoice = data.choices?.[0];
            const testParts = readAssistantParts(testChoice);
            const testFinishReason = testParts.finishReason;
            const testReasoningOnly = !testParts.content && !!testParts.reasoning;
            // Csak akkor írjuk felül a korábban kinyert szöveget, ha van
            // choices[0] (OpenAI-kompatibilis válasz). A content az egyetlen
            // elfogadható forrás; a reasoning SOHA nem végső válasz.
            if (testChoice) {
                text = testParts.content;
            }

            // Megpróbáljuk megkeresni a modell barátságos nevét
            const modelRegistry = getAvailableModels();
            const modelInfo = modelRegistry.find(m => m.id === testModelId || m.id === modelId);
            const modelDisplayName = modelInfo?.displayName || testModelId;

            if (!text) {
                logger.warn(`Üres válasz érkezett (${providerId}). Nyers adat: ${JSON.stringify(data).substring(0, 500)}`, "GlobalAI");
            }

            logger.info(`TESZT VÁLASZ (${providerId.toUpperCase()}): ${text.substring(0, 100)}...`, "GlobalAI");

            // A reasoning mező SOHA nem lesz teszt-válasz (4. kör, 2. rész).
            // A testReasoningOnly / testFinishReason alapján adunk magyarázatot.

            return {
                // HIBA JAVÍTÁS (2026-11-01, "SIKERES DE NINCS VÁLASZ"): Korábban
                // `success: text.length > 0 || !!data.id` volt — vagyis ha az API
                // visszaadott egy response ID-t (ami már akkor is történik, ha a
                // HTTP hívás technikailag sikeres), a teszt SIKERES-nek jelzte a
                // modellt még akkor is, ha egyetlen karakter válasz sem jött.
                // A felhasználó így zöld "Sikeres" jelzést látott üres válasznál.
                // MOST: csak akkor sikeres a SZÖVEGES teszt, ha ténylegesen van
                // válaszszöveg. Az üres válasz világos magyarázattal sikertelen.
                // A reasoning mező SOHA nem számít válasznak (4. kör, 2. rész).
                success: text.length > 0,
                message: text
                    ? `[${modelDisplayName}] Válasz: "${text.substring(0, 250)}"`
                    : `[${modelDisplayName}] ${isTruncatedFinishReason(testFinishReason)
                        ? 'A modell kifogyott a tokenekből (finish_reason: length) — reasoning modell, amely a gondolkodásra használta az összes tokent. Próbáld újra, vagy válassz nem-reasoning modellt!'
                        : (testReasoningOnly
                            ? 'A modell csak gondolkodási (reasoning) szöveget adott, végső választ nem. A reasoning nem használható végső válaszként — próbáld újra, vagy válassz másik modellt.'
                            : 'Kapcsolat sikeres, de a modell nem küldött szöveges választ (Multimodális/Kép modell?).')}`
            };
        } else {
            const errData = await res.json().catch(() => ({}));
            let errMsg = errData.error?.message || res.statusText;
            
            // Specifikus Gemini hiba kezelés
            if (errMsg.toLowerCase().includes("api key expired") || errMsg.toLowerCase().includes("api_key_invalid")) {
                errMsg = "A Google Gemini API kulcsa lejárt vagy érvénytelen. Kérjük, frissítsd a Beállítások -> AI Szolgáltatók menüben!";
            }
            // HIBA #3 javítás: 402 (Payment Required) specifikus hibaüzenet.
            // Ez általában azt jelenti, hogy a fióknak nincs elég kreditje
            // (OpenRouter, DeepSeek, stb.) vagy a modell fizetős.
            // HIBA JAVÍTÁS (2026-11-01): Pontosított üzenet — a felhasználónak
            // LEHET kredite, csak ez a konkrét modell drágább, mint amennyi
            // rendelkezésre áll. Nem minden modell ingyenes ('.free' szuffixum)!
            if (res.status === 402) {
                const isFreeModel = testModelId.includes(':free') || testModelId.endsWith('free');
                if (providerId === 'openrouter') {
                    errMsg = isFreeModel
                        ? `OpenRouter (402): Ez a 'free' modell átmenetileg nem elérhető (kvóta limitek). Próbáld később vagy másik ':free' modellel!`
                        : `OpenRouter (402): Nincs elég kredit EZEN modellhez (fizetős modell!). Lehetőségek: (1) válassz ':free' modellt, (2) töltsd fel a kreditedet: https://openrouter.ai/credits — Ellenőrzött kredit: https://openrouter.ai/credits`;
                } else if (providerId === 'huggingface') {
                    errMsg = `HuggingFace: nincs elég kredit / a modell fizetős (402). Ellenőrizd a https://huggingface.co/settings/billing oldalt!`;
                } else {
                    errMsg = `Fizetés szükséges (402): A fióknak nincs elég kreditje EHHEZ a modellhez, vagy a modell fizetős. (${errMsg})`;
                }
            }
            // HIBA #3 javítás: 401/403 — auth probléma esetén egyértelmű üzenet.
            if (res.status === 401 || res.status === 403) {
                errMsg = `Érvénytelen vagy hiányzó API kulcs (${res.status}). Ellenőrizd a beállításokban megadott kulcsot! (${errMsg})`;
            }
            // HIBA #3 javítás: 404 — a modell nem létezik vagy rossz az ID.
            // HIBA JAVÍTÁS (2026-10-03): Ha a 404 egy image/video/audio/code
            // tesztnél jön, az NEM azt jelenti, hogy a modell nem létezik —
            // csak azt, hogy a modell NEM TÁMOGGATJA a kért funkciót (pl. egy
            // text modell nem tud képet generálni). Korábban a felhasználó
            // azt látta, hogy "modell nem található", ami ellentmondott annak,
            // hogy egy korábbi (text) teszt sikeres volt.
            if (res.status === 404) {
                // Ha a teszt egy nem-text funkció (image/video/audio/code),
                // és a 404-es hiba jön, az valószínűleg azt jelenti, hogy a
                // modell nem támogatja ezt a funkciót — nem azt, hogy nem
                // létezik. Adjunk egyértelmű üzenetet.
                if (effectiveTestTask === 'image') {
                    errMsg = `A modell nem található vagy nem támogatja a képgenerálást (404). Ez valószínűleg egy szöveges modell, nem image modell. Próbáld text teszttel! (Modell: "${testModelId}")`;
                } else if (effectiveTestTask === 'video') {
                    errMsg = `A modell nem található vagy nem támogatja a videogenerálást (404). Ez valószínűleg egy szöveges modell, nem video modell. Próbáld text teszttel! (Modell: "${testModelId}")`;
                // TAKARÍTÁS (2026-11-07, tsc): a korábbi 'audio' ág itt elérhetetlen
                // volt — a hangteszteket a fenti dedikált audio blokkok (Google TTS
                // speechConfig / OpenAI audio/speech) teljesen lekezelik és return/
                // throw időben, ezért a 404-kezelő ide már nem kaphat 'audio' értéket.
                } else if (effectiveTestTask === 'code') {
                    errMsg = `A modell nem található vagy nem támogatja a kódgenerálást (404). Próbáld text teszttel! (Modell: "${testModelId}")`;
                } else if (effectiveTestTask === 'vision' || effectiveTestTask === 'ocr') {
                    errMsg = `A modell nem támogatja a vizuális bemenetet (404). Válassz egy vision-képes modellt (pl. gemini-3.8-flash, gpt-4o, claude-3.5-sonnet)! (Modell: "${testModelId}")`;
                } else {
                    errMsg = `A modell nem található (404): "${testModelId}". Lehet, hogy a modell ID helytelen (pl. 'models/' prefix), vagy a modellt már eltávolították.`;
                }
            }
            // HIBA #2 javítás: 429 (Too Many Requests / Rate Limit) — a modell
            // ingyenes kvótája kimerült. Egyértelmű üzenet a felhasználónak.
            if (res.status === 429) {
                errMsg = handleQuotaError(errMsg);
            }
            // HIBA JAVÍTÁS (2026-10-03): 400 (Bad Request) — specifikus üzenet.
            // Ez általában azt jelenti, hogy a kérés formátuma rossz, vagy a
            // modell nem támogatja a kért funkciót (pl. max_tokens túl magas,
            // rossz paraméter, nem támogatott vision input, stb.).
            if (res.status === 400) {
                // Próbáljuk meg kinyerni a specifikus hibaüzenetet a válaszból.
                let detailMsg = errMsg;
                if (errData?.error?.code) detailMsg += ` [kód: ${errData.error.code}]`;
                // Gyakori 400 okok és javaslatok:
                const lowerMsg = (errMsg || '').toLowerCase();
                if (lowerMsg.includes('context_length') || lowerMsg.includes('token')) {
                    detailMsg = `A bemeneti szöveg túl hosszú ehhez a modellhez (400). A modell context ablaka nem elég nagy. Próbáld meg rövidebb tesztszöveggel, vagy válassz nagyobb context ablakú modellt.`;
                } else if (lowerMsg.includes('vision') || lowerMsg.includes('image')) {
                    detailMsg = `Ez a modell nem támogatja a képi bemenetet (400). Válassz egy vision-képes modellt (pl. gemini-3.8-flash, gpt-4o, claude-3.5-sonnet), vagy kapcsolj ki minden vizuális tesztet.`;
                } else if (lowerMsg.includes('max_tokens') || lowerMsg.includes('max output')) {
                    detailMsg = `A megadott max_tokens érték túl magas ehhez a modellhez (400). Csökkentsd a Beállításokban a "Max output tokens" értéket.`;
                } else if (lowerMsg.includes('model') && lowerMsg.includes('deprecat')) {
                    detailMsg = `Ez a modell elavult (400). Válassz egy újabb verziót a ModelManager-ben!`;
                } else {
                    detailMsg = `Érvénytelen kérés (400): ${errMsg}. Ez általában a modell paraméterezési hibájára utal — ellenőrizd a modell beállításait (max_tokens, temperature, stopSequences).`;
                }
                errMsg = detailMsg;
            }
            
            return { success: false, message: `Hiba (${res.status}): ${errMsg}` };
        }
    } catch (e: any) {
        // HIBA JAVÍTÁS (2026-10-03): A "Failed to fetch" hiba oka lehet:
        // 1. CORS — az OpenRouter és más szolgáltatók bizonyos preview
        //    környezetekben nem engedélyezik a böngészős hívásokat.
        // 2. Hálózati blokkolás (pl. firewall, proxy).
        // 3. Érvénytelen API kulcs (de ez általában 401-es hibát ad, nem
        //    "Failed to fetch"-et).
        // 4. A böngésző blokkolja a HTTP-Referer/X-Title headereket.
        //
        // MEGOLDÁS: egyértelmű hibaüzenet, ami segít a felhasználónak.
        const errName = (e?.name || '').toLowerCase();
        const errMsg = e?.message || String(e);
        // "Failed to fetch" a böngésző standard hibaüzenete hálózati/CORS
        // hibák esetén. Ez nagyon gyakori, és a felhasználó számára
        // értelmezhetetlen — adjunk egyértelmű üzenetet.
        if (errName === 'typeerror' || /failed to fetch|networkerror/i.test(errMsg)) {
            let helpfulMsg = `Hálózati hiba (Failed to fetch): nem sikerült csatlakozni a(z) ${providerId} API-hoz. Lehetséges okok:\n`;
            helpfulMsg += `1. CORS blokkolás — ha a preview linket használod, a böngésző blokkolhatja a hívást. Próbáld saját gépen futtatni az appot.\n`;
            helpfulMsg += `2. Érvénytelen API kulcs — ellenőrizd a kulcsot a Beállítások → Szolgáltatók menüben (használd a "szem" ikont a megtekintéshez).\n`;
            if (providerId === 'openrouter') {
                helpfulMsg += `3. OpenRouter specifikus: kötelező HTTP-Referer és X-Title headerek — ha a böngésző blokkolja ezeket, a hívás megbukik.\n`;
            }
            helpfulMsg += `4. Hálózati probléma — ellenőrizd az internetkapcsolatot.`;
            logger.error(`[testConnection] ${helpfulMsg} (provider=${providerId}, error=${errMsg})`, "GeminiBase");
            return { success: false, message: helpfulMsg };
        }
        logger.error(`Kapcsolódási teszt hiba (${providerId}): ${e}`, "GeminiBase");
        return { success: false, message: `Hiba: ${e.message || String(e)}` };
    }
};

export const compressImage = async (dataUrl: string, maxWidth: number = 640, quality: number = 0.6): Promise<string> => {
    return new Promise((resolve) => {
        if (typeof document === 'undefined') return resolve(dataUrl);
        const img = new Image();
        img.crossOrigin = "Anonymous";
        img.onload = () => {
            const canvas = document.createElement('canvas');
            let width = img.width, height = img.height;
            if (width > maxWidth) { height = Math.round(height * (maxWidth / width)); width = maxWidth; }
            canvas.width = width; canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) return resolve(dataUrl);
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = () => resolve(dataUrl);
        img.src = dataUrl;
    });
};

export const fetchProviderModels = async (providerId: string): Promise<ModelCapability[]> => {
    if (providerId === 'tokenra' && !(await refreshTokenraKeyStatus())) return [];
    // TASK-5: Egyéni szolgáltatók (custom-<id>) modell listája.
    // A custom provider-eknél nem küldünk GET /models kérést a szervernek —
    // a felhasználó maga adta meg a modell ID-kat a hozzáadás modalban.
    // Ezeket a localStorage.custom_providers tömbből olvassuk ki, és
    // visszaadjuk ModelCapability[] formában, hogy a ModelManager
    // képes legyen megjeleníteni őket.
    if (providerId.startsWith('custom-')) {
        const customProvider = getCustomProviderById(providerId);
        if (!customProvider) return [];
        return customProvider.models.map(modelId => ({
            id: modelId,
            displayName: modelId,
            description: `${customProvider.name} egyéni modell`,
            providerId: providerId,
            isPro: false,
            isThinking: false,
            isFast: true,
            isImagen: false,
            isVeo: false,
            isTTS: false,
            type: '📝',
            cost: '🔑',
            testTask: 'text' as const,
            contextWindow: 0,
            usageSnippet: '',
            bestFor: 'Egyéni'
        }));
    }

    if (providerId === 'google') {
        await refreshAvailableModels();
        return dynamicModels;
    }
    
    if (providerId === 'pollinations') {
        try {
            // JAVÍTÁS (2026-11-01): A gen.pollinations.ai/v1/models végpont helyett
            // a Gemini specifikáció szerinti text.pollinations.ai/models végpontot
            // használjuk az új fetchPollinationsModels helper-rel.
            // JAVÍTÁS (2026-11-01, Pollinations modell nem marad meg): A text.pollinations.ai/models
            // API 'name' mezőt ad vissza, nem 'id'-t. m.id || m.name használat, konzisztensen
            // a refreshAvailableModels ággal.
            const polliKey = getRawApiKey('pollinations');
            const modelList = await fetchPollinationsModels(polliKey);
            const polliModels = modelList.map((m: any) => {
                const rawId = (m.id || m.name || '').toString();
                return {
                    id: rawId,
                    displayName: m.title ? `${m.title} (Pollinations)` : `${rawId} (Pollinations)`,
                    description: m.description || 'Pollinations AI modell',
                    providerId: 'pollinations',
                    isPro: false,
                    isThinking: !!m.reasoning,
                    isFast: !m.reasoning,
                    isImagen: false,
                    isVeo: false,
                    isTTS: false,
                    type: '📝',
                    // HIBA JAVÍTÁS (2026-10-03): A Pollinations minden modellje
                    // ingyenes — korábban a `cost` nem volt beállítva, így a
                    // felhasználó nem látta őket az "ingyenes" szűrővel. Most
                    // egyértelműen 🆓 jelzést kapnak.
                    cost: m.paid_only ? '💰' : '🆓',
                    testTask: 'text' as const,
                    contextWindow: m.context_length || 0,
                    usageSnippet: '',
                    bestFor: 'Pollinations'
                };
            }).filter((m: any) => m.id);
            // Registration
            polliModels.forEach((m: any) => registerModelProvider(m.id, 'pollinations', { onlyIfAbsent: true }));
            return polliModels;
        } catch (e) {
            logger.error("Hiba a Pollinations modellek lekérésekor", "GeminiBase");
        }
        return [];
    }

    if (providerId === 'puter') {
            const puter = await getPuter();
        try {
            // Puter SDK uses listModels() instead of getModels()
            const puterModels = await (puter as any).ai.listModels();
            if (puterModels && Array.isArray(puterModels)) {
                // JAVÍTÁS (2026-12-15): korábban MINDEN Puter modell
                // testTask:'text' volt, így a képi modellek (pl.
                // google/gemini-2.5-flash-image-preview) is szöveges tesztet
                // kaptak. Most közös besoroló (inferModelTask) dönt.
                return puterModels.map((m: any) => {
                    const id = m.id || m.name;
                    const task = inferModelTask(id || '');
                    return {
                        id,
                        displayName: m.name || m.id,
                        description: m.description || `Puter.js (${m.provider || 'AI'}) modell`,
                        providerId: 'puter',
                        isPro: false,
                        isThinking: false,
                        isFast: true,
                        isImagen: task === 'image',
                        isVeo: task === 'video',
                        isTTS: task === 'audio',
                        type: task === 'image' ? '🎨' : task === 'video' ? '🎬' : task === 'audio' ? '🔊' : task === 'code' ? '💻' : '📝',
                        // HIBA JAVÍTÁS (2026-10-03): A Puter minden modellje ingyenes
                        // (a Puter.js sandbox free) — jelöljük 🆓 jelzéssel.
                        cost: '🆓',
                        testTask: task,
                        contextWindow: 0,
                        usageSnippet: '',
                        bestFor: 'Ingyenes (Puter.js)'
                    };
                });
            }
        } catch (e) {
            logger.warn("Nem sikerült lekérni a Puter modelleket (listModels), statikus lista használata.", "GeminiBase");
        }
        return ALL_STATIC_MODELS.filter(m => m.providerId === 'puter');
    }

    const key = getRawApiKey(providerId);
    const baseUrl = getProviderApiBaseUrl(providerId);
    if (!key || !baseUrl) return [];

    try {
        const res = await fetch(`${baseUrl}/models`, {
            headers: providerId === 'tokenra' ? {} : { 'Authorization': `Bearer ${key}` }
        });
        if (res.ok) {
            const contentType = res.headers.get("content-type");
            if (!contentType || !contentType.includes("application/json")) {
                return [];
            }
            const data = await res.json();
            const rawModels = Array.isArray(data) ? data : (data.data || data.models || []);
            const seen = new Set<string>();

            // HIBA JAVÍTÁS (2026-10-03): Az ingyenes modellek felismerésének
            // javítása. Korábban a `cost` nem volt beállítva a letöltött
            // modelleknél, így a felhasználó nem látta őket az "ingyenes"
            // szűrővel. Most a következő szabályok alapján automatikusan
            // 🆓 jelzést kapnak:
            //   1. Modell ID végződése `:free` (OpenRouter ingyenes modellek,
            //      pl. `meta-llama/llama-3.1-8b-instruct:free`)
            //   2. Modell ID tartalmazza a "free" szót (kis/nagybetű független)
            //   3. Provider ingyenes (pollinations, puter — már kezelve fentebb)
            // Egyébként a modellt fizetősnek jelöljük (💰), kivéve ha a
            // provider nem igényel kulcsot (pl. Google AI Studio ingyenes
            // kvótával rendelkezik, de ott a statikus registry-ben már meg
            // van adva a cost).
            const inferCost = (modelId: string, provider: string): string => {
                const lower = (modelId || '').toLowerCase();
                if (lower.endsWith(':free') || lower.includes('/free') || lower.includes('-free')) return '🆓';
                if (lower === 'free' || lower.includes('free-tier')) return '🆓';
                // Ha a provider 'huggingface', a modellek ingyenesek lehetnek,
                // de nem mindig — inkább nem jelöljük őket automatikusan.
                // Ha a provider 'mistral', a 'open-mistral-' és 'mistral-tiny'
                // ingyenesek lehetnek, de ezt nem lehet biztosan tudni.
                // Alapértelmezett: nem jelöljük (a UI majd nem mutat 🆓 jelet).
                return '';
            };

            // HIBA JAVÍTÁS (2026-10-03): A modell `type` (emoji) és `testTask`
            // automatikus kinyerése az ID-ből, ha a provider nem adja meg. Ez
            // segít a funkció-szűrésnek (text/image/video/audio/code).
            // JAVÍTÁS (2026-12-15): közös besoroló (aiConstants.inferModelTask),
            // a *-image / banana modelleket is felismeri képi modellként.
            const inferType = (modelId: string): string => {
                const task = inferModelTask(modelId);
                return task === 'image' ? '🎨' : task === 'audio' ? '🔊' : task === 'video' ? '🎬' : task === 'code' ? '💻' : '📝';
            };
            const inferTestTask = (modelId: string): string => inferModelTask(modelId);

            const fetchedModels: ModelCapability[] = rawModels
                .map((m: any) => {
                    const id = m.id || m.name;
                    const inferredCost = inferCost(id, providerId);
                    const inferredType = m.type || inferType(id);
                    const inferredTask = m.testTask || inferTestTask(id);
                    return {
                        id,
                        displayName: m.id || m.name,
                        description: m.description || '',
                        providerId,  // KRITIKUS FIX: az igazolt providerId legyen eltárolva
                        isPro: false,
                        isThinking: !!(m.reasoning || (m.id || '').toLowerCase().includes('think')),
                        isFast: !(m.reasoning),
                        isImagen: inferredTask === 'image',
                        isVeo: inferredTask === 'video',
                        isTTS: inferredTask === 'audio',
                        type: inferredType,
                        cost: inferredCost || (m.cost || ''),
                        testTask: inferredTask,
                        contextWindow: m.context_length || m.context_window || 0,
                        usageSnippet: '',
                        bestFor: ''
                    };
                })
                .filter((m: any) => {
                    if (seen.has(m.id)) return false;
                    seen.add(m.id);
                    return true;
                });

            // KRITIKUS FIX: A letöltött modelleket belerakjuk a dynamicModels-be,
            // hogy inferProviderFromModelId és getAvailableModels megtalálja őket
            const existingIds = new Set(dynamicModels.map(m => m.id));
            for (const model of fetchedModels) {
                if (!existingIds.has(model.id)) {
                    dynamicModels.push(model);
                    // Mentjük a localStorage-ba is a perzisztencia érdekében
                    registerModelProvider(model.id, providerId, { onlyIfAbsent: true });
                }
            }

            return fetchedModels;
        }
    } catch (e) {
        logger.error(`Hiba a modellek lekérésekor (${providerId}): ${e}`, "GeminiBase");
    }
    return [];
};

// ════════════════════════════════════════════════════════════════════════
// HELYI MODELL API KLIENT (Local LLM — Ollama / LM Studio / Bionic / Custom)
// ════════════════════════════════════════════════════════════════════════
// A helyi backendek OpenAI-kompatibilis chat végpontot kínálnak. A különbség
// a modell-listázó végpontban és az alapértelmezett portban van:
//   - Ollama: GET http://localhost:11434/api/tags
//   - LM Studio: GET http://localhost:1234/v1/models
//   - Bionic: GET http://localhost:1235/v1/models
//
// A callLocalLLM() minden esetben ugyanazt a POST /v1/chat/completions
// végpontot hívja — a felhasználó által megadott (vagy típus alapján
// alapértelmezett) URL alapján.

/**
 * Típus → alapértelmezett baseURL leképezés.
 * A felhasználó felülírhatja ezt a Beállítások panelen.
 */
export const LOCAL_LLM_DEFAULT_URLS: Record<LocalLLMType, string> = {
    ollama: 'http://localhost:11434/v1',
    lmstudio: 'http://localhost:1234/v1',
    bionic: 'http://localhost:1235/v1',
    gpt4all: 'http://localhost:4891/v1',
    // LM Playground (Android, LMPlayground-API): a szerver a telefon WiFi
    // IPv4 címéhez köt (NEM a 127.0.0.1-hez!), alapértelmezett port 8080.
    // A felhasználónak a Beállításokban meg kell adnia a tényleges címet
    // (pl. http://192.168.1.50:8080/v1) és a generált Bearer kulcsot.
    lmplayground: 'http://192.168.1.50:8080/v1',
    // PocketPal AI (Android, v1.23.0+, PR #990): alapból loopback, a Settings
    // → Local API server "LAN" kapcsolójával köt a telefon WiFi IPv4 címéhez.
    // A port a Settings-ben konfigurálható (a példák 8080-at használnak).
    // Nyílt forrású/GitHub Release buildben ingyenes; bolti buildben Plus.
    pocketpal: 'http://192.168.1.50:8080/v1',
    custom: 'http://localhost:8080/v1'
};

/**
 * Visszaadja egy adott típushoz tartozó alapértelmezett URL-t.
 * Használat: ha a felhasználó vált a típus dropdown-ban, az URL mező
 * automatikusan frissüljön ezzel az értékkel (ha még nem módosította).
 */
export const getLocalLLMDefaultUrl = (type: LocalLLMType): string => {
    return LOCAL_LLM_DEFAULT_URLS[type] || LOCAL_LLM_DEFAULT_URLS.ollama;
};

/**
 * Normalizálja a baseURL-t — eltávolítja a végéről a felesleges perjeleket,
 * hogy a `${baseUrl}/chat/completions` összerakásakor ne legyen dupla "//".
 */
const normalizeBaseUrl = (url: string): string => {
    return (url || '').trim().replace(/\/+$/, '');
};

/**
 * M22 (2026-11-16, LM Playground Android támogatás): a helyi szerverek
 * Bearer API kulcsának kezelése. Az LM Playground (LMPlayground-API, Android)
 * helyi API szervere MINDEN kérésnél KÖTELEZŐEN elvárja az
 * "Authorization: Bearer <kulcs>" fejlécet (időbiztos összehasonlítás, hiánya
 * esetén 401 "Incorrect API key provided."). A kulcsot az LM Playground
 * Settings → Local API server képernyőjén találja/generálhatja a felhasználó.
 *
 * Ez a segéd a beállításokból olvassa a localLLMApiKey mezőt, és a
 * proxy-nak átadható fejléc-objektumot ad vissza:
 *  - { Authorization: 'Bearer <kulcs>' } ha van kulcs,
 *  - {} ha nincs (Ollama/GPT4All nem használnak kulcsot).
 *
 * FONTOS (CORS): az LM Playground szerver NEM küld Access-Control-Allow-Origin
 * fejlécet és NEM kezel OPTIONS preflight-ot — ezért böngészőből KÖZVETLENÜL
 * sosem hívható; CSAK a szerver-oldali proxy-n keresztül (a proxy szerver→szerver
 * kérésként továbbítja az Authorization fejlécet, CORS nem érinti).
 */
const getLocalLLMAuthHeaders = (): Record<string, string> => {
    const settings = getProviderSettings();
    const key = (settings.localLLMApiKey || '').trim();
    if (!key) return {};
    return { Authorization: `Bearer ${key}` };
};

const getLocalLLMSetupInstructions = (type: LocalLLMType, url: string): string => {
    if (type === 'bionic') {
        return `Bionic beállítás: indítsd el a Bionicot, engedélyezd benne a helyi OpenAI-kompatibilis API-t, ellenőrizd a portot (alapértelmezés: 1235), majd tölts be egy modellt. A StoryAlive nem tudja a Bionic alkalmazást telepíteni vagy elindítani. Beállított API-kulcs esetén add meg a Helyi modellek API-kulcs mezőjében.`;
    }
    if (type === 'lmstudio') {
        return `LM Studio: indítsd el az alkalmazást, tölts be egy modellt, majd a Developer → Start Server pontban indítsd el a szervert (${url}).`;
    }
    if (type === 'ollama') {
        return `Ollama: indítsd el az Ollama alkalmazást vagy futtasd az 'ollama serve' parancsot, majd ellenőrizd, hogy a modell telepítve van.`;
    }
    return `Ellenőrizd, hogy a kiválasztott helyi szolgáltatás fut-e, a megadott URL helyes-e (${url}), és van-e betöltött modell.`;
};

/**
 * Lekérdezi a helyi szervertől az elérhető modellek listáját.
 *
 * Implementáció szerinti végpont:
 *  - Ollama:   GET {baseUrl}/api/tags     → { models: [{ name, size, ... }] }
 *  - LM Studio: GET {baseUrl}/v1/models   → { data: [{ id, ... }] }
 *  - GPT4All:  GET {baseUrl}/v1/models    → { data: [{ id, ... }] }
 *  - Custom:   GET {baseUrl}/v1/models    → OpenAI kompatibilis formátum
 *
 * Megjegyzés: az Ollama "baseUrl"-e a http://localhost:11434 (a /v1 nélkül),
 * de az OpenAI-kompatibilis végpontot a /v1/chat/completions-on kínálja.
 * A model-listázás viszont a /api/tags végponton történik. Ezért a
 * getLocalLLMModels() a TÍPUS alapján dönti el, melyik végpontot hívja.
 *
 * HIBA #5 javítás:
 *  - Timeout: 5 másodperc (korábban 10s volt, túl hosszú volt).
 *  - URL alapú auto-detektálás: ha a port 11434 (Ollama alapértelmezett),
 *    akkor is /api/tags végpontot használunk, ha a típus nem 'ollama'.
 *  - Egyértelmű hibaüzenet: ha a szerver nem érhető el, a hibaüzenet
 *    tartalmazza a próbált URL-t és a típus-tippelet is.
 *
 * @param options Opcionális: típusspecifikus felülírás (type, url, signal)
 * @returns A modellek listája (id + metaadatokkal), vagy üres tömb hiba esetén
 */
export async function getLocalLLMModels(options?: {
    type?: LocalLLMType;
    url?: string;
    signal?: AbortSignal;
}): Promise<LocalLLMModel[]> {
    const settings = getProviderSettings();
    const type = options?.type || settings.localLLMType || 'ollama';
    const configuredUrl = options?.url || settings.localLLMUrl || getLocalLLMDefaultUrl(type);
    const baseUrl = normalizeBaseUrl(configuredUrl);

    // HIBA #5 javítás: 5 másodperces timeout (korábban 10s volt, ami túl
    // hosszú volt — a felhasználó UI-ja megakadt, amíg a fetch ki nem timeoutolt).
    const LOCAL_LLM_TIMEOUT_MS = 5000;

    if (!baseUrl) {
        logger.warn('[LocalLLM] Üres baseURL — nem lehet lekérdezni a modelleket. Adj meg egy URL-t a Beállításokban.', 'LocalLLM');
        return [];
    }

    // HIBA JAVÍTÁS (2026-10-03, PROXY MEGOLDÁS): A preview link HTTPS-en
    // fut, de a lokális LLM szerverek HTTP-en. A böngésző blokkolja az
    // HTTPS→HTTP kéréseket (Mixed Content). A MEGOLDÁS: ha az oldal HTTPS,
    // a kéréseket a szerver-oldali proxy-n keresztül küldjük — a proxy
    // ugyanazon az origin-en van, így nincs Mixed Content blokkolás.
    //
    // A proxy endpoint: POST /api/local-llm/proxy
    // Body: { targetUrl, method, body, headers }
    //
    // MEGJEGYZÉS: ha a szerver távoli (preview link), a proxy megpróbálja
    // elérni a targetUrl-t. Ha a targetUrl localhost (pl. http://localhost:11434),
    // a proxy a SAJÁT localhost-ját éri el (a szerver konténerben), nem a
    // felhasználó gépén lévőt. Ezért a felhasználónak ngrok/cloudflare
    // tunnel-t kell használnia a lokális LLM szerveréhez, és az ngrok URL-t
    // megadnia a Beállításokban.
    // KÖZVETLEN MÓD (cron-review/fejlesztés): ha a localLLMDirectMode be
    // van kapcsolva, a böngésző KÖZVETLENÜL hívja a szervert (proxy megkerülése).
    // Ehhez a Chrome-ban az "Insecure content" -et engedélyezni kell a
    // Preview link domain-hez.
    const directMode = settings.localLLMDirectMode === true;
    const isHttpsPage = typeof window !== 'undefined' && window.location?.protocol === 'https:';
    const isHttpTarget = baseUrl.toLowerCase().startsWith('http://');
    // M22 (LM Playground Android): a szerver nem támogat CORS-t (forráskódból
    // igazolva) — böngészőből csak proxyn át hívható. A direct próbát
    // letiltjuk, hogy ne félrevezető hibaüzenet keletkezzen.
    // M23 (PocketPal AI Android, 2026-11-16): a PocketPal Local API szervere
    // szintén NEM küld CORS-fejléceket (PR #990: "No CORS headers are sent,
    // so browser pages can't use it"), sőt kulcs nélkül az Origin fejlécet
    // hordozó (böngészős) kéréseket 403-zal elutasítja. Proxyn át viszont
    // kulcs nélkül is működik (a proxy szerver→szerver kérése Origin nélkül megy).
    const isLMPlayground = type === 'lmplayground';
    const isPocketPal = type === 'pocketpal';
    let useProxy = !directMode && isHttpsPage && isHttpTarget;
    if (isLMPlayground || isPocketPal) useProxy = true;

    /**
     * Segédfüggvény: proxy-n keresztüli fetch. A böngésző POST-ol a
     * /api/local-llm/proxy végpontra, a szerver továbbítja a kérést.
     * M22: a headers mezőben az Authorization (Bearer kulcs) is átmegy —
     * ezt követeli meg pl. az LM Playground (Android) API szervere.
     */
    const authHeaders = getLocalLLMAuthHeaders();
    const proxyFetch = async (targetUrl: string, method: 'GET' | 'POST' = 'GET', body?: any): Promise<Response> => {
        const proxyResponse = await fetch('/api/local-llm/proxy', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ targetUrl, method, body, headers: authHeaders })
        });
        // A proxy válaszát egy "fake" Response objektumba csomagoljuk,
        // hogy a meglévő kód (res.ok, res.json(), stb.) továbbra is működjön.
        const text = await proxyResponse.text();
        const contentType = proxyResponse.headers.get('content-type') || 'application/json';
        return new Response(text, {
            status: proxyResponse.status,
            headers: { 'Content-Type': contentType }
        });
    };

    // Ollama requires its native tags endpoint; Bionic and LM Studio both use
    // the OpenAI-compatible models endpoint, even when the URL is customized.
    const isOllamaUrl = /:11434\b/.test(baseUrl);
    const isOllamaType = type === 'ollama' || isOllamaUrl;
    const isOpenAICompatibleLocalType = type === 'lmstudio' || type === 'bionic'
        || /:(1234|1235)\b/.test(baseUrl);

    try {
        // ── Ollama: /api/tags ──────────────────────────────────────────
        // A válasz formátuma: { models: [{ name, size, quantization_level, modified_at }] }
        // A "name" tartalmazza a címkét is (pl. "llama3.1:latest") — a ":latest"
        // utótagot levágjuk, de a teljes nevet is megtartjuk name mezőként.
        if (isOllamaType) {
            // Az Ollama a /api/tags végpontot használja, a baseUrl-ben lévő /v1
            // utótagot le kell választanunk. (Ha a felhasználó "http://host:11434"
            // formát adott meg, akkor is működik.)
            const tagsUrl = baseUrl.replace(/\/v1\/?$/, '') + '/api/tags';
            logger.debug(`[LocalLLM] Ollama modellek lekérése: ${tagsUrl} (timeout: ${LOCAL_LLM_TIMEOUT_MS}ms, proxy: ${useProxy})`, 'LocalLLM');
            try {
                // HIBA JAVÍTÁS (2026-10-03): Ha proxy-t használunk, a proxyFetch
                // hívjuk, különben a közvetlen fetch-et.
                let res: Response;
                try {
                    res = useProxy
                        ? await proxyFetch(tagsUrl, 'GET')
                        : await fetch(tagsUrl, {
                            method: 'GET',
                            headers: authHeaders,
                            signal: options?.signal ?? AbortSignal.timeout(LOCAL_LLM_TIMEOUT_MS)
                        });
                } catch (directErr: any) {
                    // JAVÍTÁS: ha a közvetlen fetch elbukik (Opera/Chrome blokkolja),
                    // próbáljuk meg a proxy-t is (utolsó esély).
                    if (!useProxy && isHttpsPage && isHttpTarget) {
                        logger.warn(`[LocalLLM] Ollama közvetlen fetch sikertelen (${directErr?.message}), proxy próbálkozás...`, 'LocalLLM');
                        res = await proxyFetch(tagsUrl, 'GET');
                    } else {
                        throw directErr;
                    }
                }
                if (!res.ok) {
                    throw new Error(`Ollama API hiba: ${res.status} ${res.statusText} (URL: ${tagsUrl})`);
                }
                const data = await res.json();
                const rawModels = Array.isArray(data?.models) ? data.models : [];
                return rawModels.map((m: any): LocalLLMModel => ({
                    id: `local:${m.name || m.model || 'unknown'}`,
                    name: m.name || m.model,
                    size: m.size,
                    quantization: m.details?.quantization_level || m.quantization_level,
                    modifiedAt: m.modified_at,
                    providerId: 'local'
                }));
            } catch (e: any) {
                // HIBA #5 javítás: egyértelmű hibaüzenet, ami megmutatja mit
                // próbáltunk és miért bukott el.
                const errName = (e?.name || '').toLowerCase();
                if (errName === 'timeouterror' || errName === 'aborterror' || /timeout/i.test(String(e?.message || ''))) {
                    throw new Error(`Időtúllépés: az Ollama szerver nem válaszolt 5 másodpercen belül. Ellenőrizd, hogy fut-e az Ollama a ${baseUrl} címen (ollama serve parancs).`);
                }
                // Hálózati hiba (szerver nem fut)
                if (errName === 'typeerror' || /failed to fetch|networkerror|ECONNREFUSED/i.test(String(e?.message || ''))) {
                    throw new Error(`Nem sikerült csatlakozni az Ollama szerverhez (${baseUrl}). Valószínűleg nem fut — indítsd el az 'ollama serve' parancsot, és ellenőrizd, hogy a ${tagsUrl} végpont elérhető-e.`);
                }
                throw new Error(`Ollama modell lekérési hiba (URL: ${tagsUrl}): ${e?.message || String(e)}`);
            }
        }

        // ── OpenAI-kompatibilis helyi backendek: /v1/models ──
        // Bionic and LM Studio commonly expose this endpoint under /v1.
        const modelsUrl = baseUrl.endsWith('/models') ? baseUrl
            : (baseUrl.endsWith('/v1') ? `${baseUrl}/models`
            : (isOpenAICompatibleLocalType ? `${baseUrl}/v1/models` : `${baseUrl}/models`));
        logger.debug(`[LocalLLM] ${type} modellek lekérése: ${modelsUrl} (timeout: ${LOCAL_LLM_TIMEOUT_MS}ms, proxy: ${useProxy})`, 'LocalLLM');
        try {
            let res: Response;
            try {
                // Első próbálkozás: proxy vagy közvetlen (a useProxy flag alapján)
                res = useProxy
                    ? await proxyFetch(modelsUrl, 'GET')
                    : await fetch(modelsUrl, {
                        method: 'GET',
                        headers: authHeaders,
                        signal: options?.signal ?? AbortSignal.timeout(LOCAL_LLM_TIMEOUT_MS)
                    });
            } catch (directErr: any) {
                // JAVÍTÁS (Opera/külön fül kompatibilitás): ha a közvetlen fetch
                // elbukik (pl. Opera blokkolja a Mixed Content-et, vagy a Chrome
                // Insecure content nem volt engedélyezve), próbáljuk meg a proxy-t
                // is — ez egy utolsó esély. A proxy a sandbox-ból fut, így ha a
                // Bionic szerver localhost-on fut, ez nem fogja elérni. De ha
                // ngrok URL-t használ a felhasználó, a proxy működhet.
                if (!useProxy && isHttpsPage && isHttpTarget) {
                    logger.warn(`[LocalLLM] Közvetlen fetch sikertelen (${directErr?.message}), proxy próbálkozás...`, 'LocalLLM');
                    res = await proxyFetch(modelsUrl, 'GET');
                } else {
                    throw directErr;
                }
            }
            if (!res.ok) {
                throw new Error(`${type} API hiba: ${res.status} ${res.statusText} (URL: ${modelsUrl})`);
            }
            const data = await res.json();
            const rawModels = Array.isArray(data?.data) ? data.data
                : (Array.isArray(data?.models) ? data.models : []);
            // M22 (LM Playground) / M23 (PocketPal): ezek a szerverek CSAK az
            // épp betöltött modellt listázzák — ha a válasz üres, az nem feltétlen
            // hiba: a felhasználónak előbb be kell töltenie egy modellt a telefonos
            // appban. Ezt egyértelmű üzenettel jelezzük.
            if (rawModels.length === 0 && (type === 'lmplayground' || type === 'pocketpal' || /:8080\b/.test(baseUrl))) {
                throw new Error(`A kapcsolat RENDBEN van (${modelsUrl} elérhető), de a szerver üres modelllistát adott. Ez a típus csak az ÉPP BETÖLTÖTT modellt listázza — tölts be egy modellt a telefonos appban (LM Playground: chat-ben load; PocketPal: Models → betöltés), majd frissítsd újra.`);
            }
            return rawModels.map((m: any): LocalLLMModel => ({
                id: `local:${m.id || m.name || 'unknown'}`,
                name: m.id || m.name,
                modifiedAt: m.modified || m.created,
                providerId: 'local'
            }));
        } catch (e: any) {
            const errName = (e?.name || '').toLowerCase();
            if (errName === 'timeouterror' || errName === 'aborterror' || /timeout/i.test(String(e?.message || ''))) {
                throw new Error(`Időtúllépés: a(z) ${type} szerver nem válaszolt 5 másodpercen belül. Ellenőrizd, hogy fut-e a szerver a ${baseUrl} címen.`);
            }
            if (errName === 'typeerror' || /failed to fetch|networkerror|ECONNREFUSED/i.test(String(e?.message || ''))) {
                throw new Error(`Nem sikerült csatlakozni a(z) ${type} szerverhez (${baseUrl}). Valószínűleg nem fut — indítsd el a szervert, és ellenőrizd, hogy a ${modelsUrl} végpont elérhető-e.`);
            }
            throw new Error(`${type} modell lekérési hiba (URL: ${modelsUrl}): ${e?.message || String(e)}`);
        }
    } catch (e: any) {
        // HIBA #5 javítás: a hibaüzenet továbbterjed a hívónak (pl.
        // testLocalLLMConnection), hogy az UI egyértelműen megmutathassa
        // a felhasználónak. A korábbi viselkedés [] visszaadása volt,
        // de így a hívó nem tudta, miért bukott meg a csatlakozás.
        const errorMsg = e?.message || String(e);
        logger.warn(`[LocalLLM] Nem sikerült lekérdezni a modelleket (type=${type}, url=${baseUrl}, proxy=${useProxy}): ${errorMsg}`, 'LocalLLM');
        throw e;
    }
}

/**
 * Paraméter típus a callLocalLLM() számára. Mind kötelező, kivéve a signal.
 */
export interface CallLocalLLMOptions {
    /** A helyi szerver baseURL-je (pl. http://localhost:11434/v1). */
    baseUrl: string;
    /** A hívni kívánt modell ID-ja (pl. "llama3.1"). */
    model: string;
    /** Üzenetek listája (OpenAI formátum: { role, content }). */
    messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
    /** Hőmérséklet (0.0 - 2.0). Alapértelmezett: 0.7. */
    temperature?: number;
    /** Maximális tokenek száma. Alapértelmezett: 4096. */
    maxTokens?: number;
    /** Külső megszakító signal (pl. a Stop gombhoz). */
    signal?: AbortSignal;
    /**
     * M21 (2026-11-15): VÁLASZVÁRAKOZÁS másodpercben — a KAPCSOLATFELÉPÍTÉSRE
     * és az ELSŐ válasz-érkezésre hat (fetch + response fejléc). A STREAM
     * olvasását NEM korlátozza (a readLocalLLMStream inaktivitási órája
     * helyette: 300 mp az utolsó chunk óta) — így a lassú, de dolgozó
     * helyi modell nem vágódik le az összidő-korláttal (M21 gyökérok:
     * a naplókban 1184/1641 karakternél lett levágva egy aktív stream).
     * Ha nincs megadva, a signal-ból (ha timeout-signal) vagy 300 mp.
     */
    timeoutMs?: number;
}

/**
 * Meghívja a helyi szervert az OpenAI-kompatibilis /chat/completions
 * végponton. Mindhárom backend (Ollama, LM Studio, GPT4All) támogatja ezt
 * a végpontot — a baseUrl már tartalmazza a "/v1" prefixet.
 *
 * @returns A modell által generált szöveg (a choices[0].message.content)
 * @throws Error ha a szerver nem érhető el, vagy a válasz érvénytelen
 */
export async function callLocalLLM(opts: CallLocalLLMOptions): Promise<string> {
    const baseUrl = normalizeBaseUrl(opts.baseUrl);
    if (!baseUrl) throw new Error('Hiányzó baseUrl a helyi modell híváshoz.');
    if (!opts.model) throw new Error('Hiányzó modell ID a helyi modell híváshoz.');

    const url = `${baseUrl}/chat/completions`;
    const cleanLocalModel = opts.model.replace(/^local:/, '');
    const localThinkingEnabled = getProviderSettings().localModelThinkingEnabled?.[opts.model] === true || getProviderSettings().localModelThinkingEnabled?.[cleanLocalModel] === true;
    const suppressLocalThinking = !localThinkingEnabled;
    const body = {
        model: cleanLocalModel,
        // 2026-12-15: helyi gondolkodó modellnél (thinking/Qwen3) a belső
        // gondolkodás kikapcsolása, különben percekig nincs content.
        messages: suppressLocalThinking ? withLocalNoThink(opts.messages, cleanLocalModel) : opts.messages,
        temperature: opts.temperature ?? 0.7,
        // Helyi plafon: 16384 token lassú gépen órákig tartana.
        max_tokens: resolveLocalMaxTokens(opts.maxTokens),
        ...(suppressLocalThinking ? localThinkingRequestFields(cleanLocalModel) : {}),
        // M19 (2026-11-14): STREAMING. Korábban stream:false volt — annál a
        // megszakításkor (Stop gomb) a helyi szerver a válasz VÉGÉIG tovább
        // generált a háttérben (a bontást csak az írásnál veszi észre), és
        // „kegyetlenül fogta a gépet". stream:true-nál az SSE-kapcsolat
        // bontása AZONNAL leállítja a modellt, és a részeredmény is
        // megmenthető (a felhasználó kérése: „az elvégzett munkákat akkor
        // is átadná").
        stream: true
    };

    const settings = getProviderSettings();

    // M21 (2026-11-15): IDŐKORLÁT-KÉTÚTVÁLASÚK.
    // GYÖKÉROK (a felhasználó jelzése: „a helyi modellek továbbra se dolgoznak,
    // korábban működtek"): az M19-es átírás óta a 300 mp-es AbortSignal.timeout
    // a FOLYAMATRA (a stream-olvasásra is) hatott — egy lassú, de aktívan
    // streamelő helyi modellt a 300. másodpercnél keményen levágott (a
    // naplókban 1184/1641 karakternyi KÉSZ részeredmény veszett el, a
    // félbehagyott JSON-ból nem lehetett javaslatot kinyerni → „Nem érkezett
    // javaslat"). M19 ELŐTT a timeout csak a fetch-re hatott, a válasz-test
    // olvasása korlátlan volt — ezért „korábban működött".
    //
    // MOSTANTÓL a kettő szétválik:
    //  • FETCH-szintű időkorlát (connectTimeoutMs): a kapcsolatfelépítésre +
    //    első válasz-fejlécre hat (fetch + res). Ha a szerver ennyi idő alatt
    //    nem válaszol, a hívás hibával elhal — ahogy a felhasználó várja.
    //  • STREAM inaktivitási óra (readLocalLLMStream): chunkonként újrainduló
    //    300 mp — HA a modell dolgozik (adat jön), sosem vágjuk le; ha 300 mp-
    //    ig semmi, leállítjuk és a részeredményt adjuk vissza.
    // A Stop-gomb signalja (nem időkorlátos!) mindkét szinten él.
    const settingsTimeoutSec = (settings.localLLMResponseTimeout && settings.localLLMResponseTimeout >= 30)
        ? settings.localLLMResponseTimeout : 300;
    const connectTimeoutMs = (opts.timeoutMs && opts.timeoutMs >= 1000)
        ? opts.timeoutMs
        : settingsTimeoutSec * 1000;
    // A külső signalból leválasztjuk az időkorlátot: ha a signal AbortSignal.timeout
    // (böngésző: reason=TimeoutError DOMException; Bun: 'timed out' üzenet), akkor
    // a STREAM-olvasásba NEM adjuk át (a saját idle-óránk veszi át a szerepet).
    // Valódi (Stop) signal → tovább él a streamben is.
    const isTimeoutOnlySignal = (() => {
        const s = opts.signal;
        if (!s || s.aborted) return false;
        const reason: any = s.reason;
        if (reason) {
            const name = String(reason.name || '');
            const msg = String(reason.message || '');
            if (name === 'TimeoutError' || /timed? ?out|operation timed out/i.test(msg)) return true;
        }
        return false;
    })();
    const streamSignal = isTimeoutOnlySignal ? undefined : opts.signal;

    // M19: KÖZVETLEN-ELŐSZÖR + proxy-tartalék. Korábban alapból a proxy
    // futott HTTPS-oldalon — de (1) a proxy 15 mp-es timeoutja minden valódi
    // generálást elhalt, (2) az internet-kiesésnél a proxy (amely a távoli
    // szerveren él) elérhetetlen. A Chrome/Firefox engedi a HTTPS oldalról
    // a http://localhost hívást (potenciálisan megbízható kontextus), így a
    // direct hívás offline is működik, és az abort közvetlenül éri el a
    // modellt. A direct elbukása (pl. Ollama CORS) esetén proxy-tartalék.
    const isHttpsPage = typeof window !== 'undefined' && window.location?.protocol === 'https:';
    const isHttpTarget = baseUrl.toLowerCase().startsWith('http://');
    const proxyOnly = settings.localLLMDirectMode === false;
    let tryDirect = settings.localLLMDirectMode === true || (!proxyOnly && !(isHttpsPage && !isHttpTarget));
    // Megjegyzés: HTTPS oldal + http://localhost cél → direct MEGENGEDETT
    // (localhost kivétel a mixed-content szabály alól). HTTPS oldal + más
    // http cél → csak proxy (a böngésző egyébként is blokkolná).
    // M22 (LM Playground Android): az LM Playground szervere NEM küld CORS
    // fejléceket és NEM kezel OPTIONS preflight-ot (forráskódból igazolva),
    // valamint NEM a 127.0.0.1-hez, hanem a telefon WiFi IP-jéhez köt —
    // tehát böngészőből KÖZVETLEN hívás matematikailag lehetetlen. A direct
    // próbálkozást letiltjuk, hogy ne félrevezető CORS-hibát kapjon a
    // felhasználó, hanem azonnal a proxy útvonal fusson.
    // M23 (PocketPal AI): ugyanez igaz a PocketPal Local API szerverre is
    // (PR #990: szándékosan nincs CORS, böngészős Origin-kéréseket kulcs
    // nélkül 403-zal zárja ki) — proxy útvonal kényszerítve.
    const isLMPlaygroundType = settings.localLLMType === 'lmplayground';
    const isPocketPalType = settings.localLLMType === 'pocketpal';
    if (isLMPlaygroundType || isPocketPalType) {
        if (tryDirect) {
            logger.info(`[LocalLLM] ${isPocketPalType ? 'PocketPal' : 'LM Playground'} típus: közvetlen mód letiltva (nincs CORS a szerveren) — proxy útvonal.`, 'LocalLLM');
        }
        tryDirect = false;
    }

    // M21: a FETCH időkorlátja PROMISE-VERSENNYEL — a fetch signalját NEM
    // terheljük timeouttal, mert az a response BODY-olvasására is hatna
    // (spec: az AbortSignal a teljes request+response-ra vonatkozik) — ez
    // ölte volna meg a lassú streamet (a T5-izolációs teszt bizonyította:
    // header 5ms, de a body-olvasás a 3001. ms-ban halt el a signal miatt).
    // MOST: a fetch Promise-a versenyez a timeout-promise-szal; ha a fejléc
    // időben megjön, a timeout ág ELFELEJTŐDIK (nem bántja a streamet), és a
    // body-olvasást a Stop-signal + inaktivitási óra vigyázza.
    const fetchWithTimeout = async (input: string, init: RequestInit): Promise<Response> => {
        // Valódi abort: időtúllépéskor a mögöttes fetch is leáll (nem zombi),
        // de fejléc után a timeout kikapcsol, így a lassú stream nem vágódik le.
        const ctrl = new AbortController();
        const callerSignal = init.signal as AbortSignal | undefined;
        const onCallerAbort = () => ctrl.abort();
        if (callerSignal?.aborted) ctrl.abort();
        else callerSignal?.addEventListener('abort', onCallerAbort, { once: true });
        let timedOut = false;
        const timeoutRef = setTimeout(() => { timedOut = true; ctrl.abort(); }, connectTimeoutMs);
        try {
            return await fetch(input, { ...init, signal: ctrl.signal });
        } catch (e:any) {
            if (timedOut && !callerSignal?.aborted) {
                const err:any = new Error(`Időtúllépés: a helyi szerver nem küldött válasz-fejlécet ${connectTimeoutMs / 1000} másodpercen belül (első token / kapcsolat). Ha a modell lassú, növeld a „Válaszvárakozás" beállítást.`);
                err.code = 'LOCAL_CONNECT_TIMEOUT';
                throw err;
            }
            throw e;
        } finally {
            clearTimeout(timeoutRef);
            callerSignal?.removeEventListener('abort', onCallerAbort);
        }
    };

    const fetchOnce = async (useProxy: boolean): Promise<Response> => {
        if (useProxy) {
            // M19: a timeoutMs átmegy a szervernek — a proxy eddig FIX 15 mp
            // után elvágta a kérést (minden generálás elhalt, ami tovább
            // tartott). A kliens localLLMResponseTimeout (alap 300 mp)
            // szerinti timeout-ot kér. M21: connectTimeoutMs + tartalék a
            // stream lezárására (a szerver inaktivitási órával közvetít).
            // M22 (LM Playground): Authorization fejléc (Bearer kulcs) is
            // átmegy a proxynak — az LM Playground szerver kötelezően elvárja.
            return fetchWithTimeout('/api/local-llm/proxy', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ targetUrl: url, method: 'POST', body, timeoutMs: connectTimeoutMs + 60000, headers: getLocalLLMAuthHeaders() }),
                signal: opts.signal
            });
        }
        return fetchWithTimeout(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...getLocalLLMAuthHeaders() },
            body: JSON.stringify(body),
            signal: opts.signal
        });
    };

    const inspectConnectionResponse = async (response: Response): Promise<Response> => {
        if (response.status >= 500) {
            const body = await response.clone().text();
            if (/ECONNREFUSED|fetch failed|nem sikerült csatlakozni a célponthoz|failed to fetch/i.test(body)) {
                throw new Error(body || `A helyi kiszolgáló nem érhető el (${response.status}).`);
            }
        }
        return response;
    };

    const requestConfiguredRoute = async (): Promise<Response> => {
        if (proxyOnly) return inspectConnectionResponse(await fetchOnce(true));
        if (tryDirect) {
            try {
                return await inspectConnectionResponse(await fetchOnce(false));
            } catch (directErr: any) {
                if (opts.signal?.aborted || directErr?.code === 'LOCAL_CONNECT_TIMEOUT') throw directErr;
                logger.warn(`[LocalLLM] Direct hívás elbukott (${directErr?.message || directErr}) — proxy-tartalék`, 'LocalLLM');
                return inspectConnectionResponse(await fetchOnce(true));
            }
        }
        return inspectConnectionResponse(await fetchOnce(true));
    };

    let res: Response;
    try {
        res = await requestConfiguredRoute();
    } catch (requestError: any) {
        if (opts.signal?.aborted || requestError?.code === 'LOCAL_CONNECT_TIMEOUT') throw requestError;
        const localType = settings.localLLMType || 'ollama';
        if (localType !== 'lmstudio' && localType !== 'ollama') {
            throw new Error(`${requestError?.message || requestError}. ${getLocalLLMSetupInstructions(localType, baseUrl)}`);
        }
        try {
            const startResponse = await fetch('/api/local-llm/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type: localType, url: baseUrl })
            });
            const startResult = await startResponse.json();
            if (!startResponse.ok || !startResult.success) {
                throw new Error(startResult.message || 'Az automatikus helyi kiszolgáló-indítás nem sikerült.');
            }
            await new Promise(resolve => setTimeout(resolve, 1200));
            res = await requestConfiguredRoute();
            logger.info(`[LocalLLM] A helyi kiszolgáló indítási/újracsatlakozási kísérlete sikeres (${localType}).`, 'LocalLLM');
        } catch (startError: any) {
            throw new Error(`${requestError?.message || requestError}. ${startError?.message || startError}. ${getLocalLLMSetupInstructions(localType, baseUrl)}`);
        }
    }

    if (!res.ok) {
        // Próbáljuk kinyerni a hibaüzenetet
        let errMsg = `${res.status} ${res.statusText}`;
        try {
            const errData = await res.json();
            errMsg = errData?.error?.message || errData?.message || errMsg;
        } catch {
            // Nem JSON hibaüzenet — marad a státuszkód
        }
        // M22 (LM Playground): a szerver 401-gyel és "Incorrect API key
        // provided." üzenettel utasít el, ha hiányzik/rossz a Bearer kulcs.
        // Ezt érthető magyar útmutatóvá alakítjuk.
        if (res.status === 401) {
            throw new Error(`Helyi szerver API hiba (401): ${errMsg}. A szerver API kulcsot követel meg. Ellenőrizd a Beállítások → Helyi modellek → API kulcs mezőt — az LM Playground-ban a Settings → Local API server képernyőn látod/generálhatod a kulcsot, és azt másold be ide.`);
        }
        // M23 (PocketPal AI): 503 = a szerver egyszerre max. 2 kérést szolgál ki
        // (PR #990 korlát) — ilyenkor újrapróbálás/kevesebb párhuzamosság a megoldás.
        if (res.status === 503 && settings.localLLMType === 'pocketpal') {
            throw new Error(`Helyi modell API hiba (503): ${errMsg}. A PocketPal szerver egyszerre legfeljebb 2 kérést szolgál ki — az app PocketPal típusnál 1 szálat használ, de ha más eszköz is hívja a szervert, várd meg, amíg az előző generálás befejeződik.`);
        }
        throw new Error(`Helyi modell API hiba: ${errMsg}`);
    }

    // M19: PROXY STOP-azonosító — a Bun-alapú szerver nem észleli a
    // kapcsolatbontást, ezért a proxy X-Gen-Id fejléccel azonosítja a
    // generálást; abortkor a kliens /api/local-llm/stop?genId=...-et hív,
    // amire a szerver lelövi az upstream kapcsolatot (a modell leáll).
    const genId = res.headers.get('X-Gen-Id');
    const stopViaProxy = genId
        ? () => { fetch(`/api/local-llm/stop?genId=${encodeURIComponent(genId)}`, { method: 'POST', keepalive: true }).catch(() => { /* fire-and-forget */ }); }
        : null;

    // M19: STREAMING válasz feldolgozása. Az SSE (text/event-stream) a
    // normál út; ha a szerver mégis JSON-t ad (nem tartotta be a stream:true-t,
    // pl. régi proxy válasz), arra marad a régi json-parse.
    // M21: a streamSignal a fenti kétútvonalas időkorlát-logika eredménye
    // (időkorlátos signal leválasztva; Stop él).
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('text/event-stream') || contentType.includes('text/plain')) {
        return await readLocalLLMStream(res, streamSignal, stopViaProxy, opts.timeoutMs);
    }
    // Ha nincs content-type, próbáljuk streamként olvasni és csak akkor
    // esünk vissza JSON-ra, ha az első bájtjaik '{'-cel kezdődnek.
    if (res.body && typeof (res.body as any).getReader === 'function' && !contentType.includes('application/json')) {
        return await readLocalLLMStream(res, streamSignal, stopViaProxy, opts.timeoutMs);
    }
    const data = await Promise.race([res.json(), new Promise((_,rej)=>setTimeout(()=>rej(new Error('Időtúllépés: a helyi szerver válasza nem érkezett meg teljesen.')), Math.max(connectTimeoutMs,300000)))]);
    const text = normalizeModelText(data?.choices?.[0]?.message?.content
        ?? data?.choices?.[0]?.text
        ?? '');
    return stripThinkBlocks(text);
}

/**
 * HIBA JAVÍTÁS (2026-11-15, naplóelemzés): thinking helyi modellek
 * (pl. "...uncensored-thinking_gguf") a válasz BA-ZZUK írják a gondolkodást:
 * <think>...gondolkodás...</think>{ ...tényleges válasz... }
 * A gondolkodó szöveg tele lehet { } jelekkel, ami összezavarja a
 * JSON-kinyerést (extractJson), és a timeout miatt lezáratlan <think>
 * blokk a teljes választ használhatatlanná teszi. Ez a segédfüggvény:
 * 1. törli a LEZÁRT <think>...</think> blokkokat,
 * 2. ha lezáratlan <think> maradt (timeout/Stop közben), annak KEZDETÉTŐL
 *    mindent töröl — az előtte lévő tartalom megmarad.
 */
export function stripThinkBlocks(text: string): string {
    if (!text || typeof text !== 'string') return text || '';
    let out = text.replace(/<think>[\s\S]*?<\/think>/gi, '');
    const openIdx = out.toLowerCase().lastIndexOf('<think>');
    if (openIdx !== -1) {
        // Lezáratlan gondolkodás — a nyitó címke előtti rész marad csak.
        // Ha a válasz CSAK gondolkodás volt, ez üres stringet ad (ez korrekt:
        // a modell nem jutott el a tényleges válaszig, és ezt a UI is így
        // értelmezi: "nem adott javaslatot" — nem pedig hibás JSON-t próbál).
        out = out.substring(0, openIdx);
    }
    return out.trim();
}

/**
 * M19 (2026-11-14): SSE-stream olvasása a helyi modell válaszából.
 * - A chunkokból kinyeri a delta.content tartalmakat és összefűzi.
 * - Megszakításnál (Stop gomb / timeout) a reader.cancel() BONTJA a
 *   kapcsolatot → a helyi szerver (Ollama/LM Studio) azonnal leállítja a
 *   generálást, és az eddig összegyűlt RÉSZEREDMÉNYT ADJUK VISSZA
 *   (a felhasználó kérése: a megszakított munka ne vesszen el).
 * - Proxy-úton a stopCallback (/api/local-llm/stop?genId=...) is meghívódik,
 *   mert a Bun-alapú szerver a kapcsolatbontást nem észleli.
 * - Ha a stream hibával szakad meg (nem abort), a hibát továbbdobjuk.
 */
async function readLocalLLMStream(res: Response, signal?: AbortSignal, stopViaProxy?: (() => void) | null, idleTimeoutMs?: number): Promise<string> {
    // M21 (2026-11-15): INAKTIVITÁSI timeout a stream-olvasásnál.
    // GYÖKÉROK (a felhasználó jelzése: „a helyi modellek továbbra se dolgoznak"):
    // az M19-es átírás óta a 300 mp-es AbortSignal.timeout a FOLYAMATRA hatott —
    // egy lassú, de SZORGALMASAN streamelő helyi modellt (a naplóban 1184/1641
    // karakter már összegyűlt!) a 300. másodpercnél Keményen LEVÁGTUNK, a
    // félbehagyott JSON-t az extractJson nem tudta kinyerni → „Nem érkezett
    // javaslat" → a felhasználó úgy látta: a modell nem dolgozik.
    // M19 ELŐTT a timeout csak a fetch-re vonatkozott, a válasz-test olvasása
    // korlátlan volt — a lassú modell befejezhette. MOST visszaállítjuk ezt a
    // értelmezést STREAMING-nél: az időkorlát AZ UTOLSÓ CHUNK ÓTA számít
    // (inaktivitás), nem az összidő. Ha a modell dolgozik (chunk jön), sosem
    // vágjuk le; ha 300 mpig SEMMI nem jön, akkor és csak akkor állunk le.
    // M24-EGYESÍTÉS: az inaktivitási óra a hívó timeoutMs-ét követi (alap
    // 300 mp; thinking-modelleknél 900 mp — a gondolkodás alatt a modell
    // jogosan néma), alsó korlát 300 mp. Így a „Válaszvárakozás" beállítás
    // növelése a stream inaktivitási türelmét is növeli.
    const IDLE_TIMEOUT_MS = Math.max(idleTimeoutMs ?? 300_000, 300_000);
    const idleCtrl = new AbortController();
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const armIdleTimer = () => {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
            try { idleCtrl.abort(new Error('LOCAL_STREAM_IDLE_TIMEOUT')); } catch { /* már abortált */ }
        }, IDLE_TIMEOUT_MS);
    };
    const disarmIdleTimer = () => {
        if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
    };

    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';
    let finishReason = '';
    let completionTokens: number | null = null;
    // HIBA JAVÍTÁS (2026-11-15): reasoning modellek (LM Studio/Ollama) a
    // gondolkodást KÜLÖN mezőben streamelik (delta.reasoning / reasoning_content),
    // a content csak utána jön. Ha a timeout pont a gondolkodás közben vágja le,
    // a content üres marad — ilyenkor a reasoning-ból még kinyerhető lehet
    // a JSON (a modell sokszor a gondolkodásában megírja a választ).
    let reasoning = '';

    // Process the final data: line even when EOF arrives without a trailing newline.
    const processSseLine = (line: string) => {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) return;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === '[DONE]') return;
        try {
            const json = JSON.parse(payload);
            const choice = json?.choices?.[0];
            const delta = normalizeModelText(choice?.delta?.content ?? choice?.message?.content ?? choice?.text ?? '');
            if (delta) full += delta;
            const reasoningDelta = choice?.delta?.reasoning ?? choice?.delta?.reasoning_content ?? choice?.message?.reasoning ?? '';
            if (typeof reasoningDelta === 'string' && reasoningDelta) reasoning += reasoningDelta;
            if (typeof choice?.finish_reason === 'string' && choice.finish_reason) finishReason = choice.finish_reason;
            const reportedCompletionTokens = json?.usage?.completion_tokens;
            if (Number.isFinite(reportedCompletionTokens)) completionTokens = reportedCompletionTokens;
        } catch { /* Partial or invalid SSE JSON line. */ }
    };
    const logStreamMetrics = (state: string) => logger.info(
        `[LocalLLM] Stream ${state}: finish_reason=${finishReason || 'nincs'}, contentChars=${full.length}, reasoningChars=${reasoning.length}, completion_tokens=${completionTokens ?? 'nincs'}.`,
        'LocalLLM'
    );


    // EGY abort-ígéret a teljes olvasásra (nem iterációnként — nincs
    // listener-felhalmozás). Bármelyik signal tüzel: Stop gomb vagy inaktivitás.
    const abortPromise = new Promise<never>((_, reject) => {
        const onAbort = () => reject(new Error('LOCAL_STREAM_ABORTED'));
        if (signal?.aborted || idleCtrl.signal.aborted) { onAbort(); return; }
        signal?.addEventListener('abort', onAbort, { once: true });
        idleCtrl.signal.addEventListener('abort', onAbort, { once: true });
    });

    armIdleTimer(); // az első chunkra is érvényes: 300 mp az első adatig
    try {
        while (true) {
            const { done, value } = await Promise.race([reader.read(), abortPromise]);
            if (done) break;
            armIdleTimer(); // chunk jött → az inaktivitási órát újraindítjuk
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';
            for (const line of lines) processSseLine(line);
        }
    } catch (e: any) {
        // M21-architektúra: Stop (külső signal) és inaktivitási timeout
        // (idleCtrl) megkülönböztetve. Az AbortError/TimeoutError NEVŰ
        // hibát is vártnak tekintjük (a böngésző maga is abortálhatja a
        // streamet) — ilyenkor is a részeredményt adjuk vissza, nem hibát.
        const isStop = !!signal?.aborted || e?.name === 'AbortError' || e?.name === 'TimeoutError';
        const isIdle = idleCtrl.signal.aborted;
        if (isStop || isIdle) {
            const finalBuffer = buffer + decoder.decode();
            if (finalBuffer.trim()) processSseLine(finalBuffer);
            logStreamMetrics(isIdle ? 'idle-timeout' : 'interrupted');
            stopViaProxy?.();
            if (isIdle && !signal?.aborted) {
                logger.warn(`[LocalLLM] Inaktivitási timeout (${IDLE_TIMEOUT_MS / 1000} mpig nem jött újabb chunk) — ${full.length} karakter részeredmény átadva.`, 'LocalLLM');
            } else {
                logger.info(`[LocalLLM] Megszakítva — ${full.length} karakter részeredmény átadva`, 'LocalLLM');
            }
            return finalizeLocalStreamResult(full, reasoning, signal);
        }
        throw e;
    } finally {
        disarmIdleTimer();
        if (signal?.aborted) stopViaProxy?.();
        try { reader.cancel(); } catch { /* már lezárva */ }
    }

    if (signal?.aborted) {
        stopViaProxy?.();
        logger.info(`[LocalLLM] Megszakítva — ${full.length} karakter részeredmény átadva`, 'LocalLLM');
    }
    buffer += decoder.decode();
    if (buffer.trim()) processSseLine(buffer);
    logStreamMetrics('complete');
    return finalizeLocalStreamResult(full, reasoning, signal);
}

/**
 * HIBA JAVÍTÁS (2026-11-15): a stream-eredmény véglegesítése.
 * 1. A tartalomból (full) törli a <think> blokkokat (a gondolkodás ne szennyezze
 *    a JSON-kinyerést).
 * 2. 4. javítási kör (2. rész): a KÜLÖN reasoning-csatorna SOHA nem lesz
 *    végső válasz. Ha a content üres, üres stringet adunk vissza — a hívó
 *    így egyértelmű "üres válasz" hibát dob, és a fallback újrapróbálhat.
 *    (Korábban a reasoning szöveget adtuk vissza, ami a gondolkodási
 *    folyamatot a felhasználói válasz helyére tette.)
 */
function finalizeLocalStreamResult(full: string, reasoning: string, signal?: AbortSignal): string {
    const cleanedFull = stripThinkBlocks(full);
    if (cleanedFull) return cleanedFull;
    if (reasoning.trim()) {
        logger.warn(
            `[LocalLLM] A tartalom üres volt, csak ${reasoning.length} karakter reasoning érkezett — ` +
            `a gondolkodási szöveget szándékosan NEM adjuk vissza végső válaszként.`,
            'LocalLLM'
        );
    }
    return '';
}

/**
 * Teszteli a kapcsolatot a helyi szervertől — lekérdezi a modelleket,
 * és ha sikerül, visszaadja a count-ot is. A "Kapcsolat tesztelése" gomb
 * ezt használja. Ha a szerver nem fut, success=false lesz.
 *
 * @param options Opcionális felülírás (type, url)
 */
export async function testLocalLLMConnection(options?: {
    type?: LocalLLMType;
    url?: string;
    signal?: AbortSignal;
}): Promise<LocalLLMTestResult> {
    const settings = getProviderSettings();
    const type = options?.type || settings.localLLMType || 'ollama';
    const url = options?.url || settings.localLLMUrl || getLocalLLMDefaultUrl(type);

    // HIBA #5 javítás: a getLocalLLMModels konkrét hibaüzenettel tér vissza
    // (throw) hiba esetén. Itt elkapjuk és egyértelmű üzenetet adunk a UI-nak.
    let models: LocalLLMModel[] = [];
    let lastError: string | null = null;
    try {
        models = await getLocalLLMModels({ type, url, signal: options?.signal });
    } catch (e: any) {
        lastError = e?.message || String(e);
        logger.warn(`[LocalLLM] Teszt kapcsolat hiba: ${lastError}`, 'LocalLLM');
    }

    if (models.length === 0) {
        // HIBA #5 javítás: egyértelmű hibaüzenet a típustól függően.
        // Ha volt specifikus hiba (lastError), azt mutatjuk; különben a
        // típus-specifikus útmutatót.
        let message: string;
        if (lastError && type !== 'bionic') {
            message = lastError;
        } else if (type === 'ollama') {
            message = `Nem sikerült csatlakozni az Ollama szerverhez (${url}). Indítsd el az 'ollama serve' parancsot, és ellenőrizd, hogy a ${url.replace(/\/v1\/?$/, '')}/api/tags végpont elérhető-e.`;
        } else if (type === 'lmstudio') {
            message = `Nem sikerült csatlakozni az LM Studio szerverhez (${url}). Indítsd el az LM Studio-t, tölts be egy modellt, majd aktiváld a Local Server-t (Developer → Start Server).`;
        } else if (type === 'bionic') {
            message = `Nem sikerült csatlakozni a Bionic API-hoz (${url}). Ellenőrizd, hogy a Bionic fut-e, az OpenAI-kompatibilis helyi API engedélyezett-e, és legalább egy modell be van-e töltve. A StoryAlive a Bionicot nem tudja telepíteni vagy elindítani; a Bionic saját alkalmazásából kell elindítani.`;
        } else if (type === 'gpt4all') {
            message = `Nem sikerült csatlakozni a GPT4All szerverhez (${url}). Indítsd el a GPT4All-t, és aktiváld a Local API-t (Settings → Application → Enable Local API).`;
        } else if (type === 'lmplayground') {
            // M22: LM Playground (Android) specifikus diagnózis — a leggyakoribb
            // okok sorrendben: (1) rossz/hiányzó Bearer kulcs (401), (2) nem
            // WiFi-n van a telefon (a szerver csak a WiFi IPv4 címhez köt!),
            // (3) rossz IP/port, (4) az app a preview-szerveren fut, ami nem
            // éri el a felhasználó helyi hálózatát.
            const hasKey = !!(settings.localLLMApiKey || '').trim();
            message = `Nem sikerült csatlakozni az LM Playground (Android) szerverhez (${url}).` +
                (lastError && /401|api key/i.test(lastError)
                    ? ` A szerver ELUTASÍTOTTA a kulcsot (401) — ellenőrizd az API kulcs mezőt!`
                    : !hasKey
                        ? ` NINCS API kulcs megadva — az LM Playground szerver kötelezően követeli! Nyisd meg: LM Playground → Settings → Local API server, és a generált kulcsot másold be az API kulcs mezőbe.`
                        : ``) +
                ` Ellenőrzőlista: 1) A telefon és a számítógép UGYANAZZON a WiFi hálózaton legyen (a szerver CSAK WiFi-n érhető el — mobilnet/VPN alatt nem!). 2) Az LM Playground-ban a Settings → Local API server BE legyen kapcsolva, és a betöltött modell álljon készen. 3) Az URL a telefon WiFi IP-címe legyen (pl. http://192.168.1.50:8080/v1 — az LM Playground mutatja a pontos címet). 4) Az app a telefonod hálózatáról elérhető gépen futtassa (a preview link NEM éri el a telefonod — saját gépen futtatott app vagy tunnel kell).`;
        } else if (type === 'pocketpal') {
            // M23 (PocketPal AI Android): a leggyakoribb okok: (1) a LAN mód nincs
            // bekapcsolva (alapból loopback — csak a telefon saját magából érhető!),
            // (2) rossz IP/port, (3) Plus-gate (bolti buildben fizetős), (4) 503 —
            // több mint 2 párhuzamos kérés.
            message = `Nem sikerült csatlakozni a PocketPal AI (Android) szerverhez (${url}).` +
                (lastError && /401|api key/i.test(lastError)
                    ? ` A szerver ELUTASÍTOTTA a kulcsot (401) — ha a PocketPal-ban be van állítva API kulcs, azt ide is be kell másolnod az API kulcs mezőbe.`
                    : ``) +
                (lastError && /403|origin/i.test(lastError)
                    ? ` A szerver 403-mal utasította el a kérést — a PocketPal böngészős (Origin-t küldő) hívásokat zárja ki kulcs nélkül. Az app proxy-n keresztül küldi a kérést, ami nem böngészős — ha ezt a hibát látod, a PocketPal új verzióját használd (v1.23.0+).`
                    : ``) +
                (lastError && /503/i.test(lastError)
                    ? ` A szerver 503-mal válaszolt — a PocketPal egyszerre max. 2 kérést szolgál ki. Az app PocketPal típusnál automatikusan 1 szálat használ, ezért ez ritkán jelentkezik; ha mégis, várd meg az előző generálás végét.`
                    : ``) +
                ` Ellenőrzőlista: 1) PocketPal → Settings → Local API server: a szerver BE legyen kapcsolva és a LAN opció is (alapból CSAK loopback — a telefonon kívülről LAN nélkül nem érhető!). 2) Ellenőrizd a portot a Settings-ben (gyakran 8080) és a telefon WiFi IP-jét. 3) A bolti (Play Store) buildben a Local API server Plus-előfizetéshez kötött — a GitHub Release APK-ban/forrásból épített verzióban ingyenes. 4) A telefon és a gép ugyanazon a WiFi hálózaton legyen. 5) Tölts be egy modellt a PocketPal-ban (a szerver csak a betöltött modellt kínálja).`;
        } else {
            message = `Nem sikerült csatlakozni a helyi szerverhez (${type}: ${url}). Ellenőrizd, hogy fut-e a szerver.`;
        }
        return {
            success: false,
            message,
            serverType: type,
            url
        };
    }

    return {
        success: true,
        message: `Sikeres kapcsolat! ${models.length} modell elérhető: ${models.slice(0, 3).map(m => m.name || m.id).join(', ')}${models.length > 3 ? ', ...' : ''}`,
        modelCount: models.length,
        serverType: type,
        url
    };
}

/**
 * Betölti a helyi modelleket és beregisztrálja őket a globális modell-
 * listába (dynamicModels), hogy a ModelManager / getAvailableModels /
 * runWithFallback megtalálja őket. Az ID-k "local:" prefixszel lesznek
 * regisztrálva, hogy az inferProviderFromModelId felismerje őket.
 *
 * A "Modellek frissítése" gomb a Beállítások panelen ezt hívja.
 *
 * @returns A betöltött modellek listája (üres, ha nem sikerült)
 */
export async function refreshLocalLLMModels(options?: {
    type?: LocalLLMType;
    url?: string;
    signal?: AbortSignal;
}): Promise<LocalLLMModel[]> {
    const settings = getProviderSettings();
    const type = options?.type || settings.localLLMType || 'ollama';
    const url = options?.url || settings.localLLMUrl || getLocalLLMDefaultUrl(type);

    // HIBA #5 javítás: a getLocalLLMModels most már throw-al jelez hibát.
    // Itt elkapjuk és []-t adunk vissza, hogy a hívó (SettingsModule) ne
    // kapjon Exception-t, de a naplóba bekerüljön a specifikus üzenet.
    let models: LocalLLMModel[] = [];
    try {
        models = await getLocalLLMModels({ type, url, signal: options?.signal });
    } catch (e: any) {
        logger.info(`[LocalLLM] Nem érhetők el modellek (${type}): ${e?.message || e}`, 'LocalLLM');
        return [];
    }

    if (models.length === 0) {
        logger.info(`[LocalLLM] Nem érhetők el modellek (${type}). Lehet, hogy a szerver nem fut.`, 'LocalLLM');
        return [];
    }

    // JAVÍTÁS (2026-11-05, helyi TTS modellek szűrése): A felhasználó panasza
    // szerint a helyi TTS modellek (pl. vieneu-tts-v2) is megjelennek a szöveges
    // feladatoknál, és ha választja őket, 400 Bad Request hibát kapnak — mert a
    // TTS modellek nem tudnak szöveges választ adni a chat/completions végponton.
    // MOST: a modell neve alapján felismerjük a TTS modelleket (tts, speech,
    // voice, audio), és `isTTS: true`, `testTask: 'audio'` értékekkel
    // regisztráljuk — így a szöveges feladatoknál (fix, expand, continue, format,
    // proofread) nem jelennek meg, csak a hangoskönyv modulban.
    const isTtsModel = (name: string): boolean => {
        const n = (name || '').toLowerCase();
        return n.includes('tts') ||
               n.includes('speech') ||
               n.includes('voice') ||
               n.includes('audio') ||
               n.includes('vieneu') ||
               n.includes('bark') ||
               n.includes('whisper');
    };

    // JAVÍTÁS (2026-11-05, embedding modellek szűrése): Az embedding modellek
    // (pl. text-embedding-nomic-embed-text-v1.5) szövegvektorizáló modellek, nem
    // csevegő modellek — nem tudnak chat választ adni. A modell neve alapján
    // felismerjük (embedding, embed, nomic, vector), és kiszűrjük a szöveges
    // feladatoknál (isTTS: true, hogy a runWithFallback is kihagyja).
    const isEmbeddingModel = (name: string): boolean => {
        const n = (name || '').toLowerCase();
        return n.includes('embedding') ||
               n.includes('embed-') ||
               n.includes('nomic-embed') ||
               n.includes('-embed-') ||
               n.includes('vector');
    };

    // Beregisztráljuk a dynamicModels listába — így a getAvailableModels()
    // is megtalálja őket, és a ModelManager-ben is megjelennek.
    const existingIds = new Set(dynamicModels.map(m => m.id));
    for (const model of models) {
        const modelId = model.id || '';
        const modelName = model.name || modelId.replace(/^local:/, '');
        const isTTS = isTtsModel(modelId) || isTtsModel(modelName);
        const isEmbedding = isEmbeddingModel(modelId) || isEmbeddingModel(modelName);
        const isNonChat = isTTS || isEmbedding; // TTS és embedding modellek nem csevegők
        if (!existingIds.has(model.id)) {
            dynamicModels.push({
                id: model.id,
                displayName: modelName,
                description: `Helyi modell (${type})${isTTS ? ' — TTS/hang' : isEmbedding ? ' — embedding (nem csevegő)' : ''}`,
                providerId: 'local',
                isFast: !isNonChat,
                isPro: false,
                isThinking: false,
                isImagen: false,
                isVeo: false,
                isTTS: isNonChat, // TTS és embedding modellek is kiszűrve a runWithFallback-ból
                contextWindow: 0,
                usageSnippet: '',
                bestFor: isTTS ? 'Hangoskönyv (TTS)' : isEmbedding ? 'Embedding (nem csevegő)' : 'Helyi (offline) futtatás',
                type: isTTS ? '🔊' : isEmbedding ? '🔢' : '💻',
                cost: '🆓',
                testTask: isTTS ? 'audio' : 'text'
            });
        }
        // Mentjük a localStorage-ba is, hogy az inferProviderFromModelId
        // felismerje 'local' providerként.
        registerModelProvider(model.id, 'local');
    }

    logger.info(`[LocalLLM] ${models.length} helyi modell beregisztrálva (${type}).`, 'LocalLLM');
    return models;
}

// Exporting fallback logic from another file to keep this small
export * from './aiFallback.ts';
export * from './aiConstants.ts';
export * from './aiUtils.ts';
