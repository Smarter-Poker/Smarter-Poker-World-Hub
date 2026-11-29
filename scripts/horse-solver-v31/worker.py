#!/usr/bin/env python3
"""Supervised M1/M2 worker for certified NLH V31 source artifacts."""

from __future__ import annotations

import argparse
import hashlib
import math
import os
import re
import threading
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from contract import (
    UUID,
    ApprovedManifest,
    ContractError,
    _json_bytes,
    COMBO_ORDER,
    ROOT_RANGES_SCHEMA,
    SERVING_CONTEXT_SCHEMA,
    SOLVE_QUALITY_SCHEMA,
    load_manifest,
    load_range_vector,
    policy_export_schema,
    serving_context_schema,
    sha256_file,
    validate_preflop_line,
)
from gateway import MAX_BODY_BYTES, GatewayClient, GatewayError, canonical_json
from pio_upi import (
    PioError,
    PioProcess,
    PioSetupSession,
    harvest_node,
    complete_node_state,
    convergence_summary,
    COMBO_CARDS,
    run_self_test,
    run_icm_activation_self_test,
    solve_scenario,
    validate_pipeline_imports,
    target_context,
)


ARTIFACT_NAMESPACE = uuid.UUID("a92cb6ce-40b1-43e5-a71a-e8fd9d3ef2f8")
HEX64 = re.compile(r"^[0-9a-f]{64}$")


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def atomic_json(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + f".{os.getpid()}.tmp")
    data = canonical_json(payload)
    with temporary.open("wb") as output:
        output.write(data)
        output.flush()
        os.fsync(output.fileno())
    os.replace(temporary, path)


def load_checkpoint(path: Path) -> dict[str, Any] | None:
    if not path.exists():
        return None

    try:
        raw = path.read_bytes()
        if len(raw) > MAX_BODY_BYTES:
            raise ContractError(
                f"artifact checkpoint exceeds the {MAX_BODY_BYTES}-byte gateway limit: {path}"
            )
        value = _json_bytes(raw, "artifact checkpoint")
    except ContractError:
        raise
    except OSError as error:
        raise ContractError(f"artifact checkpoint is unreadable: {path}") from error
    if not isinstance(value, dict):
        raise ContractError(f"artifact checkpoint is not an object: {path}")
    return value


def worker_heartbeat_receipt_is_valid(
    value: Any, machine: str, run_id: str, sequence: int
) -> bool:
    if not isinstance(value, dict) or value.get("accepted") is not True:
        return False
    if (
        value.get("machine_id") != machine
        or value.get("run_id") != run_id
        or isinstance(value.get("sequence"), bool)
        or value.get("sequence") != sequence
        or not isinstance(value.get("idempotent"), bool)
    ):
        return False
    base = {"accepted", "idempotent", "machine_id", "run_id", "sequence"}
    if value["idempotent"]:
        return set(value) == base
    if set(value) != base | {"rows_per_hour", "eta_at"}:
        return False
    rate = value["rows_per_hour"]
    eta = value["eta_at"]
    return (
        not isinstance(rate, bool)
        and isinstance(rate, (int, float))
        and math.isfinite(float(rate))
        and rate >= 0
        and (eta is None or (isinstance(eta, str) and 1 <= len(eta) <= 80))
    )


class WorkerHeartbeat:
    def __init__(self, client: GatewayClient, manifest: ApprovedManifest, machine: str, planned: int):
        self.client = client
        self.manifest = manifest
        self.machine = machine
        self.planned = planned
        self.run_id = str(uuid.uuid4())
        self.sequence = 0
        self.done = 0
        self.written = 0
        self.invalid = 0
        self.last_artifact_id: str | None = None
        self.last_artifact_checksum: str | None = None
        self._lock = threading.Lock()
        self._background_error: BaseException | None = None

    def pulse(self, state: str, phase_id: str, error_detail: str | None = None) -> Any:
        with self._lock:
            result = self.client.call(
                "worker_heartbeat",
                {
                    "run_id": self.run_id,
                    "sequence": self.sequence,
                    "phase_id": phase_id[:160],
                    "state": state,
                    "rows_planned": self.planned,
                    "rows_done": self.done,
                    "rows_written": self.written,
                    "invalid_rows": self.invalid,
                    "last_artifact_id": self.last_artifact_id,
                    "last_artifact_checksum": self.last_artifact_checksum,
                    "error_detail": error_detail[:2000] if error_detail else None,
                },
            )
            if not worker_heartbeat_receipt_is_valid(
                result, self.machine, self.run_id, self.sequence
            ):
                raise GatewayError("database returned an invalid worker-heartbeat receipt")
            self.sequence += 1
            return result

    def raise_background_error(self) -> None:
        if self._background_error is not None:
            raise GatewayError(f"heartbeat keepalive failed: {self._background_error}")

    @contextmanager
    def keepalive(self, state: str, phase_id: str, interval_seconds: float = 300) -> Iterator[None]:
        stop = threading.Event()

        def run() -> None:
            while not stop.wait(interval_seconds):
                try:
                    self.pulse(state, phase_id)
                except BaseException as error:
                    self._background_error = error
                    stop.set()

        self.pulse(state, phase_id)
        thread = threading.Thread(target=run, daemon=True)
        thread.start()
        try:
            yield
        finally:
            stop.set()
            thread.join(timeout=interval_seconds + 5)
        self.raise_background_error()


