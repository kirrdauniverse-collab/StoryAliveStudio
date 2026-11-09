#!/usr/bin/env python3
"""
M2.1 GRACE-PERIOD ASSET STASH (2026-11-09) — a `bun run build` prebuild lépése.

PROBLÉMA, AMIT EZ OLD MEG (valódi hibajelzés: „a previewben elindul, de új
ablakban csak a lassú betöltés figyelmeztetésig jut"):
  A böngésző (vagy a gateway rétege) a régi index.html-t még
  hetekig szolgálhatja ki a HTTP-cache-ből. A régi index.html a RÉGI,
  hash-elt asseteket hivatkozik (pl. index-B3wulGDH.js). Ha a vite build
  törli a régi asseteket, a régi HTML-ből betöltött modul-script 404-et kap
  → a React soha nem bootol → 8 mp után a „lassú betöltés" vészfigyelő,
  KÉNYSZERÍTETT BRICK, amíg a felhasználó meg nem csinál egy hard refresh-t.

MEGOLDÁS: a build ELŐTT az aktuális dist/assets tartalmát ide:
  .assets_prev/
mentjük, a vite build UTÁN (patch_assets.py vége) azokat a fájlokat, amelyek
az ÚJ buildben NINCSENEK benne, visszamásoljuk a dist/assets-be.
Így a régi (cache-elt) HTML mindig talál bootolható asseteket — az app a
régi verzióval elindul, és a következő normál reload már az új verziót kapja.
A vendor chunkok hash-e a tartalomtól függ, ezért a generációk között sok
fájl azonos — a növekedés korlátos (max. 2 generáció mérete, ~6 MB).
"""
import os
import shutil
import sys

SCRIPT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS_DIR = os.path.join(SCRIPT_DIR, 'dist', 'assets')
PREV_DIR = os.path.join(SCRIPT_DIR, '.assets_prev')

if not os.path.isdir(ASSETS_DIR):
    print('[prebuild_stash] dist/assets nem létezik (első build?) — nincs mit menteni')
    sys.exit(0)

if os.path.isdir(PREV_DIR):
    shutil.rmtree(PREV_DIR)

shutil.copytree(ASSETS_DIR, PREV_DIR)
count = len([f for f in os.listdir(PREV_DIR) if os.path.isfile(os.path.join(PREV_DIR, f))])
print(f'[prebuild_stash] {count} fájl elmentve: {PREV_DIR} (grace-period a következő buildhez)')
