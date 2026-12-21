# StoryAlive AI reliability implementation report

Date: 2026-12-21
Baseline: `0ce04082c41715a1b31e8c8cc4426246bd2dcbce`
Branch: `implementation/ai-integrity-contract-2026-12-21`

## Commits

- `3454235` — `docs: define StoryAlive AI subsystem contract`
- `90b864d` — `fix: protect AI suggestions and Night Shift fallback`

The audit baseline branch and commit were not modified. No push or merge was performed.

## Implemented

1. Added `AI_SYSTEM_CONTRACT.md`, linked from `AGENTS.md`. It documents product quality philosophy, module responsibilities, lifecycle invariants, evidence terminology, and intended behavior for Night Shift, adaptive chunking, document replacement, cancellation, validation, and provider fallback.
2. Preserved Night Shift's intentional unlimited transient retry mode (`nightShiftMaxRetries = 0`). Added per-run model exhaustion so permanent failures/refusals cannot cause a failed model pool to cycle forever. Transient retries on the current model remain unlimited when configured.
3. Changed formatting aggregation so a full-document replacement is produced only when all required chunks succeed. Partial runs keep successful suggestions chunk-scoped and visibly warn that the result is incomplete.
4. Awaited `onBatchComplete` so asynchronous checkpoint/persistence work cannot race the next batch or final completion.
5. Moved full-document snapshot validation before any Range mutation. A stale full-document format request is rejected before it can modify the DOM.
6. Rejected HTML and plain-text suggestion replacements that span multiple document blocks unless the exact full-document snapshot matches. This prevents a generic Range deletion from removing intervening paragraphs or lists.
7. Added in-memory marker snapshots using a `WeakMap`. If a user edits content inside a suggestion marker, accepting that stale suggestion is rejected. Marker snapshots are not stored as manuscript HTML attributes.
8. Changed the editor accept/accept-all path so a stale marker failure does not fall through to a broad text search that could replace another occurrence.

## Verification

- Targeted Node/tsx tests: **39 passed, 0 failed**.
  - `tests/fallbackPolicy.test.ts`
  - `tests/formatSuggestionAggregation.test.ts`
  - `tests/searchManagerSafety.test.ts`
- TypeScript check: `tsc --noEmit` — exit code 0.
- Vite production build: `vite build` — exit code 0; 772 modules transformed.
- `git diff --check` — clean.
- Worktree clean after commits.
- `package-lock.json` unchanged.

The test/lint/build commands used the existing `C:\storyalive_github\node_modules` through a temporary junction because the isolated worktree had no installed dependencies. The junction was removed after verification; the original dependency directory remains present. No install or lockfile rewrite was performed.

## Known verification limits

- The full Bun test suite was not run: Bun is not installed in the environment, and the repository test runner would otherwise fetch Bun through `npx`. Only the targeted tests listed above were executed.
- No real local-model request was made.
- No authenticated online-provider request was made.
- No browser/UI test was performed; the existing Chrome session was not touched.
- No manuscript, Story Bible content, project save/export/backup, main branch, or MILO branch was modified.

## Existing build warnings

The production build succeeds, but Vite continues to report existing mixed static/dynamic imports for several services and an approximately 1.87 MB minified JS chunk. These warnings were not introduced as part of this focused AI integrity change and were not altered.

## Next recommended work

Continue with project-scoped AI run identity/checkpoints, marker-free save-path verification, provider AbortSignal propagation, and broader chunking coverage. Treat the full Bun suite and real-provider/browser tests as separate verification gates. Keep all future changes on a branch/worktree separate from the audit baseline until reviewed.


## Follow-up implementation: project-scoped AI state (2026-12-21)

- Emergency run checkpoints now use a project-specific storage key and carry the project ID. A project can only restore or clear its own checkpoint.
- Automatically rejected AI candidates now use project-specific storage keys; the editor sidebar reads and writes only the active project's rejected-candidate list.
- The AI edit request passes the active project ID through to checkpoint and rejected-candidate persistence.
- The editor's async state loader now uses a generation token. If the user switches projects while IndexedDB loading/conversion is pending, stale results are discarded; delayed marker restoration is also guarded against an outdated generation.
- Updated the checkpoint persistence contract test to assert project-scoped calls.

Verification for this follow-up:
- TypeScript: `tsc --noEmit` passed (exit 0) using the existing main-worktree dependencies through a temporary junction; the junction was removed afterward.
- Vite production build: passed (772 modules). Existing mixed static/dynamic import and large-chunk warnings remain.
- Runtime isolation check: 6 assertions passed for separate project checkpoint save/load, cross-project isolation, and per-project clearing.
- `git diff --check` passed.
- Bun-based test suite was not run because Bun is unavailable in the environment. No live model/provider or browser test was performed.
- `package-lock.json` unchanged; no main-worktree files, Story Bible content, export, backup, or MILO project files were modified.
## Follow-up reliability pass — 2026-12-21 (autonomous)

- AI suggestion markers are now unwrapped and stripped before `.story` persistence and before the shared `cleanContentForExport` path. Manuscript text is preserved; transient `data-suggestion-id` and marker wrappers are not exported.
- HTML chunking now uses the existing conservative block-boundary splitter when `DOMParser` is unavailable or throws, rather than passing an oversized HTML document as one chunk.
- LanguageTool now splits text exceeding 20,000 characters into sequential, whitespace-bounded requests (18,000-character target), checks cancellation between requests, and combines/deduplicates advisory hints. LanguageTool failures remain advisory and do not abort the AI proofreading run.
- Puter Stop handling now preserves an aborted state instead of normalizing it into a retryable provider error. Limitation: the Puter SDK does not expose an AbortSignal, so the client can stop waiting and prevent fallback retries, but cannot prove cancellation of the underlying SDK/network operation.
- Added regression coverage for marker stripping/export and oversized LanguageTool chunking.

Verification in this pass:
- Node/tsx targeted tests: 50 passed, 0 failed (fallback, aggregation, SearchManager safety, sanitizer/export, LanguageTool oversized chunking).
- TypeScript `tsc --noEmit`: passed.
- Vite production build: passed (772 modules); pre-existing mixed-import and large-chunk warnings remain.
- No real provider credentials, real model request, or browser UI session were used. No Story Bible content or manuscript content was modified.
## Follow-up reliability pass — 2026-12-21 (continued)

- Added `inspectJsonArray`, a non-breaking parse-result API that distinguishes valid data, an explicitly valid empty array (including known wrapper arrays), and malformed/non-array output. Existing `extractJson` callers remain compatible; the new API is available to callers that need to distinguish model failure from a legitimate no-suggestions result.
- Custom providers configured with localhost, loopback, or supported private-LAN URLs now receive the conservative local adaptive chunk profile, output-token ceiling, and oversized-chunk guard. Cloud custom providers retain their normal provider profile.
- Verified the editor progress UI already avoids a misleading `0/0` percentage: when total is zero it displays the preparation state. No additional code change was necessary for that item.

Verification:
- Targeted Node/tsx tests: 53 passed, 0 failed across fallback, format aggregation, editor replacement safety, sanitizer/export, LanguageTool large input, JSON parse-result distinction, and adaptive local chunking.
- TypeScript `tsc --noEmit`: passed.
- Vite production build: passed (772 modules). Existing mixed static/dynamic import and >1.5 MB chunk warnings remain.
- No real online provider/model request and no browser UI session were performed. The user will perform hands-on testing after this push.
