// Ez a fájl tartalmazza a Keresés és Csere logikáját, leválasztva a fő komponensről.
import { logger } from '../../services/loggerService';
import { AIFixSuggestion } from '../../types';
import { sanitizeEditorHtml } from './HtmlSanitizer';

export interface SearchResult {
    foundCount: number;
    matchNodes: { node: Node, match: RegExpExecArray }[];
}

// --- HELPER: Szöveg normalizálása összehasonlításhoz ---
const normalizeForFuzzy = (str: string): string => {
    return str.toLowerCase()
        .replace(/[\s\n\r\t\u00A0\u2060]+/g, '')
        .replace(/[.,;!?"'”„«»(){}\[\]\-\u00AD\u2060]/g, ''); // \u00AD soft hyphen; \u2060 M8 gondolatjel-ragasztás
};

// --- HELPER: HTML Normalizálás (Attribútumok nélkül) ---
const normalizeHtmlForSearch = (html: string): string => {
    return html
        .replace(/<[^>]+>/g, (tag) => {
            const tagName = tag.match(/<\/?\w+/);
            return tagName ? tagName[0] + '>' : tag;
        })
        .replace(/[\s\u2060]+/g, '') // M8: \u2060 (gondolatjel-ragasztás) is tiltakozó zaj
        .trim();
};

// --- HELPER: Szöveges keresés a DOM-ban (HTML tagek figyelmen kívül hagyásával) ---
const findTextRange = (root: HTMLElement, searchText: string, ignoreWhitespace: boolean = false, ignorePunctuation: boolean = false, superLoose: boolean = false): Range | null => {
    if (!searchText || !root) return null;

    // Ha kifejezetten kérünk egy módot, akkor csak azt futtatjuk
    if (ignoreWhitespace || ignorePunctuation || superLoose) {
        return findTextRangeStrategy(root, searchText, ignoreWhitespace, ignorePunctuation, superLoose);
    }

    // 1. PONTOS KERESÉS
    const rangeExact = findTextRangeStrategy(root, searchText, false);
    if (rangeExact) return rangeExact;

    // 2. LAZA KERESÉS
    const rangeLoose = findTextRangeStrategy(root, searchText, true);
    if (rangeLoose) return rangeLoose;

    // 3. FUZZY KERESÉS
    const rangeFuzzy = findTextRangeStrategy(root, searchText, true, true);
    if (rangeFuzzy) return rangeFuzzy;

    // 4. EXTRA LAZA KERESÉS (Csak a betűket és számokat nézzük)
    const rangeSuperLoose = findTextRangeStrategy(root, searchText, true, true, true);
    if (rangeSuperLoose) return rangeSuperLoose;

    return null;
};

// Belső stratégia megvalósítás
const findTextRangeStrategy = (root: HTMLElement, searchText: string, ignoreWhitespace: boolean, ignorePunctuation: boolean = false, superLoose: boolean = false): Range | null => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
        acceptNode: (node) => {
            if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
            if (node.nodeName === 'IMG') return NodeFilter.FILTER_ACCEPT;
            return NodeFilter.FILTER_SKIP;
        }
    });

    let node: Node | null;
    const nodes: { node: Node, start: number, end: number, text: string }[] = [];
    let fullText = "";

    while (node = walker.nextNode()) {
        let txt = "";
        if (node.nodeType === Node.TEXT_NODE) {
            txt = node.textContent || "";
        } else if (node.nodeName === 'IMG') {
            const img = node as HTMLImageElement;
            const id = img.getAttribute('data-id') || 'unknown';
            txt = `[[IMAGE|ID:${id}]]`;
        }
        
        if (txt.length > 0) {
            nodes.push({ node: node, start: fullText.length, end: fullText.length + txt.length, text: txt });
            fullText += txt;
        }
    }

    let searchTarget = searchText;
    if (superLoose || ignorePunctuation) {
        searchTarget = normalizeForFuzzy(searchText);
        if (superLoose) {
            searchTarget = searchTarget.replace(/[^a-z0-9áéíóöőúüű]/g, '');
        }

        let normalizedHaystack = "";
        let mapping: number[] = [];
        for (let i = 0; i < fullText.length; i++) {
            const char = fullText[i];
            let cleanChar = char.toLowerCase();
            if (superLoose) {
                cleanChar = cleanChar.replace(/[^a-z0-9áéíóöőúüű]/g, '');
                if (cleanChar) {
                    normalizedHaystack += cleanChar;
                    mapping.push(i);
                }
            } else if (!/[\s\n\r\t\u00A0.,;!?"'”„«»(){}\[\]\-\u00AD\u2060]/.test(char)) { // M8: \u2060 is kiszűrve
                normalizedHaystack += cleanChar;
                mapping.push(i);
            }
        }
        const foundIdx = normalizedHaystack.indexOf(searchTarget);
        if (foundIdx === -1) return null;
        return createRangeFromIndices(nodes, mapping[foundIdx], mapping[foundIdx + searchTarget.length - 1] + 1);

    } else if (ignoreWhitespace) {
        const compressedSearch = searchTarget.replace(/[\s\u2060]/g, ''); // M8: \u2060 (gondolatjel-ragasztás) is zaj
        let compressedHaystack = "";
        let mapping: number[] = [];
        for (let i = 0; i < fullText.length; i++) {
            if (!/[\s\u2060]/.test(fullText[i])) {
                compressedHaystack += fullText[i];
                mapping.push(i);
            }
        }
        const foundIdx = compressedHaystack.indexOf(compressedSearch);
        if (foundIdx === -1) return null;
        return createRangeFromIndices(nodes, mapping[foundIdx], mapping[foundIdx + compressedSearch.length - 1] + 1);
    } else {
        const index = fullText.indexOf(searchText);
        if (index === -1) return null;
        return createRangeFromIndices(nodes, index, index + searchText.length);
    }
};

const createRangeFromIndices = (nodes: any[], startIdx: number, endIdx: number): Range | null => {
    const range = document.createRange();
    let startNodeFound = false;
    let endNodeFound = false;

    for (const n of nodes) {
        if (!startNodeFound && startIdx >= n.start && startIdx < n.end) {
            range.setStart(n.node, startIdx - n.start);
            startNodeFound = true;
        }
        if (!endNodeFound && endIdx > n.start && endIdx <= n.end) {
            range.setEnd(n.node, endIdx - n.start);
            endNodeFound = true;
            break;
        }
    }
    if (startNodeFound && !endNodeFound && endIdx === nodes[nodes.length - 1].end) {
        const last = nodes[nodes.length - 1];
        range.setEnd(last.node, last.text.length);
        endNodeFound = true;
    }
    return (startNodeFound && endNodeFound) ? range : null;
};

// --- OKOS CSERE (Entry Point) ---

