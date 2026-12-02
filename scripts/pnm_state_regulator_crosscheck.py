#!/usr/bin/env python3
"""On-demand Poker Near Me state gaming regulator cross-check.

Compares listed rooms in the Poker Near Me directory snapshot against official
state regulator registries (currently California CGCC ActiveGEGE and California
DOJ/OAG Bureau of Gambling Control cardroomlist, with deterministic parsers and
normalized venue matching) to surface licensed cardrooms whose regulator status
is "Not Operating", "Closed", or "No Gaming Activities".

Read-only by design: prints structured findings and never mutates the database,
never runs on a schedule, and never writes credentials.
"""

from __future__ import annotations

import argparse
import html as html_lib
import json
import re
import ssl
import sys
import urllib.request
from pathlib import Path
from typing import Iterable

CGCC_ACTIVE_GEGE_URL = "https://www.cgcc.ca.gov/?pageID=ActiveGEGE"
CA_OAG_CARDROOMLIST_URL = "https://oag.ca.gov/gambling/cardroomlist"
DEFAULT_SNAPSHOT_PATH = (
    Path(__file__).resolve().parent.parent / "data" / "poker-venue-directory-snapshot.json"
)
USER_AGENT = "SmarterPoker-RegulatorCrossCheck/1.0 (+https://smarter.poker)"

_NOISE_WORDS = frozenset({
    "the", "and", "at", "of", "in", "on", "card", "cardroom", "cardrooms",
    "casino", "club", "lounge", "poker", "room", "resort", "hotel", "spa",
    "bar", "grill", "cafe", "saloon", "inc", "llc", "corp",
})


def normalize_room_name(name: str) -> str:
    """Normalize a venue name to lowercase alphanumeric space-separated tokens."""
    cleaned = html_lib.unescape(str(name or "")).lower()
    cleaned = cleaned.replace("&", " and ").replace("'", "").replace("\u2019", "")
    return re.sub(r"[^a-z0-9]+", " ", cleaned).strip()


def distinctive_tokens(name: str) -> set[str]:
    """Tokens that identify a specific room beyond generic gambling nouns."""
    return {
        tok for tok in normalize_room_name(name).split()
        if len(tok) >= 2 and tok not in _NOISE_WORDS
    }


def is_regulator_non_operating(status_text: str) -> bool:
    """True when an official regulator status explicitly says not operating."""
    s = str(status_text or "").strip().lower()
    if not s:
        return False
    return any(marker in s for marker in (
        "not operating",
        "no gaming activities",
        "closed",
        "revoked",
        "surrendered",
        "expired",
        "suspended",
    ))


def parse_cgcc_active_gege_html(page_html: str) -> list[dict]:
    """Parse the California Gambling Control Commission ActiveGEGE HTML table."""
    rows: list[dict] = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", str(page_html or ""), re.I | re.S):
        tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.I | re.S)
        if len(tds) < 6:
            continue
        cells = [
            html_lib.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", cell))).strip()
            for cell in tds[:6]
        ]
        lic, name, status, tables, exp, address = cells
        if not name or lic.lower() == "license number":
            continue
        rows.append({
            "regulator": "CA_CGCC",
            "state": "CA",
            "license_number": lic,
            "name": name,
            "status": status,
            "tables": tables,
            "expiration_date": exp,
            "address": address,
            "operating": not is_regulator_non_operating(status),
        })
    return rows


def parse_ca_oag_cardroomlist_html(page_html: str) -> list[dict]:
    """Parse the California DOJ/OAG Bureau of Gambling Control cardroom table."""
    rows: list[dict] = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", str(page_html or ""), re.I | re.S):
        tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.I | re.S)
        if len(tds) < 4:
            continue
        cells = [
            html_lib.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", cell))).strip()
            for cell in tds[:5]
        ]
        name = cells[0]
        if not name or name.lower() == "card rooms":
            continue
        activity = cells[2] if len(cells) >= 3 else ""
        county = cells[3] if len(cells) >= 4 else ""
        region = cells[4] if len(cells) >= 5 else ""
        rows.append({
            "regulator": "CA_OAG",
            "state": "CA",
            "name": name,
            "status": activity,
            "county": county,
            "region": region,
            "operating": not is_regulator_non_operating(activity),
        })
    return rows


def match_venue_to_regulator(venue: dict, regulator_rows: Iterable[dict]) -> dict | None:
    """Find the best exact or distinctive-token match in the same state.

    When multiple licenses exist for the same venue (for example, an old
    non-operating license alongside a newer active license after an ownership
    transfer), prefer an operating license over a historical non-operating row.
    """
    v_state = str(venue.get("state") or "").upper()
    v_norm = normalize_room_name(venue.get("name") or "")
    v_tokens = distinctive_tokens(venue.get("name") or "")
    if not v_norm:
        return None
    best = None
    best_key = (-1, -1)
    for row in regulator_rows:
        if v_state and str(row.get("state") or "").upper() != v_state:
            continue
        r_norm = normalize_room_name(row.get("name") or "")
        if not r_norm:
            continue
        score = 0
        if v_norm == r_norm:
            score = 1000
        else:
            r_tokens = distinctive_tokens(row.get("name") or "")
            if v_tokens and r_tokens:
                if v_tokens == r_tokens:
                    score = len(v_tokens) * 10 + 5
                else:
                    overlap = v_tokens & r_tokens
                    # Require at least two distinctive tokens for a subset match so
                    # a single-word room like "The River Card Room" never matches
                    # "Bear River Casino" or "Win-River Casino".
                    if len(overlap) >= 2 and (overlap == v_tokens or overlap == r_tokens):
                        score = len(overlap) * 10
        if score <= 0:
            continue
        candidate_key = (score, 1 if row.get("operating") else 0)
        if candidate_key > best_key:
            best_key = candidate_key
            best = row
    return best


