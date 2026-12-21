// Ez a fájl felel a szöveg tisztításáért és a "hatalmas rések" eltüntetéséért.

import { sanitizeEditorHtml, stripSuggestionMarkers } from './HtmlSanitizer';

// ─────────────────────────────────────────────────────────────────────────
// HIBA JAVÍTÁS (2026-10-05, AI utasítás → oldaltörés törik):
// A `saveInstruction` korábban `Range.surroundContents(span)`-t használt,
// ami `InvalidStateError`-t dob, ha a kijelölés blokk határokon átível
// (több bekezdés — gyakori használat). A catch fallback `extractContents()` +
// `span.appendChild(fragment)` segítségével BLOKK elemeket (`<p>`) tett
// egy inline `<span>` belsejébe — érvénytelen HTML, ami tönkreteszi az
// oldaltörést (a layout engine csak a közvetlen gyerkekeket iterálja, és
// a `<p>`-k a span belsejében láthatatlanok lesznek a paginátor számára).
//
// Az alábbi `wrapRangeWithInstruction` HELYESEN kezeli a több-blokkos
// kijelölést: SOSEM tesz blokk elemeket egy span belsejébe. Helyette
// minden blokk elem INLINE gyerkeit külön span-be csomagolja, a blokk
// struktúrát pedig érintetlenül hagyja (a layout engine így helyesen
// látja az oldaltörési pontokat).
// ─────────────────────────────────────────────────────────────────────────

/** Blokk elemek halmaza — ezek SOHA nem kerülhetnek egy inline span belsejébe. */
const BLOCK_TAGS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'SECTION', 'ARTICLE', 'UL', 'OL', 'TABLE', 'TR', 'TD', 'TH', 'HEADER', 'FOOTER', 'PRE', 'FIGURE', 'FIGCAPTION']);

// ─────────────────────────────────────────────────────────────────────────
// SABLON-KONTÉNER VÉDELEM (Task T1, 2026-11-08 — Kiro-elemzés után):
// A naptár/újság/forgatókönyv sablonok CSS-grid rácsos HTML-t állítanak elő.
// A sanitizeContent korábban MINDEN DIV-et P-vé alakított és letörölte az
// inline stílusokat → a naptár 955 szétszórt bekezdéssé esett szét
// (élőben teszteltük). A tartalomjegyzék (.story-toc-container) már eddig is
// kivétel volt — UGYANEZ a védelem mostantól a .story-template-container-re
// is érvényes: a benne lévő DIV-ek, cellák és inline stílusok érintetlenek
// maradnak, a tördelés pedig a konténert egyetlen (oszthatatlan) blokként
// kezeli és a page-break-after stílus alapján oldalra tördeli.
// ─────────────────────────────────────────────────────────────────────────
export const TEMPLATE_CONTAINER_CLASS = 'story-template-container';

/** Igaz, ha az elem sablon-konténerben van (vagy maga az). */
const isInTemplateContainer = (el: Element): boolean =>
    el.classList?.contains(TEMPLATE_CONTAINER_CLASS) ||
    !!el.closest?.(`.${TEMPLATE_CONTAINER_CLASS}`);

/** Létrehoz egy instruction span-t a megadott attribútumokkal. */
function makeInstructionSpan(instruction: string, type?: string): HTMLSpanElement {
    const span = document.createElement('span');
    span.setAttribute('data-instruction', instruction);
    if (type) span.setAttribute('data-instruction-type', type);
    span.className = type === 'video'
        ? 'instruction-highlight instruction-video'
        : 'instruction-highlight';
    span.style.display = 'inline';
    return span;
}

/**
 * Egy blokk elem KÖZVETLEN inline gyermeleit instruction span-be csomagolja.
 * A beágyazott blokk elemekbe rekurzívan belép (minden blokk saját span-t kap).
 * A blokk struktúra és a sorrend érintetlen marad.
 */