export interface SuggestionSourceAnchor { start: number; end: number; before: string; after: string; }
const mirrorText = (html: string): string => {
    const host = document.createElement('div'); host.innerHTML = html;
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    let value = '', node: Node | null;
    while ((node = walker.nextNode())) value += node.textContent || '';
    return value;
};
const anchorNormalize = (value: string): string =>
    value.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export const attachSuggestionSourceAnchors = <T extends AIFixSuggestion>(sourceHtml: string, suggestions: T[]): T[] => {
    const source = mirrorText(sourceHtml), clean = anchorNormalize(source);
    return suggestions.map(item => {
        const originalRaw = String(item.originalSnippet || '');
        // Text anchors must never flatten or span protected media/instruction objects.
        // Those suggestions keep the existing structural HTML replacement path.
        if (/<(?:img|video|audio|svg|object|iframe)\b|data:(?:image|video|audio)\/|data-layout-shift|data-(?:ai-)?instruction|__SAI_(?:IMAGE|MEDIA|INSTRUCTION)|\[\[(?:IMAGE|MEDIA|VIDEO|AUDIO|INSTRUCTION)|(?:IMAGE|MEDIA|INSTRUCTION)_PLACEHOLDER/i.test(originalRaw)) return item;
        const original = mirrorText(originalRaw), needle = anchorNormalize(original);
        if (!needle) return item;
        const anchors: SuggestionSourceAnchor[] = [];
        let at = 0;
        while (anchors.length < 12 && (at = clean.indexOf(needle, at)) >= 0) {
            let offset = 0, count = 0;
            while (offset < source.length && count < at) { const c = anchorNormalize(source[offset]); if (c) count += c.length; offset++; }
            if (!/^[^\p{L}\p{N}\s]/u.test(original)) while (offset < source.length && !anchorNormalize(source[offset])) offset++;
            const start = offset;
            while (offset < source.length && count < at + needle.length) { const c = anchorNormalize(source[offset]); if (c) count += c.length; offset++; }
            if (/[^\p{L}\p{N}\s]$/u.test(original)) while (offset < source.length && /[^\p{L}\p{N}\s]/u.test(source[offset])) offset++;
            const end = offset;
            anchors.push({ start, end, before: source.slice(Math.max(0, start - 100), start), after: source.slice(end, end + 100) });
            at += needle.length;
        }
        return anchors.length ? { ...item, sourceAnchors: anchors } : item;
    });
};
const findAnchoredRange = (container: HTMLElement, original: string, anchors: SuggestionSourceAnchor[]): Range | null => {
    const originalPlain = mirrorText(original);
    const includeLeadingPunctuation = /^[^\p{L}\p{N}\s]/u.test(originalPlain);
    const includeTrailingPunctuation = /[^\p{L}\p{N}\s]$/u.test(originalPlain);
    const current = mirrorText(container.innerHTML), needle = anchorNormalize(mirrorText(original)), clean = anchorNormalize(current);
    if (!needle) return null;
    const hits: Array<{ start: number; end: number; score: number; distance: number }> = [];
    let at = 0;
    while ((at = clean.indexOf(needle, at)) >= 0 && hits.length < 100) {
        let start = 0, count = 0;
        while (start < current.length && count < at) { const c = anchorNormalize(current[start]); if (c) count += c.length; start++; }
        if (!includeLeadingPunctuation) while (start < current.length && !anchorNormalize(current[start])) start++;
        let end = start, endCount = 0;
        while (end < current.length && endCount < needle.length) { const c = anchorNormalize(current[end]); if (c) endCount += c.length; end++; }
        if (includeLeadingPunctuation) while (start > 0 && /[^\p{L}\p{N}\s]/u.test(current[start - 1])) start--;
        if (includeTrailingPunctuation) while (end < current.length && /[^\p{L}\p{N}\s]/u.test(current[end])) end++;
        for (const anchor of anchors) {
            const before = anchorNormalize(current.slice(Math.max(0, start - 100), start));
            const after = anchorNormalize(current.slice(end, end + 100));
            const a = anchorNormalize(anchor.before), b = anchorNormalize(anchor.after);
            let score = 0, n = 0;
            while (score < a.length && score < before.length && a[a.length - 1 - score] === before[before.length - 1 - score]) score++;
            while (n < b.length && n < after.length && b[n] === after[n]) n++;
            hits.push({ start, end, score: score + n, distance: Math.abs(start - anchor.start) });
        }
        at += needle.length;
    }
    hits.sort((a,b) => b.score-a.score || a.distance-b.distance);
    if (!hits.length || (hits.length > 1 && hits[0].score === hits[1].score && hits[0].distance === hits[1].distance)) return null;
    const range = document.createRange(), walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    let node: Node | null, cursor = 0;
    let startPosition: { node: Node; offset: number } | null = null;
    let endPosition: { node: Node; offset: number } | null = null;
    while ((node = walker.nextNode())) {
        const len = (node.textContent || '').length;
        if (!startPosition && hits[0].start >= cursor && hits[0].start < cursor + len) {
            startPosition = { node, offset: hits[0].start - cursor };
        }
        if (!endPosition && hits[0].end > cursor && hits[0].end <= cursor + len) {
            endPosition = { node, offset: hits[0].end - cursor };
        }
        cursor += len;
        if (startPosition && endPosition) break;
    }
    // Mirror matches may cross inline wrappers. A DOM Range can span those nodes;
    // the previous implementation only completed a range inside one text node.
    if (!startPosition || !endPosition) return null;
    range.setStart(startPosition.node, startPosition.offset);
    range.setEnd(endPosition.node, endPosition.offset);
    const protectedNode = range.cloneContents().querySelector(
        'img, video, audio, svg, object, iframe, [data-layout-shift], [data-ai-instruction], [data-instruction-marker], [data-media-placeholder], [data-protected-placeholder]'
    );
    if (protectedNode) {
        logger.warn('Mirror rebase stopped: the current range crosses protected media or instruction content.', 'SearchManager');
        return null;
    }
    return range;
};

export interface SmartReplaceOptions {
    allowCrossBlock?: boolean;
    sourceAnchors?: SuggestionSourceAnchor[];
}


export const smartReplace = (container: HTMLElement, originalText: string, newHtml: string, options: SmartReplaceOptions = {}): boolean => {
    logger.info("SmartReplace indítása...", "SearchManager");

    // DETEKTÁLÁS: HTML alapú csere (Formázás)
    if (!options.sourceAnchors?.length && (/<[a-z][\s\S]*>/i.test(originalText) || originalText.includes('data-layout-shift'))) {
        return htmlReplace(container, originalText, newHtml);
    }

    try {
        // 1. Próbálkozás: Pontos vagy laza (whitespace-független) keresés
        let range = options.sourceAnchors?.length ? findAnchoredRange(container, originalText, options.sourceAnchors) : findTextRange(container, originalText);
        
        // 2. Mirror-anchor fallback: ha a környezeti horgony elavult vagy
        // két azonos előfordulás között nem tudott dönteni, egyetlen, egyértelmű
        // szövegtalálat még biztonságosan használható. Több találatnál továbbra is
        // fail-closed: soha nem cserélünk találomra.
        if (!range && options.sourceAnchors?.length) {
            const plainOriginal = mirrorText(originalText);
            const needle = anchorNormalize(plainOriginal);
            const currentMirror = mirrorText(container.innerHTML);
            const haystack = anchorNormalize(currentMirror);
            const first = needle ? haystack.indexOf(needle) : -1;
            const second = first >= 0 ? haystack.indexOf(needle, first + needle.length) : -1;
            if (first >= 0 && second < 0) {
                range = findTextRange(container, plainOriginal, true, true);
                if (range) logger.warn('SmartReplace: egyedi tükörszöveg-találat alapján biztonságos tartalékpozíció használva.', 'SearchManager');
            }
            if (!range) logger.warn('SmartReplace: a tükörhorgony és az egyedi tartalékkeresés sem adott biztonságos találatot; a javaslat változatlan maradt.', 'SearchManager');
        }
        if (!range && !options.sourceAnchors?.length) {
            logger.debug("SmartReplace: Pontos keresés sikertelen, próbálkozás laza módban...", "SearchManager");
            range = findTextRange(container, originalText, true);
        }

        // 3. Próbálkozás: Szuper-laza keresés (minden speciális karakter és írásjel figyelmen kívül hagyása)
        if (!range && !options.sourceAnchors?.length) {
            logger.debug("SmartReplace: Laza keresés sikertelen, próbálkozás szuper-laza módban...", "SearchManager");
            range = findTextRange(container, originalText, true, true);
        }

        if (!range) {
            logger.error("SmartReplace: A forrás szöveg nem található a DOM-ban még szuper-laza kereséssel sem.", "SearchManager");
            return false;
        }

        const closestBlock = (node: Node): Element | null => {
            let current: Node | null = node.nodeType === Node.ELEMENT_NODE ? node : node.parentNode;
            while (current && current !== container) {
                if (current.nodeType === Node.ELEMENT_NODE &&
                    ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'LI'].includes((current as Element).tagName)) {
                    return current as Element;
                }
                current = current.parentNode;
            }
            return null;
        };
        if (closestBlock(range.startContainer) !== closestBlock(range.endContainer)) {
            const startBlock = closestBlock(range.startContainer);
            const endBlock = closestBlock(range.endContainer);
            if (!options.allowCrossBlock || !startBlock || !endBlock) {
                logger.warn("SmartReplace elutasítva: a javaslat több HTML-blokkot érint; a kézirat szerkezete változatlan marad.", "SearchManager");
                return false;
            }

            // User-approved cross-block edits are safe only when the exact match
            // covers complete, contiguous leaf blocks. Never consume a partial
            // paragraph or an unrelated block between the endpoints.
            const prefix = document.createRange();
            prefix.selectNodeContents(startBlock);
            prefix.setEnd(range.startContainer, range.startOffset);
            const suffix = document.createRange();
            suffix.setStart(range.endContainer, range.endOffset);
            suffix.setEnd(endBlock, endBlock.childNodes.length);
            const atBlockBoundaries = !prefix.toString().trim() && !suffix.toString().trim();
            const blockTags = ['P','DIV','H1','H2','H3','H4','H5','H6','BLOCKQUOTE','LI'];
            const selector = blockTags.join(',');
            const allBlocks = Array.from(container.querySelectorAll(selector))
                .filter(block => !block.querySelector(selector));
            const startIndex = allBlocks.indexOf(startBlock);
            const endIndex = allBlocks.indexOf(endBlock);
            const selectedBlocks = startIndex >= 0 && endIndex > startIndex
                ? allBlocks.slice(startIndex, endIndex + 1)
                : [];
            const contiguous = selectedBlocks.length > 1 &&
                selectedBlocks[0] === startBlock &&
                selectedBlocks[selectedBlocks.length - 1] === endBlock;
            if (!atBlockBoundaries || !contiguous) {
                logger.warn("SmartReplace elutasítva: a többblokkos kijelölés nem teljes, összefüggő blokkokból áll.", "SearchManager");
                return false;
            }

            const host = document.createElement('div');
            host.innerHTML = sanitizeFormattingHtml(newHtml, true);
            const fragment = document.createDocumentFragment();
            while (host.firstChild) fragment.appendChild(host.firstChild);
            startBlock.parentNode?.insertBefore(fragment, startBlock);
            selectedBlocks.forEach(block => block.parentNode?.removeChild(block));
            container.normalize();
            logger.info("SmartReplace: felhasználó által jóváhagyott, teljes és összefüggő HTML-blokkok cserélve.", "SearchManager");
            return true;
        }

        logger.debug("SmartReplace: Hely megtalálva, csere végrehajtása...", "SearchManager");
        range.deleteContents();
        const tempDiv = document.createElement('div');
        // BIZTONSÁG (2026-12-11): az AI-válasz HTML-je tisztítva kerül a DOM-ba.
        tempDiv.innerHTML = sanitizeFormattingHtml(newHtml);
        const fragment = document.createDocumentFragment();
        while (tempDiv.firstChild) fragment.appendChild(tempDiv.firstChild);
        range.insertNode(fragment);
        container.normalize();
        logger.info("SmartReplace: Sikeres csere.", "SearchManager");
        return true;
    } catch (e) {
        logger.error(`SmartReplace Kritikus Hiba: ${e}`, "SearchManager");
        return false;
    }
};

/**
 * Rebase a held formatting chunk into an already assembled whole-document
 * formatting proposal. The lookup is anchored against the original manuscript,
 * while replacement is performed on a detached copy of the formatted result.
 */
export const mergeFormattingChunkIntoDocument = (
    formattedDocument: string,
    originalDocument: string,
    chunkOriginal: string,
    chunkSuggested: string
): string | null => {
    if (!formattedDocument || !originalDocument || !chunkOriginal || !chunkSuggested) return null;
    const anchorSuggestion = attachSuggestionSourceAnchors(originalDocument, [{
        id: 'held-format-merge',
        originalSnippet: chunkOriginal,
        suggestedSnippet: chunkSuggested,
        explanation: 'Held formatting chunk',
        type: 'Formázás'
    } as AIFixSuggestion])[0];
    if (!anchorSuggestion.sourceAnchors?.length) return null;
    const detached = document.createElement('div');
    detached.innerHTML = formattedDocument;
    const merged = smartReplace(detached, chunkOriginal, chunkSuggested, {
        allowCrossBlock: true,
        sourceAnchors: anchorSuggestion.sourceAnchors
    });
    return merged ? detached.innerHTML : null;
};

/**
 * Canonical structural comparison for full-document AI formatting.
 * Temporary suggestion/search wrappers are ignored; manuscript text,
 * formatting attributes, images and instruction markers are not.
 */
export const isSameDocumentContent = (container: HTMLElement, originalHtml: string): boolean => {
    try {
        const source = document.createElement('div');
        source.innerHTML = originalHtml;
        const canonicalNode = (node: Node): any => {
            if (node.nodeType === Node.TEXT_NODE) {
                const text = (node.textContent || '').replace(/\s+/g, ' ');
                return text ? ['#text', text] : null;
            }
            if (node.nodeType !== Node.ELEMENT_NODE) return null;
            const el = node as Element;
            if (el.classList.contains('search-highlight') || el.hasAttribute('data-suggestion-id')) {
                return { __transparentWrapper: true, children: canonicalChildren(el) };
            }
            const attrs = Array.from(el.attributes)
                .filter(attr => attr.name !== 'data-suggestion-id' && attr.name !== 'data-search-id')
                .map(attr => [attr.name, attr.value])
                .sort((a, b) => a[0].localeCompare(b[0]));
            return [el.tagName, attrs, canonicalChildren(el)];
        };
        const canonicalChildren = (parent: Node): any[] => Array.from(parent.childNodes).flatMap(child => {
            const value = canonicalNode(child);
            if (value === null) return [];
            if (value && value.__transparentWrapper) return value.children;
            return [value];
        });
        const currentTree = canonicalChildren(container);
        const sourceTree = canonicalChildren(source);
        return JSON.stringify(currentTree) === JSON.stringify(sourceTree);
    } catch {
        return false;
    }
};

// AI formatting may control typography and alignment, but never page geometry.
// Strip model-supplied offsets/sizing/transforms so it cannot move content outside
// the editor's immutable text area. Preserve typographic styles and paragraph alignment.
const sanitizeFormattingHtml = (html: string, wrapTopLevelBlocks = false): string => {
    const host = document.createElement('div');
    host.innerHTML = sanitizeEditorHtml(html);
    const geometry = [
        'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
        'margin-inline', 'margin-inline-start', 'margin-inline-end',
        'margin-block', 'margin-block-start', 'margin-block-end',
        'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
        'padding-inline', 'padding-inline-start', 'padding-inline-end',
        'padding-block', 'padding-block-start', 'padding-block-end',
        'text-indent', 'position', 'top', 'right', 'bottom', 'left', 'inset',
        'inset-inline', 'inset-inline-start', 'inset-inline-end',
        'inset-block', 'inset-block-start', 'inset-block-end',
        'transform', 'translate', 'rotate', 'scale', 'zoom',
        'width', 'min-width', 'max-width', 'height',
        'min-height', 'max-height', 'inline-size', 'min-inline-size', 'max-inline-size',
        'block-size', 'min-block-size', 'max-block-size', 'aspect-ratio',
        'float', 'clear', 'white-space', 'display',
        'flex', 'flex-basis', 'flex-direction', 'flex-flow', 'flex-grow', 'flex-shrink', 'flex-wrap',
        'grid', 'grid-area', 'grid-auto-columns', 'grid-auto-flow', 'grid-auto-rows',
        'grid-column', 'grid-column-end', 'grid-column-start', 'grid-row', 'grid-row-end', 'grid-row-start',
        'grid-template', 'grid-template-areas', 'grid-template-columns', 'grid-template-rows',
        'gap', 'row-gap', 'column-gap', 'justify-content', 'justify-items', 'justify-self',
        'align-content', 'align-items', 'align-self', 'order',
        'overflow', 'overflow-x', 'overflow-y', 'column-count', 'column-width',
        'direction', 'writing-mode', 'text-orientation', 'unicode-bidi',
        'letter-spacing', 'word-spacing', 'text-size-adjust'
    ];
    const elements = [host, ...Array.from(host.querySelectorAll('*'))] as HTMLElement[];
    elements.forEach(el => {
        geometry.forEach(property => el.style.removeProperty(property));
        el.removeAttribute('data-layout-shift-l');
        el.removeAttribute('data-layout-shift-r');
        el.removeAttribute('data-layout-split');
        el.removeAttribute('data-layout-fits');
        // AI-provided classes can activate application CSS with hidden layout offsets.
        // Formatting HTML keeps semantic tags and inline typography, not external layout classes.
        const safeClasses = Array.from(el.classList).filter(name =>
            ['instruction-highlight', 'instruction-video', 'author', 'note'].includes(name));
        if (safeClasses.length) el.className = safeClasses.join(' ');
        else el.removeAttribute('class');
        ['width', 'height', 'align', 'dir', 'nowrap', 'cellpadding', 'cellspacing'].forEach(attr => el.removeAttribute(attr));
        if (['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'TABLE', 'IMG', 'FIGURE'].includes(el.tagName)) {
            el.style.maxWidth = '100%';
            el.style.minWidth = '0';
            el.style.boxSizing = 'border-box';
        }
        // Browser default blockquote/list indentation is also page geometry.
        if (el.tagName === 'BLOCKQUOTE') {
            el.style.marginLeft = '0';
            el.style.marginRight = '0';
            el.style.paddingLeft = '1.5em';
            el.style.paddingRight = '0';
        }
        if (el.tagName === 'UL' || el.tagName === 'OL') {
            el.style.marginLeft = '0';
            el.style.marginRight = '0';
            el.style.paddingLeft = '1.5em';
            el.style.paddingRight = '0';
            el.style.listStylePosition = 'inside';
        }
        if (el.tagName === 'IMG' || el.tagName === 'TABLE') {
            el.style.maxWidth = '100%';
            el.style.boxSizing = 'border-box';
        }
        if (el.tagName === 'IMG') el.style.display = 'block';
        if (el.style.length === 0) el.removeAttribute('style');
    });
    if (wrapTopLevelBlocks) {
        const blockTags = ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'TABLE', 'FIGURE', 'HR', 'PRE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER'];
        let paragraph: HTMLParagraphElement | null = null;
        Array.from(host.childNodes).forEach(node => {
            const isBlock = node.nodeType === Node.ELEMENT_NODE && blockTags.includes((node as Element).tagName);
            if (isBlock) {
                paragraph = null;
                return;
            }
            if (!paragraph) {
                if (node.nodeType === Node.TEXT_NODE && !(node.textContent || '').trim()) return;
                paragraph = document.createElement('p');
                paragraph.style.maxWidth = '100%';
                paragraph.style.minWidth = '0';
                paragraph.style.boxSizing = 'border-box';
                host.insertBefore(paragraph, node);
            }
            paragraph.appendChild(node);
        });
    }
    return host.innerHTML;
};

// --- HTML CSERE
const htmlReplace = (container: HTMLElement, originalHtml: string, newHtml: string): boolean => {
    logger.info("HTML alapú csere indítása (Formázás mód)...", "SearchManager");

    // 1. Tiszta szöveg kinyerése az eredetiből
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = originalHtml;
    const plainOriginal = tempDiv.textContent || "";

    // Formatting may legitimately rebuild paragraphs, inline tags and editor layout
    // attributes while the AI request is running. Those DOM differences must not
    // block acceptance. Protect actual manuscript edits by comparing normalized text.
    const normalizeText = (value: string) => value
        // EditorLayoutEngine inserts these non-semantic layout controls when
        // splitting lines/pages. They must not make an unchanged manuscript stale.
        .replace(/[\u00ad\u2060\u200b\ufeff]/g, '')
        .replace(/[\u00a0\u202f\u2007]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (normalizeText(container.textContent || '') === normalizeText(plainOriginal)) {
        logger.info("Teljes dokumentumcsere: a kézirat szöveges pillanatképe egyezik.", "SearchManager");
        container.innerHTML = sanitizeFormattingHtml(newHtml, true);
        container.normalize();
        return true;
    }
    // A full-document formatting response may adjust punctuation/spacing. If the
    // complete manuscript still has the same ordered word sequence, replace it atomically.
    const documentWords = (value: string): string[] => {
        const matches = value.match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu);
        return matches ? Array.from(matches) : [];
    };
    const sourceDocumentWords = documentWords(plainOriginal);
    const currentDocumentWords = documentWords(container.textContent || '');
    const sameWholeDocumentWords = sourceDocumentWords.length > 0 &&
        sourceDocumentWords.length === currentDocumentWords.length &&
        sourceDocumentWords.every((word, index) => word.toLocaleLowerCase() === currentDocumentWords[index].toLocaleLowerCase());
    if (sameWholeDocumentWords) {
        logger.info('Teljes dokumentum formázása: a teljes kézirat szó-sorrendje változatlan; írásjel- és térközkülönbségek mellett is biztonságos csere.', 'SearchManager');
        container.innerHTML = sanitizeFormattingHtml(newHtml, true);
        container.normalize();
        return true;
    }
    // Chunk-level HTML replacement is permitted only inside one existing block.
    // A cross-block Range may delete whole paragraphs/lists between its endpoints.
    const range = findTextRange(container, plainOriginal);
    if (range) {
        const closestBlock = (node: Node): Element | null => {
            let current: Node | null = node.nodeType === Node.ELEMENT_NODE ? node : node.parentNode;
            while (current && current !== container) {
                if (current.nodeType === Node.ELEMENT_NODE &&
                    ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'LI'].includes((current as Element).tagName)) {
                    return current as Element;
                }
                current = current.parentNode;
            }
            return null;
        };
        const startBlock = closestBlock(range.startContainer);
        const endBlock = closestBlock(range.endContainer);
        if (startBlock !== endBlock) {
            // A chunk can span several paragraphs. Rebase it against the current document:
            // replace only the exact contiguous source blocks, never the whole manuscript.
            const words = (value: string): string[] => { const matches = value.match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu); return matches ? Array.from(matches) : []; };
            const selectedWords = words(range.toString());
            const expectedWords = words(plainOriginal);
            const sameSourceWords = selectedWords.length > 0 && selectedWords.length === expectedWords.length &&
                selectedWords.every((word, index) => word.toLocaleLowerCase() === expectedWords[index].toLocaleLowerCase());
            const startsAtBlockBeginning = !!startBlock && (() => {
                const prefix = document.createRange();
                prefix.selectNodeContents(startBlock);
                prefix.setEnd(range.startContainer, range.startOffset);
                return prefix.toString().trim().length === 0;
            })();
            const endsAtBlockEnd = !!endBlock && (() => {
                const suffix = document.createRange();
                suffix.setStart(range.endContainer, range.endOffset);
                suffix.setEnd(endBlock, endBlock.childNodes.length);
                return suffix.toString().trim().length === 0;
            })();

            // Editor pagination may place adjacent paragraphs under different page wrappers.
            // Compare the ordered block sequence in the live DOM instead of requiring one parent.
            const blockTags = ['P','DIV','H1','H2','H3','H4','H5','H6','BLOCKQUOTE','LI'];
            const allBlocks = Array.from(container.querySelectorAll(blockTags.join(',')))
                .filter(block => !block.querySelector(blockTags.join(',')));
            const startIndex = startBlock ? allBlocks.indexOf(startBlock) : -1;
            const endIndex = endBlock ? allBlocks.indexOf(endBlock) : -1;
            const orderedBlocks = startIndex >= 0 && endIndex >= startIndex
                ? allBlocks.slice(startIndex, endIndex + 1)
                : [];
            const contiguous = orderedBlocks.length > 0 &&
                orderedBlocks[0] === startBlock && orderedBlocks[orderedBlocks.length - 1] === endBlock;
            if (sameSourceWords && startsAtBlockBeginning && endsAtBlockEnd && contiguous) {
                const fragmentHost = document.createElement('div');
                fragmentHost.innerHTML = sanitizeFormattingHtml(newHtml, true);
                const fragment = document.createDocumentFragment();
                while (fragmentHost.firstChild) fragment.appendChild(fragmentHost.firstChild);
                startBlock!.parentNode?.insertBefore(fragment, startBlock!);
                orderedBlocks.forEach(block => block.parentNode?.removeChild(block));
                container.normalize();
                logger.info('Formatting chunk rebased across editor page wrappers; only exact source blocks replaced.', 'SearchManager');
                return true;
            }
            logger.warn('Formázási csomag elutasítva: a forrásblokk már módosult, vagy nem biztonságosan körülhatárolható.', 'SearchManager');
            return false;
        }
        logger.info("Megtaláltuk a formázandó szöveget egyetlen HTML-blokkon belül.", "SearchManager");
        range.deleteContents();
        const newFragment = document.createRange().createContextualFragment(sanitizeFormattingHtml(newHtml));
        range.insertNode(newFragment);
        container.normalize();
        return true;
    }

    logger.warn("Teljes dokumentumcsere elutasítva: a kézirat az AI-kérés óta megváltozott. A felhasználói módosítások megőrzése érdekében a javaslatot nem alkalmaztuk.", "SearchManager");
    return false;
};

