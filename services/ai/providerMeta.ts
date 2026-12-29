// ─── SZOLGÁLTATÓ-METAADATOK (D1, 2026-11-08 — Kiro lib/ai-providers.ts mintája) ──
// A Kiro-változat minden providernél tartalmazott: kulcsigénylő URL-t,
// "ingyenes limit" leírást és erősség/gyengeség címkéket. Nálunk ezek
// sehol sem jelentek meg — a felhasználónak magának kellett kitalálnia,
// hol és hogyan szerezzen API-kulcsot. Mostantól a Beállítások provider
// kártyáin megjelenik a „Kulcs beszerzése" link és a limit-információ.
export interface ProviderMeta {
    /** Rövid leírás az ingyenes szintről / limitről. */
    freeLimit?: string;
    /** Közvetlen URL, ahol API-kulcs kérhető. */
    apiKeyUrl?: string;
    /** Erősségek (rövid címkék). */
    strengths?: string[];
    /** Gyengeségek (rövid címkék). */
    weaknesses?: string[];
}

export const PROVIDER_META: Record<string, ProviderMeta> = {
    google: {
        freeLimit: 'Ingyenes: ~15 keres/perc, 1500 keres/nap',
        apiKeyUrl: 'https://aistudio.google.com/app/apikey',
        strengths: ['1M+ token kontextus', 'Gyors Flash modellek'],
        weaknesses: ['Google-fiók kell', 'Régiók szerint geo-blokk lehetséges']
    },
    pollinations: {
        freeLimit: 'Kulcs nélkül is működik (szöveg + kép)',
        apiKeyUrl: 'https://enter.pollinations.ai',
        strengths: ['Nem kell regisztráció', 'Ingyenes képgenerálás (FLUX)'],
        weaknesses: ['Sebességkorlát kulcs nélkül (~1 kép / 45 mp)']
    },
    openrouter: {
        freeLimit: 'Ingyenes :free modellek + fizetős modellek',
        apiKeyUrl: 'https://openrouter.ai/keys',
        strengths: ['400+ modell egy kulccsal'],
        weaknesses: ['Regisztráció kell']
    },
    tokenra: {
        freeLimit: 'Az Ox Alpha útvonal elérhetősége és kvótája fiókfüggő; ellenőrizd a Tokenra felületén.',
        apiKeyUrl: 'https://tokenra.io/register',
        strengths: ['OpenAI-kompatibilis API', 'Ox Alpha modellútvonal'],
        weaknesses: ['Külön szolgáltató és külön API-kulcs', 'A limitek változhatnak']
    },
    mistral: {
        freeLimit: 'Ingyenes tier korlátokkal',
        apiKeyUrl: 'https://console.mistral.ai/api-keys',
        strengths: ['Európai adatvédelem', 'Ingyenes tier'],
        weaknesses: ['Regisztráció kell']
    },
    openai: {
        freeLimit: 'Nincs ingyenes tier (feltételes új fiókoknak)',
        apiKeyUrl: 'https://platform.openai.com/api-keys',
        strengths: ['Legjobb minőség (GPT-4o, DALL-E 3)'],
        weaknesses: ['Fizetős']
    },
    deepseek: {
        freeLimit: 'Nagyon olcsó, nem ingyenes',
        apiKeyUrl: 'https://platform.deepseek.com/api_keys',
        strengths: ['Nagyon olcsó', 'Erős logika (R1)'],
        weaknesses: ['Kínai szerverek']
    },
    huggingface: {
        freeLimit: 'Ingyenes API token korlátokkal',
        apiKeyUrl: 'https://huggingface.co/settings/tokens',
        strengths: ['Hatalmas modellválaszték'],
        weaknesses: ['Lassabb inference']
    },
    grok: {
        freeLimit: 'Nincs ingyenes tier',
        apiKeyUrl: 'https://console.x.ai',
        strengths: ['Valós idejű ismeretek'],
        weaknesses: ['Fizetős']
    },
    together: {
        freeLimit: '$5 induló kredit',
        apiKeyUrl: 'https://api.together.ai/settings/api-keys',
        strengths: ['Gyors inference', 'Nyílt modellek'],
        weaknesses: ['Kredit elfogy']
    }
};

/** Provider metaadat lekérése (üres objektum, ha nincs). */
export const getProviderMeta = (providerId: string): ProviderMeta =>
    PROVIDER_META[providerId] || {};

/**
 * D2 (Kiro suggestLargeContextModel mintája): ha a szöveg hosszú (>2000 szó)
 * és a kiválasztott modell kontextusablaka kicsi (<200k token), a Kiro egy
 * providerspecifikus nagy-kontextus javaslatot ad. Visszaadja a javaslat
 * szövegét, vagy null-t, ha nincs szükség figyelmeztetésre.
 */
export const suggestLargeContextModel = (
    modelId: string | undefined,
    contextWindow: number | undefined,
    wordCount: number
): string | null => {
    if (wordCount < 2000) return null;
    const ctx = contextWindow || 0;
    if (ctx >= 200000) return null;
    return `A szöveg ${wordCount.toLocaleString('hu-HU')} szó, a kiválasztott modell (` +
        `${modelId || 'auto'}${ctx ? `, ~${Math.round(ctx / 1000)}k token` : ''}) kontextusa ehhez ` +
        `kicsi lehet. Az AUTO mód darabolja a szöveget (működik, de lassabb és a ` +
        `fejezetek közti összefüggések gyengébbek). Nagyobb kontextusú modell ` +
        `javasolt: Gemini 2.5 Pro / 1M token, GPT-4.1 / 1M token, vagy Claude Sonnet / 200k.`;
};
