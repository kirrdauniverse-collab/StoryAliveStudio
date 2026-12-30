import type { AIFixSuggestion } from '../../types';

/**
 * TEMPORARY diagnostic export for formatting suggestions.
 *
 * The normal run log deliberately stores only lengths/hashes, never the
 * manuscript or the model's full answer. This explicit, user-triggered JSON
 * download is the opposite: it contains the complete raw model response for
 * every formatting chunk attached to the suggestion, the exact source chunk,
 * the parsed response, the final suggested HTML, an inventory of every HTML
 * element in that suggestion, and a snapshot of the live editor elements
 * surrounding the suggestion marker. It is meant to be sent back for one
 * concrete layout investigation and then removed.
 */

const MAX_INVENTORY_ELEMENTS = 2000;
const MAX_ATTRIBUTE_VALUE = 1000;
const MAX_TEXT_PREVIEW = 240;
const MAX_SIBLING_HTML = 4000;
const MAX_FOCUS_CONTEXT = 1600;

/** The layout break is reproducible immediately before this dialogue line. */
export const DIAGNOSTIC_FOCUS_PHRASE = 'Hol voltál ilyen sokáig?';

const truncate = (value: unknown, max = MAX_ATTRIBUTE_VALUE): string => {
    const text = String(value ?? '');
    return text.length > max ? `${text.slice(0, max)}…[truncated ${text.length - max} chars]` : text;
};

const normalizeText = (value: unknown): string => String(value ?? '').replace(/\s+/g, ' ').trim();

const safeAttributeValue = (name: string, value: string): string => {
    // A diagnostic file must identify wrappers, not carry embedded media or
    // duplicate the whole original snippet from a marker attribute.
    if (/^data:/i.test(value) || /^blob:/i.test(value)) {
        return `[${value.slice(0, 32)}… omitted, ${value.length} chars]`;
    }
    if (name === 'data-suggestion-original') {
        return `[omitted duplicate original HTML, ${value.length} chars]`;
    }
    return truncate(value);
};

export interface DiagnosticElementDescriptor {
    path?: string;
    parentPath?: string | null;
    tag: string;
    className: string;
    style: string;
    attributes: Record<string, string>;
    openingTag: string;
    textPreview: string;
    childElementCount: number;
    rect?: { left: number; top: number; width: number; height: number };
    computed?: Record<string, string>;
}

const describeElement = (
    element: Element,
    path?: string,
    parentPath?: string | null,
    includeLiveGeometry = false,
): DiagnosticElementDescriptor => {
    const attributes: Record<string, string> = {};
    Array.from(element.attributes).forEach(attr => {
        attributes[attr.name] = safeAttributeValue(attr.name, attr.value);
    });
    const attributeText = Object.entries(attributes)
        .map(([name, value]) => ` ${name}="${value.replace(/"/g, '&quot;')}"`)
        .join('');

    const descriptor: DiagnosticElementDescriptor = {
        ...(path ? { path, parentPath: parentPath ?? null } : {}),
        tag: element.tagName.toLowerCase(),
        className: typeof element.className === 'string' ? element.className : '',
        style: element.getAttribute('style') || '',
        attributes,
        openingTag: `<${element.tagName.toLowerCase()}${attributeText}>`,
        textPreview: truncate(normalizeText(element.textContent), MAX_TEXT_PREVIEW),
        childElementCount: element.childElementCount,
    };

    if (includeLiveGeometry) {
        try {
            const rect = element.getBoundingClientRect();
            descriptor.rect = {
                left: Math.round(rect.left),
                top: Math.round(rect.top),
                width: Math.round(rect.width),
                height: Math.round(rect.height),
            };
        } catch { /* geometry is diagnostic-only */ }
        try {
            const view = element.ownerDocument.defaultView;
            const computed = view?.getComputedStyle(element as HTMLElement);
            if (computed) {
                descriptor.computed = {
                    display: computed.display,
                    position: computed.position,
                    float: computed.float,
                    width: computed.width,
                    maxWidth: computed.maxWidth,
                    marginLeft: computed.marginLeft,
                    marginRight: computed.marginRight,
                    paddingLeft: computed.paddingLeft,
                    paddingRight: computed.paddingRight,
                    textIndent: computed.textIndent,
                    transform: computed.transform,
                    columnCount: computed.columnCount,
                    columnWidth: computed.columnWidth,
                    overflowX: computed.overflowX,
                    boxSizing: computed.boxSizing,
                };
            }
        } catch { /* computed style is diagnostic-only */ }
    }
    return descriptor;
};

