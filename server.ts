import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import archiver from "archiver";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3001;

  // JSON body parser for settings API
  app.use(express.json({ limit: '10mb' }));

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

  const SETTINGS_DIR = path.join(process.cwd(), 'config');
  const SETTINGS_FILE = path.join(SETTINGS_DIR, 'ai_config.json');

  /** Ensure the config directory exists */
  function ensureConfigDir() {
    if (!fs.existsSync(SETTINGS_DIR)) {
      fs.mkdirSync(SETTINGS_DIR, { recursive: true });
    }
  }

  /** Atomic file write — megelőzi a corrupt adatvesztést, ha a folyamat
   *  leáll írás közben. Először .tmp fájlba ír, majd atomosan átnevezi. */
  function atomicWriteFile(filePath: string, content: string): void {
    const tmpPath = `${filePath}.tmp.${process.pid}`;
    fs.writeFileSync(tmpPath, content, 'utf-8');
    // fs.renameSync atomikus operáció ugyanazon a filesystemen belül
    fs.renameSync(tmpPath, filePath);
  }

  /** Save all AI settings to the config file */
  app.post("/api/save-ai-config", (req, res) => {
    try {
      ensureConfigDir();
      const { providerSettings, apiKeys, modelSettings, selectedModelId, lastModels } = req.body;
      const payload = {
        savedAt: new Date().toISOString(),
        providerSettings: providerSettings || {},
        apiKeys: apiKeys || {},
        modelSettings: modelSettings || {},
        selectedModelId: selectedModelId || '',
        lastModels: lastModels || {}
      };
      // ATOMIC WRITE — megelőzi az adatvesztést, ha a szerver leáll írás közben
      atomicWriteFile(SETTINGS_FILE, JSON.stringify(payload, null, 2));
      res.json({ success: true, path: SETTINGS_FILE });
    } catch (e: any) {
      console.error("Settings save error:", e);
      res.status(500).json({ success: false, error: e.message });
    }
  });

  /** Load all AI settings from the config file */
  app.get("/api/load-ai-config", (req, res) => {
    try {
      if (!fs.existsSync(SETTINGS_FILE)) {
        return res.json({ success: true, exists: false, data: null });
      }
      const raw = fs.readFileSync(SETTINGS_FILE, 'utf-8');
      const data = JSON.parse(raw);
      res.json({ success: true, exists: true, data });
    } catch (e: any) {
      console.error("Settings load error:", e);
      // Ha a fájl corrupt, ne omoljon össze a szerver — adjon vissza null-t
      // és a felhasználó újra megadhatja az adatokat
      res.json({ success: true, exists: false, data: null, error: e.message });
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

      // Add project files, excluding node_modules and dist
      const rootDir = process.cwd();
      const files = fs.readdirSync(rootDir);

      for (const file of files) {
        if (file === 'node_modules' || file === 'dist' || file === '.git' || file === '.next' || file === 'nextjs-integration') continue;

        const filePath = path.join(rootDir, file);
        const stats = fs.statSync(filePath);

        if (stats.isDirectory()) {
          archive.directory(filePath, `storyalive/${file}`);
        } else {
          archive.file(filePath, { name: `storyalive/${file}` });
        }
      }

      // HIBA JAVÍTÁS (2026-10-29): Next.js wrapper fájlok hozzáadása a ZIP-hez.
      // A korábbi export csak a storyalive/ mappát tartalmazta, nem a Next.js
      // wrapper fájlokat (page.tsx, next.config.ts, Caddyfile, stb.).
      const nextjsBase = '/home/z/my-project';
      const nextjsFiles = [
        'next.config.ts', 'Caddyfile', 'start-servers.py', 'package.json',
        'src/app/page.tsx', 'src/app/layout.tsx', 'src/app/globals.css',
        'src/app/api/route.ts', 'src/app/api/sa/route.ts',
      ];
      for (const relPath of nextjsFiles) {
        const fullPath = path.join(nextjsBase, relPath);
        try {
          if (fs.existsSync(fullPath)) {
            archive.file(fullPath, { name: `nextjs-wrapper/${relPath}` });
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
    } catch (error) {
      console.error("Export error:", error);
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
        const pkg = fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf-8');
        parts.push(pkg);
      } catch { parts.push('[package.json nem olvasható]'); }
      parts.push('');

      // TypeScript config
      parts.push(separator);
      parts.push('TYPESCRIPT CONFIG (tsconfig.json)');
      parts.push(separator);
      try {
        const tsconfig = fs.readFileSync(path.join(process.cwd(), 'tsconfig.json'), 'utf-8');
        parts.push(tsconfig);
      } catch { parts.push('[tsconfig.json nem olvasható]'); }
      parts.push('');

      // Vite config
      parts.push(separator);
      parts.push('VITE CONFIG (vite.config.ts)');
      parts.push(separator);
      try {
        const viteConfig = fs.readFileSync(path.join(process.cwd(), 'vite.config.ts'), 'utf-8');
        parts.push(viteConfig);
      } catch { parts.push('[vite.config.ts nem olvasható]'); }
      parts.push('');

      // Next.js wrapper fájlok
      const nextjsBase = '/home/z/my-project';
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
        const fullPath = path.join(nextjsBase, relPath);
        try {
          const content = fs.readFileSync(fullPath, 'utf-8');
          parts.push(separator);
          parts.push(`=== FÁJL: /home/z/my-project/${relPath} ===`);
          parts.push(separator);
          parts.push(content);
          parts.push('');
        } catch { /* fájl nem létezik, átugorjuk */ }
      }

      // Story Alive forrásfájlok
      parts.push(separator);
      parts.push('STORY ALIVE FORRÁSFÁJLOK');
      parts.push(separator);
      parts.push('');

      const rootDir = process.cwd();
      const excludedDirs = new Set(['node_modules', 'dist', '.git', '.next', 'nextjs-integration', 'config', 'public']);
      const sourceExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.cjs', '.json', '.css', '.html', '.md', '.py']);

      function collectFiles(dir: string, basePath: string): string[] {
        const result: string[] = [];
        try {
          const entries = fs.readdirSync(dir, { withFileTypes: true });
          for (const entry of entries) {
            if (excludedDirs.has(entry.name)) continue;
            if (entry.name.startsWith('.')) continue;
            const fullPath = path.join(dir, entry.name);
            const relPath = basePath ? `${basePath}/${entry.name}` : entry.name;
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
          parts.push(content);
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

      const fullText = parts.join('\n');
      res.send(fullText);
    } catch (error) {
      console.error("TXT export error:", error);
      try { res.status(500).send("Export failed: " + error); } catch {}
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
        const fullPath = path.join(dir, entry.name);
        const relativePath = basePath ? `${basePath}/${entry.name}` : `/${entry.name}`;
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
      const rootDir = process.cwd();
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

  const PROJECTS_DIR = path.join(process.cwd(), 'config', 'projects');

  function ensureProjectsDir() {
    if (!fs.existsSync(PROJECTS_DIR)) {
      fs.mkdirSync(PROJECTS_DIR, { recursive: true });
    }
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
      res.json({ success: true, path: filePath });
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

  app.post("/api/local-llm/proxy", async (req, res) => {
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
        return res.status(400).json({ error: `Érvénytelen URL: ${targetUrl}` });
      }
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        return res.status(400).json({ error: `Nem támogatott protokoll: ${parsedUrl.protocol}` });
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
      // Ha Authorization header van a query-ben (a kliens küldi), adjuk hozzá
      const authHeader = req.query.auth as string | undefined;
      if (authHeader) {
        fetchHeaders['Authorization'] = authHeader;
      }

      const fetchOptions: any = {
        method: fetchMethod,
        headers: fetchHeaders,
        signal: AbortSignal.timeout(15000) // 15 másodperces timeout
      };
      if (fetchMethod !== 'GET' && fetchMethod !== 'HEAD' && body) {
        fetchOptions.body = typeof body === 'string' ? body : JSON.stringify(body);
      }

      console.log(`[LocalLLM Proxy] ${fetchMethod} ${targetUrl}`);
      const response = await fetch(targetUrl, fetchOptions);

      // Visszaadjuk a választ — JSON-ként ha lehet, különben szövegként
      const contentType = response.headers.get('content-type') || '';
      const statusCode = response.status;
      if (contentType.includes('application/json')) {
        const data = await response.json();
        res.status(statusCode).json(data);
      } else {
        const text = await response.text();
        res.status(statusCode).set('Content-Type', contentType || 'text/plain').send(text);
      }
    } catch (e: any) {
      console.error(`[LocalLLM Proxy] Hiba: ${e?.message || e}`);
      // Egyértelmű hibaüzenet — segít a felhasználónak diagnosztizálni
      const errMsg = e?.cause?.code || e?.code || e?.message || String(e);
      let helpfulMsg = errMsg;
      if (errMsg.includes('ECONNREFUSED') || errMsg.includes('fetch failed')) {
        helpfulMsg = `Nem sikerült csatlakozni a célponthoz. Ha a preview linket használod, a lokális LLM szervered a te gépeden fut, de a szerver távoli. Megoldás: 1) Használj ngrok/cloudflare tunnel-t a lokális LLM szerveredhez (pl. \`ngrok http 11434\`), és add meg az ngrok URL-t a Beállításokban. 2) VAGY futtasd az appot saját gépeden (npm run dev:stable).`;
      }
      res.status(502).json({ error: helpfulMsg, details: errMsg });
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

      // 2. Prompt max 600 karakter — csonkítás ha hosszabb (biztonsági okokból)
      const prompt = rawPrompt.length > 600 ? rawPrompt.substring(0, 600) : rawPrompt;

      // 3. Méretek: kerekítve, ésszerű határokon belül (64..2048), alapértelmezve 1024
      const parseDim = (v: any, def: number): number => {
        const n = parseInt(String(v || def), 10);
        if (!Number.isFinite(n) || n <= 0) return def;
        return Math.max(64, Math.min(2048, Math.round(n)));
      };
      const width = parseDim(req.query.width, 1024);
      const height = parseDim(req.query.height, 1024);

      // 4. Modell — alapértelmezetten 'turbo' (Pollinations alapértelmezettje)
      const model = (typeof req.query.model === 'string' && req.query.model.trim().length > 0)
        ? req.query.model.trim()
        : 'turbo';

      // 5. Seed — ha nincs megadva, véletlenszerű
      const seedRaw = parseInt(String(req.query.seed || ''), 10);
      const seed = Number.isFinite(seedRaw) && seedRaw >= 0
        ? seedRaw
        : Math.floor(Math.random() * 1_000_000);

      // 6. Pollinations API token (opcionális) — ha a kliens megadja,
      //    hitelesített kérésként megy, elkerülve a 402 "Payment Required"
      //    hibát és a rate-limit-et.
      const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';

      // 7. Pollinations URL építése — szerver oldalról hívjuk (nincs CORS)
      let targetUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}`
        + `?width=${width}&height=${height}&model=${encodeURIComponent(model)}&seed=${seed}&nologo=true`;
      if (token) {
        targetUrl += `&token=${encodeURIComponent(token)}`;
      }
      console.log(`[Image Proxy] Képgenerálás: ${targetUrl.substring(0, 120)}...`);

      // 7. Letöltés 120 másodperces timeout-tal
      const response = await fetch(targetUrl, {
        method: 'GET',
        signal: AbortSignal.timeout(120000)
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        return res.status(502).json({
          success: false,
          error: `A Pollinations szerver hibát adott vissza: HTTP ${response.status}${errText ? ' — ' + errText.substring(0, 200) : ''}.`
        });
      }

      // 8. BIZTONSÁG: csak image/* content-type-t fogadunk el
      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/')) {
        const errText = await response.text().catch(() => '');
        return res.status(502).json({
          success: false,
          error: `Érvénytelen tartalomtípus a Pollinations válaszban: "${contentType || 'ismeretlen'}". Csak image/* elfogadott. Válasz eleje: ${errText.substring(0, 200)}`
        });
      }

      // 9. Bináris adat beolvasása és base64 kódolás
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const base64 = buffer.toString('base64');
      const dataUrl = `data:${contentType};base64,${base64}`;

      console.log(`[Image Proxy] Sikeres képgenerálás. Méret: ${buffer.length} bájt, típus: ${contentType}.`);
      return res.json({
        success: true,
        dataUrl,
        size: buffer.length,
        contentType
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
      const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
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
          error: errText.substring(0, 200)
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
    const distPath = path.join(process.cwd(), 'dist');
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
  const server = app.listen(PORT, "::", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // ─── GRACEFUL SHUTDOWN HANDLERS ────────────────────────────────────────
  // Ezek biztosítják, hogy ha a platform (vagy a felhasználó) SIGTERM/SIGINT
  // szignált küld, a szerver rendesen leálljon — lezárja a HTTP kapcsolatokat,
  // befejezi a pending műveleteket, és nem vesznek el adatok.

  let isShuttingDown = false;

  function gracefulShutdown(signal: string) {
    if (isShuttingDown) return; // Már folyamatban van
    isShuttingDown = true;
    console.log(`\n[${new Date().toISOString()}] ${signal} received — starting graceful shutdown...`);

    // 1. Új kérések elutasítása
    server.close((err) => {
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
