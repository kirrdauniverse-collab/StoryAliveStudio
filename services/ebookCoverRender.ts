// ============================================================
// ebookCoverRender.ts — E-KÖNYV borítók ÉGETT szöveggel (E6/M15)
// ------------------------------------------------------------
// A felhasználó hibajelzése (2026-11-14): „Az epub mentésnél hiányzik
// a szöveg a borítókról illetve a hátsó borítót nem is integrálja
// hiába pipálom be. Szerintem a szöveget rá kellene égetni a
// borítóra mentéskor."
//
// A nyomdai PDF-út (mediaExport.ts → generateCoverCanvas) már a
// szerkesztőben beállított szövegekkel (cím, szerző, blurb — a
// DraggableText pozícióival, betűtípusaival, forgatásával) ÉGETI
// a szöveget a borítóképre — ezért néz ki jól. Ez a modul UGYANEZT
// a rajzolási logikát valósítja meg az e-könyv exportok számára
// (EPUB, Apple Books fixált EPUB3, FB2 fedélkép, önálló HTML),
// így minden mentési út ugyanazt a borítót adja.
//
// SZÁNDÉKOSAN másolat a mediaExport drawCoverText logikájából:
// a nyomdai út „szép és működik" — nem bántjuk; az e-könyv út
// ezen a saját modulon keresztül kapja ugyanazt a viselkedést.
// ============================================================

import { BookConfiguration, TextOnCoverConfig } from '../types';

/** A borító felbontása: 2× képernyő pixel (≈192 DPI) — retina-éles,
 *  de még kis fájlméret. A százalékos pozicionálás a skálától független. */
const EBOOK_COVER_SCALE = 2;
const MM_TO_PX = 3.7795275591; // 96 DPI px/mm — a BookBinderConstants-szal azonos

/** A könyv formátuma → borítóméret mm-ben (a nyomdai coverExport
 *  SIZES táblájával azonos). Custom méretnél a config értékei. */
export const getCoverSizeMm = (config?: BookConfiguration): { w: number; h: number } => {
    const SIZES: Record<string, { w: number; h: number }> = {
        'a4': { w: 210, h: 297 },
        'a5': { w: 148, h: 210 },
        '5x8': { w: 127, h: 203 },
        '6x9': { w: 152, h: 229 },
        'custom': { w: config?.customWidthMm || 148, h: config?.customHeightMm || 210 }
    };
    return SIZES[config?.size || 'a5'] || SIZES['a5'];
};

export interface EbookCoverOptions {
    /** Borítókép (data: URL vagy betölthető URL) — opcionális */
    imageUrl?: string;
    /** Cím szöveg (előlap) */
    titleText?: string;
    /** Szerző szöveg (előlap) */
    authorText?: string;
    /** Hátsó borító szöveg (blurb) — csak isBackCover: true-nál rajzolódik */
    blurbText?: string;
    /** true = hátlap (blurb), false = előlap (cím + szerző) */
    isBackCover?: boolean;
    widthMm: number;
    heightMm: number;
    config?: BookConfiguration;
    /** JPEG minőség (0–1), alap 0.92 — a nyomdai úttal azonos */
    quality?: number;
}

/** Betűtípusok előretöltése a canvas-szöveghez — a borítók a szerkesztő
 *  betűtípusait használják (pl. Merriweather), amiket a canvas csak
 *  betöltés után tud rajzolni. Hibánál csendes folytatás (rendszerbetűs). */
