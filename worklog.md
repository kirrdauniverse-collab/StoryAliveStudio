# STORY ALIVE — MUNKA NAPLÓ (worklog.md)

> A konténer-újraindítás után ezt a fájlt, a MODOSITASI_NAPLO.md-t és a legutóbbi
> TELJES MENTÉS TXT-t kell együtt olvasni a folytonossághoz.

---

## Task ID: R1v2 — ÚJRAÉPÍTÉS sandbox-törlés után (2026-11-06)

**Esemény:** a sandbox `/home/z/my-project` tartalma törlődött (friss scaffold maradt).
A korábbi R1/R2/B1 munkák (beleértve a korábbi belív-javítást is) ELVESZTEK.

**Helyreállítás:**
1. `scripts/extract_files.py` (SOROK-alapú) → 127/127 blokk a
   `storyalive/`-ba; záró-newline javítás (MÉRET-paritás), a
   `config/ai_config.json (SABLON)` → `config/ai_config.json`.
2. nextjs-wrapper fájlok a projektgyökérbe (11 fájl).
3. Hiányzó scaffold-darabok pótolva: `src/components/ui/{toast.tsx,toaster.tsx,
   use-toast.ts}`, `src/hooks/use-toast.ts`, `src/lib/utils.ts`,
   `postcss.config.mjs`, `components.json`, `next-env.d.ts`, `public/`, `db/`.
4. `bun install` (gyökér 842 csomag + storyalive 398 + body-parser),
   `vite build`, `patch_assets.py` (3 fájl), szerverek: start-servers.py.

**Indítási hiba javítás (S1, 2026-11-05):** a `server.ts` dev-ága
(`NODE_ENV !== "production"` → Vite middleware) csupasz `bun server.ts`
indításnál dev módba kapcsolt — a gateway nem tudja útvonalazni a
dev modul-kéréseket → 404 → React sosem tölt be. FIX: dev mód CSAK
explicit `SA_DEV=1` esetén; alapértelmezés a production dist/.

---

## Task ID: B2 — BELÍV-JAVÍTÁS (mély, gyökeres): félbevágott betűk a margóknál (2026-11-06)

**Felhasználói jelzés:** „a belívben továbbra is ketté vannak vágva némelyik
sorok az alsó margónál, néhány oldalon" — a korábbi B1 (elveszett) javítás
után is fennállt. Követelmény: a belív PONTOSAN azt mutassa, amit a
szerkesztő (kivétel: margó/vágóvonalak; AI-utasítás SZÍNEZÉS TILOS a belívben).

**A TÉNYLEGES gyökérok (a korábbi B1 nem ezt találta meg):**
- A tördelőmotor belül KEREKÍT (`pageH = Math.round(793.70) = 794`), a rács:
  `cycleHeight = 794 + 80 = 874`.
- De a dims-KONSTRUKTOROK (TextEditor.tsx:109, BookBinderPreview.tsx:60,
  mediaExport.ts:168) TÖRTES értékeket adtak tovább (A5: 793.70 px,
  margók: 75.59 px), és a belív/PDF kivágási ablakai a TÖRTES
  `cycleHeight = 793.70 + 80 = 873.70`-vel tolták a klónozott flow-t.
- Eredmény: az N. oldalon a kivágási ablak N×0.30 px-rel feljebb van,
  mint a motor rácsa → a 10+. oldalon 3–7 px → a sor alsó fele a kivágás
  alá esik → FÉLBEVÁGOTT BETŰK. (Ez magyarázza, miért „néhány oldalon",
  főleg a későbbi oldalaknál jelentkezik.)

**Javítás (EGYETLEN KEREKÍTETT RÁCS):**
| Fájl | Változás |
|---|---|
| `components/editor/EditorLayoutEngine.ts` | ÚJ EXPORT: `roundLayoutDimensions()` — az EGYETLEN hely, ahol mm→px kerekítés történik (minden px-mező Math.round). A motor belső nyers értékek (mTop/pageHeightPx) a kerekített lokálokra cserélve (mTopR/pageH). |
| `components/TextEditor.tsx` | dims useMemo → `roundLayoutDimensions({...})`. Az oldaldobozok és margóvonalak mostantól PONTOSAN a motor rácsán ülnek. |
| `components/BookBinderPreview.tsx` | dims → roundLayoutDimensions; container/wrapper/mérő szélességek a kerekített dims értékeket használják. |
| `services/mediaExport.ts` | dims → roundLayoutDimensions; pwPx/phPx a dims-ből (duplikátum törölve). |
| `services/captureService.ts` | AZ `.instruction-highlight` / `.instruction-video` SZÍNSZABÁLYOK ELTÁVOLÍTVA az EDITOR_CONTENT_CSS-ből — ha bármi jelölő-span becsúszna, a belívben/PDF-ben NEM renderelődik szín (a szöveg megmarad). |

