import { GAP_SIZE } from '../../EditorConstants';

export interface EditableRootDimensions {
    pageHeightPx: number;
    mTop: number;
    blankFirstPage?: boolean;
}

/**
 * Keep contentEditable's editable children in block elements. Chromium can
 * leave a bare text node (or no child at all) after repeated Delete/Backspace.
 * The layout engine only paginates element children, so that state bypasses
 * page offsets and margin protection. Moving the original Text node preserves
 * any live Range anchored inside it.
 */
export function normalizeEditableRoot(root: HTMLElement): boolean {
    let changed = false;
    const directTextNodes = Array.from(root.childNodes).filter(
        node => node.nodeType === (root.ownerDocument.defaultView?.Node.TEXT_NODE ?? 3)
    );
    const selection = root.ownerDocument.defaultView?.getSelection();
    const savedAnchor = selection?.anchorNode && directTextNodes.some(node => node === selection.anchorNode) ? selection.anchorNode : null;
    const savedFocus = selection?.focusNode && directTextNodes.some(node => node === selection.focusNode) ? selection.focusNode : null;
    const savedAnchorOffset = selection?.anchorOffset ?? 0;
    const savedFocusOffset = selection?.focusOffset ?? 0;

    for (const node of directTextNodes) {
        const value = node.textContent ?? '';
        if (!value.trim()) {
            if (value.length === 0) {
                node.parentNode?.removeChild(node);
                changed = true;
            }
            continue;
        }
        const paragraph = root.ownerDocument.createElement('p');
        root.insertBefore(paragraph, node);
        paragraph.appendChild(node);
        changed = true;
    }

    // Moving a live text node can make the browser collapse its selection to the root.
    // Restore both endpoints after wrapping so Delete/Backspace does not lose the caret.
    if (selection && savedAnchor && savedFocus) {
        try {
            selection.removeAllRanges();
            selection.collapse(savedAnchor, Math.min(savedAnchorOffset, savedAnchor.textContent?.length ?? 0));
            if (savedFocus !== savedAnchor || savedFocusOffset !== savedAnchorOffset) {
                selection.extend(savedFocus, Math.min(savedFocusOffset, savedFocus.textContent?.length ?? 0));
            }
        } catch { /* an invalid browser range must not block editing */ }
    }

    const hasElementChild = Array.from(root.childNodes).some(
        node => node.nodeType === 1
    );
    const hasMeaningfulText = (root.textContent ?? '').trim().length > 0;
    if (!hasElementChild || (!hasMeaningfulText && root.children.length === 0)) {
        const paragraph = root.ownerDocument.createElement('p');
        paragraph.appendChild(root.ownerDocument.createElement('br'));
        root.replaceChildren(paragraph);
        changed = true;
    }

    return changed;
}

/**
 * A blank-first-page document must start its first editable block on page 2.
 * Detect when browser-native deletion has removed/reset that offset so the
 * editor can synchronously re-run pagination before accepting the next key.
 */
export function needsBlankFirstPageRepair(
    root: HTMLElement,
    dims: EditableRootDimensions
): boolean {
    if (!dims.blankFirstPage) return false;
    const firstBlock = root.firstElementChild as HTMLElement | null;
    if (!firstBlock) return true;
    const expectedTop = Math.round(dims.pageHeightPx) + GAP_SIZE + Math.round(dims.mTop);
    return firstBlock.offsetTop < expectedTop - 2;
}
