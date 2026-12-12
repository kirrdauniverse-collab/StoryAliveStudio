// ============================================================
// captureService.ts — Pixel-pontos oldalrögzítés a belívhez és a PDF-hez
// ------------------------------------------------------------
// MŰKÖDÉSI ELV (Task B6, 2026-11-07 — a felhasználó javaslata):
//   „valós méretben készíteni a fotókat, a belívben pedig zsugorítani”.
//   Az oldal-DOM (buildPageNode) a TELJES (1:1) oldalméretben az ÉLŐ
//   dokumentumban renderelődik (képernyőn kívül), a szerkesztővel AZONOS
//   globális index.css szabályokkal és VALÓDI betűtípusokkal — pontosan
//   úgy, mint a natív belív-oldal (NativePage zoom-rutin). A böngésző SAJÁT
//   tördelését méri és festi le a html2canvas — nincs SVG <foreignObject>
//   (második tördelési kontextus), nincs párhuzamos CSS-tükör, nincs
//   betűtípus-visszaesés → a fotó és a nyomdai PDF pixelpontosan azt
//   mutatja, amit a szerkesztő. A kész PNG-t a belív a megszokott módon
//   zsugorítja a megjelenítési méretre (SVG viewBox).
//
//   MIÉRT kellett ez (a korábbi, SVG-alapú capture hibája): a foreignObject
//   egy KÉP-kontextusban tördelte újra a klónt — a részleges CSS-tükör és a
//   FontFace API-val regisztrált betűtípusok ott nem voltak elérhetők, így a
//   sormagasságok tized px-eket (vagy többet) csúsztak → levágott betűk.
//
//   A header/footer feliratokat a NativePage-pel azonos logikával (mirror
//   margók, kezdőoldalszám) szövegként illesztjük rá az oldal tetejére/aljára.
// ============================================================

import { BookConfiguration, Project, formatPageNumber } from '../types';
import { LayoutDimensions } from '../components/editor/EditorLayoutEngine';
import html2canvas from 'html2canvas';

