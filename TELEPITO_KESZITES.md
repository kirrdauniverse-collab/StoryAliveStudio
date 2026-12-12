# StoryAlive Studio — Asztali Telepítő Készítés

## Összefoglalás

Az Electron-alapú desktop app fel van készítve. A következő fájlok vannak készen:
- `electron-main.cjs` — Electron főfolyamat (CJS, Windows-kompatibilis)
- `electron-builder.json` — Build konfiguráció (Windows NSIS + Portable, Linux AppImage + .deb)
- `package.json` — `electron`, `electron-builder`, `cross-env` devDependencies-ben

## Egyszeri telepítési lépések (egyszer kell elvégezni)

### Windows PowerShell (Rendszergazdaként nyisd meg)

```powershell
cd C:\StoryAlive_Github

# 1. SSL tanúsítvány bypass (vállalati/proxy hálózaton szükséges)
$env:NODE_TLS_REJECT_UNAUTHORIZED = "0"

# 2. npm csomagok telepítése
npm install electron electron-builder cross-env --save-dev --no-audit --no-fund

# 3. Electron bináris letöltése (ha az npm install nem töltötte le automatikusan)
# Ez ~110MB-t tölt le a GitHub Releases-ről
node node_modules\electron\install.js
```

Ha a 3. lépés SSL hibával meghiúsul, töltsd le kézzel:
- URL: https://github.com/electron/electron/releases/download/v33.4.11/electron-v33.4.11-win32-x64.zip
- Mentsd ide: `C:\Users\<felhasználó>\AppData\Local\electron\Cache\electron-v33.4.11-win32-x64.zip`
- Majd futtasd újra: `node node_modules\electron\install.js`

---

## Windows telepítő (.exe) készítés

```powershell
cd C:\StoryAlive_Github
$env:NODE_TLS_REJECT_UNAUTHORIZED = "0"

# Windows installer (NSIS .exe + hordozható .exe)
npm run electron:build:win
```

**Kimenet** (`installer-output\` mappában):
- `StoryAlive Studio-Setup-1.0.0.exe` — NSIS telepítő (telepítési helyet lehet választani, Start menü + Asztal ikon)
- `StoryAlive Studio-Portable-1.0.0.exe` — Hordozható verzió, telepítés nélkül futtatható

---

## Linux telepítő készítés

Linux gépen vagy WSL2-ben:

```bash
cd /path/to/StoryAlive_Github
npm install
npm run electron:build:linux
```

**Kimenet** (`installer-output/` mappában):
- `StoryAlive Studio-1.0.0.AppImage` — Önálló futtatható fájl (chmod +x; ./StoryAlive*.AppImage)
- `StoryAlive Studio-1.0.0.deb` — Debian/Ubuntu csomag (sudo dpkg -i *.deb)

> **Megjegyzés:** Linux buildet érdemes natív Linux rendszeren futtatni (WSL2 is megfelel).  
> Windows-ról is lehet Linux buildet készíteni, de NSIS/AppImage cross-build korlátozásokba ütközhet.

---

## Az alkalmazás működése telepítés után

1. Az alkalmazás **offline** fut — nincs szükség böngészőre.
2. Elektronban megnyílik egy natív ablak (Chromium beépítve).
3. Az Express szerver a háttérben indul (http://127.0.0.1:3001) — ez csak belső kommunikáció.
4. AI funkciók **internet-hozzáférést igényelnek** (Google/OpenAI API hívások), de maga az alkalmazás és a szerkesztő offline is működik.
5. A projektek és beállítások mentési helye: `%APPDATA%\StoryAlive Studio\StoryAlive-data\`

---

## Fejlesztői mód (teszteléshez, telepítő nélkül)

```powershell
cd C:\StoryAlive_Github
$env:NODE_TLS_REJECT_UNAUTHORIZED = "0"

# Először build a Vite frontendnek
npm run build

# Electron indítása (a dist\ mappát tölti be)
npm run electron
```

Vagy ha DevTools is kell:
```powershell
npm run electron:dev
```

---

## Hibaelhárítás

| Hiba | Megoldás |
|------|---------|
| `electron is not recognized` | `npm install electron --save-dev` + `node node_modules\electron\install.js` |
| `port 3001 already in use` | `netstat -aon \| findstr :3001` → kill PID |
| Fehér ablak jelenik meg | Várj 10-20mp, a szerver még indul; nézd a konzolt |
| SSL UNABLE_TO_VERIFY | `$env:NODE_TLS_REJECT_UNAUTHORIZED="0"` beállítása |
| `A szerver nem állt készen 30 másodpercen belül` | `npm run build` lefutott-e? `dist\index.html` létezik-e? |

---

## Egyéb platformok

- **macOS**: `npm run electron:build:mac` → `.dmg` + `.zip` kimenet
- **Windows ARM64**: `electron-builder --win --arch arm64` (a builder.json-ban `"arch": ["arm64"]`)

---

## Offline Google Fonts probléma

Ha az alkalmazás Google Fonts-ot tölt (index.html `<link>` tagek), offline módban ezek nem töltődnek be.  
Ellenőrzés: `index.html`-ben keress `fonts.googleapis.com` hivatkozásokat és töltsd le lokálisan.