// --- Search Modal Funkciók ---
export const clearSearchHighlights = (container: HTMLElement) => {
    if (!container) return;
    const highlights = Array.from(container.querySelectorAll('.search-highlight'));
    highlights.forEach(hl => {
        const parent = hl.parentNode;
        if (parent) {
            while (hl.firstChild) parent.insertBefore(hl.firstChild, hl);
            parent.removeChild(hl);
        }
    });
    container.normalize();
};

// ── HIBA JAVÍTÁS (2026-10-12, "Formázás eltűnik a kereső ablak bezárásakor") ──
// A felhasználó alkalmazhat formázást (color, backgroundColor, fontFamily, fontSize)
// a találatokon a "Formázás a találatokon" funkcióval. Ez a formázás a `.search-highlight`
// span-ok style attribútumában tárolódik. Amikor a felhasználó bezárja a kereső ablakot,
// a clearSearchHighlights() kicsomagolja ezeket a span-okat — de így a formázás ELVÉSZ.
//
// MEGOLDÁS: ez a függvény a `.search-highlight` span-okat "megmaradó" span-okká alakítja
// át (a class-t leveszi, de a style-t megtartja), így a clearSearchHighlights() már nem
// fogja kicsomagolni őket. Csak azokat a span-okat alakítja át, amiknek van formázó
// stílusuk — a tiszta (formázatlan) span-okat továbbra is kicsomagolja a clearSearchHighlights.
export const persistSearchHighlightStyles = (container: HTMLElement): number => {
    if (!container) return 0;
    const highlights = Array.from(container.querySelectorAll('.search-highlight')) as HTMLElement[];
    let persistedCount = 0;
    highlights.forEach(hl => {
        // Ellenőrizzük, hogy van-e formázó stílus a span-en
        const style = hl.style;
        const hasFormatting = style.color || style.backgroundColor ||
            style.fontFamily || style.fontSize ||
            style.fontWeight || style.fontStyle ||
            style.textDecoration;
        if (hasFormatting) {
            // Van formázás — alakítsuk át "megmaradó" span-ná
            hl.classList.remove('search-highlight');
            // Hozzáadunk egy data attribútumot, hogy jelezzük: ez egy formázott span
            hl.setAttribute('data-search-formatted', 'true');
            persistedCount++;
        }
        // Ha nincs formázás, nem csinálunk semmit — a clearSearchHighlights majd kicsomagolja
    });
    return persistedCount;
};

