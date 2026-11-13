# MODOSÍTÁSI NAPLÓ (recovery dokumentum)


Utolsó frissítés: 2026-11-13 — M14 IMPORT/EXPORT-BOVÍTÉS + 5 ELŐÍRT ÉLŐ TESZT + 2 ÚJ HIBAJAVÍTÁS + POLLINATIONS-PROXY (részletesen: worklog.md, Task M14; commit 83ca884): a felhasználó szabad kezet adott a M13-as audit javaslatainak kivitelezésére, követelményekkel (megbízhatóság, WYSIWYG-hűség hibás formázásnál is, régi .story + doc/docx/odt/rtf/txt kötelező, pdf/epub/wps előny, nyomdai PDF + EPUB mentés, borító-export BMP/PNG/JPG részenként és kiterítve, majd ELŐÍRT újratesztelés gépeléssel/képpel/színnel/AI-utasítással/attribútumokkal/borítóval). Előtte teljes mentés: backup/m14-elott-v0.35 (tarball + projektmásolat + helyi és TÁVOLI GitHub ág). ÚJ: (M14a) RTF richtext-olvasó + ODT + EPUB + régi .doc/.wps/.dot 3 szintű stratégia (mágia-bájtok → szerveroldali LibreOffice /api/convert-doc → heurisztikus UTF-16LE), services/import/ 4 új modul, import-warnings toast + try/catch (korábban kezelatlen kivétel!); (M14b) i18n +14 kulcs/nyelv; (M14c) borító-export PNG + 12 gombos UI (BMP/PNG/JPG × kiterített/előlap/hátlap/gerinc, DPI 150/300/600) — élőben 600 DPI: kiterített BMP 105,9 MB / PNG 31,9 MB / JPG 3,7 MB; (M14d) PDF-képtömörítés: PNG/JPEG választó + minőség-csúszka, élőben PNG-PDF 7,03 MB vs JPEG-PDF 194 KB (36× kisebb, tördelés azonos); (M14e) kereszt-csomópontos keresés (oldaltörésnél kettévágott szavak megtalálhatók/cserélhetők); (M14f) POLLINATIONS-PROXY: élőben talált 403 gyökérok — a Pollinations 2026-os Turnstile-szabálya a BÖNGÉSZŐS kérésektől (Origin fejléc!) tokent követel, szerveroldaliról nem; új /api/pollinations-proxy + callPollinations proxy-először stratégia (statikus telepítésnél közvetlen fallback); az ingyenes modell-lista a valósághoz igazítva (csak openai-fast/GPT-OSS-20B él; mistral/llama registry-bejegyzések törölve, legacy modellnév-térkép a régi beállításokhoz). ÚJ HIBÁK ÉLŐBEN: (H6) RTF \uN hexa-fallback szivárgás (LibreOffice "\u243\'f3" alak — a hexa számjegyek szövegként szivárogtak: "Króf3m"!) — javítva + RTF-3b regressziós teszt; (H7) DraggableText ResizeObserver TypeError (lecsatlakozás után containerRef.current!-en getBoundingClientRect → a fő szál RAF-lánca akadt) — lokális elem + isConnected-check. AZ 5 ELŐÍRT ÉLŐ TESZT MIND SIKERES: T1 régi 12,6 MB .story (K/SZ/O azonnal 18870/2777/16; belív 16=16; tartalom-megtartás → statisztika azonnal); T2 mind a 7 formátum élőben (docx/odt/rtf/doc LibreOffice-út/wps/txt/epub + hamis-rtf fallback, LibreOffice-szal generált tesztfájlokkal); T3 gépelés hibás tartalommal (56 lágy kötőjel szabályos szótaghatárokon a hosszú szavakon, félkövér/dőlt/piros, kép data-URL, AI-utasítás span audio, borítótervezés; a HIBÁS formázás NEM blokkolja a belívet); T4 AI valós API-val (Pollinations proxyn át élő lírai szöveg); T5 nyomdai PDF 108,7 MB (nagy könyv) + JPEG-PDF 194 KB + EPUB 4,86 MB + 12 borító-export 600 DPI. VERIFIKÁCIÓ: tsc 0; bun test 53/53 (136 assert); build OK; 0 konzolhiba. Higiénia: 8 tesztprojekt törölve; a valódi könyv a felhasználó frissebb .story-pillanatfelvételére frissült (lastModified egyezik a feltöltött fájléval — NINCS adatvesztés).

Utolsó frissítés: 2026-11-13 — M13 ÉLŐ MODUL-TESZT A VALÓDI KÖNYVVEL + 4 HIBAJAVÍTÁS (részletesen: worklog.md, Task M13): a felhasználó megbízása a „Króm és Kéj" story fájlos, aprólékos élő tesztelése (szerkesztő/belív/mentés), a hibák feltárása és javítása volt; előtte teljes mentés: tarball + projektmásolat + helyi és TÁVOLI GitHub ág backup/pre-teszt-javitasok-v_0.34-9273e74-* (2 generáció). A könyvet ÚJ ID-jú másolattal teszteltük (eredeti érintetlen): 12,6 MB .story (4,96 MB HTML: 2 base64 kép 4,62 MB + 2871 színező span + 19 118 karakter szöveg). Működik (élőben mérve): betöltés + K/SZ/O azonnal (18870/2777/16); TOC 10 bejegyzés; elválasztás 100%-nál 2209 lágy kötőjel + élő újraelválasztás gépelés közben; autosave → IndexedDB + szerver (a hyphenationForce új mezővel); újratöltés + tartalom-megtartás → statisztika azonnal; mentési hibajelvény fel/le; belív-előnézet „1 – 2 / 16 Oldal" lapozással, fotó mód indul; „Egyszerű PDF" valós letöltés 16 oldal A5 — oldal-azonosság szerkesztő=belív=PDF=16 (WYSIWYG); bun test 36/36, tsc 0. NÉGY HIBA JAVÍTVA: (H1) első látogatáskor az üdvözlő varázsló letakarta az indítóablakot (azonos z-[300] réteg, a varázsló később jön a DOM-ban) — a „Projekt folytatása (.story)" gomb kattinthatatlan volt; most a modal z-[400] rétege mindig a varázsló fölött van. (H2) a keresés NEM TALÁLT lágy kötőjeles szavakra (a DOM-ban „zümmög­tek" alakban élő szavakra a tiszta „zümmögtek" keresés 0 találat) — az executeSearch nyers szöveget hasonlított és csomópontonként csak az első találatig ment; most vezérlőkarakter-mentesített másolaton egyeztet indextérképpel (a kiemelés a valós szöveget fogja át, a tördelés érintetlen) és csomópontonként az összes előfordulást jelöli. (H3) .story import után az első Ctrl+Z KIÜRÍTETTE a szerkesztőt (K:1/O:1, 0 karakter) — a kiürült állapot 2 mp-en belül AUTOMENTÉSRE került, a szerveroldali másolat 11 karakterre ürült (élőben mérve); gyökérok: az importált tartalom sosem került be az undo-history-ba, a history[0] a betöltés előtti üres állapot maradt; most a projektcsere (import / tartalom-megtartás) után a history alapvonala az ÚJ tartalom — élőben: Ctrl+Z → a teljes könyv sértetlen (18870/16 oldal), második Ctrl+Z az alapvonalon megáll, Ctrl+Y visszahozza a gépelt szöveget. (H4) i18n: a BELSŐ panel nyers kulcsokat mutatott (bookbinder.interior.paperColor.offwhite/papyrus/night, paperType.*) és a de/fr 84 kulccsal maradt le; most 11 új papír-kulcs + 84 lemaradt + 3 fr-kulcs = mind a 4 nyelv 977 kulcs, TÖKÉLETES PARITÁS; a papír gombjai helyesen cimkézettek. JAVASLAT (elfogadásra vár, bővítés előzetes egyeztetéssel): a 102 MB-os „Egyszerű PDF" méretét JPEG-tömörítéssel/DPI-vezérléssel csökkenteni; a cdn.tailwindcss.com futásidejű betöltés eltávolítása; oldaltörésnél kettévágott szavak keresési támogatása. Takarítás a checklist szerint: a munkamenet üres tesztprojektjei törölve; az eredeti könyv ÉRINTETLENÜL.

