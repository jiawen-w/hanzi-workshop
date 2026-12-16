#!/usr/bin/env python3
"""Static web server + cached Microsoft Neural Edge-TTS proxy for hanzi-study."""

import asyncio
import hashlib
import os
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent
CACHE_DIR = ROOT / ".tts_cache"
CACHE_DIR.mkdir(exist_ok=True)

VOICES = {
    "xiaoxiao": "zh-CN-XiaoxiaoNeural",
    "xiaoyi": "zh-CN-XiaoyiNeural",
    "yunxi": "zh-CN-YunxiNeural",
}


async def synthesize_mp3(text: str, voice_id: str, out_path: Path) -> None:
    communicate = edge_tts.Communicate(text=text, voice=voice_id, rate="-5%")
    await communicate.save(str(out_path))


class HanziTTSHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/tts":
            params = urllib.parse.parse_qs(parsed.query)
            text = (params.get("text", [""])[0] or "").strip()[:160]
            voice_key = (params.get("voice", ["xiaoxiao"])[0] or "xiaoxiao").strip()
            voice_id = VOICES.get(voice_key, VOICES["xiaoxiao"])

            if not text:
                self.send_error(400, "Missing text")
                return

            cache_key = hashlib.sha256(f"{voice_id}:{text}".encode("utf-8")).hexdigest()[:24]
            mp3_path = CACHE_DIR / f"{cache_key}.mp3"

            try:
                if not mp3_path.exists() or mp3_path.stat().st_size == 0:
                    asyncio.run(synthesize_mp3(text, voice_id, mp3_path))
                data = mp3_path.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "audio/mpeg")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "public, max-age=86400")
                self.end_headers()
                self.wfile.write(data)
            except Exception as exc:
                self.send_error(502, f"TTS error: {exc}")
            return

        super().do_GET()

    def log_message(self, format, *args):
        pass


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5178"))
    server = ThreadingHTTPServer(("127.0.0.1", port), HanziTTSHandler)
    print(f"Hanzi Neural TTS Server running at http://127.0.0.1:{port}/", flush=True)
    server.serve_forever()
