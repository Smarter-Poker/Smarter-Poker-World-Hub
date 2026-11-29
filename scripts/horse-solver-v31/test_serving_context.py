#!/usr/bin/env python3
"""Hermetic tests for the serving context an accepted solve carries.

A manifest that declares `serving_context_schema` makes every artifact carry,
beside its certified v4 node: the authored preflop line, both root ranges, the
achieved solve quality and, for ICM, the payouts and every stack. A manifest
that does not declare it produces exactly the artifact it always did.

`python3 test_serving_context.py --emit-artifacts` prints the two artifacts
the worker builds here (cash and ICM) as JSON, for the gateway's own test.
"""

from __future__ import annotations

import copy
import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from contract import (  # noqa: E402
    ICM_MODEL_CONTRACT,
    MANIFEST_CONTRACT,
    RANGE_BUNDLE_CONTRACT,
    REQUIRED_PIPELINE_FILES,
    SERVING_CONTEXT_SCHEMA,
    ContractError,
    canonical_hand_order_tokens,
    input_bundle_id,
    load_manifest,
    pipeline_bundle_checksum,
    validate_preflop_line,
)
from gateway import canonical_json  # noqa: E402
import worker  # noqa: E402


def digest(payload: bytes) -> str:
    return hashlib.sha256(payload).hexdigest()


def vector(first: str, rest: str = "0") -> str:
    return " ".join([first] + [rest] * 1325)


SNAPSHOT = {
    "contract": "smarter-poker.horse-solver-v31-icm-snapshot.v1",
    "utility_unit": "payout", "field_stacks_chips": [1000, 1400, 2600],
    "payouts": [50, 30, 20], "oop_index": 0, "ip_index": 1, "root_pot_chips": 200,
}
LIMPED_BLIND_BATTLE = {
    "schema": "smarter-poker.preflop-line.v1", "small_blind_bb": 0.5, "dead_ante_bb": 0,
    "actions": [
        {"position": "UTG", "action": "fold", "to_bb": None},
        {"position": "HJ", "action": "fold", "to_bb": None},
        {"position": "CO", "action": "fold", "to_bb": None},
        {"position": "BTN", "action": "fold", "to_bb": None},
        {"position": "SB", "action": "call", "to_bb": None},
        {"position": "BB", "action": "check", "to_bb": None},
    ],
}


def cash_scenario() -> dict:
    return {
        "scenario_id": "cash.limped.sb.bb.10.AsKd7c", "game_family": "cash",
        "objective": "cash_ev", "utility_context": "cash_ev", "table_size": 6,
        "pot_type": "limped", "oop_position": "SB", "ip_position": "BB", "depth_bucket": 10,
        "preflop_aggressor_solver_player": None, "flop_board": "AsKd7c", "pot_chips": 200,
        "effective_stack_chips": 1000, "chips_per_bb": 100, "rake": [0, 0], "icm_model_id": None,
        "oop_range_path": "ranges/oop.txt", "oop_range_checksum": "a" * 64,
        "ip_range_path": "ranges/ip.txt", "ip_range_checksum": "b" * 64,
        "tree_lines": [[100, 200], [200, 400]], "solve_accuracy": 0.005,
        "preflop_line": copy.deepcopy(LIMPED_BLIND_BATTLE),
        "targets": [{
            "target_id": "cash.open.flop", "machine_id": "M1", "node": "r:0", "board": "AsKd7c",
            "node_role": "open", "facing_kind": "none", "facing_size_bucket": "none",
            "expected_children": ["c", "b100", "b1000"],
        }],
    }


def raised_scenario() -> dict:
    """CO opens to 2.5 bb, the big blind calls: a 5.5 bb single-raised pot."""
    scenario = cash_scenario()
    scenario.update({
        "scenario_id": "cash.srp.bb.co.10", "pot_type": "srp", "oop_position": "BB",
        "ip_position": "CO", "preflop_aggressor_solver_player": 1, "pot_chips": 550,
        "preflop_line": {
            "schema": "smarter-poker.preflop-line.v1", "small_blind_bb": 0.5, "dead_ante_bb": 0,
            "actions": [
                {"position": "UTG", "action": "fold", "to_bb": None},
                {"position": "HJ", "action": "fold", "to_bb": None},
                {"position": "CO", "action": "raise", "to_bb": 2.5},
                {"position": "BTN", "action": "fold", "to_bb": None},
                {"position": "SB", "action": "fold", "to_bb": None},
                {"position": "BB", "action": "call", "to_bb": None},
            ],
        },
    })
    return scenario


