# StoryAlive AI System Contract
Version: 1.0
Baseline: `0ce04082c41715a1b31e8c8cc4426246bd2dcbce`
Purpose: preserve intended behavior and define safety boundaries for future developers, AI coding agents, reviewers, and test authors.

## 1. Product quality philosophy

StoryAlive does not promise perfect AI editing. It is an assisted editorial workflow. A useful outcome is measured by the quality and coverage of actionable suggestions, not by an unrealistic zero-error claim. For example, finding 150 useful issues out of 200 planted issues in a 20,000-word manuscript can be valuable. False positives, false negatives, missed issues, and stylistic disagreement are expected properties of probabilistic models.

The product must therefore:
- preserve the manuscript and project state even when model output is poor;
- make suggestions reviewable, attributable, and individually accept/rejectable;
- distinguish provider failure, invalid model output, validation rejection, and a valid empty result;
- support independent review by multiple models without implying that agreement proves correctness;
- never silently convert a partial or failed operation into a complete successful edit.

A model suggestion is not an authoritative correction. The user remains the editor.

## 2. Non-negotiable invariants

1. **Manuscript integrity:** no AI operation may silently delete or overwrite text outside its validated target.
2. **Story Bible protection:** AI extraction/update must not replace existing Story Bible data when output is empty, malformed, incomplete, or unvalidated. Existing data must be preserved unless an explicit user-approved merge/replace workflow is used.
3. **Project isolation:** asynchronous work started for project A must never write results into project B after a project switch.
4. **Snapshot validity:** a suggestion may only be applied if the source document still matches the content/version against which the suggestion was generated.
5. **No partial success masquerading as full success:** if any required chunk fails, the operation must report partial/failure and must not offer a whole-document replacement that omits failed chunks.
6. **Marker hygiene:** transient AI markers must never be persisted as manuscript content or leak into exports.
7. **User control:** Stop/Abort must stop the workflow promptly; accepting, rejecting, or dismissing a suggestion is a user decision.
8. **No hidden setting override:** explicit user settings must be respected unless the UI clearly explains a safety override.
9. **Credential safety:** API keys and provider credentials must not be written to logs, source control, or plain-text diagnostics.
10. **Truthful status:** UI and logs must distinguish attempted, completed, failed, skipped, validated, and applied work.

## 3. AI operation lifecycle

Every AI operation should follow this conceptual pipeline:

1. Capture project identity, document identity, document version/hash, provider/model, mode, settings, and abort signal.
2. Normalize input without losing meaningful content or structural boundaries.
3. Split input into safe chunks. Keep a mapping to original document positions/blocks.
4. Submit chunks through the provider/fallback layer.
5. Validate each raw response (transport, non-empty, syntax/schema, semantic constraints, source coverage).
6. Aggregate only when every required chunk has a valid result, or explicitly mark the operation partial.
7. Re-check project/document identity and source snapshot before applying results.
8. Present suggestions with clear source context and provenance.
9. On accept, re-check the snapshot/marker and replace only the intended target.
10. On reject, persist the rejection consistently and do not resurrect it after rerender/reload.
11. Remove transient markers before persistence/export.

The pipeline must not infer success from an HTTP 200 alone. A syntactically valid JSON response may still be semantically invalid or incomplete.

## 4. Night Shift (Éjjeli műszak) — intended behavior

### Purpose
Night Shift is a resilience mode. It is intentionally allowed to retry transient failures indefinitely when `nightShiftMaxRetries = 0`. This is a feature, not by itself a defect. It exists to keep working through temporary rate limits, quotas, timeouts, network interruptions, and intermittent provider failures.

