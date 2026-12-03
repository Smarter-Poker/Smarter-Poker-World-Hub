/**
 * MULTI-STACK PREFLOP REFERENCE CHARTS
 * -----------------------------------------------------------------------------
 * Extends the 100 BB 6-Max Cash teaching reference (`src/config/solverRanges.js`)
 * to multi-stack & multi-format study profiles:
 *   - `cash_6max`: 40 BB, 60 BB, 100 BB, 200 BB
 *   - `cash_9max_live`: 200 BB Live Casino (5x open + straddle adjustments)
 *   - `mtt_bba`: 30 BB & 50 BB MTT Big Blind Ante
 *
 * Clearly labeled `authored_reference` (honest provenance — never mislabeled as
 * a checksummed PioSOLVER binary export). Pure and fail-closed on unsupported
 * formats or stacks.
 */

import { RFI, BB_DEFENSE, FOUR_BET, getHandFrequencies } from '../../config/solverRanges.js';

export const MULTI_STACK_PROFILES = Object.freeze({
  cash_6max_40: Object.freeze({
    gameType: 'cash_6max',
    stackDepth: 40,
    label: '6-Max Cash 40 BB',
    subtitle: 'Short-Stack Cash (Lower Implied Odds, Higher High-Card Value)',
    rakeDisclosure: 'Authored 40 BB 6-Max Cash Reference',
    tightenFactor: 0.88,
    suitedConnectorPenalty: 0.25,
    broadwayBoost: 0.12,
    positionsByScenario: Object.freeze({
      rfi: Object.freeze(['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB']),
      vs3bet: Object.freeze(['UTG', 'CO', 'BTN']),
      bb_defense: Object.freeze(['UTG', 'CO', 'BTN', 'SB']),
    }),
  }),
  cash_6max_60: Object.freeze({
    gameType: 'cash_6max',
    stackDepth: 60,
    label: '6-Max Cash 60 BB',
    subtitle: 'Mid-Stack Cash (Balanced SPR & 3-Bet Jam Thresholds)',
    rakeDisclosure: 'Authored 60 BB 6-Max Cash Reference',
    tightenFactor: 0.94,
    suitedConnectorPenalty: 0.12,
    broadwayBoost: 0.06,
    positionsByScenario: Object.freeze({
      rfi: Object.freeze(['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB']),
      vs3bet: Object.freeze(['UTG', 'CO', 'BTN']),
      bb_defense: Object.freeze(['UTG', 'CO', 'BTN', 'SB']),
    }),
  }),
  cash_6max_100: Object.freeze({
    gameType: 'cash_6max',
    stackDepth: 100,
    label: '6-Max Cash 100 BB',
    subtitle: 'Standard 100 BB Online Cash Equilibrium Baseline',
    rakeDisclosure: 'Authored 100 BB 6-Max Cash Reference',
    tightenFactor: 1.0,
    suitedConnectorPenalty: 0.0,
    broadwayBoost: 0.0,
    positionsByScenario: Object.freeze({
      rfi: Object.freeze(['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB']),
      vs3bet: Object.freeze(['UTG', 'CO', 'BTN']),
      bb_defense: Object.freeze(['UTG', 'CO', 'BTN', 'SB']),
    }),
  }),
  cash_6max_200: Object.freeze({
    gameType: 'cash_6max',
    stackDepth: 200,
    label: '6-Max Cash 200 BB',
    subtitle: 'Deep-Stack Cash (High Implied Odds, Suited Connectors & Nutted Pairs)',
    rakeDisclosure: 'Authored 200 BB 6-Max Deep Cash Reference',
    tightenFactor: 1.05,
    suitedConnectorPenalty: -0.18,
    broadwayBoost: -0.06,
    positionsByScenario: Object.freeze({
      rfi: Object.freeze(['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB']),
      vs3bet: Object.freeze(['UTG', 'CO', 'BTN']),
      bb_defense: Object.freeze(['UTG', 'CO', 'BTN', 'SB']),
    }),
  }),
  cash_9max_live_200: Object.freeze({
    gameType: 'cash_9max_live',
    stackDepth: 200,
    label: '9-Max Live Casino 200 BB',
    subtitle: 'Live $2/$5 & $5/$10 Deep (5x Opens, Tighter EP, Higher Multiway Nut Potential)',
    rakeDisclosure: 'Authored 9-Max Live Casino 200 BB Reference',
    tightenFactor: 0.84,
    suitedConnectorPenalty: -0.12,
    broadwayBoost: -0.04,
    positionsByScenario: Object.freeze({
      rfi: Object.freeze(['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB']),
      vs3bet: Object.freeze(['UTG', 'CO', 'BTN']),
      bb_defense: Object.freeze(['UTG', 'CO', 'BTN', 'SB']),
    }),
  }),
  mtt_bba_30: Object.freeze({
    gameType: 'mtt_bba',
    stackDepth: 30,
    label: 'MTT 30 BB (BBA)',
    subtitle: '30 BB Big Blind Ante (Wider BB Defends, Re-Jam Aware Opens)',
    rakeDisclosure: 'Authored 30 BB MTT Big Blind Ante Reference (No Rake)',
    tightenFactor: 0.96,
    suitedConnectorPenalty: 0.22,
    broadwayBoost: 0.14,
    bbAnteBonus: 0.16,
    positionsByScenario: Object.freeze({
      rfi: Object.freeze(['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB']),
      vs3bet: Object.freeze(['UTG', 'CO', 'BTN']),
      bb_defense: Object.freeze(['UTG', 'CO', 'BTN', 'SB']),
    }),
  }),
  mtt_bba_50: Object.freeze({
    gameType: 'mtt_bba',
    stackDepth: 50,
    label: 'MTT 50 BB (BBA)',
    subtitle: '50 BB Mid-Stage MTT With 1 BB Ante (Zero-Rake Wide Defending)',
    rakeDisclosure: 'Authored 50 BB MTT Big Blind Ante Reference (No Rake)',
    tightenFactor: 1.04,
    suitedConnectorPenalty: -0.05,
    broadwayBoost: 0.05,
    bbAnteBonus: 0.12,
    positionsByScenario: Object.freeze({
      rfi: Object.freeze(['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB']),
      vs3bet: Object.freeze(['UTG', 'CO', 'BTN']),
      bb_defense: Object.freeze(['UTG', 'CO', 'BTN', 'SB']),
    }),
  }),
});

