// ============================================================
// coverExport.ts — Borító exportáló függvények (BMP, PNG, JPG)
// ------------------------------------------------------------
// Ez a fájl a mediaExport.ts-ből lett kigyűjtve a kód bontása során.
// A borító export logika (előlap, hátlap, gerinc, kiterített) itt van.
// M14: PNG formátum is (veszteségmentes — a nyomdák gyakran kérik).
// ============================================================

import { Project, BookConfiguration, TextOnCoverConfig, CoverImageElement } from '../types';
import { stripHtml } from './geminiService';
import { logger } from './loggerService';
import { saveFile } from './fileService';
import { wrapText } from './mediaExportUtils';

export const generatePrintCoverBMP = async (project: Project, dpi = 300) => {
    return generateCoverExport(project, dpi, 'bmp', 'unfolded');
};

/**
 * JAVÍTÁS (HIBA 4): Bővített borító exportáló függvény.
 * Támogatott formátumok (M14): 'bmp', 'jpg', 'png'
 * Támogatott módok:
 *   - 'front'   : csak előlap (borítókép + cím + szerző)
 *   - 'back'    : csak hátlap (borítókép + blurb)
 *   - 'spine'   : csak gerinc (gerinc szín + gerinc szöveg)
 *   - 'unfolded': kiterített (hátlap + gerinc + előlap, egy canvas-on)
 *
 * A kifutó (bleedMm) alkalmazva van minden exportra — a szerkesztőben
 * megadott érték szerint.
 */