Utolsó frissítés: 2026-11-13 — M12 STATISZTIKA-VISSZAÁLLÍTÁS + KÉNYSZERÍTETT SZÓELVÁLASZTÁS + NBSP-BLOB-GYÓGYÍTÁS (részletesen: worklog.md, Task M12): a felhasználó három jelzése; előtte teljes mentés: tarball + projektmásolat + helyi és TÁVOLI GitHub ág backup/m11-pre-m12-v0.32-0fa6339-20261113-062819. (1) „Újraindítás után, a tartalom megtartását választva, nem számolja a karaktereket, szavakat… amíg nincs változtatás" — gyökérok (élő mérés): az innerText visibility:hidden elemen ÜRES string; az M3-as beginContentSwap() elrejtette a flow-t, és az init-effekt UTÁNA olvasta a statsot. Javítás: robusztus refreshStats() (rejtett flow szinkron láthatósága mérés idejére + a vezérlőkarakterek U+00AD/U+2060 kiszűrése), minden stats-író helyen (init, külső tartalom-szinkron, undo/redo — ezek eddig nem is frissültek! —, gépelés, kép, AI-utasítás). Éles: újratöltés+tartalom-megtartás → K: 18871/SZ: 2777/O: 16 AZONNAL (előtte 0/0). (2) „A szavak elválasztása most se az igazi, kihagy néhány szót, kellene egy csúszka a kényszerített szóelválasztásra… a szabályok betartásával" — ÚJ components/editor/hungarianHyphenation.ts: magyar szótagoló motor (AkH 174–179: magánhangzó-szótagok, utolsó-egység-szabály, digráf/trigráf-védelem; kétértelmű/kettőzendő pontok KIHAGYVA: vá-szon/hosz-szú típus, cc/ssz/nny kettőzések), a szabályos töréspontokba lágy kötőjel (U+00AD) — a böngésző szótárával EGYÜTT használja (unió), szó-elemhatárokon ÁTNYÚLÓ szavakra is (blokkonként összefűzött szövegen számol). Csúszka: hyphenationForce 0–100 („Kényszerített szóelválasztás", i18n 4 nyelven; 1–33/34–66/67–100 sávok = minWord 7/6/5 + minBefore/minAfter; 0 = kikapcsolva). Bekötve az executeLayout 2b lépésébe MINDEN mélységi mérés ELŐTT; mind a 4 dims-készítő átviszi (TextEditor, BookBinderPreview, mediaExport print-út, appleBooksExport) → WYSIWYG marad; a régi 7e végső U+00AD-tisztítás TÖRÖLVE (kiürítette volna a lágy kötőjeleket); exportok/találatok tisztítása: cleanContentForExport + stripHtml (TTS/AI/txt) szűri az U+00AD-ot, a PDF-út valódi kötőjelre cseréli. Éles: 100%-nál 2212 lágy kötőjel, minden hasítás szabályos szótaghatár (szellő|zó|ven|ti|lá|to|rok, fosz|fo|resz|ká|ló), a K/SZ számláló érintetlen (szűri), gépelés kötőjeles szó közepén pontos (ma|ga|bizX|tos, determinisztikus re-injektálás). (3) „Több helyen feleslegesen kezd új sort… pedig bőven lenne hely" — gyökérok (élő nyomozás a valódi könyvön): a SZÍNEZŐ a szóközöket &nbsp;-ként írja, a színezett szakaszokban MINDEN szóköz törhetetlen lett — 88 szavas/573 karakteres ÖSSZERAGASZTOTT BLOB a könyvben → 210–320px-es rések. Javítás: normalizeWordGlueNbsp az executeLayout-ban: a 3+ szavas futamok ragasztó NBSP-eit szóközzé alakítja (az M8 U+2060-tal védett párbeszéd-ragasztás és az 1–2 szavas szándékos ragasztások érintetlenek; hosszmegtartó → kurzor-stabil; idempotens, a tartalomba is beég). Éles: a blob ELTŰNT (futamok 94→80, mind 2 szavas, totalNbsp 292→136). Első unit-tesztcsomag a motorra: tests/hungarianHyphenation.test.ts (28 teszt/33 assert) — összesen 36/36 teszt zöld; tsc 0; 0 konzolhiba; a belív-előnézet hibátlan; oldalak: 16 stabil; a valódi könyv (loaded-*.json, 4,9 MB) ÉRINTETLENÜL (tesztelés új ID-jű másolattal).
Utolsó frissítés: 2026-11-13 — M11 STORY BIBLE KÖZPONTOSÍTÁS + TEXTEDITOR-BONTÁS 1. LÉPÉS (részletesen: worklog.md, Task M11): a felhasználó az M10 után javasolt három irányból kettőt rendelt el („Mindkettő, a CLI most hagyd!" — a CI/pipeline kimaradt); előtte teljes mentés: GitHub backup/m10-pre-m11-v0.31-c257056-20261112-200314 ág (tarball + projektmásolat). (1) ÚJ services/storyBibleService.ts — buildStoryBibleContext(): tömört szöveg-kontextus a projekt Story Bible-jából (karakterek főszereplő-jelöléssel és vizuális leírással, helyszínek, cselekménypontok, világ-megjegyzések; üres bible → üres string). A kontextus mostantól benne van: a GameCreator elemzés-/küldetés-/tárgy-promptjaiban ÉS a buildAugmentedInstruction-ben (játékkód + társasjáték-szabály), a ComicCreator képregény-forgatókönyv-utasításában, az AudiobookCreator karakterfelismerés-promptjában (+ régi „Elemzd"→„Elemezd" elírási javítás) — a modulok a közös karakter-/helyszín-világot használják; a MovieMaker eleve analyzeStoryForBible(project.content, project.storyBible) úton bővíti a bibliát, az AI Író modul pedig a bibliát szerkeszti (forrás). (2) TextEditor-bontás első lépése: a kurzor-kontextus gépezet (StoryContextPosition, STORY_SENTENCE_START, rangeToInnerTextOffset, getCaretTextOffset, extractStoryContext — tiszta DOM/szöveg-függvények) a components/editor/utils/storyContextUtils.ts-ba költözött byte-ra azonos kóddal → TextEditor.tsx 4605→4503 sor; a bontás mintája és utils-helye ezzel készen áll a következő lépésekhez (image-utils, history-hook, selection-hook). Verifikáció: tsc 0; bun test 8/8 zöld (42 assert); build OK. Mindkét M10-es mechanizmus (perzisztencia, funkcionális updateProject) változatlanul működik.


Utolsó frissítés: 2026-11-13 — M10 MODULVÁLTÁS-ADATMEGŐRZÉS + FUNKCIONÁLIS updateProject + MENTÉS-JELZÉS + TESZT-ALAP (részletesen: worklog.md, Task M10; az M9-es e-könyv-tisztításról — stripLayoutArtifactsForEbook, Apple EPUB toc.ncx/UUID, PDF-geometria csak 'print' módban, „Formázottként megjelölés" pipa — szintén a worklog.md M9 szakasza számol be): a felhasználó szabad kezet adott („amit úgy gondolod, hogy hasznos lenne a fejlesztésben, végezd el kódolási szinten… feltétlenül készíts előtte egy biztonsági másolatot!") a négy külső modell-audit (Mistral/Grok/ChatGPT/Claude) konszenzusa alapján; előtte TELJES mentés: backups tarball + projektmásolat + helyi és TÁVOLI GitHub ág backup/m9-pre-m10-v0.30-bfba8eb-20261112-193925 (újrafelhasználható szkript: scripts/backup_sa.sh <cimke>). (1) A 4 alkotói modul lokális useState-adatai eddig modulváltásnál/újratöltésnél ELVESZTEK — mostantól a projektbe perzisztálódnak (játék: elemzés/karakterek/küldetések/tárgyak/nehezseg; képregény: karakterfelismerés/hangulatelemzés/buborékstílusok/panel-elrendezés; film: kamera-zene meta/forgatókönyv-formátum/tempó-elemzés/auto-stílus/képarány/felvételtípus; hangoskönyv: AI Stúdió eredményei — karakterek, bekezdés-elemzések, fejezetek, zenei javaslatok, előkészített szöveg + a kézi szöveg-felülírás); a típusok a types.ts-be költöztek (Audio*/Comic*/Movie*/Game* előtaggal, import-aliasokkal — a komponens-kód változatlan), a useState-ek a projektből inicializálódnak. Éles e2e: nehézség „Extrém" a Játéksufniban túlélt egy Szerkesztő-oda-vissza váltást, a szerveroldali project JSON-ban gameState.difficulty="EXTREME" mind az 5 új mezővel. (2) Az App updateProject mostantól funkcionális formát is elfogad (ProjectUpdate típus); a 4 modul szinkron-effektje és a MovieMaker storyBible-hívása funkcionálisan ír — a párhuzamos/async AI-befejezések nem írhatnak felül frissebb projekt-állapotot elavult pillanatképből (stale-closure), a régi hívásmód kompatibilis maradt. (3) Az autosave szerver-mentés csendes .catch(() => {}) hibája látható jobb-alsó piros jelvényre váltott (i18n 4 nyelven: app.serverSaveError + hint), sikeres mentésnél automatikusan eltűnik. (4) Első valódi tesztcsomag (mind a 4 audit #1 hiányossága): package.json "test": "bun test"; tests/ebookExport.test.ts — bun natív futtató + jsdom-injektálás, a saveFile elkapott Blob-ján 8 teszt/42 assert az EPUB/FB2 strukturális regressziókra (mimetype első-bejegyzés STORE, toc.ncx + közös érvényes UUID, OPF manifest/spine, manifest-href integritás, M9 motor-nyom-tisztítás + !important formázás megmarad, szimmetrikus EPUB CSS-margó, FB2 BOM-mentesség), MIND ZÖLD; a tsconfig a tests/-et kizárja; az EditorTestHarness a components/-ből scripts/editor_test/-be költözött (fs/child_process a bundle-útvonalon = build-kockázat megszűnt). Higiénia: 2 üres tesztprojekt törölve, ai_config + default-project gitből visszaállítva, a felhasználó valódi könyve (loaded-*.json, 4,9 MB) ÉRINTETLENÜL commitolva. tsc 0; build OK; 0 konzolhiba.


Utolsó frissítés: 2026-11-12 — M8 ELVÁLASZTÁSI LIMIT + PÁRBESZÉD-GONDOLATJEL VÉDELEM (részletesen: worklog.md, Task M8): a felhasználó két jelzése a szerkesztőben — előbb BIZTONSÁGI MENTÉS készült (teljes tarball backups/…, projektfájlok másolat, git tag + TÁVOLI GitHub ág backup/m7-v0.28-56bdeb1). (1) „nem választja el a szavait, pedig biztonságban el lehetne — hiába húzom a csúszkát, hétköznapi szavak": a csúszka (Intelligens sortörés = lineBreakStrictness) NEM az elválasztás erőssége; a szóelválasztást a hyphenation jelölőnégyzet (lang="hu" + hyphens:auto) és a hyphenate-limit-chars LIMIT adja. Élő mérés a valódi könyv 60 leggyakoribb hosszú szaván: a beállított '5 3 2' (min. 3 betű a kötőjel előtt) a böngésző-alapértelmezésnél szigorúbb — „mosollyal", „mélyebbre" egyetlen töréspontja is kiesett; '5 2 2'-vel mind a 60 elválasztható és 49%-kal több elválasztott sor jött (1634 vs 1097 / 5366). Javítás: hyphenateLimitChars '5 3 2' → '5 2 2' (EditorLayoutEngine). (2) „a párbeszédhez használt hosszú kötőjel furcsán van elhelyezve: a sor elején az utolsó szó, a teljes további sor üres, a legvégén a párbeszéd kezdetét jelző kötőjel, majd új sorban a párbeszéd": a könyv párbeszédjele – (U+2013); a böngésző (UAX #14 B2) a kötőjel UTÁN törést enged, sorkizárt szövegnél a sor „szó …… –"-ra nyúlik. CSS-ből nem megoldható (élőben tesztelve: NBSP után a Chromium is tör; text-wrap: pretty/balance nem segít); a működő ragasztás a „– " → „–\u2060\u00A0" pár (WORD JOINER a kötőjel után + NBSP mint látható szóköz) — a sorvégű kötőjel 9 → 1 (az egyetlen maradék a forrásszöveg szóköz-nélküli esete). Beépítés: stripDialogueDashGlue + applyDialogueDashGlue az executeLayout-ban (minden tördelés elején visszavonás, a split-merge után, a mélységi mérések ELŐTT injektálás; a 7e végső takarítás csak \u00AD-ot szűr). Biztonság: determinisztikus és idempotens (kurzor-offsetek konzisztensek), characterData-mutáció nem indít tördelést (nincs loop), a belív/PDF-klónok a ragasztást öröklik (cloneNode → WYSIWYG), a html2canvas a U+2060-át 0 tintával rajzolja (mérve: 17009=17009 tintapixel), oldalvágásnál a findWordBoundary az NBSP-t nem tekinti töréspontnak, a Keresés/EPUB-FB2/TOC-címkék a \u2060-ot kiszűrik (SearchManager 4 hely, ebookExport 3 hely, collectHeadingPages). Verifikáció (élő böngésző, éles dist-build, a valódi könyvvel új ID-val betöltve — a felhasználó fájlja byte-ra azonos maradt): ragasztás 79 pár a DOM-ban; teljes könyvön 238 sorból sorvégi kötőjel 0 (a tünet megszűnt), 91 sor elválasztva; 110 elem 0 margósértés, 16 oldal; fotó-módú belív hibátlan; keresés a ragasztott kifejezésre talál; tsc 0; 0 konzolhiba.


Utolsó frissítés: 2026-11-12 — M7 EXPORT-HIBÁK (részletesen: worklog.md, Task M7): a felhasználó négy jelzése: (1) „a PDF mentésben a szó elválasztások hibásak — kötőjel nélkül viszi ki a szavat a margóig, a következő sor elején pedig egy karakternyi hézag után folytatja" — élő reprodukcióval bizonyított gyökéoka: a html2canvas a CSS `hyphens:auto` FESTÉSI szintű kötőjelét nem tudja megrajzolni (nincs benne a szövegtartalomban), a fantom-szélessége pedig elcsúsztatja a következő sort; javítás: a tördelt, élő wrapperből kiolvassuk a böngésző tényleges elválasztási pontjait (collectHyphenationPoints — bináris keresés a sorhatárokon; szűrők: szóköz/írásjel/meglévő kötőjel/break-word vésztörés/break-all konfig nem kap kötőjelet), és az oldal-klónokba VALÓDI '-' kerül + a klón elválasztása manual — így a kötőjel megjelenik, a sorok a belívvel glífusra azonosak (élőben igazolva a fotó-módú belíven: „közérthető-", „kapacitás-", „dönt-éshozatali" hézag nélkül); a PDF, a fotó-belív és az Apple Books FXL azonos láncán javul. (2) „a tartalomjegyzéket az első és hátsó borító közé rakta" — a H5 extra jegyzék-oldal mindig az előlap után került, függetlenül a TOC-menüben beállított helytől; javítás: ha a tartalom tartalmaz .story-toc-container-t (a felhasználó generált jegyzékét — pl. „szöveg után"), az extra oldal ELKIMARAD (egyetlen jegyzék, a választott helyen, a belívvel azonosan); TOC-blokk nélkül a sorrend mostantól előlap → hátlap(afterFront) → jegyzék → tartalom (a jegyzék soha nem kerül borítók közé); collectHeadingPages h1–h6-ra bővült + konténer-címsor-szűrés. (3) „a tartalomjegyzék menüt nem lehet bezárni, jó lenne frissítés gomb" — gyökéoka: a panel a TOC gombjának BELSEJÉBEN volt (érvénytelen HTML; a select-kattintások visszaaktiválták a gombot); javítás: panel testvérre költöztetve + X-bezárás + kattintásra kívülre bezárul + FRISSÍTÉS gomb (újragenerálás a mostani beállításokkal, a menü nyitva marad); bónusz-hiba javítva: a TOC újragenerálás a jegyzék SAJÁT címét is bevette („Tartalomjegyzék … Tartalomjegyzék" sor) — a címsor-keresés mostantól a story-toc-container belsejét kiszűri. (4) „az EPUB-ban nem voltak fejezetek" — a fejezethatár csak H1|H2 volt, a felhasználó h3-as fejezetcímei (élőben kimérve a valódi könyvében) nem számítottak → a teljes könyv egy fejezet; javítás: h1–h6 fejezethatár (sablon-dekorációk kivéve), a generált TOC-blokk kiszűrve az e-könyvből (a papír-lapszámok reflowable formátumban értelmetlenek — a nav.xhtml/toc.ncx adja a navigációt), a csak-című chunk megmarad (a címszöveg korábban ELVESZETT), az első cím nélküli chunk a könyv címét kapja; az FB2 ugyanezt az utat használja. WYSIWYG: a tördelőmotor érintetlen → belív/mentések betűre azonosak; AI-utasítás a belívben normál szín. Verifikáció (élő böngésző): repro-fotó a hibáról és a javításról; fotó-belív kötőjelekkel; jsPDF-hívásnapló (nincs jegyzék-kép a borítók között); TOC-menü X/kívül-kattintás/Frissítés működik, önmaga-bejegyzés nincs; valódi EPUB-letöltés kicsomagolva: 5 fejezet (h1+h2+h3×3), nav+spine rendben; tsc 0; teljes PDF-export lefut.


