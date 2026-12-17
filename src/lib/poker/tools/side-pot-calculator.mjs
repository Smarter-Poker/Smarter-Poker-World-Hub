/**
 * Side pots: the one place main-pot and side-pot splits are computed.
 *
 * Method (the standard layered rule every card room uses): take every player
 * who put chips in, folded players included, and sort the distinct amounts.
 * Each layer between two neighbouring amounts holds
 *   (level - previous level) x (number of contributors at or above the level)
 * chips, and can be won only by the players who have NOT folded and who put in
 * at least that level. Neighbouring layers with the same eligible players are
 * one pot. A top layer that only one player paid into is not a pot: it goes
 * back to that player if they are still in the hand.
 *
 * A folded player's chips are layered like anyone else's. They do NOT all go
 * into the main pot: only the part up to the shortest all-in does. The page,
 * its Markdown twin, the solved-spot card and the MCP tool all call this
 * module; before 2026-12-17 each carried its own version and three of them put
 * every folded chip into the main pot.
 *
 * What it leaves out: who wins each pot (that needs the cards), odd-chip
 * rules for split pots, and rake. The separate `deadMoney` lump is for antes
 * and folded blinds that are each no larger than the shortest all-in, which is
 * the only case where a lump belongs entirely in the main pot; anything larger
 * must be entered as a folded player.
 */

export const SIDE_POT_MAX_PLAYERS = 9;
export const SIDE_POT_DEFAULT_STACKS = Object.freeze([2500, 6000, 12000, 12000]);
export const SIDE_POT_DEFAULT_DEAD = 450;

const SCALE = 100; // work in hundredths so 0.5 BB entries stay exact

function toUnits(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * SCALE);
}

function fromUnits(units) {
  return units / SCALE;
}

/** Parse a number, keeping a legitimate 0 and falling back only when blank or not numeric. */
export function parseAmount(value, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Parse the page's URL keys into module input.
 *   stacks    "100,500,500,300"  chips each player put in, in seat order
 *   folded    "4"                1-based positions in `stacks` that folded
 *   deadMoney "450"              antes and folded blinds, main pot only
 */
export function parseSidePotQuery(query = {}) {
  const rawStacks = Array.isArray(query.stacks) ? query.stacks : String(query.stacks ?? '').split(',');
  let amounts = rawStacks
    .map((s) => parseAmount(typeof s === 'string' ? s.trim() : s, 0))
    .filter((n) => n > 0)
    .slice(0, SIDE_POT_MAX_PLAYERS);
  let usedDefaults = false;
  if (amounts.length < 2) {
    amounts = [...SIDE_POT_DEFAULT_STACKS];
    usedDefaults = true;
  }
  const rawFolded = Array.isArray(query.folded) ? query.folded : String(query.folded ?? '').split(',');
  const foldedSet = new Set(
    rawFolded
      .map((s) => Math.round(Number(typeof s === 'string' ? s.trim() : s)))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= amounts.length)
  );
  const deadFallback = usedDefaults && query.deadMoney === undefined && query.dead === undefined ? SIDE_POT_DEFAULT_DEAD : 0;
  const deadMoney = Math.max(0, parseAmount(query.deadMoney ?? query.dead, deadFallback));
  return {
    players: amounts.map((amount, i) => ({
      name: `Player ${i + 1}`,
      amount,
      folded: foldedSet.has(i + 1),
    })),
    deadMoney,
    stacks: amounts,
    folded: [...foldedSet].sort((a, b) => a - b),
  };
}

/**
 * Split the chips into a main pot, side pots and an uncalled return.
 *
 * @param {{players: Array<{name?:string, amount:number, folded?:boolean}>, deadMoney?:number}} input
 * @returns {{
 *   players: Array<{name:string, amount:number, folded:boolean, maxWin:number}>,
 *   deadMoney: number,
 *   pots: Array<{label:string, kind:'main'|'side', lowerCap:number, capLevel:number,
 *     slicePerPlayer:number, contributorCount:number, deadAdded:number, amount:number,
 *     eligible:string[], eligibleCount:number, uncontested:boolean}>,
 *   uncalledReturn: {player:string, amount:number}|null,
 *   totalCommitted:number, totalInPots:number, contestedPotCount:number, sidePotCount:number
 * }}
 */