function processBlockChildren(block: Element, instruction: string, type?: string): void {
    const newChildren: Node[] = [];
    let inlineBuffer: Node[] = [];
    const flushInline = () => {
        if (inlineBuffer.length === 0) return;
        const span = makeInstructionSpan(instruction, type);
        inlineBuffer.forEach(n => span.appendChild(n));
        newChildren.push(span);
        inlineBuffer = [];
    };
    Array.from(block.childNodes).forEach(child => {
        if (child.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.has((child as Element).tagName)) {
            // Beágyazott blokk — flush, rekurzió, blokk megőrzése (NEM span-be)
            flushInline();
            processBlockChildren(child as Element, instruction, type);
            newChildren.push(child);
        } else {
            inlineBuffer.push(child);
        }
    });
    flushInline();
    // Cseréljük a blokk gyermekeit az új listára
    while (block.firstChild) block.removeChild(block.firstChild);
    newChildren.forEach(c => block.appendChild(c));
}

/**
 * Egy Range tartalmát instruction span-be csomagolja — HELYESEN kezeli a
 * több-blokkos kijelölést. SOSEM tesz blokk elemeket egy inline span belsejébe.
 *
 * - Ha a kijelölés CSAK inline tartalmat tartalmaz (egy bekezdésen belül):
 *   az egészet egy span-be csomagolja (biztonságos).
 * - Ha a kijelölés BLOKK elemeket is tartalmaz (több bekezdés):
 *   minden blokk elem INLINE gyermeleit külön span-be csomagolja, a blokk
 *   struktúrát érintetlenül hagyja. Így a layout engine továbbra is látja
 *   a blokk határokat és helyesen végzi az oldaltörést.
 */
export const wrapRangeWithInstruction = (range: Range, instruction: string, type?: string): void => {
    if (!range || range.collapsed) return;
    const fragment = range.extractContents();
    const topChildren = Array.from(fragment.childNodes);
    const hasBlock = topChildren.some(n => n.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.has((n as Element).tagName));

    if (!hasBlock) {
        // Tiszta inline tartalom — egy span elég (biztonságos)
        const span = makeInstructionSpan(instruction, type);
        span.appendChild(fragment);
        range.insertNode(span);
        return;
    }

    // Több-blokkos kijelölés: minden blokkot külön dolgozunk fel.
    // Az egymást követő inline node-okat egy span-be csoportosítjuk.
    const processed = document.createDocumentFragment();
    let inlineBuffer: Node[] = [];
    const flushInline = () => {
        if (inlineBuffer.length === 0) return;
        const span = makeInstructionSpan(instruction, type);
        inlineBuffer.forEach(n => span.appendChild(n));
        processed.appendChild(span);
        inlineBuffer = [];
    };
    topChildren.forEach(node => {
        if (node.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.has((node as Element).tagName)) {
            flushInline();
            const block = node as Element;
            processBlockChildren(block, instruction, type);
            processed.appendChild(block);
        } else {
            inlineBuffer.push(node);
        }
    });
    flushInline();
    range.insertNode(processed);
};

/**
 * VÉDEKEZŐ sanitize lépés: észleli az érvénytelen struktúrát (egy span,
 * amely blokk elemeket tartalmaz) és kijavítja — a blokk elemeket kiveszi
 * a span-ből, az inline gyermeleiket pedig külön span-be csomagolja.
 *
 * Ez megvédi a már megsérült tartalmat (pl. régi mentések, ahol a
 * saveInstruction catch fallback hibás struktúrát hozott létre).
 */
