/**
 * MULTI-STACK PREFLOP REFERENCE CHARTS
 * -----------------------------------------------------------------------------
 * Extends the 100 BB 6-Max Cash teaching reference (`src/config/solverRanges.js`)
 * to multi-stack & multi-format study profiles:
 *   - `cash_6max`: 40 BB, 60 BB, 100 BB, 200 BB
 *   - `cash_9max_live`: 200 BB Live Casino (5x open + straddle adjustments)
 *   - `mtt_bba`: 30 BB & 50 BB MTT Big Blind Ante
 *
 * Clearly labeled `authored_reference` (honest provenance - never mislabeled as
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
    positions: Object.freeze(['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB']),
    positionsByScenario: Object.freeze({
      rfi: Object.freeze(['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB']),
      vs3bet: Object.freeze(['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN']),
      bb_defense: Object.freeze(['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB']),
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
const CANONICAL_HANDS = new Set();
for (let i = 12; i >= 0; i -= 1) {
  for (let j = i; j >= 0; j -= 1) {
    if (i === j) {
      CANONICAL_HANDS.add(`${RANKS[i]}${RANKS[j]}`);
    } else {
      CANONICAL_HANDS.add(`${RANKS[i]}${RANKS[j]}s`);
      CANONICAL_HANDS.add(`${RANKS[i]}${RANKS[j]}o`);
    }
  }
}

function isSuitedConnectorOrSmallPair(hand) {
  if (typeof hand !== 'string' || !CANONICAL_HANDS.has(hand)) return false;
  if (hand.length === 2) return hand[0] === hand[1] && RANKS.indexOf(hand[0]) <= 5; // 22-77
  if (!hand.endsWith('s')) return false;
  const r1 = RANKS.indexOf(hand[0]);
  const r2 = RANKS.indexOf(hand[1]);
  return r1 > r2 && r1 <= 9 && (r1 - r2) <= 2; // JTs down to 54s/64s
}

function isOffsuitBroadway(hand) {
  if (typeof hand !== 'string' || !CANONICAL_HANDS.has(hand) || !hand.endsWith('o')) return false;
  const r1 = RANKS.indexOf(hand[0]);
  const r2 = RANKS.indexOf(hand[1]);
  return r1 > r2 && r1 >= 9 && r2 >= 8;
}

function isPlayableBbAnteBorderline(hand, position) {
  // Never widen unplayable offsuit trash (72o, 82o, 92o, 32o, etc.)
  if (typeof hand !== 'string' || !CANONICAL_HANDS.has(hand)) return false;
  if (hand.length === 2) return true;
  const r1 = RANKS.indexOf(hand[0]);
  const r2 = RANKS.indexOf(hand[1]);
  if (r1 < 0 || r2 < 0 || r1 <= r2) return false;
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

const NINE_MAX_POSITION_SCALES = Object.freeze({
  rfi: Object.freeze({
    UTG: { baseKey: 'UTG', scale: 0.78 },
    'UTG+1': { baseKey: 'UTG', scale: 0.88 },
    'UTG+2': { baseKey: 'UTG', scale: 0.98 },
    LJ: { baseKey: 'MP', scale: 0.96 },
    MP: { baseKey: 'MP', scale: 1.0 },
    HJ: { baseKey: 'HJ', scale: 1.0 },
    CO: { baseKey: 'CO', scale: 1.0 },
    BTN: { baseKey: 'BTN', scale: 1.0 },
    SB: { baseKey: 'SB', scale: 1.0 },
  }),
  vs3bet: Object.freeze({
    UTG: { baseKey: 'UTG_vs_3bet', scale: 0.85 },
    'UTG+1': { baseKey: 'UTG_vs_3bet', scale: 0.92 },
    'UTG+2': { baseKey: 'UTG_vs_3bet', scale: 0.98 },
    LJ: { baseKey: 'CO_vs_3bet', scale: 0.90 },
    MP: { baseKey: 'CO_vs_3bet', scale: 0.94 },
    HJ: { baseKey: 'CO_vs_3bet', scale: 0.97 },
    CO: { baseKey: 'CO_vs_3bet', scale: 1.0 },
    BTN: { baseKey: 'BTN_vs_3bet', scale: 1.0 },
    SB: { baseKey: 'BTN_vs_3bet', scale: 0.95 },
  }),
  bb_defense: Object.freeze({
    UTG: { baseKey: 'vs_UTG', scale: 0.85 },
    'UTG+1': { baseKey: 'vs_UTG', scale: 0.93 },
    'UTG+2': { baseKey: 'vs_UTG', scale: 1.02 },
    LJ: { baseKey: 'vs_CO', scale: 0.88 },
    MP: { baseKey: 'vs_CO', scale: 0.92 },
    HJ: { baseKey: 'vs_CO', scale: 0.96 },
    CO: { baseKey: 'vs_CO', scale: 1.0 },
    BTN: { baseKey: 'vs_BTN', scale: 1.0 },
    SB: { baseKey: 'vs_SB', scale: 1.0 },
  }),
});

const PREMIUM_VALUE_HANDS = new Set(['AA', 'KK', 'QQ', 'AKs', 'AKo']);
const POLAR_BLOCKER_HANDS = new Set(['A5s', 'A4s', 'A3s', 'A2s', 'K5s', 'K4s', 'K3s', 'K2s', 'AJo', 'ATo', 'KQo']);
const SUITED_WHEEL_BLOCKERS = new Set(['A5s', 'A4s', 'A3s', 'A2s']);
const DEEP_FLATTING_IMPLIED_HANDS = new Set(['88', '99', 'TT', 'KJs', 'KTs', 'QJs', 'QTs', 'JTs']);

function resolveBaselineSpotAndScale(profile, scenario, position) {
  const cleanPos = String(position || '').trim().toUpperCase().replace(/^VS_/, '');
  if (!cleanPos || cleanPos === 'BB') return { baseSpot: null, positionScale: 1.0, cleanPos };

  const isNineMax = profile?.gameType === 'cash_9max_live';
  const nineMaxEntry = NINE_MAX_POSITION_SCALES[scenario]?.[cleanPos] || null;

  if (scenario === 'rfi') {
    const baseKey = isNineMax && nineMaxEntry ? nineMaxEntry.baseKey : cleanPos;
    return {
      baseSpot: RFI[baseKey] || (nineMaxEntry ? RFI[nineMaxEntry.baseKey] : null),
      positionScale: isNineMax && nineMaxEntry ? nineMaxEntry.scale : 1.0,
      cleanPos,
    };
  }
  if (scenario === 'vs3bet') {
    const directKey = `${cleanPos}_vs_3bet`;
    const baseKey = isNineMax && nineMaxEntry ? nineMaxEntry.baseKey : directKey;
    return {
      baseSpot: FOUR_BET[baseKey] || (nineMaxEntry ? FOUR_BET[nineMaxEntry.baseKey] : null),
      positionScale: isNineMax && nineMaxEntry ? nineMaxEntry.scale : 1.0,
      cleanPos,
    };
  }
  if (scenario === 'bb_defense') {
    const directKey = `vs_${cleanPos}`;
    const baseKey = isNineMax && nineMaxEntry ? nineMaxEntry.baseKey : directKey;
    return {
      baseSpot: BB_DEFENSE[baseKey] || (nineMaxEntry ? BB_DEFENSE[nineMaxEntry.baseKey] : null),
      positionScale: isNineMax && nineMaxEntry ? nineMaxEntry.scale : 1.0,
      cleanPos,
    };
  }
  return { baseSpot: null, positionScale: 1.0, cleanPos };
}

/**
 * Compute deterministic multi-stack frequencies for one hand class from the
 * 100 BB baseline and the stack/format profile parameters.
 */
