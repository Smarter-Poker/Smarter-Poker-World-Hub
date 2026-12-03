/**
 * ZERO-TO-HERO POKER ACADEMY - PURE FELT LAB ENGINE
 * ===========================================================================
 * Pure, deterministic, SSR-safe poker math, Pot-Limit Omaha rule engine,
 * legal casino raise calculator, and spoken casino dealer call formatter.
 *
 * Zero React dependencies; safe to import in UI components and Node tests.
 * ===========================================================================
 */

import { evaluateFiveCards, normalizeCardCode } from './showdownEvaluator.js';

const POSTFLOP_SEAT_ORDER = Object.freeze([
  'SB',
  'BB',
  'UTG',
  'UTG+1',
  'UTG+2',
  'LJ',
  'MP',
  'HJ',
  'CO',
  'BTN',
]);

const RANK_SPOKEN_NAMES = Object.freeze({
  A: 'Ace',
  K: 'King',
  Q: 'Queen',
  J: 'Jack',
  T: 'Ten',
  '10': 'Ten',
  '9': 'Nine',
  '8': 'Eight',
  '7': 'Seven',
  '6': 'Six',
  '5': 'Five',
  '4': 'Four',
  '3': 'Three',
  '2': 'Two',
});

const SUIT_SPOKEN_NAMES = Object.freeze({
  s: 'Spades',
  '♠': 'Spades',
  h: 'Hearts',
  '♥': 'Hearts',
  d: 'Diamonds',
  '♦': 'Diamonds',
  c: 'Clubs',
  '♣': 'Clubs',
});

function roundTo(value, decimals = 1) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(num * factor) / factor;
}

function normalizeSeat(pos) {
  return String(pos || '').trim().toUpperCase();
}

function seatPostflopRank(pos) {
  const normalized = normalizeSeat(pos);
  const idx = POSTFLOP_SEAT_ORDER.indexOf(normalized);
  return idx >= 0 ? idx : -1;
}

function normalizeCardInput(card) {
  if (!card) return null;
  if (typeof card === 'string') return normalizeCardCode(card);
  if (typeof card === 'object' && card.rank && card.suit) {
    return normalizeCardCode(`${card.rank}${card.suit}`);
  }
  return null;
}

function formatSpokenCard(card) {
  const code = normalizeCardInput(card);
  if (!code) return null;
  const rankName = RANK_SPOKEN_NAMES[code[0]] || code[0];
  const suitName = SUIT_SPOKEN_NAMES[code[1]] || code[1];
  return `${rankName} Of ${suitName}`;
}

/**
 * Compute Live Math HUD metrics for the Felt Lab table overlay.
 *
 * Returns pot odds %, effective SPR, postflop positional advantage,
 * draw equity % (Rule of 4/2 adjusted for PLO unseen cards), and a
 * concise plain-English action recommendation label.
 */
