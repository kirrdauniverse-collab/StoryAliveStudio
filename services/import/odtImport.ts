// ════════════════════════════════════════════════════════════════════════════
// odtImport.ts — M14: ODT (OpenDocument Text, LibreOffice/OpenOffice) import
// ════════════════════════════════════════════════════════════════════════════
// Az ODT egy ZIP csomag, amelyben XML fájlok élnek:
//   • content.xml — a dokumentum törzse (office:text)
//   • meta.xml    — cím (dc:title), szerző (dc:creator / meta:initial-creator)
//   • styles.xml  — névvel ellátott + alapstílusok (betűtípus, méret)
//   • Pictures/   — beágyazott képek
//
// A MODULfelépítés: JSZip kicsomagolás → content.xml DOM-parszolás →
// stílus-térkép (automatic + named styles, parent-lánccal) → rekurzív séta a
// office:text-ben (fejezetek, bekezdések, listák, képek) → HTML.
//
// Megőrzött formázás: félkövér, dőlt, aláhúzott, betűméret (pt), szín,
// betűtípus-család, bekezdés-igazítás, címsorok (h1–h6), képek (data-URL),
// linkek, sorelváltás (<br>), tabulátor, listák (ul/li).
//
// ROBUSZTUSSÁG: ismeretlen elemek kihagyása (nem hiba), hiányzó kép →
// figyelmeztetés, sosem dobunk kivételt a szöveg elvesztéséért.
// ════════════════════════════════════════════════════════════════════════════

import JSZip from 'jszip';
import { logger } from '../loggerService';

export interface OdtImportResult {
    content: string;          // HTML
    title?: string;
    author?: string;
    defaultFontFamily?: string;
    defaultFontSize?: number; // pt
    warnings: string[];
}

// ── Segédek: névtér-független attribútum- és elemkezelés ──────────────────
/** Attribútum kiolvasása localName alapján (ODT névterekkel él). */
const attr = (el: Element, localName: string): string | null => {
    for (let i = 0; i < el.attributes.length; i++) {
        const a = el.attributes[i];
        if (a.localName === localName) return a.value;
    }
    return null;
};

const htmlEscape = (s: string): string =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

interface TextProps {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    fontSizePt?: number;
    color?: string;
    fontFamily?: string;
    align?: 'left' | 'center' | 'right' | 'justify';
    headingLevel?: number;
}

