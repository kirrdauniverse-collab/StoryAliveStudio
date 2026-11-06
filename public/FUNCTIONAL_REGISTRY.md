# StoryAliveAI — Funkcionális Regiszter

Minden módosítás előtt és után frissítendő. Ez a dokumentum rögzíti az egyes funkciók állapotát, függőségeit és ismert mellékhatásait.

## Jelmagyarázat

- ✅ = ismerten működik
- ❌ = ismerten hibás
- ⚠️ = részben működik / ismert korlátozás
- 🔄 = utoljára módosítva
- 📌 = függőség más funkcióktól

---

## 1. SZERKESZTŐ MAGJA (TextEditor.tsx)

### 1.1 Szövegbevitel és alapműveletek
- **Állapot**: ✅
- **Fájlok**: `components/TextEditor.tsx`
- **Leírás**: Tartalom beírása a contentEditable div-be
- **Ismert mellékhatások**: Nincs
- **Utolsó módosítás**: 2026-05-27 — CSS `background-color` szabályok módosítva

### 1.2 Kurzor láthatóság
- **Állapot**: ⚠️ (javítás alatt)
- **Fájlok**: `components/TextEditor.tsx`, `index.css`
- **Leírás**: Villogó kurzor láthatósága kattintás után
- **Ismert mellékhatások**: A `zIndex: 20` bevezetése az overlay-en eltüntette a kurzort. A javítás (page div háttér eltávolítása, CSS `background-color: inherit` visszaállítása) épp folyamatban.
- **Utolsó módosítás**: 2026-05-27

### 1.3 Enter / Bekezdések
- **Állapot**: ✅
- **Fájlok**: `index.css`
- **Leírás**: Enter lenyomásakor új bekezdés, nincs automatikus indentáció
- **Javítás**: 2026-05-27 — `text-indent: 1.5em !important` eltávolítva a `.editor-content p`-ből
- **Utolsó módosítás**: 2026-05-27

### 1.4 Margó segédvonalak (Guide lines)
- **Állapot**: ✅
- **Fájlok**: `components/TextEditor.tsx`, `components/EditorConstants.ts`
- **Leírás**: Vörös (vágóél) és kék (margó) segédvonalak megjelenítése
- **Függőségek**: `config.showGuides`, `config.mirrorMargins`, a `renderedPages` overlay réteg
- **Ismert mellékhatások**: Az overlay rétegzés (z-index) befolyásolja a kurzort és a szöveg láthatóságát
- **Javítás**: 2026-05-27 — `showGuides: true` hozzáadva a `DEFAULT_BOOK_SETTINGS`-hoz
- **Utolsó módosítás**: 2026-05-27 — z-index kezelés módosítva

### 1.5 Fejléc és lábléc
- **Állapot**: ✅
- **Fájlok**: `components/TextEditor.tsx`, `components/RichTextInput.tsx`
- **Leírás**: Fejléc és lábléc szövegének megjelenítése minden oldalon
- **Függőségek**: `config.headerText`, `config.footerText`, `renderedPages` overlay réteg
- **Ismert mellékhatások**: Ugyanaz a z-index probléma, mint a segédvonalaknál — az overlay-en keresztül jelennek meg
- **Utolsó módosítás**: 2026-05-27

### 1.6 Oldalszámozás
- **Állapot**: ✅
- **Fájlok**: `components/EditorConstants.ts`, `components/TextEditor.tsx`
- **Leírás**: Oldalszámok megjelenítése, formázása (`formatPageNumber`)
- **Függőségek**: `config.startPageNumber`, `config.pageNumberStyle`, `config.pageNumberPosition`

### 1.7 Szövegformázás (félkövér, dőlt, aláhúzott)
- **Állapot**: ✅
- **Fájlok**: `components/TextEditor.tsx` (exec függvény)
- **Leírás**: `document.execCommand` alapú formázás a toolbar gombokkal
- **Függőségek**: Toolbar gombok → `exec()` → DOM

### 1.8 Betűtípus és betűméret
- **Állapot**: ✅
- **Fájlok**: `components/TextEditor.tsx`, `components/EditorConstants.ts`
- **Leírás**: `fontSize` és `fontName` parancsok az exec-ben, `FONT_FAMILIES` lista
- **Függőségek**: CSS `!important` szabályok felülírhatják a beállított font-okat

