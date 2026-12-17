/**
 * LAW (calculator audit, batch F2): the Home Game Tournament Director, the Home
 * Game Chip Set Calculator and the Action Clock each compute their numbers in
 * one module under src/lib/poker/tools/, and every surface imports it.
 *
 * What the audit found on 2026-12-17 (/tmp/audit/F.md at the time):
 *   - home-game-director paid three places to a two-player field, and rounded
 *     each place on its own so 69 of 195 tested pools were paid out $1 wrong
 *     (3 players x $15 = $45 pool paid 23 + 14 + 9 = $46). A shared freezeout
 *     link (rebuys=0) reopened as 3 rebuys. The share card used different
 *     defaults from the page ($900 against $800 for the same link).
 *   - home-game-kit showed a "$50" tube that added up to $40, a Markdown table
 *     with different tubes from the page (one needing 208 of 200 red chips), a
 *     "Recommended Set Count" of 395 chips for a 300-chip set, and labelled the
 *     5-card royal flush figure (1 in 649,740) as the 7-card odds.
 *   - shot-clock: the main time-bank button added time for a seat with no
 *     cards.
 *   - mixed-game-placards: the Markdown route dropped the `orbit` link value.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  HOME_GAME_DIRECTOR_DEFAULTS,
  HOME_GAME_PAYOUT_RULES,
  allocateLargestRemainder,
  computeHomeGameDirector,
  directorPayouts,
  normalizeDirectorInputs,
  payoutRuleFor,
} from '../src/lib/poker/tools/home-game-director.mjs';
import {
  CHIP_KIT_PRESETS,
  CHIP_KIT_PRESET_IDS,
  CHIP_SET_SIZES,
  HAND_CLASS_KEYS,
  allocateChipSet,
  chipTubeForBuyIn,
  chipTubeFormula,
  computeHomeGameKit,
  handClassCounts,
  handClassOdds,
  recommendedChipCaseSize,
} from '../src/lib/poker/tools/home-game-kit.mjs';
import {
  burnTimeBankCard,
  normalizePrimarySeconds,
  normalizeTimeBankSeconds,
  shotClockProgressPct,
  timeBankCardsFor,
} from '../src/lib/poker/tools/shot-clock.mjs';
import {
  renderHomeGameDirectorMarkdown,
  renderHomeGameKitMarkdown,
} from '../src/lib/seo/markdownIngestion.mjs';
import { executeMcpTool } from '../src/lib/mcp/mcpServer.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

/* ------------------------------------------------------------------------- */
/* home-game-director                                                         */
/* ------------------------------------------------------------------------- */

/**
 * Independent reference for the payout ladder: exact rational shares with
 * BigInt, then hand out the leftover units to the largest fractional parts.
 * Written separately from the module (different arithmetic, different loop).
 */
function referencePayouts(poolUnits, percents) {
  const pool = BigInt(poolUnits);
  const exactTimes100 = percents.map((p) => pool * BigInt(p)); // share x 100
  const floors = exactTimes100.map((x) => x / 100n);
  const fractions = exactTimes100.map((x, i) => ({ i, frac: x % 100n }));
  let leftover = pool - floors.reduce((a, b) => a + b, 0n);
  fractions.sort((a, b) => (a.frac === b.frac ? a.i - b.i : a.frac > b.frac ? -1 : 1));
  for (const { i } of fractions) {
    if (leftover === 0n) break;
    floors[i] += 1n;
    leftover -= 1n;
  }
  return floors.map(Number).sort((a, b) => b - a);
}

/** The audit's 195 cases: 39 field sizes x 5 buy-ins, freezeout. */
const AUDIT_PLAYERS = Array.from({ length: 39 }, (_, i) => i + 2);
const AUDIT_BUYINS = [5, 15, 25, 35, 55];

test('director: payout places fit the field and the split rule is stated for every field size', () => {
  // 2 players cannot pay three places: the winner takes the whole pool.
  const headsUp = computeHomeGameDirector({ players: 2, buyin: 50, rebuys: 0, addons: 0 });
  assert.equal(headsUp.prizePool, 100);
  assert.deepEqual(headsUp.payouts.map((p) => p.amount), [100]);
  assert.equal(headsUp.payoutRule, 'Heads-Up: Winner Takes All');

  for (let players = 2; players <= 200; players += 1) {
    const rule = payoutRuleFor(players);
    const places = rule.percents.length;
    assert.ok(places <= players, `${players} players pay ${places} places`);
    // With three or more players at least one finishes outside the money.
    if (players >= 3) assert.ok(places <= players - 1, `${players} players pay ${places} places`);
    assert.equal(rule.percents.reduce((a, b) => a + b, 0), 100);
    assert.ok(rule.rule.length > 0);
    assert.ok(players >= rule.minPlayers && (rule.maxPlayers === null || players <= rule.maxPlayers));
  }
  assert.deepEqual(payoutRuleFor(3).percents, [65, 35]);
  assert.deepEqual(payoutRuleFor(4).percents, [50, 30, 20]);
  assert.deepEqual(payoutRuleFor(14).percents, [50, 30, 20]);
  assert.deepEqual(payoutRuleFor(15).percents, [45, 27, 16, 12]);
  // Rule rows tile the field sizes with no gap and no overlap.
  HOME_GAME_PAYOUT_RULES.forEach((row, i) => {
    if (i > 0) assert.equal(row.minPlayers, HOME_GAME_PAYOUT_RULES[i - 1].maxPlayers + 1);
  });
});

