// AI Szövegfeldolgozó segédfüggvények
// import { HarmCategory, HarmBlockThreshold, SafetySetting } from "@google/genai";
export enum HarmCategory {
    HARM_CATEGORY_HARASSMENT = "HARM_CATEGORY_HARASSMENT",
    HARM_CATEGORY_HATE_SPEECH = "HARM_CATEGORY_HATE_SPEECH",
    HARM_CATEGORY_SEXUALLY_EXPLICIT = "HARM_CATEGORY_SEXUALLY_EXPLICIT",
    HARM_CATEGORY_DANGEROUS_CONTENT = "HARM_CATEGORY_DANGEROUS_CONTENT",
    HARM_CATEGORY_CIVIC_INTEGRITY = "HARM_CATEGORY_CIVIC_INTEGRITY"
}
export enum HarmBlockThreshold {
    BLOCK_NONE = "BLOCK_NONE",
    BLOCK_LOW_AND_ABOVE = "BLOCK_LOW_AND_ABOVE",
    BLOCK_MEDIUM_AND_ABOVE = "BLOCK_MEDIUM_AND_ABOVE",
    BLOCK_ONLY_HIGH = "BLOCK_ONLY_HIGH"
}
export interface SafetySetting {
    category: HarmCategory;
    threshold: HarmBlockThreshold;
}


import { logger } from '../loggerService';
import { ProviderError } from './providerError';

export const stripHtml = (html: string): string => {
    if (typeof document === 'undefined') return html;
    const tmp = document.createElement("DIV");
    tmp.innerHTML = html;
    // M12 (2026-11-13): a tördelőmotor vezérlőkaraktereit kiszűrjük a kinyert
    // szövegből — nem tartoznak a valódi tartalomhoz:
    //   • U+00AD lágy kötőjel (M12 kényszerített szóelválasztás),
    //   • U+2060 word joiner (M8 gondolatjel-ragasztás).
    // (TTS felolvasás, AI-kontextus, txt/md export, hosszmérés.)
    return (tmp.textContent || tmp.innerText || "").replace(/[\u00AD\u2060]/g, '');
};

export const simplifyHtmlForAI = (html: string): string => {
    if (!html) return "";
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;

    // JAVÍTÁS (2026-11-04, zavaró elemek eltávolítása): HTML megjegyzések
    // (<!-- -->), script és style tagek, és a data-instruction attribútumok
    // tartalmának eltávolítása — ezek zavarhatják a modelleket. A megjegyzések
    // különösen problémásak, mert a modell megpróbálhatja értelmezni őket
    // (pl. <!--[if IE]> feltételes megjegyzések), és felesleges tokeneket
    // fogyasztanak. A script/style tagek tartalma szintén felesleges az
    // irodalmi szövegfeldolgozásnál.
    const walker = document.createTreeWalker(tempDiv, NodeFilter.SHOW_COMMENT);
    const commentNodes: Comment[] = [];
    while (walker.nextNode()) {
        commentNodes.push(walker.currentNode as Comment);
    }
    commentNodes.forEach(c => c.remove());

    // Script és style tagek eltávolítása (tartalmukkal együtt).
    tempDiv.querySelectorAll('script, style, noscript').forEach(el => el.remove());

    // HIBA JAVÍTÁS (2026-10-28): Korábban az ÖSSZES HTML attribútumot
    // megtartottuk (style, class, data-*, src, stb.), ami hatalmas szöveg-
    // növekedést okozott (pl. 18870 kar. → 332092 kar.). A felhasználó
    // panasza szerint "a képeket is elküldi szöveges feldolgozásra" és
    // "egy modell se kapjon felesleges információkat".
    //
    // HIBA JAVÍTÁS (2026-10-28, MÁSODIK KÖR): A korábbi javítás megtartotta
    // az összes HTML tag-et (<span>, <b>, <i>, stb.), csak az attribútumokat
    // távolította el. De a HTML tagek is növelik a szöveg hosszát (pl.
    // "<h1 data-type="title"><b><span><span><span><span><span>Króm és Kéj</span>&nbsp;</span></span></span></span></b></h1>"
    // 58182 kar. lett). A felhasználó szerint a teszt szöveg 18870 kar. —
    // ez a szöveges tartalom (HTML tagek nélkül).
    //
    // MEGOLDÁS: a felesleges HTML tageket "kicsomagoljuk" (csak a szöveget
    // tartjuk meg), csak a strukturálisan fontos tageket hagyjuk meg:
    // - <h1>, <h2>, <h3>, <h4>, <h5>, <h6> — címsorok (attribútum nélkül)
    // - <p> — bekezdések
    // - <br> — sortörések
    // - <img> — képek (csak alt attribútum)
    // - <a> — linkek (csak href attribútum)
    // - <ul>, <ol>, <li> — listák
    // - <blockquote> — idézetek
    // - <table>, <tr>, <td>, <th> — táblázatok
    //
    // KICSOMAGOLJUK (csak a szöveget tartjuk meg):
    // - <span>, <b>, <i>, <strong>, <em>, <u>, <s>, <small>, <sub>, <sup>
    // - <font>, <mark>, <del>, <ins>, <code>, <pre>
    // - <div> — csak a tartalom
    // - minden egyéb ismeretlen tag
    //
    // ELTÁVOLÍTJUK: style, class, id, data-*, és minden attribútum
    // (kivéve href és alt).
    const STRUCTURAL_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'br', 'img', 'a', 'ul', 'ol', 'li', 'blockquote', 'table', 'tr', 'td', 'th', 'thead', 'tbody', 'hr']);

    const processNode = (node: Node): string => {
        if (node.nodeType === Node.TEXT_NODE) return node.textContent || '';
        if (node.nodeType === Node.ELEMENT_NODE) {
            const el = node as HTMLElement;
            const tagName = el.tagName.toLowerCase();

            // Képek: csak az alt attribútumot tartjuk meg.
            if (tagName === 'img') {
                const alt = el.getAttribute('alt') || '';
                return alt ? `<img alt="${alt}">` : '<img>';
            }

            // Linkek: csak az href attribútumot tartjuk meg.
            if (tagName === 'a') {
                const href = el.getAttribute('href') || '';
                return `<a href="${href}">${Array.from(node.childNodes).map(processNode).join('')}</a>`;
            }

            // Strukturális tagek: attribútumok nélkül.
            if (STRUCTURAL_TAGS.has(tagName)) {
                if (tagName === 'br' || tagName === 'hr') {
                    return `<${tagName}>`;
                }
                return `<${tagName}>${Array.from(node.childNodes).map(processNode).join('')}</${tagName}>`;
            }

            // Egyéb tagek (span, b, i, strong, em, div, font, stb.):
            // kicsomagoljuk — csak a tartalmat adjuk vissza.
            return Array.from(node.childNodes).map(processNode).join('');
        }
        return '';
    };

    return processNode(tempDiv);
};