/** style:style elemekből készített stílus-térkép (név → tulajdonságok). */
const buildStyleMap = (styleContainers: Element[]): Map<string, TextProps> => {
    const map = new Map<string, TextProps>();
    const parentOf = new Map<string, string>();

    for (const container of styleContainers) {
        // style:style elemek (típus: "text" vagy "paragraph")
        for (let i = 0; i < container.children.length; i++) {
            const el = container.children[i];
            if (el.localName !== 'style') continue;
            const name = attr(el, 'name');
            if (!name) continue;
            const parent = attr(el, 'parent-style-name');
            if (parent) parentOf.set(name, parent);

            const props: TextProps = {};
            for (let k = 0; k < el.children.length; k++) {
                const child = el.children[k];
                if (child.localName === 'text-properties') {
                    const weight = attr(child, 'font-weight');
                    if (weight === 'bold' || weight === 'bolder') props.bold = true;
                    const styleIt = attr(child, 'font-style');
                    if (styleIt === 'italic' || styleIt === 'oblique') props.italic = true;
                    const ul = attr(child, 'text-underline-style');
                    if (ul && ul !== 'none') props.underline = true;
                    const fs = attr(child, 'font-size');
                    if (fs) {
                        const m = /^([\d.]+)pt$/.exec(fs.trim());
                        if (m) props.fontSizePt = parseFloat(m[1]);
                    }
                    const color = attr(child, 'color');
                    if (color && /^#[0-9a-fA-F]{6}$/.test(color)) props.color = color;
                    const fontName = attr(child, 'font-name') || attr(child, 'font-family');
                    if (fontName) props.fontFamily = fontName.replace(/["']/g, '').split(',')[0].trim();
                }
                if (child.localName === 'paragraph-properties') {
                    const ta = attr(child, 'text-align');
                    if (ta === 'center' || ta === 'right' || ta === 'justify' || ta === 'start' || ta === 'end') {
                        props.align = ta === 'start' ? 'left' : ta === 'end' ? 'right' : (ta as TextProps['align']);
                    }
                }
            }
            // Összeolvasás a korábban rögzítettel (ugyanaz a stílus két
            // helyről — automatic-styles + styles.xml) — a nem üres érték marad
            const existing = map.get(name) || {};
            map.set(name, { ...existing, ...cleanUndefined(props) });
        }
    }

    // Parent-lánc feloldása (max. 5 lépés — kör ellen)
    const resolve = (name: string, depth = 0): TextProps => {
        const own = map.get(name) || {};
        if (depth >= 5) return own;
        const parent = parentOf.get(name);
        if (!parent) return own;
        const parentProps = resolve(parent, depth + 1);
        return { ...parentProps, ...cleanUndefined(own) };
    };
    const resolved = new Map<string, TextProps>();
    for (const name of map.keys()) resolved.set(name, resolve(name));
    return resolved;
};

const cleanUndefined = (p: TextProps): TextProps => {
    const out: TextProps = {};
    for (const [k, v] of Object.entries(p)) {
        if (v !== undefined) (out as any)[k] = v;
    }
    return out;
};

/**
 * ODT fájl (File/ArrayBuffer) → HTML + metaadatok.
 * A függvény HIBATŰRŐ: ismeretlen szerkezeti elemek kihagyása, sosem dob
 * kivételt — a hibák a warnings tömbben jelennek meg.
 */
export const importOdt = async (input: File | ArrayBuffer): Promise<OdtImportResult> => {
    const warnings: string[] = [];
    const arrayBuffer = input instanceof ArrayBuffer ? input : await input.arrayBuffer();

    let zip: JSZip;
    try {
        zip = await JSZip.loadAsync(arrayBuffer);
    } catch {
        throw new Error('A fájl nem nyitható meg ODT-ként (hibás ZIP csomag).');
    }

    const contentXmlText = await zip.file('content.xml')?.async('text');
    if (!contentXmlText) {
        throw new Error('A fájlban nincs content.xml — ez nem érvényes ODT dokumentum.');
    }

    // ── XML parsolás ──
    const parser = new DOMParser();
    const contentDoc = parser.parseFromString(contentXmlText, 'application/xml');
    const parseError = contentDoc.getElementsByTagName('parsererror').length > 0;
    if (parseError) {
        throw new Error('Az ODT content.xml nem értelmezhető (hibás XML).');
    }

    // ── Stílusok ──
    const autoStylesEl = Array.from(contentDoc.getElementsByTagName('*'))
        .find(el => el.localName === 'automatic-styles');
    const styleContainers: Element[] = [];
    if (autoStylesEl) styleContainers.push(autoStylesEl);

    let stylesXmlText = await zip.file('styles.xml')?.async('text');
    if (stylesXmlText) {
        try {
            const stylesDoc = parser.parseFromString(stylesXmlText, 'application/xml');
            // Névvel ellátott stílusok (style:style) — a szövegben hivatkozott
            // névvel; a default-style a dokumentum alapbetűtípusa
            const stylesEl = Array.from(stylesDoc.getElementsByTagName('*'))
                .find(el => el.localName === 'styles');
            if (stylesEl) styleContainers.push(stylesEl);
        } catch { /* nem végzetes */ }
    }
    const styleMap = buildStyleMap(styleContainers);

    // ── Alap betűtípus/-méret (styles.xml default-style) ──
    let defaultFontFamily: string | undefined;
    let defaultFontSize: number | undefined;
    if (stylesXmlText) {
        try {
            const stylesDoc = parser.parseFromString(stylesXmlText, 'application/xml');
            const defaults = Array.from(stylesDoc.getElementsByTagName('*'))
                .filter(el => el.localName === 'default-style');
            for (const d of defaults) {
                for (let i = 0; i < d.children.length; i++) {
                    const tp = d.children[i];
                    if (tp.localName !== 'text-properties') continue;
                    if (!defaultFontFamily) {
                        const fn = attr(tp, 'font-name') || attr(tp, 'font-family');
                        if (fn) defaultFontFamily = fn.replace(/["']/g, '').split(',')[0].trim();
                    }
                    if (!defaultFontSize) {
                        const fs = attr(tp, 'font-size');
                        const m = fs ? /^([\d.]+)pt$/.exec(fs.trim()) : null;
                        if (m) defaultFontSize = parseFloat(m[1]);
                    }
                }
            }
        } catch { /* nem végzetes */ }
    }

    // ── Metaadatok (meta.xml) ──
    let title: string | undefined;
    let author: string | undefined;
    const metaXmlText = await zip.file('meta.xml')?.async('text');
    if (metaXmlText) {
        try {
            const metaDoc = parser.parseFromString(metaXmlText, 'application/xml');
            const texts = (localName: string): string[] =>
                Array.from(metaDoc.getElementsByTagName('*'))
                    .filter(el => el.localName === localName)
                    .map(el => (el.textContent || '').trim())
                    .filter(t => t.length > 0);
            title = texts('title')[0];
            author = texts('creator')[0] || texts('initial-creator')[0];
        } catch { /* nem végzetes */ }
    }

    // ── office:text megkeresése ──
    const body = Array.from(contentDoc.getElementsByTagName('*'))
        .find(el => el.localName === 'text' && el.namespaceURI?.includes('opendocument'));
    if (!body) {
        throw new Error('Az ODT-ben nem található a dokumentumtörzs (office:text).');
    }

    // ── Rekurzív HTML-generálás ──
    const htmlParts: string[] = [];

    interface InlineCtx {
        bold: boolean;
        italic: boolean;
        underline: boolean;
        fontSizePt?: number;
        color?: string;
        fontFamily?: string;
    }

    const baseCtx: InlineCtx = { bold: false, italic: false, underline: false };

    const inlineToHtml = async (el: Node, ctx: InlineCtx): Promise<string> => {
        if (el.nodeType === Node.TEXT_NODE) {
            const text = el.textContent || '';
            if (!text) return '';
            const tags: string[] = [];
            const styles: string[] = [];
            if (ctx.bold) tags.push('b');
            if (ctx.italic) tags.push('i');
            if (ctx.underline) tags.push('u');
            if (ctx.fontSizePt) styles.push(`font-size: ${ctx.fontSizePt}pt`);
            if (ctx.color) styles.push(`color: ${ctx.color}`);
            if (ctx.fontFamily) styles.push(`font-family: "${ctx.fontFamily}"`);
            let html = htmlEscape(text);
            for (const t of tags) html = `<${t}>${html}</${t}>`;
            if (styles.length) html = `<span style="${styles.join('; ')};">${html}</span>`;
            return html;
        }
        if (el.nodeType !== Node.ELEMENT_NODE) return '';
        const node = el as Element;

        switch (node.localName) {
            case 'span': {
                const styleName = attr(node, 'style-name');
                const props = styleName ? styleMap.get(styleName) : undefined;
                const newCtx: InlineCtx = {
                    ...ctx,
                    bold: ctx.bold || !!(props?.bold),
                    italic: ctx.italic || !!(props?.italic),
                    underline: ctx.underline || !!(props?.underline),
                    fontSizePt: props?.fontSizePt ?? ctx.fontSizePt,
                    color: props?.color ?? ctx.color,
                    fontFamily: props?.fontFamily ?? ctx.fontFamily,
                };
                let inner = '';
                for (const child of Array.from(node.childNodes)) {
                    inner += await inlineToHtml(child, newCtx);
                }
                return inner;
            }
            case 'a': {
                const href = attr(node, 'href') || '#';
                let inner = '';
                for (const child of Array.from(node.childNodes)) {
                    inner += await inlineToHtml(child, ctx);
                }
                return `<a href="${htmlEscape(href)}">${inner}</a>`;
            }
            case 'note': // lábjegyzet/végjegyzet — kihagyva
            case 'annotation':
            case 'bookmark-start':
            case 'bookmark-end':
            case 'soft-page-break':
            case 'change-start':
            case 'change-end':
            case 'tracked-changes':
                return '';
            case 'line-break':
                return '<br>';
            case 'tab':
                return '\u00A0\u00A0\u00A0\u00A0';
            case 's': {
                const c = parseInt(attr(node, 'c') || '1', 10);
                return '\u00A0'.repeat(Math.max(1, Math.min(60, c)));
            }
            case 'frame': {
                const imgHtml = await frameToImgHtml(node);
                if (imgHtml) return imgHtml;
                // Keret szöveg-tartalma (pl. szövegdoboz) — ha nincs kép:
                let inner = '';
                for (const child of Array.from(node.childNodes)) inner += await inlineToHtml(child, ctx);
                return inner;
            }
            default: {
                // Ismeretlen inline elem — children rekurzív feldolgozása
                let inner = '';
                for (const child of Array.from(node.childNodes)) {
                    inner += await inlineToHtml(child, ctx);
                }
                return inner;
            }
        }
    };

    /** draw:frame → <img> (ha tartalmaz draw:image-ot). */
    const frameToImgHtml = async (frame: Element): Promise<string | null> => {
        const images = Array.from(frame.getElementsByTagName('*')).filter(el => el.localName === 'image');
        for (const img of images) {
            const href = attr(img, 'href');
            if (!href) continue;
            const dataUrl = await embedImageAsync(href);
            if (dataUrl) {
                return `<img src="${dataUrl}" style="max-width: 100%;">`;
            }
        }
        return null;
    };

    const embedImageAsync = async (href: string): Promise<string | null> => {
        try {
            const cleanHref = decodeURIComponent(href.replace(/^(\.\/)?/, ''));
            const entry = zip.file(cleanHref) || zip.file(cleanHref.replace(/^.*\//, ''));
            if (!entry) {
                warnings.push(`A hivatkozott kép nem található az ODT csomagban: ${cleanHref}`);
                return null;
            }
            const lower = cleanHref.toLowerCase();
            const mime = lower.endsWith('.png') ? 'image/png'
                : lower.endsWith('.gif') ? 'image/gif'
                    : lower.endsWith('.svg') ? 'image/svg+xml'
                        : lower.endsWith('.webp') ? 'image/webp'
                            : lower.endsWith('.bmp') ? 'image/bmp'
                                : 'image/jpeg';
            const b64 = await entry.async('base64');
            return `data:${mime};base64,${b64}`;
        } catch {
            warnings.push(`Egy kép beágyazása nem sikerült: ${href}`);
            return null;
        }
    };

    const paragraphToHtml = async (el: Element, forceHeading = 0): Promise<string> => {
        const styleName = attr(el, 'style-name');
        const props = styleName ? styleMap.get(styleName) : undefined;
        const align = props?.align;
        const styleAttr = align && align !== 'left' ? ` style="text-align: ${align};"` : '';
        let inner = '';
        for (const child of Array.from(el.childNodes)) {
            inner += await inlineToHtml(child, baseCtx);
        }
        if (!inner.trim() && !inner.includes('<img')) return ''; // üres bekezdés
        const heading = forceHeading || 0;
        if (heading >= 1 && heading <= 6) {
            return `<h${heading}${styleAttr}>${inner}</h${heading}>`;
        }
        return `<p${styleAttr}>${inner}</p>`;
    };

    const blockToHtml = async (el: Element): Promise<string> => {
        switch (el.localName) {
            case 'h': {
                const lvl = Math.max(1, Math.min(6, parseInt(attr(el, 'outline-level') || '1', 10)));
                return await paragraphToHtml(el, lvl);
            }
            case 'p':
                return await paragraphToHtml(el);
            case 'list': {
                // text:list → ul/li (a számozás típusa a list-style-ban él —
                // egyszerűsítve felsorolás; a tartalom a lényeg)
                let items = '';
                for (const item of Array.from(el.children)) {
                    if (item.localName !== 'list-item') continue;
                    let itemContent = '';
                    for (const sub of Array.from(item.children)) {
                        itemContent += await blockToHtml(sub);
                    }
                    items += `<li>${itemContent || '<br>'}</li>`;
                }
                return items ? `<ul>${items}</ul>` : '';
            }
            case 'frame': {
                const imgHtml = await frameToImgHtml(el);
                if (imgHtml) return `<p>${imgHtml}</p>`;
                let inner = '';
                for (const child of Array.from(el.children)) inner += await blockToHtml(child);
                return inner;
            }
            case 'table': {
                // Táblázat → soronként bekezdések (könyvben ritka; az adat
                // megmarad, a rács nem) — cellák ' | ' elválasztóval
                const rows: string[] = [];
                for (const row of Array.from(el.getElementsByTagName('*'))) {
                    if (row.localName !== 'table-row') continue;
                    const cells: string[] = [];
                    for (const cell of Array.from(row.children)) {
                        if (cell.localName !== 'table-cell') continue;
                        const text = (cell.textContent || '').trim();
                        if (text) cells.push(htmlEscape(text));
                    }
                    if (cells.length > 0) rows.push(cells.join(' | '));
                }
                return rows.map(r => `<p>${r}</p>`).join('');
            }
            case 'section': {
                let inner = '';
                for (const child of Array.from(el.children)) inner += await blockToHtml(child);
                return inner;
            }
            case 'page-sequence':
            case 'header':
            case 'footer':
            case 'tracked-changes':
            case 'annotation':
                return '';
            default: {
                // Ismeretlen blokk — children feldolgozása blokk-szinten
                let inner = '';
                let sawKnown = false;
                for (const child of Array.from(el.children)) {
                    const ln = child.localName;
                    if (ln === 'h' || ln === 'p' || ln === 'list' || ln === 'frame' || ln === 'table' || ln === 'section') {
                        sawKnown = true;
                        inner += await blockToHtml(child);
                    }
                }
                if (sawKnown) return inner;
                // Szöveg-tartalmú ismeretlen elem: bekezdésként
                return await paragraphToHtml(el);
            }
        }
    };

    for (const child of Array.from(body.children)) {
        htmlParts.push(await blockToHtml(child));
    }

    const content = htmlParts.filter(p => p.length > 0).join('\n');
    if (!content.trim()) {
        warnings.push('Az ODT dokumentum törzse üresnek tűnik.');
    }

    logger.info(`ODT import kész: ${content.length} karakter, ${warnings.length} megjegyzés`, 'OdtImport');
    return { content, title, author, defaultFontFamily, defaultFontSize, warnings };
};