test('director: payouts add up to the pool exactly in every audited case and beyond', () => {
  let retiredRoundingMisses = 0;
  let cases = 0;
  for (const players of AUDIT_PLAYERS) {
    for (const buyin of AUDIT_BUYINS) {
      cases += 1;
      const pool = players * buyin;
      const d = computeHomeGameDirector({ players, buyin, rebuys: 0, addons: 0 });
      assert.equal(d.prizePool, pool);
      const amounts = d.payouts.map((p) => p.amount);
      assert.equal(amounts.reduce((a, b) => a + b, 0), pool, `${players} x $${buyin}`);
      assert.deepEqual(amounts, referencePayouts(pool, payoutRuleFor(players).percents), `${players} x $${buyin}`);
      // Never more than $1 away from the exact share, never rising down the ladder.
      d.payouts.forEach((p, i) => {
        assert.ok(Math.abs(p.amount - (pool * p.percent) / 100) < 1, `${players} x $${buyin} place ${i + 1}`);
        if (i > 0) assert.ok(p.amount <= d.payouts[i - 1].amount);
      });

      // The retired page formula: fixed ladder by `players >= 15`, each place Math.round-ed alone.
      const retired = (players >= 15 ? [0.45, 0.27, 0.16, 0.12] : [0.5, 0.3, 0.2]).map((pct) => Math.round(pool * pct));
      if (retired.reduce((a, b) => a + b, 0) !== pool) retiredRoundingMisses += 1;
    }
  }
  assert.equal(cases, 195);
  // The audit counted 69 of these 195 pools paid out $1 wrong by the retired formula.
  assert.equal(retiredRoundingMisses, 69);

  // Beyond the audit grid: rebuys, add-ons, odd buy-ins and cents.
  for (let players = 2; players <= 60; players += 1) {
    for (const buyin of [1, 7, 12.5, 20, 33, 49.99, 110, 1500]) {
      for (const [rebuys, addons] of [[0, 0], [1, 0], [3, 4], [11, 7]]) {
        const d = computeHomeGameDirector({ players, buyin, rebuys, addons });
        const poolCents = Math.round((players + rebuys + addons) * buyin * 100);
        const paidCents = d.payouts.reduce((sum, p) => sum + Math.round(p.amount * 100), 0);
        assert.equal(Math.round(d.prizePool * 100), poolCents);
        assert.equal(paidCents, poolCents, `${players}p $${buyin} +${rebuys}r +${addons}a`);
        const units = poolCents % 100 === 0 ? poolCents / 100 : poolCents;
        const scale = poolCents % 100 === 0 ? 1 : 100;
        assert.deepEqual(
          d.payouts.map((p) => Math.round(p.amount * scale)),
          referencePayouts(units, payoutRuleFor(players).percents)
        );
      }
    }
  }
});

test('director: the audit example, 3 players x $15, pays $45 and not $46', () => {
  // Retired: round(45 x .5) + round(45 x .3) + round(45 x .2) = 23 + 14 + 9 = 46, to three places.
  // Now: 3 players pay 2 places at 65/35. 45 x .65 = 29.25, 45 x .35 = 15.75.
  // Floors 29 + 15 = 44, one dollar left, largest fraction is .75 -> 29 + 16 = 45.
  const d = computeHomeGameDirector({ players: 3, buyin: 15, rebuys: 0, addons: 0 });
  assert.deepEqual(d.payouts.map((p) => p.amount), [29, 16]);
  assert.deepEqual(directorPayouts(45, 3).map((p) => p.amount), [29, 16]);
  // 5 players x $15 = 75: 37.5 / 22.5 / 15 -> floors 37 + 22 + 15 = 74, the tie on .5 goes to 1st.
  assert.deepEqual(directorPayouts(75, 5).map((p) => p.amount), [38, 22, 15]);
  assert.deepEqual(allocateLargestRemainder(10, [1, 1, 1]), [4, 3, 3]);
});