export function computeSidePots(input = {}) {
  const rawPlayers = Array.isArray(input.players) ? input.players : [];
  const players = rawPlayers
    .map((p, idx) => ({
      name: String(p?.name || `Player ${idx + 1}`).trim() || `Player ${idx + 1}`,
      units: toUnits(p?.amount),
      folded: Boolean(p?.folded),
    }))
    .filter((p) => p.units > 0);
  const deadUnits = toUnits(input.deadMoney);

  const live = players.filter((p) => !p.folded);
  const levels = [...new Set(players.map((p) => p.units))].sort((a, b) => a - b);

  const pots = [];
  let uncalled = null;
  let prev = 0;
  for (const level of levels) {
    const contributors = players.filter((p) => p.units >= level);
    const eligible = live.filter((p) => p.units >= level);
    const layer = (level - prev) * contributors.length;
    const lower = prev;
    prev = level;

    // A layer only one player paid into was never matched. If that player is
    // still in the hand the chips go straight back and never form a pot.
    if (contributors.length === 1 && eligible.length === 1) {
      uncalled = { player: eligible[0].name, units: layer };
      continue;
    }

    const key = eligible.map((p) => p.name + '\u0000').join('');
    const last = pots[pots.length - 1];
    if (last && (eligible.length === 0 || last.key === key)) {
      // Same eligible players as the pot below (a folded player's level sat in
      // between), or chips a folded player put in above every live stack:
      // they stay in the highest pot a live player can win.
      last.units += layer;
      last.capLevel = level;
      continue;
    }
    pots.push({
      key,
      lowerCap: lower,
      capLevel: level,
      units: layer,
      contributorCount: contributors.length,
      eligible: eligible.map((p) => p.name),
    });
  }

  if (pots.length > 0) pots[0].units += deadUnits;
  else if (deadUnits > 0 && live.length > 0) {
    pots.push({ key: 'dead', lowerCap: 0, capLevel: 0, units: deadUnits, contributorCount: 0, eligible: live.map((p) => p.name) });
  }

  const outPots = pots.map((pot, i) => ({
    label: i === 0 ? 'Main Pot' : `Side Pot ${i}`,
    kind: i === 0 ? 'main' : 'side',
    lowerCap: fromUnits(pot.lowerCap),
    capLevel: fromUnits(pot.capLevel),
    slicePerPlayer: fromUnits(pot.capLevel - pot.lowerCap),
    contributorCount: pot.contributorCount,
    deadAdded: i === 0 ? fromUnits(deadUnits) : 0,
    amount: fromUnits(pot.units),
    eligible: pot.eligible,
    eligibleCount: pot.eligible.length,
    uncontested: pot.eligible.length === 1,
  }));

  const totalCommittedUnits = players.reduce((sum, p) => sum + p.units, 0) + deadUnits;
  const uncalledReturn = uncalled ? { player: uncalled.player, amount: fromUnits(uncalled.units) } : null;

  return {
    players: players.map((p) => ({
      name: p.name,
      amount: fromUnits(p.units),
      folded: p.folded,
      maxWin: p.folded
        ? 0
        : outPots.filter((pot) => pot.eligible.includes(p.name)).reduce((sum, pot) => sum + pot.amount, 0),
    })),
    deadMoney: fromUnits(deadUnits),
    pots: outPots,
    uncalledReturn,
    totalCommitted: fromUnits(totalCommittedUnits),
    totalInPots: fromUnits(totalCommittedUnits - (uncalled ? uncalled.units : 0)),
    contestedPotCount: outPots.filter((pot) => pot.eligibleCount >= 2).length,
    sidePotCount: Math.max(0, outPots.length - 1),
  };
}

/** Convenience: solve straight from the page's URL keys. */
export function solveSidePotQuery(query = {}) {
  const parsed = parseSidePotQuery(query);
  return { ...computeSidePots(parsed), stacks: parsed.stacks, folded: parsed.folded };
}

const fmt = (n) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

/** Inputs for the reference table. The rows are computed, never typed in. */
export const SIDE_POT_REFERENCE_SCENARIOS = Object.freeze([
  Object.freeze({
    scenario: '3-Way All-In (2,000 / 5,000 / 9,000 + 300 Dead Blinds)',
    stacks: [2000, 5000, 9000],
    folded: [],
    deadMoney: 300,
  }),
  Object.freeze({
    scenario: '4-Way All-In With Equal Top Stacks (1,500 / 4,000 / 10,000 / 10,000)',
    stacks: [1500, 4000, 10000, 10000],
    folded: [],
    deadMoney: 0,
  }),
  Object.freeze({
    scenario: '3-Way With Two Equal Short Stacks (3,000 / 3,000 / 8,000 + 450 Dead)',
    stacks: [3000, 3000, 8000],
    folded: [],
    deadMoney: 450,
  }),
  Object.freeze({
    scenario: 'Folded Contributor (All-Ins 100 / 500 / 500, Player 4 Folded After Putting In 300)',
    stacks: [100, 500, 500, 300],
    folded: [4],
    deadMoney: 0,
  }),
  Object.freeze({
    scenario: '5-Way All-In In Big Blinds (10 / 18 / 25 / 40 / 60)',
    stacks: [10, 18, 25, 40, 60],
    folded: [],
    deadMoney: 0,
  }),
]);

function describePot(pot) {
  const who = `${pot.eligibleCount} Eligible`;
  const dead = pot.deadAdded > 0 ? `, Includes ${fmt(pot.deadAdded)} Dead` : '';
  return `${fmt(pot.amount)} (${who}${dead})`;
}

/** Reference table rows, generated by running each scenario through computeSidePots. */
export function sidePotReferenceRows() {
  return SIDE_POT_REFERENCE_SCENARIOS.map((s) => {
    const result = computeSidePots({
      players: s.stacks.map((amount, i) => ({ name: `Player ${i + 1}`, amount, folded: s.folded.includes(i + 1) })),
      deadMoney: s.deadMoney,
    });
    const [main, side1, ...rest] = result.pots;
    const tail = rest.map((pot) => `${pot.label}: ${describePot(pot)}`);
    if (result.uncalledReturn) {
      tail.push(`${fmt(result.uncalledReturn.amount)} Returned Uncalled To ${result.uncalledReturn.player}`);
    }
    const shortest = result.players.filter((p) => !p.folded).sort((a, b) => a.amount - b.amount)[0];
    return {
      scenario: s.scenario,
      mainPot: main ? describePot(main) : 'None',
      sidePot1: side1 ? describePot(side1) : 'None',
      sidePot2: tail.length ? tail.join('; ') : 'None',
      ruleNote: shortest ? `Shortest Live Stack (${shortest.name}) Can Win At Most ${fmt(shortest.maxWin)}` : '',
      result,
    };
  });
}

export const SIDE_POT_METHOD_LINE =
  'Method: Standard Layered Side Pots. Every Contributor, Folded Or Not, Fills Each Layer; Only Players Still In The Hand Can Win It. Not Modelled: Who Wins, Odd Chips, Rake.';
