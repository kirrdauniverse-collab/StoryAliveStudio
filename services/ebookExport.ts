import JSZip from 'jszip';
import { Project } from '../types';
import { saveFile } from './fileService';
import { requireSavedExport } from './exportSafety';
import { stripHtml } from './geminiService';
import { logger } from './loggerService';
import { cleanContentForExport, stripLayoutArtifactsForEbook } from '../components/editor/ContentSanitizer';
import { renderEbookCoverJpegBase64, renderEbookCoverDataUrl, getCoverSizeMm } from './ebookCoverRender';

export interface EbookExportOptions {
    title?: string;
    author?: string;
    lang?: string;
    includeCover?: boolean;
    /** Látható tartalomjegyzék-oldal beszúrása (E5/H5 — e-könyveknél alapból KI). */
    includeToc?: boolean;
    /** E6/M15 (2026-11-14): hátsó borító-oldal beillesztése (égetett blurb-szöveggel). */
    includeCoverBack?: boolean;
    /** E6/M15: hátlap pozíciója — 'afterFront' = az előlap után, 'atEnd' = a könyv végére. */
    backCoverPosition?: 'afterFront' | 'atEnd';
}

const LANG_MAP: Record<string, string> = {
    hu: 'magyar', en: 'English', de: 'Deutsch', fr: 'Français', es: 'Español',
    it: 'Italiano', pl: 'Polski', ro: 'Română', sk: 'Slovenčina', sr: 'Srpski', uk: 'Українська', ru: 'Русский'
};

const xmlEscape = (s: string): string =>
    s.replace(/&/g, '&amp;')
     .replace(/</g, '&lt;')
     .replace(/>/g, '&gt;')
     .replace(/"/g, '&quot;')
     .replace(/'/g, '&apos;');

const sanitizeFilename = (s: string): string =>
    (s || 'konyv').trim().replace(/[\\/:*?"<>|\r\n]+/g, '').replace(/\s+/g, '_') || 'konyv';

// ─── EPUB-striktség segédek (E1, 2026-11-08) ─────────────────────────────────
// A felhasználó EPUB-ja megnyitáskor figyelmeztetést kapott („Yes"-re pedig
// tökéletesen megnyílt). Két klasszikus EPUBCheck-hibát találtunk a csomagban:

// (a) dcterms:modified — az EPUB 3 specifikáció szerint pontosan
//     YYYY-MM-DDTHH:MM:SSZ formátumúnak kell lennie. A new Date().toISOString()
//     ezredmásodpercet is ad („...T10:30:00.123Z"), ami validációs HIBA —
//     az Apple Books és sok olvasó pont ezért mutat figyelmeztető ablakot.
const epubTimestamp = (): string => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

// (b) dc:identifier — az urn:uuid: előtag után ÉRVÉNYES UUID-nek kell állnia.
//     A korábbi `${Date.now()}-storyalive` nem UUID formátum. Ráadásul az OPF
//     és az NCX külön-külön generálta (ms-ra eltérő) azonosítót — most egy
//     közös, könyvenkénti UUID megy mindkettőbe.
const makeUuid = (): string => {
    try {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            return crypto.randomUUID();
        }
    } catch { /* nem böngésző környezet */ }
    // Fallback: RFC 4122 v4 pszeudo-UUID
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });
};

// ─── H1 (2026-11-08): XHTML-érvényesség — a Sigil „érvénytelen XHTML” ───
// figyelmeztetés oka: a DOMParser+outerHTML HTML-szerializáció
//   (1) a void elemeket (<br>, <img>, <hr>…) ZÁRÓ NÉLKÜL írja — XML-ben
//       kötelező az önálló zárás: <br/> — a korábban regényes tartalommal
//       exportált EPUB-ok 59 <br> és 40 <img> miatt voltak érvénytelenek;
//   (2) az U+00A0-at &nbsp; NEVES entitásként írja — XML-ben csak az 5
//       elődefinált entitás érvényes, a többi numerikus kell legyen (&#160;).
const VOID_TAGS_RE = '<(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)\\b([^>]*?)(\\s*/?)>';
const NAMED_ENTITIES: Record<string, string> = {
    nbsp: '&#160;', shy: '&#173;', copy: '&#169;', reg: '&#174;', trade: '&#8482;',
    mdash: '&#8212;', ndash: '&#8211;', hellip: '&#8230;', laquo: '&#171;', raquo: '&#187;',
    ldquo: '&#8220;', rdquo: '&#8221;', lsquo: '&#8216;', rsquo: '&#8217;', bull: '&#8226;',
    deg: '&#176;', plusmn: '&#177;', times: '&#215;', divide: '&#247;', middot: '&#183;',
    sect: '&#167;', para: '&#182;', dagger: '&#8224;', permil: '&#8240;', euro: '&#8364;',
    pound: '&#163;', eacute: '&#233;', egrave: '&#232;', aacute: '&#225;', agrave: '&#224;',
    oacute: '&#243;', uacute: '&#250;', iacute: '&#237;', ccedil: '&#231;', ntilde: '&#241;',
    ouml: '&#246;', uuml: '&#252;', auml: '&#228;', szlig: '&#223;', oelig: '&#339;',
    Ouml: '&#214;', Uuml: '&#220;', Auml: '&#196;'
};
const xhtmlify = (html: string): string => html
    .replace(new RegExp(VOID_TAGS_RE, 'gi'), (_m, tag, attrs) => `<${tag}${attrs}/>`)
    .replace(/&([a-zA-Z]+);/g, (m, name) => {
        const lower = String(name).toLowerCase();
        if (lower === 'amp' || lower === 'lt' || lower === 'gt' || lower === 'quot' || lower === 'apos') return m; // 5 elődefinált — érvényes
        return NAMED_ENTITIES[lower] || NAMED_ENTITIES[String(name)] || m;
    });

// XML 1.0-ban tiltott vezérlő karakterek törlése (a PDF-út már régen így tesz)
const stripInvalidXmlChars = (s: string): string =>
    s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '');