test('director: zero is a value, and page, share card and Markdown share one set of defaults', async () => {
  assert.equal(normalizeDirectorInputs({ rebuys: '0', addons: '0' }).rebuys, 0);
  assert.equal(normalizeDirectorInputs({ rebuys: '0', addons: '0' }).addons, 0);
  assert.equal(normalizeDirectorInputs({ rebuys: '', addons: undefined }).rebuys, HOME_GAME_DIRECTOR_DEFAULTS.rebuys);
  assert.equal(normalizeDirectorInputs({ rebuys: 'abc' }).rebuys, HOME_GAME_DIRECTOR_DEFAULTS.rebuys);
  assert.deepEqual({ ...HOME_GAME_DIRECTOR_DEFAULTS }, { players: 9, buyin: 50, rebuys: 3, addons: 4, stack: 20000, levelMins: 20 });

  // Freezeout link: 9 x $50 = $450, not (9 + 3 + 4) x $50 = $800.
  assert.equal(computeHomeGameDirector({ players: '9', buyin: '50', rebuys: '0', addons: '0' }).prizePool, 450);

  // players=9&buyin=50 alone: the share card said $900 (addons 6), the page $800 (addons 4).
  const { computeValidatedSolvedSpot } = await import('../src/lib/seo/solvedSpotEngine.js');
  const module = computeHomeGameDirector({ players: 9, buyin: 50 });
  assert.equal(module.prizePool, 800); // (9 + 3 + 4) x 50
  assert.equal(module.totalChipsInPlay, 320000); // 16 x 20,000
  const card = computeValidatedSolvedSpot('home-game-director', { players: '9', buyin: '50' });
  assert.ok(card.statValue.includes('$800 Pool'), card.statValue);
  assert.ok(card.summaryText.includes('320,000 Chips In Play'), card.summaryText);
  assert.deepEqual(card.normalizedQuery, module.inputs);
  const freezeCard = computeValidatedSolvedSpot('home-game-director', { players: '9', buyin: '50', rebuys: '0', addons: '0' });
  assert.ok(freezeCard.statValue.includes('$450 Pool'), freezeCard.statValue);

  const md = renderHomeGameDirectorMarkdown({ players: '9', buyin: '50' });
  assert.ok(md.includes('**Prize Pool**: $800'), md);
  assert.ok(md.includes('| 1st Place | 50% | $400 |'));
  const { renderHubToolMarkdown } = await import('../pages/api/hub-tool-markdown.js');
  const routed = renderHubToolMarkdown('/tools/home-game-director', { players: '3', buyin: '15', rebuys: '0', addons: '0' });
  assert.ok(routed.includes('| 1st Place | 65% | $29 |') && routed.includes('| 2nd Place | 35% | $16 |'), routed);
  assert.ok(routed.includes('$45 Pool'), 'live scenario block agrees with the body');
  assert.ok(!routed.includes('Seat Draw'), 'the Markdown twin describes this tool, not a seat-draw ledger');
});

test('director: average stack and M use the stated formulas', () => {
  // 16 stacks x 20,000 = 320,000 chips, 7 players left -> 45,714 average.
  // Level 3 is 300/600 with a 600 big blind ante: 45,714 / 600 = 76.19 BB, M = 45,714 / 1,500 = 30.476.
  const d = computeHomeGameDirector({ playersRemaining: 7, levelIdx: 2 });
  assert.equal(d.avgStackChips, Math.round(320000 / 7));
  assert.equal(d.avgStackBb.toFixed(1), '76.2');
  assert.equal(d.avgMRatio.toFixed(1), '30.5');
});

test('director: every surface imports the module and the retired formulas are gone', () => {
  const page = read('pages/tools/home-game-director.js');
  assert.match(page, /from '\.\.\/\.\.\/src\/lib\/poker\/tools\/home-game-director\.mjs'/);
  assert.ok(!page.includes('Math.round(totalPrizePool * 0.45)'));
  assert.ok(!page.includes('Math.round(totalPrizePool * 0.5)'));
  assert.ok(!page.includes('Number(v) || 3'));
  assert.ok(!page.includes('Number(v) || 4'));
  assert.ok(!page.includes('safePlayers >= 15'));
  assert.ok(page.includes('HOME_GAME_DIRECTOR_MODEL_LINE'), 'the page states its model');
  // Every input the page restores is written back to the address bar.
  assert.ok(page.includes('{ players, buyin, rebuys, addons, stack, levelMins },'));

  const engine = read('src/lib/seo/solvedSpotEngine.js');
  assert.match(engine, /from '\.\.\/poker\/tools\/home-game-director\.mjs'/);
  assert.ok(!engine.includes('clampNum(q.addons, 0, 500, 6)'));
  assert.ok(!engine.includes('clampNum(q.stack, 1000, 1000000, 15000)'));

  const markdown = read('src/lib/seo/markdownIngestion.mjs');
  assert.match(markdown, /from '\.\.\/poker\/tools\/home-game-director\.mjs'/);
  const route = read('pages/api/hub-tool-markdown.js');
  assert.match(route, /from '\.\.\/\.\.\/src\/lib\/poker\/tools\/home-game-director\.mjs'/);
  assert.ok(!route.includes('normalizedQuery.addons = query.addons ?? 6'));
  assert.ok(!route.includes('normalizedQuery.buyin = query.buyin ?? 100'));
});

/* ------------------------------------------------------------------------- */
/* home-game-kit: chip tubes and case split                                   */
/* ------------------------------------------------------------------------- */

const cents = (x) => Math.round(x * 100);

