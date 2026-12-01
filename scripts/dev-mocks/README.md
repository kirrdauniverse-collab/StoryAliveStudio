# dev-mocks — helyi AI szolgáltatatók mock szerverei (fejlesztői teszthez)

Ezek a kis Python/TS szkriptek a **valódi telefonos/asztali helyi AI appok API-szervereit
utánozzák**, hogy a Story Alive integrációja külső telefon NÉLKÜL tesztelhető legyen.
A protokollokat a valódi appok forráskódjából/dokumentációjából vezették le (2026-11-16/17).

## Szkriptek

| Fájl | Mit utánoz | Port | Indítás |
|---|---|---|---|
| `mock_offgrid.py` | **Off Grid AI Desktop (OGAD) Gateway** — OpenAI-kompatibilis API: `/v1/models`, `POST /v1/images/generations` (szinkron ÉS `async:true` → 202 + `poll_url`), `GET/DELETE /v1/requests/{id}` (poll/mégse + progress), `POST /v1/audio/speech` (bináris WAV), `GET /v1/audio/voices` (kokoro hangok), `/health`; kulcs alapból KI; NINCS CORS (csak proxyn át hívható!) | 7878 | `python3 mock_offgrid.py` |
| `mock_lmplayground.py` | **LM Playground (Android, com.druk.lmplayground)** — `/v1/models` + `/v1/chat/completions` (SSE streaming); MINDEN kérésnél KÖTELEZŐ `Authorization: Bearer <kulcs>` (különben 401 „Incorrect API key provided."); NINCS CORS | 8080 | `python3 mock_lmplayground.py` (kulcs: `teszt-kulcs-lmplayground-123`) |
| `mock_pocketpal.py` | **PocketPal AI (Android, v1.23.0+ Local API)** — `/v1/models` + `/v1/chat/completions`; kulcs NÉLKÜL a böngészős (Origin-headeres) kérések 403-t kapnak, az Origin-mentes (proxy) kérések mennek; kulccsal Bearer kell; NINCS CORS | 8081 | `python3 mock_pocketpal.py` (kulcs: `pocketpal-teszt-kulcs`) |
| `mock-ollama-sse.ts` | Ollama-szerű OpenAI SSE stream a proxy/local-stream tesztekhez (M19/M21) | 11434 | `bun mock-ollama-sse.ts` |
| `list_ai_config.py` | Diagnosztika: a `config/ai_config.json` szerkezetének kiírása (kulcsok MASZKOLVA) a `/tmp/aiconf_keys.txt` fájlba | — | `python3 list_ai_config.py` |

## Miért fontos a „NINCS CORS"?

Egyik valódi app sem küld `Access-Control-*` fejlécet, ezért a böngészőből KÖZVETLEN
cross-origin hívás mindig elbukik — pontosan ezért hívja az app ezeket a szolgáltatókat
a szerveroldali proxyn (`/api/local-llm/proxy`) keresztül. A mockok is így tesztelendők.

## A valódi appok beállítása (rövid)

- **LM Playground:** telefonon modell betöltése → Settings → Local API server BE → URL + kulcs
  kimásolása; WiFi-only (hotspot esetén az átjáró IP-je, pl. `192.168.43.1`); a kulcs KÖTELEZŐ.
- **PocketPal:** Models → load; Settings → Local API server BE + **LAN opció BE** (különben
  csak loopback!); port leolvasása (gyakran 8080); kulcs opcionális; a Play Store-verzióban
  a Local API **Plus-előfizetéshez** kötött (GitHub Release APK ingyenes).
- **Off Grid AI Desktop (OGAD):** asztali app (ingyenes, getoffgridai.co); egy lokális HTTP
  szerver OpenAI API-val a `127.0.0.1:7878`-on; chat + kép + beszéd (kokoro) modulárosan;
  kulcs alapból KI; a hálózaton is elérhető (LAN IP + 7878).

Részletes kutatási eredmények és az integrációs terv: `HANDOFF.md` (M24 + OffGrid fejezet).