export function getMultiStackHandFrequencies(profile, scenario, position, hand) {
  if (!profile || typeof hand !== 'string' || !CANONICAL_HANDS.has(hand)) {
    return { raise: 0, call: 0, fold: 1 };
  }
  const { baseSpot, positionScale, cleanPos } = resolveBaselineSpotAndScale(profile, scenario, position);
  if (!baseSpot) return { raise: 0, call: 0, fold: 1 };

  const base = getHandFrequencies(baseSpot, hand);
  if (profile.gameType === 'cash_6max' && profile.stackDepth === 100) {
    return base;
  }

  let active = Math.max(0, 1 - (Number(base.fold) || 0));
  let widenedBorderline = false;
  if (active <= 0.005) {
    // Only widen playable borderline hands for BB ante defense, or 200BB deep
    // suited connectors in non-EP RFI / BB defense (never vs3bet or trash).
    const canWidenBbAnte = scenario === 'bb_defense'
      && (profile.bbAnteBonus || 0) > 0
      && isPlayableBbAnteBorderline(hand, cleanPos);
    const isNineMaxEarly = profile.gameType === 'cash_9max_live'
      && ['UTG', 'UTG+1', 'UTG+2'].includes(cleanPos);
    const canWidenDeep = profile.stackDepth >= 200
      && scenario !== 'vs3bet'
      && !isNineMaxEarly
      && isSuitedConnectorOrSmallPair(hand);
    if (!canWidenBbAnte && !canWidenDeep) return { raise: 0, call: 0, fold: 1 };
    active = canWidenBbAnte ? 0.35 : 0.25;
    widenedBorderline = true;
  } else {
    let mult = (profile.tightenFactor || 1.0) * positionScale;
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
  let raiseShare = baseActive > 0.01
    ? (Number(base.raise) || 0) / baseActive
    : (scenario === 'rfi' ? 1 : (widenedBorderline && scenario === 'bb_defense' ? 0 : 0.2));

  // Stack-depth-dependent 3-bet / 4-bet / jam vs flatting shift on facing-raise spots
  if (scenario !== 'rfi' && !widenedBorderline) {
    if (profile.stackDepth <= 40) {
      // Short stacks (30-40BB): higher 3-bet/jam frequency on polarized blockers & premiums
      if (PREMIUM_VALUE_HANDS.has(hand)) {
        raiseShare = Math.min(1, raiseShare + 0.12);
      } else if (POLAR_BLOCKER_HANDS.has(hand)) {
        raiseShare = Math.min(0.95, raiseShare + 0.18);
      } else if (isSuitedConnectorOrSmallPair(hand)) {
        raiseShare = Math.max(0, raiseShare - 0.05);
      }
    } else if (profile.stackDepth >= 200) {
      // Deep stacks (200BB): widen flatting on implied-odds hands & polarize 3-betting
      if (PREMIUM_VALUE_HANDS.has(hand)) {
        raiseShare = Math.min(1, raiseShare + 0.08);
      } else if (SUITED_WHEEL_BLOCKERS.has(hand)) {
        raiseShare = Math.min(0.92, raiseShare + 0.10);
      } else if (isSuitedConnectorOrSmallPair(hand) || DEEP_FLATTING_IMPLIED_HANDS.has(hand)) {
        raiseShare = Math.max(0, raiseShare - 0.12);
      }
    }
  }

  const clampedActive = Math.min(1, Math.max(0, +active.toFixed(4)));
  const raise = scenario === 'rfi'
    ? clampedActive
    : Math.min(clampedActive, Math.max(0, +(clampedActive * raiseShare).toFixed(4)));
  const call = scenario === 'rfi'
    ? 0
    : Math.max(0, +(clampedActive - raise).toFixed(4));
  const fold = Math.max(0, +(1 - raise - call).toFixed(4));
  return { raise: raise || 0, call: call || 0, fold: fold || 0 };
}
