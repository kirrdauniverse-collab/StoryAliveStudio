# StoryAlive – helyi futtatás és az AI nélküli működés

## Röviden

A StoryAlive két külön rétegből áll:

1. **Felület (React + Vite):** a szerkesztő, sablonok, tördelés, előnézet és dokumentumkezelés.
2. **Helyi kiszolgáló (Express):** kiszolgálja a lefordított felületet, és helyi API-kat ad a projektmentéshez, AI-beállításokhoz, helyi modellproxyhoz, kép-proxyhoz és néhány fájlművelethez.

Az AI nem a futtatókörnyezet része. A kiszolgáló és a szerkesztő AI-kulcsok nélkül is elindul. Ilyenkor az AI-gombokhoz tartozó szolgáltatások nem fognak működni, de a nem AI-alapú szerkesztés és dokumentumkezelés használható marad.

## Indítás Windows alatt

A legegyszerűbb: dupla kattintás a projekt gyökerében található `START_STORYALIVE_LOCAL.cmd` fájlra.

Ez a helyi példányt a `127.0.0.1:3002` címen indítja. A 3002-es port azért van beállítva, hogy ne ütközzön egy másik, 3001-es StoryAlive-példánnyal.

Kézi indítás PowerShellből:

```powershell
cd "C:\Users\amisa\StoryAlive_BranchPreview_2026-12-02"
$env:HOST = "127.0.0.1"
$env:PORT = "3002"
npx tsx server.ts
```

A kiszolgáló leállítása: a terminálablakban `Ctrl+C`.

## Mi történik indításkor?

- A `server.ts` Express-kiszolgálót indít.
- Alapértelmezett portja 3001; a helyi indítófájl 3002-t ad meg.
- Normál, nem fejlesztői módban a kiszolgáló a `dist/` mappából adja a felületet.
- Ha a `dist/index.html` hiányzik, az indítófájl előbb lefuttatja a `npm run build` parancsot.
- A build a TypeScript/React felületet optimalizált HTML/CSS/JavaScript fájlokká alakítja.
- A böngésző a `http://127.0.0.1:3002` címen csatlakozik a saját gépeden futó kiszolgálóhoz.

## Mi működik AI nélkül?

A kód felépítése alapján az AI-tól független funkciók közé tartozik:
- a szerkesztő megnyitása és a kézi gépelés;
- a sablonok és a helyi formázás;
- a dokumentumok megnyitása, mentése és exportálása, amennyiben az adott exporthoz nincs szükség külső szolgáltatásra;
- a helyi projektek szerveroldali mentése és visszatöltése;
- a böngésző helyi tárolójában végzett mentés.

AI-kulcs vagy helyi modell nélkül nem használható az a funkció, amely tényleges modellhívást igényel: például AI-javítás, bővítés, folytatás, modellalapú képgenerálás vagy videógenerálás. A külső szolgáltatásokat igénylő műveletek hálózati kapcsolatot is igényelhetnek.

## Hol tárolódnak az adatok?

- A böngészőoldali munkamenet és egyes helyi adatok a böngésző saját tárolójában (IndexedDB/local storage) lehetnek.
- A szerveroldali projektmentések a projektmappában JSON-fájlként tárolódnak.
- Az AI-szolgáltatók beállításait és kulcsait a kiszolgáló a `config/ai_config.json` fájlban tárolja. Ez helyi, olvasható szövegfájl, nem titkosított jelszótároló.
- A `.gitignore` kizárja ezt a fájlt a Git-feltöltésből, valamint kizárja a helyi projekteket és a környezeti titkokat.

**Fontos:** a `config/ai_config.json` fájlt és az API-kulcsokat tartalmazó mentést ne küldd el másnak, és ne töltsd fel nyilvános tárhelyre. A helyi indítófájl `HOST=127.0.0.1` beállítással csak ezen a számítógépen teszi elérhetővé a szervert. A felhős telepítés külön konfigurációt igényel.

## Követelmények

- Node.js és npm;
- a projekt `node_modules` függőségei;
- Python 3 a jelenlegi build-előkészítő szkripthez;
- modern böngésző.

AI-szolgáltató, API-kulcs vagy Bionic nem szükséges a felület elindításához.
