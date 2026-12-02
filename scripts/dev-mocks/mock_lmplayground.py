#!/usr/bin/env python3
"""Mock LM Playground (Android) API szerver a proxy teszteléséhez.

A valódi LM Playground (LMPlayground-API, com.druk.lmplayground) viselkedése
forráskódból igazolva:
  - GET  /v1/models          → a betöltött modell listája (OpenAI formátum)
  - POST /v1/chat/completions → chat válasz (streaming támogatva)
  - MINDEN kérésnél KÖTELEZŐ: Authorization: Bearer <kulcs> (időbiztos
    összehasonlítás), hiányában/hibásnál 401 "Incorrect API key provided."
  - NINCS CORS (nem küld Access-Control-* fejlécet) — pontosan ezért kell
    az appnak proxyn keresztül hívnia.
"""
import json
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

API_KEY = "teszt-kulcs-lmplayground-123"
MODEL = "gemma-3-1b-it-q8"


class Handler(BaseHTTPRequestHandler):
    def _authorized(self):
        header = self.headers.get("Authorization", "")
        return header == f"Bearer {API_KEY}"

    def do_GET(self):
        if self.path == "/v1/models":
            if not self._authorized():
                body = json.dumps({"error": {"message": "Incorrect API key provided."}})
                self.send_response(401)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(body.encode())
                return
            body = json.dumps({"object": "list", "data": [{"id": MODEL, "object": "model", "owned_by": "lmplayground"}]})
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body.encode())
            return
        self.send_response(404)
        self.end_headers()

    def do_POST(self):
        if self.path == "/v1/chat/completions":
            if not self._authorized():
                body = json.dumps({"error": {"message": "Incorrect API key provided."}})
                self.send_response(401)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(body.encode())
                return
            length = int(self.headers.get("Content-Length", 0))
            req = json.loads(self.rfile.read(length) or b"{}")
            text = (req.get("messages") or [{}])[-1].get("content", "")[:50]
            # Egyszerű, nem-stream JSON válasz (a proxy JSON-ágát teszteljük)
            body = json.dumps({
                "id": "chatcmpl-mock", "object": "chat.completion",
                "choices": [{"index": 0, "finish_reason": "stop",
                             "message": {"role": "assistant", "content": f"TESZTVÁLASZ: {text}"}}]
            })
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body.encode())
            return
        self.send_response(404)
        self.end_headers()

    def log_message(self, fmt, *args):
        print(f"[mock] {time.strftime('%H:%M:%S')} {fmt % args}", flush=True)


if __name__ == "__main__":
    print(f"[mock] LM Playground szerver indul a :8080 porton, kulcs: {API_KEY[:8]}...", flush=True)
    HTTPServer(("127.0.0.1", 8080), Handler).serve_forever()
