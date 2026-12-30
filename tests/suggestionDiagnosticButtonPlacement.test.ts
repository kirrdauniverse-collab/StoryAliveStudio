import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sidebar = readFileSync(new URL('../components/TextEditorSidebar.tsx', import.meta.url), 'utf8');

test('diagnostic download button sits at the top of the suggestion card, before the preview', () => {
    const buttonIndex = sidebar.indexOf('data-testid="suggestion-diagnostic-download"');
    const previewIndex = sidebar.indexOf('Új Formátum Előnézet');
    const originalIndex = sidebar.indexOf('Eredeti (Formázatlan):');
    const explanationIndex = sidebar.indexOf('cleanText(s.explanation)');

    assert.notEqual(buttonIndex, -1, 'diagnostic button must exist on the suggestion card');
    assert.notEqual(previewIndex, -1);
    // The button must render before the tall (320px) formatting preview and
    // before the original-text/explanation blocks, so it is visible and
    // clickable without scrolling the card.
    assert.ok(buttonIndex < previewIndex, 'diagnostic button must precede the formatting preview');
    assert.ok(buttonIndex < originalIndex, 'diagnostic button must precede the original-text block');
    assert.ok(buttonIndex < explanationIndex, 'diagnostic button must precede the explanation');
});

test('diagnostic download button appears exactly once per suggestion card', () => {
    const occurrences = sidebar.split('data-testid="suggestion-diagnostic-download"').length - 1;
    assert.equal(occurrences, 1);
    assert.match(sidebar, /downloadSuggestionDiagnosticExport\(s\)/);
});

test('header diagnostic button exports the complete panel, including held-back candidates and logs', () => {
    const headerButtonIndex = sidebar.indexOf('data-testid="suggestion-diagnostic-download-header"');
    const scrollListIndex = sidebar.indexOf('data-testid="suggestion-panel-scroll"');
    assert.notEqual(headerButtonIndex, -1);
    assert.ok(headerButtonIndex < scrollListIndex, 'header diagnostic button must precede the scrollable list');
    assert.match(sidebar, /TELJES AI-DIAGNOSZTIKA LETÖLTÉSE/);
    assert.match(sidebar, /downloadFullSuggestionPanelDiagnosticExport\(/);
    assert.match(sidebar, /suggestions,\s*rejected,\s*projectId,\s*logger\.getLogs\(\)/);
});

test('dev server watches client files so patches do not serve a stale bundle', () => {
    const server = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(server, /watch:\s*null/);
    assert.match(server, /watch:\s*\{\}/);
});