Utolsó frissítés: 2026-11-11 — M6 BEÁLLÍTÁSPANEL DUPLIKÁCIÓK (részletesen: worklog.md, Task M6): a felhasználói jelzés — „kétszer szerepel az intelligens szó elválasztás; korábban az egyik csúszka »intelligens sortörés« volt; a fejléc elhelyezésénél kétszer szerepel a középre igazítás, de az egyik csak működik" — nyomozása kiderítette: (1) az Elrendezés szakasz 3 csúszkájából a `lineBreakStrictness` ÉLŐ rutinnal rendelkezik (EditorLayoutEngine: 0–29% overflow-wrap:anywhere+word-break:break-all, 30–69% break-word, 70–100% normal), de rosszul „Szóelválasztás"-ként volt címkézve — ez a hiányzó „Intelligens sortörés" csúszka; a mellette lévő második „Szóelválasztás" (`hyphenationStrength`) viszont HALOTT vezérlő volt (sehol nincs fogyasztó — a valódi szóelválasztás-erő a `hyphenation` kapcsoló lang="hu"+hyphens:auto kombinációja). Javítás: a lineBreakStrictness csúszka „Intelligens sortörés"-re címkézve (új i18n kulcsok 4 nyelven), a halott hyphenationStrength csúszka + types.ts-mező TÖRÖLVE → „Szóelválasztás" 1× (jelölőnégyzet). (2) A fejléc-igazítás legördülőben az `outer` opció tévesen „Középre zárt"-ként állt (és tükrözött margó nélkül balra zár — ezért látszott nem működő középre-nek), az `inner` pedig „Sorkizárt"-ként; mindkettő élő könyvkötési margó-igazítás → őszinte címkére cserélve („Külső margóhoz" / „Belső margóhoz", 4 nyelven), így „Középre zárt" 1× és mind az 5 opció működik; ÉLŐ RUTINT EGYIKET SEM TÖRLTÜK. Minden más vezérlő (32 konfigmező) fogyasztó-ellenőrizve: mindegyik élő. WYSIWYG változatlan (kizárólag UI-címkék + halott vezérlő törlése → belív/PDF betűre azonos). Verifikáció (élő böngésző): címkék rendben (Szóelválasztás 1×, INTELLIGENS OLDALTÖRÉS + INTELLIGENS SORTÖRÉS csúszkák, legördülő 5 őszinte opció); sortörés-kényszerítés funkcionálisan 0%/50%/100% → anywhere+break-all / break-word / normal (élő DOM-ban mérve); fejléc center → középen, outer → külső szél; tsc 0, build OK, 0 konzolhiba.

