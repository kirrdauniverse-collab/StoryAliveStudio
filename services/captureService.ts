// ============================================================
// captureService.ts — Pixel-pontos, natív oldalrögzítés a belívhez
// ------------------------------------------------------------
// MŰKÖDÉSI ELV:
//   A tördelőmotor (EditorLayoutEngine) már ELHELYEZTE az összes gyermeket
//   (offsetTop a ciklusmagasságból számolva). Ehelyett, hogy html2canvas-szel
//   újrarenderelnénk az egész könyvet oldalanként (lassú + pixelelcsúszás),
//   itt DOM-szinten kivágjuk az oldal gyermekeit, beágyazzuk őket egy
//   SVG <foreignObject>-be, és a böngésző MÁSODJÁRA is ugyanazt a tördelést
//   rendereli, mint a szerkesztőben. A globális index.css .editor-content
//   szabályai is érvényesülnek, így a belív formailag pontosan megegyezik a
//   szerkesztővel (nem kell párhuzamos CSS-t karbantartani).
//
//   A header/footer feliratokat a NativePage-pel azonos logikával (mirror
//   margók, kezdőoldalszám) szövegként illesztjük rá az oldal tetejére/aljára.
// ============================================================

import { BookConfiguration, Project, formatPageNumber } from '../types';
import { LayoutDimensions } from '../components/editor/EditorLayoutEngine';

// A globális index.css .editor-content szabályainak tükre — SVG-capture-hez.
// Csak azok a szabályok, amelyek globálisan is léteznek, plusz egy img-biztonsági
// háló. A cél: a <foreignObject> pontosan úgy nézzen ki, mint az élő szerkesztő DOM.
export const EDITOR_CONTENT_CSS = `
.editor-content { font-family: "Times New Roman", Times, serif !important; text-align: justify; color: var(--editor-text-color, #000000) !important; background-color: transparent !important; }
.editor-content h1 { font-size: 2em !important; font-weight: bold; margin: 0 0 0.5em 0; margin-bottom: 0 !important; padding-bottom: 0.2em; page-break-inside: avoid; }
.editor-content h2 { font-size: 1.5em !important; font-weight: bold; margin: 0 0 0.5em 0; margin-bottom: 0 !important; padding-bottom: 0.1em; page-break-inside: avoid; }
.editor-content h3 { font-size: 1.17em !important; font-weight: bold; margin: 0 0 0.5em 0; margin-bottom: 0 !important; page-break-inside: avoid; }
.editor-content p { margin: 0; padding: 0; min-height: 1.2em; text-indent: 1.5em; }
.editor-content p:first-of-type, .editor-content p[data-layout-split="true"] { text-indent: 0; }
.editor-content img { max-width: 100%; height: auto; display: block; }
.editor-content .author { font-style: italic; color: #4b5563; font-size: 0.9em; margin-top: 0.5em; margin-bottom: 0.5em; }
.editor-content .note { font-size: 0.85em; color: #6b7280; background-color: #f3f4f6; padding: 0.5em; border-left: 3px solid #d1d5db; margin-top: 0.5em; margin-bottom: 0.5em; }
/* BELÍV-SZABÁLY (Task B2): az AI-utasítás jelölések (.instruction-highlight sárga,
   .instruction-video lila) SZÍNEZÉSE TILOS a belívben/PDF-ben — kizárólag a
   szerkesztőben szolgálják a rögzített utasítások átláthatóságát. A szövegük
   megmarad (cleanContentForExport kibontja a spaneket), és IDEGIROLAG sem
   definiálunk színszabályt: ha bármilyen jelölő-span mégis becsúszna, annak
   semmilyen színe nem renderelődik a kivágásban. */
.editor-content.hyphenate { hyphens: auto !important; -webkit-hyphens: auto !important; }
.editor-content.book { text-align: justify; }
.editor-content.screenplay { text-align: left; }
.editor-content.screenplay p { margin: 0; line-height: 1.1; min-height: 1.1em; }
.editor-content.screenplay .slugline { font-weight: bold; text-transform: uppercase; margin-top: 1.5em; margin-bottom: 0.5em; }
.editor-content.screenplay .character { margin-left: 2.2in; text-transform: uppercase; margin-top: 1em; }
.editor-content.screenplay .parenthetical { margin-left: 1.6in; width: 2.5in; }
.editor-content.screenplay .dialogue { margin-left: 1.0in; width: 3.5in; margin-bottom: 0.5em; }
.editor-content.screenplay .transition { text-align: right; text-transform: uppercase; margin-top: 1em; margin-bottom: 1em; }
.editor-content.newspaper { text-align: justify; font-size: 10pt; }
.editor-content.newspaper h1 { text-align: center; border-bottom: 2px solid #000; margin-bottom: 0.5em !important; }
.editor-content.blog { text-align: left; max-width: 800px; margin-left: auto; margin-right: auto; }
.editor-content.blog p { margin-bottom: 1.5em; }
.editor-content.cv_resume h1 { text-align: center; text-transform: uppercase; border-bottom: 1px solid #334155; }
.editor-content.cv_resume .section-header { font-weight: bold; border-bottom: 1px solid #e2e8f0; margin-top: 1em; margin-bottom: 0.5em; }
.editor-content.synopsis { text-align: justify; }
`;

