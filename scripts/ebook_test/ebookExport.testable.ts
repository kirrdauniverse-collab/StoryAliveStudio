import JSZip from 'jszip';
type Project = any;

// ── TESZT STUBOK (a run.ts injektálta; a generáló logika változatlan) ──────
import * as fs2 from 'node:fs';
import * as path2 from 'node:path';
const TEST_OUT_DIR = "/tmp/ebook_test";
const saveFile = async (blob: any, suggestedName: string, _saveLabel?: string): Promise<any> => {
    const buf = Buffer.from(await blob.arrayBuffer());
    fs2.writeFileSync(path2.join(TEST_OUT_DIR, suggestedName), buf);
    console.log('[TESZT] Fájl kiírva:', suggestedName, buf.length, 'bájt');
    return suggestedName;
};
const stripHtml = (html: string): string => html.replace(/<[^>]*>/g, ' ');
const logger = { info: (...a: any[]) => console.log('[logger.info]', ...a), warn: (...a: any[]) => console.log('[logger.warn]', ...a), error: (...a: any[]) => console.log('[logger.error]', ...a), debug: () => {}, system: () => {} };

import { cleanContentForExport } from '../../components/editor/ContentSanitizer';

export interface EbookExportOptions {
    title?: string;
    author?: string;
    lang?: string;
    includeCover?: boolean;
    /** Látható tartalomjegyzék-oldal beszúrása az e-könyv elejére (E5). */
    includeToc?: boolean;
    /** Apple Books kimenet jelzése — csak a mentési párbeszéd feliratát változtatja. */
    appleBooks?: boolean;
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

const parseContent = (html: string): { chapters: Chapter[]; images: { name: string; dataUrl: string; base64Data: string; mimeType: string }[] } => {
    const doc = new DOMParser().parseFromString(html || '', 'text/html');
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

    const chapters: Chapter[] = [];
    let current: Chapter = { title: '', body: '' };
    Array.from(doc.body.children).forEach(node => {
        const tag = node.tagName;
        if (tag === 'H1' || tag === 'H2') {
            if (current.body.trim()) chapters.push(current);
            current = { title: node.textContent?.trim() || 'Fejezet', body: '' };
        } else {
            current.body += (node as HTMLElement).outerHTML || '';
        }
    });
    if (current.body.trim() || chapters.length === 0) chapters.push(current);
    chapters.forEach((ch, i) => { if (!ch.title) ch.title = `${i + 1}. fejezet`; });
    return { chapters, images };
};

// --- EPUB ---

const EPUB_CSS = `body { font-family: serif; line-height: 1.5; margin: 5% 4%; } h1, h2, h3 { page-break-after: avoid; } h1 { font-size: 1.8em; } h2 { font-size: 1.4em; } h3 { font-size: 1.15em; } p { text-align: justify; margin: 0.7em 0; } img { max-width: 100%; height: auto; } .chapter-title { margin: 15% 0 5% 0; text-align: center; } ul.toc-list { list-style: none; padding: 0; margin: 1.5em 0; } ul.toc-list li { margin: 0.6em 0; padding: 0.2em 0; border-bottom: 1px dotted #bbb; } ul.toc-list li:first-child { margin-top: 1em; }`;

const chapterXhtml = (title: string, body: string, lang: string): string =>
    `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${xmlEscape(lang)}" xml:lang="${xmlEscape(lang)}">\n<head><title>${xmlEscape(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>\n<body><h1 class="chapter-title">${xmlEscape(title)}</h1>\n${body}\n</body>\n</html>`;

const navXhtml = (chapters: Chapter[], lang: string): string =>
    `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${xmlEscape(lang)}" xml:lang="${xmlEscape(lang)}">\n<head><title>Tartalom</title><link rel="stylesheet" type="text/css" href="style.css"/></head>\n<body><nav epub:type="toc"><h1>Tartalomjegyzék</h1><ol>\n${chapters.map((c, i) => `<li><a href="chapter${i + 1}.xhtml">${xmlEscape(c.title)}</a></li>`).join('\n')}\n</ol></nav></body>\n</html>`;

const ncxXml = (title: string, author: string, chapters: Chapter[], uid: string): string =>
    `<?xml version="1.0" encoding="utf-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">\n<head><meta name="dtb:uid" content="urn:uuid:${uid}"/><meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>\n<docTitle><text>${xmlEscape(title)}</text></docTitle>\n<docAuthor><text>${xmlEscape(author)}</text></docAuthor>\n<navMap>\n${chapters.map((c, i) => `<navPoint id="nav${i + 1}" playOrder="${i + 1}"><navLabel><text>${xmlEscape(c.title)}</text></navLabel><content src="chapter${i + 1}.xhtml"/></navPoint>`).join('\n')}\n</navMap>\n</ncx>`;

// Látható (emberi olvasásra szánt) tartalomjegyzék-oldal (E5) — a nav.xhtml
// gépi TOC-JA mellett ez egy valódi „Tartalomjegyzék" lap a könyv elején.
const tocPageXhtml = (chapters: Chapter[], lang: string): string =>
    `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${xmlEscape(lang)}" xml:lang="${xmlEscape(lang)}">\n<head><title>Tartalomjegyzék</title><link rel="stylesheet" type="text/css" href="style.css"/></head>\n<body><h1 class="chapter-title">Tartalomjegyzék</h1>\n<ul class="toc-list">\n${chapters.map((c, i) => `<li><a href="chapter${i + 1}.xhtml">${xmlEscape(c.title)}</a></li>`).join('\n')}\n</ul></body>\n</html>`;

const contentOpf = (p: {
    title: string; author: string; lang: string; chapterFiles: string[]; uid: string;
    coverItem?: string; coverSpine?: string; coverImageItem?: string; imageManifestItems: string;
    tocPageItem?: string; tocPageSpine?: string;
}): string => {
    const manifest = [
        '<item id="style" href="style.css" media-type="text/css"/>',
        '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
        '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
        ...p.chapterFiles.map((f, i) => `<item id="ch${i + 1}" href="${f}" media-type="application/xhtml+xml"/>`),
        p.tocPageItem || '',
        p.coverItem || '',
        p.coverImageItem || '',
        p.imageManifestItems
    ].filter(Boolean).join('\n    ');
    const spine = [
        p.coverSpine || '',
        p.tocPageSpine || '',
        ...p.chapterFiles.map((_, i) => `<itemref idref="ch${i + 1}"/>`)
    ].filter(Boolean).join('\n    ');
    return `<?xml version="1.0" encoding="utf-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="${xmlEscape(p.lang)}">\n  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n    <dc:identifier id="uid">urn:uuid:${p.uid}</dc:identifier>\n    <dc:title>${xmlEscape(p.title)}</dc:title>\n    <dc:creator>${xmlEscape(p.author)}</dc:creator>\n    <dc:language>${xmlEscape(p.lang)}</dc:language>\n    <meta property="dcterms:modified">${epubTimestamp()}</meta>\n${p.coverImageItem ? '    <meta name="cover" content="cover-image"/>\n' : ''}  </metadata>\n  <manifest>\n    ${manifest}\n  </manifest>\n  <spine toc="ncx">\n    ${spine}\n  </spine>\n</package>`;
};

export const generateEPUB = async (project: Project, opts: EbookExportOptions = {}, onProgress?: (percent: number) => void): Promise<string> => {
    logger.info("EPUB e-könyv generálása...", "EbookExport");
    const config = project.bookSettings;
    const title = opts.title || config?.coverTitle || project.title || 'Cím nélkül';
    const author = opts.author || config?.coverAuthor || project.author || '';
    const lang = opts.lang || 'hu';
    const { chapters, images } = parseContent(cleanContentForExport(project.content || ''));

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
    oebps.file('style.css', EPUB_CSS);
    oebps.file('nav.xhtml', navXhtml(chapters, lang));
    // Egy közös UUID az egész csomagnak — az OPF dc:identifier és az NCX
    // dtb:uid azonos értéket kap (E1: korábban két, ms-ra eltérő ID volt).
    const uid = makeUuid();
    oebps.file('toc.ncx', ncxXml(title, author, chapters, uid));

    // Látható tartalomjegyzék-oldal (E5) — a borító UTÁN, az első fejezet ELŐTT.
    let tocPageItem = '';
    let tocPageSpine = '';
    if (opts.includeToc && chapters.length > 0) {
        oebps.file('tocpage.xhtml', tocPageXhtml(chapters, lang));
        tocPageItem = '<item id="tocpage" href="tocpage.xhtml" media-type="application/xhtml+xml"/>';
        tocPageSpine = '<itemref idref="tocpage"/>';
    }

    // Borító kép (előlap) — adat URL -> bináris fájl a zip-ben
    let coverItem = '';
    let coverSpine = '';
    let coverImageItem = '';
    const coverDataUrl = config?.coverImageFront;
    if (opts.includeCover !== false && coverDataUrl && coverDataUrl.startsWith('data:')) {
        const parsed = parseDataUrl(coverDataUrl);
        if (parsed.base64Data) {
            oebps.file(`images/cover.${parsed.ext}`, parsed.base64Data, { base64: true });
            coverImageItem = `<item id="cover-image" href="images/cover.${parsed.ext}" media-type="${parsed.mimeType}" properties="cover-image"/>`;
            oebps.file('cover.xhtml',
                `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" lang="${xmlEscape(lang)}" xml:lang="${xmlEscape(lang)}"><head><title>Borító</title></head><body style="text-align:center; margin-top: 20%;"><img src="images/cover.${parsed.ext}" alt="Borító"/></body></html>`);
            coverItem = '<item id="cover-page" href="cover.xhtml" media-type="application/xhtml+xml"/>';
            coverSpine = '<itemref idref="cover-page"/>';
        }
    }

    const imageManifestItems = images.filter(im => im.base64Data).map((im, i) => {
        return `<item id="img${i + 1}" href="${im.name}" media-type="${im.mimeType}"/>`;
    }).join('\n    ');

    oebps.file('content.opf', contentOpf({ title, author, lang, chapterFiles, uid, coverItem, coverSpine, coverImageItem, imageManifestItems, tocPageItem, tocPageSpine }));

    const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip', compression: 'DEFLATE' },
        (meta) => onProgress?.(Math.round(meta.percent)));
    const filename = `${sanitizeFilename(title)}.epub`;
    await saveFile(blob, filename, opts.appleBooks ? 'Apple Books e-könyv (EPUB)' : 'EPUB e-könyv');
    return filename;
};

