/**
 * Round 2: puter.js csak dinamikus importtal töltődik, és csak Puter használatakor.
 */
import { describe, expect, test, beforeEach } from 'bun:test';
import { isPuterLoaded, resetPuterLoaderForTests, getPuter } from '../services/ai/puterLoader';

describe('puterLoader', () => {
    beforeEach(() => {
        resetPuterLoaderForTests();
    });

    test('initially not loaded', () => {
        expect(isPuterLoaded()).toBe(false);
    });

    test('getPuter loads module dynamically and caches', async () => {
        // A postinstall stub biztosítja, hogy a modul resolve-olható legyen
        // sandboxban is (valódi puter API nélkül).
        // A jsdom-os tesztek window-t állítanak be customElements nélkül;
        // a puter SDK ilyenkor elhasal a customElements.define hívásnál.
        if ((globalThis as any).window && !(globalThis as any).customElements) {
            (globalThis as any).customElements = (globalThis as any).window.customElements;
        }
        const first = await getPuter();
        expect(first).toBeTruthy();
        expect(isPuterLoaded()).toBe(true);
        const second = await getPuter();
        expect(second).toBe(first);
    });

    test('static import of puter is not present in puterLoader source contract', async () => {
        // A loader forrásszövege nem tartalmazhat top-level static importot
        // a @heyputer/puter.js-re (csak dinamikus import()-ot).
        const fs = await import('node:fs');
        const path = await import('node:path');
        const src = fs.readFileSync(
            path.join(import.meta.dir, '../services/ai/puterLoader.ts'),
            'utf8'
        );
        expect(src.includes("import { puter } from '@heyputer/puter.js'")).toBe(false);
        expect(src.includes("import('@heyputer/puter.js')")).toBe(true);
    });
});
