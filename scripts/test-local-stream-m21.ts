/**
 * M21 T4: LASSÚ-DE-FOLYAMATOS stream — a felhasználó valós hibája.
 * Szimuláció: a modell 100 mp-en át 2 mp-enként küld chunkokat (összesen
 * ~50 chunk, mint a qwen/sambalingo: 5 perc telt el, de FOLYAMATOSAN jött
 * adat — a naplóban 1184/1641 karakternél vágta le a régi kód).
 *
 * A RÉGI (M19/M20) kód: AbortSignal.timeout(300mp) a folyamatra hat →
 *   a stream a 300. mp-ben meghalt, bár épp dolgozott.
 * AZ ÚJ (M21) kód: a stream-olvasó a signal TimeoutError-ok LEVÁLASZTJA
 *   magáról (streamSignal=undefined), és saját INAKTIVITÁSI órát használ
 *   (chunkonként újraindítva) → a lassú stream teljesen befejeződik.
 *
 * A teszt az ÚJ readLocalLLMStream + streamSignal logikát HÍVA 1:1
 * másolja (a privát függvények miatt), és ideiglenesen rövid időkkal fut.
 */
const BASE = 'http://localhost:4571/v1';

// ── Az ÚJ (M21) readLocalLLMStream logikája 1:1 ──────────────────────
async function readLocalLLMStreamM21(res: Response, signal: AbortSignal | undefined, IDLE_MS: number): Promise<{ full: string; idleTimeout: boolean }> {
    const idleCtrl = new AbortController();
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const armIdleTimer = () => {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
            try { idleCtrl.abort(new Error('LOCAL_STREAM_IDLE_TIMEOUT')); } catch { }
        }, IDLE_MS);
    };
    const disarmIdleTimer = () => { if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; } };

    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';

    const abortPromise = new Promise<never>((_, reject) => {
        const onAbort = () => reject(new Error('LOCAL_STREAM_ABORTED'));
        if (signal?.aborted || idleCtrl.signal.aborted) { onAbort(); return; }
        signal?.addEventListener('abort', onAbort, { once: true });
        idleCtrl.signal.addEventListener('abort', onAbort, { once: true });
    });

    armIdleTimer();
    try {
        while (true) {
            const { done, value } = await Promise.race([reader.read(), abortPromise]);
            if (done) break;
            armIdleTimer();
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';
            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed.startsWith('data:')) continue;
                const payload = trimmed.slice(5).trim();
                if (!payload || payload === '[DONE]') continue;
                try {
                    const json = JSON.parse(payload);
                    const delta = json?.choices?.[0]?.delta?.content ?? '';
                    if (typeof delta === 'string' && delta) full += delta;
                } catch { }
            }
        }
        return { full, idleTimeout: false };
    } catch (e: any) {
        const isStop = !!signal?.aborted;
        const isIdle = idleCtrl.signal.aborted;
        if (isStop || isIdle) return { full, idleTimeout: isIdle && !isStop };
        throw e;
    } finally {
        disarmIdleTimer();
        try { reader.cancel(); } catch { }
    }
}

// ── A streamSignal-logika (callLocalLLM M21) 1:1 ─────────────────────
// A signal-ok forrásfelismerése: AbortSignal.timeout() a reason-ban
// DOMException(TimeoutError) (böngésző) vagy Error("timed out") (Bun).
// A robusztus detektálás a reason NEVÉT ÉS ÜZENETÉT is nézi.
function computeStreamSignal(optsSignal: AbortSignal | undefined): AbortSignal | undefined {
    if (!optsSignal || optsSignal.aborted) return optsSignal;
    const reason: any = optsSignal.reason;
    if (reason) {
        const name = String(reason.name || '');
        const msg = String(reason.message || '');
        if (name === 'TimeoutError' || /timed? ?out|operation timed out/i.test(msg)) {
            return undefined; // időkorlát → nem hat a streamre
        }
    }
    return optsSignal;
}