/** Every element in an HTML fragment, with parent paths showing wrappers. */
export const collectHtmlElementInventory = (html: string, doc: Document = document) => {
    const container = doc.createElement('div');
    container.innerHTML = String(html || '');
    const elements: DiagnosticElementDescriptor[] = [];
    let truncated = false;

    const visit = (parent: Element, parentPath: string | null) => {
        Array.from(parent.children).forEach((child, index) => {
            if (elements.length >= MAX_INVENTORY_ELEMENTS) {
                truncated = true;
                return;
            }
            const path = parentPath ? `${parentPath}/${index}` : String(index);
            elements.push(describeElement(child, path, parentPath));
            visit(child, path);
        });
    };
    visit(container, null);

    return {
        elementCount: elements.length,
        truncated,
        topLevelTags: Array.from(container.children).map(el => el.tagName.toLowerCase()),
        elements,
    };
};

const ancestorChain = (element: Element, root: Element): DiagnosticElementDescriptor[] => {
    const chain: DiagnosticElementDescriptor[] = [];
    let current: Element | null = element;
    while (current) {
        chain.push(describeElement(current, undefined, undefined, true));
        if (current === root) break;
        current = current.parentElement;
    }
    return chain;
};

const siblingSnapshot = (element: Element | null) => element ? {
    ...describeElement(element, undefined, undefined, true),
    outerHtmlPreview: truncate(element.outerHTML, MAX_SIBLING_HTML),
} : null;

const isSuspiciousSurroundingBlock = (element: Element): boolean => {
    const tag = element.tagName.toLowerCase();
    const style = element.getAttribute('style') || '';
    return ['blockquote', 'ul', 'ol', 'table', 'figure', 'pre'].includes(tag)
        || /(?:margin|padding|width|max-width|float|transform|column|display\s*:\s*(?:flex|grid|table))/i.test(style)
        || !!element.querySelector('blockquote, ul, ol, table, figure, pre, [style*="margin"], [style*="padding"], [style*="width"], [style*="float"], [style*="transform"], [style*="column"]');
};

/**
 * Snapshot the live editor around the suggestion. Whole-document formatting
 * suggestions often have no single marker (cross-block ranges are left
 * unmarked), so in that case suspicious top-level wrappers are captured too.
 */
export const captureLiveSurroundingElements = (suggestion: AIFixSuggestion, doc: Document = document) => {
    const editors = Array.from(doc.querySelectorAll('.editor-content'));
    const editor = editors.find(el => el.getAttribute('contenteditable') !== null)
        || editors.sort((a, b) => (b.textContent?.length || 0) - (a.textContent?.length || 0))[0]
        || null;
    if (!editor) {
        return { editorFound: false, markerFound: false, ancestors: [], suspiciousTopLevelBlocks: [] };
    }

    const marker = Array.from(editor.querySelectorAll('[data-suggestion-id]'))
        .find(el => el.getAttribute('data-suggestion-id') === suggestion.id) || null;

    const suspiciousTopLevelBlocks = Array.from(editor.children)
        .map((element, index) => ({ element, index }))
        .filter(({ element }) => isSuspiciousSurroundingBlock(element))
        .slice(0, 100)
        .map(({ element, index }) => ({
            topLevelIndex: index,
            element: describeElement(element, String(index), null, true),
            ancestors: ancestorChain(element, editor),
            outerHtmlPreview: truncate(element.outerHTML, MAX_SIBLING_HTML),
        }));

    return {
        editorFound: true,
        editor: describeElement(editor, undefined, undefined, true),
        markerFound: !!marker,
        marker: marker ? {
            element: describeElement(marker, undefined, undefined, true),
            ancestors: ancestorChain(marker, editor),
            previousSibling: siblingSnapshot(marker.previousElementSibling),
            nextSibling: siblingSnapshot(marker.nextElementSibling),
            parent: marker.parentElement ? {
                element: describeElement(marker.parentElement, undefined, undefined, true),
                ancestors: ancestorChain(marker.parentElement, editor),
                previousSibling: siblingSnapshot(marker.parentElement.previousElementSibling),
                nextSibling: siblingSnapshot(marker.parentElement.nextElementSibling),
            } : null,
        } : null,
        suspiciousTopLevelBlocks,
    };
};


