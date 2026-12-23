import { describe, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body></body></html>');
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).DOMParser = dom.window.DOMParser;
(globalThis as any).Node = dom.window.Node;
const { splitIntoParagraphChunks } = await import('../services/ai/aiUtils');
describe('HTML-aware AI chunking', () => {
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
    test('does not split a single sentence even when it exceeds the requested chunk size', () => {
        const sentence = 'This is one deliberately oversized sentence with no ending punctuation';
        const chunks = splitIntoParagraphChunks(`<p>${sentence}</p>`, 20);
        expect(chunks).toHaveLength(1);
        expect(new DOMParser().parseFromString(chunks[0], 'text/html').body.textContent).toBe(sentence);
    });
});