// A globális index.css .editor-content szabályainak tükre — SVG-capture-hez.
// Csak azok a szabályok, amelyek globálisan is léteznek, plusz egy img-biztonsági
// háló. A cél: a <foreignObject> pontosan úgy nézzen ki, mint az élő szerkesztő DOM.
export const EDITOR_CONTENT_CSS = `
.editor-content { font-family: "Times New Roman", Times, serif; text-align: justify; color: var(--editor-text-color, #000000) !important; background-color: transparent !important; }
.editor-content h1 { font-size: 2em !important; font-weight: bold; margin: 0 0 0.5em 0; margin-bottom: 0 !important; padding-bottom: 0.2em; page-break-inside: avoid; }
.editor-content h2 { font-size: 1.5em !important; font-weight: bold; margin: 0 0 0.5em 0; margin-bottom: 0 !important; padding-bottom: 0.1em; page-break-inside: avoid; }
.editor-content h3 { font-size: 1.17em !important; font-weight: bold; margin: 0 0 0.5em 0; margin-bottom: 0 !important; page-break-inside: avoid; }
.editor-content p { margin: 0; padding: 0; min-height: 1.2em; text-indent: 1.5em; }
.editor-content p:first-of-type, .editor-content p[data-layout-split="true"] { text-indent: 0; }
/* K1 (2026-11-08): INITIÁLÉ-tükör — ugyanaz a szabály, mint az index.css-ben;
   a PDF/SVG-capture így pontosan azt mutatja, mint az élő szerkesztő. */
.editor-content.drop-caps h1 + p { text-indent: 0 !important; }
.editor-content.drop-caps h1 + p::first-letter { float: left; font-size: 3.2em; line-height: 0.82; padding-right: 0.09em; padding-top: 0.05em; font-weight: 600; }
/* K1: könyv-címsorok balra zártak (tükör az index.css-ből) */
.editor-content.book h1, .editor-content.book h2, .editor-content.book h3 { text-align: left; }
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
    /** M7: auto-elválasztási pontok (collectHyphenationPoints) — a klónba
     *  valódi '-' kerül, így a html2canvas is megrajzolja a kötőjeleket. */
    hyphenPoints?: HyphenPoint[];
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
    // JAVÍTÁS (E3/H3, 2026-11-08 — két párhuzamos vonal azonos javítása):
    // OLDALSZÁM-STÍLUS PARITÁS a belívvel. Korábban, ha nem volt footerText
    // (vagy nem tartalmazott [OLDALSZÁM] helyőrzőt), ITT nyers arab számot
    // írtunk ki (`- ${absNum} -`), miközben a belív (NativePage) a
    // formatPageNumberrel formázott (pl. futuristic: PAGE-[012]). A felhasználó
    // úgy látta: „a belív cyberpunk oldalszámokat adott, a PDF hagyományosat”.
    // Mostantól minden ág ugyanazt a formázott számot használja.
    const styledNum = formatPageNumber(absNum, config.pageNumberStyle);
    let footerDisplay = '';
    if (config.showPageNumbers) {
        if (!footerText) footerDisplay = `- ${styledNum} -`;
        else if (!footerText.includes('[OLDALSZÁM]')) footerDisplay = `${footerText} - ${styledNum}`;
        else footerDisplay = footerText;
    } else {
        footerDisplay = footerText;
    }
    footerDisplay = footerDisplay.replace('[CÍM]', project.title || '').replace('[OLDALSZÁM]', styledNum);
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

    // --- 2. kör (2026-12-12): RÉSZLEGES KLÓN a teljesítményért ---------------
    // KORÁBBAN minden oldalhoz a TELJES wrapper (az egész könyv DOM-ja)
    // klónozódott, és a html2canvas ezt a teljes részfát újraértelmezte.
    // Hosszú könyvnél ez oldalanként több másodperc volt (a fotó előnézet és
    // a nyomdai PDF is lassult). MOST: csak az oldalablakba eső felső szintű
    // blokkokat klónozzuk, a mért pozíciókra rögzítve; a kötőjelpontok
    // útvonalát az új gyerekindexekre számozzuk át. Ha bármi nem várt
    // szerkezetet találunk, a teljes klón (korábbi viselkedés) a biztonsági út.
    const winTop = pageIndex * cycleHeight;
    const winBottom = winTop + pageHeightPx;
    const WINDOW_SLACK_PX = 200;

    // Nem-üres közvetlen szövegcsomópont esetén a részleges klón kihagyná a
    // szöveget — ilyenkor nem alkalmazunk részleges klónt.
    const hasDirectText = Array.from(wrapper.childNodes).some(
        n => n.nodeType === Node.TEXT_NODE && (n.nodeValue || '').trim().length > 0
    );

    let wrapperClone: HTMLElement | null = null;

    try {
        const blocks: Array<{ el: HTMLElement; index: number; top: number; left: number; width: number; height: number }> = [];
        Array.from(wrapper.childNodes).forEach((node, index) => {
            if (node.nodeType !== Node.ELEMENT_NODE) return;
            const el = node as HTMLElement;
            blocks.push({
                el, index,
                top: el.offsetTop, left: el.offsetLeft,
                width: el.offsetWidth, height: el.offsetHeight
            });
        });

        if (!hasDirectText && blocks.length > 0) {
            const selected = blocks.filter(b =>
                Number.isFinite(b.top) &&
                b.top < winBottom + WINDOW_SLACK_PX &&
                b.top + Math.max(b.height, 1) > winTop - WINDOW_SLACK_PX
            );
            // Csak akkor érdemes részlegesen klónozni, ha tényleg kevesebb blokk kell.
            if (selected.length > 0 && selected.length < blocks.length) {
                const partial = wrapper.cloneNode(false) as HTMLElement;
                const indexMap = new Map<number, number>();
                selected.forEach((b, newIndex) => {
                    const el = b.el.cloneNode(true) as HTMLElement;
                    el.style.position = 'absolute';
                    el.style.top = `${b.top}px`;
                    el.style.left = `${b.left}px`;
                    el.style.width = `${b.width}px`;
                    el.style.margin = '0';
                    el.style.marginTop = '0';
                    el.style.marginBottom = '0';
                    partial.appendChild(el);
                    indexMap.set(b.index, newIndex);
                });
                if (opts.hyphenPoints && opts.hyphenPoints.length > 0) {
                    const shifted = opts.hyphenPoints
                        .map(p => {
                            const newRoot = indexMap.get(p.path[0]);
                            return newRoot === undefined
                                ? null
                                : ({ ...p, path: [newRoot, ...p.path.slice(1)] } as HyphenPoint);
                        })
                        .filter((p): p is HyphenPoint => p !== null);
                    applyHyphenationPoints(partial, shifted);
                }
                wrapperClone = partial;
            }
        }
    } catch { /* mérési hiba → teljes klón */ }

    if (!wrapperClone) {
        // --- TELJES klón: biztonsági út (korábbi viselkedés) ---
        wrapperClone = wrapper.cloneNode(true) as HTMLElement;

        // ─── M7 (2026-11-12): AZ ELVÁLASZTÁSI PONTOK BEVITELE A KLÓNBA ───────
        // Az élő wrapper auto-elválasztásos (hyphens:auto) — a festett kötőjelek
        // nem részei a szövegnek, a html2canvas ezért nem rajzolja meg őket. A
        // klónba valódi '-' karaktert írunk a mért törési pontokra és a klón
        // elválasztását manual-ra állítjuk → ugyanazok a sorok, de látható
        // kötőjelekkel (a festett és a beillesztett kötőjel szélessége azonos,
        // ezért a blokkokon belüli újratorgás glífusra azonos sorokat ad).
        if (opts.hyphenPoints && opts.hyphenPoints.length > 0) {
            applyHyphenationPoints(wrapperClone, opts.hyphenPoints);
        }

        // ─── B7 (2026-11-07): BLOKK-PÖCÍTEZÉS (frozen layout) ────────────────
        // A html2canvas a klónt ÚJRA tördeti a saját iframe-jében. Ha ott bármi
        // másképp mért (pl. egy egyedi betűtípus a klónban később érkezik meg,
        // lassú Google-Fonts stíluslap, scrollbar-szélesség), a sorok elcsúszhatnak
        // → alsó margónál levágott szöveg. MEGOLDÁS: a tördelőmotor által KIMÉRT
        // pozíciókra rögzítjük minden csúcsponti blokkot (position:absolute a
        // mért offsetTop/offsetLeft/offsetWidth-re) — így a klónban a blokkok
        // NEM sodródhatnak el, akárhogy is tördel újra a böngésző.
        // FONTOS: a mért értékeket az EREDETI wrapper gyerekeiről olvassuk (az él
        // a dokumentumban, ki van tördelve) — a klón ekkor még nincs a DOM-ban, a
        // leválasztott fa offsetjei nullák lennének! A mért értékeket ezért INDEX
        // szerint párosítjuk a klón gyerekeivel (a cloneNode megtartja a sorrendet).
        // Két fázisban: előbb MINDEN offsetet kiolvasunk, csak utána írjuk a
        // stílusokat. A natív belív (NativePage) ÉLŐ DOM-ot renderel — ott nincs
        // klón, nincs újratördelés, ott ez a rögzítés nem is szükséges.
        try {
            const origBlocks = Array.from(wrapper.children) as HTMLElement[];
            const measured = origBlocks.map(el => ({
                top: el.offsetTop,
                left: el.offsetLeft,
                width: el.offsetWidth
            }));
            const cloneBlocks = Array.from(wrapperClone.children) as HTMLElement[];
            for (let bi = 0; bi < measured.length && bi < cloneBlocks.length; bi++) {
                const m = measured[bi];
                if (!isFinite(m.top) || !isFinite(m.left) || !isFinite(m.width)) continue;
                const el = cloneBlocks[bi];
                el.style.position = 'absolute';
                el.style.top = `${m.top}px`;
                el.style.left = `${m.left}px`;
                el.style.width = `${m.width}px`;
                el.style.margin = '0';
                el.style.marginTop = '0';
                el.style.marginBottom = '0';
            }
        } catch { /* pinelés hiba esetén a klón sima flow-ban marad — korábbi viselkedés */ }
    }

    wrapperClone.style.position = 'absolute';
    wrapperClone.style.top = `-${winTop}px`;
    wrapperClone.style.left = '0';
    wrapperClone.style.margin = '0';

    clip.appendChild(wrapperClone);

    // --- Header / footer feliratok (a tartalom fölé) ---
    const { headerText, footerDisplay } = resolveHeaderFooter(config, project, absNum);

    const makeBar = (top: boolean, align: string) => {
        const bar = document.createElement('div');
        const style = top ? config.headerStyle : config.footerStyle;
        bar.style.cssText = [
            `position:absolute`,
            top ? `top:0` : `bottom:0`,
            `left:${targetL}px`,
            `width:${Math.max(0, pageWidthPx - targetL - targetR)}px`,
            `height:${top ? mTop : mBottom}px`,
            `display:flex`,
            `align-items:center`,
            `justify-content:${align}`,
            `font-family:${style?.fontFamily || 'serif'}`,
            `font-size:${style?.fontSize || 8}pt`,
            `color:${style?.color || textColor}`,
            // M20-1 (2026-11-14): a fejléc/lábléc DŐLT/KÖVÉR/ALÁHÚZOTT beállításai
            // eddig ELVESZTEK a PDF/PNG exportban (a szerkesztőben dölt, a
            // belívben álló betűk jelentek meg — a felhasználó jelzése).
            // A TextEditor header/footer overlay-ével azonos stílusátvitel.
            `font-style:${style?.isItalic ? 'italic' : 'normal'}`,
            `font-weight:${style?.isBold ? 'bold' : 'normal'}`,
            `text-decoration:${style?.isUnderline ? 'underline' : 'none'}`,
            // B7 (2026-11-07): az ÁTLÁTSZÓ háttér szándékos — az oldal-div
            // háttere már a papírszín, a sávnak nincs mit letakarnia. A korábbi
            // opak papírszín-háttér ELTAKARTA a tördelőmotor ±2px-es tűréssel
            // (TOL) az alsó margóba lógó utolsó sort → „levágott betű” hatás
            // a fotó módban és a PDF-ben.
            `background:transparent`,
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

// ══════════════════════════════════════════════════════════════════════
// M7 (2026-11-12): AUTO-ELVÁLASZTÁS MEGŐRZÉSE A RÖGZÍTÉSBEN
// ──────────────────────────────────────────────────────────────────────
// A html2canvas a szöveget a DOM-ból kiolvasott TARTALOM alapján festi Range-
// rectekkel. A CSS `hyphens: auto` kötőjele viszont FESTÉSI szintű: NINCS benne
// a szövegtartalomban, ezért a html2canvas SOHA nem rajzolja meg — az élő
// böngésző „könyv-” kötőjelű sorát a PDF-ben kötőjel nélküli „könyv” mutatta,
// a következő sor elején pedig egy karakternyi csúszás/lyuk keletkezett (a
// festett, de szövegben nem létező kötőjel szélessége).
//
// MEGOLDÁS: a tördelt, ÉLŐ wrapperből KIOLVASSUK a böngésző tényleges
// elválasztási pontjait (minden szóhatáron átnyúló sortörés = auto-elválasztás),
// majd az oldal-klónban VALÓDI '-' karaktert szúrunk be pontosan ezeken a
// helyeken, és a klón CSS-elválasztását `manual`-ra állítjuk. A klón így a
// mért layouttal GLYFH-RA azonos sorokat tördel (a beillesztett kötőjel ugyanolyan
// széles, mint a festett volt), a kötőjel pedig a szöveg részeként MEGJELENI.
// Az élő wrapper érintetlen marad (auto) — a mérés/belív nem változik.
// ══════════════════════════════════════════════════════════════════════

export interface HyphenPoint {
    /** A szöveg-csomóponthoz vezető út (child-indexek, a wrapper gyökerétől). */
    path: number[];
    /** Karakter-offset a csomópontban: ide kerül a látható '-' (a következő sor első betűje ELÉ). */
    offset: number;
    /** true: a törés ELŐTTI karakter U+00AD (soft hyphen) → ezt valódi '-'-re cseréljük. */
    replaceShy?: boolean;
}

/** Child-index út a gyökértől a megadott csomópontig (klónban azonos útvonal). */
function textNodePath(root: Node, node: Node): number[] {
    const path: number[] = [];
    let cur: Node | null = node;
    while (cur && cur.parentNode && cur.parentNode !== root) {
        const parent = cur.parentNode;
        let idx = 0;
        let sib = parent.firstChild;
        while (sib && sib !== cur) { idx++; sib = sib.nextSibling; }
        path.unshift(idx);
        cur = parent;
    }
    if (cur && cur.parentNode === root) {
        let idx = 0;
        let sib = root.firstChild;
        while (sib && sib !== cur) { idx++; sib = sib.nextSibling; }
        path.unshift(idx);
    }
    return path;
}

/**
 * Végigjárja az ELTÖRDELT, auto-elválasztásos wrapper minden szöveg-csomópontját,
 * és visszaadja azokat a pontokat, ahol a böngésző egy SZÓT osztott két sorra
 * (= auto-elválasztás; a szóköznél/írásjelnél lévő törések nem azok).
 * Csak olvas — a layoutot nem változtatja meg.
 */
export function collectHyphenationPoints(wrapper: HTMLElement): HyphenPoint[] {
    const points: HyphenPoint[] = [];
    try {
        const cs = getComputedStyle(wrapper);
        const hyph = String((cs as any).hyphens || (cs as any).webkitHyphens || 'manual');
        if (hyph !== 'auto') return points;
        // break-all (lineBreakStrictness 0–29%) esetén a böngésző bárhol, kötőjel
        // NÉLKÜL töri a szavakat — a szerkesztőben sem látszik kötőjel, itt tehát
        // nem szúrhatunk be hamisat. Ilyen konfignál nincs beavatkozás.
        if ((cs.wordBreak || '') === 'break-all') return points;

        const isWordChar = (ch: string) => !!ch && /[\p{L}\p{N}]/u.test(ch);

        // break-word vésztörés kiszűréséhez: a szó önmagában szélesebb-e, mint a hasáb
        const measureCanvas = document.createElement('canvas');
        const mctx = measureCanvas.getContext('2d');

        const walker = document.createTreeWalker(wrapper, NodeFilter.SHOW_TEXT, {
            acceptNode: (n) => {
                const p = n.parentElement;
                if (!p) return NodeFilter.FILTER_REJECT;
                const tag = p.tagName;
                if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'TEXTAREA') return NodeFilter.FILTER_REJECT;
                return (n.nodeValue && n.nodeValue.trim().length > 1) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
            }
        });

        let tn: Text | null;
        while ((tn = walker.nextNode() as Text | null)) {
            const text = tn.nodeValue || '';
            const full = document.createRange();
            full.selectNodeContents(tn);
            const rects = full.getClientRects();
            if (!rects || rects.length < 2) continue;

            // sor-tetők (egy sorhoz több rect is tartozhat — inline elemek)
            const lineTops: number[] = [];
            for (let r = 0; r < rects.length; r++) {
                const top = rects[r].top;
                if (lineTops.length === 0 || top - lineTops[lineTops.length - 1] > 2) lineTops.push(top);
            }
            if (lineTops.length < 2) continue;

            const charTop = (i: number): number => {
                const r = document.createRange();
                r.setStart(tn!, i);
                r.setEnd(tn!, i + 1);
                return r.getBoundingClientRect().top;
            };
            // Az első karakter indexe, ami a k-adik sorra esik (bináris keresés —
            // a karakter-tetők a szöveg mentén monoton nőnek)
            const boundaryOf = (k: number): number => {
                const target = lineTops[k];
                if (charTop(text.length - 1) < target - 2) return -1;
                let lo = 0, hi = text.length - 1;
                while (lo < hi) {
                    const mid = (lo + hi) >> 1;
                    if (charTop(mid) >= target - 2) hi = mid; else lo = mid + 1;
                }
                return lo;
            };

            const parentEl = tn.parentElement || wrapper;
            const st = getComputedStyle(parentEl);
            const colW = parentEl.clientWidth || wrapper.clientWidth;
            if (mctx) mctx.font = `${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;

            for (let k = 1; k < lineTops.length; k++) {
                const b = boundaryOf(k);
                if (b <= 0) continue;
                const prev = text[b - 1];
                const next = text[b];
                if (prev === '\u00AD') {
                    // soft-hyphen törés: a festett kötőjel a rögzítésben nem jelenne meg → valódi '-' cseréljük
                    points.push({ path: textNodePath(wrapper, tn), offset: b - 1, replaceShy: true });
                    continue;
                }
                if (!isWordChar(prev) || !isWordChar(next)) continue;       // szóköz/írásjel — nem elválasztás
                if (prev === '-' || prev === '\u2010' || prev === '\u2011') continue; // már van kötőjel a sor végén
                // break-word vésztörés (a szó nagyobb, mint az egész hasáb): a szerkesztő
                // SEM rajzolt rá kötőjelet → kihagyjuk, hogy a PDF se mutasson hamisat
                if (mctx) {
                    let ws = b - 1;
                    while (ws > 0 && isWordChar(text[ws - 1])) ws--;
                    let we = b;
                    while (we < text.length && isWordChar(text[we])) we++;
                    const word = text.slice(ws, we);
                    if (word.length > 1 && mctx.measureText(word).width > colW + 1) continue;
                }
                points.push({ path: textNodePath(wrapper, tn), offset: b });
            }
        }
    } catch { /* hiba esetén üres lista — a rögzítés a régi módon fut tovább */ }
    return points;
}

