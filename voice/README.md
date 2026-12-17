# Voice server (Kokoro)

The shelf's Listen mode sends each sentence to Kokoro, a free open-weight voice model.
It runs natively on the server, not in Docker (onnxruntime on the Intel CPU is about 25x faster outside the OrbStack VM).

- `server.py`: small OpenAI-style speech server on `127.0.0.1:8881`. Containers reach it as `host.docker.internal:8881`.
- `com.alialfredji.personal-server.kokoro.plist`: the launchd agent that keeps it running.
- Models and the Python venv live in `~/dev/personal-server/data/kokoro-native/` on the server.

Speed on the server: about 1.5 to 1.8x faster than listening. A 14 min digest takes about 8 min to make; playback starts after the first sentence.

Moved here from listen-lab. Until listen-lab is retired, the launchd agent still points at
`apps/listen-lab/voice/server.py`; point it at `apps/reading-shelf/voice/server.py` when listen-lab goes.