def audit_venues_against_regulator(
    venues: list[dict],
    regulator_rows: list[dict],
    state: str,
    regulator: str | None = None,
) -> dict:
    """Cross-check listed venues in ``state`` against parsed regulator rows."""
    state_code = str(state or "").upper()
    resolved_regulator = regulator or (
        regulator_rows[0].get("regulator") if regulator_rows else "UNKNOWN"
    )
    scoped = [v for v in venues if str(v.get("state") or "").upper() == state_code]
    operating_matches: list[dict] = []
    flagged_non_operating: list[dict] = []
    unmatched: list[dict] = []

    for venue in scoped:
        match = match_venue_to_regulator(venue, regulator_rows)
        if not match:
            unmatched.append({
                "id": venue.get("id"),
                "name": venue.get("name"),
                "city": venue.get("city"),
                "venue_type": venue.get("venue_type"),
            })
            continue
        entry = {
            "id": venue.get("id"),
            "name": venue.get("name"),
            "city": venue.get("city"),
            "regulator": match.get("regulator") or resolved_regulator,
            "regulator_name": match.get("name"),
            "regulator_status": match.get("status"),
            "license_number": match.get("license_number"),
        }
        if match.get("operating"):
            operating_matches.append(entry)
        else:
            flagged_non_operating.append(entry)

    return {
        "regulator": resolved_regulator,
        "state": state_code,
        "listed_rooms": len(scoped),
        "regulator_records": len(regulator_rows),
        "operating_matches": len(operating_matches),
        "flagged_non_operating": flagged_non_operating,
        "unmatched_count": len(unmatched),
        "unmatched": unmatched,
    }


MAX_FETCH_BYTES = 5_000_000


def fetch_html(url: str, timeout: int = 20) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    ctx = ssl.create_default_context()
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
        raw = resp.read(MAX_FETCH_BYTES + 1)
        if len(raw) > MAX_FETCH_BYTES:
            raise RuntimeError(f"Regulator response exceeded {MAX_FETCH_BYTES} bytes: {url}")
        return raw.decode("utf-8", "ignore")


def load_snapshot_venues(path: Path = DEFAULT_SNAPSHOT_PATH) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    if isinstance(data, dict):
        return list(data.get("venues") or data.get("data") or [])
    if isinstance(data, list):
        return data
    return []


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Read-only cross-check of Poker Near Me rooms against official state gaming regulators.",
    )
    parser.add_argument(
        "--snapshot",
        type=Path,
        default=DEFAULT_SNAPSHOT_PATH,
        help="Path to poker-venue-directory-snapshot.json",
    )
    parser.add_argument("--json", action="store_true", help="Emit machine-readable JSON")
    args = parser.parse_args(argv)

    venues = load_snapshot_venues(args.snapshot)
    cgcc_rows = parse_cgcc_active_gege_html(fetch_html(CGCC_ACTIVE_GEGE_URL))
    oag_rows = parse_ca_oag_cardroomlist_html(fetch_html(CA_OAG_CARDROOMLIST_URL))

    report = {
        "snapshot": str(args.snapshot),
        "total_snapshot_venues": len(venues),
        "checks": [
            audit_venues_against_regulator(venues, cgcc_rows, "CA", regulator="CA_CGCC"),
            audit_venues_against_regulator(venues, oag_rows, "CA", regulator="CA_OAG"),
        ],
    }

    empty_checks = [c["regulator"] for c in report["checks"] if c["regulator_records"] == 0]
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        for check in report["checks"]:
            reg = check["regulator"]
            print(
                f"[{check['state']} / {reg}] listed={check['listed_rooms']} "
                f"regulator_rows={check['regulator_records']} "
                f"operating={check['operating_matches']} "
                f"flagged_non_operating={len(check['flagged_non_operating'])} "
                f"unmatched={check['unmatched_count']}"
            )
            for item in check["flagged_non_operating"]:
                print(
                    f"  FLAGGED: id={item['id']} {item['name']} ({item['city']}) -> "
                    f"{item['regulator_name']} [{item['regulator_status']}]"
                )
        if empty_checks:
            print(f"ERROR: Regulator parser returned 0 records for: {', '.join(empty_checks)}", file=sys.stderr)
    if empty_checks:
        return 2
    return 1 if any(c["flagged_non_operating"] for c in report["checks"]) else 0


if __name__ == "__main__":
    sys.exit(main())
