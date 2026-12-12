/**
 * WAVE 17 PLO HAND TAXONOMY & OMAHA WRAP/LOW ENGINE
 * -----------------------------------------------------------------------------
 * Pure isomorphic ESM module (zero network, zero DB, zero side effects).
 * Supports PLO4, PLO5, PLO6, and PLO8 (Omaha Hi-Lo 8-or-Better) hand
 * classification, suit structure, connectivity, nut flush blocker detection,
 * exact Omaha 2-hole + 3-board wrap out counting, and PLO8 low eligibility.
 */

export const PLO_VARIANT_CARD_COUNTS = Object.freeze({
  plo4: 4,
  plo5: 5,
  plo6: 6,
  plo8: 4,
});

const VARIANT_ALIASES = Object.freeze({
  plo: 'plo4',
  plo4: 'plo4',
  omaha: 'plo4',
  omaha4: 'plo4',
  plo5: 'plo5',
  omaha5: 'plo5',
  plo6: 'plo6',
  omaha6: 'plo6',
  plo8: 'plo8',
  omaha8: 'plo8',
  omahahilo: 'plo8',
  plo_hilo: 'plo8',
});

const RANK_CHARS = '23456789TJQKA';
const RANK_TO_VALUE = Object.freeze({
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  T: 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
});

const SUIT_SYMBOL_TO_CODE = Object.freeze({
  s: 's',
  h: 'h',
  d: 'd',
  c: 'c',
  '\u2660': 's',
  '\u2665': 'h',
  '\u2666': 'd',
  '\u2663': 'c',
});

const LOW_RANK_VALUES = new Set([14, 2, 3, 4, 5, 6, 7, 8]);

const FULL_DECK = Object.freeze(
  Array.from(RANK_CHARS).flatMap((rank) =>
    ['s', 'h', 'd', 'c'].map((suit) =>
      Object.freeze({
        code: `${rank}${suit}`,
        rank,
        suit,
        value: RANK_TO_VALUE[rank],
      }),
    ),
  ),
);

function parseSingleCard(raw) {
  if (typeof raw !== 'string') return null;
  let token = raw.trim();
  if (!token) return null;
  if (token.startsWith('10') && token.length === 3) {
    token = `T${token[2]}`;
  }
  if (token.length !== 2) return null;
  const rank = token[0].toUpperCase();
  const suitRaw = token[1];
  const suit = SUIT_SYMBOL_TO_CODE[suitRaw] || SUIT_SYMBOL_TO_CODE[suitRaw.toLowerCase()];
  if (!RANK_TO_VALUE[rank] || !suit) return null;
  return {
    code: `${rank}${suit}`,
    rank,
    suit,
    value: RANK_TO_VALUE[rank],
  };
}

function parseCardList(input) {
  if (input == null) return { ok: true, cards: [] };
  let tokens = [];
  if (Array.isArray(input)) {
    tokens = input.map((item) => String(item ?? '').trim()).filter(Boolean);
  } else if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return { ok: true, cards: [] };
    if (/[\s,|/-]/.test(trimmed)) {
      tokens = trimmed.split(/[\s,|/-]+/).filter(Boolean);
    } else {
      const normalized = trimmed.replace(/10/g, 'T');
      if (normalized.length % 2 !== 0) {
        return { ok: false, error: 'Malformed compact card string length' };
      }
      for (let i = 0; i < normalized.length; i += 2) {
        tokens.push(normalized.slice(i, i + 2));
      }
    }
  } else {
    return { ok: false, error: 'Cards must be an array or string' };
  }

  const cards = [];
  for (const token of tokens) {
    const parsed = parseSingleCard(token);
    if (!parsed) {
      return { ok: false, error: `Invalid card token: ${token}` };
    }
    cards.push(parsed);
  }
  return { ok: true, cards };
}

function normalizePloVariant(variant) {
  const key = String(variant || 'plo4').trim().toLowerCase().replace(/[\s-]+/g, '');
  return VARIANT_ALIASES[key] || null;
}