export const executeSearch = (container: HTMLElement, text: string, isCaseSensitive: boolean, occurrenceRatio?: number): number => {
    if (!text || !container) return 0;
    clearSearchHighlights(container);

    // ── H2 (2026-11-13): vezérlőkarakter-tűrő keresés ────────────────────────
    // A tördelőmotor VÉGLEGES részeként él a szövegben a lágy kötőjel (U+00AD,
    // M12 kényszerített szóelválasztás) és a WORD JOINER (U+2060, M8
    // párbeszéd-ragasztás). Ezeket a keresés KISZŰRI a keresett szövegből ÉS a
    // szövegcsomópontokból is (indextérképpel visszatérítve).
    //
    // ── M14 (2026-11-13): KERESZT-CSOMÓPONTOS KERESÉS ────────────────────────
    // A tördelőmotor oldaltörésnél a blokkokat KÉT csomópontra vághatja
    // (splitElementAt + findWordBoundary: a vágás szóköznél vagy LÁGY KÖTŐJELNÉL
    // esik — így egy szó két szövegcsomópontba kerülhet: „Koccin\u00AD” | „tanak”).
    // A korábbi, csomópontonkénti keresés ezeket a szavakat NEM találta.
    //
    // MOST: a teljes szöveget egy ÖSSZEFŰZÖTT másolatban keressük:
    //   • ugyanazon blokkon belül a csomópontok közvetlenül illeszkednek
    //     (színezett span-ek határán átnyúló szavak is megtalálhatók);
    //   • a tördelőmotor folytatás-blokkja (data-layout-split="true", közvetlen
    //     testvér) szintén közvetlenül illeszkedik — az oldaltörésnél kettévágott
    //     szó így összeáll;
    //   • minden EGYÉB blokthatárra \n elválasztó kerül (a keresett szöveg sosem
    //     tartalmaz újsort → fals egyezés lehetetlen);
    //   • NBSP → szóköz normálás (az M8 párbeszéd-ragasztás utáni „– szó”
    //     keresés is működik).
    // A találatokat csomópontonkénti SZAKASZOKRA bontjuk; minden szakasz saját
    // kiemelő span-t kap (a látvány összeáll), a találati listában mégis EGY
    // sorként jelenik meg (search-highlight-seg jelölés, M14).
    const stripCtrl = (s: string): string => s.replace(/[\u00AD\u2060]/g, '').replace(/\u00A0/g, ' ');
    const needle = stripCtrl(text);
    if (!needle) return 0;

    // 1) Szövegcsomópontok gyűjtése dokumentum-sorrendben + blokk-hozzárendelés
    interface NodeInfo {
        node: Text;
        block: Element | null;
        raw: string;
        clean: string;
        map: number[];      // clean[i] → raw-pozíció
        start: number;      // összefűzött kezdőpozíció
        end: number;
    }
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
    const nodes: NodeInfo[] = [];

    const blockOf = (n: Node): Element | null => {
        let cur: Node | null = n;
        while (cur && cur.parentNode && cur.parentNode !== container) cur = cur.parentNode;
        return cur && cur.nodeType === Node.ELEMENT_NODE ? (cur as Element) : null;
    };

    let fullText = '';
    let prevBlock: Element | null = null;
    let walkNode: Node | null;
    while ((walkNode = walker.nextNode())) {
        const t = walkNode as Text;
        const raw = t.nodeValue || '';
        if (!raw) continue;
        const block = blockOf(t);

        if (nodes.length > 0) {
            const sameBlock = block !== null && block === prevBlock;
            // A tördelőmotor folytatása: a split-blokk közvetlenül az előző
            // testvér után kerül a DOM-ba (splitElementAt: el.after(secondPart))
            const isSplitContinuation = block !== null && prevBlock !== null &&
                block.getAttribute('data-layout-split') === 'true' &&
                block.previousElementSibling === prevBlock;
            if (!sameBlock && !isSplitContinuation) {
                fullText += '\n'; // nem illeszkedő elválasztó blokkok között
            }
        }
        prevBlock = block;

        const map: number[] = [];
        let clean = '';
        for (let oi = 0; oi < raw.length; oi++) {
            const code = raw.charCodeAt(oi);
            if (code === 0x00AD || code === 0x2060) continue; // vezérlőkarakter
            map.push(oi);
            clean += code === 0x00A0 ? ' ' : raw[oi];
        }
        if (!clean) continue;
        nodes.push({ node: t, block, raw, clean, map, start: fullText.length, end: fullText.length + clean.length });
        fullText += clean;
    }

    if (nodes.length === 0) return 0;

    // 2) Minden előfordulás megkeresése az összefűzött szövegben
    const haystack = isCaseSensitive ? fullText : fullText.toLowerCase();
    const searchNeedle = isCaseSensitive ? needle : needle.toLowerCase();
    const matches: { start: number; end: number }[] = [];
    let from = 0;
    for (;;) {
        const idx = haystack.indexOf(searchNeedle, from);
        if (idx === -1) break;
        matches.push({ start: idx, end: idx + needle.length });
        from = idx + Math.max(1, needle.length); // átfedő találatok kizárása
    }
    if (matches.length === 0) return 0;

    // 3) Találatok → csomópontonkénti szakaszok (a dok-sorrendben első a fő)
    interface Seg { node: Text; rawStart: number; rawEnd: number; primary: boolean; matchId: string }
    const segs: Seg[] = [];
    matches.forEach((mt, mi) => {
        const matchId = `search-match-${mi}`;
        let firstOfMatch = true;
        for (const info of nodes) {
            if (mt.end <= info.start || mt.start >= info.end) continue;
            const cStart = Math.max(0, mt.start - info.start);
            const cEnd = Math.min(info.clean.length, mt.end - info.start);
            if (cEnd <= cStart) continue;
            const rawStart = info.map[cStart];
            const rawEnd = (cEnd - 1 < info.map.length ? info.map[cEnd - 1] : info.raw.length - 1) + 1;
            segs.push({ node: info.node, rawStart, rawEnd, primary: firstOfMatch, matchId });
            firstOfMatch = false;
        }
    });
    if (segs.length === 0) return 0;

    // 4) Kiemelések alkalmazása — csomópontonként FORDÍTOTT sorrendben
    //    (az utolsó szakasz csomagolása után az előtte álló szöveg külön
    //    csomópontra kerül, benne a korábbi szakaszokkal — a H2 mintája)
    const byNode = new Map<Text, Seg[]>();
    for (const s of segs) {
        if (!byNode.has(s.node)) byNode.set(s.node, []);
        byNode.get(s.node)!.push(s);
    }
    let foundCount = 0;
    byNode.forEach((list) => {
        let target: Text = list[0].node;
        for (let i = list.length - 1; i >= 0; i--) {
            const seg = list[i];
            const parent = target.parentNode;
            if (!parent) break;
            try {
                const full = target.nodeValue || '';
                const span = document.createElement('span');
                span.className = seg.primary ? 'search-highlight' : 'search-highlight search-highlight-seg';
                span.setAttribute('data-match-id', seg.matchId);
                span.textContent = full.substring(seg.rawStart, seg.rawEnd);
                const afterText = full.substring(seg.rawEnd);
                const beforeText = full.substring(0, seg.rawStart);
                const afterNode = document.createTextNode(afterText);
                parent.replaceChild(afterNode, target);
                parent.insertBefore(span, afterNode);
                const beforeNode = document.createTextNode(beforeText);
                parent.insertBefore(beforeNode, span);
                target = beforeNode;
                if (seg.primary) foundCount++;
            } catch (e) { break; }
        }
    });

    if (foundCount > 0) {
        setTimeout(() => {
            const matches = Array.from(container.querySelectorAll('.search-highlight:not(.search-highlight-seg)'));
            const target = occurrenceRatio !== undefined && matches.length > 1
                ? matches[Math.min(matches.length - 1, Math.max(0, Math.floor(occurrenceRatio * matches.length)))]
                : matches[0];
            if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 100);
    }
    return foundCount;
};

// ── HIBA JAVÍTÁS (2026-10-12, "Oldalpanel a találatok megjelenítéséhez") ──
// Új függvény: visszaadja az összes találatot a szövegkörnyezettel együtt,
// hogy a UI oldalsó panelban meg tudja jeleníteni őket (hasonlóan az AI javaslatokhoz).
export interface SearchMatchInfo {
    index: number;          // sorszám (1-től)
    matchedText: string;    // a találat szövege
    beforeContext: string;  // szöveg a találat előtt (max 40 karakter)
    afterContext: string;   // szöveg a találat után (max 40 karakter)
    element: HTMLElement;   // a találat elem (a UI-ba scroll-ozáshoz)
    blockContext: string;   // a blokk (bekezdés) szövege, amiben a találat van
}

export const getSearchMatches = (container: HTMLElement): SearchMatchInfo[] => {
    if (!container) return [];
    // M14: a kereszt-csomópontos találatok folytatási szakaszai
    // (search-highlight-seg) NEM kerülnek be — egy többszakaszos találat
    // EGY sorként jelenik meg a listában.
    const highlights = Array.from(container.querySelectorAll('.search-highlight:not(.search-highlight-seg)')) as HTMLElement[];
    const matches: SearchMatchInfo[] = [];
    highlights.forEach((hl, idx) => {
        const el = hl as HTMLElement;
        const matchedText = el.textContent || '';
        // Szövegkörnyezet: előző és következő testvér node-ok szövege
        let beforeContext = '';
        let afterContext = '';
        let prevNode = el.previousSibling;
        while (prevNode) {
            const txt = prevNode.textContent || '';
            if (txt) {
                beforeContext = txt + beforeContext;
                if (beforeContext.length >= 40) {
                    beforeContext = beforeContext.slice(-40);
                    break;
                }
            }
            prevNode = prevNode.previousSibling;
        }
        let nextNode = el.nextSibling;
        while (nextNode) {
            const txt = nextNode.textContent || '';
            if (txt) {
                afterContext += txt;
                if (afterContext.length >= 40) {
                    afterContext = afterContext.slice(0, 40);
                    break;
                }
            }
            nextNode = nextNode.nextSibling;
        }
        // A blokk (bekezdés) szövege, amiben a találat van
        const block = el.closest('p, h1, h2, h3, h4, h5, h6, blockquote, li, div');
        const blockContext = block ? (block.textContent || '').trim().slice(0, 120) : '';
        matches.push({
            index: idx + 1,
            matchedText,
            beforeContext,
            afterContext,
            element: el,
            blockContext,
        });
    });
    return matches;
};

/** Egy adott találat elemre görget. */
export const scrollToMatch = (element: HTMLElement): void => {
    try {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // Rövid ideig kiemeljük a találatot
        element.classList.add('search-highlight-active');
        setTimeout(() => {
            element.classList.remove('search-highlight-active');
        }, 1500);
    } catch (e) {
        logger.warn(`Nem sikerült a találatra görgetni: ${e}`, "SearchManager");
    }
};

export const executeReplace = (container: HTMLElement, replaceText: string, replaceAll: boolean): number => {
    const highlights = Array.from(container.querySelectorAll('.search-highlight'));
    if (highlights.length === 0) return 0;
    let count = 0;

    // M14: KERESZT-CSOMÓPONTOS találatok csere-logikája.
    // Egy több szakaszra bontott találatnál a FŐ szakasz kapja a csere-
    // szöveget, a folytatási szakaszok (search-highlight-seg) TÖRLŐDNEK —
    // így pl. az oldaltörésnél kettévágott szó helyén pontosan egy
    // csere-szöveg marad, nem kettő.
    if (!replaceAll) {
        // Egyetlen csere: a dok-sorrendben első kiemelés (ez mindig FŐ
        // szakasz — a folytatás sosem előzheti meg a fő szakaszt) + az azonos
        // data-match-id-jú folytatások törlése
        const primary = highlights[0] as HTMLElement;
        const matchId = primary.getAttribute('data-match-id');
        if (primary.parentNode) {
            try {
                primary.parentNode.replaceChild(document.createTextNode(replaceText), primary);
                count++;
            } catch (e) { /* nem csere, csak kimarad */ }
        }
        if (matchId) {
            container.querySelectorAll(`[data-match-id="${matchId}"]`).forEach(el => {
                if (el !== primary && el.parentNode) {
                    try { el.parentNode.replaceChild(document.createTextNode(''), el); } catch (e) { /* ignore */ }
                }
            });
        }
        container.normalize();
        return count;
    }

    // Összes csere: a fő szakaszok → csere-szöveg, a folytatások → törlés
    highlights.forEach(hl => {
        if (hl.parentNode) {
            try {
                const isSeg = hl.classList.contains('search-highlight-seg');
                hl.parentNode.replaceChild(document.createTextNode(isSeg ? '' : replaceText), hl);
                if (!isSeg) count++;
            } catch (e) { }
        }
    });
    container.normalize();
    return count;
};
const suggestionMarkerSnapshots = new WeakMap<Element, string>();

const stampSuggestionMarker = (element: Element, suggestionId: string): void => {
    element.setAttribute('data-suggestion-id', suggestionId);
    const snapshot = element.innerHTML;
    element.setAttribute('data-suggestion-original', snapshot);
    suggestionMarkerSnapshots.set(element, snapshot);
};

export const hasSuggestionMarker = (container: HTMLElement, suggestionId: string): boolean =>
    Array.from(container.querySelectorAll('[data-suggestion-id]')).some(el => el.getAttribute('data-suggestion-id') === suggestionId);

export const markSuggestionsInDom = (container: HTMLElement, suggestions: AIFixSuggestion[]): void => {
    suggestions.forEach(s => {
        try {
            // Partial results are replayed after every chunk. Never wrap the same
            // suggestion twice: nested markers corrupt snapshots and acceptance.
            const existingMarker = Array.from(container.querySelectorAll('[data-suggestion-id]'))
                .find(el => el.getAttribute('data-suggestion-id') === s.id);
            if (existingMarker) {
                if (!suggestionMarkerSnapshots.has(existingMarker)) {
                    const stored = existingMarker.getAttribute('data-suggestion-original');
                    if (stored !== null) suggestionMarkerSnapshots.set(existingMarker, stored);
                    else stampSuggestionMarker(existingMarker, s.id);
                }
                return;
            }
            // 1. PRÓBÁLKOZÁS: data-suggestion-id alapján (ha az AI visszaadta)
            const idMatch = s.originalSnippet.match(/data-suggestion-id="([^"]+)"/);
            if (idMatch && idMatch[1]) {
                const markerId = idMatch[1];
                const targetEl = container.querySelector(`[data-suggestion-id="${markerId}"]`);
                if (targetEl) {
                    logger.debug(`Javaslat beazonosítva ID alapján: ${markerId}`, "SearchManager");
                    // Ha már van rajta marker, ne tegyünk rá újat (vagy cseréljük le)
                    if (targetEl.classList.contains('suggestion-marker')) {
                        stampSuggestionMarker(targetEl, s.id); // Frissítjük a végleges ID-t és az eredeti tartalom-pillanatképet
                        return;
                    }
                    // Különben csomagoljuk be vagy jelöljük meg
                    targetEl.classList.add('suggestion-marker');
                    stampSuggestionMarker(targetEl, s.id);
                    return;
                }
            }

            // 2. PRÓBÁLKOZÁS: Hagyományos szövegkeresés (Fallback)
            const range = findTextRange(container, s.originalSnippet);
            if (range) {
                // Ellenőrizzük, hogy a tartomány átível-e blokkokon
                const startBlock = (range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer : range.startContainer.parentNode) as HTMLElement;
                const endBlock = (range.endContainer.nodeType === Node.ELEMENT_NODE ? range.endContainer : range.endContainer.parentNode) as HTMLElement;
                
                const isBlockLevel = (node: Node) => ['P', 'DIV', 'H1', 'H2', 'H3', 'BLOCKQUOTE', 'LI'].includes(node.nodeName);
                const hasBlockAncestor = (n: Node) => {
                    let curr: Node | null = n;
                    while(curr && curr !== container) {
                        if (isBlockLevel(curr)) return true;
                        curr = curr.parentNode;
                    }
                    return false;
                };

                // Ha egyetlen text node-on belül van, egyszerű surroundContents
                if (range.startContainer === range.endContainer && range.startContainer.nodeType === Node.TEXT_NODE) {
                    const wrapper = document.createElement('span');
                    wrapper.setAttribute('data-suggestion-id', s.id);
                    wrapper.className = 'suggestion-marker';
                    range.surroundContents(wrapper);
                    stampSuggestionMarker(wrapper, s.id);
                } else {
                    // Több inline node ugyanazon bekezdésen belül biztonságosan
                    // jelölhető. Különböző blokkokat átfogó tartományt viszont
                    // NEM emelünk ki egy új DIV-be: az korábban a bekezdésből
                    // kiszakíthatta a szöveget, eltolhatta a megjelenést, és
                    // emiatt az előnézet/elfogadás helye is elveszhetett.
                    const closestTextBlock = (node: Node): Node | null => {
                        let current: Node | null = node.nodeType === Node.ELEMENT_NODE ? node : node.parentNode;
                        while (current && current !== container) {
                            if (['P', 'DIV', 'H1', 'H2', 'H3', 'BLOCKQUOTE', 'LI'].includes(current.nodeName)) return current;
                            current = current.parentNode;
                        }
                        return null;
                    };
                    const startBlock = closestTextBlock(range.startContainer);
                    const endBlock = closestTextBlock(range.endContainer);
                    if (startBlock && endBlock && startBlock !== endBlock) {
                        // Only wrap complete sibling blocks; partial paragraphs stay untouched.
                        const startPrefix = document.createRange();
                        startPrefix.selectNodeContents(startBlock);
                        startPrefix.setEnd(range.startContainer, range.startOffset);
                        const endSuffix = document.createRange();
                        endSuffix.selectNodeContents(endBlock);
                        endSuffix.setStart(range.endContainer, range.endOffset);
                        const parent = startBlock.parentNode;
                        if (!parent || parent !== endBlock.parentNode || startPrefix.toString().trim() || endSuffix.toString().trim()) return;
                        const selectedBlocks: Node[] = [];
                        let current: Node | null = startBlock;
                        while (current) {
                            selectedBlocks.push(current);
                            if (current === endBlock) break;
                            current = current.nextSibling;
                        }
                        if (selectedBlocks[selectedBlocks.length - 1] !== endBlock || selectedBlocks.some(node => node.nodeType !== Node.ELEMENT_NODE || !['P','DIV','H1','H2','H3','BLOCKQUOTE','LI'].includes((node as Element).tagName))) return;
                        // Cross-block ranges are intentionally NOT extracted or wrapped.
                        // Range.extractContents() can omit paragraph shells when endpoints
                        // sit inside text nodes, concatenating paragraphs and corrupting layout.
                        // Keep the live manuscript DOM untouched; htmlReplace verifies the
                        // text snapshot and applies the complete formatting only on acceptance.
                        logger.debug('Cross-block suggestion left unmarked to preserve paragraph DOM (' + s.id + ').', 'SearchManager');
                        return;
                    }

                    // Egyetlen blokkon belül a fragment biztonságosan körülvehető.
                    const fragment = range.extractContents();
                    
                    // Megnézzük, van-e benne blokk szintű elem
                    const containsBlocks = Array.from(fragment.childNodes).some(n => isBlockLevel(n));
                    
                    if (containsBlocks) {
                        // Ha blokkokat tartalmaz, egy DIV-be csomagoljuk, és a legközelebbi blokk SZINTRE szúrjuk be
                        const wrapper = document.createElement('div');
                        wrapper.setAttribute('data-suggestion-id', s.id);
                        wrapper.className = 'suggestion-marker block-marker';
                        wrapper.appendChild(fragment);
                        stampSuggestionMarker(wrapper, s.id);
                        
                        // Keressük meg a beszúrási pontot, ami nem egy P-n belül van (elkerüljük a P-ben P hibát)
                        let insertPoint = range.startContainer;
                        while (insertPoint.parentNode && insertPoint.parentNode !== container && insertPoint.parentNode.nodeName === 'P') {
                            insertPoint = insertPoint.parentNode;
                        }
                        
                        if (insertPoint.parentNode) {
                            insertPoint.parentNode.insertBefore(wrapper, insertPoint.nextSibling);
                        } else {
                            container.appendChild(wrapper);
                        }
                    } else {
                        // Csak inline elemek/szöveg, mehet SPAN-ba
                        const wrapper = document.createElement('span');
                        wrapper.setAttribute('data-suggestion-id', s.id);
                        wrapper.className = 'suggestion-marker';
                        wrapper.appendChild(fragment);
                        stampSuggestionMarker(wrapper, s.id);
                        range.insertNode(wrapper);
                    }
                }
                logger.debug(`Javaslat megjelölve: ${s.id}`, "SearchManager");
            }
        } catch (e) {
            logger.warn(`Nem sikerült megjelölni a javaslatot (ID: ${s.id}): ${e}`, "SearchManager");
        }
    });
};

