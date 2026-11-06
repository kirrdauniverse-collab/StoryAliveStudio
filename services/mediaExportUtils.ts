// ============================================================
// mediaExportUtils.ts — közös segédfüggvények a média exporthoz
// ============================================================

import { logger } from './loggerService';

/**
 * Szövegdaraboló segédfüggvény — szóhatároknál tördel pixeles szélesség alapján.
 * Mind a borító export, mind a PDF belív export használja.
 */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number) {
    const words = text.split(' ');
    let line = '';

    for (let n = 0; n < words.length; n++) {
        const testLine = line + words[n] + ' ';
        const metrics = ctx.measureText(testLine);
        const testWidth = metrics.width;
        if (testWidth > maxWidth && n > 0) {
            ctx.fillText(line, x, y);
            line = words[n] + ' ';
            y += lineHeight;
        } else {
            line = testLine;
        }
    }
    ctx.fillText(line, x, y);
}

/**
 * RGB (#rrggbb) -> CMYK array (0-255 scale for jsPDF setFillColor [c,m,y,k])
 */
export const rgbToCmyk = (hex: string): [number, number, number, number] => {
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;

    const k = 1 - Math.max(r, g, b);
    if (k === 1) return [0, 0, 0, 255];
    const c = (1 - r - k) / (1 - k || 1);
    const m = (1 - g - k) / (1 - k || 1);
    const y = (1 - b - k) / (1 - k || 1);
    return [Math.round(c * 255), Math.round(m * 255), Math.round(y * 255), Math.round(k * 255)];
};

/**
 * HTTP(S) tartalom letöltése ArrayBuffer-ként.
 */
export const fetchBlob = async (url: string): Promise<ArrayBuffer> => {
    const response = await fetch(url);
    return await response.arrayBuffer();
};

/**
 * WAV fájl hossza (másodpercben) a buffer méretéből.
 */
export const getWavDuration = (buffer: ArrayBuffer): number => {
    // SAMPLE_RATE a geminiService-ből van, de itt nem importáljuk —
    // a hívónak kell biztosítania. Ez a függvény csak akkor használatos,
    // ha aSAMPLE_RATE 22050 (a régi alapértelmezett).
    const dataLength = buffer.byteLength - 44;
    const bytesPerSecond = 22050 * 2;
    return dataLength / bytesPerSecond;
};
