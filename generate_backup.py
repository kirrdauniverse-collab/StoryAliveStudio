#!/usr/bin/env python3
"""
Story Alive — Ismételt biztonsági mentés generátor.

Ez a script egyetlen szöveges fájlt hoz létre, amely tartalmazza:
- Az app bemutatását és újraépítési instrukciókat
- A könyvtár-struktúrát
- Az összes forráskódot (kód, konfiguráció, scriptek)
- Építési és futtatási információkat

KIHAGYJA a felhasználói tartalmakat:
- config/projects/*.json (felhasználói projektek — több millió karakter!)
- config/ai_config.json (felhasználói beállítások, API kulcsok)
- node_modules/, dist/, .next/
- naplófájlok, ideiglenes fájlok

A mentés formátuma kompatibilis az eredeti mentéssel (FÁJL: path + MÉRET + SOROK + tartalom),
így ugyanazzal a scripttel újraépíthető (extract_files.py).
"""
import os
import sys
import re
from datetime import datetime

# A storyalive projekt gyökere
SA_DIR = os.environ.get('SA_BACKUP_ROOT', '/home/z/my-project/storyalive')
# A Next.js projekt gyökere (a preview iframe és a SA szerver indító route)
NX_DIR = os.environ.get('SA_BACKUP_NX_ROOT', '/home/z/my-project')
# A kimeneti fájl
OUTPUT = os.environ.get('SA_BACKUP_OUTPUT', '/home/z/my-project/download/storyalive_backup_no_user_data.txt')

# Kizárt fájlok/könyvtárak (felhasználói tartalom, építési termékek, naplók)
EXCLUDED_DIRS = {
    'node_modules', 'dist', '.next', '.git', 'backup_restore',
    'temp_docx', '.agent', '.kilo', '.kilocode', '.superdesign',
    'migrated_prompt_history', '_archive',
}
EXCLUDED_FILES = {
    'sa-server.log', 'sa-server2.log', 'extract_files.py', 'check_mismatches.py',
    'bun.lock', 'dev.log',
}

# Kizárt specifikus fájlok (felhasználói tartalom)
EXCLUDED_PATHS = {
    # Felhasználói projektek — több millió karakter!
    'config/projects/loaded-1767973645973.json',
    'config/projects/loaded-1767976131374.json',
    'config/projects/project-1782731751977.json',
    'config/projects/project-1790618667951.json',
    'config/projects/project-1790701854744.json',
    'config/projects/project-1790704245888.json',
    'config/projects/project-1790708977878.json',
    'config/projects/project-1790709015166.json',
    'config/projects/project-1790850113271.json',
    'config/projects/project-1791114394361.json',
    'config/projects/project-1791175951544.json',
    'config/projects/project-1791184827587.json',
    # Felhasználói AI beállítások (API kulcsok, providerSettings)
    'config/ai_config.json',
}

# Beillesztendő fájlkiterjesztések
INCLUDE_EXTENSIONS = {
    '.ts', '.tsx', '.js', '.jsx', '.css', '.html', '.json', '.md', '.py',
    '.mjs', '.cjs',
}