function computeSuitStructure(holeCards) {
  const counts = new Map();
  for (const card of holeCards) {
    counts.set(card.suit, (counts.get(card.suit) || 0) + 1);
  }
  if (counts.size === 1) return 'monotone';
  let suitedSuits = 0;
  let maxSuitCount = 0;
  for (const count of counts.values()) {
    if (count >= 2) suitedSuits += 1;
    if (count > maxSuitCount) maxSuitCount = count;
  }
  if (suitedSuits >= 3) return 'triple-suited';
  if (suitedSuits === 2) return 'double-suited';
  if (suitedSuits === 1 && maxSuitCount >= 3) return 'three-suited';
  if (suitedSuits === 1) return 'single-suited';
  return 'rainbow';
}

function bestFourCardSpan(distinctValues) {
  if (distinctValues.length < 4) return Infinity;
  const sortedHigh = [...distinctValues].sort((a, b) => a - b);
  let minSpan = Infinity;
  for (let i = 0; i <= sortedHigh.length - 4; i += 1) {
    const span = sortedHigh[i + 3] - sortedHigh[i];
    if (span < minSpan) minSpan = span;
  }
  if (distinctValues.includes(14)) {
    const sortedLow = distinctValues
      .map((v) => (v === 14 ? 1 : v))
      .sort((a, b) => a - b);
    for (let i = 0; i <= sortedLow.length - 4; i += 1) {
      const span = sortedLow[i + 3] - sortedLow[i];
      if (span < minSpan) minSpan = span;
    }
  }
  return minSpan;
}

function computeConnectivity(holeCards) {
  const rankCounts = new Map();
  for (const card of holeCards) {
    rankCounts.set(card.value, (rankCounts.get(card.value) || 0) + 1);
  }
  const distinctValues = Array.from(rankCounts.keys());
  const hasPair = Array.from(rankCounts.values()).some((c) => c >= 2);

  if (distinctValues.length < 4) {
    return 'paired';
  }
  const span = bestFourCardSpan(distinctValues);
  if (span === 3) return 'rundown';
  if (span === 4) return 'one-gapper';
  if (span === 5) return 'two-gapper';
  if (hasPair) return 'paired';
  return 'disconnected';
}

function checkHasNutFlushBlocker(holeCards, boardCards) {
  const holeSuitCounts = new Map();
  const holeAceSuits = new Set();
  const holeSuitRanks = new Map();
  for (const card of holeCards) {
    holeSuitCounts.set(card.suit, (holeSuitCounts.get(card.suit) || 0) + 1);
    if (!holeSuitRanks.has(card.suit)) holeSuitRanks.set(card.suit, new Set());
    holeSuitRanks.get(card.suit).add(card.value);
    if (card.value === 14) holeAceSuits.add(card.suit);
  }

  if (boardCards.length >= 3) {
    const boardSuitCounts = new Map();
    const boardSuitRanks = new Map();
    for (const card of boardCards) {
      boardSuitCounts.set(card.suit, (boardSuitCounts.get(card.suit) || 0) + 1);
      if (!boardSuitRanks.has(card.suit)) boardSuitRanks.set(card.suit, new Set());
      boardSuitRanks.get(card.suit).add(card.value);
    }
    let maxBoardSuitCount = 0;
    for (const count of boardSuitCounts.values()) {
      if (count > maxBoardSuitCount) maxBoardSuitCount = count;
    }
    if (maxBoardSuitCount < 2) {
      return false;
    }
    for (const [suit, count] of boardSuitCounts.entries()) {
      if (count !== maxBoardSuitCount) continue;
      const onBoard = boardSuitRanks.get(suit) || new Set();
      let nutRank = 14;
      while (nutRank >= 2 && onBoard.has(nutRank)) {
        nutRank -= 1;
      }
      if (nutRank >= 2 && holeSuitRanks.get(suit)?.has(nutRank)) {
        return true;
      }
    }
    return false;
  }

  if (holeAceSuits.size === 0) return false;
  for (const aceSuit of holeAceSuits) {
    if ((holeSuitCounts.get(aceSuit) || 0) >= 2) {
      return true;
    }
  }
  return false;
}