export const replaceByMarker = (container: HTMLElement, suggestionId: string, newHtml: string): boolean => {
    const marker = Array.from(container.querySelectorAll('[data-suggestion-id]')).find(el => el.getAttribute('data-suggestion-id') === suggestionId) as HTMLElement | undefined;
    if (!marker) {
        logger.debug(`Marker nem található: ${suggestionId}`, "SearchManager");
        return false;
    }
    const originalSnapshot = suggestionMarkerSnapshots.get(marker) ?? marker.getAttribute('data-suggestion-original') ?? undefined;
    if (originalSnapshot === undefined) {
        logger.warn("Elavult AI-javaslat: hi?nyzik az eredeti tartalom-pillanatk?p.", "SearchManager");
        return false;
    }
    // Az ?rtalmatlan DOM-normaliz?l?s m?dos?thatja az innerHTML-t.
    // Csak a t?nyleges sz?vegtartalom v?ltoz?sa miatt utas?tjuk el.
    const snapshotNode = document.createElement("div");
    snapshotNode.innerHTML = originalSnapshot;
    const normalizeMarkerText = (value: string | null) => (value || '')
        .replace(/[\u00a0\u202f\u2007]/g, ' ')
        .replace(/[\t\r\n ]+/g, ' ')
        .trim();
    if (normalizeMarkerText(marker.textContent) !== normalizeMarkerText(snapshotNode.textContent)) {
        logger.warn("Elavult AI-javaslat: a megjel?lt sz?vegtartalom t?nylegesen megv?ltozott.", "SearchManager");
        return false;
    }
    try {
        const tempDiv = document.createElement('div');
        // Marker acceptance must use the same page-geometry wall as htmlReplace.
        // Previously this path preserved AI margins/transforms/classes, so an
        // accepted formatting chunk could cross the blue text-column guide even
        // though the identical smartReplace path was constrained.
        const markerBlock = marker.tagName === 'SPAN'
            ? marker.closest('p, div, h1, h2, h3, blockquote')
            : null;
        const markerCoversBlock = !!markerBlock &&
            (marker.textContent || '').trim() === (markerBlock.textContent || '').trim();
        const wrapTopLevelBlocks = marker.parentNode === container ||
            (!!markerBlock && markerBlock.parentNode === container &&
                (markerCoversBlock || /<\s*(p|div|h[1-6]|blockquote|ul|ol|table|figure|pre)\b/i.test(newHtml)));
        tempDiv.innerHTML = sanitizeFormattingHtml(newHtml.replace(/>\s+</g, '><').trim(), wrapTopLevelBlocks);

        // Ha a marker egy blokk, és a javaslat is az, akkor a markert magát cseréljük
        // Segít elkerülni a <p><p>...</p></p> jellegű beágyazódást
        const isBlockLevel = (el: Element) => ['P', 'DIV', 'H1', 'H2', 'H3', 'BLOCKQUOTE'].includes(el.tagName);

        let targetForReplacement: Element = marker;
        const firstNewChild = tempDiv.firstElementChild;

        // Ha a marker egy span (amit mi tettünk oda wrappernek), de a javaslat egy egész bekezdés
        if (marker.tagName === 'SPAN' && firstNewChild && isBlockLevel(firstNewChild)) {
            const blockParent = marker.closest('p, div, h1, h2, h3, blockquote');
            if (blockParent && blockParent !== container) targetForReplacement = blockParent;
        }

        const parent = targetForReplacement.parentNode;
        if (!parent) return false;

        const fragment = document.createDocumentFragment();
        while (tempDiv.firstChild) {
            fragment.appendChild(tempDiv.firstChild);
        }

        parent.replaceChild(fragment, targetForReplacement);
        container.normalize();
        logger.info(`Sikeres csere marker alapján: ${suggestionId}`, "SearchManager");
        return true;
    } catch (e) {
        logger.error(`Hiba a marker alapú cserénél: ${e}`, "SearchManager");
        return false;
    }
};
