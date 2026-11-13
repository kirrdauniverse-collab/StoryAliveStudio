# Story Alive — Átadási és folytatási dokumentum

> **Cél:** ezzel a fájllal bármelyik új csevegésben gond nélkül folytatható a munka.
> **Használat:** az új csevegésben írd be: *„Olvasd el a `storyalive/HANDOFF.md` fájlt, és onnan folytassuk!"*
> **Utolsó frissítés:** 2026-11-13 (M12 után — Statisztika-visszaállítás [robusztus refreshStats: az innerText rejtett elemen üres volt — K/SZ 0 maradt újraindítás+tartalom-megtartás után; most minden stats-író helyen fut] + kényszerített szóelválasztás csúszka [ÚJ components/editor/hungarianHyphenation.ts: AkH 174–179 szótagoló, lágy kötőjel U+00AD injektálás, digráfvédelem, kétértelmű/kettőzendő kihagyások; hyphenationForce 0–100 csúszka a Szóelválasztás alatt; mind a 4 dims-készítő átviszi → WYSIWYG] + NBSP-blob-gyógyítás [a színező &nbsp;-jei 88 szavas törhetetlen blobot ragasztottak — normalizeWordGlueNbsp a 3+ szavas futamokat oldja] ; előtte mentés: GitHub backup/m11-pre-m12-v0.32-0fa6339-20261113-062819 ág)

---

## 1. Kritikus tanulság — olvasd el először!

**A sandbox-újraindítás gördítheti vissza a `storyalive/` mappát egy régebbi snapshotra,
ÉS törölheti a gyökér Next.js scaffoldot.** Ez már két alkalommal megtörtént (11-07 éjjel,
11-08 15:41). Ennek következményei:

1. **Minden munkamenet végén commit + push kötelező** — a GitHub az egyetlen biztos perzisztencia.
   A snapshot csak a „legutóbbi session végének" állapotát tartja, és a sorrend nem garantált.
2. A push tokenje a felhasználótól kell (Personal Access Token, chatben megadva).
   Ha a token közben lejár/visszavonásra kerül, újat kell kérni tőle.
3. A preview-lánc helyreállítása tudásból (vagy ebből a fájlból) lefuttatható — lásd 6. fejezet.

**Bizonyított eset (11-08):** a helyi `.git` a 0feabc7-re állt vissza, miközben a GitHubon
már a d1ae1b5 volt — de tartalomveszteség nem történt, mert a d1ae1b5 csak egy ai_config
timestamp-változás volt. A szabály ennek ellenére maradjon: **minden érdemi változás után azonnal push.**

---

## 2. Mi az app?

**Story Alive** — átfogó kreatív író alkalmazás AI-támogatással, **magyar alapnyelvű UI-val**
( további nyelvek: angol, német, francia — `services/i18n/` ).

### A 7 modul (`components/`)

| Modul | Fájl | Mit tud |
|---|---|---|
| TextEditor | `TextEditor.tsx` | AI-támogatott szövegszerkesztő: javítás, bővítés, folytatás, korrektúra, formázás, AI-képgenerálás, oldalankénti tördelőmotor (`components/editor/`), szakaszbeállítások |
| BookBinder | `BookBinder*.tsx` | Könyvkötés: borító, belső oldalak, ISBN vonalkód, élő előnézet, nyomdai PDF/EPUB/FB2 export |
| ComicCreator | `ComicCreator.tsx` | Képregény-készítés AI-illusztrációkkal |
| AudiobookCreator | `AudiobookCreator.tsx` | Hangoskönyv-gyártás: TTS, karakterhangok, fejezetek, lépésről lépésre |
| MovieMaker | `MovieMaker` | Filmjelenet-vizualizáció |
| GameCreator | `GameCreator.tsx` | HTML5 játék-generálás AI-val |
| AIGenerator | `AIGenerator.tsx` | AI íróasszisztens: történet, fordítás, elemzés |

### 19 publikációs sablon (`types.ts` → `PublicationType`, sablontartalom: `components/ProjectTemplates.ts`)

