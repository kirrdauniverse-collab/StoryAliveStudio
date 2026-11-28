# Standalone module hardening

Branch: `feature/module-capability-hardening-main`

This branch is based directly on `main`. It intentionally does not modify the text editor, BookBinder, or the editor's embedded AI assistants.

## Changes

- **Comic Creator**
  - Checks remote image responses before attempting export.
  - Produces actual PNG-encoded files from PNG/JPEG/WebP source images instead of merely choosing an extension based on the source format.
  - Escapes ComicInfo XML metadata so titles and summaries containing ampersands, quotes, or angle brackets remain valid XML.
  - Uses safe filenames for exported files.
  - Normalizes panel images to PNG before embedding them in PDF, avoiding format-mismatch failures with WebP/JPEG sources.
- **Movie Maker**
  - Checks browser support for MediaRecorder/canvas capture before starting.
  - Rejects failed or invalid scene-image loads rather than silently rendering blank frames.
  - Waits for the recorder's completed Blob before reporting success.
  - Tracks per-scene generation outcomes so a partially failed storyboard is not reported as a complete success.
  - Stops media tracks and releases the temporary download URL after the browser has had time to start the download.
- **Game Creator**
  - Uses safe filenames and UTF-8 MIME declarations for generated HTML/Markdown downloads.
  - Releases temporary Blob URLs after download initiation.
- **Audiobook Creator**
  - Keeps the voice-preview callback synchronized with the currently selected speech speed.
- **Standalone AI Generator**
  - Validates reference-image type and size (15 MB maximum), reports read/decode/conversion failures, supports BMP-to-JPEG conversion, and uses functional state updates to avoid overwriting newer settings.
- **Shared export helpers**
  - Adds filename sanitization and XML text escaping, with focused unit tests.
  - Moves the tests under `tests/`, which is excluded from the app's TypeScript compilation but remains discoverable by `bun test`.

## Explicitly untouched

- `components/TextEditor.tsx`
- `components/BookBinder.tsx`
- AI editing/correction helpers used inside the text editor
- Pagination, page layout, and saved book defaults

## Verification

A GitHub Actions workflow was added to run, in order:

1. `bun install --frozen-lockfile`
2. `bun run test`
3. `bun run lint`
4. `bun run build`

The workflow has not yet reported a run/status in the available GitHub checks. Therefore these changes are source-reviewed, not yet build-, test-, or runtime-verified. The browser-only exports (PNG and WebM) still require an interactive browser test with real generated images.