### 1.9 Sorköz és igazítás
- **Állapot**: ✅
- **Fájlok**: `components/TextEditor.tsx`
- **Leírás**: `lineHeight` és `justifyCenter`/`justifyFull` parancsok a toolbar-ból

### 1.10 Betű szín (foreColor)
- **Állapot**: ✅
- **Fájlok**: `components/TextEditor.tsx`, `index.css`, `components/TextEditorToolbar.tsx`
- **Leírás**: Színválasztóból kiválasztott szín alkalmazása a kijelölt szövegre. `execCommand('styleWithCSS')` + `execCommand('foreColor')` használ, ami megbízhatóan kezeli a több elemen átívelő kijelölést.
- **Javítás**: 2026-05-28 — `surroundContents`/`extractContents` helyett `execCommand('foreColor')`; CSS `!important` eltávolítva
- **Továbbfejlesztés**: 2026-05-28 — Előre beállított színek + egyéni színválasztó + szín eltávolítás + invertálás

### 1.11 Háttér szín (backColor / hiliteColor)
- **Állapot**: ✅
- **Fájlok**: `components/TextEditor.tsx`, `components/TextEditorToolbar.tsx`
- **Leírás**: Háttérszín alkalmazása a kijelölt szövegen. `execCommand('hiliteColor')` használ. Külön fül a színpalettán (⬜ Háttér).
- **Függőségek**: `removeStyleFromRange()` segédfüggvény a szín eltávolításához

### 1.12 Színátmenet (Gradient)
- **Állapot**: ✅
- **Fájlok**: `components/TextEditor.tsx`, `components/TextEditorToolbar.tsx`
- **Leírás**: Lineáris színátmenet alkalmazása a kijelölt szövegen. CSS `linear-gradient()` + `background-clip: text` technikával, ami a böngészőben a betűk formájában jeleníti meg az átmenetet.
- **Használat**: 🌈 Átmenet fül → kezdő és vég szín kiválasztása + irány → Alkalmaz
- **Függőségek**: `range.extractContents()` + `span` beszúrás (nem execCommand, mert a gradient nem natív parancs)

### 1.13 Színminták (Patterns)
- **Állapot**: ✅
- **Fájlok**: `components/TextEditor.tsx`, `components/EditorConstants.ts`, `components/TextEditorToolbar.tsx`
- **Leírás**: Előre definiált színminták alkalmazása a kijelölt szöveg karaktereire. Minden karakter külön `<span>`-be kerül a minta pozíciójának megfelelő színnel.
- **Minták**: Szív (❤️), Mosoly (😊), Sakk (⬛⬜), Szivárvány (🌈)
- **Függőségek**: `applyColorPattern()` segédfüggvény

### 1.14 Szín invertálás (Invert)
- **Állapot**: ✅
- **Fájlok**: `components/TextEditor.tsx`, `components/TextEditorToolbar.tsx`
- **Leírás**: A kijelölt szöveg színeinek invertálása (RGB komplementer). `invertHexColor()` segédfüggvénnyel.
- **Használat**: ↔ gomb a színpaletta alsó sorában

### 1.15 Visszavonás / Ismétlés (Undo/Redo)
- **Állapot**: ✅
- **Fájlok**: `components/TextEditor.tsx` (lines 217–243, 822–824)
- **Leírás**: Custom history stack (50 bejegyzés, debounce 1000ms)
- **Javítás**: 2026-05-27 — Toolbar undo/redo a custom `handleUndo()`/`handleRedo()`-ra irányítva
- **Utolsó módosítás**: 2026-05-27

### 1.12 Képkezelés
- **Állapot**: ✅
- **Fájlok**: `components/TextEditor.tsx`, `components/TextEditorImageModal.tsx`, `components/TextEditorImageTools.tsx`
- **Leírás**: Kép beszúrása kurzorhoz, feltöltés fájlból, AI generálás, szerkesztés

### 1.13 Tartalomjegyzék
- **Állapot**: ✅
- **Fájlok**: `components/TextEditorTocModal.tsx`
- **Leírás**: Fejezetcímek keresése és TOC generálás

