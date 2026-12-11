# Story Alive

Egy átfogó kreatív író alkalmazás AI-támogatással, amely könyvek írásában,
hangoskönyvek gyártásában, képregények és filmjelenetek készítésében, valamint
játékok tervezésében segít.

## Főbb modulok

- **TextEditor** — AI-támogatú szövegszerkesztő (javítás, bővítés, folytatás, korrektúra, formázás)
- **BookBinder** — könyvkötés és exportálás (borító, belső oldalak, ISBN vonalkód)
- **ComicCreator** — képregény készítés AI illusztrációkkal
- **AudiobookCreator** — hangoskönyv gyártás (TTS, karakterhangok, fejezetek)
  - Hangfelvétel, fejezet-storyboard, külső illusztráció és MP3/MP4 export: [Hangoskönyv útmutató](docs/AUDIOBOOK_EXPORT.md)
- **MovieMaker** — filmjelenet vizualizáció
- **GameCreator** — HTML5 játék generálás AI-val
- **Helyi AI** — ComfyUI workflow-k képekhez, videókhoz és hangoskönyvhöz; helyi LLM kódgeneráláshoz
- **AIGenerator** — AI író asszisztens (történet, fordítás, elemzés)

## Helyi modellek

A kép-, videó- és hanggenerálás helyi ComfyUI workflow-khoz irányítható a **Beállítások → Helyi AI-média (ComfyUI)** részen. A ComfyUI API-formátumú workflow-t feladattípusonként importálni kell, a prompt mezőbe `{{prompt}}` jelöléssel. Helyi Windowsos ComfyUI Portable esetén a Beállításokból indítható és opcionálisan az app megnyitásakor automatikusan elindítható; a szokásos telepítési mappákat megkeresi, egyedi mappa is megadható. Távoli ComfyUI-cím és opcionális hitelesítési kulcs továbbra is kizárólag szerveroldali környezeti változóban legyen beállítva. Részletek: [ComfyUI GPU setup](docs/COMFYUI_GPU_SETUP.md).

A helyi kódgeneráláshoz engedélyezd a **Helyi LLM** kapcsolatot, majd a **Kódolás (Játékgenerátor)** modellválasztóban válassz helyi modellt.

## Rendszerkövetelmények

- **Node.js 18+** (ajánlott 20+) vagy **Bun**
- **Bun** a telepítéshez és futtatáshoz (ajánlott)
- Operációs rendszer: Linux, macOS, vagy Windows
- Böngésző: Chromium-alapú (Chrome, Edge, Brave) vagy Firefox
- Internetkapcsolat (a felhős AI szolgáltatókhoz)

## Telepítés és Futtatás (GitHubról)

### Gyors indítás (production, kész build-del — nem kell fordítani)

A repóban a lefordított `dist/` is benne van, ezért 3 lépésben fut:

```bash
git clone https://github.com/kirrdauniverse-collab/StoryAliveStudio.git
cd StoryAliveStudio
bun install
bun server.ts        # = bun run start
```

Ezután böngészőben: **http://localhost:3001**

- Nem kell semmilyen környezeti változó — env nélkül a szerver automatikusan
  a production `dist/` mappát szolgálja ki (2026-11-06 óta, „SA_DEV keményítés”).
- Port váltás: `PORT=8080 bun server.ts` (alapértelmezés: 3001).
- Windowsen a `bun` a terminusból ugyanúgy fut (PowerShell ajánlott).

### Ha nincs Bun telepítve

- **Windows:** `powershell -c "irm bun.sh/install.ps1 | iex"`
- **Linux/macOS:** `curl -fsSL https://bun.sh/install | bash`
- Alternatíva Node.js-sel: `npm install` majd `npx tsx server.ts`

### Fejlesztői mód (forrásból, élő újratöltéssel)

```bash
SA_DEV=1 bun run dev        # vagy: SA_DEV=1 npx tsx watch server.ts
```

A dev mód MOSTANTÓL CSAK `SA_DEV=1` esetén kapcsol be — enélkül is production
módban indul (védelem a „nem indul, csak a kényszerített betöltésig” hiba
ellen). Windows PowerShellben: `$env:SA_DEV="1"; bun run dev`.

### Újrafordítás (ha a forrást módosította)

```bash
bun run build        # vite build + patch_assets.py (postbuild automatikusan)
```

### TypeScript ellenőrzés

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
├── dist/                      # LEFORDÍTOTT production build (azonnal futtatható)
└── nextjs-wrapper/            # Next.js preview integráció (sandbox gateway lánc)
    ├── src/app/page.tsx       # iframe ablak a Story Alive-hoz
    ├── start-servers.py       # teljes lánc indító (Caddy + Next + SA szerver)
    └── Caddyfile              # gateway konfiguráció
```

**Megjegyzés:** a `nextjs-wrapper/` csak a sandbox preview környezethez kell
(Caddy → Next.js → iframe → SA szerver lánc). Saját gépen a `bun server.ts`
EGYEDÜL is elegendő.

## AI szolgáltatók

A Story Alive a következő AI szolgáltatókat támogatja:

- **Google (Gemini)**, **OpenAI**, **DeepSeek**, **Grok (xAI)**, **Mistral**,
  **Qwen**, **GLM (Zhipu)**, **Kimi (Moonshot)**, **Ernie (Baidu)**
- **Puter.js**, **OpenRouter**, **Pollinations**, **HuggingFace**
- **Lokális LLM**: Ollama, LM Studio, GPT4All

Az API kulcsokat az app indítása után a Beállítások menüben adhatja meg.

## Konfiguráció és adatok

- `config/ai_config.json` — AI beállítások (API kulcsok, provider választás)
- `config/projects/*.json` — a projektjeid (történetek) itt tárolódnak,
  **a git repóval együtt mentődnek** — a repo ezért privát!
- A böngészőbeli szerkesztő beállításai a böngésző localStorage-jában élnek.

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
