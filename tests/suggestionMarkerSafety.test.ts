import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body></body></html>');
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).Node = dom.window.Node;
(globalThis as any).NodeFilter = dom.window.NodeFilter;
const { markSuggestionsInDom } = await import('../components/editor/SearchManager');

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
});
