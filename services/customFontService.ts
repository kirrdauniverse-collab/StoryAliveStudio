// ════════════════════════════════════════════════════════════════════════════
// customFontService.ts — Egyedi betűtípusok kezelése
// ════════════════════════════════════════════════════════════════════════════
// Ez a fájl a TextEditor.tsx-ből kiemelt betűtípuskezelési logikát tartalmazza:
//   - loadCustomFonts: a localforage-ből betölti a korábban feltöltött betűtípusokat
//   - addCustomFont: egy új betűtípus fájlt tölt be és perzisztens tárolóba tesz
// A cél: a TextEditor.tsx kisebb és átláthatóbb legyen.

import { logger } from './loggerService';

/**
 * (Task B6) A FontFace API-val regisztrált betűtípusok CSAK az élő dokumentumban
 * élnek — egy DOM-klón (pl. a html2canvas iframe-je) nem örökli őket, így ott
 * a mérés visszatartó betűtípusra futott volna (eltérő sormagasságok →
 * elcsúszott/levágott szöveg). Ezért minden egyedi betűtípus mellé BEÁLLÍTUNK
 * egy <style>@font-face … src:url(data:…)</style> szabályt is a document.head-be:
 *   — az élő szerkesztőben semmi nem változik (ugyanaz a betűtípus, kétszer
 *     regisztrálva ártalmatlan),
 *   — de bármilyen DOM-klón alapú rögzítés (fotó mód, nyomdai PDF) a VALÓDI
 *     betűtípus-metrikákkal tördel.
 */
function ensureFontFaceCss(name: string, buffer: ArrayBuffer): void {
    try {
        // már regisztrálva van?
        const existing = document.head.querySelectorAll('style[data-sa-custom-font]');
        for (let i = 0; i < existing.length; i++) {
            if (existing[i].getAttribute('data-sa-custom-font') === name) return;
        }
        const u8 = new Uint8Array(buffer);
        if (u8.length < 4) return;
        // Formátum felismerése mágia bájtokból (ttf/otf/woff/woff2)
        const tag = String.fromCharCode(u8[0], u8[1], u8[2], u8[3]);
        let fmt = 'truetype';
        let mime = 'font/ttf';
        if (tag === 'wOF2') { fmt = 'woff2'; mime = 'font/woff2'; }
        else if (tag === 'wOFF') { fmt = 'woff'; mime = 'font/woff'; }
        else if (tag === 'OTTO') { fmt = 'opentype'; mime = 'font/otf'; }
        // base64 (daraboltan — a nagy fájloknál a String.fromCharCode.apply
        // argumentum-limitje miatt)
        const CHUNK = 0x8000;
        let bin = '';
        for (let i = 0; i < u8.length; i += CHUNK) {
            bin += String.fromCharCode.apply(null, Array.from(u8.subarray(i, Math.min(i + CHUNK, u8.length))) as unknown as number[]);
        }
        const style = document.createElement('style');
        style.setAttribute('data-sa-custom-font', name);
        style.textContent = `@font-face{font-family:"${name}";src:url(data:${mime};base64,${btoa(bin)}) format("${fmt}");}`;
        document.head.appendChild(style);
    } catch (e) {
        logger.warn(`[FONT] @font-face CSS tükör beszúrása sikertelen: ${name}`, 'CustomFontService');
    }
}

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
                    ensureFontFaceCss(item.name, item.data);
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
        ensureFontFaceCss(fontName, buffer);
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
