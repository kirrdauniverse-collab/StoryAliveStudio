import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM(`<!doctype html><html><body>
  <div class="editor-content" contenteditable="true">
    <p>Otthon a testvére, Péter már várta.</p>
    <blockquote class="shifted" style="margin-left:180px;padding-left:40px">
      <p><span data-suggestion-id="merged-format-test" data-suggestion-original="duplicate">- Hol voltál ilyen sokáig? - kérdezte Péter.</span></p>
    </blockquote>
    <p>After</p>
  </div>
</body></html>`);
(globalThis as any).window = dom.window;
(globalThis as any).document = dom.window.document;
(globalThis as any).Node = dom.window.Node;
(globalThis as any).NodeFilter = dom.window.NodeFilter;
const storage = new Map<string, string>();
(globalThis as any).localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
};

const {
    buildSuggestionDiagnosticExport,
    collectHtmlElementInventory,
} = await import('../services/ai/suggestionDiagnosticExport');
const { aggregateFormatSuggestions } = await import('../services/ai/formatSuggestionAggregation');
const { saveRunCheckpoint, loadRunCheckpoint } = await import('../services/ai/runLog');

const raw = JSON.stringify([{
    originalSnippet: '<p>Anna text</p>',
    suggestedSnippet: '<p>Otthon a testvére, Péter már várta.</p><blockquote class="shifted" style="margin-left:180px"><p>- Hol voltál ilyen sokáig? - kérdezte Péter.</p></blockquote>',
    explanation: 'Formázva.',
}]) + '\nFULL_RAW_RESPONSE_TAIL';

const suggestion: any = {
    id: 'merged-format-test',
    originalSnippet: '<p>Otthon a testvére, Péter már várta.</p><p>- Hol voltál ilyen sokáig? - kérdezte Péter.</p>',
    suggestedSnippet: '<p>Otthon a testvére, Péter már várta.</p><blockquote class="shifted" style="margin-left:180px;padding-left:40px"><ul><li><p>- Hol voltál ilyen sokáig? - kérdezte Péter.</p></li></ul></blockquote>',
    explanation: 'Formázva.',
    type: 'Formázás',
    diagnosticExport: {
        version: 1,
        temporary: true,
        chunks: [{
            chunkIndex: 0,
            chunkCount: 1,
            mode: 'format',
            providerId: 'puter',
            modelId: 'puter/gemini-3.1-flash-lite-preview',
            capturedAt: '2026-12-26T17:00:00.000Z',
            sourceChunk: '<p>Otthon a testvére, Péter már várta.</p><p>- Hol voltál ilyen sokáig? - kérdezte Péter.</p>',
            rawModelResponse: raw,
            parsedModelResponse: JSON.parse(raw.split('\n')[0]),
        }],
    },
};

test('diagnostic export preserves the complete raw model response', () => {
    const exported: any = buildSuggestionDiagnosticExport(suggestion, document, '2026-12-26T17:01:00.000Z');
    assert.equal(exported.rawModelResponsesAvailable, true);
    assert.equal(exported.chunks[0].rawModelResponse, raw);
    assert.match(exported.chunks[0].sourceChunk, /Hol voltál ilyen sokáig/);
    assert.equal(exported.chunks[0].providerId, 'puter');
});

test('diagnostic export inventories suggested HTML wrappers with parent paths', () => {
    const inventory = collectHtmlElementInventory(suggestion.suggestedSnippet, document);
    assert.deepEqual(inventory.elements.map((el: any) => [el.path, el.parentPath, el.tag]), [
        ['0', null, 'p'],
        ['1', null, 'blockquote'],
        ['1/0', '1', 'ul'],
        ['1/0/0', '1/0', 'li'],
        ['1/0/0/0', '1/0/0', 'p'],
    ]);
    assert.equal(inventory.elements[1].className, 'shifted');
    assert.match(inventory.elements[1].style, /margin-left:180px/);
    assert.match(inventory.elements[1].openingTag, /<blockquote/);
});