test('kit: every preset tube adds up to the buy-in it names', () => {
  assert.deepEqual([...CHIP_KIT_PRESET_IDS], ['cash-25-50', 'cash-1-2', 't10000', 't25000']);
  const namedBuyIn = { 'cash-25-50': 50, 'cash-1-2': 200, t10000: 10000, t25000: 25000 };
  for (const id of CHIP_KIT_PRESET_IDS) {
    const preset = CHIP_KIT_PRESETS[id];
    // Independent sum in integer cents straight off the published rows.
    const sum = preset.denoms.reduce((total, d) => total + d.tubeQty * cents(d.unit), 0);
    assert.equal(sum, cents(namedBuyIn[id]), `${id} tube adds up to ${sum / 100}`);
    assert.equal(preset.stackValueNumber, namedBuyIn[id]);
    assert.equal(preset.denoms.reduce((t, d) => t + cents(d.subValue), 0), cents(namedBuyIn[id]));
    // The label and stack text are derived from the tube, so they cannot drift from it.
    assert.ok(preset.stackValue.includes(namedBuyIn[id].toLocaleString('en-US')), preset.stackValue);
    assert.equal(preset.bigBlinds, namedBuyIn[id] / preset.bigBlind);
    // The small blind can be posted with the smallest chip in the tube.
    const smallest = preset.denoms.find((d) => d.tubeQty > 0).unit;
    assert.equal(cents(preset.smallBlind) % cents(smallest), 0, `${id} small blind`);
    // 30 to 36 chips per player, as the page says.
    const chips = preset.denoms.reduce((t, d) => t + d.tubeQty, 0);
    assert.ok(chips >= 30 && chips <= 36, `${id} has ${chips} chips`);
  }

  // The audit example. Retired tube: 12 x $0.25 + 17 x $1 + 4 x $5 = 3 + 17 + 20 = $40 under a $50 label.
  assert.equal(12 * 0.25 + 17 * 1 + 4 * 5, 40);
  // Solved tube: 12 x $0.25 + 17 x $1 + 6 x $5 = 3 + 17 + 30 = $50.
  assert.deepEqual(CHIP_KIT_PRESETS['cash-25-50'].denoms.map((d) => d.tubeQty), [12, 17, 6, 0]);
  assert.equal(chipTubeFormula(CHIP_KIT_PRESETS['cash-25-50']), '12x $0.25 + 17x $1.00 + 6x $5.00 = $50.00');
  // The three tubes that already added up are unchanged.
  assert.deepEqual(CHIP_KIT_PRESETS['cash-1-2'].denoms.map((d) => d.tubeQty), [15, 17, 4, 0]); // 15 + 85 + 100
  assert.deepEqual(CHIP_KIT_PRESETS.t10000.denoms.map((d) => d.tubeQty), [12, 12, 5, 6]); // 300 + 1,200 + 2,500 + 6,000
  assert.deepEqual(CHIP_KIT_PRESETS.t25000.denoms.map((d) => d.tubeQty), [10, 8, 10, 2]); // 1,000 + 4,000 + 10,000 + 10,000
  // T25,000 has T100 as its smallest chip, so 100/200 is the first postable level: 125 BB, not 250.
  assert.equal(CHIP_KIT_PRESETS.t25000.bigBlinds, 125);
  assert.ok(CHIP_KIT_PRESETS.t25000.label.includes('125 BB'));
});

test('kit: the tube solver matches a brute-force search and refuses impossible tubes', () => {
  /** Brute force: the first counts, in ascending order of the lower denominations, that pay the buy-in. */
  const bruteForce = (buyIn, denoms) => {
    const target = cents(buyIn);
    const units = denoms.map((d) => cents(d.unit));
    const mins = denoms.map((d) => d.minChips ?? 0);
    const search = (i, left, acc) => {
      if (i === units.length - 1) {
        if (left % units[i] !== 0 || left / units[i] < mins[i]) return null;
        return [...acc, left / units[i]];
      }
      for (let n = mins[i]; n * units[i] <= left; n += 1) {
        const found = search(i + 1, left - n * units[i], [...acc, n]);
        if (found) return found;
      }
      return null;
    };
    return search(0, target, []);
  };
  const cases = [
    [50, [{ unit: 0.25, minChips: 12 }, { unit: 1, minChips: 17 }, { unit: 5, minChips: null }]],
    [200, [{ unit: 1, minChips: 15 }, { unit: 5, minChips: 15 }, { unit: 25, minChips: null }]],
    [10000, [{ unit: 25, minChips: 12 }, { unit: 100, minChips: 12 }, { unit: 500, minChips: 5 }, { unit: 1000, minChips: null }]],
    [25000, [{ unit: 100, minChips: 10 }, { unit: 500, minChips: 8 }, { unit: 1000, minChips: 10 }, { unit: 5000, minChips: null }]],
    [100, [{ unit: 1, minChips: 10 }, { unit: 5, minChips: 10 }, { unit: 25, minChips: null }]],
    [300, [{ unit: 1, minChips: 20 }, { unit: 5, minChips: 12 }, { unit: 25, minChips: null }]],
    [20, [{ unit: 0.25, minChips: 8 }, { unit: 1, minChips: 8 }, { unit: 5, minChips: null }]],
    [5000, [{ unit: 25, minChips: 8 }, { unit: 100, minChips: 8 }, { unit: 500, minChips: null }]],
  ];
  for (const [buyIn, denoms] of cases) {
    const solved = chipTubeForBuyIn(buyIn, denoms);
    assert.deepEqual(solved, bruteForce(buyIn, denoms), `buy-in ${buyIn}`);
    assert.equal(solved.reduce((t, n, i) => t + n * cents(denoms[i].unit), 0), cents(buyIn));
  }
  // $50.10 cannot be made from quarters and dollars; the solver refuses instead of showing a wrong tube.
  assert.throws(() => chipTubeForBuyIn(50.1, [{ unit: 0.25, minChips: 4 }, { unit: 1, minChips: null }]), RangeError);
  // A bank-only colour is never issued.
  assert.deepEqual(
    chipTubeForBuyIn(200, [{ unit: 1, minChips: 15 }, { unit: 5, minChips: 15 }, { unit: 25, minChips: null }, { unit: 100, bankOnly: true }]),
    [15, 17, 4, 0]
  );
});

