# StoryAlive AI – átadási napló
Dátum: 2026-12-24
Cél: a StoryAlive AI-segédeinek offline és online megbízható javítási, formázási, bővítési és folytatási működése. Regresszió nélkül.

## 1. Projekt és munkakörnyezet

- GitHub: https://github.com/kirrdauniverse-collab/StoryAliveStudio
- Aktív helyi munkakönyvtár: `C:\Temp\StoryAlive_AI_Implementation_2026-12-21`
- Aktív branch: `implementation/ai-integrity-contract-2026-12-21`
- Kiinduló HEAD és utolsó pusholt commit: `d67925b` – `feat: support explicit creative formatting instructions`
- A GitHub branch és a helyi HEAD a legutóbbi ellenőrzéskor egyezett.
- A Desktop Commander eszköz elérhető: `Safi-laptop`.
- A helyi 3007-es StoryAlive példány fut, PID 19068; `http://127.0.0.1:3007/api/desktop-health` HTTP 200-at adott.
- A 3007-es szerver a worktree `dist` mappáját szolgálja ki. Build után ellenőrizd a böngészőben.
- A legutóbbi portellenőrzéskor csak a 3007-es porton volt hallgató folyamat. A 3006-os felhasználói tesztpéldány és a Bionic/LM Studio 1234-es portja akkor nem látszott LISTENING állapotban. Minden új munkamenetben ellenőrizd újra; ne feltételezd, hogy futnak.

## 2. Kritikus Git-állapot – NE VESZÍTSD EL

A legutóbbi helyi ellenőrzés:
```
## implementation/ai-integrity-contract-2026-12-21...origin/implementation/ai-integrity-contract-2026-12-21
 M services/ai/aiText.ts
```

- Egyetlen módosított, még NEM commitolt és NEM pusholt fájl: `services/ai/aiText.ts`.
- A diff 45 hozzáadás / 6 törlés, összesen 51 sor módosítása.
- `git diff --check` sikeres.
- A módosítás részleteit először a `git diff -- services/ai/aiText.ts` paranccsal olvasd el.
- TILOS a módosítást elveszíteni: ne futtass `git reset --hard`, `git checkout --`, `git restore`, `git clean`, és ne stash-eld automatikusan.
- Ne commitold/pushold vakon. Előbb értsd meg, futtasd a releváns teszteket, és csak ellenőrzött eredménnyel folytasd.
- A handoff dokumentum külön fájl; az AI-kód módosítása ettől független, munkapéldányban marad.

## 3. Mi van a helyi aiText.ts módosításban?

Két kapcsolódó változtatás:

1. FORMAT prompt: a helyi modelleknek a korábbi részletes JSON schema helyett egyszerű, konkrét JSON tömbalak-példát küld. Kiemeli, hogy a modell valódi szerkesztési adatot adjon, ne a sémát másolja vissza.
2. FORMAT parser: alternatív mezőnevekből (pl. `formattedHtml`, `formattedText`, `html`, `result`, `output`, `content`, `suggested`) megpróbálja kinyerni a formázott tartalmat, és hiányzó eredeti idézet esetén a teljes chunkot használja eredetiként.

A szigorú tartalmi integritás-ellenőrzés az alkalmazás későbbi validációs útvonalán továbbra is fut. Ez a módosítás még NINCS teljes körűen tesztelve. Nem bizonyított, hogy a korábbi modellhiba pontosan ilyen alternatív JSON mezőnevek miatt történt. A wrapper objektumok és schema-echo esetek kezelése továbbra is vizsgálandó.

## 4. Előzmények és korábbi ellenőrzések

A `d67925b` commitban (már pusholva) négy fájl módosult:
- `services/ai/aiUtils.ts`
- `services/ai/aiText.ts`
- `services/ai/useTextEditorAI.ts`
- `tests/aiHtmlChunking.test.ts`

Ez a commit explicit kreatív média-layout utasításokat kezel: például képek jobbra igazítása vagy teljes szélességű megjelenítése. A médiafájlok eredeti adatait nem módosítja; a helyőrzők megőrzésére külön szabályok vannak.

A korábbi, a jelenlegi helyi aiText.ts diff ELŐTT végzett ellenőrzések:
- `npx tsc --noEmit`: sikeres.
- `npm test`: 393 sikeres, 0 hibás.
- `npm run build`: sikeres.
- `git diff --check`: sikeres.
Ezek az eredmények NEM igazolják a jelenlegi, még nem commitolt parser/prompt módosítást. Azokat újra kell futtatni.

## 5. Aktuális hibakeresési téma: FORMAT / JSON / tartalommegőrzés

A felhasználó egy rövid, kb. 2–3 oldalas tesztkéziratot (`A csendes jel`) próbált ki a FORMAT AI-val. A teljes anyag négy csomagra oszlott.

Megfigyelések:
- Az 1. csomag hibával leállt: `INVALID_JSON_RESPONSE`. A Qwen válasza lezárult (`finish_reason=stop`), kb. 3947 output karakterrel; ez önmagában nem hálózati hibára vagy csonkolásra utal.
- A 2. csomag félre lett téve, mert a forrásszöveg pontos idézésének validációja eltérést jelzett. Lehetséges chunkhatár/whitespace false positive, de ezt bizonyítani kell.
- A 3. csomag részleges eredményt adott: címsor és párbeszéd formázása működött, de a felsorolás valódi listaelemekké alakítása és a figyelmeztetés kezelése kérdéses.
- A 4. csomag részleges eredményt adott: idézet/párbeszéd formázása látszott, de a teljes szerkezeti következetesség nem volt bizonyított.
- A modell magyarázata nem bizonyítja, hogy a teljes forrásszöveg sértetlenül megmaradt. A tényleges outputot kell összehasonlítani.

