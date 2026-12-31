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
(globalThis as any).DOMParser = dom.window.DOMParser;
after(() => { clearInterval((logger as any).saveInterval); dom.window.close(); });
const { isSameDocumentContent, smartReplace, markSuggestionsInDom, replaceByMarker, hasSuggestionMarker, attachSuggestionSourceAnchors, mergeFormattingChunkIntoDocument } = await import('../components/editor/SearchManager');
describe('full-document AI replacement guard', () => {
    test('allows replacement only when the complete DOM still matches', () => {
        const container = document.createElement('div');
        const html = '<p><strong>Original</strong> text.</p><p><img alt="x" src="data:image/png;base64,AAAA"></p>';
        container.innerHTML = html;
        assert.equal(isSameDocumentContent(container, html), true);
    });
    test('rejects newer text edits even if document length is similar', () => {
        const container = document.createElement('div');
        container.innerHTML = '<p><strong>Original</strong> text changed.</p>';
        assert.equal(isSameDocumentContent(container, '<p><strong>Original</strong> text.</p>'), false);
    });
    test('rejects changed formatting or images when the text remains the same', () => {
        const container = document.createElement('div');
        container.innerHTML = '<p><em>Original</em> text.</p><p><img alt="x" src="data:image/png;base64,BBBB"></p>';
        assert.equal(isSameDocumentContent(container, '<p><strong>Original</strong> text.</p><p><img alt="x" src="data:image/png;base64,AAAA"></p>'), false);
    });
});


describe('HTML suggestion replacement safety', () => {
    test('rejects a cross-block formatting replacement without deleting intervening blocks', () => {
        const container = document.createElement('div');
        const original = '<p>Alpha paragraph.</p><p>Middle paragraph must survive.</p><p>Omega paragraph.</p>';
        container.innerHTML = original;
        const before = container.innerHTML;
        const replaced = smartReplace(container, '<p>Alpha paragraph.</p><p>Middle paragraph must survive.</p><p>Omega paragraph.</p>', '<h1>Reformatted</h1>');
        assert.equal(replaced, true); // exact full-document snapshot is allowed
        assert.equal(container.textContent, 'Reformatted');

        container.innerHTML = original;
        const chunk = '<p>Alpha paragraph.</p><p>Middle paragraph must survive.</p>';
        assert.equal(smartReplace(container, chunk, '<p>Reformatted chunk</p>'), true);
        assert.equal(container.querySelector('p')?.textContent, 'Reformatted chunk');
        assert.equal(container.querySelector('p')?.style.maxWidth, '100%');
        assert.equal(container.querySelectorAll('p')[1]?.textContent, 'Omega paragraph.');
        assert.equal(before, original);
        assert.equal(smartReplace(container, 'Alpha paragraph.\nMiddle paragraph must survive.', 'Replaced text'), false);
        assert.equal(container.innerHTML.includes('Reformatted chunk'), true);
        assert.equal(container.textContent?.includes('Omega paragraph.'), true);
    });

    test('allows explicit acceptance of a complete contiguous multi-block text suggestion', () => {
        const container = document.createElement('div');
        container.innerHTML = '<p>Alpha paragraph.</p><p>Middle paragraph must survive.</p><p>Omega paragraph.</p>';
        const accepted = smartReplace(
            container,
            'Alpha paragraph.\nMiddle paragraph must survive.',
            'Replaced text',
            { allowCrossBlock: true }
        );
        assert.equal(accepted, true);
        assert.equal(container.querySelectorAll('p').length, 2);
        assert.equal(container.querySelector('p')?.textContent, 'Replaced text');
        assert.equal(container.textContent, 'Replaced textOmega paragraph.');
    });

    test('rejects stale full-document formatting after an in-place edit', () => {
        const container = document.createElement('div');
        container.innerHTML = '<p>Alpha paragraph.</p><p>Middle paragraph.</p>';
        const original = container.innerHTML;
        container.querySelector('p')!.textContent = 'User changed this paragraph.';
        const before = container.innerHTML;
        assert.equal(smartReplace(container, original, '<h1>AI formatted</h1>'), false);
        assert.equal(container.innerHTML, before);
    });
});


