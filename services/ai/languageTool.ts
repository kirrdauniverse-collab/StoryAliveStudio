/**
 * Optional multilingual spelling/grammar guidance for editor proofreading.
 *
 * The public anonymous LanguageTool endpoint explicitly forbids automated
 * requests. This integration therefore supports a user-configured self-hosted
 * server, or the authenticated LanguageTool Plus/Enterprise API only.
 * Manuscript text is sent only when the user explicitly enables the feature.
 */

export interface LanguageToolOptions {
    enabled?: boolean;
    baseUrl?: string;
    username?: string;
    apiKey?: string;
}

export interface LanguageToolGuidance {
    language: string;
    hints: string[];
}

const LANGUAGE_ALIASES: Record<string, string> = {
    hu: '', hungarian: '', magyar: '', 'magyar nyelv': '', latin: '',
    en: 'en-US', english: 'en-US', angol: 'en-US', 'english us': 'en-US', 'english (us)': 'en-US', 'american english': 'en-US',
    'en-us': 'en-US', 'en-gb': 'en-GB', 'british english': 'en-GB', 'english uk': 'en-GB', 'angol brit': 'en-GB', 'angol (brit)': 'en-GB', 'angol (amerikai)': 'en-US',
    'en-au': 'en-AU', 'en-ca': 'en-CA', 'en-nz': 'en-NZ', 'en-za': 'en-ZA',
    de: 'de-DE', german: 'de-DE', deutsch: 'de-DE', német: 'de-DE', nemet: 'de-DE', 'de-de': 'de-DE',
    'de-at': 'de-AT', 'de-ch': 'de-CH',
    fr: 'fr', french: 'fr', francia: 'fr', français: 'fr', francais: 'fr',
    'fr-fr': 'fr', 'fr-be': 'fr-BE', 'fr-ca': 'fr-CA', 'fr-ch': 'fr-CH',
    es: 'es', spanish: 'es', spanyol: 'es', español: 'es', espanol: 'es',
    it: 'it', italian: 'it', olasz: 'it', italiano: 'it',
    ru: 'ru', russian: 'ru', orosz: 'ru', русский: 'ru',
    pl: 'pl', polish: 'pl', lengyel: 'pl', polski: 'pl',
    pt: 'pt-PT', portuguese: 'pt-PT', portugál: 'pt-PT', portugal: 'pt-PT', português: 'pt-PT', portugues: 'pt-PT',
    'pt-br': 'pt-BR', 'brazilian portuguese': 'pt-BR', 'brazilian portuguese (brazil)': 'pt-BR', 'portugál (brazil)': 'pt-BR', 'português (brasil)': 'pt-BR',
    nl: 'nl', dutch: 'nl', holland: 'nl', nederlands: 'nl',
    ca: 'ca', catalan: 'ca', katalán: 'ca', català: 'ca', catala: 'ca',
    da: 'da', danish: 'da', dán: 'da', dansk: 'da',
    sv: 'sv', swedish: 'sv', svéd: 'sv', svenska: 'sv',
    el: 'el', greek: 'el', görög: 'el', ελληνικά: 'el',
    ro: 'ro', romanian: 'ro', román: 'ro', română: 'ro', romana: 'ro',
    sk: 'sk', slovak: 'sk', szlovák: 'sk', slovenian: 'sl', szlovén: 'sl', sl: 'sl',
    uk: 'uk', ukrainian: 'uk', ukrán: 'uk', українська: 'uk',
    ar: 'ar', arabic: 'ar', arab: 'ar', ja: 'ja', japanese: 'ja', japán: 'ja',
    zh: 'zh-CN', chinese: 'zh-CN', kínai: 'zh-CN', 'zh-cn': 'zh-CN',
    fa: 'fa', persian: 'fa', perzsa: 'fa', irish: 'ga', ír: 'ga', ga: 'ga',
    eo: 'eo', esperanto: 'eo', eszperantó: 'eo', gl: 'gl', galician: 'gl', galíciai: 'gl',
    br: 'br', breton: 'br', ast: 'ast', asturian: 'ast', asztúriai: 'ast',
    be: 'be', belarusian: 'be', fehérorosz: 'be',
    km: 'km', khmer: 'km', tl: 'tl', tagalog: 'tl', ta: 'ta', tamil: 'ta'
};

export const resolveLanguageToolCode = (language: string): string | null => {
    const normalized = String(language || '').trim().toLowerCase().replace(/_/g, '-');
    if (!normalized) return null;
    if (Object.prototype.hasOwnProperty.call(LANGUAGE_ALIASES, normalized)) {
        return LANGUAGE_ALIASES[normalized] || null;
    }
    const root = normalized.split('-')[0];
    if (Object.prototype.hasOwnProperty.call(LANGUAGE_ALIASES, root)) {
        return LANGUAGE_ALIASES[root] || null;
    }
    return null;
};