const findPhraseContexts = (label: string, text: string) => {
    const source = String(text || '');
    const contexts = [];
    let from = 0;
    while (contexts.length < 10) {
        const index = source.indexOf(DIAGNOSTIC_FOCUS_PHRASE, from);
        if (index < 0) break;
        contexts.push({
            label,
            index,
            before: source.slice(Math.max(0, index - MAX_FOCUS_CONTEXT), index),
            phrase: DIAGNOSTIC_FOCUS_PHRASE,
            after: source.slice(index + DIAGNOSTIC_FOCUS_PHRASE.length, index + DIAGNOSTIC_FOCUS_PHRASE.length + MAX_FOCUS_CONTEXT),
        });
        from = index + DIAGNOSTIC_FOCUS_PHRASE.length;
    }
    return contexts;
};

const elementPathWithin = (element: Element, root: Element): string => {
    const parts: number[] = [];
    let current: Element | null = element;
    while (current && current !== root) {
        const parent: Element | null = current.parentElement;
        if (!parent) break;
        parts.unshift(Array.from(parent.children).indexOf(current));
        current = parent;
    }
    return parts.join('/');
};

const surroundingBlockSnapshot = (element: Element, root: Element, live: boolean) => {
    const block = element.closest('p, div, h1, h2, h3, h4, h5, h6, blockquote, li, td, th, pre, figure') || element;
    // The break may be caused by a wrapper above the inner paragraph, so the
    // preceding context must be read at the top-level block containing the
    // phrase, not only among the inner paragraph's siblings.
    let topLevelBlock: Element = block;
    while (topLevelBlock.parentElement && topLevelBlock.parentElement !== root) {
        topLevelBlock = topLevelBlock.parentElement;
    }
    const siblings = topLevelBlock.parentElement ? Array.from(topLevelBlock.parentElement.children) : [topLevelBlock];
    const blockIndex = siblings.indexOf(topLevelBlock);
    const snapshot = (candidate: Element, offset: number) => ({
        offsetFromFocusBlock: offset,
        path: elementPathWithin(candidate, root),
        element: describeElement(candidate, elementPathWithin(candidate, root), null, live),
        outerHtmlPreview: truncate(candidate.outerHTML, MAX_SIBLING_HTML),
    });
    return {
        focusBlock: snapshot(block, 0),
        topLevelFocusBlock: snapshot(topLevelBlock, 0),
        previousBlocks: siblings
            .slice(Math.max(0, blockIndex - 5), blockIndex)
            .map((candidate, index, list) => snapshot(candidate, index - list.length)),
        nextBlocks: siblings
            .slice(blockIndex + 1, blockIndex + 3)
            .map((candidate, index) => snapshot(candidate, index + 1)),
    };
};

