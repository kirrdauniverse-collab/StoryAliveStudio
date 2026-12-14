/**
 * services/ai/nightShiftJobStore.ts
 *
 * Round 2: az éjjeli (és megszakítható AI) feladatok tartós állapotának
 * tiszta, tesztelhető szabályai. A tényleges localforage I/O a
 * useTextEditorAI-ban marad — itt a döntési logika él, hogy unit teszttel
 * igazolható legyen:
 *   - mikor tekinthető lejártnak a mentett munka
 *   - STOP flag / completed → nincs auto-resume
 *   - éjjeli mód + incomplete → automatikus folytatás
 *   - normál mód + incomplete → javaslatok visszatöltése, de NINCS auto-restart
 */

export const PENDING_WORK_KEY_PREFIX = 'pending_ai_work_';
export const STOPPED_FLAG_PREFIX = 'storyalive_stopped_';
export const MAX_PENDING_AGE_MS = 24 * 60 * 60 * 1000; // 24 óra

export interface PendingAiWork {
    content?: string;
    suggestions?: any[];
    mode?: string;
    settings?: any;
    completedCount?: number;
    totalCount?: number;
    completed?: boolean;
    timestamp?: number;
    projectId?: string;
    /** Explicit éjjeli jelölés (settings.nightShiftEnabled is elég, de snapshot). */
    nightShift?: boolean;
}

export function pendingWorkKey(projectId: string): string {
    return `${PENDING_WORK_KEY_PREFIX}${projectId}`;
}

export function stoppedFlagKey(projectId: string): string {
    return `${STOPPED_FLAG_PREFIX}${projectId}`;
}

export function isPendingWorkExpired(
    data: PendingAiWork | null | undefined,
    nowMs: number = Date.now(),
    maxAgeMs: number = MAX_PENDING_AGE_MS
): boolean {
    if (!data) return true;
    const ts = typeof data.timestamp === 'number' ? data.timestamp : 0;
    if (!ts) return false; // régi bejegyzés timestamp nélkül — ne dobjuk el azonnal
    return nowMs - ts > maxAgeMs;
}

export function hasResumableSuggestions(data: PendingAiWork | null | undefined): boolean {
    return !!(data && Array.isArray(data.suggestions) && data.suggestions.length > 0);
}

/**
 * Automatikus generálás-újraindítás feltételei:
 *  - van részeredmény
 *  - NINCS STOP flag
 *  - completed !== true
 *  - van mode + settings
 *  - éjjeli műszak aktív (settings.nightShiftEnabled VAGY data.nightShift)
 *
 * Normál módban a javaslatok visszatölthetők áttekintésre, de a generálás
 * nem indul újra magától (a felhasználó dönt).
 */
export function shouldAutoResumeGeneration(
    data: PendingAiWork | null | undefined,
    stoppedFlag: boolean | string | null | undefined,
    nightShiftEnabledFromUi?: boolean
): boolean {
    if (!hasResumableSuggestions(data)) return false;
    if (stoppedFlag) return false;
    if (data!.completed === true) return false;
    if (!data!.mode || !data!.settings) return false;

    const fromSettings = data!.settings?.nightShiftEnabled === true;
    const fromSnapshot = data!.nightShift === true;
    const fromUi = nightShiftEnabledFromUi === true;
    return fromSettings || fromSnapshot || fromUi;
}

/** Javaslatok visszatöltése (áttekintés) — STOP / completed esetén sem. */
export function shouldRestoreSuggestions(
    data: PendingAiWork | null | undefined,
    stoppedFlag: boolean | string | null | undefined
): boolean {
    if (!hasResumableSuggestions(data)) return false;
    if (stoppedFlag) return false;
    if (data!.completed === true) return false;
    return true;
}

export function buildPendingWorkPayload(
    projectId: string,
    content: string,
    suggestions: any[],
    mode: string,
    settings: any,
    completedCount: number,
    completed: boolean,
    totalCount?: number
): PendingAiWork {
    return {
        content,
        suggestions,
        mode,
        settings,
        completedCount,
        totalCount,
        completed,
        timestamp: Date.now(),
        projectId,
        nightShift: settings?.nightShiftEnabled === true
    };
}
