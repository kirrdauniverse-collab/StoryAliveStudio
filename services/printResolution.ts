/**
 * services/printResolution.ts
 *
 * 3. kör (2026-12-12): a nyomdai PDF tényleges felbontásának számítása.
 *
 * MIÉRT KÜLÖN: a korábbi kód a "300 DPI" opcióhoz 2× rögzítést használt.
 * A tördelő px-rácsa viszont 96 DPI-s CSS-pixel (1 mm = 3,7795 px), ezért
 * a 2× valójában 192 DPI volt — a nyomda 300 DPI-t vár. A helyes összefüggés:
 *
 *     scale = kért DPI / 96
 *
 * (A5 @300 DPI → 559 px × 3,125 = 1748 px széles oldalkép, ami 148 mm-en
 * pontosan 300 DPI.) A függvény tiszta, hogy tesztelhető legyen, és egy
 * memória-plafont is tart (nagy oldal + 600 DPI ne fogyassza el a böngészőt).
 */

/** A tördelő px-rácsának felbontása (CSS px → 96 DPI). */
export const LAYOUT_DPI = 96;

/** Egy oldal canvas-ának maximális pixelszáma (~40 MP) — biztonsági plafon. */
export const MAX_PAGE_PIXELS = 40_000_000;

/**
 * A html2canvas rögzítési skálája a kért DPI-hez.
 * @param dpi kért nyomdai felbontás (150 / 300 / 600)
 * @param pageWidthPx az oldal szélessége a tördelő px-rácsában
 * @param pageHeightPx az oldal magassága a tördelő px-rácsában
 */
export function printCaptureScale(dpi: number, pageWidthPx: number, pageHeightPx: number): number {
    const safeDpi = Number.isFinite(dpi) && dpi > 0 ? dpi : 300;
    const targetScale = safeDpi / LAYOUT_DPI;
    const area = Math.max(1, Math.abs(pageWidthPx) * Math.abs(pageHeightPx));
    const maxScaleByArea = Math.sqrt(MAX_PAGE_PIXELS / area);
    // Soha ne menjünk 1× alá, és ne lépjük túl a memória-plafont.
    return Math.max(1, Math.min(targetScale, Math.max(1, maxScaleByArea)));
}

/** A tényleges (elért) DPI egy adott rögzítési skálához. */
export function effectiveDpi(scale: number): number {
    return Math.round(LAYOUT_DPI * (Number.isFinite(scale) && scale > 0 ? scale : 1));
}

/** A rögzített oldalkép pixelmérete. */
export function capturedPixelSize(
    pageWidthPx: number,
    pageHeightPx: number,
    scale: number
): { width: number; height: number } {
    return {
        width: Math.round(pageWidthPx * scale),
        height: Math.round(pageHeightPx * scale)
    };
}

export interface PrintBleeds {
    /** A belív (szerkesztő) kifutója mm-ben. */
    interiorMm: number;
    /** A borító kifutója mm-ben. */
    coverMm: number;
}

/**
 * A belív- és borító-kifutó feloldása a könyvbeállításból.
 *
 * A felhasználó kérése: a kettő KÜLÖN állítható. Ha a borító kifutója nincs
 * megadva (régi projekt), a belív értékére esik vissza — így a korábbi
 * viselkedés változatlan. Nem nyomdai úton mindkettő 0.
 */
export function resolveBleeds(
    config: { bleedMm?: number; coverBleedMm?: number },
    isPrint: boolean
): PrintBleeds {
    if (!isPrint) return { interiorMm: 0, coverMm: 0 };
    const sane = (value: number | undefined, fallback: number): number =>
        typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : fallback;
    const interiorMm = sane(config.bleedMm, 0);
    const coverMm = sane(config.coverBleedMm, interiorMm);
    return { interiorMm, coverMm };
}
