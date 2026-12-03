/**
 * Model-specific prompt suffixes for local OpenAI-compatible LLMs.
 * Thinking stays enabled unless the user explicitly disables it for this model.
 */
export type LocalLLMChatMessage = {
    role: 'system' | 'user' | 'assistant';
    content: string;
};

/**
 * Qwen3/Qwen4 hybrid models support /no_think. This is opt-in and applies
 * only to the final user message. Thinking-only variants are not modified.
 */
export const applyLocalLLMPromptDirectives = (
    model: string,
    messages: LocalLLMChatMessage[],
    disableThinking = false
): LocalLLMChatMessage[] => {
    if (!disableThinking || !/^qwen[34](?:[.-]|$)/i.test(String(model || '').replace(/^local:/i, ''))
        || /(?:qwq|thinking[-_]?only|[-_.]thinking(?:[-_.]|$))/i.test(model || '')) {
        return messages;
    }

    let lastUserIndex = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i]?.role === 'user') {
            lastUserIndex = i;
            break;
        }
    }
    if (lastUserIndex < 0) return messages;

    const lastUserMessage = messages[lastUserIndex];
    if (/\/no_think\s*$/i.test(lastUserMessage.content || '')) return messages;

    const nextMessages = messages.slice();
    nextMessages[lastUserIndex] = {
        ...lastUserMessage,
        content: (lastUserMessage.content || '').trimEnd() + '\n/no_think'
    };
    return nextMessages;
};