Utolsó frissítés: 2026-11-11 — M5.1 KOMFORT-ZÓNA + GYÖKÉR-KURZOR GYÓGYÍTÁS (részletesen: worklog.md, Task M5.1): a felhasználói kérés — „a kurzor (és az oldal) ne gördüljön ki egészen a megjelenítő szélére, legalább 10–30% maradjon az alsó és felső széltől, az üres lapon is" — megvalósítva: (1) a `scrollCaretIntoView` minimális görgetése (8px) KOMFORT-ZÓNÁRA cserélve — a látómező felső és alsó 15%-a (min 24px) védett sáv, a kurzor mindig legalább ennyire kerül a szélektől, üres lapon is; (2) a görgetés MOSTANTÓL MINDEN GÉPELÉSI INPUTRA fut (korábban csak layout-utakon — az oldal közepén a böngésző natív, szélig görgető követése élt egyedül, mért: relBot 475/476); (3) az élő nyomozás (selectionchange + MutationObserver + M5-baseline A/B) rávilágított egy M5-maradvány hibára: oldalszélnél a tördelőmotor blokk-átrendezése miatt a böngésző a kijelölést a GYÖKÉRRE szorítja (~3600 karakternél), ezt a save/preferOffsets/rAF lánc érvényes kurzornak nézte és megőrizte → a gépelés a vágási pontra (dokumentum KÖZEPÉRE) folytatódott; javítva három defenzív ponton: `saveSelection` gyökér-kurzornál nem felülírja az egészséges mentést, `restoreSelectionPreferOffsets` gyökér-konténer esetén offset-utat járat, a handleInput végi rAF gyökér-kurzort elveszettnek minősíti. WYSIWYG változatlan (executeLayout érintetlen → belív/PDF betűre azonos). Verifikáció (valódi leütésekkel, oldalhatáron át, ~5200 karakter): 0 gyökér-kurzor, off==docLen minden burstben, relBot konzekvensen 405 = clientH − 15%, lapváltások rendben, Enter 6× és üres lapra gépelés OK, 0 konzolhiba.

