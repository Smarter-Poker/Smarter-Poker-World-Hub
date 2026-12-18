/**
 * Bad beat jackpot and high-hand promotion EV: the one place it is computed.
 *
 * QUALIFIER FREQUENCY. bbjQualifierOdds.data.mjs holds, for each tier, the
 * exact count of two-player deals that form a qualifying bad beat when both
 * players reach showdown (see bbjQualifierEnumeration.mjs for the definition
 * and the enumeration). For a table of N players:
 *
 *   hit frequency per dealt hand = C(N, 2) x qualifying deals / total deals
 *
 * This is the exact expected number of qualifying pairs per deal if every
 * player stayed to showdown. It is a CEILING on a real room's hit rate: real
 * hands fold, and rooms add minimum-pot and minimum-player rules. Every
 * surface says so. A room's own observed rate can be passed as oneInHands.
 *
 * EV PER DEALT HAND, per seat:
 *   jackpot EV  = pool x (loser + winner + table + room share) / N x frequency
 *   high-hand EV = hourly prize / (tables x N) / hands per hour
 *   drop cost    = drop x share of hands that pay the drop / N
 *   net          = jackpot EV + high-hand EV - drop cost
 *   breakeven pool = (drop cost - high-hand EV) x N / (frequency x share)
 *
 * The room share counts toward a seat only when other tables exist (they hit
 * at the same rate and pay it back); with one table nobody collects it.
 * Shares that total more than 100% are scaled down to 100%.
 *
 * ASSUMPTIONS, all inputs with stated defaults: every seat is equally likely
 * to be the loser, the winner or a table-share seat; 85% of dealt hands pay
 * the drop and each seat wins 1/N of them; 30 hands per hour; one high-hand
 * prize per hour shared evenly across every seat in the room.
 *
 * NOT MODELLED: skill, folding (see ceiling above), minimum-pot rules, taxes
 * on a jackpot, and jackpot resets or backup pools.
 */
import { BBJ_QUALIFIER_ODDS_DATA } from './bbjQualifierOdds.data.mjs';

export const PROMO_EV_DEFAULTS = Object.freeze({
  pool: 250000,
  tier: 'QUAD_8S',
  loserPct: 45,
  winnerPct: 25,
  tablePct: 15,
  roomPct: 15,
  players: 9,
  drop: 2,
  highHand: 500,
  tables: 12,
  handsPerHour: 30,
  dropFrequencyPct: 85,
});

export const PROMO_EV_ODDS_LABEL =
  'Exact Enumeration, Showdown Ceiling: Assumes Every Dealt Hand Reaches Showdown And Both Hole Cards Play. Real Tables Hit Less Often Because Hands Fold.';

export const PROMO_EV_MODEL_LINE =
  'Method: Pool Times Payout Shares Divided By Players Times The Enumerated Hit Frequency, Plus High-Hand Share, Minus Your Share Of The Drop (85% Of Hands, 30 Hands/Hr). Leaves Out Folding, Minimum-Pot Rules, Skill And Taxes.';

