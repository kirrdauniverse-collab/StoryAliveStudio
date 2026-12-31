/**
 * services/ai/responseFinish.ts
 *
 * A 4. javítási kör 2. részének központi segédmodulja:
 *  - a `finish_reason` mező ÉRTELMEZÉSE (nem csak eldobása),
 *  - a reasoning/gondolkodási mező SOHA nem lesz végső válasz,
 *  - a token-kimerülés (finish_reason: length / max_tokens) egyértelmű,
 *    típusos hibát ad,
 *  - egységes szerkesztői token-keret (minimum) és felső korlát (cap),
 *  - a "thinking" (gondolkodó) modellek felismerése.
 *
 * Miért külön modul: így a viselkedés (reasoning-only, csonkolás, token-keret)
 * gyorsan és hálózat nélkül tesztelhető.
 */

import { ProviderError, createEmptyResponseError } from './providerError';

// ────────────────────────────────────────────────────────────────────────
// finish_reason
// ────────────────────────────────────────────────────────────────────────

export type NormalizedFinishReason =
    | 'stop'
    | 'length'
    | 'content_filter'
    | 'tool_calls'
    | 'unknown';

/** A `finish_reason` normalizálása a szolgáltatóktól eltérő írásmódokból. */
export const normalizeFinishReason = (reason?: string | null): NormalizedFinishReason => {
    const raw = String(reason ?? '').trim().toLowerCase();
    if (!raw) return 'unknown';
    if (raw === 'stop' || raw === 'end_turn' || raw === 'stop_sequence' || raw === 'eos') return 'stop';
    if (raw === 'length' || raw === 'max_tokens' || raw === 'max_output_tokens' || raw === 'token_limit') return 'length';
    if (raw === 'content_filter' || raw === 'safety' || raw === 'blocked') return 'content_filter';
    if (raw === 'tool_calls' || raw === 'function_call' || raw === 'tool_use') return 'tool_calls';
    // Google néha nagybetűs enumot ad: MAX_TOKENS, SAFETY, STOP.
    if (raw.includes('max') && raw.includes('token')) return 'length';
    if (raw.includes('safety') || raw.includes('filter')) return 'content_filter';
    if (raw.includes('tool')) return 'tool_calls';
    return 'unknown';
};

/** A válasz csonkolt-e (kifogyott a tokenekből). */
export const isTruncatedFinishReason = (reason?: string | null): boolean =>
    normalizeFinishReason(reason) === 'length';

/** Emberi nyelvű (magyar) leírás a naplóhoz / hibaüzenethez. */
export const describeFinishReason = (reason?: string | null): string => {
    switch (normalizeFinishReason(reason)) {
        case 'stop': return 'befejeződött (stop)';
        case 'length': return 'kifogyott a tokenekből (length)';
        case 'content_filter': return 'tartalomszűrő megállította (content_filter)';
        case 'tool_calls': return 'eszközhívás (tool_calls)';
        default: return reason ? `ismeretlen ok (${reason})` : 'ismeretlen ok';
    }
};

// ────────────────────────────────────────────────────────────────────────
// Válasz-részek kiolvasása (content / reasoning)
// ────────────────────────────────────────────────────────────────────────

export interface AssistantParts {
    /** A tényleges, felhasználónak szánt válasz. */
    content: string;
    /** A gondolkodási (reasoning) csatorna — SOHA nem végső válasz. */
    reasoning: string;
    /** Nyers finish_reason. */
    finishReason?: string;
    /** Normalizált finish_reason. */
    normalizedFinishReason: NormalizedFinishReason;
}

const toText = (value: unknown): string => {
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) {
        return value.map(part => {
            if (typeof part === 'string') return part;
            if (part && typeof part === 'object' && typeof (part as any).text === 'string') {
                return (part as any).text;
            }
            return '';
        }).join('');
    }
    if (value && typeof value === 'object' && typeof (value as any).text === 'string') {
        return (value as any).text;
    }
    return '';
};

/**
 * Egy OpenAI-kompatibilis `choices[0]` (vagy Google candidates[0]) objektumból
 * kiolvassa a content és a reasoning mezőket. A reasoning mezőt KÜLÖN tartja:
 * a hívó dönti el, hogy hibát dob-e, de a reasoning SOHA nem kerül a
 * felhasználónak szánt szövegbe.
 */
export const readAssistantParts = (choice: any): AssistantParts => {
    const content = toText(
        choice?.message?.content
        ?? choice?.delta?.content
        ?? choice?.text
        ?? ''
    ).trim();
    const reasoning = toText(
        choice?.message?.reasoning
        ?? choice?.message?.reasoning_content
        ?? choice?.delta?.reasoning
        ?? choice?.delta?.reasoning_content
        ?? ''
    ).trim();
    const finishReason = choice?.finish_reason ?? choice?.finishReason;
    return {
        content,
        reasoning,
        finishReason,
        normalizedFinishReason: normalizeFinishReason(finishReason)
    };
};

