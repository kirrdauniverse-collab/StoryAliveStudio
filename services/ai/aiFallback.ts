import { logger } from '../loggerService';
import {
    getProviderSettings, getAvailableModels,
    getBestModelForTask, inferProviderFromModelId, getRawApiKey
} from './aiBase';
import { isPollinationsFreeLimit402, isPollinationsTokenLimit400 } from './aiConstants';
import { isInvalidAIOutputError } from './aiOutputValidation';
import type { LocalLLMModel } from '../../types';

// --- Session-szintű feketelista TTL-lel (Map alapú, 5 perc) ---------------------
const SESSION_BLACKLIST_TTL_MS = 5 * 60 * 1000;

const sessionFailedModelsMap = new Map<string, number>();

/**
 * Session-szintű feketelista: modellek, amelyek a közelmúltban 429 / quota hibát kaptak.
 * Map alapú implementáció TTL-lel — a bejegyzések 5 perc után automatikusan elévülnek,
 * így egy-egy átmeneti rate-limit nem zár ki egy modellt a teljes session alatt.
 * A wrapper a Set API-ját utánozza (has / add / clear), így a meglévő hívó kód
 * (aiBase.ts getBestModelForTask / resetSessionBlacklist) kompatibilis marad.
 *
 * FONTOS: ez az egyetlen forrás a session feketelistára — az aiBase.ts innen importálja,
 * így a getBestModelForTask és a runWithFallback UGYANAZT a listát látják.
 */
export const sessionFailedModels = {
    has(modelId: string): boolean {
        const ts = sessionFailedModelsMap.get(modelId);
        if (ts === undefined) return false;
        if (Date.now() - ts > SESSION_BLACKLIST_TTL_MS) {
            // Lejárt bejegyzés automatikus takarítása olvasáskor.
            sessionFailedModelsMap.delete(modelId);
            return false;
        }
        return true;
    },
    add(modelId: string): void {
        sessionFailedModelsMap.set(modelId, Date.now());
    },
    clear(): void {
        sessionFailedModelsMap.clear();
    },
    // HIBA JAVÍTÁS (2026-10-03): delete metódus hozzáadva — a felhasználó
    // kérése szerint "sikeres válasz után ismét álljon vissza a modellek
    // beállítása a kényszer változtatás előtti beállításokra". Ehhez a
    // sikeres válasz után törölni kell a sessionFailedModels-ből az
    // eredeti modellt, hogy a következő csomag újra azzal induljon.
    delete(modelId: string): void {
        sessionFailedModelsMap.delete(modelId);
    },
    /** Átmeneti (lejárt) bejegyzések takarítása és a méret lekérdezése. */
    get size(): number {
        const now = Date.now();
        for (const [k, ts] of sessionFailedModelsMap) {
            if (now - ts > SESSION_BLACKLIST_TTL_MS) sessionFailedModelsMap.delete(k);
        }
        return sessionFailedModelsMap.size;
    }
};

// Abszolút maximum próbálkozás a night shift loop-ban — végtelen ciklus elkerülése.
// (Pl. rossz API kulcs esetén minden modell véglegesen tiltva lesz, és a
// nightShiftHardRetry: true miatt az eredeti kód sosem állt meg.)
// Most már konfigurálható: a settings.nightShiftMaxRetries felülírja ezt.
// 0 vagy undefined = végtelen (kompatibilis a korábbi viselkedéssel)
const DEFAULT_ABSOLUTE_MAX_RETRIES = 100;

// 429 (rate limit) backoff ütemezés másodpercben — egyre hosszabb várakozás.
// A settings.nightShiftBackoffSchedule felülírja ezt.
const DEFAULT_BACKOFF_SCHEDULE = [5, 10, 20, 60, 120, 240];

// Exponenciális backoff kalkulátor: baseDelay * 2^min(retryCount, 6), de legfeljebb 60s.
// 2^6 = 64x max növekedés, felette már nem emelkedik a várakozási idő.
const computeBackoffMs = (baseMs: number, retryCount: number): number => {
    const exponent = Math.min(Math.max(retryCount, 0), 6);
    return Math.min(baseMs * Math.pow(2, exponent), 60_000);
};

export interface AIProgressCallback {
    (status: {
        message: string;
        modelId?: string;
        retryCount?: number;
        isNightShift?: boolean;
    }): void;
}

