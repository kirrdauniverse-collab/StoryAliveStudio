# Verifikációs Ellenőrzőlista (Verification Checklist)

Minden kódváltoztatás után ezt a listát kell végigvennem gondolatban (szimulációs teszt). Nem valódi futtatás, hanem a kód logikai konzisztenciájának ellenőrzése.

## Használat

1. Nyisd meg a checklist-et
2. Azonosítsd, melyik funkciócsoportokat érinti a változtatás
3. Végigmindegyiken a releváns tételeket
4. Minden tételnél gondolatban ellenőrizd: "Ez továbbra is működni fog a változtatás után?"
5. Ha bármelyik tételnél bizonytalan vagy, olvasd el az érintett kódot

---

## A. SZERKESZTŐ ALAPMŰVELETEK

- [ ] Szöveg beírása: a contentEditable fókuszálható és a billentyűzet bevitel működik
- [ ] Kurzor: kattintás után megjelenik a villogó kurzor
- [ ] Enter: új bekezdést hoz létre, nincs automatikus indentáció
- [ ] Backspace: törli a karaktert, összevonja a bekezdéseket
- [ ] Delete: előre töröl
- [ ] Kijelölés: egérrel és Shift+nyilakkal működik
- [ ] Ctrl+Z / Ctrl+Y: a custom history stack használatával működik
- [ ] Paste: a `cleanPasteHtml` tisztítja a HTML-t, a szöveg beszúródik

## B. FORMATTÁLÁS

- [ ] Félkövér (Ctrl+B): `document.execCommand('bold')` működik
- [ ] Dőlt (Ctrl+I): `document.execCommand('italic')` működik
- [ ] Aláhúzott (Ctrl+U): `document.execCommand('underline')` működik
- [ ] Betűtípus: `exec('fontName', value)` módosítja a fontot
- [ ] Betűméret: `exec('fontSize', value)` hozza létre a span-t a megfelelő mérettel
- [ ] Sorköz: `exec('lineHeight', value)` beállítja a bekezdések lineHeight-ját
- [ ] Igazítás: bal, közép, jobb, sorkizárt mind működik
- [ ] Szövegszín: `exec('foreColor', value)` alkalmazza a színt
- [ ] Format block: heading (h1-h3), paragraph, blockquote átváltás működik

## C. LAYOUT ENGINE

- [ ] Oldaltördelés: a bináris keresés pontosan vágja a szöveget az oldalhatároknál
- [ ] Tükörmargók: páros oldalak margói tükröződnek
- [ ] Tipográfia: első bekezdés nincs indentálva, címsorok/centrált elemek nincsenek indentálva
- [ ] Elválasztás: ha be van kapcsolva, a CSS hyphens szabály érvényesül
- [ ] Képek: maxWidth=maxHeight=100%, nem lógnak ki az oldalról
- [ ] Üres bekezdések: `<br>` szinten normálva, nem hagynak nagy lyukakat

## D. MEGJELENÍTÉS ÉS RÉTEGZÉS

- [ ] Segédvonalak: `config.showGuides` hatására megjelennek a vörös/kék vonalak
- [ ] Fejléc: `config.headerText` tartalma látszik minden oldalon
- [ ] Lábléc: `config.footerText` tartalma látszik minden oldalon
- [ ] Oldalszám: a `formatPageNumber` által formázott szám látszik
- [ ] Papír háttér: a `--editor-bg` szín jelenik meg a szerkesztő területen
- [ ] Szöveg szín: a `--editor-text-color` vagy `providerSettings.editorFontColor` érvényesül
- [ ] Kurzor szín: `caret-color: #4f46e5` (világos) / `#818cf8` (sötét)
- [ ] Zoom: a `transform: scale()` torzítás nélkül nagyít/kicsinyít
- [ ] Görgetés: a `visibleRange` hatékonyan kezeli a nagy dokumentumokat

## E. TÉMA VÁLTÁS

- [ ] Világos mód: `--editor-bg: #ffffff`, `--editor-text-color: #111111`
- [ ] Sötét mód: `--editor-bg: #121212`, `--editor-text-color: #e0e0e0`
- [ ] Váltás: `.dark` osztály hozzáadása/eltávolítása frissíti az összes CSS változót
- [ ] Skin rendszer: `.theme-{name}` osztályok felülírják a megfelelő változókat
- [ ] Editor színek a skin hatása alól ki vannak zárva (`not(.editor-content)` szelektor)
- [ ] ProviderSettings: `editorFontColor` és `editorBgColor` érvényesül (ha nincs `!important` CSS felülírás)

## F. BEÁLLÍTÁSOK

- [ ] Margók: `marginTopMm`, `marginBottomMm`, `marginLeftMm`, `marginRightMm` módosítása újrastrukturálja a layout-ot
- [ ] Papírméret: a méretváltás (A4, A5, Letter, Custom) frissíti a `dims`-t
- [ ] Betűtípus/méret/sorköz: a beállítások frissítik a konfigurációt és triggerLayout
- [ ] Fejléc/Lábléc: a `RichTextInput` tartalma megjelenik az overlay-en
- [ ] Template-ek: a template kiválasztása betölti a megfelelő alapértelmezetteket
- [ ] Alapértelmezett merge: `{ ...DEFAULT_BOOK_SETTINGS, ...project.bookSettings }` helyesen egyesíti a beállításokat

