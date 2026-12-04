/**
 * ONE VALIDATED PIO V31 NODE, ONE HOLDING: ONE SOLVER-EXACT TRAINING QUESTION
 * -----------------------------------------------------------------------------
 * `pioV31Spot.mjs` reads a horse V31 PioSOLVER row exactly. This module turns
 * that read, plus one two-card holding the solver reaches the node with, into
 * the same canonical question and sealed `smarter-poker.solver-policy.v1`
 * policy every other SOLVER_EXACT Training question uses, so every existing
 * gate (question contract, delivery eligibility, cache truth trigger, server
 * grading) applies to it unchanged.
 *
 * What a V31 row does not write down, and how this module proves it instead:
 *
 *  - The preflop line. Only single-raised cash pots are served. In a
 *    single-raised pot the two players are the opener and the caller, every
 *    other seat folded, and the root pot is twice the raise plus whichever
 *    blinds folded. So the raise size is (root pot - dead blinds) / 2, the
 *    opener is the earlier of the two seats in preflop order, and the row's
 *    own `line_proof.preflop_aggressor_solver_player` must name that same
 *    seat. A row where any of this does not hold is refused.
 *  - The stacks. Every seat starts with the root stack behind plus the raise
 *    (the solver's own `root_behind_chips`), the equal-stack table every cash
 *    solve of this dataset assumes. Seats that folded preflop do not affect
 *    the decision; their stacks are stated so the decision key is complete.
 *  - Convergence. The V31 worker refuses to export a cash solve whose
 *    exploitability is above `solve_accuracy`, which the V31 contract caps at
 *    1% of the pot. The disclosure says exactly that, no more.
 *
 * ICM rows, limped and 3-bet pots and every dataset not listed in
 * PIO_V31_SERVABLE_DATASETS are refused. Pure: no database, no network.
 */

import {
  pioV31AnswerForHolding,
  pioV31ComboIndex,
  readPioV31Spot,
} from './pioV31Spot.mjs';
import {
  NODE_SEMANTICS,
  POLICY_KIND,
  QUALITY_SEAL,
  createSolverPolicyAnswer,
  createSolverPolicyKey,
  normalizeHolding,
} from './solverPolicyContract.js';

export const PIO_V31_SOURCE_SYSTEM = 'solved_spots_gold_v31';
export const PIO_V31_POLICY_VERSION = 'pio-v31-question.1';
export const PIO_V31_GENERATOR_VERSION = 'training-pio-v31-question.1';
export const PIO_V31_EXACT_DISCLOSURE = 'Provenance-sealed PioSOLVER export; frequencies and per-action EV are exact for this recorded node, solved to within 1% of the pot.';

/**
 * The datasets whose solves Training may serve. Both are cash chip-EV solves
 * on PioSOLVER 3.8.0 with zero rake. The r8 dataset was rejected at the
 * horse-model stage (held-out policy EV error of the fitted model), with zero
 * invalid source rows; the raw solves it holds are what is served here, and
 * every holding is re-reconciled (frequencies sum to one, policy EV equals
 * the frequency-weighted action EV) before it becomes a question.
 */
export const PIO_V31_SERVABLE_DATASETS = Object.freeze({
  'horse-v31-public215-cash-r8-20261107': Object.freeze({
    label: 'R8 Cash',
    families: Object.freeze({
      gto_v31_cash: Object.freeze({ tableSizes: Object.freeze([2, 6]), format: 'cash', objective: 'cash_ev', objectives: Object.freeze(['cash_ev']) }),
    }),
  }),
  // The validated r7 run. Spin and tournament chip-EV solves carry no ante and
  // no payout model; ICM solves carry a verified payout and field-stack
  // snapshot checked by SHA-256 against pioV31IcmModels.mjs.
  'horse-v31-public215-independent-20261030-r7-corrected-r1': Object.freeze({
    label: 'R7',
    families: Object.freeze({
      gto_v31_cash: Object.freeze({ tableSizes: Object.freeze([9]), format: 'cash', objective: 'cash_ev', objectives: Object.freeze(['cash_ev']) }),
      gto_v31_spin: Object.freeze({ tableSizes: Object.freeze([3]), format: 'spins', objective: 'chip_ev', objectives: Object.freeze(['chip_ev', 'icm']) }),
      gto_v31_tourney_ev: Object.freeze({ tableSizes: Object.freeze([6]), format: 'mtt', objective: 'chip_ev', objectives: Object.freeze(['chip_ev']) }),
      gto_v31_tourney_icm: Object.freeze({ tableSizes: Object.freeze([4, 5, 6, 7]), format: 'mtt', objective: 'icm', objectives: Object.freeze(['icm']) }),
    }),
  }),
  // Training Wave 2 PioSOLVER 3.8.0 solves (M1/M2, <= 0.5% pot exploitability)
  // for 3-bet pots, 200 BB deep stacks, explicit overbet trees and 2 BB UTG live straddles.
  'training-wave2-pio380-20261201': Object.freeze({
    label: 'Wave 2 Cash',
    families: Object.freeze({
      gto_v31_training_cash: Object.freeze({
        tableSizes: Object.freeze([6]),
        format: 'cash',
        catalogFormat: 'cash_wave2',
        objective: 'cash_ev',
        objectives: Object.freeze(['cash_ev']),
      }),
    }),
  }),
  // Training Wave 4 PioSOLVER 3.8.0 solves (M1/M2, <= 0.5% pot exploitability)
  // for 3-Max Spin BTN/SB limped pots (20 BB) and Heads-Up Spin 20 BB SRP.
  'training-wave4-spin-pio380-20261202': Object.freeze({
    label: 'Wave 4 Spins',
    families: Object.freeze({
      gto_v31_training_spin: Object.freeze({
        tableSizes: Object.freeze([2, 3]),
        format: 'spins',
        catalogFormat: 'spins_wave4',
        objective: 'chip_ev',
        objectives: Object.freeze(['chip_ev']),
      }),
    }),
  }),
  // Training Wave 5 PioSOLVER 3.8.0 solves (M1/M2, <= 0.5% pot exploitability):
  // 6-Max 100 BB 4-Bet Pots (cash-008), 9-Max 12 BB BBA Stop & Go (mtt-019),
  // Node-Locked Exploitative trees (adv-003, adv-015, adv-016), and 5% 2 BB-cap Raked Cash.
  'training-wave5-pio380-20261202': Object.freeze({
    label: 'Wave 5',
    families: Object.freeze({
      gto_v31_training_cash: Object.freeze({
        tableSizes: Object.freeze([6]),
        format: 'cash',
        catalogFormat: 'cash_wave5',
        objective: 'cash_ev',
        objectives: Object.freeze(['cash_ev']),
      }),
      gto_v31_training_mtt: Object.freeze({
        tableSizes: Object.freeze([9]),
        format: 'mtt',
        catalogFormat: 'mtt_wave5',
        objective: 'chip_ev',
        objectives: Object.freeze(['chip_ev']),
      }),
      gto_v31_training_nodelock: Object.freeze({
        tableSizes: Object.freeze([6]),
        format: 'cash',
        catalogFormat: 'nodelock_wave5',
        objective: 'cash_ev',
        objectives: Object.freeze(['cash_ev']),
      }),
      gto_v31_training_cash_raked: Object.freeze({
        tableSizes: Object.freeze([6]),
        format: 'cash',
        catalogFormat: 'cash_raked_wave5',
        objective: 'cash_ev',
        objectives: Object.freeze(['cash_ev']),
        allowRake: true,
      }),
    }),
  }),
  // Training Wave 6 PioSOLVER 3.8.0 solves (M1/M2, <= 0.5% pot exploitability):
  // 9-Max 30 BB & 40 BB BBA 3-Bet Squeeze Pots (mtt-010 Squeeze Master).
  'training-wave6-pio380-20261202': Object.freeze({
    label: 'Wave 6',
    families: Object.freeze({
      gto_v31_training_mtt: Object.freeze({
        tableSizes: Object.freeze([9]),
        format: 'mtt',
        catalogFormat: 'mtt_wave6',
        objective: 'chip_ev',
        objectives: Object.freeze(['chip_ev']),
      }),
    }),
  }),
  // Training Wave 8 PioSOLVER 3.8.0 solves (M1/M2, <= 0.5% pot exploitability):
  // Multi-stakes raked cash tiers, Live Casino 200 BB deep 5x & straddle pots,
  // Live Casino exploitative node-locks (Calling Station, OMC Nit, Splashy Whale),
  // and linked Flop->Turn->River multi-street chains.
  'training-wave8-pio380-20261202': Object.freeze({
    label: 'Wave 8',
    families: Object.freeze({
      gto_v31_training_nodelock: Object.freeze({
        tableSizes: Object.freeze([6]),
        format: 'cash',
        catalogFormat: 'nodelock_wave5',
        objective: 'chip_ev',
        objectives: Object.freeze(['cash_ev', 'chip_ev']),
      }),
      gto_v31_training_cash_live: Object.freeze({
        tableSizes: Object.freeze([9]),
        format: 'cash',
        catalogFormat: 'cash_live_wave8',
        objective: 'chip_ev',
        objectives: Object.freeze(['cash_ev', 'chip_ev']),
        allowRake: true,
      }),
      gto_v31_training_cash_raked: Object.freeze({
        tableSizes: Object.freeze([6]),
        format: 'cash',
        catalogFormat: 'cash_raked_wave8',
        objective: 'chip_ev',
        objectives: Object.freeze(['cash_ev', 'chip_ev']),
        allowRake: true,
      }),
      gto_v31_training_multistreet: Object.freeze({
        tableSizes: Object.freeze([6]),
        format: 'cash',
        catalogFormat: 'multistreet_wave8',
        objective: 'chip_ev',
        objectives: Object.freeze(['cash_ev', 'chip_ev']),
      }),
    }),
  }),
  // Training Wave 9 PioSOLVER 3.8.0 solves (M1/M2, <= 0.5% pot exploitability):
  // Native PioSOLVER 3.8.0 ICM Postflop Trees (Bubble 30 BB & Final Table 40 BB)
  // and Extended 5-Runout-Class Multi-Street Chains.
  'training-wave9-pio380-20261202': Object.freeze({
    label: 'Wave 9',
    families: Object.freeze({
      gto_v31_training_mtt_icm: Object.freeze({
        tableSizes: Object.freeze([4, 6]),
        format: 'mtt',
        catalogFormat: 'mtt',
        objective: 'icm',
        objectives: Object.freeze(['icm']),
      }),
      gto_v31_training_multistreet: Object.freeze({
        tableSizes: Object.freeze([6]),
        format: 'cash',
        catalogFormat: 'multistreet_wave8',
        objective: 'cash_ev',
        objectives: Object.freeze(['cash_ev', 'chip_ev']),
      }),
    }),
  }),
});