def artifact_id(manifest: ApprovedManifest, machine: str, target_id: str) -> str:
    key = f"{manifest.raw['dataset_key']}:{manifest.checksum}:{machine}:{target_id}"
    return str(uuid.uuid5(ARTIFACT_NAMESPACE, key))


def scenario_hash(manifest: ApprovedManifest, scenario_id: str, target_id: str) -> str:
    value = (
        f"v31:{manifest.raw['dataset_key']}:{scenario_id}:{target_id}:"
        f"{manifest.checksum[:16]}"
    )
    if len(value) > 512:
        raise ContractError("scenario hash exceeds the database contract")
    return value


def artifact_path(work_directory: Path, machine: str, target_id: str) -> Path:
    safe = target_id.replace(":", "_")
    return work_directory / "artifacts" / machine / f"{safe}.json"


def source_receipt_is_valid(receipt: Any, artifact: dict[str, Any]) -> bool:
    """Prove that the database acknowledged this exact source-row identity.

    The database adds its own canonical node checksum before calculating the
    source checksum, so the worker intentionally cannot reproduce that digest.
    It can and must still reject missing/extra fields, a substituted row id,
    an incorrect node count, or a non-boolean idempotency claim.
    """

    matrix = artifact.get("strategy_matrix_v2")
    nodes = matrix.get("nodes") if isinstance(matrix, dict) else None
    return (
        isinstance(receipt, dict)
        and set(receipt)
        == {"source_row_id", "source_artifact_checksum", "node_count", "idempotent"}
        and isinstance(receipt.get("source_row_id"), str)
        and UUID.fullmatch(receipt["source_row_id"]) is not None
        and receipt["source_row_id"] == artifact.get("id")
        and isinstance(receipt.get("source_artifact_checksum"), str)
        and HEX64.fullmatch(receipt["source_artifact_checksum"]) is not None
        and receipt["source_artifact_checksum"] != "0" * 64
        and isinstance(nodes, list)
        and not isinstance(receipt.get("node_count"), bool)
        and isinstance(receipt.get("node_count"), int)
        and receipt["node_count"] == len(nodes)
        and isinstance(receipt.get("idempotent"), bool)
    )


def mark_invalid(heartbeat: WorkerHeartbeat) -> None:
    """Count one attempted target that produced or contained invalid evidence."""
    heartbeat.done += 1
    heartbeat.invalid += 1


def complete_checkpoint_matches(node: dict[str, Any], scenario: dict[str, Any], target: dict[str, Any], *, icm_model: dict[str, Any] | None = None, icm_model_checksum: str | None = None) -> bool:
    try:
        if node.get("complete_public_state") != complete_node_state(scenario, target, icm_model=icm_model, icm_model_checksum=icm_model_checksum):
            return False
        ranges = node.get("solver_ranges")
        if not isinstance(ranges, dict) or set(ranges) != {"schema", "OOP", "IP"} or ranges["schema"] != "smarter-poker.pio-exact-node-ranges.v1":
            return False
        board = {target["board"][i:i+2] for i in range(0, len(target["board"]), 2)}
        for player in ("OOP", "IP"):
            values = ranges[player]
            if not isinstance(values, list) or len(values) != 1326:
                return False
            for index, value in enumerate(values):
                if type(value) not in (int, float) or not math.isfinite(value) or not 0 <= value <= 1 or (any(card in board for card in COMBO_CARDS[index]) and value != 0):
                    return False
        return True
    except (PioError, KeyError, TypeError, ValueError):
        return False


SOLVE_QUALITY_MEASURED = ("exploitability", "ev_oop", "ev_ip", "oop_mes", "ip_mes")
SOLVE_QUALITY_KEYS = {
    "schema", "accuracy_target_fraction_of_root_pot", "accuracy_command", "unit",
    "target_enforced_at_solve", "exploitability_fraction_of_root_pot", "exploitability_bb",
    *SOLVE_QUALITY_MEASURED,
}


