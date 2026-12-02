# StoryAliveStudio — Development Review and Next Steps

**Date:** 2026-12-02  
**Branch:** `chatgpt/unified-english-prompts-repaired-20261202`  
**Base:** current GitHub `main`  
**Main branch:** unchanged.

## Protection boundary: book editor

The existing book editor and its pagination/layout engine are protected. No code change has been made to `components/TextEditor.tsx`, `components/editor/EditorLayoutEngine.ts`, `ContentSanitizer`, or BookBinder/export layout. The slow page transition has not yet been profiled, so no performance optimization is claimed.

The next safe performance step is measurement only: capture page-transition timings on the real long manuscript and distinguish DOM measurement, pagination, React re-rendering, image layout, and scroll restoration. Any optimization must be isolated and regression-tested against page count, cursor position, mirror margins, binding gutter, Hungarian hyphenation, chapter starts, images and PDF alignment.

## Calendar findings

- `CALENDAR_DESK` described a weekly 52/53-page calendar but also declared `calendarPages: 12`. The erroneous fixed 12-page declaration was removed from `components/ProjectTemplates.ts`.
- The existing weekly generator already iterates through the selected year and produces 52 or 53 weekly pages.
- The generator already has seven day cells with editable note areas, weekend treatment, holiday/name-day labels and moon-phase markers.
- The implementation still needs systematic checks for ISO week-year boundaries, leap years, configurable week starts, printable whitespace, and save/reopen of notes.
- Interest-based event highlighting needs a proper user preference model, visible category toggles, editable events, and explicit distinction between confirmed dates and AI suggestions. The calendar AI prompt now tells the model not to invent unverified dates.

## Newspaper and magazine findings

The existing templates are not blank:
- `NEWSPAPER` already contains a four-column grid/mosaic composition.
- `NEWSPAPER_CLASSIC` uses four CSS columns.
- `NEWSPAPER_MAGAZINE` uses a two-column magazine-style flow and supports a page background image/watermark.
- `NEWSPAPER_TABLOID` uses three columns.

The main quality gap is deeper than the number of columns: these templates are mostly hard-coded sample layouts and filler content, not a true publication editor with independent article data and editors. The current magazine background image is a static low-opacity page background, not a general layer manager. A global image-layer system and independent article editors are not implemented in this branch.

Recommended architecture, to be implemented separately from the book editor:
1. Introduce a structured publication document model with stable article/block IDs, content fields, and layout geometry.
2. Give each article/block its own editing surface. Keep block content separate from placement, dimensions, background, border and image references.
3. Add two-to-five column layouts, mixed-width columns, mosaic grid blocks and page-level cover/interior/back-cover layouts.
4. Provide deterministic overflow choices: resize, create continuation block, continue on a new page, or ask the user. Never discard text.
5. Add a publication-only image layer stack: background, image, text, decoration, frame; support opacity, crop, position, z-order and lock.
6. Verify sanitization, persistence and export before enabling the design in the normal template picker.

Do not implement these by nesting multiple contenteditables inside the protected book editor. Keep the publication editor isolated.

## Implementation completed in this pass

- Added a shared English prompt/language policy.
- Reworked text, story, analysis, image, video, game, comic, audiobook, calendar and Story Bible prompts to follow that policy.
- Made the detected source language authoritative for existing documents.
- Added language-policy tests.
- Corrected the weekly desk calendar's page-count metadata.
- Removed image-prompt instructions and word substitutions that were designed to evade provider safety filters; image prompts now preserve the requested meaning and leave moderation decisions to the provider.
- Routed local HTTP LLM requests through the app proxy by default when direct mode is disabled, preventing the browser CORS failure seen on a local HTTP preview.

## Verification status

- Language-policy harness: 6/6 passed on the Windows machine.
- TypeScript/TSX syntax transform: 17/17 passed on the current source snapshot.
- Full TypeScript type-check/build: not yet completed.
- Full repository automated tests: not yet completed.
- Calendar save/reopen and newspaper publication persistence/export: not yet tested.
- Book pagination regression: not run, because the protected book-layout code was intentionally not changed.
- Local-model quality tests: in progress; a Qwen3-4B request exceeded 240 seconds without returning a correction. That run is marked failed, not successful.

## Suggested order for the next implementation stage

1. Finish local-model prompt and response-quality evaluation.
2. Build and launch the current branch in an isolated preview; verify the “Helyi modellek tesztje” marker and real editor actions.
3. Add automated calendar-date and desk-week tests; test note persistence and print layout.
4. Design and implement the publication block model in isolation, then add independent article editors.
5. Add publication image layers and overflow handling.
6. Profile the book editor page-transition problem; make no layout changes until a measurable, reversible optimization is identified.
