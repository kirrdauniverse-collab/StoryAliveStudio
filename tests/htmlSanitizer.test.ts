/**
 * tests/htmlSanitizer.test.ts
 *
 * Az 1. biztonsági kör (2026-12-11) regressziós tesztjei:
 * bizonyítják, hogy a tárolt XSS vektorok (<img onerror>, <script>,
 * javascript:-URL, <iframe>) NEM jutnak át a sanitizer láncon, miközben
 * a szerkesztő tördelőmotorja által használt szerkezet (span, class,
 * inline style, data-*) megmarad.
 *
 * Futtatás: `npx bun@1.2 test` (vagy `node --test` a tsx-szel).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

// ── jsdom globálok (MINDEN import ELŐTT) ──────────────────────────────
const dom = new JSDOM('<!doctype html><html><body></body></html>');
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).Node = dom.window.Node;
(globalThis as any).NodeFilter = dom.window.NodeFilter;
(globalThis as any).HTMLElement = dom.window.HTMLElement;
(globalThis as any).DOMParser = dom.window.DOMParser;

const {
    sanitizeEditorHtml,
    sanitizeSnippetHtml,
    stripSuggestionMarkers
} = await import('../components/editor/HtmlSanitizer');

const {
    sanitizeContent,
    cleanPasteHtml,
    cleanContentForExport
} = await import('../components/editor/ContentSanitizer');

/** A támadó minták — ezeknek SOHA nem szabad átjutniuk. */
const ATTACK_VECTORS = [
    '<img src="x" onerror="window.__hacked=1">',
    '<script>window.__hacked=1</script>',
    '<a href="javascript:alert(1)">katt</a>',
    '<iframe src="https://evil.example"></iframe>',
    '<object data="evil.swf"></object>',
    '<embed src="evil.swf">',
    '<svg onload="alert(1)"><circle /></svg>',
    '<div onmouseover="alert(1)">hover</div>',
    '<form action="https://evil.example"><input name="x"></form>'
];

const assertClean = (html: string, label: string) => {
    assert.doesNotMatch(html, /<script/i, `${label}: <script> átjutott`);
    assert.doesNotMatch(html, /<iframe/i, `${label}: <iframe> átjutott`);
    assert.doesNotMatch(html, /<object/i, `${label}: <object> átjutott`);
    assert.doesNotMatch(html, /<embed/i, `${label}: <embed> átjutott`);
    assert.doesNotMatch(html, /\son[a-z]+\s*=/i, `${label}: on* eseménykezelő átjutott`);
    assert.doesNotMatch(html, /javascript:/i, `${label}: javascript: URL átjutott`);
    assert.doesNotMatch(html, /<form/i, `${label}: <form> átjutott`);
    assert.doesNotMatch(html, /<svg/i, `${label}: <svg> átjutott`);
};

test('sanitizeEditorHtml: minden támadó vektor kiesik', () => {
    for (const vector of ATTACK_VECTORS) {
        const out = sanitizeEditorHtml(vector);
        assertClean(out, vector);
    }
});

test('sanitizeEditorHtml: a tördelőmotor szerkezete megmarad', () => {
    const input = '<p class="author" style="text-align:center;margin-top:444px" data-layout-shift-l="12">'
        + '<span data-instruction="háttér" class="instruction-highlight">szöveg</span>'
        + '<b>félkövér</b><i>dőlt</i></p>';
    const out = sanitizeEditorHtml(input);

    assert.match(out, /<p\b/, 'a <p> eltűnt');
    assert.match(out, /class="author"/, 'az osztály eltűnt');
    assert.match(out, /margin-top:\s*444px/, 'az inline stílus eltűnt');
    assert.match(out, /data-layout-shift-l="12"/, 'a layout data-* attribútum eltűnt');
    assert.match(out, /data-instruction="háttér"/, 'az instruction attribútum eltűnt');
    assert.match(out, /<b>félkövér<\/b>/, 'a félkövér eltűnt');
    assert.match(out, /<i>dőlt<\/i>/, 'a dőlt eltűnt');
});