function straightHighFromFiveValues(v0, v1, v2, v3, v4) {
  const mask =
    (1 << (v0 - 2)) |
    (1 << (v1 - 2)) |
    (1 << (v2 - 2)) |
    (1 << (v3 - 2)) |
    (1 << (v4 - 2));
  // Check distinct 5 bits via bitcount
  let bits = mask;
  let count = 0;
  while (bits) {
    bits &= bits - 1;
    count += 1;
  }
  if (count !== 5) return 0;
  // Wheel straight: A-2-3-4-5 => bits 12,0,1,2,3 => 0x100F
  if (mask === 0x100f) return 5;
  // Standard 5 consecutive bits
  for (let high = 14; high >= 6; high -= 1) {
    const windowMask = 0x1f << (high - 6);
    if (mask === windowMask) return high;
  }
  return 0;
}

function bestOmahaStraightHigh(holeValues, boardValues) {
  const hLen = holeValues.length;
  const bLen = boardValues.length;
  if (hLen < 2 || bLen < 3) return 0;
  let best = 0;
  for (let h1 = 0; h1 < hLen - 1; h1 += 1) {
    for (let h2 = h1 + 1; h2 < hLen; h2 += 1) {
      for (let b1 = 0; b1 < bLen - 2; b1 += 1) {
        for (let b2 = b1 + 1; b2 < bLen - 1; b2 += 1) {
          for (let b3 = b2 + 1; b3 < bLen; b3 += 1) {
            const high = straightHighFromFiveValues(
              holeValues[h1],
              holeValues[h2],
              boardValues[b1],
              boardValues[b2],
              boardValues[b3],
            );
            if (high > best) best = high;
          }
        }
      }
    }
  }
  return best;
}

const STRAIGHT_WINDOW_MASKS = Object.freeze(
  Array.from({ length: 10 }, (_, idx) => {
    const high = 14 - idx;
    const mask = high === 5 ? 0x100f : (0x1f << (high - 6));
    return Object.freeze({ high, mask });
  }),
);

function bestPossibleBoardStraightHigh(boardValues) {
  const distinct = Array.from(new Set(boardValues));
  if (distinct.length < 3) return 0;
  let boardMask = 0;
  for (const v of distinct) {
    boardMask |= 1 << (v - 2);
  }
  for (const { high, mask } of STRAIGHT_WINDOW_MASKS) {
    let overlap = boardMask & mask;
    let count = 0;
    while (overlap) {
      overlap &= overlap - 1;
      count += 1;
    }
    if (count >= 3) return high;
  }
  return 0;
}

function computeExactOmahaWrapOuts(holeCards, boardCards, usedCodes) {
  if (boardCards.length !== 3 && boardCards.length !== 4) {
    return { totalWrapOuts: 0, nutWrapOuts: 0, cleanWrapOuts: 0 };
  }
  const holeValues = holeCards.map((c) => c.value);
  const boardValues = boardCards.map((c) => c.value);
  const boardValueSet = new Set(boardValues);
  const boardSuitCounts = new Map();
  for (const c of boardCards) {
    boardSuitCounts.set(c.suit, (boardSuitCounts.get(c.suit) || 0) + 1);
  }
  const currentStraightHigh = bestOmahaStraightHigh(holeValues, boardValues);

  let totalWrapOuts = 0;
  let nutWrapOuts = 0;
  let cleanWrapOuts = 0;

  for (const candidate of FULL_DECK) {
    if (usedCodes.has(candidate.code)) continue;
    const nextBoardValues = [...boardValues, candidate.value];
    const nextStraightHigh = bestOmahaStraightHigh(holeValues, nextBoardValues);
    if (nextStraightHigh > currentStraightHigh) {
      totalWrapOuts += 1;
      const boardNutHigh = bestPossibleBoardStraightHigh(nextBoardValues);
      const isNut = nextStraightHigh >= boardNutHigh;
      if (isNut) nutWrapOuts += 1;
      const pairsBoard = boardValueSet.has(candidate.value);
      const completesFlush = (boardSuitCounts.get(candidate.suit) || 0) >= 2;
      if (!pairsBoard && !completesFlush) {
        cleanWrapOuts += 1;
      }
    }
  }
  return { totalWrapOuts, nutWrapOuts, cleanWrapOuts };
}

