import test from "node:test";
import assert from "node:assert/strict";
import {
  passportAction,
  recognitionDay,
  isPassportVisit,
  chicagoRewardDate,
  hasPassportMigration,
} from "../src/lib/rewards/passportMember.mjs";

test("wallet reads and old wallet posts never issue passport attendance", () => {
  assert.equal(passportAction("GET", { action: "visit" }), "status");
  assert.equal(passportAction("POST", { userId: "another-user" }), "status");
  assert.equal(passportAction("POST", { action: "visit" }), "visit");
  assert.equal(passportAction("POST", { action: "claim" }), "claim");
  assert.equal(passportAction("POST", { action: "mint" }), null);
  assert.equal(passportAction("DELETE"), null);
});

test("separates qualifying Hub foregrounds from Arena, operators and wallet reads", () => {
  for (const p of [
    "/",
    "/hub",
    "/hub/training",
    "/hub/daily-rewards",
    "/hub/poker-near-me/lobby",
  ])
    assert.ok(isPassportVisit(p));
  for (const p of [
    "/auth/login",
    "/hub/club-arena",
    "/hub/club-arena/foo",
    "/hub/admin",
    "/hub/admin/tools",
    "/hub/wallet",
    "/horses",
  ])
    assert.equal(isPassportVisit(p), false);
  assert.equal(isPassportVisit("/hub/daily-rewards", true), false);
  assert.equal(isPassportVisit("/", true), false);
});

test("Chicago reward dates cross midnight during both DST offsets", () => {
  for (const [before, after, date] of [
    ["2026-07-04T04:59:59Z", "2026-07-04T05:00:00Z", "2026-07-04"],
    ["2026-12-05T05:59:59Z", "2026-12-05T06:00:00Z", "2026-12-05"],
  ]) {
    assert.notEqual(chicagoRewardDate(new Date(before)), date);
    assert.equal(chicagoRewardDate(new Date(after)), date);
  }
});

test("only the specific not-yet-installed public RPC allows legacy routing", () => {
  assert.equal(
    hasPassportMigration({
      code: "PGRST202",
      message:
        "Could not find the function public.sp_daily_rewards_v1(p_action, p_lane) in the schema cache",
    }),
    false,
  );
  for (const e of [
    { code: "42883" },
    { code: "40001" },
    { code: "PGRST202", message: "Missing other function" },
    { code: "42501" },
  ])
    assert.ok(hasPassportMigration(e));
});

test("recognition inscriptions follow the actual receipt and every later earned anniversary", () => {
  const repeat = { kind: "Engraved Recognition", firstDay: 730 };
  assert.equal(recognitionDay(repeat, 1094), 730);
  assert.equal(recognitionDay(repeat, 1095), 1095);
  assert.equal(recognitionDay(repeat, 1095, 730), 730);
  assert.equal(recognitionDay(repeat, 729), undefined);
  assert.equal(
    recognitionDay({ kind: "Engraved Recognition", firstDay: 60 }, 1095),
    60,
  );
  assert.equal(recognitionDay({ kind: "Passport Stamp" }, 1095), undefined);
});

test("mission settlement is documented once and excluded from browser claims", async () => {
  const { getReward, listRewards } = await import("../src/config/diamondRewards.js");
  assert.equal(listRewards().filter((r) => r.key === "daily_v1_mission").length, 1);
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../src/config/diamondRewards.js", import.meta.url), "utf8");
  assert.equal([...source.matchAll(/^  daily_v1_mission: \{/gm)].length, 1);
  const mission = getReward("daily_v1_mission");
  assert.equal(mission.diamonds, 4);
  assert.equal(mission.maxPerDay, 1);
  assert.equal(mission.countsTowardDailyCap, true);
  assert.equal(mission.lifetime, false);
  assert.equal(mission.serverOnly, true);
  assert.equal(mission.category, "challenge");
  assert.equal(getReward("daily_login").label, "Legacy Daily Login");
});
