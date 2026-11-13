/**
 * tests/multiImport.test.ts — M14: strukturális regressziós tesztek az új
 * IMPORT-formátumokra (RTF richtext, ODT, EPUB, régi .doc/.wps).
 * A bun natív tesztfuttatója futtatja: bun test
 *
 * A bun futtatókörnyezetben nincs DOM — a jsdom-injektálás a tesztmodul
 * tetején történik, MIELŐTT a services/import dinamikus importjai
 * betöltődnének (az ebookExport-teszt mintája).
 *
 * Lefedett regressziók:
 *  RTF-1   looksLikeRtf előellenőrzés
 *  RTF-2   félkövér/dőlt/aláhúzott formázás HTML-re képződik
 *  RTF-3   \uN unicode escape + \ucN fallback-karakter kihagyás
 *  RTF-4   \'hh CP1250 (magyar ő/ű) dekódolás
 *  RTF-5   \par bekezdés + \qc igazítás + \outlinelevel címsor
 *  RTF-6   fonttbl/colortbl/stylesheet célterület szövege NEM szivárog ki
 *  RTF-7   \* jelzésű (optional destination) csoport kihagyása
 *  ODT-1   minimális ODT csomag → fejezet + bekezdés + félkövér span
 *  ODT-2   cím/szerző a meta.xml-ből; alap betűtípus a styles.xml-ből
 *  ODT-3   kép beágyazása data-URL-ként a Pictures/ mappából
 *  EPUB-1  minimális EPUB → cím/szerző + 2 fejezet sorrendben
 *  EPUB-2  img src átírása data-URL-re; script eltávolítása; borító kinyerés
 *  DOC-1   sniffLegacyFormat: PK → docx, {\rtf → rtf, OLE2 → ole2
 *  DOC-2   heurisztikus szövegkinyerés: UTF-16LE futamok + 0x0D bekezdés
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
(globalThis as any).NodeFilter = w.NodeFilter;
(globalThis as any).Element = w.Element;
(globalThis as any).Text = w.Text;
(globalThis as any).Image = w.Image;
(globalThis as any).navigator = w.navigator;
(globalThis as any).localStorage = w.localStorage;

// Dinamikus importok — CSAK a globálok beállítása UTÁN
const { rtfToHtml, looksLikeRtf } = await import('../services/import/rtfParser');
const { importOdt } = await import('../services/import/odtImport');
const { importEpub } = await import('../services/import/epubImport');
const { sniffLegacyFormat, extractTextFromBinaryDoc } = await import('../services/import/legacyDocImport');
const JSZip = (await import('jszip')).default;

// ═════════════════════════════════════════════════════════════════════════
// RTF TESZTEK
// ═════════════════════════════════════════════════════════════════════════
describe('M14 RTF-olvasó (rtfParser)', () => {
    test('RTF-1: looksLikeRtf előellenőrzés', () => {
        expect(looksLikeRtf('{\\rtf1\\ansi\\deff0 {...}')).toBe(true);
        expect(looksLikeRtf('Ez csak sima szöveg, nem RTF.')).toBe(false);
        expect(looksLikeRtf('  {\\rtf1 ...}')).toBe(true);
    });

    test('RTF-2: félkövér/dőlt/aláhúzott formázás', () => {
        const rtf = '{\\rtf1\\ansi{\\fonttbl{\\f0 Times New Roman;}}\\fs24 \\b Félkövér\\b0  és \\i dőlt\\i0  meg \\ul aláhúzott\\ulnone .\\par}';
        const { html, warnings } = rtfToHtml(rtf);
        expect(warnings.length).toBe(0);
        expect(html).toContain('<b>Félkövér</b>');
        expect(html).toContain('<i>dőlt</i>');
        expect(html).toContain('<u>aláhúzott</u>');
        expect(html).toContain('<p>');
    });

    test('RTF-3: \\uN unicode escape + fallback kihagyás', () => {
        // \uN decimális kódpont: \u337 = U+0151 (ő), \u369 = U+0171 (ű);
        // a '?' fallback karaktert el kell nyelni
        const rtf = '{\\rtf1\\ansicpg1250\\uc1 sz\\u337?r\\u369?z\\par}';
        const { html } = rtfToHtml(rtf);
        expect(html).toContain('szőrűz'); // nem 'szőr?űz'!
    });

    test('RTF-3b: LibreOffice \\uN hexa-fallback (élőben talált regresszió)', () => {
        // A LibreOffice a \\uN után HEXA-fallbacket ír: "\\u243\'f3" — a
        // hexa számjegyek (f3) NEM szivároghatnak ki szövegként!
        // (az élő konvertált fájlban: "Kr\\u243\'f3m" = "Króm")
        const rtf = '{\\rtf1\\ansi\\ansicpg1250 Kr\\u243\\\'f3m Cs\\u337\\\'3fd\\u246\\\'f6r\\par}';
        const { html } = rtfToHtml(rtf);
        expect(html).toContain('Króm');
        expect(html).toContain('Csődör');
        expect(html).not.toContain('f3');
        expect(html).not.toContain('3f');
    });

    test('RTF-4: CP1250 hex escape (magyar ő/ű)', () => {
        // ő = 0xF5, ű = 0xFB a CP1250/Latin-1-ben
        const rtf = "{\\rtf1\\ansicpg1250 k\\'f5t\\'e1l\\'f5 \\'e9s \\\'fbz\\'e9r\\par}";
        const { html } = rtfToHtml(rtf);
        // CP1250: 0xF5=ő, 0xE1=á, 0xE9=é, 0xFB=ű → "kőtálő és űzér"
        expect(html).toContain('kőtálő');
        expect(html).toContain('űzér');
    });

    test('RTF-5: bekezdés, igazítás, címsor (outlinelevel)', () => {
        const rtf = "{\\rtf1\\ansi\\fs24{\\outlinelevel0\\qc F\\u337?c\\u237?m\\par}{\\outlinelevel0\\ql \\u225?rta: Szerz\\u337?\\par}Egyszer\\u369? bekezd\\'e9s.\\par}";
        const { html } = rtfToHtml(rtf);
        expect(html).toContain('<h1');
        expect(html).toContain('text-align: center');
        // \u337=ő, \u237=í → "Főcím" (kis c-vel!), \u225=á → "árta:"
        expect(html).toMatch(/<h1[^>]*>.*Főcím.*<\/h1>/s);
        expect(html).toContain('<p>Egyszer');
    });

    test('RTF-6: fonttbl/colortbl/stylesheet szövege nem szivárog ki', () => {
        // \u246 = U+00F6 (ö) decimálisan — "Teszt Könyv"; \u337 = ő
        const rtf = '{\\rtf1{\\fonttbl{\\f0 Arial;}{\\f1 Courier New;}}{\\colortbl;\\red255\\green0\\blue0;}{\\stylesheet{\\s1\\b \\heading1;}}{\\info{\\title Teszt K\\u246?nyv}{\\author Teszt Szerz\\u337?}}Sz\\u337?veg.\\par}';
        const { html, title, author } = rtfToHtml(rtf);
        expect(html).toContain('Sz');
        expect(html).not.toContain('Arial');      // fonttbl név ne legyen a szövegben
        expect(html).not.toContain('Courier');
        expect(html).not.toContain('heading1');   // stylesheet név se
        expect(html).not.toContain('Teszt Könyv'); // info sem
        expect(title).toBe('Teszt Könyv');         // …hanem a title mezőben
        expect(author).toBe('Teszt Szerző');
    });

    test('RTF-7: \\* optional destination kihagyása', () => {
        const rtf = "{\\rtf1 El\\u337?tt{\\*\\generator Word 97}Ut\\'e1na\\par}";
        const { html } = rtfToHtml(rtf);
        expect(html).toContain('Előtt');
        expect(html).toContain('Utána');
        expect(html).not.toContain('Word 97');
    });

    test('RTF-8: PNG-kép hexadecimális beágyazása data-URL-ként', () => {
        // 1x1 piros PNG hexadecimálisan
        const pngHex = '89504e470d0a1a0a0000000d494844520000000100000001080200000090775' +
            '3de0000000c4944415408d763f8cfc000000301010018dd8db00000000049454e44ae426082';
        const rtf = `{\\rtf1{\\pict\\pngblip ${pngHex}}K\\'e9p ut\\'e1n.\\par}`;
        const { html } = rtfToHtml(rtf);
        expect(html).toContain('<img src="data:image/png;base64,');
        expect(html).toContain('Kép után');
    });
});

// ═════════════════════════════════════════════════════════════════════════
// ODT TESZTEK
// ═════════════════════════════════════════════════════════════════════════
describe('M14 ODT-olvasó (odtImport)', () => {
    // Minimális 1x1 piros PNG (base64) a képteszthez
    const tinyPngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    const buildOdt = async (): Promise<ArrayBuffer> => {
        const zip = new JSZip();
        zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });
        zip.file('content.xml', `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
  xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"
  xmlns:xlink="http://www.w3.org/1999/xlink" office:version="1.2">
<office:automatic-styles>
  <style:style style:name="T1" style:family="text">
    <style:text-properties fo:font-weight="bold"/>
  </style:style>
  <style:style style:name="P2" style:family="paragraph">
    <style:paragraph-properties fo:text-align="center"/>
  </style:style>
</office:automatic-styles>
<office:body><office:text>
  <text:h text:outline-level="1">Első fejezet</text:h>
  <text:p>Ez egy <text:span text:style-name="T1">félkövér</text:span> szövegrész.</text:p>
  <text:p text:style-name="P2">Középre igazított bekezdés.</text:p>
  <text:p><draw:frame><draw:image xlink:href="Pictures/10000000000000000000000000000001.png"/></draw:frame></text:p>
  <text:soft-page-break/>
  <text:p>Vége.</text:p>
</office:text></office:body>
</office:document-content>`);
        zip.file('meta.xml', `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.2">
<office:meta><dc:title>Teszt ODT Könyv</dc:title><dc:creator>ODT Szerző</dc:creator></office:meta>
</office:document-meta>`);
        zip.file('styles.xml', `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
<office:styles>
  <style:default-style style:family="paragraph">
    <style:text-properties style:font-name="Liberation Serif" fo:font-size="12pt"/>
  </style:default-style>
</office:styles>
</office:document-styles>`);
        zip.folder('Pictures')?.file('10000000000000000000000000000001.png', tinyPngBase64, { base64: true });
        zip.folder('META-INF')?.file('manifest.xml', `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
<manifest:file-entry manifest:media-type="application/vnd.oasis.opendocument.text" manifest:full-path="/"/>
</manifest:manifest>`);
        return await zip.generateAsync({ type: 'arraybuffer' });
    };

    test('ODT-1: fejezet + bekezdés + félkövér span + igazítás', async () => {
        const buf = await buildOdt();
        const result = await importOdt(buf);
        expect(result.content).toContain('<h1>Első fejezet</h1>');
        expect(result.content).toContain('<b>félkövér</b>');
        expect(result.content).toContain('text-align: center');
        expect(result.content).toContain('Vége.');
    });

    test('ODT-2: cím/szerző a meta.xml-ből + alap betűtípus', async () => {
        const buf = await buildOdt();
        const result = await importOdt(buf);
        expect(result.title).toBe('Teszt ODT Könyv');
        expect(result.author).toBe('ODT Szerző');
        expect(result.defaultFontFamily).toBe('Liberation Serif');
        expect(result.defaultFontSize).toBe(12);
    });

    test('ODT-3: kép beágyazása data-URL-ként', async () => {
        const buf = await buildOdt();
        const result = await importOdt(buf);
        expect(result.content).toContain('<img src="data:image/png;base64,');
    });
});

// ═════════════════════════════════════════════════════════════════════════
// EPUB TESZTEK
// ═════════════════════════════════════════════════════════════════════════
describe('M14 EPUB-olvasó (epubImport)', () => {
    // 1x1 px PNG bájtjai — a fájlok .jpg néven ülnek a csomagban, így a
    // mimeFromName() image/jpeg MIME-t ad (a tényleges bájttartalom a
    // strukturális teszt szempontjából közömbös; az előző jpeg-base64
    // string hossza mod 4 = 1 volt — a JSZip dekódolója elutasította)
    const tinyJpegBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    const buildEpub = async (): Promise<ArrayBuffer> => {
        const zip = new JSZip();
        zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
        zip.file('META-INF/container.xml', `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`);
        zip.file('OEBPS/content.opf', `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">urn:uuid:12345678-1234-1234-1234-123456789abc</dc:identifier>
<dc:title>Teszt EPUB Könyv</dc:title>
<dc:creator>EPUB Szerző</dc:creator>
</metadata>
<manifest>
<item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
<item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
<item id="img1" href="images/pic.jpg" media-type="image/jpeg"/>
<item id="cover" href="images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>
</manifest>
<spine><itemref idref="ch1"/><itemref idref="ch2"/></spine>
</package>`);
        zip.file('OEBPS/ch1.xhtml', `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>1</title></head>
<body><h1>Első fejezet</h1><p>Kép: <img src="images/pic.jpg"/></p>
<script>alert('rosszindulatú');</script></body></html>`);
        zip.file('OEBPS/ch2.xhtml', `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>2</title></head>
<body><h1>Második fejezet</h1><p><b>Végi</b> szöveg.</p></body></html>`);
        zip.folder('OEBPS/images')?.file('pic.jpg', tinyJpegBase64, { base64: true });
        zip.folder('OEBPS/images')?.file('cover.jpg', tinyJpegBase64, { base64: true });
        return await zip.generateAsync({ type: 'arraybuffer' });
    };

    test('EPUB-1: cím/szerző + fejezetek spine-sorrendben', async () => {
        const buf = await buildEpub();
        const result = await importEpub(buf);
        expect(result.title).toBe('Teszt EPUB Könyv');
        expect(result.author).toBe('EPUB Szerző');
        expect(result.content).toContain('Első fejezet');
        expect(result.content).toContain('Második fejezet');
        // sorrend: ch1 a ch2 ELŐTT
        expect(result.content.indexOf('Első fejezet')).toBeLessThan(result.content.indexOf('Második fejezet'));
    });

    test('EPUB-2: kép data-URL-re, script törlése, borító kinyerése', async () => {
        const buf = await buildEpub();
        const result = await importEpub(buf);
        expect(result.content).toContain('src="data:image/jpeg;base64,');
        expect(result.content).not.toContain('<script');
        expect(result.content).toContain('<b>Végi</b>');
        expect(result.coverImageFront).toBeDefined();
        expect(result.coverImageFront!).toContain('data:image/jpeg;base64,');
    });
});

// ═════════════════════════════════════════════════════════════════════════
// RÉGI .doc/.wps TESZTEK
// ═════════════════════════════════════════════════════════════════════════
describe('M14 régi .doc/.wps import (legacyDocImport)', () => {
    test('DOC-1: mágia-bájtok felismerése', () => {
        // OLE2: D0 CF 11 E0 A1 B1 1A E1
        const ole2 = new Uint8Array([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, 0, 0, 0, 0, 0, 0, 0, 0]);
        expect(sniffLegacyFormat(ole2.buffer)).toBe('ole2');
        // PK (ZIP/DOCX)
        const pk = new Uint8Array([0x50, 0x4B, 0x03, 0x04, 0, 0, 0, 0]);
        expect(sniffLegacyFormat(pk.buffer)).toBe('docx');
        // RTF
        const rtf = new TextEncoder().encode('{\\rtf1\\ansi');
        expect(sniffLegacyFormat(rtf.buffer)).toBe('rtf');
        // HTML
        const html = new TextEncoder().encode('<!DOCTYPE html><html><body>x</body></html>');
        expect(sniffLegacyFormat(html.buffer)).toBe('html');
    });

    test('DOC-2: heurisztikus UTF-16LE kinyerés bekezdésvégekkkel', () => {
        // Két bekezdés UTF-16LE-ben, 0x0D elválasztóval + bináris szemét körülötte
        const text = 'Első bekezdés szövege.' + String.fromCharCode(0x0D) + 'Második bekezdés tartalma.';
        const encoder = new TextEncoder();
        const utf16: number[] = [];
        for (let i = 0; i < text.length; i++) {
            const cp = text.charCodeAt(i);
            utf16.push(cp & 0xFF, (cp >> 8) & 0xFF);
        }
        const bytes = new Uint8Array([
            0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, // OLE2 mágia
            0xFF, 0xFE, // BOM-szerű zaj
            ...utf16,
            0x00, 0x01, 0x02, 0x03, // bináris szemét a végén
        ]);
        const result = extractTextFromBinaryDoc(bytes.buffer);
        expect(result.html).toContain('Első bekezdés szövege.');
        expect(result.html).toContain('Második bekezdés tartalma.');
        expect(result.html).toContain('<p>');
        // a szemét ne szivárogjon ki
        expect(result.html).not.toContain('\u0001');
        // őrzött figyelmeztetés (heurisztikus kinyerés jele)
        expect(result.warnings.some(wg => wg.includes('heurisztikus'))).toBe(true);
        void encoder;
    });

    test('DOC-3: üres/beszédtelen bináris → érthető hibaüzenet', () => {
        const bytes = new Uint8Array(1024).fill(0xAB); // csak ismétlődő bájt
        const result = extractTextFromBinaryDoc(bytes.buffer);
        expect(result.html).toBe('');
        expect(result.warnings.length).toBeGreaterThan(0);
    });
});
