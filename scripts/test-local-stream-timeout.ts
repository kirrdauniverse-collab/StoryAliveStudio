/**
 * M21-diagnózis T1: a readLocalLLMStream viselkedése, ha az első chunk
 * a 300 mp-es timeout UTÁN érkezne — reprodukálja a felhasználó hibáját.
 * (A readLocalLLMStream privát az aiBase-ben, ezért a logikáját itt
 * 1:1 másoljuk — a forrásból — és a mock szervert hívjuk.)
 */
const BASE = 'http://localhost:4571/v1';
const TIMEOUT_MS = 3000; // rövidítve: 3mp helyett 300mp — az arvány ugyanaz

async function callLocalLLMLike(opts: { signal?: AbortSignal }) {
    const res = await fetch(`${BASE}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'test-model-7b', messages: [{ role: 'user', content: 'Hello' }], stream: true }),
        signal: opts.signal
    });
    if (!res.ok) throw new Error(`Helyi modell API hiba: ${res.status}`);

    // --- readLocalLLMStream logikája 1:1 (aiBase.ts 3642-3691) ---
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';
    try {
        while (true) {
            if (opts.signal?.aborted) break;
            const { done, value } = await reader.read();
            if (done) break;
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
                    const delta = json?.choices?.[0]?.delta?.content
                        ?? json?.choices?.[0]?.message?.content
                        ?? json?.choices?.[0]?.text
                        ?? '';
                    if (typeof delta === 'string' && delta) full += delta;
                } catch { /* részleges sor */ }
            }
        }
    } catch (e: any) {
        const isAbort = e?.name === 'AbortError' || opts.signal?.aborted;
        if (isAbort) {
            console.log(`[T1] Megszakítva — ${full.length} karakter részeredmény`);
            return full;
        }
        throw e;
    } finally {
        try { reader.cancel(); } catch { }
    }
    return full;
}

// --- T1: 3mp-es timeout, az első chunk 5mp múlva jönne ---
const ctrl = new AbortController();
const t = setTimeout(() => ctrl.abort(new Error('timeout-szimuláció')), TIMEOUT_MS);
const t0 = Date.now();
try {
    const out = await callLocalLLMLike({ signal: ctrl.signal });
    console.log(`[T1 EREDMÉNY] ${Date.now() - t0}ms után visszatérés, hossz=${out.length}, tartalom="${out.substring(0, 60)}"`);
} catch (e: any) {
    console.log(`[T1 EREDMÉNY] ${Date.now() - t0}ms után KIVÉTEL: ${e?.name}: ${e?.message}`);
} finally {
    clearTimeout(t);
    process.exit(0);
}
