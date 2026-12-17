#!/usr/bin/env python3
"""
Story Alive — TELJES forrásmentés generátor (v2, 2026-11-05).

Ez a script egyetlen szöveges (TXT) fájlt hoz létre, amely tartalmazza:
  1. Az app bemutatását, architektúra-leírást
  2. A függőségeket (mindkét package.json)
  3. Az ÚJRAÉPÍTÉSI instrukciókat lépésről lépésre
  4. AZ EDDIG ISMERT HIBÁKAT és azok megoldásait (javított + nyitott)
  5. A BEÁLLÍTÁSOK leírását (provider rendszer, modell-preferenciák, throttle stb.)
  6. A FELHASZNÁLÓI MEGJEGYZÉSEKET és alapelveket
  7. Az összes forrásfájl TELJES tartalmát elérési úttal és fejléccel

KIHAGYJA a felhasználói tartalmakat:
  - config/projects/*.json (felhasználói projektek — történetek!)
  - config/ai_config.json (API kulcsok, provider beállítások — SABLONNAL helyettesítve)
  - node_modules/, dist/, .next/, bun.lock
  - korábbi nagy mentési TXT fájlok (önduplikáció elkerülése)
  - naplófájlok, ideiglenes fájlok, screenshotok

A mentés formátuma kompatibilis a korábbi mentésekkel:
  ======== (80x '=')
  FÁJL: <elérési út>
  MÉRET: <karakterek száma>
  SOROK: <sorok száma>
  ======== (80x '=')
  <fájl teljes tartalma>
"""
import os
import sys
from datetime import datetime

SA_DIR = os.environ.get('SA_BACKUP_ROOT', '/home/z/my-project/storyalive')
NX_DIR = os.environ.get('SA_BACKUP_NX_ROOT', '/home/z/my-project')
DATE_STR = datetime.now().strftime('%Y-%m-%d')
OUTPUT = os.environ.get('SA_BACKUP_OUTPUT', f'/home/z/my-project/storyalive/STORY_ALIVE_TELJES_MENTES_{DATE_STR}.txt')

# Kizárt könyvtárak (felhasználói tartalom, építési termékek, duplikációk)
EXCLUDED_DIRS = {
    'node_modules', 'dist', '.next', '.git', 'backup_restore',
    'temp_docx', '.agent', '.kilo', '.kilocode', '.superdesign',
    'migrated_prompt_history', '_archive', 'nextjs-integration',
}

# Kizárt fájlnév minták (önduplikáció elkerülése: régi mentési TXT-ek)
EXCLUDED_NAME_PREFIXES = (
    'FORRAS_MENTES', 'DOKUMENTACIO_ES_MENTES', 'HIANYPOTLO',
    'STORY_ALIVE_TELJES_EXPORT', 'STORY_ALIVE_TELJES_MENTES',
)
EXCLUDED_FILES = {
    'sa-server.log', 'sa-server2.log', 'extract_files.py', 'check_mismatches.py',
    'extract.py', 'extract2.py', 'bun.lock', 'dev.log', 'generate_backup.py',
    'patch_assets.py',  # a patch_assets.py KÜLÖN bekerül (lásd SA_EXTRA_ROOTS)
}

INCLUDE_EXTENSIONS = {
    '.ts', '.tsx', '.js', '.jsx', '.css', '.html', '.json', '.md', '.py',
    '.mjs', '.cjs',
}

# A storyalive gyökér kötelezően bekerülő fájljai (a kiterjesztés-szűrés
# miatt is biztosan, és hogy a kizártak közül a szükségeseket visszahozzuk)
SA_FORCE_ROOT_FILES = [
    'generate_backup.py', 'generate_full_backup.py', 'patch_assets.py',
]

# Next.js wrapper fájlok (megjelenítési út, tényleges út az NX_DIR-hez képest)
NX_FILES = [
    ('nextjs-wrapper/package.json', 'package.json'),
    ('nextjs-wrapper/next.config.ts', 'next.config.ts'),
    ('nextjs-wrapper/tsconfig.json', 'tsconfig.json'),
    ('nextjs-wrapper/Caddyfile', 'Caddyfile'),
    ('nextjs-wrapper/start-servers.py', 'start-servers.py'),
    ('nextjs-wrapper/prisma/schema.prisma', 'prisma/schema.prisma'),
    ('nextjs-wrapper/src/app/page.tsx', 'src/app/page.tsx'),
    ('nextjs-wrapper/src/app/layout.tsx', 'src/app/layout.tsx'),
    ('nextjs-wrapper/src/app/globals.css', 'src/app/globals.css'),
    ('nextjs-wrapper/src/app/api/route.ts', 'src/app/api/route.ts'),
    ('nextjs-wrapper/src/app/api/sa/route.ts', 'src/app/api/sa/route.ts'),
]


# ─── Kulcsszivárgás elleni védelem (2026-12-17) ──────────────────────────
# Tükrözi a services/secretRedaction.ts szabályait: érzékeny útvonal
# (config/, .env*, mentés/backup, kulcsfájl) soha nem kerül a mentésbe,
# a bekerülő szövegből pedig a felismerhető kulcsértékeket kivesszük.
import re as _re

