/**
 * services/storyBibleService.ts — shared Story Bible context and safe merge.
 *
 * The Story Bible is the canonical continuity source for creative modules.
 * AI extraction is additive: it may add entities and fill missing metadata,
 * but it must never erase or silently replace user-authored information.
 */
import {
    StoryBible,
    StoryBibleCharacter,
    StoryBibleLocation,
    StoryBiblePlotPoint
} from '../types';

/**
 * Tömör szöveg-kontextus a Story Bible-ból AI-promptokba.
 * Üres/nem létező bible esetén üres stringet ad.
 */
export const buildStoryBibleContext = (bible?: StoryBible | null): string => {
    if (!bible) return '';
    const parts: string[] = [];
    const chars = (bible.characters || []).filter(c => (c.name || '').trim());
    if (chars.length) {
        parts.push('STORY BIBLE — ISMERT KARAKTEREK (ezeket a neveket és leírásokat HASZNÁLD, ne találj ki újakat):');
        chars.forEach(c => {
            let line = `  - ${c.name}`;
            if (c.importance === 'major') line += ' [főszereplő]';
            if (c.description) line += `: ${c.description}`;
            if (c.visualDescription) line += ` | megjelenés: ${c.visualDescription}`;
            parts.push(line);
        });
    }
    const locs = (bible.locations || []).filter(l => (l.name || '').trim());
    if (locs.length) {
        parts.push('STORY BIBLE — ISMERT HELYSZÍNEK:');
        locs.forEach(l => {
            let line = `  - ${l.name}`;
            if (l.description) line += `: ${l.description}`;
            if (l.visualDescription) line += ` | látvány: ${l.visualDescription}`;
            parts.push(line);
        });
    }
    const plots = (bible.plotPoints || []).filter(p => (p.description || '').trim());
    if (plots.length) {
        parts.push('STORY BIBLE — FONTOS CSELEKMÉNYPONTOK:');
        plots.forEach(p => parts.push(`  - ${p.description}${p.status === 'planned' ? ' (tervezett)' : ''}`));
    }
    if (bible.notes && bible.notes.trim()) {
        parts.push(`STORY BIBLE — VILÁG-MEGJEGYZÉSEK: ${bible.notes.trim()}`);
    }
    return parts.length ? `\\n${parts.join('\\n')}\\n` : '';
};

const clean = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
const keyOf = (value: string): string => value.normalize('NFC').toLocaleLowerCase().replace(/\\s+/g, ' ').trim();
const makeId = (prefix: string, value: string, index: number): string => {
    const slug = keyOf(value).replace(/[^\\p{L}\\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 48);
    return `${prefix}-${slug || index + 1}-${index + 1}`;
};

/**
 * Merge AI extraction into the existing Bible without destructive replacement.
 * Existing IDs, non-empty descriptions, classifications, notes and statuses win.
 * Incoming data only adds new entries or fills fields that the user left empty.
 */
export const mergeStoryBible = (
    existing?: StoryBible | null,
    incoming?: Partial<StoryBible> | null
): StoryBible => {
    const oldCharacters = Array.isArray(existing?.characters) ? existing!.characters : [];
    const oldLocations = Array.isArray(existing?.locations) ? existing!.locations : [];
    const oldPlotPoints = Array.isArray(existing?.plotPoints) ? existing!.plotPoints : [];
    const newCharacters = Array.isArray(incoming?.characters) ? incoming!.characters : [];
    const newLocations = Array.isArray(incoming?.locations) ? incoming!.locations : [];
    const newPlotPoints = Array.isArray(incoming?.plotPoints) ? incoming!.plotPoints : [];

    const characters: StoryBibleCharacter[] = oldCharacters
        .filter(c => c && clean(c.name))
        .map(c => ({ ...c, id: clean(c.id) || makeId('character', c.name, 0) }));
    const characterIndex = new Map<string, number>(characters.map((c, i) => [keyOf(c.name), i] as const));
    newCharacters.forEach((raw, index) => {
        if (!raw || !clean(raw.name)) return;
        const name = clean(raw.name);
        const key = keyOf(name);
        const found = characterIndex.get(key);
        const type = ['bio', 'tech', 'other'].includes(String(raw.type)) ? raw.type : 'other';
        const importance = ['major', 'minor', 'extra'].includes(String(raw.importance)) ? raw.importance : 'minor';
        if (found !== undefined) {
            const current = characters[found];
            characters[found] = {
                ...current,
                description: clean(current.description) || clean(raw.description),
                visualDescription: clean(current.visualDescription) || clean(raw.visualDescription) || undefined,
                type: current.type || type,
                importance: current.importance || importance,
                referenceImageUrl: current.referenceImageUrl || raw.referenceImageUrl
            };
            return;
        }
        characterIndex.set(key, characters.length);
        characters.push({
            id: clean(raw.id) || makeId('character', name, index),
            name,
            description: clean(raw.description),
            type,
            importance,
            visualDescription: clean(raw.visualDescription) || undefined,
            referenceImageUrl: raw.referenceImageUrl
        });
    });

    const locations: StoryBibleLocation[] = oldLocations
        .filter(l => l && clean(l.name))
        .map(l => ({ ...l, id: clean(l.id) || makeId('location', l.name, 0) }));
    const locationIndex = new Map<string, number>(locations.map((l, i) => [keyOf(l.name), i] as const));
    newLocations.forEach((raw, index) => {
        if (!raw || !clean(raw.name)) return;
        const name = clean(raw.name);
        const key = keyOf(name);
        const found = locationIndex.get(key);
        if (found !== undefined) {
            const current = locations[found];
            locations[found] = {
                ...current,
                description: clean(current.description) || clean(raw.description),
                visualDescription: clean(current.visualDescription) || clean(raw.visualDescription) || undefined,
                timeOfDay: clean(current.timeOfDay) || clean(raw.timeOfDay) || undefined,
                weather: clean(current.weather) || clean(raw.weather) || undefined
            };
            return;
        }
        locationIndex.set(key, locations.length);
        locations.push({
            id: clean(raw.id) || makeId('location', name, index),
            name,
            description: clean(raw.description),
            visualDescription: clean(raw.visualDescription) || undefined,
            timeOfDay: clean(raw.timeOfDay) || undefined,
            weather: clean(raw.weather) || undefined
        });
    });

    const plotPoints: StoryBiblePlotPoint[] = oldPlotPoints
        .filter(p => p && clean(p.description))
        .map(p => ({ ...p, id: clean(p.id) || makeId('plot', p.description, 0) }));
    const plotIndex = new Set(plotPoints.map(p => keyOf(p.description)));
    newPlotPoints.forEach((raw, index) => {
        if (!raw || !clean(raw.description)) return;
        const description = clean(raw.description);
        const key = keyOf(description);
        if (plotIndex.has(key)) return;
        plotIndex.add(key);
        plotPoints.push({
            id: clean(raw.id) || makeId('plot', description, index),
            description,
            status: raw.status === 'planned' ? 'planned' : 'happened'
        });
    });

    const existingNotes = clean(existing?.notes);
    const incomingNotes = clean(incoming?.notes);
    const notes = existingNotes && incomingNotes && !keyOf(existingNotes).includes(keyOf(incomingNotes))
        ? existingNotes + '\n' + incomingNotes
        : existingNotes || incomingNotes;

    return {
        characters,
        locations,
        plotPoints,
        notes
    };
};