/** The serving rule for one row's dataset and family, or null. */
export function pioV31ServableFamily(scenarioHash, gameType) {
  return PIO_V31_SERVABLE_DATASETS[pioV31DatasetOf(scenarioHash)]?.families?.[gameType] || null;
}

const PREFLOP_ORDER = Object.freeze({
  2: Object.freeze(['SB', 'BB']),
  3: Object.freeze(['BTN', 'SB', 'BB']),
  4: Object.freeze(['CO', 'BTN', 'SB', 'BB']),
  5: Object.freeze(['HJ', 'CO', 'BTN', 'SB', 'BB']),
  6: Object.freeze(['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB']),
  7: Object.freeze(['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB']),
  9: Object.freeze(['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB', 'BB']),
});

const SEAT_WORDS = Object.freeze({
  UTG: 'Under The Gun', 'UTG+1': 'UTG+1', MP: 'Middle Position', 'MP+1': 'MP+1',
  HJ: 'Hijack', CO: 'Cutoff', BTN: 'Button', SB: 'Small Blind', BB: 'Big Blind',
});

const STREET_WORDS = Object.freeze({ flop: 'Flop', turn: 'Turn', river: 'River' });

function fail(reason) {
  return { ok: false, reason };
}

/** Best action EV minus the second best, in big blinds (or BB-eq. ICM). */
function evGap(actions) {
  const evs = actions.map((action) => (
    Number.isFinite(action.chipEvBb) ? action.chipEvBb : action.tournamentUtilityEv
  )).sort((a, b) => b - a);
  return evs.length > 1 ? evs[0] - evs[1] : 0;
}

/** Two decimals at most, no trailing zeros: 3.15, 6.8, 80. */
export function formatBb(value) {
  return String(Math.round(Number(value) * 100) / 100);
}

export function seatWords(seat) {
  return SEAT_WORDS[seat] || String(seat || '');
}

/** The name the felt's seat ring uses for a seat at this table size. */
function feltSeat(seat, tableSize) {
  return tableSize === 2 && seat === 'SB' ? 'BTN/SB' : seat;
}

export function pioV31DatasetOf(scenarioHash) {
  const parts = String(scenarioHash || '').split(':');
  return parts[0] === 'v31' ? parts[1] || null : null;
}

/** 'AKs', 'QJo', 'TT' for a two-card holding. */
export function handNotation(cards) {
  const ranks = '23456789TJQKA';
  const [a, b] = [...cards].sort((x, y) => ranks.indexOf(y[0]) - ranks.indexOf(x[0]));
  if (a[0] === b[0]) return `${a[0]}${b[0]}`;
  return `${a[0]}${b[0]}${a[1] === b[1] ? 's' : 'o'}`;
}

/**
 * The preflop line of a single-raised pot, proved from the row. Returns the
 * opener, caller, raise size, starting stacks and every preflop action.
 */