Utolsó frissítés: 2026-11-10 — M5 KURZOR-KÖVETŐ NÉZET (részletesen: worklog.md, Task M5): a „gépelés közben, oldalszélnél elugrik az oldal és nem látom hol gépelek, a kurzor pedig random helyre ugrik a sorban" hibának HÁROM gyökéroka volt: (1) a `restoreSelection` a DOM-referenciás `savedRange`-et preferálta, de amikor a tördelőmotor oldalt váltva KETTÉVÁGJA a bekezdést (`splitElementAt` → `extractContents`), a szövegcsomópont csonkolódik és a live Range végpontja a DOM-szabvány szerint a vágási pontra metsződik le → a kurzor a vágási pontra került a gépelés helye helyett; a karakter-offset invariáns ezzel szemben. (2) a `triggerLayout` MINDIG kényszerítette a scrollTop-ot (változatlan scrollHeight-nál a gépelés előtti értéket — ezzel a böngésző saját kurzor-követését semmissé téve; oldalváltásnál `scrollRatio * newScrollHeight` — bárhol landolhatott), a betonfal SZINKRON tördelése pedig egyáltalán nem görgetett (programmatikus kijelölés-visszaállítást a böngésző nem követi görgetéssel). (3) a handleInput végén feltétel nélkül futó rAF `restoreSelection()` elavult mentett állapotot is visszaírt (élő Selection.addRange + selectionchange instrumentálással bizonyítva), a `saveSelection` pedig üres/kívül eső kijelölésnél nem nullázta az elavult ref-eket. Javítás (TextEditor.tsx): `restoreSelectionPreferOffsets()` (karakter-offsetből állít vissza; csak element-konténerű kurzornál Range), új `scrollCaretIntoView()` (minimális, azonnali görgetés — látható kurzornál nem nyúl a scrollhoz; null-rect esetén blokk-rect fallback), a triggerLayout kényszer-scrollja már csak programmatikus folyamatnál fut, a betonfal szinkron útja festés ELŐTT görget a kurzorhoz, a handleInput végi rAF restore csak elveszett kijelölésnél fut, a saveSelection üres/kívül esetén nulláz. WYSIWYG: a tördelés ugyanaz az executeLayout maradt → a belív/PDF betűre azonos; AI-utasítás a belívben normál színű. Verifikáció (élő böngésző, valódi leütésekkel, A5, oldalhatáron ÁT gépelve): kurzor = gépelt szöveg vége (9788=9788), kurzor látható (rel 434), 0 margó-sértés, 377 kijelölés-eseményből 0 elavult visszaállítás; Enter 6× a dokumentum végén látható kurzorral; undo helyes (9788→9240); 0 konzolhiba.

