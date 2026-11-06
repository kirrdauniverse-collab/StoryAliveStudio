// ════════════════════════════════════════════════════════════════════════════
// customFontService.ts — Egyedi betűtípusok kezelése
// ════════════════════════════════════════════════════════════════════════════
// Ez a fájl a TextEditor.tsx-ből kiemelt betűtípuskezelési logikát tartalmazza:
//   - loadCustomFonts: a localforage-ből betölti a korábban feltöltött betűtípusokat
//   - addCustomFont: egy új betűtípus fájlt tölt be és perzisztens tárolóba tesz
// A cél: a TextEditor.tsx kisebb és átláthatóbb legyen.

import { logger } from './loggerService';

/**
 * Betölti a korábban feltöltött egyedi betűtípusokat a localforage-ből.
 * Minden betűtípust regisztrál a dokumentumban a FontFace API segítségével.
 *
 * @returns A betöltött betűtípusok neveinek tömbje
 */
export const loadCustomFonts = async (): Promise<string[]> => {
    try {
        const localforage = (await import('localforage')).default;
        const keys = await localforage.keys();
        const fontKeys = keys.filter(k => k.startsWith('custom_font_'));
        const fonts: string[] = [];
        for (const k of fontKeys) {
            const item = await localforage.getItem<any>(k);
            if (item && item.name && item.data) {
                try {
                    const fontFace = new FontFace(item.name, item.data);
                    await fontFace.load();
                    (document.fonts as any).add(fontFace);
                    fonts.push(item.name);
                } catch (e) {
                    logger.warn(`[FONT] Nem sikerült betölteni: ${item.name}`, "CustomFontService");
                }
            }
        }
        if (fonts.length > 0) {
            logger.info(`[FONT] ${fonts.length} egyedi betűtípus betöltve: ${fonts.join(', ')}`, "CustomFontService");
        }
        return fonts;
    } catch (e) {
        logger.warn(`[FONT] Nem sikerült az egyedi betűtípusok betöltése: ${e}`, "CustomFontService");
        return [];
    }
};

/**
 * Egy új betűtípus fájlt tölt be és perzisztens tárolóba tesz.
 * A fájl lehet .ttf, .otf, .woff vagy .woff2 formátumú.
 *
 * @param file A betűtípus fájl
 * @returns A betöltött betűtípus neve (a fájlnévből származtatva)
 */
export const addCustomFont = async (file: File): Promise<string> => {
    try {
        const fontName = file.name.replace(/\.(ttf|otf|woff|woff2)$/i, '');
        const buffer = await file.arrayBuffer();
        const fontFace = new FontFace(fontName, buffer);
        await fontFace.load();
        (document.fonts as any).add(fontFace);
        // Perzisztens tárolás (localforage) — újratöltéskor is elérhető
        const localforage = (await import('localforage')).default;
        await localforage.setItem(`custom_font_${fontName}`, {
            name: fontName,
            data: buffer,
            uploadedAt: Date.now()
        });
        logger.info(`[FONT] Egyedi betűtípus hozzáadva: ${fontName} (${file.size} bájt)`, "CustomFontService");
        return fontName;
    } catch (e: any) {
        logger.error(`[FONT] Nem sikerült a betűtípus betöltése: ${e?.message || e}`, "CustomFontService");
        throw e;
    }
};