/**
 * A collectHyphenationPoints pontjainak bevitele egy wrapper-KLÓNBA: a megadott
 * szöveg-csomópontokba valódi '-' kerül a törési pontokra (U+00AD pedig '-'-re
 * cserélődik), és a klón CSS-elválasztása manual-ra áll — így a klónt újratorgáló
 * html2canvas pontosan a mért sorokat kapja, a kötőjelekkel EGYÜTT.
 */
export function applyHyphenationPoints(clone: HTMLElement, points: HyphenPoint[]): void {
    if (!points || points.length === 0) return;
    try {
        const byNode = new Map<string, HyphenPoint[]>();
        for (const p of points) {
            const key = p.path.join(',');
            const list = byNode.get(key);
            if (list) list.push(p); else byNode.set(key, [p]);
        }
        byNode.forEach(group => {
            let node: Node | null = clone;
            for (const idx of group[0].path) {
                if (!node || node.nodeType !== Node.ELEMENT_NODE) { node = null; break; }
                node = node.childNodes[idx] || null;
            }
            if (!node || node.nodeType !== Node.TEXT_NODE) return;
            const tn = node as Text;
            // csökkenő offset — a korábbi pozíciók érvényesek maradnak
            group.sort((a, b) => b.offset - a.offset);
            for (const p of group) {
                try {
                    if (p.replaceShy) tn.deleteData(p.offset, 1);
                    tn.insertData(p.offset, '-');
                } catch { /* egy pont hibája nem állítja le az egészet */ }
            }
        });
        // A klón auto-elválasztása KI: a törések a beillesztett valódi kötőjeleknél
        // és a szóközöknél jönnek létre — pontosan ott, ahol a mért layout.
        // (Az index.css .hyphenate szabálya !important → inline important kell.)
        clone.style.setProperty('hyphens', 'manual', 'important');
        clone.style.setProperty('-webkit-hyphens', 'manual', 'important');
    } catch { /* klón marad változatlanul — korábbi viselkedés */ }
}

