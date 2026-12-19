/** Runtime safeguards for local OpenAI-compatible chat models. */
export type LocalChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

const LOCAL_NO_THINK_INSTRUCTION =
  'IMPORTANT: Answer directly. Do NOT think aloud, do NOT produce a reasoning trace, and do NOT output <think> blocks. Return only the requested final result.';

/** Detect model families that commonly emit a long private reasoning stream. */
export function needsThinkingSuppression(modelId: string): boolean {
  const id = String(modelId || '');
  return /(^|[/:_-])(o1|o3|o4|r1|qwq|reason(?:er|ing)?|think(?:ing)?)([/:_-]|$)/i.test(id)
    || /deepseek[-_ ]?r1|nemotron.*reason|gpt-oss/i.test(id)
    || /qwen3(?:\.\d+)?/i.test(id)
    || /thinking|reasoning/i.test(id);
}

/** Add a direct-answer instruction without mutating the caller's messages. */
export function prepareLocalMessages(messages: LocalChatMessage[], modelId: string): LocalChatMessage[] {
  if (!needsThinkingSuppression(modelId)) return messages;
  const output = messages.map(message => ({ ...message }));
  const system = output.find(message => message.role === 'system');
  if (system) {
    if (!system.content.includes('/no_think')) {
      system.content = `${system.content}\n/no_think\n${LOCAL_NO_THINK_INSTRUCTION}`;
    }
  } else {
    output.unshift({ role: 'system', content: `/no_think\n${LOCAL_NO_THINK_INSTRUCTION}` });
  }
  return output;
}

/** Additional Qwen3-compatible switch; unsupported servers may safely ignore it. */
export function localThinkingRequestFields(modelId: string): Record<string, unknown> {
  return needsThinkingSuppression(modelId)
    ? { chat_template_kwargs: { enable_thinking: false } }
    : {};
}

/** Keep local generation bounded on slower machines. */
export function resolveLocalMaxTokens(
  requested: number | undefined,
  fallback = 4_096,
  cap = 8_192
): number {
  const candidate = Number.isFinite(requested) && Number(requested) > 0
    ? Math.floor(Number(requested))
    : fallback;
  return Math.max(64, Math.min(candidate, cap));
}
