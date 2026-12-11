"""Fail-closed manifest and input validation for the certified V31 solver farm."""

from __future__ import annotations

import hashlib
import base64
import binascii
import json
import math
import re
import uuid as uuidlib
from dataclasses import dataclass, field
from copy import deepcopy
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Any, Iterable


MANIFEST_CONTRACT = "smarter-poker.horse-solver-v31-manifest.v1"
RANGE_BUNDLE_CONTRACT = "smarter-poker.horse-solver-v31-range-bundle.v1"
ICM_MODEL_CONTRACT = "smarter-poker.horse-solver-v31-icm-model.v2"
INPUT_BUNDLE_CONTRACT = "smarter-poker.horse-solver-v31-input-bundle.v2"
COMBO_ORDER = "card=rank*4+suit; combo=b*(b-1)/2+a; 2c2d=0..AhAs=1325"
HEX40 = re.compile(r"^[0-9a-f]{40}$")
HEX64 = re.compile(r"^[0-9a-f]{64}$")
UUID = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"
)
SAFE_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.:-]{1,159}$")
DATASET_KEY = re.compile(r"^[a-z0-9][a-z0-9._:-]{2,127}$")
SAFE_PATH = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]{1,255}$")
CARD = re.compile(r"^[2-9TJQKA][cdhs]$")
NODE = re.compile(r"^r:0(?::(?:c|f|b[1-9][0-9]{0,78}|[2-9TJQKA][cdhs]))*$")
ACTION = re.compile(r"^(?:c|f|b[1-9][0-9]{0,78})$")
BUNDLE_VERSION = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$")
JSON_NUMBER = re.compile(
    r"^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?$"
)
REQUIRED_PIPELINE_FILES = frozenset(
    {
        "scripts/horse-solver-v31/contract.py",
        "scripts/horse-solver-v31/gateway.py",
        "scripts/horse-solver-v31/pio_upi.py",
        "scripts/horse-solver-v31/prepare_bundle.py",
        "scripts/horse-solver-v31/worker.py",
        "scripts/horse-solver-v31/compactor.py",
    }
)

ROOT_KEYS = {
    "contract",
    "enabled",
    "dataset_key",
    "manifest_version",
    "pipeline_commit",
    "pipeline_bundle_checksum",
    "pipeline_files",
    "solver_version",
    "solver_binary_checksum",
    "range_bundle_path",
    "range_bundle_checksum",
    "source_combo_order_path",
    "source_combo_order_checksum",
    "icm_model_path",
    "icm_model_checksum",
    "input_bundle_id",
    "input_bundle_checksum",
    "quality_gates",
    "self_test",
    "scenarios",
}
PUBLIC215_PIPELINE_CONTRACT = "smarter-poker.horse-solver-v31-pipeline.public215.v1"
PUBLIC215_PIPELINE_FILES = REQUIRED_PIPELINE_FILES | {
    "scripts/horse-solver-v31/public_hist215.py",
    "scripts/horse-solver-v31/public_hist215_feature_descriptor.json",
    "scripts/horse-solver-v31/final_public215_training.py",
}
PUBLIC215_MANIFEST_FIELDS = {"pipeline_contract_version", "policy_representation", "public215_contexts", "public215_template_files", "public215_protocols", "public215_protocol_files"}
PUBLIC215_FEATURE_CONTRACT_VERSIONS = frozenset({"holdem-public-hist215-v1", "holdem-public-hist215-v2", "holdem-public-hist215-v3"})
FEATURE_CONTRACT_VERSIONS = frozenset({"rank-suit-count-v1", "holdem-board-relative-v2"}) | PUBLIC215_FEATURE_CONTRACT_VERSIONS


def required_pipeline_files(value: dict[str, Any]) -> frozenset[str]:
    if "pipeline_contract_version" not in value:
        if any(k in value for k in PUBLIC215_MANIFEST_FIELDS - {"pipeline_contract_version"}) or value.get("feature_contract_version") in PUBLIC215_FEATURE_CONTRACT_VERSIONS:
            raise ContractError("public215 requires explicit pipeline contract")
        return REQUIRED_PIPELINE_FILES
    if value["pipeline_contract_version"] != PUBLIC215_PIPELINE_CONTRACT or value.get("policy_representation") != "public_hist215_v1" or value.get("feature_contract_version") not in PUBLIC215_FEATURE_CONTRACT_VERSIONS or policy_export_schema(value) != "smarter-poker.pio-policy.v4" or not PUBLIC215_MANIFEST_FIELDS <= value.keys():
        raise ContractError("invalid public215 pipeline identity")
    return PUBLIC215_PIPELINE_FILES



def feature_contract_version(value: dict[str, Any]) -> str:
    """Omission is legacy only; an explicit unknown version is never inferred."""
    version = value.get("feature_contract_version", "rank-suit-count-v1")
    if not isinstance(version, str) or version not in FEATURE_CONTRACT_VERSIONS:
        raise ContractError("unknown feature_contract_version")
    return version


PUBLIC215_FEATURE_CONTRACT_V3 = "holdem-public-hist215-v3"


def require_feature_and_cell_contracts_agree(feature_version: Any, cell_contracts: Any) -> None:
    """Feature contract holdem-public-hist215-v3 and cell contract v3 are tied both ways.

    `cell_contracts` lists each scenario's (or registered cell's) declared cell
    contract, None for v2. hist215-v3 needs every one to be v3 (a large-bet or
    donk cell must carry its line-keyed v3 key), and a v3 one may not sit under
    the older public215 feature contracts (hist215-v1 or v2 have no category
    for its "big" facing bucket or "donk" role). Club Arena enforces the same
    in the engine (gtoV31FeatureContractVersion) and at dataset insert
    (fn_gto_v31_dataset_matches_registration). Matrix contracts are unaffected.
    """
    contracts = list(cell_contracts)
    if feature_version == PUBLIC215_FEATURE_CONTRACT_V3 and (not contracts or any(c != "v3" for c in contracts)):
        raise ContractError("feature contract holdem-public-hist215-v3 requires cell contract v3 on every scenario and cell")
    if feature_version in PUBLIC215_FEATURE_CONTRACT_VERSIONS - {PUBLIC215_FEATURE_CONTRACT_V3} and any(c is not None for c in contracts):
        raise ContractError("cell contract v3 requires feature contract holdem-public-hist215-v3, not " + str(feature_version))


def manifest_keys(value: Any) -> set[str]:
    return ROOT_KEYS | {key for key in ("feature_contract_version", "policy_export_schema", *PUBLIC215_MANIFEST_FIELDS) if isinstance(value, dict) and key in value}


def policy_export_schema(value: dict[str, Any]) -> str:
    if "policy_export_schema" not in value:
        return "smarter-poker.pio-policy.v3"
    if value["policy_export_schema"] != "smarter-poker.pio-policy.v4":
        raise ContractError("unknown policy_export_schema")
    return value["policy_export_schema"]
FILE_KEYS = {"path", "checksum"}
SCENARIO_KEYS = {
    "scenario_id",
    "game_family",
    "objective",
    "utility_context",
    "table_size",
    "pot_type",
    "oop_position",
    "ip_position",
    "depth_bucket",
    "preflop_aggressor_solver_player",
    "flop_board",
    "pot_chips",
    "effective_stack_chips",
    "chips_per_bb",
    "rake",
    "icm_model_id",
    "oop_range_path",
    "oop_range_checksum",
    "ip_range_path",
    "ip_range_checksum",
    "tree_lines",
    "solve_accuracy",
    "targets",
}
ICM_ROOT_KEYS = {"contract", "models"}
ICM_MODEL_KEYS = {"model_id", "oop_stack_chips", "ip_stack_chips", "points",
                  "root_pot_chips", "source_snapshot_path", "source_snapshot_checksum"}
ICM_POINT_KEYS = {"player", "stack_chips", "utility"}
TARGET_KEYS = {
    "target_id",
    "machine_id",
    "node",
    "board",
    "node_role",
    "facing_kind",
    "facing_size_bucket",
    "expected_children",
}
SELF_TEST_KEYS = {
    "scenario_id",
    "node",
    "solver_player",
    "expected_children",
    "weighted_policy_ev_min_bb",
    "weighted_policy_ev_max_bb",
    "max_exploitability_pct",
}
POSITIONS_BY_TABLE = {
    2: {"SB", "BB"},
    3: {"SB", "BB", "BTN"},
    4: {"SB", "BB", "CO", "BTN"},
    5: {"SB", "BB", "HJ", "CO", "BTN"},
    6: {"SB", "BB", "UTG", "HJ", "CO", "BTN"},
    7: {"SB", "BB", "UTG", "MP", "HJ", "CO", "BTN"},
    8: {"SB", "BB", "UTG", "UTG1", "MP", "HJ", "CO", "BTN"},
    9: {"SB", "BB", "UTG", "UTG1", "UTG2", "MP", "HJ", "CO", "BTN"},
    10: {"SB", "BB", "UTG", "UTG1", "UTG2", "UTG3", "MP", "HJ", "CO", "BTN"},
}


class ContractError(ValueError):
    """The approved manifest or one of its pinned files is not trustworthy."""


