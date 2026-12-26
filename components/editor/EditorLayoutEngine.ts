import { GAP_SIZE } from '../EditorConstants';
// M12 (2026-11-13): magyar szótagoló szóelválasztó + NBSP-blob normalizáló
import { applyForcedHyphenation, normalizeWordGlueNbsp } from './hungarianHyphenation';

// Hungarian digraphs (single letters made of two characters).
// When hyphenating Hungarian text, these must never be split.
const HUNGARIAN_DIGRAPHS_LOWER = ['cs', 'dz', 'gy', 'ly', 'ny', 'sz', 'ty', 'zs'];
const HUNGARIAN_TRIGRAPH_LOWER = 'dzs';

// Utility to check if a split position falls inside any Hungarian digraph or trigraph.
const isInsideHungarianUnit = (text: string, position: number): boolean => {
  // Reuse existing digraph check
  if (isInsideHungarianDigraph(text, position)) return true;
  // Check trigraph separately (covers dzs)
  const lower = text.toLowerCase();
  // Split could be before, inside, or after the three-char unit
  if (position >= 2 && lower.substring(position - 2, position + 1) === HUNGARIAN_TRIGRAPH_LOWER) return true;
  if (position >= 1 && position + 2 <= lower.length && lower.substring(position - 1, position + 2) === HUNGARIAN_TRIGRAPH_LOWER) return true;
  return false;
};

const isInsideHungarianDigraph = (text: string, position: number): boolean => {
    if (position <= 0 || position >= text.length) return false;
    const lower = text.toLowerCase();
    // Check if the pair starting at position-1 is a digraph
    if (position + 1 <= text.length) {
        if (HUNGARIAN_DIGRAPHS_LOWER.includes(lower.substring(position - 1, position + 1))) {
            return true;
        }
    }
    // Check trigraph: the split could cut between any two of the three chars
    if (position >= 2 && lower.substring(position - 2, position + 1) === HUNGARIAN_TRIGRAPH_LOWER) return true;
    if (position >= 1 && position + 2 <= text.length && lower.substring(position - 1, position + 2) === HUNGARIAN_TRIGRAPH_LOWER) return true;
    return false;
};

export interface LayoutDimensions {
    pageWidthPx: number;
    pageHeightPx: number;
    mTop: number;
    mBottom: number;
    mLeft: number;
    mRight: number;
    gutter: number;
    mirrorMargins: boolean;
    startPageNumber: number;
    blankFirstPage: boolean;
    columns?: number;
    columnGapMm?: number;
    hyphenation?: boolean;
    // M12 (2026-11-13): kényszerített szóelválasztás erőssége (csúszka 0–100,
    // 0 = kikapcsolva — csak a böngésző szótára). A motor a magyar szótagolási
    // szabályok szerint lágy kötőjeleket (U+00AD) injektál minden szabályos
    // töréspontba; a böngésző ezeket a saját szótárával együtt használja.
    hyphenationForce?: number;
    smartBreaks?: boolean;
    pageBreakStrictness?: number;
    lineBreakStrictness?: number;
    indentFirstLine?: boolean;
    // K1 (2026-11-08): könyv-csomag — fejezetújrakezdés (H1 mindig új oldalon)
    chapterNewPage?: boolean;
}

// ═══════════════════════════════════════════════════════════════════
// BELÍV-JAVÍTÁS (Task B2, 2026-11-06) — EGYETLEN KEREKÍTETT RÁCS
// ---------------------------------------------------------------------
// A hiba gyökere: a motor belül Math.round()-ol (pageH=794), de a dims
// konstruktorok (TextEditor, BookBinderPreview, mediaExport) TÖRTES
// értékeket adtak tovább (A5: 210mm×3.7795 = 793.70 px). A belív/PDF
// kivágási ablakai a TÖRTES cycleHeight-tel (873.70) tolták a flow-t,
// miközben a tartalom a KEREKÍTETT rácsra (874) került → oldalanként
// ~0.3 px csúszás → a 10+. oldalon a sorok fele az alsó margó alá
// csúszott és a kivágás félbevágta a betűket.
//
// EZ a függvény az EGYETLEN hely, ahol a mm→px átváltást kerekítjük.
// MINDEN dims-konstruktornak (szerkesztő, belív előnézet, PDF/fotó
// export) ezen keresztül KELL legyártania a dims objektumot — így a
// szerkesztő, a belív és a nyomdai PDF PONTOSAN ugyanazon az egész-
// pixeles rácson ül, oldalankénti drift nélkül. (WYSIWYG garancia.)
// ═══════════════════════════════════════════════════════════════════
export const roundLayoutDimensions = (d: LayoutDimensions): LayoutDimensions => ({
    ...d,
    pageWidthPx: Math.round(d.pageWidthPx),
    pageHeightPx: Math.round(d.pageHeightPx),
    mTop: Math.round(d.mTop),
    mBottom: Math.round(d.mBottom),
    mLeft: Math.round(d.mLeft),
    mRight: Math.round(d.mRight),
    gutter: Math.round(d.gutter),
});

export interface HorizontalTextBounds {
    left: number;
    right: number;
    width: number;
}

/**
 * The blue guide / printable text column for one physical page.
 * Odd pages put the gutter on the left; even mirrored pages put it on the
 * right. Without mirroring the gutter always stays on the left.
 */
export const getHorizontalTextBounds = (
    dims: LayoutDimensions,
    pageIndex: number
): HorizontalTextBounds => {
    const pageWidth = Math.round(dims.pageWidthPx);
    const mLeft = Math.round(dims.mLeft);
    const mRight = Math.round(dims.mRight);
    const gutter = Math.round(dims.gutter);
    const absolutePage = dims.startPageNumber + Math.max(0, pageIndex);
    const isEven = absolutePage % 2 === 0;
    const left = dims.mirrorMargins && isEven ? mRight : mLeft + gutter;
    const right = pageWidth - (dims.mirrorMargins && isEven ? mLeft + gutter : mRight);
    return { left, right, width: Math.max(0, right - left) };
};

/**
 * Final horizontal wall. Vertical pagination alone cannot guarantee the
 * blue guide: a late vertical push can move a block to the opposite mirrored
 * page, and nested formatted content can carry margins/transforms/widths
 * that the direct-child clamp never sees. Crossing the guide is not the
 * only failure either: Gemini formatting was seen shifted INSIDE the guide
 * as a narrower column starting far right of the exact left edge, which a
 * crossing-only clamp leaves untouched. This pass therefore runs after all
 * vertical corrections and normalizes every direct block to the exact left
 * edge and exact column width of its final page (differential mirror
 * margins, width:auto, no padding/transform/position/float), and does the
 * same for nested column blocks that deviate from that exact geometry.
 * Template/TOC internals keep their deliberate grids; their direct wrapper
 * is still held to the exact column. Multi-column mode keeps the old
 * crossing-only behaviour, because there a block legitimately occupies
 * one column instead of the full text width.
 */