def build_inputs(root: Path, *, serving: bool = True, mutate=None) -> tuple[Path, Path, Path, bytes]:
    """Write one complete approved input directory and its manifest."""
    pipeline_root, input_root = root / "repo", root / "inputs"
    (input_root / "ranges").mkdir(parents=True)
    (input_root / "models").mkdir(parents=True)
    receipts = []
    for index, relative in enumerate(sorted(REQUIRED_PIPELINE_FILES)):
        path = pipeline_root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(f"# pinned pipeline file {index}\n", encoding="utf-8")
        receipts.append({"path": relative, "checksum": digest(path.read_bytes())})
    ranges = {"oop.txt": vector("1").encode(), "ip.txt": vector("0.5").encode()}
    files = []
    for name, payload in ranges.items():
        (input_root / "ranges" / name).write_bytes(payload)
        files.append({"path": f"ranges/{name}", "checksum": digest(payload)})
    bundle = canonical_json({"contract": RANGE_BUNDLE_CONTRACT, "files": files})
    (input_root / "ranges" / "bundle.json").write_bytes(bundle)
    combo = (" ".join(canonical_hand_order_tokens()) + "\n").encode()
    (input_root / "combo.txt").write_bytes(combo)
    snapshot = canonical_json(SNAPSHOT)
    (input_root / "models" / "snapshot.json").write_bytes(snapshot)
    icm = canonical_json({"contract": ICM_MODEL_CONTRACT, "models": [{
        "model_id": "bubble.3way", "oop_stack_chips": 1000, "ip_stack_chips": 1400,
        "root_pot_chips": 200, "source_snapshot_path": "models/snapshot.json",
        "source_snapshot_checksum": digest(snapshot),
        "points": [{"player": "OOP", "stack_chips": 0, "utility": 0},
                   {"player": "OOP", "stack_chips": 2200, "utility": 40},
                   {"player": "IP", "stack_chips": 400, "utility": 10},
                   {"player": "IP", "stack_chips": 2600, "utility": 45}],
    }]})
    (input_root / "models" / "icm.json").write_bytes(icm)
    cash = cash_scenario()
    cash["oop_range_checksum"], cash["ip_range_checksum"] = digest(ranges["oop.txt"]), digest(ranges["ip.txt"])
    tourney = copy.deepcopy(cash)
    tourney.update({"scenario_id": "icm.bubble.sb.bb.10.AsKd7c", "game_family": "tourney_icm",
                    "objective": "icm", "utility_context": "bubble", "rake": None,
                    "icm_model_id": "bubble.3way"})
    tourney["targets"][0].update({"target_id": "icm.open.flop", "machine_id": "M2"})
    manifest = {
        "contract": MANIFEST_CONTRACT, "enabled": True, "dataset_key": "serving.unit.test",
        "manifest_version": "1", "pipeline_commit": "1" * 40,
        "pipeline_bundle_checksum": pipeline_bundle_checksum(pipeline_root, receipts),
        "pipeline_files": receipts, "solver_version": "PioSOLVER-test",
        "solver_binary_checksum": "2" * 64, "range_bundle_path": "ranges/bundle.json",
        "range_bundle_checksum": digest(bundle), "source_combo_order_path": "combo.txt",
        "source_combo_order_checksum": digest(combo), "icm_model_path": "models/icm.json",
        "icm_model_checksum": digest(icm), "input_bundle_id": input_bundle_id("3" * 64),
        "input_bundle_checksum": "3" * 64,
        "quality_gates": {"max_frequency_mae": 0.1, "max_sizing_mae": 0.1,
                          "max_policy_ev_mae_bb": 0.2, "max_action_regret_bb": 0.1,
                          "min_regret_coverage": 0.8},
        "self_test": {"scenario_id": cash["scenario_id"], "node": "r:0", "solver_player": 0,
                      "expected_children": ["c", "b100", "b1000"],
                      "weighted_policy_ev_min_bb": 1, "weighted_policy_ev_max_bb": 2,
                      "max_exploitability_pct": 0.5},
        "policy_export_schema": "smarter-poker.pio-policy.v4",
        "serving_context_schema": SERVING_CONTEXT_SCHEMA,
        "scenarios": [cash, tourney],
    }
    if not serving:
        del manifest["serving_context_schema"]
        for scenario in manifest["scenarios"]:
            del scenario["preflop_line"]
    if mutate is not None:
        mutate(manifest)
    payload = canonical_json(manifest)
    path = root / "manifest.json"
    path.write_bytes(payload)
    return path, input_root, pipeline_root, payload