// ────────────────────────────────────────────────────────────────────────
// Típusos hibák
// ────────────────────────────────────────────────────────────────────────

/**
 * A modell kifogyott a tokenekből. Átmeneti hiba: érdemes nagyobb
 * token-kerettel újrapróbálni (a fallback ezt meg is teszi).
 */
export const createTruncatedResponseError = (
    provider: string,
    modelId?: string,
    finishReason?: string
): ProviderError => new ProviderError(
    `A modell kifogyott a tokenekből (${describeFinishReason(finishReason)}). ` +
    `A válasz csonkolt, ezért nem tekinthető végleges eredménynek. ` +
    `Megoldás: nagyobb max_tokens / kisebb csomag, vagy nem-gondolkodó modell.` +
    (modelId ? ` [${provider}/${modelId}]` : ` [${provider}]`),
    {
        provider,
        status: undefined,
        kind: 'transient',
        code: 'TOKEN_LIMIT'
    }
);

/**
 * A modell csak a gondolkodási (reasoning) csatornán adott szöveget, a
 * tényleges `content` üres. Ez NEM végleges válasz — külön hibaként jelezzük,
 * hogy a fallback újrapróbálhasson / modellt válthasson.
 */
export const createReasoningOnlyError = (
    provider: string,
    modelId?: string,
    finishReason?: string
): ProviderError => new ProviderError(
    `A modell csak gondolkodási (reasoning) szöveget adott, végleges választ nem` +
    `${finishReason ? ` (${describeFinishReason(finishReason)})` : ''}. ` +
    `A gondolkodási szöveget a rendszer szándékosan nem használja fel végső válaszként.` +
    (modelId ? ` [${provider}/${modelId}]` : ` [${provider}]`),
    {
        provider,
        status: undefined,
        kind: 'transient',
        code: 'REASONING_ONLY'
    }
);

/**
 * A végleges válasz kötelező kinyerése. Sorrend:
 *  1. van content → azt adja vissza;
 *  2. nincs content, de csonkolt → TOKEN_LIMIT hiba;
 *  3. nincs content, de van reasoning → REASONING_ONLY hiba;
 *  4. minden üres → EMPTY_RESPONSE hiba.
 */
export const requireFinalContent = (
    parts: AssistantParts,
    provider: string,
    modelId?: string
): string => {
    if (parts.content) return parts.content;
    if (isTruncatedFinishReason(parts.finishReason)) {
        throw createTruncatedResponseError(provider, modelId, parts.finishReason);
    }
    if (parts.reasoning) {
        throw createReasoningOnlyError(provider, modelId, parts.finishReason);
    }
    throw createEmptyResponseError(provider, modelId);
};

// ────────────────────────────────────────────────────────────────────────
// Token-keret (szerkesztői minimum vs. felső korlát)
// ────────────────────────────────────────────────────────────────────────

/** Normál szerkesztési feladatok minimális kimeneti token-kerete. */
export const EDITING_TOKEN_MINIMUM = 16_000;
/** Gondolkodó (thinking/reasoning) modellek minimális kimeneti token-kerete. */
export const THINKING_TOKEN_MINIMUM = 16_384;
/** Abszolút felső korlát, hogy egy elírt beállítás ne küldjön őrült értéket. */
export const MAX_OUTPUT_TOKEN_CAP = 65_536;

/** Gondolkodó modell-e az azonosító alapján (óvatos, célzott minta). */
export const isThinkingModelId = (modelId: string): boolean =>
    /(^|[/:_-])(o1|o3|o4|r1|qwq|reason(?:er|ing)?|think(?:ing)?)([/:_-]|$)/i.test(String(modelId || ''))
    || /deepseek[-_ ]?r1|nemotron.*reason|gpt-oss/i.test(String(modelId || ''));

/**
 * A szerkesztési token-keret kiszámítása.
 *
 * @param configured A modell beállításaiban megadott maxTokens (lehet 0/undefined).
 * @param isThinking Gondolkodó modell-e (nagyobb minimum).
 * @param cap Opcionális, modell-specifikus felső korlát (pl. ismert max output).
 */
export const resolveEditingTokenBudget = (
    configured: number | undefined,
    isThinking: boolean,
    cap: number = MAX_OUTPUT_TOKEN_CAP
): number => {
    const minimum = isThinking ? THINKING_TOKEN_MINIMUM : EDITING_TOKEN_MINIMUM;
    const requested = configured && configured > 0 ? configured : 4_096;
    const upper = cap > 0 ? cap : MAX_OUTPUT_TOKEN_CAP;
    return Math.min(Math.max(requested, minimum), upper);
};

/**
 * Csonkolás utáni nagyobb token-keret (MAX_TOKENS folytatáshoz).
 * Legalább 4096-tal, legfeljebb a cap-ig növel.
 */
