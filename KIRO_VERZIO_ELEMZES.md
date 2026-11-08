# KIRO-VERZIÓ ELEMZÉSE — hasznos elemek leltára (beépítés ELŐTT)

> Készült: 2026-11-08. Forrás: `upload/STORYALIVE_FULL_SOURCE.txt` (a „KIRO
> projects/StoryAlive collaboration" Next.js 14-es változat teljes forrása,
> 125 fájl). Cél: a jelenlegi sandbox-verzió (Vite + React + Express)
> szemszögéből kigyűjteni, mi az, amit érdemes átvenni — és mi az, amit
> NEM érdemes. A beépítés csak a felhasználó kiválasztása után kezdődik.

---

## 1. Kontextus: a FLUX-minta már beépült (F1/F1b, 2026-11-08)

A Kiro-javaslat képgenerálási magját (böngészőszerű fejlécek, újrapróbálkozás,
base64, méretellenőrzés) a múlt alkalomban már adaptáltuk
(`server.ts /api/image-gen` + `services/ai/aiImage.ts`). Fontos: a MI
implementációnk SZIGORÚBB, mint a Kiroé — lásd 3. fejezet.

## 2. Már fedett területek (nincs teendő)

| Kiro-funkció | Mi fedi nálunk | Értékelés |
|---|---|---|
| Képproxy FLUX-szal, retry, base64 | `server.ts /api/image-gen` (F1b: 402-placeholder szűrés + retry-after kivárás) | Mi szigorúbbak vagyunk |
| 3-szintű képfallback | `aiImage.ts` proxy → canvas → placeholder | Ugyanaz, sőt a 2. szint is nofeed=true |
| Szöveg-chunkolás bekezdésen | `aiUtils.splitIntoParagraphChunks` (mondat-határ, AUTO kontextusablak, 50-chunk cap) | Egyenértékű vagy jobb |
| Kép-placeholder megőrzés formázásnál | `aiUtils.protectImages/restoreImages` + `replaceNonTextWithPlaceholders` | Fedett |
| JSON-válasz javítás | `aiUtils.extractJson` | Fedett |
| Modell-fallback, éjjeli műszak | `aiFallback.runWithFallback` (backoff [5,10,20,60,120,240]s, visszautasítás-stratégiák) | Erősebb, mint a Kiro retry-ja |
| Éjszakai munka + félbeszakadás folytatása | `pending_ai_work_<projectId>` + auto-resume (App.tsx) | Fedett |
| Autosave | 2 s IndexedDB + 30 s FSA-fájl + beforeunload + quota-kezelés | Fedett |
| Élő modelllista lekérés | `aiBase.refreshAvailableModels` (Google, OpenAI-kompatibilis, Pollinations szöveg, dedup) | Fedett |
| Provider health-teszt, modell-teszt | `SettingsModule.runProviderHealthCheck` + `aiBase.testConnection` (valós hívás, latency, 429-üzenetek) | Fedett |
| Export (EPUB/PDF/DOCX) | E1–E5 + H1–H5 merge (EPUB xhtmlify, TOC-lap, FB2, Apple Books fixált, MD) | Mi jóval tovább vagyunk |
| i18n | hu/en/de/fr, közel teljes paritás | Kiro: csak hu/en/de |
| Súgó-rendszer | ~110 magyar tooltip (SmartTooltip/InfoTooltip) | Fedett (nyelvi bővítés: lásd E3) |
| Kép-dialógus alapok | 29 stílus / 15 keret / 4 felbontás / 5 tájolás / kontextus-csúszka | Fedett (kiegészítés: A2) |
| AI Író modul | `AIGenerator.tsx` (STORY/TRANSLATION/ANALYSIS/BIBLE + prompt-mód) | Fedett |
| Papírbeállítások (hasábok, tükörmargó, elválasztás) | `types.ts` (columns, mirrorMargins, hyphenation+strength) | Fedett |
| Naptár AI eseménykeresés | `aiCalendar.discoverCalendarEvents` (12 kategória) | Fedett (bővítés: E2) |

## 3. CSAPDÁK — amit NEM szabad átvenni

