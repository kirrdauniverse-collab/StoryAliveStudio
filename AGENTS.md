# Current Agent Handoff (2026-12-10)

> Read this section first. This workspace has uncommitted user changes; preserve them. Historical branch/merge reports below and in other documents contain unverified readiness claims and must not be used as merge instructions.

## Safe repository workflow
- Inspect `git status` and the exact diff before editing. Do not discard, overwrite, commit, or push user changes unless explicitly asked.
- Never ask for or accept GitHub tokens in chat. Authenticate locally with Visual Studio/Git Credential Manager or `gh auth login`; verify that the signed-in account has repository write access before retrying a push.
- Never add active API keys or tokens to source-controlled configuration. If a real credential is found in a tracked file or repository history, revoke/rotate it and remove it safely before sharing or pushing.
- Do not merge feature branches based on old reports. Branches are substantially divergent; compare each branch to current `main`, inspect its diff, then run targeted build/tests before considering any merge.
- Current local-model defaults: Ollama `11434`, LM Studio `1234`, Bionic `1235`, GPT4All `4891`. Only Ollama and LM Studio have the server-side launcher; Bionic must be started/configured in its own app.
- Validate model output at integration boundaries: text/code is normalized, audio must be playable media, and image/video workflow outputs must have matching MIME types. Do not convert errors into empty successful output.

## Goal
StoryAliveAI: 8 kijelölt feladat elvégzése — biztonsági mentés, kijelölés-megőrzés, kurzor kontraszt beállításokkal, projektnév dátumbélyege, alapértelmezett szerkesztő beállítások, egyszerűsített Belív készítő Fotó/Renderelt módokkal, nyomdai PDF mentés opciókkal, és a Belív teljesítményjavítása.

## Changes Made

### 1. Biztonsági mentés
- Git commit `cd1075e` + `d854b23` előzmények, majd commit `af4b4e2` a feladatok előtt; `backup_*` mappák jelenléte ellenőrizve (nem írhatók felül).

### 2. (1. feladat) Kijelölés megőrzése műveletek után
- TextEditor: offset-alapú kijelölés-restore, hogy a formázás/átalakítás ne veszítse el a kijelölt szöveget.

### 3. (2. feladat) Kurzor kontraszt + beállítás
- `types.ts`: `cursorStyle?: 'neon' | 'classic' | 'text'` és `caretColor?: string` a `BookConfiguration`-be.
- `TextEditor.tsx`: az `editor-content` osztály `cursor-<style>`-t kap; `--editor-caret-color` CSS változó a caret színhez.
- `TextEditorSettings.tsx`: "Kurzor és Kijelölés" szekció — kurzor stílus (Neon / Neon Kék / Klasszikus / Rendszer) + caret szín választó.
- `index.css`: kontrasztos neon I-beam kurzor SVG-kursorokkal (neon, neonblue, classic, text), `caret-color: var(--editor-caret-color, #4f46e5)`.

### 4. (3. feladat) Új projekt időbélyeges neve
- `App.tsx` `handleNewProject`: a mentési párbeszéd `Új StoryAlive projekt (YYYY-MM-DD HH-MM-SS)` nevet kínál, hogy sosem írjon felül meglévő `.story` fájlt.

### 5. (4. feladat) Alapértelmezett szerkesztő beállítások
- `OtherConstants.ts` `DEFAULT_BOOK_SETTINGS`: A5, 15mm margók mindenhol, 6mm borda (tükörmargó), 0mm kifutó, TNR 12pt, sortávolság 1.15, elválasztás ki, első sor behúzás ki, üres első oldal ki, `pageNumberStyle: 'arabic'`, fehér papír.
- `ProjectTemplates.ts` BOOK sablon szinkronizálva (hyphenation ki, bleed 0, lineSpacing 1.15, arab oldalszám, indentFirstLine ki, blankFirstPage ki).

