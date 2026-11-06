// ════════════════════════════════════════════════════════════════════════════
// colorizeService.ts — Kép alapú színezés közös segédfüggvényei
// ════════════════════════════════════════════════════════════════════════════
// Ez a fájl a TextEditorColorizeModal.tsx és a TextEditor.tsx (applyColorize)
// által közösen használt színmódosító és mintavételező függvényeket tartalmazza.
// Cél: a kód duplikáció elkerülése és a fájlok kisebbé tétele.

export interface ColorModOptions {
    invertColors: boolean;
    contrast: number;
    saturation: number;
    colorIntensity: number;
}

export interface BgModOptions {
    backgroundIntensity: number;
}

/** Karakter szín módosító: invertálás, kontraszt, szaturáció, intenzitás. */
export const applyCharColorMods = (
    rIn: number, gIn: number, bIn: number,
    opts: ColorModOptions
): [number, number, number] => {
    let r = rIn, g = gIn, b = bIn;
    if (opts.invertColors) { r = 255 - r; g = 255 - g; b = 255 - b; }
    if (opts.contrast !== 100) {
        const factor = (259 * (opts.contrast + 255)) / (255 * (259 - opts.contrast));
        r = factor * (r - 128) + 128;
        g = factor * (g - 128) + 128;
        b = factor * (b - 128) + 128;
    }
    if (opts.saturation !== 100) {
        const gray = 0.2989 * r + 0.5870 * g + 0.1140 * b;
        r = gray + (r - gray) * (opts.saturation / 100);
        g = gray + (g - gray) * (opts.saturation / 100);
        b = gray + (b - gray) * (opts.saturation / 100);
    }
    r = r * (opts.colorIntensity / 100);
    g = g * (opts.colorIntensity / 100);
    b = b * (opts.colorIntensity / 100);
    r = Math.max(0, Math.min(255, Math.round(r)));
    g = Math.max(0, Math.min(255, Math.round(g)));
    b = Math.max(0, Math.min(255, Math.round(b)));
    return [r, g, b];
};

/** Háttérszín módosító: csak intenzitás. */
export const applyBgColorMods = (
    rIn: number, gIn: number, bIn: number,
    opts: BgModOptions
): [number, number, number] => {
    let r = rIn * (opts.backgroundIntensity / 100);
    let g = gIn * (opts.backgroundIntensity / 100);
    let b = bIn * (opts.backgroundIntensity / 100);
    r = Math.max(0, Math.min(255, Math.round(r)));
    g = Math.max(0, Math.min(255, Math.round(g)));
    b = Math.max(0, Math.min(255, Math.round(b)));
    return [r, g, b];
};

/**
 * Mintavételi függvény: adott (xPercent, yPercent) pozíció színe a képből.
 * Ha isBackground = true és colorizeBackground = false, null-t ad vissza.
 */
export const sampleAt = (
    xPercent: number, yPercent: number, isBackground: boolean,
    data: Uint8ClampedArray, imgW: number, imgH: number,
    colorizeBackground: boolean,
    charOpts: ColorModOptions, bgOpts: BgModOptions
): string | null => {
    if (isBackground && !colorizeBackground) return null;
    const x = Math.min(imgW - 1, Math.max(0, Math.floor(xPercent * imgW)));
    const y = Math.min(imgH - 1, Math.max(0, Math.floor(yPercent * imgH)));
    let r: number, g: number, b: number;
    if (isBackground) {
        let rs = 0, gs = 0, bs = 0, count = 0;
        const radius = 2;
        for (let dy = -radius; dy <= radius; dy++) {
            for (let dx = -radius; dx <= radius; dx++) {
                const px = Math.min(imgW - 1, Math.max(0, x + dx));
                const py = Math.min(imgH - 1, Math.max(0, y + dy));
                const idx = (py * imgW + px) * 4;
                rs += data[idx]; gs += data[idx + 1]; bs += data[idx + 2];
                count++;
            }
        }
        r = rs / count;
        g = gs / count;
        b = bs / count;
        const [mr, mg, mb] = applyBgColorMods(r, g, b, bgOpts);
        return `rgb(${mr},${mg},${mb})`;
    } else {
        const idx = (y * imgW + x) * 4;
        r = data[idx];
        g = data[idx + 1];
        b = data[idx + 2];
        const [mr, mg, mb] = applyCharColorMods(r, g, b, charOpts);
        return `rgb(${mr},${mg},${mb})`;
    }
};

/**
 * Mintavételi eljárás: pozíció alapján, a samplingMethod-nak megfelelően.
 *   - 'grid': a pozíciót fix rácsra kvantálja
 *   - 'point': a pozíciót fix pontszerűen használja
 *   - 'flow': a yPercent-et egy hullámmintával módosítja
 */
export const sampleColorByPosition = (
    xPercent: number, yPercent: number, isBackground: boolean,
    data: Uint8ClampedArray, imgW: number, imgH: number,
    colorizeBackground: boolean, backgroundOnly: boolean,
    samplingMethod: 'grid' | 'point' | 'flow',
    charCount: number,
    charOpts: ColorModOptions, bgOpts: BgModOptions
): string | null => {
    if (isBackground && !colorizeBackground) return null;
    let xP = xPercent;
    let yP = yPercent;
    if (samplingMethod === 'grid') {
        const gridCols = Math.max(1, Math.ceil(Math.sqrt(charCount * (imgW / imgH))));
        const gridRows = Math.max(1, Math.ceil(charCount / gridCols));
        const cellW = 1 / gridCols;
        const cellH = 1 / gridRows;
        const col = Math.min(gridCols - 1, Math.floor(xP / cellW));
        const row = Math.min(gridRows - 1, Math.floor(yP / cellH));
        xP = (col + 0.5) * cellW;
        yP = (row + 0.5) * cellH;
    } else if (samplingMethod === 'flow') {
        yP = yP + 0.4 * Math.sin(xP * Math.PI * 4);
        yP = Math.max(0, Math.min(1, yP));
    }
    return sampleAt(xP, yP, isBackground, data, imgW, imgH, colorizeBackground, charOpts, bgOpts);
};
