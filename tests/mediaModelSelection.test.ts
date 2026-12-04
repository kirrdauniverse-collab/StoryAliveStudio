import { describe, expect, test } from 'bun:test';
import {
    DEFAULT_VIDEO_MODEL_ID,
    isSupportedGoogleVideoModel,
    isSupportedGoogleVideoProvider,
    resolveVideoModelId
} from '../services/ai/mediaModelSelection';

describe('StoryAlive video model selection', () => {
    test('uses the same default model shown in SettingsModule', () => {
        expect(resolveVideoModelId(undefined)).toBe(DEFAULT_VIDEO_MODEL_ID);
        expect(resolveVideoModelId('')).toBe(DEFAULT_VIDEO_MODEL_ID);
        expect(resolveVideoModelId('   ')).toBe(DEFAULT_VIDEO_MODEL_ID);
    });

    test('uses the saved model selection', () => {
        expect(resolveVideoModelId('veo-3.0-generate-001')).toBe('veo-3.0-generate-001');
    });

    test('normalizes Google model prefixes', () => {
        expect(resolveVideoModelId('models/veo-3.1-fast-generate-preview')).toBe('veo-3.1-fast-generate-preview');
        expect(resolveVideoModelId('google/veo-3.1-fast-generate-preview')).toBe('veo-3.1-fast-generate-preview');
    });

    test('only accepts configured Google video providers in the current adapter', () => {
        expect(isSupportedGoogleVideoProvider(undefined)).toBe(true);
        expect(isSupportedGoogleVideoProvider('GOOGLE_VEO')).toBe(true);
        expect(isSupportedGoogleVideoProvider('HUGGING_FACE')).toBe(false);
    });

    test('only accepts Google Veo IDs in the current Google video adapter', () => {
        expect(isSupportedGoogleVideoModel('veo-3.1-fast-generate-preview')).toBe(true);
        expect(isSupportedGoogleVideoModel('ltx-2.3-uncensored-v1.4')).toBe(false);
        expect(isSupportedGoogleVideoModel('other-video-model')).toBe(false);
    });
});
