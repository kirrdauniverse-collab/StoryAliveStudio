# Story Alive — Átadási és folytatási dokumentum (HANDOFF)

> **Cél:** ez az EGYETLEN fájl, amiből bármelyik új csevegésben, BÁRMELY modellel, előzmények
> nélkül is zökkenőmentesen folytatható a projekt.
> **Használat:** az új csevegésben a felhasználó ennyit ír: *„Olvassd el a `storyalive/HANDOFF.md`
> fájlt, és onnan folytassuk!"*
> **Utolsó frissítés:** 2026-11-14, az M18 (ISBN-vonalkód a borítókon +
> sandbox-helyreállítás) kiadása után — teljesen önálló átadási változat
> (felváltja minden korábbi HANDOFF-verziót).

---

## 0. Pillanatnyi állapot EGY BEKEZDÉSBEN (TL;DR)

**Story Alive (v_0.44, M21, 2026-11-15)** — átfogó, magyar alapnyelvű kreatív író
alkalmazás AI-támogatással: AI-szövegszerkesztő valódi oldal-tördelőmotorral (WYSIWYG),
könyvkötő nyomdai PDF/EPUB-exporttal (kifutó trim+2×bleed + vágási jelek), borítón
HÚZHATÓ KÉPELEMEKKEL (JPG/PNG/GIF/BMP), képregény-, hangoskönyv-, film- és
játékkészítő modulokkal, offline app-shell-lel. Stack: Vite + React 19 + TypeScript +
Tailwind 4 + Express (bun). **M21 (legutóbbi):** a helyi modellek (LM Studio/Ollama)
5 perc után timeout-halálának gyökéroka (a naplókból bizonyítva): az M19 óta a
300 mp-es AbortSignal.timeout a STREAM-olvasásra is hatott — a dolgozó modellt
vágta le (1184/1641 kar. elveszett, félbevágott JSON → 'nem dolgoznak'); JAVÍTVA:
fetch-timeout Promise-versennyel (csak kapcsolat), stream → chunkonként újrainduló
inaktivitási óra, szerver-proxy ugyanez, extractJson félbevágott-tömb-javítás,
megtagadás-statisztika pontosítás (Mistral valójában dolgozott). Élő bizonyítékok:
T5/T6/T7 + app-ban Teszt generálás → teljes válasz. **M20:** fejléc-stílusátvitel,
átméretezhető panelek/modálok (perzisztens), kifutó-szemantika, borító-képelemek,
dupla-újraindulás, ORNITH-diagnózis, Pollinations-bazilika-védelem. **M19:** offline
shell (SW), lokális streaming + abort/részeredmény, proxy-javítások. FONTOS
TANULSÁGOK: (1) a sandbox-újraindítás a storyalive/-t régi pillanatképre állíthatja —
ilyenkor: projects mentés → .secrets/gh_token.b64 → ff-pull → projects vissza →
puter-stub (node scripts/fix-puter-stub.mjs) → rebuild → restart; (2) a fetch()
AbortSignal-ja a response BODY-olvasására is hat — stream-olvasásnál SOHA ne
timeout-signalt adjunk a fetchnek, csak Promise-versenyt. Minden commitolva és pusholva, a munkafa tiszta.** Következő lépések: **9. fejezet**.
Rövid Session-vázlat a folytatáshoz: **11. fejezet** (oda-vissza bemutatkozó prompt).

---

## 1. Kritikus tanulság — olvasd el először!

**A sandbox-újraindítás gördítheti vissza a `storyalive/` mappát egy régebbi snapshotra,
ÉS törölheti a gyökér Next.js scaffoldot.** Ez már több alkalommal megtörtént (11-07 éjjel,
11-08 15:41, 11-09). Következmények és szabályok:

1. **Minden munkamenet végén commit + push kötelező** — a GitHub az egyetlen biztos
   perzisztencia. A snapshot csak a „legutóbbi session végének" állapotát tartja, sorrend
   nem garantált.
2. A push tokenje a `/home/z/my-project/.secrets/gh_token.b64` fájlban él (base64-kódolt
   GitHub PAT, chmod 600, a repón KÍVÜL). A `scripts/push_sa.sh` futásidőben olvassa,
   decode-olja és pushol vele. **A tokent SOHA ne írd commitba, e dokumentumba vagy bármilyen
   repóban lévő fájlba** — a tartalomszűrő/secret scanning visszavonná.
3. Ha a token lejár/visszavonásra kerül (401 Bad credentials), **új Personal Access Tokent
   a felhasználótól kell kérni chatben**, és a tartalmát frissíteni:
   `echo -n "ghp_..." | base64 > /home/z/my-project/.secrets/gh_token.b64 && chmod 600 ...`.
4. A preview-lánc helyreállítása tudásból (vagy e fájl 8. fejezetéből) lefuttatható.
5. **Érdemi kód-módosítás ELŐTT teljes biztonsági mentés kötelező** — 5.3 fejezet.

---

## 2. Mi az app? — teljes funkcióismertető

**Story Alive** — átfogó kreatív író alkalmazás AI-támogatással, **magyar alapnyelvű UI-val**
(további nyelvek: angol, német, francia — `services/i18n/`). A felhasználó VALÓDI, több
millió karakteres könyvet ír benne (a `config/projects/loaded-*.json` — vigyázni rá!).

