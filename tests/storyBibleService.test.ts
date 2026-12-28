import { describe, expect, test } from 'bun:test';
import { mergeStoryBible } from '../services/storyBibleService';
import type { StoryBible } from '../types';

const existing: StoryBible = {
  characters: [{
    id: 'user-character-1',
    name: 'Kirrda',
    description: 'A felhasználó által írt, eredeti leírás.',
    type: 'bio',
    importance: 'major',
    visualDescription: 'Ezüst haj, kék kabát.'
  }],
  locations: [{
    id: 'user-location-1',
    name: 'Csillagkikötő',
    description: 'Kézzel rögzített helyszínleírás.',
    visualDescription: 'Kék fényű kupolaváros.'
  }],
  plotPoints: [{ id: 'user-plot-1', description: 'A küldetés elindul.', status: 'happened' }],
  notes: 'A világ alapvető szabályai.'
};

describe('Story Bible safe merge', () => {
  test('preserves existing user-authored entries when extraction is empty', () => {
    const merged = mergeStoryBible(existing, { characters: [], locations: [], plotPoints: [], notes: '' });
    expect(merged).toEqual(existing);
  });

  test('adds new characters, locations and plot points without deleting existing data', () => {
    const merged = mergeStoryBible(existing, {
      characters: [{ id: 'ai-character-2', name: 'Mira', description: 'Pilóta', type: 'bio', importance: 'minor' }],
      locations: [{ id: 'ai-location-2', name: 'Tau-Ceti állomás', description: 'Kutatóállomás' }],
      plotPoints: [{ id: 'ai-plot-2', description: 'Mira megérkezik.', status: 'happened' }]
    });
    expect(merged.characters.map(c => c.name)).toEqual(['Kirrda', 'Mira']);
    expect(merged.locations.map(l => l.name)).toEqual(['Csillagkikötő', 'Tau-Ceti állomás']);
    expect(merged.plotPoints.map(p => p.description)).toEqual(['A küldetés elindul.', 'Mira megérkezik.']);
    expect(merged.notes).toBe(existing.notes);
  });

  test('does not overwrite a manually curated description or ID with AI data', () => {
    const merged = mergeStoryBible(existing, {
      characters: [{
        id: 'ai-overwrite',
        name: 'Kirrda',
        description: 'A modell által kitalált másik leírás.',
        type: 'tech',
        importance: 'extra',
        visualDescription: 'Vörös páncél.'
      }]
    });
    expect(merged.characters).toHaveLength(1);
    expect(merged.characters[0].id).toBe('user-character-1');
    expect(merged.characters[0].description).toBe('A felhasználó által írt, eredeti leírás.');
    expect(merged.characters[0].visualDescription).toBe('Ezüst haj, kék kabát.');
    expect(merged.characters[0].type).toBe('bio');
    expect(merged.characters[0].importance).toBe('major');
  });

  test('fills only missing metadata on an existing character or location', () => {
    const sparse: StoryBible = {
      characters: [{ id: 'c1', name: 'Mira', description: '', type: 'bio', importance: 'minor' }],
      locations: [{ id: 'l1', name: 'Tau-Ceti', description: '' }],
      plotPoints: [],
      notes: ''
    };
    const merged = mergeStoryBible(sparse, {
      characters: [{ name: 'Mira', description: 'Pilóta', type: 'bio', importance: 'major', visualDescription: 'Rövid fekete haj.' }],
      locations: [{ name: 'Tau-Ceti', description: 'Csillagrendszer', visualDescription: 'Kékes fényű bolygó.' }],
      notes: 'Kiegészítő világadat.'
    });
    expect(merged.characters[0].id).toBe('c1');
    expect(merged.characters[0].description).toBe('Pilóta');
    expect(merged.characters[0].importance).toBe('minor');
    expect(merged.characters[0].visualDescription).toBe('Rövid fekete haj.');
    expect(merged.locations[0].description).toBe('Csillagrendszer');
    expect(merged.locations[0].visualDescription).toBe('Kékes fényű bolygó.');
    expect(merged.notes).toBe('Kiegészítő világadat.');
  });

  test('deduplicates names case-insensitively and ignores malformed empty entries', () => {
    const merged = mergeStoryBible(existing, {
      characters: [
        { name: 'kirrda', description: 'Duplicate.' },
        { name: '   ', description: 'Invalid.' },
        { name: 'Nara', description: 'Navigator.' }
      ] as any
    });
    expect(merged.characters.map(c => c.name)).toEqual(['Kirrda', 'Nara']);
  });

  test('deduplicates plot points while preserving their original status', () => {
    const merged = mergeStoryBible(existing, {
      plotPoints: [
        { id: 'duplicate', description: 'A küldetés elindul.', status: 'planned' },
        { id: 'new', description: 'A hajó eléri a célállomást.', status: 'planned' }
      ]
    });
    expect(merged.plotPoints).toHaveLength(2);
    expect(merged.plotPoints[0].status).toBe('happened');
    expect(merged.plotPoints[1].status).toBe('planned');
  });

  test('accumulates new world notes from later manuscript chunks without replacing old notes', () => {
    const merged = mergeStoryBible(
      { characters: [], locations: [], plotPoints: [], notes: 'A hajók fénysebességnél lassabban utaznak.' },
      { notes: 'A Tau-Ceti állomás a külső pályán kering.' }
    );
    expect(merged.notes).toContain('A hajók fénysebességnél lassabban utaznak.');
    expect(merged.notes).toContain('A Tau-Ceti állomás a külső pályán kering.');
  });

  test('does not mutate the source Bible', () => {
    const before = structuredClone(existing);
    mergeStoryBible(existing, { characters: [{ name: 'Új szereplő', description: 'Leírás.' }] as any });
    expect(existing).toEqual(before);
  });
});
