import { describe, expect, test } from 'bun:test';
import { resolveEditorTaskModel } from '../services/ai/editorModelRouting';

describe('editor task model routing', () => {
    test('fix uses the configured coder model instead of a stale persisted popup choice', () => {
        const route = resolveEditorTaskModel({
            mode: 'fix',
            providerSettings: {
                coderModel: 'codestral-latest',
                textModel: 'gemini-robotics-er-2-preview'
            } as any
        });

        expect(route).toEqual({ modelId: 'codestral-latest', source: 'coderModel' });
    });

    test('an explicit project task model remains the highest-priority choice', () => {
        const route = resolveEditorTaskModel({
            mode: 'fix',
            projectModel: 'mistral-small-latest',
            providerSettings: { coderModel: 'codestral-latest' } as any
        });

        expect(route).toEqual({ modelId: 'mistral-small-latest', source: 'project-task' });
    });

    test('non-fix editor tasks use the configured text model', () => {
        const route = resolveEditorTaskModel({
            mode: 'format',
            providerSettings: {
                coderModel: 'codestral-latest',
                textModel: 'gemini-robotics-er-2-preview'
            } as any
        });

        expect(route).toEqual({ modelId: 'gemini-robotics-er-2-preview', source: 'textModel' });
    });

    test('uses the text default when a task-specific model is absent', () => {
        const route = resolveEditorTaskModel({
            mode: 'fix',
            providerSettings: { defaultTextModel: 'gemini-3.8-flash' } as any
        });

        expect(route).toEqual({ modelId: 'gemini-3.8-flash', source: 'textModel' });
    });
});