## G. AI FUNKCIÓK

- [ ] Szöveg javítás: `AIFixSuggestion` létrehozása és alkalmazása
- [ ] Kép generálás: prompt küldése, kép fogadása, beszúrás a kurzorhoz
- [ ] AI Javaslatok (Sidebar): javaslatok listázása, elfogadás/elutasítás görgetéssel
- [ ] AI Konfiguráció: API kulcsok mentése/olvasása, modellek listázása
- [ ] Megszakítás: a stop gomb leállítja a folyamatban lévő AI kérést
- [ ] Loading állapot: a `loading` és `progress` változók helyesen jelzik a státuszt

## H. EXPORT / IMPORT

- [ ] DOCX export: `exportToDocx` létrehozza a dokumentumot
- [ ] PDF export: `generateFullBookPDF` működik
- [ ] Text export: `exportToTextFile` letölti a fájlt
- [ ] Import: `importFile` feldolgozza a .json/.story/.docx fájlokat
- [ ] ZIP export: `/api/export-zip` letölti a projekt archívumot

## I. KERESÉS ÉS CSERE

- [ ] Keresés: `executeSearch` kiemeli a találatokat
- [ ] Csere: `executeReplace` végrehajtja a cserét
- [ ] Csere összes: `executeReplace` all=true módban az összes előfordulást cseréli
- [ ] Kiemelés törlés: `clearSearchHighlights` eltávolítja a mark jelzőket

## J. SPECIÁLIS MODULOK

- [ ] Audiobook Creator: a lépések (settings, review, player) működnek
- [ ] BookBinder: borító, belső, előnézet működik
- [ ] CalendarBinder: a naptár beállítások érvényesülnek
- [ ] MovieMaker: a jelenetek és export működik
- [ ] AIGenerator: a generálási folyamat működik

## K. HIBA KEZELÉS

- [ ] ErrorBoundary: elkapja a React hibákat
- [ ] Toast: `showToast` megjeleníti az üzeneteket
- [ ] Logger: `loggerService` naplózza a hibákat
- [ ] Graceful shutdown: AI kérések megszakítása komponens unmount esetén
- [ ] Üres dokumentum: a szerkesztő megjelenik üres content-tel is

## L. MELLÉKHATÁS SPECIFIKUS ELLENŐRZÉSEK

*Ezt a szekciót minden változtatás után specifikusan ki kell tölteni.*

### Milyen funkciókat érintett a változtatás?
- Tükörmargók (2.3) — `!important` margin eltávolítva h1/h2/h3/blockquote/p-ből
- BlankFirstPage (2.1) — `!important` margin eltávolítva, így az engine beállíthatja a marginTop-ot
- foreColor (1.10) — `!important` inline style span-en; `!important` eltávolítva a CSS `color: inherit`-ből
- Betűtípus/méret (1.8) — nincs változás, de érintetlen
- Visszavonás (1.11) — nincs változás
- Theme (3.1-3.3) — nincs változás, de a providerSettings színek már nem lesznek felülírva

### Milyen fájlok változtak?
- `index.css` — margin `!important` eltávolítva h1/h2/h3/blockquote/p-ből; `color: inherit !important` → `color: inherit` két helyen
- `components/TextEditor.tsx` — foreColor span `setProperty('color', value, 'important')` használ

### Milyen mellékhatásokat ellenőriztél?
- [x] Ellenőrizve: más funkciók továbbra is használják a módosított kódot
- [x] Ellenőrizve: import/export útvonalak helyesek
- [x] Ellenőrizve: típusdefiníciók konzisztensek
- [x] Ellenőrizve: CSS szelektor specifikusság és `!important` nem okoz váratlan felülírást
- [x] Ellenőrizve: React dependency array-ek teljesek
- [x] Ellenőrizve: nincs eltörött hivatkozás vagy hiányzó export

### Talált mellékhatások:
- A h1/h2/h3 margin-ok mostantól a layout engine által számított inline stílusokkal is felülírhatóak, mivel a CSS `!important` eltávolításra került. A layout engine nem állít be alapértelmezett top/bottom margin-okat, így a CSS-ben megadott (nem `!important`) margin-ok érvényben maradnak.
- A `color: inherit` már nem `!important`, így a providerSettings (`editorFontColor`) és a foreColor inline stílusok felülírhatják. Az alapértelmezett szín továbbra is a `.editor-content { color: var(--editor-text-color) !important; }`-ből öröklődik, mivel a gyerek elemek `color: inherit`-et kapnak (csak `!important` nélkül).

## M. PROTOKOLL BETARTÁSÁNAK ELLENŐRZÉSE

- [ ] Elolvastad a `FUNCTIONAL_REGISTRY.md`-t a módosítás előtt?
- [ ] Betöltötted a skill-t (`use_skill("code_change_protocol")`)?
- [ ] Kértél jóváhagyást a tervre?
- [ ] Csak a jóváhagyott változtatásokat hajtottad végre?
- [ ] Frissítetted a regisztert a változtatás után?
- [ ] Végigvetted ezt a checklist-et?
- [ ] Jelentetted az eredményt a felhasználónak?
