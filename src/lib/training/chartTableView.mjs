/**
 * THE TABLE A PUSH/FOLD CHART QUESTION IS
 * -----------------------------------------------------------------------------
 * A push/fold chart is solved for one table size, one stack depth shared by
 * every seat, and one line of action: either everyone before the hero has
 * folded (first in), or one earlier seat has moved all-in and everyone between
 * has folded (facing a jam). The felt used to draw none of that. It gave the
 * other seats made-up stacks, read the jam's size out of the first number in
 * the prompt, left the jam out of the pot, drew a three-handed game as
 * heads-up and called a small-blind jammer the button.
 *
 * This module states the whole table from the question's own scenario, so the
 * engine can stamp it and the felt can draw it:
 *
 *   tableSize     9, 6, 3 or 2
 *   equalStackBb  the chart depth: what every seat started the hand with
 *   chartNode     'first_in' | 'facing_jam' | 'facing_raise' (an earlier seat
 *                 raised to `raiseToBb` and the hero re-jams or folds)
 *   openerSeat    who moved all-in ('UTG', 'SB', ...), or null when first in
 *   foldedSeats   every seat that has folded
 *   seatsBehind   seats still to act after the hero
 *   potBb         blinds + big-blind ante + the all-in
 *
 * Every value is derivable from fields chart questions have always carried
 * (chartGameType, stackDepth, heroPosition, villainPosition, action, ante), so
 * a question cached before the explicit fields existed draws the same table.
 * A scenario this code cannot place (unknown seat, no depth) returns null and
 * the felt keeps its ordinary behaviour. Pure: no React, no engine imports.
 */

/** Preflop order of action, first to last, by table size. */
export const CHART_SEAT_ORDER = Object.freeze({
  9: Object.freeze(['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB', 'BB']),
  6: Object.freeze(['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB']),
  3: Object.freeze(['BTN', 'SB', 'BB']),
  // Heads-up the button is the small blind and acts first preflop.
  2: Object.freeze(['SB', 'BB']),
});

const SEAT_ALIASES = Object.freeze({
  BUTTON: 'BTN', 'BTN/SB': 'SB', 'SMALL BLIND': 'SB', 'BIG BLIND': 'BB',
  UTG1: 'UTG+1', UTGP1: 'UTG+1', MP1: 'MP+1', MPP1: 'MP+1', LJ: 'MP+1', LOJACK: 'MP+1',
  HIJACK: 'HJ', CUTOFF: 'CO', 'UNDER THE GUN': 'UTG',
});
// Six-handed, the two middle seats are named HJ; older rows call them MP/LJ.
const SIX_MAX_ALIASES = Object.freeze({ MP: 'HJ', 'MP+1': 'HJ', LJ: 'UTG', LOJACK: 'UTG' });

const SEAT_WORDS = Object.freeze({
  UTG: 'Under The Gun', 'UTG+1': 'UTG+1', MP: 'Middle Position', 'MP+1': 'MP+1',
  HJ: 'Hijack', CO: 'Cutoff', BTN: 'Button', SB: 'Small Blind', BB: 'Big Blind',
});