export const generateCoverExport = async (
    project: Project,
    dpi = 300,
    format: 'bmp' | 'jpg' | 'png' = 'bmp',
    mode: 'front' | 'back' | 'spine' | 'unfolded' = 'unfolded'
): Promise<void> => {
    logger.info(`Borító export (${format.toUpperCase()} ${mode}, ${dpi} DPI)...`, "MediaExport");
    const config = project.bookSettings;
    if (!config) throw new Error("Nincsenek könyvbeállítások!");

    const mmToPx = (mm: number) => Math.round((mm / 25.4) * dpi);

    const SIZES: Record<string, { w: number, h: number }> = {
        'a4': { w: 210, h: 297 },
        'a5': { w: 148, h: 210 },
        '5x8': { w: 127, h: 203 },
        '6x9': { w: 152, h: 229 },
        'custom': { w: config.customWidthMm || 148, h: config.customHeightMm || 210 }
    };
    const sizeDef = SIZES[config.size] || SIZES['a5'];
    const pageW = sizeDef.w;
    const pageH = sizeDef.h;

    const textLength = stripHtml(project.content).length;
    const approxPages = Math.ceil(textLength / 1200);
    const spineWidthMm = Math.max(5, (approxPages / 2) * ((config.paperThicknessGsm || 90) / 800));

    // JAVÍTÁS (HIBA 4): A kifutó (bleedMm) a szerkesztőben megadott érték.
    // 3. kör (2026-12-12): a borítónak KÜLÖN kifutója van (coverBleedMm);
    // ha az nincs megadva, a belív kifutója érvényes. A 0 is valós érték.
    const bleed = typeof config.coverBleedMm === 'number'
        ? Math.max(0, config.coverBleedMm)
        : typeof config.bleedMm === 'number'
            ? Math.max(0, config.bleedMm)
            : 3;

    // Méretek számítása a mód alapján
    let totalWidthMm: number;
    let totalHeightMm: number;
    let backX = 0, spineX = 0, frontX = 0;
    let backY = 0, frontY = 0, spineY = 0;

    if (mode === 'unfolded') {
        totalWidthMm = bleed + pageW + spineWidthMm + pageW + bleed;
        totalHeightMm = bleed + pageH + bleed;
        backX = bleed;
        backY = bleed;
        spineX = bleed + pageW;
        spineY = bleed;
        frontX = bleed + pageW + spineWidthMm;
        frontY = bleed;
    } else if (mode === 'front' || mode === 'back') {
        // Egy oldal: bleed körben
        totalWidthMm = bleed + pageW + bleed;
        totalHeightMm = bleed + pageH + bleed;
        if (mode === 'front') { frontX = bleed; frontY = bleed; }
        else { backX = bleed; backY = bleed; }
    } else if (mode === 'spine') {
        // Csak gerinc: bleed a széleken
        totalWidthMm = bleed + spineWidthMm + bleed;
        totalHeightMm = bleed + pageH + bleed;
        spineX = bleed;
        spineY = bleed;
    } else {
        throw new Error("Ismeretlen borító mód: " + mode);
    }

    const canvas = document.createElement('canvas');
    canvas.width = mmToPx(totalWidthMm);
    canvas.height = mmToPx(totalHeightMm);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const drawCoverImage = async (url: string | undefined, xMm: number, yMm: number, wMm: number, hMm: number) => {
        if (!url) return;
        return new Promise<void>((resolve) => {
            const img = new Image();
            img.crossOrigin = "Anonymous";
            img.onload = () => {
                ctx.drawImage(img, mmToPx(xMm), mmToPx(yMm), mmToPx(wMm), mmToPx(hMm));
                resolve();
            };
            img.onerror = () => resolve();
            img.src = url;
        });
    };

    // Rajzolás a mód szerint
    if (mode === 'back' || mode === 'unfolded') {
        await drawCoverImage(config.coverImageBack, backX, backY, pageW, pageH);
    }
    if (mode === 'spine' || mode === 'unfolded') {
        ctx.fillStyle = config.spineColor || '#334155';
        ctx.fillRect(mmToPx(spineX), mmToPx(spineY), mmToPx(spineWidthMm), mmToPx(pageH));
    }
    if (mode === 'front' || mode === 'unfolded') {
        await drawCoverImage(config.coverImageFront, frontX, frontY, pageW, pageH);
    }

    // Gerinc szöveg — csak spine vagy unfolded módban
    if (mode === 'spine' || mode === 'unfolded') {
        const spineTextRaw = (config.spineText || project.title || '').substring(0, 50);
        if (spineTextRaw) {
            const spineStyle = config.spineStyle;
            ctx.save();
            ctx.translate(mmToPx(spineX + spineWidthMm / 2), mmToPx(spineY + pageH / 2));
            ctx.rotate(spineStyle?.writingMode === 'vertical-lr' ? -Math.PI / 2 : Math.PI / 2);
            ctx.scale(spineStyle?.stretchX || 1, 1);
            const baseSize = mmToPx(spineWidthMm * 0.4) * ((spineStyle?.fontSize || 12) / 12);
            const fontSizePx = Math.max(6, baseSize);
            ctx.font = `${spineStyle?.isBold ? 'bold ' : ''}${spineStyle?.isItalic ? 'italic ' : ''}${fontSizePx}px ${spineStyle?.fontFamily || 'serif'}`;
            ctx.fillStyle = spineStyle?.color || 'white';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const spacing = spineStyle?.letterSpacing || 0;
            const chars = Array.from(spineTextRaw);
            const charWidths = chars.map(c => ctx.measureText(c).width);
            const totalLen = charWidths.reduce((a, b) => a + b, 0) + spacing * Math.max(0, chars.length - 1);
            let cursor = -totalLen / 2 + (charWidths[0] || 0) / 2;
            chars.forEach((c, i) => {
                ctx.fillText(c, 0, cursor);
                if (spineStyle?.isUnderline) {
                    const w = charWidths[i] || 0;
                    ctx.fillRect(-w / 2, cursor + fontSizePx * 0.45, w, Math.max(1, fontSizePx * 0.06));
                }
                cursor += charWidths[i] + spacing;
            });
            ctx.restore();
        }
    }

    // Szövegek a borítókon — a DraggableText logikájával megegyezően (tűpontosan)
    const drawTextConfig = (conf: TextOnCoverConfig | undefined, text: string, baseX: number, baseY: number, w: number, h: number) => {
        if (!conf || !text) return;
        ctx.save();
        const absX = mmToPx(baseX + (w * (conf.x / 100)));
        const absY = mmToPx(baseY + (h * (conf.y / 100)));
        ctx.translate(absX, absY);

        const boxW = mmToPx(w * (conf.width / 100));
        const fontSizePx = mmToPx(w * (conf.fontSize / 100));
        const weight = conf.isBold ? 'bold' : 'normal';
        const style = conf.isItalic ? 'italic' : 'normal';
        ctx.font = `${style} ${weight} ${fontSizePx}px ${conf.fontFamily}`;
        ctx.fillStyle = conf.color;

        // A szerkesztő preview magassága 480px (vagy 400px unfolded-nél)
        // Padding 4px a preview-ben
        const previewWidth = w * (480 / h);
        const paddingScale = mmToPx(w) / previewWidth;
        const paddingPx = 4 * paddingScale;

        const textAreaX = paddingPx;
        const textAreaW = Math.max(1, boxW - 2 * paddingPx);
        const lineHeight = fontSizePx * 1.2;

        // Szöveg tördelés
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
        const totalHeight = lines.length * lineHeight;

        // Forgatás az elem közepe körül (CSS transform-origin: 50% 50%)
        const elemCenterX = boxW / 2;
        const elemCenterY = totalHeight / 2;
        ctx.translate(elemCenterX, elemCenterY);
        ctx.rotate((conf.rotation * Math.PI) / 180);
        ctx.translate(-elemCenterX, -elemCenterY);

        // Igazítás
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
    };

    // Szövegek rajzolása a mód szerint
    if (mode === 'back' || mode === 'unfolded') {
        drawTextConfig(config.backBlurbConfig, config.coverBlurb || '', backX, backY, pageW, pageH);
    }
    if (mode === 'front' || mode === 'unfolded') {
        drawTextConfig(config.frontTitleConfig, config.coverTitle || project.title, frontX, frontY, pageW, pageH);
        drawTextConfig(config.frontAuthorConfig, config.coverAuthor || project.author, frontX, frontY, pageW, pageH);
    }

    // M20-3b (2026-11-14): KÉPELEMek (JPG/PNG/GIF/BMP) ráégetése az exportra.
    // A felhasználó kérése: plusz elemek a borítón, a szerkesztőben megadott
    // helyükön/méretükben. A %-os koordináták a preview-rendszerrel azonosak:
    // x/y/w az oldal (pageW×pageH) %-ában; a képarányt a betöltött kép adja.
    // Z-rend szerint rajzolunk (a szövegek UTÁN, hogy a képek felülre kerüljenek,
    // mert a preview-ben is a képek z-je a szövegek fölött él, ha z>0).
    const coverImgs = config.coverImages || [];
    if (coverImgs.length > 0) {
        const sideBase = (side: 'front' | 'back') =>
            side === 'front' ? { x: frontX, y: frontY } : { x: backX, y: backY };
        const drawImgElement = async (el: CoverImageElement) => {
            if (mode !== 'unfolded' && mode !== el.side) return; // külön oldal exportján csak az az oldal képe
            const base = sideBase(el.side);
            await new Promise<void>((resolve) => {
                const img = new Image();
                img.crossOrigin = 'Anonymous';
                img.onload = () => {
                    const wPx = mmToPx(pageW * (el.width / 100));
                    // Magasság a kép természetes képarányából (aránytartó preview)
                    const hPx = img.naturalHeight > 0 ? wPx * (img.naturalHeight / img.naturalWidth) : wPx;
                    const xPx = mmToPx(base.x + pageW * (el.x / 100));
                    const yPx = mmToPx(base.y + pageH * (el.y / 100));
                    ctx.save();
                    // Forgatás az elem közepe körül (a DraggableImage CSS-éhez igazodva)
                    ctx.translate(xPx + wPx / 2, yPx + hPx / 2);
                    ctx.rotate((el.rotation * Math.PI) / 180);
                    if (el.opacity != null && el.opacity < 1) ctx.globalAlpha = el.opacity;
                    // lekerekítés (borderRadius)
                    if (el.borderRadius > 0) {
                        const r = el.borderRadius * (mmToPx(pageW) / 480); // preview-px → export-px skála
                        ctx.beginPath();
                        const w2 = wPx / 2, h2 = hPx / 2;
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
                    resolve();
                };
                img.onerror = () => resolve();
                img.src = el.src;
            });
        };
        // z-rend szerint sorban (a kis z előbb — felülre a nagy z kerül)
        const ordered = [...coverImgs].sort((a, b) => (a.z || 0) - (b.z || 0));
        for (const el of ordered) {
            // 'unfolded' módban mindkét oldal képei; külön módban csak az oldal
            if (mode === 'unfolded' || mode === el.side) {
                await drawImgElement(el);
            }
        }
    }

    // Fájlnév és mentés
    const safeTitle = (project.title || 'borito').replace(/\s+/g, '_');
    const modeLabel = mode === 'unfolded' ? 'kiteritett' : mode;
    const filename = `${safeTitle}_borito_${modeLabel}_${dpi}dpi.${format}`;

    if (format === 'bmp') {
        const bmpBlob = encodeCanvasToBmp(canvas, dpi);
        saveFile(bmpBlob, filename, 'BMP Kép');
    } else if (format === 'png') {
        // M14: PNG — veszteségmentes, transzparencia nélkül (fehér/rajzolt
        // háttér marad); a nyomdák sokszor PNG-t kérnek. toBlob Promise-t ad.
        const pngBlob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), 'image/png'));
        if (!pngBlob) throw new Error('A PNG kódolás nem sikerült (a canvas nem elérhető).');
        saveFile(pngBlob, filename, 'PNG Kép');
    } else {
        // JPG — kvalitás 0.92 (a JPEG tömörítés veszteséges, de jó minőségű)
        const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
        const base64 = dataUrl.split(',')[1];
        const binaryString = atob(base64);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) bytes[i] = binaryString.charCodeAt(i);
        const blob = new Blob([bytes], { type: 'image/jpeg' });
        saveFile(blob, filename, 'JPG Kép');
    }
    logger.info(`Borító export kész: ${filename}`, "MediaExport");
};