test('sanitizeEditorHtml: a data: URL-es kép megmarad, az onerror nem', () => {
    const out = sanitizeEditorHtml('<img src="data:image/png;base64,AAAA" onerror="alert(1)" alt="kép">');
    assert.match(out, /src="data:image\/png;base64,AAAA"/, 'a beágyazott kép eltűnt');
    assert.doesNotMatch(out, /onerror/i, 'az onerror átjutott');
});

test('sanitizeSnippetHtml: szigorú fehérlista (p, b, i, em, strong, h1-h3, blockquote, br, ul, ol, li)', () => {
    const input = '<p>a <b>b</b> <i>i</i> <em>em</em> <strong>s</strong></p>'
        + '<h1>h1</h1><h2>h2</h2><h3>h3</h3><blockquote>q</blockquote><br>'
        + '<ul><li>1</li></ul><ol><li>2</li></ol>'
        + '<h4>h4</h4><span style="color:red">span</span>'
        + '<img src="x" onerror="alert(1)"><script>alert(2)</script>';
    const out = sanitizeSnippetHtml(input);

    assertClean(out, 'snippet');
    assert.match(out, /<h1>h1<\/h1>/, 'h1 eltűnt');
    assert.match(out, /<ul><li>1<\/li><\/ul>/, 'ul/li eltűnt');
    assert.match(out, /<blockquote>q<\/blockquote>/, 'blockquote eltűnt');
    assert.doesNotMatch(out, /<h4/i, 'h4 átjutott (nem fehérlistás)');
    assert.doesNotMatch(out, /<span/i, 'span átjutott (nem fehérlistás)');
    assert.doesNotMatch(out, /<img/i, 'img átjutott (nem fehérlistás)');
});

test('sanitizeContent (teljes lánc): a vektorok kiesnek, a bekezdés megmarad', () => {
    const input = '<p>Első bekezdés</p>'
        + '<img src="x" onerror="window.__hacked=1">'
        + '<script>window.__hacked=1</script>'
        + '<a href="javascript:alert(1)">link</a>';
    const out = sanitizeContent(input);
    assertClean(out, 'sanitizeContent');
    assert.match(out, /Első bekezdés/, 'a valódi szöveg elveszett');
});

test('cleanPasteHtml: a beillesztett HTML-ből kiesnek a vektorok', () => {
    const out = cleanPasteHtml('<p>szöveg</p><img src="x" onerror="alert(1)"><script>alert(2)</script>');
    assertClean(out, 'cleanPasteHtml');
    assert.match(out, /szöveg/, 'a valódi szöveg elveszett');
});

test('cleanContentForExport: az export sem tartalmaz kódvektort', () => {
    const out = cleanContentForExport('<p>szöveg</p><img src="x" onerror="alert(1)"><script>alert(2)</script>');
    assertClean(out, 'cleanContentForExport');
    assert.match(out, /szöveg/, 'a valódi szöveg elveszett');
});

test('sanitizeContent: üres bemenet a megszokott üres bekezdést adja', () => {
    assert.equal(sanitizeContent(''), '<p><br></p>');
});

test('AI suggestion markers are stripped without losing manuscript text', () => {
    const input = '<p>Before <span class="suggestion-marker" data-suggestion-id="s1">changed text</span> after</p>';
    const out = stripSuggestionMarkers(input);
    assert.match(out, /Before changed text after/);
    assert.doesNotMatch(out, /data-suggestion-id|suggestion-marker/);
});

test('cleanContentForExport removes transient AI suggestion markers', () => {
    const out = cleanContentForExport('<p>A <span class="suggestion-marker" data-suggestion-id="s2">B</span> C</p>');
    assert.match(out, /A B C/);
    assert.doesNotMatch(out, /data-suggestion-id|suggestion-marker/);
});
