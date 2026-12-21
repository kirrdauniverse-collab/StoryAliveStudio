/**
 * components/editor/HtmlSanitizer.ts
 *
 * Központi HTML-tisztítás (DOMPurify) — a tárolt XSS megszüntetésére.
 *
 * MIÉRT KELL:
 *   A `ContentSanitizer.sanitizeContent()` csak a tördelőmotor szerkezetét
 *   rendezi (div→p, üres span-ok, stb.), de NEM távolítja el a
 *   `<script>`, `<img onerror=...>`, `javascript:` URL, `<iframe>` típusú
 *   vektorokat. Ezek a szerkesztő tartalmába (AI válaszból, beillesztésből,
 *   megnyitott .story fájlból) bekerülve a rendererben futó kódot
 *   eredményezhetnek — Electronban ez a helyi API eléréséhez vezet.
 *
 * KÉT PROFIL:
 *   1. `sanitizeEditorHtml` — a szerkesztő/belív HTML-jéhez. MEGTARTJA a
 *      span-okat, osztályokat, inline stílusokat és data-* attribútumokat,
 *      mert a tördelőmotor (EditorLayoutEngine) ezekre épül. CSAK a
 *      veszélyes elemeket/attribútumokat távolítja el.
 *   2. `sanitizeSnippetHtml` — AI-javaslat előnézetekhez. SZIGORÚ
 *      fehérlista (p, b, i, em, strong, h1-h3, blockquote, br, ul, ol, li),
 *      attribútumok nélkül.
 *
 * A sanitize MINDIG az első `innerHTML` beállítás ELŐTT fut.
 */

import DOMPurify from 'dompurify';

export interface SanitizerInstance {
    sanitizeEditorHtml: (html: string) => string;
    sanitizeSnippetHtml: (html: string) => string;
}

interface PurifyLike {
    sanitize: (dirty: string, config?: Record<string, unknown>) => string;
}

/**
 * Szerkesztői profil: megtartja a tördelőmotor által használt szerkezetet
 * (span, class, inline style, data-*), de tiltja a kódvégrehajtást.
 */
const EDITOR_CONFIG: Record<string, unknown> = {
    // Csak HTML profil — az SVG/MathML kivéve (XSS-vektorok)
    USE_PROFILES: { html: true },
    // Veszélyes/kódot futtató elemek
    FORBID_TAGS: [
        'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed',
        'applet', 'form', 'input', 'button', 'select', 'textarea', 'option',
        'link', 'meta', 'base', 'template', 'noscript', 'foreignObject'
    ],
    // Veszélyes attribútumok. Az on* eseménykezelőket a DOMPurify alapból tiltja,
    // ezek a további URL-injektáló/űrlap-küldő attribútumok.
    FORBID_ATTR: [
        'srcdoc', 'formaction', 'xlink:href', 'ping', 'action', 'background', 'poster'
    ],
    ALLOW_DATA_ATTR: true,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    KEEP_CONTENT: true
};

/**
 * Szigorú előnézet-profil: pontosan a kért fehérlista, attribútum nélkül.
 * A <br> és a listák megmaradnak, minden más (script, img, span, style) kiesik.
 */
const SNIPPET_CONFIG: Record<string, unknown> = {
    ALLOWED_TAGS: ['p', 'b', 'i', 'em', 'strong', 'h1', 'h2', 'h3', 'blockquote', 'br', 'ul', 'ol', 'li'],
    ALLOWED_ATTR: [],
    KEEP_CONTENT: true
};

/** A DOMPurify böngészőben kész példány, Node/jsdom alatt gyárfüggvény. */
const resolvePurifier = (candidate: unknown): PurifyLike => {
    const c = candidate as any;
    if (c && typeof c.sanitize === 'function') return c as PurifyLike;
    if (typeof c === 'function') {
        if (typeof window === 'undefined') {
            throw new Error('DOMPurify: window nélkül nem inicializálható. Tesztben használd a createSanitizersWithWindow(window)-t.');
        }
        return c(window) as PurifyLike;
    }
    throw new Error('DOMPurify nem érhető el.');
};

const buildSanitizers = (purify: PurifyLike): SanitizerInstance => ({
    sanitizeEditorHtml: (html: string): string => {
        if (!html) return '';
        try {
            return purify.sanitize(html, EDITOR_CONFIG);
        } catch {
            // Ha a sanitizer bármiért elszáll, NE engedjük át a nyers HTML-t:
            // ilyenkor a legszigorúbb profilra esünk vissza.
            return purify.sanitize(html, SNIPPET_CONFIG);
        }
    },
    sanitizeSnippetHtml: (html: string): string => {
        if (!html) return '';
        return purify.sanitize(html, SNIPPET_CONFIG);
    }
});

/** Remove transient AI suggestion wrappers/attributes before persistence. */
export const stripSuggestionMarkers = (html: string): string => {
    if (!html) return '';
    if (typeof DOMParser !== 'undefined') {
        try {
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const markers = Array.from(doc.body.querySelectorAll('[data-suggestion-id], .suggestion-marker'));
            markers.forEach((marker) => {
                const parent = marker.parentNode;
                if (!parent) return;
                while (marker.firstChild) parent.insertBefore(marker.firstChild, marker);
                parent.removeChild(marker);
            });
            return doc.body.innerHTML;
        } catch { /* use conservative fallback */ }
    }
    return html
        .replace(/<(span|div)\b(?=[^>]*(?:data-suggestion-id|class=["'][^"']*\bsuggestion-marker\b))[^>]*>([\s\S]*?)<\/\1>/gi, '$2')
        .replace(/\sdata-suggestion-id=(?:"[^"]*"|'[^']*')/gi, '');
};

let cached: SanitizerInstance | null = null;

const getDefault = (): SanitizerInstance => {
    if (!cached) cached = buildSanitizers(resolvePurifier(DOMPurify));
    return cached;
};

/** Szerkesztő/belív HTML tisztítása — a tördelőmotor szerkezetének megőrzésével. */
export const sanitizeEditorHtml = (html: string): string => getDefault().sanitizeEditorHtml(html);

/** AI-javaslat előnézet tisztítása — szigorú fehérlistával. */
export const sanitizeSnippetHtml = (html: string): string => getDefault().sanitizeSnippetHtml(html);

/**
 * Teszt-segéd: saját DOM window-nal (jsdom) példányosított sanitizerek.
 * Csak tesztekben kell; az alkalmazás a böngésző globális window-ját használja.
 */
export const createSanitizersWithWindow = (win: any): SanitizerInstance => {
    const dompurify: any = DOMPurify;
    const instance = typeof dompurify === 'function' && typeof dompurify.sanitize !== 'function'
        ? dompurify(win)
        : dompurify;
    return buildSanitizers(resolvePurifier(instance));
};
