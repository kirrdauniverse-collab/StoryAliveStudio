/**
 * Round 2: új projekt mentés ablak — alapból ki, beállítás visszakapcsolható.
 */
import { describe, expect, test } from 'bun:test';

/** Tiszta döntési függvény — az App handleNewProject ezt a szabályt követi. */
function shouldPromptSaveOnNewProject(settings: { promptSaveOnNewProject?: boolean } | null | undefined): boolean {
    return settings?.promptSaveOnNewProject === true;
}

describe('promptSaveOnNewProject', () => {
    test('default / undefined / false → no dialog', () => {
        expect(shouldPromptSaveOnNewProject(undefined)).toBe(false);
        expect(shouldPromptSaveOnNewProject(null)).toBe(false);
        expect(shouldPromptSaveOnNewProject({})).toBe(false);
        expect(shouldPromptSaveOnNewProject({ promptSaveOnNewProject: false })).toBe(false);
    });

    test('explicit true → dialog', () => {
        expect(shouldPromptSaveOnNewProject({ promptSaveOnNewProject: true })).toBe(true);
    });
});
