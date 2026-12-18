/**
 * Multiway all-in: pots, per-pot equity and net EV. The one place this math
 * is computed.
 *
 * POTS (exact arithmetic, any number of players):
 *   Sort the distinct stack sizes. Each layer between two sizes forms a pot
 *   worth (layer height) x (players who have that many chips). A layer only
 *   one player reaches is not a pot: it is returned as an uncalled bet. Dead
 *   money (blinds, antes) goes into the main pot.
 *
 * EQUITY IN EACH POT:
 *   A pot is won by the best hand AMONG THE PLAYERS ELIGIBLE FOR IT. That is
 *   a different question for every pot, and it cannot be recovered from the
 *   all-player equities: with AA, KK and QQ all-in, KK has about 19% of the
 *   three-way pot but beats QQ alone about 81% of the time.
 *
 *   - Cards mode (exact): every remaining board is dealt once; on each board
 *     every pot goes to the best eligible hand (ties split).
 *   - Manual mode: the caller types one set of equities PER POT. A side pot
 *     with no equities entered is reported as unknown, never guessed. The
 *     old behaviour (rescaling the main-pot equities) is gone.
 *
 * Left out: betting order and fold equity (everyone is already all-in),
 * rake, bounties and tournament ICM (EV is in chips).
 */
import { parseCardList, forEachRunout, findDuplicateCards, cardLabel } from './exactShowdown.mjs';
import { numberOr } from './outs-calculator.mjs';

export const MULTIWAY_MAX_PLAYERS = 6;

/**
 * Build the pots from stacks.
 * @returns {{pots:Array<{amount:number,eligible:number[],layer:number}>,uncalled:number[],risked:number[]}}
 */
export function buildPots(stacks, dead = 0) {
  const n = stacks.length;
  const levels = [...new Set(stacks)].sort((a, b) => a - b);
  const pots = [];
  const uncalled = new Array(n).fill(0);
  let prev = 0;
  for (const level of levels) {
    const eligible = [];
    for (let i = 0; i < n; i++) if (stacks[i] >= level) eligible.push(i);
    const layer = level - prev;
    if (eligible.length === 1) uncalled[eligible[0]] += layer;
    else pots.push({ amount: layer * eligible.length, eligible, layer });
    prev = level;
  }
  if (pots.length) pots[0].amount += Math.max(0, dead);
  return { pots, uncalled, risked: stacks.map((s, i) => s - uncalled[i]) };
}

function cleanStacks(players) {
  return players.map((p) => Math.max(0, numberOr(p?.stack, 0)));
}

/**
 * Solve a multiway all-in.
 *
 * @param {object} spot
 * @param {Array<{stack:number,cards?:string|number[]}>} spot.players
 * @param {number} [spot.dead] Dead money in the main pot.
 * @param {string|number[]} [spot.board] Known board cards (cards mode).
 * @param {'holdem'|'omaha'|'short_deck'} [spot.game]
 * @param {number[][]} [spot.potEquities] Manual mode: for pot k, the equity
 *   (percent or fraction, any scale) of each player eligible for that pot,
 *   in player order. Missing entries leave that pot unknown.
 */