test('stale suggestion marker is not allowed to overwrite user edits', () => {
    const container = document.createElement('div');
    container.innerHTML = '<p>Original wording here.</p>';
    markSuggestionsInDom(container, [{
        id: 'safety-test-1', originalSnippet: 'Original wording here.', suggestedSnippet: 'Corrected wording here.',
        explanation: 'Test', type: 'Javítás'
    }]);
    assert.equal(hasSuggestionMarker(container, 'safety-test-1'), true);
    const marker = container.querySelector('[data-suggestion-id="safety-test-1"]')!;
    marker.textContent = 'User changed wording here.';
    const before = container.innerHTML;
    assert.equal(replaceByMarker(container, 'safety-test-1', 'AI replacement'), false);
    assert.equal(container.innerHTML, before);
});

test('keeps paragraph DOM intact for cross-block formatting suggestions and accepts the full replacement', () => {
    const container = document.createElement('div');
    const original = '<p>Első bekezdés.</p><p>Második bekezdés.</p>';
    container.innerHTML = original;
    markSuggestionsInDom(container, [{
        id: 'format-whole-document',
        originalSnippet: 'Első bekezdés.Második bekezdés.',
        suggestedSnippet: '<h1>Új cím</h1><p>Formázott szöveg.</p>',
        explanation: 'Test',
        type: 'Formázás'
    }]);
    // Cross-paragraph suggestions must never extract text and delete paragraph shells.
    assert.equal(container.innerHTML, original);
    assert.equal(hasSuggestionMarker(container, 'format-whole-document'), false);
    assert.equal(smartReplace(container, original, '<h1>Új cím</h1><p>Formázott szöveg.</p>'), true);
    assert.equal(container.querySelector('h1')?.textContent, 'Új cím');
    assert.equal(container.textContent, 'Új címFormázott szöveg.');
});

test('accepts full-document formatting when editor layout adds soft hyphen and word joiner controls', () => {
    const container = document.createElement('div');
    const original = '<p>Első bekezdés.</p><p>Második bekezdés.</p>';
    container.innerHTML = original;
    container.querySelectorAll('p')[0].firstChild!.textContent = 'Első\u00ad bekezdés.';
    container.querySelectorAll('p')[1].firstChild!.textContent = 'Második\u2060 bekezdés.';
    assert.equal(smartReplace(container, original, '<h1>Új cím</h1><p>Formázott szöveg.</p>'), true);
    assert.equal(container.querySelector('h1')?.textContent, 'Új cím');
    assert.equal(container.textContent, 'Új címFormázott szöveg.');
});
test('accepts formatting when editor-only DOM attributes changed but manuscript text did not', () => {
    const container = document.createElement('div');
    const original = '<p>Első bekezdés.</p><p>Második bekezdés.</p>';
    container.innerHTML = original;
    container.querySelector('p')!.setAttribute('style', 'text-align: left;');
    container.querySelectorAll('p')[1].classList.add('editor-layout-ready');
    assert.equal(smartReplace(container, original, '<h1>Új cím</h1><p>Formázott szöveg.</p>'), true);
    assert.equal(container.querySelector('h1')?.textContent, 'Új cím');
});