// E6b (2026-11-14): <font> → <span> konverzió. A szinezett könyvekben a
// színjelölés régi HTML <font color="..."> elemekkel él; az EPUB3 XHTML5
// tartalommodelje a <font>-ot NEM engedi (EPUBCheck RSC-005 hiba — a
// felhasználó Sigilje ezért is figyelmeztetett). A szín megtartásához a
// modern <span style="color:..."> formát váltjuk. Zárócímkénél a </font>
// is következetesen cserélődik.
const fontToSpan = (html: string): string => {
    let out = html;
    // Nyitó címke: attribútumok megtartásával (color, face, size → style)
    out = out.replace(/<font\b([^>]*)>/gi, (_m, attrs: string) => {
        const styleParts: string[] = [];
        const color = /color\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs);
        if (color) styleParts.push(`color: ${color[2] || color[3]}`);
        const face = /face\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs);
        if (face) styleParts.push(`font-family: ${face[2] || face[3]}`);
        const size = /size\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs);
        if (size) styleParts.push(`font-size: ${size[2] || size[3]}`);
        const styleAttr = /style\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs);
        if (styleAttr) styleParts.push(styleAttr[2] || styleAttr[3]);
        return styleParts.length > 0 ? `<span style="${styleParts.join('; ')}">` : '<span>';
    });
    // Zárócímke
    out = out.replace(/<\/font\s*>/gi, '</span>');
    return out;
};

// --- HTML tartalom feldolgozása (fejezetek + képek kinyerése) ---

interface Chapter { title: string; body: string; }

// Data URL → { base64Data, mimeType }
// A JSZip-nek a tiszta base64 adat kell (a data:image/png;base64, prefix NÉLKÜL),
// és a mime type-ot is meg kell adni a helyes fájltípushoz.
const parseDataUrl = (dataUrl: string): { base64Data: string; mimeType: string; ext: string } => {
    const m = dataUrl.match(/^data:(image\/[\w.+-]+);base64,(.+)$/i);
    if (!m) return { base64Data: '', mimeType: 'image/png', ext: 'png' };
    const mimeType = m[1].toLowerCase();
    const ext = mimeType === 'image/jpeg' ? 'jpg' : mimeType.replace('image/', '');
    return { base64Data: m[2], mimeType, ext };
};

const parseContent = (html: string, fallbackFirstTitle?: string): { chapters: Chapter[]; images: { name: string; dataUrl: string; base64Data: string; mimeType: string }[] } => {
    // H1 (2026-11-08): XML 1.0-ban tiltott vezérlőkarakterek itt, egy helyen törlődnek
    // M9 (2026-11-13): a tördelőmotor nyomai (data-layout-shift-* + px margók —
    // tükörmargózás és oldaltoló üreshézagok) ITT szűrődnek ki, egy helyen az
    // EPUB és FB2 út számára. A felhasználó szándékos formázásai megmaradnak.
    // E6b (2026-11-14): a <font color> szinezés XHTML5-kompatibilis <span style>-dá
    // alakul (EPUBCheck RSC-005 javítása — a Sigil figyelmeztetésének másik forrása).
    const doc = new DOMParser().parseFromString(fontToSpan(stripInvalidXmlChars(stripLayoutArtifactsForEbook(html || ''))), 'text/html');
    const images: { name: string; dataUrl: string; base64Data: string; mimeType: string }[] = [];
    let counter = 0;
    doc.body.querySelectorAll('img').forEach(img => {
        const src = img.getAttribute('src') || '';
        if (src.startsWith('data:')) {
            counter++;
            const parsed = parseDataUrl(src);
            const name = `images/img${counter}.${parsed.ext}`;
            images.push({ name, dataUrl: src, base64Data: parsed.base64Data, mimeType: parsed.mimeType });
            // JAVÍTÁS (E1): a fejezet-fájlok közvetlenül az OEBPS gyökérben
            // vannak, így a helyes relatív út „images/..." — a korábbi
            // „../images/..." a ZIP GYÖKERÉRE mutatott, ahol nincs semmi.
            // Ez törött hivatkozás = EPUBCheck hiba = olvasói figyelmeztetés.
            img.setAttribute('src', name);
        } else if (!src.startsWith('http')) {
            img.remove();
        }
    });
    doc.body.querySelectorAll('script, style, iframe, video, audio, form').forEach(n => n.remove());
    doc.body.querySelectorAll('[class]').forEach(n => n.removeAttribute('class'));
    doc.body.querySelectorAll('[contenteditable], [spellcheck]').forEach(n => n.removeAttribute('contenteditable'));

    // M7 (2026-11-12): a szerkesztőben GENERÁLT tartalomjegyzék (.story-toc-container)
    // nem kerülhet az e-könyvbe: a benne süttött oldalszámok a PAPÍR lapszámai —
    // egy átújratorgó (reflowable) EPUB/FB2 olvasóban értelmetlenek. A valódi
    // navigációt a nav.xhtml / toc.ncx (és az opcionális látható tocpage) adja.
    doc.body.querySelectorAll('.story-toc-container, .story-toc').forEach(n => n.remove());

    const chapters: Chapter[] = [];
    let current: Chapter = { title: '', body: '' };
    Array.from(doc.body.children).forEach(node => {
        const tag = node.tagName;
        // M7 (2026-11-12): MINDEN címsor (h1–h6) fejezetet kezd — ugyanaz a címfogalom,
        // mint a szerkesztő TOC-generátorában (a felhasználó fejezetei gyakran h3-asak;
        // korábban csak h1/h2 számított fejezethatárnak, ettől az EPUB-ban ELTŰNTEK
        // a fejezetek — a teljes könyv EGY fejezetbe zúzódott). A sablon-konténerek
        // (naptár/újság rácsok) dekoráció-címsorai (T4) NEM fejezetek — azok a
        // tartalom részei maradnak.
        const isHeading = /^H[1-6]$/.test(tag);
        if (isHeading && !(node as HTMLElement).closest('.story-template-container')) {
            if (current.body.trim() || current.title.trim()) chapters.push(current);
            current = { title: node.textContent?.trim() || 'Fejezet', body: '' };
        } else {
            current.body += (node as HTMLElement).outerHTML || '';
        }
    });
    if (current.body.trim() || current.title.trim() || chapters.length === 0) chapters.push(current);
    chapters.forEach((ch, i) => { if (!ch.title) ch.title = (i === 0 && fallbackFirstTitle) ? fallbackFirstTitle : `${i + 1}. fejezet`; });
    return { chapters, images };
};