export function solveMultiwayAllIn({ players = [], dead = 0, board = '', game = 'holdem', potEquities } = {}) {
  const n = players.length;
  if (n < 2 || n > MULTIWAY_MAX_PLAYERS) {
    return { valid: false, error: `Enter Between 2 And ${MULTIWAY_MAX_PLAYERS} Players` };
  }
  const stacks = cleanStacks(players);
  if (stacks.some((s) => s <= 0)) return { valid: false, error: 'Every Stack Must Be Above Zero' };
  const d = Math.max(0, numberOr(dead, 0));
  const { pots, uncalled, risked } = buildPots(stacks, d);

  const anyCards = players.some((p) => p?.cards !== undefined && p.cards !== null && String(p.cards).trim() !== '');
  let mode = 'manual';
  let boards = 0;
  // shares[k][i] = share (0 to 1) of pot k that goes to player i, or null when unknown.
  let shares = pots.map(() => null);
  let overall = null;

  if (anyCards) {
    const need = game === 'omaha' ? 4 : 2;
    const parsed = players.map((p) => (Array.isArray(p.cards) ? { cards: p.cards, invalid: [] } : parseCardList(p.cards)));
    const b = Array.isArray(board) ? { cards: board, invalid: [] } : parseCardList(board);
    const bad = [...b.invalid, ...parsed.flatMap((h) => h.invalid)];
    if (bad.length) return { valid: false, error: `Unreadable Card: ${bad[0]}` };
    if (parsed.some((h) => h.cards.length !== need)) {
      return { valid: false, error: `Enter Exactly ${need} Hole Cards For Every Player (For Example As Ah), Or Clear All Hands To Type Equities` };
    }
    if (b.cards.length > 5 || b.cards.length === 1 || b.cards.length === 2) {
      return { valid: false, error: 'The Board Must Be Empty Or Hold 3, 4 Or 5 Cards' };
    }
    const dup = findDuplicateCards(b.cards, ...parsed.map((h) => h.cards));
    if (dup.length) return { valid: false, error: `Each Card Can Appear Only Once: ${dup.map(cardLabel).join(' ')} Is Used More Than Once` };

    mode = 'exact';
    const tally = pots.map(() => new Float64Array(n));
    const all = new Float64Array(n);
    boards = forEachRunout({ hands: parsed.map((h) => h.cards), board: b.cards, game }, (scores) => {
      for (let k = 0; k < pots.length; k++) {
        const el = pots[k].eligible;
        let best = -1;
        let count = 0;
        for (let j = 0; j < el.length; j++) {
          const s = scores[el[j]];
          if (s > best) { best = s; count = 1; } else if (s === best) count++;
        }
        const part = 1 / count;
        for (let j = 0; j < el.length; j++) if (scores[el[j]] === best) tally[k][el[j]] += part;
      }
      let best = -1;
      let count = 0;
      for (let i = 0; i < n; i++) { if (scores[i] > best) { best = scores[i]; count = 1; } else if (scores[i] === best) count++; }
      for (let i = 0; i < n; i++) if (scores[i] === best) all[i] += 1 / count;
    });
    shares = tally.map((t) => Array.from(t, (x) => x / boards));
    overall = Array.from(all, (x) => x / boards);
  } else if (Array.isArray(potEquities)) {
    shares = pots.map((pot, k) => {
      const given = potEquities[k];
      if (!Array.isArray(given)) return null;
      const vals = pot.eligible.map((_, j) => numberOr(given[j], NaN));
      if (vals.some((v) => !Number.isFinite(v) || v < 0)) return null;
      const sum = vals.reduce((a, c) => a + c, 0);
      if (sum <= 0) return null;
      const out = new Array(n).fill(0);
      pot.eligible.forEach((i, j) => { out[i] = vals[j] / sum; });
      return out;
    });
    if (shares[0]) overall = shares[0];
  }

  const results = players.map((p, i) => {
    const potEv = pots.map((pot, k) => (!pot.eligible.includes(i) ? 0 : shares[k] ? shares[k][i] * pot.amount : null));
    const known = potEv.every((x) => x !== null);
    const gross = known ? potEv.reduce((a, c) => a + c, 0) : null;
    return {
      index: i,
      stack: stacks[i],
      risked: risked[i],
      uncalled: uncalled[i],
      overallEquity: overall ? overall[i] : null,
      potEquity: pots.map((pot, k) => (pot.eligible.includes(i) && shares[k] ? shares[k][i] : null)),
      potEv,
      grossEv: gross,
      netEv: known ? gross - risked[i] : null,
    };
  });

  return {
    valid: true,
    mode,
    exact: mode === 'exact',
    boards,
    dead: d,
    pots: pots.map((pot, k) => ({ ...pot, name: k === 0 ? 'Main Pot' : `Side Pot ${k}`, known: Boolean(shares[k]) })),
    totalContested: pots.reduce((a, p) => a + p.amount, 0),
    uncalled,
    players: results,
    complete: results.every((r) => r.netEv !== null),
  };
}

