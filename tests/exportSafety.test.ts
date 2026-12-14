import { describe, expect, test } from 'bun:test';
import { ExportSaveCancelledError, requireCapturedPage, requireSavedExport } from '../services/exportSafety';
describe('export safety guards', () => {
    test('save cancellation is an explicit failure, not a successful export', () => {
        expect(() => requireSavedExport(null, 'book.pdf')).toThrow(ExportSaveCancelledError);
        expect(() => requireSavedExport(undefined, 'book.epub')).toThrow('nem került mentésre');
        expect(() => requireSavedExport({ name: 'book.pdf' }, 'book.pdf')).not.toThrow();
    });
    test('a missing PDF page capture aborts export', () => {
        expect(() => requireCapturedPage(null, 3)).toThrow('3. oldal');
        expect(() => requireCapturedPage('', 1)).toThrow('1. oldal');
        expect(requireCapturedPage('data:image/png;base64,AAAA', 2)).toBe('data:image/png;base64,AAAA');
    });
});