const findPhraseInDom = (label: string, root: Element, live: boolean) => {
    const doc = root.ownerDocument;
    const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
    const matches = [];
    let node: Node | null;
    while ((node = walker.nextNode()) && matches.length < 10) {
        const text = node.textContent || '';
        const index = text.indexOf(DIAGNOSTIC_FOCUS_PHRASE);
        if (index < 0 || !node.parentElement) continue;
        const parent = node.parentElement;
        matches.push({
            label,
            textNode: {
                text,
                phraseIndex: index,
                beforeInTextNode: text.slice(Math.max(0, index - MAX_FOCUS_CONTEXT), index),
                afterInTextNode: text.slice(index + DIAGNOSTIC_FOCUS_PHRASE.length, index + DIAGNOSTIC_FOCUS_PHRASE.length + MAX_FOCUS_CONTEXT),
            },
            parent: describeElement(parent, elementPathWithin(parent, root), null, live),
            ancestors: ancestorChain(parent, root),
            previousSibling: siblingSnapshot(parent.previousElementSibling),
            nextSibling: siblingSnapshot(parent.nextElementSibling),
            surroundingBlocks: surroundingBlockSnapshot(parent, root, live),
        });
    }
    return matches;
};

const focusInHtmlFragment = (label: string, html: string, doc: Document) => {
    const container = doc.createElement('div');
    container.innerHTML = String(html || '');
    return {
        rawHtmlContexts: findPhraseContexts(label, html),
        domMatches: findPhraseInDom(label, container, false),
    };
};

/**
 * Highlighted environment around the reproducible break point. This is kept
 * separate from the general inventory so the preceding dialogue/block and
 * every wrapper around the phrase can be inspected without searching the
 * whole export first.
 */
export const captureFocusPhraseEnvironment = (suggestion: AIFixSuggestion, doc: Document = document) => {
    const editors = Array.from(doc.querySelectorAll('.editor-content'));
    const editor = editors.find(el => el.getAttribute('contenteditable') !== null)
        || editors.sort((a, b) => (b.textContent?.length || 0) - (a.textContent?.length || 0))[0]
        || null;
    return {
        phrase: DIAGNOSTIC_FOCUS_PHRASE,
        note: 'A margóhiba közvetlenül e párbeszédsor előtt jelentkezik; az előző blokkok és minden körülvevő HTML-elem kiemelten szerepel.',
        originalHtml: focusInHtmlFragment('suggestion.originalSnippetHtml', suggestion.originalSnippet, doc),
        suggestedHtml: focusInHtmlFragment('suggestion.suggestedSnippetHtml', suggestion.suggestedSnippet, doc),
        chunks: (suggestion.diagnosticExport?.chunks || []).map(chunk => ({
            chunkIndex: chunk.chunkIndex,
            chunkCount: chunk.chunkCount,
            providerId: chunk.providerId,
            modelId: chunk.modelId,
            sourceChunkContexts: findPhraseContexts(`chunk-${chunk.chunkIndex}.sourceChunk`, chunk.sourceChunk),
            rawModelResponseContexts: findPhraseContexts(`chunk-${chunk.chunkIndex}.rawModelResponse`, chunk.rawModelResponse),
            parsedModelResponseContexts: findPhraseContexts(
                `chunk-${chunk.chunkIndex}.parsedModelResponse`,
                JSON.stringify(chunk.parsedModelResponse),
            ),
            parsedSuggestedHtml: Array.isArray(chunk.parsedModelResponse)
                ? chunk.parsedModelResponse.map((item: any, itemIndex: number) => ({
                    itemIndex,
                    ...focusInHtmlFragment(
                        `chunk-${chunk.chunkIndex}.parsed[${itemIndex}].suggestedSnippet`,
                        String(item?.suggestedSnippet || ''),
                        doc,
                    ),
                }))
                : [],
        })),
        liveEditor: editor ? {
            editorFound: true,
            domMatches: findPhraseInDom('liveEditor', editor, true),
        } : { editorFound: false, domMatches: [] },
    };
};