def load(root: Path, **kwargs):
    path, input_root, pipeline_root, payload = build_inputs(root, **kwargs)
    return load_manifest(path, expected_checksum=digest(payload), input_root=input_root,
                         pipeline_root=pipeline_root)


class FakePio:
    """A solved tree: one live combo, exploitable for 0.1 chips."""

    def __init__(self, exploitable: str = "0.1"):
        self.exploitable = exploitable
        self.commands: list[str] = []

    def __call__(self, command: str) -> str:
        self.commands.append(command)
        if command == "show_children r:0":
            return "r:0:c r:0:b100 r:0:b1000"
        if command == "show_strategy r:0":
            return "\n".join((vector("0.2"), vector("0.8"), vector("0.0")))
        if command == "show_range OOP r:0":
            return vector("1.0")
        if command == "show_range IP r:0":
            return vector("0.5")
        if command == "calc_ev OOP r:0":
            return "\n".join((vector("180.0", "nan"), vector("4.0")))
        if command == "calc_ev OOP r:0:c":
            return "\n".join((vector("100.0", "nan"), vector("4.0")))
        if command == "calc_ev OOP r:0:b100":
            return "\n".join((vector("200.0", "nan"), vector("4.0")))
        if command == "calc_ev OOP r:0:b1000":
            return "\n".join((vector("0.0", "nan"), vector("4.0")))
        if command == "calc_results":
            return "\n".join(("EV OOP: 180", "EV IP: -180", "OOP's MES: 180.1",
                              "IP's MES: -179.9", f"Exploitable for: {self.exploitable}"))
        raise AssertionError(f"unexpected Pio command: {command}")


def harvest(manifest, machine: str, index: int, pio=None, cache=None) -> dict:
    scenario = manifest.raw["scenarios"][index]
    return worker.harvest_artifact(pio or FakePio(), manifest, machine, scenario,
                                   scenario["targets"][0], quality_cache=cache)


