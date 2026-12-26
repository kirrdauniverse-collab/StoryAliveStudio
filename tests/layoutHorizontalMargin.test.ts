import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).Node = dom.window.Node;
(globalThis as any).NodeFilter = dom.window.NodeFilter;
(globalThis as any).localStorage = { getItem: () => null, setItem: () => undefined };
const { logger } = await import('../services/loggerService');
after(() => { clearInterval((logger as any).saveInterval); });

const { markSuggestionsInDom, replaceByMarker, smartReplace } = await import('../components/editor/SearchManager');

describe('formatting geometry sanitization', () => {
    test('marker acceptance cannot smuggle page geometry past formatting sanitization', () => {
        const container = document.createElement('div');
        container.innerHTML = '<p>Safe paragraph.</p>';
        markSuggestionsInDom(container, [{
            id: 'margin-marker',
            originalSnippet: 'Safe paragraph.',
            suggestedSnippet: '<div class="wide" style="display:flex; margin-left:220px; width:900px; transform:translateX(80px)"><p style="padding-left:120px">Safe paragraph.</p></div>',
            explanation: 'test',
            type: 'Formázás',
        } as any]);

        assert.equal(replaceByMarker(container, 'margin-marker',
            '<div class="wide" style="display:flex; margin-left:220px; width:900px; transform:translateX(80px)"><p style="padding-left:120px">Safe paragraph.</p></div>'), true);
        const block = container.querySelector('div')!;
        assert.equal(block.hasAttribute('class'), false);
        assert.equal(block.style.display, '');
        assert.equal(block.style.marginLeft, '');
        assert.equal(block.style.width, '');
        assert.equal(block.style.transform, '');
        assert.equal(block.style.maxWidth, '100%');
        assert.equal(block.querySelector('p')!.style.paddingLeft, '');
    });

    test('plain-text replacement also strips geometry from returned HTML', () => {
        const container = document.createElement('div');
        container.innerHTML = '<p>Safe paragraph.</p>';
        assert.equal(smartReplace(container, 'Safe paragraph.',
            '<span class="wide" style="margin-left:220px; transform:translateX(80px)">Safe paragraph.</span>'), true);
        const span = container.querySelector('span')!;
        assert.equal(span.hasAttribute('class'), false);
        assert.equal(span.style.marginLeft, '');
        assert.equal(span.style.transform, '');
    });

    test('bare formatted text is wrapped in a block the layout engine can shift', () => {
        const container = document.createElement('div');
        container.innerHTML = '<p>Safe paragraph.</p>';
        assert.equal(smartReplace(container, '<p>Safe paragraph.</p>', 'Safe paragraph.'), true);
        assert.equal(container.querySelector(':scope > p')?.textContent, 'Safe paragraph.');
    });

});