test('accepts full-document formatting across blocks when only punctuation/spacing serialization differs', () => {
    const container = document.createElement('div');
    const original = '<p>Anna bement a boltba.</p><p>Péter várta őt.</p>';
    container.innerHTML = '<p>Anna bement a boltba!</p><p>Péter várta őt.</p>';
    const formatted = '<h1>Anna története</h1><p>Anna bement a boltba!</p><p>Péter várta őt.</p>';
    assert.equal(smartReplace(container, original, formatted), true);
    assert.equal(container.querySelector('h1')?.textContent, 'Anna története');
});
test('rebases a later multi-paragraph formatting chunk after an earlier full-document format was accepted', () => {
    const container = document.createElement('div');
    container.innerHTML = '<p>Alpha paragraph.</p><p>Middle paragraph.</p><p>Omega paragraph.</p>';
    assert.equal(smartReplace(container,
        '<p>Alpha paragraph.</p><p>Middle paragraph.</p><p>Omega paragraph.</p>',
        '<h1>Formatted title</h1><p>Alpha paragraph.</p><p>Middle paragraph.</p><p>Omega paragraph.</p>'), true);

    // This held-back chunk was generated from the pre-format manuscript. Its exact source
    // paragraphs still exist, so only those blocks may be replaced; the accepted title stays.
    assert.equal(smartReplace(container,
        '<p>Middle paragraph.</p><p>Omega paragraph.</p>',
        '<p>Middle paragraph, formatted.</p><p>Omega paragraph, formatted.</p>'), true);
    assert.equal(container.querySelector('h1')?.textContent, 'Formatted title');
    assert.equal(container.textContent, 'Formatted titleAlpha paragraph.Middle paragraph, formatted.Omega paragraph, formatted.');
});

test('merges a held formatting chunk into the complete formatted proposal through the original-source mirror', () => {
    const original = '<p>Alpha paragraph.</p><p>Middle paragraph.</p><p>Omega paragraph.</p>';
    const formatted = '<h1>Book title</h1><p>Alpha paragraph.</p><p>Middle paragraph.</p><p>Omega paragraph.</p>';
    const merged = mergeFormattingChunkIntoDocument(
        formatted,
        original,
        '<p>Middle paragraph.</p><p>Omega paragraph.</p>',
        '<h2>Middle paragraph.</h2><p>Omega paragraph.</p>'
    );
    assert.ok(merged);
    const check = document.createElement('div');
    check.innerHTML = merged!;
    assert.equal(check.querySelector('h1')?.textContent, 'Book title');
    assert.equal(check.querySelector('h2')?.textContent, 'Middle paragraph.');
    assert.equal(check.textContent, 'Book titleAlpha paragraph.Middle paragraph.Omega paragraph.');
});

test('refuses to merge a held formatting chunk when the source range is ambiguous', () => {
    const original = '<p>Repeated words here.</p><p>Repeated words here.</p>';
    const formatted = '<p>Repeated words here.</p><p>Repeated words here.</p>';
    const merged = mergeFormattingChunkIntoDocument(
        formatted,
        original,
        '<p>Repeated words here.</p>',
        '<h2>Repeated words here.</h2>'
    );
    assert.equal(merged, null);
});

test('removes AI layout classes and constrains semantic blocks to the text area', () => {
    const container = document.createElement('div');
    container.innerHTML = '<p>Safe paragraph.</p>';
    const formatted = '<blockquote class="ai-indent" style="margin-left: 220px; width: 900px;"><p class="ai-wide">Quoted text.</p></blockquote><ul class="ai-list"><li>List item.</li></ul>';
    assert.equal(smartReplace(container, '<p>Safe paragraph.</p>', formatted), true);
    const quote = container.querySelector('blockquote')!;
    const list = container.querySelector('ul')!;
    assert.equal(quote.hasAttribute('class'), false);
    assert.equal(quote.style.marginLeft, '0px');
    assert.equal(quote.style.maxWidth, '100%');
    assert.equal(quote.style.paddingLeft, '1.5em');
    assert.equal(quote.querySelector('p')!.hasAttribute('class'), false);
    assert.equal(quote.querySelector('p')!.style.maxWidth, '100%');
    assert.equal(list.hasAttribute('class'), false);
    assert.equal(list.style.paddingLeft, '1.5em');
    assert.equal(list.style.listStylePosition, 'inside');
});