export const growTokenBudget = (
    current: number,
    cap: number = MAX_OUTPUT_TOKEN_CAP
): number => {
    const upper = cap > 0 ? cap : MAX_OUTPUT_TOKEN_CAP;
    return Math.min(Math.max(current * 2, current + 4_096), upper);
};

// ────────────────────────────────────────────────────────────────────────
// Helyi modellek promptolása (2026-12-15, élő próba: Gemma/Qwen lógott)
// ────────────────────────────────────────────────────────────────────────
// Gyökérok: a helyi gondolkodó modellek (…-thinking_gguf, Qwen3/Qwen3.5
// hibrid thinking) alapból hosszú belső gondolkodást generálnak, a
// content csak utána jön — lassú gépen ez percekig „semmi" a felületen
// (875 token generálás egyszerű kérésre). Ráadásul egyéni szolgáltatóként
// felvett helyi végpontnál (Bionic localhost) több útvonalon max_tokens
// sem ment ki, így a generálás gyakorlatilag korlátlan volt.
// Javítás: helyi végponton (1) gondolkodás-kikapcsoló utasítás +
// chat_template_kwargs, (2) ésszerű token-plafon feladatonként.

/** Helyi (saját gépen futó) végpont-e az URL alapján. */
export const isLocalEndpointUrl = (url?: string | null): boolean => {
    const u = String(url || '').toLowerCase();
    return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?(\/|$)/.test(u);
};

/**
 * Kell-e gondolkodás-kikapcsolás ehhez a modellhez helyi futtatásnál.
 * Bővebb, mint isThinkingModelId: a Qwen3/Qwen3.5 család hibrid
 * gondolkodó (alapból thinking módban indul), a nevében nincs „thinking".
 */
export const needsThinkingSuppression = (modelId: string): boolean => {
    const id = String(modelId || '');
    return isThinkingModelId(id)
        || /(^|[/:_-])qwen3(\.\d+)?([/:_-]|$)/i.test(id)
        // Gemma 4 E2B/E4B supports an explicit thinking toggle. Treat it as
        // controllable-thinking even though its model ID has no "thinking" token.
        || /(^|[/:_-])gemma[-_]?4([/:_.-]|$)/i.test(id)
        || /thinking|reasoning/i.test(id);
};

/** Rendszerutasítás helyi gondolkodó modelleknek: közvetlen válasz. */
export const LOCAL_NO_THINK_INSTRUCTION =
    'IMPORTANT: Answer directly. Do NOT think aloud, do NOT produce internal reasoning, chain-of-thought, analysis or <think> blocks. Start with the final answer immediately and stop when the task is done. /no_think';

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

/**
 * Hozzáfűzi a gondolkodás-kikapcsoló utasítást a rendszerüzenethez
 * (vagy létrehozza), ha a modell igényli. Egyébként változatlan lista.
 */
export const withLocalNoThink = (messages: ChatMessage[], modelId: string): ChatMessage[] => {
    if (!needsThinkingSuppression(modelId)) return messages;
    const out = messages.map(m => ({ ...m }));
    const sys = out.find(m => m.role === 'system');
    if (sys) {
        if (!sys.content.includes('/no_think')) sys.content = `${sys.content}\n${LOCAL_NO_THINK_INSTRUCTION}`;
    } else {
        out.unshift({ role: 'system', content: LOCAL_NO_THINK_INSTRUCTION });
    }
    return out;
};

/**
 * Kiegészítő kérésmezők helyi gondolkodó modellhez. A
 * chat_template_kwargs.enable_thinking=false a Qwen3-sablon valódi
 * kapcsolója (LM Studio/Bionic); ahol a sablon nem ismeri, figyelmen
 * kívül marad. Nem gondolkodó modellnél üres objektum.
 */
export const localThinkingRequestFields = (modelId: string): Record<string, unknown> => {
    if (!needsThinkingSuppression(modelId)) return {};
    const isGemma4 = /(^|[/:_-])gemma[-_]?4([/:_.-]|$)/i.test(String(modelId || ''));
    if (isGemma4) {
        // Gemma 4 exposes a dedicated enable_thinking template variable. Send
        // both the OpenAI-compatible reasoning switch and the template kwarg:
        // local servers differ in which one they honor.
        return {
            reasoning_effort: 'none',
            enable_thinking: false,
            chat_template_kwargs: { enable_thinking: false },
        };
    }
    return { chat_template_kwargs: { enable_thinking: false } };
};

/** Helyi generálás abszolút token-plafonja (lassú gép, véges idő). */
export const LOCAL_MAX_TOKENS_CAP = 8_192;

/**
 * Helyi modell token-kerete: a kért érték, de legfeljebb a plafon;
 * hiányzó/érvénytelen kérésnél az alapértelmezés (szintén plafon alatt).
 */
export const resolveLocalMaxTokens = (
    requested: number | undefined,
    fallback: number = 4_096,
    cap: number = LOCAL_MAX_TOKENS_CAP
): number => {
    const value = requested && requested > 0 ? requested : fallback;
    return Math.max(64, Math.min(value, cap));
};
