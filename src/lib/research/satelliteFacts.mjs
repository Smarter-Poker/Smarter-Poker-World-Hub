/**
 * Satellite worked examples: every satellite seat percentage, calling
 * threshold and bubble factor that Smarter.Poker states in a lesson, guide,
 * research page, quiz or newsletter is read from here, and this file reads
 * src/lib/poker/satelliteIcm.mjs (exact Malmuth-Harville ICM). Nothing in this
 * file is typed in as a result: only the stacks and seats of each example are.
 *
 * Why this exists: on 2026-12-17 the satellite calculator's hand-tuned curve
 * was replaced by the exact module, but the lessons and guides around it still
 * carried their own numbers. Some were computed by a second ICM routine, and
 * some were typed ("Bubble Factor Exceeds 6.5x", "Exceeds 86%", "99%+").
 * See docs/changelog/2026-12-17-every-calculator-audited.md and
 * __tests__/satellite-content-matches-the-module.law.test.mjs.
 */
import {
  PREMIUM_EQUITY_VS_RANDOM_HAND,
  formatBubbleFactor,
  seatProbabilities,
  solveSatelliteSpot,
} from '../poker/satelliteIcm.mjs';

/** One decimal place with a percent sign: 0.569 -> "56.9%". */
export const satPct = (fraction) => `${(Number(fraction) * 100).toFixed(1)}%`;

const chips = (n) => Number(n).toLocaleString('en-US');

function premiumEquity(hand) {
  const row = PREMIUM_EQUITY_VS_RANDOM_HAND.find((h) => h.hand === hand);
  if (!row) throw new Error(`satelliteFacts: no enumerated equity for ${hand}`);
  return row.equityPct;
}

/** Pocket kings and pocket aces against one random hand, from the module. */
export const KK_VS_RANDOM_HAND_PCT = premiumEquity('KK');
export const AA_VS_RANDOM_HAND_PCT = premiumEquity('AA');

function solveExample({ stacks, seats, heroIndex, villainIndex }) {
  const spot = solveSatelliteSpot({ stacks: [...stacks], seats, heroIndex, villainIndex });
  return Object.freeze({
    stacks: Object.freeze([...stacks]),
    seats,
    heroIndex,
    villainIndex,
    spot,
    seatPct: satPct(spot.seatProbability),
    ifWinPct: satPct(spot.seatProbabilityIfCallWins),
    ifLosePct: satPct(spot.seatProbabilityIfCallLoses),
    requiredEquityPct: satPct(spot.requiredEquity),
    bubbleFactor: formatBubbleFactor(spot.bubbleFactor),
    gainPoints: ((spot.seatProbabilityIfCallWins - spot.seatProbability) * 100).toFixed(1),
  });
}

/**
 * Six players, five seats: the table a tournament-site owner checked against
 * his own exact-ICM run on 2026-12-17.
 */
export const SIX_LEFT_FIVE_SEATS_STACKS = Object.freeze([220000, 150000, 100000, 60000, 40000, 30000]);
export const SIX_LEFT_FIVE_SEATS = (() => {
  const stacks = SIX_LEFT_FIVE_SEATS_STACKS;
  const seats = 5;
  const total = stacks.reduce((a, b) => a + b, 0);
  const probabilities = seatProbabilities([...stacks], seats);
  // Each stack other than the chip leader facing the chip leader's all-in.
  const rows = stacks.map((stack, index) => {
    const call = index === 0 ? null : solveExample({ stacks, seats, heroIndex: index, villainIndex: 0 });
    return Object.freeze({
      stack,
      chipSharePct: satPct(stack / total),
      seatPct: satPct(probabilities[index]),
      requiredEquityPct: call ? call.requiredEquityPct : null,
      bubbleFactor: call ? call.bubbleFactor : null,
    });
  });
  // The 100,000 stack calling the 60,000 stack's all-in.
  const midCallsShorter = solveExample({ stacks, seats, heroIndex: 2, villainIndex: 3 });
  return Object.freeze({ stacks, seats, rows: Object.freeze(rows), midCallsShorter });
})();

/**
 * Eleven players, ten seats: the Poker Academy lesson's table. Hero holds
 * 20,000, a 25,000 stack moves all in, eight players hold 9,000, one 2,000.
 */
export const ELEVEN_LEFT_TEN_SEATS_STACKS = Object.freeze([20000, 25000, 9000, 9000, 9000, 9000, 9000, 9000, 9000, 9000, 2000]);
export const ELEVEN_LEFT_TEN_SEATS = solveExample({
  stacks: ELEVEN_LEFT_TEN_SEATS_STACKS,
  seats: 10,
  heroIndex: 0,
  villainIndex: 1,
});

