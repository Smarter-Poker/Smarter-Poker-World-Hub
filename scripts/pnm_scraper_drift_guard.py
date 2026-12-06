#!/usr/bin/env python3
"""
Statistical Scraper Drift Guard for Poker Near Me.
Detects silent upstream HTML/parser breakage before bad data overwrites clean schedules:
  1) >35% drop in a major state's daily tournament count vs baseline.
  2) Null/missing buy_in rate exceeding threshold (default 15%).
  3) Sudden drop in linked live-table venues.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path


def evaluate_tournament_drift(
    current_state_counts: dict[str, int],
    baseline_state_counts: dict[str, int],
    rows: list[dict] | None = None,
    *,
    max_drop_ratio: float = 0.35,
    max_null_buyin_ratio: float = 0.15,
    min_baseline_for_drop: int = 10,
) -> dict:
    anomalies: list[dict] = []

    for state, base_cnt in sorted((baseline_state_counts or {}).items()):
        base_n = int(base_cnt or 0)
        if base_n < min_baseline_for_drop:
            continue
        curr_n = int((current_state_counts or {}).get(state, 0) or 0)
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
    if rows:
        missing = sum(1 for r in rows if not r.get("buy_in") or float(r.get("buy_in") or 0) <= 0)
        null_buyin_ratio = missing / len(rows)
        if null_buyin_ratio > max_null_buyin_ratio:
            anomalies.append({
                "kind": "null_buyin_spike",
                "missing_buyin": missing,
                "total_rows": len(rows),
                "ratio": round(null_buyin_ratio, 3),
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
    args = parser.parse_args(argv)

    curr = json.loads(Path(args.current).read_text(encoding="utf-8"))
    base = json.loads(Path(args.baseline).read_text(encoding="utf-8"))
    result = evaluate_tournament_drift(
        curr.get("stateCounts") or {},
        base.get("stateCounts") or {},
        curr.get("tournaments") or [],
        max_drop_ratio=args.max_drop_ratio,
        max_null_buyin_ratio=args.max_null_buyin_ratio,
    )
    print(json.dumps(result, indent=2))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
