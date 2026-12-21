/**
 * 2026-12-17 regresszió: a kész AI-javaslatok böngészőablak bezárása és
 * újranyitása után is megmaradnak, amíg Sanyi el nem fogadja vagy el nem
 * utasítja őket. Korábban a befejezett futás mentését a program törölte,
 * STOP/completed esetén pedig visszatöltéskor dobta el a javaslatokat.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(import.meta.dir, '..');
const hook = readFileSync(join(root, 'services/ai/useTextEditorAI.ts'), 'utf8');
const app = readFileSync(join(root, 'App.tsx'), 'utf8');

describe('javaslatok megőrzése újraindítás után', () => {
    test('befejezett futás tartósan ment completed=true állapotban, nem töröl', () => {
        expect(hook).toContain('await savePendingWork(html, results, mode, settings, lastCompletedCountRef.current, true, lastTotalCountRef.current)');
        expect(hook).not.toContain('// Csak akkor töröljük a várakozó munkát, ha sikeresen VÉGIGÉRT');
    });

    test('visszatöltéskor nincs STOP/completed miatti eldobás és nincs 24 órás lejárat', () => {
        expect(hook).not.toContain('isPendingWorkExpired(data)');
        expect(hook).toContain('shouldRestoreSuggestions(data, stoppedFlag)');
    });

    test('elfogadás/elutasítás után a maradék lista mentődik, üresnél törlődik', () => {
        expect(hook).toContain('reviewPersistRef');
        expect(hook).toContain('áttekintésre váró javaslatok tartós szinkronja');
    });

    test('App induláskor nem törli a STOP/completed pending munkát', () => {
        const wasStoppedBlock = app.slice(app.indexOf('if (wasStopped)'), app.indexOf('} else {', app.indexOf('if (wasStopped)')));
        expect(wasStoppedBlock).not.toContain('removeItem(pendingKeys[0])');
        expect(wasStoppedBlock).not.toContain('removeItem(stoppedKey)');
        expect(wasStoppedBlock).toContain('áttekintésre megmaradnak');
    });

    test('elfelejtett futás-checkpoint visszanyerhető, döntés után törlődik', () => {
        expect(hook).toContain('loadRunCheckpoint(project.id)');
        expect(hook).toContain('clearRunCheckpoint(project.id)');
    });
});