const fixInvalidInstructionSpans = (container: HTMLElement): void => {
    // Keresünk minden instruction span-t, ami blokk elemeket tartalmaz
    const instructionSpans = Array.from(container.querySelectorAll('span[data-instruction], span.instruction-highlight')) as HTMLElement[];
    instructionSpans.forEach(span => {
        const hasBlockChild = Array.from(span.childNodes).some(
            n => n.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.has((n as Element).tagName)
        );
        if (!hasBlockChild) return; // rendben van, inline tartalom

        // HIBÁS struktúra: span blokk elemeket tartalmaz.
        // Mentjük az instruction attribútumokat, kicsomagoljuk a span-t,
        // majd minden blokk inline gyermeleit újra span-be csomagoljuk.
        const instruction = span.getAttribute('data-instruction') || '';
        const type = span.getAttribute('data-instruction-type') || undefined;
        const parent = span.parentNode;
        if (!parent) return;

        // HIBA JAVÍTÁS (2026-10-05): NE használjunk <div> wrappert (az
        // utána következő div→p konverzió beágyazott <p>-ket eredményezne).
        // Helyette egy DocumentFragment-be építjük a helyes struktúrát, és
        // közvetlenül a span helyére tesszük (a blokk elemek a parent közvetlen
        // gyermekei lesznek, inline gyermeik pedig instruction span-be csomagolva).
        const topChildren = Array.from(span.childNodes);
        const newFragment = document.createDocumentFragment();
        let inlineBuffer: Node[] = [];
        const flushInline = () => {
            if (inlineBuffer.length === 0) return;
            const newSpan = makeInstructionSpan(instruction, type);
            inlineBuffer.forEach(n => newSpan.appendChild(n));
            newFragment.appendChild(newSpan);
            inlineBuffer = [];
        };
        topChildren.forEach(node => {
            if (node.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.has((node as Element).tagName)) {
                // Blokk elem — processBlockChildren az inline gyermekeit span-be teszi,
                // a blokk struktúra megmarad. A blokk maga a parent közvetlen gyermeke lesz.
                flushInline();
                processBlockChildren(node as Element, instruction, type);
                newFragment.appendChild(node);
            } else {
                inlineBuffer.push(node);
            }
        });
        flushInline();
        // Cseréljük a span-t a fragment-re KÖZVETLENÜL (nincs div wrapper).
        // A DocumentFragment children-je a parent közvetlen gyermekeivé válik.
        parent.replaceChild(newFragment, span);
    });
};