Utolsó frissítés: 2026-11-10 — M4 BETONFAL (részletesen: worklog.md, Task M4): a „gépeléskor a begépelt betűk a margó alá mennek, pedig betöltéskor tökéletes" hiba gyökéoka: a gépelés characterData-mutáció, amire a tördelőmotor NEM futott le (a MutationObserver csak childList + img-src esetén indított layoutot, a handleInput egyáltalán nem hívott tördelést) — így ha a sor betelt és a böngésző automatikusan tördelt, a túlóló sor betűi az alsó margó alá festettek a következő Enter/paszta/formázásig. Javítás: `detectMarginViolation()` olcsó margó-őr (a 7d/2 végső garancia képleteivel) + a `handleInput` minden input-eseménynél a böngésző FESTÉSE ELŐTT futtatja — átlépésnél azonnal a teljes executeLayout-ot (szinkron, villanásmentes), így a margó „betonfal": rajta kívül csak a fejléc/lábléc élhet. Védelem a lagg ellen: 300ms throttle + javíthatatlan-túlfolyás flag. WYSIWYG: ugyanaz a motor fut csak korábban → a belív (B5 natív) és a PDF/fotó (B6) betűre azonos marad; az AI-utasítás-színezés a belívben továbbra is normál színű (cleanContentForExport). Verifikáció (élő böngésző, valódi leütésekkel): betöltés 0 sértés; oldalszélnél gépelés/roham/dokumentum-végi/középső-bekezdéses gépelés és undo MIND 0 margó-sértés; szerkesztő 83 blokkos tördelt DOM-ja és a belív natív lapja betűre azonos (tag+split+margó 83/83, szöveg 59202 = 59202 karakter); 0 konzolhiba.

Utolsó frissítés: 2026-11-09 — M2.1 STALE-CACHE GRACE PERIOD (részletesen: worklog.md, Task M2.1): a „previewben elindul, de új ablakban csak a lassú betöltés figyelmeztetésig jut" jelenség gyökéoka: a preview-iframe src-je `&_t=<timestamp>` cache-bust-tal MINDIG friss index.html-t tölt, az ÚJ ABLAK viszont a böngésző/gateway HTTP-cache-ből a RÉGI index.html-t szolgálhatja ki — ami a vite build által TÖRÖLT régi hash-elt asseteket hivatkozik (404) → React nem bootol → vészfigyelő. Javítás: grace-period a build-folyamatban — `scripts/prebuild_stash.py` a build elején elmenti `dist/assets` → `.assets_prev/`, a `patch_assets.py` vége az új buildből hiányzó régi asseteket VISSZAMÁSOLJA (no-clobber), így a régi cache-elt HTML mindig bootol (régi verzió, nem brickel), a következő normál reload már az új verziót adja. package.json: `build` = `python3 scripts/prebuild_stash.py && vite build`; `.gitignore`: `.assets_prev/`. Verifikáció: tsc 0, build OK (dist/assets 8 fájl = 2 generáció), régi asset `curl :3001/assets/index-B3wulGDH.js` → 200, friss boot :3001 → v_0.22, 0 konzolhiba. Felhasználói egyszeri teendő az érintett ablakban: hard refresh (Ctrl+Shift+R) — a `?reset=1` NE, mert az törli a tárhelyet.

Utolsó frissítés: 2026-11-09 — M2 BETÖLTÉSI ROBOSZTUSÍTÁS (részletesen: worklog.md, Task M2): az „Nem indul, csak az erőltetett betöltésig jut" hibajelzés gyökéoka: a React bootja 5 blokkoló külső erőforrástól függött (2 Google Fonts stíluslap render+script-blokkoló; ffmpeg/jspdf/pdf.js klasszikus HTML-elemző-blokkoló CDN scriptek) — ha a felhasználó hálózatán bármelyik CDN lassú/Elérhetetlen, az elemző ott akadt, a #root üres maradt, és 8 mp után megjelent a „lassú betöltés / Projekt kényszerített betöltése" vészfigyelő, a React soha nem indult. Javítás: mindkét font-stíluslap nem blokkoló (media="print" + onload váltás + noscript), mindhárom CDN-script async, pdf.js worker-poll (30 mp), és a három könyvtár összes használati helyén (mediaExport loadFFmpeg/generateBookPDF, fileService PDF-import, ComicCreator PDF-export) futásidejű waitForGlobal-várás (max 15 mp) magyar hibaüzenettel. Verifikáció: tsc 0, lint 0, build OK; VALÓDI 4,4 MB projekttel normál boot OK (v_0.22, 0 konzolhiba); DÖNTŐ TESZT: 5 CDN-host blokkolva friss böngészőben → az app ettől függetlenül ELINDUL (root 1 gyerek, nincs vészfigyelő, 0 page error) — a régi kód ebben permanensen a „Kényszerített betöltés" képernyőn ragadt volna.