### 1.14 Keresés és csere
- **Állapot**: ✅
- **Fájlok**: `components/editor/SearchManager.ts`, `components/TextEditorSearch.tsx`
- **Leírás**: `executeSearch`, `executeReplace`, case-sensitive opció

---

## 2. LAYOUT ENGINE (EditorLayoutEngine.ts)

### 2.1 BlankFirstPage (üres első oldal)
- **Állapot**: ✅
- **Fájlok**: `components/editor/EditorLayoutEngine.ts`, `index.css`
- **Leírás**: `config.blankFirstPage=true` esetén `marginTop: cycleHeight` az első gyereken, ami egy teljes oldalnyi üres helyet hoz létre. Függ attól, hogy a CSS nem írja felül `!important`-val a marginTop-ot.
- **Javítás**: 2026-05-28 — CSS `!important` margin eltávolítva az összes gyerek elemről (h1/h2/h3/p/blockquote)
- **Függőségek**: A layout engine páginációs lépése után is érvényben marad

### 2.2 Oldaltördelés
- **Állapot**: ✅
- **Fájlok**: `components/editor/EditorLayoutEngine.ts`
- **Leírás**: Tartalom felosztása oldalakra, bináris kereséses karakterhasítás
- **Függőségek**: `contentEl` DOM elem méretei, `LayoutDimensions` paraméterek

### 2.3 Tükörmargók (Mirror Margins)
- **Állapot**: ✅
- **Fájlok**: `components/editor/EditorLayoutEngine.ts` (applyMirrorMargins), `index.css`
- **Leírás**: Páros-páratlan oldalak margóinak tükrözése. Minden gyerek elemen (`h1/h2/h3/p/blockquote`) beállítja a `marginLeft`/`marginRight` értékeket. 
- **Javítás**: 2026-05-28 — CSS `!important` eltávolítva a margin szabályokból, hogy a layout engine inline stílusai érvényesüljenek

### 2.4 Tipográfia (applyTypography)
- **Állapot**: ✅
- **Fájlok**: `components/editor/EditorLayoutEngine.ts`
- **Leírás**: Első bekezdés kihagyása az indentációból, figyelembe veszi a címsorokat, centrírozást, split elemeket
- **Javítás**: 2026-05-27 — `isFirst` index check hozzáadva
- **Utolsó módosítás**: 2026-05-27

### 2.5 Elválasztás (Hyphenation)
- **Állapot**: ✅
- **Fájlok**: `components/editor/EditorLayoutEngine.ts`

---

## 3. TÉMA ÉS MEGJELENÍTÉS (CSS & Theme)

### 3.1 Világos mód
- **Állapot**: ⚠️ (regresszió kivizsgálás alatt)
- **Fájlok**: `index.css` (lines 12–30)
- **CSS változók**: `--editor-bg: var(--ui-bg)`, `--editor-text-color: var(--ui-text)`
- **Ismert mellékhatások**: A CSS `!important` szabályok felülírhatják a providerSettings egyéni beállításait

### 3.2 Sötét mód
- **Állapot**: ⚠️ (regresszió kivizsgálás alatt)
- **Fájlok**: `index.css` (lines 82–89)
- **CSS változók**: `--editor-bg: #121212`, `--editor-text-color: #e0e0e0`
- **Ismert mellékhatások**: Ugyanaz, mint a világos módnál

### 3.3 Skin rendszer
- **Állapot**: ⚠️
- **Fájlok**: `index.css`
- **Leírás**: `.theme-{name}` osztályok, CSS változók felülírása
- **Ismert mellékhatások**: A `[class*='theme-']:not(.editor-content):not(.editor-content *)` szelektor kizárja az editor tartalmat a skin hatásából

---

## 4. LAPKÖZELI MEGJELENÍTÉS (renderedPages overlay)

### 4.1 Rétegzés
- **Állapot**: ✅ (aktuális állapot)
- **Fájlok**: `components/TextEditor.tsx` (lines 1304–1310)
- **Leírás**: 
  - Overlay: `position: absolute; inset-0; pointer-events: none; zIndex: 20`
  - Page konténer: `position: absolute; NINCS backgroundColor` (átlátszó)
  - ContentEditable: `position: relative; z-index: 10` + CSS `background-color: var(--editor-bg)`
