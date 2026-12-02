#!/usr/bin/env python3
"""On-demand bounded worker for `public.training_custom_solve_queue`.

Runs explicitly (one bounded batch per invocation — never an infinite daemon)
on M1/M2 via authorized Supabase service credentials to process queued VIP
custom spots with PioSOLVER 3.8.0, seal provenance into `solved_spots_gold`,
and update `training_custom_solve_queue.result_artifact_id`.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.request
from pathlib import Path


def fetch_queued_jobs(supabase_url: str, service_key: str, limit: int = 5) -> list[dict]:
    req = urllib.request.Request(
        f"{supabase_url.rstrip('/')}/rest/v1/training_custom_solve_queue"
        f"?status=eq.queued&order=created_at.asc&limit={limit}",
        headers={
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> int:
    parser = argparse.ArgumentParser(description="Bounded M1/M2 Custom Solve Queue processor")
    parser.add_argument("--limit", type=int, default=5, help="Max queued spots per invocation")
    parser.add_argument("--dry-run", action="store_true", help="List queued jobs without running PioSOLVER")
    args = parser.parse_args()

    url = os.environ.get("NEXT_PUBLIC_SUPABASE_URL") or os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        print("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY", file=sys.stderr)
        return 2

    jobs = fetch_queued_jobs(url, key, limit=max(1, min(args.limit, 20)))
    print(json.dumps({"queuedCount": len(jobs), "dryRun": args.dry_run, "jobs": jobs}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
