export const DEFAULT_VIDEO_MODEL_ID = 'veo-3.1-fast-generate-preview';

export const resolveVideoModelId = (selectedModel?: string | null): string => {
    const normalized = (selectedModel ?? '')
        .trim()
        .replace(/^models\//i, '')
        .replace(/^google\//i, '');

    return normalized || DEFAULT_VIDEO_MODEL_ID;
};

export const isSupportedGoogleVideoProvider = (provider?: string | null): boolean => {
    const normalized = (provider ?? '').trim().toUpperCase();
    return !normalized || ['GOOGLE', 'GOOGLE_VEO', 'GEMINI', 'GEMINI_VEO'].includes(normalized);
};

export const isSupportedGoogleVideoModel = (modelId: string): boolean =>
    /^veo-/i.test(modelId.trim());
