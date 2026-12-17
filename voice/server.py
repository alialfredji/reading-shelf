"""Kokoro voice server for the home server, run natively (onnxruntime on the Intel CPU is ~25x faster than in the OrbStack VM).

OpenAI-style subset:
  GET  /health
  GET  /v1/audio/voices
  POST /v1/audio/speech  {"input": "...", "voice": "af_heart", "speed": 1, "response_format": "pcm"}
       -> raw 24 kHz 16-bit mono PCM
Binds to 127.0.0.1 only. Two requests at a time (PARALLEL), measured fastest on the server.
"""
import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
from kokoro_onnx import Kokoro

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = os.environ.get("KOKORO_MODELS", os.path.expanduser("~/dev/personal-server/data/kokoro-native/models"))
PORT = int(os.environ.get("PORT", "8881"))
HOST = os.environ.get("HOST", "127.0.0.1")

kokoro = Kokoro(os.path.join(MODELS, "kokoro-v1.0.onnx"), os.path.join(MODELS, "voices-v1.0.bin"))
VOICES = sorted(kokoro.get_voices())
INFLIGHT = {}  # request id -> start time, for the watchdog
STUCK_AFTER = float(os.environ.get("STUCK_AFTER", "150"))
LOCK = threading.BoundedSemaphore(int(os.environ.get("PARALLEL", "2")))  # 2 at once is ~20% faster than 1 on the server


def lang_for(voice: str) -> str:
    return "en-gb" if voice.startswith("b") else "en-us"


class H(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        sys.stderr.write("%s\n" % (fmt % args))

    def _json(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/health":
            oldest = max((time.time() - t for t in list(INFLIGHT.values())), default=0)
            return self._json(200, {"status": "healthy", "busy": len(INFLIGHT), "oldest_seconds": round(oldest, 1)})
        if self.path == "/v1/audio/voices":
            return self._json(200, {"voices": VOICES})
        self._json(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/v1/audio/speech":
            return self._json(404, {"error": "not found"})
        try:
            n = int(self.headers.get("content-length", "0"))
            if n > 200_000:
                return self._json(413, {"error": "too large"})
            req = json.loads(self.rfile.read(n) or b"{}")
            text = str(req.get("input", "")).strip()
            voice = str(req.get("voice", "af_heart"))
            speed = float(req.get("speed", 1) or 1)
            if not text:
                return self._json(400, {"error": "input is empty"})
            if voice not in VOICES:
                return self._json(400, {"error": f"unknown voice {voice}"})
            with LOCK:
                rid = object()
                INFLIGHT[rid] = time.time()
                try:
                    audio, sr = kokoro.create(text, voice=voice, speed=max(0.5, min(speed, 2.0)), lang=lang_for(voice))
                finally:
                    INFLIGHT.pop(rid, None)
            pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes()
            self.send_response(200)
            self.send_header("content-type", "audio/pcm")
            self.send_header("x-sample-rate", str(sr))
            self.send_header("content-length", str(len(pcm)))
            self.end_headers()
            self.wfile.write(pcm)
        except Exception as e:  # keep serving
            self._json(500, {"error": str(e)[:300]})


def watchdog():
    # A model call can't be cancelled from Python. If one hangs, exit; launchd (KeepAlive) starts a fresh server
    # and the app retries the sentence.
    while True:
        time.sleep(10)
        oldest = max((time.time() - t for t in list(INFLIGHT.values())), default=0)
        if oldest > STUCK_AFTER:
            print(f"watchdog: a request has run {oldest:.0f}s, restarting", flush=True)
            os._exit(1)


if __name__ == "__main__":
    threading.Thread(target=watchdog, daemon=True).start()
    print(f"kokoro voice server on {HOST}:{PORT}, {len(VOICES)} voices", flush=True)
    ThreadingHTTPServer((HOST, PORT), H).serve_forever()
