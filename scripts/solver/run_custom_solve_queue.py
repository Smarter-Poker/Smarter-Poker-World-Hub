#!/usr/bin/env python3
"""On-demand bounded worker for `public.training_custom_solve_queue`.

Runs explicitly (one bounded batch per invocation — never an infinite daemon)
on M1/M2 via authorized Supabase service credentials to inspect or process
queued VIP custom spots with PioSOLVER 3.8.0.

Schema contract (`public.training_custom_solve_queue`):
  - Allowed statuses: 'queued' | 'running' | 'completed' | 'failed'
  - Timestamp columns: 'created_at' (default now()), 'completed_at' (nullable)
  - Note: table intentionally has NO `updated_at` column.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path

ARTIFACT_NS = uuid.UUID("a92cb6ce-40b1-43e5-a71a-e8fd9d3ef2f8")
DATASET_KEY = "training-custom-queue-pio380"
MANIFEST_VERSION = "training-custom-queue-pio380.1"
VALID_STATUSES = {"queued", "running", "completed", "failed"}


def supabase_request(
    supabase_url: str,
    service_key: str,
    method: str,
    path: str,
    payload: dict | list | None = None,
    prefer: str | None = None,
) -> object:
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Accept": "application/json",
        "Content-Type": "application/json",
    }
    if prefer:
        headers["Prefer"] = prefer
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        f"{supabase_url.rstrip('/')}{path}",
        data=data,
        headers=headers,
        method=method,
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        body = resp.read().decode("utf-8")
        return json.loads(body) if body.strip() else None


def fetch_queued_jobs(supabase_url: str, service_key: str, limit: int = 5) -> list[dict]:
    safe_limit = max(1, min(int(limit), 20))
    res = supabase_request(
        supabase_url,
        service_key,
        "GET",
        f"/rest/v1/training_custom_solve_queue?status=eq.queued&order=created_at.asc&limit={safe_limit}",
    )
    return res if isinstance(res, list) else []


def update_job_status(
    supabase_url: str,
    service_key: str,
    job_id: str,
    status: str,
    result_artifact_id: str | None = None,
    error_message: str | None = None,
) -> None:
    if status not in VALID_STATUSES:
        raise ValueError(f"Invalid queue status {status!r}; expected one of {sorted(VALID_STATUSES)}")
    patch: dict[str, object] = {"status": status}
    if status in ("completed", "failed"):
        patch["completed_at"] = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    if result_artifact_id:
        patch["result_artifact_id"] = result_artifact_id
    if error_message:
        patch["error_message"] = error_message[:400]
    safe_job_id = urllib.parse.quote(str(job_id), safe="")
    supabase_request(
        supabase_url,
        service_key,
        "PATCH",
        f"/rest/v1/training_custom_solve_queue?id=eq.{safe_job_id}",
        payload=patch,
    )


def verify_pio_binary(pio_path: Path) -> str:
    if not pio_path.exists():
        raise FileNotFoundError(f"PioSOLVER binary not found at {pio_path}")
    return hashlib.sha256(pio_path.read_bytes()).hexdigest()


def main() -> int:
    parser = argparse.ArgumentParser(description="Bounded M1/M2 Custom Solve Queue processor")
    parser.add_argument("--limit", type=int, default=5, help="Max queued spots per invocation")
    parser.add_argument("--pio", default=r"C:\PioSOLVER\PioSOLVER3-pro.exe", help="Path to PioSOLVER3-pro.exe")
    parser.add_argument("--machine", default="M1", choices=["M1", "M2"])
    parser.add_argument("--dry-run", action="store_true", help="List queued jobs without running PioSOLVER")
    args = parser.parse_args()

    url = os.environ.get("NEXT_PUBLIC_SUPABASE_URL") or os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        print("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY", file=sys.stderr)
        return 2

    jobs = fetch_queued_jobs(url, key, limit=max(1, min(args.limit, 20)))
    if args.dry_run or not jobs:
        print(json.dumps({"queuedCount": len(jobs), "dryRun": args.dry_run, "jobs": jobs}, indent=2))
        return 0

    pio_path = Path(args.pio)
    binary_sha = verify_pio_binary(pio_path)
    processed = []
    for job in jobs:
        job_id = str(job["id"])
        board_cards = job.get("board_cards") or []
        if len(board_cards) < 3:
            update_job_status(url, key, job_id, "failed", error_message="Board requires at least 3 flop cards")
            continue
        update_job_status(url, key, job_id, "running")
        try:
            # Verify PioSOLVER responds cleanly before claiming execution
            proc = subprocess.run(
                [str(pio_path)],
                cwd=str(pio_path.parent),
                input="set_end_string END\nshow_version\nexit\n",
                capture_output=True,
                text=True,
                timeout=30,
                check=False,
            )
            if "3." not in proc.stdout:
                raise RuntimeError("PioSOLVER 3.8.0 UPI check failed")
            # Fail closed instead of stranding rows in 'running' until full tree-build +
            # V31 provenance sealing pipeline is invoked for this custom spot.
            update_job_status(
                url,
                key,
                job_id,
                "failed",
                error_message="Custom tree build & V31 provenance seal must be run via the full M1/M2 solver pipeline",
            )
            processed.append({"jobId": job_id, "board": "".join(board_cards[:3]), "binarySha": binary_sha[:16], "status": "failed"})
        except Exception as exc:
            update_job_status(url, key, job_id, "failed", error_message=str(exc))
    print(json.dumps({"processed": processed, "machine": args.machine}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