export const buildSuggestionDiagnosticExport = (
    suggestion: AIFixSuggestion,
    doc: Document = document,
    exportedAt = new Date().toISOString(),
) => ({
    kind: 'storyalive-temporary-suggestion-diagnostic',
    version: 1,
    temporary: true,
    exportedAt,
    warning: 'Ez a fájl a kéziratrészletet és a modell teljes nyers válaszát tartalmazza. Csak a hibakereséshez használd.',
    suggestion: {
        id: suggestion.id,
        type: suggestion.type,
        chunkIndex: suggestion.chunkIndex ?? null,
        chunkCount: suggestion.chunkCount ?? null,
        explanation: suggestion.explanation,
        validationWarning: suggestion.validationWarning ?? null,
        originalSnippetHtml: suggestion.originalSnippet,
        suggestedSnippetHtml: suggestion.suggestedSnippet,
    },
    // Full raw responses are attached during generation. Older/restored
    // suggestions may not have them; the export says so explicitly instead
    // of pretending the final snippet is the model's raw answer.
    rawModelResponsesAvailable: !!suggestion.diagnosticExport?.chunks?.length,
    chunks: suggestion.diagnosticExport?.chunks || [],
    focusPhraseEnvironment: captureFocusPhraseEnvironment(suggestion, doc),
    suggestedHtmlElements: collectHtmlElementInventory(suggestion.suggestedSnippet, doc),
    originalHtmlElements: collectHtmlElementInventory(suggestion.originalSnippet, doc),
    liveSurroundingElements: captureLiveSurroundingElements(suggestion, doc),
});

/**
 * Complete panel export: every visible suggestion, every held-back candidate,
 * all attached raw model chunks, and the current retained application log.
 * This is explicitly user-triggered because it may contain manuscript text.
 */
export const downloadFullSuggestionPanelDiagnosticExport = (
    suggestions: AIFixSuggestion[],
    rejected: AIFixSuggestion[] = [],
    projectId = '',
    runLogs: unknown[] = [],
): string => {
    const exportedAt = new Date().toISOString();
    const entries = [
        ...suggestions.map((suggestion, index) => ({
            status: 'visible-suggestion',
            index,
            diagnostic: buildSuggestionDiagnosticExport(suggestion, document, exportedAt),
        })),
        ...rejected.map((suggestion, index) => ({
            status: 'held-back-candidate',
            index,
            diagnostic: buildSuggestionDiagnosticExport(suggestion, document, exportedAt),
        })),
    ];
    const payload = {
        kind: 'storyalive-full-ai-panel-diagnostic',
        version: 1,
        exportedAt,
        projectId,
        summary: {
            visibleSuggestionCount: suggestions.length,
            heldBackCandidateCount: rejected.length,
            totalCandidateCount: entries.length,
            candidatesWithRawModelResponses: entries.filter(entry =>
                entry.diagnostic.rawModelResponsesAvailable
            ).length,
            retainedLogEntryCount: runLogs.length,
            note: 'A naplóbejegyzések a Logger által megőrzött állapotot tartalmazzák; a naplózás kikapcsolt állapotában nem minden információ kerül rögzítésre.',
        },
        candidates: entries,
        applicationLogs: runLogs,
        privacyWarning: 'A fájl kéziratrészleteket, modellválaszokat és alkalmazásnaplókat tartalmazhat. Megosztás előtt ellenőrizd a tartalmát.',
    };
    const safeProjectId = String(projectId || 'projekt').replace(/[^a-z0-9_-]+/gi, '-');
    const stamp = exportedAt.replace(/[:.]/g, '-');
    const filename = 'storyalive-teljes-ai-diagnosztika-' + safeProjectId + '-' + stamp + '.json';
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return filename;
};

export const downloadSuggestionDiagnosticExport = (suggestion: AIFixSuggestion): string => {
    const payload = buildSuggestionDiagnosticExport(suggestion);
    const safeId = String(suggestion.id || 'javaslat').replace(/[^a-z0-9_-]+/gi, '-');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `storyalive-diagnosztika-${safeId}-${stamp}.json`;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return filename;
};
