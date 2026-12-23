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
  // The catalog row carries the free member's amount; the reward terms decide what is paid.
  assert.equal(mission.diamonds, 5);
  assert.equal(mission.maxDiamonds, 10);
  assert.equal(mission.maxPerDay, 1);
  assert.equal(mission.countsTowardDailyCap, true);
  assert.equal(mission.lifetime, false);
  assert.equal(mission.serverOnly, true);
  assert.equal(mission.category, "challenge");
  assert.equal(getReward("daily_login").label, "Legacy Daily Login");
});

// Daily Member Rewards terms, version 2 (owner-approved 2026-12-22; Club Arena migration
// 20261223045500 writes them to smarter_private.daily_v1_reward_terms).
test("the reward list describes the approved check-in ladder, VIP double and member limits", async () => {
  const { getReward, DAILY_REWARD_TERMS, DAILY_CAP } = await import(
    "../src/config/diamondRewards.js"
  );
  assert.deepEqual(DAILY_REWARD_TERMS, {
    version: 2,
    checkIn: { free: [5, 5, 10, 10, 15, 15, 40], vip: [10, 10, 20, 20, 30, 30, 80] },
    mission: { free: 5, vip: 10 },
    dailyLimit: { free: 60, vip: 120 },
    window30Limit: { free: 600, vip: 1200 },
  });
  assert.deepEqual(
    DAILY_REWARD_TERMS.checkIn.vip,
    DAILY_REWARD_TERMS.checkIn.free.map((n) => n * 2),
  );
  const checkIn = getReward("daily_v1_checkin");
  assert.deepEqual(checkIn.scaling.ladder, DAILY_REWARD_TERMS.checkIn.free);
  assert.deepEqual(checkIn.scaling.vipLadder, DAILY_REWARD_TERMS.checkIn.vip);
  assert.equal(checkIn.diamonds, DAILY_REWARD_TERMS.checkIn.free[0]);
  assert.equal(checkIn.maxDiamonds, Math.max(...DAILY_REWARD_TERMS.checkIn.vip));
  assert.equal(checkIn.maxPerDay, 1);
  assert.equal(checkIn.countsTowardDailyCap, true);
  assert.equal(checkIn.serverOnly, true);
  assert.equal(checkIn.category, "daily");
  const mission = getReward("daily_v1_mission");
  assert.equal(mission.diamonds, DAILY_REWARD_TERMS.mission.free);
  assert.equal(mission.maxDiamonds, DAILY_REWARD_TERMS.mission.vip);
  // A full day of the programme fits inside the issuer's platform allowance for each tier.
  for (const tier of ["free", "vip"]) {
    const best = Math.max(...DAILY_REWARD_TERMS.checkIn[tier]) + DAILY_REWARD_TERMS.mission[tier];
    assert.ok(best <= DAILY_REWARD_TERMS.dailyLimit[tier]);
    assert.ok(DAILY_REWARD_TERMS.dailyLimit[tier] <= DAILY_CAP[tier]);
  }
  for (const text of [checkIn.description, mission.description])
    assert.doesNotMatch(text, /\b4 Diamonds\b|12 In 7 Days|48 In 30 Days/);
});

test("the Passport line shows the server's numbers and none of its own", async () => {
  const { checkInLine, diamondsCopy } = await import(
    "../src/lib/rewards/passportMember.mjs"
  );
  const terms = {
    version: 2, vip: false, streakDay: 7, ladder: [5, 5, 10, 10, 15, 15, 40], mission: 5,
    dailyLimit: 60, window7Limit: null, window30Limit: 600, remainingToday: 60, offer: 40, checkIn: null,
  };
  assert.equal(checkInLine({ terms }), "Day 7 Of 7 · Check-In Pays 40 Diamonds");
  assert.equal(
    checkInLine({ terms: { ...terms, vip: true, streakDay: 4, offer: 20, ladder: [10, 10, 20, 20, 30, 30, 80] } }),
    "Day 4 Of 7 · Check-In Pays 20 Diamonds",
  );
  assert.equal(
    checkInLine({ terms: { ...terms, offer: 0, checkIn: { lane: "arena", diamonds: 40, fundingReason: "funded" } } }),
    "Check-In Diamonds Recorded · 40 Diamonds",
  );
  assert.equal(
    checkInLine({ terms: { ...terms, offer: 0, checkIn: { lane: "hub", diamonds: 0, fundingReason: "rolling_cap" } } }),
    "Check-In Saved · Diamond Limit Reached",
  );
  assert.equal(
    checkInLine({ terms: { ...terms, offer: 0, checkIn: { lane: "hub", diamonds: 0, fundingReason: "issuer_unavailable" } } }),
    "Check-In Saved · Diamond Payout Pending",
  );
  assert.equal(checkInLine({ terms: { ...terms, offer: 0 } }), "Day 7 Of 7 · Diamond Limit Reached");
  // The opening terms pay nothing for a check-in, and a database without terms says nothing.
  assert.equal(checkInLine({ terms: { ...terms, version: 1, ladder: [0, 0, 0, 0, 0, 0, 0], offer: 0 } }), "");
  assert.equal(checkInLine({ program: "daily_v1" }), "");
  assert.equal(checkInLine(null), "");
  assert.equal(diamondsCopy(1), "1 Diamond");
  assert.equal(diamondsCopy(1200), "1,200 Diamonds");
  const { readFile } = await import("node:fs/promises");
  for (const file of [
    "../pages/hub/daily-rewards/index.js",
    "../pages/hub/daily-rewards/collection.js",
    "../src/components/rewards/PassportVisit.jsx",
    "../src/lib/rewards/passportMember.mjs",
  ]) {
    const source = await readFile(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(source, /\b\d+ Diamonds?\b|Of \d+ Left/, file);
  }
  const art = await readFile(new URL("../public/rewards/daily-v2/catalog.json", import.meta.url), "utf8");
  assert.doesNotMatch(art, /4 Diamonds|4 \/ 12 \/ 48/);
});
