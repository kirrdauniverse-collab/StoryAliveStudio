/**
 * services/ai/fallbackPolicy.ts
 *
 * Tiszta döntési szabályok a fallback-lánchoz (4. javítási kör, 1. rész).
 *
 * MIÉRT külön modul: így a viselkedés (éjjeli vs. normál mód, átmeneti vs.
 * végleges hiba, 429 vs. 401) egyszerűen és gyorsan tesztelhető anélkül,
 * hogy a teljes aiBase/aiFallback importláncot (Puter, localStorage, fetch)
 * be kellene tölteni.
 *
 * A runWithFallback ezt a modult használja a tényleges döntésekhez.
 */

import { classifyProviderError, type ProviderErrorKind } from './providerError';

export type FallbackAction = 'retry-same' | 'switch-model' | 'stop';
export type NightShiftRefusalStrategy = 'both' | 'retry_strategies' | 'switch_model';

/** Select the first eligible model without reopening models already exhausted in this run. */
export const selectNextNightShiftModel = (
    candidates: string[],
    currentModel: string,
    isUnavailable: (modelId: string) => boolean
): string | null => candidates.find(modelId => modelId !== currentModel && !isUnavailable(modelId)) ?? null;

/** The initial prompt is strategy 1; only two retries are needed to try all 3 strategies. */
export const shouldRetryNightShiftRefusal = (strategy: NightShiftRefusalStrategy, refusalCount: number): boolean =>
    strategy !== 'switch_model' && refusalCount < 3;

/** Strategy-only mode must stop after the third strategy, never silently switch models. */
export const shouldSwitchModelAfterNightShiftRefusals = (strategy: NightShiftRefusalStrategy): boolean =>
    strategy !== 'retry_strategies';

/** Transient failures keep the same model until the configured fallback threshold. */
/** Invalid structured output gets one same-model retry, never an infinite Night Shift loop. */
export const shouldRetryNightShiftInvalidJson = (consecutiveFailures: number): boolean =>
    consecutiveFailures < 2;

/** Night Shift may rotate models for malformed structured output even when
 * general automatic fallback is disabled. This is a narrow recovery path. */
export const shouldAllowInvalidJsonModelRecovery = (
    nightShiftEnabled: boolean,
    automaticFallbackEnabled: boolean,
    taskSpecificRecoveryEnabled = false
): boolean => automaticFallbackEnabled || (nightShiftEnabled && taskSpecificRecoveryEnabled);

export const shouldSwitchNightShiftModelOnTransient = (
    fallbackEnabled: boolean,
    consecutiveFailures: number,
    threshold: number
): boolean => fallbackEnabled && threshold > 0 && consecutiveFailures >= threshold;

export interface FallbackDecision {
    action: FallbackAction;
    kind: ProviderErrorKind;
    /** Javasolt várakozás a következő próbálkozás előtt (ms). */
    waitMs: number;
    /** Emberi nyelvű indoklás a naplóhoz. */
    reason: string;
}

export interface FallbackPolicyOptions {
    /** Éjjeli műszak mód (szándékosan korlátlan átmeneti újrapróbálkozás). */
    nightShift: boolean;
    /** Az Automatikus Tartalékrendszer aktív-e. */
    fallbackEnabled: boolean;
    /** 1-alapú próbálkozás-sorszám (az éjjeli backoffhoz). */
    attempt?: number;
    /** Alap retry intervallum (ms), alapértelmezés 5000. */
    retryIntervalMs?: number;
    /** Backoff ütemezés másodpercben. */
    backoffSchedule?: number[];
}

const DEFAULT_BACKOFF_SCHEDULE = [5, 10, 20, 60, 120, 240];

/** Exponenciális backoff: base * 2^min(n,6), maximum 60 mp. */
export const computeBackoffMs = (baseMs: number, retryCount: number): number => {
    const exponent = Math.min(Math.max(retryCount, 0), 6);
    return Math.min(baseMs * Math.pow(2, exponent), 60_000);
};

