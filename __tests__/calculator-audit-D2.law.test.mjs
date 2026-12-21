/**
 * LAW (calculator audit, batch D2): the rake calculator and the straddle
 * calculator each have ONE source of truth, and every surface that prints
 * their numbers calls it.
 *
 *   src/lib/poker/tools/rake-calculator.mjs
 *   src/lib/poker/tools/straddle-calculator.mjs
 *
 * Why this exists. Until 2026-12-17:
 *  - rake: the page used a hidden `cap x 0.82 + promo`, the MCP tool
 *    `cap x 0.86 + promo`, the Markdown twin `cap + promo`; the Rake
 *    Percentage input was never used (10% and 2% both gave $24.22/hr) and a
 *    promo drop of 0 was silently turned back into $2.
 *  - straddle: the steal breakeven added an invented `VPIP x 2 x straddle`
 *    term to the pot (50.4% where the dead money gives 59.5%), the MCP tool
 *    answered 63.8% for a different unstated raiser, both reference tables
 *    carried typed-in flop SPRs, and the Markdown route ignored the page's
 *    own `type`, `ante` and `players` keys.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  RAKE_EXAMPLE_STRUCTURES,
  RAKE_REFERENCE_PACE,
  rakeReferenceRows,
  solveRakeSpot,
} from '../src/lib/poker/tools/rake-calculator.mjs';
import {
  openedPotFlopSpr,
  parseBlinds,
  solveBombPot,
  solveStraddleSpot,
  straddleReferenceRows,
} from '../src/lib/poker/tools/straddle-calculator.mjs';
import { renderRakeCalculatorMarkdown, renderStraddleCalculatorMarkdown } from '../src/lib/seo/markdownIngestion.mjs';
import { computeValidatedSolvedSpot } from '../src/lib/seo/solvedSpotEngine.js';
import { executeMcpTool } from '../src/lib/mcp/mcpServer.mjs';
import { evaluateStreamCommand } from '../pages/api/stream/cmd.js';
import { renderHubToolMarkdown } from '../pages/api/hub-tool-markdown.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);
const mcp = async (name, args) => JSON.parse((await executeMcpTool(name, args)).content[0].text);

/* ------------------------------------------------------------------ */
/* RAKE                                                               */
/* ------------------------------------------------------------------ */

/**
 * Independent reference: deal the hour hand by hand in whole cents. Every
 * raked pot pays min(pot x pct, cap) + promo, and the winner rotates round the
 * table. Returns what seat 0 paid and what the table paid.
 */
function dealAnHour({ hands, rakedEvery, potCents, pctBasisPoints, capCents, promoCents, players }) {
  let table = 0;
  let hero = 0;
  let rakedCount = 0;
  for (let h = 0; h < hands; h += 1) {
    if (h % rakedEvery.of >= rakedEvery.raked) continue; // this hand is not raked
    const pctRake = Math.floor((potCents * pctBasisPoints) / 10000);
    const taken = Math.min(pctRake, capCents) + promoCents;
    table += taken;
    if (rakedCount % players === 0) hero += taken;
    rakedCount += 1;
  }
  return { tableCents: table, heroCents: hero, rakedCount };
}

test('rake: matches a hand-by-hand deal of the hour', () => {
  // 30 hands, 3 in every 5 raked = 18 raked pots, 9 players = 2 raked pots each.
  const cases = [
    { bigBlind: 5, pot: 80, pct: 10, cap: 6, promo: 2 }, // cap binds: 8 -> 6, +2 = 8
    { bigBlind: 3, pot: 40, pct: 10, cap: 5, promo: 1 }, // under the cap: 4, +1 = 5
    { bigBlind: 5, pot: 80, pct: 5, cap: 6, promo: 0 }, // 4, no promo
    { bigBlind: 5, pot: 80, pct: 10, cap: 0, promo: 2 }, // cap 0: promo only
    { bigBlind: 5, pot: 80, pct: 0, cap: 6, promo: 0 }, // nothing taken
  ];
  for (const c of cases) {
    const ref = dealAnHour({
      hands: 30,
      rakedEvery: { raked: 3, of: 5 },
      potCents: c.pot * 100,
      pctBasisPoints: c.pct * 100,
      capCents: c.cap * 100,
      promoCents: c.promo * 100,
      players: 9,
    });
    assert.equal(ref.rakedCount, 18);
    const spot = solveRakeSpot({
      bigBlind: c.bigBlind,
      rakePercent: c.pct,
      rakeCap: c.cap,
      promoDrop: c.promo,
      handsPerHour: 30,
      rakedHandSharePct: 60,
      avgRakedPot: c.pot,
      players: 9,
    });
    close(spot.tableRakePerHour, ref.tableCents / 100);
    close(spot.hourlyPotRake, ref.heroCents / 100);
    close(spot.potRakeBbPer100, (ref.heroCents / 100 / c.bigBlind / 30) * 100);
  }
});