const normalizeEndpoint = (baseUrl: string): URL => {
    let value = String(baseUrl || '').trim().replace(/\/+$/, '');
    if (!value) throw new Error('LanguageTool URL nincs beállítva.');
    if (value.endsWith('/check')) value = value.slice(0, -6).replace(/\/+$/, '');
    if (!value.endsWith('/v2')) value += '/v2';
    const endpoint = new URL(`${value}/check`);
    if (endpoint.protocol !== 'https:' && endpoint.protocol !== 'http:') {
        throw new Error('A LanguageTool cím csak HTTP vagy HTTPS lehet.');
    }
    if (endpoint.hostname === 'api.languagetool.org') {
        throw new Error('A LanguageTool ingyenes nyilvános API-ja tiltja az automatizált kéréseket. Használj saját szervert vagy hitelesített Plus/Enterprise hozzáférést.');
    }
    if (endpoint.hostname === 'api.languagetoolplus.com' && endpoint.protocol !== 'https:') {
        throw new Error('A LanguageTool felhő API-jához HTTPS szükséges.');
    }
    if (endpoint.protocol === 'http:' && endpoint.hostname !== 'localhost' && endpoint.hostname !== '127.0.0.1') {
        throw new Error('Távoli LanguageTool-szerverhez HTTPS szükséges, hogy a kézirat ne kerüljön titkosítatlan kapcsolatra.');
    }
    return endpoint;
};

const cleanPlainText = (value: string): string =>
    String(value || '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\[IMAGE:[^\]]*\]/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();

export const getLanguageToolGuidance = async (
    sourceText: string,
    contentLanguage: string,
    options: LanguageToolOptions,
    parentSignal?: AbortSignal
): Promise<LanguageToolGuidance> => {
    if (!options?.enabled) return { language: '', hints: [] };
    const text = cleanPlainText(sourceText);
    if (!text) return { language: '', hints: [] };

    const language = resolveLanguageToolCode(contentLanguage);
    if (!language) {
        throw new Error(`A LanguageTool nem támogatja a megadott tartalmi nyelvet: ${contentLanguage || 'ismeretlen'}. A helyi modell ettől még a tartalmi nyelv szabályai szerint dolgozik.`);
    }
    if (text.length > 20000) {
        // LanguageTool enforces a 20k character limit. Split on whitespace and
        // process sequentially so long paragraphs do not disable AI proofreading
        // and the optional external service is not flooded with parallel calls.
        const parts: string[] = [];
        let remaining = text;
        while (remaining.length > 20000) {
            let boundary = remaining.lastIndexOf(' ', 18000);
            if (boundary < 1000) boundary = 18000;
            parts.push(remaining.slice(0, boundary).trim());
            remaining = remaining.slice(boundary).trim();
        }
        if (remaining) parts.push(remaining);
        const combinedHints: string[] = [];
        let resolvedLanguage = language;
        for (const part of parts) {
            if (parentSignal?.aborted) throw new DOMException('Aborted', 'AbortError');
            const result = await getLanguageToolGuidance(part, contentLanguage, options, parentSignal);
            resolvedLanguage = result.language || resolvedLanguage;
            combinedHints.push(...result.hints);
        }
        return { language: resolvedLanguage, hints: Array.from(new Set(combinedHints)).slice(0, 15) };
    }

    const endpoint = normalizeEndpoint(options.baseUrl || 'http://localhost:8081/v2');
    const isHostedPremium = endpoint.hostname === 'api.languagetoolplus.com';
    if (isHostedPremium && (!options.username?.trim() || !options.apiKey?.trim())) {
        throw new Error('A LanguageTool Plus/Enterprise API-hoz felhasználónév és API-kulcs szükséges.');
    }
    if (endpoint.protocol === 'http:' && endpoint.hostname !== 'localhost' && endpoint.hostname !== '127.0.0.1' && (options.username || options.apiKey)) {
        throw new Error('API-kulcsot csak HTTPS kapcsolaton küldünk.');
    }

    const body = new URLSearchParams();
    body.set('text', text);
    body.set('language', language);
    body.set('enabledOnly', 'false');
    if (options.username && options.apiKey) {
        body.set('username', options.username.trim());
        body.set('apiKey', options.apiKey.trim());
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    const abortParent = () => controller.abort();
    if (parentSignal?.aborted) controller.abort();
    else parentSignal?.addEventListener('abort', abortParent, { once: true });

    try {
        const response = await fetch(endpoint.toString(), {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Accept': 'application/json'
            },
            body,
            signal: controller.signal
        });
        if (!response.ok) {
            throw new Error(`LanguageTool HTTP ${response.status}: ${response.statusText || 'ellenőrzési hiba'}`);
        }

        const data = await response.json();
        const matches = Array.isArray(data?.matches) ? data.matches : [];
        const hints = matches.slice(0, 15).map((match: any) => {
            const category = match?.rule?.category?.name || match?.rule?.id || 'Nyelvi szabály';
            const message = String(match?.message || match?.shortMessage || '').replace(/\s+/g, ' ').trim();
            const context = String(match?.context?.text || '').replace(/\s+/g, ' ').trim();
            const replacements = Array.isArray(match?.replacements)
                ? match.replacements.slice(0, 3).map((r: any) => String(r?.value || '').trim()).filter(Boolean)
                : [];
            if (!message) return '';
            return `- ${category}: ${message}${context ? ` | Kontextus: "${context.slice(0, 220)}"` : ''}${replacements.length ? ` | Lehetséges javítások: ${replacements.join(' / ')}` : ''}`;
        }).filter(Boolean);

        return { language: String(data?.language?.code || language), hints };
    } finally {
        clearTimeout(timeoutId);
        parentSignal?.removeEventListener('abort', abortParent);
    }
};
