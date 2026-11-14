/**
 * tests/appleBooksExport.test.ts — E6/M15 regressziós teszt: az Apple Books
 * (fixált EPUB3) csomag MANIFEST-teljessége.
 *
 * A felhasználó hibajelzése (2026-11-14): „Az apple epub tartalma nem jelenik
 * meg, csak html fejléceket látok" (Sigilben). A gyökérok: az OPF manifest
 * CSAK a pageN.xhtml fájlokat sorolta fel — a bennük hivatkozott
 * images/pageN.jpg lapképek HIÁNYZTAK belőle. A szigorú olvasók (Apple
 * Books, EPUBCheck, részben Sigil) a manifestben nem deklarált
 * erőforrást nem töltenek be → „csak html fejlécek" látszottak.
 *
 * Az EPUB spec szerint a manifestben a publikáció ÖSSZES hivatkozott
 * erőforrásának szerepelnie kell. Ez a teszt éppen ezt ellenőrzi.
 *
 * jsdom-ban a tördelőmotor (executeLayout) és a html2canvas nem futtatható,
 * ezért a teszt a STRUKTÚRÁT ellenőrzi: az export fut (hibátlanul végig),
 * és a keletkező csomag minden XHTML-jében hivatkozott kép manifestben
 * deklarált. A captureNode-ot stuboljuk, hogy valódi lapképet adjon.
 */

import { test, expect, describe } from 'bun:test';
import { JSDOM } from 'jsdom';

// ── jsdom globálok (MINDEN import ELŐTT) ──────────────────────────────────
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

// ── FAKE canvas (a borítórajzoló számára) ─────────────────────────────────
const fakeCtx: any = {
    font: '', fillStyle: '', textAlign: '', textBaseline: '',
    save() {}, restore() {}, fillRect() {}, drawImage() {},
    translate() {}, rotate() {},
    measureText: (t: string) => ({ width: (t || '').length * 10 }),
    fillText() {},
};
(w.HTMLCanvasElement.prototype as any).getContext = () => fakeCtx;
(w.HTMLCanvasElement.prototype as any).toDataURL = () =>
    'data:image/jpeg;base64,ZmFrZWNvdmVyanBlZw==';

// ── FAKE Image: jsdom-ban a képbetöltés SOSEM hív onload-ot → a PNG→JPEG ──
// konverzió végtelen várakozása timeoutot adna. A fake azonnal onload-ol.
class FakeImage {
    width = 100; height = 100; naturalWidth = 100; naturalHeight = 100;
    crossOrigin: string | null = null;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    private _src = '';
    set src(v: string) {
        this._src = v;
        if (this.onload) queueMicrotask(() => this.onload!());
    }
    get src() { return this._src; }
}
(globalThis as any).Image = FakeImage;
w.Image = FakeImage;

// saveFile-elkapás
let capturedBlob: any = null;
const URLAny = (globalThis as any).URL;
URLAny.createObjectURL = (b: any) => { capturedBlob = b; return 'blob:test'; };
URLAny.revokeObjectURL = () => {};

// ── captureService STUB: a tördelést és a lefotózást bypassoljuk ──────────
// (jsdom-ban az executeLayout + html2canvas nem futtatható; a struktúra-
//  ellenőrzéshez elég, ha minden oldal ugyanazt a fake JPEG-et kapja.
//  A bun ES-modul exportjai fagyasztottak — mock.module-dal cseréljük,
//  MIELŐTT bármely exportáló modul betöltődne.)
const { mock } = await import('bun:test');
mock.module('../services/captureService', () => ({
    buildPageNode: () => w.document.createElement('div'),
    captureNode: async () => 'data:image/png;base64,ZmFrZXBhZ2Vwbmc=',
    collectHeadingPages: () => [],
    collectHyphenationPoints: () => [],
    buildTocPageNode: () => w.document.createElement('div'),
}));
mock.module('../components/editor/EditorLayoutEngine', () => ({
    executeLayout: async () => { },
    roundLayoutDimensions: (d: any) => d,
    GAP_SIZE: 80,
}));

const { generateAppleBooksEPUB } = await import('../services/appleBooksExport');
const JSZip = (await import('jszip')).default;

const TEST_PROJECT: any = {
    id: 'test-apple-books',
    title: 'Apple Struktúra Teszt',
    author: 'Teszt Író',
    note: '', blurb: '',
    content: '<h1>Fejezet</h1><p>Bekezdés.</p>',
    scenes: [],
    lastModified: 1730000000000,
    bookSettings: {
        size: 'a5',
        coverTitle: 'Apple Struktúra Teszt',
        coverAuthor: 'Teszt Író',
        coverBlurb: 'Hátsó borító szöveg.',
        spineColor: '#334155',
        frontTitleConfig: { x: 10, y: 15, width: 80, rotation: 0, color: '#FFFFFF', fontFamily: 'Merriweather', fontSize: 12, textAlign: 'center', isBold: true, isItalic: false },
        frontAuthorConfig: { x: 10, y: 75, width: 80, rotation: 0, color: '#FFFFFF', fontFamily: 'Inter', fontSize: 6, textAlign: 'center', isBold: false, isItalic: false },
        backBlurbConfig: { x: 10, y: 50, width: 80, rotation: 0, color: '#000000', fontFamily: 'Inter', fontSize: 5, textAlign: 'left', isBold: false, isItalic: false },
    },
};

