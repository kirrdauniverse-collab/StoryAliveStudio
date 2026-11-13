/**
 * tests/ebookExport.test.ts — M10: strukturális regressziós tesztek az
 * e-könyv exportokra (EPUB + FB2). A bun natív tesztfuttatója futtatja:
 *     bun test            (vagy: bun run test)
 *
 * A bun futtatókörnyezetben nincs DOM — a jsdom-injektálás a tesztmodul
 * tetején történik, MIELŐTT a services/ebookExport dinamikus importja
 * betöltődne, így a DOMParser-alapú parseContent és a DOM-alapú
 * stripLayoutArtifactsForEbook is működik. (A tsconfig a tests/ mappát
 * kizárja — a teszt a bun alatt fut, nem a tsc alatt típusellenőriz.)
 *
 * A saveFile a valódi letöltés helyett URL.createObjectURL-stubon át
 * "elkapott" Blob-on ellenőriz — semmi nem íródik lemezre.
 *
 * Lefedett regressziók (a worklog M7/M8/M9 javításaiból):
 *  EPUB-1  a mimetype a zip ELSŐ bejegyzése, STORE (tömörítetlen) módban
 *  EPUB-2  container.xml az OEBPS/content.opf-ra mutat
 *  EPUB-3  toc.ncx létezik (Sigil / Apple Books — M9), a fejezetekre mutató
 *          navPoint-okkal; dtb:uid = OPF dc:identifier (közös, érvényes UUID)
 *  EPUB-4  content.opf: nav (EPUB3, properties="nav") + ncx (EPUB2) manifest,
 *          spine toc="ncx"
 *  EPUB-5  minden manifest-href létezik a zip-ben (nincs törött hivatkozás)
 *  EPUB-6  M9 tipográfia-tisztítás: data-layout-shift-* és px inline margók
 *          NINCSENEK a fejezetfájlokban; a szándékos !important formázás marad
 *  EPUB-7  style.css: szimmetrikus, képernyőbarát margó (nincs tükörmargózás)
 *  FB2-1   nem BOM-mal kezdődik (H2), érvényes <FictionBook> gyökér,
 *          nincs üres <section>, a tartalom hűen átjut
 */

import { test, expect, describe } from 'bun:test';
import { JSDOM } from 'jsdom';

// ── jsdom globálok (MINDEN import ELŐTT) ─────────────────────────────────
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
const w = dom.window as unknown as Record<string, any>;
(globalThis as any).window = w;
(globalThis as any).document = w.document;
(globalThis as any).DOMParser = w.DOMParser;
(globalThis as any).Node = w.Node;
// M12: a cleanContentForExport lágykötőjel-tisztítása createTreeWalker-t
// (NodeFilter) használ — a jsdom-ban ez is a window-on él.
(globalThis as any).NodeFilter = w.NodeFilter;
(globalThis as any).createTreeWalker = w.document.createTreeWalker.bind(w.document);
(globalThis as any).Image = w.Image;
(globalThis as any).navigator = w.navigator;
(globalThis as any).localStorage = w.localStorage;
// MEGJEGYZÉS: a crypto NEM kerül felülírásra — a bun natív crypto-ja
// tartalmazza a randomUUID-t (M9: érvényes UUID az exportokban).

// saveFile-elkapás: a valódi letöltés helyett a Blob a memóriában marad.
let capturedBlob: any = null;
const URLAny = (globalThis as any).URL;
URLAny.createObjectURL = (b: any) => { capturedBlob = b; return 'blob:test'; };
URLAny.revokeObjectURL = () => {};

// Dinamikus import: CSAK a globálok beállítása UTÁN töltődik a modul.
const { generateEPUB, generateFB2 } = await import('../services/ebookExport');
const JSZip = (await import('jszip')).default;

// ── Tesztfixtúra: 3 fejezet (h1 + h2 + h1) a M7 fejezet-határ szabály szerint,
// beégetett tördelőmotor-nyomokkal (M9) és szándékos formázással ──────────
const TEST_PROJECT: any = {
    id: 'test-ebook-export',
    title: 'Teszt Könyv',
    author: 'Teszt Szerző',
    note: '',
    blurb: '',
    content: [
        '<h1>Első fejezet</h1>',
        '<p data-layout-shift-l="12" style="margin-top: 444px; margin-left: 15px;">Első bekezdés szövege.</p>',
        '<h2>Alfejezet</h2>',
        '<p>Második bekezdés <b>kiemelve</b>.</p>',
        '<blockquote style="margin-left: 4em !important; padding-left: 8px !important;">Idézet a könyvből.</blockquote>',
        '<h1>Második fejezet</h1>',
        '<p>Záró bekezdés.</p>',
    ].join('\n'),
    scenes: [],
    lastModified: 1730000000000,
};

async function generateEpubZip() {
    capturedBlob = null;
    await generateEPUB(TEST_PROJECT);
    expect(capturedBlob).not.toBeNull();
    const buf = Buffer.from(await capturedBlob.arrayBuffer());
    return { buf, zip: await JSZip.loadAsync(buf) };
}

