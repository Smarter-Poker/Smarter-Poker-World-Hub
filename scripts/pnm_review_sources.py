"""Source-linked private review only. No inferred coordinates, opening times or event rows."""
import hashlib
import json
import os
import re
from datetime import datetime, timezone
from html import unescape

# Catalog ID, current name/city/state and matched source name/city/URL.
# Never apply a decision to a moved, renamed or different branch.
REVIEWED_ROOMS = (
    (3662, 'The OG Clubhouse Social Club', 'Oak Grove', 'KY', 'The OG Clubhouse', 'Oak Grove', 'https://chipguide.themogh.org/cg_chip2.php?id=KYOGOC'),
    (1947, 'Ebro Poker Room', 'Ebro', 'FL', 'Ebro Greyhound Park (Shuffles Card Room)', 'Ebro', 'https://chipguide.themogh.org/cg_chip2.php?id=FLEBSH'),
    (1827, 'bestbet Jacksonville', 'Jacksonville', 'FL', 'bestbet', 'Jacksonville', 'https://chipguide.themogh.org/cg_chip2.php?id=FLJABE'),
    (3355, 'bestbet Orange Park', 'Orange Park', 'FL', 'bestbet', 'Orange Park', 'https://chipguide.themogh.org/cg_chip2.php?id=FLOPBE'),
    (2891, 'Card House Port St. Lucie', 'Port St. Lucie', 'FL', 'Card House', 'Port St. Lucie', 'https://chipguide.themogh.org/cg_chip2.php?id=FLPSCH'),
    (1952, 'bestbet St. Augustine', 'St. Augustine', 'FL', 'bestbet', 'St Augustine', 'https://chipguide.themogh.org/cg_chip2.php?id=FLSABE'),
    (2468, 'Del Lago Resort', 'Waterloo', 'NY', 'del Lago Resort & Casino', 'Waterloo', 'https://www.pokeratlas.com/poker-room/del-lago-waterloo'),
    (3477, 'Spades Social', 'West Chester', 'OH', 'Spades Social Club', 'Cincinnati', 'https://chipguide.themogh.org/cg_chip2.php?id=OHCI15'),
    (3476, 'Ruggles Social Club', 'West Chester', 'OH', 'Ruggles Blue Poker Club', 'West Chester', 'https://chipguide.themogh.org/cg_chip2.php?id=OHWCRB'),
    (2860, '19th Hole Casino', 'Antioch', 'CA', '19th Hole Casino & Lounge', 'Antioch', 'https://chipguide.themogh.org/cg_chip2.php?id=CAAN19'),
    (1928, 'Stones Gambling Hall', 'Citrus Heights', 'CA', 'Stones Gambling Hall - The Saloon Room', 'Citrus Heights', 'https://chipguide.themogh.org/cg_chip2.php?id=CACHSG'),
    (1928, 'Stones Gambling Hall', 'Citrus Heights', 'CA', 'Stones Gambling Hall - The Tavern Room', 'Citrus Heights', 'https://chipguide.themogh.org/cg_chip2.php?id=CACHS1'),
    (3349, 'Commerce Casino', 'Commerce', 'CA', 'Commerce Casino & Hotel', 'Commerce', 'https://chipguide.themogh.org/cg_chip2.php?id=CACOCO'),
    (3415, 'Crystal Park Casino', 'Compton', 'CA', 'Crystal Casino', 'Compton', 'https://chipguide.themogh.org/cg_chip2.php?id=CACOCP'),
    (2872, 'El Dorado Hills Casino', 'El Dorado Hills', 'CA', 'EDH Casino', 'El Dorado Hills', 'https://chipguide.themogh.org/cg_chip2.php?id=CAEDED'),
    (2876, "Larry Flynt's Lucky Lady Casino", 'Gardena', 'CA', 'Lucky Lady Casino', 'Gardena', 'https://chipguide.themogh.org/cg_chip2.php?id=CAGALL'),
    (2887, 'Towers Casino', 'Grass Valley', 'CA', 'Towers Casino & Card Room', 'Grass Valley', 'https://chipguide.themogh.org/cg_chip2.php?id=CAGVTC'),
    (2881, 'Palace Poker Casino', 'Hayward', 'CA', 'The Palace Card Club', 'Hayward', 'https://chipguide.themogh.org/cg_chip2.php?id=CAHAPC'),
    (3621, 'Casino Monterey - The Marina Club', 'Marina', 'CA', 'Marina Club', 'Marina', 'https://chipguide.themogh.org/cg_chip2.php?id=CAMAMC'),
    (2862, 'Ace & Vine', 'Napa', 'CA', 'Ace & Vine Cardroom', 'Napa', 'https://chipguide.themogh.org/cg_chip2.php?id=CANAA'),
    (2878, "Ocean's 11 Casino", 'Oceanside', 'CA', "Ocean's Eleven Casino", 'Oceanside', 'https://chipguide.themogh.org/cg_chip2.php?id=CAOCOE'),
    (3617, "Artichoke Joe's Casino", 'San Bruno', 'CA', "Artichoke Joe's", 'San Bruno', 'https://chipguide.themogh.org/cg_chip2.php?id=CASBAJ'),
    (2879, 'Oceanview Casino', 'Santa Cruz', 'CA', 'Oceanview Poker Room', 'Santa Cruz', 'https://chipguide.themogh.org/cg_chip2.php?id=CASCOP'),
    (1919, 'Spades Poker House Baytown', 'Baytown', 'TX', 'Spades Poker House', 'Baytown', 'https://chipguide.themogh.org/cg_chip2.php?id=TXBASP'),
    (2943, 'The Royal Card Club', 'Brownwood', 'TX', 'The Royal Card Club (Brownwood)', 'Brownwood', 'https://chipguide.themogh.org/cg_chip2.php?id=TXBRRC'),
    (2923, 'Lucky Lodge Card House', 'Bryan', 'TX', 'The Lucky Lodge Card House', 'Bryan', 'https://chipguide.themogh.org/cg_chip2.php?id=TXBRLL'),
    (1911, 'Lone Star Social', 'Cedar Park', 'TX', 'Lone Star Social Club', 'Cedar Park', 'https://chipguide.themogh.org/cg_chip2.php?id=TXCPLS'),
    (3088, 'Jokers of Aggieland Poker Club', 'College Station', 'TX', 'Jokers of Aggieland', 'College Station', 'https://chipguide.themogh.org/cg_chip2.php?id=TXCSJO'),
    (2907, 'Bluefelt El Paso Card Club', 'El Paso', 'TX', 'Bluefelt Card Club', 'El Paso', 'https://chipguide.themogh.org/cg_chip2.php?id=TXXXAT'),
    (2936, 'The Club EPTX', 'El Paso', 'TX', 'Club EPTX', 'El Paso', 'https://chipguide.themogh.org/cg_chip2.php?id=TXXXA2'),
    (2439, 'Palace Poker Grand Prairie', 'Grand Prairie', 'TX', 'Palace Poker', 'Grand Prairie', 'https://www.pokeratlas.com/poker-room/palace-poker-grand-prairie'),
    (1921, 'TCH Social Las Colinas', 'Irving', 'TX', 'Texas Card House - Las Colinas', 'Irving', 'https://chipguide.themogh.org/cg_chip2.php?id=TXIRTC'),
    (3626, 'Elite Poker Lounge Mcallen', 'Mcallen', 'TX', 'Elite Poker Lounge', 'McAllen', 'https://chipguide.themogh.org/cg_chip2.php?id=TXHOE1'),
    (1828, 'Lodge Poker Club', 'Round Rock', 'TX', 'The Lodge Poker Club', 'Round Rock', 'https://chipguide.themogh.org/cg_chip2.php?id=TXRRLP'),
    (2433, 'Lodge Card Club San Antonio', 'San Antonio', 'TX', 'Lodge Card Club', 'San Antonio', 'https://chipguide.themogh.org/cg_chip2.php?id=TXSALC'),
    (2944, 'The Royal Card House of San Antonio', 'San Antonio', 'TX', 'The Royal Card House', 'San Antonio', 'https://chipguide.themogh.org/cg_chip2.php?id=TXSATR'),
    (1923, 'Texas Card House Spring', 'Spring', 'TX', 'Texas Card House - North Houston', 'Spring', 'https://chipguide.themogh.org/cg_chip2.php?id=TXSPTC'),
)

