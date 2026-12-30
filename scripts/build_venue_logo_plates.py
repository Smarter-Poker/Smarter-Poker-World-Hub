#!/usr/bin/env python3
"""Build sharp, uniformly framed venue logo plates for Poker Near Me.

Why (owner direction, 2026-11-29: "increase the sizes and quality of the images
for the venues"). Venue logos were drawn bare at their own pixels, at most
96x52 on a card, straight onto the dark console glass. Measured over the 487
mirrored logos: dark-ink logos with transparent backgrounds (Desert Diamond,
Sandia, Pechanga, L'Auberge, Wildhorse, Circa, PGT) disappeared into the
glass, small sources stayed small, and every card framed its logo differently.

Each plate is one 640x400 WebP: the logo trimmed of its own empty margin,
resampled with premultiplied alpha, and set on the background that keeps it
legible.

- Transparent logo, dark ink: a light silver plate.
- Transparent logo, light ink: a dark navy plate.
- Opaque logo with a uniform border: that border colour, edge to edge, so the
  logo's own background simply extends.
- Opaque artwork with no uniform border: the artwork contained on a plate of
  its own average edge colour.

The plates live in public/images/venues/plates/ and are listed in
src/components/poker-near-me/venuePlates.js, which the UI asks before it
renders a plate (a venue without one costs no request and falls back to its
mirrored logo, then its monogram).

Usage:
    python3 scripts/build_venue_logo_plates.py [--venues data/poker-venue-directory-snapshot.json] [--only 1823,1835]

Inputs: the directory snapshot (id and logo_url), which lists exactly the rooms
the site lists. Logos are read from this project's public Supabase storage (the
venue-logos mirror, or a club logo uploaded through Club Commander) or from the
reviewed files committed under public/images/venues/logos/; any other host is
skipped. Re-run after logos change.

The first build (2026-11-29) read data/all-venues.json, a September export.
Rooms listed after it (74 PokerAtlas rooms on 2026-12-01, 3411 Atlantis after
its duplicate was folded in, 1996 with a Club Commander logo) never got a plate
and showed a monogram. The snapshot is refreshed after every pnm_ migration, and
__tests__/every-listed-room-has-a-logo-plate.test.mjs fails the build when a
listed room has neither a plate nor a recorded reason in
data/venue-logo-gaps.json.

Adding a room's logo: mirror the venue's own mark (its website or its PokerAtlas
listing image, checked by eye) with scripts/mirror_venue_logos.py, set
poker_venues.logo_url in a pnm_ migration, refresh the snapshot, then run this
with --only <id>. Retiring a room: run this with --retire <id>.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import io
import json
from pathlib import Path
import re
import statistics
import sys
import urllib.request

from PIL import Image, ImageFilter, ImageStat

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "images" / "venues" / "plates"
MANIFEST = ROOT / "src" / "components" / "poker-near-me" / "venuePlates.js"
HOSTED = "https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/"

# A reviewed logo committed to this site is ours too (2026-12-30).
SITE_LOGOS = "https://smarter.poker/images/venues/logos/"

PLATE_W, PLATE_H = 640, 400
MAX_UPSCALE = 4.0
MIN_SOURCE_SIDE = 64

LIGHT_TOP, LIGHT_BOTTOM = (255, 255, 255), (232, 237, 243)
DARK_TOP, DARK_BOTTOM = (20, 28, 42), (7, 11, 18)

# Mirrored files that are not this venue's logo, or too small to be one.
# Read by eye from contact sheets of all 487 mirrored logos on 2026-11-29.
# The matching poker_venues.logo_url values were cleared the same day so every
# surface shows the venue's monogram instead.
EXCLUDE = {
    1863: "48px favicon fragment",
    1878: "48px Caesars Rewards coin favicon, not the room's logo",
    1930: "GoDaddy site-builder icon",
    2032: "48px Caesars Rewards coin favicon",
    2120: "32px favicon",
    2286: "Texas A&M Corpus Christi Islanders athletics logo",
    2612: "43px fragment",
    2657: "48px icon",
    2672: "48px Caesars Rewards coin favicon",
    2722: "product photo of a Missouri state seal",
    2746: "Sycuan diversity-and-inclusion banner",
    2873: "watermarked stock illustration",
    3002: "PokerAtlas map-pin favicon",
    3088: "32px avatar placeholder",
    3091: "GoDaddy site-builder icon",
    3096: "48px favicon",
    3109: "48px Caesars Rewards coin favicon",
    3122: "64px favicon in a grey disc",
    3123: "48px Caesars Rewards coin favicon",
    3342: "48px unrelated pattern icon",
    3346: "48px PokerGO favicon",
}


def luminance(rgb) -> float:
    r, g, b = (c / 255.0 for c in rgb[:3])
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def gradient(top, bottom) -> Image.Image:
    plate = Image.new("RGB", (PLATE_W, PLATE_H))
    px = plate.load()
    for y in range(PLATE_H):
        t = y / (PLATE_H - 1)
        row = tuple(round(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
        for x in range(PLATE_W):
            px[x, y] = row
    return plate


def first_frame(data: bytes) -> Image.Image:
    im = Image.open(io.BytesIO(data))
    im.seek(0)
    return im.convert("RGBA")


def border_pixels(im: Image.Image) -> list:
    w, h = im.size
    rgb = im.convert("RGB")
    px = rgb.load()
    out = []
    for x in range(w):
        out.append(px[x, 0])
        out.append(px[x, h - 1])
    for y in range(h):
        out.append(px[0, y])
        out.append(px[w - 1, y])
    return out


def resize_premultiplied(im: Image.Image, size) -> Image.Image:
    return im.convert("RGBa").resize(size, Image.LANCZOS).convert("RGBA")


def compose(im: Image.Image):
    """Return (plate RGB image, tone) for one logo."""
    alpha = im.getchannel("A")
    hist = alpha.histogram()
    transparent = sum(hist[:128]) / max(1, im.width * im.height)

    if transparent > 0.03:
        bbox = alpha.point(lambda a: 255 if a > 16 else 0).getbbox()
        if not bbox:
            raise ValueError("empty image")
        logo = im.crop(bbox)
        mask = logo.getchannel("A").point(lambda a: 255 if a > 128 else 0)
        stat = ImageStat.Stat(logo.convert("RGB"), mask)
        ink = luminance(stat.mean) if stat.count[0] else 0.0
        tone = "dark" if ink > 0.6 else "light"
        plate = gradient(DARK_TOP, DARK_BOTTOM) if tone == "dark" else gradient(LIGHT_TOP, LIGHT_BOTTOM)
        box = (PLATE_W * 0.82, PLATE_H * 0.72)
    else:
        edges = border_pixels(im)
        channels = list(zip(*edges))
        median = tuple(int(statistics.median(c)) for c in channels)
        # Uniform when most of the edge is one colour. JPEG noise, a hairline
        # frame or a corner badge must not turn a white-ground logo into
        # "artwork" (that painted a grey band beside it).
        near = sum(1 for p in edges if max(abs(p[i] - median[i]) for i in range(3)) <= 28)
        if near / max(1, len(edges)) >= 0.8:
            diff = Image.new("L", im.size)
            src = im.convert("RGB").load()
            dpx = diff.load()
            for y in range(im.height):
                for x in range(im.width):
                    p = src[x, y]
                    if max(abs(p[i] - median[i]) for i in range(3)) > 24:
                        dpx[x, y] = 255
            bbox = diff.getbbox() or (0, 0, im.width, im.height)
            pad = 2
            bbox = (max(0, bbox[0] - pad), max(0, bbox[1] - pad),
                    min(im.width, bbox[2] + pad), min(im.height, bbox[3] + pad))
            logo = im.crop(bbox)
            plate = Image.new("RGB", (PLATE_W, PLATE_H), median)
            tone = "own"
            box = (PLATE_W * 0.82, PLATE_H * 0.72)
        else:
            avg = tuple(sum(c) / len(c) for c in channels)
            logo = im
            light = luminance(avg) > 0.55
            plate = gradient(LIGHT_TOP, LIGHT_BOTTOM) if light else gradient(DARK_TOP, DARK_BOTTOM)
            tone = "art"
            box = (PLATE_W * 0.9, PLATE_H * 0.84)

    scale = min(box[0] / logo.width, box[1] / logo.height, MAX_UPSCALE)
    size = (max(1, round(logo.width * scale)), max(1, round(logo.height * scale)))
    fitted = resize_premultiplied(logo, size)
    if scale > 1.5:
        fitted = fitted.filter(ImageFilter.UnsharpMask(radius=1.2, percent=70, threshold=2))
    plate.paste(fitted, ((PLATE_W - size[0]) // 2, (PLATE_H - size[1]) // 2), fitted)
    return plate, tone


def build_one(venue: dict):
    vid = int(venue["id"])
    url = str(venue.get("logo_url") or "")
    # EXCLUDE names the wrong file that was mirrored as venue-logos/<id>.png.
    # A reviewed replacement (scripts/mirror_venue_logos.py) has its own
    # content-hashed name, so it is built like any other logo.
    if vid in EXCLUDE and url == f"{HOSTED}venue-logos/{vid}.png":
        return vid, None, "excluded: " + EXCLUDE[vid]
    if not url:
        # A cleared logo takes its plate with it (2026-12-30): --only used to
        # skip such a room and leave a former operator's artwork on the card.
        return vid, None, "no logo recorded"
    local = re.fullmatch(re.escape(SITE_LOGOS) + r"([a-z0-9-]+\.png)", url)
    if not local and not url.startswith(HOSTED):
        return vid, None, "not in this project's public storage or committed logos"
    try:
        if local:
            data = (ROOT / "public" / "images" / "venues" / "logos" / local[1]).read_bytes()
        else:
            with urllib.request.urlopen(url, timeout=30) as resp:
                data = resp.read()
        im = first_frame(data)
        if max(im.size) < MIN_SOURCE_SIDE:
            return vid, None, f"source {im.width}x{im.height} is too small"
        plate, tone = compose(im)
        out = OUT_DIR / f"{vid}.webp"
        plate.save(out, "WEBP", quality=88, method=6)
        return vid, tone, None
    except Exception as exc:  # one bad file never stops the batch
        return vid, None, f"failed: {str(exc)[:80]}"


def write_manifest(tones: dict) -> None:
    lines = [
        "// GENERATED BY scripts/build_venue_logo_plates.py. DO NOT EDIT BY HAND.",
        "//",
        "// Venue ids with a 640x400 logo plate in public/images/venues/plates/,",
        "// and the plate's tone: light (silver plate behind dark ink), dark (navy",
        "// plate behind light ink), own (the logo's own background colour) or art",
        "// (full artwork contained on its edge colour). The UI asks this before it",
        "// renders a plate, so a venue without one costs no request at all.",
        "",
        "const VENUE_PLATE_TONES = {",
    ]
    for vid in sorted(tones):
        lines.append(f"    '{vid}': '{tones[vid]}',")
    lines += [
        "};",
        "",
        "export function hasVenuePlate(id) {",
        "    if (id === null || id === undefined) return false;",
        "    return Object.prototype.hasOwnProperty.call(VENUE_PLATE_TONES, String(id));",
        "}",
        "",
        "export function venuePlateUrl(id) {",
        "    return hasVenuePlate(id) ? `/images/venues/plates/${id}.webp` : '';",
        "}",
        "",
        "export function venuePlateTone(id) {",
        "    return hasVenuePlate(id) ? VENUE_PLATE_TONES[String(id)] : '';",
        "}",
        "",
        "export { VENUE_PLATE_TONES };",
        "",
    ]
    MANIFEST.write_text("\n".join(lines))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--venues", default=str(ROOT / "data" / "poker-venue-directory-snapshot.json"))
    parser.add_argument("--only", default="", help="comma-separated venue ids")
    parser.add_argument("--retire", default="", help="comma-separated ids of retired rooms whose plates go")
    args = parser.parse_args()

    raw = json.loads(Path(args.venues).read_text())
    venues = raw.get("venues", raw) if isinstance(raw, dict) else raw
    venues = [v for v in venues if v.get("id") is not None]
    retire = {int(x) for x in re.split(r"[,\s]+", args.retire) if x}
    if retire:
        # A retired room's page is gone, but its plate still shipped in every
        # build. A listed room's plate is never removed here.
        retire -= {int(v["id"]) for v in venues}
        kept = {int(k): t for k, t in re.findall(r"'(\d+)': '(\w+)'", MANIFEST.read_text())}
        gone = sorted(retire & set(kept))
        for vid in gone:
            (OUT_DIR / f"{vid}.webp").unlink(missing_ok=True)
        write_manifest({k: t for k, t in kept.items() if k not in retire})
        print(f"retired plates: {len(gone)}")
        return 0
    only = {int(x) for x in re.split(r"[,\s]+", args.only) if x}
    if only:
        venues = [v for v in venues if int(v["id"]) in only]
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    tones = {}
    if only:
        # Partial run: keep every plate already listed.
        existing = re.findall(r"'(\d+)': '(\w+)'", MANIFEST.read_text()) if MANIFEST.exists() else []
        tones.update({int(k): v for k, v in existing})
    skipped = []
    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        for vid, tone, why in pool.map(build_one, venues):
            if tone:
                tones[vid] = tone
            else:
                tones.pop(vid, None)
                stale = OUT_DIR / f"{vid}.webp"
                if stale.exists():
                    stale.unlink()
                skipped.append((vid, why))
    write_manifest(tones)
    print(f"plates: {len(tones)}  skipped: {len(skipped)}")
    for vid, why in sorted(skipped):
        print(f"  {vid}: {why}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