test('rake: hand-computed default game, and the audit wrong-vs-right pins', () => {
  // Default: $5 BB, 10% to $6 + $2, $80 pot, 28 hands, 70% raked, 9 players.
  //   per pot  = min(80 x 0.10, 6) + 2 = 6 + 2 = 8
  //   raked    = 28 x 0.70 = 19.6 pots
  //   table    = 19.6 x 8 = 156.80
  //   player   = 156.80 / 9 = 17.4222...
  //   BB/100   = 17.4222 / 5 / 28 x 100 = 12.4444...
  const base = solveRakeSpot({ bb: 5, pct: 10, cap: 6, promo: 2, hph: 28, share: 70, avgpot: 80, players: 9, time: 7 });
  close(base.rakePerRakedPot, 8);
  close(base.tableRakePerHour, 156.8);
  close(base.hourlyPotRake, 156.8 / 9);
  close(base.potRakeBbPer100, 1120 / 90);
  close(base.hourlyTimeCharge, 14);
  close(base.timeChargeBbPer100, 10);
  assert.equal(base.cheaperModel, 'Timed Seat Collection');

  // Audit finding 1: the rake percentage was a dead input (10% and 2% both
  // gave $24.22/hr). 2% of $80 is $1.60, under the cap: per pot 1.60 + 2 = 3.60.
  const twoPct = solveRakeSpot({ bb: 5, pct: 2, cap: 6, promo: 2, hph: 28, share: 70, avgpot: 80, players: 9 });
  close(twoPct.rakePerRakedPot, 3.6);
  close(twoPct.hourlyPotRake, (19.6 * 3.6) / 9); // 7.84
  assert.notEqual(twoPct.hourlyPotRake.toFixed(2), base.hourlyPotRake.toFixed(2));

  // Audit finding 2: promo 0 was charged as $2, cap 0 as $6.
  const noPromo = solveRakeSpot({ bb: 5, pct: 10, cap: 6, promo: 0, hph: 28, share: 70, avgpot: 80, players: 9 });
  close(noPromo.rakePerRakedPot, 6);
  close(noPromo.hourlyPotRake, (19.6 * 6) / 9); // 13.0667, not 17.42
  const noCap = solveRakeSpot({ bb: 5, pct: 10, cap: 0, promo: 2, hph: 28, share: 70, avgpot: 80, players: 9 });
  close(noCap.rakePerRakedPot, 2);
  // A time-only room can now be entered: nothing is taken from the pot.
  const timeOnly = solveRakeSpot({ bb: 5, pct: 0, cap: 0, promo: 0, time: 6.5 });
  assert.equal(timeOnly.hourlyPotRake, 0);
  close(timeOnly.hourlyTimeCharge, 13);
  assert.equal(timeOnly.cheaperModel, 'Percentage Pot Drop Rake');
  // A zero time charge stays zero too.
  assert.equal(solveRakeSpot({ time: 0 }).hourlyTimeCharge, 0);
  assert.equal(solveRakeSpot({ time: '0' }).hourlyTimeCharge, 0);

  // The retired figure is not reachable from the default game any more.
  assert.notEqual(base.hourlyPotRake.toFixed(2), '24.22');
});

