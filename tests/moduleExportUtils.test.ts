import { describe, expect, test } from 'bun:test';
import { escapeXmlText, sanitizeDownloadFilename } from '../services/moduleExportUtils';

describe('module export helpers', () => {
    test('sanitizes path separators and filesystem-reserved filename characters', () => {
        expect(sanitizeDownloadFilename('../KIRRDA: Book? *')).toBe('.._KIRRDA_Book_');
    });

    test('uses a fallback when the title has no usable filename characters', () => {
        expect(sanitizeDownloadFilename('...   ', 'kepregeny')).toBe('kepregeny');
    });

    test('escapes XML metacharacters without deleting meaningful text', () => {
        expect(escapeXmlText('A & B <C> "D" \'E\'')).toBe('A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos;');
    });

    test('removes XML 1.0 forbidden control characters', () => {
        expect(escapeXmlText('A' + String.fromCharCode(1) + 'B')).toBe('AB');
    });
});
