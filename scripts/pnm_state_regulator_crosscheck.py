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


def parse_generic_regulator_table_html(
    page_html: str,
    *,
    state: str,
    regulator: str,
    name_col: int = 0,
    status_col: int | None = None,
    license_col: int | None = None,
) -> list[dict]:
    """Generic HTML table parser for state gaming commission active-license rosters."""
    rows: list[dict] = []
    for row_html in re.findall(r"<tr\b[^>]*>(.*?)</tr>", page_html, re.I | re.S):
        cells = [
            re.sub(r"\s+", " ", html_lib.unescape(re.sub(r"<[^>]+>", " ", c))).strip()
            for c in re.findall(r"<td\b[^>]*>(.*?)</td>", row_html, re.I | re.S)
        ]
        if len(cells) <= name_col:
            continue
        name = cells[name_col]
        if not name or name.lower() in {"name", "licensee", "facility", "casino", "cardroom"}:
            continue
        status = (
            cells[status_col]
            if status_col is not None and len(cells) > status_col and cells[status_col]
            else "Active"
        )
        license_no = (
            cells[license_col]
            if license_col is not None and len(cells) > license_col
            else ""
        )
        rows.append(
            {
                "regulator": regulator,
                "state": state.upper(),
                "name": name,
                "license_number": license_no,
                "status": status,
                "operating": not is_regulator_non_operating(status),
            }
        )
    return rows


def parse_csv_regulator_roster(
    csv_text: str,
    *,
    state: str,
    regulator: str,
    name_headers: tuple[str, ...] = ("name", "licensee", "facility", "dba", "business name", "cardroom"),
    status_headers: tuple[str, ...] = ("status", "license status", "operating status"),
    license_headers: tuple[str, ...] = ("license", "license number", "license #", "permit"),
) -> list[dict]:
    """Parse CSV/TSV licensee exports published by state gaming commissions (FL DBPR, NV NGCB, etc.)."""
    import csv as _csv
    import io as _io

    rows: list[dict] = []
    reader = _csv.DictReader(_io.StringIO(csv_text or ""))
    if not reader.fieldnames:
        return rows
    lower_map = {f.strip().lower(): f for f in reader.fieldnames if f}

    def _pick(headers: tuple[str, ...]) -> str | None:
        for h in headers:
            if h in lower_map:
                return lower_map[h]
        for key, orig in lower_map.items():
            if any(h in key for h in headers):
                return orig
        return None

    name_col = _pick(name_headers)
    if not name_col:
        return rows
    status_col = _pick(status_headers)
    lic_col = _pick(license_headers)
    for rec in reader:
        name = re.sub(r"\s+", " ", str(rec.get(name_col) or "")).strip()
        if not name:
            continue
        status = re.sub(r"\s+", " ", str(rec.get(status_col) or "")).strip() if status_col else "Active"
        status = status or "Active"
        license_no = str(rec.get(lic_col) or "").strip() if lic_col else ""
        rows.append(
            {
                "regulator": regulator,
                "state": state.upper(),
                "name": name,
                "license_number": license_no,
                "status": status,
                "operating": not is_regulator_non_operating(status),
            }
        )
    return rows


