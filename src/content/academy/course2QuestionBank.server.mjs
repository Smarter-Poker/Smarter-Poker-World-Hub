/**
 * POKER ACADEMY COURSE 2 - SERVER-ONLY GRADED QUESTION BANK
 * ===========================================================================
 * Course 2 (Days 31-60, course2/course2Curriculum.mjs) is graded from this
 * bank only, kept apart from Course 1's questionBank.server.js so Course 1's
 * 316 questions, release version and digest are untouched.
 *
 * COVERAGE:
 *   - COURSE2_UNIT_QUIZ_BANKS: 4 units x 10 questions = 40
 *   - COURSE2_FINAL_EXAM_QUESTIONS: 20 (5 per unit, different from the quizzes)
 *   - TOTAL: 60 server-graded questions
 *
 * Every figure is computed by src/lib/learn/pokerMath.js or
 * src/lib/learn/course2Math.mjs; satellite seat figures by the exact satellite
 * module, src/lib/poker/satelliteIcm.mjs, on the lesson's own stacks. Each question names the lesson it reviews by
 * topic (reviewTopic); the slot id is resolved at load. The public versionId
 * digest covers the release, id, prompt and options and never the key.
 * Never import this file from a page or component.
 * ===========================================================================
 */

import { createHash } from 'node:crypto';
import { COURSE2_LESSONS } from './course2/course2Curriculum.mjs';
import { C_SAT_STACKS } from './course2/unitC.mjs';
import { solveSatelliteSpot } from '../../lib/poker/satelliteIcm.mjs';
import {
  bountyRequiredEquity,
  combosWithDead,
  icmCallThreshold,
  mRatio,
  num,
  pct,
  rakeFor,
} from '../../lib/learn/pokerMath.js';
import {
  OMAHA_UNSEEN_ON_FLOP,
  bankrollForRiskOfRuin,
  bbPer100,
  chanceOfNoCash,
  entryFeeShare,
  hitByRiverFrom,
  hourlyRate,
  inBuyIns,
  omahaShowdownHands,
  potLimitMaxRaiseTo,
  rakePer100Hands,
  rangeCombos,
  startingHands,
  statMarginOfError,
  winRateInterval,
} from '../../lib/learn/course2Math.mjs';

const o = (a, b, c, d) => [
  { id: 'a', label: String(a) },
  { id: 'b', label: String(b) },
  { id: 'c', label: String(c) },
  { id: 'd', label: String(d) },
];

// ─── Computed figures ────────────────────────────────────────────────────────
const BI_5_AT_1 = num(inBuyIns(bankrollForRiskOfRuin(5, 80, 0.01), 100));
const BI_5_AT_5 = num(inBuyIns(bankrollForRiskOfRuin(5, 80, 0.05), 100));
const BI_2_AT_1 = num(inBuyIns(bankrollForRiskOfRuin(2, 80, 0.01), 100));
const AFTER_SHOT_BI = num(inBuyIns(6000 - 3 * 500, 200));
const RATE_450 = num(bbPer100(450, 9000));
const RANGE_10K = winRateInterval(5, 80, 10000);
const RAKE_80 = num(rakeFor(80, 0.1, 5));
const RAKE_SEAT_4 = num(rakePer100Hands(4, 2, 9).perPlayer);
const RAKE_TABLE_4 = num(rakePer100Hands(4, 2, 9).table);
const NO_CASH_20 = pct(chanceOfNoCash(0.15, 20));
const FEE_112 = pct(entryFeeShare(100, 12));
const HOURLY = num(hourlyRate(1050, 70));

const TIGHT_RANGE = ['AA', 'KK', 'QQ', 'JJ', 'TT', '99', '88', '77', 'AKs', 'AQs', 'AJs', 'KQs', 'AKo', 'AQo'];
const TIGHT_PRE = rangeCombos(TIGHT_RANGE);
const TIGHT_FLOP = rangeCombos(TIGHT_RANGE, ['Ks', '8h', '3d']);
const TWO_BARREL = rangeCombos(['KK', '88', 'AA', 'AK', 'KQs'], ['Ks', '8h', '3d', 'Tc']);
const AK_ALL = combosWithDead('AK');
const BLOCK_RANGE = rangeCombos(['AA', 'KK', 'QQ', 'AK'], ['Ah', 'Kd']);
const QQ_WITH_Q = combosWithDead('QQ', ['Qd']);
const VPIP_50 = num(statMarginOfError(0.3, 50) * 100);
const VPIP_500 = num(statMarginOfError(0.3, 500) * 100);
const TB_30 = num(statMarginOfError(0.08, 30) * 100);

const M_MID = num(mRatio(30000, 1000, 2000, 2000));
const FT_STACKS = [40000, 25000, 20000, 10000, 5000];
const FT_PAY = [35, 25, 18, 12, 10];
const FT_BIG = pct(icmCallThreshold(FT_STACKS, FT_PAY, 1, 0).icm);
const FT_SHORT = pct(icmCallThreshold(FT_STACKS, FT_PAY, 1, 4).icm);
const SAT = solveSatelliteSpot({ stacks: [...C_SAT_STACKS], seats: 10, heroIndex: 0, villainIndex: 1 });
const SAT_NEED = pct(SAT.requiredEquity);
const BOUNTY_WITH = pct(bountyRequiredEquity(10000, 11500, 5000));
const BOUNTY_PLAIN = pct(bountyRequiredEquity(10000, 11500, 0));
const PLO_SHOWDOWN = omahaShowdownHands();
const PLO_HANDS = startingHands(4).toLocaleString('en-US');
const PL_OPEN = potLimitMaxRaiseTo(3, 2);
const PL_BB = potLimitMaxRaiseTo(10, 7, 2);
const WRAP_RIVER = pct(hitByRiverFrom(13, OMAHA_UNSEEN_ON_FLOP));
const WRAP_HOLDEM_COUNT = pct(hitByRiverFrom(13, 47));
const WEEK = winRateInterval(5, 80, 1500);