export interface BuildPageNodeOptions {
    dims: LayoutDimensions;
    pageIndex: number;
    cycleHeight: number;
    /** A tördelőmotor által már elrendezett wrapper (offsetTop-jai készen vannak). */
    wrapper: HTMLElement;
    config: BookConfiguration;
    project: Project;
    paperColor: string;
    textColor: string;
}

// Ugyanaz a tükörmargó-számítás, mint a NativePage-ben — hogy a header/footer
// a fotó-üzemmódban is a tartalom margóvonalaira kerüljön.
// Task B5: a nem-mirror ág mostantól a GUTTER-T is tartalmazza (a tördelőmotor
// nem-mirror módban paddingLeft = mLeft + gutter-t használ), így a fejléc/
// lábléc pontosan a tartalomhoz igazodik — mint a szerkesztőben.
function mirrorTargets(config: BookConfiguration, dims: LayoutDimensions, absNum: number) {
    const gutter = dims.gutter;
    const mirrorMargins = !!config.mirrorMargins;
    const mLeft = dims.mLeft;
    const mRight = dims.mRight;
    const isEven = absNum % 2 === 0;
    const targetL = mirrorMargins ? (isEven ? mRight : (mLeft + gutter)) : (mLeft + gutter);
    const targetR = mirrorMargins ? (isEven ? (mLeft + gutter) : mRight) : mRight;
    return { targetL, targetR, isEven };
}

function resolveHeaderJustify(config: BookConfiguration, isEven: boolean): string {
    const align = config.headerAlignment || 'outer';
    switch (align) {
        case 'center': return 'center';
        case 'left': return 'flex-start';
        case 'right': return 'flex-end';
        case 'inner': return config.mirrorMargins ? (isEven ? 'flex-end' : 'flex-start') : 'flex-end';
        default: return config.mirrorMargins ? (isEven ? 'flex-start' : 'flex-end') : 'flex-start';
    }
}

function resolveHeaderFooter(config: BookConfiguration, project: Project, absNum: number) {
    const headerText = (config.headerText || '').replace('[CÍM]', project.title || '').replace('[OLDALSZÁM]', formatPageNumber(absNum, config.pageNumberStyle));
    const footerText = (config.footerText || '').trim();
    let footerDisplay = '';
    if (config.showPageNumbers) {
        if (!footerText) footerDisplay = `- ${absNum} -`;
        else if (!footerText.includes('[OLDALSZÁM]')) footerDisplay = `${footerText} - ${absNum}`;
        else footerDisplay = footerText;
    } else {
        footerDisplay = footerText;
    }
    footerDisplay = footerDisplay.replace('[CÍM]', project.title || '').replace('[OLDALSZÁM]', formatPageNumber(absNum, config.pageNumberStyle));
    return { headerText, footerDisplay };
}

