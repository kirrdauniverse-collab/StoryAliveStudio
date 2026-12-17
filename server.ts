import express from "express";
import type { Request as ExpressRequest, Response as ExpressResponse } from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import archiver from "archiver";
import { fileURLToPath } from "url";
import { spawn, execSync } from "child_process";
import { redactSecrets, isMaskedKeyValue, isSensitiveExportPath, PROVIDER_SETTINGS_KEY_FIELDS } from "./services/secretRedaction";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// M14: LibreOffice (soffice) elérési útja — egyszer keressük meg, cache-eljük
// (undefined = még nem kerestük; null = nincs telepítve)
let sofficePath: string | null | undefined = undefined;

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3001;
  const APP_ROOT = path.resolve(process.env.STORYALIVE_ROOT_DIR || process.cwd());
  const DATA_ROOT = path.resolve(process.env.STORYALIVE_DATA_DIR || APP_ROOT);
  const DIST_ROOT = path.resolve(process.env.STORYALIVE_DIST_DIR || path.join(APP_ROOT, 'dist'));

  // Biztonsági fejlécek minden válaszra (2026-12-17, kulcsszivárgási kör):
  // a Referrer-Policy megakadályozza, hogy az app URL-je (esetleges query
  // paraméterekkel) külső szolgáltatókhoz szivárogjon; a nosniff a
  // tartalomtípus-találgatást tiltja. CSP-t itt szándékosan nem erőltetünk,
  // mert az inline scriptek/CDN/fontok miatt törné az appot — az Electron
  // Report-Only CSP-je marad a mérési alap.
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  // Érzékeny útvonalak statikus kiszolgálása tilos. Fejlesztői (SA_DEV=1)
  // módban a Vite middleware a projektgyökérből is tud fájlt adni, így a
  // /config/ai_config.json vagy /.env közvetlenül letölthető lenne a
  // session-cookie birtokában. Ez a kapu minden üzemmódban 404-et ad rájuk.
  app.use((req, res, next) => {
    let p = '';
    try { p = decodeURIComponent(req.path || '').toLowerCase(); } catch { p = (req.path || '').toLowerCase(); }
    if (
      p.startsWith('/config/') || p === '/config' ||
      p.startsWith('/.git/') || p === '/.git' ||
      p === '/.env' || p.startsWith('/.env.') ||
      p.includes('ai_config') ||
      p.startsWith('/@fs/')
    ) {
      return res.status(404).json({ success: false, message: 'Nem található.' });
    }
    next();
  });

  app.get('/api/desktop-health', (_req, res) => res.json({ app: 'StoryAliveStudio', status: 'ok' }));

  // JSON body parser for settings API
  // HIBA JAVÍTÁS (2026-11-13, "A szerver-oldali biztonsági másolat nem
  // frissült"): a 10 MB-os limit KICSINEK bizonyult — a felhasználó valódi
  // könyve (borító-data-URL-ekkel együtt) 13,7 MB-os projekt-JSON-t
  // produkál, és a /api/save-project PayloadTooLargeError-t (413) dobott,
  // miközben a böngészőoldali (IndexedDB) mentés ép maradt. A limitet
  // 64 MB-ra emeljük: a nagy, képekkel/borítókkal teli könyvek is
  // szerveroldalra menthetők legyenek; a 64 MB fölötti testek elutasítása
  // továbbra is ésszerű védelmi határ (szabálytalan küldés ellen).
  app.use(express.json({ limit: '64mb' }));

  // ─── API MUNKAMENET-VÉDELEM (2026-12-11, 1. biztonsági kör) ─────────────
  // A szerver alapból csak loopbackre figyel (lásd a listen-nél), de a
  // /api/* végpontok így is elérhetők lennének bármely helyi folyamatból vagy
  // egy másik weboldalból (CSRF). Ezért minden /api/* kéréshez érvényes,
  // indításkor generált session-token kell (HttpOnly, SameSite=Strict
  // cookie), és az Origin fejlécet is ellenőrizzük.
  //
  // FONTOS: a token a HTML-válasz Set-Cookie fejlécében jön létre, ezért a
  // böngésző minden same-origin kérése automatikusan hozza — a kliensoldali
  // fetch-hívásokat NEM kellett átírni.
  const API_SESSION_COOKIE = 'sa_session';
  const API_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 óra
  const apiSessions = new Map<string, number>();

  const pruneExpiredSessions = () => {
    const now = Date.now();
    for (const [token, expiresAt] of apiSessions) {
      if (expiresAt <= now) apiSessions.delete(token);
    }
  };

  const issueApiSession = (res: ExpressResponse): string => {
    pruneExpiredSessions();
    const token = crypto.randomBytes(32).toString('hex');
    apiSessions.set(token, Date.now() + API_SESSION_TTL_MS);
    res.setHeader('Set-Cookie', `${API_SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(API_SESSION_TTL_MS / 1000)}`);
    return token;
  };

  const readCookie = (req: ExpressRequest, name: string): string | undefined => {
    const header = req.headers.cookie || '';
    for (const part of header.split(';')) {
      const idx = part.indexOf('=');
      if (idx < 0) continue;
      if (part.slice(0, idx).trim() === name) {
        return decodeURIComponent(part.slice(idx + 1).trim());
      }
    }
    return undefined;
  };

  const isTrustedOrigin = (origin: string | undefined, req: ExpressRequest): boolean => {
    // Nincs Origin (curl, Electron main, service worker belső kérés) — a
    // cookie-ellenőrzés így is véd.
    if (!origin) return true;
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      return false;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const originHost = parsed.hostname.toLowerCase();
    if (originHost === 'localhost' || originHost === '127.0.0.1' || originHost === '::1') return true;
    const stripPort = (value: string) => String(value || '').split(',')[0].trim().replace(/:\d+$/, '').toLowerCase();
    const reqHost = stripPort(req.headers.host || '');
    // 2026-12-17: az X-Forwarded-Host fejlécet NEM hisszük el — azt bármely
    // kliens hamisíthatja, és az Origin-ellenőrzést megkerülhetővé tette.
    return !!originHost && originHost === reqHost;
  };

  // DNS-rebinding védelem (2026-12-17): alapértelmezett (loopback) kötésnél
  // csak loopback Host fejlécet fogadunk el az API-n. Egy rosszindulatú
  // weboldal, amelynek domainje 127.0.0.1-re oldódik, így nem tud a
  // böngészőn keresztül kulcsot lekérni vagy beállítást írni, hiába egyezik
  // az Origin és a Host. Aki tudatosan hálózatra köt (HOST=0.0.0.0) vagy
  // gateway mögött futtatja az appot, SA_ALLOW_REMOTE_HOST=1-gyel oldhatja
  // fel — ilyenkor a session-cookie és az Origin-ellenőrzés marad a védelem,
  // a teljes kulcsok visszaadása pedig továbbra is csak loopbackről megy.
  const allowRemoteHost = () => {
    const host = (process.env.HOST || '').trim().toLowerCase();
    if (process.env.SA_ALLOW_REMOTE_HOST === '1') return true;
    return !!host && host !== '127.0.0.1' && host !== '::1' && host !== 'localhost';
  };
  const isLoopbackHostHeader = (req: ExpressRequest): boolean => {
    const raw = String(req.headers.host || '').trim().toLowerCase();
    const host = raw.startsWith('[')
      ? raw.slice(1, raw.indexOf(']'))
      : raw.replace(/:\d+$/, '');
    return host === 'localhost' || host === '127.0.0.1' || host === '::1';
  };

  app.use('/api', (req, res, next) => {
    if (!allowRemoteHost() && !isLoopbackHostHeader(req)) {
      return res.status(403).json({ success: false, message: 'Érvénytelen Host — a kérés elutasítva.' });
    }
    if (!isTrustedOrigin(req.get('origin') || undefined, req)) {
      return res.status(403).json({ success: false, message: 'Érvénytelen Origin — a kérés elutasítva.' });
    }
    const token = readCookie(req, API_SESSION_COOKIE);
    const expiresAt = token ? apiSessions.get(token) : undefined;
    if (!token || !expiresAt || expiresAt <= Date.now()) {
      if (token) apiSessions.delete(token);
      return res.status(401).json({
        success: false,
        message: 'Hiányzó vagy lejárt munkamenet. Töltsd újra az alkalmazás oldalát.'
      });
    }
    next();
  });

  // A HTML-oldalak kiszolgálásakor adjuk ki a session-cookie-t, ha még nincs.
  // (Az /api/* kéréseket ez a middleware nem érinti.)
  app.use((req, res, next) => {
    const isDocumentRequest = req.method === 'GET'
      && !req.path.startsWith('/api/')
      && (req.path === '/' || req.path === '/index.html' || path.extname(req.path) === '');
    if (isDocumentRequest) {
      const token = readCookie(req, API_SESSION_COOKIE);
      const expiresAt = token ? apiSessions.get(token) : undefined;
      if (!token || !expiresAt || expiresAt <= Date.now()) {
        issueApiSession(res);
      }
    }
    next();
  });

  // ─── Cache-Control: mindig frissítse a böngésző a fájlokat ────────────
  // Ez biztosítja, hogy a vízjel és más módosítások azonnal látszódjanak
  // a böngészőben, ne a cache-ből jöjjenek.
  app.use((req, res, next) => {
    // Csak a forrásfájlokra vonatkozzon (nem az API-ra)
    if (req.method === 'GET' && !req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
  });

  // ─── AI Settings Persistence API ────────────────────────────────────────
  // These endpoints allow cross-browser persistence of all AI config
  // (API keys, model favorites, notes, blacklists, parameters, etc.)

  const SETTINGS_DIR = path.join(DATA_ROOT, 'config');
  const SETTINGS_FILE = path.join(SETTINGS_DIR, 'ai_config.json');

  /** Ensure the config directory exists.
   *  2026-12-17: a config mappa csak a tulajdonos számára legyen elérhető
   *  (0700), mert API-kulcsokat és kéziratokat tartalmaz. Windowson a mód
   *  kevésbé érvényesül, ott a felhasználói profil ACL-je véd. */
  function ensureConfigDir() {
    if (!fs.existsSync(SETTINGS_DIR)) {
      fs.mkdirSync(SETTINGS_DIR, { recursive: true, mode: 0o700 });
    }
    try { fs.chmodSync(SETTINGS_DIR, 0o700); } catch { /* best effort */ }
  }

  /** Atomic file write — megelőzi a corrupt adatvesztést, ha a folyamat
   *  leáll írás közben. Először .tmp fájlba ír, majd atomosan átnevezi.
   *  2026-12-17: a fájl 0600 móddal készül (csak tulajdonos olvashatja),
   *  hogy más helyi felhasználó/folyamat ne olvassa ki a kulcsokat. */
  function atomicWriteFile(filePath: string, content: string): void {
    const tmpPath = `${filePath}.tmp.${process.pid}`;
    fs.writeFileSync(tmpPath, content, { encoding: 'utf-8', mode: 0o600 });
    try { fs.chmodSync(tmpPath, 0o600); } catch { /* best effort */ }
    // fs.renameSync atomikus operáció ugyanazon a filesystemen belül
    fs.renameSync(tmpPath, filePath);
    try { fs.chmodSync(filePath, 0o600); } catch { /* best effort */ }
  }

  /** Save all AI settings to the config file */
  app.post("/api/save-ai-config", (req, res) => {
    try {
      ensureConfigDir();
      // HIBA JAVÍTÁS (2026-11-16, „újraindítés után nem a beállított modell
      // volt kiválasztva"): a kliens már 2026-11-04 óta KÜLDI a
      // modelPreferences mezőt (modellválasztó + éjjeli műszak + fallback +
      // forcedModel beállítások), de a szerver EDIG ELDOBTA — nem bontotta
      // ki és nem mentette. Ezért konténer/sandbox újraindulás után ezek a
      // beállítások mind elvesztek. MOSTANTÓL a modelPreferences is a
      // config/ai_config.json-be kerül, és a /api/load-ai-config visszadja.
      const { providerSettings, apiKeys, modelSettings, modelPreferences, selectedModelId, lastModels, deletedApiKeys } = req.body;
      // M24 (2026-12-02) KULCSMEGŐRZŐ VÉDELEM — gyökéroka bizonyítva élőben:
      // a preview-panelről betöltődő app (üres/friss localStorage) boot-kor
      // szinkronizálta a DEFAULT (kulcsok NÉLKÜLI) konfigját, és ezzel
      // FELÜLÍRTA a szerveren tárolt apiKeys-eket (2026-11-18 és 2026-12-02
      // 06:57 — utóbbi a merge után, a build idején történt meg). MOSTANTÓL:
      //  (a) ha a bejövő apiKeys ÜRES (nincs egyetlen nem-üres kulcs sem), de
      //      a tárolt konfigban VAN kulcs → a tárolt kulcsok megmaradnak;
      //  (b) ha a bejövő providerSettings-ben NINCS egyetlen localLLM* mező
      //      sem, de a tároltban van → a localLLM* mezők átemelődnek;
      //  (c) ha a bejövő modelSettings üres, de a tárolt nem → a tárolt
      //      modellbejegyzések (kedvencek/megjegyzések) megőrződnek.
      // A szándékos törlés (pl. kulcs törlése a UI-ban) NEM blokkolt: akkor a
      // payloadban a TÖBBI kulcs/localLLM mező jelen van, a védelem nem áll be.
      let stored: any = null;
      try {
        if (fs.existsSync(SETTINGS_FILE)) {
          stored = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
        }
      } catch { /* sérült tárolt fájl — nincs minta, sima mentés */ }
      // 2026-12-17: maszkolt kulcs (••••ab12) soha nem írhatja felül a valódi
      // kulcsot. Ha egy kliens a maszkolt load-ai-config választ küldi vissza
      // mentéskor, a maszkolt bejegyzéseket eldobjuk, és a wipe-védelem
      // alább a tárolt valódi kulcsokat őrzi meg.
      const apiKeysToSave: Record<string, string> = {};
      for (const [provider, value] of Object.entries(apiKeys || {})) {
        if (typeof value !== 'string') continue;
        const trimmed = value.trim();
        if (!trimmed || trimmed.length > 4096) continue;
        if (isMaskedKeyValue(trimmed)) {
          // Maszkolt vissza-küldés: a tárolt valódi kulcs marad érvényben,
          // vegyes (részben valódi) mentésnél sem törlődhet a kulcs.
          const storedValue = stored?.apiKeys?.[provider];
          if (typeof storedValue === 'string' && storedValue.trim()) {
            apiKeysToSave[provider] = storedValue;
          }
          continue;
        }
        apiKeysToSave[provider] = trimmed;
      }
      const incomingNonEmptyKeys = Object.values(apiKeysToSave)
        .filter((v: any) => typeof v === 'string' && v.trim().length > 0).length;
      if (incomingNonEmptyKeys === 0 && stored?.apiKeys) {
        const storedNonEmpty = Object.entries(stored.apiKeys as Record<string, string>)
          .filter(([, v]) => typeof v === 'string' && v.trim().length > 0);
        if (storedNonEmpty.length > 0) {
          console.log(`[save-ai-config] VÉDELEM: a kliens kulcsok nélkül mentett — ${storedNonEmpty.length} tárolt API-kulcs megőrizve (friss/üres böngésző wipe-blokkolva).`);
          for (const [k, v] of storedNonEmpty) apiKeysToSave[k] = v;
        }
      }
      // Szándékos kulcstörlés (UI Törlés gomb): a wipe-védelem után
      // alkalmazzuk, így az utolsó kulcs törlése is működik, miközben a
      // véletlen üres mentés továbbra sem töröl semmit.
      if (Array.isArray(deletedApiKeys)) {
        for (const p of deletedApiKeys) {
          if (typeof p === 'string' && p in apiKeysToSave) delete apiKeysToSave[p];
        }
      }
      const providerSettingsToSave: Record<string, any> = { ...(providerSettings || {}) };
      // 2026-12-17: kulcsmezők a providerSettings-ben sem tárolódnak nyíltan
      // a szerveren — a kulcsok egyetlen helye az apiKeys térkép. A helyi
      // LLM kulcsát átmentjük az apiKeys.localLLM alá, hogy ne vesszen el.
      for (const field of PROVIDER_SETTINGS_KEY_FIELDS) {
        const value = providerSettingsToSave[field];
        if (field === 'localLLMApiKey' && typeof value === 'string' && value.trim()
          && !isMaskedKeyValue(value) && !apiKeysToSave['localLLM']
          && !(Array.isArray(deletedApiKeys) && deletedApiKeys.includes('localLLM'))) {
          apiKeysToSave['localLLM'] = value.trim();
        }
        delete providerSettingsToSave[field];
      }
      const incomingHasLocalLLM = Object.keys(providerSettingsToSave)
        .some(k => k.startsWith('localLLM'));
      if (!incomingHasLocalLLM && stored?.providerSettings) {
        const storedLLMFields = Object.entries(stored.providerSettings as Record<string, any>)
          .filter(([k]) => k.startsWith('localLLM') && k !== 'localLLMApiKey');
        if (storedLLMFields.length > 0) {
          console.log(`[save-ai-config] VÉDELEM: a bejövő providerSettings localLLM* mezők nélkül — ${storedLLMFields.length} tárolt mező átemelve (localLLMUrl/localLLMType/...).`);
          for (const [k, v] of storedLLMFields) providerSettingsToSave[k] = v;
        }
      }
      // (c) ugyanez a modelSettings-re: üres bejövő (friss böngésző) vs. nem-üres
      // tárolt (128 modellbejegyzés: kedvencek, megjegyzések, chunk-beállítások) —
      // a 2026-12-02 07:07-i élő wiper-támadás pont ezt ürítette ki.
      const modelSettingsToSave: Record<string, any> = { ...(modelSettings || {}) };
      if (Object.keys(modelSettingsToSave).length === 0 && stored?.modelSettings) {
        const storedMsEntries = Object.entries(stored.modelSettings as Record<string, any>);
        if (storedMsEntries.length > 0) {
          console.log(`[save-ai-config] VÉDELEM: a bejövő modelSettings üres — ${storedMsEntries.length} tárolt modellbejegyzés megőrizve.`);
          for (const [k, v] of storedMsEntries) modelSettingsToSave[k] = v;
        }
      }
      const payload = {
        savedAt: new Date().toISOString(),
        providerSettings: providerSettingsToSave,
        apiKeys: apiKeysToSave,
        modelSettings: modelSettingsToSave,
        modelPreferences: modelPreferences || {},
        selectedModelId: selectedModelId || '',
        lastModels: lastModels || {}
      };
      // ATOMIC WRITE — megelőzi az adatvesztést, ha a szerver leáll írás közben
      atomicWriteFile(SETTINGS_FILE, JSON.stringify(payload, null, 2));
      res.setHeader('Cache-Control', 'no-store');
      res.json({ success: true });
    } catch (e: any) {
      console.error("Settings save error:", redactSecrets(e?.message || e));
      res.status(500).json({ success: false, error: redactSecrets(e?.message || 'Mentési hiba') });
    }
  });

  /** Load all AI settings from the config file */
  /** API-kulcs maszkolása a kliensnek visszaadott konfigban (pl. „••••ab12"). */
  function maskApiKey(value: unknown): string {
    const key = typeof value === 'string' ? value : '';
    if (!key) return '';
    if (key.length <= 8) return '••••';
    return `••••${key.slice(-4)}`;
  }

  app.get("/api/load-ai-config", (req, res) => {
    try {
      if (!fs.existsSync(SETTINGS_FILE)) {
        return res.json({ success: true, exists: false, data: null });
      }
      const raw = fs.readFileSync(SETTINGS_FILE, 'utf-8');
      const data = JSON.parse(raw);
      // BIZTONSÁG (2026-12-11, 1. biztonsági kör): a nyílt API-kulcsok
      // ALAPBÓL nem mennek vissza a kliensnek — csak maszkolva. A teljes
      // kulcsot kizárólag a hitelesített (session-cookie-s) same-origin
      // kliens kaphatja meg, explicit `?revealKeys=1` kéréssel (ezt a
      // loadFromBackend használja a helyi kulcstár visszaállításához).
      // 2026-12-17: a reveal-jelzés fejlécben utazik (x-sa-reveal-keys),
      // nem URL query-ben, hogy proxy/napló ne rögzítse. A query-alakot a
      // régi, cache-elt kliens miatt még elfogadjuk.
      const revealKeys = req.get('x-sa-reveal-keys') === '1' || req.query.revealKeys === '1';
      res.setHeader('Cache-Control', 'no-store');
      // 4. kör (3. rész): a nyílt kulcsok CSAK a helyi (loopback) kliensnek
      // adhatók vissza. A szerver beállítható hálózati interfészre is, ezért
      // LAN-ról jövő `?revealKeys=1` kérés nem kaphatja meg a kulcsokat.
      if (revealKeys) {
        const remoteAddr = String(req.socket?.remoteAddress || '').toLowerCase().replace(/^::ffff:/, '');
        const isLoopback = remoteAddr === '127.0.0.1' || remoteAddr === '::1';
        if (!isLoopback) {
          return res.status(403).json({
            success: false,
            message: 'A teljes API-kulcsok csak a helyi gépről kérhetők le.'
          });
        }
      }
      // Régi konfigfájlban a providerSettings még tartalmazhat nyílt
      // kulcsmezőket — válaszban ezeket mindig kivesszük (a kulcsok
      // egyetlen visszaadási útja a maszkolt/reveal apiKeys térkép).
      if (data && typeof data === 'object' && data.providerSettings && typeof data.providerSettings === 'object') {
        for (const field of PROVIDER_SETTINGS_KEY_FIELDS) delete data.providerSettings[field];
      }
      if (data && typeof data === 'object' && data.apiKeys && typeof data.apiKeys === 'object') {
        if (!revealKeys) {
          const masked: Record<string, string> = {};
          for (const [provider, value] of Object.entries(data.apiKeys as Record<string, unknown>)) {
            masked[provider] = maskApiKey(value);
          }
          data.apiKeys = masked;
          data.apiKeysMasked = true;
        }
      }
      res.json({ success: true, exists: true, data });
    } catch (e: any) {
      console.error("Settings load error:", redactSecrets(e?.message || e));
      // Ha a fájl corrupt, ne omoljon össze a szerver — adjon vissza null-t
      // és a felhasználó újra megadhatja az adatokat
      res.json({ success: true, exists: false, data: null, error: redactSecrets(e?.message || 'Betöltési hiba') });
    }
  });

  // ZIP export API
  app.get("/api/export-zip", async (req, res) => {
    try {
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename=project-export.zip');

      const archive = archiver('zip', {
        zlib: { level: 9 } // Maximum compression
      });

      archive.on('error', (err) => {
        console.error("Archive error:", err);
        // Ne dobjunk, csak logolunk — a response már stream-el
        try { res.status(500).send("Export failed"); } catch {}
      });

      archive.pipe(res);

      // BIZTONSÁG (2026-12-17, kulcsszivárgási kör): korábban a ZIP a teljes
      // projektmappát csomagolta, benne a config/ mappával és az
      // ai_config.json-nal (nyílt API-kulcsokkal). Mostantól fájlonként
      // járjuk be a fát: érzékeny útvonal (config/, .env*, mentések,
      // naplók, kulcsfájlok) soha nem kerül be, symlinket nem követünk,
      // a szövegfájlok tartalmát pedig kulcs-redaktálással tesszük be,
      // hogy egy forrásba véletlenül bemásolt kulcs se szivárogjon ki.
      const rootDir = APP_ROOT;
      const TEXT_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.cjs', '.mjs', '.json', '.css', '.html', '.md', '.py', '.txt', '.yml', '.yaml', '.toml', '.ps1', '.cs', '.prisma']);
      const addToArchive = (fullPath: string, archiveName: string, relForCheck: string) => {
        const ext = path.extname(fullPath).toLowerCase();
        if (TEXT_EXTENSIONS.has(ext) || path.basename(fullPath) === 'Caddyfile') {
          const content = fs.readFileSync(fullPath, 'utf-8');
          archive.append(redactSecrets(content), { name: archiveName });
        } else {
          archive.file(fullPath, { name: archiveName });
        }
        void relForCheck;
      };
      const walkForZip = (dir: string, relBase: string) => {
        let entries: fs.Dirent[] = [];
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const entry of entries) {
          const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
          if (entry.isSymbolicLink()) continue;
          if (isSensitiveExportPath(entry.isDirectory() ? `${relPath}/x` : relPath)) continue;
          if (entry.name === 'nextjs-integration') continue;
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walkForZip(fullPath, relPath);
          } else if (entry.isFile()) {
            try { addToArchive(fullPath, `storyalive/${relPath}`, relPath); } catch { /* olvashatatlan fájl kihagyása */ }
          }
        }
      };
      walkForZip(rootDir, '');

      // HIBA JAVÍTÁS (2026-10-29): Next.js wrapper fájlok hozzáadása a ZIP-hez.
      // A korábbi export csak a storyalive/ mappát tartalmazta, nem a Next.js
      // wrapper fájlokat (page.tsx, next.config.ts, Caddyfile, stb.).
      // Windows: a Next.js wrapper egy Linux-specifikus sandbox-setup része.
      // Ha a szerver Windows, ezek nem léteznek — skipeljük.
      const nextjsBase = process.platform === 'linux' ? '/home/z/my-project' : null;
      const nextjsFiles = [
        'next.config.ts', 'Caddyfile', 'start-servers.py', 'package.json',
        'src/app/page.tsx', 'src/app/layout.tsx', 'src/app/globals.css',
        'src/app/api/route.ts', 'src/app/api/sa/route.ts',
      ];
      for (const relPath of nextjsFiles) {
        if (!nextjsBase) break; // Windows — skip
        const fullPath = path.join(nextjsBase, relPath);
        try {
          if (fs.existsSync(fullPath) && !isSensitiveExportPath(relPath)) {
            archive.append(redactSecrets(fs.readFileSync(fullPath, 'utf-8')), { name: `nextjs-wrapper/${relPath}` });
          }
        } catch { /* skip */ }
      }

      // README frissítése
      const readmeContent = `# Story Alive — Projekt Export

## Telepítés és Futtatás

1. Csomagold ki a ZIP fájlt.
2. storyalive/ mappa: cd storyalive && bun install && bun run build
3. nextjs-wrapper/ fájlok másolása a /home/z/my-project/ mappába.
4. cd /home/z/my-project && bun install
5. python3 /home/z/my-project/start-servers.py restart

## Projekt Struktúra
- storyalive/: Story Alive app (Vite + Express, port 3001)
- nextjs-wrapper/: Next.js wrapper fájlok (port 3000)
  - next.config.ts: rewrites /assets/* → SA
  - Caddyfile: gateway (port 81)
  - start-servers.py: daemonizáció
  - src/app/page.tsx: iframe
  - src/app/api/sa/route.ts: SA szerver indítás

## Függőségek
- Story Alive: react, express, vite, @google/genai, @heyputer/puter.js, tailwindcss
- Next.js: next 16, react, tailwindcss, prisma, zustand, framer-motion
`;
      archive.append(readmeContent, { name: 'README.md' });

      await archive.finalize();
    } catch (error: any) {
      console.error("Export error:", redactSecrets(error?.message || error));
      try { res.status(500).send("Export failed"); } catch {}
    }
  });

  // ─── Source TXT Export API ────────────────────────────────────────────
  // HIBA JAVÍTÁS (2026-10-29): A kliensoldali exportAppToTextFile nem tudta
  // beolvasni a fájlokat (a Vite/Express production szerver csak a dist/
  // mappát szolgálja ki, nem a .ts/.tsx fájlokat). Ez a szerveroldali
  // végpont a fájlrendszerből olvassa az ÖSSZES fájlt és egyetlen TXT
  // fájlként adja vissza, elérési utakkal és fejlécekkel.
  app.get("/api/export-txt", async (req, res) => {
    try {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="StoryAlive_Source_${new Date().toISOString().slice(0, 10)}.txt"`);

      const parts: string[] = [];
      const separator = '='.repeat(80);

      // Header
      parts.push(separator);
      parts.push('STORY ALIVE AI STUDIO — TELJES FORRÁSKÓD EXPORT (TXT)');
      parts.push(separator);
      parts.push(`Export dátum: ${new Date().toISOString()}`);
      parts.push(`Verzió: Task ID 1-39 javítások`);
      parts.push('');
      parts.push('Ez a fájl az alkalmazás ÖSSZES forrásfájlját tartalmazza,');
      parts.push('elérési utakkal és fejlécekkel. Egy másik modell ebből');
      parts.push('a fájlból újraépítheti az alkalmazást.');
      parts.push('');
      parts.push('A fájlok a "=== FÁJL: <elérési út> ===" jelölővel vannak szeparálva.');
      parts.push('');

      // Függőségek
      parts.push(separator);
      parts.push('FÜGGŐSÉGEK (package.json)');
      parts.push(separator);
      try {
        const pkg = fs.readFileSync(path.join(APP_ROOT, 'package.json'), 'utf-8');
        parts.push(redactSecrets(pkg));
      } catch { parts.push('[package.json nem olvasható]'); }
      parts.push('');

      // TypeScript config
      parts.push(separator);
      parts.push('TYPESCRIPT CONFIG (tsconfig.json)');
      parts.push(separator);
      try {
        const tsconfig = fs.readFileSync(path.join(APP_ROOT, 'tsconfig.json'), 'utf-8');
        parts.push(redactSecrets(tsconfig));
      } catch { parts.push('[tsconfig.json nem olvasható]'); }
      parts.push('');

      // Vite config
      parts.push(separator);
      parts.push('VITE CONFIG (vite.config.ts)');
      parts.push(separator);
      try {
        const viteConfig = fs.readFileSync(path.join(APP_ROOT, 'vite.config.ts'), 'utf-8');
        parts.push(redactSecrets(viteConfig));
      } catch { parts.push('[vite.config.ts nem olvasható]'); }
      parts.push('');

      // Next.js wrapper fájlok
      const nextjsBase = process.platform === 'linux' ? '/home/z/my-project' : null;
      const nextjsFiles = [
        'next.config.ts',
        'Caddyfile',
        'start-servers.py',
        'package.json',
        'src/app/page.tsx',
        'src/app/layout.tsx',
        'src/app/globals.css',
        'src/app/api/route.ts',
        'src/app/api/sa/route.ts',
      ];

      parts.push(separator);
      parts.push('NEXT.JES WRAPPER FÁJLOK');
      parts.push(separator);
      parts.push('');
      for (const relPath of nextjsFiles) {
        if (!nextjsBase) break; // Windows — skip
        const fullPath = path.join(nextjsBase, relPath);
        try {
          const content = fs.readFileSync(fullPath, 'utf-8');
          parts.push(separator);
          parts.push(`=== FÁJL: /home/z/my-project/${relPath} ===`);
          parts.push(separator);
          parts.push(redactSecrets(content));
          parts.push('');
        } catch { /* fájl nem létezik, átugorjuk */ }
      }

      // Story Alive forrásfájlok
      parts.push(separator);
      parts.push('STORY ALIVE FORRÁSFÁJLOK');
      parts.push(separator);
      parts.push('');

      const rootDir = APP_ROOT;
      const excludedDirs = new Set(['node_modules', 'dist', '.git', '.next', 'nextjs-integration', 'config', 'public']);
      const sourceExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.cjs', '.json', '.css', '.html', '.md', '.py']);

      function collectFiles(dir: string, basePath: string): string[] {
        const result: string[] = [];
        try {
          const entries = fs.readdirSync(dir, { withFileTypes: true });
          for (const entry of entries) {
            if (excludedDirs.has(entry.name)) continue;
            if (entry.name.startsWith('.')) continue;
            if (entry.isSymbolicLink()) continue;
            const fullPath = path.join(dir, entry.name);
            const relPath = basePath ? `${basePath}/${entry.name}` : entry.name;
            // 2026-12-17: mentés/backup/kulcsfájl a TXT-exportba sem kerülhet.
            if (isSensitiveExportPath(entry.isDirectory() ? `${relPath}/x` : relPath)) continue;
            if (entry.isDirectory()) {
              result.push(...collectFiles(fullPath, relPath));
            } else if (entry.isFile()) {
              const ext = path.extname(entry.name).toLowerCase();
              if (sourceExtensions.has(ext)) {
                result.push(relPath);
              }
            }
          }
        } catch { /* skip */ }
        return result;
      }

      const allFiles = collectFiles(rootDir, '').sort();

      // File index
      parts.push(separator);
      parts.push('FÁJL INDEX');
      parts.push(separator);
      allFiles.forEach((f, i) => {
        parts.push(`  ${String(i + 1).padStart(3)}. ${f}`);
      });
      parts.push('');
      parts.push(`Összesen: ${allFiles.length} fájl`);
      parts.push('');

      // File contents
      for (const relPath of allFiles) {
        const fullPath = path.join(rootDir, relPath);
        try {
          const content = fs.readFileSync(fullPath, 'utf-8');
          parts.push(separator);
          parts.push(`=== FÁJL: /home/z/my-project/storyalive/${relPath} ===`);
          parts.push(separator);
          parts.push(redactSecrets(content));
          parts.push('');
        } catch { /* skip */ }
      }

      // Újraépítési instrukciók
      parts.push(separator);
      parts.push('ÚJRAÉPÍTÉSI INSTRUKCIÓK');
      parts.push(separator);
      parts.push('');
      parts.push('1. Telepítés: cd /home/z/my-project/storyalive && bun install');
      parts.push('2. Build: cd /home/z/my-project/storyalive && bun run build');
      parts.push('3. Next.js: cd /home/z/my-project && bun install');
      parts.push('4. Szerverek: python3 /home/z/my-project/start-servers.py restart');
      parts.push('5. Ellenőrzés: curl -s http://localhost:81/ | grep -oE "index-.*\\.js"');
      parts.push('');

      // Footer
      parts.push(separator);
      parts.push('EXPORT VÉGE');
      parts.push(separator);

      const fullText = redactSecrets(parts.join('\n'));
      res.send(fullText);
    } catch (error: any) {
      console.error("TXT export error:", redactSecrets(error?.message || error));
      try { res.status(500).send("Export failed"); } catch {}
    }
  });

  // ─── Source File Listing API ──────────────────────────────────────────
  // Returns a JSON array of all source files (ts, tsx, js, jsx, json, css, html, md)
  // excluding node_modules, dist, backup_restore, .directories, etc.
  const EXCLUDED_DIRS = new Set([
    'node_modules', 'dist', 'backup_restore', 'temp_docx',
    '.agent', '.kilo', '.kilocode', '.superdesign', 'migrated_prompt_history',
    'public', 'config', '_archive',  // _archive: nagy generált fájloknak
  ]);
  const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.cjs', '.json', '.css', '.html', '.md']);

  function listSourceFilesRecursive(dir: string, basePath: string = ''): string[] {
    const result: string[] = [];
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (EXCLUDED_DIRS.has(entry.name)) continue;
        if (entry.name.startsWith('.')) continue;
        if (entry.isSymbolicLink()) continue;
        const fullPath = path.join(dir, entry.name);
        const relativePath = basePath ? `${basePath}/${entry.name}` : `/${entry.name}`;
        if (isSensitiveExportPath(relativePath.replace(/^\//, ''))) continue;
        if (entry.isDirectory()) {
          result.push(...listSourceFilesRecursive(fullPath, relativePath));
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (SOURCE_EXTENSIONS.has(ext)) {
            result.push(relativePath);
          }
        }
      }
    } catch { /* skip unreadable dirs */ }
    return result;
  }

  app.get("/api/list-source-files", (req, res) => {
    try {
      const rootDir = APP_ROOT;
      const files = listSourceFilesRecursive(rootDir);
      files.sort();
      res.json({ success: true, files });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // ─── FIX R1: Szerver-oldali projekt persistencia ──────────────────────
  // A projekt tartalom (current_project) eddig KIZÁRÓLAG a böngésző IndexedDB-jében
  // volt. Ha az IndexedDB törlődik (clear site data, browser refresh, disk cleanup),
  // a projekt véglegesen elveszett. Most a szerverre is mentünk — így ha a böngésző
  // adatok elvesznek, a szerverről vissza lehet állítani.
  //
  // A projektek a config/projects/ könyvtárba kerülnek, projekt ID-nként egy fájlba.
  // Atomic write-ot használunk (tmp fájl + átnevezés), hogy sose sérüljön meg a fájl.

  const PROJECTS_DIR = path.join(DATA_ROOT, 'config', 'projects');

  function ensureProjectsDir() {
    if (!fs.existsSync(PROJECTS_DIR)) {
      fs.mkdirSync(PROJECTS_DIR, { recursive: true, mode: 0o700 });
    }
    try { fs.chmodSync(PROJECTS_DIR, 0o700); } catch { /* best effort */ }
  }

  /** Projekt mentése a szerverre (atomic write). */
  app.post("/api/save-project", (req, res) => {
    try {
      ensureProjectsDir();
      const { project } = req.body;
      if (!project?.id) {
        return res.status(400).json({ success: false, error: 'Hiányzik a projekt ID' });
      }
      // Biztonsági ellenőrzés: a fájl név csak a projekt ID-ből álljon
      const safeId = String(project.id).replace(/[^a-zA-Z0-9_-]/g, '_');
      const filePath = path.join(PROJECTS_DIR, `${safeId}.json`);
      atomicWriteFile(filePath, JSON.stringify(project, null, 2));
      res.json({ success: true });
    } catch (e: any) {
      console.error("Project save error:", e);
      res.status(500).json({ success: false, error: e.message });
    }
  });

  /** Projekt betöltése a szerverről ID alapján. */
  app.get("/api/load-project/:id", (req, res) => {
    try {
      const safeId = String(req.params.id).replace(/[^a-zA-Z0-9_-]/g, '_');
      const filePath = path.join(PROJECTS_DIR, `${safeId}.json`);
      if (!fs.existsSync(filePath)) {
        return res.json({ success: true, exists: false, project: null });
      }
      const raw = fs.readFileSync(filePath, 'utf-8');
      const project = JSON.parse(raw);
      res.json({ success: true, exists: true, project });
    } catch (e: any) {
      console.error("Project load error:", e);
      // Corrupt fájl esetén ne omoljon össze — adjon vissza null-t
      res.json({ success: true, exists: false, project: null, error: e.message });
    }
  });

  /** Összes elérhető projekt listázása (csak metaadatok, tartalom nélkül). */
  app.get("/api/list-projects", (req, res) => {
    try {
      ensureProjectsDir();
      const files = fs.readdirSync(PROJECTS_DIR).filter(f => f.endsWith('.json'));
      const projects = files.map(f => {
        try {
          const raw = fs.readFileSync(path.join(PROJECTS_DIR, f), 'utf-8');
          const p = JSON.parse(raw);
          return {
            id: p.id,
            title: p.title || 'Névtelen',
            author: p.author || '',
            lastModified: p.lastModified || 0,
            size: raw.length,
            contentLength: (p.content || '').length
          };
        } catch {
          return null;
        }
      }).filter(Boolean);
      projects.sort((a: any, b: any) => (b.lastModified || 0) - (a.lastModified || 0));
      res.json({ success: true, projects });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  /** Projekt törlése a szerverről. */
  app.delete("/api/delete-project/:id", (req, res) => {
    try {
      const safeId = String(req.params.id).replace(/[^a-zA-Z0-9_-]/g, '_');
      const filePath = path.join(PROJECTS_DIR, `${safeId}.json`);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // ─── LOCAL LLM PROXY ──────────────────────────────────────────────────
  // HIBA JAVÍTÁS (2026-10-03): A preview link HTTPS-en fut, de a lokális
  // LLM szerverek (Ollama, LM Studio, GPT4All) HTTP-en futnak a felhasználó
  // gépén. A böngésző biztonsági okokból blokkolja az HTTPS→HTTP kéréseket
  // (Mixed Content). Ez a proxy megoldja a problémát:
  //
  // 1. A böngésző HTTPS-en hívja a proxyt (ugyanaz origin, nincs Mixed Content)
  // 2. A proxy a szerverről (Node.js) hívja a célpontot — nincs Mixed Content
  //    korlátozás a szerver oldalon
  // 3. A választ visszaadja a böngészőnek
  //
  // Ez MŰKÖDIK akkor is, ha a szerver távoli (preview link), MERT a proxy
  // továbbítja a kérést a felhasználó által megadott URL-re. Ha a felhasználó
  // ngrok/cloudflare tunnel-t használ, a proxy eléri azt. Ha a felhasználó
  // localhost-ot ad meg, a proxy megpróbálja elérni a SAJÁT localhost-ját
  // (ami a szerver konténerben van, nem a felhasználó gépén) — ez nem fog
  // működni, de a hibaüzenet egyértelmű lesz.
  //
  // BIZTONSÁG: a proxy csak http:// és https:// URL-eket fogad, és csak
  // a lokális LLM végpontokat (models, tags, chat/completions) engedélyezi.

  // ─── M19: LOKÁLIS LLM STOP-VÉGPONT ─────────────────────────────────────
  // A Bun + Express nem észleli a kliens-kapcsolat bontását (élő teszt:
  // req close a testörzs után elsül, res/socket close SOHA, readyState
  // 'open' marad) — ezért a proxy-n átvonuló generálás megszakításához a
  // kliens KÜLÖN stop-kérést küld (genId), amire a szerver az upstream
  // fetchet abortálja. Így a Stop gomb proxyn át is azonnal leállítja a
  // helyi modellt (a felhasználó „fogja a gépet" panaszának javítása).
  const localLLMGenerations = new Map<string, AbortController>();
  const localLLMServerProcesses = new Map<string, any>();

  // Kiszolgálóindítás kizárólag helyi StoryAlive-példányból kérhető. A szerver
  // hálózati interfészen is figyel, ezért ez a kapu loopback címet és helyi
  // Origin-t is megkövetel. A parancsok fix allowlistből jönnek; a kliens
  // nem küldhet tetszőleges futtatható fájlt vagy argumentumot.
  const isLoopbackHost = (host: string) => {
    const normalized = host.toLowerCase().replace(/^\[|\]$/g, '');
    return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1';
  };
  const isLocalBrowserRequest = (req: any) => {
    const remote = String(req.socket?.remoteAddress || '').toLowerCase().replace(/^::ffff:/, '');
    if (remote !== '::1' && remote !== '127.0.0.1') return false;
    try {
      const origin = new URL(String(req.headers.origin || ''));
      return isLoopbackHost(origin.hostname);
    } catch { return false; }
  };

  app.post("/api/local-llm/start", async (req, res) => {
    if (!isLocalBrowserRequest(req)) {
      return res.status(403).json({ success: false, message: 'A helyi kiszolgáló indítása csak a gépen megnyitott StoryAlive-ból engedélyezett.' });
    }

    const type = String(req.body?.type || '');
    const rawUrl = String(req.body?.url || '');
    if (type !== 'lmstudio' && type !== 'ollama') {
      return res.status(400).json({ success: false, message: 'Automatikus indítás jelenleg csak LM Studio és Ollama esetén érhető el. A többi szolgáltatást a saját alkalmazásából kell elindítani.' });
    }

    let target: URL;
    try { target = new URL(rawUrl); } catch {
      return res.status(400).json({ success: false, message: 'A helyi kiszolgáló címe érvénytelen.' });
    }
    if (target.protocol !== 'http:' || !isLoopbackHost(target.hostname) || target.username || target.password) {
      return res.status(400).json({ success: false, message: 'Automatikus indításhoz a kiszolgáló címe ezen a gépen futó localhost cím legyen.' });
    }

    const defaultPort = type === 'lmstudio' ? 1234 : 11434;
    const port = target.port ? Number(target.port) : defaultPort;
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return res.status(400).json({ success: false, message: 'A kiszolgáló portja érvénytelen.' });
    }
    if (type === 'ollama' && port !== 11434) {
      return res.status(400).json({ success: false, message: 'Az Ollama automatikus indítása az alapértelmezett 11434-es portot támogatja. A megadott URL portja ettől eltér.' });
    }

    const basePath = target.pathname.replace(/\/+$/, '').replace(/\/v1$/i, '');
    const probeUrl = type === 'ollama'
      ? `${target.origin}${basePath}/api/tags`
      : `${target.origin}${basePath}/v1/models`;
    try {
      const response = await fetch(probeUrl, { signal: AbortSignal.timeout(1200) });
      if (response.ok) {
        return res.json({ success: true, alreadyRunning: true, message: `${type === 'lmstudio' ? 'LM Studio' : 'Ollama'} kiszolgáló már fut a ${port}-es porton.` });
      }
    } catch { /* nem fut — próbáljuk elindítani */ }

    const processKey = `${type}:${port}`;
    const existing = localLLMServerProcesses.get(processKey);
    if (existing && existing.exitCode === null) {
      return res.json({ success: true, alreadyRunning: false, message: 'A kiszolgáló indítása már folyamatban van.' });
    }

    const command = type === 'lmstudio' ? 'lms' : 'ollama';
    const args = type === 'lmstudio'
      ? ['server', 'start', '--port', String(port), '--bind', '127.0.0.1']
      : ['serve'];
    try {
      const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true, shell: false });
      await new Promise<void>((resolve, reject) => {
        child.once('spawn', () => resolve());
        child.once('error', reject);
      });
      localLLMServerProcesses.set(processKey, child);
      child.once('exit', () => {
        if (localLLMServerProcesses.get(processKey) === child) localLLMServerProcesses.delete(processKey);
      });
      child.unref();
      return res.json({
        success: true,
        alreadyRunning: false,
        message: `${type === 'lmstudio' ? 'LM Studio' : 'Ollama'} indítási kérése elküldve a ${port}-es helyi portra. Ha a modell nem jelenik meg, töltsd be a modellt a kiszolgáló alkalmazásában, majd frissítsd a listát.`
      });
    } catch (error: any) {
      const detail = error?.code === 'ENOENT'
        ? `A(z) ${command} indítóprogram nem található a gépen. Nyisd meg a ${type === 'lmstudio' ? 'LM Studio Developer' : 'Ollama'} alkalmazást, vagy telepítsd/állítsd be annak parancssori indítóját.`
        : `A kiszolgáló indítása nem sikerült: ${error?.message || String(error)}`;
      return res.status(500).json({ success: false, message: detail });
    }
  });

  app.all("/api/local-llm/stop", (req, res) => {
    const genId = String(req.query.genId || req.body?.genId || '');
    const controller = genId ? localLLMGenerations.get(genId) : undefined;
    if (controller) {
      localLLMGenerations.delete(genId);
      try { controller.abort(); } catch { /* már abortált */ }
      console.log(`[LocalLLM Proxy] ✂ STOP kérés — generálás megszakítva (genId=${genId})`);
      res.json({ stopped: true });
    } else {
      res.json({ stopped: false, note: 'nincs ilyen élő generálás (már befejeződött?)' });
    }
  });

  app.post("/api/local-llm/proxy", async (req, res) => {
    const genId = `gen-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const upstreamController = new AbortController();
    localLLMGenerations.set(genId, upstreamController);
    const cleanupGen = () => { localLLMGenerations.delete(genId); };

    try {
      const { targetUrl, method, body, headers } = req.body || {};

      if (!targetUrl || typeof targetUrl !== 'string') {
        return res.status(400).json({ error: "Hiányzó vagy érvénytelen targetUrl" });
      }

      // BIZTONSÁG: csak http/https URL-eket engedélyezünk
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(targetUrl);
      } catch {
        return res.status(400).json({ error: 'Érvénytelen URL.' });
      }
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        return res.status(400).json({ error: `Nem támogatott protokoll: ${parsedUrl.protocol}` });
      }

      // BIZTONSÁG (2026-12-11, 1. biztonsági kör): a helyi LLM proxy csak
      // loopback célra mehet. Korábban BÁRMELY host elérhető volt (SSRF),
      // és a kliens Authorization fejléce is továbbítódott oda. Távoli
      // (pl. ngrok) végponthoz explicit, tudatos kapcsoló kell.
      const targetHost = parsedUrl.hostname.toLowerCase().replace(/^\[|\]$/g, '');
      const isLoopbackTarget =
        targetHost === 'localhost' ||
        targetHost === '127.0.0.1' ||
        targetHost === '::1' ||
        targetHost === '0:0:0:0:0:0:0:1';
      if (!isLoopbackTarget && process.env.SA_LLM_PROXY_ALLOW_REMOTE !== '1') {
        return res.status(403).json({
          error: `A helyi LLM proxy csak loopback (localhost / 127.0.0.1 / ::1) célt engedélyez: ${targetHost}. Távoli végponthoz indítsd a szervert SA_LLM_PROXY_ALLOW_REMOTE=1 környezeti változóval.`
        });
      }

      // BIZTONSÁG: csak a lokális LLM végpontokat engedélyezzük
      const pathname = parsedUrl.pathname.toLowerCase();
      const isAllowedPath =
        pathname.endsWith('/api/tags') ||
        pathname.endsWith('/v1/models') ||
        pathname.endsWith('/models') ||
        pathname.endsWith('/v1/chat/completions') ||
        pathname.endsWith('/chat/completions') ||
        pathname.endsWith('/v1/images/generations') ||
        pathname.endsWith('/images/generations') ||
        pathname.endsWith('/v1/embeddings') ||
        pathname.endsWith('/embeddings');
      if (!isAllowedPath) {
        return res.status(403).json({ error: `Nem engedélyezett végpont: ${pathname}. A proxy csak lokális LLM API végpontokat támogat.` });
      }

      // Forward the request
      const fetchMethod = (method || 'GET').toUpperCase();
      const fetchHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(headers || {})
      };
      // 2026-12-17: Authorization fejléc URL query-ben (?auth=) TILOS —
      // az URL naplókba és előzményekbe kerül. A kliens a kérés törzsében
      // (headers mező) küldi a helyi LLM kulcsát, az továbbra is működik.
      // Csak ismert, ártalmatlan fejléceket továbbítunk a loopback célra.
      for (const name of Object.keys(fetchHeaders)) {
        if (!['content-type', 'authorization', 'accept'].includes(name.toLowerCase())) {
          delete fetchHeaders[name];
        }
      }

      // M19 (2026-11-14): timeout a KLIENS ÁLTAL kért érték (timeoutMs).
      // Korábban FIX 15 mp volt — egy lokális modell generálása (perc!)
      // sosem fejeződött be proxyn keresztül: minden 15 mp után elhalt.
      // GET (modelllista) maradhat rövid; POST chat/completions hosszú
      // (kliens localLLMResponseTimeout alapján, alap 300 mp, max 1 óra).
      const clientTimeoutMs = Number((req.body || {}).timeoutMs);
      const isChatPath = /chat\/completions$/i.test(parsedUrl.pathname);
      const timeoutMs = (Number.isFinite(clientTimeoutMs) && clientTimeoutMs >= 1000)
        ? Math.min(clientTimeoutMs + 10000, 3600000)  // +10 mp ráhagyás a stream lezárásra
        : (isChatPath ? 300000 : 15000);

      // M19: HA A KLIENS MEGSZAKÍTJA (Stop gomb), a szerver AZONNAL bontsa
      // az upstream kapcsolatot — különben a helyi modell tovább generált
      // a háttérben és „kegyetlenül fogta a gépet" (a felhasználó pontosan
      // ezt jelezte).
      // KÉT mechanizmus, mert a Bun + Express a bontást NEM észleli megbízhatóan:
      //   (1) res.on('close') + writableEnded — Node alatti normál út;
      //       Bun alatt nem sül el (élő teszt: soha nem tünt), de nem árt.
      //   (2) DEDIKÁLT STOP-VÉGPONT — a kliens az X-Gen-Id fejléccel azonosított
      //       generálást /api/local-llm/stop?genId=...-al lelövi. Ez MINDIG
      //       működik (Bun-kompatibilis), a kliens minden ágon elküldi.
      const upstreamController = localLLMGenerations.get(genId)!;
      let clientGone = false;
      res.on('close', () => {
        if (!res.writableEnded) {
          clientGone = true;
          try { upstreamController.abort(); } catch { /* már abortált */ }
          cleanupGen();
        }
      });

      const fetchOptions: any = {
        method: fetchMethod,
        headers: fetchHeaders,
        signal: upstreamController.signal
      };
      // Timeout a signal és a korlát szerint — AbortSignal.any az abortálhatóság
      // megtartásával adja hozzá az időkorlátot.
      // M21 (2026-11-15): a timeoutMs a KAPCSOLATFELÉPÍTÉSRE + első fejlécre
      // hat (fetch). A STREAM-átvitelt NEM vágja el: mivel a fetch() signalja
      // a body-olvasásra is hatna, stream-út esetén az IDŐKORLÁTOS signalt
      // leválasztjuk a body-olvasásról, és INAKTIVITÁSI órát használunk
      // (chunkonként újrainduló timeoutMs) — pontosan a kliens oldali M21
      // logika szerveroldali párja. Gyökérok: a felhasználó lassú helyi
      // modellje aktívan streamelt (napló: 1184/1641 karakter), de a fix
      // összidő-korlát a 300. mp-ben levágta → a generálás elveszett.
      const isStreamLikely = /chat\/completions$/i.test(parsedUrl.pathname);
      try {
        const timeoutSignal = AbortSignal.timeout(timeoutMs);
        fetchOptions.signal = ((AbortSignal as any).any)
          ? (AbortSignal as any).any([upstreamController.signal, timeoutSignal])
          : timeoutSignal;
      } catch {
        fetchOptions.signal = upstreamController.signal;
      }
      if (fetchMethod !== 'GET' && fetchMethod !== 'HEAD' && body) {
        fetchOptions.body = typeof body === 'string' ? body : JSON.stringify(body);
      }

      console.log(`[LocalLLM Proxy] ${fetchMethod} ${parsedUrl.origin}${parsedUrl.pathname} (timeout ${timeoutMs}ms)`);
      const response = await fetch(targetUrl, fetchOptions);

      // M19: STREAMING áteresztés — ha az upstream SSE-t (text/event-stream)
      // küld, a chunkokat VALÓS IDŐBEN továbbítjuk a kliensnek. Így (1) a
      // kliens azonnal megszakíthat, (2) a kliens oldali stream-olvasó
      // megkapja a részeredményt megszakítás esetén is.
      // A kliens az X-Gen-Id fejlécből kapja meg a generálás azonosítóját,
      // amellyel a /api/local-llm/stop végponton le tudja lőni az upstreamot
      // (a Bun nem észleli a kapcsolatbontást — lásd fent).
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('text/event-stream') && response.body) {
        res.status(response.status);
        res.set('Content-Type', contentType);
        res.set('Cache-Control', 'no-cache');
        res.set('Connection', 'keep-alive');
        res.set('X-Gen-Id', genId);
        res.flushHeaders?.();
        const reader = (response.body as any).getReader
          ? (response.body as any).getReader()
          : null;
        if (reader) {
          try {
            // M21 (2026-11-15): INAKTIVITÁSI ÓRA a stream-átvitelhez. A fetch()
            // signalja (AbortSignal.any: stop + időkorlát) a body-olvasásra IS
            // hatna — ez vágta le a lassú, de aktív helyi modell streamjét a
            // 300. másodpercnél (a felhasználó naplója: 1184/1641 karakter
            // veszett el). MOST: a reader.read() Promise-versenyt fut a
            // stop-signallal és az inaktivitási órával; minden chunk újraindítja
            // az órát. Stop (kliens bontás / stop-végpont) AZONNALIL leállít.
            const idleMs = timeoutMs; // ugyanaz a korlát inaktivitásra
            let idleTimer: ReturnType<typeof setTimeout> | null = null;
            const idleCtrl = new AbortController();
            const armIdle = () => {
              if (idleTimer) clearTimeout(idleTimer);
              idleTimer = setTimeout(() => {
                try { idleCtrl.abort(new Error('IDLE_TIMEOUT')); } catch { /* már abortált */ }
              }, idleMs);
            };
            const disarmIdle = () => { if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; } };
            const stopOrIdlePromise = new Promise<never>((_, reject) => {
              const onAbort = () => reject(new Error('UPSTREAM_ABORTED'));
              if (upstreamController.signal.aborted || idleCtrl.signal.aborted) { onAbort(); return; }
              upstreamController.signal.addEventListener('abort', onAbort, { once: true });
              idleCtrl.signal.addEventListener('abort', onAbort, { once: true });
            });
            armIdle();
            while (true) {
              if (clientGone) break;
              const { done, value } = await Promise.race([reader.read(), stopOrIdlePromise]);
              if (done) break;
              armIdle(); // chunk érkezett → óra újraindul
              if (!clientGone && !res.destroyed) {
                res.write(Buffer.from(value));
                (res as any).flush?.();
              }
            }
            disarmIdle();
          } catch (streamErr: any) {
            // Upstream abort (kliens megszakította) — normál lezárás
            if (!clientGone) console.warn(`[LocalLLM Proxy] Stream hiba: ${streamErr?.message || streamErr}`);
          } finally {
            try { reader.cancel?.(); } catch { /* már lezárva */ }
            cleanupGen();
            if (!res.destroyed) res.end();
          }
        } else {
          // Nincs reader (Node fetch polifill-szint) — bufferált átadás
          const text = await response.text();
          if (!clientGone) res.status(response.status).set('Content-Type', contentType).set('X-Gen-Id', genId).send(text);
        }
        return;
      }

      // Nem-stream válasz — JSON-ként ha lehet, különben szövegként
      const statusCode = response.status;
      if (contentType.includes('application/json')) {
        const data = await response.json();
        if (!clientGone) res.set('X-Gen-Id', genId).status(statusCode).json(data);
      } else {
        const text = await response.text();
        if (!clientGone) res.set('X-Gen-Id', genId).status(statusCode).set('Content-Type', contentType || 'text/plain').send(text);
      }
      cleanupGen();
    } catch (e: any) {
      cleanupGen();
      console.error(`[LocalLLM Proxy] Hiba: ${redactSecrets(e?.message || e)}`);
      // Egyértelmű hibaüzenet — segít a felhasználónak diagnosztizálni
      const errMsg = e?.cause?.code || e?.code || e?.message || String(e);
      let helpfulMsg = errMsg;
      if (errMsg.includes('ECONNREFUSED') || errMsg.includes('fetch failed')) {
        helpfulMsg = `Nem sikerült csatlakozni a célponthoz. Ha a preview linket használod, a lokális LLM szervered a te gépeden fut, de a szerver távoli. Megoldás: 1) Használj ngrok/cloudflare tunnel-t a lokális LLM szerveredhez (pl. \`ngrok http 11434\`), és add meg az ngrok URL-t a Beállításokban. 2) VAGY futtasd az appot saját gépeden (npm run dev:stable).`;
      }
      res.status(502).json({ error: helpfulMsg, details: errMsg });
    } finally {
      // BIZTONSÁG (2026-12-11): a korai return-ök (400/403) is takarítanak —
      // korábban a Map-be tett AbortController bent maradt (memóriaszivárgás).
      cleanupGen();
    }
  });

  // ─── DEDIKÁLT KÉP PROXY VÉGPONT (Task 18) ───────────────────────────────
  // A Pollinations képgeneráló API közvetlenül a böngészőből hívva CORS
  // problémákba ütközik (a válaszként érkező távoli URL-t a canvas nem tudja
  // betölteni crossOrigin="anonymous" módon). Ez a végpont a szerver oldaláról
  // tölti le a képet, base64-re kódolja, és JSON válaszként adja vissza — így
  // a böngésző nem lát CORS hibát, és a kliens oldalon egy data URL-t kap.
  //
  // A kliens oldalon ez a 3-szintű fallback ELSŐ szintje:
  //   1. /api/image-gen (ez a végpont) — elsődleges (szerver oldali letöltés)
  //   2. Canvas módszer a kliens oldalon (másodlagos — Image + canvas)
  //   3. Placeholder kép (végső fallback)
  //
  // BIZTONSÁG:
  //   - A prompt maximális hossza 600 karakter (a végpont csonkítja, ha hosszabb).
  //   - Csak image/* content-type választ fogadunk el — más esetén hibaüzenet.
  //   - 120 másodperces timeout (a Pollinations néha lassú).
  //   - Hiba esetén a szerver NEM omlik össze — try/catch + magyar hibaüzenet.

  app.get("/api/image-gen", async (req, res) => {
    try {
      // 1. 'prompt' query paraméter kötelező
      const rawPrompt = typeof req.query.prompt === 'string' ? req.query.prompt : '';
      if (!rawPrompt || rawPrompt.trim().length === 0) {
        return res.status(400).json({
          success: false,
          error: "Hiányzó vagy üres 'prompt' query paraméter."
        });
      }

      // 2. Prompt max 1200 karakter — csonkítás ha hosszabb (biztonsági okokból)
      //     (A2, 2026-11-08: a végleges prompt most stílust + minőségi jelzőket +
      //     keret-instrukciót is tartalmaz — a régi 600-as korlát levágta volna.)
      const prompt = rawPrompt.length > 1200 ? rawPrompt.substring(0, 1200) : rawPrompt;

      // 3. Méretek: kerekítve, ésszerű határokon belül (64..2048), alapértelmezve 1024
      const parseDim = (v: any, def: number): number => {
        const n = parseInt(String(v || def), 10);
        if (!Number.isFinite(n) || n <= 0) return def;
        return Math.max(64, Math.min(2048, Math.round(n)));
      };
      const width = parseDim(req.query.width, 1024);
      const height = parseDim(req.query.height, 1024);

      // 4. Modell — alapértelmezetten 'flux' (F1, 2026-11-08).
      // MÉRT TÉNYEK (curl-lal tesztelve, 2026-11-08):
      //   • A Pollinations névtelen (ingyenes) szintjén a model=flux,
      //   • model=turbo ÉS minden más modellnév ugyanarra a sana backendre
      //     map-el — a kért modell elveszik, de a kép HTTP 200-val jön.
      //   • A 402 „Payment Required” NEM modell-függő: IP-nként 1 kép / 45
      //     másodperc a korlát, és a 402 JSON-törzse megmondja a pontos
      //     várakozási időt („Free limit reached… Retry after 8s”).
      //   • Regisztrált pollen tokennel valódi modell (FLUX/Turbo) és
      //     magasabb limit fut (enter.pollinations.ai).
      // Ezért az alapértelmezett modell flux — tokennel a valódi FLUX fut,
      // nélküle a sana backend szolgálja ki ugyanígy.
      const model = (typeof req.query.model === 'string' && req.query.model.trim().length > 0)
        ? req.query.model.trim()
        : 'flux';

      // 5. Seed — ha nincs megadva, véletlenszerű
      const seedRaw = parseInt(String(req.query.seed || ''), 10);
      const seed = Number.isFinite(seedRaw) && seedRaw >= 0
        ? seedRaw
        : Math.floor(Math.random() * 1_000_000);

      // 6. Pollinations API token (opcionális) — ha a kliens megadja,
      //    hitelesített kérésként megy, elkerülve a 402 "Payment Required"
      //    hibát és a rate-limit-et.
      // 2026-12-17: a token fejlécben érkezik (x-pollinations-token), nem
      // URL query-ben, hogy napló/előzmény ne rögzítse. A query-alakot a
      // régi kliens miatt még elfogadjuk, de tovább már nem query-ben megy.
      const token = (req.get('x-pollinations-token') || (typeof req.query.token === 'string' ? req.query.token : '')).trim();

      // 7. Pollinations URL építése — szerver oldalról hívjuk (nincs CORS)
      //    nofeed=true: a generált kép ne kerüljön a Pollinations nyilvános
      //    feed-jébe (a felhasználó könyvtartalma maradjon privát);
      //    enhance=false: a szerver NE „dúsítsa" a promptot magától (a kliens
      //    már előkészített, stílusosan bővített promptot küld).
      let targetUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}`
        + `?width=${width}&height=${height}&model=${encodeURIComponent(model)}&seed=${seed}&nologo=true&nofeed=true&enhance=false`;
      console.log(`[Image Proxy] Képgenerálás: modell=${model}, méret=${width}x${height}, token=${token ? 'igen' : 'nem'}`);

      // 8. Letöltés — böngészőszerű fejlécekkel és okos újrapróbálkozással
      //    (Kiro-minta „okosan beépítve”, F1b — 2026-11-08):
      //    • FEJLÉCEK (User-Agent / Accept / Referer): egyes CDN-ek és
      //      bot-szűrők a „csupasz” Node fetch-et utasítják el — a böngészőként
      //      azonosító fejléc nélküli kérés NEM megbízható.
      //    • MÉRT TÉNYEK (curl, 2026-11-08): a Pollinations sebességkorlát
      //      (IP-nként 1 kép / 45 s) kétféle formában jelentkezhet:
      //        (a) HTTP 402 + JSON hiba („Free limit reached… Retry after Ns”),
      //        (b) HTTP 402 + image/jpeg TÖRZS — ez egy STATIKUS PLACEHOLDER
      //            (két eltérő prompt/seed ugyanazt a bájtsort adta vissza!),
      //            tehát SOSEM szabad elfogadni, hiányzik belőle a valódi kép.
      //      Mindkettő kezelése: a retry-after fejlécből / „Retry after Ns”
      //      törzsből kiolvasott időt a szerver KIVÁRJA és újrapróbálja
      //      (max. 3 kísérlet) — a kliens így nem esik át a 2. szintű canvas-
      //      fallbackra (ami ugyanazt a korlátot ütné). 429 / 5xx után 2 s
      //      várakozás (Kiro-minta). Végleges 4xx hibáknál nincs újrapróbálás.
      //    • MÉRET-ELLENŐRZÉS: csak image/* content-type ÉS legalább 1000
      //      bájt elfogadott — az 1 kB alatti „képek” valójában hibaüzenetek.
      const POLLINATIONS_HEADERS: Record<string, string> = {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept': 'image/*, */*',
        'Referer': 'https://image.pollinations.ai/'
      };
      // A token Authorization fejlécben megy tovább, nem URL query-ben.
      if (token) POLLINATIONS_HEADERS['Authorization'] = `Bearer ${token}`;

      const MAX_ATTEMPTS = 3;
      let lastError = '';
      // M20-5 (2026-11-14): a bazilika-mítosz. A felhasználó jelzése: „mindig
      // tájképet kértem, mégis feltűnően sokszor UGYANAZ a bazilika belseje
      // jelent meg". A Pollinations 402 esetén STATIKUS PLACEHOLDER-t ad —
      // ez a „bazilika". Két védelem:
      //   (1) PLACEHOLDER-UJJEAŁEVÉS: az ismert placeholder bájt-méretét
      //       (a korábbi mérések alapján ~1 kB körüli JPEG) és az ismétlődő
      //       bájtmintát keressük; ha a letöltött kép megegyezik az előző
      //       kísérlet képével → placeholder, nem fogadjuk el.
      //   (2) ÚJ SEED MINDEN KÍSÉRETHEZ: ha a seed a Pollinations cache-ében
      //       egy rossz/placeholder válaszhoz kötődött, az azonos seed-del
      //       való újrapróbálkozás UGYANAZT adja vissza. Minden próbánál
      //       frissítjük a seed-et → tényleg új generálás.
      const isLikelyPlaceholder = (buf: Buffer): boolean => {
        // A statikus placeholder kicsi (<8 kB) JPEG — a valódi generált
        // képek 1024-es felbontásnál jellemzően 50–500 kB között vannak.
        if (buf.length < 8192) return true;
        return false;
      };
      let previousBytes: Buffer | null = null;
      let currentSeed = seed;
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        // M20-5: minden kísérlet ÚJ, valóban véletlen seed-del indul (a
        // kliens seed-je csak az első próbánál érvényes).
        const attemptSeed = attempt === 1 ? seed : (currentSeed = (currentSeed + 1 + Math.floor(Math.random() * 1000000)) % 2147483647);
        const attemptUrl = targetUrl.replace(/([?&])seed=\d+/, `$1seed=${attemptSeed}`);
        const response = await fetch(attemptUrl, {
          method: 'GET',
          headers: POLLINATIONS_HEADERS,
          signal: AbortSignal.timeout(120000)
        });

        const contentType = (response.headers.get('content-type') || '').toLowerCase();

        if (response.ok) {
          // (a) Sikeres válasz — csak image/* ÉS legalább 1000 bájt elfogadott.
          if (contentType.startsWith('image/')) {
            const buffer = Buffer.from(await response.arrayBuffer());

            // M20-5: PLACEHOLDER-VÉDELEM — a „bazilika" (statikus 402/limit
            // placeholder) kicsi és minden kísérletben AZONOS bájtsort ad.
            // Ha ugyanaz, mint az előző próbánk, vagy gyanúan kicsi → eldobjuk.
            if (previousBytes && previousBytes.equals(buffer)) {
              lastError = `A Pollinations ugyanazt a PLACEHOLDER-képet adta vissza (bájtonként azonos az előző kísérlettel — ez a sebességkorlát-jelző „bazilika”). Új seed-del újrapróbálkozás.`;
              console.warn(`[Image Proxy] ${lastError} (${attempt}/${MAX_ATTEMPTS})`);
              previousBytes = buffer;
              if (attempt < MAX_ATTEMPTS) {
                await new Promise(resolve => setTimeout(resolve, 3000));
              }
              continue;
            }
            if (isLikelyPlaceholder(buffer)) {
              lastError = `A Pollinations válasza PLACEHOLDER-kép (csak ${buffer.length} bájt — a generált képek 50 kB felett vannak). Ez a sebességkorlát jelzése, NEM a kért kép. Új seed-del újrapróbálkozás.`;
              console.warn(`[Image Proxy] ${lastError} (${attempt}/${MAX_ATTEMPTS})`);
              previousBytes = buffer;
              if (attempt < MAX_ATTEMPTS) {
                await new Promise(resolve => setTimeout(resolve, 3000));
              }
              continue;
            }
            previousBytes = buffer;

            if (buffer.length >= 1000) {
              const base64 = buffer.toString('base64');
              const dataUrl = `data:${contentType};base64,${base64}`;
              console.log(`[Image Proxy] Sikeres képgenerálás (${attempt}. kísérlet). Méret: ${buffer.length} bájt, típus: ${contentType}.`);
              return res.json({
                success: true,
                dataUrl,
                size: buffer.length,
                contentType,
                attempts: attempt
              });
            }

            // Túl kicsi „kép” — átmenetinek tekintjük, 2 s múlva újrapróbáljuk.
            lastError = `Érvénytelen válasz a Pollinations-től (típus: "${contentType}", méret: ${buffer.length} bájt, törzs: ${buffer.toString('utf-8').substring(0, 200)}).`;
            console.warn(`[Image Proxy] ${lastError} (${attempt}/${MAX_ATTEMPTS})`);
          } else {
            // 2xx, de nem kép — pl. JSON üzenet; átmenetinek tekintjük.
            const errText = await response.text().catch(() => '');
            lastError = `Érvénytelen tartalomtípus a Pollinations válaszban: "${contentType || 'ismeretlen'}". Csak image/* elfogadott. Válasz eleje: ${errText.substring(0, 200)}`;
            console.warn(`[Image Proxy] ${lastError} (${attempt}/${MAX_ATTEMPTS})`);
          }
        } else {
          // (b) Hibás státusz. A 402/429 lehet sebességkorlát — a retry-after
          //     fejlécből vagy a „Retry after Ns” törzsből kiolvassuk a pontos
          //     várakozási időt, kivárjuk és újrapróbáljuk. FIGYELEM: a 402
          //     JPEG-törzse STATIKUS PLACEHOLDER — sosem fogadjuk el!
          const errText = contentType.startsWith('text/') || contentType.includes('json')
            ? (await response.text().catch(() => ''))
            : `[${contentType || 'ismeretlen'} törzs]`;
          lastError = `A Pollinations szerver hibát adott vissza: HTTP ${response.status}${errText.startsWith('[') ? '' : ' — ' + errText.substring(0, 200)}`;

          const rateMatch = /Retry after (\d+)\s*s/i.exec(errText);
          const hdrRetry = parseInt(response.headers.get('retry-after') || '', 10);
          let waitSec = 0;
          if (response.status === 402 || response.status === 429) {
            const suggested = rateMatch
              ? parseInt(rateMatch[1], 10) + 1
              : (Number.isFinite(hdrRetry) && hdrRetry > 0 ? hdrRetry + 1 : 5);
            waitSec = Math.min(suggested, 20);
          } else if (response.status >= 500) {
            waitSec = 2;
          }

          if (waitSec > 0 && attempt < MAX_ATTEMPTS) {
            console.log(`[Image Proxy] ${lastError} — újrapróbálkozás ${waitSec} s múlva (${attempt}/${MAX_ATTEMPTS})...`);
            await new Promise(resolve => setTimeout(resolve, waitSec * 1000));
            continue;
          }

          // Végleges (nem 402/429/5xx) hiba — nincs értelme újrapróbálni.
          if (response.status >= 400 && response.status < 500) {
            break;
          }
        }

        // Átmeneti hiba (túl kicsi kép / egyéb) — 2 s várakozás, ha van még
        // kísérlet; különben kilépünk és jelentjük az utolsó hibát.
        if (attempt < MAX_ATTEMPTS) {
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
      }

      return res.status(502).json({
        success: false,
        error: `${lastError || 'Ismeretlen hiba a képgenerálás során.'}`
      });
    } catch (e: any) {
      console.error(`[Image Proxy] Hiba: ${e?.message || e}`);
      // AbortError / TimeoutError esetén egyértelmű magyar üzenet
      let errMsg = e?.message || String(e);
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError' || /timeout/i.test(errMsg)) {
        errMsg = "A képgenerálás túllépte a 120 másodperces időkorlátot. Próbáld újra, vagy használj egyszerűbb, rövidebb promptot.";
      } else if (errMsg.includes('fetch failed') || errMsg.includes('ECONNREFUSED') || errMsg.includes('ENOTFOUND')) {
        errMsg = "Nem sikerült csatlakozni a Pollinations képgeneráló szerverhez. Ellenőrizd az internetkapcsolatot, vagy próbáld újra később.";
      }
      // A szerver NEM omlik össze — strukturált hibaüzenet
      return res.status(502).json({
        success: false,
        error: `Képgenerálás sikertelen: ${errMsg}`
      });
    }
  });

  // ─── PROVIDER HEALTH CHECK VÉGPONT (cron-review #3) ─────────────────────
  // A böngésző CORS korlátai miatt a health check nem tudja közvetlenül
  // tesztelni a Pollinations-t (403 a böngészőből, bár curl-ből 200). Ez a
  // végpont a SZERVERről pingeli a Pollinations-t (nincs CORS), és visszaadja
  // az eredményt. A kliens a health check Pollinations ágában ezt hívatja.
  app.get("/api/provider-health/pollinations", async (req, res) => {
    try {
      const token = (req.get('x-pollinations-token') || (typeof req.query.token === 'string' ? req.query.token : '')).trim();
      const start = Date.now();
      // GET /openai/v1/models — ugyanaz, mint a curl tesztben (200-at adott)
      const pollinationsUrl = 'https://text.pollinations.ai/openai/v1/models';
      const headers: Record<string, string> = {
        'Referer': 'https://storyalive.app'
      };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const response = await fetch(pollinationsUrl, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(15000)
      });
      const latency = Date.now() - start;
      if (response.ok) {
        return res.json({ success: true, status: 'ok', latencyMs: latency });
      } else {
        let errText = '';
        try { errText = await response.text(); } catch { /* ignore */ }
        return res.json({
          success: true,
          status: 'error',
          latencyMs: latency,
          httpStatus: response.status,
          error: redactSecrets(errText).substring(0, 200)
        });
      }
    } catch (e: any) {
      const msg = e?.message || String(e);
      let detail = msg;
      if (msg.includes('abort') || msg.includes('timeout')) {
        detail = 'Időkorlát (15mp) — a Pollinations nem válaszolt';
      }
      return res.json({ success: true, status: 'error', error: detail });
    }
  });

  // ─── M14: /api/convert-doc — RÉGI .doc/.wps → DOCX KONVERTÁLÁS ──────────
  // A böngészőben nincs megbízható Word 97-2003 értelmező. Ez a végpont a
  // SZERVEREN telepített LibreOffice (soffice) segítségével DOCX-re
  // konvertálja a fájlt — a kliens ezt követően a bevált mammoth-úton
  // dolgozza fel (formázás + képek megőrzése).
  //
  // BIZTONSÁG / ROBUSZTUSSÁG:
  //   • A kiterjesztés FEHÉRLISTA: .doc, .wps, .dot (más nem fogadható el)
  //   • Méretkorlát: 64 MB (express.raw limit)
  //   • Időkorlát: 120 másodperc (AbortSignal a soffice folyamatra)
  //   • Ha nincs LibreOffice a szerveren: { success: false, reason:
  //     'no-soffice' } — a kliens a heurisztikus szövegkinyerésre esik vissza
  //   • A munkafájlok egy IDEIGLENES könyvtárban élnek, a válasz után törlődnek
  //   • A szerver SOHA nem omlik össze a végpont hibájától (try/catch)
  app.post("/api/convert-doc", express.raw({ type: 'application/octet-stream', limit: '64mb' }), async (req, res) => {
    const os = await import('os');
    const tmpDir = path.join(os.tmpdir(), `sa-convert-${process.pid}-${Date.now()}`);
    try {
      const buf = req.body as Buffer;
      if (!buf || !Buffer.isBuffer(buf) || buf.length < 64) {
        return res.status(400).json({ success: false, error: "Üres vagy túl rövid fájl." });
      }
      if (buf.length > 64 * 1024 * 1024) {
        return res.status(413).json({ success: false, error: "A fájl túl nagy (max. 64 MB)." });
      }

      // Fájlnév a fejlécből (URL-kódolva) — CSAK a kiterjesztés ellenőrzéséhez
      let ext = '.doc';
      try {
        const rawName = req.headers['x-filename'] ? decodeURIComponent(String(req.headers['x-filename'])) : '';
        const m = /\.([a-z0-9]+)$/i.exec(rawName.trim().toLowerCase());
        if (m) ext = `.${m[1].toLowerCase()}`;
      } catch { /* marad az alap */ }
      if (!['.doc', '.wps', '.dot'].includes(ext)) {
        return res.status(400).json({ success: false, error: `Nem támogatott kiterjesztés a konvertáláshoz: ${ext} (elfogadott: .doc, .wps, .dot)` });
      }

      // LibreOffice elérhetőségének ellenőrzése (cache-elt keresés)
      // Windows: 'where' parancs + ismert telepítési utak; Linux/Mac: 'which'
      if (sofficePath === undefined) {
        const isWin = process.platform === 'win32';
        // 1. PATH-ból keresés
        for (const cand of ['soffice', 'libreoffice']) {
          try {
            const findCmd = isWin ? `where "${cand}"` : `which ${cand}`;
            const out = execSync(findCmd, { encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n')[0].trim();
            if (out && fs.existsSync(out)) { sofficePath = out; break; }
          } catch { /* nincs ilyen parancs — próbáljuk a következőt */ }
        }
        // 2. Windows ismert telepítési utak
        if (!sofficePath && isWin) {
          const winCandidates = [
            'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
            'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
          ];
          for (const p of winCandidates) {
            if (fs.existsSync(p)) { sofficePath = p; break; }
          }
        }
        if (sofficePath === undefined) sofficePath = null;
      }
      if (!sofficePath) {
        return res.status(501).json({
          success: false,
          reason: 'no-soffice',
          error: "A szerveren nincs LibreOffice telepítve — a konvertálás nem végezhető el szerveroldalon. A kliens heurisztikus szövegkinyerést fog alkalmazni (a szöveg megmarad, a formázás nem)."
        });
      }

      // Ideiglenes munkakönyvtár + bemenet írása
      fs.mkdirSync(tmpDir, { recursive: true });
      const inputPath = path.join(tmpDir, 'input.doc'); // egységes .doc név (a .wps is Word-formátum)
      fs.writeFileSync(inputPath, buf);

      // soffice --headless --convert-to docx --outdir <dir> <input>
      // (120 másodperces időkorlát; a spawn-ál node-API — bun alatt is fut)
      console.log(`[ConvertDoc] Konvertálás indítása: ${ext} → docx (${(buf.length / 1024).toFixed(0)} KB)`);
      const proc = spawn(sofficePath, ['--headless', '--convert-to', 'docx', '--outdir', tmpDir, inputPath],
        { stdio: ['ignore', 'pipe', 'pipe'] });
      let stderrBuf = '';
      proc.stderr?.on('data', (d: Buffer) => { stderrBuf += d.toString(); if (stderrBuf.length > 4096) stderrBuf = stderrBuf.slice(-4096); });
      const exitCode: number = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          try { proc.kill('SIGKILL'); } catch { /* már kilépett */ }
          resolve(-1);
        }, 120000);
        proc.on('close', (code) => { clearTimeout(timer); resolve(code ?? -1); });
        proc.on('error', (err) => {
          clearTimeout(timer);
          console.warn(`[ConvertDoc] spawn hiba: ${err?.message || err}`);
          resolve(-1);
        });
      });

      if (exitCode !== 0) {
        console.warn(`[ConvertDoc] soffice kilépési kód: ${exitCode}. ${stderrBuf.substring(0, 300)}`);
        return res.status(422).json({ success: false, error: `A LibreOffice konvertálása sikertelen (kilépési kód: ${exitCode}).` });
      }

      const outputPath = path.join(tmpDir, 'input.docx');
      if (!fs.existsSync(outputPath)) {
        return res.status(422).json({ success: false, error: "A konvertálás nem hozott eredményfájlt." });
      }
      const docxBytes = fs.readFileSync(outputPath);
      console.log(`[ConvertDoc] Konvertálás KÉSZ: ${(docxBytes.length / 1024).toFixed(0)} KB docx`);
      return res.json({ success: true, docxBase64: docxBytes.toString('base64') });
    } catch (e: any) {
      console.error(`[ConvertDoc] Hiba: ${e?.message || e}`);
      return res.status(500).json({ success: false, error: `Szerveroldali hiba a konvertálás során: ${e?.message || e}` });
    } finally {
      // Ideiglenes fájlok törlése — SOHA ne maradjon szemét
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* nem kritikus */ }
    }
  });

  // ─── M14: /api/pollinations-proxy — POLLINATIONS SZÖVEG-PROXY ────────────
  // Gyökérok (élőben mérve, 2026-11-13): a Pollinations 2026-os Turnstile-
  // szabálya a BÖNGÉSZŐBŐL érkező kérésekre (Origin fejléc!) Turnstile-tokent
  // követel → 403 {"error":"Missing Turnstile token"} — miközben a SZERVER-
  // oldalról induló kérések (Origin nélkül: curl, Node fetch) kulcs nélkül
  // is átmennek. Ez a végpont a szöveg-generálási kéréseket a SZERVEREN
  // keresztül viszi (nincs Origin fejléc) → az ingyenes AI böngészőből is
  // működik. A kliens (callPollinations) a proxyt próbálja először, és csak
  // akkor tér vissza a közvetlen hívásra, ha a proxy nem elérhető (pl.
  // tisztán statikus telepítés saját szerver nélkül).
  // BIZTONSÁG: a végpont CSAK a text.pollinations.ai címre továbbít; a
  // válasz státusza/törzse változatlanul jut vissza; 4 MB-os body-limit.
  app.post("/api/pollinations-proxy", express.json({ limit: '4mb' }), async (req, res) => {
    try {
      const { messages, model, seed, temperature, maxTokens, stop, apiKey } = req.body || {};
      if (!Array.isArray(messages) || messages.length === 0) {
        return res.status(400).json({ error: "Hiányzó vagy érvénytelen 'messages' tömb." });
      }
      const requestedModel = typeof model === 'string' && model ? model : 'openai';
      const hasKey = typeof apiKey === 'string' && apiKey.trim().length > 0;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (hasKey) headers['Authorization'] = `Bearer ${apiKey.trim()}`;
      const baseBody: any = {
        messages,
        seed: typeof seed === 'number' ? seed : Math.floor(Math.random() * 1000000),
        temperature: typeof temperature === 'number' ? temperature : 0.7,
      };
      if (typeof maxTokens === 'number' && maxTokens > 0) baseBody.max_tokens = maxTokens;
      if (Array.isArray(stop) && stop.length > 0) baseBody.stop = stop;

      // 2026-12-15: kulccsal a gen.pollinations.ai/v1 az elsődleges (a
      // Classic lista már csak 1 modellt ad, az 'openai' alias 400-at kap);
      // a Classic csak ismert aliasnál tartalék, kulcs nélkül elsődleges.
      const classicMap: Record<string, string> = { mistral: 'openai', llama: 'openai', 'openai-large': 'openai', 'openai-fast': 'openai' };
      const classicModel = requestedModel === 'openai' ? 'openai' : (classicMap[requestedModel] || null);

      const normalize = (text: string): string => {
        try {
          const content = JSON.parse(text)?.choices?.[0]?.message?.content;
          return typeof content === 'string' && content ? content : text;
        } catch { return text; }
      };

      let genFailure: { status: number; text: string } | null = null;
      if (hasKey) {
        try {
          const r = await fetch('https://gen.pollinations.ai/v1/chat/completions', {
            method: 'POST', headers,
            body: JSON.stringify({ ...baseBody, model: requestedModel }),
            signal: AbortSignal.timeout(120000),
          });
          const text = await r.text();
          if (r.ok) return res.status(r.status).set('Content-Type', 'text/plain; charset=utf-8').send(normalize(text));
          genFailure = { status: r.status, text: redactSecrets(text) };
          if (!classicModel) {
            return res.status(r.status).set('Content-Type', r.headers.get('content-type') || 'text/plain; charset=utf-8').send(redactSecrets(text));
          }
        } catch (e: any) {
          genFailure = { status: 502, text: `Pollinations gen proxy hiba: ${e?.message || e}` };
          if (!classicModel) return res.status(502).json({ error: genFailure.text });
        }
      }

      if (classicModel) {
        const r = await fetch('https://text.pollinations.ai/', {
          method: 'POST', headers,
          body: JSON.stringify({ ...baseBody, model: classicModel }),
          signal: AbortSignal.timeout(120000),
        });
        const text = await r.text();
        if (r.ok) return res.status(r.status).set('Content-Type', 'text/plain; charset=utf-8').send(normalize(text));
        if (genFailure) {
          return res.status(genFailure.status).set('Content-Type', 'text/plain; charset=utf-8').send(genFailure.text);
        }
        return res.status(r.status).set('Content-Type', r.headers.get('content-type') || 'text/plain; charset=utf-8').send(redactSecrets(text));
      }

      return res.status(502).json({ error: 'Pollinations: nincs elérhető végpont ehhez a modellhez kulcs nélkül.' });
    } catch (e: any) {
      res.status(502).json({ error: `Pollinations proxy hiba: ${redactSecrets(e?.message || e)}` });
    }
  });

  // ─── COMFYUI LOCAL / REMOTE GPU GATEWAY ───────────────────────────────
  // A ComfyUI host kizárólag szerveroldali környezeti változóból érkezik.
  // A böngésző nem adhat meg cél URL-t, így az API nem használható tetszőleges
  // belső/külső címek lekérdezésére (SSRF-védelem).
  const getComfyUIConfig = () => {
    const raw = (process.env.COMFYUI_BASE_URL || '').trim();
    if (!raw) return null;
    let base: URL;
    try { base = new URL(raw); } catch { return null; }
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) return null;
    base.search = '';
    base.hash = '';
    const normalizedBase = base.toString();
    return { base: normalizedBase.endsWith('/') ? normalizedBase.slice(0, -1) : normalizedBase, apiKey: (process.env.COMFYUI_API_KEY || '').trim() };
  };
  const comfyHeaders = (apiKey: string) => {
    const headers: Record<string, string> = { 'Accept': 'application/json' };
    if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
    return headers;
  };
  const comfyError = async (response: Response) => {
    const body = await response.text().catch(() => '');
    return redactSecrets(body).slice(0, 1200) || `ComfyUI HTTP ${response.status}`;
  };

  app.post('/api/comfyui/browse', async (req, res) => {
    if (!isLocalBrowserRequest(req)) return res.status(403).json({ success: false, message: 'A mappaválasztás csak a helyi StoryAlive-ból engedélyezett.' });
    if (process.platform !== 'win32') return res.status(400).json({ success: false, message: 'A mappaválasztó jelenleg Windows alatt érhető el.' });
    const picker = "Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description='Válaszd ki a ComfyUI_windows_portable mappát'; if($d.ShowDialog() -eq 'OK'){[Console]::Write($d.SelectedPath)}";
    const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-Command', picker], { windowsHide: false, stdio: ['ignore', 'pipe', 'ignore'], shell: false });
    let directory = '';
    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', chunk => { directory += chunk; });
    child.once('error', error => res.status(500).json({ success: false, message: error.message }));
    child.once('close', code => res.json({ success: code === 0, directory: directory.trim() || null }));
  });

  app.post('/api/comfyui/start', async (req, res) => {
    if (!isLocalBrowserRequest(req)) {
      return res.status(403).json({ success: false, message: 'A ComfyUI indítása csak a gépen megnyitott StoryAlive-ból engedélyezett.' });
    }
    if (process.platform !== 'win32') {
      return res.status(400).json({ success: false, message: 'Az automatikus indítás jelenleg a Windowsos ComfyUI Portable telepítést támogatja.' });
    }

    const rawBase = (process.env.COMFYUI_BASE_URL || 'http://127.0.0.1:8188').trim();
    let target: URL;
    try { target = new URL(rawBase); } catch {
      return res.status(400).json({ success: false, message: 'A ComfyUI címe érvénytelen.' });
    }
    if (target.protocol !== 'http:' || !isLoopbackHost(target.hostname) || (target.port && target.port !== '8188')) {
      return res.status(400).json({ success: false, message: 'A ComfyUI automatikus indításához ezen a gépen futó, 8188-as portot használó localhost cím szükséges.' });
    }
    const base = 'http://127.0.0.1:8188';
    try {
      const probe = await fetch(`${base}/system_stats`, { signal: AbortSignal.timeout(1200) });
      if (probe.ok) {
        process.env.COMFYUI_BASE_URL = base;
        return res.json({ success: true, alreadyRunning: true, message: 'A ComfyUI már fut a 8188-as porton.' });
      }
    } catch { /* nem fut — indítási mappa keresése */ }

    const requestedDir = String(req.body?.directory || '').trim();
    const profile = process.env.USERPROFILE || process.env.HOME || '';
    const candidateDirs = requestedDir
      ? [path.resolve(requestedDir)]
      : [
          process.env.COMFYUI_DIR,
          path.join(profile, 'ComfyUI_windows_portable'),
          path.join(profile, 'Documents', 'ComfyUI_windows_portable'),
          path.join(profile, 'Downloads', 'ComfyUI_windows_portable'),
          path.join(profile, 'Desktop', 'ComfyUI_windows_portable'),
          'C:\\ComfyUI_windows_portable',
          'C:\\AI\\ComfyUI_windows_portable'
        ].filter((value): value is string => Boolean(value)).map(value => path.resolve(value));

    let installDir = '';
    let launchScript = '';
    for (const candidate of candidateDirs) {
      const script = ['run_amd_gpu.bat', 'run_nvidia_gpu.bat', 'run_cpu.bat']
        .find(name => fs.existsSync(path.join(candidate, name)));
      if (script) { installDir = candidate; launchScript = script; break; }
    }
    if (!installDir) {
      return res.status(404).json({
        success: false,
        message: requestedDir
          ? 'Ebben a mappában nem található ComfyUI Portable indítófájl (run_amd_gpu.bat, run_nvidia_gpu.bat vagy run_cpu.bat).'
          : 'Nem találtam ComfyUI Portable telepítést a szokásos mappákban. Add meg a ComfyUI_windows_portable mappáját az alábbi mezőben.'
      });
    }

    try {
      const child = spawn('cmd.exe', ['/d', '/s', '/c', `start "StoryAlive ComfyUI" ${launchScript}`], {
        cwd: installDir,
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
        shell: false
      });
      await new Promise<void>((resolve, reject) => {
        child.once('spawn', () => resolve());
        child.once('error', reject);
      });
      child.unref();
      process.env.COMFYUI_BASE_URL = base;
      return res.json({
        success: true,
        alreadyRunning: false,
        message: `Megnyitottam a ComfyUI ${launchScript} indítóablakát. A ComfyUI a 8188-as porton indul; a modellek betöltése eltarthat.`
      });
    } catch (error: any) {
      return res.status(500).json({ success: false, message: `A ComfyUI indítása nem sikerült: ${error?.message || String(error)}` });
    }
  });

  app.get('/api/comfyui/status', async (_req, res) => {
    const config = getComfyUIConfig();
    if (!config) return res.json({ configured: false, reachable: false, message: 'Nincs érvényes COMFYUI_BASE_URL beállítva.' });
    try {
      const headers = comfyHeaders(config.apiKey);
      const [systemRes, queueRes] = await Promise.all([
        fetch(`${config.base}/system_stats`, { headers, signal: AbortSignal.timeout(10000) }),
        fetch(`${config.base}/queue`, { headers, signal: AbortSignal.timeout(10000) })
      ]);
      if (!systemRes.ok || !queueRes.ok) {
        const failed = !systemRes.ok ? systemRes : queueRes;
        return res.status(502).json({ configured: true, reachable: false, message: await comfyError(failed) });
      }
      const [system, queue] = await Promise.all([systemRes.json(), queueRes.json()]);
      return res.json({ configured: true, reachable: true, message: 'A ComfyUI API elérhető.', system, queue });
    } catch (error: any) {
      return res.status(502).json({ configured: true, reachable: false, message: error?.name === 'TimeoutError' ? 'A ComfyUI kapcsolat időtúllépés miatt megszakadt.' : (error?.message || 'A ComfyUI nem érhető el.') });
    }
  });

  app.post('/api/comfyui/prompt', async (req, res) => {
    const config = getComfyUIConfig();
    if (!config) return res.status(503).json({ error: 'A ComfyUI nincs beállítva. Add meg a COMFYUI_BASE_URL környezeti változót.' });
    const workflow = req.body?.prompt;
    if (!workflow || typeof workflow !== 'object' || Array.isArray(workflow) || Object.keys(workflow).length === 0) {
      return res.status(400).json({ error: 'Érvénytelen vagy üres ComfyUI workflow.' });
    }
    let serialized = '';
    try { serialized = JSON.stringify(workflow); } catch { return res.status(400).json({ error: 'A workflow nem alakítható JSON formátumba.' }); }
    if (serialized.length > 20 * 1024 * 1024) return res.status(413).json({ error: 'A ComfyUI workflow legfeljebb 20 MB lehet.' });
    try {
      const response = await fetch(`${config.base}/prompt`, {
        method: 'POST',
        headers: { ...comfyHeaders(config.apiKey), 'Content-Type': 'application/json' },
        body: serialized,
        signal: AbortSignal.timeout(30000)
      });
      if (!response.ok) return res.status(502).json({ error: await comfyError(response) });
      const data = await response.json();
      if (typeof data?.prompt_id !== 'string') return res.status(502).json({ error: 'A ComfyUI nem adott vissza prompt_id azonosítót.', details: data });
      return res.json(data);
    } catch (error: any) {
      return res.status(502).json({ error: error?.message || 'A ComfyUI feladatküldése sikertelen.' });
    }
  });

  app.get('/api/comfyui/history/:promptId', async (req, res) => {
    const config = getComfyUIConfig();
    if (!config) return res.status(503).json({ error: 'A ComfyUI nincs beállítva.' });
    const id = String(req.params.promptId || '');
    if (!/^[a-zA-Z0-9-]{8,80}$/.test(id)) return res.status(400).json({ error: 'Érvénytelen feladatazonosító.' });
    try {
      const response = await fetch(`${config.base}/history/${encodeURIComponent(id)}`, { headers: comfyHeaders(config.apiKey), signal: AbortSignal.timeout(15000) });
      if (!response.ok) return res.status(502).json({ error: await comfyError(response) });
      return res.json(await response.json());
    } catch (error: any) {
      return res.status(502).json({ error: error?.message || 'A ComfyUI előzmény nem kérhető le.' });
    }
  });

  app.delete('/api/comfyui/queue/:promptId', async (req, res) => {
    const config = getComfyUIConfig();
    if (!config) return res.status(503).json({ error: 'A ComfyUI nincs beállítva.' });
    const id = String(req.params.promptId || '');
    if (!/^[a-zA-Z0-9-]{8,80}$/.test(id)) return res.status(400).json({ error: 'Érvénytelen feladatazonosító.' });
    try {
      const response = await fetch(`${config.base}/queue`, {
        method: 'POST',
        headers: { ...comfyHeaders(config.apiKey), 'Content-Type': 'application/json' },
        body: JSON.stringify({ delete: [id] }),
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) return res.status(502).json({ error: await comfyError(response) });
      return res.json({ success: true });
    } catch (error: any) {
      return res.status(502).json({ error: error?.message || 'A ComfyUI feladat nem szakítható meg.' });
    }
  });

  app.get('/api/comfyui/view', async (req, res) => {
    const config = getComfyUIConfig();
    if (!config) return res.status(503).json({ error: 'A ComfyUI nincs beállítva.' });
    const filename = typeof req.query.filename === 'string' ? req.query.filename : '';
    const subfolder = typeof req.query.subfolder === 'string' ? req.query.subfolder : '';
    const type = typeof req.query.type === 'string' ? req.query.type : 'output';
    if (!filename || filename.includes('..') || filename.includes('/') || filename.includes(String.fromCharCode(92)) || subfolder.split('/').some(part => part === '..') || !['output', 'input', 'temp'].includes(type)) {
      return res.status(400).json({ error: 'Érvénytelen ComfyUI fájlparaméter.' });
    }
    try {
      const params = new URLSearchParams({ filename, subfolder, type });
      const response = await fetch(`${config.base}/view?${params.toString()}`, { headers: comfyHeaders(config.apiKey), signal: AbortSignal.timeout(90000) });
      if (!response.ok) return res.status(502).json({ error: await comfyError(response) });
      const mime = response.headers.get('content-type') || '';
      if (!(mime.toLowerCase().startsWith('image/') || mime.toLowerCase().startsWith('video/') || mime.toLowerCase().startsWith('audio/'))) return res.status(415).json({ error: 'A ComfyUI kimenete nem támogatott médiafájl.' });
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > 100 * 1024 * 1024) return res.status(413).json({ error: 'A kimeneti fájl nagyobb a 100 MB-os korlátnál.' });
      res.setHeader('Content-Type', mime);
      res.setHeader('Content-Length', String(bytes.length));
      res.setHeader('Cache-Control', 'private, max-age=60');
      return res.send(bytes);
    } catch (error: any) {
      return res.status(502).json({ error: error?.message || 'A ComfyUI kimenet nem tölthető le.' });
    }
  });

  // ─── Vite middleware for development ──────────────────────────────────
  // HIBA JAVÍTÁS (2026-11-06, "nem indul, csak a kényszerített betöltésig", Task S1):
  // Korábban a dev mód akkor is bekapcsolt, ha NODE_ENV nem volt production
  // (pl. sima `bun server.ts`) — ilyenkor a Vite dev modulokat szolgálta ki,
  // amelyek query paraméterek nélkül a gateway-en át 404-et kaptak, a React
  // sosem töltött be, és csak a watchdog overlay maradt élő.
  // EZÉRT: a dev mód mostantól CSAK explicit SA_DEV=1 esetén kapcsol be;
  // alapértelmezés (minden env nélkül is) a production dist/ kiszolgálás.
  // A tests/beliv/*.html fej nélküli tesztekhez: SA_DEV=1 bun server.ts
  if (process.env.SA_DEV === "1") {
    console.log("[server] DEV mód (SA_DEV=1): Vite middleware — CSAK lokális teszthez!");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null, // Kikapcsoljuk a fájlnézőt — nem kell dev módban újraindítani
      },
      appType: "spa",
      optimizeDeps: { noDiscovery: false },
    });
    app.use(vite.middlewares);
  } else {
    const distPath = DIST_ROOT;
    // JAVÍTÁS (böngésző gyorsítótár probléma): az express.static alapból
    // cache-elja a fájlokat. Mostantól KIFEJEZETTEN no-cache fejlécet
    // küldünk MINDEN fájllal — a HTML, JS, CSS sosem gyorsítótárazódik.
    // Ez megoldja, hogy a külön fülön a régi (hibás) verzió töltődjön be.
    app.use(express.static(distPath, {
      setHeaders: (res, path) => {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }
    }));
    app.use((req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // A "0.0.0.0" helyett "::" — IPv6 dual-stack, így a Caddy (amely IPv6-on
  // (localhost → ::1) próbál csatlakozni) is eléri a szervert. A Node.js
  // dual-stack támogatása miatt IPv4 (127.0.0.1) is elérhető marad.
  // BIZTONSÁG (2026-12-11, 1. biztonsági kör): a szerver alapból CSAK
  // loopbackre figyel. Korábban a '::' minden interfészen (LAN-ról is)
  // elérhetővé tette a jelszó nélküli API-t. A régi viselkedéshez:
  // HOST=0.0.0.0 (vagy HOST=::).
  const host = process.env.HOST || '127.0.0.1';
  const servers: ReturnType<typeof app.listen>[] = [];
  const server = app.listen(PORT, host, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
  servers.push(server);
  if (!process.env.HOST) {
    // Második, csak IPv6-loopback figyelő: bizonyos rendszereken a
    // `localhost` ::1-re oldódik (pl. egy Caddy reverse proxy), így mindkét
    // loopback-család elérhető marad — LAN-expozíció nélkül.
    try {
      const v6Server = app.listen(PORT, '::1', () => {
        console.log(`Server also listening on http://[::1]:${PORT} (IPv6 loopback)`);
      });
      v6Server.on('error', () => { /* nincs IPv6 támogatás — nem hiba */ });
      servers.push(v6Server);
    } catch { /* nincs IPv6 támogatás */ }
  }

  // ─── GRACEFUL SHUTDOWN HANDLERS ────────────────────────────────────────
  // Ezek biztosítják, hogy ha a platform (vagy a felhasználó) SIGTERM/SIGINT
  // szignált küld, a szerver rendesen leálljon — lezárja a HTTP kapcsolatokat,
  // befejezi a pending műveleteket, és nem vesznek el adatok.

  let isShuttingDown = false;

  function gracefulShutdown(signal: string) {
    if (isShuttingDown) return; // Már folyamatban van
    isShuttingDown = true;
    console.log(`\n[${new Date().toISOString()}] ${signal} received — starting graceful shutdown...`);

    // 1. Új kérések elutasítása — minden figyelőt (IPv4 + IPv6 loopback) lezárunk
    const closeAllServers = (done: (err?: Error) => void) => {
      let remaining = servers.length;
      let firstError: Error | undefined;
      if (remaining === 0) return done();
      servers.forEach(s => {
        s.close((err?: Error) => {
          if (err && !firstError) firstError = err;
          remaining -= 1;
          if (remaining === 0) done(firstError);
        });
      });
    };

    closeAllServers((err) => {
      if (err) {
        console.error("Error closing server:", err);
        process.exit(1);
      }
      console.log("[Shutdown] HTTP server closed.");
      // 2. Vite leállítása
      // A Vite middleware automatikusan leáll, ha a szerver leáll.
      // 3. Folyamat kilépése
      process.exit(0);
    });

    // 4. Force-exit 5 másodperc után (ha valami beragad)
    setTimeout(() => {
      console.error("[Shutdown] Force-exit after 5s timeout");
      process.exit(1);
    }, 5000).unref();
  }

  process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
  process.on("SIGINT", () => gracefulShutdown("SIGINT"));
  process.on("SIGHUP", () => gracefulShutdown("SIGHUP"));

  // ─── ERROR HANDLERS — logolás, de nem lépünk ki ───────────────────────
  // Ezek a handlerek megakadályozzák, hogy egy kezeletlen hiba (pl. egy
  // async hívás rejection-je) kilépje a szervert. A hibát logoljuk, de
  // a szerver fut tovább.
  process.on("uncaughtException", (err) => {
    console.error("[uncaughtException]", err.message);
    console.error(err.stack);
    // Ne lépjünk ki — a szerver maradjon életben
  });
  process.on("unhandledRejection", (reason, promise) => {
    console.error("[unhandledRejection]", reason);
    // Ne lépjünk ki — a szerver maradjon életben
  });

  // ─── KEEP ALIVE LOG — segíti a diagnosztikát ───────────────────────────
  console.log(`[${new Date().toISOString()}] Server started, PID: ${process.pid}`);
  setInterval(() => {
    const mem = process.memoryUsage();
    console.log(`[heartbeat] RSS: ${Math.round(mem.rss / 1024 / 1024)}MB, Heap: ${Math.round(mem.heapUsed / 1024 / 1024)}/${Math.round(mem.heapTotal / 1024 / 1024)}MB`);
  }, 60000).unref(); // 1 percenként heartbeat log, ne tartsa életben a folyamatot
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
