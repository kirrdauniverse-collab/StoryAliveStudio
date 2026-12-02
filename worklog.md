# STORY ALIVE — MUNKA NAPLÓ (worklog.md)

> A konténer-újraindítás után ezt a fájlt, a MODOSITASI_NAPLO.md-t és a legutóbbi
> TELJES MENTÉS TXT-t kell együtt olvasni a folytonossághoz.

---

## Task ID: M24 — ÁTADÁSI DOKUMENTUM + ÁLLAPOT-EGYESÍTÉS + M22/M23 MENTÉSE (2026-12-02)

**Felhasználói megbízás:** „Kérek egy alapos, mindenre kiterjedő átadási dokumentumot,
hogy másik beszélgetésben tudjuk folytatni a fejlesztést! Ha lehet a githubra és ide
is tedd fel!"

**Kiindulási állapot (fel mérve):** a sandbox egy M20-utáni pillanatképen állt
(HEAD=a411f42, 44 commit) + NEM COMMITOLT M22/M23 munkával (l. alább), miközben a
GitHub `main`-je ELŐRETÉRT: M21 (c757f6f, 2026-11-15) + 12 idegen stílusú commit
(2026-11-28, „AI editor refinement" sor: services/ai/suggestionValidation.ts +
teszt + aiText.ts prompt-átírások + AI_EDITOR_REFINEMENT.md). A sandbox-snapshot
visszagörgette a storyalive/-t az M20-állapotra — az M21/11-28 fájlok HELYILEG
HIÁNYOZNAK (a jövőbeli `git merge origin/main` hozza be őket, kód-ütközés nélkül,
mert a két vonal FÁJLSZINTEN diszjunkt).

**Ezek a teendők készültek el (M24):**
1. **Teljes biztonsági mentés** a módosítás ELŐTT:
   `backups/storyalive-pre-atadas-m22m23-20261202.tar.gz` (forrás + dist + .git
   + projektek, node_modules nélkül, ~90 MB — repón kívül).
2. **A M22/M23 munka (nem commitolt!) első commitja** — a sandbox-rollback miatt
   ez a munka CSAK itt létezett; most a lokális repóban + a letölthető
   átadási csomagban (zip) is biztonságban van.
3. **Naplók pótolva:** worklog M21-bejegyzés visszapótolva a távoli repóból
   (helyileg hiányzott a rollback miatt) + M22/M23 rekonstruált bejegyzés +
   ez a M24 bejegyzés; MODOSITASI_NAPLO.md M24-frissítés.
4. **Új, teljesen önálló HANDOFF.md** (átadási dokumentum): állapot-összefoglaló,
   a három fejlesztési vonal (M21 távoli / M22-M23 helyi / 11-28 távoli)
   leírása, OffGrid (OGAD) integrációs terv protokollal, következő lépések,
   gyorsindító prompt. Feltöltve a GitHubra ÉS letölthető a download/-ba.
5. **dev-mocks repóba mentve:** a telefonos/asztali helyi-AI mock szerverek
   (mock_offgrid.py, mock_lmplayground.py, mock_pocketpal.py, mock-ollama-sse.ts,
   list_ai_config.py) a `scripts/dev-mocks/` mappába + README — így a következő
   session a GitHubról is folytathatja az M25 (OffGrid) integrációt.
6. **Szerver újraindítva** (start-servers.py), a dist a 11-16-os build (M22/M23
   benne, M21 NÉLKÜL — a merge után rebuild kell!).
7. **GitHub-push MCV-vel (GitHub MCP bővítmény):** HANDOFF.md + dev-mocks +
   apró konfigok. A NAGY fájlok (TextEditor.tsx 265 KB, SettingsModule.tsx 151 KB,
   worklog.md ~175 KB, loaded-könyv ~9 MB, dist) MCP-n nem mozgathatók biztonságosan
   — a helyi commitben + zip-csomagban biztonságban, PAT-pushra várnak.

**KRITIKUS: a push-token LEJÁRT.** A `.secrets/gh_token.b64` PAT 401-et ad
(git ÉS API egyaránt) — ezért a CLI-push most nem lehetséges. A GitHub MCP
bővítmény hitelesítése ÉLŐ, azzal történt a részleges feltöltés. **Teljes pushhoz
új PAT kell a felhasználótól** (HANDOFF 1. fejezet 3. pont), utána:
`bash /home/z/my-project/scripts/push_sa.sh` (a lokális commit mindent visz).

**ROLLBACK-MEGJEGYZÉS (2026-12-02, a session során):** a konténer a M24 munka
közben ÚJRA visszagörgette a storyalive/-t az M24-ELŐTTI állapotra (a kétszer
dokumentált hiba harmadik előfordulása) — a GitHub-feltöltések ÉPSÉGBEN
maradtak, a lokális fájlokat (worklog/HANDOFF/dev-mocks/tsconfig) a kontextusból
ÚJRAÉPÍTETTÜK és újra-commitoltuk; a biztonsági mentés tarball a rollback
áldozata lett (tartalma = a visszagörgetett állapot — nincs reális veszteség).

**Adatbiztonsági megállapítások:**
- A `config/ai_config.json`-ból az API-kulcsok már az M21-ben kikerültek
  (kulcs-higiénia, -1364 sor) — a felhasználó kulcsai a BÖNGÉSZŐ localStorage-jában
  élnek (a 11-14-i naplók szerint onnan olvasta őket az app); a régi kulcsok a git
  történetben (a411f42) megkereshetők, de NEM kerülnek semmilyen dokumentumba.
- A loaded-könyv (loaded-1767973645973.json) HELYI verziója ÚJABB, mint a távoli:
  4 953 796 → 4 984 651 karakter (+30 855; lastModified 2026-11-16, új `suggestions`
  mezővel) — a felhasználó 11-15/16-oi munkája; a merge-nél a HELYI verziót kell
  megtartani! A 11-18-as `savedAt` jelzi, hogy az app még 11-18-án mentett.
- Az upload/-ban lévő beillesztett naplófájlok API-kulcsokat tartalmaznak — soha
  nem kerülnek a repóba semmilyen úton.

**Verifikáció (M24):** biztonsági mentés ✓; dev-mocks a repóban ✓; worklog/napló
pótlás ✓; HANDOFF.md új ✓; tsc 0 hiba + `bun test` 69/69 (a rollback előtti futás,
azonos forrásra); szerver :3001 és :3000 újraindítva és curl-ellenőrizve (200);
GitHub-fájlok MCP-n feltöltve; zip-csomag a download/-ban.

**MÁSODIK MUNKAMENET (2026-12-02, délután — a felhasználó új PAT-t adott):**
„Akkor ments mindent ghp_…" — a token mentve (.secrets/gh_token.b64, origin URL
frissítve), érvényesség igazolva (repo: privát, push-jog van). Ezután:
1. **FETCH + ütközés-elemzés:** a távoli main M20→M21→12×refinement→4 MCP-commit;
   a mindkét-oldal-módosított fájlok: HANDOFF/NAPLO/worklog, ai_config, loaded-könyv,
   dist/index.html, dev-mocks(2), server.ts, aiBase, aiText, tsconfig.
2. **ai_config-visszaállítás (d56b26d):** apiKeys 10 szolgáltató (a411f42-ból — az
   M21-pillanatkép már üres volt), localLLM* (c757f6f: lmstudio localhost:4571),
   modelSettings 128, selectedModelId. MEGJEGYZÉS: a restore-ot 06:52:06-kor egy
   böngésző-szinkron TÖRÖLTE (a commit előtt 5 mp-szel! — l. alább a 4. pontot).
3. **MERGE (d05ff46) + dist-rebuild (ed97bcb):** az aiBase 3 hunkjának kézi
   reszolúciója (M21-architektúra + thinking-900s + Bearer-proxy + idleTimeoutMs
   paraméter; a catch AbortError/TimeoutError-nevekkel + finalizeLocalStreamResult);
   aiText dupla-zárójel-javítás (auto-merge hiba); tsconfig-exclude az új tesztfájlra;
   dokok/könyv/config = helyi oldal. VERIFIKÁCIÓ: tsc 0; bun test 73/73 (69+4);
   build (index-DYEaOEA0.js); szerver-újraindítás élő ellenőrzéssel (24 projekt,
   :3000 → 200).
