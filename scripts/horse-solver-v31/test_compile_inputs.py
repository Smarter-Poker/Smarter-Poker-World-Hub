import json
import base64
import copy
import sys
import argparse
import subprocess
from unittest import mock
from pathlib import Path
import tempfile
import unittest

from compile_inputs import (ContractError, RECIPE_CONTRACT, SNAPSHOT_CONTRACT,
                            RECORDED_RECIPE_CONTRACT, compile_model, compile_recipe, encoded, exact_icm, range_weight_text, sha)
from contract import (canonical_hand_order_tokens, _icm_models, validate_recorded_table_source,
                      load_manifest, input_bundle_id, pipeline_bundle_checksum, REQUIRED_PIPELINE_FILES)


def recorded_recipe_fixture(root, kind="chip", *, size=5, opener="BTN", caller="BB"):
    """Synthetic authored inputs only: no admission, solver run or question approval.

    The five-seat case is the requested 2.25 BB open + call + 0.5 SB + 1 BBA.
    Its 22.25/23.25 BB starts leave 20 BB behind for both solver actors.
    """
    from test_pipeline import base_scenario
    from contract import RECORDED_PREFLOP_ORDER
    from pio_upi import target_context
    bb, effective, opened = 4, 80, 9
    order = RECORDED_PREFLOP_ORDER[size]
    family = "cash" if kind == "cash" else "tourney_ev" if kind == "chip" else "tourney_icm"
    ante = 0 if family == "cash" else bb
    postflop = ["BB", "SB"] if size == 2 else [p for p in ("SB", "BB", "UTG", "MP", "HJ", "CO", "BTN") if p in order]
    positions = sorted([opener, caller], key=postflop.index)
    spent = {p: (opened if p in positions else bb // 2 if p == "SB" else bb if p == "BB" else 0) + (ante if p == "BB" else 0) for p in order}
    behind = {p: 100 + index * 20 for index, p in enumerate(order)}
    behind.update({p: effective for p in positions})
    if spent[positions[0]] == spent[positions[1]]:
        behind[positions[1]] += bb
    model_id = "fixture.recorded.bubble"
    if kind == "trusted_icm":
        # These raw bytes match the existing trusted snapshot. The new table
        # is explicitly a test input, never an amendment to its old solve.
        bb, effective, opened, ante, size = 10, 400, 20, 10, 6
        order = RECORDED_PREFLOP_ORDER[size]
        positions, opener, caller = ["BB", "BTN"], "BTN", "BB"
        behind = {"BB": 400, "BTN": 400, "SB": 550, "UTG": 330, "HJ": 690, "CO": 260}
        spent = {p: (opened if p in positions else bb // 2 if p == "SB" else 0) + (ante if p == "BB" else 0) for p in order}
        model_id = "authored.r3.final_table.srp"
    pot = sum(spent.values())
    scenario = {**base_scenario(), "scenario_id": f"fixture.recorded.{kind}.{size}.{opener}.{caller}",
                "game_family": family, "objective": "cash_ev" if kind == "cash" else "chip_ev" if kind == "chip" else "icm",
                "utility_context": "cash_ev" if kind == "cash" else "chip_ev" if kind == "chip" else "final_table" if kind == "trusted_icm" else "bubble",
                "table_size": size, "pot_type": "srp", "oop_position": positions[0], "ip_position": positions[1],
                "depth_bucket": effective // bb, "chips_per_bb": bb, "pot_chips": pot,
                "effective_stack_chips": effective, "preflop_aggressor_solver_player": positions.index(opener),
                "rake": None if family == "tourney_icm" else [0, 0], "icm_model_id": model_id if family == "tourney_icm" else None,
                "tree_lines": [[0, 0], [0, 10], [0, 20], [0, effective]],
                "table_start": {"schema": "smarter-poker.pio-table-start.v1", "chips_per_bb": bb,
                    "big_blind_ante_chips": ante, "seats": [{"position": p, "starting_chips": behind[p] + spent[p]} for p in order]},
                "preflop_line": {"pot_type": "srp", "opener": opener, "open_chips": opened, "caller": caller, "ante_chips": ante},
                "icm_source_snapshot": None}
    target = {**scenario["targets"][0], "target_id": f"fixture.recorded.{kind}.{size}.{opener}.{caller}.flop", "node": "r:0:c",
              "node_role": "cbet", "expected_children": ["c", "b10", "b20", f"b{effective}"]}
    if positions.index(opener) == 0:
        target["node"] = "r:0"
        scenario["tree_lines"] = [[0], [10], [20], [effective]]
    scenario["targets"] = [target]
    # Derive the documented role from the genuine existing node-line owner.
    target["node_role"] = target_context(scenario, target)["node_role"]
    order_bytes = " ".join(canonical_hand_order_tokens()).encode()
    (root / "order.txt").write_bytes(order_bytes)
    ranges = []
    for side, live_index in (("oop", 90), ("ip", 0)):
        raw = (" ".join("1" if i == live_index else "0" for i in range(1326)) + "\n").encode()
        (root / f"{side}.txt").write_bytes(raw)
        scenario[f"{side}_range_path"] = f"ranges/{side}.txt"
        scenario[f"{side}_range_checksum"] = sha(raw)
        ranges.append({"id": side, "path": f"{side}.txt", "checksum": sha(raw), "order_path": "order.txt", "order_checksum": sha(order_bytes),
                       "provenance": {"origin": "authored_reviewed", "source_reference": "unit-fixture:not-a-production-solve",
                         "game_family": family, "table_size": size, "depth_bucket": effective // bb, "pot_type": "srp",
                         "player_position": positions[0 if side == "oop" else 1], "action_line": f"{opener} raise {opened}; {caller} call; BB ante {ante}", "reviewed_by": "hermetic-test-only"}})
    models = []
    if family == "tourney_icm":
        field_order = [*positions, *[p for p in order if p not in positions]]
        if kind == "trusted_icm":
            field_order = ["BB", "BTN", "SB", "UTG", "HJ", "CO"]
        snapshot = {"contract": SNAPSHOT_CONTRACT, "utility_unit": "payout", "field_stacks_chips": [behind[p] for p in field_order],
                    "payouts": [48, 29, 15, 8] if kind == "trusted_icm" else [43.12, 24.76, 17.9, 14.22],
                    "oop_index": 0, "ip_index": 1, "root_pot_chips": pot}
        raw = (json.dumps(snapshot, sort_keys=True, indent=2) + "\n").encode() if kind == "trusted_icm" else encoded(snapshot)
        (root / "snapshot.json").write_bytes(raw)
        scenario["icm_source_snapshot"] = {"base64": base64.b64encode(raw).decode(), "checksum": sha(raw)}
        for seat in scenario["table_start"]["seats"]:
            seat["icm_field_index"] = field_order.index(seat["position"])
        models.append({"model_id": model_id, "snapshot_path": "snapshot.json", "snapshot_checksum": sha(raw)})
    holdout = copy.deepcopy(scenario)
    holdout["scenario_id"] += ".holdout"
    holdout["flop_board"] = "Kd9s6c"
    holdout["targets"][0].update({"target_id": target["target_id"] + ".holdout", "machine_id": "M2", "board": "Kd9s6c"})
    recipe = {"contract": RECORDED_RECIPE_CONTRACT, "ranges": ranges, "models": models, "scenarios": [scenario, holdout]}
    path = root / "recipe.json"
    path.write_bytes(encoded(recipe))
    return path, recipe


def recorded_manifest_fixture(compiled):
    """A fully validated local fixture manifest; no published binary is claimed."""
    import prepare_bundle
    from test_pipeline import base_scenario
    pipeline_root = Path(__file__).resolve().parents[2]
    manifest = json.loads((Path(__file__).parent / "manifest.disabled.example.json").read_bytes())
    scenarios = json.loads((compiled / "inputs/recorded-scenarios.json").read_bytes())["scenarios"]
    first = scenarios[0]
    self_test = first
    if first["objective"] == "icm":
        self_test = {**base_scenario(), "scenario_id": "fixture.analytic.self-test", "purpose": "self_test",
                     "oop_range_path": first["oop_range_path"], "oop_range_checksum": first["oop_range_checksum"],
                     "ip_range_path": first["ip_range_path"], "ip_range_checksum": first["ip_range_checksum"]}
        self_test["targets"][0]["target_id"] = "fixture.analytic.self-test.root"
        scenarios.append(self_test)
    pipeline_files = [{"path": path, "checksum": sha((pipeline_root / path).read_bytes())} for path in sorted(REQUIRED_PIPELINE_FILES)]
    (compiled / "inputs/combo-order.txt").write_bytes((compiled.parent / "order.txt").read_bytes())
    manifest.update({"enabled": True, "dataset_key": "fixture.recorded-source.only", "manifest_version": "synthetic-source-contract-only",
                     "policy_export_schema": "smarter-poker.pio-policy.v4",
                     "pipeline_commit": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=pipeline_root, text=True).strip(),
                     "pipeline_files": pipeline_files, "pipeline_bundle_checksum": pipeline_bundle_checksum(pipeline_root, pipeline_files),
                     "solver_version": "synthetic-transcript-no-native-solver", "solver_binary_checksum": sha(b"unit fixture: no licensed binary"),
                     "input_bundle_id": prepare_bundle.PLACEHOLDER_BUNDLE_ID, "input_bundle_checksum": prepare_bundle.ZERO_CHECKSUM,
                     "scenarios": scenarios})
    for key in ("range_bundle", "icm_model", "source_combo_order"):
        manifest[f"{key}_checksum"] = sha((compiled / manifest[f"{key}_path"]).read_bytes())
    target = self_test["targets"][0]
    manifest["self_test"] = {"scenario_id": self_test["scenario_id"], "node": target["node"],
                             "solver_player": 1 if target["node"] == "r:0:c" else 0,
                             "expected_children": target["expected_children"], "weighted_policy_ev_min_bb": -10,
                             "weighted_policy_ev_max_bb": 10, "max_exploitability_pct": 0.5}
    approval = prepare_bundle.base_approval_bundle(manifest, bundle_key="fixture.recorded-source", bundle_version="1",
        approval_note="Synthetic fixture only; never submit", manifest_path="fixture-manifest.json", manifest_checksum="1" * 64)
    manifest["input_bundle_checksum"] = prepare_bundle.input_bundle_checksum(approval)
    manifest["input_bundle_id"] = input_bundle_id(manifest["input_bundle_checksum"])
    (compiled / "fixture-manifest.json").write_bytes(prepare_bundle.canonical_json(manifest))
    return load_manifest(compiled / "fixture-manifest.json", expected_checksum=sha((compiled / "fixture-manifest.json").read_bytes()), input_root=compiled, pipeline_root=pipeline_root)


def export_recorded_fixture(root, kind="chip", *, size=5):
    """Real compiler/export code, with an explicit synthetic Pio transcript."""
    from pio_upi import harvest_node
    path, recipe = recorded_recipe_fixture(root, kind, size=size)
    compile_recipe(path, root, root / "compiled")
    compiled = root / "compiled"
    scenario = json.loads((compiled / "inputs/recorded-scenarios.json").read_bytes())["scenarios"][0]
    model_file = compiled / "inputs/icm-model.json"
    manifest = recorded_manifest_fixture(compiled)
    models = manifest.icm_models
    children = scenario["targets"][0]["expected_children"]
    scalar = lambda number, rest="0": " ".join([str(number)] + [rest] * 1325)
    def transcript(command):
        if command == "show_children r:0:c":
            return "\n".join(f"child {i}: r:0:c:{action}" for i, action in enumerate(children))
        if command == "show_strategy r:0:c":
            return "\n".join(scalar(value) for value in (0.1, 0.2, 0.6, 0.1))
        if command.startswith("show_range "):
            side = command.split()[1].lower()
            return (compiled / f"ranges/{side}.txt").read_text()
        if command.startswith("calc_ev IP r:0:c"):
            action = command.removeprefix("calc_ev IP r:0:c").lstrip(":")
            value = 2.3 if not action else dict(zip(children, (1, 2, 3, 0)))[action]
            return scalar(value, "nan") + "\n" + scalar(1)
        raise AssertionError(f"unexpected synthetic transcript command: {command}")
    node = harvest_node(transcript, scenario, scenario["targets"][0], manifest_checksum=manifest.checksum,
                        source_combo_order_checksum=sha((root / "order.txt").read_bytes()),
                        range_bundle_checksum=sha((compiled / "ranges/range-bundle.json").read_bytes()),
                        policy_export_schema="smarter-poker.pio-policy.v4",
                        icm_model=models.get(scenario["icm_model_id"]), icm_model_checksum=sha(model_file.read_bytes()))
    return {"fixture_only": True, "licensed_solve": False, "approved": False, "scenario": scenario,
            "node": node, "icm_model": {key: value for key, value in models.get(scenario["icm_model_id"], {}).items() if key != "points"},
            "recipe_checksum": sha(encoded(recipe)), "manifest": manifest.raw, "manifest_checksum": manifest.checksum,
            "producer_revision": manifest.raw["pipeline_commit"], "producer_files": manifest.raw["pipeline_files"]}


class InputCompilerTests(unittest.TestCase):
    def test_exact_icm_matches_independent_three_player_finish_enumeration(self):
        # Player 0 wins first 1/6, second 1/3*(1/4)+1/2*(1/3)=1/4.
        self.assertAlmostEqual(exact_icm([1, 2, 3], [80, 20], 0), 80 / 6 + 20 / 4)
        self.assertEqual(exact_icm([0, 2, 3], [80, 20], 0), 0)
        self.assertEqual(exact_icm([0, 2, 3], [80, 12, 8], 0), 8)
        self.assertAlmostEqual(sum(exact_icm([0, 2, 3], [80, 12, 8], hero) for hero in range(3)), 100)
        self.assertAlmostEqual(sum(exact_icm([1, 2, 3], [80, 20], hero) for hero in range(3)), 100)

    def test_root_pot_added_once_and_reachable_endpoint_evaluated(self):
        snapshot = {"contract": SNAPSHOT_CONTRACT, "utility_unit": "payout",
                    "field_stacks_chips": [2, 3, 4], "payouts": [80, 20],
                    "oop_index": 0, "ip_index": 1, "root_pot_chips": 1}
        model = compile_model("test", snapshot, "sources/test.json", "a" * 64)
        oop = [point for point in model["points"] if point["player"] == "OOP"]
        self.assertEqual([point["stack_chips"] for point in oop], list(range(6)))
        self.assertAlmostEqual(oop[-1]["utility"], exact_icm([5, 1, 4], [80, 20], 0))
        self.assertEqual(oop[0]["utility"], 0)

    def test_invalid_payout_and_field_inputs_refused(self):
        base = {"contract": SNAPSHOT_CONTRACT, "utility_unit": "payout",
                "field_stacks_chips": [2, 3], "payouts": [80, 20],
                "oop_index": 0, "ip_index": 1, "root_pot_chips": 1}
        for change in ({"payouts": [20, 80]}, {"field_stacks_chips": [1] * 11},
                       {"ip_index": 0}, {"root_pot_chips": -1}, {"utility_unit": "bb"}):
            with self.subTest(change=change), self.assertRaises(ContractError):
                compile_model("test", {**base, **change}, "source.json", "a" * 64)

    def test_remapping_hash_preservation_determinism_and_write_once(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            order = list(reversed(canonical_hand_order_tokens()))
            order_bytes = " ".join(order).encode()
            range_bytes = ("1 " + "0 " * 1325).encode()
            (root / "order.txt").write_bytes(order_bytes)
            (root / "range.txt").write_bytes(range_bytes)
            provenance = {"origin": "authored_reviewed", "source_reference": "fixture:explicit-spot",
                          "game_family": "cash", "table_size": 2, "depth_bucket": 10,
                          "pot_type": "srp", "player_position": "SB", "action_line": "SB raise BB call",
                          "reviewed_by": "unit-test"}
            recipe = {"contract": RECIPE_CONTRACT, "ranges": [{"id": "range", "path": "range.txt",
                      "checksum": sha(range_bytes), "order_path": "order.txt", "order_checksum": sha(order_bytes),
                      "provenance": provenance}], "models": []}
            recipe_path = root / "recipe.json"
            recipe_path.write_bytes(encoded(recipe))
            first = compile_recipe(recipe_path, root, root / "one")
            second = compile_recipe(recipe_path, root, root / "two")
            self.assertEqual(first, second)
            weights = (root / "one/ranges/range.txt").read_text().split()
            self.assertEqual(weights[-1], "1")
            self.assertTrue(all(value == "0" for value in weights[:-1]))
            self.assertEqual((root / "one/sources/ranges/range.source").read_bytes(), range_bytes)
            with self.assertRaises(FileExistsError):
                compile_recipe(recipe_path, root, root / "one")
            recipe["ranges"][0]["provenance"]["depth_bucket"] = 100
            recipe_path.write_bytes(encoded(recipe))
            with self.assertRaises(ContractError):
                compile_recipe(recipe_path, root, root / "three")
            self.assertFalse((root / "three").exists())
            recipe["ranges"][0]["provenance"]["depth_bucket"] = 10
            recipe["ranges"][0]["checksum"] = "0" * 64
            recipe_path.write_bytes(encoded(recipe))
            with self.assertRaises(ContractError):
                compile_recipe(recipe_path, root, root / "four")

    def test_range_weights_are_written_exactly_on_the_public215_grid(self):
        for value, text in [(0.0601, "0.0601"), (0.1227, "0.1227"), (1.0, "1"), (0.0, "0"), (0.5, "0.5"),
                            (0.0057, "0.0057"), (0.123456789012, "0.123456789012")]:
            self.assertEqual(range_weight_text(value), text)
        for bad in (1e-13, 0.1234567890123, 1.5, -0.25):
            with self.assertRaises(ContractError):
                range_weight_text(bad)
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            order_bytes = " ".join(canonical_hand_order_tokens()).encode()
            range_bytes = ("0.0601 0.0057 0.1227 " + "0 " * 1323).encode()
            (root / "order.txt").write_bytes(order_bytes)
            (root / "range.txt").write_bytes(range_bytes)
            provenance = {"origin": "authored_reviewed", "source_reference": "fixture:4-decimal-measured-weights",
                          "game_family": "cash", "table_size": 6, "depth_bucket": 80, "pot_type": "srp",
                          "player_position": "BB", "action_line": "BTN raise BB call", "reviewed_by": "unit-test"}
            recipe = {"contract": RECIPE_CONTRACT, "ranges": [{"id": "range", "path": "range.txt",
                      "checksum": sha(range_bytes), "order_path": "order.txt", "order_checksum": sha(order_bytes),
                      "provenance": provenance}], "models": []}
            (root / "recipe.json").write_bytes(encoded(recipe))
            compile_recipe(root / "recipe.json", root, root / "out")
            self.assertEqual((root / "out/ranges/range.txt").read_text().split()[:4], ["0.0601", "0.0057", "0.1227", "0"])


def fixture_recipe(root, depth_bucket):
    """One deterministic range recipe (fixed bytes, so the compiled receipt is a fixed digest)."""
    order = list(reversed(canonical_hand_order_tokens()))
    order_bytes = " ".join(order).encode()
    range_bytes = ("1 " + "0.25 " * 1325).encode()
    (root / "order.txt").write_bytes(order_bytes)
    (root / "range.txt").write_bytes(range_bytes)
    provenance = {"origin": "authored_reviewed", "source_reference": "fixture:contract-v3-depth",
                  "game_family": "cash", "table_size": 6, "depth_bucket": depth_bucket,
                  "pot_type": "srp", "player_position": "BB", "action_line": "BTN raise BB call",
                  "reviewed_by": "unit-test"}
    recipe = {"contract": RECIPE_CONTRACT, "ranges": [{"id": "range", "path": "range.txt",
              "checksum": sha(range_bytes), "order_path": "order.txt", "order_checksum": sha(order_bytes),
              "provenance": provenance}], "models": []}
    (root / "recipe.json").write_bytes(encoded(recipe))
    return root / "recipe.json"


# The v2 compile of fixture_recipe(depth 150), measured on origin/main 3085ffb50e
# before cell contract v3 reached the compiler (receipt bytes, then the file).
V2_RECEIPT_CHECKSUM_ON_MAIN = "eac71c90856f9139e14883fd6ef227e9d3b88e746aacca4b7d7ef164affd554e"


class CellContractV3RangeDepthTests(unittest.TestCase):
    """Cell contract v3 (dormant): 200 bb range provenance only when explicitly requested."""

    def test_default_v2_compile_is_byte_identical_to_main(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            recipe = fixture_recipe(root, 150)
            result = compile_recipe(recipe, root, root / "out")
            receipt = (root / "out/derivation-receipt.json").read_bytes()
            self.assertEqual(sha(receipt), V2_RECEIPT_CHECKSUM_ON_MAIN)
            self.assertEqual(result["receipt_checksum"], V2_RECEIPT_CHECKSUM_ON_MAIN)
            self.assertNotIn("cell_contract", json.loads(receipt))

    def test_depth_200_is_refused_unless_v3_is_requested(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            recipe = fixture_recipe(root, 200)
            with self.assertRaises(ContractError):
                compile_recipe(recipe, root, root / "v2")
            self.assertFalse((root / "v2").exists())
            for depth in (150, 200):  # an unknown request is refused even for a depth v2 admits
                recipe = fixture_recipe(root, depth)
                for bad in ("v2", "v4", "V3", True, ""):
                    with self.subTest(depth=depth, cell_contract=bad), self.assertRaises(ContractError):
                        compile_recipe(recipe, root, root / "bad", cell_contract=bad)
                self.assertFalse((root / "bad").exists())
            compile_recipe(recipe, root, root / "v3", cell_contract="v3")
            receipt = json.loads((root / "v3/derivation-receipt.json").read_bytes())
            self.assertEqual(receipt["cell_contract"], "v3")
            self.assertEqual(receipt["derivations"][0]["provenance"]["depth_bucket"], 200)
            self.assertIs(receipt["approved"], False)

    def test_v3_keeps_every_v2_depth_and_still_refuses_unknown_depths(self):
        from compile_inputs import DEPTH_BUCKETS_V2, DEPTH_BUCKETS_V3
        from pio_upi import V3_DEPTH_BUCKETS
        # the same depth sets the scenario validator and the registration guard use
        self.assertEqual(set(DEPTH_BUCKETS_V3), set(V3_DEPTH_BUCKETS))
        self.assertEqual(set(DEPTH_BUCKETS_V3) - set(DEPTH_BUCKETS_V2), {200})
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            for depth in (*DEPTH_BUCKETS_V2, 200):
                compile_recipe(fixture_recipe(root, depth), root, root / f"ok{depth}", cell_contract="v3")
            for depth in (100, 173, 250, 400, 0):
                with self.subTest(depth=depth), self.assertRaises(ContractError):
                    compile_recipe(fixture_recipe(root, depth), root, root / f"no{depth}", cell_contract="v3")


class RecordedSourceCompilerTests(unittest.TestCase):
    def test_authored_five_seat_recipe_preserves_six_bb_pot_ante_and_distinct_starts(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            path, recipe = recorded_recipe_fixture(root)
            outcome = compile_recipe(path, root, root / "compiled")
            compiled = json.loads((root / "compiled/inputs/recorded-scenarios.json").read_bytes())
            self.assertEqual(compiled["scenarios"], recipe["scenarios"])
            scenario = compiled["scenarios"][0]
            self.assertEqual(scenario["pot_chips"] / scenario["chips_per_bb"], 6)
            starts = {seat["position"]: seat["starting_chips"] / 4 for seat in scenario["table_start"]["seats"]}
            self.assertEqual((starts["BTN"], starts["BB"]), (22.25, 23.25))
            self.assertEqual(len(set(starts.values())), 5)
            self.assertEqual(scenario["table_start"]["big_blind_ante_chips"], 4)
            self.assertFalse(outcome["approved"])
            self.assertEqual(outcome["recorded_scenarios"], 2)
            receipt = json.loads((root / "compiled/derivation-receipt.json").read_bytes())
            self.assertEqual(receipt["recipe_checksum"], sha(path.read_bytes()))
            self.assertIn({"path": "inputs/recorded-scenarios.json", "checksum": sha((root / "compiled/inputs/recorded-scenarios.json").read_bytes())}, receipt["files"])

    def test_every_supported_table_size_and_folded_blind_contribution_is_replayed(self):
        with tempfile.TemporaryDirectory() as temp:
            for size in range(2, 8):
                for kind in ("cash", "chip"):
                    root = Path(temp) / f"{size}-{kind}"
                    root.mkdir()
                    path, recipe = recorded_recipe_fixture(root, kind, size=size, opener="SB" if size == 2 else "BTN")
                    compile_recipe(path, root, root / "compiled")
                    self.assertIsNotNone(validate_recorded_table_source(recipe["scenarios"][0]))
            root = Path(temp) / "folded-bb"
            root.mkdir()
            path, recipe = recorded_recipe_fixture(root, opener="CO", caller="BTN")
            compile_recipe(path, root, root / "compiled")
            scenario = recipe["scenarios"][0]
            self.assertEqual(scenario["pot_chips"], 2 * 9 + 2 + 4 + 4)

    def test_partial_unversioned_unknown_or_unsupported_recorded_recipes_are_refused(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            path, recipe = recorded_recipe_fixture(root)
            variants = []
            for field in ("table_start", "preflop_line", "icm_source_snapshot"):
                value = copy.deepcopy(recipe)
                del value["scenarios"][0][field]
                variants.append(value)
            for value in (RECIPE_CONTRACT, "smarter-poker.horse-solver-v31-input-recipe.v3"):
                variants.append({**recipe, "contract": value})
            for change in ({"table_size": 8}, {"pot_type": "3bet"}, {"range_construction": "forced"}, {"range_construction": "subgame"}, {"pot_chips": 20}):
                value = copy.deepcopy(recipe)
                value["scenarios"][0].update(change)
                variants.append(value)
            for index, value in enumerate(variants):
                with self.subTest(index=index):
                    path.write_bytes(encoded(value))
                    with self.assertRaises(ContractError):
                        compile_recipe(path, root, root / f"bad{index}")
                    self.assertFalse((root / f"bad{index}").exists())

    def test_bad_seat_ante_raise_and_range_evidence_is_refused_before_writing(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            path, recipe = recorded_recipe_fixture(root)
            mutations = [
                lambda s: s["table_start"]["seats"].pop(),
                lambda s: s["table_start"]["seats"][0].update(position="BB"),
                lambda s: s["table_start"]["seats"][0].update(starting_chips=120),
                lambda s: s["table_start"]["seats"][0].update(starting_chips=True),
                lambda s: s["table_start"]["seats"][0].update(starting_chips=10 ** 16),
                lambda s: s["table_start"]["seats"][3].update(starting_chips=2),
                lambda s: s["table_start"].update(big_blind_ante_chips=0),
                lambda s: s["preflop_line"].update(ante_chips=0),
                lambda s: s["preflop_line"].update(open_chips=7),
                lambda s: s["preflop_line"].update(opener="BB", caller="BTN"),
                lambda s: s.update(preflop_aggressor_solver_player=True),
                lambda s: s.update(oop_range_checksum="a" * 64),
                lambda s: s["table_start"].update(guessed=True),
                lambda s: s.update(icm_source_snapshot={}),
            ]
            for index, mutate in enumerate(mutations):
                with self.subTest(index=index):
                    value = copy.deepcopy(recipe)
                    mutate(value["scenarios"][0])
                    path.write_bytes(encoded(value))
                    with self.assertRaises(ContractError):
                        compile_recipe(path, root, root / f"bad{index}")
                    self.assertFalse((root / f"bad{index}").exists())

    def test_full_frozen_icm_snapshot_survives_compilation_and_reconciles_every_seat(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            result = export_recorded_fixture(root, "icm")
            scenario, node = result["scenario"], result["node"]
            self.assertEqual(node["line_proof"]["icm_source_snapshot"], scenario["icm_source_snapshot"])
            self.assertEqual(base64.b64decode(scenario["icm_source_snapshot"]["base64"]), (root / "snapshot.json").read_bytes())
            self.assertEqual(node["complete_public_state"]["utility"]["icm_model"]["source_snapshot_checksum"], sha((root / "snapshot.json").read_bytes()))
            for mutate in (
                lambda s: s["icm_source_snapshot"].update(checksum="f" * 64),
                lambda s: s["icm_source_snapshot"].update(base64=s["icm_source_snapshot"]["base64"] + "\n"),
                lambda s: s["table_start"]["seats"][0].update(starting_chips=101),
                lambda s: s["table_start"]["seats"][0].update(icm_field_index=1),
                lambda s: s["table_start"]["seats"][0].update(icm_field_index=True),
            ):
                modified = copy.deepcopy(scenario)
                mutate(modified)
                with self.assertRaises(ContractError):
                    validate_recorded_table_source(modified, icm_model=result["icm_model"], require_icm_model=True)
            with self.assertRaises(ContractError):
                validate_recorded_table_source(scenario, require_icm_model=True)

    def test_snapshot_strict_json_units_normalization_and_unknown_fields_fail_closed(self):
        with tempfile.TemporaryDirectory() as temp:
            result = export_recorded_fixture(Path(temp), "icm")
            original = result["scenario"]
            raw = base64.b64decode(original["icm_source_snapshot"]["base64"])
            payloads = [raw.replace(b'"utility_unit":"payout"', b'"utility_unit":"payout","utility_unit":"payout"'), b"\xff", b" " * 65537]
            for change in ({"utility_unit": "bb"}, {"payouts": [0]}, {"payouts": [1, 2]}, {"root_pot_chips": 20}, {"extra": True}, {"field_stacks_chips": [80] * 5}):
                payloads.append(encoded({**json.loads(raw), **change}))
            for payload in payloads:
                scenario = copy.deepcopy(original)
                scenario["icm_source_snapshot"] = {"base64": base64.b64encode(payload).decode(), "checksum": sha(payload)}
                with self.assertRaises(ContractError):
                    validate_recorded_table_source(scenario, icm_model=result["icm_model"], require_icm_model=True)
            with self.assertRaises(ContractError):
                validate_recorded_table_source(original, icm_model={**result["icm_model"], "payout_per_chip": 1}, require_icm_model=True)

    def test_compiled_scenarios_flow_through_the_existing_manifest_preparer(self):
        import prepare_bundle
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            path, recipe = recorded_recipe_fixture(root)
            compile_recipe(path, root, root / "compiled")
            compiled = root / "compiled"
            manifest = recorded_manifest_fixture(compiled)
            draft = copy.deepcopy(manifest.raw)
            draft.update(input_bundle_id=prepare_bundle.PLACEHOLDER_BUNDLE_ID, input_bundle_checksum=prepare_bundle.ZERO_CHECKSUM, scenarios=[])
            (compiled / "draft.json").write_bytes(encoded(draft))
            args = argparse.Namespace(input_root=compiled, manifest_draft=compiled / "draft.json", manifest_output="prepared.json",
                approval_output="approval.json", bundle_key="fixture.recorded-source", bundle_version="1", approval_note="unit fixture only",
                recorded_scenarios="inputs/recorded-scenarios.json")
            # This source is intentionally uncommitted test code, not a
            # published worker binary. All data/file/manifest checks are real.
            with mock.patch.object(prepare_bundle, "verify_published_pipeline"):
                prepared = prepare_bundle.prepare(args)
            final = json.loads((compiled / "prepared.json").read_bytes())
            self.assertEqual(final["scenarios"], recipe["scenarios"])
            self.assertFalse(prepared["approved"])
            approval = json.loads((compiled / "approval.json").read_bytes())
            receipt = next(item for item in approval["files"] if item["kind"] == "scenario_manifest")
            self.assertEqual(receipt["checksum"], sha((compiled / "prepared.json").read_bytes()))
            self.assertEqual(prepared["manifest_checksum"], receipt["checksum"])
            original_document = (compiled / "inputs/recorded-scenarios.json").read_bytes()
            partial = json.loads(original_document)
            for name in ("table_start", "preflop_line", "icm_source_snapshot"):
                partial["scenarios"][0].pop(name)
            (compiled / "inputs/recorded-scenarios.json").write_bytes(encoded(partial))
            with mock.patch.object(prepare_bundle, "verify_published_pipeline"), self.assertRaisesRegex(ContractError, "cannot omit full-table"):
                prepare_bundle.prepare(args)
            (compiled / "inputs/recorded-scenarios.json").write_bytes(original_document)
            nonempty_draft = {**draft, "scenarios": recipe["scenarios"]}
            (compiled / "draft.json").write_bytes(encoded(nonempty_draft))
            with mock.patch.object(prepare_bundle, "verify_published_pipeline"), self.assertRaisesRegex(ContractError, "empty v4 manifest draft"):
                prepare_bundle.prepare(args)
            (compiled / "draft.json").write_bytes(encoded(draft))
            # A changed folded-seat input does not silently reuse the old
            # immutable manifest or its separately approved full-file receipt.
            changed = copy.deepcopy(recipe["scenarios"])
            changed[0]["table_start"]["seats"][0]["starting_chips"] += 1
            document = json.loads((compiled / "inputs/recorded-scenarios.json").read_bytes())
            document["scenarios"] = changed
            (compiled / "inputs/recorded-scenarios.json").write_bytes(encoded(document))
            with mock.patch.object(prepare_bundle, "verify_published_pipeline"), self.assertRaises(ContractError):
                prepare_bundle.prepare(args)
            args.manifest_output, args.approval_output = "changed.json", "changed-approval.json"
            with mock.patch.object(prepare_bundle, "verify_published_pipeline"):
                second = prepare_bundle.prepare(args)
            self.assertNotEqual(second["manifest_checksum"], prepared["manifest_checksum"])

    def test_full_export_and_checkpoint_bind_recorded_evidence_and_manifest_identity(self):
        from worker import complete_checkpoint_matches, artifact_matches, make_artifact
        from pio_upi import harvest_node, PioError
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            result = export_recorded_fixture(root)
            node, scenario = result["node"], result["scenario"]
            target = scenario["targets"][0]
            checksum = result["manifest"]["icm_model_checksum"]
            self.assertEqual(node["line_proof"]["schema"], "smarter-poker.pio-line-proof.v2")
            self.assertEqual(len(node["line_proof"]), 10)
            self.assertTrue(complete_checkpoint_matches(node, scenario, target, icm_model_checksum=checksum))
            changed = copy.deepcopy(scenario)
            changed["table_start"]["seats"][0]["starting_chips"] += 1
            self.assertFalse(complete_checkpoint_matches(node, changed, target, icm_model_checksum=checksum))
            legacy = {key: value for key, value in scenario.items() if key not in ("table_start", "preflop_line", "icm_source_snapshot")}
            self.assertFalse(complete_checkpoint_matches(node, legacy, target, icm_model_checksum=checksum))
            with self.assertRaises(PioError):
                harvest_node(lambda command: self.fail("v3 must refuse before reading solver"), scenario, target,
                             manifest_checksum=result["manifest_checksum"], source_combo_order_checksum="d" * 64, range_bundle_checksum="e" * 64)
            manifest = recorded_manifest_fixture(root / "compiled")
            artifact = make_artifact(manifest, "M1", scenario, target, node)
            self.assertTrue(artifact_matches(artifact, manifest, "M1", scenario, target))
            modified = copy.deepcopy(manifest.raw)
            modified["scenarios"][0]["table_start"]["seats"][0]["starting_chips"] += 1
            (root / "compiled/changed-manifest.json").write_bytes(encoded(modified))
            new_manifest = load_manifest(root / "compiled/changed-manifest.json", expected_checksum=sha(encoded(modified)),
                input_root=root / "compiled", pipeline_root=Path(__file__).resolve().parents[2])
            self.assertFalse(artifact_matches(artifact, new_manifest, "M1", modified["scenarios"][0], target))
            modified.pop("policy_export_schema")
            (root / "compiled/legacy-manifest.json").write_bytes(encoded(modified))
            with self.assertRaises(ContractError):
                load_manifest(root / "compiled/legacy-manifest.json", expected_checksum=sha(encoded(modified)),
                    input_root=root / "compiled", pipeline_root=Path(__file__).resolve().parents[2])


if __name__ == "__main__":
    if sys.argv[1:] == ["--export-recorded-fixtures"]:
        with tempfile.TemporaryDirectory() as temp:
            result = {}
            for kind in ("chip", "icm", "trusted_icm"):
                root = Path(temp) / kind
                root.mkdir()
                result[kind] = export_recorded_fixture(root, kind)
            root = Path(temp) / "chip_six"
            root.mkdir()
            result["chip_six"] = export_recorded_fixture(root, "chip", size=6)
            print(json.dumps(result, sort_keys=True, separators=(",", ":")))
    else:
        unittest.main()
