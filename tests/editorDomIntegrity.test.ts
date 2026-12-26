import { describe, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
import { needsBlankFirstPageRepair, normalizeEditableRoot } from '../components/editor/utils/editorDomIntegrity';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
const { document } = dom.window;
const dims = { pageHeightPx: 800, mTop: 60, blankFirstPage: true };

describe('editor DOM integrity after native deletion', () => {
    test('wraps a bare root text node and preserves its live caret', () => {
        const root = document.createElement('div');
        document.body.appendChild(root);
        const text = document.createTextNode('Megmaradó szöveg');
        root.appendChild(text);
        const range = document.createRange();
        range.setStart(text, 4);
        range.collapse(true);
        const selection = dom.window.getSelection()!;
        selection.removeAllRanges();
        selection.addRange(range);

        expect(normalizeEditableRoot(root)).toBe(true);
        expect(root.firstElementChild?.tagName).toBe('P');
        expect(root.firstElementChild?.firstChild).toBe(text);
        expect(selection.anchorNode).toBe(text);
        expect(selection.anchorOffset).toBe(4);
    });

    test('restores a caret placeholder when deletion empties the editable root', () => {
        const root = document.createElement('div');
        expect(normalizeEditableRoot(root)).toBe(true);
        expect(root.innerHTML.toLowerCase()).toBe('<p><br></p>');
    });

    test('does not rewrite an existing paragraph with its caret placeholder', () => {
        const root = document.createElement('div');
        root.innerHTML = '<p><br></p>';
        expect(normalizeEditableRoot(root)).toBe(false);
        expect(root.innerHTML.toLowerCase()).toBe('<p><br></p>');
    });

    test('detects a lost blank-first-page offset and accepts the corrected page-two offset', () => {
        const root = document.createElement('div');
        root.innerHTML = '<p><br></p>';
        const first = root.firstElementChild as HTMLElement;
        Object.defineProperty(first, 'offsetTop', { configurable: true, value: 60 });
        expect(needsBlankFirstPageRepair(root, dims)).toBe(true);

        Object.defineProperty(first, 'offsetTop', { configurable: true, value: 60 + 800 + 80 });
        expect(needsBlankFirstPageRepair(root, dims)).toBe(false);
        expect(needsBlankFirstPageRepair(root, { ...dims, blankFirstPage: false })).toBe(false);
    });
});