/** Canvas -> 24 bites (BGR) BMP kódoló: alulról felfelé sorok, 4 bájtos sor-padding, DPI metaadat */
export function encodeCanvasToBmp(canvas: HTMLCanvasElement, dpi: number): Blob {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D kontextus nem elérhető');
    const { width, height } = canvas;
    const imageData = ctx.getImageData(0, 0, width, height);
    const rowSize = Math.ceil((width * 3) / 4) * 4;
    const pixelArraySize = rowSize * height;
    const fileSize = 54 + pixelArraySize;
    const buffer = new ArrayBuffer(fileSize);
    const view = new DataView(buffer);
    // BITMAPFILEHEADER (14 bájt)
    view.setUint8(0, 0x42);
    view.setUint8(1, 0x4D); // 'BM'
    view.setUint32(2, fileSize, true);
    view.setUint32(6, 0, true);
    view.setUint32(10, 54, true);
    // BITMAPINFOHEADER (40 bájt)
    view.setUint32(14, 40, true);
    view.setInt32(18, width, true);
    view.setInt32(22, height, true); // pozitív = alulról felfelé
    view.setUint16(26, 1, true);     // színterek
    view.setUint16(28, 24, true);    // 24 bit
    view.setUint32(30, 0, true);     // tömörítetlen (BI_RGB)
    view.setUint32(34, pixelArraySize, true);
    const ppm = Math.round(dpi / 0.0254);
    view.setInt32(38, ppm, true);    // X pixels/méter
    view.setInt32(42, ppm, true);    // Y pixels/méter
    view.setUint32(46, 0, true);
    view.setUint32(50, 0, true);
    // Pixel adatok (RGBA -> BGR, alulról felfelé)
    const data = imageData.data;
    let offset = 54;
    for (let y = height - 1; y >= 0; y--) {
        let rowOffset = offset;
        for (let x = 0; x < width; x++) {
            const i = (y * width + x) * 4;
            view.setUint8(rowOffset++, data[i + 2]); // B
            view.setUint8(rowOffset++, data[i + 1]); // G
            view.setUint8(rowOffset++, data[i]);     // R
        }
        offset += rowSize; // sor padding 4 bájtra
    }
    return new Blob([buffer], { type: 'image/bmp' });
}