export const enforceHorizontalTextWall = (
    contentEl: HTMLDivElement,
    dims: LayoutDimensions
): boolean => {
    let changed = false;
    const cycleHeight = Math.round(dims.pageHeightPx) + GAP_SIZE;
    const containerRect = contentEl.getBoundingClientRect();
    const scale = contentEl.offsetWidth > 0 && containerRect.width > 0
        ? containerRect.width / contentEl.offsetWidth
        : 1;
    const TOL = 2;

    const exactColumn = !(dims.columns && dims.columns > 1);
    // Deliberate indent layouts (screenplay/resume/author/note) keep their
    // own horizontal placement; only the crossing clamp applies to them.
    const hasDeliberateIndent = (el: HTMLElement) =>
        Array.from(el.classList).some(name =>
            name.startsWith('screenplay-') || name.startsWith('resume-') ||
            name === 'author' || name === 'note');

    const clampElement = (el: HTMLElement, bounds: HorizontalTextBounds, directChild: boolean) => {
        const before = el.style.cssText;
        el.style.boxSizing = 'border-box';
        el.style.minWidth = '0';
        el.style.maxWidth = directChild ? `${bounds.width}px` : '100%';
        el.style.overflowWrap = 'anywhere';
        if (!directChild) {
            el.style.marginLeft = '0';
            el.style.marginRight = '0';
            el.style.paddingLeft = '0';
            el.style.paddingRight = '0';
            // text-indent is typography (first-line indent), not column
            // geometry; it never shifts the block box, so it stays.
            el.style.transform = 'none';
            el.style.position = 'static';
            el.style.left = 'auto';
            el.style.right = 'auto';
            el.style.float = 'none';
            el.style.width = 'auto';
        }
        if (el.style.cssText !== before) changed = true;
    };

    // Exact left edge + exact column width for one direct block. The
    // container padding already sits at the symmetric pad (mirror) or at
    // mLeft+gutter/mRight (no mirror), so differential margins place the
    // block precisely on bounds.left and width:auto stretches it precisely
    // to bounds.right. Any AI-supplied width/padding/transform/position/
    // float that shifted or narrowed the column is removed, not merely
    // clamped when it crosses.
    const normalizeDirectChild = (child: HTMLElement, bounds: HorizontalTextBounds) => {
        const before = child.style.cssText;
        applyBlockMirrorMargin(child, dims, child.offsetTop);
        if (!dims.mirrorMargins && !hasDeliberateIndent(child)) {
            child.style.marginLeft = '0';
            child.style.marginRight = '0';
        }
        child.style.width = 'auto';
        if (!['UL', 'OL', 'BLOCKQUOTE'].includes(child.tagName)) {
            child.style.paddingLeft = '0';
            child.style.paddingRight = '0';
        }
        child.style.transform = 'none';
        child.style.position = 'static';
        child.style.left = 'auto';
        child.style.right = 'auto';
        child.style.float = 'none';
        clampElement(child, bounds, true);
        if (child.style.cssText !== before) changed = true;
    };

    (Array.from(contentEl.children) as HTMLElement[]).forEach(child => {
        if (child.offsetHeight === 0 && child.offsetWidth === 0) return;
        const pageIndex = Math.floor(child.offsetTop / cycleHeight);
        const bounds = getHorizontalTextBounds(dims, pageIndex);
        const directCrosses = child.offsetLeft < bounds.left - TOL ||
            child.offsetLeft + child.offsetWidth > bounds.right + TOL;
        const directDeviates = Math.abs(child.offsetLeft - bounds.left) > TOL ||
            Math.abs(child.offsetWidth - bounds.width) > TOL;
        const hasInlineGeometry = /(?:^|;)\s*(?:margin-(?:left|right)|padding-(?:left|right)|width|max-width|min-width|transform|position|left|right|float)\s*:/i.test(child.style.cssText);
        if (exactColumn && !hasDeliberateIndent(child) &&
            !['IMG', 'VIDEO', 'CANVAS', 'SVG', 'TABLE', 'FIGURE'].includes(child.tagName) &&
            (directCrosses || directDeviates || hasInlineGeometry)) {
            // Only normalize when geometry is actually wrong or explicitly
            // supplied inline. Clean blocks already on the guide stay untouched.
            normalizeDirectChild(child, bounds);
        } else if (directCrosses || (exactColumn && directDeviates &&
            !hasDeliberateIndent(child))) {
            normalizeDirectChild(child, bounds);
        }

        if (child.classList.contains('story-template-container') ||
            child.classList.contains('story-toc-container')) return;

        child.querySelectorAll('blockquote,ul,ol,li,table,pre,figure,img,video,svg,canvas,hr,div,p,h1,h2,h3,h4,h5,h6,section,article,header,footer,[style],[class]').forEach(node => {
            const el = node as HTMLElement;
            if (el.closest('.story-template-container, .story-toc-container')) return;
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 && rect.height === 0) return;
            const left = (rect.left - containerRect.left) / scale;
            const right = (rect.right - containerRect.left) / scale;
            const width = rect.width / scale;
            const crosses = left < bounds.left - TOL || right > bounds.right + TOL;
            // A nested column block (paragraph/div/heading inside a wrapper)
            // must sit on the exact left edge at the exact column width,
            // not merely somewhere inside the guide. Blocks inside lists,
            // quotes, tables, figures or pre keep their semantic indent.
            const isColumnBlock = exactColumn &&
                ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER'].includes(el.tagName) &&
                !el.closest('blockquote,ul,ol,table,figure,pre') &&
                !hasDeliberateIndent(el);
            const deviates = isColumnBlock &&
                (Math.abs(left - bounds.left) > TOL || Math.abs(width - bounds.width) > TOL);
            if (crosses || deviates) {
                clampElement(el, bounds, false);
                if (deviates) {
                    // The shift may live on a wrapper ancestor (padding or
                    // margin on the div around the paragraph); normalize
                    // every ancestor up to the direct child as well, or
                    // clamping the paragraph alone cannot move it back.
                    let ancestor = el.parentElement;
                    while (ancestor && ancestor !== child && ancestor !== contentEl) {
                        clampElement(ancestor as HTMLElement, bounds, false);
                        ancestor = ancestor.parentElement;
                    }
                }
            }
        });
    });
    return changed;
};

// Helper: Find the DOM text node and offset for a character position within an element
const findNodeAndOffset = (root: Node, target: number): { node: Node; offset: number } | null => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node, current = 0;
    while ((node = walker.nextNode())) {
        const len = node.textContent?.length || 0;
        if (current + len >= target) return { node, offset: target - current };
        current += len;
    }
    return null;
};

// Helper: Calculate and apply the mirror margin shift (marginLeft/marginRight)
// for a single block element based on its page position.
export const applyBlockMirrorMargin = (
    el: HTMLElement,
    dims: LayoutDimensions,
    targetOffsetTop?: number
) => {
    if (!dims.mirrorMargins) {
        el.style.marginLeft = '';
        el.style.marginRight = '';
        el.removeAttribute('data-layout-shift-l');
        el.removeAttribute('data-layout-shift-r');
        return;
    }
    const { mLeft, mRight, gutter, pageHeightPx } = dims;
    const symmetricPad = Math.round((mLeft + gutter + mRight) / 2);
    const cycleHeight = Math.round(pageHeightPx) + GAP_SIZE;

    let y = typeof targetOffsetTop === 'number' ? targetOffsetTop : el.offsetTop;
    if (y === 0 && el.previousElementSibling) {
        const prev = el.previousElementSibling as HTMLElement;
        y = prev.offsetTop + prev.offsetHeight;
    }

    const pageIndex = Math.floor(y / cycleHeight);
    const bounds = getHorizontalTextBounds(dims, pageIndex);
    const diffL = bounds.left - symmetricPad;
    const diffR = (Math.round(dims.pageWidthPx) - bounds.right) - symmetricPad;

    el.style.marginLeft = `${diffL}px`;
    el.style.marginRight = `${diffR}px`;
    el.setAttribute('data-layout-shift-l', `${diffL}`);
    el.setAttribute('data-layout-shift-r', `${diffR}`);
};

// Helper: Split a block element at a character position
const splitElementAt = (
    el: HTMLElement, 
    charPos: number,
    dims?: LayoutDimensions,
    targetOffsetTop?: number
): HTMLElement | null => {
    const pos = findNodeAndOffset(el, charPos);
    if (!pos) return null;

    const secondPart = el.cloneNode(false) as HTMLElement;
    secondPart.setAttribute('data-layout-split', 'true');
    secondPart.style.marginTop = '';
    secondPart.style.marginBottom = '';
    secondPart.style.textIndent = '0';
    if (dims) {
        applyBlockMirrorMargin(secondPart, dims, targetOffsetTop);
    } else {
        secondPart.style.marginLeft = '';
        secondPart.style.marginRight = '';
        secondPart.removeAttribute('data-layout-shift-l');
        secondPart.removeAttribute('data-layout-shift-r');
    }

    const extractRange = document.createRange();
    extractRange.setStart(pos.node, pos.offset);
    if (el.lastChild) {
        extractRange.setEndAfter(el.lastChild);
        const fragment = extractRange.extractContents();
        secondPart.appendChild(fragment);
    }

    el.after(secondPart);
    return secondPart;
};

// Compute the additional marginTop needed to move an element to a target position,
// accounting for CSS margin collapsing with the previous sibling's margin-bottom.
const computeRequiredMarginTop = (child: HTMLElement, desiredOffsetTop: number): number => {
    const prev = child.previousElementSibling as HTMLElement | null;
    const prevMB = prev ? (parseFloat(getComputedStyle(prev).marginBottom) || 0) : 0;
    const currentInlineMT = parseFloat(child.style.marginTop) || 0;
    
    // delta is the distance we need to move DOWN.
    const delta = desiredOffsetTop - child.offsetTop;
    if (Math.abs(delta) <= 1) return currentInlineMT; // Already at position
    
    // The current visual gap caused by margins is max(prevMB, currentInlineMT).
    // We want to increase this visual gap by 'delta'.
    // So the new visual gap should be max(prevMB, currentInlineMT) + delta.
    return Math.max(prevMB, currentInlineMT) + delta;
};

// Scan back to find the nearest word boundary that respects Hungarian typography.
// Priority: space > soft hyphen > explicit hyphen/dash, but NEVER split inside a digraph/trigraph.
const findWordBoundary = (text: string, splitPos: number): number => {
    if (splitPos <= 0) return 0;

    // Step 1: scan backwards for a natural break (space, soft hyphen, tab, newline)
    for (let i = splitPos; i > 0; i--) {
        const char = text[i - 1];
        if (char === ' ' || char === '\n' || char === '\t' || char === '\u00AD') {
            // Ensure break is not inside a Hungarian digraph/trigraph
            if (!isInsideHungarianUnit(text, i)) {
                return i;
            }
        }
    }

    // Step 2: scan backwards for an explicit hyphen or dash that can serve as a break
    for (let i = splitPos; i > 0; i--) {
        const char = text[i - 1];
        if (char === '-' || char === '\u2013' || char === '\u2014' || char === '\u2011') {
            if (!isInsideHungarianUnit(text, i)) {
                return i;
            }
        }
    }

    // Step 3: no boundary found. Return 0 to signal arbitrary cut is needed.
    return 0;
};

