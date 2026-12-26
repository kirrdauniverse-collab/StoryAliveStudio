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
const {
    detectMarginViolation,
    enforceHorizontalTextWall,
    getHorizontalTextBounds,
} = await import('../components/editor/EditorLayoutEngine?horizontal-margin-wall');

const dims = {
    pageWidthPx: 600,
    pageHeightPx: 800,
    mTop: 60,
    mBottom: 60,
    mLeft: 90,
    mRight: 50,
    gutter: 20,
    mirrorMargins: true,
    startPageNumber: 1,
    blankFirstPage: false,
};

describe('horizontal text-column wall', () => {
    test('uses the blue guide bounds on odd and even mirrored pages', () => {
        assert.deepEqual(getHorizontalTextBounds(dims, 0), { left: 110, right: 550, width: 440 });
        assert.deepEqual(getHorizontalTextBounds(dims, 1), { left: 50, right: 490, width: 440 });
        assert.deepEqual(
            getHorizontalTextBounds({ ...dims, mirrorMargins: false }, 1),
            { left: 110, right: 550, width: 440 },
        );
    });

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

    test('detects a direct block crossing the mirrored guide', () => {
        const container = document.createElement('div') as HTMLDivElement;
        container.innerHTML = '<p>Crossing</p>';
        const child = container.querySelector('p') as HTMLElement;
        Object.defineProperties(child, {
            offsetTop: { value: 60 },
            offsetHeight: { value: 20 },
            offsetLeft: { value: 80 },
            offsetWidth: { value: 440 },
        });
        assert.equal(detectMarginViolation(container, dims), true);
    });

    test('normalizes a block shifted inside the guide to the exact left edge and column width', () => {
        // Gemini failure shape: the block does not cross the guide at all,
        // it sits inside it as a narrower column starting far right of the
        // exact left edge (220..520 inside the 110..550 odd-page column).
        const container = document.createElement('div') as HTMLDivElement;
        container.innerHTML = '<p style="margin-left:140px; margin-right:30px; width:300px; padding-left:40px; transform:translateX(20px)">Shifted</p>';
        const child = container.querySelector('p') as HTMLElement;
        Object.defineProperties(container, {
            offsetWidth: { value: 600 },
            offsetHeight: { value: 800 },
        });
        Object.defineProperties(child, {
            offsetTop: { value: 60 },
            offsetHeight: { value: 20 },
            offsetLeft: { value: 220 },
            offsetWidth: { value: 300 },
        });
        (container as any).getBoundingClientRect = () => ({ left: 0, right: 600, top: 0, bottom: 800, width: 600, height: 800 });

        assert.equal(detectMarginViolation(container, dims), true);
        assert.equal(enforceHorizontalTextWall(container, dims), true);
        // symmetric pad = (90+20+50)/2 = 80; odd page left 110, right 550.
        assert.equal(child.style.marginLeft, '30px');
        assert.equal(child.style.marginRight, '-30px');
        assert.equal(child.style.width, 'auto');
        assert.equal(child.style.maxWidth, '440px');
        assert.equal(child.style.paddingLeft, '0px');
        assert.equal(child.style.paddingRight, '0px');
        assert.equal(child.style.transform, 'none');
        assert.equal(child.style.position, 'static');
        assert.equal(child.style.float, 'none');
    });

    test('normalizes to the mirrored exact column on an even page', () => {
        const container = document.createElement('div') as HTMLDivElement;
        container.innerHTML = '<p style="width:300px">Even page</p>';
        const child = container.querySelector('p') as HTMLElement;
        Object.defineProperties(container, {
            offsetWidth: { value: 600 },
            offsetHeight: { value: 800 },
        });
        Object.defineProperties(child, {
            // cycle = 800 + 80 gap; second page starts at 880.
            offsetTop: { value: 940 },
            offsetHeight: { value: 20 },
            offsetLeft: { value: 150 },
            offsetWidth: { value: 300 },
        });
        (container as any).getBoundingClientRect = () => ({ left: 0, right: 600, top: 0, bottom: 1760, width: 600, height: 1760 });

        assert.equal(enforceHorizontalTextWall(container, dims), true);
        // even mirrored page: left 50, right 490, symmetric pad 80.
        assert.equal(child.style.marginLeft, '-30px');
        assert.equal(child.style.marginRight, '30px');
        assert.equal(child.style.width, 'auto');
        assert.equal(child.style.maxWidth, '440px');
    });

    test('normalizes a nested paragraph shifted inside the guide, including its wrapper', () => {
        const container = document.createElement('div') as HTMLDivElement;
        container.innerHTML = '<div style="padding-left:120px"><p>Nested shifted</p></div>';
        const child = container.querySelector(':scope > div') as HTMLElement;
        const paragraph = container.querySelector('p') as HTMLElement;
        Object.defineProperties(container, {
            offsetWidth: { value: 600 },
            offsetHeight: { value: 800 },
        });
        Object.defineProperties(child, {
            offsetTop: { value: 60 },
            offsetHeight: { value: 20 },
            offsetLeft: { value: 110 },
            offsetWidth: { value: 440 },
        });
        (container as any).getBoundingClientRect = () => ({ left: 0, right: 600, top: 0, bottom: 800, width: 600, height: 800 });
        (child as any).getBoundingClientRect = () => ({ left: 110, right: 550, top: 60, bottom: 80, width: 440, height: 20 });
        // Paragraph inside the guide but shifted right and narrowed.
        (paragraph as any).getBoundingClientRect = () => ({ left: 230, right: 550, top: 60, bottom: 80, width: 320, height: 20 });

        assert.equal(enforceHorizontalTextWall(container, dims), true);
        assert.equal(child.style.paddingLeft, '0px');
        assert.equal(paragraph.style.marginLeft, '0px');
        assert.equal(paragraph.style.width, 'auto');
        assert.equal(paragraph.style.maxWidth, '100%');
    });

    test('exact column is not a violation and multi-column blocks are exempt', () => {
        const container = document.createElement('div') as HTMLDivElement;
        container.innerHTML = '<p>Exact</p>';
        const child = container.querySelector('p') as HTMLElement;
        Object.defineProperties(child, {
            offsetTop: { value: 60 },
            offsetHeight: { value: 20 },
            offsetLeft: { value: 110 },
            offsetWidth: { value: 440 },
        });
        assert.equal(detectMarginViolation(container, dims), false);

        const columnContainer = document.createElement('div') as HTMLDivElement;
        columnContainer.innerHTML = '<p>One column</p>';
        const columnChild = columnContainer.querySelector('p') as HTMLElement;
        Object.defineProperties(columnChild, {
            offsetTop: { value: 60 },
            offsetHeight: { value: 20 },
            offsetLeft: { value: 110 },
            offsetWidth: { value: 210 },
        });
        assert.equal(detectMarginViolation(columnContainer, { ...dims, columns: 2 }), false);
    });

    test('clamps nested formatted content that crosses the guide', () => {
        const container = document.createElement('div') as HTMLDivElement;
        container.innerHTML = '<p><span style="margin-left:220px; transform:translateX(80px)">Crossing</span></p>';
        const child = container.querySelector('p') as HTMLElement;
        const span = container.querySelector('span') as HTMLElement;
        Object.defineProperties(container, {
            offsetWidth: { value: 600 },
            offsetHeight: { value: 800 },
        });
        Object.defineProperties(child, {
            offsetTop: { value: 60 },
            offsetHeight: { value: 20 },
            offsetLeft: { value: 110 },
            offsetWidth: { value: 440 },
        });
        (container as any).getBoundingClientRect = () => ({ left: 0, right: 600, top: 0, bottom: 800, width: 600, height: 800 });
        (span as any).getBoundingClientRect = () => ({ left: 330, right: 620, top: 60, bottom: 80, width: 290, height: 20 });

        assert.equal(enforceHorizontalTextWall(container, dims), true);
        assert.equal(span.style.marginLeft, '0px');
        assert.equal(span.style.transform, 'none');
        assert.equal(span.style.maxWidth, '100%');
        assert.equal(span.style.boxSizing, 'border-box');
        assert.equal(span.style.overflowWrap, 'anywhere');
    });
});