### Required behavior
- `nightShiftMaxRetries > 0`: stop after the configured attempt limit.
- `nightShiftMaxRetries = 0` or unset (where defaulted to zero): unlimited retry budget for transient failures.
- Transient failures (429, temporary quota, network, timeout, 5xx, empty/invalid transient response): retry the same model first, with backoff and Retry-After respected.
- After the configured consecutive transient-failure threshold, switch models only when automatic fallback is enabled and a genuinely untried/available candidate exists.
- Permanent errors (401/403/404 or other classified permanent errors): do not repeatedly retry the same broken credential/model. Switch to another eligible model when fallback is enabled; otherwise stop with a useful error.
- Refusal: follow the configured refusal strategy; do not treat it as a transient network failure.
- Stop/Abort: interrupt provider work where supported and always prevent another retry or application of a late result.
- If every candidate has been exhausted for permanent errors/refusals, stop. Do not clear the per-run exhaustion set and cycle through known-failed models forever.
- If no alternate model exists after transient threshold, continuing to retry the current model is allowed in unlimited mode; this is the core resilience behavior.
- Every attempt and model transition must be observable in logs/progress, without logging secrets or manuscript text.

### What reviewers must not do
Do not flag unlimited transient retry as a bug without examining the user setting and the classification/backoff behavior. Do not "fix" it by silently imposing a finite limit. Review the distinction between transient retry and permanent model exhaustion.

### Required tests
- unlimited transient retry remains possible;
- finite configured maximum stops at the limit;
- 429 honors Retry-After;
- 401/403 moves to another eligible model, not repeated calls to the same model;
- exhausted permanent candidates terminate instead of rotating forever;
- fallback-disabled mode never switches models;
- Stop during provider call/backoff prevents another attempt;
- refusal strategy follows its configured mode.

## 5. Adaptive chunking

Adaptive chunking is used by the TextEditor AI suggestion pipeline in `services/ai/aiText.ts` when automatic chunk sizing is enabled. It is not currently a universal preprocessor for every AI feature. Reviewers must check the actual call path before claiming it is unused.

- Manual chunk sizing is intentional: respect the user's configured size, subject to explicit safety validation.
- Automatic sizing uses provider/model metadata where available and conservative local-model heuristics otherwise.
- Unknown local models must not inherit generous cloud defaults.
- Local concurrency is deliberately one by default to avoid overloading local inference servers.
- Remote concurrency value zero must be interpreted by the consuming scheduler before being called a defect; it may mean no explicit cap.
- Oversized unsplittable local HTML blocks should fail safely before the request rather than be silently sent to a small model.
- Parameter-count heuristics are fallbacks, not authoritative context-window metadata.
- A chunk-count warning is not permission to increase chunk size and violate a local-model safety ceiling.

Future work: extend capability-aware chunking to other high-volume generation/analysis paths only after their context and structure requirements are specified and tested.

## 6. Suggestions, markers, and document structure

- A marker is a temporary locator, not proof that the original text is unchanged.
- Before replacement, compare the live document with the captured snapshot/version. If stale, invalidate the suggestion and ask for regeneration.
- Duplicate text must be disambiguated by stable block/offset/context identity, not first `indexOf` alone.
- Cross-block suggestions must not be applied with a generic text Range that can delete intervening block structure. Until a block-aware replacement exists, fail closed or require explicit review.
- Preserve anchors and surrounding content for continuation suggestions.
- Avoid invalid nested block markup (for example, paragraph inside paragraph).
- Sanitization must preserve meaningful whitespace; do not globally collapse text whitespace between inline elements.
- Reject/accept state must be stored in the authoritative project state and scoped to project/document identity.
- Save/export paths must strip transient suggestion markers.
- Fix/proofread validation must hard-hold changes to numbers, years and dates, ambiguous Hungarian word-boundary changes that split one source token into multiple words, rewritten hyphenated words, and possible internal proper-name changes. These are review items, not automatically trusted corrections; the sidebar must explain the exact reason in Hungarian.
- Hunspell is advisory only. Its dictionary-valid hyphenated joins may help identify possible line-break division, but must never trigger an automatic rewrite. Real bundled-dictionary behavior must have at least one integration test; mock-checker tests alone do not prove the dictionary works.
- Independent AI review is optional and separate from operational fallback. It must use a distinct reviewer model, inspect the original and proposed text, and fail closed (hold aside) on reviewer failure, invalid output, uncertainty or model collision. It must never auto-apply edits; reviewer model selection remains local-only and is excluded from backend settings sync.

