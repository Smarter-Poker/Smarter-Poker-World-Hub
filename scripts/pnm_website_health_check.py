#!/usr/bin/env python3
"""
Poker Near Me — Read-Only Venue Website & Link Health Sweep.

Checks every listed poker room's `website` URL from the checked-in directory
snapshot for:
  - Missing or non-http(s) URL scheme
  - DNS resolution / connection / TLS certificate errors
  - HTTP 4xx / 5xx status codes
  - Redirects to parked-domain / closure-notice pages

Read-only tool: writes NO database records and modifies NO files unless --out
is explicitly provided for an evidence report.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import json
import re
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DEFAULT_SNAPSHOT_PATH = (
    Path(__file__).resolve().parent.parent / "data" / "poker-venue-directory-snapshot.json"
)
USER_AGENT = "SmarterPoker-PNM-LinkHealthCheck/1.0 (+https://smarter.poker)"
MAX_BODY_SNIFF_BYTES = 16384

CLOSURE_OR_PARKED_PATTERNS = (
    re.compile(r"\b(?:domain\s+is\s+for\s+sale|buy\s+this\s+domain|sedoparking|hugedomains|dan\.com|afternic)\b", re.I),
    re.compile(r"\b(?:permanently\s+closed|poker\s+room\s+(?:is\s+|has\s+been\s+)?closed|thank\s+you\s+for\s+the\s+memories)\b", re.I),
    re.compile(r"\b(?:account\s+suspended|this\s+site\s+can'?t\s+be\s+reached|expired\s+domain)\b", re.I),
)

HIJACKED_SPAM_PATTERNS = (
    re.compile(r"(?:ยูฟ่าเบท|\bufabet\b|\bslot\s+gacor\b|\bjudi\s+online\b|\bbandar\s+togel\b|\bget\s+cricket\s+id\b)", re.I),
)


def classify_website_response(
    url: str,
    status: int | None,
    final_url: str | None = None,
    body_snippet: str = "",
    error: str | None = None,
) -> dict[str, Any]:
    """Classify a venue website check into ok | warning | broken."""
    clean_url = str(url or "").strip()
    if not clean_url:
        return {"url": "", "health": "missing", "reason": "missing_url", "status": None}
    if not re.match(r"^https?://", clean_url, re.I):
        return {"url": clean_url, "health": "broken", "reason": "invalid_scheme", "status": None}
    if error:
        low = error.lower()
        if "certificate" in low or "ssl" in low or "tls" in low:
            reason = "tls_error"
        elif "timed out" in low or "timeout" in low:
            reason = "timeout"
        elif "nodename nor servname" in low or "name or service not known" in low or "getaddrinfo" in low:
            reason = "dns_error"
        else:
            reason = "connection_error"
        return {
            "url": clean_url,
            "final_url": final_url,
            "health": "broken",
            "reason": reason,
            "status": status,
            "error": error[:200],
        }
    if status is None:
        return {"url": clean_url, "final_url": final_url, "health": "broken", "reason": "no_status", "status": None}
    # 403/429 on casino sites are commonly Cloudflare/WAF bot challenges rather than dead domains.
    if status in (403, 429):
        return {
            "url": clean_url,
            "final_url": final_url,
            "health": "warning",
            "reason": f"waf_or_bot_gate_{status}",
            "status": status,
        }
    if status >= 400:
        return {
            "url": clean_url,
            "final_url": final_url,
            "health": "broken",
            "reason": f"http_{status}",
            "status": status,
        }
    for pattern in CLOSURE_OR_PARKED_PATTERNS:
        if pattern.search(body_snippet or ""):
            return {
                "url": clean_url,
                "final_url": final_url,
                "health": "broken",
                "reason": "parked_or_closed_copy",
                "status": status,
            }
    for pattern in HIJACKED_SPAM_PATTERNS:
        if pattern.search(body_snippet or ""):
            return {
                "url": clean_url,
                "final_url": final_url,
                "health": "broken",
                "reason": "hijacked_spam_domain",
                "status": status,
            }
    return {
        "url": clean_url,
        "final_url": final_url or clean_url,
        "health": "ok",
        "reason": "ok",
        "status": status,
    }


def probe_url(url: str, timeout: float = 12.0) -> dict[str, Any]:
    clean_url = str(url or "").strip()
    if not clean_url or not re.match(r"^https?://", clean_url, re.I):
        return classify_website_response(clean_url, None)

    ctx = ssl.create_default_context()
    req = urllib.request.Request(
        clean_url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            status = getattr(resp, "status", None) or resp.getcode()
            final_url = resp.geturl()
            raw = resp.read(MAX_BODY_SNIFF_BYTES)
            snippet = raw.decode("utf-8", errors="ignore")
            return classify_website_response(clean_url, status, final_url=final_url, body_snippet=snippet)
    except urllib.error.HTTPError as exc:
        final_url = getattr(exc, "url", clean_url)
        return classify_website_response(clean_url, exc.code, final_url=final_url)
    except Exception as exc:
        return classify_website_response(clean_url, None, error=str(exc))


def audit_snapshot_websites(
    venues: list[dict[str, Any]],
    *,
    probe_fn=probe_url,
    max_workers: int = 12,
    timeout: float = 12.0,
) -> dict[str, Any]:
    results = []
    targets = [v for v in venues if v.get("website") and str(v.get("website")).strip()]
    missing_count = len(venues) - len(targets)

    def _run_one(venue: dict[str, Any]) -> dict[str, Any]:
        outcome = probe_fn(venue["website"], timeout=timeout) if probe_fn is probe_url else probe_fn(venue["website"])
        return {
            "venue_id": venue.get("id"),
            "name": venue.get("name"),
            "city": venue.get("city"),
            "state": venue.get("state"),
            **outcome,
        }

    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, max_workers)) as pool:
        for item in pool.map(_run_one, targets):
            results.append(item)

    broken = [r for r in results if r["health"] == "broken"]
    warnings = [r for r in results if r["health"] == "warning"]
    ok = [r for r in results if r["health"] == "ok"]
    return {
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "total_venues": len(venues),
        "checked_urls": len(targets),
        "missing_urls": missing_count,
        "ok_count": len(ok),
        "warning_count": len(warnings),
        "broken_count": len(broken),
        "broken": sorted(broken, key=lambda r: (str(r.get("state") or ""), str(r.get("name") or ""))),
        "warnings": sorted(warnings, key=lambda r: (str(r.get("state") or ""), str(r.get("name") or ""))),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Read-only Poker Near Me venue website health sweep")
    parser.add_argument("--snapshot", default=str(DEFAULT_SNAPSHOT_PATH))
    parser.add_argument("--limit", type=int, default=0, help="Optional max URLs to check (0 = all)")
    parser.add_argument("--workers", type=int, default=12)
    parser.add_argument("--timeout", type=float, default=12.0)
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--out", default="", help="Optional path to write JSON report")
    args = parser.parse_args(argv)

    payload = json.loads(Path(args.snapshot).read_text(encoding="utf-8"))
    venues = payload.get("venues") or []
    if args.limit and args.limit > 0:
        venues = venues[: args.limit]
    report = audit_snapshot_websites(venues, max_workers=args.workers, timeout=args.timeout)
    if args.out:
        Path(args.out).write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    if args.json:
        print(json.dumps(report, indent=2))
    else:
        print(
            f"[PNM Website Health] total={report['total_venues']} checked={report['checked_urls']} "
            f"ok={report['ok_count']} warnings={report['warning_count']} broken={report['broken_count']} "
            f"missing={report['missing_urls']}"
        )
        for row in report["broken"][:30]:
            print(f"  BROKEN [{row['state']}] {row['name']} ({row['venue_id']}): {row['reason']} -> {row['url']}")
    return 1 if report["broken_count"] > 0 else 0


if __name__ == "__main__":
    raise SystemExit(main())
