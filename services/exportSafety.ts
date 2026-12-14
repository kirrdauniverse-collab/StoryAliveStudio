export class ExportSaveCancelledError extends Error {
    constructor(filename: string) {
        super(`A mentés megszakadt; a(z) "${filename}" fájl nem került mentésre.`);
        this.name = 'ExportSaveCancelledError';
    }
}
export function requireSavedExport(result: unknown, filename: string): void {
    if (result === null || typeof result === 'undefined') throw new ExportSaveCancelledError(filename);
}
export function requireCapturedPage(dataUrl: string | null | undefined, pageNumber: number): string {
    if (typeof dataUrl !== 'string' || !/^data:image\/[a-z0-9.+-]+(?:;|,)/i.test(dataUrl)) {
        throw new Error(`A PDF export megszakadt: a(z) ${pageNumber}. oldal képrögzítése sikertelen. Nem készült teljes PDF.`);
    }
    return dataUrl;
}
