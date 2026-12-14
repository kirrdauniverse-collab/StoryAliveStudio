/**
 * services/ai/puterLoader.ts
 *
 * Round 2: a @heyputer/puter.js csak akkor töltődjön be, ha ténylegesen
 * Puter providert használunk. A statikus `import { puter } from ...`
 * a csomagot (és a stubot) minden induláskor behúzta — felesleges hálózat /
 * inicializálás, és a postinstall stub is csak emiatt kellett mindig.
 *
 * Használat:
 *   const puter = await getPuter();
 *   await puter.ai.chat(...);
 */

let puterModulePromise: Promise<any> | null = null;
let cachedPuter: any | null = null;

/** A Puter SDK-t dinamikusan tölti (egyszer), és cache-eli. */
export async function getPuter(): Promise<any> {
    if (cachedPuter) return cachedPuter;
    if (!puterModulePromise) {
        puterModulePromise = import('@heyputer/puter.js')
            .then((mod: any) => {
                const instance = mod?.puter ?? mod?.default?.puter ?? mod?.default;
                if (!instance) {
                    throw new Error('Puter.js modul betöltve, de a puter export hiányzik.');
                }
                cachedPuter = instance;
                return instance;
            })
            .catch((err: any) => {
                // Hibás betöltés után újra próbálható legyen a következő hívásnál.
                puterModulePromise = null;
                throw err;
            });
    }
    return puterModulePromise;
}

/** Teszt / diagnosztika: volt-e már sikeres betöltés. */
export function isPuterLoaded(): boolean {
    return cachedPuter != null;
}

/** Teszt: cache ürítése. */
export function resetPuterLoaderForTests(): void {
    puterModulePromise = null;
    cachedPuter = null;
}