## 7. Chunk aggregation and validation
## 8. Literary translation
- Translation mode uses the explicitly selected target language as the authoritative output language; UI language and general content-language defaults must not override it.
- Detect the source language automatically unless the user explicitly supplies it. Preserve mixed-language passages when appropriate and translate only the portions that belong in the target language.
- Translate for meaning, voice and literary effect rather than word-for-word structure. Preserve authorial voice, point of view, tense, rhythm, atmosphere, subtext, humor, irony, imagery, ambiguity and each character's distinct idiolect.
- Preserve all events, facts, relationships, names, invented terms, recurring terminology, paragraph and scene-break structure, dialogue turns, headings, quotations, emphasis and protected media placeholders. Never summarize, censor, omit, embellish or add translator commentary.
- Apply the selected translation register (literary, formal, colloquial/slang, technical or poetic); it must materially shape the translation prompt.
- Long manuscripts are translated sequentially in paragraph/sentence-safe chunks. Chunk size is selectable as automatic (model-aware) or manual; sentence boundaries must be preserved, and a single long sentence remains indivisible. Carry a short excerpt of the preceding translation forward only to maintain terminology and voice consistency; never repeat that excerpt in the output.
- The user may select one, two, or three passes: initial translation, literary refinement, and source-to-draft quality control. Later passes must preserve source coverage and may not add, omit, censor, or summarize content.
- Optional temporary preprocessing may remove soft hyphens and line-break hyphenation, and may simplify visual formatting while preserving semantic block structure. It must operate on an ephemeral copy only; the original project manuscript and its formatting must remain unchanged.
- Mature fictional language must be translated faithfully in register and intent where permitted by provider safety rules. A refusal remains a refusal; strategy retries may clarify that this is a translation of supplied text, but must never bypass provider safety restrictions or silently sanitize the source.
- If any required pass or chunk fails, do not silently omit it or present an incomplete translation as complete.
- Target-language availability is a UI selection, not a guarantee of equal model proficiency. Translation quality depends on the selected model's actual language competence.

- Formatting mode is typography/layout only: preserve every manuscript word and the exact word order at every validation tier. A lenient quality setting or legacy compatibility option must never bypass this hard integrity rule.
- For fiction formatting, keep each speaker turn in its own paragraph, use the Hungarian en-dash dialogue convention when the source language is Hungarian, indent ordinary narration consistently, leave the first narration paragraph after a heading or existing scene break unindented, and preserve intentional scene breaks.


- Every chunk has an identity, source range, and status.
- A failed chunk cannot simply be omitted while the successful chunks are presented as a complete document rewrite.
- Distinguish:
  - valid empty result;
  - malformed JSON;
  - truncated JSON;
  - provider/transport failure;
  - schema validation failure;
  - semantic/source-coverage failure.
- A valid empty result may mean "no suggestions"; it is not equivalent to a parser failure.
- Progress must have a defined denominator before processing begins; avoid misleading 0/0 completion states.
- Async persistence callbacks must be awaited or otherwise serialized when ordering affects project state.

## 8. Provider and cancellation behavior

- Provider adapters should receive AbortSignal where supported.
- A UI race timeout is not equivalent to cancelling the underlying network request.
- Late results after cancellation or project switch must be discarded.
- Retry-After metadata must survive error normalization.
- Circuit breakers should be scoped by provider and failure class; 401/403 should not poison unrelated providers.
- Automatic fallback settings must be respected in both normal and Night Shift modes.
- Provider/model identity shown in UI/logs should be the actual selected route, not merely the requested route.

## 9. Mature-content settings

Use a canonical genre identifier rather than display-label string comparisons where possible. The allowMatureContent setting must be checked at the actual generation boundary, not only in the UI. Tests must cover every mature genre and default strategy combination. Do not infer a failure from an unverified label mismatch.

## 10. Testing and evidence vocabulary

Reports must label evidence accurately:
- **Static inspection:** source-code path/condition observed; no runtime claim.
- **Unit test:** isolated logic executed with deterministic inputs.
- **Mock integration test:** application path executed with mocked provider/network.
- **Real local-model test:** request sent to an actual local inference server/model.
- **Real online-provider test:** authenticated request sent to the real provider.
- **Browser/UI test:** actual running app exercised in the authorized existing browser session.
- **Not tested:** no evidence; do not imply success.

