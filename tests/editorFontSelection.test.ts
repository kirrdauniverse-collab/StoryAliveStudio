/**
 * Regresszió (2026-12-14 éjszakai teszt): „mozdult” kijelölése után
 * Courier New választásakor a kijelölés elveszett, a legördülő
 * visszaállt Times New Romanra, a nézet a dokumentum elejére ugrott.
 * Ok: exec() restoreSelection() után hívott focus()-t, ami a
 * visszaállított kijelölést a dokumentum elejére omlasztotta.
 * A böngésző focus-viselkedését mockoljuk (jsdom magától nem omlaszt).
 */
import { describe, test, expect } from 'bun:test';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
const { window } = dom as any;
const document = window.document;

const {
  applyFontStylePreservingSelection,
  selectionOffsetsInRoot,
  elementAtSelectionStart,
} = await import('../services/editorFixes');

function setup(html: string) {
  document.body.innerHTML = `
    <select id="font"><option>Times New Roman</option><option>Courier New</option></select>
    <div id="scroller"><div id="root" contenteditable="true">${html}</div></div>`;
  const root = document.getElementById('root');
  const scroller = document.getElementById('scroller');
  const select = document.getElementById('font');
  scroller.scrollTop = 1234;
  scroller.scrollLeft = 7;
  // Chrome-szerű focus: preventScroll nélkül a nézet az elemhez ugrik,
  // a kurzor/kijelölés pedig a contentEditable elejére omlik — akkor is,
  // ha preventScroll van. Ezért kell focus UTÁN visszaállítani.
  root.focus = (opts?: any) => {
    if (!opts?.preventScroll) scroller.scrollTop = 0;
    const sel = window.getSelection();
    const r = document.createRange();
    r.setStart(root, 0);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
  };
  return { root, scroller, select };
}

function selectText(root: any, text: string) {
  const walker = document.createTreeWalker(root, window.NodeFilter.SHOW_TEXT);
  let node: any;
  while ((node = walker.nextNode())) {
    const idx = node.textContent.indexOf(text);
    if (idx >= 0) {
      const range = document.createRange();
      range.setStart(node, idx);
      range.setEnd(node, idx + text.length);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      return range;
    }
  }
  throw new Error(`nem található: ${text}`);
}

const savedOf = (root: any, range: any) => ({
  savedRange: range.cloneRange(),
  savedOffsets: selectionOffsetsInRoot(root, range),
});