// --- EPUB ---

const EPUB_CSS = `body { font-family: serif; line-height: 1.5; margin: 5% 4%; } h1, h2, h3 { page-break-after: avoid; } h1 { font-size: 1.8em; } h2 { font-size: 1.4em; } h3 { font-size: 1.15em; } p { text-align: justify; margin: 0.7em 0; } img { max-width: 100%; height: auto; } .chapter-title { margin: 15% 0 5% 0; text-align: center; } .toc-list { list-style: none; padding: 0; margin: 1em 0; } .toc-list li { margin: 0.65em 0; border-bottom: 1px dotted #c8c8c8; padding-bottom: 0.35em; } .toc-list li:first-child { margin-top: 1em; } .toc-list a { text-decoration: none; color: inherit; }`;

// K1 (2026-11-08): INITIÁLÉ az e-könyv exportokban — a fejezetcím utáni első
// bekezdés nagy kezdőbetűje, ugyanazzal a mérettel, mint a szerkesztőben.
// Csak akkor fűződik a CSS-hez, ha a bookSettings.dropCaps be van kapcsolva.
const DROP_CAP_CSS = `h1.chapter-title + p { text-indent: 0; } h1.chapter-title + p::first-letter { float: left; font-size: 3.2em; line-height: 0.82; padding-right: 0.09em; padding-top: 0.05em; font-weight: 600; }`;

const chapterXhtml = (title: string, body: string, lang: string): string =>
    `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${xmlEscape(lang)}" xml:lang="${xmlEscape(lang)}">\n<head><title>${xmlEscape(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>\n<body><h1 class="chapter-title">${xmlEscape(title)}</h1>\n${xhtmlify(body)}\n</body>\n</html>`;

// M17 (2026-11-14): navigációs bejegyzés — a fejezetek mellett a BORÍTÓK
// is bekerülnek a tartalomjegyzékbe (nav.xhtml + toc.ncx + látható TOC-oldal).
// A felhasználó Sigil-jelzése: „a back cover nem jelenik meg, viszont a mentett
// fájlban benne van" — a hátsó borító eddig CSAK a spine-ben élt (annak is a
// legvégén), TOC-bejegyzés nélkül, így a Sigil TOC-navigációja nem talált rá.
interface NavEntry { href: string; label: string; }

// H5 (2026-11-08): LÁTHATÓ tartalomjegyzék-oldal az EPUB-ban (a nav.xhtml gépi
// navigáció mellett) — csak ha az exportáló kérte (e-könyvnél alapból KI).
// M17: a borító-oldalak itt is megjelennek (a spine sorrendjében).
const tocPageXhtml = (entries: NavEntry[], lang: string): string =>
    `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${xmlEscape(lang)}" xml:lang="${xmlEscape(lang)}">\n<head><title>Tartalomjegyzék</title><link rel="stylesheet" type="text/css" href="style.css"/></head>\n<body><h1 class="chapter-title">Tartalomjegyzék</h1>\n<ul class="toc-list">\n${entries.map(e => `<li><a href="${e.href}">${xmlEscape(e.label)}</a></li>`).join('\n')}\n</ul></body>\n</html>`;

const navXhtml = (entries: NavEntry[], lang: string): string =>
    `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${xmlEscape(lang)}" xml:lang="${xmlEscape(lang)}">\n<head><title>Tartalom</title><link rel="stylesheet" type="text/css" href="style.css"/></head>\n<body><nav epub:type="toc"><h1>Tartalomjegyzék</h1><ol>\n${entries.map(e => `<li><a href="${e.href}">${xmlEscape(e.label)}</a></li>`).join('\n')}\n</ol></nav></body>\n</html>`;

// NCX (EPUB 2-kompatibilis tartalomjegyzék) — E1: a közös, könyvenkénti UUID-t
// kapja (korábban az OPF és az NCX ms-ra eltérő azonosítót generált).
// M17: a bejegyzések (beleértve a borítókat) a spine sorrendjében készülnek,
// a playOrder szekvenciális marad.
const ncxXml = (title: string, author: string, entries: NavEntry[], uid: string): string =>
    `<?xml version="1.0" encoding="utf-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">\n<head><meta name="dtb:uid" content="urn:uuid:${uid}"/><meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>\n<docTitle><text>${xmlEscape(title)}</text></docTitle>\n<docAuthor><text>${xmlEscape(author)}</text></docAuthor>\n<navMap>\n${entries.map((e, i) => `<navPoint id="nav${i + 1}" playOrder="${i + 1}"><navLabel><text>${xmlEscape(e.label)}</text></navLabel><content src="${e.href}"/></navPoint>`).join('\n')}\n</navMap>\n</ncx>`;

const contentOpf = (p: {
    title: string; author: string; lang: string; chapterFiles: string[]; uid: string;
    coverItem?: string; coverSpine?: string; coverImageItem?: string; imageManifestItems: string;
    tocItem?: string; tocSpine?: string;
    backCoverItem?: string; backCoverSpine?: string; backCoverImageItem?: string;
    /** E6/M15: 'atEnd' hátlap — a fejezetek UTÁN kerül a spine-ba. */
    backCoverEndSpine?: string;
}): string => {
    const manifest = [
        '<item id="style" href="style.css" media-type="text/css"/>',
        '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
        '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
        ...p.chapterFiles.map((f, i) => `<item id="ch${i + 1}" href="${f}" media-type="application/xhtml+xml"/>`),
        p.tocItem || '',
        p.coverItem || '',
        p.coverImageItem || '',
        p.backCoverItem || '',
        p.backCoverImageItem || '',
        p.imageManifestItems
    ].filter(Boolean).join('\n    ');
    // E6/M15: a spine-ot itt ÚJRA kell építeni az 'atEnd' hátlaphoz —
    // a fejezetek UTÁN kerül (a contentOpf túlkorai pozícióval nem tudja).
    const chapterRefs = p.chapterFiles.map((_, i) => `<itemref idref="ch${i + 1}"/>`);
    const spine = [
        p.coverSpine || '',
        p.backCoverSpine || '',
        p.tocSpine || '',
        ...chapterRefs,
        p.backCoverEndSpine || ''
    ].filter(Boolean).join('\n    ');
    return `<?xml version="1.0" encoding="utf-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="${xmlEscape(p.lang)}">\n  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n    <dc:identifier id="uid">urn:uuid:${p.uid}</dc:identifier>\n    <dc:title>${xmlEscape(p.title)}</dc:title>\n    <dc:creator>${xmlEscape(p.author)}</dc:creator>\n    <dc:language>${xmlEscape(p.lang)}</dc:language>\n    <meta property="dcterms:modified">${epubTimestamp()}</meta>\n${p.coverImageItem ? '    <meta name="cover" content="cover-image"/>\n' : ''}  </metadata>\n  <manifest>\n    ${manifest}\n  </manifest>\n  <spine toc="ncx">\n    ${spine}\n  </spine>\n</package>`;
};

