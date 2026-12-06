/**
 * WAVE 13 PURE DETERMINISTIC TRAINING ENGINES
 * -----------------------------------------------------------------------------
 * Zero network, zero DB, zero side effects, 100% isomorphic ESM helpers shared
 * across Training APIs, Arena UI, Spot Lab, Range Lab, Daily Study Plan, and
 * unit tests:
 *
 *  1. Counterfactual "Why Not?" Blocker & EV Breakdown (`buildCounterfactualWhyNot`)
 *  2. OOP vs. IP Equity Distribution CDF & Advantage Curves (`computeEquityDistributionCDF`)
 *  3. Bidirectional Solver Range String Parser & Formatter
 *     (`parseSolverRangeString`, `formatSolverRangeString`)
 *  4. Formula-Safe Anki Flashcard TSV Exporter (`exportFlashcardsToAnkiTsv`)
 *  5. Population Nodelock Exploit Profiles (`POPULATION_NODELOCK_PRESETS`,
 *     `applyPopulationExploitOverlay`)
 *  6. Adaptive Daily Study Curriculum Builder (`buildAdaptiveStudyCurriculum`)
 *  7. Session Fatigue & Speed-Tilt Detector (`detectSessionFatigue`)
 *  8. Multi-Street Seeded PioSOLVER Bot Engine (`buildMultiStreetBotAction`)
 */

import { TRAINING_LIBRARY } from '../../data/TRAINING_LIBRARY.js';

const CANONICAL_GAME_IDS = new Set(TRAINING_LIBRARY.map((g) => g.id));

const RANKS_ASC = '23456789TJQKA';
const RANKS_DESC = 'AKQJT98765432';
const SUITS = ['s', 'h', 'd', 'c'];

const SUIT_SYMBOL_MAP = Object.freeze({
  '♠': 's',
  '♥': 'h',
  '♦': 'd',
  '♣': 'c',
});

const SUIT_NAME_MAP = Object.freeze({
  s: 'Spades',
  h: 'Hearts',
  d: 'Diamonds',
  c: 'Clubs',
});

const RANK_NAME_MAP = Object.freeze({
  A: 'Ace',
  K: 'King',
  Q: 'Queen',
  J: 'Jack',
  T: 'Ten',
  9: 'Nine',
  8: 'Eight',
  7: 'Seven',
  6: 'Six',
  5: 'Five',
  4: 'Four',
  3: 'Three',
  2: 'Two',
});

const ALL_169_HANDS = Object.freeze((() => {
  const list = [];
  for (let r1 = 0; r1 < 13; r1 += 1) {
    for (let r2 = 0; r2 < 13; r2 += 1) {
      if (r1 === r2) {
        list.push(`${RANKS_DESC[r1]}${RANKS_DESC[r2]}`);
      } else if (r1 < r2) {
        list.push(`${RANKS_DESC[r1]}${RANKS_DESC[r2]}s`);
      } else {
        list.push(`${RANKS_DESC[r2]}${RANKS_DESC[r1]}o`);
      }
    }
  }
  return list;
})());

const VALID_169_SET = new Set(ALL_169_HANDS);
const TOTAL_DECK_COMBOS = 1326;

// -----------------------------------------------------------------------------
// Shared Pure Helpers
// -----------------------------------------------------------------------------

function sanitizeUiText(text) {
  return String(text ?? '')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function clamp(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function roundTo(val, decimals = 2) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
}

function normalizeCard(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s) return null;
  if (s.startsWith('10')) {
    s = `T${s.slice(2)}`;
  }
  if (s.length !== 2) return null;
  const rank = s[0].toUpperCase();
  const rawSuit = s[1];
  const suit = SUIT_SYMBOL_MAP[rawSuit] || rawSuit.toLowerCase();
  if (!RANKS_ASC.includes(rank) || !SUITS.includes(suit)) return null;
  return `${rank}${suit}`;
}

function normalizeCards(input) {
  if (!input) return [];
  let tokens = [];
  if (Array.isArray(input)) {
    tokens = input;
  } else if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    if (/[\s,|/]/.test(trimmed)) {
      tokens = trimmed.split(/[\s,|/]+/).filter(Boolean);
    } else if (trimmed.length >= 4 && trimmed.length % 2 === 0) {
      for (let i = 0; i < trimmed.length; i += 2) {
        tokens.push(trimmed.slice(i, i + 2));
      }
    } else {
      tokens = [trimmed];
    }
  }
  const seen = new Set();
  const out = [];
  for (const tok of tokens) {
    const c = normalizeCard(String(tok || ''));
    if (c && !seen.has(c)) {
      seen.add(c);
      out.push(c);
    }
  }
  return out;
}

function rankIdxAsc(rankChar) {
  return RANKS_ASC.indexOf(String(rankChar || '').toUpperCase());
}

function rankIdxDesc(rankChar) {
  return RANKS_DESC.indexOf(String(rankChar || '').toUpperCase());
}

function combosForHandClass(handClass) {
  if (!handClass || !VALID_169_SET.has(handClass)) return 0;
  if (handClass.length === 2) return 6;
  return handClass[2] === 's' ? 4 : 12;
}

function normalizeHandClass(raw) {
  const s = String(raw || '').trim();
  if (s.length < 2 || s.length > 3) return null;
  const r1 = s[0].toUpperCase();
  const r2 = s[1].toUpperCase();
  const i1 = rankIdxDesc(r1);
  const i2 = rankIdxDesc(r2);
  if (i1 < 0 || i2 < 0) return null;
  if (i1 === i2) return s.length === 2 ? `${r1}${r2}` : null;
  const high = i1 < i2 ? r1 : r2;
  const low = i1 < i2 ? r2 : r1;
  const suffix = s[2] ? s[2].toLowerCase() : '';
  if (suffix === 's' || suffix === 'o') {
    return `${high}${low}${suffix}`;
  }
  return null;
}

function cardsToHandClass(cards) {
  if (!Array.isArray(cards) || cards.length < 2) return null;
  const c1 = normalizeCard(cards[0]);
  const c2 = normalizeCard(cards[1]);
  if (!c1 || !c2) return null;
  const i1 = rankIdxDesc(c1[0]);
  const i2 = rankIdxDesc(c2[0]);
  if (i1 === i2) return `${c1[0]}${c2[0]}`;
  const high = i1 < i2 ? c1[0] : c2[0];
  const low = i1 < i2 ? c2[0] : c1[0];
  const suited = c1[1] === c2[1] ? 's' : 'o';
  return `${high}${low}${suited}`;
}

function parseHandClassParts(handClass) {
  const norm = normalizeHandClass(handClass);
  if (!norm) return null;
  const r1 = rankIdxAsc(norm[0]);
  const r2 = rankIdxAsc(norm[1]);
  return {
    handClass: norm,
    r1,
    r2,
    isPair: norm.length === 2,
    isSuited: norm.length === 3 && norm[2] === 's',
    isOffsuit: norm.length === 3 && norm[2] === 'o',
  };
}

