// ════════════════════════════════════════════════════════════════════════
// EGYÉNI SZOLGÁLTATÓK (Custom OpenAI-compatible Providers) — TASK-5
// ════════════════════════════════════════════════════════════════════════
//
// Ez a modul lehetővé teszi a felhasználó számára, hogy saját OpenAI-kompatibilis
// szolgáltatókat adjon hozzá a Story Alive alkalmazáshoz. Minden egyéni
// szolgáltató a `localStorage.custom_providers` kulcs alatt kerül tárolásra
// JSON formátumban, így az adatok a böngésző bezárása után is megmaradnak.
//
// A modul felelősségei:
//   1. A CustomProvider adatszerkezet definiálása (exportált típus).
//   2. localStorage olvasás/írás a custom_providers kulcson.
//   3. Segédfüggvények, amiket az aiBase.ts és az aiText.ts használnak fel
//      a baseUrl, apiKey és modellek kikereséséhez egy modell ID alapján.
//
// A custom provider ID-k formátuma: `custom-<timestamp>` (pl. "custom-1793000000000"),
// ami garantálja az egyediséget anélkül, hogy külön számlálót kellene vezetni.
//
// Modell ID-k: egy modellhez tartozhat "custom-<id>:<modelId>" prefixelt formátum
// is (pl. "custom-1793000000000:gpt-4o"), ami egyértelművé teszi, hogy melyik
// egyéni szolgáltatóhoz tartozik. Ezen kívül az aiBase.ts a `models` tömbből
// is kikeresi a szolgáltatót, ha a modell ID szerepel benne.
// ════════════════════════════════════════════════════════════════════════

/**
 * Egy egyéni (custom) OpenAI-kompatibilis szolgáltató adatai.
 * A szolgáltató a `localStorage.custom_providers` kulcs alatt kerül tárolásra,
 * egy CustomProvider[] tömb elemeként.
 */
export interface CustomProvider {
    /** Egyedi azonosító, formátuma "custom-<timestamp>" (pl. "custom-1793000000000"). */
    id: string;
    /** Megjelenítendő név, pl. "Saját szerver". */
    name: string;
    /**
     * Az OpenAI-kompatibilis API alap-URL-je, pl. "https://my-server.com/v1".
     * A `/chat/completions` végpontot ezen az URL-en belül keressük.
     * Fontos, hogy ne végződjön perjelre (a hívó oldalon strip-eljük).
     */
    baseUrl: string;
    /** API kulcs (Bearer token). Lehet üres string nyílt szervernél. */
    apiKey: string;
    /** A szolgáltató által támogatott modell ID-k listája, pl. ["gpt-4o", "my-model-7b"]. */
    models: string[];
    /** Létrehozási időpont (Date.now() timestamp). */
    createdAt: number;
}

/** localStorage kulcs, ahol az egyéni szolgáltatókat tároljuk. */
const STORAGE_KEY = 'custom_providers';

/**
 * Biztonságosan olvassa ki az egyéni szolgáltatók listáját a localStorage-ból.
 * Hiba vagy üres/érvénytelen adat esetén üres tömböt ad vissza — sosem dob
 * kivételt, így a hívó oldal nem kell try/catch-be burkolja.
 *
 * @returns A tárolt CustomProvider[] tömb, vagy [] ha nincs adat / hiba van.
 */
export const getCustomProviders = (): CustomProvider[] => {
    try {
        if (typeof localStorage === 'undefined') return [];
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        // Csak az érvényes elemeket tartjuk meg (alapmezők jelenléte).
        return parsed.filter(
            (p: any): p is CustomProvider =>
                p && typeof p.id === 'string' && typeof p.name === 'string' &&
                typeof p.baseUrl === 'string' && Array.isArray(p.models)
        );
    } catch {
        return [];
    }
};

/**
 * Biztonságosan elmenti az egyéni szolgáltatók listáját a localStorage-ba.
 * A függvény csendben elnyeli a quota / szerializációs hibákat.
 *
 * @param providers A mentendő CustomProvider[] tömb.
 */
export const saveCustomProviders = (providers: CustomProvider[]): void => {
    try {
        if (typeof localStorage === 'undefined') return;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(providers));
    } catch {
        // Quota exceeded vagy egyéb localStorage hiba — csendben elnyeljük,
        // hogy a UI ne omoljon össze emiatt.
    }
};

/**
 * Új egyéni szolgáltatót ad hozzá. A függvény automatikusan generál egy
 * egyedi ID-t (`custom-<timestamp>` formátumban) és kitölti a `createdAt`
 * mezőt. A többi mezőnek a paraméterben kell szerepelnie.
 *
 * @param provider Az új szolgáltató adatai (id és createdAt nélkül).
 * @returns A létrejött CustomProvider (id + createdAt kitöltve).
 */
