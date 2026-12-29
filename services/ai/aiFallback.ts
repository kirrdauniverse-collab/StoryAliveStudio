import { logger } from '../loggerService';
import { ensureNormalModeBudget, endNormalModeBudget, recordNormalModeAttempt, recordNormalModeError, getNormalModeBudgetSnapshot, raceWithNormalModeDeadline, NormalModeBudgetExceededError, isNormalModeBudgetExceeded, registerActiveGeneration, raceWithAbort, recordNightShiftAttempt, clearNightShiftStatus, resolveNightShiftEnabled, isUserAbortRequested } from './normalModeBudget';
import {
    getProviderSettings, getAvailableModels,
    getBestModelForTask, inferProviderFromModelId, getRawApiKey, findModelInfo, refreshTokenraKeyStatus
} from './aiBase';
import type { LocalLLMModel } from '../../types';
import {
    ProviderError,
    assertNonEmptyResponse,
    classifyProviderError,
    createAbortError
} from './providerError';
import { decideFallbackAction, selectNextNightShiftModel, shouldAllowInvalidJsonModelRecovery, shouldRetryNightShiftInvalidJson, shouldRetryNightShiftRefusal, shouldSwitchModelAfterNightShiftRefusals, shouldSwitchNightShiftModelOnTransient } from './fallbackPolicy';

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

// --- Provider-szintű áramkör-megszakító (csak normál mód) ----------------------
// 401/403 (érvénytelen kulcs) esetén 10 percig nem próbáljuk ugyanazt a
// szolgáltatót — így nem pazarolunk 5 retry-t minden egyes modelljére.
const PROVIDER_BREAKER_TTL_MS = 10 * 60 * 1000;
const providerBreakerMap = new Map<string, number>();

export const providerCircuitBreaker = {
    isOpen(provider: string): boolean {
        if (!provider) return false;
        const ts = providerBreakerMap.get(provider);
        if (ts === undefined) return false;
        if (Date.now() - ts > PROVIDER_BREAKER_TTL_MS) {
            providerBreakerMap.delete(provider);
            return false;
        }
        return true;
    },
    trip(provider: string): void {
        if (!provider) return;
        providerBreakerMap.set(provider, Date.now());
    },
    reset(): void {
        providerBreakerMap.clear();
    },
    get size(): number {
        // JAVÍTÁS (2026-12-13): a getter ne módosítsa a Mapot — mellékhatás
        // getterben váratlan viselkedést okozhat. A lejárt bejegyzéseket az
        // isOpen() és trip() hívások takarítják el természetes úton.
        const now = Date.now();
        let count = 0;
        for (const ts of providerBreakerMap.values()) {
            if (now - ts <= PROVIDER_BREAKER_TTL_MS) count++;
        }
        return count;
    }
};

// Az utolsó sikeres modell — a hívó (UI / napló) meg tudja jeleníteni,
// melyik modell adta a választ. A runWithFallback visszatérési értéke
// változatlan marad (backward compatible).
let lastSuccessfulModelId: string | null = null;

/** Melyik modell adta az utolsó sikeres választ (null, ha még nem volt). */
export const getLastSuccessfulModelId = (): string | null => lastSuccessfulModelId;

/** Az utolsó sikeres modell törlése (pl. új projekt / új kérés előtt). */
export const clearLastSuccessfulModelId = (): void => {
    lastSuccessfulModelId = null;
};

// 429 (rate limit) backoff ütemezés másodpercben — egyre hosszabb várakozás.
// A settings.nightShiftBackoffSchedule felülírja ezt.
const DEFAULT_BACKOFF_SCHEDULE = [5, 10, 20, 60, 120, 240];

/**
 * Megszakítható várakozás: a Stop gomb (signal abort) AZONNAL kilépteti,
 * nem kell megvárni a teljes backoff-ot.
 */
const interruptibleSleep = (ms: number, signal?: AbortSignal): Promise<void> => {
    return new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
            reject(createAbortError());
            return;
        }
        const timer = setTimeout(() => {
            cleanup();
            resolve();
        }, Math.max(0, ms));
        const poll = setInterval(() => {
            if (isUserAbortRequested()) { cleanup(); reject(createAbortError()); }
        }, 250);
        const onAbort = () => {
            cleanup();
            reject(createAbortError());
        };
        const cleanup = () => {
            clearTimeout(timer);
            clearInterval(poll);
            signal?.removeEventListener('abort', onAbort);
        };
        signal?.addEventListener('abort', onAbort, { once: true });
    });
};