test('rake: own raked pots replace the equal share and cannot exceed what the table deals', () => {
  // 4 raked pots won x (min(160 x 10%, 8) + 2 = 10) = 40.00.
  const own = solveRakeSpot({ bigBlind: 10, rakeCap: 8, promoDrop: 2, potsWonPerHour: 4 });
  assert.equal(own.shareBasis, 'own-pots');
  close(own.hourlyPotRake, 40);
  assert.equal(own.inputs.avgRakedPot, 160); // stated default: 16 big blinds
  assert.equal(own.inputs.avgRakedPotIsDefault, true);
  const tooMany = solveRakeSpot({ potsWonPerHour: 50 });
  assert.equal(tooMany.ownPotsCapped, true);
  close(tooMany.playerRakedPotsPerHour, 19.6);
  assert.equal(solveRakeSpot({ potsWonPerHour: 0 }).hourlyPotRake, 0);
  assert.equal(solveRakeSpot({ potsWonPerHour: '' }).shareBasis, 'equal-shares');
});

test('rake: reference rows are generated by the module, not typed in', () => {
  const rows = rakeReferenceRows();
  assert.equal(rows.length, RAKE_EXAMPLE_STRUCTURES.length);
  rows.forEach((row, idx) => {
    const again = solveRakeSpot({ ...RAKE_EXAMPLE_STRUCTURES[idx].inputs, ...RAKE_REFERENCE_PACE });
    if (row.kind === 'time') {
      close(row.playerPerHour, again.hourlyTimeCharge);
      close(row.tablePerHour, again.hourlyTimeCharge * RAKE_REFERENCE_PACE.players);
      close(row.bbPer100, again.timeChargeBbPer100);
    } else {
      close(row.playerPerHour, again.hourlyPotRake);
      close(row.tablePerHour, again.tableRakePerHour);
      close(row.bbPer100, again.potRakeBbPer100);
    }
  });
  // Hand check, $1/$3 row: min(45 x 10%, 5) + 2 = 6.50; 19.6 x 6.50 = 127.40; / 9 = 14.1556.
  close(rows[0].tablePerHour, 127.4);
  close(rows[0].playerPerHour, 127.4 / 9);
  const page = read('pages/tools/rake-calculator.js');
  const md = renderRakeCalculatorMarkdown({});
  for (const row of rows) {
    assert.ok(md.includes(`$${row.tablePerHour.toFixed(2)} / Hr | $${row.playerPerHour.toFixed(2)} / Hr | ${row.bbPer100.toFixed(2)} BB / 100`), `markdown row ${row.id}`);
  }
  assert.match(page, /RAKE_REFERENCE_ROWS = rakeReferenceRows\(\)/);
  assert.doesNotMatch(page, /REGIONAL_RAKE_BENCHMARK_TABLE/);
  assert.doesNotMatch(md, /13\.80|36\.7 BB|Wynn|Commerce/);
});

