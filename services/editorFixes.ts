// Pure helpers for the 2026-12-14 evening-test fixes (unit-tested).
export const cssPropertyName = (prop: string): string =>
  prop.replace(/[A-Z]/g, c => '-' + c.toLowerCase());

const norm = (s: string) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();

export interface TocEntryLike { text: string; level: number; pageNumber: number; nextPageNumber: number; }

/** Drop consecutive duplicate TOC entries (same normalized text+level). */
export function dedupeTocEntries<T extends TocEntryLike>(entries: T[]): T[] {
  const out: T[] = [];
  for (const e of entries) {
    const prev = out[out.length - 1];
    if (prev && norm(prev.text) === norm(e.text) && prev.level === e.level) continue;
    out.push(e);
  }
  return out;
}

/** Pages the TOC itself occupies when placed at the start (0 at end). */
export function tocPageOffset(placement: 'start' | 'end', entryCount: number, fontSize: number, usableHeightPx: number): number {
  if (placement !== 'start' || entryCount === 0) return 0;
  const entryH = Math.max(14, fontSize * 0.85) * 1.9;
  const titleH = fontSize * 1.8 * 2.2;
  const usable = Math.max(200, usableHeightPx || 700);
  return Math.max(1, Math.ceil((titleH + entryCount * entryH) / usable));
}

const stripTags = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ');

/** Remove a leading heading that duplicates the title App would prepend. */
export function stripDuplicateLeadingTitle(content: string, title?: string): string {
  if (!title || !content) return content;
  const m = content.match(/^\s*<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>\s*/i);
  if (m && norm(stripTags(m[1])) === norm(title)) return content.slice(m[0].length);
  return content;
}

/** Models that must never be chosen for a text task (blurb etc.). */
export function isNonTextModelId(id: string): boolean {
  const n = (id || '').toLowerCase();
  return /(^|[/:_-])(sfx|tts|speech|voice|audio|music|embedding|embed|image|imagen|flux|video|veo)([/:_-]|$)/.test(n)
    || n.includes('text-embedding') || n.includes('-tts') || n.includes('sfx-');
}

/** Cover title/author follow project unless user customised them away
 *  from the previous project values. */
export function syncCoverField(current: string | undefined, prevProject: string | undefined, nextProject: string | undefined, fallback = ''): string {
  const cur = (current || '').trim();
  if (!cur || cur === (prevProject || '').trim() || cur === fallback) return nextProject || fallback;
  return current || fallback;
}

// ─────────────────────────────────────────────────────────────────────────
// 2026-12-15: betűtípus/betűméret alkalmazása kijelölésre.
//
// Gyökérok (2026-12-14 éjszakai teszt: „mozdult” + Courier New → kijelölés
// elveszett, legördülő visszaállt Times New Romanra, nézet a dokumentum
// elejére ugrott): az exec() ELŐBB állította vissza a kijelölést, és csak
// UTÁNA hívott focus()-t a contentEditable-re. Amikor a fókusz a toolbar
// <select>-jén volt, a focus() a böngészőben a kurzort a dokumentum
// elejére teszi / összeomlasztja — a frissen visszaállított kijelölés
// megsemmisült, mielőtt bárki leolvasta volna. Így nem volt alkalmazható
// range (a font nem változott), a handleInput komfort-görgetése a
// dokumentum elején lévő kurzorhoz ugrott, a késleltetett
// updateToolbarState pedig ott Times New Romant olvasott vissza a
// legördülőbe. A sorrend ezért: scroll mentése → focus(preventScroll) →
// kijelölés visszaállítása → érték alkalmazása → kijelölés szinkron
// visszaállítása offsetekből → scroll visszaállítása.
// ─────────────────────────────────────────────────────────────────────────

export interface SelectionOffsets { start: number; end: number; }

/** Karakter-offsetek a root teljes szövegéhez képest (DOM-függetlenek,
 *  extractContents / újratördelés után is érvényesek). */
export function selectionOffsetsInRoot(root: Node, range: Range): SelectionOffsets | null {
  const doc = root.ownerDocument;
  if (!doc) return null;
  if (root !== range.commonAncestorContainer && !root.contains(range.commonAncestorContainer)) return null;
  try {
    const pre = doc.createRange();
    pre.selectNodeContents(root);
    pre.setEnd(range.startContainer, range.startOffset);
    const start = pre.toString().length;
    const end = start + range.toString().length;
    return { start, end };
  } catch { return null; }
}

/** Kijelölés visszaállítása karakter-offsetekből. */
export function restoreSelectionFromOffsetsInRoot(root: HTMLElement, start: number, end: number): boolean {
  const doc = root.ownerDocument;
  const view = doc?.defaultView;
  const sel = view?.getSelection();
  if (!doc || !sel) return false;
  const findNode = (target: number): { node: Node; offset: number } | null => {
    const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
    let pos = 0;
    let node: Node | null;
    let lastNode: Node | null = null;
    let lastLen = 0;
    while ((node = walker.nextNode())) {
      lastNode = node;
      lastLen = node.textContent?.length || 0;
      if (pos + lastLen >= target) {
        return { node, offset: Math.max(0, Math.min(target - pos, lastLen)) };
      }
      pos += lastLen;
    }
    if (lastNode) return { node: lastNode, offset: lastLen };
    return null;
  };
  const s = findNode(start);
  const e = findNode(end);
  if (!s || !e) return false;
  try {
    const range = doc.createRange();
    range.setStart(s.node, s.offset);
    range.setEnd(e.node, e.offset);
    sel.removeAllRanges();
    sel.addRange(range);
    return true;
  } catch { return false; }
}