describe('betűtípus/betűméret kijelölésre (2026-12-15 javítás)', () => {
  test('Courier New: kijelölés megmarad, stílus alkalmazódik, scroll nem mozdul', () => {
    const { root, scroller, select } = setup('<p>Első bekezdés.</p><p>A hajó mozdult lassan.</p><p>Utolsó.</p>');
    const range = selectText(root, 'mozdult');
    const saved = savedOf(root, range);
    // Fókusz a legördülőre kerül (ez omlasztja el az élő kijelölést).
    select.focus();
    window.getSelection().removeAllRanges();

    const res = applyFontStylePreservingSelection({
      root, ...saved, styleProp: 'fontFamily', value: 'Courier New', scrollContainer: scroller,
    });

    expect(res.applied).toBe(true);
    expect(window.getSelection().toString()).toBe('mozdult');
    const span = [...root.querySelectorAll('span')].find((s: any) => s.textContent === 'mozdult');
    expect(span).toBeTruthy();
    expect(span.style.fontFamily).toContain('Courier New');
    expect(scroller.scrollTop).toBe(1234);
    expect(scroller.scrollLeft).toBe(7);
    // A toolbar leolvasása a kijelölés elején Courier-t lát (nem Times-t).
    const el = elementAtSelectionStart(root, window.getSelection().getRangeAt(0));
    expect(el?.style.fontFamily).toContain('Courier New');
  });

  test('betűméret, majd ugyanazon kijelölésen újra betűtípus (láncolt művelet)', () => {
    const { root, scroller } = setup('<p>A hajó mozdult lassan.</p>');
    const saved = savedOf(root, selectText(root, 'mozdult'));
    window.getSelection().removeAllRanges();

    const r1 = applyFontStylePreservingSelection({
      root, ...saved, styleProp: 'fontSize', value: '20px', scrollContainer: scroller,
    });
    expect(r1.applied).toBe(true);
    expect(window.getSelection().toString()).toBe('mozdult');
    let span = [...root.querySelectorAll('span')].find((s: any) => s.textContent === 'mozdult');
    expect(span.style.fontSize).toBe('20px');
    expect(scroller.scrollTop).toBe(1234);

    // Második művelet a visszaállított kijelölés mentett állapotából.
    const live = window.getSelection().getRangeAt(0);
    const r2 = applyFontStylePreservingSelection({
      root, savedRange: live.cloneRange(),
      savedOffsets: selectionOffsetsInRoot(root, live),
      styleProp: 'fontSize', value: '14px', scrollContainer: scroller,
    });
    expect(r2.applied).toBe(true);
    expect(window.getSelection().toString()).toBe('mozdult');
    span = [...root.querySelectorAll('span')].find((s: any) => s.textContent === 'mozdult' && s.style.fontSize === '14px');
    expect(span).toBeTruthy();
    // Régi 20px sehol nem írja felül az újat.
    expect(root.innerHTML).not.toContain('20px');
    expect(scroller.scrollTop).toBe(1234);
  });

  test('részleges kijelölés régi spanban: a nem kijelölt maradék formázása megmarad', () => {
    const { root, scroller } = setup('<p><span style="font-family: Arial;">abcdef</span></p>');
    const saved = savedOf(root, selectText(root, 'bcd'));
    window.getSelection().removeAllRanges();

    const res = applyFontStylePreservingSelection({
      root, ...saved, styleProp: 'fontFamily', value: 'Courier New', scrollContainer: scroller,
    });
    expect(res.applied).toBe(true);
    expect(window.getSelection().toString()).toBe('bcd');
    const courier = [...root.querySelectorAll('span')].find((s: any) => s.textContent === 'bcd');
    expect(courier.style.fontFamily).toContain('Courier New');
    const arialTexts = [...root.querySelectorAll('span')]
      .filter((s: any) => s.style.fontFamily.includes('Arial'))
      .map((s: any) => s.textContent).join('|');
    expect(arialTexts).toContain('a');
    expect(arialTexts).toContain('ef');
  });

  test('több bekezdésen átívelő kijelölés', () => {
    const { root, scroller } = setup('<p>Első mozdult</p><p>második rész</p><p>harmadik</p>');
    const first = selectText(root, 'mozdult');
    const range = document.createRange();
    range.setStart(first.startContainer, first.startOffset);
    const walker = document.createTreeWalker(root, window.NodeFilter.SHOW_TEXT);
    let node: any; let endNode: any = null;
    while ((node = walker.nextNode())) if (node.textContent.includes('második')) endNode = node;
    range.setEnd(endNode, endNode.textContent.indexOf('második') + 'második'.length);
    const sel = window.getSelection();
    sel.removeAllRanges(); sel.addRange(range);
    const saved = savedOf(root, range);
    sel.removeAllRanges();

    const res = applyFontStylePreservingSelection({
      root, ...saved, styleProp: 'fontFamily', value: 'Courier New', scrollContainer: scroller,
    });
    expect(res.applied).toBe(true);
    expect(window.getSelection().toString()).toContain('mozdult');
    expect(window.getSelection().toString()).toContain('második');
    const courierText = [...root.querySelectorAll('span')]
      .filter((s: any) => s.style.fontFamily.includes('Courier New'))
      .map((s: any) => s.textContent).join('|');
    expect(courierText).toContain('mozdult');
    expect(courierText).toContain('második');
    // Blokk elem nem került span belsejébe.
    expect(root.querySelector('span p')).toBeNull();
    expect(scroller.scrollTop).toBe(1234);
  });

  test('nincs mentett kijelölés: nem alkalmaz, tartalom és scroll változatlan', () => {
    const { root, scroller } = setup('<p>A hajó mozdult.</p>');
    const before = root.innerHTML;
    const res = applyFontStylePreservingSelection({
      root, savedRange: null, savedOffsets: null,
      styleProp: 'fontFamily', value: 'Courier New', scrollContainer: scroller,
    });
    expect(res.applied).toBe(false);
    expect(root.innerHTML).toBe(before);
    expect(scroller.scrollTop).toBe(1234);
  });

  test('elementAtSelectionStart határon: a következő (Courier) csomópontot adja', () => {
    const { root } = setup('<p>x<span style="font-family: \'Courier New\';">mozdult</span></p>');
    const p = root.querySelector('p');
    const range = document.createRange();
    range.setStart(p.firstChild, 1); // az "x" végén, a span előtt
    range.setEnd(p.querySelector('span').firstChild, 7);
    const el = elementAtSelectionStart(root, range);
    expect(el?.tagName).toBe('SPAN');
    expect(el?.style.fontFamily).toContain('Courier New');
  });
});