def validate_postflop_positions(scenario: dict[str, Any]) -> None:
    """Pio player zero acts first postflop, independent of preflop aggressor.

    Heads-up SB is the Button and acts LAST postflop; multiway dealt-table
    blind order is SB then BB. Never repair approved inputs by relabeling.
    """
    size = scenario.get('table_size')
    if isinstance(size, bool) or not isinstance(size, int) or size not in POSITIONS_BY_TABLE:
        raise ContractError('invalid postflop table size')
    oop, ip = scenario.get('oop_position'), scenario.get('ip_position')
    allowed = POSITIONS_BY_TABLE[size]
    if not isinstance(oop, str) or not isinstance(ip, str) or oop not in allowed or ip not in allowed or oop == ip:
        raise ContractError('invalid postflop positions')
    order = ['BB', 'SB'] if size == 2 else ['SB','BB','UTG','UTG1','UTG2','UTG3','MP','HJ','CO','BTN']
    if order.index(oop) >= order.index(ip):
        raise ContractError('Pio OOP/IP contradict physical postflop action order')


JSON_MAX_SAFE_INTEGER = (1 << 53) - 1
RECORDED_SCENARIO_FIELDS = frozenset({"table_start", "preflop_line", "icm_source_snapshot"})
RECORDED_SCENARIOS_CONTRACT = "smarter-poker.horse-solver-v31-recorded-scenarios.v1"
RECORDED_LINE_PROOF_SCHEMA = "smarter-poker.pio-line-proof.v2"
RECORDED_PREFLOP_ORDER = {
    2: ("SB", "BB"),
    3: ("BTN", "SB", "BB"),
    4: ("CO", "BTN", "SB", "BB"),
    5: ("HJ", "CO", "BTN", "SB", "BB"),
    6: ("UTG", "HJ", "CO", "BTN", "SB", "BB"),
    7: ("UTG", "MP", "HJ", "CO", "BTN", "SB", "BB"),
}