### 6. (5. feladat) Egyszerűsített Belív készítő
- `BookBinderInterior.tsx`: csak Papír Színe + Papír Típusa (70/80/100/120g) + 2 készítési mód (Renderelt / Fotó Alapú). Formátum és Papír(g) eltávolítva — méret a Szerkesztőből jön.
- `BookBinderConstants.ts`: `PAPER_TYPES` lista hozzáadva.

### 7. (6. feladat) Fotó alapú zoom + renderelt pontosság
- `BookBinderPreview.tsx`:
  - Renderelt mód: **nincs html2canvas** — a `NativePage` DOM-ban rendereli pontosan a szerkesztő beállításaival (gyors).
  - Fotó mód: html2canvas `scale: 2` képek, `ZoomIn` gomb + teljes képernyős zoom modál (+100%/‑100%, 100–400%).
  - Új `zoomLevel`/`zoomedPage` state, `NativePage` `onZoom` prop.

### 8. (7. feladat) Nyomdai PDF mentés
- Új `components/PrintExportDialog.tsx`: kimenet típus (Nyomdai / E-BOOK / Egyszerű PDF), színmód (RGB/CMYK), DPI (150/300/600), szóelválasztás, borító beillesztés, tartalomjegyzék opció.
- `mediaExport.ts`: új `generateBookPDF(project, options)` — CMYK papírfill (`rgbToCmyk`), opcionális borító + TOC oldal, DPI-alapú `pdfScale`, lelassított/tömörített opciók; `generateFullBookPDF` marad mint wrapper.
- `BookBinderPreview.tsx`: "Nyomdai Mentés" gomb megnyitja a párbeszédablakot.

### 9. (8. feladat) Belív teljesítmény
- Renderelt mód html2canvas nélkül (hatalmas gyorsulás).
- PDF generáláskor `onProgress` callback + progress bar a párbeszédablakban.
- Egyszerű PDF: kevesebb paint-delay (5ms vs 20ms).

## Remaining Known Issues
1. **Pre-existing TS hibák** az AIGenerator/MovieMaker/ModelManager/aiBase stb. fájlokban — nem érintettek a feladatok által.
2. **Big JS chunk** (~2.3MB) — chunk split/size warning a vite buildnél; nem töri a buildet.
3. **Fénykép mód még erőforrásigényes** hosszú könyveknél (html2canvas minden oldalra scale 2) — renderelt mód az ajánlott.

## Relevant Files
- `App.tsx:254-281` — handleNewProject időbélyeg
- `components/OtherConstants.ts` — DEFAULT_BOOK_SETTINGS (A5, 15mm, TNR 12, 1.15, arab)
- `components/ProjectTemplates.ts` — BOOK sablon szinkron
- `components/BookBinderInterior.tsx` — egyszerűsített Belív készítő
- `components/BookBinderPreview.tsx` — zoom + no-html2canvas renderelt mód
- `components/PrintExportDialog.tsx` — ÚJ: nyomdai mentés opciók
- `services/mediaExport.ts` — generateBookPDF (CMYK, DPI, borító, TOC, progress)
- `components/TextEditor.tsx:1495` — cursor-style osztály + caret szín
- `components/TextEditorSettings.tsx:263-290` — Kurzor és Kijelölés szekció
- `index.css:259-330` — neon/classic/text kurzor osztályok

## 2026-12-17-i rendezés — kötelező olvasmány

Mielőtt ebben a repóban dolgoznál, olvasd el a
[`docs/VALTOZASOK-2026-12-17.md`](docs/VALTOZASOK-2026-12-17.md) fájlt.
Az írja le, melyik 11 repó aktív és melyik 8 archivált, hogyan állítható
vissza egy archivált ág, és hogy a `fix/kulcs-szivargas-2026-12-17`
biztonsági ágak még nincsenek összefésülve. Archivált repóban vagy ágon ne
kezdj új munkát Sanyi kifejezett kérése nélkül, API-kulcsot pedig soha ne
írj fájlba, repóba, commitba, issue-ba vagy chatbe.