### 2.1 A 7 modul (`components/`)

| Modul | Fájl | Mit tud |
|---|---|---|
| TextEditor | `TextEditor.tsx` (~4542 sor) | AI-támogatott szövegszerkesztő: javítás, bővítés, folytatás, korrektúra, formázás, AI-képgenerálás, színező, keresés/csere, undo/redo, valós oldaltördelőmotor (`components/editor/`), szakaszbeállítások, karakter/szó/oldal-számláló, kurzor-stílusok, zoom |
| BookBinder | `BookBinder*.tsx` | Könyvkötés: borító-készítő, belső oldalak (fotó/renderelt mód), ISBN vonalkód, élő előnézet, nyomdai PDF / EPUB / FB2 / Apple Books export, korrektúra-jelzés |
| ComicCreator | `ComicCreator.tsx` | Képregény-készítés AI-illusztrációkkal, karakterfelismerés, panel-buborékstílusok/-elrendezés |
| AudiobookCreator | `AudiobookCreator.tsx` | Hangoskönyv-gyártás: Google TTS, karakterenkénti hangok, fejezetek, MP3 (lamejs), lépésről lépésre (beállítás → átnézés → lejátszó) |
| MovieMaker | `MovieMaker.tsx` | Filmjelenet-vizualizáció: forgatókönyv-formátumok, tempó-elemzés, kameramozgás/zene-meta, AI-képjelenetek |
| GameCreator | `GameCreator.tsx` | HTML5 játék-generálás AI-val + társasjáték-szabályok: nehézség, elemzés, karakterek, küldetések, tárgyak |
| AIGenerator | `AIGenerator.tsx` | AI íróasszisztens: történetgenerálás, fordítás, elemzés,GlobalAI menü |

Minden modul adatmegőrző: a modul-állapot a projektbe mentődik (M10), modulváltásnál nem
veszik el; az AI-promptok közös **Story Bible**-kontextust kapnak (M11).

### 2.2 A 19 publikációs sablon (`types.ts` → `PublicationType`, tartalom: `components/ProjectTemplates.ts`)

- **BOOK** — klasszikus könyv (fejezetújrakezdés + initiálé alapból BE)
- **Naptár (6):** CALENDAR_PORTRAIT / LANDSCAPE / SQUARE / DESK / WALL / PLANNER
- **Újság (4):** NEWSPAPER / NEWSPAPER_CLASSIC / NEWSPAPER_MAGAZINE / NEWSPAPER_TABLOID
- **SCREENPLAY, BLOG, CV_RESUME, SYNOPSIS, POETRY, RECIPE, COMIC_BOOK, PHOTO_BOOK**

Naptár-eseménykategóriák: 16 db (ASTRONOMY…FILM, `types.ts` `CalendarEventCategory`; AI-esemény-
keresés modellválasztóval, `BookConfiguration.calendarAiModel`).

A sablonok a `ContentSanitizer` **védett zónájában** (`.story-template-container`) élnek —
lásd 4.3 és 10. fejezet! A BOOK csomag (K1, commit `0feabc7`): `chapterNewPage` (H1 laptetőre),
initiálé (3.2em díszbetű), `pageBreakStrictness` (1–99% keep-with-next címsorvédelem, 100%
= verseskötet-mód) — kapcsolók a TextEditorSettingsben (csak BOOK/POETRY/RECIPE típusnál).

### 2.3 AI-képességek

- **Szöveg/kép alapszolgáltató: Pollinations** (névtelen, élő modelllista ~86–87 modell,
  `services/ai/staticRegistry.ts`), **FLUX/Turbo** képgenerálás (okos retry 402/rate-limetre,
  statikus placeholder-JPEG felismerés és elutasítás — F1/F1b)
- **Gemini** (@google/genai), **Hugging Face** (videó), **Google TTS** (hang)
- További szolgáltatók a Beállításokban: OpenAI, DeepSeek, Grok, Mistral, Qwen, GLM (Zhipu),
  Kimi, Ernie, Puter.js, OpenRouter, lokális LLM (Ollama, LM Studio, GPT4All)
- API-kulcsok: Beállítások menü → `config/ai_config.json` (szerver oldali atomikus mentés)
- **Story Bible-konzisztencia (M11):** `services/storyBibleService.ts` →
  `buildStoryBibleContext()` injektálja a karakterek/helyszínek/cselekmény-világot a
  Game/Comic/Audiobook promptokba (MovieMaker a saját `analyzeStoryForBible` útján bővíti)

### 2.4 Export-vonalak (`services/`)

| Fájl | Kimenet |
|---|---|
| `textExportService.ts` | PDF, FB2, MD, HTML, TXT (stripHtml-tisztítás) |
| `mediaExport.ts` | Nyomdai PDF (CMYK-fill, DPI 150/300/600, borító, TOC, élő DOM-rögzítés html2canvas-szal — M7 valós kötőjelek) |
| `ebookExport.ts` | EPUB 2/3 + FB2 (xhtmlify érvényesítés, h1–h6 fejezetek, M9 motor-nyom-tisztítás) |
| `appleBooksExport.ts` | Apple Books fixált EPUB3 (FXL, OPF+NCX azonos UUID) |
| `captureService.ts` | html2canvas DOM-rögzítés (EDITOR_CONTENT_CSS tükör) |
| `coverExport.ts` | Borító-export |

