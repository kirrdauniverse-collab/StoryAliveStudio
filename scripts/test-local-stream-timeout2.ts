/**
 * M21-diagnózis T2: PONTOSAN a valós app útvonala — AbortSignal.timeout(3000)
 * + AbortSignal.any — ahogy az aiBase.ts (1291-1296) és aiText.ts
 * createSignalWithTimeout csinálja. A kúlönbség T1-hez: az AbortSignal.timeout
 * a böngészőben (és Bun-ban) a read() alatt is megszakít — lássuk, mit ad.
 */
const BASE = 'http://localhost:4571/v1';
const TIMEOUT_MS = 3000;

async function run() {
    // Pontosan mint aiBase: AbortSignal.timeout + (külső signal helyett nincs)
    const timeoutSignal = AbortSignal.timeout(TIMEOUT_MS);
    let signal: AbortSignal = timeoutSignal;

    const res = await fetch(`${BASE}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'test-model-7b', messages: [{ role: 'user', content: 'Hello' }], stream: true }),
        signal
    });
    console.log(`[T2] válasz: ${res.status}, content-type=${res.headers.get('content-type')}`);

    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let full = '';
    const t0 = Date.now();
    try {
        while (true) {
            if (signal.aborted) break;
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
                    const delta = json?.choices?.[0]?.delta?.content ?? '';
                    if (typeof delta === 'string' && delta) full += delta;
                } catch { }
            }
        }
        console.log(`[T2 EREDMÉNY] csendes visszatérés ${Date.now() - t0}ms, hossz=${full.length}`);
    } catch (e: any) {
        console.log(`[T2 EREDMÉNY] KIVÉTEL ${Date.now() - t0}ms: ${e?.name}: ${e?.message}, eddig összegyűlt=${full.length}`);
    }
    process.exit(0);
}
run();