// ─── Unit quizzes ────────────────────────────────────────────────────────────

export const COURSE2_UNIT_QUIZ_BANKS = Object.freeze({
  'c2-unit-a': [
    {
      id: 'c2a-q1',
      prompt: 'Your poker bankroll is 5,000 and the game you play has a 250 buy-in. How many buy-ins is your bankroll?',
      category: 'bankroll', conceptTag: 'bankroll_in_buy_ins', reviewTopic: 'c2-bankroll-rules',
      options: o('2 buy-ins', '20 buy-ins', '25 buy-ins', '50 buy-ins'),
      correctOptionId: 'b',
      explanation: '5,000 ÷ 250 = 20 buy-ins. That count alone cannot tell you whether the game fits your budget.',
    },
    {
      id: 'c2a-q2',
      prompt: 'Assume a steady win rate of 5 big blinds per 100 hands and a standard deviation of 80 per 100. How many 100-big-blind buy-ins give roughly 1% risk of ruin in the lesson model?',
      category: 'bankroll', conceptTag: 'risk_of_ruin_bankroll', reviewTopic: 'c2-bankroll-rules',
      options: o(`About ${BI_5_AT_5}`, `About ${BI_2_AT_1}`, 'About 10', `About ${BI_5_AT_1}`),
      correctOptionId: 'd',
      explanation: `Bankroll = 80² × ln(100) ÷ (2 × 5), about ${num(bankrollForRiskOfRuin(5, 80, 0.01), 0)} big blinds, or ${BI_5_AT_1} buy-ins. About ${BI_5_AT_5} buy-ins is the 5% figure.`,
    },
    {
      id: 'c2a-q3',
      prompt: 'Your bankroll is 6,000. You take a shot at 2/5 with a budget of three 500 buy-ins and lose all three. How many 200 buy-ins of 1/2 do you have left?',
      category: 'bankroll', conceptTag: 'shot_taking_budget', reviewTopic: 'c2-move-up-and-down',
      options: o(AFTER_SHOT_BI, '30', '15', '27.5'),
      correctOptionId: 'a',
      explanation: `6,000 − 1,500 = 4,500, and 4,500 ÷ 200 = ${AFTER_SHOT_BI} buy-ins. The plan sends you back to 1/2.`,
    },
    {
      id: 'c2a-q4',
      prompt: 'Why write down the line for moving back down before you take a shot at a bigger game?',
      category: 'bankroll', conceptTag: 'move_down_rule', reviewTopic: 'c2-move-up-and-down',
      options: o(
        'Bigger games always cost you buy-ins',
        'The casino requires a written plan',
        'A rule set calmly is easier to follow',
        'It lets you skip the buy-in count',
      ),
      correctOptionId: 'c',
      explanation: 'After losses you are under pressure. A line written in advance keeps the decision with the calm version of you.',
    },
    {
      id: 'c2a-q5',
      prompt: 'You are up 450 big blinds over 9,000 hands. What is your win rate in big blinds per 100 hands?',
      category: 'results', conceptTag: 'win_rate_per_100', reviewTopic: 'c2-track-results',
      options: o('0.5', '50', '4.5', RATE_450),
      correctOptionId: 'd',
      explanation: `450 ÷ 9,000 × 100 = ${RATE_450} big blinds per 100 hands.`,
    },
    {
      id: 'c2a-q6',
      prompt: 'Over 10,000 hands you average 5 big blinds per 100 with a standard deviation of 80 per 100. What is the approximate 95% confidence interval for your win rate?',
      category: 'results', conceptTag: 'win_rate_confidence', reviewTopic: 'c2-track-results',
      options: o('Between 4.5 and 5.5 only', `From ${num(RANGE_10K.low)} to ${num(RANGE_10K.high)}`, 'Exactly 5, no range', 'Between 0 and 10 exactly'),
      correctOptionId: 'b',
      explanation: `1.96 × 80 ÷ √100 = ${num(RANGE_10K.halfWidth)}, so the range is ${num(RANGE_10K.low)} to ${num(RANGE_10K.high)}. Losing is still possible.`,
    },
    {
      id: 'c2a-q7',
      prompt: 'A room takes 10% of each pot, capped at 5. How much rake does an 80 pot pay?',
      category: 'rake', conceptTag: 'rake_cap', reviewTopic: 'c2-rake-cost',
      options: o(RAKE_80, '8', '0.8', '4'),
      correctOptionId: 'a',
      explanation: `10% of 80 is 8, but the cap is 5, so the pot pays ${RAKE_80}.`,
    },
    {
      id: 'c2a-q8',
      prompt: 'A 1/2 table with 9 players pays an average of 4 in rake per hand. About how many big blinds per 100 hands is that per seat?',
      category: 'rake', conceptTag: 'rake_per_100', reviewTopic: 'c2-rake-cost',
      options: o('2', RAKE_TABLE_4, RAKE_SEAT_4, '4.4'),
      correctOptionId: 'c',
      explanation: `4 × 100 ÷ 2 = ${RAKE_TABLE_4} big blinds for the table, ÷ 9 seats = about ${RAKE_SEAT_4} per seat.`,
    },
    {
      id: 'c2a-q9',
      prompt: 'One player at your table plays many hands and calls too much. Which seat do you want?',
      category: 'game_selection', conceptTag: 'seat_selection', reviewTopic: 'c2-game-and-seat-selection',
      options: o(
        'To their right',
        'Directly across the table',
        'As far away as possible',
        'Directly to their left',
      ),
      correctOptionId: 'd',
      explanation: 'Sitting directly to their left lets you act after them on most hands. Check the button and blinds for exceptions.',
    },
    {
      id: 'c2a-q10',
      prompt: 'Which sign usually points to the softer of two tables at the same stakes?',
      category: 'game_selection', conceptTag: 'table_selection', reviewTopic: 'c2-game-and-seat-selection',
      options: o(
        'Many players see flops and call down',
        'Most pots end with one raise',
        'Everyone plays quickly and quietly',
        'The stacks are all short',
      ),
      correctOptionId: 'a',
      explanation: 'Many players calling to the river with weak hands means more chances to win with good hands.',
    },
  ],

  'c2-unit-b': [
    {
      id: 'c2b-q1',
      prompt: `A tight player raises with pairs from 77 to AA, AKs, AQs, AJs, KQs, AKo and AQo: ${TIGHT_PRE} combos. How many remain after a K♠ 8♥ 3♦ flop?`,
      category: 'hand_reading', conceptTag: 'range_board_removal', reviewTopic: 'c2-narrow-ranges',
      options: o('70', '81', String(TIGHT_PRE), String(TIGHT_FLOP)),
      correctOptionId: 'd',
      explanation: `Remove combinations containing a board card. KK and 88 drop to 3 each, AKs to 3, AKo to 9 and KQs to 3. That leaves ${TIGHT_FLOP}.`,
      visual: { type: 'board', heroCards: [], board: ['Ks', '8h', '3d'] },
    },
    {
      id: 'c2b-q2',
      prompt: 'An opponent who always raises sets and two pair on the flop just calls your bet. Which hands does the call make less likely?',
      category: 'hand_reading', conceptTag: 'range_action_filter', reviewTopic: 'c2-narrow-ranges',
      options: o('Their strongest hands', 'Their flush draws', 'Their middle pairs', 'Their straight draws'),
      correctOptionId: 'a',
      explanation: 'If they would raise their strongest hands, a call removes many of them. Draws and middle pairs often just call.',
    },
    {
      id: 'c2b-q3',
      prompt: 'How many combos of ace-king are there in total, suited and offsuit together, with no cards visible?',
      category: 'combos', conceptTag: 'unpaired_combos', reviewTopic: 'c2-combos-and-blockers',
      options: o('4', '12', String(AK_ALL), '6'),
      correctOptionId: 'c',
      explanation: `4 aces × 4 kings = ${AK_ALL}: 4 suited and 12 offsuit.`,
    },
    {
      id: 'c2b-q4',
      prompt: 'An opponent’s range is AA, KK, QQ and AK. You hold A♥ K♦. How many combos of that range can they hold?',
      category: 'combos', conceptTag: 'blocker_count', reviewTopic: 'c2-combos-and-blockers',
      options: o('34', String(BLOCK_RANGE), '24', '18'),
      correctOptionId: 'b',
      explanation: `AA 3 + KK 3 + QQ 6 + AK (3 × 3) 9 = ${BLOCK_RANGE}, down from 34.`,
      visual: { type: 'board', heroCards: ['Ah', 'Kd'], board: [] },
    },
    {
      id: 'c2b-q5',
      prompt: 'Which information is usually the most reliable read on an opponent?',
      category: 'reads', conceptTag: 'betting_pattern_reliability', reviewTopic: 'c2-live-and-online-reads',
      options: o(
        'How fast they click online',
        'Whether their hands shake',
        'Their sizing with hands they showed',
        'What they say to others at the table',
      ),
      correctOptionId: 'c',
      explanation: 'Sizing patterns confirmed at showdown can be checked. Speed, shaking and talk are weak, easy-to-misread clues.',
    },
    {
      id: 'c2b-q6',
      prompt: 'Online, an opponent checks instantly. Why is that a weak clue on its own?',
      category: 'reads', conceptTag: 'timing_tells', reviewTopic: 'c2-live-and-online-reads',
      options: o(
        'Instant checks are against the rules',
        'A player can preselect check',
        'It always means a strong hand',
        'Timing is hidden from the other players at the table',
      ),
      correctOptionId: 'b',
      explanation: 'Many players pre-select check or call, so speed alone says little about their hand.',
    },
    {
      id: 'c2b-q7',
      prompt: 'At a nine-handed table a player has 45% VPIP and 5% PFR over 600 hands. What best describes their preflop play?',
      category: 'stats', conceptTag: 'vpip_pfr_gap', reviewTopic: 'c2-notes-and-stats',
      options: o('Tight and aggressive', 'Tight and passive', 'Loose and aggressive', 'Loose and passive'),
      correctOptionId: 'd',
      explanation: 'A high VPIP means many hands played. A low PFR means few raises, so most of those hands are calls.',
    },
    {
      id: 'c2b-q8',
      prompt: 'A player’s VPIP reads 30% after 50 hands. About how wide is the 95% margin around that figure?',
      category: 'stats', conceptTag: 'stat_sample_size', reviewTopic: 'c2-notes-and-stats',
      options: o(`±${VPIP_500} points`, '±1 point', `±${VPIP_50} points`, '±30 points'),
      correctOptionId: 'c',
      explanation: `1.96 × √(0.3 × 0.7 ÷ 50) is about ${VPIP_50} points. After 500 hands it shrinks to about ${VPIP_500}.`,
    },
    {
      id: 'c2b-q9',
      prompt: 'A recreational player calls too often. Which adjustment usually earns the most against them?',
      category: 'opponents', conceptTag: 'recreational_adjustment', reviewTopic: 'c2-regulars-and-recreational',
      options: o(
        'More bluffs on the scary rivers',
        'More value bets, fewer bluffs',
        'Fewer bets with your good hands',
        'More small re-raises before the flop',
      ),
      correctOptionId: 'b',
      explanation: 'When weaker hands keep calling, value bets can earn more and bluffs succeed less often.',
    },
    {
      id: 'c2b-q10',
      prompt: 'One recreational player repeatedly calls with weak hands. You have no clear reads on the other players. Where should you focus your adjustments?',
      category: 'opponents', conceptTag: 'target_selection', reviewTopic: 'c2-regulars-and-recreational',
      options: o(
        'Toward the recreational player',
        'Toward the best regular at the table',
        'Spread evenly across everyone',
        'Toward whoever won the last pot',
      ),
      correctOptionId: 'a',
      explanation: 'The largest edge is against the player making the largest mistakes. Avoid ego battles with regulars.',
    },
  ],

  'c2-unit-c': [
    {
      id: 'c2c-q1',
      prompt: 'You have 30,000 chips at 1,000/2,000 with a 2,000 big blind ante. What is your M?',
      category: 'tournaments', conceptTag: 'm_ratio', reviewTopic: 'c2-tournament-stages',
      options: o('15', '10', '7.5', M_MID),
      correctOptionId: 'd',
      explanation: `M = 30,000 ÷ (1,000 + 2,000 + 2,000) = ${M_MID}. In big blinds it is 15.`,
    },
    {
      id: 'c2c-q2',
      prompt: 'Your tournament stack falls below 15 big blinds and everyone folds to you on the button. Which option should you consider with a suitable hand?',
      category: 'tournaments', conceptTag: 'short_stack_plan', reviewTopic: 'c2-tournament-stages',
      options: o(
        'Move all in to put pressure on the blinds',
        'Limp to see cheap flops',
        'Play small pairs for sets',
        'Wait for aces only',
      ),
      correctOptionId: 'a',
      explanation: 'A shove can win the blinds immediately. A smaller raise may also work. Check the stacks and payouts before choosing a size.',
    },
    {
      id: 'c2c-q3',
      prompt: 'Final table: stacks 40,000, 25,000 (you), 20,000, 10,000 and 5,000; payouts 35/25/18/12/10%. Ignoring blinds, antes and ties, what win rate do you need to call the 40,000 stack’s all in?',
      category: 'icm', conceptTag: 'icm_covered_call', reviewTopic: 'c2-icm-final-tables',
      options: o('50%', FT_SHORT, FT_BIG, '75.8%'),
      correctOptionId: 'c',
      explanation: `Losing busts you in fifth, so ICM asks for about ${FT_BIG}, far more than the 50% a chip count would ask.`,
    },
    {
      id: 'c2c-q4',
      prompt: 'At a five-handed final table, assume similar pot odds and shoving ranges. Against which shove can you usually call wider?',
      category: 'icm', conceptTag: 'icm_cover_direction', reviewTopic: 'c2-icm-final-tables',
      options: o(
        'One from a stack that covers you',
        'One from a stack you cover',
        'Any all in, the same either way',
        'Only one from the chip leader',
      ),
      correctOptionId: 'b',
      explanation: 'If you cover the player, losing does not end your tournament, so ICM asks for less.',
    },
    {
      id: 'c2c-q5',
      prompt: 'Near the end of a satellite with equal seats, why can a big stack correctly fold pocket aces?',
      category: 'satellites', conceptTag: 'satellite_flat_prize', reviewTopic: 'c2-satellites-and-bounties',
      options: o(
        'Aces lose most all ins',
        'Extra chips add almost nothing',
        'Calling all in breaks satellite rules',
        'Folding wins the blinds back',
      ),
      correctOptionId: 'b',
      explanation: 'Every seat is worth the same. A stack that has nearly won a seat gains almost nothing by winning and can lose the seat by losing.',
    },
    {
      id: 'c2c-q6',
      prompt: 'Ignore ties and pay jumps. You cover a player who shoves. Calling costs 10,000 into 11,500. Their immediate bounty is worth 5,000 chips. What is your break-even win rate?',
      category: 'bounties', conceptTag: 'bounty_price', reviewTopic: 'c2-satellites-and-bounties',
      options: o(BOUNTY_PLAIN, '50%', '30%', BOUNTY_WITH),
      correctOptionId: 'd',
      explanation: `10,000 ÷ (11,500 + 10,000 + 5,000) = ${BOUNTY_WITH}. Without the bounty it would be ${BOUNTY_PLAIN}.`,
    },
    {
      id: 'c2c-q7',
      prompt: 'With four hole cards and five board cards, how many legal five-card combinations can you form in Omaha?',
      category: 'plo', conceptTag: 'omaha_two_and_three', reviewTopic: 'c2-plo-hand-selection',
      options: o('10', '21', String(PLO_SHOWDOWN), '6'),
      correctOptionId: 'c',
      explanation: `6 ways to pick two hole cards × 10 ways to pick three board cards = ${PLO_SHOWDOWN}.`,
    },
    {
      id: 'c2c-q8',
      prompt: 'What is the main weakness of K♥ Q♥ 9♥ 4♥ as a Pot-Limit Omaha starting hand?',
      category: 'plo', conceptTag: 'plo_suit_waste', reviewTopic: 'c2-plo-hand-selection',
      options: o(
        'Its cards are too high to connect',
        'Only two hearts can play',
        'Flushes do not count in Omaha',
        'No pair',
      ),
      correctOptionId: 'b',
      explanation: 'You can use only two hearts. Each additional heart you hold leaves one fewer that could come on the board.',
    },
    {
      id: 'c2c-q9',
      prompt: 'In a 1/2 Pot-Limit Omaha game, you are first to act before the flop. What is the largest raise, stated as a raise-to amount?',
      category: 'plo', conceptTag: 'pot_limit_open', reviewTopic: 'c2-plo-pot-limit-math',
      options: o('5', '6', '9', String(PL_OPEN)),
      correctOptionId: 'd',
      explanation: `Count 2 for the call. The pot would be 5, so the maximum raise is to ${PL_OPEN}.`,
    },
    {
      id: 'c2c-q10',
      prompt: 'In four-card Omaha, you flop a straight draw with 13 outs. How often will at least one of those 13 cards come on the turn or river?',
      category: 'plo', conceptTag: 'omaha_unseen_cards', reviewTopic: 'c2-plo-pot-limit-math',
      options: o(WRAP_RIVER, WRAP_HOLDEM_COUNT, '28.9%', '52%'),
      correctOptionId: 'a',
      explanation: `With four hole cards there are ${OMAHA_UNSEEN_ON_FLOP} unseen cards: 1 − (32/45 × 31/44) is about ${WRAP_RIVER}. ${WRAP_HOLDEM_COUNT} wrongly uses 47.`,
    },
  ],

  'c2-unit-d': [
    {
      id: 'c2d-q1',
      prompt: 'After a great week you want to play twice your normal stakes tonight. Which kind of tilt might this be?',
      category: 'mental_game', conceptTag: 'winning_tilt', reviewTopic: 'c2-tilt-and-reset',
      options: o('Revenge tilt', 'Bad-beat tilt', 'Winning tilt', 'Tired tilt'),
      correctOptionId: 'c',
      explanation: 'Feeling unbeatable after a good run is winning tilt. Bankroll rules, not mood, decide stakes.',
    },
    {
      id: 'c2d-q2',
      prompt: 'You notice a tight jaw and an urge to win a pot back. What is the first step of a reset plan?',
      category: 'mental_game', conceptTag: 'reset_plan', reviewTopic: 'c2-tilt-and-reset',
      options: o(
        'Raise the very next hand',
        'Stop making decisions',
        'Rebuy so you feel safe again',
        'Move up in stakes tonight',
      ),
      correctOptionId: 'b',
      explanation: 'Sit out before the next deal. Step away, breathe and check whether you can think clearly. You can end the session.',
    },
    {
      id: 'c2d-q3',
      prompt: 'Your planned stop time arrives while you are winning in a good game. What does your session plan say?',
      category: 'mental_game', conceptTag: 'stop_time', reviewTopic: 'c2-sleep-and-session-length',
      options: o(
        'Play another hour',
        'Stay until you lose a pot',
        'Double the stakes now',
        'Stop at the planned time',
      ),
      correctOptionId: 'd',
      explanation: 'The stop time protects your decisions whether you are winning or losing.',
    },
    {
      id: 'c2d-q4',
      prompt: 'You slept badly and feel foggy, but a good game is running. What is the better choice?',
      category: 'mental_game', conceptTag: 'fatigue', reviewTopic: 'c2-sleep-and-session-length',
      options: o(
        'Skip the game and rest',
        'Play your usual long session',
        'Play longer to make up time',
        'Play two tables at once',
      ),
      correctOptionId: 'a',
      explanation: 'Fatigue can make mistakes harder to notice. Rest before you consider playing again.',
    },
    {
      id: 'c2d-q5',
      prompt: 'A weekly routine has blocks of 30, 45, 30 and 15 minutes. How much study is that per week?',
      category: 'study', conceptTag: 'weekly_routine', reviewTopic: 'c2-weekly-study-routine',
      options: o('90 minutes', '2 hours', '3 hours', '100 minutes'),
      correctOptionId: 'b',
      explanation: '30 + 45 + 30 + 15 = 120 minutes, which is 2 hours.',
    },
    {
      id: 'c2d-q6',
      prompt: 'How should you choose this week’s study topic?',
      category: 'study', conceptTag: 'study_focus', reviewTopic: 'c2-weekly-study-routine',
      options: o(
        'The newest strategy video',
        'A topic chosen at random',
        'The leak your log shows',
        'Whatever a friend studies',
      ),
      correctOptionId: 'c',
      explanation: 'Study what your own hands and results point to. One focus a week, taken from your play.',
    },
    {
      id: 'c2d-q7',
      prompt: 'In a hand review, what should each decision be judged by?',
      category: 'study', conceptTag: 'review_by_decision', reviewTopic: 'c2-review-with-tools',
      options: o(
        'Whether the pot was won',
        'What you knew at that time',
        'The cards shown at the end',
        'How the rest of the table reacted',
      ),
      correctOptionId: 'b',
      explanation: 'A decision can only use what you knew then. Results and later cards include luck.',
    },
    {
      id: 'c2d-q8',
      prompt: 'Your river call needed 25% and your hand had about 35% against their range. You lost. How do you mark the call?',
      category: 'study', conceptTag: 'result_vs_decision', reviewTopic: 'c2-review-with-tools',
      options: o(
        'A mistake, since it lost',
        'Unclear',
        'A mistake, call less often',
        'A good decision',
      ),
      correctOptionId: 'd',
      explanation: 'Your estimated equity exceeded the price of the call. Review the range you assumed before drawing conclusions from the loss.',
    },
    {
      id: 'c2d-q9',
      prompt: 'Which of these is a process goal?',
      category: 'goals', conceptTag: 'process_goals', reviewTopic: 'c2-process-goals',
      options: o(
        'Review two hands every session',
        'Win 10 buy-ins by the end of this month',
        'Move up one stake by next spring',
        'Finish the calendar year in profit',
      ),
      correctOptionId: 'a',
      explanation: 'Reviewing hands is an action you control. The others depend on luck as well as skill.',
    },
    {
      id: 'c2d-q10',
      prompt: 'Which of these is a warning sign that play may be becoming a problem?',
      category: 'goals', conceptTag: 'responsible_play', reviewTopic: 'c2-process-goals',
      options: o(
        'Keeping a results log',
        'Taking breaks every hour',
        'Borrowing money to play',
        'Setting a stop time',
      ),
      correctOptionId: 'c',
      explanation: 'Borrowing to play is a warning sign. Free help is available at 1-800-MY-RESET in the United States.',
    },
  ],
});

