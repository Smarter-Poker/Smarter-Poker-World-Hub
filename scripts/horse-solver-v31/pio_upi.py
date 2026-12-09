"""Exact Pio UPI transport, node-line reconstruction, and V31 harvesting."""

from __future__ import annotations

import math
import hashlib
import json
import queue
import re
import subprocess
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

from contract import (
    COMBO_ORDER,
    ApprovedManifest,
    ContractError,
    load_range_vector,
    parse_source_combo_order,
    validate_postflop_positions,
    validate_conditional_root_action,
    validate_conditional_history,
    validate_recorded_table_source,
    RECORDED_LINE_PROOF_SCHEMA,
)


CARD = re.compile(r"^[2-9TJQKA][cdhs]$")
BET = re.compile(r"^b([1-9][0-9]{0,78})$")
STREETS = ("flop", "turn", "river")
OPEN_ROLES = {"open", "cbet", "probe", "delayed_cbet", "barrel"}

# V31 cell contract v3 (2026-11-13, dormant until a scenario declares it).
# A scenario that declares "cell_contract": "v3" is keyed by 15 fields: the 13
# v2 fields plus "cell_contract" and "line_class", the whole public betting
# line before the node with each wager reduced to its size bucket. Two
# different bet sizes on one line therefore never share a cell unless they
# fall in the same bucket, and then build_cell_provenance refuses the tree
# (one registered cell, one public history). v3 also adds the 200 bb depth
# bucket and the "donk" role (an open node that leads into the previous
# street's aggressor, including the flop root r:0 when the in-position player
# raised preflop). Club Arena GtoDecisionContext / GtoPostflopV31 mirror this.
# A scenario without the declaration is v2 and behaves exactly as before.
CELL_CONTRACT_V3 = "v3"
V2_DEPTH_BUCKETS = (10, 20, 40, 80, 150)
V3_DEPTH_BUCKETS = (10, 20, 40, 80, 150, 200)


def scenario_cell_contract(scenario: dict[str, Any]) -> str | None:
    """None for a v2 scenario (no declaration); "v3" for a v3 scenario; anything else refused."""
    if "cell_contract" not in scenario:
        return None
    if scenario["cell_contract"] != CELL_CONTRACT_V3:
        raise PioError("scenario cell_contract must be v3 when declared")
    return CELL_CONTRACT_V3


class PioError(RuntimeError):
    """The solver process or its output violated the certified contract."""


@dataclass(frozen=True)
class NodeLine:
    street: str
    actor: int
    node_role: str
    facing_kind: str
    facing_size_bucket: str
    facing_target_chips: int | None
    facing_actor_total_chips: int | None
    pot_chips: float
    contributions: tuple[int, int]
    total_spent: tuple[int, int]
    current_target: int
    wager_active: bool
    previous_street_aggressor: int | None
    previous_street_checked_through: bool
    older_street_aggressor: int | None
    cumulative_line: tuple[int, ...]


PIO_ACK_COMMANDS = frozenset(
    {
        "add_line",
        "force_line",
        "build_tree",
        "clear_lines",
        "go",
        "is_ready",
        "reset_icm_tables",
        "set_accuracy",
        "set_board",
        "set_eff_stack",
        "set_end_string",
        "set_icm",
        "set_icm_point",
        "set_isomorphism",
        "set_pot",
        "set_rake",
        "set_range",
        "wait_for_solver",
    }
)
VECTOR_COMMANDS = frozenset({"show_strategy", "show_range", "calc_ev"})