Korábbi nagyobb Qwen tesztben (kb. 19 167 látható karakter, 47 csomag, 2000 karakteres célméret) szintén `INVALID_JSON_RESPONSE` jelentkezett már az első csomagnál. A logból a tényleges JSON-válasz tartalma nem volt elérhető, ezért a hiba pontos oka nem bizonyított.

Fontos inputméret-probléma:
- Egy korábbi tesztben a kb. 19k látható karakterből 85k–159k karakter körüli normalizált HTML készült a modellnek.
- A forrás HTML-ben sok beágyazott média/Base64 és formázási adat található; ez nem azonos a látható kéziratszöveggel.
- A modellnek küldött reprezentációt közelíteni kell a tényleges szöveghez és a szükséges strukturális jelölésekhez.
- A képek és más médiaelemek nem küldhetők modellnek; helyőrzőik és eredeti adataik lokálisan, sértetlenül állítandók vissza.
- Ne emeld a 2000 karakteres chunk méretet, ne kérd a felhasználót kézirat kézi szétvágására, és ne erőltesd a teljes kézirat egyben küldését.
- Automatikus online fallback a korábbi tesztben ki volt kapcsolva. Ne kapcsold be felhasználói jóváhagyás nélkül.

## 6. Következő konkrét munkamenet

1. Ellenőrizd, hogy a megfelelő worktree-ben vagy-e:
   `C:\Temp\StoryAlive_AI_Implementation_2026-12-21`
2. Futtasd: `git status --short --branch`, `git log -1 --oneline`, `git diff -- services/ai/aiText.ts`. Őrizd meg a meglévő diffet.
3. Olvasd át a FORMAT válaszfeldolgozási láncot az `services/ai/aiText.ts` fájlban, valamint az `extractJson`, `inspectJsonArray`, `hasEditSuggestionPayload` definícióit és a kapcsolódó teszteket.
4. Adj célzott teszteket legalább ezekre:
   - érvényes kanonikus JSON tömb;
   - markdown code fence-be tett JSON;
   - alternatív mezőneveket tartalmazó objektum;
   - wrapper objektum (pl. `result` vagy `output` alatt);
   - schema-echo tényleges javaslat nélkül;
   - üres `[]`;
   - hibás JSON és csonkolt JSON;
   - hiányzó vagy eltérő originalSnippet;
   - médiahelyőrzők elvesztése/duplikálása;
   - tartalmi integritás és chunkhatár körüli whitespace.
5. A teljes szöveges teszt helyett először izolált, kis tesztfixture-ökkel reprodukáld a parserhibákat. Ezután futtasd a teljes tesztkészletet.
6. Csak akkor építsd újra a 3007-es példányt, ha a tesztek zöldek. Ellenőrizd a health endpointot és a kiszolgált bundle-t.
7. A felhasználóval közösen végezd az online, majd helyi modelltesztet. Azonos prompt és tesztanyag mellett hasonlítsd össze az eredményt.
8. Commit/push csak a diff megértése, a tesztek és a felhasználói ellenőrzés után; a meglévő munkát ne dobd el.

## 7. Szigorúan védett területek és tiltások

- Ne módosítsd a `main` ágat.
- Ne dolgozz a fő worktree-ben: `C:\storyalive_github`.
- Kerüld a régi clone-t: `C:\Users\amisa\StoryAlive_Dev_20261220`.
- Ne módosítsd a projektmentést, exportot, backupot, kéziratot vagy Story Bible-t.
- Ne fogadj el, utasíts el vagy törölj AI-javaslatokat automatikusan; a döntés a felhasználóé.
- API-kulcsok és titkok kizárólag helyben maradhatnak: nem kerülhetnek GitHubra, kliens buildbe vagy csomagba. Backup/szinkron során API-kulcsok nélkül.
- MILO külön projekt. A felhasználó jelenlegi kérése szerint MILO kódját ne módosítsd, ne töröld, és ne végezz rajta műveletet.
- Ne nyiss új böngészőablakot; a felhasználó meglévő böngészőfülével dolgozz, amikor ez lehetséges.
- Ne változtass a szerkesztő magján, borító- vagy belívkészítésen, exporton. A jelenlegi feladat az AI-segédek megbízhatósága.

## 8. Felhasználói munkastílus és együttműködés

- A felhasználó nem programozó; kész, futtatható megoldást és bizonyítékot vár (teszteredmény, build, commit/push).
- Ne adj hosszú elméleti tanácslistát a tényleges munka helyett.
- Ne kérd meg a felhasználót ismét olyan információra, amely itt már szerepel.
- Ne állítsd, hogy egy teszt sikeres pusztán a modell saját magyarázata alapján; a teljes tényleges kimenetet ellenőrizd.
- Ha bizonytalan a hiba oka, mondd ki, hogy még hipotézis, és tervezz reprodukálható tesztet.

## 9. Átvevő modellnek szóló kezdőutasítás

Először olvasd végig ezt az átadási naplót. Ezután kizárólag olvasási műveletekkel ellenőrizd a helyi Git-állapotot és a jelenlegi diffet. Ne kezdj módosításba, amíg nem érted, mit tartalmaz a már meglévő, nem commitolt `services/ai/aiText.ts` változtatás. A feladat a FORMAT AI JSON/parser hibájának és tartalommegőrzési validációjának bizonyítékokon alapuló javítása, a meglévő működés és védett területek megóvásával.

**Fő irányelv:** a StoryAlive AI-segédeinek offline és online javítás, formázás, bővítés és folytatás funkciói működjenek megbízhatóan, regresszió nélkül.
