#!/usr/bin/env python3
"""
Statistical Scraper Drift Guard for Poker Near Me.
Detects silent upstream HTML/parser breakage before bad data overwrites clean schedules:
  1) >35% drop in a major state's daily tournament count vs baseline.
  2) Null/missing buy_in rate exceeding threshold (default 15%).
  3) Sudden drop in linked live-table venues (when live-table counts are provided).
"""

from __future__ import annotations

import argparse
import json
import math
import re
from pathlib import Path


def _safe_int(val, default: int = 0) -> int:
    try:
        if val is None or isinstance(val, bool):
            return default
        return int(val)
    except (TypeError, ValueError):
        return default


def _parse_positive_buyin(val) -> float | None:
    if val is None or isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        f = float(val)
        return f if math.isfinite(f) and f > 0 else None
    s = str(val).strip()
    if not s:
        return None
    cleaned = re.sub(r"[$,\s]", "", s)
    try:
        f = float(cleaned)
        return f if math.isfinite(f) and f > 0 else None
    except ValueError:
        return None


def evaluate_tournament_drift(
    current_state_counts: dict[str, int],
    baseline_state_counts: dict[str, int],
    rows: list[dict] | None = None,
    *,
    max_drop_ratio: float = 0.35,
    max_null_buyin_ratio: float = 0.15,
    min_baseline_for_drop: int = 10,
    current_linked_live_venues: int | None = None,
    baseline_linked_live_venues: int | None = None,
    max_live_venue_drop_ratio: float = 0.25,
) -> dict:
    anomalies: list[dict] = []
    min_base = max(1, _safe_int(min_baseline_for_drop, 10))

    for state, base_cnt in sorted((baseline_state_counts or {}).items()):
        base_n = _safe_int(base_cnt, 0)
        if base_n < min_base:
            continue
        curr_n = _safe_int((current_state_counts or {}).get(state, 0), 0)
        drop_ratio = (base_n - curr_n) / base_n
        if drop_ratio > max_drop_ratio:
            anomalies.append({
                "kind": "state_count_drop",
                "state": state,
                "baseline": base_n,
                "current": curr_n,
                "drop_ratio": round(drop_ratio, 3),
            })

    null_buyin_ratio = 0.0
    if isinstance(rows, list) and len(rows) > 0:
        missing = sum(
            1 for r in rows
            if not isinstance(r, dict) or _parse_positive_buyin(r.get("buy_in")) is None
        )
        null_buyin_ratio = missing / len(rows)
        if null_buyin_ratio > max_null_buyin_ratio:
            anomalies.append({
                "kind": "null_buyin_spike",
                "missing_buyin": missing,
                "total_rows": len(rows),
                "ratio": round(null_buyin_ratio, 3),
            })

    if baseline_linked_live_venues is not None and current_linked_live_venues is not None:
        base_live = _safe_int(baseline_linked_live_venues, 0)
        curr_live = _safe_int(current_linked_live_venues, 0)
        if base_live >= 10:
            live_drop = (base_live - curr_live) / base_live
            if live_drop > max_live_venue_drop_ratio:
                anomalies.append({
                    "kind": "live_venues_drop",
                    "baseline": base_live,
                    "current": curr_live,
                    "drop_ratio": round(live_drop, 3),
                })

    return {
        "ok": len(anomalies) == 0,
        "anomalies": anomalies,
        "null_buyin_ratio": round(null_buyin_ratio, 4),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Statistical drift guard for PNM scraper outputs")
    parser.add_argument("--current", required=True, help="JSON file with stateCounts and optional tournaments[]")
    parser.add_argument("--baseline", required=True, help="Baseline JSON file with stateCounts")
    parser.add_argument("--max-drop-ratio", type=float, default=0.35)
    parser.add_argument("--max-null-buyin-ratio", type=float, default=0.15)
    parser.add_argument("--min-baseline-for-drop", type=int, default=10)
    args = parser.parse_args(argv)

    curr = json.loads(Path(args.current).read_text(encoding="utf-8"))
    base = json.loads(Path(args.baseline).read_text(encoding="utf-8"))
    if not isinstance(curr, dict) or not isinstance(base, dict):
        raise ValueError("Both --current and --baseline JSON files must be JSON objects")

    result = evaluate_tournament_drift(
        curr.get("stateCounts") or {},
        base.get("stateCounts") or {},
        curr.get("tournaments") or [],
        max_drop_ratio=args.max_drop_ratio,
        max_null_buyin_ratio=args.max_null_buyin_ratio,
        min_baseline_for_drop=args.min_baseline_for_drop,
        current_linked_live_venues=curr.get("linkedLiveVenues"),
        baseline_linked_live_venues=base.get("linkedLiveVenues"),
    )
    print(json.dumps(result, indent=2))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
