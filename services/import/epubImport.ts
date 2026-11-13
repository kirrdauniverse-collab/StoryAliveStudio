// ════════════════════════════════════════════════════════════════════════════
// epubImport.ts — M14: EPUB (e-könyv) importáló
// ════════════════════════════════════════════════════════════════════════════
// Az EPUB szintén ZIP csomag:
//   • META-INF/container.xml → a gyökér OPF fájl útvonala
//   • az OPF-ben: metadata (dc:title, dc:creator), manifest (fájljegyzék),
//     spine (olvasási sorrend)
//   • a spine XHTML fájljai → a könyv tartalma
//
// A MODULfelépítés: JSZip → container.xml → OPF → spine sorrendben a
// XHTML-ek → mindből body belső HTML; a képek a ZIP-ből data-URL-ként
// beágyazva; <script> és <link> stílusok eltávolítva (biztonság + a
// szerkesztő saját CSS-t használ).
//
// A borító (manifest properties="cover-image" vagy meta name="cover") —
// ha megtaláljuk, visszaadjuk coverImageFront-ként, hogy a Könyvkötő
// azonnal használhassa.
//
// ROBUSZTUSSÁG: törött hivatkozás → figyelmeztetés és továbblépés; üres
// spine-elem kihagyása; a könyv OLVASHATÓ tartalma mindig megmarad.
// ════════════════════════════════════════════════════════════════════════════

import JSZip from 'jszip';
import { logger } from '../loggerService';

export interface EpubImportResult {
    content: string;              // HTML
    title?: string;
    author?: string;
    coverImageFront?: string;     // data-URL
    warnings: string[];
}

const htmlEscape = (s: string): string =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Útvonal-segédek: az OPF könyvtárához képest relatív hivatkozások oldása. */
const dirname = (p: string): string => {
    const idx = p.lastIndexOf('/');
    return idx === -1 ? '' : p.substring(0, idx);
};
const resolveRelative = (baseDir: string, href: string): string => {
    if (href.startsWith('/')) return href.substring(1); // a zip gyökeréhez
    const parts = (baseDir ? baseDir.split('/') : []);
    for (const seg of href.split('/')) {
        if (seg === '.' || seg === '') continue;
        if (seg === '..') parts.pop();
        else parts.push(seg);
    }
    return parts.join('/');
};