test('rebases a later formatting chunk across separate editor page wrappers', () => {
    const container = document.createElement('div');
    container.innerHTML = '<div class="page"><p>Alpha paragraph.</p></div><div class="page"><p>Middle paragraph.</p></div><div class="page"><p>Omega paragraph.</p></div>';
    assert.equal(smartReplace(container,
        '<p>Alpha paragraph.</p><p>Middle paragraph.</p><p>Omega paragraph.</p>',
        '<h1>Formatted title</h1><p>Alpha paragraph.</p><p>Middle paragraph.</p><p>Omega paragraph.</p>'), true);
    container.innerHTML = '<h1>Formatted title</h1><div class="page"><p>Alpha paragraph.</p></div><div class="page"><p>Middle paragraph.</p></div><div class="page"><p>Omega paragraph.</p></div>';
    assert.equal(smartReplace(container,
        '<p>Middle paragraph.</p><p>Omega paragraph.</p>',
        '<p>Middle paragraph, formatted.</p><p>Omega paragraph, formatted.</p>'), true);
    assert.equal(container.querySelector('h1')?.textContent, 'Formatted title');
    assert.equal(container.textContent, 'Formatted titleAlpha paragraph.Middle paragraph, formatted.Omega paragraph, formatted.');
    assert.equal(container.querySelectorAll('.page').length, 3);
});

test('strips AI-supplied page geometry while preserving typography and dialogue punctuation', () => {
    const container = document.createElement('div');
    container.innerHTML = '<p>– Jó reggelt! – mondta Anna.</p>';
    const formatted = '<p style="margin-left: 180px; padding-left: 90px; text-indent: 70px; transform: translateX(120px); position: relative; left: 40px; text-align: center; font-weight: bold;">– Jó reggelt! – mondta Anna.</p>';
    assert.equal(smartReplace(container, '<p>– Jó reggelt! – mondta Anna.</p>', formatted), true);
    const paragraph = container.querySelector('p')!;
    assert.equal(paragraph.style.marginLeft, '');
    assert.equal(paragraph.style.paddingLeft, '');
    assert.equal(paragraph.style.textIndent, '');
    assert.equal(paragraph.style.transform, '');
    assert.equal(paragraph.style.position, '');
    assert.equal(paragraph.style.left, '');
    assert.equal(paragraph.style.textAlign, 'center');
    assert.equal(paragraph.style.fontWeight, 'bold');
    assert.equal(paragraph.textContent, '– Jó reggelt! – mondta Anna.');
});


test('rebases a suggestion through the immutable source mirror after earlier text and punctuation edits', () => {
    const container = document.createElement('div');
    const mirror = '<p>Intro paragraph.</p><p>Target sentence.</p><p>Stable ending.</p>';
    container.innerHTML = mirror;
    const suggestion = attachSuggestionSourceAnchors(mirror, [{
        id: 'mirror-rebase', originalSnippet: 'Target sentence.', suggestedSnippet: 'Target corrected.',
        explanation: 'Test', type: 'fix'
    } as any])[0];
    expect(suggestion.sourceAnchors?.length).toBe(1);
    container.innerHTML = '<p>Author changed the intro!</p><p>Target sentence!</p><p>Stable ending.</p>';
    const accepted = smartReplace(container, suggestion.originalSnippet, suggestion.suggestedSnippet, {
        allowCrossBlock: true, sourceAnchors: suggestion.sourceAnchors
    });
    expect(accepted).toBe(true);
    expect(container.textContent).toBe('Author changed the intro!Target corrected.Stable ending.');
});