export const sanitizeContent = (html: string): string => {
    if (!html) return '<p><br></p>';

    // 0. BIZTONSÁG (2026-12-11, 1. biztonsági kör): tárolt XSS kiszűrése
    // MINDEN szerkezeti tisztítás ELŐTT. A DOMPurify eltávolítja a
    // <script>, on* eseménykezelő, javascript:-URL, <iframe> stb. vektorokat,
    // de MEGTARTJA a tördelőmotor által használt span/osztály/inline stílus/
    // data-* szerkezetet. Enélkül az AI-válasz, a beillesztett vagy a
    // megnyitott .story tartalom kódot futtathatott a rendererben.
    const safe = sanitizeEditorHtml(html);
    if (!safe) return '<p><br></p>';

    // 1. Basic cleaning: remove duplicated BRs (avoiding regex on tags that might break Base64)
    let clean = safe.replace(/(<br\s*\/?>\s*){3,}/gi, '<br><br>'); // Max 2 BR in a row


    // 2. DOM alapú mélytisztítás
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = clean;

    // 2.0 HIBA JAVÍTÁS (2026-10-05): Érvénytelen instruction span-ek kijavítása
    // (span, ami blokk elemeket tartalmaz). Ezt MINDEN más lépés ELŐTT végezzük,
    // hogy a későbbi lépések (div→p konverzió, stb.) már helyes struktúrán dolgozzanak.
    fixInvalidInstructionSpans(tempDiv);

    // 2.1 Safely convert DIVs to Ps in the DOM (to avoid corrupting Base64 in strings)
    // TOC containers and their children are exempt — they have custom generated layout
    // T1 (2026-11-08): a SABLON-konténerek (naptár/újság/forgatókönyv rácsok) is
    // exemptek — a div→p konverzió szétrombolná a CSS-grid rácsokat.
    const divs = Array.from(tempDiv.querySelectorAll('div'));
    divs.forEach(div => {
        if (div.classList.contains('story-toc-container') || div.closest('.story-toc-container')) return;
        if (isInTemplateContainer(div)) return;
        const p = document.createElement('p');
        // Copy relevant styles/classes if needed
        if (div.style.textAlign) p.style.textAlign = div.style.textAlign;
        while(div.firstChild) p.appendChild(div.firstChild);
        div.parentNode?.replaceChild(p, div);
    });

    // Először csomagoljuk ki az üres span-okat és felesleges konténereket
    const spans = Array.from(tempDiv.querySelectorAll('span')) as HTMLElement[];
    spans.forEach(span => {

        const isInstruction = span.hasAttribute('data-instruction') || span.classList.contains('instruction-highlight');
        if (!isInstruction && !span.className && span.style.length === 0) {
            // Üres, formázatlan span -> kuka (unwrap)
            const parent = span.parentNode;
            while(span.firstChild) parent?.insertBefore(span.firstChild, span);
            parent?.removeChild(span);
        }
    });

    const paragraphs = Array.from(tempDiv.querySelectorAll('p, h1, h2, h3, h4, h5, h6')) as HTMLElement[];
    
    paragraphs.forEach(p => {
        // Skip paragraphs inside TOC container — they have custom generated layout styles
        if (p.closest('.story-toc-container')) return;
        // T1 (2026-11-08): a sablon-konténerek BELSŐ bekezdései (pl. forgatókönyv
        // dialógus-behúzásai, újságcikkek) megtartják az inline stílusaikat.
        if (isInTemplateContainer(p)) return;
        // Stílusok (pl. height: 500px, margin-top: 100px) törlése
        // Kivétel: data-layout-shift (amit a layout engine használ) és text-align
        const align = p.style.textAlign;
        p.removeAttribute('style');
        if (align) p.style.textAlign = align;
        
        // Osztályok törlése (kivéve author, note)
        // T3 (2026-11-08): a forgatókönyv (screenplay-*) és önéletrajz
        // (resume-section) sablon-osztályok is megmaradnak — a végleges
        // formázást az index.css szabályai adják.
        const cls = p.className;
        p.removeAttribute('class');
        const KEEP_CLASSES = [
            'author', 'note',
            'screenplay-title', 'screenplay-author', 'screenplay-page',
            'screenplay-scene', 'screenplay-transition', 'screenplay-character',
            'screenplay-parenthetical', 'screenplay-dialogue',
            'resume-section'
        ];
        for (const keep of KEEP_CLASSES) {
            if (cls.includes(keep)) p.classList.add(keep);
        }
        
        // Non-breaking space hegyek és láthatatlan karakterek tisztítása
        let text = p.textContent || '';
        const htmlContent = p.innerHTML.trim();
        const hasImg = p.querySelector('img');
        // HIBA JAVÍTÁS (2026-10-05, "tooltip működik, highlight nem"):
        // Ha a `<p>` tartalmaz instruction span-t (`data-instruction` vagy
        // `instruction-highlight` class), NE töröljük — még ha a span üres is.
        // A felhasználó szándékosan helyezte el az utasítást; a span jelenléte
        // akkor is értelmes, ha a szöveges tartalom üres (pl. egy "háttér"
        // utasítás, ami nem jelenik meg szövegként, csak hover tooltip-ként).
        // KORÁBBAN: a `isEmptyText && !hasImg && brCount === 0` feltétel
        // törölte az ilyen `<p>`-ket → az instruction span ELTŰNT → a highlight
        // nem látszott (de a DOM-ban lévő span miatt a hover tooltip még
        // működött a törlés előtti pillanatban).
        const hasInstruction = !!p.querySelector('span[data-instruction], span.instruction-highlight');
        const isEmptyText = text.replace(/[\s\u00A0]+/g, '').length === 0;
        
        // 3. Üres sorok KEZELÉSE - engedjük a több üres bekezdést (több ENTER)
        // Ha a bekezdésben nincs kép, és nincs benne érdemi szöveg (csak whitespace vagy &nbsp;), akkor:
        // - Ha nincs <br> -> TÖRLÖLJÜK (ez valószínűleg tisztításiartifact)
        // - Ha VAN <br> -> MEGTARTJUK (ez szándékos üres sor / ENTER)
        //   Ne redukáljuk 1-re, hagyjuk a felhasználó több ENTER-t
        // KIVÉTEL: ha a `<p>` instruction span-t tartalmaz, NEM töröljük.
        if (!hasImg && isEmptyText && !hasInstruction) {
            const brCount = (htmlContent.match(/<br/gi) || []).length;
            if (brCount === 0) {
                p.remove(); // Teljesen üres, nincs br, nincs instruction -> Törlés
            }
            // Ha brCount >= 1: MEGTARTJUK az összes <br>-t (több ENTER = több üres sor)
        }
    });

    // Képek "kiszabadítása": Ha egy P tagben csak egy IMG van, ne legyen P marginja, vagy legyen külön osztálya
    const images = Array.from(tempDiv.querySelectorAll('img'));
    images.forEach(img => {
        // T1: sablon-konténerben lévő képek (pl. fotós naptár fejlécképe)
        // megtartják az egyedi méretezésüket (height:100% / object-fit:cover).
        if (isInTemplateContainer(img)) return;
        const parent = img.parentElement;
        if (parent && parent.tagName === 'P' && parent.textContent?.trim() === '') {
            parent.style.textAlign = 'center'; // Képek középre
            parent.style.textIndent = '0'; // Nincs behúzás képeknél
        }
        img.style.maxWidth = '100%';
        img.style.height = 'auto';
    });

    if (!tempDiv.innerHTML.trim()) return '<p><br></p>';
    return tempDiv.innerHTML;
};