_SECRET_PATTERNS = [
    _re.compile(r'AIza[0-9A-Za-z_\-]{30,}'),
    _re.compile(r'sk-or-v1-[A-Za-z0-9]{20,}'),
    _re.compile(r'sk-ant-[A-Za-z0-9_\-]{20,}'),
    _re.compile(r'sk-(?:proj-)?[A-Za-z0-9_\-]{20,}'),
    _re.compile(r'(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}'),
    _re.compile(r'github_pat_[A-Za-z0-9_]{20,}'),
    _re.compile(r'AKIA[0-9A-Z]{16}'),
    _re.compile(r'xox[baprs]-[A-Za-z0-9\-]{10,}'),
    _re.compile(r'hf_[A-Za-z0-9]{20,}'),
    _re.compile(r'eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}'),
]
_QUERY_SECRET = _re.compile(r'([?&](?:key|api_key|apikey|api-key|token|auth|access_token|password|secret)=)[^&\s<>]+', _re.I)
_HEADER_SECRET = _re.compile(r'((?:authorization|x-goog-api-key|x-api-key|api-key)\s*[:=]\s*(?:bearer\s+)?)[^\s,;<>]+', _re.I)
_FIELD_SECRET = _re.compile(r'((?:["\x27])?(?:[A-Za-z0-9_]*?(?:api[_-]?key|apikey|access[_-]?token|auth[_-]?token|secret|password|passwd|huggingFaceToken|localLLMApiKey))(?:["\x27])?\s*[:=]\s*(?:["\x27]))[^\s]{8,}?((?:["\x27]))', _re.I)
_PEM_BLOCK = _re.compile(r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----')

def redact_secrets(text):
    out = _PEM_BLOCK.sub('[API-KULCS ELREJTVE]', text)
    out = _QUERY_SECRET.sub(r'\1[API-KULCS ELREJTVE]', out)
    out = _HEADER_SECRET.sub(r'\1[API-KULCS ELREJTVE]', out)
    out = _FIELD_SECRET.sub(r'\1[API-KULCS ELREJTVE]\2', out)
    for pat in _SECRET_PATTERNS:
        out = pat.sub('[API-KULCS ELREJTVE]', out)
    return out

def is_sensitive_path(rel_path, filename):
    rel = rel_path.replace('\\', '/').lower()
    base = filename.lower()
    parts = rel.split('/')
    if 'config' in parts[:-1] or rel.startswith('config/'):
        return True
    if any(p.startswith('backup_') or p.startswith('backup-') for p in parts[:-1]):
        return True
    if base == '.env' or base.startswith('.env.'):
        return True
    if base.startswith('ai_config') and base.endswith('.json'):
        return True
    if base.startswith(('credentials', 'secret')):
        return True
    if base.endswith(('.pem', '.key', '.p12', '.pfx', '.log', '.story', '.bak')):
        return True
    if 'backup' in base and base.endswith(('.json', '.txt', '.zip')):
        return True
    return False


def should_exclude(rel_path, filename):
    if is_sensitive_path(rel_path, filename):
        return True
    if filename in EXCLUDED_FILES and rel_path not in [f for f in SA_FORCE_ROOT_FILES]:
        # a SA_FORCE_ROOT_FILES-t később külön visszatesszük
        if filename in SA_FORCE_ROOT_FILES:
            return False
        return True
    if filename.startswith(EXCLUDED_NAME_PREFIXES):
        return True
    if rel_path.startswith('config/projects/'):
        return True
    if rel_path == 'config/ai_config.json':
        return True
    return False


def collect_sa_files():
    files = []
    for root, dirs, filenames in os.walk(SA_DIR):
        dirs[:] = [d for d in dirs if d not in EXCLUDED_DIRS and not d.startswith('.')]
        for fname in sorted(filenames):
            ext = os.path.splitext(fname)[1].lower()
            if ext not in INCLUDE_EXTENSIONS:
                continue
            full_path = os.path.join(root, fname)
            if os.path.islink(full_path):
                continue
            rel_path = os.path.relpath(full_path, SA_DIR).replace(os.sep, '/')
            if should_exclude(rel_path, fname):
                continue
            files.append((rel_path, full_path))
    # Kényszerített gyökérfájlok (a .py szkriptek)
    for fname in SA_FORCE_ROOT_FILES:
        full_path = os.path.join(SA_DIR, fname)
        if os.path.isfile(full_path) and not any(p == fname for p, _ in files):
            files.append((fname, full_path))
    files.sort(key=lambda x: x[0])
    return files


def collect_nx_files():
    files = []
    for display_path, actual_rel in NX_FILES:
        full_path = os.path.join(NX_DIR, actual_rel)
        if os.path.isfile(full_path):
            files.append((display_path, full_path))
        else:
            print(f'FIGYELEM: Nem található: {full_path}', file=sys.stderr)
    return files


AI_CONFIG_TEMPLATE = '''{
  "savedAt": "",
  "providerSettings": {
    "videoProvider": "",
    "audioProvider": "",
    "imageProvider": "",
    "gameModel": "",
    "allowMatureContent": false,
    "aiChunkSize": 9500,
    "autoBackupEnabled": true,
    "localLLMEnabled": false,
    "localLLMAutoConnect": false,
    "localLLMType": "ollama",
    "localLLMUrl": "http://localhost:11434",
    "editorPaperColor": "#ffffff",
    "defaultTextModel": "auto",
    "defaultImageModel": "auto",
    "activeModelId": "auto"
  },
  "apiKeys": {},
  "modelSettings": {},
  "selectedModelId": "",
  "lastModels": {}
}
'''

# ---------------------------------------------------------------------------
# FEJLÉC SZÖVEGEK
# ---------------------------------------------------------------------------

OVERVIEW = f"""
================================================================================
1. AZ APP BEMUTATÁSA ÉS ARCHITEKTÚRÁJA
================================================================================

A Story Alive egy átfogó, MAGYAR NYELVŰ kreatív író alkalmazás, amely
AI-támogatással segít könyveket írni, hangoskönyveket gyártani, képregényeket
és filmjeleneteket készíteni, naptárakat tervezni, valamint játékokat generálni.

FŐBB MODULOK (alsó navigáció, 1-7 billentyűparancsok):
- SZERKESZTŐ (TextEditor) — AI-támogatú szövegszerkesztő:
  javítás, bővítés, folytatás, korrektúra, formázás; képek, keresés/csere,
  oldaltöréses belív-nézet, vészhelyzeti mentés, megszakítás utáni folytatás.
- AI ÍRÓ (AIGenerator) — történet, fordítás, elemzés; 8 kattintható
  történet-sablon; "szerkesztő-tartalom alapján" vs. "teljesen izolált" mód.
- KÖNYVKÖTŐ (BookBinder) — könyvkötés és export (borító, belső oldalak,
  tartalomjegyzék, ISBN + vonalkód, naptár-kötés AI eseményekkel).
- KÉPREGÉNY (ComicCreator) — képregény készítés AI illusztrációkkal,
  8 jelenet-sablon.
- HANGOSKÖNYV (AudiobookCreator) — TTS gyártás, karakterhangok,
  fejezetek, hanglejátszó, MP3 export.
- FILMES (MovieMaker) — filmjelenet vizualizáció.
- JÁTÉKSUFNI (GameCreator) — HTML5 játék generálás AI-val.
+ BEÁLLÍTÁSOK (SettingsModule) — provider/kulcs kezelés, export funkciók,
  egészség-ellenőrzés (health check), 18+ mód, éjjeli műszak.
+ MODELL MENEDZSER (ModelManager) — modellek listázása, váltása,
  feladat-specifikus és projekt-specifikus modellválasztás.

AI SZOLGÁLTATÓK:
Google (Gemini), OpenAI, OpenRouter, DeepSeek, Grok (xAI), Mistral, Qwen,
GLM (Zhipu), Kimi (Moonshot), Ernie (Baidu), Puter.js (ingyenes, böngészőből),
Pollinations (ingyenes, szerveroldali proxy-val), HuggingFace, Together AI,
OXAlpha (oxalpha.io — integrálva, kulcsra vár) + EGYÉNI szolgáltatók
("Új szolgáltató hozzáadása" gomb — tetszőleges OpenAI-kompatibilis végpont).
Lokális LLM: Ollama, LM Studio, GPT4All (TTS/embedding modellek kiszűrve,
300mp timeout, éjjeli műszak ütem 5 perc).

ARCHITEKTÚRA (3 szint):
- Story Alive app: Vite + React + TypeScript, Express szerver — 3001-es port
  (NODE_ENV=production, bun server.ts; dev: tsx watch server.ts)
- Next.js wrapper: 3000-es port — iframe-be ágyazza a SA appot a gateway-en
  keresztül (/?XTransformPort=3001). Az /api/sa route ELINDÍTJA a SA szervert
  a next-server gyermekfolyamataként (túléli a bash munkamenetet).
- Caddy gateway: 81-es port — a ?XTransformPort=<port> query alapján routing.
  Alapértelmezés (query nélkül): 3000 (Next.js). ?XTransformPort=3001: SA app.

FÁJL-ÚTVONALAK (ebben a konténerben):
- SA forrás:        /home/z/my-project/storyalive/
- Next.js wrapper:  /home/z/my-project/ (src/app/..., Caddyfile, start-servers.py)
- Konfiguráció:     /home/z/my-project/storyalive/config/ai_config.json
  (API kulcsok + provider beállítások — NEM része ennek a mentésnek, sablon lent)
- Felhasználói projektek: /home/z/my-project/storyalive/config/projects/*.json
  (NEM része ennek a mentésnek — a tartalom nem kerül bele!)
"""

DEPENDENCIES = """
================================================================================
2. FÜGGŐSÉGEK
================================================================================

A Story Alive függőségei (storyalive/package.json — teljes tartalom a fájl-
szekcióban):

FUTÁSIDEJŰ (dependencies):
- react, react-dom ^19.2.3          — UI keretrendszer
- @google/genai ^1.36.0             — Google Gemini SDK
- @heyputer/puter.js ^2.2.15        — Puter.js ingyenes AI (böngésző)
- express ^5.2.1 + body-parser      — Express szerver (3001)
- http-proxy-middleware ^3.0.0      — proxy (képgenerálás, LLM proxy)
- archiver ^7.0.1 + jszip ^3.10.1   — ZIP export/mentés
- docx ^9.5.1, mammoth ^1.11.0      — DOCX írás/olvasás
- file-saver ^2.0.5                 — kliens oldali letöltés
- html2canvas ^1.4.1                — HTML→kép (borító export)
- lamejs ^1.2.1                     — MP3 kódolás (hangoskönyv)
- localforage ^1.10.0               — IndexedDB (auto backup)
- tailwindcss ^4.0.0 + @tailwindcss/vite — styling
- tsx ^4.21.0                       — TS futtatás (dev szerver)

FEJLESZTŐI (devDependencies):
- vite ^6.2.0, @vitejs/plugin-react — build rendszer
- typescript ~5.8.2                 — típusok
- @types/react, @types/react-dom, @types/node, @types/express, @types/archiver,
  @types/body-parser, @types/jszip  — típusdefiníciók
- jsdom ^29.1.1                     — szerkesztő DOM tesztekhez
- ts-node ^10.9.2                   — Node TS futtatás

A Next.js wrapper függőségei (nextjs-wrapper/package.json — teljes tartalom a
fájlszekcióban): Next.js 16, React 19, TypeScript 5, Tailwind CSS 4,
Prisma (SQLite, a konténer sajátDB — az SA app NEM használja), shadcn/ui
komponenskészlet, lucide-react ikonok.

FONTOS PARANCSOK (SA könyvtárban):
- bun install                        — függőségek telepítése
- bun run dev                        — fejlesztői mód (tsx watch server.ts)
- ./node_modules/.bin/vite build     — production build (dist/)
- python3 patch_assets.py            — post-build gateway patch (kötelező!)
- bun run lint                       — tsc --noEmit típusellenőrzés
"""

REBUILD = """
================================================================================
3. ÚJRAÉPÍTÉSI INSTRUKCIÓK (LÉPÉSRŐL LÉPÉSRE)
================================================================================

A TXT formátum: minden fájl blokkja így néz ki:
  ================================... (80 darab '=')
  FÁJL: <elérési út>
  MÉRET: <karakterek száma>
  SOROK: <sorok száma>
  ================================... (80 darab '=')
  <fájl teljes tartalma>

1) KÖNYVTÁRAK LÉTREHOZÁSA:
   mkdir -p storyalive/components/editor/utils \\
            storyalive/services/ai storyalive/services/i18n \\
            storyalive/config/projects storyalive/public

2) FÁJLOK VISSZAÍRÁSA:
   - A "FÁJL: ..." fejlécben lévő utat a storyalive/ gyökérhez képest
     értelmezve mentsd a tartalmat (pl. "FÁJL: App.tsx" -> storyalive/App.tsx).
   - A "FÁJL: nextjs-wrapper/..." útvonalak a NEXT.JS PROJEKT gyökerébe
     kerülnek (pl. "nextjs-wrapper/src/app/page.tsx" -> src/app/page.tsx).
   - Egy Python kinyerő script mintája (a chat-ben korábban átadott
     extract_files.py logikája): blokkonként olvasd a "FÁJL:" sorokat,
     a két '=' elválasztó közti tartalmat írd a megadott útvonalra.

3) ÜRES KONFIGURÁCIÓ (config/ai_config.json):
   A mentés végén található "config/ai_config.json (SABLON — üres)" blokk
   tartalmát másold a storyalive/config/ai_config.json fájlba.
   Ez NEM tartalmaz API kulcsokat — az app Beállítások menüjében
   adhatod meg újra a saját kulcsaidat.

4) TELEPÍTÉS ÉS BUILD (storyalive/):
   cd storyalive
   bun install
   ./node_modules/.bin/vite build

5) POST-BUILD PATCH (KÖTELEZŐ a gateway proxynál):
   python3 patch_assets.py
   — Ez a dist/assets/*.js fájlokban a relatív importokhoz
     (from"./foo.js" és __vite__mapDeps) hozzáadja a ?XTransformPort=3001
     query-t, mert a JS modul importok NEM öröklik a HTML query-jét.
     Enélkül a gateway 404-es hibákat ad a chunk betöltéseknél.

6) SZERVER INDÍTÁSA:
   NODE_ENV=production PORT=3001 bun server.ts
   (A szerver "::" hoston figyel — IPv6 dual-stack, hogy a Caddy elérje.)

7) NEXT.JS WRAPPER (ha a preview iframe-be kell):
   - A nextjs-wrapper/ fájlok a Next.js projekt gyökerébe valók.
   - Az /api/sa route elindítja a SA szervert (spawn, detach).
   - A / route iframe-be ágyazza az appot: /?XTransformPort=3001&_t=<bust>.
   - A Caddyfile a gateway konfig (81-es port, query alapú routing).
     MEGJEGYZÉS: a konténerben a /app/Caddyfile root tulajdon — onnan nem
     módosítható; a nextjs-wrapper/Caddyfile referenciaként szolgál.

8) ELLENŐRZÉS:
   - SA app: http://localhost:3001 (vagy gateway: :81/?XTransformPort=3001)
   - Health: http://localhost:3001/api/provider-health/pollinations
   - Export TXT: http://localhost:3001/api/export-txt (app saját mentés)
   - Export ZIP: http://localhost:3001/api/export-zip
   - List source files: http://localhost:3001/api/list-source-files

9) FEJLESZTŐI MÓD (opcionális, HMR helyett watch):
   bun run dev   (tsx watch server.ts — automatikus újraindítás)

10) AZ APP SAJÁT MENTÉS FUNKCIÓI (Beállítások modul):
   - "Export TXT-be" gomb -> /api/export-txt: ÖSSZES forrásfájl egy TXT-ben
     (a config/ és dist/ kizárásával), fejlécekkel, függőségekkel.
   - "Teljes mentés ZIP" gomb -> /api/export-zip: teljes forrás ZIP-ben
     (storyalive/ + nextjs-wrapper/ + README).
"""

KNOWN_ISSUES = """
================================================================================
4. EDDIG ISMERT HIBÁK ÉS MEGOLdÁSAIK
================================================================================
 státusz: [JAVÍTVA] / [NYITOTT] / [FIGYELMEZTETÉS]

[1] Pollinations "várj 30/45mp" hibák — [JAVÍTVA, több körben]
    Tünetek: 402 "Free limit 1/45mp/IP", soft rate limit HTTP 200-ban
    ("Please wait ..." szöveg a válaszban), 400 "exhausted output token limit".
    Megoldás:
    - callPollinations: POST https://text.pollinations.ai/ (nyers szöveg válasz,
      seed paraméterrel); a gen.pollinations.ai végpont teljesen eltávolítva.
    - 402 esetén 46 másodperc várakozás, feketelista NÉLKÜL (a modell marad).
    - fetchPollinationsModels: GET /models — a listában a "name" mező a kulcs,
      NEM az "id" (!). A gen.pollinations.ai/model-list hívás törölve.
    - Soft rate limit (HTTP 200 + "wait" szöveg): 46mp várakozás és újrapróbálás.
    - "exhausted output token limit": rövidebb prompt, csökkentett max_tokens,
      majd újrapróbálás.
    - Throttle: concurrency 1, minimum 2 perc várakozás batch-ek között.
      A beállított várakozást a rendszer MINDIG betartja — érvényes válasz
      esetén sem rövidíti le (felhasználói kérés).

[2] Reasoning modellek (nvidia/nemotron-*) üres válasz — [JAVÍTVA]
    Tünet: "Kapcsolat sikeres, de nem adott választ" / "Üres válasz érkezett",
    content: null + finish_reason: "length" (a gondolkodás minden tokent
    elhasznált).
    Megoldás:
    - testConnection: max_tokens 200 -> 4000; reasoning mező fallback
      (ha content üres, a reasoning mezőből nyerünk szöveget).
    - getAIEditSuggestions: max_tokens 8000 -> 16000.
    - reasoningExhausted flag: finish_reason "length" + üres content esetén
      egyértelmű magyar hibaüzenet (kisebb csomag / nem-reasoning modell /
      nagyobb max_tokens), amely a fallback-rendszerbe kerül.

[3] 402 kredit félreértelmezés — [JAVÍTVA]
    A ':free' modellek kvóta limitje és a fizetős modellek kredit hiánya
    mostantól eltérő üzenetet kap ("átmenetileg nem elérhető kvóta miatt" vs.
    "nincs elég kredit ezen a fizetős modellhez — válassz ':free' modellt
    vagy töltsd fel a kreditedet").

[4] AI beállítások újraindítás után elvesztek — [JAVÍTVA (2 körben)]
    Első kör: auto-szinkron a backend-del (autoSyncAIConfig, smaragdkártya a
    Beállítások modulban). Hibásan a MODELLVÁLASZTÓT is felülírta.
    Második kör: a modellválasztók külön localStorage kulcsba kerültek
    ("ai_model_preferences"); extractModelPreferences / applyModelPreferences
    (csak üres helyi mezőt tölt); stripSensitiveSettings ismét strippeli a
    modellmezőket a provider_settings-ből. Így a beállítások megmaradnak, de a
    kézi modellválasztást NEM írják felül.

[5] Csomagbontás csonka mondatokat eredményezett — [JAVÍTVA]
    A csomagoló most a teljes tartalmat dolgozza fel; soha nem vág csonka
    mondatot; a zavaró elemeket (megjegyzés, script, kép) kiszűri a csomag
    elkészítése előtt (ContentSanitizer + aiText csomagolási logika).

[6] "Szükségtelen a javítás" javaslatok — [JAVÍTVA]
    Prompt-szinten tiltva (a modell ne javasoljon felesleges javítást), ÉS
    post-filter szűri ki az ilyen válaszokat, ha mégis előfordulnak.

[7] Formázó: színezés/kép beillesztése — [JAVÍTVA]
    Alapból a formázó nem színez és nem illeszt be képet; EGYÉDI UTASÍTÁSRA
    (a felhasználó explicit kérésére) engedélyezett a színezés és a
    kép-beillesztés (TextEditorColorizeModal + formázó prompt).

[8] Helyi modellek listája TTS/embedding modelleket tartalmazott — [JAVÍTVA]
    A lokális LLM (Ollama/LM Studio/GPT4All) modelllistájából a TTS és
    embedding modellek ki vannak szűrve; a hívások 300mp timeout-ot kapnak;
    éjjeli műszak ütem: 5 perc.

[9] Könyvkötő belív margó-betűvágás — [JAVÍTVA]
    Az oldaltörés (EditorLayoutEngine) óvatosabb: nem vág betűket a margóba.
    FELHASZNÁLÓI MEGJEGYZÉS: "nagyon óvatos légy, mert egyébként szép a belív"
    — a jövőbeni belív-módosításoknál a margókat KERÜLNI kell.

[10] Képgenerálás: képek eltűntek / linkként jelentek meg — [JAVÍTVA]
     Három eltűnési hiba (state-szinkron, triggerLayout flag, isTrulyEmpty
     img törlés) + CORS-os URL-visszaadás javítva. Most: szerveroldali proxy
     (/api/image-gen, 120mp timeout, base64) -> canvas fallback ->
     placeholder. Az AI Író/képregény/borító valódi base64 képet kap,
     nem URL-t és nem placeholder-t.

[11] "Cannot POST" hiba (AI Író, hosszú prompt) — [JAVÍTVA]
     A Pollinations hívás mindig a POST https://text.pollinations.ai/openai/v1/
     chat/completions végpontra megy (system prompt támogatással); a GET
     URL-es hívás csak rövid fallback.

[12] Gateway proxy 404 a JS chunkokra — [JAVÍTVA]
     patch_assets.py (post-build): a dist JS-ek relatív importjaihoz és a
     __vite__mapDeps listákhoz hozzáadja a ?XTransformPort=3001 query-t.
     Az index.html-ben lévő korai script a fetch/XHR/DOM-injektálásokat
     írja át. A vite.config.ts gatewayProxyPlugin a HTML src/href-jét
     módosítja build közben.

[13] Hydration error (cache-bust időbélyeg) — [JAVÍTVA]
     A page.tsx-ben a kezdeti érték fix 0, és csak a useEffect-ben frissül
     Date.now()-ra (szerver/kliens hydration-kor azonos értéket lát).

[14] Konténer újraindítás törli a fájlokat — [FIGYELMEZTETÉS]
     A konténer újraindítása a korábbi munkamenet fájlait törölheti.
     Ellenintézkintések: rendszeres TXT/ZIP mentések (ez a fájl is az),
     worklog.md (Task ID-napló), MODOSITASI_NAPLO.md (recovery dokumentum),
     autoBackup a config/projects-hez (localforage + /api/save-project).

[15] OXAlpha (oxalpha.io) — [NYITOTT: KULCSRA VÁR]
     A szolgáltató ellenőrizve és INTEGRÁLVA a provider-listába, de a
     felhasználó még nem adott meg API kulcsot. A Beállítások menüben
     megadható; ezután a health check ki tudja próbálni.

[16] Llama 3 8b "lexy" használhatatlan javaslatai — [NYITOTT, UTOLSÓ JELENTÉS]
     A legutolsó felhasználói visszajelzés: a Llama 3 8b lexy modell
     használhatatlan javaslatokat ad (a session ezen a ponton szakadt meg).
     Még NINCS megoldva — újraépítés után először ezt kell kivizsgálni:
     pr. a testConnection válasza, a getAIEditSuggestions JSON struktúra,
     a modell max_tokens / kontextus limitjei (8b: rövidebb csomag kell,
     aiChunkSize csökkentése), illetve a fallback-rendszer viselkedése.

[17] Puter.js substring hiba — [JAVÍTVA]
     A Puter modell ID-k prefix nélküliek; a local: prefix kezelés, a
     models/ prefix eltávolítás és az inferProviderFromModelId prefix
     felismerés javítva.

[18] A futó Next.js dev szerver duplikált indulása — [FIGYELMEZTETÉS]
     Tünet: "EADDRINUSE :::3000" a dev.log-ban. Ok: két dev-példány
     indult volna; a második automatikusan kilépett, az első tovább fut.
     Teendő: mindig ellenőrizd, hogy fut-e már a szerver (ss -tlnp), és
     csak egy példányt indíts.
"""

SETTINGS = """
================================================================================
5. BEÁLLÍTÁSOK ÉS KONFIGURÁCIÓ
================================================================================

API KULCSOK TÁROLÁSA:
- A kulcsok a BÖNGÉSZŐ localStorage-jában élnek (soha nem kerülnek a
  forrásba), ÉS a Beállítások modul "mentés" gombjával a szerverre is
  elmenthetők: config/ai_config.json (/api/save-ai-config, /api/load-ai-config).
  Ez a fájl NEM része ennek a mentésnek (biztonság) — sablon a fájl-
  szekció végén. Újratelepítés után a Beállítások menüben kell újra megadni.
- A kulcsok listája a Beállítások modulban szolgáltatónként megadható:
  Google, OpenAI, OpenRouter, DeepSeek, Grok, Mistral, Qwen, GLM, Kimi,
  Ernie, HuggingFace, Together AI, OXAlpha + egyéni szolgáltatók.

PROVIDER BEÁLLÍTÁSOK (providerSettings):
- defaultTextModel / defaultImageModel / activeModelId: "auto" esetén a
  getBestModelForTask választ (van kulcs -> a provider saját modellje;
  nincs kulcs -> Pollinations statikus modellek: openai, mistral, llama).
- allowMatureContent: 18+ mód (felnőtt tartalom generálás engedélyezése).
- aiChunkSize: 9500 karakter (csomagolási méret a hosszú szövegeknél).
- autoBackupEnabled: automatikus biztonsági mentés (localforage).
- localLLM*: lokális LLM (Ollama/LM Studio/GPT4All, URL, auto-connect).
- editorPaperColor: szerkesztő papírszín.

MODELLVÁLASZTÁS 3 SZINTJE:
1. Globális modell (ModelManager / providerSettings.activeModelId).
2. Feladat-specifikus választás — localStorage "ai_model_preferences" kulcs
   (pl. fix -> mistral, format -> gemini). A szinkronizáció NEM írja felül
   a kézzel választott modellt (extractModelPreferences/applyModelPreferences
   csak üres helyi mezőt tölt).
3. PROJEKT-specifikus választás — Project.aiModels: Record<string,string>,
   feladatkulcs (fix/expand/continue/proofread/format/story/translation/
   analysis) -> modell ID. A projekt mentésével együtt tárolódik, és
   felülírja a globális beállítást AZON a projekten.

THROTTLE / RATE LIMIT (Pollinations):
- concurrency 1; batch-ek között minimum 2 perc.
- A beállított várakozást a rendszer MINDIG betartja, érvényes válasz
  esetén sem rövidíti le (felhasználói kérés).

ÉJJELI MŰSZAK: helyi modellekkel dolgozik, ütem 5 perc, 300mp timeout.

TTS / HANGOSKÖNYV: Web Speech API alap (böngésző), MP3 export lamejs-szel;
a hang- és videó TESZTEK VALÓDI médiát generálnak (nem szöveges választ
fogadnak el sikeresnek).

AI SEGÉDEK FINOMHANGOLÁSA (Gemini-változat specifikációja szerint):
- Pollinations végpontok egységesítve (text.pollinations.ai).
- Tisztító szűrők: a válaszokból a reasoning-kísérőszöveg, a JSON-burkoló
  és a felesleges magyarázatok levágásra kerülnek.
- Magyar promptok: minden AI segéd magyar nyelvű rendszer-promptot kap.

EXPRT/MENTÉS FUNKCIÓK (Beállítások modul):
- TXT export: /api/export-txt — minden forrásfájl egy TXT-ben.
- ZIP mentés: /api/export-zip — teljes forrás ZIP-ben.
- Auto backup: config/projects automatikus mentése.
"""

USER_NOTES = """
================================================================================
6. FELHASZNÁLÓI MEGJEGYZÉSEK ÉS ALAPELVEK (FONTOS!)
================================================================================

ALAPELVEK (a teljes együttműködésre érvényesek):
1. MAGYAR NYELV — minden kommunikáció, UI-szöveg, prompt és dokumentáció
   magyar nyelven történik.
2. STABILITÁS A DIZÁJN ELŐTT — a megbízható működés fontosabb, mint az
   esztétika. Új funkció beépítése előtt a meglévő dolgok stabil működését
   kell garantálni.
3. FUNKCIÓT TILLOS ENGEDÉLY NÉLKÜL TÖRÖLNI — semmilyen meglévő funkció
   nem törölhető "takarítás" címén.
4. TELJES KÓD — a válaszokban mindig a teljes, másolható kód szerepeljen,
   nem töredékek vagy "..." rövidítések.
5. ŐSZINTESÉG — ha valami nem működik vagy nem sikerült, azt egyértelműen
   jelezni kell; nem szabad késznek nyilvánítani ellenőrizetlen munkát.

SPECIFIKUS MEGJEGYZÉSEK (idézetszerűen):
- Belív: "nagyon óvatos légy, mert egyébként szép a belív" — a Könyvkötő
  belív-módosításainál a margókat mindig kerülni kell.
- Csomagbontás: soha ne legyen csonka mondat; a teljes tartalmat fel kell
  dolgozni; a zavaró elemeket (megjegyzés/script/kép) tisztítani kell.
- Formázó: csak EGYÉDI UTASÍTÁSRA színezzen / illesszen be képet.
- "Szükségtelen a javítás" javaslatokat ne tegyen a modell (prompt + filter).
- Throttle: "a beállított várakozást a rendszer mindig betartja" — érvényes
  válasz esetén sem lehet rövidíteni.
- Hang/videó teszt: a teszt VALÓDI médiát generáljon, a szöveges válasz nem
  elfogadható sikerként.
- AI beállítások: újraindítás után is maradjanak meg, DE a modellválasztót
  soha ne írják felül (külön ai_model_preferences kulcs).
- Feladat-specifikus modellválasztás: pl. javítás -> mistral, formázás ->
  gemini; emellett PROJEKT-specifikus modellválasztás is legyen (Project.aiModels).
- AI Író: legyen választó "szerkesztő-tartalom alapján" vs. "teljesen
  izolált" mód között.
- Together AI integrálása + "Új szolgáltató hozzáadása" gomb (egyéni,
  OpenAI-kompatibilis végpontokhoz).
- OXAlpha: integrálva, kulcsra vár (a felhasználó később megadja).
- Modell-visszajelzés: a Llama 3 8b "lexy" használhatatlan javaslatokat ad
  (utolsó jelentés; még nyitott — lásd az ismert hibáknál #16).

MUNKA MENETE (mint szokás):
- Task ID-nként naplózás a worklog.md-be; a konténer-újrakezdés után a
  worklog + MODOSITASI_NAPLO + ez a mentés együttesen biztosítják a
  folytonosságot.
- 15 perces automatikus webDevReview cron fut (hibajavítás + fejlesztés).
"""


def build_header(sa_files, nx_files):
    now = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    total_size = 0
    for _, fp in sa_files + nx_files:
        try:
            total_size += os.path.getsize(fp)
        except OSError:
            pass

    lines = []
    bar = '=' * 80
    lines.append(bar)
    lines.append('STORY ALIVE — TELJES FORRÁSMENTÉS (FELHASZNÁLÓI TARTALOM NÉLKÜL)')
    lines.append(f'Készült: {now}')
    lines.append(f'Forrásfájlok száma: {len(sa_files) + len(nx_files) + 2} (+2 sablon)')
    lines.append(f'Források összmérete: ~{total_size // 1024} KB')
    lines.append(bar)
    lines.append('')
    lines.append('EZ A MENTÉS TARTALMAZZA:')
    lines.append('  1. Áttekintés és architektúra')
    lines.append('  2. Függőségek (mindkét package.json)')
    lines.append('  3. Újraépítési instrukciók lépésről lépésre')
    lines.append('  4. Eddig ismert hibák és megoldásaik')
    lines.append('  5. Beállítások és konfiguráció leírása')
    lines.append('  6. Felhasználói megjegyzések és alapelvek')
    lines.append('  7. Fájljegyzék (mérettel, sorszámmal)')
    lines.append('  8. AZ ÖSSZES FORRÁSFÁJL TELJES TARTALMA')
    lines.append('')
    lines.append('EZ A MENTÉS NEM TARTALMAZZA (tudatosan):')
    lines.append('  • config/projects/*.json — FELHASZNÁLÓI PROJEKTEK (történetek)')
    lines.append('  • config/ai_config.json — API KULCSOK (üres sablon mellékelve)')
    lines.append('  • node_modules/, dist/, .next/, bun.lock — építési termékek')
    lines.append('  • korábbi mentési TXT fájlok (önduplikáció elkerülése)')
    lines.append('')

    lines.append(OVERVIEW.rstrip('\n'))
    lines.append('')
    lines.append(DEPENDENCIES.rstrip('\n'))
    lines.append('')
    lines.append(REBUILD.rstrip('\n'))
    lines.append('')
    lines.append(KNOWN_ISSUES.rstrip('\n'))
    lines.append('')
    lines.append(SETTINGS.rstrip('\n'))
    lines.append('')
    lines.append(USER_NOTES.rstrip('\n'))
    lines.append('')

    lines.append('=' * 80)
    lines.append('7. FÁJLJEGYZÉK')
    lines.append('=' * 80)
    lines.append('')
    idx = 1
    for rel_path, full_path in sa_files:
        try:
            size = os.path.getsize(full_path)
        except OSError:
            size = 0
        lines.append(f'  {idx:3d}. {rel_path}  ({size} bájt)')
        idx += 1
    for display_path, full_path in nx_files:
        try:
            size = os.path.getsize(full_path)
        except OSError:
            size = 0
        lines.append(f'  {idx:3d}. {display_path}  ({size} bájt)')
        idx += 1
    lines.append(f'  {idx:3d}. config/ai_config.json (SABLON — üres)')
    idx += 1
    lines.append(f'  {idx:3d}. config/projects/.gitkeep (üres)')
    lines.append('')
    lines.append('=' * 80)
    lines.append('8. AZ ALÁBBI FÁJLOK TELJES TARTALMA KEZDŐDIK')
    lines.append('=' * 80)
    lines.append('')
    return '\n'.join(lines)


def write_file_block(out, rel_path, content):
    content = redact_secrets(content)
    size = len(content)
    n_lines = content.count('\n') + (0 if content.endswith('\n') else 1)
    out.write('=' * 80 + '\n')
    out.write(f'FÁJL: {rel_path}\n')
    out.write(f'MÉRET: {size} karakter\n')
    out.write(f'SOROK: {n_lines}\n')
    out.write('=' * 80 + '\n')
    out.write(content)
    if not content.endswith('\n'):
        out.write('\n')
    out.write('\n')


def main():
    sa_files = collect_sa_files()
    nx_files = collect_nx_files()

    print(f'Story Alive fájlok: {len(sa_files)}', file=sys.stderr)
    print(f'Next.js wrapper fájlok: {len(nx_files)}', file=sys.stderr)

    os.makedirs(os.path.dirname(OUTPUT), exist_ok=True)

    with open(OUTPUT, 'w', encoding='utf-8') as out:
        out.write(build_header(sa_files, nx_files))

        for rel_path, full_path in sa_files:
            try:
                with open(full_path, 'r', encoding='utf-8') as f:
                    content = f.read()
                write_file_block(out, rel_path, content)
            except Exception as e:
                print(f'  ! HIBA: {rel_path}: {e}', file=sys.stderr)

        for display_path, full_path in nx_files:
            try:
                with open(full_path, 'r', encoding='utf-8') as f:
                    content = f.read()
                write_file_block(out, display_path, content)
            except Exception as e:
                print(f'  ! HIBA: {display_path}: {e}', file=sys.stderr)

        # Sablonok
        write_file_block(out, 'config/ai_config.json (SABLON — üres)', AI_CONFIG_TEMPLATE)
        write_file_block(out, 'config/projects/.gitkeep', '')

        out.write('=' * 80 + '\n')
        out.write('MENTÉS VÉGE\n')
        out.write(f'Ez a fájl a Story Alive teljes forrásmentése ({DATE_STR}).\n')
        out.write('Felhasználói tartalmat és API kulcsokat nem tartalmaz.\n')
        out.write('=' * 80 + '\n')

    total_size = os.path.getsize(OUTPUT)
    n_files = len(sa_files) + len(nx_files) + 2
    print(f'\nKÉSZ: {OUTPUT}', file=sys.stderr)
    print(f'Összméret: {total_size} bájt (~{total_size // 1024} KB)', file=sys.stderr)
    print(f'Fájlok száma (sablonokkal): {n_files}', file=sys.stderr)


if __name__ == '__main__':
    main()