- **Függőségek**: CSS `inherit` szabályok, `pointer-events: none`

### 4.2 Nagyítás (Zoom)
- **Állapot**: ✅
- **Fájlok**: `components/TextEditor.tsx`
- **Leírás**: CSS `transform: scale()` a parent div-en, `transformOrigin: top left`

---

## 5. BEÁLLÍTÁSOK

### 5.1 Editor beállítások (TextEditorSettings)
- **Állapot**: ✅
- **Fájlok**: `components/TextEditorSettings.tsx`, `components/RichTextInput.tsx`
- **Leírás**: Margók, papírméret, betűtípus, fejléc/lábléc, template-ek
- **Függőségek**: `config` objektum → `project.bookSettings`

### 5.2 Provider beállítások
- **Állapot**: ✅
- **Fájlok**: `types.ts` (ProviderSettings), `components/ModelManager.tsx`
- **Leírás**: API kulcsok, modellek, editor színek (`editorFontColor`, `editorBgColor`)

### 5.3 Projekt konfiguráció alapértelmezett merge
- **Állapot**: ✅
- **Fájlok**: `components/TextEditor.tsx` (line 78)
- **Leírás**: `const config = { ...DEFAULT_BOOK_SETTINGS, ...project.bookSettings } as BookConfiguration;`
- **Javítás**: 2026-05-27 — korábban `project.bookSettings || DEFAULT_BOOK_SETTINGS` volt, most proper spread merge
- **📌 Mellékhatás**: A merge prioritást ad a `project.bookSettings`-nek, a DEFAULT beállítások csak fallback-ként szolgálnak

---

## 6. AI INTEGRÁCIÓ

### 6.1 Szöveg generálás
- **Állapot**: ✅
- **Fájlok**: `services/ai/aiText.ts`, `services/ai/useTextEditorAI.ts`

### 6.2 Kép generálás
- **Állapot**: ✅
- **Fájlok**: `services/ai/aiImage.ts`, `components/TextEditorImageModal.tsx`

### 6.3 AI Javaslatok (Sidebar)
- **Állapot**: ✅
- **Fájlok**: `components/TextEditorSidebar.tsx`, `services/ai/aiWriterWorkflow.ts`

### 6.4 AI Konfiguráció
- **Állapot**: ✅
- **Fájlok**: `components/TextEditorAIConfig.tsx`

---

## 7. EXPORT / IMPORT MŰVELETEK

### 7.1 DOCX Export
- **Állapot**: ✅
- **Fájlok**: `services/fileService.ts`

### 7.2 PDF Export (MediaExport)
- **Állapot**: ✅
- **Fájlok**: `services/mediaExport.ts`

### 7.3 Text Export / Import
- **Állapot**: ✅
- **Fájlok**: `services/fileService.ts`, `components/TextEditor.tsx`

### 7.4 ZIP Export
- **Állapot**: ✅
- **Fájlok**: `server.ts` (API endpoint)

---

## 8. SPECIÁLIS MODULOK

### 8.1 Audiobook Creator
- **Állapot**: ✅
- **Fájlok**: `components/AudiobookCreator.tsx`, `services/audiobookUtils.ts`

### 8.2 BookBinder
- **Állapot**: ✅
- **Fájlok**: `components/BookBinder*.tsx`

### 8.3 MovieMaker
- **Állapot**: ✅
- **Fájlok**: `components/MovieMaker.tsx`

### 8.4 AIGenerator
- **Állapot**: ✅
- **Fájlok**: `components/AIGenerator.tsx`

### 8.5 CalendarBinder
- **Állapot**: ✅
- **Fájlok**: `components/CalendarBinderSettings.tsx`

---

## 9. SZOLGÁLTATÁSOK

### 9.1 FileService
- **Állapot**: ✅
- **Fájlok**: `services/fileService.ts`

### 9.2 LoggerService
- **Állapot**: ✅
- **Fájlok**: `services/loggerService.ts`

### 9.3 ExternalAPIs
- **Állapot**: ✅
- **Fájlok**: `services/externalAPIs.ts`