// ─── Final exam: 20 new questions, 5 per unit ───────────────────────────────

export const COURSE2_FINAL_EXAM_QUESTIONS = Object.freeze([
  {
    id: 'c2f-q1',
    prompt: 'Assume a steady win rate of 2 big blinds per 100 hands and a standard deviation of 80 per 100. In the model, how many 100-big-blind buy-ins give roughly 1% risk of ruin?',
    category: 'bankroll', conceptTag: 'risk_of_ruin_bankroll', reviewTopic: 'c2-bankroll-rules',
    options: o(`About ${BI_5_AT_5}`, `About ${BI_5_AT_1}`, 'About 40', `About ${BI_2_AT_1}`),
    correctOptionId: 'd',
    explanation: `80² × ln(100) ÷ (2 × 2) is about ${num(bankrollForRiskOfRuin(2, 80, 0.01), 0)} big blinds, about ${BI_2_AT_1} buy-ins. A smaller edge needs far more.`,
  },
  {
    id: 'c2f-q2',
    prompt: 'Assume each tournament independently gives you a 15% chance to cash. What is the probability of no cashes in the next 20 entries?',
    category: 'bankroll', conceptTag: 'tournament_variance', reviewTopic: 'c2-bankroll-rules',
    options: o('15%', NO_CASH_20, '0.1%', '19.7%'),
    correctOptionId: 'b',
    explanation: `0.85 multiplied by itself 20 times is about ${NO_CASH_20}. Streaks like that are why tournament bankrolls are large.`,
  },
  {
    id: 'c2f-q3',
    prompt: 'A tournament costs 100 + 12. What share of what you pay goes to the house?',
    category: 'rake', conceptTag: 'tournament_fee', reviewTopic: 'c2-rake-cost',
    options: o(FEE_112, '12%', '8.9%', '1.2%'),
    correctOptionId: 'a',
    explanation: `You pay 112 in total and 12 of it is the fee: 12 ÷ 112 = ${FEE_112}.`,
  },
  {
    id: 'c2f-q4',
    prompt: 'You are up 1,050 after 70 hours of play. What is your hourly rate?',
    category: 'results', conceptTag: 'hourly_rate', reviewTopic: 'c2-track-results',
    options: o('7.5', '150', HOURLY, '10.5'),
    correctOptionId: 'c',
    explanation: `1,050 ÷ 70 = ${HOURLY} per hour.`,
  },
  {
    id: 'c2f-q5',
    prompt: 'Your rule: play 2/5 while you hold 25 buy-ins of it, drop to 1/2 below 20. Your bankroll falls to 18 buy-ins of 2/5. What now?',
    category: 'bankroll', conceptTag: 'move_down_rule', reviewTopic: 'c2-move-up-and-down',
    options: o(
      'Keep playing 2/5 to win it back',
      'Take a shot at 5/10',
      'Play 2/5 with a short buy-in',
      'Move down to 1/2',
    ),
    correctOptionId: 'd',
    explanation: 'The bankroll is below the moving-down line, so the plan made in advance moves you to 1/2.',
  },
  {
    id: 'c2f-q6',
    prompt: 'You hold Q♦ and one non-queen. With no board cards visible, how many combinations of pocket queens can an opponent hold?',
    category: 'combos', conceptTag: 'blocker_count', reviewTopic: 'c2-combos-and-blockers',
    options: o('6', '4', String(QQ_WITH_Q), '1'),
    correctOptionId: 'c',
    explanation: `Three queens remain, and three cards make ${QQ_WITH_Q} pairs.`,
  },
  {
    id: 'c2f-q7',
    prompt: 'Assume an 8% three-bet rate. For 30 independent opportunities, what rough 95% margin does the normal approximation give?',
    category: 'stats', conceptTag: 'stat_sample_size', reviewTopic: 'c2-notes-and-stats',
    options: o('±0.8 points', `±${TB_30} points`, '±30 points', '±2 points'),
    correctOptionId: 'b',
    explanation: `The formula gives 1.96 × √(0.08 × 0.92 ÷ 30), or about ${TB_30} points. This approximation can be poor for rare actions in small samples.`,
  },
  {
    id: 'c2f-q8',
    prompt: `On K♠ 8♥ 3♦ 10♣, a raiser needs top pair or better on each street to bet both. Tens check the flop. The remaining hands are KK, 88, AA, AK and KQs. How many combos is that?`,
    category: 'hand_reading', conceptTag: 'range_action_filter', reviewTopic: 'c2-narrow-ranges',
    options: o(String(TWO_BARREL), String(TIGHT_FLOP), '40', '18'),
    correctOptionId: 'a',
    explanation: `KK 3 + 88 3 + AA 6 + AK 12 + KQs 3 = ${TWO_BARREL}.`,
    visual: { type: 'board', heroCards: [], board: ['Ks', '8h', '3d', 'Tc'] },
  },
  {
    id: 'c2f-q9',
    prompt: 'Which note about an opponent will be most useful the next time you play them?',
    category: 'stats', conceptTag: 'factual_notes', reviewTopic: 'c2-notes-and-stats',
    options: o(
      'Bad player who seems to be always bluffing',
      'Lucky tonight, avoid them',
      'Seems nice, talks a lot',
      'Called 3 streets with second pair',
    ),
    correctOptionId: 'd',
    explanation: 'A factual note tells you which hand the player called with. Look for similar situations before you adjust.',
  },
  {
    id: 'c2f-q10',
    prompt: 'A regular keeps re-raising your opens. Course 2’s advice is to:',
    category: 'opponents', conceptTag: 'regular_adjustment', reviewTopic: 'c2-regulars-and-recreational',
    options: o(
      'Avoid an ego battle and play solid',
      'Re-raise every hand to show you will',
      'Bluff them on every river',
      'Leave the table at once',
    ),
    correctOptionId: 'a',
    explanation: 'Use position, stack depth and their likely range to decide how to respond. Frequency alone cannot tell you which hands to re-raise.',
  },
  {
    id: 'c2f-q11',
    prompt: 'Final table: stacks 40,000, 25,000 (you), 20,000, 10,000 and 5,000; payouts 35/25/18/12/10%. Ignoring blinds, antes and ties, what win rate do you need to call the 5,000 stack’s all in?',
    category: 'icm', conceptTag: 'icm_covering_call', reviewTopic: 'c2-icm-final-tables',
    options: o(FT_BIG, '57.3%', FT_SHORT, '40%'),
    correctOptionId: 'c',
    explanation: `You cover that player, so losing leaves you 20,000. ICM asks for about ${FT_SHORT}, against ${FT_BIG} when the leader is the bettor.`,
  },
  {
    id: 'c2f-q12',
    prompt: 'Eleven players compete for ten equal seats. You have 20,000, the leader shoves 25,000, eight stacks have 9,000 each and one has 2,000. Ignoring blinds, antes and ties, what win rate does ICM require to call?',
    category: 'satellites', conceptTag: 'satellite_flat_prize', reviewTopic: 'c2-satellites-and-bounties',
    options: o('50%', '85%', '68.7%', SAT_NEED),
    correctOptionId: 'd',
    explanation: `Your seat is already about ${pct(SAT.seatProbability)} likely, so a call needs about ${SAT_NEED}. No hand is that strong: fold.`,
  },
  {
    id: 'c2f-q13',
    prompt: 'Pot-Limit Omaha at 1/2. The small blind folds and you are in the big blind facing a raise to 7. What is your largest re-raise, as a raise-to amount?',
    category: 'plo', conceptTag: 'pot_limit_reraise', reviewTopic: 'c2-plo-pot-limit-math',
    options: o('14', String(PL_BB), '21', '17'),
    correctOptionId: 'b',
    explanation: `Pot 1 + 2 + 7 = 10. Your call of 5 makes it 15, so you can raise to 7 + 15 = ${PL_BB}.`,
  },
  {
    id: 'c2f-q14',
    prompt: 'How many different four-card starting hands can be dealt in Omaha?',
    category: 'plo', conceptTag: 'omaha_hand_count', reviewTopic: 'c2-plo-hand-selection',
    options: o(PLO_HANDS, '1,326', '6,497,400', '2,598,960'),
    correctOptionId: 'a',
    explanation: `52 choose 4 = ${PLO_HANDS}, compared with 1,326 two-card hands in Hold’em.`,
  },
  {
    id: 'c2f-q15',
    prompt: 'In Omaha, how many cards are unseen after the flop when you count your outs?',
    category: 'plo', conceptTag: 'omaha_unseen_cards', reviewTopic: 'c2-plo-pot-limit-math',
    options: o('47', '46', String(OMAHA_UNSEEN_ON_FLOP), '48'),
    correctOptionId: 'c',
    explanation: `52 − 4 hole cards − 3 flop cards = ${OMAHA_UNSEEN_ON_FLOP}. 47 is the Hold’em count.`,
  },
  {
    id: 'c2f-q16',
    prompt: 'You get angry each time a weaker player wins a pot you think you deserved. Which kind of tilt is this?',
    category: 'mental_game', conceptTag: 'entitlement_tilt', reviewTopic: 'c2-tilt-and-reset',
    options: o('Winning tilt', 'Entitlement tilt', 'Tired tilt', 'Losing tilt'),
    correctOptionId: 'b',
    explanation: 'Feeling that a weaker player is taking “your” pots is entitlement tilt.',
  },
  {
    id: 'c2f-q17',
    prompt: `Assume a win rate of 5 big blinds per 100 hands and standard deviation of 80 per 100. Over 1,500 hands, the approximate 95% range is ${Math.round(WEEK.low)} to ${Math.round(WEEK.high)} big blinds per 100. What does that suggest for weekly goals?`,
    category: 'goals', conceptTag: 'process_goals', reviewTopic: 'c2-process-goals',
    options: o(
      'Set a bigger money target for the week',
      'Set goals about your actions',
      'Stop logging the bad weeks',
      'Play more hours in each week you lose',
    ),
    correctOptionId: 'b',
    explanation: 'One week of results is mostly luck. Goals about what you do are in your control.',
  },
  {
    id: 'c2f-q18',
    prompt: 'Which hands should you pick for review after a session?',
    category: 'study', conceptTag: 'review_selection', reviewTopic: 'c2-review-with-tools',
    options: o(
      'Only your bad beats',
      'Every single hand you chose to fold',
      'Hard or big decisions',
      'Only the pots you won',
    ),
    correctOptionId: 'c',
    explanation: 'Two or three hard or big decisions teach the most. Bad beats alone teach little.',
  },
  {
    id: 'c2f-q19',
    prompt: 'You have had a few drinks and the game looks soft. What fits the lesson on session planning?',
    category: 'mental_game', conceptTag: 'session_readiness', reviewTopic: 'c2-sleep-and-session-length',
    options: o(
      'Skip the game after drinking',
      'Play longer while it is soft',
      'Move up while you feel good',
      'Add a table to see more hands',
    ),
    correctOptionId: 'a',
    explanation: 'Alcohol can impair judgment. Skip the session.',
  },
  {
    id: 'c2f-q20',
    prompt: 'Which statement about finishing Course 2 is true?',
    category: 'goals', conceptTag: 'responsible_play', reviewTopic: 'c2-process-goals',
    options: o(
      'It guarantees a winning year',
      'It removes the need for a bankroll',
      'It teaches skills for making decisions',
      'It means rake no longer matters',
    ),
    correctOptionId: 'c',
    explanation: 'The course teaches decision-making. Results also depend on opponents, rake and luck. No strategy guarantees a profit.',
  },
]);