def reviewed_keys(rooms, normalize):
    by_id = {str(r.get("id")): r for r in rooms}
    keys = set()
    for vid, name, city, state, source, town, url in REVIEWED_ROOMS:
        room = by_id.get(str(vid), {})
        if (room.get("name"), room.get("city"), room.get("state")) == (name, city, state):
            keys.add((url, normalize(source), normalize(town), normalize(state)))
    return keys


# These publishers do not supply a permanent, single-room calendar. Changes
# require reviewing the date, eligibility and host, not just the organizer.
CALENDARS = {
    2810: ("https://pokersoup.com/league/show/980", "OP Social Club", "Lafayette"),
    2811: ("https://www.queensclubinc.org/all-in-tournament", "Queens Club", "Raleigh"),
    2812: ("https://kontenderspoker.com/upcoming-events/?region_id=154", "Kontenders", "Cary"),
    2825: ("https://www.highstaxpoker.net/events/nc", "High Stax", "NC"),
    2827: ("https://monroeboatclub.org/MBC-A-Charity-Poker", "MBC-A", "poker"),
    2829: ("https://www.evloscharitypoker.com/", "Evlos", "Poker"),
}


def inspect_calendar(session, venue_id):
    url, name, area = CALENDARS[venue_id]
    r = session.fetch(url, google_search=False, timeout=10000, wait_until="domcontentloaded")
    if r.status != 200 or r.url != url or not 0 < len(r.body) <= 4000000:
        return None
    html = r.body.decode("utf-8")
    visible = re.sub(r"<(script|style)\b[^>]*>.*?</\1>", " ", html, flags=re.I | re.S)
    text = " ".join(unescape(re.sub("<[^>]+>", " ", visible)).split())
    if not all(token.casefold() in text.casefold() for token in (name, area)):
        return None
    return hashlib.sha256(text.encode()).hexdigest()


def monitor_calendars(session, directory):
    if directory.is_symlink():
        raise ValueError("unsafe review directory")
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = directory / "calendar-review.json"
    if path.is_symlink():
        raise ValueError("unsafe review path")
    previous = json.loads(path.read_text()) if path.is_file() else {}
    checks = {}
    for vid, (url, _, _) in CALENDARS.items():
        prior = previous.get(str(vid), {})
        if prior.get("url") != url:
            prior = {}
        try:
            digest = inspect_calendar(session, vid)
        except Exception:
            digest = None
        now = datetime.now(timezone.utc).isoformat()
        old = prior.get("last_hash")
        checks[str(vid)] = {
            "url": url, "last_attempt": now, "read": bool(digest),
            "last_success": now if digest else prior.get("last_success"),
            "last_hash": digest or old,
            "changed_at": now if digest and digest != old else prior.get("changed_at"),
        }
    tmp = path.with_suffix(".tmp")
    if tmp.is_symlink():
        raise ValueError("unsafe review path")
    tmp.write_text(json.dumps(checks, indent=2))
    tmp.chmod(0o600)
    os.replace(tmp, path)
    return {"read": sum(c["read"] for c in checks.values()), "unavailable": [
        key for key, c in checks.items() if not c["read"]]}