class PreflopLineTests(unittest.TestCase):
    def test_a_line_is_replayed_to_the_solved_pot_seats_pot_type_and_aggressor(self):
        limped = validate_preflop_line(cash_scenario())
        self.assertEqual(limped["flop_pot_bb"], 2)
        self.assertEqual(limped["flop_players"], {"OOP": "SB", "IP": "BB"})
        self.assertIsNone(limped["aggressor_position"])
        self.assertEqual(limped["seats_in_action_order"], ["UTG", "HJ", "CO", "BTN", "SB", "BB"])
        raised = validate_preflop_line(raised_scenario())
        self.assertEqual(raised["aggressor_position"], "CO")
        self.assertEqual(raised["flop_pot_bb"], 5.5)
        self.assertEqual(raised["actions"][2], {"position": "CO", "action": "raise", "to_bb": 2.5})

    def test_a_line_that_does_not_produce_the_solved_spot_is_refused(self):
        def changed(edit):
            scenario = raised_scenario()
            edit(scenario)
            return scenario
        cases = {
            "out of turn": lambda s: s["preflop_line"]["actions"].reverse(),
            "solved for": lambda s: s["preflop_line"]["actions"][2].update(to_bb=3),
            "is a srp pot": lambda s: s.update(pot_type="3bet"),
            "last raiser": lambda s: s.update(preflop_aggressor_solver_player=0),
            "still acts": lambda s: s["preflop_line"]["actions"].pop(),
            "two seats": lambda s: s.update(ip_position="BTN"),
            "required for a raise": lambda s: s["preflop_line"]["actions"][2].update(to_bb=None),
            "nothing to call": lambda s: s["preflop_line"]["actions"][2].update(action="call", to_bb=None)
            or s["preflop_line"]["actions"].__setitem__(5, {"position": "BB", "action": "call", "to_bb": None}),
            "after the betting closed": lambda s: s["preflop_line"]["actions"].append(
                {"position": "CO", "action": "check", "to_bb": None}),
            "schema is unknown": lambda s: s["preflop_line"].update(schema="other"),
        }
        for message, edit in cases.items():
            with self.subTest(message=message), self.assertRaisesRegex(ContractError, message):
                validate_preflop_line(changed(edit))

    def test_dead_antes_count_toward_the_pot(self):
        scenario = cash_scenario()
        scenario["preflop_line"]["dead_ante_bb"] = 1
        with self.assertRaisesRegex(ContractError, "3 bb pot"):
            validate_preflop_line(scenario)
        scenario["pot_chips"] = 300
        self.assertEqual(validate_preflop_line(scenario)["flop_pot_bb"], 3)


class ManifestTests(unittest.TestCase):
    def test_serving_manifest_binds_a_line_to_every_harvest_scenario(self):
        with tempfile.TemporaryDirectory() as temporary:
            manifest = load(Path(temporary))
        self.assertEqual(manifest.raw["serving_context_schema"], SERVING_CONTEXT_SCHEMA)
        self.assertEqual(manifest.icm_models["bubble.3way"]["source_snapshot"]["payouts"], [50, 30, 20])
        # The signed provenance is unchanged: the manifest checksum binds the declaration.
        self.assertNotIn("serving_context_schema", manifest.provenance)

    def test_declaration_and_lines_must_agree_both_ways(self):
        cases = {
            "requires preflop_line": lambda m: m["scenarios"][1].pop("preflop_line"),
            "belongs only to": lambda m: m.pop("serving_context_schema"),
            "unknown serving_context_schema": lambda m: m.update(serving_context_schema="v2"),
            "requires policy export schema v4": lambda m: m.pop("policy_export_schema"),
            "solved for": lambda m: m["scenarios"][0].update(pot_chips=100),
        }
        for message, mutate in cases.items():
            with self.subTest(message=message), tempfile.TemporaryDirectory() as temporary, \
                    self.assertRaisesRegex(ContractError, message):
                load(Path(temporary), mutate=mutate)

    def test_a_manifest_without_the_declaration_exports_the_exact_v4_artifact(self):
        with tempfile.TemporaryDirectory() as temporary:
            manifest = load(Path(temporary), serving=False)
            pio = FakePio()
            artifact = harvest(manifest, "M1", 0, pio)
            self.assertEqual(set(artifact), {"id", "scenario_hash", "game_family", "stack_depth",
                                             "street", "solved_at", "strategy_matrix_v2"})
            self.assertNotIn("calc_results", pio.commands)
            scenario = manifest.raw["scenarios"][0]
            self.assertTrue(worker.artifact_matches(artifact, manifest, "M1", scenario, scenario["targets"][0]))
            # A context smuggled into a contract that never declared one is refused.
            self.assertFalse(worker.artifact_matches({**artifact, "serving_context": {}}, manifest,
                                                     "M1", scenario, scenario["targets"][0]))


class WorkerTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.manifest = load(Path(temporary.name))
        self.cash, self.icm = self.manifest.raw["scenarios"]

    def test_cash_artifact_carries_line_root_ranges_and_achieved_exploitability(self):
        artifact = harvest(self.manifest, "M1", 0)
        context = artifact["serving_context"]
        node = artifact["strategy_matrix_v2"]["nodes"][0]
        self.assertEqual(node["schema"], "smarter-poker.pio-policy.v4")
        self.assertNotIn("serving_context", node)
        self.assertEqual(context["schema"], SERVING_CONTEXT_SCHEMA)
        self.assertEqual(context["manifest_checksum"], self.manifest.checksum)
        self.assertEqual([a["action"] for a in context["preflop"]["actions"]],
                         ["fold", "fold", "fold", "fold", "call", "check"])
        self.assertEqual(context["preflop"]["table_size"], 6)
        ranges = context["root_ranges"]
        self.assertEqual(ranges["OOP"]["weights"], [1.0] + [0.0] * 1325)
        self.assertEqual(ranges["IP"]["weights"], [0.5] + [0.0] * 1325)
        self.assertEqual(ranges["OOP"]["file_checksum"], self.cash["oop_range_checksum"])
        self.assertEqual((ranges["OOP"]["position"], ranges["IP"]["position"]), ("SB", "BB"))
        quality = context["solve_quality"]
        self.assertEqual(quality["accuracy_target_fraction_of_root_pot"], 0.005)
        self.assertEqual(quality["exploitability"], 0.1)
        self.assertEqual(quality["unit"], "chips")
        self.assertAlmostEqual(quality["exploitability_fraction_of_root_pot"], 0.0005)
        self.assertAlmostEqual(quality["exploitability_bb"], 0.001)
        self.assertIs(quality["target_enforced_at_solve"], True)
        self.assertIsNone(context["icm"])
        self.assertTrue(worker.artifact_matches(artifact, self.manifest, "M1", self.cash,
                                                self.cash["targets"][0]))
        self.assertLess(len(canonical_json(artifact)), worker.MAX_BODY_BYTES)

    def test_icm_artifact_carries_payouts_and_every_stack(self):
        artifact = harvest(self.manifest, "M2", 1)
        icm = artifact["serving_context"]["icm"]
        self.assertEqual(icm["payouts"], [50, 30, 20])
        self.assertEqual(icm["field_stacks_chips"], [1000, 1400, 2600])
        self.assertEqual((icm["oop_index"], icm["ip_index"], icm["root_pot_chips"]), (0, 1, 200))
        self.assertAlmostEqual(icm["payout_per_chip"], 100 / 5200)
        model = artifact["strategy_matrix_v2"]["nodes"][0]["complete_public_state"]["utility"]["icm_model"]
        self.assertEqual(icm["source_snapshot_checksum"], model["source_snapshot_checksum"])
        quality = artifact["serving_context"]["solve_quality"]
        self.assertEqual(quality["unit"], "icm_payout_normalized_chips")
        self.assertIs(quality["target_enforced_at_solve"], False)
        self.assertTrue(worker.artifact_matches(artifact, self.manifest, "M2", self.icm,
                                                self.icm["targets"][0]))

    def test_quality_is_measured_once_per_scenario_and_never_assumed(self):
        pio, cache = FakePio(), {}
        harvest(self.manifest, "M1", 0, pio, cache)
        harvest(self.manifest, "M1", 0, pio, cache)
        self.assertEqual(pio.commands.count("calc_results"), 1)
        with self.assertRaisesRegex(worker.PioError, "above the approved accuracy"):
            harvest(self.manifest, "M1", 0, FakePio(exploitable="5"))
        node = worker.harvest_node(
            FakePio(), self.cash, self.cash["targets"][0], manifest_checksum=self.manifest.checksum,
            source_combo_order_checksum=self.manifest.raw["source_combo_order_checksum"],
            range_bundle_checksum=self.manifest.raw["range_bundle_checksum"],
            policy_export_schema="smarter-poker.pio-policy.v4", icm_model=None,
            icm_model_checksum=self.manifest.raw["icm_model_checksum"])
        with self.assertRaisesRegex(ContractError, "achieved solve quality"):
            worker.make_artifact(self.manifest, "M1", self.cash, self.cash["targets"][0], node)

    def test_a_checkpoint_with_a_foreign_or_unmeasured_context_is_refused(self):
        artifact = harvest(self.manifest, "M1", 0)
        target = self.cash["targets"][0]

        def refused(edit) -> bool:
            changed = copy.deepcopy(artifact)
            edit(changed)
            return not worker.artifact_matches(changed, self.manifest, "M1", self.cash, target)
        self.assertTrue(refused(lambda a: a.pop("serving_context")))
        self.assertTrue(refused(lambda a: a["serving_context"]["root_ranges"]["OOP"]["weights"].__setitem__(1, 0.25)))
        self.assertTrue(refused(lambda a: a["serving_context"]["preflop"]["actions"].pop()))
        self.assertTrue(refused(lambda a: a["serving_context"].update(solve_quality=None)))
        self.assertTrue(refused(lambda a: a["serving_context"]["solve_quality"].update(exploitability=5.0)))
        self.assertTrue(refused(lambda a: a["serving_context"]["solve_quality"].update(
            accuracy_target_fraction_of_root_pot=0.5)))
        self.assertTrue(refused(lambda a: a["serving_context"].update(manifest_checksum="f" * 64)))
        self.assertTrue(refused(lambda a: a["serving_context"].update(icm={"model_id": "x"})))


