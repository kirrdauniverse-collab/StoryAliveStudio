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
    test('does not split a single oversized HTML block into malformed fragments', () => {
        const html = '<p><span style="color:red">' + 'Long sentence. '.repeat(80) + '</span></p>';
        const chunks = splitIntoParagraphChunks(html, 40);
        expect(chunks).toHaveLength(1);
        const body = new DOMParser().parseFromString(chunks[0], 'text/html').body;
        expect(body.querySelector('p > span[style="color:red"]')).not.toBeNull();
    });
});
