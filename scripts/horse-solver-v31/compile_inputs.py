#!/usr/bin/env python3
"""Compile supplied immutable solver inputs; never infer missing spot provenance.

Recipe v1 has ranges [{id,path,checksum,order_path,order_checksum,provenance}]
and models [{model_id,snapshot_path,snapshot_checksum}]. Range provenance names
origin (authored_reviewed or solver_export), source_reference, game_family,
table_size, depth_bucket, pot_type, player_position, action_line and reviewed_by.
Paths are relative to --source-root. Outputs are written into a NEW directory.
Recipe v2 adds complete supplied scenarios with table_start, preflop_line and
icm_source_snapshot. It validates the records against compiled ranges/models
and emits inputs/recorded-scenarios.json for prepare_bundle.py. It never fills
missing seats or adds an ante to an existing solve. Recipe v1 is unchanged.
ICM is evaluated at every reachable integer stack, preserving the exact source
snapshot and payout units. No network, gateway, solver, or credentials are used.
Payouts are absolute remaining funded places: a sole terminal elimination earns
the place behind all survivors (including guaranteed last-place Spin payouts).
No guaranteed-payout baseline is silently subtracted.
"""
from __future__ import annotations

import argparse
from functools import lru_cache
import hashlib
import json
import math
from pathlib import Path
import re

from contract import (ContractError, ICM_MODEL_CONTRACT, RANGE_BUNDLE_CONTRACT,
                      canonical_hand_order_tokens, load_range_vector,
                      parse_source_combo_order, _json_bytes, _validate_scenario,
                      RECORDED_SCENARIO_FIELDS, RECORDED_SCENARIOS_CONTRACT)

RECIPE_CONTRACT = "smarter-poker.horse-solver-v31-input-recipe.v1"
RECORDED_RECIPE_CONTRACT = "smarter-poker.horse-solver-v31-input-recipe.v2"
SNAPSHOT_CONTRACT = "smarter-poker.horse-solver-v31-icm-snapshot.v1"
PROVENANCE_KEYS = {"origin", "source_reference", "game_family", "table_size",
                   "depth_bucket", "pot_type", "player_position", "action_line", "reviewed_by"}


