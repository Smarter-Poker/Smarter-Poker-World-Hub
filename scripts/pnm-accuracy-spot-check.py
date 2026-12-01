#!/usr/bin/env python3
"""Spot-check the served daily tournaments against PokerAtlas, on demand.

Run by hand (never scheduled): it picks a random sample of listed rooms that
have a PokerAtlas slug, reads each room's PokerAtlas tournament page now, parses
it with the collector's own parser (weekly schedule and dated calendar), and
compares every event (weekday, start time, buy-in) with the active PokerAtlas
rows the directory serves for the next seven days. It writes nothing to the database.

    python3 scripts/pnm-accuracy-spot-check.py --rooms 15 [--seed 7] [--out report.json]

Exit status 0 means every sampled room matched within --tolerance; 1 means at
least one room disagreed; 2 means the check could not run (no credentials, no
pages read). A disagreement is evidence to investigate, not something this
script repairs.
"""
from __future__ import annotations

import argparse
import datetime as dt
import importlib.util
import json
import random
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS))


def _load_daemon():
    spec = importlib.util.spec_from_file_location(
        "tournament_schedule_daemon", SCRIPTS / "tournament-schedule-daemon.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def event_key(day: str, start_time, buy_in, canonical) -> tuple:
    return (str(day or "").strip().title(), canonical(start_time), int(buy_in or 0))


def source_events(rows: list[dict], canonical, window=None) -> set[tuple]:
    """Weekly (weekday, time, buy-in) events the source page lists: the
    recurring schedule, plus dated calendar rows inside the window."""
    out = set()
    for row in rows:
        date = row.get("event_date")
        if date and date != "1970-01-01":
            if window and window[0] <= dt.date.fromisoformat(date) < window[1]:
                out |= served_events([row], canonical)
            continue
        day = str(row.get("day_of_week") or "").strip().title()
        days = WEEKDAYS if day == "Daily" else [day] if day in WEEKDAYS else []
        for d in days:
            out.add(event_key(d, row.get("start_time"), row.get("buy_in"), canonical))
    return out


def served_events(rows: list[dict], canonical) -> set[tuple]:
    """Weekly events the directory serves, from dated rows."""
    out = set()
    for row in rows:
        date = row.get("event_date")
        if not date or date == "1970-01-01":
            continue
        day = WEEKDAYS[dt.date.fromisoformat(date).weekday()]
        out.add(event_key(day, row.get("start_time"), row.get("buy_in"), canonical))
    return out


def compare(source: set[tuple], served: set[tuple]) -> dict:
    matched = source & served
    return {
        "source_events": len(source),
        "served_events": len(served),
        "matched": len(matched),
        "missing_from_directory": sorted(map(list, source - served)),
        "not_on_source": sorted(map(list, served - source)),
        "agreement": (len(matched) / len(source | served)) if (source or served) else 1.0,
    }


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--rooms", type=int, default=15)
    ap.add_argument("--seed", type=int)
    ap.add_argument("--tolerance", type=float, default=0.8,
                    help="minimum agreement per room (matched / union)")
    ap.add_argument("--out", type=Path)
    args = ap.parse_args(argv)

    daemon = _load_daemon()
    import poker_series_scraper as fetcher  # PokerAtlas blocks plain HTTP clients

    listed = daemon.sb_get("pnm_listed_room_pokeratlas_slugs", "?select=venue_id,slug&limit=2000")
    if not listed:
        print("no listed rooms readable (credentials?)", file=sys.stderr)
        return 2
    rng = random.Random(args.seed)
    sample = rng.sample(listed, min(args.rooms, len(listed)))
    today = dt.date.today()
    until = today + dt.timedelta(days=7)

    report, read = [], 0
    for room in sample:
        vid, slug = room["venue_id"], room["slug"]
        url = f"https://www.pokeratlas.com/poker-room/{slug}/tournaments"
        html = fetcher.scrapling_fetch(url) or ""
        html = html if isinstance(html, str) else str(html)
        if not html:
            report.append({"venue_id": vid, "slug": slug, "status": "unread"})
            continue
        read += 1
        # The collector's own PokerAtlas path: the weekly schedule, then the
        # dated calendar. Only rows this source wrote are compared.
        parsed = daemon.parse_pa_html(html, slug, vid, "spot-check", url)
        parsed += daemon.parse_pa_calendar(html, slug, vid, "spot-check", url, "", recurring=parsed)
        served = daemon.sb_get(
            "venue_daily_tournaments",
            f"?select=event_date,start_time,buy_in&venue_id=eq.{vid}&is_active=eq.true&scrape_source=eq.pokeratlas"
            f"&event_date=gte.{today.isoformat()}&event_date=lt.{until.isoformat()}&limit=1000")
        result = compare(source_events(parsed, daemon.canonical_start_time, (today, until)),
                         served_events(served or [], daemon.canonical_start_time))
        result.update({"venue_id": vid, "slug": slug,
                       "status": "ok" if result["agreement"] >= args.tolerance else "disagrees"})
        report.append(result)
        print(f"{vid:>5} {slug:<45} {result['status']:<10} "
              f"agreement {result['agreement']:.0%} ({result['matched']}/"
              f"{result['source_events']} source, {result['served_events']} served)")

    if args.out:
        args.out.write_text(json.dumps({"checked_at": dt.datetime.now(dt.timezone.utc).isoformat(),
                                        "rooms": report}, indent=2) + "\n")
    if not read:
        print("no PokerAtlas page could be read", file=sys.stderr)
        return 2
    disagreeing = [r for r in report if r.get("status") == "disagrees"]
    print(f"\n{read} rooms read, {len(disagreeing)} disagree")
    return 1 if disagreeing else 0


if __name__ == "__main__":
    sys.exit(main())
