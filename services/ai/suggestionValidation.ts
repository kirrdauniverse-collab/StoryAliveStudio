/** Deterministic guardrails for AI editing suggestions. */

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

export function validateEditSuggestions(items: any[], source: string, mode: string): any[] {
 if (!Array.isArray(items)) return [];
 if (mode === 'format') {
  return items.filter((item: any) => {
   if (!item || typeof item !== 'object') return false;
   const original = String(item.originalSnippet ?? '').trim();
   const suggested = String(item.suggestedSnippet ?? '').trim();
   const explanation = String(item.explanation ?? '').trim();
   if (!original || !suggested || !explanation || !String(source ?? '').includes(original)) return false;
   const sourceWords = wordSequence(original);
   const suggestedWords = wordSequence(suggested);
   if (!sourceWords || !suggestedWords || sourceWords.length !== suggestedWords.length ||
       sourceWords.some((word, index) => word !== suggestedWords[index])) return false;
   if (!preservesAll(imageKeys(original), imageKeys(suggested))) return false;
   if (!preservesAll(instructionKeys(original), instructionKeys(suggested))) return false;
   return true;
  });
 }
 if (mode !== 'fix' && mode !== 'proofread') return items;
 const patterns=[/no errors?|no changes?|text is correct|nothing to correct|no need to change/i,/(nincs hiba|nincs javít|nincs módos|helyes a szöveg|nem szükséges változtat|nem kell javít)/i];
 return items.filter((item:any)=>{
  if(!item||typeof item!=='object')return false;
  const original=String(item.originalSnippet??'').trim(), suggested=String(item.suggestedSnippet??'').trim(), explanation=String(item.explanation??'').trim();
  if(!original||!suggested||!explanation||original===suggested||normalize(original)===normalize(suggested))return false;
  if(patterns.some(p=>p.test(explanation))||!String(source??'').includes(original))return false;
  if(mode==='proofread'){const ratio=suggested.length/Math.max(original.length,1);if(ratio<0.65||ratio>1.45)return false;}
  return true;
 });
}
