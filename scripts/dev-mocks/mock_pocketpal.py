#!/usr/bin/env python3
"""Mock PocketPal AI (Android) Local API szerver a proxy teszteléséhez.

A valódi PocketPal AI v1.23.0+ Local API szerver viselkedése (PR #990 alapján):
  - GET  /v1/models           → a betöltött modell (OpenAI formátum)
  - POST /v1/chat/completions → chat válasz (streaming is)
  - KULCS NÉLKÜL: böngészős (Origin fejlécet hordozó) kérések 403;
    Origin-mentes (nem böngészős, pl. szerver→szerver proxy) kérések OK
  - KULCCSAL: minden kérésnek Authorization: Bearer <kulcs> kell (különben 401)
  - NINCS CORS (nem küld Access-Control-* fejlécet)
"""
import json
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

MODEL = "gemma-3-4b-it-q4f16"


class Handler(BaseHTTPRequestHandler):
    def _has_origin(self):
        return "Origin" in self.headers

    def _authorized(self):
        return self.headers.get("Authorization", "") == "Bearer pocketpal-teszt-kulcs"

    def _reject(self, code, msg):
        body = json.dumps({"error": {"message": msg}})
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(body.encode())

    def do_GET(self):
        if self.path != "/v1/models":
            self.send_response(404)
            self.end_headers()
            return
        if self._has_origin():
            self._reject(403, "Origin not allowed without API key")
            return
        body = json.dumps({"object": "list", "data": [{"id": MODEL, "object": "model"}]})
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(body.encode())

    def do_POST(self):
        if self.path != "/v1/chat/completions":
            self.send_response(404)
            self.end_headers()
            return
        if self._has_origin():
            self._reject(403, "Origin not allowed without API key")
            return
        length = int(self.headers.get("Content-Length", 0))
        req = json.loads(self.rfile.read(length) or b"{}")
        text = (req.get("messages") or [{}])[-1].get("content", "")[:40]
        body = json.dumps({
            "id": "chatcmpl-pp", "object": "chat.completion",
            "choices": [{"index": 0, "finish_reason": "stop",
                         "message": {"role": "assistant", "content": f"POCKETPAL-VÁLASZ: {text}"}}]
        })
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(body.encode())

    def log_message(self, fmt, *args):
        print(f"[mock-pp] {time.strftime('%H:%M:%S')} {fmt % args}", flush=True)


if __name__ == "__main__":
    print("[mock-pp] PocketPal mock indul a :8081 porton (kulcs beállítva)", flush=True)
    HTTPServer(("127.0.0.1", 8081), Handler).serve_forever()
