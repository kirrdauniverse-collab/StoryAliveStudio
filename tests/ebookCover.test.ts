/**
 * tests/ebookCover.test.ts — E6/M15 regressziós tesztek: égetett borítószöveg
 * és hátsó borító-integráció az e-könyv exportokban.
 *
 * A felhasználó hibajelzése (2026-11-14): „Az epub mentésnél hiányzik a
 * szöveg a borítókról illetve a hátsó borítót nem is integrálja hiába
 * pipálom be."
 *
 * jsdom-ban a HTMLCanvasElement.getContext null-t adna — itt egy FAKE 2D
 * kontextusstub áll a helyére, amely a fillText-hívásokat rögzíti (így
 * ellenőrizhető, hogy a cím/szerző/blurb valóban RÁRAJZOLÓDIK a borítóra),
 * a toDataURL pedig rögzített adat-URL-t ad. Így a teljes EPUB-csomag
 * ellenőrizhető a valódi letöltés és a valódi canvas nélkül.
 *
 * Lefedett regressziók:
 *  COVER-1  előlap: a cím ÉS a szerző szöveg fillText-hívással rárajzolódik
 *  COVER-2  hátlap 'afterFront': a blurb rárajzolódik; a spine-ban az
 *           előlap UTÁN, a fejezetek ELŐTT áll a backcover-page
 *  COVER-3  hátlap 'atEnd': a backcover-page a spine LEGVÉGÉN áll
 *  COVER-4  manifest-teljesség: cover-image + backcover-image + backcover-page
 *           mind szerepel a content.opf-ben, és a href-ek léteznek a zip-ben
 */

import { test, expect, describe } from 'bun:test';
import { JSDOM } from 'jsdom';

// ── jsdom globálok (MINDEN import ELŐTT — az ebookExport.test.ts mintájára) ──
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
const w = dom.window as unknown as Record<string, any>;
(globalThis as any).window = w;
(globalThis as any).document = w.document;
(globalThis as any).DOMParser = w.DOMParser;
(globalThis as any).Node = w.Node;
(globalThis as any).NodeFilter = w.NodeFilter;
(globalThis as any).createTreeWalker = w.document.createTreeWalker.bind(w.document);
(globalThis as any).Image = w.Image;
(globalThis as any).navigator = w.navigator;
(globalThis as any).localStorage = w.localStorage;

// ── FAKE canvas: a fillText-hívások rögzítése (égetés-ellenőrzés) ──────────
const drawnTexts: string[] = [];
// M18: a fillRect-hívások is rögzítve (ISBN-vonalkód vonalai + fehér doboz)
const fillRectCalls: { x: number; y: number; w: number; h: number }[] = [];
const fakeCtx: any = {
    canvas: null,
    font: '', fillStyle: '', textAlign: '', textBaseline: '',
    save() {}, restore() {},
    fillRect(x: number, y: number, w: number, h: number) { fillRectCalls.push({ x, y, w, h }); },
    drawImage() {},
    translate() {}, rotate() {},
    measureText: (t: string) => ({ width: (t || '').length * 10 }),
    fillText: (t: string) => { drawnTexts.push(t); },
};
(w.HTMLCanvasElement.prototype as any).getContext = () => fakeCtx;
(w.HTMLCanvasElement.prototype as any).toDataURL = () =>
    'data:image/jpeg;base64,ZmFrZWNvdmVyanBlZw==';

// saveFile-elkapás: a Blob a memóriában marad.
let capturedBlob: any = null;
const URLAny = (globalThis as any).URL;
URLAny.createObjectURL = (b: any) => { capturedBlob = b; return 'blob:test'; };
URLAny.revokeObjectURL = () => {};

const { generateEPUB } = await import('../services/ebookExport');
const JSZip = (await import('jszip')).default;

// ── Tesztfixtúra: 2 fejezet + borító-beállítások (cím/szerző/blurb) ─────────
const TEST_PROJECT: any = {
    id: 'test-ebook-cover',
    title: 'Égetett Borító Teszt',
    author: 'Teszt Író',
    note: '', blurb: '',
    content: '<h1>Első fejezet</h1><p>Első bekezdés.</p><h1>Második fejezet</h1><p>Záró bekezdés.</p>',
    scenes: [],
    lastModified: 1730000000000,
    bookSettings: {
        size: 'a5',
        coverTitle: 'Égetett Borító Teszt',
        coverAuthor: 'Teszt Író',
        coverBlurb: 'Ez a hátsó borító szövege a könyv hátuljára ég.',
        spineColor: '#334155',
        frontTitleConfig: { x: 10, y: 15, width: 80, rotation: 0, color: '#FFFFFF', fontFamily: 'Merriweather', fontSize: 12, textAlign: 'center', isBold: true, isItalic: false },
        frontAuthorConfig: { x: 10, y: 75, width: 80, rotation: 0, color: '#FFFFFF', fontFamily: 'Inter', fontSize: 6, textAlign: 'center', isBold: false, isItalic: false },
        backBlurbConfig: { x: 10, y: 50, width: 80, rotation: 0, color: '#000000', fontFamily: 'Inter', fontSize: 5, textAlign: 'left', isBold: false, isItalic: false },
    },
};