export const addCustomProvider = (
    provider: Omit<CustomProvider, 'id' | 'createdAt'>
): CustomProvider => {
    const newProvider: CustomProvider = {
        ...provider,
        id: `custom-${Date.now()}`,
        createdAt: Date.now(),
        // Biztosítjuk, hogy a models és apiKey mindig string[] / string legyen.
        models: Array.isArray(provider.models) ? provider.models.filter(m => typeof m === 'string' && m.trim().length > 0) : [],
        apiKey: provider.apiKey || '',
        baseUrl: (provider.baseUrl || '').trim().replace(/\/+$/, ''), // lezáró perjelek eltávolítása
        name: (provider.name || '').trim()
    };
    const providers = getCustomProviders();
    providers.push(newProvider);
    saveCustomProviders(providers);
    return newProvider;
};

/**
 * Eltávolít egy egyéni szolgáltatót az ID alapján.
 *
 * @param id A törlendő szolgáltató azonosítója.
 */
export const removeCustomProvider = (id: string): void => {
    const providers = getCustomProviders();
    saveCustomProviders(providers.filter(p => p.id !== id));
};

/**
 * Frissít egy meglévő egyéni szolgáltatót. Csak a megadott mezőket írja
 * felül, a többit változatlanul hagyja (Partial update).
 *
 * @param id      A frissítendő szolgáltató azonosítója.
 * @param updates  A módosítandó mezők (Partial<CustomProvider>).
 * @returns        A frissített CustomProvider, vagy undefined ha nem létezik.
 */
export const updateCustomProvider = (
    id: string,
    updates: Partial<CustomProvider>
): CustomProvider | undefined => {
    const providers = getCustomProviders();
    const idx = providers.findIndex(p => p.id === id);
    if (idx === -1) return undefined;
    const updated: CustomProvider = { ...providers[idx], ...updates };
    // A baseUrl-t újra normalizáljuk, ha módosították.
    if (updates.baseUrl !== undefined) {
        updated.baseUrl = (updated.baseUrl || '').trim().replace(/\/+$/, '');
    }
    if (updates.models !== undefined && Array.isArray(updated.models)) {
        updated.models = updated.models.filter(m => typeof m === 'string' && m.trim().length > 0);
    }
    providers[idx] = updated;
    saveCustomProviders(providers);
    return updated;
};

/**
 * Kikeres egy egyéni szolgáltatót az ID alapján.
 *
 * @param id A keresett szolgáltató azonosítója.
 * @returns  A megtalált CustomProvider, vagy undefined ha nem létezik.
 */
export const getCustomProviderById = (id: string): CustomProvider | undefined => {
    return getCustomProviders().find(p => p.id === id);
};

/**
 * Kikeresi egy egyéni szolgáltató baseUrl-jét az ID alapján.
 * Az aiBase.ts és az aiText.ts használja, amikor egy custom-<id> providerhez
 * tartozó API hívást kell intézni — ilyenkor a statikus PROVIDER_BASE_URLS
 * térkép nem tartalmazza az URL-t, így ebből a dinamikus localStorage-forrásból
 * kell kikérni.
 *
 * @param providerName A szolgáltató ID-ja (pl. "custom-1793000000000").
 * @returns            A baseUrl (pl. "https://my-server.com/v1"), vagy undefined.
 */
export const getCustomProviderBaseUrl = (providerName: string): string | undefined => {
    const cp = getCustomProviderById(providerName);
    return cp?.baseUrl || undefined;
};

/**
 * Kikeresi egy egyéni szolgáltató API kulcsát az ID alapján.
 * A getRawApiKey() használja, ha a providerId "custom-..." formátumú.
 *
 * @param providerName A szolgáltató ID-ja.
 * @returns            Az API kulcs, vagy undefined ha nincs / üres.
 */
export const getCustomProviderApiKey = (providerName: string): string | undefined => {
    const cp = getCustomProviderById(providerName);
    if (!cp) return undefined;
    return cp.apiKey && cp.apiKey.trim().length > 0 ? cp.apiKey.trim() : undefined;
};

/**
 * Visszaadja egy egyéni szolgáltató által támogatott modell ID-k listáját.
 * A getAvailableModels() használja, amikor az egyéni szolgáltatók modelljeit
 * regisztrálja a modell-kereső térképbe.
 *
 * Ha a szolgáltató nem létezik, üres tömböt ad vissza.
 *
 * @param providerName A szolgáltató ID-ja.
 * @returns            A modellek tömbje (sosem undefined; üres ha nincs).
 */
export const getCustomProviderModels = (providerName: string): string[] => {
    const cp = getCustomProviderById(providerName);
    return cp?.models || [];
};
