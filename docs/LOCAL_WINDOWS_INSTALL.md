# StoryAlive Studio — helyi Windows-telepítő

## Mit tud a csomag

A `scripts/installer/Build-Setup.ps1` egy Windows x64, önállóan futó `StoryAliveSetup.exe` telepítő-készítőt állít elő. Elindítva kiválasztható a StoryAlive forrás-/munkakönyvtára és a telepítési mappa. A készítő:

1. ellenőrzi a Node.js meglétét, majd a telepítési példányban szükség esetén `npm ci --prefer-offline`-nal telepíti a függőségeket;
2. a telepítési példányon futtatja a production buildet, így a kiválasztott forrásmappa `dist` és átmeneti buildfájljai nem változnak;
3. a projektet, a `dist` buildet, a függőségeket és a Node futtatókörnyezetet külön telepítési könyvtárba másolja;
4. nem másolja át a `.git`, `.vs`, `config`, `.env*`, `*.story` vagy felhasználóspecifikus `*.user` tartalmakat;
5. az alkalmazásadatokat a `%LOCALAPPDATA%\StoryAliveStudio\config` alatt hozza létre, és asztali parancsikont készít.

A kiválasztott forrásmunkakönyvtárat a csomagoló nem módosítja; a build kizárólag a külön telepítési példányban fut. A telepített app localhoston (127.0.0.1) fut, a forráskód/szerver nem lesz nyilvános hálózaton elérhető.

## Telepítő-készítő létrehozása fejlesztői gépen

Előfeltétel: Windows x64, .NET 11 SDK, Node.js LTS/npm, Python 3, valamint elérhető projektfüggőségek. PowerShellből, a repository gyökeréből:

```powershell
.\scripts\installer\Build-Setup.ps1
```

A kimenet: `installer-output\StoryAliveSetup.exe`. Ezt a telepítő-készítőt azon a gépen kell futtatni, ahol a kiválasztott projektforrás elérhető. A készítő nem egy API-kulcsokat tartalmazó önálló alkalmazáscsomag; a kész telepítési mappa másik Windows-gépre átmásolható, ha a megfelelő futtatási/licencfeltételek teljesülnek.

## Használat

1. Indítsd el a `StoryAliveSetup.exe`-t.
2. Tallózd be a StoryAlive projekt gyökérmappáját (`package.json` és `server.ts` legyen benne).
3. Válassz külön telepítési helyet. Ne válassz a forrásprojekt alatti mappát.
4. Várd meg a függőség-ellenőrzést, a buildet és a telepítési példány másolását.
5. Indítsd az alkalmazást az asztali **StoryAlive Studio** parancsikonról.

A helyi szervernapló és a beállítások a `%LOCALAPPDATA%\StoryAliveStudio` mappában vannak. Az app a böngészőben a `http://127.0.0.1:3001/` címet nyitja meg.

## Offline működési korlátok

A buildelt szerkesztő, helyi projekttárolás és a gyorsítótárazott app-shell internet nélkül használható. Felhő-AI, online modellek, illetve az első alkalommal be nem töltött külső médiafeldolgozó könyvtárak offline nem érhetők el. Helyi modellekhez külön Ollama/LM Studio/Bionic/ComfyUI szolgáltatás kell; ezt a telepítő nem tölti le, és a Bionicot manuálisan kell elindítani.

A projekt jelenlegi FFmpeg/PDF.js hivatkozásai CDN-ről töltődnek. Emiatt az MP4 és egyes PDF exportok teljesen offline működése nincs garantálva első futáskor. A szolgáltatásmunkás a már letöltött app-felületet gyorsítótárazhatja, de a telepítő nem ígér teljes, minden funkcióra kiterjedő offline módot.

## Fontos biztonsági megjegyzések

- API-kulcsot ne adj meg a telepítőnek és ne tedd forráskódba vagy verziókezelt konfigurációba. Állítsd be a telepített app felületén.
- A telepítő kihagyja a projekt `config` mappáját, így a helyi `config/ai_config.json` nem kerül a telepített csomagba.
- A telepítő nem távolít el fájlokat a forrás- vagy telepítési mappából. Meglévő telepítés frissítésekor a meglévő programfájlokat felülírhatja; az appadatok külön helyen maradnak.
- A telepítő és a benne lévő futtatókörnyezet jelenleg unsigned fejlesztői build; a Windows SmartScreen figyelmeztethet. Publikus terjesztés előtt kódaláírás és a csomagolási/licencfolyamat külön felülvizsgálata szükséges.
