import { describe, expect, test } from 'bun:test';
import { JSDOM } from 'jsdom';
import { localFormat, LOCAL_FORMAT_CONFIRMATION } from '../services/localFormatter';

describe('local quick-format warning', () => {
    test('warns explicitly about images, AI instruction markers and manual formatting loss', () => {
        expect(LOCAL_FORMAT_CONFIRMATION).toContain('képeket');
        expect(LOCAL_FORMAT_CONFIRMATION).toContain('AI-utasítás-jelöléseket');
        expect(LOCAL_FORMAT_CONFIRMATION).toContain('külön .story példányt');
    });

    test('confirms that plain-text rebuilding drops image and instruction markup', () => {
        const dom = new JSDOM('<p>Fejezetcím</p><p>Szöveg <img alt="illusztráció" src="data:image/png;base64,AAAA"><span class="instruction-highlight" data-instruction="Narrate slowly">Narrate slowly</span></p>');
        const plainText = dom.window.document.body.textContent || '';
        const rebuilt = localFormat(plainText);
        expect(rebuilt).toContain('Fejezetcím');
        expect(rebuilt).toContain('Szöveg');
        expect(rebuilt).not.toContain('<img');
        expect(rebuilt).not.toContain('data-instruction');
        expect(rebuilt).not.toContain('instruction-highlight');
    });
});
