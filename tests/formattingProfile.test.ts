import { describe, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
import { validateFormattingProfileHtml } from '../services/ai/formattingProfile';

describe('AI book typography profile validation', () => {
    test('accepts a semantic role when all enabled typography values match', () => {
        const dom = new JSDOM('');
        const previousParser = globalThis.DOMParser;
        globalThis.DOMParser = dom.window.DOMParser as any;
        try {
            const html = '<h1 data-ai-role="book-title" style="font-size:32pt!important;font-family:Courier!important;font-weight:bold!important;font-style:italic!important;text-decoration:underline!important;color:#008000!important;text-align:center!important">Title</h1>';
            const violations = validateFormattingProfileHtml(html, {
                bookTitle: { enabled: true, fontSize: 32, fontFamily: 'Courier', bold: true, italic: true, underline: true, color: '#008000', alignment: 'center' }
            });
            expect(violations).toEqual([]);
        } finally {
            globalThis.DOMParser = previousParser;
        }
    });

    test('reports mismatched enabled styles but ignores roles absent from the document', () => {
        const dom = new JSDOM('');
        const previousParser = globalThis.DOMParser;
        globalThis.DOMParser = dom.window.DOMParser as any;
        try {
            const html = '<h1 data-ai-role="book-title" style="font-size:12pt;font-family:Arial;color:#000;text-align:left">Title</h1>';
            const violations = validateFormattingProfileHtml(html, {
                bookTitle: { enabled: true, fontSize: 32, fontFamily: 'Courier', color: '#008000', alignment: 'center' },
                author: { enabled: true, fontSize: 14, fontFamily: 'Arial' }
            });
            expect(violations.length).toBeGreaterThanOrEqual(3);
            expect(violations.some(item => item.includes('bookTitle'))).toBe(true);
        } finally {
            globalThis.DOMParser = previousParser;
        }
    });
});
