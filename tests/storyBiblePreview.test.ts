import { describe, test, expect } from 'bun:test';
import { readFileSync } from 'fs';
describe('kettős elemzési mód (2026-12-19, #020)', () => {
  const src = readFileSync('components/AIGenerator.tsx', 'utf8');
  test('alapértelmezett mód a részletelemzés', () => {
    expect(src).toContain("useState<'excerpt' | 'full'>('excerpt')");
    expect(src).toContain('Részletelemzés');
    expect(src).toContain('Teljes kézirat elemzése');
  });
  test('Story Bible mentés csak jóváhagyó gombbal, hash ellenőrzéssel', () => {
    expect(src).toContain('Story Bible frissítése');
    expect(src).toContain('Elvetés');
    expect(src).toContain('contentHash');
    expect(src).toContain('bibleHash');
    expect(src).toContain('mergeStoryBiblePreserving(project.storyBible, biblePreview.bible)');
  });
  test('elemzés nem ír a kéziratba', () => {
    expect(src).not.toContain('content: project.content +');
  });
});

describe('Story Bible előnézet részletei (2026-12-19, #022)', () => {
  const src = readFileSync('components/AIGenerator.tsx', 'utf8');
  test('előnézet konkrét bejegyzéseket és kategóriákat mutat', () => {
    expect(src).toContain('Szereplők a javaslatban');
    expect(src).toContain('Helyszínek a javaslatban');
    expect(src).toContain('módosított javaslat, a meglévő adat megmarad');
  });
  test('projektazonosító és mentési hiba kezelése', () => {
    expect(src).toContain('projectId: project.id');
    expect(src).toContain('project.id !== biblePreview.projectId');
    expect(src).toContain('A Story Bible mentése nem sikerült');
  });
});

import { mergeStoryBiblePreserving } from '../services/ai/storyAnalyzer';
describe('Story Bible összevonás adatmegőrzéssel (2026-12-19, #024)', () => {
  test('hiányzó bejegyzés megmarad, új hozzáadódik, notes megmarad', () => {
    const current: any = { characters: [{ id: '1', name: 'Anna', description: 'régi', type: 'bio', importance: 'major' }], locations: [], plotPoints: [], notes: 'fontos jegyzet' };
    const proposed: any = { characters: [{ id: '2', name: 'Bálint', description: 'új szereplő', type: 'bio', importance: 'minor' }], locations: [], plotPoints: [], notes: '' };
    const merged = mergeStoryBiblePreserving(current, proposed);
    expect(merged.characters.map(c => c.name)).toEqual(['Anna', 'Bálint']);
    expect(merged.notes).toBe('fontos jegyzet');
  });
  test('névegyezés nem írja felül a meglévő leírást', () => {
    const current: any = { characters: [{ id: '1', name: 'Anna', description: 'régi', type: 'bio', importance: 'major' }], locations: [], plotPoints: [], notes: '' };
    const proposed: any = { characters: [{ id: '9', name: 'Anna', description: 'új leírás', type: 'bio', importance: 'major' }], locations: [], plotPoints: [], notes: '' };
    const merged = mergeStoryBiblePreserving(current, proposed);
    expect(merged.characters).toHaveLength(1);
    expect(merged.characters[0].description).toBe('régi');
  });
});
