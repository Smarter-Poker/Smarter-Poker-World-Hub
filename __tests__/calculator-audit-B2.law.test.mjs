/**
 * LAW (calculator audit, batch B2): bounty-calculator, mystery-bounty-tracker,
 * 3bet-calculator and iso-calculator each take every published number from one
 * pure module under src/lib/poker/tools/, and every surface (page, Markdown,
 * solved-spot block, MCP tool, stream command) imports that module.
 *
 * Why this exists: until 2026-12-17 one PKO spot read 6,667 chips on the page,
 * 3,333 in Markdown and 10,000 from the MCP tool; the Mystery Bounty chip value
 * carried an unexplained 0.78 (page) or 0.35 (solved-spot) multiplier; the
 * 3-bet pot-odds line subtracted the open twice (35.7% for 30.3%); and the iso
 * raise was 7.0 BB or 7.5 BB depending on which surface was asked.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  bountyChipEquivalent,
  bountyReferenceRows,
  bountyStreamLine,
  requiredEquityPct,
  solveBountySpot,
  toNumber,
} from '../src/lib/poker/tools/bounty-calculator.mjs';
import {
  mysteryDrumStateRows,
  mysteryMarkdownRows,
  solveMysteryBountySpot,
} from '../src/lib/poker/tools/mystery-bounty-tracker.mjs';
import {
  THREE_BET_SIZING_RULE,
  solveThreeBetSpot,
  threeBetBenchmarkRows,
  threeBetStreamLine,
} from '../src/lib/poker/tools/3bet-calculator.mjs';
import { ISO_SIZING_RULE, isoBenchmarkRows, isoSizing, isoStreamLine } from '../src/lib/poker/tools/iso-calculator.mjs';
import {
  renderBountyCalculatorMarkdown,
  renderIsoCalculatorMarkdown,
  renderThreeBetCalculatorMarkdown,
} from '../src/lib/seo/markdownIngestion.mjs';
import { computeValidatedSolvedSpot } from '../src/lib/seo/solvedSpotEngine.js';
import { executeMcpTool } from '../src/lib/mcp/mcpServer.mjs';
import { renderHubToolMarkdown } from '../pages/api/hub-tool-markdown.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} vs ${b}`);
const mcp = async (name, args) => JSON.parse((await executeMcpTool(name, args)).content[0].text);

const SURFACES = {
  page: (slug) => `pages/tools/${slug}.js`,
  markdown: 'src/lib/seo/markdownIngestion.mjs',
  solved: 'src/lib/seo/solvedSpotEngine.js',
  mcp: 'src/lib/mcp/mcpServer.mjs',
  cmd: 'pages/api/stream/cmd.js',
  route: 'pages/api/hub-tool-markdown.js',
};
const importsModule = (rel, slug) =>
  assert.match(read(rel), new RegExp(`from '[./]+(?:src/lib/)?(?:\\.\\./)*poker/tools/${slug.replace(/[-]/g, '\\-')}\\.mjs'`), `${rel} must import poker/tools/${slug}.mjs`);

// ───────────────────────── shared parse ─────────────────────────

test('zero is a value: the parser keeps 0 and only falls back on blank or junk', () => {
  assert.equal(toNumber(0, 100), 0);
  assert.equal(toNumber('0', 100), 0);
  assert.equal(toNumber('', 100), 100);
  assert.equal(toNumber(undefined, 100), 100);
  assert.equal(toNumber('abc', 100), 100);
  // A $0 target bounty is a real input: no bounty chips, plain pot odds.
  const s = solveBountySpot({ targetBounty: 0, pot: 15000, call: 10000 });
  assert.equal(s.chipEquivalent, 0);
  close(s.adjustedRequiredEquityPct, 40);
});

// ───────────────────────── bounty-calculator ─────────────────────────

test('bounty: chips = cash won now / dollars per chip, with retained bounty priced into a chip, against an independent event-total reference', () => {
  // Independent reference: build the whole event and value the cash at the
  // event's dollars per chip, instead of the per-entry shortcut the module uses.
  const events = [
    { entries: 437, startStack: 20000, regularPerEntry: 50, target: 50, nowPct: 50 },
    { entries: 1200, startStack: 30000, regularPerEntry: 92, target: 340, nowPct: 50 },
    { entries: 61, startStack: 12500, regularPerEntry: 27.5, target: 75, nowPct: 100 },
  ];
  for (const e of events) {
    const totalPool = e.entries * e.regularPerEntry;
    const totalChips = e.entries * e.startStack;
    const cash = (e.target * e.nowPct) / 100;
    const chipsThatCashBuys = (cash / totalPool) * totalChips; // share of the pool, taken in chips
    close(bountyChipEquivalent({ bountyCashNow: cash, regularPoolDollars: totalPool, totalChipsInPlay: totalChips }), chipsThatCashBuys, 1e-6);
    // The solved spot prices a chip on the regular pool PLUS the bounty money
    // not paid on elimination (starting bounty 50 x (1 - share paid now) per
    // entry), built here from event totals.
    const retainedTotal = e.entries * 50 * (1 - e.nowPct / 100);
    const withRetained = (cash / (totalPool + retainedTotal)) * totalChips;
    const s = solveBountySpot({ startStack: e.startStack, startBounty: 50, targetBounty: e.target, regularPerEntry: e.regularPerEntry, immediateSharePct: e.nowPct });
    close(s.chipEquivalentExact, withRetained, 1e-6);
  }
});

test('bounty: a standard PKO starting bounty is one third of a starting stack on every surface, by derivation', () => {
  // $100 50/50 PKO, 20,000 stack: $50 to the pool, $50 on the head, $25 paid now,
  // $25 stays attached to chips. 25 / ((50 + 25) / 20000) = 6,666.67 -> 6,667.
  // The audit found three surfaces showing 6,667, 3,333 and 10,000 for one spot.
  const s = solveBountySpot({ startStack: 20000, startBounty: 50, targetBounty: 50, pot: 12000, call: 10000 });
  assert.equal(s.chipEquivalent, 6667);
  close(s.chipEquivalentPctOfStartStack, 100 / 3, 1e-9);
  // A different split moves it: 70% of the buy-in to the regular pool gives
  // 25 / ((70 + 25) / 20000) = 5,263.
  assert.equal(solveBountySpot({ startStack: 20000, startBounty: 50, targetBounty: 50, regularPerEntry: 70 }).chipEquivalent, 5263);
  // Required equity: 10000 / (12000 + 10000 + 6667) = 34.883%.
  close(s.adjustedRequiredEquityPct, (10000 / 28667) * 100);
  close(requiredEquityPct(10000, 12000, 0), (10000 / 22000) * 100);
  // A flat knockout pays the whole $50 now and retains nothing: 50 / (50 / 20000) = 20,000.
  assert.equal(solveBountySpot({ startStack: 20000, startBounty: 50, targetBounty: 50, immediateSharePct: 100 }).chipEquivalent, 20000);
});

test('bounty: every surface returns the module number for one spot', async () => {
  const q = { startStack: '20000', startBounty: '50', targetBounty: '200', pot: '35000', call: '25000' };
  const s = solveBountySpot({ startStack: 20000, startBounty: 50, targetBounty: 200, pot: 35000, call: 25000 });
  assert.equal(s.chipEquivalent, 26667); // 100 / ((50 + 25) / 20000)
  const chipText = `${s.chipEquivalent.toLocaleString('en-US')}`;

  const md = renderBountyCalculatorMarkdown(q);
  assert.ok(md.includes(`Chip-Equivalent Bounty Value**: ${chipText} Chips`));
  assert.ok(md.includes(`Bounty-Adjusted Required Equity**: ${s.adjustedRequiredEquityPct.toFixed(1)}%`));

  // The shared-link route passes the page's own URL keys through.
  const routeMd = renderHubToolMarkdown('/tools/bounty-calculator', q);
  assert.ok(routeMd.includes(`Chip-Equivalent Bounty Value**: ${chipText} Chips`));
  assert.ok(routeMd.includes('Tournament Starting Stack**: 20,000 Chips'));
  // The stale default-stack figure (3,333 chips for any link) is gone: the route shows this link's own number.
  assert.ok(!routeMd.includes('Value**: 3,333 Chips'));

  const solved = computeValidatedSolvedSpot('bounty-calculator', q);
  assert.ok(solved.statValue.includes(`+${chipText} Chips`));

  // MCP input is the cash paid now ($100 of the $200 head).
  const json = await mcp('calculate_bounty_chip_equity', { bounty_dollars: 100, regular_pool_buyin: 50, retained_bounty_dollars: 25, starting_stack: 20000, pot_chips: 35000, call_chips: 25000 });
  assert.equal(json.bounty_chip_equivalent, s.chipEquivalent);
  close(json.bounty_adjusted_required_equity_percent, Number(s.adjustedRequiredEquityPct.toFixed(2)));
  // Event totals give the same answer as the per-entry form.
  const totals = await mcp('calculate_bounty_chip_equity', { bounty_dollars: 100, regular_prize_pool_dollars: 50 * 800, retained_bounty_dollars: 25 * 800, total_chips_in_play: 20000 * 800 });
  assert.equal(totals.bounty_chip_equivalent, s.chipEquivalent);

  assert.ok(bountyStreamLine({ targetBounty: 200, startStack: 20000, regularPerEntry: 50 }).includes('+26,667 Chips'));
});

test('bounty: reference rows are generated and the retired constants are gone', () => {
  for (const row of bountyReferenceRows()) {
    close(row.chipEquivalentExact, (row.targetBounty * 0.5) / ((50 + 25) / 20000), 1e-6);
  }
  const page = read(SURFACES.page('bounty-calculator'));
  assert.ok(!page.includes('safeStartStack / 3'));
  assert.ok(!page.includes('PKO_STAGE_CONVERSIONS'));
  assert.ok(!page.includes('7,400 Chips'));
  assert.ok(!/Worth Exactly 33\.3%/.test(page));
  assert.ok(page.includes('BOUNTY_MODEL_LINE'));
  assert.ok(!read(SURFACES.solved).includes('startStack / 3'));
  assert.ok(!read(SURFACES.markdown).includes('(safeStartStack / 3)'));
  assert.ok(!read(SURFACES.mcp).includes('(bountyDollars / regularBuyin) * startingStack'));
  assert.ok(!read(SURFACES.cmd).includes('33% Of Starting Stack'));
  for (const rel of [SURFACES.page('bounty-calculator'), SURFACES.markdown, SURFACES.solved, SURFACES.mcp, SURFACES.cmd]) {
    importsModule(rel, 'bounty-calculator');
  }
  // Every input the page restores from the URL is written back.
  for (const key of ['startStack', 'startBounty', 'targetBounty', 'regular', 'nowPct', 'pot', 'call']) {
    assert.match(page, new RegExp(`\\b${key}: \\(v\\) =>`), `bounty page restores ${key}`);
  }
  assert.match(page, /regular: regularPerEntry,\s+nowPct: immediateSharePct,/);
});

// ───────────────────────── mystery-bounty-tracker ─────────────────────────

test('mystery: envelope average, top-pull chance and chip value match hand arithmetic', () => {
  // Default preset: $200,000 / 40 envelopes = $5,000. 1,000 entries x 40,000 = 40,000,000
  // chips; 1,000 x $300 = $300,000 regular pool; $0.0075 per chip; 5000 / 0.0075 = 666,666.67.
  const s = solveMysteryBountySpot({ pool: 200000, envelopes: 40, topBounty: 50000, players: 1000, startChips: 40000, fee: 300, pot: 140000, call: 100000 });
  close(s.avgEnvelopeDollars, 5000);
  close(s.topPullProbPct, 2.5);
  assert.equal(s.chipEquivalent, 666667);
  assert.notEqual(s.chipEquivalent, 520000); // the retired x0.78
  assert.notEqual(s.chipEquivalent, 233333); // the retired x0.35
  // Required equity on the entered pot and call: 100000 / (140000 + 100000 + 666667).
  close(s.standardRequiredEquityPct, (100000 / 240000) * 100);
  close(s.adjustedRequiredEquityPct, (100000 / 906667) * 100, 1e-9);
  // The tile follows the user's pot and call, not a hidden spot.
  const other = solveMysteryBountySpot({ pool: 200000, envelopes: 40, players: 1000, startChips: 40000, fee: 300, pot: 60000, call: 30000 });
  close(other.standardRequiredEquityPct, (30000 / 90000) * 100);
  close(other.adjustedRequiredEquityPct, (30000 / (90000 + 666667)) * 100);
  // Pulling the top prize removes it and one envelope: 150,000 / 39.
  const pulled = solveMysteryBountySpot({ pool: 200000, envelopes: 40, topBounty: 50000, topPulled: true });
  close(pulled.avgEnvelopeDollars, 150000 / 39);
  assert.equal(pulled.topPullProbPct, 0);
});

test('mystery: chip value goes through the same shared function as the bounty calculator', () => {
  const s = solveMysteryBountySpot({ pool: 91000, envelopes: 13, players: 321, startChips: 25000, fee: 180 });
  close(
    s.chipEquivalentExact,
    bountyChipEquivalent({ bountyCashNow: 91000 / 13, regularPoolDollars: 321 * 180, totalChipsInPlay: 321 * 25000 })
  );
  assert.match(read('src/lib/poker/tools/mystery-bounty-tracker.mjs'), /import \{[^}]*bountyChipEquivalent[^}]*\} from '\.\/bounty-calculator\.mjs'/);
});

test('mystery: page, solved-spot, MCP, Markdown table and stream command agree', async () => {
  const s = solveMysteryBountySpot({ pool: 200000, envelopes: 40, topBounty: 50000, players: 1000, startChips: 40000, fee: 300 });
  const solved = computeValidatedSolvedSpot('mystery-bounty-tracker', { pool: '200000', envelopes: '40', players: '1000', startChips: '40000', fee: '300' });
  assert.ok(solved.statValue.includes('+666,667 Chips'));
  const json = await mcp('calculate_mystery_bounty_live_pool', {
    remaining_bounty_pool_dollars: 200000,
    envelopes_remaining: 40,
    regular_prize_pool_remaining_dollars: 300000,
    total_chips_in_play: 40000000,
    pot_chips: 140000,
    call_chips: 100000,
  });
  assert.equal(json.bounty_chip_equivalence, s.chipEquivalent);
  assert.equal(json.average_envelope_ev_dollars, 5000);
  close(json.bounty_adjusted_required_equity_percent, Number(((100000 / 906667) * 100).toFixed(2)));

  // Markdown benchmark rows: 10,000 stack and $500 per entry is 20 chips per dollar.
  const rows = mysteryMarkdownRows();
  assert.deepEqual(rows.map((r) => r.chipEquivalent), [180000, 100000, 20000]);
  const routeMd = renderHubToolMarkdown('/tools/mystery-bounty-tracker', {});
  for (const r of rows) {
    assert.ok(routeMd.includes(`**${r.adjustedRequiredEquityPct.toFixed(1)}%**`), `route table carries ${r.adjustedRequiredEquityPct.toFixed(1)}%`);
    close(r.adjustedRequiredEquityPct, (150000 / (175000 + 150000 + r.chipEquivalent)) * 100);
  }
  // The typed-in column that fit no spot is gone.
  assert.ok(!routeMd.includes('11.8% Required Equity') && !routeMd.includes('34.8% Required Equity'));
  for (const row of mysteryDrumStateRows()) close(row.avgEnvelopeDollars, row.activePool / row.activeEnvelopes);

  const page = read(SURFACES.page('mystery-bounty-tracker'));
  assert.ok(!page.includes('* 0.78'));
  assert.ok(!page.includes('safeStartChips * 3.5'));
  assert.ok(page.includes('MYSTERY_MODEL_LINE'));
  assert.match(page, /pot: potChips, call: callChips \}/);
  assert.ok(!read(SURFACES.solved).includes('chipPerDollar * 0.35'));
  for (const rel of [SURFACES.page('mystery-bounty-tracker'), SURFACES.solved, SURFACES.mcp, SURFACES.cmd, SURFACES.route]) {
    importsModule(rel, 'mystery-bounty-tracker');
  }
});

// ───────────────────────── 3bet-calculator ─────────────────────────

test('3-bet: pot odds are call / (pot before the call + call), checked by counting every chip', () => {
  // Independent reference: put each player's chips on the table and count them.
  const countChips = ({ open, callers, threeBet }) => {
    const blinds = 1.5;
    const openerIn = threeBet; // the opener has matched the 3-bet
    const heroIn = threeBet;
    const coldCallersIn = callers * open; // they folded after calling the open
    const finalPot = blinds + openerIn + heroIn + coldCallersIn;
    return ((threeBet - open) / finalPot) * 100;
  };
  // The audit table: page showed 35.7 / 39.5 / 34.9 / 35.2.
  const cases = [
    [{ open: 2.5, callers: 0, pos: 'IP', stack: 100 }, 7.5, 5 / 16.5],
    [{ open: 2.5, callers: 0, pos: 'OOP', stack: 100 }, 10, 7.5 / 21.5],
    [{ open: 2.5, callers: 1, pos: 'IP', stack: 100 }, 10, 7.5 / 24],
    [{ open: 4, callers: 2, pos: 'IP', stack: 100 }, 20, 16 / 49.5],
  ];
  for (const [input, size, odds] of cases) {
    const s = solveThreeBetSpot(input);
    assert.equal(s.threeBetBb, size);
    close(s.potOddsOfferedPct, odds * 100);
    close(s.potOddsOfferedPct, countChips({ ...input, threeBet: size }));
  }
  assert.equal(solveThreeBetSpot({ open: 2.5, pos: 'IP' }).potOddsOfferedPct.toFixed(1), '30.3');
  assert.notEqual(solveThreeBetSpot({ open: 2.5, pos: 'IP' }).potOddsOfferedPct.toFixed(1), '35.7');
});

test('3-bet: MDF, flop pot and SPR are the stated arithmetic', () => {
  for (const open of [2, 2.5, 3, 4.5]) {
    for (const callers of [0, 1, 3]) {
      for (const pos of ['IP', 'OOP']) {
        for (const stack of [40, 100, 200]) {
          const s = solveThreeBetSpot({ open, callers, pos, stack });
          const R = THREE_BET_SIZING_RULE;
          const mult = (pos === 'IP' ? 3 : 4) + callers + (stack >= R.deepStackBb ? 0.5 : 0);
          assert.equal(s.threeBetBb, Math.min(stack, Math.round(open * mult * 2) / 2));
          const dead = 1.5 + open + callers * open;
          close(s.villainMdfPct, (dead / (dead + s.threeBetBb)) * 100);
          close(s.breakEvenFoldEquityPct + s.villainMdfPct, 100);
          close(s.flopPotIfCalled, dead - open + 2 * s.threeBetBb);
          close(s.flopSprIfCalled, (stack - s.threeBetBb) / s.flopPotIfCalled);
        }
      }
    }
  }
});

test('3-bet: benchmark table, Markdown, solved-spot and stream command come from the module', () => {
  const rows = threeBetBenchmarkRows();
  // Regenerated columns (the typed-in table had 29.4 / 33.3 / 31.9 / 35.7 / 32.3 and 40.0 / 33.3 / 36.4 / 31.0 / 35.0).
  assert.deepEqual(rows.map((r) => r.potOddsOfferedPct.toFixed(1)), ['30.3', '34.9', '31.3', '34.5', '32.3']);
  assert.deepEqual(rows.map((r) => r.villainMdfPct.toFixed(1)), ['34.8', '28.6', '39.4', '34.2', '40.3']);

  // Shared link with the page's own keys.
  const routeMd = renderHubToolMarkdown('/tools/3bet-calculator', { open: '4', callers: '2', pos: 'IP', stack: '100' });
  assert.ok(routeMd.includes('Against A 4 BB Preflop Open And 2 Cold-Callers'));
  assert.ok(routeMd.includes('3-Bet To 20.0 BB'));
  assert.ok(routeMd.includes('40.3% Minimum Defense Frequency'));
  assert.ok(!routeMd.includes('69.0% - 71.0%'));
  // The older renderer names keep working as aliases.
  const aliasMd = renderThreeBetCalculatorMarkdown({ openSize: 3, threeBetSize: 10.5 });
  assert.ok(aliasMd.includes('Against A 3 BB Preflop Open'));
  assert.ok(aliasMd.includes('A 3-Bet To 10.5 BB'));
  assert.ok(aliasMd.includes('70.0% Break-Even Bluff Fold Equity')); // 10.5 / (10.5 + 4.5)

  const solved = computeValidatedSolvedSpot('3bet-calculator', { open: '2.5', callers: '1', pos: 'OOP', stack: '100' });
  const s = solveThreeBetSpot({ open: 2.5, callers: 1, pos: 'OOP', stack: 100 });
  assert.ok(solved.statValue.includes(`${s.threeBetBb.toFixed(1)} BB 3-Bet`));
  assert.ok(solved.statValue.includes(`${s.villainMdfPct.toFixed(1)}% Villain MDF`));
  assert.ok(threeBetStreamLine().includes('7.5BB, 65.2% Break-Even Fold Equity'));

  const page = read(SURFACES.page('3bet-calculator'));
  assert.ok(!page.includes('callNeededByOpener - safeOpen'));
  assert.ok(!page.includes("potOddsOffered: '29.4% Equity Required'"));
  assert.ok(page.includes('threeBetBenchmarkRows()'));
  assert.ok(page.includes('Standard Sizing Rule'));
  assert.ok(!page.includes('Solver-Approved'));
  for (const rel of [SURFACES.page('3bet-calculator'), SURFACES.markdown, SURFACES.solved, SURFACES.cmd]) {
    importsModule(rel, '3bet-calculator');
  }
});

// ───────────────────────── iso-calculator ─────────────────────────

test('iso: one sizing function, checked against the rule written out by hand', () => {
  for (const env of ['online', 'live']) {
    for (const pos of ['IP', 'OOP']) {
      for (let limpers = 1; limpers <= 8; limpers += 1) {
        for (const stackBb of [60, 100, 150, 250]) {
          const s = isoSizing({ limpers, pos, env, stackBb });
          let size = env === 'live' ? 4 : 3;
          size += limpers;
          if (pos === 'OOP') size += env === 'live' ? 1.5 : 1;
          if (stackBb >= ISO_SIZING_RULE.deepStackBb) size += 0.5;
          assert.equal(s.isoBb, Math.min(stackBb, size));
          const pot = 2 * s.isoBb + (limpers - 1) + (pos === 'IP' ? 1.5 : 0.5);
          close(s.flopPotBb, pot);
          close(s.spr, (stackBb - s.isoBb) / pot);
        }
      }
    }
  }
});

test('iso: the audit examples read the same on every surface', async () => {
  // 2 limpers, out of position, live, 100 BB: 4 + 2 + 1.5 = 7.5 BB; pot 15 + 1 + 0.5 = 16.5; SPR 92.5 / 16.5 = 5.61.
  const s = isoSizing({ limpers: 2, pos: 'OOP', env: 'live', stackBb: 100 });
  assert.equal(s.isoBb, 7.5);
  assert.equal(s.flopPotBb, 16.5);
  assert.equal(s.spr.toFixed(2), '5.61');

  // MCP gave 7.0 / 15.5 / 6.00; and it ignored out_of_position entirely.
  const byFlag = await mcp('calculate_preflop_isolation_raise', { limpers: 2, out_of_position: true, environment: 'live' });
  const byPosition = await mcp('calculate_preflop_isolation_raise', { limpers: 2, position: 'OOP', environment: 'live' });
  for (const json of [byFlag, byPosition]) {
    assert.equal(json.position, 'OOP');
    assert.equal(json.optimal_iso_raise_bb, 7.5);
    assert.equal(json.standard_rule_iso_raise_bb, 7.5);
    assert.equal(json.projected_heads_up_flop_pot_bb, 16.5);
    assert.equal(json.effective_flop_spr, 5.61);
  }
  assert.equal((await mcp('calculate_preflop_isolation_raise', { limpers: 2, environment: 'live' })).position, 'IP');

  // Stream command gave pot 11.5 / SPR 8.3 for 1 limper out of position online; the rule gives 10.5 / 9.05.
  const line = isoStreamLine({ limpers: 1, pos: 'OOP', env: 'online' });
  assert.ok(line.includes('HU Flop Pot = 10.5BB (SPR 9.05 @ 100BB)'));

  // The route forwards env, so an online link is no longer summarised as live.
  const routeMd = renderHubToolMarkdown('/tools/iso-calculator', { limpers: '1', pos: 'OOP', stack: '100', env: 'online', bb: '2' });
  assert.ok(routeMd.includes('3.0 BB Base + 1.0 BB Limper + 1.0 BB OOP = 5.0 BB'));
  assert.ok(routeMd.includes('(OOP, Online, 100 BB Stack)'));
  const solved = computeValidatedSolvedSpot('iso-calculator', { limpers: '2', pos: 'OOP', stack: '100', env: 'live', bb: '5' });
  assert.ok(solved.statValue.startsWith('7.5 BB'));
  assert.ok(solved.statValue.includes('5.61 SPR'));
});

test('iso: both tables are generated and the retired formulas are gone', () => {
  const rows = isoBenchmarkRows();
  // Row 4 was typed in as 20.5 BB / 4.46; the rule gives 19.5 BB / 4.69.
  const row4 = rows.find((r) => r.limpers === 3 && r.pos === 'OOP' && r.env === 'live');
  assert.equal(row4.flopPotBb, 19.5);
  assert.equal(row4.spr.toFixed(2), '4.69');

  const md = renderIsoCalculatorMarkdown();
  // Markdown rows 1, 2 and 4 were wrong (9.5 SPR; 11.0 BB / 8.1; 7.0 BB / 16.0 / 5.8).
  assert.ok(md.includes('| 4.0 BB | 9.5 BB | 10.11 SPR |'));
  assert.ok(md.includes('| 5.0 BB | 10.5 BB | 9.05 SPR |'));
  assert.ok(md.includes('| 7.5 BB ($22.50) | 16.5 BB ($49.50) | 5.61 SPR |'));
  assert.ok(!md.includes('8.1 SPR') && !md.includes('5.8 SPR'));
  assert.ok(md.includes('Standard Sizing Rule'));

  const page = read(SURFACES.page('iso-calculator'));
  assert.ok(!page.includes("headsUpFlopPot: '20.5 BB'"));
  assert.ok(!page.includes('const oopPenaltyBb'));
  assert.ok(page.includes('isoBenchmarkRows()'));
  assert.ok(page.includes('Standard Sizing Rule ISO Raise'));
  assert.ok(!page.includes('Solver-Approved'));
  assert.ok(!read(SURFACES.mcp).includes("const oopTaxBb = position === 'OOP' ? 1.0 : 0.0;"));
  assert.ok(!read(SURFACES.cmd).includes('const isoBb = 3 + limpers'));
  assert.ok(!read(SURFACES.solved).includes("const oopBb = pos === 'IP' ? 0 : env === 'live' ? 1.5 : 1.0;"));
  assert.match(read(SURFACES.route), /normalizedQuery\.env = query\.env \?\? 'live';/);
  for (const rel of [SURFACES.page('iso-calculator'), SURFACES.markdown, SURFACES.solved, SURFACES.mcp, SURFACES.cmd]) {
    importsModule(rel, 'iso-calculator');
  }
});

// ───────────────────────── records ─────────────────────────

test('method and correction records exist for all four tools', async () => {
  const methods = (await import('../src/content/tools/methods/B2.mjs')).default;
  const corrections = (await import('../src/content/corrections/B2.mjs')).default;
  for (const slug of ['bounty-calculator', 'mystery-bounty-tracker', '3bet-calculator', 'iso-calculator']) {
    assert.ok(methods[slug]?.method && methods[slug]?.notModelled, `methods record for ${slug}`);
    assert.ok(methods[slug].method.length < 220 && methods[slug].notModelled.length < 220);
    assert.ok(corrections.some((c) => c.affected.includes(`/tools/${slug}`)), `correction for ${slug}`);
  }
  for (const c of corrections) {
    assert.equal(c.date, '2026-12-17');
    assert.equal(c.guard, '__tests__/calculator-audit-B2.law.test.mjs');
  }
});
