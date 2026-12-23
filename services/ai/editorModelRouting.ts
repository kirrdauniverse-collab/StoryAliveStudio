import type { ProviderSettings } from '../../types.ts';

export type EditorAiTaskMode = 'fix' | 'expand' | 'continue' | 'proofread' | 'format';

export interface EditorModelRouteInput {
    mode: EditorAiTaskMode;
    projectModel?: string | null;
    providerSettings?: Partial<ProviderSettings> | null;
}

/**
 * Resolves the model shown by the editor's task selector.
 * Project-specific task choice wins; otherwise fix uses coderModel and
 * the other editor tasks use textModel. A persisted legacy forcedModel is
 * intentionally not an input, because it can silently override current settings.
 */
export const resolveEditorTaskModel = ({
    mode,
    projectModel,
    providerSettings
}: EditorModelRouteInput): { modelId: string; source: 'project-task' | 'coderModel' | 'textModel' | 'default' } => {
    if (projectModel) return { modelId: projectModel, source: 'project-task' };

    if (mode === 'fix' && providerSettings?.coderModel) {
        return { modelId: providerSettings.coderModel, source: 'coderModel' };
    }

    if (providerSettings?.textModel || providerSettings?.defaultTextModel) {
        return {
            modelId: providerSettings.textModel || providerSettings.defaultTextModel!,
            source: 'textModel'
        };
    }

    return { modelId: 'auto', source: 'default' };
};