export const generateEPUB = async (project: Project, opts: EbookExportOptions = {}, onProgress?: (percent: number) => void): Promise<string> => {
    logger.info("EPUB e-könyv generálása...", "EbookExport");
    const config = project.bookSettings;
    const title = opts.title || config?.coverTitle || project.title || 'Cím nélkül';
    const author = opts.author || config?.coverAuthor || project.author || '';
    const lang = opts.lang || 'hu';
    const { chapters, images } = parseContent(cleanContentForExport(project.content || ''), title);

    const zip = new JSZip();
    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
    zip.folder('META-INF')!.file('container.xml',
        `<?xml version="1.0" encoding="utf-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);

    const oebps = zip.folder('OEBPS')!;
    // JAVÍTÁS: A JSZip { base64: true } opciója tiszta base64 adatot vár,
    // NEM pedig data URL-t (data:image/png;base64,...). A dataUrl mezőt csak a
    // hivatkozáshoz tartjuk meg; a base64Data tartalmazza a tiszta base64 adatot.
    images.forEach(im => {
        if (im.base64Data) {
            oebps.file(im.name, im.base64Data, { base64: true });
        }
    });

    const chapterFiles = chapters.map((_, i) => `chapter${i + 1}.xhtml`);
    chapters.forEach((ch, i) => oebps.file(chapterFiles[i], chapterXhtml(ch.title, ch.body, lang)));
    // K1: az initiálé csak bekapcsolt dropCaps esetén kerül a stíluslapba
    oebps.file('style.css', config?.dropCaps ? DROP_CAP_CSS + EPUB_CSS : EPUB_CSS);
    // Egy közös UUID az egész csomagnak — az OPF dc:identifier és az NCX
    // dtb:uid azonos értéket kap (E1: korábban két, ms-ra eltérő ID volt).
    const uid = makeUuid();
    // MEGJEGYZÉS (M17): a nav.xhtml és a toc.ncx MOSTANTÓB a borítók
    // ismeretében készül (lentebb, a cover-blokk után) — a „Borító" és a
    // „Hátsó borító" is bekerül a tartalomjegyzékbe, különben a Sigil
    // TOC-navigációja nem talál rájuk.

    // H5 (2026-11-08): látható tartalomjegyzék-oldal a borító után, a fejezetek elé
    // (csak ha kérték ÉS van több fejezet — egyetlen fejezetnél felesleges).
    // (A korábbi, párhuzamos E5-vonal azonos funkciója ebbe olvadt bele.)
    // M17: az oldal tartalma ugyanaz a spine-sorrendű lista (Borító/Hátsó
    // borító/fejezetek), mint a nav.xhtml — a generálás lentebb, a nav-blokkban.
    let tocItem = '';
    let tocSpine = '';
    if (opts.includeToc && chapters.length > 1) {
        tocItem = '<item id="tocpage" href="tocpage.xhtml" media-type="application/xhtml+xml"/>';
        tocSpine = '<itemref idref="tocpage"/>';
    }

    // ── E6/M15 (2026-11-14): BORÍTÓK ÉGETETT SZÖVEGGEL ──────────────
    // A felhasználó hibajelzése: „Az epub mentésnél hiányzik a szöveg a
    // borítókról illetve a hátsó borítót nem is integrálja hiába pipálom
    // be. Szerintem a szöveget rá kellene égetni a borítóra mentéskor."
    // A nyomdai PDF-út már égeti (mediaExport → generateCoverCanvas);
    // mostantól az e-könyv út is ugyanazt a rajzolót használja
    // (ebookCoverRender): a cím/szerző a ELŐLAPRA, a blurb a HÁTLAPRA
    // kerül — a szerkesztőben beállított pozíciókkal, betűtípusokkal.
    const coverSize = getCoverSizeMm(config);
    const coverTitleText = title || project.title || '';
    const coverAuthorText = author || project.author || '';
    const coverBlurbText = (config?.coverBlurb || '').trim();

    // M18 (2026-11-14): ISBN-vonalkód-adatok a configból — a
    // BookBinderCover mostantól a bookSettings-be menti (isbn,
    // showBarcodeOn, pozíciók, méretezés), itt pedig ráégetjük a
    // borítókra a beállítás szerint. „Amennyiben van generálva" —
    // ISBN nélkül vagy 'none' módban semmi nem rajzolódik.
    const isbnVal = (config?.isbn || '').replace(/[^0-9]/g, '');
    const barcodeOn = isbnVal.length === 13 ? (config?.showBarcodeOn || 'none') : 'none';

    // Előlap (égetett cím + szerző)
    let coverItem = '';
    let coverSpine = '';
    let coverImageItem = '';
    if (opts.includeCover !== false) {
        // A rajzoló akkor ad nullát, ha NINCS kép ÉS NINCS szöveg sem —
        // ilyenkor (szöveg nélküli kép nélkül) nincs borító-oldal.
        const frontB64 = await renderEbookCoverJpegBase64({
            imageUrl: config?.coverImageFront,
            titleText: coverTitleText,
            authorText: coverAuthorText,
            isBackCover: false,
            widthMm: coverSize.w,
            heightMm: coverSize.h,
            config,
            isbn: isbnVal,
            barcodeOn,
            barcodePosition: config?.barcodePositionFront,
            barcodeScale: config?.barcodeScale
        });
        if (frontB64) {
            oebps.file('images/cover.jpg', frontB64, { base64: true });
            coverImageItem = `<item id="cover-image" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>`;
            oebps.file('cover.xhtml',
                `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" lang="${xmlEscape(lang)}" xml:lang="${xmlEscape(lang)}"><head><title>Borító</title></head><body style="margin:0; padding:0; text-align:center;"><img src="images/cover.jpg" alt="${xmlEscape(coverTitleText || 'Borító')}" style="max-width:100%; height:auto;"/></body></html>`);
            coverItem = '<item id="cover-page" href="cover.xhtml" media-type="application/xhtml+xml"/>';
            coverSpine = '<itemref idref="cover-page"/>';
        }
    }

    // Hátlap (égetett blurb) — E6/M15: végre AZ e-könyvben is, a
    // PrintExportDialog-ban pipált opció szerint, a PDF-úttal azonos
    // két pozícióval: 'afterFront' (fedél után) vagy 'atEnd' (végére).
    let backCoverItem = '';
    let backCoverSpine = '';
    let backCoverImageItem = '';
    let backCoverEndSpine = '';
    if (opts.includeCoverBack) {
        const backB64 = await renderEbookCoverJpegBase64({
            imageUrl: config?.coverImageBack,
            blurbText: coverBlurbText,
            isBackCover: true,
            widthMm: coverSize.w,
            heightMm: coverSize.h,
            config,
            isbn: isbnVal,
            barcodeOn,
            barcodePosition: config?.barcodePositionBack,
            barcodeScale: config?.barcodeScale
        });
        if (backB64) {
            oebps.file('images/backcover.jpg', backB64, { base64: true });
            backCoverImageItem = `<item id="backcover-image" href="images/backcover.jpg" media-type="image/jpeg"/>`;
            oebps.file('backcover.xhtml',
                `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" lang="${xmlEscape(lang)}" xml:lang="${xmlEscape(lang)}"><head><title>Hátsó borító</title></head><body style="margin:0; padding:0; text-align:center;"><img src="images/backcover.jpg" alt="Hátsó borító" style="max-width:100%; height:auto;"/></body></html>`);
            backCoverItem = '<item id="backcover-page" href="backcover.xhtml" media-type="application/xhtml+xml"/>';
            // A spine-ba csak a KIVÁLASZTOTT pozíció szerint kerül be:
            // az atEnd-t a fejezetek UTÁN fűzzük (lásd lentebb).
            if (opts.backCoverPosition !== 'atEnd') {
                backCoverSpine = '<itemref idref="backcover-page"/>';
            } else {
                backCoverEndSpine = '<itemref idref="backcover-page"/>';
            }
        }
    }

    const imageManifestItems = images.filter(im => im.base64Data).map((im, i) => {
        return `<item id="img${i + 1}" href="${im.name}" media-type="${im.mimeType}"/>`;
    }).join('\n    ');

    // ── M17 (2026-11-14): NAVIGÁCIÓ a borítókkal ──────────────────────
    // A bejegyzések a SPINE sorrendjében készülnek: Borító → [Hátsó borító,
    // afterFront esetén] → Tartalomjegyzék → fejezetek → [Hátsó borító,
    // atEnd esetén]. Így a Sigil (és minden olvasó) TOC-ja megtalálja a
    // hátsó borítót is — eddig csak a spine végén élt, TOC nélkül.
    const chapterEntries: NavEntry[] = chapters.map((c, i) => ({ href: `chapter${i + 1}.xhtml`, label: c.title }));
    const navEntries: NavEntry[] = [
        ...(coverSpine ? [{ href: 'cover.xhtml', label: 'Borító' }] : []),
        ...(backCoverSpine ? [{ href: 'backcover.xhtml', label: 'Hátsó borító' }] : []),
        ...(tocSpine ? [{ href: 'tocpage.xhtml', label: 'Tartalomjegyzék' }] : []),
        ...chapterEntries,
        ...(backCoverEndSpine ? [{ href: 'backcover.xhtml', label: 'Hátsó borító' }] : [])
    ];
    oebps.file('nav.xhtml', navXhtml(navEntries, lang));
    oebps.file('toc.ncx', ncxXml(title, author, navEntries, uid));
    // M17: a látható TOC-oldal a spine-sorrendű bejegyzésekkel készül
    // (ideértve a borítókat is).
    if (tocSpine) {
        oebps.file('tocpage.xhtml', tocPageXhtml(navEntries.filter(e => e.href !== 'tocpage.xhtml'), lang));
    }

    oebps.file('content.opf', contentOpf({ title, author, lang, chapterFiles, uid, coverItem, coverSpine, coverImageItem, imageManifestItems, tocItem, tocSpine, backCoverItem, backCoverSpine, backCoverEndSpine, backCoverImageItem }));

    const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip', compression: 'DEFLATE' },
        (meta) => onProgress?.(Math.round(meta.percent)));
    const filename = `${sanitizeFilename(title)}.epub`;
    requireSavedExport(await saveFile(blob, filename, 'EPUB e-könyv'), filename);
    return filename;
};

