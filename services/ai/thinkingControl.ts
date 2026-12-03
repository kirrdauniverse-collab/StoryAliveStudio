export type ThinkingAdapter =
    | 'qwen-no-think'
    | 'openrouter-reasoning-off'
    | 'openai-reasoning-none'
    | 'gemini-thinking-budget-zero';

export interface ThinkingControlSupport {
    supported: boolean;
    adapter?: ThinkingAdapter;
    explanation: string;
}

const normalizeModelId = (modelId: string): string =>
    String(modelId || '')
        .trim()
        .replace(/^models\//i, '')
        .replace(/^(local|qwen|google|openai|openrouter):/i, '')
        .toLowerCase();

/** Return only documented model/API combinations; unknowns fail closed. */
export function getThinkingControlSupport(
    providerId: string,
    modelId: string,
    isThinking = false
): ThinkingControlSupport {
    const provider = String(providerId || '').toLowerCase();
    const id = normalizeModelId(modelId);

    // Hybrid Qwen models accept /no_think per request. Thinking-only QwQ
    // and explicitly thinking-only variants cannot be disabled this way.
    const isHybridQwen = /^qwen[34](?:[.-]|$)/i.test(id)
        && !/(?:qwq|thinking[-_]?only|[-_.]thinking(?:[-_.]|$))/i.test(id);
    if ((provider === 'local' || provider === 'qwen') && isHybridQwen) {
        return {
            supported: true,
            adapter: 'qwen-no-think',
            explanation: 'A modell /no_think utasítással indítható gondolkodás nélkül.'
        };
    }

    // Gemini 2.5 Flash officially supports thinkingBudget: 0.
    if (provider === 'google' && /^gemini-2\.5-flash(?:-|$)/i.test(id)) {
        return {
            supported: true,
            adapter: 'gemini-thinking-budget-zero',
            explanation: 'A Gemini 2.5 Flash API thinkingBudget: 0 beállítással kapcsolja ki a gondolkodási keretet.'
        };
    }

    // OpenAI direct API: none is explicitly documented for these GPT-5
    // families. Newer GPT-6 families are deliberately excluded.
    if (provider === 'openai' && isThinking && /^gpt-5\.(?:2|4|5)(?:-|$)/i.test(id)) {
        return {
            supported: true,
            adapter: 'openai-reasoning-none',
            explanation: 'Az OpenAI API ennél a modellcsaládnál támogatja a reasoning_effort: none értéket.'
        };
    }

    // OpenRouter exposes a provider-neutral reasoning.enabled switch for
    // models marked as reasoning-capable in StoryAlive's model registry.
    if (provider === 'openrouter' && isThinking) {
        return {
            supported: true,
            adapter: 'openrouter-reasoning-off',
            explanation: 'Az OpenRouter reasoning.enabled: false beállítását használja.'
        };
    }

    if (!isThinking && !isHybridQwen) {
        return {
            supported: false,
            explanation: 'A modell nem szerepel gondolkodó/hibrid modellként.'
        };
    }

    return {
        supported: false,
        explanation: 'Ehhez a modellhez vagy szolgáltatóhoz nincs igazolt, biztonságos kikapcsoló paraméter. A kérés változatlanul fut.'
    };
}

export function appendNoThinkDirective<T extends { role: string; content: string }>(
    messages: T[]
): T[] {
    if (!Array.isArray(messages)) return messages;
    let lastUserIndex = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i]?.role === 'user') {
            lastUserIndex = i;
            break;
        }
    }
    if (lastUserIndex < 0) return messages;
    const last = messages[lastUserIndex];
    if (/\/no_think\s*$/i.test(last.content || '')) return messages;
    const next = messages.slice();
    next[lastUserIndex] = {
        ...last,
        content: (last.content || '').trimEnd() + '\n/no_think'
    };
    return next;
}

export function getThinkingRequestOverrides(adapter: ThinkingAdapter): {
    body?: Record<string, unknown>;
    googleConfig?: Record<string, unknown>;
    appendNoThink?: boolean;
} {
    switch (adapter) {
        case 'qwen-no-think':
            return { appendNoThink: true };
        case 'openrouter-reasoning-off':
            return { body: { reasoning: { enabled: false } } };
        case 'openai-reasoning-none':
            return { body: { reasoning_effort: 'none' } };
        case 'gemini-thinking-budget-zero':
            return { googleConfig: { thinkingConfig: { thinkingBudget: 0 } } };
        default:
            return {};
    }
}