/** Input convention: the three-way spots the reference table shows (no shared suits). */
export const MULTIWAY_BENCHMARK_SPOTS = Object.freeze([
  Object.freeze({ id: 'aa_kk_qq', matchup: 'AA Vs KK Vs QQ', names: ['AA', 'KK', 'QQ'], cards: ['As Ah', 'Kd Kc', 'Qh Qs'] }),
  Object.freeze({ id: 'aa_aks_jj', matchup: 'AA Vs AKs Vs JJ', names: ['AA', 'AKs', 'JJ'], cards: ['As Ah', 'Ad Kd', 'Jc Jh'] }),
  Object.freeze({ id: 'ako_qq_jts', matchup: 'AKo Vs QQ Vs JTs', names: ['AKo', 'QQ', 'JTs'], cards: ['As Kh', 'Qd Qc', 'Jh Th'] }),
  Object.freeze({ id: 'tt_aqs_kqo', matchup: 'TT Vs AQs Vs KQo', names: ['TT', 'AQs', 'KQo'], cards: ['Ts Tc', 'Ad Qd', 'Kh Qs'] }),
]);

/**
 * Reference rows: exact three-way equity for each spot, and the exact
 * equity of the second hand against the third alone (the side pot they
 * would contest if the first hand were the short stack).
 */
export function multiwayBenchmarkRows(spots = MULTIWAY_BENCHMARK_SPOTS) {
  return spots.map((spot) => {
    // Stacks 1 / 2 / 2 make a main pot for all three and a side pot for hands 2 and 3.
    const r = solveMultiwayAllIn({ players: spot.cards.map((cards, i) => ({ stack: i === 0 ? 1 : 2, cards })) });
    const pct = (x) => (x * 100).toFixed(2);
    return {
      id: spot.id,
      matchup: `${spot.matchup} (3-Way All-In Pre-Flop)`,
      cards: spot.cards.join(' / '),
      boards: r.boards,
      equities: r.players.map((p) => p.overallEquity),
      p1Eq: `${pct(r.players[0].overallEquity)}% (${spot.names[0]})`,
      p2Eq: `${pct(r.players[1].overallEquity)}% (${spot.names[1]})`,
      p3Eq: `${pct(r.players[2].overallEquity)}% (${spot.names[2]})`,
      sideEquity: r.players[1].potEquity[1],
      sidePotDynamic: `If ${spot.names[0]} Is The Short Stack, ${spot.names[1]} Wins The Side Pot Against ${spot.names[2]} ${pct(r.players[1].potEquity[1])}% Of The Time (${spot.names[2]} ${pct(r.players[2].potEquity[1])}%)`,
    };
  });
}

export const MULTIWAY_METHOD_LINE_EXACT =
  'Method: Every Remaining Board Is Dealt Once; Each Pot Goes To The Best Hand Among Only The Players Eligible For It. Not Modelled: Fold Equity, Rake, Bounties, ICM.';
export const MULTIWAY_METHOD_LINE_MANUAL =
  'Method: Pot Sizes Are Exact; Equities Are The Numbers You Typed, One Set Per Pot. A Side Pot With No Equity Entered Is Left Blank. Enter Hole Cards For An Exact Answer. Not Modelled: Fold Equity, Rake, Bounties, ICM.';

/**
 * The page's URL keys -> one solved three-way spot. Used by the share card
 * and the Markdown route so a shared link shows the page's own numbers.
 *   p1..p3 stacks, h1..h3 hole cards, eq1..eq3 main-pot equities (manual),
 *   side = Side Pot 1 equity of the lower-numbered eligible player (manual),
 *   dead = dead money.
 */
