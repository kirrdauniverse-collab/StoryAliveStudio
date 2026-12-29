import { TOOLTIPS } from './tooltips';
import React, { useEffect, useState } from 'react';
import { logger, LogEntry, LogLevel } from '../services/loggerService';
import { exportAppToTextFile } from '../services/textExportService';
import { Settings, Download, Trash2, AlertTriangle, FileText, Zap, AlertCircle, Link, ImagePlus, Gamepad2, RefreshCw, Minus, Plus, Bot, BookOpen, Type } from './Icons';
import { ProviderSettings, LocalLLMType, LocalLLMModel } from '../types';
import { CounterInput } from './CounterInput';
import { ModelManager } from './ModelManager';
import { t as translate, getAvailableLanguages } from '../services/i18n';
import {
    getLocalLLMDefaultUrl, testLocalLLMConnection, refreshLocalLLMModels,
    registerLocalLLMAsFallback, unregisterLocalLLMFromFallback, getLocalLLMFallbackModels,
    getRawApiKey, saveApiKey, deleteApiKey, syncConfigToBackend,
    refreshTokenraKeyStatus, saveTokenraApiKey, deleteTokenraApiKey
} from '../services/ai/aiBase';
import { PROVIDER_BASE_URLS } from '../services/ai/aiConstants';
import ComfyUIWorkflowSettings from './ComfyUIWorkflowSettings';
// D1 (2026-11-08): provider-metaadatok (ingyenes limit, kulcsigénylő URL,
// erősségek/gyengeségek) a provider-státusz kártyákhoz.
import { getProviderMeta } from '../services/ai/providerMeta';
// TASK-5: Egyéni szolgáltatók hozzáadása a Provider Health Check listához.
// A custom provider-ek dinamikusan kerülnek a health check-hez, így a
// felhasználó ellenőrizni tudja, hogy a saját egyéni végpontjai is
// elérhetők-e. A customProviders.ts modulból importáljuk a listázó
// segédfüggvényt és a CustomProvider típust.
import { getCustomProviders, type CustomProvider } from '../services/ai/customProviders';

interface SettingsModuleProps {
    debugMode: boolean;
    setDebugMode: (enabled: boolean) => void;
    providerSettings: ProviderSettings;
    // TÍPUSJAVÍTÁS (2026-11-07, tsc): a komponens funkcionális frissítést is használ
    // (prev => ({...prev, ...})) — a React useState setter ezt engedi, a szűk
    // (settings: ProviderSettings) => void prop-típus viszont nem. Bővítve.
    setProviderSettings: (settings: ProviderSettings | ((prev: ProviderSettings) => ProviderSettings)) => void;
    // 4. kör (5. rész): világos/sötét váltó közvetlenül a beállításokban is.
    // Opcionális, hogy a komponens önállóan is használható maradjon.
    darkMode?: boolean;
    setDarkMode?: (dark: boolean) => void;
}