/** A kijelölés első tényleges szövegcsomópontját tartalmazó elem — a
 *  toolbar-állapot (betűtípus/méret) leolvasásához. Határon álló
 *  kijelölésnél a startContainer szülője a KÖRNYEZŐ bekezdés lehet
 *  (Times New Roman), miközben a kijelölt szöveg már Courier-spanban
 *  van; ilyenkor a legördülő tévesen állna vissza. */
export function elementAtSelectionStart(root: HTMLElement, range: Range): HTMLElement | null {
  const offsets = selectionOffsetsInRoot(root, range);
  const doc = root.ownerDocument;
  if (!offsets || !doc) return null;
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  let pos = 0;
  let node: Node | null;
  let last: Node | null = null;
  while ((node = walker.nextNode())) {
    last = node;
    const len = node.textContent?.length || 0;
    // Szigorú > : ha a kijelölés pontosan egy csomópont végén kezdődik,
    // a KÖVETKEZŐ csomópont az első kijelölt szöveg.
    if (pos + len > offsets.start) {
      return node.parentElement;
    }
    pos += len;
  }
  return last?.parentElement ?? null;
}

const BLOCK_TAGS = ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE'];

/** Inline stílus alkalmazása egy range-re, több-blokkos kijelölést is
 *  helyesen kezelve (blokk elem sosem kerül span belsejébe).
 *  A kijelölésen BELÜLI régi span-ek azonos stílusa törlődik (ne írja
 *  felül az újat), de a kijelölésen KÍVÜL eső, részben érintett span
 *  maradéka megtartja a formázását — korábban az érintett span-eket a
 *  DOM-ban is tisztítottuk/kicsomagoltuk, ami a nem kijelölt maradékról
 *  is levette a betűtípust/méretet, és a range végpontjait is
 *  érvényteleníthette. */
export function applyInlineStyleToRangeInRoot(root: HTMLElement, range: Range, styleProp: string, value: string): void {
  if (!range || range.collapsed) return;
  const doc = root.ownerDocument;
  if (!doc) return;

  const fragment = range.extractContents();
  const topChildren = Array.from(fragment.childNodes);
  const hasBlock = topChildren.some(n => n.nodeType === 1 && BLOCK_TAGS.indexOf((n as HTMLElement).tagName) >= 0);

  const clearStyleProp = (node: Node) => {
    if (node.nodeType === 11 /* DOCUMENT_FRAGMENT_NODE */) { Array.from(node.childNodes).forEach(clearStyleProp); return; }
    if (node.nodeType !== 1) return;
    const el = node as HTMLElement;
    if (el.tagName === 'SPAN' && (el.style as any)[styleProp]) {
      el.style.removeProperty(cssPropertyName(styleProp));
      if (el.style.length === 0 && !el.className) {
        const parent = el.parentNode;
        if (parent) {
          while (el.firstChild) parent.insertBefore(el.firstChild, el);
          parent.removeChild(el);
        }
        return;
      }
    }
    Array.from(el.childNodes).forEach(clearStyleProp);
  };
  clearStyleProp(fragment);

  const makeSpan = (): HTMLSpanElement => {
    const span = doc.createElement('span');
    (span.style as any)[styleProp] = value;
    span.style.display = 'inline';
    return span;
  };

  const processBlockChildren = (block: Element) => {
    const newChildren: Node[] = [];
    let inlineBuffer: Node[] = [];
    const flushInline = () => {
      if (inlineBuffer.length === 0) return;
      const span = makeSpan();
      inlineBuffer.forEach(n => span.appendChild(n));
      newChildren.push(span);
      inlineBuffer = [];
    };
    Array.from(block.childNodes).forEach(child => {
      if (child.nodeType === 1 && BLOCK_TAGS.indexOf((child as HTMLElement).tagName) >= 0) {
        flushInline();
        processBlockChildren(child as Element);
        newChildren.push(child);
      } else {
        inlineBuffer.push(child);
      }
    });
    flushInline();
    while (block.firstChild) block.removeChild(block.firstChild);
    newChildren.forEach(c => block.appendChild(c));
  };

  if (!hasBlock) {
    const span = makeSpan();
    span.appendChild(fragment);
    range.insertNode(span);
  } else {
    const processed = doc.createDocumentFragment();
    let inlineBuffer: Node[] = [];
    const flushInline = () => {
      if (inlineBuffer.length === 0) return;
      const span = makeSpan();
      inlineBuffer.forEach(n => span.appendChild(n));
      processed.appendChild(span);
      inlineBuffer = [];
    };
    topChildren.forEach(node => {
      if (node.nodeType === 1 && BLOCK_TAGS.indexOf((node as HTMLElement).tagName) >= 0) {
        flushInline();
        processBlockChildren(node as Element);
        processed.appendChild(node);
      } else {
        inlineBuffer.push(node);
      }
    });
    flushInline();
    range.insertNode(processed);
  }

  // Üresen maradt, azonos stílusú span-ek takarítása (extractContents
  // maradékai) — csak üres, kép/sortörés nélküli span, adat nem vész el.
  try {
    Array.from(root.querySelectorAll('span')).forEach(s => {
      const isEmpty = !s.textContent || s.textContent.trim() === '';
      if (isEmpty && (s.style as any)[styleProp] && s.parentNode && !s.querySelector('img, br')) {
        s.parentNode.removeChild(s);
      }
    });
  } catch { /* ignore */ }
}