// ══════════════════════════════════════════════════════════════════════
// H5 (2026-11-08): TARTALOMJEGYZÉK-OLDAL — a PDF és az Apple Books (FXL)
// export közösen használja. KULCS-DIZÁJN: a tartalomjegyzék NEM a tördelt
// tartalom része, hanem KÜLÖN EXTRA oldal a tartalom ELŐTT — így a
// tartalomoldalakon sütött oldalszámok pontosan a belívvel maradnak
// (PAGE-[001] = első tartalomoldal), és a jegyzék a NYOMTATOTT számokra
// hivatkozik (a láblécben látottakkal egyezően).
// M7 (2026-11-12): ha a tartalom SZEREPelt in-flow .story-toc-container-t
// tartalmaz (a TOC menüben generált jegyzék, a felhasználó által választott
// helyen — elején vagy „szöveg után” a végén), az a tördelt lapok része, és
// a külön jegyzék-oldal DUPLIKÁCIÓ + rossz hely lenne — ilyenkor az extra
// oldal ELKIMARAD (a belívvel betűre azonos megjelenésért).
// ══════════════════════════════════════════════════════════════════════

export interface TocEntry {
    /** Fejezetcím (soft-hyphen nélkül) */
    label: string;
    /** 0-alapú FIZIKAI oldalszám a tördelt tartalomban */
    pageIndex: number;
}

