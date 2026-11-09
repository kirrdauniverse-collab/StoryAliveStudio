#!/usr/bin/env python3
"""
A Vite production build után módosítja a JS fájlokat, hogy a relatív importok
és a __vite__mapDeps chunk lista is tartalmazza az XTransformPort=3001 query-t.

Ez szükséges, mert a Caddy gateway a query paraméter alapján irányítja a kéréseket
a megfelelő portra. A HTML-ben lévő <script src> és a fetch/XHR hívásokat már
átírtuk, de a JS modulok `import"./foo.js"` utasításai nem öröklik a query-t.
"""
import re
import os
import sys
import shutil

QUERY = '?XTransformPort=3001'
# A script saját könyvtárából kiindulva keressük a dist/assets mappát,
# így a script bármely gépen működik, nem csak egy hard-kódolt útvonalon.
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ASSETS_DIR = os.path.join(SCRIPT_DIR, 'dist', 'assets')
PREV_DIR = os.path.join(SCRIPT_DIR, '.assets_prev')

if not os.path.isdir(ASSETS_DIR):
    print(f'ERROR: {ASSETS_DIR} not found', file=sys.stderr)
    sys.exit(1)

modified = 0
for filename in os.listdir(ASSETS_DIR):
    if not filename.endswith('.js'):
        continue
    filepath = os.path.join(ASSETS_DIR, filename)
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()
    original = content

    # 1. from"./<filename>.js" → from"./<filename>.js?XTransformPort=3001"
    #    (a Vite bundler relatív importjai)
    content = re.sub(r'(from"\./[^"]+\.js)"', r'\1' + QUERY + '"', content)

    # 2. import("./<filename>.js") → import("./<filename>.js?XTransformPort=3001")
    #    (dinamikus importok)
    content = re.sub(r'(import\("\./[^"]+\.js)"\)', r'\1' + QUERY + '")', content)

    # 3. "assets/<filename>.js" → "assets/<filename>.js?XTransformPort=3001"
    #    (a __vite__mapDeps függvény chunk listája, abszolút URL-ek)
    content = re.sub(r'("assets/[^"]+\.js)"', r'\1' + QUERY + '"', content)

    # 4. Ne módosítsuk újra a már módosított fájlokat
    #    (ha a fájl már tartalmazza az XTransformPort query-t, a regex nem illeszkedik)

    if content != original:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        modified += 1
        print(f'Modified: {filename}')

print(f'Total modified: {modified} files')

# ────────────────────────────────────────────────────────────────────────────
# M2.1 GRACE-PERIOD MERGE (2026-11-09): ha a prebuild_stash.py elmentette az
# előző build assetjeit (.assets_prev), azokat a fájlokat, amelyek az ÚJ
# buildben NINCSENEK benne, visszamásoljuk a dist/assets-be. Enélkül a
# böngésző/gateway cache-ből kiszolgált RÉGI index.html a régi, hash-elt
# assetjeit 404-ként kapná (a vite törölte őket) → a React nem bootol → a
# felhasználó „lassú betöltés / Kényszerített betöltés" vészfigyelőn ragad.
# A régi assetekkel a cache-elt HTML is elindul (régi verzió), és a következő
# normál reload már az új verziót tölti. A regex-ek idempotensek: a már
# XTransformPort-os régi fájlokat nem módosítja újra.
# ────────────────────────────────────────────────────────────────────────────
if os.path.isdir(PREV_DIR):
    restored = 0
    for filename in os.listdir(PREV_DIR):
        src = os.path.join(PREV_DIR, filename)
        dst = os.path.join(ASSETS_DIR, filename)
        if os.path.isfile(src) and not os.path.exists(dst):
            shutil.copy2(src, dst)
            restored += 1
            print(f'Grace-period restored: {filename}')
    shutil.rmtree(PREV_DIR)
    print(f'Grace-period merge: {restored} régi asset visszaállítva (.assets_prev törölve)')
else:
    print('Grace-period merge: nincs .assets_prev (első build vagy stash sikertelen)')