test('kit: the recommended set count never exceeds the set and always adds up to it', () => {
  for (const id of CHIP_KIT_PRESET_IDS) {
    for (const set of CHIP_SET_SIZES) {
      for (let players = 2; players <= 30; players += 1) {
        const kit = computeHomeGameKit({ preset: id, set, players });
        const tag = `${id} ${players}p ${set}`;
        assert.equal(kit.setSize, set);
        assert.equal(kit.rows.reduce((t, r) => t + r.setCount, 0), set, tag);
        for (const r of kit.rows) assert.ok(r.setCount >= 0 && r.setCount <= set, tag);
        const issued = kit.chipsPerPlayer * players;
        assert.equal(kit.totalIssued, issued);
        assert.equal(kit.fits, issued <= set, tag);
        assert.equal(kit.shortfallChips, Math.max(0, issued - set), tag);
        assert.equal(kit.reserveChips, Math.max(0, set - issued), tag);
        assert.equal(kit.maxPlayersSupported, Math.floor(set / kit.chipsPerPlayer), tag);
        if (kit.fits) {
          // Every colour covers what the table is issued; the rest is the bank.
          for (const r of kit.rows) assert.ok(r.setCount >= r.issuedTotal && r.shortBy === 0, tag);
          assert.equal(kit.rows.reduce((t, r) => t + r.bankCount, 0), set - issued, tag);
        } else {
          assert.ok(kit.rows.some((r) => r.shortBy > 0), tag);
        }
        if (kit.wholeRolls) for (const r of kit.rows) assert.equal(r.setCount % 25, 0, tag);
      }
    }
  }

  // The audit example: 300-chip set, 10 players, $1/$2. Retired column: 150 + 170 + 50 + 25 = 395 chips
  // of a 300-chip set, with "0 Reserve" and no warning. 10 x 36 = 360 chips are needed, so it is 60 short.
  assert.equal(150 + 170 + 50 + 25, 395);
  const short = computeHomeGameKit({ preset: 'cash-1-2', set: 300, players: 10 });
  assert.equal(short.rows.reduce((t, r) => t + r.setCount, 0), 300);
  assert.equal(short.fits, false);
  assert.equal(short.shortfallChips, 60);
  assert.equal(short.maxPlayersSupported, 8); // floor(300 / 36)
  // 8 players in a 500 set: 288 issued, 212 in the bank, whole rolls of 25.
  const fits = computeHomeGameKit({ preset: 'cash-1-2', set: 500, players: 8 });
  assert.equal(fits.reserveChips, 212);
  assert.deepEqual(fits.rows.map((r) => r.setCount), [200, 200, 75, 25]);

  assert.deepEqual(allocateChipSet({ setSize: 100, players: 2, tubeCounts: [10, 10] }).rows.map((r) => r.setCount), [50, 50]);
  // Case suggestion: 288 starting chips x 1.25 = 360 -> the 500 case; 1,080 x 1.25 exceeds every case.
  assert.deepEqual(recommendedChipCaseSize(288), { chipsNeededWithReserve: 360, caseSize: 500, coversReserve: true });
  assert.equal(recommendedChipCaseSize(1080).coversReserve, false);
});

