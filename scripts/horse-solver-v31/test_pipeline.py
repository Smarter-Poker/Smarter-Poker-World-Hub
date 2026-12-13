#!/usr/bin/env python3
"""Hermetic tests for the V31 worker contract and Pio parser."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import tempfile
import textwrap
import types
import unittest
import uuid
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from contract import (  # noqa: E402
    ACTION,
    ICM_MODEL_CONTRACT,
    INPUT_BUNDLE_CONTRACT,
    MANIFEST_CONTRACT,
    NODE,
    RANGE_BUNDLE_CONTRACT,
    REQUIRED_PIPELINE_FILES,
    ApprovedManifest,
    ContractError,
    _finite_number,
    _json_bytes,
    _icm_models,
    canonical_hand_order_tokens,
    input_bundle_checksum,
    input_bundle_id,
    load_manifest,
    load_range_vector,
    pipeline_bundle_checksum,
    validate_postflop_positions,
    validate_conditional_history,
    _validate_scenario,
)
from gateway import (  # noqa: E402
    GatewayError,
    canonical_json,
    decode_error_response,
    decode_success_response,
    sign_request,
)
from pio_upi import (  # noqa: E402
    _action_spec,
    PioError,
    PioProcess,
    PioSetupSession,
    analyze_node,
    complete_node_state,
    harvest_node,
    parse_children,
    parse_calc_results,
    parse_calc_ev,
    _normalized_frequencies,
    run_self_test,
    run_icm_activation_self_test,
    solve_scenario,
    setup_commands,
    target_context,
    texture_class,
    validate_pipeline_imports,
    PIO_ACK_COMMANDS,
    validate_conditional_support,
    COMBO_CARDS,
)
from worker import (  # noqa: E402
    artifact_id,
    artifact_matches,
    load_checkpoint,
    owned_targets,
    scenario_hash,
    source_receipt_is_valid,
    worker_heartbeat_receipt_is_valid,
)
import compactor  # noqa: E402
import prepare_bundle  # noqa: E402
import worker  # noqa: E402


def digest(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def vector(one: float | None = None, rest: str = "0") -> str:
    first = rest if one is None else str(one)
    return " ".join([first] + [rest] * 1325)


def base_scenario() -> dict:
    return {
        "scenario_id": "cash.srp.sb.bb.10.AsKd7c",
        "game_family": "cash",
        "objective": "cash_ev",
        "utility_context": "cash_ev",
        "table_size": 6,
        "pot_type": "limped",
        "oop_position": "SB",
        "ip_position": "BB",
        "depth_bucket": 10,
        "preflop_aggressor_solver_player": None,
        "flop_board": "AsKd7c",
        "pot_chips": 100,
        "effective_stack_chips": 1000,
        "chips_per_bb": 100,
        "rake": [0, 0],
        "icm_model_id": None,
        "oop_range_path": "ranges/oop.txt",
        "oop_range_checksum": "a" * 64,
        "ip_range_path": "ranges/ip.txt",
        "ip_range_checksum": "b" * 64,
        "tree_lines": [[50, 100], [100, 200]],
        "solve_accuracy": 0.005,
        "targets": [
            {
                "target_id": "cash.open.flop",
                "machine_id": "M1",
                "node": "r:0",
                "board": "AsKd7c",
                "node_role": "open",
                "facing_kind": "none",
                "facing_size_bucket": "none",
                "expected_children": ["c", "b50", "b1000"],
            }
        ],
    }


class NodeLineTests(unittest.TestCase):
    def test_complete_effective_state_keeps_actual_unequal_icm_model_separate(self):
        scenario = {**base_scenario(), "objective": "icm", "utility_context": "icm", "rake": None, "icm_model_id": "unequal"}
        model = {"model_id": "unequal", "oop_stack_chips": 1500, "ip_stack_chips": 1000,
                 "root_pot_chips": 100, "payout_per_chip": 1.0, "source_snapshot_checksum": 'a'*64,
                 "points": (("OOP", 500, 500.0), ("OOP", 2600, 2600.0), ("IP", 0, 0.0), ("IP", 2100, 2100.0))}
        state = complete_node_state(scenario, scenario["targets"][0], icm_model=model, icm_model_checksum='f'*64)
        self.assertEqual(state["root_behind_chips"], [1000, 1000])
        self.assertEqual(state["stack_semantics"], "solver-effective-behind-at-root")
        self.assertEqual(state["utility"]["icm_model"]["oop_stack_chips"], 1500)
        self.assertEqual(state["utility"]["rake"], [0, 0])
        self.assertEqual(state["utility"]["icm_model"]["source_snapshot_checksum"], 'a'*64)
        with self.assertRaises(PioError):
            complete_node_state(scenario, scenario["targets"][0], icm_model_checksum='f'*64)
        with self.assertRaises(PioError):
            complete_node_state(scenario, scenario["targets"][0], icm_model={**model, "source_snapshot_checksum": None}, icm_model_checksum='f'*64)

    def test_complete_state_recovers_actual_multistreet_node_payments(self):
        scenario = base_scenario()
        target = {"node": "r:0:b100:b300:c:2d:c:b500", "board": "AsKd7c2d"}
        state = complete_node_state(scenario, target, icm_model_checksum='f'*64)
        self.assertEqual(state["pot_chips"], 900)
        self.assertEqual(state["contributions_chips"], [0, 200])
        self.assertEqual(state["total_spent_chips"], [300, 500])
        self.assertEqual(state["remaining_chips"], [700, 500])
        self.assertEqual(state["acting_solver_player"], 0)
        self.assertEqual(state["to_call_chips"], 200)
        self.assertEqual(state["minimum_raise_target_chips"], 400)
        self.assertEqual([a["family"] for a in state["public_history"]], ["bet", "raise", "call", "check", "bet"])
        self.assertEqual(state["positions"], ["SB", "BB"])
        with self.assertRaisesRegex(PioError, "minimum raise"):
            complete_node_state(scenario, {"node": "r:0:b100:b150"}, icm_model_checksum='f'*64)
        short = {**scenario, "effective_stack_chips": 350}
        state = complete_node_state(short, {"node": "r:0:b200:b350", "board": scenario["flop_board"]}, icm_model_checksum='f'*64)
        self.assertEqual(state["last_full_raise_increment_chips"], 200)
        self.assertEqual(state["minimum_raise_target_chips"], 550)
        self.assertEqual(state["public_history"][-1]["family"], "all_in")

    def test_texture_class_keys_trip_rank_flops_like_the_engine(self):
        # GtoPostflop.textureClass: one distinct rank is paired and never connected.
        self.assertEqual(texture_class("AsAdAc"), "Arpd")
        self.assertEqual(texture_class("KsKdKc"), "Brpd")
        self.assertEqual(texture_class("2s2d2c"), "Lrpd")
        self.assertEqual(texture_class("As2d3c"), "Aruc")  # the wheel rule is unchanged
        self.assertEqual(texture_class("AsAd2c"), "Arpc")
        import itertools
        deck = [r + s for r in "23456789TJQKA" for s in "cdhs"]
        for cards in itertools.combinations(deck, 3):  # every flop classifies
            self.assertRegex(texture_class("".join(cards)), r"^[ABML][mtr][pu][cd]$")

    def test_wager_tokens_are_pio_totals_since_the_root(self):
        # Pio 3.8.0 (e21ea7ad...), add_line 0 250 250 250 500 500 500 500 on a
        # 500 pot: show_children r:0:c:b250:c:7d:c lists r:0:c:b250:c:7d:c:b500
        # and show_node reports spent OOP 250 / IP 500. The token is the actor's
        # total since the root, so this is a 250-chip turn bet into 1000.
        line = analyze_node("r:0:c:b250:c:7d:c:b500", root_pot_chips=500,
                            effective_stack_chips=8000, preflop_aggressor=1)
        self.assertEqual((line.street, line.actor, line.node_role, line.facing_size_bucket),
                         ("turn", 0, "facing_bet", "small"))
        self.assertEqual((line.total_spent, line.contributions, line.pot_chips, line.current_target),
                         ((250, 500), (0, 250), 1250, 250))
        self.assertEqual(line.cumulative_line, (0, 250, 250, 250, 500))
        barrel = analyze_node("r:0:c:b250:c:7d:c", root_pot_chips=500,
                              effective_stack_chips=8000, preflop_aggressor=1)
        self.assertEqual(barrel.node_role, "barrel")
        self.assertEqual(_action_spec("b500", barrel, 8000),
                         {"family": "bet", "size_unit": "pot_fraction", "size_value": 0.25, "all_in": False})
        self.assertEqual(_action_spec("b8000", barrel, 8000)["family"], "all_in")
        scenario = {**base_scenario(), "pot_chips": 500, "effective_stack_chips": 8000,
                    "chips_per_bb": 100, "flop_board": "QsJh2c", "preflop_aggressor_solver_player": 1}
        state = complete_node_state(scenario, {"node": "r:0:c:b250:c:7d:c:b500", "board": "QsJh2c7d"},
                                    icm_model_checksum='f' * 64)
        self.assertEqual((state["total_spent_chips"], state["pot_chips"], state["to_call_chips"]), ([250, 500], 1250, 250))
        self.assertEqual(state["public_history"][-1], {"street": "turn", "solver_player": 1,
                         "position": scenario["ip_position"], "family": "bet", "target_chips": 250})
        with self.assertRaises(PioError):  # a total at or below earlier-street spending is no wager
            analyze_node("r:0:c:b250:c:7d:c:b250", root_pot_chips=500, effective_stack_chips=8000, preflop_aggressor=1)

    def test_conditional_root_jam_is_explicit_and_forced_before_build(self):
        scenario = base_scenario()
        self.assertFalse(any(c.startswith("force_line") for c in setup_commands(scenario, [1.] * 1326, [1.] * 1326)))
        scenario["conditional_root_action"] = {"action": "all_in", "model": "authored_opponent_jam_response"}
        scenario["tree_lines"] = [[1000, 1000]]
        scenario["targets"][0].update(node="r:0:b1000", node_role="all_in", facing_kind="all_in", facing_size_bucket="all_in", expected_children=["c", "f"])
        _validate_scenario(scenario, 0, Path("."), {}, {}, False)
        commands = setup_commands(scenario, [1.] * 1326, [1.] * 1326)
        self.assertLess(commands.index("add_line 1000 1000"), commands.index("force_line 1000"))
        self.assertLess(commands.index("force_line 1000"), commands.index("build_tree"))
        self.assertIn("force_line", PIO_ACK_COMMANDS)
        import copy
        for field, value in [("conditional_root_action", {"action": "all_in", "model": "equilibrium"}), ("conditional_root_action", None), ("conditional_root_action", False), ("conditional_root_action", 1), ("conditional_root_action", {"action": "all_in"}), ("conditional_root_action", {"action": "all_in", "model": "authored_opponent_jam_response", "unknown": 1}), ("purpose", "self_test"), ("tree_lines", [[0, 1000, 1000]]), ("tree_lines", [[1000, 1000], [0, 1000, 1000]])]:
            invalid = copy.deepcopy(scenario)
            invalid[field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ContractError):
                _validate_scenario(invalid, 0, Path("."), {}, {}, False)
        invalid = copy.deepcopy(scenario)
        invalid["targets"].append(dict(invalid["targets"][0], target_id="second", node="r:0:c:b1000"))
        with self.assertRaises(ContractError):
            _validate_scenario(invalid, 0, Path("."), {}, {}, False)
        for field, value in [("node", "r:0:c:b1000"), ("board", "AhKd7c"), ("node_role", "facing_bet"), ("expected_children", ["c", "f", "b2000"])]:
            invalid = copy.deepcopy(scenario)
            invalid["targets"][0][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ContractError):
                _validate_scenario(invalid, 0, Path("."), {}, {}, False)

    def conditioned(self):
        scenario = base_scenario()
        scenario["tree_lines"] = [[100, 300, 300, 300, 500, 500]]
        node = "r:0:b100:b300:c:2d:c:b500"
        line = analyze_node(node, root_pot_chips=100, effective_stack_chips=1000, preflop_aggressor=None)
        scenario["targets"][0].update(node=node, board="AsKd7c2d", node_role=line.node_role,
            facing_kind=line.facing_kind, facing_size_bucket=line.facing_size_bucket,
            expected_children=["c", "f"])
        scenario["conditional_history"] = {"model": "authored_range_preserving_response", "target_node": node}
        return scenario

    def test_conditional_harvest_refuses_before_export_without_original_range_evidence(self):
        scenario = self.conditioned()
        target = scenario["targets"][0]
        calls = []
        zero = " ".join(["0"] * 1326)
        def pio(command):
            calls.append(command)
            if command.startswith("show_children "):
                return target["node"] + ":c " + target["node"] + ":f"
            if command.startswith("show_strategy ") or command.startswith("calc_ev "):
                return zero + "\n" + zero
            if command.startswith("show_range "):
                return zero
            raise AssertionError("unexpected command")
        with self.assertRaisesRegex(PioError, "requires original approved input ranges"):
            harvest_node(pio, scenario, target, manifest_checksum="c" * 64,
                         source_combo_order_checksum="d" * 64, range_bundle_checksum="e" * 64)
        self.assertFalse(any(command.startswith("calc_ev ") and command.endswith(":c") for command in calls))

    def test_native_ancestor_parser_accepts_one_without_weakening_target_default(self):
        with self.assertRaises(PioError):
            parse_children("r:0:c", "r:0")
        self.assertEqual(parse_children("child 0: r:0:c", "r:0", minimum_actions=1), ["c"])
        self.assertEqual(parse_children("r:0:c r:0:f", "r:0"), ["c", "f"])
        for raw in ("", "r:0:As", "r:0:c:c", "r:0:c r:0:c", "r:0:b0"):
            with self.subTest(raw=raw), self.assertRaises(PioError):
                parse_children(raw, "r:0", minimum_actions=1)
        for invalid in (0, 3, True, 1., "1", None):
            with self.subTest(minimum=invalid), self.assertRaises(PioError):
                parse_children("r:0:c", "r:0", minimum_actions=invalid)

    def test_native_driver_binds_actual_command_api_not_process_call(self):
        import native_conditional_preflight as driver
        class FirstCommandReached(Exception):
            pass
        class NativeProcessAdapter:
            # Deliberately not callable, matching the real PioProcess boundary.
            def __init__(self, *args, **kwargs): pass
            def __enter__(self): return self
            def __exit__(self, *args): pass
            def command(self, command):
                self_command = PioProcess.command
                if not callable(self_command) or command != "set_pot 0 0 500":
                    raise AssertionError("driver did not use the actual command interface")
                raise FirstCommandReached()
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            executable, order, receipts = root / "solver", root / "order", root / "receipts.json"
            executable.write_bytes(b"fixture")
            order.write_text(" ".join(canonical_hand_order_tokens()), encoding="utf-8")
            names = ("contract.py", "pio_upi.py", "native_conditional_preflight.py")
            receipts.write_text(json.dumps({name: digest((HERE / name).read_bytes()) for name in names}))
            argv = ["native_conditional_preflight.py", "--pio-exe", str(executable),
                    "--solver-sha256", digest(executable.read_bytes()), "--solver-version", "fixture",
                    "--hand-order", str(order), "--hand-order-sha256", digest(order.read_bytes()),
                    "--source-receipts", str(receipts)]
            with mock.patch.object(driver, "PioProcess", NativeProcessAdapter), mock.patch.object(sys, "argv", argv):
                with self.assertRaises(FirstCommandReached):
                    driver.main()

    def test_conditional_history_is_cumulative_and_does_not_force_target_action(self):
        scenario = self.conditioned()
        self.assertEqual(validate_conditional_history(scenario), (100, 300, 300, 300, 500))
        _validate_scenario(scenario, 0, Path("."), {}, {}, False)
        commands = setup_commands(scenario, [1.] * 1326, [1.] * 1326)
        self.assertEqual([c for c in commands if c.startswith("force_line")], ["force_line 100 300 300 300 500"])
        self.assertLess(commands.index("force_line 100 300 300 300 500"), commands.index("build_tree"))
        self.assertEqual(scenario["targets"][0]["expected_children"], ["c", "f"])

    def test_conditional_history_refuses_ambiguous_or_unbound_interventions(self):
        import copy
        mutations = [
            lambda s: s.update(purpose="self_test"),
            lambda s: s.update(conditional_root_action={"action": "all_in", "model": "authored_opponent_jam_response"}),
            lambda s: s["conditional_history"].update(model="equilibrium"),
            lambda s: s["conditional_history"].update(unknown=True),
            lambda s: s["conditional_history"].update(target_node="r:0:b100"),
            lambda s: s["conditional_history"].update(target_node=s["targets"][0]["node"] + ":c"),
            lambda s: s["targets"].append(copy.deepcopy(s["targets"][0])),
            lambda s: s.update(tree_lines=[[100, 300, 300, 300, 500]]),
            lambda s: s.update(tree_lines=[[0, 100, 100]]),
            lambda s: s["targets"][0].update(node_role="open", facing_kind="none", facing_size_bucket="none"),
            lambda s: (s["targets"][0].update(node="r:0", board=s["flop_board"]), s["conditional_history"].update(target_node="r:0")),
            lambda s: s.update(game_family="omaha"),
        ]
        for mutate in mutations:
            invalid = copy.deepcopy(self.conditioned())
            mutate(invalid)
            with self.subTest(mutation=mutate), self.assertRaises(ContractError):
                _validate_scenario(invalid, 0, Path("."), {}, {}, False)

    def test_conditional_support_requires_both_original_beliefs_and_actual_matchups(self):
        scenario = self.conditioned()
        target = scenario["targets"][0]
        index = lambda hand: next(i for i, cards in enumerate(COMBO_CARDS) if set(cards) == set(hand))
        a, b, opponent = index(("Ah", "Th")), index(("6c", "5c")), index(("Qc", "Qd"))
        inputs = {"OOP": [0.] * 1326, "IP": [0.] * 1326}
        inputs["OOP"][a], inputs["OOP"][b], inputs["IP"][opponent] = 1., .5, 1.
        actual = {side: list(weights) for side, weights in inputs.items()}
        matchups = [0.] * 1326
        matchups[a] = matchups[b] = 1.
        validate_conditional_support(scenario, target, inputs, actual, "OOP", matchups)
        tiny = {side: list(weights) for side, weights in inputs.items()}
        tiny["OOP"][a] = tiny["OOP"][b] = 5e-324
        with self.assertRaisesRegex(PioError, "finite and positive"):
            validate_conditional_support(scenario, target, tiny, actual, "OOP", matchups)
        for defect in ("lost_reach", "changed_ratio", "missing_matchup", "extra_reach"):
            changed = {side: list(weights) for side, weights in actual.items()}
            weights = list(matchups)
            if defect == "lost_reach": changed["OOP"][b] = 0.
            elif defect == "changed_ratio": changed["OOP"][b] = .25
            elif defect == "missing_matchup": weights[b] = 0.
            else: changed["IP"][a] = .1
            with self.subTest(defect=defect), self.assertRaises(PioError):
                validate_conditional_support(scenario, target, inputs, changed, "OOP", weights)

    def line(self, node: str, preflop: int | None = None):
        return analyze_node(
            node,
            root_pot_chips=100,
            effective_stack_chips=1000,
            preflop_aggressor=preflop,
        )

    def test_every_phase4_role_is_derived_from_the_line(self):
        self.assertEqual(self.line("r:0").node_role, "open")
        self.assertEqual(self.line("r:0", 0).node_role, "cbet")
        self.assertEqual(self.line("r:0:c:c:2h", 1).node_role, "probe")
        self.assertEqual(self.line("r:0:c:c:2h", 0).node_role, "delayed_cbet")
        self.assertEqual(self.line("r:0:b50:c:2h").node_role, "barrel")
        self.assertEqual(self.line("r:0:b50").node_role, "facing_bet")
        self.assertEqual(self.line("r:0:b50:b150:b300").node_role, "facing_raise")
        self.assertEqual(self.line("r:0:c:b50:b150").node_role, "check_raise")
        self.assertEqual(self.line("r:0:b50:b150").node_role, "bet_raise")
        self.assertEqual(
            self.line("r:0:b50:b150:b300:b600").node_role,
            "facing_raise",
        )
        self.assertEqual(self.line("r:0:b1000").node_role, "all_in")
        with self.assertRaises(PioError):
            self.line("r:0", 1)

    def test_size_buckets_use_the_live_engine_denominators(self):
        facing_bet = self.line("r:0:b50")
        self.assertEqual(facing_bet.facing_size_bucket, "small")
        facing_raise = self.line("r:0:b50:b150")
        self.assertEqual(facing_raise.facing_size_bucket, "small")
        self.assertEqual(facing_raise.facing_target_chips, 150)
        self.assertEqual(facing_raise.facing_actor_total_chips, 1000)
        # A raise to 250 after a 50-chip bet is a 200-chip raise over a
        # 200-chip pot after the raiser calls: exactly 100%, therefore mid.
        # Dividing by the pot after the *next* player calls incorrectly makes
        # this 33% and routes the policy into the small bucket.
        self.assertEqual(
            self.line("r:0:b50:b250").facing_size_bucket,
            "mid",
        )

    def test_target_cannot_relabel_a_proven_line(self):
        scenario = base_scenario()
        target = dict(scenario["targets"][0])
        target["node_role"] = "cbet"
        with self.assertRaises(PioError):
            target_context(scenario, target)

    def test_texture_mirror(self):
        validate_pipeline_imports()
        self.assertEqual(texture_class("AsKd7c"), "Arud")
        self.assertEqual(texture_class("QhJdTh"), "Btuc")
        self.assertEqual(texture_class("As2s3d4s"), "Atuc")


class PioHarvestTests(unittest.TestCase):
    def test_legacy_node_and_upi_commands_remain_byte_identical_to_protected_main(self):
        # Independently captured by executing contract.py/pio_upi.py from
        # protected c305aa7356c13f4d5d925bf360b6e443f6c4559d before v2 changes.
        scenario, commands = base_scenario(), []
        def pio(command):
            commands.append(command)
            return self.fake_pio(command)
        node = harvest_node(pio, scenario, scenario["targets"][0], manifest_checksum="c" * 64,
                            source_combo_order_checksum="d" * 64, range_bundle_checksum="e" * 64)
        self.assertEqual(digest(canonical_json(node)), "b67e6d1b0d813d812e3b78e3b634b49641ff9ea2f2b1ba07683b7a9e8d6f1fb9")
        self.assertEqual(digest(canonical_json(commands)), "7cd6efe0088c819e880fcd8fda1e9579a90b19d0a7d4806abbd67a64f19c0f36")
        self.assertEqual(digest(canonical_json(setup_commands(scenario, [1.] * 1326, [1.] * 1326))), "07f7e1a0b719c806ca805da4bc305d0b1b74dccad3e028c12cc04b71d95b9b42")

    def test_v4_exports_both_exact_ranges_without_changing_legacy_bytes(self):
        scenario = base_scenario()
        target = scenario["targets"][0]
        kwargs = dict(manifest_checksum='c'*64, source_combo_order_checksum='d'*64, range_bundle_checksum='e'*64, icm_model_checksum='f'*64)
        legacy = harvest_node(self.fake_pio, scenario, target, **kwargs)
        self.assertNotIn("complete_public_state", legacy)
        self.assertNotIn("solver_ranges", legacy)
        calls = []
        def both(command):
            calls.append(command)
            return vector(0.25) if command == "show_range IP r:0" else self.fake_pio(command)
        upgraded = harvest_node(both, scenario, target, policy_export_schema="smarter-poker.pio-policy.v4", **kwargs)
        restored = {k:v for k,v in upgraded.items() if k not in ("complete_public_state", "solver_ranges")}
        restored["schema"] = "smarter-poker.pio-policy.v3"
        self.assertEqual(canonical_json(restored), canonical_json(legacy))
        self.assertEqual(calls.count("show_range OOP r:0"), 1)
        self.assertEqual(calls.count("show_range IP r:0"), 1)
        self.assertEqual(upgraded["solver_ranges"]["IP"], [float(x) for x in vector(0.25).split()])
        from worker import complete_checkpoint_matches
        self.assertTrue(complete_checkpoint_matches(upgraded, scenario, target, icm_model_checksum='f'*64))
        upgraded["complete_public_state"]["pot_chips"] += 1
        self.assertFalse(complete_checkpoint_matches(upgraded, scenario, target, icm_model_checksum='f'*64))
        def invalid(command):
            return " ".join(["nan"] * 1326) if command == "show_range IP r:0" else self.fake_pio(command)
        with self.assertRaises(PioError):
            harvest_node(invalid, scenario, target, policy_export_schema="smarter-poker.pio-policy.v4", **kwargs)

    def test_heads_up_postflop_positions_cannot_reverse_blinds(self):
        scenario = base_scenario()
        scenario['table_size'] = 2
        with self.assertRaises(PioError):
            target_context(scenario, scenario['targets'][0])
        with self.assertRaises(ContractError):
            validate_postflop_positions(scenario)
        scenario['oop_position'], scenario['ip_position'] = 'BB', 'SB'
        for pot_type, aggressor in [('limped', None), ('srp', 0), ('srp', 1), ('3bet', 0), ('3bet', 1), ('4bet_plus', 0), ('4bet_plus', 1)]:
            scenario['pot_type'] = pot_type
            scenario['preflop_aggressor_solver_player'] = aggressor
            validate_postflop_positions(scenario)
        scenario['pot_type'], scenario['preflop_aggressor_solver_player'] = 'limped', None
        context = target_context(scenario, scenario['targets'][0])
        self.assertEqual(context['hero_position'], 'BB')
        self.assertEqual(context['opponent_position'], 'SB')

    def test_multiway_postflop_order_is_not_heads_up_blind_order(self):
        scenario = base_scenario()
        validate_postflop_positions(scenario)
        scenario['oop_position'], scenario['ip_position'] = 'BB', 'SB'
        with self.assertRaises(ContractError):
            validate_postflop_positions(scenario)

    def test_direct_position_boundary_rejects_noninteger_and_unhashable_values(self):
        for field, value in [('table_size', 2.0), ('table_size', []), ('table_size', True), ('oop_position', []), ('ip_position', {})]:
            scenario = base_scenario()
            scenario[field] = value
            with self.assertRaises(ContractError):
                validate_postflop_positions(scenario)
            with self.assertRaises(PioError):
                target_context(scenario, scenario['targets'][0])

    def test_zero_mass_conditional_strategy_is_not_occurrence_evidence(self):
        raw = {'c': [1.0] * 1326, 'b50': [0.0] * 1326}
        live = [True] * 1326
        live[0] = False
        normalized = _normalized_frequencies(raw, live)
        self.assertEqual(normalized['c'][0], 0)
        self.assertEqual(normalized['c'][1], 1)
        for invalid in (float('inf'), float('nan'), -0.1, 1.1):
            raw['c'][0] = invalid
            with self.assertRaises(PioError):
                _normalized_frequencies(raw, live)
        raw['c'][0] = 1
        raw['c'][1] = 0.5
        with self.assertRaises(PioError):
            _normalized_frequencies(raw, live)

    def test_tiny_positive_matchups_remain_live_in_the_export(self):
        scenario = base_scenario()
        kwargs = dict(manifest_checksum='c'*64, source_combo_order_checksum='d'*64, range_bundle_checksum='e'*64)
        baseline = harvest_node(self.fake_pio, scenario, scenario['targets'][0], **kwargs)
        index = next(i for i, mass in enumerate(baseline['matchups']) if mass > 0)
        def tiny_mass(command):
            raw = self.fake_pio(command)
            if command == 'calc_ev OOP r:0':
                rows = [line.split() for line in raw.splitlines()]
                rows[1][index] = '0.000000000001'
                return '\n'.join(' '.join(row) for row in rows)
            return raw
        result = harvest_node(tiny_mass, scenario, scenario['targets'][0], **kwargs)
        self.assertGreater(result['matchups'][index], 0)
        self.assertIsNotNone(result['policy_evs_bb'][index])
        self.assertAlmostEqual(sum(values[index] for values in result['frequencies'].values()), 1)

    def test_undefined_ev_is_allowed_only_for_exact_zero_matchup_mass(self):
        for undefined in ('inf', '-inf', 'nan'):
            with self.subTest(undefined=undefined):
                ev = ['100'] * 1326
                mass = ['4'] * 1326
                ev[0], mass[0] = undefined, '0'
                values, weights = parse_calc_ev('\n'.join((' '.join(ev), ' '.join(mass))), label='captured EV')
                self.assertEqual(weights[0], 0)
                for positive in ('4', '0.000000000001'):
                    mass[0] = positive
                    with self.assertRaises(PioError):
                        parse_calc_ev('\n'.join((' '.join(ev), ' '.join(mass))), label='live EV')
                for invalid in ('-1', 'nan', 'inf'):
                    mass[0] = invalid
                    with self.assertRaises(PioError):
                        parse_calc_ev('\n'.join((' '.join(ev), ' '.join(mass))), label='invalid mass')

    def test_unreachable_infinite_ev_exports_null_but_live_action_still_refuses(self):
        def undefined_pio(command):
            raw = self.fake_pio(command)
            if command.startswith('calc_ev '):
                rows = raw.splitlines()
                values = rows[0].split()
                values = ['inf' if value == 'nan' else value for value in values]
                return '\n'.join((' '.join(values), rows[1]))
            return raw
        scenario = base_scenario()
        kwargs = dict(manifest_checksum='c'*64, source_combo_order_checksum='d'*64, range_bundle_checksum='e'*64)
        node = harvest_node(undefined_pio, scenario, scenario['targets'][0], **kwargs)
        self.assertIn(None, node['policy_evs_bb'])
        for index, mass in enumerate(node['matchups']):
            if mass == 0:
                self.assertIsNone(node['policy_evs_bb'][index])
                for values in node['action_evs_bb'].values():
                    self.assertIsNone(values[index])
        def invalid_action(command):
            raw = undefined_pio(command)
            if command == 'calc_ev OOP r:0:c':
                rows = [line.split() for line in raw.splitlines()]
                live_index = next(i for i, mass in enumerate(node['matchups']) if mass > 0)
                rows[0][live_index], rows[1][live_index] = 'inf', '0'
                return '\n'.join(' '.join(row) for row in rows)
            return raw
        with self.assertRaises(PioError):
            harvest_node(invalid_action, scenario, scenario['targets'][0], **kwargs)

    def test_real_pio38_calc_results_has_optional_runtime_and_required_equity_fields(self):
        captured = "\n".join(("EV OOP: 250.000", "EV IP: 250.000",
            "OOP's MES: 250.000", "IP's MES: 250.000", "Exploitable for: 0.000"))
        parsed = parse_calc_results(captured)
        self.assertEqual(parsed, {"ev_oop_chips": 250, "ev_ip_chips": 250,
            "oop_mes_chips": 250, "ip_mes_chips": 250, "exploitability_chips": 0})
        self.assertNotIn("running_time_seconds", parsed)
        self.assertEqual(parse_calc_results(captured + "\nrunning time: 1.25")["running_time_seconds"], 1.25)
        for runtime in ("-1", "NaN", "Infinity", "invalid", "1 seconds"):
            with self.subTest(runtime=runtime), self.assertRaises(PioError):
                parse_calc_results(captured + "\nrunning time: " + runtime)
        with self.assertRaises(PioError):
            parse_calc_results(captured + "\nrunning time: 1\nrunning time: 2")
        for missing in captured.splitlines():
            with self.subTest(missing=missing), self.assertRaises(PioError):
                parse_calc_results("\n".join(line for line in captured.splitlines() if line != missing))

    def fake_pio(self, command: str) -> str:
        if command == "show_children r:0":
            return "r:0:c r:0:b50 r:0:b1000"
        if command == "show_strategy r:0":
            return "\n".join((vector(0.2), vector(0.8), vector(0.0)))
        if command == "show_range OOP r:0":
            return vector(1.0)
        if command == "calc_ev OOP r:0":
            return "\n".join((vector(180.0, "nan"), vector(4.0)))
        if command == "calc_ev OOP r:0:c":
            return "\n".join((vector(100.0, "nan"), vector(4.0)))
        if command == "calc_ev OOP r:0:b50":
            return "\n".join((vector(200.0, "nan"), vector(4.0)))
        if command == "calc_ev OOP r:0:b1000":
            return "\n".join((vector(0.0, "nan"), vector(4.0)))
        if command == "calc_results":
            return "\n".join(
                (
                    "running time: 10",
                    "EV OOP: 180",
                    "EV IP: -180",
                    "OOP's MES: 180.1",
                    "IP's MES: -179.9",
                    "Exploitable for: 0.1",
                )
            )
        raise AssertionError(f"unexpected Pio command: {command}")

    def test_full_suit_aware_node_contains_policy_action_ev_and_line_proof(self):
        scenario = base_scenario()
        node = harvest_node(
            self.fake_pio,
            scenario,
            scenario["targets"][0],
            manifest_checksum="c" * 64,
            source_combo_order_checksum="d" * 64,
            range_bundle_checksum="e" * 64,
        )
        self.assertEqual(node["line_proof"]["hero_solver_player"], 0)
        self.assertEqual(node["line_proof"]["root_pot_chips"], 100)
        self.assertEqual(node["line_proof"]["effective_stack_chips"], 1000)
        self.assertEqual(node["line_proof"]["chips_per_bb"], 100)
        self.assertEqual(node["node_context"]["node_role"], "open")
        self.assertEqual(node["action_specs"]["b50"]["size_value"], 0.5)
        self.assertEqual(node["action_specs"]["b1000"]["family"], "all_in")
        self.assertEqual(node["frequencies"]["b50"][0], 0.8)
        self.assertEqual(node["policy_evs_bb"][0], 1.8)
        self.assertEqual(node["action_evs_bb"]["b50"][0], 2.0)
        self.assertEqual(node["matchups"][0], 4.0)
        self.assertIsNone(node["policy_evs_bb"][1])
        self.assertNotIn("node_checksum", node)

    def test_approved_self_test_reads_real_solver_outputs(self):
        scenario = base_scenario()
        result = run_self_test(
            self.fake_pio,
            scenario,
            {
                "node": "r:0",
                "solver_player": 0,
                "expected_children": ["c", "b50", "b1000"],
                "weighted_policy_ev_min_bb": 1.7,
                "weighted_policy_ev_max_bb": 1.9,
                "max_exploitability_pct": 0.2,
            },
        )
        self.assertAlmostEqual(result["weighted_policy_ev_bb"], 1.8)

    def test_rake_and_exactly_one_icm_mode_follow_tree_build_and_precede_go(self):
        scenario = base_scenario()
        commands = setup_commands(scenario, [1.0] * 1326, [1.0] * 1326)
        self.assertLess(commands.index("reset_icm_tables"), commands.index("set_rake 0 0"))
        self.assertLess(commands.index("build_tree"), commands.index("reset_icm_tables"))
        self.assertLess(commands.index("set_rake 0 0"), commands.index("go"))
        self.assertFalse(any(command.startswith("set_icm") for command in commands))
        self.assertIn("set_accuracy 0.005 fraction", commands)
        self.assertEqual(commands[commands.index("set_accuracy 0.005 fraction") + 1], "go")
        scenario["objective"] = "icm"
        scenario["rake"] = None
        scenario["icm_model_id"] = "satellite.1000"
        model = {
            "model_id": "satellite.1000",
            "oop_stack_chips": 1000,
            "ip_stack_chips": 1400,
            "root_pot_chips": 100,
            "payout_per_chip": 0.0004,
            "points": (
                ("OOP", 0, 0.0),
                ("OOP", 2000, 1.0),
                ("IP", 400, 0.2),
                ("IP", 2400, 1.0),
            ),
        }
        commands = setup_commands(
            scenario, [1.0] * 1326, [1.0] * 1326, icm_model=model
        )
        self.assertLess(commands.index("set_rake 0 0"), commands.index("reset_icm_tables"))
        self.assertLess(commands.index("build_tree"), commands.index("set_rake 0 0"))
        self.assertEqual(sum(command.startswith("set_icm ") for command in commands), 1)
        self.assertLess(commands.index("set_icm 1000 1400"), commands.index("go"))
        self.assertEqual(sum(command.startswith("set_icm_point ") for command in commands), 4)
        self.assertIn("set_icm_point OOP 2000 2500", commands)
        # Licensed Pio 3.8 activates a snapshot; points must precede activation.
        activation = commands.index("set_icm 1000 1400")
        point_positions = [i for i, command in enumerate(commands) if command.startswith("set_icm_point ")]
        self.assertTrue(all(index < activation for index in point_positions))
        self.assertEqual(commands[activation - 1], "set_icm_point IP 2400 2500")
        # A payout utility of 1 is 2500 chip-equivalent units, not one chip.
        model.pop("payout_per_chip")
        with self.assertRaisesRegex(PioError, "normalization"):
            setup_commands(scenario, [1.0] * 1326, [1.0] * 1326, icm_model=model)

    def test_dense_icm_order_guard_has_linear_comparison_cost(self):
        import pio_upi
        comparisons = 0

        class CountedCommand(str):
            __hash__ = str.__hash__

            def __eq__(self, other):
                nonlocal comparisons
                comparisons += 1
                return str.__eq__(self, other)

        # Count work rather than impose a machine-dependent timing limit.
        count = 512
        points = [CountedCommand(f"set_icm_point OOP {i} {i}") for i in range(count)]
        model_commands = ["reset_icm_tables", *points, "set_icm 1000 1400"]
        scenario = {**base_scenario(), "objective": "icm", "rake": None}
        with mock.patch.object(pio_upi, "_icm_setup_commands", return_value=model_commands):
            commands = setup_commands(scenario, [1.] * 1326, [1.] * 1326)
        self.assertEqual([str(c) for c in commands if c.startswith("set_icm_point ")],
                         [str(c) for c in points])
        self.assertLess(comparisons, count * 20)

    def test_icm_order_guard_preserves_first_duplicate_command_positions(self):
        import pio_upi
        scenario = {**base_scenario(), "objective": "icm", "rake": None}
        prefix = ["reset_icm_tables", "set_icm_point OOP 0 0"]
        # A later duplicate build must not move the first build's boundary.
        with mock.patch.object(pio_upi, "_icm_setup_commands",
                               return_value=[*prefix, "build_tree", "set_icm 1000 1400"]):
            commands = setup_commands(scenario, [1.] * 1326, [1.] * 1326)
        self.assertEqual(commands.count("build_tree"), 2)
        # The first go must still reject an activation occurring after it.
        with mock.patch.object(pio_upi, "_icm_setup_commands",
                               return_value=[*prefix, "go", "set_icm 1000 1400"]):
            with self.assertRaisesRegex(PioError, "after build_tree and before go"):
                setup_commands(scenario, [1.] * 1326, [1.] * 1326)

    def test_icm_activation_fixture_rejects_empty_activation_and_cleans_up(self):
        def fake_engine(force_empty=False, bad_ack=False):
            trace, points, ranges = [], [], {}
            active = [0.0]
            def pio(command):
                trace.append(command)
                verb = command.split()[0]
                if verb == "reset_icm_tables": points.clear()
                if verb == "set_icm_point": points.append(command)
                if verb == "set_icm": active[0] = 250.0 if len(points) == 4 and not force_empty else 0.0
                if verb == "set_range": ranges[command.split()[1]] = [float(x) for x in command.split()[2:]]
                if verb == "calc_results":
                    return f"EV OOP: {active[0]}\nEV IP: {active[0]}\nOOP's MES: {active[0]}\nIP's MES: {active[0]}\nExploitable for: 0.000"
                if verb == "calc_ev":
                    weights = ranges[command.split()[1]]
                    return " ".join(str(active[0]) if w else "nan" for w in weights) + "\n" + " ".join(map(str, weights))
                return "wrong acknowledgement" if bad_ack and verb == "set_icm" else verb + " ok!"
            return pio, trace
        pio, trace = fake_engine()
        self.assertEqual(run_icm_activation_self_test(pio), {"ev_oop_chips": 250.0, "ev_ip_chips": 250.0})
        self.assertEqual(trace[-1], "reset_icm_tables")
        self.assertTrue(all(trace.index(point) < trace.index("set_icm 1000 1000") for point in trace if point.startswith("set_icm_point ")))
        import pio_upi
        install = pio_upi._icm_setup_commands
        def old_empty_activation_order(*args):
            commands = install(*args)
            return [commands[0], commands[-1], *commands[1:-1]]
        pio, trace = fake_engine()
        with mock.patch.object(pio_upi, "_icm_setup_commands", side_effect=old_empty_activation_order):
            with self.assertRaisesRegex(PioError, "nonzero utility"):
                run_icm_activation_self_test(pio)
        self.assertEqual(trace[-1], "reset_icm_tables")
        for options, error in (({"force_empty": True}, "nonzero utility"), ({"bad_ack": True}, "acknowledgement")):
            pio, trace = fake_engine(**options)
            with self.subTest(options=options), self.assertRaisesRegex(PioError, error):
                run_icm_activation_self_test(pio)
            self.assertEqual(trace[-1], "reset_icm_tables")

    def test_rake_and_icm_cannot_share_a_tree_and_go_never_uses_accuracy_as_seconds(self):
        scenario = base_scenario()
        scenario["objective"] = "icm"
        scenario["icm_model_id"] = "satellite.1000"
        with self.assertRaises(PioError):
            setup_commands(
                scenario,
                [1.0] * 1326,
                [1.0] * 1326,
                icm_model={
                    "model_id": "satellite.1000",
                    "oop_stack_chips": 1000,
                    "ip_stack_chips": 1000,
                    "points": (
                        ("OOP", 0, 0),
                        ("OOP", 2000, 1),
                        ("IP", 0, 0),
                        ("IP", 2000, 1),
                    ),
                },
            )

    def test_solve_scenario_uses_named_results_and_rejects_an_under_solved_tree(self):
        scenario = base_scenario()
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "ranges").mkdir()
            payload = " ".join(["1"] * 1326)
            (root / scenario["oop_range_path"]).write_text(payload, encoding="utf-8")
            (root / scenario["ip_range_path"]).write_text(payload, encoding="utf-8")
            manifest = ApprovedManifest(root / "manifest.json", root, {}, "a" * 64)
            commands: list[str] = []
            tree_built = False

            def pio(command: str) -> str:
                nonlocal tree_built
                commands.append(command)
                if command == "build_tree":
                    tree_built = True
                if command.startswith("set_rake ") and not tree_built:
                    raise PioError("set_rake missing/incorrect tree")
                if command == "calc_results":
                    return "\n".join(
                        (
                            "running time: 10",
                            "EV OOP: 1",
                            "EV IP: -1",
                            "OOP's MES: 1.6",
                            "IP's MES: -0.4",
                            "Exploitable for: 0.6",
                        )
                    )
                return ""

            with self.assertRaisesRegex(PioError, "stopped above"):
                solve_scenario(pio, scenario, manifest)
            self.assertIn("set_accuracy 0.005 fraction", commands)
            self.assertIn("go", commands)
            self.assertNotIn("go 0.005", commands)
            self.assertEqual(commands[-1], "calc_results")


class PioSetupSessionTests(unittest.TestCase):
    def fixture(self):
        scenario = {**base_scenario(), "objective": "icm", "rake": None,
                    "icm_model_id": "same-id"}
        model = {"model_id": "same-id", "oop_stack_chips": 1000,
                 "ip_stack_chips": 1400, "root_pot_chips": scenario["pot_chips"],
                 "payout_per_chip": .0004,
                 "points": (("OOP", 0, 0.), ("OOP", 2100, 1.),
                            ("IP", 400, .2), ("IP", 2500, 1.))}
        trace = []
        def command(text):
            trace.append(text)
            return text.split()[0] + " ok!"
        return scenario, model, trace, command

    def setup(self, session, scenario, model, checksum="a" * 64):
        session.setup(scenario, [1.] * 1326, [1.] * 1326,
                      icm_model=model, manifest_checksum=checksum)

    def test_exact_table_reuses_points_but_rebuilds_and_activates_each_tree(self):
        scenario, model, trace, command = self.fixture()
        session = PioSetupSession(command)
        self.setup(session, scenario, model)
        first = list(trace)
        trace.clear()
        session("is_ready")  # Read-only observations keep the receipt.
        self.setup(session, {**scenario, "flop_board": "AsKdJc"}, model)
        self.assertEqual(sum(c.startswith("set_icm_point ") for c in first), 4)
        self.assertFalse(any(c == "reset_icm_tables" or c.startswith("set_icm_point ") for c in trace))
        self.assertEqual(sum(c.startswith("set_icm ") for c in trace), 1)
        self.assertLess(trace.index("build_tree"), trace.index("set_rake 0 0"))
        self.assertLess(trace.index("set_rake 0 0"), trace.index("set_icm 1000 1400"))
        self.assertLess(trace.index("set_icm 1000 1400"), trace.index("go"))
        self.assertIn("clear_lines", trace)
        self.assertIn("wait_for_solver", trace)

    def test_changed_table_normalization_geometry_manifest_and_new_session_are_cold(self):
        for kind in ("points", "normalization", "stack", "pot", "manifest", "process"):
            with self.subTest(kind=kind):
                scenario, model, trace, command = self.fixture()
                session = PioSetupSession(command)
                self.setup(session, scenario, model)
                trace.clear()
                checksum = "a" * 64
                if kind == "points":
                    model = {**model, "points": model["points"][:-1] + (("IP", 2500, 1.1),)}
                elif kind == "normalization": model = {**model, "payout_per_chip": .0005}
                elif kind == "stack": model = {**model, "ip_stack_chips": 1500}
                elif kind == "pot":
                    scenario = {**scenario, "pot_chips": 150}
                    model = {**model, "root_pot_chips": 150}
                elif kind == "manifest": checksum = "b" * 64
                elif kind == "process": session = PioSetupSession(command)
                self.setup(session, scenario, model, checksum)
                self.assertEqual(trace.count("reset_icm_tables"), 1)
                self.assertEqual(sum(c.startswith("set_icm_point ") for c in trace), 4)

    def test_cash_self_test_and_raw_mutations_invalidate_without_suppressing_commands(self):
        for mutation in ("reset_icm_tables", "set_icm_point OOP 0 0",
                         "set_rake 0 0", "set_icm 1000 1400", "load_tree elsewhere",
                         "free_tree", "future_mutation"):
            scenario, model, trace, command = self.fixture()
            session = PioSetupSession(command)
            self.setup(session, scenario, model)
            self.assertEqual(session(mutation), mutation.split()[0] + " ok!")
            trace.clear()
            self.setup(session, scenario, model)
            self.assertEqual(sum(c.startswith("set_icm_point ") for c in trace), 4)
        trace.clear()
        self.setup(session, base_scenario(), None)
        self.assertLess(trace.index("reset_icm_tables"), trace.index("set_rake 0 0"))
        trace.clear()
        self.setup(session, scenario, model)
        self.assertEqual(sum(c.startswith("set_icm_point ") for c in trace), 4)

    def test_errors_bad_ack_and_invalid_cached_model_fail_closed(self):
        for failure in ("bad_ack", "transport", "invalid_model"):
            scenario, model, trace, command = self.fixture()
            fail = [False]
            def guarded(text):
                if fail[0] and text == "set_icm 1000 1400":
                    if failure == "transport": raise OSError("broken transport")
                    return "wrong acknowledgement"
                return command(text)
            session = PioSetupSession(guarded)
            self.setup(session, scenario, model)
            fail[0] = failure != "invalid_model"
            invalid = {**model, "payout_per_chip": 0} if failure == "invalid_model" else model
            with self.assertRaises((PioError, OSError)):
                self.setup(session, scenario, invalid)
            fail[0] = False
            trace.clear()
            self.setup(session, scenario, model)
            self.assertEqual(sum(c.startswith("set_icm_point ") for c in trace), 4)

    def test_partial_point_upload_and_query_failure_cannot_leave_a_reusable_receipt(self):
        scenario, model, trace, command = self.fixture()
        failure = ["point"]
        def interrupted(text):
            if failure[0] == "point" and text.startswith("set_icm_point IP "):
                raise OSError("partial table upload")
            if failure[0] == "query" and text == "calc_results":
                raise PioError("refused query")
            return command(text)
        session = PioSetupSession(interrupted)
        with self.assertRaisesRegex(OSError, "partial"):
            self.setup(session, scenario, model)
        failure[0] = None
        trace.clear()
        self.setup(session, scenario, model)
        self.assertEqual(sum(c.startswith("set_icm_point ") for c in trace), 4)
        failure[0] = "query"
        with self.assertRaisesRegex(PioError, "refused"):
            session("calc_results")
        failure[0] = None
        trace.clear()
        self.setup(session, scenario, model)
        self.assertEqual(sum(c.startswith("set_icm_point ") for c in trace), 4)


class PioTransportTests(unittest.TestCase):
    def test_handshake_attestation_async_updates_ack_and_bidirectional_order_remap(self):
        approved_order = tuple(reversed(canonical_hand_order_tokens()))
        pio_to_canonical = list(reversed(range(1326)))
        with tempfile.TemporaryDirectory() as temporary:
            executable = Path(temporary) / "fake-pio"
            executable.write_text(
                textwrap.dedent(
                    f"""\
                    #!/usr/bin/env python3
                    import sys
                    from pathlib import Path

                    if Path.cwd() != Path(__file__).resolve().parent:
                        raise RuntimeError("distribution files require executable-local cwd")

                    HAND_ORDER = {approved_order!r}
                    PIO_TO_CANONICAL = {pio_to_canonical!r}

                    def emit(*lines):
                        for value in lines:
                            print(value, flush=True)

                    emit("Pio fake startup")
                    for raw in sys.stdin:
                        command = raw.rstrip("\\r\\n")
                        verb = command.split(" ", 1)[0]
                        if command == "set_end_string END":
                            emit("ERROR code 0:", "OK!", "Activation ok!", "set_end_string ok!", "END")
                        elif command == "show_version":
                            emit("PioSOLVER-test", "END")
                        elif command == "show_hand_order":
                            emit(" ".join(HAND_ORDER), "END")
                        elif command == "is_ready":
                            emit("is_ready ok!", "END")
                        elif verb == "set_range":
                            values = command.split()[2:]
                            if (len(values) != 1326 or float(values[0]) != 1
                                    or float(values[-1]) != 0):
                                emit("ERROR bad range order", "END")
                            else:
                                emit("set_range ok!", "END")
                        elif command == "show_range OOP r:0":
                            emit("SOLVER:", "running time: 1", "END")
                            emit(" ".join(str(value) for value in PIO_TO_CANONICAL), "END")
                        elif command == "clear_lines":
                            emit("wrong acknowledgement", "END")
                        else:
                            emit(f"{{verb}} ok!", "END")
                    """
                ),
                encoding="utf-8",
            )
            os.chmod(executable, 0o700)
            with PioProcess(
                executable,
                expected_solver_version="PioSOLVER-test",
                expected_hand_order=approved_order,
            ) as process:
                canonical = [0.0] * 1326
                canonical[-1] = 1.0
                self.assertEqual(
                    process.command("set_range OOP " + " ".join(str(value) for value in canonical)),
                    "set_range ok!",
                )
                remapped = [float(value) for value in process.command("show_range OOP r:0").split()]
                self.assertEqual(remapped, [float(value) for value in range(1326)])
                with self.assertRaisesRegex(PioError, "invalid acknowledgement"):
                    process.command("clear_lines")


class ManifestAndGatewayTests(unittest.TestCase):
    def test_icm_normalization_binds_snapshot_and_covers_the_root_pot(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            source = {"contract": "smarter-poker.horse-solver-v31-icm-snapshot.v1",
                      "utility_unit": "payout", "field_stacks_chips": [1000, 1400],
                      "payouts": [100], "oop_index": 0, "ip_index": 1,
                      "root_pot_chips": 100}
            source_bytes = canonical_json(source)
            (root / "snapshot.json").write_bytes(source_bytes)
            model = {"model_id": "real.snapshot", "oop_stack_chips": 1000,
                     "ip_stack_chips": 1400, "root_pot_chips": 100,
                     "source_snapshot_path": "snapshot.json",
                     "source_snapshot_checksum": digest(source_bytes),
                     "points": [{"player": "OOP", "stack_chips": 0, "utility": 0},
                                {"player": "OOP", "stack_chips": 2100, "utility": 84},
                                {"player": "IP", "stack_chips": 400, "utility": 16},
                                {"player": "IP", "stack_chips": 2500, "utility": 100}]}
            def load():
                payload = canonical_json({"contract": ICM_MODEL_CONTRACT, "models": [model]})
                (root / "model.json").write_bytes(payload)
                return _icm_models(root, {"icm_model_path": "model.json",
                                          "icm_model_checksum": digest(payload)})
            self.assertAlmostEqual(load()["real.snapshot"]["payout_per_chip"], 0.04)
            model["points"][1]["stack_chips"] = 2000
            with self.assertRaisesRegex(ContractError, "reachable"):
                load()
            model["points"][1]["stack_chips"] = 2100
            model["points"][1]["utility"] = 101
            with self.assertRaisesRegex(ContractError, "prize pool"):
                load()
            model["points"][1]["utility"] = 84
            (root / "snapshot.json").write_bytes(source_bytes + b" ")
            with self.assertRaises(ContractError):
                load()

    def test_gateway_response_parser_is_strict_and_operation_bound(self):
        payload = canonical_json(
            {"success": True, "operation": "dataset_contract", "result": {"state": "building"}}
        )
        self.assertEqual(
            decode_success_response(payload, "dataset_contract"), {"state": "building"}
        )
        for invalid in (
            b'{"success":true,"success":false,"operation":"dataset_contract","result":{}}',
            b'{"success":true,"operation":"dataset_contract","result":{"value":NaN}}',
            b'{"success":true,"operation":"dataset_contract","result":{},"extra":1}',
            b'{"success":true,"operation":"other","result":{}}',
        ):
            with self.subTest(invalid=invalid), self.assertRaises(GatewayError):
                decode_success_response(invalid, "dataset_contract")
        self.assertEqual(
            decode_error_response(b'{"success":false,"error":"denied"}', 409), "denied"
        )
        self.assertEqual(
            decode_error_response(b'{"success":false,"error":"one","error":"two"}', 409),
            "HTTP 409",
        )

    def test_strict_json_and_numeric_conversion_fail_as_contract_errors(self):
        with self.assertRaisesRegex(ContractError, "non-finite JSON number"):
            _json_bytes(b'{"value":NaN}', "test payload")
        with self.assertRaisesRegex(ContractError, "finite ingress range"):
            _json_bytes(b'{"value":1e400}', "test payload")
        with self.assertRaisesRegex(ContractError, "exact ingress range"):
            _json_bytes(b'{"value":9007199254740993}', "test payload")
        with self.assertRaisesRegex(ContractError, "exact ingress range"):
            _json_bytes(b'{"value":9007199254740993.0}', "test payload")
        with self.assertRaisesRegex(ContractError, "exact ingress range"):
            _json_bytes(b'{"value":9007199254740991.1}', "test payload")
        with self.assertRaisesRegex(ContractError, "exact ingress range"):
            _json_bytes(b'{"value":1e-400}', "test payload")
        self.assertEqual(
            _json_bytes(b'{"value":9007199254740991}', "test payload")["value"],
            (1 << 53) - 1,
        )
        self.assertEqual(
            _json_bytes(
                b'{"decimal_integer":1.0,"exponent_integer":1e2}', "test payload"
            ),
            {"decimal_integer": 1.0, "exponent_integer": 100.0},
        )
        with self.assertRaisesRegex(ContractError, "Unicode surrogate"):
            _json_bytes(b'{"value":"\\ud800"}', "test payload")
        self.assertEqual(
            _json_bytes('{"value":"😀"}'.encode("utf-8"), "test payload")["value"],
            "😀",
        )
        with self.assertRaisesRegex(ContractError, "nesting exceeds"):
            _json_bytes(("[" * 2000 + "0" + "]" * 2000).encode(), "test payload")
        with self.assertRaisesRegex(ContractError, "outside its allowed range"):
            _finite_number(10**10000, "oversized integer")
        self.assertIsNotNone(ACTION.fullmatch("b" + "1" * 79))
        self.assertIsNone(ACTION.fullmatch("b" + "1" * 80))
        self.assertIsNotNone(NODE.fullmatch("r:0:b75:c:2h"))
        oversized_action = "b" + "9" * 80
        self.assertIsNone(ACTION.fullmatch(oversized_action))
        self.assertIsNone(NODE.fullmatch(f"r:0:{oversized_action}"))
        with self.assertRaisesRegex(PioError, "at least two unique"):
            parse_children(f"r:0:c r:0:{oversized_action}", "r:0")
        self.assertIsNone(NODE.fullmatch("r:1"))

    def test_range_vectors_share_the_strict_numeric_ingress_contract(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "range.txt"
            valid = [1] + [0] * 1325
            path.write_text(json.dumps(valid), encoding="utf-8")
            self.assertEqual(load_range_vector(path), [float(value) for value in valid])

            underflow = ["1", "1e-400"] + ["0"] * 1324
            path.write_text("[" + ",".join(underflow) + "]", encoding="utf-8")
            with self.assertRaisesRegex(ContractError, "exact ingress range"):
                load_range_vector(path)

            path.write_text(" ".join(underflow), encoding="utf-8")
            with self.assertRaisesRegex(ContractError, "exact ingress range"):
                load_range_vector(path)

            path.write_text(json.dumps(["1"] + [0] * 1325), encoding="utf-8")
            with self.assertRaisesRegex(ContractError, "must be numeric"):
                load_range_vector(path)

            path.write_bytes(b"\xff")
            with self.assertRaisesRegex(ContractError, "readable strict UTF-8"):
                load_range_vector(path)

    def test_worker_local_preflight_never_loads_a_gateway_secret(self):
        scenario = base_scenario()
        manifest = ApprovedManifest(
            Path("manifest.json"),
            Path("inputs"),
            {
                "solver_version": "PioSOLVER-test",
                "self_test": {
                    "scenario_id": scenario["scenario_id"],
                },
                "scenarios": [scenario],
            },
            "a" * 64,
            source_combo_order=canonical_hand_order_tokens(),
        )
        args = types.SimpleNamespace(
            machine="M1",
            manifest="manifest.json",
            input_root="inputs",
            work_directory=None,
            preflight_only=True,
        )
        executable = mock.MagicMock()
        executable.exists.return_value = True
        executable.is_file.return_value = True
        process = mock.MagicMock()
        process.__enter__.return_value.command = object()
        receipt = {"weighted_policy_ev_bb": 1.0, "exploitability_pct": 0.01}
        with mock.patch.dict(worker.os.environ, {"PIO_EXE": "pio"}, clear=False), mock.patch.object(
            worker, "load_manifest", return_value=manifest
        ), mock.patch.object(worker, "validate_pipeline_imports"), mock.patch.object(
            worker, "Path", return_value=executable
        ), mock.patch.object(worker.os, "access", return_value=True), mock.patch.object(
            worker, "verify_environment"
        ), mock.patch.object(worker, "PioProcess", return_value=process), mock.patch.object(
            worker, "solver_self_test", return_value=(scenario, receipt)
        ), mock.patch.object(
            worker.GatewayClient,
            "from_environment",
            side_effect=AssertionError("preflight tried to load a gateway secret"),
        ):
            worker.run(args)

    def test_preparer_writes_one_unapproved_manifest_and_exact_approval_payload(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            inputs = root / "inputs"
            inputs.mkdir()
            draft = {
                "contract": MANIFEST_CONTRACT,
                "enabled": True,
                "dataset_key": "phase4.prepare.test",
                "manifest_version": "v31.test",
                "pipeline_commit": "1" * 40,
                "pipeline_bundle_checksum": "2" * 64,
                "pipeline_files": [
                    {"path": path, "checksum": "3" * 64}
                    for path in sorted(REQUIRED_PIPELINE_FILES)
                ],
                "solver_version": "PioSOLVER-test",
                "solver_binary_checksum": "4" * 64,
                "range_bundle_path": "ranges/bundle.json",
                "range_bundle_checksum": "e" * 64,
                "source_combo_order_path": "inputs/combo-order.txt",
                "source_combo_order_checksum": "d" * 64,
                "icm_model_path": "inputs/icm-model.json",
                "icm_model_checksum": "f" * 64,
                "input_bundle_id": prepare_bundle.PLACEHOLDER_BUNDLE_ID,
                "input_bundle_checksum": prepare_bundle.ZERO_CHECKSUM,
                "quality_gates": {},
                "self_test": {},
                "scenarios": [],
            }
            draft_path = root / "draft.json"
            draft_path.write_bytes(canonical_json(draft))
            args = types.SimpleNamespace(
                manifest_draft=str(draft_path),
                input_root=str(inputs),
                manifest_output="manifests/v31.json",
                approval_output="approvals/v31.json",
                bundle_key="phase4.bootstrap.inputs",
                bundle_version="2",
                approval_note="reviewed fixture inputs",
            )

            def accept_manifest(path, **_kwargs):
                return types.SimpleNamespace(raw=json.loads(Path(path).read_text(encoding="utf-8")))

            with mock.patch.object(prepare_bundle, "verify_published_pipeline"), mock.patch.object(
                prepare_bundle, "load_manifest", side_effect=accept_manifest
            ):
                result = prepare_bundle.prepare(args)
                repeated = prepare_bundle.prepare(args)
            self.assertEqual(result, repeated)
            self.assertFalse(result["approved"])
            manifest_bytes = (inputs / "manifests" / "v31.json").read_bytes()
            approval = json.loads((inputs / "approvals" / "v31.json").read_text(encoding="utf-8"))
            manifest = json.loads(manifest_bytes)
            self.assertEqual(manifest["input_bundle_id"], result["input_bundle_id"])
            self.assertEqual(manifest["input_bundle_checksum"], result["input_bundle_checksum"])
            self.assertEqual(digest(manifest_bytes), result["manifest_checksum"])
            self.assertEqual(approval["files"][-1]["checksum"], result["manifest_checksum"])
            self.assertEqual(input_bundle_checksum(approval), result["input_bundle_checksum"])

            legacy_provenance = ApprovedManifest(Path("unused"), inputs, manifest, result["manifest_checksum"]).provenance
            self.assertNotIn("feature_contract_version", legacy_provenance)
            self.assertNotIn("policy_export_schema", legacy_provenance)
            v4_provenance = ApprovedManifest(Path("unused"), inputs, {**manifest, "policy_export_schema": "smarter-poker.pio-policy.v4"}, result["manifest_checksum"]).provenance
            self.assertEqual(v4_provenance.pop("policy_export_schema"), "smarter-poker.pio-policy.v4")
            self.assertEqual(canonical_json(v4_provenance), canonical_json(legacy_provenance))
            versioned_draft = {**draft, "feature_contract_version": "holdem-board-relative-v2"}
            draft_path.write_bytes(canonical_json(versioned_draft))
            versioned_args = types.SimpleNamespace(**vars(args))
            versioned_args.manifest_output = "manifests/v2.json"
            versioned_args.approval_output = "approvals/v2.json"
            with mock.patch.object(prepare_bundle, "verify_published_pipeline"), mock.patch.object(
                prepare_bundle, "load_manifest", side_effect=accept_manifest
            ):
                versioned_result = prepare_bundle.prepare(versioned_args)
            versioned_approval = json.loads((inputs / "approvals" / "v2.json").read_text())
            versioned_manifest = json.loads((inputs / "manifests" / "v2.json").read_text())
            self.assertEqual(versioned_approval["feature_contract_version"], "holdem-board-relative-v2")
            self.assertNotEqual(versioned_result["input_bundle_checksum"], result["input_bundle_checksum"])
            self.assertEqual(versioned_manifest["input_bundle_checksum"], input_bundle_checksum(versioned_approval))
            self.assertEqual(ApprovedManifest(Path("unused"), inputs, versioned_manifest, versioned_result["manifest_checksum"]).provenance["feature_contract_version"], "holdem-board-relative-v2")
            draft_path.write_bytes(canonical_json(draft))

            conflicting_args = types.SimpleNamespace(**vars(args))
            conflicting_args.manifest_output = "manifests/conflict.json"
            conflicting_args.approval_output = "approvals/conflict.json"
            (inputs / "approvals" / "conflict.json").write_text(
                "conflict", encoding="utf-8"
            )
            with mock.patch.object(
                prepare_bundle, "verify_published_pipeline"
            ), mock.patch.object(
                prepare_bundle, "load_manifest", side_effect=accept_manifest
            ), self.assertRaisesRegex(
                ContractError, "refusing to replace"
            ):
                prepare_bundle.prepare(conflicting_args)
            self.assertFalse((inputs / "manifests" / "conflict.json").exists())

    def test_input_bundle_identity_exists_before_the_manifest_receipt(self):
        bundle = {
            "bundle_key": "phase4.bootstrap.inputs",
            "bundle_version": "2",
            "range_bundle_checksum": "e" * 64,
            "source_combo_order_checksum": "d" * 64,
            "icm_model_checksum": "f" * 64,
            "approval_note": "bootstrap behavior probe only",
            "files": [
                {"kind": "range", "path": "ranges/test.txt", "checksum": "e" * 64},
                {
                    "kind": "combo_order",
                    "path": "combo/order.txt",
                    "checksum": "d" * 64,
                },
                {
                    "kind": "icm_model",
                    "path": "icm/model.json",
                    "checksum": "f" * 64,
                },
                {
                    "kind": "scenario_manifest",
                    "path": "manifests/phase4.json",
                    "checksum": "a" * 64,
                },
            ],
        }
        expected = "91b7ae079daa5100ac80001c50fcca145e5ced8048adf455b4f5e84a5e5aaf51"
        self.assertEqual(INPUT_BUNDLE_CONTRACT, "smarter-poker.horse-solver-v31-input-bundle.v2")
        self.assertEqual(input_bundle_checksum(bundle), expected)
        self.assertNotEqual(input_bundle_checksum({**bundle, "policy_export_schema": "smarter-poker.pio-policy.v4"}), expected)
        for invalid in (None, "smarter-poker.pio-policy.v3", "", 4):
            with self.assertRaisesRegex(ContractError, "policy_export_schema"):
                input_bundle_checksum({**bundle, "policy_export_schema": invalid})
        # Legacy omission retains the exact historical identity; explicit
        # feature contracts become immutable approval bytes without a cycle.
        for version in ("rank-suit-count-v1", "holdem-board-relative-v2"):
            versioned = {**bundle, "feature_contract_version": version}
            self.assertNotEqual(input_bundle_checksum(versioned), expected)
            self.assertEqual(input_bundle_checksum({**versioned, "approval_note": "other review"}), input_bundle_checksum(versioned))
        self.assertNotEqual(
            input_bundle_checksum({**bundle, "feature_contract_version": "rank-suit-count-v1"}),
            input_bundle_checksum({**bundle, "feature_contract_version": "holdem-board-relative-v2"}),
        )
        for unknown in (None, "", "v3", 2):
            with self.subTest(unknown=unknown), self.assertRaisesRegex(ContractError, "feature_contract_version"):
                input_bundle_checksum({**bundle, "feature_contract_version": unknown})
        self.assertEqual(input_bundle_id(expected), "91b7ae07-9daa-5100-8c80-001c50fcca14")
        changed_manifest = json.loads(json.dumps(bundle))
        changed_manifest["files"][-1]["checksum"] = "b" * 64
        self.assertEqual(input_bundle_checksum(changed_manifest), expected)
        changed_input = json.loads(json.dumps(bundle))
        changed_input["files"][0]["checksum"] = "c" * 64
        with self.assertRaisesRegex(ContractError, "exactly one range receipt"):
            input_bundle_checksum(changed_input)
        uppercase_input = json.loads(json.dumps(bundle))
        uppercase_input["range_bundle_checksum"] = "E" * 64
        uppercase_input["files"][0]["checksum"] = "E" * 64
        with self.assertRaisesRegex(ContractError, "lowercase"):
            input_bundle_checksum(uppercase_input)
        ambiguous_path = json.loads(json.dumps(bundle))
        ambiguous_path["files"][0]["path"] = "ranges/v1..txt"
        with self.assertRaisesRegex(ContractError, "canonical relative path"):
            input_bundle_checksum(ambiguous_path)

        for field, invalid in (
            ("bundle_key", 123),
            ("bundle_version", 2),
            ("range_bundle_checksum", int("1" * 64)),
        ):
            non_string = json.loads(json.dumps(bundle))
            non_string[field] = invalid
            with self.subTest(field=field), self.assertRaisesRegex(
                ContractError, "JSON string"
            ):
                input_bundle_checksum(non_string)
        for field, invalid in (
            ("kind", 7),
            ("path", 12),
            ("checksum", int("1" * 64)),
        ):
            non_string_file = json.loads(json.dumps(bundle))
            non_string_file["files"][3][field] = invalid
            with self.subTest(file_field=field), self.assertRaisesRegex(
                ContractError, "JSON string"
            ):
                input_bundle_checksum(non_string_file)

    def test_compactor_never_bypasses_pinned_input_verification(self):
        sentinel = object()
        args = types.SimpleNamespace(manifest="manifest.json", input_root="inputs")
        with mock.patch.object(compactor, "load_manifest", return_value=sentinel) as loader:
            self.assertIs(compactor.load(args), sentinel)
        kwargs = loader.call_args.kwargs
        self.assertNotEqual(kwargs.get("verify_inputs"), False)
        self.assertNotEqual(kwargs.get("verify_pipeline"), False)

    def test_solver_hosts_own_disjoint_targets_and_every_context_has_a_real_holdout(self):
        train = base_scenario()
        holdout = json.loads(json.dumps(train))
        holdout["scenario_id"] = "cash.srp.sb.bb.10.AhQc6d"
        holdout["flop_board"] = "AhQc6d"
        holdout["targets"][0].update(
            {
                "target_id": "cash.open.flop.holdout",
                "machine_id": "M2",
                "board": "AhQc6d",
            }
        )
        manifest = ApprovedManifest(
            Path("manifest.json"), Path("inputs"), {"scenarios": [train, holdout]}, "a" * 64
        )
        self.assertEqual(len(compactor.declared_coverage(manifest)), 1)
        self.assertEqual(owned_targets(train, "M1"), train["targets"])
        self.assertEqual(owned_targets(train, "M2"), [])
        fixture = json.loads(json.dumps(train))
        fixture.update({"scenario_id": "analytic.selftest", "purpose": "self_test"})
        fixture["targets"][0]["target_id"] = "analytic.only"
        with_fixture = ApprovedManifest(Path("manifest.json"), Path("inputs"),
            {"scenarios": [fixture, train, holdout], "self_test": {"scenario_id": "analytic.selftest"}}, "a" * 64)
        self.assertEqual(compactor.declared_coverage(with_fixture), compactor.declared_coverage(manifest))
        self.assertEqual(owned_targets(fixture, "M1"), [])
        self.assertEqual(owned_targets(fixture, "M2"), [])
        with mock.patch.object(worker, "solve_scenario", return_value={}) as solve, mock.patch.object(worker, "run_self_test", return_value={"verified": True}):
            selected, receipt = worker.solver_self_test(lambda command: "", with_fixture)
        self.assertIs(selected, fixture)
        icm_train = json.loads(json.dumps(train))
        icm_train["objective"] = "icm"
        guarded = ApprovedManifest(Path("manifest.json"), Path("inputs"),
            {"scenarios": [fixture, icm_train, holdout], "self_test": {"scenario_id": "analytic.selftest"}}, "a" * 64)
        order = []
        with mock.patch.object(worker, "solve_scenario", side_effect=lambda *args: order.append("real_tree") or {}), mock.patch.object(worker, "run_self_test", return_value={"verified": True}), mock.patch.object(worker, "run_icm_activation_self_test", side_effect=lambda *args: order.append("private_icm_fixture")) as activation:
            worker.solver_self_test(lambda command: "", with_fixture)
            activation.assert_not_called()
            worker.solver_self_test(lambda command: "", guarded)
            activation.assert_called_once()
        self.assertEqual(order, ["real_tree", "private_icm_fixture", "real_tree"])
        with mock.patch.object(worker, "solve_scenario", return_value={}), mock.patch.object(worker, "run_self_test", return_value={"verified": True}), mock.patch.object(worker, "run_icm_activation_self_test", side_effect=PioError("inactive ICM")):
            with self.assertRaisesRegex(PioError, "inactive ICM"):
                worker.solver_self_test(lambda command: "", guarded)
        self.assertTrue(receipt["verified"])
        self.assertIs(solve.call_args.args[1], fixture)

        missing_holdout = ApprovedManifest(
            Path("manifest.json"), Path("inputs"), {"scenarios": [train]}, "a" * 64
        )
        with self.assertRaisesRegex(ContractError, "M1 and M2"):
            compactor.declared_coverage(missing_holdout)

        duplicated_board = json.loads(json.dumps(holdout))
        duplicated_board["scenario_id"] = "cash.srp.sb.bb.10.AhKc7d"
        duplicated_board["flop_board"] = "AhKc7d"
        duplicated_board["targets"][0]["board"] = "AhKc7d"
        with self.assertRaisesRegex(ContractError, "rank-disjoint boards"):
            compactor.declared_coverage(
                ApprovedManifest(
                    Path("manifest.json"),
                    Path("inputs"),
                    {"scenarios": [train, duplicated_board]},
                    "a" * 64,
                )
            )
        self.assertEqual(
            compactor.board_rank_signature("AsKd7c"),
            compactor.board_rank_signature("7hAcKd"),
        )
        self.assertNotEqual(
            compactor.board_rank_signature("AsKd7c"),
            compactor.board_rank_signature("AhQc6d"),
        )

    def test_source_receipt_requires_the_exact_id_and_nonzero_lowercase_sha256(self):
        artifact = {
            "id": "11111111-1111-4111-8111-111111111111",
            "strategy_matrix_v2": {"nodes": [{"node": "r:0"}]},
        }
        receipt = {
            "source_row_id": artifact["id"],
            "source_artifact_checksum": "a" * 64,
            "node_count": 1,
            "idempotent": False,
        }
        self.assertTrue(source_receipt_is_valid(receipt, artifact))
        for field, invalid in (
            ("source_row_id", str(uuid.uuid4())),
            ("source_artifact_checksum", "0" * 64),
            ("source_artifact_checksum", "A" * 64),
            ("source_artifact_checksum", "g" * 64),
            ("node_count", 2),
            ("node_count", True),
            ("idempotent", 0),
        ):
            malformed = dict(receipt)
            malformed[field] = invalid
            with self.subTest(field=field, invalid=invalid):
                self.assertFalse(source_receipt_is_valid(malformed, artifact))
        extra = dict(receipt, ignored=True)
        self.assertFalse(source_receipt_is_valid(extra, artifact))

    def test_compactor_control_receipts_are_exact_and_typed(self):
        registration = {
            "dataset_id": "11111111-1111-4111-8111-111111111111",
            "state": "building",
            "idempotent": False,
        }
        cell = {"cell_key_checksum": "a" * 64}
        seal = {"dataset_checksum": "b" * 64, "idempotent": True}
        self.assertTrue(compactor.registration_receipt_is_valid(registration))
        self.assertTrue(compactor.build_cell_receipt_is_valid(cell))
        self.assertTrue(compactor.seal_receipt_is_valid(seal))
        self.assertFalse(
            compactor.registration_receipt_is_valid(dict(registration, ignored=True))
        )
        self.assertFalse(
            compactor.registration_receipt_is_valid({**registration, "idempotent": 0})
        )
        self.assertFalse(compactor.build_cell_receipt_is_valid({**cell, "ignored": True}))
        self.assertFalse(compactor.build_cell_receipt_is_valid({"cell_key_checksum": "0" * 64}))
        self.assertFalse(compactor.seal_receipt_is_valid({**seal, "idempotent": 1}))

    def test_compactor_rejects_an_unsealed_or_incomplete_terminal_dataset(self):
        dataset_id = "11111111-1111-4111-8111-111111111111"
        complete = {
            "dataset_id": dataset_id,
            "state": "active",
            "ingested_source_artifacts": 2,
            "source_receipt_rows": 2,
            "runtime_cells": 3,
            "source_max_at": "2026-09-09T00:00:00Z",
            "dataset_checksum": "a" * 64,
        }
        self.assertEqual(
            compactor.dataset_item({"datasets": [complete]}, dataset_id, 3), complete
        )
        for changed in (
            {**complete, "dataset_checksum": None},
            {**complete, "runtime_cells": 0},
            {**complete, "runtime_cells": 2},
        ):
            with self.subTest(changed=changed), self.assertRaisesRegex(
                GatewayError, "unsealed|declared coverage"
            ):
                compactor.dataset_item({"datasets": [changed]}, dataset_id, 3)

    def test_heartbeat_receipts_are_exact_and_reject_boolean_sequences(self):
        run_id = "11111111-1111-4111-8111-111111111111"
        worker_receipt = {
            "accepted": True,
            "idempotent": False,
            "machine_id": "M1",
            "run_id": run_id,
            "sequence": 1,
            "rows_per_hour": 12.5,
            "eta_at": None,
        }
        compact_receipt = {
            "accepted": True,
            "idempotent": False,
            "run_id": run_id,
            "sequence": 1,
            "compact_lag_seconds": 0,
        }
        self.assertTrue(worker_heartbeat_receipt_is_valid(worker_receipt, "M1", run_id, 1))
        self.assertTrue(compactor.compact_heartbeat_receipt_is_valid(compact_receipt, run_id, 1))
        self.assertTrue(
            worker_heartbeat_receipt_is_valid(
                {
                    "accepted": True,
                    "idempotent": True,
                    "machine_id": "M1",
                    "run_id": run_id,
                    "sequence": 1,
                },
                "M1",
                run_id,
                1,
            )
        )
        self.assertTrue(
            compactor.compact_heartbeat_receipt_is_valid(
                {
                    "accepted": True,
                    "idempotent": True,
                    "run_id": run_id,
                    "sequence": 1,
                },
                run_id,
                1,
            )
        )
        self.assertFalse(
            worker_heartbeat_receipt_is_valid(
                {**worker_receipt, "sequence": True}, "M1", run_id, 1
            )
        )
        self.assertFalse(
            worker_heartbeat_receipt_is_valid(
                {**worker_receipt, "rows_per_hour": float("nan")}, "M1", run_id, 1
            )
        )
        self.assertFalse(
            compactor.compact_heartbeat_receipt_is_valid(
                {**compact_receipt, "sequence": True}, run_id, 1
            )
        )
        self.assertFalse(
            compactor.compact_heartbeat_receipt_is_valid(
                {**compact_receipt, "ignored": True}, run_id, 1
            )
        )

    def test_checkpoint_parser_rejects_duplicate_keys_and_malformed_nodes_cleanly(self):
        with tempfile.TemporaryDirectory() as directory:
            checkpoint = Path(directory) / "artifact.json"
            checkpoint.write_text('{"id":"one","id":"two"}', encoding="utf-8")
            with self.assertRaisesRegex(ContractError, "duplicate JSON key"):
                load_checkpoint(checkpoint)
            checkpoint.write_text('{"value":NaN}', encoding="utf-8")
            with self.assertRaisesRegex(ContractError, "non-finite JSON number"):
                load_checkpoint(checkpoint)
            checkpoint.write_text('{"value":1e400}', encoding="utf-8")
            with self.assertRaisesRegex(ContractError, "finite ingress range"):
                load_checkpoint(checkpoint)
            checkpoint.write_text('{"value":9007199254740993}', encoding="utf-8")
            with self.assertRaisesRegex(ContractError, "exact ingress range"):
                load_checkpoint(checkpoint)
            checkpoint.write_text("[" * 130 + "0" + "]" * 130, encoding="utf-8")
            with self.assertRaisesRegex(ContractError, "nesting exceeds"):
                load_checkpoint(checkpoint)
            checkpoint.write_bytes(b"\xff")
            with self.assertRaisesRegex(ContractError, "strict UTF-8 JSON"):
                load_checkpoint(checkpoint)

        scenario = base_scenario()
        target = scenario["targets"][0]
        manifest = types.SimpleNamespace(
            checksum="a" * 64,
            raw={
                "dataset_key": "horse.v31.test",
                "source_combo_order_checksum": "b" * 64,
                "range_bundle_checksum": "c" * 64,
            },
        )
        malformed = {
            "id": artifact_id(manifest, "M1", target["target_id"]),
            "scenario_hash": scenario_hash(
                manifest, scenario["scenario_id"], target["target_id"]
            ),
            "game_family": "cash",
            "stack_depth": 10,
            "street": "flop",
            "solved_at": "2026-09-08T00:00:00.000Z",
            "strategy_matrix_v2": {
                "schema": "smarter-poker.pio-artifact.v31.1",
                "combo_order": "card=rank*4+suit; combo=b*(b-1)/2+a; 2c2d=0..AhAs=1325",
                "nodes": [None],
            },
        }
        self.assertFalse(artifact_matches(malformed, manifest, "M1", scenario, target))

    def test_manifest_binds_pipeline_ranges_combo_order_and_icm_model(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            pipeline_root = root / "repo"
            input_root = root / "inputs"
            (input_root / "ranges").mkdir(parents=True)
            (input_root / "models").mkdir(parents=True)
            pipeline_receipts = []
            for index, relative in enumerate(sorted(REQUIRED_PIPELINE_FILES)):
                pipeline_file = pipeline_root / relative
                pipeline_file.parent.mkdir(parents=True, exist_ok=True)
                pipeline_file.write_text(f"# pinned pipeline file {index}\n", encoding="utf-8")
                pipeline_receipts.append(
                    {"path": relative, "checksum": digest(pipeline_file.read_bytes())}
                )
            range_payload = ("1 " + "0 " * 1325).strip().encode()
            range_files = []
            for name in ("oop.txt", "ip.txt"):
                path = input_root / "ranges" / name
                path.write_bytes(range_payload)
                range_files.append(
                    {"path": f"ranges/{name}", "checksum": digest(range_payload)}
                )
            range_bundle = {
                "contract": RANGE_BUNDLE_CONTRACT,
                "files": range_files,
            }
            range_bundle_bytes = canonical_json(range_bundle)
            (input_root / "ranges" / "bundle.json").write_bytes(range_bundle_bytes)
            combo_bytes = (" ".join(canonical_hand_order_tokens()) + "\n").encode()
            (input_root / "combo.txt").write_bytes(combo_bytes)
            icm_bundle = {
                "contract": ICM_MODEL_CONTRACT,
                "models": [
                    {
                        "model_id": "satellite.1000",
                        "oop_stack_chips": 1000,
                        "ip_stack_chips": 1400,
                        "root_pot_chips": 100,
                        "source_snapshot_path": "models/snapshot.json",
                        "source_snapshot_checksum": digest(canonical_json({
                            "contract": "smarter-poker.horse-solver-v31-icm-snapshot.v1",
                            "utility_unit": "payout", "field_stacks_chips": [1000, 1400],
                            "payouts": [1], "oop_index": 0, "ip_index": 1,
                            "root_pot_chips": 100,
                        })),
                        "points": [
                            {"player": "OOP", "stack_chips": 0, "utility": 0},
                            {"player": "OOP", "stack_chips": 2100, "utility": 1},
                            {"player": "IP", "stack_chips": 400, "utility": 0.2},
                            {"player": "IP", "stack_chips": 2500, "utility": 1},
                        ],
                    }
                ],
            }
            icm_bytes = canonical_json(icm_bundle)
            (input_root / "models" / "snapshot.json").write_bytes(canonical_json({
                "contract": "smarter-poker.horse-solver-v31-icm-snapshot.v1",
                "utility_unit": "payout", "field_stacks_chips": [1000, 1400],
                "payouts": [1], "oop_index": 0, "ip_index": 1,
                "root_pot_chips": 100,
            }))
            (input_root / "models" / "icm.json").write_bytes(icm_bytes)
            scenario = base_scenario()
            scenario["oop_range_checksum"] = digest(range_payload)
            scenario["ip_range_checksum"] = digest(range_payload)
            icm_scenario = json.loads(json.dumps(scenario))
            icm_scenario.update(
                {
                    "scenario_id": "tourney.satellite.sb.bb.10.AsKd7c",
                    "game_family": "tourney_icm",
                    "objective": "icm",
                    "utility_context": "satellite",
                    "rake": None,
                    "icm_model_id": "satellite.1000",
                }
            )
            icm_scenario["targets"][0]["target_id"] = "satellite.open.flop"
            icm_scenario["targets"][0]["machine_id"] = "M2"
            manifest = {
                "contract": MANIFEST_CONTRACT,
                "enabled": True,
                "dataset_key": "phase4.unit.test",
                "manifest_version": "1",
                "pipeline_commit": "1" * 40,
                "pipeline_bundle_checksum": pipeline_bundle_checksum(
                    pipeline_root, pipeline_receipts
                ),
                "pipeline_files": pipeline_receipts,
                "solver_version": "PioSOLVER-test",
                "solver_binary_checksum": "2" * 64,
                "range_bundle_path": "ranges/bundle.json",
                "range_bundle_checksum": digest(range_bundle_bytes),
                "source_combo_order_path": "combo.txt",
                "source_combo_order_checksum": digest(combo_bytes),
                "icm_model_path": "models/icm.json",
                "icm_model_checksum": digest(icm_bytes),
                "input_bundle_id": input_bundle_id("3" * 64),
                "input_bundle_checksum": "3" * 64,
                "quality_gates": {
                    "max_frequency_mae": 0.1,
                    "max_sizing_mae": 0.1,
                    "max_policy_ev_mae_bb": 0.2,
                    "max_action_regret_bb": 0.1,
                    "min_regret_coverage": 0.8,
                },
                "self_test": {
                    "scenario_id": scenario["scenario_id"],
                    "node": "r:0",
                    "solver_player": 0,
                    "expected_children": ["c", "b50", "b1000"],
                    "weighted_policy_ev_min_bb": 1,
                    "weighted_policy_ev_max_bb": 2,
                    "max_exploitability_pct": 0.5,
                },
                "scenarios": [scenario, icm_scenario],
            }
            manifest_path = root / "manifest.json"
            manifest_bytes = canonical_json(manifest)
            manifest_path.write_bytes(manifest_bytes)
            loaded = load_manifest(
                manifest_path,
                expected_checksum=digest(manifest_bytes),
                input_root=input_root,
                pipeline_root=pipeline_root,
            )
            self.assertEqual(loaded.provenance["manifest_checksum"], digest(manifest_bytes))
            self.assertEqual(loaded.source_combo_order, canonical_hand_order_tokens())
            self.assertEqual(loaded.icm_models["satellite.1000"]["ip_stack_chips"], 1400)
            fixture_manifest = json.loads(json.dumps(manifest))
            fixture_scenario = json.loads(json.dumps(scenario))
            fixture_scenario.update({"scenario_id": "analytic.selftest", "purpose": "self_test"})
            fixture_scenario["targets"][0]["target_id"] = "analytic.only"
            fixture_manifest["scenarios"].append(fixture_scenario)
            fixture_manifest["self_test"]["scenario_id"] = "analytic.selftest"
            def load_fixture():
                payload = canonical_json(fixture_manifest)
                manifest_path.write_bytes(payload)
                return load_manifest(manifest_path, expected_checksum=digest(payload),
                    input_root=input_root, pipeline_root=pipeline_root)
            self.assertEqual(len(load_fixture().raw["scenarios"]), 3)
            fixture_manifest["self_test"]["scenario_id"] = scenario["scenario_id"]
            with self.assertRaisesRegex(ContractError, "purpose must match"):
                load_fixture()
            fixture_manifest["self_test"]["scenario_id"] = "analytic.selftest"
            fixture_scenario["purpose"] = "unknown"
            with self.assertRaisesRegex(ContractError, "purpose must be"):
                load_fixture()
            fixture_scenario["purpose"] = "self_test"
            fixture_scenario["unrecognized"] = True
            with self.assertRaises(ContractError):
                load_fixture()
            manifest_path.write_bytes(manifest_bytes)
            invalid_combo = b"\xff"
            (input_root / "combo.txt").write_bytes(invalid_combo)
            invalid_combo_manifest = json.loads(json.dumps(manifest))
            invalid_combo_manifest["source_combo_order_checksum"] = digest(invalid_combo)
            invalid_combo_bytes = canonical_json(invalid_combo_manifest)
            manifest_path.write_bytes(invalid_combo_bytes)
            with self.assertRaisesRegex(ContractError, "strict UTF-8"):
                load_manifest(
                    manifest_path,
                    expected_checksum=digest(invalid_combo_bytes),
                    input_root=input_root,
                    pipeline_root=pipeline_root,
                )
            (input_root / "combo.txt").write_bytes(combo_bytes)
            incomplete_manifest = json.loads(json.dumps(manifest))
            incomplete_manifest["pipeline_files"] = incomplete_manifest["pipeline_files"][:-1]
            incomplete_bytes = canonical_json(incomplete_manifest)
            manifest_path.write_bytes(incomplete_bytes)
            with self.assertRaisesRegex(ContractError, "complete V31 executable set"):
                load_manifest(
                    manifest_path,
                    expected_checksum=digest(incomplete_bytes),
                    input_root=input_root,
                    pipeline_root=pipeline_root,
                )
            for field, invalid in (
                ("solver_version", " PioSOLVER-test"),
                ("manifest_version", "1\nforged"),
            ):
                invalid_manifest = json.loads(json.dumps(manifest))
                invalid_manifest[field] = invalid
                invalid_bytes = canonical_json(invalid_manifest)
                manifest_path.write_bytes(invalid_bytes)
                with self.assertRaisesRegex(ContractError, "canonical printable text"):
                    load_manifest(
                        manifest_path,
                        expected_checksum=digest(invalid_bytes),
                        input_root=input_root,
                        pipeline_root=pipeline_root,
                        verify_inputs=False,
                        verify_pipeline=False,
                    )
            non_string_manifest = json.loads(json.dumps(manifest))
            non_string_manifest["dataset_key"] = 123
            non_string_bytes = canonical_json(non_string_manifest)
            manifest_path.write_bytes(non_string_bytes)
            with self.assertRaisesRegex(ContractError, "JSON string"):
                load_manifest(
                    manifest_path,
                    expected_checksum=digest(non_string_bytes),
                    input_root=input_root,
                    pipeline_root=pipeline_root,
                    verify_inputs=False,
                    verify_pipeline=False,
                )
            uppercase_bundle_id = json.loads(json.dumps(manifest))
            uppercase_bundle_id["input_bundle_id"] = input_bundle_id("a" * 64).upper()
            uppercase_bundle_bytes = canonical_json(uppercase_bundle_id)
            manifest_path.write_bytes(uppercase_bundle_bytes)
            with self.assertRaisesRegex(ContractError, "input_bundle_id is invalid"):
                load_manifest(
                    manifest_path,
                    expected_checksum=digest(uppercase_bundle_bytes),
                    input_root=input_root,
                    pipeline_root=pipeline_root,
                    verify_inputs=False,
                    verify_pipeline=False,
                )
            manifest_path.write_bytes(manifest_bytes)
            (input_root / "ranges" / "oop.txt").write_text("0 " * 1326, encoding="utf-8")
            with self.assertRaises(ContractError):
                load_manifest(
                    manifest_path,
                    expected_checksum=digest(manifest_bytes),
                    input_root=input_root,
                    pipeline_root=pipeline_root,
                )

    def test_hmac_signature_binds_principal_time_nonce_and_body(self):
        signature = sign_request(
            bytes.fromhex("ab" * 32),
            "M1",
            "1700000000",
            "11111111-1111-4111-8111-111111111111",
            "cd" * 32,
        )
        self.assertEqual(len(signature), 64)
        self.assertNotEqual(
            signature,
            sign_request(
                bytes.fromhex("ab" * 32),
                "M2",
                "1700000000",
                "11111111-1111-4111-8111-111111111111",
                "cd" * 32,
            ),
        )


class R7FreezeContinuationTests(unittest.TestCase):
    @staticmethod
    def fixture(existing=2):
        import continue_r7_freeze_once as recovery
        coverage = sorted([{'order': i, 'street': 'flop'} for i in range(107)],
                          key=recovery.canonical)
        cases = [{'board': 'AcKd2h', 'own': ['4c', '5c']},
                 {'board': 'AcKd2h', 'own': ['6c', '7c']},
                 {'board': 'QcJh3d', 'own': ['4c', '5c']}]
        models, approved = {}, {}
        for context in coverage:
            key = recovery.canonical(context)
            checksum = digest(key)
            models[key] = {'context': context,
                **{f: checksum for f in recovery.FIELDS},
                'public_model_build_receipt': {'cases': cases}}
            approved[key] = cases
        expected = {'dataset_id': recovery.DATASET, 'index_sha256': recovery.INDEX,
                    'contexts': [{'context': e['context'], 'context_id': digest(k),
                                  **{f: e[f] for f in recovery.FIELDS}}
                                 for k, e in models.items()]}
        snapshot = [{'context': e['context'], **{f: e[f] for f in recovery.FIELDS},
                     'frozen_at': '2026-10-30T14:41:23.838363Z'}
                    for e in list(models.values())[:existing]]
        return recovery, coverage, models, expected, snapshot, approved

    @staticmethod
    def response(recovery, payload):
        entry = payload['context']
        if 'physics_board' not in payload:
            return entry['model_build_receipt_checksum']
        return {'format': 'public215_prepared_physics_v1', 'dataset_id': recovery.DATASET,
            'context': entry['context'], 'cell_key_checksum': 'b' * 64,
            'model_checksum': entry['model_checksum'],
            'template_checksum': entry['public_model_build_receipt']['template_checksum'],
            'board': payload['physics_board'], 'audit_key': 'c' * 64}

    def plan(self, existing=2):
        fixture = self.fixture(existing)
        recovery, coverage, models, expected, snapshot, approved = fixture
        # Real Linux receipts include this field; maintain it in fixture envelopes.
        for entry in models.values():
            entry['public_model_build_receipt'] = {
                **entry['public_model_build_receipt'], 'template_checksum': entry['template_checksum']}
        return fixture, recovery.plan_remaining(coverage, models, expected, snapshot,
                                                existing, approved)

    def test_exact_two_prefix_and_approved_distinct_boards_then105_single_freezes(self):
        fixture, plan = self.plan()
        recovery, coverage, models, expected, snapshot, approved = fixture
        self.assertEqual([p['preparation_offset'] for p in plan], list(range(2, 107)))
        self.assertTrue(all(p['physics_boards'] == ['AcKd2h', 'QcJh3d'] for p in plan))
        client = mock.Mock(attempts=1)
        client.call.side_effect = lambda operation, payload, **kwargs: self.response(recovery, payload)
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / 'new-operation'
            terminal = recovery.run_remaining(client, plan, output, 'a' * 64, 2)
            self.assertEqual(terminal['completed_new'], 105)
            self.assertEqual(terminal['existing_verified'], 2)
            self.assertFalse(terminal['certified'])
            self.assertEqual(client.call.call_count, 315)
            for i, item in enumerate(plan):
                calls = client.call.call_args_list[i*3:i*3+3]
                for call, board in zip(calls[:2], ['AcKd2h', 'QcJh3d']):
                    self.assertEqual(call.args[0], 'freeze_model')
                    self.assertEqual(set(call.args[1]), {'dataset_id', 'context',
                                     'physics_board', 'preparation_offset'})
                    self.assertEqual(call.args[1]['physics_board'], board)
                    self.assertEqual(call.args[1]['preparation_offset'], i + 2)
                    self.assertEqual(call.kwargs, {'timeout_seconds': 280})
                self.assertEqual(set(calls[2].args[1]), {'dataset_id', 'context'})
                self.assertEqual(calls[2].args[1]['context']['context'], item['entry']['context'])
            self.assertEqual(len(list(output.glob('*.physics-*.started.json'))), 210)
            self.assertEqual(len(list(output.glob('*.freeze.started.json'))), 105)
            with self.assertRaises(recovery.Refusal):
                recovery.run_remaining(client, plan, output, 'a' * 64, 2)
            self.assertEqual(client.call.call_count, 315)

    def test_transport_unknown_stops_actual_gateway_first_physics_without_freeze(self):
        from dataclasses import replace
        from gateway import GatewayClient
        fixture, plan = self.plan()
        recovery = fixture[0]
        client = replace(GatewayClient('https://example.invalid', 'COMPACTOR',
                                      b'hermetic-test-only', {}), attempts=1)
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / 'new-operation'
            with mock.patch('gateway.urlopen', side_effect=TimeoutError('secret URL body')) as request, \
                 mock.patch('gateway.time.sleep') as sleep:
                with self.assertRaisesRegex(recovery.Refusal, 'FREEZE_OUTCOME_UNKNOWN_NO_RETRY'):
                    recovery.run_remaining(client, plan, output, 'a' * 64, 2)
            self.assertEqual(request.call_count, 1)
            sleep.assert_not_called()
            self.assertEqual(len(list(output.glob('*.physics-*.started.json'))), 1)
            self.assertEqual(len(list(output.glob('*.freeze.started.json'))), 0)
            terminal = json.loads((output / 'terminal.json').read_text())
            self.assertEqual(terminal['status'], 'incomplete_unknown_stop')
            self.assertEqual(terminal['failed_phase'], 'physics')
            self.assertEqual(terminal['completed_new'], 0)
            self.assertNotIn('secret URL', ''.join(p.read_text() for p in output.iterdir()))

    def test_wrong_prefix_duplicate_hole_count_and_independent_map_are_refused(self):
        import copy
        recovery, coverage, models, expected, snapshot, approved = self.fixture()
        for wrong in [[], snapshot[:1], snapshot * 2, [snapshot[0], snapshot[0]],
                      [{**snapshot[0], 'model_checksum': 'f' * 64}, snapshot[1]],
                      [snapshot[0], {**snapshot[1], 'context': coverage[2]}]]:
            with self.assertRaises(recovery.Refusal):
                recovery.bindings(coverage, models, expected, wrong, 2)
        for count in [True, 0, 1, 106, 107, '2']:
            with self.assertRaises(recovery.Refusal):
                recovery.bindings(coverage, models, expected, snapshot, count)
        for field in ['model_checksum', 'model_build_receipt_checksum', 'context_id']:
            wrong = copy.deepcopy(expected)
            wrong['contexts'][5][field] = 'f' * 64
            with self.assertRaises(recovery.Refusal):
                recovery.bindings(coverage, models, wrong, snapshot, 2)
        with self.assertRaises(recovery.Refusal):
            recovery.bindings(coverage, models, {**expected, 'index_sha256': 'f'*64}, snapshot, 2)

    def test_unapproved_case_board_or_pair_is_refused_before_claim(self):
        import copy
        recovery, coverage, models, expected, snapshot, approved = self.fixture()
        for changed in ['KdAc2h', 'AcAc2h', 'AcKd2h3c']:
            wrong = copy.deepcopy(models)
            key = recovery.canonical(coverage[2])
            wrong[key]['public_model_build_receipt']['cases'][0]['board'] = changed
            with self.assertRaises(recovery.Refusal):
                recovery.plan_remaining(coverage, wrong, expected, snapshot, 2, approved)
        wrong = copy.deepcopy(approved)
        wrong[recovery.canonical(coverage[2])][0]['own'] = ['8c', '9c']
        with self.assertRaises(recovery.Refusal):
            recovery.plan_remaining(coverage, models, expected, snapshot, 2, wrong)
        fixture, plan = self.plan()
        plan[0]['physics_boards'] = ['KdAc2h']
        client = mock.Mock(attempts=1)
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / 'refused-operation'
            with self.assertRaises(recovery.Refusal):
                recovery.run_remaining(client, plan, output, 'a'*64, 2)
            self.assertFalse(output.exists())
            client.call.assert_not_called()

    def test_wrong_physics_response_bindings_or_extra_are_rejected_and_stop(self):
        fixture, plan = self.plan()
        recovery = fixture[0]
        entry, board = plan[0]['entry'], plan[0]['physics_boards'][0]
        payload = {'context': entry, 'physics_board': board}
        base = self.response(recovery, payload)
        for change in [{'board': 'KdAc2h'}, {'model_checksum': 'f'*64},
                       {'template_checksum': 'f'*64}, {'context': {'different': True}},
                       {'dataset_id': str(uuid.uuid4())}, {'extra': True},
                       {'audit_key': '0'*64}, {'cell_key_checksum': 'invalid'}]:
            client = mock.Mock(attempts=1)
            client.call.return_value = {**base, **change}
            with tempfile.TemporaryDirectory() as folder:
                output = Path(folder) / 'new-operation'
                with self.assertRaises(recovery.Refusal):
                    recovery.run_remaining(client, plan, output, 'a'*64, 2)
                self.assertEqual(client.call.call_count, 1)
                terminal = json.loads((output / '001.terminal.json').read_text())
                self.assertEqual(terminal['phase'], 'physics')
                self.assertEqual(terminal['failure_classification'], 'receipt_mismatch')
                self.assertEqual(len(list(output.glob('*.freeze.started.json'))), 0)

    def test_http504_and_wrong_final_freeze_keep_safe_facts_and_stop(self):
        fixture, plan = self.plan()
        recovery = fixture[0]
        for physics_error in (True, False):
            client = mock.Mock(attempts=1)
            def result(operation, payload, **kwargs):
                if physics_error:
                    raise GatewayError('secret URL body', 504)
                if 'physics_board' in payload:
                    return self.response(recovery, payload)
                return 'f'*64
            client.call.side_effect = result
            with tempfile.TemporaryDirectory() as folder:
                output = Path(folder) / 'new-operation'
                with self.assertRaises(recovery.Refusal):
                    recovery.run_remaining(client, plan, output, 'a'*64, 2)
                self.assertEqual(client.call.call_count, 1 if physics_error else 3)
                evidence = json.loads((output / '001.terminal.json').read_text())
                self.assertEqual(evidence['failure_classification'],
                                 'gateway_http' if physics_error else 'receipt_mismatch')
                self.assertEqual(evidence['http_status'], 504 if physics_error else None)
                self.assertNotIn('secret URL', ''.join(p.read_text() for p in output.iterdir()))

    def test_index_bytes_snapshot_freshness_and_multiattempt_client_fail_closed(self):
        from datetime import datetime, timezone
        fixture, plan = self.plan()
        recovery = fixture[0]
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'index.json'
            path.write_bytes(b'changed-index')
            with self.assertRaises(recovery.Refusal):
                recovery.pinned({'path': str(path), 'sha256': recovery.INDEX}, recovery.INDEX)
            with self.assertRaises(recovery.Refusal):
                recovery.run_remaining(mock.Mock(attempts=3), plan,
                                       Path(folder) / 'refused-operation', 'a'*64, 2)
            self.assertFalse((Path(folder) / 'refused-operation').exists())
        now = datetime(2026, 10, 30, 14, 0, tzinfo=timezone.utc)
        recovery.fresh_snapshot('2026-10-30T13:59:59Z', now)
        for stamp in ['2026-10-30T13:54:59Z', '2026-10-30T14:00:01Z', '2026-10-30T14:00:00']:
            with self.assertRaises(recovery.Refusal):
                recovery.fresh_snapshot(stamp, now)
        self.assertNotIn('scripts/horse-solver-v31/continue_r7_freeze_once.py', REQUIRED_PIPELINE_FILES)


class R7QualifyOnceTests(unittest.TestCase):
    def fixture(self):
        import qualify_r7_once as q
        import compactor
        entries=[]
        for i in range(107):
            e={'context':{'street':'flop','fixture':f'{i:03d}'},'public_model_build_receipt':{}}
            e.update({k:hashlib.sha256((k+str(i)).encode()).hexdigest() for k in q.FIELDS})
            entries.append({'entry':e,'cell_key_checksum':hashlib.sha256(('cell'+str(i)).encode()).hexdigest()})
        snapshot={'observed_at':q.datetime.now(q.timezone.utc).isoformat(),'selection_receipt_checksum':'a'*64}
        boards=['AcKd2h','AcKd3h','AcKd4h','AcKd5h','AcKd6h','AcKd7h','AcKd8h','AcKd9h']
        class Client:
            attempts=1
            def __init__(self):self.calls=[];self.fail=None;self.bad=False
            def call(self,op,payload,**kw):
                self.calls.append((op,payload))
                if self.fail==len(self.calls):raise GatewayError('SECRET https://secret.invalid',status=504)
                if op=='build_cell':return {'cell_key_checksum':entries[len(self.calls)-1]['cell_key_checksum']}
                if op=='freeze_model':
                    item=entries[payload['preparation_offset']];e=item['entry'];offset=payload['heldout_board_offset']
                    r={'format':'public215_heldout_physics_v1','dataset_id':q.DATASET,'context':e['context'],'cell_key_checksum':item['cell_key_checksum'],**{k:e[k] for k in ('model_checksum','template_checksum','model_build_receipt_checksum')},'board':boards[offset],'board_offset':offset,'selection_receipt_checksum':'a'*64,'capture_receipt_checksum':q.CAPTURE,'node_checksum':'b'*64,'artifact_checksum':'c'*64,'audit_key':'d'*64}
                    if self.bad:r['extra']='rejected'
                    return r
                if op=='seal_dataset':return {'dataset_checksum':'e'*64,'idempotent':False}
                return {'datasets':[{'dataset_id':q.DATASET,'state':'evaluating','dataset_checksum':'e'*64,'ingested_source_artifacts':6955,'source_receipt_rows':6955,'runtime_cells':107}]}
        return q,compactor,entries,snapshot,Client()

    def test_exact_order_and_finite_phase_counts(self):
        q,c,plan,snapshot,client=self.fixture()
        with tempfile.TemporaryDirectory() as tmp:
            result=q.run_once(client,c,plan,snapshot,Path(tmp)/'once','f'*64)
            self.assertFalse(result['certified'])
        self.assertEqual([op for op,_ in client.calls[:107]],['build_cell']*107)
        self.assertEqual([op for op,_ in client.calls[107:-2]],['freeze_model']*856)
        self.assertEqual([op for op,_ in client.calls[-2:]],['seal_dataset','certification_status'])
        self.assertEqual([(p['preparation_offset'],p['heldout_board_offset']) for _,p in client.calls[107:-2]],[(i,j) for i in range(107) for j in range(8)])
        self.assertTrue(all(set(p)=={'dataset_id','context','preparation_offset','heldout_board_offset'} for _,p in client.calls[107:-2]))

    def test_unknown_physics_stops_and_retains_only_safe_facts(self):
        q,c,plan,snapshot,client=self.fixture();client.fail=108
        with tempfile.TemporaryDirectory() as tmp:
            out=Path(tmp)/'once'
            with self.assertRaises(q.Refusal):q.run_once(client,c,plan,snapshot,out,'f'*64)
            text=(out/'terminal.json').read_text();terminal=json.loads(text)
            self.assertEqual(terminal['http_status'],504);self.assertNotIn('SECRET',text)
            self.assertEqual(len(client.calls),108);self.assertEqual(terminal['completed_physics'],0)
            with self.assertRaises(q.Refusal):q.run_once(client,c,plan,snapshot,out,'f'*64)
            self.assertEqual(len(client.calls),108)

    def test_extra_receipt_refused_before_next_phase(self):
        q,c,plan,snapshot,client=self.fixture();client.bad=True
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(q.Refusal):q.run_once(client,c,plan,snapshot,Path(tmp)/'once','f'*64)
        self.assertEqual(len(client.calls),108)

    def test_wrong_board_model_and_duplicate_board_refused(self):
        q,c,plan,snapshot,client=self.fixture();item=plan[0]
        payload={'dataset_id':q.DATASET,'preparation_offset':0,'heldout_board_offset':0}
        for key,value in [('model_checksum','f'*64),('board','AcAc2h'),('board_offset',True),('selection_receipt_checksum','f'*64)]:
            receipt=client.call('freeze_model',payload);receipt[key]=value
            with self.assertRaises(q.Refusal):q.heldout_receipt(receipt,item,0,'a'*64,set())
        receipt=client.call('freeze_model',payload)
        with self.assertRaises(q.Refusal):q.heldout_receipt(receipt,item,0,'a'*64,{receipt['board']})

    def test_authority_refusal_is_one_read_and_precedes_claim(self):
        q,c,plan,snapshot,client=self.fixture();models={q.canonical(x['entry']['context']):x['entry'] for x in plan}
        class Reader:
            attempts=1
            def __init__(self):self.calls=[]
            def call(self,op,payload,**kw):self.calls.append(op);return {'wrong':'authority'}
        reader=Reader();codec=types.SimpleNamespace(verify_model_freeze_authority=mock.Mock(side_effect=ValueError('mismatch')))
        with tempfile.TemporaryDirectory() as tmp:
            out=Path(tmp)/'once'
            with self.assertRaises(ValueError):q.verify_authority(reader,codec,{},models,snapshot)
            self.assertFalse(out.exists())
        self.assertEqual(reader.calls,['model_freeze_authority'])
        stale={**snapshot,'observed_at':'2000-01-01T00:00:00Z'}
        with self.assertRaises(q.Refusal):q.verify_authority(reader,codec,{},models,stale)
        self.assertEqual(len(reader.calls),1)

    def test_prior_r7_dataset_capture_and_file_pins_are_refused_before_io(self):
        q,c,plan,snapshot,client=self.fixture()
        models={q.canonical(x['entry']['context']):x['entry'] for x in plan}
        evidence={**snapshot,'dataset_id':q.DATASET,'state':'building','source_capture_checksum':q.CAPTURE,'m1_nodes':6099,'m2_nodes':856,'headers_valid':True,'selection_complete':True,'contexts':[{'context':x['entry']['context'],'cell_key_checksum':x['cell_key_checksum'],**{k:x['entry'][k] for k in q.FIELDS},'m1_nodes':57,'m2_nodes':8,'headers_valid':True} for x in plan]}
        completed={'format':'public215_r7_m2_completion_readback_v1','original_terminal':{'path':'fixture','sha256':'f'*64},'completed_heartbeat':{'run_id':'11111111-1111-1111-1111-111111111111','sequence':42,'received_at':snapshot['observed_at'],'state':'completed'},'dataset_id':q.DATASET,'machine_id':'M2','native_launcher_exit_code':0,'done':856,'written':856,'planned':856,'invalid':0,'selection_receipt_checksum':'a'*64,'source_capture_checksum':q.CAPTURE}
        self.assertEqual(len(q.validate_evidence(evidence,completed,models)),107)
        for key,legacy in [('dataset_id','2f9499d5-64de-456c-bbd7-97369cc6f48b'),
                           ('source_capture_checksum','c48596cd53b634a8c33c88d37e45a53f3eb7fe70437f1c9ec5c061d3fc042188')]:
            with self.subTest(legacy_field=key):
                with self.assertRaisesRegex(q.Refusal,'COMPLETE_INDEPENDENT_SOURCES_REQUIRED'):
                    q.validate_evidence({**evidence,key:legacy},{**completed,key:legacy},models)
        for legacy,expected in [('8aa268a7b929672fa49b9b914b4d2f226f9af016aa12e63ee897ea58cb4cf51f',q.MANIFEST),
                                ('fdafe80bc08a69a737c8d242a3bb2aa5dc2b59be43e22f096d770d8b8dcdea6f',q.INDEX)]:
            with self.subTest(legacy_file_pin=legacy), mock.patch.object(q,'regular',side_effect=AssertionError('old pins must be refused before file access')) as regular:
                with self.assertRaisesRegex(q.Refusal,'ORIGINAL_PIN_REQUIRED'):
                    q.pinned({'path':'unused-legacy-file','sha256':legacy},expected)
                regular.assert_not_called()
        self.assertEqual(client.calls,[])

    def test_evidence_requires_complete_independent_exact_binding(self):
        q,c,plan,snapshot,client=self.fixture();models={q.canonical(x['entry']['context']):x['entry'] for x in plan}
        evidence={**snapshot,'dataset_id':q.DATASET,'state':'building','source_capture_checksum':q.CAPTURE,'m1_nodes':6099,'m2_nodes':856,'headers_valid':True,'selection_complete':True,'contexts':[{'context':x['entry']['context'],'cell_key_checksum':x['cell_key_checksum'],**{k:x['entry'][k] for k in q.FIELDS},'m1_nodes':57,'m2_nodes':8,'headers_valid':True} for x in plan]}
        completed={'format':'public215_r7_m2_completion_readback_v1','original_terminal':{'path':'fixture','sha256':'f'*64},'completed_heartbeat':{'run_id':'11111111-1111-1111-1111-111111111111','sequence':42,'received_at':snapshot['observed_at'],'state':'completed'},'dataset_id':q.DATASET,'machine_id':'M2','native_launcher_exit_code':0,'done':856,'written':856,'planned':856,'invalid':0,'selection_receipt_checksum':'a'*64,'source_capture_checksum':q.CAPTURE}
        self.assertEqual(len(q.validate_evidence(evidence,completed,models)),107)
        evidence['contexts'][1]['model_checksum']='0'*64
        with self.assertRaises(q.Refusal):q.validate_evidence(evidence,completed,models)
        evidence['contexts'][1]['model_checksum']=plan[1]['entry']['model_checksum'];completed['native_launcher_exit_code']=False
        with self.assertRaises(q.Refusal):q.validate_evidence(evidence,completed,models)


class M2SelectedTargetContextImportTests(unittest.TestCase):
    def test_actual_run_selection_branch_uses_real_context_and_exact_board(self):
        # Execute the actual maintained M2 branch with real context derivation,
        # without starting Gateway/Pio, opening a seed, or making checkpoints.
        import ast
        import inspect
        import pio_upi
        from public_hist215 import canonical_bytes
        tree = ast.parse(inspect.getsource(worker.run))
        branches = [n for n in ast.walk(tree) if isinstance(n, ast.If)
                    and ast.unparse(n.test) == 'selected_pairs is not None']
        self.assertEqual(len(branches), 1)
        code = compile(ast.fix_missing_locations(ast.Module(body=[branches[0]],
                       type_ignores=[])), worker.__file__, 'exec')
        scenario = base_scenario()
        selected = dict(scenario['targets'][0])
        line = pio_upi.analyze_node('r:0:c', root_pot_chips=scenario['pot_chips'],
                                    effective_stack_chips=scenario['effective_stack_chips'],
                                    preflop_aggressor=scenario['preflop_aggressor_solver_player'])
        excluded = {**selected, 'target_id': 'excluded', 'node': 'r:0:c',
                    'node_role': line.node_role, 'facing_kind': line.facing_kind,
                    'facing_size_bucket': line.facing_size_bucket}
        context = pio_upi.target_context(scenario, selected)
        namespace = {**vars(worker), 'scenario': scenario,
                     'targets': [selected, excluded], 'canonical_bytes': canonical_bytes,
                     'selected_pairs': {(canonical_bytes(context), selected['board'])}}
        exec(code, namespace)
        self.assertEqual(namespace['targets'], [selected])
        self.assertIs(namespace['target_context'], pio_upi.target_context)
        namespace['targets'] = [selected, excluded]
        namespace['selected_pairs'] = set()
        exec(code, namespace)
        self.assertEqual(namespace['targets'], [])


class M1PresolveShardTests(unittest.TestCase):
    """Solve-only M1 shards write checkpoints; the one normal worker ingests."""

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        root = Path(self.temporary.name)
        self.work = root / "work"
        self.pio_exe = root / "pio.exe"
        self.pio_exe.write_bytes(b"fake")
        self.pio_exe.chmod(0o755)
        fixture = base_scenario()
        fixture.update({"scenario_id": "analytic.selftest", "purpose": "self_test"})
        fixture["targets"][0]["target_id"] = "analytic.only"
        scenarios = [fixture]
        for name, machines in (("a", ("M1", "M1")), ("b", ("M1", "M2")), ("c", ("M1",)), ("d", ("M2",))):
            scenario = base_scenario()
            scenario["scenario_id"] = f"cash.train.{name}"
            scenario["targets"] = [
                {**scenario["targets"][0], "target_id": f"{name}.{i}", "machine_id": machine,
                 "node": f"r:0:{i}"}
                for i, machine in enumerate(machines)
            ]
            scenarios.append(scenario)
        self.manifest = ApprovedManifest(
            Path("manifest.json"), Path("inputs"),
            {"dataset_key": "v31-test", "solver_version": "PioSOLVER-test",
             "source_combo_order_checksum": "c" * 64, "range_bundle_checksum": "d" * 64,
             "icm_model_checksum": "e" * 64, "self_test": {"scenario_id": "analytic.selftest"},
             "solver_binary_checksum": "1" * 64, "pipeline_commit": "2" * 40,
             "pipeline_bundle_checksum": "3" * 64, "manifest_version": 1,
             "input_bundle_checksum": "4" * 64,
             "scenarios": scenarios},
            "a" * 64, source_combo_order=canonical_hand_order_tokens(),
        )
        self.owned = {
            (scenario["scenario_id"], target["target_id"])
            for scenario in scenarios for target in owned_targets(scenario, "M1")
        }
        self.solved, self.harvested = [], []
        self.measurement = {"exploitability_chips": 0.125, "exploitability_fraction": 0.00125}

    def args(self, machine="M1", shard=None, **extra):
        return types.SimpleNamespace(
            machine=machine, manifest="manifest.json", input_root="inputs",
            work_directory=str(self.work), preflight_only=False,
            presolve_shard=None if shard is None else worker.parse_presolve_shard(shard),
            m2_model_builds=None, m2_model_builds_checksum=None, m2_seed_file=None, **extra,
        )

    def fake_harvest(self, pio, scenario, target, **kwargs):
        self.harvested.append((scenario["scenario_id"], target["target_id"]))
        self.assertEqual(kwargs["manifest_checksum"], self.manifest.checksum)
        return {"schema": "smarter-poker.pio-policy.v3", "node": target["node"],
                "line_proof": {"manifest_checksum": kwargs["manifest_checksum"]},
                "source_combo_order_checksum": kwargs["source_combo_order_checksum"],
                "range_bundle_checksum": kwargs["range_bundle_checksum"]}

    def run_worker(self, args, client=None):
        process = mock.MagicMock()
        process.__enter__.return_value.command = object()
        self_scenario = self.manifest.raw["scenarios"][0]
        gateway = (mock.patch.object(worker.GatewayClient, "from_environment", return_value=client)
                   if client is not None else
                   mock.patch.object(worker, "GatewayClient", side_effect=AssertionError("presolve built a GatewayClient")))
        with mock.patch.dict(worker.os.environ, {"PIO_EXE": str(self.pio_exe)}, clear=False), \
                mock.patch.object(worker, "load_manifest", return_value=self.manifest), \
                mock.patch.object(worker, "validate_pipeline_imports"), \
                mock.patch.object(worker, "verify_environment"), \
                mock.patch.object(worker, "PioProcess", return_value=process), \
                mock.patch.object(worker, "solver_self_test", return_value=(self_scenario, {"weighted_policy_ev_bb": 1.0, "exploitability_pct": 0.01})), \
                mock.patch.object(worker, "solve_scenario", side_effect=lambda pio, scenario, manifest: self.solved.append(scenario["scenario_id"]) or self.measurement), \
                mock.patch.object(worker, "harvest_node", side_effect=self.fake_harvest), \
                mock.patch("builtins.print"), gateway:
            if client is None:
                worker.GatewayClient.from_environment = mock.Mock(side_effect=AssertionError("presolve loaded a gateway secret"))
            return worker.run(args)

    def test_two_shards_are_disjoint_cover_owned_targets_and_never_touch_the_gateway(self):
        shards = [worker.presolve_shard_scenarios(self.manifest, "M1", k, 2) for k in (0, 1)]
        sets = [{(s["scenario_id"], t["target_id"]) for s, targets in shard for t in targets} for shard in shards]
        self.assertFalse(sets[0] & sets[1])
        self.assertEqual(sets[0] | sets[1], self.owned)
        for k in (0, 1):
            self.run_worker(self.args(shard=f"{k}/2"))
        self.assertEqual(sorted(self.harvested), sorted(self.owned))
        self.assertEqual(sorted(self.solved), ["cash.train.a", "cash.train.b", "cash.train.c"])
        for scenario in self.manifest.raw["scenarios"]:
            for target in owned_targets(scenario, "M1"):
                stored = load_checkpoint(worker.artifact_path(self.work, "M1", target["target_id"]))
                self.assertTrue(artifact_matches(stored, self.manifest, "M1", scenario, target))
        self.assertFalse((self.work / "artifacts" / "M2").exists())
        # A restarted shard verifies its checkpoints and solves nothing again.
        self.solved.clear(); self.harvested.clear()
        self.run_worker(self.args(shard="1/2"))
        self.assertEqual((self.solved, self.harvested), ([], []))
        for bad in ("2/2", "0/5", "0/0", "x/2", "1"):
            with self.assertRaises(argparse.ArgumentTypeError):
                worker.parse_presolve_shard(bad)
        self.assertEqual(worker.parse_presolve_shard("3/4"), (3, 4))

    def test_presolve_refuses_m2_and_m2_selection_inputs_before_any_work(self):
        with mock.patch.object(worker, "load_manifest", side_effect=AssertionError("loaded")):
            with self.assertRaisesRegex(ContractError, "M1-only"):
                worker.run(self.args(machine="M2", shard="0/2"))
            for key in ("m2_model_builds", "m2_model_builds_checksum", "m2_seed_file"):
                args = self.args(shard="0/2")
                setattr(args, key, "present")
                with self.assertRaisesRegex(ContractError, "refuse M2 selection inputs"):
                    worker.run(args)
            preflight = self.args(shard="0/2")
            preflight.preflight_only = True
            with self.assertRaisesRegex(ContractError, "exclude --preflight-only"):
                worker.run(preflight)

    def test_later_normal_run_solves_nothing_and_ingests_every_target_once(self):
        self.manifest.raw["scenarios"][1]["table_start"] = {"schema": "smarter-poker.pio-table-start.v1"}
        for k in (0, 1):
            self.run_worker(self.args(shard=f"{k}/2"))
        self.solved.clear(); self.harvested.clear()
        calls = []

        def call(operation, payload):
            calls.append((operation, payload))
            if operation == "dataset_contract":
                return {"state": "building", "dataset_id": "11111111-1111-4111-8111-111111111111"}
            if operation == "worker_heartbeat":
                return {"accepted": True, "idempotent": True, "machine_id": "M1",
                        "run_id": payload["run_id"], "sequence": payload["sequence"]}
            if operation == "ingest_artifact":
                return {"source_row_id": payload["artifact"]["id"], "source_artifact_checksum": "1" * 64,
                        "node_count": 1, "idempotent": False}
            raise AssertionError(operation)

        client = mock.Mock(); client.call.side_effect = call
        self.run_worker(self.args(), client=client)
        self.assertEqual((self.solved, self.harvested), ([], []))
        ingested = [payload["artifact"]["id"] for operation, payload in calls if operation == "ingest_artifact"]
        expected = {artifact_id(self.manifest, "M1", target_id) for _, target_id in self.owned}
        self.assertEqual(len(ingested), len(self.owned))
        self.assertEqual(set(ingested), expected)
        for operation, payload in calls:
            if operation == "ingest_artifact":
                self.assertNotIn("measurement", payload["artifact"])
        final = [payload for operation, payload in calls if operation == "worker_heartbeat"][-1]
        self.assertEqual((final["state"], final["rows_planned"], final["rows_done"], final["rows_written"], final["invalid_rows"]),
                         ("completed", len(self.owned), len(self.owned), len(self.owned), 0))

    def test_recorded_checkpoint_needs_matching_local_measurement(self):
        scenario = self.manifest.raw["scenarios"][1]
        scenario["table_start"] = {"schema": "smarter-poker.pio-table-start.v1"}
        self.run_worker(self.args(shard="1/2"))
        path = worker.artifact_path(self.work, "M1", scenario["targets"][0]["target_id"])
        local = self.work / "convergence" / "M1" / path.name
        self.assertTrue(local.is_file())
        data = load_checkpoint(local)
        self.assertEqual(data["measurement"], self.measurement)
        self.assertEqual(data["artifact_sha256"], hashlib.sha256(path.read_bytes()).hexdigest())
        self.assertNotIn("measurement", load_checkpoint(path))
        self.run_worker(self.args(shard="1/2"))
        for field, value in (("artifact_sha256", "0" * 64), ("measurement", {}),
                             ("measurement", {"exploitability_chips": -1, "exploitability_fraction": -0.01}),
                             ("measurement", {"exploitability_chips": 2, "exploitability_fraction": 0.02}),
                             ("measurement", {"exploitability_chips": True, "exploitability_fraction": 0.01}),
                             ("measurement", {"exploitability_chips": 0.2, "exploitability_fraction": 0.001})):
            with self.subTest(field=field, value=value), self.assertRaises(ContractError):
                worker.atomic_json(local, {**data, field: value})
                self.run_worker(self.args(shard="1/2"))
        local.unlink()
        with self.assertRaises(ContractError):
            self.run_worker(self.args(shard="1/2"))

    def test_presolve_refuses_a_foreign_checkpoint_without_solving_it(self):
        scenario = self.manifest.raw["scenarios"][1]  # cash.train.a, shard 1/2
        target = scenario["targets"][0]
        other = ApprovedManifest(self.manifest.path, self.manifest.input_root, self.manifest.raw, "f" * 64)
        foreign = worker.make_artifact(other, "M1", scenario, target, {
            "schema": "smarter-poker.pio-policy.v3", "node": target["node"],
            "line_proof": {"manifest_checksum": other.checksum},
            "source_combo_order_checksum": "c" * 64, "range_bundle_checksum": "d" * 64})
        path = worker.artifact_path(self.work, "M1", target["target_id"])
        worker.atomic_json(path, foreign)
        with self.assertRaisesRegex(ContractError, "belongs to another contract"):
            self.run_worker(self.args(shard="1/2"))
        self.assertEqual((self.solved, self.harvested), ([], []))
        self.assertEqual(load_checkpoint(path), foreign)


if __name__ == "__main__":
    unittest.main(verbosity=2)
