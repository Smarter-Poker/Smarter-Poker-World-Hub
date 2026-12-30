#!/usr/bin/env python3
"""
Poker Near Me — Read-Only Live Production Canary.

Verifies critical live Poker Near Me endpoints against https://smarter.poker
(or --origin) for:
  - HTTP 200 status & non-degraded payloads
  - Non-empty directory snapshot (>= 500 rooms, 0 missing slugs/timezones/coords/schemes)
  - Single-venue numeric ID and slug lookups returning non-degraded objects with
    schedule_freshness and zero leaked internal columns (schedule_last_scraped_at)
  - Privacy guards (unauthenticated checkins strip user_id; follow check_user returns 401)
  - Clean series & daily tournaments (0 raw HTML entities, non-empty schedules)
  - Live cash tables & public scraper-health liveness

Read-only observability tool: mutates nothing, never initiates/retries releases.
"""
from __future__ import annotations

import argparse
import json
import re
import ssl
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Any

DEFAULT_ORIGIN = "https://smarter.poker"
USER_AGENT = "SmarterPoker-PNM-Canary/1.0"
HTML_ENTITY_RE = re.compile(r"&(?:#\d+|#x[0-9a-fA-F]+|amp|apos|quot|nbsp|ndash|mdash|rsquo|lsquo);")


def _http_get_json(url: str, timeout: float = 15.0) -> tuple[int, dict[str, str], Any]:
    ctx = ssl.create_default_context()
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            headers = {k.lower(): v for k, v in resp.headers.items()}
            raw = resp.read().decode("utf-8", errors="replace")
            try:
                body = json.loads(raw)
            except Exception:
                body = raw[:500]
            return resp.status, headers, body
    except urllib.error.HTTPError as exc:
        headers = {k.lower(): v for k, v in (exc.headers.items() if exc.headers else [])}
        raw = exc.read().decode("utf-8", errors="replace") if exc.fp else ""
        try:
            body = json.loads(raw)
        except Exception:
            body = raw[:500]
        return exc.code, headers, body
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        return 0, {}, {"error": str(exc)}