// ÚJ: Szigorú Beillesztés Tisztító (Paste Sanitizer)
// Ez a rutin felel azért, hogy a Copy/Paste során ne kerüljön szemét (span style, class) a rendszerbe.
export const cleanPasteHtml = (html: string): string => {
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = sanitizeEditorHtml(html) || '';

    // Rekurzív tisztító függvény: Kivesz mindent, ami nem p, b, i, img
    const walkAndClean = (node: Node): Node | null => {
        // 1. Ha szöveg, mehet
        if (node.nodeType === Node.TEXT_NODE) {
            return node.cloneNode(true);
        }

        // 2. Ha elem
        if (node.nodeType === Node.ELEMENT_NODE) {
            const el = node as HTMLElement;
            const tagName = el.tagName.toLowerCase();

            // Képek megtartása
            if (tagName === 'img') {
                const img = document.createElement('img');
                if (el.hasAttribute('src')) img.src = el.getAttribute('src')!;
                img.style.maxWidth = '100%';
                return img;
            }

            // Engedélyezett formázások (attribútumok NÉLKÜL)
            if (['b', 'strong', 'i', 'em', 'u'].includes(tagName)) {
                const newTag = document.createElement(tagName === 'strong' ? 'b' : tagName === 'em' ? 'i' : tagName);
                el.childNodes.forEach(child => {
                    const cleanedChild = walkAndClean(child);
                    if (cleanedChild) newTag.appendChild(cleanedChild);
                });
                return newTag;
            }

            // AI Utasítások megtartása (KIVÉTEL a span-ok közül)
            if (tagName === 'span' && (el.hasAttribute('data-instruction') || el.classList.contains('instruction-highlight'))) {
                const span = document.createElement('span');
                span.className = 'instruction-highlight';
                if (el.hasAttribute('data-instruction')) {
                    span.setAttribute('data-instruction', el.getAttribute('data-instruction')!);
                }
                if (el.hasAttribute('title')) {
                    span.setAttribute('title', el.getAttribute('title')!);
                }
                if (el.getAttribute('data-instruction-type')) {
                    span.setAttribute('data-instruction-type', el.getAttribute('data-instruction-type')!);
                }
                if (span.getAttribute('data-instruction-type') === 'video') span.classList.add('instruction-video');
                el.childNodes.forEach(child => {
                    const cleanedChild = walkAndClean(child);
                    if (cleanedChild) span.appendChild(cleanedChild);
                });
                return span;
            }

            // Sortörések
            if (tagName === 'br') return document.createElement('br');

            // Bekezdések és címsorok (attribútumok NÉLKÜL)
            if (['p', 'h1', 'h2', 'h3', 'div'].includes(tagName)) {
                const newTag = document.createElement(tagName === 'div' ? 'p' : tagName);
                el.childNodes.forEach(child => {
                    const cleanedChild = walkAndClean(child);
                    if (cleanedChild) newTag.appendChild(cleanedChild);
                });
                return newTag;
            }

            // Figure és figcaption (képfelirat konténer) — attribútumok NÉLKÜL,
            // de a gyermekeket (img, figcaption) megtartjuk.
            if (tagName === 'figure' || tagName === 'figcaption') {
                const newTag = document.createElement(tagName);
                el.childNodes.forEach(child => {
                    const cleanedChild = walkAndClean(child);
                    if (cleanedChild) newTag.appendChild(cleanedChild);
                });
                return newTag;
            }

            // Minden más (span, font, style, script, stb.) -> UNWRAP (Kicsomagolás)
            // Csak a tartalmát tartjuk meg, a taget eldobjuk.
            const fragment = document.createDocumentFragment();
            el.childNodes.forEach(child => {
                const cleanedChild = walkAndClean(child);
                if (cleanedChild) fragment.appendChild(cleanedChild);
            });
            return fragment;
        }
        return null;
    };

    const cleanFragment = document.createDocumentFragment();
    tempDiv.childNodes.forEach(child => {
        const cleaned = walkAndClean(child);
        if (cleaned) cleanFragment.appendChild(cleaned);
    });

    // Végső normalizálás: biztosítsuk, hogy a szövegek <p>-ben legyenek
    const finalDiv = document.createElement('div');
    finalDiv.appendChild(cleanFragment);
    
    // Végső tisztítás (üres sorok, stb)
    return sanitizeContent(finalDiv.innerHTML);
};

