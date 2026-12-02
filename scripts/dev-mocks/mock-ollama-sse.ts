// mock-ollama-sse.ts — OpenAI-kompatibilis SSE mock szerver a M19
// streaming/abort-tesztjéhez. 20 chunk × 200ms = ~4 mp "generálás".
// Naplózza, ha a kliens megszakítja a kapcsolatot — így bizonyítható,
// hogy az abort TÉNYLEG leállítja a generálást.

let cancelled = false;

Bun.serve({
  port: 11434,
  idleTimeout: 255,
  async fetch(req) {
    const url = new URL(req.url);

    // CORS preflight (a direct böngésző-híváshoz kell)
    if (req.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        }
      });
    }

    if (url.pathname === '/v1/models') {
      return Response.json({ data: [{ id: 'mock-7b' }] }, {
        headers: { 'Access-Control-Allow-Origin': '*' }
      });
    }

    if (url.pathname === '/v1/chat/completions') {
      const body = await req.json();
      const wantsStream = body.stream === true;
      const total = 20; // 20 chunk × 200 ms = 4 mp
      cancelled = false;

      req.signal.addEventListener('abort', () => {
        cancelled = true;
        console.log('[MOCK] ✂ KLIENS MEGSZAKÍTOTTA A KAPCSOLATOT — generálás leáll');
      });

      console.log(`[MOCK] POST /v1/chat/completions stream=${wantsStream}`);

      if (!wantsStream) {
        // Nem-stream mód: a teljes generálás lefut (ez volt a régi viselkedés —
        // abortnál is "végigfutott" — erre is kíváncsi vagyunk a tesztben)
        const t0 = Date.now();
        await new Promise(r => setTimeout(r, total * 200));
        console.log(`[MOCK] non-stream kész ${Date.now() - t0}ms alatt (cancelled=${cancelled})`);
        return Response.json({ choices: [{ message: { content: 'X'.repeat(total) } }] }, {
          headers: { 'Access-Control-Allow-Origin': '*' }
        });
      }

      const stream = new ReadableStream({
        async start(controller) {
          const enc = new TextEncoder();
          for (let i = 0; i < total; i++) {
            if (cancelled) {
              console.log(`[MOCK] ✂ Leállítva ${i}/${total} chunk után — NEM fut tovább`);
              break;
            }
            controller.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: 'X' } }] })}\n\n`));
            await new Promise(r => setTimeout(r, 200));
          }
          if (!cancelled) {
            controller.enqueue(enc.encode('data: [DONE]\n\n'));
            console.log(`[MOCK] ✓ Stream befejezve (20/20 chunk)`);
          }
          controller.close();
        }
      });

      return new Response(stream, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Access-Control-Allow-Origin': '*',
        }
      });
    }

    return new Response('mock 404', { status: 404 });
  }
});

console.log('[MOCK] Ollama-mock fut: http://localhost:11434');
