#!/usr/bin/env python3
"""Rebuild the serving context of solves that were ingested without one.

Nothing is solved and nothing is written to a database: this reads one approved
manifest and its approved input directory (the same bytes M1 and M2 solved
from) and writes one JSON line per harvested target.

Why this works without re-solving. The missing fields were inputs, and every
input is byte-pinned: the manifest by `--expected-manifest-checksum` (compare
it with `manifest_checksum` on the rows in `solved_spots_gold`), the range
bundle, every range file and the ICM model and snapshots by the checksums
inside that manifest. The row each record belongs to is not guessed either:
`worker.artifact_id` derives the row id from the dataset key, the manifest
checksum, the machine and the target, and that id is `solved_spots_gold.id`.

What it cannot recover.
  * Achieved exploitability. The worker measured it and threw it away, so a
    backfilled record says `exploitability: null`. For cash and chip EV the
    worker refused any solve above the accuracy target, so the target is a
    proven upper bound; for ICM it is the solver's own stop, unproven.
  * The preflop line. Old manifests never held one. Supply reviewed lines with
    `--preflop-lines` (a JSON object: scenario_id -> preflop_line); each is
    replayed against its scenario's solved pot exactly as a new manifest's
    would be. A scenario without one is written with `preflop: null`.

Not every manifest target was solved (M2 solves a blind selection), so a record
whose id has no row in `solved_spots_gold` is simply not applied.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Iterator

from contract import SOLVE_QUALITY_SCHEMA, ApprovedManifest, ContractError, load_manifest
from gateway import canonical_json
from worker import artifact_id, scenario_hash, serving_context


def unmeasured_quality(scenario: dict[str, Any]) -> dict[str, Any]:
    icm = scenario["objective"] == "icm"
    return {
        "schema": SOLVE_QUALITY_SCHEMA,
        "accuracy_target_fraction_of_root_pot": scenario["solve_accuracy"],
        "accuracy_command": "set_accuracy <fraction> fraction",
        "unit": "icm_payout_normalized_chips" if icm else "chips",
        "target_enforced_at_solve": not icm,
        "exploitability": None,
        "exploitability_recorded": False,
    }


def backfill_records(
    manifest: ApprovedManifest, preflop_lines: dict[str, Any] | None = None
) -> Iterator[dict[str, Any]]:
    lines = preflop_lines or {}
    known = {scenario["scenario_id"] for scenario in manifest.raw["scenarios"]}
    unknown = sorted(set(lines) - known)
    if unknown:
        raise ContractError(f"preflop lines name scenarios this manifest does not have: {unknown[:3]}")
    for scenario in manifest.raw["scenarios"]:
        if scenario.get("purpose", "harvest") != "harvest":
            continue
        if "preflop_line" not in scenario and scenario["scenario_id"] in lines:
            scenario = {**scenario, "preflop_line": lines[scenario["scenario_id"]]}
        for target in scenario["targets"]:
            yield {
                "source_row_id": artifact_id(manifest, target["machine_id"], target["target_id"]),
                "scenario_hash": scenario_hash(manifest, scenario["scenario_id"], target["target_id"]),
                "dataset_key": manifest.raw["dataset_key"],
                "machine_id": target["machine_id"],
                "origin": "backfill",
                "serving_context": serving_context(manifest, scenario, target, unmeasured_quality(scenario)),
            }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--input-root", required=True)
    parser.add_argument("--expected-manifest-checksum", required=True,
                        help="manifest_checksum of the rows in solved_spots_gold")
    parser.add_argument("--preflop-lines", help="reviewed JSON object: scenario_id -> preflop_line")
    parser.add_argument("--output", required=True, help="new JSON-lines file; never overwritten")
    args = parser.parse_args()
    try:
        # The producer commit of an old round is not this checkout, so the
        # pipeline-bytes pin is not re-checked; every INPUT pin still is.
        manifest = load_manifest(args.manifest, expected_checksum=args.expected_manifest_checksum,
                                 input_root=args.input_root, pipeline_root=Path(__file__).resolve().parents[2],
                                 verify_pipeline=False)
        lines = json.loads(Path(args.preflop_lines).read_text(encoding="utf-8")) if args.preflop_lines else None
        if lines is not None and not isinstance(lines, dict):
            raise ContractError("--preflop-lines must be a JSON object")
        count = with_line = 0
        with Path(args.output).open("xb") as output:
            for record in backfill_records(manifest, lines):
                output.write(canonical_json(record) + b"\n")
                count += 1
                with_line += record["serving_context"]["preflop"] is not None
    except (ContractError, OSError, ValueError) as error:
        print(f"[v31-backfill] FAILED: {error}")
        return 1
    print(f"[v31-backfill] {count} records for {manifest.raw['dataset_key']} "
          f"({with_line} with a reviewed preflop line, 0 with a measured exploitability); "
          "nothing was solved and no database was contacted")
    return 0


if __name__ == "__main__":
    sys.exit(main())
