/** Small, dependency-free helpers shared by standalone creator modules. */
export const sanitizeDownloadFilename = (value: unknown, fallback = 'StoryAlive'): string => {
    const cleaned = String(value ?? '')
        .normalize('NFKC')
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .replace(/[<>:"/\\|?*]/g, '_')
        .replace(/\s+/g, '_')
        .replace(/[. _]+$/g, '')
        .replace(/_+/g, '_')
        .slice(0, 100);
    return cleaned || fallback;
};

export const escapeXmlText = (value: unknown): string => String(value ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
