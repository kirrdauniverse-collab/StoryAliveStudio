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