/**
 * Megépíti egyetlen oldal natív (DOM-alapú) reprezentációját: a wrapper
 * az-oldalra eső gyermekeit kivágja a tördelőmotor elrendezése alapján,
 * és hozzáadja a header/footer feliratokat.
 */
export function buildPageNode(opts: BuildPageNodeOptions): HTMLDivElement {
    const { dims, pageIndex, cycleHeight, wrapper, config, project, paperColor, textColor } = opts;
    const mTop = dims.mTop;
    const mBottom = dims.mBottom;
    const pageWidthPx = dims.pageWidthPx;
    const pageHeightPx = dims.pageHeightPx;
    const absNum = (config.startPageNumber || 1) + pageIndex;
    const { targetL, targetR, isEven } = mirrorTargets(config, dims, absNum);

    // --- Oldalvágó div (Task B5, 2026-11-06): a kivágás az OLDAL határánál
    //     történik, pontosan mint a szerkesztő oldalnézete és a natív belív
    //     (NativePage zoom-rutin). KORÁBBAN top:mTop / bottom:mBottom vágott
    //     (a margóvonalnál): a tördelőmotor ±2px (TOL) tűrése ebben a sávban
    //     lakik, ezért az utolsó sor betűi levágódtak a fotó-módban és a
    //     nyomdai PDF-ben. Az oldalhatárnál vágva a belív pontosan azt mutatja,
    //     amit a szerkesztő is mutat (WYSIWYG). ---
    const clip = document.createElement('div');
    clip.style.cssText = [
        `position:absolute`,
        `top:0`,
        `left:0`,
        `width:${pageWidthPx}px`,
        `height:${pageHeightPx}px`,
        `overflow:hidden`
    ].join(';') + ';';

    // --- A TELJES, már eltördelt wrapper klónja: ugyanaz a DOM + inline stílus,
    // mint a szerkesztőben (a tördelőmotor minden stílusa benne van). A klónt
    // felfelé toljuk, hogy a kért oldal CÍME kerüljön a vágómező tetejére —
    // a wrapper saját padding-top-ja adja a felső margót (a natív móddal 1:1,
    // korábban itt még + mTop is volt a offsetben, ami a margin-vonalnál vágó
    // ablakhoz illeszkedett). ---
    const wrapperClone = wrapper.cloneNode(true) as HTMLElement;
    wrapperClone.style.position = 'absolute';
    wrapperClone.style.top = `-${pageIndex * cycleHeight}px`;
    wrapperClone.style.left = '0';
    wrapperClone.style.margin = '0';
    clip.appendChild(wrapperClone);

    // --- Header / footer feliratok (a tartalom fölé) ---
    const { headerText, footerDisplay } = resolveHeaderFooter(config, project, absNum);

    const makeBar = (top: boolean, align: string) => {
        const bar = document.createElement('div');
        bar.style.cssText = [
            `position:absolute`,
            top ? `top:0` : `bottom:0`,
            `left:${targetL}px`,
            `width:${Math.max(0, pageWidthPx - targetL - targetR)}px`,
            `height:${top ? mTop : mBottom}px`,
            `display:flex`,
            `align-items:center`,
            `justify-content:${align}`,
            `font-family:${top ? (config.headerStyle?.fontFamily || 'serif') : (config.footerStyle?.fontFamily || 'serif')}`,
            `font-size:${top ? (config.headerStyle?.fontSize || 8) : (config.footerStyle?.fontSize || 8)}pt`,
            `color:${top ? (config.headerStyle?.color || textColor) : (config.footerStyle?.color || textColor)}`,
            `background:${paperColor}`,
            `z-index:10`,
            `box-sizing:border-box`,
            `padding:0 2px`
        ].join(';') + ';';
        bar.textContent = top ? headerText : footerDisplay;
        return bar;
    };

    // Szövegszín (sötét papír => világos betű), a szerkesztői színváltozóval.
    const page = document.createElement('div');
    page.style.cssText = `position:absolute; top:0; left:0; width:${pageWidthPx}px; height:${pageHeightPx}px; overflow:hidden; background:${paperColor};`;
    page.style.setProperty('--editor-text-color', textColor);
    const lang = wrapper.getAttribute('lang') || (config.hyphenation ? 'hu' : '');
    if (lang) page.setAttribute('lang', lang);
    page.appendChild(clip);

    // JAVÍTÁS (HIBA A/B): A header/footer sávok korábban a CLIP-hez lettek hozzáadva,
    // ami azt eredményezte, hogy a content area tetejére/aljára kerültek — átfedték
    // a szöveget és látszólag "közelebb kerültek az oldal középpontjához".
    // A NativePage (renderelt mód) a header/footer-t a PAGE-re teszi (a margóterületre),
    // mint a clip testvérére. Most itt is ugyanezt csináljuk, hogy a fotós belív és
    // a nyomdai PDF mentés megegyezzen a renderelt belívvvel.
    if (headerText) page.appendChild(makeBar(true, resolveHeaderJustify(config, isEven)));
    if (footerDisplay) page.appendChild(makeBar(false, 'center'));

    return page;
}