# Official state gaming commission adapter registry.
# Default live checks run CA_CGCC & CA_OAG (verified live HTML endpoints); additional
# state regulators can be invoked explicitly via --state or --regulator or tested against
# downloaded/CSV rosters via parse_generic_regulator_table_html / parse_csv_regulator_roster.
REGULATOR_ADAPTERS: dict[str, dict] = {
    "CA_CGCC": {
        "state": "CA",
        "regulator": "CA_CGCC",
        "url": CGCC_ACTIVE_GEGE_URL,
        "parser": parse_cgcc_active_gege_html,
        "default_live": True,
    },
    "CA_OAG": {
        "state": "CA",
        "regulator": "CA_OAG",
        "url": CA_OAG_CARDROOMLIST_URL,
        "parser": parse_ca_oag_cardroomlist_html,
        "default_live": True,
    },
    "FL_DBPR": {
        "state": "FL",
        "regulator": "FL_DBPR",
        "url": "https://flgaming.gov/pmw/cardrooms/",
        "parser": lambda html_str: parse_generic_regulator_table_html(html_str, state="FL", regulator="FL_DBPR", name_col=0, status_col=2),
        "default_live": False,
    },
    "NV_NGCB": {
        "state": "NV",
        "regulator": "NV_NGCB",
        "url": "https://gaming.nv.gov/index.aspx?page=149",
        "parser": lambda html_str: parse_generic_regulator_table_html(html_str, state="NV", regulator="NV_NGCB", name_col=0, status_col=1),
        "default_live": False,
    },
    "NJ_DGE": {
        "state": "NJ",
        "regulator": "NJ_DGE",
        "url": "https://www.nj.gov/oag/ge/casinos.html",
        "parser": lambda html_str: parse_generic_regulator_table_html(html_str, state="NJ", regulator="NJ_DGE", name_col=0, status_col=1),
        "default_live": False,
    },
    "PA_PGCB": {
        "state": "PA",
        "regulator": "PA_PGCB",
        "url": "https://gamingcontrolboard.pa.gov/casinos",
        "parser": lambda html_str: parse_generic_regulator_table_html(html_str, state="PA", regulator="PA_PGCB", name_col=0, status_col=1),
        "default_live": False,
    },
    "MI_MGCB": {
        "state": "MI",
        "regulator": "MI_MGCB",
        "url": "https://www.michigan.gov/mgcb/detroit-casinos",
        "parser": lambda html_str: parse_generic_regulator_table_html(html_str, state="MI", regulator="MI_MGCB", name_col=0, status_col=1),
        "default_live": False,
    },
    "OH_OCCC": {
        "state": "OH",
        "regulator": "OH_OCCC",
        "url": "https://casinocontrol.ohio.gov/Casinos.aspx",
        "parser": lambda html_str: parse_generic_regulator_table_html(html_str, state="OH", regulator="OH_OCCC", name_col=0, status_col=1),
        "default_live": False,
    },
    "MD_MLGCA": {
        "state": "MD",
        "regulator": "MD_MLGCA",
        "url": "https://www.mdgaming.com/marylands-casinos/",
        "parser": lambda html_str: parse_generic_regulator_table_html(html_str, state="MD", regulator="MD_MLGCA", name_col=0, status_col=1),
        "default_live": False,
    },
    "IL_IGB": {
        "state": "IL",
        "regulator": "IL_IGB",
        "url": "https://www.igb.illinois.gov/Casino/Casinos.aspx",
        "parser": lambda html_str: parse_generic_regulator_table_html(html_str, state="IL", regulator="IL_IGB", name_col=0, status_col=1),
        "default_live": False,
    },
    "LA_LGCB": {
        "state": "LA",
        "regulator": "LA_LGCB",
        "url": "https://lgcb.dps.louisiana.gov/casinos.html",
        "parser": lambda html_str: parse_generic_regulator_table_html(html_str, state="LA", regulator="LA_LGCB", name_col=0, status_col=1),
        "default_live": False,
    },
    "WA_WSGC": {
        "state": "WA",
        "regulator": "WA_WSGC",
        "url": "https://wsgc.wa.gov/licensing/licensed-organizations",
        "parser": lambda html_str: parse_generic_regulator_table_html(html_str, state="WA", regulator="WA_WSGC", name_col=0, status_col=1),
        "default_live": False,
    },
}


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


def select_adapters(states: list[str] | None = None, regulators: list[str] | None = None) -> list[dict]:
    if regulators:
        wanted = {r.strip().upper() for r in regulators if r.strip()}
        return [spec for key, spec in REGULATOR_ADAPTERS.items() if key in wanted]
    if states:
        wanted_states = {s.strip().upper() for s in states if s.strip()}
        return [spec for spec in REGULATOR_ADAPTERS.values() if spec["state"] in wanted_states]
    return [spec for spec in REGULATOR_ADAPTERS.values() if spec.get("default_live")]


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
    parser.add_argument("--state", action="append", default=[], help="Filter by 2-letter state code (repeatable)")
    parser.add_argument("--regulator", action="append", default=[], help="Select explicit regulator ID (repeatable)")
    parser.add_argument("--list-regulators", action="store_true", help="List supported regulator adapters and exit")
    parser.add_argument("--json", action="store_true", help="Emit machine-readable JSON")
    args = parser.parse_args(argv)

    if args.list_regulators:
        out = [
            {"regulator": k, "state": v["state"], "default_live": bool(v.get("default_live")), "url": v["url"]}
            for k, v in REGULATOR_ADAPTERS.items()
        ]
        print(json.dumps(out, indent=2) if args.json else "\n".join(f"{r['regulator']} ({r['state']}) default={r['default_live']}" for r in out))
        return 0

    adapters = select_adapters(states=args.state or None, regulators=args.regulator or None)
    if not adapters:
        print("ERROR: No matching regulator adapters selected.", file=sys.stderr)
        return 2

    venues = load_snapshot_venues(args.snapshot)
    checks = []
    for spec in adapters:
        rows = spec["parser"](fetch_html(spec["url"]))
        checks.append(audit_venues_against_regulator(venues, rows, spec["state"], regulator=spec["regulator"]))

    report = {
        "snapshot": str(args.snapshot),
        "total_snapshot_venues": len(venues),
        "checks": checks,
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
