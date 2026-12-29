/** Deterministic guardrails for AI editing suggestions. Rejections are reason-coded; explanation wording alone never invalidates a real edit. */

const normalize = (s: string) => String(s ?? '')
 .replace(/[\u00AD\u200B\u2060\uFEFF]/g, '')
 .replace(/\s+/g, ' ')
 .replace(/[“”„]/g, '"')
 .replace(/[’‘]/g, "'")
 .replace(/[‐‑‒–—―−]/g, '-')
 .trim();

// Used only to detect no-op edits. Unlike source-quote matching, this must
// preserve meaningful punctuation variants (hyphen vs en/em dash, quote style),
// because normalizing those away hides genuine typography corrections.
const normalizeForNoOp = (s: string) => String(s ?? '')
 .replace(/[\u00AD\u200B\u2060\uFEFF]/g, '')
 .replace(/\s+/g, ' ')
 .trim();

/** Find a quoted source passage despite harmless serialization differences.
 * Returns the exact source slice so downstream replacement remains anchored
 * to the document, never to the model's normalized approximation. */
const findNormalizedSourceQuote = (source: string, quote: string): string | null => {
 const canonicalSource: string[] = [];
 const starts: number[] = [];
 const ends: number[] = [];
 let pendingWhitespaceStart = -1;
 let pendingWhitespaceEnd = -1;
 const flushWhitespace = () => {
  if (pendingWhitespaceStart < 0) return;
  if (canonicalSource.length > 0) {
   canonicalSource.push(' ');
   starts.push(pendingWhitespaceStart);
   ends.push(pendingWhitespaceEnd);
  }
  pendingWhitespaceStart = -1;
  pendingWhitespaceEnd = -1;
 };
 for (let index = 0; index < source.length;) {
  const codePoint = source.codePointAt(index)!;
  const char = String.fromCodePoint(codePoint);
  const nextIndex = index + char.length;
  if (/[\u00AD\u200B\u2060\uFEFF]/u.test(char)) { index = nextIndex; continue; }
  if (/\s/u.test(char)) {
   if (pendingWhitespaceStart < 0) pendingWhitespaceStart = index;
   pendingWhitespaceEnd = nextIndex;
   index = nextIndex;
   continue;
  }
  flushWhitespace();
  const canonicalChar = /[“”„]/u.test(char) ? '"' : /[’‘]/u.test(char) ? "'" : /[‐‑‒–—―−]/u.test(char) ? '-' : char;
  canonicalSource.push(canonicalChar);
  for (let unit = 0; unit < canonicalChar.length; unit++) {
   starts.push(index);
   ends.push(nextIndex);
  }
  index = nextIndex;
 }
 // Trailing whitespace is intentionally omitted, matching normalize().
 const haystack = canonicalSource.join('');
 const needle = normalize(quote);
 if (!needle) return null;
 const first = haystack.indexOf(needle);
 if (first < 0 || haystack.indexOf(needle, first + 1) >= 0) return null;
 const last = first + needle.length - 1;
 return source.slice(starts[first], ends[last]);
};

const htmlDocument = (html: string): Document | null => {
 if (typeof DOMParser === 'undefined') return null;
 try { return new DOMParser().parseFromString(String(html ?? ''), 'text/html'); }
 catch { return null; }
};

const decodeBasicEntities = (value: string): string => String(value ?? '')
 .replace(/&nbsp;|&#160;/gi, ' ')
 .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
 .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
 .replace(/&#(x[0-9a-f]+|[0-9]+);/gi, (_match, code) => {
  const parsed = code[0].toLowerCase() === 'x' ? parseInt(code.slice(1), 16) : parseInt(code, 10);
  try { return Number.isFinite(parsed) ? String.fromCodePoint(parsed) : ''; } catch { return ''; }
 });