export function normalizeInput(raw: string): string {
    if (!raw) return "";
    return raw
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/\r\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/**
 * Keep only manuscript structure and visual typography for text-only AI work.
 * Media must already have been replaced by protectImages before this runs.
 * This deliberately drops editor bookkeeping, arbitrary data attributes,
 * classes, links, and oversized/non-visual attributes that can dwarf the text.
 */
export const sanitizeFormattingHtmlForAI = (html: string): string => {
    if (!html || typeof html !== 'string' || typeof DOMParser === 'undefined') return html || '';
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const allowedStyle = new Set([
        'color', 'background-color', 'background-image', 'font-family', 'font-size',
        'font-weight', 'font-style', 'font-variant', 'text-decoration',
        'text-decoration-line', 'text-align', 'text-indent', 'line-height',
        'letter-spacing', 'word-spacing', 'white-space', 'vertical-align',
        'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
        'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
        'border', 'border-color', 'border-style', 'border-width', 'border-radius',
        'list-style-type', 'display', 'position', 'top', 'right', 'bottom', 'left',
        'transform', 'clip-path', 'shape-outside', 'object-fit', 'float', 'clear',
        'max-width', 'min-width', 'max-height', 'min-height', 'overflow', 'flex',
        'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'gap', 'grid-template-columns'
    ]);
    const allowedAttributes = new Set(['data-type', 'data-align', 'data-indent', 'align', 'colspan', 'rowspan', 'start', 'type', 'dir', 'lang', 'class', 'id', 'title', 'role', 'aria-label', 'width', 'height', 'open', 'reversed', 'href', 'target', 'rel', 'download', 'name']);
    parsed.body.querySelectorAll('*').forEach(element => {
        Array.from(element.attributes).forEach(attribute => {
            const name = attribute.name.toLowerCase();
            // Preserve reversible media/attribute tokens through sanitization.
            if (/^\[(?:SA_ATTR|IMAGE|SVG|VIDEO|AUDIO|IFRAME|OBJECT|EMBED|MEDIA_SOURCE|EMBEDDED_MEDIA):/i.test(attribute.value)) return;
            if (name === 'style') {
                const styleText = element.getAttribute('style') || '';
                const kept: string[] = [];
                for (const declaration of styleText.split(';')) {
                    const separator = declaration.indexOf(':');
                    if (separator <= 0) continue;
                    const property = declaration.slice(0, separator).trim().toLowerCase();
                    const value = declaration.slice(separator + 1).trim();
                    const hasProtectedMediaReference = /\[(?:MEDIA_SOURCE|EMBEDDED_MEDIA):/i.test(value);
                    if (allowedStyle.has(property) &&
                        (!/url\s*\(/i.test(value) || hasProtectedMediaReference) &&
                        !/data:[^\s"'<>]+;base64,|blob:/i.test(value)) {
                        kept.push(`${property}: ${value}`);
                    }
                }
                element.removeAttribute('style');
                if (kept.length) element.setAttribute('style', kept.join('; '));
                return;
            }
            // Media URLs are represented by opaque placeholders and must survive
            // on their original element so restoreImages can put them back locally.
            if (['src', 'srcset', 'poster', 'data'].includes(name) &&
                /^\[(?:IMAGE|SVG|VIDEO|AUDIO|IFRAME|OBJECT|EMBED|MEDIA_SOURCE|EMBEDDED_MEDIA):/i.test(attribute.value)) return;
            if (!allowedAttributes.has(name)) element.removeAttribute(attribute.name);
            else if (attribute.value.length > 120) element.removeAttribute(attribute.name);
        });
    });

    // Imported manuscripts can contain thousands of redundant span wrappers
    // (often one per character). Keep styled spans, but unwrap bookkeeping-only
    // spans and merge adjacent spans with identical typography.
    const unwrap = (element: Element) => {
        const parent = element.parentNode;
        if (!parent) return;
        while (element.firstChild) parent.insertBefore(element.firstChild, element);
        parent.removeChild(element);
    };
    const compact = (parent: Element) => {
        Array.from(parent.children).forEach(child => compact(child));
        Array.from(parent.children).forEach(child => {
            if (child.tagName.toLowerCase() !== 'span') return;
            const meaningful = ['style', 'data-type', 'data-align', 'data-indent'].some(name => child.hasAttribute(name));
            if (!meaningful) unwrap(child);
        });
        let child = parent.firstElementChild;
        while (child) {
            const next = child.nextElementSibling;
            const sameAttributes = child && next && child.attributes.length === next.attributes.length &&
                Array.from(child.attributes).every(attribute => next.getAttribute(attribute.name) === attribute.value);
            if (child.tagName === 'SPAN' && next?.tagName === 'SPAN' && sameAttributes) {
                while (next.firstChild) child.appendChild(next.firstChild);
                next.remove();
                continue;
            }
            child = next;
        }
    };
    compact(parsed.body);
    return parsed.body.innerHTML;
};

const HTML_CHUNK_BLOCK_TAGS = new Set([
    'P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE',
    'LI', 'UL', 'OL', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR',
    'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'PRE', 'FIGURE',
    'FIGCAPTION', 'HR', 'IMG'
]);
const HTML_CHUNK_ATOMIC_TAGS = new Set([
    'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'TR',
    'PRE', 'FIGCAPTION', 'HR', 'IMG'
]);

/** Split an oversized HTML block at sentence boundaries while preserving every text character and inline element. */
function splitOversizedHtmlBlockBySentences(block: string, maxLength: number): string[] {
    try {
        const parsed = new DOMParser().parseFromString(block, 'text/html');
        const root = parsed.body;
        const text = root.textContent || '';
        if (block.length <= maxLength || !text.trim()) return [block];

        // Build complete, contiguous text ranges. Unlike the previous regex,
        // this scanner never rejects a paragraph merely because it contains
        // unusual whitespace, NBSP, smart quotes, or multiple inline text nodes.
        const boundaries: Array<{ start: number; end: number }> = [];
        const sentenceEnd = /[.!?]+[\"'\u201d\u2019)}\]]*\s+/g;
        let cursor = 0;
        let match: RegExpExecArray | null;
        while ((match = sentenceEnd.exec(text)) !== null) {
            const end = match.index + match[0].length;
            if (end > cursor) boundaries.push({ start: cursor, end });
            cursor = end;
        }
        if (cursor < text.length) boundaries.push({ start: cursor, end: text.length });
        // Keep ordinary single sentences intact. An exceptionally long
        // unpunctuated paragraph (e.g. imported manuscript text) may still
        // need splitting; in that case use whitespace boundaries, never
        // character offsets, so words and source text remain untouched.
        if (boundaries.length < 2) {
            if (block.length <= Math.max(4096, maxLength * 4)) return [block];
            boundaries.length = 0;
            let wordCursor = 0;
            while (wordCursor < text.length) {
                const target = Math.min(text.length, wordCursor + maxLength);
                if (target >= text.length) {
                    boundaries.push({ start: wordCursor, end: text.length });
                    break;
                }
                let splitAt = text.lastIndexOf(' ', target);
                for (const whitespace of ['\n', '\t', '\u00a0']) {
                    splitAt = Math.max(splitAt, text.lastIndexOf(whitespace, target));
                }
                if (splitAt <= wordCursor) {
                    splitAt = text.indexOf(' ', target);
                    for (const whitespace of ['\n', '\t', '\u00a0']) {
                        const next = text.indexOf(whitespace, target);
                        if (next !== -1 && (splitAt === -1 || next < splitAt)) splitAt = next;
                    }
                }
                if (splitAt === -1 || splitAt <= wordCursor) return [block];
                const end = splitAt + 1;
                boundaries.push({ start: wordCursor, end });
                wordCursor = end;
            }
        }

        const textNodes: Array<{ node: Node; start: number; end: number }> = [];
        const walker = parsed.createTreeWalker(root, 4);
        let node: Node | null;
        let total = 0;
        while ((node = walker.nextNode())) {
            const length = node.textContent?.length || 0;
            if (length) textNodes.push({ node, start: total, end: total + length });
            total += length;
        }
        if (total !== text.length) return [block];

        const locate = (offset: number): { node: Node; offset: number } | null => {
            const entry = textNodes.find(item => offset >= item.start && offset <= item.end);
            if (!entry) return null;
            return { node: entry.node, offset: offset - entry.start };
        };
        const topLevelElement = root.childNodes.length === 1 && root.firstChild?.nodeType === 1
            ? root.firstChild as Element
            : null;
        const fragments: string[] = [];
        for (const boundary of boundaries) {
            const start = locate(boundary.start);
            const end = locate(boundary.end);
            if (!start || !end) return [block];
            const range = parsed.createRange();
            range.setStart(start.node, start.offset);
            range.setEnd(end.node, end.offset);
            const holder = parsed.createElement('div');
            let fragment: Node = range.cloneContents();
            // Range.cloneContents() omits ancestors when both endpoints are
            // inside the same text node. Rebuild that shared inline chain.
            let common: Node | null = start.node.parentNode;
            const outerBoundary: Node = topLevelElement || root;
            while (common && common !== outerBoundary && !(common as Element).contains?.(end.node)) {
                common = common.parentNode;
            }
            const ancestors: Element[] = [];
            let ancestor: Node | null = common;
            while (ancestor && ancestor !== outerBoundary) {
                if (ancestor.nodeType === 1) ancestors.push(ancestor as Element);
                ancestor = ancestor.parentNode;
            }
            for (const original of ancestors) {
                const wrapper = original.cloneNode(false) as Element;
                wrapper.appendChild(fragment);
                fragment = wrapper;
            }
            if (topLevelElement) {
                const wrapper = topLevelElement.cloneNode(false) as Element;
                wrapper.appendChild(fragment);
                holder.appendChild(wrapper);
            } else {
                holder.appendChild(fragment);
            }
            if ((holder.textContent || '') !== text.slice(boundary.start, boundary.end)) return [block];
            fragments.push(holder.innerHTML);
        }
        if (fragments.length < 2 || fragments.join('').length === 0) return [block];
        // Boundaries are contiguous by construction, and every individual
        // Range fragment was checked against its exact source text slice.

        const chunks: string[] = [];
        let current = '';
        for (const fragment of fragments) {
            const candidate = current + fragment;
            const shouldRoundUp = maxLength <= 500 && current.length < maxLength && candidate.length - maxLength <= maxLength;
            if (current && candidate.length > maxLength && !shouldRoundUp) {
                chunks.push(current);
                current = fragment;
            } else {
                current = candidate;
            }
        }
        if (current) chunks.push(current);
        return chunks.length > 1 ? chunks : [block];
    } catch {
        return [block];
    }
}

/** Split only at complete HTML block/sentence boundaries; fail closed if DOMParser is unavailable. */
function splitHtmlIntoSafeChunks(html: string, maxLength: number): string[] {
    if (typeof DOMParser === 'undefined') return chunkHtmlContent(html, maxLength);
    try {
        const parsed = new DOMParser().parseFromString(html, 'text/html');
        const hasBlockDescendant = (el: Element): boolean =>
            Array.from(el.children).some(child =>
                HTML_CHUNK_BLOCK_TAGS.has(child.tagName) || hasBlockDescendant(child)
            );

        const collectBlocks = (parent: Element, wrappers: Element[] = []): string[] => {
            const blocks: string[] = [];
            let inlineNodes: Node[] = [];
            const wrap = (fragment: string): string => wrappers.reduceRight((inner, wrapper) => {
                const clone = wrapper.cloneNode(false) as Element;
                clone.innerHTML = inner;
                return clone.outerHTML;
            }, fragment);
            const flushInline = () => {
                if (!inlineNodes.length) return;
                const holder = parent.ownerDocument!.createElement('div');
                inlineNodes.forEach(node => holder.appendChild(node.cloneNode(true)));
                const fragment = holder.innerHTML;
                if (fragment) blocks.push(wrap(fragment));
                inlineNodes = [];
            };

            Array.from(parent.childNodes).forEach(node => {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    const el = node as Element;
                    const nestedBlocks = hasBlockDescendant(el);
                    const isBlock = HTML_CHUNK_BLOCK_TAGS.has(el.tagName);
                    const isContainer = isBlock && !HTML_CHUNK_ATOMIC_TAGS.has(el.tagName);
                    if ((isContainer || !isBlock) && nestedBlocks) {
                        flushInline();
                        blocks.push(...collectBlocks(el, [...wrappers, el]));
                    } else if (isBlock) {
                        flushInline();
                        blocks.push(wrap(el.outerHTML));
                    } else {
                        inlineNodes.push(node);
                    }
                } else {
                    inlineNodes.push(node);
                }
            });
            flushInline();
            return blocks;
        };

        const blocks = collectBlocks(parsed.body);
        if (!blocks.length) return [html];
        const chunks: string[] = [];
        let current = '';
        const limit = Math.max(1, maxLength);
        const sentenceSafeBlocks = blocks.flatMap(block => splitOversizedHtmlBlockBySentences(block, limit));
        for (const block of sentenceSafeBlocks) {
            const candidate = current ? current + block : block;
            const shouldRoundUp = limit <= 500 && current.length < limit && candidate.length - limit <= limit;
            if (current && candidate.length > limit && !shouldRoundUp) {
                chunks.push(current);
                current = block;
            } else {
                current = candidate;
            }
        }
        if (current) chunks.push(current);
        return chunks.length ? chunks : [html];
    } catch {
        return chunkHtmlContent(html, maxLength);
    }
}

export function splitIntoParagraphChunks(text: string, maxLength = 4000): string[] {
    if (/<[a-z][\s\S]*>/i.test(text)) {
        return splitHtmlIntoSafeChunks(text, maxLength);
    }
    if (!text || !text.trim()) return [];

    // HIBA 1 JAVÍTÁS: Mindig teljes mondatokkal dolgozunk — sose vágjunk mondat közepén.
    // - Ha egy chunk túl hosszú lenne, kerekítsük LE (a következő mondat határáig vágjuk)
    // - Ha egy chunk túl rövid lenne, kerekítsük FEL (a következő bekezdésből fűzzünk hozzá mondatokat)
    // - Egyetlen mondatot sose vágunk el, még akkor sem, ha önmagában hosszabb maxLength-nél.

    // HIBA JAVÍTÁS (2026-10-22): A mondat regex nem bonthat pontokat számok
    // között (pl. "1.5em", "0.5px", "font-size: 1.15"). A HTML attribútumokban
    // lévő CSS értékek pontjait NE tekintsük mondatvégnek. Ehhez a regex
    // használ lookbehind-ot: a pont csak akkor mondatvég, ha NEM szám előzi meg.
    // Támogatás: modern böngészők (ES2018+). Ha a lookbehind nem támogatott,
    // fallback a régi regexre.
    let sentenceRegex: RegExp;
    try {
        // ES2018+ lookbehind: pont csak akkor mondatvég, ha nem szám előzi meg.
        // Ez megakadályozza, hogy a "1.5em", "0.5px", "font-size: 1.15" értékek
        // mondat-határokként legyenek értelmezve.
        sentenceRegex = /(?<![0-9])[^.!?]*[.!?]+["'""'')\]]*|\S[^.!?]*$/g;
    } catch {
        // Fallback: régi regex (lookbehind nem támogatott, pl. régi Safari)
        sentenceRegex = /[^.!?]*[.!?]+["'""'')\]]*|\S[^.!?]*$/g;
    }

    // 1. Tokenizálás: bekezdésekre, majd azokon belül mondatokra.
    // A bekezdés-határokat (\n\n) külön tokenként kezeljük, hogy a struktúra megmaradjon.
    type Token = { text: string; isParagraphBreak: boolean };
    const tokens: Token[] = [];

    // Bekezdésekre bontás (2+ újsor = bekezdés-határ)
    const paragraphs = text.split(/\n{2,}/);
    for (let pi = 0; pi < paragraphs.length; pi++) {
        const p = paragraphs[pi];
        if (!p) continue;

        // Ha a bekezdés csak whitespace, kihagyjuk (a \n{2,} már elválasztotta)
        if (!p.trim()) continue;

        // Mondatokra bontás a javított regex-szel
        const matches = p.match(sentenceRegex) || [p];

        for (const s of matches) {
            if (s && s.trim()) {
                tokens.push({ text: s, isParagraphBreak: false });
            }
        }

        // Bekezdés határ jelölése (kivéve az utolsó után)
        if (pi < paragraphs.length - 1) {
            tokens.push({ text: '\n\n', isParagraphBreak: true });
        }
    }

    // 2. Tokenek halmozása chunkokba, a maxLength tiszteletben tartásával.
    const chunks: string[] = [];
    let currentChunk = '';

    const flush = () => {
        if (currentChunk.trim()) {
            chunks.push(currentChunk.trim());
        }
        currentChunk = '';
    };

    for (const token of tokens) {
        const prospectiveLength = currentChunk.length + token.text.length;
        const tokenTooLong = token.text.length > maxLength;

        if (prospectiveLength > maxLength && currentChunk.length > 0) {
            // HIBA JAVÍTÁS (2026-11-01, VÉGTELEN TÚLLÉPÉS): A korábbi "rugalmasság"
            // logika HIBÁS volt: ha a következő mondat rövid (< 100 kar. VAGY < 15 szó),
            // MINDIG hozzáadta — még akkor is, ha a csomag már régen túllépte a
            // maxLength-et. Rövid mondatokból álló prózánál (tipikus magyar mondat:
            // 60-100 kar.) ez azt jelentette, hogy a TELJES SZÖVEG egyetlen csomagba
            // került, bármekkora volt is a beállított csomagméret!
            // ("bármekkora csomagot állítok be, akkor is másként darabolja")
            //
            // HELYES LOGIKA: a rugalmasság (a mondat áthúzása a határon) csak
            // KORLÁTOZOTT túllépésig érvényes: legfeljebb a beállított méret +5%-áig
            // (de legalább +120 karakterig — kb. egy mondat). Ezen túl már új
            // csomag kezdődik a következő mondattal.
            //
            // Példa (10000 kar. beállítás): a csomag 9950 kar. a következő mondat
            // 87 kar. → túllépés 37 kar. ≤ 500 (5%) → áthúzzuk a mondatot → kész.
            // De: a csomag 10400 kar. (már túlmentünk) és jön még egy mondat →
            // túllépés > 500 → új csomag!
            const tokenWordCount = token.text.trim().split(/\s+/).filter(Boolean).length;
            const tokenCharCount = token.text.length;
            // Maximális engedélyezett túllépés: a maxLength 5%-a, de minimum
            // 120 karakter (kb. egy mondat — a "pár szó hátra" eset).
            const maxOvershoot = Math.max(Math.ceil(maxLength * 0.05), 120);
            const overshoot = prospectiveLength - maxLength;
            // For small manual chunks (e.g. 200 chars), prefer the next complete sentence
            // when the overshoot is no more than one target chunk.
            const isShortSentence = maxLength <= 500
                ? (!tokenTooLong && currentChunk.length < maxLength && overshoot <= maxLength)
                : ((tokenCharCount < 100 || tokenWordCount < 15) && overshoot <= maxOvershoot);

            if (isShortSentence) {
                // A következő mondat rövid ÉS a túllépés mérsékelt — hozzáadjuk.
                // Ez a "pár szó hátra" eset — a csomag mérete rugalmasan túllép.
                currentChunk += token.text;
            } else {
                // A következő mondat hosszú VAGY már túl sokat léptünk túl —
                // flush, új csomag a következő mondattal.
                flush();
                currentChunk = token.text;
            }
        } else {
            currentChunk += token.text;
        }
    }
    flush();

    // 3. Ha az utolsó chunk túl rövid (< 15% maxLength), fűzzük az előzőhöz.
    // Ez biztosítja, hogy ne maradjon egy apró "maradék" chunk a végén.
    // HIBA JAVÍTÁS (2026-11-01): csak akkor fűzzük, ha az eredmény is a
    // tűréshatáron belül marad (maxLength +5% / min. 120 kar.) — különben
    // a beolvasztás a határ túllépéséhez vezetne.
    if (chunks.length >= 2) {
        const lastChunk = chunks[chunks.length - 1];
        const prevChunk = chunks[chunks.length - 2];
        const mergedLength = prevChunk.length + 2 + lastChunk.length; // +2: '\n\n'
        const mergeLimit = maxLength + Math.max(Math.ceil(maxLength * 0.05), 120);
        if (lastChunk.length < maxLength * 0.15 && mergedLength <= mergeLimit) {
            chunks[chunks.length - 2] = (prevChunk + '\n\n' + lastChunk).trim();
            chunks.pop();
        }
    }

    // HIBA JAVÍTÁS (2026-10-22): FALLBACK — ha a mondat-alapú vágás túl sok
    // apró csomagot hoz létre (a várt szám többszörösét), az azt jelenti, hogy
    // a szöveg HTML/CSS pontokat tartalmaz, amiket a regex nem tudott megfelelően
    // kezelni. Ilyenkor karakter-alapú vágást használunk, ami garantáltan
    // maxLength körüli csomagokat hoz létre.
    //
    // JAVÍTÁS (2026-11-04, csonka mondatok elkerülése): A korábbi fallback
    // mondat KÖZEPÉN vágott (substring(i, i+maxLength)), ami csonka mondatokat
    // eredményezett. MOST: a fallback is mondat-határokon kerekít — ha a vágási
    // pont mondat közepén van, kiterjesztjük a következő mondat végéig (ha a
    // túllépés mérsékelt) VAGY visszavágjuk az előző mondat végéig. Ez biztosítja,
    // hogy SOHA ne kerüljön csonka mondat a kérésekbe.
    const expectedChunks = Math.ceil(text.length / maxLength);
    if (expectedChunks > 2 && chunks.length > expectedChunks * 2) {
        console.warn(`[AIText] Csomagolási hiba észlelve: ${chunks.length} csomag (várható: ~${expectedChunks}). HTML/CSS pontok miatt túl sok apró csomag. Fallback: karakter-alapú vágás mondat-határokon.`);
        const fallbackChunks: string[] = [];
        let pos = 0;
        while (pos < text.length) {
            let end = pos + maxLength;
            if (end >= text.length) {
                // Utolsó csomag — a maradék teljes egésze (még ha hosszabb is).
                fallbackChunks.push(text.substring(pos));
                break;
            }
            // Keresünk egy mondatvég-pontot az end körül (előtte vagy utána).
            // Először próbálunk visszavágni (az end előtti utolsó mondatvég),
            // hogy a csomag ne lépje túl a maxLength-t túl sokkal.
            // A mondatvég: . ! ? … következő szóköz/újsor.
            const lookBackRange = text.substring(Math.max(pos, end - 300), end);
            const lookBackMatch = lookBackRange.match(/[.!?…]["'""'')\]]*\s/g);
            if (lookBackMatch && lookBackMatch.length > 0) {
                // Visszavágunk az utolsó mondatvégig a lookBackRange-ben.
                const lastMatch = lookBackMatch[lookBackMatch.length - 1];
                const lastMatchIdx = lookBackRange.lastIndexOf(lastMatch);
                end = Math.max(pos, end - 300) + lastMatchIdx + lastMatch.length;
            } else {
                // Ha nincs mondatvég előtte, keressünk utána (kiterjesztés).
                // Legfeljebb 200 karakterig kiterjesztjük — ha azon túl is nincs
                // mondatvég, akkor a maxLength-nél vágunk (a tartalom biztosan
                // elküldésre kerül, még ha csonka mondat is — ez jobb, mint
                // a tartalom fele elveszni).
                const lookForwardRange = text.substring(end, Math.min(text.length, end + 200));
                const lookForwardMatch = lookForwardRange.match(/[.!?…]["'""'')\]]*\s/g);
                if (lookForwardMatch && lookForwardMatch.length > 0) {
                    const firstMatch = lookForwardMatch[0];
                    const firstMatchIdx = lookForwardRange.indexOf(firstMatch);
                    end = end + firstMatchIdx + firstMatch.length;
                }
                // Ha nincs mondatvég se előtte, se utána (pl. egyetlen hosszú
                // szó/URL/kód), akkor a maxLength-nél vágunk — nincs más választás.
            }
            const chunk = text.substring(pos, end).trim();
            if (chunk) fallbackChunks.push(chunk);
            pos = end;
        }
        return fallbackChunks.filter(val => val.trim().length > 0);
    }

    return chunks.filter(val => val.trim().length > 0);
}

export const extractJson = (text: string): any[] => {
    if (!text) return [];

    const safeJsonParse = (str: string): any => {
        try {
            return JSON.parse(str);
        } catch (e) {
            const repaired = str.replace(/"([^"\\]*(?:\\.[^"\\]*)*)"/gs, (match) => {
                return match.replace(/\r?\n/g, '\\n');
            });
            try {
                return JSON.parse(repaired);
            } catch (e2) {
                throw e;
            }
        }
    };

    // M21 (2026-11-15): FÉLBEVÁGOTT JSON-TÖMB JAVÍTÁSA. Gyökérok: a helyi
    // modellek stream-jét időnként levágják (Stop gomb, inaktivitási timeout,
    // kapcsolatbontás) — a felgyülemlett szöveg egy hiányos '[{...}, {...' alak.
    // A lenti regexek ZÁRÓ ']' nélkül nem illeszkednek → a MÁR ELKÉSZÜLT
    // javaslatok is elvesztek („Nem érkezett javaslat" a naplóban, holott
    // 1184/1641 karakter állt rendelkezésre). A javítás: az utolsó TELJES
    // objektumig vágunk és lezárjuk a tömböt. Csak akkor fut, ha a hagyományos
    // út nem talált semmit — a jó válaszokat nem érinti.
    const repairTruncatedArray = (raw: string): any[] | null => {
        const trimmed = raw.trim();
        if (!trimmed.startsWith('[')) return null;
        let inString = false, escape = false, lastObjEnd = -1;
        for (let i = 0; i < trimmed.length; i++) {
            const c = trimmed[i];
            if (escape) { escape = false; continue; }
            if (c === '\\') { escape = true; continue; }
            if (c === '"') { inString = !inString; continue; }
            if (inString) continue;
            if (c === '}') lastObjEnd = i;
        }
        if (lastObjEnd < 0) return null;
        const candidate = trimmed.substring(0, lastObjEnd + 1) + ']';
        try {
            const parsed = safeJsonParse(candidate.replace(/,\s*\]$/, ']'));
            return Array.isArray(parsed) ? parsed : null;
        } catch { return null; }
    };

    // Salvage complete top-level objects from a damaged/truncated JSON array.
    // Unlike the old object regex, this scanner understands nested objects,
    // arrays, escaped quotes and braces inside manuscript strings.
    const recoverCompleteArrayItems = (raw: string): any[] => {
        const start = raw.indexOf('[');
        if (start < 0) return [];
        const recovered: any[] = [];
        let objectStart = -1;
        let objectDepth = 0;
        let arrayDepth = 1;
        let inString = false;
        let escape = false;
        for (let i = start + 1; i < raw.length; i++) {
            const c = raw[i];
            if (inString) {
                if (escape) { escape = false; continue; }
                if (c === '\\') { escape = true; continue; }
                if (c === '"') inString = false;
                continue;
            }
            if (c === '"') { inString = true; continue; }
            if (c === '{') {
                if (objectDepth === 0) objectStart = i;
                objectDepth++;
                continue;
            }
            if (c === '}') {
                if (objectDepth > 0) objectDepth--;
                if (objectDepth === 0 && objectStart >= 0) {
                    const objectText = raw.slice(objectStart, i + 1);
                    try {
                        const parsed = safeJsonParse(objectText);
                        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) recovered.push(parsed);
                    } catch {
                        // Only safe syntax repairs: line breaks inside strings and trailing commas.
                        const repairedText = objectText
                            .replace(/"([^"\\]*(?:\\.[^"\\]*)*)"/gs, match => match.replace(/\r?\n/g, '\\n'));
                        try {
                            const parsed = safeJsonParse(repairedText.replace(/,\s*([}\]])/g, '$1'));
                            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) recovered.push(parsed);
                        } catch { /* malformed object is skipped; earlier complete objects survive */ }
                    }
                    objectStart = -1;
                }
                continue;
            }
            if (objectDepth === 0 && c === ']') {
                arrayDepth--;
                if (arrayDepth <= 0) break;
            } else if (objectDepth === 0 && c === '[') {
                arrayDepth++;
            }
        }
        return recovered;
    };

    // HIBA 6 JAVÍTÁS: Ha a modell wrapper objektumban adja vissza a tömböt
    // (pl. { "suggestions": [...] } vagy { "results": [...] }), kicsomagoljuk.
    const unwrapIfWrapped = (parsed: any): any[] => {
        if (Array.isArray(parsed)) return parsed;
        if (parsed && typeof parsed === 'object') {
            // Gyakori wrapper kulcsok ellenőrzése
            const wrapperKeys = ['suggestions', 'results', 'items', 'data', 'changes', 'edits', 'output'];
            for (const key of wrapperKeys) {
                if (Array.isArray(parsed[key])) return parsed[key];
            }
            // Ha egyetlen objektumot kaptunk, csomagoljuk tömbbe
            return [parsed];
        }
        return [];
    };

    let cleanText = text
        .replace(/"""/g, '"')
        .replace(/''/g, '"')
        .replace(/`/g, '"')
        .replace(/"{2,}/g, '"');

    const candidates: any[] = [];

    try {
        const direct = safeJsonParse(cleanText.trim());
        const unwrapped = unwrapIfWrapped(direct);
        if (Array.isArray(unwrapped) && unwrapped.length > 0) candidates.push(unwrapped);
    } catch (e) {}

    const jsonBlocks = cleanText.match(/```(?:json)?\s*([\s\S]*?)\s*```/gi);
    if (jsonBlocks) {
        for (const block of jsonBlocks) {
            try {
                const content = block.replace(/```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
                const parsed = safeJsonParse(content);
                const unwrapped = unwrapIfWrapped(parsed);
                if (Array.isArray(unwrapped) && unwrapped.length > 0) candidates.push(unwrapped);
            } catch (e) {}
        }
    }

    const findBlocks = (input: string) => {
        const results: any[] = [];
        const arrayRegex = /\[\s*\{[\s\S]*\}\s*\]/g;
        let aMatch;
        while ((aMatch = arrayRegex.exec(input)) !== null) {
            try {
                const parsed = safeJsonParse(aMatch[0]);
                if (Array.isArray(parsed)) results.push(parsed);
            } catch (e) {}
        }
        const objectRegex = /\{[\s\S]*?\}/g;
        let oMatch;
        while ((oMatch = objectRegex.exec(input)) !== null) {
            try {
                const parsed = safeJsonParse(oMatch[0]);
                if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
                    const unwrapped = unwrapIfWrapped(parsed);
                    if (Array.isArray(unwrapped) && unwrapped.length > 0) {
                        results.push(unwrapped);
                    } else {
                        results.push([parsed]);
                    }
                }
            } catch (e) {}
        }
        return results;
    };

    candidates.push(...findBlocks(cleanText));

    // Recover every complete object independently. This preserves earlier
    // valid suggestions even when a later object or the closing array is broken.
    const scannedItems = recoverCompleteArrayItems(cleanText);
    if (scannedItems.length > 0) candidates.push(scannedItems);

    // M21: félbevágott tömb javítása — a regex-illesztések a levágott szövegből
    // csak AZ ELSŐ teljes objektumot nyerik ki (1 javaslat), miközben a
    // későbbi, szintén TELJES objektumok (a vágásig) elvesznének. A repair az
    // utolsó teljes objektumig mindent megment — a kettő közül a JOBBIKAT
    // (több javaslatot) adjuk vissza.
    {
        const repaired = repairTruncatedArray(cleanText);
        if (repaired && repaired.length > 0) {
            candidates.push(repaired);
        }
    }

    if (candidates.length > 0) {
        const payloadScore = (items: any[]) => items.reduce((score, item) => {
            if (!item || typeof item !== 'object' || Array.isArray(item)) return score;
            const hasOriginal = ['originalSnippet', 'originalText', 'original_quote', 'originalQuote', 'source_quote', 'sourceQuote', 'original', 'sourceText', 'source', 'inputText', 'input']
                .some(key => typeof item[key] === 'string');
            const suggestedKeys = [
                'suggestedSnippet', 'suggestedText', 'suggestedHtml', 'suggested_html', 'suggestedHTML', 'suggested',
                'formattedHtml', 'formattedHTML', 'formatted_html', 'formattedText',
                'formatted_content', 'formatted_output', 'formattedOutput', 'formatted_result', 'formattedResult', 'formatted_manuscript', 'formattedManuscript', 'newHtml', 'newHTML', 'replacement',
                'resultHtml', 'result', 'html', 'output', 'content'
            ];
            const hasSuggested = suggestedKeys.some(key => typeof item[key] === 'string' && item[key].trim().length > 0);
            return score + (hasSuggested ? 100 : 0) + (hasOriginal ? 20 : 0);
        }, 0);
        return candidates.sort((a, b) => payloadScore(b) - payloadScore(a) || b.length - a.length)[0];
    }
    return [];
};

/** Distinguishes a valid empty JSON array from malformed model output. */
export type JsonArrayParseResult =
    | { status: 'valid-data'; value: any[] }
    | { status: 'valid-empty'; value: [] }
    | { status: 'invalid'; value: []; error: string };

export const hasEditSuggestionPayload = (items: unknown): items is any[] =>
    Array.isArray(items) && (
        items.length === 0 ||
        items.some((item: any) =>
            !!item && typeof item === 'object' && !Array.isArray(item) &&
            typeof item.originalSnippet === 'string' &&
            typeof item.suggestedSnippet === 'string'
        )
    );

export const inspectJsonArray = (text: string): JsonArrayParseResult => {
    if (!text || !text.trim()) return { status: 'invalid', value: [], error: 'Empty response' };
    const normalized = text.trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
        .replace(/"""/g, '"').replace(/''/g, '"').replace(/`/g, '"');
    // Check strict, valid empty forms first: the legacy extractor intentionally
    // wraps some standalone objects, which must not turn { suggestions: [] }
    // into a one-item result.
    try {
        const parsed = JSON.parse(normalized);
        if (Array.isArray(parsed)) {
            if (parsed.length === 0) return { status: 'valid-empty', value: [] };
            return { status: 'valid-data', value: parsed };
        }
        if (parsed && typeof parsed === 'object') {
            const keys = ['suggestions', 'results', 'items', 'data', 'changes', 'edits', 'output'];
            for (const key of keys) {
                if (Array.isArray((parsed as any)[key])) {
                    const value = (parsed as any)[key];
                    return value.length ? { status: 'valid-data', value } : { status: 'valid-empty', value: [] };
                }
            }
        }
    } catch { /* truncated or wrapped model output: use legacy recovery below */ }
    const recovered = extractJson(text);
    if (recovered.length > 0) return { status: 'valid-data', value: recovered };
    return { status: 'invalid', value: [], error: 'Malformed JSON or no recoverable array result' };
};

export const chunkHtmlContent = (html: string, limit: number): string[] => {
    if (html.length <= limit) return [html];
    const chunks: string[] = [];
    const regex = /(<\/p>|<\/div>|<br\s*\/?>|<\/h[1-6]>)/i;
    const parts = html.split(regex);
    let currentChunk = "";
    for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if ((currentChunk.length + part.length) > limit && currentChunk.length > 0) {
            chunks.push(currentChunk);
            currentChunk = part;
        } else {
            currentChunk += part;
        }
    }
    if (currentChunk.length > 0) chunks.push(currentChunk);
    return chunks;
};

export const protectImages = (html: string): { protectedHtml: string, imageMap: Map<string, string> } => {
    // Media is opaque during text editing/formatting. The model receives only a
    // short placeholder and safe presentation metadata; the original markup is
    // restored after the suggestion has been validated.
    const imageMap = new Map<string, string>();
    let counter = 0;

    const getAttr = (attrs: string, name: string): string => {
        const match = attrs.match(new RegExp("\\b" + name + "\\s*=\\s*[\"']([^\"']*)[\"']", "i"));
        return match?.[1]?.trim() || '';
    };
    const dimensions = (attrs: string): string => {
        const style = getAttr(attrs, 'style');
        const read = (name: string) => getAttr(attrs, name) || style.match(new RegExp("(?:^|;)\\s*" + name + "\\s*:\\s*([^;]+)", "i"))?.[1]?.trim() || '';
        const width = read('width');
        const height = read('height');
        return width || height ? width + 'x' + height : 'unspecified';
    };
    const imageType = (source: string): string => {
        const dataType = source.match(/^data:([^;,]+)/i)?.[1];
        const extension = source.replace(/[?#].*$/, '').match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
        const byExtension: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif' };
        return dataType || (extension ? byExtension[extension] || 'image/' + extension : 'image/unknown');
    };

    let protectedHtml = html.replace(/<img\b[^>]*>/gi, (match) => {
        const id = counter++;
        const attrs = match.slice(4, -1);
        const rawSource = getAttr(attrs, 'src');
        const alt = getAttr(attrs, 'alt').slice(0, 120);
        const sourceName = /^(?:data:|blob:)/i.test(rawSource)
            ? 'embedded-image-' + id
            : (rawSource.replace(/[?#].*$/, '').split('/').pop() || 'image-' + id);
        const filename = sourceName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'image-' + id;
        const placeholder = '[IMAGE:' + id + ': ' + filename + ' | TYPE:' + imageType(rawSource) + ' | SIZE:' + dimensions(attrs) + (alt ? ' | ALT:' + alt : '') + ']';
        imageMap.set(placeholder, match);
        return placeholder;
    });

    // Preserve complex media as reversible placeholders too. This prevents
    // SVG markup, video/audio sources and embedded frames from being sent to a
    // text model or silently disappearing from a formatting suggestion.
    protectedHtml = protectedHtml.replace(/<svg\b([^>]*)>[\s\S]*?<\/svg>/gi, (match, attrs: string) => {
        const id = counter++;
        const viewBox = getAttr(attrs, 'viewBox').slice(0, 80);
        const placeholder = '[SVG:' + id + ' | SIZE:' + dimensions(attrs) + (viewBox ? ' | VIEWBOX:' + viewBox : '') + ']';
        imageMap.set(placeholder, match);
        return placeholder;
    });
    protectedHtml = protectedHtml.replace(/<video\b([^>]*)>[\s\S]*?<\/video>/gi, (match, attrs: string) => {
        const placeholder = '[VIDEO:' + counter++ + ' | SIZE:' + dimensions(attrs) + ']';
        imageMap.set(placeholder, match);
        return placeholder;
    });
    protectedHtml = protectedHtml.replace(/<audio\b([^>]*)>[\s\S]*?<\/audio>/gi, (match, attrs: string) => {
        const placeholder = '[AUDIO:' + counter++ + ' | SIZE:' + dimensions(attrs) + ']';
        imageMap.set(placeholder, match);
        return placeholder;
    });
    protectedHtml = protectedHtml.replace(/<iframe\b([^>]*)>[\s\S]*?<\/iframe>/gi, (match, attrs: string) => {
        const placeholder = '[IFRAME:' + counter++ + ' | SIZE:' + dimensions(attrs) + ']';
        imageMap.set(placeholder, match);
        return placeholder;
    });
    protectedHtml = protectedHtml.replace(/<object\b([^>]*)>[\s\S]*?<\/object>/gi, (match, attrs: string) => {
        const placeholder = '[OBJECT:' + counter++ + ' | SIZE:' + dimensions(attrs) + ']';
        imageMap.set(placeholder, match);
        return placeholder;
    });
    protectedHtml = protectedHtml.replace(/<embed\b[^>]*>/gi, (match) => {
        const id = counter++;
        const placeholder = '[EMBED:' + id + ']';
        imageMap.set(placeholder, match);
        return placeholder;
    });

    // Redact payloads embedded outside media elements too (CSS backgrounds, srcset,
    // posters and other data attributes). URLs are restored only after the
    // model has returned; base64 bytes never enter the prompt.
    protectedHtml = protectedHtml.replace(/data:([a-z0-9.+-]+\/[a-z0-9.+-]+)(?:;[^,]*)?,([^"'()\s<>]+)/gi, (match, mime: string) => {
        const placeholder = '[EMBEDDED_MEDIA:' + counter++ + ': TYPE:' + mime.toLowerCase() + ']';
        imageMap.set(placeholder, match);
        return placeholder;
    });
    protectedHtml = protectedHtml.replace(/blob:[^\s"'<>)]*/gi, (match) => {
        const placeholder = '[EMBEDDED_MEDIA:' + counter++ + ': TYPE:blob-reference]';
        imageMap.set(placeholder, match);
        return placeholder;
    });

    // Remove remaining image/media URLs from non-img elements too: picture sources,
    // video posters and CSS backgrounds. The URL itself is not useful to a text
    // formatter and can contain private or very large data.
    protectedHtml = protectedHtml.replace(/\b(srcset|poster|src|data)\s*=\s*(["'])(.*?)\2/gi, (match, attribute: string, quote: string, value: string) => {
        if (!/^(?:https?:|data:|blob:)/i.test(value.trim())) return match;
        const placeholder = '[MEDIA_SOURCE:' + counter++ + ': ATTR:' + attribute.toLowerCase() + ']';
        imageMap.set(placeholder, value);
        return attribute + '=' + quote + placeholder + quote;
    });
    protectedHtml = protectedHtml.replace(/url\(\s*(["']?)(.*?)\1\s*\)/gi, (match, quote: string, value: string) => {
        if (!/^(?:https?:|data:|blob:)/i.test(value.trim())) return match;
        const placeholder = '[MEDIA_SOURCE:' + counter++ + ': ATTR:css-url]';
        imageMap.set(placeholder, value);
        return 'url(' + quote + placeholder + quote + ')';
    });

    return { protectedHtml, imageMap };
};
/**
 * Applies explicit, user-requested image layout changes locally after opaque media
 * placeholders have been restored. The model never receives image bytes or URLs.
 */
export const applyExplicitMediaLayoutInstruction = (html: string, instruction: string): string => {
    if (!html || !instruction || typeof DOMParser === 'undefined') return html;
    const wantsRight = /\b(right[- ]align|align(?:ment)? (?:the )?images? to the right|move (?:the )?images? to the right|images? (?:on|to the) right)\b/i.test(instruction);
    const wantsFullWidth = /\b(full[- ](?:page|width)|page[- ]wide|full[- ]bleed|fill (?:the )?page|100\s*%\s*(?:page )?width|entire page width)\b/i.test(instruction);
    if (!wantsRight && !wantsFullWidth) return html;

    const parsed = new DOMParser().parseFromString(html, 'text/html');
    parsed.body.querySelectorAll('img').forEach(image => {
        if (wantsFullWidth) {
            image.style.width = '100%';
            image.style.maxWidth = '100%';
            image.style.height = 'auto';
            image.style.objectFit = 'contain';
            image.style.display = 'block';
        }
        if (wantsRight) {
            image.style.display = 'block';
            image.style.marginLeft = 'auto';
            image.style.marginRight = '0';
        }
    });
    return parsed.body.innerHTML;
};

export const restoreImages = (text: string, imageMap: Map<string, string>): string => {
    if (typeof text !== 'string') return text || "";
    let restored = text;
    imageMap.forEach((val, key) => {
        const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(escapedKey, 'gi');
        restored = restored.replace(regex, val);
    });
    return restored;
};

/**
 * Hide bulky or non-presentation HTML attribute values from text models while
 * retaining reversible tokens in the markup. The shared map restores the exact
 * original values after validation, so editor metadata is not lost on apply.
 */
export const protectFormattingAttributes = (html: string, placeholderMap: Map<string, string>): string => {
    if (!html || typeof html !== 'string' || typeof DOMParser === 'undefined') return html || '';
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    // Keep only attributes understood by the formatter. All other original
    // values (including classes and editor state) become reversible tokens.
    const visibleAttributes = new Set([
        'style', 'data-type', 'data-align', 'data-indent', 'align',
        'colspan', 'rowspan', 'start', 'type', 'dir', 'lang'
    ]);
    let counter = 0;
    parsed.body.querySelectorAll('*').forEach(element => {
        Array.from(element.attributes).forEach(attribute => {
            const name = attribute.name.toLowerCase();
            const value = attribute.value;
            // protectImages has already replaced media URLs. Keep those markers
            // intact so the media and attribute restoration passes do not nest.
            if (/\[(?:IMAGE|SVG|VIDEO|AUDIO|IFRAME|OBJECT|EMBED|MEDIA_SOURCE|EMBEDDED_MEDIA):/i.test(value)) return;
            const containsPayload = /data:[^\s"'<>]+;base64,|blob:/i.test(value);
            // Inline CSS is often repeated on thousands of imported span wrappers.
            // Keep it locally and send only a short reversible token to the model.
            // Styles containing an already-protected media marker stay visible so
            // restoreImages can resolve the nested media token in the same pass.
            const containsProtectedMedia = /\[(?:MEDIA_SOURCE|EMBEDDED_MEDIA):/i.test(value);
            const shouldProtect = containsPayload || (name === 'style' && !containsProtectedMedia) || value.length > 180 || !visibleAttributes.has(name);
            if (!shouldProtect) return;
            const token = `[SA_ATTR:${counter++}]`;
            placeholderMap.set(token, value);
            element.setAttribute(attribute.name, token);
        });
    });
    return parsed.body.innerHTML;
};

export const applySafiRule = (html: string): string => {
    if (typeof html !== 'string') return html || "";
    let processed = html.replace(/(<p[^>]*>|<br\s*\/?>|^)\s*(-|—|–)/g, '$1–');
    processed = processed.replace(/(<p[^>]*>|<br\s*\/?>|^)\s*–/g, '$1&nbsp;&nbsp;–');
    return processed;
};

export const getUnsafeSettings = (): SafetySetting[] => [
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_CIVIC_INTEGRITY, threshold: HarmBlockThreshold.BLOCK_NONE },
];

// ============================================================================
// VÁLASZTISZTÍTÓ SEGÉDFÜGGVÉNYEK (2026-11-01, Gemini változat specifikációja)
// ----------------------------------------------------------------------------
// A Gemini változat a modell válaszokra több tisztító szűrőt alkalmaz, hogy a
// technikai hibákat (vezérlőkarakterek, markdown kódblokkok, AI csevegő
// bevezetők/záró megjegyzések, HTML/JSON artefakták) elkerülje. Ezek a szűrők
// mostantól a Story Alive-ban is elérhetők.
// ============================================================================

/**
 * cleanRawTextSnippet — vezérlőkarakter-mentesítés, markdown kódblokk levágás,
 * AI csevegő bevezetők/záró megjegyzések levágása, felesleges idézőjelek
 * levágása. A Gemini változat specifikációja szerint.
 *
 * A modell válasza néha tartalmaz:
 * - nem látható vezérlőkaraktereket (\u0000-\u001F, zero-width space-ek)
 * - markdown kódblokkokat (```json ... ```)
 * - AI csevegő bevezetőket ("Íme a folytatás:", "A folytatás a következő:")
 * - záró megjegyzéseket ("Remélem tetszett!", "Megjegyzés: ... ")
 * - felesleges külső idézőjeleket és határoló karaktereket
 *
 * Ez a függvény ezeket mind eltávolítja, így a tiszta tartalom marad.
 */
export const cleanRawTextSnippet = (text: string): string => {
    if (!text || typeof text !== 'string') return text || "";

    let cleaned = text;

    // 1. Nem látható vezérlőkarakterek eltávolítása (\u0000-\u001F, kivéve \t \n \r)
    // + zero-width space-ek (\u200B, \u200C, \u200D, \uFEFF)
    cleaned = cleaned.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200D\uFEFF]/g, '');

    // 2. Markdown kódblokkok levágása (```json ... ``` vagy ``` ... ```)
    // A kódblokk jelölőket eltávolítjuk, a tartalmat megtartjuk.
    cleaned = cleaned.replace(/```(?:json|html|text)?\s*/gi, '');

    // 3. AI csevegő bevezetők levágása (a szöveg elején)
    // Pl. "Íme a folytatás:", "A folytatás a következő:", "Itt van a javaslat:"
    const introPatterns = [
        /^(Íme|Tessék|Így|Tehát)[\s:,]/i,
        /^(A folytatás|A javaslat|A javítás|A bővítés|A korrektúra)[\s:,]/i,
        /^(Here is|Here's|Sure|Certainly|Of course)[\s,!]/i,
        /^(The continuation|The suggestion|The correction)[\s:,]/i,
    ];
    for (const p of introPatterns) {
        if (p.test(cleaned.trim())) {
            cleaned = cleaned.trim().replace(p, '').trim();
            break;
        }
    }

    // 4. Záró megjegyzések levágása (a szöveg végén)
    // Pl. "Remélem tetszett!", "Megjegyzés: ... ", "Ez volt a javaslat."
    const outroPatterns = [
        /\s*(Remélem|Megjegyzés|Jegyzet|Szerintem|Véleményem)[\s:].{0,200}$/,
        /\s*(I hope|Note|Comment|This was|That was)[\s:].{0,200}$/i,
    ];
    for (const p of outroPatterns) {
        cleaned = cleaned.replace(p, '').trim();
    }

    // 5. Felesleges külső idézőjelek és határoló karakterek levágása
    // Ha a teljes szöveg idézőjelben van (pl. "..."), eltávolítjuk.
    const trimmed = cleaned.trim();
    if ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
        (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
        cleaned = trimmed.slice(1, -1);
    }

    return cleaned.trim();
};

/**
 * isTechnicalArtifact — ellenőrzi, hogy egy javasolt szövegrészlet technikai
 * artefaktum-e (HTML tag, JSON szintaxis, kódrészlet), amit a modell
 * tévesen javasolt. A Gemini változat specifikációja szerint.
 *
 * Ha a modell egy javító/bővítő/folytató javaslatban HTML tag-et (pl. <p>, </span>)
 * vagy JSON szintaxist (pl. "id": "fix-1") javasol, azt a rendszer automatikusan
 * eldobja, így a felhasználóhoz kizárólag valós magyar szövegjavítások jutnak el.
 *
 * @returns true ha a szöveg technikai artefaktum (el kell dobni)
 */
export const isTechnicalArtifact = (text: string): boolean => {
    if (!text || typeof text !== 'string') return false;

    // 1. Ha a szöveg CSAK HTML tag-eket tartalmaz (pl. "<p>", "</span>")
    // és nincs valódi szöveg, technikai artefaktum.
    const onlyHtmlTags = text.replace(/<\/?[a-zA-Z][^>]*>/g, '').trim();
    if (onlyHtmlTags.length === 0) return true;

    // 2. Ha a szöveg JSON szintaxist tartalmaz (pl. "id": "fix-1", "originalSnippet":)
    // és a valódi tartalom rövid, technikai artefaktum.
    const jsonPatterns = [
        /^\s*"[a-zA-Z_]+"\s*:\s*"/,  // "key": "value" formátum
        /"originalSnippet"\s*:/,
        /"suggestedSnippet"\s*:/,
        /"explanation"\s*:/,
        /"id"\s*:\s*"(fix|bővítés|folytatás|korrektúra)/i,
    ];
    for (const p of jsonPatterns) {
        if (p.test(text)) {
            // Ha van JSON szintaxis, de a valódi tartalom hosszú (> 100 kar),
            // lehet, hogy a modell a tartalom mellé JSON-t is írt — ilyenkor
            // nem dobjuk el (a cleanRawTextSnippet majd levágja a JSON-t).
            const realContent = text.replace(/"[a-zA-Z_]+"\s*:\s*"/g, '').replace(/"\s*,?\s*}/g, '').trim();
            if (realContent.length < 100) return true;
        }
    }

    // 3. Ha a szöveg CSAK kódblokk jelölőkből áll (pl. "```json", "```")
    if (/^```[a-zA-Z]*\s*```$/.test(text.trim())) return true;

    return false;
};

/**
 * formatContinuationSnippet — ha a modell elfelejti a JSON tömböt és sima
 * szöveggel válaszol, a rendszer nem dob hibát: a nyers választ bekezdésekre
 * (<p data-type="normal">) bontja, ráfuttatja a gondolatjeles Safi-szabályt,
 * és automatikusan beilleszthető javaslattá alakítja.
 *
 * A Gemini változat specifikációja szerint.
 *
 * @param rawText A modell nyers válasza (nem JSON formátumban)
 * @param lastSentenceAnchor A legutolsó mondat (horgony), amihez a folytatás
 *   illeszkedik. Ez lesz az originalSnippet.
 * @returns Egy AIFixSuggestion-szerű objektum, amit a caller beilleszthet a
 *   javaslatok listájába.
 */
export const formatContinuationSnippet = (rawText: string, lastSentenceAnchor: string, dialogueIndent = false): {
    id: string;
    originalSnippet: string;
    suggestedSnippet: string;
    explanation: string;
    type: string;
} | null => {
    if (!rawText || typeof rawText !== 'string' || rawText.trim().length === 0) return null;

    // Tisztítás: vezérlőkarakterek, kódblokkok, bevezetők/záró megjegyzések
    let cleaned = cleanRawTextSnippet(rawText);

    // Ha a tisztított szöveg üres, nincs mit formázni
    if (cleaned.trim().length === 0) return null;

    // Ha a szöveg már HTML bekezdéseket tartalmaz, megtartjuk őket
    if (/<p[\s>]/i.test(cleaned)) {
        // A Safi szabály csak a felhasználó által bekapcsolt állapotban érvényes.
        const safe = dialogueIndent ? applySafiRule(cleaned) : cleaned;
        return {
            id: 'folytatas-fallback-' + Date.now(),
            originalSnippet: lastSentenceAnchor,
            suggestedSnippet: safe,
            explanation: 'A történet folytatása az előzmények alapján.',
            type: 'Folytatás',
        };
    }

    // Sima szöveg: bekezdésekre bontjuk üres sorok vagy dupla sortörések alapján
    // Ezután minden bekezdést <p data-type="normal"> tag-be csomagolunk.
    const paragraphs = cleaned
        .split(/\n\s*\n/)
        .map(p => p.trim())
        .filter(p => p.length > 0);

    if (paragraphs.length === 0) return null;

    const htmlParagraphs = paragraphs
        .map(p => `<p data-type="normal">${p.replace(/\n/g, '<br>')}</p>`)
        .join('\n');

    // Safi szabály csak aktív felhasználói beállítás esetén.
    const safe = dialogueIndent ? applySafiRule(htmlParagraphs) : htmlParagraphs;

    return {
        id: 'folytatas-fallback-' + Date.now(),
        originalSnippet: lastSentenceAnchor,
        suggestedSnippet: safe,
        explanation: 'A történet folytatása az előzmények alapján.',
        type: 'Folytatás',
    };
};

/**
 * replaceNonTextWithPlaceholders — a nehéz média tartalmat (képek, SVG, audio,
 * Base64 kódok) könnyű leíró címkékre cseréli, mielőtt a szöveg az AI-hoz kerül.
 *
 * A Gemini változat specifikációja szerint:
 *   <img alt="Vár a dombtetőn"> → [KÉP: Vár a dombtetőn]
 *   <svg>...</svg> → [GRAFIKA]
 *   <audio>...</audio> → [HANGFELVÉTEL]
 *   <video>...</video> → [VIDEÓ]
 *
 * Ez a függvény a simplifyHtmlForAI KIEGÉSZÍTÉSE — a simplifyHtmlForAI a
 * strukturális tageket kezeli, ez a függvény a nehéz média tartalmat.
 */
export const replaceNonTextWithPlaceholders = (html: string): string => {
    if (!html || typeof html !== 'string') return html || '';

    const getAttr = (attrs: string, name: string): string => {
        const match = attrs.match(new RegExp("\\b" + name + "\\s*=\\s*[\"']([^\"']*)[\"']", 'i'));
        return match?.[1]?.trim() || '';
    };
    const dimensions = (attrs: string): string => {
        const style = getAttr(attrs, 'style');
        const read = (name: string) => getAttr(attrs, name) || style.match(new RegExp("(?:^|;)\\s*" + name + "\\s*:\\s*([^;]+)", 'i'))?.[1]?.trim() || '';
        const width = read('width');
        const height = read('height');
        return width || height ? width + 'x' + height : 'unspecified';
    };

    let result = html;

    // Media elements become small, reversible-at-the-caller descriptive markers.
    // No embedded bytes, full SVG markup or media URLs are exposed to text models.
    result = result.replace(/<img\b([^>]*)>/gi, (_match, attrs: string) =>
        '[IMAGE: TYPE:' + (getAttr(attrs, 'src').match(/^data:([^;,]+)/i)?.[1] || 'image') +
        ' | SIZE:' + dimensions(attrs) + (getAttr(attrs, 'alt') ? ' | ALT:' + getAttr(attrs, 'alt').slice(0, 120) : '') + ']'
    );
    result = result.replace(/<svg\b([^>]*)>[\s\S]*?<\/svg>/gi, (_match, attrs: string) =>
        '[SVG: SIZE:' + dimensions(attrs) + (getAttr(attrs, 'viewBox') ? ' | VIEWBOX:' + getAttr(attrs, 'viewBox').slice(0, 80) : '') + ']'
    );
    result = result.replace(/<audio\b([^>]*)>[\s\S]*?<\/audio>/gi, '[AUDIO: media placeholder]');
    result = result.replace(/<video\b([^>]*)>[\s\S]*?<\/video>/gi, (_match, attrs: string) =>
        '[VIDEO: SIZE:' + dimensions(attrs) + ']'
    );
    result = result.replace(/<iframe\b([^>]*)>[\s\S]*?<\/iframe>/gi, (_match, attrs: string) =>
        '[EMBEDDED_CONTENT: SIZE:' + dimensions(attrs) + ']'
    );
    result = result.replace(/data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,[a-z0-9+/=]+/gi, (_match, mime: string) =>
        '[EMBEDDED_MEDIA: TYPE:' + mime.toLowerCase() + ']'
    );

    return result;
};
/**
 * htmlToCleanText — a HTML-t tiszta szöveggé konvertálja a Gemini változat
 * specifikációja szerint:
 *   - <p>, <div>, <h2> tageket dupla újsorrá alakítja
 *   - minden HTML taget eltávolít
 *   - feloldja a karakteres entitásokat (&nbsp;, &amp;, &shy;)
 *
 * Ez a függvény a stripHtml KIEGÉSZÍTÉSE — a stripHtml csak a textContent-ot
 * adja vissza, ez a függvény a bekezdéshatárokat is megőrzi.
 */
export const htmlToCleanText = (html: string): string => {
    if (!html || typeof html !== 'string') return html || "";

    let result = html;

    // 1. Bekezdés/cím tageket dupla újsorrá alakít
    result = result.replace(/<\/(?:p|div|h[1-6]|li|tr|blockquote)>/gi, '\n\n');
    result = result.replace(/<(?:p|div|h[1-6]|li|tr|blockquote)[^>]*>/gi, '\n\n');
    // <br> tageket újsorrá
    result = result.replace(/<br\s*\/?>/gi, '\n');

    // 2. Minden HTML taget eltávolít
    result = result.replace(/<[^>]+>/g, '');

    // 3. Karakteres entitások feloldása
    result = result.replace(/&nbsp;/g, ' ');
    result = result.replace(/&shy;/g, '');
    result = result.replace(/&amp;/g, '&');
    result = result.replace(/&lt;/g, '<');
    result = result.replace(/&gt;/g, '>');
    result = result.replace(/&quot;/g, '"');
    result = result.replace(/&#39;/g, "'");
    result = result.replace(/&hellip;/g, '…');
    result = result.replace(/&mdash;/g, '—');
    result = result.replace(/&ndash;/g, '–');

    // 4. Több szóközt egybevon
    result = result.replace(/[ \t]+/g, ' ');
    // 3+ újsort 2-re
    result = result.replace(/\n{3,}/g, '\n\n');

    // 5. Minden sor trim
    result = result.split('\n').map(l => l.trim()).join('\n');

    return result.trim();
};

// ════════════════════════════════════════════════════════════════════════
// PUTER ÉS ÁLTALÁNOS ASYNC SEGÉDEK (4. javítási kör, 1. rész)
// ════════════════════════════════════════════════════════════════════════

/**
 * Promise-verseny időkorláttal és megszakítható signal-lal.
 *
 * A Puter.js `puter.ai.chat()` NEM fogad el AbortSignal-t, ezért ott nem
 * tudjuk a fetch-hez hasonlóan megszakítani a hívást. Ez a segédfüggvény
 * egységesíti a viselkedést: a Promise versenyez egy timeouttal és a
 * felhasználói Stop-signallal. A lassú hívás így sem akasztja fel örökre
 * az éjjeli műszakot.
 */
export const raceWithTimeout = <T>(
    promise: Promise<T>,
    timeoutMs: number,
    signal?: AbortSignal,
    label: string = 'AI'
): Promise<T> => {
    if (signal?.aborted) {
        return Promise.reject(new DOMException('Aborted', 'AbortError'));
    }
    return new Promise<T>((resolve, reject) => {
        let settled = false;
        const cleanup = () => {
            clearTimeout(timer);
            signal?.removeEventListener('abort', onAbort);
        };
        const finish = (fn: () => void) => {
            if (settled) return;
            settled = true;
            cleanup();
            fn();
        };
        const timer = setTimeout(() => {
            finish(() => reject(new Error(`${label} időtúllépés (${Math.round(timeoutMs / 1000)} mp).`)));
        }, Math.max(1, timeoutMs));
        const onAbort = () => {
            finish(() => reject(new DOMException('Aborted', 'AbortError')));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        promise.then(
            value => finish(() => resolve(value)),
            error => finish(() => reject(error))
        );
    });
};

/**
 * Puter.js válaszának egységes szöveg-kinyerése.
 * A Puter válaszformátuma verziótól függően lehet:
 *   - string,
 *   - { message: { content: string } },
 *   - { message: { content: [{ type, text }] } },
 *   - { text: string } / { content: string }.
 * A gondolkodási (reasoning) mező SOHA nem lesz a végső válasz.
 */
export const extractPuterText = (response: unknown): string => {
    if (response === null || response === undefined) return '';
    if (typeof response === 'string') return response;

    const anyResponse = response as any;
    const message = anyResponse.message;

    if (typeof message === 'string') return message;

    if (message && typeof message === 'object') {
        if (typeof message.content === 'string') return message.content;
        if (Array.isArray(message.content)) {
            return message.content
                .map((part: any) => {
                    if (typeof part === 'string') return part;
                    if (part && typeof part.text === 'string') return part.text;
                    if (part && typeof part.content === 'string') return part.content;
                    return '';
                })
                .join('');
        }
    }

    if (typeof anyResponse.text === 'string') return anyResponse.text;
    if (typeof anyResponse.content === 'string') return anyResponse.content;

    return '';
};

/**
 * Puter-hiba normalizálása. A Puter bejelentkezés hiányában különböző
 * szövegeket ad — ezeket egységes, végleges `PUTER_AUTH_REQUIRED` hibává
 * alakítjuk, hogy a fallback ne próbálja hiába újra ugyanazt.
 */
export const normalizePuterError = (error: unknown): unknown => {
    if (error instanceof ProviderError) return error;
    const message = error instanceof Error ? error.message : String(error ?? '');
    const lower = message.toLowerCase();
    const looksLikeAuth = /(^|\D)401(\D|$)/.test(message)
        || lower.includes('auth')
        || lower.includes('login')
        || lower.includes('sign in')
        || lower.includes('session')
        || lower.includes('not signed');
    if (looksLikeAuth) {
        return new ProviderError(
            `PUTER_AUTH_REQUIRED: Bejelentkezés szükséges a Puter.js szolgáltatáshoz. (${message.substring(0, 160)})`,
            { provider: 'puter', status: 401, kind: 'permanent', code: 'PUTER_AUTH_REQUIRED', cause: error }
        );
    }
    return error;
};
