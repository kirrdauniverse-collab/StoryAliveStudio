/**
 * services/pageImageCache.ts
 *
 * 2. kör (2026-12-12): a belív-előnézet FOTÓ módjának lusta oldalkép-gyorsítára.
 *
 * KORÁBBI PROBLÉMA: a fotó mód a TELJES könyvet előre lefotózta (minden oldal
 * html2canvas rögzítés, 2× felbontás), és az összes PNG data-URL-t megtartotta
 * a React state-ben. Egy hosszabb könyvnél ez több száz MB memóriát és több
 * percnyi főszál-blokkolást jelentett — a böngésző látszólag lefagyott.
 *
 * MOST: csak a látható oldalpár (és egy kis előrehozott ablak) készül el,
 * a gyorsítár pedig korlátozott méretű — a távoli oldalak képe felszabadul,
 * és ha visszalapoz a felhasználó, újra elkészül.
 *
 * A függvények szándékosan tiszták (nincs DOM/React), hogy egységtesztelhetők
 * legyenek.
 */

/** Ennyi oldalnyi képet tartunk meg a kurzor körül (előre + hátra). */
export const PAGE_IMAGE_WINDOW = 6;

/**
 * Egy oldalkép beírása a tömbbe, majd a kurzortól messzi képek törlése.
 * Visszaad egy ÚJ tömböt (a React state-hez), az eredetit nem módosítja.
 */
export function storePageImage(
    images: readonly string[],
    index: number,
    url: string,
    windowSize: number = PAGE_IMAGE_WINDOW
): string[] {
    const next = images.slice();
    next[index] = url;
    const span = Math.max(0, Math.floor(windowSize));
    const from = Math.max(0, index - span);
    const to = index + span;
    for (let i = 0; i < next.length; i++) {
        if ((i < from || i > to) && next[i]) next[i] = '';
    }
    return next;
}

/** Van-e már elkészült (nem üres) kép az adott oldalhoz? */
export function hasPageImage(images: readonly string[], index: number): boolean {
    return typeof images[index] === 'string' && images[index].length > 0;
}

/**
 * A fotó-előnézet rögzítési felbontása.
 *
 * A korábbi fix 2× helyett a kijelző sűrűségéhez igazodik, de 1.5× fölé nem
 * megy: az előnézet csak képernyőn látszik, a nyomdai PDF/export továbbra is
 * 2–3× felbontással készül. Ez oldalanként ~44%-kal kevesebb pixel (és
 * memória), miközben a képernyőn éles marad.
 */
export function previewCaptureScale(dpr?: number): number {
    const d = typeof dpr === 'number' && Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
    return Math.min(1.5, Math.max(1, d));
}
