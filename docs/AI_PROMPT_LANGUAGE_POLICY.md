# Global AI prompt and content-language policy

**Status:** implementation in progress  
**Branch:** `chatgpt/unified-english-prompts-repaired-20261202`  
**Date:** 2026-12-02

## Mandatory language separation

StoryAlive must treat these as separate values:

- **Prompt language:** English for every model-facing instruction, role, task, constraint, schema description and output rule.
- **Source/content language:** preserve the language of an existing manuscript. The detected source language takes precedence over the configured default content language when they differ.
- **Selected content language:** use this for new content when no source passage exists.
- **UI language:** use this for correction reasons, explanations, analysis summaries, feedback, labels and user-facing metadata.
- **Target language:** use only the language explicitly chosen for a translation task.

A different UI language must never silently translate the manuscript.

## Shared implementation

`services/ai/promptLanguagePolicy.ts` provides:

- `getLanguageName` — normalizes common locale codes to English language names.
- `buildPromptLanguagePolicy` — English-only general policy for text and structured content.
- `buildMediaLanguagePolicy` — English production instructions, source-language preservation for visible media text and UI-language explanations.

## Integrated modules in this branch

The shared policy and English task instructions have been applied to:

- `services/ai/aiText.ts` — story generation, translation, analysis, correction, proofreading, expansion, continuation, formatting and blurb generation.
- `services/ai/aiOutline.ts` — story outline generation and chunk-context labels.
- `services/ai/aiCalendar.ts` — event discovery and calendar text.
- `services/ai/aiImage.ts` — image prompt generation and visible-lettering rules.
- `services/ai/aiMedia.ts` — game-code, comic-script and video generation.
- `services/ai/storyAnalyzer.ts` — Story Bible extraction and screenplay scene generation.
- `components/GameCreator.tsx` — game analysis, quests and item generation.
- `components/ComicCreator.tsx` — mood analysis and character detection.
- `components/AudiobookCreator.tsx` — character detection, paragraph emotion/pacing, chapter splitting, music recommendations and text preparation.
- `services/geminiService.ts` — tabletop-game JSON generation.
- `services/ai/aiBase.ts` — local HTTP model traffic uses the server proxy unless direct mode is explicitly enabled.
- `services/ai/aiConstants.ts` — remaining model-facing strategy instruction translated to English.

The weekly desk-calendar template metadata was also corrected: the misleading 12-page value was removed because the generator produces one page per week (52 or 53 depending on the selected year).

## Protected areas

This branch does **not** rewrite or optimize:

- `components/TextEditor.tsx`
- `components/editor/EditorLayoutEngine.ts`
- Book pagination, page measurement, hyphenation, margins, cursor/scroll restoration or WYSIWYG behavior.
- BookBinder and book export behavior.

The requested editor performance investigation remains a separate profiling task. No performance gain is claimed without before/after measurements.

## Automated checks executed

| Check | Result | Notes |
|---|---:|---|
| esbuild syntax transform | PASS 14/14 | All modified TypeScript/TSX modules parsed. |
| Vite production build | PASS | 712 modules transformed; existing chunk-size and mixed static/dynamic import warnings remain. |
| Node prompt-policy tests | PASS 6/6 | Uses Node's built-in `node:test`, not Bun. |
| Browser smoke test | PASS with one transient 400 | App rendered with the “Helyi modellek tesztje” marker; test project API and 17-model catalogue were reachable. A first build attempt exposed missing Vite version defines; the official repository `vite.config.ts` was then applied and the build passed. |
| Full project `tsc --noEmit` | NOT CLEAN | The local October source snapshot produced 32 errors in legacy/incomplete files and type mismatches. This is not evidence that the current GitHub branch has a clean typecheck; a full up-to-date source checkout is still required. |

## Local-model test status

The local API is available at `http://127.0.0.1:1235/v1`. Its catalogue lists 17 entries, including text, vision, TTS and embedding models; these are not all interchangeable text-generation models.

Initial controlled tests on 2026-12-02:

- `qwen3-4b`: model load failed after approximately 112 seconds. Not a successful test.
- `sambalingo-hungarian-chat`: a short connection test returned a generic refusal/boilerplate response in approximately 24 seconds rather than the requested exact token. Not suitable based on that test.
- `uncensored-phi-3-mini-4k-geminified`: returned the requested `READY` control response in approximately 58 seconds. This is only a connectivity/instruction-following check, not yet a proofreading pass.

A full proofreading test is in progress using a 950-character passage from the user's copied Hungarian test manuscript. The prompt is English, the corrected source snippets must remain Hungarian, and the explanations/categories must be German to test language separation. Results must be judged by JSON validity, exact source-span matching, language of corrections and language of explanations.

Do not mark a model successful unless it returns usable corrections rather than merely loading or replying.

## Remaining work

1. Complete the real proofreading benchmark and record each model's latency and output quality.
2. Run the same language-policy test through StoryAlive's actual editor actions (fix, proofread, expand, continue and format), not just direct API calls.
3. Audit any remaining AI call sites used by publication/newsletter generation and any template-specific assistants.
4. Implement and test calendar-cell editing, interest-based event highlighting, newspaper/magazine independent article blocks and image layers as separate stages.
5. Profile page transitions before making any editor performance changes.
6. Re-run lint/typecheck against a complete current-source checkout rather than the October local snapshot.