def solve_quality(scenario: dict[str, Any], convergence: dict[str, float]) -> dict[str, Any]:
    """The accuracy that was asked for and the accuracy the solver reached.

    Chip and cash EV report chips. An ICM tree replaces chip utility with
    payout utility scaled by conserved chips / prize pool, so its figures are
    payout-normalized chips: comparable in size, not chip exploitability, and
    the solver's own stop is the only proof the target was met.
    """
    icm = scenario["objective"] == "icm"
    measured = {
        "exploitability": convergence["exploitability_chips"],
        "ev_oop": convergence["ev_oop_chips"],
        "ev_ip": convergence["ev_ip_chips"],
        "oop_mes": convergence["oop_mes_chips"],
        "ip_mes": convergence["ip_mes_chips"],
    }
    if any(type(value) not in (int, float) or not math.isfinite(value) for value in measured.values()) or measured["exploitability"] < 0:
        raise ContractError("solver returned no finite achieved exploitability")
    return {
        "schema": SOLVE_QUALITY_SCHEMA,
        "accuracy_target_fraction_of_root_pot": scenario["solve_accuracy"],
        "accuracy_command": "set_accuracy <fraction> fraction",
        "unit": "icm_payout_normalized_chips" if icm else "chips",
        "target_enforced_at_solve": not icm,
        "exploitability_fraction_of_root_pot": measured["exploitability"] / scenario["pot_chips"],
        "exploitability_bb": measured["exploitability"] / scenario["chips_per_bb"],
        **measured,
    }


def solve_quality_is_valid(value: Any, scenario: dict[str, Any]) -> bool:
    if not isinstance(value, dict) or set(value) != SOLVE_QUALITY_KEYS:
        return False
    numbers = [value[key] for key in (*SOLVE_QUALITY_MEASURED, "exploitability_fraction_of_root_pot", "exploitability_bb")]
    if any(type(number) not in (int, float) or not math.isfinite(number) for number in numbers):
        return False
    icm = scenario["objective"] == "icm"
    return (
        value["schema"] == SOLVE_QUALITY_SCHEMA
        and value["accuracy_target_fraction_of_root_pot"] == scenario["solve_accuracy"]
        and value["accuracy_command"] == "set_accuracy <fraction> fraction"
        and value["unit"] == ("icm_payout_normalized_chips" if icm else "chips")
        and value["target_enforced_at_solve"] is (not icm)
        and value["exploitability"] >= 0
        and value["exploitability_fraction_of_root_pot"] == value["exploitability"] / scenario["pot_chips"]
        and value["exploitability_bb"] == value["exploitability"] / scenario["chips_per_bb"]
        and (icm or value["exploitability_fraction_of_root_pot"] <= scenario["solve_accuracy"] + 1e-9)
    )


def serving_context(
    manifest: ApprovedManifest,
    scenario: dict[str, Any],
    target: dict[str, Any],
    quality: dict[str, Any] | None,
) -> dict[str, Any]:
    """Everything a consumer needs to place this solve, beside the v4 node.

    Root ranges are the approved input files in canonical combo order, exactly
    as they were handed to the solver (the node's `solver_ranges` are reach
    ranges at the decision, a different thing). `quality` is None only for
    rows solved before the achieved figure was recorded (the backfill).
    """
    model_id = scenario.get("icm_model_id")
    model = manifest.icm_models.get(model_id) if isinstance(model_id, str) else None
    if (scenario["objective"] == "icm") != (model is not None):
        raise ContractError("serving context needs the approved ICM model of an ICM scenario, and only then")
    icm = None
    if model is not None:
        snapshot = model["source_snapshot"]
        icm = {
            "model_id": model["model_id"],
            "source_snapshot_checksum": model["source_snapshot_checksum"],
            "utility_unit": snapshot["utility_unit"],
            "payouts": list(snapshot["payouts"]),
            "field_stacks_chips": list(snapshot["field_stacks_chips"]),
            "field_stack_semantics": "chips-behind-at-the-solve-root",
            "oop_index": snapshot["oop_index"],
            "ip_index": snapshot["ip_index"],
            "root_pot_chips": snapshot["root_pot_chips"],
            "chips_per_bb": scenario["chips_per_bb"],
            "payout_per_chip": model["payout_per_chip"],
        }
    return {
        "schema": SERVING_CONTEXT_SCHEMA,
        "manifest_checksum": manifest.checksum,
        "scenario_id": scenario["scenario_id"],
        "target_id": target["target_id"],
        "preflop": validate_preflop_line(scenario) if "preflop_line" in scenario else None,
        "root_ranges": {
            "schema": ROOT_RANGES_SCHEMA,
            "combo_order": COMBO_ORDER,
            "range_bundle_checksum": manifest.raw["range_bundle_checksum"],
            **{
                side: {
                    "path": scenario[f"{side.lower()}_range_path"],
                    "file_checksum": scenario[f"{side.lower()}_range_checksum"],
                    "position": scenario[f"{side.lower()}_position"],
                    "weights": load_range_vector(
                        manifest.input_root / scenario[f"{side.lower()}_range_path"]
                    ),
                }
                for side in ("OOP", "IP")
            },
        },
        "solve_quality": quality,
        "icm": icm,
    }