export const importEpub = async (input: File | ArrayBuffer): Promise<EpubImportResult> => {
    const warnings: string[] = [];
    const arrayBuffer = input instanceof ArrayBuffer ? input : await input.arrayBuffer();

    let zip: JSZip;
    try {
        zip = await JSZip.loadAsync(arrayBuffer);
    } catch {
        throw new Error('A fájl nem nyitható meg EPUB-ként (hibás ZIP csomag).');
    }

    // ── 1. container.xml → OPF útvonal ──
    const containerXml = await zip.file('META-INF/container.xml')?.async('text');
    if (!containerXml) {
        throw new Error('A fájlban nincs META-INF/container.xml — ez nem érvényes EPUB.');
    }
    const parser = new DOMParser();
    const containerDoc = parser.parseFromString(containerXml, 'application/xml');
    let opfPath: string | null = null;
    const rootfiles = containerDoc.getElementsByTagName('*');
    for (let i = 0; i < rootfiles.length; i++) {
        const el = rootfiles[i];
        if (el.localName === 'rootfile') {
            for (let k = 0; k < el.attributes.length; k++) {
                if (el.attributes[k].localName === 'full-path') {
                    opfPath = el.attributes[k].value;
                    break;
                }
            }
            if (opfPath) break;
        }
    }
    if (!opfPath) {
        throw new Error('Az EPUB container.xml-ben nem található a könyvjegyzék (OPF) útvonala.');
    }
    const opfDir = dirname(opfPath);

    // ── 2. OPF elemzése ──
    const opfXml = await zip.file(opfPath)?.async('text');
    if (!opfXml) {
        throw new Error(`A könyvjegyzék (OPF) nem olvasható: ${opfPath}`);
    }
    const opfDoc = parser.parseFromString(opfXml, 'application/xml');

    const attr = (el: Element, localName: string): string | null => {
        for (let i = 0; i < el.attributes.length; i++) {
            if (el.attributes[i].localName === localName) return el.attributes[i].value;
        }
        return null;
    };

    // metaadatok
    let title: string | undefined;
    let author: string | undefined;
    const metaEls = opfDoc.getElementsByTagName('*');
    for (let i = 0; i < metaEls.length; i++) {
        const el = metaEls[i];
        if (el.localName === 'title' && !title) title = (el.textContent || '').trim() || undefined;
        if (el.localName === 'creator' && !author) author = (el.textContent || '').trim() || undefined;
    }

    // manifest: id → { href, mediaType, properties }
    const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
    let coverHref: string | null = null;
    for (let i = 0; i < metaEls.length; i++) {
        const el = metaEls[i];
        if (el.localName !== 'item') continue;
        const id = attr(el, 'id');
        const href = attr(el, 'href');
        if (!id || !href) continue;
        const properties = attr(el, 'properties') || '';
        manifest.set(id, { href, mediaType: attr(el, 'media-type') || '', properties });
        if (properties.includes('cover-image')) coverHref = href;
    }
    // EPUB2 borító: <meta name="cover" content="cover-id"/>
    if (!coverHref) {
        for (let i = 0; i < metaEls.length; i++) {
            const el = metaEls[i];
            if (el.localName === 'meta' && attr(el, 'name') === 'cover') {
                const coverId = attr(el, 'content');
                if (coverId && manifest.has(coverId)) {
                    coverHref = manifest.get(coverId)!.href;
                    break;
                }
            }
        }
    }

    // spine: olvasási sorrend
    const spineIds: string[] = [];
    for (let i = 0; i < metaEls.length; i++) {
        const el = metaEls[i];
        if (el.localName === 'itemref') {
            const idref = attr(el, 'idref');
            if (idref) spineIds.push(idref);
        }
    }
    if (spineIds.length === 0) {
        // Fallback: minden XHTML a manifestből, útvonal-sorrendben
        for (const [id, item] of manifest) {
            if (item.mediaType.includes('xhtml') || item.mediaType.includes('html')) spineIds.push(id);
        }
        if (spineIds.length === 0) {
            throw new Error('Az EPUB-ban nem található olvasási sorrend (spine) és nincs HTML-tartalom sem.');
        }
        warnings.push('Az EPUB spine-ja hiányzik — a fájlok útvonal-sorrendje lett használva.');
    }

    // ── 3. Képek beágyazása: elérési út → data-URL (cache-sel) ──
    const imageCache = new Map<string, string>();
    const mimeFromName = (name: string): string => {
        const lower = name.toLowerCase();
        if (lower.endsWith('.png')) return 'image/png';
        if (lower.endsWith('.gif')) return 'image/gif';
        if (lower.endsWith('.svg')) return 'image/svg+xml';
        if (lower.endsWith('.webp')) return 'image/webp';
        if (lower.endsWith('.bmp')) return 'image/bmp';
        return 'image/jpeg';
    };
    const loadImage = async (zipPath: string): Promise<string | null> => {
        if (imageCache.has(zipPath)) return imageCache.get(zipPath)!;
        try {
            const entry = zip.file(zipPath) || zip.file(decodeURIComponent(zipPath));
            if (!entry) {
                warnings.push(`A hivatkozott kép hiányzik az EPUB-ból: ${zipPath}`);
                imageCache.set(zipPath, '');
                return null;
            }
            const b64 = await entry.async('base64');
            const dataUrl = `data:${mimeFromName(zipPath)};base64,${b64}`;
            imageCache.set(zipPath, dataUrl);
            return dataUrl;
        } catch {
            warnings.push(`Egy kép beolvasása nem sikerült: ${zipPath}`);
            imageCache.set(zipPath, '');
            return null;
        }
    };

    // ── 4. Spine-elemek HTML-jének összeállítása ──
    const htmlParts: string[] = [];
    for (const idref of spineIds) {
        const item = manifest.get(idref);
        if (!item) {
            warnings.push(`A spine egy ismeretlen fájlra hivatkozik: ${idref}`);
            continue;
        }
        const itemPath = resolveRelative(opfDir, item.href);
        const isHtml = item.mediaType.includes('xhtml') || item.mediaType.includes('html') || /\.x?html?$/i.test(itemPath);
        if (!isHtml) continue; // képek/stílusok a spine-ban (ritka) — kihagyva

        const xhtml = await zip.file(itemPath)?.async('text') || await zip.file(decodeURIComponent(itemPath))?.async('text');
        if (!xhtml) {
            warnings.push(`A könyv egy fejezete nem olvasható: ${itemPath}`);
            continue;
        }

        try {
            const doc = parser.parseFromString(xhtml, 'text/html');

            // Biztonság: szkriptek/semlegesítendő elemek eltávolítása
            doc.querySelectorAll('script, link, iframe, object, embed').forEach(el => el.remove());

            // Képek újrakötése data-URL-re
            const imgs = Array.from(doc.querySelectorAll('img'));
            for (const img of imgs) {
                const src = img.getAttribute('src');
                if (!src) continue;
                if (src.startsWith('data:')) continue; // már beágyazva
                const imgPath = resolveRelative(dirname(itemPath), src.split('#')[0]);
                const dataUrl = await loadImage(imgPath);
                if (dataUrl) {
                    img.setAttribute('src', dataUrl);
                    img.style.maxWidth = '100%';
                } else {
                    img.remove();
                }
            }

            // SVG-alapú borítók (EPUB3 cover.xhtml) — a benne lévő <image
            // xlink:href> is legyen beágyazva
            const svgImages = Array.from(doc.querySelectorAll('image'));
            for (const simg of svgImages) {
                let href = simg.getAttribute('xlink:href') || simg.getAttribute('href');
                if (!href || href.startsWith('data:')) continue;
                const imgPath = resolveRelative(dirname(itemPath), href.split('#')[0]);
                const dataUrl = await loadImage(imgPath);
                if (dataUrl) {
                    simg.setAttribute('xlink:href', dataUrl);
                    simg.setAttribute('href', dataUrl);
                }
            }

            const inner = doc.body ? doc.body.innerHTML : '';
            if (inner.trim()) htmlParts.push(inner);
        } catch {
            warnings.push(`Egy fejezet feldolgozása nem sikerült: ${itemPath}`);
        }
    }

    if (htmlParts.length === 0) {
        throw new Error('Az EPUB-ban nem található olvasható szöveges tartalom.');
    }

    // ── 5. Borító ──
    let coverImageFront: string | undefined;
    if (coverHref) {
        const coverPath = resolveRelative(opfDir, coverHref);
        const dataUrl = await loadImage(coverPath);
        if (dataUrl) coverImageFront = dataUrl;
    }

    const content = htmlParts.join('\n');
    logger.info(`EPUB import kész: ${content.length} karakter, ${spineIds.length} spine-elem, ${warnings.length} megjegyzés`, 'EpubImport');

    return { content, title, author, coverImageFront, warnings };
};
