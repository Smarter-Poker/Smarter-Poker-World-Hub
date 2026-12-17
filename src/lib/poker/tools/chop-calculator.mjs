/**
 * Final table deal (chop) math: the one place ICM chop, chip chop and the
 * save deal are computed for the calculator page, its Markdown twin, the
 * share card, the MCP tool and the stream command.
 *
 * Definitions (one each, used on every surface):
 *   - ICM chop: each player's Malmuth-Harville ICM dollar equity for the
 *     remaining prize ladder (src/lib/poker/tools/icm-calculator.mjs).
 *   - Chip chop: every player locks up the smallest remaining prize, and the
 *     money above that is split in proportion to chips.
 *   - Save deal: the save is set aside for the eventual winner and is still
 *     played for. Every prize jump above the smallest remaining prize is
 *     scaled down in the same proportion so the ladder totals the pool minus
 *     the save, and that reduced ladder is split by ICM. With no save it
 *     equals the ICM chop. The save can never exceed the money above the
 *     smallest prize.
 *
 * Not modelled: blinds, position, future hands and skill (ICM assumptions);
 * a deal is whatever the players agree to.
 */
import { icmEquities, icmMethod, parseNumberList } from './icm-calculator.mjs';

export const CHOP_DEFAULTS = Object.freeze({
  stacks: Object.freeze([450000, 320000, 210000, 120000, 80000, 50000]),
  payouts: Object.freeze([15000, 10000, 7000, 5000, 3500, 2500]),
  playerCount: 4,
  save: 1500,
});

/** Stacks and ladder used when a Markdown or stream request names none. */
export const CHOP_REFERENCE_SPOT = Object.freeze({
  stacks: Object.freeze([500000, 300000, 200000]),
  payouts: Object.freeze([50000, 30000, 20000]),
});

export const CHOP_METHOD_LINE =
  'Method: ICM Chop Is Exact Malmuth-Harville ICM; Chip Chop Splits The Money Above The Smallest Prize By Chip Share; The Save Deal Scales Every Prize Jump To Fund The Save, Then Splits By ICM. Not Modelled: Blinds, Position And Skill.';

export const SAVE_DEAL_DEFINITION =
  'The Save Is Set Aside For The Winner. Every Prize Jump Above The Smallest Remaining Prize Is Scaled Down In Proportion To Fund It, And The Reduced Ladder Is Split By ICM.';

/**
 * @param {{stacks:number[], payouts:number[], save?:number}} input One prize
 *   per remaining player, best first. Missing prizes pay 0; extra prizes are
 *   not paid and are ignored.
 */
export function solveChop({ stacks, payouts, save = 0 } = {}) {
  const liveStacks = (Array.isArray(stacks) ? stacks : []).map(Number).filter((s) => Number.isFinite(s) && s > 0);
  const n = liveStacks.length;
  if (n < 2) throw new RangeError('chop: at least two players with chips are required');
  const ladder = [];
  for (let i = 0; i < n; i += 1) {
    const p = Number(Array.isArray(payouts) ? payouts[i] : NaN);
    ladder.push(Number.isFinite(p) && p > 0 ? p : 0);
  }
  const totalChips = liveStacks.reduce((a, b) => a + b, 0);
  const totalPrizePool = ladder.reduce((a, b) => a + b, 0);
  const minPayout = Math.min(...ladder);
  const surplus = Math.max(0, totalPrizePool - minPayout * n);
  const requestedSave = Number(save);
  const saveAmount = Math.min(surplus, Math.max(0, Number.isFinite(requestedSave) ? requestedSave : 0));
  const scale = surplus > 0 ? (surplus - saveAmount) / surplus : 0;
  const saveLadder = ladder.map((p) => minPayout + (p - minPayout) * scale);

  const icm = icmEquities(liveStacks, ladder);
  const saveIcm = saveAmount > 0 ? icmEquities(liveStacks, saveLadder) : icm;
  const method = icmMethod(liveStacks);

  const players = liveStacks.map((stack, i) => {
    const chipShare = stack / totalChips;
    const chipChop = minPayout + surplus * chipShare;
    return {
      seat: i + 1,
      stack,
      chipSharePct: chipShare * 100,
      scheduledPrize: ladder[i],
      icmChop: icm[i],
      chipChop,
      saveChop: saveIcm[i],
      icmMinusChipChop: icm[i] - chipChop,
    };
  });

  return {
    playerCount: n,
    stacks: liveStacks,
    payouts: ladder,
    totalChips,
    totalPrizePool,
    minPayout,
    maxSave: surplus,
    saveAmount,
    poolAfterSave: totalPrizePool - saveAmount,
    saveLadder,
    players,
    method: method.method,
    trials: method.trials,
    methodLabel: method.label,
  };
}

