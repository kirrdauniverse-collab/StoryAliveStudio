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