export interface ApplyFontStyleOptions {
  root: HTMLElement;
  savedRange: Range | null;
  savedOffsets: SelectionOffsets | null;
  styleProp: 'fontFamily' | 'fontSize';
  value: string;
  scrollContainer?: HTMLElement | null;
}

export interface ApplyFontStyleResult {
  applied: boolean;
  offsets: SelectionOffsets | null;
  range: Range | null;
  scrollTop: number;
  scrollLeft: number;
}

/** Betűtípus/betűméret alkalmazása a mentett kijelölésre úgy, hogy
 *  (a) a kijelölés megmaradjon, (b) a stílus ténylegesen alkalmazódjon,
 *  (c) a scroll pozíció ne változzon. A sorrend a lényeg: ELŐBB focus
 *  (preventScroll), CSAK UTÁNA kijelölés-visszaállítás — fordítva a
 *  focus összeomlasztja a kijelölést a dokumentum elejére. */
export function applyFontStylePreservingSelection(opts: ApplyFontStyleOptions): ApplyFontStyleResult {
  const { root, savedRange, savedOffsets, styleProp, value, scrollContainer } = opts;
  const scrollTop = scrollContainer?.scrollTop ?? 0;
  const scrollLeft = scrollContainer?.scrollLeft ?? 0;
  const doc = root.ownerDocument;
  const sel = doc?.defaultView?.getSelection();
  const restoreScroll = () => {
    if (scrollContainer) {
      scrollContainer.scrollTop = scrollTop;
      scrollContainer.scrollLeft = scrollLeft;
    }
  };
  if (!doc || !sel) return { applied: false, offsets: savedOffsets, range: null, scrollTop, scrollLeft };

  // 1) Fókusz vissza a szerkesztőbe, görgetés nélkül — MIELŐTT a
  //    kijelölést visszaállítanánk (a focus különben megsemmisíti).
  try { root.focus({ preventScroll: true }); } catch { try { root.focus(); } catch { /* ignore */ } }

  // 2) Kijelölés visszaállítása: nem-összeomlott offsetekből (DOM-
  //    független), ennek hiányában a mentett Range-ből, ha még él.
  let restored = false;
  if (savedOffsets && savedOffsets.end > savedOffsets.start) {
    restored = restoreSelectionFromOffsetsInRoot(root, savedOffsets.start, savedOffsets.end);
  }
  if (!restored && savedRange) {
    try {
      const sc = savedRange.startContainer;
      const ec = savedRange.endContainer;
      if ((root === sc || root.contains(sc)) && (root === ec || root.contains(ec)) && sc.isConnected && ec.isConnected) {
        sel.removeAllRanges();
        sel.addRange(savedRange.cloneRange());
        restored = true;
      }
    } catch { /* ignore */ }
  }

  const live = sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
  if (!live || live.collapsed || !root.contains(live.startContainer)) {
    restoreScroll();
    return { applied: false, offsets: savedOffsets, range: null, scrollTop, scrollLeft };
  }

  // 3) Offsetek rögzítése az alkalmazás ELŐTT (extractContents után a
  //    Range végpontjai érvénytelenek), majd a stílus alkalmazása.
  const offsets = selectionOffsetsInRoot(root, live) || savedOffsets;
  applyInlineStyleToRangeInRoot(root, live.cloneRange(), styleProp, value);

  // 4) Kijelölés SZINKRON visszaállítása — még mielőtt a hívó
  //    handleInput/updateToolbarState a (különben összeomlott) élő
  //    kijelölést mentené/leolvasná és felülírná a mentett állapotot,
  //    illetve a legördülőt a régi betűtípusra állítaná vissza.
  let range: Range | null = null;
  if (offsets) {
    restoreSelectionFromOffsetsInRoot(root, offsets.start, offsets.end);
    if (sel.rangeCount > 0) range = sel.getRangeAt(0).cloneRange();
  }

  // 5) Scroll pozíció visszaállítása (a focus/alkalmazás nem mozdíthatja).
  restoreScroll();
  return { applied: true, offsets, range, scrollTop, scrollLeft };
}