// --- FB2 (FictionBook 2.0) — H2 (2026-11-08): teljes újraírás ---
// A felhasználó jelentése: „az fb2 nem nyílik meg”. A régi generátor két
// komoly hibája:
//   (1) A fb2Paragraphs a body VALÓDI gyerekeit (DIV-eket!) tekintette
//       bekezdésnek — egy div-alapú tartalom (pl. naptár vagy formázott
//       könyv) EGYETLEN óriás <p>-be zúzódott össze a teljes szövegével
//       (a regénynél: 81 ezer karakter EGY bekezdésben). A sok olvasó
//       ezt nem jeleníti meg („nem nyílik meg”).
//   (2) UTF-8 BOM az XML deklaráció előtt — a spec megengedi, de több
//       (főleg orosz) FB2-olvasó megbicsaklik rajta.
// Az új séma: rekurzív blokk-túra (DIV-be lemegy), P → <p>, LI → „• ”,
// H1–H6 → kiemelt bekezdés, BLOCKQUOTE → <cite>, és az inline
// formázások is megmaradnak (b/strong → <strong>, i/em → <emphasis>).

/** Kép data-URL → JPEG base64 (a fedélponthoz — az FB2 olvasók többsége
 *  megbízhatóan csak JPEG-et jelenít meg, a PNG-t gyakran eldobja). */
