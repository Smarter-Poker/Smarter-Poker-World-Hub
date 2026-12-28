/**
 * FELT LAB PRACTICE PACKS
 * ===========================================================================
 * Pure data and pure functions (no React). Five extra sets of scripted hands
 * for the beginner Felt Lab, played on the same shared table as Guided Hands:
 *   nine-max    9-Max Live Ring (nine seats, full-ring positions)
 *   multiway    Multiway And Straddle Pots (several opponents, limps, a straddle)
 *   plo         4-Card PLO (exactly two hole cards, pot-limit sizing)
 *   bubble      Tournament Bubble (short stacks, antes, push or fold)
 *   live-rules  Live Casino Rules And Etiquette (spoken raises, string bets, turns, showdown)
 *
 * Every amount is in chips. A hand keeps the Guided Hands shape (hero, villain,
 * board, streets) and adds a few optional fields:
 *   pack, variant ('nlh' | 'plo'), seats, bigBlind, startingStack, villainStack,
 *   blinds { sb, bb, ante, straddle: { seat, amount } }, stacks { seat: chips },
 *   tournament { playersLeft, paidPlaces },
 *   others [{ id, pos, cards, preflopBet, foldsOn }]  extra live opponents,
 *   result { winner }  who wins when every remaining hand is shown.
 * `others[].foldsOn` is the street by which that opponent has folded when it
 * is your turn. Leave it null when the opponent stays to the showdown.
 * Preflop streets add heroPosted, villainPosted, heroDead and opponentDead
 * (dead chips are antes: paid into the pot but not part of the bet to match).
 * ===========================================================================
 */

import { bySlotId } from '../../../../content/academy/lessonRegistry.mjs';

export const PACK_STREET_ORDER = ['preflop', 'flop', 'turn', 'river'];

const SIX_SEATS = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
const NINE_SEATS = ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

export const PRACTICE_PACKS = [
  {
    id: 'nine-max',
    shortLabel: '9-Max Ring',
    title: '9-Max Live Ring',
    tableLabel: '9-Seat Table',
    summary:
      'A full table has nine seats. More players means more strong hands, so you play fewer hands from the early seats.',
    terms: [
      { term: 'Full ring', meaning: 'A table with nine seats.' },
      { term: 'Under the gun', meaning: 'The first seat to act before the flop at this table, just left of the big blind.' },
      { term: 'Button', meaning: 'The dealer seat. It acts last after the flop, which is the best spot at the table.' },
    ],
  },
  {
    id: 'multiway',
    shortLabel: 'Multiway',
    title: 'Multiway And Straddle Pots',
    tableLabel: '6-Seat Table',
    summary:
      'Several opponents stay in the hand. The more players who see the flop, the stronger the winning hand tends to be.',
    terms: [
      { term: 'Multiway', meaning: 'A pot with three or more players still in the hand.' },
      { term: 'Limp', meaning: 'To just call the big blind before the flop instead of raising.' },
      { term: 'Straddle', meaning: 'An extra blind posted before the deal. Here it is 4 chips, twice the big blind.' },
    ],
  },
  {
    id: 'plo',
    shortLabel: '4-Card PLO',
    title: '4-Card PLO',
    tableLabel: '6-Seat Omaha Table',
    summary:
      'In Omaha you get four cards. Your hand must use exactly two of them with exactly three shared cards.',
    terms: [
      { term: 'PLO', meaning: 'Pot Limit Omaha. Each player gets four private cards.' },
      { term: 'Two card rule', meaning: 'Your final hand uses exactly two of your four cards and exactly three shared cards.' },
      { term: 'Pot limit', meaning: 'An opening bet can be as large as the pot. To raise, count the pot after calling and add up to that much.' },
    ],
  },
  {
    id: 'bubble',
    shortLabel: 'Bubble',
    title: 'Tournament Bubble',
    tableLabel: '6-Seat Tournament Table',
    summary:
      'One more player must go out before everyone left wins a prize. These drills limit you to pushing or folding, or calling or folding against an all-in.',
    terms: [
      { term: 'Bubble', meaning: 'The moment just before the prizes start. The next player out wins nothing.' },
      { term: 'Ante', meaning: 'A small forced bet that goes into the pot before the cards are dealt. Here the big blind pays one ante of 200 chips for the whole table.' },
      { term: 'Big blinds', meaning: 'Tournament stacks are counted in big blinds. A stack of 2000 chips with a big blind of 200 is 10 big blinds.' },
      { term: 'Push', meaning: 'To bet all of your chips at once. This is also called going all-in.' },
    ],
  },
  {
    id: 'live-rules',
    shortLabel: 'Live Rules',
    title: 'Live Casino Rules And Etiquette',
    tableLabel: '6-Seat Live Room Table',
    summary:
      'In a live cardroom, spoken words and chip motions follow official rules. Practice announcing raises, acting in turn, protecting your cards and showing both cards at showdown.',
    terms: [
      { term: 'One chip rule', meaning: 'Silently putting out one large chip when facing a bet counts as a call unless you announce raise first.' },
      { term: 'String bet', meaning: 'Adding chips in a second motion without declaring the full total first. State the total before moving chips.' },
      { term: 'Acting in turn', meaning: 'Waiting until every player ahead of you has completed their action before you speak or move chips.' },
      { term: 'Cards speak', meaning: 'At showdown, turning both private cards face up lets the dealer award the pot to the best five-card hand.' },
    ],
  },
];

export const PRACTICE_PACK_IDS = PRACTICE_PACKS.map((pack) => pack.id);

export function isPracticePackId(id) {
  return typeof id === 'string' && PRACTICE_PACK_IDS.includes(id);
}

export function getPracticePack(id) {
  return PRACTICE_PACKS.find((pack) => pack.id === id) || null;
}

// ============================================================================
// CARDS AND EVALUATORS
// ============================================================================

const RANK_VAL = { 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, T: 10, J: 11, Q: 12, K: 13, A: 14 };
const VAL_NAME = {
  2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine',
  10: 'Ten', 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace',
};
const VAL_PLURAL = {
  2: 'Twos', 3: 'Threes', 4: 'Fours', 5: 'Fives', 6: 'Sixes', 7: 'Sevens', 8: 'Eights', 9: 'Nines',
  10: 'Tens', 11: 'Jacks', 12: 'Queens', 13: 'Kings', 14: 'Aces',
};
const SUIT_NAME = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };

function cards(text) {
  return text.split(' ').map((code) => ({ rank: code[0], suit: code[1] }));
}

export function cardCode(card) {
  return `${card.rank}${card.suit}`;
}

export function cardName(card) {
  return `${VAL_NAME[RANK_VAL[card.rank]].toLowerCase()} of ${SUIT_NAME[card.suit]}`;
}