def encoded(value):
    return (json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n").encode()


def sha(payload):
    return hashlib.sha256(payload).hexdigest()


def exact(value, keys, label):
    if not isinstance(value, dict) or set(value) != keys:
        raise ContractError(f"{label} has missing or unknown fields")
    return value


def integer(value, label, minimum=0):
    if isinstance(value, bool) or not isinstance(value, int) or value < minimum:
        raise ContractError(f"{label} must be an integer >= {minimum}")
    return value


def identifier(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}", value):
        raise ContractError("input identifier is invalid")
    return value


def source_file(root, relative, checksum):
    if not isinstance(relative, str) or not relative or "\\" in relative:
        raise ContractError("source path must be relative POSIX text")
    parts = relative.split("/")
    if relative.startswith("/") or any(part in ("", ".", "..") for part in parts):
        raise ContractError("source path escapes root")
    path = root.joinpath(*parts)
    if not path.resolve().is_relative_to(root.resolve()):
        raise ContractError("source symlink escapes root")
    payload = path.read_bytes()
    if not isinstance(checksum, str) or not re.fullmatch("[0-9a-f]{64}", checksum) or sha(payload) != checksum:
        raise ContractError("source checksum differs from immutable recipe")
    return path, payload


def exact_icm(stacks, payouts, hero):
    """Malmuth-Harville finish expectation; no independent-opponent rescaling."""
    if stacks[hero] == 0:
        # Only the two solve actors exchange chips, so at most one actor can
        # bust at a terminal outcome. They finish immediately behind every
        # surviving field player and receive that funded place's payout.
        if sum(value == 0 for value in stacks) != 1:
            raise ContractError("simultaneous eliminations require an explicit finish-order model")
        place_index = sum(value > 0 for value in stacks)
        return float(payouts[place_index]) if place_index < len(payouts) else 0.0
    alive = tuple(index for index, value in enumerate(stacks) if value > 0)
    hero_local = alive.index(hero)
    values = tuple(stacks[index] for index in alive)
    prizes = tuple(payouts[:len(alive)])

    @lru_cache(None)
    def expectation(mask):
        rank = len(alive) - mask.bit_count()
        if rank >= len(prizes) or not mask & (1 << hero_local):
            return 0.0
        total = sum(value for index, value in enumerate(values) if mask & (1 << index))
        result = values[hero_local] / total * prizes[rank]
        for index, value in enumerate(values):
            if index != hero_local and mask & (1 << index):
                result += value / total * expectation(mask ^ (1 << index))
        return result

    return expectation((1 << len(alive)) - 1)


def compile_model(model_id, snapshot, source_path, checksum):
    exact(snapshot, {"contract", "utility_unit", "field_stacks_chips", "payouts", "oop_index", "ip_index", "root_pot_chips"}, "snapshot")
    if snapshot["contract"] != SNAPSHOT_CONTRACT or snapshot["utility_unit"] != "payout":
        raise ContractError("snapshot contract or utility unit is invalid")
    stacks, payouts = snapshot["field_stacks_chips"], snapshot["payouts"]
    if not isinstance(stacks, list) or not 2 <= len(stacks) <= 10:
        raise ContractError("exact ICM requires 2..10 live field players")
    stacks = [integer(value, "field stack", 1) for value in stacks]
    if not isinstance(payouts, list) or not 1 <= len(payouts) <= len(stacks):
        raise ContractError("payout count is invalid")
    if any(isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0 for value in payouts):
        raise ContractError("payout must be finite and nonnegative")
    if sum(payouts) <= 0 or any(a < b for a, b in zip(payouts, payouts[1:])):
        raise ContractError("payouts must descend and have a positive pool")
    oop, ip = integer(snapshot["oop_index"], "OOP index"), integer(snapshot["ip_index"], "IP index")
    if oop == ip or max(oop, ip) >= len(stacks):
        raise ContractError("snapshot actor indexes are invalid")
    pot = integer(snapshot["root_pot_chips"], "root pot", 1)
    effective = min(stacks[oop], stacks[ip])
    pair_total = stacks[oop] + stacks[ip] + pot
    conserved_total = sum(stacks) + pot
    points = []
    for player, hero, other in (("OOP", oop, ip), ("IP", ip, oop)):
        for final_stack in range(stacks[hero] - effective, stacks[hero] + effective + pot + 1):
            terminal = list(stacks)
            terminal[hero], terminal[other] = final_stack, pair_total - final_stack
            if terminal[other] < 0 or sum(terminal) != conserved_total:
                raise ContractError("terminal chip accounting is invalid")
            points.append({"player": player, "stack_chips": final_stack,
                           "utility": exact_icm(terminal, payouts, hero)})
    return {"model_id": model_id, "oop_stack_chips": stacks[oop], "ip_stack_chips": stacks[ip],
            "root_pot_chips": pot, "source_snapshot_path": source_path,
            "source_snapshot_checksum": checksum, "points": points}


def range_weight_text(value):
    """Shortest exact text of a range weight on the public215 decimal grid.

    `format(value, ".17g")` printed binary noise (0.0601 -> 0.060100000000000001),
    which no public215 consumer accepts: every ROOT weight must be an exact
    decimal multiple of 1e-12 in [0, 1]. repr() is the shortest text that
    round-trips the float, so a supplied 4-decimal weight stays 4 decimals.
    """
    from decimal import Decimal
    text = repr(float(value))
    if text.endswith(".0"):
        text = text[:-2]
    scaled = Decimal(text) * 10 ** 12
    if "e" in text.lower() or not (0 <= scaled <= 10 ** 12) or scaled != scaled.to_integral_value():
        raise ContractError("range weight is not an exact 12-place decimal in [0,1]: " + text)
    return text


# Range depth buckets. Cell contract v3 (dormant) adds 200 bb; it is used only
# when the caller asks for it (--cell-contract v3), never inferred from a label.
DEPTH_BUCKETS_V2 = (10, 20, 40, 80, 150)
DEPTH_BUCKETS_V3 = (*DEPTH_BUCKETS_V2, 200)


def compile_recipe(recipe_path, source_root, output_root, *, cell_contract=None):
    if cell_contract not in (None, "v3"):
        raise ContractError("cell contract must be v3 when requested")
    depth_buckets = DEPTH_BUCKETS_V3 if cell_contract == "v3" else DEPTH_BUCKETS_V2
    recipe_bytes = recipe_path.read_bytes()
    recipe = _json_bytes(recipe_bytes, "input recipe")
    recorded = isinstance(recipe, dict) and recipe.get("contract") == RECORDED_RECIPE_CONTRACT
    recipe = exact(recipe, {"contract", "ranges", "models"} | ({"scenarios"} if recorded else set()), "recipe")
    if recipe["contract"] not in (RECIPE_CONTRACT, RECORDED_RECIPE_CONTRACT) or not isinstance(recipe["ranges"], list) or not recipe["ranges"] or not isinstance(recipe["models"], list):
        raise ContractError("recipe needs supplied ranges and model array")
    outputs, receipts, range_files, models = {}, [], [], []
    range_provenance, normalized_models = {}, {}
    seen = set()
    canonical = {frozenset((token[:2], token[2:])): index for index, token in enumerate(canonical_hand_order_tokens())}
    for item in recipe["ranges"]:
        exact(item, {"id", "path", "checksum", "order_path", "order_checksum", "provenance"}, "range recipe")
        name = identifier(item["id"])
        if name in seen:
            raise ContractError("duplicate range identifier")
        seen.add(name)
        provenance = exact(item["provenance"], PROVENANCE_KEYS, "range provenance")
        if provenance["origin"] not in ("authored_reviewed", "solver_export"):
            raise ContractError("range origin must be explicit")
        for key in ("source_reference", "game_family", "pot_type", "player_position", "action_line", "reviewed_by"):
            if not isinstance(provenance[key], str) or not provenance[key].strip():
                raise ContractError(f"range provenance {key} is missing")
        if provenance["game_family"] not in ("cash", "spin", "tourney_ev", "tourney_icm") or provenance["pot_type"] not in ("limped", "srp", "3bet", "4bet_plus"):
            raise ContractError("range context is unsupported")
        if integer(provenance["table_size"], "table size", 2) > 10 or provenance["depth_bucket"] not in depth_buckets:
            raise ContractError("range table/depth is unsupported; do not relabel legacy inputs")
        path, raw = source_file(source_root, item["path"], item["checksum"])
        _, order_bytes = source_file(source_root, item["order_path"], item["order_checksum"])
        order = parse_source_combo_order(order_bytes.decode("utf-8"))
        weights, remapped = load_range_vector(path), [0.0] * 1326
        for token, weight in zip(order, weights):
            remapped[canonical[frozenset((token[:2], token[2:]))]] = weight
        relative = f"ranges/{name}.txt"
        payload = (" ".join(range_weight_text(value) for value in remapped) + "\n").encode()
        outputs[relative] = payload
        outputs[f"sources/ranges/{name}.source"] = raw
        outputs[f"sources/ranges/{name}.order"] = order_bytes
        range_files.append({"path": relative, "checksum": sha(payload)})
        range_provenance[relative] = provenance
        receipts.append({"kind": "range", "id": name, "source_checksum": sha(raw), "source_order_checksum": sha(order_bytes), "output_path": relative, "output_checksum": sha(payload), "provenance": provenance})
    seen = set()
    for item in recipe["models"]:
        exact(item, {"model_id", "snapshot_path", "snapshot_checksum"}, "model recipe")
        name = identifier(item["model_id"])
        if name in seen:
            raise ContractError("duplicate model identifier")
        seen.add(name)
        _, raw = source_file(source_root, item["snapshot_path"], item["snapshot_checksum"])
        relative = f"sources/models/{name}.json"
        snapshot = _json_bytes(raw, "ICM snapshot")
        model = compile_model(name, snapshot, relative, sha(raw))
        outputs[relative] = raw
        models.append(model)
        normalized_models[name] = {**model, "payout_per_chip": sum(snapshot["payouts"]) / (sum(snapshot["field_stacks_chips"]) + snapshot["root_pot_chips"])}
        receipts.append({"kind": "icm", "id": name, "source_path": relative, "source_checksum": sha(raw), "algorithm": "exact_malmuth_harville", "sampling": "every_reachable_integer_stack", "utility_unit": "payout", "conserved_chips": sum(snapshot["field_stacks_chips"]) + snapshot["root_pot_chips"]})
    outputs["ranges/range-bundle.json"] = encoded({"contract": RANGE_BUNDLE_CONTRACT, "files": range_files})
    outputs["inputs/icm-model.json"] = encoded({"contract": ICM_MODEL_CONTRACT, "models": models})
    if recorded:
        scenarios = recipe["scenarios"]
        if not isinstance(scenarios, list) or not scenarios:
            raise ContractError("recorded recipe requires supplied complete scenarios")
        range_checksums = {item["path"]: item["checksum"] for item in range_files}
        scenario_ids = set()
        for index, scenario in enumerate(scenarios):
            if not isinstance(scenario, dict) or not RECORDED_SCENARIO_FIELDS <= scenario.keys():
                raise ContractError("recorded recipe cannot infer absent full-table evidence")
            _validate_scenario(scenario, index, output_root, {}, normalized_models, False)
            if scenario["scenario_id"] in scenario_ids or scenario.get("cell_contract") != cell_contract:
                raise ContractError("recorded recipe repeats a scenario or disagrees with its requested cell contract")
            scenario_ids.add(scenario["scenario_id"])
            if scenario["objective"] == "icm" and scenario["icm_model_id"] not in normalized_models:
                raise ContractError("recorded recipe requires the supplied source model for every ICM scenario")
            for side in ("oop", "ip"):
                path = scenario[f"{side}_range_path"]
                if range_checksums.get(path) != scenario[f"{side}_range_checksum"]:
                    raise ContractError("recorded scenario range differs from the compiled input")
                provenance = range_provenance[path]
                if any(provenance[key] != scenario[key] for key in ("game_family", "table_size", "depth_bucket", "pot_type")) or provenance["player_position"] != scenario[f"{side}_position"]:
                    raise ContractError("recorded scenario range provenance differs from the supplied table context")
        relative = "inputs/recorded-scenarios.json"
        outputs[relative] = encoded({"contract": RECORDED_SCENARIOS_CONTRACT,
                                     "policy_export_schema": "smarter-poker.pio-policy.v4", "scenarios": scenarios})
        receipts.append({"kind": "recorded_scenarios", "output_path": relative,
                         "output_checksum": sha(outputs[relative]), "scenario_ids": [scenario["scenario_id"] for scenario in scenarios]})
    outputs["sources/input-recipe.json"] = recipe_bytes
    outputs["derivation-receipt.json"] = encoded({"contract": "smarter-poker.horse-solver-v31-input-derivation.v1", "recipe_checksum": sha(recipe_bytes), "approved": False, "derivations": receipts, "files": [{"path": path, "checksum": sha(payload)} for path, payload in sorted(outputs.items())],
                                                  **({"cell_contract": "v3"} if cell_contract == "v3" else {})})
    # Compute and validate everything before claiming the write-once directory.
    output_root.mkdir(parents=True, exist_ok=False)
    for relative, payload in sorted(outputs.items()):
        destination = output_root / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        with destination.open("xb") as handle:
            handle.write(payload)
    return {"approved": False, "ranges": len(range_files), "models": len(models), "receipt_checksum": sha(outputs["derivation-receipt.json"]),
            **({"recorded_scenarios": len(recipe["scenarios"])} if recorded else {})}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--recipe", type=Path, required=True)
    parser.add_argument("--source-root", type=Path, required=True)
    parser.add_argument("--output-root", type=Path, required=True)
    parser.add_argument("--cell-contract", choices=["v3"], default=None,
                        help="cell contract v3 (dormant): also admit 200 bb range provenance")
    args = parser.parse_args()
    try:
        print(json.dumps(compile_recipe(args.recipe, args.source_root, args.output_root, cell_contract=args.cell_contract), sort_keys=True))
    except (ContractError, OSError, UnicodeError, ValueError) as error:
        parser.exit(1, f"Input compilation refused: {error}\n")


if __name__ == "__main__":
    main()