async function generateEpubZip(opts: any = {}) {
    capturedBlob = null;
    drawnTexts.length = 0;
    fillRectCalls.length = 0;
    await generateEPUB(TEST_PROJECT, opts);
    expect(capturedBlob).not.toBeNull();
    const buf = Buffer.from(await capturedBlob.arrayBuffer());
    return { buf, zip: await JSZip.loadAsync(buf) };
}

/** A spine itemref-id sorrendje a content.opf-ből. */
async function spineOrder(zip: any): Promise<string[]> {
    const opf = await zip.file('OEBPS/content.opf')!.async('string');
    const spine = opf.split('<spine')[1] || '';
    return [...spine.matchAll(/idref="([^"]+)"/g)].map(m => m[1]);
}

describe('E6/M15 égetett borítószöveg + hátsó borító (EPUB)', () => {
    test('COVER-1: a cím ÉS a szerző rárajzolódik az előlapra (fillText)', async () => {
        const { zip } = await generateEpubZip({ includeCover: true });
        // A cím és a szerző is megjelenik a rögzített fillText-hívásokban
        expect(drawnTexts.some(t => t.includes('Égetett Borító Teszt'))).toBe(true);
        expect(drawnTexts.some(t => t.includes('Teszt Író'))).toBe(true);
        // Az előlap-oldal a csomagban van
        expect(zip.file('OEBPS/cover.xhtml')).not.toBeNull();
        expect(zip.file('OEBPS/images/cover.jpg')).not.toBeNull();
    });

    test('COVER-2: hátlap afterFront — blurb ég + spine: előlap → HÁTLAP → fejezetek', async () => {
        const { zip } = await generateEpubZip({ includeCover: true, includeCoverBack: true, backCoverPosition: 'afterFront' });
        // A blurb szöveg rárajzolódott a hátlapra
        expect(drawnTexts.some(t => t.includes('hátsó borító szövege'))).toBe(true);
        // Spine-sorrend: cover-page → backcover-page → ch1, ch2
        const order = await spineOrder(zip);
        const coverIdx = order.indexOf('cover-page');
        const backIdx = order.indexOf('backcover-page');
        const ch1Idx = order.indexOf('ch1');
        expect(coverIdx).toBeGreaterThanOrEqual(0);
        expect(backIdx).toBeGreaterThan(coverIdx);
        expect(ch1Idx).toBeGreaterThan(backIdx);
        // A hátlap XHTML + kép is a csomagban van
        expect(zip.file('OEBPS/backcover.xhtml')).not.toBeNull();
        expect(zip.file('OEBPS/images/backcover.jpg')).not.toBeNull();
    });

    test('COVER-3: hátlap atEnd — a backcover-page a spine LEGVÉGÉN áll', async () => {
        const { zip } = await generateEpubZip({ includeCover: true, includeCoverBack: true, backCoverPosition: 'atEnd' });
        const order = await spineOrder(zip);
        expect(order[order.length - 1]).toBe('backcover-page');
        // És a fejezetek előbb jönnek
        expect(order.indexOf('ch1')).toBeLessThan(order.indexOf('backcover-page'));
    });

    test('COVER-4: manifest-teljesség — minden borító-item deklarált és létező href-ű', async () => {
        const { zip } = await generateEpubZip({ includeCover: true, includeCoverBack: true, backCoverPosition: 'atEnd' });
        const opf = await zip.file('OEBPS/content.opf')!.async('string');
        expect(opf).toContain('id="cover-image"');
        expect(opf).toContain('id="backcover-image"');
        expect(opf).toContain('id="backcover-page"');
        // Minden manifest-href létezik a zip-ben (nincs törött hivatkozás)
        const hrefs = [...opf.matchAll(/href="([^"]+)"/g)].map(m => m[1]).filter(h => h !== '');
        for (const href of hrefs) {
            expect(zip.file(`OEBPS/${href}`)).not.toBeNull();
        }
    });

    test('COVER-5: hátlap NÉLKÜL (alap) — nincs backcover a csomagban', async () => {
        const { zip } = await generateEpubZip({ includeCover: true });
        expect(zip.file('OEBPS/backcover.xhtml')).toBeNull();
        expect(zip.file('OEBPS/images/backcover.jpg')).toBeNull();
        const opf = await zip.file('OEBPS/content.opf')!.async('string');
        expect(opf).not.toContain('backcover');
    });

    test('COVER-6 (E6b): <font color> szinezés → XHTML5-kompatibilis <span style>', async () => {
        const saved = TEST_PROJECT.content;
        TEST_PROJECT.content = '<h1>Fejezet</h1><p>Szines <font color="#ff0000">piros</font> és <font color=\'#32cd32\'>zöld</font> szöveg.</p>';
        try {
            const { zip } = await generateEpubZip({ includeCover: false });
            const ch1 = await zip.file('OEBPS/chapter1.xhtml')!.async('string');
            // Nincs <font> a fejezetfájlban...
            expect(ch1).not.toContain('<font');
            // ...de a szín megmarad span style-ban
            expect(ch1).toContain('color: #ff0000');
            expect(ch1).toContain('color: #32cd32');
            expect(ch1).toContain('piros');
            expect(ch1).toContain('zöld');
        } finally {
            TEST_PROJECT.content = saved;
        }
    });

    test('COVER-7 (M17): a „Borító" és „Hátsó borító" a TOC-ban is szerepel (nav + NCX)', async () => {
        const { zip } = await generateEpubZip({ includeCover: true, includeCoverBack: true, backCoverPosition: 'atEnd' });
        // nav.xhtml (EPUB3 navigáció — a Sigil TOC-nézete)
        const nav = await zip.file('OEBPS/nav.xhtml')!.async('string');
        expect(nav).toContain('href="cover.xhtml"');
        expect(nav).toContain('Borító');
        expect(nav).toContain('href="backcover.xhtml"');
        expect(nav).toContain('Hátsó borító');
        // toc.ncx (EPUB2 kompatibilis jegyzék)
        const ncx = await zip.file('OEBPS/toc.ncx')!.async('string');
        expect(ncx).toContain('src="cover.xhtml"');
        expect(ncx).toContain('src="backcover.xhtml"');
        // A playOrder szekvenciális (1..N, nincs ugrás)
        const orders = [...ncx.matchAll(/playOrder="(\d+)"/g)].map(m => parseInt(m[1]));
        expect(orders.length).toBeGreaterThanOrEqual(4); // borító + 2 fejezet + hátlap
        orders.forEach((o, i) => expect(o).toBe(i + 1));
    });

    test('COVER-8 (M17): afterFront pozíciónál a TOC sorrendje is borító → hátlap → fejezetek', async () => {
        const { zip } = await generateEpubZip({ includeCover: true, includeCoverBack: true, backCoverPosition: 'afterFront' });
        const nav = await zip.file('OEBPS/nav.xhtml')!.async('string');
        const hrefs = [...nav.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
        const coverIdx = hrefs.indexOf('cover.xhtml');
        const backIdx = hrefs.indexOf('backcover.xhtml');
        const ch1Idx = hrefs.indexOf('chapter1.xhtml');
        expect(coverIdx).toBeGreaterThanOrEqual(0);
        expect(backIdx).toBeGreaterThan(coverIdx);
        expect(ch1Idx).toBeGreaterThan(backIdx);
    });

    // ── M18 (2026-11-14): ISBN-VONALKÓD a borítókon ──────────────────
    // A felhasználó kérése: „az se lenne baj ha az isbn kódot is
    // ráégetné, amennyiben van generálva". A vonalkód a configból
    // (bookSettings.isbn + showBarcodeOn + pozíciók) jön.

    test('COVER-9 (M18): ISBN-vonalkód ráégetése a HÁTLAPRA (back mód)', async () => {
        const saved = { ...TEST_PROJECT.bookSettings };
        TEST_PROJECT.bookSettings.isbn = '9789631234567';
        TEST_PROJECT.bookSettings.showBarcodeOn = 'back';
        TEST_PROJECT.bookSettings.barcodePositionBack = { x: 20, y: 280 };
        TEST_PROJECT.bookSettings.barcodePositionFront = { x: 20, y: 280 };
        TEST_PROJECT.bookSettings.barcodeScale = 1;
        try {
            const { zip } = await generateEpubZip({ includeCover: true, includeCoverBack: true, backCoverPosition: 'atEnd' });
            // Az ISBN-formázott szöveg rárajzolódott (a vonalkód felirata)
            expect(drawnTexts.some(t => t.includes('ISBN 978-9-63123-456-7'))).toBe(true);
            // A vonalkód VONALAI: EAN-13-nál sok keskeny fekete fillRect
            // (a fehér doboz + őrszemák + számjegykódok) — a hátlapon
            // mindenképp több tucat rect kell
            expect(fillRectCalls.length).toBeGreaterThan(20);
            // A hátlap a csomagban van
            expect(zip.file('OEBPS/images/backcover.jpg')).not.toBeNull();
        } finally {
            TEST_PROJECT.bookSettings = saved;
        }
    });

    test('COVER-10 (M18): front/both módban az ELŐLAPRA is ráéget', async () => {
        const saved = { ...TEST_PROJECT.bookSettings };
        TEST_PROJECT.bookSettings.isbn = '9789631234567';
        TEST_PROJECT.bookSettings.showBarcodeOn = 'both';
        TEST_PROJECT.bookSettings.barcodePositionBack = { x: 20, y: 280 };
        TEST_PROJECT.bookSettings.barcodePositionFront = { x: 20, y: 280 };
        TEST_PROJECT.bookSettings.barcodeScale = 1;
        try {
            await generateEpubZip({ includeCover: true, includeCoverBack: true, backCoverPosition: 'atEnd' });
            // KÉTSZER rajzolódik vonalkód: előlapra és hátlapra is
            const isbnLabels = drawnTexts.filter(t => t.startsWith('ISBN 978'));
            expect(isbnLabels.length).toBe(2);
        } finally {
            TEST_PROJECT.bookSettings = saved;
        }
    });

    test('COVER-11 (M18): ISBN NÉLKÜL vagy none módban NEM rajzol vonalkódot', async () => {
        const saved = { ...TEST_PROJECT.bookSettings };
        // None mód 13 számjegyű ISBN-nél — nem rajzol
        TEST_PROJECT.bookSettings.isbn = '9789631234567';
        TEST_PROJECT.bookSettings.showBarcodeOn = 'none';
        try {
            await generateEpubZip({ includeCover: true, includeCoverBack: true });
            expect(drawnTexts.some(t => t.startsWith('ISBN '))).toBe(false);
            // Rövid/érvénytelen ISBN — szintén nem rajzol
            TEST_PROJECT.bookSettings.isbn = '978';
            TEST_PROJECT.bookSettings.showBarcodeOn = 'back';
            await generateEpubZip({ includeCover: true, includeCoverBack: true });
            expect(drawnTexts.some(t => t.startsWith('ISBN '))).toBe(false);
        } finally {
            TEST_PROJECT.bookSettings = saved;
        }
    });

    test('COVER-12 (M18): az ISBN-beállítások a bookSettings-be perzisztálódnak (típusok)', async () => {
        // A BookConfiguration kiegészült a mezőkkel — tsc ellenőrzi a típust,
        // itt a meglétet és az értékeket ellenőrizzük a generálás után.
        const saved = { ...TEST_PROJECT.bookSettings };
        TEST_PROJECT.bookSettings.isbn = '9789631234567';
        TEST_PROJECT.bookSettings.showBarcodeOn = 'back';
        TEST_PROJECT.bookSettings.barcodePositionBack = { x: 30, y: 300 };
        TEST_PROJECT.bookSettings.barcodeScale = 1.5;
        try {
            const { zip } = await generateEpubZip({ includeCover: true, includeCoverBack: true });
            // A beállítás nem okoz hibát és a borítók a csomagban vannak
            expect(zip.file('OEBPS/cover.xhtml')).not.toBeNull();
            expect(zip.file('OEBPS/backcover.xhtml')).not.toBeNull();
            expect(drawnTexts.some(t => t.includes('ISBN 978-9-63123-456-7'))).toBe(true);
        } finally {
            TEST_PROJECT.bookSettings = saved;
        }
    });

    test('COVER-13 (M18-javítás): barcodePosition NÉLKÜL is rajzol (default {20,280}) és a doboz befér a canvasba', async () => {
        const saved = { ...TEST_PROJECT.bookSettings };
        TEST_PROJECT.bookSettings.isbn = '9789631234567';
        TEST_PROJECT.bookSettings.showBarcodeOn = 'back';
        // SZÁNDÉKOSAN NINCS barcodePositionBack beállítva — a BookBinderCover
        // csak húzáskor perzisztálja; a rajzolónak defaulttal kell dolgoznia
        // (a felhasználói hibajelzés: „vonalkód nem volt az exportban").
        delete TEST_PROJECT.bookSettings.barcodePositionBack;
        try {
            const { zip } = await generateEpubZip({ includeCover: true, includeCoverBack: true });
            expect(drawnTexts.some(t => t.startsWith('ISBN 978'))).toBe(true);
            // A fehér doboz (első nagyméretű rect) befér az A5-ös canvasba
            // (1119×1587): dupla skálázásnál 2188px volt — azt regresszióként zárjuk ki
            const box = fillRectCalls.find(r => r.w > 300 && r.w < 1200);
            expect(box).toBeDefined();
            expect(box!.w).toBeLessThan(1200);
            expect(box!.x + box!.w).toBeLessThanOrEqual(1200);
        } finally {
            TEST_PROJECT.bookSettings = saved;
        }
    });
});
