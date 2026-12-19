#!/usr/bin/env python3
"""Build the static-only zip for TIH's upload-only model.

The result (dist/property-party-tih.zip) is what gets uploaded as a hosted
app at internethub.co/app/property-party/ — index.html at the zip root,
no server code. server.py, tests, workflows, and this script stay in the
repo only. Normally CI builds this and pushes it to TIH's deploy API on a
v* tag (.github/workflows/release.yml); a manual upload of the same zip
works too. On TIH the game talks to the platform's generic party relay
at /api/party (see relay.js); locally server.py emulates that relay.
"""
import os
import zipfile

ROOT = os.path.dirname(os.path.abspath(__file__))
STATIC_FILES = [
    "index.html", "play.html", "style.css",
    "boards.js", "game-logic.js", "board.js", "relay.js", "host.js", "player.js",
    "vendor/qrcode.js", "vendor/qrcode-LICENSE.txt",
    "README.md",
]

if __name__ == "__main__":
    out_dir = os.path.join(ROOT, "dist")
    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, "property-party-tih.zip")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for rel in STATIC_FILES:
            path = os.path.join(ROOT, rel)
            if not os.path.isfile(path):
                raise SystemExit(f"missing static file: {rel}")
            z.write(path, rel)
    print(f"wrote {out} ({os.path.getsize(out)} bytes, {len(STATIC_FILES)} files)")
    print("Upload this zip as the hosted app build on TIH (/app/property-party/),")
    print("or tag a release and let CI push it via the deploy-token API.")