class BackfillTests(unittest.TestCase):
    """Rows ingested before the context existed are rebuilt from their pinned inputs."""

    def test_records_address_the_exact_rows_and_never_invent_a_measurement(self):
        import backfill_serving_context as backfill
        with tempfile.TemporaryDirectory() as temporary:
            manifest = load(Path(temporary), serving=False)
            records = list(backfill.backfill_records(manifest))
            self.assertEqual(len(records), 2)
            cash, icm = records
            # The id is the one the worker gave the row it ingested.
            self.assertEqual(cash["source_row_id"], harvest(manifest, "M1", 0)["id"])
            self.assertEqual(cash["scenario_hash"], harvest(manifest, "M1", 0)["scenario_hash"])
            self.assertEqual(icm["machine_id"], "M2")
            context = cash["serving_context"]
            self.assertIsNone(context["preflop"])
            self.assertEqual(context["root_ranges"]["IP"]["weights"][0], 0.5)
            self.assertIsNone(context["solve_quality"]["exploitability"])
            self.assertIs(context["solve_quality"]["exploitability_recorded"], False)
            self.assertEqual(context["solve_quality"]["accuracy_target_fraction_of_root_pot"], 0.005)
            self.assertEqual(icm["serving_context"]["icm"]["payouts"], [50, 30, 20])
            # A reviewed line is replayed against the solved pot like any other.
            scenario_id = manifest.raw["scenarios"][0]["scenario_id"]
            lined = list(backfill.backfill_records(manifest, {scenario_id: LIMPED_BLIND_BATTLE}))
            self.assertEqual(lined[0]["serving_context"]["preflop"]["flop_pot_bb"], 2)
            self.assertIsNone(lined[1]["serving_context"]["preflop"])
            wrong = copy.deepcopy(LIMPED_BLIND_BATTLE)
            wrong["dead_ante_bb"] = 1
            with self.assertRaisesRegex(ContractError, "solved for"):
                list(backfill.backfill_records(manifest, {scenario_id: wrong}))
            with self.assertRaisesRegex(ContractError, "does not have"):
                list(backfill.backfill_records(manifest, {"no.such.scenario": LIMPED_BLIND_BATTLE}))
            # A backfilled context is not a worker measurement and never passes as one.
            scenario = manifest.raw["scenarios"][0]
            self.assertFalse(worker.solve_quality_is_valid(context["solve_quality"], scenario))


def emit_artifacts() -> None:
    with tempfile.TemporaryDirectory() as temporary:
        manifest = load(Path(temporary))
        print(json.dumps({
            "provenance": manifest.provenance,
            "cash": harvest(manifest, "M1", 0),
            "icm": harvest(manifest, "M2", 1),
        }))


if __name__ == "__main__":
    if sys.argv[1:] == ["--emit-artifacts"]:
        emit_artifacts()
    else:
        unittest.main()
