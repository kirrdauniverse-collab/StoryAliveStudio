// ============================================================
// appleBooksExport.ts — Apple Books (fixált elrendezésű EPUB3) export
// ------------------------------------------------------------
// H4 (2026-11-08). A felhasználó hiányolta az „apple ebook formátumot”.
// TÉNYEK: a régi .ibooks formátum a 2020-ban megszűnt iBooks Author
// kizárólagos formátuma volt; az Apple Books ma SZABVÁNYOS EPUB3-at olvas,
// és a nyomdai hű megejelenítéshez a „fixed layout” (rendition:layout =
// pre-paginated) változatot használja — minden oldal egy képként jelenik
// meg, pontosan úgy, ahogy a könyv belíve kinéz.
//
// EZ A MODUL pontosan ezt készíti: a tördelőmotorral oldalonként
// lefotózza a belívet (a fotó mód PDF-exportjával azonos útvonalon:
// dims → wrapper → font-előretöltés → executeLayout → buildPageNode →
// captureNode), és a lapokat egy EPUB3 fixed-layout csomagba teszi,
// amit az Apple Books (iPhone, iPad, Mac) natívan megnyit.
// Más EPUB3-olvasók (pl. Books, Kobo) is kezelik ezt a változatot.
// ============================================================

import JSZip from 'jszip';
import { Project, BookConfiguration } from '../types';
import { saveFile } from './fileService';
import { logger } from './loggerService';
import { executeLayout, roundLayoutDimensions, LayoutDimensions } from '../components/editor/EditorLayoutEngine';
import { buildPageNode, captureNode, collectHeadingPages, buildTocPageNode, collectHyphenationPoints, TocEntry } from './captureService';
import { cleanContentForExport, stripLayoutArtifactsForEbook } from '../components/editor/ContentSanitizer';
import { sanitizeEditorHtml } from '../components/editor/HtmlSanitizer';
import { SIZES, MM_TO_PX, GAP_SIZE } from '../components/BookBinderConstants';
import { renderEbookCoverJpegBase64, getCoverSizeMm } from './ebookCoverRender';

// M9 (2026-11-13): EPUBCheck-szigorú segédek — UGYANAZOK, mint az ebookExport
// E1 javításai (az Apple EPUB-ban még a régi, hibás formák voltak):
// (a) dc:identifier — az urn:uuid: után ÉRVÉNYES UUID kell (a régi
//     `${Date.now()}-storyalive` nem UUID → Sigil/Books figyelmeztetés);
// (b) dcterms:modified — pontosan YYYY-MM-DDTHH:MM:SSZ (ezredmásodperc NEM kell).
const makeUuid = (): string => {
    try {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            return crypto.randomUUID();
        }
    } catch { /* nem böngésző környezet */ }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });
};
const epubTimestamp = (): string => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

export interface AppleBooksExportOptions {
    title?: string;
    author?: string;
    lang?: string;
    includeCover?: boolean;
    /** H5: látható tartalomjegyzék-oldal a tartalom elé (e-könyvnél alapból KI) */
    includeToc?: boolean;
    /** E6/M15 (2026-11-14): hátsó borító-oldal (égetett blurb-szöveggel). */
    includeCoverBack?: boolean;
    /** E6/M15: hátlap pozíciója — 'afterFront' = az előlap után, 'atEnd' = a könyv végére. */
    backCoverPosition?: 'afterFront' | 'atEnd';
    onProgress?: (percent: number) => void;
}