test('kit: page, Markdown, share card and MCP all show the module tubes', async () => {
  const page = read('pages/tools/home-game-kit.js');
  assert.match(page, /from '\.\.\/\.\.\/src\/lib\/poker\/tools\/home-game-kit\.mjs'/);
  assert.ok(!page.includes('tubeQty: 12'), 'no typed-in tube counts on the page');
  assert.ok(!page.includes("stackValue: '$50.00 (100 BB)'"));
  assert.ok(!page.includes('setAllocationPercentages'));
  assert.ok(!page.includes('Math.max(issuedTotal, Math.round('));
  assert.ok(page.includes('HOME_GAME_KIT_MODEL_LINE'), 'the page states its model');
  assert.ok(page.includes('renderHomeGameKitMarkdown(query || {})'), 'the page passes its link values to the renderer');

  const markdownSource = read('src/lib/seo/markdownIngestion.mjs');
  assert.match(markdownSource, /from '\.\.\/poker\/tools\/home-game-kit\.mjs'/);
  assert.ok(!markdownSource.includes('26x $5'), 'the tube needing 208 of 200 red chips is gone');
  assert.ok(!markdownSource.includes('20x $0.25 + 20x $1 + 5x $5 = $50'));

  const mcpSource = read('src/lib/mcp/mcpServer.mjs');
  assert.match(mcpSource, /from '\.\.\/poker\/tools\/home-game-kit\.mjs'/);
  assert.ok(!mcpSource.includes("chips_per_player: 17"), 'no typed-in tube counts in the MCP tool');

  const engineSource = read('src/lib/seo/solvedSpotEngine.js');
  assert.match(engineSource, /from '\.\.\/poker\/tools\/home-game-kit\.mjs'/);

  // The Markdown body follows the link, with the same keys the page writes.
  const md = renderHomeGameKitMarkdown({ players: '10', set: '300', preset: 'cash-1-2' });
  assert.ok(md.includes('60 Chips Short'), md);
  assert.notEqual(md, renderHomeGameKitMarkdown({}));
  const reference = renderHomeGameKitMarkdown({});
  for (const id of CHIP_KIT_PRESET_IDS) {
    assert.ok(reference.includes(chipTubeFormula(CHIP_KIT_PRESETS[id])), `Markdown shows the ${id} tube`);
  }
  // `format=md` is the Markdown switch, not a game format.
  assert.equal(renderHomeGameKitMarkdown({ format: 'md' }), reference);
  assert.ok(renderHomeGameKitMarkdown({ format: 'tournament' }).includes('This Scenario: T10,000 Tournament'));

  for (const id of CHIP_KIT_PRESET_IDS) {
    const preset = CHIP_KIT_PRESETS[id];
    const res = await executeMcpTool('calculate_home_game_chip_set', { players: 8, format: preset.format, preset: id });
    const parsed = JSON.parse(res.content[0].text);
    assert.deepEqual(parsed.denomination_tubes.map((d) => d.chips_per_player), preset.denoms.map((d) => d.tubeQty), id);
    const value = parsed.denomination_tubes.reduce((t, d) => t + d.chips_per_player * cents(d.unit_value), 0);
    assert.equal(value, cents(preset.buyIn), `MCP ${id} tube adds up`);
    assert.equal(parsed.starting_stack_value, preset.stackValue);
    assert.equal(parsed.preset_label, preset.label);
    const inCase = parsed.denomination_tubes.reduce((t, d) => t + d.chips_of_this_color_in_case, 0);
    assert.equal(inCase, parsed.chip_case_size_used);
  }
  // Old inputs still work, and the new optional case size is honoured.
  const legacy = JSON.parse((await executeMcpTool('calculate_home_game_chip_set', { players: 8, format: 'tournament' })).content[0].text);
  assert.equal(legacy.starting_chips_per_player, 35);
  assert.equal(legacy.total_starting_chips_issued, 280);
  const chosen = JSON.parse((await executeMcpTool('calculate_home_game_chip_set', { players: 10, preset: 'cash-1-2', chip_set_size: 300 })).content[0].text);
  assert.equal(chosen.fits_chip_case, false);
  assert.equal(chosen.chip_case_shortfall_chips, 60);

  const { computeValidatedSolvedSpot } = await import('../src/lib/seo/solvedSpotEngine.js');
  const card = computeValidatedSolvedSpot('home-game-kit', { players: '8', format: 'cash', set: '500', preset: 'cash-1-2' });
  assert.ok(card.statValue.includes('36 Chips/Player') && card.statValue.includes('212 Reserve'), card.statValue);
  assert.ok(card.summaryText.includes(chipTubeFormula(CHIP_KIT_PRESETS['cash-1-2'])));
});

/* ------------------------------------------------------------------------- */
/* home-game-kit: hand-ranking odds                                           */
/* ------------------------------------------------------------------------- */

const choose = (n, k) => {
  let out = 1;
  for (let i = 1; i <= k; i += 1) out = (out * (n - k + i)) / i;
  return Math.round(out);
};

/**
 * Independent reference: deal every n-card hand from a 52-card deck and
 * classify it by direct inspection. Shares no code with the module, which
 * counts rank patterns instead of dealing hands.
 */