1. **A Kiro képproxy elfogad minden 200-as képválaszt.** Nálunk (F1b) mért
   tény: a Pollinations 402-es korlát esetén böngészőszerű fejlécekkel egy
   STATIKUS 11 935 bájtos placeholder JPEG-et ad vissza képnek álcázva —
   a Kiro kódja ezt feldolgozná „sikeres képként". A mi `response.ok +
   image/* + ≥1000 bájt + 402-kor kivárás` logikánk maradjon.
2. **`app/api/audiobook/generate/route.ts`: mock.** Egy SoundHelix minta-MP3-at
   ad vissza; az ElevenLabs-hívás csak kikommentezett vázlat.
3. **`app/api/film/video/route.ts`: mock** (videoUrl: null).
4. **Közösségi modul: stub.** `CommunityProjects.tsx` beégetett mock-projektek,
   `lib/supabase.ts` placeholder kulcsok, `realtime.ts` Yjs-váz (y-webrtc
   publikus signaling szerverrel). Ötletnek jó, kódnak nem.
5. **`app/api/settings/keys/route.ts`: sérült kód** (`resultatch[1]]` —
   szintaktikailag hibás sor) + titkos kulcsok írásása sima .env.local-ba.
   Skip.
6. **`middleware.ts` / auth**: Supabase-auth váz, placeholder környezettel.
   Skip.

## 4. HASZNOS TALÁLATOK — beépítésre jelöltek

### A) Képprompt-minőség (a legerősebb csoport)

**A1. Kurzor-alapú, mondathatár-igazított kontextus-kivágás — JELENLEGI HIBA JAVÍTÁS.**
- Kiro: `ImageGeneratorDialog.extractContext()` — a kurzor POZÍCIÓJÁTÓL,
  szószámmal mérve, `before/around/after` üzemmódban, MONDATHATÁRRA igazítva
  (magyar nagybetűk: `[A-ZÁÉÍÓÖŐÚÜŰ]`, mondatvég-nyújtás max +50 szó),
  élő előnézettel.
- Nálunk most: `TextEditor.tsx:925` — `innerText.substring(0, contextLength)`:
  MINDIG a dokumentum ELEJÉRŐL vesz N karaktert. A modálban meglévő
  kontextus-forrás választó (előtte/körül/utána) és a kurzor helye
  figurel sem. → A felhasználó általában A KURZOR KÖRÜLI jelenetet akar
  illusztrálni, nem a könyv első oldalát.
- Beépítés: a Kiro-logika átírása `TextEditor.tsx handleAutoPromptImage`-be
  (a kurzor-offsetet a `savedRange`/Selection adja), opcionálisan előnézeti
  sor a modálba. **Kis munka, nagy haszon.**

**A2. Keret-promptok bővítése + „bezáró" instrukció.**
- Kiro: 21 keret angol prompt-kifejezéssel, pl. `neon glowing border, electric
  neon tube frame…`, `shattered mirror frame…`, `Celtic knot border…`, és a
  buildFinalPrompt fűzi hozzá: „the entire image is enclosed within this
  frame, frame is clearly visible" — ez mérhetően javítja, hogy a keret tényleg
  megjelenjen.
- Nálunk: 15 keret rövid kifejezésekkel (IMAGE_FRAMES), bezáró instrukció nincs.
- Beépítés: 11 új keret (neon, törött tükör, virágkoszorú, kelta, képregény-
  panel, akvarell-szél, kötél, hópehely, villám, minimál fekete, vignetta)
  + a bezáró mondat a prompt-összeállításba. **Kis munka.**

**A3. Prompt-tisztítás bővítése.**
- Kiro a modellválaszból leszedi: ``` kódkereteket, wrapelő idézőjeleket,
  és a vezető „here is / image prompt: / prompt: / result:" prefixeket.
- Nálunk: csak HTML-tag és újsor törlés (`aiImage.ts:102`).
- Beépítés: 2-3 regex a `generateImagePrompt` végére. **Apró, robusztussági
  haszon.**

**A4. Kép újragenerálása a helyén.**
- Kiro `ImageEditPanel.handleAIRegenerate`: a beszúrt képre kattintva prompt-
  mező → új FLUX-kép → a `<img src>` cseréje in-place.
- Nálunk: `TextEditorImageTools` csak méret/forgatás/tükrözés/igazítás/felirat —
  újragenerálás nincs (amit beszúrtunk, az marad).
- Beépítés: „AI újragenerálás" szekció a képeszközökbe (a `generateImage`
  szolgáltatásunkat hívja). **Közepes munka, kellemes UX.**

### B) Képgeneráló proxy bővítések (csak API-kulccsal élnek)

**B1. DALL-E érvényes méret-illesztés + Stability + HuggingFace szerveroldalon.**
- Kiro: DALL-E-nál a kért méretet a modell engedélyezett méreteihez
  illeszti (`validSizes` snapshot — megspórolja a 400-as hibákat); Stability-
  nél képarány-mapping (1:1 / 3:2 / 16:9 / 2:3 / 9:16); HuggingFace-nél a
  503-as „modell töltődik" állapot emberi üzenettel.
- Nálunk: OpenAI-képgenerálás kliensoldalon van (méret-illesztés nélkül),
  Stability sehol.
- Beépítés: opcionális branchek a `/api/image-gen`-ben (kulcsot a kliens
  küldi, mint ma is a token). Csak akkor ér valmit, ha kulcsos képgenerálást
  is akarunk szerveroldalon. **Közepes munka, feltételes haszon.**

**B2. Pollinations KÉPMODELL-lista élő lekérése.**
- Kiro `/api/ai/models`: `gen.pollinations.ai/image/models` is lekérve,
  videómodellek kiszűrése/címkézése (veo/seedance/wan/ltx), fizetősek jelölése
  a leírás „(paid)" alapján, duplikátum-szűrés.
- Nálunk: a `refreshAvailableModels` csak a SZÖVEG-modelleket kéri élőben;
  a képmodellek (flux, turbo, sana) statikusan vannak a staticRegistry-ben.
- Beépítés: egy fetch + merge a staticRegistry kép-szekciójába. **Kis munka.**

### C) Determinisztikus (AI-NÉLKÜLI) formázók

**C1. Helyi formázó-motor: általános + forgatókönyv + önéletrajz.**
- Kiro `lib/ai-actions.ts: codeFormatToHtml / codeFormatScreenplay /
  codeFormatResume` (~180 sor, tiszta JS):
  - általános: markdown `#` címsorok, NAGYBETŰS rövid sorok → h2, üres sor
    utáni rövid cím → h3, idézetek → blockquote;
  - forgatókönyv: `INT./EXT.` → félkövér nagybetűs jelenetfejléc,
    `CUT TO:/FADE OUT:` → jobbra zárt átmenet, NAGYBETŰS rövid sor → középre
    zárt karakternév, `(V.O.)/(CONT'D)` → dőlt behúzás, dialógus → 25%-os
    behúzás, akció → normál;
  - önéletrajz: szekciófejlécek, felsorolások.
- Érték: AZONNALI, ingyenes, offline formázás AI-hívás nélkül — a
  forgatókönyv-formázó kifejezetten jól párosul a MovieMaker modullal.
  Nálunk a „formázás" action kizárólag AI-alapú (token-költség, lassú,
  néha túlfordít).
- Beépítés: új lib (`services/localFormatter.ts`) + „Gyors formázás (AI
  nélkül)" pont a formázás-flowban. **Közepes munka, egyedi képesség.**

### D) Modell-választó UX metaadatok

**D1. Provider-metaadatok: `apiKeyUrl`, `registrationRequired`, `freeLimit`,
`strengths/weaknesses`.**
- Kiro: minden providernél van közvetlen kulcsigénylő URL (pl. enter.pollinations.ai,
  openrouter.ai/keys), „ingyenes limit" leírás, erősség/gyengeség címkék.
- Nálunk: a ModelManager-ben nincs „hol szerezzek kulcsot" link és nincs
  erősség/gyengeség súgó.
- Beépítés: metaadat-mezők a staticRegistry-be + „Kulcs beszerzése" link a
  beállításokban. **Kis-közepes munka.**

**D2. `suggestLargeContextModel` figyelmeztetés.**
- Kiro: ha a szöveg >2000 szó és a modell kontextusa <200k, providerspecifikus
  nagy-kontextus javaslatot ad (pl. „Gemini 2.5 Pro, 1M token").
- Nálunk: az AUTO chunk-size inkább darabol (más filozófia, nem rossz), de a
  „vágd inkább nagyobb kontextusú modellre" tipp hasznos figyelmeztetés lehet
  hosszú könyvnél. **Apró kiegészítés.**

### E) Nagyobb vállalások — csak kérésre

**E1. `.story` formátum verziómező + meta.**
- Kiro: `version: '1.0'|'2.0'`, `app: 'StoryAlive'`, meta (created/modified/
  wordCount/tags), legacy-detektálás, `ensureStoryExtension`.
- Nálunk: `{project, suggestions, bookSettings}` verzió NÉLKÜL (a betöltő
  toleráns, de jövőbeli átalakításokhoz nincs horgony).
- Javaslat: verziómező felvitele (visszafelé kompatibilisen) + wordCount/meta
  a mentésbe. **Kis munka, jövőbiztosítás.**

**E2. Naptár-kategória bővítés.**
- Kiro 16 kategória + utasítások (névnapok éves listája, holdfázis-számítás,
  iskolai naptár, filmfesztiválok, tech-konferenciák, gasztro, természet,
  vallási, nemzetközi napok). Nálunk 12 kategória; a magyar névnapok nálunk
  statikus táblában vannak (calendarGenerator NAMEDAYS), de pl. holdfázis és
  filmfesztivál-kategória nincs. **Apró prompt-bővítés.**

**E3. Súgószövegek többnyelvűsítése.**
- Kiro: typed `HelpKey` unió + hu/en/de szövegek. Nálunk: 110 magyar-only
  tooltip. A typed-kulcs koncepció + az i18n-infra (már 4 nyelv) kiegészítése
  fordítási munkával. **Közepes-nagy munka, kozmetikai haszon.**

**E4. Inline AI-utasítás jelek a szövegben (AIInstructionExtension).**
- Kiro: kijelölésre „utasítás-jel" ragasztható, a kötegfeldolgozás jel-enként
  fut. Nálunk: globális utasítás-mező (TextEditorInstructionModal). A mi
  contenteditable-motorunkon más implementációt igényel. **Nagy munka,
  feature-ötlet.**

**E5. Közösség/auth/valós idejű együttszerkesztés (Supabase + Yjs).**
- Kiro állapota: mock adatok + placeholder kulcsok → átvennivaló kód nincs.
  Ha a jövőben kell, tervnek jó (piramis-együttműködés, szavazás, kurátor),
  de ez önálló projekt. **Csak döntés esetén.**

## 5. Javasolt beépítési sorrend

| # | Tétel | Méret | Haszon |
|---|---|---|---|
| 1 | A1 kurzor-alapú mondathatár-igazított kontextus | kicsi | hiba-javítás, mindennapi használat |
| 2 | A3 prompt-tisztítás | apró | robusztusság |
| 3 | A2 keretek + bezáró instrukció | kicsi | vizuális minőség |
| 4 | C1 helyi formázók (főleg forgatókönyv) | közepes | új képesség, 0 költség |
| 5 | B2 élő képmodell-lista | kicsi | frissesség |
| 6 | A4 kép újragenerálása helyben | közepes | UX |
| 7 | D1 provider-metaadatok + kulcs-URL | kis-közepes | UX |
| 8 | B1 DALL-E size-snap + Stability + HF proxy | közepes | csak kulcsossal |
| 9 | E1 .story verziómező | kicsi | jövőbiztosítás |
| 10 | E2 naptár-kategóriák | apró | tartalom |
| 11 | E3 súgó-fordítások | nagy | opcionális |

A fenti 1–3. egyetlen F2-es feladatcsomagban is elvégezhető (ugyanazt a
fájlt érintik); a 4. külön K1-es (formázó) feladat; a többi igény szerint.

## 6. Melléklet: Kiro forráshelyek

- Kontextus-kivágás: `components/modules/editor/ImageGeneratorDialog.tsx` (extractContext, RESOLUTIONS, FRAME_MODIFIERS, buildFinalPrompt)
- Képproxy: `app/api/ai/image/generate/route.ts` (generateOpenAI/generateStability/generateHuggingFace)
- Képprompt-generátor: `app/api/ai/image/prompt/route.ts`
- Modell-lista: `app/api/ai/models/route.ts` (pollinations image-models, videó-szűrés)
- Helyi formázók: `lib/ai-actions.ts` (codeFormatToHtml / codeFormatScreenplay / codeFormatResume, suggestLargeContextModel)
- Provider-regiszter: `lib/ai-providers.ts` (apiKeyUrl, freeLimit, strengths/weaknesses)
- Kép szerkesztés/újragenerálás: `components/modules/editor/ImageEditPanel.tsx`
- Naptár-esemény generátor: `app/api/calendar/events/route.ts` (16 kategória)
- .story formátum: `lib/story-format.ts`
- Súgó: `lib/help-texts.ts` (typed HelpKey, hu/en/de)


---

## 7. UTÓIRAT — beépítés elszámolása (2026-11-08, a felhasználó zöld jelzése után)

A felhasználó engedélyt adott a beépítésre („vedd át ami hasznos lehet… majd
alaposan teszteld"). ELKÉSZÜLT: A1 (kurzor-alapú kontextus, jelölőkarakteres
pontos méréssel), A2 (21 keret + bezáró instrukció + a halott felbontás- és
keretválasztók valódi alkalmazása), A3 (prompt-tisztítás), A4 (kép
újragenerálása helyben), B2 (élő képmodell-lista, 86 modell), D1 (provider-
metaadatok + kulcsszerzési linkek), D2 (nagy-kontextus figyelmeztetés),
C1 (AI-nélküli formázók: általános/forgatókönyv/önéletrajz), E2 (16
naptár-kategória). NEM került be: B1 (csak kulccsal élő proxy-ágak), E1
(.story verziómező), E3 (súgó-fordítások), E4 (inline AI-utasítás jelek),
E5 (közösség — a Kiróban mock).

ÚJ, az elemzésnél mélyebb gyökérok a naptár/újság hasznavehetetlenségére: nem
(elsősorban) a generátorok hibája volt, hanem (1) a ContentSanitizer DIV→P
konverziója + stílustisztítása, (2) a sablonválasztás ráolvasztásos öröklése
(a könyv tükörmargója/guttere/columns-ja átszállt a naptárakra) és (3) a
tördelő szöveg-osztása, ami a rácsok közepén vágott. Mindhárom javítva
(story-template-container védelem + semleges sablonbázis + szakaszhatár-osztás).
