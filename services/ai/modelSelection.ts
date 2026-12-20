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
