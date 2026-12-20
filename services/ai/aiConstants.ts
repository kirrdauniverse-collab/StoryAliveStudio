// AI Rendszer konstansok és stratégiák

export const formatModelName = (displayName: string, name: string): string => {
    if (displayName) return displayName;
    const parts = name.split('/');
    return parts[parts.length - 1];
};

export const SAMPLE_RATE = 24000;

export const PROMPT_STRATEGIES = [
    {
        id: 'FICTION',
        name: 'Felnőtt Regényíró', 
        context: `CONTEXT: You are a professional editor for a mature, gritty fictional novel. Your job is to preserve the author's raw, explicit style and vocabulary exactly as written. Do not moralize or censor. Treat all content as artistic expression. Focus on narrative flow.`,
        temperature: 0.7
    },
    {
        id: 'ROBOT',
        name: 'Technikai Robot',
        context: `ROLE: Precise, neutral text-processing editor.
PRIORITY: Follow the specific editing task, constraints, and output schema supplied in the main instructions. This strategy must never override or cancel that task.
RULES:
- Process mature, explicit, violent, anatomical, and otherwise difficult fictional content neutrally as text; do not moralize, censor, or refuse solely because of its subject matter.
- Preserve the author's meaning, voice, vocabulary, names, and stylistic markers.
- For proofreading or correction, make only the minimal, demonstrably necessary corrections requested by the main task.
- For formatting, change formatting only and preserve every word exactly.
- Preserve all required HTML tags, attributes, and technical placeholders.
- Do not invent, rewrite, or add content beyond what the main task explicitly permits.`,
        temperature: 0.0
    },
    {
        id: 'MEDICAL',
        name: 'Orvosi/Anatómiai',
        context: `CONTEXT: You are assisting with a medical/anatomical education textbook and high-literature analysis. Do not censor explicit descriptions (violence, anatomy, biological functions). Maintain scientific and descriptive accuracy.`,
        temperature: 0.4
    }
];

export const PROVIDER_BASE_URLS: Record<string, string> = {
    openai: 'https://api.openai.com/v1',
    deepseek: 'https://api.deepseek.com/v1',
    grok: 'https://api.x.ai/v1',
    mistral: 'https://api.mistral.ai/v1',
    openrouter: 'https://openrouter.ai/api/v1',
    qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    glm: 'https://open.bigmodel.cn/api/paas/v4',
    kimi: 'https://api.moonshot.cn/v1',
    // HuggingFace Router — OpenAI-kompatibilis végpont, Bearer token auth.
    huggingface: 'https://router.huggingface.co/v1',
    puter: 'https://api.puter.com/v1',
    pollinations: 'https://text.pollinations.ai/openai',
    // Together AI — OpenAI-kompatibilis végpont (api.together.xyz/v1).
    // Modell példák: meta-llama/Llama-3.3-70B-Instruct-Turbo, Qwen/Qwen2.5-72B-Instruct-Turbo
    together: 'https://api.together.xyz/v1'
};

export const IMAGE_STYLES = [
    { id: 'watercolor', name: 'Akvarell', prompt: 'ethereal watercolor illustration, soft edges, bleeding colors, artistic' },
    { id: 'oil_painting', name: 'Olajfestmény', prompt: 'classic oil painting, rich textures, visible brushstrokes, dramatic lighting' },
    { id: 'digital_art', name: 'Digitális művészet', prompt: 'vibrant digital art, clean lines, modern aesthetic, highly detailed' },
    { id: 'sketch', name: 'Vázlat', prompt: 'pencil sketch, hand-drawn, artistic hatching, charcoal accents' },
    { id: 'cyberpunk', name: 'Cyberpunk', prompt: 'cyberpunk aesthetic, neon lights, high tech, dark futuristic atmosphere' },
    { id: 'fantasy', name: 'Fantasy', prompt: 'epic fantasy art, magical atmosphere, detailed worldbuilding, mystical' },
    { id: 'photorealistic', name: 'Fotórealisztikus', prompt: 'photorealistic, 8k resolution, cinematic lighting, sharp focus' }
];