export function reconstructPioV31Preflop(read) {
  if (!read?.ok) return fail('spot_unreadable');
  const { spot, node } = read;
  const state = node.complete_public_state;
  const explicit = spot.explicitPreflop || null;
  if (spot.potType !== 'srp' && !explicit) return fail('pot_type_not_single_raised');
  if (!['cash_ev', 'chip_ev', 'icm'].includes(spot.objective)) return fail('objective_not_supported');
  if (spot.objective === 'icm' && !spot.icmSnapshot) return fail('icm_snapshot_unverified');
  const tableSize = Number(state.table_size);
  const baseOrder = PREFLOP_ORDER[tableSize];
  if (!baseOrder) return fail('table_size_unsupported');
  const heroIndex = baseOrder.indexOf(spot.heroPosition);
  const villainIndex = baseOrder.indexOf(spot.villainPosition);
  if (heroIndex < 0 || villainIndex < 0) return fail('position_not_at_table');

  const chipsPerBb = state.chips_per_bb;
  // The small blind must be a whole number of chips.
  if (!Number.isSafeInteger(chipsPerBb) || chipsPerBb < 2 || chipsPerBb % 2 !== 0) return fail('chips_per_bb_unsupported');
  const smallBlindChips = chipsPerBb / 2;
  const positions = state.positions;
  const rootBehind = state.root_behind_chips;
  if (!Array.isArray(rootBehind) || rootBehind.length !== 2
    || rootBehind.some((value) => !Number.isSafeInteger(value) || value <= 0)) {
    return fail('root_stacks_missing');
  }

  if (explicit) {
    const straddleChips = explicit.straddleBb > 0 ? explicit.straddleBb * chipsPerBb : 0;
    const order = explicit.straddleBb > 0 && explicit.straddler && baseOrder[0] === explicit.straddler
      ? [...baseOrder.slice(1), baseOrder[0]]
      : baseOrder;
    const raiseChips = explicit.finalPreflopChips;
    const startChipsBySolverPlayer = rootBehind.map((behind) => behind + raiseChips);
    const startChipsBySeat = Object.fromEntries(baseOrder.map((seat) => [seat, Math.max(...startChipsBySolverPlayer)]));
    startChipsBySeat[positions[0]] = startChipsBySolverPlayer[0];
    startChipsBySeat[positions[1]] = startChipsBySolverPlayer[1];

    const posted = (seat) => {
      if (seat === 'SB') return smallBlindChips;
      if (seat === 'BB') return chipsPerBb;
      if (straddleChips > 0 && seat === explicit.straddler) return straddleChips;
      return 0;
    };
    const actions = [];
    if (explicit.potType === '4bet') {
      for (const seat of order) {
        if (seat === explicit.opener) actions.push({ street: 'preflop', actor: seat, action: 'raise', amountChips: explicit.openChips });
        else if (seat === explicit.threeBettor) actions.push({ street: 'preflop', actor: seat, action: 'raise', amountChips: explicit.threeBetChips });
        else actions.push({ street: 'preflop', actor: seat, action: 'fold', amountChips: null });
      }
      actions.push({ street: 'preflop', actor: explicit.fourBettor, action: 'raise', amountChips: explicit.fourBetChips });
      actions.push({ street: 'preflop', actor: explicit.caller, action: 'call', amountChips: explicit.fourBetChips });
    } else if (explicit.potType === 'squeeze') {
      for (const seat of order) {
        if (seat === explicit.opener) actions.push({ street: 'preflop', actor: seat, action: 'raise', amountChips: explicit.openChips });
        else if (seat === explicit.flatCaller) actions.push({ street: 'preflop', actor: seat, action: 'call', amountChips: explicit.openChips });
        else if (seat === explicit.threeBettor) actions.push({ street: 'preflop', actor: seat, action: 'raise', amountChips: explicit.threeBetChips });
        else actions.push({ street: 'preflop', actor: seat, action: 'fold', amountChips: null });
      }
      actions.push({ street: 'preflop', actor: explicit.caller, action: 'call', amountChips: explicit.threeBetChips });
      actions.push({ street: 'preflop', actor: explicit.flatCaller, action: 'fold', amountChips: null });
    } else if (explicit.potType === '3bet') {
      for (const seat of order) {
        if (seat === explicit.opener) actions.push({ street: 'preflop', actor: seat, action: 'raise', amountChips: explicit.openChips });
        else if (seat === explicit.threeBettor) actions.push({ street: 'preflop', actor: seat, action: 'raise', amountChips: explicit.threeBetChips });
        else actions.push({ street: 'preflop', actor: seat, action: 'fold', amountChips: null });
      }
      actions.push({ street: 'preflop', actor: explicit.caller, action: 'call', amountChips: explicit.threeBetChips });
    } else if (explicit.potType === 'limped') {
      for (const seat of order) {
        if (seat === explicit.opener) actions.push({ street: 'preflop', actor: seat, action: 'call', amountChips: explicit.openChips });
        else if (seat === explicit.caller) actions.push({ street: 'preflop', actor: seat, action: 'check', amountChips: null });
        else actions.push({ street: 'preflop', actor: seat, action: 'fold', amountChips: null });
      }
    } else {
      for (const seat of order) {
        if (seat === explicit.opener) actions.push({ street: 'preflop', actor: seat, action: 'raise', amountChips: explicit.openChips });
        else if (seat === explicit.caller) actions.push({ street: 'preflop', actor: seat, action: 'call', amountChips: explicit.openChips });
        else actions.push({ street: 'preflop', actor: seat, action: 'fold', amountChips: null });
      }
    }
    return {
      ok: true,
      tableSize,
      chipsPerBb,
      smallBlindChips,
      order: baseOrder,
      potType: explicit.potType,
      openerSeat: explicit.opener,
      openChips: explicit.openChips,
      openBb: explicit.openChips / chipsPerBb,
      flatCallerSeat: explicit.flatCaller || null,
      threeBettorSeat: explicit.threeBettor,
      threeBetChips: explicit.threeBetChips,
      threeBetBb: explicit.threeBetChips ? explicit.threeBetChips / chipsPerBb : null,
      fourBettorSeat: explicit.fourBettor || null,
      fourBetChips: explicit.fourBetChips || null,
      fourBetBb: explicit.fourBetChips ? explicit.fourBetChips / chipsPerBb : null,
      callerSeat: explicit.caller,
      straddleBb: explicit.straddleBb,
      straddlerSeat: explicit.straddler,
      anteChips: explicit.anteChips || 0,
      anteBb: explicit.anteChips ? explicit.anteChips / chipsPerBb : 0,
      raiseChips,
      raiseBb: raiseChips / chipsPerBb,
      deadChips: explicit.deadChips,
      startChipsBySeat,
      postedChipsBySeat: Object.fromEntries(baseOrder.map((seat) => [seat, posted(seat)])),
      actions,
    };
  }

  const order = baseOrder;
  const openerSeat = heroIndex < villainIndex ? spot.heroPosition : spot.villainPosition;
  const callerSeat = openerSeat === spot.heroPosition ? spot.villainPosition : spot.heroPosition;
  const aggressor = node.line_proof?.preflop_aggressor_solver_player;
  if (aggressor !== 0 && aggressor !== 1) return fail('preflop_aggressor_missing');
  if (positions[aggressor] !== openerSeat) return fail('preflop_aggressor_is_not_the_opener');

  const inHand = new Set([openerSeat, callerSeat]);
  const deadChips = (tableSize > 2 && !inHand.has('SB') ? smallBlindChips : 0)
    + (!inHand.has('BB') ? chipsPerBb : 0);
  const twiceRaise = state.root_pot_chips - deadChips;
  if (!Number.isSafeInteger(twiceRaise) || twiceRaise <= 0 || twiceRaise % 2 !== 0) {
    return fail('root_pot_is_not_a_single_raised_pot');
  }
  const raiseChips = twiceRaise / 2;
  // An open raise is more than the big blind and well short of a 3-bet.
  if (raiseChips <= chipsPerBb || raiseChips > 6 * chipsPerBb) return fail('raise_size_implausible');

  const startChipsBySolverPlayer = rootBehind.map((behind) => behind + raiseChips);
  const startChipsBySeat = Object.fromEntries(order.map((seat) => [seat, Math.max(...startChipsBySolverPlayer)]));
  startChipsBySeat[positions[0]] = startChipsBySolverPlayer[0];
  startChipsBySeat[positions[1]] = startChipsBySolverPlayer[1];

  const posted = (seat) => (seat === 'SB' ? smallBlindChips : seat === 'BB' ? chipsPerBb : 0);
  const actions = [];
  // Heads-up the small blind is the button and acts first preflop; at a
  // full table the order above is already the preflop order.
  for (const seat of order) {
    if (seat === openerSeat) actions.push({ street: 'preflop', actor: seat, action: 'raise', amountChips: raiseChips });
    else if (seat === callerSeat) actions.push({ street: 'preflop', actor: seat, action: 'call', amountChips: raiseChips });
    else actions.push({ street: 'preflop', actor: seat, action: 'fold', amountChips: null });
  }
  return {
    ok: true,
    tableSize,
    chipsPerBb,
    smallBlindChips,
    order,
    potType: 'srp',
    openerSeat,
    openChips: raiseChips,
    openBb: raiseChips / chipsPerBb,
    threeBettorSeat: null,
    threeBetChips: null,
    threeBetBb: null,
    callerSeat,
    straddleBb: 0,
    straddlerSeat: null,
    raiseChips,
    raiseBb: raiseChips / chipsPerBb,
    deadChips,
    startChipsBySeat,
    postedChipsBySeat: Object.fromEntries(order.map((seat) => [seat, posted(seat)])),
    actions,
  };
}