function computePlo8LowEligibility(holeCards, boardCards, variant) {
  if (variant !== 'plo8') return { lowEligible: false, madeLowNow: false };
  const holeLowSet = new Set();
  for (const card of holeCards) {
    if (LOW_RANK_VALUES.has(card.value)) holeLowSet.add(card.value);
  }
  if (holeLowSet.size < 2) return { lowEligible: false, madeLowNow: false };
  if (boardCards.length === 0) return { lowEligible: true, madeLowNow: false };

  const boardLowValues = Array.from(
    new Set(boardCards.filter((c) => LOW_RANK_VALUES.has(c.value)).map((c) => c.value)),
  );
  const holeLowValues = Array.from(holeLowSet);

  let madeLowNow = false;
  if (boardLowValues.length >= 3) {
    for (let b1 = 0; b1 < boardLowValues.length - 2 && !madeLowNow; b1 += 1) {
      for (let b2 = b1 + 1; b2 < boardLowValues.length - 1 && !madeLowNow; b2 += 1) {
        for (let b3 = b2 + 1; b3 < boardLowValues.length && !madeLowNow; b3 += 1) {
          const bSet = new Set([boardLowValues[b1], boardLowValues[b2], boardLowValues[b3]]);
          let disjointHoleLows = 0;
          for (const hv of holeLowValues) {
            if (!bSet.has(hv)) disjointHoleLows += 1;
          }
          if (disjointHoleLows >= 2) madeLowNow = true;
        }
      }
    }
  }

  if (madeLowNow) return { lowEligible: true, madeLowNow: true };

  const cardsToCome = Math.max(0, 5 - boardCards.length);
  if (boardLowValues.length + cardsToCome < 3) {
    return { lowEligible: false, madeLowNow: false };
  }

  for (let h1 = 0; h1 < holeLowValues.length - 1; h1 += 1) {
    for (let h2 = h1 + 1; h2 < holeLowValues.length; h2 += 1) {
      const v1 = holeLowValues[h1];
      const v2 = holeLowValues[h2];
      let disjointBoardLows = 0;
      for (const bv of boardLowValues) {
        if (bv !== v1 && bv !== v2) disjointBoardLows += 1;
      }
      if (disjointBoardLows + cardsToCome >= 3) {
        return { lowEligible: true, madeLowNow: false };
      }
    }
  }

  return { lowEligible: false, madeLowNow: false };
}