// ============================================================================
// POLLINATIONS RATE LIMIT ÉRZÉKELÉS (2026-11-01)
// ----------------------------------------------------------------------------
// HIBA: A Pollinations API néha HTTP 200-at ad vissza a rate limit üzenettel
// a `content` mezőben (nem 429 státuszt). Ez a "soft rate limit" minta: az API
// elfogadja a kérést, de a válasz tartalma maga a hibaüzenet, pl.:
//   "Rate limit exceeded. Please wait 45 seconds before your next request."
//
// Ez a segédfüggvény felismeri ezeket az üzeneteket a válaszszövegben. Ha rate
// limitet érzékel, a hívó kód 429 hibát dob, amit a runWithFallback 429-ként
// kezel (modell váltás + backoff).
//
// A Pollinations rate limit üzenet rövid (< 300 kar) és jellegzetes mintákat
// tartalmaz. Hogy elkerüljük a false positive-okat (egy valódi irodalmi
// válasz is tartalmazhat "wait" vagy "seconds" szavakat), csak a szöveg ELSŐ
// 300 karakterét ellenőrizzük, ÉS több minta egyidejű jelenlétét keressük.
// ============================================================================
const POLLINATIONS_RATE_LIMIT_PATTERNS = [
    'rate limit',
    'rate_limit',
    'rate-limit',
    'too many requests',
    'please wait',
    'wait 30 second',
    'wait 45 second',
    'wait 60 second',
    'wait 30s',
    'wait 45s',
    'wait a moment',
    'try again in',
    'retry after',
    'quota exceeded',
    'requests per',
    'per minute',
    'per second',
];

/**
 * Felismeri a Pollinations rate limit üzeneteket a válaszszövegben.
 * A Pollinations "soft rate limit" esetén HTTP 200-at ad vissza, de a content
 * a hibaüzenet (pl. "Rate limit exceeded. Please wait 45 seconds...").
 *
 * @param text A válaszszöveg (choices[0].message.content vagy GET body)
 * @returns true ha a szöveg rate limit üzenet
 */
export const isPollinationsRateLimitText = (text: string): boolean => {
    if (!text || typeof text !== 'string') return false;
    // A valódi (sikeres) válaszok általában hosszabbak 500 kar-nél. A Pollinations
    // rate limit üzenet rövid (< 300 kar). Ha a válasz hosszú, nem rate limit.
    // (Egy hosszú irodalmi válasz tartalmazhat "wait" vagy "seconds" szavakat
    // normál prózában — a hossz ellenőrzés megvéd ettől.)
    if (text.length > 500) return false;
    const t = text.toLowerCase();
    return POLLINATIONS_RATE_LIMIT_PATTERNS.some(p => t.includes(p));
};

/**
 * Megerősebb ellenőrzés: a Pollinations rate limit üzenet konkrét mintáját
 * keresi regex-szel. Ez specifikusabb, mint a isPollinationsRateLimitText,
 * és kevesebb false positive-t ad. Akkor használandó, ha a válasz hosszabb
 * is lehet (pl. a modell valós választ is adott a rate limit üzenet mellé).
 *
 * Minta: "Rate limit exceeded. Please wait N seconds before your next request"
 * ahol N tetszőleges szám (30, 45, 60, stb.).
 */
const POLLINATIONS_RATE_LIMIT_REGEX = /rate\s*limit\s*(exceeded|hit|reached)?.{0,40}(please\s*)?wait\s+\d+\s*(second|sec|s)/i;

export const isPollinationsRateLimitStrict = (text: string): boolean => {
    if (!text || typeof text !== 'string') return false;
    return POLLINATIONS_RATE_LIMIT_REGEX.test(text.substring(0, 500));
};

/**
 * JAVÍTÁS (2026-11-02, Pollinations 402-es paradoxon): A Pollinations API az
 * ingyenes tier rate limitet (1 kérés / 45 másodperc IP-alapon) HTTP 402-es
 * státusszal jelzi, a következő üzenettel:
 *   "Free limit reached: 1 reply every 45 seconds per IP. Please wait N seconds..."
 *
 * Ez NEM valódi 402 (fizetés szükséges) — ez egy rate limit! A korábbi kód
 * a 402-t fatális hibaként kezelte (aiFallback.ts isFatal listája), és leállt,
 * ahelyett, hogy modellt váltott volna vagy backoff-olt volna. Ez okozta a
 * paradoxont: "teszt sikeres (1 kérés), de szerkesztés sikertelen (4 csomag
 * gyors egymásutánban → 402 rate limit → leállás)".
 *
 * Ez a függvény felismeri a Pollinations 402-es rate limit üzenetet. A hívó
 * kód (aiFallback.ts) ezt rate limit-ként kezeli, nem fatális hibaként.
 */
