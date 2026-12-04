export const DEFAULT_VIDEO_MODEL_ID = 'veo-3.1-fast-generate-preview';

export const resolveVideoModelId = (selectedModel?: string | null): string => {
    const normalized = (selectedModel ?? '')
        .trim()
        .replace(/^models\//i, '')
        .replace(/^google\//i, '');

    return normalized || DEFAULT_VIDEO_MODEL_ID;
};

export const isSupportedGoogleVideoModel = (modelId: string): boolean =>
    /^veo-/i.test(modelId.trim());