function evaluatePloTierAndLabel({
  holeCards,
  boardCards,
  variant,
  structure,
  connectivity,
  hasNutFlushBlocker,
  wrapOuts,
  lowEligible,
  madeLowNow,
}) {
  const rankCounts = new Map();
  for (const card of holeCards) {
    rankCounts.set(card.value, (rankCounts.get(card.value) || 0) + 1);
  }
  const pairs = [];
  for (const [val, count] of rankCounts.entries()) {
    if (count >= 2) pairs.push(val);
  }
  pairs.sort((a, b) => b - a);
  const highestPair = pairs[0] || 0;
  const isDoublePaired = pairs.length >= 2;
  const hasTripsInHand = Array.from(rankCounts.values()).some((c) => c >= 3);
  const hasA2 = rankCounts.has(14) && rankCounts.has(2);
  const sortedValues = holeCards.map((c) => c.value).sort((a, b) => b - a);
  const highCardCount = sortedValues.filter((v) => v >= 10).length;
  const isHighRundown = connectivity === 'rundown' && sortedValues[0] >= 11 && sortedValues[sortedValues.length - 1] >= 7;

  let score = 0;
  if (structure === 'triple-suited') score += 36;
  else if (structure === 'double-suited') score += 32;
  else if (structure === 'single-suited') score += 16;
  else if (structure === 'three-suited') score += 10;
  else if (structure === 'rainbow') score += 4;
  else score -= 12;

  if (connectivity === 'rundown') score += isHighRundown ? 34 : 26;
  else if (connectivity === 'one-gapper') score += 20;
  else if (connectivity === 'two-gapper') score += 12;
  else if (connectivity === 'paired') {
    if (highestPair === 14) score += 36;
    else if (highestPair >= 12) score += 26;
    else if (highestPair >= 9) score += 18;
    else score += 8;
    if (isDoublePaired && highestPair >= 10) score += 10;
  } else {
    score -= 4;
  }

  // Preserve pocket Aces/Kings value in 5-card and 6-card connected hands.
  if (connectivity !== 'paired') {
    if (highestPair === 14) score += 16;
    else if (highestPair === 13) score += 10;
  }

  if (hasTripsInHand) score -= 22;
  if (hasNutFlushBlocker) score += 12;
  if (highCardCount >= 3) score += 8;
  if (wrapOuts >= 16) score += 26;
  else if (wrapOuts >= 13) score += 20;
  else if (wrapOuts >= 8) score += 12;
  if (variant === 'plo8' && lowEligible) {
    score += hasA2 ? 26 : 16;
  }

  let tier = 'Speculative';
  if (score >= 66) tier = 'Premium';
  else if (score >= 48) tier = 'Strong';
  else if (score >= 30) tier = 'Playable';
  else if (score >= 14) tier = 'Speculative';
  else tier = 'Trash';

  const suitPrefix =
    structure === 'triple-suited'
      ? 'Triple-Suited'
      : structure === 'double-suited'
        ? 'Double-Suited'
        : structure === 'single-suited'
          ? 'Single-Suited'
          : structure === 'three-suited'
            ? 'Three-Suited'
            : structure === 'monotone'
              ? 'Monotone'
              : 'Rainbow';

  let bucketLabel = `${suitPrefix} Speculative Hand`;
  if (variant === 'plo8' && lowEligible && (hasA2 || structure === 'double-suited' || structure === 'triple-suited' || wrapOuts >= 8)) {
    bucketLabel = madeLowNow ? 'PLO8 Made Scoop Candidate' : 'PLO8 Scoop Candidate';
  } else if (variant === 'plo8' && lowEligible) {
    bucketLabel = madeLowNow ? 'PLO8 Made Low Qualifier' : 'PLO8 Low Draw Qualifier';
  } else if (wrapOuts >= 9 && hasNutFlushBlocker) {
    bucketLabel = 'Nut Flush Blocker Wrap';
  } else if (wrapOuts >= 13) {
    bucketLabel = 'Monster Straight Wrap';
  } else if (wrapOuts >= 8) {
    bucketLabel = 'Straight Wrap Draw';
  } else if (highestPair === 14 && connectivity === 'rundown') {
    bucketLabel = `${suitPrefix} Aces + Rundown`;
  } else if (highestPair === 13 && connectivity === 'rundown') {
    bucketLabel = `${suitPrefix} Kings + Rundown`;
  } else if (highestPair === 14 && (connectivity === 'one-gapper' || connectivity === 'two-gapper')) {
    bucketLabel = `${suitPrefix} Connected Aces`;
  } else if (highestPair === 13 && (connectivity === 'one-gapper' || connectivity === 'two-gapper')) {
    bucketLabel = `${suitPrefix} Connected Kings`;
  } else if (connectivity === 'rundown' && (isHighRundown || hasNutFlushBlocker)) {
    bucketLabel = `${suitPrefix} Nut Rundown`;
  } else if (connectivity === 'rundown') {
    bucketLabel = `${suitPrefix} Rundown`;
  } else if (connectivity === 'paired' && highestPair >= 12) {
    bucketLabel = `${suitPrefix} High Pair`;
  } else if (connectivity === 'paired') {
    bucketLabel = `${suitPrefix} Paired Hand`;
  } else if (connectivity === 'one-gapper') {
    bucketLabel = `${suitPrefix} One-Gapper`;
  } else if (connectivity === 'two-gapper') {
    bucketLabel = `${suitPrefix} Two-Gapper`;
  } else if (structure === 'monotone') {
    bucketLabel = hasNutFlushBlocker ? 'Monotone Nut Blocker' : 'Monotone Cluttered Hand';
  } else {
    bucketLabel = `${suitPrefix} Disconnected Hand`;
  }

  let coachingNote = '';
  if (variant === 'plo8' && lowEligible) {
    coachingNote = hasA2
      ? 'Prioritize pot-building with nut-low protection and look for high-side redraws to scoop rather than get quartered.'
      : madeLowNow
        ? 'A qualifying low is already live on the board, so balance pot control against quartering risk and high-side redraws.'
        : 'A qualifying low draw remains live into later streets, so realize equity cleanly while tracking counterfeiting runouts.';
  } else if (wrapOuts >= 13) {
    coachingNote = `This ${wrapOuts}-out Omaha wrap carries heavy equity against made hands and plays well by pressuring single-pair and set ranges.`;
  } else if (wrapOuts >= 8) {
    coachingNote = `With ${wrapOuts} straight outs on this board, realize equity aggressively when you also hold nut-flush removal or backdoor redraws.`;
  } else if (boardCards.length >= 3 && hasNutFlushBlocker) {
    coachingNote = 'Holding the highest remaining card of the dominant flush suit gives strong bluffing leverage on flush-completing runouts when your showdown value is low.';
  } else if (structure === 'monotone') {
    coachingNote = 'Monotone Omaha holdings block your own flush outs heavily, so avoid bloated multiway pots without top connectivity.';
  } else if (highestPair >= 13 && (connectivity === 'paired' || connectivity === 'rundown')) {
    coachingNote = 'Big pairs in Omaha want low SPR postflop where overpairs and nut redraws retain value instead of navigating deep multiway flops.';
  } else if (connectivity === 'rundown' && (structure === 'double-suited' || structure === 'triple-suited')) {
    coachingNote = 'Multi-suited rundowns realize equity smoothly across deep stacks and thrive in position against capped single-pair ranges.';
  } else if (tier === 'Trash') {
    coachingNote = 'Disconnected low-synergy Omaha holdings suffer severe reverse implied odds and should fold preflop against opens or three-bets.';
  } else {
    coachingNote = 'Play this holding selectively in position where smooth nut redraws and fold equity keep reverse implied odds under control.';
  }

  return { tier, bucketLabel, coachingNote };
}