// --- FB2 (FictionBook 2.2) ---

const fb2Paragraphs = (body: string): string => {
    const doc = new DOMParser().parseFromString(body || '', 'text/html');
    const parts: string[] = [];
    const walk = (node: Element) => {
        const tag = node.tagName;
        if (tag === 'P' || tag === 'DIV' || tag === 'LI' || tag === 'BLOCKQUOTE' || tag === 'H3') {
            const text = xmlEscape(node.textContent || '');
            parts.push(tag === 'H3' ? `<p><strong>${text}</strong></p>` : `<p>${text}</p>`);
        } else {
            Array.from(node.children).forEach(child => walk(child as HTMLElement));
        }
    };
    Array.from(doc.body.children).forEach(n => walk(n as HTMLElement));
    return parts.join('\n    ');
};

export const generateFB2 = async (project: Project, opts: EbookExportOptions = {}): Promise<string> => {
    logger.info("FB2 (FictionBook) generálása...", "EbookExport");
    const config = project.bookSettings;
    const title = opts.title || config?.coverTitle || project.title || 'Cím nélkül';
    const author = opts.author || config?.coverAuthor || project.author || '';
    const lang = opts.lang || 'hu';
    const { chapters } = parseContent(cleanContentForExport(project.content || ''));

    const nameParts = author.trim().split(/\s+/).filter(Boolean);
    const firstName = xmlEscape(nameParts.slice(0, Math.max(1, nameParts.length - 1)).join(' '));
    const lastName = xmlEscape(nameParts.length > 1 ? nameParts[nameParts.length - 1] : '');

    // ─── E2 (2026-11-08): FB2-kompatibilitási javítások ──────────────────────
    // A felhasználó jelezte, hogy az FB2 nem nyílt meg. Három javítás:
    //   (a) BOM ELTÁVOLÍTÁSA: a korábbi változat \ufeff bájtot tett az XML
    //       deklaráció elé. Az XML spec engedi, de több szigorú FB2-olvasó
    //       (és néhány Windows/parser könyvtár) elbukik rajta — a tiszta
    //       UTF-8 (declared encodinggel) a legbiztosabb.
    //   (b) BORÍTÓ: <coverpage> a title-info-ban + <binary> csatolmány —
    //       így az olvasók a könyv borítóját is megjelenítik.
    //   (c) TARTALOMJEGYZÉK (E5): belső hivatkozásokkal (l:href="#secN")
    //       ellátott első szekció, a fejezetek id-t kapnak.
    let coverpageTag = '';
    let coverBinary = '';
    const coverDataUrl = config?.coverImageFront;
    if (opts.includeCover !== false && coverDataUrl && coverDataUrl.startsWith('data:')) {
        const parsed = parseDataUrl(coverDataUrl);
        if (parsed.base64Data) {
            coverpageTag = `\n      <coverpage><image l:href="#cover.${parsed.ext}"/></coverpage>`;
            coverBinary = `\n  <binary id="cover.${parsed.ext}" content-type="${parsed.mimeType}">${parsed.base64Data}</binary>`;
        }
    }

    const sections = chapters.map((ch, i) =>
        `<section id="sec${i + 1}">\n      <title><p>${xmlEscape(ch.title)}</p></title>\n      ${fb2Paragraphs(ch.body)}\n    </section>`).join('\n    ');

    // Látható tartalomjegyzék-szekció (E5) — a fejezetekre mutató belső linkekkel.
    const tocSection = opts.includeToc && chapters.length > 0
        ? `<section id="toc">\n      <title><p>Tartalomjegyzék</p></title>\n      ${chapters.map((ch, i) => `<p><a l:href="#sec${i + 1}">${xmlEscape(ch.title)}</a></p>`).join('\n      ')}\n    </section>\n    `
        : '';

    const xml = `<?xml version="1.0" encoding="utf-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
  <description>
    <title-info>
      <genre>prose</genre>
      <author><first-name>${firstName}</first-name><last-name>${lastName}</last-name></author>
      <book-title>${xmlEscape(title)}</book-title>${coverpageTag}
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
    <title><p>${xmlEscape(title)}</p><p>${firstName} ${lastName}</p></title>
    ${tocSection}${sections}
  </body>${coverBinary}
</FictionBook>`;

    // NINCS BOM — lásd a fenti (a) pontot.
    const blob = new Blob([xml], { type: 'application/x-fictionbook+xml;charset=utf-8' });
    const filename = `${sanitizeFilename(title)}.fb2`;
    await saveFile(blob, filename, 'FB2 e-könyv');
    return filename;
};