const RANKS = '23456789TJQKA';

function isSuitedConnectorOrSmallPair(hand) {
  if (hand.length === 2) return RANKS.indexOf(hand[0]) <= 5; // 22-77
  if (!hand.endsWith('s')) return false;
  const r1 = RANKS.indexOf(hand[0]);
  const r2 = RANKS.indexOf(hand[1]);
  return r1 <= 9 && (r1 - r2) <= 2; // JTs down to 54s/64s
}

function isOffsuitBroadway(hand) {
  if (!hand.endsWith('o')) return false;
  const r1 = RANKS.indexOf(hand[0]);
  const r2 = RANKS.indexOf(hand[1]);
  return r1 >= 9 && r2 >= 8;
}

function isPlayableBbAnteBorderline(hand, position) {
  // Never widen unplayable offsuit trash (72o, 82o, 92o, 32o, etc.)
  if (hand.length === 2) return true;
  const r1 = RANKS.indexOf(hand[0]);
  const r2 = RANKS.indexOf(hand[1]);
  if (r1 < 0 || r2 < 0) return false;
  const isLateOpen = position === 'BTN' || position === 'SB' || position === 'CO';
  if (hand.endsWith('s')) {
    // Suited high cards (Axs, Kxs, Qxs, Jxs) or suited connectors/gappers (gap <= 2, 53s+)
    if (r1 >= 9) return true;
    if ((r1 - r2) <= 2 && r1 >= 3) return true;
    return isLateOpen && r1 >= 7 && (r1 - r2) <= 3;
  }
  // Offsuit: only Aces (A5o+), Broadways (T8o+), or late-position connectors (87o+)
  if (r1 === 12 && r2 >= 3) return true;
  if (r1 >= 8 && r2 >= 6) return true;
  return isLateOpen && (r1 - r2) <= 1 && r1 >= 6;
}