const dataUrlToJpegBase64 = async (dataUrl: string): Promise<string | null> => {
    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const im = new Image();
            im.onload = () => resolve(im);
            im.onerror = () => reject(new Error('image load'));
            im.src = dataUrl;
        });
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.fillStyle = '#ffffff';                       // átlátszó PNG → fehér alap
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        const jpeg = canvas.toDataURL('image/jpeg', 0.9);
        const comma = jpeg.indexOf(',');
        return comma >= 0 ? jpeg.substring(comma + 1) : null;
    } catch { return null; }
};

/** Inline FB2-jelölés egy csomópont gyermekeiből (szöveg + kiemelések). */
const fb2Inline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return xmlEscape(node.textContent || '');
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const inner = Array.from(el.childNodes).map(fb2Inline).join('');
    switch (el.tagName) {
        case 'B': case 'STRONG': return `<strong>${inner}</strong>`;
        case 'I': case 'EM': case 'CITE': return `<emphasis>${inner}</emphasis>`;
        case 'SUP': return `<sup>${inner}</sup>`;
        case 'SUB': return `<sub>${inner}</sub>`;
        case 'CODE': return `<code>${inner}</code>`;
        case 'S': case 'STRIKE': case 'DEL': return `<strikethrough>${inner}</strikethrough>`;
        case 'BR': return ' ';
        default: return inner; // span, font, u, small, mark…: csak a tartalom
    }
};

/** Blokk-szintű túra: a HTML gyökérelemeket FB2 blokkokká alakítja. */
const fb2Blocks = (root: Element): string[] => {
    const out: string[] = [];
    const walkBlock = (el: HTMLElement) => {
        const tag = el.tagName;
        switch (tag) {
            case 'P': {
                const t = fb2Inline(el).replace(/\s+/g, ' ').trim();
                if (t) out.push(`<p>${t}</p>`);
                break;
            }
            case 'LI': {
                const t = fb2Inline(el).replace(/\s+/g, ' ').trim();
                if (t) out.push(`<p>&#8226; ${t}</p>`);
                break;
            }
            case 'BLOCKQUOTE': {
                // Idézet: a belső blokkok <cite> közé kerülnek
                const inner = fb2Blocks(el);
                if (inner.length) out.push(`<cite>\n        ${inner.join('\n        ')}\n      </cite>`);
                break;
            }
            case 'H1': case 'H2': case 'H3': case 'H4': case 'H5': case 'H6': {
                const t = (el.textContent || '').replace(/\u00AD/g, '').replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();
                if (t) out.push(`<p><strong>${xmlEscape(t)}</strong></p>`);
                break;
            }
            case 'IMG': {
                const alt = el.getAttribute('alt');
                if (alt) out.push(`<p>[k&#233;p: ${xmlEscape(alt)}]</p>`);
                break;
            }
            case 'HR': {
                out.push('<empty-line/>');
                break;
            }
            default: {
                // DIV, SECTION, FIGURE, HEADER…: BELE rekurzívAN (a régi kód itt
                // állt meg és zúzta össze mindent egyetlen <p>-be).
                // A közvetlen szöveg-gyerekek (vegyes tartalom) önálló bekezdés.
                const direct = Array.from(el.childNodes)
                    .filter(n => n.nodeType === Node.TEXT_NODE)
                    .map(n => n.textContent || '').join('').replace(/\s+/g, ' ').trim();
                if (direct) out.push(`<p>${xmlEscape(direct)}</p>`);
                Array.from(el.children).forEach(ch => walkBlock(ch as HTMLElement));
            }
        }
    };
    Array.from(root.children).forEach(n => walkBlock(n as HTMLElement));
    return out;
};