export const runWithFallback = async <T>(
    operation: (modelId: string, retryCount: number) => Promise<T>,
    requestedModelId: string = 'auto',
    signal?: AbortSignal,
    onProgress?: AIProgressCallback
): Promise<T> => {
    const settings = getProviderSettings();
    const isFallbackEnabled = settings.enableAutoFallback !== false;
    const isNightShift = settings.nightShiftEnabled === true;

    const retryIntervalMs = (settings.apiRetryInterval || 5) * 1000;
    const maxRetries = settings.apiMaxRetries || 5;
    const longPauseMs = (settings.apiLongPauseInterval || 180) * 1000;

    // Meghatározzuk a kért modell providerjét
    const requestedProvider = inferProviderFromModelId(requestedModelId);
    logger.debug(`[runWithFallback] Kért modell: ${requestedModelId}, Provider: ${requestedProvider}`, 'Fallback');

    // --- TASK 15: API kulcs státusz ellenőrzése ---
    // Ha NINCS API kulcs egyetlen provider-hez sem (Google, OpenRouter, OpenAI,
    // DeepSeek, Mistral, Grok), a Pollinations statikus text modell ("openai")
    // legyen az ELSŐ a próbálandó listában — ingyenes és kulcs nélkül működik.
    // M14 (2026-11-13, élőben mérve): a Pollinations Classic API ingyenes
    // szintjén már csak az "openai-fast" él; a korábbi "mistral" és "llama"
    // nevek 404/403-at adnak, ezért ki vannak véve a listából (a halott nevek
    // csak felesleges feketelistázási kört okoztak a fallback-láncban).
    const POLLINATIONS_STATIC_TEXT_MODELS = ['openai'];
    const API_KEY_PROVIDERS = ['google', 'openrouter', 'openai', 'deepseek', 'mistral', 'grok', 'together'];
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

    let modelsToTry: string[] = [];

    // JAVÍTÁS (felhasználói kérés): ha a felhasználó KIFEJEZETTEN kiválasztott
    // egy modellt (nem 'auto'), annak kell elsődlegesnek lennie — a Pollinations
    // modellek csak fallback-ként jöjjenek utána.
    const isExplicitModel = requestedModelId !== 'auto' && requestedModelId !== 'auto-efficient';

    // 1. Ha a felhasználó kifejezetten kiválasztott egy modellt, az legyen ELSŐ
    if (isExplicitModel) {
        if (!modelsToTry.includes(requestedModelId)) {
            modelsToTry.push(requestedModelId);
        }
    }

    // 2. TASK 15: Ha nincs API kulcs, a Pollinations statikus text modellek
    //    legyenek a FALLBACK listában (a kért modell UTÁN).
    if (!hasAnyApiKey) {
        POLLINATIONS_STATIC_TEXT_MODELS.forEach(m => {
            if (!modelsToTry.includes(m)) modelsToTry.push(m);
        });
    }

    // 3. localStorage selected_model_id (ha nem 'auto' és nem ugyanaz, mint a kért)
    try {
        const selectedModelId = localStorage.getItem('selected_model_id');
        if (selectedModelId && selectedModelId !== 'auto' && selectedModelId !== 'auto-efficient') {
            if (!modelsToTry.includes(selectedModelId)) {
                modelsToTry.push(selectedModelId);
            }
        }
    } catch (e) {
        // localStorage hiba esetén folytatjuk.
    }

    // 4. Ha a kért modell 'auto', a getBestModelForTask eredménye
    if (!isExplicitModel) {
        const bestId = getBestModelForTask('creative').id;
        if (!modelsToTry.includes(bestId)) {
            modelsToTry.push(bestId);
        }
    }

    // 4. TASK 12: A fallback lista MINDEN elérhető modellt tartalmazzon — nem csak
    //    ugyanazon provider modelljeit. A provider-szűrés ELTÁVOLÍTVA.
    if (isFallbackEnabled && !isNightShift) {
        // A felhasználó által explicit beállított fallback modellek magasabb
        // prioritást kapnak, mint a getAvailableModels() által visszaadottak,
        // ezért ezeket ELŐTTUK adjuk a listához (a kért modell után).
        const userFallbackModels = [
            settings.fallbackModel1,
            settings.fallbackModel2,
            settings.fallbackModel3
        ]
            .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
            .map(m => m.trim());

        userFallbackModels.forEach(m => {
            if (modelsToTry.includes(m)) return;
            // TASK 12: NINCS provider-szűrés — minden fallback modell hozzáadható.
            modelsToTry.push(m);
        });

        // TASK 12: ÖSSZES elérhető modell (nincs provider-szűrés).
        // A képi/video modelleket (isVeo, isImagen) kihagyjuk — ezek nem szöveg-modellek.
        // JAVÍTÁS (2026-11-05): a TTS modelleket (isTTS) is kihagyjuk — ezek hang-
        // generáló modellek (pl. vieneu-tts-v2), nem tudnak szöveges választ adni a
        // chat/completions végponton (400 Bad Request). Csak a hangoskönyv modul
        // használhatja őket, a szöveges szerkesztő AI segédek nem.
        const available = getAvailableModels();
        available.forEach(m => {
            if (!modelsToTry.includes(m.id) && !m.isVeo && !m.isImagen && !m.isTTS) {
                modelsToTry.push(m.id);
            }
        });
    }

    logger.debug(`[runWithFallback] Próbálandó modellek: ${modelsToTry.join(', ')}`, 'Fallback');

    let lastError: any;

    if (isNightShift && isFallbackEnabled) {
        // JAVÍTÁS (felhasználói kérés): a Night Shift csak akkor fusson,
        // ha a fallback (Automatikus Tartalékrendszer) ENGEDÉLYEZVE van.
        // Ha a fallback LE van tiltva, a rendszer KIZÁRÓLAG a kiválasztott
        // modellt használja — semmilyen modellváltás nem történik.
        const nsFallbackThreshold = settings.nightShiftFallbackThreshold || 5;
        const nsSkipThreshold = settings.nightShiftSkipThreshold || 15;
        const isHardRetry = settings.nightShiftHardRetry !== false;

        const originalModel = modelsToTry[0];
        const fallbackModelList = (settings.nightShiftFallbackModels || "")
            .split(',')
            .map((m: string) => m.trim())
            .filter((m: string) => m.length > 0);

        let activeModelId = originalModel;
        let retryCount = 0;
        let consecutiveErrorCount = 0;
        let fallbackApplied = false;

        logger.system(`[NIGHT SHIFT] Aktív: ${activeModelId}`, "GeminiBase");

        // ─── KONFIGURÁLHATÓ MAX RETRIES ──────────────────────────────────
        // 0 vagy undefined = végtelen (a korábbi viselkedés)
        // 1, 3, 10, 20, 50, 100 = konkrét limit
        const maxRetriesSetting = settings.nightShiftMaxRetries ?? 0; // 0 = végtelen
        const effectiveMaxRetries = maxRetriesSetting > 0 ? maxRetriesSetting : Infinity;

        // ─── 429 BACKOFF SCHEDULE ──────────────────────────────────────────
        // Egyre hosszabb várakozás rate limit esetén: [5, 10, 20, 60, 120, 240] mp
        const backoffSchedule = settings.nightShiftBackoffSchedule || DEFAULT_BACKOFF_SCHEDULE;

        // ─── AI REFUSAL STRATÉGIA ──────────────────────────────────────────
        // 'both' = először stratégiák (FICTION → ROBOT → MEDICAL), aztán modellváltás
        // 'retry_strategies' = csak stratégiák, sose váltson modellt
        // 'switch_model' = azonnal váltson modellt
        const refusalStrategy = settings.nightShiftRefusalStrategy || 'both';

        let totalAttempts = 0;
        let refusalCount = 0; // AI_REFUSAL számláló (külön a normál hibáktól)
        // Ha egy modell hibás/üres kimenetet ad, ne ragadjunk nála: váltsunk
        // tartalékra, és ha nincs több használható modell, álljunk le őszinte hibával.
        let lastInvalidOutputError: any = null;

        while (totalAttempts < effectiveMaxRetries) {
            totalAttempts++;

            if (signal?.aborted) throw new Error("ABORTED");

            try {
                if (onProgress) onProgress({
                    message: `Éjjeli műszak: ${activeModelId} (${retryCount + 1}. próbálkozás)`,
                    modelId: activeModelId,
                    retryCount,
                    isNightShift: true
                });

                const result = await operation(activeModelId, retryCount);
                if (result === null || result === undefined) throw new Error('EMPTY_RESPONSE');
                if (Array.isArray(result) && result.length === 0) return [] as any as T;

                return result;

            } catch (error: any) {
                if (signal?.aborted || String(error).includes("ABORTED")) throw new Error("ABORTED");
                lastError = error;
                const errorMsg = error.message || String(error);
                
                // ─── AI_REFUSAL KÜLÖN KEZELÉSE ──────────────────────────────
                // Ha az AI megtagadja a választ (tartalom szűrés miatt),
                // NE várakozzunk backoff-ot — azonnal cselekedjünk.
                const isAiRefusal = errorMsg.includes("AI_REFUSAL")
                    || errorMsg.includes("I cannot")
                    || errorMsg.includes("Nem áll módomban")
                    || errorMsg.includes("As an AI language model");

                if (isAiRefusal) {
                    refusalCount++;
                    logger.warn(`⚠️ [NIGHT SHIFT] AI megtagadás (${refusalCount}. alkalom): ${activeModelId}`, "Fallback");

                    if (refusalStrategy === 'switch_model') {
                        // Azonnal váltson modellt — ne várjon
                        consecutiveErrorCount = nsFallbackThreshold;
                    } else if (refusalStrategy === 'retry_strategies') {
                        // Csak stratégiát váltson (a retryCount növelésével az operation
                        // függvény a következő PROMPT_STRATEGIES-t használja)
                        retryCount++;
                        consecutiveErrorCount++; // Ha eléri a threshold-ot, modellt vált
                    } else { // 'both'
                        // Először stratégiák (3 db), aztán modellváltás
                        if (refusalCount <= 3) {
                            retryCount++; // következő stratégia
                        } else {
                            // 3 stratégia után azonnal váltson modellt
                            consecutiveErrorCount = nsFallbackThreshold;
                            refusalCount = 0; // reset az új modellnél
                        }
                    }
                    // AI_REFUSAL esetén NINCS várakozás — azonnal próbálja újra
                    continue;
                }

                // Fatális hibák egységesítve a Normal mode-dal:
                // JAVÍTÁS (2026-11-02, Pollinations 402-es paradoxon): A Pollinations
                // 402-es "Free limit reached: 1 reply every 45 seconds per IP" üzenet
                // NEM valódi 402 (fizetés szükséges) — ez egy rate limit! A 400-as
                // "exhausted its output token limit" sem fatális — reasoning modell
                // kifogyott a tokenekből. Ezeket rate limit-ként kezeljük, nem
                // fatális hibaként, így a Night Shift modellt vált vagy backoff-ol.
                const isPollinationsRateLimit402NS = errorMsg.includes("402")
                    && isPollinationsFreeLimit402(errorMsg);
                const isPollinationsTokenLimitNS = errorMsg.includes("400")
                    && isPollinationsTokenLimit400(errorMsg);
                const isInvalidOutput = isInvalidAIOutputError(error);
                const isFatal = (
                    errorMsg.includes("401")
                    || (errorMsg.includes("402") && !isPollinationsRateLimit402NS)
                    || errorMsg.includes("403")
                    || errorMsg.includes("404")
                    || errorMsg.includes("Unauthorized")
                    || errorMsg.includes("Insufficient credits")
                ) && !isPollinationsTokenLimitNS;

                if (isFatal) {
                    logger.warn(`[NIGHT SHIFT] Fatális hiba (${activeModelId}): ${errorMsg}. Modell váltás kényszerítve.`, "Fallback");
                    consecutiveErrorCount = nsFallbackThreshold; // Azonnali váltás kiváltása
                } else if (isPollinationsRateLimit402NS || isPollinationsTokenLimitNS) {
                    // JAVÍTÁS (2026-11-02): Pollinations 402/400 rate limit — nem
                    // fatális, de modellt váltunk (a backoff schedule majd várakozik).
                    logger.warn(`[NIGHT SHIFT] Pollinations rate limit (${activeModelId}): ${errorMsg.substring(0, 100)}. Modell váltás.`, "Fallback");
                    consecutiveErrorCount = nsFallbackThreshold; // Modell váltás
                    sessionFailedModels.add(activeModelId);
                } else if (isInvalidOutput) {
                    // Hibás JSON / üres modellválasz nem kvótahiba és nem hálózati
                    // hiba: ugyanazzal a modellel való ismétlés nem javítja meg.
                    lastInvalidOutputError = error;
                    sessionFailedModels.add(activeModelId);
                    consecutiveErrorCount = nsFallbackThreshold;
                    logger.warn(`[NIGHT SHIFT] Hibás vagy üres modellkimenet: ${activeModelId} — azonnali modellváltás.`, "Fallback");
                } else {
                    // Technikai hibák és időtúllépések nem jelentenek tartalmi
                    // megtagadást: ugyanazzal a promptstratégiával próbálkozunk újra.
                    consecutiveErrorCount++;
                }

                const maxRetriesLabel = maxRetriesSetting > 0 ? String(maxRetriesSetting) : '∞';
                logger.warn(`⚠️ [Night Shift] Error ${activeModelId}: ${errorMsg} (Hiba sorozat: ${consecutiveErrorCount}, összes: ${totalAttempts}/${maxRetriesLabel})`, "AIBase");

                // MODELL VÁLTÁS LOGIKA
                // HIBA JAVÍTÁS (2026-10-04): Korábban a váltás logikája
                // csak a fallbackModelList-ből választott. Ha a lista üres
                // volt, vagy a nextModel egyezett az activeModelId-vel,
                // NEM történt váltás — és a consecutiveErrorCount sem
                // resetelődött. Ez végtelen ciklushoz vezetett (3036+
                // próbálkozás ugyanazzal a modellel, lásd napló).
                //
                // MOSTANTÓL: ha a fallbackModelList üres vagy nem ad új
                // modellt, a modelsToTry listából vesszük a következőt.
                // Ha az is elfogy, a getAvailableModels() listából.
                // ÉS: fatális hiba (402) esetén az eredeti modellt
                // session-szintű feketelistára tesszük, hogy ne
                // próbáljuk újra.
                if (consecutiveErrorCount >= nsFallbackThreshold) {
                    // 1. Próbáljuk a fallbackModelList-ből
                    let nextModel: string | null = null;
                    if (isInvalidOutput) {
                        // A hibás kimenetet adó modelleket kihagyjuk; először a
                        // felhasználó tartalékait, majd a feladatokra alkalmas
                        // regisztrált szövegmodelleket próbáljuk.
                        const candidates = Array.from(new Set([
                            ...fallbackModelList,
                            ...modelsToTry,
                            ...getAvailableModels()
                                .filter(m => !m.isVeo && !m.isImagen && !m.isTTS)
                                .map(m => m.id)
                        ]));
                        nextModel = candidates.find(id =>
                            id !== activeModelId && !sessionFailedModels.has(id)
                        ) || null;
                    }
                    if (!isInvalidOutput && fallbackModelList.length > 0) {
                        const currentIndex = fallbackModelList.indexOf(activeModelId);
                        const nextIndex = (currentIndex + 1) % fallbackModelList.length;
                        nextModel = fallbackModelList[nextIndex];
                        if (currentIndex === -1) nextModel = fallbackModelList[0];
                    }
                    // 2. Ha a fallbackModelList nem adott új modellt (üres
                    //    vagy egyezik), próbáljuk a modelsToTry listából.
                    if (!isInvalidOutput && (!nextModel || nextModel === activeModelId)) {
                        const currentIndex2 = modelsToTry.indexOf(activeModelId);
                        const nextIndex2 = (currentIndex2 + 1) % modelsToTry.length;
                        nextModel = modelsToTry[nextIndex2];
                        if (currentIndex2 === -1 && modelsToTry.length > 0) {
                            nextModel = modelsToTry[0];
                        }
                    }
                    // 3. Ha az is egyezik, keressünk bármilyen másik
                    //    elérhető modellt (getAvailableModels).
                    if (!isInvalidOutput && (!nextModel || nextModel === activeModelId)) {
                        const allModels = getAvailableModels();
                        // HIBA JAVÍTÁS (2026-10-04): ugyanazon provider
                        // modellek preferálva (az API kulcs valószínűleg
                        // ugyanahhoz a providerhez van).
                        const sameProviderModels = allModels.filter(m =>
                            m.id !== activeModelId &&
                            !sessionFailedModels.has(m.id) &&
                            (m.providerId === requestedProvider ||
                             inferProviderFromModelId(m.id) === requestedProvider)
                        );
                        if (sameProviderModels.length > 0) {
                            nextModel = sameProviderModels[0].id;
                        } else {
                            // Végső eset: bármilyen modell
                            const anyModel = allModels.find(m =>
                                m.id !== activeModelId &&
                                !sessionFailedModels.has(m.id) &&
                                !m.isVeo && !m.isImagen
                            );
                            if (anyModel) nextModel = anyModel.id;
                        }
                    }

                    // 4. Ha találtunk új modellt, váltsunk.
                    if (nextModel && nextModel !== activeModelId) {
                        logger.system(`[NIGHT SHIFT] VÁLTÁS: ${activeModelId} -> ${nextModel}`, "Fallback");
                        // HIBA JAVÍTÁS (2026-10-04): Fatális hiba (402)
                        // esetén az eredeti modellt session-szintű
                        // feketelistára tesszük, hogy ne próbáljuk újra.
                        if (isFatal) {
                            sessionFailedModels.add(activeModelId);
                            logger.warn(`[NIGHT SHIFT] ${activeModelId} session feketelistára téve (fatális hiba).`, "Fallback");
                        }
                        activeModelId = nextModel;
                        consecutiveErrorCount = 0; // Reset
                        fallbackApplied = true;
                        refusalCount = 0; // Reset refusal count az új modellnél
                        retryCount = 0; // HIBA JAVÍTÁS: reset retryCount is
                    } else {
                        // Ha nem találtunk új modellt, de van a
                        // sessionFailedModels listán nem szereplő modell,
                        // azt próbáljuk. Ha minden modell feketelistán van,
                        // töröljük a listát és kezdjük elölről.
                        if (isInvalidOutput && lastInvalidOutputError) {
                            logger.error(
                                `[NIGHT SHIFT] Nincs több használható tartalékmodell. Leállás, hogy ne ismételje végtelenül a hibás kimenetet.`,
                                "Fallback"
                            );
                            throw lastInvalidOutputError;
                        }
                        if (sessionFailedModels.size > 0) {
                            logger.warn(`[NIGHT SHIFT] Minden fallback modell kimerült. Session feketelista törlése, újrakezdés.`, "Fallback");
                            sessionFailedModels.clear();
                            consecutiveErrorCount = 0;
                            retryCount = 0;
                        }
                    }
                }

                if (consecutiveErrorCount >= nsSkipThreshold && !isHardRetry) {
                    logger.error("[NIGHT SHIFT] Túl sok hiba, csomag kihagyása.", "Fallback");
                    return (Array.isArray(modelsToTry) ? [] : null) as any as T;
                }

                // Exponenciális backoff (baseDelay * 2^min(retryCount, 6), max 60s).
                let waitTime = isFatal ? 1000 : computeBackoffMs(retryIntervalMs, retryCount);

                // 429 vagy hálózati hiba esetén extra minimum várakozás
                const isRateLimit = errorMsg.includes("429") || errorMsg.includes("quota");
                const isNetworkError = errorMsg.includes("fetch") || errorMsg.includes("network") || errorMsg.includes("504");
                
                if (isRateLimit) {
                    // ─── KONFIGURÁLHATÓ BACKOFF SCHEDULE ─────────────────────
                    // A backoffSchedule tömb alapján egyre hosszabb várakozás:
                    // pl. [5, 10, 20, 60, 120, 240] másodperc
                    const scheduleIndex = Math.min(retryCount - 1, backoffSchedule.length - 1);
                    const scheduledWait = (backoffSchedule[scheduleIndex] || backoffSchedule[backoffSchedule.length - 1]) * 1000;
                    waitTime = Math.max(waitTime, scheduledWait);
                    logger.warn(`[Night Shift] Rate limit, várakozás: ${scheduledWait / 1000}mp (backoff schedule: ${scheduleIndex + 1}/${backoffSchedule.length})...`, "Fallback");
                } else if (isNetworkError) {
                    waitTime = Math.max(waitTime, 10000); 
                    logger.warn("[Night Shift] Hálózati hiba / Timeout, újrázás (min 10mp)...", "Fallback");
                } else if (retryCount > 0 && retryCount % maxRetries === 0) {
                    // Minden maxRetries-ik (sikertelen) próbálkozás után egy hosszabb szünet.
                    // (Az eredeti `retryCount % maxRetries === 0` feltétel retryCount=0-ra
                    // is igaz volt — így az első retry után is hosszú szünet állt be. Ezt a
                    // `retryCount > 0` feltétellel javítjuk.)
                    waitTime = Math.max(waitTime, longPauseMs);
                }
                
                await new Promise(resolve => setTimeout(resolve, waitTime));
            }
        }

        // Ha ide érünk, a night shift loop elérte az abszolút limitet — nem szabadna
        // előfordulnia, kivéve ha az összes modell véglegesen tiltva van (pl. rossz API
        // kulcs + nightShiftHardRetry: true). Ilyenkor a végtelen ciklus helyett
        // határozottan leállunk és továbbdobjuk az utolsó hibát.
        const maxLabel = maxRetriesSetting > 0 ? String(maxRetriesSetting) : '∞';
        logger.error(
            `[NIGHT SHIFT] Elértük a maximum próbálkozást (${maxLabel}). Leállás. Utolsó hiba: ${lastError?.message || lastError || 'ismeretlen'}`,
            "Fallback"
        );
        throw lastError || new Error(`[NIGHT SHIFT] Maximum próbálkozások (${maxLabel}) elérve.`);
    }

    // Normal mode
    // HIBA JAVÍTÁS (2026-10-03): A felhasználó panasza szerint "több sikertelen
    // kérés is történt és sajnos sem újrapróbálkozás, sem stratégia váltás és
    // végül az utolsó lehetőségként a modell váltás sem történt meg!"
    //
    // A HIBA oka: a Normal mode korábban minden modellt CSAK EGYSZER próbált —
    // ha egy modell hibázott, azonnal a következőre váltott. Nem volt
    // újrapróbálkozás ugyanazzal a modellel, és nem volt stratégia váltás
    // sem (mert a retryCount nem nőtt ugyanannál a modellnél).
    //
    // MEGOLDÁS: Normal mode-ban is legyen újrapróbálkozás (maxRetries alkalom)
    // ugyanazzal a modellel, retryCount növelésével (ami stratégia váltást
    // eredményez a PROMPT_STRATEGIES-ön keresztül). Ha minden retry sikertelen,
    // akkor váltson a következő modellre.
    let retryCount = 0;
    for (const modelId of modelsToTry) {
        if (signal?.aborted) throw new Error("ABORTED");
        if (sessionFailedModels.has(modelId)) continue;

        // HIBA JAVÍTÁS (2026-10-03): Per-modell retry ciklus. Ugyanazzal a
        // modellel maxRetries alkalommal próbálkozunk, stratégia váltással.
        // Ha minden retry sikertelen, akkor váltunk a következő modellre.
        let modelRetryCount = 0;
        const modelMaxRetries = maxRetries; // pl. 5
        let modelFailed = false;

        while (modelRetryCount < modelMaxRetries) {
            if (signal?.aborted) throw new Error("ABORTED");

            try {
                if (onProgress) onProgress({
                    message: `Próbálkozás: ${modelId} (${modelRetryCount + 1}/${modelMaxRetries}. újrapróbálkozás)`,
                    modelId,
                    retryCount: modelRetryCount,
                    isNightShift: false
                });
                return await operation(modelId, modelRetryCount);
            } catch (error: any) {
                if (signal?.aborted || String(error).includes("ABORTED")) throw new Error("ABORTED");
                lastError = error;
                const errStr = String(error);

                // KRITIKUS hibakezelés (Normal mode):
                //
                // 1. EGYENLEG hiba ("Insufficient Balance" / "insufficient_balance"):
                //    A provider kimerült, de MÁSIK provider próbálható (pl. DeepSeek
                //    egyenlege 0, de Mistral működik). EZÉRT: a modellt session
                //    feketelistára tesszük, és azonnal a KÖVETKEZŐ modellre ugrunk
                //    (nem retry, nem fatal-stop). Korábban ez a hiba NEM szerepelt
                //    a fatal listában, így 5x retry exponenciális backoff-fal
                //    (~155 másodperc) egyetlen modellen beragadt — ez okozta a
                //    2+ perces generálási fagyást.
                //
                // 1b. NINCS API KULCS hiba ("No API key" / "API kulcs konfigurálva"):
                //    A Google provider geo-blokkolt ebből a szerverből, és ha nincs
                //    kulcs beállítva, a getAiClient hibát dob. Ez is skip-model (a
                //    következő provider-t próbálja, pl. Mistral).
                //
                // 2. ÉRVÉNYTELEN kulcs / auth hiba (401/403/404/Unauthorized):
                //    Ezek ténylegesen fatálisak — a konfiguráció hibás.
                const isAiRefusal = errStr.includes("AI_REFUSAL")
                    || errStr.includes("I cannot")
                    || errStr.includes("Nem áll módomban")
                    || errStr.includes("As an AI language model");
                if (isAiRefusal) {
                    // Csak valódi tartalmi megtagadáskor forgassuk a promptstratégiát.
                    // A modelRetryCount ettől függetlenül a normál retry-limitet kezeli.
                    retryCount++;
                    logger.warn(`[Normal] AI megtagadás (${modelId}); következő szerkesztői stratégia következik.`, "Fallback");
                }

                if (isInvalidAIOutputError(error)) {
                    // A hibás JSON / üres modellválasz nem javul meg ugyanazzal a
                    // modellel történő újrapróbálással. Lépjünk tovább a következőre.
                    logger.warn(`[Normal] Hibás vagy üres modellkimenet (${modelId}); modell kihagyása és váltás.`, "Fallback");
                    sessionFailedModels.add(modelId);
                    modelFailed = true;
                    break;
                }

                const errLower = errStr.toLowerCase();
                const isBalanceError = errLower.includes("insufficient balance")
                    || errLower.includes("insufficient_balance");
                const isNoKeyError = errLower.includes("no api key")
                    || errLower.includes("api kulcs konfigurálva")
                    || errLower.includes("nincs google api kulcs");
                if (isBalanceError || isNoKeyError) {
                    const reason = isBalanceError ? 'Egyenleg hiba' : 'Nincs API kulcs';
                    logger.warn(`[AIBase] ${reason} (${modelId}): ${errStr}. Modell session feketelistára, váltás a következő modellre.`, "Fallback");
                    sessionFailedModels.add(modelId);
                    modelFailed = true;
                    break; // kilép a per-modell retry loop-ból → következő modell
                }
                // JAVÍTÁS (felhasználói kérés): a helyi modellek (local: prefix)
                // 404-es hibája NEM fatális — a Bionic/LM Studio "Just-in-time
                // model loading" miatt a modell betöltése időbe telik. A 404
                // azt jelenti, hogy "még nincs betöltve, próbáld újra". A kód
                // ezért retry-t csinál, nem leáll.
                const isLocalModel = modelId.startsWith('local:') || inferProviderFromModelId(modelId) === 'local';
                // JAVÍTÁS (2026-11-02, Pollinations 402-es paradoxon): A Pollinations
                // az ingyenes tier rate limitet (1 kérés / 45 másodperc IP-alapon)
                // HTTP 402-es státusszal jelzi: "Free limit reached: 1 reply every
                // 45 seconds per IP". Ez NEM valódi 402 (fizetés szükséges) — ez
                // egy rate limit! A korábbi kód a 402-t fatálisnak tekintette és
                // leállt, ahelyett, hogy modellt váltott volna. MOST: a Pollinations
                // 402-es "Free limit" üzenetet rate limit-ként kezeljük (modell
                // feketelista + backoff + következő modell).
                // Ugyanígy a 400-as "exhausted its output token limit" hiba sem
                // fatális — a reasoning modell kifogyott a tokenekből, retry-jelzés.
                const isPollinationsRateLimit402 = errStr.includes("402")
                    && isPollinationsFreeLimit402(errStr);
                const isPollinationsTokenLimit = errStr.includes("400")
                    && isPollinationsTokenLimit400(errStr);
                const isFatal = !isLocalModel && (
                    errStr.includes("401")
                    || (errStr.includes("402") && !isPollinationsRateLimit402)
                    || errStr.includes("403")
                    || errStr.includes("404")
                    || errStr.includes("Unauthorized")
                    || errStr.includes("Insufficient credits")
                ) && !isPollinationsTokenLimit;
                if (isFatal) {
                    // JAVÍTÁS (2026-12-10): 401/403 (érvénytelen API kulcs) NEM dobjuk
                    // tovább — csak session feketelistára tesszük ezt a modellt és
                    // továbblépünk a következőre. Ez lehetővé teszi, hogy ha az egyik
                    // provider kulcsa hibás, a fallback automatikusan egy másik providert
                    // (pl. Pollinations/Puter) próbáljon ahelyett, hogy leállna.
                    // 404 (nem létező modell) szintén skip-et érdemel — nem fatális.
                    logger.warn(`[AIBase] Érvénytelen kulcs / nem elérhető modell (${modelId}): ${errStr.substring(0, 100)}. Session feketelistára, következő modell.`, "Fallback");
                    sessionFailedModels.add(modelId);
                    modelFailed = true;
                    break; // kilép a per-modell retry loop-ból → következő modell
                }

                // JAVÍTÁS (2026-11-05, helyi TTS modellek 400 hiba): Ha a modell
                // egy TTS modell (modelId tartalmazza a 'tts', 'speech', 'voice',
                // 'audio', 'vieneu', 'bark', 'whisper' mintát) és 400 Bad Request
                // hibát kap, azonnal váltson modellt — a TTS modellek sosem fognak
                // működni szöveges feladatoknál (a chat/completions végpont nem
                // támogatja őket). Ne 5x próbálkozzon, elég 1x.
                const lowerModelId = (modelId || '').toLowerCase();
                const isTtsModelId = lowerModelId.includes('tts') ||
                    lowerModelId.includes('speech') ||
                    lowerModelId.includes('voice') ||
                    lowerModelId.includes('audio') ||
                    lowerModelId.includes('vieneu') ||
                    lowerModelId.includes('bark') ||
                    lowerModelId.includes('whisper');
                if (isTtsModelId && errStr.includes('400')) {
                    logger.warn(`[AIBase] TTS modell (${modelId}) 400 hiba — a chat/completions végpont nem támogatja. Modell session feketelistára, váltás a következő modellre.`, "Fallback");
                    sessionFailedModels.add(modelId);
                    modelFailed = true;
                    break; // kilép a per-modell retry loop-ból → következő modell
                }

                // JAVÍTÁS (2026-11-02): A Pollinations 402-es "Free limit" rate
                // limitet és a 400-as token limitet rate limit-ként kezeljük
                // (nem fatális). A 429/400-as token limit esetén a modellt session
                // feketelistára tesszük és backoff-olunk. De a Pollinations 402-es
                // rate limit esetén NEM tesszük feketelistára — a 45mp-es limit
                // után újra elérhető lesz, és a 46mp-es várakozás után újra-
                // próbálkozhatunk ugyanazzal a modellel (ha csak ez az egy modell
                // van a listában, a feketelista miatt feladná, ami rossz).
                if (isPollinationsTokenLimit
                    || errStr.includes("429") || errStr.includes("quota")) {
                    sessionFailedModels.add(modelId);
                    // Rate limit esetén hosszabb várakozás
                    const waitTime = Math.max(computeBackoffMs(retryIntervalMs, modelRetryCount), 10000);
                    logger.warn(`[Normal] Rate limit (${modelId}), várakozás: ${waitTime / 1000}mp...`, "Fallback");
                    await new Promise(resolve => setTimeout(resolve, waitTime));
                } else if (isPollinationsRateLimit402) {
                    // Pollinations 402-es "Free limit" — NEM feketelistázzuk a modellt,
                    // mert 45mp múlva újra elérhető. Csak várakozunk 46mp-et, és
                    // újrapróbálkozunk ugyanazzal a modellel.
                    const waitTime = 46000; // 46mp (45mp limit + 1mp biztonság)
                    logger.warn(`[Normal] Pollinations 45mp ingyenes limit (${modelId}), várakozás: ${waitTime / 1000}mp (modell NEM feketelistázva)...`, "Fallback");
                    await new Promise(resolve => setTimeout(resolve, waitTime));
                } else {
                    // Normál hiba — exponenciális backoff
                    const waitTime = computeBackoffMs(retryIntervalMs, modelRetryCount);
                    logger.warn(`[Normal] Hiba (${modelId}): ${errStr}. Újrapróbálkozás ${modelRetryCount + 2}/${modelMaxRetries} ${waitTime / 1000}mp múlva...`, "Fallback");
                    await new Promise(resolve => setTimeout(resolve, waitTime));
                }

                modelRetryCount++;
            }
        }

        // Ha ide érünk, a modell összes retry-ja sikertelen volt.
        logger.warn(`[Normal] Modell ${modelId} kimerült (${modelMaxRetries} sikertelen próbálkozás). Váltás a következő modellre...`, "Fallback");
    }

    throw lastError || new Error("Minden modell sikertelen.");
};