/** Parse the URL / Markdown / stream form: comma lists plus a save amount. */
export function parseChopQuery({ stacks, payouts, save } = {}, { maxPlayers = 12 } = {}) {
  const parsedStacks = parseNumberList(stacks, { min: 0, strictlyAboveMin: true, max: maxPlayers });
  const parsedPayouts = parseNumberList(payouts, { min: 0 });
  const usable = parsedStacks.length >= 2 && parsedPayouts.length >= 1;
  const s = Number(save);
  return {
    stacks: usable ? parsedStacks : [...CHOP_REFERENCE_SPOT.stacks],
    payouts: usable ? parsedPayouts.slice(0, parsedStacks.length) : [...CHOP_REFERENCE_SPOT.payouts],
    save: Number.isFinite(s) && s > 0 ? s : 0,
    usedReferenceSpot: !usable,
  };
}

const money0 = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const pct1 = (n) => `${n.toFixed(1)}%`;

/**
 * Reference rows for the page, every figure computed here from the stated
 * stacks and ladder (nothing typed in).
 */
export function chopBenchmarkRows() {
  const ladder4 = CHOP_DEFAULTS.payouts.slice(0, 4);
  const equal = solveChop({ stacks: [25, 25, 25, 25], payouts: ladder4 });
  const leader = solveChop({ stacks: [55, 15, 15, 15], payouts: ladder4 });
  const headsUp = solveChop({ stacks: [2, 1], payouts: [15000, 10000] });
  const ladder3 = CHOP_DEFAULTS.payouts.slice(0, 3);
  const pool3 = ladder3.reduce((a, b) => a + b, 0);
  const withSave = solveChop({ stacks: [50, 30, 20], payouts: ladder3, save: pool3 * 0.1 });
  const ladderWords = (l) => l.map((p) => money0(p)).join(' / ');
  const share = (r, key) => pct1((r.players[0][key] / r.totalPrizePool) * 100);
  return [
    {
      scenario: `4-Handed Equal Stacks (${ladderWords(ladder4)})`,
      icmShare: `${money0(equal.players[0].icmChop)} Each (${share(equal, 'icmChop')})`,
      chipChopShare: `${money0(equal.players[0].chipChop)} Each (${share(equal, 'chipChop')})`,
      winnerBias: `${money0(Math.abs(equal.players[0].icmMinusChipChop))} Difference`,
      negotiationNote: 'Identical Stacks Produce Identical ICM And Chip Chop Numbers',
    },
    {
      scenario: `4-Handed Leader With 55% Of Chips, Others 15% Each (${ladderWords(ladder4)})`,
      icmShare: `Leader ${money0(leader.players[0].icmChop)} (${share(leader, 'icmChop')} Of Pool)`,
      chipChopShare: `Leader ${money0(leader.players[0].chipChop)} (${share(leader, 'chipChop')} Of Pool)`,
      winnerBias: `Chip Chop Pays The Leader ${money0(-leader.players[0].icmMinusChipChop)} More Than ICM`,
      negotiationNote: `Each 15% Stack Gets ${money0(leader.players[1].icmChop)} By ICM Against ${money0(leader.players[1].chipChop)} By Chip Chop`,
    },
    {
      scenario: `3-Handed 50% / 30% / 20% With A 10% Save (${ladderWords(ladder3)}, Save ${money0(withSave.saveAmount)})`,
      icmShare: `Save Deal Locks ${withSave.players.map((p) => money0(p.saveChop)).join(' / ')} (ICM With No Save: ${withSave.players.map((p) => money0(p.icmChop)).join(' / ')})`,
      chipChopShare: `${withSave.players.map((p) => money0(p.chipChop)).join(' / ')} With No Save`,
      winnerBias: `${money0(withSave.saveAmount)} Still Played For`,
      negotiationNote: 'A Save Keeps Something To Play For After The Deal',
    },
    {
      scenario: 'Heads-Up 2:1 Chip Lead ($15,000 / $10,000)',
      icmShare: `${money0(headsUp.players[0].icmChop)} Leader / ${money0(headsUp.players[1].icmChop)} Second`,
      chipChopShare: `${money0(headsUp.players[0].chipChop)} Leader / ${money0(headsUp.players[1].chipChop)} Second`,
      winnerBias: `${money0(Math.abs(headsUp.players[0].icmMinusChipChop))} Difference Heads-Up`,
      negotiationNote: 'Heads-Up, ICM Equals Chip Chop',
    },
  ];
}