const preloadCoverFonts = async (configs: (TextOnCoverConfig | undefined)[]) => {
    try {
        const families = new Set<string>();
        configs.forEach(c => {
            (c?.fontFamily || '').split(',').forEach(f => {
                const name = f.trim().replace(/["']/g, '');
                if (name) families.add(name);
            });
        });
        if (families.size === 0) return;
        await Promise.all([...families].flatMap(f => [
            document.fonts.load(`40px "${f}"`).catch(() => {}),
            document.fonts.load(`bold 40px "${f}"`).catch(() => {}),
            document.fonts.load(`italic 40px "${f}"`).catch(() => {})
        ]));
        if ((document as any).fonts?.ready) await (document as any).fonts.ready;
    } catch { /* nem végzetes — rendszerbetűtípussal megy tovább */ }
};

/**
 * A borító canvasának elkészítése — a mediaExport generateCoverCanvas
 * logikájával megegyezően: gerincre szín háttér → borítókép „cover"
 * módban (arány megtartva, szélek levágva) → szövegek a DraggableText
 * százalékos pozíciói szerint (padding, forgatás, igazítás).
 * Null, ha semmi sem rajzolódott (nincs kép és nincs szöveg) vagy
 * a canvas nem elérhető.
 */
export const renderEbookCoverCanvas = async (o: EbookCoverOptions): Promise<HTMLCanvasElement | null> => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(o.widthMm * MM_TO_PX * EBOOK_COVER_SCALE);
    canvas.height = Math.round(o.heightMm * MM_TO_PX * EBOOK_COVER_SCALE);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    let drewAnything = false;

    // 1. Háttér — gerinc szín (a nyomdai úttal azonos)
    ctx.fillStyle = o.config?.spineColor || '#334155';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 2. Borítókép — object-fit: cover módban (a képarány marad, a szélek levágnak)
    if (o.imageUrl) {
        try {
            const img = await new Promise<HTMLImageElement>((resolve, reject) => {
                const im = new Image();
                im.crossOrigin = 'Anonymous';
                im.onload = () => resolve(im);
                im.onerror = () => reject(new Error('image load failed'));
                im.src = o.imageUrl!;
            });
            const imgRatio = img.width / img.height;
            const canvasRatio = canvas.width / canvas.height;
            let drawW: number, drawH: number, drawX: number, drawY: number;
            if (imgRatio > canvasRatio) {
                drawH = canvas.height;
                drawW = drawH * imgRatio;
                drawX = (canvas.width - drawW) / 2;
                drawY = 0;
            } else {
                drawW = canvas.width;
                drawH = drawW / imgRatio;
                drawX = 0;
                drawY = (canvas.height - drawH) / 2;
            }
            ctx.drawImage(img, drawX, drawY, drawW, drawH);
            drewAnything = true;
        } catch { /* nincs kép — a háttér marad */ }
    }

    // 3. Szövegek — a nyomdai drawCoverText logikája (DraggableText-hű)
    const textConfigs = o.isBackCover
        ? [{ conf: o.config?.backBlurbConfig, text: o.blurbText || '' }]
        : [
            { conf: o.config?.frontTitleConfig, text: o.titleText || '' },
            { conf: o.config?.frontAuthorConfig, text: o.authorText || '' }
        ];

    await preloadCoverFonts(textConfigs.map(t => t.conf));

    const drawCoverText = (conf: TextOnCoverConfig | undefined, text: string) => {
        if (!conf || !text) return;
        ctx.save();

        // Dobozméretek (DraggableText: left=x%, top=y%, width=width%)
        const absX = canvas.width * (conf.x / 100);
        const absY = canvas.height * (conf.y / 100);
        const boxW = canvas.width * (conf.width / 100);

        // Betűméret: (fontSize/100) * canvasWidth — mint a DraggableText
        const fontSizePx = canvas.width * (conf.fontSize / 100);
        const weight = conf.isBold ? 'bold' : 'normal';
        const style = conf.isItalic ? 'italic' : 'normal';
        ctx.font = `${style} ${weight} ${fontSizePx}px ${conf.fontFamily || 'serif'}`;
        ctx.fillStyle = conf.color || '#ffffff';

        // Padding: DraggableText padding:'4px' a preview-ben; a preview
        // magassága 480px → preview szélesség = pageW * (480/pageH).
        const previewWidth = o.widthMm * (480 / o.heightMm);
        const paddingScale = canvas.width / previewWidth;
        const paddingPx = 4 * paddingScale;

        const textAreaX = paddingPx;
        const textAreaW = Math.max(1, boxW - 2 * paddingPx);

        // Szövegtördelés (szóalapú, mint a CSS) és magasságmérés
        const lineHeight = fontSizePx * 1.2;
        const lines: string[] = [];
        const words = text.split(/\s+/);
        let line = '';
        for (const word of words) {
            const testLine = line + word + ' ';
            if (ctx.measureText(testLine).width > textAreaW && line) {
                lines.push(line.trim());
                line = word + ' ';
            } else {
                line = testLine;
            }
        }
        if (line.trim()) lines.push(line.trim());
        if (lines.length === 0) { ctx.restore(); return; }
        const totalHeight = lines.length * lineHeight;

        // Forgatás a CSS transform-origin: 50% 50% (elem közepe) körül
        const elemCenterX = boxW / 2;
        const elemCenterY = totalHeight / 2;
        ctx.translate(absX, absY);
        ctx.translate(elemCenterX, elemCenterY);
        ctx.rotate((conf.rotation * Math.PI) / 180);
        ctx.translate(-elemCenterX, -elemCenterY);

        // Igazítás (CSS text-align megfelelője)
        const align = conf.textAlign || 'left';
        let drawX = textAreaX;
        if (align === 'center') {
            ctx.textAlign = 'center';
            drawX = textAreaX + textAreaW / 2;
        } else if (align === 'right') {
            ctx.textAlign = 'right';
            drawX = textAreaX + textAreaW;
        } else {
            ctx.textAlign = 'left';
            drawX = textAreaX;
        }
        ctx.textBaseline = 'top';

        lines.forEach((lineText, i) => {
            ctx.fillText(lineText, drawX, paddingPx + i * lineHeight);
        });

        ctx.restore();
        drewAnything = true;
    };

    textConfigs.forEach(({ conf, text }) => drawCoverText(conf, text));

    if (!drewAnything) return null;
    return canvas;
};

/** Égetett szövegű borító → JPEG data-URL (pl. HTML exportba).
 *  Null, ha nincs mit rajzolni vagy a kódolás nem sikerül. */
export const renderEbookCoverDataUrl = async (o: EbookCoverOptions): Promise<string | null> => {
    try {
        const canvas = await renderEbookCoverCanvas(o);
        if (!canvas) return null;
        return canvas.toDataURL('image/jpeg', o.quality ?? 0.92);
    } catch { return null; }
};

/** Égetett szövegű borító → TISZTA base64 (JSZip { base64: true }
 *  számára — data-URL előtag nélkül). Null a fentiek szerint. */
export const renderEbookCoverJpegBase64 = async (o: EbookCoverOptions): Promise<string | null> => {
    const dataUrl = await renderEbookCoverDataUrl(o);
    if (!dataUrl) return null;
    const comma = dataUrl.indexOf(',');
    return comma >= 0 ? dataUrl.substring(comma + 1) : null;
};