// ═══════════════════════════════════════════════════════════════════
// M8 (2026-11-12): PÁRBESZÉD-GONDOLATJEL-VÉDELEM
// ---------------------------------------------------------------------
// A párbeszédet bevezető nagykötőjel (– / —) nem maradhat egyedül a sor
// végén: sorkizárt (justify) szövegnél a szó és a kötőjel közti tér
// szétnyúlik („szó …… –” sorok), a párbeszéd szövege pedig új sorba kerül.
// A böngésző törésszabálya (UAX #14, B2 osztály) a kötőjel UTÁN törést
// enged — CSS-ből ez NEM tiltható (élő mérés: az NBSP után a Chromium is
// tör; text-wrap: pretty/balance nem segít). Megoldás: a motor minden
// tördelésnél a szövegcsomópontokban "– " → "–\u2060\u00A0" párt
// injektál — a WORD JOINER (U+2060) tiltja a törést közvetlenül a
// kötőjel után, az NBSP (U+00A0) adja a látható szóközt. A kötőjel így
// a KÖVETKEZŐ sor elejére kerül a szavával (helyes magyar tipográfia).
//   • Determinisztikus és idempotens → a kurzor-visszaállítás
//     karakteroffsetjei konzisztensek maradnak; a végállapot a
//     betöltés→tördelés körben is mindig ugyanaz.
//   • A belív/PDF-klónok a ragasztást ÖRÖKLIK (cloneNode) → WYSIWYG
//     marad; a html2canvas a U+2060-át 0 tintával rajzolja (mérve:
//     azonos tintapixel-szám), a PDF-ben semmi nem látszik belőle.
//   • A Keresés (SearchManager) és az EPUB/FB2 szövegkinyerés az
//     ebookExport-ban a \u2060-ot kiszűri; a TOC-címkék is tisztítva
//     (captureService.collectHeadingPages).
//   • A mentett tartalomban a pár megmarad (a DOM-mal való pontos
//     innerhtml-egyezés miatt), körútban veszélytelen.
//   • Oldalhatár-vágásnál a findWordBoundary NEM tekinti az NBSP-t
//     töréspontnak → a „kötőjel+szó” egység oldalon belül marad.
//   • Szavanközi kötőjel („króm-gecit”), tartomány („1960–70”) és
//     bekezdésvégi kötőjel nem érintett (minta: kötőjel+SZÓKÖZ+betű).
// ═══════════════════════════════════════════════════════════════════

/** M8: a korábban injektált gondolatjel-ragasztás visszavonása (eredeti szöveg). */
const stripDialogueDashGlue = (root: Element) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let tn;
    while ((tn = walker.nextNode())) {
        const t = tn.textContent;
        if (t && t.indexOf('\u2060') >= 0) {
            tn.textContent = t.replace(/\u2060\u00A0/g, ' ').replace(/\u2060/g, '');
        }
    }
};

/** M8: „– szó” → „–\u2060\u00A0szó” ragasztás minden szövegcsomópontban (mérés ELŐTT). */
const applyDialogueDashGlue = (root: Element) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let tn;
    while ((tn = walker.nextNode())) {
        const t = tn.textContent;
        if (t && /[–—] /.test(t)) {
            tn.textContent = t.replace(/([–—]) (?=\S)/g, '$1\u2060\u00A0');
        }
    }
};

// Apply mirror margins to all children based on their FINAL page positions.
// Uses DIFFERENTIAL margins (targetL - symmetricPad) so the text width
// stays constant; only the left/right offset changes.
const applyMirrorMargins = (
    contentEl: HTMLDivElement,
    mLeft: number,
    mRight: number,
    gutter: number,
    cycleHeight: number,
    startPageNumber: number,
    symmetricPad: number
) => {
    void contentEl.offsetHeight; // Force reflow so positions are accurate

    const roundedSymmetricPad = Math.round(symmetricPad);
    (Array.from(contentEl.children) as HTMLElement[]).forEach(child => {
        const pageIndex = Math.floor(child.offsetTop / cycleHeight);
        const bounds = getHorizontalTextBounds({
            pageWidthPx: contentEl.offsetWidth,
            pageHeightPx: cycleHeight - GAP_SIZE,
            mTop: 0,
            mBottom: 0,
            mLeft,
            mRight,
            gutter,
            mirrorMargins: true,
            startPageNumber,
            blankFirstPage: false,
        }, pageIndex);

        // Differential margins: shift text block left or right without changing width.
        // May be slightly negative on the wider side — this is valid in CSS.
        const diffL = bounds.left - roundedSymmetricPad;
        const diffR = (contentEl.offsetWidth - bounds.right) - roundedSymmetricPad;

        child.style.marginLeft = `${diffL}px`;
        child.style.marginRight = `${diffR}px`;
        child.setAttribute('data-layout-shift-l', `${diffL}`);
        child.setAttribute('data-layout-shift-r', `${diffR}`);
    });

    void contentEl.offsetHeight; // Final reflow with margins applied
};

const applyTypography = (contentEl: HTMLDivElement, indentFirstLine: boolean) => {
    (Array.from(contentEl.children) as HTMLElement[]).forEach(child => {
        // Smart text-indent: no indent for headings, centered, split, or image-only elements
        const text = child.textContent?.trim() || '';
        const isCentered = child.style.textAlign === 'center';
        const isHeading = child.tagName.startsWith('H');
        const isSplit = child.getAttribute('data-layout-split') === 'true';
        const isSpecialClass = child.classList.contains('author') || child.classList.contains('note');
        const isImageOnly = !!child.querySelector('img') && text.length === 0;
        // T2: sablon-konténerben (naptár/újság rács) NINICS szövegbehúzás —
        // az öröklődő text-indent minden cellaszöveget eltolna.
        const isTemplate = child.classList.contains('story-template-container');

        child.style.textIndent = (indentFirstLine && !isCentered && !isHeading && !isSplit && !isSpecialClass && !isImageOnly && !isTemplate)
            ? '1.5em' : '0';
    });
};