function clean(value) {
  return String(value ?? '').trim();
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

export function normalizeChartSeat(position, tableSize) {
  const raw = clean(position).toUpperCase();
  if (!raw) return '';
  const seat = SEAT_ALIASES[raw] || raw;
  if (Number(tableSize) === 6) return SIX_MAX_ALIASES[raw] || SIX_MAX_ALIASES[seat] || seat;
  if (Number(tableSize) === 2 && seat === 'BTN') return 'SB';
  return seat;
}

/** The name the felt's seat ring uses for a seat at this table size. */
export function feltSeatName(seat, tableSize) {
  return Number(tableSize) === 2 && seat === 'SB' ? 'BTN/SB' : seat;
}

export function chartSeatWords(seat) {
  return SEAT_WORDS[seat] || clean(seat);
}

/** Is this scenario a push/fold chart question? */
export function isChartScenario(scenario) {
  return Boolean(scenario && clean(scenario.chartGameType));
}

/** Table size: the scenario's own, then the chart family's, then the game's. */
export function chartTableSize(scenario, fallbackTableSize = null) {
  const fromType = Number((/_(\d)max(?:_|$)/i.exec(clean(scenario?.chartGameType)) || [])[1]);
  const candidates = [fromType, Number(scenario?.tableSize), Number(fallbackTableSize)];
  for (const size of candidates) {
    if (CHART_SEAT_ORDER[size]) return size;
  }
  return null;
}

function facesAJam(scenario, optionIds) {
  const node = clean(scenario?.chartNode);
  if (node === 'facing_jam') return true;
  if (node === 'first_in') return false;
  const ids = (Array.isArray(optionIds) ? optionIds : []).map((id) => clean(id).toLowerCase());
  if (ids.includes('call')) return true;
  if (ids.some((id) => ['all_in', 'allin', 'push', 'shove', 'jam'].includes(id))) return false;
  return /(?:moves|raises|goes|is|are)\s+all[- ]?in|\bjams?\b|\bshoves?\b/i.test(clean(scenario?.action));
}

/**
 * The whole table for one chart question, or null when it cannot be placed.
 * `optionIds` are the answer ids (a call answer means the hero faces a jam);
 * `fallbackTableSize` is the game's own seat count.
 */
export function deriveChartTable(scenario, { optionIds = [], fallbackTableSize = null } = {}) {
  if (!isChartScenario(scenario)) return null;
  const tableSize = chartTableSize(scenario, fallbackTableSize);
  const depth = Number(scenario.equalStackBb ?? scenario.stackDepth ?? scenario.heroStack);
  if (!tableSize || !Number.isFinite(depth) || depth <= 0) return null;
  const order = CHART_SEAT_ORDER[tableSize];
  const heroSeat = normalizeChartSeat(scenario.heroPosition, tableSize);
  const heroIndex = order.indexOf(heroSeat);
  if (heroIndex < 0) return null;

  const facingRaise = clean(scenario.chartNode) === 'facing_raise';
  const raiseToBb = Number(scenario.raiseToBb);
  if (facingRaise && !(Number.isFinite(raiseToBb) && raiseToBb > 1 && raiseToBb < depth)) return null;
  const facingJam = !facingRaise && facesAJam(scenario, optionIds);
  let openerSeat = null;
  if (facingJam || facingRaise) {
    openerSeat = normalizeChartSeat(scenario.openerSeat || scenario.villainPosition, tableSize);
    const openerIndex = order.indexOf(openerSeat);
    // The jam came from a seat that acts before the hero, or it is not a
    // spot this chart family describes.
    if (openerIndex < 0 || openerIndex >= heroIndex) return null;
  }

  const seatsBehind = order.slice(heroIndex + 1);
  const foldedSeats = order.filter((seat, index) => index < heroIndex && seat !== openerSeat);
  const explicitAnte = Number(scenario.ante);
  const hasPositiveAnte = Number.isFinite(explicitAnte) && explicitAnte > 0;
  const tournament = scenario.anteIncluded === true
    || hasPositiveAnte
    || (scenario.anteIncluded !== false && /^tournament/i.test(clean(scenario.chartGameType)));
  const anteBb = tournament ? (hasPositiveAnte ? explicitAnte : 1) : 0;
  const posted = (seat) => (seat === 'SB' ? 0.5 : seat === 'BB' ? 1 : 0);
  // The blinds are always in. A jammer's whole stack is in (a raiser's raise),
  // and the blind he posted is part of it.
  const openerChips = facingRaise ? raiseToBb : depth;
  const potBb = round1(1.5 + anteBb + (openerSeat ? openerChips - posted(openerSeat) : 0));

  const actionHistory = [
    ...foldedSeats
      // A folded blind still has its blind in front of it; only a fold entry
      // marks it folded. Seats that never had chips in just fold.
      .map((seat) => ({ position: feltSeatName(seat, tableSize), action: 'Fold' })),
    ...(openerSeat
      ? [{ position: feltSeatName(openerSeat, tableSize), action: facingRaise ? 'Raise' : 'All-In', amount: openerChips }]
      : []),
  ];

  const subtitle = [
    chartSeatWords(heroSeat),
    openerSeat
      ? `vs ${chartSeatWords(openerSeat)} ${facingRaise ? `Raise To ${raiseToBb} BB` : 'All-In'}`
      : 'First In',
    `${depth} BB`,
    'Preflop',
  ].join(' • ');

  return Object.freeze({
    tableSize,
    equalStackBb: depth,
    chartNode: facingRaise ? 'facing_raise' : facingJam ? 'facing_jam' : 'first_in',
    raiseToBb: facingRaise ? raiseToBb : null,
    heroSeat,
    heroFeltSeat: feltSeatName(heroSeat, tableSize),
    openerSeat,
    openerFeltSeat: openerSeat ? feltSeatName(openerSeat, tableSize) : null,
    foldedSeats: Object.freeze(foldedSeats),
    seatsBehind: Object.freeze(seatsBehind),
    anteBb,
    potBb,
    actionHistory: Object.freeze(actionHistory.map((entry) => Object.freeze(entry))),
    subtitle,
  });
}

/** The explicit fields the engine stamps on a chart question's scenario. */
export function chartScenarioFields(table) {
  if (!table) return {};
  return {
    tableSize: table.tableSize,
    equalStackBb: table.equalStackBb,
    chartNode: table.chartNode,
    ...(table.raiseToBb ? { raiseToBb: table.raiseToBb } : {}),
    openerSeat: table.openerSeat,
    foldedSeats: [...table.foldedSeats],
    seatsBehind: [...table.seatsBehind],
    potBb: table.potBb,
  };
}

/** Project a signed chart answer into display units while retaining its grading ID. */
export function chartOptionPresentation(table, option, formatAmount) {
  if (!table || !option) return option;
  const id = String(option.id || option).toLowerCase();
  const blind = table.heroSeat === 'BB' ? 1 : table.heroSeat === 'SB' ? 0.5 : 0;
  // The BB ante is dead money. It reduces the chips available to call,
  // while only the posted live blind counts toward matching the shove.
  const remaining = Math.max(0, round1(table.equalStackBb - blind - (table.heroSeat === 'BB' ? table.anteBb : 0)));
  const fields = typeof option === 'object' ? option : { id: option };
  if (id === 'fold') return { ...fields, text: 'Fold' };
  if (id === 'call' && table.chartNode === 'facing_jam') {
    return { ...fields, text: `Call ${formatAmount(remaining)}`, chartAmountBb: remaining };
  }
  if (['all_in', 'allin', 'push', 'shove', 'jam'].includes(id)) {
    return { ...fields, text: 'All-in', chartAmountBb: remaining };
  }
  return option;
}