function bruteForceHandClasses(n) {
  const out = Object.fromEntries(HAND_CLASS_KEYS.map((k) => [k, 0]));
  const rankCount = new Uint8Array(13);
  const suitMask = new Uint16Array(4);
  const suitCount = new Uint8Array(4);
  // For every set of ranks: 0 no run, 1 a five-card run, 2 the ten-to-ace run.
  const runIn = new Uint8Array(1 << 13);
  for (let m = 0; m < 1 << 13; m += 1) {
    let v = (m & 0x100f) === 0x100f ? 1 : 0; // A-2-3-4-5
    for (let lo = 0; lo <= 8; lo += 1) if (((m >> lo) & 31) === 31) v = lo === 8 ? 2 : Math.max(v, 1);
    runIn[m] = v;
  }
  const classify = () => {
    for (let s = 0; s < 4; s += 1) {
      if (suitCount[s] >= 5) {
        const run = runIn[suitMask[s]];
        if (run === 2) out.royalFlush += 1;
        else if (run === 1) out.straightFlush += 1;
        else out.flush += 1; // five suited ranks leave no room for quads or a full house in 7 cards
        return;
      }
    }
    let quads = 0;
    let trips = 0;
    let pairs = 0;
    let mask = 0;
    for (let r = 0; r < 13; r += 1) {
      const c = rankCount[r];
      if (c === 0) continue;
      mask |= 1 << r;
      if (c === 4) quads += 1;
      else if (c === 3) trips += 1;
      else if (c === 2) pairs += 1;
    }
    if (quads) out.fourOfAKind += 1;
    else if (trips > 1 || (trips && pairs)) out.fullHouse += 1;
    else if (runIn[mask]) out.straight += 1;
    else if (trips) out.threeOfAKind += 1;
    else if (pairs > 1) out.twoPair += 1;
    else if (pairs) out.onePair += 1;
    else out.highCard += 1;
  };
  const deal = (start, left) => {
    if (left === 0) {
      classify();
      return;
    }
    for (let c = start; c <= 52 - left; c += 1) {
      const r = c % 13;
      const s = (c / 13) | 0;
      rankCount[r] += 1;
      suitCount[s] += 1;
      suitMask[s] |= 1 << r;
      deal(c + 1, left - 1);
      rankCount[r] -= 1;
      suitCount[s] -= 1;
      suitMask[s] &= ~(1 << r);
    }
  };
  deal(0, n);
  return out;
}

test('kit: royal flush odds by combinatorics, 5 cards and 7 cards', () => {
  // 5 cards: 4 royal flushes out of C(52,5) = 2,598,960 hands -> 1 in 649,740.
  assert.equal(choose(52, 5), 2598960);
  assert.equal(choose(52, 5) / 4, 649740);
  // 7 cards: pick the suit (4), the other two cards are any of the remaining 47: 4 x C(47,2) = 4,324
  // out of C(52,7) = 133,784,560 hands -> 1 in 30,940.
  assert.equal(4 * choose(47, 2), 4324);
  assert.equal(choose(52, 7), 133784560);
  assert.equal(Math.round(choose(52, 7) / 4324), 30940);

  assert.equal(handClassCounts(5).counts.royalFlush, 4);
  assert.equal(handClassCounts(5).totalHands, choose(52, 5));
  assert.equal(handClassCounts(7).counts.royalFlush, 4324);
  assert.equal(handClassCounts(7).totalHands, choose(52, 7));
  assert.equal(handClassOdds('royalFlush', 5), '1 In 649,740');
  assert.equal(handClassOdds('royalFlush', 7), '1 In 30,940');

  // Other closed forms. Quads in 7 cards: 13 ranks x C(48,3) other cards = 224,848.
  assert.equal(handClassCounts(7).counts.fourOfAKind, 13 * choose(48, 3));
  // Quads in 5 cards: 13 ranks x 48 kickers = 624. Full house: 13 x C(4,3) x 12 x C(4,2) = 3,744.
  assert.equal(handClassCounts(5).counts.fourOfAKind, 13 * 48);
  assert.equal(handClassCounts(5).counts.fullHouse, 13 * 4 * 12 * 6);
});

test('kit: every hand-ranking count matches dealing every 5, 6 and 7 card hand', () => {
  for (const n of [5, 6, 7]) {
    const reference = bruteForceHandClasses(n);
    const { counts, totalHands } = handClassCounts(n);
    assert.equal(totalHands, choose(52, n));
    assert.equal(Object.values(reference).reduce((a, b) => a + b, 0), choose(52, n));
    assert.deepEqual({ ...counts }, reference, `${n}-card hand classes`);
  }
  // The published columns, from the enumerated counts (hands / count):
  const seven = Object.fromEntries(HAND_CLASS_KEYS.map((k) => [k, handClassOdds(k, 7)]));
  assert.deepEqual(seven, {
    royalFlush: '1 In 30,940', // 133,784,560 / 4,324
    straightFlush: '1 In 3,591', // / 37,260 = 3,590.6
    fourOfAKind: '1 In 595', // / 224,848
    fullHouse: '1 In 38.5', // / 3,473,184
    flush: '1 In 33.1', // / 4,047,644 = 33.05
    straight: '1 In 21.6', // / 6,180,020 = 21.65
    threeOfAKind: '1 In 20.7', // / 6,461,620
    twoPair: '1 In 4.26', // / 31,433,400
    onePair: '1 In 2.28', // / 58,627,800
    highCard: '1 In 5.74', // / 23,294,460
  });
  assert.equal(handClassOdds('straightFlush', 5), '1 In 72,193'); // 2,598,960 / 36
});