function actionId(family, chips) {
  if (family === 'fold' || family === 'check' || family === 'call') return family;
  return `${family === 'all_in' ? 'allin' : family}_${chips}`;
}

function policyFamily(spec) {
  if (spec?.all_in === true && ['bet', 'raise', 'all_in'].includes(spec?.family)) return 'all_in';
  return spec?.family;
}

/**
 * Every action at the node, with the exact chips it puts in (Pio's bNNN is
 * the acting player's total for the street) and the label a player sees.
 */
function nodeActions(read, startPotBb, cpb) {
  const { spot, node } = read;
  const actions = [];
  for (const action of spot.actions) {
    const spec = node.action_specs[action.code];
    const family = policyFamily(spec);
    if (!['fold', 'check', 'call', 'bet', 'raise', 'all_in'].includes(family)) return null;
    const target = /^b(\d+)$/.exec(action.code);
    const chips = target ? Number(target[1]) : null;
    if (['bet', 'raise', 'all_in'].includes(family) && !(chips > 0)) return null;
    if (['fold', 'check', 'call'].includes(family) && chips !== null) return null;
    const bigBlinds = chips === null ? null : chips / cpb;
    let label;
    if (family === 'fold') label = 'Fold';
    else if (family === 'check') label = 'Check';
    else if (family === 'call') label = `Call ${formatBb(spot.toCallBb)} BB`;
    else if (family === 'all_in') label = `All-In ${formatBb(bigBlinds)} BB`;
    else if (family === 'raise') label = `Raise To ${formatBb(bigBlinds)} BB`;
    else label = `Bet ${formatBb(bigBlinds)} BB (${Math.round((bigBlinds / startPotBb) * 100)}% Pot)`;
    actions.push({ code: action.code, id: actionId(family, chips), family, chips, bigBlinds, label });
  }
  return actions;
}

/** Everyone's chips in front this street, keyed by solver player. */
function streetTotals(state) {
  const contributions = state.contributions_chips;
  if (!Array.isArray(contributions) || contributions.length !== 2
    || contributions.some((value) => !Number.isSafeInteger(value) || value < 0)) return null;
  return contributions;
}

function presentTense(family) {
  return { check: 'check', bet: 'bet', raise: 'raise to', call: 'call', fold: 'fold', all_in: 'move all-in for' }[family] || family;
}

function pastTense(family) {
  return { check: 'checks', bet: 'bets', raise: 'raises to', call: 'calls', fold: 'folds', all_in: 'moves all-in for' }[family] || family;
}

/**
 * The postflop line in words, street by street, plus the structured felt
 * entries for the current street.
 */
function describePostflop(read, { heroSeat, startPotBySolverStreet }) {
  const { spot, node } = read;
  const state = node.complete_public_state;
  const board = spot.board;
  const streetCards = { flop: board.slice(0, 3), turn: board.slice(3, 4), river: board.slice(4, 5) };
  const lines = [];
  const felt = [];
  const tableSize = Number(state.table_size);
  for (const street of ['flop', 'turn', 'river']) {
    if (!streetCards[street]?.length) break;
    const entries = state.public_history.filter((entry) => entry.street === street);
    const isCurrent = street === spot.street;
    const words = entries.map((entry) => {
      const who = entry.position === heroSeat ? 'you' : `the ${seatWords(entry.position)}`;
      // Both players matched every earlier street, so each has put in half
      // of what the pot grew by since the flop.
      const behindAtStreetStart = state.root_behind_chips?.[entry.solver_player]
        - Math.round((startPotBySolverStreet[street] * state.chips_per_bb - state.root_pot_chips) / 2);
      const family = entry.all_in === true
        || (['bet', 'raise'].includes(entry.family) && entry.target_chips > 0 && entry.target_chips === behindAtStreetStart)
        ? 'all_in'
        : entry.family;
      const amount = ['bet', 'raise', 'all_in'].includes(family) ? ` ${formatBb(entry.target_chips / state.chips_per_bb)} BB` : '';
      if (isCurrent) {
        felt.push({
          position: feltSeat(entry.position, tableSize),
          action: family === 'check' ? 'Check' : family === 'bet' ? 'Bet' : family === 'raise' ? 'Raise' : family === 'call' ? 'Call' : family === 'all_in' ? 'All-In' : 'Fold',
          ...(entry.target_chips > 0 ? { amount: entry.target_chips / state.chips_per_bb } : {}),
        });
      }
      return `${who} ${entry.position === heroSeat ? presentTense(family) : pastTense(family)}${amount}`;
    });
    const cardsText = streetCards[street].join(' ');
    const potText = `${formatBb(startPotBySolverStreet[street])} BB pot`;
    const body = words.length ? `: ${words.join(', ')}` : '';
    lines.push(`${STREET_WORDS[street]} ${cardsText} (${potText})${body}.`);
  }
  return { lines, felt };
}

/**
 * The pot at the start of each street: the root pot on the flop, then every
 * matched wager from the streets before.
 */
function startPotsByStreet(state) {
  const cpb = state.chips_per_bb;
  const pots = { flop: state.root_pot_chips / cpb };
  let pot = state.root_pot_chips;
  for (const [street, next] of [['flop', 'turn'], ['turn', 'river']]) {
    const entries = state.public_history.filter((entry) => entry.street === street);
    const byPlayer = new Map();
    for (const entry of entries) {
      byPlayer.set(entry.solver_player ?? entry.position, Math.max(byPlayer.get(entry.solver_player ?? entry.position) || 0, entry.target_chips || 0));
    }
    const totals = [...byPlayer.values()];
    // A street that ended with a matched wager adds it from both players.
    const matched = totals.length === 2 ? Math.min(...totals) : 0;
    pot += matched * 2;
    pots[next] = pot / cpb;
  }
  return pots;
}

/**
 * Build the canonical SOLVER_EXACT question for one row and one holding.
 * `row` is a full `solved_spots_gold` row (provenance columns included).
 */