describe('EPUB export (generateEPUB)', () => {
    test('EPUB-1: a mimetype a zip ELSŐ bejegyzése, STORE (tömörítetlen) módban', async () => {
        const { buf } = await generateEpubZip();
        expect(buf.slice(0, 4).toString('hex')).toBe('504b0304'); // PK\x03\x04 — local file header
        expect(buf.readUInt16LE(8)).toBe(0);                      // compression method = STORE
        const nameLen = buf.readUInt16LE(26);
        expect(buf.slice(30, 30 + nameLen).toString('utf8')).toBe('mimetype');
        const mimetype = await (await JSZip.loadAsync(buf)).file('mimetype')!.async('string');
        expect(mimetype).toBe('application/epub+zip');
    });

    test('EPUB-2: container.xml az OEBPS/content.opf-ra mutat', async () => {
        const { zip } = await generateEpubZip();
        const container = await zip.file('META-INF/container.xml')!.async('string');
        expect(container).toContain('OEBPS/content.opf');
    });

    test('EPUB-3: toc.ncx — navPoint-ok a fejezetekre, dtb:uid = OPF dc:identifier (M9)', async () => {
        const { zip } = await generateEpubZip();
        const ncx = await zip.file('OEBPS/toc.ncx')!.async('string');
        const opf = await zip.file('OEBPS/content.opf')!.async('string');
        expect(ncx).toContain('<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"');
        const navPoints = (ncx.match(/<navPoint /g) || []).length;
        expect(navPoints).toBe(3); // h1 + h2 + h1 (M7: minden címsor fejezetet nyit)
        expect(ncx).toContain('<content src="chapter1.xhtml"/>');
        expect(ncx).toContain('<content src="chapter3.xhtml"/>');
        const ncxUid = ncx.match(/name="dtb:uid" content="urn:uuid:([^"]+)"/)![1];
        const opfUid = opf.match(/<dc:identifier id="uid">urn:uuid:([^<]+)<\/dc:identifier>/)![1];
        expect(ncxUid).toBe(opfUid); // közös UUID (E1/M9)
        expect(opfUid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i); // érvényes UUID
    });

    test('EPUB-4: content.opf — nav (EPUB3) + ncx (EPUB2) manifest, spine toc="ncx"', async () => {
        const { zip } = await generateEpubZip();
        const opf = await zip.file('OEBPS/content.opf')!.async('string');
        expect(opf).toContain('<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>');
        expect(opf).toContain('<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>');
        expect(opf).toContain('<spine toc="ncx">');
    });

    test('EPUB-5: minden manifest-href létezik a zip-ben (nincs törött hivatkozás)', async () => {
        const { zip } = await generateEpubZip();
        const opf = await zip.file('OEBPS/content.opf')!.async('string');
        const hrefs = [...opf.matchAll(/<item [^>]*href="([^"]+)"[^>]*\/>/g)].map(m => m[1]);
        expect(hrefs.length).toBeGreaterThanOrEqual(6); // style.css, nav.xhtml, toc.ncx, 3 fejezet
        for (const href of hrefs) {
            expect(zip.file('OEBPS/' + href), `hiányzik a zip-ből: OEBPS/${href}`).toBeTruthy();
        }
    });

    test('EPUB-6: M9 tipográfia-tisztítás — motor-nyomok kiszűrve, szándékos formázás megmarad', async () => {
        const { zip } = await generateEpubZip();
        const ch1 = await zip.file('OEBPS/chapter1.xhtml')!.async('string');
        const ch2 = await zip.file('OEBPS/chapter2.xhtml')!.async('string');
        expect(ch1).not.toContain('data-layout-shift');
        expect(ch1).not.toContain('444px');
        expect(ch1).not.toContain('margin-left: 15px');
        expect(ch1).toContain('Első bekezdés szövege.'); // a szöveg nem sérül
        expect(ch2).toContain('4em');                    // !important idézetbehúzás MEGMARAD (M9)
        expect(ch2).toContain('Idézet a könyvből.');
    });

    test('EPUB-7: style.css — szimmetrikus, képernyőbarát margó (nincs tükörmargózás)', async () => {
        const { zip } = await generateEpubZip();
        const css = await zip.file('OEBPS/style.css')!.async('string');
        expect(css).toContain('margin: 5% 4%'); // M9: azonos bal/jobb margó
    });
});

describe('FB2 export (generateFB2)', () => {
    test('FB2-1: nincs BOM, érvényes FictionBook gyökér, nincs üres section (H2/M7)', async () => {
        capturedBlob = null;
        await generateFB2(TEST_PROJECT);
        expect(capturedBlob).not.toBeNull();
        const xml = await capturedBlob.text();
        expect(xml.startsWith('﻿')).toBe(false); // H2: NINCS UTF-8 BOM
        expect(xml.startsWith('<?xml')).toBe(true);
        expect(xml).toContain('<FictionBook');
        expect(xml).toContain('</FictionBook>');
        expect(xml).not.toMatch(/<section[^>]*>\s*<\/section>/); // nincs üres section
        expect(xml).toContain('Záró bekezdés.');                 // a tartalom hűen átjut
    });
});