/**
 * HTTP(S) képek adat-URI-vá alakítása, hogy a <foreignObject> exportálható legyen.
 * A blob:/data: URL-eket érintetlenül hagyja; sikertelen letöltésnél az eredeti
 * forrás marad (hátrány: az ilyen kép nem jelenik meg a rögzítésben).
 */
export async function inlineImages(node: HTMLElement, cache?: Map<string, string>): Promise<void> {
    const imgs = Array.from(node.querySelectorAll('img'));
    await Promise.all(imgs.map(async (img) => {
        const src = img.getAttribute('src') || '';
        if (!/^https?:\/\//i.test(src)) return;
        const cached = cache && cache.get(src);
        if (cached) { img.setAttribute('src', cached); return; }
        try {
            const resp = await fetch(src);
            const blob = await resp.blob();
            const dataUrl = await new Promise<string>((resolve, reject) => {
                const fr = new FileReader();
                fr.onload = () => resolve(fr.result as string);
                fr.onerror = () => reject(fr.error);
                fr.readAsDataURL(blob);
            });
            if (cache) cache.set(src, dataUrl);
            img.setAttribute('src', dataUrl);
        } catch {
            // marad az eredeti src — a kép nem exportálódik, de nem áll meg a folyamat
        }
    }));
}

/**
 * Egy már felépített oldal-DOM rögzítése PNG data-URL-ként, natív SVG
 * <foreignObject> technikával. A böngésző ugyanazzal a tördeléssel renderel,
 * mint az élő DOM — nincs újrarendezés, nincs html2canvas-kompatibilitási eltérés.
 */
export async function captureNode(node: HTMLElement, width: number, height: number, scale: number, cache?: Map<string, string>): Promise<string | null> {
    try {
        await inlineImages(node, cache);

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        svg.setAttribute('width', String(width));
        svg.setAttribute('height', String(height));
        svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

        const foreignObject = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
        foreignObject.setAttribute('width', '100%');
        foreignObject.setAttribute('height', '100%');
        const serialized = new XMLSerializer().serializeToString(node);

        foreignObject.innerHTML = `<style>${EDITOR_CONTENT_CSS}</style>${serialized}`;
        svg.appendChild(foreignObject);

        const xml = new XMLSerializer().serializeToString(svg);
        const svgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));

        const img = new Image();
        img.decoding = 'async';
        const loaded = new Promise<HTMLImageElement>((resolve, reject) => {
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('SVG capture load failed'));
        });
        img.src = svgUrl;
        await loaded;

        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/png');
    } catch (e) {
        console.error('captureNode hiba:', e);
        return null;
    }
}