def serving_context_matches(
    value: Any, manifest: ApprovedManifest, scenario: dict[str, Any], target: dict[str, Any]
) -> bool:
    """A checkpoint's context must be this manifest's, with a real measurement."""
    try:
        if not isinstance(value, dict) or not solve_quality_is_valid(value.get("solve_quality"), scenario):
            return False
        return value == serving_context(manifest, scenario, target, value["solve_quality"])
    except (ContractError, KeyError, TypeError, ValueError):
        return False


def artifact_matches(
    artifact: dict[str, Any],
    manifest: ApprovedManifest,
    machine: str,
    scenario: dict[str, Any],
    target: dict[str, Any],
    *, selection_receipt: dict[str, Any] | None = None,
) -> bool:
    if selection_receipt is not None:
        from public_hist215 import digest as selection_digest
    expected_id = artifact_id(manifest, machine, target["target_id"])
    matrix = artifact.get("strategy_matrix_v2")
    nodes = matrix.get("nodes") if isinstance(matrix, dict) else None
    node = nodes[0] if isinstance(nodes, list) and len(nodes) == 1 else None
    serving = serving_context_schema(manifest.raw) is not None
    return (
        set(artifact) == {
            "id",
            "scenario_hash",
            "game_family",
            "stack_depth",
            "street",
            "solved_at",
            "strategy_matrix_v2",
        } | ({"serving_context"} if serving else set())
        and (not serving or serving_context_matches(artifact["serving_context"], manifest, scenario, target))
        and artifact.get("id") == expected_id
        and artifact.get("scenario_hash")
        == scenario_hash(manifest, scenario["scenario_id"], target["target_id"])
        and artifact.get("game_family") == scenario["game_family"]
        and artifact.get("stack_depth") == scenario["depth_bucket"]
        and artifact.get("street") == {6: "flop", 8: "turn", 10: "river"}.get(len(target["board"]))
        and isinstance(artifact.get("solved_at"), str)
        and isinstance(matrix, dict)
        and set(matrix) == ({"schema", "combo_order", "nodes", "selection_receipt", "selection_receipt_checksum"} if selection_receipt is not None else {"schema", "combo_order", "nodes"})
        and (selection_receipt is None or (matrix.get("selection_receipt") == selection_receipt and matrix.get("selection_receipt_checksum") == selection_digest(selection_receipt)))
        and matrix.get("schema") == "smarter-poker.pio-artifact.v31.1"
        and matrix.get("combo_order")
        == "card=rank*4+suit; combo=b*(b-1)/2+a; 2c2d=0..AhAs=1325"
        and isinstance(nodes, list)
        and len(nodes) == 1
        and isinstance(node, dict)
        and node.get("schema") == policy_export_schema(manifest.raw)
        and (policy_export_schema(manifest.raw) != "smarter-poker.pio-policy.v4" or complete_checkpoint_matches(node, scenario, target, icm_model=manifest.icm_models.get(scenario["icm_model_id"]), icm_model_checksum=manifest.raw["icm_model_checksum"]))
        and node.get("node") == target["node"]
        and isinstance(node.get("line_proof"), dict)
        and node["line_proof"].get("manifest_checksum") == manifest.checksum
        and node.get("source_combo_order_checksum")
        == manifest.raw["source_combo_order_checksum"]
        and node.get("range_bundle_checksum") == manifest.raw["range_bundle_checksum"]
    )


def make_artifact(
    manifest: ApprovedManifest,
    machine: str,
    scenario: dict[str, Any],
    target: dict[str, Any],
    node: dict[str, Any],
    quality: dict[str, Any] | None = None,
) -> dict[str, Any]:
    street = {6: "flop", 8: "turn", 10: "river"}.get(len(target["board"]))
    if street is None:
        raise ContractError("target board does not map to a postflop street")
    serving = serving_context_schema(manifest.raw) is not None
    if serving and quality is None:
        raise ContractError("a serving-context artifact needs the achieved solve quality")
    return {
        **({"serving_context": serving_context(manifest, scenario, target, quality)} if serving else {}),
        "id": artifact_id(manifest, machine, target["target_id"]),
        "scenario_hash": scenario_hash(
            manifest, scenario["scenario_id"], target["target_id"]
        ),
        "game_family": scenario["game_family"],
        "stack_depth": scenario["depth_bucket"],
        "street": street,
        "solved_at": utc_now(),
        "strategy_matrix_v2": {
            "schema": "smarter-poker.pio-artifact.v31.1",
            "combo_order": (
                "card=rank*4+suit; combo=b*(b-1)/2+a; 2c2d=0..AhAs=1325"
            ),
            "nodes": [node],
        },
    }