/**
 * A már ELTÖRDELT wrapperben megkeresi a h1–h6 címsorokat, és kiszámolja,
 * melyik fizikai oldalra estek (offsetTop / oldal-ciklusmagasság — ugyanaz
 * a képlet, mint a buildPageNode oldalkivágása). A nyomtatott oldalszám a
 * startPageNumber + fizikai index (a lábléccel azonos képlet).
 *
 * M7 (2026-11-12): (a) a címkészlet h1–h6-ra bővült — ugyanaz, amit a
 * szerkesztő TOC-generátora címsorként kezel (a felhasználó fejezetei gyakran
 * h3-asak); (b) a .story-toc-container BELSŐ címsorai (a generált jegyzék
 * „Tartalomjegyzék" címe) és a .story-template-container dekoráció-címsorai
 * (T4) NEM kerülhetnek a jegyzékbe.
 */
export function collectHeadingPages(
    wrapper: HTMLElement,
    cycleHeight: number,
    startPageNumber: number,
    maxPages: number
): TocEntry[] {
    const entries: TocEntry[] = [];
    try {
        wrapper.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(h => {
            if (h.closest('.story-toc-container') || h.closest('.story-template-container')) return;
            const label = (h.textContent || '')
                .replace(/\u00AD/g, '')   // soft-hyphen maradványok törlése
                .replace(/\u2060/g, '')   // M8: gondolatjel-ragasztás maradvány törlése
                .replace(/\s+/g, ' ')
                .trim();
            if (!label) return;
            const top = (h as HTMLElement).offsetTop;
            if (!isFinite(top)) return;
            const pageIndex = Math.max(0, Math.min(maxPages - 1, Math.floor(top / cycleHeight)));
            const prev = entries[entries.length - 1];
            // ugyanazon oldalon több címsor: csak az első (a fejezet kezdete)
            if (prev && prev.pageIndex === pageIndex) return;
            entries.push({ label, pageIndex });
        });
    } catch { /* hiba esetén üres jegyzék — az export jelzés nélkül folytatódik */ }
    return entries;
}

