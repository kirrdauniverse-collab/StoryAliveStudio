import { describe, expect, test } from 'bun:test';
import { LOCAL_FORMAT_CONFIRMATION } from '../services/localFormatter';
describe('local quick-format warning', () => {
    test('warns explicitly about images, AI instruction markers and manual formatting loss', () => {
        expect(LOCAL_FORMAT_CONFIRMATION).toContain('képeket');
        expect(LOCAL_FORMAT_CONFIRMATION).toContain('AI-utasítás-jelöléseket');
        expect(LOCAL_FORMAT_CONFIRMATION).toContain('külön .story példányt');
    });
});
