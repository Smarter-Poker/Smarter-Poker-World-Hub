#!/usr/bin/env python3
"""On-demand bounded worker for `public.training_custom_solve_queue`.

Runs explicitly (one bounded batch per invocation - never an infinite daemon)
on M1/M2 via authorized Supabase service credentials to process queued VIP
custom spots with PioSOLVER 3.8.0 via `scripts/horse-solver-v31/pio_upi.py`:
  1. Generate V31 tree config & canonical ranges for board / positions / stack / potType
  2. Build tree and run `go` to <= 0.5% pot exploitability
  3. Export provenance-sealed V4/V31 artifact (`smarter-poker.pio-artifact.v31.1`)
  4. Insert into `public.solved_spots_gold`
  5. PATCH queue row to `status: "completed"` with `result_artifact_id` + `completed_at`
  6. Fail closed to `status: "failed"` whenever `PIO_EXE_PATH` is missing or UPI fails

Schema contract (`public.training_custom_solve_queue`):
  - Allowed statuses: 'queued' | 'running' | 'completed' | 'failed'
  - Timestamp columns: 'created_at' (default now()), 'completed_at' (nullable)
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
from typing import Any

# Wire authoritative V31 PioSOLVER UPI transport & provenance harvester
HORSE_V31_DIR = Path(__file__).resolve().parent.parent / "horse-solver-v31"
if str(HORSE_V31_DIR) not in sys.path:
    sys.path.insert(0, str(HORSE_V31_DIR))

from contract import parse_source_combo_order  # noqa: E402
from pio_upi import (  # noqa: E402
    COMBO_CARDS,
    PioError,
    PioProcess,
    analyze_node,
    harvest_node,
    parse_calc_results,
    parse_children,
    setup_commands,
)

ARTIFACT_NS = uuid.UUID("a92cb6ce-40b1-43e5-a71a-e8fd9d3ef2f8")
DATASET_KEY = "training-custom-queue-pio380"
MANIFEST_VERSION = "training-custom-queue-pio380.1"
VALID_STATUSES = {"queued", "running", "completed", "failed"}
TARGET_EXPLOITABILITY_FRACTION = 0.005  # <= 0.5% of pot
CHIPS_PER_BB = 100
POSTFLOP_SEAT_ORDER = ["SB", "BB", "UTG", "UTG1", "UTG2", "MP", "HJ", "CO", "BTN"]
PREFLOP_SEAT_ORDER = ["UTG", "UTG1", "UTG2", "MP", "HJ", "CO", "BTN", "SB", "BB"]
SEAT_ALIASES = {"LJ": "MP", "UTG+1": "UTG1", "UTG+2": "UTG2", "MP+1": "HJ"}
RANKS = "23456789TJQKA"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def canonical_json_bytes(obj: Any) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def resolve_pipeline_commit() -> str:
    env_commit = os.environ.get("PIPELINE_COMMIT", "").strip().lower()
    if len(env_commit) == 40 and all(c in "0123456789abcdef" for c in env_commit):
        return env_commit
    try:
        out = subprocess.check_output(
            ["git", "rev-parse", "HEAD"],
            cwd=str(Path(__file__).resolve().parent.parent.parent),
            text=True,
            timeout=5,
        ).strip().lower()
        if len(out) == 40:
            return out
    except Exception:
        pass
    return "0" * 40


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
    with urllib.request.urlopen(req, timeout=60) as resp:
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
        patch["completed_at"] = utc_now()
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
    if not pio_path.exists() or not pio_path.is_file():
        raise FileNotFoundError(f"PioSOLVER binary not found at {pio_path}")
    return hashlib.sha256(pio_path.read_bytes()).hexdigest()


def probe_pio_metadata(pio_path: Path) -> tuple[str, tuple[str, ...]]:
    """Query exact `show_version` and `show_hand_order` from the licensed Pio executable."""
    proc = subprocess.run(
        [str(pio_path)],
        cwd=str(pio_path.parent),
        input="set_end_string END\nshow_version\nshow_hand_order\nexit\n",
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    blocks = [block.strip() for block in proc.stdout.split("END") if block.strip()]
    if len(blocks) < 3:
        raise PioError("PioSOLVER 3.8.0 UPI probe failed to return version and hand order")
    version_lines = [line.strip() for line in blocks[1].splitlines() if line.strip()]
    version = version_lines[-1] if version_lines else ""
    if "3." not in version:
        raise PioError(f"Unsupported PioSOLVER version: {version!r}")
    hand_order = parse_source_combo_order(blocks[2])
    return version, hand_order


def normalize_seat(raw: str) -> str:
    seat = str(raw or "").strip().upper()
    return SEAT_ALIASES.get(seat, seat)


def _hand_strength_score(card_a: str, card_b: str) -> float:
    ra = RANKS.index(card_a[0])
    rb = RANKS.index(card_b[0])
    hi, lo = max(ra, rb), min(ra, rb)
    suited = card_a[1] == card_b[1]
    if hi == lo:
        return 55.0 + hi * 3.8
    gap = hi - lo
    base = hi * 3.1 + lo * 2.1 + (9.0 if suited else 0.0) - max(0, gap - 1) * 1.4
    if hi == 12 and suited:
        base += 6.0  # Axs wheel / nut flush potential
    return max(0.0, min(100.0, base))


def build_position_range(seat: str, pot_type: str, is_aggressor: bool, board_cards: set[str]) -> list[float]:
    """Generate a realistic 1,326-combo canonical range vector (board-blocked combos zeroed)."""
    base_thresholds = {
        "UTG": 60.0,
        "UTG1": 58.0,
        "UTG2": 56.0,
        "MP": 54.0,
        "HJ": 52.0,
        "CO": 47.0,
        "BTN": 40.0,
        "SB": 44.0,
        "BB": 38.0,
    }
    threshold = base_thresholds.get(seat, 50.0)
    if pot_type == "3bet":
        threshold += 14.0 if is_aggressor else 11.0
    elif pot_type == "4bet":
        threshold += 24.0 if is_aggressor else 22.0
    elif pot_type == "straddle":
        threshold -= 3.0

    weights: list[float] = []
    for c_low, c_high in COMBO_CARDS:
        if c_low in board_cards or c_high in board_cards:
            weights.append(0.0)
            continue
        score = _hand_strength_score(c_low, c_high)
        if score >= threshold:
            weights.append(1.0)
        elif score >= threshold - 4.0:
            weights.append(0.5)
        else:
            weights.append(0.0)
    if sum(weights) <= 0:
        raise PioError(f"Generated empty range for seat {seat} ({pot_type})")
    return weights


def build_postflop_tree_lines(pot_chips: int, eff_stack_chips: int) -> list[list[int]]:
    """Generate a clean, bounded PioSOLVER 3.8.0 postflop tree for fast <=0.5% solves."""
    p = max(CHIPS_PER_BB, int(pot_chips))
    s = max(CHIPS_PER_BB * 2, int(eff_stack_chips))
    b33 = max(CHIPS_PER_BB, min(s, int(round(p * 0.33 / 10.0) * 10)))
    b75 = max(CHIPS_PER_BB, min(s, int(round(p * 0.75 / 10.0) * 10)))
    r_small = min(s, max(b33 * 3, b33 + CHIPS_PER_BB))
    r_big = min(s, max(b75 * 3, b75 + CHIPS_PER_BB))

    lines: list[list[int]] = [
        [0, 0, 0, 0, 0, 0],  # check-through line across all 3 streets
        [b33, b33],
        [b75, b75],
        [0, b33, b33],
        [0, b75, b75],
        [0, 0, b33, b33],
        [0, 0, b75, b75],
        [0, 0, 0, b33, b33],
        [0, 0, 0, b75, b75],
        [0, 0, 0, 0, b75, b75],
        [0, 0, 0, 0, 0, b75, b75],
    ]
    if r_small < s:
        lines.append([b33, r_small, r_small])
        lines.append([0, b33, r_small, r_small])
    if r_big < s:
        lines.append([b75, r_big, r_big])
    lines.append([b75, s, s])
    lines.append([0, b75, s, s])
    return lines


def build_custom_scenario(job: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any], list[float], list[float]]:
    board_cards = [str(c).strip() for c in (job.get("board_cards") or []) if str(c).strip()]
    if len(board_cards) < 3 or len(board_cards) > 5 or len(set(board_cards)) != len(board_cards):
        raise ValueError("Board requires 3 to 5 unique valid cards")

    hero_seat = normalize_seat(str(job.get("hero_position") or "BTN"))
    villain_seat = normalize_seat(str(job.get("villain_position") or "BB"))
    if hero_seat not in POSTFLOP_SEAT_ORDER or villain_seat not in POSTFLOP_SEAT_ORDER or hero_seat == villain_seat:
        raise ValueError(f"Invalid positions: hero={hero_seat!r}, villain={villain_seat!r}")

    if POSTFLOP_SEAT_ORDER.index(hero_seat) < POSTFLOP_SEAT_ORDER.index(villain_seat):
        oop_seat, ip_seat = hero_seat, villain_seat
        hero_is_oop = True
    else:
        oop_seat, ip_seat = villain_seat, hero_seat
        hero_is_oop = False

    table_size = 9 if any(s in {"UTG1", "UTG2", "MP"} for s in (oop_seat, ip_seat)) else 6
    pot_type = str(job.get("pot_type") or "srp").strip().lower()
    if pot_type not in {"srp", "3bet", "4bet", "straddle"}:
        raise ValueError(f"Unsupported pot_type: {pot_type!r}")

    stack_depth = int(job.get("stack_depth") or 100)
    if stack_depth < 10 or stack_depth > 300:
        raise ValueError(f"Invalid stack_depth: {stack_depth}")

    in_hand = {oop_seat, ip_seat}
    dead_chips = (0 if "SB" in in_hand else 50) + (0 if "BB" in in_hand else 100)
    opener_seat = (
        oop_seat
        if PREFLOP_SEAT_ORDER.index(oop_seat) < PREFLOP_SEAT_ORDER.index(ip_seat)
        else ip_seat
    )
    defender_seat = ip_seat if opener_seat == oop_seat else oop_seat

    if pot_type == "3bet":
        open_chips = 250
        three_bet_chips = min(stack_depth * CHIPS_PER_BB // 3, 1000)
        pot_chips = 2 * three_bet_chips + dead_chips
        invested = three_bet_chips
        aggressor_seat = defender_seat
        preflop_line: dict[str, Any] = {
            "pot_type": "3bet",
            "opener": opener_seat,
            "open_chips": open_chips,
            "three_bettor": defender_seat,
            "three_bet_chips": three_bet_chips,
            "caller": opener_seat,
            "straddle_bb": 0,
        }
    elif pot_type == "4bet":
        open_chips = 250
        three_bet_chips = min(stack_depth * CHIPS_PER_BB // 4, 1000)
        four_bet_chips = min(stack_depth * CHIPS_PER_BB // 2, 2300)
        pot_chips = 2 * four_bet_chips + dead_chips
        invested = four_bet_chips
        aggressor_seat = opener_seat
        preflop_line = {
            "pot_type": "4bet",
            "opener": opener_seat,
            "open_chips": open_chips,
            "three_bettor": defender_seat,
            "three_bet_chips": three_bet_chips,
            "four_bettor": opener_seat,
            "four_bet_chips": four_bet_chips,
            "caller": defender_seat,
            "dead_chips": dead_chips,
        }
    elif pot_type == "straddle":
        open_chips = 500
        pot_chips = 2 * open_chips + dead_chips
        invested = open_chips
        aggressor_seat = opener_seat
        preflop_line = {
            "pot_type": "srp",
            "straddle_bb": 2,
            "straddler": defender_seat,
            "opener": opener_seat,
            "open_chips": open_chips,
            "caller": defender_seat,
        }
    else:
        open_chips = 250
        pot_chips = 2 * open_chips + dead_chips
        invested = open_chips
        aggressor_seat = opener_seat
        preflop_line = {
            "pot_type": "srp",
            "opener": opener_seat,
            "open_chips": open_chips,
            "caller": defender_seat,
        }

    eff_stack_chips = max(CHIPS_PER_BB * 2, stack_depth * CHIPS_PER_BB - invested)
    preflop_aggressor_player = 0 if aggressor_seat == oop_seat else 1

    rake_pct = max(0.0, min(0.10, float(job.get("rake_pct") or 0.0)))
    rake_cap_bb = max(0.0, min(10.0, float(job.get("rake_cap_bb") or 0.0)))
    rake_cap_chips = int(round(rake_cap_bb * CHIPS_PER_BB))

    flop_board = "".join(board_cards[:3])
    full_board = "".join(board_cards)
    if len(board_cards) == 3:
        node_path = "r:0" if hero_is_oop else "r:0:c"
    elif len(board_cards) == 4:
        turn_card = board_cards[3]
        node_path = f"r:0:c:c:{turn_card}" if hero_is_oop else f"r:0:c:c:{turn_card}:c"
    else:
        turn_card, river_card = board_cards[3], board_cards[4]
        node_path = (
            f"r:0:c:c:{turn_card}:c:c:{river_card}"
            if hero_is_oop
            else f"r:0:c:c:{turn_card}:c:c:{river_card}:c"
        )

    scenario_id = f"custom_{pot_type}_{oop_seat.lower()}_{ip_seat.lower()}_{stack_depth}bb_{full_board}"
    target_id = f"{scenario_id}:{node_path}"
    scenario: dict[str, Any] = {
        "scenario_id": scenario_id,
        "game_family": "cash",
        "objective": "cash_ev",
        "utility_context": "cash_ev",
        "table_size": table_size,
        "pot_type": "srp" if pot_type == "straddle" else pot_type,
        "oop_position": oop_seat,
        "ip_position": ip_seat,
        "preflop_aggressor_solver_player": preflop_aggressor_player,
        "chips_per_bb": CHIPS_PER_BB,
        "pot_chips": int(pot_chips),
        "effective_stack_chips": int(eff_stack_chips),
        "depth_bucket": stack_depth,
        "flop_board": flop_board,
        "rake": [rake_pct, rake_cap_chips],
        "solve_accuracy": TARGET_EXPLOITABILITY_FRACTION,
        "tree_lines": build_postflop_tree_lines(pot_chips, eff_stack_chips),
        "preflop_line": preflop_line,
    }

    line_info = analyze_node(
        node_path,
        root_pot_chips=scenario["pot_chips"],
        effective_stack_chips=scenario["effective_stack_chips"],
        preflop_aggressor=scenario["preflop_aggressor_solver_player"],
    )
    target: dict[str, Any] = {
        "target_id": target_id,
        "node": node_path,
        "board": full_board,
        "node_role": line_info.node_role,
        "facing_kind": line_info.facing_kind,
        "facing_size_bucket": line_info.facing_size_bucket,
        "expected_children": [],
    }

    flop_set = set(board_cards[:3])
    oop_range = build_position_range(oop_seat, pot_type, preflop_aggressor_player == 0, flop_set)
    ip_range = build_position_range(ip_seat, pot_type, preflop_aggressor_player == 1, flop_set)
    return scenario, target, oop_range, ip_range


def execute_custom_solve(
    pio: PioProcess,
    job: dict[str, Any],
    *,
    solver_version: str,
    binary_sha: str,
    hand_order_checksum: str,
    machine_id: str,
    pipeline_commit: str,
) -> tuple[dict[str, Any], dict[str, float]]:
    scenario, target, oop_range, ip_range = build_custom_scenario(job)
    commands = setup_commands(scenario, oop_range, ip_range)
    for cmd in commands:
        pio.command(cmd)

    summary = parse_calc_results(pio.command("calc_results"))
    exploitability_fraction = summary["exploitability_chips"] / scenario["pot_chips"]
    if exploitability_fraction > TARGET_EXPLOITABILITY_FRACTION + 1e-9:
        raise PioError(
            f"PioSOLVER stopped at {exploitability_fraction * 100:.3f}% pot exploitability "
            f"(exceeds <= 0.5% threshold)"
        )

    node_path = target["node"]
    children = parse_children(pio.command(f"show_children {node_path}"), node_path)
    target["expected_children"] = children

    manifest_payload = {
        "dataset_key": DATASET_KEY,
        "manifest_version": MANIFEST_VERSION,
        "job_id": str(job["id"]),
        "scenario": {k: v for k, v in scenario.items() if k != "tree_lines"},
        "tree_line_count": len(scenario["tree_lines"]),
    }
    manifest_checksum = sha256_hex(canonical_json_bytes(manifest_payload))
    range_bundle_checksum = sha256_hex(canonical_json_bytes({"OOP": oop_range, "IP": ip_range}))
    icm_bundle_checksum = sha256_hex(b"cash_ev:no_icm:custom_queue")

    harvested = harvest_node(
        pio.command,
        scenario,
        target,
        manifest_checksum=manifest_checksum,
        source_combo_order_checksum=hand_order_checksum,
        range_bundle_checksum=range_bundle_checksum,
        policy_export_schema="smarter-poker.pio-policy.v4",
        icm_model=None,
        icm_model_checksum=icm_bundle_checksum,
    )
    harvested["line_proof"]["preflop_line"] = scenario["preflop_line"]

    street = {6: "flop", 8: "turn", 10: "river"}[len(target["board"])]
    strategy_matrix_v2 = {
        "schema": "smarter-poker.pio-artifact.v31.1",
        "combo_order": "card=rank*4+suit; combo=b*(b-1)/2+a; 2c2d=0..AhAs=1325",
        "nodes": [harvested],
    }
    source_artifact_checksum = sha256_hex(canonical_json_bytes(strategy_matrix_v2))
    artifact_uuid = str(
        uuid.uuid5(ARTIFACT_NS, f"{DATASET_KEY}:{job['id']}:{manifest_checksum}:{target['target_id']}")
    )
    scenario_hash = (
        f"v31:{DATASET_KEY}:{scenario['scenario_id']}:{target['target_id']}:{manifest_checksum[:16]}"
    )[:512]
    now_iso = utc_now()
    game_type = "gto_v31_training_cash_raked" if scenario["rake"][0] > 0 else "gto_v31_training_cash"

    gold_row: dict[str, Any] = {
        "id": artifact_uuid,
        "scenario_hash": scenario_hash,
        "game_type": game_type,
        "stack_depth": int(scenario["depth_bucket"]),
        "street": street,
        "strategy_matrix_v2": strategy_matrix_v2,
        "solved_v2_at": now_iso,
        "quality_status": "validated",
        "solver_version": solver_version,
        "solver_binary_checksum": binary_sha,
        "machine_id": machine_id,
        "pipeline_commit": pipeline_commit,
        "manifest_version": MANIFEST_VERSION,
        "manifest_checksum": manifest_checksum,
        "source_artifact_checksum": source_artifact_checksum,
        "audited_at": now_iso,
    }
    metrics = {
        "exploitability_fraction": exploitability_fraction,
        "exploitability_pct": round(exploitability_fraction * 100.0, 4),
    }
    return gold_row, metrics


def insert_solved_spot(supabase_url: str, service_key: str, gold_row: dict[str, Any]) -> str:
    res = supabase_request(
        supabase_url,
        service_key,
        "POST",
        "/rest/v1/solved_spots_gold?on_conflict=id",
        payload=gold_row,
        prefer="return=representation,resolution=merge-duplicates",
    )
    if isinstance(res, list) and res and isinstance(res[0], dict) and res[0].get("id"):
        return str(res[0]["id"])
    return str(gold_row["id"])


def main() -> int:
    default_pio = os.environ.get("PIO_EXE_PATH", r"C:\PioSOLVER\PioSOLVER3-pro.exe")
    parser = argparse.ArgumentParser(description="Bounded M1/M2 Custom Solve Queue processor")
    parser.add_argument("--limit", type=int, default=5, help="Max queued spots per invocation")
    parser.add_argument("--pio", default=default_pio, help="Path to PioSOLVER3-pro.exe (or set PIO_EXE_PATH)")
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
    processed: list[dict[str, Any]] = []
    try:
        binary_sha = verify_pio_binary(pio_path)
        solver_version, hand_order = probe_pio_metadata(pio_path)
    except Exception as exc:
        # Fail closed when PIO_EXE_PATH is missing or UPI startup probe fails
        for job in jobs:
            job_id = str(job["id"])
            update_job_status(url, key, job_id, "failed", error_message=str(exc))
            processed.append({"jobId": job_id, "status": "failed", "error": str(exc)})
        print(json.dumps({"processed": processed, "machine": args.machine}, indent=2))
        return 1

    hand_order_checksum = sha256_hex(" ".join(hand_order).encode("utf-8"))
    pipeline_commit = resolve_pipeline_commit()

    try:
        with PioProcess(
            pio_path,
            expected_solver_version=solver_version,
            expected_hand_order=hand_order,
        ) as pio:
            for job in jobs:
                job_id = str(job["id"])
                board_cards = job.get("board_cards") or []
                if len(board_cards) < 3:
                    update_job_status(url, key, job_id, "failed", error_message="Board requires at least 3 flop cards")
                    processed.append({"jobId": job_id, "status": "failed", "error": "Board requires at least 3 flop cards"})
                    continue
                update_job_status(url, key, job_id, "running")
                try:
                    gold_row, metrics = execute_custom_solve(
                        pio,
                        job,
                        solver_version=solver_version,
                        binary_sha=binary_sha,
                        hand_order_checksum=hand_order_checksum,
                        machine_id=args.machine,
                        pipeline_commit=pipeline_commit,
                    )
                    artifact_id = insert_solved_spot(url, key, gold_row)
                    update_job_status(url, key, job_id, "completed", result_artifact_id=artifact_id)
                    processed.append({
                        "jobId": job_id,
                        "board": "".join(board_cards),
                        "binarySha": binary_sha[:16],
                        "artifactId": artifact_id,
                        "exploitabilityPct": metrics["exploitability_pct"],
                        "status": "completed",
                    })
                except Exception as exc:
                    update_job_status(url, key, job_id, "failed", error_message=str(exc))
                    processed.append({
                        "jobId": job_id,
                        "board": "".join(board_cards),
                        "binarySha": binary_sha[:16],
                        "status": "failed",
                        "error": str(exc),
                    })
    except Exception as exc:
        # Fail closed on process-level UPI crash for any still-unprocessed jobs
        done_ids = {item["jobId"] for item in processed}
        for job in jobs:
            job_id = str(job["id"])
            if job_id not in done_ids:
                update_job_status(url, key, job_id, "failed", error_message=str(exc))
                processed.append({"jobId": job_id, "status": "failed", "error": str(exc)})
        print(json.dumps({"processed": processed, "machine": args.machine}, indent=2))
        return 1

    print(json.dumps({"processed": processed, "machine": args.machine}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