// --- Önálló HTML ---

export const generateEbookHTML = async (project: Project, opts: EbookExportOptions = {}): Promise<string> => {
    logger.info("HTML e-könyv generálása...", "EbookExport");
    const config = project.bookSettings;
    const title = opts.title || config?.coverTitle || project.title || 'Cím nélkül';
    const author = opts.author || config?.coverAuthor || project.author || '';
    const lang = opts.lang || 'hu';
    let content = cleanContentForExport(project.content || '');

    // Tartalomjegyzék-opció (E5): a h1/h2 címsorok horgonyt (id) kapnak, a
    // tartalom elé pedig egy kattintható, pontosvonalas TOC-kerül. A tartalom
    // szerkezete NEM változik — csak id attribútumok egészülnek ki.
    if (opts.includeToc) {
        const doc = new DOMParser().parseFromString(content, 'text/html');
        const heads = Array.from(doc.body.querySelectorAll('h1, h2'));
        if (heads.length > 0) {
            heads.forEach((h, i) => { if (!h.id) h.id = `sa-fej-${i + 1}`; });
            const tocDiv = doc.createElement('div');
            tocDiv.setAttribute('class', 'sa-toc');
            tocDiv.innerHTML = `<h2>Tartalomjegyzék</h2><ol>${heads.map((h, i) => `<li><a href="#${h.id}">${xmlEscape(h.textContent || '')}</a></li>`).join('')}</ol>`;
            doc.body.insertBefore(tocDiv, doc.body.firstChild);
            content = doc.body.innerHTML;
        }
    }

    const coverHtml = opts.includeCover !== false && config?.coverImageFront
        ? `<div style="text-align:center; padding: 30px 0;"><img src="${config.coverImageFront}" alt="Borító" style="max-width: 320px; box-shadow: 0 4px 20px rgba(0,0,0,0.3); border-radius: 4px;"/></div>`
        : '';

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
  hr.book-divider { border: none; border-top: 1px solid #e2e8f0; margin: 40px 0; }
  .sa-toc { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 18px 26px; margin: 30px 0; }
  .sa-toc h2 { margin-top: 0; font-size: 1.2em; }
  .sa-toc ol { padding-left: 1.4em; }
  .sa-toc li { margin: 0.35em 0; }
</style>
</head>
<body>
  <div class="book-title"><h1>${xmlEscape(title)}</h1></div>
  <div class="book-author"><em>${xmlEscape(author)}</em></div>
  <hr class="book-divider"/>
  ${coverHtml}
  ${content}
</body>
</html>`;

    const blob = new Blob(['\ufeff', html], { type: 'text/html;charset=utf-8' });
    const filename = `${sanitizeFilename(title)}.html`;
    await saveFile(blob, filename, 'HTML e-könyv');
    return filename;
};

// --- Apple Books (EPUB 3) — E4 (2026-11-08) ─────────────────────────────────
// A felhasználó az „Apple ebook formátumot" (.ibooks) kereste a mentésekben.
// TÉNYEK: az .ibooks formátumot az iBooks Author készítette, amelyet az Apple
// 2020-ban VÉGLEGESEN megszüntetett; a formátum zárt, nem felcserélhető a
// szabvány EPUB-gal. Az Apple Books ma a szabvány (EPUBCheck-tel validált)
// EPUB 3-at használja — a Pages is ebbe exportál. Ez a függvény pontosan azt
// állítja elő: a szigorúan valid EPUB 3 csomagot, amely az Apple Books
// alkalmazásban nyílik meg (iPhone/iPad: Fájlok → Megosztás → Apple Books;
// Mac: dupla kattintás / Books → Importálás).
export const generateAppleBooks = async (project: Project, opts: EbookExportOptions = {}, onProgress?: (percent: number) => void): Promise<string> => {
    logger.info("Apple Books (EPUB 3) generálása...", "EbookExport");
    return generateEPUB(project, { ...opts, appleBooks: true }, onProgress);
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
    const body = text ? `\n${text}\n` : '\n(üres tartalom)\n';

    const out = `${title}\n${author ? `${author}\n` : ''}\n${'='.repeat(Math.max(10, title.length))}\n${body}`;

    const blob = new Blob(['\ufeff', out], { type: 'text/plain;charset=utf-8' });
    const filename = `${sanitizeFilename(title)}.txt`;
    await saveFile(blob, filename, 'TXT e-könyv');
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
    await saveFile(blob, filename, 'Markdown fájl');
    return filename;
};

export const LANGUAGES = Object.entries(LANG_MAP).map(([code, name]) => ({ code, name }));