/**
 * Megépíti a tartalomjegyzék-oldal DOM-ját (a buildPageNode-hez hasonló
 * méretű oldal-div, papírszínnel), pontozott sorkövetőkkel és a könyv
 * oldalszám-stílusában formázott számokkal (pl. futuristic: PAGE-[003]).
 */
export function buildTocPageNode(opts: {
    dims: LayoutDimensions;
    config: BookConfiguration;
    entries: TocEntry[];
    paperColor: string;
    textColor: string;
}): HTMLDivElement {
    const { dims, config, entries, paperColor, textColor } = opts;
    const page = document.createElement('div');
    page.style.cssText = `position:absolute; top:0; left:0; width:${dims.pageWidthPx}px; height:${dims.pageHeightPx}px; overflow:hidden; background:${paperColor};`;
    page.style.setProperty('--editor-text-color', textColor);

    const startNum = config.startPageNumber || 1;
    // Tartalom-margók (első oldal — gutter balra, mint a tartalom első oldalán)
    const padL = dims.mLeft + dims.gutter;
    const padR = dims.mRight;
    const padT = dims.mTop;
    const padB = dims.mBottom;

    const fontFamily = config.fontFamily || 'Times New Roman';
    const fontSize = config.fontSize || 12;

    const inner = document.createElement('div');
    inner.style.cssText = [
        `position:absolute`,
        `top:${padT}px`, `bottom:${padB}px`, `left:${padL}px`, `right:${padR}px`,
        `display:flex`, `flex-direction:column`,
        `font-family:${fontFamily}`, `font-size:${fontSize}pt`,
        `color:${textColor}`
    ].join(';') + ';';

    const title = document.createElement('h2');
    title.style.cssText = 'text-align:center; font-weight:bold; margin:0 0 1.2em 0; font-size:1.5em;';
    title.textContent = 'Tartalomjegyzék';
    inner.appendChild(title);

    entries.forEach(e => {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex; align-items:baseline; gap:8px; margin:0.55em 0; font-size:0.95em;';
        const label = document.createElement('span');
        label.style.cssText = 'white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:75%;';
        label.textContent = e.label;
        const leader = document.createElement('span');
        leader.style.cssText = 'flex:1; border-bottom:1px dotted currentColor; opacity:0.45; transform:translateY(-0.25em); min-width:2em;';
        const num = document.createElement('span');
        num.style.cssText = 'white-space:nowrap;';
        num.textContent = formatPageNumber(startNum + e.pageIndex, config.pageNumberStyle);
        row.appendChild(label); row.appendChild(leader); row.appendChild(num);
        inner.appendChild(row);
    });

    page.appendChild(inner);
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
 * Egy már felépített oldal-DOM rögzítése PNG data-URL-ként.
 *
 * Task B6 (2026-11-07) — a felhasználó javaslata („valós méretben készíteni a
 * fotókat, a belívben pedig zsugorítani”):
 *   1. Az oldal-DOM-ot az ÉLŐ dokumentumba akasztjuk (képernyőn kívül,
 *      position:absolute; left:-10000px), így a böngésző a szerkesztővel
 *      AZONOS globális CSS-sel és VALÓDI betűtípusaival tördeli — nincs
 *      második tördelési kontextus, ami elcsúsztathatná a sorokat.
 *   2. A html2canvas az ÉLŐ layout pixelpozícióit festi vászonra (a saját
 *      iframe-klónjában a böngésző végzi a mérést, a festés a fő dokumentum
 *      betűtípusaival történik) — a natív belív-oldallal 1:1.
 *   3. A belív a kész PNG-t a megszokott módon zsugorítja (SVG viewBox).
 *
 * Vésztartalék: ha a html2canvas valamiért nem elérhető/meghibásodik, a régi
 * SVG foreignObject-es útvonal (captureNodeViaSvg) fut le — jobb egy közel
 * jó fotó, mint üres oldal/PDF-lap.
 */
export interface CaptureImageOptions {
    /** Képformátum a rögzítéshez — alap 'png' (veszteségmentes). */
    imageFormat?: 'png' | 'jpeg';
    /** JPEG minőség 0.5–0.95 — csak imageFormat='jpeg' esetén él. */
    jpegQuality?: number;
    /** html2canvas időkorlát (ms) — alap 60000. */
    timeoutMs?: number;
    /**
     * Ha true, hiba/timeout esetén NEM próbálja az SVG-tartalékot (amely a
     * FontFace-betűtípusok miatt levágott betűket okozhat), hanem null-t ad.
     * A fotó-előnézet így a natív (helyes) renderelésnél marad.
     */
    noSvgFallback?: boolean;
}

// ─── 2. kör (2026-12-12): IZOLÁLT RÖGZÍTŐ KERET ─────────────────────────────
// MIÉRT: a html2canvas a node tulajdonos dokumentumát klónozza. Ha a node az
// ÉLŐ app-dokumentumban van, minden oldal-fotó a TELJES alkalmazás-DOM-ot
// (szerkesztő, előnézetek, minden stíluslap) újraértelmezi — mért érték: ~5,3 s
// oldalanként egy 100×50 px-es dobozra is. Ugyanez a rögzítés egy külön,
// azonos eredetű, CSAK a szükséges stíluslapokat tartalmazó iframe-ben: ~90 ms.
// A fotó előnézet így nem fagyasztja a böngészőt, és a nyomdai PDF is gyorsul.
interface IsolatedFrame {
    iframe: HTMLIFrameElement;
    doc: Document;
    dispose: () => void;
}

let framePromise: Promise<IsolatedFrame | null> | null = null;
let frameSignature = '';
/** A keret egyszerre csak egy rögzítést szolgálhat ki — sorba állítjuk. */
let captureChain: Promise<unknown> = Promise.resolve();

function currentStyleSignature(): string {
    const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
        .map(l => (l as HTMLLinkElement).href).join('|');
    const styleCount = document.querySelectorAll('style').length;
    return `${links}#${styleCount}`;
}

function waitForFrameStyles(doc: Document, iframe: HTMLIFrameElement): Promise<void> {
    return new Promise<void>(resolve => {
        let settled = false;
        const finish = () => { if (!settled) { settled = true; resolve(); } };
        const links = Array.from(doc.querySelectorAll('link[rel="stylesheet"]')) as HTMLLinkElement[];
        let remaining = links.length;
        if (remaining === 0) return finish();
        const step = () => { if (--remaining <= 0) finish(); };
        links.forEach(l => {
            // A cache-elt stíluslap néha a listener előtt betöltődik — a
            // sheet megléte is elfogadható jel.
            if ((l as any).sheet) { step(); return; }
            l.addEventListener('load', step);
            l.addEventListener('error', step);
        });
        iframe.addEventListener('load', finish);
        setTimeout(finish, 4000);
    });
}

async function createIsolatedFrame(): Promise<IsolatedFrame | null> {
    try {
        const iframe = document.createElement('iframe');
        iframe.setAttribute('aria-hidden', 'true');
        iframe.setAttribute('tabindex', '-1');
        iframe.style.cssText = `position:fixed; left:-10000px; top:0; width:${Math.max(320, window.innerWidth)}px; height:${Math.max(480, window.innerHeight)}px; border:0; opacity:0; pointer-events:none;`;
        document.body.appendChild(iframe);

        const doc = iframe.contentDocument;
        if (!doc) { iframe.remove(); return null; }
        doc.open();
        doc.write('<!doctype html><html><head></head><body></body></html>');
        doc.close();

        // Relatív URL-ek (pl. CSS-ből hivatkozott kép) ugyanoda mutassanak,
        // mint az élő appban.
        const base = doc.createElement('base');
        base.href = document.baseURI;
        doc.head.appendChild(base);

        // Ugyanazok a stíluslapok, mint az élő appban (a Vite build assetjei is),
        // plusz a dokumentumba injektált <style> elemek (pl. egyedi betűtípusok
        // @font-face tükre, data: URL-lel) — így a tördelés és a betűk 1:1.
        for (const link of Array.from(document.querySelectorAll('link[rel="stylesheet"]'))) {
            const href = (link as HTMLLinkElement).href;
            if (!href) continue;
            const l = doc.createElement('link');
            l.rel = 'stylesheet';
            l.href = href;
            doc.head.appendChild(l);
        }
        for (const style of Array.from(document.querySelectorAll('style'))) {
            const st = doc.createElement('style');
            st.textContent = style.textContent || '';
            doc.head.appendChild(st);
        }

        await waitForFrameStyles(doc, iframe);
        frameSignature = currentStyleSignature();
        return { iframe, doc, dispose: () => { try { iframe.remove(); } catch { /* már eltávolítva */ } } };
    } catch {
        return null;
    }
}

async function getIsolatedFrame(): Promise<IsolatedFrame | null> {
    const signature = currentStyleSignature();
    if (framePromise && frameSignature === signature) {
        const existing = await framePromise.catch(() => null);
        if (existing && existing.iframe.isConnected) return existing;
        framePromise = null;
    }
    frameSignature = signature;
    framePromise = createIsolatedFrame();
    return framePromise.catch(() => null);
}

/**
 * Rögzítés az izolált keretben. A keret használata soros: két egyidejű
 * rögzítés nem osztozhat ugyanazon a DOM-on.
 */
function withIsolatedFrame<T>(fn: (doc: Document) => Promise<T>): Promise<T | null> {
    const run = captureChain.then(async () => {
        const frame = await getIsolatedFrame();
        if (!frame) return null;
        return fn(frame.doc);
    });
    // A lánc ne szakadjon meg egy hibától.
    captureChain = run.catch(() => null);
    return run.catch(() => null);
}

export async function captureNode(node: HTMLElement, width: number, height: number, scale: number, cache?: Map<string, string>, imageOpts?: CaptureImageOptions): Promise<string | null> {
    // A html2canvas csomagból (bundle) töltődik — a CDN <script> már nem kell.
    if (typeof html2canvas !== 'function') {
        return captureNodeViaSvg(node, width, height, scale, cache);
    }
    try {
        await inlineImages(node, cache);

        // 1) IZOLÁLT keret: csak a stíluslapok + ez az oldal van a dokumentumban,
        //    így a html2canvas nem klónozza az egész alkalmazást.
        const isolated = await withIsolatedFrame(async (doc) => {
            const host = doc.createElement('div');
            host.setAttribute('data-sa-capture-host', '');
            host.style.cssText = `position:absolute; top:0; left:0; width:${Math.round(width)}px; height:${Math.round(height)}px; overflow:hidden;`;
            const imported = doc.adoptNode(node) as HTMLElement;
            host.appendChild(imported);
            doc.body.appendChild(host);
            try {
                // FONTOS: a rejtett (képernyőn kívüli) iframe requestAnimationFrame-je
                // a Chromiumban ~1 Hz-re throttle-olt — korábban ez oldalanként
                // ~1 másodpercet várt hiába. A layoutot kényszerített méréssel
                // frissítjük (a html2canvas úgyis kényszeríti a sajátját).
                void imported.offsetHeight;
                await new Promise<void>(res => setTimeout(res, 0));
                try {
                    await Promise.race([
                        (doc as any).fonts?.ready ?? Promise.resolve(),
                        new Promise<void>(res => setTimeout(res, 3000))
                    ]);
                } catch { /* nem végzetes */ }

                let bg = '#ffffff';
                try {
                    const view = doc.defaultView;
                    const c = view ? view.getComputedStyle(imported).backgroundColor : '';
                    if (c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)') bg = c;
                } catch { /* marad a fehér */ }

                const canvas = await Promise.race([
                    html2canvas(imported, {
                        width: Math.round(width),
                        height: Math.round(height),
                        scale,
                        backgroundColor: bg,
                        useCORS: true,
                        allowTaint: false,
                        imageTimeout: 15000,
                        logging: false,
                    }),
                    new Promise<never>((_, reject) =>
                        setTimeout(() => reject(new Error('H2C_TIMEOUT')), imageOpts?.timeoutMs ?? 60000))
                ]);
                // M14: opcionális JPEG-tömörítés (nagy PDF-ek mérete).
                if (imageOpts?.imageFormat === 'jpeg') {
                    const q = Math.max(0.5, Math.min(0.95, imageOpts.jpegQuality ?? 0.85));
                    return canvas.toDataURL('image/jpeg', q);
                }
                return canvas.toDataURL('image/png');
            } finally {
                if (imported.parentNode === host) host.removeChild(imported);
                host.remove();
            }
        });
        if (isolated) return isolated;
        // Ha az izolált keret nem jött létre (pl. blob/data: dokumentum),
        // a korábbi, élő DOM-os út fut tovább — viselkedés változatlan.
        return await captureNodeInLiveDocument(node, width, height, scale, imageOpts);
    } catch (e) {
        console.error('captureNode (élő DOM, html2canvas) hiba — SVG tartalék útvonal:', e);
        if (imageOpts?.noSvgFallback) return null;
        return captureNodeViaSvg(node, width, height, scale, cache);
    }
}

/** Korábbi viselkedés: rögzítés az ÉLŐ app-dokumentumban (tartalék út). */
async function captureNodeInLiveDocument(node: HTMLElement, width: number, height: number, scale: number, imageOpts?: CaptureImageOptions): Promise<string | null> {
    const host = document.createElement('div');
    host.setAttribute('data-sa-capture-host', '');
    host.style.cssText = `position:absolute; top:0; left:-10000px; width:${Math.round(width)}px; height:${Math.round(height)}px; overflow:hidden; pointer-events:none;`;
    host.appendChild(node);
    document.body.appendChild(host);
    try {
        // 2) Egy rajzolási kör + betűtípusok biztos betöltése — csak ezután
        //    mér/fest a html2canvas, így a sormagasságok véglegesek.
        await new Promise<void>(res => requestAnimationFrame(() => requestAnimationFrame(() => res())));
        try { if ((document as any).fonts?.ready) await (document as any).fonts.ready; } catch { /* nem végzetes */ }

        // A node saját papírszíne opak alapként (sötét papírnál is helyes)
        let bg = '#ffffff';
        try {
            const c = getComputedStyle(node).backgroundColor;
            if (c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)') bg = c;
        } catch { /* marad a fehér */ }

        // 3) Valós méretű rögzítés: a canvas scale-szeres felbontású
        //    (előnézet: 2×, nyomdai PDF: dpi szerint), a belív/PDF
        //    zsugorítja a megjelenítési méretre.
        //
        //    B7 (2026-11-07): IDŐHATÁR a html2canvas köré. A klón-iframe
        //    a <head> stíluslapjait is bemásolja — ha a Google-Fonts
        //    <link> lassú vagy elérhetetlen (offline/proxy/tűzfal), a
        //    documentClone.fonts.ready órákig is elnyúlhat, és a fotó/
        //    PDF generálás BERAGAD. 60 mp után áttérünk az SVG-tartalékra
        //    — jobb egy közel jó fotó, mint örök homokóra.
        const canvas = await Promise.race([
            html2canvas(node, {
                width: Math.round(width),
                height: Math.round(height),
                scale,
                backgroundColor: bg,
                useCORS: true,
                allowTaint: false,
                imageTimeout: 15000,
                logging: false,
            }),
            new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('H2C_TIMEOUT')), imageOpts?.timeoutMs ?? 60000))
        ]);
        // M14: opcionális JPEG-tömörítés — a „nagy PDF” (100+ MB)
        // problémára. Alapértelmezés továbbra is PNG (veszteségmentes);
        // a hívó kérhet JPEG-t minőségi beállítással.
        if (imageOpts?.imageFormat === 'jpeg') {
            const q = Math.max(0.5, Math.min(0.95, imageOpts.jpegQuality ?? 0.85));
            return canvas.toDataURL('image/jpeg', q);
        }
        return canvas.toDataURL('image/png');
    } finally {
        if (node.parentNode === host) host.removeChild(node);
        host.remove();
    }
}

/**
 * RÉGI, SVG <foreignObject>-es rögzítés — már csak VÉSZTARTALÉK (Task B6).
 * Ismert hiánya: a képkontextusban újratördelt klón részleges CSS-tükörrel
 * él, és a FontFace API-val regisztrált betűtípusok ott nem tölthetők be —
 * ez okozta a levágott betűket a fotó módban és a nyomdai PDF-ben.
 */
async function captureNodeViaSvg(node: HTMLElement, width: number, height: number, scale: number, cache?: Map<string, string>): Promise<string | null> {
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