export function computeLiveMathHud({
  pot = 0,
  toCall = 0,
  heroStack = 0,
  villainStack = 0,
  heroPos = 'BTN',
  villainPos = 'BB',
  outs = 0,
  street = 'flop',
  isPlo = false,
} = {}) {
  const safePot = Math.max(0, Number(pot) || 0);
  const safeToCall = Math.max(0, Number(toCall) || 0);
  const hStack = Math.max(0, Number(heroStack) || 0);
  const vStack = Number.isFinite(Number(villainStack)) && Number(villainStack) > 0
    ? Number(villainStack)
    : hStack;
  const effectiveStack = Math.min(hStack, vStack);

  const finalPot = safePot + safeToCall;
  const potOddsPct =
    safeToCall > 0 && finalPot > 0 ? roundTo((safeToCall / finalPot) * 100, 1) : 0;
  const spr = safePot > 0 ? roundTo(effectiveStack / safePot, 1) : 0;

  const heroIdx = seatPostflopRank(heroPos);
  const villainIdx = seatPostflopRank(villainPos);
  const isInPosition =
    heroIdx >= 0 && villainIdx >= 0
      ? heroIdx > villainIdx
      : normalizeSeat(heroPos) === 'BTN' || normalizeSeat(heroPos) === 'CO';

  const cleanStreet = String(street || 'flop').trim().toLowerCase();
  const cleanOuts = Math.max(0, Math.min(isPlo ? 28 : 22, Math.floor(Number(outs) || 0)));
  let drawEquityPct = 0;
  if (cleanOuts > 0 && cleanStreet === 'flop') {
    const unseen = isPlo ? 45 : 47;
    const missFlopToTurn = Math.max(0, unseen - cleanOuts) / unseen;
    const missTurnToRiver = Math.max(0, unseen - 1 - cleanOuts) / (unseen - 1);
    drawEquityPct = roundTo((1 - missFlopToTurn * missTurnToRiver) * 100, 1);
  } else if (cleanOuts > 0 && cleanStreet === 'turn') {
    const unseen = isPlo ? 44 : 46;
    drawEquityPct = roundTo((cleanOuts / unseen) * 100, 1);
  }

  let recommendedLabel = 'Check Or Bet For Value';
  if (safeToCall > 0) {
    if (cleanOuts > 0 && drawEquityPct >= potOddsPct) {
      recommendedLabel = isInPosition
        ? 'Profitable Call Or Semi-Bluff In Position'
        : 'Profitable Call On Direct Pot Odds';
    } else if (cleanOuts > 0 && drawEquityPct < potOddsPct) {
      recommendedLabel =
        spr >= 6
          ? 'Thin Direct Odds - Need Strong Implied Odds Or Fold'
          : 'Fold - Price Exceeds Draw Equity';
    } else if (potOddsPct <= 25) {
      recommendedLabel = 'Favorable Price - Defend Medium Strength Or Better';
    } else if (spr > 0 && spr <= 3) {
      recommendedLabel = 'Low SPR Commitment Zone - Top Pair Or Better Continues';
    } else {
      recommendedLabel = 'Large Bet Facing - Continue With Strong Value Or Draws';
    }
  } else if (spr > 0 && spr <= 3.5) {
    recommendedLabel = isInPosition
      ? 'Low SPR In Position - Value Bet For Stacks'
      : 'Low SPR Out Of Position - Protect Strong Pairs';
  } else if (isInPosition) {
    recommendedLabel = 'In Position Advantage - Control Pot Or Value Bet';
  } else {
    recommendedLabel = 'Out Of Position - Check Most Medium Hands';
  }

  return {
    potOddsPct,
    spr,
    isInPosition,
    drawEquityPct,
    recommendedLabel,
  };
}

/**
 * Compute exact casino minimum legal raise under official TDA / house rules.
 * Formula: currentBet + Math.max(bigBlind, currentBet - previousBet).
 */
export function computeMinLegalRaise({
  previousBet = 0,
  currentBet = 0,
  bigBlind = 2,
} = {}) {
  const prev = Math.max(0, Number(previousBet) || 0);
  const curr = Math.max(0, Number(currentBet) || 0);
  const bb = Math.max(1, Number(bigBlind) || 2);
  const lastIncrement = Math.max(0, curr - prev);
  const minIncrement = Math.max(bb, lastIncrement);
  const minRaiseTo = curr + minIncrement;

  const explanation =
    curr <= 0
      ? `Unopened Action: Minimum Legal Opening Bet Is ${bb} (One Big Blind).`
      : `Previous Bet Increased By ${lastIncrement} (From ${prev} To ${curr}). Minimum Legal Raise Increment Is ${minIncrement}, Making The Minimum Raise To ${minRaiseTo}.`;

  return {
    minRaiseTo,
    minIncrement,
    currentBet: curr,
    previousBet: prev,
    bigBlind: bb,
    explanation,
  };
}

/**
 * Compute exact Pot-Limit Omaha maximum legal raise and half/three-quarter helpers.
 * Formula: pot + 3 * facingBet total raise when facing a bet, or pot when unopened.
 */