### 9.4 GeminiService
- **Állapot**: ✅
- **Fájlok**: `services/geminiService.ts`

---

## 10. BIZTONSÁGI RENDSZER

### 10.1 Kódváltoztatási Protokoll
- **Állapot**: ✅
- **Fájlok**: `.agent/skills/code_change_protocol/SKILL.md`
- **Leírás**: Kötelezően betartandó szabályok minden kódmódosításhoz. Betöltése: `use_skill("code_change_protocol")`
- **Használat**: Minden változtatás előtt be kell tölteni

### 10.2 Funkcionális Regiszter
- **Állapot**: ✅
- **Fájlok**: `FUNCTIONAL_REGISTRY.md`
- **Leírás**: Az összes funkció állapotának, függőségeinek és változásainak központi nyilvántartása
- **Használat**: Minden változtatás előtt elolvasandó, után frissítendő

### 10.3 Verifikációs Ellenőrzőlista
- **Állapot**: ✅
- **Fájlok**: `VERIFICATION_CHECKLIST.md`
- **Leírás**: Minden változtatás után végigveendő szimulációs teszt
- **Használat**: A változtatás hatáskörének megfelelő szekciók végigellenőrzése

---

## 11. VÁLTOZÁSOK ELŐZMÉNYE

| Dátum | Változtatás | Érintett funkciók | Mellékhatás | Hogyan oldottuk meg |
|-------|-------------|-------------------|-------------|---------------------|
| 2026-05-27 | `zIndex: 20` hozzáadva overlay-hez | guide lines ✅, header/footer ✅ | Kurzor eltűnt ❌ | Page div-ből eltávolítva a backgroundColor; CSS inherit szabályok visszaállítva |
| 2026-05-27 | `text-indent` eltávolítva p-ből | Enter indent ✅ | Nincs | — |
| 2026-05-27 | `showGuides: true` alapértelmezett | guide lines ✅ | Nincs | — |
| 2026-05-27 | Default merge `||` → `{...DEFAULT, ...project}` | konfiguráció ✅ | project.bookSettings elsőbbséget kap | Tudatos tervezés |
| 2026-05-27 | Toolbar undo/redo custom handler | undo/redo ✅ | Nincs | — |
| 2026-05-27 | `isFirst` check `applyTypography`-ban | első bekezdés indent ✅ | Nincs | — |
| 2026-05-27 | Biztonsági rendszer létrehozása (Registry + Skill + Checklist) | összes funkció ✅ | Nincs (dokumentáció) | — |
| 2026-05-28 | CSS `!important` eltávolítva a h1/h2/h3/blockquote margin-okról; `color: inherit !important` → `color: inherit` gyerek elemeken; foreColor `!important` inline stílust használ | Tükörmargók ✅, blankFirstPage ✅, foreColor ✅ | H1/H2/H3/H4/blockquote már követi a kötésmargót; blankFirstPage generálja az üres első oldalt; foreColor színezi a kijelölt szöveget | Root cause: CSS `!important` felülírta a layout engine inline margin/shift értékeit és a span style.color-t. 3 gyökér azonosítva és javítva. |
| 2026-05-28 | Teljes színrendszer átalakítás: backColor fix (`execCommand('hiliteColor')`), gradient, pattern, invert funkciók; 4-fülű színpaletta a toolbar-ban; `COLOR_PATTERNS` konstansok | foreColor ✅, backColor ✅, gradient ✅, pattern ✅, invert ✅ | foreColor már a teljes kijelölést színezi (nem csak pár betűt); új gradient/pattern/invert funkciók | foreColor: `surroundContents` → `execCommand('foreColor')`. backColor: `surroundContents` → `execCommand('hiliteColor')`. Gradient: CSS `linear-gradient` + `background-clip: text`. Pattern: karakterenkénti színezés TreeWalkerrel. Invert: RGB komplementer számítás. |
| 2026-08-13 | **Három szerkesztő-regresszió javítva** (1) Üres `<p><br></p>` kurzorhordozók törlésének letiltása, ha a dokumentumban van valódi tartalom — az Enter után létrejövő üres bekezdés így már nem tűnik el. (2) Neon SVG kurzor (`M4 3h8M8 3v18M4 21h8` → vízszintes "I" betű) cseréje valódi függőleges I-beam-re (`M7 2v20M9 2v20`), ugyanaz a narancs/kék glória megmaradt. (3) Tükörmargó guide-vonalak mostantól per-page pozíciókat követnek (`isEvenPage` alapján) és a contentEditable padding `max(symAvg, mL, mR)`, így a szöveg mindig a margók között marad. | Editor mag 1.1 ✅, 1.2 ✅, 1.4 ✅, Tükörmargók 2.3 ✅ | Nincs új mellékhatás | (1) `EditorLayoutEngine.ts` `isEmptyElement` blokkba `hasRealContent` check; (2) `index.css` mindkét neon kurzor URL lecserélve base64 I-beam-re; (3) `TextEditor.tsx` contentEditable padding `Math.max(...)` + `renderedPages` textLeft/textRight per-page váltás. |
| 2026-08-13 | **Üres oldal regresszió korrigálva** Az előző `hasRealContent` check túl agresszív volt: új projekt esetén (ahol a tartalom csak `<p><br></p>`) a placeholder is törlődött → a contentEditable üres lett, a böngésző a kurzort (0,0) pozícióba tette (felső margó fölé), és a `blankFirstPage` opciónak nem volt első gyereke, amire alkalmazhatta volna a marginTop-ot. Javítás: `isTrulyEmpty` figyelembe veszi a `<br>`-t is (a placeholder NEM tekinthető szemétnek), és safety net állítja vissza a `<p><br></p>`-t, ha minden gyerek üres volt. | Editor mag 1.1 ✅ (cursor inside margins on new project), Tükörmargók 2.3 ✅ | Nincs | `EditorLayoutEngine.ts` 3. lépés: `isEmptyElement` → `isTrulyEmpty` (kihagyja a `<br>`-es elemeket), `if(!hasRealContent)` check eltávolítva, safety net hozzáadva (`if children.length===0 → <p><br></p>`). |
| 2026-08-13 | **Tükörmargó fejléc-doboz pozíció javítva** A fejléc overlay doboza szimmetrikus (centered) pozícióban volt (`left = symmetricPad`), míg a szövegtörzs oldalanként eltolódik. Az „outer" igazítású oldalszám a doboz szélénél ült (pageW − symmetricPad), nem a szövegtörzs tényleges külső sarkánál (pageW − mR) → a páratlan oldalon a felhasználó számára „rossz irányúnak" tűnt az elmozdulás, mert a recto jobb külső sarka és a doboz jobb széle közötti 2-3 px eltérés miatt a fejléc nem simult a tartalomhoz. Javítás: a fejléc doboz `left` értéke most a text-body tényleges bal szélét követi (`mirror && even ? mL : mL+g`), így a flex-end-del igazított „outer" oldalszám pontosan a rectón a pageW − mR, a flex-start-tal igazított „outer" pedig a versón az mL sarokra kerül. | Tükörmargók 2.3 ✅, Editor fejléc overlay ✅ | Lábléc overlay szándékosan nem változott (középre igazított maradt) | `TextEditor.tsx` `renderedPages` fejléc-div `left` értéke: `config.mirrorMargins ? (dims.mLeft + dims.gutter + dims.mRight) / 2 : (...)` → `config.mirrorMargins ? (isEvenPage ? dims.mLeft : (dims.mLeft + dims.gutter)) : (...)` |

| 2026-08-31 | **EditorLayoutEngine.ts hibás fájl helyreállítva (808 vs 816 sor)** A working copy hibásan volt trunkálva (hiányzó `export` az `executeLayout`-on, törölt `applyMirrorMargins`/`applyTypography`/`TOL`/paginációs lépések, duplikált blokkok) -> a committed HEAD (816 sor) állt helyre; a 2026-08-13 `isTrulyEmpty` + safety net javítás azóta ismét rákerült. | Editor mag 1.1 ✅, Tükörmargók 2.3 ✅ | Nincs | `git show HEAD:components/editor/EditorLayoutEngine.ts` + `isTrulyEmpty` blokk újraalkalmazva; tsc: 0 hiba a fájlon; szerver 3055:200 OK.

