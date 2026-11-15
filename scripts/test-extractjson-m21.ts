/**
 * M21 T6: extractJson félbevágott JSON-tömb javítás — az M21 előtt a
 * levágott stream (pl. Stop gomb 1641 karakternél) eredménye ELVESZETT,
 mert a záró ']' hiányzott. Most a repairTruncatedArray megmenti az
 * utolsó TELJES objektumig.
 */
import { extractJson } from '../services/ai/aiUtils';

function run() {
    let pass = 0, fail = 0;
    const check = (name: string, cond: boolean) => {
        if (cond) { pass++; console.log(`[T6] ✓ ${name}`); }
        else { fail++; console.log(`[T6] ✗ ${name}`); }
    };

    // 1) TELJES válasz — változatlan viselkedés
    const full = `[{"originalSnippet":"alma","suggestedSnippet":"Alma","explanation":"Nagybetű","type":"Helyesírás"}]`;
    const r1 = extractJson(full);
    check('teljes JSON → 1 javaslat', r1.length === 1 && r1[0].originalSnippet === 'alma');

    // 2) FÉLBEVÁGOTT (Stop 1641 karakternél — a valós napló-eset):
    // két kész objektum + egy félbevágott
    const truncated = `[{"originalSnippet":"alma","suggestedSnippet":"Alma","explanation":"Nagybetű","type":"Helyesírás"},{"originalSnippet":"körte","suggestedSnippet":"Körte","explanation":"Nagybetű","type":"Helyesírás"},{"originalSnippet":"szilva","suggestedSnippet":"Szil","explana`;
    const r2 = extractJson(truncated);
    check('félbevágott JSON → 2 MEGMENTETT javaslat', r2.length === 2);
    check('mentett javaslat tartalma jó', r2.length === 2 && r2[1].originalSnippet === 'körte');

    // 3) Félbevágott, de még az ELSŐ objektumon belül → 0 (nincs menthető)
    const truncated0 = `[{"originalSnippet":"alma","suggestedSni`;
    const r3 = extractJson(truncated0);
    check('első objektum előtti vágás → üres (nem crash)', Array.isArray(r3) && r3.length === 0);

    // 4) Nem-JSON szöveg → változatlanul üres
    const r4 = extractJson('Ez csak egy szöveg, nincs JSON benne.');
    check('nem-JSON → üres', Array.isArray(r4) && r4.length === 0);

    // 5) A javított válasz NEM rontja el a jó válaszokat: kód-blokkos
    const fenced = '```json\n[{"a":1}]\n```';
    const r5 = extractJson(fenced);
    check('kódblokkos JSON → működik', r5.length === 1 && r5[0].a === 1);

    console.log(`[T6] ÖSSZEGZÉS: ${pass} ✓, ${fail} ✗`);
    process.exit(fail > 0 ? 1 : 0);
}
run();