export function classifyPloHand({ holeCards, boardCards = [], variant = 'plo4' } = {}) {
  const normalizedVariant = normalizePloVariant(variant);
  if (!normalizedVariant) {
    return { ok: false, error: `Unsupported PLO variant: ${String(variant)}` };
  }

  const parsedHole = parseCardList(holeCards);
  if (!parsedHole.ok) {
    return { ok: false, error: parsedHole.error };
  }
  const hole = parsedHole.cards;
  const expectedHoleCount = PLO_VARIANT_CARD_COUNTS[normalizedVariant];
  if (hole.length !== expectedHoleCount) {
    return {
      ok: false,
      error: `${normalizedVariant.toUpperCase()} hands require exactly ${expectedHoleCount} hole cards (received ${hole.length})`,
    };
  }

  const parsedBoard = parseCardList(boardCards);
  if (!parsedBoard.ok) {
    return { ok: false, error: parsedBoard.error };
  }
  const board = parsedBoard.cards;
  if (board.length !== 0 && (board.length < 3 || board.length > 5)) {
    return {
      ok: false,
      error: `Board must contain 0, 3, 4, or 5 cards (received ${board.length})`,
    };
  }

  const seen = new Set();
  for (const card of [...hole, ...board]) {
    if (seen.has(card.code)) {
      return { ok: false, error: `Duplicate card collision detected: ${card.code}` };
    }
    seen.add(card.code);
  }

  const structure = computeSuitStructure(hole);
  const connectivity = computeConnectivity(hole);
  const hasNutFlushBlocker = checkHasNutFlushBlocker(hole, board);
  const { totalWrapOuts, nutWrapOuts, cleanWrapOuts } = computeExactOmahaWrapOuts(hole, board, seen);
  const wrapOuts = totalWrapOuts;
  const { lowEligible, madeLowNow } = computePlo8LowEligibility(hole, board, normalizedVariant);

  const { tier, bucketLabel, coachingNote } = evaluatePloTierAndLabel({
    holeCards: hole,
    boardCards: board,
    variant: normalizedVariant,
    structure,
    connectivity,
    hasNutFlushBlocker,
    wrapOuts,
    lowEligible,
    madeLowNow,
  });

  return {
    ok: true,
    variant: normalizedVariant,
    holeCards: hole.map((c) => c.code),
    boardCards: board.map((c) => c.code),
    structure,
    connectivity,
    hasNutFlushBlocker,
    wrapOuts,
    totalWrapOuts,
    nutWrapOuts,
    cleanWrapOuts,
    lowEligible,
    madeLowNow,
    bucketLabel,
    tier,
    coachingNote,
  };
}
