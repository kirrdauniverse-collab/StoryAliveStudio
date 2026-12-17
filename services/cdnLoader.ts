/**
 * services/cdnLoader.ts
 *
 * Külső (CDN) könyvtárak igény szerinti betöltése (2026-12-17,
 * kulcsszivárgási kör). Korábban a jsPDF, a pdf.js és az FFmpeg minden
 * oldalletöltéskor lefutott az app originjében, így egy kompromittált
 * CDN bármikor olvashatta volna a localStorage-ban tárolt API-kulcsokat.
 * Mostantól ezek a scriptek csak akkor töltődnek be, amikor a felhasználó
 * ténylegesen PDF/videó exportot vagy PDF importot indít.
 *
 * Megjegyzés: SRI hash-t szándékosan nem találunk ki — ellenőrzött hash
 * nélkül a böngésző blokkolná a könyvtárat. A hosszú távú megoldás a
 * könyvtárak npm-csomagként való bundle-ölése (külön kör).
 */

const CDN_SCRIPTS: Record<string, { url: string; globalName: string }> = {
    jspdf: {
        url: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
        globalName: 'jspdf',
    },
    pdfjs: {
        url: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.11.338/pdf.min.js',
        globalName: 'pdfjsLib',
    },
    ffmpeg: {
        url: 'https://unpkg.com/@ffmpeg/ffmpeg@0.11.6/dist/ffmpeg.min.js',
        globalName: 'FFmpeg',
    },
};

export const PDF_WORKER_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.11.338/pdf.worker.min.js';

const pending = new Map<string, Promise<boolean>>();

/** Betölti a kért CDN könyvtárat, ha még nincs jelen. Igaz, ha elérhető. */
export function loadCdnLibrary(name: keyof typeof CDN_SCRIPTS, timeoutMs = 15000): Promise<boolean> {
    const spec = CDN_SCRIPTS[name];
    if (!spec) return Promise.resolve(false);
    const w = window as any;
    if (typeof w[spec.globalName] !== 'undefined') return Promise.resolve(true);
    const existing = pending.get(name);
    if (existing) return existing;

    const promise = new Promise<boolean>((resolve) => {
        const script = document.createElement('script');
        script.src = spec.url;
        script.async = true;
        script.crossOrigin = 'anonymous';
        script.referrerPolicy = 'no-referrer';
        const timer = setTimeout(() => resolve(typeof w[spec.globalName] !== 'undefined'), timeoutMs);
        script.onload = () => {
            clearTimeout(timer);
            resolve(typeof w[spec.globalName] !== 'undefined');
        };
        script.onerror = () => {
            clearTimeout(timer);
            pending.delete(name);
            resolve(false);
        };
        document.head.appendChild(script);
    });
    pending.set(name, promise);
    return promise;
}