A green unit suite does not prove real provider, browser, or long-document behavior. A missing test is a coverage gap, not proof of a defect. A code smell is a hypothesis until its consequence is demonstrated or logically established.

## 11. Change and review protocol

Before changing a routine:
1. Read this contract and the routine's current implementation.
2. State the intended behavior and identify the user-visible invariant.
3. Separate confirmed defects from hypotheses and intentional behavior.
4. Add a regression test that fails before the fix.
5. Make the smallest targeted change.
6. Run targeted tests, then the broader suite, lint, and build where dependencies permit.
7. Record exact commands, exit codes, logs, and any environment limitation.
8. Do not change unrelated editor, cover, interior, export, backup, Story Bible content, main branch, or MILO branch.
9. Do not claim a browser or real-model test unless it was actually performed.

## 12. Module map and current scope

| Module | Responsibility | Main contract |
|---|---|---|
| `services/ai/aiFallback.ts` | Retry, Night Shift, fallback, model selection | Retry transient errors; rotate on permanent errors; no endless rotation of exhausted models |
| `services/ai/fallbackPolicy.ts` | Pure fallback decisions | Deterministic classification and policy tests |
| `services/ai/providerError.ts` | Provider error normalization | Preserve status, kind, Retry-After, abort |
| `services/ai/aiText.ts` | Text AI editing/generation and chunk orchestration | Safe chunking, complete aggregation, validation |
| `services/ai/adaptiveChunking.ts` | Model-aware chunk plan | Conservative local defaults, metadata-aware sizing |
| `components/editor/SearchManager.ts` | Search, suggestion markers, replacement | Snapshot safety, structural DOM preservation |
| `components/useTextEditorAI.ts` (or current hook path) | Editor AI state and lifecycle | Project/document scoping, race-safe state |
| `services/ai/languageTool.ts` | Optional external advisory spelling hints | Disabled by default; failures must not block AI editing |

This contract is normative guidance, not a claim that every listed invariant is already implemented. Current implementation and test status must be checked before each change.


## 13. Creative generation, Story Bible, and visual continuity

- Story Bible extraction must inspect the complete manuscript in bounded, structure-safe chunks. It must not silently truncate the source to its opening section.
- Every Story Bible chunk uses the shared Night Shift/Fallback path, receives cancellation, and is validated before aggregation.
- Story Bible aggregation is additive and non-destructive: preserve existing IDs, user-authored descriptions, classifications, statuses, notes, and reference images. AI may add new entities or fill genuinely empty fields; it must not replace curated facts with a partial extraction.
- Long-form story generation must create a compact narrative plan before drafting, then generate bounded sequential segments. Every plan/draft request uses the shared reliability path. A failed or cancelled segment must not be presented as a complete story.
- Story generation prompts must explicitly carry the requested word count, genre, mood, style, author instructions, Story Bible continuity, and continuation state. Continuation segments must not restart, recap, or prematurely resolve the whole work.
- Visual prompt preparation must preserve established character identity, clothing, setting, props, action, spatial relationships, and source-supported facts. It must not invent unsupported characters or story events.
- Text models used for image-prompt preparation must support the configured local provider as well as online providers, with cancellation and shared fallback behavior.
- Audiobook character and paragraph analysis must cover the complete manuscript in bounded batches; never silently analyze only the first fixed number of paragraphs or characters.
- Audiobook storyboard selection must sample the beginning, middle, and end of the complete chapter, retaining original passage indices.
- Movie screenplay generation must cover the complete manuscript in bounded chunks and preserve scene order and Story Bible continuity.
- Comic and game-generation prompts must use Story Bible continuity plus representative beginning/middle/ending context; malformed or empty structured output must be treated as a failed attempt so Fallback can recover.
- Existing book-cover UI/rendering and the legacy cover prompt profile, interior layout, editor core, export, backup, and user-authored project content remain outside this creative-AI scope unless the user explicitly authorizes a separate change. Provider safety handling must never euphemize content to evade moderation.