async function run() {
    // T4-A: ÖSSZIDŐ-timeout szimuláció (rövidítve): TOTAL=2.5s, de a stream
    // ~5.2s-ig fut folyamatosan (300ms-enként chunk, slow=1) → a régi kód
    // megölné a 2.5s-nál; az új (leválasztott signal) végigmegy.
    const TOTAL_TIMEOUT_MS = 2500;
    const IDLE_TIMEOUT_MS = 1200; // inaktivitás: 1.2s (a teszt rövid; chunkok 300ms-enként)

    const timeoutSignal = AbortSignal.timeout(TOTAL_TIMEOUT_MS);
    const res = await fetch(`${BASE}/chat/completions?delay=200&slow=1`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'test-model-7b', messages: [{ role: 'user', content: 'x' }], stream: true })
    });
    console.log(`[T4] fetch OK: ${res.status}, content-type=${res.headers.get('content-type')}`);

    const streamSignal = computeStreamSignal(timeoutSignal);
    console.log(`[T4] streamSignal leválasztva: ${streamSignal === undefined ? 'IGEN (timeout-signal nem hat a streamre)' : 'NEM (valódi Stop signal)'}`);
    if (streamSignal !== undefined) {
        console.log('[T4] ✗ A timeout-signal detektálása nem működött — a reason ismeretlen formátumú:');
        console.log('[T4]   reason=' + JSON.stringify(String(timeoutSignal.reason?.message || timeoutSignal.reason)) + ' name=' + timeoutSignal.reason?.name);
    }

    const t0 = Date.now();
    const { full, idleTimeout } = await readLocalLLMStreamM21(res, streamSignal, IDLE_TIMEOUT_MS);
    const dt = Date.now() - t0;
    const totalMs = TOTAL_TIMEOUT_MS;

    console.log(`[T4 EREDMÉNY] ${(dt / 1000).toFixed(1)}mp alatt ért véget (az összidő-timeout ${totalMs / 1000}s volt!)`);
    console.log(`[T4 EREDMÉNY] full.length=${full.length}, idleTimeout=${idleTimeout}`);
    if (dt > totalMs && full.length > 50 && !idleTimeout) {
        console.log('[T4] ✓ SIKER: a lassú-de-folyamatos stream TÚLÉLTE az összidő-timeoutot és teljesen befejeződött');
    } else if (idleTimeout) {
        console.log('[T4] ✗ inaktivitási timeout — valamiért nem jött chunk');
    } else if (dt <= totalMs) {
        console.log('[T4] ✗ A stream a total-timeout ELŐTT ért végett — nem reprodukálódott a helyzet');
    }

    // T4-B: Az időkorlát NÉLKÜLI Stop-signal továbbra is működik:
    const stopCtrl = new AbortController();
    const res2 = await fetch(`${BASE}/chat/completions?delay=200&slow=1`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'test-model-7b', messages: [{ role: 'user', content: 'x' }], stream: true })
    });
    const streamSignal2 = computeStreamSignal(stopCtrl.signal); // valódi stop → él
    setTimeout(() => stopCtrl.abort(new Error('user-stop')), 800); // 0.8mp múlva stop
    const t1 = Date.now();
    const r2 = await readLocalLLMStreamM21(res2, streamSignal2, IDLE_TIMEOUT_MS);
    const dt2 = Date.now() - t1;
    console.log(`[T4-B] Stop után ${(dt2 / 1000).toFixed(1)}mp, full.length=${r2.full.length}, idleTimeout=${r2.idleTimeout}`);
    if (dt2 < 1500 && !r2.idleTimeout) {
        console.log('[T4-B] ✓ SIKER: a Stop gomb azonnal megszakította a streamet (részeredmény megmaradt)');
    }

    // T4-C: VALÓDI inaktivitás: a mock 'delay=2500' első chunkja > IDLE(1200ms)
    // → az idle-óra lecsap és 0 karakterrel tér vissza (a modell nem szólt).
    const res3 = await fetch(`${BASE}/chat/completions?delay=2500`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'test-model-7b', messages: [{ role: 'user', content: 'x' }], stream: true })
    });
    const t2 = Date.now();
    const r3 = await readLocalLLMStreamM21(res3, undefined, IDLE_TIMEOUT_MS);
    const dt3 = Date.now() - t2;
    console.log(`[T4-C] Első chunk 2500ms-re ígérve, idle=1200ms → leállás ${(dt3 / 1000).toFixed(1)}mp után, idleTimeout=${r3.idleTimeout}, length=${r3.full.length}`);
    if (r3.idleTimeout && dt3 < 2400) {
        console.log('[T4-C] ✓ SIKER: a tényleg HALOTT streamet az inaktivitási időzítő leállítja (nem vár a végtelenségig)');
    }

    process.exit(0);
}
run();
