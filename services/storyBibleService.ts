/**
 * services/storyBibleService.ts — M11 (2026-11-13) STORY BIBLE KÖZPONTOSÍTÁS.
 *
 * A projekt Story Bible-ja (characters/locations/plotPoints/notes — az AI Író
 * modulban szerkeszthető) mostantól KÖZÖS FORRÁS az alkotói modulok számára:
 * a buildStoryBibleContext() tömört szöveg-kontextust gyárt belőle, amit a
 * játék-/képregény-/hangoskönyv-generálás AI-promptjaiba injektálunk — így a
 * modulok ugyanazokat a neveket, leírásokat és helyszíneket használják, ahelyett
 * hogy mindig újakat találnának ki (ChatGPT-audit „közös Story Bible" javaslata).
 *
 * A MovieMaker már eleve a analyzeStoryForBible(project.content,
 * project.storyBible, ...) úton bővíti a bibliát; az AI Író a bibliát szerkeszti.
 */
import { StoryBible } from '../types';

/**
 * Tömört szöveg-kontextus a Story Bible-ból AI-promptokba.
 * Üres/nem létező bible esetén ÜRES stringet ad — a hívó promptja változatlan
 * marad (a sablonba `${bibleCtx}`-ként biztonságosan beilleszthető).
 * Nem-üres esetén a blokk "\n"-nel zárul, hogy a prompt további sora épen maradjon.
 */
export const buildStoryBibleContext = (bible?: StoryBible | null): string => {
    if (!bible) return '';
    const parts: string[] = [];
    const chars = (bible.characters || []).filter(c => (c.name || '').trim());
    if (chars.length) {
        parts.push('STORY BIBLE — ESTABLISHED CHARACTERS (use these names and descriptions; do not invent new ones):');
        chars.forEach(c => {
            let line = `  - ${c.name}`;
            if (c.importance === 'major') line += ' [major character]';
            if (c.description) line += `: ${c.description}`;
            if (c.visualDescription) line += ` | visual appearance: ${c.visualDescription}`;
            parts.push(line);
        });
    }
    const locs = (bible.locations || []).filter(l => (l.name || '').trim());
    if (locs.length) {
        parts.push('STORY BIBLE — ESTABLISHED LOCATIONS:');
        locs.forEach(l => {
            let line = `  - ${l.name}`;
            if (l.description) line += `: ${l.description}`;
            parts.push(line);
        });
    }
    const plots = (bible.plotPoints || []).filter(p => (p.description || '').trim());
    if (plots.length) {
        parts.push('STORY BIBLE — KEY PLOT POINTS:');
        plots.forEach(p => parts.push(`  - ${p.description}${p.status === 'planned' ? ' (planned)' : ''}`));
    }
    if (bible.notes && bible.notes.trim()) {
        parts.push(`STORY BIBLE — WORLD NOTES: ${bible.notes.trim()}`);
    }
    return parts.length ? `\n${parts.join('\n')}\n` : '';
};