def artifact_upload_view(artifact: dict[str, Any], selection_seed: bytes | None) -> dict[str, Any]:
    """Transient authenticated transport view; never mutate persisted bytes."""
    if selection_seed is None:
        return artifact
    if type(selection_seed) is not bytes or len(selection_seed) != 32:
        raise ContractError("M2 transient seed has invalid length")
    return {**artifact, "selection_seed": selection_seed.hex()}


def verify_environment(manifest: ApprovedManifest, executable: Path) -> None:
    commit = os.environ.get("PIPELINE_COMMIT", "").strip().lower()
    approved_binary = os.environ.get("APPROVED_PIO_BINARY_CHECKSUM", "").strip().lower()
    if commit != manifest.raw["pipeline_commit"]:
        raise ContractError("PIPELINE_COMMIT does not match the approved manifest")
    if approved_binary != manifest.raw["solver_binary_checksum"]:
        raise ContractError("APPROVED_PIO_BINARY_CHECKSUM does not match the manifest")
    actual_binary = sha256_file(executable)
    if actual_binary != approved_binary:
        raise ContractError("PioSOLVER binary bytes do not match the approved checksum")


def ordered_scenarios(manifest: ApprovedManifest) -> list[dict[str, Any]]:
    scenarios = list(manifest.raw["scenarios"])
    self_test_id = manifest.raw["self_test"]["scenario_id"]
    return sorted(scenarios, key=lambda scenario: scenario["scenario_id"] != self_test_id)


def owned_targets(scenario: dict[str, Any], machine: str) -> list[dict[str, Any]]:
    """Return only the manifest targets assigned to this independent split."""

    if scenario.get("purpose", "harvest") == "self_test":
        return []
    return [target for target in scenario["targets"] if target["machine_id"] == machine]


def solver_self_test(pio: Any, manifest: ApprovedManifest) -> tuple[dict[str, Any], dict[str, float]]:
    scenarios = ordered_scenarios(manifest)
    self_test = manifest.raw["self_test"]
    self_scenario = next(
        scenario for scenario in scenarios if scenario["scenario_id"] == self_test["scenario_id"]
    )
    if any(scenario.get("objective") == "icm" and scenario.get("purpose", "harvest") == "harvest"
           for scenario in scenarios):
        run_icm_activation_self_test(pio)
    # Restore the actual self-test tree last. Legacy manifests may harvest
    # that scenario, so the private protocol fixture must never replace it.
    convergence = solve_scenario(pio, self_scenario, manifest)
    receipt = run_self_test(pio, self_scenario, self_test, convergence=convergence)
    return self_scenario, receipt


def print_self_test(receipt: dict[str, float]) -> None:
    print(
        "[v31-worker] self-test passed: "
        f"EV={receipt['weighted_policy_ev_bb']:.6f} bb, "
        f"exploitability={receipt['exploitability_pct']:.6f}"
    )