def evaluate_canary_checks(origin: str = DEFAULT_ORIGIN, fetch_fn=_http_get_json) -> dict[str, Any]:
    base = origin.rstrip("/")
    checks: list[dict[str, Any]] = []

    def record(name: str, ok: bool, detail: dict[str, Any]) -> None:
        checks.append({"name": name, "ok": bool(ok), **detail})

    # 1. /api/health
    status, _, body = fetch_fn(f"{base}/api/health")
    health_ok = (
        status == 200
        and isinstance(body, dict)
        and body.get("status") == "ok"
        and (body.get("checks") or {}).get("db", {}).get("status") == "ok"
    )
    record("api_health", health_ok, {
        "status": status,
        "commitSha": body.get("commitSha") if isinstance(body, dict) else None,
        "deploymentId": body.get("deploymentId") if isinstance(body, dict) else None,
    })

    # 2. Directory snapshot invariants
    status, _, snap = fetch_fn(f"{base}/data/poker-venue-directory-snapshot.json")
    venues = snap.get("venues") if isinstance(snap, dict) and isinstance(snap.get("venues"), list) else []
    missing_slug = sum(1 for v in venues if not str(v.get("slug") or "").strip())
    missing_tz = sum(1 for v in venues if not str(v.get("timezone") or "").strip())
    missing_coords = sum(1 for v in venues if v.get("latitude") is None or v.get("longitude") is None)
    bad_web = sum(
        1 for v in venues
        if v.get("website") and str(v.get("website")).strip()
        and not re.match(r"^https?://", str(v.get("website")).strip(), re.I)
    )
    snap_ok = status == 200 and len(venues) >= 500 and missing_slug == 0 and missing_tz == 0 and missing_coords == 0 and bad_web == 0
    record("directory_snapshot", snap_ok, {
        "status": status,
        "total": len(venues),
        "missing_slug": missing_slug,
        "missing_tz": missing_tz,
        "missing_coords": missing_coords,
        "bad_website": bad_web,
    })

    # 3. Single-venue numeric ID + slug lookups (non-degraded, no leaked internal columns)
    for label, path in (
        ("venue_by_id", "/api/poker/venues?id=1828"),
        ("venue_by_slug", "/api/poker/venues?id=bellagio-poker-room"),
    ):
        status, _, body = fetch_fn(f"{base}{path}")
        data = body.get("data") if isinstance(body, dict) else None
        is_obj = isinstance(data, dict)
        leaked = is_obj and ("schedule_last_scraped_at" in data or "email" in data)
        degraded = bool(isinstance(body, dict) and body.get("degraded"))
        has_freshness = is_obj and isinstance(data.get("schedule_freshness"), dict)
        record(label, status == 200 and is_obj and not degraded and not leaked and has_freshness, {
            "status": status,
            "degraded": degraded,
            "is_object": is_obj,
            "leaked_internal": leaked,
            "freshness_status": (data.get("schedule_freshness") or {}).get("status") if is_obj else None,
        })

    # 4. Privacy guards
    status, _, body = fetch_fn(f"{base}/api/poker/checkins?venue_id=1828")
    rows = (body.get("checkins") or body.get("data") or []) if isinstance(body, dict) else []
    leaked_uid = sum(1 for r in rows if isinstance(r, dict) and "user_id" in r)
    record("checkins_privacy", status == 200 and leaked_uid == 0, {
        "status": status,
        "rows": len(rows),
        "leaked_user_id": leaked_uid,
    })

    status, _, _ = fetch_fn(
        f"{base}/api/poker/follow?check_user=00000000-0000-0000-0000-000000000000&page_type=venue&page_id=1828"
    )
    record("follow_auth_guard", status == 401, {"status": status})

    # 5. Daily tournaments (non-degraded, CDN cacheable, populated, payload budget, no internal leaks)
    status, headers, body = fetch_fn(f"{base}/api/poker/daily-tournaments?day=all")
    tournaments = body.get("tournaments") if isinstance(body, dict) and isinstance(body.get("tournaments"), list) else []
    degraded = bool(isinstance(body, dict) and (body.get("meta") or {}).get("degraded"))
    cc = headers.get("cache-control", "")
    serialized_bytes = len(json.dumps(body).encode("utf-8")) if isinstance(body, dict) else 0
    leaked_internal_fields = sum(
        1 for t in tournaments
        if isinstance(t, dict) and ("scrape_html_hash" in t or "scrape_batch_id" in t)
    )
    bogus_gtd = sum(
        1 for t in tournaments
        if isinstance(t, dict)
        and isinstance(t.get("buy_in"), (int, float))
        and isinstance(t.get("guaranteed"), (int, float))
        and 0 < t["guaranteed"] < 500
        and t["guaranteed"] == t["buy_in"]
    )
    record(
        "daily_tournaments",
        status == 200
        and not degraded
        and len(tournaments) >= 100
        and "no-store" not in cc
        and serialized_bytes < 2_500_000
        and leaked_internal_fields == 0
        and bogus_gtd == 0,
        {
            "status": status,
            "count": len(tournaments),
            "bytes": serialized_bytes,
            "degraded": degraded,
            "leaked_internal_fields": leaked_internal_fields,
            "bogus_gtd": bogus_gtd,
            "cache_control": cc,
        },
    )

    # 5b. Phase 13: Nightly (5 PM+) & timezone preservation gate on day=all
    def _is_nightly_5pm(st):
        s = str(st or "").lower()
        if "pm" not in s:
            return False
        try:
            h = int(s.split(":")[0].strip())
            return 5 <= h < 12
        except Exception:
            return False

    nightly_count = sum(1 for t in tournaments if isinstance(t, dict) and _is_nightly_5pm(t.get("start_time")))
    tz_count = sum(1 for t in tournaments if isinstance(t, dict) and t.get("timezone"))
    tz_pct = (tz_count / len(tournaments)) if tournaments else 0.0
    record(
        "daily_nightly_preservation",
        status == 200 and len(tournaments) >= 100 and nightly_count >= min(50, len(tournaments) // 4) and tz_pct >= 0.9,
        {
            "nightly_5pm_plus": nightly_count,
            "with_timezone": tz_count,
            "tz_pct": round(tz_pct * 100, 1),
        },
    )

    # 6. Series (populated, 0 HTML entities, 0 blank series_name)
    status, _, body = fetch_fn(f"{base}/api/poker/series?limit=500")
    series = (body.get("data") or body.get("series") or []) if isinstance(body, dict) else []
    dirty = sum(
        1 for s in series
        if isinstance(s, dict) and HTML_ENTITY_RE.search(str(s.get("series_name") or s.get("name") or ""))
    )
    blank_names = sum(
        1 for s in series
        if isinstance(s, dict) and not str(s.get("series_name") or "").strip()
    )
    record("series_catalog", status == 200 and len(series) >= 50 and dirty == 0 and blank_names == 0, {
        "status": status,
        "count": len(series),
        "html_entities": dirty,
        "blank_series_name": blank_names,
    })

    # 7. Live cash tables (compact link rate + strict ?game=PLO filter)
    status, _, body = fetch_fn(f"{base}/api/poker/live-tables?compact=1")
    live_venues = body.get("venues") if isinstance(body, dict) and isinstance(body.get("venues"), list) else []
    unlinked_live = sum(1 for v in live_venues if isinstance(v, dict) and v.get("venue_id") is None)
    unlinked_ratio = (unlinked_live / len(live_venues)) if live_venues else 1.0
    record("live_tables", status == 200 and len(live_venues) >= 50 and unlinked_ratio < 0.05, {
        "status": status,
        "venues_reported": len(live_venues),
        "unlinked_venues": unlinked_live,
        "unlinked_ratio": round(unlinked_ratio, 4),
    })

    status_plo, _, body_plo = fetch_fn(f"{base}/api/poker/live-tables?game=PLO&limit=5")
    plo_venues = body_plo.get("venues") if isinstance(body_plo, dict) and isinstance(body_plo.get("venues"), list) else []
    non_plo_leaks = 0
    for v in plo_venues:
        if not isinstance(v, dict):
            continue
        for g in (v.get("games") or []):
            if not isinstance(g, dict):
                continue
            fam = ((g.get("canonical") or {}).get("family") or "").upper()
            if fam not in ("PLO", "PLO8", "BIG_O", "LIMIT_OMAHA"):
                non_plo_leaks += 1
    record("live_tables_plo_filter", status_plo == 200 and 1 <= len(plo_venues) <= 5 and non_plo_leaks == 0, {
        "status": status_plo,
        "venues": len(plo_venues),
        "non_plo_leaks": non_plo_leaks,
    })

    # 8. Public scraper-health liveness (must never leak private/batch/alert fields)
    status_sh, _, body_sh = fetch_fn(f"{base}/api/poker/scraper-health")
    sh_text = json.dumps(body_sh).lower() if isinstance(body_sh, dict) else ""
    sh_clean = not any(tok in sh_text for tok in ("batch", "alert_history", "directory_hygiene", "catalog_collectors"))
    record("scraper_health_public", status_sh in (200, 503) and isinstance(body_sh, dict) and "scrapers" in body_sh and sh_clean, {
        "status": status_sh,
        "overall": body_sh.get("status") if isinstance(body_sh, dict) else None,
        "public_sanitized": sh_clean,
    })

    # 9. Major-market daily tournament anomaly guard (NV, TX, FL, CA must not drop to 0)
    status_dt_c, hdrs_dt_c, body_dt_c = fetch_fn(f"{base}/api/poker/daily-tournaments?day=all&compact=1")
    dt_c_counts = body_dt_c.get("stateCounts") if isinstance(body_dt_c, dict) and isinstance(body_dt_c.get("stateCounts"), dict) else {}
    missing_markets = [st for st in ("NV", "TX", "FL", "CA") if int(dt_c_counts.get(st) or 0) <= 0]
    record(
        "major_market_tournaments",
        status_dt_c == 200 and len(missing_markets) == 0,
        {
            "status": status_dt_c,
            "markets": {st: int(dt_c_counts.get(st) or 0) for st in ("NV", "TX", "FL", "CA")},
            "missing_markets": missing_markets,
            "has_etag": bool(hdrs_dt_c.get("etag")),
        },
    )

    # 10. Phase 3: Compact venues payload + search intelligence (airport code LAS)
    status_vc, hdrs_vc, body_vc = fetch_fn(f"{base}/api/poker/venues?limit=1000&compact=1")
    vc_rows = (body_vc.get("data") or []) if isinstance(body_vc, dict) else []
    compact_clean = all("about" not in v and "scrape_html_hash" not in v for v in vc_rows[:20] if isinstance(v, dict))
    status_las, _, body_las = fetch_fn(f"{base}/api/poker/venues?search=LAS&compact=1")
    las_rows = (body_las.get("data") or []) if isinstance(body_las, dict) else []
    record(
        "venues_compact_search",
        status_vc == 200
        and len(vc_rows) >= 500
        and compact_clean
        and bool(hdrs_vc.get("etag"))
        and status_las == 200
        and len(las_rows) >= 1,
        {
            "status": status_vc,
            "compact_count": len(vc_rows),
            "compact_clean": compact_clean,
            "has_etag": bool(hdrs_vc.get("etag")),
            "las_status": status_las,
            "las_matches": len(las_rows),
        },
    )

    # 11. Phase 3: Events calendar compact feed + ETag
    status_ec, hdrs_ec, body_ec = fetch_fn(f"{base}/api/poker/events-calendar?dateRange=week&limit=500&sort=date&compact=1")
    ec_events = (body_ec.get("events") or []) if isinstance(body_ec, dict) else []
    ec_degraded = bool(isinstance(body_ec, dict) and (body_ec.get("meta") or {}).get("degraded"))
    record(
        "events_calendar_compact",
        status_ec == 200 and not ec_degraded and len(ec_events) >= 1 and bool(hdrs_ec.get("etag")),
        {
            "status": status_ec,
            "count": len(ec_events),
            "degraded": ec_degraded,
            "has_etag": bool(hdrs_ec.get("etag")),
        },
    )

    # 12. Phase 3: Poker series guides index availability
    status_sg, _, body_sg = fetch_fn(f"{base}/poker-series/guides")
    sg_ok = status_sg == 200 and bool(body_sg)
    record("poker_series_guides", sg_ok, {"status": status_sg})

    # 13. Phase 5: Dynamic Poker Passport OG PNG card
    status_pp, hdrs_pp, _ = fetch_fn(f"{base}/api/og/passport-card?rooms=5&states=3&badges=2&statesList=NV,TX,FL")
    pp_ct = str((hdrs_pp or {}).get("content-type") or "").lower()
    record(
        "passport_og_card",
        status_pp == 200 and "image/png" in pp_ct,
        {"status": status_pp, "content_type": pp_ct},
    )

    # 14. Phase 5: Compare page ?format=md AI-readable markdown parity
    status_cm, hdrs_cm, body_cm = fetch_fn(f"{base}/hub/poker-near-me/compare?format=md")
    cm_ct = str((hdrs_cm or {}).get("content-type") or "").lower()
    record(
        "compare_markdown",
        status_cm == 200 and bool(body_cm) and "text/markdown" in cm_ct,
        {"status": status_cm, "content_type": cm_ct},
    )

    # 15. Phase 6: Dynamic Head-to-Head Compare OG PNG card
    status_co, hdrs_co, _ = fetch_fn(f"{base}/api/og/compare-card?names=Bellagio%20Poker%20Room|ARIA%20Poker%20Room")
    co_ct = str((hdrs_co or {}).get("content-type") or "").lower()
    record(
        "compare_og_card",
        status_co == 200 and "image/png" in co_ct,
        {"status": status_co, "content_type": co_ct},
    )

    # 16. Phase 9: Dynamic Tonight's Plan OG PNG card
    status_pl, hdrs_pl, _ = fetch_fn(f"{base}/api/og/plan-card?title=7PM%20Daily&venue=Bellagio&buyin=%24200")
    pl_ct = str((hdrs_pl or {}).get("content-type") or "").lower()
    record(
        "plan_og_card",
        status_pl == 200 and "image/png" in pl_ct,
        {"status": status_pl, "content_type": pl_ct},
    )

    # 17. Phase 10: Traveling tours catalog API (populated, 0 HTML entities)
    status_tr, _, body_tr = fetch_fn(f"{base}/api/poker/tours?limit=100")
    tours_list = (body_tr.get("data") or []) if isinstance(body_tr, dict) else []
    dirty_tours = sum(
        1 for t in tours_list
        if isinstance(t, dict) and ("&amp;" in str(t.get("tour_name") or "") or not str(t.get("tour_name") or "").strip())
    )
    record(
        "tours_catalog",
        status_tr == 200 and len(tours_list) >= 10 and dirty_tours == 0,
        {"status": status_tr, "count": len(tours_list), "dirty": dirty_tours},
    )

    # 18. Phase 10: Live ICS calendar feed for venue schedules
    status_ics, hdrs_ics, body_ics = fetch_fn(f"{base}/api/poker/calendar-feed?venue_id=1828")
    ics_ct = str((hdrs_ics or {}).get("content-type") or "").lower()
    ics_text = body_ics.decode("utf-8", "ignore") if isinstance(body_ics, (bytes, bytearray)) else str(body_ics or "")
    record(
        "calendar_feed_ics",
        status_ics == 200 and "text/calendar" in ics_ct and "BEGIN:VCALENDAR" in ics_text,
        {"status": status_ics, "content_type": ics_ct},
    )

    # 19. Phase 10: State-filtered compact venues endpoint (NV flagship market)
    status_nv, hdrs_nv, body_nv = fetch_fn(f"{base}/api/poker/venues?state=NV&compact=1")
    nv_rows = (body_nv.get("data") or []) if isinstance(body_nv, dict) else []
    record(
        "venues_state_nv",
        status_nv == 200 and len(nv_rows) >= 10 and bool((hdrs_nv or {}).get("etag")),
        {"status": status_nv, "count": len(nv_rows), "has_etag": bool((hdrs_nv or {}).get("etag"))},
    )

    # Check 24: /api/poker/tours exposes upcoming_series_total on tour rows
    tours_with_upcoming = [
        t for t in tours_list
        if isinstance(t, dict) and isinstance(t.get("upcoming_series_total"), int)
    ]
    record(
        "tours_upcoming_series_total",
        status_tr == 200 and len(tours_list) >= 20 and len(tours_with_upcoming) == len(tours_list),
        {"status": status_tr, "tours": len(tours_list), "with_upcoming_total": len(tours_with_upcoming)},
    )

    # Check 25: Zero missing logos and zero retired closed/test rooms leaking into public discovery
    retired_ids = {1996, 1935, 2222, 3020, 3700}
    snap_venues = (snap.get("venues") if isinstance(snap, dict) else []) or []
    missing_logos = sum(1 for v in snap_venues if isinstance(v, dict) and not str(v.get("logo_url") or "").strip())
    leaked_retired = sorted({
        int(v["id"])
        for v in list(snap_venues) + list(vc_rows)
        if isinstance(v, dict) and isinstance(v.get("id"), int) and v["id"] in retired_ids
    })
    record(
        "directory_logos_and_retired_exclusions",
        len(snap_venues) >= 500 and missing_logos == 0 and len(leaked_retired) == 0,
        {
            "snapshot_count": len(snap_venues),
            "missing_logos": missing_logos,
            "leaked_retired_ids": leaked_retired,
        },
    )

    # Check 26: Multi-city ZIP discovery parity (Oak Lawn, Las Vegas, Dallas, Helena)
    canary_zips = ("60453", "89109", "75201", "59601")
    zip_results = {}
    zips_ok = True
    for z in canary_zips:
        z_status, _, z_body = fetch_fn(f"{base}/api/poker/zip?zip={z}")
        z_valid = (
            z_status == 200
            and isinstance(z_body, dict)
            and isinstance(z_body.get("lat"), (int, float))
            and isinstance(z_body.get("lng"), (int, float))
        )
        zip_results[z] = {"status": z_status, "ok": z_valid}
        if not z_valid:
            zips_ok = False
    record("multi_city_zip_discovery", zips_ok, {"zips": zip_results})

    # Check 27: Dynamic Venue Share OG PNG card (Rialto #3650)
    status_vo, hdrs_vo, _ = fetch_fn(f"{base}/api/og/venue-card?id=3650")
    vo_ct = str((hdrs_vo or {}).get("content-type") or "").lower()
    record(
        "venue_og_card",
        status_vo == 200 and "image/png" in vo_ct,
        {"status": status_vo, "content_type": vo_ct},
    )

    failed = [c for c in checks if not c["ok"]]
    enrichment_telemetry = {
        "daily_total": len(tournaments),
        "daily_states_covered": len(dt_c_counts),
        "daily_with_stack": sum(1 for r in tournaments if isinstance(r, dict) and r.get("starting_stack")),
        "daily_with_levels": sum(1 for r in tournaments if isinstance(r, dict) and r.get("level_duration_minutes")),
        "daily_with_gtd": sum(1 for r in tournaments if isinstance(r, dict) and r.get("guaranteed")),
        "tours_total": len(tours_list),
        "tours_with_upcoming_total": len(tours_with_upcoming),
    }
    return {
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "origin": base,
        "ok": len(failed) == 0,
        "passed": len(checks) - len(failed),
        "failed": len(failed),
        "enrichment_telemetry": enrichment_telemetry,
        "checks": checks,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Read-only Poker Near Me live production canary")
    parser.add_argument("--origin", default=DEFAULT_ORIGIN)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    report = evaluate_canary_checks(origin=args.origin)
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(f"[PNM Canary] origin={report['origin']} ok={report['ok']} passed={report['passed']}/{len(report['checks'])}")
        for c in report["checks"]:
            mark = "PASS" if c["ok"] else "FAIL"
            print(f"  [{mark}] {c['name']}: status={c.get('status')}")
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