export function computePloPotLimitMax({ pot = 0, facingBet = 0 } = {}) {
  const safePot = Math.max(0, Number(pot) || 0);
  const safeFacing = Math.max(0, Number(facingBet) || 0);
  const isFacingBet = safeFacing > 0;

  const maxRaiseTo = isFacingBet ? safePot + 3 * safeFacing : safePot;
  const potAfterCall = isFacingBet ? safePot + 2 * safeFacing : safePot;
  const halfPotRaiseTo = isFacingBet
    ? roundTo(safeFacing + potAfterCall * 0.5, 2)
    : roundTo(safePot * 0.5, 2);
  const threeQuarterPotRaiseTo = isFacingBet
    ? roundTo(safeFacing + potAfterCall * 0.75, 2)
    : roundTo(safePot * 0.75, 2);

  const explanation = isFacingBet
    ? `Pot-Limit Formula: ${safePot} Pot + (3 x ${safeFacing} Bet) = ${maxRaiseTo} Max Raise Total.`
    : `Unopened Pot-Limit Action: Maximum Legal Bet Equals Current Pot (${safePot}).`;

  return {
    maxRaiseTo,
    potAfterCall,
    halfPotRaiseTo,
    threeQuarterPotRaiseTo,
    explanation,
  };
}

function evaluateBestUnconstrainedFromPool(cards) {
  let best = null;
  const n = cards.length;
  for (let a = 0; a < n - 4; a += 1) {
    for (let b = a + 1; b < n - 3; b += 1) {
      for (let c = b + 1; c < n - 2; c += 1) {
        for (let d = c + 1; d < n - 1; d += 1) {
          for (let e = d + 1; e < n; e += 1) {
            const ev = evaluateFiveCards([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || ev.score > best.score) {
              best = ev;
            }
          }
        }
      }
    }
  }
  return best;
}

/**
 * Evaluate the mandatory Pot-Limit Omaha "Exactly 2 From Hand + 3 From Board" rule.
 *
 * Tests all 60 legal 2+3 combinations across 4 hole cards and 5 board cards,
 * returning the legal best hand, exact indices used, and a plain-English
 * explanation that highlights illegal 1-card flushes or 3-card board trips when present.
 */
export function evaluatePloExactlyTwoRule(heroCards4, boardCards5) {
  const heroNorm = Array.isArray(heroCards4)
    ? heroCards4.map(normalizeCardInput).filter(Boolean)
    : [];
  const boardNorm = Array.isArray(boardCards5)
    ? boardCards5.map(normalizeCardInput).filter(Boolean)
    : [];

  if (heroNorm.length !== 4 || boardNorm.length !== 5) {
    return {
      error: 'PLO Evaluation Requires Exactly 4 Hole Cards And 5 Board Cards.',
      usedHeroIndices: [],
      usedBoardIndices: [],
      handName: 'Invalid Input',
      explanation: 'Provide 4 Unique Hero Hole Cards And 5 Unique Board Cards.',
    };
  }

  const combined = [...heroNorm, ...boardNorm];
  if (new Set(combined).size !== 9) {
    return {
      error: 'Duplicate Card Detected Across Hero Hand And Community Board.',
      usedHeroIndices: [],
      usedBoardIndices: [],
      handName: 'Duplicate Card',
      explanation: 'Every Card In A PLO Hand Must Be Unique.',
    };
  }

  let bestLegal = null;
  let usedHeroIndices = [0, 1];
  let usedBoardIndices = [0, 1, 2];

  for (let h1 = 0; h1 < 3; h1 += 1) {
    for (let h2 = h1 + 1; h2 < 4; h2 += 1) {
      for (let b1 = 0; b1 < 3; b1 += 1) {
        for (let b2 = b1 + 1; b2 < 4; b2 += 1) {
          for (let b3 = b2 + 1; b3 < 5; b3 += 1) {
            const five = [
              heroNorm[h1],
              heroNorm[h2],
              boardNorm[b1],
              boardNorm[b2],
              boardNorm[b3],
            ];
            const ev = evaluateFiveCards(five);
            if (!bestLegal || ev.score > bestLegal.score) {
              bestLegal = ev;
              usedHeroIndices = [h1, h2];
              usedBoardIndices = [b1, b2, b3];
            }
          }
        }
      }
    }
  }

  const unconstrained = evaluateBestUnconstrainedFromPool(combined);
  const heroUsedCodes = usedHeroIndices.map((idx) => heroNorm[idx]).join(' ');
  const boardUsedCodes = usedBoardIndices.map((idx) => boardNorm[idx]).join(' ');

  let explanation = `Legal PLO Hand Is ${bestLegal.description}, Built From Exactly 2 Hole Cards (${heroUsedCodes}) Plus 3 Board Cards (${boardUsedCodes}).`;
  if (unconstrained && unconstrained.score > bestLegal.score) {
    explanation = `PLO Trap Detected! Hold'Em Rules Would Make ${unconstrained.categoryName} (${unconstrained.description}), But PLO Strictly Forces Exactly 2 Hole Cards Plus 3 Board Cards. Your Legal Best Hand Is Only ${bestLegal.categoryName} (${bestLegal.description}) Using ${heroUsedCodes} With ${boardUsedCodes}.`;
  }

  return {
    usedHeroIndices,
    usedBoardIndices,
    handName: bestLegal.categoryName,
    description: bestLegal.description,
    bestFive: bestLegal.bestFive,
    legalCategory: bestLegal.category,
    unconstrainedHandName: unconstrained ? unconstrained.categoryName : bestLegal.categoryName,
    isPloTrap: Boolean(unconstrained && unconstrained.score > bestLegal.score),
    explanation,
  };
}

/**
 * Format crisp spoken casino dealer announcements for action callouts and board deals.
 */
export function formatDealerSpokenCall({
  actor = '',
  action = '',
  amount = null,
  street = '',
  boardCards = [],
} = {}) {
  const cleanStreet = String(street || '').trim();
  const cardsList = Array.isArray(boardCards)
    ? boardCards.map(formatSpokenCard).filter(Boolean)
    : [];

  if (cleanStreet && cardsList.length > 0 && !action) {
    const streetTitle =
      cleanStreet.charAt(0).toUpperCase() + cleanStreet.slice(1).toLowerCase();
    return `${streetTitle}: ${cardsList.join(', ')}`;
  }

  const cleanAction = String(action || '').trim().toLowerCase();
  const numAmount = amount !== null && amount !== undefined && Number.isFinite(Number(amount))
    ? Number(amount)
    : null;
  const dollarPhrase =
    numAmount !== null
      ? `${numAmount} ${numAmount === 1 ? 'Dollar' : 'Dollars'}`
      : '';

  let actionPhrase = '';
  if (cleanAction === 'fold') {
    actionPhrase = 'Fold';
  } else if (cleanAction === 'check') {
    actionPhrase = 'Check';
  } else if (cleanAction === 'call') {
    actionPhrase = dollarPhrase ? `Call ${dollarPhrase}` : 'Call';
  } else if (cleanAction === 'bet') {
    actionPhrase = dollarPhrase ? `Bet ${dollarPhrase}` : 'Bet';
  } else if (cleanAction === 'raise' || cleanAction === 'raise_to' || cleanAction === '3bet') {
    actionPhrase = dollarPhrase ? `Raise To ${dollarPhrase}` : 'Raise';
  } else if (cleanAction === 'all-in' || cleanAction === 'all_in' || cleanAction === 'shove' || cleanAction === 'jam') {
    actionPhrase = dollarPhrase ? `All-In For ${dollarPhrase}` : 'All-In';
  } else if (cleanAction) {
    const titled = cleanAction
      .split(/[\s_-]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    actionPhrase = dollarPhrase ? `${titled} ${dollarPhrase}` : titled;
  }

  const cleanActor = String(actor || '').trim();
  if (cleanActor && actionPhrase) {
    return `${cleanActor}: ${actionPhrase}`;
  }
  if (actionPhrase) return actionPhrase;
  if (cardsList.length > 0) return cardsList.join(', ');
  return '';
}