def validate_recorded_table_source(
    scenario: dict[str, Any], *, icm_model: dict[str, Any] | None = None,
    require_icm_model: bool = False,
) -> dict[str, Any] | None:
    """Validate supplied pre-hand evidence without filling or changing a solve.

    This opt-in version covers a single raise and call at a 2..7-seat table.
    Effective Pio stacks remain symmetric; actual seat stacks are recorded
    independently and may differ. An ICM field snapshot is chips BEHIND after
    the recorded preflop contributions, never a substitute for table_start.
    """
    present = RECORDED_SCENARIO_FIELDS.intersection(scenario)
    if not present:
        return None
    if present != RECORDED_SCENARIO_FIELDS:
        raise ContractError("recorded source requires table_start, preflop_line and icm_source_snapshot together")
    size = scenario.get("table_size")
    if type(size) is not int or size not in RECORDED_PREFLOP_ORDER or scenario.get("pot_type") != "srp":
        raise ContractError("recorded source v2 supports only 2..7-seat single-raised pots")
    if any(key in scenario for key in ("conditional_root_action", "conditional_history", "subgame_inputs")) or scenario.get("range_construction") in ("forced", "subgame"):
        raise ContractError("recorded source v2 requires an unforced original flop-root solve")
    validate_postflop_positions(scenario)
    order = RECORDED_PREFLOP_ORDER[size]

    def chips(value: Any, label: str, minimum: int = 0) -> int:
        if type(value) is not int or not minimum <= value <= JSON_MAX_SAFE_INTEGER:
            raise ContractError(f"recorded source {label} must be an exact safe integer >= {minimum}")
        return value

    bb = chips(scenario.get("chips_per_bb"), "chips_per_bb", 2)
    if bb % 2:
        raise ContractError("recorded source requires an integral half-big-blind")
    family, objective = scenario.get("game_family"), scenario.get("objective")
    if family not in ("cash", "spin", "tourney_ev", "tourney_icm"):
        raise ContractError("recorded source game family is unsupported")
    expected_ante = 0 if family == "cash" else bb
    table = _exact_keys(scenario["table_start"], {"schema", "chips_per_bb", "big_blind_ante_chips", "seats"}, "table_start")
    if table["schema"] != "smarter-poker.pio-table-start.v1" or chips(table["chips_per_bb"], "table BB", 2) != bb or chips(table["big_blind_ante_chips"], "BB ante") != expected_ante:
        raise ContractError("recorded source table blind/ante disagrees with the scenario")
    seats = table["seats"]
    if not isinstance(seats, list) or len(seats) != size:
        raise ContractError("recorded source requires every table seat")
    by_position = {}
    for raw in seats:
        seat = _exact_keys(raw, {"position", "starting_chips"} | ({"icm_field_index"} if objective == "icm" else set()), "recorded seat")
        position = seat["position"]
        if not isinstance(position, str) or position not in order or position in by_position:
            raise ContractError("recorded source seat positions must be complete and unique")
        chips(seat["starting_chips"], "starting stack", 1)
        by_position[position] = seat
    if len({seat["starting_chips"] for seat in seats}) != size:
        raise ContractError("recorded source requires distinct starting stacks")
    chips(sum(seat["starting_chips"] for seat in seats), "total table starting chips", 1)
    preflop = _exact_keys(scenario["preflop_line"], {"pot_type", "opener", "open_chips", "caller", "ante_chips"}, "recorded preflop line")
    opener, caller = preflop["opener"], preflop["caller"]
    positions = [scenario["oop_position"], scenario["ip_position"]]
    aggressor = scenario.get("preflop_aggressor_solver_player")
    if preflop["pot_type"] != "srp" or not isinstance(opener, str) or not isinstance(caller, str) or opener == caller or {opener, caller} != set(positions) or order.index(opener) >= order.index(caller) or type(aggressor) is not int or aggressor not in (0, 1) or positions[aggressor] != opener:
        raise ContractError("recorded source opener/caller or preflop aggressor is inconsistent")
    opened = chips(preflop["open_chips"], "opening raise", 2 * bb)
    if chips(preflop["ante_chips"], "preflop ante") != expected_ante:
        raise ContractError("recorded preflop ante disagrees with the full BB ante")
    # All other seats fold after posting their blind. The BB ante is dead,
    # charged exactly once in addition to that seat's live contribution.
    commitments = {position: (opened if position in positions else bb // 2 if position == "SB" else bb if position == "BB" else 0) + (expected_ante if position == "BB" else 0) for position in order}
    pot = chips(sum(commitments.values()), "root pot", 1)
    if chips(scenario.get("pot_chips"), "scenario root pot", 1) != pot:
        raise ContractError("recorded preflop payments do not equal the solver root pot")
    remaining = {position: by_position[position]["starting_chips"] - commitments[position] for position in order}
    if any(value <= 0 for value in remaining.values()):
        raise ContractError("recorded source v2 requires every seat to remain live behind the flop root")
    effective = chips(scenario.get("effective_stack_chips"), "effective stack", 1)
    if min(remaining[position] for position in positions) != effective:
        raise ContractError("recorded source actual remaining stacks disagree with the solver effective stack")

    frozen = scenario["icm_source_snapshot"]
    if objective != "icm":
        if frozen is not None:
            raise ContractError("non-ICM recorded source must have null icm_source_snapshot")
    else:
        frozen = _exact_keys(frozen, {"base64", "checksum"}, "recorded ICM source snapshot")
        encoded = frozen["base64"]
        if not isinstance(encoded, str) or len(encoded) > 87384:
            raise ContractError("recorded ICM snapshot exceeds 64 KiB")
        try:
            payload = base64.b64decode(encoded, validate=True)
        except (ValueError, binascii.Error) as error:
            raise ContractError("recorded ICM snapshot is not strict base64") from error
        if not payload or len(payload) > 65536 or base64.b64encode(payload).decode("ascii") != encoded or hashlib.sha256(payload).hexdigest() != _nonzero_hex(frozen["checksum"], 64, "recorded ICM checksum"):
            raise ContractError("recorded ICM snapshot bytes/checksum are inconsistent")
        snapshot = _exact_keys(_json_bytes(payload, "recorded ICM snapshot"), {"contract", "utility_unit", "field_stacks_chips", "payouts", "oop_index", "ip_index", "root_pot_chips"}, "recorded ICM snapshot")
        if snapshot["contract"] != "smarter-poker.horse-solver-v31-icm-snapshot.v1" or snapshot["utility_unit"] != "payout":
            raise ContractError("recorded ICM snapshot contract or units are invalid")
        stacks, payouts = snapshot["field_stacks_chips"], snapshot["payouts"]
        if not isinstance(stacks, list) or not size <= len(stacks) <= 10:
            raise ContractError("recorded ICM snapshot must include every table seat and at most 10 field players")
        for stack in stacks:
            chips(stack, "ICM field stack", 1)
        if not isinstance(payouts, list) or not 1 <= len(payouts) <= len(stacks):
            raise ContractError("recorded ICM payout count is invalid")
        values = [_finite_number(value, "recorded ICM payout", 0) for value in payouts]
        if not math.isfinite(sum(values)) or sum(values) <= 0 or any(a < b for a, b in zip(values, values[1:])):
            raise ContractError("recorded ICM payouts must descend with a positive finite pool")
        indexes = [chips(seat["icm_field_index"], "ICM field index") for seat in seats]
        oop, ip = chips(snapshot["oop_index"], "ICM OOP index"), chips(snapshot["ip_index"], "ICM IP index")
        if len(set(indexes)) != size or any(index >= len(stacks) for index in indexes) or oop == ip or max(oop, ip) >= len(stacks) or by_position[positions[0]]["icm_field_index"] != oop or by_position[positions[1]]["icm_field_index"] != ip or chips(snapshot["root_pot_chips"], "ICM root pot", 1) != pot:
            raise ContractError("recorded ICM seat mapping or root pot is inconsistent")
        if any(remaining[position] != stacks[seat["icm_field_index"]] for position, seat in by_position.items()):
            raise ContractError("recorded table remaining stacks do not match the frozen ICM field")
        normalization = sum(values) / chips(sum(stacks) + pot, "conserved ICM chips", 1)
        if not math.isfinite(normalization) or normalization <= 0:
            raise ContractError("recorded ICM normalization is invalid")
        if require_icm_model and icm_model is None:
            raise ContractError("recorded ICM source requires its verified compiled model")
        if icm_model is not None:
            if icm_model.get("model_id") != scenario.get("icm_model_id") or icm_model.get("source_snapshot_checksum") != frozen["checksum"] or icm_model.get("oop_stack_chips") != stacks[oop] or icm_model.get("ip_stack_chips") != stacks[ip] or icm_model.get("root_pot_chips") != pot or not math.isclose(_finite_number(icm_model.get("payout_per_chip"), "recorded model normalization", 0), normalization, rel_tol=1e-9, abs_tol=1e-12):
                raise ContractError("recorded ICM snapshot disagrees with the verified compiled model")
    return {key: deepcopy(scenario[key]) for key in sorted(RECORDED_SCENARIO_FIELDS)}


def _reject_duplicate_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise ContractError(f"duplicate JSON key: {key}")
        result[key] = value
    return result


def _reject_nonfinite_json_constant(value: str) -> None:
    raise ContractError(f"non-finite JSON number is forbidden: {value}")


def _parse_exact_json_integer(value: str) -> int:
    try:
        parsed = int(value)
    except ValueError as error:
        raise ContractError("JSON integer is outside the exact ingress range") from error
    if abs(parsed) > JSON_MAX_SAFE_INTEGER:
        raise ContractError(f"JSON integer is outside the exact ingress range: {value}")
    return parsed


def _parse_finite_json_float(value: str) -> float:
    try:
        parsed = float(value)
    except (OverflowError, ValueError) as error:
        raise ContractError("JSON number is outside the finite ingress range") from error
    if not math.isfinite(parsed):
        raise ContractError(f"JSON number is outside the finite ingress range: {value}")
    # The JavaScript gateway rejects any numeric token that becomes an unsafe
    # integral Number, including exponent or decimal spellings. Match that
    # contract before a manifest or pinned input can be approved locally.
    try:
        exact = Decimal(value)
    except InvalidOperation as error:
        raise ContractError("JSON number is outside the finite ingress range") from error
    exact_is_integer = exact == exact.to_integral_value()
    if (exact_is_integer and abs(exact) > JSON_MAX_SAFE_INTEGER) or (
        not exact_is_integer and parsed.is_integer()
    ):
        raise ContractError(f"JSON integer is outside the exact ingress range: {value}")
    return parsed


def _json_bytes(payload: bytes, label: str) -> Any:
    try:
        decoded = json.loads(
            payload.decode("utf-8"),
            object_pairs_hook=_reject_duplicate_keys,
            parse_constant=_reject_nonfinite_json_constant,
            parse_int=_parse_exact_json_integer,
            parse_float=_parse_finite_json_float,
        )
    except ContractError:
        raise
    except RecursionError as error:
        raise ContractError(f"{label} JSON nesting exceeds the contract limit") from error
    except (UnicodeDecodeError, json.JSONDecodeError, ValueError) as error:
        raise ContractError(f"{label} is not strict UTF-8 JSON") from error
    pending = [(decoded, 0)]
    while pending:
        value, depth = pending.pop()
        if depth > 128:
            raise ContractError(f"{label} JSON nesting exceeds the contract limit")
        if isinstance(value, dict):
            if any(
                any(0xD800 <= ord(character) <= 0xDFFF for character in key)
                for key in value
            ):
                raise ContractError(f"{label} contains an unpaired Unicode surrogate")
            pending.extend((child, depth + 1) for child in value.values())
        elif isinstance(value, list):
            pending.extend((child, depth + 1) for child in value)
        elif isinstance(value, str) and any(
            0xD800 <= ord(character) <= 0xDFFF for character in value
        ):
            raise ContractError(f"{label} contains an unpaired Unicode surrogate")
    return decoded


def _exact_keys(value: Any, expected: set[str], label: str) -> dict[str, Any]:
    if not isinstance(value, dict) or set(value) != expected:
        raise ContractError(f"{label} must contain exactly: {','.join(sorted(expected))}")
    return value


def _json_string(value: Any, label: str) -> str:
    if not isinstance(value, str):
        raise ContractError(f"{label} must be a JSON string")
    return value


def _nonzero_hex(value: Any, length: int, label: str) -> str:
    text = _json_string(value, label)
    pattern = HEX40 if length == 40 else HEX64
    if not pattern.fullmatch(text) or text == "0" * length:
        raise ContractError(f"{label} must be a nonzero lowercase SHA-{length * 4}")
    return text


def _canonical_identity_text(value: Any, max_length: int, label: str) -> str:
    if (
        not isinstance(value, str)
        or not value
        or value != value.strip()
        or len(value) > max_length
        or any(ord(character) < 32 or ord(character) == 127 for character in value)
    ):
        raise ContractError(f"{label} must be canonical printable text")
    return value


def _safe_relative_path(value: Any, label: str) -> str:
    text = _json_string(value, label)
    if (
        not SAFE_PATH.fullmatch(text)
        or text.startswith("/")
        or "\\" in text
        or ".." in text
        or any(part in ("", ".", "..") for part in text.split("/"))
    ):
        raise ContractError(f"{label} must be a canonical relative path")
    return text


def _under(root: Path, relative: str) -> Path:
    root = root.resolve()
    candidate = (root / relative).resolve()
    if candidate == root or root not in candidate.parents:
        raise ContractError(f"path escapes approved root: {relative}")
    return candidate


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    try:
        with path.open("rb") as source:
            for chunk in iter(lambda: source.read(1024 * 1024), b""):
                digest.update(chunk)
    except OSError as error:
        raise ContractError(f"cannot read pinned file: {path}") from error
    return digest.hexdigest()


def _verify_file(root: Path, relative: str, checksum: str) -> Path:
    path = _under(root, relative)
    actual = sha256_file(path)
    if actual != checksum:
        raise ContractError(f"checksum mismatch for {relative}: {actual}")
    return path


def pipeline_bundle_checksum(root: Path, receipts: Iterable[dict[str, str]], *, expected_files: frozenset[str] = REQUIRED_PIPELINE_FILES) -> str:
    digest = hashlib.sha256()
    seen: set[str] = set()
    normalized = []
    for index, receipt in enumerate(receipts):
        item = _exact_keys(receipt, FILE_KEYS, f"pipeline_files[{index}]")
        relative = _safe_relative_path(item["path"], f"pipeline_files[{index}].path")
        checksum = _nonzero_hex(item["checksum"], 64, f"pipeline_files[{index}].checksum")
        if relative in seen:
            raise ContractError(f"duplicate pipeline file: {relative}")
        seen.add(relative)
        normalized.append((relative, checksum))
    if not normalized:
        raise ContractError("pipeline_files cannot be empty")
    if seen != expected_files:
        missing = ",".join(sorted(expected_files - seen)) or "none"
        extra = ",".join(sorted(seen - expected_files)) or "none"
        raise ContractError(
            f"pipeline_files must be the complete V31 executable set; missing={missing}; extra={extra}"
        )
    for relative, checksum in sorted(normalized):
        path = _verify_file(root, relative, checksum)
        payload = path.read_bytes()
        digest.update(relative.encode("utf-8") + b"\0" + payload + b"\0")
    return digest.hexdigest()


def _canonical_json_bytes(value: Any) -> bytes:
    try:
        return json.dumps(
            value,
            ensure_ascii=False,
            allow_nan=False,
            separators=(",", ":"),
            sort_keys=True,
        ).encode("utf-8")
    except (TypeError, ValueError, OverflowError, UnicodeEncodeError) as error:
        raise ContractError("V31 input identity is not canonical JSON") from error


def input_bundle_identity(p_bundle: Any) -> dict[str, Any]:
    """Return the manifest-independent identity approved by PostgreSQL.

    The final scenario manifest must carry this identity's checksum and UUID,
    so its own receipt cannot participate in the identity hash. PostgreSQL
    separately requires that exact manifest receipt during dataset registration.
    """

    bundle = _exact_keys(
        p_bundle,
        {
            "bundle_key",
            "bundle_version",
            "range_bundle_checksum",
            "source_combo_order_checksum",
            "icm_model_checksum",
            "files",
            "approval_note",
        } | {key for key in ("feature_contract_version", "policy_export_schema", "policy_representation", "public215_contexts", "public215_protocols") if isinstance(p_bundle, dict) and key in p_bundle},
        "input approval bundle",
    )
    bundle_key = _json_string(bundle["bundle_key"], "input approval bundle_key")
    if not DATASET_KEY.fullmatch(bundle_key):
        raise ContractError("input approval bundle_key is invalid")
    bundle_version = _json_string(
        bundle["bundle_version"], "input approval bundle_version"
    )
    if not BUNDLE_VERSION.fullmatch(bundle_version):
        raise ContractError("input approval bundle_version is invalid")
    range_checksum = _nonzero_hex(
        bundle["range_bundle_checksum"], 64, "input approval range_bundle_checksum"
    )
    combo_checksum = _nonzero_hex(
        bundle["source_combo_order_checksum"],
        64,
        "input approval source_combo_order_checksum",
    )
    icm_checksum = _nonzero_hex(
        bundle["icm_model_checksum"], 64, "input approval icm_model_checksum"
    )
    note = bundle["approval_note"]
    if not isinstance(note, str) or not note.strip() or len(note) > 2000:
        raise ContractError("input approval note is invalid")
    receipts = bundle["files"]
    if not isinstance(receipts, list) or not receipts:
        raise ContractError("input approval files cannot be empty")

    public215 = bundle.get("policy_representation") == "public_hist215_v1"
    if "policy_representation" in bundle or "public215_contexts" in bundle or feature_contract_version(bundle) in PUBLIC215_FEATURE_CONTRACT_VERSIONS:
        if not public215 or feature_contract_version(bundle) not in PUBLIC215_FEATURE_CONTRACT_VERSIONS or policy_export_schema(bundle) != "smarter-poker.pio-policy.v4":
            raise ContractError("invalid public215 approval identity")
        from public_hist215 import feature_contract, validate_context_metadata, validate_protocols
        validate_context_metadata(bundle.get("public215_contexts"))
        if bundle["public215_contexts"][0]["feature_schema_checksum"] != feature_contract(feature_contract_version(bundle))[0]:
            raise ContractError("public215 approval descriptor differs from its feature contract")
        validate_protocols(bundle.get("public215_protocols"), bundle["public215_contexts"])
    allowed_kinds = {
        "range",
        "combo_order",
        "icm_model",
        "payout_model",
        "scenario_manifest",
    }
    if public215:
        allowed_kinds.add("public215_template")
        allowed_kinds.update("public215_" + k for k in bundle["public215_protocols"])
    seen_paths: set[str] = set()
    normalized: list[dict[str, str]] = []
    for index, raw in enumerate(receipts):
        item = _exact_keys(raw, {"kind", "path", "checksum"}, f"input approval files[{index}]")
        kind = _json_string(item["kind"], f"input approval files[{index}].kind")
        if kind not in allowed_kinds:
            raise ContractError(f"input approval files[{index}].kind is invalid")
        path = _safe_relative_path(item["path"], f"input approval files[{index}].path")
        checksum = _nonzero_hex(
            item["checksum"], 64, f"input approval files[{index}].checksum"
        )
        if path in seen_paths:
            raise ContractError(f"input approval repeats file path: {path}")
        seen_paths.add(path)
        normalized.append({"kind": kind, "path": path, "checksum": checksum})

    expected = {
        "range": range_checksum,
        "combo_order": combo_checksum,
        "icm_model": icm_checksum,
    }
    for kind, checksum in expected.items():
        if sum(item["kind"] == kind for item in normalized) != 1:
            raise ContractError(f"input approval must bind exactly one {kind} receipt")
        matches = [
            item
            for item in normalized
            if item["kind"] == kind and item["checksum"] == checksum
        ]
        if len(matches) != 1:
            raise ContractError(f"input approval does not bind exactly one {kind} receipt")
    if sum(item["kind"] == "scenario_manifest" for item in normalized) != 1:
        raise ContractError("input approval must bind exactly one scenario_manifest receipt")

    if public215:
        actual = [item["checksum"] for item in normalized if item["kind"] == "public215_template"]
        expected = [item["template_checksum"] for item in bundle["public215_contexts"]]
        if sorted(actual) != sorted(expected):
            raise ContractError("approval template file receipts differ")
        from public_hist215 import digest as public_digest
        for key, body in bundle["public215_protocols"].items():
            receipts = [item for item in normalized if item["kind"] == "public215_" + key]
            if len(receipts) != 1 or receipts[0]["checksum"] != public_digest(body):
                raise ContractError("approval protocol canonical body/file receipt differs")
    identity_files = sorted(
        (item for item in normalized if item["kind"] != "scenario_manifest"),
        key=lambda item: (item["kind"], item["path"], item["checksum"]),
    )
    if not identity_files:
        raise ContractError("input approval has no immutable input receipts")
    feature_contract_version(bundle)
    policy_export_schema(bundle)
    return {
        "contract": "smarter-poker.horse-solver-v31-input-bundle.v3" if public215 else INPUT_BUNDLE_CONTRACT,
        **({"policy_representation": bundle["policy_representation"], "public215_contexts": bundle["public215_contexts"], "public215_protocols": bundle["public215_protocols"]} if public215 else {}),
        **({"policy_export_schema": bundle["policy_export_schema"]} if "policy_export_schema" in bundle else {}),
        **({"feature_contract_version": bundle["feature_contract_version"]} if "feature_contract_version" in bundle else {}),
        "bundle_key": bundle_key,
        "bundle_version": bundle_version,
        "range_bundle_checksum": range_checksum,
        "source_combo_order_checksum": combo_checksum,
        "icm_model_checksum": icm_checksum,
        "files": identity_files,
    }


def input_bundle_checksum(p_bundle: Any) -> str:
    return hashlib.sha256(_canonical_json_bytes(input_bundle_identity(p_bundle))).hexdigest()


def input_bundle_id(p_bundle_checksum: str) -> str:
    checksum = _nonzero_hex(p_bundle_checksum, 64, "input bundle checksum")
    value = list(checksum[:32])
    value[12] = "5"
    value[16] = "8"
    return str(uuidlib.UUID(hex="".join(value)))


def _cards(board: Any, minimum: int, maximum: int, label: str) -> list[str]:
    text = _json_string(board, label)
    cards = [text[index : index + 2] for index in range(0, len(text), 2)]
    if (
        len(text) % 2
        or not minimum <= len(cards) <= maximum
        or len(set(cards)) != len(cards)
        or any(not CARD.fullmatch(card) for card in cards)
    ):
        raise ContractError(f"{label} is not a unique canonical board")
    return cards


def _finite_number(value: Any, label: str, minimum: float | None = None) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ContractError(f"{label} must be numeric")
    try:
        result = float(value)
    except (OverflowError, ValueError) as error:
        raise ContractError(f"{label} is outside its allowed range") from error
    if not math.isfinite(result) or (minimum is not None and result < minimum):
        raise ContractError(f"{label} is outside its allowed range")
    return result


def load_range_vector(path: Path) -> list[float]:
    try:
        payload = path.read_bytes().decode("utf-8").strip()
    except (OSError, UnicodeDecodeError) as error:
        raise ContractError(f"range is not readable strict UTF-8: {path}") from error
    try:
        if payload.startswith("["):
            values = _json_bytes(payload.encode("utf-8"), f"range vector {path}")
            if not isinstance(values, list):
                raise ContractError(f"range must be a JSON array: {path}")
            result = [
                _finite_number(value, f"range weight {index}")
                for index, value in enumerate(values)
            ]
        else:
            tokens = payload.split()
            if any(not JSON_NUMBER.fullmatch(token) for token in tokens):
                raise ContractError(f"range contains a nonnumeric value: {path}")
            result = [_parse_finite_json_float(token) for token in tokens]
    except ContractError:
        raise
    except (TypeError, ValueError) as error:
        raise ContractError(f"range contains a nonnumeric value: {path}") from error
    if (
        len(result) != 1326
        or not any(value > 0 for value in result)
        or any(not math.isfinite(value) or value < 0 or value > 1 for value in result)
    ):
        raise ContractError(f"range must contain 1,326 finite weights in [0,1]: {path}")
    return result


def canonical_hand_order_tokens() -> tuple[str, ...]:
    """The canonical artifact order, expressed as one token per combo.

    Pio's live order is separately pinned and may differ.  This helper exists
    for fixtures and for proving that a supplied Pio order covers the same
    complete set of unordered two-card combinations.
    """

    deck = [rank + suit for rank in "23456789TJQKA" for suit in "cdhs"]
    return tuple(
        deck[low] + deck[high]
        for high in range(1, len(deck))
        for low in range(high)
    )


def parse_source_combo_order(payload: str) -> tuple[str, ...]:
    """Validate the exact 1,326-token order reported by ``show_hand_order``."""

    tokens = tuple(payload.split())
    if len(tokens) != 1326:
        raise ContractError("source combo-order file must contain exactly 1,326 hands")
    ranks = "23456789TJQKA"
    suits = "cdhs"
    seen: set[int] = set()
    for token in tokens:
        if (
            len(token) != 4
            or token[0] not in ranks
            or token[1] not in suits
            or token[2] not in ranks
            or token[3] not in suits
        ):
            raise ContractError("source combo-order file contains a malformed hand")
        first = ranks.index(token[0]) * 4 + suits.index(token[1])
        second = ranks.index(token[2]) * 4 + suits.index(token[3])
        if first == second:
            raise ContractError("source combo-order file contains a duplicate-card hand")
        low, high = sorted((first, second))
        canonical_index = high * (high - 1) // 2 + low
        if canonical_index in seen:
            raise ContractError("source combo-order file repeats a combination")
        seen.add(canonical_index)
    if seen != set(range(1326)):
        raise ContractError("source combo-order file omits a canonical combination")
    return tokens


def _positive_integer(value: Any, label: str, *, allow_zero: bool = False) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise ContractError(f"{label} must be an integer")
    if value < 0 or (not allow_zero and value == 0):
        raise ContractError(f"{label} is outside its allowed range")
    return value


def _icm_models(input_root: Path, manifest: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Load the byte-pinned ICM interpolation tables that actually drive Pio.

    The old manifest only hashed an opaque file while scenarios supplied an
    unrelated free-form command.  This contract makes every ICM scenario name
    a reviewed model whose complete stack/value table is converted to UPI by
    the worker.
    """

    relative = _safe_relative_path(manifest["icm_model_path"], "icm_model_path")
    checksum = _nonzero_hex(manifest["icm_model_checksum"], 64, "icm_model_checksum")
    model_path = _verify_file(input_root, relative, checksum)
    root = _exact_keys(
        _json_bytes(model_path.read_bytes(), "ICM model bundle"),
        ICM_ROOT_KEYS,
        "ICM model bundle",
    )
    if root["contract"] != ICM_MODEL_CONTRACT or not isinstance(root["models"], list):
        raise ContractError("ICM model bundle contract is invalid")
    models: dict[str, dict[str, Any]] = {}
    for model_index, raw_model in enumerate(root["models"]):
        model = _exact_keys(raw_model, ICM_MODEL_KEYS, f"ICM models[{model_index}]")
        model_id = _json_string(
            model["model_id"], f"ICM models[{model_index}].model_id"
        )
        if not SAFE_ID.fullmatch(model_id) or model_id in models:
            raise ContractError(f"ICM models[{model_index}].model_id is invalid or duplicate")
        oop_stack = _positive_integer(
            model["oop_stack_chips"], f"ICM models[{model_index}].oop_stack_chips"
        )
        ip_stack = _positive_integer(
            model["ip_stack_chips"], f"ICM models[{model_index}].ip_stack_chips"
        )
        pot = _positive_integer(model["root_pot_chips"], "ICM root pot")
        source_path = _safe_relative_path(model["source_snapshot_path"], "ICM source path")
        source_checksum = _nonzero_hex(model["source_snapshot_checksum"], 64, "ICM source checksum")
        source = _exact_keys(_json_bytes(_verify_file(input_root, source_path, source_checksum).read_bytes(), "ICM source snapshot"),
            {"contract", "utility_unit", "field_stacks_chips", "payouts", "oop_index", "ip_index", "root_pot_chips"}, "ICM source snapshot")
        if source["contract"] != "smarter-poker.horse-solver-v31-icm-snapshot.v1" or source["utility_unit"] != "payout":
            raise ContractError("ICM source snapshot contract/utility units are invalid")
        stacks, payouts = source["field_stacks_chips"], source["payouts"]
        if not isinstance(stacks, list) or not 2 <= len(stacks) <= 10:
            raise ContractError("ICM snapshot requires 2..10 live field stacks")
        stacks = [_positive_integer(value, "ICM field stack") for value in stacks]
        if not isinstance(payouts, list) or not 1 <= len(payouts) <= len(stacks):
            raise ContractError("ICM snapshot payout count is invalid")
        payouts = [_finite_number(value, "ICM payout", 0) for value in payouts]
        if sum(payouts) <= 0 or any(a < b for a, b in zip(payouts, payouts[1:])):
            raise ContractError("ICM payouts must be descending with a positive pool")
        oop_index = _positive_integer(source["oop_index"], "ICM OOP index", allow_zero=True)
        ip_index = _positive_integer(source["ip_index"], "ICM IP index", allow_zero=True)
        if oop_index == ip_index or max(oop_index, ip_index) >= len(stacks):
            raise ContractError("ICM source player indexes are invalid")
        if stacks[oop_index] != oop_stack or stacks[ip_index] != ip_stack or source["root_pot_chips"] != pot:
            raise ContractError("ICM source stacks/root pot differ from model")
        # Stacks are chips behind at the solve root; the pot is added once.
        payout_per_chip = sum(payouts) / (sum(stacks) + pot)
        if not math.isfinite(payout_per_chip) or payout_per_chip <= 0:
            raise ContractError("ICM payout-to-chip normalization is not finite and positive")
        points = model["points"]
        if not isinstance(points, list):
            raise ContractError(f"ICM models[{model_index}].points must be an array")
        by_player: dict[str, list[tuple[int, float]]] = {"OOP": [], "IP": []}
        seen_points: set[tuple[str, int]] = set()
        for point_index, raw_point in enumerate(points):
            point = _exact_keys(
                raw_point,
                ICM_POINT_KEYS,
                f"ICM models[{model_index}].points[{point_index}]",
            )
            player = point["player"]
            if player not in ("OOP", "IP"):
                raise ContractError("ICM point player must be OOP or IP")
            stack = _positive_integer(
                point["stack_chips"],
                f"ICM models[{model_index}].points[{point_index}].stack_chips",
                allow_zero=True,
            )
            utility = _finite_number(
                point["utility"],
                f"ICM models[{model_index}].points[{point_index}].utility",
                0,
            )
            if utility > sum(payouts):
                raise ContractError("ICM utility exceeds the remaining prize pool")
            identity = (player, stack)
            if identity in seen_points:
                raise ContractError("ICM model repeats a player/stack point")
            seen_points.add(identity)
            by_player[player].append((stack, utility))
        effective = min(oop_stack, ip_stack)
        for player, starting_stack in (("OOP", oop_stack), ("IP", ip_stack)):
            ordered = sorted(by_player[player])
            if len(ordered) < 2:
                raise ContractError(f"ICM model {model_id} needs at least two {player} points")
            if ordered[0][0] > starting_stack - effective or ordered[-1][0] < starting_stack + effective + pot:
                raise ContractError(f"ICM model {model_id} does not cover every reachable {player} stack")
            if any(
                later[1] <= earlier[1]
                for earlier, later in zip(ordered, ordered[1:])
            ):
                raise ContractError(f"ICM model {model_id} utility must rise with {player} stack")
            by_player[player] = ordered
        models[model_id] = {
            "model_id": model_id,
            "oop_stack_chips": oop_stack,
            "ip_stack_chips": ip_stack,
            "root_pot_chips": pot,
            "payout_per_chip": payout_per_chip,
            "source_snapshot_checksum": source_checksum,
            "points": tuple(
                (player, stack, utility)
                for player in ("OOP", "IP")
                for stack, utility in by_player[player]
            ),
        }
    return models


def _range_bundle(input_root: Path, manifest: dict[str, Any]) -> dict[str, str]:
    relative = _safe_relative_path(manifest["range_bundle_path"], "range_bundle_path")
    checksum = _nonzero_hex(manifest["range_bundle_checksum"], 64, "range_bundle_checksum")
    bundle_path = _verify_file(input_root, relative, checksum)
    bundle = _exact_keys(
        _json_bytes(bundle_path.read_bytes(), "range bundle"),
        {"contract", "files"},
        "range bundle",
    )
    if bundle["contract"] != RANGE_BUNDLE_CONTRACT or not isinstance(bundle["files"], list):
        raise ContractError("range bundle contract is invalid")
    receipts: dict[str, str] = {}
    for index, raw in enumerate(bundle["files"]):
        item = _exact_keys(raw, FILE_KEYS, f"range bundle files[{index}]")
        path = _safe_relative_path(item["path"], f"range bundle files[{index}].path")
        file_checksum = _nonzero_hex(item["checksum"], 64, f"range bundle files[{index}].checksum")
        if path in receipts:
            raise ContractError(f"duplicate range bundle path: {path}")
        _verify_file(input_root, path, file_checksum)
        receipts[path] = file_checksum
    if not receipts:
        raise ContractError("range bundle has no range files")
    return receipts


def _validate_quality_gates(value: Any) -> None:
    gates = _exact_keys(
        value,
        {
            "max_frequency_mae",
            "max_sizing_mae",
            "max_policy_ev_mae_bb",
            "max_action_regret_bb",
            "min_regret_coverage",
        },
        "quality_gates",
    )
    bounds = {
        "max_frequency_mae": (0, 0.15),
        "max_sizing_mae": (0, 0.25),
        "max_policy_ev_mae_bb": (0, 0.5),
        "max_action_regret_bb": (0, 0.25),
        "min_regret_coverage": (0.5, 1),
    }
    for key, (lower, upper) in bounds.items():
        number = _finite_number(gates[key], f"quality_gates.{key}")
        if not lower <= number <= upper:
            raise ContractError(f"quality_gates.{key} is outside [{lower},{upper}]")


def _validate_target(raw: Any, scenario: dict[str, Any], index: int) -> dict[str, Any]:
    target = _exact_keys(raw, TARGET_KEYS, f"target[{index}]")
    if not SAFE_ID.fullmatch(
        _json_string(target["target_id"], f"target[{index}].target_id")
    ):
        raise ContractError(f"target[{index}].target_id is invalid")
    if target["machine_id"] not in ("M1", "M2"):
        raise ContractError(f"target[{index}].machine_id must be M1 or M2")
    node = _json_string(target["node"], f"target[{index}].node")
    if not NODE.fullmatch(node) or ":f" in node:
        raise ContractError(f"target[{index}].node is not a decision-node path")
    root_cards = _cards(scenario["flop_board"], 3, 3, "scenario.flop_board")
    board_cards = _cards(target["board"], 3, 5, f"target[{index}].board")
    node_cards = [token for token in node.split(":") if CARD.fullmatch(token)]
    if board_cards != root_cards + node_cards:
        raise ContractError(f"target[{index}] board does not match its Pio path")
    role = target["node_role"]
    facing = target["facing_kind"]
    bucket = target["facing_size_bucket"]
    open_roles = {"open", "cbet", "probe", "delayed_cbet", "barrel"}
    # Cell contract v3 adds the lead into the previous street's aggressor.
    if scenario.get("cell_contract") == "v3":
        open_roles = open_roles | {"donk"}
    response_roles = {"facing_bet", "facing_raise", "check_raise", "bet_raise", "all_in"}
    if role not in open_roles | response_roles:
        raise ContractError(f"target[{index}] node role is invalid")
    coherent = (
        (role in open_roles and facing == "none" and bucket == "none")
        or (role == "all_in" and facing == "all_in" and bucket == "all_in")
        or (role == "facing_bet" and facing == "bet" and bucket in {"small", "mid", "big"})
        or (
            role in {"facing_raise", "check_raise", "bet_raise"}
            and facing == "raise"
            and bucket in {"small", "mid", "big"}
        )
    )
    if not coherent:
        raise ContractError(f"target[{index}] role, facing kind, and size bucket disagree")
    children = target["expected_children"]
    if (
        not isinstance(children, list)
        or len(children) < 2
        or len(children) != len(set(children))
        or any(
            not isinstance(action, str) or not ACTION.fullmatch(action)
            for action in children
        )
    ):
        raise ContractError(f"target[{index}].expected_children is invalid")
    return target


def _validate_scenario(
    raw: Any,
    index: int,
    input_root: Path,
    range_receipts: dict[str, str],
    icm_models: dict[str, dict[str, Any]],
    verify_inputs: bool,
) -> dict[str, Any]:
    keys = SCENARIO_KEYS | (({"purpose", "conditional_root_action", "conditional_history", "range_construction", "subgame_inputs", "cell_contract"} | RECORDED_SCENARIO_FIELDS) & set(raw) if isinstance(raw, dict) else set())
    scenario = _exact_keys(raw, keys, f"scenarios[{index}]")
    if scenario.get("purpose", "harvest") not in ("harvest", "self_test"):
        raise ContractError(f"scenarios[{index}].purpose must be harvest or self_test")
    scenario_id = _json_string(
        scenario["scenario_id"], f"scenarios[{index}].scenario_id"
    )
    if not SAFE_ID.fullmatch(scenario_id):
        raise ContractError(f"scenarios[{index}].scenario_id is invalid")
    family = scenario["game_family"]
    objective = scenario["objective"]
    utility = scenario["utility_context"]
    allowed = {
        "cash": {("cash_ev", "cash_ev")},
        "spin": {("chip_ev", "chip_ev"), ("icm", "spin_ladder")},
        "tourney_ev": {("chip_ev", "chip_ev")},
        "tourney_icm": {
            ("icm", "satellite"),
            ("icm", "bubble"),
            ("icm", "final_table"),
            ("icm", "in_money"),
            ("icm", "ladder"),
        },
    }
    if family not in allowed or (objective, utility) not in allowed[family]:
        raise ContractError(f"scenarios[{index}] family/objective/utility is invalid")
    table_size = scenario["table_size"]
    if isinstance(table_size, bool) or not isinstance(table_size, int) or table_size not in POSITIONS_BY_TABLE:
        raise ContractError(f"scenarios[{index}].table_size is invalid")
    positions = POSITIONS_BY_TABLE[table_size]
    validate_postflop_positions(scenario)
    if (
        scenario["oop_position"] not in positions
        or scenario["ip_position"] not in positions
        or scenario["oop_position"] == scenario["ip_position"]
    ):
        raise ContractError(f"scenarios[{index}] positions are invalid")
    # Cell contract v3 (declared per scenario, absent = v2) adds the 200 bb
    # bucket; a v2 scenario keeps exactly the v2 bucket set.
    if "cell_contract" in scenario and scenario["cell_contract"] != "v3":
        raise ContractError(f"scenarios[{index}].cell_contract must be v3 when declared")
    if scenario["depth_bucket"] not in ({10, 20, 40, 80, 150, 200} if "cell_contract" in scenario else {10, 20, 40, 80, 150}):
        raise ContractError(f"scenarios[{index}].depth_bucket is invalid")
    if scenario["pot_type"] not in {"limped", "srp", "3bet", "4bet_plus"}:
        raise ContractError(f"scenarios[{index}].pot_type is invalid")
    preflop = scenario["preflop_aggressor_solver_player"]
    if preflop not in (None, 0, 1) or (scenario["pot_type"] == "limped") != (preflop is None):
        raise ContractError(f"scenarios[{index}] preflop aggressor contradicts pot type")
    _cards(scenario["flop_board"], 3, 3, f"scenarios[{index}].flop_board")
    for field in ("pot_chips", "effective_stack_chips", "chips_per_bb"):
        value = scenario[field]
        if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
            raise ContractError(f"scenarios[{index}].{field} must be a positive integer")
    if scenario["effective_stack_chips"] != scenario["depth_bucket"] * scenario["chips_per_bb"]:
        raise ContractError(
            f"scenarios[{index}].effective_stack_chips must equal depth_bucket * chips_per_bb"
        )
    rake = scenario["rake"]
    icm_model_id = scenario["icm_model_id"]
    if objective == "icm":
        if rake is not None:
            raise ContractError(f"scenarios[{index}] ICM and rake are mutually exclusive")
        if not SAFE_ID.fullmatch(
            _json_string(icm_model_id, f"scenarios[{index}].icm_model_id")
        ):
            raise ContractError(f"scenarios[{index}] requires one approved ICM model id")
        if verify_inputs:
            model = icm_models.get(icm_model_id)
            if model is None:
                raise ContractError(f"scenarios[{index}] names an absent ICM model")
            if min(model["oop_stack_chips"], model["ip_stack_chips"]) != scenario[
                "effective_stack_chips"
            ]:
                raise ContractError(
                    f"scenarios[{index}] ICM stacks do not match effective_stack_chips"
                )
            if model["root_pot_chips"] != scenario["pot_chips"]:
                raise ContractError(f"scenarios[{index}] ICM root pot does not match scenario")
    else:
        if icm_model_id is not None:
            raise ContractError(f"scenarios[{index}] chip/cash EV may not name an ICM model")
        if not isinstance(rake, list) or len(rake) != 2:
            raise ContractError(f"scenarios[{index}].rake must be [fraction, integer cap]")
        fraction = _finite_number(rake[0], f"scenarios[{index}].rake fraction", 0)
        cap = _positive_integer(
            rake[1], f"scenarios[{index}].rake cap", allow_zero=True
        )
        if fraction > 1:
            raise ContractError(f"scenarios[{index}].rake fraction cannot exceed 1")
        if family != "cash" and (fraction != 0 or cap != 0):
            raise ContractError(f"scenarios[{index}] tournament/spin chip EV must use zero rake")
    accuracy = _finite_number(
        scenario["solve_accuracy"], f"scenarios[{index}].solve_accuracy", 0.000001
    )
    if accuracy > 0.01:
        raise ContractError(f"scenarios[{index}].solve_accuracy must be a fraction at most 0.01")
    tree_lines = scenario["tree_lines"]
    if not isinstance(tree_lines, list) or not tree_lines:
        raise ContractError(f"scenarios[{index}].tree_lines cannot be empty")
    seen_lines: set[tuple[int, ...]] = set()
    for line_index, line in enumerate(tree_lines):
        if (
            not isinstance(line, list)
            or not line
            or any(
                isinstance(value, bool)
                or not isinstance(value, int)
                or value < 0
                or value > scenario["effective_stack_chips"]
                for value in line
            )
        ):
            raise ContractError(f"scenarios[{index}].tree_lines[{line_index}] is invalid")
        identity = tuple(line)
        if identity in seen_lines:
            raise ContractError(f"scenarios[{index}] repeats a tree line")
        seen_lines.add(identity)
    for side in ("oop", "ip"):
        path = _safe_relative_path(
            scenario[f"{side}_range_path"], f"scenarios[{index}].{side}_range_path"
        )
        checksum = _nonzero_hex(
            scenario[f"{side}_range_checksum"], 64, f"scenarios[{index}].{side}_range_checksum"
        )
        if verify_inputs and range_receipts.get(path) != checksum:
            raise ContractError(f"scenarios[{index}] {side} range is absent from the approved bundle")
        if verify_inputs:
            load_range_vector(_verify_file(input_root, path, checksum))
    targets = scenario["targets"]
    if not isinstance(targets, list) or not targets:
        raise ContractError(f"scenarios[{index}] has no targets")
    seen_targets: set[str] = set()
    seen_nodes: set[str] = set()
    for target_index, raw_target in enumerate(targets):
        target = _validate_target(raw_target, scenario, target_index)
        if target["target_id"] in seen_targets or target["node"] in seen_nodes:
            raise ContractError(f"scenarios[{index}] has a duplicate target id or node")
        seen_targets.add(target["target_id"])
        seen_nodes.add(target["node"])
    validate_conditional_root_action(scenario)
    validate_conditional_history(scenario)
    validate_range_construction(scenario)
    validate_recorded_table_source(scenario, icm_model=icm_models.get(icm_model_id), require_icm_model=verify_inputs)
    return scenario


# How a scenario's node ranges were produced (Club Arena migration
# 20261112185251, RANGE-DESIGN.md section 3). "forced" is the
# conditional_history / conditional_root_action model: earlier actions are
# fixed and both players keep their full input ranges. It stays loadable for
# explicitly labelled research and can never be registered as a round.
RANGE_CONSTRUCTIONS = ("root", "natural", "subgame", "forced")
REGISTRABLE_RANGE_CONSTRUCTIONS = ("root", "natural", "subgame")


def scenario_range_construction(scenario: dict[str, Any]) -> str | None:
    """The declared construction, or None for a manifest written before the declaration existed."""
    return scenario.get("range_construction")


def validate_range_construction(scenario: dict[str, Any]) -> None:
    """A declaration must be one of the four models and agree with how the scenario is solved."""
    conditioned = "conditional_history" in scenario or "conditional_root_action" in scenario
    if "range_construction" not in scenario:
        return
    declared = scenario["range_construction"]
    if not isinstance(declared, str) or declared not in RANGE_CONSTRUCTIONS:
        raise ContractError("range_construction must be root, natural, subgame or forced")
    if conditioned and declared != "forced":
        raise ContractError(
            "a conditional_history or conditional_root_action scenario forces earlier actions with "
            "unnarrowed ranges and must declare range_construction forced")
    if not conditioned and declared == "forced":
        raise ContractError("range_construction forced requires a conditional_history or conditional_root_action scenario")
    if declared == "subgame":
        # A subgame's inputs are another solve's natural ranges at a later node:
        # the scenario names that solve and that non-root node. Club Arena
        # records the checksum; it does not hold the upstream solve.
        inputs = _exact_keys(scenario.get("subgame_inputs"), {"upstream_solve_checksum", "upstream_node"}, "subgame_inputs")
        _nonzero_hex(inputs["upstream_solve_checksum"], 64, "subgame_inputs.upstream_solve_checksum")
        node = inputs["upstream_node"]
        if not isinstance(node, str) or not node.startswith("r:0:") or len(node) <= len("r:0:"):
            raise ContractError("subgame_inputs.upstream_node must be the non-root upstream node whose ranges start the subgame")
    elif "subgame_inputs" in scenario:
        raise ContractError("only a subgame scenario may declare subgame_inputs")
    if declared == "root":
        for target in scenario["targets"]:
            # Same rule as the database: no root range after any step at which
            # the betting tree offered more than one action.
            if any(count > 1 for count in tree_available_actions(scenario, target["node"])):
                raise ContractError(
                    f"target {target['target_id']} follows a decision with more than one available action and "
                    "cannot be a root-range node; declare natural or subgame")


def tree_available_actions(scenario: dict[str, Any], node: str) -> list[int]:
    """How many actions the scenario's own betting tree offered at each public step before `node`.

    Pio add_line lines are cumulative chips-since-root per action. At a step,
    the options are the distinct next values of every tree line sharing the
    line so far, plus the passive action (check, or call when facing a wager)
    which Pio always builds, plus fold when facing a wager. Counting the
    passive action even when no line spells it out can only raise the count,
    so a decision is never mistaken for a one-action step.
    """
    from pio_upi import CARD, PioError, analyze_node, scenario_cell_contract
    try:
        line = analyze_node(node, root_pot_chips=scenario["pot_chips"],
                            effective_stack_chips=scenario["effective_stack_chips"],
                            preflop_aggressor=scenario["preflop_aggressor_solver_player"],
                            cell_contract=scenario_cell_contract(scenario)).cumulative_line
    except (PioError, ValueError, TypeError) as error:
        raise ContractError(f"invalid node {node}: {error}") from error
    # Chips each solver seat has put in since the root, before each action
    # (analyze_node proved the line legal; equal totals mean nobody faces a wager).
    spent, actor, counts = [0, 0], 0, []
    for token in node.split(":")[2:]:
        if CARD.fullmatch(token):
            actor = 0
            continue
        done = line[:len(counts)]
        options = {tree[len(done)] for tree in scenario["tree_lines"]
                   if len(tree) > len(done) and tuple(tree[:len(done)]) == done}
        if line[len(counts)] not in options:
            raise ContractError(f"node {node} leaves the scenario's betting tree")
        options.add(max(spent))
        counts.append(len(options) + (1 if spent[0] != spent[1] else 0))
        spent[actor] = line[len(counts) - 1]
        actor = 1 - actor
    return counts


def scenario_public_history(scenario: dict[str, Any], target: dict[str, Any]) -> list[dict[str, Any]]:
    """The exact public history the solved node records, each step with the tree's available_actions.

    The history comes from pio_upi.complete_node_state, the same owner that
    writes complete_public_state.public_history. It depends only on the node,
    stacks, pot and positions, so the utility is neutralised (no ICM model is
    needed to know who checked or bet what).
    """
    from pio_upi import PioError, complete_node_state
    view = scenario if scenario.get("objective") != "icm" else {**scenario, "objective": "chip_ev", "icm_model_id": None, "rake": [0, 0]}
    try:
        history = complete_node_state(view, target, icm_model_checksum="f" * 64)["public_history"]
    except PioError as error:
        raise ContractError(f"target {target.get('target_id')} has no public history: {error}") from error
    counts = tree_available_actions(scenario, target["node"])
    if len(counts) != len(history):
        raise ContractError(f"target {target.get('target_id')} history and tree disagree")
    return [{**step, "available_actions": count} for step, count in zip(history, counts)]


def validate_conditional_root_action(scenario: dict[str, Any]) -> None:
    """A forced authored jam models its response, never the preceding jam policy."""
    if "conditional_root_action" not in scenario:
        return
    conditional = _exact_keys(scenario["conditional_root_action"], {"action", "model"}, "conditional_root_action")
    stack = scenario["effective_stack_chips"]
    targets = scenario["targets"]
    if (conditional != {"action": "all_in", "model": "authored_opponent_jam_response"}
        or scenario.get("purpose", "harvest") != "harvest"
        or scenario["tree_lines"] != [[stack, stack]]
        or len(targets) != 1):
        raise ContractError("conditional root action requires one authored root-jam response")
    target = targets[0]
    if (target["node"] != f"r:0:b{stack}"
        or target["board"] != scenario["flop_board"]
        or target["node_role"] != "all_in"
        or target["facing_kind"] != "all_in"
        or target["facing_size_bucket"] != "all_in"
        or target["expected_children"] != ["c", "f"]):
        raise ContractError("conditional root action must bind the exact root all-in response target")


def validate_conditional_history(scenario: dict[str, Any]) -> tuple[int, ...] | None:
    """Bind an exogenously fixed history, never an equilibrium occurrence claim."""
    if "conditional_history" not in scenario:
        return None
    assumption = _exact_keys(scenario["conditional_history"], {"model", "target_node"}, "conditional_history")
    if (assumption["model"] != "authored_range_preserving_response"
        or "conditional_root_action" in scenario
        or scenario.get("purpose", "harvest") != "harvest"
        or scenario.get("game_family") not in {"cash", "spin", "tourney_ev", "tourney_icm"}
        or len(scenario["targets"]) != 1):
        raise ContractError("conditional history requires one harvest response in a supported game")
    target = scenario["targets"][0]
    if assumption["target_node"] != target["node"] or target["node"] == "r:0":
        raise ContractError("conditional history must end exactly before its non-root target")
    # Lazy import uses the actual chronology owner without a second node parser.
    from pio_upi import PioError, analyze_node, scenario_cell_contract, target_context
    try:
        target_context(scenario, target)
        line = analyze_node(target["node"], root_pot_chips=scenario["pot_chips"],
                            effective_stack_chips=scenario["effective_stack_chips"],
                            preflop_aggressor=scenario["preflop_aggressor_solver_player"],
                            cell_contract=scenario_cell_contract(scenario))
    except (PioError, ValueError, TypeError) as error:
        raise ContractError(f"invalid conditional history: {error}") from error
    prefix = line.cumulative_line
    if not prefix or not any(len(tree) > len(prefix) and tuple(tree[:len(prefix)]) == prefix
                             for tree in scenario["tree_lines"]):
        raise ContractError("conditional history needs a proper authored tree continuation")
    return prefix


@dataclass(frozen=True)
class ApprovedManifest:
    path: Path
    input_root: Path
    raw: dict[str, Any]
    checksum: str
    source_combo_order: tuple[str, ...] = ()
    icm_models: dict[str, dict[str, Any]] = field(default_factory=dict)

    @property
    def provenance(self) -> dict[str, str]:
        return {
            **({"policy_export_schema": policy_export_schema(self.raw)} if "policy_export_schema" in self.raw else {}),
            **({"feature_contract_version": feature_contract_version(self.raw)} if "feature_contract_version" in self.raw else {}),
            "dataset_key": self.raw["dataset_key"],
            "solver_version": self.raw["solver_version"],
            "solver_binary_checksum": self.raw["solver_binary_checksum"],
            "pipeline_commit": self.raw["pipeline_commit"],
            "pipeline_bundle_checksum": self.raw["pipeline_bundle_checksum"],
            "manifest_version": self.raw["manifest_version"],
            "manifest_checksum": self.checksum,
            "range_bundle_checksum": self.raw["range_bundle_checksum"],
            "source_combo_order_checksum": self.raw["source_combo_order_checksum"],
            "icm_model_checksum": self.raw["icm_model_checksum"],
            "input_bundle_checksum": self.raw["input_bundle_checksum"],
        }


def load_manifest(
    path: str | Path,
    *,
    expected_checksum: str,
    input_root: str | Path,
    pipeline_root: str | Path,
    require_enabled: bool = True,
    verify_inputs: bool = True,
    verify_pipeline: bool = True,
) -> ApprovedManifest:
    manifest_path = Path(path).resolve()
    payload = manifest_path.read_bytes()
    checksum = hashlib.sha256(payload).hexdigest()
    expected = _nonzero_hex(expected_checksum, 64, "APPROVED_MANIFEST_CHECKSUM")
    if checksum != expected:
        raise ContractError(f"manifest checksum mismatch: {checksum}")
    decoded = _json_bytes(payload, "manifest")
    manifest = _exact_keys(decoded, manifest_keys(decoded), "manifest")
    feature_contract_version(manifest)
    raw_scenarios = manifest.get("scenarios")
    require_feature_and_cell_contracts_agree(
        manifest.get("feature_contract_version"),
        [s.get("cell_contract") if isinstance(s, dict) else None for s in raw_scenarios] if isinstance(raw_scenarios, list) else [])
    policy_export_schema(manifest)
    executable_files = required_pipeline_files(manifest)
    if manifest["contract"] != MANIFEST_CONTRACT:
        raise ContractError("manifest contract is invalid")
    if manifest["enabled"] is not True:
        if require_enabled:
            raise ContractError("manifest release gate is disabled")
        return ApprovedManifest(manifest_path, Path(input_root).resolve(), manifest, checksum)
    if not DATASET_KEY.fullmatch(_json_string(manifest["dataset_key"], "dataset_key")):
        raise ContractError("dataset_key is invalid")
    _canonical_identity_text(manifest["manifest_version"], 160, "manifest_version")
    _nonzero_hex(manifest["pipeline_commit"], 40, "pipeline_commit")
    _nonzero_hex(manifest["pipeline_bundle_checksum"], 64, "pipeline_bundle_checksum")
    _nonzero_hex(manifest["solver_binary_checksum"], 64, "solver_binary_checksum")
    _nonzero_hex(manifest["range_bundle_checksum"], 64, "range_bundle_checksum")
    _nonzero_hex(manifest["source_combo_order_checksum"], 64, "source_combo_order_checksum")
    _nonzero_hex(manifest["icm_model_checksum"], 64, "icm_model_checksum")
    input_checksum = _nonzero_hex(
        manifest["input_bundle_checksum"], 64, "input_bundle_checksum"
    )
    input_bundle_id_text = _json_string(
        manifest["input_bundle_id"], "input_bundle_id"
    )
    if not UUID.fullmatch(input_bundle_id_text):
        raise ContractError("input_bundle_id is invalid")
    if input_bundle_id_text != input_bundle_id(input_checksum):
        raise ContractError("input_bundle_id does not derive from input_bundle_checksum")
    _canonical_identity_text(manifest["solver_version"], 120, "solver_version")
    _validate_quality_gates(manifest["quality_gates"])
    root = Path(input_root).resolve()
    range_receipts = _range_bundle(root, manifest) if verify_inputs else {}
    source_combo_order: tuple[str, ...] = ()
    icm_models: dict[str, dict[str, Any]] = {}
    if verify_inputs:
        combo_path = _safe_relative_path(manifest["source_combo_order_path"], "source_combo_order_path")
        combo_checksum = _nonzero_hex(
            manifest["source_combo_order_checksum"], 64, "source_combo_order_checksum"
        )
        combo_file = _verify_file(root, combo_path, combo_checksum)
        try:
            combo_payload = combo_file.read_bytes().decode("utf-8")
        except (OSError, UnicodeDecodeError) as error:
            raise ContractError(
                f"source combo-order file is not readable strict UTF-8: {combo_file}"
            ) from error
        source_combo_order = parse_source_combo_order(combo_payload)
        icm_models = _icm_models(root, manifest)
    scenarios = manifest["scenarios"]
    if not isinstance(scenarios, list) or not scenarios:
        raise ContractError("manifest scenarios cannot be empty")
    scenario_ids: set[str] = set()
    scenario_by_id: dict[str, dict[str, Any]] = {}
    all_target_ids: set[str] = set()
    target_machines: set[str] = set()
    for index, raw in enumerate(scenarios):
        scenario = _validate_scenario(
            raw, index, root, range_receipts, icm_models, verify_inputs
        )
        if RECORDED_SCENARIO_FIELDS.intersection(scenario) and policy_export_schema(manifest) != "smarter-poker.pio-policy.v4":
            raise ContractError("recorded table source requires explicit policy export v4")
        if scenario["scenario_id"] in scenario_ids:
            raise ContractError(f"duplicate scenario_id: {scenario['scenario_id']}")
        scenario_ids.add(scenario["scenario_id"])
        scenario_by_id[scenario["scenario_id"]] = scenario
        for target in scenario["targets"]:
            if target["target_id"] in all_target_ids:
                raise ContractError(f"duplicate target_id: {target['target_id']}")
            all_target_ids.add(target["target_id"])
            if scenario.get("purpose", "harvest") == "harvest":
                target_machines.add(target["machine_id"])
    if target_machines != {"M1", "M2"}:
        raise ContractError("manifest must assign source targets to both M1 and M2")
    self_test = _exact_keys(manifest["self_test"], SELF_TEST_KEYS, "self_test")
    if self_test["scenario_id"] not in scenario_ids or self_test["solver_player"] not in (0, 1):
        raise ContractError("self_test scenario or solver player is invalid")
    if scenario_by_id[self_test["scenario_id"]]["objective"] == "icm":
        raise ContractError("self_test must use chip/cash EV so exploitability has chip units")
    if not NODE.fullmatch(_json_string(self_test["node"], "self_test node")):
        raise ContractError("self_test node is invalid")
    children = self_test["expected_children"]
    if (
        not isinstance(children, list)
        or len(children) < 2
        or len(children) != len(set(children))
        or any(not isinstance(x, str) or not ACTION.fullmatch(x) for x in children)
    ):
        raise ContractError("self_test expected_children is invalid")
    self_scenario = scenario_by_id[self_test["scenario_id"]]
    if any(scenario.get("purpose", "harvest") == "self_test"
           and scenario["scenario_id"] != self_test["scenario_id"]
           for scenario in scenarios):
        raise ContractError("self_test purpose must match the referenced self_test scenario")
    self_target = next(
        (target for target in self_scenario["targets"] if target["node"] == self_test["node"]),
        None,
    )
    if self_target is None or self_target["expected_children"] != children:
        raise ContractError("self_test must bind an exact declared target and child topology")
    low = _finite_number(self_test["weighted_policy_ev_min_bb"], "self_test minimum")
    high = _finite_number(self_test["weighted_policy_ev_max_bb"], "self_test maximum")
    if low > high:
        raise ContractError("self_test EV bounds are reversed")
    _finite_number(self_test["max_exploitability_pct"], "self_test exploitability", 0)
    if manifest.get("policy_representation") == "public_hist215_v1":
        from public_hist215 import validate_manifest_metadata
        validate_manifest_metadata(manifest, root, source_combo_order, verify_inputs=verify_inputs)
    if verify_pipeline:
        actual_bundle = pipeline_bundle_checksum(Path(pipeline_root), manifest["pipeline_files"], expected_files=executable_files)
        if actual_bundle != manifest["pipeline_bundle_checksum"]:
            raise ContractError(f"pipeline bundle checksum mismatch: {actual_bundle}")
    return ApprovedManifest(
        manifest_path,
        root,
        manifest,
        checksum,
        source_combo_order=source_combo_order,
        icm_models=icm_models,
    )