test('diagnostic export captures live surrounding ancestors and siblings', () => {
    const exported: any = buildSuggestionDiagnosticExport(suggestion, document);
    const live = exported.liveSurroundingElements;
    assert.equal(live.editorFound, true);
    assert.equal(live.markerFound, true);
    assert.deepEqual(live.marker.ancestors.map((el: any) => el.tag), ['span', 'p', 'blockquote', 'div']);
    assert.equal(live.marker.ancestors[2].className, 'shifted');
    assert.match(live.marker.ancestors[2].style, /margin-left:180px/);
    assert.equal(live.marker.parent.previousSibling, null);
    assert.equal(live.marker.parent.ancestors[1].tag, 'blockquote');
    assert.equal(live.suspiciousTopLevelBlocks[0].element.tag, 'blockquote');
    assert.equal(live.marker.element.attributes['data-suggestion-original'].includes('omitted duplicate'), true);
});

test('merged formatting suggestion keeps every chunk diagnostic in order', () => {
    const chunkSuggestion = (id: string, chunkIndex: number): any => ({
        id,
        originalSnippet: `<p>${id}</p>`,
        suggestedSnippet: `<p>${id} formatted</p>`,
        explanation: 'Formázva.',
        type: 'Formázás',
        chunkIndex,
        chunkCount: 2,
        diagnosticExport: {
            version: 1,
            temporary: true,
            chunks: [{
                chunkIndex,
                chunkCount: 2,
                mode: 'format',
                providerId: 'puter',
                modelId: 'gemini',
                capturedAt: '2026-12-26T17:00:00.000Z',
                sourceChunk: `<p>${id}</p>`,
                rawModelResponse: `raw-${chunkIndex}`,
                parsedModelResponse: [],
            }],
        },
    });
    const merged = aggregateFormatSuggestions(
        [chunkSuggestion('b', 1), chunkSuggestion('a', 0)],
        '<p>a</p><p>b</p>',
        0,
        2,
        ['<p>a</p>', '<p>b</p>'],
    );
    assert.deepEqual(
        merged[0].diagnosticExport?.chunks.map(chunk => chunk.rawModelResponse),
        ['raw-0', 'raw-1'],
    );
});

test('emergency checkpoint preserves full diagnostics until explicitly cleared', () => {
    saveRunCheckpoint([suggestion], 1, 1, 'diagnostic-project');
    const loaded = loadRunCheckpoint('diagnostic-project');
    assert.equal(loaded?.suggestions[0].id, suggestion.id);
    assert.equal(loaded?.checkpointVersion, 2);
    assert.equal(loaded?.suggestions[0].diagnosticExport.chunks[0].rawModelResponse, raw);
    assert.equal(JSON.stringify(loaded).includes('FULL_RAW_RESPONSE_TAIL'), true);
});


test('diagnostic export highlights environment immediately before the reproducible dialogue break', () => {
    const exported: any = buildSuggestionDiagnosticExport(suggestion, document);
    const focus = exported.focusPhraseEnvironment;
    assert.equal(focus.phrase, 'Hol voltál ilyen sokáig?');
    assert.match(focus.chunks[0].rawModelResponseContexts[0].before, /Otthon a testvére/);
    assert.match(focus.chunks[0].sourceChunkContexts[0].before, /Otthon a testvére/);
    assert.equal(focus.suggestedHtml.domMatches[0].ancestors.map((el: any) => el.tag).join(','), 'p,li,ul,blockquote,div');
    assert.match(focus.suggestedHtml.domMatches[0].surroundingBlocks.previousBlocks[0].outerHtmlPreview, /Otthon a testvére/);
    assert.equal(focus.liveEditor.domMatches[0].ancestors.map((el: any) => el.tag).join(','), 'span,p,blockquote,div');
    assert.match(focus.liveEditor.domMatches[0].surroundingBlocks.previousBlocks[0].outerHtmlPreview, /Otthon a testvére/);
});
