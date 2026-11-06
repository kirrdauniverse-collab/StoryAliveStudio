# Story Alive

Egy átfogó kreatív író alkalmazás AI-támogatással, amely könyvek írásában,
hangoskönyvek gyártásában, képregények és filmjelenetek készítésében, valamint
játékok tervezésében segít.

## Főbb modulok

- **TextEditor** — AI-támogatú szövegszerkesztő (javítás, bővítés, folytatás, korrektúra, formázás)
- **BookBinder** — könyvkötés és exportálás (borító, belső oldalak, ISBN vonalkód)
- **ComicCreator** — képregény készítés AI illusztrációkkal
- **AudiobookCreator** — hangoskönyv gyártás (TTS, karakterhangok, fejezetek)
- **MovieMaker** — filmjelenet vizualizáció
- **GameCreator** — HTML5 játék generálás AI-val
- **AIGenerator** — AI író asszisztens (történet, fordítás, elemzés)

## Rendszerkövetelmények

- **Node.js 18+** (ajánlott 20+) vagy **Bun**
- **Bun** a telepítéshez és futtatáshoz (ajánlott)
- Operációs rendszer: Linux, macOS, vagy Windows
- Böngésző: Chromium-alapú (Chrome, Edge, Brave) vagy Firefox
- Internetkapcsolat (a felhős AI szolgáltatókhoz)

## Telepítés és Futtatás

### 1. Függőségek telepítése

```bash
bun install
```

Ha a Bun nincs telepítve, használhatja az npm-et is:

```bash
npm install
```

### 2. Fejlesztői mód (HMR-rel)

```bash
bun run dev
```

Ez a `tsx watch server.ts` parancsot futtatja, ami a 3000-es porton indul,
és automatikusan újraindul a fájlok módosításakor.

### 3. Production build

```bash
# Build előállítása
bun run build

# Asset-ek patch-elése (gateway proxy támogatáshoz)
python3 patch_assets.py

# Szerver indítása production módban
NODE_ENV=production PORT=3001 bun server.ts
```

### 4. TypeScript ellenőrzés

```bash
bun run lint
```

Ez a `tsc --noEmit` parancsot futtatja, amely típushibákat keres a build
nélkül. Hasznos a kód minőségének ellenőrzéséhez.

## Projekt Struktúra

```
storyalive/
├── App.tsx                    # Fő alkalmazás komponens
├── index.tsx                  # React belépési pont
├── index.html                 # HTML belépési fájl
├── index.css                  # Globális CSS
├── server.ts                  # Express + Vite szerver
├── types.ts                   # TypeScript típusdefiníciók
├── vite.config.ts             # Vite konfiguráció (gateway proxy plugin)
├── tsconfig.json              # TypeScript konfiguráció
├── package.json               # Függőségek és scriptek
├── metadata.json              # App metaadatok
├── proxy3000.ts               # Proxy szerver (opcionális)
├── patch_assets.py            # Post-build JS import patcher (gateway proxy)
├── components/                # React komponensek
│   ├── TextEditor.tsx         # Szövegszerkesztő (fő)
│   ├── BookBinder.tsx         # Könyvkötés
│   ├── ComicCreator.tsx       # Képregény
│   ├── AudiobookCreator.tsx   # Hangoskönyv
│   ├── MovieMaker.tsx         # Filmkészítés
│   ├── GameCreator.tsx         # Játékkészítés
│   └── ...                    # További komponensek
├── services/                  # Szolgáltatások
│   ├── ai/                    # AI modulok (Google, OpenAI, DeepSeek, stb.)
│   ├── i18n/                  # Fordítások (HU/EN/DE/FR)
│   └── ...                    # További szolgáltatások
├── config/
│   ├── ai_config.json         # AI beállítások (sablon)
│   └── projects/              # Felhasználói projektek
├── public/                    # Statikus fájlok
└── nextjs-integration/        # Next.js preview integráció
```

## AI szolgáltatók

A Story Alive a következő AI szolgáltatókat támogatja:

- **Google (Gemini)**, **OpenAI**, **DeepSeek**, **Grok (xAI)**, **Mistral**,
  **Qwen**, **GLM (Zhipu)**, **Kimi (Moonshot)**, **Ernie (Baidu)**
- **Puter.js**, **OpenRouter**, **Pollinations**, **HuggingFace**
- **Lokális LLM**: Ollama, LM Studio, GPT4All

Az API kulcsokat az app indítása után a Beállítások menüben adhatja meg.

## Konfiguráció

A `server.ts` a következő API végpontokat biztosítja:

- `POST /api/save-ai-config` — AI beállítások mentése
- `GET /api/load-ai-config` — AI beállítások betöltése
- `GET /api/projects` — Projektek listája
- `POST /api/save-project` — Projekt mentése
- `GET /api/load-project/:id` — Projekt betöltése
- `DELETE /api/delete-project` — Projekt törlése
- `POST /api/local-llm/proxy` — Lokális LLM proxy
- `GET /api/export-zip` — Projekt exportálása ZIP-ként

## Next.js integráció (preview ablakhoz)

A `nextjs-integration/` mappa fájljai egy külön Next.js projektbe való
integrációt tesznek lehetővé. Ezek a fájlok nem részei a fő Story Alive
alkalmazásnak, hanem egy Next.js projektbe kell másolni őket.

## Gateway proxy (Caddy)

A beépített Caddy gateway a 81-es porton figyel. A query paraméter
`XTransformPort=<port>` alapján irányítja a kéréseket a megfelelő portra:

- Alapértelmezett (nincs query): a 3000-es portra (Next.js)
- `?XTransformPort=3001`: a 3001-es portra (Story Alive)

## Licenc

Ez egy privát projekt. Minden jog fenntartva.