const xmlEscape = (s: string): string =>
    s.replace(/&/g, '&amp;')
     .replace(/</g, '&lt;')
     .replace(/>/g, '&gt;')
     .replace(/"/g, '&quot;')
     .replace(/'/g, '&apos;');

const sanitizeFilename = (s: string): string =>
    (s || 'konyv').trim().replace(/[\\/:*?"<>|\r\n]+/g, '').replace(/\s+/g, '_') || 'konyv';

/** PNG data-URL → JPEG base64 (kisebb könyvfájl, Apple-eszközök szokása). */
const pngDataUrlToJpegBase64 = async (dataUrl: string, quality = 0.92): Promise<string | null> => {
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
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        const jpeg = canvas.toDataURL('image/jpeg', quality);
        const comma = jpeg.indexOf(',');
        return comma >= 0 ? jpeg.substring(comma + 1) : null;
    } catch { return null; }
};

export const generateAppleBooksEPUB = async (
    project: Project,
    opts: AppleBooksExportOptions = {},
    onProgress?: (percent: number) => void
): Promise<string> => {
    logger.info("Apple Books (fixált EPUB3) generálása...", "AppleExport");
    const config: BookConfiguration = project.bookSettings || ({} as BookConfiguration);
    const title = opts.title || config.coverTitle || project.title || 'Cím nélkül';
    const author = opts.author || config.coverAuthor || project.author || '';
    const lang = opts.lang || 'hu';

    // ── 1. GEOMETRIA — PONTOSAN a belív/mediaExport képlete ──────────
    const sde = config.size === 'custom'
        ? { w: config.customWidthMm || 210, h: config.customHeightMm || 297 }
        : SIZES[config.size as keyof typeof SIZES] || SIZES['a5'];

    const dims: LayoutDimensions = roundLayoutDimensions({
        pageWidthPx: sde.w * MM_TO_PX,
        pageHeightPx: sde.h * MM_TO_PX,
        // M9 (2026-11-13): az e-könyv NEM visz nyomdai fogalmakat — kifutó,
        // kötéstáv és tükörmargó NÉLKÜL tördel (felhasználói kérés: „ezek nem
        // kellenének az ebook formátumokba, csak a PDF-be, de azoknál is a
        // nyomdaiakba kizárólag"). A lapképek így képernyőbarát, szimmetrikus
        // margóval készülnek.
        mTop: (config.marginTopMm ?? 20) * MM_TO_PX,
        mBottom: (config.marginBottomMm ?? 20) * MM_TO_PX,
        mLeft: (config.marginLeftMm ?? 20) * MM_TO_PX,
        mRight: (config.marginRightMm ?? 20) * MM_TO_PX,
        gutter: 0,
        mirrorMargins: false,
        startPageNumber: config.startPageNumber || 1,
        blankFirstPage: config.blankFirstPage || false,
        columns: config.columns,
        columnGapMm: config.columnGapMm,
        hyphenation: config.hyphenation,
        // M12: kényszerített szóelválasztás (csúszka) — a lapképek ugyanazt a
        // töréspontkészletet használják, mint a szerkesztő (WYSIWYG)
        hyphenationForce: config.hyphenationForce,
        indentFirstLine: config.indentFirstLine,
        pageBreakStrictness: config.pageBreakStrictness,
        lineBreakStrictness: config.lineBreakStrictness
    });

    const paperColor = config.paperColor || '#ffffff';
    const isDarkPaper = paperColor.toLowerCase() === '#1a1a1a' || paperColor.toLowerCase() === '#000000';
    const baseTextColor = isDarkPaper ? '#dddddd' : '#000000';
    const commonFontFamily = config.fontFamily || 'Times New Roman';
    const commonFontSize = config.fontSize || 12;
    const commonLineHeight = config.lineSpacing || 1.5;

    // ── 2. Tartalom + mérődoboz (a belívvel azonos osztályok) ────────
    const container = document.createElement('div');
    container.style.cssText = `width:${dims.pageWidthPx}px; position:absolute; top:0; left:-10000px; background:${paperColor}; color:${baseTextColor};`;

    const pubType = (config.publicationType || 'book').toLowerCase();
    const wrapper = document.createElement('div');
    wrapper.className = `content-wrapper editor-content ${pubType}${config.hyphenation ? ' hyphenate' : ''}`;
    wrapper.style.cssText = `width:${dims.pageWidthPx}px; box-sizing:border-box; font-family:${commonFontFamily}; font-size:${commonFontSize}pt; line-height:${commonLineHeight};`;
    wrapper.style.setProperty('--editor-text-color', baseTextColor);
    // 4. kör (3. rész): a belív-tartalmat sanitizálva tesszük a mérő/rajzoló
    // wrapperbe (a nyers innerHTML helyett) — a script/onerror vektorok kiesnek,
    // a szerkezet (span, class, inline style, data-*), a képek és a lágykötőjel
    // marad.
    wrapper.innerHTML = sanitizeEditorHtml(
        stripLayoutArtifactsForEbook(cleanContentForExport((project.content || '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, ""))).trim()
    );
    container.appendChild(wrapper);
    wrapper.querySelectorAll('img').forEach(img => {
        img.style.maxWidth = '100%';
        img.style.height = 'auto';
    });
    document.body.appendChild(container);

    try {
        // ── 3. BETŰTÍPUS-ELŐRETÖLTÉS a tördelés előtt (B7) ────────────
        try {
            const fontsToLoad = new Set<string>();
            const addFamily = (raw: string) => {
                raw.split(',').forEach(f => {
                    const name = f.trim().replace(/["']/g, '');
                    if (name && !name.startsWith('var(') && name !== 'serif' && name !== 'sans-serif' &&
                        name !== 'monospace' && name !== 'inherit' && name !== 'initial') fontsToLoad.add(name);
                });
            };
            addFamily(commonFontFamily);
            wrapper.querySelectorAll('[style*="font-family"]').forEach(el => {
                const m = /font-family:\s*([^;"]+)/i.exec(el.getAttribute('style') || '');
                if (m) addFamily(m[1]);
            });
            await Promise.all([...fontsToLoad].flatMap(f => [
                document.fonts.load(`12pt "${f}"`).catch(() => {}),
                document.fonts.load(`bold 12pt "${f}"`).catch(() => {})
            ]));
            if ((document as any).fonts?.ready) await (document as any).fonts.ready;
        } catch { /* nem végzetes */ }

        // ── 4. Tördelés ───────────────────────────────────────────────
        let calculatedPageCount = 1;
        await executeLayout(wrapper, dims, (count) => { calculatedPageCount = count; });
        const cycleHeight = dims.pageHeightPx + GAP_SIZE;

        // M7 (2026-11-12): auto-elválasztási pontok — a rögzítés klónjaiba valódi
        // '-' kerül, így a kötőjelek megjelennek (lásd captureService M7 komment).
        const hyphenPoints = config.hyphenation ? collectHyphenationPoints(wrapper) : [];

        // ── 5. Oldalak lefotózása (a fotó mód azonos láncán) ──────────
        const pageW = Math.round(dims.pageWidthPx);
        const pageH = Math.round(dims.pageHeightPx);
        const imageCache = new Map<string, string>();
        const pageJpegs: (string | null)[] = [];
        for (let i = 0; i < calculatedPageCount; i++) {
            onProgress?.(Math.round((i / (calculatedPageCount + 1)) * 90));
            try {
                const pageNode = buildPageNode({
                    dims, pageIndex: i, cycleHeight, wrapper,
                    config, project, paperColor, textColor: baseTextColor,
                    hyphenPoints
                });
                const dataUrl = await captureNode(pageNode, pageW, pageH, 2, imageCache);
                pageJpegs.push(dataUrl ? await pngDataUrlToJpegBase64(dataUrl) : null);
            } catch {
                pageJpegs.push(null);
            }
        }

        // ── 6. Tartalomjegyzék-oldal (H5, opcionális) ─────────────────
        // A címsorok fizikai oldalának mérésével — az oldalszámok a láblécben
        // sütött (formázott) számokkal egyeznek, mert a TOC KÜLÖN extra oldal.
        // M7 (2026-11-12): ha a tartalom SZEREPelt in-flow .story-toc-container-t
        // (a felhasználó által választott helyen — pl. „szöveg után" a végén),
        // az a lapképek RÉSZE — az extra jegyzék-oldal DUPLIKÁCIÓ lenne, ezért
        // mostantól ELKIMARAD. A címsor-mérés (tocEntries) ettől függetlenül fut:
        // a navigációs oldal-címkékhez kell (a jegyzék saját — konténerben lévő —
        // címe a collectHeadingPages szűrése miatt nem szúródik be).
        const contentHasToc = !!wrapper.querySelector('.story-toc-container');
        let tocPageJpeg: string | null = null;
        let tocEntries: TocEntry[] = [];
        tocEntries = collectHeadingPages(wrapper, cycleHeight, config.startPageNumber || 1, calculatedPageCount);
        if (opts.includeToc && !contentHasToc && tocEntries.length > 0) {
            try {
                const tocNode = buildTocPageNode({ dims, config, entries: tocEntries, paperColor, textColor: baseTextColor });
                const tocPng = await captureNode(tocNode, pageW, pageH, 2);
                tocPageJpeg = tocPng ? await pngDataUrlToJpegBase64(tocPng) : null;
            } catch { /* TOC nélkül megy tovább */ }
        }

        // ── 7. Borítók (E6/M15, 2026-11-14) — ÉGETETT SZÖVEGGEL ──────
        // A felhasználó hibajelzése: hiányzott a cím/szerző szöveg az
        // e-publikáció borítójáról, és a hátsó borító bepipálásra sem
        // került be. Mostantól a nyomdai PDF-úttal azonos rajzolóval
        // (ebookCoverRender) készül: előlap = kép + cím + szerző,
        // hátlap = hátsó kép + blurb, a szerkesztői pozíciókkal.
        let coverJpeg: string | null = null;
        // M18: ISBN-vonalkód a configból — ugyanaz az adatforrás, mint
        // az EPUB-útnál (a BookBinderCover mostantól a bookSettings-be
        // menti; 13 számjegy nélkül nincs rajzolás).
        const isbnVal = (config.isbn || '').replace(/[^0-9]/g, '');
        const barcodeOn = isbnVal.length === 13 ? (config.showBarcodeOn || 'none') : 'none';
        if (opts.includeCover !== false) {
            const coverSize = getCoverSizeMm(config);
            coverJpeg = await renderEbookCoverJpegBase64({
                imageUrl: config.coverImageFront,
                titleText: title,
                authorText: author,
                isBackCover: false,
                widthMm: coverSize.w,
                heightMm: coverSize.h,
                config,
                isbn: isbnVal,
                barcodeOn,
                barcodePosition: config.barcodePositionFront,
                barcodeScale: config.barcodeScale
            });
        }
        let backCoverJpeg: string | null = null;
        if (opts.includeCoverBack) {
            const coverSize = getCoverSizeMm(config);
            backCoverJpeg = await renderEbookCoverJpegBase64({
                imageUrl: config.coverImageBack,
                blurbText: (config.coverBlurb || '').trim(),
                isBackCover: true,
                widthMm: coverSize.w,
                heightMm: coverSize.h,
                config,
                isbn: isbnVal,
                barcodeOn,
                barcodePosition: config.barcodePositionBack,
                barcodeScale: config.barcodeScale
            });
        }

        // ── 8. EPUB3 fixed-layout csomag összeállítása ────────────────
        onProgress?.(92);
        const zip = new JSZip();
        zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
        zip.folder('META-INF')!.file('container.xml',
            `<?xml version="1.0" encoding="utf-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);

        const oebps = zip.folder('OEBPS')!;

        // 8a. oldalak XHTML + JPEG — csak a TENYLEGESEN kiírt fájljai kerülnek
        // a manifestbe és a spine-ba (a kihagyott/üres oldalak NEM).
        //
        // E6/M15 (2026-11-14) — KRITIKUS JAVÍTÁS: a lapJPEG-ek (images/pageN.jpg)
        // EDDIG NEM VOLTAK A MANIFESTBEN! Az OPF manifest csak a pageN.xhtml
        // fájlokat sorolta fel — a bennük hivatkozott képek nélkül. A lazább
        // olvasók (böngésző-alapú megjelenítők) így is megjelenítik a lapokat,
        // de a SZIGORÚBBAK (Apple Books, EPUBCheck, részben Sigil) a manifestben
        // nem szereplő erőforrást nem töltenek be → a felhasználó azt látta,
        // hogy „a tartalom nem jelenik meg, csak html fejléceket látok".
        // Az EPUB spec szerint a manifestben MINDEN hivatkozott erőforrásnak
        // lennie kell. Mostantól minden kiírt képfájl <item>-et kap.
        const navItems: { href: string; label: string }[] = [];
        const spineItems: string[] = [];
        const writtenPageIds: number[] = [];
        const imageManifestItems: string[] = [];
        let fileIdx = 0;

        const addImageManifest = (file: string) => {
            imageManifestItems.push(`<item id="img-${file}" href="images/${file}.jpg" media-type="image/jpeg"/>`);
        };

        const writePage = (jpegB64: string, label: string, navLabel?: string) => {
            const f = fileIdx++;
            oebps.file(`images/page${f}.jpg`, jpegB64, { base64: true });
            addImageManifest(`page${f}`);
            oebps.file(`page${f}.xhtml`, fxlPageXhtml(pageW, pageH, `images/page${f}.jpg`, label));
            writtenPageIds.push(f);
            spineItems.push(`<itemref idref="p${f}"/>`);
            navItems.push({ href: `page${f}.xhtml`, label: navLabel || label });
        };

        if (coverJpeg) writePage(coverJpeg, 'Borító');
        // E6/M15: hátlap az előlap után, ha 'afterFront' pozíció van választva
        if (backCoverJpeg && opts.backCoverPosition !== 'atEnd') writePage(backCoverJpeg, 'Hátsó borító');
        if (tocPageJpeg) writePage(tocPageJpeg, 'Tartalomjegyzék');

        // Az oldal-címkék: az adott oldalt ELŐSZÖR elérő címsor (ha van)
        const pageLabels = new Map<number, string>();
        tocEntries.forEach(e => { if (!pageLabels.has(e.pageIndex)) pageLabels.set(e.pageIndex, e.label); });

        let written = 0;
        for (let i = 0; i < calculatedPageCount; i++) {
            const jpeg = pageJpegs[i];
            if (jpeg) {
                const label = pageLabels.get(i) || `${i + 1}. oldal`;
                writePage(jpeg, `${i + 1}. oldal`, label);
                written++;
            }
        }
        // E6/M15: hátlap 'atEnd' pozícióban — a lefotózott lapok UTÁN
        // (a PDF-út „szöveg végére" beállításával azonos jelentés).
        if (backCoverJpeg && opts.backCoverPosition === 'atEnd') writePage(backCoverJpeg, 'Hátsó borító');

        if (written === 0 && !coverJpeg && !tocPageJpeg && !backCoverJpeg) {
            throw new Error('Nem sikerült egyetlen oldalt sem lefotózni.');
        }

        // 8b. navigáció (EPUB3 kötelező nav dokumentum — a Books TOC-ja)
        oebps.file('nav.xhtml',
            `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${xmlEscape(lang)}" xml:lang="${xmlEscape(lang)}">\n<head><title>Tartalom</title></head>\n<body><nav epub:type="toc"><h1>Tartalomjegyzék</h1><ol>\n${navItems.map(n => `<li><a href="${n.href}">${xmlEscape(n.label)}</a></li>`).join('\n')}\n</ol></nav></body>\n</html>`);

        // M9: érvényes UUID (E1-mintára) — a régi `${Date.now()}-storyalive`
        // nem UUID formátum volt (EPUBCheck-hiba). EGY közös UUID megy az
        // NCX dtb:uid-jába ÉS az OPF dc:identifier-be (azonosan hatalmaznak).
        const uid = makeUuid();

        // M9 (2026-11-13): toc.ncx — EPUB 2-kompatibilis tartalomjegyzék.
        // A felhasználó hibajelzése (Sigil/Apple Books): „The NCX file is not
        // present in this EPUB.” Az EPUB3 nav.xhtml ÖNMAGÁBAN NEM elég — sok
        // olvasó és validátor (Sigil, régebbi Books-ágon átmenetek) NCX-et vár.
        // Ugyanazok a bejegyzések, mint a nav.xhtml-ben (borító/TOC-oldal + lapok).
        const ncxXml = `<?xml version="1.0" encoding="utf-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">\n<head><meta name="dtb:uid" content="urn:uuid:${uid}"/><meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head>\n<docTitle><text>${xmlEscape(title)}</text></docTitle>\n<docAuthor><text>${xmlEscape(author)}</text></docAuthor>\n<navMap>\n${navItems.map((n, i) => `<navPoint id="nav${i + 1}" playOrder="${i + 1}"><navLabel><text>${xmlEscape(n.label)}</text></navLabel><content src="${n.href}"/></navPoint>`).join('\n')}\n</navMap>\n</ncx>`;
        oebps.file('toc.ncx', ncxXml);

        // 8c. csomagleíró (OPF) — a rendition tulajdonságok teszik „fixálttá"
        // E6/M15: a manifest MOSTANTÓL a lapKÉPEKET (images/pageN.jpg) is
        // tartalmazza — korábban hiányoztak, és a szigorú olvasók (Apple
        // Books, EPUBCheck) ezért nem jelenítették meg a tartalmat.
        const manifest = [
            '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
            '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
            // Az előlap (page0.jpg) a cover-image itemben szerepel — az általános
            // lapkép-listából ki kell szűrni, különben kétszer deklarálnánk
            // ugyanazt a fájlt (EPUBCheck: duplikátum).
            ...(coverJpeg ? ['<item id="cover-image" href="images/page0.jpg" media-type="image/jpeg" properties="cover-image"/>'] : []),
            ...imageManifestItems.filter(item => !(coverJpeg && item.includes('"images/page0.jpg"'))),
            ...writtenPageIds.map(f =>
                `<item id="p${f}" href="page${f}.xhtml" media-type="application/xhtml+xml"/>`)
        ].join('\n    ');

        // M9: a uid a fentebb (NCX előtt) készül — itt már csak felhasználásra kerül.
        oebps.file('content.opf',
            `<?xml version="1.0" encoding="utf-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid" xml:lang="${xmlEscape(lang)}">\n  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n    <dc:identifier id="uid">urn:uuid:${uid}</dc:identifier>\n    <dc:title>${xmlEscape(title)}</dc:title>\n    <dc:creator>${xmlEscape(author)}</dc:creator>\n    <dc:language>${xmlEscape(lang)}</dc:language>\n    <meta property="dcterms:modified">${epubTimestamp()}</meta>\n    <meta property="rendition:layout">pre-paginated</meta>\n    <meta property="rendition:orientation">portrait</meta>\n  </metadata>\n  <manifest>\n    ${manifest}\n  </manifest>\n  <spine toc="ncx">\n    ${spineItems.join('\n    ')}\n  </spine>\n</package>`);

        // ── 9. Mentés ─────────────────────────────────────────────────
        onProgress?.(96);
        const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip', compression: 'DEFLATE' });
        const filename = `${sanitizeFilename(title)}_AppleBooks.epub`;
        await saveFile(blob, filename, 'Apple Books e-könyv (fixált EPUB3)');
        onProgress?.(100);
        return filename;
    } finally {
        // A mérődobozt MINDIG elvesszük — hibánál is.
        try { document.body.removeChild(container); } catch { /* már nincs */ }
    }
};

/** Egyetlen fixált oldal XHTML-je: teljes oldalas kép, viewport meta az
 *  Apple Booksnak (a kép a lap 100%-a, retina-ban élesebb). */
const fxlPageXhtml = (w: number, h: number, imgHref: string, label: string): string =>
    `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml">\n<head><title>${xmlEscape(label)}</title><meta name="viewport" content="width=${w}, height=${h}"/></head>\n<body style="margin:0; padding:0;"><img src="${imgHref}" alt="${xmlEscape(label)}" style="width:${w}px; height:${h}px;"/></body>\n</html>`;
