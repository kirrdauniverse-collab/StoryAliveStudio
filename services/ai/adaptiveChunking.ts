/**
 * Capability-aware foreground chunk sizing.
 * Unknown local context windows must never inherit the generous cloud defaults.
 */
export interface AdaptiveChunkInput {
  modelId: string;
  providerId: string;
  contextWindowTokens?: number;
  configuredChunkSize?: number;
  mode?: string;
}
export interface AdaptiveChunkPlan {
  chunkSize: number;
  concurrency: number;
  maxOutputTokens: number;
  basis: string;
}
export function findOversizedChunk(chunks: string[], chunkSize: number): string | null {
  // A pathological unsplittable block must never bypass the chunk budget,
  // including when the user selected manual chunk sizing or a remote model.
  const safetyLimit = Math.max(Math.floor(chunkSize * 4), 8000);
  return chunks.find(chunk => chunk.length > safetyLimit) || null;
}

export const findOversizedLocalChunk = findOversizedChunk;
export function resolveAdaptiveChunkPlan(input: AdaptiveChunkInput): AdaptiveChunkPlan {
  const id = String(input.modelId || '').toLowerCase();
  const provider = String(input.providerId || '').toLowerCase();
  const isLocal = provider === 'local' || id.startsWith('local:');
  const context = Number(input.contextWindowTokens || 0);
  const configured = Number(input.configuredChunkSize || 0);
  let chunkSize: number;
  let maxOutputTokens = 4096;
  let basis: string;

  if (isLocal) {
    // Parameter-count heuristics are a safety ceiling, not a claim about
    // actual context capacity. Runtime metadata can reduce this further.
    const sizeMatch = id.match(/(?:^|[-_:])(\d+(?:\.\d+)?)\s*b(?:$|[-_:])/i)
      || id.match(/(\d+(?:\.\d+)?)b(?:[-_]|$)/i);
    const billions = sizeMatch ? Number(sizeMatch[1]) : 0;
    const modelCeiling = billions > 0 && billions <= 4 ? 2000
      : billions > 0 && billions <= 8 ? 1600
      : billions > 0 && billions <= 14 ? 2400
      : billions >= 30 ? 4000 : 1200;
    maxOutputTokens = billions > 0 && billions <= 4 ? 1024
      : billions > 0 && billions <= 8 ? 1536
      : billions > 0 && billions <= 14 ? 2048
      : billions >= 30 ? 3072 : 1024;
    const contextCeiling = context > 0 ? Math.max(500, Math.floor(context * 3 * 0.28)) : modelCeiling;
    chunkSize = Math.min(configured > 0 ? configured : modelCeiling, modelCeiling, contextCeiling);
    basis = context > 0 ? `local conservative profile + ${context} token context metadata` : 'local conservative profile (context unknown)';
  } else if (context > 0) {
    // Keep room for system prompt, outline, history and generated output.
    chunkSize = Math.min(30000, Math.max(1000, Math.floor(context * 3 * 0.38)));
    basis = `provider context metadata: ${context} tokens`;
  } else {
    chunkSize = Math.min(6000, configured > 0 ? configured : 4000);
    basis = 'unknown remote context; safe default';
  }

  if (input.mode === 'format') chunkSize = Math.max(500, Math.floor(chunkSize / 2));
  return { chunkSize: Math.max(500, Math.floor(chunkSize)), concurrency: isLocal ? 1 : 0, maxOutputTokens, basis };
}