Utolsó frissítés: 2026-11-09 — UI2 ESZKÖZTÁR-REND: M1 VISSZAVONÁSA + IKONOK A ZOOM MELLÉ (részletesen: worklog.md, Task UI2): a mobil „order-first" kísérlet nem nyerte meg a tetszést → minden M1-es eszköztár-kompromisszum visszavonva (külön 2./3. sor; a K/SZ/O számlálók és az AI-gomb-címkék mobilon is látszanak; eredeti select- és csúszka-szélességek), ÉS a fájlkezelő (mappa) → fogaskerék (lapbeállítás) ikoncsoport a ZOOM-CSÚSZKA MELLÉ került: a 2. sor most B/I/U | igazítások | számlálók | zoom+9 eszközikon (mappa, kép, mentés, visszaállítás, keresés, színezés, tartalomjegyzék, újratördelés, lapbeállítás), a 3. sor kizárólag az AI-gombok — egyetlen csoportosítás minden nézetben, keskeny kijelzőn a flex-wrap természetesen töri a sort. A naptár AI modellválasztó (M1) változatlan. Verifikáció: tsc 0, lint 0, build OK, élő 390×844 + 1280×800 teszt (Fájl-menü és Lap/Margó-panel az új helyről is rendben, zoom funkcionálisan), 0 konzolhiba.

Utolsó frissítés: 2026-11-09 — M1 MOBIL ESZKÖZTÁR + NAPTÁR AI MODELLVÁLASZTÓ (részletesen: worklog.md, Task M1): (1) telefonos nézetben a szerkesztő eszköztár 2. és 3. sora egyetlen rugalmas konténerbe került, és a ZOOM-CSÚSZKA került elölre — minden ikon (B/I/U, igazítások, számlálók, AI-gombok, mentés/keresés/szín/lapbeállítás) UTÁNA következik, így a teljes eszköztár ~3 sorba csomagolódik; a AI-gombok mobilon ikonosak (tooltip-pel), a karakterszámlálók mobilon rejtettek — élő 390×844-es teszttel mérve: pontosan 3 sor (toolbar 141px→89px); asztali nézetben változatlan a klasszikus két sor (1280×800-ban regresszió-ellenőrizve). (2) A naptár „Események Keresése (AI)" funkcióhoz mostantól AI MODELLVÁLASZTÓ tartozik (ugyanaz a ModelManager, mint mindenhol): a választás a projektben tárolódik (projektenkénti), üres állapotban a Beállításokban megadott fő szövegmodellt használja, „visszaállítás" gombbal. A választó mindkét belépési ponton elérhető: Könyvkötő → Belül, és Szerkesztő → Lap és Margó beállítások.

Utolsó frissítés: 2026-11-09 — UI1 UI-TISZTÍTÁS + AUTOMATIKUS VERZIÓ (részletesen: worklog.md, Task UI1): (1) a zöld „Created by GLM" vízjel eltávolítva a jobb alsó sarokból, (2) a bal alsó sarok „DEBUG NAPLÓ" gombja megszűnt — a naplózás mostantól alapból INAKTÍV, és csak a Beállítások → Rendszernapló fülön lévő kapcsolóval kapcsolható BE (KI állásban a hibák továbbra is rögzülnek, hogy egy összeomlás mindig nyomozható legyen), (3) a bal felső sarok verziója immár NEM kézzel írt: a build a git-állapotból származtatja (v_0.<commit-szám>, tooltipben a rövid hash) — minden push után automatikusan a GitHub-állapotot mutatja, (4) a modulcsempékről lekerültek a szám-badge-ek (a Ctrl/Alt+1..7 gyorsbillentyűk továbbra is működnek). Bónusz: tsconfig javítás (nextjs-wrapper exclude) → `bun run lint` ismét 0 hiba. Verifikáció: tsc 0, build OK, élő böngészős ellenőrzés.