test('mirror anchors replace a match that spans inline text nodes after surrounding edits', () => {
    const container = document.createElement('div');
    const mirror = '<p>First scene: <strong>Same sentence</strong>. First ending.</p><p>Second scene: <em>Same sentence</em>. Second ending.</p>';
    const suggestion = attachSuggestionSourceAnchors(mirror, [{
        id: 'mirror-inline-cross-node', originalSnippet: 'Same sentence', suggestedSnippet: 'Corrected sentence',
        explanation: 'Test', type: 'fix'
    } as any])[0];
    container.innerHTML = '<p>First scene changed completely.</p><p>Second scene: <em>Same sentence</em>. Second ending.</p>';
    const accepted = smartReplace(container, suggestion.originalSnippet, suggestion.suggestedSnippet, {
        allowCrossBlock: true, sourceAnchors: suggestion.sourceAnchors
    });
    assert.equal(accepted, true);
    assert.equal(container.textContent, 'First scene changed completely.Second scene: Corrected sentence. Second ending.');
});
test('mirror anchors choose the matching repeated passage by its surrounding context', () => {
    const container = document.createElement('div');
    const mirror = '<p>First scene: Same sentence. First ending.</p><p>Second scene: Same sentence. Second ending.</p>';
    const suggestion = attachSuggestionSourceAnchors(mirror, [{
        id: 'mirror-duplicate', originalSnippet: 'Same sentence.', suggestedSnippet: 'Corrected sentence.',
        explanation: 'Test', type: 'fix'
    } as any])[0];
    container.innerHTML = '<p>Changed opening scene completely.</p><p>Second scene: Same sentence. Second ending.</p>';
    const accepted = smartReplace(container, suggestion.originalSnippet, suggestion.suggestedSnippet, {
        allowCrossBlock: true, sourceAnchors: suggestion.sourceAnchors
    });
    expect(accepted).toBe(true);
    expect(container.textContent).toBe('Changed opening scene completely.Second scene: Corrected sentence. Second ending.');
});


test('rebases a multi-block formatting suggestion through the source mirror', () => {
    const container = document.createElement('div');
    const mirror = '<p>Opening paragraph.</p><p>Middle paragraph.</p><p>Final paragraph.</p>';
    const originalChunk = '<p>Middle paragraph.</p><p>Final paragraph.</p>';
    const suggestion = attachSuggestionSourceAnchors(mirror, [{
        id: 'mirror-format-chunk', originalSnippet: originalChunk,
        suggestedSnippet: '<h2>Middle paragraph.</h2><blockquote>Final paragraph.</blockquote>',
        explanation: 'Formatting', type: 'format'
    } as any])[0];
    container.innerHTML = '<p>Author changed the opening paragraph.</p><p>Middle paragraph.</p><p>Final paragraph.</p>';
    const accepted = smartReplace(container, suggestion.originalSnippet, suggestion.suggestedSnippet, {
        allowCrossBlock: true, sourceAnchors: suggestion.sourceAnchors
    });
    expect(accepted).toBe(true);
    expect(container.querySelector('h2')?.textContent).toBe('Middle paragraph.');
    expect(container.querySelector('blockquote')?.textContent).toBe('Final paragraph.');
});


test('does not create text-only mirror anchors for protected media or instruction markup', () => {
    const mirror = '<p>Before media.</p><img src="data:image/png;base64,AAAA"><p>After media.</p>';
    const suggestion = attachSuggestionSourceAnchors(mirror, [{
        id: 'protected-media', originalSnippet: mirror, suggestedSnippet: '<p>Changed.</p>',
        explanation: 'Formatting', type: 'format'
    } as any])[0];
    expect(suggestion.sourceAnchors).toBeUndefined();
});


test('mirror rebase refuses to replace a range that now crosses newly inserted protected media', () => {
    const mirror = '<p>Before target after.</p>';
    const suggestion = attachSuggestionSourceAnchors(mirror, [{
        id: 'new-media-conflict', originalSnippet: 'Before target after.', suggestedSnippet: 'Rewritten text.',
        explanation: 'Test', type: 'fix'
    } as any])[0];
    const container = document.createElement('div');
    container.innerHTML = '<p>Before <img src="data:image/png;base64,AAAA">target after.</p>';
    const accepted = smartReplace(container, suggestion.originalSnippet, suggestion.suggestedSnippet, {
        allowCrossBlock: true, sourceAnchors: suggestion.sourceAnchors
    });
    expect(accepted).toBe(false);
    expect(container.querySelector('img')).not.toBeNull();
    expect(container.textContent).toBe('Before target after.');
});
