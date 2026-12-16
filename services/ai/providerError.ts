/**
 * services/ai/providerError.ts
 *
 * Egységes, típusos szolgáltatói hiba-modell (4. javítási kör, 1. rész).
 *
 * MIÉRT: korábban a fallback-lánc kizárólag részstring-kereséssel
 * ("401", "429", "quota", "fetch") próbálta kitalálni, hogy egy hiba
 * átmeneti (retry), végleges (modellváltás / leállás) vagy tartalom-
 * megtagadás (AI_REFUSAL). Ez törékeny volt: egy modellnévben vagy egy
 * hibaüzenet szövegében véletlenül előforduló szám is rossz ágra vihette
 * a döntést, és a `Retry-After` fejlécet sosem olvastuk.
 *
 * MEGOLDÁS: minden hiba egy `ProviderError` objektummá alakítható, amely
 * explicit mezőkben hordozza a döntéshez szükséges adatokat:
 *   - provider  : melyik szolgáltató hibázott
 *   - status    : HTTP státuszkód (ha ismert)
 *   - code      : stabil gépi kód (pl. RATE_LIMIT, AUTH_FAILED, EMPTY_RESPONSE)
 *   - retryAfterMs : a szerver által kért várakozás (Retry-After fejléc / üzenet)
 *   - kind      : 'transient' | 'permanent' | 'refusal' | 'empty' | 'aborted' | 'unknown'
 *
 * A modul szándékosan NEM importál semmit az aiBase/aiFallback modulokból,
 * így nem keletkezik körkörös import.
 */

export type ProviderErrorKind =
    | 'transient'
    | 'permanent'
    | 'refusal'
    | 'empty'
    | 'aborted'
    | 'unknown';

export interface ProviderErrorInit {
    provider?: string;
    status?: number;
    code?: string;
    retryAfterMs?: number;
    kind?: ProviderErrorKind;
    cause?: unknown;
}

const CODE_BY_KIND: Record<ProviderErrorKind, string> = {
    transient: 'TRANSIENT_ERROR',
    permanent: 'PERMANENT_ERROR',
    refusal: 'AI_REFUSAL',
    empty: 'EMPTY_RESPONSE',
    aborted: 'ABORTED',
    unknown: 'UNKNOWN_ERROR'
};

/** Stabil, típusos szolgáltatói hiba. */
export class ProviderError extends Error {
    readonly provider: string;
    readonly status?: number;
    readonly code: string;
    readonly retryAfterMs?: number;
    readonly kind: ProviderErrorKind;
    /** Igaz, ha a hiba átmeneti — ugyanaz a modell újrapróbálható. */
    readonly retryable: boolean;

    constructor(message: string, init: ProviderErrorInit = {}) {
        super(message);
        // Osztályhierarchia megőrzése (transzpilált kódban is instanceof-olható marad).
        Object.setPrototypeOf(this, new.target.prototype);
        this.name = 'ProviderError';
        this.provider = init.provider || 'unknown';
        this.status = init.status;
        this.kind = init.kind || 'unknown';
        this.code = init.code || CODE_BY_KIND[this.kind];
        this.retryAfterMs = init.retryAfterMs;
        this.retryable = this.kind === 'transient';
        if (init.cause !== undefined) {
            (this as any).cause = init.cause;
        }
    }
}

/** Abort hiba (a Stop gomb vagy egy megszakított signal). */
export const createAbortError = (message = 'ABORTED'): Error => {
    const err = new Error(message);
    err.name = 'AbortError';
    return err;
};

/** Üres / csak whitespace válasz — sosem számít sikernek. */
export const createEmptyResponseError = (provider = 'unknown', modelId?: string): ProviderError => {
    const where = modelId ? ` (${provider}/${modelId})` : ` (${provider})`;
    return new ProviderError(`A modell üres választ adott${where}. Fallback a következő modellre.`, {
        provider,
        kind: 'empty',
        code: 'EMPTY_RESPONSE'
    });
};

/** Érvénytelen JSON javaslatlista — NEM megtagadás és NEM üres válasz.
 * A kis helyi modell formátumhibája: ugyanazzal a stratégiával újrapróbálható,
 * stratégiát váltani miatta értelmetlen (2026-12-16 napló). */