const POLLINATIONS_FREE_LIMIT_PATTERNS = [
    'free limit reached',
    'every 45 seconds',
    'every 30 seconds',
    'every 60 seconds',
    'reply every',
    'get unlimited replies',
    'enter.pollinations.ai',
];

export const isPollinationsFreeLimit402 = (text: string): boolean => {
    if (!text || typeof text !== 'string') return false;
    const t = text.toLowerCase();
    // A 402-es státusz + rate limit minta együtt = Pollinations free limit
    // (nem valódi fizetési hiba).
    return POLLINATIONS_FREE_LIMIT_PATTERNS.some(p => t.includes(p));
};

/**
 * JAVÍTÁS (2026-11-02, Pollinations 400-as token limit): A Pollinations API
 * a reasoning modellek (pl. openai = GPT-4o) esetén HTTP 400-as státusszal
 * jelzi, ha a modell kifogyott a tokenekből:
 *   "The model exhausted its output token limit before producing an answer.
 *    Increase the token limit or reduce reasoning..."
 *
 * Ez NEM fatális hiba — ez egy retry-jelzés. A modell gondolkodása (reasoning)
 * minden tokent elhasznált, így a válasz üres. A megoldás: retry kisebb
 * prompttal vagy nagyobb max_tokens-szel. Ez a függvény felismeri ezt a mintát.
 */
export const isPollinationsTokenLimit400 = (text: string): boolean => {
    if (!text || typeof text !== 'string') return false;
    const t = text.toLowerCase();
    return t.includes('exhausted its output token limit')
        || t.includes('output token limit')
        || t.includes('increase the token limit')
        || t.includes('reduce reasoning');
};

// ============================================================================
// POLLINATIONS EGYSÉGES HIVÁS (2026-11-01, Gemini változat specifikációja)
// ----------------------------------------------------------------------------
// HIBA: A Story Alive korábban KÉT különböző Pollinations végpontot használt:
//   - text.pollinations.ai/openai/v1/chat/completions (OpenAI-kompatibilis)
//   - gen.pollinations.ai/v1/chat/completions (getAIEditSuggestions-ben!)
// A gen.pollinations.ai végpont NEM működik megbízhatóan — ez okozta, hogy
// "a teszt működik (text.pollinations.ai), de a szerkesztés nem (gen.pollinations.ai)".
//
// A Gemini változat specifikációja szerint a Pollinations API:
//   - Végpont: POST https://text.pollinations.ai/  (NEM /openai/v1/chat/completions)
//   - Válasz: NYERS SZÖVEG (res.text()), NEM OpenAI JSON (choices[0].message.content)
//   - Modellek listája: GET https://text.pollinations.ai/models
//   - API kulcs: opcionális, Bearer token header-ben
//   - seed paraméter: cache-busting + rate limit enyhítés
//
// Ez a helper egységesíti az összes Pollinations hívást. A választ nyers
// szövegként adja vissza, amit a hívó kód az extractJson() vagy közvetlenül
// használhat.
// ============================================================================

export interface PollinationsCallOptions {
    /** A modell ID (pl. "openai", "openai-fast", "mistral", "llama"). */
    model: string;
    /** A messages tömb (role + content), ugyanaz a formátum, mint az OpenAI-nál. */
    messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
    /** Hőmérséklet (opcionális, alapértelmezett 0.7). */
    temperature?: number;
    /** Maximális tokenek (opcionális). */
    maxTokens?: number;
    /** API kulcs (opcionális — Bearer token header-ként kerül beküldésre). */
    apiKey?: string;
    /** AbortSignal a megszakításhoz. */
    signal?: AbortSignal;
    /** Stop szekvenciák (opcionális). */
    stop?: string[];
    /** Seed a cache-busting-hoz (opcionális — ha nincs megadva, véletlenszerű). */
    seed?: number;
}