**Verifikáció (valódi böngésző, agent-browser, a valós appban):**
- 220 bekezdés (~44 oldal A5, 23mm margók 3mm kifutóval, 1.15 sorköz) +
  2 db AI-utasítás-jelölés (1 sárga + 1 lila).
- GEOMETRIA: minden elem teljesen a saját oldal tartalmi területén
  (0 alsó átfedés, 0 felső átfedés, 40 oldal).
- RENDERELT belív: 37–38. oldalak — teljes sorok, tiszta alsó margó;
  a szerkesztőben látszó 2 jelölő-span → a belívben 0 (eltűntek a színek).
- FOTÓ MÓD (= a nyomdai PDF ugyanazon buildPageNode/captureNode útja):
  pixel-szintű tintavizsgálat az alsó margó sávjában (content-alja alatti
  sáv): oldal 1, 2, 19, 20, 37, 38, 43, 44 → **MINDENHOL 0 tintapixel**.
- Az AI-jelölések színe: szerkesztőben látszik (2 span), belívben 0 span. ✅

---

## Task ID: L1 — Sikeres válasz utáni AZONNALI FOLYTATÁS + 1 órás válaszvárakozás (2026-11-06)

**Felhasználói kérés:** „opcionális kapcsoló a beállításokba a helyi modellek
várakoztatásához, hogy sikeres válasz esetén ne várakozzon az előre beállított
hosszú perceket, hanem a válasz feldolgozása után azonnal küldheti a
következő feladatot" (+ a korábbi 1 órás várakozás kérése).

**Új beállítások (ProviderSettings — types.ts):**
- `localLLMResponseTimeout` — 30–3600 mp (1 ÓRA), alap 300. A helyi modell
  válaszvárakozása (a korábbi beégetett 300 mp helyett).
