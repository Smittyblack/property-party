#!/usr/bin/env python3
"""Property Party — local dev server + dumb room relay (stdlib only).

Local stand-in for TIH's generic party relay (built in TIH dev; live
only once Chris promotes it). Same contract, mounted at /api instead of
TIH's /api/party, so local couch play exercises the real rules:

  POST /api/rooms                        {"app_slug": "property-party"}
       -> {"room": "ABCD", "host_secret": "...",
           "app_slug": "property-party", "join_url": "/join/?room=ABCD"}
  GET  /api/rooms/<code>/events?client=<id>&role=host|player   (SSE)
       role=host also requires &host_secret=<secret> (EventSource
       cannot set headers).
  POST /api/rooms/<code>/messages        {from, to, type, ...}
       to = "host" | "all" | <client id>. Host-originated messages
       (from == "host", or to == "all"/<client id>) require the
       X-Party-Host-Secret header; player messages must be
       from == <client token> and to == "host".
  GET  /api/health                       -> {"ok": true, "lanIp": ...}
       (lanIp lets a localhost host page build a phone-reachable QR.)
  GET  /join/?room=<code>                -> redirect to play.html,
       mirroring TIH's generic join page.

Caps mirror TIH: 128 KB per message, max 16 clients per room, rooms
expire after 2 h idle with nobody connected. (TIH additionally rate
limits; a LAN couch server doesn't need to.) NO game logic here — the
host browser is authoritative.

Run:  python3 server.py [port]     (default 8123)
Then open http://localhost:8123/ on the TV/laptop and scan the QR code
with phones on the same Wi-Fi. LAN only — do not expose to the internet.
This file is dev-only and is excluded from the TIH upload zip.
"""
import json
import mimetypes
import os
import queue
import random
import re
import secrets
import socket
import string
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote, quote

ROOT = os.path.dirname(os.path.abspath(__file__))
ROOMS = {}
LOCK = threading.Lock()
CODE_ALPHABET = "".join(c for c in string.ascii_uppercase if c not in "IO")  # no I/O confusion
MAX_MESSAGE_BYTES = 128 * 1024
MAX_CLIENTS_PER_ROOM = 16
ROOM_IDLE_EXPIRY_SECONDS = 2 * 60 * 60
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")


def prune_idle_rooms():
    """Drop rooms idle past expiry with nobody connected. Caller holds LOCK."""
    cutoff = time.time() - ROOM_IDLE_EXPIRY_SECONDS
    for code in [c for c, r in ROOMS.items()
                 if not r["clients"] and r["last_activity"] < cutoff]:
        del ROOMS[code]


def new_room(app_slug):
    with LOCK:
        prune_idle_rooms()
        for _ in range(100):
            code = "".join(random.choice(CODE_ALPHABET) for _ in range(4))
            if code not in ROOMS:
                ROOMS[code] = {
                    "clients": {},
                    "host_secret": secrets.token_urlsafe(32),
                    "app_slug": app_slug,
                    "last_activity": time.time(),
                }
                return code
    raise RuntimeError("could not allocate a room code")


def get_room(code):
    with LOCK:
        prune_idle_rooms()
        return ROOMS.get(code)


def secret_ok(room, presented):
    return bool(presented) and secrets.compare_digest(
        str(presented), room["host_secret"])