Utolsó frissítés: 2026-11-08 — K1 KÖNYV-CSOMAG (részletesen: worklog.md, Task K1): fejezetújrakezdés (chapterNewPage — minden H1 új oldal tartalmi tetején, a BOOK sablonban alapból BE), initiálé (dropCaps — a fejezet nyitó bekezdésének 3.2em díszítő kezdőbetűje, szerkesztő+PDF+EPUB+HTML exportban, BOOK sablonban alapból BE), és a HALOTT pageBreakStrictness életre keltése (eddig deklarálva volt, de a motor sosem olvasta — a „minden vers új oldalon" POETRY-ígérat sem működött; most: 1–99% keep-with-next címsor-védelem, 100% verseskötet-mód). Kulcs-tervezési döntés: a törés-döntés a FŐ tördelési ciklusban történik (utólagos passzként a safety-pass túlcsordulás-kezelése visszatolta volna a címsorokat — instrumentálással bizonyítva), + 7e/2 végső integritás-passz. Bónusz: puter.js-stub postinstall-horog (a .gitignore-olt shims/ megoldás elveszett), könyv-címsorok balra zártak, i18n-címke javítva 4 nyelven. Verifikáció: tsc 0, build OK, dev+ÉLES böngészős tesztek (4/4 H1 laptetőn, verseskötet-mód H1+H2, 0 magányos címsor, naptár/újság/forgatókönyv regresszió 0 eltérés), 0 konzolhiba.

Utolsó frissítés: 2026-11-08 — T1–T5 + A1–A4 + B2 + D1 + D2 + C1 + E2 KIRO-ELEMEK BEÉPÍTÉSE (naptár/újság/forgatókönyv sablonok használhatóvá tétele + AI-finomítások; részletesen: worklog.md, Task T/A). GYÖKÉROK: a ContentSanitizer minden DIV-et P-vé alakított és letörölte az inline stílusokat → a naptár/újság CSS-grid rácsok 955 szétszórt bekezdéssé estek szét (élőben tesztelve). JAVÍTÁS: .story-template-container védelem (a TOC-mintára) a fertőtlenítőben és a tördelőmotorban + szakaszhatár-osztás (T2b) + generátorok konténerbe csomagolva + forgatókönyv CSS-osztályokra váltva + sablonalkalmazás semleges bázissal (T4b). AI (Kiro-átvétel): A1 kurzor-alapú kontextus, A2 keretek/felbontás valódi alkalmazása, A3 prompt-tisztítás, A4 kép-újragenerálás helyben, A2b auto→FLUX, B2 élő képmodell-lista (86 db), D1 kulcsszerzési linkek, D2 nagy-kontextus tipp, C1 AI-nélküli formázók, E2 16 naptár-kategória. KÜLSŐ VÁLTOZÁS: a Pollinations SZÖVEG-API névtelenül 403 (Turnstile) — a fallback kezeli; a KÉP-API működik. Verifikáció: tsc 0 hiba, build OK, élő böngészőben minden sablon + AI-funkció tesztelve, 0 konzolhiba.

Utolsó frissítés: 2026-11-08 — F1/F1b FLUX KÉPGENERÁLÁS (Kiro-javaslat okos beépítése): flux alapértelmezés + böngésző-fejlécek + okos 402-retry („Retry after Ns”/retry-after kivárása, STATIKUS PLACEHOLDER 402-JPEG felismerése és elutasítása) + ≥1000 bájt méretellenőrzés; teljes UI-ral látható FLUX/Turbo modellválasztás; E1–E5 MILESTONE-JAVÍTÁSOK: EPUB valid (dcterms:modified ms-mentes, közös UUID, images/ útvonal), FB2-olvasó tipp, PDF lábléc oldalszám-stílus a belívvel egyezően, Apple Books = szigorú EPUB 3 (az .ibooks-ot az Apple 2020-ban megszűntette) + MD export, tartalomjegyzék PDF-nél alapból be / e-könyvnél alapból ki. Korábban: K1 külső AI-jelentés kritikai ellenőrzése, B6 fotó mód + nyomdai PDF élő DOM-rögzítés (részletesen: worklog.md, Task F1/E1–E5/K1/B6)

## Kiindulás
- Alap: `STORY_ALIVE_TELJES_MENTES_2026-11-05.txt` (127 fájl) — teljes,
  hibátlan kinyerés (SOROK-alapú módszer, lásd worklog R1v2).
- FONTOS: a sandbox `/home/z/my-project` tartalma 2026-11-06 reggelén
  TÖRLŐDÖTT. A korábbi (elveszett) módosítások: R1 újraépítés, R2 lokális
  modell 1 órás timeout-Beállítások, B1 belív-javítás (ELSŐ verzió).
  A B2 a B1-et VÁLTJA FEL — mélyebb, gyökeres javítással.

## FLUX KÉPGENERÁLÁS — Kiro-javaslat okos beépítése (2026-11-08, Task F1/F1b)

**Esemény:** a felhasználó a Kiro-féle Pollinations FLUX hívókódot hozta; a
mintát (fejlécek, retry, base64, méretellenőrzés) a mi Express-szerverproxy-
architektúnkba építettük be.

**Mért tények:** névtelenül MINDEN modellnév (flux, turbo) a sana backendre
map-el; a 402 IP-sebességkorlát (1 kép / 45 s), amely JSON-hibaként VAGY
STATIKUS PLACEHOLDER JPEG-ként (+retry-after fejléc) jelentkezhet — az utóbbi
BITRE azonos volt eltérő promptokra, ezért sosem fogadjuk el.

**Változások:** `staticRegistry.ts` (flux/pollinations-image-alias/turbo);
`server.ts` /api/image-gen (alapértelmezett modell flux, nofeed+enhance,
böngésző-fejlécek, 3 kísérletes okos retry a Retry-after idő kivárásával,
≥1000 bájt + image/* + response.ok hármas ellenőrzés); `aiImage.ts`
(modell-map-elés, 1. szintű modell-fallback, canvas-URL paraméterek);
`SettingsModule.tsx` (flux-teszt).

**Verifikáció:** tsc 0 hiba; build rendben; curl-lal 402→kivárás→3. kísérletre
siker; agent-browserben FLUX kiválasztása → 58 805 bájtos kép beillesztve a
szerkesztőbe, 0 konzolhiba.

## MILESTONE-JAVÍTÁSOK (2026-11-08, Task E1–E5)

- **E1 EPUB:** dcterms:modified ezredmásodperc-mentes; OPF+NCX közös érvényes
  UUID; képhivatkozás `images/…` — teszthámorral verifikálva.
- **E2 FB2:** olvasó-tipp a dialógusban (FBReader/CoolReader/KyBook/AlReader).
- **E3 PDF lábléc:** minden ág a `formatPageNumber` stílusát kapja (belív-logika
  érintetlen).
- **E4 Apple Books:** .ibooks megszűnt 2020-ban → szigorú EPUB 3 export +
  használati tipp; új: Markdown export.
- **E5 Tartalomjegyzék:** PDF alapból be (valódi oldalszámokkal, tördelés
  utáni utólagos kitöltés), e-könyv alapból ki (opció).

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

## M9 — E-könyv motor-nyom-tisztítás + Apple NCX + formázottként-megjelölés pipa (2026-11-13)
- **ContentSanitizer.ts** — új `stripLayoutArtifactsForEbook()`: a tördelőmotor nyomai
  (data-layout-shift-l/r/split/fits + px inline margók !important nélkül) kiszűrése;
  szándékos formázások (em/%, !important) megóvása. Hívó: ebookExport parseContent (EPUB+FB2),
  generateEbookHTML, appleBooksExport.
- **mediaExport.ts** — bleed/gutter/mirrorMargins csak 'print' típusnál; E-BOOK és egyszerű
  PDF képernyő-geometria. Nyomdai út változatlan (belív-egyezés megmarad).
- **appleBooksExport.ts** — toc.ncx (4 navPoint, dtb:uid = OPF-UUID), manifest + spine
  toc="ncx"; érvényes UUID crypto.randomUUID-val; dcterms:modified ms nélkül; lapképek
  nyomdai fogalmak (gutter/tükörmargó/kifutó) nélkül tördelve.
- **BookBinder.tsx / BookBinderPreview.tsx** — updateProject átadás + „Formázottként
  megjelölés" pipa a piros „Formázás szükséges" blokkban (isProofread=true; a következő
  szerkesztés visszaállítja).
- **i18n hu/en** — bookbinder.preview.markFormatted(.hint) kulcsok.
- **PrintExportDialog.tsx** — APPLE BOOKS formátumleírás frissítve.
- Verifikáció: élő export-tesztek (EPUB: 0 motor-nyom, 4em !important megmarad; Apple:
  toc.ncx OK, UUID OK, ms-mentes timestamp OK); pipa élőben tesztelve (piros blokk →
  újragenerálás képernyő); tsc 0; 0 konzolhiba. Mentés a módosítás előtt: tarball + git ág
  + GitHub ág backup/m8-v0.29-20261112-164017.
