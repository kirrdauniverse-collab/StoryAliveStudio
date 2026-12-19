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
 * Conservative guard against a small model translating Hungarian source text.
 * Short snippets and mixed-language/technical text are deliberately retained.
 */
export function isLikelyForeignLanguageReplacement(original: string, suggested: string): boolean {
 const source = String(original ?? '').toLowerCase();
 const replacement = String(suggested ?? '').toLowerCase();
 const sourceWords = source.match(/[\p{L}]+/gu) || [];
 const replacementWords = replacement.match(/[\p{L}]+/gu) || [];
 if (sourceWords.length < 6 || replacementWords.length < 8) return false;

 const huWords = /\b(és|hogy|nem|volt|van|lesz|este|most|itt|igen|nagy|vagy|még|csak|meg|az|egy|de|mint|aki|ami|ezt|azt)\b/g;
 const enWords = /\b(the|and|was|were|is|are|that|with|for|not|but|his|her|from|they|this|have|will|your|you|we|can|cannot|should|would|could|of|to|in|on|as|it|at|while|into|away|by)\b/g;
 const sourceHu = (source.match(/[áéíóöőúüű]/g) || []).length + (source.match(huWords) || []).length * 2;
 const suggestedHu = (replacement.match(/[áéíóöőúüű]/g) || []).length + (replacement.match(huWords) || []).length * 2;
 const suggestedEnglish = (replacement.match(enWords) || []).length;
 const englishRatio = suggestedEnglish / replacementWords.length;
 const hungarianRatio = suggestedHu / replacementWords.length;
 return sourceHu >= 5 && suggestedEnglish >= 6 && englishRatio >= 0.35 && hungarianRatio < 0.08;
}

/** Returns null when a suggestion is safe to keep; otherwise a diagnostic reason. */
export function getEditSuggestionValidationReason(item: any, source: string, mode: string): string | null {
 if (mode !== 'format' && mode !== 'fix' && mode !== 'proofread' && mode !== 'expand') return null;
 if (!item || typeof item !== 'object') return 'invalid-item';
 const original = String(item.originalSnippet ?? '').trim();
 const suggested = String(item.suggestedSnippet ?? '').trim();
 const explanation = String(item.explanation ?? '').trim();
 if (!original || !suggested || !explanation) return 'missing-required-field';
 if (original === suggested || normalize(original) === normalize(suggested)) return 'unchanged-snippet';
 // Keep exact source matching: suggestions must be directly applicable to the source chunk.
 if (!String(source ?? '').includes(original)) return 'source-quote-not-exact';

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
 if (mode !== 'fix' && mode !== 'proofread') return null;
 // Explanation wording is not evidence that the suggested text is unchanged.
 // For example, "A helyesírási hiba javítva" is a valid explanation.
 if (mode === 'proofread') {
  const ratio = suggested.length / Math.max(original.length, 1);
  if (ratio < 0.65 || ratio > 1.45) return 'proofread-change-too-large';
 }
 return null;
}

export function validateEditSuggestions(items: any[], source: string, mode: string): any[] {
 if (!Array.isArray(items)) return [];
 if (mode !== 'format' && mode !== 'fix' && mode !== 'proofread' && mode !== 'expand') return items;
 return items
  .map((item: any) => salvageSuggestion(item, source))
  .filter((item: any) => getEditSuggestionValidationReason(item, source, mode) === null);
}

/** Lépcsős ellenőrzés (2026-12-15): L0 mentés, L1 kemény integritás,
 *  L2 figyelmeztetés (felhasználó dönt), L3 szigorú (opcionális). */
export type SuggestionValidationMode = 'lenient' | 'balanced' | 'strict' | 'auto';
export function resolveValidationMode(setting: string | undefined, isLocal: boolean): 'lenient'|'balanced'|'strict' {
 if (setting === 'lenient' || setting === 'balanced' || setting === 'strict') return setting;
 return isLocal ? 'lenient' : 'balanced'; // auto (alap)
}
const HARD_REASONS = new Set(['invalid-item','missing-required-field','unchanged-snippet','format-dropped-image','format-dropped-instruction-marker','format-changed-manuscript-words','html-parser-unavailable']);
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
