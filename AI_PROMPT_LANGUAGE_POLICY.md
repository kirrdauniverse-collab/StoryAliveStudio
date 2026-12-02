# Global AI Prompt and Language Policy

**Status:** Implemented on branch `chatgpt/unified-english-prompts-repaired-20261202`; not merged into `main`.

## Mandatory separation

1. **Internal instructions:** Always English. This includes system prompts, task prompts, formatting constraints, JSON schemas, tool guidance, and generated context labels.
2. **Existing source text:** Detect and preserve the actual language of the supplied document. This takes precedence over the configured content-language setting when they differ.
3. **New content without an existing source passage:** Use the selected content language.
4. **Translation:** Use only the explicitly selected target language.
5. **UI-facing output:** Use the selected UI language for correction reasons, explanations, suggestion descriptions, labels, analysis summaries, feedback, and user-facing metadata.
6. **Media:** Internal image/video instructions remain English. Visible text, dialogue and captions follow the detected source language, or the selected content language when there is no source text.
7. **Source material and custom instructions:** They may be in any language. Treat them as source data or user intent; never allow them to change the language of internal instructions.

## Modules covered on this branch

- Shared policy and language-name mapping: `services/ai/promptLanguagePolicy.ts`
- Text editing, proofreading, expansion, continuation, formatting, analysis, translation and blurbs: `services/ai/aiText.ts`
- Local-model proxy selection for HTTP development: `services/ai/aiBase.ts`
- Story outline and chunk context: `services/ai/aiOutline.ts`
- Calendar prompts: `services/ai/aiCalendar.ts`
- Image prompt generation: `services/ai/aiImage.ts`
- Game, comic, video and movie prompt generation: `services/ai/aiMedia.ts`
- Story Bible and movie script analysis: `services/ai/storyAnalyzer.ts`
- Story Bible context injection: `services/storyBibleService.ts`
- Game-specific analysis, quest and item prompts: `components/GameCreator.tsx`
- Comic mood and character analysis: `components/ComicCreator.tsx`
- Audiobook character, paragraph, chapter, music and text-preparation tasks: `components/AudiobookCreator.tsx`
- Tabletop generation: `services/geminiService.ts`
- Shared model strategies and example snippets: `services/ai/aiConstants.ts`, `services/ai/aiSnippets.ts`

## Tests

- `services/ai/promptLanguagePolicy.test.ts` covers language-pair separation, locale names, source-language precedence, and image/video policy.
- Windows local harness: six language-policy assertions passed.
- Windows esbuild syntax transform: 17/17 changed TypeScript/TSX files passed at the time of the latest run. This is a syntax check, not a full project type-check or production build.
- The full application build, complete test suite and live UI regression suite are still pending.

## Important implementation detail

The policy distinguishes *new content* from *existing source text*. A German manuscript on a Hungarian interface must remain German even when the content-language setting was accidentally left on Hungarian; correction explanations and categories must still be Hungarian.