test('kit: the page labels 5-card and 7-card odds separately and types neither in', () => {
  const page = read('pages/tools/home-game-kit.js');
  assert.ok(!page.includes('649,740'), 'the 5-card figure is no longer typed in under a 7-card label');
  assert.ok(!/odds: '1 In/.test(page), 'no typed-in odds');
  assert.ok(page.includes('5-Card Odds (Dealt)'));
  assert.ok(page.includes('7-Card Odds (Best 5 Of 7)'));
  assert.ok(page.includes('handClassOdds(h.key, 5)') && page.includes('handClassOdds(h.key, 7)'));
  const md = renderHomeGameKitMarkdown({});
  assert.ok(md.includes('| Royal Flush | 1 In 649,740 | 1 In 30,940 |'), md);
});

/* ------------------------------------------------------------------------- */
/* shot-clock                                                                 */
/* ------------------------------------------------------------------------- */

test('shot clock: a seat with zero time-bank cards cannot add time', () => {
  const seats = [
    { seat: 1, name: 'Seat 1', cards: 0 },
    { seat: 2, name: 'Seat 2', cards: 2 },
  ];
  // Retired behaviour: the card count stayed at 0 but the clock still went 7 -> 37.
  const empty = burnTimeBankCard({ seats, seatNum: 1, secondsLeft: 7, timeBankSec: 30 });
  assert.equal(empty.burned, false);
  assert.equal(empty.secondsLeft, 7);
  assert.equal(empty.seats, seats);

  const spent = burnTimeBankCard({ seats, seatNum: 2, secondsLeft: 7, timeBankSec: 30 });
  assert.equal(spent.burned, true);
  assert.equal(spent.secondsLeft, 37);
  assert.equal(timeBankCardsFor(spent.seats, 2), 1);
  assert.equal(timeBankCardsFor(spent.seats, 1), 0);
  assert.equal(seats[1].cards, 2, 'the input is not mutated');

  // Burning down to zero and then once more: exactly two extensions.
  let state = { seats, secondsLeft: 0 };
  let extensions = 0;
  for (let i = 0; i < 5; i += 1) {
    const next = burnTimeBankCard({ seats: state.seats, seatNum: 2, secondsLeft: state.secondsLeft, timeBankSec: 60 });
    if (next.burned) extensions += 1;
    state = next;
  }
  assert.equal(extensions, 2);
  assert.equal(state.secondsLeft, 120);
  assert.equal(burnTimeBankCard({ seats, seatNum: 99, secondsLeft: 5, timeBankSec: 30 }).burned, false);

  assert.equal(shotClockProgressPct(15, 30), 50);
  assert.equal(shotClockProgressPct(45, 30), 100);
  assert.equal(shotClockProgressPct(0, 30), 0);
  assert.equal(normalizePrimarySeconds('abc'), 30);
  assert.equal(normalizePrimarySeconds('45'), 45);
  assert.equal(normalizeTimeBankSeconds(undefined), 30);
  assert.equal(normalizeTimeBankSeconds('60'), 60);
});

test('shot clock: the page and the share card use the module and the main button is guarded', async () => {
  const page = read('pages/tools/shot-clock.js');
  assert.match(page, /from '\.\.\/\.\.\/src\/lib\/poker\/tools\/shot-clock\.mjs'/);
  assert.ok(!page.includes('setSecondsLeft((prev) => prev + timeBankSec)'), 'the unguarded time add is gone');
  assert.ok(page.includes('if (!next.burned) return;'));
  assert.ok(page.includes('disabled={activeSeatCards <= 0}'), 'the main Burn Time-Bank button is disabled at zero cards');
  assert.ok(page.includes('SHOT_CLOCK_MODEL_LINE'));
  const engine = read('src/lib/seo/solvedSpotEngine.js');
  assert.match(engine, /from '\.\.\/poker\/tools\/shot-clock\.mjs'/);
  const { computeValidatedSolvedSpot } = await import('../src/lib/seo/solvedSpotEngine.js');
  const card = computeValidatedSolvedSpot('shot-clock', { primary: '20', bank: '60' });
  assert.deepEqual(card.normalizedQuery, { primary: 20, bank: 60 });
});

/* ------------------------------------------------------------------------- */
/* mixed-game-placards: the Markdown route keeps `orbit`                      */
/* ------------------------------------------------------------------------- */

test('mixed-game placards: a shared orbit value reaches the Markdown body through the API route', async () => {
  const { renderHubToolMarkdown } = await import('../pages/api/hub-tool-markdown.js');
  // The page writes preset, orbit and hand. The route used to pass them raw, so `orbit` never
  // reached the renderer's `handsPerGame` and every link read "Switching Every 8 Hands".
  const six = renderHubToolMarkdown('/tools/mixed-game-placards', { preset: 'EIGHT_GAME', orbit: '6', hand: '3' });
  assert.ok(six.includes('Switching Every 6 Hands'), six.slice(0, 600));
  const eight = renderHubToolMarkdown('/tools/mixed-game-placards', { preset: 'EIGHT_GAME', orbit: '8', hand: '3' });
  assert.ok(eight.includes('Switching Every 8 Hands'));
  const route = read('pages/api/hub-tool-markdown.js');
  assert.ok(!route.includes('renderMixedGamePlacardsMarkdown(query)'));
  assert.ok(route.includes('handsPerGame: query?.handsPerGame ?? query?.orbit'));
  // The kit route passes the keys the page writes (players, set, preset), which the renderer now reads.
  const kit = renderHubToolMarkdown('/tools/home-game-kit', { players: '10', set: '300', preset: 'cash-1-2' });
  assert.ok(kit.includes('60 Chips Short'));
});