const plainTextFromHtml = (html: string): string => {
 const doc = htmlDocument(html);
 if (doc) {
  // textContent concatenates adjacent block elements without a separator.
  // Preserve semantic block boundaries as whitespace, while leaving inline markup intact.
  const blockTags = new Set(['ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DIV', 'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD', 'TR', 'UL']);
  let output = '';
  const visit = (node: Node): void => {
   if (node.nodeType === 3) { output += node.nodeValue || ''; return; }
   if (node.nodeType !== 1 && node.nodeType !== 9 && node.nodeType !== 11) return;
   const element = node.nodeType === 1 ? node as Element : null;
   if (element?.tagName === 'BR' || element?.tagName === 'HR') { output += ' '; return; }
   const isBlock = !!element && blockTags.has(element.tagName);
   if (isBlock) output += ' ';
   for (const child of Array.from(node.childNodes)) visit(child);
   if (isBlock) output += ' ';
  };
  visit(doc.body);
  return output;
 }
 return decodeBasicEntities(String(html ?? '')
  .replace(/<br\s*\/?\s*>/gi, ' ')
  .replace(/<\/(?:p|div|h[1-6]|li|blockquote|tr|section|article)>/gi, ' ')
  .replace(/<[^>]*>/g, ' '));
};

// Identical tokenization for comparison and restoration.
const MANUSCRIPT_WORD_PATTERN = /[\p{L}\p{N}]+(?:[-\u2010\u2011\u00AD][\p{L}\p{N}]+)*(?:'[\p{L}\p{N}]+)*/gu;
const normalizeManuscriptWord = (word: string): string => word.replace(/[-\u2010\u2011\u00AD]/g, '');
const wordSequence = (html: string): string[] =>
 (plainTextFromHtml(html).match(MANUSCRIPT_WORD_PATTERN) || []).map(normalizeManuscriptWord);

/**
 * Restore the exact manuscript words inside model-generated formatting while
 * keeping the model's HTML tags, attributes, whitespace and punctuation.
 * This is permitted only when source and candidate contain the same number
 * of word tokens. If a word was added/dropped, return null and fail closed.
 */
export const restoreFormattingSourceWords = (
 sourceHtml: string,
 formattedHtml: string
): { html: string; replacements: number } | null => {
 const sourceWords = wordSequence(sourceHtml);
 const formattedWords = wordSequence(formattedHtml);
 if (sourceWords.length !== formattedWords.length) return null;
 const changed = sourceWords.some((word, index) => word !== formattedWords[index]);
 if (!changed) return { html: formattedHtml, replacements: 0 };

 let wordIndex = 0;
 const restored = String(formattedHtml).replace(/<!--[\s\S]*?-->|<[^>]*>|[^<]+/g, segment => {
  if (segment.startsWith('<')) return segment;
  return segment.replace(MANUSCRIPT_WORD_PATTERN, () => {
   const replacement = sourceWords[wordIndex++];
   return replacement ?? '';
  });
 });
 if (wordIndex !== sourceWords.length) return null;
 const restoredWords = wordSequence(restored);
 if (restoredWords.length !== sourceWords.length ||
     restoredWords.some((word, index) => word !== sourceWords[index])) return null;
 return { html: restored, replacements: sourceWords.filter((word, index) => word !== formattedWords[index]).length };
};
const punctuationSequence = (html: string): string[] =>
 plainTextFromHtml(html).match(/[\p{P}]/gu) || [];

const readHtmlAttribute = (tag: string, name: string): string => {
 const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
 return match?.[1] ?? match?.[2] ?? match?.[3] ?? '';
};

const imageKeys = (html: string): string[] => {
 const doc = htmlDocument(html);
 if (doc) return Array.from(doc.querySelectorAll('img')).map(img =>
  JSON.stringify([img.getAttribute('src') || '', img.getAttribute('alt') || ''])
 );
 return (String(html ?? '').match(/<img\b[^>]*>/gi) || []).map(tag =>
  JSON.stringify([readHtmlAttribute(tag, 'src'), readHtmlAttribute(tag, 'alt')])
 );
};

const instructionKeys = (html: string): string[] => {
 const doc = htmlDocument(html);
 if (doc) return Array.from(doc.querySelectorAll('[data-instruction], .instruction-highlight')).map(el =>
  JSON.stringify([
   el.getAttribute('data-instruction') || '',
   el.getAttribute('data-instruction-type') || '',
   el.textContent || ''
  ])
 );
 const matches = String(html ?? '').matchAll(/<([a-z][a-z0-9:-]*)\b([^>]*(?:data-instruction|instruction-highlight)[^>]*)>([\s\S]*?)<\/\1>/gi);
 return Array.from(matches, match => JSON.stringify([
  readHtmlAttribute(match[2], 'data-instruction'),
  readHtmlAttribute(match[2], 'data-instruction-type'),
  plainTextFromHtml(match[3])
 ]));
};

const imagePlaceholderKeys = (html: string): string[] =>
 Array.from(String(html ?? '').matchAll(/\[IMAGE:[^\]]*\]/gi)).map(match => match[0]);