export function solveThreeWayQuery(q = {}) {
  const stacks = [numberOr(q.p1, 35), numberOr(q.p2, 80), numberOr(q.p3, 110)].map((s) => Math.max(1, s));
  const hands = [q.h1, q.h2, q.h3].map((h) => String(h ?? '').trim());
  const hasEq = q.eq1 !== undefined || q.eq2 !== undefined || q.eq3 !== undefined;
  const hasCards = hands.some(Boolean);
  const dead = Math.max(0, numberOr(q.dead, 2.5));
  if (hasCards) return solveMultiwayAllIn({ dead, players: stacks.map((stack, i) => ({ stack, cards: hands[i] })) });
  if (!hasEq) return solveMultiwayAllIn({ dead, players: stacks.map((stack) => ({ stack })) });
  const sideGiven = q.side !== undefined && q.side !== '' && Number.isFinite(Number(q.side));
  return solveMultiwayAllIn({
    dead,
    players: stacks.map((stack) => ({ stack })),
    potEquities: [
      [numberOr(q.eq1, 0), numberOr(q.eq2, 0), numberOr(q.eq3, 0)],
      sideGiven ? [Number(q.side), 100 - Number(q.side)] : null,
    ],
  });
}

const signed = (x) => (x === null ? 'Not Entered' : `${x >= 0 ? '+' : ''}${x.toFixed(2)}`);

/** Plain-text lines describing a solved spot (Markdown bullets). */
export function multiwaySpotLines(r, unit = 'BB') {
  if (!r.valid) return [`- Input Not Accepted: ${r.error}`];
  const lines = r.pots.map((p) => `- **${p.name}**: ${p.amount.toFixed(1)} ${unit}, Contested By ${p.eligible.map((i) => `Player ${i + 1}`).join(', ')}`);
  r.uncalled.forEach((u, i) => { if (u > 0) lines.push(`- **Uncalled Bet Returned To Player ${i + 1}**: ${u.toFixed(1)} ${unit}`); });
  for (const p of r.players) {
    const eq = p.potEquity
      .map((e, k) => (e === null ? null : `${r.pots[k].name} ${(e * 100).toFixed(2)}%`))
      .filter(Boolean)
      .join(', ');
    lines.push(`- **Player ${p.index + 1}** (Risks ${p.risked.toFixed(1)} ${unit}): ${eq || 'Equity Not Entered'}; Net EV ${signed(p.netEv)}${p.netEv === null ? '' : ` ${unit}`}`);
  }
  lines.push(`- ${r.exact ? `${MULTIWAY_METHOD_LINE_EXACT} Boards Enumerated: ${r.boards.toLocaleString('en-US')}.` : MULTIWAY_METHOD_LINE_MANUAL}`);
  return lines;
}

/** Reference block for the Markdown route (computed, nothing typed in). */
export function multiwayMarkdownReference() {
  const rows = multiwayBenchmarkRows();
  const worked = solveMultiwayAllIn({
    dead: 2.5,
    players: [{ stack: 35, cards: 'As Ah' }, { stack: 80, cards: 'Kd Kc' }, { stack: 110, cards: 'Qh Qs' }],
  });
  return [
    '## Exact 3-Way Pre-Flop All-In Equity And Side Pot Equity',
    '| Hands (Suits Listed) | Hand 1 | Hand 2 | Hand 3 | Side Pot Between Hands 2 And 3 |',
    '| :--- | :--- | :--- | :--- | :--- |',
    ...rows.map((row) => `| **${row.matchup}** (${row.cards}) | ${row.p1Eq} | ${row.p2Eq} | ${row.p3Eq} | ${row.sidePotDynamic} |`),
    '',
    '## Worked Example: As Ah (35 BB) Vs Kd Kc (80 BB) Vs Qh Qs (110 BB), 2.5 BB Dead',
    ...multiwaySpotLines(worked),
    '',
  ];
}
