/**
 * Round 2: éjjeli feladat tartós állapot — döntési szabályok.
 */
import { describe, expect, test } from 'bun:test';
import {
    isPendingWorkExpired,
    shouldAutoResumeGeneration,
    shouldRestoreSuggestions,
    buildPendingWorkPayload,
    hasResumableSuggestions,
    MAX_PENDING_AGE_MS
} from '../services/ai/nightShiftJobStore';

describe('nightShiftJobStore', () => {
    test('hasResumableSuggestions false for empty', () => {
        expect(hasResumableSuggestions(null)).toBe(false);
        expect(hasResumableSuggestions({ suggestions: [] })).toBe(false);
        expect(hasResumableSuggestions({ suggestions: [{ id: 1 }] as any })).toBe(true);
    });

    test('isPendingWorkExpired after 24h', () => {
        const now = 1_000_000_000_000;
        const fresh = { timestamp: now - 1000, suggestions: [{ id: 1 }] };
        const old = { timestamp: now - MAX_PENDING_AGE_MS - 1, suggestions: [{ id: 1 }] };
        expect(isPendingWorkExpired(fresh as any, now)).toBe(false);
        expect(isPendingWorkExpired(old as any, now)).toBe(true);
    });

    // 2026-12-17 (Sanyi kérése): a javaslatok böngésző bezárása és
    // újranyitása után is megmaradnak elfogadásig/elutasításig. A STOP és
    // a completed ezért CSAK az automatikus generálás-folytatást tiltja,
    // a javaslatok áttekintésre való visszatöltését nem.
    test('STOP flag: javaslatok visszatöltődnek áttekintésre, auto-folytatás nincs', () => {
        const data = buildPendingWorkPayload('p1', '<p>x</p>', [{ id: 'a' }], 'fix', { nightShiftEnabled: true }, 1, false, 5);
        expect(shouldRestoreSuggestions(data, '1')).toBe(true);
        expect(shouldAutoResumeGeneration(data, '1')).toBe(false);
    });

    test('completed (befejezett futás): javaslatok visszatöltődnek, auto-folytatás nincs', () => {
        const data = buildPendingWorkPayload('p1', '<p>x</p>', [{ id: 'a' }], 'fix', { nightShiftEnabled: true }, 5, true, 5);
        expect(shouldRestoreSuggestions(data, null)).toBe(true);
        expect(shouldAutoResumeGeneration(data, null)).toBe(false);
    });

    test('üres javaslatlista nem töltődik vissza', () => {
        const data = buildPendingWorkPayload('p1', '<p>x</p>', [], 'fix', { nightShiftEnabled: true }, 5, true, 5);
        expect(shouldRestoreSuggestions(data, null)).toBe(false);
        expect(shouldRestoreSuggestions(null, null)).toBe(false);
    });

    test('night shift incomplete work auto-resumes', () => {
        const data = buildPendingWorkPayload('p1', '<p>x</p>', [{ id: 'a' }], 'fix', { nightShiftEnabled: true }, 1, false, 5);
        expect(data.nightShift).toBe(true);
        expect(shouldRestoreSuggestions(data, null)).toBe(true);
        expect(shouldAutoResumeGeneration(data, null)).toBe(true);
    });

    test('manual intervention checkpoint restores without auto-resume even when Night Shift is active', () => {
        const data = buildPendingWorkPayload('p1', '<p>x</p>', [{ id: 'a' }], 'format', { nightShiftEnabled: true }, 2, false, 5);
        data.manualInterventionRequired = true;
        expect(shouldRestoreSuggestions(data, null)).toBe(true);
        expect(shouldAutoResumeGeneration(data, null)).toBe(false);
    });

    test('normal mode incomplete work restores suggestions but does not auto-resume', () => {
        const data = buildPendingWorkPayload('p1', '<p>x</p>', [{ id: 'a' }], 'fix', { nightShiftEnabled: false }, 1, false, 5);
        expect(data.nightShift).toBe(false);
        expect(shouldRestoreSuggestions(data, null)).toBe(true);
        expect(shouldAutoResumeGeneration(data, null)).toBe(false);
    });

    test('UI nightShift flag can enable auto-resume even if snapshot false', () => {
        const data = buildPendingWorkPayload('p1', '<p>x</p>', [{ id: 'a' }], 'fix', {}, 1, false, 5);
        expect(shouldAutoResumeGeneration(data, null, true)).toBe(true);
        expect(shouldAutoResumeGeneration(data, null, false)).toBe(false);
    });
    test('new pending work stores a versioned successful-chunk checkpoint', () => {
        const data = buildPendingWorkPayload('p1', '<p>x</p>', [{ id: 'a' }], 'fix', { nightShiftEnabled: true }, 2, false, 5);
        expect(data.checkpointVersion).toBe(2);
        expect(data.completedCount).toBe(2);
    });

    test('legacy pending work without checkpoint version remains identifiable as legacy', () => {
        const legacy = { completedCount: 4, totalCount: 5, suggestions: [{ id: 'old' }] };
        expect((legacy as any).checkpointVersion).toBeUndefined();
        expect(hasResumableSuggestions(legacy as any)).toBe(true);
    });

});
