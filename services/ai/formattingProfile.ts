import type { AIFormattingProfile } from '../../types';

const ROLE_TO_MARKER: Record<string, string> = {
    bookTitle: 'book-title',
    subtitle: 'subtitle',
    author: 'book-author',
    chapterTitle: 'chapter-title',
    sectionTitle: 'section-heading',
    body: 'narration',
    dialogue: 'dialogue',
    quote: 'quote'
};

/**
 * Checks the exact inline typography requested for semantic roles that the model
 * actually emitted. Missing roles are not treated as errors because a manuscript
 * may legitimately contain no subtitle, author line, quotation, etc.
 */
export const validateFormattingProfileHtml = (html: string, profile?: AIFormattingProfile): string[] => {
    if (typeof DOMParser === 'undefined' || !profile) return [];
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const violations: string[] = [];

    for (const [key, style] of Object.entries(profile)) {
        if (!style?.enabled) continue;
        const marker = ROLE_TO_MARKER[key];
        if (!marker) continue;
        const elements = Array.from(doc.querySelectorAll<HTMLElement>(`[data-ai-role="${marker}"]`));
        if (!elements.length) continue;

        const expectedSize = Math.min(72, Math.max(6, Number(style.fontSize) || 12));
        const expectedFont = String(style.fontFamily || 'Times New Roman').replace(/["']/g, '').trim().toLowerCase();
        const expectedAlignment = style.alignment || 'left';
        const expectedColor = String(style.color || '#222222').toLowerCase();
        const colorProbe = doc.createElement('span');
        colorProbe.style.color = expectedColor;
        const normalizedExpectedColor = colorProbe.style.color.toLowerCase();

        for (const element of elements) {
            const css = element.style;
            const label = `${key} (${marker})`;
            if (Math.abs(parseFloat(css.fontSize || '0') - expectedSize) > 0.1 || !/pt$/i.test(css.fontSize)) {
                violations.push(`${label}: expected font-size ${expectedSize}pt`);
            }
            if (!css.fontFamily.replace(/["']/g, '').toLowerCase().includes(expectedFont)) {
                violations.push(`${label}: expected font-family ${style.fontFamily || 'Times New Roman'}`);
            }
            if (style.bold && !(/bold|[6-9]00/.test(css.fontWeight))) violations.push(`${label}: expected bold`);
            if (style.italic && css.fontStyle !== 'italic') violations.push(`${label}: expected italic`);
            if (style.underline && !/underline/.test(css.textDecoration || css.textDecorationLine)) violations.push(`${label}: expected underline`);
            if (normalizedExpectedColor && css.color.toLowerCase() !== normalizedExpectedColor) violations.push(`${label}: expected color ${expectedColor}`);
            if (css.textAlign !== expectedAlignment) violations.push(`${label}: expected text-align ${expectedAlignment}`);
        }
    }

    return [...new Set(violations)];
};
