/**
 * components/editor/utils/storyContextUtils.ts — M11 (2026-11-13)
 * TEXTEDITOR-BONTÁS 1. LÉPÉS: a TextEditor.tsx-ből kinyert, tisztán DOM-/
 * szöveg-alapú segédfüggvények (kurzor-kontextus gépezet, A1/Kiro).
 * Viselkedés-változás NINCS — a kód byte-ra azonos a korábbi modul-szintű
 * definíciókkal, csak a helye és az exportja új.
 */

/** Kontextus-kivágás iránya a kurzorhoz képest (A1 — modál-vezérlő). */
export type StoryContextPosition = 'before' | 'around' | 'after';

/** Mondatkezdet-felismerő (magyar nagybetűkkel). */
export const STORY_SENTENCE_START = /(?<=[.?!…]\s+)[A-ZÁÉÍÓÖŐÚÜŰ]|^[A-ZÁÉÍÓÖŐÚÜŰ]/;

/** Kurzor offsetje a teljes szövegben (innerText-koordinátában); -1, ha nincs érvényes kurzor.
 *
 * A1/JAVÍTÁS (2026-11-08): a Range.toString() és az innerText koordináta-
 * rendszere eltér (az innerText blokthatáronként újsort tesz, a toString nem) — rácsos
 * tartalomnál (naptár/újság, több száz blokk) a numerikus offset több száz
 * karaktert csúszik és a kontextus a dokumentum ROSSZ részéről vágódik ki.
 * MEGOLDÁS: jelölő-karaktert szúrunk a kurzor helyére, az innerText-ből
 * keressük meg, majd eltávolítjuk — így a pozíció PONTOSAN innerText-
 * koordinátában értendő, az extractStoryContext pedig ugyanezen a szövegen fut.
 */
export const rangeToInnerTextOffset = (root: HTMLElement, range: Range): number => {
    try {
        const MARK = '\u0001';
        const r = range.cloneRange();
        r.collapse(true);
        const marker = document.createTextNode(MARK);
        r.insertNode(marker);
        const fullText = root.innerText || '';
        const idx = fullText.indexOf(MARK);
        marker.remove();
        root.normalize();
        return idx >= 0 ? idx : -1;
    } catch {
        return -1;
    }
};

export const getCaretTextOffset = (root: HTMLElement): number => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return -1;
    let range: Range | null = null;
    try { range = sel.getRangeAt(0); } catch { return -1; }
    if (!range || !root.contains(range.startContainer)) return -1;
    if (range.collapsed === false) return -1; // kijelölést máshol kezeljük
    return rangeToInnerTextOffset(root, range);
};

/** Mondathatár-igazított kontextus-kivágás a kurzor körül (Kiro extractContext). */
export const extractStoryContext = (
    fullText: string,
    cursorPos: number,
    wordCount: number,
    position: StoryContextPosition
): string => {
    if (!fullText.trim()) return '';
    const clamped = Math.max(0, Math.min(cursorPos, fullText.length));
    const beforeCursor = fullText.slice(0, clamped);
    const afterCursor = fullText.slice(clamped);
    let words: string[];
    switch (position) {
        case 'before': {
            const allWords = beforeCursor.trim().split(/\s+/).filter(Boolean);
            const slice = allWords.slice(-wordCount);
            const joined = slice.join(' ');
            const firstStart = joined.search(STORY_SENTENCE_START);
            words = firstStart > 0 ? joined.slice(firstStart).split(/\s+/).filter(Boolean) : slice;
            break;
        }
        case 'after': {
            const allWords = afterCursor.trim().split(/\s+/).filter(Boolean);
            const slice = allWords.slice(0, wordCount);
            const joined = slice.join(' ');
            const lastEnd = joined.search(/[.?!…][^.?!…]*$/);
            if (lastEnd > 0) {
                const endMatch = joined.slice(lastEnd).match(/^[.?!…]+/);
                const cutAt = lastEnd + (endMatch?.[0].length ?? 1);
                words = joined.slice(0, cutAt).split(/\s+/).filter(Boolean);
            } else {
                // Mondathatár-nyújtás max +50 szó (Kiro-minta)
                const extended = [...slice];
                const remaining = allWords.slice(wordCount, wordCount + 50);
                for (const w of remaining) { extended.push(w); if (/[.?!…]$/.test(w)) break; }
                words = extended;
            }
            break;
        }
        default: {
            const half = Math.floor(wordCount / 2);
            const bWords = beforeCursor.trim().split(/\s+/).filter(Boolean);
            const aWords = afterCursor.trim().split(/\s+/).filter(Boolean);
            const bSlice = bWords.slice(-half);
            const bJoined = bSlice.join(' ');
            const bStart = bJoined.search(STORY_SENTENCE_START);
            const cleanBefore = bStart > 0 ? bJoined.slice(bStart).split(/\s+/).filter(Boolean) : bSlice;
            const aSlice = aWords.slice(0, wordCount - half);
            const aJoined = aSlice.join(' ');
            const aLastEnd = aJoined.search(/[.?!…][^.?!…]*$/);
            let cleanAfter: string[];
            if (aLastEnd > 0) {
                const endMatch = aJoined.slice(aLastEnd).match(/^[.?!…]+/);
                const cutAt = aLastEnd + (endMatch?.[0].length ?? 1);
                cleanAfter = aJoined.slice(0, cutAt).split(/\s+/).filter(Boolean);
            } else {
                const extended = [...aSlice];
                const remaining = aWords.slice(wordCount - half, wordCount - half + 50);
                for (const w of remaining) { extended.push(w); if (/[.?!…]$/.test(w)) break; }
                cleanAfter = extended;
            }
            words = [...cleanBefore, ...cleanAfter];
        }
    }
    return words.join(' ');
};