def harvest_artifact(
    pio: Any,
    manifest: ApprovedManifest,
    machine: str,
    scenario: dict[str, Any],
    target: dict[str, Any],
    *, selection_receipt: dict[str, Any] | None = None,
    quality_cache: dict[str, dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Harvest one target of the loaded tree into its checkpoint artifact.

    The normal worker and the M1 presolve shards share this one definition, so
    a presolved checkpoint is byte-for-byte the contract the worker would write.
    """
    node = harvest_node(
        pio,
        scenario,
        target,
        manifest_checksum=manifest.checksum,
        source_combo_order_checksum=manifest.raw["source_combo_order_checksum"],
        range_bundle_checksum=manifest.raw["range_bundle_checksum"],
        policy_export_schema=policy_export_schema(manifest.raw),
        icm_model=manifest.icm_models.get(scenario["icm_model_id"]),
        icm_model_checksum=manifest.raw["icm_model_checksum"],
        conditional_input_ranges={side: load_range_vector(manifest.input_root / scenario[side.lower() + "_range_path"]) for side in ("OOP", "IP")} if "conditional_history" in scenario else None,
    )
    quality = None
    if serving_context_schema(manifest.raw) is not None:
        # Measured on the tree this node was just read from; one calc_results
        # per scenario and process, whichever caller solved it.
        cache = quality_cache if quality_cache is not None else {}
        if scenario["scenario_id"] not in cache:
            cache[scenario["scenario_id"]] = solve_quality(scenario, convergence_summary(pio, scenario))
        quality = cache[scenario["scenario_id"]]
    artifact = make_artifact(manifest, machine, scenario, target, node, quality)
    if selection_receipt is not None:
        from public_hist215 import digest as selection_digest
        artifact["strategy_matrix_v2"]["selection_receipt"] = selection_receipt
        artifact["strategy_matrix_v2"]["selection_receipt_checksum"] = selection_digest(selection_receipt)
    return artifact


PRESOLVE_MAX_SHARDS = 4
PRESOLVE_MEASURED_SHARDS = 2  # 2026-11-11 M1 pilot: 2 Pio processes = ~1.85x; a third adds nothing.


def parse_presolve_shard(value: str) -> tuple[int, int]:
    """Parse ``K/N``: shard K (0-based) of N, with 1 <= N <= 4."""
    match = re.fullmatch(r"([0-9])/([0-9])", value.strip()) if isinstance(value, str) else None
    if match is None:
        raise argparse.ArgumentTypeError("--presolve-shard must be K/N, for example 0/2")
    shard, count = int(match.group(1)), int(match.group(2))
    if not 1 <= count <= PRESOLVE_MAX_SHARDS or not 0 <= shard < count:
        raise argparse.ArgumentTypeError(
            f"--presolve-shard needs 0 <= K < N <= {PRESOLVE_MAX_SHARDS}"
        )
    return shard, count


def presolve_shard_scenarios(
    manifest: ApprovedManifest, machine: str, shard: int, count: int
) -> list[tuple[dict[str, Any], list[dict[str, Any]]]]:
    """Deterministic disjoint scenario split; the union over K is the owned set.

    Whole scenarios are assigned (position in ordered_scenarios() modulo N), so
    each tree is solved by exactly one shard and never twice.
    """
    return [
        (scenario, owned_targets(scenario, machine))
        for index, scenario in enumerate(ordered_scenarios(manifest))
        if index % count == shard and owned_targets(scenario, machine)
    ]


def presolve(
    args: argparse.Namespace, manifest: ApprovedManifest, executable: Path
) -> dict[str, int]:
    """Solve-only M1 shard: write verified checkpoints, never touch the gateway.

    It constructs no GatewayClient, ingests nothing and sends no heartbeat. The
    normal worker run afterwards finds every checkpoint, solves nothing, and
    remains the single owner of ingest and the reconciled heartbeat.
    """
    shard, count = args.presolve_shard
    machine = args.machine
    plan = presolve_shard_scenarios(manifest, machine, shard, count)
    planned = sum(len(targets) for _, targets in plan)
    if planned <= 0:
        raise ContractError(f"presolve shard {shard}/{count} owns no {machine} targets")
    work_directory = Path(args.work_directory).resolve()
    work_directory.mkdir(parents=True, exist_ok=True)
    counts = {"planned": planned, "solved": 0, "skipped": 0}
    with PioProcess(
        executable,
        expected_solver_version=manifest.raw["solver_version"],
        expected_hand_order=manifest.source_combo_order,
    ) as process:
        pio = PioSetupSession(process.command)
        self_scenario, receipt = solver_self_test(pio, manifest)
        loaded_scenario = self_scenario["scenario_id"]
        print_self_test(receipt)
        quality_cache: dict[str, dict[str, Any]] = {}
        for scenario, targets in plan:
            pending = []
            for target in targets:
                prior = load_checkpoint(artifact_path(work_directory, machine, target["target_id"]))
                if prior is None:
                    pending.append(target)
                elif not artifact_matches(prior, manifest, machine, scenario, target):
                    raise ContractError(
                        f"checkpoint for {target['target_id']} belongs to another contract"
                    )
                else:
                    counts["skipped"] += 1
            if not pending:
                continue
            if loaded_scenario != scenario["scenario_id"]:
                solve_scenario(pio, scenario, manifest)
                loaded_scenario = scenario["scenario_id"]
            for target in pending:
                artifact = harvest_artifact(pio, manifest, machine, scenario, target,
                                            quality_cache=quality_cache)
                if not artifact_matches(artifact, manifest, machine, scenario, target):
                    raise ContractError(
                        f"presolved artifact for {target['target_id']} failed its contract check"
                    )
                atomic_json(artifact_path(work_directory, machine, target["target_id"]), artifact)
                counts["solved"] += 1
                print(
                    f"[v31-worker] presolve {shard}/{count} checkpointed {target['target_id']} "
                    f"({counts['solved'] + counts['skipped']}/{planned})"
                )
    print(
        f"[v31-worker] presolve shard {shard}/{count} complete: {counts['solved']} solved, "
        f"{counts['skipped']} already checkpointed, {planned} owned; no gateway was "
        "contacted, nothing was ingested and no heartbeat was sent"
    )
    return counts


def run(args: argparse.Namespace) -> None:
    presolve_shard = getattr(args, "presolve_shard", None)
    if presolve_shard is not None:
        if args.machine != "M1":
            raise ContractError("presolve shards are M1-only; M2 keeps its single held-out capture path")
        if any(getattr(args, k, None) for k in ("m2_model_builds", "m2_model_builds_checksum", "m2_seed_file")):
            raise ContractError("presolve shards refuse M2 selection inputs")
        if args.preflight_only or not args.work_directory:
            raise ContractError("presolve shards need --work-directory and exclude --preflight-only")
    script_root = Path(__file__).resolve().parents[2]
    expected_manifest = os.environ.get("APPROVED_MANIFEST_CHECKSUM", "")
    manifest = load_manifest(
        args.manifest,
        expected_checksum=expected_manifest,
        input_root=args.input_root,
        pipeline_root=script_root,
    )
    validate_pipeline_imports()
    needs_selection = manifest.raw.get("policy_representation") == "public_hist215_v1" and args.machine == "M2"
    selector_args = [getattr(args,k,None) for k in ("m2_model_builds","m2_model_builds_checksum","m2_seed_file")]
    if needs_selection and not args.preflight_only and not all(selector_args):
        raise ContractError("public215 M2 requires the complete frozen Linux model index and seed-file selector")
    if not needs_selection and any(selector_args):
        raise ContractError("M2 selector inputs are forbidden for this worker contract")
    executable_value = os.environ.get("PIO_EXE", "").strip()
    if not executable_value:
        raise ContractError("PIO_EXE must name the approved PioSOLVER executable")
    executable = Path(executable_value).expanduser().resolve()
    if not executable.exists() or not executable.is_file() or not os.access(executable, os.X_OK):
        raise ContractError("PIO_EXE is absent, not a regular file, or not executable")
    verify_environment(manifest, executable)
    planned = sum(
        len(owned_targets(scenario, args.machine))
        for scenario in manifest.raw["scenarios"]
    )
    if planned <= 0:
        raise ContractError(f"manifest assigns no targets to {args.machine}")

    if presolve_shard is not None:
        presolve(args, manifest, executable)
        return

    if args.preflight_only:
        with PioProcess(
            executable,
            expected_solver_version=manifest.raw["solver_version"],
            expected_hand_order=manifest.source_combo_order,
        ) as process:
            _, receipt = solver_self_test(PioSetupSession(process.command), manifest)
        print_self_test(receipt)
        print(
            f"[v31-worker] {args.machine} local preflight passed for {planned} assigned targets; "
            "no gateway was contacted and no source row was written"
        )
        return

    client = GatewayClient.from_environment(args.machine, manifest.provenance)
    contract = client.call("dataset_contract", {})
    if not isinstance(contract, dict):
        raise GatewayError("dataset contract response is not an object")
    state = contract.get("state")
    dataset_id = contract.get("dataset_id")
    if state not in {"building", "evaluating", "candidate", "active", "rejected", "retired"}:
        raise GatewayError("dataset contract returned an invalid state")
    if not isinstance(dataset_id, str) or not UUID.fullmatch(dataset_id):
        raise GatewayError("dataset contract returned no canonical dataset id")
    if state != "building":
        print(
            f"[v31-worker] dataset {manifest.raw['dataset_key']} is {state}; "
            "no source rows were changed"
        )
        return
    selection_receipt, selected_pairs, selection_seed = None, None, None
    if needs_selection:
        from public_hist215 import load_model_build_index, make_m2_selection_receipt, canonical_bytes, verify_model_freeze_authority
        models = load_model_build_index(args.m2_model_builds,
            expected_checksum=args.m2_model_builds_checksum, dataset_id=dataset_id,
            manifest={**manifest.raw,"_actual_manifest_checksum":manifest.checksum})
        authority=client.call("model_freeze_authority",{"dataset_id":dataset_id})
        verify_model_freeze_authority(authority,manifest=manifest.raw,dataset_id=dataset_id,model_builds=models)
        # Only after server-authoritative complete freeze AND local Linux receipt admission.
        seed_path=Path(args.m2_seed_file)
        if seed_path.is_symlink() or not seed_path.is_file():
            raise ContractError("M2 seed file must be a regular private file")
        with seed_path.open("rb") as seed_input:
            selection_seed=seed_input.read(33)
        selection_receipt,selected_pairs=make_m2_selection_receipt(manifest.raw,
            dataset_id=dataset_id,model_builds=models,seed=selection_seed)
        planned=len(selected_pairs)
        selection_path=Path(args.work_directory).resolve()/"m2-selection-receipt.json"
        prior_selection=load_checkpoint(selection_path)
        if prior_selection is not None and prior_selection!=selection_receipt:
            raise ContractError("M2 selection checkpoint belongs to another frozen model map")
        if prior_selection is None:atomic_json(selection_path,selection_receipt)
    heartbeat = WorkerHeartbeat(client, manifest, args.machine, planned)
    heartbeat.pulse("starting", "startup")
    work_directory = Path(args.work_directory).resolve()
    work_directory.mkdir(parents=True, exist_ok=True)
    loaded_scenario: str | None = None
    quality_cache: dict[str, dict[str, Any]] = {}

    try:
        with PioProcess(
            executable,
            expected_solver_version=manifest.raw["solver_version"],
            expected_hand_order=manifest.source_combo_order,
        ) as process:
            pio = PioSetupSession(process.command)
            scenarios = ordered_scenarios(manifest)
            self_scenario = next(
                scenario
                for scenario in scenarios
                if scenario["scenario_id"] == manifest.raw["self_test"]["scenario_id"]
            )
            with heartbeat.keepalive("self_test", f"self_test:{self_scenario['scenario_id']}"):
                _, receipt = solver_self_test(pio, manifest)
            loaded_scenario = self_scenario["scenario_id"]
            print_self_test(receipt)

            for scenario in scenarios:
                targets = owned_targets(scenario, args.machine)
                if selected_pairs is not None:
                    targets=[target for target in targets if (canonical_bytes(target_context(scenario,target)),target["board"]) in selected_pairs]
                if not targets:
                    continue
                checkpoints: dict[str, dict[str, Any] | None] = {}
                for target in targets:
                    try:
                        prior = load_checkpoint(
                            artifact_path(work_directory, args.machine, target["target_id"])
                        )
                    except ContractError:
                        mark_invalid(heartbeat)
                        raise
                    if prior is not None and not artifact_matches(
                        prior, manifest, args.machine, scenario, target, selection_receipt=selection_receipt
                    ):
                        mark_invalid(heartbeat)
                        raise ContractError(
                            f"checkpoint for {target['target_id']} belongs to another contract"
                        )
                    checkpoints[target["target_id"]] = prior
                if any(value is None for value in checkpoints.values()):
                    if loaded_scenario != scenario["scenario_id"]:
                        with heartbeat.keepalive("solving", f"solve:{scenario['scenario_id']}"):
                            solve_scenario(pio, scenario, manifest)
                        loaded_scenario = scenario["scenario_id"]
                for target in targets:
                    phase_id = f"harvest:{target['target_id']}"
                    artifact = checkpoints[target["target_id"]]
                    if artifact is None:
                        try:
                            with heartbeat.keepalive("harvesting", phase_id):
                                artifact = harvest_artifact(
                                    pio, manifest, args.machine, scenario, target,
                                    selection_receipt=selection_receipt,
                                    quality_cache=quality_cache,
                                )
                        except (ContractError, PioError):
                            mark_invalid(heartbeat)
                            raise
                        path = artifact_path(work_directory, args.machine, target["target_id"])
                        atomic_json(path, artifact)
                    try:
                        result = client.call(
                            "ingest_artifact", {"dataset_id": dataset_id, "artifact": artifact_upload_view(artifact,selection_seed)}
                        )
                    except GatewayError as error:
                        if error.status is not None and 400 <= error.status < 500 and error.status != 429:
                            mark_invalid(heartbeat)
                        raise
                    if not source_receipt_is_valid(result, artifact):
                        mark_invalid(heartbeat)
                        raise GatewayError("database returned an invalid source-artifact receipt")
                    source_id = result["source_row_id"]
                    source_checksum = result["source_artifact_checksum"]
                    heartbeat.done += 1
                    heartbeat.written += 1
                    heartbeat.last_artifact_id = source_id
                    heartbeat.last_artifact_checksum = source_checksum
                    heartbeat.pulse("harvesting", phase_id)
                    print(
                        f"[v31-worker] {args.machine} wrote {target['target_id']} "
                        f"({heartbeat.done}/{planned}, {source_checksum[:12]})"
                    )
        if heartbeat.done != planned or heartbeat.written != planned or heartbeat.invalid != 0:
            raise ContractError("worker counters did not reconcile at completion")
        heartbeat.pulse("completed", "completed")
    except BaseException as error:
        try:
            heartbeat.pulse("failed", "failed", str(error))
        except BaseException as heartbeat_error:
            print(f"[v31-worker] failed heartbeat was not accepted: {heartbeat_error}")
        raise


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("machine", choices=("M1", "M2"))
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--input-root", required=True)
    parser.add_argument("--work-directory")
    parser.add_argument("--preflight-only", action="store_true")
    parser.add_argument(
        "--presolve-shard",
        type=parse_presolve_shard,
        metavar="K/N",
        help=(
            "M1 solve-only shard K of N (N<=4; 2 is the measured optimum): writes "
            "verified checkpoints, never contacts the gateway; run the normal "
            "worker afterwards to ingest"
        ),
    )
    parser.add_argument("--m2-model-builds")
    parser.add_argument("--m2-model-builds-checksum")
    parser.add_argument("--m2-seed-file")
    args = parser.parse_args()
    if not args.preflight_only and not args.work_directory:
        parser.error("--work-directory is required unless --preflight-only is used")
    if args.presolve_shard is not None and args.preflight_only:
        parser.error("--presolve-shard and --preflight-only are mutually exclusive")
    return args


if __name__ == "__main__":
    try:
        run(parse_args())
    except (ContractError, GatewayError, PioError, OSError) as error:
        print(f"[v31-worker] FAILED: {error}")
        raise SystemExit(1) from error
