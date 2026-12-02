/**
 * Model-specific prompt suffixes for local OpenAI-compatible LLMs.
 * Kept pure and isolated so behavior can be tested without initializing the UI.
 */
export type LocalLLMChatMessage = {
    role: 'system' | 'user' | 'assistant';
    content: string;
};

/**
 * Qwen3 can spend a short completion budget on hidden reasoning before it
 * emits the requested answer. LM Studio/Bionic recognises /no_think at the
 * end of the final user message. Apply only to Qwen3, without mutating input.
 */
export const applyLocalLLMPromptDirectives = (
    model: string,
    messages: LocalLLMChatMessage[]
): LocalLLMChatMessage[] => {
    if (!/qwen3/i.test(model || '')) return messages;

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
        content: `${(lastUserMessage.content || '').trimEnd()}\n/no_think`
    };
    return nextMessages;
};