/** Keep a legitimate zero; fall back only when the value is missing or not a number. */
export function finiteOr(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string' && value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/** The ONE qualifier table: id, label and exact two-player probability. */
export const BBJ_QUALIFIER_TIERS = Object.freeze(
  BBJ_QUALIFIER_ODDS_DATA.tiers.map((t) =>
    Object.freeze({
      id: t.id,
      label: t.label,
      qualifyingTwoPlayerDeals: t.qualifyingTwoPlayerDeals,
      twoPlayerProbability: t.qualifyingTwoPlayerDeals / BBJ_QUALIFIER_ODDS_DATA.totalTwoPlayerDeals,
    })
  )
);

/** The four tiers the calculator page offers, in page order. */
export const PROMO_EV_PAGE_TIER_IDS = Object.freeze(['ACES_FULL_TENS', 'QUAD_2S', 'QUAD_8S', 'QUAD_TENS']);

const TIER_ALIASES = Object.freeze({
  aces_full_tens: 'ACES_FULL_TENS',
  aces_full_of_tens: 'ACES_FULL_TENS',
  aces_full_kings: 'ACES_FULL_KINGS',
  aces_full_of_kings: 'ACES_FULL_KINGS',
  quad_2s: 'QUAD_2S',
  quads_2s: 'QUAD_2S',
  quad_deuces: 'QUAD_2S',
  quads_deuces: 'QUAD_2S',
  quad_8s: 'QUAD_8S',
  quads_8s: 'QUAD_8S',
  quad_eights: 'QUAD_8S',
  quad_tens: 'QUAD_TENS',
  quads_tens: 'QUAD_TENS',
  quad_10s: 'QUAD_TENS',
  quads_10s: 'QUAD_TENS',
  quad_jacks: 'QUAD_JACKS',
  quads_jacks: 'QUAD_JACKS',
});

/** Map any surface's spelling of a tier to the one table's id, or null. */
export function resolveBbjTierId(raw) {
  if (raw === undefined || raw === null) return null;
  const key = String(raw).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return TIER_ALIASES[key] || null;
}

export function getBbjTier(id) {
  return BBJ_QUALIFIER_TIERS.find((t) => t.id === id) || null;
}

/** Hit frequency per dealt hand at a table of `players`, showdown ceiling. */
export function bbjHitProbability(tierId, players) {
  const tier = getBbjTier(tierId);
  if (!tier) throw new RangeError(`promo-ev: unknown qualifier tier ${tierId}`);
  const n = Math.round(players);
  return ((n * (n - 1)) / 2) * tier.twoPlayerProbability;
}

export function solvePromoEv(input = {}) {
  const d = PROMO_EV_DEFAULTS;
  const pool = Math.max(0, finiteOr(input.pool, d.pool));
  const tierId = resolveBbjTierId(input.tier) || d.tier;
  const tier = getBbjTier(tierId);
  const players = Math.round(clamp(finiteOr(input.players, d.players), 2, 10));
  const drop = Math.max(0, finiteOr(input.drop, d.drop));
  const highHand = Math.max(0, finiteOr(input.highHand, d.highHand));
  const tables = Math.round(clamp(finiteOr(input.tables, d.tables), 1, 500));
  const handsPerHour = clamp(finiteOr(input.handsPerHour, d.handsPerHour), 1, 1000);
  const dropFrequencyPct = clamp(finiteOr(input.dropFrequencyPct, d.dropFrequencyPct), 0, 100);

  let loserPct = clamp(finiteOr(input.loserPct, d.loserPct), 0, 100);
  let winnerPct = clamp(finiteOr(input.winnerPct, d.winnerPct), 0, 100);
  let tablePct = clamp(finiteOr(input.tablePct, d.tablePct), 0, 100);
  let roomPct = clamp(finiteOr(input.roomPct, d.roomPct), 0, 100);
  const enteredSharePct = loserPct + winnerPct + tablePct + roomPct;
  const sharesScaled = enteredSharePct > 100;
  if (sharesScaled) {
    const k = 100 / enteredSharePct;
    loserPct *= k; winnerPct *= k; tablePct *= k; roomPct *= k;
  }
  const roomCounts = tables > 1;
  const seatSharePct = loserPct + winnerPct + tablePct + (roomCounts ? roomPct : 0);
  const shareFraction = seatSharePct / 100;

  const override = finiteOr(input.oneInHands, null);
  const usesRoomRate = override !== null && override > 0;
  const hitProbability = usesRoomRate ? 1 / override : bbjHitProbability(tierId, players);
  const oneInHands = 1 / hitProbability;

  const seatPayoutWhenHit = (pool * shareFraction) / players;
  const bbjEvPerHand = seatPayoutWhenHit * hitProbability;
  const highHandEvPerHour = highHand / (tables * players);
  const highHandEvPerHand = highHandEvPerHour / handsPerHour;
  const dropCostPerHand = (drop * (dropFrequencyPct / 100)) / players;
  const grossEvPerHand = bbjEvPerHand + highHandEvPerHand;
  const netEvPerHand = grossEvPerHand - dropCostPerHand;
  const netEvPerHour = netEvPerHand * handsPerHour;

  const perPoolDollar = (shareFraction / players) * hitProbability;
  const breakevenPool = perPoolDollar > 0 ? Math.max(0, (dropCostPerHand - highHandEvPerHand) / perPoolDollar) : null;

  return {
    pool, tierId, tierLabel: tier.label, players, drop, highHand, tables, handsPerHour, dropFrequencyPct,
    loserPct, winnerPct, tablePct, roomPct,
    enteredSharePct, sharesScaled, roomCounts, seatSharePct,
    usesRoomRate,
    hitProbability,
    oneInHands,
    tableHoursPerHit: oneInHands / handsPerHour,
    seatPayoutWhenHit,
    bbjEvPerHand,
    highHandEvPerHour,
    highHandEvPerHand,
    dropCostPerHand,
    grossEvPerHand,
    netEvPerHand,
    netEvPerHour,
    breakevenPool,
    isPlusEv: netEvPerHand >= 0,
    loserPayout: (pool * loserPct) / 100,
    winnerPayout: (pool * winnerPct) / 100,
    tableSeatPayout: players > 2 ? (pool * tablePct) / 100 / (players - 2) : 0,
  };
}

/**
 * Reference table: one row per tier, breakeven pool at a $1 and a $2 drop
 * with no high-hand prize and the default shares. Every cell is solvePromoEv.
 */
export function promoEvBenchmarkRows({ players = PROMO_EV_DEFAULTS.players, tierIds = PROMO_EV_PAGE_TIER_IDS } = {}) {
  return tierIds.map((tierId) => {
    const base = { tier: tierId, players, highHand: 0 };
    const one = solvePromoEv({ ...base, drop: 1 });
    const two = solvePromoEv({ ...base, drop: 2 });
    return {
      tierId,
      label: one.tierLabel,
      oneInHands: one.oneInHands,
      tableHoursPerHit: one.tableHoursPerHit,
      breakevenPool1Drop: one.breakevenPool,
      breakevenPool2Drop: two.breakevenPool,
    };
  });
}

export const formatPromoMoney = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
export const formatOneIn = (n) => `1 In ${Math.round(n).toLocaleString('en-US')}`;
export const formatSignedDollars = (n, digits = 2) => `${n >= 0 ? '+' : '-'}$${Math.abs(n).toFixed(digits)}`;

/** One-line summary shared by the share card, Markdown and stream command. */
export function describePromoEv(r) {
  return `${formatPromoMoney(r.pool)} Pool (${r.tierLabel}, ${r.players}-Handed, $${r.drop} Drop): Net Promo EV ${formatSignedDollars(r.netEvPerHand, 3)}/Hand (${formatSignedDollars(r.netEvPerHour)}/Hr), Breakeven Pool ${r.breakevenPool === null ? 'None' : formatPromoMoney(r.breakevenPool)}, Qualifier ${formatOneIn(r.oneInHands)} Hands ${r.usesRoomRate ? '(Room Rate You Entered)' : '(Showdown Ceiling)'}`;
}