export const generateFB2 = async (project: Project, opts: EbookExportOptions = {}): Promise<string> => {
    logger.info("FB2 (FictionBook) generálása...", "EbookExport");
    const config = project.bookSettings;
    const title = opts.title || config?.coverTitle || project.title || 'Cím nélkül';
    const author = opts.author || config?.coverAuthor || project.author || '';
    const lang = opts.lang || 'hu';
    const { chapters } = parseContent(cleanContentForExport(project.content || ''), title);

    // ── Fejezetek → <section> listák (minden section legyen nem-üres!) ──
    const sections = chapters.map(ch => {
        const doc = new DOMParser().parseFromString(ch.body || '', 'text/html');
        const blocks = fb2Blocks(doc.body);
        if (blocks.length === 0) blocks.push('<p>&#160;</p>'); // üres section = érvénytelen FB2
        return `<section>\n      <title><p>${xmlEscape(ch.title)}</p></title>\n      ${blocks.join('\n      ')}\n    </section>`;
    }).join('\n    ');

    // ── Tartalomjegyzék-section (H5, opcionális — e-könyvnél alapból KI) ──
    const tocSection = (opts.includeToc && chapters.length > 1)
        ? `<section>\n      <title><p>Tartalomjegyz&#233;k</p></title>\n      ${chapters.map(c => `<p>${xmlEscape(c.title)}</p>`).join('\n      ')}\n    </section>\n    `
        : '';

    // ── Szerző név bontás (FB2: first-name / last-name; üresnél nickname) ──
    const nameParts = author.trim().split(/\s+/).filter(Boolean);
    const hasName = nameParts.length > 0;
    const firstName = xmlEscape(nameParts.slice(0, Math.max(1, nameParts.length - 1)).join(' '));
    const lastName = xmlEscape(nameParts.length > 1 ? nameParts[nameParts.length - 1] : '');

    // ── Fedélkép: E6/M15 — ÉGETETT SZÖVEGGEL (cím + szerző), a nyomdai ──
    // borítóval azonos rajzolóval (ebookCoverRender). A korábbi verzió a
    // nyers coverImageFront-et tette be, rajta cím/szerző szöveg nélkül.
    // M18: előlapra vonatkozó ISBN-vonalkód is ráégethető.
    let coverBinary = '';
    let coverpageTag = '';
    if (opts.includeCover !== false) {
        const coverSize = getCoverSizeMm(config);
        const fbIsbn = (config?.isbn || '').replace(/[^0-9]/g, '');
        const fbBarcodeOn = fbIsbn.length === 13 ? (config?.showBarcodeOn || 'none') : 'none';
        const b64 = await renderEbookCoverJpegBase64({
            imageUrl: config?.coverImageFront,
            titleText: title || project.title || '',
            authorText: author || project.author || '',
            isBackCover: false,
            widthMm: coverSize.w,
            heightMm: coverSize.h,
            config,
            isbn: fbIsbn,
            barcodeOn: fbBarcodeOn,
            barcodePosition: config?.barcodePositionFront,
            barcodeScale: config?.barcodeScale
        });
        if (b64) {
            coverpageTag = '<coverpage><image l:href="#cover.jpg"/></coverpage>';
            coverBinary = `<binary id="cover.jpg" content-type="image/jpeg">\n${b64}\n</binary>\n`;
        }
    }

    // ── Annotáció a hátsó borító szövegéből (ha van) ──
    const blurb = (config?.coverBlurb || '').trim();
    const annotationTag = blurb
        ? `<annotation><p>${xmlEscape(blurb.replace(/\s+/g, ' '))}</p></annotation>`
        : '';

    const xml = `<?xml version="1.0" encoding="utf-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
  <description>
    <title-info>
      <genre>prose</genre>
      <author>${hasName ? `<first-name>${firstName}</first-name><last-name>${lastName}</last-name>` : '<nickname>Story Alive</nickname>'}</author>
      <book-title>${xmlEscape(title)}</book-title>
      ${annotationTag}
      ${coverpageTag}
      <lang>${xmlEscape(lang)}</lang>
    </title-info>
    <document-info>
      <author><nickname>StoryAliveAI</nickname></author>
      <program-used>StoryAliveAI</program-used>
      <id>${makeUuid()}</id>
      <version>1.0</version>
      <date>${new Date().toISOString().substring(0, 10)}</date>
    </document-info>
  </description>
  <body>
    <title><p>${xmlEscape(title)}</p><p>${xmlEscape(author)}</p></title>
    ${tocSection}${sections}
  </body>
${coverBinary}</FictionBook>`;

    // H2: NINCS UTF-8 BOM — az XML deklaráció már tartalmazza a kódolást,
    // a BOM-ra több FB2-olvasó érzékeny.
    const blob = new Blob([xml], { type: 'application/x-fictionbook+xml;charset=utf-8' });
    const filename = `${sanitizeFilename(title)}.fb2`;
    requireSavedExport(await saveFile(blob, filename, 'FB2 e-könyv'), filename);
    return filename;
};

// --- Önálló HTML ---

export const generateEbookHTML = async (project: Project, opts: EbookExportOptions = {}): Promise<string> => {
    logger.info("HTML e-könyv generálása...", "EbookExport");
    const config = project.bookSettings;
    const title = opts.title || config?.coverTitle || project.title || 'Cím nélkül';
    const author = opts.author || config?.coverAuthor || project.author || '';
    const lang = opts.lang || 'hu';
    // M9: tördelőmotor-nyomok (tükörmargó + oldaltoló rések) kiszűrése a HTML exportból is
    let content = stripLayoutArtifactsForEbook(cleanContentForExport(project.content || ''));

    // Tartalomjegyzék-opció (H5+E5, 2026-11-08): a h1/h2 címsorok horgonyt (id)
    // kapnak, a tartalom elé pedig egy KATTINTHATÓ TOC-kerül kerül — a tartalom
    // szerkezete NEM változik, csak id attribútumok egészülnek ki.
    let tocHtml = '';
    if (opts.includeToc) {
        // 4. kör (3. rész): DOMParser a nyers innerHTML helyett — nem futtat
        // scriptet és nem tölt be erőforrást, csak a fejléceket olvassuk ki.
        const tmp = new DOMParser().parseFromString(content, 'text/html').body;
        // T4 (2026-11-08): a sablon-konténerek (naptár/újság rácsok) címsorai
        // dekorációk (pl. a naptár évszáma), nem fejezetek — kizárva.
        const heads = Array.from(tmp.querySelectorAll('h1, h2')).filter(h => !h.closest('.story-template-container'));
        const tocItems: { id: string; label: string }[] = [];
        heads.forEach((h, i) => {
            const label = (h.textContent || '').replace(/\u00AD/g, '').replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();
            if (!label) return;
            if (!h.id) h.id = `sa-fej-${i + 1}`;
            tocItems.push({ id: h.id, label });
        });
        if (tocItems.length > 1) {
            tocHtml = `<div class="book-toc"><h2>Tartalomjegyzék</h2><ul>${tocItems.map(it => `<li><a href="#${it.id}">${xmlEscape(it.label)}</a></li>`).join('')}</ul></div>`;
            content = tmp.innerHTML; // a horgonyokkal bővített tartalom
        }
    }

    // E6/M15: égetett szövegű borító (cím + szerző a képen) — a nyomdai
    // exporttal azonos rajzolóval; a korábbi nyers coverImageFront helyett.
    let coverHtml = '';
    if (opts.includeCover !== false) {
        const coverSize = getCoverSizeMm(config);
        // M18: előlapra vonatkozó ISBN-vonalkód (ha be van állítva).
        const hIsbn = (config?.isbn || '').replace(/[^0-9]/g, '');
        const hBarcodeOn = hIsbn.length === 13 ? (config?.showBarcodeOn || 'none') : 'none';
        const coverDataUrl = await renderEbookCoverDataUrl({
            imageUrl: config?.coverImageFront,
            titleText: title || project.title || '',
            authorText: author || project.author || '',
            isBackCover: false,
            widthMm: coverSize.w,
            heightMm: coverSize.h,
            config,
            isbn: hIsbn,
            barcodeOn: hBarcodeOn,
            barcodePosition: config?.barcodePositionFront,
            barcodeScale: config?.barcodeScale
        });
        coverHtml = coverDataUrl
            ? `<div style="text-align:center; padding: 30px 0;"><img src="${coverDataUrl}" alt="Borító" style="max-width: 320px; box-shadow: 0 4px 20px rgba(0,0,0,0.3); border-radius: 4px;"/></div>`
            : '';
    }

    const html = `<!DOCTYPE html>
<html lang="${xmlEscape(lang)}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<meta name="author" content="${xmlEscape(author)}"/>
<meta name="generator" content="StoryAliveAI"/>
<title>${xmlEscape(title)}</title>
<style>
  body { font-family: Georgia, 'Times New Roman', serif; max-width: 720px; margin: 0 auto; padding: 24px; line-height: 1.6; color: #1e293b; background: #fdfdfb; }
  h1, h2, h3 { line-height: 1.2; margin: 1.4em 0 0.5em 0; }
  h1 { font-size: 1.9em; } h2 { font-size: 1.45em; } h3 { font-size: 1.15em; }
  p { margin: 0.8em 0; text-align: justify; }
  img { max-width: 100%; height: auto; }
  .book-title { text-align: center; margin-top: 12vh; }
  .book-author { text-align: center; color: #64748b; margin-bottom: 8vh; }
  .book-toc { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px 24px; margin: 24px 0; }
  .book-toc ul { padding-left: 1.2em; }
  .book-toc a { color: inherit; }
  hr.book-divider { border: none; border-top: 1px solid #e2e8f0; margin: 40px 0; }
  ${config?.dropCaps ? `h1 + p { text-indent: 0; } h1 + p::first-letter { float: left; font-size: 3.2em; line-height: 0.82; padding-right: 0.09em; padding-top: 0.05em; font-weight: 600; }` : ''}
</style>
</head>
<body>
  <div class="book-title"><h1>${xmlEscape(title)}</h1></div>
  <div class="book-author"><em>${xmlEscape(author)}</em></div>
  <hr class="book-divider"/>
  ${coverHtml}
  ${tocHtml}
  ${content}
</body>
</html>`;

    const blob = new Blob(['\ufeff', html], { type: 'text/html;charset=utf-8' });
    const filename = `${sanitizeFilename(title)}.html`;
    requireSavedExport(await saveFile(blob, filename, 'HTML e-könyv'), filename);
    return filename;
};