test('rake: page, Markdown, solved spot, MCP and !rake agree for the same inputs', async () => {
  const q = { bb: '3', pct: '10', cap: '5', promo: '1', hph: '28', share: '70', avgpot: '45', players: '9', time: '6.5' };
  const spot = solveRakeSpot(q);
  // min(45 x 10%, 5) + 1 = 5.50; 19.6 x 5.50 / 9 = 11.9778; / 3 / 28 x 100 = 14.2593.
  close(spot.hourlyPotRake, (19.6 * 5.5) / 9);
  const dollars = `$${spot.hourlyPotRake.toFixed(2)}/Hr`;
  const drag = `${spot.potRakeBbPer100.toFixed(2)} BB/100`;
  assert.equal(dollars, '$11.98/Hr');
  assert.equal(drag, '14.26 BB/100');

  const md = renderRakeCalculatorMarkdown(q);
  assert.ok(md.includes(`${dollars} (${drag})`), 'markdown');
  assert.ok(md.includes('$3 Big Blind Game With A $5 Rake Cap + $1 Promo Drop'));

  // The shared-link route passes the page's own keys straight through.
  const routed = renderHubToolMarkdown('/tools/rake-calculator', q);
  assert.ok(routed.includes(`${dollars} (${drag})`), 'hub route body');
  assert.equal(routed.split(dollars).length - 1 >= 2, true, 'body and live block print the same figure');

  const solved = computeValidatedSolvedSpot('rake-calculator', q);
  assert.equal(solved.statValue, `${dollars} (${drag})`);
  assert.match(solved.statLabel, /^ESTIMATED LIVE RAKE/);
  assert.doesNotMatch(solved.statLabel, /SOLVED/);

  const tool = (await mcp('calculate_plo_max_bet_and_rake', {
    big_blind_dollars: 3, rake_percent: 10, rake_cap_dollars: 5, promo_drop_dollars: 1, hands_per_hour: 28,
    raked_hand_share_percent: 70, average_raked_pot_dollars: 45, players_at_table: 9, time_charge_half_hour_dollars: 6.5,
  })).live_cash_rake_calculation;
  assert.equal(tool.estimated_hourly_rake_paid_dollars, Number(spot.hourlyPotRake.toFixed(2)));
  assert.equal(tool.estimated_rake_drag_bb100, Number(spot.potRakeBbPer100.toFixed(2)));
  // MCP promo 0 used to become 1.
  const zero = (await mcp('calculate_plo_max_bet_and_rake', { big_blind_dollars: 5, rake_cap_dollars: 6, promo_drop_dollars: 0 })).live_cash_rake_calculation;
  assert.equal(zero.promo_drop_dollars, 0);
  assert.equal(zero.estimated_hourly_rake_paid_dollars, Number(solveRakeSpot({ bb: 5, cap: 6, promo: 0 }).hourlyPotRake.toFixed(2)));

  // !rake 3 5 1 uses the module's stated default pot (16 big blinds = $48).
  const bot = evaluateStreamCommand({ cmd: 'rake', q: '3 5 1' }).text;
  const botSpot = solveRakeSpot({ bigBlind: 3, rakeCap: 5, promoDrop: 1, timeChargeHalfHour: 6.5 });
  assert.ok(bot.includes(`Est. $${botSpot.hourlyPotRake.toFixed(2)}/Hr (${botSpot.potRakeBbPer100.toFixed(2)} BB/100)`), bot);
  assert.doesNotMatch(bot, /15\.3 BB|13\.80/);
  assert.equal(evaluateStreamCommand({ cmd: 'rake' }).text, bot, 'bare !rake is the same default game');
});

test('rake: every surface imports the module and the retired formulas are gone', () => {
  const importPath = /poker\/tools\/rake-calculator\.mjs/;
  const surfaces = {
    page: read('pages/tools/rake-calculator.js'),
    markdown: read('src/lib/seo/markdownIngestion.mjs'),
    solved: read('src/lib/seo/solvedSpotEngine.js'),
    mcp: read('src/lib/mcp/mcpServer.mjs'),
    cmd: read('pages/api/stream/cmd.js'),
  };
  for (const [name, src] of Object.entries(surfaces)) assert.match(src, importPath, `${name} imports the rake module`);
  assert.doesNotMatch(surfaces.page, /safeCap \* 0\.82|Number\(promoDrop\) \|\| 2|Number\(rakeCap\) \|\| 6/);
  assert.doesNotMatch(surfaces.solved, /cap \* 0\.82/);
  assert.doesNotMatch(surfaces.mcp, /rakeCap \* 0\.86|avgPotsWonPerHour = 3\.2/);
  assert.doesNotMatch(surfaces.markdown, /const dropPerPot = safeCap \+ safePromo/);
  assert.doesNotMatch(surfaces.cmd, /~15\.3 BB\/100 Drag/);
  // The page states the model beside the results and syncs every input it restores.
  assert.match(surfaces.page, /\{RAKE_MODEL_LINE\} \{RAKE_NOT_MODELLED_LINE\}/);
  for (const key of ['bb', 'pct', 'cap', 'promo', 'hph', 'share', 'avgpot', 'players', 'pots', 'time']) {
    assert.match(surfaces.page, new RegExp(`\\n\\s+${key}[:,]`), `page syncs ${key}`);
    assert.match(surfaces.page, new RegExp(`\\n\\s+${key}: \\(v\\) =>`), `page restores ${key}`);
  }
  assert.doesNotMatch(surfaces.page, /24\.22|24,220/);
});

/* ------------------------------------------------------------------ */
/* STRADDLE                                                           */
/* ------------------------------------------------------------------ */