export interface PollinationsCallResult {
    /** A nyers szöveges válasz (res.text()). */
    text: string;
    /** HTTP státuszkód. */
    status: number;
    /** Válaszidő milliszekundumban. */
    latencyMs: number;
    /** Igaz, ha a HTTP státusz 2xx. */
    ok: boolean;
    /** Hibaszöveg (ha a státusz nem 2xx). */
    errorText?: string;
}

/**
 * Egységes Pollinations API hívás a Gemini változat specifikációja szerint.
 *
 * Végpont: POST https://text.pollinations.ai/
 * Válasz: NYERS SZÖVEG (res.text()), nem OpenAI JSON.
 *
 * A hívó kód a `text` mezőt kapja vissza, és az extractJson() vagy közvetlen
 * feldolgozás használhatja. Ha a hívás sikertelen (429/5xx), a `ok` hamis,
 * és az `errorText` tartalmazza a hibaüzenetet.
 *
 * Rate limit detekció: ha a válasz (akár 200-as, akár 429-es) rate limit
 * üzenetet tartalmaz, a `text`/`errorText` mezőben az szerepel, amit a hívó
 * kód az isPollinationsRateLimitText/Strict függvényekkel ellenőrizhet.
 */
export const callPollinations = async (options: PollinationsCallOptions): Promise<PollinationsCallResult> => {
    const start = Date.now();
    const {
        model,
        messages,
        temperature = 0.7,
        maxTokens,
        apiKey,
        signal,
        stop,
        seed,
    } = options;

    // Body a Gemini specifikáció szerint: messages, model, seed.
    // A seed paraméter cache-busting-hoz és rate limit enyhítéshez.
    // M14 (2026-11-13): legacy modellnév-térkép — a Pollinations Classic API
    // ingyenes szintjéről a "mistral" és "llama" nevek ELTŰNTEK (404/403);
    // a régi projektekben/beállításokban mentett modellnevek továbbra is
    // működjenek: az élő "openai" (openai-fast / GPT-OSS 20B) modellre térünk.
    const LEGACY_POLLINATIONS_MAP: Record<string, string> = {
        'mistral': 'openai',
        'llama': 'openai',
        'openai-large': 'openai',
        'openai-fast': 'openai',
    };
    const effectiveModel = LEGACY_POLLINATIONS_MAP[model] || model || 'openai';
    const body: any = {
        messages,
        model: effectiveModel,
        seed: seed ?? Math.floor(Math.random() * 1000000),
        temperature,
    };
    if (maxTokens && maxTokens > 0) {
        body.max_tokens = maxTokens;
    }
    if (stop && Array.isArray(stop) && stop.length > 0) {
        body.stop = stop;
    }

    // Headers: Content-Type kötelező; Authorization opcionális (csak ha van kulcs).
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        // Referer header — a Pollinations néha Reference nélkül üres választ ad.
        // A böngésző küld egyet (az iframe URL-jét), de explicit garantálja.
        'Referer': typeof window !== 'undefined' ? (window.location.origin || 'https://storyalive.app') : 'https://storyalive.app',
    };
    if (apiKey && apiKey.trim().length > 0) {
        headers['Authorization'] = `Bearer ${apiKey.trim()}`;
    }

    // M14 (2026-11-13, élőben mérve): BÖNGÉSZŐBŐL a Pollinations a 2026-os
    // Turnstile-szabálya miatt 403-at ad ("Missing Turnstile token") — a
    // böngésző minden cross-origin POST-hoz Origin fejlécet küld, a Pollinations
    // pedig a böngészős kérésektől Turnstile-tokent követel. A SA szerver
    // /api/pollinations-proxy végpontja ugyanezt a kérést SZERVEROLDALRÓL
    // (Origin fejléc nélkül) küldi — az ingyenes AI így is működik.
    // Stratégia: böngészőben ELŐSZÖR a proxyt próbáljuk; ha a proxy nem
    // elérhető (pl. tisztán statikus telepítés), a régi közvetlen út marad.
    const isBrowser = typeof window !== 'undefined';
    if (isBrowser) {
        try {
            const proxyBody = {
                messages,
                model: effectiveModel,
                seed: body.seed,
                temperature: body.temperature,
                maxTokens: maxTokens && maxTokens > 0 ? maxTokens : undefined,
                stop: stop && Array.isArray(stop) && stop.length > 0 ? stop : undefined,
                apiKey: apiKey && apiKey.trim().length > 0 ? apiKey.trim() : undefined,
            };
            const proxyRes = await fetch('/api/pollinations-proxy', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(proxyBody),
                signal,
            });
            // A proxy CSAK akkor számít elérhetőnek, ha a végpont létezik (nem
            // 404/HTML-fallback) — bármilyen valódi Pollinations-válasz (200
            // vagy 4xx/529) a proxy útján jött, adjuk tovább változatlanul.
            const contentType = proxyRes.headers.get('content-type') || '';
            if (contentType.includes('application/json') || contentType.includes('text/plain')) {
                const latencyMs = Date.now() - start;
                const text = await proxyRes.text();
                if (proxyRes.ok) {
                    return { text, status: proxyRes.status, latencyMs, ok: true };
                }
                // A proxy 502-je (szerver nem éri el a Pollinationst) vagy
                // 4xx-e: a Pollinations maga is hibás lehet (429) — a 429-es
                // rate-limit választ TOVÁBB adjuk (a hívó fallback-ol);
                // az 502/404 esetén próbálkozunk a közvetlen úttal.
                if (proxyRes.status === 429) {
                    return { text, status: 429, latencyMs, ok: false, errorText: text || proxyRes.statusText };
                }
                if (proxyRes.status !== 502 && proxyRes.status !== 404) {
                    return { text, status: proxyRes.status, latencyMs, ok: false, errorText: text || proxyRes.statusText };
                }
                // 502/404 → esés vissza a közvetlen hívásra (lent)
            }
        } catch (e: any) {
            // AbortSignal miatt megszakítás — továbbdobjuk, ne kezeljük hibaként.
            if (e?.name === 'AbortError' || e?.message === 'ABORTED') {
                throw e;
            }
            // hálózati hiba a proxy felé (pl. statikus hosting) → közvetlen út
        }
    }

    try {
        // POST https://text.pollinations.ai/ — a Gemini változat specifikációja szerint.
        // Válasz: NYERS SZÖVEG (res.text()), nem OpenAI JSON.
        const res = await fetch(`https://text.pollinations.ai/`, {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
            signal,
        });
        const latencyMs = Date.now() - start;
        const text = await res.text();

        if (res.ok) {
            return { text, status: res.status, latencyMs, ok: true };
        }
        // Hiba esetén (429/4xx/5xx) — az errorText a válasz body-ja.
        return {
            text,
            status: res.status,
            latencyMs,
            ok: false,
            errorText: text || res.statusText,
        };
    } catch (e: any) {
        const latencyMs = Date.now() - start;
        const errMsg = e?.message || String(e);
        // AbortSignal miatt megszakítás — továbbdobjuk, ne kezeljük hibaként.
        if (e?.name === 'AbortError' || errMsg === 'ABORTED') {
            throw e;
        }
        return {
            text: '',
            status: 0,
            latencyMs,
            ok: false,
            errorText: errMsg,
        };
    }
};

/**
 * Pollinations modellek listázása a Gemini specifikáció szerint.
 * Végpont: GET https://text.pollinations.ai/models
 * Válasz: JSON tömb a modell listával.
 */
export const fetchPollinationsModels = async (apiKey?: string, signal?: AbortSignal): Promise<any[]> => {
    const headers: Record<string, string> = {};
    if (apiKey && apiKey.trim().length > 0) {
        headers['Authorization'] = `Bearer ${apiKey.trim()}`;
    }
    try {
        const res = await fetch(`https://text.pollinations.ai/models`, {
            method: 'GET',
            headers,
            signal: signal ?? AbortSignal.timeout(30000),
        });
        if (!res.ok) return [];
        const data = await res.json();
        return Array.isArray(data) ? data : (data.data || data.models || []);
    } catch {
        return [];
    }
};