export const executeLayout = (
    contentEl: HTMLDivElement,
    dims: LayoutDimensions,
    onPageCountChange?: (count: number) => void
) => {
    const { pageWidthPx, pageHeightPx, mTop, mBottom: rawMBottom, mLeft, mRight, gutter,
        mirrorMargins, startPageNumber, blankFirstPage, columns, columnGapMm, hyphenation,
        chapterNewPage } = dims;
    // Round all dimension values to integers to prevent cumulative subpixel drifting
    const roundPx = (v: number) => Math.round(v);
    const mBottom = roundPx(rawMBottom);
    const pageH = roundPx(pageHeightPx);
    const mTopR = roundPx(mTop);
    const cycleHeight = pageH + GAP_SIZE;
    const contentAreaHeight = pageH - mTopR - mBottom;

    // Reset minHeight before measurement to prevent feedback loops
    contentEl.style.minHeight = '0px';

    // ===== 1. SET CONTAINER STYLES =====
    // CRITICAL FIX: Use AVERAGE of the two margins as symmetric padding.
    // This ensures the text area width during pagination = width after final margin application.
    // (pageWidth - 2*avgPad = pageWidth - leftMargin - rightMargin for ALL pages)
    // The final pass then applies small positive/negative differential margins to shift
    // the text block toward the spine without changing its width.
    const symmetricPad = mirrorMargins ? (mLeft + gutter + mRight) / 2 : 0;

    contentEl.style.width = `${pageWidthPx}px`;
    contentEl.style.minWidth = `${pageWidthPx}px`;
    contentEl.style.maxWidth = `${pageWidthPx}px`;
    contentEl.style.paddingTop = `${mTopR}px`;
    contentEl.style.paddingBottom = `${mBottom}px`;

    if (mirrorMargins) {
        const symPad = roundPx(symmetricPad);
        contentEl.style.paddingLeft = `${symPad}px`;
        contentEl.style.paddingRight = `${symPad}px`;
    } else {
        contentEl.style.paddingLeft = `${roundPx(mLeft + gutter)}px`;
        contentEl.style.paddingRight = `${roundPx(mRight)}px`;
    }
    contentEl.style.boxSizing = 'border-box';
    contentEl.style.position = 'relative';

    // Line break strictness (0: loose/break-all, 100: strict/keep-together)
    const lbs = dims.lineBreakStrictness ?? 50;
    if (lbs < 30) {
        contentEl.style.overflowWrap = 'anywhere';
        contentEl.style.wordBreak = 'break-all';
    } else if (lbs < 70) {
        contentEl.style.overflowWrap = 'break-word';
        contentEl.style.wordBreak = 'normal';
    } else {
        contentEl.style.overflowWrap = 'normal';
        contentEl.style.wordBreak = 'normal';
    }

    if (columns && columns > 1) {
        contentEl.style.columnCount = `${columns}`;
        contentEl.style.columnGap = `${columnGapMm || 5}mm`;
        contentEl.style.columnFill = 'auto';
    } else {
        contentEl.style.columnCount = 'unset';
        contentEl.style.columnGap = 'unset';
    }

    if (hyphenation) {
        contentEl.setAttribute('lang', 'hu');
        contentEl.style.hyphens = 'auto';
        const styleAny = contentEl.style as any;
        styleAny.webkitHyphens = 'auto';
        styleAny.hyphenateCharacter = 'auto';
        // M8 (2026-11-12): '5 3 2' → '5 2 2' (böngésző-alapértelmezés). A '3'
        // (minimum 3 karakter a kötőjel ELŐTT) túl szigorú volt: hétköznapi
        // szavak egyetlen töréspontja is kiesett (élő mérés a valódi könyv
        // 60 leggyakoribb 9+ betűs szaván: "mosollyal", "mélyebbre" NEM
        // választódott el; '5 2 2'-vel MIND elválasztható, és a mérésen
        // 49%-kal több elválasztott sor jött: 1634 vs 1097 / 5366 sor).
        styleAny.hyphenateLimitChars = '5 2 2';
        // The lang="hu" + hyphens:auto combo tells the browser to apply Hungarian rules
        // (e.g. "sz" → "sz-sz", "gy" → "gy-gy", etc.)
    } else {
        contentEl.removeAttribute('lang');
        contentEl.style.hyphens = 'none';
        const styleAny = contentEl.style as any;
        styleAny.webkitHyphens = 'none';
        styleAny.hyphenateCharacter = '';
        styleAny.hyphenateLimitChars = '';
    }

    // ===== 2. FULL RESET: Merge all split nodes back into their origin =====
    // Reset any hyphenation artifacts before merging split nodes.
    const resetHyphenationArtifacts = (root: Element) => {
        // Remove temporary hyphen markers and strip soft/non‑breaking hyphens.
        root.querySelectorAll('[data-layout-hyphen]').forEach(node => {
            node.removeAttribute('data-layout-hyphen');
        });
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let tn;
        while ((tn = walker.nextNode())) {
            if (tn.textContent && /[\u00AD\u2011]/.test(tn.textContent)) {
                tn.textContent = tn.textContent.replace(/\u00AD/g, '').replace(/\u2011/g, '');
            }
        }
    };
    // First clean hyphens, then merge split nodes.
    resetHyphenationArtifacts(contentEl);
    // M12 (2026-11-13): a színező funkció szóközei NBSP-ként (&nbsp;) íródnak
    // be — a színezett szakaszok így TÖRTHETETLEN szófutamokká (a valódi
    // könyvben 88 szavas / 573 karakteres blob) ragasztották össze a szöveget,
    // és a böngésző nem tudta törni → a környező sorok hatalmas résekkel korán
    // értek véget (felhasználói jelzés: „feleslegesen kezd új sort… pedig bőven
    // lenne hely további szavaknak"). Ez a normalizáló a 3+ szavas futamok
    // ragasztó NBSP-eit szóközzé alakítja — az M8 gondolatjel-ragasztás
    // (U+2060-tal védett) NBSP-ei érintetlenek maradnak. Hosszmegtartó
    // átalakítás → a kurzor-offsetek stabilok; a javítás a mentett tartalomba
    // is beég (idempotens).
    normalizeWordGlueNbsp(contentEl);
    // M8: a gondolatjel-ragasztást ELŐSZÖR visszavonjuk — az eredeti
    // szövegen merge-elünk és mérünk, az injektálás a merge UTÁN következik.
    stripDialogueDashGlue(contentEl);

    // Now merge split nodes
    contentEl.querySelectorAll('[data-layout-split="true"]').forEach(node => {
        const textLen = (node.textContent || '').length;
        if (textLen === 0) {
            // Empty node (e.g. created on Enter): do not merge into previous paragraph
            node.removeAttribute('data-layout-split');
            return;
        }
        const prev = node.previousElementSibling;
        if (prev && prev.tagName === node.tagName) {
            // Strip hyphens from the end of the first part before merging
            const walker = document.createTreeWalker(prev, NodeFilter.SHOW_TEXT);
            let lastText = null;
            let tn;
            while ((tn = walker.nextNode())) lastText = tn;
            if (lastText && lastText.textContent && /[\u00AD\u2011]/.test(lastText.textContent)) {
                lastText.textContent = lastText.textContent
                    .replace(/\u00AD/g, '')
                    .replace(/\u2011/g, '');
            }
            while (node.firstChild) prev.appendChild(node.firstChild);
            node.remove();
        } else {
            node.removeAttribute('data-layout-split');
        }
    });

    // M8: gondolatjel-ragasztás BEINJEKTÁLÁSA az eredeti szöveg visszaállítása
    // és a split-merge után, de MINDEN mélységi mérés ELŐTT — a ragasztás a
    // sortöréseket változtatja, tehát a lapozásnak már a ragasztott állapotot
    // kell látnia. A 2. lépés eleji cleanup CSAK a \u00AD-ot szűri — a
    // ragasztás a végállapotban bent marad (a böngésző így festi ki a
    // sorokat; a klónok is így öröklik).
    applyDialogueDashGlue(contentEl);

    // ===== 2b. M12: KÉNYSZERÍTETT SZÓELVÁLASZTÁS ========================
    // A böngésző hyph-hu szótára szavakat hagy ki (összetett/új szavak,
    // színező/font-spanokba vágott szavak — felhasználói jelzés: „a szavak
    // elválasztása most se az igazi, kihagy néhány szót"). A magyar
    // szótagolási szabályok (AkH 174–179) szerint minden szabályos
    // töréspontba lágy kötőjel (U+00AD) kerül — a mélységi lapozási
    // mérések ELŐTT, hogy a sortörések már a bővített törési
    // pontkészlettel számoljanak (belív/PDF/belövő klónok ugyanezt öröklik
    // → WYSIWYG marad). A csúszka (hyphenationForce 0–100) a
    // minimum-betűszabályt vezérli; 0 = kikapcsolva.
    if (hyphenation && (dims.hyphenationForce ?? 0) > 0) {
        applyForcedHyphenation(contentEl, dims.hyphenationForce!);
    }

    // ===== 3. RESET ALL ELEMENT MARGINS TO CLEAN STATE =====
    const allChildren = Array.from(contentEl.children) as HTMLElement[];
    allChildren.forEach((child, idx) => {
        child.style.marginTop = idx === 0 ? '0px' : '';
        child.style.marginBottom = '';
        child.style.textIndent = '';
        child.style.transform = '';
        child.removeAttribute('data-layout-fits');
        applyBlockMirrorMargin(child, dims);
        // Hard page-text-area clamp: intrinsic content and browser defaults must not
        // expand a formatted block beyond the printable width.
        child.style.boxSizing = 'border-box';
        child.style.minWidth = '0';
        child.style.maxWidth = '100%';
        child.style.overflowWrap = 'anywhere';
        if (!child.classList.contains('story-template-container') &&
            !child.classList.contains('story-toc-container')) {
            child.querySelectorAll('*').forEach(node => {
                const el = node as HTMLElement;
                if (el.closest('.story-template-container, .story-toc-container')) return;
                el.style.boxSizing = 'border-box';
                el.style.minWidth = '0';
                el.style.maxWidth = '100%';
                el.style.overflowWrap = 'anywhere';
            });
        }
        child.querySelectorAll('img, table, video, svg, canvas').forEach(media => {
            const item = media as HTMLElement;
            item.style.boxSizing = 'border-box';
            item.style.minWidth = '0';
            item.style.maxWidth = '100%';
        });
        child.querySelectorAll('pre').forEach(pre => {
            (pre as HTMLElement).style.whiteSpace = 'pre-wrap';
            (pre as HTMLElement).style.overflowWrap = 'anywhere';
            (pre as HTMLElement).style.maxWidth = '100%';
            (pre as HTMLElement).style.boxSizing = 'border-box';
        });

        // Ensure images fit within a single page content area without destroying custom styles
        // T2 (2026-11-08): sablon-konténerben (naptár/újság/forgatókönyv) az
        // egyedi képstílusok (pl. fotós naptár fejléckép height/object-fit)
        // érintetlenek maradnak — ide csak a „normál” szövegbe szúrt képekre
        // vonatkozó biztonsági normalizálás tartozik.
        if (!child.classList.contains('story-template-container')) {
            child.querySelectorAll('img').forEach(img => {
                if (!img.style.maxWidth) img.style.maxWidth = '100%';
                img.style.height = 'auto';

                // Only constrain height if it's actually larger than a page
                const safeMaxHeight = contentAreaHeight > 0 ? contentAreaHeight : 800;
                img.style.maxHeight = `${safeMaxHeight}px`;

                img.style.objectFit = 'contain';
                if (!img.style.display || img.style.display === 'inline') img.style.display = 'block';
                if (!img.style.margin) img.style.margin = '1.5em auto';
            });
        }
    });

    // Normalize empty paragraphs: remove truly empty <p> or <div> elements (no text, no <br>, no img).
    // SEBÉSZETI JAVÍTÁS (Enter + üres oldal):
    // A <p><br></p> a contentEditable kanonikus placeholder-e a kurzornak — NEM szabad eltávolítani
    // (Enter után is ez jön létre az új sorként). Csak a valóban üres, br ÉS img nélküli elemeket
    // takarítjuk. Ha minden gyerek üres volt, a safety net visszahelyez egy <p><br></p> placeholder-t,
    // hogy (a) a kurzor mindig legyen hová villogni, (b) a blankFirstPage opció is tudjon hatni.
    //
    // HIBA JAVÍTÁS (Task 13, MODOSITASI_NAPLO.md):
    // A kép közvetlenül a `contentEl`-be van beillesztve (nem egy <p> elembe). A korábbi
    // `isTrulyEmpty(img)` azt vizsgálta, hogy az img ELEMEN BELÜL van-e img/br — de az <img>
    // nem tartalmaz gyerekeket, így tévesen "üresnek" minősítette és ELTÁVOLÍTOTTA a képet.
    // MEGOLDÁS: az elem MAGA is lehet media-elem (IMG, FIGURE, VIDEO, AUDIO, IFRAME,
    // CANVAS, SVG, PICTURE). Ezeket SOSEM távolítjuk el — azonnal false-t adunk vissza,
    // mielőtt a belső tartalom (children / szöveg) vizsgálata lefutna.
    const MEDIA_TAGS = ['IMG', 'FIGURE', 'VIDEO', 'AUDIO', 'IFRAME', 'CANVAS', 'SVG', 'PICTURE'];
    const isTrulyEmpty = (el: HTMLElement) => {
        // HIBA JAVÍTÁS (Task 13): ha az elem maga egy media-elem (case-insensitive),
        // sosem tekinthető üresnek — sosem szabad eltávolítani.
        if (el.tagName && MEDIA_TAGS.includes(el.tagName.toUpperCase())) return false;
        // T2 (2026-11-08): sablon-konténer (naptár/újság rács) SOSEM törölhető
        // üresnek — a rács cellái gyakran csak vizuális elemeket tartalmaznak.
        if (el.classList?.contains('story-template-container')) return false;
        if (el.querySelector('img')) return false;
        if (el.querySelector('br')) return false;
        return (el.textContent?.trim() ?? '') === '';
    };
    allChildren.forEach(child => {
        if (isTrulyEmpty(child)) child.remove();
    });
    // Biztonsági háló: ha minden gyerek üres volt, állítsuk vissza a placeholder-t.
    if (contentEl.children.length === 0) {
        const p = document.createElement('p');
        p.appendChild(document.createElement('br'));
        contentEl.appendChild(p);
    }

    // Apply blank first page offset
    if (blankFirstPage) {
        const firstReal = (Array.from(contentEl.children) as HTMLElement[])[0];
        if (firstReal) firstReal.style.marginTop = `${cycleHeight}px`;
    }

    // ===== 4. FORCE A REFLOW before reading positions =====
    void contentEl.offsetHeight;

    // ===== 5. PAGINATE: Push elements across page boundaries =====
    const splitableTags = new Set(['P', 'DIV', 'LI', 'BLOCKQUOTE']);
    let children = Array.from(contentEl.children) as HTMLElement[];

    // Handle page-break-before/after — push elements to start on a new page
    for (let ci = 0; ci < children.length; ci++) {
        const child = children[ci];
        const isToc = child.className.includes('story-toc');
        const hasBreakBefore = child.style.pageBreakBefore === 'always'
            || child.style.breakBefore === 'page'
            || (isToc && ci === 0);
        const hasBreakAfter = child.style.pageBreakAfter === 'always'
            || child.style.breakAfter === 'page'
            || (isToc && ci < children.length - 1);
        if (hasBreakBefore) {
            void child.offsetHeight;
            const cTop = child.offsetTop;
            const cPage = Math.floor(cTop / cycleHeight);
            const nextPageTop = (cPage + 1) * cycleHeight + mTopR;
            const newMT = computeRequiredMarginTop(child, nextPageTop);
            if (newMT > (parseFloat(child.style.marginTop) || 0)) {
                child.style.marginTop = `${newMT}px`;
                applyBlockMirrorMargin(child, dims);
                void child.offsetHeight;
            }
        }
        if (hasBreakAfter && ci < children.length - 1) {
            const nextChild = children[ci + 1];
            void nextChild.offsetHeight;
            const ncTop = nextChild.offsetTop;
            const ncPage = Math.floor(ncTop / cycleHeight);
            const nextPageTop = (ncPage + 1) * cycleHeight + mTopR;
            const newMT = computeRequiredMarginTop(nextChild, nextPageTop);
            if (newMT > (parseFloat(nextChild.style.marginTop) || 0)) {
                nextChild.style.marginTop = `${newMT}px`;
                applyBlockMirrorMargin(nextChild, dims);
                void nextChild.offsetHeight;
            }
        }
    }
    children = Array.from(contentEl.children) as HTMLElement[];

    // K1 (2026-11-08): KÖNYV-CSOMAG előkészítés. A pageBreakStrictness EDdig
    // halott mező volt (deklarált, átadott, de a motor sosem olvasta) — most
    // valódi jelentést kap:
    //   • chapterNewPage: minden H1 a KÖVETKEZŐ oldal tartalmi tetején kezdődik
    //     — nyomdailag helyes fejezetkezdés (a lap üresen végződik előtte).
    //   • pageBreakStrictness 1–99% (és smartBreaks !== false): arányos
    //     „keep-with-next” védelem — a H1–H3 címsor nem maradhat egyedül a
    //     lap alján, ha utána kevesebb mint (strictness% × 3 sor) fér el.
    //   • pageBreakStrictness 100%: minden H1–H3 címsor új oldalt nyit
    //     (verseskötet-mód — a POETRY sablon „minden vers új oldalon”
    //     ígérete így végre valóban teljesül).
    // A döntés a FŐ CIKLUSBAN történik (nem utólagos passzban!): a tolások
    // kaszkádját csak szekvenciális feldolgozással lehet konzisztensen
    // feloldani — a cím tolása után a ciklus a fejezet további elemeit MÁR
    // az új pozíciókra mérve tördeli, így nem keletkezik utólagosan eltoló
    // túlcsordulás, ami a címet lelökné a lap tetejéről.
    const k1Strictness = Math.min(100, Math.max(0, dims.pageBreakStrictness ?? 50));
    const k1KeepActive = (dims.smartBreaks ?? true) && k1Strictness > 0;
    // K1: a címsor UTÁNI első elem becsült sormagassága (a keep-with-next
    // védelmi zónájának mértékegysége)
    const k1LineHeight = (heading: HTMLElement): number => {
        const nextEl = heading.nextElementSibling as HTMLElement | null;
        if (nextEl && !/^H[1-6]$/.test(nextEl.tagName)) {
            const cs = getComputedStyle(nextEl);
            const fs = parseFloat(cs.fontSize) || 12;
            const lh = parseFloat(cs.lineHeight);
            return Math.max(isNaN(lh) ? fs * 1.2 : lh, fs);
        }
        const csH = getComputedStyle(heading);
        return (parseFloat(csH.fontSize) || 12) * 1.2;
    };
    const k1IsHeading = (el: HTMLElement): boolean =>
        /^H[1-3]$/.test(el.tagName)
        && !el.classList.contains('story-template-container')
        && !el.className.includes('story-toc');

    let i = 0;
    const TOL = 2;
    while (i < children.length) {
        const child = children[i];
        if (child.offsetHeight === 0) { i++; continue; }

        const rectTop = child.offsetTop;
        const rectBottom = rectTop + child.offsetHeight;
        const pageIndex = Math.floor(rectTop / cycleHeight);
        const pageContentEnd = pageIndex * cycleHeight + pageH - mBottom;

        // K1: FEJEZETÚJRAKEZDÉS + CÍMSOR-VÉDELEM a fő ciklusban (l. fent)
        if (k1IsHeading(child) && (chapterNewPage || k1KeepActive)) {
            const pageTopNow = pageIndex * cycleHeight + mTopR;
            if (rectTop > pageTopNow + TOL) {
                let k1Push = false;
                if (chapterNewPage && child.tagName === 'H1') {
                    k1Push = true; // fejezetújrakezdés
                } else if (k1KeepActive && k1Strictness >= 100) {
                    k1Push = true; // verseskötet-mód
                } else if (k1KeepActive) {
                    // keep-with-next: a címsor után kevés sor fér el
                    const spaceAfter = pageContentEnd - rectBottom;
                    if (spaceAfter > 0 && spaceAfter < (k1Strictness / 100) * 3 * k1LineHeight(child)) {
                        k1Push = true;
                    }
                }
                if (k1Push) {
                    const k1Target = (pageIndex + 1) * cycleHeight + mTopR;
                    const k1MT = computeRequiredMarginTop(child, k1Target);
                    if (k1MT > (parseFloat(child.style.marginTop) || 0) + TOL) {
                        child.style.marginTop = `${k1MT}px`;
                        applyBlockMirrorMargin(child, dims, k1Target);
                        void child.offsetHeight;
                        continue; // újra kiértékelés az új pozíción (i NEM nő)
                    }
                }
            }
        }

        let overflowPushed = false;

        if (rectBottom > pageContentEnd + TOL) {
            const hasImage = !!child.querySelector('img');
            // T2 (2026-11-08): a sablon-konténerek (naptár/újság rácsok) SOSEM
            // oszthatók szövegként — a split a rács KÖZEPÉN vágná el a
            // cellákat/grideket. Oszthatatlan blokként toljuk a következő
            // oldalra (és ha még mindig túl magas, túlfolyik — a generátorok
            // oldalankénti szakasz-konténerekkel bontják a tartalmat).
            const isTemplateContainer = child.classList.contains('story-template-container');
            const isTextSplitable = !isTemplateContainer && splitableTags.has(child.tagName) && !hasImage && (child.textContent?.length ?? 0) > 15;
            let splitSuccessful = false;

            // T2b (2026-11-08): túl magas sablon-konténer osztása SZAKASZHATÁRON
            // (a top-level gyerekek mentén), nem karakterpozíciónál. A rácsok,
            // cellák és keretek érintetlenek maradnak; a levált második
            // konténer a ciklus következő körében a következő oldalra csúszik.
            // (Pl. a mozaik-újság tartalma magasabb egy A/3 oldalnál — így a
            // további szakaszok sértetlenül kerülnek a 2. oldalra.)
            if (isTemplateContainer) {
                const innerChildren = Array.from(child.children) as HTMLElement[];
                if (innerChildren.length > 1) {
                    const scale = contentEl.getBoundingClientRect().width / contentEl.offsetWidth || 1;
                    const containerTop = contentEl.getBoundingClientRect().top;
                    let splitIdx = -1;
                    for (let k = 0; k < innerChildren.length; k++) {
                        const r = innerChildren[k].getBoundingClientRect();
                        const absBottom = (r.bottom - containerTop) / scale;
                        if (absBottom > pageContentEnd - 2) { splitIdx = k; break; }
                    }
                    if (splitIdx > 0) {
                        const second = child.cloneNode(false) as HTMLElement;
                        second.removeAttribute('data-layout-fits');
                        for (let k = splitIdx; k < innerChildren.length; k++) {
                            second.appendChild(innerChildren[k]);
                        }
                        child.after(second);
                        children = Array.from(contentEl.children) as HTMLElement[];
                        void child.offsetHeight;
                        const newBottom = child.offsetTop + child.offsetHeight;
                        if (newBottom <= pageContentEnd + TOL) {
                            splitSuccessful = true;
                            i++;
                            continue;
                        }
                        // Ha még mindig nem fér (egyetlen szakasz is túl magas),
                        // visszacsináljuk a splitet és a push-ág viszi tovább.
                        while (second.firstChild) child.appendChild(second.firstChild);
                        second.remove();
                        children = Array.from(contentEl.children) as HTMLElement[];
                    }
                }
            }

            if (isTextSplitable) {
                const text = child.textContent || '';
                const range = document.createRange();
                let low = 0, high = text.length, best = -1;
                const scale = contentEl.getBoundingClientRect().width / contentEl.offsetWidth || 1;

                while (low <= high) {
                    const mid = Math.floor((low + high) / 2);
                    const pos = findNodeAndOffset(child, mid);
                    if (pos) {
                        try {
                            range.setStart(child, 0);
                            range.setEnd(pos.node, pos.offset);
                            // Recalculate containerTop each iteration: prior DOM mutations can shift it
                            const containerTop = contentEl.getBoundingClientRect().top;
                            const rangeBottom = (range.getBoundingClientRect().bottom - containerTop) / scale;
                            // Add a strictness buffer (e.g. 5px) to ensure the physical <p> element won't overflow
                            const strictContentEnd = pageContentEnd - 5;
                            if (rangeBottom <= strictContentEnd) {
                                best = mid;
                                low = mid + 1;
                            } else {
                                high = mid - 1;
                            }
                        } catch {
                            high = mid - 1;
                        }
                    } else {
                        high = mid - 1;
                    }
                }

                if (best === text.length) {
                    // M3 (margó-garancia): a "fits" jelölést CSAK akkor fogadjuk el,
                    // ha a tényleges elem-alja (offsetTop+offsetHeight) is a
                    // tartalomterületen belül marad. A range-mérés és az elem
                    // valódi magassága között eltérés lehet (line-box kerekítés,
                    // padding) — a belív/PDF kivágása PONTOSAN a margónál vág
                    // (buildPageNode clip), ezért igazolatlan "fits" esetén a
                    // sor betűi levágódnának. Ha nem fér, splitSuccessful
                    // false marad → a normál push-ág a következő oldalra tolja.
                    if (child.offsetTop + child.offsetHeight <= pageContentEnd + TOL) {
                        child.setAttribute('data-layout-fits', 'true');
                        splitSuccessful = true;
                    }
                } else if (best > 0) {
                    let splitPoint = findWordBoundary(text, best);
                    
                    // Fallback: If no word boundary found, try to split at the best position
                    // while avoiding Hungarian digraphs. If we're at the page top and the word
                    // still overflows, an arbitrary cut is unavoidable.
                    if (splitPoint === 0) {
                        const isAtPageTop = Math.abs(rectTop - (pageIndex * cycleHeight + mTopR)) <= TOL;
                        if (isAtPageTop && best > 1) {
                            // Adjust best position to avoid splitting inside a digraph
                            splitPoint = best;
                            while (splitPoint > 1 && isInsideHungarianDigraph(text, splitPoint)) {
                                splitPoint--;
                            }
                            if (splitPoint <= 1) splitPoint = best; // give up and cut arbitrarily
                        }
                    }

                    if (splitPoint > 0 && splitPoint < text.length) {
                        const nextPageContentTop = (pageIndex + 1) * cycleHeight + mTopR;
                        const newNode = splitElementAt(child, splitPoint, dims, nextPageContentTop);
                        void child.offsetHeight; // force reflow
                        const childBottom = child.offsetTop + child.offsetHeight;
                        if (childBottom <= pageContentEnd + TOL) {
                            splitSuccessful = true;
                            children = Array.from(contentEl.children) as HTMLElement[];
                            i++;
                            continue;
                        } else if (newNode) {
                            // Ha valamiért mégsem fér el, visszagörgetjük az osztást, hogy ne maradjon csonk a DOM-ban
                            while (newNode.firstChild) child.appendChild(newNode.firstChild);
                            newNode.remove();
                        }
                    }
                }
            }

            if (!splitSuccessful) {
                // Cannot split. Push whole element to next page
                const isAtPageTop = Math.abs(rectTop - (pageIndex * cycleHeight + mTopR)) <= TOL;
                if (isAtPageTop) {
                    // Already at the top, too big to fit, and cannot be split.
                    overflowPushed = true;
                } else {
                    const nextPageContentTop = (pageIndex + 1) * cycleHeight + mTopR;
                    const newMT = computeRequiredMarginTop(child, nextPageContentTop);
                    if (newMT > (parseFloat(child.style.marginTop) || 0) + TOL) {
                        child.style.marginTop = `${newMT}px`;
                        applyBlockMirrorMargin(child, dims, nextPageContentTop);
                        void child.offsetHeight;
                        continue; // Re-evaluate at new position!
                    }
                }
            }
        }

        // If element starts in the gap between pages (after page end, before next mTop),
        // or inside the top margin of the current page (e.g. after margin size was increased),
        // push it down to the correct content start of the next/current page.
        if (!overflowPushed) {
            const curTop = child.offsetTop;
            const curPageIdx = Math.floor(curTop / cycleHeight);
            const relativeTop = curTop % cycleHeight;

            let targetTop = -1;
            
            // Check if it's in the top margin of the current page
            if (relativeTop < mTopR - TOL) {
                targetTop = curPageIdx * cycleHeight + mTopR;
            } 
            // Check if it's in the bottom margin or gap after the current page
            else if (relativeTop > pageH - mBottom + TOL) {
                targetTop = (curPageIdx + 1) * cycleHeight + mTopR;
            }

            if (targetTop !== -1) {
                const newMT = computeRequiredMarginTop(child, targetTop);
                const curInlineMT = parseFloat(child.style.marginTop) || 0;
                if (newMT > curInlineMT + TOL) {
                    child.style.marginTop = `${newMT}px`;
                    applyBlockMirrorMargin(child, dims, targetTop);
                    void child.offsetHeight;
                    continue; // Re-evaluate!
                }
            }
        }

        i++;
    }

    // ===== 6. SAFETY RE-CHECK (overflow + content-top, max 10 iterations) =====
    let anyChange = true;
    let safetyIterations = 0;
    while (anyChange && safetyIterations < 10) {
        anyChange = false;
        const safetyChildren = Array.from(contentEl.children) as HTMLElement[];
        for (let ci = 0; ci < safetyChildren.length; ci++) {
            const child = safetyChildren[ci];
            if (child.offsetHeight === 0) continue;
            const rTop = child.offsetTop;
            const rBot = rTop + child.offsetHeight;
            const pIdx = Math.floor(rTop / cycleHeight);
            const pEnd = pIdx * cycleHeight + pageH - mBottom;
            const relativeTop = rTop % cycleHeight;

            let needsPushTo = -1;
            let safetyReason = '';

            if (relativeTop < mTopR - TOL) {
                needsPushTo = pIdx * cycleHeight + mTopR;
                safetyReason = 'top-margin';
            } else if (rBot > pEnd + TOL && child.getAttribute('data-layout-fits') !== 'true') {
                const isAtPageTop = Math.abs(rTop - (pIdx * cycleHeight + mTopR)) <= TOL;
                if (!isAtPageTop) {
                    // FIX (BELIV-FIX): Do NOT tolerate overflow for split parts.
                    // Previously, split parts overflowing by < 25px were left in the
                    // bottom margin area. This caused the split part's first line to
                    // straddle the bottom margin boundary, so letters got cut in half
                    // — visible in the editor (text overflows into the page gap) and
                    // clipped in the PDF export (the per-page clip cuts at the margin).
                    // Now ANY element that overflows the content area is pushed to the
                    // next page, so no letter straddles the margin boundary.
                    needsPushTo = (pIdx + 1) * cycleHeight + mTopR;
                    safetyReason = 'overflow';
                }
            }

            if (needsPushTo !== -1) {
                anyChange = true;
                const newMT = computeRequiredMarginTop(child, needsPushTo);
                // Use >= instead of > to catch even tiny positional errors before they accumulate
                if (newMT >= (parseFloat(child.style.marginTop) || 0) + TOL) {
                    child.style.marginTop = `${newMT}px`;
                    applyBlockMirrorMargin(child, dims, needsPushTo);
                    void child.offsetHeight;
                }
            }
        }
        safetyIterations++;
    }

    // ===== 7. APPLY MIRROR MARGINS =====
    if (mirrorMargins) {
        applyMirrorMargins(contentEl, mLeft, mRight, gutter, cycleHeight, startPageNumber, symmetricPad);
        // Re-check after mirror margins: text may reflow at different widths,
        // causing elements to overflow or land in margin zones.
        void contentEl.offsetHeight;
        const mmChildren = Array.from(contentEl.children) as HTMLElement[];
        for (let ci = 0; ci < mmChildren.length; ci++) {
            const child = mmChildren[ci];
            if (child.offsetHeight === 0) continue;
            const rTop = child.offsetTop;
            const rBot = rTop + child.offsetHeight;
            const pIdx = Math.floor(rTop / cycleHeight);
            const pEnd = pIdx * cycleHeight + pageH - mBottom;
            const relativeTop = rTop % cycleHeight;

            let needsPushTo = -1;
            let mmReason = '';
            if (relativeTop < mTopR - TOL) {
                needsPushTo = pIdx * cycleHeight + mTopR;
                mmReason = 'top-margin';
            } else if (rBot > pEnd + TOL && child.getAttribute('data-layout-fits') !== 'true') {
                const isAtPageTop = Math.abs(rTop - (pIdx * cycleHeight + mTopR)) <= TOL;
                if (!isAtPageTop) {
                    needsPushTo = (pIdx + 1) * cycleHeight + mTopR;
                    mmReason = 'overflow';
                }
            }
            if (needsPushTo !== -1) {
                const newMT = computeRequiredMarginTop(child, needsPushTo);
                if (newMT >= (parseFloat(child.style.marginTop) || 0) + TOL) {
                    child.style.marginTop = `${newMT}px`;
                    applyBlockMirrorMargin(child, dims);
                    void child.offsetHeight;
                }
            }
        }
    }

    // ===== 7b. FINAL HARDENING PASS: Force any remaining top-margin offenders into position =====
    void contentEl.offsetHeight;
    for (let hardeningIter = 0; hardeningIter < 5; hardeningIter++) {
        let hardened = false;
        const hardChildren = Array.from(contentEl.children) as HTMLElement[];
        for (let ci = 0; ci < hardChildren.length; ci++) {
            const child = hardChildren[ci];
            if (child.offsetHeight === 0) continue;
            const rTop = child.offsetTop;
            const pIdx = Math.floor(rTop / cycleHeight);
            const relativeTop = rTop % cycleHeight;
            if (relativeTop < mTopR - TOL) {
                // Element is above the top margin on its page — push it down
                const desired = pIdx * cycleHeight + mTopR;
                const newMT = computeRequiredMarginTop(child, desired);
                child.style.marginTop = `${newMT}px`;
                applyBlockMirrorMargin(child, dims);
                void child.offsetHeight;
                hardened = true;
            }
        }
        if (!hardened) break;
    }

    // ===== 7c. COMPREHENSIVE POSITION CORRECTION PASS =====
    // Realigns every element to the page grid, fixing cumulative sub‑pixel errors
    // that push elements off the top margin after 7-8 pages.
    const runPositionCorrection = () => {
        void contentEl.offsetHeight;
        for (let corrIter = 0; corrIter < 8; corrIter++) {
            let corrected = false;

            // Re-evaluate mirror margins on every correction pass: vertical movement
            // can move a block onto the opposite (mirrored) page.
            if (mirrorMargins) {
                const before = Array.from(contentEl.children) as HTMLElement[];
                const oldMargins = before.map(child => child.style.marginLeft + '|' + child.style.marginRight);
                applyMirrorMargins(contentEl, mLeft, mRight, gutter, cycleHeight, startPageNumber, symmetricPad);
                void contentEl.offsetHeight;
                if (before.some((child, index) => oldMargins[index] !== child.style.marginLeft + '|' + child.style.marginRight)) corrected = true;
            }
            const corrChildren = Array.from(contentEl.children) as HTMLElement[];
            for (let ci = 0; ci < corrChildren.length; ci++) {
                const child = corrChildren[ci];
                if (child.offsetHeight === 0) continue;
                const rTop = child.offsetTop;
                const pIdx = Math.floor(rTop / cycleHeight);
                const relativeTop = rTop % cycleHeight;

                const buffer = Math.max(2, mTopR * 0.08);
                if (relativeTop < mTopR - buffer) {
                    const desired = pIdx * cycleHeight + mTopR;
                    const newMT = computeRequiredMarginTop(child, desired);
                    if (newMT > (parseFloat(child.style.marginTop) || 0) + 1) {
                        child.style.marginTop = `${newMT}px`;
                        applyBlockMirrorMargin(child, dims);
                        void child.offsetHeight;
                        corrected = true;
                    } else if (newMT < (parseFloat(child.style.marginTop) || 0) - 1) {
                        child.style.marginTop = `${newMT}px`;
                        applyBlockMirrorMargin(child, dims);
                        void child.offsetHeight;
                        corrected = true;
                    }
                }

                const bottomGapStart = pageH - mBottom + 2;
                if (relativeTop > bottomGapStart && relativeTop < cycleHeight - 2) {
                    const desired = (pIdx + 1) * cycleHeight + mTopR;
                    const newMT = computeRequiredMarginTop(child, desired);
                    if (newMT > (parseFloat(child.style.marginTop) || 0) + 1) {
                        child.style.marginTop = `${newMT}px`;
                        applyBlockMirrorMargin(child, dims);
                        void child.offsetHeight;
                        corrected = true;
                    }
                }
            }
            if (!corrected) break;
        }
    };
    runPositionCorrection();

    applyTypography(contentEl, !!dims.indentFirstLine);

    // ===== 7d. POST-TYPOGRAPHY HARDENING =====
    // applyTypography changes textIndent; re-run correction after it to fix any shifts
    runPositionCorrection();

    // ===== 7d/2. VÉGSŐ MARGÓ-GARANCIA (M3, 2026-11-06) =====
    // A belív/PDF kivágási ablaka PONTOSAAN a margóvonalnál vág (buildPageNode
    // clip: top:mTop, bottom:mBottom, overflow:hidden). Ezért a VÉGSŐ állapotban
    // egyetlen elem sem lóghat a tartalomterület alá/fölé érdemben. Ez a passz
    // MINDEN korábbi művelet (biztonsági újraellenőrzés, tükörmargó, tipográfia,
    // pozíció-korrekció) UTÁN fut, és a 'data-layout-fits' jelölést is figyelmen
    // kívül hagyja — a TOL (2px) tűrés a sorköz alsó üres sávjában van, a
    // betűtintet sosem éri el, így a belívben sem vág betűt.
    for (let clampIter = 0; clampIter < 6; clampIter++) {
        let clamped = false;
        const clampChildren = Array.from(contentEl.children) as HTMLElement[];
        for (let ci = 0; ci < clampChildren.length; ci++) {
            const child = clampChildren[ci];
            if (child.offsetHeight === 0) continue;
            const rTop = child.offsetTop;
            const rBot = rTop + child.offsetHeight;
            const pIdx = Math.floor(rTop / cycleHeight);
            const pEnd = pIdx * cycleHeight + pageH - mBottom;
            const pTop = pIdx * cycleHeight + mTopR;
            const relTop = rTop % cycleHeight;

            let desired = -1;
            if (relTop < mTopR - TOL) {
                // felső margóba lóg → le a tartalom tetejére
                desired = pTop;
            } else if (rBot > pEnd + TOL) {
                const isAtPageTop = Math.abs(rTop - pTop) <= TOL;
                // alsó margóba lóg → következő oldal tartalomtetejére.
                // Oldal tetején álló, szét nem bontható (túl nagy) elemet
                // nem tudunk megjavítani — azt hagyjuk (kép-plafon véd).
                if (!isAtPageTop) desired = (pIdx + 1) * cycleHeight + mTopR;
            }

            if (desired !== -1) {
                const newMT = computeRequiredMarginTop(child, desired);
                const curMT = parseFloat(child.style.marginTop) || 0;
                if (newMT > curMT + 1) {
                    child.style.marginTop = `${newMT}px`;
                    applyBlockMirrorMargin(child, dims, desired);
                    void child.offsetHeight;
                    clamped = true;
                }
            }
        }
        if (!clamped) break;
    }

    // ===== 7e. M12: INJEKTÁLT LÁGY KÖTŐJELEK MEGŐRZÉSE ==================
    // KORÁBBAN itt egy második resetHyphenationArtifacts() futott, ami a
    // VÉGSŐ állapotból is kiszedte az U+00AD-ot — az M12 kényszerített
    // szóelválasztásának injektált lágy kötőjeleit is, tehát a böngésző
    // nélkülük törte volna a sorokat. A 2. lépés eleji cleanup már minden
    // elavult/külső U+00AD-ot eltávolít minden futás elején — a végállapotban
    // EZÉRT csak a most injektált, szabályos kötőjelek maradnak.
    // (A findWordBoundary az U+00AD-ot töréspontként kezeli → az
    // oldalhatár-vágás is a szabályos pontokra eshet.)

    // ===== 7e/2. K1 VÉGSŐ FEJEZET-INTEGRITÁS (2026-11-08) =====
    // A tükörmargó-reflow (7) és a pozíció-korrekciók ritkán felboríthatják a
    // fő ciklusban elvégzett fejezettöréseket (a túlcsordulás-elhárítás
    // bekezdést tolhat pontosan a címsor oldal-kezdő pozíciójába). Ez az
    // utolsó passz (max 6 kör) kétféle javítást végez:
    //   1) fejezetcím, ami nem a lap tartalom-kezdetén áll → oda tolja;
    //   2) a tolások miatt a lap alji margóba/résbe csúszott elem → a
    //      következő lap tartalom-kezdetére igazítja (ne lógjon szöveg a
    //      lapok közti résben).
    if (chapterNewPage || k1KeepActive) {
        for (let k1FinalIter = 0; k1FinalIter < 6; k1FinalIter++) {
            let k1FinalChanged = false;
            const k1FinalChildren = Array.from(contentEl.children) as HTMLElement[];
            for (let ci = 0; ci < k1FinalChildren.length; ci++) {
                const child = k1FinalChildren[ci];
                if (child.offsetHeight === 0) continue;
                const isTemplate = child.classList.contains('story-template-container');
                const rTop = child.offsetTop;
                const pIdx = Math.floor(rTop / cycleHeight);
                const pTop = pIdx * cycleHeight + mTopR;
                const relTop = rTop % cycleHeight;

                const isChapterH = k1IsHeading(child) && (
                    (chapterNewPage && child.tagName === 'H1')
                    || (k1KeepActive && k1Strictness >= 100));

                let target = -1;
                if (isChapterH && rTop > pTop + TOL) {
                    // (1) fejezetcím vissza a lap tartalom-kezdetére
                    target = (pIdx + 1) * cycleHeight + mTopR;
                } else if (!isTemplate && child.getAttribute('data-layout-fits') !== 'true') {
                    // (2) gap-/margó-zónába csúszott elem igazítása
                    if (relTop > pageH - mBottom + TOL && relTop < cycleHeight - 2) {
                        target = (pIdx + 1) * cycleHeight + mTopR;
                    } else if (relTop < mTopR - TOL && rTop > cycleHeight) {
                        target = pTop;
                    }
                }

                if (target > 0) {
                    const newMT = computeRequiredMarginTop(child, target);
                    if (newMT > (parseFloat(child.style.marginTop) || 0) + TOL) {
                        child.style.marginTop = `${newMT}px`;
                        applyBlockMirrorMargin(child, dims, target);
                        void child.offsetHeight;
                        k1FinalChanged = true;
                    }
                }
            }
            if (!k1FinalChanged) break;
        }
    }

    // ===== 7f. HORIZONTAL TEXT-COLUMN WALL =====
    // This must be the last geometry pass. Earlier vertical corrections can
    // move a block to the opposite mirrored page; without refreshing mirror
    // margins here, that block keeps the previous page's left/right shift and
    // crosses the blue guide. Horizontal clamping can also rewrap text and
    // change height, so mirror refresh, horizontal clamp and the vertical
    // margin clamp repeat together until the final state is stable.
    for (let wallIter = 0; wallIter < 8; wallIter++) {
        let wallChanged = false;
        if (mirrorMargins) {
            const before = Array.from(contentEl.children) as HTMLElement[];
            const oldMargins = before.map(child => child.style.marginLeft + '|' + child.style.marginRight);
            applyMirrorMargins(contentEl, mLeft, mRight, gutter, cycleHeight, startPageNumber, symmetricPad);
            void contentEl.offsetHeight;
            if (before.some((child, index) => oldMargins[index] !== child.style.marginLeft + '|' + child.style.marginRight)) {
                wallChanged = true;
            }
        }
        if (enforceHorizontalTextWall(contentEl, dims)) wallChanged = true;
        void contentEl.offsetHeight;

        const wallChildren = Array.from(contentEl.children) as HTMLElement[];
        for (let ci = 0; ci < wallChildren.length; ci++) {
            const child = wallChildren[ci];
            if (child.offsetHeight === 0) continue;
            const rTop = child.offsetTop;
            const rBot = rTop + child.offsetHeight;
            const pIdx = Math.floor(rTop / cycleHeight);
            const pEnd = pIdx * cycleHeight + pageH - mBottom;
            const pTop = pIdx * cycleHeight + mTopR;
            const relTop = rTop % cycleHeight;
            let desired = -1;
            if (relTop < mTopR - TOL) desired = pTop;
            else if (rBot > pEnd + TOL && Math.abs(rTop - pTop) > TOL) {
                desired = (pIdx + 1) * cycleHeight + mTopR;
            }
            if (desired !== -1) {
                const newMT = computeRequiredMarginTop(child, desired);
                if (newMT > (parseFloat(child.style.marginTop) || 0) + 1) {
                    child.style.marginTop = `${newMT}px`;
                    applyBlockMirrorMargin(child, dims, desired);
                    void child.offsetHeight;
                    wallChanged = true;
                }
            }
        }
        if (!wallChanged) break;
    }

    // ===== 8. FINAL PAGE COUNT =====
    void contentEl.offsetHeight;
    // Calculate page count from actual element positions (more accurate than scrollHeight)
    // Use the bottom edge of each element to determine which page it occupies.
    // Since flatPageIdx captures the highest page index, this yields correct page counts
    // even when sub‑pixel margins accumulate.
    const allChildrenFinal = Array.from(contentEl.children) as HTMLElement[];
    let lastPageIdx = 0;
    for (const child of allChildrenFinal) {
        if (child.offsetHeight > 0) {
            const bottom = child.offsetTop + child.offsetHeight;
            const flatPageIdx = Math.floor((bottom - 1) / cycleHeight);
            if (flatPageIdx > lastPageIdx) lastPageIdx = flatPageIdx;
        }
    }
    let finalCount = Math.max(1, lastPageIdx + 1);

    contentEl.style.minHeight = `${finalCount * cycleHeight}px`;

    if (onPageCountChange) onPageCountChange(finalCount);
};

