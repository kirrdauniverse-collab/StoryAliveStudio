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

// ─── M18 (2026-11-14): EAN-13 VONALKÓD a borítókra ──────────────────
// A felhasználó kérése: „az se lenne baj ha az isbn kódot is ráégetné,
// amennyiben van generálva". A vonalkód eddig CSAK a szerkesztőben
// (IsbnBarcode SVG-komponens) létezett — a mentett fájlba se a nyomdai
// PDF, se az e-könyv nem rajzolta ki. Itt a canvas-megfelelője ugyanazzal
// az EAN-13 kódolási táblázattal, amit az IsbnBarcode használ.

/** EAN-13 L-kódolás (bal oldal, páros paritás) — az IsbnBarcode-szal azonos. */
const EAN13_L_CODES: number[][] = [
    [3,2,1,1], [2,2,2,1], [2,1,2,2], [1,4,1,1], [1,1,3,2],
    [1,2,3,1], [4,1,1,1], [1,3,1,2], [3,1,2,1], [1,2,1,3]
];

/** EAN-13 G-kódolás (bal oldal, páratlan paritás) — tükör. */
const EAN13_G_CODES: number[][] = [
    [1,1,2,3], [1,2,2,2], [2,2,1,2], [1,1,4,1], [2,3,1,1],
    [1,3,2,1], [4,1,1,1], [1,1,1,4], [3,1,1,2], [1,1,2,3]
];

/** EAN-13 paritási minta az 1. számjegy szerint (0=L, 1=G). */
const EAN13_PARITY: number[][] = [
    [0,0,0,0,0,0], [0,1,0,1,1,1], [0,1,1,0,1,1], [0,1,1,1,0,1], [0,1,1,1,1,0],
    [0,1,0,1,1,1], [0,1,1,0,1,1], [0,1,1,1,0,1], [0,1,1,1,1,0], [0,1,0,1,1,1]
];

/** ISBN → 13 számjegyes tömb; null, ha nem 13 számjegy. */
const isbnDigits = (isbn: string): number[] | null => {
    const d = (isbn || '').replace(/[^0-9]/g, '').split('').map(Number);
    return d.length === 13 ? d : null;
};

/**
 * EAN-13 vonalkód rajzolása canvasra — az IsbnBarcode komponens
 * SVG-logikájának canvas-megfelelője. A szerkesztői preview 480px
 * magas; a pozíciók px-ben abban a rendszerben (a rajzoló skálázza).
 * Visszaadja a vonalkód szélességét a rajzolási skálán, vagy null-t,
 * ha az ISBN érvénytelen.
 */