def relay(code, msg):
    """Forward msg to its recipients. Returns how many clients got it."""
    with LOCK:
        room = ROOMS.get(code)
        if not room:
            return 0
        room["last_activity"] = time.time()
        clients = dict(room["clients"])
    to = msg.get("to", "all")
    sender = msg.get("from")
    delivered = 0
    for client_id, client in clients.items():
        if to == "all" and client_id == sender:
            continue
        if to == "host" and client["role"] != "host":
            continue
        if to not in ("all", "host") and client_id != to:
            continue
        client["queue"].put(msg)
        delivered += 1
    return delivered


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):  # keep the console clean
        pass

    def _json(self, obj, status=200):
        body = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length > MAX_MESSAGE_BYTES:
            # Don't read an oversized body into memory; close instead of
            # trying to keep this connection in sync.
            self.close_connection = True
            return self._json({"error": "message too large"}, 413)
        raw = self.rfile.read(length) if length else b""

        if path == "/api/rooms":
            app_slug = "property-party"
            if raw:
                try:
                    payload = json.loads(raw)
                except json.JSONDecodeError:
                    return self._json({"error": "bad json"}, 400)
                if not isinstance(payload, dict):
                    return self._json({"error": "bad json"}, 400)
                app_slug = payload.get("app_slug") or app_slug
                if not isinstance(app_slug, str) or not SLUG_RE.match(app_slug):
                    return self._json({"error": "bad app_slug"}, 400)
            code = new_room(app_slug)
            return self._json({
                "room": code,
                "host_secret": ROOMS[code]["host_secret"],
                "app_slug": app_slug,
                "join_url": f"/join/?room={code}",
            })

        parts = path.strip("/").split("/")
        if len(parts) == 4 and parts[:2] == ["api", "rooms"] and parts[3] == "messages":
            code = parts[2].upper()
            room = get_room(code)
            if not room:
                return self._json({"error": "no such room"}, 404)
            try:
                msg = json.loads(raw or b"{}")
            except json.JSONDecodeError:
                return self._json({"error": "bad json"}, 400)
            if not isinstance(msg, dict):
                return self._json({"error": "bad json"}, 400)
            sender, to = msg.get("from"), msg.get("to")
            if not isinstance(sender, str) or not sender \
                    or not isinstance(to, str) or not to:
                return self._json({"error": "from and to are required"}, 400)
            host_originated = sender == "host" or to != "host"
            if host_originated:
                if not secret_ok(room, self.headers.get("X-Party-Host-Secret")):
                    return self._json({"error": "host secret required"}, 403)
            else:
                # Player message: from is the player's own client token,
                # addressed to the host only.
                if sender in ("host", "all") or \
                        ("token" in msg and msg["token"] != sender):
                    return self._json({"error": "bad player message"}, 403)
            return self._json({"delivered": relay(code, msg)})
        return self._json({"error": "not found"}, 404)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        parts = path.strip("/").split("/")
        if len(parts) == 4 and parts[:2] == ["api", "rooms"] and parts[3] == "events":
            return self._events(parts[2].upper(), parse_qs(parsed.query))
        if path == "/api/health":
            with LOCK:
                prune_idle_rooms()
                rooms = len(ROOMS)
            return self._json({"ok": True, "rooms": rooms, "lanIp": lan_ip()})
        if path in ("/join", "/join/"):
            code = (parse_qs(parsed.query).get("room") or [""])[0].upper()
            self.send_response(302)
            self.send_header("Location", "/play.html?room=" + quote(code))
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        return self._static(path)

    def _events(self, code, query):
        room = get_room(code)
        if not room:
            return self._json({"error": "no such room"}, 404)
        client_id = (query.get("client") or ["anon"])[0]
        role = (query.get("role") or ["player"])[0]
        if role not in ("host", "player"):
            return self._json({"error": "bad role"}, 400)
        if role == "host" and not secret_ok(
                room, (query.get("host_secret") or [None])[0]):
            return self._json({"error": "host secret required"}, 403)
        q = queue.Queue()
        with LOCK:
            room = ROOMS.get(code)
            if not room:
                return self._json({"error": "no such room"}, 404)
            if client_id not in room["clients"] \
                    and len(room["clients"]) >= MAX_CLIENTS_PER_ROOM:
                return self._json({"error": "room full"}, 429)
            room["clients"][client_id] = {"queue": q, "role": role}
            room["last_activity"] = time.time()
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "keep-alive")
        self.end_headers()
        try:
            self.wfile.write(b": connected\n\n")
            self.wfile.flush()
            while True:
                try:
                    msg = q.get(timeout=20)
                    self.wfile.write(b"data: " + json.dumps(msg).encode() + b"\n\n")
                except queue.Empty:
                    self.wfile.write(b": ping\n\n")  # heartbeat
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            with LOCK:
                room = ROOMS.get(code)
                if room and room["clients"].get(client_id, {}).get("queue") is q:
                    del room["clients"][client_id]
                    room["last_activity"] = time.time()

    def _static(self, path):
        if path in ("/", ""):
            path = "/index.html"
        full = os.path.normpath(os.path.join(ROOT, unquote(path).lstrip("/")))
        if not full.startswith(ROOT) or not os.path.isfile(full):
            return self._json({"error": "not found"}, 404)
        with open(full, "rb") as f:
            body = f.read()
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)


def lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "127.0.0.1"


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8123
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print("Property Party v0.3 host screen:")
    print(f"  TV / LAN      : http://{lan_ip()}:{port}/   <- open this on the TV or laptop")
    print(f"  this computer : http://localhost:{port}/   (QR auto-corrects to the LAN address)")
    print("Phones scan the QR code on the host screen (same Wi-Fi). Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
