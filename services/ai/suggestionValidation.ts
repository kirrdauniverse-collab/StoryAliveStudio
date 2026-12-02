/** Deterministic guardrails for AI editing suggestions. */
export function validateEditSuggestions(items: any[], source: string, mode: string): any[] {
 if (!Array.isArray(items)) return [];
 if (mode !== 'fix' && mode !== 'proofread') return items;
 const normalize=(s:string)=>String(s??'').replace(/\s+/g,' ').replace(/[“”„]/g,'"').replace(/[’‘]/g,"'").trim().toLowerCase();
 const patterns=[
  /no errors?|no changes?|text is correct|nothing to correct|no need to change/i,
  /(nincs hiba|nincs javít|nincs módos|helyes a szöveg|nem szükséges változtat|nem kell javít|nincs szükség.{0,30}javítás)/i
 ];
 return items.filter((item:any)=>{
  if(!item||typeof item!=='object')return false;
  const original=String(item.originalSnippet??'').trim(), suggested=String(item.suggestedSnippet??'').trim(), explanation=String(item.explanation??'').trim();
  const type=String(item.type??'').trim().toLowerCase();
  if(!original||!suggested||!explanation||original===suggested||normalize(original)===normalize(suggested))return false;
  if(type==='no_error'||type==='no-change'||type==='no_change')return false;
  if(patterns.some(p=>p.test(explanation))||!String(source??'').includes(original))return false;
  if(mode==='proofread'){const ratio=suggested.length/Math.max(original.length,1);if(ratio<0.65||ratio>1.45)return false;}
  return true;
 });
}

/**
 * Normalize model-generated category codes to the selected UI language.
 * Unknown English labels are never allowed to leak into a localized UI:
 * they fall back to a localized generic editing category.
 */
export function normalizeSuggestionCategory(type: unknown, uiLanguage = 'hu', mode = 'fix'): string {
 const raw=String(type??'').trim();
 const key=raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[_-]+/g,' ').trim();
 const categories: Record<string, string[]> = {
  spelling: ['spelling','typo','typos','orthography','misspelling','helyesiras','rechtschreibung','orthographe'],
  grammar: ['grammar','grammatical','syntax','word order','nyelvtan','grammatik','grammaire'],
  punctuation: ['punctuation','punctuation mark','koezpontozas','kozpontozas','zeichensetzung','ponctuation'],
  style: ['style','stylistic','stilus','stil','stylistique'],
  clarity: ['clarity','readability','awkward phrasing','erthetoseg','verstandlichkeit','verstaendlichkeit','clarte'],
  repetition: ['repetition','duplicate','redundancy','ismetles','wiederholung'],
  formatting: ['format','formatting','layout','formazas','formatierung','mise en forme'],
  wordChoice: ['word choice','vocabulary','wording','szo hasznalat','szohasznalat','wortwahl','choix des mots']
 };
 const labels: Record<string, Record<string,string>> = {
  hu:{spelling:'Helyesírás',grammar:'Nyelvtan',punctuation:'Központozás',style:'Stílus',clarity:'Érthetőség',repetition:'Ismétlés',formatting:'Formázás',wordChoice:'Szóhasználat'},
  de:{spelling:'Rechtschreibung',grammar:'Grammatik',punctuation:'Zeichensetzung',style:'Stil',clarity:'Verständlichkeit',repetition:'Wiederholung',formatting:'Formatierung',wordChoice:'Wortwahl'},
  en:{spelling:'Spelling',grammar:'Grammar',punctuation:'Punctuation',style:'Style',clarity:'Clarity',repetition:'Repetition',formatting:'Formatting',wordChoice:'Word choice'},
  fr:{spelling:'Orthographe',grammar:'Grammaire',punctuation:'Ponctuation',style:'Style',clarity:'Clarté',repetition:'Répétition',formatting:'Mise en forme',wordChoice:'Choix des mots'}
 };
 const category=Object.keys(categories).find(name=>categories[name].some(alias=>key===alias || key.includes(alias)));
 const locale=(uiLanguage||'hu').toLowerCase().split(/[-_]/)[0];
 const langLabels=labels[locale]||labels.en;
 if(category) return langLabels[category];
 const fallback=mode==='format'?'formatting':mode==='proofread'?'spelling':'grammar';
 const generic:Record<string,string>={hu:'Javítás',de:'Korrektur',en:'Correction',fr:'Correction'};
 return generic[locale]||langLabels[fallback];
}

/** Stable key for avoiding duplicate suggestions returned across model chunks. */
export function getSuggestionFingerprint(item: { originalSnippet?: unknown; suggestedSnippet?: unknown }): string {
 const normalize=(value:unknown)=>String(value??'')
  .replace(/\s+/g,' ')
  .replace(/[“”„]/g,'"')
  .replace(/[’‘]/g,"'")
  .trim()
  .toLocaleLowerCase();
 return normalize(item.originalSnippet)+'\u0000'+normalize(item.suggestedSnippet);
}