// Belív/export tisztítás: az AI-utasítás jelölések ne kerüljenek színezve a kész könyvbe.
// - Hangoskönyv (audio) utasítás: a szöveg megmarad, színezés nélkül (szokványos szövegként).
// - Videó (háttér) utasítás: teljesen kikerül a belívből (nem látszódhat).
// A span eltávolítása után normalize()-oljuk a parent-et, hogy ne maradjanak
// felesleges üres text node-ok, amelyek extra réseket okozhatnak a szövegben.
export const cleanContentForExport = (html: string): string => {
    if (!html) return '';
    const tempDiv = document.createElement('div');
    // BIZTONSÁG (2026-12-11): export előtt is szűrjük a kódvektorokat
    // (script / on* / javascript:), hogy a kész PDF/EPUB se tartalmazhasson
    // futtatható tartalmat.
    tempDiv.innerHTML = sanitizeEditorHtml(stripSuggestionMarkers(html));
    // M12 (2026-11-13): a kényszerített szóelválasztás lágy kötőjelei (U+00AD)
    // a TÖRDELÉS műtermékei — a szövegalapú exportokból (EPUB/FB2/txt/md/docx/
    // html) ki kell szűrni őket. (A belív-előnézet ezt követően ÚJRATÖRDEL az
    // executeLayout-tal, ami visszainjektálja őket → WYSIWYG marad; a
    // PDF/Apple-EPUB utak a nyers tartalomból tördelnek ugyanígy.)
    const hyphWalker = document.createTreeWalker(tempDiv, NodeFilter.SHOW_TEXT);
    let htn: Node | null;
    while ((htn = hyphWalker.nextNode())) {
        const t = (htn as Text).textContent;
        if (t && t.indexOf('\u00AD') >= 0) {
            (htn as Text).textContent = t.replace(/\u00AD/g, '');
        }
    }
    const spans = Array.from(tempDiv.querySelectorAll('span[data-instruction], span.instruction-highlight, span.instruction-video')) as HTMLElement[];
    spans.forEach(span => {
        // Mindegy, hogy audio vagy video, a belívben (PDF) csak a szín/jelölés
        // tűnik el, a megjelölt eredeti szöveg megmarad.
        const parent = span.parentNode;
        if (parent) {
            while (span.firstChild) {
                parent.insertBefore(span.firstChild, span);
            }
            parent.removeChild(span);
            // Normalizáljuk a parent-et: összefűzzük a szomszédos text node-okat,
            // hogy elkerüljük az extra réseket a szövegben.
            parent.normalize();
        }
    });
    return tempDiv.innerHTML;
};