export function resolveMultiStackProfile(gameType, stackDepth) {
  if (typeof gameType !== 'string' || !gameType.trim()) return null;
  const depth = Number(stackDepth);
  if (!Number.isInteger(depth) || depth <= 0) return null;
  const key = `${gameType.trim()}_${depth}`;
  return Object.hasOwn(MULTI_STACK_PROFILES, key) ? MULTI_STACK_PROFILES[key] : null;
}

/**
 * Compute deterministic multi-stack frequencies for one hand class from the
 * 100 BB baseline and the stack/format profile parameters.
 */
export function getMultiStackHandFrequencies(profile, scenario, position, hand) {
  const baseSpot = scenario === 'rfi'
    ? RFI[position]
    : scenario === 'vs3bet'
      ? FOUR_BET[`${position}_vs_3bet`]
      : BB_DEFENSE[`vs_${position}`];

  if (!baseSpot || !profile) return { raise: 0, call: 0, fold: 1 };

  const base = getHandFrequencies(baseSpot, hand);
  if (profile.gameType === 'cash_6max' && profile.stackDepth === 100) {
    return base;
  }

  let active = Math.max(0, 1 - (Number(base.fold) || 0));
  let widenedBorderline = false;
  if (active <= 0.005) {
    // Only widen playable borderline hands for BB ante defense, or 200BB deep
    // suited connectors in non-UTG RFI / BB defense (never vs3bet or trash).
    const canWidenBbAnte = scenario === 'bb_defense'
      && (profile.bbAnteBonus || 0) > 0
      && isPlayableBbAnteBorderline(hand, position);
    const canWidenDeep = profile.stackDepth >= 200
      && scenario !== 'vs3bet'
      && !(profile.gameType === 'cash_9max_live' && position === 'UTG')
      && isSuitedConnectorOrSmallPair(hand);
    if (!canWidenBbAnte && !canWidenDeep) return { raise: 0, call: 0, fold: 1 };
    active = canWidenBbAnte ? 0.35 : 0.25;
    widenedBorderline = true;
  } else {
    let mult = profile.tightenFactor || 1.0;
    if (isSuitedConnectorOrSmallPair(hand)) mult -= (profile.suitedConnectorPenalty || 0);
    if (isOffsuitBroadway(hand)) mult += (profile.broadwayBoost || 0);
    if (scenario === 'bb_defense' && profile.bbAnteBonus) mult += profile.bbAnteBonus;
    // Pure core hands (AA/KK/QQ/AKs etc. at 100% continue) never fold due to
    // generic stack/format tightening (mult < 1); only marginal/mixed hands tighten.
    if (active >= 0.99 && mult < 1) {
      active = 1;
    } else {
      active = Math.min(1, Math.max(0, active * mult));
    }
  }

  if (active <= 0.02) return { raise: 0, call: 0, fold: 1 };

  const baseActive = (Number(base.raise) || 0) + (Number(base.call) || 0);
  const raiseShare = baseActive > 0.01
    ? (Number(base.raise) || 0) / baseActive
    : (scenario === 'rfi' ? 1 : (widenedBorderline && scenario === 'bb_defense' ? 0 : 0.2));
  const raise = +(active * raiseShare).toFixed(4);
  const call = +(active - raise).toFixed(4);
  const fold = +(Math.max(0, 1 - raise - call)).toFixed(4);
  return { raise, call, fold };
}
