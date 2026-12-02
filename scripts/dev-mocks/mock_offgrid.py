#!/usr/bin/env python3
"""Mock Off Grid AI Desktop Gateway a proxy + integráció teszteléséhez.

A valódi Gateway protokollja (az OGAM telefonos kliens forráskódjából,
remoteMediaRuntime.ts + getoffgridai.co dokumentáció alapján):
  - GET  /v1/models                → { data: [...] } (aktív modellek)
  - POST /v1/images/generations    → szinkron: { data: [{ b64_json }] }
       "async": true esetén: 202 { request_id, status: 'queued', poll_url }
  - GET  /v1/requests/{id}         → { status: 'queued'|'running'|'completed',
                                       result: { data: [{ b64_json }] },
                                       progress: { step, total } }
  - DELETE /v1/requests/{id}       → { cancelled: true }
  - POST /v1/audio/speech          → BINÁRIS audio (audio/wav)
  - GET  /v1/audio/voices          → { voices: ["af_bella", "af_nicole", ...] }
  - GET  /health                   → nyitott (kulcs nélkül is)
  - Kulcs: alapból KI; ha be van kapcsolva, Authorization: Bearer kell.
    (Nincs CORS — a valódi Gateway-t natív kliens éri el.)
"""
import base64
import json
import struct
import time
import wave
import io
from http.server import BaseHTTPRequestHandler, HTTPServer

# 1x1 piros PNG
TINY_PNG = base64.b64encode(base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)).decode()

API_KEY = None  # a tesztnél bekapcsolható: "og-teszt-kulcs"

JOBS = {}  # request_id -> {status, created}


def make_wav_bytes(duration_s: float = 0.2) -> bytes:
    """Egyszerű sípoló WAV generálása (valódi bináris audio)."""
    buf = io.BytesIO()
    rate = 8000
    n = int(rate * duration_s)
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        import math
        frames = b"".join(
            struct.pack("<h", int(12000 * math.sin(2 * math.pi * 440 * i / rate)))
            for i in range(n)
        )
        w.writeframes(frames)
    return buf.getvalue()


class Handler(BaseHTTPRequestHandler):
    def _auth_ok(self):
        if API_KEY is None:
            return True
        return self.headers.get("Authorization", "") == f"Bearer {API_KEY}"

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if not self._auth_ok():
            self._json(401, {"error": {"message": "Invalid API key"}})
            return
        if self.path == "/v1/models":
            self._json(200, {"object": "list", "data": [
                {"id": "qwen3-4b", "object": "model"},
                {"id": "stable-diffusion", "object": "model"},
                {"id": "kokoro", "object": "model"},
            ]})
            return
        if self.path == "/v1/audio/voices":
            self._json(200, {"voices": ["af_bella", "af_nicole", "am_adam"]})
            return
        if self.path == "/health":
            self._json(200, {"status": "ok"})
            return
        if self.path.startswith("/v1/requests/"):
            rid = self.path.rsplit("/", 1)[1]
            job = JOBS.get(rid)
            if not job:
                self._json(404, {"error": {"message": "No such request"}})
                return
            age = time.time() - job["created"]
            if age < 1.0:
                self._json(200, {"request_id": rid, "status": "running",
                                 "progress": {"step": 5, "total": 20}})
            else:
                self._json(200, {"request_id": rid, "status": "completed",
                                 "result": {"data": [{"b64_json": TINY_PNG}]}})
            return
        self._json(404, {"error": {"message": "Not found"}})

    def do_DELETE(self):
        if not self._auth_ok():
            self._json(401, {"error": {"message": "Invalid API key"}})
            return
        if self.path.startswith("/v1/requests/"):
            rid = self.path.rsplit("/", 1)[1]
            if rid in JOBS:
                JOBS[rid]["status"] = "cancelled"
                self._json(200, {"cancelled": True, "status": "cancelled"})
            else:
                self._json(404, {"error": {"message": "No such request"}})
            return
        self._json(404, {"error": {"message": "Not found"}})

    def do_POST(self):
        if not self._auth_ok():
            self._json(401, {"error": {"message": "Invalid API key"}})
            return
        if self.path == "/v1/images/generations":
            length = int(self.headers.get("Content-Length", 0))
            req = json.loads(self.rfile.read(length) or b"{}")
            if req.get("async"):
                rid = f"req-{int(time.time()*1000)}"
                JOBS[rid] = {"status": "queued", "created": time.time()}
                self._json(202, {"request_id": rid, "object": "request",
                                 "kind": "image", "status": "queued",
                                 "poll_url": f"/v1/requests/{rid}"})
            else:
                self._json(200, {"data": [{"b64_json": TINY_PNG}]})
            return
        if self.path == "/v1/audio/speech":
            # A törzsöt elolvassuk (JSON), majd BINÁRIS WAV-ot adunk vissza.
            length = int(self.headers.get("Content-Length", 0))
            self.rfile.read(length)
            wav = make_wav_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "audio/wav")
            self.send_header("Content-Length", str(len(wav)))
            self.end_headers()
            self.wfile.write(wav)
            return
        self._json(404, {"error": {"message": "Not found"}})

    def log_message(self, fmt, *args):
        print(f"[mock-og] {time.strftime('%H:%M:%S')} {fmt % args}", flush=True)


if __name__ == "__main__":
    print("[mock-og] Off Grid AI Gateway mock indul a :7878 porton (kulcs KI)", flush=True)
    HTTPServer(("127.0.0.1", 7878), Handler).serve_forever()