/** Independent reference: find the fold frequency where a steal earns zero, by bisection. */
function breakevenByBisection(risk, pot) {
  // EV(f) = f x pot - (1 - f) x risk: wins the pot when everyone folds, loses the raise when not.
  const ev = (f) => f * pot - (1 - f) * risk;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 200; i += 1) {
    const mid = (lo + hi) / 2;
    if (ev(mid) < 0) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Independent reference: move the chips seat by seat and read the pot and a stack. */
function playOpenedPot({ stack, sb, bb, straddle, openTo, coldCallers }) {
  const seats = [];
  const post = (name, amount) => seats.push({ name, stack: stack - amount, in: amount, live: true });
  post('sb', sb);
  post('bb', bb);
  if (straddle > 0) post('straddle', straddle);
  const defender = seats[seats.length - 1];
  const opener = { name: 'opener', stack: stack - openTo, in: openTo, live: true };
  seats.push(opener);
  for (let i = 0; i < coldCallers; i += 1) seats.push({ name: `cc${i}`, stack: stack - openTo, in: openTo, live: true });
  for (const s of seats) {
    if (s === defender) { s.stack -= openTo - s.in; s.in = openTo; } else if (s.name === 'sb' || s.name === 'bb') { s.live = false; }
  }
  const pot = seats.reduce((sum, s) => sum + s.in, 0);
  return { pot, behind: opener.stack, players: seats.filter((s) => s.live).length };
}

test('straddle: steal breakeven is risk / (risk + dead money), checked by bisection', () => {
  const games = ['1/3', '2/5', '5/10', '2/5/25'];
  for (const blinds of games) {
    for (const limpers of [0, 1, 3]) {
      for (const raiseMultiple of [3, 3.5, 5]) {
        for (const raiser of ['straddler', 'other']) {
          const spot = solveStraddleSpot({ blinds, limpers, raiseMultiple, raiser });
          const b = parseBlinds(blinds);
          const dead = b.sb + b.bb + b.straddle + limpers * b.straddle;
          const risk = b.straddle * raiseMultiple - (raiser === 'straddler' ? b.straddle : 0);
          close(spot.deadMoney, dead);
          close(spot.risk, risk);
          close(spot.breakevenSteal, breakevenByBisection(risk, dead), 1e-9);
        }
      }
    }
  }
});

test('straddle: the audit wrong-vs-right pins', async () => {
  // $2/$5/$10, straddler raises to $35 (3.5x): risk 35 - 10 = 25, dead 2 + 5 + 10 = 17.
  //   25 / (25 + 17) = 0.595238 -> 59.5%. The page showed 50.4% (invented
  //   VPIP 38% x 2 x $10 = $7.60 added to the pot); the MCP tool showed 63.8%.
  const spot = solveStraddleSpot({ blinds: '2/5', stack: 1000 });
  close(spot.breakevenStealPct, (25 / 42) * 100);
  assert.equal(spot.breakevenStealPct.toFixed(1), '59.5');
  assert.notEqual(spot.breakevenStealPct.toFixed(1), '50.4');
  // A limper is real money and is an explicit count: 25 / (25 + 27) = 48.08%.
  close(solveStraddleSpot({ blinds: '2/5', limpers: 1 }).breakevenStealPct, (25 / 52) * 100);
  // The straddle TYPE changes no number.
  for (const type of ['UTG_2X', 'MISSISSIPPI_BTN', 'SLEEPER']) {
    close(solveStraddleSpot({ blinds: '2/5', type }).breakevenStealPct, spot.breakevenStealPct);
  }
  // The MCP tool now answers the same question with the same defaults...
  const tool = await mcp('calculate_straddle_bomb_pot_ev', { small_blind: 2, big_blind: 5, effective_stack_dollars: 1000, bomb_pot_ante_dollars: 15, players: 8 });
  assert.equal(tool.required_steal_fold_equity_percent, 59.5);
  assert.match(tool.steal_line, /Straddler Raises To \$35 \(3\.5x Straddle\), Risking \$25 To Win \$17/);
  // ...and its old 63.8% is still available as the stated line it always was:
  // a player with nothing posted opening to 3x. 30 / (30 + 17) = 63.83%.
  const old = await mcp('calculate_straddle_bomb_pot_ev', { small_blind: 2, big_blind: 5, steal_raiser: 'other', steal_raise_multiple: 3 });
  assert.equal(old.required_steal_fold_equity_percent, 63.8);
  assert.equal(tool.bomb_pot_analysis.flop_spr, 8.21); // 985 / 120
  assert.equal(tool.bomb_pot_analysis.required_equity_to_call_half_pot_percent, 25); // 60 / (120 + 60 + 60)
  assert.equal(tool.bomb_pot_analysis.required_equity_to_call_pot_sized_bet_percent, 33.3); // 120 / 360
});

test('straddle: bomb pot pool, SPR and call equity', () => {
  // 8 x $15 = $120; (1000 - 15) / 120 = 8.2083; call 120 into 120 + 120: 120 / 360 = 1/3.
  const a = solveBombPot({ stack: 1000, ante: 15, players: 8 });
  assert.equal(a.pool, 120);
  close(a.spr, 985 / 120);
  close(a.callEquity, 1 / 3);
  // 9 x $25 = $225; (600 - 25) / 225 = 2.5556 (the audit's shared-link case).
  const b = solveBombPot({ stack: 600, ante: 25, players: 9 });
  assert.equal(b.pool, 225);
  close(b.spr, 575 / 225);
  // Short stack: only $80 behind into $120, so the "pot bet" is $80 all-in: 80 / (120 + 160).
  const c = solveBombPot({ stack: 95, ante: 15, players: 8 });
  close(c.callEquity, 80 / 280);
  // Zero is a value: a zero ante is an empty pool with no SPR, not the default ante.
  const z = solveBombPot({ stack: 1000, ante: 0, players: 8 });
  assert.equal(z.pool, 0);
  assert.equal(z.spr, null);
});

test('straddle: flop SPR examples are generated, with the players stated', () => {
  for (const [stack, sb, bb, straddle] of [[1000, 2, 5, 0], [1000, 2, 5, 10], [600, 1, 3, 6], [2500, 5, 10, 20]]) {
    for (const n of [2, 3, 4]) {
      const openTo = (straddle || bb) * 3;
      const ref = playOpenedPot({ stack, sb, bb, straddle, openTo, coldCallers: n - 2 });
      const got = openedPotFlopSpr({ stack, sb, bb, straddle, openTo, playersToFlop: n });
      assert.equal(ref.players, n);
      close(got.flopPot, ref.pot);
      close(got.stackBehind, ref.behind);
      close(got.spr, ref.behind / ref.pot);
    }
  }
  // $2/$5 unstraddled, open $15 called by the BB: pot 15 + 15 + 2 = 32, 985 / 32 = 30.78.
  // $2/$5/$10, open $30 called by the straddle: pot 30 + 30 + 7 = 67, 970 / 67 = 14.48.
  const rows = straddleReferenceRows({ blinds: '2/5', stack: 1000, bombAnte: 15, bombPlayers: 8, altBombAnte: 25 });
  close(rows[0].sprHeadsUp, 985 / 32);
  close(rows[1].sprHeadsUp, 970 / 67);
  close(rows[1].sprFourWay, 970 / 127);
  close(rows[3].spr, 985 / 120);
  close(rows[4].spr, 975 / 200);
  for (const row of rows.slice(0, 3)) assert.match(row.flopSpr, /Heads Up, .* Four Ways \(Open To \$/);
  for (const row of rows.slice(3)) assert.match(row.flopSpr, /\(8 Players To The Flop\)/);

  const page = read('pages/tools/straddle-calculator.js');
  assert.match(page, /STRADDLE_BENCHMARK_TABLE = straddleReferenceRows\(/);
  const md = renderStraddleCalculatorMarkdown({});
  for (const row of rows.slice(0, 4)) assert.ok(md.includes(row.flopSpr), `markdown carries ${row.id}`);
  // The typed-in SPRs no stated line reproduced are gone from both tables.
  assert.doesNotMatch(page, /5\.5 To 6\.5 SPR|5\.0 To 6\.0 SPR/);
  assert.doesNotMatch(md, /~11\.5 SPR|~6\.2 SPR|~5\.8 SPR/);
});

test('straddle: the shared-link route honours type, ante and players, and the surfaces agree', () => {
  const q = { blinds: '1/3', type: 'UTG_2X', stack: '600', ante: '25', players: '9' };
  const spot = solveStraddleSpot(q);
  assert.equal(spot.inputs.straddleType, 'UTG_2X');
  assert.equal(spot.bombPool, 225);
  const routed = renderHubToolMarkdown('/tools/straddle-calculator', q);
  // Before: "Under A MISSISSIPPI_BTN ... 8-Handed $15 Bomb Pot ($120 Dead Pool) ... 4.88".
  assert.ok(routed.includes('Under A UTG 2x Straddle At $1/$3 With A $600 Stack'), routed.slice(0, 600));
  assert.ok(routed.includes('9-Handed $25 Bomb Pot ($225 Dead Pool), Flop SPR Is 2.56'));
  assert.doesNotMatch(routed, /MISSISSIPPI_BTN|\$120 Dead Pool|4\.88/);
  assert.ok(routed.includes('60.0% Folds'), 'steal breakeven 15 / (15 + 10)');

  const solved = computeValidatedSolvedSpot('straddle-calculator', q);
  assert.ok(solved.statValue.includes('100.0 Straddle BBs'));
  assert.ok(solved.statValue.includes('$225 Bomb Pot'));
  assert.ok(solved.summaryText.includes('Flop SPR 2.56'));
  assert.ok(solved.summaryText.includes('60.0% Folds'));
  assert.equal(solved.normalizedQuery.type, 'UTG_2X');

  // ?format=md must not be mistaken for a bomb pot format; `board` carries it.
  assert.equal(solveStraddleSpot({ ...q, format: 'md' }).inputs.bombFormat, 'DOUBLE_PLO4');
  assert.equal(solveStraddleSpot({ ...q, board: 'SINGLE_NLH' }).isDoubleBoard, false);
  assert.equal(solveStraddleSpot({ ...q, format: 'SINGLE_NLH' }).isDoubleBoard, false);

  // !straddle 2 5: $500 stack, 8 x $25 bomb pot = $200, (500 - 25) / 200 = 2.38.
  const bot = evaluateStreamCommand({ cmd: 'straddle', q: '2/5' }).text;
  assert.ok(bot.includes('$2/$5/$10'));
  assert.ok(bot.includes('Needs 59.5% Folds ($17 Dead)'), bot);
  assert.ok(bot.includes('$200 Dead Money, SPR 2.38'), bot);
});

test('straddle: every surface imports the module and the retired formulas are gone', () => {
  const importPath = /poker\/tools\/straddle-calculator\.mjs/;
  const surfaces = {
    page: read('pages/tools/straddle-calculator.js'),
    markdown: read('src/lib/seo/markdownIngestion.mjs'),
    solved: read('src/lib/seo/solvedSpotEngine.js'),
    mcp: read('src/lib/mcp/mcpServer.mjs'),
    cmd: read('pages/api/stream/cmd.js'),
  };
  for (const [name, src] of Object.entries(surfaces)) assert.match(src, importPath, `${name} imports the straddle module`);
  assert.doesNotMatch(surfaces.page, /\(safeVpip \/ 100\) \* 2 \* blindObj\.straddle|tableVpip|Table VPIP/);
  assert.doesNotMatch(surfaces.mcp, /openRaise3xStraddle/);
  assert.doesNotMatch(surfaces.cmd, /const bombPot8Way = bb \* 5 \* 8/);
  assert.doesNotMatch(surfaces.solved, /const bombDead = ante \* players/);
  assert.match(surfaces.page, /\{STRADDLE_MODEL_LINE\} \{STRADDLE_NOT_MODELLED_LINE\}/);
  for (const key of ['blinds', 'type', 'stack', 'limpers', 'raise', 'ante', 'players', 'board']) {
    assert.match(surfaces.page, new RegExp(`\\n\\s+${key}[:,]`), `page syncs ${key}`);
    assert.match(surfaces.page, new RegExp(`\\n\\s+${key}: \\(v\\) =>`), `page restores ${key}`);
  }
  // The hub route's live block and the body now share one ante default.
  assert.match(read('pages/api/hub-tool-markdown.js'), /normalizedQuery\.ante = query\.ante \?\? 15;/);
});

test('no emoji and no em dashes in the two modules or pages', () => {
  for (const rel of [
    'src/lib/poker/tools/rake-calculator.mjs',
    'src/lib/poker/tools/straddle-calculator.mjs',
    'src/content/tools/methods/D2.mjs',
    'src/content/corrections/D2.mjs',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /[\u2013\u2014]/, `${rel} has a dash`);
    assert.doesNotMatch(src, /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u, `${rel} has an emoji`);
  }
});
