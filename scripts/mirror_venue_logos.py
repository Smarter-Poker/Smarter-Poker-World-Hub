#!/usr/bin/env python3
"""Mirror reviewed venue logos into this project's venue-logos bucket.

Why (2026-12-01): 74 PokerAtlas rooms were listed that day and 96 more listed
rooms had no mirrored logo, so their cards, venue pages and plates showed a
monogram. Nothing produced a logo when a room was added: the plate builder
(scripts/build_venue_logo_plates.py) only reads logos already in our storage.

The source of every logo is recorded in data/venue-logo-sources.json: the
venue's own website or its PokerAtlas listing image, each checked by eye
before it is listed there. A mark that is not clearly the venue's is never
listed; the room goes in data/venue-logo-gaps.json with the reason instead,
and keeps its monogram. __tests__/every-listed-room-has-a-logo-plate.test.mjs
fails the build when a listed room is in neither.

Each logo is normalised to PNG (SVG rasterised at 1600px wide with
rsvg-convert, the first frame of anything animated, an optional uniform outer
frame trimmed when the entry says trim_frame) and uploaded as
venue-logos/<id>-<sha8>.png. The name carries the content hash, so a replaced
logo never serves a cached copy of the old one (several of these ids once
mirrored a wrong file under venue-logos/<id>.png).

The script prints the public URL per id. Set poker_venues.logo_url to them in
a pnm_ migration, refresh the directory snapshot, then build the plates:

    SUPABASE_SERVICE_ROLE_KEY=... python3 scripts/mirror_venue_logos.py [--only 3618,3629]
    python3 scripts/build_venue_logo_plates.py --only 3618,3629

Fetching uses the repo's Scrapling fetcher (PokerAtlas refuses plain clients)
when it is installed, otherwise urllib.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import urllib.request

from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "data" / "venue-logo-sources.json"
PROJECT = "https://kuklfnapbkmacvwxktbh.supabase.co"
BUCKET = "venue-logos"
PUBLIC = f"{PROJECT}/storage/v1/object/public/{BUCKET}/"


def fetch(url: str) -> bytes:
    try:
        from scrapling.fetchers import Fetcher  # type: ignore
        page = Fetcher.get(url, stealthy_headers=True, timeout=30)
        if page.status != 200:
            raise RuntimeError(f"HTTP {page.status} for {url}")
        body = page.body
        return body if isinstance(body, bytes) else str(body).encode()
    except ImportError:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.read()


def normalise(data: bytes, trim_frame: bool) -> bytes:
    if b"<svg" in data[:4096]:
        data = subprocess.run(["rsvg-convert", "-w", "1600", "--keep-aspect-ratio"],
                              input=data, capture_output=True, check=True).stdout
    im = Image.open(io.BytesIO(data))
    im.seek(0)
    im = im.convert("RGBA")
    if trim_frame:
        # Remove a uniform outer frame (the corner colour) around the artwork.
        corner = im.getpixel((0, 0))
        bg = Image.new("RGBA", im.size, corner)
        delta = ImageChops.difference(im.convert("RGB"), bg.convert("RGB")).convert("L")
        bbox = delta.point(lambda v: 255 if v > 24 else 0).getbbox()
        if bbox:
            im = im.crop(bbox)
    out = io.BytesIO()
    im.save(out, "PNG", optimize=True)
    return out.getvalue()


def upload(name: str, png: bytes, key: str) -> None:
    req = urllib.request.Request(
        f"{PROJECT}/storage/v1/object/{BUCKET}/{name}", data=png, method="POST",
        headers={"Authorization": f"Bearer {key}", "Content-Type": "image/png", "x-upsert": "true"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        if resp.status not in (200, 201):
            raise RuntimeError(f"upload {name}: HTTP {resp.status}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--only", default="", help="comma-separated venue ids")
    args = parser.parse_args()
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not key:
        print("SUPABASE_SERVICE_ROLE_KEY is required", file=sys.stderr)
        return 2
    sources = json.loads(SOURCES.read_text())
    only = {x for x in re.split(r"[,\s]+", args.only) if x}
    failed = 0
    for vid, entry in sorted(sources.items(), key=lambda kv: int(kv[0])):
        if only and vid not in only:
            continue
        try:
            png = normalise(fetch(entry["source_url"]), bool(entry.get("trim_frame")))
            name = f"{vid}-{hashlib.sha256(png).hexdigest()[:8]}.png"
            upload(name, png, key)
            with urllib.request.urlopen(PUBLIC + name, timeout=30) as resp:
                if resp.read() != png:
                    raise RuntimeError("public copy differs from the upload")
            print(f"{vid}\t{PUBLIC + name}")
        except Exception as exc:  # report every failure, never stop the batch
            failed += 1
            print(f"{vid}\tFAILED {str(exc)[:120]}", file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
