import JSZip from 'jszip';
import { Project } from '../types';
import { saveFile } from './fileService';
import { stripHtml } from './geminiService';
import { logger } from './loggerService';
import { cleanContentForExport } from '../components/editor/ContentSanitizer';

export interface EbookExportOptions {
    title?: string;
    author?: string;
    lang?: string;
    includeCover?: boolean;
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
            img.setAttribute('src', `../${name}`);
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

const EPUB_CSS = `body { font-family: serif; line-height: 1.5; margin: 5% 4%; } h1, h2, h3 { page-break-after: avoid; } h1 { font-size: 1.8em; } h2 { font-size: 1.4em; } h3 { font-size: 1.15em; } p { text-align: justify; margin: 0.7em 0; } img { max-width: 100%; height: auto; } .chapter-title { margin: 15% 0 5% 0; text-align: center; }`;

const chapterXhtml = (title: string, body: string, lang: string): string =>
    `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${xmlEscape(lang)}" xml:lang="${xmlEscape(lang)}">\n<head><title>${xmlEscape(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>\n<body><h1 class="chapter-title">${xmlEscape(title)}</h1>\n${body}\n</body>\n</html>`;

const navXhtml = (chapters: Chapter[], lang: string): string =>
    `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${xmlEscape(lang)}" xml:lang="${xmlEscape(lang)}">\n<head><title>Tartalom</title><link rel="stylesheet" type="text/css" href="style.css"/></head>\n<body><nav epub:type="toc"><h1>Tartalomjegyzék</h1><ol>\n${chapters.map((c, i) => `<li><a href="chapter${i + 1}.xhtml">${xmlEscape(c.title)}</a></li>`).join('\n')}\n</ol></nav></body>\n</html>`;

const ncxXml = (title: string, author: string, chapters: Chapter[]): string =>
    `<?xml version="1.0" encoding="utf-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">\n<head><meta name="dtb:uid" content="urn:uuid:${new Date().getTime()}-storyalive"/><meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>\n<docTitle><text>${xmlEscape(title)}</text></docTitle>\n<docAuthor><text>${xmlEscape(author)}</text></docAuthor>\n<navMap>\n${chapters.map((c, i) => `<navPoint id="nav${i + 1}" playOrder="${i + 1}"><navLabel><text>${xmlEscape(c.title)}</text></navLabel><content src="chapter${i + 1}.xhtml"/></navPoint>`).join('\n')}\n</navMap>\n</ncx>`;

const contentOpf = (p: {
    title: string; author: string; lang: string; chapterFiles: string[];
    coverItem?: string; coverSpine?: string; coverImageItem?: string; imageManifestItems: string;
}): string => {
    const manifest = [
        '<item id="style" href="style.css" media-type="text/css"/>',
        '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
        '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
        ...p.chapterFiles.map((f, i) => `<item id="ch${i + 1}" href="${f}" media-type="application/xhtml+xml"/>`),
        p.coverItem || '',
        p.coverImageItem || '',
        p.imageManifestItems
    ].filter(Boolean).join('\n    ');
    const spine = [
        p.coverSpine || '',
        ...p.chapterFiles.map((_, i) => `<itemref idref="ch${i + 1}"/>`)
    ].filter(Boolean).join('\n    ');
    return `<?xml version="1.0" encoding="utf-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="${xmlEscape(p.lang)}">\n  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n    <dc:identifier id="uid">urn:uuid:${new Date().getTime()}-storyalive</dc:identifier>\n    <dc:title>${xmlEscape(p.title)}</dc:title>\n    <dc:creator>${xmlEscape(p.author)}</dc:creator>\n    <dc:language>${xmlEscape(p.lang)}</dc:language>\n    <meta property="dcterms:modified">${new Date().toISOString()}</meta>\n  </metadata>\n  <manifest>\n    ${manifest}\n  </manifest>\n  <spine toc="ncx">\n    ${spine}\n  </spine>\n</package>`;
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
    oebps.file('toc.ncx', ncxXml(title, author, chapters));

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

    oebps.file('content.opf', contentOpf({ title, author, lang, chapterFiles, coverItem, coverSpine, coverImageItem, imageManifestItems }));

    const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip', compression: 'DEFLATE' },
        (meta) => onProgress?.(Math.round(meta.percent)));
    const filename = `${sanitizeFilename(title)}.epub`;
    await saveFile(blob, filename, 'EPUB e-könyv');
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

    const sections = chapters.map(ch =>
        `<section>\n      <title><p>${xmlEscape(ch.title)}</p></title>\n      ${fb2Paragraphs(ch.body)}\n    </section>`).join('\n    ');

    const xml = `<?xml version="1.0" encoding="utf-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
  <description>
    <title-info>
      <genre>prose</genre>
      <author><first-name>${firstName}</first-name><last-name>${lastName}</last-name></author>
      <book-title>${xmlEscape(title)}</book-title>
      <lang>${xmlEscape(lang)}</lang>
    </title-info>
    <document-info>
      <author><nickname>StoryAliveAI</nickname></author>
      <program-used>StoryAliveAI</program-used>
      <id>${new Date().getTime()}-storyalive</id>
      <version>1.0</version>
    </document-info>
  </description>
  <body>
    <title><p>${xmlEscape(title)}</p><p>${firstName} ${lastName}</p></title>
    ${sections}
  </body>
</FictionBook>`;

    const blob = new Blob(['\ufeff', xml], { type: 'application/x-fictionbook+xml;charset=utf-8' });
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
    const content = cleanContentForExport(project.content || '');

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
