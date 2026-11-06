# MODOSÍTÁSI NAPLÓ (recovery dokumentum)


Utolsó frissítés: 2026-11-07 — K1 KÓDELEMZÉS-JAVÍTÁSOK: külső AI-jelentés kritikai ellenőrzése — 5 érvényes javítás elfogadva, 3 káros/elavult elutasítva, 5 rejtett elő-existing hiba is javítva; tsc 16→0. Korábban: B6 fotó mód + nyomdai PDF valós méretű ÉLŐ DOM-rögzítés, B5 zoom-rutin natív belív, M3 szerkesztői margó-garancia, B2 belív-rács, L1 azonnali folytatás, C1 vázlat-kontextus (részletesen: worklog.md, Task K1/B6/B5/M3/B2/L1/C1)

## Kiindulás
- Alap: `STORY_ALIVE_TELJES_MENTES_2026-11-05.txt` (127 fájl) — teljes,
  hibátlan kinyerés (SOROK-alapú módszer, lásd worklog R1v2).
- FONTOS: a sandbox `/home/z/my-project` tartalma 2026-11-06 reggelén
  TÖRLŐDÖTT. A korábbi (elveszett) módosítások: R1 újraépítés, R2 lokális
  modell 1 órás timeout-Beállítások, B1 belív-javítás (ELSŐ verzió).
  A B2 a B1-et VÁLTJA FEL — mélyebb, gyökeres javítással.

## KÓDELEMZÉS-JAVÍTÁSOK (2026-11-07, Task K1) — külső AI-jelentés kritikai ellenőrzése

**Esemény:** a felhasználó egy másik AI (Claude) kódelemzési jelentését hozta
(15 megállapítás + 10 javaslat). Minden állítást ellenőriztünk a valós kódban.

**Elfogadva és javítva (5):** halott duplikált provider-ág (aiBase); kettős
`onAiStatusChange` effekt (TextEditor — valódi hiba is volt: hamis státusz a
munka közben); halott `@google/genai` importok (Type+Modality, csomag is ki
a package.json-ból); AbortSignal-fallback előre-abortált signal javítás;
vázlat-kontextus hiba felhasználói felülete jelezése (onProgress).

**Elutasítva (indoklást a worklog K1 tartalmazza):** NightShift max=1 kényszer
(0=∞ szándékos, UI-ban dokumentált funkció); auto mód viselkedésének
megfordítása (régi felhasználói hibát hozna vissza); TreeWalker optimalizálás
(már megvan a kódban — elavult állítás).

**Bónusz — Claude által nem talált, általunk javított rejtett hibák (5):**
`chunk` ReferenceError a continue-fallbackban; `applySafiRule` dupla argumentum;
`modelConfig` típusbővítés (providerId/contextOutline); SettingsModule prop
típus; holtszöveg audio ág a 404-kezelőben.

**Verifikáció:** tsc 16→0 alkalmazás-hiba; vite build OK; agent-browser:
mind a 7 modul + szerkesztés + AI Író + Beállítások, 0 konzolhiba.

## FOTÓ MÓD + NYOMDAI PDF JAVÍTÁS (2026-11-07, Task B6) — „a natív mód tökéletes, a fotó mód nem sajnos"

**Hiba:** a belív fotó módja (és ugyanezzel a motorral a nyomdai PDF export)
továbbra is levágta a szöveget, miközben a natív mód tökéletes volt.

**Gyökérok:** a régi `captureNode` SVG `<foreignObject>`-be szerializálta az
oldalt — képkontextusban ÚJRATÖRDELÉS történik egy részleges CSS-tükörrel, és
a FontFace API-val regisztrált betűtípusok ott nem tölthetők be → eltérő
sormagasságok → elcsúsztak sorok → levágott betűk.