export const createInvalidJsonResponseError = (provider = 'unknown', modelId?: string, detail?: string): ProviderError => {
    const where = modelId ? ` (${provider}/${modelId})` : ` (${provider})`;
    return new ProviderError(
        `A modell nem érvényes JSON javaslatlistát adott${where} (nem explicit üres tömb, nem megtagadás).${detail ? ` ${detail}` : ''}`,
        { provider, kind: 'unknown', code: 'INVALID_JSON_RESPONSE' }
    );
};

/** Üres (vagy csak whitespace) szöveges eredmény hibává alakítása. */
export const assertNonEmptyResponse = <T>(result: T, provider = 'unknown', modelId?: string): T => {
    if (typeof result === 'string' && result.trim().length === 0) {
        throw createEmptyResponseError(provider, modelId);
    }
    if (result === null || result === undefined) {
        throw createEmptyResponseError(provider, modelId);
    }
    return result;
};

const ABORT_PATTERN = /\bABORTED\b|AbortError/i;
/** Detect an actual refusal only when it leads the response; quoted dialogue or an explanation may contain the same words. */
export const isRefusalResponse = (value: unknown): boolean => {
    const raw = value instanceof Error ? value.message : String(value ?? '');
    const text = raw.trim()
        .replace(/^```(?:text|markdown)?\s*/i, '')
        .replace(/^[\s"'\`*_>#]+/, '');
    const firstLine = text.slice(0, 600);
    return /^(?:AI_REFUSAL\s*:|I\s+(?:cannot|can't)\s+(?:help|assist|comply|provide|generate|fulfil|fulfill|process|edit|rewrite)\b|I\s+am unable to\s+(?:help|assist|provide|generate|process|edit|rewrite)\b|I'm sorry[, ]+(?:but\s+)?I\s+(?:cannot|can't|am unable)\b|Sorry[, ]+(?:but\s+)?I\s+(?:cannot|can't|am unable)\b|As an AI language model\b|Nem áll módomban\s+(?:segíteni|teljesíteni|megadni|végrehajtani)\b|Sajnálom,\s+de\s+(?:ezt\s+)?nem tudom\s+(?:megtenni|teljesíteni|megadni|végrehajtani)\b|Sajnos\s+nem tudok\s+(?:segíteni|teljesíteni|megadni|végrehajtani)\b|Nem tudok\s+ebben\s+segíteni\b|Ezt a kérést nem tudom teljesíteni\b)/i.test(firstLine);
};
const EMPTY_PATTERN = /\bEMPTY_RESPONSE\b|üres választ adott|üres válasz|empty response|nem küldött szöveges választ|no text (?:was )?returned/i;
const PERMANENT_PATTERN = /PUTER_AUTH_REQUIRED|invalid[ _-]?api[ _-]?key|invalid[ _-]?key|unauthorized|forbidden|api kulcs.*(?:lejárt|érvénytelen)|érvénytelen api kulcs|insufficient balance|insufficient credits|nincs (?:elég )?kredit|account (?:is )?suspended/i;
const TRANSIENT_PATTERN = /rate[ _-]?limit|too many requests|quota|overloaded|temporarily unavailable|try again later|service unavailable|bad gateway|gateway timeout|network ?error|fetch failed|failed to fetch|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|connection reset|timeout|timed out|időtúllépés|időtúllépés|szerver hiba|5\d\d/i;
const POLLINATIONS_FREE_LIMIT_PATTERN = /free limit|1 reply every|45 seconds|per IP/i;
const TOKEN_LIMIT_PATTERN = /exhausted its output token limit|output token limit|max_tokens|token limit|kifogyott a tokenekb/i;

const toStatus = (value: unknown): number | undefined => {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 100 && value <= 599) return value;
    if (typeof value === 'string' && /^\d{3}$/.test(value.trim())) return Number(value.trim());
    return undefined;
};

/** HTTP státuszkód kinyerése típusos mezőkből, majd szövegből. */
export const getErrorStatus = (error: unknown): number | undefined => {
    if (!error) return undefined;
    const anyErr = error as any;
    const direct = toStatus(anyErr.status)
        ?? toStatus(anyErr.statusCode)
        ?? toStatus(anyErr.httpStatus)
        ?? toStatus(anyErr.response?.status)
        ?? toStatus(anyErr.cause?.status);
    if (direct) return direct;

    const text = (error instanceof Error ? error.message : String(error)).substring(0, 4000);
    // Csak önálló 4xx/5xx számot fogadunk el (a 4-5 jegyű port/évszám nem zavar).
    const match = text.match(/\b(4\d{2}|5\d{2})\b/);
    return match ? Number(match[1]) : undefined;
};

/**
 * A szerver által kért várakozás kinyerése.
 * Sorrend: explicit mező → Retry-After fejléc → hibaüzenet.
 */
export const getRetryAfterMs = (error: unknown): number | undefined => {
    if (!error) return undefined;
    const anyErr = error as any;

    const directMs = Number(anyErr.retryAfterMs);
    if (Number.isFinite(directMs) && directMs >= 0) {
        return Math.min(directMs, 60 * 60 * 1000);
    }

    const headerValue = (() => {
        const headers = anyErr.response?.headers ?? anyErr.headers;
        if (!headers) return undefined;
        if (typeof headers.get === 'function') {
            return headers.get('retry-after') ?? headers.get('Retry-After');
        }
        return (headers as any)['retry-after'] ?? (headers as any)['Retry-After'];
    })();

    const headerSeconds = Number(headerValue);
    if (Number.isFinite(headerSeconds) && headerSeconds >= 0) {
        return Math.min(headerSeconds * 1000, 60 * 60 * 1000);
    }

    const text = (error instanceof Error ? error.message : String(error)).substring(0, 4000);

    // "Retry-After: 45" / "retry after 45 seconds"
    const headerLike = text.match(/retry[- ]?after\s*[:=]?\s*(\d+(?:\.\d+)?)/i);
    if (headerLike) {
        return Math.min(Number(headerLike[1]) * 1000, 60 * 60 * 1000);
    }

    // "wait 45 seconds" / "várakozz 45 mp" / "45 másodperc"
    const secondsLike = text.match(/(?:wait|retry|try again|várj|várakozz|próbáld[^.]{0,12})\D{0,12}(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|s\b|másodperc|mp\b)/i)
        ?? text.match(/(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|másodperc|mp\b)/i);
    if (secondsLike) {
        return Math.min(Number(secondsLike[1]) * 1000, 60 * 60 * 1000);
    }

    return undefined;
};

/** Igaz, ha a hiba megszakítás (nem szabad fallbackolni rá). */
export const isAbortError = (error: unknown): boolean => {
    if (!error) return false;
    const anyErr = error as any;
    if (anyErr.name === 'AbortError') return true;
    if (anyErr.name === 'TimeoutError') return false;
    const text = error instanceof Error ? error.message : String(error);
    return ABORT_PATTERN.test(text);
};

/**
 * Bármilyen hibát `ProviderError`-rá alakít.
 * A típusos mezők elsőbbséget élveznek; a szöveges minta csak tartalék.
 */
export const classifyProviderError = (error: unknown, fallbackProvider = 'unknown'): ProviderError => {
    if (error instanceof ProviderError) {
        // Ha már konkrét besorolása van, nem írjuk felül. A típusos kód
        // (pl. INVALID_JSON_RESPONSE) 'unknown' kind mellett is megmarad.
        if (error.kind !== 'unknown' || error.code !== 'UNKNOWN_ERROR') return error;
    }

    const anyErr = error as any;
    const provider = anyErr?.provider || fallbackProvider || 'unknown';
    const message = error instanceof Error ? error.message : String(error ?? '');
    const text = message.substring(0, 4000);
    const status = getErrorStatus(error);
    const retryAfterMs = getRetryAfterMs(error);

    const base = {
        provider,
        status,
        retryAfterMs,
        cause: error
    };

    // 1. Megszakítás — soha nem fallback.
    if (anyErr?.name === 'AbortError' || (anyErr?.name !== 'TimeoutError' && ABORT_PATTERN.test(text))) {
        return new ProviderError(message || 'ABORTED', { ...base, kind: 'aborted', code: 'ABORTED' });
    }

    // 2. Tartalom-megtagadás — külön kategória (stratégia / modellváltás).
    if (isRefusalResponse(text)) {
        return new ProviderError(message, { ...base, kind: 'refusal', code: 'AI_REFUSAL' });
    }

    // 3. Üres válasz — hiba, nem siker.
    if (EMPTY_PATTERN.test(text)) {
        return new ProviderError(message, { ...base, kind: 'empty', code: 'EMPTY_RESPONSE' });
    }

    // 4. HTTP státusz alapú döntés.
    if (status !== undefined) {
        if (status === 401 || status === 403) {
            return new ProviderError(message, { ...base, kind: 'permanent', code: 'AUTH_FAILED' });
        }
        if (status === 404) {
            return new ProviderError(message, { ...base, kind: 'permanent', code: 'MODEL_NOT_FOUND' });
        }
        if (status === 402) {
            // A Pollinations ingyenes szintje 402-essel jelzi a rate limitet,
            // ami NEM fizetési hiba — ilyenkor újrapróbálható.
            if (POLLINATIONS_FREE_LIMIT_PATTERN.test(text)) {
                return new ProviderError(message, { ...base, kind: 'transient', code: 'RATE_LIMIT', retryAfterMs: retryAfterMs ?? 46_000 });
            }
            return new ProviderError(message, { ...base, kind: 'permanent', code: 'PAYMENT_REQUIRED' });
        }
        if (status === 408 || status === 425 || status === 429) {
            return new ProviderError(message, { ...base, kind: 'transient', code: status === 429 ? 'RATE_LIMIT' : 'TIMEOUT' });
        }
        if (status === 400) {
            // A "kifogyott a tokenekből" 400-as hiba (reasoning modellek) átmeneti.
            if (TOKEN_LIMIT_PATTERN.test(text)) {
                return new ProviderError(message, { ...base, kind: 'transient', code: 'TOKEN_LIMIT' });
            }
            return new ProviderError(message, { ...base, kind: 'permanent', code: 'BAD_REQUEST' });
        }
        if (status >= 500) {
            return new ProviderError(message, { ...base, kind: 'transient', code: 'SERVER_ERROR' });
        }
        // Egyéb 4xx: végleges (rossz kérés / konfiguráció).
        if (status >= 400 && status < 500) {
            return new ProviderError(message, { ...base, kind: 'permanent', code: 'CLIENT_ERROR' });
        }
    }

    // 5. Szöveges minta (nincs használható státusz).
    if (PERMANENT_PATTERN.test(text)) {
        // A szövegből ismerjük fel az auth hibát, hogy a napló és az
        // áramkör-megszakító ugyanúgy lássa, mint a típusos 401/403-at.
        const inferredStatus = /unauthorized|invalid[ _-]?api[ _-]?key|invalid[ _-]?key/i.test(text)
            ? 401
            : (/forbidden/i.test(text) ? 403 : status);
        return new ProviderError(message, { ...base, status: inferredStatus, kind: 'permanent', code: 'AUTH_FAILED' });
    }
    if (TRANSIENT_PATTERN.test(text)) {
        // A szöveges "rate limit" / "too many requests" 429-nek számít.
        const inferredStatus = /rate[ _-]?limit|too many requests/i.test(text) ? 429 : status;
        return new ProviderError(message, { ...base, status: inferredStatus, kind: 'transient', code: 'TRANSIENT_ERROR' });
    }

    // 6. Ismeretlen — a hívó dönt (alapból óvatosan újrapróbálható).
    return new ProviderError(message || 'Ismeretlen szolgáltatói hiba.', {
        ...base,
        kind: 'unknown',
        code: 'UNKNOWN_ERROR'
    });
};

export const isTransientProviderError = (error: unknown): boolean =>
    classifyProviderError(error).kind === 'transient';

export const isPermanentProviderError = (error: unknown): boolean =>
    classifyProviderError(error).kind === 'permanent';

export const isRefusalProviderError = (error: unknown): boolean =>
    classifyProviderError(error).kind === 'refusal';

/** Emberi nyelvű, egyértelmű hibaüzenet a naplóhoz / felhasználónak. */
export const formatProviderError = (error: unknown): string => {
    const err = classifyProviderError(error);
    const parts = [err.message || 'Ismeretlen hiba'];
    const meta: string[] = [];
    if (err.provider && err.provider !== 'unknown') meta.push(`provider: ${err.provider}`);
    if (err.status !== undefined) meta.push(`HTTP ${err.status}`);
    if (err.code) meta.push(err.code);
    if (err.retryAfterMs !== undefined) meta.push(`Retry-After: ${Math.ceil(err.retryAfterMs / 1000)} mp`);
    return meta.length > 0 ? `${parts[0]} [${meta.join(', ')}]` : parts[0];
};