// --- Egyszerű szöveg (TXT) ---

const htmlToPlainText = (html: string): string => {
    const doc = new DOMParser().parseFromString(html || '', 'text/html');
    let out = '';
    const blockTags = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'LI', 'BLOCKQUOTE', 'TR']);
    const walk = (node: Node) => {
        if (node.nodeType === Node.TEXT_NODE) { out += node.textContent; return; }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        const el = node as Element;
        if (el.tagName === 'BR') { out += '\n'; return; }
        if (el.tagName === 'IMG') { out += '[kép]'; return; }
        const isBlock = blockTags.has(el.tagName);
        if (isBlock) out += '\n\n';
        el.childNodes.forEach(walk);
        if (isBlock) out += '\n\n';
    };
    doc.body.childNodes.forEach(walk);
    return out.replace(/\n{3,}/g, '\n\n').trim();
};

export const generateEbookTXT = async (project: Project, opts: EbookExportOptions = {}): Promise<string> => {
    logger.info("TXT e-könyv generálása...", "EbookExport");
    const config = project.bookSettings;
    const title = opts.title || config?.coverTitle || project.title || 'Cím nélkül';
    const author = opts.author || config?.coverAuthor || project.author || '';
    const text = htmlToPlainText(cleanContentForExport(project.content || ''));

    // H5 (2026-11-08): tartalomjegyzék fejlécekből (opcionális — alapból KI)
    let tocBlock = '';
    if (opts.includeToc) {
        const tmp = new DOMParser().parseFromString(cleanContentForExport(project.content || ''), 'text/html').body;
        const items: string[] = [];
        tmp.querySelectorAll('h1, h2').forEach(h => {
            const label = (h.textContent || '').replace(/\u00AD/g, '').replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();
            if (label) items.push(label);
        });
        if (items.length > 1) {
            tocBlock = `TARTALOMJEGYZÉK\n${'-'.repeat(18)}\n${items.join('\n')}\n\n`;
        }
    }

    const body = text ? `\n${text}\n` : '\n(üres tartalom)\n';

    const out = `${title}\n${author ? `${author}\n` : ''}\n${'='.repeat(Math.max(10, title.length))}\n${tocBlock}${body}`;

    const blob = new Blob(['\ufeff', out], { type: 'text/plain;charset=utf-8' });
    const filename = `${sanitizeFilename(title)}.txt`;
    requireSavedExport(await saveFile(blob, filename, 'TXT e-könyv'), filename);
    return filename;
};

// --- Markdown (egyszerű) ---

export const generateEbookMarkdown = async (project: Project, opts: EbookExportOptions = {}): Promise<string> => {
    logger.info("Markdown export generálása...", "EbookExport");
    const config = project.bookSettings;
    const title = opts.title || config?.coverTitle || project.title || 'Cím nélkül';
    const author = opts.author || config?.coverAuthor || project.author || '';
    const content = stripHtml(cleanContentForExport(project.content || '')).trim();
    const body = content ? content : '(üres tartalom)';

    const out = `# ${title}\n\n${author ? `*${author}*\n\n` : ''}---\n\n${body}\n`;

    const blob = new Blob(['\ufeff', out], { type: 'text/markdown;charset=utf-8' });
    const filename = `${sanitizeFilename(title)}.md`;
    requireSavedExport(await saveFile(blob, filename, 'Markdown fájl'), filename);
    return filename;
};

export const LANGUAGES = Object.entries(LANG_MAP).map(([code, name]) => ({ code, name }));