describe('E6/M15 Apple Books (fixált EPUB3) manifest-teljesség', () => {
    test('APPLE-1: minden XHTML-ben hivatkozott kép deklarálva van a manifestben', async () => {
        capturedBlob = null;
        await generateAppleBooksEPUB(TEST_PROJECT, { includeCover: true, includeCoverBack: true, backCoverPosition: 'atEnd' });
        expect(capturedBlob).not.toBeNull();
        const buf = Buffer.from(await capturedBlob.arrayBuffer());
        const zip = await JSZip.loadAsync(buf);

        const opf = await zip.file('OEBPS/content.opf')!.async('string');
        // A manifest-ben deklarált hrefek halmaza
        const manifestHrefs = new Set(
            [...opf.matchAll(/<item [^>]*href="([^"]+)"/g)].map(m => m[1])
        );

        // Minden XHTML fájlban hivatkozott kép ellenőrzése
        const xhtmlFiles = Object.keys(zip.files).filter(f => f.startsWith('OEBPS/') && f.endsWith('.xhtml') && !f.endsWith('nav.xhtml'));
        expect(xhtmlFiles.length).toBeGreaterThan(0);
        for (const xf of xhtmlFiles) {
            const content = await zip.file(xf)!.async('string');
            const refs = [...content.matchAll(/src="(images\/[^"]+)"/g)].map(m => m[1]);
            for (const ref of refs) {
                // A hivatkozott kép legyen deklarálva a manifestben
                expect(manifestHrefs.has(ref)).toBe(true);
                // És tényleg létezzen a zip-ben
                expect(zip.file(`OEBPS/${ref}`)).not.toBeNull();
            }
        }

        // A lapképek ténylegesen megvannak (nem csak a xhtml-ek)
        const imageCount = Object.keys(zip.files).filter(f => f.startsWith('OEBPS/images/') && f.endsWith('.jpg')).length;
        expect(imageCount).toBeGreaterThan(0);
        // A manifestben is legalább ennyi jpeg-item van
        const jpegItems = [...opf.matchAll(/media-type="image\/jpeg"/g)].length;
        expect(jpegItems).toBeGreaterThanOrEqual(imageCount);
    });

    test('APPLE-2: hátsó borító lapként jelenik meg (afterFront = az előlap után)', async () => {
        capturedBlob = null;
        await generateAppleBooksEPUB(TEST_PROJECT, { includeCover: true, includeCoverBack: true, backCoverPosition: 'afterFront' });
        expect(capturedBlob).not.toBeNull();
        const buf = Buffer.from(await capturedBlob.arrayBuffer());
        const zip = await JSZip.loadAsync(buf);

        const opf = await zip.file('OEBPS/content.opf')!.async('string');
        const spine = opf.split('<spine')[1] || '';
        const order = [...spine.matchAll(/idref="([^"]+)"/g)].map(m => m[1]);
        // page0 = előlap, page1 = hátlap (afterFront) → p1 közvetlenül p0 után
        expect(order[0]).toBe('p0');
        expect(order[1]).toBe('p1');
        // És a nav.xhtml-ben a „Hátsó borító" címke is megvan
        const nav = await zip.file('OEBPS/nav.xhtml')!.async('string');
        expect(nav).toContain('Hátsó borító');
    });

    test('APPLE-3: hátsó borító atEnd — az utolsó spine-item', async () => {
        capturedBlob = null;
        await generateAppleBooksEPUB(TEST_PROJECT, { includeCover: true, includeCoverBack: true, backCoverPosition: 'atEnd' });
        const buf = Buffer.from(await capturedBlob.arrayBuffer());
        const zip = await JSZip.loadAsync(buf);
        const opf = await zip.file('OEBPS/content.opf')!.async('string');
        const spine = opf.split('<spine')[1] || '';
        const order = [...spine.matchAll(/idref="([^"]+)"/g)].map(m => m[1]);
        // Az utolsó elem a hátsó borító (page0=előlap, page1=tartalom, page2=hátlap)
        const opfPages = Object.keys(zip.files).filter(f => f.startsWith('OEBPS/page') && f.endsWith('.xhtml'));
        expect(order.length).toBe(opfPages.length);
        expect(order[order.length - 1]).not.toBe('p0');
    });
});