function mulberry32(seedNum) {
  let a = seedNum >>> 0;
  return function nextRandom() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(input) {
  const str = String(input ?? '1');
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function formatActionDisplay(actionId, options) {
  const target = String(actionId || '').trim();
  if (!target) return 'Unknown Action';
  if (Array.isArray(options)) {
    const found = options.find((opt) => (
      String(opt?.id || opt?.code || '').toLowerCase() === target.toLowerCase()
      || String(opt?.label || opt?.text || '').toLowerCase() === target.toLowerCase()
    ));
    if (found) {
      return sanitizeUiText(found.label || found.text || found.id);
    }
  }
  const cleaned = target.replace(/[_-]+/g, ' ').trim();
  return cleaned
    .split(/\s+/)
    .map((word) => (word ? `${word[0].toUpperCase()}${word.slice(1)}` : ''))
    .join(' ');
}

function normalizeFrequencyMap(gtoFrequencies, rangeMatrix, heroHand) {
  const rawEntries = [];
  if (Array.isArray(gtoFrequencies)) {
    for (const item of gtoFrequencies) {
      if (!item) continue;
      const id = String(item.id || item.action || item.code || '').trim();
      const val = item.frequencyPct !== undefined ? Number(item.frequencyPct) : Number(item.frequency);
      if (id && Number.isFinite(val)) {
        rawEntries.push([id, Math.max(0, val)]);
      }
    }
  } else if (gtoFrequencies && typeof gtoFrequencies === 'object') {
    for (const [k, v] of Object.entries(gtoFrequencies)) {
      const val = Number(v);
      if (k && Number.isFinite(val)) {
        rawEntries.push([String(k), Math.max(0, val)]);
      }
    }
  }

  if (rawEntries.length === 0 && rangeMatrix && typeof rangeMatrix === 'object' && heroHand) {
    const normClass = normalizeHandClass(heroHand);
    const cell = normClass ? rangeMatrix[normClass] : rangeMatrix[heroHand];
    if (cell && typeof cell === 'object') {
      for (const [k, v] of Object.entries(cell)) {
        const val = Number(v);
        if (k && Number.isFinite(val) && !['hand', 'weight', 'combos', 'ev'].includes(k)) {
          rawEntries.push([String(k), Math.max(0, val)]);
        }
      }
    }
  }

  if (rawEntries.length === 0) return {};
  const maxVal = rawEntries.reduce((m, [, v]) => Math.max(m, v), 0);
  const scale = maxVal > 0 && maxVal <= 1.001 ? 100 : 1;
  const out = {};
  for (const [k, v] of rawEntries) {
    out[k] = roundTo(clamp(v * scale, 0, 100), 1);
  }
  return out;
}

function lookupCaseInsensitive(map, key) {
  if (!map || typeof map !== 'object' || !key) return undefined;
  if (Object.prototype.hasOwnProperty.call(map, key)) return map[key];
  const lower = String(key).toLowerCase();
  for (const [k, v] of Object.entries(map)) {
    if (String(k).toLowerCase() === lower) return v;
  }
  return undefined;
}

function countBoardStraightWindows(boardRanks) {
  const expanded = new Set(boardRanks);
  if (expanded.has(12)) expanded.add(-1);
  const windows = [];
  for (let low = -1; low <= 8; low += 1) {
    const present = [];
    const missing = [];
    for (let r = low; r <= low + 4; r += 1) {
      if (expanded.has(r)) present.push(r);
      else missing.push(r);
    }
    if (present.length >= 2) {
      windows.push({ low, high: low + 4, presentCount: present.length, missing });
    }
  }
  return windows;
}

// -----------------------------------------------------------------------------
// ENGINE 1: Counterfactual "Why Not?" Blocker & EV Breakdown
// -----------------------------------------------------------------------------

/**
 * Computes exact suit blocker/unblocker impact, solver frequency comparison,
 * and EV delta explaining why the chosen action diverges from the GTO best action.
 *
 * @param {object} params
 * @param {string} [params.heroHand]
 * @param {string[]|string} [params.heroCards]
 * @param {string[]|string} [params.boardCards]
 * @param {Array<object>} [params.options]
 * @param {object|Array<object>} [params.gtoFrequencies]
 * @param {object} [params.actionEVs]
 * @param {string} [params.chosenActionId]
 * @param {string} [params.bestActionId]
 * @param {object} [params.rangeMatrix]
 * @returns {{
 *   chosenActionId: string,
 *   bestActionId: string,
 *   chosenFreqPct: number,
 *   bestFreqPct: number,
 *   evDeltaBb: number,
 *   blockerScore: number,
 *   blockers: Array<{ label: string, category: 'value'|'bluff'|'draw', impact: number }>,
 *   headline: string,
 *   whyNotSummary: string
 * }}
 */
export function buildCounterfactualWhyNot({
  heroHand,
  heroCards,
  boardCards,
  options = [],
  gtoFrequencies = {},
  actionEVs = {},
  chosenActionId = '',
  bestActionId = '',
  rangeMatrix = null,
} = {}) {
  const normHeroCards = normalizeCards(heroCards);
  const normBoardCards = normalizeCards(boardCards);
  const resolvedHandClass = normalizeHandClass(heroHand) || cardsToHandClass(normHeroCards) || String(heroHand || '');
  const freqMap = normalizeFrequencyMap(gtoFrequencies, rangeMatrix, resolvedHandClass);

  // Resolve bestActionId if omitted
  let resolvedBestId = String(bestActionId || '').trim();
  if (!resolvedBestId) {
    const evKeys = actionEVs && typeof actionEVs === 'object' ? Object.keys(actionEVs) : [];
    const freqKeys = Object.keys(freqMap);
    if (freqKeys.length > 0) {
      resolvedBestId = freqKeys.sort((a, b) => (freqMap[b] || 0) - (freqMap[a] || 0))[0];
    } else if (evKeys.length > 0) {
      resolvedBestId = evKeys.sort((a, b) => Number(actionEVs[b] || -999) - Number(actionEVs[a] || -999))[0];
    } else if (Array.isArray(options) && options[0]?.id) {
      resolvedBestId = String(options[0].id);
    }
  }
  const resolvedChosenId = String(chosenActionId || resolvedBestId || '').trim();

  const chosenFreqRaw = lookupCaseInsensitive(freqMap, resolvedChosenId);
  const bestFreqRaw = lookupCaseInsensitive(freqMap, resolvedBestId);
  const chosenFreqPct = Number.isFinite(Number(chosenFreqRaw)) ? roundTo(clamp(chosenFreqRaw, 0, 100), 1) : 0;
  const bestFreqPct = Number.isFinite(Number(bestFreqRaw)) ? roundTo(clamp(bestFreqRaw, 0, 100), 1) : 0;

  const isSameAction = resolvedChosenId.toLowerCase() === resolvedBestId.toLowerCase();
  const chosenEvRaw = lookupCaseInsensitive(actionEVs, resolvedChosenId);
  const bestEvRaw = lookupCaseInsensitive(actionEVs, resolvedBestId);
  const hasFiniteEv = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  let evDeltaBb = null;
  if (hasFiniteEv(chosenEvRaw) && hasFiniteEv(bestEvRaw)) {
    evDeltaBb = isSameAction ? 0 : roundTo(Math.max(0, Number(bestEvRaw) - Number(chosenEvRaw)), 2);
  }

  // Exact suit blocker / unblocker analysis
  const blockers = [];
  let rawBlockerPoints = 50; // 50 = neutral baseline, clamped to [0, 100]

  if (normHeroCards.length >= 2 && normBoardCards.length >= 3) {
    const boardRanks = normBoardCards.map((c) => rankIdxAsc(c[0]));
    const boardSuits = normBoardCards.map((c) => c[1]);
    const sortedBoardRanks = [...boardRanks].sort((a, b) => b - a);
    const topBoardRank = sortedBoardRanks[0];
    const secondBoardRank = sortedBoardRanks[1];

    const heroRanks = normHeroCards.map((c) => rankIdxAsc(c[0]));
    const heroRankSet = new Set(heroRanks);

    // 1. Flush / Nut Flush Draw Suit Blockers
    const suitCounts = { s: 0, h: 0, d: 0, c: 0 };
    for (const s of boardSuits) suitCounts[s] += 1;
    const dominantSuits = Object.entries(suitCounts).filter(([, count]) => count >= 2);

    for (const [flushSuit, count] of dominantSuits) {
      const heroInSuit = normHeroCards.filter((c) => c[1] === flushSuit);
      const suitName = SUIT_NAME_MAP[flushSuit] || flushSuit.toUpperCase();
      const hasAceFlush = heroInSuit.some((c) => c[0] === 'A');
      const hasKingFlush = heroInSuit.some((c) => c[0] === 'K');
      const hasQueenFlush = heroInSuit.some((c) => c[0] === 'Q');

      if (count >= 3) {
        if (hasAceFlush) {
          blockers.push({
            label: `Blocks Nut Flush (${RANK_NAME_MAP.A} Of ${suitName})`,
            category: 'value',
            impact: 24,
          });
          rawBlockerPoints += 24;
        } else if (hasKingFlush) {
          blockers.push({
            label: `Blocks Second-Nut Flush (${RANK_NAME_MAP.K} Of ${suitName})`,
            category: 'value',
            impact: 16,
          });
          rawBlockerPoints += 16;
        } else if (heroInSuit.length > 0) {
          blockers.push({
            label: `Blocks ${suitName} Flush Combos`,
            category: 'value',
            impact: 10,
          });
          rawBlockerPoints += 10;
        } else {
          blockers.push({
            label: `Unblocks Villain ${suitName} Flush Bluffs`,
            category: 'bluff',
            impact: 8,
          });
          rawBlockerPoints += 6;
        }
      } else if (count === 2) {
        if (hasAceFlush) {
          blockers.push({
            label: `Blocks Nut Flush Draws (${RANK_NAME_MAP.A} Of ${suitName})`,
            category: 'draw',
            impact: 18,
          });
          rawBlockerPoints += 18;
        } else if (hasKingFlush || hasQueenFlush) {
          const highCard = hasKingFlush ? 'King' : 'Queen';
          blockers.push({
            label: `Blocks High ${suitName} Flush Draws (${highCard} Of ${suitName})`,
            category: 'draw',
            impact: 11,
          });
          rawBlockerPoints += 11;
        } else if (heroInSuit.length === 0) {
          blockers.push({
            label: `Unblocks Villain ${suitName} Flush Draws`,
            category: 'bluff',
            impact: 9,
          });
          rawBlockerPoints += 7;
        }
      }
    }

    // 2. Top-Pair Kickers, Sets, and Overpair Value Blockers
    const topRankChar = RANKS_ASC[topBoardRank];
    const topRankName = RANK_NAME_MAP[topRankChar] || topRankChar;

    if (heroRankSet.has(topBoardRank)) {
      const heroCountTop = heroRanks.filter((r) => r === topBoardRank).length;
      if (heroCountTop === 2) {
        blockers.push({
          label: `Blocks All Remaining ${topRankName} Sets And Top Pairs`,
          category: 'value',
          impact: 22,
        });
        rawBlockerPoints += 22;
      } else {
        blockers.push({
          label: `Blocks Top Set And Top-Pair ${topRankName} Combos`,
          category: 'value',
          impact: 14,
        });
        rawBlockerPoints += 14;
      }
    }

    // Overpair blockers (hero holds rank strictly higher than top board card)
    const overcardRanks = [...heroRankSet].filter((r) => r > topBoardRank).sort((a, b) => b - a);
    if (overcardRanks.length > 0) {
      const highestOver = RANKS_ASC[overcardRanks[0]];
      const overName = RANK_NAME_MAP[highestOver] || highestOver;
      blockers.push({
        label: `Blocks Villain Overpairs And Top-Pair ${overName} Kickers`,
        category: 'value',
        impact: 12,
      });
      rawBlockerPoints += 12;
    }

    // Second-pair kicker / two-pair blockers
    if (secondBoardRank !== topBoardRank && heroRankSet.has(secondBoardRank)) {
      const secondChar = RANKS_ASC[secondBoardRank];
      const secondName = RANK_NAME_MAP[secondChar] || secondChar;
      blockers.push({
        label: `Blocks ${secondName} Two-Pair And Middle-Set Combos`,
        category: 'value',
        impact: 9,
      });
      rawBlockerPoints += 9;
    }

    // 3. Straight Blockers
    const windows = countBoardStraightWindows(boardRanks);
    let bestStraightImpact = 0;
    let bestStraightEntry = null;
    for (const win of windows) {
      const heroExpanded = [...heroRanks, ...(heroRanks.includes(12) ? [-1] : [])];
      const blockedMissing = win.missing.filter((r) => heroExpanded.includes(r));
      if (blockedMissing.length > 0) {
        const isCompletedBoard = win.presentCount >= 3;
        const impact = isCompletedBoard ? 15 * blockedMissing.length : 8 * blockedMissing.length;
        if (impact > bestStraightImpact) {
          bestStraightImpact = impact;
          const lowChar = win.low === -1 ? 'A' : RANKS_ASC[win.low];
          const highChar = RANKS_ASC[win.high];
          bestStraightEntry = {
            label: isCompletedBoard
              ? `Blocks Completed ${lowChar}-${highChar} Straight Combos`
              : `Blocks ${lowChar}-${highChar} Straight Draws`,
            category: isCompletedBoard ? 'value' : 'draw',
            impact: Math.min(22, impact),
          };
        }
      }
    }
    if (bestStraightEntry) {
      blockers.push(bestStraightEntry);
      rawBlockerPoints += bestStraightEntry.impact;
    }

    // 4. Low disconnected cards that block villain air/bluffs when rainbow dry
    if (dominantSuits.length === 0 && blockers.length === 0) {
      const lowHeroCount = heroRanks.filter((r) => r <= 6).length;
      if (lowHeroCount >= 1) {
        blockers.push({
          label: 'Blocks Low Villain Bluff Combos On Dry Texture',
          category: 'bluff',
          impact: -6,
        });
        rawBlockerPoints -= 6;
      } else {
        blockers.push({
          label: 'Neutral Suit And Rank Interaction Across Villain Range',
          category: 'bluff',
          impact: 0,
        });
      }
    }
  } else if (resolvedHandClass) {
    const parts = parseHandClassParts(resolvedHandClass);
    if (parts) {
      if (parts.r1 >= 11) {
        blockers.push({
          label: `High-Card Removal (${RANK_NAME_MAP[RANKS_ASC[parts.r1]]} Blocker)`,
          category: 'value',
          impact: 12,
        });
        rawBlockerPoints += 12;
      } else {
        blockers.push({
          label: 'Unblocks Premium Broadway Value And Bluff Ranges',
          category: 'bluff',
          impact: 4,
        });
        rawBlockerPoints += 4;
      }
    }
  }

  // Sort blockers by absolute impact descending
  blockers.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
  const blockerScore = Math.round(clamp(rawBlockerPoints, 0, 100));

  const chosenLabel = formatActionDisplay(resolvedChosenId, options);
  const bestLabel = formatActionDisplay(resolvedBestId, options);
  const topBlocker = blockers[0];

  const headline = isSameAction
    ? sanitizeUiText(`Optimal Play: ${bestLabel} (${bestFreqPct.toFixed(1)}% Solver Frequency)`)
    : evDeltaBb !== null
      ? sanitizeUiText(`Why Not ${chosenLabel}: ${bestLabel} Leads By +${evDeltaBb.toFixed(2)} BB`)
      : sanitizeUiText(`Why Not ${chosenLabel}: ${bestLabel} Leads At ${bestFreqPct.toFixed(1)}% Solver Frequency`);

  let whyNotSummary = '';
  if (isSameAction) {
    whyNotSummary = topBlocker
      ? `${bestLabel} aligns with the solver baseline at ${bestFreqPct.toFixed(1)}% frequency. Key card removal: ${topBlocker.label}.`
      : `${bestLabel} matches the highest-EV solver frequency (${bestFreqPct.toFixed(1)}%) in this configuration.`;
  } else {
    const freqText = evDeltaBb !== null
      ? `${bestLabel} is played ${bestFreqPct.toFixed(1)}% versus ${chosenFreqPct.toFixed(1)}% for ${chosenLabel}, saving ${evDeltaBb.toFixed(2)} BB in expectation.`
      : `${bestLabel} is played ${bestFreqPct.toFixed(1)}% versus ${chosenFreqPct.toFixed(1)}% for ${chosenLabel} in the solver mix.`;
    const blockerText = topBlocker
      ? ` Card removal note: ${topBlocker.label} shifts villain value-to-bluff ratios (Blocker Score ${blockerScore}/100).`
      : ` Blocker Score ${blockerScore}/100 favors the solver baseline.`;
    whyNotSummary = `${freqText}${blockerText}`;
  }

  return {
    chosenActionId: resolvedChosenId,
    bestActionId: resolvedBestId,
    chosenFreqPct,
    bestFreqPct,
    evDeltaBb,
    blockerScore,
    blockers,
    headline: sanitizeUiText(headline),
    whyNotSummary: sanitizeUiText(whyNotSummary),
  };
}

// -----------------------------------------------------------------------------
// ENGINE 2: OOP vs. IP Equity Distribution CDF & Advantage Curves
// -----------------------------------------------------------------------------

function defaultRangeWeights(role) {
  const weights = {};
  for (const h of ALL_169_HANDS) {
    const p = parseHandClassParts(h);
    if (!p) continue;
    if (role === 'ip') {
      // Standard IP BTN/CO open range (~44% of combos)
      if (p.isPair && p.r1 >= 2) weights[h] = 100;
      else if (p.isPair) weights[h] = 65;
      else if (p.isSuited && (p.r1 >= 10 || (p.r1 >= 7 && p.r1 - p.r2 <= 3) || (p.r1 === 12))) weights[h] = 100;
      else if (p.isSuited && p.r1 - p.r2 <= 2 && p.r2 >= 2) weights[h] = 70;
      else if (p.isOffsuit && ((p.r1 === 12 && p.r2 >= 6) || (p.r1 >= 10 && p.r2 >= 8))) weights[h] = 90;
    } else {
      // Standard OOP BB defend range (capped slightly at top premiums, wide suited/connected)
      if (p.isPair && p.r1 >= 10) weights[h] = 25; // often 3-bet preflop
      else if (p.isPair && p.r1 >= 1) weights[h] = 100;
      else if (p.isSuited && (p.r1 >= 8 || p.r1 - p.r2 <= 3)) weights[h] = 90;
      else if (p.isSuited) weights[h] = 55;
      else if (p.isOffsuit && p.r1 >= 9 && p.r2 >= 6) weights[h] = 85;
      else if (p.isOffsuit && p.r1 === 12 && p.r2 >= 4) weights[h] = 70;
    }
  }
  return weights;
}

function normalizeWeightMap(input, fallbackRole) {
  if (!input || typeof input !== 'object' || Object.keys(input).length === 0) {
    return defaultRangeWeights(fallbackRole);
  }
  const entries = [];
  for (const [k, v] of Object.entries(input)) {
    const h = normalizeHandClass(k);
    const num = Number(v);
    if (h && Number.isFinite(num) && num > 0) {
      entries.push([h, num]);
    }
  }
  if (entries.length === 0) return defaultRangeWeights(fallbackRole);
  const maxVal = entries.reduce((m, [, v]) => Math.max(m, v), 0);
  const scale = maxVal <= 1.001 ? 100 : 1;
  const out = {};
  for (const [h, v] of entries) {
    out[h] = clamp(v * scale, 0, 100);
  }
  return out;
}

function estimateHandBoardEquity(handClass, boardCards, role) {
  const p = parseHandClassParts(handClass);
  if (!p) return 50;
  const normBoard = normalizeCards(boardCards);
  if (normBoard.length < 3) {
    // Preflop deterministic equity proxy
    const pairBonus = p.isPair ? 18 + p.r1 * 2.1 : 0;
    const highScore = p.r1 * 2.4 + p.r2 * 1.4;
    const suitedBonus = p.isSuited ? 4.5 : 0;
    const connBonus = !p.isPair && (p.r1 - p.r2) <= 2 ? 3 : 0;
    const raw = 22 + pairBonus + highScore + suitedBonus + connBonus + (role === 'ip' ? 1.5 : -1.5);
    return clamp(raw, 8, 95);
  }

  const bRanks = normBoard.map((c) => rankIdxAsc(c[0]));
  const bSuits = normBoard.map((c) => c[1]);
  const sortedBoard = [...bRanks].sort((a, b) => b - a);
  const topBoard = sortedBoard[0];
  const midBoard = sortedBoard[1];
  const lowBoard = sortedBoard[sortedBoard.length - 1];
  const boardRankCounts = {};
  for (const r of bRanks) boardRankCounts[r] = (boardRankCounts[r] || 0) + 1;
  const maxBoardSuitCount = Math.max(...SUITS.map((s) => bSuits.filter((bs) => bs === s).length));

  const hitsR1 = boardRankCounts[p.r1] || 0;
  const hitsR2 = boardRankCounts[p.r2] || 0;

  let equity = 18;

  if (p.isPair) {
    if (hitsR1 >= 2) {
      equity = 97; // Quads
    } else if (hitsR1 === 1) {
      equity = p.r1 === topBoard ? 95 : (p.r1 >= midBoard ? 92 : 89); // Set
    } else if (p.r1 > topBoard) {
      equity = 82 + (p.r1 - topBoard) * 2.2; // Overpair
    } else if (p.r1 > midBoard) {
      equity = 64 + (p.r1 / 12) * 8; // Second pair pocket
    } else if (p.r1 > lowBoard) {
      equity = 52 + (p.r1 / 12) * 6;
    } else {
      equity = 42 + (p.r1 / 12) * 6; // Underpair
    }
  } else {
    // Non-pair evaluation
    if ((hitsR1 >= 2 && hitsR2 >= 1) || (hitsR2 >= 2 && hitsR1 >= 1)) {
      equity = 96; // Full house
    } else if (hitsR1 >= 2 || hitsR2 >= 2) {
      const kicker = hitsR1 >= 2 ? p.r2 : p.r1;
      equity = 87 + (kicker / 12) * 6; // Trips
    } else if (hitsR1 === 1 && hitsR2 === 1) {
      equity = (p.r1 === topBoard) ? 90 : 86; // Two pair
    } else if (hitsR1 === 1 || hitsR2 === 1) {
      const pairedRank = hitsR1 === 1 ? p.r1 : p.r2;
      const kickerRank = hitsR1 === 1 ? p.r2 : p.r1;
      if (pairedRank === topBoard) {
        equity = 73 + (kickerRank / 12) * 14; // Top pair
      } else if (pairedRank >= midBoard) {
        equity = 57 + (kickerRank / 12) * 11; // Middle pair
      } else {
        equity = 44 + (kickerRank / 12) * 9; // Bottom pair
      }
    } else {
      // Unpaired hand: check overcards + draws
      const overcards = (p.r1 > topBoard ? 1 : 0) + (p.r2 > topBoard ? 1 : 0);
      equity = 16 + overcards * 10 + (p.r1 / 12) * 10 + (p.r2 / 12) * 4;
    }

    // Flush / flush draw equity boost for suited hands (combo-weighted across all 4 suits)
    if (p.isSuited) {
      if (maxBoardSuitCount >= 3) {
        const flushEq = Math.max(equity, 85 + (p.r1 / 12) * 11);
        equity = 0.25 * flushEq + 0.75 * equity;
      } else if (maxBoardSuitCount === 2) {
        const flushDrawEq = Math.min(92, equity + 18 + (p.r1 / 12) * 5);
        equity = 0.25 * flushDrawEq + 0.75 * equity;
      } else {
        equity += 3; // Backdoor flush equity
      }
    }

    // Straight / straight-draw equity check
    const allExpanded = new Set([...bRanks, p.r1, p.r2]);
    if (allExpanded.has(12)) allExpanded.add(-1);
    let maxWindowHit = 0;
    for (let low = -1; low <= 8; low += 1) {
      let c = 0;
      for (let r = low; r <= low + 4; r += 1) {
        if (allExpanded.has(r)) c += 1;
      }
      if (c > maxWindowHit) maxWindowHit = c;
    }
    if (maxWindowHit >= 5) {
      equity = Math.max(equity, 93);
    } else if (maxWindowHit === 4) {
      equity = Math.min(91, Math.max(equity + 16, 46));
    } else if (maxWindowHit === 3 && normBoard.length === 3) {
      equity += 4;
    }
  }

  // Slight IP equity realization / positional nudge
  equity += role === 'ip' ? 1.2 : -1.2;
  return clamp(equity, 2, 99);
}

function normalizeEquityMap(rawMap) {
  if (!rawMap || typeof rawMap !== 'object' || Object.keys(rawMap).length === 0) return null;
  const entries = [];
  for (const [k, v] of Object.entries(rawMap)) {
    const h = normalizeHandClass(k);
    const num = Number(v);
    if (h && Number.isFinite(num)) {
      entries.push([h, num]);
    }
  }
  if (entries.length === 0) return null;
  const maxVal = entries.reduce((m, [, v]) => Math.max(m, v), 0);
  const scale = maxVal > 0 && maxVal <= 1.001 ? 100 : 1;
  const out = {};
  for (const [h, v] of entries) {
    out[h] = clamp(v * scale, 0, 100);
  }
  return out;
}

function computeRangeStats(rangeWeights, equityMap, boardCards, role) {
  const bucketCombos = Array(10).fill(0);
  let totalCombos = 0;
  let weightedEqSum = 0;
  let nutCombos = 0;
  let polarHighCombos = 0;
  let polarLowCombos = 0;
  let condensedMidCombos = 0;

  for (const [handClass, weightPct] of Object.entries(rangeWeights)) {
    const baseCombos = combosForHandClass(handClass);
    const combos = baseCombos * (clamp(weightPct, 0, 100) / 100);
    if (combos <= 0) continue;

    const eq = equityMap && equityMap[handClass] !== undefined
      ? equityMap[handClass]
      : estimateHandBoardEquity(handClass, boardCards, role);

    totalCombos += combos;
    weightedEqSum += combos * eq;
    if (eq >= 85) nutCombos += combos;
    if (eq >= 80) polarHighCombos += combos;
    else if (eq <= 25) polarLowCombos += combos;
    else if (eq >= 40 && eq <= 65) condensedMidCombos += combos;

    const bIdx = eq <= 10 ? 0 : Math.min(9, Math.ceil(eq / 10) - 1);
    bucketCombos[bIdx] += combos;
  }

  const avgEquityPct = totalCombos > 0 ? weightedEqSum / totalCombos : 50;
  const nutSharePct = totalCombos > 0 ? (nutCombos / totalCombos) * 100 : 0;
  const extremeShare = totalCombos > 0 ? ((polarHighCombos + polarLowCombos) / totalCombos) * 100 : 0;
  const midShare = totalCombos > 0 ? (condensedMidCombos / totalCombos) * 100 : 0;
  const polarizationIndex = clamp(50 + (extremeShare - midShare) * 0.65, 0, 100);

  const densityPct = bucketCombos.map((c) => (totalCombos > 0 ? (c / totalCombos) * 100 : 0));
  let cum = 0;
  const cumulativePct = densityPct.map((d, idx) => {
    cum += d;
    return idx === 9 && totalCombos > 0 ? 100 : Math.min(100, cum);
  });

  return {
    totalCombos: roundTo(totalCombos, 1),
    avgEquityPct,
    nutSharePct,
    polarizationIndex,
    densityPct,
    cumulativePct,
  };
}

/**
 * Computes OOP vs. IP Range Advantage, Nut Advantage, Polarization Index, and a
 * 10-bucket Equity Distribution CDF curve ready for SVG rendering.
 *
 * @param {object} params
 * @param {object} [params.oopRangeWeights]
 * @param {object} [params.ipRangeWeights]
 * @param {string[]|string} [params.boardCards]
 * @param {object} [params.oopEquityByHand]
 * @param {object} [params.ipEquityByHand]
 * @returns {{
 *   oopAvgEquityPct: number,
 *   ipAvgEquityPct: number,
 *   rangeAdvantagePct: number,
 *   rangeAdvantageLeader: 'IP'|'OOP'|'Neutral',
 *   oopNutSharePct: number,
 *   ipNutSharePct: number,
 *   nutAdvantagePct: number,
 *   nutAdvantageLeader: 'IP'|'OOP'|'Neutral',
 *   oopPolarizationIndex: number,
 *   ipPolarizationIndex: number,
 *   polarizationIndex: number,
 *   oopTotalCombos: number,
 *   ipTotalCombos: number,
 *   buckets: Array<{
 *     equityThreshold: number,
 *     oopCumulativePct: number,
 *     ipCumulativePct: number,
 *     oopDensityPct: number,
 *     ipDensityPct: number
 *   }>
 * }}
 */
export function computeEquityDistributionCDF({
  oopRangeWeights = null,
  ipRangeWeights = null,
  boardCards = [],
  oopEquityByHand = null,
  ipEquityByHand = null,
} = {}) {
  const oopWeights = normalizeWeightMap(oopRangeWeights, 'oop');
  const ipWeights = normalizeWeightMap(ipRangeWeights, 'ip');
  const normOopEq = normalizeEquityMap(oopEquityByHand);
  const normIpEq = normalizeEquityMap(ipEquityByHand);

  const oopStats = computeRangeStats(oopWeights, normOopEq, boardCards, 'oop');
  const ipStats = computeRangeStats(ipWeights, normIpEq, boardCards, 'ip');

  // Normalize head-to-head average equity share when heuristic mode is used so OOP + IP = 100%
  let oopAvg = oopStats.avgEquityPct;
  let ipAvg = ipStats.avgEquityPct;
  if (!normOopEq && !normIpEq && (oopAvg + ipAvg) > 0) {
    const sum = oopAvg + ipAvg;
    oopAvg = (oopAvg / sum) * 100;
    ipAvg = (ipAvg / sum) * 100;
  }

  const oopAvgEquityPct = roundTo(oopAvg, 1);
  const ipAvgEquityPct = roundTo(ipAvg, 1);
  const rangeAdvantagePct = roundTo(ipAvgEquityPct - oopAvgEquityPct, 1);
  const rangeAdvantageLeader = Math.abs(rangeAdvantagePct) < 1.0
    ? 'Neutral'
    : (rangeAdvantagePct > 0 ? 'IP' : 'OOP');

  const oopNutSharePct = roundTo(oopStats.nutSharePct, 1);
  const ipNutSharePct = roundTo(ipStats.nutSharePct, 1);
  const nutAdvantagePct = roundTo(ipNutSharePct - oopNutSharePct, 1);
  const nutAdvantageLeader = Math.abs(nutAdvantagePct) < 1.0
    ? 'Neutral'
    : (nutAdvantagePct > 0 ? 'IP' : 'OOP');

  const oopPolarizationIndex = roundTo(oopStats.polarizationIndex, 1);
  const ipPolarizationIndex = roundTo(ipStats.polarizationIndex, 1);
  const polarizationIndex = roundTo((oopPolarizationIndex + ipPolarizationIndex) / 2, 1);

  const buckets = [];
  for (let i = 0; i < 10; i += 1) {
    buckets.push({
      equityThreshold: (i + 1) * 10,
      oopCumulativePct: roundTo(oopStats.cumulativePct[i], 1),
      ipCumulativePct: roundTo(ipStats.cumulativePct[i], 1),
      oopDensityPct: roundTo(oopStats.densityPct[i], 1),
      ipDensityPct: roundTo(ipStats.densityPct[i], 1),
    });
  }

  return {
    oopAvgEquityPct,
    ipAvgEquityPct,
    rangeAdvantagePct,
    rangeAdvantageLeader,
    oopNutSharePct,
    ipNutSharePct,
    nutAdvantagePct,
    nutAdvantageLeader,
    oopPolarizationIndex,
    ipPolarizationIndex,
    polarizationIndex,
    oopTotalCombos: oopStats.totalCombos,
    ipTotalCombos: ipStats.totalCombos,
    buckets,
  };
}

// -----------------------------------------------------------------------------
// ENGINE 3: Bidirectional Solver Range String Parser & Formatter
// -----------------------------------------------------------------------------

function expandRangePattern(pattern) {
  const token = String(pattern || '').trim();
  if (!token) return null;

  // Dash range: e.g. TT-77, ATs-A5s, KQo-KTo, JTs-76s, AT-A8
  if (token.includes('-')) {
    const parts = token.split('-');
    if (parts.length !== 2) return null;
    const left = parts[0].trim();
    const right = parts[1].trim();
    if (left.length < 2 || right.length < 2 || left.length > 3 || right.length > 3) return null;

    const l1 = rankIdxDesc(left[0]);
    const l2 = rankIdxDesc(left[1]);
    const r1 = rankIdxDesc(right[0]);
    const r2 = rankIdxDesc(right[1]);
    if (l1 < 0 || l2 < 0 || r1 < 0 || r2 < 0) return null;

    // Pair dash: JJ-77 or 77-JJ (reject suit suffixes like AAs-KKs, JJo-88o)
    if (l1 === l2 || r1 === r2) {
      if (l1 === l2 && r1 === r2 && left.length === 2 && right.length === 2) {
        const start = Math.min(l1, r1);
        const end = Math.max(l1, r1);
        const out = [];
        for (let i = start; i <= end; i += 1) {
          out.push(`${RANKS_DESC[i]}${RANKS_DESC[i]}`);
        }
        return out;
      }
      return null;
    }

    // Non-pair dash
    const lHigh = Math.min(l1, l2);
    const lLow = Math.max(l1, l2);
    const rHigh = Math.min(r1, r2);
    const rLow = Math.max(r1, r2);
    const lSuf = left[2] ? left[2].toLowerCase() : '';
    const rSuf = right[2] ? right[2].toLowerCase() : '';
    if ((lSuf && !['s', 'o'].includes(lSuf)) || (rSuf && !['s', 'o'].includes(rSuf))) return null;
    if (lSuf && rSuf && lSuf !== rSuf) return null;
    const suffixes = (lSuf || rSuf) ? [lSuf || rSuf] : ['s', 'o'];

    // Same high card: ATs-A5s
    if (lHigh === rHigh) {
      const start = Math.min(lLow, rLow);
      const end = Math.max(lLow, rLow);
      const out = [];
      for (let low = start; low <= end; low += 1) {
        if (low === lHigh) continue;
        for (const suf of suffixes) {
          out.push(`${RANKS_DESC[lHigh]}${RANKS_DESC[low]}${suf}`);
        }
      }
      return out;
    }

    // Parallel gap connectors: JTs-76s, QTs-86s
    if ((lLow - lHigh) === (rLow - rHigh)) {
      const gap = lLow - lHigh;
      const start = Math.min(lHigh, rHigh);
      const end = Math.max(lHigh, rHigh);
      const out = [];
      for (let high = start; high <= end; high += 1) {
        const low = high + gap;
        if (low < 13) {
          for (const suf of suffixes) {
            out.push(`${RANKS_DESC[high]}${RANKS_DESC[low]}${suf}`);
          }
        }
      }
      return out;
    }

    return null;
  }

  // Plus range: JJ+, ATs+, KJo+, AJ+
  if (token.endsWith('+')) {
    const base = token.slice(0, -1);
    if (base.length < 2 || base.length > 3) return null;
    const i1 = rankIdxDesc(base[0]);
    const i2 = rankIdxDesc(base[1]);
    if (i1 < 0 || i2 < 0) return null;

    if (i1 === i2) {
      if (base.length !== 2) return null;
      const out = [];
      for (let i = 0; i <= i1; i += 1) {
        out.push(`${RANKS_DESC[i]}${RANKS_DESC[i]}`);
      }
      return out;
    }

    const high = Math.min(i1, i2);
    const low = Math.max(i1, i2);
    const suf = base[2] ? base[2].toLowerCase() : '';
    if (suf && !['s', 'o'].includes(suf)) return null;
    const suffixes = suf ? [suf] : ['s', 'o'];
    const out = [];
    for (let k = high + 1; k <= low; k += 1) {
      for (const s of suffixes) {
        out.push(`${RANKS_DESC[high]}${RANKS_DESC[k]}${s}`);
      }
    }
    return out;
  }

  // Single hand class: AA, AKs, KQo, AK
  if (token.length === 2) {
    const i1 = rankIdxDesc(token[0]);
    const i2 = rankIdxDesc(token[1]);
    if (i1 < 0 || i2 < 0) return null;
    if (i1 === i2) return [`${RANKS_DESC[i1]}${RANKS_DESC[i1]}`];
    const high = Math.min(i1, i2);
    const low = Math.max(i1, i2);
    return [
      `${RANKS_DESC[high]}${RANKS_DESC[low]}s`,
      `${RANKS_DESC[high]}${RANKS_DESC[low]}o`,
    ];
  }

  if (token.length === 3) {
    const norm = normalizeHandClass(token);
    return norm ? [norm] : null;
  }

  return null;
}

function parseWeightValue(rawWeight) {
  const s = String(rawWeight ?? '').trim().replace(/%$/, '');
  if (!s) return null;
  const num = Number(s);
  if (!Number.isFinite(num)) return null;
  if (num <= 0) return 0;
  // Standard PioSOLVER 0..1 scale vs percentage 0..100 scale
  if (num <= 1.0 && !String(rawWeight).includes('%')) {
    return roundTo(clamp(num * 100, 0, 100), 2);
  }
  return roundTo(clamp(num, 0, 100), 2);
}

/**
 * Bidirectional parser supporting PioSOLVER (`AA:1.00,KK:0.75,AKs:0.50`),
 * Flopzilla/Equilab (`AA, KK, QQ+, AKs-ATs, KQo`, `[75]AKo[/75]`), and
 * Simple 13x13 weight maps (`{ AA: 100, AKs: 75 }`).
 *
 * @param {string|object} rangeText
 * @returns {{
 *   weights: Record<string, number>,
 *   totalCombos: number,
 *   pctOfAllHands: number,
 *   parsedTokens: number,
 *   invalidTokens: string[]
 * }}
 */
export function parseSolverRangeString(rangeText) {
  const weights = {};
  const invalidTokens = [];
  let parsedTokens = 0;

  // Support direct object weight maps
  if (rangeText && typeof rangeText === 'object' && !Array.isArray(rangeText)) {
    const sourceMap = rangeText.weights && typeof rangeText.weights === 'object' ? rangeText.weights : rangeText;
    const rawEntries = Object.entries(sourceMap);
    const numericVals = rawEntries.map(([, v]) => Number(v)).filter((n) => Number.isFinite(n) && n > 0);
    const maxVal = numericVals.reduce((m, n) => Math.max(m, n), 0);
    const isUnitScale = maxVal > 0 && maxVal <= 1.001;

    for (const [k, v] of rawEntries) {
      const expanded = expandRangePattern(k);
      const num = Number(v);
      if (!expanded || !Number.isFinite(num)) {
        invalidTokens.push(String(k));
        continue;
      }
      const pct = roundTo(clamp(isUnitScale ? num * 100 : num, 0, 100), 2);
      parsedTokens += 1;
      for (const h of expanded) {
        if (pct > 0) weights[h] = pct;
        else delete weights[h];
      }
    }
  } else if (typeof rangeText === 'string' && rangeText.trim()) {
    // Tokenize Flopzilla [w]...[/w] and plain tokens in original left-to-right source order
    const working = rangeText.trim();
    const bracketRegex = /\[(\d+(?:\.\d+)?)\]([\s\S]*?)\[\/\1\]/g;
    const extractedChunks = [];
    let lastIndex = 0;
    let match;
    while ((match = bracketRegex.exec(working)) !== null) {
      if (match.index > lastIndex) {
        const plainBefore = working.slice(lastIndex, match.index).trim();
        if (plainBefore) {
          extractedChunks.push({ text: plainBefore, defaultWeight: 100 });
        }
      }
      const wVal = clamp(Number(match[1]), 0, 100);
      extractedChunks.push({ text: match[2], defaultWeight: wVal });
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < working.length) {
      const plainAfter = working.slice(lastIndex).trim();
      if (plainAfter) {
        extractedChunks.push({ text: plainAfter, defaultWeight: 100 });
      }
    }

    for (const chunk of extractedChunks) {
      const tokens = chunk.text.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
      for (const rawTok of tokens) {
        let pattern = rawTok;
        let weightPct = chunk.defaultWeight;
        if (rawTok.includes(':')) {
          const [pat, wPart, ...rest] = rawTok.split(':');
          if (rest.length > 0) {
            invalidTokens.push(rawTok);
            continue;
          }
          pattern = pat.trim();
          const parsedW = parseWeightValue(wPart);
          if (parsedW === null) {
            invalidTokens.push(rawTok);
            continue;
          }
          weightPct = parsedW;
        }
        const expanded = expandRangePattern(pattern);
        if (!expanded || expanded.length === 0) {
          invalidTokens.push(rawTok);
          continue;
        }
        parsedTokens += 1;
        for (const h of expanded) {
          if (weightPct > 0) weights[h] = weightPct;
          else delete weights[h];
        }
      }
    }
  }

  let totalCombos = 0;
  for (const [h, pct] of Object.entries(weights)) {
    totalCombos += combosForHandClass(h) * (pct / 100);
  }
  totalCombos = roundTo(totalCombos, 2);
  const pctOfAllHands = roundTo((totalCombos / TOTAL_DECK_COMBOS) * 100, 2);

  return {
    weights,
    totalCombos,
    pctOfAllHands,
    parsedTokens,
    invalidTokens,
  };
}

function extractWeightMapFromGrid(gridData) {
  const weights = {};
  if (!gridData) return weights;

  if (Array.isArray(gridData)) {
    // 13x13 matrix
    for (let r = 0; r < Math.min(13, gridData.length); r += 1) {
      const row = gridData[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < Math.min(13, row.length); c += 1) {
        const cell = row[c];
        const hand = r === c
          ? `${RANKS_DESC[r]}${RANKS_DESC[c]}`
          : (r < c ? `${RANKS_DESC[r]}${RANKS_DESC[c]}s` : `${RANKS_DESC[c]}${RANKS_DESC[r]}o`);
        const raw = typeof cell === 'number'
          ? cell
          : Number(cell?.weight ?? cell?.frequency ?? cell?.freq ?? 0);
        if (Number.isFinite(raw) && raw > 0) {
          weights[hand] = raw;
        }
      }
    }
  } else if (typeof gridData === 'object') {
    const src = gridData.weights && typeof gridData.weights === 'object' ? gridData.weights : gridData;
    for (const [k, v] of Object.entries(src)) {
      const h = normalizeHandClass(k);
      if (!h) continue;
      const raw = typeof v === 'number'
        ? v
        : Number(v?.weight ?? v?.frequency ?? v?.freq ?? 0);
      if (Number.isFinite(raw) && raw > 0) {
        weights[h] = raw;
      }
    }
  }

  const maxVal = Object.values(weights).reduce((m, n) => Math.max(m, n), 0);
  const isUnit = maxVal > 0 && maxVal <= 1.001;
  const out = {};
  for (const [h, v] of Object.entries(weights)) {
    const pct = roundTo(clamp(isUnit ? v * 100 : v, 0, 100), 2);
    if (pct > 0) out[h] = pct;
  }
  return out;
}

function formatUnitWeight(pctWeight) {
  const unit = +(pctWeight / 100).toFixed(4);
  if (unit <= 0) return '0.00';
  const fixed2 = (pctWeight / 100).toFixed(2);
  if (Number(fixed2) > 0 && Math.abs(Number(fixed2) - unit) < 1e-6) {
    return fixed2;
  }
  return String(unit);
}

function compressFlopzillaTokens(weights) {
  const fullPairs = [];
  const partialTokens = [];
  const fullByGroup = { s: {}, o: {} };

  // Pairs
  for (let i = 0; i < 13; i += 1) {
    const h = `${RANKS_DESC[i]}${RANKS_DESC[i]}`;
    const w = weights[h] || 0;
    if (w >= 99.5) fullPairs.push(i);
    else if (w > 0) partialTokens.push(`${h}:${formatUnitWeight(w)}`);
  }

  // Non-pairs grouped by suitedness & high rank
  for (const suf of ['s', 'o']) {
    for (let high = 0; high < 12; high += 1) {
      const lows = [];
      for (let low = high + 1; low < 13; low += 1) {
        const h = `${RANKS_DESC[high]}${RANKS_DESC[low]}${suf}`;
        const w = weights[h] || 0;
        if (w >= 99.5) lows.push(low);
        else if (w > 0) partialTokens.push(`${h}:${formatUnitWeight(w)}`);
      }
      if (lows.length > 0) fullByGroup[suf][high] = lows;
    }
  }

  const tokens = [];

  // Compress pairs
  let idx = 0;
  while (idx < fullPairs.length) {
    let end = idx;
    while (end + 1 < fullPairs.length && fullPairs[end + 1] === fullPairs[end] + 1) {
      end += 1;
    }
    const startRank = fullPairs[idx];
    const endRank = fullPairs[end];
    if (startRank === 0 && endRank > 0) {
      tokens.push(`${RANKS_DESC[endRank]}${RANKS_DESC[endRank]}+`);
    } else if (endRank > startRank) {
      tokens.push(`${RANKS_DESC[startRank]}${RANKS_DESC[startRank]}-${RANKS_DESC[endRank]}${RANKS_DESC[endRank]}`);
    } else {
      tokens.push(`${RANKS_DESC[startRank]}${RANKS_DESC[startRank]}`);
    }
    idx = end + 1;
  }

  // Compress suited then offsuit runs
  for (const suf of ['s', 'o']) {
    for (let high = 0; high < 12; high += 1) {
      const lows = fullByGroup[suf][high];
      if (!lows || lows.length === 0) continue;
      let i = 0;
      while (i < lows.length) {
        let end = i;
        while (end + 1 < lows.length && lows[end + 1] === lows[end] + 1) {
          end += 1;
        }
        const startLow = lows[i];
        const endLow = lows[end];
        if (startLow === high + 1 && endLow > startLow) {
          tokens.push(`${RANKS_DESC[high]}${RANKS_DESC[endLow]}${suf}+`);
        } else if (endLow > startLow) {
          tokens.push(`${RANKS_DESC[high]}${RANKS_DESC[startLow]}${suf}-${RANKS_DESC[high]}${RANKS_DESC[endLow]}${suf}`);
        } else {
          tokens.push(`${RANKS_DESC[high]}${RANKS_DESC[startLow]}${suf}`);
        }
        i = end + 1;
      }
    }
  }

  return [...tokens, ...partialTokens].join(', ');
}

/**
 * Formats a 13x13 matrix or hand-class weight map into a PioSOLVER,
 * Flopzilla/Equilab, or Simple percentage range string.
 *
 * @param {object|Array<Array<any>>} gridData
 * @param {'pio'|'flopzilla'|'equilab'|'simple'} [format='pio']
 * @returns {string}
 */
export function formatSolverRangeString(gridData, format = 'pio') {
  const weights = extractWeightMapFromGrid(gridData);
  const fmt = String(format || 'pio').toLowerCase();

  if (fmt === 'flopzilla' || fmt === 'equilab') {
    return compressFlopzillaTokens(weights);
  }

  // Canonical order: pairs descending, suited descending, offsuit descending
  const orderedHands = [];
  for (let i = 0; i < 13; i += 1) orderedHands.push(`${RANKS_DESC[i]}${RANKS_DESC[i]}`);
  for (let r1 = 0; r1 < 12; r1 += 1) {
    for (let r2 = r1 + 1; r2 < 13; r2 += 1) {
      orderedHands.push(`${RANKS_DESC[r1]}${RANKS_DESC[r2]}s`);
    }
  }
  for (let r1 = 0; r1 < 12; r1 += 1) {
    for (let r2 = r1 + 1; r2 < 13; r2 += 1) {
      orderedHands.push(`${RANKS_DESC[r1]}${RANKS_DESC[r2]}o`);
    }
  }

  if (fmt === 'simple') {
    return orderedHands
      .filter((h) => weights[h] > 0)
      .map((h) => `${h}:${roundTo(weights[h], 2)}%`)
      .join(', ');
  }

  // Default: PioSOLVER format `AA:1.00,KK:0.75,AKs:0.50` (up to 4 decimals for fine weights)
  return orderedHands
    .filter((h) => weights[h] > 0)
    .map((h) => `${h}:${formatUnitWeight(weights[h])}`)
    .join(',');
}

// -----------------------------------------------------------------------------
// ENGINE 4: Formula-Safe Anki Flashcard TSV Exporter
// -----------------------------------------------------------------------------

function sanitizeTsvCell(value) {
  const raw = value === null || value === undefined ? '' : String(value);
  const startsDangerousRaw = /^[=+\-@\t\r]/.test(raw);
  let cleaned = raw
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/[\t\r\n]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (startsDangerousRaw || /^[=+\-@]/.test(cleaned)) {
    cleaned = `'${cleaned}`;
  }
  return cleaned;
}

/**
 * Exports an array of flashcard or mistake objects into clean Anki-importable
 * TSV (`Front\tBack\tTags`) with strict formula-injection neutralization.
 *
 * @param {Array<object>} cards
 * @returns {string}
 */
export function exportFlashcardsToAnkiTsv(cards = []) {
  const list = Array.isArray(cards) ? cards : [];
  const lines = ['Front\tBack\tTags'];

  for (const card of list) {
    if (!card || typeof card !== 'object') continue;

    const frontRaw = card.front
      ?? card.prompt
      ?? card.question
      ?? [
        card.heroPosition ? `${card.heroPosition}` : '',
        card.heroHand || (Array.isArray(card.heroCards) ? card.heroCards.join(' ') : ''),
        card.board ? `On ${Array.isArray(card.board) ? card.board.join(' ') : card.board}` : '',
        card.street ? `(${card.street})` : '',
      ].filter(Boolean).join(' ');

    const actionLead = card.correctAction ?? card.bestAction ?? '';
    const backRaw = card.back
      ?? card.answer
      ?? (
        actionLead && card.explanation
          ? `${actionLead} | ${card.explanation}`
          : (card.explanation
            ?? [
              actionLead ? `Solver Best: ${actionLead}` : '',
              card.chosenAction ? `Chosen: ${card.chosenAction}` : '',
              card.evLossBb !== null && card.evLossBb !== undefined && card.evLossBb !== '' && Number.isFinite(Number(card.evLossBb))
                ? `EV Loss: ${Number(card.evLossBb).toFixed(2)} BB`
                : '',
              card.notes || '',
            ].filter(Boolean).join(' | '))
      );

    let tagsRaw = '';
    if (Array.isArray(card.tags)) {
      tagsRaw = card.tags.map((t) => String(t || '').trim().replace(/\s+/g, '-')).filter(Boolean).join(' ');
    } else if (typeof card.tags === 'string' && card.tags.trim()) {
      tagsRaw = card.tags.split(/[,\s]+/).map((t) => t.trim()).filter(Boolean).join(' ');
    } else {
      tagsRaw = [
        'smarter-poker',
        card.street ? String(card.street).toLowerCase() : '',
        card.heroPosition ? String(card.heroPosition).toLowerCase() : '',
        card.gameId ? String(card.gameId).toLowerCase().replace(/[^a-z0-9_-]/g, '') : '',
      ].filter(Boolean).join(' ');
    }

    lines.push([
      sanitizeTsvCell(frontRaw),
      sanitizeTsvCell(backRaw),
      sanitizeTsvCell(tagsRaw),
    ].join('\t'));
  }

  return lines.join('\n');
}

// -----------------------------------------------------------------------------
// ENGINE 5: Population Nodelock Exploit Presets & Overlay Engine
// -----------------------------------------------------------------------------

export const POPULATION_NODELOCK_PRESETS = Object.freeze([
  Object.freeze({
    id: 'live_calling_station',
    name: 'Live Calling Station',
    shortLabel: 'Calling Station',
    poolDeviations: Object.freeze({
      overCallPct: 22,
      underFoldPct: -20,
      underBluffPct: -15,
    }),
    summary: 'Over-Calls +22%, Under-Folds -20%, Under-Bluffs -15%.',
    evGainBaseBb100: 6.8,
    keyAdjustments: Object.freeze([
      'Expand Thin Value Betting By +16% To +22% Across Top And Second Pairs',
      'Cut Pure Air Bluffs By -25% Since Villain Rarely Folds Equity',
      'Fast-Play Nutted Hands And Overpairs For Maximum Multi-Street Value',
    ]),
  }),
  Object.freeze({
    id: 'over_folding_micro',
    name: 'Over-Folding Micro Pool',
    shortLabel: 'Over-Folder',
    poolDeviations: Object.freeze({
      overFoldPct: 25,
      underCheckRaisePct: -18,
    }),
    summary: 'Over-Folds +25% Against Aggression And Under-Check-Raises -18%.',
    evGainBaseBb100: 7.4,
    keyAdjustments: Object.freeze([
      'Expand High-Equity And Blocker Bluffs By +20% To +26% On Flop And Turn',
      'Fire High-Frequency Small C-Bets Across Dry And Paired Textures',
      'Slow-Play Top Nut Combos Slightly More To Induce Delayed Bluffs',
    ]),
  }),
  Object.freeze({
    id: 'under_bluffing_river',
    name: 'Under-Bluffing River Pool',
    shortLabel: 'Under-Bluffer',
    poolDeviations: Object.freeze({
      riverBluffPct: -30,
      valueShovePct: 18,
    }),
    summary: 'River Bluff Frequency Drops -30% With Value-Heavy Big Bets And Shoves.',
    evGainBaseBb100: 5.9,
    keyAdjustments: Object.freeze([
      'Over-Fold Medium Bluff-Catchers By +22% Against Large River Bets',
      'Maintain Thin Value Bets Against Capped Calling Ranges',
      'Reserve Hero Calls Strictly For Top Blockers Against Over-Bets',
    ]),
  }),
  Object.freeze({
    id: 'hyper_aggro_reg',
    name: 'Hyper-Aggro Reg',
    shortLabel: 'Hyper-Aggro',
    poolDeviations: Object.freeze({
      overBluffPct: 20,
      overThreeBetPct: 14,
    }),
    summary: 'Over-Bluffs +20% Across Streets And Over-3-Bets +14% Preflop.',
    evGainBaseBb100: 6.2,
    keyAdjustments: Object.freeze([
      'Widen Bluff-Catching Calls And Check-Calls By +18% With Medium Pairs',
      'Trap Premium Hands More Frequently To Induce Over-Aggression',
      'Defend Wider Versus 3-Bets And Punish Thin Delayed Barrels',
    ]),
  }),
]);

function classifyHandTier(handClass) {
  const p = parseHandClassParts(handClass);
  if (!p) return 'medium';
  if (p.isPair && p.r1 >= 9) return 'premium_value'; // JJ+
  if (p.r1 === 12 && p.r2 >= 10) return 'premium_value'; // AK, AQ
  if (p.isPair && p.r1 >= 5) return 'thin_value'; // 77-TT
  if ((p.r1 >= 10 && p.r2 >= 8) || (p.isSuited && p.r1 === 12 && p.r2 >= 6)) return 'thin_value';
  if (p.isPair || (p.isSuited && (p.r1 === 12 || p.r1 - p.r2 <= 2))) return 'blocker_bluff';
  if (p.r1 >= 9 && p.r2 >= 5) return 'bluff_catcher';
  return 'pure_bluff';
}

function getTierShiftForPreset(presetId, tier) {
  // Returns delta in percentage points for { aggroDelta, callDelta, foldDelta }
  switch (presetId) {
    case 'live_calling_station':
      if (tier === 'premium_value') return { aggroDelta: 12, callDelta: -6, foldDelta: -6 };
      if (tier === 'thin_value') return { aggroDelta: 20, callDelta: -10, foldDelta: -10 };
      if (tier === 'bluff_catcher') return { aggroDelta: -8, callDelta: -4, foldDelta: 12 };
      if (tier === 'blocker_bluff') return { aggroDelta: -18, callDelta: 8, foldDelta: 10 };
      return { aggroDelta: -26, callDelta: 6, foldDelta: 20 };
    case 'over_folding_micro':
      if (tier === 'premium_value') return { aggroDelta: -8, callDelta: 8, foldDelta: 0 };
      if (tier === 'thin_value') return { aggroDelta: 10, callDelta: -5, foldDelta: -5 };
      if (tier === 'bluff_catcher') return { aggroDelta: 14, callDelta: -6, foldDelta: -8 };
      if (tier === 'blocker_bluff') return { aggroDelta: 24, callDelta: -12, foldDelta: -12 };
      return { aggroDelta: 18, callDelta: -8, foldDelta: -10 };
    case 'under_bluffing_river':
      if (tier === 'premium_value') return { aggroDelta: 10, callDelta: -5, foldDelta: -5 };
      if (tier === 'thin_value') return { aggroDelta: 8, callDelta: -12, foldDelta: 4 };
      if (tier === 'bluff_catcher') return { aggroDelta: -4, callDelta: -22, foldDelta: 26 };
      if (tier === 'blocker_bluff') return { aggroDelta: 6, callDelta: -18, foldDelta: 12 };
      return { aggroDelta: -10, callDelta: -10, foldDelta: 20 };
    case 'hyper_aggro_reg':
      if (tier === 'premium_value') return { aggroDelta: -10, callDelta: 14, foldDelta: -4 };
      if (tier === 'thin_value') return { aggroDelta: -6, callDelta: 18, foldDelta: -12 };
      if (tier === 'bluff_catcher') return { aggroDelta: -4, callDelta: 22, foldDelta: -18 };
      if (tier === 'blocker_bluff') return { aggroDelta: 8, callDelta: 10, foldDelta: -18 };
      return { aggroDelta: -12, callDelta: 4, foldDelta: 8 };
    default:
      return { aggroDelta: 0, callDelta: 0, foldDelta: 0 };
  }
}

const STRATEGY_CELL_METADATA_KEYS = new Set([
  'weight', 'combos', 'ev', 'evBb', 'reach', 'row', 'col', 'frequency', 'frequencies', 'hand', 'handClass',
]);

function adjustStrategyCell(cell, handClass, presetId, isUnitScale) {
  const tier = classifyHandTier(handClass);
  const { aggroDelta, callDelta, foldDelta } = getTierShiftForPreset(presetId, tier);
  const scaleFactor = isUnitScale ? 0.01 : 1;
  const maxBound = isUnitScale ? 1 : 100;

  // Scalar frequency cell
  if (typeof cell === 'number') {
    const shifted = clamp(cell + aggroDelta * scaleFactor, 0, maxBound);
    const shiftPct = Math.abs(shifted - cell) * (isUnitScale ? 100 : 1);
    return { value: roundTo(shifted, isUnitScale ? 3 : 1), shiftPct };
  }

  if (!cell || typeof cell !== 'object') {
    return { value: cell, shiftPct: 0 };
  }

  // Nested `frequencies` strategy object (e.g. Spot Lab cells with combos/evBb/reach metadata)
  if (cell.frequencies && typeof cell.frequencies === 'object' && !Array.isArray(cell.frequencies)) {
    const inner = adjustStrategyCell(cell.frequencies, handClass, presetId, isUnitScale);
    return {
      value: { ...cell, frequencies: inner.value },
      shiftPct: inner.shiftPct,
    };
  }

  // Multi-action strategy object cell
  const next = { ...cell };
  const actionKeys = Object.keys(cell).filter((k) => (
    typeof cell[k] === 'number'
    && Number.isFinite(cell[k])
    && !STRATEGY_CELL_METADATA_KEYS.has(k)
  ));

  if (actionKeys.length === 0) {
    if (typeof cell.frequency === 'number' && Number.isFinite(cell.frequency)) {
      const shifted = clamp(cell.frequency + aggroDelta * scaleFactor, 0, maxBound);
      next.frequency = roundTo(shifted, isUnitScale ? 3 : 1);
      return { value: next, shiftPct: Math.abs(shifted - cell.frequency) * (isUnitScale ? 100 : 1) };
    }
    return { value: next, shiftPct: 0 };
  }

  let totalBefore = 0;
  for (const k of actionKeys) totalBefore += Math.max(0, cell[k]);
  const cellUnitScale = totalBefore > 0 && totalBefore <= 1.05;
  const cellFactor = cellUnitScale ? 0.01 : 1;
  const cellTargetSum = cellUnitScale ? 1 : 100;

  const rawAdjusted = {};
  for (const k of actionKeys) {
    const lk = k.toLowerCase();
    let delta = 0;
    if (
      lk.includes('bet')
      || lk.includes('raise')
      || lk.includes('shove')
      || lk.includes('allin')
      || lk.includes('agg')
      || /^b\d+/.test(lk)
      || /^r\d+/.test(lk)
      || /^a(?:llin)?$/.test(lk)
    ) {
      delta = aggroDelta;
    } else if (lk.includes('call') || lk.includes('check') || /^c$/.test(lk) || /^x$/.test(lk)) {
      delta = callDelta;
    } else if (lk.includes('fold') || /^f$/.test(lk)) {
      delta = foldDelta;
    }
    rawAdjusted[k] = Math.max(0, cell[k] + delta * cellFactor);
  }

  const rawSum = Object.values(rawAdjusted).reduce((s, v) => s + v, 0);
  let totalAbsDiff = 0;
  for (const k of actionKeys) {
    const normalized = rawSum > 0 ? (rawAdjusted[k] / rawSum) * cellTargetSum : (cell[k] || 0);
    next[k] = roundTo(normalized, cellUnitScale ? 3 : 1);
    totalAbsDiff += Math.abs(next[k] - cell[k]) * (cellUnitScale ? 100 : 1);
  }

  return { value: next, shiftPct: totalAbsDiff / 2 };
}

/**
 * Applies a deterministic population exploit overlay to a 13x13 matrix or
 * hand-class strategy map, returning the counter-strategy grid and EV delta.
 *
 * @param {object|Array<Array<any>>} baseGrid
 * @param {string} presetId
 * @returns {{
 *   preset: object|null,
 *   adjustedGrid: object|Array<Array<any>>,
 *   avgShiftPct: number,
 *   estimatedEvGainBb100: number,
 *   keyAdjustments: string[]
 * }}
 */
export function applyPopulationExploitOverlay(baseGrid, presetId) {
  const preset = POPULATION_NODELOCK_PRESETS.find((p) => p.id === presetId) || null;

  if (!preset || !baseGrid) {
    const clone = Array.isArray(baseGrid)
      ? baseGrid.map((row) => (Array.isArray(row) ? row.map((c) => (c && typeof c === 'object' ? { ...c } : c)) : row))
      : (baseGrid && typeof baseGrid === 'object' ? { ...baseGrid } : {});
    return {
      preset,
      adjustedGrid: clone,
      avgShiftPct: 0,
      estimatedEvGainBb100: 0,
      keyAdjustments: [],
    };
  }

  let shiftSum = 0;
  let cellCount = 0;

  if (Array.isArray(baseGrid)) {
    const flatNums = baseGrid.flat().filter((v) => typeof v === 'number' && v > 0);
    const maxNum = flatNums.reduce((m, n) => Math.max(m, n), 0);
    const isUnitScale = maxNum > 0 && maxNum <= 1.001;

    const adjustedGrid = baseGrid.map((row, r) => {
      if (!Array.isArray(row)) return row;
      return row.map((cell, c) => {
        const hand = cell?.hand || (
          r === c
            ? `${RANKS_DESC[r]}${RANKS_DESC[c]}`
            : (r < c ? `${RANKS_DESC[r]}${RANKS_DESC[c]}s` : `${RANKS_DESC[c]}${RANKS_DESC[r]}o`)
        );
        const { value, shiftPct } = adjustStrategyCell(cell, hand, preset.id, isUnitScale);
        shiftSum += shiftPct;
        cellCount += 1;
        return value;
      });
    });

    const avgShiftPct = cellCount > 0 ? roundTo(shiftSum / cellCount, 1) : 0;
    const shiftFactor = clamp(avgShiftPct / 12, 0.35, 1.45);
    const estimatedEvGainBb100 = avgShiftPct === 0 ? 0 : roundTo(preset.evGainBaseBb100 * shiftFactor, 1);

    return {
      preset,
      adjustedGrid,
      avgShiftPct,
      estimatedEvGainBb100,
      keyAdjustments: [...preset.keyAdjustments],
    };
  }

  // Object map keyed by hand class
  const vals = Object.values(baseGrid).filter((v) => typeof v === 'number' && v > 0);
  const maxNum = vals.reduce((m, n) => Math.max(m, n), 0);
  const isUnitScale = maxNum > 0 && maxNum <= 1.001;

  const adjustedGrid = {};
  for (const [handKey, cell] of Object.entries(baseGrid)) {
    const { value, shiftPct } = adjustStrategyCell(cell, handKey, preset.id, isUnitScale);
    adjustedGrid[handKey] = value;
    shiftSum += shiftPct;
    cellCount += 1;
  }

  const avgShiftPct = cellCount > 0 ? roundTo(shiftSum / cellCount, 1) : 0;
  const shiftFactor = clamp(avgShiftPct / 12, 0.35, 1.45);
  const estimatedEvGainBb100 = avgShiftPct === 0 ? 0 : roundTo(preset.evGainBaseBb100 * shiftFactor, 1);

  return {
    preset,
    adjustedGrid,
    avgShiftPct,
    estimatedEvGainBb100,
    keyAdjustments: [...preset.keyAdjustments],
  };
}

// -----------------------------------------------------------------------------
// ENGINE 6: Adaptive Daily Study Curriculum Builder
// -----------------------------------------------------------------------------

function resolveRecommendedDifficulty(accuracyPct) {
  const acc = Number(accuracyPct);
  if (!Number.isFinite(acc)) return 'grouped';
  if (acc < 65) return 'simple';
  if (acc <= 82) return 'grouped';
  return 'exact';
}

function handsPerMinuteForDifficulty(diff) {
  if (diff === 'simple') return 2.0;
  if (diff === 'exact') return 1.2;
  return 1.5;
}

function toTitleCaseLabel(str) {
  return sanitizeUiText(str)
    .split(/\s+/)
    .map((w) => {
      if (!w) return '';
      if (/^(GTO|BB|SB|BTN|CO|HJ|MP|UTG|ICM|EV|SM-2|3-Bet|4-Bet|C-Bet)$/i.test(w)) {
        return w.toUpperCase().replace('3-BET', '3-Bet').replace('4-BET', '4-Bet').replace('C-BET', 'C-Bet');
      }
      return `${w[0].toUpperCase()}${w.slice(1)}`;
    })
    .join(' ');
}

/**
 * Combines Club Arena leaks, SM-2 due leak cards, Arena leak telemetry, and
 * recent sessions into an ordered daily study curriculum scaled to targetMinutes.
 *
 * @param {object} params
 * @param {Array<object>} [params.leaks]
 * @param {Array<object>} [params.sm2Queue]
 * @param {Array<object>} [params.recentSessions]
 * @param {Array<object>} [params.clubArenaLeaks]
 * @param {number} [params.targetMinutes=15]
 * @returns {{
 *   blocks: Array<{
 *     id: string,
 *     title: string,
 *     gameId: string,
 *     recommendedDifficulty: 'simple'|'grouped'|'exact',
 *     targetHands: number,
 *     estimatedMinutes: number,
 *     priorityReason: string,
 *     source: string
 *   }>,
 *   totalMinutes: number,
 *   totalHands: number,
 *   overallReadinessPct: number
 * }}
 */
export function buildAdaptiveStudyCurriculum({
  leaks = [],
  sm2Queue = [],
  recentSessions = [],
  clubArenaLeaks = [],
  targetMinutes = 15,
} = {}) {
  const budgetMin = Math.round(clamp(targetMinutes, 5, 120));
  const safeLeaks = Array.isArray(leaks) ? leaks : [];
  const safeSm2 = Array.isArray(sm2Queue) ? sm2Queue : [];
  const safeSessions = Array.isArray(recentSessions) ? recentSessions : [];
  const safeClubLeaks = Array.isArray(clubArenaLeaks) ? clubArenaLeaks : [];

  // Map recent accuracy by gameId
  const sessionAccByGame = {};
  const allAccs = [];
  for (const s of safeSessions) {
    if (!s || typeof s !== 'object') continue;
    const acc = Number(s.accuracyPct ?? s.accuracy);
    if (Number.isFinite(acc)) {
      allAccs.push(clamp(acc, 0, 100));
      if (s.gameId) {
        sessionAccByGame[String(s.gameId)] = clamp(acc, 0, 100);
      }
    }
  }
  const avgRecentAcc = allAccs.length > 0
    ? allAccs.reduce((sum, a) => sum + a, 0) / allAccs.length
    : 72;

  const candidates = [];

  const resolveCanonicalGameId = (rawId, context = {}, defaultFallback = 'cash-002') => {
    const candidate = String(rawId || '').trim();
    if (candidate && CANONICAL_GAME_IDS.has(candidate)) return candidate;
    const street = String(context.street || '').toLowerCase();
    const label = String(context.title || context.category || context.label || '').toLowerCase();
    if (/mtt|icm|tournament|push|shove|bubble|squeeze/.test(label)) {
      if (/squeeze/.test(label)) return 'mtt-010';
      if (/icm|bubble|final/.test(label)) return 'mtt-002';
      return 'mtt-001';
    }
    if (street === 'river' || /river|bluff.?catch/.test(label)) return 'cash-012';
    if (street === 'turn' || /turn|barrel|defense/.test(label)) return 'cash-003';
    if (street === 'preflop' || /preflop|3-?bet/.test(label)) return 'cash-007';
    if (/mix/.test(label)) return 'cash-021';
    return CANONICAL_GAME_IDS.has(defaultFallback) ? defaultFallback : 'cash-002';
  };

  // 1. Club Arena real-hand leaks (highest priority)
  for (let i = 0; i < safeClubLeaks.length; i += 1) {
    const item = safeClubLeaks[i];
    if (!item || typeof item !== 'object') continue;
    const gameId = resolveCanonicalGameId(item.gameId || item.recommendedGameId, item, 'cash-003');
    const acc = Number.isFinite(Number(item.accuracyPct))
      ? Number(item.accuracyPct)
      : (sessionAccByGame[gameId] ?? 58);
    const evLoss = Number(item.evLossBb ?? item.avgEvLossBb ?? 0.45);
    candidates.push({
      id: `club-leak-${i + 1}`,
      title: toTitleCaseLabel(item.title || item.label || `${item.street || 'Postflop'} Club Arena Leak Drill`),
      gameId,
      accuracyPct: acc,
      priorityScore: 100 + Math.min(40, Math.max(0, evLoss) * 30),
      priorityReason: sanitizeUiText(`Club Arena Leak: ${roundTo(Math.max(0, evLoss), 2)} BB Avg EV Loss`),
      source: 'club_arena',
    });
  }

  // 2. SM-2 due spaced-repetition cards grouped by gameId
  const dueSm2 = safeSm2.filter((c) => c && c.isDue !== false);
  const sm2ByGame = {};
  for (const card of dueSm2) {
    const gid = resolveCanonicalGameId(card.gameId, card, 'cash-003');
    if (!sm2ByGame[gid]) sm2ByGame[gid] = { count: 0, maxEvLoss: 0, street: card.street || '' };
    sm2ByGame[gid].count += 1;
    sm2ByGame[gid].maxEvLoss = Math.max(sm2ByGame[gid].maxEvLoss, Number(card.maxEvLossBb || 0));
  }
  let sm2Idx = 0;
  for (const [gameId, group] of Object.entries(sm2ByGame)) {
    sm2Idx += 1;
    const acc = sessionAccByGame[gameId] ?? 66;
    const cardWord = group.count === 1 ? 'Card' : 'Cards';
    candidates.push({
      id: `sm2-review-${sm2Idx}`,
      title: toTitleCaseLabel(`SM-2 Due Review: ${group.street ? `${group.street} ` : ''}Leak Queue`),
      gameId,
      accuracyPct: acc,
      priorityScore: 88 + Math.min(25, group.count * 4),
      priorityReason: sanitizeUiText(`${group.count} Due SM-2 ${cardWord} Ready For Retention Check`),
      source: 'sm2_review',
    });
  }

  // 3. Arena leak telemetry
  for (let i = 0; i < safeLeaks.length; i += 1) {
    const leak = safeLeaks[i];
    if (!leak || typeof leak !== 'object') continue;
    const gameId = resolveCanonicalGameId(leak.gameId, leak, 'cash-003');
    const acc = Number.isFinite(Number(leak.accuracyPct ?? leak.accuracy))
      ? Number(leak.accuracyPct ?? leak.accuracy)
      : (sessionAccByGame[gameId] ?? 62);
    const evLoss = Number(leak.evLossBb ?? leak.avgEvLossBb ?? 0.3);
    candidates.push({
      id: `arena-leak-${i + 1}`,
      title: toTitleCaseLabel(leak.title || leak.category || `${leak.position || 'GTO'} ${leak.street || 'Spot'} Repair`),
      gameId,
      accuracyPct: acc,
      priorityScore: 72 + Math.max(0, 80 - acc) * 0.5 + Math.min(20, evLoss * 20),
      priorityReason: sanitizeUiText(`Arena Telemetry: ${roundTo(acc, 0)}% Accuracy (${roundTo(evLoss, 2)} BB Leak)`),
      source: 'arena_leak',
    });
  }

  // 4. Mastery progression / foundational fallback if few candidates
  if (candidates.length === 0) {
    candidates.push(
      {
        id: 'foundation-1',
        title: 'BTN Vs BB Flop C-Bet Fundamentals',
        gameId: 'cash-002',
        accuracyPct: avgRecentAcc,
        priorityScore: 55,
        priorityReason: 'Core Solver Calibration Across High-Frequency Flop Textures',
        source: 'foundation',
      },
      {
        id: 'foundation-2',
        title: 'Turn Barrel And River Bluff-Catching Drill',
        gameId: 'cash-012',
        accuracyPct: avgRecentAcc,
        priorityScore: 45,
        priorityReason: 'Multi-Street Range Protection And Polarized River Defense',
        source: 'foundation',
      },
    );
  } else if (candidates.length === 1 && budgetMin >= 12) {
    candidates.push({
      id: 'mastery-consolidation',
      title: 'Mixed-Strategy Mastery Consolidation',
      gameId: 'cash-021',
      accuracyPct: Math.min(95, avgRecentAcc + 8),
      priorityScore: 40,
      priorityReason: 'Lock In High-Frequency Solver Lines Across Streets',
      source: 'mastery_progression',
    });
  }

  // Deduplicate by gameId keeping highest priority
  candidates.sort((a, b) => b.priorityScore - a.priorityScore);
  const deduped = [];
  const seenGames = new Set();
  for (const c of candidates) {
    if (seenGames.has(c.gameId)) continue;
    seenGames.add(c.gameId);
    deduped.push(c);
  }

  // Select up to 4 blocks that fit cleanly within budgetMin
  const maxBlocks = budgetMin < 10 ? 1 : (budgetMin <= 20 ? 3 : 4);
  const selected = deduped.slice(0, maxBlocks);

  // Allocate minutes proportionally by priority weight
  const totalPriority = selected.reduce((s, b) => s + Math.max(10, b.priorityScore), 0);
  let remainingMinutes = budgetMin;
  const blocks = selected.map((item, idx) => {
    const isLast = idx === selected.length - 1;
    const minShare = isLast
      ? Math.max(3, remainingMinutes)
      : Math.max(3, Math.min(remainingMinutes - (selected.length - idx - 1) * 3, Math.round((item.priorityScore / totalPriority) * budgetMin)));
    remainingMinutes = Math.max(0, remainingMinutes - minShare);

    const recommendedDifficulty = resolveRecommendedDifficulty(item.accuracyPct);
    const targetHands = Math.max(5, Math.round(minShare * handsPerMinuteForDifficulty(recommendedDifficulty)));

    return {
      id: item.id,
      title: item.title,
      gameId: item.gameId,
      recommendedDifficulty,
      targetHands,
      estimatedMinutes: minShare,
      priorityReason: item.priorityReason,
      source: item.source,
    };
  });

  const totalMinutes = blocks.reduce((s, b) => s + b.estimatedMinutes, 0);
  const totalHands = blocks.reduce((s, b) => s + b.targetHands, 0);

  // Compute readiness score (0..100)
  const leakPenalty = Math.min(35, safeClubLeaks.length * 7 + safeLeaks.length * 4 + dueSm2.length * 2);
  const overallReadinessPct = Math.round(clamp(avgRecentAcc - leakPenalty * 0.45 + 10, 15, 99));

  return {
    blocks,
    totalMinutes,
    totalHands,
    overallReadinessPct,
  };
}

// -----------------------------------------------------------------------------
// ENGINE 7: Session Fatigue & Speed-Tilt Detector
// -----------------------------------------------------------------------------

/**
 * Analyzes sequential session hand history once >= 15 hands are completed,
 * comparing baseline EV loss and decision speed against the rolling last 8 hands.
 *
 * @param {Array<{ evLossBb?: number, decisionMs?: number, isCorrect?: boolean }>} handHistory
 * @returns {{
 *   fatigued: boolean,
 *   severity: 'none'|'mild'|'high',
 *   handsAnalyzed: number,
 *   baselineAvgEvLossBb: number,
 *   recentAvgEvLossBb: number,
 *   evLossRatio: number,
 *   speedTiltDetected: boolean,
 *   recommendation: string
 * }}
 */
export function detectSessionFatigue(handHistory = []) {
  const valid = (Array.isArray(handHistory) ? handHistory : []).filter((h) => h && typeof h === 'object');
  const handsAnalyzed = valid.length;

  const extractEvLoss = (h) => {
    const raw = h.evLossBb !== undefined ? h.evLossBb : h.ev_loss;
    if (raw !== null && raw !== undefined && raw !== '') {
      const n = Number(raw);
      if (Number.isFinite(n)) return Math.max(0, n);
    }
    return h.isCorrect === false ? 0.35 : 0;
  };

  if (handsAnalyzed < 15) {
    const avgEv = handsAnalyzed > 0
      ? roundTo(valid.reduce((s, h) => s + extractEvLoss(h), 0) / handsAnalyzed, 3)
      : 0;
    return {
      fatigued: false,
      severity: 'none',
      handsAnalyzed,
      baselineAvgEvLossBb: avgEv,
      recentAvgEvLossBb: avgEv,
      evLossRatio: 1,
      speedTiltDetected: false,
      recommendation: 'Keep Playing: Complete At Least 15 Hands For Fatigue Calibration.',
    };
  }

  const baselineCount = Math.min(10, Math.floor(handsAnalyzed / 2));
  const baselineSlice = valid.slice(0, baselineCount);
  const recentSlice = valid.slice(-8);

  const baselineAvgEvLossBb = roundTo(
    baselineSlice.reduce((s, h) => s + extractEvLoss(h), 0) / baselineSlice.length,
    3,
  );
  const recentAvgEvLossBb = roundTo(
    recentSlice.reduce((s, h) => s + extractEvLoss(h), 0) / recentSlice.length,
    3,
  );

  const evLossRatio = baselineAvgEvLossBb > 0.02
    ? roundTo(recentAvgEvLossBb / baselineAvgEvLossBb, 2)
    : (recentAvgEvLossBb > 0.15 ? roundTo(recentAvgEvLossBb / 0.05, 2) : 1);

  const baseTimes = baselineSlice.map((h) => Number(h.decisionMs)).filter((ms) => Number.isFinite(ms) && ms > 0);
  const recentTimes = recentSlice.map((h) => Number(h.decisionMs)).filter((ms) => Number.isFinite(ms) && ms > 0);
  const baselineAvgMs = baseTimes.length > 0 ? baseTimes.reduce((s, v) => s + v, 0) / baseTimes.length : 0;
  const recentAvgMs = recentTimes.length > 0 ? recentTimes.reduce((s, v) => s + v, 0) / recentTimes.length : 0;

  const speedTiltDetected = baselineAvgMs > 0 && recentAvgMs > 0 && recentAvgMs < baselineAvgMs * 0.55;
  const evDelta = recentAvgEvLossBb - baselineAvgEvLossBb;

  let severity = 'none';
  if (
    (evLossRatio >= 2.0 && recentAvgEvLossBb >= 0.25)
    || (speedTiltDetected && evLossRatio >= 1.5 && recentAvgEvLossBb >= 0.18)
    || (recentAvgEvLossBb >= 0.55 && evDelta >= 0.30)
  ) {
    severity = 'high';
  } else if (
    (evLossRatio >= 1.45 && recentAvgEvLossBb >= 0.15)
    || speedTiltDetected
    || evDelta >= 0.15
  ) {
    severity = 'mild';
  }

  const fatigued = severity !== 'none';
  let recommendation = 'Decision Quality Remains Steady. Continue Your Current Session Pace.';
  if (severity === 'high') {
    recommendation = speedTiltDetected
      ? 'High Fatigue And Speed Tilt Detected: Pause For A 5 Minute Reset Before Continuing.'
      : 'High Session Fatigue Detected: Your Recent EV Loss Spiked Sharply. Wrap Up Or Take A Short Break.';
  } else if (severity === 'mild') {
    recommendation = speedTiltDetected
      ? 'Speed Tilt Warning: You Are Acting Much Faster Than Baseline. Slow Down And Verify Blockers.'
      : 'Mild Fatigue Trend: Recent EV Loss Is Creeping Up. Take A Breath And Re-Anchor On Ranges.';
  }

  return {
    fatigued,
    severity,
    handsAnalyzed,
    baselineAvgEvLossBb,
    recentAvgEvLossBb,
    evLossRatio,
    speedTiltDetected,
    recommendation: sanitizeUiText(recommendation),
  };
}

// -----------------------------------------------------------------------------
// ENGINE 8: Multi-Street Seeded PioSOLVER Bot Engine
// -----------------------------------------------------------------------------

function buildRemainingDeck(deadCards) {
  const deadSet = new Set(deadCards);
  const deck = [];
  for (const r of RANKS_DESC) {
    for (const s of SUITS) {
      const card = `${r}${s}`;
      if (!deadSet.has(card)) deck.push(card);
    }
  }
  return deck;
}

function dealCollisionFreeCard(deadCards, rng) {
  const remaining = buildRemainingDeck(deadCards);
  if (remaining.length === 0) return null;
  const idx = Math.floor(rng() * remaining.length);
  return remaining[idx];
}

function parseHeroActionInput(heroAction, potBb, stackBb, pendingBetBb) {
  const rawLabel = typeof heroAction === 'object' && heroAction !== null
    ? String(heroAction.label || heroAction.id || heroAction.action || 'Check')
    : String(heroAction || 'Check');
  const explicitAmount = typeof heroAction === 'object' && heroAction !== null
    && heroAction.amountBb !== null && heroAction.amountBb !== undefined && heroAction.amountBb !== ''
    && Number.isFinite(Number(heroAction.amountBb))
    ? Math.max(0, Number(heroAction.amountBb))
    : null;
  const lower = rawLabel.trim().toLowerCase();

  if (lower === 'f' || lower.includes('fold')) {
    return { kind: 'fold', label: 'Fold', wagerBb: 0 };
  }
  if (lower === 'a' || lower.includes('all') || lower.includes('shove') || lower.includes('jam')) {
    return { kind: 'raise', label: 'All-In', wagerBb: roundTo(stackBb, 2) };
  }
  if (lower.includes('raise') || /^r\d+/.test(lower)) {
    const base = pendingBetBb > 0 ? Math.max(pendingBetBb * 2.6, pendingBetBb + 2) : potBb * 0.75;
    const wager = explicitAmount !== null ? explicitAmount : Math.min(stackBb, Math.max(2, base));
    return { kind: 'raise', label: 'Raise', wagerBb: roundTo(Math.min(stackBb, wager), 2) };
  }
  if (lower.includes('bet') || /^b\d+/.test(lower)) {
    const pctMatch = lower.match(/(?:bet[_\s-]*|b)(\d+)|(\d+)\s*%/);
    const pctDigits = pctMatch ? (pctMatch[1] || pctMatch[2]) : null;
    const pct = pctDigits ? Number(pctDigits) / 100 : 0.5;
    const wager = explicitAmount !== null ? explicitAmount : Math.min(stackBb, Math.max(1, potBb * pct));
    const label = pctDigits ? `Bet ${pctDigits}%` : 'Bet 50%';
    return { kind: 'bet', label, wagerBb: roundTo(Math.min(stackBb, wager), 2) };
  }
  if (lower === 'c' || lower.includes('call')) {
    const wager = explicitAmount !== null ? explicitAmount : Math.min(stackBb, pendingBetBb);
    return { kind: 'call', label: 'Call', wagerBb: roundTo(Math.min(stackBb, wager), 2) };
  }
  return { kind: 'check', label: 'Check', wagerBb: 0 };
}

function computeBotMix(street, boardCards, heroActionKind, stackAfterHero) {
  const bRanks = boardCards.map((c) => rankIdxAsc(c[0]));
  const bSuits = boardCards.map((c) => c[1]);
  const isPaired = new Set(bRanks).size < bRanks.length;
  const maxSuit = Math.max(...SUITS.map((s) => bSuits.filter((bs) => bs === s).length), 0);
  const isWet = maxSuit >= 3 || (bRanks.length >= 2 && (Math.max(...bRanks) - Math.min(...bRanks) <= 4));

  if (heroActionKind === 'check') {
    if (stackAfterHero <= 0.5) {
      return [{ action: 'Check', frequencyPct: 100 }];
    }
    const betSmall = isPaired ? 38 : (isWet ? 24 : 32);
    const betBig = street === 'river' ? 34 : (isWet ? 30 : 22);
    const checkFreq = Math.max(15, 100 - betSmall - betBig);
    return [
      { action: 'Check', frequencyPct: checkFreq },
      { action: 'Bet 33%', frequencyPct: betSmall },
      { action: 'Bet 75%', frequencyPct: betBig },
    ];
  }

  if (heroActionKind === 'bet') {
    if (stackAfterHero <= 0.5) {
      return [
        { action: 'Call', frequencyPct: 62 },
        { action: 'Fold', frequencyPct: 38 },
      ];
    }
    const raiseFreq = street === 'flop' ? (isWet ? 18 : 13) : (street === 'turn' ? 14 : 11);
    const callFreq = street === 'river' ? 46 : 54;
    const foldFreq = 100 - raiseFreq - callFreq;
    return [
      { action: 'Call', frequencyPct: callFreq },
      { action: 'Fold', frequencyPct: foldFreq },
      { action: 'Raise', frequencyPct: raiseFreq },
    ];
  }

  if (heroActionKind === 'raise') {
    if (stackAfterHero <= 0.5) {
      return [
        { action: 'Call', frequencyPct: 52 },
        { action: 'Fold', frequencyPct: 48 },
      ];
    }
    return [
      { action: 'Call', frequencyPct: 48 },
      { action: 'Fold', frequencyPct: 40 },
      { action: 'Raise', frequencyPct: 12 },
    ];
  }

  // Hero called a bot bet -> street closes, bot takes no extra action
  return [{ action: 'Deal Next Street', frequencyPct: 100 }];
}

function estimateHeroStreetEvDelta(heroCards, boardCards, heroActionKind, street) {
  const handClass = cardsToHandClass(heroCards);
  const strength = handClass ? estimateHandBoardEquity(handClass, boardCards, 'ip') : 50;

  let recommended = 'Check';
  if (strength >= 76) recommended = street === 'river' ? 'Bet 75%' : 'Bet 75%';
  else if (strength >= 58) recommended = 'Bet 33%';
  else if (strength >= 36) recommended = 'Check';
  else recommended = street === 'flop' ? 'Bet 33%' : 'Check';

  let delta = 0;
  if (heroActionKind === 'fold') {
    delta = strength >= 60 ? -0.85 : (strength >= 40 ? -0.25 : 0);
  } else if (heroActionKind === 'check' && strength >= 80) {
    delta = -0.22;
  } else if ((heroActionKind === 'bet' || heroActionKind === 'raise') && strength < 30 && street === 'river') {
    delta = -0.34;
  } else if (heroActionKind === 'call' && strength < 32) {
    delta = -0.48;
  }

  return {
    heroStreetEvDeltaBb: roundTo(delta, 2),
    gtoRecommendedHeroAction: recommended,
  };
}

/**
 * Deterministic seeded PioSOLVER mixed-strategy opponent engine for
 * Flop -> Turn -> River "Play vs. PioSOLVER" simulation.
 * Deals collision-free Turn/River cards, updates pot & effective stack,
 * estimates street EV delta vs. GTO, and tracks showdown/fold completion.
 *
 * @param {object} params
 * @param {'flop'|'turn'|'river'} [params.street='flop']
 * @param {string[]|string} [params.boardCards]
 * @param {number} [params.potBb=6.5]
 * @param {number} [params.stackBb=94]
 * @param {string[]|string} [params.heroCards]
 * @param {string|object} [params.heroAction='Check']
 * @param {Array<object>} [params.history]
 * @param {number|string} [params.seed=1]
 * @returns {object}
 */
export function buildMultiStreetBotAction({
  street = 'flop',
  boardCards = [],
  potBb = 6.5,
  stackBb = 94,
  heroCards = [],
  heroAction = 'Check',
  history = [],
  seed = 1,
} = {}) {
  const normStreet = ['flop', 'turn', 'river'].includes(String(street || '').toLowerCase())
    ? String(street).toLowerCase()
    : 'flop';
  const normHeroCards = normalizeCards(heroCards);
  let updatedBoardCards = normalizeCards(boardCards);
  const safePot = Math.max(1, Number.isFinite(Number(potBb)) ? Number(potBb) : 6.5);
  const safeStack = Math.max(0, Number.isFinite(Number(stackBb)) ? Number(stackBb) : 94);
  const priorHistory = Array.isArray(history) ? [...history] : [];

  const lastEvent = priorHistory[priorHistory.length - 1];
  const sameStreetPending = Boolean(lastEvent && lastEvent.street === normStreet && lastEvent.awaitingHeroResponse);

  let heroStreetCommittedStart = 0;
  let botStreetCommittedStart = 0;
  if (sameStreetPending) {
    if (Number.isFinite(Number(lastEvent.heroStreetCommittedBb)) && Number.isFinite(Number(lastEvent.botStreetCommittedBb))) {
      heroStreetCommittedStart = Math.max(0, Number(lastEvent.heroStreetCommittedBb));
      botStreetCommittedStart = Math.max(0, Number(lastEvent.botStreetCommittedBb));
    } else {
      for (const ev of priorHistory) {
        if (ev && ev.street === normStreet) {
          heroStreetCommittedStart += Math.max(0, Number(ev.heroWagerBb || 0));
          botStreetCommittedStart += Math.max(0, Number(ev.botWagerBb || 0));
        }
      }
    }
  }
  const pendingBotBet = sameStreetPending
    ? roundTo(Math.max(0, botStreetCommittedStart - heroStreetCommittedStart), 2)
    : 0;

  let heroStackStart = safeStack;
  let botStackStart = safeStack;
  if (sameStreetPending) {
    if (Number.isFinite(Number(lastEvent.heroStackBb)) && Number.isFinite(Number(lastEvent.botStackBb))) {
      heroStackStart = Math.max(0, Number(lastEvent.heroStackBb));
      botStackStart = Math.max(0, Number(lastEvent.botStackBb));
    } else {
      // Caller passed effective stack min(heroStack, botStack) after bot committed pendingBotBet more than hero
      heroStackStart = roundTo(safeStack + pendingBotBet, 2);
      botStackStart = safeStack;
    }
  }

  const seedHash = hashSeed(`${seed}|${normStreet}|${updatedBoardCards.join('')}|${normHeroCards.join('')}|${priorHistory.length}|${typeof heroAction === 'string' ? heroAction : heroAction?.label}`);
  const rng = mulberry32(seedHash);

  // Ensure flop has 3 cards if empty
  while (updatedBoardCards.length < 3) {
    const c = dealCollisionFreeCard([...normHeroCards, ...updatedBoardCards], rng);
    if (!c) break;
    updatedBoardCards.push(c);
  }

  const parsedHero = parseHeroActionInput(heroAction, safePot, heroStackStart, pendingBotBet);

  // Reject illegal Check when facing an active bot bet
  if (parsedHero.kind === 'check' && pendingBotBet > 0) {
    return {
      error: 'Cannot check facing an active bet',
      legalActions: ['call', 'raise', 'fold'],
      street: normStreet,
      nextStreet: normStreet,
      boardCards: updatedBoardCards,
      dealtCard: null,
      dealtCards: [],
      potBb: roundTo(safePot, 2),
      stackBb: roundTo(Math.min(heroStackStart, botStackStart), 2),
      heroStackBb: roundTo(heroStackStart, 2),
      botStackBb: roundTo(botStackStart, 2),
      heroStreetCommittedBb: roundTo(heroStreetCommittedStart, 2),
      botStreetCommittedBb: roundTo(botStreetCommittedStart, 2),
      awaitingHeroResponse: true,
      isHandComplete: false,
      history: priorHistory,
    };
  }

  const { heroStreetEvDeltaBb, gtoRecommendedHeroAction } = estimateHeroStreetEvDelta(
    normHeroCards,
    updatedBoardCards,
    parsedHero.kind,
    normStreet,
  );

  // Immediate hero fold
  if (parsedHero.kind === 'fold') {
    const effectiveStackFold = roundTo(Math.min(heroStackStart, botStackStart), 2);
    const entry = {
      street: normStreet,
      heroAction: parsedHero.label,
      heroWagerBb: 0,
      botAction: 'Collect Pot',
      botWagerBb: 0,
      dealtCard: null,
      dealtCards: [],
      potBb: roundTo(safePot, 2),
      stackBb: effectiveStackFold,
      heroStackBb: roundTo(heroStackStart, 2),
      botStackBb: roundTo(botStackStart, 2),
      heroStreetCommittedBb: roundTo(heroStreetCommittedStart, 2),
      botStreetCommittedBb: roundTo(botStreetCommittedStart, 2),
      awaitingHeroResponse: false,
    };
    return {
      street: normStreet,
      nextStreet: 'complete',
      boardCards: updatedBoardCards,
      dealtCard: null,
      dealtCards: [],
      potBb: roundTo(safePot, 2),
      stackBb: effectiveStackFold,
      heroStackBb: roundTo(heroStackStart, 2),
      botStackBb: roundTo(botStackStart, 2),
      heroStreetCommittedBb: roundTo(heroStreetCommittedStart, 2),
      botStreetCommittedBb: roundTo(botStreetCommittedStart, 2),
      heroAction: parsedHero.label,
      heroWagerBb: 0,
      botAction: 'Collect Pot',
      botWagerBb: 0,
      botStrategyMix: [{ action: 'Collect Pot', frequencyPct: 100 }],
      rollPct: 0,
      heroStreetEvDeltaBb,
      gtoRecommendedHeroAction,
      isHandComplete: true,
      terminalReason: 'hero_fold',
      awaitingHeroResponse: false,
      history: [...priorHistory, entry],
      summary: sanitizeUiText(`Hero Folded On ${toTitleCaseLabel(normStreet)}. PioSOLVER Bot Collects ${roundTo(safePot, 2)} BB Pot.`),
    };
  }

  const heroWagerBb = roundTo(Math.min(heroStackStart, parsedHero.wagerBb), 2);
  const potAfterHero = roundTo(safePot + heroWagerBb, 2);
  const heroStackAfter = roundTo(Math.max(0, heroStackStart - heroWagerBb), 2);
  const heroStreetCommittedAfter = roundTo(heroStreetCommittedStart + heroWagerBb, 2);
  const botToCall = roundTo(Math.max(0, heroStreetCommittedAfter - botStreetCommittedStart), 2);
  const effectiveAfterHeroCall = roundTo(Math.min(heroStackAfter, Math.max(0, botStackStart - botToCall)), 2);
  const botStrategyMix = computeBotMix(normStreet, updatedBoardCards, parsedHero.kind, effectiveAfterHeroCall);

  const rollPct = roundTo(rng() * 100, 1);
  let botAction = botStrategyMix[0].action;
  let cursor = 0;
  for (const item of botStrategyMix) {
    cursor += item.frequencyPct;
    if (rollPct <= cursor) {
      botAction = item.action;
      break;
    }
  }

  let botWagerBb = 0;
  let updatedPotBb = potAfterHero;
  let botStackAfter = botStackStart;
  let botStreetCommittedAfter = botStreetCommittedStart;
  let streetCloses = false;
  let isHandComplete = false;
  let terminalReason = null;
  let awaitingHeroResponse = false;

  if (parsedHero.kind === 'call') {
    botAction = 'Action Closed';
    streetCloses = true;
  } else if (botAction === 'Fold') {
    isHandComplete = true;
    terminalReason = 'bot_fold';
  } else if (botAction === 'Check') {
    streetCloses = true;
  } else if (botAction === 'Call') {
    botWagerBb = roundTo(Math.min(botStackStart, botToCall), 2);
    updatedPotBb = roundTo(potAfterHero + botWagerBb, 2);
    botStackAfter = roundTo(Math.max(0, botStackStart - botWagerBb), 2);
    botStreetCommittedAfter = roundTo(botStreetCommittedStart + botWagerBb, 2);
    streetCloses = true;
  } else if (botAction === 'Bet 33%' || botAction === 'Bet 75%') {
    const frac = botAction === 'Bet 33%' ? 0.33 : 0.75;
    botWagerBb = roundTo(Math.min(botStackStart, heroStackAfter, Math.max(1, potAfterHero * frac)), 2);
    updatedPotBb = roundTo(potAfterHero + botWagerBb, 2);
    botStackAfter = roundTo(Math.max(0, botStackStart - botWagerBb), 2);
    botStreetCommittedAfter = roundTo(botStreetCommittedStart + botWagerBb, 2);
    awaitingHeroResponse = true;
  } else if (botAction === 'Raise') {
    const targetTotalCommit = Math.max(heroStreetCommittedAfter * 2.4, heroStreetCommittedAfter + potAfterHero * 0.65);
    const maxBotCommit = Math.min(botStackStart + botStreetCommittedStart, heroStackAfter + heroStreetCommittedAfter);
    const desiredIncrement = Math.max(botToCall + 1, Math.min(maxBotCommit, targetTotalCommit) - botStreetCommittedStart);
    botWagerBb = roundTo(Math.min(botStackStart, desiredIncrement), 2);
    updatedPotBb = roundTo(potAfterHero + botWagerBb, 2);
    botStackAfter = roundTo(Math.max(0, botStackStart - botWagerBb), 2);
    botStreetCommittedAfter = roundTo(botStreetCommittedStart + botWagerBb, 2);
    awaitingHeroResponse = true;
  }

  const updatedStackBb = roundTo(Math.min(heroStackAfter, botStackAfter), 2);
  let nextStreet = normStreet;
  let dealtCard = null;
  const dealtCards = [];

  // All-in runout to showdown when stacks are committed and street closes
  if (!isHandComplete && streetCloses && updatedStackBb <= 0.01 && updatedBoardCards.length < 5) {
    while (updatedBoardCards.length < 5) {
      const nextCard = dealCollisionFreeCard([...normHeroCards, ...updatedBoardCards], rng);
      if (!nextCard) break;
      dealtCard = nextCard;
      dealtCards.push(nextCard);
      updatedBoardCards = [...updatedBoardCards, nextCard];
    }
    nextStreet = 'showdown';
    isHandComplete = true;
    terminalReason = 'showdown';
  } else if (!isHandComplete && streetCloses) {
    if (normStreet === 'flop') {
      dealtCard = dealCollisionFreeCard([...normHeroCards, ...updatedBoardCards], rng);
      if (dealtCard) {
        dealtCards.push(dealtCard);
        updatedBoardCards = [...updatedBoardCards, dealtCard];
      }
      nextStreet = 'turn';
    } else if (normStreet === 'turn') {
      dealtCard = dealCollisionFreeCard([...normHeroCards, ...updatedBoardCards], rng);
      if (dealtCard) {
        dealtCards.push(dealtCard);
        updatedBoardCards = [...updatedBoardCards, dealtCard];
      }
      nextStreet = 'river';
    } else {
      nextStreet = 'showdown';
      isHandComplete = true;
      terminalReason = 'showdown';
    }
  } else if (isHandComplete) {
    nextStreet = 'complete';
  }

  const historyEntry = {
    street: normStreet,
    heroAction: parsedHero.label,
    heroWagerBb,
    botAction,
    botWagerBb,
    dealtCard,
    dealtCards,
    potBb: updatedPotBb,
    stackBb: updatedStackBb,
    heroStackBb: heroStackAfter,
    botStackBb: botStackAfter,
    heroStreetCommittedBb: streetCloses ? 0 : heroStreetCommittedAfter,
    botStreetCommittedBb: streetCloses ? 0 : botStreetCommittedAfter,
    awaitingHeroResponse,
  };

  let summary = '';
  if (terminalReason === 'bot_fold') {
    summary = `PioSOLVER Bot Folded To ${parsedHero.label}. Hero Wins ${updatedPotBb} BB Pot.`;
  } else if (terminalReason === 'showdown') {
    summary = `River Action Complete (${parsedHero.label} / ${botAction}). Proceeding To Showdown For ${updatedPotBb} BB.`;
  } else if (awaitingHeroResponse) {
    summary = `PioSOLVER Bot Responded With ${botAction} (${botWagerBb} BB). Action Is Back On Hero.`;
  } else {
    summary = `Street Closed (${parsedHero.label} / ${botAction}). Dealt ${dealtCard || 'Next Card'} For ${toTitleCaseLabel(nextStreet)} (${updatedPotBb} BB Pot).`;
  }

  return {
    street: normStreet,
    nextStreet,
    boardCards: updatedBoardCards,
    dealtCard,
    dealtCards,
    potBb: updatedPotBb,
    stackBb: updatedStackBb,
    heroStackBb: heroStackAfter,
    botStackBb: botStackAfter,
    heroStreetCommittedBb: streetCloses ? 0 : heroStreetCommittedAfter,
    botStreetCommittedBb: streetCloses ? 0 : botStreetCommittedAfter,
    heroAction: parsedHero.label,
    heroWagerBb,
    botAction,
    botWagerBb,
    botStrategyMix,
    rollPct,
    heroStreetEvDeltaBb,
    gtoRecommendedHeroAction,
    isHandComplete,
    terminalReason,
    awaitingHeroResponse,
    history: [...priorHistory, historyEntry],
    summary: sanitizeUiText(summary),
  };
}
