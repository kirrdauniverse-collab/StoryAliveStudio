/** Deterministic guardrails for AI editing suggestions. Rejections are reason-coded; explanation wording alone never invalidates a real edit. */

const normalize = (s: string) => String(s ?? '')
 .replace(/[\u00AD\u2060]/g, '')
 .replace(/\s+/g, ' ')
 .replace(/[“”„]/g, '"')
 .replace(/[’‘]/g, "'")
 .trim();

const htmlDocument = (html: string): Document | null => {
 if (typeof DOMParser === 'undefined') return null;
 return new DOMParser().parseFromString(String(html ?? ''), 'text/html');
};

const wordSequence = (html: string): string[] | null => {
 const doc = htmlDocument(html);
 if (!doc) return null;
 return (doc.body.textContent || '').match(/[\p{L}\p{N}]+(?:[’'][\p{L}\p{N}]+)*/gu) || [];
};

const imageKeys = (html: string): string[] | null => {
 const doc = htmlDocument(html);
 if (!doc) return null;
 return Array.from(doc.querySelectorAll('img')).map(img =>
  JSON.stringify([img.getAttribute('src') || '', img.getAttribute('alt') || ''])
 );
};

const instructionKeys = (html: string): string[] | null => {
 const doc = htmlDocument(html);
 if (!doc) return null;
 return Array.from(doc.querySelectorAll('[data-instruction], .instruction-highlight')).map(el =>
  JSON.stringify([
   el.getAttribute('data-instruction') || '',
   el.getAttribute('data-instruction-type') || '',
   el.textContent || ''
  ])
 );
};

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

/** Returns null when a suggestion is safe to keep; otherwise a diagnostic reason. */
export function getEditSuggestionValidationReason(item: any, source: string, mode: string): string | null {
 if (!item || typeof item !== 'object') return 'invalid-item';
 const original = String(item.originalSnippet ?? '').trim();
 const suggested = String(item.suggestedSnippet ?? '').trim();
 const explanation = String(item.explanation ?? '').trim();
 if (!original || !suggested || !explanation) return 'missing-required-field';

 // Every editing mode must point to a real source passage. This is especially
 // important for expand/continue, where a fabricated anchor could otherwise
 // make an unrelated insertion look applicable.
 if (!String(source ?? '').includes(original)) return 'source-quote-not-exact';

 // All non-format editor operations must preserve the document language.
 // Use the entire chunk as language evidence so short Hungarian sentences
 // are not mistaken for English simply because they have few stopwords.
 if (mode !== 'format' && isLikelyForeignLanguageReplacement(original, suggested, source)) {
  return 'foreign-language-replacement';
 }

 if (mode === 'format') {
  const sourceWords = wordSequence(original);
  const suggestedWords = wordSequence(suggested);
  if (!sourceWords || !suggestedWords) return 'html-parser-unavailable';
  if (sourceWords.length !== suggestedWords.length ||
      sourceWords.some((word, index) => word !== suggestedWords[index])) return 'format-changed-manuscript-words';
  if (!preservesAll(imageKeys(original), imageKeys(suggested))) return 'format-dropped-image';
  if (!preservesAll(instructionKeys(original), instructionKeys(suggested))) return 'format-dropped-instruction-marker';
  return null;
 }

 // Creative operations are not constrained by proofreading change ratios,
 // but they still must keep the original-language source anchor.
 if (mode === 'expand' || mode === 'continue') return null;
 if (mode !== 'fix' && mode !== 'proofread') return null;
 if (original === suggested || normalize(original) === normalize(suggested)) return 'unchanged-snippet';

 // Explanation wording is not evidence that the suggested text is unchanged.
 if (mode === 'fix') {
  // A correction may add a missing article or grammatical connector, but
  // several new content words usually indicate paraphrasing or invented detail.
  const wordTokens = (value: string): string[] => {
   const matches = value.toLowerCase().match(/[\p{L}\p{N}]+/gu);
   return matches ? Array.from(matches) : [];
  };
  const remainingOriginalWords = wordTokens(original);
  let addedWords = 0;
  for (const token of wordTokens(suggested)) {
   const existingIndex = remainingOriginalWords.indexOf(token);
   if (existingIndex >= 0) remainingOriginalWords.splice(existingIndex, 1);
   else addedWords++;
  }
  if (addedWords > 2) return 'fix-added-content';

  const ratio = suggested.length / Math.max(original.length, 1);
  if (original.length >= 24 && (ratio < 0.7 || ratio > 1.35)) return 'fix-change-too-large';
 }
 if (mode === 'proofread') {
  const ratio = suggested.length / Math.max(original.length, 1);
  if (ratio < 0.65 || ratio > 1.45) return 'proofread-change-too-large';
 }
 return null;
}
export function validateEditSuggestions(items: any[], source: string, mode: string): any[] {
 if (!Array.isArray(items)) return [];
 if (mode !== 'format' && mode !== 'fix' && mode !== 'proofread') return items;
 return items
  .map((item: any) => salvageSuggestion(item, source))
  .filter((item: any) => getEditSuggestionValidationReason(item, source, mode) === null);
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
 'source-quote-not-exact',
 'foreign-language-replacement',
 // Több új tartalmi szó a fix módban továbbra is kemény védelem: ez gyakran
 // nem javítás, hanem a modell által kitalált képi/narratív részlet.
 'fix-added-content',
 // A puszta hosszarány viszont minőségi heurisztika: balanced módban
 // figyelmeztetéssel átengedjük felhasználói ellenőrzésre; strict módban tiltjuk.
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
  const words = original.split(/\s+/).filter(Boolean).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (words.length >= 2) {
   const m = src.match(new RegExp(words.join('\\s+')));
   if (m) out.originalSnippet = m[0];
  }
 }
 return out;
}

export interface TieredValidationResult { accepted: any[]; rejected: { item: any; reason: string }[]; }
export function validateEditSuggestionsTiered(items: any[], source: string, mode: string, validationMode: 'lenient'|'balanced'|'strict' = 'balanced'): TieredValidationResult {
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
  const reason = getEditSuggestionValidationReason(item, source, mode);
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