const sameSequence = (expected: string[] | null, actual: string[] | null): boolean =>
 !!expected && !!actual && expected.length === actual.length &&
 expected.every((value, index) => value === actual[index]);

const preservesAll = (required: string[] | null, actual: string[] | null): boolean => {
 if (!required || !actual) return false;
 const remaining = [...actual];
 for (const item of required) {
  const index = remaining.indexOf(item);
  if (index < 0) return false;
  remaining.splice(index, 1);
 }
 return true;
};

/**
 * Distinguish an intentional [] proofreading result from malformed prose/JSON.
 * extractJson() returns [] for both cases, so callers must check the raw reply.
 */
export function isExplicitEmptySuggestionArray(raw: string): boolean {
 const text = String(raw ?? '').trim()
  .replace(/^\uFEFF/, '')
  .replace(/^\`\`\`(?:json)?\s*/i, '')
  .replace(/\s*\`\`\`$/, '')
  .trim();
 try {
  const parsed = JSON.parse(text);
  if (Array.isArray(parsed)) return parsed.length === 0;
  if (parsed && typeof parsed === 'object') {
   for (const key of ['suggestions', 'results', 'items', 'data', 'changes', 'edits', 'output']) {
    if (Array.isArray((parsed as any)[key])) return (parsed as any)[key].length === 0;
   }
  }
 } catch { /* malformed output is not a valid no-change result */ }
 return false;
}

/**
 * Conservative language guard for editor suggestions.
 *
 * The source context is the whole current chunk, not only the quoted sentence:
 * short Hungarian sentences such as "Ezzel kezdetét vette a hajsza." may have
 * too few language markers on their own. A translation is rejected when the
 * surrounding source is clearly Hungarian and the replacement is clearly
 * English, while Hungarian replacements containing occasional English terms
 * remain allowed.
 */
export function isLikelyForeignLanguageReplacement(
 original: string,
 suggested: string,
 sourceContext: string = original
): boolean {
 const toPlainText = (value: string): string => {
  const raw = String(value ?? '');
  if (typeof DOMParser !== 'undefined') {
   try {
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    return doc.body.textContent || '';
   } catch { /* fall through to tag stripping */ }
  }
  return raw.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ');
 };
 const words = (value: string): string[] =>
  (toPlainText(value).toLowerCase().match(/[\p{L}]+/gu) || []);
 const sourceWords = words(sourceContext);
 const originalWords = words(original);
 const replacementWords = words(suggested);
 if (originalWords.length < 3 || replacementWords.length < 4 || sourceWords.length < 5) return false;

 const huMarkers = new Set([
  'és','hogy','nem','volt','van','lesz','most','itt','igen','vagy','még','csak','meg','az','egy','de','mint',
  'aki','ami','ezt','azt','én','te','ő','mi','ti','ők','majd','mert','már','közben','miközben','neki','hozzá',
  'felé','ezek','azok','ilyen','olyan','amit','ahogy','sem','sincs','lett','kell','lehet','tud','tudta','mondta',
  'suttogta','kérdezte','felelte','ordította','nyomta','nézte','lépett','kezdte','végén','után','előtt'
 ]);
 const enMarkers = new Set([
  'a','an','the','and','was','were','is','are','that','with','for','not','but','his','her','from','they','this',
  'have','has','had','will','your','you','we','can','cannot','should','would','could','of','to','in','on','as',
  'it','at','while','into','away','by','he','she','my','me','do','does','did','soon','instead','let','their',
  'them','then','there','here','what','who','how','when','where','which','wouldn','don','doesn'
 ]);
 const countMarkers = (tokens: string[], set: Set<string>) => tokens.filter(token => set.has(token)).length;
 const countAccentedWords = (tokens: string[]) => tokens.filter(token => /[áéíóöőúüű]/i.test(token)).length;

 const sourceHuMarkers = countMarkers(sourceWords, huMarkers);
 const sourceAccentedWords = countAccentedWords(sourceWords);
 const sourceClearlyHungarian =
  sourceHuMarkers >= 2 ||
  sourceAccentedWords >= 2 ||
  (sourceHuMarkers >= 1 && sourceAccentedWords >= 1);
 if (!sourceClearlyHungarian) return false;

 const suggestedEnglishMarkers = countMarkers(replacementWords, enMarkers);
 const suggestedHuMarkers = countMarkers(replacementWords, huMarkers);
 const suggestedAccentedWords = countAccentedWords(replacementWords);
 const englishRatio = suggestedEnglishMarkers / replacementWords.length;
 const stillClearlyHungarian = suggestedHuMarkers >= 2 || suggestedAccentedWords >= 2;

 return !stillClearlyHungarian &&
  suggestedEnglishMarkers >= 2 &&
  englishRatio >= 0.15;
}

/**
 * Conservative clarification templates for edits whose surface form is
 * plausible but whose meaning/orthography cannot be proven from the quote.
 * These are held aside for explicit human review, never auto-applied.
 */
export function getSuggestionClarificationReason(original: string, suggested: string, mode: string): string | null {
 if (mode !== 'fix' && mode !== 'proofread') return null;
 const sourceText = plainTextFromHtml(original);
 const proposedText = plainTextFromHtml(suggested);
 const numbers = (value: string) => value.match(/\d+(?:[.,:/-]\d+)*/gu) || [];
 if (!sameSequence(numbers(sourceText), numbers(proposedText))) return 'fix-changed-number-or-date';

 const words = (value: string) => value.match(/[\p{L}\p{N}]+/gu) || [];
 const before = words(sourceText);
 const after = words(proposedText);
 const compact = (items: string[]) => items.join('').toLocaleLowerCase('hu-HU');
 // Splitting one source token into multiple words is especially risky:
 // it can turn a valid Hungarian preverb+verb form into a grammatical error.
 // Joining two tokens is left to the existing orthographic checks and tests.
 if (before.length < after.length && compact(before) === compact(after)) {
  return 'fix-ambiguous-word-boundary';
 }

 // A hyphenated source may be a deliberate compound, dialogue form, or
 // line-end word division. Only changes to the actual hyphenated token trigger review.
 const hyphenatedWords = (value: string) => value.match(/[\p{L}]+-\s*[\p{L}]+/gu) || [];
 if (!sameSequence(hyphenatedWords(sourceText), hyphenatedWords(proposedText))) {
  return 'fix-hyphenated-word-rewrite';
 }

 // Changes to capitalized tokens may alter a character/place/name.
 // Common Hungarian sentence starters are excluded; new added names are handled by content checks.
 const commonSentenceStarts = new Set(['A', 'Az', 'Egy', 'De', 'És', 'Hogy', 'Ha', 'Amikor', 'Mikor', 'Mert', 'Most', 'Akkor', 'Ott', 'Itt', 'Nem', 'Ő', 'Te', 'Mi', 'Ti', 'Ők', 'Már', 'Még', 'Csak', 'Valaki', 'Valami', 'Ez', 'Ezt', 'Azt', 'Aki', 'Ami']);
 const properNames = (value: string) =>
  (value.match(/[A-ZÁÉÍÓÖŐÚÜŰ][\p{L}]{1,}/gu) || []).filter(word => !commonSentenceStarts.has(word));
 const sourceNames = properNames(sourceText);
 const proposedNames = properNames(proposedText);
 if (sourceNames.length > 0 && proposedNames.length <= sourceNames.length && !sameSequence(sourceNames, proposedNames)) {
  return 'fix-possible-proper-name-change';
 }
 return null;
}

/** Returns null when a suggestion is safe to keep; otherwise a diagnostic reason. */
export function getEditSuggestionValidationReason(item: any, source: string, mode: string, options: { allowFormattingPunctuationChanges?: boolean; allowFormattingWordChanges?: boolean; allowExplicitUserRequestedExpansion?: boolean } = {}): string | null {
 if (!item || typeof item !== 'object') return 'invalid-item';
 const original = String(item.originalSnippet ?? '').trim();
 const suggested = String(item.suggestedSnippet ?? '').trim();
 const explanation = String(item.explanation ?? '').trim();
 if (!original || !suggested || !explanation) return 'missing-required-field';

 // Every editing mode must point to a real source passage. This is especially
 // important for expand/continue, where a fabricated anchor could otherwise
 // make an unrelated insertion look applicable.
 const sourceText = String(source ?? '');
 if (!findNormalizedSourceQuote(sourceText, original)) return 'source-quote-not-exact';

 // All non-format editor operations must preserve the document language.
 // Use the entire chunk as language evidence so short Hungarian sentences
 // are not mistaken for English simply because they have few stopwords.
 if (mode !== 'format' && isLikelyForeignLanguageReplacement(original, suggested, source)) {
  return 'foreign-language-replacement';
 }

 // Media placeholders and embedded editor instructions are immutable in every AI mode.
 // This also blocks invented [IMAGE:...] tokens before they can be restored/applied.
 if (!sameSequence(imagePlaceholderKeys(original), imagePlaceholderKeys(suggested))) {
  return 'suggestion-changed-image-placeholder';
 }
 if (/<img\b/i.test(original) || /<img\b/i.test(suggested)) {
  if (!sameSequence(imageKeys(original), imageKeys(suggested))) return 'suggestion-changed-image';
 }
 if (/(?:data-instruction|instruction-highlight)/i.test(original + suggested)) {
  if (!sameSequence(instructionKeys(original), instructionKeys(suggested))) return 'suggestion-changed-instruction-marker';
 }

 if (mode === 'format') {
   // Reject no-op formatting suggestions; whitespace serialization noise is not an edit.
   if (normalizeForNoOp(original) === normalizeForNoOp(suggested)) return 'unchanged-format';
   const sourceWords = wordSequence(original);
  const suggestedWords = wordSequence(suggested);
  if (!sourceWords || !suggestedWords) return 'html-parser-unavailable';
  // Formatting must preserve the exact manuscript word sequence at every validation tier.
  // Keep the legacy option in the public shape for compatibility, but never let it bypass this invariant.
  if (sourceWords.length !== suggestedWords.length ||
      sourceWords.some((word, index) => word !== suggestedWords[index])) return 'format-changed-manuscript-words';
  const sourcePunctuation = punctuationSequence(original);
  const suggestedPunctuation = punctuationSequence(suggested);
  if (!options.allowFormattingPunctuationChanges && !sameSequence(sourcePunctuation, suggestedPunctuation)) return 'format-changed-punctuation';
  if (!preservesAll(imageKeys(original), imageKeys(suggested))) return 'format-dropped-image';
  if (!preservesAll(instructionKeys(original), instructionKeys(suggested))) return 'format-dropped-instruction-marker';
  return null;
 }

 // Creative operations are not constrained by proofreading change ratios,
 // but they still must keep the original-language source anchor.
 if (mode === 'expand' || mode === 'continue') return null;
 if (mode !== 'fix' && mode !== 'proofread') return null;
 if (normalizeForNoOp(original) === normalizeForNoOp(suggested)) return 'unchanged-snippet';

 const clarificationReason = getSuggestionClarificationReason(original, suggested, mode);
 if (clarificationReason) return clarificationReason;

 // Explanation wording is not evidence that the suggested text is unchanged.
 if (mode === 'fix') {
  // A correction may add a missing article or grammatical connector, but
  // several new content words usually indicate paraphrasing or invented detail.
  const wordTokens = (value: string): string[] => {
   const matches = value.toLowerCase().match(/[\p{L}\p{N}]+/gu);
   return matches ? Array.from(matches) : [];
  };
  const remainingOriginalWords = wordTokens(original);
  const addedTokens: string[] = [];
  for (const token of wordTokens(suggested)) {
   const existingIndex = remainingOriginalWords.indexOf(token);
   if (existingIndex >= 0) remainingOriginalWords.splice(existingIndex, 1);
   else addedTokens.push(token);
  }
  const unmatchedRemoved = [...remainingOriginalWords];
  const unmatchedAdded = [...addedTokens];
  // Hungarian preverbs (igekötők) and verbs are written together when they
  // stand directly before one another. Treat an exact adjacent two-word join
  // or split as an orthographic correction, not as an unrelated word swap.
  for (let addedIndex = unmatchedAdded.length - 1; addedIndex >= 0; addedIndex--) {
   const joined = unmatchedAdded[addedIndex].toLocaleLowerCase();
   const pairIndex = unmatchedRemoved.findIndex((word, index) =>
    index < unmatchedRemoved.length - 1 &&
    (word + unmatchedRemoved[index + 1]).toLocaleLowerCase() === joined
   );
   if (pairIndex >= 0) {
    unmatchedRemoved.splice(pairIndex, 2);
    unmatchedAdded.splice(addedIndex, 1);
   }
  }
  for (let removedIndex = unmatchedRemoved.length - 1; removedIndex >= 0; removedIndex--) {
   const joined = unmatchedRemoved[removedIndex].toLocaleLowerCase();
   const pairIndex = unmatchedAdded.findIndex((word, index) =>
    index < unmatchedAdded.length - 1 &&
    (word + unmatchedAdded[index + 1]).toLocaleLowerCase() === joined
   );
   if (pairIndex >= 0) {
    unmatchedAdded.splice(pairIndex, 2);
    unmatchedRemoved.splice(removedIndex, 1);
   }
  }
  if (!options.allowExplicitUserRequestedExpansion && unmatchedAdded.length > 2) return 'fix-added-content';

  // A single replacement can still be a hallucinated synonym (e.g. "k?r?l?s"
  // -> "k?noz?s"). Hungarian inflection/typo corrections usually retain a
  // strong character backbone; reject unrelated long-word substitutions while
  // allowing suffix changes such as -ra/-on and genuine one-letter typos.
  const editDistance = (left: string, right: string): number => {
   const a = Array.from(left.normalize('NFKC').toLowerCase());
   const b = Array.from(right.normalize('NFKC').toLowerCase());
   let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
   for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
     current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
   }
   return previous[b.length];
  };
  for (const added of unmatchedAdded) {
   if (added.length < 6 || unmatchedRemoved.length === 0) continue;
   let bestIndex = -1;
   let bestSimilarity = -1;
   unmatchedRemoved.forEach((removed, index) => {
    if (removed.length < 6) return;
    const similarity = 1 - editDistance(removed, added) / Math.max(removed.length, added.length);
    if (similarity > bestSimilarity) { bestSimilarity = similarity; bestIndex = index; }
   });
   if (bestIndex >= 0) {
    if (bestSimilarity < 0.6) return 'fix-unrelated-word-replacement';
    unmatchedRemoved.splice(bestIndex, 1);
   }
  }

  const ratio = suggested.length / Math.max(original.length, 1);
  if (!options.allowExplicitUserRequestedExpansion && original.length >= 24 && (ratio < 0.7 || ratio > 1.35)) return 'fix-change-too-large';
 }
 if (mode === 'proofread') {
  const ratio = suggested.length / Math.max(original.length, 1);
  if (ratio < 0.65 || ratio > 1.45) return 'proofread-change-too-large';
 }
 return null;
}
export function validateEditSuggestions(items: any[], source: string, mode: string, options: { allowFormattingPunctuationChanges?: boolean; allowFormattingWordChanges?: boolean; allowExplicitUserRequestedExpansion?: boolean } = {}): any[] {
 if (!Array.isArray(items)) return [];
 if (mode !== 'format' && mode !== 'fix' && mode !== 'proofread') return items;
 return items
  .map((item: any) => salvageSuggestion(item, source))
  .filter((item: any) => getEditSuggestionValidationReason(item, source, mode, options) === null);
}

/** Lépcsős ellenőrzés (2026-12-15): L0 mentés, L1 kemény integritás,
 *  L2 figyelmeztetés (felhasználó dönt), L3 szigorú (opcionális). */
export type SuggestionValidationMode = 'lenient' | 'balanced' | 'strict' | 'auto';
export function resolveValidationMode(setting: string | undefined, _isLocal: boolean): 'lenient'|'balanced'|'strict' {
 if (setting === 'lenient' || setting === 'balanced' || setting === 'strict') return setting;
 return 'balanced'; // auto: local models are not trusted less on text integrity; all providers use a safe baseline.
}
const HARD_REASONS = new Set([
 'invalid-item',
 'missing-required-field',
 'unchanged-snippet',
  'unchanged-format',
  'source-quote-not-exact',
 'foreign-language-replacement',
 // Story facts such as dates, years, quantities and measurements are immutable
 // in proofreading unless a separate user-directed content-edit workflow exists.
 'fix-changed-number-or-date',
 // Ambiguous morphology, hyphenation and possible proper-name changes are
 // advisory warnings, retained for the author's explicit decision.
 'suggestion-changed-image-placeholder',
 'suggestion-changed-image',
 'suggestion-changed-instruction-marker',
 // Több új tartalmi szó a fix módban továbbra is kemény védelem: ez gyakran
 // nem javítás, hanem a modell által kitalált képi/narratív részlet.
 'fix-added-content',
 'fix-unrelated-word-replacement',
 // A puszta hosszarány viszont minőségi heurisztika: balanced módban
 // figyelmeztetéssel átengedjük felhasználói ellenőrzésre; strict módban tiltjuk.
 'format-changed-punctuation',
 'format-dropped-image',
 'format-dropped-instruction-marker',
 'format-changed-manuscript-words',
 'html-parser-unavailable'
]);
export function isHardValidationReason(reason: string | null): boolean { return !!reason && HARD_REASONS.has(reason); }

/** Biztonságos szöveggé alakítás (2026-12-16, helyi modell naplója): a kis
 * helyi modell az explanation/originalSnippet/suggestedSnippet mezőben nem
 * szöveget adott (számot, listát, objektumot), a lenient validáció átengedte,
 * majd a `.replace(...)` hívás összeomlasztotta az egész futást, és a maradék
 * csomagok el sem indultak. Szöveg marad, szám/logikai érték szöveggé válik,
 * skalár lista összefűződik, minden más (objektum, null) a tartalékot kapja. */
export function safeSuggestionText(value: unknown, fallback = ''): string {
 if (typeof value === 'string') return value;
 if (typeof value === 'number' && Number.isFinite(value)) return String(value);
 if (typeof value === 'boolean') return String(value);
 if (Array.isArray(value)) {
  const parts = value
   .filter(v => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
   .map(v => String(v).trim())
   .filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : fallback;
 }
 return fallback;
}

export interface LocalizedSuggestionExplanation {
 text: string;
 warning?: 'explanation-language-mismatch';
 original?: string;
}

/**
 * Models sometimes ignore the requested UI language for explanations.
 * Keep the actual edit, but replace a clearly wrong-language explanation with
 * a truthful UI-language notice and retain the original in an optional field.
 * The detector is intentionally limited to Hungarian/English to avoid
 * guessing at unsupported languages.
 */
export function localizeSuggestionExplanation(
 value: unknown,
 uiLanguage: string
): LocalizedSuggestionExplanation {
 const original = safeSuggestionText(value).trim();
 if (!original) return { text: 'AI-javaslat (a modell nem adott indoklást).' };

 const language = String(uiLanguage || 'hu').toLowerCase();
 const englishMarkers = /\b(corrected|correct|fixed|removed|added|unnecessary|whitespace|characters|line break|typo|grammar|punctuation|formatting|source text|translated|translation|clarity|sentence|word|original|because|therefore|the|of|for)\b/i;
 const hungarianMarkers = /\b(javított|javítása|helyes|helyesírás|nyelvtan|vessző|szóköz|felesleges|karakter|sortörés|eltávolít|hozzáad|eredeti|mondat|szöveg|fordítás|megfogalmazás|hiba|írásjel|kifejezés|szavak|szó)\b/i;
 const looksEnglish = englishMarkers.test(original) && !hungarianMarkers.test(original);
 const looksHungarian = hungarianMarkers.test(original) && !englishMarkers.test(original);

 if (language.startsWith('hu') && looksEnglish) {
  return {
   text: 'A modell indoklása nem magyar nyelven érkezett; a javaslatot ezért kézzel ellenőrizd.',
   warning: 'explanation-language-mismatch',
   original
  };
 }
 if (language.startsWith('en') && looksHungarian) {
  return {
   text: 'The model explanation was not provided in English; please review the suggestion.',
   warning: 'explanation-language-mismatch',
   original
  };
 }
 return { text: original };
}

/** Igaz, ha a mező jelen van, de nem szöveg (figyelmeztetést érdemel). */
export function isNonTextSuggestionField(value: unknown): boolean {
 return value !== undefined && value !== null && typeof value !== 'string';
}

/** L0 mentés: hiányzó indoklás pótlása, nem betűpontos idézet forrásra igazítása. */
export function salvageSuggestion(item: any, source: string): any {
 if (!item || typeof item !== 'object') return item;
 const out = { ...item };
 out.originalSnippet = safeSuggestionText(out.originalSnippet);
 out.suggestedSnippet = safeSuggestionText(out.suggestedSnippet);
 out.explanation = safeSuggestionText(out.explanation);
 if (out.type !== undefined) out.type = safeSuggestionText(out.type);
 if (!out.explanation.trim()) out.explanation = 'AI javaslat (indoklás nélkül érkezett).';
 const original = out.originalSnippet.trim();
 const src = String(source ?? '');
 if (original && !src.includes(original)) {
  const recovered = findNormalizedSourceQuote(src, original);
  if (recovered) out.originalSnippet = recovered;
 }
 return out;
}

export interface TieredValidationResult { accepted: any[]; rejected: { item: any; reason: string }[]; }
export function validateEditSuggestionsTiered(items: any[], source: string, mode: string, validationMode: 'lenient'|'balanced'|'strict' = 'balanced', options: { allowFormattingPunctuationChanges?: boolean; allowFormattingWordChanges?: boolean; allowExplicitUserRequestedExpansion?: boolean } = {}): TieredValidationResult {
 const accepted: any[] = []; const rejected: { item: any; reason: string }[] = [];
 if (!Array.isArray(items)) return { accepted, rejected };
 for (const raw of items) {
  const item = salvageSuggestion(raw, source); // L0
  // Nem-szöveges mező (pl. objektum az explanation-ben): nem összeomlás és
  // nem néma átengedés — a javaslat figyelmeztetéssel megy tovább.
  const fieldWarning = raw && typeof raw === 'object' &&
   (isNonTextSuggestionField((raw as any).explanation) ||
    isNonTextSuggestionField((raw as any).originalSnippet) ||
    isNonTextSuggestionField((raw as any).suggestedSnippet))
   ? 'non-text-field-normalized' : null;
  const reason = getEditSuggestionValidationReason(item, source, mode, options);
  if (!reason) {
   accepted.push(fieldWarning ? { ...item, validationWarning: fieldWarning } : item);
   continue;
  }
  if (isHardValidationReason(reason)) { rejected.push({ item, reason }); continue; } // L1
  // L2: minőségi eltérés
  if (validationMode === 'strict') { rejected.push({ item, reason }); continue; } // L3
  accepted.push({ ...item, validationWarning: reason });
 }
 return { accepted, rejected };
}