// ─────────────────────────────────────────────────────────────────────────
// M9 (2026-11-13): E-KÖNYV TISZTÍTÓ — a tördelőmotor nyomdai nyomai ki.
//
// A szerkesztő tördelőmotora a szerkesztett DOM-ra inline stílusokat és
// data-* attribútumokat ír (tükörmargó: data-layout-shift-l/r + px
// margin-left/right; oldaltolás: nagy px margin-top). Ezek a mentéssel a
// project.content-be is beéghetnek. A NYOMDAI PDF/belív út ÚJRATÖRDEL,
// így ott ártalmatlanok — de az átfolyó (reflowable) e-könyv exportok
// (EPUB, FB2, HTML) NEM tördelnek újra: a beégetett ±px margók ott
// TÜKÖRMARGÓZÁSKÉNT és ÓRIÁSI ÜRES HELYEKKÉNT jelentek meg (felhasználói
// hibajelzés, M9: „a tükörmargózás és az oldalak közti nagy üres
// elválasztások” az EPUB-ban).
//
// Ez a tisztító CSAK a motor saját jeleit veszi ki:
//  - data-layout-shift-l / data-layout-shift-r / data-layout-split /
//    data-layout-fits attribútumok,
//  - inline margin-top/right/bottom/left, HA px-ben van ÉS NEM !important.
// A felhasználó SZÁNDÉKOS formázásai MEGMARADNAK (pl. margin-left: 4em
// !important idézetbehúzás, padding-left: 8px !important, text-align,
// színek, betűtípusok). A nyomdai PDF út ezt NEM hívja — ott a tartalom
// a belívvel pixel-pontosan egyezik.
// ─────────────────────────────────────────────────────────────────────────
export const stripLayoutArtifactsForEbook = (html: string): string => {
    if (!html) return '';
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = sanitizeEditorHtml(stripSuggestionMarkers(html));
    const all = Array.from(tempDiv.querySelectorAll('*')) as HTMLElement[];
    all.forEach(el => {
        // 1. A tördelőmotor saját attribútumai — sosem a felhasználó tartalma
        el.removeAttribute('data-layout-shift-l');
        el.removeAttribute('data-layout-shift-r');
        el.removeAttribute('data-layout-split');
        el.removeAttribute('data-layout-fits');
        // 2. Motor-margók: csak px, csak !important NÉLKÜL (a felhasználó
        //    formázásai em/% és/vagy !important — azok megmaradnak)
        const st = el.style;
        (['margin-top', 'margin-right', 'margin-bottom', 'margin-left'] as const).forEach(prop => {
            const val = st.getPropertyValue(prop);
            const prio = st.getPropertyPriority(prop);
            if (val && /px\s*$/i.test(val.trim()) && prio !== 'important') {
                st.removeProperty(prop);
            }
        });
        // Üresre zsugorodott style attribútum törlése (tisztább XML)
        if (st.length === 0) el.removeAttribute('style');
    });
    return tempDiv.innerHTML;
};
