import { describe, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body></body></html>');
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).Node = dom.window.Node;
(globalThis as any).DOMParser = dom.window.DOMParser;
const { isSameDocumentContent } = await import('../components/editor/SearchManager');
describe('full-document AI replacement guard', () => {
    test('allows replacement only when the complete DOM still matches', () => {
        const container = document.createElement('div');
        const html = '<p><strong>Original</strong> text.</p><p><img alt="x" src="data:image/png;base64,AAAA"></p>';
        container.innerHTML = html;
        expect(isSameDocumentContent(container, html)).toBe(true);
    });
    test('rejects newer text edits even if document length is similar', () => {
        const container = document.createElement('div');
        container.innerHTML = '<p><strong>Original</strong> text changed.</p>';
        expect(isSameDocumentContent(container, '<p><strong>Original</strong> text.</p>')).toBe(false);
    });
    test('rejects changed formatting or images when the text remains the same', () => {
        const container = document.createElement('div');
        container.innerHTML = '<p><em>Original</em> text.</p><p><img alt="x" src="data:image/png;base64,BBBB"></p>';
        expect(isSameDocumentContent(container, '<p><strong>Original</strong> text.</p><p><img alt="x" src="data:image/png;base64,AAAA"></p>')).toBe(false);
    });
});