# Next.js integrációs fájlok (a preview iframe és a SA szerver indító route)
NX_FILES = [
    ('nextjs-integration/src/app/page.tsx', 'src/app/page.tsx'),
    ('nextjs-integration/src/app/api/sa/route.ts', 'src/app/api/sa/route.ts'),
    ('nextjs-integration/src/app/layout.tsx', 'src/app/layout.tsx'),
    ('nextjs-integration/Caddyfile', 'Caddyfile'),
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
    """Igaz, ha a fájlt ki kell hagyni."""
    if filename in EXCLUDED_FILES:
        return True
    if rel_path in EXCLUDED_PATHS:
        return True
    # A config/projects/ összes fájlát kihagyjuk (biztonság)
    if rel_path.startswith('config/projects/'):
        return True
    # config/ai_config.json — kihagyjuk, de generálunk egy sablont helyette
    if rel_path == 'config/ai_config.json':
        return True
    return False


def collect_sa_files():
    """Összegyűjti a storyalive projekt forrásfájljait."""
    files = []
    for root, dirs, filenames in os.walk(SA_DIR):
        # Szűrjük a kizárt könyvtárakat
        dirs[:] = [d for d in dirs if d not in EXCLUDED_DIRS and not d.startswith('.')]
        for fname in sorted(filenames):
            ext = os.path.splitext(fname)[1].lower()
            if ext not in INCLUDE_EXTENSIONS:
                continue
            full_path = os.path.join(root, fname)
            if os.path.islink(full_path):
                continue
            rel_path = os.path.relpath(full_path, SA_DIR)
            rel_path = rel_path.replace(os.sep, '/')
            if should_exclude(rel_path, fname):
                continue
            files.append((rel_path, full_path))
    files.sort(key=lambda x: x[0])
    return files


def collect_nx_files():
    """Összegyűjti a Next.js integrációs fájlokat."""
    files = []
    for display_path, actual_rel in NX_FILES:
        full_path = os.path.join(NX_DIR, actual_rel)
        if os.path.isfile(full_path):
            files.append((display_path, full_path))
        else:
            print(f'FIGYELEM: Nem található: {full_path}', file=sys.stderr)
    return files


def generate_template_files():
    """Generálja a sablon fájlokat (üres config/ai_config.json, config/projects/.gitkeep)."""
    templates = []
    # Üres ai_config.json sablon
    templates.append(('config/ai_config.json (SABLON — üres)', None, json_template_ai_config()))
    # config/projects/.gitkeep
    templates.append(('config/projects/.gitkeep', None, ''))
    return templates


def json_template_ai_config():
    """Üres sablon a config/ai_config.json számára."""
    return '''{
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


def build_header(sa_files, nx_files, templates):
    """Fejléc és instrukciók generálása."""
    now = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    total_files = len(sa_files) + len(nx_files) + len(templates)
    total_size = 0
    for _, fp in sa_files:
        try:
            total_size += os.path.getsize(fp)
        except:
            pass
    for _, fp in nx_files:
        try:
            total_size += os.path.getsize(fp)
        except:
            pass

    header = []
    header.append('=' * 80)
    header.append('STORY ALIVE — ISMÉTELT BIZTONSÁGI MENTÉS (FELHASZNÁLÓI ADAT NÉLKÜL)')
    header.append(f'Dátum: {now}')
    header.append(f'Fájlok száma: {total_files}')
    header.append(f'Összméret: ~{total_size // 1024} KB')
    header.append('=' * 80)
    header.append('')
    header.append('=' * 80)
    header.append('ÚJRAÉPÍTÉSI INSTRUKCIÓK')
    header.append('=' * 80)
    header.append('')
    header.append('1. AZ APP BEMUTATÁSA')
    header.append('-' * 40)
    header.append('')
    header.append('A Story Alive egy átfogó kreatív író alkalmazás, amely AI-támogatással')
    header.append('segít könyveket írni, hangoskönyveket gyártani, képregényeket és')
    header.append('filmjeleneteket készíteni, valamint játékokat tervezni.')
    header.append('')
    header.append('Főbb modulok:')
    header.append('- TextEditor — AI-támogatú szövegszerkesztő (javítás, bővítés, folytatás, korrektúra, formázás)')
    header.append('- BookBinder — könyvkötés és exportálás (borító, belső oldalak, ISBN vonalkód)')
    header.append('- ComicCreator — képregény készítés AI illusztrációkkal')
    header.append('- AudiobookCreator — hangoskönyv gyártás (TTS, karakterhangok, fejezetek)')
    header.append('- MovieMaker — filmjelenet vizualizáció')
    header.append('- GameCreator — HTML5 játék generálás AI-val')
    header.append('- AIGenerator — AI író asszisztens (történet, fordítás, elemzés)')
    header.append('')
    header.append('AI szolgáltatók: Google (Gemini), OpenAI, DeepSeek, Grok (xAI), Mistral,')
    header.append('Qwen, GLM (Zhipu), Kimi (Moonshot), Ernie (Baidu), Puter.js, OpenRouter,')
    header.append('Pollinations, HuggingFace. Lokális LLM: Ollama, LM Studio, GPT4All.')
    header.append('')
    header.append('2. RENDSZERKÖVETELMÉNYEK')
    header.append('-' * 40)
    header.append('')
    header.append('- Node.js 18+ (ajánlott 20+) vagy Bun')
    header.append('- Bun a telepítéshez és futtatáshoz (ajánlott)')
    header.append('- Operációs rendszer: Linux, macOS, vagy Windows')
    header.append('- Böngésző: Chromium-alapú (Chrome, Edge, Brave) vagy Firefox')
    header.append('- Internetkapcsolat (felhős AI szolgáltatókhoz)')
    header.append('')
    header.append('3. KÖNYVTÁR-STRUKTÚRA')
    header.append('-' * 40)
    header.append('')
    header.append('storyalive/')
    header.append('├── App.tsx                    # Fő alkalmazás komponens')
    header.append('├── index.tsx                  # React belépési pont')
    header.append('├── index.html                 # HTML belépési fájl')
    header.append('├── index.css                  # Globális CSS')
    header.append('├── server.ts                  # Express + Vite szerver')
    header.append('├── types.ts                   # TypeScript típusdefiníciók')
    header.append('├── vite.config.ts             # Vite konfiguráció (gateway proxy plugin)')
    header.append('├── tsconfig.json              # TypeScript konfiguráció')
    header.append('├── package.json               # Függőségek és scriptek')
    header.append('├── metadata.json              # App metaadatok')
    header.append('├── proxy3000.ts               # Proxy szerver (opcionális)')
    header.append('├── patch_assets.py            # Post-build JS import patcher (gateway proxy)')
    header.append('├── README.md, AGENTS.md, ...   # Dokumentáció')
    header.append('├── components/                # React komponensek')
    header.append('│   ├── TextEditor.tsx         # Szövegszerkesztő (fő)')
    header.append('│   ├── TextEditorToolbar.tsx   # Szerkesztő eszköztár')
    header.append('│   ├── TextEditorColorizeModal.tsx # Festőmód (paint mode)')
    header.append('│   ├── editor/                # Szerkesztő belső modulok')
    header.append('│   │   ├── ContentSanitizer.ts # Tartalom tisztító (wrapRangeWithInstruction)')
    header.append('│   │   ├── EditorLayoutEngine.ts # Oldaltörés motor')
    header.append('│   │   └── SearchManager.ts   # Keresés')
    header.append('│   └── ...                    # További komponensek')
    header.append('├── services/                  # Szolgáltatások')
    header.append('│   ├── ai/                    # AI modulok')
    header.append('│   │   ├── aiBase.ts          # AI alap (provider, kulcsok)')
    header.append('│   │   ├── useTextEditorAI.ts # TextEditor AI hook (STOP, auto-resume)')
    header.append('│   │   └── ...                # További AI modulok')
    header.append('│   ├── i18n/                  # Nemzetköziesítés (HU/EN/DE/FR)')
    header.append('│   └── ...                    # További szolgáltatások')
    header.append('├── config/')
    header.append('│   ├── ai_config.json (SABLON)# AI beállítások (ÜRES — lásd lent)')
    header.append('│   └── projects/              # Felhasználói projektek (ÜRES — lásd lent)')
    header.append('└── public/                    # Statikus fájlok')
    header.append('')
    header.append('Next.js integráció (a preview ablakhoz):')
    header.append('├── nextjs-integration/')
    header.append('│   ├── src/app/page.tsx       # iframe wrapper (XTransformPort=3001)')
    header.append('│   ├── src/app/api/sa/route.ts# SA szerver indító API route')
    header.append('│   ├── src/app/layout.tsx     # Next.js layout')
    header.append('│   └── Caddyfile              # Gateway proxy konfiguráció')
    header.append('')
    header.append('4. ÚJRAÉPÍTÉSI LÉPÉSEK')
    header.append('-' * 40)
    header.append('')
    header.append('1. HOZZ LÉTRE EGY ÚJ PROJEKT KÖNYVTÁRAT:')
    header.append('   mkdir storyalive')
    header.append('   cd storyalive')
    header.append('')
    header.append('2. MÁSOLD BE A FORRÁSFÁJLOKAT:')
    header.append('   A TXT fájlban minden forrásfájl a következő formátumban van:')
    header.append('   ========... (80 darab =)')
    header.append('   FÁJL: <elérési út>')
    header.append('   MÉRET: <karakterek száma>')
    header.append('   SOROK: <sorok száma>')
    header.append('   ========... (80 darab =)')
    header.append('   <fájl tartalma>')
    header.append('')
    header.append('   Például ha a fejléc "FÁJL: App.tsx", a tartalmat mentsd')
    header.append('   a storyalive/App.tsx fájlba.')
    header.append('   Ha a fejléc "FÁJL: components/TextEditor.tsx", mentsd')
    header.append('   a storyalive/components/TextEditor.tsx fájlba.')
    header.append('   Ha a fejléc "FÁJL: nextjs-integration/src/app/page.tsx",')
    header.append('   mentsd a Next.js projekt src/app/page.tsx fájlba.')
    header.append('')
    header.append('   Hozd létre a szükséges könyvtárakat:')
    header.append('   mkdir -p components/editor/components/editor/utils services/ai services/i18n config/projects public')
    header.append('')
    header.append('3. HOZZ LÉTRE A config/ai_config.json-T (ÜRES SABLON):')
    header.append('   A mentés tartalmaz egy "config/ai_config.json (SABLON — üres)"')
    header.append('   nevű fájlt. Ennek tartalmát másold a config/ai_config.json fájlba.')
    header.append('   Ez egy üres sablon — nem tartalmaz API kulcsokat vagy')
    header.append('   felhasználói beállításokat. Az app indítása után a Beállítások')
    header.append('   menüben adhatod meg a saját kulcsaidat.')
    header.append('')
    header.append('4. HOZZ LÉTRE A config/projects/.gitkeep fájlt:')
    header.append('   A mentés tartalmaz egy "config/projects/.gitkeep" fájlt (üres).')
    header.append('   Ez biztosítja, hogy a config/projects/ könyvtár létezzen.')
    header.append('   Ide kerülnek majd a felhasználói projektek az app futása során.')
    header.append('')
    header.append('5. TELEPÍTSD A FÜGGŐSÉGEKET:')
    header.append('   cd storyalive')
    header.append('   bun install')
    header.append('   (Ez telepíti az összes dependency-t a package.json-ből.)')
    header.append('')
    header.append('6. ÉPÍTSD AZ APPOT (production build):')
    header.append('   ./node_modules/.bin/vite build')
    header.append('   (Ez buildeli a dist/ könyvtárba.)')
    header.append('')
    header.append('7. PATCH-ELD AZ ASSET-EKET (gateway proxy):')
    header.append('   python3 patch_assets.py')
    header.append('   (Ez a script a JS fájlok relatív importjaihoz hozzáadja a')
    header.append('   ?XTransformPort=3001 query-t, hogy a gateway proxy működjön.)')
    header.append('')
    header.append('8. INDÍTSD EL AZ APPOT:')
    header.append('   NODE_ENV=production PORT=3001 bun server.ts')
    header.append('   (A szerver a 3001-es porton fut.)')
    header.append('')
    header.append('9. NEXT.JS INTEGRÁCIÓ (a preview ablakhoz):')
    header.append('   A nextjs-integration/ mappa fájljait másold a Next.js projektbe:')
    header.append('   - src/app/page.tsx → a Next.js src/app/page.tsx fájlba')
    header.append('   - src/app/api/sa/route.ts → a Next.js src/app/api/sa/route.ts fájlba')
    header.append('   - src/app/layout.tsx → a Next.js src/app/layout.tsx fájlba')
    header.append('   - Caddyfile → a Next.js Caddyfile fájlba (a gateway proxy konfig)')
    header.append('')
    header.append('   A Next.js / route egy iframe-be ágyazza a Story Alive appot')
    header.append('   a gateway-en keresztül (/?XTransformPort=3001). Az /api/sa route')
    header.append('   elindítja a Story Alive szervert a next-server gyermekfolyamataként.')
    header.append('')
    header.append('10. ALTERNATÍV: FEJLESZTŐI MÓD (HMR-rel):')
    header.append('    bun run dev')
    header.append('    (tsx watch server.ts — automatikus újraindítás fájlváltozáskor)')
    header.append('')
    header.append('11. TYPESCRIPT ELLENŐRZÉS:')
    header.append('    bun run lint')
    header.append('    (tsc --noEmit — típushibák ellenőrzése build nélkül)')
    header.append('')
    header.append('5. KONFIGURÁCIÓ')
    header.append('-' * 40)
    header.append('')
    header.append('server.ts:')
    header.append('- Port: 3001 (a Next.js API route állítja be PORT=3001 környezeti változóval)')
    header.append('- Host: "::" (IPv6 dual-stack, hogy a Caddy gateway elérje)')
    header.append('- Cache-Control: no-cache (mindig friss)')
    header.append('- API végpontok: /api/save-ai-config, /api/load-ai-config,')
    header.append('  /api/local-llm/proxy, /api/projects, /api/delete-project,')
    header.append('  /api/save-project, /api/load-project/:id, /api/list-projects')
    header.append('')
    header.append('vite.config.ts:')
    header.append('- Port: 3000 (dev módban; production módban a 3001-es portot a server.ts állítja be)')
    header.append('- HMR: kikapcsolva (stabilitás)')
    header.append('- CORS: engedélyezve')
    header.append('- gatewayProxyPlugin: a HTML-ben lévő src/href URL-ekhez hozzáadja a')
    header.append('  ?XTransformPort=3001 query-t (a gateway proxy miatt)')
    header.append('- Build: ES2022, code splitting (react-vendor, ai-vendor, doc-vendor, media-vendor)')
    header.append('')
    header.append('patch_assets.py (post-build script):')
    header.append('- A dist/assets/*.js fájlok relatív importjaihoz (from"./foo.js") és a')
    header.append('  __vite__mapDeps chunk listához hozzáadja a ?XTransformPort=3001 query-t.')
    header.append('- Szükséges, mert a JS modul importok nem öröklik a HTML query-t.')
    header.append('')
    header.append('tsconfig.json:')
    header.append('- Target: ES2022, Module: ESNext, JSX: react-jsx')
    header.append('- moduleResolution: bundler, strict: false (engedékenyebb)')
    header.append('')
    header.append('6. GATEWAY PROXY (Caddy)')
    header.append('-' * 40)
    header.append('')
    header.append('A beépített Caddy gateway a 81-es porton figyel. A query paraméter')
    header.append('XTransformPort=<port> alapján irányítja a kéréseket a megfelelő portra.')
    header.append('- Alapértelmezett (nincs query): a 3000-es portra (Next.js)')
    header.append('- ?XTransformPort=3001: a 3001-es portra (Story Alive)')
    header.append('')
    header.append('A Story Alive app index.html-jében egy korai script felülírja a')
    header.append('fetch/XMLHttpRequest függvényeket és a DOM-ba injektált elemeket,')
    header.append('hogy automatikusan hozzáadják az XTransformPort=3001 query-t.')
    header.append('A vite.config.ts gatewayProxyPlugin-je a HTML statikus src/href-jét')
    header.append('módosítja build közben. A patch_assets.py a JS importokat módosítja.')
    header.append('')
    header.append('7. FONTOS MEGJEGYZÉSEK')
    header.append('-' * 40)
    header.append('')
    header.append('- EZ A MENTÉS NEM TARTALMAZ FELHASZNÁLÓI ADATOKAT:')
    header.append('  • config/projects/*.json (felhasználói projektek) — KIHAGYVA')
    header.append('  • config/ai_config.json (API kulcsok, beállítások) — SABLONNAL HELETTESÍTVE')
    header.append('  • A /app/Caddyfile nem módosítható (root tulajdon) — a Next.js')
    header.append('    integráció saját Caddyfile-t tartalmaz referenciaként.')
    header.append('')
    header.append('- A Story Alive szerver a next-server gyermekfolyamataként indul (az')
    header.append('  /api/sa route-on keresztül), hogy túélje a bash munkamenet befejeződését.')
    header.append('')
    header.append('- Az app indítása után a Beállítások menüben adhatod meg az AI API')
    header.append('  kulcsokat (Google, OpenAI, stb.). Ezek CSAK a böngésző localStorage-')
    header.append('  jében tárolódnak, SOHA nem kerülnek a szerverre.')
    header.append('')
    header.append('8. FÁJLOK LISTÁJA')
    header.append('-' * 40)
    header.append('')
    # Tartalomjegyzék
    idx = 1
    for rel_path, full_path in sa_files:
        try:
            size = os.path.getsize(full_path)
        except:
            size = 0
        header.append(f'  {idx}. {rel_path}  ({size} bájt)')
        idx += 1
    for display_path, full_path in nx_files:
        try:
            size = os.path.getsize(full_path)
        except:
            size = 0
        header.append(f'  {idx}. {display_path}  ({size} bájt)')
        idx += 1
    for display_path, _, content in templates:
        header.append(f'  {idx}. {display_path}  ({len(content)} bájt)')
        idx += 1
    header.append('-' * 40)
    header.append('')
    header.append('=' * 80)
    header.append('AZ ALÁBBI FÁJLOK TARTALMA KEZDŐDIK')
    header.append('=' * 80)
    header.append('')
    return '\n'.join(header)


def write_file_block(out, rel_path, content):
    """Egy fájl blokkot ír a kimenetre."""
    content = redact_secrets(content)
    size = len(content)
    lines = content.count('\n') + (0 if content.endswith('\n') else 1)
    out.write('=' * 80 + '\n')
    out.write(f'FÁJL: {rel_path}\n')
    out.write(f'MÉRET: {size} karakter\n')
    out.write(f'SOROK: {lines}\n')
    out.write('=' * 80 + '\n')
    out.write(content)
    if not content.endswith('\n'):
        out.write('\n')
    out.write('\n')


def main():
    # Gyűjtsük össze a fájlokat
    sa_files = collect_sa_files()
    nx_files = collect_nx_files()
    templates = generate_template_files()

    print(f'Story Alive fájlok: {len(sa_files)}', file=sys.stderr)
    print(f'Next.js integrációs fájlok: {len(nx_files)}', file=sys.stderr)
    print(f'Sablon fájlok: {len(templates)}', file=sys.stderr)

    # Biztosítsuk a kimeneti könyvtárat
    os.makedirs(os.path.dirname(OUTPUT), exist_ok=True)

    with open(OUTPUT, 'w', encoding='utf-8') as out:
        # Fejléc és instrukciók
        out.write(build_header(sa_files, nx_files, templates))

        # Story Alive forrásfájlok
        for rel_path, full_path in sa_files:
            try:
                with open(full_path, 'r', encoding='utf-8') as f:
                    content = f.read()
                write_file_block(out, rel_path, content)
                print(f'  + {rel_path}', file=sys.stderr)
            except Exception as e:
                print(f'  ! HIBA: {rel_path}: {e}', file=sys.stderr)

        # Next.js integrációs fájlok
        for display_path, full_path in nx_files:
            try:
                with open(full_path, 'r', encoding='utf-8') as f:
                    content = f.read()
                write_file_block(out, display_path, content)
                print(f'  + {display_path}', file=sys.stderr)
            except Exception as e:
                print(f'  ! HIBA: {display_path}: {e}', file=sys.stderr)

        # Sablon fájlok
        for display_path, _, content in templates:
            write_file_block(out, display_path, content)
            print(f'  + {display_path} (sablon)', file=sys.stderr)

    # Ellenőrzés
    total_size = os.path.getsize(OUTPUT)
    print(f'\nKÉSZ: {OUTPUT}', file=sys.stderr)
    print(f'Összméret: {total_size} bájt (~{total_size // 1024} KB)', file=sys.stderr)
    print(f'Fájlok száma: {len(sa_files) + len(nx_files) + len(templates)}', file=sys.stderr)


if __name__ == '__main__':
    main()
