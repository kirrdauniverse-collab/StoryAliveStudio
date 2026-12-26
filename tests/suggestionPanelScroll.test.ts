import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sidebar = readFileSync(new URL('../components/TextEditorSidebar.tsx', import.meta.url), 'utf8');

test('whole suggestion panel scrolls with inline overflow guarantee', () => {
    assert.match(sidebar, /data-testid="suggestion-panel-scroll"/);
    assert.match(sidebar, /aria-label="Görgethető AI javaslatok"/);
    const panel = sidebar.slice(sidebar.indexOf('suggestion-panel-scroll'), sidebar.indexOf('suggestions.map'));
    assert.match(panel, /overflowY: 'auto'/);
    assert.match(panel, /minHeight: 0/);
    assert.match(panel, /scrollbarGutter: 'stable'/);
});

test('original (old) text is actually scrollable, not pointer-events-none', () => {
    const idx = sidebar.indexOf('data-testid="suggestion-original-scroll"');
    assert.notEqual(idx, -1);
    const block = sidebar.slice(idx, idx + 700);
    assert.match(block, /overflowY: 'auto'/);
    assert.match(block, /pointerEvents: 'auto'/);
    assert.doesNotMatch(block, /pointer-events-none/);
    assert.match(block, /tabIndex=\{0\}/);
});

test('nested preview wheel chains to the panel at its end', () => {
    assert.doesNotMatch(sidebar, /overscrollBehavior: 'contain',\s*\n\s*WebkitOverflowScrolling/);
});