export function compareScores(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function straightHigh(descVals) {
  if (descVals.length < 5) return 0;
  for (let i = 0; i <= descVals.length - 5; i += 1) {
    if (descVals[i] - descVals[i + 4] === 4) return descVals[i];
  }
  return [14, 5, 4, 3, 2].every((v) => descVals.includes(v)) ? 5 : 0;
}

function evaluateFive(five) {
  const vals = five.map((c) => RANK_VAL[c.rank]).sort((a, b) => b - a);
  const isFlush = five.every((c) => c.suit === five[0].suit);
  const counts = {};
  vals.forEach((v) => {
    counts[v] = (counts[v] || 0) + 1;
  });
  const groups = Object.entries(counts)
    .map(([v, cnt]) => ({ val: Number(v), cnt }))
    .sort((a, b) => (b.cnt !== a.cnt ? b.cnt - a.cnt : b.val - a.val));
  const high = straightHigh(Array.from(new Set(vals)).sort((a, b) => b - a));

  if (isFlush && high > 0) {
    return high === 14
      ? { category: 9, score: [9, 14], label: 'Royal Flush' }
      : { category: 8, score: [8, high], label: `Straight Flush, ${VAL_NAME[high]} High` };
  }
  if (groups[0].cnt === 4) {
    return { category: 7, score: [7, groups[0].val, groups[1].val], label: `Four Of A Kind, ${VAL_PLURAL[groups[0].val]}` };
  }
  if (groups[0].cnt === 3 && groups[1].cnt === 2) {
    return {
      category: 6,
      score: [6, groups[0].val, groups[1].val],
      label: `Full House, ${VAL_PLURAL[groups[0].val]} Full Of ${VAL_PLURAL[groups[1].val]}`,
    };
  }
  if (isFlush) return { category: 5, score: [5, ...vals], label: `Flush, ${VAL_NAME[vals[0]]} High` };
  if (high > 0) return { category: 4, score: [4, high], label: `Straight, ${VAL_NAME[high]} High` };
  if (groups[0].cnt === 3) {
    return {
      category: 3,
      score: [3, groups[0].val, ...groups.slice(1).map((g) => g.val)],
      label: `Three Of A Kind, ${VAL_PLURAL[groups[0].val]}`,
    };
  }
  if (groups[0].cnt === 2 && groups[1].cnt === 2) {
    return {
      category: 2,
      score: [2, groups[0].val, groups[1].val, groups[2].val],
      label: `Two Pair, ${VAL_PLURAL[groups[0].val]} And ${VAL_PLURAL[groups[1].val]}`,
    };
  }
  if (groups[0].cnt === 2) {
    return {
      category: 1,
      score: [1, groups[0].val, ...groups.slice(1).map((g) => g.val)],
      label: `One Pair, ${VAL_PLURAL[groups[0].val]}`,
    };
  }
  return { category: 0, score: [0, ...vals], label: `High Card, ${VAL_NAME[vals[0]]}` };
}

function chooseCombos(list, size) {
  if (size === 0) return [[]];
  if (list.length < size) return [];
  const [first, ...rest] = list;
  return [
    ...chooseCombos(rest, size - 1).map((combo) => [first, ...combo]),
    ...chooseCombos(rest, size),
  ];
}

/** Best five of the two hole cards plus the board (Texas Hold'em: any five). */
export function evaluateBestHoldemHand(holeCards = [], boardCards = []) {
  const all = [...holeCards, ...boardCards];
  if (all.length < 5) {
    const vals = holeCards.map((c) => RANK_VAL[c.rank]).sort((a, b) => b - a);
    const paired = vals.length === 2 && vals[0] === vals[1];
    return {
      category: paired ? 1 : 0,
      score: [paired ? 1 : 0, ...vals],
      label: paired ? `Pocket ${VAL_PLURAL[vals[0]]}` : `${vals.map((v) => VAL_NAME[v]).join(' And ')}`,
      usedHoleCards: [],
      usedBoardCards: [],
    };
  }
  let best = null;
  chooseCombos(all, 5).forEach((five) => {
    const candidate = evaluateFive(five);
    if (!best || compareScores(candidate.score, best.score) > 0) {
      best = {
        ...candidate,
        usedHoleCards: five.filter((c) => holeCards.includes(c)),
        usedBoardCards: five.filter((c) => boardCards.includes(c)),
      };
    }
  });
  return best;
}

/** Omaha: the hand is EXACTLY two hole cards plus EXACTLY three board cards. */
export function evaluateBestPloHand(holeCards = [], boardCards = []) {
  if (holeCards.length < 2 || boardCards.length < 3) {
    return {
      category: 0,
      score: [0, ...holeCards.map((c) => RANK_VAL[c.rank]).sort((a, b) => b - a)],
      label: 'Four Starting Cards',
      usedHoleCards: [],
      usedBoardCards: [],
    };
  }
  let best = null;
  chooseCombos(holeCards, 2).forEach((usedHole) => {
    chooseCombos(boardCards, 3).forEach((usedBoard) => {
      const candidate = evaluateFive([...usedHole, ...usedBoard]);
      if (!best || compareScores(candidate.score, best.score) > 0) {
        best = { ...candidate, usedHoleCards: usedHole, usedBoardCards: usedBoard };
      }
    });
  });
  return best;
}

export function evaluatePackHand(hand, holeCards, boardCards) {
  return hand?.variant === 'plo'
    ? evaluateBestPloHand(holeCards, boardCards)
    : evaluateBestHoldemHand(holeCards, boardCards);
}

/** One plain sentence naming the two hole cards and three board cards in an Omaha hand. */
export function describePloCardsUsed(result) {
  if (!result || result.usedHoleCards?.length !== 2 || result.usedBoardCards?.length !== 3) return '';
  const [h1, h2] = result.usedHoleCards.map(cardName);
  const [b1, b2, b3] = result.usedBoardCards.map(cardName);
  return `Your hand uses the ${h1} and the ${h2} from your four cards, with the ${b1}, the ${b2} and the ${b3} from the board.`;
}

/**
 * Pot-limit maximum, as a total for this street.
 * With no bet to call it is the pot. Facing a bet, you may call and then raise
 * by the size of the pot after your call.
 */
export function computePloPotLimitMax(pot, opponentBet = 0, heroPosted = 0) {
  const safePot = Math.max(0, Number(pot) || 0);
  const owed = Math.max(0, (Number(opponentBet) || 0) - (Number(heroPosted) || 0));
  return Math.round((Number(opponentBet) || 0) + safePot + owed);
}

// ============================================================================
// TABLE HELPERS
// ============================================================================

function streetIndex(street) {
  const idx = PACK_STREET_ORDER.indexOf(street);
  return idx < 0 ? PACK_STREET_ORDER.length : idx;
}

/** Extra opponents who still hold cards when it is your turn on `street` ('showdown' allowed). */
export function packOthersLiveAt(hand, street) {
  return (hand?.others || []).filter(
    (other) => !other.foldsOn || streetIndex(other.foldsOn) > streetIndex(street)
  );
}

/**
 * Chips the extra opponents add when a betting round closes at `level`.
 * An opponent matches the bet only when they are still in the hand on the next
 * street. When the bet puts a player all-in, only opponents who stay to the
 * showdown match it.
 */
export function packOthersMatching(hand, street, level, isAllIn = false) {
  const next = PACK_STREET_ORDER[streetIndex(street) + 1] || 'showdown';
  const callers = isAllIn
    ? (hand?.others || []).filter((other) => !other.foldsOn)
    : packOthersLiveAt(hand, next);
  const perId = {};
  let total = 0;
  callers.forEach((other) => {
    const already = street === 'preflop' ? other.preflopBet || 0 : 0;
    const add = Math.max(0, level - already);
    if (add > 0) {
      perId[other.id] = add;
      total += add;
    }
  });
  return { perId, total };
}

/** The street a pack hand is dealt at: 'preflop' unless the hand names a later startStreet. */
export function packStartStreet(hand) {
  const start = hand?.startStreet;
  return PACK_STREET_ORDER.includes(start) && hand.streets?.[start] ? start : 'preflop';
}

/** Chips already posted when a pack hand starts, and the stacks left behind. */
export function packOpening(hand) {
  const startStreet = packStartStreet(hand);
  if (startStreet !== 'preflop') {
    // A hand dealt on a later street (end-of-phase practice sessions): each player
    // already put in heroInvested / villainInvested. These and the pot include any
    // matched portion of a raise. Only the outstanding amount remains to add.
    const cfg = hand.streets[startStreet];
    const startingStack = hand.startingStack || 200;
    const villainStartingStack = hand.villainStack || startingStack;
    const facing = cfg.facingBet || 0;
    return {
      hero: 0,
      opponent: facing,
      villainPosted: facing,
      heroStack: startingStack - (cfg.heroInvested || 0),
      villainStack: villainStartingStack - (cfg.villainInvested || 0) - facing,
      startingStack,
      pot: cfg.pot + facing,
      startStreet,
    };
  }
  const pre = hand.streets.preflop;
  const hero = pre.heroPosted || 0;
  const opponent = hero + (pre.facingBet || 0);
  const villainPosted = pre.villainPosted === undefined ? opponent : pre.villainPosted;
  const startingStack = hand.startingStack || 200;
  const villainStartingStack = hand.villainStack || startingStack;
  return {
    hero,
    opponent,
    villainPosted,
    heroStack: startingStack - hero - (pre.heroDead || 0),
    villainStack: villainStartingStack - villainPosted - (pre.opponentDead || 0),
    startingStack,
    pot: pre.pot,
  };
}

/** Legal bet sizes for a pack hand. Totals are for the street; `call` is the extra chips owed. */
export function packWagerLimits({ hand, heroStack, villainStack, posted = 0, opponentBet = 0, pot = 0, preflop = false }) {
  const blind = hand?.blinds?.straddle?.amount || hand?.bigBlind || 2;
  const owed = Math.max(0, opponentBet - posted);
  const call = Math.min(heroStack, owed);
  const villainPosted = preflop ? hand?.streets?.preflop?.villainPosted ?? opponentBet : opponentBet;
  let maximum = Math.min(posted + heroStack, villainPosted + villainStack);
  let potLimitMax = null;
  if (hand?.variant === 'plo') {
    potLimitMax = computePloPotLimitMax(pot, opponentBet, posted);
    maximum = Math.min(maximum, potLimitMax);
  }
  const increment = preflop ? Math.max(blind, opponentBet - blind) : Math.max(blind, owed);
  const minimum = Math.min(maximum, opponentBet + increment);
  return { call, minimum, maximum, canRaise: maximum > opponentBet, potLimitMax };
}

/** Every card in play for a hand, as codes, so duplicates can be found. */
export function packHandCardCodes(hand) {
  return [
    ...hand.hero,
    ...hand.villain,
    ...(hand.others || []).flatMap((other) => other.cards),
    ...hand.board,
  ].map(cardCode);
}

/**
 * Evaluates every hand that reaches the showdown and names the winner:
 * 'hero', 'villain', an extra opponent id, or 'split'.
 */
export function resolvePackShowdown(hand, boardCards = hand.board, { includeOthers = true } = {}) {
  const contenders = [
    { id: 'hero', cards: hand.hero },
    { id: 'villain', cards: hand.villain },
    ...(includeOthers ? packOthersLiveAt(hand, 'showdown') : []).map((other) => ({
      id: other.id,
      cards: other.cards,
    })),
  ].map((entry) => ({ ...entry, result: evaluatePackHand(hand, entry.cards, boardCards) }));

  let best = contenders[0];
  contenders.forEach((entry) => {
    if (compareScores(entry.result.score, best.result.score) > 0) best = entry;
  });
  const winners = contenders
    .filter((entry) => compareScores(entry.result.score, best.result.score) === 0)
    .map((entry) => entry.id);
  return {
    winner: winners.length > 1 ? 'split' : winners[0],
    winners,
    results: Object.fromEntries(contenders.map((entry) => [entry.id, entry.result])),
  };
}

// ============================================================================
// PACK 1: 9-MAX LIVE RING (blinds 1 and 2 chips, 200 chip stacks)
// ============================================================================

const RING_BLINDS = { sb: 1, bb: 2 };

function nineMaxHand(hand) {
  return { pack: 'nine-max', variant: 'nlh', seats: NINE_SEATS, bigBlind: 2, startingStack: 200, blinds: RING_BLINDS, buttonPos: 'BTN', processOverResultsNote: null, ...hand };
}

const NINE_MAX_HANDS = [
  nineMaxHand({
    id: 'nm-1',
    title: 'First To Act At A Full Table',
    heroPos: 'UTG',
    villainId: 'sam',
    villainPos: 'HJ',
    hero: cards('Ah Tc'),
    villain: cards('As Qs'),
    board: cards('Ad 8c 4s 2h 7d'),
    result: { winner: 'villain' },
    streets: {
      preflop: {
        pot: 3,
        heroPosted: 0,
        villainPosted: 0,
        facingBet: 2,
        raiseSize: 6,
        villainActionText:
          'This table has nine seats. That is called a full ring. You sit in the first seat to act, called under the gun. Eight players act after you. You hold an ace and a ten of different suits. It costs 2 chips to call.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good fold. With eight players still to act, someone often holds a stronger ace. A tight opening range helps when many players can still raise.',
        feedbackBad:
          'An ace and a ten look good, but eight players act after you. One of them often has a better ace. Fold this hand from the first seat.',
      },
      flop: {
        facingBet: 10,
        raiseSize: 30,
        villainActionText: 'The flop is ace, eight, four. You check. Sam bets 10 chips.',
        goodActions: ['fold', 'call'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'You have a pair of aces, but your ten is a weak side card. Staying careful here is right.',
        feedbackBad: 'Sam plays strong hands from his seat. A raise can make weaker hands fold while stronger aces call.',
      },
      turn: {
        facingBet: 24,
        raiseSize: 60,
        villainActionText: 'The turn is the two of hearts. You check. Sam bets 24 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. Sam bet twice. He usually has an ace with a better side card than your ten.',
        feedbackBad: 'Sam has now bet twice. Your ace with a ten is often second best here. Folding saves chips.',
      },
      river: {
        facingBet: 50,
        raiseSize: 120,
        villainActionText: 'The river is the seven of diamonds. You check. Sam bets 50 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. Sam held an ace with a queen. His queen beats your ten.',
        feedbackBad: 'Sam bet three times. He held an ace with a queen, and his queen beats your ten.',
      },
    },
  }),
  nineMaxHand({
    id: 'nm-2',
    title: 'A Big Pair In An Early Seat',
    heroPos: 'UTG+1',
    villainId: 'pete',
    villainPos: 'CO',
    hero: cards('Qs Qh'),
    villain: cards('Jd Td'),
    board: cards('Jc 6s 2h 4d 9c'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 3,
        heroPosted: 0,
        villainPosted: 0,
        facingBet: 2,
        raiseSize: 8,
        villainActionText:
          'The first player folds. You are second to act and you hold two queens. Seven players act after you. It costs 2 chips to call.',
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Two queens are one of the best starting hands. A raise makes the other players pay to see the flop.',
        feedbackBad: 'Two queens are strong enough to raise from any seat. A raise makes weaker hands pay to stay in.',
      },
      flop: {
        facingBet: 0,
        betSize: 12,
        villainActionText: 'You and Pete see the flop. It is jack, six, two. You act first.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Your queens are higher than every card on the board. Pete will call with a jack.',
        feedbackBad: 'Your queens beat every card on the board. Bet so that weaker hands pay to stay in.',
      },
      turn: {
        facingBet: 0,
        betSize: 26,
        villainActionText: 'The turn is the four of diamonds. You act first again.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'The four can help a hand like five-three, but Pete often calls with one pair. Bet for value.',
        feedbackBad: 'Pete often calls with weaker pairs, so a bet can earn chips.',
      },
      river: {
        facingBet: 0,
        betSize: 50,
        villainActionText: 'The river is the nine of clubs. You act first.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Pete calls with his pair of jacks. Your queens win the pot.',
        feedbackBad: 'Pete calls too often with one pair. A last bet with your queens earns more chips.',
      },
    },
  }),
  nineMaxHand({
    id: 'nm-3',
    title: 'Everyone Folds To The Button',
    heroPos: 'BTN',
    villainId: 'tina',
    villainPos: 'BB',
    hero: cards('Kd 9d'),
    villain: cards('Qc 7c'),
    board: cards('Ac 8d 3h Ks 5s'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 3,
        heroPosted: 0,
        villainPosted: 2,
        facingBet: 2,
        raiseSize: 6,
        villainActionText:
          'Six players fold. You are on the button, the dealer seat. Only the two blinds are left, and you will act last after the flop. You hold a king and a nine of diamonds.',
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good raise. Only two players are left, and Tina folds her big blind often.',
        feedbackBad: 'When everyone folds to the button, only two players can beat you. A raise often wins the blinds right away.',
      },
      flop: {
        facingBet: 0,
        betSize: 6,
        villainActionText: 'Tina calls. The flop is ace, eight, three. Tina checks to you.',
        goodActions: ['bet'],
        goodIntent: 'bluff',
        villainResponseOnAggro: 'fold',
        feedbackGood: 'You raised before the flop, so an ace fits your story. Tina often folds when she misses.',
        feedbackBad: 'Tina folds often. A small bet here wins the pot most of the time, even without a pair.',
      },
      turn: {
        facingBet: 0,
        betSize: 8,
        villainActionText: 'The turn is the king of spades. You now have a pair of kings. Tina checks.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'A pair of kings is likely the best hand. A small bet can get a call from a weaker pair.',
        feedbackBad: 'You made a pair of kings. A small bet can earn chips from a weaker hand.',
      },
      river: {
        facingBet: 0,
        betSize: 14,
        villainActionText: 'The river is the five of spades. Tina checks again.',
        goodActions: ['bet', 'check'],
        goodIntent: 'value',
        villainResponseOnAggro: 'fold',
        feedbackGood: 'Your pair of kings is good here. A small bet or a check both work.',
        feedbackBad: 'There is no reason to fold when you can check for free.',
      },
    },
  }),
  nineMaxHand({
    id: 'nm-4',
    title: 'A Small Pair Looks For Three Of A Kind',
    heroPos: 'CO',
    villainId: 'mike',
    villainPos: 'UTG+1',
    hero: cards('6s 6d'),
    villain: cards('As Kd'),
    board: cards('Kh 6c 2s 9d 3c'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 9,
        heroPosted: 0,
        villainPosted: 6,
        facingBet: 6,
        raiseSize: 18,
        villainActionText:
          'Mike raises to 6 chips from an early seat. Everyone else folds to you. You hold two sixes and you will act after Mike on every later street.',
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good call. A small pair wants to see a cheap flop. If a third six comes, you can win a big pot.',
        feedbackBad: 'Two sixes are worth a cheap call here. You hope the flop brings a third six.',
      },
      flop: {
        facingBet: 10,
        raiseSize: 30,
        villainActionText: 'The flop is king, six, two. You have three sixes. Mike bets 10 chips.',
        goodActions: ['raise', 'call'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Three sixes is a very strong hand. Mike keeps betting, so calling or raising both win chips.',
        feedbackBad: 'You have three sixes. That beats any one pair. Do not fold.',
      },
      turn: {
        facingBet: 24,
        raiseSize: 70,
        villainActionText: 'The turn is the nine of diamonds. Mike bets 24 chips.',
        goodActions: ['raise', 'call'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Your three sixes are still far ahead of one pair. Mike is paying you.',
        feedbackBad: 'Three sixes beats a pair of kings. Stay in the hand.',
      },
      river: {
        facingBet: 0,
        betSize: 50,
        villainActionText: 'The river is the three of clubs. Mike checks to you.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Mike calls with his pair of kings. Your three sixes win a big pot.',
        feedbackBad: 'When you hold a very strong hand and your opponent checks, bet. Mike will call with a pair of kings.',
      },
    },
  }),
  nineMaxHand({
    id: 'nm-5',
    title: 'The Price Of A Flush Draw',
    heroPos: 'BB',
    villainId: 'sam',
    villainPos: 'MP',
    hero: cards('Ah 8h'),
    villain: cards('Ks Qs'),
    board: cards('Kh 9h 3c 2s Qd'),
    result: { winner: 'villain' },
    streets: {
      preflop: {
        pot: 9,
        heroPosted: 2,
        villainPosted: 6,
        facingBet: 4,
        raiseSize: 20,
        villainActionText:
          'You are the big blind, so 2 of your chips are already in. Sam raises to 6 chips. Everyone else folds. You hold an ace and an eight of hearts. It costs 4 more chips to call.',
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good call. You already have 2 chips in, and two hearts with an ace can make the best flush.',
        feedbackBad: 'It costs only 4 more chips, and your two hearts can make the best flush. Calling is fine.',
      },
      flop: {
        facingBet: 6,
        raiseSize: 22,
        villainActionText:
          'The flop is king of hearts, nine of hearts, three of clubs. You have four hearts. One more heart makes a flush. You check. Sam bets 6 chips.',
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Nine hearts complete your flush. With a chance to win more chips later, calling can be reasonable.',
        feedbackBad: 'Nine hearts can help. Compare the call with the pot and consider how often Sam might pay off a flush.',
      },
      turn: {
        facingBet: 30,
        raiseSize: 80,
        villainActionText: 'The turn is the two of spades. No help. You check. Sam bets 30 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. With one card to come you hit your flush about 1 time in 5. This bet is too big for that.',
        feedbackBad: 'With one card left, a heart comes about once in five tries. Compare that chance with the cost of calling.',
      },
      river: {
        facingBet: 50,
        raiseSize: 120,
        villainActionText: 'The river is the queen of diamonds. You missed your flush. You check. Sam bets 50 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'You have only ace high. Sam held a king and a queen for two pair.',
        feedbackBad: 'You missed the flush and have only ace high. Sam shows two pair.',
      },
    },
  }),
  nineMaxHand({
    id: 'nm-6',
    title: 'When A Pair Is Second Best',
    heroPos: 'SB',
    villainId: 'tina',
    villainPos: 'UTG',
    hero: cards('Kc Jd'),
    villain: cards('As Ad'),
    board: cards('Js 7d 4c 2h 8s'),
    result: { winner: 'villain' },
    streets: {
      preflop: {
        pot: 9,
        heroPosted: 1,
        villainPosted: 6,
        facingBet: 5,
        raiseSize: 20,
        villainActionText:
          'Tina raises to 6 chips from the first seat. She plays very few hands. You are the small blind with 1 chip in. You hold a king and a jack. It costs 5 more chips to call.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. Tina only raises from the first seat with very strong hands. You would also act first on every later street.',
        feedbackBad: 'Tina raises from the first seat only with her best hands. A king and a jack is often behind, and you would act first all hand.',
      },
      flop: {
        facingBet: 10,
        raiseSize: 30,
        villainActionText: 'The flop is jack, seven, four. You have a pair of jacks. You check. Tina bets 10 chips.',
        goodActions: ['call', 'fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'A pair of jacks can call one bet. Stay careful, because Tina started with a strong hand.',
        feedbackBad: 'Tina only continues with strong hands. A raise gets called by hands that beat your jacks.',
      },
      turn: {
        facingBet: 26,
        raiseSize: 70,
        villainActionText: 'The turn is the two of hearts. You check. Tina bets 26 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. Tina bet twice. Her bigger pair beats your jacks.',
        feedbackBad: 'Tina has bet twice. A tight player doing that usually has a pair bigger than your jacks.',
      },
      river: {
        facingBet: 60,
        raiseSize: 150,
        villainActionText: 'The river is the eight of spades. You check. Tina bets 60 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. Tina held two aces the whole time.',
        feedbackBad: 'Tina held two aces. One pair of jacks is second best here.',
      },
    },
  }),
];

// ============================================================================
// PACK 2: MULTIWAY AND STRADDLE POTS (blinds 1 and 2 chips, 200 chip stacks)
// ============================================================================

function multiwayHand(hand) {
  return { pack: 'multiway', variant: 'nlh', seats: SIX_SEATS, bigBlind: 2, startingStack: 200, blinds: RING_BLINDS, buttonPos: 'BTN', processOverResultsNote: null, ...hand };
}

const STRADDLE_BLINDS = { sb: 1, bb: 2, straddle: { seat: 'UTG', amount: 4 } };

const MULTIWAY_HANDS = [
  multiwayHand({
    id: 'mw-1',
    title: 'Raise Bigger After Two Limps',
    heroPos: 'BTN',
    villainId: 'pete',
    villainPos: 'HJ',
    hero: cards('As Qs'),
    villain: cards('Qc Jh'),
    others: [{ id: 'mike', pos: 'CO', cards: cards('Kh Th'), preflopBet: 2, foldsOn: 'turn' }],
    board: cards('Qd 8c 4s 2h 5d'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 7,
        heroPosted: 0,
        villainPosted: 2,
        facingBet: 2,
        raiseSize: 12,
        villainActionText:
          'Pete and Mike both limp. To limp means to just call the big blind of 2 chips instead of raising. You are on the button with an ace and a queen of spades.',
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good raise. When players limp, raise bigger than usual. Each limper has to pay more to stay.',
        feedbackBad: 'Ace-queen is ahead of many hands these opponents limp. Raise bigger than usual so each limper has to pay.',
      },
      flop: {
        facingBet: 0,
        betSize: 20,
        villainActionText:
          'Pete and Mike both call. Three players see the flop. That is called a multiway pot. The flop is queen, eight, four. Both check to you.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'You have a pair of queens with an ace. With two opponents, bet so both must pay to stay in.',
        feedbackBad: 'A pair of queens with an ace is likely best. Bet now, because a free card helps two opponents at once.',
      },
      turn: {
        facingBet: 0,
        betSize: 40,
        villainActionText: 'Mike gives up his hand. The turn is the two of hearts. Pete checks.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'The two leaves top pair intact. Pete can call with weaker queens, so keep betting.',
        feedbackBad: 'Pete calls too often. Your queens with an ace are still ahead, so a bet earns chips.',
      },
      river: {
        facingBet: 0,
        betSize: 70,
        villainActionText: 'The river is the five of diamonds. Pete checks again.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Pete calls with a queen and a jack. Your ace wins the tie between the pairs.',
        feedbackBad: 'Pete will call one more bet with a weaker queen. Your ace side card wins.',
      },
    },
  }),
  multiwayHand({
    id: 'mw-2',
    title: 'One Pair Against Three Players',
    heroPos: 'BB',
    villainId: 'mike',
    villainPos: 'BTN',
    hero: cards('Kc Td'),
    villain: cards('As Js'),
    others: [
      { id: 'tina', pos: 'SB', cards: cards('5c 5h'), preflopBet: 2, foldsOn: 'turn' },
      { id: 'pete', pos: 'UTG', cards: cards('Kd 9d'), preflopBet: 2, foldsOn: null },
    ],
    board: cards('Kh 9s 6s 7s 2d'),
    result: { winner: 'villain' },
    streets: {
      preflop: {
        pot: 8,
        heroPosted: 2,
        villainPosted: 2,
        facingBet: 0,
        betSize: 10,
        villainActionText:
          'Pete and Mike limp for 2 chips. Tina adds 1 chip in the small blind to match them. You are the big blind, so your 2 chips are already in. You hold a king and a ten. You can check and see the flop for free.',
        goodActions: ['check'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good check. You see the flop for free against three players.',
        feedbackBad: 'You can check for free here. A king and a ten is not strong enough to build a big pot against three players.',
      },
      flop: {
        facingBet: 0,
        betSize: 6,
        villainActionText:
          'Four players see the flop: king of hearts, nine of spades, six of spades. You have a pair of kings. Tina checks. It is your turn.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'A pair of kings is worth a bet. Two spades are out, so make the drawing hands pay.',
        feedbackBad: 'You have the top pair. Bet so that hands hoping for a spade must pay to stay.',
      },
      turn: {
        facingBet: 20,
        raiseSize: 60,
        villainActionText:
          'Tina folds. The turn is the seven of spades. Three spades are on the board now. You check. Pete checks. Mike bets 20 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. Three spades are out and two players are still in. One pair is rarely the best hand here.',
        feedbackBad: 'With three spades on the board and two players still in, one pair is rarely good. Folding saves chips.',
      },
      river: {
        facingBet: 50,
        raiseSize: 120,
        villainActionText: 'Pete also called. The river is the two of diamonds. You check. Pete checks. Mike bets 50 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. Mike had a flush and Pete had two pair. Your pair of kings was third best.',
        feedbackBad: 'Mike shows a flush and Pete shows two pair. In a multiway pot, one pair often finishes third.',
      },
    },
  }),
  multiwayHand({
    id: 'mw-3',
    title: 'Your First Straddle Pot',
    blinds: STRADDLE_BLINDS,
    heroPos: 'CO',
    villainId: 'mike',
    villainPos: 'UTG',
    hero: cards('Js Jc'),
    villain: cards('Th 9h'),
    others: [{ id: 'pete', pos: 'HJ', cards: cards('Ad 5d'), preflopBet: 4, foldsOn: 'flop' }],
    board: cards('9c 6h 2s 3d 2d'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 11,
        heroPosted: 0,
        villainPosted: 4,
        facingBet: 4,
        raiseSize: 16,
        villainActionText:
          'Mike posts a straddle. A straddle is an extra blind bet of 4 chips, twice the big blind, put in before the cards are dealt. Now it costs 4 chips to call, not 2. Pete calls 4. You hold two jacks.',
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good raise. The straddle makes the pot bigger, so your raise is bigger too. Two jacks is a strong hand.',
        feedbackBad: 'Two jacks is a strong hand. With a straddle in the pot, raise to about four times the straddle.',
      },
      flop: {
        facingBet: 0,
        betSize: 20,
        villainActionText: 'Pete folds. Mike calls. The flop is nine, six, two. Mike checks to you.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Your jacks are higher than every card on the board. Mike calls with a nine.',
        feedbackBad: 'Your jacks beat every card on the board. Bet so weaker pairs pay.',
      },
      turn: {
        facingBet: 0,
        betSize: 40,
        villainActionText: 'The turn is the three of diamonds. Mike checks.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'The three could complete a straight for five-four. Mike can still call with a weaker pair.',
        feedbackBad: 'Your jacks are still ahead. Keep betting while Mike keeps calling.',
      },
      river: {
        facingBet: 0,
        betSize: 60,
        villainActionText: 'The river is the two of diamonds. Mike checks.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Mike has nines and twos. Your jacks and twos beat his two pair.',
        feedbackBad: 'Mike can call with nines and twos. Your jacks and twos win.',
      },
    },
  }),
  multiwayHand({
    id: 'mw-4',
    title: 'Do Not Bluff Two Players',
    heroPos: 'BTN',
    villainId: 'sam',
    villainPos: 'BB',
    hero: cards('Ad Qc'),
    villain: cards('Js Ts'),
    others: [{ id: 'pete', pos: 'HJ', cards: cards('6c 6s'), preflopBet: 2, foldsOn: 'turn' }],
    board: cards('Th 9d 7c 2s 5h'),
    result: { winner: 'villain' },
    streets: {
      preflop: {
        pot: 5,
        heroPosted: 0,
        villainPosted: 2,
        facingBet: 2,
        raiseSize: 8,
        villainActionText: 'Pete limps for 2 chips. You are on the button with an ace and a queen.',
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good raise. Ace-queen is ahead of many hands Pete limps.',
        feedbackBad: 'An ace and a queen on the button is worth a raise after one limp.',
      },
      flop: {
        facingBet: 0,
        betSize: 14,
        villainActionText:
          'Sam and Pete both call. The flop is ten, nine, seven. You have no pair. Both players check to you.',
        goodActions: ['check'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good check. These middle cards help many hands. A bluff has to make two players fold, and that rarely works.',
        feedbackBad: 'A bluff must make both players fold. Ten, nine, seven helps many hands, so someone usually calls. Check instead.',
      },
      turn: {
        facingBet: 14,
        raiseSize: 44,
        villainActionText: 'The turn is the two of spades. Sam bets 14 chips. Pete folds.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. You have only ace high and Sam is betting into two players.',
        feedbackBad: 'You still have no pair. A bet into two players often shows strength. Fold ace-high here.',
      },
      river: {
        facingBet: 30,
        raiseSize: 90,
        villainActionText: 'The river is the five of hearts. Sam bets 30 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. Sam held a pair of tens.',
        feedbackBad: 'Ace-high beats a bluff but loses to any pair. Sam held a pair of tens.',
      },
    },
  }),
  multiwayHand({
    id: 'mw-5',
    title: 'A Big Pot Gives A Good Price',
    blinds: STRADDLE_BLINDS,
    heroPos: 'BB',
    villainId: 'sam',
    villainPos: 'CO',
    hero: cards('8h 7h'),
    villain: cards('Qs Qd'),
    others: [
      { id: 'mike', pos: 'UTG', cards: cards('Kc Jd'), preflopBet: 4, foldsOn: 'turn' },
      { id: 'pete', pos: 'BTN', cards: cards('Ac Tc'), preflopBet: 12, foldsOn: 'flop' },
    ],
    board: cards('9h 6c 2h Ts Ad'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 31,
        heroPosted: 2,
        villainPosted: 12,
        facingBet: 10,
        raiseSize: 40,
        villainActionText:
          'Mike posts a straddle of 4 chips. Sam raises to 12. Pete calls 12. You are the big blind with 2 chips in. You hold an eight and a seven of hearts. The pot is already 31 chips and it costs you 10 more.',
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good call. You pay 10 chips to play for a pot of 31. Cards that are close in rank and share a suit can make straights and flushes.',
        feedbackBad: 'The pot is 31 chips and the call is only 10. That is a good price for a hand that can make a straight or a flush.',
      },
      flop: {
        facingBet: 24,
        raiseSize: 56,
        villainActionText:
          'Mike calls too. The flop is nine of hearts, six of clubs, two of hearts. A five or a ten gives you a straight. Any heart gives you a flush. You check. Mike checks. Sam bets 24 chips. Pete folds.',
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Fifteen cards complete your straight or your flush. That is a very strong draw, so stay in.',
        feedbackBad: 'Fifteen cards give you a straight or a flush. You will get there about half the time. Do not fold.',
      },
      turn: {
        facingBet: 50,
        raiseSize: 164,
        villainActionText:
          'Mike folds. The turn is the ten of spades. You have a straight: six, seven, eight, nine, ten. You check. Sam bets 50 chips.',
        goodActions: ['raise', 'call'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'You have the best possible hand right now. Getting more chips in is right.',
        feedbackBad: 'You made your straight. It is the best possible hand right now. Do not fold.',
      },
      river: {
        facingBet: 60,
        raiseSize: 114,
        villainActionText: 'The river is the ace of diamonds. You check. Sam bets 60 chips.',
        goodActions: ['raise', 'call'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Your straight beats Sam and his two queens.',
        feedbackBad: 'Your straight is still the best hand. Sam holds two queens.',
      },
    },
  }),
  multiwayHand({
    id: 'mw-6',
    title: 'Bet Bigger Into Two Callers',
    heroPos: 'BTN',
    villainId: 'pete',
    villainPos: 'UTG',
    hero: cards('Ks Kh'),
    villain: cards('Ac Jh'),
    others: [{ id: 'mike', pos: 'HJ', cards: cards('Qh Js'), preflopBet: 2, foldsOn: null }],
    board: cards('Jd 7s 3c 4h 9c'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 7,
        heroPosted: 0,
        villainPosted: 2,
        facingBet: 2,
        raiseSize: 12,
        villainActionText: 'Pete and Mike both limp for 2 chips. You are on the button with two kings.',
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good raise. Two kings is the second best starting hand. Make both limpers pay.',
        feedbackBad: 'Raise for value with kings here. Raise bigger than usual because two players already limped.',
      },
      flop: {
        facingBet: 0,
        betSize: 24,
        villainActionText: 'Both players call. The flop is jack, seven, three. Both check to you.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Your kings beat every card on the board. With two opponents, a bigger bet makes each of them pay.',
        feedbackBad: 'Your kings are ahead. Giving two players a free card is risky, so bet.',
      },
      turn: {
        facingBet: 0,
        betSize: 50,
        villainActionText: 'Pete and Mike both call. The turn is the four of hearts. Both check to you.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'The four can complete a straight for six-five. Both opponents can still call with weaker pairs.',
        feedbackBad: 'Your kings are still ahead of two players who keep calling. Bet again.',
      },
      river: {
        facingBet: 0,
        betSize: 60,
        villainActionText: 'Both call again. The river is the nine of clubs. Both check to you.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Both players call with a pair of jacks. Your kings win a three-player pot.',
        feedbackBad: 'Two players have called every bet with weaker pairs. One more bet earns chips from both.',
      },
    },
  }),
];

// ============================================================================
// PACK 3: 4-CARD PLO (blinds 1 and 2 chips, 200 chip stacks, pot limit)
// ============================================================================

function ploHand(hand) {
  return { pack: 'plo', variant: 'plo', seats: SIX_SEATS, bigBlind: 2, startingStack: 200, blinds: RING_BLINDS, buttonPos: 'BTN', processOverResultsNote: null, ...hand };
}

const PLO_HANDS = [
  ploHand({
    id: 'plo-1',
    title: 'One Spade Is Not A Flush',
    heroPos: 'BTN',
    villainId: 'pete',
    villainPos: 'BB',
    hero: cards('As Kh Jd Tc'),
    villain: cards('Qs 6s 5h 5d'),
    board: cards('Ks 7s 2d 4s 9s'),
    result: { winner: 'villain' },
    streets: {
      preflop: {
        pot: 3,
        heroPosted: 0,
        villainPosted: 2,
        facingBet: 2,
        raiseSize: 7,
        villainActionText:
          'This game is Pot Limit Omaha, or PLO. You get four cards, not two. Your final hand must use exactly two of your cards and exactly three shared cards. Pot limit means the most you can bet is the size of the pot. Everyone folds to you on the button.',
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Four high cards that work together can make a good Omaha starting hand.',
        feedbackBad: 'Ace, king, jack, ten is a strong Omaha hand on the button. Raise to 7 chips.',
      },
      flop: {
        facingBet: 0,
        betSize: 10,
        villainActionText: 'Pete calls. The flop is king of spades, seven of spades, two of diamonds. You have a pair of kings. Pete checks.',
        goodActions: ['bet', 'check'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'A pair of kings with an ace is a fair hand. A bet or a check both work.',
        feedbackBad: 'You have a pair of kings and Pete checked. There is no reason to fold.',
      },
      turn: {
        facingBet: 0,
        betSize: 15,
        villainActionText: 'The turn is the four of spades. Three spades are on the board. You hold only one spade. Pete checks.',
        goodActions: ['check'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good check. A flush needs two spades from your hand. You have one, so you cannot make a flush.',
        feedbackBad: 'A flush needs two spades from your own cards. You hold one. Anyone with two spades already beats you, so check.',
      },
      river: {
        facingBet: 15,
        raiseSize: 60,
        villainActionText:
          'The river is the nine of spades. Four spades are on the board. You hold the ace of spades. In Hold\'em that would be the best flush. In Omaha you must use two of your own cards, and you have only one spade. Pete bets 15 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. You have no flush. Pete used his queen and six of spades with three spades from the board.',
        feedbackBad: 'One spade is not a flush in Omaha. Pete used two spades from his hand, and his flush beats your pair of kings.',
      },
    },
  }),
  ploHand({
    id: 'plo-2',
    title: 'Draw To The Best Flush',
    heroPos: 'BTN',
    villainId: 'mike',
    villainPos: 'CO',
    hero: cards('Ah Jh Ts 9s'),
    villain: cards('Kh 7h Kc 6c'),
    board: cards('Qh 8h 3c 4h 2d'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 10,
        heroPosted: 0,
        villainPosted: 7,
        facingBet: 7,
        raiseSize: 24,
        villainActionText:
          'Mike raises to 7 chips. That is the most he can bet, because 7 is a raise the size of the pot. You hold ace and jack of hearts with ten and nine of spades. You have two suits, and each one can make a flush.',
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good. Two hearts with the ace can make the best possible flush, and your cards are close in rank.',
        feedbackBad: 'This hand can make the best flush and several straights. It is worth 7 chips.',
      },
      flop: {
        facingBet: 12,
        raiseSize: 48,
        villainActionText:
          'The flop is queen of hearts, eight of hearts, three of clubs. You hold two hearts, so one more heart gives you a flush with the ace. Mike bets 12 chips.',
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'You are drawing to the best flush. No other flush can beat it.',
        feedbackBad: 'One more heart gives you the best flush. Stay in.',
      },
      turn: {
        facingBet: 30,
        raiseSize: 100,
        villainActionText: 'The turn is the four of hearts. You made your flush with the ace. Mike bets 30 chips.',
        goodActions: ['raise', 'call'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'You hold the best flush. In pot limit, the most you can raise depends on the size of the pot.',
        feedbackBad: 'You have the best flush. Do not fold the best hand.',
      },
      river: {
        facingBet: 0,
        betSize: 81,
        villainActionText: 'The river is the two of diamonds. Mike checks.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Mike calls with a flush that has a king. Your ace makes yours better. In Omaha, draw to the best flush.',
        feedbackBad: 'You hold the best flush. Bet it. Mike calls with his smaller flush.',
      },
    },
  }),
  ploHand({
    id: 'plo-3',
    title: 'Bet The Pot With Three Kings',
    heroPos: 'HJ',
    villainId: 'sam',
    villainPos: 'BB',
    hero: cards('Ks Kd 8c 7c'),
    villain: cards('As Js Th 9h'),
    board: cards('Kh 9s 5s 2d 5d'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 3,
        heroPosted: 0,
        villainPosted: 2,
        facingBet: 2,
        raiseSize: 7,
        villainActionText: 'The first player folds. You hold two kings, with an eight and a seven of clubs.',
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good raise. A raise to 7 chips is the biggest raise allowed here. That is a pot sized raise.',
        feedbackBad: 'Two kings is a strong Omaha start. Raise. The most you can raise to is 7 chips.',
      },
      flop: {
        facingBet: 0,
        betSize: 15,
        villainActionText:
          'Sam calls. The flop is king of hearts, nine of spades, five of spades. You have three kings. Two spades are out, so a flush draw is possible. Sam checks.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Three kings is the best hand right now. With four cards each, opponents have many draws. Bet big so they pay.',
        feedbackBad: 'In Omaha everyone has many draws. With three kings, bet the full pot so those draws must pay.',
      },
      turn: {
        facingBet: 0,
        betSize: 45,
        villainActionText: 'The turn is the two of diamonds. Sam checks.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Still the best hand. A pot sized bet makes the flush draw pay the highest price.',
        feedbackBad: 'A free card lets a spade draw catch up. Bet the pot.',
      },
      river: {
        facingBet: 0,
        betSize: 80,
        villainActionText: 'The river is the five of diamonds. The board has a pair of fives, so you now have a full house. Sam checks.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'fold',
        feedbackGood: 'Your two kings plus the king and two fives on the board make a full house.',
        feedbackBad: 'A full house is a very strong hand. Bet it, in case Sam calls.',
      },
    },
  }),
  ploHand({
    id: 'plo-4',
    title: 'Three Kings Is Not A Full House',
    heroPos: 'CO',
    villainId: 'tina',
    villainPos: 'BTN',
    hero: cards('Ks Ad Qc Jh'),
    villain: cards('Kc 7d 9s 8s'),
    board: cards('Kh Kd 7s 2c 7h'),
    result: { winner: 'villain' },
    streets: {
      preflop: {
        pot: 3,
        heroPosted: 0,
        villainPosted: 0,
        facingBet: 2,
        raiseSize: 7,
        villainActionText: 'Two players fold. You hold king, ace, queen, jack. Four high cards that work together.',
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Four high cards can work together to make straights.',
        feedbackBad: 'These four high cards can work together in the cutoff. Raise to 7 chips.',
      },
      flop: {
        facingBet: 0,
        betSize: 10,
        villainActionText:
          'Tina calls on the button. The flop is king, king, seven. Your king and your ace, with the two kings on the board, make three kings. You act first.',
        goodActions: ['bet', 'check'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Three kings with an ace is strong. A bet or a check both work.',
        feedbackBad: 'You have three kings. Do not fold.',
      },
      turn: {
        facingBet: 0,
        betSize: 15,
        villainActionText: 'Tina calls. The turn is the two of clubs. You act first.',
        goodActions: ['bet', 'check'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood: 'Three kings is still strong. Tina plays few hands, so stay alert when she keeps calling.',
        feedbackBad: 'You still have three kings. Do not fold.',
      },
      river: {
        facingBet: 17,
        raiseSize: 68,
        villainActionText:
          'The river is the seven of hearts. The board shows king, king, seven, two, seven. For kings full of sevens you would need a king and a seven in your hand. You have only the king. You check. Tina bets 17 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. You must use two of your cards, so your best hand is three kings. Tina held a king and a seven for a full house.',
        feedbackBad: 'Your best hand is three kings, not a full house, because you must use two of your own cards. Tina held a king and a seven for a full house.',
      },
    },
  }),
  ploHand({
    id: 'plo-5',
    title: 'Four Cards That Do Not Work Together',
    heroPos: 'HJ',
    villainId: 'sam',
    villainPos: 'UTG',
    hero: cards('Ks 9d 4c 2h'),
    villain: cards('As Ah Js Th'),
    board: cards('Kd 8s 3h 6c Qd'),
    result: { winner: 'villain' },
    streets: {
      preflop: {
        pot: 10,
        heroPosted: 0,
        villainPosted: 7,
        facingBet: 7,
        raiseSize: 24,
        villainActionText:
          'Sam raises to 7 chips. You hold king, nine, four, two, all in different suits. These cards do not help each other.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. In Omaha you want four cards that work together. One king with three unrelated cards is a weak hand.',
        feedbackBad: 'One good card is not enough in Omaha. Your cards share no suit, and few pairs of them work together to make a straight. Fold.',
      },
      flop: {
        facingBet: 12,
        raiseSize: 48,
        villainActionText: 'The flop is king, eight, three. You have a pair of kings. Sam bets 12 chips.',
        goodActions: ['fold', 'call'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'One pair is a small hand in Omaha. Staying careful is right.',
        feedbackBad: 'One pair rarely wins a big pot in Omaha. A raise here only gets called by better hands.',
      },
      turn: {
        facingBet: 30,
        raiseSize: 100,
        villainActionText: 'The turn is the six of clubs. Sam bets 30 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. Your pair of kings is vulnerable. A five would let you use four-two with six-five-three, but another player could make a higher straight.',
        feedbackBad: 'Sam has bet twice. Even making the low end of a straight with four-two may leave you behind. Fold here.',
      },
      river: {
        facingBet: 70,
        raiseSize: 150,
        villainActionText: 'The river is the queen of diamonds. Sam bets 70 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. Sam held two aces.',
        feedbackBad: 'Sam held two aces. Your pair of kings was behind the whole way.',
      },
    },
  }),
  ploHand({
    id: 'plo-6',
    title: 'Two Aces Can Fold After The Flop',
    heroPos: 'CO',
    villainId: 'mike',
    villainPos: 'BB',
    hero: cards('As Ad 7c 2h'),
    villain: cards('Qh 9h Js Tc'),
    board: cards('Jh Th 8s 3d Kc'),
    result: { winner: 'villain' },
    streets: {
      preflop: {
        pot: 3,
        heroPosted: 0,
        villainPosted: 2,
        facingBet: 2,
        raiseSize: 7,
        villainActionText: 'Two players fold. You hold two aces, with a seven and a two.',
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good raise. Aces are the highest starting pair.',
        feedbackBad: 'Two aces are worth a raise before the flop. The most you can raise to is 7 chips.',
      },
      flop: {
        facingBet: 15,
        raiseSize: 60,
        villainActionText:
          'Mike calls. The flop is jack of hearts, ten of hearts, eight of spades. These cards are close together and two are hearts. Mike bets 15 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. With four cards each, opponents can have straights or two pair on this board. One pair of aces is not enough.',
        feedbackBad: 'In Hold\'em two aces is strong here. In Omaha every player has four cards, so a board like this has usually made someone a straight or two pair.',
      },
      turn: {
        facingBet: 40,
        raiseSize: 120,
        villainActionText: 'The turn is the three of diamonds. Mike bets 40 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. You have one pair and nothing to draw to.',
        feedbackBad: 'One pair of aces with no draw should fold to a second big bet.',
      },
      river: {
        facingBet: 100,
        raiseSize: 145,
        villainActionText: 'The river is the king of clubs. Mike bets 100 chips.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. Mike had a straight from the flop.',
        feedbackBad: 'Mike had a straight from the flop. Two aces was only one pair.',
      },
    },
  }),
];

// ============================================================================
// PACK 4: TOURNAMENT BUBBLE (blinds 100 and 200 chips, big blind ante 200)
// ============================================================================

const BUBBLE_BLINDS = { sb: 100, bb: 200, ante: 200 };
const BUBBLE_STATUS = { playersLeft: 13, paidPlaces: 12 };

function bubbleHand(hand) {
  return {
    pack: 'bubble',
    variant: 'nlh',
    seats: SIX_SEATS,
    bigBlind: 200,
    blinds: BUBBLE_BLINDS,
    tournament: BUBBLE_STATUS,
    buttonPos: 'BTN',
    processOverResultsNote: null,
    ...hand,
  };
}

const BUBBLE_HANDS = [
  bubbleHand({
    id: 'bub-1',
    title: 'Ten Big Blinds On The Button',
    heroPos: 'BTN',
    villainId: 'pete',
    villainPos: 'BB',
    startingStack: 2000,
    villainStack: 6000,
    stacks: { UTG: 3600, HJ: 5200, CO: 4400, SB: 3000 },
    hero: cards('As 7s'),
    villain: cards('Kc Jd'),
    board: cards('Ah 8c 3s 5d 2c'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 500,
        heroPosted: 0,
        villainPosted: 200,
        opponentDead: 200,
        facingBet: 200,
        raiseSize: 2000,
        pushOrFold: true,
        villainActionText:
          'This is a tournament. 13 players are left and 12 win a prize. That is called the bubble. The next player out wins nothing. Stacks are counted in big blinds, and you have 10. The big blind also pays an ante, a forced bet of 200 chips that goes into the pot. Everyone folds to you. You hold an ace and a seven of spades. In this drill, choose between pushing all your chips in and folding.',
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good push. The blinds and the ante are worth 2 and a half big blinds. If both blinds fold, you win them. If called, a suited ace still has several ways to win.',
        feedbackBad: 'With 10 big blinds on the button, an ace is strong enough to push. The blinds and ante in the middle are worth winning, and waiting lets your stack shrink.',
      },
    },
  }),
  bubbleHand({
    id: 'bub-2',
    title: 'A Good Hand You Should Fold',
    heroPos: 'BTN',
    villainId: 'tina',
    villainPos: 'UTG',
    startingStack: 2400,
    villainStack: 4000,
    stacks: { HJ: 400, CO: 5200, SB: 9000, BB: 5000 },
    hero: cards('Ad Jc'),
    villain: cards('As Kh'),
    board: cards('Kd 8s 3c 5h 2s'),
    result: { winner: 'villain' },
    streets: {
      preflop: {
        pot: 2900,
        heroPosted: 0,
        villainPosted: 2400,
        facingBet: 2400,
        pushOrFold: true,
        facingAllIn: true,
        villainActionText:
          '13 players are left and 12 win a prize. Tina pushes all-in from the first seat. She has more chips than you, so a call risks all 12 of your big blinds. Another player at your table has only 2 big blinds left. You hold an ace and a jack.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. Tina pushes a tight range. The shorter stack may be eliminated first, though a prize is never guaranteed.',
        feedbackBad: 'On the bubble, going out now wins nothing. Tina only pushes from the first seat with very strong hands, and a shorter stack is at greater risk of elimination. Fold and wait.',
      },
    },
  }),
  bubbleHand({
    id: 'bub-3',
    title: 'Small Blind Against Big Blind',
    heroPos: 'SB',
    villainId: 'sam',
    villainPos: 'BB',
    startingStack: 1800,
    villainStack: 3600,
    stacks: { UTG: 4200, HJ: 2800, CO: 6400, BTN: 5000 },
    hero: cards('Ks 8d'),
    villain: cards('Jh 5c'),
    board: cards('Qd 9c 4s 2h 7d'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 500,
        heroPosted: 100,
        villainPosted: 200,
        opponentDead: 200,
        facingBet: 100,
        raiseSize: 1800,
        pushOrFold: true,
        villainActionText:
          '13 players are left and 12 win a prize. Everyone folds to you in the small blind. You have 9 big blinds. Only Sam in the big blind is left. You hold a king and an eight.',
        goodActions: ['raise'],
        villainResponseOnAggro: 'fold',
        feedbackGood: 'Good push. Only one player can call. Sam covers you, but a loss would cost him half his starting stack. Sam folds and you win the blinds and the ante.',
        feedbackBad: 'Only one player is left to beat. A king is ahead of most random hands, and Sam has been folding often to shoves. Push.',
      },
    },
  }),
  bubbleHand({
    id: 'bub-4',
    title: 'Too Short To Fold',
    heroPos: 'BB',
    villainId: 'mike',
    villainPos: 'BTN',
    startingStack: 1200,
    villainStack: 9000,
    stacks: { UTG: 3800, HJ: 4600, CO: 3000, SB: 5200 },
    hero: cards('Ac 9c'),
    villain: cards('Qd Td'),
    board: cards('9d 6s 2h Kc 4s'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 1500,
        heroPosted: 200,
        heroDead: 200,
        villainPosted: 1000,
        facingBet: 800,
        pushOrFold: true,
        facingAllIn: true,
        villainActionText:
          '13 players are left and 12 win a prize. You are the big blind. You started this hand with 6 big blinds. The blind and the ante took 2 of them, so you have 4 left. Mike has the most chips at the table. He pushes all-in from the button. You hold an ace and a nine of clubs. It costs your last 800 chips to call.',
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good call. Mike pushes with many weak hands. You pay 800 chips to win a pot of 1500, and an ace is usually ahead of him.',
        feedbackBad: 'Folding leaves you with 4 big blinds, and the blinds come around again soon. Mike pushes with many weak hands and your ace is usually ahead. Call.',
      },
    },
  }),
  bubbleHand({
    id: 'bub-5',
    title: 'Five Players Still To Act',
    heroPos: 'UTG',
    villainId: 'sam',
    villainPos: 'BTN',
    startingStack: 2400,
    villainStack: 5000,
    stacks: { HJ: 3200, CO: 4400, SB: 2600, BB: 6000 },
    hero: cards('Kd 9c'),
    villain: cards('Ah Qh'),
    board: cards('Qs 7d 4c 2h Js'),
    result: { winner: 'villain' },
    streets: {
      preflop: {
        pot: 500,
        heroPosted: 0,
        villainPosted: 0,
        facingBet: 200,
        raiseSize: 2400,
        pushOrFold: true,
        villainActionText:
          '13 players are left and 12 win a prize. You are first to act with 12 big blinds. Five players act after you. You hold a king and a nine of different suits.',
        goodActions: ['fold'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good fold. Five players act after you, and any of them can hold a better hand. With 12 big blinds you can wait for a better spot.',
        feedbackBad: 'Five players still act after you. One of them often has a better hand. Sam called with an ace and a queen. From the first seat, fold a king and a nine.',
      },
    },
  }),
  bubbleHand({
    id: 'bub-6',
    title: 'The Big Stack Applies Pressure',
    heroPos: 'BTN',
    villainId: 'tina',
    villainPos: 'BB',
    startingStack: 8000,
    villainStack: 2200,
    stacks: { UTG: 2600, HJ: 3400, CO: 3000, SB: 1800 },
    hero: cards('Jh 8h'),
    villain: cards('Ks 7c'),
    board: cards('Td 8c 3s Ah 4d'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 500,
        heroPosted: 0,
        villainPosted: 200,
        opponentDead: 200,
        facingBet: 200,
        raiseSize: 2000,
        pushOrFold: true,
        villainActionText:
          '13 players are left and 12 win a prize. You have the most chips at the table: 40 big blinds. Everyone folds to you on the button. Both blinds have short stacks. If they call and lose, they go out with nothing. You hold a jack and an eight of hearts.',
        goodActions: ['raise'],
        villainResponseOnAggro: 'fold',
        feedbackGood: 'Good raise. You can cover both blinds without putting your whole stack at risk. The blinds face elimination, which can make them fold more often.',
        feedbackBad: 'With a big stack you can raise enough to put the blinds all-in with many hands. This works best when the shorter stacks fold often to avoid elimination.',
      },
    },
  }),
];

// ============================================================================
// PACK 5: LIVE CASINO RULES AND ETIQUETTE (blinds 1 and 2 chips, 200 chip stacks)
// ============================================================================

function liveRulesHand(hand) {
  return {
    pack: 'live-rules',
    variant: 'nlh',
    seats: SIX_SEATS,
    bigBlind: 2,
    startingStack: 200,
    blinds: RING_BLINDS,
    buttonPos: 'BTN',
    processOverResultsNote: null,
    ...hand,
  };
}

const LIVE_RULES_HANDS = [
  liveRulesHand({
    id: 'lr-1',
    title: 'The Silent One-Chip Call Rule',
    heroPos: 'CO',
    villainId: 'pete',
    villainPos: 'HJ',
    hero: cards('As Ks'),
    villain: cards('Ac Qs'),
    board: cards('Ad 9c 4h 7s 2d'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 9,
        heroPosted: 0,
        villainPosted: 6,
        facingBet: 6,
        raiseSize: 18,
        villainActionText:
          'Welcome to a live cardroom table. Pete raises to 6 chips. Watch out for the one chip rule: if you silently toss out a single 25 chip without speaking, the dealer must rule it a call of 6 and return change. To raise with one large chip, announce raise and your total before moving the chip. You hold ace and king of spades.',
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good raise. Announcing raise to 18 before moving your chip makes your intention clear and builds the pot with a premium hand.',
        feedbackBad:
          'Ace and king of spades is a premium hand. Announce a raise first instead of silently tossing one chip, which only calls 6.',
      },
      flop: {
        facingBet: 0,
        betSize: 16,
        villainActionText:
          'You and Pete see the flop. The flop is ace of diamonds, nine of clubs, four of hearts. You have top pair with the best side card. Pete checks to you.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good value bet. When nobody has bet yet on a postflop street, even one silent chip is a bet, and announcing your amount keeps the table clear.',
        feedbackBad:
          'You flopped top pair with a king kicker. Bet cleanly so weaker aces pay to continue.',
      },
      turn: {
        facingBet: 0,
        betSize: 34,
        villainActionText: 'The turn is the seven of spades. Pete checks again.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good bet. State your amount clearly and set the chips neatly in front of your cards so the dealer can verify the count.',
        feedbackBad:
          'Your ace with a king kicker is still ahead of Pete and his weaker pairs. Keep betting for value.',
      },
      river: {
        facingBet: 0,
        betSize: 56,
        villainActionText: 'The river is the two of diamonds. Pete checks to you one last time.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Pete calls with ace and queen. Your king kicker wins a big pot built by a clear spoken raise.',
        feedbackBad:
          'Pete calls too often with weaker aces. A final value bet can earn more chips.',
      },
    },
  }),
  liveRulesHand({
    id: 'lr-2',
    title: 'String Bet Versus One Verbal Total',
    heroPos: 'BTN',
    villainId: 'mike',
    villainPos: 'CO',
    hero: cards('Ah Qd'),
    villain: cards('As Jd'),
    board: cards('Ad Qs 7c 3h 9d'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 9,
        heroPosted: 0,
        villainPosted: 6,
        facingBet: 6,
        raiseSize: 18,
        villainActionText:
          'Mike raises to 6 chips from the cutoff. You are on the button with ace of hearts and queen of diamonds.',
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good choice. Ace and queen plays well in position against an active raiser.',
        feedbackBad: 'Ace and queen on the button is far too strong to fold against Mike. Call or raise.',
      },
      flop: {
        facingBet: 10,
        raiseSize: 30,
        villainActionText:
          'The flop is ace of diamonds, queen of spades, seven of clubs. You have top two pair: aces and queens. Mike bets 10 chips. In a live game, never push out 10 chips and reach back silently for more: that is a string bet and counts only as a call. Never say I call and raise either. Say raise to 30 first, then count out the chips.',
        goodActions: ['raise'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good raise. Saying raise to 30 before touching your stack prevents a string bet and builds the pot with top two pair.',
        feedbackBad:
          'You flopped top two pair against an active bettor. Announce raise to 30 in one clear statement so you get full value.',
      },
      turn: {
        facingBet: 0,
        betSize: 40,
        villainActionText: 'The turn is the three of hearts. Mike checks to you.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good bet. Move all 40 chips forward in one clean motion or announce 40 before your hand crosses the line.',
        feedbackBad:
          'Top two pair is still far ahead on a safe turn card. Keep betting in one clean motion.',
      },
      river: {
        facingBet: 0,
        betSize: 60,
        villainActionText: 'The river is the nine of diamonds. Mike checks.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Mike calls with ace-jack. Your two pair beats his pair of aces.',
        feedbackBad:
          'Mike holds a weaker ace and will pay off one last clear bet. Bet 60 chips for value.',
      },
    },
  }),
  liveRulesHand({
    id: 'lr-3',
    title: 'Short All-In Reopen Check',
    heroPos: 'HJ',
    villainId: 'sam',
    villainPos: 'BTN',
    villainStack: 11,
    others: [{ id: 'pete', pos: 'BB', cards: cards('Kd Td'), preflopBet: 11, foldsOn: null }],
    hero: cards('Jc Jd'),
    villain: cards('As 9d'),
    board: cards('Jh 7c 4s 2d 8h'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 31,
        heroPosted: 8,
        villainPosted: 11,
        facingBet: 3,
        pushOrFold: true,
        facingAllIn: true,
        villainActionText:
          'You raised to 8 chips, an increase of 6 over the big blind of 2. Sam pushes all-in on the button for his last 11 chips, only 3 more. Pete calls 11 in the big blind. Under TDA Rule 49, a short all-in smaller than the full minimum raise of 6 does not reopen raising for a player who already acted. You may only call 3 more chips or fold with your two jacks.',
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good call. Because Sam pushed for less than a full raise of 6, betting is not reopened to you, and paying 3 chips into a 31 chip pot with two jacks is an easy call.',
        feedbackBad:
          'You owe only 3 chips into a 31-chip pot. Under TDA Rule 49 the short raise did not reopen betting. Call here with jacks.',
      },
    },
  }),
  liveRulesHand({
    id: 'lr-4',
    title: 'Wait Your Turn On The Button',
    heroPos: 'BTN',
    villainId: 'pete',
    villainPos: 'HJ',
    others: [{ id: 'mike', pos: 'CO', cards: cards('9s 8d'), preflopBet: 2, foldsOn: 'flop' }],
    hero: cards('Qd Qh'),
    villain: cards('Kc Jc'),
    board: cards('Js 7d 3c 5h 2s'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 7,
        heroPosted: 0,
        villainPosted: 2,
        facingBet: 2,
        raiseSize: 10,
        villainActionText:
          'Pete limps for 2 chips in the hijack, and Mike pauses to think in the cutoff. Never grab chips or speak out of turn while Mike is still deciding: acting early gives him free information, and if he only calls, your premature action stays binding. Once Mike limps for 2, action reaches your button seat cleanly. You hold two queens.',
        goodActions: ['raise'],
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good patience and good raise. Waiting until Mike finished his turn kept your strong hand disguised before raising to 10.',
        feedbackBad:
          'Wait calmly for your turn, then raise to 10 with two queens to isolate the limpers in position.',
      },
      flop: {
        facingBet: 0,
        betSize: 14,
        villainActionText:
          'Mike folds and Pete calls. During a live hand, one player to a hand applies: folded players keep quiet about what they threw away. The flop is jack of spades, seven of diamonds, three of clubs. Pete checks to you.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good value bet. Your queens beat every card on the board, and Pete calls with any jack.',
        feedbackBad:
          'Your pair of queens is an overpair. Bet cleanly in position so Pete pays with a pair of jacks.',
      },
      turn: {
        facingBet: 0,
        betSize: 30,
        villainActionText:
          'Pete calls. The turn is the five of hearts. Let Pete complete his check tap before you reach for chips. Pete checks.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good bet. Letting your opponent finish checking before you touch your stack keeps the action orderly.',
        feedbackBad:
          'The five changes nothing. Bet 30 chips for value against weaker pairs.',
      },
      river: {
        facingBet: 0,
        betSize: 54,
        villainActionText: 'Pete calls again. The river is the two of spades. Pete checks to you.',
        goodActions: ['bet'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Pete calls with king and jack for a pair of jacks. Acting in turn and betting three streets won a clean pot.',
        feedbackBad:
          'Pete will call one final bet with his pair of jacks. Bet 54 chips to collect full value.',
      },
    },
  }),
  liveRulesHand({
    id: 'lr-5',
    title: 'Protect Your Cards And Guard The Muck',
    heroPos: 'BB',
    villainId: 'mike',
    villainPos: 'BTN',
    hero: cards('Ac Js'),
    villain: cards('Qh Td'),
    board: cards('Jc 9s 4d 2c 5h'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 9,
        heroPosted: 2,
        villainPosted: 6,
        facingBet: 4,
        raiseSize: 20,
        villainActionText:
          'You posted 2 chips in the big blind. Keep your cards visible and protected, for example with a chip, to reduce the risk of an accidental muck. Mike raises to 6 chips on the button. You hold ace of clubs and jack of spades. It costs 4 more chips to call.',
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good defense. Keeping a chip on your cards protects your hand while you play ace and jack against a button raise.',
        feedbackBad:
          'Ace and jack is much too strong to fold in the big blind for 4 more chips against a button raise.',
      },
      flop: {
        facingBet: 8,
        raiseSize: 26,
        villainActionText:
          'The flop is jack of clubs, nine of spades, four of diamonds. You have top pair with the best kicker. You check. Mike bets 8 chips.',
        goodActions: ['call', 'raise'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good play. Against an aggressive player like Mike, calling keeps all of his bluffs and draws in the pot.',
        feedbackBad:
          'You hold top pair with an ace kicker. Never fold this flop to a standard bet.',
      },
      turn: {
        facingBet: 20,
        raiseSize: 60,
        villainActionText:
          'The turn is the two of clubs. Keep your cards safely under a chip behind the betting line while you decide. You check. Mike bets 20 chips.',
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good call. A blank two changed nothing, and Mike keeps firing with straight draws.',
        feedbackBad:
          'Calling is best here: raising folds out Mike when he is bluffing, and folding gives up top pair with top kicker.',
      },
      river: {
        facingBet: 44,
        raiseSize: 110,
        villainActionText:
          'The river is the five of hearts. An ace and a three or a six and a three would now make a straight. You check. Mike bets 44 chips, then says he made a straight before you act. Keep your cards protected, ignore table talk, and ask the dealer to confirm the 44 chip bet if anything is unclear.',
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good call. Base your decision on the hand and the price, not just what an opponent says. Keep your cards protected until the dealer pushes you the pot: Mike missed his straight draw and has queen-high.',
        feedbackBad:
          'Never let table talk push you off a strong bluff catcher, and never release your cards until you see a winning hand tabled. Call 44 chips.',
      },
    },
  }),
  liveRulesHand({
    id: 'lr-6',
    title: 'Showdown Order And Tabling Both Cards',
    heroPos: 'BTN',
    villainId: 'sam',
    villainPos: 'CO',
    hero: cards('Kh Qh'),
    villain: cards('Ac 8c'),
    board: cards('Ah 8h 4d Jc Th'),
    result: { winner: 'hero' },
    streets: {
      preflop: {
        pot: 9,
        heroPosted: 0,
        villainPosted: 6,
        facingBet: 6,
        raiseSize: 18,
        villainActionText:
          'Keep your chips stacked in neat columns of 20 with large chips visible in front so everyone can read stacks clearly. Sam raises to 6 chips from the cutoff. You are on the button with king and queen of hearts.',
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood: 'Good play. Two suited high cards on the button play smoothly against a cutoff open.',
        feedbackBad: 'King and queen of hearts on the button is too strong to fold for 6 chips.',
      },
      flop: {
        facingBet: 8,
        raiseSize: 26,
        villainActionText:
          'The flop is ace of hearts, eight of hearts, four of diamonds. Track the pot street by street in your head, because in live No-Limit Hold\'em the dealer does not count the pot for you. You have four hearts for a strong flush draw. Sam bets 8 chips.',
        goodActions: ['call', 'raise'],
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good continue. Nine hearts complete your flush, and acting last lets you realize your draw cleanly.',
        feedbackBad:
          'With the ace of hearts on board, your king and queen of hearts draw to the highest flush.',
      },
      turn: {
        facingBet: 16,
        raiseSize: 48,
        villainActionText:
          'The turn is the jack of clubs. Now any heart makes a flush and any ten makes a straight. Sam bets 16 chips.',
        goodActions: ['call'],
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Good call. Twelve cards on the river give you a straight or a flush, and 16 chips is a fair price.',
        feedbackBad:
          'Twelve river cards complete a straight or flush. Compare that chance with the call price and remember that a paired board could give an opponent a full house.',
      },
      river: {
        facingBet: 30,
        raiseSize: 90,
        villainActionText:
          'The river is the ten of hearts. You can make Broadway, but your ace-high flush is stronger. The king and queen of hearts in your hand give you the best possible flush. Sam bets 30 chips. At showdown, always turn both private cards face up so cards speak and the dealer awards your true five card hand.',
        goodActions: ['raise', 'call'],
        goodIntent: 'value',
        villainResponseOnAggro: 'call',
        feedbackGood:
          'Great finish. Sam shows two pair, aces and eights. Turning both of your hearts face up promptly lets the dealer read your ace high flush and push you the pot.',
        feedbackBad:
          'You hold the best possible flush. Never fold, and always table both hole cards promptly at showdown so cards speak.',
      },
    },
  }),
];

const PACK_HANDS = {
  'nine-max': NINE_MAX_HANDS,
  multiway: MULTIWAY_HANDS,
  plo: PLO_HANDS,
  bubble: BUBBLE_HANDS,
  'live-rules': LIVE_RULES_HANDS,
};

/** The hands of a pack. `startHandId` rotates the list so that hand is dealt first. */
export function getPracticePackHands(packId, startHandId = null) {
  const hands = PACK_HANDS[packId] || [];
  const start = startHandId ? hands.findIndex((hand) => hand.id === startHandId) : 0;
  if (start <= 0) return hands;
  return [...hands.slice(start), ...hands.slice(0, start)];
}

// ============================================================================
// LESSON ?spot=<lessonId> -> PACK + HAND
// ============================================================================

// Keyed by lesson topic (lessonRegistry.mjs); LESSON_SPOT_MAP below is the
// same table keyed by the slot each topic is taught in.
const LESSON_SPOT_BY_TOPIC = Object.freeze({
  'find-your-seat': { packId: 'nine-max', handId: 'nm-1', note: 'See all nine seats and practice folding from the first seat.' },
  'play-from-the-button': { packId: 'nine-max', handId: 'nm-3', note: 'Play the button when everyone folds to you.' },
  'name-the-first-bets': { packId: 'multiway', handId: 'mw-1', note: 'See the blinds and a limp, then choose your first bet.' },
  'call-with-one-chip': { packId: 'live-rules', handId: 'lr-1', note: 'Practice announcing a raise first so one large chip is never ruled a call.' },
  'bet-in-one-motion': { packId: 'live-rules', handId: 'lr-2', note: 'State one clear raise total on the flop instead of reaching back for a second stack.' },
  'say-what-you-mean': { packId: 'live-rules', handId: 'lr-3', note: 'See how a short all-in below the minimum raise affects your legal options.' },
  'let-each-player-decide': { packId: 'live-rules', handId: 'lr-4', note: 'Wait for every player ahead to finish acting, then raise from the button.' },
  'ask-for-a-ruling': { packId: 'live-rules', handId: 'lr-5', note: 'Keep your cards protected under a chip and never fold to table talk.' },
  'stack-and-count-chips': { packId: 'live-rules', handId: 'lr-6', note: 'Track the pot street by street and table both cards face up at showdown.' },
  'optional-rules': { packId: 'multiway', handId: 'mw-3', note: 'Play a pot with a straddle, an optional extra blind.' },
  'before-your-first-visit': { packId: 'plo', handId: 'plo-1', note: 'Check the game first: in Omaha you use exactly two of your cards.' },
  'second-best-pair': { packId: 'nine-max', handId: 'nm-6', note: 'Practice letting go when one pair is second best.' },
  'be-first-to-raise': { packId: 'nine-max', handId: 'nm-2', note: 'Be the first player to raise with a strong pair.' },
  'count-helpful-cards': { packId: 'nine-max', handId: 'nm-5', note: 'Count the cards that help you and compare them with the price.' },
  'beyond-one-result': { packId: 'nine-max', handId: 'nm-4', note: 'Call cheaply with a small pair and look for three of a kind.' },
  'several-opponents': { packId: 'multiway', handId: 'mw-4', note: 'Play a flop against two opponents.' },
  'bluff-with-a-draw': { packId: 'multiway', handId: 'mw-5', note: 'Play a strong draw in a big pot.' },
  'tournament-stack': { packId: 'bubble', handId: 'bub-1', note: 'Count your stack in big blinds and decide to push or fold.' },
  'short-stack': { packId: 'bubble', handId: 'bub-3', note: 'Play a short stack from the small blind.' },
  'money-bubble': { packId: 'bubble', handId: 'bub-2', note: 'Feel the bubble: fold a good hand to stay in for the prizes.' },
});

export const LESSON_SPOT_MAP = Object.freeze(bySlotId(LESSON_SPOT_BY_TOPIC));

/**
 * Resolves a lesson id to a pack and a hand that this file ships.
 * Returns null for unknown ids, so the caller falls back to Guided Hands.
 */
export function resolveLessonFeltSpot(rawLessonId) {
  const lessonId = String(rawLessonId || '').trim().toLowerCase();
  const spot = Object.hasOwn(LESSON_SPOT_MAP, lessonId) ? LESSON_SPOT_MAP[lessonId] : null;
  if (!spot) return null;
  const hand = (PACK_HANDS[spot.packId] || []).find((entry) => entry.id === spot.handId);
  if (!hand) return null;
  return { lessonId, packId: spot.packId, handId: hand.id, hand, note: spot.note };
}
