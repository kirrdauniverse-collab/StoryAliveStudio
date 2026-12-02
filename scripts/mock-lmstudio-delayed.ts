/**
 * M21-diagnózis: mock LM Studio szerver, amely KÉSLELTETVE küldi az első
 * SSE-chunkot (a valóságban a modell-prompt-feldolgozás ennyi ideig tart,
 * mielőtt az első token megjönne). Ezzel reprodukáljuk a felhasználó
 * 'TimeoutError: signal timed out' + 0 karakter hibáját.
 *
 * Futtatás: bun scripts/mock-lmstudio-delayed.ts
 */
const PORT = 4571;

Bun.serve({
    port: PORT,
    async fetch(req) {
        const url = new URL(req.url);

        // Modelllista (LM Studio formátum)
        if (url.pathname === '/v1/models') {
            return Response.json({
                object: 'list',
                data: [
                    { id: 'test-model-7b', object: 'model', owned_by: 'lmstudio' },
                    { id: 'qwen/qwen2.5-vl-7b', object: 'model', owned_by: 'lmstudio' }
                ]
            });
        }

        // Chat-completions — OpenAI SSE formátum (LM Studio ezt adja)
        if (url.pathname === '/v1/chat/completions' && req.method === 'POST') {
            const body = await req.json().catch(() => ({}));
            const stream = body.stream === true;
            const model = body.model || 'test-model-7b';
            console.log(`[mock-lmstudio] chat kérés: model=${model} stream=${stream} max_tokens=${body.max_tokens}`);

            if (!stream) {
                // Nem-stream válasz (JSON)
                const content = 'Ez egy teszt válasz a helyi modelltől. ' + 'Lorem ipsum dolor sit amet. '.repeat(5);
                return Response.json({
                    id: 'chatcmpl-test', object: 'chat.completion',
                    model,
                    choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }]
                });
            }

            // STREAM: SSE — delay = első chunk késleltetése (ms);
            // a body 'slow: true' → minden chunk 300ms-enként (lassú, de
            // folyamatos modell — a valós qwen/sambalingo szcenárió)
            const FIRST_CHUNK_DELAY_MS = Number(url.searchParams.get('delay') || 0);
            const SLOW = url.searchParams.get('slow') === '1' || body.slow === true
                || JSON.stringify(body.messages || '').includes('[SLOW]');
            const CHUNK_INTERVAL_MS = SLOW ? 600 : 50;
            const CHUNKS = [
                'Ez ', 'egy ', 'teszt ', 'válasz ', 'a ', 'helyi ', 'modelltől. ',
                'Lorem ', 'ipsum ', 'dolor ', 'sit ', 'amet ', 'amit ', 'folyamatosan ', 'streamelünk.'
            ];
            const encoder = new TextEncoder();
            const streamBody = new ReadableStream({
                async start(controller) {
                    console.log(`[mock-lmstudio] stream indul — első chunk ${FIRST_CHUNK_DELAY_MS} ms múlva`);
                    await new Promise(r => setTimeout(r, FIRST_CHUNK_DELAY_MS));
                    console.log('[mock-lmstudio] első chunk küldése most');
                    for (const piece of CHUNKS) {
                        const ev = `data: ${JSON.stringify({
                            id: 'chatcmpl-test', object: 'chat.completion.chunk', model,
                            choices: [{ index: 0, delta: { content: piece }, finish_reason: null }]
                        })}\n\n`;
                        controller.enqueue(encoder.encode(ev));
                        await new Promise(r => setTimeout(r, CHUNK_INTERVAL_MS));
                    }
                    controller.enqueue(encoder.encode('data: [DONE]\n\n'));
                    controller.close();
                    console.log('[mock-lmstudio] stream kész');
                }
            });

            return new Response(streamBody, {
                headers: {
                    'Content-Type': 'text/event-stream',
                    'Cache-Control': 'no-cache'
                }
            });
        }

        return new Response('Not found', { status: 404 });
    }
});

console.log(`[mock-lmstudio].delayed késleltetett-sSE tesztszerver :${PORT}`);