- **BOOK** — klasszikus könyv (fejezetújrakezdés + initiálé alapból BE)
- **Naptár (6):** CALENDAR_PORTRAIT / LANDSCAPE / SQUARE / DESK / WALL / PLANNER
- **Újság (4):** NEWSPAPER / NEWSPAPER_CLASSIC / NEWSPAPER_MAGAZINE / NEWSPAPER_TABLOID
- **SCREENPLAY, BLOG, CV_RESUME, SYNOPSIS, POETRY, RECIPE, COMIC_BOOK, PHOTO_BOOK**

Naptár-eseménykategóriák: 16 db (ASTRONOMY…FILM, lásd `types.ts` `CalendarEventCategory`).

---

## 3. Technológiai felépítés

| Réteg | Technológia |
|---|---|
| Frontend | Vite + React 19 + TypeScript + Tailwind CSS 4 |
| Szerver | Express (`server.ts`, ~43K sor) — **bun** futtatja: `bun server.ts` |
| Éles mód | `NODE_ENV` nélkül is production: a `dist/` mappát szolgálja ki (nincs szükség buildhez SA_DEV-re) |
| Dev mód | `SA_DEV=1 bun run dev` (tsx watch + Vite middleware) |
| Build | `python3 scripts/prebuild_stash.py && vite build` + postbuild `python3 patch_assets.py` = `bun run build` (a `dist/` MINDIG frissüljön, ha a kód változott!). M2.1 GRACE PERIOD: a build az elozo generáció assetjeit megtartja (.assets_prev stás + no-clobber visszamásolás), hogy a böngésző/gateway cache-ből kiszolgált RÉGI index.html is el tudjon indulni (ellenkező esetben a törölt hash-elt assetek 404-e miatt a felhasználó a „lassú betöltés” vészfigyelőn ragad) |
| Verzió | **AUTOMATIKUS** (2026-11-09): a bal felső „AI Studio v_…” a build-időben a gitből származik (`v_0.<commit-szám>`, tooltip: rövid hash). Munkafolyamat: **commit → bun run build → `git add dist && git commit --amend --no-edit` → push** — így a verzió pontosan a pusholt commit sorszámát mutatja |
| AI — szöveg/kép | **Pollinations** (névtelen alap, 86–87 élő modell lista `B2`), **FLUX/Turbo** képgenerálás (`F1/F1b`), Gemini (@google/genai), Hugging Face (videó), Google TTS (hang) |
| AI-szolgáltatások | `services/ai/` — aiBase, aiText, aiImage, aiCalendar, aiOutline, aiSnippets, storyAnalyzer, staticRegistry (modell-regiszter), customProviders |
| Perzisztencia — projekt | localforage (IndexedDB, böngésző) **+** szerver-oldali JSON: `config/projects/*.json` |
| Perzisztencia — AI beállítások | `config/ai_config.json` a szerver `/api/save-ai-config` endpointján keresztül (atomikus írás) |
| Puter.js | A @heyputer/puter.js 2.2.15 csomag TÖRÖTT — a `scripts/fix-puter-stub.mjs` postinstall-horog javítja (bun install után automatikus, NE töröld!) |
| Export szolgáltatások | `services/ebookExport.ts` (EPUB), `appleBooksExport.ts` (fixált EPUB3), `textExportService.ts` (PDF/FB2/MD/HTML/TXT), `captureService.ts` (html2canvas DOM-rögzítés, EDITOR_CONTENT_CSS tükör) |

### Kulcsfájlok a projektgyökérben

- `App.tsx` (~98K) — fő alkalmazás, modulváltó, startup modal, projekt-érzékelés
- `server.ts` — Express: AI-config API, projekt-mentés, statikus kiszolgálás
- `types.ts` — minden típus (PublicationType, BookConfiguration, stb.)
- `index.css` — teljes stíluslap (tördelőmotor + sablon CSS + initiálé)
- **Munkanaplók:** `worklog.md` (részletes, mért adatokkal!), `MODOSITASI_NAPLO.md`,
  `FUNCTIONAL_REGISTRY.md`, `KIRO_VERZIO_ELEMZES.md`, `VERIFICATION_CHECKLIST.md`

---

## 4. Git / GitHub

