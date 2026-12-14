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

    test('STOP flag blocks restore and auto-resume', () => {
        const data = buildPendingWorkPayload('p1', '<p>x</p>', [{ id: 'a' }], 'fix', { nightShiftEnabled: true }, 1, false, 5);
        expect(shouldRestoreSuggestions(data, '1')).toBe(false);
        expect(shouldAutoResumeGeneration(data, '1')).toBe(false);
    });

    test('completed blocks restore and auto-resume', () => {
        const data = buildPendingWorkPayload('p1', '<p>x</p>', [{ id: 'a' }], 'fix', { nightShiftEnabled: true }, 5, true, 5);
        expect(shouldRestoreSuggestions(data, null)).toBe(false);
        expect(shouldAutoResumeGeneration(data, null)).toBe(false);
    });

    test('night shift incomplete work auto-resumes', () => {
        const data = buildPendingWorkPayload('p1', '<p>x</p>', [{ id: 'a' }], 'fix', { nightShiftEnabled: true }, 1, false, 5);
        expect(data.nightShift).toBe(true);
        expect(shouldRestoreSuggestions(data, null)).toBe(true);
        expect(shouldAutoResumeGeneration(data, null)).toBe(true);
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
});