// ═══════════════════════════════════════════════════════════════════
// M3 (2026-11-06): VÉSZ-IGAZÍTÁS — ha a executeLayout kivétellel szakad
// meg, a DOM félig tördelt állapotban marad, és a szöveg átlóg a margókon.
// Ez a minimális, robusztus passz minden elemet a saját oldalának
// tartalomtetejére / következő oldalra tol. A TextEditor a catch-ágban
// hívja, közvetlenül a hiba naplózása előtt.
// ═══════════════════════════════════════════════════════════════════
export const emergencyAlignToGrid = (contentEl: HTMLDivElement, dims: LayoutDimensions) => {
    try {
        const roundPx = (v: number) => Math.round(v);
        const pageH = roundPx(dims.pageHeightPx);
        const mTopR = roundPx(dims.mTop);
        const mBottom = roundPx(dims.mBottom);
        const cycleHeight = pageH + GAP_SIZE;

        for (let iter = 0; iter < 4; iter++) {
            let moved = false;
            const kids = Array.from(contentEl.children) as HTMLElement[];
            for (const child of kids) {
                if (child.offsetHeight === 0) continue;
                const rTop = child.offsetTop;
                const rBot = rTop + child.offsetHeight;
                const pIdx = Math.floor(rTop / cycleHeight);
                const pEnd = pIdx * cycleHeight + pageH - mBottom;
                const pTop = pIdx * cycleHeight + mTopR;
                const relTop = rTop % cycleHeight;

                let desired = -1;
                if (relTop < mTopR - 2) desired = pTop;
                else if (rBot > pEnd + 2 && Math.abs(rTop - pTop) > 2) desired = (pIdx + 1) * cycleHeight + mTopR;

                if (desired !== -1) {
                    const newMT = computeRequiredMarginTop(child, desired);
                    if (newMT > (parseFloat(child.style.marginTop) || 0) + 1) {
                        child.style.marginTop = `${newMT}px`;
                        applyBlockMirrorMargin(child, dims, desired);
                        void child.offsetHeight;
                        moved = true;
                    }
                }
            }
            if (!moved) break;
        }
    } catch { /* best effort — soha nem dobhat */ }
};

