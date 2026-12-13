/**
 * tests/projectTemplates.test.ts
 *
 * A 4. javítási kör 4. részének regressziós tesztjei:
 *  - minden sablon egységes szerkezetű (id, name, description, purpose,
 *    exampleFill, category, icon, config),
 *  - az azonosítók egyediek, a config.publicationType egyezik az id-vel,
 *  - minden kategóriában van legalább egy sablon,
 *  - a kategóriánkénti új, eredeti sablonok jelen vannak,
 *  - minden sablonhoz generálható nem üres kezdőtartalom, és az új
 *    sablonok NEM a semleges „Új Fejezet” alapot kapják.
 *
 * Futtatás: `npm test` (bun test).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROJECT_TEMPLATES, getTemplatesByCategory, getTemplateById } from '../components/ProjectTemplates';
import { generateTemplateContent } from '../services/calendarGenerator';
import type { BookConfiguration } from '../types';

const CATEGORIES = ['book', 'calendar', 'newspaper', 'screenplay', 'web', 'document', 'special'];

// A 4. körben hozzáadott, kategóriánkénti eredeti sablonok.
const NEW_TEMPLATE_IDS = [
    'FAMILY_CHRONICLE',   // book
    'CALENDAR_HABIT',     // calendar
    'NEWSPAPER_NEWSLETTER', // newspaper
    'STAGE_PLAY',         // screenplay
    'EMAIL_NEWSLETTER',   // web
    'MEETING_MINUTES',    // document
    'TRAVEL_JOURNAL',     // special
];

test('minden sablon egységes, kitöltött szerkezetű', () => {
    for (const t of PROJECT_TEMPLATES) {
        assert.ok(t.id, 'hiányzó id');
        assert.ok(t.name && t.name.trim(), `hiányzó név: ${t.id}`);
        assert.ok(t.description && t.description.trim(), `hiányzó leírás: ${t.id}`);
        assert.ok(t.purpose && t.purpose.trim(), `hiányzó cél: ${t.id}`);
        assert.ok(t.exampleFill && t.exampleFill.trim(), `hiányzó kitöltési példa: ${t.id}`);
        assert.ok(t.icon && t.icon.trim(), `hiányzó ikon: ${t.id}`);
        assert.ok(CATEGORIES.includes(t.category), `ismeretlen kategória: ${t.id} -> ${t.category}`);
        assert.ok(t.config && typeof t.config === 'object', `hiányzó config: ${t.id}`);
        assert.equal(t.config.publicationType, t.id, `config.publicationType eltér: ${t.id}`);
    }
});

test('a sablon-azonosítók egyediek', () => {
    const seen = new Set<string>();
    for (const t of PROJECT_TEMPLATES) {
        assert.ok(!seen.has(t.id), `duplikált sablon-id: ${t.id}`);
        seen.add(t.id);
    }
});

test('egységes elnevezés: „Kategória — Változat” alak', () => {
    for (const t of PROJECT_TEMPLATES) {
        assert.match(t.name, /^[^—]+ — .+$/, `nem egységes név: ${t.name}`);
    }
});

test('minden kategóriában van legalább egy sablon', () => {
    const grouped = getTemplatesByCategory();
    for (const c of CATEGORIES) {
        assert.ok((grouped[c] || []).length > 0, `üres kategória: ${c}`);
    }
});

test('a kategóriánkénti új, eredeti sablonok jelen vannak', () => {
    const ids = new Set(PROJECT_TEMPLATES.map(t => t.id));
    for (const id of NEW_TEMPLATE_IDS) {
        assert.ok(ids.has(id as any), `hiányzó új sablon: ${id}`);
    }
    // Egy kategóriában sem csak az új sablon van (a régiek is megmaradtak).
    const grouped = getTemplatesByCategory();
    assert.ok(grouped.book.length >= 4);
    assert.ok(grouped.calendar.length >= 7);
    assert.ok(grouped.newspaper.length >= 5);
    assert.ok(grouped.screenplay.length >= 2);
    assert.ok(grouped.web.length >= 2);
    assert.ok(grouped.document.length >= 3);
    assert.ok(grouped.special.length >= 2);
});

test('minden sablonhoz generálható nem üres kezdőtartalom', () => {
    for (const t of PROJECT_TEMPLATES) {
        const config = { publicationType: t.id, ...t.config } as BookConfiguration;
        const html = generateTemplateContent(config);
        assert.equal(typeof html, 'string', `${t.id}: nem string tartalom`);
        assert.ok(html.trim().length > 20, `${t.id}: túl rövid tartalom`);
    }
});

test('az új sablonok saját, magyar nyelvű kezdőtartalmat kapnak', () => {
    for (const id of NEW_TEMPLATE_IDS) {
        const t = getTemplateById(id as any);
        const config = { publicationType: t.id, ...t.config } as BookConfiguration;
        const html = generateTemplateContent(config);
        assert.ok(!html.includes('Új Fejezet'), `${id}: semleges alapot kapott`);
        assert.ok(/[a-záéíóöőúüű]/i.test(html), `${id}: nincs szöveges tartalom`);
    }
});

test('a szokáskövető naptár valódi szokás-rácsot generál', () => {
    const t = getTemplateById('CALENDAR_HABIT');
    const config = { publicationType: t.id, ...t.config } as BookConfiguration;
    const html = generateTemplateContent(config);
    assert.match(html, /Havi cél/);
    assert.match(html, /Mozgás/);
    assert.match(html, /Olvasás/);
});

test('getTemplateById ismeretlen id-re az első sablonra esik vissza', () => {
    const fallback = getTemplateById('NEM_LETEZIK' as any);
    assert.equal(fallback, PROJECT_TEMPLATES[0]);
});

// ─── 5. kör: saját új sablonok ellenőrzése ──────────────────────────────────
test('az 5. körben hozzáadott saját sablonok jelen vannak és egységes szerkezetűek', () => {
    const OWN_ROUND5_IDS = ['THESIS', 'MINDFULNESS_JOURNAL', 'CHILDRENS_BOOK'] as const;
    const ids = new Set(PROJECT_TEMPLATES.map(t => t.id));
    for (const id of OWN_ROUND5_IDS) {
        assert.ok(ids.has(id), `hiányzó 5. köri sablon: ${id}`);
        const t = getTemplateById(id);
        assert.ok(t.purpose && t.purpose.length > 20, `${id}: rövid purpose`);
        assert.ok(t.exampleFill && t.exampleFill.length > 30, `${id}: rövid exampleFill`);
        assert.ok(t.icon, `${id}: hiányzó ikon`);
        assert.equal(t.config.publicationType, id, `${id}: config.publicationType eltér`);
        // A kezdőtartalom generálható és nem üres
        const config = { publicationType: t.id, ...t.config } as BookConfiguration;
        const html = generateTemplateContent(config);
        assert.ok(html.trim().length > 20, `${id}: üres kezdőtartalom`);
    }
});

test('THESIS sablon A4-es, Times New Roman, 1.5 sorközzel', () => {
    const t = getTemplateById('THESIS');
    assert.equal(t.config.size, 'a4');
    assert.ok(t.config.fontFamily?.includes('Times New Roman'));
    assert.equal(t.config.lineSpacing, 1.5);
    assert.equal(t.config.fontSize, 12);
});

test('MINDFULNESS_JOURNAL halvány levendula háttere van', () => {
    const t = getTemplateById('MINDFULNESS_JOURNAL');
    assert.equal(t.config.paperColor, '#f9f7ff');
    assert.ok(!t.config.showPageNumbers, 'a napló nem számolja az oldalakat');
});

test('CHILDRENS_BOOK nagy betűméretet és kifutót használ', () => {
    const t = getTemplateById('CHILDRENS_BOOK');
    assert.ok((t.config.fontSize ?? 0) >= 14, 'gyerekkönyvben legalább 14pt betűméret kell');
    assert.ok((t.config.bleedMm ?? 0) > 0, 'gyerekkönyvben van kifutó');
});
