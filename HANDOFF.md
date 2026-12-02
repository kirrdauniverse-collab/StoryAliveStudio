# Story Alive — Átadási és folytatási dokumentum (HANDOFF)

> **Cél:** ez az EGYETLEN fájl, amiből bármelyik új csevegésben, BÁRMELY modellel, előzmények
> nélkül is zökkenőmentesen folytatható a projekt.
> **Használat:** az új csevegésben a felhasználó ennyit ír: *„Olvassd el a `storyalive/HANDOFF.md`
> fájlt, és onnan folytassuk!"*
> **Utolsó frissítés:** 2026-12-02, a M24 második munkamenete után: a három fejlesztési vonal
> EGYESÍTVE (M24-EGYESÍTÉS merge-commit) és a GitHubra TÖLTVE (teljes push, új PAT); az
> API-kulcsok helyreállítva a git-történetből + KULCSMEGŐRZŐ szerveri védelemmel. Teljesen
> önálló átadási változat.

---

## 0. Pillanatnyi állapot EGY BEKEZDÉSBEN (TL;DR)

**Story Alive** — átfogó, magyar alapnyelvű kreatív író alkalmazás AI-támogatással: AI-szöveg-
szerkesztő valódi oldal-tördelőmotorral (WYSIWYG), könyvkötő nyomdai PDF/EPUB-exporttal
(trim+2×kifutó + vágási jelek), borítókon húzható kép-/szövegelemekkel és ISBN-vonalkóddal,
képregény-, hangoskönyv-, film- és játékkészítő modulokkal, offline app-shell-lel (SW).
Stack: Vite + React 19 + TypeScript + Tailwind 4 (buildbe fordítva) + Express (bun), :3001.
**A projekt 2026-12-02-án EGYSÉGESÍTVE és SZINKRONBAN VAN:** a korábbi három fejlesztési vonal
(a helyi M22/M23 + a távoli M21 + a 12 db 11-28-i „AI editor refinement") a **M24-EGYESÍTÉS**
merge-commitban (d05ff46) egyesült, majd a teljes állapot feltöltésre került a GitHub main-re
(új PAT, 2026-12-02) — a helyi és a távoli main AZONOS. Az M21 timeout-architektúrájába
beépült a helyi thinking-modelles 900 mp-es javítás és az M22-es Bearer-kulcs-átadás; az
`ai_config.json` API-kulcsai (10 szolgáltató) helyreállítva + szerveri védelem védja őket
(1.4 fejezet). A következő nagy fejlesztési feladat: **M25 — Off Grid AI Desktop (OGAD)
Gateway integráció** (kép+hanggenerálás a telefon/asztal lokális AI-járól, protokoll a 6.3
fejezetben, mock szerver a `scripts/dev-mocks/mock_offgrid.py`-ban).
Rövid Session-vázlat a folytatáshoz: **11. fejezet** (oda-vissza bemutatkozó prompt).

---

## 1. Kritikus tanulságok — olvasd el először!

### 1.1 A sandbox-újraindítás ROLLBACKET okozhat (történt: 11-07, 11-08, 11-09, 11-13, 11-14, és 11-15 után is!)

A konténer-újraindítés a `storyalive/` mappát régebbi pillanatképre állíthatja vissza ÉS törölheti
a gyökér Next.js scaffoldot. **2026-11-15 után pontosan ez történt:** az M21 commit+push után a
snapshot az M20-állapotra görgetett vissza; a folytató munkamenet (M22/M23) a visszagörgetett
fán dolgozott TUDATÁLANUL (az M21 helyileg elveszett, de a GitHubon megvolt). Következmény:
**szétválás** — a helyi és a távoli main más-más fájlokat változtatott. Szabályok:

1. **Minden munkamenet elején ellenőrizd a szinkront:** `cd storyalive && git status &&
   git fetch origin && git log --oneline -3 HEAD origin/main` (ha a fetch 401: token-halálás → 1.2).
   Ha `origin/main` előrébb van: **merge ELŐTT** mentés, aztán 2. fejezet szerinti egyesítés.
2. **Minden munkamenet végén commit + push kötelező** — a GitHub az egyetlen biztos perzisztencia.
   A nem-commitolt munka (l. M22/M23) csak a véletlenen múlik.
3. **Érdemi kód-módosítás ELŐTT teljes biztonsági mentés kötelező** — 5.3 fejezet.

### 1.2 A push-token ÉLETCIKLUSA (2026-12-02: MEGÚJÍTVA, működik)

- A push token a `/home/z/my-project/.secrets/gh_token.b64` fájlban él (base64-kódolt GitHub
  PAT, chmod 600, a repón KÍVÜL). A `scripts/push_sa.sh` futásidőben olvassa és pushol vele.
- **2026-12-02: a felhasználó új PAT-t adott a chatben — a token működik (git + REST API),
  és a teljes merge-elt állapot FELTÖLTÉSRE KERÜLT a GitHub main-re.** Ha később 401-et ad:
  új PAT beszerzése a felhasználótól kell (chatben kérni). Frissítés:
  `printf '%s' "ghp_..." | base64 > /home/z/my-project/.secrets/gh_token.b64 && chmod 600 /home/z/my-project/.secrets/gh_token.b64`
  (az `origin` remote URL-jébe is be van éptve az aktuális token — ha a token csere után
  a sima `git fetch origin` 401-et ad, a set-url parancsal frissítsd: `git remote set-url
  origin "https://x-access-token:<ÚJTOKEN>@github.com/kirrdauniverse-collab/StoryAliveStudio.git"`)
- **A tokent SOHA ne írd commitba, e dokumentumba vagy bármilyen repóban lévő fájlba** — a
  tartalomszűrő/secret scanning visszavonná. Az upload/-ba beillesztett naplófájlok API-kulcsokat
  tartalmaznak — azok sem kerülhetnek a repóba semmilyen úton.

### 1.3 Az AI munkatárs szabályai (a felhasználó által adott „AI viselkedési szabályok" összefoglalója)

A teljes szabályfájl a sandboxban: `upload/AI viselkedési szabályok,.txt` (a projekt-tulajdonos
adta). Lényeg: **kizárólag magyar kommunikáció**; a tulajdonos NEM tud programozni, de kiválóan
látja a logikát — érthető, szakzsargon-mentes magyarázat; **hallucináció-minimalizálás**
(zéró fiktív teszteredmény, ha valami nem működik, őszintén szólni); **stabilitás a dizájn
előtt** (golyóálló hibakezelés, minden hibára érthető magyar üzenet); **törlési tilalom**
(soha nem távolít el meglévő funkciót előzetes engedély nélkül); **bővítési tilalom** (új,
a feladaton kívüli funkció csak előzetes megbeszélés után); **teljes, bemásolható kód**
(soha félkész kód vagy `TODO` helyőrző); maximális kontextus-tudatosság; minden érdemi munkához
**biztonsági mentés**, és **naplózás + képernyőkép + letölthető bizonyítékok** a tesztekről.

### 1.4 A config/ai_config.json TÖRLŐDÉSI VESZÉLY — böngésző-szinkron (2026-12-02, gyökérok bizonyítva)

**Történt (élőben, kétszer egy nap):** egy böngésző-kliens (a preview-panelen betöltődő app,
ÜRES/friss localStorage-val) a default — API-kulcsok NÉLKÜLI — konfigját POST-olta a
`/api/save-ai-config`-ra, és ezzel FELÜLÍRTA a szerveren tárolt konfigot. Ez törölte a
kulcsokat 2026-11-18-án ÉS 2026-12-02 06:52/06:57-kor (utóbbi a restore-commit előtt 5
másodperccel — a commit már a törölt állapotot mentette!). A kulcsok CSAK a git-történetben
maradtak meg (a411f42).

**SZERVERI VÉDELEM (commit 7cb37ae, server.ts `/api/save-ai-config`):** ha a bejövő mentés
apiKeys-ja üres, de a tárolt konfigban van nem-üres kulcs → a tárolt kulcsok megmaradnak;
ha a bejövő providerSettings localLLM* mezők nélkül érkezik → a tárolt localLLM* mezők
átemelődnek. A szándékos törlés NEM blokkolt (akkor a payload a többi mezőt tartalmazza).
A védelem naplóz: `[save-ai-config] VÉDELEM: …` a sa-server.log-ban — **ha ilyet látsz,
tudnod kell: egy friss böngésző wipe-olni próbált, és a védelem megállította.**

**Hátralévő app-oldali hiba (M25-jelölt, alacsony prioritás):** a kliens boot-kor is szinkronizál,
ezért a providerSettings NEM-localLLM mezői (temperature, uiTheme, késleltetések…) egy friss
böngésző sync-jében alaphelyzetbe állhatnak. Javítás: a `syncConfigToBackend` hívása csak
explicit beállítás-változásnál történjen meg, ne boot-kor (aiBase.ts). A kulcsokra/localLLM-re
ez már NEM veszélyes (szerveri védelem).

**Elvárt jelenség (nem hiba):** amíg a preview-böngésző nyitva van, ~5-percenként élő szinkron
írja a configot (savedAt frissül, selectedModelId a böngésző aktuális választására áll) — a
`git status`-ban egy `M config/ai_config.json` (kizárólag savedAt/selectedModelId eltérés)
EZÉRT NORMÁLIS; a kulcsok, a localLLM* mezők és a modelSettings a védelem miatt stabilak.

---

## 2. A JELENLEGI KÜLÖNLEGES HELYZET: három vonal egyesítése (2026-12-02)

### 2.1 Mit hol találunk (fájlszintű leltár)

| Vonal | Hol | Mit |
|---|---|---|
| **M20** (a411f42, 11-14) | helyi HEAD + távoli | közös alap; 44. commit; v_0.44 build |
| **M21** (c757f6f, 11-15) | CSAK távoli main | helyi-modell timeout-javítások: aiBase.ts callLocalLLM kétútvonalas időkorlát (Promise-verseny a fetchre + INAKTIVITÁSI ÓRA a streamre — dolgozó modellt sosem vág le), server.ts proxy ugyanezzel, aiUtils.ts extractJson repairTruncatedArray (félbevágott JSON-tömb megmentése), aiText.ts megtagadás-statisztika (lastErrorWasRefusal), signal-forrásfelismerés; tsconfig kiegészítés; scripts/mock-lmstudio-delayed.ts + 5 teszt-szkript; ai_config kulcs-kiürítés (-1364 sor, higiénia); worklog M21 bejegyzés |
| **11-28-i sor** (12 commit) | CSAK távoli main | „AI editor refinement": ÚJ services/ai/suggestionValidation.ts (+ .test.ts) determinisztikus javaslat-validálás; aiText.ts átiratok (angol VEZÉRLŐ-utasítások a modellnek — a magyarázatok UI-nyelven maradnak; proofreading-promptok finomítása; üres korrektúra-eredmény érvényes kimenet); whitespace-normalizálás a validátorban; AI_EDITOR_REFINEMENT.md dokumentáció |
| **M22/M23** (11-15…17) | CSAK helyi (most már commitolva) | SettingsModule.tsx: `lmplayground` és `pocketpal` localLLM-típusok URL-sablonnal, KÖTELEZŐ/opcionális Bearer-kulcs mezővel (localLLMApiKey), lépésről-lépésre súgókkal (hotspot-atjáró IP, LAN-kapcsoló, CORS→proxy, Plus-gate); TextEditor.tsx: AbortError/TimeoutError → DEBUG szint (várt megszakítás), aiSettings localStorage-perzisztencia (`ai_edit_settings`, forcedModel újratöltés után is megmarad); dist-build 11-16 21:05; a felhasználó könyve +30 855 karakterrel bővült (loaded-*.json, lastModified 11-16, új `suggestions` mező) |
| **M24** (12-02) | mindkettő (részben) | ez a dokumentum; worklog/napló pótlás; dev-mocks; MCP-feltöltés; biztonsági mentés; zip-csomag |

**A vonalak FÁJLSZINTEN diszjunktak** (M21/11-28: server.ts + services/ai/* + tsconfig + docs;
M22/M23: components/* + config + dist) — kivéve a NAPLÓKAT (worklog/MODOSITASI_NAPLO:
az M24 verziója felülírja mindkét oldalt) és az apró konfigokat (ai_config.json,
project-1794682196082.json: a helyi a frissebb — az M24 ezt tolta fel).

### 2.2 Egyesítés — ELKÉSZÜLT (2026-12-02, M24-EGYESÍTÉS merge-commit d05ff46)

A merge LEFUTOTT (a második M24-munkamenetben, új PAT-vel). Eredmény:

- **aiBase.ts** — 3 konfliktus-hunk kézi reszolúciója: az M21 timeoutMs-architektúrája maradt
  (signal = CSAK Stop; fetch Promise-verseny + inaktivitási óra), és beépült a helyi javítás:
  thinking/reasoning/heretic modellnél alap 300→900 mp — a timeoutMs a kapcsolati korlátot ÉS
  az inaktivitási órát is emeli (readLocalLLMStream új `idleTimeoutMs` paramétere); a
  proxy-hívás a M21 `fetchWithTimeout`+`connectTimeoutMs+60s` logikát ÉS az M22 Bearer-fejlécet
  (`getLocalLLMAuthHeaders`) együtt használja; a stream-catch a Stop/inaktivitás
  megkülönböztetést + AbortError/TimeoutError-neveket kezeli, és a részeredményt
  `finalizeLocalStreamResult`-tel véglegesíti.
- **aiText.ts** — az auto-merge egy dupla zárójelet hagyott (`} } else if`) → javítva; a helyi
  LM Playground/PocketPal egyszálas-kényszer és thinking-900s az M21 timeoutMs-hívásba épült.
- **Dokumentumok/könyv/config** → a HELYI (frissebb/teljesebb) oldal; **tsconfig.json** → az új
  `suggestionValidation.test.ts` az exclude-listára; **dist** → merge után új build
  (index-DYEaOEA0.js, v_0.5x).
- **Verifikáció a commit előtt:** tsc 0 hiba; `bun test` 73/73 (69 + 4 új suggestionValidation);
  build OK; szerver-újraindítás után élő ellenőrzés (/, /api/load-ai-config, /api/list-projects
  = 24 projekt, :3000 → HTTP 200).
- **ai_config.json kulcsok helyreállítva + kulcsmegőrző védelem** (l. 1.4; commit 7cb37ae).

### 2.3 PAT-pending lista — MINDEN FELTÖLTVE (2026-12-02)

Az új PAT-val a `push_sa.sh` a teljes merge-elt állapotot feltöltötte: TextEditor.tsx,
SettingsModule.tsx, worklog/NAPLO, a felhasználó könyve (loaded-*.json), dist/, dev-mocks,
minden. A sandboxban (`download/`) biztonsági másolatok — **három szint, csökkenő
részletességben**:

| Fájl | Tartalom | Méret |
|---|---|---|
| `StoryAlive_repo_teljes_2026-12-02.bundle` | **TELJES repó a teljes történettel** (git bundle, `git clone <bundle>`-lel helyreállítható — végső esetben ez az egy fájl is elég a projekt újjáépítéséhez) | ~21 MB |
| `StoryAlive_teljes_forras_2026-12-02.zip` | **Teljes forrás** a pusholt állapotból (`git archive HEAD`, 225 követett fájl: components/, services/, config/, scripts/, tests/, dist/…) | ~13 MB |
| `StoryAlive_atadas_csomag_2026-12-02.zip` | VÁLOGATOTT átadási csomag (52 fájl: dokumentumok + kulcsforrások + a felhasználó könyve + a lefordított dist) — gyors áttekintéshez, nem teljes forrás! | ~12 MB |

A `git archive`-zipet és a bundle-t minden nagyobb push után érdemes frissíteni
(`git archive --format=zip -o <zip> HEAD` és `git bundle create <bundle> --all`).

---

## 3. Mi az app? — teljes funkcióismertető

**Story Alive** — átfogó kreatív író alkalmazás AI-támogatással, **magyar alapnyelvű UI-val**
(további nyelvek: angol, német, francia — `services/i18n/`). A felhasználó VALÓDI, több millió
karakteres könyvet ír benne (a `config/projects/loaded-1767973645973.json` — vigyázni rá! A
távolinál ~31 ezer karakterrel ÚJABB helyi verzió a mérvadó).

### 3.1 A 7 modul (`components/`)

| Modul | Fájl | Mit tud |
|---|---|---|
| TextEditor | `TextEditor.tsx` (~4550 sor) | AI-támogatott szövegszerkesztő: javítás, bővítés, folytatás, korrektúra, formázás, AI-képgenerálás, színező, keresés/csere, undo/redo, valós oldaltördelőmotor (`components/editor/`), szakaszbeállítások, karakter/szó/oldal-számláló, kurzor-stílusok, zoom |
| BookBinder | `BookBinder*.tsx` | Könyvkötés: borító-készítő húzható szövegelemekkel (DraggableText) ÉS képelemekkel (DraggableImage, M20), ISBN-vonalkód (M18), élő előnézet, nyomdai PDF / EPUB / FB2 / Apple Books export, korrektúra-jelzés |
| ComicCreator | `ComicCreator.tsx` | Képregény-készítés AI-illusztrációkkal, karakterfelismerés, panel-buborékstílusok/-elrendezés |
| AudiobookCreator | `AudiobookCreator.tsx` | Hangoskönyv-gyártás: Google TTS, karakterenkénti hangok, fejezetek, MP3 (lamejs), lépésről lépésre (beállítás → átnézés → lejátszó) |
| MovieMaker | `MovieMaker.tsx` | Filmjelenet-vizualizáció: forgatókönyv-formátumok, tempó-elemzés, kameramozgás/zene-meta, AI-képjelenetek |
| GameCreator | `GameCreator.tsx` | HTML5 játék-generálás AI-val + társasjáték-szabályok: nehézség, elemzés, karakterek, küldetések, tárgyak |
| AIGenerator | `AIGenerator.tsx` | AI íróasszisztens: történetgenerálás, fordítás, elemzés, GlobalAI menü |

Minden modul adatmegőrző: a modul-állapot a projektbe mentődik (M10), modulváltásnál nem vész
el; az AI-promptok közös **Story Bible**-kontextust kapnak (M11).

### 3.2 A 19 publikációs sablon (`types.ts` → `PublicationType`, tartalom: `components/ProjectTemplates.ts`)

- **BOOK** — klasszikus könyv (fejezetújrakezdés + initiálé alapból BE, K1)
- **Naptár (6):** CALENDAR_PORTRAIT / LANDSCAPE / SQUARE / DESK / WALL / PLANNER
- **Újság (4):** NEWSPAPER / NEWSPAPER_CLASSIC / NEWSPAPER_MAGAZINE / NEWSPAPER_TABLOID
- **SCREENPLAY, BLOG, CV_RESUME, SYNOPSIS, POETRY, RECIPE, COMIC_BOOK, PHOTO_BOOK**

Naptár-eseménykategóriák: 16 db. A sablonok a `ContentSanitizer` **védett zónájában**
(`.story-template-container`) élnek — l. 4.3!

### 3.3 AI-képességek

- **Szöveg/kép alapszolgáltató: Pollinations** (névtelen, élő modelllista ~86–87 modell,
  `services/ai/staticRegistry.ts`), **FLUX/Turbo** képgenerálás (okos retry 402/rate-limitre,
  statikus placeholder-JPEG felismerés és elutasítás — F1/F1b/M20)
- **Gemini** (@google/genai), **Hugging Face** (videó), **Google TTS** (hang)
- További szolgáltatók a Beállításokban: OpenAI, DeepSeek, Grok, Mistral, Qwen, GLM (Zhipu),
  Kimi, Ernie, Puter.js, OpenRouter, lokális LLM (Ollama, LM Studio, GPT4All,
  **LM Playground — Android, M22**, **PocketPal AI — Android, M23**)
- API-kulcsok: Beállítások menü → `config/ai_config.json` (szerver oldali atomikus mentés).
  A kulcsok a böngésző localStorage-ból szinkronizálódnak; a repóbeli config a kulcsokat
  NEM tartalmazza (M21-higiénia).
- **Story Bible-konzisztencia (M11):** `services/storyBibleService.ts` →
  `buildStoryBibleContext()` injektálja a karakterek/helyszínek/cselekmény-világot a
  modul-promptokba
- **M21 (távoli):** a helyi modellhívások kétútvonalas időkorlátot használnak (a dolgozó
  modellt sosem vágja le a timeout; 300 mp inaktivitás = leállás + részeredmény);
  a félbevágott JSON-válaszokból az utolsó teljes objektumig minden javaslat megmentődik.
- **11-28-i sor (távoli):** determinisztikus javaslat-validálás (suggestionValidation.ts) +
  angol VEZÉRLŐ-utasítások a modellpromptokban (a VÁLASZOK magyarázatai UI-nyelven) —
  l. `AI_EDITOR_REFINEMENT.md` a repógyökérben.

### 3.4 Export-vonalak (`services/`)

| Fájl | Kimenet |
|---|---|
| `textExportService.ts` | PDF, FB2, MD, HTML, TXT (stripHtml-tisztítás) |
| `mediaExport.ts` | Nyomdai PDF (CMYK-fill, DPI 150/300/600, borító, TOC, élő DOM-rögzítés html2canvas-szal; trim+2×kifutó + vágási jelek — M20) |
| `ebookExport.ts` | EPUB 2/3 + FB2 (xhtmlify érvényesség, h1–h6 fejezetek, M9 motor-nyom-tisztítás) |
| `appleBooksExport.ts` | Apple Books fixált EPUB3 (FXL, OPF+NCX azonos UUID, deklarált lapképek) |
| `ebookCoverRender.ts` | Égetett szövegű e-könyv-borítók (előlap cím+szerző, hátlap blurb, ISBN-vonalkód) |
| `captureService.ts` | html2canvas DOM-rögzítés (EDITOR_CONTENT_CSS tükör; blokk-pöcítőzés B7) |
| `coverExport.ts` | Borító-export BMP/PNG/JPG × kiterített/előlap/hátlap/gerinc, 150/300/600 DPI |

---

## 4. Architektúra — az invariánsok, amiket NEM szabad megszegni

### 4.1 Tördelőmotor és a WYSIWYG-szabály

A szöveg a szerkesztőben NEM sima textarea: az `executeLayout` (EditorLayoutEngine) valódi
oldalakra tördel blokkokkal. **A WYSIWYG-szabály: ugyanaz a motor tördel a szerkesztőben,
a belív-előnézetben (BookBinderPreview) és a nyomdai PDF/appleBooks-exportban — betűre
azonosnak kell maradniuk.** Ezért minden motor-beállítást mind a **4 dims-készítő** átvisz
(TextEditor, BookBinderPreview, mediaExport print-út, appleBooksExport). A margó-betartatás
gépelés közben is él (M4 BETONFAL); a kurzorkezelés invariánsai (M5/M5.1): offset-alapú
restore + 15%-os komfort-zóna.

### 4.2 Szóelválasztási lánc (M6 → M8 → M12 — bonyolult, változtatás előtt olvasd el!)

- „Sortörés-kényszerítés" csúszka (lineBreakStrictness) ≠ elválasztás-erősség!
- „Szóelválasztás" jelölőnégyzet: böngésző `hyphens:auto`, limit `'5 2 2'`.
- „Kényszerített szóelválasztás" csúszka (hyphenationForce, M12):
  `components/editor/hungarianHyphenation.ts` — magyar szótagoló (AkH 174–179), lágy kötőjel
  (U+00AD) injektálás, a böngésző szótárával EGYÜTT (unió); digráfvédelem, kétértelmű pontok
  kihagyva. Bekötés: `executeLayout` 2b. lépés MINDEN mélységi mérés ELŐTT.
- **Párbeszéd-jel ragasztás (M8):** „–" + U+2060 + NBSP — a gondolatjel a következő sor elejére
  kerül (magyar tipográfia). Minden tördelés elején visszavonjuk, mérések ELŐTT injektáljuk;
  a SearchManager (4 hely), ebookExport (3 hely), TOC-címkék szűrik a U+2060-ot.
- **NBSP-blob-gyógyítás (M12):** normalizeWordGlueNbsp — 3+ szavas futamok ragasztó
  NBSP-ei szóközzé alakulnak.
- **Export-tisztítás:** `cleanContentForExport` + `stripHtml` (TTS/AI/txt) szűri az
  U+00AD/U+2060-ot; a PDF-út VALÓDI kötőjelre cseréli (M7 collectHyphenationPoints).

### 4.3 ContentSanitizer — a VÉDETT ZÓNA

A `.story-template-container` védett zóna (T1–T5): a fertőtlenítő ÉS a tördelőmotor is
tiszteli — a CSS-grid naptár/újság rácsok ettől nem esnek szét. **Bármilyen sanitizer- vagy
motor-módosításnál ellenőrizni, hogy a védelem érintetlen-e.**

### 4.4 E-könyv-tisztítás (M9)

`stripLayoutArtifactsForEbook` (ContentSanitizer): a tördelőmotor nyomai
(data-layout-shift-*, px-margók) kiszűrése az EPUB/FB2/exportokból; a szándékos
`!important`-os formázás megmarad.

### 4.5 Perzisztencia és modul-állapot (M10, kiegészítve M22-vel)

1. **Projektek:** böngésző localforage (`current_project`) + szerver
   `config/projects/*.json` (64 MB body-limit, H15). A `loaded-*.json` a felhasználó VALÓDI
   könyve — **éles tesztelés csak ÚJ ID-JÚ MÁSOLATTAL**, az eredetit soha ne írjuk felül!
2. **Funkcionális `updateProject`** (stale-closure védelem).
3. **Modul-állapot típusok** a types.ts-ben — a 4 alkotói modul state-je a projektbe mentődik.
4. **Mentés-jelzés:** a `/api/save-project` sikertelensége → piros jelvény jobb alul.
5. **AI-beállítások:** SettingsModule → `/api/save-ai-config` (atomikus). Az
   aiSettings/forcedModel a TextEditorból localStorage-be is perzisztálódik (M22,
   `ai_edit_settings` kulcs) — újratöltés után is a beállított modell marad kiválasztva.
6. **Szerveroldali AI-konfig és a böngésző localStorage kettőssége:** ha a böngésző tárhely
   törlődik (pl. `?reset=1` — SOHA ne tanácsoldd!), a szerveroldali config alaphelyzetbe
   csúszhat vissza (történt: 11-18) — a kulcsokat ilyenkor újra be kell írni a Beállításokban.

### 4.6 i18n-szabály

Minden ÚJ UI-SZÖVEG mind a 4 nyelvre bekerül: `services/i18n/hu.ts` (alap), `en.ts`, `de.ts`,
`fr.ts`. A magyar az elsődleges; paritást ellenőrizni (977+ kulcs, TS1117 duplikátum-jelzés).

### 4.7 Naplózás

Alapból KI (Beállítások → Rendszernapló kapcsoló; KI állásban csak hibák rögzülnek). A várt
meggszakítások (AbortError/TimeoutError a Stop-gombból/timeoutból) DEBUG szintűek (M22) —
nem tűnnek katasztrófának.

### 4.8 Teszt-alap

```
bun test      →  a helyi fákon 69 teszt zöld (ebookExport, hungarianHyphenation,
                 ebookCover, appleBooksExport, multiImport) + a merge után a távoli
                 services/ai/suggestionValidation.test.ts is fut (bun *.test.ts felderítés)
bun run lint  →  tsc --noEmit — 0 hiba az elvárás
```

**Minden motor-módosításnál futtatni: `bun test` + `bun run lint` + `bun run build` + élő
ellenőrzés.** A VERIFICATION_CHECKLIST.md a teljes lista.

---

## 5. Git / GitHub, build és a munkamenet-rituálék

### 5.1 Alapok

- **Repo:** `https://github.com/kirrdauniverse-collab/StoryAliveStudio.git` (PRIVÁT,
  branch: `main`, LINEÁRIS történet a merge-ekig). Klón: `git clone ...`
- **Push** (token futásidőben, repón kívüli tárból): `bash /home/z/my-project/scripts/push_sa.sh`
  (ha 401: 1.2 fejezet — új PAT a felhasználótól).
- **Version-munkafolyamat** (így mutatja a UI a pusholt commit sorszámát):
  ```bash
  git add -A && git commit -m "leírás"
  bun run build
  git add dist && git commit --amend --no-edit
  bash /home/z/my-project/scripts/push_sa.sh
  ```
- **Biztonsági mentés ÉRDEMI MÓDOSÍTÁS ELŐTT:** `bash /home/z/my-project/scripts/backup_sa.sh <cimke>`
  (tarball a `backups/`-ba + projektmásolat + helyi és TÁVOLI git ág).
  Utolsó kézi mentés: `backups/storyalive-pre-atadas-m22m23-20261202.tar.gz` (M24, 90 MB).

### 5.2 A puter.js-stub buktató

A @heyputer/puter.js csomag törött — a `scripts/fix-puter-stub.mjs` postinstall-horog javítja.
**Sandbox-újraindítás után, build ELŐTT futtasd kézzel:**
`cd storyalive && node scripts/fix-puter-stub.mjs` (ellenőrzés:
`ls node_modules/@heyputer/puter.js/src/modules/FileSystem/operations/upload`).

### 5.3 Build / éles mód

- `bun run build` = prebuild-stash + `vite build` + patch_assets (grace-period: a régi
  cache-elt index.html is elindul). **Éles módban a módosítások csak build után látszanak!**
- Szerver: `bun server.ts` (PORT=3001, production, a `dist/`-et szolgálja ki) — indítás a
  dupla-fork daemonnal: `python3 /home/z/my-project/storyalive/nextjs-wrapper/start-servers.py start-sa`
- Dev mód CSAK így: `SA_DEV=1 bun run dev`.

### 5.4 Verifikációs lista minden munka után (rövid)

1. `bun run lint` → tsc 0 hiba; 2. `bun test` → mind zöld; 3. `bun run build` → OK;
4. élő böngészős teszt a preview-láncon → 0 konzolhiba, a javítás mérve; 5. üres
teszt-projektek törlése; 6. WYSIWYG-ellenőrzés; 7. commit → build → amend → push.

---

## 6. Helyi AI-integrációk állapota és az OffGrid (OGAD) terv — a következő nagy feladat

### 6.1 Helyi LLM-útvonalak (szöveg)

- Támogatott típusok: **Ollama** (11434), **LM Studio** (1234), **GPT4All** (4891),
  **LM Playground** (Android, M22 — kötelező Bearer-kulcs, egyszálas, WiFi-only),
  **PocketPal AI** (Android, M23 — LAN-kapcsoló kell, max 2 kérés, 1 MiB limit),
  **custom**.
- Hívási lánc: böngésző → (direct, ha localhost) / **szerveroldali proxy**
  (`/api/local-llm/proxy`, M19/M21: SSE-pipe, stop-végpont `X-Gen-Id`, inaktivitási óra) →
  a helyi szerver. **Egyik telefonos app sem támogat CORS-t → CSAK proxyn át hívhatók**
  („Közvetlen mód" kapcsoló KI!).
- Diagnosztika: Beállítások → „🧪 Teszt generálás" gomb (valódi generálási próba a teljes
  útvonalon) + exitCode-fordító (ORNITH 0xC0000409 = modellfájl-összeomlás stb.).

### 6.2 Mi készült már el a telefonos vonalon (M22/M23 — commitolva az M24-ben)

SettingsModule.tsx: típusválasztó + URL-sablon + Bearer-kulcs mező + magyar lépésről-lépésre
súgók (hotspot-atjáró IP: `192.168.x.1`, PocketPal LAN-kapcsoló, Plus-gate). A M22/M23
mock-szerverek: `scripts/dev-mocks/` (README-vel) — külső telefon nélkül tesztelhető.

### 6.3 Off Grid AI Desktop (OGAD) — M25-terv (kutatás lezárva, integrációra vár)

**Mi az:** ingyenes asztali app (getoffgridai.co, github: off-grid-ai/OGAD) — lokális AI
modulok (chat, vision, képgenerálás, STT, TTS) EGY OpenAI-kompatibilis HTTP API mögött a
`127.0.0.1:7878`-on. A 7878-as port a helyi hálózaton is figyel (LAN IP-ről más gép — pl. a
Story Alive szervere — is elérheti). Kulcs alapból KI; server-only mód létezik; modellkezelő
útvonalak (lista/letöltés/aktiválás) szkriptből hívhatók. Dokumentáció: OGAD `docs/API.md`
(GitHub), getoffgridai.co/articles/*.

**Mért/forráskódból igazolt protokoll (a mock_offgrid.py ezen alapul):**

| Hívás | Válasz / viselkedés |
|---|---|
| `GET /v1/models` | `{ data: [...] }` — az aktív (betöltött) modellek |
| `POST /v1/images/generations` | **szinkron:** `{ data: [{ b64_json }] }`; **`"async": true`** esetén `202 { request_id, status: 'queued', poll_url }` |
| `GET /v1/requests/{id}` | `{ status: 'queued'\|'running'\|'completed', result: { data: [{ b64_json }] }, progress: { step, total } }` |
| `DELETE /v1/requests/{id}` | `{ cancelled: true }` — a futó generálás leállítása |
| `POST /v1/audio/speech` | BINÁRIS hangtörzs (`audio/wav`) — kokoro TTS |
| `GET /v1/audio/voices` | `{ voices: ["af_bella", "af_nicole", ...] }` |
| `GET /health` | nyitott (kulcs nélkül is) |
| Hitelesítés | alapból KI; ha BE: `Authorization: Bearer <kulcs>` minden útvonalon |
| CORS | **NINCS** → csak a szerveroldali proxyn át hívható (a telefonos appok mintájára) |

**Integrációs terv (M25) — vázlat, megvalósítás előtt a felhasználóval egyeztetve:**
1. `services/ai/`-be új OGAD-típus a localLLM-típusok mellé (`ogad`, URL-sablon
   `http://127.0.0.1:7878`), a Beállításokba súgó + „Teszt generálás" támogatás.
2. A proxy kiterjesztése a `/v1/requests/{id}` POLL (progress-jelentés!) és a DELETE
   (megszakítás) útvonalakra — a M19/M21 stop-lánc mintájára.
3. Képgenerálás: `aiImage.ts` + `/api/image-gen` útvonal OGAD-forrással (b64_json válasz;
   async mód esetén poll + mégse; progress a UI-ba).
4. Hangoskönyv: `AudiobookCreator` Google TTS mellé OGAD kokoro-TTS opció
   (`/v1/audio/speech` + `/v1/audio/voices` hanglistával).
5. **Mindvégig a mock_offgrid.py-vel tesztelve** (7878), élő teszt a felhasználó OGAD-jával.
6. A M21 timeout-szemantika marad: a dolgozó modellt sosem vágjuk le; inaktivitási óra.

**Fontos határvonal:** az OGAD integráció csak ÚJ funkció — a meglévő Pollinations/Google
útvonalak érintetlenül maradnak (törlési tilalom); a választás a Beállításokban történik.

---

## 7. Mérföldkő-történet (rövidítve; részletesen: worklog.md)

| ID | Dátum | Lényeg |
|---|---|---|
| init–M5 | 10-30…11-10 | Újjáépítés sandbox-törlés után; tördelőmotor-mélységek (B2/B5/B6, M3 villanásmentes, M4 betonfal, M5/M5.1 kurzor); K1 külső audit-ellenőrzés |
| M6–M9 | 11-11…11-12 | beállításpanel-duplikációk; M7 export-hibák (PDF-kötőjel, TOC); M8 párbeszéd-ragasztás; M9 e-könyv-tisztítás |
| M10–M13 | 11-12…11-13 | modul-adatmegőrzés + teszt-alap; Story Bible; M12 elválasztó-motor + statisztika; M13 élő könyv-teszt + 4 javítás |
| M14–M15 | 11-13 | import-bővítés (RTF/ODT/EPUB/doc), borító-export, PDF-tömörítés, Pollinations-proxy; sandbox-helyreállítás + 64 MB mentési limit |
| M16–M18 | 11-14 | égetett e-könyv-borítók; hátsó borító a TOC-ban; ISBN-vonalkód; sandbox-rollback helyreállítás |
| M19–M20 | 11-14 | offline shell (SW) + streaming + Stop-igazán-leállít; M20: fejléc-stílus-átvitel, átméretezhető panelek, trim+2×kifutó+vágási jelek, borító-képelemek, dupla-újraindítás, exitCode-diagnosztika, bazilika-placeholder |
| **M21** | **11-15 (távoli)** | helyi-modellek timeout-ölése + félbevágott JSON-mentés + megtagadás-statisztika (a 2.2 merge hozza be) |
| **M22/M23** | **11-15…17 (helyi, M24-ben commitolva)** | LM Playground + PocketPal típusok; aiSettings-perzisztencia; AbortError→DEBUG; OffGrid-kutatás + mock |
| **11-28 sor** | **11-28 (távoli)** | suggestionValidation + angol vezérlő-utasítások + prompt-finomítások (AI_EDITOR_REFINEMENT.md) |
| **M24** | **12-02** | átadási dokumentum; három vonal dokumentálva; M22/M23 mentve; dev-mocks a repóban; MCP-részleges-push; PAT lejárt — teljes pushra vár |

---

## 8. Preview-lánc (a „vászon") és helyreállítása

```
böngésző (preview domain)
   └─> platform-Caddy :81
        ├─ /assets/*           ──> SA szerver :3001 (közvetlen)
        ├─ ?XTransformPort=NNN ──> localhost:NNN (iframe útvonal)
        └─ minden más          ──> Next.js wrapper :3000
                                    └─ src/app/page.tsx: teljes képernyős iframe
                                       src={`/?XTransformPort=3001`} → SA szerver :3001
```

- **Next.js wrapper** a gyökérben (`/home/z/my-project`): `src/app/page.tsx`, `src/app/api/sa/route.ts`
  (ÖNGYÓGYÍTÓ spawner), `next.config.ts` (+`/assets/*` → :3001 rewrite).
  **Mentett másolat:** `storyalive/nextjs-wrapper/` — innen kell visszamásolni!
- **SA szerver:** `bun server.ts`, PORT=3001, production, a `dist/`-et szolgálja ki.

### Helyreállítás sandbox-újraindítás után (sorrendben)

```bash
# 1. Ha a gyökér-scaffold hiányzik:
cd /home/z/my-project
curl -sSL https://z-cdn.chatglm.cn/fullstack/init-fullstack.sh -o /tmp/init.sh && bash /tmp/init.sh
# 2. Wrapper fájlok visszamásolása:
cp storyalive/nextjs-wrapper/src/app/page.tsx src/app/page.tsx
mkdir -p src/app/api/sa && cp storyalive/nextjs-wrapper/src/app/api/sa/route.ts src/app/api/sa/route.ts
cp storyalive/nextjs-wrapper/next.config.ts next.config.ts
# 3. puter.js-stub + SA szerver indítása:
cd storyalive && node scripts/fix-puter-stub.mjs
python3 /home/z/my-project/storyalive/nextjs-wrapper/start-servers.py start-sa
# 4. Ellenőrzés:
python3 /home/z/my-project/storyalive/nextjs-wrapper/start-servers.py status
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3001/      # 200 kell
curl -s "http://localhost:3000/api/sa"                               # ok:true
```

Diagnosztika: `start-servers.py status`, `tail storyalive/sa-server.log`, `tail dev.log` (gyökér).
**A sandbox újraindítása után a dist a LEMEZEN lévő build marad** — az app verzióját (bal
felső sarok) mindig ellenőrizd; ha régi, `bun run build` (5.3).

---

## 9. Nyitott teendők / útiterv (folytatás innen!)

1. **ÚJ PAT beszerzése a felhasználótól → teljes push** (2.2/2.3) — első lépés!
2. **A 2.2-s merge lefuttatása** (M21 + 11-28 sor beolvasztása) + rebuild + verifikáció.
   **Ez ELŐZETE az M25-nek** (az aiBase/aiText fájlokból a távoli verzió a mérvadó).
3. **M25 — Off Grid AI Desktop (OGAD) Gateway integráció** (6.3 terv): típus a
   Beállításokba, proxy poll/mégse, képgenerálás (b64 + async + progress), kokoro-TTS a
   hangoskönyvbe; mock_offgrid.py-vel tesztelve, élő OGAD-on bemutatva.
4. **LM Playground / PocketPal valós telefonos tesztelés** (M22/M23 súgói kész; a
   felhasználó telefonján élőben ellenőrizendő).
5. **TextEditor-bontás további lépései** (M11-minta): image-utils, history-hook,
   selection-hook kiszervezése — a merge UTÁN.
6. **A 11-28-i „AI editor refinement" élő ellenőrzése magyar szöveggel** (az angol
   vezérlő-utasítások + validátor magyar korrektúrán való viselkedése — a sor csak a
   repóban létezett, élő teszt még nem volt).
7. **Esetleges további könyv-finomítások** — a felhasználó visszajelzéseire.
8. Token-életciklus: 401 esetén új PAT kérése (1.2).

Régebbi, alacsonyabb prioritású tételek: nagy JS-chunk (~2,3 MB) split; sablonok teljes
végigjárása; PDF-méret-csúszka (M13-javaslat).

---

## 10. Buktatók, amikre figyelni kell

- **A token és a kulcsok:** soha repóba/dokumentumba (upload/-ban lévő naplók
  API-kulcsokat tartalmaznak — azokból NEM másolunk semmit).
- **A merge-nél a loaded-könyvből a HELYI verzió** a mérvadó (+30 855 karakter, 11-16);
  a `?reset=1` URL ADATVESZTÉST OKOZ (teljes localStorage-törlés) — soha ne tanácsoldd.
- **ContentSanitizer védett zóna; WYSIWYG 4 dims-készítő; szóelválasztási lánc** (4.1–4.3):
  motor-módosításnál bun test + élő ellenőrzés az ÚJ-ID-JÚ könyvmásolaton.
- **`dist/` elavulhat:** éles mód a dist-et szolgálja — forrásmódosítás után build.
- **puter.js törött** — build előtt a stub (5.2). **Sandbox-rollback** — 1.1 + 8. fejezet.
- **Üres teszt-projektek** a config/projects/-ben: commit előtt törölni.
- **ai_config.json `savedAt`** futásidejű zaj, nem érdemi diff; a kulcsok hiánya a
  configban NEM hiba (M21-higiénia) — a böngésző localStorage a forrás.
- **Telefonos helyi LLM-ek NINCS CORS** → csak proxyn át; LM Playground kulcs KÖTELEZŐ;
  PocketPal LAN-kapcsoló nélkül külső gép nem éri el.
- **Karakter-szűrés mindenhol, ahol szöveg mérik/keres/exportálnak:** U+00AD + U+2060.
- **pageBreakStrictness:** a fejezet-törés logika a FŐ tördelőciklusban dönt (K1).
- **Bun+Express:** a kapcsolatbontás nem észlelhető — a Stop a stop-végponttal (X-Gen-Id) működik.

---

## 11. Gyorsindítás új csevegésben (a felhasználónak)

Írd be az új csevegésbe (ez elég):

> Olvasd el a `storyalive/HANDOFF.md` fájlt! Ez a Story Alive projekt átadási dokumentuma
> (magyar UI-jú kreatív író app). A munkát a HANDOFF 9. fejezetében lévő nyitott teendőknél
> folytassuk — első lépésként a push-token: adjok új PAT-et, hogy a teljes állapot a
> GitHubra kerüljön, utána a 2.2 fejezetbeli merge, majd az M25 (OffGrid integráció).
> Ha a vászon üres vagy a szerver leállt, a HANDOFF 8. fejezetében lévő helyreállítási
> parancsokat futtasd.

*(A modell ebből az EGY fájlból minden mást megtalál: stack, architektúra-invariánsok,
rituálék, mérföldkövek, buktatók, az OffGrid-protokoll. A mély részletek és mért adatok a
`worklog.md`-ben — a modell akkor olvassa, ha az adott feladathoz kell.)*

---

*Készítette az M24-session, 2026-12-02. Mély munkatörténet: `worklog.md` (időrendi, mért
adatokkal — a M24 bejegyzés a fájl elején); felhasználói összefoglalók: `MODOSITASI_NAPLO.md`;
futtatási útmutató: `README.md`; az 11-28-i AI-szerkesztési sor dokumentációja:
`AI_EDITOR_REFINEMENT.md` (a merge után helyben is).*
