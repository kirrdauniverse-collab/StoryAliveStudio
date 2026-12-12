/**
 * tests/emergencySnapshot.test.ts
 *
 * 2. kör (2026-12-12): a vészhelyzeti mentés (beforeunload/pagehide)
 * visszaállíthatóságának regressziós tesztjei. Korábban a snapshot
 * elveszett: az induláskori ellenőrzés csak logolt és törölte.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

const {
    buildEmergencySnapshot,
    parseEmergencySnapshot,
    shouldOfferEmergencyRestore,
    EMERGENCY_MAX_LENGTH
} = await import('../services/emergencySnapshot');

const makeProject = (overrides: Record<string, any> = {}) => ({
    id: 'proj-1',
    title: 'Teszt könyv',
    content: '<p>Nem mentett bekezdés.</p>',
    lastModified: 1000,
    ...overrides
});

test('buildEmergencySnapshot: sorosítja a projektet és időbélyeget ad', () => {
    const snap = buildEmergencySnapshot(makeProject(), 12345);
    assert.ok(snap);
    assert.equal(snap!.timestamp, 12345);
    assert.deepEqual(JSON.parse(snap!.raw).id, 'proj-1');
});

test('buildEmergencySnapshot: túl nagy projektet nem ment (null)', () => {
    const huge = makeProject({ content: 'x'.repeat(EMERGENCY_MAX_LENGTH + 10) });
    assert.equal(buildEmergencySnapshot(huge), null);
});

test('buildEmergencySnapshot: nem sorosítható projektet nem ment', () => {
    const circular: any = { id: 'p', content: '<p>x</p>' };
    circular.self = circular;
    assert.equal(buildEmergencySnapshot(circular), null);
});

test('parseEmergencySnapshot: érvényes snapshotot visszaad', () => {
    const snap = buildEmergencySnapshot(makeProject(), 5000)!;
    const parsed = parseEmergencySnapshot(snap.raw, String(snap.timestamp));
    assert.ok(parsed);
    assert.equal(parsed!.timestamp, 5000);
    assert.equal(parsed!.project.id, 'proj-1');
});

test('parseEmergencySnapshot: hiányzó/sérült/üres bemenetre null', () => {
    assert.equal(parseEmergencySnapshot(null, '1'), null);
    assert.equal(parseEmergencySnapshot('{}', null), null);
    assert.equal(parseEmergencySnapshot('{nem json', '1'), null);
    assert.equal(parseEmergencySnapshot('{}', '1'), null, 'id nélküli objektum');
    assert.equal(parseEmergencySnapshot(JSON.stringify({ id: 'x', content: 42 }), '1'), null, 'nem string content');
    assert.equal(parseEmergencySnapshot(JSON.stringify({ id: 'x', content: '<p><br></p>' }), '1'), null, 'üres tartalom');
    assert.equal(parseEmergencySnapshot(JSON.stringify({ id: 'x', content: '<p>ok</p>' }), 'abc'), null, 'rossz timestamp');
});

test('shouldOfferEmergencyRestore: csak újabb snapshotot ajánl fel', () => {
    assert.equal(shouldOfferEmergencyRestore(2000, 1000), true);
    assert.equal(shouldOfferEmergencyRestore(1000, 1000), false, 'egyenlő nem újabb');
    assert.equal(shouldOfferEmergencyRestore(500, 1000), false);
    assert.equal(shouldOfferEmergencyRestore(2000, undefined), true, 'nincs mentett projekt');
    assert.equal(shouldOfferEmergencyRestore(2000, null), true);
    assert.equal(shouldOfferEmergencyRestore(0, 0), false);
    assert.equal(shouldOfferEmergencyRestore(Number.NaN, 0), false);
});
