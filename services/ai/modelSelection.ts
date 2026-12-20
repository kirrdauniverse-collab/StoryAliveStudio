/** A strategy changes only after an explicit content refusal, never after transport or output errors. */
export function isAiRefusalError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (/\bAI_REFUSAL\b/i.test(message)) return true;
  const normalized = message.trim().replace(/^(?:Error:\s*)+/i, '');
  return /^(?:I\s+(?:cannot|can't|am unable to)|I'm unable to|I must decline|As an AI language model|Nem áll módomban)\b/i.test(normalized);
}

export function advancePromptStrategyCount(currentCount: number, error: unknown): number {
  return isAiRefusalError(error) ? currentCount + 1 : currentCount;
}

export type RefusalStrategyAction = 'switch_model' | 'retry_strategy';

export function getRefusalStrategyAction(strategy: string, refusalCount: number): RefusalStrategyAction {
  if (strategy === 'switch_model') return 'switch_model';
  if (strategy === 'retry_strategies') return 'retry_strategy';
  return refusalCount <= 3 ? 'retry_strategy' : 'switch_model';
}

export interface InitialModelCandidatesOptions {
  requestedModelId: string;
  selectedModelId?: string | null;
  bestModelId?: string;
  hasAnyApiKey: boolean;
  fallbackEnabled: boolean;
  staticFallbackModels?: string[];
}

/**
 * Resolve the initial attempt order without allowing a disabled fallback
 * system to silently introduce another model.
 */
export function buildInitialModelCandidates(options: InitialModelCandidatesOptions): string[] {
  const {
    requestedModelId,
    selectedModelId,
    bestModelId,
    hasAnyApiKey,
    fallbackEnabled,
    staticFallbackModels = ['openai'],
  } = options;
  const isExplicitModel = requestedModelId !== 'auto' && requestedModelId !== 'auto-efficient';
  const selectedIsValid = !!selectedModelId
    && selectedModelId !== 'auto'
    && selectedModelId !== 'auto-efficient';

  if (!fallbackEnabled) {
    const primaryModel = isExplicitModel
      ? requestedModelId
      : selectedIsValid
        ? selectedModelId
        : bestModelId;
    return primaryModel ? [primaryModel] : [];
  }

  const candidates: string[] = [];
  const add = (modelId?: string | null) => {
    if (modelId && !candidates.includes(modelId)) candidates.push(modelId);
  };

  if (isExplicitModel) add(requestedModelId);
  if (!hasAnyApiKey) staticFallbackModels.forEach(add);
  if (selectedIsValid) add(selectedModelId);
  if (!isExplicitModel) add(bestModelId);

  return candidates;
}