// ════════════════════════════════════════════════════════════════════════
// HELYI MODELL FALLBACK INTEGRÁCIÓ (Local LLM — Ollama / LM Studio / GPT4All)
// ════════════════════════════════════════════════════════════════════════
// A helyi modellek "local:" prefixszel vannak regisztrálva a dynamicModels
// listában (a refreshLocalLLMModels() által, lásd aiBase.ts). A runWithFallback
// ezeket automatikusan megtalálja a getAvailableModels()-en keresztül, ha
// az "azonos provider" szűrés megengedi.
//
// KÉT integrációs pont van a fallback oldaláról:
//
//  1. NEM éjjeli műszak (Normal mode):
//     A fallback lista szűrése csak az AZONOS providerre történik. Ha a
//     felhasználó a fő modellt is helyire állítja (pl. textModel =
//     "local:llama3.1"), akkor a többi "local:*" modell automatikusan bekerül
//     a fallback listába. Ha viszont a fő modell felhős (pl. "gemini-2.0-flash"),
//     akkor a helyi modellek NEM kerülnek be — mert más a provider.
//
//     Ezen segíthet a `registerLocalLLMAsFallback()` függvény, ami a
//     nightShiftFallbackModels listába beírja a megadott helyi modell ID-t.
//     (Az éjjeli műszak nem szűr provider szerint — lásd lent.)
//
//  2. Éjjeli műszak (Night shift mode):
//     A nightShiftFallbackModels lista NEM szűr provider szerint — bármilyen
//     modell ID-t elfogad. A helyi modellek ide kerülhetnek be függőség
//     nélkül. Ha a felhasználó pl. a "local:llama3.1" modellt beírja a
//     nightShiftFallbackModels mezőbe (vesszővel elválasztva a többivel),
//     akkor rate-limit esetén a rendszer automatikusan átvált rá.
//
// FONTOS: a runWithFallback() által kapott operation() a getAIResponse()-t
// hívja, ami a 'local' providerhez a callLocalLLM()-et használja (aiBase.ts).
// Így a fallback teljesen transzparens — a felhasználónak nem kell külön
// logikát írnia.

