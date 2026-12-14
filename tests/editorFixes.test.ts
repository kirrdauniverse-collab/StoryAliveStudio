import { describe, test, expect } from 'bun:test';
import { cssPropertyName, dedupeTocEntries, tocPageOffset, stripDuplicateLeadingTitle, isNonTextModelId, syncCoverField } from '../services/editorFixes';

describe('2026-12-14 evening-test fixes', () => {
  test('font: camelCase -> kebab for removeProperty', () => {
    expect(cssPropertyName('fontFamily')).toBe('font-family');
    expect(cssPropertyName('fontSize')).toBe('font-size');
  });
  test('toc: consecutive duplicates dropped, distinct kept', () => {
    const e = (text: string, level = 1, pageNumber = 1) => ({ text, level, pageNumber, nextPageNumber: pageNumber });
    expect(dedupeTocEntries([e('A'), e(' a '), e('B'), e('A')]).map(x => x.text)).toEqual(['A', 'B', 'A']);
  });
  test('toc: start placement counts itself, end does not', () => {
    expect(tocPageOffset('start', 8, 14, 700)).toBe(1);
    expect(tocPageOffset('start', 60, 14, 700)).toBeGreaterThan(1);
    expect(tocPageOffset('end', 8, 14, 700)).toBe(0);
  });
  test('title duplication stripped only when matching', () => {
    expect(stripDuplicateLeadingTitle('<h1>Az üvegbőrű éjszaka</h1><p>x</p>', 'Az üvegbőrű éjszaka')).toBe('<p>x</p>');
    expect(stripDuplicateLeadingTitle('<h1>Más</h1><p>x</p>', 'Cím')).toContain('<h1>Más</h1>');
  });
  test('blurb: sfx/audio/embedding models are non-text', () => {
    expect(isNonTextModelId('mirelo/sfx-2.0')).toBe(true);
    expect(isNonTextModelId('text-embedding-nomic-embed-text-v1.5')).toBe(true);
    expect(isNonTextModelId('gemini-3.8-flash-lite')).toBe(false);
    expect(isNonTextModelId('openai-fast')).toBe(false);
  });
  test('cover sync follows project unless customised', () => {
    expect(syncCoverField('Régi cím', 'Régi cím', 'Új cím')).toBe('Új cím');
    expect(syncCoverField('', 'Régi', 'Új')).toBe('Új');
    expect(syncCoverField('Egyedi borítócím', 'Régi', 'Új')).toBe('Egyedi borítócím');
    expect(syncCoverField('Story Alive', 'Ismeretlen', 'Sáfár Sándor', 'Story Alive')).toBe('Sáfár Sándor');
  });
});