export const drawIsbnBarcodeOnCanvas = (
    ctx: CanvasRenderingContext2D,
    o: {
        isbn: string;
        /** x pozíció a 480px-es preview rendszerben (px) */
        x: number;
        /** y pozíció a 480px-es preview rendszerben (px) */
        y: number;
        /** 1 = méret a preview-ben (a rajzoló skáláz) */
        scale: number;
        /** a rajzolási skála: canvasWidth / previewWidth */
        canvasScale: number;
    }
): number | null => {
    const digits = isbnDigits(o.isbn);
    if (!digits) return null;

    // A vonalkód modul-szélessége az IsbnBarcode-szal azonos (2px), de
    // a canvas-szélesség skálázva — a preview 480px magas rendszeréhez
    // igazítjuk, majd a canvasScale átszámítja.
    const barWidth = 2 * o.canvasScale;
    const barHeight = 100 * o.canvasScale; // SVG viewBox 100 magas

    const bars: { x: number; w: number }[] = [];
    let x = 0;

    // Bal őrszema: 1-1-1
    bars.push({ x, w: barWidth }); x += barWidth * 2;
    bars.push({ x, w: barWidth }); x += barWidth;

    // Első 6 számjegy L/G kódolással
    const parity = EAN13_PARITY[digits[0]] || EAN13_PARITY[0];
    for (let i = 1; i <= 6; i++) {
        const digit = digits[i];
        const code = parity[i - 1] === 1 ? EAN13_G_CODES[digit] : EAN13_L_CODES[digit];
        for (let j = 0; j < 4; j++) {
            if (j % 2 === 0) bars.push({ x, w: code[j] * barWidth });
            x += code[j] * barWidth;
        }
    }

    // Középső őrszema: 1-1-1-1-1
    x += barWidth;
    bars.push({ x, w: barWidth }); x += barWidth * 2;
    bars.push({ x, w: barWidth }); x += barWidth;

    // Utolsó 6 számjegy R kódolással (L tükör — páratlan indexeken fekete)
    for (let i = 7; i <= 12; i++) {
        const digit = digits[i];
        const code = EAN13_L_CODES[digit];
        for (let j = 0; j < 4; j++) {
            if (j % 2 === 1) bars.push({ x, w: code[j] * barWidth });
            x += code[j] * barWidth;
        }
    }

    // Jobb őrszema: 1-1-1
    bars.push({ x, w: barWidth }); x += barWidth * 2;
    bars.push({ x, w: barWidth }); x += barWidth;

    // Rajzolás — fehér doboz (mint a komponens backgroundColor: 'white')
    // + fekete vonalkák + ISBN szöveg alul.
    // M18-javítás: az x/barWidth/padX ÉRTEKEK már canvas-px-ben élnek
    // (barWidth = 2*canvasScale stb.) — az s CSUPÁN a felhasználói zoom,
    // NEM szorozható újra canvasScale-lel (korábban dupla skálázás → a
    // doboz 2188px lett az 1119px-es canvason és a vonalak lelógtak).
    const px = o.x * o.canvasScale;
    const py = o.y * o.canvasScale;
    const s = o.scale;
    const padX = 6 * o.canvasScale;
    const padY = 4 * o.canvasScale;
    const boxW = x + 2 * padX;
    const boxH = barHeight * 0.7 + 2 * padY + 12 * o.canvasScale;

    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px, py, boxW * s, boxH * s);
    ctx.fillStyle = '#000000';
    bars.forEach(b => {
        ctx.fillRect(px + padX * s + b.x * s, py + padY * s, b.w * s, barHeight * 0.7 * s);
    });

    // ISBN szöveg a vonalkód alatt (monospace, mint a komponensben)
    const text = `ISBN ${digits.slice(0,3).join('')}-${digits[3]}-${digits.slice(4,9).join('')}-${digits.slice(9,12).join('')}-${digits[12]}`;
    const fontSize = 10 * o.canvasScale * s;
    ctx.font = `${fontSize}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(text, px + (boxW * s) / 2, py + (padY + barHeight * 0.7 + 2 * o.canvasScale) * s);
    ctx.restore();

    return x;
};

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
    /** M18: ISBN vonalkód — 13 számjegy; undefined/null = nincs rajzolás */
    isbn?: string;
    /** M18: a vonalkód helye ('back' | 'front' | 'both' | 'none') a
     *  BookBinderCover showBarcodeOn beállításából. */
    barcodeOn?: 'back' | 'front' | 'both' | 'none';
    /** M18: vonalkód pozíció a 480px-es preview-rendszerben (px). */
    barcodePosition?: { x: number; y: number };
    /** M18: vonalkód méretezése (1 = preview-méret). */
    barcodeScale?: number;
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

    // 4. M18: ISBN-vonalkód — a BookBinderCover-ben beállított helyen
    // ('back'/'front'/'both'), a szerkesztői pozícióval és méretezéssel.
    // Az IsbnBarcode preview-ja 480px magas és a pozíciók px-ben élnek
    // abban a rendszerben — a canvasScale viszi át a canvas-méretre.
    const wantsBarcode = o.isBackCover
        ? (o.barcodeOn === 'back' || o.barcodeOn === 'both')
        : (o.barcodeOn === 'front' || o.barcodeOn === 'both');
    // M18-javítás: a barcodePosition a BookBinderCover-ben CSAK húzáskor
    // íródik a configba — a kezdőpozíció ({x:20, y:280}) sosem perzisztálódott,
    // így a '&& o.barcodePosition' feltétel miatt a vonalkód NEM rajzolódott
    // az exportba. Most default-pozícióval rajzolunk, ha nincs mentve.
    const DEFAULT_BARCODE_POS = { x: 20, y: 280 };
    if (wantsBarcode && o.isbn) {
        const previewWidth = o.widthMm * (480 / o.heightMm);
        const canvasScale = canvas.width / previewWidth;
        const pos = o.barcodePosition || DEFAULT_BARCODE_POS;
        const drew = drawIsbnBarcodeOnCanvas(ctx, {
            isbn: o.isbn,
            x: pos.x,
            y: pos.y,
            scale: o.barcodeScale ?? 1,
            canvasScale
        });
        if (drew !== null) drewAnything = true;
    }

    // 5. M20-3b (2026-11-14): KÉPELEMek (JPG/PNG/GIF/BMP) ráégetése az
    // e-könyv-borítóra is — a szerkesztőben felrakott, húzható képek
    // (logó, dísz, fotó) az exportban is ugyanott jelennek meg. A %-os
    // koordináták a preview-rendszerrel azonosak; z-rend szerint.
    const coverImgs = (o.config?.coverImages || []).filter(im =>
        o.isBackCover ? im.side === 'back' : im.side === 'front'
    );
    if (coverImgs.length > 0) {
        const previewW = o.widthMm * (480 / o.heightMm);
        const cScale = canvas.width / previewW;
        const ordered = [...coverImgs].sort((a, b) => (a.z || 0) - (b.z || 0));
        for (const el of ordered) {
            await new Promise<void>((resolve) => {
                const img = new Image();
                img.crossOrigin = 'Anonymous';
                img.onload = () => {
                    const wPx = canvas.width * (el.width / 100);
                    const hPx = img.naturalWidth > 0 ? wPx * (img.naturalHeight / img.naturalWidth) : wPx;
                    const xPx = canvas.width * (el.x / 100);
                    const yPx = canvas.height * (el.y / 100);
                    ctx.save();
                    ctx.translate(xPx + wPx / 2, yPx + hPx / 2);
                    ctx.rotate((el.rotation * Math.PI) / 180);
                    if (el.opacity != null && el.opacity < 1) ctx.globalAlpha = el.opacity;
                    if (el.borderRadius > 0) {
                        const r = el.borderRadius * cScale;
                        const w2 = wPx / 2, h2 = hPx / 2;
                        ctx.beginPath();
                        ctx.moveTo(-w2 + r, -h2);
                        ctx.arcTo(w2, -h2, w2, h2, r);
                        ctx.arcTo(w2, h2, -w2, h2, r);
                        ctx.arcTo(-w2, h2, -w2, -h2, r);
                        ctx.arcTo(-w2, -h2, w2, -h2, r);
                        ctx.closePath();
                        ctx.clip();
                    }
                    ctx.drawImage(img, -wPx / 2, -hPx / 2, wPx, hPx);
                    ctx.restore();
                    drewAnything = true;
                    resolve();
                };
                img.onerror = () => resolve();
                img.src = el.src;
            });
        }
    }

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