/**
 * Regisztrálja egy helyi modellt a nightShiftFallbackModels listában,
 * hogy az éjjeli műszak (night shift) automatikusan átválthasson rá,
 * ha a felhős modellek kvótát lépnek.
 *
 * Használat a Beállítások panelen:
 *   const list = registerLocalLLMAsFallback('local:llama3.1', settings);
 *   setProviderSettings({ ...settings, nightShiftFallbackModels: list });
 *
 * @param localModelId A helyi modell ID-ja (pl. "local:llama3.1")
 * @param settings Az aktuális ProviderSettings (innen olvassuk a meglévő listát)
 * @returns Új nightShiftFallbackModels string (vesszővel elválasztva)
 */
export const registerLocalLLMAsFallback = (
    localModelId: string,
    settings: { nightShiftFallbackModels?: string }
): string => {
    if (!localModelId) return settings.nightShiftFallbackModels || '';

    // Normalizáljuk: ha nincs "local:" prefix, hozzáadjuk
    const normalizedId = localModelId.startsWith('local:')
        ? localModelId
        : `local:${localModelId}`;

    const existing = (settings.nightShiftFallbackModels || '')
        .split(',')
        .map(s => s.trim())
        .filter(s => s.length > 0);

    if (existing.includes(normalizedId)) {
        // Már szerepel a listában — nem adjuk hozzá mégegyszer
        return existing.join(',');
    }

    existing.push(normalizedId);
    logger.info(
        `[LocalLLM-Fallback] Helyi modell hozzáadva a nightShift listához: ${normalizedId}`,
        'Fallback'
    );
    return existing.join(',');
};