export function buildPioV31Question(row, holding, { gameId = null, questionId = null } = {}) {
  const dataset = pioV31DatasetOf(row?.scenario_hash);
  if (!dataset || !PIO_V31_SERVABLE_DATASETS[dataset]) return fail('dataset_not_servable');
  const family = pioV31ServableFamily(row?.scenario_hash, row?.game_type);
  if (!family) return fail('family_not_servable');
  const read = readPioV31Spot(row);
  if (!read.ok) return fail(`spot_${read.reason}`);
  const { spot, node } = read;
  const state = node.complete_public_state;
  if (spot.servingBlockers.length > 0) return fail(`blocked_${spot.servingBlockers[0]}`);
  const allowedObjectives = family.objectives || [family.objective];
  if (!allowedObjectives.includes(spot.objective)) return fail('objective_not_servable_for_family');
  const isIcm = spot.objective === 'icm';
  const icmSnap = isIcm ? spot.icmSnapshot : null;
  if (isIcm && !icmSnap) return fail('icm_snapshot_unverified');
  if (!family.tableSizes.includes(Number(state.table_size))) {
    return fail('table_size_not_servable_for_dataset');
  }
  const rakeTuple = Array.isArray(state.utility?.rake) && state.utility.rake.length === 2
    ? [Number(state.utility.rake[0]), Number(state.utility.rake[1])]
    : null;
  if (!rakeTuple || rakeTuple.some((v) => !Number.isFinite(v) || v < 0)) {
    return fail('rake_invalid');
  }
  if (!family.allowRake && (rakeTuple[0] !== 0 || rakeTuple[1] !== 0)) {
    return fail('rake_not_zero');
  }
  if (family.allowRake && (rakeTuple[0] > 0.15 || rakeTuple[1] > 10000)) {
    return fail('rake_out_of_bounds');
  }
  const preflop = reconstructPioV31Preflop(read);
  if (!preflop.ok) return preflop;
  const answer = pioV31AnswerForHolding(read, holding);
  if (!answer.ok) return fail(`holding_${answer.reason}`);

  const cpb = preflop.chipsPerBb;
  const actor = state.acting_solver_player;
  const villain = 1 - actor;
  const contributions = streetTotals(state);
  if (!contributions) return fail('street_contributions_missing');
  const startPotChips = state.pot_chips - contributions[0] - contributions[1];
  if (!(startPotChips > 0)) return fail('pot_inconsistent');
  const startPotBb = startPotChips / cpb;
  const actions = nodeActions(read, startPotBb, cpb);
  if (!actions) return fail('action_unsupported');
  if (new Set(actions.map((action) => action.id)).size !== actions.length) return fail('action_ids_collide');
  const facing = state.to_call_chips > 0;
  if (facing !== actions.some((action) => action.family === 'call')) return fail('node_semantics_inconsistent');

  const heroSeat = spot.heroPosition;
  const villainSeat = spot.villainPosition;
  const tableSize = preflop.tableSize;
  const startStreetBehind = (player) => state.remaining_chips[player] + contributions[player];

  // ---- the complete decision key ------------------------------------------
  const order = preflop.order;
  const spentByPlayer = state.total_spent_chips;
  const stackVector = order.map((seat, index) => {
    const startChips = preflop.startChipsBySeat[seat];
    let committed = preflop.postedChipsBySeat[seat];
    if (seat === positions(state)[actor] || seat === positions(state)[villain]) {
      const player = positions(state).indexOf(seat);
      committed = preflop.raiseChips + (Array.isArray(spentByPlayer) ? Number(spentByPlayer[player]) || 0 : 0);
    }
    return {
      seat: index,
      position: seat,
      stackChips: startChips,
      stackBb: startChips / cpb,
      committedChips: committed,
      active: seat === heroSeat || seat === villainSeat,
      allIn: false,
    };
  });
  const postflopActions = state.public_history.map((entry) => ({
    street: entry.street,
    actor: entry.position,
    action: entry.family === 'bet' && entry.all_in === true ? 'all_in' : entry.family,
    amountChips: entry.target_chips > 0 ? entry.target_chips : null,
    amountBb: entry.target_chips > 0 ? entry.target_chips / cpb : null,
    allIn: entry.all_in === true,
  }));
  const straddlerSeatIdx = preflop.straddlerSeat ? order.indexOf(preflop.straddlerSeat) : -1;
  const straddles = preflop.straddleBb > 0 && straddlerSeatIdx >= 0
    ? [{ seat: straddlerSeatIdx, amount: preflop.straddleBb * cpb }]
    : [];
  const key = createSolverPolicyKey({
    variant: 'nlh',
    bettingStructure: 'no_limit',
    tableSize,
    positions: {
      hero: heroSeat,
      villains: [villainSeat],
      button: tableSize === 2 ? 'SB' : 'BTN',
      smallBlind: 'SB',
      bigBlind: 'BB',
    },
    stackVector,
    blinds: { smallBlind: preflop.smallBlindChips, bigBlind: cpb, ante: 0, bigBlindAnte: preflop.anteChips || 0, straddles, complete: true },
    rake: rakeTuple[0] > 0
      ? { percent: +(rakeTuple[0] * 100).toFixed(4), capChips: rakeTuple[1], capBb: rakeTuple[1] / cpb, noFlopNoDrop: true, complete: true }
      : { percent: 0, capChips: 0, capBb: 0, noFlopNoDrop: false, complete: true },
    tournamentUtility: isIcm
      ? {
        mode: family.format === 'spins' ? 'sng' : 'mtt',
        model: 'icm',
        playersRemaining: icmSnap.playersRemaining,
        entrants: null,
        handForHand: icmSnap.handForHand,
        complete: true,
      }
      : { mode: 'cash', model: 'chip_ev', complete: true },
    payouts: isIcm ? [...icmSnap.payouts] : [],
    bounties: [],
    street: spot.street,
    board: spot.board,
    holding,
    publicActionHistory: {
      complete: true,
      actions: [
        ...preflop.actions.map((entry) => ({ ...entry, amountBb: entry.amountChips === null ? null : entry.amountChips / cpb })),
        ...postflopActions,
      ],
    },
    legalActions: actions.map((action) => ({
      action: action.family,
      exactChips: action.chips,
      allIn: action.family === 'all_in',
    })),
    sidePotEligibility: { complete: true, pots: [] },
  });

  // ---- the sealed policy ---------------------------------------------------
  const byCode = new Map(answer.actions.map((entry) => [entry.code, entry]));
  const policy = createSolverPolicyAnswer({
    kind: POLICY_KIND.EXACT,
    qualitySeal: QUALITY_SEAL.SOLVER_EXACT,
    policyVersion: PIO_V31_POLICY_VERSION,
    key,
    node: {
      semantics: facing ? NODE_SEMANTICS.FACING_WAGER : NODE_SEMANTICS.CHECK_OR_BET,
      sourceNode: state.node,
      actor: heroSeat,
      potBb: startPotBb,
      facingBetBb: state.to_call_chips / cpb,
    },
    actions: actions.map((action) => ({
      id: action.id,
      sourceCode: action.code,
      family: action.family,
      label: action.label,
      frequency: byCode.get(action.code).frequency,
      legal: true,
      size: action.chips === null
        ? { unit: 'none', chips: null, bigBlinds: null, potFraction: null, exact: false }
        : {
          unit: action.family === 'all_in' ? 'all_in' : 'chips',
          chips: action.chips,
          bigBlinds: action.bigBlinds,
          potFraction: action.bigBlinds / startPotBb,
          exact: true,
        },
      chipEvBb: isIcm ? null : byCode.get(action.code).evBb,
      tournamentUtilityEv: isIcm ? byCode.get(action.code).evBb : null,
    })),
    chipEv: isIcm ? { measuredByAction: false } : { measuredByAction: true, policy: answer.policyEvBb },
    tournamentUtilityEv: isIcm
      ? { measuredByAction: true, unit: 'bb_equivalent_payout_equity', policy: answer.policyEvBb }
      : { measuredByAction: false },
    sourceArtifact: {
      system: PIO_V31_SOURCE_SYSTEM,
      artifactId: row.id,
      scenarioHash: row.scenario_hash,
      solverVersion: row.solver_version,
      solverBinaryChecksum: row.solver_binary_checksum,
      machineId: row.machine_id,
      pipelineCommit: row.pipeline_commit,
      manifestVersion: row.manifest_version,
      manifestChecksum: row.manifest_checksum,
      sourceArtifactChecksum: row.source_artifact_checksum,
      qualityStatus: row.quality_status,
      auditedAt: new Date(row.audited_at).toISOString(),
      provenanceComplete: true,
    },
    validDomain: { exactMatchDimensions: ['all'], approximatedDimensions: [], exclusions: [] },
    confidence: { score: 1 },
    fallbackReason: null,
  });

  // ---- the player-facing question -----------------------------------------
  const ranked = [...policy.actions].sort((a, b) => b.frequency - a.frequency || a.id.localeCompare(b.id));
  const best = ranked[0];
  const startPots = startPotsByStreet(state);
  const postflop = describePostflop(read, { heroSeat, startPotBySolverStreet: startPots });
  const heroCards = [...holding];
  const heroHand = handNotation(heroCards);
  const startBb = preflop.startChipsBySeat[heroSeat] / cpb;
  const tableWords = family.format === 'spins'
    ? (tableSize === 2 ? 'Heads-Up Spin' : `${tableSize}-Handed Spin`)
    : family.format === 'mtt'
      ? `${tableSize}-Handed Tournament`
      : tableSize === 2
        ? 'Heads-Up Cash'
        : preflop.straddleBb > 0
          ? `${tableSize}-Handed Cash (${formatBb(preflop.straddleBb)} BB ${preflop.straddlerSeat} Live Straddle)`
          : `${tableSize}-Handed Cash`;
  const rakeWords = rakeTuple[0] > 0
    ? `${formatBb(rakeTuple[0] * 100)}% rake (${formatBb(rakeTuple[1] / cpb)} BB cap)`
    : 'no rake';
  const anteWords = preflop.anteBb > 0 ? `${formatBb(preflop.anteBb)} BB ante` : 'no ante';
  const termsWords = isIcm
    ? `${icmSnap.label} (${icmSnap.playersRemaining} left, ${icmSnap.payouts.length} paid: ${icmSnap.payouts.join(' / ')}), ${anteWords}`
    : family.format === 'cash' ? rakeWords : `chip EV (no ICM), ${anteWords}`;
  const foldedWords = tableSize === 2 ? '' : ', everyone else folds';
  let preflopLine;
  if (preflop.potType === '4bet') {
    const openPart = preflop.openerSeat === heroSeat
      ? `You raise to ${formatBb(preflop.openBb)} BB from the ${seatWords(heroSeat)}`
      : `The ${seatWords(preflop.openerSeat)} raises to ${formatBb(preflop.openBb)} BB`;
    const threeBetPart = preflop.threeBettorSeat === heroSeat
      ? `you 3-bet to ${formatBb(preflop.threeBetBb)} BB from the ${seatWords(heroSeat)}`
      : `the ${seatWords(preflop.threeBettorSeat)} 3-bets to ${formatBb(preflop.threeBetBb)} BB`;
    const fourBetPart = preflop.fourBettorSeat === heroSeat
      ? `you 4-bet to ${formatBb(preflop.fourBetBb)} BB`
      : `the ${seatWords(preflop.fourBettorSeat)} 4-bets to ${formatBb(preflop.fourBetBb)} BB`;
    const callPart = preflop.callerSeat === heroSeat
      ? 'you call'
      : `the ${seatWords(preflop.callerSeat)} calls`;
    preflopLine = `Preflop: ${openPart}${foldedWords}, ${threeBetPart}, ${fourBetPart}, and ${callPart}.`;
  } else if (preflop.potType === 'squeeze') {
    const openPart = preflop.openerSeat === heroSeat
      ? `You raise to ${formatBb(preflop.openBb)} BB from the ${seatWords(heroSeat)}`
      : `The ${seatWords(preflop.openerSeat)} raises to ${formatBb(preflop.openBb)} BB`;
    const flatPart = `the ${seatWords(preflop.flatCallerSeat)} calls`;
    const squeezePart = preflop.threeBettorSeat === heroSeat
      ? `you squeeze to ${formatBb(preflop.threeBetBb)} BB from the ${seatWords(heroSeat)}`
      : `the ${seatWords(preflop.threeBettorSeat)} squeezes to ${formatBb(preflop.threeBetBb)} BB`;
    const callPart = preflop.callerSeat === heroSeat
      ? 'you call'
      : `the ${seatWords(preflop.callerSeat)} calls`;
    preflopLine = `Preflop: ${openPart}, ${flatPart}, ${squeezePart}, ${callPart}, and the ${seatWords(preflop.flatCallerSeat)} folds.`;
  } else if (preflop.potType === '3bet') {
    const openPart = preflop.openerSeat === heroSeat
      ? `You raise to ${formatBb(preflop.openBb)} BB from the ${seatWords(heroSeat)}`
      : `The ${seatWords(preflop.openerSeat)} raises to ${formatBb(preflop.openBb)} BB`;
    const threeBetPart = preflop.threeBettorSeat === heroSeat
      ? `you 3-bet to ${formatBb(preflop.threeBetBb)} BB from the ${seatWords(heroSeat)}`
      : `the ${seatWords(preflop.threeBettorSeat)} 3-bets to ${formatBb(preflop.threeBetBb)} BB`;
    const callPart = preflop.callerSeat === heroSeat
      ? 'you call'
      : `the ${seatWords(preflop.callerSeat)} calls`;
    preflopLine = `Preflop: ${openPart}${foldedWords}, ${threeBetPart}, and ${callPart}.`;
  } else if (preflop.straddleBb > 0) {
    const straddlePart = preflop.straddlerSeat === heroSeat
      ? `You post a ${formatBb(preflop.straddleBb)} BB live straddle from ${seatWords(heroSeat)}`
      : `${seatWords(preflop.straddlerSeat)} posts a ${formatBb(preflop.straddleBb)} BB live straddle`;
    const openPart = preflop.openerSeat === heroSeat
      ? `you raise to ${formatBb(preflop.openBb)} BB from the ${seatWords(heroSeat)}`
      : `the ${seatWords(preflop.openerSeat)} raises to ${formatBb(preflop.openBb)} BB`;
    const callPart = preflop.callerSeat === heroSeat
      ? `you call from ${seatWords(heroSeat)}`
      : `${seatWords(preflop.callerSeat)} calls`;
    preflopLine = `Preflop: ${straddlePart}, ${openPart}${foldedWords}, and ${callPart}.`;
  } else if (preflop.potType === 'limped') {
    const isSbComplete = preflop.openerSeat === 'SB';
    const limpPart = preflop.openerSeat === heroSeat
      ? (isSbComplete ? 'you complete to 1 BB from the Small Blind' : `you limp for 1 BB from the ${seatWords(heroSeat)}`)
      : (isSbComplete ? 'the Small Blind completes to 1 BB' : `the ${seatWords(preflop.openerSeat)} limps for 1 BB`);
    const checkPart = preflop.callerSeat === heroSeat
      ? 'you check from the Big Blind'
      : 'the Big Blind checks';
    const leadFold = isSbComplete && tableSize === 3 ? 'The Button folds, ' : '';
    const midFold = !isSbComplete && tableSize === 3 ? ', the Small Blind folds' : '';
    const capLimp = leadFold ? limpPart : limpPart.charAt(0).toUpperCase() + limpPart.slice(1);
    preflopLine = `Preflop: ${leadFold}${capLimp}${midFold}, and ${checkPart}.`;
  } else {
    const openerWords = preflop.openerSeat === heroSeat
      ? `You raise to ${formatBb(preflop.raiseBb)} BB from the ${seatWords(heroSeat)}`
      : `The ${seatWords(preflop.openerSeat)} raises to ${formatBb(preflop.raiseBb)} BB`;
    const callerWords = preflop.callerSeat === heroSeat
      ? `you call from the ${seatWords(heroSeat)}`
      : `the ${seatWords(preflop.callerSeat)} calls`;
    preflopLine = `Preflop: ${openerWords}${foldedWords}, and ${callerWords}.`;
  }
  const facingAllIn = facing && actions.length === 2
    && state.remaining_chips[villain] === 0;
  const nodelockNote = spot.nodelockSummary ? `Exploitative Node-Lock: ${spot.nodelockSummary}` : null;
  const actionLine = [
    `${tableWords}, ${formatBb(startBb)} BB stacks, ${termsWords}.`,
    ...(nodelockNote ? [nodelockNote] : []),
    preflopLine,
    ...postflop.lines,
    `You hold ${heroCards.join(' ')} (${heroHand}).`,
  ].join(' ');
  const prompt = facingAllIn
    ? `${actionLine} Should you call?`
    : `${actionLine} What is your best action?`;

  // Facing an all-in the decision is Call or Fold, which the question
  // contract presents as Yes/No; it is not a bet node with raise choices.
  const nodeType = facingAllIn
    ? 'hero_faces_all_in'
    : facing
    ? 'hero_faces_bet'
    : (state.public_history.some((entry) => entry.street === spot.street && entry.family === 'check')
      ? 'checked_to_hero'
      : 'first_to_act');
  const percent = (value) => +(value * 100).toFixed(6);
  const gtoFrequencies = Object.fromEntries(policy.actions.map((action) => [action.id, percent(action.frequency)]));
  const frequencies = Object.fromEntries(policy.actions.map((action) => [action.id, action.frequency]));
  const actionEvOf = (action) => (isIcm ? action.tournamentUtilityEv : action.chipEvBb);
  const evUnitShort = isIcm ? 'BB eq.' : 'BB';
  const actionEVs = Object.fromEntries(policy.actions.map((action) => [action.id, +actionEvOf(action).toFixed(4)]));
  const evText = ranked
    .map((action) => `${action.label} ${Math.round(action.frequency * 100)}% (EV ${actionEvOf(action) >= 0 ? '+' : ''}${actionEvOf(action).toFixed(2)} ${evUnitShort})`)
    .join(', ');
  const bestEv = Math.max(...policy.actions.map(actionEvOf));
  const mixed = ranked.filter((action) => action.frequency >= 0.05).length > 1;
  const fieldStacksBb = isIcm ? icmSnap.fieldStacksChips.map((chips) => +(chips / cpb).toFixed(2)) : null;
  const explanation = [
    `PioSOLVER strategy for ${heroCards.join(' ')} at this exact node: ${evText}.`,
    mixed
      ? `The solver mixes here; ${best.label} is its most frequent action, and any action within ${answer.toleranceBb.toFixed(2)} ${evUnitShort} EV of the optimal line (max(0.05 BB, 0.5% pot)) is graded as best.`
      : `${best.label} is the solver's play with this hand.`,
    isIcm
      ? `EV is in BB-equivalent ICM payout equity (${icmSnap.label}: ${icmSnap.playersRemaining} left, ${icmSnap.payouts.length} paid [${icmSnap.payouts.join(' / ')}], field stacks ${fieldStacksBb.join(' / ')} BB); the best action here is worth ${bestEv >= 0 ? '+' : ''}${bestEv.toFixed(2)} BB eq.`
      : `EV is in big blinds, measured for every action against the solved ranges; the best action here is worth ${bestEv >= 0 ? '+' : ''}${bestEv.toFixed(2)} BB.`,
  ].join(' ');

  const scenarioHash = row.scenario_hash;
  // Deterministic: the same game, artifact and holding is the same question.
  const canonicalId = questionId
    || `pio31:${gameId || 'any'}:${row.id}:${normalizeHolding(heroCards).join('')}`;
  const options = policy.actions.map((action) => ({
    id: action.id,
    text: action.label,
    frequency: percent(action.frequency),
    sourceCode: action.sourceCode,
  }));
  const villainStreetTotal = contributions[villain] / cpb;
  const heroStreetTotal = contributions[actor] / cpb;

  const question = {
    id: canonicalId,
    type: 'PIO',
    source: 'DETERMINISTIC_SOLVER',
    generatorVersion: PIO_V31_GENERATOR_VERSION,
    question: prompt,
    heroHand,
    heroCards,
    boardCards: [...spot.board],
    options,
    correctAnswer: best.id,
    correctAnswerText: best.label,
    frequencies,
    gtoFrequencies,
    actionEVs,
    evData: {
      heroHand,
      actionEVs,
      policyEV: +answer.policyEvBb.toFixed(4),
      actionEVsMeasured: true,
      quality: 'SOLVER_EXACT_ACTION_EV',
      unit: isIcm ? 'bb_equivalent_payout_equity' : 'big_blinds',
    },
    explanation,
    evidenceDisclosure: PIO_V31_EXACT_DISCLOSURE,
    solverPolicy: policy,
    solverProvenance: {
      source: 'PioSOLVER',
      verified: true,
      system: PIO_V31_SOURCE_SYSTEM,
      artifactId: row.id,
      scenarioHash,
      solverVersion: row.solver_version,
      solverBinaryChecksum: row.solver_binary_checksum,
      machineId: row.machine_id,
      pipelineCommit: row.pipeline_commit,
      manifestVersion: row.manifest_version,
      manifestChecksum: row.manifest_checksum,
      sourceArtifactChecksum: row.source_artifact_checksum,
      qualityStatus: row.quality_status,
      auditedAt: policy.sourceArtifact.auditedAt,
      dataset,
      convergence: 'exploitability_at_most_1pct_pot',
    },
    sourceClassification: 'SOLVER_EXACT',
    dataQuality: 'SOLVER_EXACT',
    scenario: {
      board: spot.board.join(' '),
      boardCards: [...spot.board],
      street: spot.street,
      format: family.format,
      gameType: family.format === 'cash' ? 'cash' : family.format === 'spins' ? 'sng' : 'tournament',
      // Reflect actual preflop ante when present (e.g. BBA MTT / squeeze); 0 otherwise.
      ante: preflop.anteBb || 0,
      tableSize,
      solverTableExplicit: true,
      stackDepth: startBb,
      equalStackBb: null,
      heroHand,
      heroPosition: heroSeat,
      villainPosition: villainSeat,
      heroStack: startStreetBehind(actor) / cpb,
      villainStack: startStreetBehind(villain) / cpb,
      pot: startPotBb,
      toCall: state.to_call_chips / cpb,
      villainBet: state.to_call_chips / cpb,
      villainCommittedTotal: villainStreetTotal,
      heroCommittedTotal: heroStreetTotal,
      nodeType,
      solverNode: state.node,
      solverActionUnits: 'chips',
      scenarioHash,
      actionHistory: postflop.felt,
      preflopLine: {
        opener: preflop.openerSeat,
        caller: preflop.callerSeat,
        raiseToBb: preflop.raiseBb,
        ...(preflop.potType === '4bet' ? {
          threeBettor: preflop.threeBettorSeat,
          openBb: preflop.openBb,
          threeBetBb: preflop.threeBetBb,
          fourBettor: preflop.fourBettorSeat,
          fourBetBb: preflop.fourBetBb,
        } : {}),
        ...(preflop.potType === 'squeeze' ? {
          flatCaller: preflop.flatCallerSeat,
          threeBettor: preflop.threeBettorSeat,
          openBb: preflop.openBb,
          threeBetBb: preflop.threeBetBb,
        } : {}),
        ...(preflop.potType === '3bet' ? { threeBettor: preflop.threeBettorSeat, openBb: preflop.openBb, threeBetBb: preflop.threeBetBb } : {}),
        ...(preflop.straddleBb > 0 ? { straddleBb: preflop.straddleBb, straddler: preflop.straddlerSeat } : {}),
        ...(preflop.anteBb > 0 ? { anteBb: preflop.anteBb } : {}),
        potType: preflop.potType === '4bet' ? '4BP' : preflop.potType === 'squeeze' ? 'SQUEEZE' : preflop.potType === '3bet' ? '3BP' : preflop.potType === 'limped' ? 'LIMP' : 'SRP',
      },
      action: actionLine,
      ...(spot.nodelockProfile ? {
        nodelockProfile: spot.nodelockProfile,
        nodelockSummary: spot.nodelockSummary,
      } : {}),
      ...(rakeTuple[0] > 0 ? {
        rake: { percent: +(rakeTuple[0] * 100).toFixed(4), capBb: rakeTuple[1] / cpb },
      } : {}),
      context: {
        potType: preflop.potType === '4bet' ? '4BP' : preflop.potType === 'squeeze' ? 'SQUEEZE' : preflop.potType === '3bet' ? '3BP' : preflop.potType === 'limped' ? 'LIMP' : 'SRP',
        // Labels only: verbs here would read as the current street's action.
        line: preflop.potType === '4bet'
          ? `${seatWords(preflop.openerSeat)} Open, ${seatWords(preflop.threeBettorSeat)} 3-Bet, ${seatWords(preflop.fourBettorSeat)} 4-Bet, ${seatWords(preflop.callerSeat)} Call`
          : preflop.potType === 'squeeze'
            ? `${seatWords(preflop.openerSeat)} Open, ${seatWords(preflop.flatCallerSeat)} Call, ${seatWords(preflop.threeBettorSeat)} Squeeze, ${seatWords(preflop.callerSeat)} Call`
            : preflop.potType === '3bet'
              ? `${seatWords(preflop.openerSeat)} Open, ${seatWords(preflop.threeBettorSeat)} 3-Bet, ${seatWords(preflop.callerSeat)} Call`
              : preflop.potType === 'limped'
                ? `${seatWords(preflop.openerSeat)} Limp, ${seatWords(preflop.callerSeat)} Check`
                : preflop.straddleBb > 0
                  ? `${formatBb(preflop.straddleBb)} BB ${preflop.straddlerSeat} Straddle, ${seatWords(preflop.openerSeat)} Open, ${seatWords(preflop.callerSeat)} Call`
                  : `${seatWords(preflop.openerSeat)} Open, ${seatWords(preflop.callerSeat)} Call`,
        nodeRole: node.node_context?.node_role || null,
        texture: node.node_context?.texture_class || null,
        ...(spot.nodelockProfile ? {
          nodelockProfile: spot.nodelockProfile,
          nodelockSummary: spot.nodelockSummary,
        } : {}),
        ...(isIcm ? {
          icmModelId: icmSnap.modelId,
          icmStage: icmSnap.stage,
          icmLabel: icmSnap.label,
          payouts: [...icmSnap.payouts],
          playersRemaining: icmSnap.playersRemaining,
          fieldStacksBb,
        } : {}),
      },
      isMixedStrategy: mixed,
    },
  };
  const effectiveBehindBb = Math.min(startStreetBehind(actor), startStreetBehind(villain)) / cpb;
  const spr = startPotBb > 0 ? +(effectiveBehindBb / startPotBb).toFixed(2) : null;
  return {
    ok: true,
    question,
    policy,
    dataset,
    difficulty: {
      bestFrequency: best.frequency,
      secondFrequency: ranked[1]?.frequency ?? 0,
      evGapBb: evGap(policy.actions),
      rootPotBb: spot.rootPotBb,
    },
    spot: {
      street: spot.street,
      tableSize,
      heroSeat,
      villainSeat,
      heroIsInPosition: spot.heroIsInPosition,
      nodeRole: node.node_context?.node_role || null,
      facing,
      hasRaise: actions.some((action) => action.family === 'raise' || (facing && action.family === 'all_in')),
      heroCheckedThisStreet: state.public_history.some((entry) => entry.street === spot.street && entry.position === heroSeat && entry.family === 'check'),
      dataset,
      objective: spot.objective,
      icmStage: icmSnap?.stage || null,
      icmModelId: icmSnap?.modelId || null,
      spr,
    },
  };

  function positions(publicState) {
    return publicState.positions;
  }
}