const SettingsModule: React.FC<SettingsModuleProps> = ({ debugMode, setDebugMode, providerSettings, setProviderSettings, darkMode, setDarkMode }) => {
    const [activeTab, setActiveTab] = useState<'system' | 'integrations'>('system');
    const [logs, setLogs] = useState<LogEntry[]>([]);
    // Naplózás be/ki (2026-11-09): alapból INAKTÍV, a loggerService tartja az állapotot.
    const [logEnabled, setLogEnabled] = useState(logger.isEnabled());
    const [filter, setFilter] = useState<LogLevel | 'all'>('all');

    // ── HELYI MODELL (Local LLM) UI ÁLLAPOT ────────────────────────────────
    // Ezek a state-ek csak a SettingsModule-on belül élnek — nincs hatásuk
    // a perzisztens ProviderSettings-re, kivéve ha a felhasználó explicit
    // módosít valamelyik mezőn (az handleChange-en keresztül).
    const [localLLMTesting, setLocalLLMTesting] = useState(false);
    const [localLLMStarting, setLocalLLMStarting] = useState(false);
    const [localLLMTestMsg, setLocalLLMTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const [localLLMRefreshing, setLocalLLMRefreshing] = useState(false);
    const [localLLMModels, setLocalLLMModels] = useState<LocalLLMModel[]>([]);

    // ── PROVIDER HEALTH CHECK UI ÁLLAPOT ───────────────────────────────────
    // A Provider Health Check funkció (cron-review #2) vizuálisan mutatja,
    // mely AI provider-ek érhetők el a szerver földrajzi elhelyezkedéséből.
    // Ez kritikus a geo-blokkolt Google/OpenAI felismeréséhez.
    type ProviderHealthStatus = 'unknown' | 'checking' | 'ok' | 'no-key' | 'error';
    interface ProviderHealth {
        id: string;
        name: string;
        status: ProviderHealthStatus;
        detail: string;
        latencyMs?: number;
    }
    const [providerHealth, setProviderHealth] = useState<ProviderHealth[]>([
        { id: 'google', name: 'Google Gemini', status: 'unknown', detail: '' },
        { id: 'mistral', name: 'Mistral AI', status: 'unknown', detail: '' },
        { id: 'openrouter', name: 'OpenRouter', status: 'unknown', detail: '' },
        { id: 'tokenra', name: 'Tokenra (Ox Alpha)', status: 'unknown', detail: '' },
        { id: 'pollinations', name: 'Pollinations', status: 'unknown', detail: '' },
        { id: 'openai', name: 'OpenAI', status: 'unknown', detail: '' },
        { id: 'deepseek', name: 'DeepSeek', status: 'unknown', detail: '' },
        { id: 'huggingface', name: 'HuggingFace', status: 'unknown', detail: '' },
        { id: 'grok', name: 'xAI Grok', status: 'unknown', detail: '' },
        { id: 'together', name: 'Together AI', status: 'unknown', detail: '' },
        { id: 'qwen', name: 'Qwen', status: 'unknown', detail: '' },
        { id: 'glm', name: 'GLM', status: 'unknown', detail: '' },
        { id: 'kimi', name: 'Kimi', status: 'unknown', detail: '' },
        { id: 'puter', name: 'Puter', status: 'unknown', detail: '' },
    ]);
    const [healthChecking, setHealthChecking] = useState(false);
    const [healthCheckedAt, setHealthCheckedAt] = useState<number | null>(null);
    const [autoRefresh, setAutoRefresh] = useState(false);

    // ── IMAGE PROVIDER HEALTH CHECK (cron-review #4) ──────────────────────
    // A képgenerálási provider-ek külön tesztelése — a Pollinations image API
    // időszakos kimaradásokat mutat, ami kritikus a képregény/borító generáláshoz.
    const [imageProviderHealth, setImageProviderHealth] = useState<ProviderHealth[]>([
        { id: 'pollinations-image', name: 'Pollinations Kép', status: 'unknown', detail: '' },
        { id: 'google-imagen', name: 'Google Imagen', status: 'unknown', detail: '' },
    ]);
    const [imageHealthChecking, setImageHealthChecking] = useState(false);
    const [imageHealthCheckedAt, setImageHealthCheckedAt] = useState<number | null>(null);

    // ── PERZISZTENCIA (cron-review #3) ──────────────────────────────────────
    // A health check eredmények localStorage-be kerülnek, hogy a felhasználó
    // navigálás (modul váltás, Beállítások bezárása) után is lássa az utolsó
    // eredményeket. A tárolt adat: { results: ProviderHealth[], checkedAt: number }.
    const HEALTH_STORAGE_KEY = 'sa_provider_health';

    // Betöltjük a perzisztált eredményeket mount-kor
    useEffect(() => {
        try {
            const raw = localStorage.getItem(HEALTH_STORAGE_KEY);
            if (raw) {
                const data = JSON.parse(raw);
                // TASK-5: A perzisztált lista hossza korábban fix 8 volt (a 9
                // statikus providerből). Most, hogy a custom provider-ek is
                // dinamikusan hozzáadódnak, a hossz változhat. Elfogadjuk a
                // legalább 8 elemű listát — ha kevesebb (régi verzió), nem
                // töltjük be, mert a state-et nem akarjuk keverni az új
                // (kibővített) listával. Ha több (custom provider-ekkel
                // bővített), az is rendben van.
                if (data?.results && Array.isArray(data.results) && data.results.length >= 8) {
                    setProviderHealth(data.results);
                    setHealthCheckedAt(data.checkedAt || null);
                }
            }
        } catch { /* ignore corrupt data */ }
    }, []);

    // Mentjük az eredményeket, amikor frissülnek
    const persistHealth = (results: ProviderHealth[], checkedAt: number) => {
        try {
            localStorage.setItem(HEALTH_STORAGE_KEY, JSON.stringify({ results, checkedAt }));
        } catch { /* ignore quota errors */ }
    };

    /**
     * Provider Health Check — teszteli az összes konfigurált provider elérhetőségét.
     * Minden provider-hez egy GET /models kérést küld (ahol lehet) és méri a válaszidőt.
     * Ez feltárja a geo-blokkolt provider-eket (pl. Google "User location is not supported").
     */
    const runProviderHealthCheck = async () => {
        setHealthChecking(true);

        // TASK-5: Dinamikusan hozzáadjuk a custom provider-eket is a health
        // check listához, így a felhasználó látja, hogy a saját egyéni
        // végpontjai (pl. saját szerver, helyi LLM proxy) elérhetők-e.
        // A custom provider-ek ID-ja "custom-<timestamp>" formátumú, a
        // getRawApiKey() és a baseUrl kikeresését a standard ágak végzik
        // (a getRawApiKey már kezeli a custom-<id> prefixet; a baseUrl-t
        // a lentebbi `else` ágban a PROVIDER_BASE_URLS + getCustomProviderBaseUrl
        // kombinációjával keressük — de itt egyszerűen a `cp.baseUrl`
        // mezőt használjuk, mert a customProvider struktúrában direktben
        // benne van).
        const customProviders = getCustomProviders();
        const customEntries: { id: string; name: string; baseUrl?: string }[] = customProviders.map((cp: CustomProvider) => ({
            id: cp.id,
            name: `🔧 ${cp.name}`,
            baseUrl: cp.baseUrl
        }));

        const providers: { id: string; name: string; baseUrl?: string }[] = [
            { id: 'google', name: 'Google Gemini' },
            { id: 'mistral', name: 'Mistral AI' },
            { id: 'openrouter', name: 'OpenRouter' },
            { id: 'tokenra', name: 'Tokenra (Ox Alpha)' },
            { id: 'pollinations', name: 'Pollinations' },
            { id: 'openai', name: 'OpenAI' },
            { id: 'deepseek', name: 'DeepSeek' },
            { id: 'huggingface', name: 'HuggingFace' },
            { id: 'grok', name: 'xAI Grok' },
            { id: 'together', name: 'Together AI' },
            { id: 'qwen', name: 'Qwen' },
            { id: 'glm', name: 'GLM' },
            { id: 'kimi', name: 'Kimi' },
            { id: 'puter', name: 'Puter' },
            // TASK-5: egyéni szolgáltatók hozzáadása dinamikusan.
            ...customEntries
        ];

        // Kezdetben mindenkit 'checking'-ra állítunk. Ha custom provider-ek
        // is vannak, kiterjesztjük a providerHealth state-et is, hogy a UI
        // helyesen jelenjen meg.
        setProviderHealth(prev => {
            // A korábban perzisztált lista fix 9 elemű — a custom provider-ek
            // esetlegesen bővítik. Mindig az aktuális providers listára
            // szinkronizálunk, megőrizve a korábbi eredményeket, ahol lehetséges.
            const base = providers.map(p => {
                const existing = prev.find(x => x.id === p.id);
                return existing
                    ? { ...existing, status: 'checking' as ProviderHealthStatus, detail: '', latencyMs: undefined }
                    : { id: p.id, name: p.name, status: 'checking' as ProviderHealthStatus, detail: '', latencyMs: undefined };
            });
            return base;
        });

        // Párhuzamosan teszteljük az összes providert (gyorsabb)
        await refreshTokenraKeyStatus();
        const results = await Promise.all(providers.map(async (p) => {
            const key = getRawApiKey(p.id);
            // A custom provider-ek esetén a getRawApiKey dummy értéket ad vissza,
            // tehát a `!key` ág SOHA nem fut le náluk. A pollinations is
            // mentesül a kulcs-ellenőrzéstől.
            if (!key && p.id !== 'pollinations') {
                return { ...p, status: 'no-key' as ProviderHealthStatus, detail: 'Nincs API kulcs konfigurálva', latencyMs: undefined };
            }
            const start = Date.now();
            try {
                let res: Response;
                if (p.id === 'google') {
                    // Google Generative Language API — modellek listázása.
                    // 4. javítási kör: a kulcs fejlécben, nem URL query-ben.
                    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models`, {
                        headers: key ? { 'x-goog-api-key': key } : undefined,
                        signal: AbortSignal.timeout(15000)
                    });
                } else if (p.id === 'pollinations') {
                    // JAVÍTÁS (cron-review #3): A böngésző CORS korlátai miatt a
                    // Pollinations direct kérése 403-at ad. HELYETTE a saját
                    // szerveroldali /api/provider-health/pollinations végpontot
                    // hívjuk, ami a szerverről pingeli a Pollinations-t (nincs CORS).
                    const proxyUrl = `/api/provider-health/pollinations?XTransformPort=3001${key ? `&token=${encodeURIComponent(key)}` : ''}`;
                    const proxyRes = await fetch(proxyUrl, { signal: AbortSignal.timeout(15000) });
                    const proxyData = await proxyRes.json();
                    const latency = Date.now() - start;
                    if (proxyData?.status === 'ok') {
                        return { ...p, status: 'ok' as ProviderHealthStatus, detail: `Elérhető (${proxyData.latencyMs || latency}ms)`, latencyMs: proxyData.latencyMs || latency };
                    } else {
                        const errMsg = proxyData?.error || `HTTP ${proxyData?.httpStatus || '?'}`;
                        return { ...p, status: 'error' as ProviderHealthStatus, detail: errMsg.substring(0, 120), latencyMs: latency };
                    }
                } else {
                    // OpenAI-kompatibilis provider-ek: GET /models
                    // TASK-5: A custom provider-ek baseUrl-je a p.baseUrl
                    // mezőből jön (a fenti customEntries map-ből), ami ugyanaz,
                    // mint amit a getCustomProviderBaseUrl() visszaadna.
                    const baseUrl = p.id === 'tokenra' ? '/api/tokenra' : (p.baseUrl || PROVIDER_BASE_URLS[p.id]);
                    if (!baseUrl) {
                        return { ...p, status: 'error' as ProviderHealthStatus, detail: 'Ismeretlen baseUrl', latencyMs: undefined };
                    }
                    res = await fetch(`${baseUrl}/models`, {
                        headers: p.id === 'tokenra' ? {} : { 'Authorization': `Bearer ${key}` },
                        signal: AbortSignal.timeout(15000)
                    });
                }
                const latency = Date.now() - start;
                if (res.ok) {
                    return { ...p, status: 'ok' as ProviderHealthStatus, detail: `Elérhető (${latency}ms)`, latencyMs: latency };
                } else {
                    let errText = '';
                    try {
                        const data = await res.json();
                        errText = data?.error?.message || data?.message || `HTTP ${res.status}`;
                    } catch {
                        errText = `HTTP ${res.status}`;
                    }
                    // Rövid, felhasználóbarát hibaüzenet
                    let detail = errText.substring(0, 120);
                    if (errText.includes('location is not supported')) {
                        detail = 'Geo-blokkolt: a szerver régiója nem támogatott';
                    } else if (res.status === 401 || res.status === 403) {
                        detail = `Hitelesítési hiba (${res.status}): ${detail}`;
                    } else if (errText.includes('Insufficient')) {
                        detail = `Nincs egyenleg: ${detail}`;
                    }
                    return { ...p, status: 'error' as ProviderHealthStatus, detail, latencyMs: latency };
                }
            } catch (e: any) {
                const latency = Date.now() - start;
                const msg = e?.message || String(e);
                let detail = msg.substring(0, 120);
                if (msg.includes('abort') || msg.includes('timeout')) {
                    detail = 'Időkorlát (15mp) — a provider nem válaszolt';
                }
                return { ...p, status: 'error' as ProviderHealthStatus, detail, latencyMs: latency };
            }
        }));

        setProviderHealth(results);
        const now = Date.now();
        setHealthCheckedAt(now);
        persistHealth(results, now);
        setHealthChecking(false);
    };

    /**
     * Image Provider Health Check (cron-review #4) — teszteli a képgenerálási
     * provider-eket. A Pollinations image API-t a saját /api/image-gen végponton
     * keresztül teszteljük (szerveroldali proxy, nincs CORS). A Google Imagen-t
     * a geo-blokkolt Google API-n keresztül (várhatóan 404/403).
     */
    const runImageProviderHealthCheck = async () => {
        setImageHealthChecking(true);
        setImageProviderHealth(prev => prev.map(p => ({ ...p, status: 'checking' as ProviderHealthStatus, detail: '', latencyMs: undefined })));

        const pollinationsKey = getRawApiKey('pollinations');
        const googleKey = getRawApiKey('google');

        const results = await Promise.all([
            // 1. Pollinations image API — a saját /api/image-gen végponton keresztül
            (async (): Promise<ProviderHealth> => {
                const start = Date.now();
                try {
                    // model=flux: a névtelen Pollinations szinten minden modellnév
                    // (flux, turbo) a sana backendre map-el — a teszt az ingyenes
                    // alapút ellenőrzi; a 402-es sebességkorlátot (1 kép / 45 mp)
                    // a szerverproxy ki is várja és újrapróbálja (F1, 2026-11-08).
                    const url = `/api/image-gen?prompt=test&width=64&height=64&model=flux${pollinationsKey ? `&token=${encodeURIComponent(pollinationsKey)}` : ''}&XTransformPort=3001`;
                    const res = await fetch(url, { signal: AbortSignal.timeout(45000) });
                    const data = await res.json();
                    const latency = Date.now() - start;
                    if (data?.success === true && data?.dataUrl) {
                        return { id: 'pollinations-image', name: 'Pollinations Kép', status: 'ok', detail: `Képgenerálás OK (${latency}ms)`, latencyMs: latency };
                    } else {
                        let detail = data?.error || `HTTP ${res.status}`;
                        if (detail.includes('402')) detail = 'Fizetés szükséges (402) — token probléma';
                        else if (detail.includes('503') || detail.includes('530')) detail = 'Szerver túlterhelés (503)';
                        return { id: 'pollinations-image', name: 'Pollinations Kép', status: 'error', detail: detail.substring(0, 120), latencyMs: latency };
                    }
                } catch (e: any) {
                    const latency = Date.now() - start;
                    const msg = e?.message || String(e);
                    return { id: 'pollinations-image', name: 'Pollinations Kép', status: 'error', detail: msg.substring(0, 120), latencyMs: latency };
                }
            })(),
            // 2. Google Imagen — geo-blokkolt ebből a szerverből
            (async (): Promise<ProviderHealth> => {
                if (!googleKey) {
                    return { id: 'google-imagen', name: 'Google Imagen', status: 'no-key', detail: 'Nincs Google API kulcs', latencyMs: undefined };
                }
                const start = Date.now();
                try {
                    // Google Generative Language API modellek listázása (Imagen elérhetőség).
                    // 4. javítási kör: a kulcs fejlécben, nem URL query-ben.
                    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models`, {
                        headers: { 'x-goog-api-key': googleKey },
                        signal: AbortSignal.timeout(15000)
                    });
                    const latency = Date.now() - start;
                    if (res.ok) {
                        return { id: 'google-imagen', name: 'Google Imagen', status: 'ok', detail: `Google API OK (${latency}ms)`, latencyMs: latency };
                    } else {
                        let detail = '';
                        try { const d = await res.json(); detail = d?.error?.message || `HTTP ${res.status}`; } catch { detail = `HTTP ${res.status}`; }
                        if (detail.includes('location is not supported')) detail = 'Geo-blokkolt: a szerver régiója nem támogatott';
                        return { id: 'google-imagen', name: 'Google Imagen', status: 'error', detail: detail.substring(0, 120), latencyMs: latency };
                    }
                } catch (e: any) {
                    const latency = Date.now() - start;
                    return { id: 'google-imagen', name: 'Google Imagen', status: 'error', detail: (e?.message || String(e)).substring(0, 120), latencyMs: latency };
                }
            })(),
        ]);

        setImageProviderHealth(results);
        setImageHealthCheckedAt(Date.now());
        setImageHealthChecking(false);
    };

    // Auto-refresh: ha bekapcsolt, 2 percenként frissíti a text provider
    // státuszokat.
    // JAVÍTÁS (2026-11-01, Pollinations 30mp hiba): Korábban 30 másodpercenként
    // futott, és a Pollinations text ÉS image health check-eket is indította.
    // A Pollinations rate limit IP-alapú (~5 kérés/perc), és a 30mp-es ciklus
    // (2 Pollinations kérés / 30mp = 4 kérés/perc) szinte teljesen felélte a
    // rate limitet — emiatt a felhasználó szerkesztései (csomagonként 1 Pollinations
    // kérés) folyamatosan 429-et kaptak, és "várj 30 másodpercet" hibaüzenetet.
    //
    // MOST: (1) az időköz 2 percre nőtt (ritkább terhelés); (2) a képgenerálási
    // health check (ami egy TELJES képgenerálást végez 64x64-re) KIVÉVE az
    // auto-refresh-ből — csak a gombnyomásra fusson. A text health check
    // (GET /models) továbbra is fut, de ritkábban.
    useEffect(() => {
        if (!autoRefresh) return;
        const interval = setInterval(() => {
            runProviderHealthCheck();
            // JAVÍTÁS (2026-11-01): Image health check ELTÁVOLÍTVA az auto-refresh-ből.
            // Csak a gombnyomásra fusson, mert drága (teljes képgenerálás) és
            // terheli a Pollinations rate limitet.
        }, 120000); // 2 perc (korábban 30mp)
        return () => clearInterval(interval);
    }, [autoRefresh]);

    useEffect(() => {
        const unsubscribe = logger.subscribe((updatedLogs) => {
            setLogs(updatedLogs);
        });
        return unsubscribe;
    }, []);

    const filteredLogs = filter === 'all' ? logs : logs.filter(l => l.level === filter);

    const getIcon = (level: LogLevel) => {
        switch (level) {
            case 'error': return <AlertTriangle className="w-4 h-4 text-red-500" />;
            case 'warn': return <AlertTriangle className="w-4 h-4 text-yellow-500" />;
            case 'system': return <Zap className="w-4 h-4 text-indigo-400" />;
            case 'debug': return <Settings className="w-4 h-4 text-zinc-500" />;
            default: return <FileText className="w-4 h-4 text-zinc-400" />;
        }
    };

    const getColor = (level: LogLevel) => {
        switch (level) {
            case 'error': return 'text-red-400 bg-red-900/10 border-red-900/20';
            case 'warn': return 'text-yellow-400 bg-yellow-900/10 border-yellow-900/20';
            case 'system': return 'text-indigo-400 bg-indigo-900/10 border-indigo-900/20';
            case 'debug': return 'text-zinc-500 bg-zinc-900/20 border-zinc-800';
            default: return 'text-zinc-300 border-zinc-800 bg-zinc-900/40';
        }
    };

    const handleChange = (key: keyof ProviderSettings, value: any) => {
        // Téma rendszer AKTIVÁLVA — a UI témák biztonságosak, nem érintik
        // a szerkesztő tartalmát (a CSS szektorálva van).
        // A változtatások a providerSettings state-be kerülnek, onnan pedig
        // az App.tsx useEffect-je alkalmazza a dokumentum :root-ján.
        logger.debug(`Beállítás módosítás: ${key} = ${value}`, "Settings");
        setProviderSettings({ ...providerSettings, [key]: value });
    };

    const handleFactoryReset = async () => {
        if (window.confirm(translate('settings.danger.resetConfirm'))) {
            localStorage.clear();
            try {
                const localforage = (await import('localforage')).default;
                await localforage.clear();
            } catch (e) {}
            window.location.reload();
        }
    };

    // ─── HELYI MODELL (Local LLM) HANDLERS ─────────────────────────────────
    // Ezek a függvények a "Helyi modellek" szekció gombjait kezelik. Minden
    // egy hívás aszinkron, mert a helyi szervertől fetch-el kérdeznek le.

    /** Típus váltásakor automatikusan frissítjük az URL mezőt az alapértelmezett
     *  porttal (11434 / 1234 / 1235 / 4891 / egyéni) — de CSAK ha a felhasználó még
     *  nem módosította az URL-t, vagy ha a jelenlegi URL egy korábbi típushoz
     *  tartozó alapértelmezett (tehát nem egyéni). */
    const handleLocalLLMTypeChange = (type: LocalLLMType) => {
        const defaults: Record<LocalLLMType, string> = {
            ollama: 'http://localhost:11434/v1',
            lmstudio: 'http://localhost:1234/v1',
            bionic: 'http://localhost:1235/v1',
            gpt4all: 'http://localhost:4891/v1',
            // M22: LM Playground (Android) — a telefon WiFi IP-je + alap port 8080.
            // Ez csak sablon: a felhasználó a saját telefonja IP-jét írja be.
            lmplayground: 'http://192.168.1.50:8080/v1',
            // M23: PocketPal AI (Android) — LAN módban a telefon WiFi IP-je,
            // a port a PocketPal Settings-ben olvasható (gyakran 8080).
            pocketpal: 'http://192.168.1.50:8080/v1',
            custom: 'http://localhost:8080/v1'
        };
        const currentUrl = providerSettings.localLLMUrl || '';
        // Ha az URL egy korábbi alapértelmezett (bármelyik típushoz), vagy üres,
        // akkor frissítjük az új típus alapértelmezettjére.
        const isDefault = Object.values(defaults).includes(currentUrl) || currentUrl === '';
        const newUrl = isDefault ? defaults[type] : currentUrl;
        setProviderSettings({
            ...providerSettings,
            localLLMType: type,
            localLLMUrl: newUrl
        });
        // Töröljük a korábbi teszt eredményt, mert új típussal újra tesztelni kell
        setLocalLLMTestMsg(null);
    };

    /** "Kapcsolat tesztelése" gomb handler-e. Megpróbál csatlakozni a helyi
     *  szerverhez és lekérdezni a modelleket. Ha sikerül, megmutatja a count-ot
     *  és az első néhány modell nevét. */
    const handleLocalLLMTest = async () => {
        setLocalLLMTesting(true);
        setLocalLLMTestMsg(null);
        try {
            const result = await testLocalLLMConnection({
                type: providerSettings.localLLMType,
                url: providerSettings.localLLMUrl
            });
            setLocalLLMTestMsg({ ok: result.success, text: result.message });
            // Ha sikeres volt, frissítjük a status-t a settings-ben is
            if (result.success) {
                setProviderSettings({
                    ...providerSettings,
                    localLLMStatus: 'online'
                });
                // JAVÍTÁS (felhasználói kérés): sikeres teszt után AUTOMATIKUSAN
                // frissítjük a modelleket is (refreshLocalLLMModels), hogy a
                // modellek bekerüljenek a dynamicModels listába — és így a
                // Modell Menedzser "Helyi modellek" csempéje is listázza őket.
                // Korábban a felhasználónak külön a "Modellek frissítése"
                // gombra kellett kattintania, ami nem volt egyértelmű.
                try {
                    const models = await refreshLocalLLMModels({
                        type: providerSettings.localLLMType,
                        url: providerSettings.localLLMUrl
                    });
                    setLocalLLMModels(models);
                    if (models.length > 0) {
                        setProviderSettings(prev => ({
                            ...prev,
                            localLLMCachedModels: models.map(m => m.id)
                        }));
                        logger.info(`[LocalLLM] Modellek automatikusan frissítve: ${models.length} db`, 'Settings');
                    }
                } catch (refreshErr: any) {
                    logger.warn(`[LocalLLM] Automatikus modell frissítés sikertelen: ${refreshErr?.message}`, 'Settings');
                }
            } else {
                setProviderSettings({
                    ...providerSettings,
                    localLLMStatus: 'offline'
                });
            }
            logger.info(`[LocalLLM] Teszt eredmény: ${result.message}`, 'Settings');
        } catch (e: any) {
            setLocalLLMTestMsg({ ok: false, text: `Hiba: ${e?.message || String(e)}` });
            setProviderSettings({ ...providerSettings, localLLMStatus: 'offline' });
        } finally {
            setLocalLLMTesting(false);
        }
    };

    /** "Modellek frissítése" gomb handler-e. Lekérdezi a modelleket és
     *  beregisztrálja őket a globális dynamicModels listába, hogy a
     *  ModelManager / getAvailableModels / runWithFallback megtalálja őket. */
    const handleLocalLLMStart = async () => {
        const type = providerSettings.localLLMType;
        if (type !== 'lmstudio' && type !== 'ollama') {
            setLocalLLMTestMsg({ ok: false, text: 'Automatikus indítás jelenleg csak LM Studio és Ollama esetén érhető el.' });
            return;
        }
        setLocalLLMStarting(true);
        setLocalLLMTestMsg(null);
        try {
            const response = await fetch('/api/local-llm/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ type, url: providerSettings.localLLMUrl })
            });
            const result = await response.json();
            if (!response.ok || !result.success) throw new Error(result.message || 'A kiszolgáló indítása nem sikerült.');
            await new Promise(resolve => setTimeout(resolve, 1200));
            const models = await refreshLocalLLMModels({ type, url: providerSettings.localLLMUrl });
            setLocalLLMModels(models);
            setProviderSettings(prev => ({
                ...prev,
                localLLMStatus: models.length ? 'online' : 'unknown',
                localLLMCachedModels: models.length ? models.map(model => model.id) : prev.localLLMCachedModels
            }));
            setLocalLLMTestMsg({
                ok: true,
                text: models.length
                    ? `${result.message} ${models.length} modell elérhető.`
                    : `${result.message} A kiszolgáló elindult, de még nem ad vissza betöltött modellt.`
            });
        } catch (error: any) {
            setLocalLLMTestMsg({ ok: false, text: error?.message || String(error) });
        } finally {
            setLocalLLMStarting(false);
        }
    };

    const handleLocalLLMRefresh = async () => {
        setLocalLLMRefreshing(true);
        setLocalLLMTestMsg(null);
        try {
            const models = await refreshLocalLLMModels({
                type: providerSettings.localLLMType,
                url: providerSettings.localLLMUrl
            });
            setLocalLLMModels(models);
            // Cache-eljük a modell ID-kat a settings-be, hogy a UI és a
            // connection test is tudja használni őket később.
            setProviderSettings({
                ...providerSettings,
                localLLMCachedModels: models.map(m => m.id),
                localLLMStatus: models.length > 0 ? 'online' : 'offline'
            });
            // HIBA JAVÍTÁS (2026-10-03): Ha nem talál modelleket, de nem
            // dobott hibát a refreshLocalLLMModels (mert csendesen továbblépett),
            // mutassunk egy üzenetet — a felhasználó úgyis tudni akarja, miért
            // nem látja a modelleket.
            if (models.length === 0) {
                setLocalLLMTestMsg({
                    ok: false,
                    text: 'Nem találhatók modellek. Lehetséges okok: 1) A lokális LLM szerver (Ollama/LM Studio/GPT4All) nem fut. 2) Ha a preview linken vagy (HTTPS), a böngésző blokkolja a HTTP hívásokat (Mixed Content) — futtasd az appot saját gépen (npm run dev). 3) Rossz az URL vagy a port.'
                });
            } else {
                setLocalLLMTestMsg({
                    ok: true,
                    text: `${models.length} modell sikeresen betöltve.`
                });
            }
            logger.info(`[LocalLLM] ${models.length} modell frissítve.`, 'Settings');
        } catch (e: any) {
            logger.error(`[LocalLLM] Modell frissítési hiba: ${e?.message || e}`, 'Settings');
            // HIBA JAVÍTÁS (2026-10-03): A hibaüzenetet mutassuk a felhasználónak
            // is, ne csak naplózzuk.
            setLocalLLMTestMsg({
                ok: false,
                text: `Hiba: ${e?.message || String(e)}`
            });
            setProviderSettings({ ...providerSettings, localLLMStatus: 'offline' });
        } finally {
            setLocalLLMRefreshing(false);
        }
    };

    /** Helyi modell hozzáadása az éjjeli műszak fallback listájához. */
    const handleAddLocalLLMFallback = (modelId: string) => {
        const newList = registerLocalLLMAsFallback(modelId, providerSettings);
        setProviderSettings({ ...providerSettings, nightShiftFallbackModels: newList });
        logger.info(`[LocalLLM] Helyi modell hozzáadva fallback-ként: ${modelId}`, 'Settings');
    };

    /** Helyi modell eltávolítása az éjjeli műszak fallback listájából. */
    const handleRemoveLocalLLMFallback = (modelId: string) => {
        const newList = unregisterLocalLLMFromFallback(modelId, providerSettings);
        setProviderSettings({ ...providerSettings, nightShiftFallbackModels: newList });
        logger.info(`[LocalLLM] Helyi modell eltávolítva a fallback listából: ${modelId}`, 'Settings');
    };

    // ── API KULCSOK (2026-12-15) ────────────────────────────────────────
    // Korábban a Beállításokban csak státusz volt, kulcsot megadni csak a
    // modellválasztó fogaskerekénél lehetett — a tulajdonos nem találta.
    // Most itt, egy helyen: maszkolt mező, mentés a helyi kulcstárba
    // (localStorage + gitignore-olt config/ai_config.json a saját gépen).
    const API_KEY_PROVIDERS: { id: string; name: string }[] = [
        { id: 'google', name: 'Google Gemini' },
        { id: 'mistral', name: 'Mistral AI' },
        { id: 'openrouter', name: 'OpenRouter' },
        { id: 'tokenra', name: 'Tokenra (Ox Alpha)' },
        { id: 'pollinations', name: 'Pollinations (opcionális)' },
        { id: 'openai', name: 'OpenAI' },
        { id: 'deepseek', name: 'DeepSeek' },
        { id: 'huggingface', name: 'HuggingFace' },
        { id: 'grok', name: 'xAI Grok' },
        { id: 'together', name: 'Together AI' },
        { id: 'qwen', name: 'Qwen' },
        { id: 'glm', name: 'GLM' },
        { id: 'kimi', name: 'Kimi' },
        { id: 'ernie', name: 'Ernie (még nem támogatott)' },
        { id: 'puter', name: 'Puter' },
    ];
    const [apiKeyDrafts, setApiKeyDrafts] = useState<Record<string, string>>({});
    const [apiKeyMsg, setApiKeyMsg] = useState<string>('');
    const [apiKeyVersion, setApiKeyVersion] = useState(0);
    useEffect(() => {
        void refreshTokenraKeyStatus().then(() => setApiKeyVersion(v => v + 1));
    }, []);
    const maskedKeyHint = (providerId: string): string => {
        void apiKeyVersion;
        const k = getRawApiKey(providerId);
        if (!k) return 'Nincs kulcs megadva';
        if (providerId === 'tokenra' && k === 'local-proxy') return 'Mentve a helyi szerveren';
        return k.length > 4 ? `Mentve: ••••${k.slice(-4)}` : 'Mentve';
    };
    const handleSaveApiKey = async (providerId: string, name: string) => {
        const draft = (apiKeyDrafts[providerId] || '').trim();
        if (!draft) return;
        try {
            if (providerId === 'tokenra') await saveTokenraApiKey(draft);
            else saveApiKey(providerId, draft);
            setApiKeyDrafts(prev => ({ ...prev, [providerId]: '' }));
            setApiKeyVersion(v => v + 1);
            await syncConfigToBackend(providerSettings);
            setApiKeyMsg(providerId === 'tokenra'
                ? `✅ ${name} kulcs biztonságosan elmentve a helyi szerverre.`
                : `✅ ${name} kulcs mentve helyben (maszkolva látszik, GitHubra nem kerül).`);
        } catch (error: any) {
            setApiKeyMsg(`❌ ${name} kulcs mentése sikertelen: ${String(error?.message || error)}`);
        }
    };
    const handleDeleteApiKey = async (providerId: string, name: string) => {
        try {
            if (providerId === 'tokenra') await deleteTokenraApiKey();
            else deleteApiKey(providerId);
            setApiKeyDrafts(prev => ({ ...prev, [providerId]: '' }));
            setApiKeyVersion(v => v + 1);
            await syncConfigToBackend(providerSettings, providerId === 'tokenra' ? {} : { deletedApiKeys: [providerId] });
            setApiKeyMsg(`🗑 ${name} kulcs törölve.`);
        } catch (error: any) {
            setApiKeyMsg(`❌ ${name} kulcs törlése sikertelen: ${String(error?.message || error)}`);
        }
    };

    return (
        <div className="h-full bg-white dark:bg-slate-900 overflow-y-auto p-4 md:p-8 ui-density-area">
            <div className="max-w-6xl mx-auto space-y-8">

                {/* Header */}
                <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-3">
                        <Settings className="w-8 h-8 text-indigo-600 dark:text-indigo-400" />
                        <h1 className="text-3xl font-black text-slate-800 dark:text-white uppercase tracking-tighter">{translate('settings.title')}</h1>
                    </div>

                    <div className="flex bg-white dark:bg-slate-800 rounded-lg p-1 shadow-sm border border-slate-200 dark:border-slate-700">
                        <button
                            onClick={() => { logger.debug("Tab váltás: Integrációk", "Settings"); setActiveTab('integrations'); }}
                            className={`px-4 py-2 text-sm font-bold rounded-md transition-all ${activeTab === 'integrations' ? 'bg-indigo-600 text-white shadow' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'}`}
                        >
                            {translate('settings.tab.integrations')}
                        </button>
                        <button
                            onClick={() => { logger.debug("Tab váltás: Rendszernapló", "Settings"); setActiveTab('system'); }}
                            className={`px-4 py-2 text-sm font-bold rounded-md transition-all ${activeTab === 'system' ? 'bg-indigo-600 text-white shadow' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'}`}
                        >
                            {translate('settings.tab.system')}
                        </button>
                    </div>
                </div>

                {activeTab === 'integrations' && (
                    <div className="space-y-6 animate-fade-in">

                        {/* API kulcsok — megadás egy helyen (2026-12-15) */}
                        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6">
                            <h2 className="text-xl font-bold dark:text-white flex items-center gap-2">
                                🔑 API Kulcsok
                            </h2>
                            <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm max-w-2xl">
                                Itt adhatod meg a szolgáltatók kulcsait. A kulcs csak ebben a helyi böngészőprofilban
                                tárolódik, nem kerül a backend-szinkronba vagy GitHubra, és maszkolva látszik.
                                Üres mező mentése nem törli a meglévőt —
                                törléshez a Törlés gomb való.
                            </p>
                            {apiKeyMsg && (
                                <p className="mt-3 text-sm font-semibold text-emerald-600 dark:text-emerald-400">{apiKeyMsg}</p>
                            )}
                            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                                {API_KEY_PROVIDERS.map(p => (
                                    <div key={p.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50">
                                        <div className="flex items-center justify-between mb-2">
                                            <span className="text-sm font-bold text-slate-700 dark:text-slate-200">{p.name}</span>
                                            <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">{maskedKeyHint(p.id)}</span>
                                        </div>
                                        <div className="flex gap-2">
                                            <input
                                                type="password"
                                                autoComplete="off"
                                                value={apiKeyDrafts[p.id] || ''}
                                                onChange={(e) => setApiKeyDrafts(prev => ({ ...prev, [p.id]: e.target.value }))}
                                                onKeyDown={(e) => { if (e.key === 'Enter') handleSaveApiKey(p.id, p.name); }}
                                                placeholder="Másold ide a kulcsot..."
                                                className="flex-1 min-w-0 p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm text-slate-800 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500"
                                            />
                                            <button
                                                onClick={() => handleSaveApiKey(p.id, p.name)}
                                                disabled={!(apiKeyDrafts[p.id] || '').trim()}
                                                className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-bold rounded-lg"
                                            >
                                                Mentés
                                            </button>
                                            <button
                                                onClick={() => handleDeleteApiKey(p.id, p.name)}
                                                className="px-3 py-2 bg-slate-200 dark:bg-slate-700 hover:bg-red-100 dark:hover:bg-red-900/40 text-slate-600 dark:text-slate-300 text-sm font-bold rounded-lg"
                                                title={`${p.name} kulcs törlése`}
                                            >
                                                Törlés
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Auto-Fallback Control */}
                        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                <div>
                                    <h2 className="text-xl font-bold dark:text-white flex items-center gap-2">
                                        <RefreshCw className="w-5 h-5 text-emerald-500" />
                                        Automatikus Tartalékrendszer (Fallback)
                                    </h2>
                                    <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm max-w-2xl">
                                        Ha a Google API korlátja ("quota exceeded") miatt leállna a generálás, a rendszer automatikusan megpróbál másik eszközt (pl. Hugging Face vagy takarékosabb Gemini modellt) használni.
                                    </p>
                                </div>
                                <label className="flex items-center gap-3 bg-slate-100 dark:bg-slate-900 p-3 rounded-lg border dark:border-slate-700 cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors">
                                    <input
                                        type="checkbox"
                                        checked={providerSettings.enableAutoFallback ?? true}
                                        onChange={(e) => handleChange('enableAutoFallback', e.target.checked)}
                                        className="w-5 h-5 accent-emerald-500 rounded"
                                    />
                                    <span className={`text-sm font-bold uppercase ${providerSettings.enableAutoFallback !== false ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                                        {providerSettings.enableAutoFallback !== false ? 'Engedélyezve' : 'Kikapcsolva'}
                                    </span>
                                </label>
                            </div>

                            <div className="mt-6 pt-6 border-t border-slate-100 dark:border-slate-700 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                <div>
                                    <h2 className="text-xl font-bold dark:text-white flex items-center gap-2">
                                        <Zap className="w-5 h-5 text-indigo-500" />
                                        Éjjeli Műszak (Végtelen Újrapróbálás)
                                    </h2>
                                    <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm max-w-2xl">
                                        Ha bekapcsolod, a rendszer nem adja fel a hibaüzeneteknél, hanem végtelen ciklusban próbálkozik a feladat befejezésével. Ideális nagy volumenű munkákhoz, amiket éjszakára hagysz.
                                    </p>
                                </div>
                                <label className="flex items-center gap-3 bg-slate-100 dark:bg-slate-900 p-3 rounded-lg border dark:border-slate-700 cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors">
                                    <input
                                        type="checkbox"
                                        checked={providerSettings.nightShiftEnabled ?? true}
                                        onChange={(e) => handleChange('nightShiftEnabled', e.target.checked)}
                                        className="w-5 h-5 accent-indigo-500 rounded"
                                    />
                                    <span className={`text-sm font-bold uppercase ${providerSettings.nightShiftEnabled ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'}`}>
                                        {(providerSettings.nightShiftEnabled ?? true) ? 'Aktív' : 'Inaktív'}
                                    </span>
                                </label>
                            </div>
                            <div className="mt-6 pt-6 border-t border-slate-100 dark:border-slate-700 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                <div>
                                    <h2 className="text-xl font-bold dark:text-white">Javaslat-ellenőrzés</h2>
                                    <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm max-w-2xl">Automatikus: helyi modellnél engedékeny, online kiegyensúlyozott. A kézirat védelme (kép/jelölés elvesztése) mindig kemény marad; a minőségi eltérések figyelmeztetéssel kerülnek az elfogadó ablakba.</p>
                                </div>
                                <select value={providerSettings.suggestionValidationMode || 'auto'} onChange={(e) => handleChange('suggestionValidationMode', e.target.value)} className="bg-slate-100 dark:bg-slate-900 p-3 rounded-lg border dark:border-slate-700 font-bold">
                                    <option value="auto">Automatikus (ajánlott)</option>
                                    <option value="lenient">Engedékeny</option>
                                    <option value="balanced">Kiegyensúlyozott</option>
                                    <option value="strict">Szigorú</option>
                                </select>
                            </div>
                            <div className="mt-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                <p className="text-slate-500 dark:text-slate-400 text-sm max-w-2xl">A strukturált futásnapló mindig aktív (kéziratszöveg nélkül, csak hossz és hash). Utolsó összegzés: {(() => { try { return localStorage.getItem('sa_last_run_summary') || 'még nincs futás'; } catch { return 'még nincs futás'; } })()}</p>
                                <button className="bg-slate-100 dark:bg-slate-900 p-3 rounded-lg border dark:border-slate-700 font-bold" onClick={() => {
                                    let json = '[]'; try { json = JSON.stringify(JSON.parse(localStorage.getItem('sa_run_log') || '[]'), null, 2); } catch {}
                                    const blob = new Blob([json], { type: 'application/json' });
                                    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'storyalive-futasnaplo.json'; a.click(); URL.revokeObjectURL(a.href);
                                }}>Futásnapló exportálása</button>
                            </div>
                        </div>

                        {/* ════════════════════════════════════════════════════════════
                            HELYI MODELL (Local LLM — Ollama / LM Studio / GPT4All)
                           ════════════════════════════════════════════════════════════
                            Ez a szekció a helyi LLM szerverek (Ollama, LM Studio,
                            GPT4All) integrációját kezeli. A felhasználó itt:
                              - bekapcsolhatja a helyi modell támogatást
                              - kiválaszthatja a szerver típusát (Ollama / LM Studio /
                                GPT4All / Egyéni)
                              - megadhatja vagy módosíthatja a szerver URL-jét
                              - tesztelheti a kapcsolatot
                              - frissítheti a modellek listáját
                              - bekapcsolhatja az automatikus kapcsolatfelvételt
                              - beregisztrálhat modelleket a night-shift fallback listába
                        */}
                        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
                                <div>
                                    <h2 className="text-xl font-bold dark:text-white flex items-center gap-2">
                                        <Bot className="w-5 h-5 text-emerald-500" />
                                        {translate('settings.localLLM.title')}
                                    </h2>
                                    <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm max-w-2xl">
                                        {translate('settings.localLLM.desc')}
                                    </p>
                                </div>
                                <label className="flex items-center gap-3 bg-slate-100 dark:bg-slate-900 p-3 rounded-lg border dark:border-slate-700 cursor-pointer hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors">
                                    <input
                                        type="checkbox"
                                        checked={providerSettings.localLLMEnabled ?? false}
                                        onChange={(e) => setProviderSettings({ ...providerSettings, localLLMEnabled: e.target.checked, ...(e.target.checked ? {} : { localLLMStatus: 'unknown' as const }) })}
                                        className="w-5 h-5 accent-emerald-500 rounded"
                                    />
                                    <span className={`text-sm font-bold uppercase ${providerSettings.localLLMEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                                        {providerSettings.localLLMEnabled ? translate('common.enabled') : translate('common.disabled')}
                                    </span>
                                </label>
                            </div>

                            {/* Státusz indikátor */}
                            <div className="mb-4 flex items-center gap-2 text-xs">
                                <span className={`inline-block w-2.5 h-2.5 rounded-full ${
                                    providerSettings.localLLMStatus === 'online' ? 'bg-emerald-500 animate-pulse' :
                                    providerSettings.localLLMStatus === 'offline' ? 'bg-red-500' :
                                    'bg-slate-400'
                                }`}></span>
                                <span className="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    {!providerSettings.localLLMEnabled
                                        ? translate('common.disabled')
                                        : providerSettings.localLLMStatus === 'online'
                                        ? translate('settings.localLLM.status.online')
                                        : providerSettings.localLLMStatus === 'offline'
                                            ? translate('settings.localLLM.status.offline')
                                            : translate('settings.localLLM.status.unknown')}
                                </span>
                            </div>

                            {/* Konfigurációs panel — csak ha engedélyezve van */}
                            {providerSettings.localLLMEnabled && (
                                <div className="space-y-5 border-t border-slate-100 dark:border-slate-700 pt-5">
                                    {/* Típus + URL sor */}
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        <div>
                                            <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-2">
                                                {translate('settings.localLLM.type')}
                                            </label>
                                            <select
                                                value={providerSettings.localLLMType || 'ollama'}
                                                onChange={(e) => handleLocalLLMTypeChange(e.target.value as LocalLLMType)}
                                                className="w-full p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-white text-sm font-medium focus:ring-2 focus:ring-emerald-500 outline-none"
                                            >
                                                <option value="ollama">Ollama (port 11434)</option>
                                                <option value="lmstudio">LM Studio (port 1234)</option>
                                                <option value="bionic">Bionic (port 1235)</option>
                                                <option value="gpt4all">GPT4All (port 4891)</option>
                                                <option value="lmplayground">LM Playground — Android telefon (port 8080)</option>
                                                <option value="pocketpal">PocketPal AI — Android telefon (port 8080)</option>
                                                <option value="custom">{translate('settings.localLLM.type.custom')}</option>
                                            </select>
                                        </div>
                                        <div className="md:col-span-2">
                                            <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-2">
                                                {translate('settings.localLLM.url')}
                                            </label>
                                            <input
                                                type="text"
                                                value={providerSettings.localLLMUrl || ''}
                                                onChange={(e) => handleChange('localLLMUrl', e.target.value)}
                                                placeholder="http://localhost:11434/v1"
                                                className="w-full p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-white text-sm font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                                            />
                                        </div>
                                    </div>
                                    {providerSettings.localLLMType === 'bionic' && (
                                        <p className="text-xs text-amber-700 dark:text-amber-300">
                                            A Bionicot külön indítsd el, engedélyezd benne az OpenAI-kompatibilis helyi API-t, és tölts be egy modellt. A StoryAlive ellenőrzi az elérhetőséget, de nem tudja a Bionic alkalmazást telepíteni vagy elindítani.
                                        </p>
                                    )}

                                    {/* M22 (2026-11-16, LM Playground Android): API kulcs mező —
                                        az LM Playground szervere MINDEN kérésnél kötelezően
                                        elvárja a Bearer kulcsot. LM Studio-nál opcionális. */}
                                    <div>
                                        <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-2">
                                            API kulcs (Bearer) — LM Playground / PocketPal / védett LM Studio vagy Bionic
                                        </label>
                                        <input
                                            type="password"
                                            value={providerSettings.localLLMApiKey || ''}
                                            onChange={(e) => handleChange('localLLMApiKey', e.target.value)}
                                            placeholder={providerSettings.localLLMType === 'lmplayground' ? 'KÖTELEZŐ — az LM Playground által generált kulcs' : providerSettings.localLLMType === 'pocketpal' ? 'Opcionális — csak ha a PocketPal-ban is beállítottál kulcsot' : 'Opcionális (LM Studio/Bionic szerverkulcs)'}
                                            autoComplete="off"
                                            className="w-full p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-white text-sm font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                                        />
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                                            Az LM Playground-ban: Settings → Local API server → a megjelenített kulcs (kötelező). A PocketPalban, LM Studio-ban vagy Bionicban csak akkor kell, ha a szerveren is beállítottál kulcsot.
                                        </p>
                                    </div>

                                    {/* M22: LM Playground (Android) beállítási súgó — csak ennél
                                        a típusnál jelenik meg. A szerver WiFi-only + Bearer
                                        kulcsos, ezért a leggyakoribb buktatókat itt soroljuk fel. */}
                                    {providerSettings.localLLMType === 'lmplayground' && (
                                        <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl p-4 text-xs leading-relaxed text-amber-900 dark:text-amber-200 space-y-2">
                                            <p className="font-black uppercase tracking-wider">📱 LM Playground (Android) beállítása — lépésről lépésre</p>
                                            <ol className="list-decimal list-inside space-y-1.5">
                                                <li><b>Telefonon:</b> LM Playground → tölts be egy modellt a chat-ben (a szerver csak a betöltött modellt kínálja).</li>
                                                <li><b>Telefonon:</b> Settings → Local API server → kapcsoló BE, és <b> másold ki a megjelenített URL-t és API kulcsot</b>.</li>
                                                <li><b>Itt:</b> az URL mezőbe a telefonod WiFi-címe kerül (pl. <code className="font-mono">http://192.168.1.50:8080/v1</code>), az API kulcs mezőbe a másolt kulcs.</li>
                                                <li><b>Fontos:</b> a telefon és a számítógép <b>ugyanazon a hálózaton</b> legyen — a szerver CSAK WiFi-n érhető el (mobilnet-adat, VPN alatt nem!). Legjobb megoldás: <b>telefonos hotspot</b> — a gép csatlakozik a telefon által osztott WiFi-re, és a telefon IP-je helyett a <b>hotspot átjárócíme</b> megy az URL-be (Androidon tipikusan <code className="font-mono">http://192.168.43.1:8080/v1</code> vagy <code className="font-mono">http://192.168.x.1:8080/v1</code>).</li>
                                                <li><b>Fontos:</b> a Chrome „Közvetlen mód” kapcsolóját LM Playground-nál hagyd KI — a szerver nem támogat CORS-t, csak a proxyn keresztüli hívás működik.</li>
                                                <li>Az appnak a telefonod hálózatáról kell elérnie a szervert: <b>saját gépen futtatott app</b> vagy a gépedre irányított tunnel használata szükséges (a távoli preview szerver nem éri el a telefonod).</li>
                                            </ol>
                                            <p className="text-amber-700 dark:text-amber-300">Az LM Playground kéréseit egyenként szolgálja ki (egyszálas) — az app ezért automatikusan 1 szálat használ ennél a típusnál.</p>
                                        </div>
                                    )}

                                    {/* M23 (PocketPal AI Android) beállítási súgó — csak ennél
                                        a típusnál jelenik meg. Különbségek az LM Playground-hoz
                                        képest: opcionális kulcs, LAN kapcsoló kell, Plus-gate. */}
                                    {providerSettings.localLLMType === 'pocketpal' && (
                                        <div className="bg-sky-50 dark:bg-sky-900/20 border border-sky-200 dark:border-sky-800 rounded-xl p-4 text-xs leading-relaxed text-sky-900 dark:text-sky-200 space-y-2">
                                            <p className="font-black uppercase tracking-wider">📱 PocketPal AI (Android) beállítása — lépésről lépésre</p>
                                            <ol className="list-decimal list-inside space-y-1.5">
                                                <li><b>Telefonon:</b> PocketPal → Models fül → tölts be (load) egy modellt — a szerver csak a betöltött modellt kínálja.</li>
                                                <li><b>Telefonon:</b> Settings → Local API server → kapcsoló BE, és a <b>LAN opciót is kapcsold BE</b> (alapból csak loopback — LAN nélkül kívülről nem érhető el a telefon!).</li>
                                                <li><b>Telefonon:</b> olvasd le a megjelenített <b>portot</b> (gyakran 8080) — ha beállítottál API kulcsot, azt is másold ki.</li>
                                                <li><b>Itt:</b> az URL mezőbe a telefonod IP-címe + port kerül. Ha a gép a <b>telefonos hotspotra</b> csatlakozik, a telefon címe a hotspot átjárója (Androidon tipikusan <code className="font-mono">http://192.168.43.1:8080/v1</code> vagy <code className="font-mono">http://192.168.x.1:8080/v1</code>); közös otthoni WiFi-n a telefon saját IP-jét keresd (Beállítások → WiFi → hálózat adatai). A kulcs mező csak akkor kell, ha a PocketPal-ban is beállítottál kulcsot.</li>
                                                <li><b>Fontos:</b> a telefon és a számítógép <b>ugyanazon a hálózaton</b> legyen (közös WiFi vagy telefonos hotspot); a „Közvetlen mód” kapcsolót hagyd KI (a szerver nem támogat CORS-t, csak a proxyn átmenő hívás működik).</li>
                                                <li><b>Plus:</b> a Play Store-ból telepített PocketPal-ban a Local API server <b>Plus-előfizetéshez</b> kötött — a GitHub Release APK-ban vagy forrásból építve ingyenes (v1.23.0+).</li>
                                            </ol>
                                            <p className="text-sky-700 dark:text-sky-300">A PocketPal egyszerre max. 2 kérést szolgál ki — az app automatikusan 1 szálat használ ennél a típusnál. Kérés-méretkorlát: 1 MiB.</p>
                                        </div>
                                    )}

                                    {/* Gombsor: Kapcsolat tesztelése + Modellek frissítése + Teszt generálás */}
                                    <div className="flex flex-wrap gap-3">
                                        <button
                                            onClick={handleLocalLLMTest}
                                            disabled={localLLMTesting}
                                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 disabled:cursor-not-allowed text-white font-bold rounded-xl shadow-lg shadow-emerald-600/20 transition-all uppercase tracking-wider text-xs flex items-center gap-2"
                                        >
                                            <Link className="w-4 h-4" />
                                            {localLLMTesting ? translate('settings.localLLM.testing') : translate('settings.localLLM.test')}
                                        </button>
                                        <button
                                            onClick={handleLocalLLMRefresh}
                                            disabled={localLLMRefreshing}
                                            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-400 disabled:cursor-not-allowed text-white font-bold rounded-xl shadow-lg shadow-indigo-600/20 transition-all uppercase tracking-wider text-xs flex items-center gap-2"
                                        >
                                            <RefreshCw className={`w-4 h-4 ${localLLMRefreshing ? 'animate-spin' : ''}`} />
                                            {localLLMRefreshing ? translate('settings.localLLM.refreshing') : translate('settings.localLLM.refresh')}
                                        </button>
                                        {/* M20-6 (2026-11-14): TESZT GENERÁLÁS — a „Kapcsolat
                                            tesztelése" csak a modelllistát pingeli; a felhasználó
                                            „a helyi modellek továbbra se dolgoznak" panaszához az
                                            kellett, hogy a VALÓDI generálási útvonalat is lehessen
                                            próbálni (első modell, rövid prompt), és az esetleges
                                            hibából érthető magyar diagnózis készüljön (l.
                                            testProviderConnection local-ág, M20-4b). */}
                                        <button
                                            onClick={async () => {
                                                setLocalLLMTesting(true);
                                                setLocalLLMTestMsg(null);
                                                try {
                                                    const { testConnection } = await import('../services/ai/aiBase');
                                                    const result = await testConnection('local');
                                                    setLocalLLMTestMsg({ ok: result.success, text: result.message });
                                                    logger.info(`[LocalLLM] Teszt generálás eredménye: ${result.message}`, 'Settings');
                                                } catch (e: any) {
                                                    setLocalLLMTestMsg({ ok: false, text: `Hiba: ${e?.message || String(e)}` });
                                                } finally {
                                                    setLocalLLMTesting(false);
                                                }
                                            }}
                                            disabled={localLLMTesting}
                                            title="Valódi generálási próba: rövid prompt küldése a(z) első/kiválasztott helyi modellnek — a teljes útvonalat teszteli (proxy, stream, modell)"
                                            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:bg-slate-400 disabled:cursor-not-allowed text-white font-bold rounded-xl shadow-lg shadow-purple-600/20 transition-all uppercase tracking-wider text-xs flex items-center gap-2"
                                        >
                                            🧪 Teszt generálás
                                        </button>
                                    </div>

                                    {/* Teszt eredmény megjelenítése — M20-6: a diagnosztikai
                                        szövegek hosszúak; görgethető, fehér szóközzel törő doboz. */}
                                    {localLLMTestMsg && (
                                        <div className={`p-3 rounded-xl border text-xs font-medium max-h-56 overflow-y-auto custom-scrollbar whitespace-pre-wrap break-words ${
                                            localLLMTestMsg.ok
                                                ? 'bg-emerald-50 dark:bg-emerald-900/10 border-emerald-200 dark:border-emerald-900/30 text-emerald-700 dark:text-emerald-400'
                                                : 'bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-900/30 text-red-700 dark:text-red-400'
                                        }`}>
                                            {localLLMTestMsg.text}
                                        </div>
                                    )}

                                    {/* Modellek listája */}
                                    {(localLLMModels.length > 0 || (providerSettings.localLLMCachedModels?.length ?? 0) > 0) && (
                                        <div className="border-t border-slate-100 dark:border-slate-700 pt-4">
                                            <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest mb-3">
                                                {translate('settings.localLLM.models')} ({localLLMModels.length || providerSettings.localLLMCachedModels?.length || 0})
                                            </h3>
                                            <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar">
                                                {(localLLMModels.length > 0 ? localLLMModels : (providerSettings.localLLMCachedModels || []).map(id => ({ id, name: id.replace(/^local:/, ''), providerId: 'local' as const }))).map(m => {
                                                    const isFallback = getLocalLLMFallbackModels(providerSettings).includes(m.id);
                                                    return (
                                                        <div key={m.id} className="flex items-center justify-between gap-3 p-2 bg-slate-50 dark:bg-slate-900/50 rounded-lg border dark:border-slate-700">
                                                            <div className="flex-1 min-w-0">
                                                                <div className="text-sm font-bold text-slate-800 dark:text-slate-200 truncate">
                                                                    💻 {m.name || m.id.replace(/^local:/, '')}
                                                                </div>
                                                                <div className="text-[10px] text-slate-500 font-mono truncate">{m.id}</div>
                                                            </div>
                                                            {isFallback ? (
                                                                <button
                                                                    onClick={() => handleRemoveLocalLLMFallback(m.id)}
                                                                    className="px-2.5 py-1 bg-red-100 dark:bg-red-900/30 hover:bg-red-200 dark:hover:bg-red-900/50 text-red-700 dark:text-red-400 text-[10px] font-black uppercase rounded transition-colors"
                                                                    title={translate('settings.localLLM.fallback.remove')}
                                                                >
                                                                    ✓ Fallback
                                                                </button>
                                                            ) : (
                                                                <button
                                                                    onClick={() => handleAddLocalLLMFallback(m.id)}
                                                                    className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-emerald-100 dark:hover:bg-emerald-900/30 text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 text-[10px] font-black uppercase rounded transition-colors"
                                                                    title={translate('settings.localLLM.fallback.add')}
                                                                >
                                                                    + Fallback
                                                                </button>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    <div className="border-t border-slate-100 dark:border-slate-700 pt-5 space-y-4">
                                        <div className="flex flex-wrap items-center justify-between gap-3">
                                            <div>
                                                <h3 className="text-sm font-bold dark:text-slate-200">Helyi kiszolgáló indítása</h3>
                                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md">
                                                    Csak a gépen futó StoryAlive tudja elindítani. LM Studio és Ollama támogatott; a Bionicot és más szolgáltatást a saját alkalmazásából kell indítani. Betöltött modell nélkül egyik sem generál.
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={handleLocalLLMStart}
                                                disabled={localLLMStarting || (providerSettings.localLLMType !== 'lmstudio' && providerSettings.localLLMType !== 'ollama')}
                                                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 disabled:bg-slate-400 disabled:cursor-not-allowed text-white font-bold rounded-xl transition-all text-xs"
                                            >
                                                {localLLMStarting ? 'Indítás…' : 'Kiszolgáló indítása'}
                                            </button>
                                        </div>
                                        <label className="flex items-start gap-3 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={providerSettings.localLLMAutoStart ?? false}
                                                disabled={providerSettings.localLLMType !== 'lmstudio' && providerSettings.localLLMType !== 'ollama'}
                                                onChange={(e) => handleChange('localLLMAutoStart', e.target.checked)}
                                                className="w-5 h-5 mt-0.5 accent-violet-500 rounded"
                                            />
                                            <span className="text-xs text-slate-600 dark:text-slate-300">
                                                Indítsa el automatikusan a kiválasztott, támogatott helyi kiszolgálót az app indulásakor. A Bionicot kézzel kell elindítani.
                                            </span>
                                        </label>
                                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                                            LM Studio és Ollama indítása hiba esetén, illetve bekapcsolva appindításkor is megpróbálható. A Bionicot a saját alkalmazásából kell elindítani; egyik indítási mód sem tölt le vagy tölt be modellt.
                                        </p>
                                    </div>

                                    {/* Automatikus kapcsolat kapcsoló */}
                                    <div className="border-t border-slate-100 dark:border-slate-700 pt-5 flex items-center justify-between">
                                        <div>
                                            <h3 className="text-sm font-bold dark:text-slate-200">
                                                {translate('settings.localLLM.autoConnect')}
                                            </h3>
                                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md">
                                                {translate('settings.localLLM.autoConnect.desc')}
                                            </p>
                                        </div>
                                        <label className="flex items-center gap-3 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={providerSettings.localLLMAutoConnect ?? false}
                                                onChange={(e) => handleChange('localLLMAutoConnect', e.target.checked)}
                                                className="w-5 h-5 accent-emerald-500 rounded"
                                            />
                                            <span className={`text-sm font-bold uppercase ${providerSettings.localLLMAutoConnect ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                                                {providerSettings.localLLMAutoConnect ? translate('common.enabled') : translate('common.disabled')}
                                            </span>
                                        </label>
                                    </div>

                                    {/* ═══ Task L1 (2026-11-06): VÁRAKOZÁS + AZONNALI FOLYTATÁS ═══
                                        Helyi modelleknél a válaszvárakozás akár 1 ÓRÁIG állítható (lassú
                                        gépen a nagy modell is legyen képes válaszolni), és a "Sikeres válasz
                                        után azonnali folytatás" kapcsolóval a sikeres válasz után a rendszer
                                        NEM várja le a beállított szünetet — azonnal küldi a következő feladatot. */}
                                    <div className="border-t border-slate-100 dark:border-slate-700 pt-5 space-y-4">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                                            <div>
                                                <label className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-2">
                                                    Válaszvárakozás (mp — max 1 óra)
                                                </label>
                                                <input
                                                    type="number"
                                                    min={30}
                                                    max={3600}
                                                    step={30}
                                                    value={providerSettings.localLLMResponseTimeout ?? 300}
                                                    onChange={(e) => {
                                                        const v = parseInt(e.target.value, 10);
                                                        if (!isNaN(v)) handleChange('localLLMResponseTimeout', Math.min(3600, Math.max(30, v)));
                                                    }}
                                                    className="w-full p-2.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-white text-sm font-mono focus:ring-2 focus:ring-emerald-500 outline-none"
                                                />
                                                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1.5">
                                                    Meddig várjon a rendszer a helyi modell válaszára, mielőtt hibát dobna. Lassú gépen akár 3600 mp (1 óra) is lehet.
                                                </p>
                                            </div>
                                            <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-900/50 p-3 rounded-xl border dark:border-slate-700">
                                                <div>
                                                    <h3 className="text-sm font-bold dark:text-slate-200">
                                                        Sikeres válasz után azonnali folytatás
                                                    </h3>
                                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md">
                                                        Sikeres válasz esetén NEM várja le a beállított szünetet (a modell „Szünet" beállítását), hanem a válasz feldolgozása után AZONNAL küldi a következő feladatot. Sikertelen válasz után továbbra is vár.
                                                    </p>
                                                </div>
                                                <label className="flex items-center gap-3 cursor-pointer flex-shrink-0 ml-3">
                                                    <input
                                                        type="checkbox"
                                                        checked={providerSettings.localLLMFastForward ?? false}
                                                        onChange={(e) => handleChange('localLLMFastForward', e.target.checked)}
                                                        className="w-5 h-5 accent-emerald-500 rounded"
                                                    />
                                                    <span className={`text-sm font-bold uppercase ${(providerSettings.localLLMFastForward ?? false) ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                                                        {(providerSettings.localLLMFastForward ?? false) ? 'Be' : 'Ki'}
                                                    </span>
                                                </label>
                                            </div>
                                        </div>
                                    </div>

                                    {/* KÖZVETLEN MÓD kapcsoló (fejlesztés): ha be van
                                        kapcsolva, a böngésző KÖZVETLENÜL hívja a helyi
                                        LLM szervert (proxy megkerülése). Ehhez a Chrome-ban
                                        az "Insecure content" -et engedélyezni kell a Preview
                                        link domain-hez. Lásd a worklog dokumentációt. */}
                                    <div className="flex items-start justify-between gap-4 p-4 bg-amber-50 dark:bg-amber-900/10 rounded-xl border border-amber-200 dark:border-amber-700/30">
                                        <div className="flex-1">
                                            <h3 className="text-sm font-bold text-amber-700 dark:text-amber-400 flex items-center gap-2">
                                                <AlertCircle className="w-4 h-4" />
                                                Közvetlen mód (kísérleti)
                                            </h3>
                                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md">
                                                Ha bekapcsolod, a böngésző közvetlenül hívja a helyi modell szervert (a szerveroldali proxy megkerülésével). Ehhez a Chrome böngészőben engedélyezni kell az "Insecure content" -et a Preview link domain-hez (Site Settings → Insecure content → Allow). Részletes útmutató a worklog-ban.
                                            </p>
                                        </div>
                                        <label className="flex items-center gap-3 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={providerSettings.localLLMDirectMode ?? false}
                                                onChange={(e) => handleChange('localLLMDirectMode', e.target.checked)}
                                                className="w-5 h-5 accent-amber-500 rounded"
                                            />
                                            <span className={`text-sm font-bold uppercase ${providerSettings.localLLMDirectMode ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'}`}>
                                                {providerSettings.localLLMDirectMode ? translate('common.enabled') : translate('common.disabled')}
                                            </span>
                                        </label>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Editor Surface Color */}
                        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6">
                            <div className="flex flex-col gap-4">
                                <div>
                                    <h2 className="text-xl font-bold dark:text-white flex items-center gap-2">
                                        🎨 {translate('settings.section.paper')}
                                    </h2>
                                    <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm max-w-2xl">
                                        Állítsd be a szerkesztő papír/lap színét. Alapértelmezés: Világos módban fehér, sötét módban szürke.
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-3">
                                    <button
                                        onClick={() => handleChange('editorPaperColor', undefined)}
                                        className={`px-4 py-2 rounded-lg font-bold border-2 transition-all ${!providerSettings.editorPaperColor ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-white' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600'}`}
                                    >
                                        {translate('settings.paper.default')}
                                    </button>
                                    <button
                                        onClick={() => handleChange('editorPaperColor', '#ffffff')}
                                        className={`px-4 py-2 rounded-lg font-bold border-2 transition-all ${providerSettings.editorPaperColor === '#ffffff' ? 'border-indigo-600 ring-2 ring-indigo-300' : 'border-slate-300 dark:border-slate-600'}`}
                                        style={{ backgroundColor: '#ffffff', color: '#000' }}
                                    >
                                        {translate('settings.paper.white')}
                                    </button>
                                    <button
                                        onClick={() => handleChange('editorPaperColor', '#fffef0')}
                                        className={`px-4 py-2 rounded-lg font-bold border-2 transition-all ${providerSettings.editorPaperColor === '#fffef0' ? 'border-indigo-600 ring-2 ring-indigo-300' : 'border-slate-300 dark:border-slate-600'}`}
                                        style={{ backgroundColor: '#fffef0', color: '#000' }}
                                    >
                                        {translate('settings.paper.cream')}
                                    </button>
                                    <button
                                        onClick={() => handleChange('editorPaperColor', '#4a4a4a')}
                                        className={`px-4 py-2 rounded-lg font-bold border-2 transition-all ${providerSettings.editorPaperColor === '#4a4a4a' ? 'border-indigo-600 ring-2 ring-indigo-300' : 'border-slate-300 dark:border-slate-600'}`}
                                        style={{ backgroundColor: '#4a4a4a', color: '#fff' }}
                                    >
                                        Szürke
                                    </button>
                                    <button
                                        onClick={() => handleChange('editorPaperColor', '#2d2d2d')}
                                        className={`px-4 py-2 rounded-lg font-bold border-2 transition-all ${providerSettings.editorPaperColor === '#2d2d2d' ? 'border-indigo-600 ring-2 ring-indigo-300' : 'border-slate-300 dark:border-slate-600'}`}
                                        style={{ backgroundColor: '#2d2d2d', color: '#fff' }}
                                    >
                                        {translate('settings.paper.darkGray')}
                                    </button>
                                    <div className="flex items-center gap-2 ml-2">
                                        <label className="text-sm font-bold text-slate-600 dark:text-slate-400">Egyéni:</label>
                                        <input
                                            type="color"
                                            value={providerSettings.editorPaperColor || '#ffffff'}
                                            onChange={(e) => handleChange('editorPaperColor', e.target.value)}
                                            className="w-10 h-10 rounded-lg border-2 border-slate-300 dark:border-slate-600 cursor-pointer"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                        {/* Chunk Size Control */}
                        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6">
                            <div className="flex flex-col gap-4">
                                <div>
                                    <h2 className="text-xl font-bold dark:text-white flex items-center gap-2">
                                        <Zap className="w-5 h-5 text-orange-500" />
                                        AI Teljesítmény & Tartalom
                                    </h2>
                                </div>

                                {/* 18+ Content Toggle */}
                                <div className="flex items-center justify-between bg-red-50 dark:bg-red-900/10 p-4 rounded-xl border border-red-200 dark:border-red-900/30">
                                    <div className="flex items-start gap-3">
                                        <div className="p-2 bg-red-100 dark:bg-red-900/50 rounded-lg text-red-600 dark:text-red-400 mt-1">
                                            <AlertTriangle className="w-5 h-5" />
                                        </div>
                                        <div>
                                            <h3 className="font-bold text-red-800 dark:text-red-400">18+ Felnőtt Tartalom / Szűrőmentes Mód</h3>
                                            <p className="text-xs text-red-700/70 dark:text-red-300/70 mt-1 max-w-lg">
                                                A funkció bekapcsolásával kikapcsolod a Google biztonsági szűrőit (BLOCK_NONE). Erotikus, horror vagy egyéb felnőtt témájú történetek és képek generálása válik lehetővé.
                                                <br /><strong>A felelősség a tiéd!</strong>
                                            </p>
                                        </div>
                                    </div>
                                    <label className="flex items-center gap-3 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={providerSettings.allowMatureContent || false}
                                            onChange={(e) => handleChange('allowMatureContent', e.target.checked)}
                                            className="w-6 h-6 accent-red-600 rounded"
                                        />
                                        <span className={`text-sm font-bold uppercase ${providerSettings.allowMatureContent ? 'text-red-600' : 'text-slate-400'}`}>
                                            {providerSettings.allowMatureContent ? 'ENGEDÉLYEZVE' : 'TILTVA'}
                                        </span>
                                    </label>
                                </div>
                            </div>
                        </div>

                        {/* UI Theme Selector */}
                        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6">
                            <h2 className="text-xl font-bold dark:text-white mb-6 flex items-center gap-2">
                                {translate('settings.section.theme')}
                            </h2>
                            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
                                {[
                                    { id: 'solid', name: translate('theme.solid'), color: 'bg-indigo-600', desc: translate('theme.solid.desc') },
                                    { id: 'sci-fi', name: translate('theme.scifi'), color: 'bg-cyan-500', desc: translate('theme.scifi.desc') },
                                    { id: 'romantic', name: translate('theme.romantic'), color: 'bg-pink-400', desc: translate('theme.romantic.desc') },
                                    { id: 'action', name: translate('theme.action'), color: 'bg-red-600', desc: translate('theme.action.desc') },
                                    { id: 'gamer', name: translate('theme.gamer'), color: 'bg-purple-600', desc: translate('theme.gamer.desc') },
                                    { id: '8bit', name: translate('theme.8bit'), color: 'bg-[#7869c4]', desc: translate('theme.8bit.desc') }
                                ].map(t => (
                                    <button
                                        key={t.id}
                                        onClick={() => handleChange('uiTheme', t.id)}
                                        className={`group relative flex flex-col p-3 rounded-xl border-2 transition-all ${providerSettings.uiTheme === t.id ? 'border-indigo-500 ring-2 ring-indigo-500/20 bg-indigo-50 dark:bg-indigo-900/10' : 'border-slate-100 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-900'}`}
                                    >
                                        <div className={`w-full h-12 rounded-lg mb-2 ${t.color} flex items-center justify-center text-white font-black text-xs uppercase shadow-inner ${t.id === '8bit' ? 'font-mono' : ''}`}>
                                            {t.id === 'gamer' ? <span className="animate-pulse">RGB</span> : t.id === '8bit' ? <span style={{fontFamily: 'Press Start 2P, monospace', fontSize: '8px'}}>8-BIT</span> : t.id.substring(0, 3)}
                                        </div>
                                        <div className="text-sm font-bold dark:text-white">{t.name}</div>
                                        <div className="text-[10px] text-slate-500 leading-tight mt-1">{t.desc}</div>
                                        {providerSettings.uiTheme === t.id && (
                                            <div className="absolute top-2 right-2 w-4 h-4 bg-indigo-500 rounded-full flex items-center justify-center">
                                                <Zap className="w-2 h-2 text-white" />
                                            </div>
                                        )}
                                    </button>
                                ))}
                            </div>

                            {/* 4. kör (5. rész): Megjelenés — világos/sötét, betűméret, sűrűség.
                                A választások a providerSettings-be (localStorage) mentődnek, a
                                betűméret/sűrűség pedig a <html> data-* attribútumain át érvényesül. */}
                            <div className="border-t border-slate-100 dark:border-slate-700 pt-6 mb-6">
                                <h3 className="text-sm font-black text-slate-400 uppercase tracking-widest mb-4">Megjelenés és elrendezés</h3>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    {/* Világos / sötét */}
                                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl border dark:border-slate-700">
                                        <label className="text-xs font-bold dark:text-slate-300 block mb-2">Színmód</label>
                                        <div className="flex gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setDarkMode ? setDarkMode(false) : undefined}
                                                disabled={!setDarkMode}
                                                className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-bold border transition-all ${darkMode === false ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'} disabled:opacity-50`}
                                            >
                                                ☀️ Világos
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setDarkMode ? setDarkMode(true) : undefined}
                                                disabled={!setDarkMode}
                                                className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-bold border transition-all ${darkMode === true ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'} disabled:opacity-50`}
                                            >
                                                🌙 Sötét
                                            </button>
                                        </div>
                                    </div>
                                    {/* Betűméret */}
                                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl border dark:border-slate-700">
                                        <label className="text-xs font-bold dark:text-slate-300 block mb-2">UI betűméret</label>
                                        <div className="flex gap-2">
                                            {([
                                                { id: 'small', label: 'Kicsi' },
                                                { id: 'normal', label: 'Normál' },
                                                { id: 'large', label: 'Nagy' }
                                            ] as const).map(opt => (
                                                <button
                                                    key={opt.id}
                                                    type="button"
                                                    onClick={() => handleChange('uiFontSize', opt.id)}
                                                    className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-bold border transition-all ${(providerSettings.uiFontSize || 'normal') === opt.id ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'}`}
                                                >
                                                    {opt.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    {/* Sűrűség */}
                                    <div className="p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl border dark:border-slate-700">
                                        <label className="text-xs font-bold dark:text-slate-300 block mb-2">Elrendezés sűrűsége</label>
                                        <div className="flex gap-2">
                                            {([
                                                { id: 'comfortable', label: 'Levegős' },
                                                { id: 'compact', label: 'Tömör' }
                                            ] as const).map(opt => (
                                                <button
                                                    key={opt.id}
                                                    type="button"
                                                    onClick={() => handleChange('uiDensity', opt.id)}
                                                    className={`flex-1 px-2 py-1.5 rounded-lg text-xs font-bold border transition-all ${(providerSettings.uiDensity || 'comfortable') === opt.id ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'}`}
                                                >
                                                    {opt.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Egyéni Szín Finomhangoló */}
                            <div className="border-t border-slate-100 dark:border-slate-700 pt-6">
                                <h3 className="text-sm font-black text-slate-400 uppercase tracking-widest mb-4">{translate('settings.section.colors')}</h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                    {[
                                        { key: 'customAccentColor', label: translate('settings.color.accent'), icon: <Zap className="w-4 h-4" /> },
                                        { key: 'customUiBg', label: translate('settings.color.uiBg'), icon: <ImagePlus className="w-4 h-4" /> },
                                        { key: 'customUiText', label: translate('settings.color.uiText'), icon: <FileText className="w-4 h-4" /> },
                                        { key: 'customUiBorder', label: translate('settings.color.uiBorder'), icon: <RefreshCw className="w-4 h-4" /> },
                                        { key: 'customWorkspaceBg', label: translate('settings.color.workspaceBg'), icon: <Gamepad2 className="w-4 h-4" /> },
                                    ].map(item => (
                                        <div key={item.key} className="flex flex-col gap-2 p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl border dark:border-slate-700">
                                            <div className="flex items-center justify-between">
                                                <label className="text-xs font-bold dark:text-slate-300 flex items-center gap-2">
                                                    {item.icon} {item.label}
                                                </label>
                                                {providerSettings[item.key as keyof ProviderSettings] && (
                                                    <button 
                                                        onClick={() => handleChange(item.key as keyof ProviderSettings, undefined)}
                                                        className="text-[10px] font-black text-red-500 hover:text-red-600 uppercase"
                                                    >
                                                        Reset
                                                    </button>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="color"
                                                    value={String(providerSettings[item.key as keyof ProviderSettings] ?? '#4f46e5')}
                                                    onChange={(e) => handleChange(item.key as keyof ProviderSettings, e.target.value)}
                                                    className="w-full h-8 rounded cursor-pointer border-none bg-transparent"
                                                />
                                                <input 
                                                    type="text"
                                                    value={String(providerSettings[item.key as keyof ProviderSettings] ?? '')}
                                                    onChange={(e) => handleChange(item.key as keyof ProviderSettings, e.target.value)}
                                                    placeholder="Auto"
                                                    className="w-20 p-1 text-[10px] bg-white dark:bg-slate-800 border dark:border-slate-700 rounded text-center font-mono"
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Szerkesztő Papír és Betű Szín */}
                            <div className="border-t border-slate-100 dark:border-slate-700 mt-6 pt-6">
                                <h3 className="text-sm font-black text-slate-400 uppercase tracking-widest mb-4">Szerkesztő Felület Színei</h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {[
                                        { key: 'editorPaperColor', label: translate('settings.color.paperBg'), icon: <BookOpen className="w-4 h-4" /> },
                                        { key: 'editorFontColor', label: translate('settings.color.fontColor'), icon: <Type className="w-4 h-4" /> },
                                    ].map(item => (
                                        <div key={item.key} className="flex flex-col gap-2 p-3 bg-slate-50 dark:bg-slate-900/50 rounded-xl border dark:border-slate-700">
                                            <div className="flex items-center justify-between">
                                                <label className="text-xs font-bold dark:text-slate-300 flex items-center gap-2">
                                                    {item.icon} {item.label}
                                                </label>
                                                {providerSettings[item.key as keyof ProviderSettings] && (
                                                    <button 
                                                        onClick={() => handleChange(item.key as keyof ProviderSettings, undefined)}
                                                        className="text-[10px] font-black text-red-500 hover:text-red-600 uppercase"
                                                    >
                                                        Reset
                                                    </button>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="color"
                                                    value={String(providerSettings[item.key as keyof ProviderSettings] ?? (item.key === 'editorFontColor' ? '#000000' : '#ffffff'))}
                                                    onChange={(e) => handleChange(item.key as keyof ProviderSettings, e.target.value)}
                                                    className="w-full h-8 rounded cursor-pointer border-none bg-transparent"
                                                />
                                                <input 
                                                    type="text"
                                                    value={String(providerSettings[item.key as keyof ProviderSettings] ?? '')}
                                                    onChange={(e) => handleChange(item.key as keyof ProviderSettings, e.target.value)}
                                                    placeholder={translate('settings.paper.default')}
                                                    className="w-20 p-1 text-[10px] bg-white dark:bg-slate-800 border dark:border-slate-700 rounded text-center font-mono"
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Language & Locale */}
                        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6">
                            <h2 className="text-xl font-bold dark:text-white mb-6 flex items-center gap-2">
                                <Bot className="w-6 h-6 text-indigo-500" />
                                Alapértelmezett AI Modellek (Globális)
                            </h2>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                <div className="space-y-2">
                                    <label className="block text-xs font-black text-slate-500 uppercase tracking-widest">Szövegírás / Szerkesztés</label>
                                    <ModelManager
                                        selectedModelId={providerSettings.textModel || 'gemini-3.8-flash'}
                                        onSelect={(m) => handleChange('textModel', m.id)}
                                        providerSettings={providerSettings}
                                        setProviderSettings={setProviderSettings}
                                        // HIBA JAVÍTÁS (2026-10-03): Explicit taskType —
                                        // enélkül az "Add" gomb a modell testTask-ja alapján
                                        // döntötte el, melyik mezőt frissítse, ami miatt a
                                        // képgenerálásra választott modell a szövegírásba
                                        // került (ha a modell text típusú volt). Mostantól
                                        // a taskType='text' azt jelzi: CSAK a textModel mezőt
                                        // frissítse, függetlenül a modell saját típusától.
                                        taskType="text"
                                    />
                                    <p className="text-[10px] text-slate-400">Az író és a szöveges javító eszközök alapértelmezett modellje.</p>
                                </div>
                                <div className="space-y-2">
                                    <label className="block text-xs font-black text-slate-500 uppercase tracking-widest">Képgenerálás</label>
                                    <ModelManager
                                        selectedModelId={providerSettings.imageModel || 'imagen-3.0-generate-002'}
                                        onSelect={(m) => handleChange('imageModel', m.id)}
                                        providerSettings={providerSettings}
                                        setProviderSettings={setProviderSettings}
                                        taskType="image"
                                    />
                                    <p className="text-[10px] text-slate-400">Illusztrációk és borítóképek generálásához.</p>
                                </div>
                                <div className="space-y-2">
                                    <label className="block text-xs font-black text-slate-500 uppercase tracking-widest">Hangszintézis (TTS)</label>
                                    <ModelManager
                                        selectedModelId={providerSettings.audioModel || 'tts-1'}
                                        onSelect={(m) => handleChange('audioModel', m.id)}
                                        providerSettings={providerSettings}
                                        setProviderSettings={setProviderSettings}
                                        taskType="audio"
                                    />
                                    <p className="text-[10px] text-slate-400">Hangoskönyv és karakterhangok modellje.</p>
                                </div>
                                <div className="space-y-2">
                                    <label className="block text-xs font-black text-slate-500 uppercase tracking-widest">Videó Generálás</label>
                                    <ModelManager
                                        selectedModelId={providerSettings.videoModel || 'veo-3.1-fast-generate-preview'}
                                        onSelect={(m) => handleChange('videoModel', m.id)}
                                        providerSettings={providerSettings}
                                        setProviderSettings={setProviderSettings}
                                        taskType="video"
                                    />
                                    <p className="text-[10px] text-slate-400">Előzetesek és rövid klipek generálásához.</p>
                                </div>
                                <div className="space-y-2">
                                    <label className="block text-xs font-black text-slate-500 uppercase tracking-widest">Kódolás (Játékgenerátor)</label>
                                    <ModelManager
                                        selectedModelId={providerSettings.coderModel || 'gemini-3.8-flash'}
                                        onSelect={(m) => handleChange('coderModel', m.id)}
                                        providerSettings={providerSettings}
                                        setProviderSettings={setProviderSettings}
                                        taskType="code"
                                    />
                                    <p className="text-[10px] text-slate-400">Játékok kódjának generálása. Helyi modellhez engedélyezd a Helyi LLM-et, majd válassz local: modellt.</p>
                                </div>
                            </div>
                        </div>

                        <ComfyUIWorkflowSettings />

                        {/* Provider Health Check — cron-review #2 új funkció */}
                        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-5">
                                <div>
                                    <h2 className="text-xl font-bold dark:text-white flex items-center gap-2">
                                        <Zap className="w-5 h-5 text-amber-500" />
                                        Provider Státusz Ellenőrzés
                                    </h2>
                                    <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm max-w-2xl">
                                        Teszteli az összes konfigurált AI provider elérhetőségét a szerver jelenlegi földrajzi elhelyezkedéséből. Feltárja a geo-blokkolt provider-eket és a hitelesítési/egyenleg problémákat.
                                    </p>
                                </div>
                                <button
                                    onClick={runProviderHealthCheck}
                                    disabled={healthChecking}
                                    className="px-5 py-2.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl shadow-lg hover:shadow-xl transition-all hover:scale-105 flex items-center gap-2 whitespace-nowrap"
                                >
                                    {healthChecking ? (
                                        <><RefreshCw className="w-4 h-4 animate-spin" /> Ellenőrzés...</>
                                    ) : (
                                        <><Zap className="w-4 h-4" /> Státuszok frissítése</>
                                    )}
                                </button>
                            </div>
                            {/* Auto-refresh kapcsoló (cron-review #4) — 30 mp-enként frissíti a státuszokat */}
                            <div className="flex items-center gap-3 mb-4 px-4 py-2 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-700">
                                <button
                                    onClick={() => setAutoRefresh(!autoRefresh)}
                                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${autoRefresh ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600'}`}
                                    role="switch"
                                    aria-checked={autoRefresh}
                                    aria-label="Auto-frissítés kapcsoló"
                                >
                                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${autoRefresh ? 'translate-x-6' : 'translate-x-1'}`} />
                                </button>
                                <div className="flex-1">
                                    <span className="text-sm font-bold text-slate-700 dark:text-slate-200">Auto-frissítés</span>
                                    <span className="text-xs text-slate-400 dark:text-slate-500 ml-2">(30 másodpercenként)</span>
                                </div>
                                {autoRefresh && (
                                    <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                                        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                                        Aktív
                                    </span>
                                )}
                            </div>
                            {/* Összesítő státusz sor (cron-review #3): mutatja hány provider elérhető + utolsó ellenőrzés ideje */}
                            {healthCheckedAt && !healthChecking && (
                                <div className="flex flex-wrap items-center gap-3 mb-4 px-4 py-2.5 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                                    {(() => {
                                        const okCount = providerHealth.filter(p => p.status === 'ok').length;
                                        const errCount = providerHealth.filter(p => p.status === 'error').length;
                                        const noKeyCount = providerHealth.filter(p => p.status === 'no-key').length;
                                        const date = new Date(healthCheckedAt);
                                        const timeStr = date.toLocaleString('hu-HU', { hour: '2-digit', minute: '2-digit', second: '2-digit', month: '2-digit', day: '2-digit' });
                                        return (
                                            <>
                                                <span className="flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                                                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                                                    {okCount} elérhető
                                                </span>
                                                {errCount > 0 && (
                                                    <span className="flex items-center gap-1.5 font-semibold text-red-500 dark:text-red-400">
                                                        <span className="w-2 h-2 rounded-full bg-red-500"></span>
                                                        {errCount} nem elérhető
                                                    </span>
                                                )}
                                                {noKeyCount > 0 && (
                                                    <span className="flex items-center gap-1.5 font-semibold text-slate-400">
                                                        <span className="w-2 h-2 rounded-full bg-slate-400"></span>
                                                        {noKeyCount} nincs kulcs
                                                    </span>
                                                )}
                                                <span className="ml-auto text-slate-400 dark:text-slate-500 flex items-center gap-1">
                                                    <AlertCircle className="w-3 h-3" />
                                                    Utolsó ellenőrzés: {timeStr}
                                                </span>
                                            </>
                                        );
                                    })()}
                                </div>
                            )}
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                {providerHealth.map((p) => {
                                    const statusConfig: Record<ProviderHealthStatus, { label: string; bg: string; text: string; dot: string; icon: string }> = {
                                        'unknown': { label: 'Még nem ellenőrizve', bg: 'bg-slate-100 dark:bg-slate-700/50', text: 'text-slate-500 dark:text-slate-400', dot: 'bg-slate-400', icon: '○' },
                                        'checking': { label: 'Ellenőrzés...', bg: 'bg-amber-50 dark:bg-amber-900/20', text: 'text-amber-600 dark:text-amber-400', dot: 'bg-amber-500 animate-pulse', icon: '◐' },
                                        'ok': { label: 'Elérhető', bg: 'bg-emerald-50 dark:bg-emerald-900/20', text: 'text-emerald-600 dark:text-emerald-400', dot: 'bg-emerald-500', icon: '✓' },
                                        'no-key': { label: 'Nincs kulcs', bg: 'bg-slate-100 dark:bg-slate-700/30', text: 'text-slate-400 dark:text-slate-500', dot: 'bg-slate-300', icon: '∅' },
                                        'error': { label: 'Nem elérhető', bg: 'bg-red-50 dark:bg-red-900/20', text: 'text-red-600 dark:text-red-400', dot: 'bg-red-500', icon: '✗' },
                                    };
                                    const cfg = statusConfig[p.status];
                                    // D1 (2026-11-08, Kiro-minta): provider-metaadatok —
                                    // ingyenes limit, kulcsigénylő link, erősségek/gyengeségek.
                                    const meta = getProviderMeta(p.id);
                                    const metaTooltip = [
                                        meta.strengths?.length ? `Erősség: ${meta.strengths.join(', ')}` : '',
                                        meta.weaknesses?.length ? `Gyengeség: ${meta.weaknesses.join(', ')}` : ''
                                    ].filter(Boolean).join(' · ');
                                    return (
                                        <div key={p.id} className={`p-3 rounded-xl border border-slate-200 dark:border-slate-700 ${cfg.bg} transition-all hover:scale-[1.02]`} title={metaTooltip}>
                                            <div className="flex items-center justify-between mb-1.5">
                                                <span className="text-sm font-bold text-slate-700 dark:text-slate-200 truncate">{p.name}</span>
                                                <span className={`w-2.5 h-2.5 rounded-full ${cfg.dot} flex-shrink-0`}></span>
                                            </div>
                                            <div className={`text-xs font-semibold ${cfg.text} flex items-center gap-1`}>
                                                <span>{cfg.icon}</span>
                                                <span>{cfg.label}</span>
                                            </div>
                                            {p.detail && (
                                                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 leading-tight" title={p.detail}>
                                                    {p.detail}
                                                </p>
                                            )}
                                            {p.latencyMs !== undefined && p.status === 'ok' && (
                                                <p className="text-[10px] text-emerald-500 dark:text-emerald-500/70 mt-0.5 font-mono">{p.latencyMs}ms</p>
                                            )}
                                            {/* D1: ingyenes limit + kulcs-szerzés link */}
                                            {meta.freeLimit && (
                                                <p className="text-[9px] text-slate-400 dark:text-slate-500 mt-1 leading-tight">{meta.freeLimit}</p>
                                            )}
                                            {meta.apiKeyUrl && (
                                                <a
                                                    href={meta.apiKeyUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-block mt-1 text-[9px] font-bold text-indigo-500 dark:text-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 hover:underline"
                                                    onClick={(e) => e.stopPropagation()}
                                                >
                                                    🔑 Kulcs beszerzése →
                                                </a>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-700 text-xs text-slate-400 dark:text-slate-500 flex items-center gap-2">
                                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                                <span>A Google és OpenAI provider-ek bizonyos szerver régiókban geo-blokkoltak lehetnek ("User location is not supported"). Ez nem kódhiba, hanem a provider földrajzi korlátozása.</span>
                            </div>
                        </div>

                        {/* Image Provider Health Check — cron-review #4 új funkció */}
                        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-5">
                                <div>
                                    <h2 className="text-xl font-bold dark:text-white flex items-center gap-2">
                                        <ImagePlus className="w-5 h-5 text-fuchsia-500" />
                                        Képgeneráló Provider Státusz
                                    </h2>
                                    <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm max-w-2xl">
                                        Teszteli a képgenerálási provider-eket (Pollinations image, Google Imagen). A Pollinations image API időszakos kimaradásokat mutat — ez a funkció segít időben észrevenni, ha a képgenerálás nem érhető el.
                                    </p>
                                </div>
                                <button
                                    onClick={runImageProviderHealthCheck}
                                    disabled={imageHealthChecking}
                                    className="px-5 py-2.5 bg-gradient-to-r from-fuchsia-500 to-pink-600 hover:from-fuchsia-600 hover:to-pink-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl shadow-lg hover:shadow-xl transition-all hover:scale-105 flex items-center gap-2 whitespace-nowrap"
                                >
                                    {imageHealthChecking ? (
                                        <><RefreshCw className="w-4 h-4 animate-spin" /> Tesztelés...</>
                                    ) : (
                                        <><ImagePlus className="w-4 h-4" /> Kép provider teszt</>
                                    )}
                                </button>
                            </div>
                            {/* Összesítő a kép provider-ekről */}
                            {imageHealthCheckedAt && !imageHealthChecking && (
                                <div className="flex flex-wrap items-center gap-3 mb-4 px-4 py-2.5 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                                    {(() => {
                                        const okCount = imageProviderHealth.filter(p => p.status === 'ok').length;
                                        const errCount = imageProviderHealth.filter(p => p.status === 'error').length;
                                        const date = new Date(imageHealthCheckedAt);
                                        const timeStr = date.toLocaleString('hu-HU', { hour: '2-digit', minute: '2-digit', second: '2-digit', month: '2-digit', day: '2-digit' });
                                        return (
                                            <>
                                                <span className={`flex items-center gap-1.5 font-semibold ${okCount > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}`}>
                                                    <span className={`w-2 h-2 rounded-full ${okCount > 0 ? 'bg-emerald-500' : 'bg-red-500'}`}></span>
                                                    {okCount}/{imageProviderHealth.length} kép provider elérhető
                                                </span>
                                                {errCount > 0 && (
                                                    <span className="flex items-center gap-1.5 font-semibold text-red-500 dark:text-red-400">
                                                        <span className="w-2 h-2 rounded-full bg-red-500"></span>
                                                        {errCount} nem elérhető
                                                    </span>
                                                )}
                                                <span className="ml-auto text-slate-400 dark:text-slate-500 flex items-center gap-1">
                                                    <AlertCircle className="w-3 h-3" />
                                                    Utolsó teszt: {timeStr}
                                                </span>
                                            </>
                                        );
                                    })()}
                                </div>
                            )}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {imageProviderHealth.map((p) => {
                                    const statusConfig: Record<ProviderHealthStatus, { label: string; bg: string; text: string; dot: string; icon: string }> = {
                                        'unknown': { label: 'Még nem tesztelve', bg: 'bg-slate-100 dark:bg-slate-700/50', text: 'text-slate-500 dark:text-slate-400', dot: 'bg-slate-400', icon: '○' },
                                        'checking': { label: 'Tesztelés...', bg: 'bg-fuchsia-50 dark:bg-fuchsia-900/20', text: 'text-fuchsia-600 dark:text-fuchsia-400', dot: 'bg-fuchsia-500 animate-pulse', icon: '◐' },
                                        'ok': { label: 'Képgenerálás OK', bg: 'bg-emerald-50 dark:bg-emerald-900/20', text: 'text-emerald-600 dark:text-emerald-400', dot: 'bg-emerald-500', icon: '✓' },
                                        'no-key': { label: 'Nincs kulcs', bg: 'bg-slate-100 dark:bg-slate-700/30', text: 'text-slate-400 dark:text-slate-500', dot: 'bg-slate-300', icon: '∅' },
                                        'error': { label: 'Nem elérhető', bg: 'bg-red-50 dark:bg-red-900/20', text: 'text-red-600 dark:text-red-400', dot: 'bg-red-500', icon: '✗' },
                                    };
                                    const cfg = statusConfig[p.status];
                                    return (
                                        <div key={p.id} className={`p-4 rounded-xl border border-slate-200 dark:border-slate-700 ${cfg.bg} transition-all hover:scale-[1.02]`}>
                                            <div className="flex items-center justify-between mb-2">
                                                <span className="text-sm font-bold text-slate-700 dark:text-slate-200">{p.name}</span>
                                                <span className={`w-2.5 h-2.5 rounded-full ${cfg.dot} flex-shrink-0`}></span>
                                            </div>
                                            <div className={`text-xs font-semibold ${cfg.text} flex items-center gap-1`}>
                                                <span>{cfg.icon}</span>
                                                <span>{cfg.label}</span>
                                            </div>
                                            {p.detail && (
                                                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 leading-tight" title={p.detail}>
                                                    {p.detail}
                                                </p>
                                            )}
                                            {p.latencyMs !== undefined && p.status === 'ok' && (
                                                <p className="text-[10px] text-emerald-500 dark:text-emerald-500/70 mt-0.5 font-mono">{p.latencyMs}ms</p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-700 text-xs text-slate-400 dark:text-slate-500 flex items-center gap-2">
                                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                                <span>A Pollinations image API időszakos kimaradásokat mutat (402/503). Ha nem elérhető, a képgenerálás a 3-szintű fallback (proxy → canvas → placeholder) miatt sem omlik össze.</span>
                            </div>
                        </div>

                        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6">
                            <h2 className="text-xl font-bold dark:text-white mb-4 flex items-center gap-2">
                                {translate('settings.section.language')}
                            </h2>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div>
                                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider text-[10px]">{translate('settings.language.ui')}</label>
                                    <p className="text-xs text-slate-500 mb-3 text-justify">{translate('settings.language.ui.desc')}</p>
                                    <select 
                                        value={providerSettings.uiLanguage || 'hu'} 
                                        onChange={(e) => handleChange('uiLanguage', e.target.value)}
                                        className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-white font-medium focus:ring-2 focus:ring-indigo-500 outline-none"
                                    >
                                        {getAvailableLanguages().map(lang => (
                                            <option key={lang.code} value={lang.code}>
                                                {lang.flag} {lang.nativeName}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2 uppercase tracking-wider text-[10px]">{translate('settings.language.content')}</label>
                                    <p className="text-xs text-slate-500 mb-3 text-justify">{translate('settings.language.content.desc')}</p>
                                    <select 
                                        value={providerSettings.contentLanguage || 'hu'} 
                                        onChange={(e) => handleChange('contentLanguage', e.target.value)}
                                        className="w-full p-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-white font-medium focus:ring-2 focus:ring-indigo-500 outline-none"
                                    >
                                        <option value="hu">Magyar</option>
                                        <option value="en">English</option>
                                        <option value="de">Deutsch</option>
                                        <option value="fr">Français</option>
                                        <option value="es">Español</option>
                                        <option value="it">Italiano</option>
                                    </select>
                                </div>
                            </div>
                            <div className="mt-5 rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                                <div className="flex items-start justify-between gap-4">
                                    <div>
                                        <h3 className="text-sm font-bold text-slate-800 dark:text-white">Többnyelvű nyelvi ellenőrzés (LanguageTool)</h3>
                                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                            Opcionális külső helyesírási, nyelvtani és központozási támpont a javításhoz és a többkörös fordítás finomításához.
                                            Csak támogatott célnyelveken működik; a magyar nem támogatott.
                                        </p>
                                    </div>
                                    <label className="flex items-center gap-2 shrink-0 text-xs font-semibold text-slate-700 dark:text-slate-300">
                                        <input
                                            type="checkbox"
                                            checked={providerSettings.languageToolEnabled === true}
                                            onChange={e => handleChange('languageToolEnabled', e.target.checked)}
                                            className="rounded text-indigo-600"
                                        />
                                        Bekapcsolva
                                    </label>
                                </div>
                                <div className="mt-3">
                                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">LanguageTool szerver címe</label>
                                    <input
                                        type="url"
                                        value={providerSettings.languageToolBaseUrl || 'http://localhost:8081'}
                                        onChange={e => handleChange('languageToolBaseUrl', e.target.value)}
                                        placeholder="http://localhost:8081"
                                        className="w-full rounded-lg border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 p-2 text-sm text-slate-800 dark:text-white"
                                    />
                                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                                        Alapértelmezés: helyi LanguageTool szerver. Távoli szerverhez HTTPS szükséges. A kéziratrészlet csak bekapcsolt állapotban kerül elküldésre a megadott szervernek.
                                        A nyilvános, ingyenes LanguageTool API automatizált használata tiltott; hitelesített szolgáltatást vagy saját szervert használj.
                                    </p>
                                </div>
                            </div>
                        </div>





                    </div>
                )}

                {activeTab === 'system' && (
                    <>
                        <div className="space-y-8 animate-fade-in">
                        {/* Round 2: Új projekt mentés ablak */}
                        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                <div>
                                    <h2 className="text-xl font-bold dark:text-white flex items-center gap-2">
                                        <Download className="w-5 h-5 text-amber-500" />
                                        Mentés ablak új projektnél
                                    </h2>
                                    <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm max-w-2xl">
                                        Ha bekapcsolod, új projekt indításakor azonnal megjelenik a rendszer mentési ablaka (.story fájl helye).
                                        Alapértelmezett: kikapcsolva — az új projekt azonnal elindul, fájlhely nélkül; mentés később, amikor kéred.
                                    </p>
                                </div>
                                <div className="flex items-center gap-3 bg-slate-100 dark:bg-slate-900 p-2 rounded-lg border dark:border-slate-700">
                                    <span className={`text-sm font-bold uppercase ${providerSettings.promptSaveOnNewProject ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'}`}>
                                        {providerSettings.promptSaveOnNewProject ? 'BEKAPCSOLVA' : 'KIKAPCSOLVA'}
                                    </span>
                                    <button
                                        onClick={() => handleChange('promptSaveOnNewProject', !providerSettings.promptSaveOnNewProject)}
                                        className={`relative w-14 h-7 rounded-full transition-colors duration-300 focus:outline-none ${providerSettings.promptSaveOnNewProject ? 'bg-amber-500' : 'bg-slate-400'}`}
                                        aria-pressed={!!providerSettings.promptSaveOnNewProject}
                                        title="Mentés ablak új projekt indításakor"
                                    >
                                        <div className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow-md transform transition-transform duration-300 ${providerSettings.promptSaveOnNewProject ? 'left-8' : 'left-1'}`} />
                                    </button>
                                </div>
                            </div>
                        </div>
                        {/* Auto Backup Section */}
                        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                <div>
                                    <h2 className="text-xl font-bold dark:text-white flex items-center gap-2">
                                        <Download className="w-5 h-5 text-blue-500" />
                                        Automatikus Biztonsági Mentés
                                    </h2>
                                    <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm max-w-2xl">
                                        Ha bekapcsolod, a rendszer a megadott időközönként automatikusan letölt egy .story kiterjesztésű fájlt a gépedre (Letöltések mappa). Ez garantálja, hogy áramszünet esetén is megmarad a munkád fizikai másolata. (A böngésző belső memóriájába történő mentés ezen felül is folyamatosan, 2 másodpercenként fut).
                                    </p>
                                </div>
                                <div className="flex flex-col items-end gap-3">
                                    <div className="flex items-center gap-3 bg-slate-100 dark:bg-slate-900 p-2 rounded-lg border dark:border-slate-700">
                                        <span className={`text-sm font-bold uppercase ${providerSettings.autoBackupEnabled ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`}>
                                            {providerSettings.autoBackupEnabled ? 'BEKAPCSOLVA' : 'KIKAPCSOLVA'}
                                        </span>
                                        <button
                                            onClick={() => handleChange('autoBackupEnabled', !providerSettings.autoBackupEnabled)}
                                            className={`relative w-14 h-7 rounded-full transition-colors duration-300 focus:outline-none ${providerSettings.autoBackupEnabled ? 'bg-blue-500' : 'bg-slate-400'}`}
                                        >
                                            <div className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow-md transform transition-transform duration-300 ${providerSettings.autoBackupEnabled ? 'left-8' : 'left-1'}`} />
                                        </button>
                                    </div>
                                    {providerSettings.autoBackupEnabled && (
                                        <div className="flex items-center gap-4 text-sm text-slate-600 dark:text-slate-300">
                                            <span>Mentési időköz (perc):</span>
                                            <CounterInput 
                                                value={providerSettings.autoBackupInterval || 5}
                                                onChange={(v) => handleChange('autoBackupInterval', v)}
                                                min={1} max={60}
                                                className="w-32"
                                            />
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* ─── AI BEÁLLÍTASOK AUTOMATIKUS SZINKRONIZÁLÁSA (2026-11-04) ───
                            A felhasználó kérése: az automatikus mentés és a projekt
                            mentés tartalmazza az AI modellek beállításait (típusok,
                            kedvencek, teszt eredmények, megjegyzések, fallback
                            csomagméret, éjjeli műszak beállítások). Ez a kapcsoló
                            bekapcsolva (alapértelmezett) szinkronizálja ezeket a
                            backend-del minden automatikus mentésnél — konténer
                            újraindulás után a loadFromBackend visszatölti őket. */}
                        <div className="bg-emerald-50 dark:bg-emerald-900/10 rounded-2xl shadow-xl border border-emerald-200 dark:border-emerald-900/30 p-6">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                <div>
                                    <h2 className="text-xl font-bold text-emerald-800 dark:text-emerald-400 flex items-center gap-2">
                                        <Settings className="w-5 h-5" />
                                        AI beállítások automatikus mentése
                                    </h2>
                                    <p className="text-emerald-700/70 dark:text-emerald-300/70 mt-1 text-sm max-w-2xl">
                                        Ha bekapcsolod, az automatikus mentés mellé az AI beállítások (modellválasztó, kedvencek, teszt eredmények, megjegyzések, fallback csomagméret, éjjeli műszak beállítások) is szinkronizálódnak a szerverre. Konténer újraindulás után ezek automatikusan visszatöltődnek — nem kell újra tesztelni és beállítani mindent. <strong>Alapértelmezett: bekapcsolva.</strong>
                                    </p>
                                </div>
                                <div className="flex flex-col items-end gap-3">
                                    <div className="flex items-center gap-3 bg-slate-100 dark:bg-slate-900 p-2 rounded-lg border dark:border-slate-700">
                                        <span className={`text-sm font-bold uppercase ${(providerSettings.autoSyncAIConfig !== false) ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                                            {(providerSettings.autoSyncAIConfig !== false) ? 'BEKAPCSOLVA' : 'KIKAPCSOLVA'}
                                        </span>
                                        <button
                                            onClick={() => handleChange('autoSyncAIConfig', providerSettings.autoSyncAIConfig === false ? true : false)}
                                            className={`relative w-14 h-7 rounded-full transition-colors duration-300 focus:outline-none ${(providerSettings.autoSyncAIConfig !== false) ? 'bg-emerald-500' : 'bg-slate-400'}`}
                                        >
                                            <div className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow-md transform transition-transform duration-300 ${(providerSettings.autoSyncAIConfig !== false) ? 'left-8' : 'left-1'}`} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Full Project Export Section */}
                        <div className="bg-indigo-50 dark:bg-indigo-900/10 rounded-2xl shadow-xl border border-indigo-200 dark:border-indigo-900/30 p-6">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                <div>
                                    <h2 className="text-xl font-bold text-indigo-800 dark:text-indigo-400 flex items-center gap-2">
                                        <Download className="w-5 h-5" />
                                        {translate('settings.export.sourceZip')}
                                    </h2>
                                    <p className="text-indigo-700/70 dark:text-indigo-300/70 mt-1 text-sm max-w-2xl">
                                        {translate('settings.export.sourceZip.desc')}
                                    </p>
                                </div>
                                <button
                                    onClick={() => window.open('/api/export-zip?XTransformPort=3001', '_blank')}
                                    className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl shadow-lg shadow-indigo-600/20 transition-all uppercase tracking-wider text-sm flex items-center gap-2"
                                >
                                    <Download className="w-5 h-5" /> {translate('common.download')}
                                </button>
                            </div>
                        </div>

                        {/* ─── TELJES BIZTONSÁGI MENTÉS (API kulcsokkal!) ────────────
                             Ez a gomb a korábban rejtett watchdog backup logikát
                             emeli ki a Settings UI-ba. Tartalmazza:
                              - Projekt tartalom (current_project)
                              - API kulcsok (saját felelősségre!)
                              - Beállítások, témák, modellek
                              - Backup-ok és pending AI munkák

                             A fájl visszaállítható a lenti gombbal. */}
                        <div className="bg-amber-50 dark:bg-amber-900/10 rounded-2xl shadow-xl border-2 border-amber-300 dark:border-amber-700/50 p-6">
                            <div className="flex flex-col gap-4">
                                <div>
                                    <h2 className="text-xl font-bold text-amber-800 dark:text-amber-400 flex items-center gap-2">
                                        <span className="text-2xl">💾</span>
                                        {translate('settings.export.fullBackup')}
                                    </h2>
                                    <p className="text-amber-700/80 dark:text-amber-300/70 mt-1 text-sm max-w-2xl">
                                        {translate('settings.export.fullBackup.desc')}
                                    </p>
                                    <div className="mt-2 p-3 bg-amber-100 dark:bg-amber-900/20 rounded-lg border border-amber-300 dark:border-amber-700/50">
                                        <p className="text-xs text-amber-800 dark:text-amber-300 font-bold">
                                            ⚠️ {translate('settings.export.fullBackup.warning')}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex flex-wrap gap-3">
                                    <button
                                        onClick={async () => {
                                            try {
                                                const { downloadFullBackup } = await import('../services/backupService');
                                                await downloadFullBackup();
                                                logger.info('Teljes biztonsági mentés letöltve.', 'Settings');
                                            } catch (e: any) {
                                                logger.error(`Biztonsági mentés hiba: ${e.message}`, 'Settings');
                                                alert('Biztonsági mentés hiba: ' + (e?.message || 'Ismeretlen hiba') + '\n\nPróbáld meg a ZIP vagy TXT mentést alternatívaként.');
                                            }
                                        }}
                                        className="px-6 py-3 bg-amber-600 hover:bg-amber-700 text-white font-black rounded-xl shadow-lg shadow-amber-600/20 transition-all uppercase tracking-wider text-sm flex items-center gap-2"
                                    >
                                        <Download className="w-5 h-5" /> {translate('settings.export.downloadBackup')}
                                    </button>
                                    <button
                                        onClick={() => {
                                            const input = document.createElement('input');
                                            input.type = 'file';
                                            input.accept = '.json';
                                            input.onchange = async (e) => {
                                                const file = (e.target as HTMLInputElement).files?.[0];
                                                if (!file) return;
                                                if (!window.confirm('Biztosan visszaállítod a biztonsági mentést? Ez FELÜLÍRJA az összes jelenlegi adatot (projekt, API kulcsok, beállítások)!')) return;
                                                try {
                                                    const { restoreFullBackup } = await import('../services/backupService');
                                                    await restoreFullBackup(file);
                                                } catch (e: any) {
                                                    alert('Visszaállítás sikertelen: ' + e.message);
                                                }
                                            };
                                            input.click();
                                        }}
                                        className="px-6 py-3 bg-slate-600 hover:bg-slate-700 text-white font-black rounded-xl shadow-lg shadow-slate-600/20 transition-all uppercase tracking-wider text-sm flex items-center gap-2"
                                    >
                                        <RefreshCw className="w-5 h-5" /> {translate('settings.export.restoreBackup')}
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Text Export Section */}
                        <div className="bg-emerald-50 dark:bg-emerald-900/10 rounded-2xl shadow-xl border border-emerald-200 dark:border-emerald-900/30 p-6">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                <div>
                                    <h2 className="text-xl font-bold text-emerald-800 dark:text-emerald-400 flex items-center gap-2">
                                        <FileText className="w-5 h-5" />
                                        Forráskód Export (TXT)
                                    </h2>
                                    <p className="text-emerald-700/70 dark:text-emerald-300/70 mt-1 text-sm max-w-2xl">
                                        Az alkalmazás ÖSSZES forrásfájljának exportálása egyetlen olvasható TXT fájlba.
                                        Tartalmazza a fájlok listáját, a teljes forráskódot, a függőségeket,
                                        a Next.js wrapper fájlokat és az újraépítési instrukciókat.
                                        <strong>Minden fájl szerepel, kivétel nélkül.</strong>
                                    </p>
                                </div>
                                <button
                                    onClick={() => { logger.info("Szöveges export indítása (szerveroldali)...", "Settings"); window.open('/api/export-txt?XTransformPort=3001', '_blank'); }}
                                    className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl shadow-lg shadow-emerald-600/20 transition-all uppercase tracking-wider text-sm flex items-center gap-2"
                                >
                                    <FileText className="w-5 h-5" /> Export TXT-be
                                </button>
                            </div>
                        </div>

                        {/* Debug Control Section */}
                        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-6">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                <div>
                                    <h2 className="text-xl font-bold dark:text-white flex items-center gap-2">
                                        <AlertTriangle className="w-5 h-5 text-yellow-500" />
                                        Fejlesztői Debug Mód
                                    </h2>
                                    <p className="text-slate-500 dark:text-slate-400 mt-1 text-sm max-w-2xl">
                                        Ha bekapcsolod, a hosszú folyamatok (pl. hangoskönyv generálás) lépésenként állnak meg, és a rendszer jóváhagyást kér minden művelet előtt.
                                        Hibakereséshez ajánlott. <span className="text-indigo-500 font-bold">Bármikor kikapcsolható.</span>
                                    </p>
                                </div>
                                <div className="flex items-center gap-3 bg-slate-100 dark:bg-slate-900 p-2 rounded-lg border dark:border-slate-700">
                                    <span className={`text-sm font-bold uppercase ${debugMode ? 'text-green-600 dark:text-green-400' : 'text-slate-400'}`}>
                                        {debugMode ? 'AKTÍV' : 'INAKTÍV'}
                                    </span>
                                    <button
                                        onClick={() => { logger.system(`Debug Mód váltás: ${!debugMode}`, "Settings"); setDebugMode(!debugMode); }}
                                        className={`relative w-14 h-7 rounded-full transition-colors duration-300 focus:outline-none ${debugMode ? 'bg-green-500' : 'bg-slate-400'}`}
                                    >
                                        <div className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow-md transform transition-transform duration-300 ${debugMode ? 'left-8' : 'left-1'}`} />
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Factory Reset Section */}
                        <div className="bg-red-50 dark:bg-red-900/10 rounded-2xl shadow-xl border border-red-200 dark:border-red-900/30 p-6">
                            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                <div>
                                    <h2 className="text-xl font-bold text-red-800 dark:text-red-400 flex items-center gap-2">
                                        <Trash2 className="w-5 h-5" />
                                        {translate('settings.danger.reset')}
                                    </h2>
                                    <p className="text-red-700/70 dark:text-red-300/70 mt-1 text-sm max-w-2xl">
                                        Ez a művelet törli az összes beállítást, API kulcsot, mentett modellt és projektet a böngésző memóriájából. A művelet nem vonható vissza!
                                    </p>
                                </div>
                                <button
                                    onClick={handleFactoryReset}
                                    className="px-6 py-3 bg-red-600 hover:bg-red-700 text-white font-black rounded-xl shadow-lg shadow-red-600/20 transition-all uppercase tracking-wider text-sm"
                                >
                                    Minden Adat Törlése
                                </button>
                            </div>
                        </div>

                        {/* Logs Section */}
                        <div className="bg-zinc-950 rounded-2xl shadow-2xl border border-zinc-800 overflow-hidden flex flex-col h-[600px]">
                            <div className="bg-zinc-900 p-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-4">
                                <div className="flex items-center gap-3">
                                    <FileText className="w-5 h-5 text-zinc-400" />
                                    <h3 className="text-white font-bold">Rendszernapló (Logs)</h3>
                                    <span className="text-xs bg-zinc-800 text-zinc-400 px-2 py-0.5 rounded-full">{logs.length} bejegyzés</span>
                                    {/* Naplózás be/ki kapcsoló (2026-11-09): alapból KI — a bal alsó
                                        sarokban lévő DEBUG NAPLÓ gomb megszűnt, ez az egyetlen vezérlő. */}
                                    <label className="flex items-center gap-2 ml-1 pl-3 border-l border-zinc-800 cursor-pointer select-none" title="Naplózás be/ki — KI állásban csak a hibák rögzülnek">
                                        <span className="text-[10px] font-black uppercase tracking-wider text-zinc-500">Naplózás</span>
                                        <button
                                            onClick={() => { const nv = !logEnabled; logger.setEnabled(nv); setLogEnabled(nv); }}
                                            role="switch"
                                            aria-checked={logEnabled}
                                            className={`relative w-10 h-5 rounded-full transition-colors shrink-0 ${logEnabled ? 'bg-emerald-600' : 'bg-zinc-700 hover:bg-zinc-600'}`}
                                        >
                                            <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 ${logEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                                        </button>
                                        <span className={`text-[10px] font-black uppercase ${logEnabled ? 'text-emerald-400' : 'text-zinc-600'}`}>{logEnabled ? 'BE' : 'KI'}</span>
                                    </label>
                                </div>

                                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                                    {(['all', 'info', 'warn', 'error', 'system', 'debug'] as const).map(f => (
                                        <button
                                            key={f}
                                            onClick={() => setFilter(f)}
                                            className={`px-3 py-1 text-xs font-bold uppercase rounded transition-colors ${filter === f ? 'bg-indigo-600 text-white' : 'bg-zinc-800 text-zinc-500 hover:text-zinc-300'}`}
                                        >
                                            {f}
                                        </button>
                                    ))}
                                </div>

                                <div className="flex items-center gap-2">
                                    {/* M19 (2026-11-14): VÁGOLAPRA MÁSOLÁS — a felhasználó
                                        kérése („eltünt belőle a vágolapra másolás"). A
                                        megjelenített (szűrt) bejegyzéseket másolja —
                                        így a hibakereséshez küldött napló pontosan az,
                                        amit a felhasználó lát. */}
                                    <button
                                        onClick={async () => {
                                            const ok = await logger.copyLogs(filteredLogs);
                                            if (ok) {
                                                logger.info(`📋 ${filteredLogs.length} naplóbejegyzés a vágólapon — beilleszthető (Ctrl+V) hibajelzésbe, e-mailbe`, 'Settings');
                                            } else {
                                                logger.warn('Vágolapra másolás sikertelen — használd a Mentés gombot (TXT letöltés)', 'Settings');
                                            }
                                        }}
                                        title="A megjelenített (szűrt) naplóbejegyzések másolása a vágolapra"
                                        className="flex items-center gap-2 px-3 py-1.5 bg-indigo-900/40 hover:bg-indigo-900/60 text-indigo-300 hover:text-indigo-200 text-xs font-bold rounded transition-colors border border-indigo-800/60"
                                    >
                                        📋 Másolás
                                    </button>
                                    <button onClick={() => logger.downloadLogs()} className="flex items-center gap-2 px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold rounded transition-colors border border-zinc-700">
                                        <Download className="w-4 h-4" /> {translate('common.save')}
                                    </button>
                                    <button onClick={() => { if (confirm('Törlöd a naplót?')) logger.clear() }} className="flex items-center gap-2 px-3 py-1.5 bg-red-900/20 hover:bg-red-900/40 text-red-400 hover:text-red-300 text-xs font-bold rounded transition-colors border border-red-900/30">
                                        <Trash2 className="w-4 h-4" /> {translate('common.delete')}
                                    </button>
                                </div>
                            </div>

                            <div className="flex-1 overflow-y-auto p-4 space-y-2 font-mono text-xs custom-scrollbar bg-black">
                                {filteredLogs.length === 0 && (
                                    <div className="h-full flex flex-col items-center justify-center text-zinc-700">
                                        <AlertCircle className="w-12 h-12 mb-2 opacity-20" />
                                        <p>Nincs megjeleníthető bejegyzés.</p>
                                        {!logEnabled && (
                                            <p className="mt-2 text-xs text-zinc-600 max-w-md text-center">
                                                A naplózás alapból inaktív — csak a hibák rögzülnek.
                                                Kapcsold BE a fenti kapcsolóval a teljes eseménynaplózáshoz.
                                            </p>
                                        )}
                                    </div>
                                )}
                                {filteredLogs.map((log) => (
                                    <div key={log.id} className={`flex items-start gap-3 p-2 rounded border ${getColor(log.level)}`}>
                                        <span className="text-zinc-600 flex-shrink-0 w-20 pt-0.5">
                                            {new Date(log.timestamp).toLocaleTimeString()}
                                        </span>
                                        <span className="flex-shrink-0 pt-0.5 opacity-80">
                                            {getIcon(log.level)}
                                        </span>
                                        <span className="flex-shrink-0 font-bold uppercase w-24 pt-0.5 opacity-70 truncate" title={log.source}>
                                            {log.source || 'SYSTEM'}
                                        </span>
                                        <span className="break-all whitespace-pre-wrap flex-1 text-zinc-300 leading-relaxed">
                                            {log.message}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                    <div className="p-6 space-y-8">
                        {/* Eltávolítva a duplikált factory reset */}
                    </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default SettingsModule;