// ═══════════════════════════════════════════════════════════════════
// M4 (2026-11-10): BETONFAL-ŐR — olcsó ellenőrzés, hogy a tördelt
// állapotban lóg-e bármely elem a felső/alsó margóba vagy a lapok közti
// résbe. Háttér: a GÉPELÉS characterData-mutáció — nem strukturális —,
// a régi kód ilyenkor NEM rendezett újra (a MutationObserver csak
// childList-re, a handleInput pedig sehogyan nem hívott layoutot), így
// ha egy sor betelt és a böngésző automatikusan tördelt, a túlóló sor
// betűi a margó alá festettek, egészen a következő teljes tördelésig
// (Enter, paszta, formázás). A TextEditor minden input-eseménynél
// (a böngésző FESTÉSE ELŐTT) ezt a mérést hívja: ha átlépés van,
// AZONNAL lefuttatja a teljes executeLayout-ot — a böngésző tehát csak
// a kész, tördelt állapotot rajzolja ki, a margó "betonfal": rajta
// kívül csak a fejléc és a lábléc élhet (azok nem a folyamelem részei).
// A számítás PONTOSAN a 7d/2 VÉGSŐ MARGÓ-GARANCIA passz képleteit
// tükrözi (kerekített méretek, TOL=2, data-layout-fits figyelmen kívül).
// Olcsó: egy force-reflow + cache-elt offsetTop/offsetHeight olvasások —
// maga a böngésző is ugyanezt a layoutot számolja a festéshez.
// ═══════════════════════════════════════════════════════════════════
export const detectMarginViolation = (
    contentEl: HTMLDivElement,
    dims: LayoutDimensions
): boolean => {
    try {
        const roundPx = (v: number) => Math.round(v);
        const pageH = roundPx(dims.pageHeightPx);
        const mTopR = roundPx(dims.mTop);
        const mBottom = roundPx(dims.mBottom);
        const cycleHeight = pageH + GAP_SIZE;
        const TOL = 2;
        const children = contentEl.children;
        for (let ci = 0; ci < children.length; ci++) {
            const child = children[ci] as HTMLElement;
            if (child.offsetHeight === 0) continue;
            const rTop = child.offsetTop;
            const rBot = rTop + child.offsetHeight;
            const pIdx = Math.floor(rTop / cycleHeight);
            const pEnd = pIdx * cycleHeight + pageH - mBottom;
            const relTop = rTop % cycleHeight;
            if (relTop < mTopR - TOL) return true;                    // felső margóba lóg
            const bounds = getHorizontalTextBounds(dims, pIdx);
            if (child.offsetLeft < bounds.left - TOL) return true;    // bal kék vezetővonalon kívül
            if (child.offsetLeft + child.offsetWidth > bounds.right + TOL) return true; // jobb kék vezetővonalon kívül
            // Pontos oszlop: a vezetővonalon BELÜLRE tolódott, keskenyebb
            // szövegoszlop (Gemini-formázás után látott hiba) is sértés,
            // nem csak az átlógás. Szándékosan keskeny/eltolt elemek
            // (kép, táblázat, ábra, forgatókönyv-behúzás, többhasábos mód)
            // kivételek.
            const exactColumn = !(dims.columns && dims.columns > 1);
            const deliberate = Array.from(child.classList).some(name =>
                name.startsWith('screenplay-') || name.startsWith('resume-') ||
                name === 'author' || name === 'note');
            if (exactColumn && !deliberate &&
                !['IMG', 'VIDEO', 'CANVAS', 'SVG', 'TABLE', 'FIGURE'].includes(child.tagName)) {
                if (Math.abs(child.offsetLeft - bounds.left) > TOL) return true;   // nem a pontos bal szélen áll
                if (Math.abs(child.offsetWidth - bounds.width) > TOL) return true; // nem a pontos oszlopszélesség
            }
            if (rBot > pEnd + TOL) return true;                       // alsó margóba / következő lap területére lóg
            if (relTop > pageH - mBottom + TOL && relTop < cycleHeight - 2) return true; // lapok közti résben lakik
        }
        return false;
    } catch {
        return false; // sosem dobhat — a gépelés sosem akadhat el miatta
    }
};