// ─── Release identity and lookups ───────────────────────────────────────────

export const ALL_COURSE2_QUESTIONS = Object.freeze([
  ...Object.values(COURSE2_UNIT_QUIZ_BANKS).flat(),
  ...COURSE2_FINAL_EXAM_QUESTIONS,
]);

// Part of every saved Course 2 attempt. A change to wording, keys or diagrams
// ships under a new release id; __tests__/academy-course2-content.test.mjs pins it.
export const COURSE2_QUESTION_BANK_VERSION = 'academy-course2-2026-12-27-v1';

const SLOT_BY_TOPIC = new Map(COURSE2_LESSONS.map((lesson) => [lesson.topic, lesson.id]));

for (const question of ALL_COURSE2_QUESTIONS) {
  const slot = SLOT_BY_TOPIC.get(question.reviewTopic);
  if (!slot) throw new Error(`course2QuestionBank: unknown review topic ${question.reviewTopic}`);
  question.reviewLessonId = slot;
  const content = [COURSE2_QUESTION_BANK_VERSION, question.id, question.prompt, question.options];
  question.versionId = `${question.id}@${createHash('sha256').update(JSON.stringify(content)).digest('hex')}`;
}

const QUESTION_BY_ID = new Map(ALL_COURSE2_QUESTIONS.map((question) => [question.id, question]));

export function getCourse2QuestionById(id) {
  return QUESTION_BY_ID.get(id) || null;
}

/** Questions for a Course 2 unit quiz ('c2-unit-a'..) or the final exam ('c2-final'). */
export function getCourse2AssessmentQuestions(targetId) {
  if (targetId === 'c2-final') return COURSE2_FINAL_EXAM_QUESTIONS;
  return (typeof targetId === 'string' && COURSE2_UNIT_QUIZ_BANKS[targetId]) || null;
}

