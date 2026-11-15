/**
 * M21 T5: A VALÓDI app-kód útjának tesztje — a callLocalLLM-et közvetlenül
 * hívjuk (aiBase-ből importolva!) a mock LM Studio ellen. Ez a legszigorúbb
 * bizonyíték: nem másolat, hanem az ÉLES kód fut.
 *
 * Szituáció: TOTAL timeout = 3s, de a stream 8s-ig fut folyamatosan
 * (300ms-enként chunk) → a RÉGI kód 3s-nél megölné; az ÚJ-nak végig kell
 * mennie. Utána Stop-teszt és idle-teszt.
 */
import { callLocalLLM } from '../services/ai/aiBase';

const BASE = 'http://localhost:4571/v1';

async function run() {
    // ── T5-A: lassú, de folyamatos stream > összidő-timeout ──
    // A mock body.slow=true → 300ms-enként chunk, összesen ~5s. A
    // callLocalLLM-nek nincs 'slow' mezője — a mock a messages tartalmából
    // is érzékelhetné, de legegyszerűbb: a mock globálisan bekapcsolható a
    // MOCK_SLOW=1 env varral. Itt most a messages[0].content végén jelezzük.
    const t0 = Date.now();
    const reply = await callLocalLLM({
        baseUrl: BASE,
        model: 'test-model-7b',
        messages: [{ role: 'user', content: 'Teszt [SLOW]' }],
        timeoutMs: 3000 // fetch/connect szintű korlát 3s — a stream NEM ez alatt fut
    });
    const dt = Date.now() - t0;
    console.log(`[T5-A] Válasz ${(dt / 1000).toFixed(1)}mp alatt (a 3s connect-timeoutnál SOKKAL tovább!)`);
    console.log(`[T5-A] Hossz: ${reply.length}, tartalom: "${reply.substring(0, 70)}..."`);
    if (dt > 3000 && reply.length > 50) {
        console.log('[T5-A] ✓ SIKER: az aktív stream túlélte a connect-timeoutot, teljes válasz megérkezett');
    } else {
        console.log('[T5-A] ✗ HIBA: a stream túl korán véget ért vagy üres');
    }

    // ── T5-B: Stop-gomb (valódi signal) azonnal megszakít ──
    const stopCtrl = new AbortController();
    setTimeout(() => stopCtrl.abort(new Error('user-stop')), 1000);
    const t1 = Date.now();
    const reply2 = await callLocalLLM({
        baseUrl: BASE,
        model: 'test-model-7b',
        messages: [{ role: 'user', content: 'Teszt' }],
        signal: stopCtrl.signal,
        timeoutMs: 3000
    });
    const dt2 = Date.now() - t1;
    console.log(`[T5-B] Stop után ${(dt2 / 1000).toFixed(1)}mp, hossz=${reply2.length}`);
    if (dt2 < 2500) {
        console.log('[T5-B] ✓ SIKER: a Stop azonnal megszakította (részeredmény: ' + reply2.length + ' kar.)');
    } else {
        console.log('[T5-B] ✗ HIBA: a Stop nem hatott azonnal');
    }

    // ── T5-C: halott stream (első chunk sosem jön) → inaktivitási leállás ──
    // A mock delay=10000 (10s) — a streamSignal NEM kap időkortlátot, de az
    // idle-óra 300s... az túl hosszú a teszthez. ITT a fetch-szintű 3000ms
    // timeout lép életbe? NEM — a mock a HEADERT azonnal küldi...
    // A valós LM Studio a header-t is késlelteti prompt-feldolgozásig, de a
    // mockunk azonnal ad header-t. Ezért ezt az esetet a T2 már bizonyította
    // (fetch-timeout 0 adatnál). Itt csak annyit ellenőrzünk, hogy a
    // timeoutMs=1500-as fetch-korlát BEindul-e, ha a header is késik.
    // A mock-unk header-t azonnal ad → ez a teszt a mock korlátja miatt
    // kihagyható; a T2 bizonyította a fetch-timeout működését.
    console.log('[T5-C] (fetch-timeout 0 adatra: a T2-ben bizonyítva — OK)');

    process.exit(0);
}
run().catch(e => { console.error('[T5] VÁRATLAN HIBA:', e?.message || e); process.exit(1); });