const isRateLimit = (kind: ProviderErrorKind, status: number | undefined, message: string): boolean => {
    if (kind !== 'transient') return false;
    return status === 429 || /rate[ _-]?limit|quota|too many requests/i.test(message);
};

/**
 * Egy hiba alapján eldönti, mi történjen.
 *
 * ÉJJELI MŰSZAK (szándékosan korlátlan):
 *   - átmeneti / üres / ismeretlen → UGYANAZ a modell, lassú backoff, Retry-After
 *     tiszteletben tartásával. A modellváltás küszöbét a night-shift vezérlő kezeli.
 *   - végleges (401/403/404) vagy megtagadás → ha a tartalék aktív, modellváltás;
 *     ha nem, leállás egyértelmű hibával.
 *
 * NORMÁL MÓD:
 *   - végleges (401/403/404) → modellváltás (401/403 esetén provider-áramkör).
 *   - átmeneti / üres / megtagadás / ismeretlen → ugyanazon modell retry-ja,
 *     majd a hívó a maxRetries után a következő modellre vált (fallback lánc).
 */
export const decideFallbackAction = (
    error: unknown,
    options: FallbackPolicyOptions
): FallbackDecision => {
    const err = classifyProviderError(error);
    const kind = err.kind;
    const message = err.message || '';
    const attempt = Math.max(1, options.attempt ?? 1);
    const retryIntervalMs = options.retryIntervalMs ?? 5_000;
    const schedule = options.backoffSchedule && options.backoffSchedule.length > 0
        ? options.backoffSchedule
        : DEFAULT_BACKOFF_SCHEDULE;

    if (kind === 'aborted') {
        return { action: 'stop', kind, waitMs: 0, reason: 'megszakítás (Stop)' };
    }

    if (options.nightShift) {
        if (kind === 'permanent' || kind === 'refusal') {
            if (options.fallbackEnabled) {
                return {
                    action: 'switch-model',
                    kind,
                    waitMs: 1_000,
                    reason: kind === 'refusal'
                        ? 'éjjeli mód: tartalom-megtagadás → modellváltás (tartalék aktív)'
                        : 'éjjeli mód: végleges hiba → modellváltás (tartalék aktív)'
                };
            }
            return {
                action: 'stop',
                kind,
                waitMs: 0,
                reason: kind === 'refusal'
                    ? 'éjjeli mód: tartalom-megtagadás, a tartalék ki van kapcsolva → leállás'
                    : 'éjjeli mód: végleges hiba, a tartalék ki van kapcsolva → leállás'
            };
        }

        // Átmeneti / üres / ismeretlen: UGYANAZ a modell, akár örökké.
        const scheduleIndex = Math.min(attempt - 1, schedule.length - 1);
        const scheduledMs = (schedule[scheduleIndex] || schedule[schedule.length - 1]) * 1000;
        const waitMs = Math.max(
            computeBackoffMs(retryIntervalMs, attempt),
            scheduledMs,
            err.retryAfterMs ?? 0,
            5_000
        );
        return {
            action: 'retry-same',
            kind,
            waitMs,
            reason: `éjjeli mód: ${kind} hiba → ugyanaz a modell, várakozás ${Math.round(waitMs / 1000)} mp`
                + (err.retryAfterMs ? ' (Retry-After)' : '')
        };
    }

    // NORMÁL MÓD
    if (kind === 'permanent') {
        return {
            action: 'switch-model',
            kind,
            waitMs: 0,
            reason: 'normál mód: végleges hiba → következő modell'
        };
    }

    const rateLimited = isRateLimit(kind, err.status, message);
    const waitMs = Math.max(
        computeBackoffMs(retryIntervalMs, attempt),
        err.retryAfterMs ?? 0,
        rateLimited ? 10_000 : 0
    );
    return {
        action: 'retry-same',
        kind,
        waitMs,
        reason: `normál mód: ${kind} hiba → újrapróbálkozás ugyanazzal a modellel (${Math.round(waitMs / 1000)} mp)`
    };
};