/**
 * Eltávolít egy helyi modellt a nightShiftFallbackModels listából.
 * Használat: ha a felhasználó törölni akarja a helyi fallback modellt.
 */
export const unregisterLocalLLMFromFallback = (
    localModelId: string,
    settings: { nightShiftFallbackModels?: string }
): string => {
    if (!localModelId) return settings.nightShiftFallbackModels || '';

    const normalizedId = localModelId.startsWith('local:')
        ? localModelId
        : `local:${localModelId}`;

    const existing = (settings.nightShiftFallbackModels || '')
        .split(',')
        .map(s => s.trim())
        .filter(s => s.length > 0 && s !== normalizedId);

    return existing.join(',');
};

/**
 * Visszaadja az összes jelenleg nightShiftFallbackModels listában lévő
 * helyi modellt (azokat, amik "local:" prefixszel kezdődnek). Hasznos a
 * Beállítások panelen való megjelenítéshez.
 */
export const getLocalLLMFallbackModels = (
    settings: { nightShiftFallbackModels?: string }
): string[] => {
    return (settings.nightShiftFallbackModels || '')
        .split(',')
        .map(s => s.trim())
        .filter(s => s.startsWith('local:') && s.length > 'local:'.length);
};

/**
 * Helper: ha a felhasználó bekapcsolja a helyi modell támogatást és be-
 * kapcsolja az éjjeli műszakot is, ez a függvény automatikusan beregisz-
 * trálja az első elérhető helyi modellt a nightShiftFallbackModels listába.
 *
 * Használat az App.tsx-ben, az auto-connect useEffect-ben:
 *   if (settings.localLLMEnabled && settings.localLLMAutoConnect) {
 *     const models = await refreshLocalLLMModels();
 *     if (models.length > 0 && settings.nightShiftEnabled) {
 *       const list = autoRegisterLocalLLMFallback(models[0], settings);
 *       setProviderSettings({ ...settings, nightShiftFallbackModels: list });
 *     }
 *   }
 *
 * @param model A regisztrálandó helyi modell (LocalLLMModel objektum)
 * @param settings Az aktuális ProviderSettings
 * @returns Új nightShiftFallbackModels string
 */
export const autoRegisterLocalLLMFallback = (
    model: LocalLLMModel | { id: string },
    settings: { nightShiftFallbackModels?: string }
): string => {
    if (!model?.id) return settings.nightShiftFallbackModels || '';
    return registerLocalLLMAsFallback(model.id, settings);
};