- **Repo:** `https://github.com/kirrdauniverse-collab/StoryAliveStudio.git` (PRIVÁT, branch: `main`)
- **Klónozás:** `git clone https://github.com/kirrdauniverse-collab/StoryAliveStudio.git`
- **Push token nélkül NEM megy.** A felhasználó Personal Access Token-t ad chatben.
  A token SOHA ne kerüljön commitba, és ne tároljuk véglegesen a remote URL-ben!

### Push parancsok tokennel (a remote URL-et NEM kell átállítani)

```bash
cd /home/z/my-project/storyalive
git add -A && git commit -m "leirás a változásról"
# 1. próbálkozás (token mint felhasználónév):
git push https://<TOKEN>@github.com/kirrdauniverse-collab/StoryAliveStudio.git main
# ha "could not read Password" hibát ad, a token mint jelszó is átadható:
git push "https://x-access-token:<TOKEN>@github.com/kirrdauniverse-collab/StoryAliveStudio.git" main
```

**Állapot e dokumentum írásakor (11-10, M4 után):**
- A 11-08-as divergencia FELOLDVA: friss klón a d1ae1b5-ről, a HANDOFF.md rácommitolva (fa9e151) — a történet LINEÁRIS.
- **A 11-09-én kapott token (`ghp_...ZRA`) VISSZAVONVA (11-11):** a GitHub 401 Bad credentials-t ad (API-teszttel igazolva; a git-történet tiszta, a token soha nem került commitba — nem emiatt vonta vissza a GitHub). **Az ÉRVÉNYES token (11-11-től) NINCS ebben a repóban:** base64-kódolva van tárolva a repón KÍVÜL: `/home/z/my-project/.secrets/gh_token.b64` (chmod 600) — a `scripts/push_sa.sh` futásidőben olvassa, decode-olja és pushol vele (`bash /home/z/my-project/scripts/push_sa.sh`). A tokent SOHA ne írd commitba, HANDOFF.md-be vagy bármilyen repóban lévő fájlba — a tartalomszűrő/secret scanning visszavonná.
- **M1 (2026-11-09):** mobil toolbar átrendezés (2+3. SOR egy flex-wrap konténer, zoom-csúszka order-first mobilon / md:w-full törés asztalon) + naptár eseménykereső AI modellválasztó (ModelManager mindkét belépési ponton: BookBinder→Interior és TextEditor→TextEditorSettings; választás a BookConfiguration.calendarAiModel-ben, projektenkénti; aiCalendar.discoverCalendarEvents új modelId paraméter).
- **UI1 (2026-11-09):** zöld GLM-vízjel törölve (jobb alsó), DEBUG NAPLÓ gomb törölve (bal alsó), naplózás alapból KI (Beállítások → Rendszernapló kapcsolóval BE kapcsolható; KI állásban csak hibák rögzülnek), verzió auto a gitből (v_0.<commit-count>), csempeszámok (kbd) törölve, tsconfig exclude javítva (nextjs-wrapper) → tsc 0.
- **UI2 (2026-11-09):** M1 toolbar-visszavonás + fájlkezelő→fogaskerék ikoncsoport a zoom mellé (2. sor: B/I/U | igazítások | számlálók | zoom+9 ikon; 3. sor: AI-gombok).
- **M2+M2.1 (2026-11-09, commit `2d3b04f`):** betöltési robosztusítás (nem blokkoló font/CDN betöltés, waitForGlobal) + stale-cache grace period (prebuild_stash + no-clobber asset-visszamásolás) — a régi cache-elt index.html is elindul.
- **M4 BETONFAL (2026-11-10):** gépelés közben is betartatott margó — gyökérok: a characterData-gépelés nem indított tördelést (MutationObserver csak childList, handleInput nem hívott layoutot) → a betelt sornál a túlóló betűk az alsó margó alá festettek. Javítás: `detectMarginViolation()` margó-őr + handleInput futtatja festés ELŐTT, átlépésnél szinkron executeLayout (300ms throttle + javíthatatlan-flag a LAGG ellen). WYSIWYG megmarad: ugyanaz a motor → belív/PDF betűre azonos; AI-utasítás a belívben normál szín (cleanContentForExport). Élő verifikáció: 0 margó-sértés gépelés/roham/végi/undo esetén, szerkesztő↔belív 83/83 blokk betűre azonos, 0 konzolhiba.
- **M5.1 KOMFORT-ZÓNA + GYÖKÉR-KURZOR GYÓGYÍTÁS (2026-11-11):** felhasználói kérés — „a kurzor (és az oldal) ne gördüljön ki egészen a megjelenítő szélére, legalább 10–30% maradjon az alsó és felső széltől, az üres lapon is" — megvalósítva: (1) `scrollCaretIntoView` minimális görgetése (EDGE=8px) KOMFORT-ZÓNÁRA cserélve: `MARGIN = max(24, round(clientHeight * 0.15))` védett sáv felül és alul; (2) a görgetés MOSTANTÓL MINDEN GÉPELÉSI INPUTRA fut (korábban csak layout-utakon — az oldal közepén egyedül a böngésző natív, szélig görgető követése élt, mért: relBot 475/476 / clientH 476); (3) élő nyomozás (selectionchange + MutationObserver + M5-baseline A/B) M5-maradvány hibát fedett fel: oldalszélnél a motor blokk-átrendezése miatt a böngésző a kijelölést a GYÖKÉRRE szorítja (~3600 karakternél), amit a save/preferOffsets/rAF lánc érvényesnek nézett és megőrzött → a gépelés a vágási pontra (dokumentum KÖZEPÉRE) folytatódott; javítás: `saveSelection` gyökér-kurzornál nem felülír (az utolsó egészséges mentés marad), `restoreSelectionPreferOffsets` gyökér-konténer esetén offset-utat jár, a handleInput végi rAF gyökér-kurzort elveszettnek minősíti. WYSIWYG: executeLayout érintetlen → belív/PDF betűre azonos. Élő verifikáció (valódi leütésekkel, oldalhatáron át, ~5200 karakter): 0 gyökér-kurzor, off==docLen minden burstben, relBot konzekvensen 405 = clientH − 15%, lapváltások (canvas 874→1748→2622→3496), Enter 6× és üres lapra gépelés OK; 0 konzolhiba.
- **M6 BEÁLLÍTÁSPANEL DUPLIKÁCIÓK (2026-11-11):** a „kétszer szerepel az intelligens szó elválasztás / fejlécnél kétszer a középre igazítás, az egyik nem működik" javítása — nyomozás: a `lineBreakStrictness` csúszka ÉLŐ rutinnal bírt (EditorLayoutEngine: 0–29% anywhere+break-all, 30–69% break-word, 70–100% normal), de rosszul „Szóelválasztás"-ként állt; a mellette lévő második „Szóelválasztás" (`hyphenationStrength`) HALOTT vezérlő volt (sehol nincs fogyasztó). Javítás: a lineBreakStrictness „INTELLIGENS SORTÖRÉS"-re címkézve (i18n 4 nyelven), a halott csúszka + types.ts-mező törölve → „Szóelválasztás" 1× (jelölőnégyzet); a fejléc-legördülő `outer` opciója (tévesen „Középre zárt", ezért látszott halott középre-nek — valójában könyvkötési külső-margó igazítás) „Külső margóhoz"-ra, az `inner` (tévesen „Sorkizárt") „Belső margóhoz"-ra címkézve → „Középre zárt" 1×, mind az 5 opció él; ÉLŐ RUTINT EGYIKET SEM TÖRLTÜK. Minden más vezérlő (32 konfigmező) fogyasztó-ellenőrizve: mindegyik élő. WYSIWYG változatlan → belív/PDF betűre azonos. Verifikáció (élő böngésző): címkék rendben; sortörés-kényszerítés 0%/50%/100% → anywhere+break-all / break-word / normal (élő DOM); fejléc center → középen, outer → külső szél; tsc 0, build OK, 0 konzolhiba.
- **M8 ELVÁLASZTÁSI LIMIT + GONDOLATJEL-VÉDELEM (2026-11-12):** két szerkesztő-jelzés javítva, ELŐBBRE teljes biztonsági mentés (`/home/z/my-project/backups/storyalive-m7-v0.28-56bdeb1-*.tar.gz` + `backups/projects-*/` projektmásolat + helyi git tag `backup/m7-v0.28-*` + TÁVOLI GitHub ág `backup/m7-v0.28-56bdeb1`). (1) `hyphenateLimitChars '5 3 2' → '5 2 2'` (böngésző-alapértelmezés) az EditorLayoutEngine-ben — a '3' (min. betű a kötőjel ELŐTT) hétköznapi szavak egyetlen töréspontját is kizárta („mosollyal", „mélyebbre"; élő mérés a valódi könyv 60 leggyakoribb szaván: 58/60 → 60/60, és 49%-kal több elválasztott sor: 1634 vs 1097 / 5366). Fontos: a „Sortörés-kényszerítés" csúszka (lineBreakStrictness) NEM az elválasztás erőssége — az a „Szóelválasztás" jelölőnégyzet. (2) `stripDialogueDashGlue` + `applyDialogueDashGlue` az `executeLayout`-ban: a párbeszéd-jel (– U+2013, a könyvben használt) utáni „– " → „–\u2060\u00A0" (WORD JOINER közvetlenül a kötőjel után + NBSP mint látható szóköz) ragasztás — a böngésző (UAX #14 B2) a kötőjel után törne, sorkizárt szövegnél a sor „szó …… –"-ra nyúlik; a ragasztással a kötőjel a KÖVETKEZŐ sor elejére kerül a szavával (helyes magyar tipográfia; élő mérés: sorvégi kötőjel 9 → 1). Működés: minden tördelés elején visszavonjuk, a split-merge után, MINDEN mélységi mérés ELŐTT injektáljuk; a 7e végső takarítás csak \u00AD-ot szűr. Biztonság (mérve): determinisztikus és idempotens (kurzor-offsetek konzisztensek — a gépelés nem csúszik), characterData-mutáció nem indít tördelést (nincs loop), a belív/PDF-klónok a ragasztást öröklik (cloneNode → WYSIWYG), a html2canvas a U+2060-át 0 tintával rajzolja (17009=17009 tintapixel), oldalvágásnál a findWordBoundary az NBSP-t nem tekinti töréspontnak, a SearchManager (4 hely) + ebookExport EPUB/FB2 (3 hely) + collectHeadingPages TOC-címke a \u2060-ot kiszűri. Élő verifikáció a valódi könyvvel (új ID-val betöltve, a felhasználó fájlja byte-ra azonos maradt): ragasztás 79 pár; 238 soron sorvégi kötőjel 0; 91 elválasztott sor; 110 elem 0 margósértés; 16 oldal; fotó-belív OK; keresés a ragasztott kifejezésre talál; tsc 0; 0 konzolhiba.
- **M7 EXPORT-HIBÁK (2026-11-12):** négy jelzés javítva — (1) PDF-ELVÁLASZTÁS: a html2canvas a CSS `hyphens:auto` festett kötőjelét nem tudja megrajzolni (festési szintű, nincs a szövegben) + fantom-szélessége hézagot csinál a következő sor elején; javítás: `collectHyphenationPoints` (a tördelt élő wrapperből kiolvassuk a böngésző tényleges elválasztási pontjait — szűrőkkel: szóköz/írásjel/meglévő kötőjel/break-word vésztörés/break-all konfig nem kap kötőjelet) + `applyHyphenationPoints` (az oldal-klónba VALÓDI '-' kerül, a klón elválasztása manual !important) → a kötőjel MEGJELENI, a sorok a belívvel glífusra azonosak; a PDF (mediaExport), a fotó-belív (BookBinderPreview) és az Apple Books FXL (appleBooksExport) azonos láncán javul; a mérő/élő wrapper érintetlen. (2) TOC-HELY: ha a tartalom tartalmaz in-flow `.story-toc-container`-t, az extra újraépített jegyzék-oldal ELKIMARAD (egyetlen jegyzék a felhasználó által választott helyen — pl. „szöveg után"); TOC-blokk nélkül a sorrend előlap → hátlap(afterFront) → jegyzék → tartalom (a jegyzék soha nem kerül borítók közé); `collectHeadingPages` h1–h6 + konténer-címsor-szűrés. (3) TOC-MENÜ: a panel a gomb TESTVÉRE lett (korábban a <button> belsejében volt — érvénytelen HTML, a select-kattintások visszaaktiválták a gombot → nem lehetett bezárni), X-bezárás + kattintásra kívülre bezárul + FRISSÍTÉS gomb (újragenerálás a mostani beállításokkal, menü nyitva marad); bónusz: a TOC újragenerálás önmagát bevette a jegyzékbe — `handleGenerateTOC` mostantól kiszűri a story-toc-container belső címsorait. (4) EPUB-FEJEZETEK: a fejezethatár csak H1|H2 volt (a felhasználó h3-as fejezetei nem számítottak → egyetlen óriás fejezet); javítás: h1–h6 (sablon-dekorációk kivéve), a generált TOC-blokk kiszűrve (a papír-lapszámok reflowable formátumban értelmetlenek), a csak-című chunk megmarad (címszöveg-vesség javítva), az első cím nélküli chunk a könyv címet kapja; az FB2 is javul (azonos parseContent). WYSIWYG: a tördelőmotor érintetlen; AI-utasítás a belívben normál szín. Verifikáció (élő böngésző, :3001): repro-fotó (a html2canvas-hiba demonstrálva), fotó-belív kötőjelekkel („közérthető-", „kapacitás-", „dönt-éshozatali" hézag nélkül), jsPDF-hívásnapló (nincs jegyzék-kép a borítók között), TOC-menü X/kívül/Frissítés működik + önmaga-bejegyzés nincs, valódi EPUB kicsomagolva: 5 fejezet (h1+h2+h3×3) nav+spine rendben; tsc 0.
- **M5 KURZOR-KÖVETŐ NÉZET (2026-11-10):** „oldalváltásnál elugrik az oldal, nem látom hol gépelek; a kurzor random helyre ugrik a sorban” javítása — 3 gyökérok: (1) restoreSelection a DOM-referenciás savedRange-et preferálta, de a split (extractContents) csonkolja a szövegcsomópontot → a live Range végpontja a vágási pontra metsződik le; (2) triggerLayout MINDIG kényszerítette a scrollTop-ot (gépelés előtti érték / scrollRatio), a betonfal szinkron útja pedig nem görgetett; (3) a handleInput végi feltétel nélküli rAF restoreSelection elavult állapotot írt vissza (Selection.addRange instrumentálással bizonyítva). Javítás: `restoreSelectionPreferOffsets()` (karakter-offset, invariáns a split alatt; csak element-konténer kurzornál Range) + új `scrollCaretIntoView()` (minimális görgetés, látható kurzornál nem nyúl hozzá; üres bekezdés blokk-rect fallback) + kényszer-scroll csak programmatikus folyamatnál + betonfal-út festés ELŐTT görget + rAF restore csak elveszett kijelölésnél + saveSelection nulláz üres/kívül esetén. WYSIWYG: a tördelés változatlan → belív/PDF betűre azonos. Élő verifikáció (valódi leütésekkel, oldalhatáron ÁT): kurzor = gépelt szöveg vége (9788=9788), látható (rel 434), 0 margó-sértés, 377 eseményből 0 elavult restore; Enter 6× és undo helyes; 0 konzolhiba.

### Első push ÚJ tokennel (a történet-eltérés miatt rebase KELL előbb!)

```bash
cd /home/z/my-project/storyalive
# 1. lekérés + helyi HANDOFF-commit rájátszása a GitHub-történetre:
git pull --rebase "https://<UJ_TOKEN>@github.com/kirrdauniverse-collab/StoryAliveStudio.git" main
# 2. utána a szokásos push:
git push "https://<UJ_TOKEN>@github.com/kirrdauniverse-collab/StoryAliveStudio.git" main
# (konfliktus nem várható: a HANDOFF.md nem érinti az ai_config.json-t)
```

### Commit-történet (a fontosabbak)

| Commit | Dátum | Mit tartalmaz |
|---|---|---|
| `0feabc7` | 11-08 | **K1 KÖNYV-CSOMAG**: fejezetújrakezdés (H1 laptetőre, BOOK-ban alapból BE), initiálé (3.2em díszbetű), a HALOTT pageBreakStrictness életre keltése (1–99% keep-with-next, 100% = verseskötet-mód), puter.js-stub postinstall, könyvcímek balra zárása, i18n javítás 4 nyelven |
| `290c6d0` | 11-08 | **T1–T5 + A/B/C/D/E**: a rossz kiadvány-sablonok GYÖKÉROKA a ContentSanitizer volt (minden DIV→P, inline stílusok törlése → naptár/újság grid-ek 955 bekezdéssé szétestettek). Javítás: `.story-template-container` védett zóna (fertőtlenítő + tördelőmotor is tiszteli), generátorok konténerbe csomagolva, forgatókönyv CSS-osztályokra váltva. AI: A1 kurzor-kontextus szóban, A2 keretpromptok (21), B2 élő modelllista, C1 AI-nélküli gyorsformázók, D1 kulcsszerzési linkek, E2 16 naptár-kategória |
| `49c6e62` | 11-07 | **M1 MERGE**: párhuzamos vonalak (helyi F1/F1b+E1–E5 ↔ távoli B7+H1–H5) területenkénti legjobb implementációkkal |
| `f4d514b` | 11-07 | **F1/F1b FLUX**: alapértelmezett flux modell, böngészőszerű fejlécek, okos retry (402/rate-limit várakozás), statikus placeholder-JPEG felismerés, FLUX/Turbo választó a UI-ban |
| `f6930f0` | 11-07 | **B7 + H1–H5**: EPUB XHTML-érvényesség (xhtmlify), FB2 teljes újraírás, PDF lábléc oldalszám-stílus, Apple Books pre-paginated EPUB3 (`appleBooksExport.ts`), PDF tartalomjegyzék extra lap |
| `8d86e5c` | 11-07 | **P1**: preview-lánc helyreállítás dokumentálása |
| `1e66880` | 11-06 | **K1**: külső AI-jelentés kritikai ellenőrzése (5 elfogadva, 3 elutasítva), tsc 16→0 |
| `e67cc3c` | 11-06 | **B6**: fotó mód + nyomdai PDF valós méretű ÉLŐ DOM-rögzítéssel (html2canvas bundle-ből) |
| `571d6ac` | 11-06 | **B5**: zoom-rutin belív (WYSIWYG zoom) |

Részletek, mért adatok, teszteredmények: **`worklog.md`** (időrendi, minden benne).

---

## 5. Adatfolyamok és perzisztencia

1. **Projektek:** a böngésző localforage-ben tárolja (`current_project` kulcs); a szerver felé
   `config/projects/*.json`-ba is ment (a `loaded-*.json` a felhasználó ~2 millió karakteres
   VALÓDI projektje — vigyázni rá!). A startup modal „veszélyeztetett mentés" érzékeléssel indul.
2. **AI-beállítások:** a SettingsModule minden kulcsot/modellt/paramétert a szerver
   `/api/save-ai-config` végpontjára ír (`config/ai_config.json`, atomikus írás).
   A `savedAt` mező MINDIG változik, ha a UI menti a beállításokat — ez önmagában nem érdemi
   változás, nem kell mindenáron commitolni.
3. **Kép-generálás:** Pollinations/FLUX — a 402-es rate-limit válaszra okos retry (retry-after
   idő kivárása); a FLUX néha STATIKUS placeholder-JPEG-et ad (bitre azonos) — ez felismerésre
   és elutasításra kerül (`F1b`).

---

## 6. Preview-lánc (a „vászon") és helyreállítása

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
- **SA szerver** (`storyalive/`): `bun server.ts`, PORT=3001, NODE_ENV=production, a `dist/`-et szolgálja.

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
- Ha a SA szerver nem fut, de a Next.js igen: az oldal /api/sa hívása magától elindítja (öngyógyítás).
- Diagnosztika: `start-servers.py status`, `tail storyalive/sa-server.log`, `tail dev.log` (gyökér).

---

## 7. A kiadvány-sablonok — jelenlegi állapot

A felhasználó észrevétele (11-08): „a könyv elég jó, a többi rémes — semmi hasonlóság a
nevükkel, és néha befagyasztották a böngészőt".

**A gyökérok megkeresve és javítva (T1–T5, commit `290c6d0`):** a ContentSanitizer minden
DIV-et P-vé alakított és törölte az inline stílusokat → a CSS-grid alapú naptár/újság rácsok
szétestettek. A `.story-template-container` most VÉDETT zóna (a fertőtlenítő és a tördelőmotor
is tiszteletben tartja). **Verifikálva élő böngészős tesztekkel:** naptár (12/12 konténer
laptetőn), fali/asztali naptár, újság (mozaik 1047×1084 px EGY oldalon), forgatókönyv
(screenplay-* osztályok), könyv — 0 konzolhiba, 0 befagyás.

**Könyv-csomag (K1, commit `0feabc7`):** fejezetújrakezdés, initiálé, pageBreakStrictness
(1–99% címsorvédelem, 100% verseskötet-mód) — BOOK-ban alapból BE, kapcsolók a
TextEditorSettingsben (csak BOOK/POETRY/RECIPE típusnál látszanak).

**Következő ésszerű lépés:** a felhasználó a vászonban végigpróbálja a sablonokat
(naptár-variánsok, újság, forgatókönyv, vers, recept, blog, önéletrajz…), és jelzi, ha
valamelyik még mindig nem a nevéhez illő elrendezést ad. **Az AI-támogatáshoz szükséges
sablon-kategóriák (16 naptárkategória, E2) már élnek.**

---

## 8. Nyitott teendők

1. ~~Új GitHub token beszerzése a felhasználótól~~ **KÉSZ (11-09):** új token megérkezett, push működik; innentől minden session végén push.
2. **Felhasználói sablon-átvizsgálás a vászonban** — minden publikációs sablon kipróbálása;
   hibajelentések alapján javítás.
3. Esetleges **további könyv-finomítások** (a felhasználó „elég jó"-nak mondta, nyitott a
   konstruktív fejlesztésre).
4. Ha a dist/ elavul: `bun run build` (a prebuild-stash + postbuild-patch + grace-period merge magától fut).
5. **M2.1 tanulság (2026-11-09):** „previewben elindul, új ablakban nem” = a régi cache-elt index.html + törölt asset-hash 404. A grace-period ezt véglegesen kezeli, de a felhasználónak az érintett ablakban EGYSZER hard refresh (Ctrl+Shift+R) kell; a `?reset=1` URL ADATVESZTÉST okoz (teljes localStorage-törlés) — tanácsadásnál kerülni!

---

## 9. Buktatók, amikre figyelni kell

- **ContentSanitizer:** a `.story-template-container` védett zóna — bármilyen sanitizer- vagy
  tördelőmotor-módosításnál ellenőrizni, hogy a védelem érintetlen marad-e (a sablonok ettől
  estek szét eredetileg!).
- **`dist/` elavulhat:** éles módban (bun server.ts) a módosítások csak build után látszanak.
- **A gyökér-scaffold és a storyalive/.git rollback** sandbox-újraindításkor — lásd 1. és 6. fejezet.
- **Üres teszt-projektek:** a böngészős tesztek néha „Cím Nélküli Projekt" JSON-okat hagynak a
  `config/projects/`-ben — törlendők commit előtt (tartalom: `<p><br></p>`).
- **puter.js:** a csomag törött, a `scripts/fix-puter-stub.mjs` postinstall javítja —
  `bun install` után automatikus; ha a puter-hívások hibáznak, ezzel kezdődjenek a nyomozások.
- **ai_config.json `savedAt`:** futásidejű zaj, nem érdemi diff.
- **pageBreakStrictness:** régebben teljesen halott mező volt (UI csúszka, motor nem olvasta) —
  most él; módosításnál a fő tördelőciklusban döntő fejezet-törés logikát ne tedd utólagos
  passzba (a safety-pass visszatolta volna a címeket — instrumentalizált tanulság, worklog).

---

## 10. Gyorsindítás új csevegésben (a felhasználónak)

Írd be az új csevegésbe:

> „Olvassd el a `storyalive/HANDOFF.md` fájlt! Az app a Story Alive (kreatív író alkalmazás,
> magyar UI). A munkát a HANDOFF.md 8. fejezetében lévő nyitott teendőknél folytassuk.
> (Ha a vászon üres/szerver leállt: a 6. fejezetben lévő helyreállítási parancsok futtatandók.)"

És ha push kell, mellékelnéd az új GitHub tokenedet.

---

*Ezt a fájlt a 2026-11-08-as munkamenet zárásakor készítette az asszisztens. A
részletes munkatörténet a `worklog.md`-ben (időrendi, mért adatokkal), a felhasználónak
szánt összefoglalók a `MODOSITASI_NAPLO.md`-ben találhatók.*
