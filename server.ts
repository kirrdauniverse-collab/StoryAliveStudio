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

      // Add README.md with instructions
      const readmeContent = `# Projekt Export

## Telepítés és Futtatás

1. Csomagold ki a ZIP fájlt.
2. Győződj meg róla, hogy a Node.js telepítve van.
3. Futtasd a következő parancsot a függőségek telepítéséhez:
   \`\`\`bash
   npm install
   \`\`\`
4. Indítsd el a fejlesztői szervert:
   \`\`\`bash
   npm run dev
   \`\`\`

## Projekt Struktúra
- \`src/\`: React forráskód
- \`public/\`: Statikus fájlok
- \`server.ts\`: Express szerver és Vite middleware
- \`package.json\`: Függőségek és scriptek
`;
      archive.append(readmeContent, { name: 'README.md' });

      // Add project files, excluding node_modules and dist
      const rootDir = process.cwd();
      const files = fs.readdirSync(rootDir);

      for (const file of files) {
        if (file === 'node_modules' || file === 'dist' || file === '.git' || file === '.next') continue;

        const filePath = path.join(rootDir, file);
        const stats = fs.statSync(filePath);

        if (stats.isDirectory()) {
          archive.directory(filePath, file);
        } else {
          archive.file(filePath, { name: file });
        }
      }

      await archive.finalize();
    } catch (error) {
      console.error("Export error:", error);
      try { res.status(500).send("Export failed"); } catch {}
    }
  });

  // ─── Source TXT Export API ────────────────────────────────────────────
  // HIBA JAVÍTÁS (2026-10-29): Szerveroldali TXT export, ami a fájlrendszerből
  // olvassa az ÖSSZES fájlt és egyetlen TXT fájlként adja vissza.
  app.get("/api/export-txt", async (req, res) => {
    try {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="StoryAlive_Source_${new Date().toISOString().slice(0, 10)}.txt"`);

      const parts: string[] = [];
      const sep = '='.repeat(80);

      parts.push(sep);
      parts.push('STORY ALIVE AI STUDIO — TELJES FORRÁSKÓD EXPORT (TXT)');
      parts.push(sep);
      parts.push(`Export dátum: ${new Date().toISOString()}`);
      parts.push('');
      parts.push('A fájlok a "