/** Five players, four seats (thousands of chips): the /learn lesson's table. */
export const FIVE_LEFT_FOUR_SEATS_STACKS = Object.freeze([40, 30, 20, 6, 4]);
export const FIVE_LEFT_FOUR_SEATS = (() => {
  const stacks = FIVE_LEFT_FOUR_SEATS_STACKS;
  const seats = 4;
  return Object.freeze({
    ...solveExample({ stacks, seats, heroIndex: 0, villainIndex: 2 }),
    probabilities: Object.freeze(seatProbabilities([...stacks], seats)),
  });
})();

/**
 * Weekly Wire spot: 11 left for 10 seats worth 1,100 each, in big blinds.
 * Hero 22, the chip leader 40, two short stacks at 1.5 and 2, and the stacks
 * the spot does not name taken as one at 25 and six at 12.
 */
export const WEEKLY_WIRE_SEAT_VALUE = 1100;
export const WEEKLY_WIRE_STACKS_BB = Object.freeze([22, 40, 1.5, 2, 25, 12, 12, 12, 12, 12, 12]);
export const WEEKLY_WIRE_KK_SPOT = (() => {
  const base = solveExample({ stacks: WEEKLY_WIRE_STACKS_BB, seats: 10, heroIndex: 0, villainIndex: 1 });
  const { spot } = base;
  const equity = KK_VS_RANDOM_HAND_PCT / 100;
  const foldValue = spot.seatProbability * WEEKLY_WIRE_SEAT_VALUE;
  const callValue =
    (equity * spot.seatProbabilityIfCallWins + (1 - equity) * spot.seatProbabilityIfCallLoses) * WEEKLY_WIRE_SEAT_VALUE;
  const { gainPoints } = base;
  const callCostsDollars = Math.round(foldValue - callValue);
  return Object.freeze({
    ...base,
    callCostsDollars,
    evSummary:
      `In an equal-prize satellite, folding already wins the seat about ${base.seatPct} of the time by exact ICM ` +
      '(other stacks taken as one at 25bb and six at 12bb), so doubling from 22bb to 44bb adds about ' +
      `${gainPoints} points while losing costs the whole $${chips(WEEKLY_WIRE_SEAT_VALUE)} seat. ` +
      `Even with about ${KK_VS_RANDOM_HAND_PCT}% equity, calling is worth about $${chips(callCostsDollars)} less than folding.`,
  });
})();

const E11 = ELEVEN_LEFT_TEN_SEATS;
const E11_TABLE =
  `${E11.stacks.length} Players Remain For ${E11.seats} Identical Seats, You Hold ${chips(E11.stacks[0])} Chips, ` +
  `A ${chips(E11.stacks[1])}-Chip Stack Moves All-In, Eight Players Hold ${chips(E11.stacks[2])} And One Holds ${chips(E11.stacks[10])}`;

/** Poker IQ Test question, built on the eleven-left example. */
export const SATELLITE_IQ_QUESTION = Object.freeze({
  question:
    `In An Equal-Prize Satellite Where ${E11_TABLE}, Folding Wins A Seat ${E11.seatPct} Of The Time. ` +
    'What Is The Correct Play With Pocket Kings (KK)?',
  correctOption:
    `Fold Pocket Kings (KK): Calling Needs ${E11.requiredEquityPct} Equity Under Malmuth-Harville ICM`,
  wrongCallOption:
    `Always Call Because Pocket Kings Have ${KK_VS_RANDOM_HAND_PCT}% Equity Against A Random Hand`,
  explanation:
    `Folding Already Wins A Seat ${E11.seatPct} Of The Time. Winning The All-In Adds Only ${E11.gainPoints} Points And Losing It Eliminates You, ` +
    `So Calling Needs ${E11.requiredEquityPct} Equity. Pocket Kings Have ${KK_VS_RANDOM_HAND_PCT}% Against A Random Hand, So Folding Is Correct. ` +
    'Computed By The Satellite Calculator Module For This Table.',
});

/** /learn/tournament-stages FAQ answer, built on the eleven-left example. */
export const SATELLITE_KK_FOLD_FAQ_ANSWER =
  `It Is Correct On A Satellite Bubble Like This One: ${E11_TABLE}. Folding Already Wins A Seat ${E11.seatPct} Of The Time, ` +
  `So Calling Needs ${E11.requiredEquityPct} Equity Under Malmuth-Harville ICM, And Pocket Kings Have ${KK_VS_RANDOM_HAND_PCT}% ` +
  'Against A Random Hand. The Figure Is For This Table Only; Enter Your Own Stacks In The Satellite Calculator.';

