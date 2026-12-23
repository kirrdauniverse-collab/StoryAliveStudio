import { describe, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body></body></html>');
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).DOMParser = dom.window.DOMParser;
(globalThis as any).Node = dom.window.Node;
const { splitIntoParagraphChunks, protectImages, sanitizeFormattingHtmlForAI, protectFormattingAttributes, restoreImages, applyExplicitMediaLayoutInstruction } = await import('../services/ai/aiUtils');
describe('HTML-aware AI chunking', () => {
    test('applies explicit right alignment and full-page image sizing locally after media restoration', () => {
        const original = '<p><img alt="cover" src="data:image/png;base64,PRIVATE" style="width:240px"></p>';
        const protectedResult = protectImages(original);
        expect(protectedResult.protectedHtml).not.toContain('PRIVATE');
        expect(protectedResult.protectedHtml).not.toContain('data:image/png');
        const restored = restoreImages(protectedResult.protectedHtml, protectedResult.imageMap);
        const rightAligned = applyExplicitMediaLayoutInstruction(restored, 'Please right-align the image.');
        const rightImage = new DOMParser().parseFromString(rightAligned, 'text/html').body.querySelector('img')!;
        expect(rightImage.getAttribute('src')).toContain('data:image/png;base64,PRIVATE');
        expect(rightImage.style.marginLeft).toBe('auto');
        expect(rightImage.style.marginRight).toBe('0px');

        const fullPage = applyExplicitMediaLayoutInstruction(restored, 'Make the image full-page width.');
        const fullImage = new DOMParser().parseFromString(fullPage, 'text/html').body.querySelector('img')!;
        expect(fullImage.style.width).toBe('100%');
        expect(fullImage.style.maxWidth).toBe('100%');
        expect(fullImage.style.height).toBe('auto');
    });

    test('does not alter image layout without an explicit media-layout instruction', () => {
        const html = '<p><img src="image.png" style="width:240px"></p>';
        expect(applyExplicitMediaLayoutInstruction(html, 'Make the chapter title blue.')).toBe(html);
    });

    test('retains safe creative typography CSS such as gradients and heart-shaped clipping', () => {
        const html = '<p><span style="color:#e11d48;background-image:linear-gradient(90deg,red,pink);clip-path:polygon(50% 10%,90% 40%,50% 95%,10% 40%);display:inline-block">LOVE</span></p>';
        const sanitized = sanitizeFormattingHtmlForAI(html);
        const span = new DOMParser().parseFromString(sanitized, 'text/html').body.querySelector('span')!;
        expect(span.textContent).toBe('LOVE');
        expect(span.style.color).toBe('rgb(225, 29, 72)');
        expect(span.style.backgroundImage).toContain('linear-gradient');
        expect(span.style.clipPath).toContain('polygon');
        expect(span.style.display).toBe('inline-block');
    });
    test('splits only at complete blocks and preserves images, instruction markers and colored spans', () => {
        const paragraphs = Array.from({ length: 14 }, (_, i) =>
            `<p><span style="color:#${i.toString(16).padStart(6, '0')}">Paragraph ${i}: This is a complete sentence with enough words to fill a chunk safely.</span></p>`
        ).join('');
        const html = `<div class="chapter" data-kind="test">${paragraphs}<p><img alt="cover art" src="data:image/png;base64,AAAA"></p><p><span class="instruction-highlight" data-instruction="Narrate slowly" data-instruction-type="audio">[[AUDIO:voice=anna]]</span></p></div>`;
        const chunks = splitIntoParagraphChunks(html, 220);
        expect(chunks.length).toBeGreaterThan(1);
        const parse = (fragment: string) => new DOMParser().parseFromString(fragment, 'text/html').body;
        const originalBody = parse(html);
        const chunkBodies = chunks.map(parse);
        expect(chunkBodies.map(body => body.textContent || '').join('')).toBe(originalBody.textContent || '');
        expect(chunkBodies.reduce((sum, body) => sum + body.querySelectorAll('img').length, 0)).toBe(1);
        expect(chunkBodies.reduce((sum, body) => sum + body.querySelectorAll('[data-instruction]').length, 0)).toBe(1);
        expect(chunkBodies.some(body => body.querySelector('[style*="color"]'))).toBe(true);
    });
    test('splits an oversized paragraph only between complete sentences and preserves inline markup', () => {
        const html = '<p><span style="color:red">' + 'Long sentence. '.repeat(20) + '</span></p>';
        const chunks = splitIntoParagraphChunks(html, 100);
        expect(chunks.length).toBeGreaterThan(1);
        const bodies = chunks.map(chunk => new DOMParser().parseFromString(chunk, 'text/html').body);
        expect(bodies.map(body => body.textContent || '').join('')).toBe('Long sentence. '.repeat(20));
        expect(bodies.every(body => body.querySelector('p > span[style="color:red"]'))).toBe(true);
    });
    test('rounds small HTML chunks up to the next complete sentence, but only once', () => {
        const html = '<p>' + 'This is a complete sentence. '.repeat(12) + '</p>';
        const chunks = splitIntoParagraphChunks(html, 100);
        expect(chunks.length).toBeGreaterThan(1);
        const texts = chunks.map(chunk => new DOMParser().parseFromString(chunk, 'text/html').body.textContent || '');
        expect(texts.join('')).toBe('This is a complete sentence. '.repeat(12));
        expect(chunks[0].length).toBeGreaterThan(100);
        expect(chunks[0].length).toBeLessThanOrEqual(200);
    });
    test('rounds small HTML paragraph batches up by one complete paragraph', () => {
        const paragraph = (index: number) => `<p>Paragraph ${index}: This is a complete sentence.</p>`;
        const html = Array.from({ length: 10 }, (_, index) => paragraph(index)).join('');
        const chunks = splitIntoParagraphChunks(html, 200);
        expect(chunks.length).toBeGreaterThan(1);
        const bodies = chunks.map(chunk => new DOMParser().parseFromString(chunk, 'text/html').body);
        expect(bodies.map(body => body.textContent || '').join('')).toBe(
            Array.from({ length: 10 }, (_, index) => `Paragraph ${index}: This is a complete sentence.`).join('')
        );
        expect(chunks[0].length).toBeGreaterThan(200);
        expect(chunks[0].length).toBeLessThanOrEqual(400);
    });
    test('rounds plain-text 200-character chunks to a complete next sentence', () => {
        const sentence = 'A complete sentence with enough words to exercise the chunk boundary.';
        const text = Array.from({ length: 8 }, () => sentence).join(' ');
        const chunks = splitIntoParagraphChunks(text, 200);
        expect(chunks.length).toBeGreaterThan(1);
        expect(chunks.join('')).toContain(sentence);
        expect(chunks[0].length).toBeGreaterThan(200);
        expect(chunks[0].length).toBeLessThanOrEqual(400);
    });
    test('splits a 10k-character paragraph with mixed inline nodes and NBSP without losing text or formatting', () => {
        const sentence = '<span style="color:red">A hosszú mondat első része&nbsp;</span><strong>és a félkövér folytatás.</strong> ';
        const html = '<p>' + sentence.repeat(120) + '</p>';
        const originalText = new DOMParser().parseFromString(html, 'text/html').body.textContent || '';
        expect(html.length).toBeGreaterThan(10000);
        const chunks = splitIntoParagraphChunks(html, 2000);
        expect(chunks.length).toBeGreaterThan(1);
        const bodies = chunks.map(chunk => new DOMParser().parseFromString(chunk, 'text/html').body);
        expect(bodies.map(body => body.textContent || '').join('')).toBe(originalText);
        expect(bodies.every(body => body.querySelector('p'))).toBe(true);
        expect(bodies.some(body => body.querySelector('span[style*="color"]'))).toBe(true);
        expect(bodies.some(body => body.querySelector('strong'))).toBe(true);
    });
    test('word-splits an exceptionally long unpunctuated paragraph only at whitespace', () => {
        const text = 'szó '.repeat(2600);
        const html = `<p>${text}</p>`;
        const chunks = splitIntoParagraphChunks(html, 2000);
        expect(chunks.length).toBeGreaterThan(1);
        const bodies = chunks.map(chunk => new DOMParser().parseFromString(chunk, 'text/html').body);
        expect(bodies.map(body => body.textContent || '').join('')).toBe(text);
        expect(bodies.every(body => body.querySelector('p'))).toBe(true);
    });
    test('splits a markup-heavy paragraph by words when HTML is oversized but visible text is short', () => {
        const text = 'szó '.repeat(400);
        const html = '<p>' + Array.from({ length: 400 }, () => '<span style="font-size:12px">szó</span> ').join('') + '</p>';
        expect(html.length).toBeGreaterThan(10000);
        expect(text.length).toBeLessThan(4096);
        const chunks = splitIntoParagraphChunks(html, 1000);
        expect(chunks.length).toBeGreaterThan(1);
        const bodies = chunks.map(chunk => new DOMParser().parseFromString(chunk, 'text/html').body);
        expect(bodies.map(body => body.textContent || '').join('')).toBe(text);
        expect(bodies.every(body => body.querySelector('p'))).toBe(true);
    });
    test('does not split a single sentence even when it exceeds the requested chunk size', () => {
        const sentence = 'This is one deliberately oversized sentence with no ending punctuation';
        const chunks = splitIntoParagraphChunks(`<p>${sentence}</p>`, 20);
        expect(chunks).toHaveLength(1);
        expect(new DOMParser().parseFromString(chunks[0], 'text/html').body.textContent).toBe(sentence);
    });
    test('replaces embedded image bytes with a small reversible placeholder before text AI input', () => {
        const payload = 'A'.repeat(50000);
        const html = `<div style="background-image:url('data:image/jpeg;base64,${payload}')"><p>Cover <img src="data:image/png;base64,${payload}" alt="Book cover" width="640" height="480"></p></div>`;
        const protectedResult = protectImages(html);
        expect(protectedResult.protectedHtml).not.toContain(payload);
        expect(protectedResult.protectedHtml).not.toContain('data:image/png;base64');
        expect(protectedResult.protectedHtml).toContain('[IMAGE:');
        expect(protectedResult.protectedHtml).toContain('TYPE:image/png');
        expect(protectedResult.protectedHtml).toContain('SIZE:640x480');
        const safeInput = protectFormattingAttributes(protectedResult.protectedHtml, protectedResult.imageMap);
        expect(safeInput).not.toContain(payload);
        expect(safeInput).not.toContain('data:image/');
        expect(safeInput).toContain('[IMAGE:');
        expect(safeInput).toContain("background-image:url('[EMBEDDED_MEDIA:");
        const restoredInput = restoreImages(safeInput, protectedResult.imageMap);
        expect(restoredInput).toContain(payload);
        expect(Array.from(protectedResult.imageMap.values()).some(value => value.includes(payload))).toBe(true);
    });
    test('20k manuscript text plus multi-megabyte embedded media becomes small text-only chunks', () => {
        const payload = 'B'.repeat(2450000);
        const manuscript = Array.from({ length: 220 }, (_, index) => `Ez egy teljes magyar mondat a kéziratból, sorszáma ${index + 1}, amelyet változatlanul kell megőrizni.`).join(' ');
        const html = `<div data-heavy-editor-payload="${payload}"><p>${manuscript}</p><img src="data:image/jpeg;base64,${payload}" alt="Illusztráció" width="800" height="600"></div>`;
        expect(html.length).toBeGreaterThan(4900000);
        const protectedResult = protectImages(html);
        const aiInput = protectFormattingAttributes(sanitizeFormattingHtmlForAI(protectedResult.protectedHtml), protectedResult.imageMap);
        expect(aiInput).not.toContain(payload);
        expect(aiInput).not.toContain('data:image/jpeg;base64');
        expect(aiInput.length).toBeLessThan(manuscript.length + 2000);
        const chunks = splitIntoParagraphChunks(aiInput, 1000);
        expect(chunks.length).toBeGreaterThan(10);
        expect(chunks.join('')).not.toContain(payload);
        expect(restoreImages(aiInput, protectedResult.imageMap)).toContain(payload);
    });
    test('protects bulky editor attributes with reversible tokens while retaining typography', () => {
        const originalValue = 'x'.repeat(5000);
        const html = `<h1 class="chapter-title" data-type="chapter-title" data-editor-state="${originalValue}" style="font-size:24px;color:#123456">Chapter</h1>`;
        const map = new Map<string, string>();
        const safe = protectFormattingAttributes(html, map);
        expect(safe).toContain('class="[SA_ATTR:0]"');
        expect(safe).toContain('data-type="chapter-title"');
        expect(safe).toMatch(/style="\[SA_ATTR:\d+\]"/);
        expect(safe).not.toContain('font-size:24px');
        expect(safe).not.toContain(originalValue);
        expect(safe).toContain('data-editor-state="[SA_ATTR:1]"');
        const restored = restoreImages(safe, map);
        expect(restored).toContain('class="chapter-title"');
        expect(restored).toContain('font-size:24px');
        expect(restored).toContain('color:#123456');
        expect(restored).toContain(`data-editor-state="${originalValue}"`);
    });

    test('keeps hyperlink destinations local and restores them after AI formatting', () => {
        const html = '<p><a href="https://example.com/book" target="_blank" rel="noopener">chapter link</a></p>';
        const map = new Map<string, string>();
        const safe = protectFormattingAttributes(sanitizeFormattingHtmlForAI(html), map);
        expect(safe).not.toContain('https://example.com');
        expect(safe).toContain('href="[SA_ATTR:0]"');
        const restored = restoreImages(safe, map);
        expect(restored).toContain('href="https://example.com/book"');
        expect(restored).toContain('target="_blank"');
        expect(restored).toContain('rel="noopener"');
    });

    test('replaces thousands of inline CSS values with reversible tokens for the model', () => {
        const spans = Array.from({ length: 1200 }, (_, index) =>
            `<span style="font-size:${10 + (index % 17)}px;color:rgb(${index % 255},${(index * 7) % 255},${(index * 13) % 255})">szöveg ${index} </span>`
        ).join('');
        const html = `<p>${spans}</p>`;
        const originalText = new DOMParser().parseFromString(html, 'text/html').body.textContent || '';
        const map = new Map<string, string>();
        const safe = protectFormattingAttributes(sanitizeFormattingHtmlForAI(html), map);
        expect(safe.length).toBeLessThan(html.length * 0.7);
        expect(safe).not.toContain('font-size:');
        expect(safe).not.toContain('rgb(');
        expect((safe.match(/\[SA_ATTR:\d+\]/g) || []).length).toBe(1200);
        const restored = restoreImages(safe, map);
        const restoredBody = new DOMParser().parseFromString(restored, 'text/html').body;
        expect(restoredBody.textContent).toBe(originalText);
        expect(restoredBody.querySelectorAll('span[style]').length).toBe(1200);
        expect(restored).toContain('font-size: 10px');
        expect(restored).toContain('rgb(179,233,32)');
    });

    test('compacts redundant inline span wrappers without losing typography or media placeholders', () => {
        const repeated = Array.from({ length: 1200 }, () => '<span style="font-size:12px;color:#123456">szöveg </span>').join('');
        const media = '<img alt="illusztráció" src="[IMAGE:0:TYPE:image/png]">';
        const compact = sanitizeFormattingHtmlForAI(`<p>${repeated}${media}</p>`);
        expect(compact.length).toBeLessThan(10000);
        expect((compact.match(/<span\b/g) || []).length).toBe(1);
        expect(compact).toContain('font-size: 12px');
        expect(compact).toContain('color: #123456');
        expect(compact).toContain('src="[IMAGE:0:TYPE:image/png]"');
        expect(new DOMParser().parseFromString(compact, 'text/html').body.textContent).toBe('szöveg '.repeat(1200));
        const originalText = repeated.replace(/<[^>]+>/g, '');
        const chunks = splitIntoParagraphChunks(compact, 2000);
        expect(chunks.length).toBeGreaterThan(1);
        expect(chunks.map(chunk => new DOMParser().parseFromString(chunk, 'text/html').body.textContent || '').join('')).toBe(originalText);
    });
    test('keeps typography but removes editor metadata and bulky attributes from formatting AI input', () => {
        const html = `<h1 class="editor-generated huge-class" data-type="chapter-title" data-editor-state="${'x'.repeat(5000)}" style="font-size:24px;color:#123456;font-family:Georgia;position:absolute">Chapter</h1>`;
        const map = new Map<string, string>();
        const safe = protectFormattingAttributes(sanitizeFormattingHtmlForAI(html), map);
        expect(safe).toContain('data-type="chapter-title"');
        expect(safe).toMatch(/style="\[SA_ATTR:\d+\]"/);
        const restored = restoreImages(safe, map);
        expect(restored).toContain('font-size: 24px');
        expect(restored).toContain('color: #123456');
        expect(restored).toContain('font-family: Georgia');
        expect(safe).not.toContain('editor-generated');
        expect(safe).not.toContain('data-editor-state');
        expect(safe).not.toContain('position: absolute');
        expect(safe.length).toBeLessThan(300);
    });
});