- `localLLMFastForward` — kapcsoló: sikeres válasz után NINCS szünet a
  feladatok között (a modell „Szünet"/delay átlépése); SIKERTELEN válasz
  után a szünet továbbra is érvényes.

**Kód:**
- `aiText.ts` local ág: timeout a beállításból; batch-throttle: sikeres
  batch után fastForward → delay = 0 (log: „Fast-forward").
- `aiBase.ts` getAIResponse local ág: állítható timeout (AbortSignal.any —
  korábban itt NEM volt timeout, egy nem válaszoló szerver örökre akasztott).
- defaults: `localLLMResponseTimeout: 300, localLLMFastForward: false`.

**UI:** `SettingsModule.tsx` (Beállítások → Külső Eszközök → Helyi modellek):
„Válaszvárakozás (mp — max 1 óra)" számbevitel + „Sikeres válasz után
azonnali folytatás" kapcsoló. (`GlobalAIMenu.tsx`-be is bekerült ugyanez —
megjegyzés: a GlobalAIMenu e verzióban nincs bekötve, a SettingsModule a valós
beállítófelület.) Böngészőben ellenőrizve: mindkét vezérlő látszik. ✅

---

## Task ID: C1 — VÁZLAT-KONTEXTUS nagy munkákhoz a modellválasztóban (2026-11-06)

**Felhasználói kérés:** „az olyan nagy mértékű munkákhoz, mint például a
teljes elemzés, vagy épp a formázás, esetleg a teljes könyv írása kellene
egy vázlat készítés ami igazodna a történethez és kisebb csomagok esetén is
adna egy alap vázat a modellnek a korábbi tartalomról, vagy eredményeiről…
Ezt a modell választóba kellene illeszteni."

**Új modul:** `services/ai/aiOutline.ts`
- `ensureStoryOutline()` — a történet vázlatának elkészítése EGY hívással
  (a munkát végző modelllel!), tartalom-hash alapján gyorsítótárazva
  (localStorage: `sa_story_outline_<kulcs>`); a tartalom változásakor újraépül.
  Kimenet: logline, téma/hangnem, stílus, karakterek, cselekménypontok,
  fejezet-összefoglalók — kompakt JSON.
- `buildContextPreamble()` — csomagonkénti TÖMÖR bevezető (max ~1400 kar.):
  a vázlat + az EDDIGI EREDMÉNYEK rövid kivonata (utolsó 3 csomag, csomagonként
  max 140 kar.) + „EZ AZ N/RÉSZ" tájékoztató. A kismodellek kontextusablakát kíméli.

**Integráció:**
- `aiText.ts getAIEditSuggestions` (javítás/bővítés/folytatás/korrektúra/
  formázás — a teljes elemzés és formázás csomagolt feldolgozása): ha a
  modellnél be van kapcsolva a `contextOutline`, a csomagciklus ELŐTT vázlat
  (cache vagy 1 extra hívás), minden csomag promptjába a preamble, minden
  sikeres csomag után digest-rögzítés.
- `storyAnalyzer.ts analyzeStoryForBible` (teljes elemzés): a gyorsítótárazott
  vázlat (ha van) kontextusként a promptba — NEM kér új hívást.
- `types.ts ModelConfig.contextOutline?: boolean`.

**UI:** `ModelManager.tsx` (Modell Menedzser → modell sor kibontva):
„Vázlat-kontextus" kapcsoló magyarázó szöveggel. Böngészőben ellenőrizve:
a kapcsoló látszik, a beállítás a `ai_model_settings`-be mentődik
(`google:gemini-1.5-flash-latest: contextOutline=true`). ✅

**Build/telepítés:** vite build OK (3× patch_assets), szerver újraindítva,
`:3001/` == dist checksum, gateway-lánc OK.

## GitHub szinkron + SA_DEV fájl-szintű keményítés (2026-11-06, Task G1)

**GitHub:** a teljes, aktuális állapot feltöltve a
`kirrdauniverse-collab/StoryAliveStudio` repó `main` branchére
(16cd35f + követő commit): forrás + dist/ + nextjs-wrapper/ + config/
(ai_config + projektek) + worklog/napló + .gitignore (node_modules,
logok kizárva). 0 fájl törlődött a repóból (a helyi állapot szupershalmaz).

**SA_DEV keményítés (S1 lezárása):** a server.ts-ben a dev-gate még a régi
`NODE_ENV !== "production"` feltétel volt (a reggeli újjáépítéskor a javítás
fájlba nem íródott bele — csak a futtatókörnyezet restart vitte). Most fájlba
írva: dev mód CSAK `SA_DEV=1` esetén, alapértelmezés a production dist/.
Füstteszt: env nélkül → dist index.html md5 egyezik; SA_DEV=1 →
„[server] DEV mód” log + @vite/client a HTML-ben. ✅

**Tanulság:** javítást mindig a FÁJLBA kell írni, nem csak a futó folyamat
környezetébe — a sandbox törlése egyébként végleg elvitte volna.

## Task ID: M3 — SZERKESZTŐI MARGÓ-ÁTLÉPÉS KIZÁRÁSA + VILLANÁSMENTES TÖRDELÉS (2026-11-06)

**Felhasználói jelzés:** „Már a szerkesztőben is átlépi a szöveg a
margót!!!!" — a GitHubról futtatott verzióban a szerkesztőben is margóra
lépett a szöveg. Követelmény: belív = szerkesztő WYSIWYG (kivétel: vágó-
/margóvonalak; AI-utasítás színezés CSAK szerkesztőben).

**Gyökérok (reprodukcióval igazolva):** a projekt betöltésekor a nyers,
tördelés NÉLKÜLI HTML megy a DOM-ba (TextEditor.tsx L784), és csak egy
debounce-olt timer (setTimeout + rAF) után fut le az executeLayout. A két
pont között a böngésző KIRAJZOLJA a tördeletlen szöveget — az folyamatosan
átfolyik az oldalak közti réseken és a margókon. Gyors gépen ez egy
villanás, a felhasználó LASSÚ gépén másodpercekig látható.

**Javítás (3 réteg):**
| Réteg | Fájl | Változás |
|---|---|---|
| Villanás-clamp | TextEditor.tsx | `beginContentSwap()` (AZONNALI visibility:hidden + 8mp biztonsági időzítő) minden teljes tartalomcsere után (betöltés, külső szinkron, undo/redo, fullContentReset); `executeLayoutClamped()` — elrejt → tördel → visszaállít EGY szinkron JS blokkban, így a böngésző CSAK a kész, tördelt állapotot rajzolja ki. Kivételkor emergencyAlignToGrid fut. |
| "fits" szigorítás | EditorLayoutEngine.ts | a `data-layout-fits` jelölést CSAK akkor fogadjuk el, ha a tényleges elem-alja is a tartalomterületen belül van (a range-mérés és a valódi elem-magasság eltérhet — a belív/PDF kivágása a margónál vág) |
| Végső margó-garancia | EditorLayoutEngine.ts | ÚJ passz a tipográfia UTÁN: bármely elem, ami >TOL-lal lóg az alsó/felső margóba, a következő oldal tartalomtetejére tolódik (max 6 iteráció, oldal-tetején álló oszthatatlan elemet kivéve — azt a kép-magasságplafon védeti). ÚJ export: `emergencyAlignToGrid()` — ha kivétel szakítja meg a tördelést, minimális igazítás akkor is fut. |

**Verifikáció (valódi böngésző, a felhasználó projektjével — A5, 23mm
margó 3mm kifutóval, tükörmargó 8mm, 1.15 sorköz, 259 blokk, 41 oldal):**
- SZERKESZTŐ blokk-szint: 0 alsó / 0 felső margó-átlépés (max eltérés 0 px).
- SZERKESZTŐ sáv-szint (Range-rectek): 0 átlépés mind a 4 oldalon (max
  felső +0.31 px szubpixel).
- BELÍV fotó mód (a felhasználó beállítása): oldalak 1, 2, 35, 36, 41
  pixelpontos tintavizsgálata a margóvonal alatti/feletti sávokban:
  MINDENHOL 0 tintapixel (a fejléc/lábjegyzés a margó közepén, ahol
  tervezetten van).
- Gépelés + undo (both beginContentSwap útvonalak): működik, 0 konzolhiba.

## Task ID: B5 — ZOOM-RUTIN BELÍV: a belív a szerkesztő zoom-logikájával renderel (2026-11-06)

**Felhasználói jelzés:** „A szerkesztő valóban [jó], de a belív továbbra is
levágja. Nem lehetne a zoom rutinjával elkészíteni a belívet? az elvileg
tökéletesen zsugorítja belív méretűre a szöveget."

**Gyökérok:** a natív (renderelt) belív-oldal a tördelt HTML-t egy SVG
`<foreignObject>`-ben jelenítette meg egy `.np-wrap` párhuzamos CSS-sel, és a
kivágási ablak a MARGÓVONALNÁL vágott (top:mTop / bottom:mBottom). Két
szerkezeti hiba ebből:
1. A foreignObject MÁSODIK tördelési kontextus — a rejtett mérődobozban
   mért sormagasságoktól néhány tized px-et elcsúszhat a szöveg, és
2. a tördelőmotor ±2px (TOL) tűrése pontosan a margóvonal alatti sávban
   lakik — a margónál vágó ablak ezért levágta az utolsó sor betűit.

**Javítás — a felhasználó javaslatával, a zoom-rutinnal (WYSIWYG garancia):**
| Fájl | Változás |
|---|---|
| `BookBinderPreview.tsx` | `NativePage` ÚJRAÍRVA: a natív mód a TELJES (1:1) oldalméretű ÉLŐ DOM-oldalt rendereli a szerkesztővel azonos osztályokkal (a sanitizedHtml-ben lévő `.editor-content` wrapper + globális index.css), majd `transform: scale(k)` + `transform-origin: top left` zsugorítja a megjelenítési méretre — pont, ahogy a szerkesztő zoom-ja. `k` a megjelenítési doboz szélességéből számolódik ResizeObserverrel. SVG/foreignObject és a `.np-wrap` CSS TÖRÖLVE. A kivágás az OLDAL határánál van (mint a szerkesztő oldalnézete), nem a margóvonalnál. |
| `BookBinderPreview.tsx` | header/footer margó-céljai a tartalomhoz igazodva (a `applyBlockMirrorMargin` logikája): nem-mirror módban mostantól a gutter-t is tartalmazzák — korábban a fejléc/lábléc a tartalomhoz képest balra csúszott. |
| `captureService.ts` | `buildPageNode` (Fotó mód + nyomdai PDF): a kivágó ablak az OLDAL határánál vág (top:0, height:pageH) és a wrapper offsetjéből a `+ mTop` eltűnt — a natív móddal 1:1. `mirrorTargets` ugyanaz a gutter-javítás. |

**Miért ez a jó megoldás:** a transform NEM számolja újra a layout-ot
(arányosan zsugorítja a kirajzolt oldalt), nincs második tördelési kontextus,
nincs párhuzamos CSS — a belív szerkezeten AZONOS a szerkesztővel. Az
AI-utasítás színezés továbbra is tiltott a belívben
(cleanContentForExport kibontja a spaneket).

**Verifikáció (valódi böngésző, 259 blokkos / 41 oldalas projekt,
A5, 20mm margó + 3mm kifutó, tükörmargó 8mm gutter, 1.15 sorköz):**
- SZERKESZTŐ: 0 margó-átlépés (259 gyermek, 41 oldal).
- BELÍV NATÍV (zoom-rutin): 11., 12., 13., 14., 41. oldal — első sor
  pontosan a 87px-es felső margónál; utolsó sor alja 695/694/547 ≤ 707
  (margóhatár); 0 oldalhatár-átlépő elem; a KÉPERNYŐN mért pozíció == a
  tördelt pozíció (nincs újratördelés); oldalszám 41 = szerkesztő 41.
- BELÍV NATÍV pixel-szint (11-12. oldal): alsó margósávban 0 sötét pixel.
- BELÍV FOTÓ mód (új buildPageNode): 11-12. oldal alsó margója 0,00-0,02%
  (csak a lábléc antialiasingje) — a PDF export ugyanezen az útvonalon fut.
- WYSIWYG paritás: a belív wrapper és a szerkesztő ugyanazon a motorfutáson
  alapul (azonos 259 gyermek, azonos első-elem-geometria: marginTop 874,
  marginLeft -15), 0 konzolhiba.

## Task ID: B6 — FOTÓ MÓD ÉS NYOMDAI PDF: valós méretű ÉLŐ DOM-rögzítés (2026-11-07)

**Felhasználói jelzés:** „A natív mód tökéletes, a fotó mód nem sajnos.
Szerintem azt ki is vehetünk, mert a natív is ugyanazt az eredményt adja,
ugye? Ha szerinted inkább tartsuk meg akkor viszont javítani kell! Arra
szerintem az lenne a megoldás, hogy a szerkesztőből ideiglenesen kivenni a
margó és vágó jeleket majd valós méretben készíteni a fotókat, a belívben
pedig zsugorítani őket a belív méretéhez!"

**Döntés: a fotó mód MEGTARTÁSA + JAVÍTÁS**, mert:
1. A fotó mód motorja (captureNode) a NYOMDAI PDF exporttal KÖZÖS — a mód
   eltávolítása nem szüntette volna meg a hibát, csak elrejtette volna: a
   kinyomtatott PDF ugyanígy vágott volna. A motort mindenképp javítani kellett.
2. A javított fotó mód a PDF oldalainak pontos előnézete (ugyanaz a kód fut),
   plusz nagyítás (zoom) — nyomtatás előtti ellenőrzésre.
3. A margó/vágó jelek eleve NEM kerülhetnek a fotókba: a rögzítés a rejtett
   tördelő-másolatról készül (soha nem az élő szerkesztővászonról).

**Gyökérok (miért volt hibás a fotó mód, miközben a natív tökéletes):** a
régi captureNode az oldalt SVG <foreignObject>-be szerializálta — az egy
KÉP-kontextus, amelyben a tartalom ÚJRATÖRDELŐDIK egy részleges CSS-tükörrel
(EDITOR_CONTENT_CSS), és a FontFace API-val regisztrált betűtípusok ott
NEM tölthetők be. Az eltérő sormagasságok elcsúsztatták a sorokat →
levágott betűk. A natív mód azért tökéletes, mert ÉLŐ DOM-ban tördel.

**Javítás — a felhasználó javaslatával („valós méretben készíteni a fotókat,
a belívben pedig zsugorítani"):**
| Fájl | Változás |
|---|---|
| `services/captureService.ts` | `captureNode` ÚJRAÍRVA: az oldal-DOM (buildPageNode, 1:1 oldalméret) az ÉLŐ dokumentumba akasztódik (position:absolute; left:-10000px — képernyőn kívül), 2 rajzolási kör + document.fonts.ready után a html2canvas rögzíti a VALÓDI layoutot a VALÓDI betűtípusokkal — nincs második tördelési kontextus, nincs CSS-tükör. A node saját papírszíne adja az opak alapot. A régi SVG-útvonal `captureNodeViaSvg` néven VÉSZTARTALÉK marad. |
| `services/captureService.ts` | `import html2canvas from 'html2canvas'` — a csomag a bundle-ből jön (package.json-ban már volt), CDN-függés megszűnt. |
| `index.html` | A felesleges html2canvas CDN <script> TÖRÖLVE (a global sehol nem volt használatban — csak a bundle-import él). |
| `services/mediaExport.ts` | Halott `declare const html2canvas` törölve. |
| `services/customFontService.ts` | MINDEN egyedi betűtípus mellé <style>@font-face … src:url(data:…)</style> tükör is kerül a document.head-be (`ensureFontFaceCss`, mágia-bájtos formátumfelismeréssel) — így a html2canvas iframe-klónja is a VALÓDI betűtípus-metrikákkal tördel (a FontFace-API regisztráció klónba nem másolódik át). |

A belív megjelenítés változatlan: a kész PNG-t az SVG viewBox arányosan
zsugorítja a megjelenítési méretre — pontosan a felhasználó javaslata.

**Verifikáció (valódi böngésző, a felhasználó 259 blokkos / 41 oldalas
projektje, A5, 20mm margó + 3mm kifutó, tükörmargó 8mm gutter, 1.15 sorköz):**
- Fotó generálás: 41/41 oldal, érvényes PNG-k (~60-460 KB), ~80 mp összesen
  (haladás-jelzővel); 0 konzolhiba, 0 oldalhiba, nincs ErrorBoundary.
- Margó-vizsgálat (tinta-pixel analízis a PNG-ken): 21-22. oldal tartalma
  98..702 sorok közt a [87..707] tartalom-sávban; 23-24. és 41. oldal szintén
  tiszta; a margóvonalak melletti gyanús sávokban és az oldaléleken 0 tinta.
- WYSIWYG paritás fotó ↔ natív (azonos 1118×1588 raszteren): az ELSŐ
  tintasor megegyezik (197 vs 197, ill. 196 vs 197), az utolsó ≤2 page-px,
  oszlop-profil korreláció 0,985 (shift 0), sor-profil 0,82 @ 1px shift —
  a két mód UGYANARRA a tördelésre rajzol.
- Zoom (nagyító) modal: kinyílik, +/- skáláz (1→3), kattintásra zár.
- Szerkesztő a végén is ép (64 360 karakter), 0 hiba.

**Megjegyzés (teljesítmény):** a html2canvas oldalanként ~1,5-2 mp — a fotó
előnézet/PDF generálás a réginél lassabb, cserébe a tördelés GARANTÁLTAN az
élő szerkesztőével azonos. A natív mód továbbra is azonnali.

---

## Task ID: K1 — KÓDELEMZÉS-JAVÍTÁSOK: külső AI-jelentés kritikai ellenőrzése (2026-11-07)

**Esemény:** a felhasználó egy másik AI (Claude) kódelemzési jelentését hozta
(TextEditor + AI szolgáltatások, 15 megállapítás + 10 javaslat A–J). MINDEN
állítást ellenőriztünk a tényleges, GitHubról frissen klónozott kód ellenében
— a jelentés egy korábbi kódverziót tükrözhet, több javaslata elavult vagy
kifejezetten káros lett volna.

**Igazolt és JAVÍTOTT állítások:**

| # | Állítás | Javítás |
|---|---|---|
| 1.1 | `inferProviderFromModelId`: duplikált mistral/pixtral ág (halott kód) | `aiBase.ts`: a 16. ág törölve (az 5. ág mindig előbb illeszkedik) |
| 1.2 | Kettős `onAiStatusChange` useEffect | `TextEditor.tsx`: összevont effekt `isWorkActive \|\| loading` — nemcsak redundancia: ha a loading lejárt de a munka élt, a szülő HAMIS státuszt kapott (valódi hiba) |
| 1.4 | `@google/genai` import aktív | `aiText.ts` `Type` + `aiMedia.ts` `Modality` (ezt Claude nem találta!) — mindkettő halott import, törölve; a csomag a `package.json`-ból is kikerült |
| 2.3 | `AbortSignal.any` fallback: előre-abortált signal esetén a Stop hatástalan | `aiText.ts createSignalWithTimeout`: `externalSignal.aborted` előreellenőrzés + egyszer-biztos abort |
| 2.6 | Vázlat-kontextus hiba csendes | `aiText.ts`: a catch-ben a meglévő `onProgress` csatornán is figyelmeztetés megy („⚠️ Vázlat-kontextus generálása sikertelen…") |
| 2.2/rész | `resolveModel`: két azonos if-ág | Összevonva, a SZÁNDÉKOS viselkedés (⭐ alapértelmezett modell elsőbbsége, 2026-11-01-i felhasználói kérés) dokumentálva |

**ELUTASÍTOTT javaslatok (indoklással):**
- **F (NightShift max=1 kényszer):** a `0 = végtelen` DOKUMENTÁLT, szándékos
  alapértelmezés (Éjjeli műszak lényege), a UI-ban explicit figyelmeztetés
  szerepel rá. Async backoff-ciklus, nem fagyás — a Stop gomb (signal) működik.
- **D (auto mód `getBestModelForTask` előnyben):** visszahozna egy régi,
  felhasználó által jelentett hibát (a ⭐ választás nem lépett életbe).
- **3.4/I (TreeWatcher őrfeltétel):** ELAVULT — a `!range.collapsed` őrfeltétel
  MÁR benne van a kódban (updateToolbarState).
- **1.3 („ komment-törmelék"):** téves — a `// Ez a flag:)` szándékos,
  dokumentáló komment (alatta 4 pontos felsorolás).
- **3.1/J (undo bookSettings):** a `if (prev.bookSettings)` védő KORREKT —
  régi/importált projekteknél a snapshotban nincs bookSettings, a „mindig
  visszaáll" rontana. Működik tervezés szerint.
- **3.2/H (execCommand → Range API):** elhalasztva (tech-adósság) — a
  paste-útvonal érzékeny (AI-színezés, képek), az execCommand minden élő
  böngészőben működik.
- **2.5 (localStorage↔IndexedDB tranzakció):** ismert, kommentekben dokumentált
  kockázat; strukturális átírás túl nagy kockázat most.

**BÓNUSZ — a tsc-ellenőrzés során talált, Claude által nem észlelt ELŐ-EXISTING
hibák (mind javítva):**
1. `aiText.ts` continue-fallback ág: a `chunk` változó HATÓKÖRBEN SEM VOLT
   (ReferenceError, ha az ág valaha futott) → `batchResults.forEach((chunkRes,
   resIdx))` + `const chunk = batch[resIdx] || ''`.
2. `applySafiRule(cleanedSuggested, imageMap)`: a függvény 1 paraméteres,
   a felesleges 2. argumentum törölve.
3. `modelConfig.providerId/contextOutline`: a getModelConfig visszatérési
   típusa nem tükrözte a Modell Kezelő által mentett extra mezőket → típusbővítés.
4. `SettingsModule` prop: a funkcionális setState-hez a típus szűk volt → bővítve.
5. `aiBase.ts` 404-kezelő: elérhetetlen (holt) `audio` ág törölve — a
   hangteszteket a dedikált audio-blokkok kezelik le korábban.

**Verifikáció:**
- `tsc --noEmit`: 16 → **0** alkalmazás-hiba (csak a sandbox-only
  `nextjs-wrapper/` marad, ami nem része a buildnek).
- `vite build` + `patch_assets.py`: rendben; bundle 2 012 942 → 2 012 772 bájt.
- agent-browser (valódi Chromium, production dist @ :3001): alkalmazás betölt,
  mind a 7 modul (Szerkesztő/AI Író/Könyvkötő/Képregény/Hangoskönyv/Filmes/
  Játéksufni) elérhető; szerkesztőbe 146 karakteres tesztszöveg beírva; AI Író
  panel (8 sablon) és Beállítások renderel; **0 konzolhiba, 0 page error**.

---

## Task ID: E1–E5 — MILESTONE-JAVÍTÁSOK: EPUB, FB2, PDF fej/lábléc, Apple Books, tartalomjegyzék (2026-11-08)

**Esemény:** a felhasználó korábbi 5 pontos visszajelzésének javítása. (A kód
egy kontextus-vesztés előtti munkamenetben készült; ebben a sessionben
verifikáltuk, lefordítottuk és lezártuk.)

**E1 — EPUB figyelmeztetés megszűntetése (olvasói „Yes"-ablak):**
- `dcterms:modified`: `toISOString()` ezredmásodpercet ad — EPUB 3 spec szerint
  PONTOSAN `YYYY-MM-DDTHH:MM:SSZ` kell → `.replace(/\.\d{3}Z$/,'Z')`.
- `dc:identifier`: a `${Date.now()}-storyalive` nem UUID → `crypto.randomUUID()`
  (RFC 4122 v4 fallback-kel), és az OPF + NCX most UGYANAZZAL a könyvenkénti
  UUID-vel íródik (korábban ms-ra eltértek).
- Képhivatkozás: a fejezetfájlok az OEBPS gyökérben vannak → a helyes relatív
  út `images/...` (a korábbi `../images/...` a ZIP gyökerére mutatott — törött
  hivatkozás, EPUBCheck hiba).
- **Verifikáció (tsx teszthámor, `scripts/ebook_test/`):** a generált EPUB-okban
  `dcterms:modified=2026-11-07T18:29:07Z` (ms nélkül), érvényes UUID, OPF=NCX
  uid egyezik, képhivatkozás `images/img1.png`. ✔

**E2 — FB2:** maga a generálás helyes volt (FictionBook XML); a felhasználó
nem tudta, mivel nyitható meg → PrintExportDialog: tipp-box (FBReader,
CoolReader, KyBook iOS, AlReader Win/Android; Apple Books NEM támogatja).

**E3 — PDF fej/lábléc oldalszám-stílus:** `captureService.resolveHeaderFooter` —
a lábléc most MINDEN ágban a `formatPageNumber` stílusát kapja (cyberpunk,
római, bináris…), pontosan mint a belív. Korábban az üres lábléc és a
kiegészítő szöveges lábléc ág NYERS arab számot írt. (A belív-logika
ÉRINTETLEN maradt — csak a PDF-rögzítés olvassa fel máshogy.)

**E4 — Apple ebook (.ibooks):** az .ibooks formátumot az iBooks Author
készítette, amelyet az Apple 2020-ban VÉGLEGESEN megszüntetett; zárt formátum.
Az Apple Books ma szabvány, EPUBCheck-tel validált EPUB 3-at használ (a Pages
is ebbe exportál). Új „APPLE BOOKS" formátumválaszték: szigorú EPUB 3
(`generateAppleBooks` = E1-javított EPUB), mentési párbeszéd felirata
„Apple Books e-könyv (EPUB)"; használati tipp-box (iPhone/iPad: Fájlok →
Megosztás → Apple Books; Mac: dupla kattintás / Books → Importálás).

**E5 — Tartalomjegyzék-opció:** PDF-nél alapból BEKAPCSOLT, e-könyvnél alapból
KIKAPCSOLT (felhasználói kérés). PDF: fejezetcímek valódi oldalszámokkal — a
tördelés UTÁN, `offsetTop`-ból utólagos kitöltés (flex-sorok, a szám rögzített
szélességű span-ben → nem csúsztatja el a tartalmat). EPUB/FB2/HTML: látható
„Tartalomjegyzék" oldal opcióként (`includeToc`). Új: Markdown (MD) export
az íróknak/verziókövetéshez.

**Érintett fájlok:** `services/ebookExport.ts`, `services/mediaExport.ts`,
`services/captureService.ts`, `components/PrintExportDialog.tsx`,
`scripts/ebook_test/` (Node teszthámor; `saveFile` 3. opcionális paramétere
a típusellenőrzéshez pótoltuk).

---

## Task ID: F1/F1b — FLUX KÉPGENERÁLÁS (Kiro-javaslat okos beépítése) (2026-11-08)

**Esemény:** a felhasználó a Kiro-féle változat Pollinations FLUX hívókódját
hozta, és az okos beépítését kérte. A Kiro-mintát (böngészőszerű fejlécek,
újrapróbálkozás, base64 visszatérés, méretellenőrzés) a MI architektúnkba
(Vite+React+Express, `services/ai/aiImage.ts` + `server.ts` /api/image-gen)
adaptáltuk — nem Next.js route-ként, mert nálunk a szerverproxy már létezett.

**MÉRT TÉNYEK (curl, 2026-11-08) — a Pollinations névtelen szintje:**
- `GET image.pollinations.ai/models` névtelenül: `["sana"]` — csak ez a képmodell.
- `model=flux` ÉS `model=turbo` (és bármely modellnév) ugyanarra a sana
  backendre map-el: a kép HTTP 200-val jön, de a kért modell névtelenül NEM fut
  (a válasz Exif-JSON-jében `"actualModel":"sana"`). Regisztrált pollen tokennel
  (enter.pollinations.ai) fut a valódi modell.
- A 402 „Payment Required" NEM modell-függő: IP-sebességkorlát, 1 kép / 45 s.
  Két formában jelentkezik:
  (a) 402 + JSON hiba („Free limit reached… Retry after Ns") — csupasz Node
      fetch esetén;
  (b) 402 + `image/jpeg` TÖRZS + `retry-after` fejléc — böngészőszerű fejlécek
      (User-Agent/Accept/Referer) mellett. **A JPEG törzs STATIKUS PLACEHOLDER:**
      két eltérő prompt+seed (zöld sárkány vs. gőz léghajó) BITRE UGYANAZZAL a
      11 935 bájtos törzzel tért vissza (MD5 egyezés)! Soha nem szabad elfogadni.
- Ugyanaz a prompt+seed gyors egymásutánban kétszer → bájtban azonos, HTTP 200
  (szerveroldali cache) — a korlát az ÚJ generálásokat szabályozza.

**F1 — modell-regisztráció és alapértelmezés (flux):**
- `staticRegistry.ts` POLLINATIONS_MODELS: új `flux` (🖼️, 🆓), a régi
  `pollinations-image` alias FLUX-ra mutat, `turbo` külön bejegyzés (⚡).
  A leírások a mért tényeket tükrözik (névtelenül sana backend, tokennel
  valódi modell).
- `server.ts` /api/image-gen: alapértelmezett modell turbo → flux;
  `nofeed=true` (a felhasználó könyve ne kerüljön a nyilvános feedbe) és
  `enhance=false` (a kliens már előkészített promptot küld) paraméterek.
- `aiImage.ts`: modell-map-elés egyszerűsítve (minden → flux, turbo除外);
  1. szintű modell-fallback: ha a kért modell nem megy, flux retry MIELŐTT a
  2. szintre lépnénk. A 2. szintű canvas-URL is `nofeed=true&enhance=false`.
- `SettingsModule.tsx`: provider-egészségteszt `model=flux`-szal.

**F1b — szerveroldali okos letöltés (Kiro-minta hármasa):**
1. **Böngészőszerű fejlécek** (User-Agent: Chrome 131, Accept: image/*, Referer:
   image.pollinations.ai) — bot-szűrők ellen.
2. **Okos újrapróbálkozás** (max. 3 kísérlet): 402/429 + JSON „Retry after Ns"
   vagy `retry-after` fejléc → a szerver KIVÁRJA a megadott időt (max. 20 s-ig)
   és újrapróbál; 5xx → 2 s; végleges 4xx → azonnal hiba. A 402 JPEG-törzsét
   (placeholder!) SOSEM fogadja el — csak `response.ok` + `image/*` + ≥1000 bájt.
3. **Méretellenőrzés:** 1000 bájt alatti „kép" hibaoldalnak számít → újrapróbál.

**Kliensoldali 3-szintű fallback (megmaradt):** 1. szint /api/image-gen proxy
(base64, nincs CORS), 2. szint canvas-konverzió, 3. szint placeholder-kép.

**Verifikáció (mind élő, 2026-11-08):**
- `tsc --noEmit`: 0 alkalmazás-hiba (csak sandbox-only nextjs-wrapper marad).
- `vite build` + `patch_assets.py`: rendben (bundle 2 020 294 bájt). Megjegyzés:
  a `@heyputer/puter.js@2.6.5` publikált csomagja sérült (hiányzó
  `operations/upload/`) — `bun install --force` újratelepítéssel helyreáll.
- /api/image-gen curl: 1. kérés 200 (21 708 bájt, 1 kísérlet); azonnali 2.
  kérés: 402 → 20 s + 19 s kivárás → **3. kísérletre SIKER** (21 391 bájt,
  igazi kép — a napló a teljes retry-idővonalat mutatja).
- agent-browser (valódi Chromium, :3001): FLUX (Pollinations) / Pollinations Kép
  (FLUX) / Turbo (Pollinations) látszanak a Kép-modál modellválasztójában;
  FLUX kiválasztása → „Generálás és Beillesztés" → **teljes körű siker**:
  `[AIImage] Sikeres proxy képgenerálás (modell: flux, méret: 58805 bájt)` →
  data URL beillesztve a szerkesztőbe; modál bezárult; 0 konzolhiba, 0 page
  error; a képernyőkép tartománystatisztikája a kép jelenlétét igazolja.