class PioProcess:
    """One serialized, attested UPI process with canonical combo vectors.

    The licensed executable owns the wire order.  The Phase 4 artifact owns a
    different explicit order.  Startup proves the exact executable-reported
    version and hand order before any range is sent, and every vector crossing
    the boundary is translated rather than assumed.
    """

    def __init__(
        self,
        executable: str | Path,
        *,
        expected_solver_version: str,
        expected_hand_order: tuple[str, ...],
        startup_timeout_seconds: float = 30.0,
    ):
        if (
            not isinstance(expected_solver_version, str)
            or not expected_solver_version
            or expected_solver_version != expected_solver_version.strip()
            or any(
                ord(character) < 32 or ord(character) == 127
                for character in expected_solver_version
            )
        ):
            raise PioError("approved PioSOLVER version is not canonical printable text")
        if len(expected_hand_order) != 1326:
            raise PioError("approved PioSOLVER hand order is incomplete")
        self._expected_solver_version = expected_solver_version
        self._expected_hand_order = tuple(expected_hand_order)
        self._pio_to_canonical: tuple[int, ...] = ()
        executable_path = Path(executable).resolve()
        self._process = subprocess.Popen(
            [str(executable_path)],
            # Pio resolves its licensed distribution dependencies from cwd.
            cwd=executable_path.parent,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="strict",
            bufsize=1,
        )
        if self._process.stdin is None or self._process.stdout is None:
            self.close()
            raise PioError("PioSOLVER did not expose a UPI pipe")
        self._lines: queue.Queue[str | BaseException | None] = queue.Queue()
        self._lock = threading.Lock()
        self._reader = threading.Thread(target=self._read_lines, daemon=True)
        self._reader.start()
        try:
            self._initialize(startup_timeout_seconds)
        except BaseException:
            self.close()
            raise

    def _read_lines(self) -> None:
        try:
            assert self._process.stdout is not None
            for line in self._process.stdout:
                self._lines.put(line.rstrip("\r\n"))
        except BaseException as error:
            self._lines.put(error)
        finally:
            self._lines.put(None)

    def _write(self, command: str) -> None:
        if self._process.poll() is not None:
            raise PioError(f"PioSOLVER exited with code {self._process.returncode}")
        assert self._process.stdin is not None
        try:
            self._process.stdin.write(command + "\n")
            self._process.stdin.flush()
        except (BrokenPipeError, OSError) as error:
            raise PioError("PioSOLVER stdin transport failed") from error

    def _read_until_end(self, timeout_seconds: float, verb: str) -> str:
        if not math.isfinite(timeout_seconds) or timeout_seconds <= 0:
            raise PioError("UPI timeout must be a finite positive number")
        deadline = time.monotonic() + timeout_seconds
        output: list[str] = []
        in_solver_update = False
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise PioError(f"timeout waiting for PioSOLVER END after {verb}")
            try:
                line = self._lines.get(timeout=remaining)
            except queue.Empty as error:
                raise PioError(f"timeout waiting for PioSOLVER END after {verb}") from error
            if isinstance(line, BaseException):
                raise PioError("PioSOLVER output could not be decoded as UTF-8") from line
            if line is None:
                raise PioError(f"PioSOLVER exited before END after {verb}")
            # Solver progress is an asynchronous protocol message.  A
            # multiline update owns its own END; consuming that END as this
            # command's terminator desynchronizes every later response.
            if in_solver_update:
                if line == "END":
                    in_solver_update = False
                continue
            if line == "SOLVER:":
                in_solver_update = True
                continue
            if line.startswith("SOLVER: "):
                continue
            if line == "END":
                return "\n".join(output)
            output.append(line)

    @staticmethod
    def _clean_response(command: str, response: str, *, require_ack: bool = True) -> str:
        lines = [line.strip() for line in response.splitlines() if line.strip()]
        if any(line.upper().startswith(("ERROR", "ERR ")) for line in lines):
            raise PioError(f"PioSOLVER rejected {command.split()[0]}: {' | '.join(lines)[:500]}")
        verb = command.split()[0]
        if require_ack and verb in PIO_ACK_COMMANDS:
            expected = f"{verb} ok!"
            if len(lines) != 1 or lines[0].lower() != expected.lower():
                raise PioError(f"PioSOLVER returned an invalid acknowledgement for {verb}")
        return "\n".join(lines)

    @staticmethod
    def _hand_order_mapping(response: str) -> tuple[tuple[str, ...], tuple[int, ...]]:
        try:
            tokens = parse_source_combo_order(response)
        except ContractError as error:
            raise PioError(str(error)) from error
        ranks = "23456789TJQKA"
        suits = "cdhs"
        mapping: list[int] = []
        for token in tokens:
            first = ranks.index(token[0]) * 4 + suits.index(token[1])
            second = ranks.index(token[2]) * 4 + suits.index(token[3])
            low, high = sorted((first, second))
            mapping.append(high * (high - 1) // 2 + low)
        return tokens, tuple(mapping)

    def _initialize(self, timeout_seconds: float) -> None:
        # UPI 2+ emits no response terminator until this exact first command.
        self._write("set_end_string END")
        response = self._read_until_end(timeout_seconds, "set_end_string")
        lines = [line.strip() for line in response.splitlines() if line.strip()]
        activation = ["ERROR code 0:", "OK!", "Activation ok!"]
        marker_positions = [index for index, line in enumerate(lines) if line == activation[0]]
        if marker_positions:
            marker = marker_positions[0]
            if len(marker_positions) != 1 or lines[marker : marker + 3] != activation:
                raise PioError("PioSOLVER returned an invalid activation banner")
            del lines[marker : marker + 3]
        self._clean_response(
            "set_end_string END", "\n".join(lines), require_ack=False
        )
        if not lines or lines[-1].lower() != "set_end_string ok!":
            raise PioError("PioSOLVER END framing was not acknowledged")

        self._write("show_version")
        version = self._clean_response(
            "show_version",
            self._read_until_end(timeout_seconds, "show_version"),
            require_ack=False,
        )
        if version != self._expected_solver_version:
            raise PioError("PioSOLVER show_version does not match the approved manifest")

        self._write("show_hand_order")
        hand_order = self._clean_response(
            "show_hand_order",
            self._read_until_end(timeout_seconds, "show_hand_order"),
            require_ack=False,
        )
        tokens, mapping = self._hand_order_mapping(hand_order)
        if tokens != self._expected_hand_order:
            raise PioError("PioSOLVER show_hand_order does not match the approved input file")
        self._pio_to_canonical = mapping

        self._write("is_ready")
        ready = self._read_until_end(timeout_seconds, "is_ready")
        self._clean_response("is_ready", ready)

    def _outbound(self, command: str) -> str:
        if not command.startswith("set_range "):
            return command
        parts = command.split()
        if (
            len(parts) != 1328
            or parts[1] not in ("OOP", "IP")
            or len(self._pio_to_canonical) != 1326
        ):
            raise PioError("set_range must carry one player and 1,326 canonical weights")
        canonical = parts[2:]
        return " ".join(
            parts[:2] + [canonical[index] for index in self._pio_to_canonical]
        )

    def _canonicalize_vectors(self, command: str, response: str) -> str:
        verb = command.split()[0]
        if verb not in VECTOR_COMMANDS:
            return response
        if len(self._pio_to_canonical) != 1326:
            raise PioError("PioSOLVER hand order is not attested")
        output: list[str] = []
        vectors = 0
        for line in response.splitlines():
            parts = line.split()
            if len(parts) >= 1000:
                if len(parts) != 1326:
                    raise PioError(f"{verb} returned a non-1,326 solver vector")
                try:
                    [float(value) for value in parts]
                except ValueError as error:
                    raise PioError(f"{verb} returned a nonnumeric solver vector") from error
                canonical: list[str | None] = [None] * 1326
                for pio_index, canonical_index in enumerate(self._pio_to_canonical):
                    canonical[canonical_index] = parts[pio_index]
                if any(value is None for value in canonical):
                    raise PioError("PioSOLVER hand-order remap is incomplete")
                output.append(" ".join(value for value in canonical if value is not None))
                vectors += 1
            else:
                output.append(line)
        expected = 1 if verb == "show_range" else 2 if verb == "calc_ev" else None
        if vectors == 0 or (expected is not None and vectors != expected):
            raise PioError(f"{verb} returned the wrong number of solver vectors")
        return "\n".join(output)

    def command(self, command: str, timeout_seconds: float | None = None) -> str:
        text = str(command).strip()
        if not text or "\n" in text or "\r" in text or len(text) > 200_000:
            raise PioError("refusing an invalid UPI command")
        verb = text.split(" ", 1)[0]
        slow = verb in {"go", "wait_for_solver", "build_tree"}
        timeout = timeout_seconds if timeout_seconds is not None else (7200.0 if slow else 300.0)
        with self._lock:
            self._write(self._outbound(text))
            response = self._read_until_end(timeout, verb)
            cleaned = self._clean_response(text, response)
            return self._canonicalize_vectors(text, cleaned)

    def close(self) -> None:
        if self._process.poll() is None:
            self._process.terminate()
            try:
                self._process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                self._process.kill()
                self._process.wait(timeout=10)
        if self._process.stdin is not None and not self._process.stdin.closed:
            self._process.stdin.close()
        if self._process.stdout is not None and not self._process.stdout.closed:
            self._process.stdout.close()
        reader = getattr(self, "_reader", None)
        if reader is not None and reader.is_alive():
            reader.join(timeout=1)

    def __enter__(self) -> "PioProcess":
        return self

    def __exit__(self, _kind: Any, _value: Any, _traceback: Any) -> None:
        self.close()


def _numeric_vectors(raw: str) -> list[list[float]]:
    vectors: list[list[float]] = []
    for line in raw.splitlines():
        tokens = line.replace(",", " ").split()
        if len(tokens) < 1000:
            continue
        if len(tokens) != 1326:
            raise PioError("PioSOLVER returned a non-1,326 numeric vector")
        try:
            vectors.append([float(value) for value in tokens])
        except ValueError as error:
            raise PioError("PioSOLVER returned a nonnumeric vector") from error
    return vectors


def parse_vector(raw: str, *, allow_nan: bool, label: str) -> list[float]:
    vectors = _numeric_vectors(raw)
    if len(vectors) != 1:
        raise PioError(f"{label} did not contain exactly one 1,326-combo vector")
    values = vectors[0]
    for value in values:
        if math.isinf(value) or (math.isnan(value) and not allow_nan):
            raise PioError(f"{label} contains a nonfinite value")
    return values


def parse_strategy(raw: str, action_codes: list[str]) -> dict[str, list[float]]:
    vectors = _numeric_vectors(raw)
    if len(vectors) != len(action_codes):
        raise PioError(
            f"show_strategy returned {len(vectors)} vectors for {len(action_codes)} actions"
        )
    if any(any(not math.isfinite(value) for value in vector) for vector in vectors):
        raise PioError("show_strategy contains a nonfinite value")
    return dict(zip(action_codes, vectors))


def parse_calc_ev(raw: str, *, label: str) -> tuple[list[float], list[float]]:
    """Return Pio's exact (per-combo EV, matchup-mass) pair."""

    vectors = _numeric_vectors(raw)
    if len(vectors) != 2:
        raise PioError(f"{label} did not contain exact EV and matchup vectors")
    evs, matchups = vectors
    if any(not math.isfinite(value) or value < 0 for value in matchups):
        raise PioError(f"{label} matchup vector contains an invalid value")
    # Real Pio 3.8 returns undefined EV (NaN or infinity) where matchup
    # mass is exactly zero. Such combos are never serving evidence and the
    # harvester exports null, not an invented EV. Check the raw mass before
    # normalization so even tiny positive mass must retain a finite EV.
    if any(not math.isfinite(value) and weight > 0 for value, weight in zip(evs, matchups)):
        raise PioError(f"{label} EV vector contains a nonfinite value with positive matchup mass")
    return evs, matchups


def parse_children(raw: str, parent: str, *, minimum_actions: int = 2) -> list[str]:
    if type(minimum_actions) is not int or minimum_actions not in (1, 2):
        raise PioError("child parser minimum must be exactly one or two")
    prefix = parent + ":"
    depth = parent.count(":") + 1
    result: list[str] = []
    for token in raw.replace("\r", " ").replace("\n", " ").split():
        cleaned = token.strip(" ,;[]()\"")
        if cleaned.startswith(prefix) and cleaned.count(":") == depth:
            action = cleaned[len(prefix) :]
            if action in {"c", "f"} or BET.fullmatch(action):
                result.append(action)
    if len(result) < minimum_actions or len(result) != len(set(result)):
        raise PioError("show_children did not return at least "
                       + ("two" if minimum_actions == 2 else "one") + " unique direct actions")
    return result


def parse_calc_results(raw: str) -> dict[str, float]:
    """Parse Pio's named root summary without guessing a trailing number."""

    expected = {
        "running time": "running_time_seconds",
        "ev oop": "ev_oop_chips",
        "ev ip": "ev_ip_chips",
        "oop's mes": "oop_mes_chips",
        "ip's mes": "ip_mes_chips",
        "exploitable for": "exploitability_chips",
    }
    parsed: dict[str, float] = {}
    for line in raw.splitlines():
        if not line.strip() or ":" not in line:
            raise PioError("calc_results returned a malformed named field")
        name, value_text = (part.strip() for part in line.split(":", 1))
        output_name = expected.get(name.lower())
        if output_name is None or output_name in parsed or len(value_text.split()) != 1:
            raise PioError("calc_results returned an unknown or duplicate named field")
        try:
            value = float(value_text)
        except ValueError as error:
            raise PioError("calc_results returned a nonnumeric field") from error
        if not math.isfinite(value):
            raise PioError("calc_results returned a nonfinite field")
        parsed[output_name] = value
    required = set(expected.values()) - {"running_time_seconds"}
    if not required.issubset(parsed):
        raise PioError("calc_results omitted a required named field")
    # Pio 3.8 omits runtime. Keep it absent rather than inventing measured time.
    if ("running_time_seconds" in parsed and parsed["running_time_seconds"] < 0) or parsed["exploitability_chips"] < 0:
        raise PioError("calc_results returned an impossible negative metric")
    return parsed


def _bucket(fraction: float | None, all_in: bool = False) -> str:
    if all_in:
        return "all_in"
    if fraction is None or not math.isfinite(fraction) or fraction <= 0:
        return "none"
    if fraction < 0.6:
        return "small"
    if fraction < 1.1:
        return "mid"
    return "big"


def analyze_node(
    node: str,
    *,
    root_pot_chips: int,
    effective_stack_chips: int,
    preflop_aggressor: int | None,
    cell_contract: str | None = None,
) -> NodeLine:
    """Reconstruct the public line of a Pio node.

    `cell_contract` "v3" names a lead into the previous street's aggressor
    (including the flop root after an in-position preflop raise) as role
    "donk"; without it (v2) such a node is refused, exactly as before.
    """
    if cell_contract not in (None, CELL_CONTRACT_V3):
        raise PioError("unknown cell contract")
    tokens = node.split(":")
    if len(tokens) < 2 or tokens[:2] != ["r", "0"]:
        raise PioError("node must begin at r:0")
    if preflop_aggressor not in (None, 0, 1):
        raise PioError("preflop aggressor must be solver player 0, 1, or null")
    actor = 0
    street_index = 0
    pot = float(root_pot_chips)
    contributions = [0, 0]
    total_spent = [0, 0]
    current_target = 0
    wager = False
    closed = False
    closed_by_checks = False
    current_actions: list[dict[str, Any]] = []
    # Pio wager tokens are the actor's TOTAL chips since the root, across
    # streets (Pio 3.8: r:0:c:b250:c:7d:c:b500 is a 250-chip turn bet after a
    # 250-chip flop call; show_node reports spent 250/500). Chips spent before
    # this street are subtracted to get the street target.
    street_start = [0, 0]
    completed: list[tuple[int | None, bool]] = []
    last_aggressive: dict[str, Any] | None = None
    cumulative_line: list[int] = []

    for token in tokens[2:]:
        if CARD.fullmatch(token):
            if not closed or street_index >= 2:
                raise PioError("node changes street before the prior street closes")
            completed.append(
                (
                    last_aggressive["actor"] if last_aggressive is not None else None,
                    closed_by_checks,
                )
            )
            street_index += 1
            actor = 0
            contributions = [0, 0]
            street_start = list(total_spent)
            current_target = 0
            wager = False
            closed = False
            closed_by_checks = False
            current_actions = []
            last_aggressive = None
            continue
        if closed:
            raise PioError("node contains an action after a street closed")
        if token == "f":
            raise PioError("a fold is terminal and cannot be a decision-node ancestor")
        if token == "c":
            if wager:
                delta = current_target - contributions[actor]
                remaining = effective_stack_chips - total_spent[actor]
                if delta < 0 or delta > remaining:
                    raise PioError("node call exceeds the effective stack")
                contributions[actor] += delta
                total_spent[actor] += delta
                pot += delta
                action_kind = "call"
                closed = True
                closed_by_checks = False
                wager = False
            else:
                action_kind = "check"
                closed = bool(current_actions and current_actions[-1]["kind"] == "check")
                closed_by_checks = closed
            cumulative_line.append(total_spent[actor])
            current_actions.append({"actor": actor, "kind": action_kind})
            actor = 1 - actor
            continue
        match = BET.fullmatch(token)
        if not match:
            raise PioError(f"node contains an unsupported token: {token}")
        target = int(match.group(1)) - street_start[actor]
        prior_target = current_target
        if target <= contributions[actor] or (wager and target <= current_target):
            raise PioError("node wager target does not advance legal action")
        remaining = effective_stack_chips - total_spent[actor]
        actor_total_target = contributions[actor] + remaining
        if target > actor_total_target:
            raise PioError("node wager exceeds the effective stack")
        kind = "raise" if wager else "bet"
        pot_before = pot
        raise_pot_after_call = (
            pot + current_target - contributions[actor] if wager else None
        )
        if wager and (raise_pot_after_call is None or raise_pot_after_call <= 0):
            raise PioError("node raise has no positive pot after call")
        delta = target - contributions[actor]
        contributions[actor] = target
        total_spent[actor] += delta
        pot += delta
        cumulative_line.append(total_spent[actor])
        last_aggressive = {
            "actor": actor,
            "kind": kind,
            "target": target,
            "prior_target": prior_target,
            "actor_total_target": actor_total_target,
            "all_in": target == actor_total_target,
            "pot_before": pot_before,
            "raise_pot_after_call": raise_pot_after_call,
        }
        current_actions.append(dict(last_aggressive))
        current_target = target
        wager = True
        actor = 1 - actor

    if closed:
        raise PioError("node is terminal until a board card advances the street")
    street = STREETS[street_index]
    previous_aggressor: int | None = None
    previous_checked = False
    older_aggressor: int | None = None

    if wager:
        if last_aggressive is None or last_aggressive["actor"] == actor:
            raise PioError("node has no opponent wager to answer")
        if last_aggressive["all_in"]:
            role = "all_in"
            facing_kind = "all_in"
            facing_bucket = "all_in"
        elif last_aggressive["kind"] == "bet":
            role = "facing_bet"
            facing_kind = "bet"
            denominator = pot - last_aggressive["target"]
            if denominator <= 0:
                raise PioError("facing-bet denominator is not positive")
            facing_bucket = _bucket(last_aggressive["target"] / denominator)
        else:
            prior_hero = [
                (index, action)
                for index, action in enumerate(current_actions[:-1])
                if action["actor"] == actor and action["kind"] in {"bet", "raise"}
            ]
            if not prior_hero:
                raise PioError("raise-facing node has no prior hero aggression")
            # The response subtype is defined by the hero's immediately prior
            # aggression.  In a multi-raise branch the first aggression can be
            # a bet even though the hero most recently re-raised.
            hero_index, hero_action = prior_hero[-1]
            if hero_action["kind"] == "raise":
                role = "facing_raise"
            elif any(
                action["actor"] != actor and action["kind"] == "check"
                for action in current_actions[:hero_index]
            ):
                role = "check_raise"
            else:
                role = "bet_raise"
            facing_kind = "raise"
            # Classify the raise using the pot after the *raiser* called the
            # previous wager, which is the same denominator used when action
            # specs express a raise as pot_after_call_fraction.  The pot after
            # the current actor calls is larger and incorrectly understates
            # every raise faced by the next player.
            denominator = last_aggressive["raise_pot_after_call"]
            if denominator is None or denominator <= 0:
                raise PioError("facing-raise denominator is not positive")
            fraction = (
                last_aggressive["target"] - last_aggressive["prior_target"]
            ) / denominator
            facing_bucket = _bucket(fraction)
        facing_target = int(last_aggressive["target"])
        facing_actor_total = int(last_aggressive["actor_total_target"])
    else:
        if any(action["actor"] == actor for action in current_actions):
            raise PioError("actor has already acted at an apparent open node")
        if street_index == 0:
            previous_aggressor = preflop_aggressor
            if previous_aggressor == actor:
                role = "cbet"
            elif previous_aggressor is None:
                role = "open"
            elif cell_contract == CELL_CONTRACT_V3:
                role = "donk"
            else:
                raise PioError("unsupported donk-lead node was not mislabeled as open")
        else:
            previous_aggressor, previous_checked = completed[street_index - 1]
            older_aggressor = preflop_aggressor if street_index == 1 else completed[0][0]
            if previous_aggressor == actor:
                role = "barrel"
            elif previous_aggressor is not None:
                if cell_contract != CELL_CONTRACT_V3:
                    raise PioError("unsupported donk-lead node was not mislabeled as open")
                role = "donk"
            elif not previous_checked:
                raise PioError("prior street has no proven check-through")
            elif older_aggressor == actor:
                role = "delayed_cbet"
            elif older_aggressor is not None:
                role = "probe"
            else:
                role = "open"
        facing_kind = "none"
        facing_bucket = "none"
        facing_target = None
        facing_actor_total = None

    return NodeLine(
        street=street,
        actor=actor,
        node_role=role,
        facing_kind=facing_kind,
        facing_size_bucket=facing_bucket,
        facing_target_chips=facing_target,
        facing_actor_total_chips=facing_actor_total,
        pot_chips=pot,
        contributions=(contributions[0], contributions[1]),
        total_spent=(total_spent[0], total_spent[1]),
        current_target=current_target,
        wager_active=wager,
        previous_street_aggressor=previous_aggressor,
        previous_street_checked_through=previous_checked,
        older_street_aggressor=older_aggressor,
        cumulative_line=tuple(cumulative_line),
    )


LINE_CLASS_V3 = re.compile(
    r"^(?:(?:x|c|a|[br]-(?:small|mid|big))(?:\.(?:x|c|a|[br]-(?:small|mid|big)))*)?"
    r"(?:/(?:(?:x|c|a|[br]-(?:small|mid|big))(?:\.(?:x|c|a|[br]-(?:small|mid|big)))*)?){0,2}$")


def line_class_v3(node: str, *, root_pot_chips: int, effective_stack_chips: int) -> str:
    """The v3 cell-key line: every public action before `node`, size-bucketed.

    Streets are separated by "/" (a turn node has one, a river node two) and
    actions within a street by ".". Tokens: x check, c call, b-<bucket> bet,
    r-<bucket> raise, a any wager that reaches the effective stack. Buckets are
    _bucket's (small < 0.6, mid < 1.1, big >= 1.1) on the same denominators as
    the facing bucket: a bet over the pot before it, a raise increment over the
    pot after the raiser calls. The flop root is the empty line. The node must
    also pass analyze_node; this function only names the line.
    """
    tokens = node.split(":")
    if len(tokens) < 2 or tokens[:2] != ["r", "0"]:
        raise PioError("node must begin at r:0")
    if type(root_pot_chips) is not int or type(effective_stack_chips) is not int or root_pot_chips <= 0 or effective_stack_chips <= 0:
        raise PioError("line class needs positive integer pot and stack")
    pot = float(root_pot_chips)
    contributions, total, street_start = [0, 0], [0, 0], [0, 0]
    actor, current_target, wager = 0, 0, False
    streets: list[list[str]] = [[]]
    for token in tokens[2:]:
        if CARD.fullmatch(token):
            if len(streets) >= 3:
                raise PioError("node has more than three streets")
            streets.append([])
            actor, current_target, wager = 0, 0, False
            contributions = [0, 0]
            street_start = list(total)
            continue
        if token == "f":
            raise PioError("a fold is terminal and cannot be a decision-node ancestor")
        if token == "c":
            if wager:
                delta = current_target - contributions[actor]
                contributions[actor] += delta
                total[actor] += delta
                pot += delta
                wager = False
                streets[-1].append("c")
            else:
                streets[-1].append("x")
            actor = 1 - actor
            continue
        match = BET.fullmatch(token)
        if not match:
            raise PioError(f"node contains an unsupported token: {token}")
        target = int(match.group(1)) - street_start[actor]
        actor_total_target = contributions[actor] + effective_stack_chips - total[actor]
        if target <= contributions[actor] or (wager and target <= current_target) or target > actor_total_target:
            raise PioError("node wager target does not advance legal action")
        if target == actor_total_target:
            streets[-1].append("a")
        elif wager:
            denominator = pot + current_target - contributions[actor]
            if denominator <= 0:
                raise PioError("facing-raise denominator is not positive")
            streets[-1].append("r-" + _bucket((target - current_target) / denominator))
        else:
            streets[-1].append("b-" + _bucket(target / pot))
        delta = target - contributions[actor]
        contributions[actor] = target
        total[actor] += delta
        pot += delta
        current_target, wager = target, True
        actor = 1 - actor
    line = "/".join(".".join(street) for street in streets)
    if not LINE_CLASS_V3.fullmatch(line):
        raise PioError("line class is malformed")
    return line


def texture_class(board: str) -> str:
    ranks = {rank: index + 2 for index, rank in enumerate("23456789TJQKA")}
    cards = [board[index : index + 2] for index in range(0, len(board), 2)]
    if len(cards) not in (3, 4, 5) or len(set(cards)) != len(cards):
        raise PioError("texture board is invalid")
    values = [ranks.get(card[0], 0) for card in cards]
    suits = [card[1] for card in cards]
    if any(value == 0 or card[1] not in "cdhs" for value, card in zip(values, cards)):
        raise PioError("texture board is invalid")
    high_value = max(values)
    high = "A" if high_value == 14 else "B" if high_value >= 12 else "M" if high_value >= 9 else "L"
    if len(cards) == 3:
        suit_kind = "m" if len(set(suits)) == 1 else "t" if len(set(suits)) == 2 else "r"
        paired = len(set(values)) != 3
        distinct = sorted(set(values))
        connected = len(distinct) >= 2 and distinct[-1] - distinct[0] <= 4
        # A trip-rank flop (e.g. AsAdAc) has one distinct rank: never connected,
        # exactly as the engine's GtoPostflop.textureClass keys it.
        if not connected and len(distinct) >= 2 and distinct[-1] == 14 and distinct[-2] <= 5:
            connected = True
    else:
        max_suit = max(suits.count(suit) for suit in set(suits))
        suit_kind = "m" if max_suit >= 4 else "t" if max_suit == 3 else "r"
        paired = len(set(values)) != len(values)
        distinct = set(values)
        connected = any(
            sum(1 for rank in distinct if rank <= window and rank > window - 5) >= 3
            for window in range(14, 5, -1)
        )
        if not connected:
            connected = sum(1 for rank in distinct if rank <= 5 or rank == 14) >= 3
    return high + suit_kind + ("p" if paired else "u") + ("c" if connected else "d")


def _format_number(value: int | float) -> str:
    number = float(value)
    if not math.isfinite(number) or number < 0:
        raise PioError("UPI numeric argument is invalid")
    return (
        str(int(number))
        if number.is_integer()
        else format(number, ".12f").rstrip("0").rstrip(".")
    )


def _icm_setup_commands(
    scenario: dict[str, Any], icm_model: dict[str, Any] | None
) -> list[str]:
    model_id = scenario.get("icm_model_id")
    if scenario.get("objective") != "icm":
        if model_id is not None or icm_model is not None:
            raise PioError("cash/chip EV may not configure an ICM table")
        return []
    if scenario.get("rake") is not None:
        raise PioError("Pio rake and ICM are mutually exclusive")
    if not isinstance(icm_model, dict) or icm_model.get("model_id") != model_id:
        raise PioError("the scenario's approved ICM model is absent")
    oop_stack = icm_model.get("oop_stack_chips")
    ip_stack = icm_model.get("ip_stack_chips")
    if (
        isinstance(oop_stack, bool)
        or not isinstance(oop_stack, int)
        or oop_stack <= 0
        or isinstance(ip_stack, bool)
        or not isinstance(ip_stack, int)
        or ip_stack <= 0
        or min(oop_stack, ip_stack) != scenario.get("effective_stack_chips")
    ):
        raise PioError("approved ICM stacks do not match the scenario")
    points = icm_model.get("points")
    payout_per_chip = icm_model.get("payout_per_chip")
    if isinstance(payout_per_chip, bool) or not isinstance(payout_per_chip, (int, float)) or not math.isfinite(payout_per_chip) or payout_per_chip <= 0:
        raise PioError("approved ICM payout-to-chip normalization is absent or invalid")
    if icm_model.get("root_pot_chips") != scenario.get("pot_chips"):
        raise PioError("approved ICM root pot does not match the scenario")
    if not isinstance(points, (tuple, list)) or len(points) < 4:
        raise PioError("approved ICM interpolation points are incomplete")
    commands = ["reset_icm_tables"]
    seen: set[tuple[str, int]] = set()
    for point in points:
        if not isinstance(point, (tuple, list)) or len(point) != 3:
            raise PioError("approved ICM interpolation point is malformed")
        player, stack, utility = point
        if (
            player not in ("OOP", "IP")
            or isinstance(stack, bool)
            or not isinstance(stack, int)
            or stack < 0
            or (player, stack) in seen
        ):
            raise PioError("approved ICM interpolation point is invalid")
        seen.add((player, stack))
        commands.append(
            f"set_icm_point {player} {stack} {_format_number(utility / payout_per_chip)}"
        )
    if {player for player, _stack in seen} != {"OOP", "IP"}:
        raise PioError("approved ICM interpolation points omit a player")
    # Licensed Pio 3.8 snapshots the payoff table when set_icm activates it.
    # Acknowledged points added afterward do not refresh that active table.
    commands.append(f"set_icm {oop_stack} {ip_stack}")
    return commands


def setup_commands(
    scenario: dict[str, Any],
    oop_range: list[float],
    ip_range: list[float],
    *,
    icm_model: dict[str, Any] | None = None,
) -> list[str]:
    validate_conditional_root_action(scenario)
    conditional_prefix = validate_conditional_history(scenario)
    if (
        len(oop_range) != 1326
        or len(ip_range) != 1326
        or any(not math.isfinite(value) or value < 0 or value > 1 for value in oop_range)
        or any(not math.isfinite(value) or value < 0 or value > 1 for value in ip_range)
    ):
        raise PioError("approved Pio ranges must contain exactly 1,326 weights")
    commands = [
        f"set_pot 0 0 {scenario['pot_chips']}",
        f"set_eff_stack {scenario['effective_stack_chips']}",
        f"set_board {scenario['flop_board']}",
        "set_range OOP " + " ".join(_format_number(value) for value in oop_range),
        "set_range IP " + " ".join(_format_number(value) for value in ip_range),
        "set_isomorphism 1 0",
        "clear_lines",
    ]
    commands.extend(
        "add_line " + " ".join(_format_number(value) for value in line)
        for line in scenario["tree_lines"]
    )
    if "conditional_root_action" in scenario:
        commands.append(f"force_line {scenario['effective_stack_chips']}")
    elif conditional_prefix is not None:
        commands.append("force_line " + " ".join(str(value) for value in conditional_prefix))
    # Pio 3.8's set_rake requires an existing tree, including the zero-rake
    # command used before installing ICM. Select the EV model before solving.
    commands.append("build_tree")
    if scenario.get("objective") == "icm":
        # Pio keeps the EV model in global state across trees.  Explicitly
        # disable rake before installing an ICM model so a prior cash tree can
        # never leak its rake into this solve.
        commands.append("set_rake 0 0")
        commands.extend(_icm_setup_commands(scenario, icm_model))
    else:
        # Likewise, clear every prior ICM interpolation table before selecting
        # the cash/chip-EV rake model for this tree.
        commands.append("reset_icm_tables")
        rake = scenario.get("rake")
        if (
            not isinstance(rake, list)
            or len(rake) != 2
            or isinstance(rake[1], bool)
            or not isinstance(rake[1], int)
            or rake[1] < 0
            or not isinstance(rake[0], (int, float))
            or isinstance(rake[0], bool)
            or not math.isfinite(float(rake[0]))
            or not 0 <= float(rake[0]) <= 1
        ):
            raise PioError("rake must be exactly [fraction, integer cap]")
        commands.append(f"set_rake {_format_number(rake[0])} {rake[1]}")
    accuracy = scenario.get("solve_accuracy")
    if (
        isinstance(accuracy, bool)
        or not isinstance(accuracy, (int, float))
        or not math.isfinite(float(accuracy))
        or not 0 < float(accuracy) <= 0.01
    ):
        raise PioError("solve_accuracy must be a fraction in (0, 0.01]")
    commands.extend(
        (
            f"set_accuracy {_format_number(accuracy)} fraction",
            "go",
            "wait_for_solver",
        )
    )
    rake_commands = [command for command in commands if command.startswith("set_rake ")]
    icm_resets = [command for command in commands if command == "reset_icm_tables"]
    active_icm_commands = [
        command
        for command in commands
        if command.startswith(("set_icm ", "set_icm_point "))
    ]
    if len(icm_resets) != 1:
        raise PioError("every scenario must clear inherited ICM state exactly once")
    if scenario.get("objective") == "icm":
        if rake_commands != ["set_rake 0 0"] or not active_icm_commands:
            raise PioError("an ICM scenario must disable rake and install one ICM model")
        activations = [command for command in active_icm_commands if command.startswith("set_icm ")]
        if len(activations) != 1 or active_icm_commands[-1] != activations[0]:
            raise PioError("ICM must activate exactly once after every interpolation point")
    elif len(rake_commands) != 1 or active_icm_commands:
        raise PioError("a cash/chip-EV scenario must clear ICM and install one rake model")
    # Preserve list.index's first occurrence while checking dense ICM tables
    # in linear time, including when a session can reuse their exact points.
    first_position: dict[str, int] = {}
    for position, command in enumerate(commands):
        first_position.setdefault(command, position)
    build_position = first_position["build_tree"]
    go_position = first_position["go"]
    if any(
        not build_position < first_position[command] < go_position
        for command in rake_commands + icm_resets + active_icm_commands
    ):
        raise PioError("the EV model must be configured after build_tree and before go")
    return commands


class PioSetupSession:
    """Exact acknowledged ICM table reuse within one owned UPI process.

    The pure setup_commands path remains the complete cold reference. Only
    this explicit setup operation can reuse its table; ordinary commands are
    never suppressed or answered with manufactured acknowledgements.
    """

    _READ_ONLY = frozenset({"calc_ev", "calc_results", "show_children", "show_node",
                            "show_strategy", "show_range", "is_ready"})

    def __init__(self, pio: Callable[[str], str]):
        self._pio = pio
        self._table_identity: str | None = None

    def invalidate(self) -> None:
        self._table_identity = None

    def _send(self, command: str) -> str:
        try:
            return PioProcess._clean_response(command, self._pio(command))
        except BaseException:
            self.invalidate()
            raise

    def __call__(self, command: str) -> str:
        # Self-tests and all raw model/tree mutations invalidate the receipt.
        # A future unknown command cannot silently preserve a stale table.
        if command.split(" ", 1)[0] not in self._READ_ONLY:
            self.invalidate()
        return self._send(command)

    def setup(self, scenario: dict[str, Any], oop_range: list[float],
              ip_range: list[float], *, icm_model: dict[str, Any] | None,
              manifest_checksum: str) -> None:
        try:
            # Validate every model point, range and scenario on hits as well.
            commands = setup_commands(scenario, oop_range, ip_range, icm_model=icm_model)
            identity = None
            skipped: set[int] = set()
            if scenario.get("objective") == "icm":
                if not re.fullmatch(r"[0-9a-f]{64}", manifest_checksum):
                    raise PioError("ICM session requires the exact manifest identity")
                table_commands = [c for c in commands if c == "reset_icm_tables"
                                  or c.startswith(("set_icm_point ", "set_icm "))]
                identity = hashlib.sha256(json.dumps(
                    {"manifest": manifest_checksum, "model": icm_model,
                     "pot": scenario["pot_chips"], "stack": scenario["effective_stack_chips"],
                     "table_commands": table_commands},
                    sort_keys=True, separators=(",", ":"), allow_nan=False,
                ).encode("utf-8")).hexdigest()
                if identity == self._table_identity:
                    skipped = {i for i, c in enumerate(commands)
                               if c == "reset_icm_tables" or c.startswith("set_icm_point ")}
            # A receipt is committed only after every real command succeeds.
            self.invalidate()
            for i, command in enumerate(commands):
                if i not in skipped:
                    self._send(command)
            self._table_identity = identity
        except BaseException:
            self.invalidate()
            raise


def solve_scenario(
    pio: Callable[[str], str], scenario: dict[str, Any], manifest: ApprovedManifest
) -> dict[str, float]:
    oop_range = load_range_vector(manifest.input_root / scenario["oop_range_path"])
    ip_range = load_range_vector(manifest.input_root / scenario["ip_range_path"])
    model_id = scenario.get("icm_model_id")
    icm_model = manifest.icm_models.get(model_id) if isinstance(model_id, str) else None
    if isinstance(pio, PioSetupSession):
        pio.setup(scenario, oop_range, ip_range, icm_model=icm_model,
                  manifest_checksum=manifest.checksum)
    else:
        for command in setup_commands(
            scenario, oop_range, ip_range, icm_model=icm_model
        ):
            pio(command)
    summary = parse_calc_results(pio("calc_results"))
    exploitability_fraction = summary["exploitability_chips"] / scenario["pot_chips"]
    # In chip/cash EV the named calc_results unit is chips, so independently
    # prove the accuracy stop.  ICM replaces chip utility; its exact values are
    # still parsed and finite, while set_accuracy/wait_for_solver own the stop.
    if (
        scenario["objective"] != "icm"
        and exploitability_fraction > scenario["solve_accuracy"] + 1e-9
    ):
        raise PioError("PioSOLVER stopped above the approved accuracy fraction")
    return {
        **summary,
        "exploitability_fraction": exploitability_fraction,
        "exploitability_pct": exploitability_fraction * 100,
    }


def _combo_cards() -> list[tuple[str, str]]:
    deck = [rank + suit for rank in "23456789TJQKA" for suit in "cdhs"]
    return [(deck[low], deck[high]) for high in range(1, 52) for low in range(high)]


COMBO_CARDS = _combo_cards()


def _action_spec(code: str, line: NodeLine, effective_stack_chips: int) -> dict[str, Any]:
    if code == "f":
        return {"family": "fold", "size_unit": "none", "size_value": None, "all_in": False}
    if code == "c":
        family = "call" if line.wager_active else "check"
        return {"family": family, "size_unit": "none", "size_value": None, "all_in": False}
    match = BET.fullmatch(code)
    if not match:
        raise PioError(f"unsupported Pio action: {code}")
    actor = line.actor
    # Cumulative-since-root Pio token minus the chips spent on earlier streets.
    target = int(match.group(1)) - (line.total_spent[actor] - line.contributions[actor])
    actor_total_target = line.contributions[actor] + effective_stack_chips - line.total_spent[actor]
    if target <= line.contributions[actor] or target > actor_total_target:
        raise PioError(f"Pio child {code} is outside the actor's legal stack")
    if target == actor_total_target:
        return {"family": "all_in", "size_unit": "all_in", "size_value": None, "all_in": True}
    if line.wager_active:
        denominator = line.pot_chips + line.current_target - line.contributions[actor]
        fraction = (target - line.current_target) / denominator
        family = "raise"
        unit = "pot_after_call_fraction"
    else:
        denominator = line.pot_chips
        fraction = target / denominator
        family = "bet"
        unit = "pot_fraction"
    if denominator <= 0 or not 0 < fraction <= 20:
        raise PioError(f"Pio child {code} has an invalid sizing denominator")
    return {
        "family": family,
        "size_unit": unit,
        "size_value": round(fraction, 8),
        "all_in": False,
    }


def _normalized_frequencies(
    raw: dict[str, list[float]], live: list[bool]
) -> dict[str, list[float]]:
    actions = list(raw)
    result = {action: [0.0] * 1326 for action in actions}
    for index in range(1326):
        values = [raw[action][index] for action in actions]
        if any(not math.isfinite(value) or value < -1e-9 or value > 1.000000001 for value in values):
            raise PioError(f"strategy contains an invalid frequency at combo {index}")
        total = sum(values)
        if not live[index]:
            # Pio can retain a conditional strategy for a hand whose exact
            # matchup mass is zero. It is not occurrence evidence: keep the
            # finite/bounds validation above, then export zero frequencies.
            continue
        if not 0.98 <= total <= 1.02:
            raise PioError(f"live combo {index} frequencies sum to {total}")
        normalized = [max(0.0, value / total) for value in values]
        largest = max(range(len(actions)), key=lambda position: normalized[position])
        rounded = [round(value, 8) for value in normalized]
        rounded[largest] = round(1.0 - sum(value for pos, value in enumerate(rounded) if pos != largest), 8)
        if any(value < 0 or value > 1 for value in rounded) or abs(sum(rounded) - 1) > 0.0000001:
            raise PioError(f"combo {index} cannot be normalized without distortion")
        for position, action in enumerate(actions):
            result[action][index] = rounded[position]
    return result


def _node_board_matches(target: dict[str, Any], scenario: dict[str, Any]) -> None:
    cards = [token for token in target["node"].split(":") if CARD.fullmatch(token)]
    if target["board"] != scenario["flop_board"] + "".join(cards):
        raise PioError("target board and node path disagree")


def target_context(scenario: dict[str, Any], target: dict[str, Any]) -> dict[str, Any]:
    try:
        validate_postflop_positions(scenario)
    except ContractError as error:
        raise PioError(str(error)) from error
    _node_board_matches(target, scenario)
    contract = scenario_cell_contract(scenario)
    line = analyze_node(
        target["node"],
        root_pot_chips=scenario["pot_chips"],
        effective_stack_chips=scenario["effective_stack_chips"],
        preflop_aggressor=scenario["preflop_aggressor_solver_player"],
        cell_contract=contract,
    )
    expected = (target["node_role"], target["facing_kind"], target["facing_size_bucket"])
    actual = (line.node_role, line.facing_kind, line.facing_size_bucket)
    if actual != expected:
        raise PioError(f"target {target['target_id']} declares {expected} but the line proves {actual}")
    positions = (scenario["oop_position"], scenario["ip_position"])
    return {
        "street": line.street,
        "game_family": scenario["game_family"],
        "objective": scenario["objective"],
        "utility_context": scenario["utility_context"],
        "table_size": scenario["table_size"],
        "pot_type": scenario["pot_type"],
        "hero_position": positions[line.actor],
        "opponent_position": positions[1 - line.actor],
        "depth_bucket": scenario["depth_bucket"],
        "texture_class": texture_class(target["board"]),
        "node_role": line.node_role,
        "facing_kind": line.facing_kind,
        "facing_size_bucket": line.facing_size_bucket,
        **({"cell_contract": CELL_CONTRACT_V3,
            "line_class": line_class_v3(target["node"], root_pot_chips=scenario["pot_chips"],
                                        effective_stack_chips=scenario["effective_stack_chips"])}
           if contract == CELL_CONTRACT_V3 else {}),
    }


def complete_node_state(scenario: dict[str, Any], target: dict[str, Any], *,
                        icm_model: dict[str, Any] | None = None,
                        icm_model_checksum: str | None = None) -> dict[str, Any]:
    """Exact solver-effective public state, not actual unequal table stacks."""
    bb, root, stack = (scenario[key] for key in ("chips_per_bb", "pot_chips", "effective_stack_chips"))
    if any(type(value) is not int or value <= 0 for value in (bb, root, stack)):
        raise PioError("complete state requires positive integer chip inputs")
    validate_postflop_positions(scenario)
    if not isinstance(icm_model_checksum, str) or not re.fullmatch(r"[0-9a-f]{64}", icm_model_checksum) or icm_model_checksum == "0" * 64:
        raise PioError("complete state requires the approved ICM bundle checksum")
    # Reuse the actual setup owner to validate the exact model the tree used.
    _icm_setup_commands(scenario, icm_model)
    utility = {"objective": scenario["objective"], "utility_context": scenario["utility_context"],
               # Canonical ICM input uses null (mutually exclusive cash rake),
               # but the actual Pio tree explicitly has rake disabled as 0 0.
               "rake": [0, 0] if scenario["objective"] == "icm" else scenario["rake"], "icm_model_bundle_checksum": icm_model_checksum,
               "icm_model": None}
    if icm_model is not None:
        source = icm_model.get("source_snapshot_checksum")
        if not isinstance(source, str) or not re.fullmatch(r"[0-9a-f]{64}", source) or source == "0" * 64:
            raise PioError("complete state requires the approved numerical ICM snapshot")
        utility["icm_model"] = {key: icm_model[key] for key in (
            "model_id", "source_snapshot_checksum", "oop_stack_chips", "ip_stack_chips",
            "root_pot_chips", "payout_per_chip")}
    line = analyze_node(target["node"], root_pot_chips=root,
                        effective_stack_chips=stack,
                        preflop_aggressor=scenario["preflop_aggressor_solver_player"],
                        cell_contract=scenario_cell_contract(scenario))
    actor, stage, pot, bet, increment = 0, 0, root, 0, bb
    contributions, spent, history = [0, 0], [0, 0], []
    street_start = [0, 0]
    for token in target["node"].split(":")[2:]:
        if CARD.fullmatch(token):
            stage += 1
            actor, bet, increment = 0, 0, bb
            contributions = [0, 0]
            street_start = list(spent)
            continue
        old = contributions[actor]
        remaining = stack - spent[actor]
        if token == "c":
            family = "call" if bet > old else "check"
            target_chips = bet
        elif token.startswith("b") and token[1:].isdigit():
            target_chips = int(token[1:]) - street_start[actor]
            all_in = target_chips == old + remaining
            if target_chips <= bet or target_chips > old + remaining:
                raise PioError("invalid complete-state wager")
            if target_chips < bet + increment and not all_in:
                raise PioError("wager is below the full minimum raise")
            family = "all_in" if all_in else ("raise" if bet else "bet")
            raised_by = target_chips - bet
            if raised_by >= increment:
                increment = raised_by
            bet = target_chips
        else:
            raise PioError("unsupported public action in complete state")
        paid = target_chips - old
        if paid < 0 or paid > remaining:
            raise PioError("invalid complete-state payment")
        contributions[actor] = target_chips
        spent[actor] += paid
        pot += paid
        history.append({"street": ("flop", "turn", "river")[stage],
                        "solver_player": actor, "position": scenario["oop_position" if actor == 0 else "ip_position"],
                        "family": family, "target_chips": target_chips})
        actor = 1 - actor
    if (actor != line.actor or pot != line.pot_chips or tuple(contributions) != line.contributions
            or tuple(spent) != line.total_spent or bet != line.current_target):
        raise PioError("complete state disagrees with authoritative node chronology")
    return {
        "schema": "smarter-poker.pio-complete-public-state.v1",
        "stack_semantics": "solver-effective-behind-at-root", "utility": utility,
        "node": target["node"], "board": target["board"], "root_board": scenario["flop_board"],
        "street": ("flop", "turn", "river")[stage], "acting_solver_player": actor,
        "table_size": scenario["table_size"],
        "positions": [scenario["oop_position"], scenario["ip_position"]],
        "chips_per_bb": bb, "root_pot_chips": root, "root_behind_chips": [stack, stack],
        "pot_chips": pot, "contributions_chips": contributions,
        "total_spent_chips": spent, "remaining_chips": [stack - value for value in spent],
        "current_target_chips": bet, "to_call_chips": bet - contributions[actor],
        "last_full_raise_increment_chips": increment, "minimum_raise_target_chips": bet + increment,
        "public_history": history,
    }


def harvest_node(
    pio: Callable[[str], str],
    scenario: dict[str, Any],
    target: dict[str, Any],
    *,
    manifest_checksum: str,
    source_combo_order_checksum: str,
    range_bundle_checksum: str,
    policy_export_schema: str = "smarter-poker.pio-policy.v3",
    icm_model: dict[str, Any] | None = None,
    icm_model_checksum: str | None = None,
    conditional_input_ranges: dict[str, list[float]] | None = None,
) -> dict[str, Any]:
    if policy_export_schema not in ("smarter-poker.pio-policy.v3", "smarter-poker.pio-policy.v4"):
        raise PioError("unknown policy export schema")
    try:
        recorded_source = validate_recorded_table_source(scenario, icm_model=icm_model, require_icm_model=True)
    except ContractError as error:
        raise PioError(str(error)) from error
    if recorded_source is not None and policy_export_schema != "smarter-poker.pio-policy.v4":
        raise PioError("recorded table source requires explicit policy export v4")
    context = target_context(scenario, target)
    line = analyze_node(
        target["node"],
        root_pot_chips=scenario["pot_chips"],
        effective_stack_chips=scenario["effective_stack_chips"],
        preflop_aggressor=scenario["preflop_aggressor_solver_player"],
        cell_contract=scenario_cell_contract(scenario),
    )
    node = target["node"]
    children = parse_children(pio(f"show_children {node}"), node)
    if children != target["expected_children"]:
        raise PioError(
            f"{target['target_id']} children changed: expected {target['expected_children']}, got {children}"
        )
    player = "OOP" if line.actor == 0 else "IP"
    raw_frequencies = parse_strategy(pio(f"show_strategy {node}"), children)
    reach = parse_vector(
        pio(f"show_range {player} {node}"), allow_nan=False, label="show_range"
    )
    policy_ev, matchups = parse_calc_ev(
        pio(f"calc_ev {player} {node}"), label="policy EV"
    )
    if "conditional_history" in scenario:
        validate_conditional_history(scenario)
        if conditional_input_ranges is None:
            raise PioError("conditional export requires original approved input ranges")
        other = "IP" if player == "OOP" else "OOP"
        actual_ranges = {player: reach, other: parse_vector(
            pio(f"show_range {other} {node}"), allow_nan=False, label="conditional opponent range")}
        validate_conditional_support(scenario, target, conditional_input_ranges, actual_ranges,
                                     player, matchups)
    action_ev: dict[str, list[float]] = {}
    for action in children:
        evs, _action_matchups = parse_calc_ev(
            pio(f"calc_ev {player} {node}:{action}"),
            label=f"action EV {action}",
        )
        action_ev[action] = evs
    board_cards = {
        target["board"][index : index + 2] for index in range(0, len(target["board"]), 2)
    }
    live: list[bool] = []
    normalized_matchups: list[float] = []
    for index, weight in enumerate(matchups):
        blocked = any(card in board_cards for card in COMBO_CARDS[index])
        reach_weight = reach[index]
        if not math.isfinite(reach_weight) or reach_weight < 0 or reach_weight > 1.000000001:
            raise PioError(f"show_range contains an invalid weight at combo {index}")
        if blocked and (abs(weight) > 0.0000001 or abs(reach_weight) > 0.0000001):
            raise PioError(f"board-blocked combo {index} has nonzero solver weight")
        if weight > 0 and reach_weight <= 0:
            raise PioError(f"calc_ev reports matchups for unreachable combo {index}")
        normalized_weight = 0.0 if blocked else round(weight, 8)
        if not blocked and weight > 0 and normalized_weight == 0:
            # Never erase real positive occurrence mass by decimal rounding.
            normalized_weight = weight
        normalized_matchups.append(normalized_weight)
        live.append(normalized_weight > 0)
    frequencies = _normalized_frequencies(raw_frequencies, live)
    policy_evs_bb: list[float | None] = []
    action_evs_bb = {action: [] for action in children}
    chips_per_bb = scenario["chips_per_bb"]
    for index in range(1326):
        if not live[index]:
            policy_evs_bb.append(None)
            for action in children:
                action_evs_bb[action].append(None)
            continue
        values = [action_ev[action][index] for action in children]
        if not math.isfinite(policy_ev[index]) or any(not math.isfinite(value) for value in values):
            raise PioError(f"live combo {index} is missing policy or action EV")
        policy_value = round(policy_ev[index] / chips_per_bb, 6)
        action_values = [round(value / chips_per_bb, 6) for value in values]
        mixed = sum(frequencies[action][index] * action_values[pos] for pos, action in enumerate(children))
        if abs(policy_value - mixed) > 0.02:
            raise PioError(
                f"combo {index} policy EV differs from its action-frequency EV by {abs(policy_value - mixed):.6f} bb"
            )
        policy_evs_bb.append(policy_value)
        for position, action in enumerate(children):
            action_evs_bb[action].append(action_values[position])
    full_context = {
        **context,
        "board": target["board"],
        "facing_target_chips": line.facing_target_chips,
        "facing_actor_total_chips": line.facing_actor_total_chips,
    }
    result = {
        "schema": policy_export_schema,
        "node": node,
        "node_context": full_context,
        "line_proof": {
            "schema": "smarter-poker.pio-line-proof.v1",
            "manifest_checksum": manifest_checksum,
            "hero_solver_player": line.actor,
            "preflop_aggressor_solver_player": scenario[
                "preflop_aggressor_solver_player"
            ],
            "root_pot_chips": scenario["pot_chips"],
            "effective_stack_chips": scenario["effective_stack_chips"],
            "chips_per_bb": scenario["chips_per_bb"],
        },
        "action_specs": {
            action: _action_spec(action, line, scenario["effective_stack_chips"])
            for action in children
        },
        "frequencies": frequencies,
        "policy_evs_bb": policy_evs_bb,
        "action_evs_bb": action_evs_bb,
        "matchups": normalized_matchups,
        "source_combo_order_checksum": source_combo_order_checksum,
        "range_bundle_checksum": range_bundle_checksum,
    }
    if policy_export_schema == "smarter-poker.pio-policy.v4":
        if recorded_source is not None:
            result["line_proof"].update({"schema": RECORDED_LINE_PROOF_SCHEMA, **recorded_source})
        ranges = {player: reach}
        other = "IP" if player == "OOP" else "OOP"
        ranges[other] = parse_vector(pio(f"show_range {other} {node}"), allow_nan=False, label="show_range")
        for name, weights in ranges.items():
            for index, weight in enumerate(weights):
                if not math.isfinite(weight) or not 0 <= weight <= 1 or (any(card in board_cards for card in COMBO_CARDS[index]) and weight != 0):
                    raise PioError(f"{name} exact range has invalid weight at combo {index}")
        result["complete_public_state"] = complete_node_state(scenario, target, icm_model=icm_model, icm_model_checksum=icm_model_checksum)
        result["solver_ranges"] = {"schema": "smarter-poker.pio-exact-node-ranges.v1", "OOP": ranges["OOP"], "IP": ranges["IP"]}
    return result


def validate_conditional_support(
    scenario: dict[str, Any], target: dict[str, Any],
    inputs: dict[str, list[float]], actual: dict[str, list[float]],
    actor: str, matchups: list[float],
) -> None:
    """Refuse pruned or changed input beliefs; never manufacture occurrence mass."""
    validate_conditional_history(scenario)
    board = {target["board"][i:i + 2] for i in range(0, len(target["board"]), 2)}
    masks: dict[str, list[int]] = {}
    for player in ("OOP", "IP"):
        original, observed = inputs.get(player), actual.get(player)
        if original is None or observed is None or len(original) != 1326 or len(observed) != 1326:
            raise PioError("conditional support requires both complete input and target ranges")
        indices, scale = [], None
        for index, cards in enumerate(COMBO_CARDS):
            before, after = original[index], observed[index]
            if any(not math.isfinite(v) or not 0 <= v <= 1 for v in (before, after)):
                raise PioError("conditional range contains invalid weight")
            expected_live = before > 0 and not board.intersection(cards)
            if (after > 0) != expected_live:
                raise PioError(f"conditional history changed {player} legal input support at combo {index}")
            if expected_live:
                ratio = after / before
                if not math.isfinite(ratio) or ratio <= 0:
                    raise PioError("conditional range scale is not finite and positive")
                if scale is None:
                    scale = ratio
                elif not math.isclose(ratio, scale, rel_tol=1e-6, abs_tol=0.0):
                    raise PioError(f"conditional history changed {player} relative input weights")
                indices.append(index)
        if not indices:
            raise PioError("conditional history has an empty legal input range")
        masks[player] = indices
    if actor not in masks or len(matchups) != 1326:
        raise PioError("conditional matchup evidence is incomplete")
    other = "IP" if actor == "OOP" else "OOP"
    for index in masks[actor]:
        cards = set(COMBO_CARDS[index])
        if any(not cards.intersection(COMBO_CARDS[j]) for j in masks[other]):
            if not math.isfinite(matchups[index]) or matchups[index] <= 0:
                raise PioError(f"conditional history omitted positive actor matchups at combo {index}")


def run_icm_activation_self_test(pio: Callable[[str], str]) -> dict[str, float]:
    """Isolated protocol fixture, never a serving scenario or source artifact.

    PioProcess remaps canonical ranges/vectors through the attested native
    order. The royal-flush board ties both singleton hands; linear payout
    utility makes each player's independently known net EV 500/2 chips.
    """
    def command(text: str) -> str:
        return PioProcess._clean_response(text, pio(text))

    hands = {"OOP": {"Ah", "Ad"}, "IP": {"Kh", "Kd"}}
    indices = {player: next(i for i, cards in enumerate(COMBO_CARDS) if set(cards) == hand)
               for player, hand in hands.items()}
    commands = ["set_pot 0 0 500", "set_eff_stack 1000", "set_board AsKsQsJsTs"]
    commands += ["set_range " + player + " " + " ".join("1" if i == indices[player] else "0" for i in range(1326))
                 for player in ("OOP", "IP")]
    commands += ["clear_lines", "add_line 0 0", "add_line 1000 1000", "build_tree", "set_rake 0 0", "reset_icm_tables"]
    commands += _icm_setup_commands(
        {"objective": "icm", "icm_model_id": "analytic.linear", "rake": None,
         "effective_stack_chips": 1000, "pot_chips": 500},
        {"model_id": "analytic.linear", "oop_stack_chips": 1000, "ip_stack_chips": 1000,
         "root_pot_chips": 500, "payout_per_chip": 1.0,
         "points": (("OOP", 0, 0.0), ("OOP", 2500, 2500.0),
                    ("IP", 0, 0.0), ("IP", 2500, 2500.0))})[1:]
    commands += ["go 1 steps", "wait_for_solver"]
    try:
        for text in commands:
            command(text)
        summary = parse_calc_results(command("calc_results"))
        for player in ("OOP", "IP"):
            named = summary["ev_" + player.lower() + "_chips"]
            evs, weights = parse_calc_ev(command("calc_ev " + player + " r:0"), label="ICM activation self-test")
            live = [i for i, weight in enumerate(weights) if weight > 0]
            if live != [indices[player]] or abs(named - 250.0) > 0.0005 or abs(evs[indices[player]] - 250.0) > 0.0005:
                raise PioError("ICM activation self-test failed its independently known nonzero utility")
        if summary["exploitability_chips"] > 0.0005:
            raise PioError("ICM activation self-test returned unexpected exploitability")
        return {"ev_oop_chips": summary["ev_oop_chips"], "ev_ip_chips": summary["ev_ip_chips"]}
    finally:
        # Even a refused fixture may not leave its payoff table in the study.
        command("reset_icm_tables")


def run_self_test(
    pio: Callable[[str], str],
    scenario: dict[str, Any],
    contract: dict[str, Any],
    convergence: dict[str, float] | None = None,
) -> dict[str, float]:
    node = contract["node"]
    line = analyze_node(
        node,
        root_pot_chips=scenario["pot_chips"],
        effective_stack_chips=scenario["effective_stack_chips"],
        preflop_aggressor=scenario["preflop_aggressor_solver_player"],
    )
    if line.actor != contract["solver_player"]:
        raise PioError("self-test player does not own the approved node")
    children = parse_children(pio(f"show_children {node}"), node)
    if children != contract["expected_children"]:
        raise PioError("self-test action topology changed")
    parse_strategy(pio(f"show_strategy {node}"), children)
    player = "OOP" if line.actor == 0 else "IP"
    evs, weights = parse_calc_ev(
        pio(f"calc_ev {player} {node}"), label="self-test EV"
    )
    numerator = 0.0
    denominator = 0.0
    for weight, ev in zip(weights, evs):
        if weight > 0:
            if not math.isfinite(weight) or not math.isfinite(ev):
                raise PioError("self-test has a nonfinite live EV")
            numerator += weight * ev
            denominator += weight
    if denominator <= 0:
        raise PioError("self-test range has no live combos")
    weighted_ev_bb = numerator / denominator / scenario["chips_per_bb"]
    solve_receipt = convergence or {
        **parse_calc_results(pio("calc_results")),
    }
    exploitability = (
        solve_receipt["exploitability_chips"] / scenario["pot_chips"] * 100
    )
    if not contract["weighted_policy_ev_min_bb"] <= weighted_ev_bb <= contract[
        "weighted_policy_ev_max_bb"
    ]:
        raise PioError(f"self-test EV {weighted_ev_bb:.6f} is outside its approved bounds")
    if exploitability > contract["max_exploitability_pct"]:
        raise PioError(
            f"self-test exploitability {exploitability:.6f} exceeds the approved maximum"
        )
    return {"weighted_policy_ev_bb": weighted_ev_bb, "exploitability_pct": exploitability}


def validate_pipeline_imports() -> None:
    """Cheap local invariants used before launching the licensed solver."""
    if len(COMBO_CARDS) != 1326 or COMBO_ORDER.count("1325") != 1:
        raise ContractError("canonical combo mapping is incomplete")
    if texture_class("AsKd7c") != "Arud" or texture_class("QhJdTh") != "Btuc":
        raise ContractError("Python texture classifier diverged from the V31 contract")