export interface AIProgressCallback {
    (status: {
        message: string;
        modelId?: string;
        retryCount?: number;
        isNightShift?: boolean;
    }): void;
}

/** Optional task-specific recovery controls. */
export interface FallbackRunOptions {
    /** Allow a specific structured-output task to rotate models in Night Shift even when global fallback is off. */
    allowInvalidJsonModelRecovery?: boolean;
}

/** Context passed to retry attempts for refusal and strategy handling. */
export interface FallbackAttemptInfo {
    refusalCount: number;
    lastErrorWasRefusal: boolean;
    lastErrorCode?: string;
}

const runWithFallbackInternal = async <T>(
    operation: (modelId: string, retryCount: number, signal?: AbortSignal, attemptInfo?: FallbackAttemptInfo) => Promise<T>,
    requestedModelId: string = 'auto',
    signal?: AbortSignal,
    onProgress?: AIProgressCallback,
    options?: FallbackRunOptions
): Promise<T> => {
    const settings = getProviderSettings();
    const isFallbackEnabled = settings.enableAutoFallback !== false;
    const isNightShift = resolveNightShiftEnabled(settings.nightShiftEnabled);

    const retryIntervalMs = (settings.apiRetryInterval || 5) * 1000;
    const maxRetries = settings.apiMaxRetries || 5;

    // Meghatározzuk a kért modell providerjét
    const requestedProvider = inferProviderFromModelId(requestedModelId);
    logger.debug(`[runWithFallback] Kért modell: ${requestedModelId}, Provider: ${requestedProvider}`, 'Fallback');

    /** Modell → provider feloldása a regisztrált listából, majd inferálással. */
    const resolveProvider = (modelId: string): string => {
        const info = findModelInfo(modelId);
        return info?.providerId || inferProviderFromModelId(modelId);
    };
    const possibleModels = [requestedModelId, settings.fallbackModel1, settings.fallbackModel2, settings.fallbackModel3,
        ...(settings.nightShiftFallbackModels || '').split(',')].filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
    if (possibleModels.some(model => resolveProvider(model.trim()) === 'tokenra')) await refreshTokenraKeyStatus();

    // --- TASK 15: API kulcs státusz ellenőrzése ---
    // Ha NINCS API kulcs egyetlen provider-hez sem (Google, OpenRouter, OpenAI,
    // DeepSeek, Mistral, Grok), a Pollinations statikus text modell ("openai")
    // legyen az ELSŐ a próbálandó listában — ingyenes és kulcs nélkül működik.
    // M14 (2026-11-13, élőben mérve): a Pollinations Classic API ingyenes
    // szintjén már csak az "openai-fast" él; a korábbi "mistral" és "llama"
    // nevek 404/403-at adnak, ezért ki vannak véve a listából (a halott nevek
    // csak felesleges feketelistázási kört okoztak a fallback-láncban).
    const POLLINATIONS_STATIC_TEXT_MODELS = ['openai'];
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

    if (isNightShift) {
        // ════════════════════════════════════════════════════════════════
        // ÉJJELI MŰSZAK — SZÁNDÉKOSAN KORLÁTLAN
        // ════════════════════════════════════════════════════════════════
        // A felhasználó kérése (2026-12-13):
        //  - ÁTMENETI hiba (429, timeout, 5xx, hálózat, üres válasz):
        //    először ugyanazt a modellt és promptstratégiát próbálja újra,
        //    változatlan paraméterekkel és megszakítható backoff-fal. Ha a
        //    fallback aktív, a küszöb elérése után másik modellre is válthat.
        //  - VÉGLEGES hiba (401/403/refusal): fallback esetén azonnali modellváltás,
        //    fallback nélkül egyértelmű hiba. A felhasználói Stop mindig azonnali.
        // Ez NEM bug — ne "javítsd" korlátozásra.
        const maxRetriesSetting = settings.nightShiftMaxRetries ?? 0; // 0 = végtelen
        const effectiveMaxAttempts = maxRetriesSetting > 0 ? maxRetriesSetting : Infinity;
        const backoffSchedule = settings.nightShiftBackoffSchedule || DEFAULT_BACKOFF_SCHEDULE;
        const refusalStrategy = settings.nightShiftRefusalStrategy || 'both';
        const transientFallbackThreshold = Math.max(1, Math.floor(settings.nightShiftFallbackThreshold || 3));

        const originalModel = modelsToTry[0] || (isExplicitModel ? requestedModelId : 'auto');
        const fallbackModelList = (settings.nightShiftFallbackModels || "")
            .split(',')
            .map((m: string) => m.trim())
            .filter((m: string) => m.length > 0);

        const canSwitchModel = isFallbackEnabled;

        let activeModelId = originalModel;
        let retryCount = 0;
        let totalAttempts = 0;
        let refusalCount = 0;
        let consecutiveTransientFailures = 0;
        // Invalid structured output is deterministic model non-compliance, not a transient network fault.
        // Allow one same-model retry; after the second malformed result, exhaust this model for this run.
        let consecutiveInvalidJsonFailures = 0;
        let invalidJsonRecoveryActive = false;
        let lastErrorCode: string | undefined;
        // Per-run exhaustion prevents an all-failed model pool from cycling forever.
        // This does NOT limit transient retries on the current model.
        const exhaustedModelsThisRun = new Set<string>();

        logger.system(`[NIGHT SHIFT] Aktív: ${activeModelId} (max próbálkozás: ${maxRetriesSetting > 0 ? maxRetriesSetting : '∞'})`, "GeminiBase");

        /**
         * Következő modell kiválasztása éjjeli módban.
         * Sorrend: nightShiftFallbackModels → modelsToTry → összes elérhető modell.
         * Kihagyja az aktuálisat, a feketelistázottakat és a nyitott áramkörű providereket.
         */
        const hasRecoveryCredentials = (modelId: string): boolean => {
            const provider = resolveProvider(modelId);
            if (provider === 'local' || provider === 'pollinations' || provider === 'puter' || provider.startsWith('custom-')) return true;
            try {
                return Boolean(getRawApiKey(provider));
            } catch {
                return false;
            }
        };

        const pickNextNightModel = (current: string, requireCredentials = false): string | null => {
            const candidates: string[] = [];
            const push = (id: string | null | undefined) => {
                if (!id) return;
                const trimmed = id.trim();
                if (!trimmed) return;
                // Invalid structured-output recovery must never route manuscript
                // formatting to agent/tool, image, video, audio or other specialist models.
                const capability = findModelInfo(trimmed) as any;
                const taskType = String(capability?.testTask || '').toLowerCase();
                const specialistModel = /(computer[-_ ]?use|antigravity|robotics|imagen|veo|tts|speech|audio|embedding|embed|music|(?:^|[-_])image(?:[-_]|$))/i.test(trimmed)
                    || capability?.isVeo === true || capability?.isImagen === true || capability?.isTTS === true
                    || ['image', 'video', 'audio'].includes(taskType);
                if (requireCredentials && specialistModel) {
                    logger.warn(`[NIGHT SHIFT] Nem megfelelő szöveges feladatra, tartalékmodell kihagyva: ${trimmed}`, 'Fallback');
                    return;
                }
                if (!candidates.includes(trimmed)) candidates.push(trimmed);
            };
            fallbackModelList.forEach(push);
            modelsToTry.forEach(push);
            getAvailableModels().forEach(m => {
                if (!m.isVeo && !m.isImagen && !m.isTTS) push(m.id);
            });
            push(originalModel);

            return selectNextNightShiftModel(candidates, current, id =>
                exhaustedModelsThisRun.has(id) ||
                sessionFailedModels.has(id) ||
                providerCircuitBreaker.isOpen(resolveProvider(id)) ||
                (requireCredentials && !hasRecoveryCredentials(id))
            );
        };

        const permanentStopError = (err: ProviderError, modelId: string, canTryAnotherModel = isFallbackEnabled): ProviderError => {
            clearNightShiftStatus();
            const reason = err.kind === 'refusal' ? 'tartalom-megtagadás' : 'végleges hiba';
            const fallbackNote = canTryAnotherModel
                ? 'Nincs tovabbi kiprobalhato modell.'
                : 'Az Automatikus Tartalékrendszer ki van kapcsolva, ezért a rendszer nem vált modellt.';
            const message = `[NIGHT SHIFT] Leállás: ${reason} a(z) ${modelId} modellnél (${err.code}${err.status ? `, HTTP ${err.status}` : ''}). ${fallbackNote} Eredeti hiba: ${err.message}`;
            logger.error(message, 'Fallback');
            return new ProviderError(message, {
                provider: err.provider,
                status: err.status,
                code: err.code,
                kind: 'permanent',
                cause: err
            });
        };

        while (totalAttempts < effectiveMaxAttempts) {
            totalAttempts++;

            if (signal?.aborted || isUserAbortRequested()) { clearNightShiftStatus(); throw createAbortError(); }

            try {
                if (onProgress) onProgress({
                    message: `Éjjeli műszak: ${activeModelId} (${retryCount + 1}. próbálkozás)`,
                    modelId: activeModelId,
                    retryCount,
                    isNightShift: true
                });

                recordNightShiftAttempt(activeModelId);
                const result = await operation(activeModelId, retryCount, signal, { refusalCount, lastErrorWasRefusal: refusalCount > 0, lastErrorCode });
                const validated = assertNonEmptyResponse(result, resolveProvider(activeModelId), activeModelId);
                lastSuccessfulModelId = activeModelId;
                clearNightShiftStatus();
                return validated;
            } catch (rawError: any) {
                if (signal?.aborted || isUserAbortRequested() || (rawError as any)?.name === 'AbortError') {
                    clearNightShiftStatus();
                    throw createAbortError();
                }

                const provider = resolveProvider(activeModelId);
                const err = classifyProviderError(rawError, provider);
                if (err.kind === 'aborted') throw createAbortError();
                lastError = err;
                lastErrorCode = err.code;
                recordNightShiftAttempt(activeModelId, err.message);

                // Malformed JSON cannot improve through an unbounded identical retry loop.
                // Retry the same model once, then switch to an unused model or stop safely.
                if (err.code === 'INVALID_JSON_RESPONSE') {
                    consecutiveInvalidJsonFailures++;
                    consecutiveTransientFailures = 0;
                    if (shouldRetryNightShiftInvalidJson(consecutiveInvalidJsonFailures)) {
                        retryCount++;
                        logger.warn(`[NIGHT SHIFT] Hibás JSON (${consecutiveInvalidJsonFailures}/2) a(z) ${activeModelId} modelltől; egy javító újrapróbálkozás következik.`, 'Fallback');
                        continue;
                    }
                    exhaustedModelsThisRun.add(activeModelId);
                    // Only formatting opts into this narrow exception; other tasks honor global fallback.
                    const canRecoverInvalidJson = shouldAllowInvalidJsonModelRecovery(isNightShift, isFallbackEnabled, options?.allowInvalidJsonModelRecovery === true);
                    const nextModel = canRecoverInvalidJson ? pickNextNightModel(activeModelId, true) : null;
                    if (!nextModel) {
                        throw permanentStopError(err, activeModelId, canRecoverInvalidJson);
                    }
                    invalidJsonRecoveryActive = canRecoverInvalidJson;
                    logger.system(`[NIGHT SHIFT] Modell kizárva hibás JSON miatt: ${activeModelId} -> ${nextModel}`, 'Fallback');
                    activeModelId = nextModel;
                    retryCount = 0;
                    refusalCount = 0;
                    consecutiveTransientFailures = 0;
                    consecutiveInvalidJsonFailures = 0;
                    lastErrorCode = undefined;
                    continue;
                }
                consecutiveInvalidJsonFailures = 0;

                // ─── TARTALOM-MEGTAGADÁS ────────────────────────────────
                // Először prompt-stratégiák (max 3), aztán modellváltás / leállás.
                if (err.kind === 'refusal') {
                    consecutiveTransientFailures = 0;
                    refusalCount++;
                    logger.warn(`⚠️ [NIGHT SHIFT] AI megtagadás (${refusalCount}. alkalom): ${activeModelId}`, 'Fallback');

                    const allowStrategyRetry = shouldRetryNightShiftRefusal(refusalStrategy, refusalCount);
                    if (allowStrategyRetry) {
                        retryCount++;
                        continue; // megtagadásnál nincs várakozás
                    }
                    if (!shouldSwitchModelAfterNightShiftRefusals(refusalStrategy)) {
                        throw permanentStopError(err, activeModelId);
                    }

                    const canSwitchForRecovery = canSwitchModel || invalidJsonRecoveryActive;
                    const decision = decideFallbackAction(err, {
                        nightShift: true,
                        fallbackEnabled: canSwitchForRecovery,
                        attempt: totalAttempts,
                        retryIntervalMs,
                        backoffSchedule
                    });
                    if (decision.action === 'stop') throw permanentStopError(err, activeModelId, canSwitchForRecovery);

                    const nextModel = pickNextNightModel(activeModelId, invalidJsonRecoveryActive);
                    if (!nextModel) throw permanentStopError(err, activeModelId, canSwitchForRecovery);

                    logger.system(`[NIGHT SHIFT] VÁLTÁS (megtagadás): ${activeModelId} -> ${nextModel}`, 'Fallback');
                    exhaustedModelsThisRun.add(activeModelId);
                    sessionFailedModels.add(activeModelId);
                    activeModelId = nextModel;
                    retryCount = 0;
                    refusalCount = 0;
                    consecutiveTransientFailures = 0;
                    continue;
                }

                // ─── VÉGLEGES HIBA (401/403/404/bad request) ────────────
                if (err.kind === 'permanent') {
                    consecutiveTransientFailures = 0;
                    logger.warn(`[NIGHT SHIFT] Végleges hiba (${activeModelId}): ${err.code}${err.status ? ` HTTP ${err.status}` : ''} — ${err.message.substring(0, 160)}`, 'Fallback');

                    const canSwitchForRecovery = canSwitchModel || invalidJsonRecoveryActive;
                    const decision = decideFallbackAction(err, {
                        nightShift: true,
                        fallbackEnabled: canSwitchForRecovery,
                        attempt: totalAttempts,
                        retryIntervalMs,
                        backoffSchedule
                    });
                    if (decision.action === 'stop') throw permanentStopError(err, activeModelId, canSwitchForRecovery);

                    const nextModel = pickNextNightModel(activeModelId, invalidJsonRecoveryActive);
                    if (!nextModel) throw permanentStopError(err, activeModelId, canSwitchForRecovery);

                    logger.system(`[NIGHT SHIFT] VÁLTÁS: ${activeModelId} -> ${nextModel}`, 'Fallback');
                    exhaustedModelsThisRun.add(activeModelId);
                    sessionFailedModels.add(activeModelId);
                    activeModelId = nextModel;
                    retryCount = 0;
                    refusalCount = 0;
                    consecutiveTransientFailures = 0;
                    continue;
                }

                // ÁTMENETI HIBA / ÜRES VÁLASZ / ISMERETLEN:
                // először ugyanazt a modellt és promptstratégiát próbáljuk újra,
                // változatlan kérésparaméterekkel. Ha az automatikus fallback aktív,
                // a beállított küszöb után másik modellre is átválthatunk.
                retryCount++;
                consecutiveTransientFailures++;
                if (shouldSwitchNightShiftModelOnTransient(canSwitchModel, consecutiveTransientFailures, transientFallbackThreshold)) {
                    const nextModel = pickNextNightModel(activeModelId);
                    if (nextModel) {
                        logger.system(`[NIGHT SHIFT] Átmeneti hibák (${consecutiveTransientFailures}) után fallback modellváltás: ${activeModelId} -> ${nextModel}`, 'Fallback');
                        exhaustedModelsThisRun.add(activeModelId);
                        sessionFailedModels.add(activeModelId);
                        activeModelId = nextModel;
                        retryCount = 0;
                        refusalCount = 0;
                        consecutiveTransientFailures = 0;
                        continue;
                    }
                    logger.warn(`[NIGHT SHIFT] Nincs elérhető fallback modell; folytatás ugyanazzal: ${activeModelId}`, 'Fallback');
                }
                const decision = decideFallbackAction(err, {
                    nightShift: true,
                    fallbackEnabled: canSwitchModel,
                    attempt: totalAttempts,
                    retryIntervalMs,
                    backoffSchedule
                });
                const waitTime = decision.waitMs;
                const maxLabel = maxRetriesSetting > 0 ? String(maxRetriesSetting) : '∞';

                logger.warn(
                    `⚠️ [Night Shift] Átmeneti hiba ${activeModelId}: ${err.code} — ${err.message.substring(0, 160)} ` +
                    `(összes: ${totalAttempts}/${maxLabel}, várakozás: ${Math.round(waitTime / 1000)} mp)`,
                    'Fallback'
                );

                await interruptibleSleep(waitTime, signal);
            }
        }

        // Ha ide érünk, a felhasználó által beállított max próbálkozás elfogyott.
        const maxLabel = maxRetriesSetting > 0 ? String(maxRetriesSetting) : '∞';
        const lastMessage = lastError ? classifyProviderError(lastError).message : 'ismeretlen';
        clearNightShiftStatus();
        logger.error(`[NIGHT SHIFT] Elértük a beállított maximum próbálkozást (${maxLabel}). Leállás. Utolsó hiba: ${lastMessage}`, 'Fallback');
        throw lastError || new ProviderError(`[NIGHT SHIFT] Maximum próbálkozások (${maxLabel}) elérve.`, {
            kind: 'transient'
        });
    }

    // ════════════════════════════════════════════════════════════════════
    // NORMÁL MÓD
    // ════════════════════════════════════════════════════════════════════
    // A felhasználó panasza szerint korábban "több sikertelen kérés is történt
    // és sem újrapróbálkozás, sem stratégia váltás, sem modellváltás nem volt".
    // Most: per-modell retry (stratégia-váltással), 429/átmeneti hibánál
    // backoff + modellváltás, 401/403-nál provider-áramkör + modellváltás.
    const normalBudget = ensureNormalModeBudget();
    let normalBudgetFinished = false;
    const finishNormalBudget = () => { if (!normalBudgetFinished) { normalBudgetFinished = true; endNormalModeBudget(normalBudget.scopeId); } };
    let retryCount = 0;
    const normalizeModelLabel = (modelId: string) => modelId || 'ismeretlen';

    for (const modelId of modelsToTry) {
        if (signal?.aborted) { finishNormalBudget(); throw createAbortError(); }
        if (sessionFailedModels.has(modelId)) continue;

        const provider = resolveProvider(modelId);
        if (providerCircuitBreaker.isOpen(provider)) {
            logger.warn(`[Normal] A(z) ${provider} szolgáltató áramköre nyitva (401/403 miatt) — ${modelId} kihagyva.`, 'Fallback');
            continue;
        }

        // HIBA JAVÍTÁS (2026-10-03): Per-modell retry ciklus. Ugyanazzal a
        // modellel maxRetries alkalommal próbálkozunk, stratégia váltással.
        // Ha minden retry sikertelen, akkor váltunk a következő modellre.
        let modelRetryCount = 0;
        let modelRefusalCount = 0;
        const modelMaxRetries = maxRetries; // pl. 5
        let modelFailed = false;

        while (modelRetryCount < modelMaxRetries) {
            if (signal?.aborted) { finishNormalBudget(); throw createAbortError(); }
            const budgetSnapshot = recordNormalModeAttempt(modelId);
            if (!budgetSnapshot) { const exhausted = getNormalModeBudgetSnapshot(); finishNormalBudget(); throw new NormalModeBudgetExceededError(exhausted); }

            const attemptController = new AbortController();
            const abortAttempt = () => attemptController.abort();
            if (signal?.aborted) attemptController.abort(); else signal?.addEventListener('abort', abortAttempt, { once: true });
            try {
                if (onProgress) onProgress({
                    message: `Próbálkozás: ${modelId} (${modelRetryCount + 1}/${modelMaxRetries}. újrapróbálkozás)`,
                    modelId,
                    retryCount: modelRetryCount,
                    isNightShift: false
                });
                const result = await raceWithNormalModeDeadline(operation(modelId, modelRetryCount, attemptController.signal, { refusalCount: modelRefusalCount, lastErrorWasRefusal: modelRefusalCount > 0 }))
                    .catch((e:any)=>{ if (isNormalModeBudgetExceeded(e)) attemptController.abort(); throw e; });
                const validated = assertNonEmptyResponse(result, provider, modelId);
                lastSuccessfulModelId = modelId;
                signal?.removeEventListener('abort', abortAttempt);
                finishNormalBudget();
                return validated;
            } catch (rawError: any) {
                signal?.removeEventListener('abort', abortAttempt);
                if (isNormalModeBudgetExceeded(rawError)) { finishNormalBudget(); throw rawError; }
                if (signal?.aborted || (rawError as any)?.name === 'AbortError') {
                    finishNormalBudget();
                    throw createAbortError();
                }

                const err = classifyProviderError(rawError, provider);
                if (err.kind === 'aborted') { finishNormalBudget(); throw createAbortError(); }
                lastError = err;
                if (err.kind === 'refusal') modelRefusalCount++;
                recordNormalModeError(err.message);

                const decision = decideFallbackAction(err, {
                    nightShift: false,
                    fallbackEnabled: isFallbackEnabled,
                    attempt: modelRetryCount + 1,
                    retryIntervalMs
                });

                // ─── VÉGLEGES HIBA ─────────────────────────────────────
                // 401/403 (érvénytelen API kulcs), 404 (nem létező modell),
                // egyenleg hiba: a modellt feketelistázzuk, és a következőre
                // lépünk. 401/403 esetén a provider-áramkört is nyitjuk.
                if (decision.action === 'switch-model' || decision.action === 'stop') {
                    if (err.status === 401 || err.status === 403) {
                        providerCircuitBreaker.trip(provider);
                        logger.warn(`[Normal] ${provider} szolgáltató 401/403 — áramkör ${PROVIDER_BREAKER_TTL_MS / 60000} percre nyitva.`, 'Fallback');
                    }
                    logger.warn(`[AIBase] Végleges hiba (${normalizeModelLabel(modelId)}): ${err.code}${err.status ? ` HTTP ${err.status}` : ''} — ${err.message.substring(0, 140)}. Session feketelistára, következő modell.`, 'Fallback');
                    sessionFailedModels.add(modelId);
                    modelFailed = true;
                    break; // kilép a per-modell retry loop-ból → következő modell
                }

                // ─── ÁTMENETI / ÜRES / ISMERETLEN / MEGTAGADÁS ─────────
                // 429/quota esetén a modellt feketelistázzuk (a normál lánc
                // gyorsan tovább tud lépni), de előbb még retry-olunk rajta.
                const isRateLimit = err.kind === 'transient' &&
                    (err.status === 429 || /rate[ _-]?limit|quota/i.test(err.message));

                if (isRateLimit) {
                    sessionFailedModels.add(modelId);
                }

                const waitTime = decision.waitMs;

                logger.warn(
                    `[Normal] Hiba (${normalizeModelLabel(modelId)}): ${err.code} — ${err.message.substring(0, 160)}. ` +
                    `Újrapróbálkozás ${modelRetryCount + 2}/${modelMaxRetries} ${Math.round(waitTime / 1000)} mp múlva...`,
                    'Fallback'
                );

                try { await interruptibleSleep(waitTime, signal); }
                catch (sleepError) { finishNormalBudget(); throw sleepError; }

                modelRetryCount++;
                retryCount++;
            }
        }

        // Ha ide érünk, a modell összes retry-ja sikertelen volt.
        if (!modelFailed) {
            logger.warn(`[Normal] Modell ${modelId} kimerült (${modelMaxRetries} sikertelen próbálkozás). Váltás a következő modellre...`, 'Fallback');
        }
    }

    finishNormalBudget();
    throw lastError || new Error("Minden modell sikertelen.");
};


/** Public wrapper: all fallback-backed generation routes share one global stop control. */
export const runWithFallback = async <T>(
 operation: (modelId: string, retryCount: number, signal?: AbortSignal, attemptInfo?: FallbackAttemptInfo) => Promise<T>,
 requestedModelId: string = 'auto',
 externalSignal?: AbortSignal,
 onProgress?: AIProgressCallback,
    options?: FallbackRunOptions
): Promise<T> => {
 const controller = new AbortController();
 const abortFromCaller = () => controller.abort();
 if (externalSignal?.aborted) controller.abort(); else externalSignal?.addEventListener('abort', abortFromCaller, { once: true });
 const unregister = registerActiveGeneration(controller, requestedModelId, resolveNightShiftEnabled(getProviderSettings().nightShiftEnabled));
 try {
  if (controller.signal.aborted) throw createAbortError();
  return await raceWithAbort(runWithFallbackInternal(operation, requestedModelId, controller.signal, onProgress, options), controller.signal);
 } catch (error) {
  if (isNormalModeBudgetExceeded(error)) controller.abort();
  throw error;
 } finally { externalSignal?.removeEventListener('abort', abortFromCaller); unregister(); }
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
