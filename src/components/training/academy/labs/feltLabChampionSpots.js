/**
 * FELT LAB CHAMPION RUN (pure data and pure functions, no React)
 * ===========================================================================
 * A Champion Run is the graded form of Felt Lab Tier 5. The server picks the
 * spots from a seed, sends each spot without its answer, and grades the
 * learner's actions by rebuilding the same spots from the same seed. Nothing
 * the browser sends is trusted except which action it chose for each spot.
 *
 * Spots come from the existing Felt Lab hands: five of the ten Guided Hands
 * (the hands Tier 5 plays) and two hands from each of the five practice packs,
 * one decision point (street) per hand. The pass mark is the Tier 5 bar,
 * 80%, over fifteen spots with no coaching between them: 12 of 15.
 * ===========================================================================
 */

import { AI_PERSONAS, CURATED_HANDS } from './feltLabHands.js';
import { PRACTICE_PACK_IDS, getPracticePack, getPracticePackHands } from './feltLabPracticePacks.js';

export const FELT_CHAMPION_RUN = Object.freeze({
  labId: 'felt-lab-champion',
  mode: 'champion_graded',
  tier: 5,
  spotCount: 15,
  passCorrect: 12,
  curatedSpots: 5,
  spotsPerPack: 2,
  dailyAttempts: 3,
  expiryMinutes: 30,
  // Bump when the spot pool or selection changes: a run issued against an
  // older pool is refused rather than graded against different spots.
  poolVersion: 'felt-champion-pool-2026-12-09-v1',
});

const STREETS = ['preflop', 'flop', 'turn', 'river'];
const BOARD_SHOWN = { preflop: 0, flop: 3, turn: 4, river: 5 };
const STREET_LABEL = { preflop: 'Before The Flop', flop: 'Flop', turn: 'Turn', river: 'River' };
const ACTION_LABEL = { fold: 'Fold', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise' };

function hashSeed(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRandom(seed) {
  let a = hashSeed(`${FELT_CHAMPION_RUN.poolVersion}:${seed}`);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(items, rand) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function validChampionSeed(seed) {
  return typeof seed === 'string' && /^[a-f0-9]{16,64}$/.test(seed);
}

/** The legal actions offered at a spot, in table order. */
export function championSpotActions(streetCfg) {
  if (streetCfg.pushOrFold) return streetCfg.facingAllIn ? ['fold', 'call'] : ['fold', 'raise'];
  return Number(streetCfg.facingBet) > 0 ? ['fold', 'call', 'raise'] : ['check', 'bet'];
}

function gradableStreets(hand) {
  return STREETS.filter((street) => {
    const cfg = hand.streets?.[street];
    if (!cfg || !Array.isArray(cfg.goodActions) || cfg.goodActions.length === 0) return false;
    const legal = championSpotActions(cfg);
    return cfg.goodActions.some((action) => legal.includes(action));
  });
}

function pickHands(source, hands, count, rand) {
  return shuffled(hands.filter((hand) => gradableStreets(hand).length > 0), rand)
    .slice(0, count)
    .map((hand) => {
      const streets = gradableStreets(hand);
      const street = streets[Math.floor(rand() * streets.length)];
      return { key: `${source}:${hand.id}:${street}`, source, hand, street };
    });
}

/**
 * Every spot of a run, answers included. Server use only: the browser gets
 * publicChampionSpot() of each one.
 */
export function buildChampionRunSpots(seed) {
  if (!validChampionSeed(seed)) throw new Error('Invalid Champion Run seed');
  const rand = seededRandom(seed);
  const picked = pickHands('curated', CURATED_HANDS, FELT_CHAMPION_RUN.curatedSpots, rand);
  for (const packId of PRACTICE_PACK_IDS) {
    picked.push(...pickHands(packId, getPracticePackHands(packId), FELT_CHAMPION_RUN.spotsPerPack, rand));
  }
  return shuffled(picked, rand).slice(0, FELT_CHAMPION_RUN.spotCount);
}

export function championRunSpotKeys(seed) {
  return buildChampionRunSpots(seed).map((spot) => spot.key);
}

function cardCode(card) {
  return typeof card === 'string' ? card : `${card.rank}${card.suit}`;
}

/** What the learner sees: the table, the cards and the situation, never the answer. */
export function publicChampionSpot(spot, index) {
  const { hand, street, source } = spot;
  const cfg = hand.streets[street];
  const pack = source === 'curated' ? null : getPracticePack(source);
  const villain = AI_PERSONAS[hand.villainId] || AI_PERSONAS.sam;
  return {
    index,
    street,
    streetLabel: STREET_LABEL[street],
    variant: hand.variant === 'plo' ? 'plo' : 'nlh',
    table: pack ? pack.title : 'Six-Seat Practice Table',
    heroPos: hand.heroPos,
    villainName: villain.name,
    villainPos: hand.villainPos,
    heroCards: hand.hero.map(cardCode),
    board: hand.board.slice(0, BOARD_SHOWN[street]).map(cardCode),
    toCall: Math.max(0, Number(cfg.facingBet) || 0),
    bigBlind: hand.bigBlind || 2,
    situation: cfg.villainActionText,
    options: championSpotActions(cfg).map((action) => ({
      action,
      label: cfg.pushOrFold && action === 'raise'
        ? cfg.raiseSize === hand.startingStack ? 'Push All In' : 'Raise To Put The Blinds All In'
        : street === 'preflop' && action === 'bet' ? 'Raise' : ACTION_LABEL[action],
    })),
  };
}

export function publicChampionRun(seed) {
  return buildChampionRunSpots(seed).map(publicChampionSpot);
}

/**
 * Grade a run from its seed alone. `answers` is one action per spot, in spot
 * order. An action that is not offered at the spot, or a missing one, is a miss.
 */
export function gradeChampionRun(seed, answers) {
  const spots = buildChampionRunSpots(seed);
  const list = Array.isArray(answers) ? answers : [];
  const review = spots.map((spot, index) => {
    const cfg = spot.hand.streets[spot.street];
    const legal = championSpotActions(cfg);
    const raw = typeof list[index] === 'string' ? list[index].trim().toLowerCase() : '';
    const answer = legal.includes(raw) ? raw : null;
    const bestActions = cfg.goodActions.filter((action) => legal.includes(action));
    const correct = Boolean(answer && bestActions.includes(answer));
    return {
      index,
      answer,
      correct,
      bestActions,
      feedback: correct ? cfg.feedbackGood : cfg.feedbackBad,
    };
  });
  const correctCount = review.filter((row) => row.correct).length;
  const totalCount = spots.length;
  let bestStreak = 0;
  let streak = 0;
  for (const row of review) {
    streak = row.correct ? streak + 1 : 0;
    bestStreak = Math.max(bestStreak, streak);
  }
  return {
    correctCount,
    totalCount,
    accuracyPct: Math.round((100 * correctCount) / totalCount),
    bestStreak,
    passed: totalCount === FELT_CHAMPION_RUN.spotCount && correctCount >= FELT_CHAMPION_RUN.passCorrect,
    review,
  };
}