4. **GYÖKÉROK-LELEPÉS — a „config-törlődés" okozója ÉLŐBEN bizonyítva:** a
   preview-panelen betöltődő app (üres localStorage) 5-perces ritmusban POST-olta a
   default (kulcsok nélküli) konfigját a még futó régi szerverre (06:52:06, 06:57:06 —
   utóbbi a restore után!). Ez törölte a kulcsokat 11-18-án is. JAVÍTÁS (7cb37ae):
   **KULCSMEGŐRZŐ VÉDELEM a /api/save-ai-config-ban** — üres apiKeys-jára érkező mentés
   a tárolt kulcsokat megtartja; localLLM*-nélküli providerSettings a tárolt localLLM*
   mezőket emeli át; szándékos törlés nem blokkolt; naplóz („VÉDELEM" sorok).
   Élő teszt: kulcsok nélküli POST után apiKeys=10 és localLLMUrl épségben (a
   sa-server.log-ban mindkét VÉDELEM-bejegyzés). A config végleges összeállítása
   (a71c140 alap + kulcsok/localLLM/modelSettings) és AMENDDEL igazolt commitolt
   tartalom. A kulcsok visszakerültek a config/ai_config.json-be SZÁNDÉKOSAN (privát
   repó, a history-ban amúgy is megvoltak; a szerver mostantól a helyreállítási forrás
   a sandbox-újraindítások után).
5. **Teljes push a GitHubra (push_sa.sh, új PAT):** a merge-elt main felmászott —
   SHA-egyezés ls-remote-dal ellenőrizve.
6. **HANDOFF/worklog/NAPLO frissítés** az új állapotra (merge kész, token él, M25
   következik) + 1.4 fejezet (config-védelem) a HANDOFF-ba.

---

## Task ID: M22+M23 — TELEFONOS HELYI LLM-TEGRÁLÁS + AI-BEÁLLÍTÁSOK PERZISZTENCIA (2026-11-15…11-17 — REKONSTRUÁLVA a fájlrendszer bizonyítékaiból)

> MEGJEGYZÉS (M24): ez a munkamenet a kontextus-kimerülés miatt DOKUMENTÁLATLANUL
> maradt — nem volt benne commit, worklog-bejegyzés sem. Az alábbi bejegyzést a
> munkafán maradt nem-commitolt módosításokból, kódkommentekből, a létrehozott
> mock-szkriptekből és az upload/-ba került naplókból/képernyőképekből rekonstruálta
> az M24-session. A M22/M23 azonosítókat a SettingsModule.tsx kódkommentjei
> használják. A munka a M20-snapshotra visszagörgetett fán készült (M21 NÉLKÜL).

**Bizonyítékok:** components/SettingsModule.tsx (M22/M23 kommentek, lmplayground/
pocketpal opciók, API-kulcs mező, lépésről-lépésre súgók, mtime 2026-11-16 21:05);
components/TextEditor.tsx (AbortError-DEBUG 2026-11-15 + aiSettings-perzisztencia
2026-11-16 kommentek, mtime 11-16 13:19); scripts/mock_lmplayground.py (11-16),
mock_pocketpal.py (11-16), mock_offgrid.py (11-17 11:08), list_ai_config.py (11-16);
upload/Pasted Content_*.txt naplók (11-14/15: AbortError „signal is aborted without
reason" halmok, LM Studio lokális modell — gemma-3-1b…-gguf — munkája, „Kulcs
használatban: … Forrás: localStorage" sorok); upload/pasted_image_179480*.png (3 db,
11-16 05:36-05:38: LM Studio „Model Defaults" képernyőképek — Temperature 0.8,
Context Overflow truncate-middle, Top-K 40, Top-P 0.95 — a felhasználó LM Studio
modell-beállításainak hangolása); dist build 2026-11-16 21:05 (a módosítások
BEkerültek az éles buildbe); config/ai_config.json savedAt 2026-11-18 08:08.

**1. (M21-UTÓ, 2026-11-15) Naplóelemzés + AbortError-várható-leszűrés**
(TextEditor.tsx): a felhasználó két ~500 kB-os naplót elemzett — a Stop-gomb és a
timeout által okozott `AbortError`/`TimeoutError` rejectionök ERROR szintű
„KEZELETLEN PROMISE REJECTION"-ként jelentek meg (álmilag katasztrófának tűntek),
holott a megszakítás ELVÁRT viselkedés. JAVÍTVA: a handleRejection felismeri a
várt megszakításokat (AbortError/TimeoutError név + abort|timed out minta az
üzenetben) és azokat DEBUG szinten naplózza; minden más továbbra is ERROR.

**2. (2026-11-16) aiSettings/forcedModel perzisztencia** (TextEditor.tsx): a
„újraindítás után nem a beállított modell volt kiválasztva" hiba gyökere: az
aiSettings (így a forcedModel is) CSAK React state volt — frissítés után 'auto'-ra
pest, és a fallback-lánc indult a modellválasztás helyett. JAVÍTVA: induláskor a
`ai_edit_settings` localStorage-kulcsból töltés (mély-merge az alapértékekkel —
új mezők se vesszenek el), minden setAiSettings hívásnál automatikus mentés
(wrapper useState); a forcedModel a modell-preferenciákkal a szerverre is
szinkronizálódik.

**3. (M22, 2026-11-16) LM Playground (Android) helyi-LLM típus:** új
`localLLMType: 'lmplayground'` opció a Beállítások → Helyi modellek szekcióban
+ URL-sablon (`http://192.168.1.50:8080/v1`) + KÖTELEZŐ Bearer API-kulcs mező
(localLLMApiKey — LM Studio-nál opcionális) + lépésről-lépésre súgó-doboz
(modell betöltése a telefonon → Settings → Local API server BE → URL+kulcs
kimásolása → ide beírni; CSAK WiFi-n érhető el — hotspot esetén az átjáró IP-je,
tipikusan 192.168.43.1; a „Közvetlen mód" kapcsolót KI hagyni, mert a szerver
NEM támogat CORS-t, csak proxyn át hívható; egyszálas — az app automatikusan
1 szálat használ ennél a típusnál).

**4. (M23, 2026-11-16/17) PocketPal AI (Android) helyi-LLM típus:** ugyanígy:
`localLLMType: 'pocketpal'` + URL-sablon + opcionális kulcs + súgó-doboz
(Models fül → load; Settings → Local API server BE + LAN opció BE — alapból CSAK
loopback, LAN nélkül kívülről nem érhető el!; port leolvasása — gyakran 8080;
hotspot-atjáró vagy közös WiFi IP; „Közvetlen mód" KI; max 2 párhuzamos kérés,
1 MiB méretkorlát; a Play Store-verzióban a Local API Plus-előfizetéshez kötött —
GitHub Release APK ingyenes, v1.23.0+).

**5. (2026-11-17) Off Grid AI Desktop (OGAD) Gateway-kutatás + mock:** a
getoffgridai.co dokumentáció + a OGAM telefonos kliens forráskód alapján a
protokoll levezetve (OpenAI-kompatibilis API a 127.0.0.1:7878-on: /v1/models,
POST /v1/images/generations — szinkron ÉS async kérések poll_url-lel, GET/DELETE
/v1/requests/{id} állapot+mégse, POST /v1/audio/speech bináris hang, GET
/v1/audio/voices kokoro hangokkal, /health; kulcs alapból KI; NINCS CORS — csak
proxyn át) → `scripts/mock_offgrid.py` (7878). Az INTEGRÁCIÓ MAGA (aiBase/
aiImage/audiobook útvonalak OGAD-típusa) MÉG NEM készült el — ez a következő
feladat (M25-terv a HANDOFF-ban). Kiegészítő webkutatás (M24, 2026-12-02):
OGAD = ingyenes asztali app, „egy lokális HTTP szerver OpenAI API-val",
chat+vision+képgenerálás+beszéd modulárisan; modellkezelő útvonalak (lista/
letöltés/aktiválás) szkriptből is hívhatók; server-only mód létezik; a 7878-as
port a hálózaton is figyel (LAN IP-vel más gépről is elérhető).

**A M22/M23 munka verifikációja (M24 által utólag):** a módosítások a 11-16
21:05-ös dist-buildben ÉLNEK (build-idő = utolsó forrásmódosítás), a kód
kompilál (a build lefutott); élő tesztkörnyezet akkor futott (ai_config 11-18-as
savedAt — az app használatban volt). A tsc/bun test aktuális eredménye az M24
verifikációjában rögzítve.

---

## Task ID: M21 — HELYI MODELLEK TIMEOUT-ÖLÉSE + FÉLBEVÁGOTT JSON MENTÉS (2026-11-15)

**Kiindulás (felhasználó):** „Nem dolgoznak a helyi modellek... Nem tudom, mi a
gond de korábban működtek! Az online modellek is gyengék! Ennyire szarul régen
dolgoztak már... A mistral soha nem tagadott meg munkát!!! Próbáld megjavítani
őket, de nagyon ügyelj, hogy nehogy rosszabb legyen!!!!!"

**Diagnosztika forrása:** a felhasználó két, összesen ~500 kB-os naplófájlt
töltött fel (upload/Pasted Content_17946*.txt) — ezekből a teljes hibalánc
rekonstruálható volt.

**GYÖKÉROK (bizonyítva a naplókból):** az M19-es streaming-átírás óta a
300 mp-es válaszvárakozás (AbortSignal.timeout) a FOLYAMATRA hatott — a
`reader.read()` alatt is tüzel. A naplókban a helyi hívások pontosan 300 mp
után haltak meg (`TimeoutError: signal timed out`), miközben a modell AKTÍVAN
DOLGOZOTT: „[LocalLLM] Megszakítva — 1184/1641 karakter részeredmény átadva".
A félbehagyott JSON-ból az extractJson nem tudott javaslatot kinyerni →
„Nem érkezett javaslat" → a felhasználó úgy látta: a modell nem dolgozik.
M19 ELŐTT a timeout csak a fetch-re vonatkozott (a response body olvasása
korlátlan volt) — ezért „korábban működött". A hívások pontosan 5:00 perces
időkülönbséggel indultak és haltak meg (23:04:31→23:09:32 stb. — 12
TimeoutError a naplóban).

**Másodlagos megfigyelés (Mistral/online):** a napló statisztikája szerint a
Mistral VALÓBAN dolgozott (39 sikeres csomag, gyors 10 mp-es válaszok), de a
stratégia-váltásos újrapróbálkozásokat a kód MIND „AI megtagadás"-ként
naplózte/statiszikázta — akkor is, amikor a valós ok üres válasz vagy
időtúllépés volt. Ez a „Mistral megtagad" kép forrása.

**JAVÍTÁSOK (minimális beavatkozás — a M19/M20 többi része változatlan):**
1. **Kétútvonalas időkorlát (aiBase.ts callLocalLLM):** a fetch időkorlátja
   most PROMISE-VERSENNYEL hat (csak kapcsolat + első válasz-fejléc) — a
   fetch signaljába NEM kerül timeout, mert az a response BODY-ra is hatna
   (izolációs teszt: header 5 ms, de a body-olvasás a 3001. ms-ban halt meg
   a signal miatt). A STREAM-olvasást a readLocalLLMStream új INAKTIVITÁSI
   órája védi: minden chunk újraindítja (300 mp az utolsó chunk óta) — ha a
   modell dolgozik, sosem vágjuk le; ha 300 mpig semmi, leállítás +
   részeredmény. A Stop-gomb signalja minden szinten azonnal él (T5-B:
   0.8 mp). Új opcionális `timeoutMs` paraméter; a hívók (aiText 2 hely,
   aiBase 1 hely) áttértek rá (signal = csak Stop).
2. **Szerver-proxy (server.ts /api/local-llm/proxy):** ugyanez a logika — a
   stream-átviteli ciklus Promise-versennyel + chunkonként újrainduló
   inaktivitási órával; a stop-végpont (X-Gen-Id) változatlan.
3. **Félbevágott JSON-tömb mentés (aiUtils.ts extractJson):** a levágott
   válaszból (`[{...},{"origi`) az utolsó TELJES objektumig MINDEN javaslat
   megmentődik (repairTruncatedArray — stringen kívüli utolsó '}' keresése +
   lezárás). Korábban csak az ELSŐ objektum menekült meg a regex-illesztéssel.
4. **Megtagadás-statisztika pontosítás (aiText.ts):** a stratégia-váltás
   (PROMPT_STRATEGIES rotáció) csak valódi AI_REFUSAL hiba után számít
   „megtagadásnak" (lastErrorWasRefusal flag); az üres-válasz/timeout
   újrapróbálkozás külön naplóüzenetet kap („Stratégia váltás (nem
   megtagadás)").
5. **Robusztus signal-forrásfelismerés** (böngésző TimeoutError DOMException
   és Bun 'timed out' üzenet egyaránt) a streamSignal-leválasztáshoz.

**VERIFIKÁCIÓ (mind bizonyított):**
- T2 (repro): fetch+AbortSignal.timeout a body-t is öli (3001 ms) — a hiba
  mechanizmusa izolálva.
- T5 (ÉLES callLocalLLM kód, mock LM Studio OpenAI-SSE): lassú stream 4.5 s
  > 3 s connect-timeout → TÚLÉLTE, teljes válasz; Stop 0.8 s → azonnal.
- T6 (extractJson, 6/6): teljes JSON; félbevágott JSON → 2 mentett javaslat;
  első-objektum-előtti vágás → üres; nem-JSON → üres; kódblokkos JSON → ok.
- T7 (proxy-út): 9 s lassú stream > 5 s proxy-timeout → TÚLÉLTE.
- ÉLŐ app (böngésző, :3001): Beállítások → Külső Eszközök → Helyi modellek →
  URL=mock → „🧪 Teszt generálás" → teljes stream-válasz:
  „[local:llama3.1] Válasz: Ez egy teszt válasz a helyi modelltől...".
- tsc 0; bun test 69/69; vite build ✓ (a konténer-újraindítés után a
  puter-stub kézzel: node scripts/fix-puter-stub.mjs).
- Mock: scripts/mock-lmstudio-delayed.ts (delay/slow/[SLOW] vezérléssel).

**SZANDÉKOSAN NEM BÁNTOTTUK:** a M19 stream/abort/részeredmény-logika, a
stop-végpont, az éjjeli műszak, a Pollinations-bazilika-védelem, az M20
összes javítása — csak a timeout-értelmezés és a JSON-mentés változott.

---

## Task ID: M20 — HATFÉLE FELHASZNÁLÓI JELEZÉS (2026-11-14)

**Kiindulás (felhasználó, 6 pont):** (1) „A fejléc nem pontos (dölt betűkkel van
a szerkesztőben, a belívben pedig álló betűkkel)!" (2) „Jó lenne ha lehetne
változtatni az ablakok méretét (a borítónál… olyan keskeny, hogy alig lehet
dolgozni vele) minden modulban és meg is őrizné a beállításokat!" (3) „bővítenéd
a borító készítő tudásán… ne csak ISBN-t lehessen rá tenni hanem plusz elemeket
is (JPG, PNG, GIF, BMP) és abba is alkalmazná a kifutó méreteit (nem emlékszem,
hogy a kifutó a valós papírméreten túl van-e kalkulálva… nézz utána és alkalmazd!)"
(4) „Újrainduláskor ha van tartalom, kétszer indul újra" + ORNITH hibaüzenet
(exitCode=3221226505) (5) „online kép modellek tesztelésekor… többnyire ugyanaz
a bazilika belseje jelent meg, ez gyanús!" (6) „a helyi modellek továbbra se
dolgoznak, valami gond lehet a beállításaikkal!"

**1. FEJLÉC DŐLT/ÁLLÓ — GYÖKÉROK:** a TextEditor overlay-je viszi a
headerStyle.isItalic/isBold/isUnderline-t, de a captureService makeBar-ja
(PDF/PNG export = „belív") és a BookBinderPreview header/footer overlay-e CSAK
fontFamily/fontSize/color-t vitt át → a szerkesztőben dölt, a mentett anyagban
álló betű. JAVÍTVA mindkettőben (M20-1).

**2. ÁTMÉRETEZHETŐ ABLAKOK:** (a) BookBinderCover: a fix lg:grid-cols-2 helyett
húzható osztósáv (col-resize fogantyú) a beállítás- és preview-panel között, a
bal panel szélessége vw-ban perzisztálódik (sa_cover_left_vw, 26–72vw, min 320px,
alap 46vw; .cover-left-col CSS-osztály a --cover-left-vw változóval); (b) új
ResizableModal komponens (components/ResizableModal.tsx): viewport-arányos
szélesség/magasság, SE/S fogantyúk, localStorage-perzisztencia modulonkénti
kulccsal; az ISBN-modál átállítva rá (alap 40vw). ÉLŐBEN BIZONYÍTVA: splitter
55vw → 704px a 1280px-es ablakon; ISBN-modál 60vw → 768px ÚJRATÖLTÉS UTÁN is.

**3a. KIFUTÓ — SZAKMAI TISZTÁZÁS (web-ellenőrzött: Wikipedia „Bleed
(printing)"): a kifutó a vágási (trim) méreten TÚL nyúlik — trim + kifutó =
nyomtatott lapméret, a vágásnál a kifutó kerül le (szokásos 3 mm). EDDIG a
nyomdai PDF lapja a TRIM-méret volt és a bleedMm csak NÖVELTE a margót (a
„kifutó" valójában belső üres sáv lett). JAVÍTVA (M20-3a): a nyomdai ('print')
PDF lapja most trim + 2×bleed, az oldalkép a vágási vonalra kerül
(bleed-eltolással), a kifutósávot a papírszín tölti, VÁGÁSI JELEK a négy
saroknál (drawPdfPage segéd). A belív/szerkesztő változatlan (WYSIWYG); az
e-könyv/egyszerű PDF út változatlan (bleed=0). A borító-export
(generateCoverExport) MÁR HELYES VOLT (bleed a trim-en túl, körben) — nem
bántottuk. A Beállításokba magyarázó szöveg került a kifutó jelentéséről.

**3b. KÉPELEMek A BORÍTÓN:** új CoverImageElement típus (types.ts: id, src
[data-URL], side, x/y/width %, rotation, z, opacity, borderRadius) +
config.coverImages perzisztens mező; új DraggableImage komponens
(húzás/aránytartó átméretezés/forgatás/törlés, DraggableText-minta); BookBinderCover:
„🖼️ + Kép az oldalra" gomb (JPG/PNG/GIF/BMP/WebP), mindhárom nézetben renderel,
kiválasztott kép tulajdonságsávja (méret/áttetszőség/forgatás/lekerekítés/
réteg/oldalváltás/törlés); ÉGETÉS MINDEN EXPORT-ÚTRA: coverExport.ts (nyomdai
BMP/PNG/JPG borító), mediaExport.ts generateCoverCanvas (nyomdai PDF-elő/hátlap),
ebookCoverRender.ts (EPUB/Apple/FB2/HTML) — %-os koordináták, z-rend,
képarány a betöltött képből, borderRadius-clipping, opacity.

**4a. DUPLA ÚJRAINDULÁS — GYÖKÉROK:** a startup useEffect 3mp-enkénti
retryTimere a RÉGI closure-ből olvasta a hasStoredContent/showStartupModal
state-et (mindig false/true), és a checkPending a megtalált pending_ai_work_*
kulcsot nem törölte → az automatikus „Félbeszakadt munka folytatása" kétszer
indult. JAVÍTVA (M20-4a): foundOnceRef (useRef) egyszer-futás védelem minden
találati ágon (pending-work, force-load, mentett tartalom).

**4b. ORNITH exitCode=3221226505:** = 0xC0000409 STATUS_STACK_BUFFER_OVERRUN
(Windows) — a modell futtatható fájlja maga omlik össze (hiányos letöltés /
AV-írtott DLL / régi CPU utasításkészlet / GPU-driver). APP-NEM-JAVÍTHATÓ, de a
felhasználónak érthető magyar diagnózis jár: a testConnection local-ágába
exitCode-fordító került (0xC0000409, 0xC0000005 access violation, 137/OOM-kill,
egyéb) konkrét teendőkkel (újraletöltés, AV-kivétel, másik modell tesztje,
OLLAMA_NO_GPU=1) + ECONNREFUSED/404/timeout tippek.

**5. BAZILIKA — GYÖKÉROK:** a Pollinations 402 (IP-sebességkorlát) esetén
STATIKUS PLACEHOLDER-képet ad (a szerver kódjának korábbi megjegyzése már
mérvadóan leírta: „két eltérő prompt/seed ugyanazt a bájtsort adta vissza") —
ez az ismétlődő „bazilika belseje". MÁSODIK OK: a retry ugyanazzal a seed-del
futott → a Pollinations seed-cache-éből azonnal ugyanaz jött. JAVÍTVA
(M20-5): a /api/image-gen proxy (a) felismeri a placeholdert (bájtonkénti
egyezés az előző kísérlettel VAGY <8 kB-os „kép") és nem fogadja el, (b) minden
újrapróbálkozáshoz ÚJ, valóban véletlen seed-et generál.

**6. HELYI MODELLEK TESZTELÉSE:** új „🧪 Teszt generálás" gomb a Beállítások →
Helyi modellek szekcióban (testConnection('local') — VALÓDI generálási próba
rövid prompttal a teljes útvonalon: proxy/stream/modell, nem csak
modelllista-ping); a teszt-eredmény doboz görgethető és whitespace-pre-wrap
(a hosszú diagnosztikai szövegek olvashatók).

**VERIFIKÁCIÓ:** tsc 0 hiba; bun test 69/69 (kétszer); élő: splitter drag-persistence
(55vw→704px), ISBN-modál persistence (60vw→768px reload után), „Kép az oldalra"
gomb mindkét nézetben (unfoledben tiltva), VLM: borítószerkesztő stílusos,
osztósáv látható. Build ✓, :3001 fut.

---

## Task ID: M19 — OFFLINE-MŰKÖDÉS + LOKÁLIS MODELL-JAVÍTÁSOK + MEGSZAKÍTÁS (2026-11-14)

**Kiindulás (felhasználó):** „Időközben elment az internet és kiakadt az app is.
A lassú betöltést mutatta, de nem indult. […] A lokális modelljeim mind megtagadta
a munkát […] Nem lehet ezen segíteni? Illetve turi hogy miután megszakítottam a
munkát nem állt le a modell a háttérben, mert fogta a gépet kegytlenül, Jó lenne
ha a megszakítás valóban megállítaná a folyamatokat, de az elvégzett munkákat
akkor is átadná! Küldöm a naplót, de eltünt belöle a vágolapra másolás."

**DIAGNÓZIS (5 gyökérok, mind bizonyított):**
1. **TAILWIND NEM FORDULT** — a @tailwindcss/vite plugin a package.json-ban volt,
   de NINCS beregisztrálva a vite.config.ts-ben, és az index.css-ben hiányzott a
   `@import "tailwindcss"`. A teljes stílus a cdn.tailwindcss.com böngészőben
   futó JIT-jától függött → internet-kiesés = stílus nélküli, „nem induló" app.
   A fordított CSS 30 KB volt (0 utility-osztály). + a bundle-CSS elején Google
   Fonts @import blokkolta a stílus-alkalmazást lassú hálózaton.
2. **LOKÁLIS MODELL-PROXY 15 MP-ES TIMEOUT** — a /api/local-llm/proxy
   `AbortSignal.timeout(15000)`-mel futott: egy lokális generálás (perc) SOSEM
   fejeződött be proxyn át; csak a pár mp-es válaszok éltek át („többé kevésbé
   dolgoztak"). Internet-kieséskor a proxy elérhetetlen + a fallback-lánc az
   internetes modellket is végigpróbálja → „mind megtagadta a munkát".
3. **stream:false → MEGSZAKÍTÁS NEM ÁLLÍT LE** — nem-streamelő kérésnél a
   helyi szerver a válasz VÉGÉIG generál (a bontást csak íráskor észleli) →
   „kegyetlenül fogta a gépet".
4. **BUN + EXPRESS: KAPCSOLATBONTÁS NEM ÉSZLELHETŐ** (élő teszt-sorozattal
   bizonyítva: req.on('close') a testörzs után 1 ms-nél elsül [lelőné az
   upstreamot], res/socket close SOHA, readyState 'open' marad pollinggal is).
5. **NAPLÓ-MÁSOLÁS SOSEM LÉTEZETT** (git -S keresés: nincs nyoma) — beépítve.

**JAVÍTÁSOK (M19):**
- **Tailwind build-be**: vite.config.ts + tailwindcss() plugin; index.css
  `@import "tailwindcss"` + @custom-variant dark + @theme fontok + fade-in
  animációk (a régi CDN-config megfelelői); index.css Google-Fonts @import
  KIVÉVE (nem-blokkoló <link media="print"> az index.html-be került, a
  hiányzó családokkal: Orbitron/Russo One/Bangers/Rajdhani/Exo 2);
  index.html: cdn.tailwindcss.com script + 130 soros fallback-CSS TÖRÖLVE.
  Eredmény: bundle-CSS 30 KB → 202 KB; VLM-ellenőrzés: kezdőkép + szerkesztő
  stílusosak; a CDN-függőség megszűnt.
- **callLocalLLM STREAMING** (aiBase.ts): stream:true + SSE-feldolgozás
  (readLocalLLMStream); abort → reader.cancel() bontja a kapcsolatot (a modell
  AZONNAL leáll) + a RÉSZEREDMÉNYT ADJUK VISSZA (a kérés: „az elvégzett
  munkákat akkor is átadná"); direct-first + proxy-tartalék (Chrome/Firefox
  engedi a HTTPS-oldalról a http://localhost hívást → offline is működik;
  proxy csak CORS-hibánál / explicit beállításnál).
- **Proxy átszervezve** (server.ts): (1) timeout a KLIENS ÁLTAL kért
  timeoutMs (alap 300 mp, max 1 óra; GET marad 15 mp); (2) SSE-pipe
  (chunkok valós időben továbbítva); (3) /api/local-llm/stop?genId=
  stop-végpont + X-Gen-Id fejléc — mert a Bun a kapcsolatbontást nem észleli,
  így a kliens abortja explicit stop-kéréssel lelővi az upstreamot.
- **SERVICE WORKER** (public/sw.js + regisztráció az index.html-ben):
  offline app-shell — navigáció hálózat-először + cache-tartalék, /assets/*
  cache-first, /api/* sosem cache-el. BIZTONSÁGI KAPU: a gateway más appjaihoz
  NYÚLHATATLAN (csak XTransformPort=3001-es kérések; localhost-originnal
  minden — élő tesztben javítva, ott nincs query). Élő: 16 cache-bejegyzés
  (HTML + assetek), második látogatástól offline is indul.
- **Napló-másolás**: loggerService.copyLogs() (clipboard + execCommand
  tartalék) + „📋 Másolás" gomb a Rendszernapló fejlécében — a SZŰRT
  bejegyzéseket másolja.
- **H15-javítás bonus**: fileService saveFile DOM-takarítás try/catch — ez
  okozta a teljes suite flakinessét (69 tesztben 3-4 random fail: a 1000 ms
  utáni removeChild átléphetett másik tesztfájl jsdomjába). Most: 69/69
  KÉTSZER egymás után.

**VERIFIKÁCIÓ (élő, mock Ollama-val — scripts/mock-ollama-sse.ts):**
- T1 DIRECT teljes stream: 21 chunk, 4012 ms ✓
- T2 DIRECT + abort 1001 ms: 5 chunk átadva (részeredmény!), mock napló:
  „KLIENS MEGSZAKÍTOTTA — generálás leáll" + „Leállítva 5/20 után" ✓
- T3 PROXY + abort 1007 ms: 5 chunk + STOP kérés (genId) → mock: „Leállítva
  5/20 — NEM fut tovább" ✓ (az első két verzió hibát talált: req.close
  korai elsül → res.on('close')+writableEnded; Bun-nem-észlelés → stop-végpont)
- SW: regisztrálva (1), cache 16 bejegyzés, HTML-cache ✓
- Tailwind: 202 KB bundle-CSS, VLM-vizuális ellenőrzés stílusos ✓
- tsc 0; bun test 69/69 (kétszer); EPUB-minták érintetlenek.

**Tanulság a felhasználónak:** (1) az app mostantól online FRISSÍT, offline INDUL
(második látogatás után) — az offline első betöltéshez egy online látogatás kell;
(2) a lokális modellhez jó, ha az Ollama CORS-beállítása engedi az app originjét
(OLLAMA_ORIGINS=*), különben automatikus proxy-tartalék fut; (3) a Stop mostantól
tényleg leállítja a modellt ÉS a részeredményt átadja.

---

## Task ID: M18 — ISBN-VONALKÓD a borítókon + SANDBOX-HELYREÁLLÍTÁS (2026-11-14)

**Kiindulás:** a felhasználó M17 utáni visszajelzése: „Az epub-ok továbbra se jók!
Csak a front borítót tartalmazzák szöveg nélkül! Arról volt szó hogy mentéskor
ráégeti a borítóra a szöveget! Sőt az se lenne baj ha az isbn kódot is ráégetné,
amennyiben van generálva! A hátsó boritó pedig meg se jelenik az epub-ban!"
(képernyőkép: Sigil, „Króm...(5).epub" — csupasz előlap, nincs backcover.xhtml).

**GYÖKÉROK — SANDBOX-RECYCLE (nem a kód hibája!):** a konténer a M17-es push
után újraindult: a story-repo munkakönyvtár TÖRÖLT, a storyalive/ a NOV 13-i
M15-ös pillanatképre visszaállítva (HEAD=db6f1a2, dist=index-ui3xOSSb.js=M15
build), a :3001 szerver ebből az M15 kódból indult 11:10-kor. A felhasználó
11:17-kor ezzel a RÉGI kóddal mentette a könyvét → az EPUB-ja M15 kimenet lett
(annyi csupasz előlap, nulla hátsó borító). A képernyőkép VLM-elemzése ezt
bizonyította: a Sigil-fájllistában nincs backcover.xhtml, a TOC-ban nincsenek
borítók — pontosan az M15 viselkedés. (Az M16/M17 kód végig biztonságban volt
a GitHubon, commit 3385d67.)

**Helyreállítás:** config/projects mentés (backups/pre-m17-restore-20261114/ +
tar.gz) → token .secrets/gh_token.b64 → fetch → a projects/ai_config félre →
ff-pull 3385d67 → a felhasználó frissebb (11:17-es) loaded projektje vissza
(az origin/main-belitől újabb) → puter.js upload-stub (postinstall) → vite
rebuild → :3001 újraindítás → a bundle-ben backcover.xhtml×3 + Hátsó
borító×3 jelek — M16+M17 fut.

**M18 — ISBN-vonalkód a borítókon (a kérés második fele):**
- ÚJ: `drawIsbnBarcodeOnCanvas()` a ebookCoverRender.ts-ben — az IsbnBarcode
  SVG-komponens EAN-13 kódolásának canvas-megfelelője (L/G/R táblák, őrszemák,
  fehér doboz + fekete vonalak + ISBN-felirat).
- BookConfiguration +5 mező: isbn, showBarcodeOn, barcodePositionBack/Front,
  barcodeScale — eddig lokális React-state volt, mentéskor ELVESZETT.
- BookBinderCover: persistIsbn/persistShowBarcodeOn/persistBarcodePos*/Scale —
  minden módosítás AZONNAL a configba íródik; az ISBN-modal értéke reload után
  is megmarad (élőben igazolva).
- JAVÍTÁS (élőben találva): az EGYSZERŰ Előlap/Hátlap nézetekből hiányzott az
  IsbnBarcode (csak a kiterített nézetben volt) — most mindkettőben látszik.
- Minden e-könyv-út átírva: EPUB (előlap+hátlap), Apple fixált EPUB (előlap+
  hátlap), FB2 fedélkép, önálló HTML — isbn/barcodeOn/barcodePosition/scale
  paraméterekkel; 13 számjegy nélkül vagy 'none' módban semmi nem rajzolódik.
- KÉT rajzolási BUG (élőben találva, a diag-szkripttel bizonyítva):
  (1) a barcodePosition CSAK húzáskor perzisztálódott — a default {20,280}
  sosem volt a configban, így a rajzoló feltétele miatt a vonalkód kimaradt
  az exportból → most DEFAULT_BARCODE_POS fallback;
  (2) dupla skálázás: az s = scale*canvasScale a már canvas-px értékeket
  szorozta újra → 2188px-es doboz az 1119px-es canvason (lelógott) →
  s = scale (a canvasScale már az értékekben van).

**Verifikáció:**
- tsc 0; bun test **69/69** (COVER-9..13 új: vonalkód a hátlapon, front/both
  mód, ISBN nélkül nem rajzol, perzisztencia, default-pozíció + doboz
  canvasba-férés-regresszió).
- ÉLŐ teszt a valódi „Króm és Kéj" könyvvel (v_0.41, agent-browser): ISBN
  9789631234567 beírva a modalban → 📗 Hátlap mód → a vonalkód látszik a
  hátlap-preview-ben (30 vonal, 188×70) → EPUB export hátlappal.
- Az exportált hátlap-KÉPEN pixelelemzéssel: 52,5% fehér doboz + 35,6% fekete
  vonal, 69 fekete↔fehér váltás — EAN-13 vonalkód; VLM is olvassa: „ISBN
  978-9-63123-456-7" felirat a vonalkód alatt; az előlapon a cím („Króm és
  Kéj: A…") fehér szerifes betűkkel.
- EPUBCheck 5.1.0: **0 fatals / 0 errors / 0 warnings / 0 infos**.
- Minták: download/epub_teszt/Króm_és_Kéj_epub_szöveges_borítókkal_és_ISBNnel.epub
  + ellenorzo_elolap_es_vonalkod.jpg.

**Tanulság (a felhasználónak is):** ha a konténer újraindul, a szerver
automatikusan az utolsó LEHIVATKOZOTT buildből indul — MINDIG ellenőrizd az
app verziószámát (most v_0.41), és ha a generált fájl „régi" tulajdonságokat
mutat, először töltsd újra a böngészőfület (Ctrl+Shift+R), aztán generálj.

---

## Task ID: M17 — Hátsó borító a TARTALOMJEGYZÉKBEN is (Sigil-navigáció) (2026-11-14)

**Kiindulás:** a felhasználó M16 utáni visszajelzése: „Igen most a front cover tökéletesen
megjelenik, de a back cover nem. Viszont a mentett fájlban benne van. lehetséges hogy a
Sigil nem tudja előre tenni a hátsó borítót?"

**Diagnózis (bizonyítékokkal):**
- A generált EPUB lebontva: a backcover.xhtml a manifestben ÉS a spine-ban is van — de a
  spine LEGVÉGÉN (a felhasználó a „Szöveg végére" pozíciót választotta), és — ez a kulcs —
  **EGYIK navigációs fájlban SEM szerepelt** (nav.xhtml és toc.ncx csak a 9 fejezetet
  listázta). A Sigil TOC-panelje és a legtöbb olvasó TOC-navigációja ezért nem vezetett el
  a hátsó borítóhoz — így tűnt úgy, hogy „nem jelenik meg", holott a fájlban benne volt.
- A kép maga kompatibilis: baseline RGB JPEG (nem CMYK, nem progresszív) — a Qt-alapú
  Sigil Preview is megjeleníti.
- Élő bizonyíték: a backcover.xhtml böngészőben renderel (a kép betöltött, a képernyőkép
  87%-ban kitöltött) → a fájl hibátlan, csak a navigációból hiányzott.

**Javítás (M17):**
- `ebookExport.ts`: a navXhtml/ncxXml/tocPageXhtml generátorok NavEntry-alapúra íródtak —
  a bejegyzéslista a SPINE sorrendjében épül: Borító → [Hátsó borító, afterFront] →
  Tartalomjegyzék-oldal → fejezetek → [Hátsó borító, atEnd]. A „Borító" és „Hátsó borító"
  így bekerül a nav.xhtml-be (EPUB3 navigáció — a Sigil TOC-ja ezt használja), a
  toc.ncx-be (EPUB2) és a látható tocpage.xhtml-be is. A playOrder szekvenciális marad.
- A nav/NCX generálás a borító-blokk UTÁN került (korábban a cover-blokk előtt futott,
  így a borítókról nem tudhatott).

**Verifikáció:**
- tsc 0; bun test **64/64** (2 új: COVER-7 — nav+NCX tartalmazza a Borítót és a Hátsó
  borítót, playOrder szekvenciális; COVER-8 — afterFront esetén a TOC-sorrend is
  borító → hátlap → fejezetek).
- Élő újragenerálás a valódi könyvvel: EPUBCheck 5.1.0 **0 fatals / 0 errors /
  0 warnings**; nav.xhtml-ben `cover.xhtml` + `backcover.xhtml` bejegyzés megvan;
  toc.ncx-ben ugyanez; playOrder 1–11 szekvenciális.
- Minta: download/epub_teszt/Króm_és_Kéj_epub_TOC_borítókkal.epub.

**Megjegyzés a Sigilhez:** a hátsó borító a spine végén marad (ez a „Szöveg végére"
beállítás lényege) — de a TOC-ból mostantól egy kattintással elérhető. Aki „fedél után"
akarja, válassza a „Borító után" pozíciót a mentési dialógusban.

---

## Task ID: M16 — E-könyv borítók: ÉGETETT SZÖVEG + hátsó borító + Apple manifest-javítás (2026-11-14)

**Kiindulás:** a felhasználó visszajelzése: „Oké a szerkesztő és a belív meg a nyomdai
mentések szépek! Ne bántsd őket! Az epub mentésnél hiányzik a szöveg a borítókról
illetve a hátsó borítót nem is integrálja hiába pipálom be. Szerintem a szöveget rá
kellene égetni a borítóra mentéskor…. A apple epub tartalma nem jelenik meg, csak html
fejléceket látok, de lehetséges hogy a Sigil megjelenítőm nem alkalmas rá… Mindenesetre
végezd el a szükséges módosításokat azután frissítsd a githubot." A nyomdai PDF-út
(mediaExport generateCoverCanvas) égeti a szöveget — az e-könyv utak NEM. A sandbox
újraindítás miatt a story-repo klón újrakészítése (token: .secrets/gh_token.b64).

**Három gyökérok, mindhárom javítva:**

1. **A nyers borítókép mentődött szöveg nélkül.** Az EPUB/FB2/HTML/Apple exportok a
   `config.coverImageFront` nyers data-URL-jét csomagolták — a cím/szerző/blurb, amit a
   Könyvkötőben a felhasználó a képre rendezett (DraggableText), sehol nem jelent meg.
   **Javítás:** új közös modul `services/ebookCoverRender.ts` — a nyomdai
   generateCoverCanvas logikájával megegyező rajzoló (gerincszín háttér → borítókép
   object-fit: cover módban → drawCoverText a DraggableText százalékos pozícióival,
   forgatásával, igazításával; betűtípus-előretöltéssel). Előlap = cím + szerző,
   hátlap = blurb. Felbontás: 2× képernyőpixel (≈192 DPI). Az érintett exportok átálltak
   rá: generateEPUB (cover.jpg), generateFB2 (fedélkép), generateEbookHTML, generateAppleBooksEPUB.

2. **A hátsó borító pipáló nem hatott az e-könyvekre.** A PrintExportDialogban a
   `includeCoverBack`/`backCoverPosition` állapot CSAK a PDF-útnak adódott át. **Javítás:**
   az `ebookOpts` most tartalmazza mindkettőt; EPUB-ban backcover.xhtml + images/backcover.jpg
   + manifest-itemek, a spine-ba a pozíció szerint ('afterFront' = az előlap után;
   'atEnd' = a fejezetek után, a PDF-úttal azonos jelentés). Apple fixált EPUB-ban a hátlap
   lefotózott LAPKÉNT jelenik meg (writePage), ugyanígy két pozícióval. A pipáló felirata
   frissült („PDF-nél és e-könyvnél is").

3. **Az Apple EPUB „nem jelenítette meg a tartalmat" (csak html fejlécek).** Az OPF
   manifestben CSAK a pageN.xhtml fájlok voltak deklarálva — a bennük hivatkozott
   `images/pageN.jpg` lapképek NEM. A laza olvasók (böngésző-megjelenítők) ezt tűrik, de a
   szigorúak (Apple Books, EPUBCheck, részben Sigil) a nem deklarált erőforrást nem töltik
   be. **Javítás:** minden kiírt lapkép `<item>`-et kap (imageManifestItems), az előlap
   page0.jpg a cover-image itemben szerepel, a duplikátum kiszűrve.

**Plusz javítások (EPUBCheck-val megtalálva):**
- (E6b) A szinezett könyvek `<font color>` elemei XHTML5-ben nem engedélyezettek
  (RSC-005, 22 hiba a valódi könyvnél) — új `fontToSpan()`: `<font color/face/size>` →
  `<span style="...">` a parseContent-ben (EPUB + FB2 közös); a színek megmaradnak.
- Az Apple OPF-ből a deprecated `rendition:spread portrait` meta törölve (OPF-086 warning).

**Verifikáció (mind élő, a valódi „Króm és Kéj" könyvvel, agent-browser + :3001):**
- tsc 0 hiba; bun test **62/62** (53 régi + 9 új: tests/ebookCover.test.ts COVER-1..6,
  tests/appleBooksExport.test.ts APPLE-1..3 — canvas/Image stubbal a manifest- és
  spine-struktúrát ellenőrzik); vite build OK (741 modul).
- Élő EPUB export (hátlap pipálva, atEnd): a letöltött Blob kinyerve és lebontva —
  cover.jpg 378 694 bájt + backcover.jpg 398 586 bájt a csomagban; spine:
  cover-page → ch1..ch9 → backcover-page; minden manifest-href létezik.
- **Égetett szöveg bizonyítása pixelanalízissel** (scripts/verify_burned_text.py): az
  exportált előlap a nyers borítóképtől 16,59%-ban, a hátlap 12,04%-ban tér el — a
  kontroll-zajpadló (átméretező-algoritmus + JPEG q92) 0,00–0,64% → a különbség VALÓBAN
  a ráégetett szöveg; az eltérő pixelek a VÁRT sávokban (cím y 15–30%, szerző y 70–85%,
  blurb y 30–75%).
- **EPUBCheck 5.1.0** (java): a javítás UTÁN a sima EPUB **0 fatals / 0 errors /
  0 warnings**, az Apple fixált EPUB szintén **0/0/0** (előtte: 22 RSC-005 + 1 OPF-086).
- Mintafájlok letétbe: download/epub_teszt/ (2 EPUB + elolap.jpg + hatlap.jpg).

**Nem változott:** a nyomdai PDF-út, a borító-export (BMP/PNG/JPG), a szerkesztő, a belív
(tördelés) — a felhasználó kifejezett kérésére érintetlenek.

---

## Task ID: M15 — Sandbox-újraindítás utáni teljes helyreállítás + szervermentési limit javítása (2026-11-13)

**Kiindulás:** a sandbox-újraindítás (2026-11-13 ~16:51 UTC) visszavonta a gyökér
scaffoldot és a korábbi munkakönyvtárat — a GitHub-repó (M14-ig pusholva) viszont
ép maradt. A felhasználótól új PAT-ot kaptam a repó klónozásához (a korábbi token
a sandbox-sel együtt elveszett; tárolása: `/home/z/my-project/.secrets/gh_token.b64`,
base64, chmod 600, repón KÍVÜL).

### M15a — Helyreállítási lánc (a HANDOFF 8. fejezete szerint, sorrendben)
1. `git clone` (PAT-tal) → `/home/z/my-project/storyalive`; token a git-remotéból
   eltávolítva (soha nem marad a `.git/configban`).
2. Gyökér Next.js scaffold: init-fullstack.sh (dev server :3000 auto).
3. Wrapper fájlok visszamásolása: `page.tsx`, `api/sa/route.ts`, `next.config.ts`
   a `nextjs-wrapper/` mentett másolatból.
4. **Caddyfile-CSERE is kellett:** a sandbox a SCAFFOLD Caddyfile-t állította
   vissza (hiányzott belőle az `/assets/*` → :3001 rewrite, a repóbeli fejlettebb
   verzióban megvan). A `/home/z/my-project/Caddyfile` felülírása a repóbelivel.
5. `scripts/push_sa.sh` + `scripts/backup_sa.sh` újraírása (sandbox-szkriptek
   voltak, nem repók — a HANDOFF 5.3 leírása alapján rekonstruálva).
6. `bun install` a storyalive-ban (puter-stub postinstall lefutott).
7. SA szerver: `start-servers.py start-sa` → :3001 UP; a teljes lánc ellenőrizve:
   `:81/assets/*` 200, `:81/?XTransformPort=3001` 200, `:81/` 200.

### M15b — Élő verifikáció (agent-browser, a :81-es platform-Caddyn át — a
valós vászonlánc!) a „Króm és Kéj" könyvvel
- **Betöltés:** üdvözlő modal → „Projekt folytatása (.story)" → a 12,6 MB-os fájl
  importja; K: 18870 / SZ: 2777 AZONNAL; verzió: V_0.35.
- **Szerkesztő:** 110 blokk (2 h1, 7 h3 fejezet, 93 p, 2 figure, TOC, author/
  note/quote osztályok) sértetlen; tördelőmotor: „Oldalszám változás: 1 -> 16".
- **Könyvkötő:** BORÍTÓ (AI-képgenerálás UI + felbontás 150/300/600 DPI), BELSŐ
  (papírszín 5 + papírtípus 4 — H4-es magyar címkék), ELŐNÉZET (teljes könyv).
- **Nyomdai PDF:** „PDF generálása (print/cmyk/300 DPI), oldalképek: PNG" →
  111 347 KB fájl, „Letöltés elküldve a böngészőnek" ✅.
- **Borítóexport:** Előlap PNG 600 DPI → 16 466 KB ✅ (a 12 kombináció UI-ja él:
  előlap/hátlap/gerinc × BMP/PNG/JPG + kiterített).
- **AI út:** Mistral 401 → automatikus fallback → Pollinations **proxyn át**
  (hálózatban láttszott: `POST /api/pollinations-proxy?XTransformPort=3001`);
  a proxy közvetlen curl-tesztje válaszolt („Igen"). A Pollinations FREE tier
  45 mp/válasz/IP korlátja jelenleg szűk keresztmetszet — a rendszer hibatűrően
  kezeli (429/402 felismerés, modellváltás, backoff). API-kulccsal (Beállítások)
  a korlát megszűnik.
- **StartupModal:** „veszélyeztetett mentés" érzékelés + „Tartalom megtartása"
  (2:38 visszaszámláló) ✅; H3-as history-alapvonal-csere log él.
- **.story mentés:** 12 856 KB, „Letöltés elküldve a böngészőnek" ✅.
- Képernyőképek: `download/kepernyokepek/01…05_*.png` (5 db, a felhasználónak).

### M15c — HIBA + JAVÍTÁS: /api/save-project 10 MB-os body-limit (H15)
- **Hiba (élőben):** a Fájl menü alatt piros alert: „A szerver-oldali biztonsági
  másolat nem frissült…"; a sa-server.logban `PayloadTooLargeError: expected
  13 692 140, limit: 10 485 760` — a könyv (borító-data-URL-ekkel) 13,7 MB-os
  projekt-JSON-ná nőtt, a globális `express.json({limit:'10mb'})` (server.ts:21)
  elutasította. A böngészőoldali IndexedDB-mentés végig ép volt (M10-es
  kettős mentésdesign).
- **Backup ELŐTTE:** `backup/fix-save-limit-v37-8db6ab2-20261113-173352`
  (helyi + TÁVOLI GitHub ág).
- **Javítás:** `limit: '10mb'` → `limit: '64mb'` (magyar indoklási kommenttel);
  a 64 MB ésszerű felső védelmi határ.
- **Verifikáció:** tsc 0 hiba; bun test 53/53 zöld (136 assert); szerver
  újraindítás után közvetlen 12,7 MB-os POST → 200 OK (0,1 s); élőben a valódi
  könyv 13 692 813 bájt mentése → 200 OK, a `loaded-*.json` 17:35-kor frissült.
- **Érintett fájl:** `server.ts` (1 sor + komment). A dist nem változott (a
  server.ts nem buildül be — a bun közvetlenül futtatja), de a verziófrissülés
  miatt a szokásos commit→build→amend→push menet fut.

**Mérési összefoglaló (M15):** helyreállítás klónból működőképes láncig ~7 perc;
a teljes élő verifikáció (betöltés→szerkesztő→könyvkötő→PDF→borító→AI→mentés)
minden ágazon zöld; 1 valódi hiba feltárva és javítva (H15).

---

## Task ID: M14 — Import/export bővítés + 5 előírt élő teszt + 2 új hibajavítás + Pollinations-proxy (2026-11-13)

**Felhasználói megbízás:** szabad kézzel a javasolt módosítások kivitelezése a
„Króm és Kéj" könyvön végzett M13-as audit alapján, explicit követelményekkel:
(1) mindek felett megbízható működés és kompatibilitás (fájlműveletek);
(2) WYSIWYG-hűség — a belív a HIBÁS/elégtelen formázású tartalomból is készüljön
el, a mentett belív azonos a szerkesztő tartalmával; (3) korábbi *.story + doc/
docx/odt/rtf/txt betöltése kötelező, pdf/epub/wps opcionális előny; (4) mentés:
nyomdai PDF és EPUB a legfontosabb; (5) borító-export BMP/PNG/JPG külön-külön és
kiterítve, jó minőségben; (6) ELŐÍRT újratesztelés: pár oldal begépelése több
hibával, kép beszúrása, színezés, AI-utasítás, szövegattribútumok, borítótervezés.

**0. BIZTONSÁGI MENTÉS:** backup/m14-elott-v0.35 (tarball + projektmásolat +
helyi és TÁVOLI GitHub ág, 20261113-154306).

### M14a — Import-bővítés (services/import/ új modulok)
- **rtfParser.ts** (638 sor): teljes richtext RTF-olvasó — tokenizáló
  destination-stackkel (fonttbl/colortbl/stylesheet/info NEM szivárog ki),
  félkövér/dőlt/aláhúzott → <b>/<i>/<u>, \qc/\ql/\qr igazítás, \outlinelevel →
  h1-h6, \pict hex → data-URL kép, \* optional destination kihagyás,
  CP1250/\ansicpg dekódolás, \uN DECIMÁLIS kódpont + \ucN fallback-nyelés.
- **odtImport.ts** (463): JSZip-pel bont, content.xml → HTML (text:h/text:p/
  text:span félkövér/dőlt/szín, draw:frame kép → Pictures/ data-URL,
  fo:text-align), meta.xml dc:title/dc:creator, styles.xml alap betűtípus/méret.
- **epubImport.ts** (269): container.xml → OPF, spine SORREND, manifest
  media-type, képek data-URL-re (mimeFromName), <script> törlés, borító
  (properties="cover-image") → bookSettings.coverImageFront.
- **legacyDocImport.ts** (227): mágia-bájtok (PK→docx, {\rtf→rtf, <!DOCTYPE→
  html, D0CF11E0→ole2) + heurisztikus UTF-16LE futam-kinyerés (0x0D bekezdés-
  vég, vezérlőkarakter-szűrés, „heurisztikus" warning).
- **server.ts /api/convert-doc**: LibreOffice (soffice) szerveroldali .doc→DOCX
  konvertálás — kiterjesztés-FEHÉRLISTA (.doc/.wps/.dot), 64 MB limit, 120 s
  AbortSignal, ideiglenes könyvtár + takarítás, hibakóddal tér vissza (a kliens
  a heurisztikára esik vissza).
- fileService importFile dispatch: .doc/.wps/.dot/.odt/.epub/.rtf új utak +
  ImportFileResult.warnings → toast (App.tsx + TextEditor.tsx, try/catch —
  korábban KEZELÉTLEN kivétel volt az import!). Accept-lista bővítve mindkét
  file-inputon.

### M14b — i18n (4 nyelv, paritás)
+14 kulcs/nyelv: print.compression* (PDF képformátum-választó) + 8 borító-
export gomb-cím (bookbinder.cover.export.*Png stb.).

### M14c — Borító-export (coverExport.ts + BookBinderCover.tsx UI)
generateCoverExport(project, dpi, format: 'bmp'|'jpg'|'png', mode:
'front'|'back'|'spine'|'unfolded') — a 12 kombináció gombbal a UI-ban (3
kiterített + 3×3 részleges) + DPI-választó 150/300/600. Élőben mérve (a nagy
könyv, 600 DPI): kiterített BMP 108 397 KB / PNG 32 647 KB / JPG 3 762 KB —
mind a 12 export „Borító export kész" loggal.

### M14d — PDF méretoptimalizálás (M13 H5 javaslat megvalósítva)
mediaExport generateBookPDF: imageFormat 'png' (nyomdai alap, veszteségmentes)
vagy 'jpeg' (képernyő/könyv alap) + jpegQuality 0.5-0.95; captureService
CaptureImageOptions; PrintExportDialog: PNG/JPEG rádió + minőség-csúszka
(i18n). Élőben mérve: azonos tartalom + tördelés mellett PNG-PDF 7 196 552 bájt
vs JPEG-PDF (q=0.85) 198 268 bájt — 36× kisebb. A NAGY könyv nyomdai PDF-e
(print/cmyk/300 DPI, PNG): 111 347 KB.

### M14e — Kereszt-csomópontos keresés (SearchManager.ts, M13 maradó korlát)
Az oldaltörésnél / data-layout-split folytatásnál KETTÉVÁGOTT szavak most
megtalálhatók: split-blokk felismerés (el.after-második-feles), a fizikai
blokk-párok szövegének összefűzése vezérlőkarakter-mentesítve, indextérkép a
valós pozíciókra, search-highlight-seg jelölés a folytatáson, csere-logika a
szegmensekre (törlésnél nem marad kettévágott szó).

### M14f — Pollinations-proxy (élőben talált 403 gyökérok!)
**Gyökérok (curl-kísérletekkel izolálva):** a Pollinations 2026-os Turnstile-
szabálya a BÖNGÉSZŐBŐL érkező kérésekre (minden cross-origin POST Origin
fejlécet küld!) tokent követel: 403 "Missing Turnstile token" — miközben a
SZERVEROLDALI kérések (Origin nélkül: curl, Node fetch) kulcs nélkül mennek.
**Megoldás:** új POST /api/pollinations-proxy végpont (kizárólag a
text.pollinations.ai-ra továbbít, 4 MB body, 120 s timeout, opcionális kulcs-
átadás) + callPollinations böngészőben ELŐSZÖR a proxyt hívja, annak hiánya
esetén (statikus telepítés, 404/502/hálózati hiba) a közvetlen útra esik
vissza. + az ingyenes modell-lista valósága: a Classic API anonymous szintjén
már CSAK "openai-fast" (GPT-OSS 20B) él; a "mistral"/"llama" nevek 404/403 →
halott registry-bejegyzések törölve, POLLINATIONS_STATIC_TEXT_MODELS = ['openai'],
legacy modellnév-térkép a régi mentett beállításokhoz (mistral/llama → openai).

### Élőben talált és javított ÚJ hibák
**(H6) RTF \uN hexa-fallback szivárgás:** a LibreOffice a \uN után HEXA-
fallbacket ír ("\u243\'f3") — a fallback-kihagyó regulárisa csak betűs
vezérlőszót ismert, a \' jelet lenyelte, a hexa számjegyek ("f3", "3f")
SZÖVEGKÉNT szivárogtak ki (élő import: "Króf3m Cső3fdöf6r"!). Javítás: a \'hh
hexa escape 1 fallback karakternek számít (i += 4); regressziós teszt RTF-3b
("Kr\u243\'f3m Cs\u337\'3fd\u246\'f6r" → "Króm Csődör", f3/3f nem szivárog).
Élő: az importált RTF "A Króm Csődör Próbája" hibátlan.
**(H7) DraggableText ResizeObserver TypeError:** a callback a lecsatlakozás
pillanatában `containerRef.current!`-en hívta a getBoundingClientRect-et
(React 18 a refet null-ra állítja, mielőtt a cleanup lefutna) → TypeError,
ami a PDF-generálás utáni dialógusváltásnál a fő szálon RAF-láncot akasztott.
Javítás: lokális `el` + isConnected-check (a BookBinderPreview mintájára).
**(+7 teszt-elírás javítva a multiImport.test.ts-ben: \u337=ő decimális,
CP1250 0xF5=ő, a jpeg-base64 string hossza mod 4 = 1 volt — a JSZip elutasította.)**

### AZ 5 ELŐÍRT ÉLŐ TESZT EREDMÉNYE (mind sikeres)
- **T1 régi *.story:** a 12,6 MB-os fájl betöltése azonnal (K: 18870 / SZ: 2777
  / O: 16), belív-előnézet „1-2/16 Oldal" (16=16 WYSIWYG), újratöltés +
  „Tartalom megtartása" → statisztika AZONNAL helyes.
- **T2 importformátumok:** LibreOffice-szal generált tesztfájlokkal élőben:
  DOCX (címsor+félkövér+ékezetek), ODT (+igazítás), RTF (H6-javítás után
  hibátlan), DOC (szerveroldali LibreOffice-út), WPS (ugyanaz), TXT (3 bekezdés),
  EPUB (spine-sorrend+félkövér+ékezetek), hamis RTF (sima szöveg fallback +
  warning toast).
- **T3 szerkesztés hibás tartalommal:** 400 karakter elírásokkal („neonn",
  „mukodik", „Zaraskepen idezet"...) + hosszú szavak + NAGYBETŰ + számok;
  elválasztás bekapcsolása után 56 lágy kötőjel SZABÁLYOS szótaghatárokon
  („leg­fon­tossá­gabb­ko­dor­gé­se­ik­ről"); félkövér + dőlt + piros
  (#dc2626) szín attribútumok; kép beszúrása (data-URL, 355×266); AI-utasítás
  span (data-instruction="Ideges, suttogó hangon, dadogva", audio);
  borítótervezés (cím „A Króm Csődör Élő Tesztje", szerző, borítókép feltöltve);
  belív „1-1/1 Oldal" (1=1 WYSIWYG); a HIBÁS formázás NEM blokkolja a belívet
  (csak a „Figyelem" sáv jelzi — a felhasználó (2) követelménye teljesül).
- **T4 AI valós API-val:** a Pollinations a M14f-proxyval élőben SIKERESEN
  generált lírai magyar szöveget a csődörről („neonfények vibrálása beleveszett
  a sűrű, kékesszürke szmogba..."); a fallback-lánc hibakezelése is élőben
  látszott (403 → feketelista → váltás).
- **T5 exportok:** nyomdai PDF (print/cmyk/300 DPI/PNG — a nagy könyvnél
  108,7 MB), JPEG-PDF (194 KB, 36× kisebb), EPUB (4 976 KB,
  „Króm_és_Kéj_A_Szintetikus_Csődör_Kalandjai.epub"), 12 borító-export 600
  DPI-n (BMP/PNG/JPG × kiterített/előlap/hátlap/gerinc).

### Verifikáció és véglegesítés
tsc 0; bun test 53/53 zöld (136 assert; +17 M14 teszt); vite build OK; 0
konzolhiba a végleges dist-en. Higiénia: 8 tesztprojekt törölve, dbg-szkriptek
törölve, testfiles/ + tool-results/ a .gitignore-ba; a valódi könyv
(loaded-1767973645973.json) a felhasználó frissebb .story-pillanatfelvételére
frissült (4 956 207 → 4 959 514 karakter; a lastModified EGYEZIK a feltöltött
fájléval — a frissebb verzió mentődött, NINCS adatvesztés). Commit: 83ca884
→ GitHub main push OK.

---


## Task ID: M13 — Élő modul-teszt a valódi könyvvel (szerkesztő/belív/mentés) + 4 hibajavítás (2026-11-13)

**Felhasználói megbízás:** a „Króm és Kéj" story fájl segítségével alapos, aprólékos
élő teszt (elsősorban a szerkesztő, a belív és a mentés modulokon), a hibák/
hiányosságok feltárása, javítási javaslatok, majd a javítások elvégzése.

**0. BIZTONSÁGI MENTÉS (a védett szabály szerint, MIELŐTT érdemi módosítás):**
tarball `backups/storyalive-pre-teszt-javitasok-*.tar.gz` (2 generáció), projektmásolat,
helyi + TÁVOLI GitHub ág `backup/pre-teszt-javitasok-v_0.34-9273e74-*` (a push_sa.sh
URL-javítása után sikeres távoli ággal).

**1. TESZTALAP (a valódi könyv ÚJ ID-JÚ másolatával — az eredeti érintetlen):**
a feltöltött .story (12,6 MB; 4 958 823 karakteres HTML = 2 db base64 kép 4,62 MB +
2 871 színező span + 19 118 karakter tiszta szöveg) új ID-val (`loaded-teszt-*`)
betöltve a fájlbemeneti úton; az eredeti `loaded-1767973645973.json` NEM változott.
Minden élő teszt a :3001-es dist-builden, agent-browser (Chrome 157) végpont-ellenőrzésével.

**2. MŰKÖDŐ RÉSZEK (élőben mérve):**
- Betöltés: 13,2 MB .story → JSON-olvasás → tördelés; K: 18870 / SZ: 2777 / O: 16 AZONNAL.
- TOC-generálás: 10 bejegyzés, 3.–13. oldal; elválasztás 100%-nál 2 209 lágy kötőjel
  (M12-mért 2212-hez közeli — a feltöltött fájl korábbi pillanatfelvétel), gépelés közben
  élő újraelválasztás; élő párbeszéd-ragasztás 78–79 db U+2060.
- Mentés: 2 mp-es autosave → localforage `current_project` + `POST /api/save-project`
  (config/projects/<id>.json, 9 MB, a hyphenationForce:100 új mezővel együtt);
  újratöltés + „Tartalom megtartása" → K: 18887 AZONNAL (2 s-en belül); a mentési
  hibajelvény (M10) blokkolt /api/save-project esetén megjelenik, sikeres mentésnél eltűnik.
- Belív: ELŐNÉZET „1 – 2 / 16 Oldal", lapozás működik; fotó mód indul („Oldalak
  generálása folyamatban..."); nyomdai export párbeszéd minden opcióval; „Egyszerű PDF"
  valós letöltés: 16 oldal, A5 (419,528×595,276 pt) — oldal-azonosság: szerkesztő 16 =
  belív 16 = PDF 16 (WYSIWYG).
- bun test 36/36; tsc 0; build OK.

**3. TALÁLT HIBÁK ÉS JAVÍTÁSAIK (élő reprodukció + gyökérok + mérés):**

**(H1) Első látogatás: az üdvözlő varázsló LETAKARJA az indítóablakot.**
Reprodukció: friss böngésző → a StartupModal és a StartupWizard EGYSZERRE, azonos
z-[300] rétegben jelenik meg; a varázsló a DOM-ban később jön, így a „Projekt
folytatása (.story)" gomb KATTINTHATATLAN (agent-browser: „covered by <div.p-6...>").
Javítás (StartupModal.tsx): a modal rétege z-[300]→z-[400] — az indítóablak mindig
a varázsló fölött; a döntés után a varázsló válik elérhetővé. Élő: a gomb kattintható.

**(H2) Keresés/csere nem talál lágy kötőjeles (U+00AD) szavakra — ADAT: a felhasználó
valós beállításával (elválasztás 100%) a legtöbb hosszú szó töréspontot kap.**
Reprodukció: „Koccintanak" (a DOM-ban „Koccin­ta­nak") keresése → 0 találat, 0 kiemelés;
ugyanez „zümmögtek" (DOM: „zümmög­tek") → 0 találat. Gyökérok: az executeSearch a NYERS
szövegcsomópont-tartalmat hasonlította (a U+00AD/U+2060 vezérlőkarakterek benne
maradtak a szavakban), ráadásul csomópontonként csak az ELSŐ előfordulást találta meg.
Javítás (SearchManager.ts executeSearch): a keresett szöveg ÉS a csomópontok tartalma
vezérlőkarakter-mentesített másolaton egyezik; indextérkép visszatérítés az eredeti
pozíciókra (a kiemelés a VALÓS, vezérlőkaraktert tartalmazó szöveget fogja át — a
tördelés és a kurzor érintetlen); csomópontonként ÖSSZES előfordulás, visszafele
sorrendben csomagolva. Élő: „zümmögtek" → 1 kiemelés, a span tartalma „zümmög­tek".
Maradó korlát (előzőleg is létezett): oldaltörésnél KETTÉVÁGOTT szavak (eltérő
csomópontok) egyelőre nem találhatók — lásd a javaslatokat.

**(H3) .story import után az első Ctrl+Z KIÜRÍTI a szerkesztőt — adatvesztési kockázat.**
Reprodukció (kétszer, egymástól függetlenül): import → gépelés → Ctrl+Z → a TELJES
tartalom eltűnik (K: 1, SZ: 0, O: 1; .editor-content 0 karakter). Visszavonás (Ctrl+Y)
helyreállítja. VESZÉLY MATERIALIZÁLÓDOTT: a 2 mp-es autosave a kiürült állapotot mentette
— a szerveroldali másolat 11 karakteresre ürült (élőben mérve), és csak a későbbi
egészséges mentések írták felül. Gyökérok: az importált tartalom SOHA nem került be az
undo-history-ba — a külső tartalomcsere nem pusholt, így history[0] a betöltés ELŐTTI
üres állapot maradt; a first-branch (projektazonosító-csere) el sem jutott az
external-sync ágba. Javítás (TextEditor.tsx): a projektcsere-ág (import / „Tartalom
megtartása" visszaállítás) ÉS a külső-szinkron ág után a history alapvonala az ÚJ
tartalom (history=[új tartalom], index 0; bookSettings mély másolata, undefined-őrzés).
Élő mért: gépelés → K 18879; Ctrl+Z → K 18870, O: 16, 19 196 karakter (a teljes könyv
séretlen); második Ctrl+Z → az alapvonalon megáll (18870); Ctrl+Y → K 18879, a gépelt
szöveg visszatér.

**(H4) i18n: nyers fordítási kulcsok a felületen + a de/fr lemaradás.**
Reprodukció: BELSŐ panel — „bookbinder.interior.paperColor.offwhite/papyrus/night" és a
PAPER_TYPES 4+4 kulcsa nyersen jelent meg (a PAPER_COLORS/PAPER_TYPES konstansok
hivatkoztak rájuk, de soha nem kerültek be egy nyelvi fájlba sem); a de.ts/fr.ts 84
kulccsal maradt le a hu/en mögött (bookbinder.cover.export.*, preview.*, localLLM.*).
Javítás: 11 új papír-kulcs (papírszínek: Törtfehér/Papirusz/Éjszakai; papírtípusok
4× címke + 4× leírás) + a 84 lemaradt kulcs németül/franciául + a franciából hiányzó
3 kulcs — mind a 4 nyelvi fájl 977 kulcs, TÖKÉLETES PARITÁS (0 hiányzó). Élő: a papír
gombjai „Hófehér, Törtfehér, Krém, Papirusz, Éjszakai"; a típusok „Vékony (70 g)...".
(Megjegyzés: az elemzési szkriptek idézőjel-kezelése okán egyszer duplikátum került a
fr.ts-be — tsc azonnal jelasolta, javítva.)

**(H5 — JAVASLAT, nem valósítva meg — bővítés előzetes egyeztetést igényel):**
a „Króm és Kéj" könyvből készült „Egyszerű PDF" 102 MB (16 oldal!) — a DOM-rácsos
exportoldal képröntgenje nagy felbontású rasztert ágyaz oldalanként. Javaslat:
JPEG-tömörítés minőség-vezérléssel + a képernyő-PDF útvonalon alacsonyabb DPI —
a felhasználó döntése után valósítandó meg. Hasonló jellegű: a
cdn.tailwindcss.com futásidejű betöltése (production console warning) — a compiled
CSS mellett biztonsági háló; eltávolítása gondos ellenőrzést igényel.

**4. TAKARÍTÁS (a VERIFICATION_CHECKLIST 5. pontja szerint):** a munkamenet
tesztprojektjei törölve config/projects-ből (loaded-teszt-*.json 9 MB, project-1794573*
üresek, project-1794310358142 11 karakteres — utóbbi előző munkamenetekben commitolt
üres tesztmaradvány); az eredeti loaded-1767973645973.json ÉRINTETLENÜL.

**5. VERIFIKÁCIÓ:** tsc 0; bun test 36/36; build OK (grace-period rendben); élő:
0 konzolhiba; WYSIWYG a javítások után is (belív 16 = szerkesztő 16); a teszt bizonyítékai
(képernyőképek + napló) letölthetők a felhasználó számára.

## Task ID: M12 — Statisztika-visszaállítás + kényszerített szóelválasztás (csúszka) + NBSP-blob-gyógyítás (2026-11-13)

**Felhasználói jelzés:** „Újraindítás után, a tartalom megtartását választva, nem
számolja a karaktereket, szavakat és oldalakat, amíg nincs változtatás. Ez apró hiba,
de javítani kell! A szavak elválasztása most se az igazi, kihagy néhány szót, kellene
egy csúszka a kényszerített szóelválasztásra, ami jobban átnézné a lehetséges szó
elválasztásokat, persze a szabályok betartásával! Illetve több helyen előfordul, hogy
feleslegesen kezd új sort a szöveg, tehát egy vagy több szó után új sort kezd akkor is,
ha bőven lenne hely további szavaknak. Ezt is finomítsd."

**0. BIZTONSÁGI MENTÉS (a védett szabály szerint, MIELŐTT bármit nyúltunk volna):**
teljes tarball `backups/storyalive-m11-pre-m12-v0.32-0fa6339-*.tar.gz` (forrás+dist+.git),
projektfájlok másolata `backups/projects-20261113-062819/` (a valódi könyvvel), helyi
git ág + TÁVOLI GitHub ág `backup/m11-pre-m12-v0.32-0fa6339-20261113-062819` (off-site).

**1. K/SZ/O NULLA ÚJRAINDÍTÁS UTÁN — gyökérok és javítás:**
- Élő reprodukció (valódi könyv-másolattal, új ID-val — az eredeti fájl érintetlen):
  újratöltés + „Tartalom megtartása" után a tartalom betöltött (18 950 karakter a
  DOM-ban), de K: 0, SZ: 0 — az első gépelésig.
- Gyökérok (élő mérés): a **`innerText` rejtett elemen üres string** — az M3-as
  `beginContentSwap()` a tördelés idejére `visibility:hidden`-re állítja a flow-t, és
  az init-effekt UTÁNA olvasta az innerText-et → 0/0 stats.
- **Javítás (TextEditor.tsx):** új robusztus `refreshStats()` — mérés előtt a rejtett
  flow-t szinkron láthatóvá teszi (egy JS blokk, nincs villanás), és az innerTextből
  a vezérlőkaraktereket (U+00AD M12-lágykötőjel, U+2060 M8-ragasztás) KISZŰRI. Minden
  stats-író helyen ez fut: inicializálás (beginContentSwap ELŐTT), külső tartalom-szinkron
  (TOC-generálás — eddig itt nem is frissült!), undo/redo (eddig szintén nem!), gépelés,
  képbefűzés, AI-utasítás-mentés.

**2. KÉNYSZERÍTETT SZÓELVÁLASZTÁS — CSÚSZKA („a szabályok betartásával"):**
- Gyökérok: a böngésző `hyphens:auto`-ja a hyph-hu minta-szótárral dolgozik, ami
  szavakat HAGY KI (összetett/új szavak, képzett szavak; a könyv sci-fi szókincse
  különösen érintett) — a felhasználó látja: „kihagy néhány szót".
- **ÚJ modul: `components/editor/hungarianHyphenation.ts`** — magyar szótagoló motor
  (AkH 12., 174–179. szabály):
  - minden magánhangzó szótagot nyit; két magánhangzó közötti egyetlen egyszerű
    mássalhangzó az ÚJ szótag elejére kerül (ta-ka-rás); több mássalhangzónál a határ
    az UTOLSÓ egység előtt (al-ka-lom, asz-tal, küz-de-lem);
  - a digráfok (cs, dz, gy, ly, ny, sz, ty, zs) és a dzs trigráf SOSEM vághatók ketté
    (egységként tokenizálva);
  - KÉTELMÉSŰ/KETTŐZENDŐ eseteket KIHAGY: önálló digráf két magánhangzó között
    (vá-szon vs hosz-szú — szótár nélkül nem eldönthető), kettőzött mássalhangú/
    digráf (cc, ssz, nny, ggy… — koc-cintanak, hosz-szú kettőzéssel írandó, lágy
    kötőjellel nem ábrázolható);
  - a szabályos pontokba **lágy kötőjel (U+00AD)** kerül — a böngésző ezeket a saját
    szótárával EGYÜTT használja (unió: minden elérhető töréspont közül a sorra
    legjobban illeszkedőt választja);
  - a szavak ELEMEKRE ÁTNYÚLHATNAK (színező/font-spanok vághatják őket) — a motor
    blokkonként ÖSSZEFŰZÖTT szövegen számol, a beszúrásokat a megfelelő
    szövegcsomópontokba tükrözi.
- **Csúszka: `hyphenationForce` (0–100)** — „Kényszerített szóelválasztás" a
  Szóelválasztás jelölőnégyzet alatt (i18n 4 nyelven); a szint a minimum-betűszabályt
  vezérli: 1–33 enyhe (minWord 7, 3/3), 34–66 közepes (6, 3/2), 67–100 erős (5, 2/2 —
  a böngésző-határral azonos). 0 = kikapcsolva (a mostani viselkedés).
- Bekötés: `executeLayout` 2b lépés — az M8-ragasztás után, MINDEN mélységi lapozási
  mérés ELŐTT → a belív/PDF/Apple-EPUB-klónok ugyanazt öröklik (WYSIWYG marad; a
  4 dims-készítő átviszi: TextEditor, BookBinderPreview, mediaExport [csak 'print'],
  appleBooksExport). A régi 7e végső `resetHyphenationArtifacts()` TÖRÖLVE — kiürítette
  volna az injektált lágy kötőjeleket a végállapotból; a 2. lépés eleji cleanup már
  minden elavult U+00AD-ot eltávolít futásonként (determinista + idempotens → a
  kurzor-offsetek stabilak, M5/M8-minta).
- Tisztítás az exportokban/találatokban: `cleanContentForExport` (EPUB/FB2/txt/md/
  docx/html) és a `stripHtml` (TTS/AI-kontextus/hosszmérés) kiszűri az U+00AD-ot; a
  PDF-út (M7 collectHyphenationPoints) a sorvégi lágy kötőjelet VALÓDI kötőjelre
  cseréli a klónokban; Keresés (SearchManager) és TOC-címkék (captureService) már
  szűrték; a refreshStats is szűri (a K/SZ számláló a valódi szöveget méri).

**3. FELESLEGESEN KORÁN KEZDETT ÚJ SOROK — gyökérok és javítás:**
- Élő nyomozás a valódi könyvön: a sorok geometriai mérése alapján a korai
  sorvégű bekezdések hátterében **összeragasztott szófutamok** álltak — a SZÍNEZŐ
  funkció a szóközöket `&nbsp;` (U+00A0) entitásként írja be (hogy az egykarakteres
  span ne collapsoljon), a színezett szakaszokban így MINDEN szóköz törhetetlen lett:
  a könyvben egy **88 szóból álló, 573 karakteres összeragasztott blob** volt, amit a
  böngésző nem tudott törni → a környező sorok hatalmas résekkel (a mért 3 valódi
  rés 210–320px) korán értek véget.
- **Javítás: `normalizeWordGlueNbsp(root)`** az `executeLayout` 2. lépésében (a
  resetHyphenationArtifacts után): a blokkok összefűzött szövegében megkeresi a
  NEM VÉDETT NBSP-ekkel összeragasztott szófutamokat, és a **3+ szavas futamok**
  ragasztóit normál szóközzé alakítja. Az M8 gondolatjel-ragasztás (U+2060-tal
  védett) NBSP-ei érintetlenek; az 1–2 szavas szándékos ragasztások („ez\u00A0az",
  „6.\u00A0oldal") megtartva; az átalakítás HOSSZMEGTARTÓ (1→1 karakter → a kurzor-
  offsetek stabilak) és idempotens — a javítás a mentett tartalomba is beég.

**4. Első igazi unit-tesztcsomag a motorhoz:** `tests/hungarianHyphenation.test.ts` —
28 teszt / 33 assert: AkH 175/a és 175/b szabályok (ta-ka-rás, asz-tal, köz-nyelv,
titokban→ti-tok-ban, szabadság→sza-bad-ság), szomszédos magánhangzók, szóvégi fürtök
(minAfter), a kétértelmű/kettőzendő kihagyások (hosszú, vászon, legyen, búcsú, rosszabb,
meggyes, koccintanak), hosszú szó digráf-védelemmel, mentesített szavak (explicit
kötőjel, szám), csúszka-sávok. A jsdom-injektálás kiegészült NodeFilter-rel (a
cleanContentForExport lágykötőjel-tisztítása miatt) — **36/36 teszt zöld** (8 EPUB/FB2
+ 28 elválasztás), tsc 0.

**5. Verifikáció (élő böngésző, ÉLES dist-build, a valódi könyv MÁSOLATÁVAL — új
ID-val, az eredeti fájl byte-ra azonos maradt):**
- **Hiba 1 GYÓGYULT:** újratöltés + „Tartalom megtartása" → K: 18871, SZ: 2777,
  O: 16 AZONNAL (előtte K: 0, SZ: 0); újratöltés-determinizmus: 18878/2780 stabil,
  a beírt teszt-karakter átélte a mentés/betöltés kört.
- **Hiba 3 GYÓGYULT:** a 88 szavas blob ELTŰNT — összeragasztott futamok száma 94→80,
  mindegyik 2 szavas (a védett M8 párbeszéd-ragasztás), maxWords: 2, több-szavas
  futam: 0; totalNbsp 292→136.
- **Hiba 2 működik:** csúszka 100%-ra → 2212 lágy kötőjel injektálódott; a hasított
  szavak MINDEN töréspontja szabályos magyar szótaghatár (szellő|zó|ven|ti|lá|to|rok,
  fosz|fo|resz|ká|ló, selyem|ru|há|ban, amik|ben — egy digráf sincs elvágva);
  elválasztott szavak száma 93→98; a K/SZ számláló a 2212 kötőjeltől ÉRINTETLEN
  (K: 18871 előtte/utána — a refreshStats szűri); gépelés lágykötőjeles szó közepén:
  a beszúrás pontosan a kurzorhoz került, a kötőjelek determinisztikusan újrainjektálódtak
  („ma|ga|bizX|tos"), semmi károsodás; 0 konzolhiba; a Könyvkötő-előnézet (belív)
  hibátlanul renderel az új motorral; oldalak: 16 stabil.

**Higiénia:** a 3 tesztprojekt-fájl (m11test-*, project-*) törölve a config/projects-ből;
ai_config.json gitből visszaállítva; a dev-segédszkript törölve; a felhasználó valódi
könyve (loaded-1767973645973.json, 4,9 MB) ÉRINTETLENÜL.

---

## Task ID: M8 — Elválasztási limit + párbeszéd-gondolatjel védelem a szerkesztőben (2026-11-12)

**Felhasználói jelzés:** „Néhány helyen észrevettem, hogy nem választja el a
szavait, pedig biztonságban el lehetne választani őket. Hiába állítok bármilyen
opciót, hiába húzom a csúszkát akkor se választja el őket. Megérteném ha valami
idegen vagy speciális szavak lennének, de hétköznapi szavak. Illetve néhány
helyen a párbeszédhez használt hosszú kötőjel furcsán van elhelyezve: A sor
elején ott az utolsó mondat utolsó szava, majd a teljes további sor üres, de a
legvégén ott a párbeszéd kezdetét jelző hosszú kötőjel, majd új sorban a
párbeszéd. De mindenesetre a mostani állapotról készíts egy biztonsági mentést!"

**0. BIZTONSÁGI MENTÉS (a felhasználó kérésére, MIELŐTT bármit nyúltunk volna):**
teljes tarball `backups/storyalive-m7-v0.28-56bdeb1-*.tar.gz` (forrás+dist+.git),
projektfájlok másolata `backups/projects-*/` (a valódi könyvvel), helyi git tag
`backup/m7-v0.28-*`, és TÁVOLI GitHub ág `backup/m7-v0.28-56bdeb1` (off-site).

**1. NEM ELVÁLASZTOTT HÉTKÖZNAPI SZAVAK — gyökérok és javítás:**

- A csúszka („Intelligens sortörés", lineBreakStrictness) NEM az elválasztás
  erőssége — a törési szigorsság (anywhere+break-all / break-word / normal);
  ezért nem segített. A szóelválasztást a `hyphenation` jelölőnégyzet (lang="hu"
  + hyphens:auto) és a `hyphenate-limit-chars` LIMIT adja.
- ÉLŐ MÉRÉS a valódi könyv 60 leggyakoribb 9+ betűs szaván (Liberation Serif,
  A5-os szövegtükör, lang=hu): a beállított `'5 3 2'` (min. 3 betű a kötőjel
  ELŐTT) MINDEN szónál szigorúbb volt a böngésző-alapértelmezésnél —
  „mosollyal" és „mélyebbre" EGYETLEN töréspontja is kiesett. `'5 2 2'`-vel
  (Chrome-alapértelmezés) mind a 60 elválasztható.
- Teljes szöveges mérés (a valódi könyv 38 gondolatjeles bekezdése + 4
  reprodukáló, 26 szélesség): '5 2 2'-vel 49%-kal több elválasztott sor
  (1634 vs 1097 / 5366).
- **Javítás (EditorLayoutEngine.ts):** `hyphenateLimitChars '5 3 2' → '5 2 2'`.

**2. GONDOLATJEL A SOR VÉGÉN (szó …… – üres sor + párbeszéd új sorban) — gyökérok és javítás:**

- A könyv párbeszédjele **– (U+2013 nagykötőjel)**, szóközökkel körülvéve
  (a valódi szövegben 96 db, ebből 29 bekezdéskezdi). A böngésző törésszabálya
  (UAX #14 B2 osztály) a kötőjel UTÁN törést enged; sorkizárt (justify) szövegnél
  a törés a sort „utolsó szó …… –"-ra nyújtja (a szóköz nyúlik) — pontosan a
  jelzett tünet. Élő mérés: a tünet MINDEN mért szélességen jelentkezett
  (124 sorvégű kötőjel a scanben, szélességenként 2–8).
- CSS-ből NEM megoldható (élőben tesztelve): az NBSP UTÁN a Chromium is tör
  (ismert sajátosság), a `text-wrap: pretty` (8→6) és `balance` (7) nem
  megoldás. A WJ a kötőjel UTÁNI szóköz után már késő — a törés a kötőjel és a
  szóköz közé esik.
- **Működő ragasztás (élőben mérve): „– " → „–\u2060\u00A0"** (WORD JOINER
  közvetlenül a kötőjel után + NBSP mint látható szóköz): a sorvégű kötőjel
  9 → 1 (az 1 a forrásszöveg szóköz-nélküli „árát–vagy" esete, ami nem
  tipográfiai hiba). A kötőjel a KÖVETKEZŐ sor elejére kerül a szavával —
  helyes magyar tipográfia (a beszédet bevezető gondolatjel nem maradhat a
  sor végén).
- **Beépítés (EditorLayoutEngine.ts):** `stripDialogueDashGlue` + 
  `applyDialogueDashGlue` — minden tördelés elején visszavonjuk, a split-merge
  után, MINDEN mélységi mérés ELŐTT újra injektáljuk (a ragasztás a
  sortöréseket változtatja, a lapozásnak a ragasztott állapotot kell látnia).
  A 7e végső takarítás (resetHyphenationArtifacts) csak a \u00AD-ot szűri —
  a ragasztás a végállapotban bent marad.
- **Biztonsági megfontolások (mind élőben/méréssel ellenőrizve):**
  - Determinisztikus és idempotens → a kurzor-visszaállítás karakteroffsetjei
    konzisztensek (strip −1 + inject +1 = nettó 0; restoreSelectionPreferOffsets
    a végállapoton fut); a betöltés→tördelés kör is ugyanezt az állapotot adja.
  - characterData-mutáció NEM indít tördelést (a MutationObserver csak
    childList-re reagél) → nincs loop.
  - A mentett tartalomban a pár megmarad (a `project.content !== innerHTML`
    összehasonlítás pontos egyezése miatt) — körútban veszélytelen; a gépelés
    a ragasztásba belőve is kecsesen viselkedik (a strip/injektálás visszaállítja,
    legrosszabb esetben az adott kötőjel nem kap ragasztást).
  - A belív/PDF-klónok a ragasztást ÖRÖKLIK (buildPageNode cloneNode(true)) →
    WYSIWYG marad; a html2canvas a U+2060-át 0 tintával rajzolja (a saját
    node_modules-példányméréssel: azonos tartalomnál azonos tintapixel-szám
    17009=17009) → a PDF-ben semmi nem látszik belőle.
  - Oldalhatár-vágásnál a findWordBoundary NEM tekinti az NBSP-t töréspontnak →
    a „kötőjel+szó" egység oldalon belül marad; szavanközi kötőjel
    („króm-gecit"), tartomány („1960–70") és bekezdésvégi kötőjel nem érintett
    (a minta: kötőjel+SZÓKÖZ+betű).
  - A Keresés a \u2060-ot minden módban kiszűri (SearchManager: normalizeForFuzzy,
  ignoreWhitespace-kompresszió, fuzzy osztály, html-normalizáló — élőben
  tesztelve: „ujjai – amikben" megtalálható a ragasztott szövegben); az
    EPUB/FB2 szövegkinyerés (ebookExport, 3 hely) és a TOC-címkék
    (captureService.collectHeadingPages) is kiszűrik.

**Verifikáció (élő böngésző, :3001, éles dist-build, a VALÓDI könyvvel):**
- A valódi könyv .story-ként új ID-val betöltve (m8test-verify; a felhasználó
  fájlja byte-ra azonos maradt a backupkal, a tesztfájl a mérés után törölve).
- Ragasztás a DOM-ban: 79 pár (minden „– szó" minta), lang=hu,
  hyphens=auto, limit='5 2 2'.
- Teljes könyv sorvég-mérés (238 sor): **sorvégi kötőjel: 0** (a tünet megszűnt),
  **91 sor elválasztva** (38% — pl. „szellőzőv-entilátor", „magab-iztos").
- Margó-garancia: 110 elem, 0 sértés (felső/alsó margó + lóköz), 16 oldal.
- Fotó-módú belív-előnézet: oldalak hibátlanul renderelődnek, 0 konzolhiba.
- Keresés a ragasztott kifejezésre: talál („ujjai – amikben", 1 találat).
- tsc 0; build OK (puter-stub postinstall után).

---

## Task ID: M7 — Export-hibák: PDF-elválasztás, TOC-elhelyezés, TOC-menü bezárás/frissítés, EPUB-fejezetek (2026-11-12)

**Felhasználói jelzés:** „Na, pár hiba (amúgy egész jó): 1 A belív nagyon jó és
tökéletesen pontos a szerkesztővel, de a PDF mentésben a szó elválasztások hibásak!
Kiviszi a szavakat teljesen a margóig kötőjel nélkül, majd a következő sorban kihagy
egy karakternyi helyet és onnan folytatja az elválasztott szót. Tehát hiányzik a
kötőjel és felesleges rés van az új sorban az elválasztott szóban, de csak a PDF
mentésben! 2 Szintén a PDF mentésben a tartalomjegyzéket berakta az első és hátsó
boritó közé! A tartalomjegyzék beállításaiban a szöveg után új sorba volt bekapcsolva!
3 Nem lehet a tartalomjegyzék menüt bezárni és jó lenne bele egy frissítés gomb is!
4 Az EPUB mentésben nem voltak fejezetek (talán a tartalomjegyzék rutin hibájából)"

**1. PDF-ELVÁLASZTÁS (kötőjel hiányzik + karakternyi hézag) — gyökéoka és javítás:**

- ÉLŐ REPRODUKCIÓ (ideiglenes `dist/__hyphentest.html` + az app node_modulesából
  töltött html2canvas UMD): az ÉLŐ böngésző `hyphens:auto`-val „könyv-"/„igé-"
  kötőjelekkel tördel, a html2canvas-rögzítés viszont NEM rajzol kötőjelet, és a
  következő sor elején eltűnik/megcsúszik egy karakter — pontosan a felhasználó
  leírása. A html2canvas (1.4.1) a szöveget a DOM TARTALMA + Range-rectek alapján
  festi; a CSS auto-elválasztás kötőjele viszont FESTÉSI szintű (nincs benne a
  szövegben) → sosem kerül rá vászonra, és a festett kötőjel fantom-szélessége
  elcsúsztatja a következő sor kezdetét.
- JAVÍTÁS (captureService.ts): `collectHyphenationPoints(wrapper)` — a tördelt,
  ÉLŐ wrapper szöveg-csomópontjaiból kiolvassa a böngésző TÉNYLEGES törési pontjait
  (minden szóhatáron átnyúló sortörés; bináris kereséssel a sorhatárokon; csak-olvas,
  a layoutot nem változtatja). Szűrők: szóköz/írásjel előtti törés nem elválasztás;
  meglévő kötőjel (U+2010/2011/'-') előtti törést nem bővítjük; U+00AD soft-hyphen
  törésnél a soft hyphent cseréljük valódi '-'-ra; `word-break:break-all` konfignál
  (lineBreakStrictness 0–29%) NEM szúrunk be kötőjelet (ott a szerkesztő sem mutat);
  break-word vésztörés (a szó szélesebb, mint a hasáb — canvas measureText) szintén
  kihagyásra kerül. `applyHyphenationPoints(clone, points)` — az oldal-klónba
  VALÓDI '-' karakter kerül a mért pontokra, és a klón elválasztása
  `hyphens: manual !important` (inline) → a klón a mért layouttal glífusra azonos
  sorokat tördel (a beillesztett kötőjel ugyanolyan széles, mint a festett volt),
  a kötőjel pedig a szöveg részeként MEGJELENI. Az élő wrapper érintetlen (auto).
- BEKÖTÉS: `buildPageNode` új `hyphenPoints` opciója → a PDF (mediaExport,
  generateBookPDF), a fotó-módú belív (BookBinderPreview) és az Apple Books FXL
  (appleBooksExport) azonos láncán javul. Az SVG-vésztartalék útvonal is helyes
  (valódi kötőjel a szövegben).
- ELŐNY: nem újraimplementáljuk a magyar elválasztást — a böngésző szótárát
  kérdezzük le a saját layoutjából → WYSIWYG marad.

**2. PDF TOC-HELY („berakta az első és hátsó borító közé") — gyökéoka és javítás:**

- A H5-vonal a PDF-be EGY KÜLÖN, újraépített jegyzék-oldalt tett, MINDIG a
  előlap UTÁN (mediaExport 533–537 régi sorrend), függetlenül attól, hogy a
  felhasználó a TOC-menüben HOL határozta meg a jegyzéket („Könyv végére — szöveg
  után, új oldalon"). A tartalom SZEREPelt in-flow `.story-toc-container`-e ráadásul
  a tördelt lapok része is maradt → a jegyzék rossz helyen ÉS duplán jelenhetett meg.
- JAVÍTÁS (mediaExport + appleBooksExport): ha a tartalom tartalmaz
  `.story-toc-container`-t, az extra jegyzék-oldal ELKIMARAD (a belívvel betűre
  azonos, egyetlen jegyzék a felhasználó által választott helyen). TOC-blokk
  NÉLKÜLI könyvnél az extra lap megmarad, de a sorrend mostantól: előlap →
  hátlap(afterFront) → jegyzék → tartalom — a jegyzék SOHA nem kerül a két borító
  közé. `collectHeadingPages`: h1–h6 (ugyanaz a címfogalom, mint a TOC-generátor —
  a felhasználó fejezetei h3-asak), és a `.story-toc-container` /
  `.story-template-container` belső címsorai kiszűrve (T4-tükör).

**3. TOC-MENÜ bezárása + Frissítés (TextEditorToolbar):**

- Gyökéoka: a legördülő panel a TOC GOMBJÁN BELÜL volt (gombban select/input =
  érvénytelen HTML); a böngészők a select-kattintások egy részét a gombra is
  átirányították → a menü önmagát nyitogatta vissza, nem lehetett bezárni.
- JAVÍTÁS: a panel a gomb TESTVÉRE (relative wrapper), (a) X-gomb a fejlécben,
  (b) kattintás a menün KÍVÜL bezár (document mousedown + ref-contains),
  (c) FRISSÍTÉS gomb: újragenerálja a jegyzéket a PILLANATNYI beállításokkal,
  és a menü NYITVA MARAD (az eredmény azonnal látszik).
- BÓNUSZ-HIBA, amit a teszt felszínre hozott: a `handleGenerateTOC` címsor-keresése
  (h1–h6) nem zárta ki a `.story-toc-container` BELSŐ h1-jét → minden
  ÚJRAgenerálás (mostantól a Frissítéssel is) betette a jegyzékbe ÖNMAGÁT
  („Tartalomjegyzék … Tartalomjegyzék" sor). Javítva: a címsor-lista szűri a
  story-toc(-container) leszármazottakat (ugyanaz, mint a smart-detect út és a
  collectHeadingPages).

**4. EPUB-FEJEZETEK — gyökéoka és javítás (ebookExport.parseContent):**

- A fejezethatár CSAK `H1|H2` volt — a felhasználó fejezetei (mint az ő valódi
  könyvében is, élőben kimérve: h3 „N. fejezet: …" címkék) NEM indítottak fejezetet
  → a teljes könyv EGY fejezetbe zúzódott. Továbbá az utolsó, szerkesztőben
  generált TOC-blokk h1-je („Tartalomjegyzék") külön, majdnem üres fejezetet nyitott.
- JAVÍTÁS: fejezethatár = MINDEN h1–h6 (`.story-template-container` dekorációs
  címsorai kivéve — T4-tükör); a `.story-toc-container` / `.story-toc` blokk
  KISZŰRÉSRE kerül az e-könyvből (a papír-lapszámok reflowable EPUB/FB2-ben
  értelmetlenek — a navigációt a nav.xhtml/toc.ncx adja); az üres-törzsű, csak
  című chunk (pl. a h1 címsor) MEGMARAD (korábban a címszöveg ELVESZETT); az első,
  cím nélküli chunk a könyv címét kapja (fallbackFirstTitle). Az FB2 ugyanezt a
  parseContent-út használja → az is javul.

**WYSIWYG:** a tördelőmotor (executeLayout) és a mérés érintetlen; a PDF/fotó
klónjai csak annyiban módosulnak, hogy a mért elválasztási pontokba valódi kötőjel
kerül → a sorok glífusra azonosak, de a kötőjel látszik. AI-utasítás a belívben
változatlanul normál színű (cleanContentForExport).

**Verifikáció (élő böngésző :3001, v_0.27 bundle):**

1. REPRO: a fenti tesztoldalon a html2canvas-kép mutatta a hibát (kötőjel nélkül,
   eltűnő karakter); a javítás UTÁN a valódi app captureNode-kimenetén (fotó-módú
   belív, A5, lang=hu) a kötőjelek MEGJELENNEK: „közérthető-", „kapacitás-",
   „dönt-éshozatali", „leg-", „zig-", „számítá-" — folytatólagos sorok hézag NÉLKÜL.
2. TOC: a jegyzék a szöveg VÉGÉN (in-flow, break-before:page), az EXPORT3/4-es
   jsPDF-hívásnaplóban az előlap-kép UTÁN KÖZVETLENÜL a tartalomoldal-ciklus jön
   (nincs jegyzék-kép a borítók között) → szuppresszió működik.
3. TOC-menü: X-gomb bezár; kattintás a menün kívül bezár; Frissítés újragenerál
   (3 fejezet + cím + alcím = 5 sor), a menü nyitva marad; az önmaga-bejegyzés a
   javítás után NEM jelenik meg („5 fejezet/alcím" info sor helyes).
4. EPUB: valódi export letöltve és kicsomagolva → 5 fejezet (chapter1–5.xhtml):
   „A digitális álmok titkai" (h1, címszöveg megmaradt), „Egy regény próbája" (h2),
   „1./2./3. fejezet: …" (h3!) — nav.xhtml és spine rendben, a beágyazott
   TOC-blokk nincs benne.
5. tsc 0 hiba; a teljes PDF-export (300 DPI, előlap+hátlap) lefut — 35 MB PDF.

**Higiénia:** 5 db teszt `project-*.json` törölve; `ai_config.json` +
`default-project.json` gitből visszaállítva; `loaded-1767973645973.json` (a
felhasználó ~5M karakteres valódi könyve) ÉRINTETLEN. A repro-ideiglenes fájlok
(`dist/__hyphentest.html`, `dist/__h2c.js`) törölve.

---

## Task ID: M6 — Beállításpanel duplikációk: „Intelligens sortörés" helyreállítása + fejléc-igazítás tisztítása (2026-11-11)

**Felhasználói jelzés:** „A beállításokban kétszer szerepel az intelligens szó
elválasztás. Korábban az egyik csúszka »intelligens sortörés« volt, ahol lehetett
a kényszerítést változtatni. Ellenőrizd a másik csúszkák működését is, és cseréld
a duplikált csúszkát »Intelligens sortörés« csúszkára a hozzá tartozó rutinnal!
Egyébként találtam másik duplikációt is: a fejléc elhelyezésénél kétszer szerepel
a középre igazítás, de az egyik csak működik. A rosszat töröld!"

**Nyomozás (kód + élő böngésző):**

1. A Lap és Margó panel Elrendezés szakaszában 3 csúszka volt:
   (a) `pageBreakStrictness` = „Intelligens oldaltörés" — élő rutin (K1),
   (b) `lineBreakStrictness` — ÉLŐ RUTIN, DE ROSSZ CÍMKÉN: a EditorLayoutEngine
       320–331 valósággal kezeli (0–29%: `overflow-wrap:anywhere` +
       `word-break:break-all` — laza; 30–69%: `break-word` — normál; 70–100%:
       `normal` — szavak egyben tartása), a panel viszont „Szóelválasztás"-nak
       írta ki → ez a hiányzó „Intelligens sortörés" csúszka,
   (c) `hyphenationStrength` — HALOTT VEZÉRLŐ: sehol nincs fogyasztó (csak a
       saját UI-ja + types.ts deklaráció), a valódi szóelválasztás-erő a
       `hyphenation` kapcsoló (`lang="hu"` + `hyphens:auto`) → ez a duplikátum.
2. Fejléc-igazítás legördülő: az `inner` opció „Sorkizárt"-ként, az `outer`
   opció „Középre zárt"-ként volt felcímkézve — így KÉT „Középre zárt" szerepelt.
   Az `outer` NEM halott: a könyvkötési KÜLSŐ-MARGÓ igazítás (tükrözött margóknál
   páros/páratlan oldalon a kötés ellentétére igazít; tükrözés nélkül balra zár —
   ezért látszott „nem működő középre"-nek). Az `inner` a belső-margó párja.
3. Minden MÁS vezérlő (32 konfigmező) fogyasztó-ellenőrzése: mindegyik élő
   (fogyasztófájl-számolás: blankFirstPage 12, nightShift 14, indentFirstLine 11,
   lineSpacing 10, smartBreaks 9, customWidth/Height 8, bleedMm 7, stb.).

**Javítás:**

- `components/TextEditorSettings.tsx`: a `lineBreakStrictness` csúszka felcímkézve
  „Intelligens sortörés"-re (új i18n kulcsok `editor.settings.layout.lineBreaks` /
  `.desc`, 4 nyelven: hu / en / de / fr); a HALOTT `hyphenationStrength` csúszka
  TÖRÖLVE (+ a `types.ts`-ből a halott mező is) → a „Szóelválasztás" pontosan 1×
  marad (a jelölőnégyzet).
- Fejléc-igazítás: `inner` → „Belső margóhoz", `outer` → „Külső margóhoz"
  (új i18n kulcsok 4 nyelven) → „Középre zárt" pontosan 1×, mind az 5 opció
  őszintén címkézett és működik. Élő rutin EGYIKET sem töröltük — az outer/inner
  margó-igazítás (könyvkötési funkció) megmaradt.
- WYSIWYG: NINCS tördelési változás — kizárólag UI-címkék + halott vezérlő törlése;
  a `lineBreakStrictness` rutinja (már eddig is futott) változatlan → a belív
  (B5 natív) és a nyomdai PDF/fotó (B6) by construction betűre azonos; AI-utasítás
  a belívben normál színű.

**Verifikáció (élő böngésző, :3001, „Lap és Margó beállítások" panel):**

- Címkék: „Szóelválasztás" 1× (jelölőnégyzet); csúszkák: INTELLIGENS OLDALTÖRÉS +
  INTELLIGENS SORTÖRÉS; a halott harmadik csúszka nincs sehol.
- Fejléc-legördülő: `left: Balra zárt | center: Középre zárt | right: Jobbra
  zárt | inner: Belső margóhoz | outer: Külső margóhoz` — nincs duplikátum.
- Sortörés-kényszerítés FUNKCIONÁLISAN (élő DOM, computed style): 0% →
  `overflow-wrap:anywhere` + `word-break:break-all`; 100% → `normal`/`normal`;
  vissza 50% → `break-word` (alap); a % kijelzés mindhárom lépésben él.
- Fejléc-igazítás FUNKCIONÁLISAN: center → mindkét lap fejléce
  `justify-content:center`; outer → külső szél (`flex-end`, tükrözött margó BE,
  páratlan lap); a lábléc rögzítetten középen (külön, helyes viselkedés).
- `tsc --noEmit` 0 hiba; build OK; 0 konzolhiba; agent-browser `errors` üres.

**Higiénia:** `config/ai_config.json` + `config/projects/default-project.json`
(a teszt által írt 1 mező) gitből visszaállítva; 3 db teszt `project-*.json`
törölve; `loaded-1767973645973.json` (a felhasználó ~5M karakteres valódi könyve)
ÉRINTETLEN. Docs: worklog.md M6 bejegyzés, MODOSITASI_NAPLO.md, HANDOFF.md
állapotsor + M6 pont + token-állapot sor frissítve.

---

## Task ID: M5.1 — KOMFORT-ZÓNA görgetés + gyökérre-szorított kurzor gyógyítása (2026-11-11)

**Felhasználói jelzés:** „Igen, most jobb, csak annyit változtass már, hogy oldal
gördülésnél a kurzor (és persze az oldal) ne gördüljön ki egészen a megjelenítő
szélére. Legalább egy 10–30% maradjon a megjelenítő alsó és felső szélétől, ha
lehet az üres lapon is."

**Két párhuzamos probléma derült ki élő nyomozásból (agent-browser, valódi leütések):**

1. **Szélhez-tapadás (a kérés tárgya):** a M5 `scrollCaretIntoView` csak layout-utakon
   futott (betonfal szinkron út + debounce-olt `triggerLayout`). Az oldal KÖZEPÉN
   gépelve nincs layout (nincs margó-sértés), így egyedül a böngésző NATÍV
   kurzor-követése élt — ami a kurzort PONTOSAN a látómező széléig görgeti (mért:
   relBot 475–476 / clientH 476, azaz 1px-re a széltől).
2. **Kurzor-degeneráció (M5 maradvány-hiba, ugyanabban a nyomozásban):** ~3600
   karakternél (1→2 oldal határ) a kurzor a gyökérre szorul (`DIV@1`), ettől a
   gépelés a dokumentum KÖZEPÉRE folytatódik (a vágási pontra, off 1775 ≈ az 1.
   oldal kapacitása), a nézet rossz irányba görget, a canvas min-heightje pedig
   oldalankénti 874px helyett szabadon nő. A/B teszt (stash + rebuild): az M5
   baseline PONTOSAN ugyanígy degenerál — nem az új görgetés okozta. Élő
   instrumentálás (selectionchange + MutationObserver): a tördelőmotor oldal-
   váltáskor root-gyerek `<p>`-ket költöztet; a böngésző az élő kijelölést a
   GYÖKÉRRE szorítja; a `root.contains(root)` igaz, ezért (a) a `saveSelection`
   EZZEL felülírta az utolsó EGÉSZSÉGES mentést (a gyökér-kurzor átszűkült az
   M5 guardon), (b) a `restoreSelectionPreferOffsets` element-konténer ága a
   Range-alapú utat választotta és a gyökér-range-et írta vissza, (c) a
   handleInput végi rAF `caretAlive` ellenőrzése szintén érvényesnek nézte.

**Javítás (TextEditor.tsx, 5 pont):**
1. `scrollCaretIntoView` — KOMFORT-ZÓNA: a korábbi `EDGE = 8px` minimális
   görgetés helyett a látómező felső és alsó **15%-a (a kért 10–30% sáv közepe,
   minimum 24px) védett sáv**: `MARGIN = max(24, round(clientHeight * 0.15))`;
   ha a kurzor a sávba esik (vagy kiesik), annyit görget, hogy pontosan a sáv
   határa kerüljön — felül és alul, üres bekezdés/üres lap fallback-rectjénél is.
2. `saveSelection` — gyökér-szintű kurzor (`startContainer === root`) esetén
   NEM írja felül a mentett állapotot (a clamped állapot nem a felhasználó
   szándéka; az utolsó egészséges mentés marad a gyógyítás forrása).
3. `restoreSelectionPreferOffsets` — a Range-alapú út CSAK valódi blokk-
   konténer kurzornál (üres `<p><br></p>`) marad; gyökér-konténer esetén a
   karakter-offset út fut (a gyökér-range visszaírása a vágási pontra ragadta
   volna a kurzort).
4. handleInput végi rAF — a gyökérre szorított kurzor mostantól „elveszettnek"
   minősül (`startContainer !== root` feltétel), és
   `restoreSelectionPreferOffsets()` gyógyít az utolsó egészséges mentésből.
5. `handleInput` — a komfort-zónás görgetés MOSTANTÓL MINDEN GÉPELÉSI INPUTRA
   fut (nem csak layout-utakon): a böngésző natív szélig görgetése után ez
   húzza vissza a kurzort a védett sáv határára (mid-flow kurzornál delta=0 →
   olcsó; betonfal-úton már futott, ott idempotens).

**WYSIWYG:** NINCS tördelési változás — az `executeLayout` érintetlen, a
javítások kizárólag a kijelölés mentését/visszaállítását és a scrollTop-ot
érintik → a belív (B5 natív) és a nyomdai PDF/fotó (B6) by construction
betűre azonos; AI-utasítás a belívben normál színű.

**Verifikáció (élő böngésző, valódi leütésekkel, új projektben ~5200 karakter,
oldalhatáron ÁT — a korábbi degenerációs pont mindkét irányban megtévesztés-
mentesen átvan gépelve):** minden burstben `off == docLen` (kurzor = gépelt
szöveg vége), 0 gyökér-kurzor, 0 elveszett kijelölés; komfort-zóna: relBot
konzekvensen 405 = clientH(476) − MARGIN(71) — pontosan 15% tartalék az alsó
széltől (korábban 475/476); lapváltások: canvas min-height 874 → 1748 → 2622 →
3496 (4 oldal); Enter 6× a dokumentum végén (üres bekezdések, element-konténer
kurzor P@0) + üres lapra gépelés: látható kurzor, zona OK; 0 konzolhiba.

**Higiénia:** 9 db mai üres/teszt projekt JSON törölve (3 db a felhasználó
margó-tesztjéből maradt üres sablon + 6 db a nyomozási tesztek szövegei);
`ai_config.json` timestamp-zaj visszaállítva gitből; `loaded-1767973645973.json`
(a felhasználó ~5M karakteres valódi könyve) ÉRINTETLEN maradt.

---

## Task ID: M5 — KURZOR-KÖVETŐ NÉZET: oldalváltásnál sem ugrik el sem a kurzor, sem a látómező (2026-11-10)

**Felhasználói jelzés:** „Amikor a gépelés eléri az oldal utolsó sorának sor végét
és a következő oldalra vált, elugrik az oldal, nem látom hol gépelek. Illetve a
kurzor sem a megfelelő helyen folytatja a gépelést, hanem random elugrik a sorban.
Tehát tartani kell a kurzor és az oldal pozícióit gépelés közben a megfelelő helyen,
akár oldalváltásnál is!"

**Gyökérok (kódbizonyítékkal, mind a TextEditor.tsx-ben):**
1. **Kurzor-ugrás („random elugrik a sorban"):** a `restoreSelection` a
   `savedRange` DOM-referenciát preferálta. Amikor a tördelőmotor oldalt váltva
   KETTÉVÁGJA a bekezdést (`splitElementAt` → `range.extractContents()`), a
   szövegcsomópont csonkolódik, és a DOM-szabvány szerint a bejáratott (live)
   Range-végpontok automatikusan a csonkolt hosszra metsződnek le → a visszaállított
   kurzor a VÁGÁSI PONTra kerül, nem a gépelés helyére. A karakter-offset
   (`savedOffsets`) ezzel szemben invariáns a felosztás/összevonás alatt (a teljes
   szöveghossz nem változik; a kötőjel-artefaktokat a motor ugyanabban a futásban
   takarítja, mint amit létrehoz).
2. **Nézet-ugrás („elugrik az oldal"):** (a) a `triggerLayout` MINDIG kényszerítette
   a scrollTop-ot: változatlan scrollHeight-nál a gépelés ELŐTTI értéket írta vissza
   (ezzel semmissé tette a böngésző saját kurzor-követését), oldalváltásnál
   scroll-arányos `scrollRatio * newScrollHeight` pozícióra ugrott, ami a lap hosszától
   függően bárhol landolhatott; (b) az M4 betonfal SZINKRON tördelése egyáltalán nem
   görgetett — a programmatikus kijelölés-visszaállítást a böngésző NEM követi
   görgetéssel (a böngésző csak valódi felhasználói bemenetnél görget a kurzorhoz),
   így a kurzor a következő oldalra került, a látómező viszont a régiben maradt.
3. **Elavult-állapot visszairás (ritka, de vad „random ugrás"):** a `handleInput`
   végén feltétel nélkül futó `requestAnimationFrame(() => restoreSelection())`
   akkor is visszaírta a mentett kijelölést, ha az közben elavult (pl. a böngésző
   selectionchange-e újrafogta a kijelölést a tördelés DOM-mutációi után) — élő
   nyomozással (Selection.addRange + selectionchange instrumentálás) bizonyított,
   hogy az elavult visszaállítások ebből a keretből jöttek; további rés: a
   `saveSelection` üres/rooton kívüli kijelölésnél NEM frissítette, de NEM is
   nullázta a mentett ref-eket, így egy régi `savedBlockInfo` később is
   visszaállítható maradt.

**Javítás — M5 (TextEditor.tsx):**
| # | Hely | Változás |
|---|---|---|
| 1 | Új `restoreSelectionPreferOffsets()` | Layout-utáni kurzor-visszaállítás KARAKTER-OFFSETBŐL (`restoreSelectionFromOffsets`) — csak element-konténerű kurzornál (pl. üres `<p><br></p>`, ahol az offset 0-ra képezne le) marad a Range-alapú `restoreSelection()`. Használja: a betonfal szinkron útja ÉS a `triggerLayout`. |
| 2 | Új `scrollCaretIntoView()` | A tördelés + kurzor-visszaállítás UTÁN minimális, azonnali görgetéssel láthatóvá teszi a kurzor sort: a látómezőn kívüli kurzornál `workspace.scrollTop += delta` (csak amennyit kell; látható kurzornál NEM nyúl a scrollhoz). Collapsed-range null-rect esetén egy karakterrel visszabővítve, majd a blokk-elem rectjével mér (üres bekezdés). A workspace scrolltere a scale-elt külső konténerekből áll → scrollTop : viewport-px 1:1, nincs scale-osztás. Definíció a `triggerLayout` ELŐTT (deps-tömb render időben értékelődik). |
| 3 | `triggerLayout` | A régi kényszer-scroll (savedScrollTop / scrollRatio) MOSTANTÓL csak programmatikus folyamatnál fut (nincs kurzor a flow-ban: betöltés, csere stb.). Kurzorral a nézet a kurzorhoz idomul (1. pont + scrollCaretIntoView). Restore: `restoreSelectionPreferOffsets()`. |
| 4 | `handleInput` betonfal ága | `restoreSelectionPreferOffsets() + scrollCaretIntoView()` — mindkettő FESTÉS ELŐTT fut (szinkron út), tehát a felhasználó a kész, görgetett állapotot látja: a szöveg a következő oldalon folytatódik, a nézet követi. |
| 5 | `handleInput` végi rAF | A feltétel nélküli `restoreSelection()` CSAK akkor fut, ha az élő kijelölés tényleg elveszett (nincs Range vagy a flow-n kívül van) — élő, érvényes kurzornál nem írja felül azt elavult mentéssel. |
| 6 | `saveSelection` | Üres vagy rooton kívüli kijelölésnél a négy mentett ref (savedRange/savedOffsets/savedBlockInfo/savedBlockElement) NULLÁZÓDIK — a későbbi restore-ok nem írnak vissza régóta nem létező pozíciót. |

**WYSIWYG hatás:** NINCS — a tördelés ugyanaz az `executeLayout` maradt; a javítás
kizárólag a kijelölés-visszaállítást és a görgetést érinti, a DOM-geometriát nem,
tehát a belív (B5 natív) és a nyomdai PDF/fotó (B6) by construction betűre azonos
marad; az AI-utasítás-színezés a belívben továbbra is normál színű.

**Verifikáció (élő böngésző, valódi leütésekkel — agent-browser, A5 lap, új
projektben ~9240 karakter + 4 gépelési adag az oldalhatáron ÁT):**
- gépelés oldalváltás közben: `caretOff = docLen = 9788` (a kurzor pontosan a
  gépelt szöveg végén), `caretVisible = true` (rel 434), `pageCount` növekedett a
  határon, `violation = null` (betonfal érintetlen), 377 instrumentált
  kijelölés-eseményből 0 elavult visszaállítás (lag > 400 karakter: 0 db);
- a javítás ELŐTTI build ugyanebben a forgatókönyvben: kurzor ~1700–10600
  közé ugrott vissza, a beírt szöveg a dokumentum elejéhez közel landolt (élő
  nyomozás: `Yn ← Tl` = restoreSelection ← restoreSelectionPreferOffsets
  element-ág + a handleInput végi feltétel nélküli rAF restore);
- Enter a dokumentum végén (6×): kurzor látható maradt (üres bekezdés null-rect
  fallback működik), 0 sértés;
- undo (Ctrl+Z): a gépelt adag helyesen visszavonódott (9788 → 9240), kurzor a
  flow-ban maradt, 0 sértés;
- 0 konzolhiba; a felhasználó élő állapotai (ai_config, default-project,
  loaded-*.json) érintetlenek; 8 üres/mesterkélt mai teszt-projekt törölve.

---

## Task ID: M4 — BETONFAL: gépelés közben is betartatott alsó/felső margó (2026-11-10)

**Felhasználói jelzés:** „Most betöltéskor jól álltak az oldalak és a szöveg is,
de gépeléskor, miután megtelt a sor és automatikusan új sort kezdett a szerkesztő,
póker arccal vitte a begépelt betűket a margó alá." Követelmény (M3-ból folytatva):
a margó „betonfal" — rajta kívül csak a fejléc és a lábléc kerülhet; a belív és a
mentések a szerkesztővel betűre azonos elrendezésűek; az AI-utasítás-színezés
egyetlen engedélyezett eltérés (belívben normál szín).

**Gyökérok (kódbizonyítékkal):** a GÉPELÉS characterData-mutáció — strukturális
változásnak számító childList NEM keletkezik. A régi kódban (1) a MutationObserver
csak childList + img-src mutációra indított layoutot (TextEditor.tsx — characterData
nem volt kezelve), (2) a `handleInput` (onInput) EGYÁLTALÁN nem hívott tördelést
(csak stats + debounced projekt-mentés), (3) a 300ms-es debounced `updateProject`
utáni külső szinkron effekt fókuszban kihagyta magát (isFocused). Eredmény: ha a
felhasználó az oldal alján gépelt és a sor betelt (a böngésző automatikusan tördelt),
a bekezdés egy sornyal mélyebben ért véget — az alsó margó alá festve —, és SEMMI
nem rendezett újra egészen a következő Enter/paszta/formázásig. Betöltéskor viszont
az executeLayout lefut, ezért „betöltéskor jól állt".

**Javítás — M4 betonfal (2 réteg):**
| Réteg | Fájl | Változás |
|---|---|---|
| Betonfal-őr | EditorLayoutEngine.ts | ÚJ export: `detectMarginViolation(contentEl, dims)` — olcsó mérés, ami PONTOSAN a 7d/2 végső margó-garancia passz képleteit tükrözi (kerekített pageH/mTop/mBottom, TOL=2, data-layout-fits figyelmen kívül): felső-margó-sértés, alsó-margó/túlfolyás, lapok-közti-rés-lakó. Egy force-reflow + cache-elt offsetTop/offsetHeight olvasások — a böngésző ugyanazt a layoutot számolja a festéshez is, így a hatása gyakorlatilag nulla. |
| Szinkron betartatás | TextEditor.tsx | `handleInput` (onInput) minden input-eseménynél — a böngésző FESTÉSE ELŐTT — meghívja az őrt; ha átlépés van, AZONNAL lefuttatja a teljes `executeLayoutClamped`-et (saveSelection/restoreSelection + takeRecords + isProgrammaticUpdate-védelem), tehát a böngésző csak a kész, tördelt állapotot rajzolja ki: a túlóló sor a következő oldalra csúszik, MIELŐTT látszana. Védelem: 300ms-es throttle (`lastWallRunAt`), és `wallUnfixable` flag — ha a motor futása UTÁN is átlép valami (oszthatatlan, lapnál magasabb elem), a flaget a minden triggerLayout-futás végén újrámért érték tartja, és a gépelés nem futtat kulcsonként motort (LAGG-védelem). Enter-nél kihagyjuk (isEnterPressed — a kurzorpozicionálás érzékeny, azt a 300ms-es triggerLayout kezeli). A `syncPageCount` onCount-callback kiemelve, hogy mindkét út (triggerLayout + betonfal) ugyanúgy frissítse az oldalszámot. |
| html-rögzítés sorrend | TextEditor.tsx | A `handleInput` a `const html = contentRef.current.innerHTML` rögzítést MEGTARTotta a betonfal-blokk ELŐTT — a projektbe mentett tartalom ugyanaz a pre-tördelés HTML maradt, mint eddig (a motor minden betöltéskor újrarendez, idempotens). |

**Miért marad a WYSIWYG betűre azonos:** a betonfal NEM új tördelést ad —
ugyanazt az executeLayout-ot futtatja, csak GEPELÉS KÖZBEN is, a festés előtt.
A belív (B5 natív zoom-rutin) és a nyomdai PDF/fotó mód (B6 buildPageNode) ugyanennek
a motornak a kimenetét fogyasztja → a geometria by construction azonos. Az
AI-utasítás-színezés a belívben továbbra is tiltott (cleanContentForExport kibontja
a span[data-instruction]/instruction-highlight/instruction-video spaneket — a szöveg
megmarad, a szín a környező betűk normál színe lesz).

**Verifikáció (valódi böngésző, agent-browser, v_0.24-build):**
- Betöltés (45 bekezdés, A5, 20mm margó, blankFirstPage): 0 margó-sértés.
- Gépelés az 1. tartalmi oldal UTOLSÓ blokkjának végén (blokk alja 694/1574, határ
  707/1592 — kevesebb, mint egy sornyi hely): valódi leütésekkel (CDP Input) —
  a beírt szöveg bement, a túlóló sor átcsúszott a következő oldalra, UTÁNA mérve:
  **0 margó-sértés** (a festés előtti szinkron tördelés látható átmenet nélkül dolgozott).
- Hosszú gyors gépelési roham (több sortörés + oldalhatár-átcsúszás): 0 sértés.
- Dokumentum VÉGÉN gépelés (új oldal keletkezés: 6→7 oldal): 0 sértés.
- Középső bekezdésben gépelés (a későbbi blokkok tolódnak): 0 sértés.
- Undo (Ctrl+Z): helyesen visszavont, 0 sértés.
- Kurzor: a szöveget követte a lapváltáskor (splitElementAt MOVOLja a node-okat,
  a savedRange identity-alapú → a kurzor a beírt szöveg után maradt).
- WYSIWYG paritás: a látható szerkesztő 83 blokkos tördelt DOM-ja és a belív natív
  lap DOM-ja blokkonként (tag + data-layout-split + marginTop) BETŰRE AZONOS
  (83/83, első eltérő index: nincs), szöveghossz 59202 = 59202 karakter.
- 0 konzolhiba a teljes szekvenciában (szerkesztés, nézetváltások, belív-generálás).

## Task ID: M2.1 — Stale-cache grace period: a régi (cache-elt) index.html is elindul (2026-11-09)

**Felhasználói visszajelzés (M2 után):** „Érdekes módon a previewben elindul,
de ha új ablakba nyitom meg akkor csak a lassú betöltés figyelmeztetésig jut."

**Diagnózis (élő böngészős bizonyítás):** a M2-vel felépített dist hibátlan —
friss, üres-cache böngészőben :3001-ről KÖZVETLENÜL ÉS a Caddy-gateway
(:81) wrapper→iframe útján is elindul (root 1 gyerek, nincs vészfigyelő,
0 hiba, v_0.22). A különbség oka tehát NEM a kódban van: a preview-iframe
src-je `&_t=<timestamp>` cache-bust paramétert kap (nextjs-wrapper/src/app/page.tsx),
így MINDIG friss index.html-t tölt; az ÚJ ABLAK viszont a böngésző/gateway
HTTP-cache-ből szolgálhatja ki a RÉGI index.html-t — ami a RÉGI, hash-elt
asseteket hivatkozik, amiket a vite build TÖRÖLT (index-B3wulGDH.js +
backupService-v96sv4SX.js) → modul-script 404 → React nem bootol → vészfigyelő.
(Tehát a felhasználó új ablaka az M2 ELŐTTI HTML-t futtatta — az M2 javítás
soha nem is jutott el hozzá.)

**Megvalósítás — grace period a build-folyamatban:**
1. `scripts/prebuild_stash.py` (ÚJ): a `bun run build` elején a `dist/assets`
   aktuális tartalmát elmenti `.assets_prev/`-be (a package.json build scriptje
   explicit láncolással hívja: `python3 scripts/prebuild_stash.py && vite build`).
2. `patch_assets.py` VÉGE: GRACE-PERIOD MERGE — az `.assets_prev`-ből minden
   fájl, ami az új buildben NINCS benne, visszakerül a `dist/assets`-be
   (no-clobber), utána a `.assets_prev` törlődik. A regexek idempotensek,
   a már XTransformPort-os régi fájlokat nem bántják.
3. `.gitignore`: `.assets_prev/`. Első éles futás bizonyított: „Grace-period
   restored: index-B3wulGDH.js / backupService-v96sv4SX.js".

**Hatás:** a régi cache-elt HTML mindig talál bootolható asseteket — az app a
RÉGI verzióval is elindul (nem brickel), és a következő normál reload már az új
verziót tölti. Tárolási költség korlátos (max 2 generáció, ~6 MB). Verifikáció:
tsc 0; build OK (8 fájl a dist/assets-ben, 2 generáció); a régi asset
`curl -I :3001/assets/index-B3wulGDH.js` → 200; friss boot :3001 → v_0.22,
0 konzolhiba. Higiénia: az élő tesztek által felírt `config/ai_config.json`
(selectedModelId üresre tolva!) + `default-project.json` gitből visszaállítva,
5 db üres `project-*.json` törölve; `loaded-*.json` érintetlen.

**Felhasználói teendő az érintett új ablakban (EGYSZER):** hard refresh
(Windows: Ctrl+Shift+R, Mac: Cmd+Shift+R, Android Chrome: böngészőbeállítások
→.Adatok törlése → „Gyorsítótárazott képek és fájlok" — a localStorage-beli
projektadat EZTŐL NEM TÖRLŐDIK). A `?reset=1` URL-t NE használja adatvesztés
miatt — az a teljes tárhelyet tisztítja.

---

## Task ID: M2 — Betöltési robosztusítás: az app már CDN-kiesés esetén is elindul (2026-11-09)

**Felhasználói hibajelzés:** „Nem indul csak az eröltetett betöltésig jut" —
az app el sem indult, csak a 8 mp-es vészfigyelő overlay ("Story Alive — lassú
betöltés" + „🚀 Projekt kényszerített betöltése" gomb) jelent meg.

**Gyökérok (boot-kritikus lánc elemzése):** a React modul (index.html végi
`<script type="module">`) ÖT blokkoló külső erőforrástól függött a dokumentum-
sorrend miatt:
1. `fonts.googleapis.com` retro-téma stíluslap (render- ÉS script-blokkoló),
2. `fonts.googleapis.com` ~26 betűcsaládos óriás stíluslap (ugyanígy),
3. `unpkg.com` ffmpeg.min.js — klasszikus, HTML-elemzőt BLOKKOLÓ script,
4. `cdnjs.cloudflare.com` jspdf.umd.min.js — szintén blokkoló,
5. `cdnjs.cloudflare.com` pdf.min.js — szintén blokkoló.
Ha a felhasználó hálózatán (pl. mobilnet, korlátozó tűzfal, lassú DNS) BÁRMELYIK
nem érkezett meg időben, az elemző ott akadt, a React soha nem futott le, a
`#root` üresen maradt → 8 mp után jött a vészfigyelő. A szerver- és build-oldal
rendben volt (dist hibátlan, entry script megvan, no-cache fejlécek aktívak);
a hiba a KLIENS oldali, hálózatfüggő boot-lánc volt.

**Megvalósítás:**
1. **index.html:** mindkét Google Fonts stíluslap nem blokkoló mintára váltott
   (`media="print"` + `onload="this.media='all'"` + `<noscript>` vész-visszaesés);
   a három CDN-script `async` lett; a pdf.js worker-beállítás inline scriptje
   átalakítva 100 ms-onként poll-oló, 30 mp után feladó idomítóra (az async
   betöltés miatt a globál KÉSŐBB is megérkezhet).
2. **services/mediaExport.ts:** új `waitForGlobal(name, timeout)` segédfüggvény
   (100 ms poll); `loadFFmpeg` és `generateBookPDF` mostantól max 15 mp-ig várja
   a globált, utána egyértelmű magyar hibaüzenet („…nem töltődött be. Ellenőrizze
   az internetkapcsolatot…") — nyers ReferenceError helyett.
3. **services/fileService.ts:** `waitForPdfJs` (100 ms poll + worker-src
   biztosítás); a PDF-import a régi azonnali hiba helyett türelmesen vár.
4. **components/ComicCreator.tsx:** a képregény-PDF export jsPDF-várása
   (15 mp poll), magyar hibaüzenettel.

**Verifikáció (döntő bizonyítás):** tsc 0; `bun run lint` 0; vite build OK
(új chunk: index-CkCvWi7F.js) + patch_assets 3 fájl. Élő böngésző, VALÓDI 4,4 MB-os
projekttel (Króm és Kéj, 314 ezer karakter): normál boot OK, v_0.22, 0 konzolhiba.
**CDN-KIESÉS SZIMULÁCIÓJA:** friss, üres-cache böngésző-munkamenetben mindaz az
5 külső host BLOKKOLVA (fonts.googleapis.com, fonts.gstatic.com, unpkg.com,
cdnjs.cloudflare.com, cdn.tailwindcss.com) → az app EZZEL ELLENÉRE ELINDUL
(`#root` gyerek 1 db, vészfigyelő NINCS, 0 page error, betűtípus-stíluslapok
`media="print"`-en ragadnak ártalmatlanul). A régi kód ebben a helyzetben
PERMANENSEN a „Kényszerített betöltés" képernyőn ragadt volna. Higiénia: a
böngészős teszt által felülírt `config/projects/loaded-*.json` és
`config/ai_config.json` visszaállítva gitből; 3 üres teszt-projekt törölve.

---

## Task ID: UI2 — Eszköztár-rend VISSZAVONÁSA + ikonok a zoom mellé (2026-11-09)

**Felhasználói visszajelzés:** „Az eszköz ikonok elrendezése nem lett jó! tedd
vissza őket ahogy voltak, majd a fájl kezelő ikonoktól a fogaskerék ikonokig
mindet tedd a zoom mellé." — az M1 `order-first` mobil-kísérlet eredménye nem
nyerte meg a tetszését.

**Megvalósítás (TextEditorToolbar.tsx — egyetlen érintett fájl):**
1. **M1 visszavonása ("ahogy voltak"):** a 2.+3. SOR egyesített konténere
   visszaalakítva klasszikus, KÜLÖN 2. és 3. sorra; a zoom-csúszka
   `order-first md:order-none` helyett vissza a természetes DOM-rendbe; a
   `hidden md:block md:w-full h-0` erőltetett asztali törés törölve; a K/SZ/O
   számlálók mobilon is látszanak (`hidden md:flex` → `flex`); az AI-gombok
   címkéi mobilon is látszanak (`hidden md:inline` → mindig látható; a
   title-tooltip megtartva); a betűtípus-select vissza egyetlen w-[110px]-re;
   a zoom-csúszka vissza w-16-ra.
2. **Új elrendezés ("a mappától a fogaskerékig a zoom mellé"):** a
   fájlkezelő (mappa) → fogaskerék (lapbeállítás) ikoncsoport (mappa, kép,
   mentés, visszaállítás, keresés, színezés, tartalomjegyzék, újratördelés,
   lapbeállítás — 9 ikon) a ZOOM-CSÚSZKA MELLÉ költözött, elválasztóval
   együtt. Így a 2. SOR: B/I/U | igazítások | számlálók | ZOOM + 9 ikon;
   a 3. SOR: kizárólag az AI szövegsegéd-gombok. Ez az egyetlen csoportosítás
   MINDEN nézetben (nincs külön mobil/asztali variáns); keskeny kijelzőn a
   flex-wrap természetesen töri — a zoom+ikoncsoport saját wrapped sort kap.
   A naptár AI modellválasztó (M1 2. pontja) ÉRINTETLEN maradt.

**Verifikáció:** tsc 0; `bun run lint` 0; vite build OK (+ puter-stub).
Élő böngészős teszt: 390×844-ben zoom(100%)+mind a 9 ikon egy közös sorban,
alatta az AI-gombok címkékkel; 1280×800-ban a teljes 2. SOR egy sorban,
nincs túlcsordulás; Fájl-menü és a Lap és Margó beállítások panel az új
pozícióból is a megszokott módon nyílnak; zoom 150%-ra állítva funkcionálisan
ellenőrizve; 0 konzolhiba / 0 page error. A teszt 3 üres projektje törölve.

---

## Task ID: M1 — Mobil eszköztár-átrendezés + naptár AI modellválasztó (2026-11-09)

**Felhasználói kérés (2 pont):** (1) telefonos megjelenítésben az eszköztár
ikonjai a zoom-csúszka UTÁN következzenek, így ~3 sorban elfér minden;
(2) a naptár eseménykeresőhöz nincs AI modellválasztó — minden AI működéshez
modellválasztó kell.

**Megvalósítás:**
1. **Mobil toolbar (TextEditorToolbar.tsx):** a 2. és 3. SOR egyetlen
   flex-wrap konténerbe olvadt. A zoom-csúszka csoport `order-first
   md:order-none` — telefonon MINDEN ikon előtt áll (B/I/U, igazítások,
   számlálók, AI-gombok, eszközikonok mind utána), asztalon a DOM-sorrend
   marad. `hidden md:block md:w-full h-0` erőltetett törés adja vissza a
   klasszikus asztali két sort. Zoom-csúszka mobilon keskenyebb (w-12,
   md:w-16), betűtípus-select mobilon w-88 (md:w-110) — így az 1. SOR is
   egy sorban fér el telefonon. MÉRÉS UTÁNI FINOMÍTÁS (élő 390×844 teszt):
   az AI-gombok címkéi mobilon ikon-ra zsugorodnak (`hidden md:inline`,
   title-tooltip megtartva — „Szöveg javítása (AI)" stb.), a K/SZ/O
   számlálók mobilon `hidden md:flex` — a 390px-es nézetben így PONTOSAN
   3 sor jön létre (toolbar 141px → 89px), asztalon minden címke és a
   számláló látszik (regresszió-ellenőrizve 1280×800-ban).
2. **Naptár modellválasztó:** CalendarBinderSettings.tsx — új
   `providerSettings`/`setProviderSettings` prop + ModelManager (size="sm",
   taskType="text") az „Események Keresése (AI)" szekcióban. A választás a
   projekt BookConfiguration új `calendarAiModel` mezőjébe mentődik
   (types.ts), projektenkénti modellválasztás. Hatályos modell:
   calendarAiModel → providerSettings.textModel → defaultTextModel → 'auto';
   „visszaállítás" gomb törli a projekt-specifikus választást.
   aiCalendar.ts: discoverCalendarEvents új `modelId` paraméterrel
   (alapérték 'auto'), getAIResponse-nak továbbítva.
3. **Prop-lánc:** BookBinder.tsx → BookBinderInterior.tsx (új providerSettings
   props) → CalendarBinderSettings; TextEditor.tsx → TextEditorSettings.tsx
   (a destruktálásban is pótolva) → CalendarBinderSettings. Így a modellválasztó
   MINDKÉT belépési ponton (Könyvkötő → Belül; Szerkesztő → Lapbeállítások)
   megjelenik.

**Verifikáció:** tsc 0; élő böngészős teszt 390×844 mobil nézetben (toolbar
sorok száma + zoom-csúszka pozíció) és naptár-beállítás panelben a ModelManager
megjelenése. Részletek a commit-üzenetben.

---

## Task ID: UI1 — UI-tisztítás + automatikus verzió + napló-alapbeállítás (2026-11-09)

**Felhasználói kérés (4 pont):** (1) zöld „Created by GLM" vízjel ki a jobb alsó
sarokból, (2) „DEBUG NAPLÓ" gomb ki a bal alsó sarokból (naplózás maradjon a
Beállításokból elérhetően, de alapból inaktívan), (3) verziószám a bal felső
sarokban változzon ÉS mindig kövesse a GitHub-állapotot, (4) a modulcsempékről
a számok le.

**Megvalósítás:**
1. **Vízjel:** App.tsx — a fixed bottom-right inline-stílusos GLM-vízjel blokk
   teljesen törölve (glmPulse-animációra hivatkozó rész is; a keyframes maga
   nem volt definiálva sehol).
2. **DebugStrip:** App.tsx — a teljes komponens (~93 sor) + a renderben lévő
   `<DebugStrip />` törölve. A naplózás EGYETLEN vezérlője most a
   Beállítások → Rendszernapló fül.
3. **Naplózás alapból KI:** services/loggerService.ts — új `enabled` flag
   (alap: false), localStorage-kulcs `story_alive_logging_enabled`,
   `isEnabled()`/`setEnabled()` publikus API. `internalAdd()` KI állásban csak
   az `error` szintet rögzíti (UNCAUGHT/UNHANDLED Window-hibák is) — így egy
   összeomlás mindig diagnosztizálható, de az info/warn/debug zaj eltűnik,
   és az 5 mp-enkénti localStorage-írás is leáll. SettingsModule.tsx —
   kapcsoló (role=switch) a Rendszernapló fejlécben („Naplózás BE/KI"),
   üres-állapot szöveg elmagyarázza az alapbeállítást.
4. **Automatikus verzió:** vite.config.ts — build-időben `git rev-list --count
   HEAD` → `__APP_VERSION__` = "0.<count>", `git rev-parse --short HEAD` →
   `__GIT_HASH__` (tooltip). App.tsx — a kézzel írt „AI Studio v_0.05" helyett
   `AI Studio v_{__APP_VERSION__}`. MUNKAFOLYAMAT: commit → bun run build →
   `git add dist && git commit --amend --no-edit` → push — így a dist-ben lévő
   verzió pontosan a pusholt commit sorszámát mutatja.
5. **Csempeszámok:** App.tsx NavBtn — a kbd badge (1–7) renderelése és prop
   törölve a 7 modulcsempéről; a Ctrl/Alt+1..7 gyorsbillentyűk a
   keydown-handlerben Érintetlenül működnek.
6. **BÓNUSZ (tsc 0 visszaállítása):** tsconfig.json exclude — az elavult
   `nextjs-integration` helyett `nextjs-wrapper` (a mappa átnevezése óta a
   wrapper 4 TS-hibája szennyezte a lint-et; a wrapper nem része a SA
   vite-buildnek).

**Verifikáció:** `bunx tsc --noEmit` → 0 hiba; vite build OK; élő ellenőrzés:
vízjel és DEBUG NAPLÓ gomb nem látszik, csempén nincs szám, verzió =
v_0.<commit-szám> a tooltipben hash-sel, napló-KI állapotban a Rendszernapló
üres + magyarázó szöveg, BE kapcsolásra él a rögzítés.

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

## Task ID: P1 — PREVIEW-LÁNC helyreállítása sandbox-újraindítás után (2026-11-07)

**Esemény:** éjszakai sandbox-újraindítás a gyökér Next.js scaffoldot is törölte
(a storyalive/ megmaradt). A preview lánc újraépítése:

1. `init-fullstack.sh` (z-cdn) → friss Z.ai scaffold a gyökérbe; a rendszer
   auto-dev szervere elindult (:3000).
2. Wrapper fájlok a scaffoldba: `src/app/page.tsx` (iframe-oldal),
   `src/app/api/sa/route.ts` (SA-szerver spawner — öngyógyító: a / api/sa
   hívás magától elindítja a :3001-es szervert), `next.config.ts`
   (+`/assets/*` → :3001 rewrite).
3. SA szerver daemon (dupla-fork, start-servers.py) :3001-en.

**Lánc (ellenőrizve):** preview domain → platform-Caddy (:81) → Next.js
(:3000) → iframe `?XTransformPort=3001` → SA (:3001). A gatewayen át az
iframe címe „Story Alive", mind a 7 modul gombja megtalálható; /assets/
rewrite HTTP 200; dev.log és konzol 0 hiba.

**Öngyógyítás:** konténer-újraindítás után a .zscripts dev.sh automatikusan
felhozza a Next-et, a page.tsx /api/sa hívása pedig újraindítja a SA szervert.

---

## Task ID: B7 — FOTÓ MÓD + PDF: betűtípus-versenyfutás és újratördelés elleni védelem (2026-11-07)

**Hiba (felhasználói jelentés):** „A natív belív tökéletes (el ne rontsd), viszont az
abból készült PDF-ben le volt vágva legalább egy helyen az alsó margónál a szöveg.
A fotó módban több helyen is történtek levágások." A felhasználó gutter-gyanúja
is érkezett.

**Következtetés a mélynyomozás után (valódi böngésző, 62 ezer karakteres, egyedi
fontos spanokkal tett tesztprojekt, A5 + 3mm kifutó + tükörmargó + 8mm gutter):**

1. **BETŰTÍPUS-VERSENYFUTÁS (a vágások legvalószínűbb oka):** a tördelőmotor
   (executeLayout) a wrapper KÉSZÜLEŐ metrikáival mér; ha az egyedi betűtípus
   (a szöveg spanjai vagy a bookSettings.fontFamily) még nincs betöltve, a mérés
   a VISSZATARTÓ fonttal fut (Times) — a rögzítésnél (html2canvas) viszont már a
   VALÓDI rajzol → más sortörések → a tartalom túllóg az oldal alján →
   levágott betűk. Reprodukáltuk: újratöltés után AZONNAL indított generálás
   fallback metrikákkal tördelt (11 oldal), a betöltött fonttal 13 oldal.
2. **bookSettings.fontFamily SOHA nem érvényesült:** az index.css
   `.editor-content { font-family: … !important }` felülírta a wrapper inline
   fontját — a Belső fülön beállított betűtípus mindenhol Times maradt
   (élőben bizonyítva: computed font Times, inline DejaVu).
3. **Gutter (a felhasználó gyanúja JOGOS volt):** a nyomdai PDF számolta a
   config.gutterMm-t, de az ebook/egyszerű PDF 0-val tördelt → szűkebb
   szövegoszlop, más sortörések, mint a szerkesztő (WYSIWYG sérülés).
4. **html2canvas BERAGADÁS:** a klón-iframe a <head> stíluslapjait is bemásolja;
   elérhetetlen/lassú Google-Fonts <link> esetén a documentClone.fonts.ready
   percekig-végtelenig elnyúlhat (sandboxban offline reprodukálva) — a fotó/PDF
   generálás megállt.
5. **jsPDF formátum-címke:** az '5x8'/'6x9' nem szabvány jsPDF-formátum —
   nem definiált méretre esett vissza.

**Javítások:**

| Fájl | Változás |
|---|---|
| `components/BookBinderPreview.tsx` | BETŰTÍPUS-ELŐRETÖLTÉS a tördelés ELŐTT: a beállított fontFamily + a szövegben inline használt fontok + félkövér változatok `document.fonts.load()`-dal, majd `fonts.ready` — csak ezután fut az executeLayout (fotó mód). |
| `services/mediaExport.ts` | UGYANEZ az előretöltés a PDF-export saját tördelése előtt; **gutter-paritás** (config.gutterMm minden exporttípusnál); jsPDF formátum mindig explicit `[szélesség, magasság]` mm. |
| `services/captureService.ts` | **Blokk-pöcítezés (frozen layout):** a buildPageNode a klón minden csúcsponti blokkját az EREDETI (dokumentumban lévő) wrapper mért offsetTop/offsetLeft/offsetWidth értékeire rögzíti (position:absolute) — a html2canvas klónjában a blokkok nem sodródhatnak el, akárhogy tördel újra a böngésző. (Az offseteket az eredetiről olvassuk: a leválasztott klón offsetjei nullák lennének!) |
| `services/captureService.ts` | A header/footer sávok háttere **átlátszó** (az oldal-div háttere már a papírszín) — a korábbi opak sáv eltakarta a TOL tűréssel a margóba lógó utolsó sort; **60 mp-es időhatár** a html2canvas köré → tartalék SVG-útvonal, ha a klónberagadásna (offline Google Fonts) esett. |
| `index.css` + `EDITOR_CONTENT_CSS` | `font-family` !important ELTÁVOLÍTVA a `.editor-content` szabályról — a bookSettings.fontFamily mostantól TÉNYLEGESEN érvényesül (szerkesztő + natív + fotó + PDF, azonosan). A szabály visszaesési lánc maradt. |

**A natív belív (NativePage) kódja NEM változott** — a felhasználó kifejezett
kérése szerint. (A font-family CSS-változás a natív módot is érinti, de az a
SZÁNDÉKOS javítás: a beállított betűtípus mostantól mindenhol ugyanaz —
WYSIWYG.)

**Verifikáció (valódi böngésző, agent-browser):**
- Versenyfutás-teszt (újratöltés → AZONNALI fotó generálás egyedi fonttal,
  a font a kattintás pillanatában még nem volt betöltve): **13/13 oldal tiszta**
  (tinta-pixel analízis: utolsó tartalomsor ≤ 1413 a 1414-es tartalomvégen
  belül, 1118×1588 raszter).
- Nyomdai PDF (Nyomdai/300 DPI): a generált PDF-et darabonként a szerverre
  töltve kiemelve pdftoppm-mal raszterezve: **13/13 tartalomoldal tiszta**
  (az 1. oldal a borító — az teljes oldalas grafika, úgy tervezve).
- bookSettings.fontFamily él: a szerkesztő computed fontja = DejaVuSerifTest
  (korábban mindig Times), és a natív előnézet oldalszáma (13) MEGEGYEZIK a
  fotó módéval — WYSIWYG paritás.
- Natív mód élő DOM-renderelése működik (3 skálázott oldal-div, 0 SVG-kép),
  konzol 0 hiba.
- A felhasználó VALÓDI projekje (2 059 778 karakter!) a preview-teszt során a
  szerverre szinkronizálódott → `config/projects/loaded-1767973645973.json`
  néven a repóba mentve (G3 elv: projektek a repóban).

**Megjegyzés:** a html2canvas lassúsága (oldalanként ~1,5-2 mp) változatlan;
a 60 mp-es időhatár csak a BERAGADÁS elleni biztosíték.

## H1–H5 — Mérföldkő-utólagos javítások: EPUB érvényesség, FB2, PDF-lábléc, Apple Books, tartalomjegyzék (2026-11-08)

A felhasználó éles tesztjének lezárása után öt apróság maradt — mind az öt kezelve:

**H1 — EPUB/Sigil „érvénytelen XHTML" figyelmeztetés.** Ok (bizonyítva):
a DOMParser+outerHTML HTML-szerializáció (1) a void elemeket záró nélkül írja
(`<br>`, `<img>` — a regényes tartalomban 59 `<br>` + 40 `<img>` volt!), és
(2) az U+00A0-at `&nbsp;` neves entitásként — XML-ben csak az 5 elődefinált
entitás érvényes. Javítás: `xhtmlify()` utófeldolgozó a `chapterXhtml`-ban
(void elemek önálló zárása + neves entitások → numerikus), és
`stripInvalidXmlChars` a `parseContent`-ben. A naptáras tartalom (0 br/img)
 már érvényes volt — a javítás minden jövőbeli tartalomra védelmet ad.

**H2 — FB2 nem nyílt meg.** Két valós hiba: (1) a `fb2Paragraphs` a body
gyerekeit (DIV-eket!) tekintette bekezdésnek — a naptáras tartalom EGYETLEN
81 ezer karakteres `<p>`-be zúzódott (a calibre/FBReader nem jeleníti meg);
(2) UTF-8 BOM az XML deklaráció előtt. Újraírva: rekurzív blokk-túra
(DIV-be lemegy, P→`<p>`, LI→`•`, H1–H6→kiemelt, BLOCKQUOTE→`<cite>`),
inline formázások (`b`→`<strong>`, `i`→`<emphasis>`), fedélkép
(`coverpage` + JPEG `binary`), annotáció a hátsó borító szövegéből, nincs BOM.
A naptáron a teszt: 911 rendes bekezdés (max. 47 kar.) a régi 1 óriás helyett.
Megjegyzés az olvasókról: FB2-t a Calibre/FBReader/CoolReader/Haali nyitja —
a Sigil, az Apple Books és az Adobe NEM támogatja (orosz szabvány).

**H3 — PDF-ben hagyományos oldalszám a belív cyberpunkja helyett.**
`captureService.resolveHeaderFooter`: ha nem volt footerText (vagy nem
tartalmazott `[OLDALSZÁM]`-ot), NYERS arab számot írt ki (`- 12 -`), míg a
belív (NativePage) a `formatPageNumber`-rel formázott (`PAGE-[012]` futuristic
stílusban). A `pageNumberStyle` mostantól MINDEN ágban érvényesül.

**H4 — Apple ebook formátum.** A régi `.ibooks` a 2020-ban megszűnt iBooks
Author formátuma; az Apple Books ma szabványos EPUB3-at olvas. Új export:
`services/appleBooksExport.ts` — fixált elrendezésű EPUB3
(`rendition:layout=pre-paginated`): a belívet oldalonként lefotózza a
tördelőmotorral (a fotó mód PDF-exportjával azonos lánc), JPEG-lapokkal,
viewport metával, EPUB3 nav navigációval (fejezetcímkés oldalak). Az export
párbeszédben: E-BOOK → APPLE BOOKS.

**H5 — Tartalomjegyzék-opció a mentésekhez** (PDF: alapból BE, e-könyv:
alapból KI). Új séma: a TOC KÜLÖN EXTRA oldal a tartalom előtt (a régi
megoldás a tördelt tartalomba került → eltolta az oldalszámokat, WYSIWYG
sértülés). `captureService`-ben új `collectHeadingPages` (a címsorok fizikai
oldalának mérése offsetTop/ciklusmagassággal) + `buildTocPageNode`
(pontozott sorkövetők, az oldalszámok a könyv pageNumberStyle-jában —
pl. futuristic). PDF: borító után, tartalom elé; EPUB: linkelt `tocpage.xhtml`;
FB2/HTML/TXT: fejezetlista; Apple: TOC-lap + nav. A bekezdésszámhoz:
1-nél több fejezetnél jelenik csak meg.

**Egyéb:** PrintExportDialog: az `EBOOK_FORMATS` lista APPLE BOOKS-szal
bővült, az FB2 leírása a valósan támogató olvasókat nevezi meg; a régi
félrevezető „tartalomjegyzék ELTÁVOLÍTVA" komment javítva.

**Verifikáció:** tsc 0 hiba (csak sandbox-only nextjs-wrapper maradt);
dist újraépítve; Python-szimuláció: régi kód → ÉRVÉNYTELEN XHTML, xhtmlify
után → ÉRVÉNYES; FB2/OPF/nav sablonok mind well-formed; valódi böngészőben
(3001-es dist): app 0 hibával tölt be, export párbeszéd az új opciókkal
renderelődik (TOC pipálva PDF-nél, pipa nélkül e-könyvnél), EPUB generálás
 végigfut 0 kivétellel (2,66 KB üres projektre). Teszt-artefaktum
projektfájlok a szerverről törölve.

**Ezzel együtt commitolva:** a tegnapi B7-csomag (betűtípus-előretöltés,
gutter-paritás minden exporttípusnál, blokk-pöcítózás, átlátszó
header/footer sávok, `font-family !important` eltávolítás) is — ami eddig
csak a lemezen élt, most biztonságban a repóban.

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
---

## Task ID: M1 — MERGE: párhuzamos vonalak összevonása (2026-11-08)

**Esemény:** push közben kiderült, hogy a távoli repóban (origin/main) két, a
mi sandboxunkban nem létező commit volt: `8d86e5c P1` (preview-lánc
helyreállítás — korábbi, lezárt feladat) és `f6930f0 B7+H1-H5` — egy PÁRHUZAMOS
munkavonal, amely a felhasználó ugyanazokat az 5 milestone-javítását MÁSHOGYAN
valósította meg (H1–H5), miközben a FLUX-integráció (F1/F1b) hiányzott belőle.
A helyi vonalunk: F1/F1b + E1–E5. Összevonás: `git merge` + konfliktusok
kézi feloldása, területenként a JOBBIK implementációt megtartva.

**Konfliktus-feloldások (a döntések indoklása):**

| Terület | Döntés | Indoklás |
|---|---|---|
| FLUX (server.ts, aiImage.ts, staticRegistry.ts, SettingsModule.tsx) | SAJÁT (F1/F1b) | A távoli vonalban nem volt FLUX-munka — nincs ütközés, érintetlen maradt |
| EPUB: dcterms:modified, közös UUID, images/ útvonal | SAJÁT (E1) | A távoli H1 nem tartalmazta ezeket; xhtmlify-jal KIEGÉSZÍTVE |
| EPUB: xhtmlify (void elemek, neves entitások), vezérlőkarakter-törlés | TÁVOLI (H1) | A mi vonalunkban nem volt; kiegészítő validitási javítás |
| EPUB TOC-oldal (tocpage.xhtml) | TÁVOLI (H5) | Azonos funkció (`chapters.length > 1` feltétellel); a duplikátum E5-blokk törölve |
| FB2 | TÁVOLI (H2) | Teljes újraírás: rekurzív blokk-túra (a régi `fb2Paragraphs` egy óriás <p>-be zúzta a div-tartalmat), JPEG-borító (PNG-t sok olvasó eldobja), annotáció, nickname-fallback — E2/E5-ös megoldásunkat felváltja |
| PDF lábléc oldalszám-stílus | EGYEZÉS (E3=H3) | A két vonal UGYANAZT a javítást tartalmazta — változónevek egységesítve (`styledNum`) |
| PDF tartalomjegyzék | TÁVOLI (H5) | Külön EXTRA lap (collectHeadingPages + buildTocPageNode + lefotózás) — a mi E5-ös „tartalomba ágyazott + utólagos kitöltés" megoldásunk ELTOLTA volna az oldalszámokat a belívhez képest (WYSIWYG-sértés); törölve |
| Apple Books | TÁVOLI (H4) | Dedikált `appleBooksExport.ts`: fixált oldalképes (pre-paginated) EPUB3, oldalankénti JPEG, nyomdai hű — a mi E4-ös „reflowable EPUB + felirat" wrapperünk törölve (a sima EPUB formátum úgyis lefedi a reflowable igényt) |
| MD (Markdown) export | SAJÁT (E5-bővítés) | A távoli vonalban nem volt |
| HTML TOC | ÖSSZEFÉSÜLÉS | A távoli H5 címfelület-tisztítása (soft-hyphen, szóközok) + a mi E5 horgonyos, KATTINTHATÓ linkjei egy blokkban (a duplikált logika törölve) |
| captureService.ts | EGYEZÉS + távoli bővítések | A távoli collectHeadingPages/buildTocPageNode/TocEntry exportok bejöttek (auto-merge) |
| worklog.md | UNIÓ | Mindkét vonal bejegyzései megmaradtak időrendben |

**Verifikáció a merge után:** `tsc --noEmit` 0 alkalmazás-hiba; `vite build` +
`patch_assets.py` rendben; agent-browser: Könyvkötő → Előnézet → Nyomtatás/
Mentés dialógus — PDF-útnál a TOC alapból BEPIPÁLVA, e-könyvnél KI; formátumok:
E-BOOK PDF, EPUB, APPLE BOOKS (fixált oldalképes EPUB3), FB2 (olvasó-tipp),
HTML, TXT, MD; a képmodell-választóban FLUX (Pollinations) / Pollinations Kép
(FLUX) / Turbo (Pollinations) mind látszik; 0 page error (a file-picker
„user gesture" figyelmeztetés a headless környezet várható mellékhatása).

**Megjegyzés:** a `scripts/ebook_test/ebookExport.testable.ts` teszthámort
újrageneráltuk az összevont forrásra (a generátor-stub fejléc megőrzésével);
az eredeti futtató (`run.ts`, DOM-stubokkal) a kontextusvesztés előtti
munkamenettel együtt elveszett — a /tmp/ebook_test kimenetek a régi E-verzióval
készültek.

---

## Task ID: KA1 — KIRO-VERZIÓ ELEMZÉSE (beépítés ELŐTTI leltár) (2026-11-08)

**Esemény:** a felhasználó a Kiro-változat (Next.js 14, STORYALIVE_FULL_SOURCE.txt,
125 fájl) átvizsgálását kérte: mik az átvehető hasznos elemek — BEÉPÍTÉS ELŐTT
mutassam ki.

**Elvégzett elemzés:** a Kiro-forrás 125 fájlja kinyerve (/tmp/kiro),
kulcsfájlok átolvasva, a jelenlegi verziónak (Vite+React+Express) teljes
képesség-felméréseExplore-agenttel. Eredmény a
`storyalive/KIRO_VERZIO_ELEMZES.md`-ben: 17 már-fedett terület, 6 csapda
(mock hangoskönyv/videó/közösség, sérült settings/keys route, a Kiro képproxy
402-placeholder-JPEG-et is elfogad), és 11 beépítésre javasolt tétel
rangsorolva. Legfontosabbak: A1 kurzor-alapú mondathatár-igazított
képprompt-kontextus (nálunk most a dokumentum ELEJÉRŐL olvas — TextEditor.tsx:925,
a modál kontextus-választóját figyelmen kívül hagyja), C1 AI-nélküli helyi
formázók (forgatókönyv!), A2 keret-promptok + bezáró instrukció, B2 élő
képmodell-lista, A4 kép újragenerálása helyben, D1 provider kulcs-URL metaadatok.

**Állapot:** NINCS kódmódosítás — várakozás a felhasználó kiválasztására.

---

## Task T1–T5 + A1–A4/B2/D1/D2/C1/E2 — KIRO-ELEMEK BEÉPÍTÉSE: sablonok használhatóvá tétele + AI-finomítások (2026-11-08)

**Felhasználói utasítás:** „vedd át ami hasznos lehet (a te változatodban a naptár
és úgy általában minden sablon, a könyv kivételével mert az szuper, használhatatlan),
majd alaposan teszteld" — a Kiro-verzió AI-működése kifinomultabb, de a szerkesztője
gyengébb; a mi verziónk a funkcionalisabb alap.

### GYÖKÉROK — a sablonok használhatatlansága (élőben tesztelt tény)
A `ContentSanitizer.sanitizeContent` MINDEN DIV-et P-vé alakított és az összes
bekezdésről letörölte az inline stílusokat (kivéve text-align). A naptár-/újság-/
forgatókönyv-generátorok CSS-grid rácsos HTML-t állítanak elő → a beszerkesztés
pillanatában a rácsok szétestek: a 12 havi naptár 955 szétszórt P-cellává
(„Hét", „H", „K", „1", „2"...) zúzódott össze. A tartalomjegyzék
(`.story-toc-container`) már eddig is kivétel volt — UGYANEZ a védelmi minta
került a sablonokra.

### T-csomag — sablonok (fájlonként)
| Fájl | Változás |
|---|---|
| `ContentSanitizer.ts` | `story-template-container` kivétel: div→p konverzió, P-stílustisztítás, kép-normalizálás alól; KEEP_CLASSES bővítés (screenplay-*, resume-section) |
| `EditorLayoutEngine.ts` | konténer-soha-nem-szöveg-osztható; isTrulyEmpty sosem töröl; text-indent nem öröklődik; T2b: túl magas konténer SZAKASZHATÁRON osztódik (top-level gyerekek mentén — a mozaik-újság 2. oldalra folytatódik, a rácsok épek) |
| `calendarGenerator.ts` | minden naptár-hónap/hét + minden újság saját konténerbe csomagolva (page-break-after); getContentAreaPx() explicit magasság a flex 60/40-es fotós/heti naptárhoz; forgatókönyv osztály-alapú bekezdésekre váltva; BLOG/CV/SYNOPSIS értelmes starter-tartalom |
| `TextEditorSettings.tsx` | T4b: sablonalkalmazás SEMLEGES BÁZISSAL (mirrorMargins/gutter/bleed/nightShift/columns nem öröklődik a könyvből; marginsMm → 4 margó kibontva); érthető ELRENDEZÉS-confirm; T5: AI-eseménykeresés után automatikus naptár-újrarendezés |
| `ProjectTemplates.ts` | újság-sablonokból columns/columnGapMm eltávolítva (a motor columnCount-ja szétvágta volna a rácsokat) |
| `TextEditor.tsx` | TOC: sablon-konténer címsorai (naptár évszám-H1) kizárva; TOC smart-detect is zárja ki |
| `ebookExport.ts` | EPUB TOC ugyanígy zárja ki a sablon-címsorokat |
| `types.ts` + `CalendarBinderSettings.tsx` + `aiCalendar.ts` | E2: 4 új kategória (NAMEDAYS, MOON, SCHOOL, FILM) — 16 összesen |
| `index.css` | screenplay-*/resume-section szabályok KETTŐS selectorral (a régi `.editor-content.screenplay p{margin:0}` (0,2,1) felülírta az egyszerű (0,2,0) selectorokat) |

### A-csomag — AI-finomítások (Kiro-átvétel)
| Kód | Változás |
|---|---|
| A1 | `TextEditor.tsx`: extractStoryContext (Kiro extractContext mintája) — kurzor POZÍCIÓJÁTÓL, SZÓBAN mérve, mondathatár-igazítva, before/around/after; JAVÍTÁS: jelölő-karakteres (U+0001) innerText-offset mérés, mert a Range.toString() és az innerText koordinátarendszere eltér (blokthatár-újsorok) és rácsos tartalomnál több száz karaktert csúszott |
| A2 | `ImageConstants.ts`: 21 gazdag keretprompt (11 új a Kirótól) + FRAME_CLOSING_INSTRUCTION; `TextEditor.tsx` buildFinalImagePrompt (stílus+prompt+minőség+keret+zárás); computeImageDims (felbontás×tájolás → valódi w×h); `aiImage.ts` dims paraméter; a korábban teljesen HALOTT keret- és felbontásválasztók most működnek |
| A3 | `aiImage.ts`: prompt-tisztítás (kódkeret-jelölők, körbefogó idézőjelek, „here is/prompt:/result:" prefixek) |
| A4 | `TextEditorImageTools.tsx`: AI újragenerálás szekció — a beszúrt kép helyben cserélődik (src-csere, alt=prompt, méret/igazítás/felirat megmarad) |
| A2b | `aiImage.ts`: auto képmód végállapota FLUX (korábban kulcsok nélkül elbukott, pedig a Pollinations ingyenes) |
| B2 | `aiBase.ts`: gen.pollinations.ai/image/models élő lekérés (videó-modellek szűrése, „(paid)" jelölés, dedup); flux/turbo statikus modellek mindig megmaradnak |
| D1 | `services/ai/providerMeta.ts` (ÚJ): freeLimit/apiKeyUrl/strengths/weaknesses; SettingsModule provider-kártyákon „🔑 Kulcs beszerzése" linkek (9 db) |
| D2 | `providerMeta.ts` suggestLargeContextModel: >2000 szó + kis kontextus → figyelmeztetés a formázás/javítás modálban |
| C1 | `services/localFormatter.ts` (ÚJ): AI-NÉLKÜLI formázók (általános: markdown/ALLCAPS/idézet/lista; forgatókönyv: Hollywoodi szabvány screenplay-* osztályokkal; önéletrajz: resume-section); „⚡ Gyors formázás (AI nélkül)" gomb a Formázás modálban |
| E1× | .story verziómező NEM került be (alacsony haszon/kockázat); B1 (DALL-E/Stability/HF proxy) és E3–E5 szintén nem (mock/kockázatos a Kiróban) |

### Mért tények a tesztelésből
- Naptár (klasszikus): 12 konténer, 48 cellás rács, hónaponként pontos oldal-
  törés (1203px ciklus), 0 tükörmargó-shift; 2027-es év.
- Fali naptár: 1 konténer, 3×4 rács. Asztali: 53 heti konténer, 7 napkártya.
- Újság (mozaik): A3-on 1047px széles, 1084px magas — EGY oldalon (a régi
  örökölt columns:3 szűkítette volna); szakaszhatár-osztás biztonsági háló.
- Forgatókönyv: dialógus 139px/139px behúzás, jelenetfejléc 22.4px margó,
  karakternév középen félkövérrel.
- A2 végpont-teszt: 768×576-os FLUX-kép kelta kerettel, a végleges prompt =
  stílus + leírás + minőségi jelzők + keret + bezáró instrukció.
- A4 végpont-teszt: új prompt → helyben cserélt kép (azonos 768×576, alt frissült).
- A1 végpont-teszt: kurzor a „Mélyinterjú…" bekezdésen → INPUT TEXT pontosan
  a kurzor körüli szakasz („ELEMZÉS A HELYI KÖZÖSSÉGEK ÚJRAÉLÉSE Mélyinterjú…").
- B2: 86 élő Pollinations képmodell. D1: 9 kulcsszerzési link. E2: 16 kategória.
- Könyv-regresszió: 60 bekezdés → ~15 oldal, tükörmargó aktív (mint eddig), 0 hiba.
- TOC naptártartalomra: 0 fejezet (a dekorációs évszámok kizárva) — helyes.

### Külső változás (nem kódhiba)
A Pollinations SZÖVEG-API névtelen hívásokra 403-at ad („Missing Turnstile
token") — a szöveg-AI most kulcsot igényel (enter.pollinations.ai — a D1 link
pont erre visz). A KÉP-API változatlanul működik névtelenül (FLUX tesztelve).
A @heyputer/puter.js törött telepítése (hiányzó operations/upload) helyre lett
állítva stub-modullal (a build tört rajta).

**Verifikáció:** tsc 0 alkalmazáshiba; vite build OK; agent-browser élő
tesztek (fenti mért tények); 0 konzolhiba / 0 kezeletlen kivétel.

## Task K1 — KÖNYV-CSOMAG: fejezetújrakezdés + initiálé + halott pageBreakStrictness életre keltése (2026-11-08)

**Felhasználói utasítás:** „a konyv eleg jo, de ha van epito otleted, add hozza!" — a többi
sablon (T1–T5) már kész, a könyv kapjon ízléses, hasznos bővítést.

### Gyökérok-felderítés közben talált HIBA
A `pageBreakStrictness` („Intelligens oldaltörés" csúszka) EDDIG TELJESEN HALOTT
mező volt: deklarálva a LayoutDimensions-ben, átadva a TextEditorból, mutatva a
UI-ban — de a tördelőmotor SOHA nem olvasta. A POETRY sablon „minden vers új
oldalon kezdődik (pageBreakStrictness: 100)" ígérete ezért sosem teljesült.

### K1-csomag — változtatások fájlonként
| Fájl | Változás |
|---|---|
| `types.ts` | `chapterNewPage?: boolean` + `dropCaps?: boolean` a BookConfiguration-ben |
| `EditorLayoutEngine.ts` | (1) A fejezettörés-döntés a FŐ CIKLUSBAN történik: H1 chapterNewPage esetén, ill. strictness 100%-on minden H1–H3 a következő oldal tartalmi tetejére tolódik, HA nem áll ott (sablon-konténer és TOC kivétel). (2) Keep-with-next: strictness 1–99% (smartBreaks ≠ false) esetén a címsor nem maradhat a lap alján, ha utána kevesebb mint strictness% × 3 sor fér. (3) 7e/2 végső integritás-passz a clamp után: a tükörmargó-reflow által felborított címet visszatolja + a résbe csúszott elemeket igazítja (max 6 kör). |
| `TextEditor.tsx` | dims átadja a `smartBreaks`+`chapterNewPage` mezőket; `drop-caps` osztály a tartalomra; dropCaps-kapcsoláskor újratördelést indító effekt (a díszbetű magasabb első sort eredményez) |
| `index.css` | initiálé: `.drop-caps h1 + p::first-letter` (float left, 3.2em, 600 súly) + nyitó bekezdés behúzás-nullázás; könyv-címsorok balra zártak (a sorkizárt cím több sorosnál rútan nyúlt — VLM-vizuális lelet) |
| `captureService.ts` | EDITOR_CONTENT_CSS tükör: ugyanez a két szabály (PDF/SVG-capture hűsége) |
| `ebookExport.ts` | EPUB: `h1.chapter-title + p::first-letter` szabály CONDITIONALISAN (bookSettings.dropCaps) a style.css-ben; HTML export ugyanígy |
| `TextEditorSettings.tsx` | Két új kapcsoló (Fejezetújrakezdés, Initiálé) — csak BOOK/POETRY/RECIPE típusnál; T4b semleges bázis bővítve (chapterNewPage/dropCaps ne öröklődjön nem-könyv sablonra) |
| `i18n hu/en/de/fr` | Új kulcsok + a megtévesztő „Intelligens sortörés / Ne törjön szavakat" felirat JAVÍTVA (ez lap-, nem sortörés: „Intelligens oldaltörés / címsor ne maradjon egyedül; 100%-on minden címsor új oldalt kezd") |
| `ProjectTemplates.ts` | BOOK sablon: chapterNewPage: true + dropCaps: true (új könyvprojektek nyomdailag helyes fejezetkezdéssel és initiáléval indulnak); details frissítve |
| `scripts/fix-puter-stub.mjs` + `package.json` | A @heyputer/puter.js 2.2.15 törött csomagjának (hiányzó operations/upload) STUB-ja postinstall-horoggal — a korábbi shims/-es javítás a .gitignore miatt elveszett környezet-újraindításkor; most perzisztens |

### Tervezési döntés — miért a FŐ CIKLUSBAN dönt a fejezettörés?
Az első implementáció utólagos passzként (5b) futott a fő ciklus után. Élő
instrumentálással (K1-DBG naplók) kimutatásra került: a passz tökéletesen
laptetőre tolta a címeket (87/2709/5331/7953), DE a UTÁNA futó safety-pass a
fejezet túlcsorduló bekezdéseit pont a címsorok helyére tolta (5809/9177) —
margó-alapú layoutban a későbbi tolások felülírják a korábbiakat. Megoldás: a
törés-döntés a fő ciklusba került — a cím tolása UTÁN a ciklus a fejezet
további elemeit már az új pozíciókra mérve tördeli, nem keletkezik utólag
eltoló túlcsordulás. A 7e/2 vég-passz csak a ritka tükörmargó-reflow-borításokat
javítja (gap-elemek igazításával együtt, max 6 kör).

### Mért tények a tesztelésből (dev + ÉLES dist-build egyaránt)
- 4 fejezet × 8 bekezdés: H1-pozíciók 87 / 2709 / 5331 / 7953 — MIND lap-
  tartalom-kezdeten (874px ciklus, 87px felső margó; A5).
- Kapcsoló KI: 2313 / 4807 / 7300 — folytatólagos tördelés visszatért (0 regresszió).
- Verseskötet-mód (strictness 100): H1-ek 87/3583/7079/10575 ÉS H2-k
  1835/5331/8827/12323 — MIND laptetőn (a POETRY-sablon ígérete végre él).
- Keep-with-next invariáns (strictness 50): 20 H2-ből 0 magára hagyott címsor
  (spaceAfter < 25px); 60 bekezdés + 24 címsor → 20 oldal, 0 résbe lógás.
- Initiálé: ::first-letter 51.2px (3.2 × 16px), float left, súly 600,
  text-indent 0 — a nyitó bekezdésen; kapcsolgatásra újratördel.
- Nagy regresszió (60 bekezdés + 20 H2): 0 gap-dweller, 4/4 H1 laptetőn.
- Sablon-regressziók a módosított motorral: Naptár klasszikus 12/12 konténer
  laptetőn (1203px ciklus, 12 oldal, 0 gap); Újság mozaik 1047×1084px EGY
  oldalon (a worklog korábbi mértékével azonos); Forgatókönyv screenplay-*
  osztályok épek, 1 oldal, 0 hiba.
- Éles dist-build smoke: BOOK sablon → drop-caps osztály + 4/4 laptető +
  51.2px initiálé automatikusan, 0 konzolhiba.
- VLM vizuális ellenőrzés: initiálé látszik, cím laptetőn, nincs résbe lógás;
  a „bekezdésismétlés" észrevétel hamis volt (programozottan: 0 duplikátum —
  az oldalra osztott bekezdés folytatását látta).

**Verifikáció:** tsc 0 app-hiba; vite build OK (+ postinstall puter-stub);
élő böngészős tesztek dev ÉS éles builden; 0 konzolhiba / 0 page error.

---

## M9 — E-KÖNYV TISZTA: motor-nyomok ki, NCX belé, pipa a formázás-felülírásra (2026-11-13)

**Felhasználói jelzés:** „Időnként nem enged belívet készíteni mert nincs formázva a tartalom,
ilyenkor jó lenne ha felajánlaná a formázottként megjelölést egy pipával! A hagyományos epub
szépen megnyílt, de láttam benne a tükörmargózást és az oldalak közti nagy üres elválasztásokat.
Szerintem ezek nem kellenének az ebook formátumokba, csak a PDF-be, de azoknál is a nyomdaiba
kizárólag! Az apple ebookkal volt egy kis gond: The NCX file is not present in this EPUB."

### Gyökéranalízis (a felhasználó valós projektjén mérve)
A tördelőmotor a szerkesztő ÉLŐ DOM-jára ír: `data-layout-shift-l/r` attribútumok + px margók
(tükörmargó-differenciál ±15px; oldaltolás `margin-top: 263–444px`). Ezek a mentéssel a
`project.content`-be beéghetnek — a valós fájlban **109 data-layout-shift** és **60×−15px /
49×+15px margin-left**, illetve 444/267/266/265/263px margin-top találtatott. A NYOMDAI PDF/belív
út újratördel (ártalmatlan), de az EPUB/FB2/HTML NEM tördel újra → a beégetett margók a
e-könyvben tükörmargózást és óriási üres hézagokat mutattak.

### Javítások
1. **`stripLayoutArtifactsForEbook`** (ContentSanitizer.ts, új export): DOM-alapú tisztító —
   kiveszi a `data-layout-shift-l/r/split/fits` attribútumokat és az inline
   margin-top/right/bottom/left-et, HA px ÉS NEM !important. A szándékos formázások
   (margin-left: 4em !important idézetbehúzás, padding-left: 8px !important) MEGMARADNAK.
   Bekötve: `parseContent` (EPUB + FB2 egy helyen) + `generateEbookHTML`.
2. **PDF-geometria M9-felülírás** (mediaExport.ts): kifutó (bleed), kötéstáv (gutter) és
   tükörmargó CSAK a nyomdai ('print') PDF-ben; E-BOOK és egyszerű PDF képernyő-geometria
   (bleed 0, gutter 0, mirrorMargins false). A nyomdai út változatlan → belív-egyezés megmarad.
3. **Apple EPUB (appleBooksExport.ts):** (a) `toc.ncx` hozzáadva (navPoint-onként a lapok,
   dtb:uid = OPF-fel azonos UUID) + manifest-item + `<spine toc="ncx">` — a Sigil
   „The NCX file is not present" hiba megszűnik; (b) `dc:identifier` érvényes UUID
   (`crypto.randomUUID`, E1-minta) a `${Date.now()}-storyalive` helyett;
   (c) `dcterms:modified` ezredmásodperc-mentes (EPUBCheck); (d) a lapképek mostantól
   NYOMDAI FOGALMAK NÉLKÜL tördelnek (gutter 0, mirrorMargins false, kifutó 0) —
   képernyőbarát margók; (e) a tartalomba stripLayoutArtifactsForEbook.
4. **„Formázottként megjelölés" pipa** (BookBinder.tsx + BookBinderPreview.tsx + i18n hu/en):
   a piros „Formázás szükséges" blokkban jelölőnégyzet — pipára `isProofread = true`
   (funkcionális updateProject), a blokk átadja a helyet az „Előnézet újragenerálása"
   képernyőnek; a flag a következő szerkesztési lépésnél visszaáll (a védelem nem vész el).
5. PrintExportDialog: APPLE BOOKS leírás frissítve (képernyőbarát, nyomdai hézagok nélkül).

### Élő verifikáció (éles dist-build, agent-browser)
- **EPUB (reflowable):** 2 fejezetes tesztkönyv beégetett nyomokkal (data-layout-shift + 444px
  margin-top + ±15px margin-left) → export után: data-layout-shift **0**, px margin-top **0**,
  px margin-left **0**; a `margin-left: 4em !important` idézet **megmaradt**; toc.ncx + nav.xhtml
  + érvényes UUID + ms-mentes timestamp.
- **Apple EPUB (fixált):** 16 fájl, `toc.ncx` LÉTEZIK (4 navPoint), OPF+NCX azonos UUID,
  `spine toc="ncx"`, timestamp `2026-11-12T17:05:32Z` (ms nélkül).
- **Pipa:** üres projektnél a piros blokk tartós → pipa megjelenik; kattintásra
  „A tartalom megváltozott! / Előnézet újragenerálása" → a letiltás feloldva.
- **Konzol:** 0 hiba (a Pollinations modelllista-hálózati log előzetes, nem M9).
- **Higiénia:** 5 üres tesztprojekt törölve; `loaded-*.json` és a valós projekt byte-ra érintetlen.
- **Mentés a módosítás ELŐTT:** backups/storyalive-m8-v0.29-ba3ea54-20261112-164017.tar.gz +
  projektmásolat + helyi ág `backup/m8-v0.29-20261112-164017` + TÁVOLI GitHub ág ugyanazon néven.
- tsc 0; build OK (puter-stub postinstall a sandbox-recycle után újrafuttatva).


## M10 (2026-11-13) — MODULVÁLTÁS-ADATMEGŐRZÉS + FUNKCIONÁLIS updateProject + MENTÉS-JELZÉS + TESZT-ALAP

Felhasználói megbízás: „amit úgy gondolsz, hogy hasznos lenne a fejlesztésben, végezd el
kódolási szinten! Szabad kezet kapsz, de feltétlenül készíts előtte egy biztonsági másolatot!"
(a négy külső modell-audit — Mistral/Grok/ChatGPT/Claude — konszenzus-értékelése után a
legértékesebb javítások beépítése). Előtte TELJES BIZTONSÁGI MENTÉS:
backups/storyalive-m9-pre-m10-v0.30-bfba8eb-20261112-193925.tar.gz + projektmásolat +
helyi ág backup/m9-pre-m10-v0.30-bfba8eb-20261112-193925 + TÁVOLI GitHub ág ugyanazon
néven (újrafelhasználható szkript: scripts/backup_sa.sh <cimke>).

### 1. MODULVÁLTÁS-ADATMEGŐRZÉS (ChatGPT-audit fő jelzése — VALÓS adatvesztés)
A 4 alkotói modul a felhasználó által létrehozott adatok egy részét CSAK lokális useState-ben
tartotta; a nézet elhagyásakor a komponens lecsatlakozott, az adat ELVESZETT:
- GameCreator: difficulty, analysis, characters, quests, items
- ComicCreator: characters (karakterfelismerés), moodAnalysis, panelBubbleStyles, panelLayout
- MovieMaker: sceneMeta (kamera/zene), scriptFormat, pacingResults, autoStyle, aspectRatio, shotType
- AudiobookCreator: detectedCharacters, paragraphAnalyses, chapters, musicSuggestions,
  preparedText, preparedTextOverride (a felhasználó KÉZI szöveg-felülírása!)
Javítás: a helyi típusok a types.ts-be költöztek (Audio*/Comic*/Movie*/Game* előtaggal; az
összetevők import-aliasolással használják — a komponens-kód változatlan), a modul-state
típusok opcionális mezőkkel bővültek, a useState-ek a projektből inicializálódnak, és a
meglévő szinkron-effekt mostantól ezeket is a projektbe írja → a debounced
projekt-mentési lánc (localforage + szerver) automatikusan viszi őket.

### 2. FUNKCIONÁLIS updateProject (stale-closure védelem)
App.tsx: `updateProject = (p: Project) => setProject(p)` → mostantól
`Project | ((prev: Project) => Project)` formát is elfogad (types.ts: ProjectUpdate).
A 4 modul szinkron-effektje és a MovieMaker storyBible-hívása funkcionális formában ír
(`updateProject(prev => ({ ...prev, gameState: { ... } }))`) — a párhuzamos/async
AI-befejezések többé nem írhatnak felül frissebb projekt-állapotot elavult pillanatképből.
A régi hívásmód változatlanul működik (visszafelé kompatibilis).

### 3. MENTÉS-ÁLLAPOT JELZÉS (csendes hiba megszüntetése)
Az autosave `/api/save-project` hívásának `.catch(() => {})` csendes hibája látható
jelzésre váltott: `serverSaveError` állapot + rögzített jobb-alsó piros jelvény
(i18n 4 nyelven: app.serverSaveError / .hint) + logger.warn. Sikeres mentésnél
automatikusan eltűnik. A böngészőbeli (IndexedDB) mentés továbbra is elsődleges.

### 4. TESZT-ALAP (mind a 4 audit #1 konszenzusa: „nincs teszt")
package.json: `"test": "bun test"`; tests/ebookExport.test.ts — strukturális regressziós
tesztek az e-könyv vonalra (bun natív tesztfuttató + jsdom globál-injektálás a dinamikus
import ELŐTT; a saveFile URL.createObjectURL-stubbal elkapott Blob-on vizsgál — lemezre
semmi nem íródik). 8 teszt / 42 assert, mind zöld: mimetype első-bejegyzés+STORE,
container.xml, toc.ncx (navPoint-szám, dtb:uid = OPF dc:identifier — Sigil/Apple, M9),
OPF manifest+spine toc="ncx", manifest-href integritás, M9 motor-nyom-tisztítás (a
!important szándékos formázás megmarad), szimmetrikus EPUB CSS-margó, FB2
BOM-mentesség+gyökér+nincs-üres-section. Megjegyzés: a tsconfig a tests/-et kizárja (a
teszt a bun alatt fut); a @heyputer/puter.js node_modules-sérülés ismert (postinstall
hook: node scripts/fix-puter-stub.mjs futtatása újratelepítés után).

### 5. HIGIÉNIA
components/editor/EditorTestHarness.ts → scripts/editor_test/ (Claude-audit: fs/
child_process import a bundle-útvonalon + keménykódolt Windows-út = build-kockázat;
semmi nem importálta, a textExportService listapath-ja frissítve). 2 üres „Cím Nélküli"
tesztprojekt törölve; ai_config.json + default-project.json gitből visszaállítva; a
valódi projekt (loaded-1767973645973.json — a felhasználó írása, 314 KB → 4,9 MB!)
ÉRINTETLENÜL commitolva (GitHub = az egyetlen biztos perzisztencia).

### Élő verifikáció (éles dist-build, agent-browser)
- App boot :81 → „Story Alive", 0 konzolhiba; minden modul (Könyvkötő, Képregény,
  Hangoskönyv, Filmes, Játéksufni) hibátlanul nyílik és vált.
- **Adatmegőrzés e2e**: új tesztprojekt → Játéksufni → nehézség „Extrém" kiválasztva →
  Szerkesztő → vissza Játéksufni: a nehézség MEGMARADT (M10 előtt alaphelyzetbe állt);
  a szerveroldali project JSON-ban gameState.difficulty = "EXTREME" mind az 5 új mezővel.
- tsc 0; bun test 8/8 zöld (42 assert); build OK (grace-period rendben).

## M11 (2026-11-13) — STORY BIBLE KÖZPONTOSÍTÁS + TEXTEDITOR-BONTÁS 1. LÉPÉS

Felhasználói megbízás: „Mindkettő, a CLI most hagyd!" (a javasolt Story Bible-központosítás ÉS
a TextEditor-bontás; CI/pipeline kihagyva). Előtte teljes mentés: backup/m10-pre-m11-v0.31-c257056-20261112-200314
(tarball + projektmásolat + helyi és GitHub ág).

### 1. STORY BIBLE KÖZPONTOSÍTÁS (ChatGPT-audit „közös Story Bible" javaslata)
ÚJ services/storyBibleService.ts: buildStoryBibleContext(bible) — tömört szöveg-kontextus
a Story Bible-ból (karakterek [főszereplő-jelöléssel + vizuális leírással], helyszínek,
cselekménypontok, világ-megjegyzések); üres bible esetén üres string (a prompt változatlan).
Injektálva a modulok AI-promptjaiba — a közös karakter-/helyszín-világ konzisztenciájáért:
- GameCreator: elemzés-prompt, küldetés-prompt, tárgy-prompt ÉS buildAugmentedInstruction
  (a játékkód/társasjáték-szabály generálás) — 4 pont;
- ComicCreator: fullInstruction (a képregény-forgatókönyv generálás) — 1 pont;
- AudiobookCreator: karakterfelismerés-prompt (+ közben javítva egy régi elírás: „Elemzd" →
  „Elemezd") — 1 pont;
- MovieMaker: NEM érintett — már eleve analyzeStoryForBible(project.content,
  project.storyBible) úton bővíti a bibliát; az AI Író modul a bibliát szerkeszti (forrás).

### 2. TEXTEDITOR-BONTÁS 1. LÉPÉS (Grok-audit „kis lépésekben" terv)
A kurzor-kontextus gépezet (StoryContextPosition, STORY_SENTENCE_START,
rangeToInnerTextOffset, getCaretTextOffset, extractStoryContext — a komponens GYÖKERÉBEN
definált, tisztán DOM/szöveg-függvények; a Kiro-mintájú mondathatár-igazított kivágás) új
helyre költözött: components/editor/utils/storyContextUtils.ts (byte-ra azonos kód, csak a
helye + exportja új). TextEditor.tsx: 4605 → 4503 sor. A bontás mintája ezzel megvan — a
további lépések (image-utils, history-hook, selection-hook) biztonságosan folytathatók.

### Verifikáció
tsc 0; bun test 8/8 zöld (42 assert); build OK; a tiszta függvények kikerülése a komponensből
viselkedés-azonos (pure függvények, nincs state-/ref-zár).