/** Research page: the six-left table as rows, and its headline sentences. */
const S6 = SIX_LEFT_FIVE_SEATS;
export const SATELLITE_RESEARCH = Object.freeze({
  methodology:
    'Every Figure Is Malmuth-Harville ICM Enumerated Exactly By The Smarter.Poker Satellite Calculator Module For The Six Stacks Shown, With Five Identical Seats. ' +
    'Required Calling Equity Is (Fold - Lose) / (Win - Lose) And Bubble Factor Is (Fold - Lose) / (Win - Fold), Where Fold, Win And Lose Are The Seat Probability After Each Outcome Of One All-In. ' +
    'The Model Leaves Out Blinds And Antes, Position, Future Hands And Skill, And The Figures Apply To This Table Only.',
  keyFindings: Object.freeze([
    'Every Satellite Seat Pays The Same Prize, So Once Your Stack Is Enough To Win A Seat, More Chips Add Almost Nothing And Busting Costs Everything.',
    `With Six Players Left For Five Seats And Stacks Of ${S6.stacks.map(chips).join(', ')}, The ${chips(S6.stacks[5])}-Chip Short Stack Still Wins A Seat ${S6.rows[5].seatPct} Of The Time And The ${chips(S6.stacks[2])}-Chip Stack ${S6.rows[2].seatPct}.`,
    `The ${chips(S6.stacks[2])}-Chip Stack Needs ${S6.midCallsShorter.requiredEquityPct} Equity To Call The ${chips(S6.stacks[3])}-Chip Stack's All-In (Bubble Factor ${S6.midCallsShorter.bubbleFactor}), And ${S6.rows[2].requiredEquityPct} To Call The Chip Leader's.`,
    'In Milestone Satellites, Reaching The Target Stack Wins The Seat Immediately, So Chip Accumulation Stays Valuable Until The Target.',
  ]),
  table: Object.freeze({
    caption: 'Seat Probability And Calling Equity, Six Players Left For Five Seats (Malmuth-Harville ICM, Enumerated Exactly)',
    columns: Object.freeze(['Stack', 'Chip Share', 'Chance Of A Seat', "Equity Needed To Call The Chip Leader's All-In", 'Bubble Factor On That Call']),
    rows: Object.freeze(
      S6.rows.map((r) => [
        chips(r.stack),
        r.chipSharePct,
        r.seatPct,
        r.requiredEquityPct ?? 'Is The Chip Leader',
        r.bubbleFactor ?? 'Is The Chip Leader',
      ]),
    ),
  }),
  foldAcesAnswer:
    `On A Flat-Payout Satellite Bubble, When Folding Already Wins A Seat Almost Every Time, Calling An All-In Can Only Risk The Seat You Have. In The Eleven-Player, Ten-Seat Example (${chips(E11.stacks[0])} Chips Facing A ${chips(E11.stacks[1])}-Chip All-In, With One Player Down To ${chips(E11.stacks[10])}), Folding Wins A Seat ${E11.seatPct} Of The Time And Calling Needs ${E11.requiredEquityPct} Equity; Pocket Aces Have ${AA_VS_RANDOM_HAND_PCT}% Against A Random Hand, So Even Aces Fold.`,
});

/**
 * Every percentage and bubble factor the examples above can print. The law
 * test uses this to prove a satellite number in content came from here.
 */
export function publishedSatelliteFigures() {
  const figures = new Set();
  const add = (v) => { if (v !== null && v !== undefined) figures.add(String(v)); };
  for (const ex of [ELEVEN_LEFT_TEN_SEATS, FIVE_LEFT_FOUR_SEATS, WEEKLY_WIRE_KK_SPOT, S6.midCallsShorter]) {
    add(ex.seatPct); add(ex.ifWinPct); add(ex.ifLosePct); add(ex.requiredEquityPct); add(ex.bubbleFactor);
  }
  for (const r of S6.rows) { add(r.chipSharePct); add(r.seatPct); add(r.requiredEquityPct); add(r.bubbleFactor); }
  for (const p of FIVE_LEFT_FOUR_SEATS.probabilities) add(satPct(p));
  add(`${KK_VS_RANDOM_HAND_PCT}%`); add(`${AA_VS_RANDOM_HAND_PCT}%`);
  return figures;
}
