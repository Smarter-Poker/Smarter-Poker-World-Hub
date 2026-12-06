#!/usr/bin/env python3
"""Read-only Poker Near Me venue website, TLS, and logo link health auditor.

Checks a sample or full set of active venues from the directory snapshot
using strict TLS verification and bounded worker concurrency. Emits a
machine-readable JSON summary without mutating any files or databases.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import json
import ssl
import sys
import urllib.error
import urllib.request
from pathlib import Path


def classify_http_status(status: int | None, error: str | None) -> str:
    if error:
        low = error.lower()
        if "certificate" in low or "ssl" in low or "tls" in low:
            return "tls_error"
        if "timed out" in low or "timeout" in low:
            return "timeout"
        return "unreachable"
    if status is None:
        return "unreachable"
    if 200 <= status < 400:
        return "ok"
    if status in (401, 403, 405, 429):
        return "bot_blocked"
    if status >= 500:
        return "server_error"
    return "dead"


def check_url(url: str, timeout: float = 8.0) -> dict:
    if not url or not isinstance(url, str) or not url.startswith(("http://", "https://")):
        return {"url": url, "status": None, "classification": "invalid", "error": "missing_or_non_http_scheme"}
    ctx = ssl.create_default_context()
    headers = {"User-Agent": "SmarterPoker-LinkAudit/1.0 (+https://smarter.poker)"}
    for method in ("HEAD", "GET"):
        req = urllib.request.Request(url, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
                code = resp.getcode()
                return {"url": url, "status": code, "classification": classify_http_status(code, None), "error": None}
        except urllib.error.HTTPError as e:
            if method == "HEAD" and e.code in (403, 405):
                continue
            return {"url": url, "status": e.code, "classification": classify_http_status(e.code, None), "error": str(e)}
        except Exception as e:
            return {"url": url, "status": None, "classification": classify_http_status(None, str(e)), "error": str(e)[:180]}
    return {"url": url, "status": None, "classification": "unreachable", "error": "exhausted"}


def summarize_directory_hygiene(venues: list[dict]) -> dict:
    total = len(venues)
    return {
        "total_venues": total,
        "missing_logo": sum(1 for v in venues if not v.get("logo_url")),
        "missing_hours": sum(1 for v in venues if not (v.get("hours_weekday") or v.get("hours_weekend") or v.get("hours"))),
        "missing_stakes": sum(1 for v in venues if not v.get("games_offered") and not v.get("stakes_cash")),
        "missing_phone": sum(1 for v in venues if not v.get("phone")),
        "missing_website": sum(1 for v in venues if not v.get("website")),
        "missing_tables": sum(1 for v in venues if not v.get("poker_tables")),
    }


def audit_venues(venues: list[dict], *, limit: int = 50, workers: int = 12, timeout: float = 8.0, check_logos: bool = False) -> dict:
    hygiene = summarize_directory_hygiene(venues)
    targets = [v for v in venues if v.get("website")][:limit]
    dead_websites = []
    tls_errors = []
    ok_count = 0
    blocked_count = 0

    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, min(workers, 24))) as pool:
        future_map = {pool.submit(check_url, v["website"], timeout): v for v in targets}
        for fut in concurrent.futures.as_completed(future_map):
            v = future_map[fut]
            res = fut.result()
            cls = res["classification"]
            if cls == "ok":
                ok_count += 1
            elif cls == "bot_blocked":
                blocked_count += 1
            elif cls == "tls_error":
                tls_errors.append({"id": v.get("id"), "name": v.get("name"), "url": res["url"], "error": res["error"]})
            else:
                dead_websites.append({"id": v.get("id"), "name": v.get("name"), "url": res["url"], "status": res["status"], "classification": cls})

    broken_logos = []
    if check_logos:
        logo_targets = [v for v in venues if v.get("logo_url")][:limit]
        with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, min(workers, 24))) as pool:
            fmap = {pool.submit(check_url, v["logo_url"], timeout): v for v in logo_targets}
            for fut in concurrent.futures.as_completed(fmap):
                v = fmap[fut]
                res = fut.result()
                if res["classification"] != "ok":
                    broken_logos.append({"id": v.get("id"), "name": v.get("name"), "logo_url": res["url"], "status": res["status"]})

    return {
        "hygiene": hygiene,
        "websites_checked": len(targets),
        "websites_ok": ok_count,
        "websites_bot_blocked": blocked_count,
        "tls_errors": tls_errors,
        "dead_websites": dead_websites,
        "broken_logos": broken_logos,
    }


def evaluate_link_health_thresholds(report: dict, max_dead_ratio: float | None = None, max_tls_errors: int | None = None) -> list[str]:
    breaches: list[str] = []
    checked = max(1, int(report.get("websites_checked") or 0))
    dead_count = len(report.get("dead_websites") or [])
    tls_count = len(report.get("tls_errors") or [])
    if max_dead_ratio is not None and (dead_count / checked) > max_dead_ratio:
        breaches.append(f"dead_ratio={dead_count / checked:.3f} exceeds max_dead_ratio={max_dead_ratio:.3f}")
    if max_tls_errors is not None and tls_count > max_tls_errors:
        breaches.append(f"tls_errors={tls_count} exceeds max_tls_errors={max_tls_errors}")
    return breaches


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Read-only Poker Near Me link and logo health auditor")
    parser.add_argument("--snapshot", default="data/poker-venue-directory-snapshot.json")
    parser.add_argument("--limit", type=int, default=40)
    parser.add_argument("--workers", type=int, default=12)
    parser.add_argument("--timeout", type=float, default=8.0)
    parser.add_argument("--check-logos", action="store_true")
    parser.add_argument("--max-dead-ratio", type=float, default=None)
    parser.add_argument("--max-tls-errors", type=int, default=None)
    args = parser.parse_args(argv)

    snap_path = Path(args.snapshot)
    data = json.loads(snap_path.read_text(encoding="utf-8"))
    venues = data.get("venues", data) if isinstance(data, dict) else data
    report = audit_venues(venues, limit=args.limit, workers=args.workers, timeout=args.timeout, check_logos=args.check_logos)
    breaches = evaluate_link_health_thresholds(report, max_dead_ratio=args.max_dead_ratio, max_tls_errors=args.max_tls_errors)
    report["threshold_breaches"] = breaches
    print(json.dumps(report, indent=2))
    return 1 if breaches else 0


if __name__ == "__main__":
    sys.exit(main())