---

## 3. Technológiai felépítés

| Réteg | Technológia |
|---|---|
| Frontend | Vite + React 19 + TypeScript + Tailwind CSS 4 |
| Szerver | Express (`server.ts`, 951 sor) — **bun** futtatja: `bun server.ts` |
| Éles mód | `NODE_ENV` nélkül is production: a `dist/` mappát szolgálja ki (nincs szükség buildhez) |
| Dev mód | `SA_DEV=1 bun run dev` (tsx watch + Vite middleware) — CSAK így kapcsol be |
| Build | `bun run build` = prebuild-stash + `vite build` + postbuild patch_assets; **M2.1 GRACE PERIOD**: az előző generáció assetjei megmaradnak (`.assets_prev` + no-clobber visszamásolás), hogy a cache-elt RÉGI index.html is elinduljon (különben a törölt hash-elt assetek 404-e miatt a felhasználó a „lassú betöltés" vészképernyőn ragad) |
| Verzió | **AUTOMATIKUS**: a bal felső „AI Studio v_…" a build-időben a gitből származik (`vite.config.ts` → `git rev-list --count HEAD` → `v_0.<szám>`, tooltip: rövid hash) |
| Teszt | `bun test` — bun natív futtató, **36 teszt / 75 assert, mind zöld** (4.8) |
| Perzisztencia — projekt | localforage (IndexedDB) **+** szerver-oldali JSON: `config/projects/*.json` |
| Perzisztencia — AI beállítások | `config/ai_config.json` a `/api/save-ai-config` végponton (atomikus írás) |
| Puter.js | A @heyputer/puter.js 2.2.15 csomag TÖRÖTT — a `scripts/fix-puter-stub.mjs` postinstall-horog javítja (bun install után automatikus; **ne töröld**!) |

### Kulcsfájlok (sorsszám 2026-11-13)

- `App.tsx` (1777 sor) — fő alkalmazás, modulváltó, startup modal, projekt-érzékelés,
  `updateProject` funkcionális formája (M10), autosave + `serverSaveError` jelvény
- `components/TextEditor.tsx` (4542 sor) — a szerkesztő magja (M11 óta bontás alatt, 9. fejezet)
- `components/editor/EditorLayoutEngine.ts` (1277 sor) — a tördelőmotor (4.1)
- `components/editor/hungarianHyphenation.ts` (342 sor) — magyar szótagoló (M12)
- `components/editor/ContentSanitizer.ts`, `SearchManager.ts`, `utils/layoutUtils.ts`,
  `utils/storyContextUtils.ts` (M11-ből kikerült kurzor-kontextus)
- `server.ts` (951 sor) — Express: AI-config API, projekt-mentés, statikus kiszolgálás
- `types.ts` (935 sor) — minden típus (PublicationType, BookConfiguration, Audio*/Comic*/
  Movie*/Game* modul-state típusok M10-ből)
- `index.css` (1438 sor) — tördelőmotor + sablon CSS + initiálé + kurzor-stílusok
- **Munkanaplók:** `worklog.md` (időrendi, mért adatokkal — a RÉSZLETEK itt!),
  `MODOSITASI_NAPLO.md` (felhasználói összefoglalók), `FUNCTIONAL_REGISTRY.md`,
  `KIRO_VERZIO_ELEMZES.md`, `VERIFICATION_CHECKLIST.md`, `README.md` (futtatási útmutató)

### Szerver API végpontok

`POST /api/save-ai-config`, `GET /api/load-ai-config`, `GET /api/projects`,
`POST /api/save-project`, `GET /api/load-project/:id`, `DELETE /api/delete-project`,
`POST /api/local-llm/proxy`, `GET /api/export-zip`.

---

## 4. Architektúra — az invariánsok, amiket NEM szabad megszegni

### 4.1 Tördelőmotor és a WYSIWYG-szabály

A szöveg a szerkesztőben NEM sima textarea: az `executeLayout` (EditorLayoutEngine) valódi
oldalakra tördel blokkokkal (lapváltás, sorkizárt mérés mélységi szinteken, margó-őr,
fejléc/lábléc, oldalszám). **A WYSIWYG-szabály: ugyanaz a motor tördel a szerkesztőben,
a belív-előnézetben (BookBinderPreview) és a nyomdai PDF/appleBooks-exportban — betűre
azonosnak kell maradniuk.** Ezért:

- minden motor-beállítást mind a **4 dims-készítő** átvisz (TextEditor, BookBinderPreview,
  mediaExport print-út, appleBooksExport) — új motorparaméternél mindet frissíteni kell!
- a margó-betartatás gépelés közben is él (M4 BETONFAL: `detectMarginViolation()` margó-őr,
  handleInput szinkron executeLayout 300ms throttle-lel);
- a kurzorkezelés invariánsai (M5/M5.1): offset-alapú restore (`restoreSelectionPreferOffsets`),
  `scrollCaretIntoView` KOMFORT-ZÓNA (`MARGIN = max(24, clientHeight*0.15)`), gyökér-kurzornál
  a saveSelection nem felülír;
- AI-utasítás a belívben normál szín (cleanContentForExport).

### 4.2 Szóelválasztási lánc (M6 → M8 → M12 — bonyolult, változtatás előtt olvasd el!)

- **„Sortörés-kényszerítés" csúszka** (`lineBreakStrictness`): 0–29% anywhere+break-all,
  30–69% break-word, 70–100% normal — EZ NEM AZ ELVÁLASZTÁS ERŐSSÉGE!
- **„Szóelválasztás" jelölőnégyzet** (`hyphenation`): a böngésző `hyphens:auto` szótárát
  kapcsolja be; limit `'5 2 2'` (M8: a '3' hétköznapi szavak töréspontját is kizárta).
- **„Kényszerített szóelválasztás" csúszka** (`hyphenationForce` 0–100, M12):
  `components/editor/hungarianHyphenation.ts` — magyar szótagoló motor (AkH 174–179),
  a szabályos töréspontokba lágy kötőjel (U+00AD) injektálás, a BÖNGÉSZŐ szótárával
  EGYÜTT (unió); digráf/trigráfvédelem, kétértelmű/kettőzendő pontok kihagyva
  (va-szon vs hosz-szú; cc/ssz/nny kettűzések); szavak elem-határokon át is. Sávok:
  minWord 7 (0–33) / 6 (34–66) / 5 (67–100) + minimum betűszámok; 0 = kikapcsolva.
  Bekötés: `executeLayout` 2b. lépés MINDEN mélységi mérés ELŐTT.
- **Párbeszéd-jel ragasztás (M8):** `stripDialogueDashGlue` + `applyDialogueDashGlue` —
  a „–" után WORD JOINER (U+2060) + NBSP, hogy a kötőjel a következő sor elejére kerüljön
  (magyar tipográfia). Minden tördelés elején visszavonjuk, split-merge után, mérések
  ELŐTT injektáljuk. A SearchManager (4 hely), ebookExport (3 hely), TOC-címkék
  kiszűrik a U+2060-ot.
- **NBSP-blob-gyógyítás (M12):** `normalizeWordGlueNbsp` — a színező &nbsp;-jei 88 szavas
  törhetetlen blobokat ragasztottak; a 3+ szavas futamok ragasztó NBSP-ei szóközzé alakulnak
  (az M8-védett párbeszéd-ragasztás és az 1–2 szavas szándékos ragasztások érintetlenek;
  hosszmegtartó → kurzor-stabil; idempotens).
- **Export-tisztítás:** `cleanContentForExport` + `stripHtml` (TTS/AI/txt) szűri a
  U+00AD/U+2060-ot; a PDF-út VALÓDI kötőjelre cseréli (M7 `collectHyphenationPoints`/
  `applyHyphenationPoints` — a html2canvas a CSS-festett kötőjelet nem tudja rajzolni).

### 4.3 ContentSanitizer — a VÉDETT ZÓNA

A ContentSanitizer eredetileg minden DIV-et P-vé alakított és törölte az inline stílusokat →
a CSS-grid alapú naptár/újság rácsok szétestettek (T1–T5, commit `290c6d0`). Most a
`.story-template-container` VÉDETT ZÓNA (a fertőtlenítő ÉS a tördelőmotor is tiszteli).
**Bármilyen sanitizer- vagy motor-módosításnál ellenőrizni, hogy a védelem érintetlen-e.**

### 4.4 E-könyv-tisztítás (M9)

`stripLayoutArtifactsForEbook` (ContentSanitizer): a tördelőmotor nyomai
(`data-layout-shift-*`, split-maradványok, px-margók) kiszűrése az EPUB/FB2/exportokból;
az `!important`-os SZÁNDÉKOS formázás megmarad. Strukturális regressziós tesztek: 4.8.

### 4.5 Perzisztencia és modul-állapot (M10)

1. **Projektek:** böngésző localforage (`current_project` kulcs) + szerver
   `config/projects/*.json`. A `loaded-*.json` a felhasználó VALÓDI könyve (~4,9 MB) —
   **éles tesztelés csak ÚJ ID-JÚ MÁSOLATTAL**, az eredetit soha ne írjuk felül!
   A startup modal „veszélyeztetett mentés" érzékeléssel indul.
2. **Funkcionális `updateProject`:** `Project | ((prev) => Project)` — a modulok
   `updateProject(prev => ({...prev, ...}))` formában írnak (stale-closure védelem).
3. **Modul-állapot típusok** a types.ts-ben (Audio*/Comic*/Movie*/Game* előtag, opcionális
   mezők) — GameCreator/ComicCreator/MovieMaker/AudiobookCreator local state-je a
   projektbe mentődik a debounced autosave-láncon.
4. **Mentés-jelzés:** a `/api/save-project` sikertelensége → `serverSaveError` állapot +
   piros jelvény jobb alul (i18n 4 nyelven) + logger.warn; sikeres mentésnél eltűnik.
   A böngészőbeli (IndexedDB) mentés továbbra is elsődleges.
5. **AI-beállítások:** SettingsModule → `/api/save-ai-config` (atomikus). A `savedAt` mező
   minden UI-mentésnél változik — önmagában zaj, nem kell commitolni.

### 4.6 i18n-szabály

Minden ÚJ UI-SZÖVEG mind a 4 nyelvre bekerül: `services/i18n/hu.ts` (alap), `en.ts`,
`de.ts`, `fr.ts`. A magyar az elsődleges — a többieket szinkronban tartani (M6/M12 minták).
**M13 óta mind a 4 fájl 977 kulcs, TÖKÉLETES PARITÁS** — új kulcsnál a paritást
ellenőrizni (a de/fr korábban 84+3 kulccsal maradt le; a PAPER_COLORS/PAPER_TYPES
konstansok fordítási kulcsai hiányoztak minden nyelvből — a BELSŐ panel nyers kulcsot
mutatott). A duplikált kulcssort a tsc azonnal jelzi (TS1117) — beszúrás után futtatni.

### 4.7 Naplózás

Alapból KI (Beállítások → Rendszernapló kapcsoló; KI állásban csak hibák rögzülnek —
`services/loggerService.ts`). A DEBUG NAPLÓ gomb törölve (UI1).

### 4.8 Teszt-alap (M10/M12)

```
bun test      →  36 teszt / 75 assert, mind zöld  (2 fájl)
  tests/ebookExport.test.ts           8 teszt / 42 assert  (EPUB/FB2 strukturális, M9/M10)
  tests/hungarianHyphenation.test.ts 28 teszt / 33 assert  (AkH 175a/175b, kihagyások, csúszka-sávok — M12)
```
A tsconfig a `tests/`-et KIZÁRJA (a teszt bun alatt fut); az ebookExport-teszt jsdom
globál-injektálást használ a dinamikus import ELŐTT és `URL.createObjectURL`-stubbal
elkapott Blobon vizsgál — lemezre semmi nem íródik. **Minden motor-módosításnál futtatni:
`bun test` + `bun run lint` (tsc --noEmit — 0 hiba az elvárás).**

---

## 5. Git / GitHub és a munkamenet-rituálék

- **Repo:** `https://github.com/kirrdauniverse-collab/StoryAliveStudio.git` (PRIVÁT,
  branch: `main`, 33+ commit, LINEÁRIS történet). Klón: `git clone ...`
- **Push** (token futásidőben, repón kívüli tárból):
  ```bash
  bash /home/z/my-project/scripts/push_sa.sh
  ```
  A token NINCS a repóban: `/home/z/my-project/.secrets/gh_token.b64`. Ha 401: új PAT a
  felhasználótól (1. fejezet 3. pont). Token soha commitba/naplóba nem kerül.
- **Verzió-munkafolyamat** (így mutatja a UI pontosan a pusholt commit sorszámát):
  ```bash
  git add -A && git commit -m "leírás"
  bun run build
  git add dist && git commit --amend --no-edit
  bash /home/z/my-project/scripts/push_sa.sh
  ```
- **Biztonsági mentés ÉRDEMI MÓDOSÍTÁS ELŐTT** (újrafelhasználható szkript):
  ```bash
  bash /home/z/my-project/scripts/backup_sa.sh <cimke>
  ```
  Ad: tarball a `backups/`-ba (repón kívül) + projektmásolat + helyi git ág `backup/<cimke>-...`
  + TÁVOLI GitHub ág ugyanazon néven. Aktuális utolsó: `backup/m11-pre-m12-v0.32-0fa6339-20261113-062819`.
- **Verifikációs lista minden munka után** (részletesen: `VERIFICATION_CHECKLIST.md`):
  1. `bun run lint` → tsc 0 hiba
  2. `bun test` → 36/36 zöld
  3. `bun run build` → OK (grace-period rendben)
  4. élő böngészős teszt (preview-lánc) → 0 konzolhiba; a jelzett hiba reprodukálva/javítva
     mérve (a worklog-ban minden javításnál mért adatok vannak — e szokás tartani!)
  5. üres teszt-projektek törlése `config/projects/`-ből (`<p><br></p>` tartalmú
     „Cím Nélküli" JSON-ok — commit előtt törölni)
  6. WYSIWYG-ellenőrzés: szerkesztő ↔ belív ↔ PDF betűre azonos
  7. commit → build → amend → **push**

---

## 6. Mérföldkő-történet (M1–M13 és korábbi)

| Commit | Dátum | Mit tartalmaz |
|---|---|---|
| `8cd6f59` | 10-30 | Initial commit: teljes Story Alive forrás (111 fájl) |
| `16cd35f`…`e1f40e1` | 11-06 | Újraépített, javított verzió; SA_DEV dev-gate keményítés; README/start-script; **M3** villanásmentes tördelés + margó-clamp |
| `571d6ac` | 11-06 | **B5** zoom-rutin belív (WYSIWYG zoom) |
| `e67cc3c` | 11-06 | **B6** fotó mód + nyomdai PDF valós méretű ÉLŐ DOM-rögzítéssel |
| `1e66880` | 11-06 | **K1** külső AI-jelentés kritikai ellenőrzése (5 elfogadva, 3 elutasítva), tsc 16→0 |
| `8d86e5c` | 11-07 | **P1** preview-lánc helyreállítás dokumentálása |
| `f6930f0` | 11-07 | **B7+H1–H5** EPUB XHTML-érvényesség, FB2 újraírás, Apple Books EPUB3, PDF TOC-lap |
| `f4d514b` | 11-07 | **F1/F1b FLUX** képgenerálás: alapértelmezett flux modell, okos retry, placeholder-JPEG elutasítás |
| `49c6e62` | 11-07 | **M1 MERGE**: párhuzamos fejlesztővonalak összevonása (területenként a jobbik impl.) |
| `290c6d0` | 11-08 | **T1–T5 + A/B/C/D/E**: sablonok megjavítása — GYÖKÉROK a ContentSanitizer volt; `.story-template-container` védett zóna; AI: kurzor-kontextus, keretpromptok, élő modelllista, gyorsformázók, kulcsszerzési linkek, 16 naptárkategória |
| `0feabc7` | 11-08 | **K1 KÖNYV-CSOMAG**: fejezetújrakezdés, initiálé, pageBreakStrictness életre keltése; puter.js-stub postinstall |
| `207f2df` | 11-09 | **UI1**: GLM-vízjel/DEBUG-gomb törlése, naplózás alapból KI, verzió auto a gitből, tsc 0 |
| `82654dc` | 11-09 | **M1**: mobil toolbar + naptár AI modellválasztó (ModelManager 2 belépési ponton) |
| `4bb9e1f` | 11-09 | **UI2**: toolbar-rend visszavonása + ikonok a zoom mellé |
| `2d3b04f` | 11-09 | **M2+M2.1**: betöltési robosztusítás (nem blokkoló font/CDN, waitForGlobal) + stale-cache grace period (prebuild_stash + no-clobber) |
| `8bc02bb` | 11-10 | **M4 BETONFAL**: gépelés közben is betartatott margó (margó-őr + szinkron executeLayout + javíthatatlan-flag) |
| `78d41ba` | 11-10 | **M5 KURZOR-KÖVETŐ NÉZET**: offset-alapú restore + scrollCaretIntoView; oldalt váltva sem ugrik el a kurzor |
| `f1786fd` | 11-10 | **M5.1**: KOMFORT-ZÓNA (15% védett sáv) + gyökérre-szorított kurzor gyógyítása |
| `76cb06a` | 11-10 | **M6 BEÁLLÍTÁSPANEL DUPLIKÁCIÓK**: „Sortörés-kényszerítés" felcímkézve, halott csúszka törölve, fejléc-igazítás (inner/outer) javítva — élő rutint egyiket sem töröltük; mind a 32 konfigmező fogyasztó-ellenőrizve |
| `56bdeb1` | 11-11 | **M7 EXPORT-HIBÁK**: PDF valós kötőjelek (collectHyphenationPoints), TOC-hely (egyetlen jegyzék a választott helyen), TOC-menü (panel a gomb testvére, X/kívül/Frissítés), EPUB fejezetek h1–h6 |
| `ba3ea54` | 11-12 | **M8**: elválasztási limit '5 3 2'→'5 2 2' + párbeszéd-jel ragasztás (U+2060+NBSP) — sorvégi kötőjel 9→1 |
| `bfba8eb` | 11-12 | **M9 E-KÖNYV-TISZTÍTÁS**: stripLayoutArtifactsForEbook — motor-nyomok (data-layout-shift, px-margók) kiszűrése EPUB/FB2-ből; „Formázottként megjelölés" pipa |
| `c257056` | 11-12 | **M10**: modulváltás-adatmegőrzés (4 modul state → projekt), funkcionális updateProject, mentés-jelvény, teszt-alap (bun test, 8/42) |
| `0fa6339` | 11-12 | **M11**: Story Bible központosítás (storyBibleService.ts → Game/Comic/Audiobook promptok) + TextEditor-bontás 1. lépés (storyContextUtils.ts kiszervezés, 4605→4503 sor) |
| `150a88a` | 11-13 | **M12**: statisztika-visszaállítás (robusztus refreshStats — rejtett flow láthatóvá méréskor, U+00AD/U+2060-szűrés; minden stats-író helyen: init, TOC-szinkron, undo/redo, gépelés) + kényszerített szóelválasztás csúszka (hungarianHyphenation.ts, AkH 174–179) + NBSP-blob-gyógyítás (normalizeWordGlueNbsp) + 28 új unit teszt (össz. 36/36) |
| M13 | 11-13 | **M13**: a „Króm és Kéj" könyvvel (új ID-jú másolat, 12,6 MB) végzett aprólékos élő teszt a szerkesztő/belív/mentés modulokon (agent-browser) + 4 hibajavítás: H1 StartupModal z-[400] (varázsló letakarta), H2 executeSearch vezérlőkarakter-tűrés (U+00AD/U+2060) + összes találat/csomópont, H3 history-alapvonal csere projektcserénél (import után az első Ctrl+Z kiürítette a szerkesztőt, az autosave üres állapotot mentett — élőben reprodukálva), H4 i18n: 11 új papír-kulcs + 84 de/fr lemaradás + 3 fr = 977 kulcs paritás; javaslatok a PDF-méretre (102 MB), a Tailwind-CDN-re és a kereszt-csomópontos keresésre (9. fejezet) |

**M12 élő verifikáció (a minta, amit tartani):** újratöltés+tartalom-megtartás →
K: 18871 / SZ: 2777 / O: 16 AZONNAL (előtte 0/0); 100% csúszkánál 2212 lágy kötőjel, minden
hasítás szabályos szótaghatár; a 88 szavas NBSP-blob eltűnt (futamok 94→80, mind 2 szavas);
a felhasználó valódi könyve (loaded-*.json, 4,9 MB) ERINTETLENÜL — éles tesztelés új ID-jú
másolattal. Részletes mért adatok: `worklog.md` (M12 fejezet a fájl elején, fordított időrend).

---

## 7. Adatfolyamok — összefoglalás

1. **Projekt-szöveg:** szerkesztő → debounced autosave → localforage (elsődleges) +
   `POST /api/save-project` → `config/projects/*.json` (hiba → piros jelvény, M10).
2. **AI-konfig:** SettingsModule → `/api/save-ai-config` → `config/ai_config.json` (atomikus).
3. **Kép-generálás:** Pollinations/FLUX — 402-re okos retry (retry-after kivárás); statikus
   placeholder-JPEG felismerés és elutasítás.
4. **Story Bible:** AI-elemzések → `project.storyBible` → `buildStoryBibleContext()` →
   modul-AI-promptok (konzisztens karakterek/helyszínek).

---

## 8. Preview-lánc (a „vászon") és helyreállítása

### A lánc architektúrája

```
böngésző (vászon/preview domain)
   └─> platform-Caddy :81
        ├─ /assets/*           ──> SA szerver :3001 (közvetlen)
        ├─ ?XTransformPort=NNN ──> localhost:NNN (iframe útvonal)
        └─ minden más          ──> Next.js wrapper :3000
                                    └─ src/app/page.tsx: teljes képernyős iframe
                                       src={`/?XTransformPort=3001`} → SA szerver :3001
```

- **Next.js wrapper** a gyökérben (`/home/z/my-project`): `src/app/page.tsx` (iframe oldal),
  `src/app/api/sa/route.ts` (ÖNGYÓGYÍTÓ spawner: a /api/sa hívás elindítja a SA szervert,
  ha nem fut), `next.config.ts` (+`/assets/*` → :3001 rewrite).
  **Mentett másolat:** `storyalive/nextjs-wrapper/` — innen kell visszamásolni!
- **SA szerver** (`storyalive/`): `bun server.ts`, PORT=3001, NODE_ENV=production, a `dist/`-et
  szolgálja ki.

### Helyreállítás sandbox-újraindítás után (lefuttatandó sorrendben)

```bash
# 1. Ha a gyökér-scaffold hiányzik (nincs /home/z/my-project/src/app/page.tsx):
cd /home/z/my-project
curl -sSL https://z-cdn.chatglm.cn/fullstack/init-fullstack.sh -o /tmp/init.sh && bash /tmp/init.sh
# (elindítja a Next.js dev szervert :3000-on, .zscripts/dev.sh daemon)

# 2. Wrapper fájlok visszamásolása a mentett másolatból:
cd /home/z/my-project
cp storyalive/nextjs-wrapper/src/app/page.tsx src/app/page.tsx
mkdir -p src/app/api/sa && cp storyalive/nextjs-wrapper/src/app/api/sa/route.ts src/app/api/sa/route.ts
cp storyalive/nextjs-wrapper/next.config.ts next.config.ts

# 3. SA szerver indítása (dupla-fork daemon, túléli a shell kilépését):
python3 /home/z/my-project/storyalive/nextjs-wrapper/start-servers.py start-sa

# 4. Ellenőrzés:
python3 /home/z/my-project/storyalive/nextjs-wrapper/start-servers.py status
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3001/      # 200 kell
curl -s "http://localhost:3000/api/sa"                               # ok:true
```

- A Next.js :3000-et a `.zscripts/dev.sh` magától elindítja scaffold-init után — **ne futtasd kézzel**.
- Ha a SA szerver nem fut, de a Next.js igen: az oldal /api/sa hívása magától elindítja.
- Diagnosztika: `start-servers.py status`, `tail storyalive/sa-server.log`, `tail dev.log` (gyökér).
- **Puter-hiba esetén a nyomozás itt kezdődik:** `bun install` után a postinstall
  (`node scripts/fix-puter-stub.mjs`) futott-e le.

---

## 9. Nyitott teendők / útiterv (folytatás innen!)

1. **TextEditor-bontás további lépései (M11-minta, Grok-audit „kis lépésekben" terve):**
   a 4542 soros `TextEditor.tsx`-ből a tiszta függvény-csoportok kiszervezése a
   `components/editor/utils/`-ba — a következő jelöltek: **image-utils** (kép-beszúrás/
   méretezés segédek), **history-hook** (undo/redo gépezet), **selection-hook**
   (kijelölés-kezelés). A minta: byte-ra azonos kód költözik, csak a helye + exportja új;
   minden lépés után tsc 0 + bun test + build + élő ellenőrzés.
2. **CLI/CI-pipeline: KIHAGYVA** a felhasználó kérésére („a CLI most hagyd!") — csak ő
   kérheti vissza.
3. **Felhasználói sablon-átvizsgálás a vászonban** — minden publikációs sablon kipróbálása
   (naptár-variánsok, újság, forgatókönyv, vers, recept, blog, önéletrajz…); hibajelzésekre
   javítás. (A T1–T5 után a felhasználó még nem járta végig mindet.)
4. **Esetleges további könyv-finomítások** — a felhasználó konstruktív visszajelzéseire.
5. **Nagy JS-chunk (~2,3 MB)** — vite warning; chunk-split esztétikai javítás, nem sürgős.
6. Ha a `dist/` elavul: `bun run build` (grace-period magától fut) — **éles módban a
   módosítások csak build után látszanak!**
7. **M13-as JAVASLATOK — elfogadásra várnak (bővítés előzetes egyeztetéssel!):**
   - **PDF-méret:** a „Króm és Kéj" könyvből készült „Egyszerű PDF" 102 MB (16 oldal) —
     javaslat: JPEG-tömörítés minőség-vezérléssel + a képernyő-PDF-útvonalon alacsonyabb
     DPI (a nyomdai útvonal érintetlen marad).
   - **cdn.tailwindcss.com futásidejű betöltése** (production console warning): a compiled
     CSS mellett biztonsági háló — eltávolítása gondos, dinamikus-osztály ellenőrzést
     igényel.
   - **Keresés oldaltörésnél kettévágott szavakra:** a csomópontonkénti keresés nem talál
     szavakat, amelyeket a tördelő split-je két csomópontra vág — kereszt-csomópontos
     egyeztetés (jelentősebb átdolgozás).
8. Token-életciklus: 401 esetén új PAT kérése a felhasználótól (1. fejezet).

---

## 10. Buktatók, amikre figyelni kell

- **ContentSanitizer védett zóna** (`.story-template-container`): bármilyen sanitizer- vagy
  motor-módosításnál ellenőrizni (a sablonok ettől estek szét eredetileg!).
- **WYSIWYG-szabály:** új motorparaméternél mind a 4 dims-készítő átviszi; különben a
  belív/PDF eltér a szerkesztőtől.
- **A szóelválasztási lánc** érzékeny: a M8-as párbeszéd-ragasztás (U+2060+NBSP), az M12-es
  normalizeWordGlueNbsp és a hungarianHyphenation-szűrők egymásra épülnek; módosításnál
  `bun test` (36) + élő ellenőrzés a valódi könyv ÚJ-ID-JÚ MÁSOLATÁN.
- **`loaded-*.json` = a felhasználó VALÓDI könyve (~4,9 MB):** soha ne írjuk felül, éles
  tesztelés csak másolattal, új ID-val. A GitHub-mentés az egyetlen biztos perzisztencia —
  a projekt-JSON-ok a repóval mentődnek (ezért PRIVÁT a repo!).
- **`dist/` elavulhat:** éles mód (bun server.ts) a dist-et szolgálja — forrásmódosítás
  után buildelni kell.
- **Sandbox-újraindítás rollback** (gyökér-scaffold + .git): lásd 1. és 8. fejezet.
- **Üres teszt-projektek** (`config/projects/`-ben „Cím Nélküli", `<p><br></p>` tartalom):
  commit előtt törölni.
- **ai_config.json `savedAt`:** futásidejű zaj, nem érdemi diff.
- **`?reset=1` URL ADATVESZTÉST OKOZ** (teljes localStorage-törlés) — tanácsadásnál soha!
  A „previewben elindul, új ablakban nem" = régi cache-elt index.html + törölt asset-hash
  404 → a grace-period kezeli; a felhasználónak EGYSZER hard refresh (Ctrl+Shift+R) kell
  az érintett ablakban.
- **„Sortörés-kényszerítés" ≠ elválasztás-erősség:** a lineBreakStrictness a sortörési
  viselkedés; az elválasztás = „Szóelválasztás" jelölőnégyzet + „Kényszerített
  szóelválasztás" csúszka (M12).
- **pageBreakStrictness:** a fejezet-törés logika a FŐ tördelőciklusban dönt — utólagos
  passzba tenni nem lehet (a safety-pass visszatolta volna a címeket — instrumentalizált
  tanulság, worklog).
- **puter.js törött:** postinstall-horog javítja; puter-hívási hibáknál ezzel kezdődjön
  a nyomozás.
- **Karakter-szűrés mindenhol, ahol szöveg mérik/keresnek/exportálnak:** U+00AD (lágy
  kötőjel) és U+2060 (WORD JOINER) — a számlálóknál, SearchManagerben, TTS/AI/txt-kimenetben
  szűrendők; a PDF-úton valós kötőjel (4.2).

---

## 11. Gyorsindítás új csevegésben (a felhasználónak)

Írd be az új csevegésbe (ez elég):

> Olvasd el a `storyalive/HANDOFF.md` fájlt! Ez a Story Alive projekt átadási dokumentuma
> (magyar UI-jú kreatív író app, v_0.33, M12-ig kész). A munkát a HANDOFF.md 9. fejezetében
> lévő nyitott teendőknél folytassuk. Ha a vászon üres vagy a szerver leállt, a HANDOFF.md
> 8. fejezetében lévő helyreállítási parancsokat futtasd. Ha push kell és a token lejárt
> (401), szólj, adok újat.

*(A modell ebből az EGY fájlból minden mást megtalál: stack, architektúra-invariánsok,
rituálék, mérföldkövek, buktatók. A mély részletek és mért adatok a `worklog.md`-ben —
a modell akkor olvassa, ha az adott feladathoz kell.)*

---

*Készítette az asszisztens az M12-változat (v_0.33) átadásakor, 2026-11-13. Részletes
munkatörténet: `worklog.md` (időrendi, mért adatokkal); felhasználói összefoglalók:
`MODOSITASI_NAPLO.md`; futtatási útmutató: `README.md`.*
