import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body></body></html>');
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).Node = dom.window.Node;
(globalThis as any).NodeFilter = dom.window.NodeFilter;
const { markSuggestionsInDom, replaceByMarker } = await import('../components/editor/SearchManager');

describe('AI suggestion DOM markers', () => {
    test('does not extract or move text when a suggestion spans paragraphs', () => {
        const container = document.createElement('div');
        container.innerHTML = '<p>Első bekezdés vége.</p><p>Második bekezdés eleje.</p>';
        const before = container.innerHTML;
        markSuggestionsInDom(container, [{
            id: 'cross-block',
            originalSnippet: 'bekezdés vége. Második bekezdés',
            suggestedSnippet: 'javított szöveg',
            explanation: 'teszt',
            type: 'Javítás'
        } as any]);
        expect(container.innerHTML).toBe(before);
        expect(container.querySelector('[data-suggestion-id="cross-block"]')).toBeNull();
    });
    test('still marks a suggestion contained in one paragraph across inline nodes', () => {
        const container = document.createElement('div');
        container.innerHTML = '<p>Ez <strong>egy</strong> mondat.</p>';
        markSuggestionsInDom(container, [{
            id: 'inline',
            originalSnippet: 'Ez egy mondat.',
            suggestedSnippet: 'Ez egy jó mondat.',
            explanation: 'teszt',
            type: 'Javítás'
        } as any]);
        expect(container.querySelector('[data-suggestion-id="inline"]')).not.toBeNull();
    });
    test('accepts a marker after harmless inline DOM normalization', () => {
        const container = document.createElement('div');
        container.innerHTML = '<p><span>Az eredeti sz?veg.</span></p>';
        markSuggestionsInDom(container, [{ id: 'normalized-inline', originalSnippet: 'Az eredeti sz?veg.', suggestedSnippet: '<p>Az eredeti jav?tott sz?veg.</p>', explanation: 'teszt', type: 'Jav?t?s' } as any]);
        const marker = container.querySelector('[data-suggestion-id="normalized-inline"]') as HTMLElement;
        expect(marker).not.toBeNull();
        marker.innerHTML = '<em>Az eredeti sz?veg.</em>';
        expect(replaceByMarker(container, 'normalized-inline', '<p>Az eredeti jav?tott sz?veg.</p>')).toBe(true);
        expect(container.textContent).toContain('Az eredeti jav?tott sz?veg.');
    });
    test('still rejects a marker when its actual text has changed', () => {
        const container = document.createElement('div');
        container.innerHTML = '<p>Az eredeti sz?veg.</p>';
        markSuggestionsInDom(container, [{ id: 'changed-text', originalSnippet: 'Az eredeti sz?veg.', suggestedSnippet: 'Fel?l?rt sz?veg.', explanation: 'teszt', type: 'Jav?t?s' } as any]);
        const marker = container.querySelector('[data-suggestion-id="changed-text"]') as HTMLElement;
        expect(marker).not.toBeNull();
        marker.textContent = 'A felhaszn?l? k?zben ?t?rta.';
        expect(replaceByMarker(container, 'changed-text', 'Fel?l?rt sz?veg.')).toBe(false);
        expect(container.textContent).toContain('A felhaszn?l? k?zben ?t?rta.');
    });
});