**Javítás (a felhasználó javaslata: „valós méretben készíteni a fotókat, a
belívben pedig zsugorítani"):** `captureNode` mostantól az 1:1 oldal-DOM-ot az
ÉLŐ dokumentumba akasztja (képernyőn kívül), és a html2canvas a VALÓDI
layoutot rögzíti a VALÓDI betűtípusokkal — ugyanaz a tördelés, mint a
szerkesztőben/natív belívben. A html2canvas a bundle-ből jön (CDN-script
törölve); egyedi betűtípusok mellé `@font-face` data-URL stílustükör is kerül
(a klónok is valós metrikákkal tördeljenek); a régi SVG-útvonal vésztartalék.
A fotó mód MEGMARADT: motorja a nyomdai PDF exporttal közös, így a PDF-et is
ez javítja — és a fotó előnézet a nyomtatandó oldalak pontos proofja.

**Verifikáció (a felhasználó 41 oldalas projektje):** 41/41 érvényes fotóoldal;
tinta-pixel-vizsgálat: tartalom a margósávon belül (első sor 197=mindkét mód,
utolsó ≤2px eltérés), margó/oldalél-sávokban 0 tinta; fotó↔natív
oszlop-profil korreláció 0,985; zoom modal működik; 0 konzolhiba.
Részletek: worklog.md, Task B6.

## SZERKESZTŐI MARGÓ-GARANCIA (2026-11-06, Task M3) — „a szöveg átlépi a margót a szerkesztőben"

**Hiba:** a GitHubról futtatott verzióban a szerkesztőben is margóra lépett a
szöveg (nem csak a belívben). **Gyökérok:** a betöltéskor a tördeletlen HTML
a DOM-ba kerül, és a debounce-olt tördelés ELŐTT a böngésző kirajzolja —
lassú gépen másodpercekig látszik, ahogy a szöveg átfolyik a margókon.

**Javítás:** (1) teljes tartalomcsere után a flow azonnal rejtve marad, és a
tördelés Egy szinkron blokkban fut (elrejt → tördel → megjelenít) — a böngésző
csak a kész, tördelt állapotot látja; (2) a „fits" jelölés csak igazolt
elem-magassággal fogadható el; (3) ÚJ végső margó-garancia passz a motorban +
vészigazítás kivétel esetén. **Verifikáció:** szerkesztő 0 átlépés (blokk- és
sáv-szinten), belív fotó mód 1/2/35/36/41. oldalakon 0 vágott-tinta-pixel,
gépelés/undo hibátlan. Részletek: worklog.md, Task M3.

## BELÍV-JAVÍTÁS (2026-11-06, Task B2) — „félbevágott betűk az alsó/felső margónál”

**Hiba:** a belív (előnézet, fotó-mód, PDF) egyes oldalain — főleg a későbbi
oldalakon — a margóvonal átvágta a sorokat, miközben a szerkesztőben a sorok
teljesek voltak. A korábbi (elveszett B1) javítás után is fennállt.

**Gyökérok (a B1 nem ezt találta):** a motor belül kerekít (794 px), de a
dims-konstruktorok törtes értékeket adtak tovább (793.70 px), és a belív/PDF
kivágási ablakai a TÖRTES ciklusmagassággal (873.70) tolták a flow-t →
oldalanként ~0.3 px drift → a 10+. oldalon 3–7 px → félbevágott betűk.

**Javítás — EGYETLEN KEREKÍTETT RÁCS:**
| Fájl | Változás |
|---|---|
| `EditorLayoutEngine.ts` | ÚJ export: `roundLayoutDimensions()` (az egyetlen kerekítési pont); motor belső nyers értékek → kerekített lokálok |
| `TextEditor.tsx` | dims → roundLayoutDimensions (oldaldobozok = motor rácsa) |
| `BookBinderPreview.tsx` | dims → roundLayoutDimensions; szélességek a kerekített értékekből |
| `mediaExport.ts` | dims → roundLayoutDimensions; pwPx/phPx a dims-ből |
| `captureService.ts` | AI-utasítás SZÍNSZABÁLYOK törölve a capture CSS-ből (belívben/PDF-ben tilos a szín) |

**Ellenőrzés (valódi böngésző, 44 oldalas teszttartalom):**
- geometria: 0 alsó/felső átfedés; fotó-mód pixel-szintű tintavizsgálat
  (oldal 1,2,19,20,37,38,43,44): MINDENHOL 0 tintapixel az alsó margón;
- AI-jelölés színezés: szerkesztőben 2 span látszik, belívben 0. ✅

## L1 — Sikeres válasz utáni azonnali folytatás (2026-11-06)
- `localLLMResponseTimeout` (30–3600 mp, max 1 óra) + `localLLMFastForward`
  (sikeres válasz után nincs szünet; sikertelen után van).
- aiText: batch-throttle fast-forward; aiBase: getAIResponse local timeout
  (AbortSignal.any).
- UI: Beállítások → Külső Eszközök → Helyi modellek (SettingsModule). ✅

## C1 — Vázlat-kontextus nagy munkákhoz (2026-11-06)
- Új: `services/ai/aiOutline.ts` (ensureStoryOutline + buildContextPreamble;
  tartalom-hash gyorsítótár a `sa_story_outline_<kulcs>` kulcsban).
- Integráció: getAIEditSuggestions (minden csomag elé vázlat + eddigi
  eredmények kivonata), analyzeStoryForBible (cache-ből, hívás nélkül).
- UI: Modell Menedzser → modell sor → „Vázlat-kontextus" kapcsoló
  (`ModelConfig.contextOutline`). ✅

## Szerver-megjegyzés (S1)
- `server.ts`: dev mód CSAK `SA_DEV=1` esetén; alap = production dist/.
  Indítás: `start-servers.py` (NODE_ENV=production PORT=3001 bun server.ts).

## B5 — Zoom-rutin belív (2026-11-06)
- **BookBinderPreview.tsx** — `NativePage` natív módja mostantól a szerkesztő
  zoom-rutinjával renderel: teljes (1:1) oldalméretű ÉLŐ DOM-oldal a
  szerkesztői `.editor-content` osztályokkal, majd `transform: scale()`
  zsugorítás (`transform-origin: top left`). SVG `<foreignObject>` és a
  párhuzamos `.np-wrap` CSS törölve. A kivágás az oldal határánál történik
  (mint a szerkesztő oldalnézete), nem a margóvonalnál → a ±2px TOL sáv
  már nem vág betűt. Header/footer a tartalom margó-céljaihoz igazodik
  (nem-mirror módban gutter-rel).
- **captureService.ts** — `buildPageNode` (Fotó mód + PDF export): oldalküszöb-
  vágás (top:0 / height:pageH, offset mTop nélkül); `mirrorTargets` gutter-fix.
- **Eredmény:** belív = szerkesztő WYSIWYG (kivétel: margó-/vágóvonalak és
  AI-utasítás színezés, ami csak a szerkesztőben él). Verifikálva: 41 oldalas
  projekten 0 margó-átlépés, képernyő-pozíció == tördelt pozíció, tiszta
  margósávok natív ÉS fotó módban.
