/** Deterministic guardrails for AI editing suggestions. */
export function validateEditSuggestions(items: any[], source: string, mode: string): any[] {
 if (!Array.isArray(items)) return [];
 if (mode !== 'fix' && mode !== 'proofread') return items;
 const normalize=(s:string)=>String(s??'').replace(/\\s+/g,' ').replace(/[“”„]/g,'"').replace(/[’‘]/g,"'").trim().toLowerCase();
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