/** Every holding the acting player reaches this node with, with its weight. */
export function pioV31ReachedHoldings(read, { minReach = 0.01 } = {}) {
  if (!read?.ok) return [];
  const ranks = '23456789TJQKA';
  const suits = 'cdhs';
  const cards = [];
  for (const rank of ranks) for (const suit of suits) cards.push(`${rank}${suit}`);
  const board = new Set(read.spot.board);
  const result = [];
  for (let high = 1; high < cards.length; high += 1) {
    for (let low = 0; low < high; low += 1) {
      const holding = [cards[high], cards[low]];
      if (board.has(holding[0]) || board.has(holding[1])) continue;
      const reach = read.heroRange[pioV31ComboIndex(holding)];
      if (Number.isFinite(reach) && reach >= minReach) result.push({ holding, reach });
    }
  }
  return result;
}

/**
 * How easy a graded decision is, from 0 (a coin flip between near-equal
 * actions) to 1 (one action, by a wide EV margin). Levels are deciles of it.
 */
export function pioV31Easiness(difficulty) {
  const freqMargin = Math.max(0, difficulty.bestFrequency - difficulty.secondFrequency);
  const evScale = Math.max(0.25, 0.1 * difficulty.rootPotBb);
  const evMargin = Math.min(1, Math.max(0, difficulty.evGapBb) / evScale);
  return 0.6 * freqMargin + 0.4 * evMargin;
}


