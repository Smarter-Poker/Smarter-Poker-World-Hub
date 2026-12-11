/**
 * ZERO-TO-HERO POKER ACADEMY - PHASE 3 LESSON CONTENT
 * ═══════════════════════════════════════════════════════════════════════════
 * Phase 3: Preflop Strategy & Core Math (Days 11–16)
 * Courses 3.1 – 3.4 | 20 lessons keyed by topic; lessonRegistry.mjs places each one
 *
 * Plain JS, no JSX. Every pot-odds, outs, combo, EV, implied-odds, and SPR
 * figure is computed dynamically via `pokerMath.js` so prose never drifts
 * from the underlying arithmetic.
 *
 * PROVENANCE:
 *   Authored Poker Foundations Curriculum. Smarter.Poker is play-credit only
 *   with no real-money gambling. Progress is tracked with Mastery %, Badges,
 *   Streaks, Certificates, and Server-Awarded Diamonds.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import {
  UNSEEN_ON_FLOP,
  UNSEEN_ON_TURN,
  bluffBreakEven,
  callEV,
  calledThreeBetPot,
  choose,
  combosWithDead,
  hitByRiver,
  hitOnRiver,
  hitOnTurn,
  impliedOddsNeeded,
  minimumDefenseFrequency,
  num,
  pct,
  priceOfCall,
  requiredEquity,
  ruleOfFour,
  ruleOfTwo,
  stackToPot,
} from '../../../lib/learn/pokerMath.js';

// ─── Pre-Computed Exact Figures From pokerMath.js ───────────────────────────

const TOTAL_COMBOS = choose(52, 2); // 1326
const TOTAL_COMBOS_TEXT = TOTAL_COMBOS.toLocaleString('en-US'); // 1,326
const PAIR_COMBOS = combosWithDead('AA'); // 6
const SUITED_COMBOS = combosWithDead('AKs'); // 4
const OFFSUIT_COMBOS = combosWithDead('AKo'); // 12
const AK_WITH_ACE_BLOCKER = combosWithDead('AK', ['As']); // 12
const AA_WITH_ACE_BLOCKER = combosWithDead('AA', ['As']); // 3
const KK_FULL = combosWithDead('KK'); // 6

const POT_ODDS_THIRD = pct(requiredEquity(1, 3)); // 20%
const POT_ODDS_HALF = pct(requiredEquity(1, 2)); // 25%
const POT_ODDS_TWO_THIRDS = pct(requiredEquity(2, 3)); // 28.6%
const POT_ODDS_FULL = pct(requiredEquity(1, 1)); // 33.3%

const BB_DEFENSE_VS_25 = pct(priceOfCall(1.5, 4)); // 27.3%
const COLD_CALL_VS_25 = pct(priceOfCall(2.5, 4)); // 38.5%
const BB_DEFENSE_VS_30 = pct(priceOfCall(2, 4.5)); // 30.8%

const SQUEEZE_BLUFF_BE = pct(bluffBreakEven(11, 6.5)); // 62.9% (11BB Button squeeze, no blind posted)
const THREE_BET_MDF_SMALL = pct(minimumDefenseFrequency(6.5, 4)); // 38.1%

const FLUSH_TURN = pct(hitOnTurn(9));
const FLUSH_RIVER = pct(hitOnRiver(9));
const FLUSH_BY_RIVER = pct(hitByRiver(9));
const FLUSH_R4 = pct(ruleOfFour(9));
const FLUSH_R2 = pct(ruleOfTwo(9));

const OESD_TURN = pct(hitOnTurn(8));
const OESD_RIVER = pct(hitOnRiver(8));
const OESD_BY_RIVER = pct(hitByRiver(8));
const OESD_R4 = pct(ruleOfFour(8));
const OESD_R2 = pct(ruleOfTwo(8));

const GUTSHOT_TURN = pct(hitOnTurn(4));
const GUTSHOT_RIVER = pct(hitOnRiver(4));
const GUTSHOT_BY_RIVER = pct(hitByRiver(4));
const GUTSHOT_R4 = pct(ruleOfFour(4));
const GUTSHOT_R2 = pct(ruleOfTwo(4));

const SET_TURN = pct(hitOnTurn(2));
const SET_RIVER = pct(hitOnRiver(2));
const SET_BY_RIVER = pct(hitByRiver(2));
const SET_R4 = pct(ruleOfFour(2));
const SET_R2 = pct(ruleOfTwo(2));

const COMBO_DRAW_BY_RIVER = pct(hitByRiver(15));
const COMBO_DRAW_R4 = pct(ruleOfFour(15));

const FLOP_SET_PROB = 1 - choose(48, 3) / choose(50, 3); // about 11.8%
const FLOP_SET_PCT = pct(FLOP_SET_PROB);
const SET_MINE_IMPLIED_EXTRA = num(impliedOddsNeeded(3, 4.5, FLOP_SET_PROB), 1);

const EV_FLUSH_ALLIN_CALL = num(callEV(hitByRiver(9), 150, 50), 1);
const EV_FLUSH_TURN_CALL_HALF = num(callEV(hitOnRiver(9), 150, 50), 1);
const IMPLIED_FLUSH_TURN_HALF = num(impliedOddsNeeded(50, 150, hitOnRiver(9)), 1);

const THREE_BET_POT_9 = calledThreeBetPot(9, 1.5); // 19.5
const SPR_3BET_100 = num(stackToPot(91, THREE_BET_POT_9), 1); // 4.7
const SPR_4BET_100 = num(stackToPot(76, calledThreeBetPot(24, 1.5)), 1); // 1.5
const SPR_SRP_100 = num(stackToPot(97.5, 5.5), 1); // 17.7
const SPR_LIVE_MED = num(stackToPot(188, 27), 1); // 7

import { withTransferExamples } from '../transferExamples.js';
import { PHASE_3_CHOICE_WHY } from '../choiceWhy/phase3.mjs';

export const PHASE_3_LESSONS = withTransferExamples({
  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 3.1: STARTING HAND STRENGTH & THE 169 MATRIX
  // ═════════════════════════════════════════════════════════════════════════

  'read-a-starting-hand-chart': {
    phaseNumber: 3,
    headline: 'Read a Starting-Hand Chart',
    summary:
      'Each square represents two starting ranks. Pairs run down the diagonal. Suited and offsuit versions of a hand sit on opposite sides.',
    workedExample:
      'Find AA on a starting-hand chart, then AKs and AKo. The last two share their ranks but occupy separate cells because only one has matching suits.',
    durationMin: 5,
    sections: [
      {
        heading: 'Turning 1,326 Card Combinations Into One Visual Map',
        paragraphs: [
          `A standard 52-card deck deals ${TOTAL_COMBOS_TEXT} distinct two-card starting combinations. Memorizing ${TOTAL_COMBOS_TEXT} separate hands would be impossible, so poker players compress them into 169 strategically distinct hand classes arranged in a 13x13 grid from aces (top-left) down to deuces (bottom-right).`,
          'Because all four suits are equal in Texas Hold’em, A♠ K♠ plays identically to A♥ K♥ before the flop. Grouping equivalent suit combinations turns chaos into a clean color-coded map.',
        ],
        bullets: [
          `The Diagonal (Top-Left To Bottom-Right): All 13 pocket pairs (AA through 22). Every pocket pair has ${PAIR_COMBOS} exact combinations.`,
          `Upper-Right Triangle (Above The Diagonal): All 78 suited non-pair hands (AKs, QJs, 76s). Each suited hand has only ${SUITED_COMBOS} combinations (one per suit).`,
          `Lower-Left Triangle (Below The Diagonal): All 78 offsuit non-pair hands (AKo, KQo, 72o). Each offsuit hand has ${OFFSUIT_COMBOS} combinations, three times as many as its suited version.`,
        ],
        cards: ['As', 'Ks', 'Ah', 'Kd'],
        mathBox: {
          formula: '13 pairs × 6 + 78 suited × 4 + 78 offsuit × 12',
          inputs: `A pair has ${PAIR_COMBOS} combos, a suited hand ${SUITED_COMBOS} combos and an offsuit hand ${OFFSUIT_COMBOS} combos`,
          result: `${13 * PAIR_COMBOS} + ${78 * SUITED_COMBOS} + ${78 * OFFSUIT_COMBOS} = ${TOTAL_COMBOS_TEXT} total starting hands`,
        },
      },
      {
        heading: 'How To Spot Strong Regions At A Glance',
        paragraphs: [
          'The upper-left corner holds the strongest high-card hands (AA, KK, QQ, AKs, AKo). Moving right along the top row keeps an ace while lowering the kicker (AQs down to A2s). Moving down the diagonal tracks pocket pairs from aces to deuces.',
          'A range is the full set of hands a player would play a certain way in a certain spot, such as every hand you would raise from the button. On a chart, a range is simply the group of shaded cells.',
          'Notice why the upper-right triangle gets shaded much further out than the lower-left triangle on winning charts: suited hands stay playable far longer than offsuit hands, and because offsuit cells contain 12 combos each, adding weak offsuit hands widens your range quickly.',
        ],
        bullets: [
          'Read row-then-column: row A, column K above the diagonal is AKs; row K, column A below the diagonal is AKo.',
          'Check the combo weight: playing just one offsuit cell (12 combos) adds as many hands as three entire suited cells (4 combos each).',
          'Cards you can see change the count. Hold A♠ and only three aces remain for anyone else, so an opponent can have just 3 combinations of AA instead of 6. If the A♥ is also on the board, only 1 combination of AA is left.',
          'Use the Smarter.Poker 169-Hand Matrix Lab in this course to practice clicking zones until reading a chart feels automatic.',
        ],
      },
    ],
    keyTakeaways: [
      `All ${TOTAL_COMBOS_TEXT} starting hands compress cleanly into 169 cells on a 13x13 grid.`,
      `Diagonal = pocket pairs (${PAIR_COMBOS} combos each); upper-right = suited (${SUITED_COMBOS} combos); lower-left = offsuit (${OFFSUIT_COMBOS} combos).`,
      'Offsuit hands occur 3 times more often than suited hands, so leaks in the lower-left triangle cost far more chips over time.',
    ],
    mythBuster: {
      myth: 'Every square in a poker hand chart happens equally often at the table.',
      truth: `Not even close. You are dealt AKo (${OFFSUIT_COMBOS} combos) three times as often as AKs (${SUITED_COMBOS} combos) and twice as often as pocket aces (${PAIR_COMBOS} combos).`,
    },
    beginnerTrap:
      'Confusing the upper-right suited triangle with the lower-left offsuit triangle and accidentally opening hands like J8o or Q7o from early position because they looked near the middle of a chart.',
    proTip:
      'When glancing at any preflop range chart, find three anchor points first: the lowest pocket pair, the lowest suited ace and the weakest offsuit broadway hand that is shaded. Those three cells let you rebuild most of the range from memory.',
    lingoSlugs: ['combo', 'range', 'vpip'],
    quickCheck: {
      prompt: 'What does the last letter in AKs tell you?',
      options: [
        'The ace and king form a pair.',
        'The two cards have different suits.',
        'The ace and king share a suit.',
      ],
      answerIndex: 2,
      feedback: 'AKs means the ace and king share a suit. An ace and king of different suits appear in the AKo square.',
    },
  },

  'compare-starting-hands': {
    phaseNumber: 3,
    headline: 'Compare Starting Hands',
    summary:
      'A pair is already made. High cards can make strong pairs, while close ranks and matching suits can help make straights and flushes.',
    workedExample:
      'Compare a pair of aces with seven-two in different suits. The aces start with a made pair. Seven-two usually needs more help from the board.',
    durationMin: 6,
    sections: [
      {
        heading: 'Grouping The 169 Matrix Into 5 Playable Tiers',
        paragraphs: [
          'Winning beginners do not guess hand strength from scratch every deal. They sort their two hole cards into one of five tiers before checking their seat at the table.',
          'Each tier has a different job: some hands can build big pots right away, some play well in position against several opponents, and the bottom tier is usually folded.',
          'The lists for Tiers 1 through 4 below are complete, so you can count them: every starting hand not named there is Tier 5.',
          'Charts and lists use range shorthand. A dash covers every hand between its two ends. With pairs, TT-88 means TT, 99 and 88. When the first card stays the same, the second card walks down: AQs-ATs means AQs, AJs and ATs. When both cards drop together, the dash walks down a run of connected cards: JTs-76s means JTs, T9s, 98s, 87s and 76s. A plus sign means that hand and every better one in the same line: 66+ means 66 through AA, A7s+ means A7s, A8s, A9s, ATs, AJs, AQs and AKs, and AQ+ with no letter means AQ and AK, suited and offsuit.',
        ],
        bullets: [
          'Tier 1 - Premium Hands (about 3% of hands): AA, KK, QQ, JJ, AKs, AKo. Raise from every seat; these hands are usually glad to play big pots.',
          'Tier 2 - Strong Broadways & High Pairs (about 7%): TT-88, AQs-ATs, KQs-KTs, QJs, QTs, JTs, AQo, AJo, KQo. Opens from every seat at a six-player table; strong enough to call or 3-bet (re-raise a raise, from Lesson 2.1.2) depending on seat.',
          'Tier 3 - Solid Playables (about 11%): 77, 66, A9s-A6s, K9s, K8s, Q9s, J9s, T9s, 98s, ATo-A8o, KJo, KTo, QJo, QTo, JTo. The pairs, the suited hands, ATo, KJo and QJo open from middle position; almost all of Tier 3 opens from the cutoff, and all of it on the button.',
          'Tier 4 - Speculative & Late-Position Hands (about 15%): 55-22, A5s-A2s, K7s-K2s, Q8s-Q4s, J8s-J6s, T8s, T7s, 97s, 87s, 86s, 76s, 75s, 65s, 54s, A7o, K9o, Q9o, J9o, T9o, 98o. Best in the cutoff and on the button, or when stacks are deep enough that hitting a straight, flush or set can win a big pot.',
          'Tier 5 - Weak Hands & Usual Folds (about 64%): Everything else. Examples: offsuit weak aces (A6o-A2o), disconnected hands (K5o, Q4o, J3o, 94o, 72o). Fold these in almost every spot. The exceptions come later in this phase: a free check in the big blind, a few of the best Tier 5 hands (such as A6o-A2o and small suited connectors like 64s) that become raises on the button when everyone folds to you (Lesson 3.2.4), and some wider play from the blinds (Lessons 3.2.5 and 3.3.3).',
        ],
        cards: ['Ah', 'Ad', 'Ks', 'Qs'],
      },
      {
        heading: 'Why Tier Boundaries Shift With Your Seat',
        paragraphs: [
          'Your hand tier never changes, but how many tiers you unlock expands as you move closer to the dealer button. Under the gun (UTG) at a six-player table unlocks Tiers 1 and 2, every Tier 3 pair and suited hand except K8s, and a few Tier 4 hands such as 55 and A5s. On the button, you unlock Tiers 1 through 4 plus a handful of the best Tier 5 hands. Course 3.2 lists the exact hands for each seat.',
          'Tier 5 stays folded in almost every seat. Cutting out Tier 5 calls is one of the fastest ways to stop losing chips at low-stakes tables.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN'],
          label: 'Tier Unlocks Expand Clockwise',
          note: 'UTG plays Tiers 1-2 plus part of Tier 3; BTN unlocks Tiers 1-4 plus a few Tier 5 hands; Tier 5 folds almost everywhere.',
        },
      },
    ],
    keyTakeaways: [
      'Sort every starting hand into one of 5 tiers before looking at the chips.',
      'Tier 1 (AA-JJ, AK) plays aggressively from every seat; Tier 5 (about 64% of all hands) is a fold from almost every seat.',
      'Speculative hands (small pairs, suited connectors, suited wheel aces) belong mostly in late position where you see how opponents act first.',
    ],
    mythBuster: {
      myth: 'Any ace or any two face cards is automatically a strong hand worth playing from any seat.',
      truth: 'Offsuit weak aces like A6o and offsuit ragged kings like K7o sit firmly in Tier 5 from early and middle seats because they get dominated whenever they make top pair.',
    },
    beginnerTrap:
      'Over-valuing offsuit broadway traps like KJo, QJo, or ATo from under the gun, where facing a 3-bet forces you to fold or lose chips out of position.',
    proTip:
      'When you look down at two cards, name the tier silently in one second ("Tier 2" or "Tier 5"). Fast categorization prevents emotional calls when you are bored.',
    lingoSlugs: ['range', 'rfi', 'in-position'],
    quickCheck: {
      prompt: 'Which hand already has a pair before any shared cards appear?',
      options: [
        'Ace of hearts and ace of clubs',
        'Seven of hearts and two of clubs',
        'Ace of hearts and king of hearts',
      ],
      answerIndex: 0,
      feedback: 'A pair needs two cards of the same rank. Matching suits alone do not make a pair.',
    },
  },

  'connected-cards': {
    phaseNumber: 3,
    headline: 'Look for Connected Cards',
    summary:
      'Matching suits create flush possibilities. Nearby ranks create straight possibilities. Check the ranks and your position before deciding to enter.',
    workedExample:
      'Eight-seven of hearts can make a flush with three more hearts. It can also make a straight on a board containing six, nine and ten.',
    durationMin: 6,
    sections: [
      {
        heading: 'The Real Math Behind "They Were Suited!"',
        paragraphs: [
          'First, one new word. Equity is your share of the pot based on how often your hand would win if all five shared cards were dealt and nobody folded. A hand with 48% equity against another hand would win about 48 times in 100 such deals.',
          'Every poker room hears the same justification after a bad call: "I had to call, they were suited!" In reality, turning an offsuit hand into a suited hand adds only about 2 to 3 percentage points of preflop equity against a random hand (a little more for weak hands). For eight-seven, that is roughly the difference between winning 45% and 48% of the time.',
          'Why is the raw boost so modest? Because you flop a completed flush less than 1% of the time (about 0.84%), and even when you flop a four-card flush draw (about 10.9% of flops), you still need one of the 9 unseen cards of your suit to arrive. Cards that complete your hand like this are called outs; Course 3.4 teaches how to count them.',
        ],
        bullets: [
          `Once you do flop a flush draw (9 outs), your chance to complete it by the river is ${FLUSH_BY_RIVER} (${FLUSH_TURN} on the turn alone).`,
          'The real gift of suitedness is playability: even a backdoor flush draw (three cards of your suit after the flop, needing both the turn and river) gives you a reason to continue on flops where an offsuit hand must fold.',
          'Nut flush potential matters a lot: A5s can win a big pot with the ace-high flush, whereas 74s risks losing a stack to a higher flush.',
        ],
        cards: ['As', '5s', '9h', '8h'],
        mathBox: {
          formula: 'Chance to complete a flopped flush draw by the river = 1 − (38/47 × 37/46)',
          inputs: `9 unseen cards of your suit, with ${UNSEEN_ON_FLOP} unseen cards on the flop and ${UNSEEN_ON_TURN} on the turn`,
          result: `${FLUSH_BY_RIVER} by the river (${FLUSH_TURN} on the turn alone)`,
        },
      },
      {
        heading: 'Connectivity & Gap Penalties',
        paragraphs: [
          'Connected cards like 9♠ 8♠ can flop a made straight on four different rank combinations (Q-J-T down to 7-6-5), whereas a two-gapper like 9♠ 6♠ flops a straight on only two (T-8-7 and 8-7-5) and more often ends up with a fragile inside straight draw that only one rank completes (a gutshot).',
          'Middle suited connectors (T9s, 98s, 87s, 76s) work best in position with deep stacks (80BB+) so you can win a big pot when you make a well-hidden straight or two pair.',
        ],
        bullets: [
          'Zero-gap connectors (JTs, T9s, 98s, 87s) flop the most open-ended straight draws, where either of two ranks (8 cards) completes the straight.',
          'High cards still outrank connectivity: KQo has clearly more raw equity than 76s.',
          'Weak suited hands like 93s or J3s rarely make a straight, and their flushes and pairs are often second best. Keep folding them.',
        ],
      },
    ],
    keyTakeaways: [
      'Suitedness adds only about 2 to 3 percentage points of preflop equity, never enough to turn weak hands like Q3s or J4s into good ones.',
      'Suitedness shines through postflop playability: flush draws, backdoor draws, and chances to bet with a draw that can still improve.',
      'Suited aces (A5s-A2s) and zero-gap suited connectors (JTs-76s) beat ragged suited hands because they make nut flushes and clean straights.',
    ],
    mythBuster: {
      myth: 'Any two suited cards (like K3s or 83s) are worth calling a raise because you can hit a flush.',
      truth: 'You flop a flush under 1% of the time and a flush draw only about 11% of the time. Calling raises with disconnected suited rags loses chips whenever you flop a weak pair or miss.',
    },
    beginnerTrap:
      'Calling 3-bets out of position with hands like 65s or Q8s purely because they are suited, then check-folding 70%+ of flops.',
    proTip:
      'Think of suitedness as a tie-breaker that upgrades a borderline playable hand (like A5o becoming A5s, or KTo becoming KTs), not as something that turns a weak hand into a good one.',
    lingoSlugs: ['equity', 'backdoor-draw', 'implied-odds'],
    quickCheck: {
      prompt: 'You have the eight and seven of hearts. Which flop gives you a straight?',
      options: [
        'Two, three and four',
        'Six, nine and ten',
        'Nine, jack and king',
      ],
      answerIndex: 1,
      feedback: 'Put the ranks in order. Six, seven, eight, nine and ten form five consecutive ranks.',
    },
  },

  'second-best-pair': {
    phaseNumber: 3,
    headline: 'When a Pair Is Second Best',
    summary:
      'Two players can pair the same high card. If one holds ace-king and the other ace-five, the king often decides who wins.',
    workedExample:
      'You hold ace-five and your opponent holds ace-king. On ace-nine-three-two-eight with no flush, both have a pair of aces. The king beats your kicker.',
    durationMin: 6,
    sections: [
      {
        heading: 'What Domination Means At The Table',
        paragraphs: [
          'A hand is dominated when your opponent shares your high card but holds a bigger kicker: for example, your A♦ 5♣ versus their A♠ Q♠, or your K♥ 8♦ versus their K♠ J♠.',
          'Before the flop, A5o wins only about 28% of the time against AQ (counting split pots as half), roughly 5 to 2 against. Worse, the flop disguises your danger: when the flop comes A♣ 9♦ 3♠, you are pleased to see top pair, while your opponent holds the same pair with a better kicker.',
        ],
        bullets: [
          'When you are dominated and miss the flop, you fold and lose a small pot.',
          'When you are dominated and hit your ace or king, you often lose a big pot because you cannot easily fold top pair.',
          'If a five comes on the turn, your aces and fives take the lead. A queen on the river can put the other player back ahead.',
        ],
        cards: { hero: ['Ad', '5c'], board: ['Ac', '9d', '3s'], villain: ['As', 'Qs'] },
        mathBox: {
          formula: 'Chance the turn is a five when both hands are shown',
          inputs: 'Seven cards are known: both players’ four private cards and the three flop cards. Three fives remain among 45 unseen cards.',
          result: `3 ÷ 45 = ${pct(3 / 45)}. That is the chance of turning a five. The river can still change the winner.`,
        },
      },
      {
        heading: 'Reverse Implied Odds: Winning Small Pots, Losing Giant Ones',
        paragraphs: [
          'Implied odds measure the extra chips you expect to win on later betting rounds when you hit your hand (Lesson 3.4.4 puts numbers on this). Reverse implied odds are the mirror image: the extra chips you expect to lose when you make a good-looking second-best hand.',
          'Offsuit broadway hands (KTo, QTo, JTo against early raises) and weak offsuit aces (A8o-A2o) carry heavy reverse implied odds. By contrast, a small pocket pair like 55 has clean implied odds: either you flop a set (three of a kind using your pair) and can win a big pot, or you miss and fold cheaply.',
        ],
        bullets: [
          'Ask before calling a raise: "If I hit top pair, will I be happy playing a big pot?" If the answer is no, fold preflop.',
          'Against an under-the-gun raise, hands like A9o, KJo, and QJo are classic domination traps.',
          'Both suited and offsuit A-5 make a wheel on a 2-3-4 flop. With A♠ 5♠, three shared spades can also give you an ace-high flush. With A♠ 5♦, you need four shared spades for that flush.',
        ],
      },
    ],
    keyTakeaways: [
      'Domination happens when an opponent shares your high card with a stronger kicker (A5o vs AQ, K8o vs KJ).',
      'Hands with high reverse implied odds win small pots when ahead and lose big pots when behind.',
      'Folding dominated offsuit aces (A8o-A2o) and weak kings (K9o-K2o) against raises saves more chips than almost any postflop trick.',
    ],
    mythBuster: {
      myth: 'Calling a raise with A7o is fine because if an ace flops, you have top pair.',
      truth: 'When an ace flops against a tight raiser, top pair with a 7 kicker is often behind AK, AQ, AJ and AT. You then either pay off or fold the very pair you called to make.',
    },
    beginnerTrap:
      'Calling raises in early or middle position with A9o, KTo, or QJo and then getting stacked whenever top pair hits the board.',
    proTip:
      'Compare how clean your postflop decisions will be: 77 and 87s know immediately where they stand on an A-K-4 flop, whereas A6o gets lured into paying off three streets.',
    lingoSlugs: ['reverse-implied-odds', 'implied-odds', 'cold-call'],
    quickCheck: {
      prompt: 'You have ace-five. An opponent has ace-king. The board is ace-nine-three-two-eight, with no flush. Who wins?',
      options: [
        'Ace-five',
        'Ace-king',
        'The players split the pot',
      ],
      answerIndex: 1,
      feedback: 'Both players pair the ace. The king is the highest different card in their best five-card hands.',
    },
  },

  'fold-and-wait': {
    phaseNumber: 3,
    headline: 'Fold and Wait for a Better Spot',
    summary:
      'Folding before the flop is a normal part of poker. The decision depends on your cards, seat, stack and the action ahead of you.',
    workedExample:
      'A player raises before your turn and you hold seven-two in different suits. Folding keeps your remaining chips for another deal.',
    durationMin: 5,
    sections: [
      {
        heading: 'The VPIP Range Most Winning Players Keep',
        paragraphs: [
          'VPIP (from Lesson 2.1.5) stands for voluntarily put money in pot (also said as chips in pot): the percentage of hands where you choose to call or raise before the flop (posting a blind or checking for free in the big blind does not count).',
          'At a standard 6-max table, strong tight-aggressive (TAG) players run a VPIP around 22% to 26%. At a 9-max full-ring table, they sit around 17% to 21%. That means roughly three out of every four hands go straight into the muck before you spend a single voluntary chip.',
        ],
        bullets: [
          'Playing 50% of hands means many of your hands come from Tier 5 and start behind before the flop.',
          'Every fold of a hand that loses chips on average (like J5o or Q7o) is a good decision: over hundreds of hands, those folds save chips.',
          'Tight preflop discipline also builds table image: when you finally enter a pot, opponents respect your raises.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          label: 'Healthy 6-Max TAG Baseline',
          note: 'Fold about 74%-78% of hands preflop overall; enter about 22%-26% aggressively with clear seat discipline.',
        },
      },
      {
        heading: 'Using Folding Time Like A Pro',
        paragraphs: [
          'Beginners feel bored when they fold four hands in a row, so they invent excuses to play T7o. Winning players use the hands they fold to gather free information.',
          'Watch who open-limps, who calls three streets with middle pair, and who folds every time someone 3-bets. That information pays off the next time you pick up a Tier 1 or Tier 2 hand.',
        ],
        bullets: [
          'Track who plays too many hands (calling stations) so you value-bet more against them later.',
          'Spot who rarely raises without a strong hand (nits) so you steal their blinds and fold easily when they wake up.',
          'Practice tight preflop discipline risk-free at Smarter.Poker play-credit Club Arena tables before ever playing live.',
        ],
      },
    ],
    keyTakeaways: [
      'Winning 6-max TAG players voluntarily enter roughly 22%-26% of hands (folding about 75% preflop); 9-max players enter about 17%-21%.',
      'Folding a losing starting hand is a profitable, skill-based play, not passive weakness.',
      'Spend your folded hands profiling opponents so every pot you do enter starts with both card advantage and read advantage.',
    ],
    mythBuster: {
      myth: 'You cannot win at poker if you fold 75% of your hands because the blinds will eat your stack.',
      truth: 'In cash games, the blinds move slowly enough that one solid value pot pays for dozens of orbits. Losing chips with dominated Tier 5 hands drains a stack much faster than posting blinds.',
    },
    beginnerTrap:
      'Playing "boredom hands" after being card-dead for 20 minutes. The deck has no memory and does not owe you a lucky flop with Q6o.',
    proTip:
      'Measure your session by decision quality, not hands played. Folding 12 weak hands in a row is 12 good decisions in a row.',
    lingoSlugs: ['vpip', 'expected-value', 'range'],
    quickCheck: {
      prompt: 'You hold seven-two in different suits and face a raise. What happens to your remaining chips if you fold?',
      options: [
        'They stay in your stack.',
        'They go into the pot.',
        'They move to the next player.',
      ],
      answerIndex: 0,
      feedback: 'Folding gives up this hand. Chips already in the pot stay there, and you keep the chips still in front of you.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 3.2: WINNING PREFLOP OPENING (RFI BY SEAT)
  // ═════════════════════════════════════════════════════════════════════════

  'be-first-to-raise': {
    phaseNumber: 3,
    headline: 'Be First to Raise',
    summary:
      'When everyone folds to you, raising can win the blinds immediately or build a pot with a strong hand. Think about what a call would achieve before putting chips in.',
    workedExample:
      'Everyone folds to you and you hold two queens. A raise asks anyone who wants to continue to put more chips into a pot you often lead.',
    durationMin: 5,
    sections: [
      {
        heading: 'The 3 Mathematical Reasons Open-Limping Loses Chips',
        paragraphs: [
          'Open-limping means being the first player to voluntarily enter the pot by merely calling 1BB instead of raising. It feels cheap and safe, which is why recreational players like it, and why most coaches tell beginners not to do it.',
          'Every time you open-limp, you surrender all three core edges of poker before the flop is even dealt:',
        ],
        bullets: [
          '1. Zero Fold Equity: Fold equity is the extra chance to win because everyone else folds. Raising first in (RFI) lets you win the blinds right now, usually with no rake taken and no showdown needed. A limp cannot win the pot before the flop, because the big blind can always check.',
          '2. Multiway Equity Collapse: Limping invites more players to see a cheap flop. AJo wins about 64% of the time against one random hand, but only about 29% when four random hands see the flop with it, and the big blind sees a free flop with any two cards.',
          '3. Surrendered Initiative & Capped Range: By limping, you hand the betting lead away and show a capped range, meaning a range that is missing the strongest hands (you would have raised those). Alert players behind you often attack your limp with an isolation raise (a raise over limpers, from Lesson 2.1.2) and play in position against you.',
        ],
        cards: ['Ac', 'Jd'],
        mathBox: {
          formula: 'Break-even fold rate = Risk / (Risk + Blinds you win)',
          inputs: 'Open to 2.5BB to win the 1.5BB already in the blinds',
          result: `2.5 / (2.5 + 1.5) = ${pct(bluffBreakEven(2.5, 1.5))}. If both blinds fold that often, the raise profits from folds alone, and you still hold real cards with equity when someone calls.`,
        },
      },
      {
        heading: 'What About Limping Behind Or Completing The Small Blind?',
        paragraphs: [
          'There is a small exception for advanced play: "over-limping" (calling behind 2+ existing limpers with a tiny pocket pair like 33 when a raise behind you is unlikely) or occasionally completing in the small blind in specific formats.',
          'Even in those spots, beginners win more by sticking to a simple raise-or-fold rule whenever action folds to them. If your hand is good enough to play, it is good enough to raise.',
        ],
        bullets: [
          'First to enter the pot? Raise first in (RFI) or fold; do not open-limp.',
          'Limping pocket aces to "be sneaky" usually backfires: you let several players in cheaply against your best hand and fail to build a pot.',
          'Raising with every playable hand disguises your strongest hands because your KQs, 88, and AA all start with the exact same open size.',
        ],
      },
    ],
    keyTakeaways: [
      'Do not open-limp: when folded to you, either raise first in (RFI) or fold.',
      'Raising creates fold equity, thins the field so your equity holds up, and gives you postflop betting initiative.',
      'Using one consistent raise size hides whether you hold AA or T9s.',
    ],
    mythBuster: {
      myth: 'Limping lets me "see a cheap flop" and fold if I miss without risking much.',
      truth: 'Limping lets the big blind see a free flop, invites isolation raises from position, and keeps pots tiny when you actually hit a strong hand. Cheap flops with weak equity lose chips steadily.',
    },
    beginnerTrap:
      'Open-limping AA or KK from early position hoping someone raises behind you, only for four players to limp along and crack your aces with 96o on a 9-6-2 flop.',
    proTip:
      'Tape a mental sticky note over the Call button whenever nobody has entered the pot before you: raise or fold only.',
    lingoSlugs: ['rfi', 'fold-equity', 'isolation-raise', 'capped-range'],
    quickCheck: {
      prompt: 'Everyone folds to you. You raise with two queens and both blinds fold. Who wins?',
      options: [
        'You win the pot now.',
        'The big blind wins because they posted more.',
        'The dealer must deal a flop first.',
      ],
      answerIndex: 0,
      feedback: 'When everyone else folds, the last player with cards wins the pot. No flop is needed.',
    },
  },

  'open-early-position': {
    phaseNumber: 3,
    headline: 'Starting From Early Position',
    summary:
      'With several players still to act, someone may wake up with a strong hand. Begin with hands that can stand up to a raise.',
    workedExample:
      'From the earliest seat you have king-eight of different suits. Five people behind you could hold a stronger king or a pair. You can pass on this hand.',
    durationMin: 5,
    sections: [
      {
        heading: 'Why Under The Gun Demands Strict Discipline',
        paragraphs: [
          'When you sit under the gun (UTG) at a 6-max table, five players still wait behind you with unseen cards (eight players at a 9-max table). Every extra player behind you raises the chance that someone woke up with QQ+, AK, or another strong hand ready to 3-bet you.',
          'Even when someone just calls from the cutoff or button, you will play the flop, turn, and river out of position (OOP), acting first with less information on every street.',
        ],
        bullets: [
          '6-Max UTG RFI Core (about 15% of hands, full list): Pairs 55+, Suited Broadways (AKs, AQs, AJs, ATs, KQs, KJs, KTs, QJs, QTs, JTs), Offsuit High Broadways (AKo, AQo, AJo, KQo), Suited Aces (A9s-A2s), and top suited connectors (K9s, Q9s, J9s, T9s, 98s).',
          '9-Max UTG RFI Core (about 11%-13%): Tighten further: drop 66, 55, AJo, A7s, A6s, Q9s, J9s, T9s, and 98s so your early opens hold up against eight players.',
          'Notice what is missing from UTG: ATo-A2o, KJo, KTo, QJo, JTo, and low offsuit hands. Each of those is a fold from UTG.',
        ],
        cards: ['Ah', 'Js', 'Kd', 'Qd'],
        tableHighlight: {
          seats: ['UTG', 'UTG+1'],
          label: 'Early Position RFI (about 15% at 6-Max, about 12% at 9-Max)',
          note: 'High cards, strong pairs, and clean suited broadways only. Avoid dominated offsuit traps.',
        },
      },
      {
        heading: 'How A Tight UTG Range Makes Postflop Easy',
        paragraphs: [
          'When you open a tight core of about 15% from UTG, your range does well on high-card flops (A-high, K-high, Q-high). Thoughtful opponents know your range is full of AA, KK, QQ, AK, and AQ, so they respect your continuation bets (c-bets, from Lesson 2.1.3).',
          'You also avoid many reverse-implied-odds spots because your aces and kings come with big kickers.',
        ],
        bullets: [
          'At 6-max, opening about 15% means roughly 200 of the 1,326 total starting combinations.',
          'If you face a 3-bet after opening UTG, a strong core means you have plenty of hands that can comfortably call or 4-bet (re-raise the 3-bet) without guessing.',
        ],
      },
    ],
    keyTakeaways: [
      'Open about 15% of hands from 6-max UTG (about 12% at 9-max) because the most players act behind you.',
      'Anchor your UTG core on 55+, suited broadways, suited aces, AKo-AJo, and KQo.',
      'Folding KJo, QJo, and ATo from UTG prevents the most expensive out-of-position domination traps.',
    ],
    mythBuster: {
      myth: 'Opening ATo or KJo from under the gun is standard tight poker.',
      truth: 'At a tough 6-max or 9-max table, KJo and ATo from UTG sit right on the dominated edge. Folding them UTG and opening them from middle position or the cutoff saves chips.',
    },
    beginnerTrap:
      'Opening small pairs (55-22) and weak suited aces (A7s-A6s) from 9-max UTG at aggressive tables where frequent 3-bets force you to fold your equity before seeing a flop.',
    proTip:
      'Visualize the UTG block on the 13x13 grid as a compact block in the upper-left corner: everything stays clustered near the aces, kings, and queens.',
    lingoSlugs: ['rfi', 'out-of-position', 'range-advantage'],
    quickCheck: {
      prompt: 'Why be selective in the first seat before the flop?',
      options: [
        'The first seat receives fewer cards.',
        'Only the button may fold.',
        'Many players can still call or raise.',
      ],
      answerIndex: 2,
      feedback: 'Each player behind you still gets a decision. Someone may have a stronger hand or raise the price.',
    },
  },

  'open-middle-position': {
    phaseNumber: 3,
    headline: 'Add Hands in Middle Position',
    summary:
      'Fewer players remain behind you in middle position. Some pairs and high suited cards become easier to play when the action folds to you.',
    workedExample:
      'You have two nines in the hijack at a nine-player table and everyone before you has folded, so only four players are left to act. Compare this spot with holding nines under the gun, where eight other people still act after you.',
    durationMin: 5,
    sections: [
      {
        heading: 'Expanding Smoothly From About 15% To About 20%-24%',
        paragraphs: [
          'At a 6-max table, the hijack (HJ) is two seats to the right of the button, so only four players remain behind you. At a 9-max table, the middle seats act after the early seats, so when the early seats have already folded, you are less likely to run into a very strong hand.',
          'Now you expand your opening core outward by one clean layer on the 13x13 matrix, moving from about 15% to about 20%-24% of starting hands.',
        ],
        bullets: [
          'Pairs Unlocked: Add 44 and 33 (expanding down the pair diagonal from 55+; add 22 in the cutoff or at very passive tables).',
          'Suited Kings, Queens, Jacks & Tens Unlocked: Add K8s, K7s, Q8s, J8s, and T8s: suited cards that play well after the flop.',
          'Suited Connectors & One-Gappers Unlocked: Add 97s, 87s, 76s, 65s, and 54s.',
          'Offsuit Additions: Add ATo, KJo, and QJo cautiously, still keeping weaker offsuit aces (A9o-A2o) and weak kings (K9o-K2o) in the fold pile.',
        ],
        cards: ['8s', '7s', '4d', '4c'],
        tableHighlight: {
          seats: ['MP', 'HJ'],
          label: 'Middle Position And Hijack RFI (about 20%-24%)',
          note: 'Fewer players left to wake up with a strong hand: expand down the pair diagonal and the suited right edge.',
        },
      },
      {
        heading: 'Why Suited Hands Expand Faster Than Offsuit Hands',
        paragraphs: [
          'Notice the pattern as your range widens from UTG to the hijack: you add 10 new suited hands (K8s, K7s, Q8s, J8s, T8s, 97s, 87s, 76s, 65s, 54s) alongside 44-33, and only three high offsuit broadways (ATo, KJo, QJo).',
          'Each suited cell adds only 4 combos, and those hands keep winning chances on the turn and river through flush and straight draws, so they perform far better than offsuit filler when called by the cutoff, button, or big blind.',
        ],
        bullets: [
          'Watch the players on your left (CO and BTN): if they 3-bet aggressively, stay closer to about 19% from HJ.',
          'If CO and BTN are passive folders, comfortably open the full hijack range of about 22%.',
        ],
      },
    ],
    keyTakeaways: [
      'The hijack and middle position expand your RFI range to about 22% (20%-24%) because fewer players act behind you.',
      'Expand along the pocket-pair diagonal (adding 44-33), suited upper-right cells (K8s-K7s, Q8s, J8s, T8s, 97s, 87s, 76s, 65s, 54s), and ATo/KJo/QJo.',
      'Keep folding dominated offsuit traps like A8o, K9o, and Q9o from middle position.',
    ],
    mythBuster: {
      myth: 'Once UTG folds, you can open any two picture cards or any ace from middle position.',
      truth: 'Four players still sit behind the hijack (including the button and both blinds). Opening weak offsuit aces like A6o from HJ still runs into cutoff and button 3-bets and big blind defenses.',
    },
    beginnerTrap:
      'Forgetting to notice who sits on the button and in the cutoff: opening wide speculative hands like 76s from HJ when a very aggressive 3-bettor sits directly on your left.',
    proTip:
      'Think of seat expansion like peeling an onion from the upper-left corner of the 13x13 grid: each seat closer to the button peels back one thin, predictable ring.',
    lingoSlugs: ['rfi', 'range', 'combo'],
    quickCheck: {
      prompt: 'You have two nines. What changes when three players are left to act instead of eight?',
      options: [
        'A nine is more likely to come on the flop.',
        'Fewer players can come in behind you.',
        'Your pair now beats two tens.',
      ],
      answerIndex: 1,
      feedback: 'Your cards have the same rank in either seat. What changes is how many opponents can respond.',
    },
  },

  'open-late-position': {
    phaseNumber: 3,
    headline: 'Open From Late Position',
    summary:
      'Near the button, you often get to act last after the flop. This makes some hands playable that you would fold from an earlier seat.',
    workedExample:
      'You are on the button with ace-seven suited and everyone folds to you. Consider a raise, then plan what to do if a blind re-raises.',
    durationMin: 6,
    sections: [
      {
        heading: 'Why The Cutoff And Button Can Open More Hands',
        paragraphs: [
          'When action folds to you in the cutoff (CO), only three players remain behind you. When action folds to you on the button (BTN), only the two blinds remain, and if either blind calls, you act last on the flop, turn, and river.',
          'Acting last on every postflop street lets you win more of your equity (you see free cards and avoid tough guesses), bluff when opponents show weakness, control pot size with medium pairs, and bet thin value cleanly. A late-position raise made mainly to win the blinds is called a steal.',
        ],
        bullets: [
          'Cutoff (CO) RFI (about 27%-30%, full list): All pocket pairs (22+), all suited Aces (A2s+), suited Kings down to K5s (KQs-K5s), suited Queens down to Q7s (QJs-Q7s), suited Jacks down to J7s (JTs-J7s), suited Tens down to T7s (T9s-T7s), suited connectors and gappers (98s, 97s, 87s, 86s, 76s, 75s, 65s, 64s, 54s), and offsuit broadways plus A9o (AKo-A9o, KQo-KTo, QJo, QTo, JTo).',
          'Button (BTN) RFI (about 43%-45%, full list): Nearly half the deck. All pairs (22+), all suited Aces (A2s+), all suited Kings (K2s+), suited Queens down to Q4s (QJs-Q4s), suited Jacks down to J6s (JTs-J6s), suited Tens down to T6s (T9s-T6s), suited connectors and gappers (98s-96s, 87s-85s, 76s, 75s, 65s, 64s, 54s, 53s, 43s), all offsuit Aces (A2o+), and offsuit high/connected hands (KQo-K9o, QJo-Q9o, JTo, J9o, T9o, T8o, 98o, 87o).',
        ],
        cards: ['Kh', '5h', '7d', '6d'],
        tableHighlight: {
          seats: ['CO', 'BTN'],
          label: 'Late-Position Opens (CO about 28%, BTN about 44.5%)',
          note: 'Fewer players behind you, plus position after the flop on the button, make blind steals profitable.',
        },
        mathBox: {
          formula: 'Steal break-even = Risk / (Risk + Dead Blinds)',
          inputs: '2.5BB Button open trying to win 1.5BB (SB + BB)',
          result: `Breaks even immediately if SB + BB fold ${pct(bluffBreakEven(2.5, 1.5))} of the time, and when called, you still play in position.`,
        },
      },
      {
        heading: 'Adapting Your Button Width To The Blinds',
        paragraphs: [
          'Your button range is not fixed: it changes with the two players in the small blind and big blind.',
          'If both blinds are tight nits (Lesson 2.1.5) who fold to steals 70%+ of the time, you can profitably open 50% or more from the button and win the blinds often. If both blinds 3-bet a lot, trim off the weakest offsuit hands (like Q9o or A7o) and keep your strong suited playables.',
        ],
        bullets: [
          'Check your own stats after sessions: for most winning players the button is the most profitable seat by a wide margin.',
          'Do not skip a button steal with hands like K5s, 86s, or A8o just because "it is not a premium hand." Skipping steals gives away one of your biggest edges.',
        ],
      },
    ],
    keyTakeaways: [
      'When folded to, the Cutoff opens about 28% of hands and the Button about 44%.',
      'Button opens combine high immediate fold equity against only two blinds with guaranteed postflop position.',
      'Widen even further against tight blinds; tighten the bottom offsuit fringe against aggressive 3-betting blinds.',
    ],
    mythBuster: {
      myth: 'Playing 44% of hands on the button means you are a loose gambler.',
      truth: 'Opening about 44% on the button when folded to is standard tight-aggressive (TAG) play. Because you still fold about 85% UTG and about 78% HJ, your overall VPIP stays in the 22%-26% band from Lesson 3.1.5 while the button is usually your most profitable seat.',
    },
    beginnerTrap:
      'Playing the exact same tight 15% range on the button that you play under the gun, giving up many easy blind steals.',
    proTip:
      'Before folding on the button, pause and ask: "Would both blinds really defend often enough to stop a 2.5BB steal?" Usually the answer is no, so raise.',
    lingoSlugs: ['dealer-button', 'in-position', 'rfi', 'fold-equity'],
    quickCheck: {
      prompt: 'You are on the button and the blinds call your raise. Who acts last on the flop?',
      options: [
        'The small blind',
        'The big blind',
        'You, on the button',
      ],
      answerIndex: 2,
      feedback: 'After the flop, action starts with the first remaining player clockwise from the button. The button gets to see the others act.',
    },
  },

  'opening-size': {
    phaseNumber: 3,
    headline: 'Choose an Opening Size',
    summary:
      'An opening raise sets the price to play. Measure it in big blinds and consider how many players have already entered.',
    workedExample:
      'At blinds of 1 and 2, a raise to 6 is three big blinds. Announce the total as “raise to six” so the table hears the price.',
    durationMin: 6,
    sections: [
      {
        heading: 'Standard Open-Raise Sizing: Online vs. Live Rooms',
        paragraphs: [
          'Beginners often change their raise size based on their cards: raising 2BB with 88 and 6BB with pocket aces. Alert opponents spot that sizing tell quickly: they fold when you go big and attack when you go small.',
          'Instead, use one standardized open size for your entire range in each environment, and add 1BB for every limper already in the pot:',
        ],
        bullets: [
          'Online / Club Arena 6-Max Standard: 2.5BB from every seat (2.2BB-2.5BB works well; 3BB from the small blind so the big blind cannot call cheaply).',
          'Live Cash Game Standard (blinds of 1 and 2 or 1 and 3): 3BB to 4BB (for example, 9 to 12 chips with blinds of 1 and 3) when folded to you, because live players usually call much wider than online players. Some live games open even larger; watch what the table calls before going bigger.',
          'Facing Limpers (Isolation Sizing): Standard Open + 1BB per limper (plus 1BB extra if you are out of position). Example: with blinds of 1 and 2 and two limpers (2 chips each), raise to 10 to 12 chips (6 to 8 base plus 4 for two limpers), or 12 to 14 chips with the extra 2 chips when out of position.',
        ],
        mathBox: {
          formula: 'Isolation Raise = Base Open + (1BB × Number of Limpers)',
          inputs: 'Live 3BB base open facing 2 limpers (in position)',
          result: '3BB + 2BB = 5BB raise (15 chips with blinds of 1 and 3). Online, the same rule from a 2.5BB base gives 4.5BB.',
        },
      },
      {
        heading: 'Small Blind Strategy: Raise-Or-Fold Discipline',
        paragraphs: [
          'When everyone folds to you in the small blind (SB), only the big blind remains. You have already posted 0.5BB, so calling another 0.5BB ("completing") looks tempting, yet you will play the rest of the hand out of position.',
          'For beginners, a simple raise-or-fold strategy from the small blind (about 35%-40% RFI using a 3BB open size) outperforms limping because it often wins the blinds outright, builds pots with strong hands, and simplifies your postflop tree.',
        ],
        bullets: [
          'Open 3BB from SB (slightly larger than 2.5BB) to make the big blind’s call more expensive, since they will have position on you after the flop.',
          'Fold weak disconnected hands like 93o, J4o, and K2o even though it only costs 0.5BB to complete; cheap calls out of position lose chips after the flop.',
          'Remember: never vary your open size because you hold AA vs. 76s. Same seat, same size, every hand.',
        ],
        tableHighlight: {
          seats: ['SB', 'BB'],
          label: 'Small Blind Battle (SB vs BB)',
          note: 'Use raise-or-fold (about 3BB open, about 35%-40% range) to win fold equity and avoid check-folding out of position.',
        },
      },
    ],
    keyTakeaways: [
      'Use a consistent open size regardless of hand strength: about 2.5BB online/Club Arena, about 3BB-4BB in live cash rooms.',
      'Against limpers, add +1BB per limper (and +1BB extra out of position) to isolate and thin the field.',
      'In the small blind when folded to, prefer a 3BB raise-or-fold strategy (about 35%-40%) over passive limping.',
    ],
    mythBuster: {
      myth: 'Raising bigger with pocket aces or kings protects them so nobody cracks them.',
      truth: 'Raising 6BB with AA and 2.5BB with KQs tells observant opponents what you hold, so they fold everything except sets when you raise big. Standard sizing keeps their dominated hands calling you.',
    },
    beginnerTrap:
      'Making a tiny 2BB raise over three live limpers, giving every limper a very cheap price to call and creating a five-way pot.',
    proTip:
      'Practice your exact preflop raise sizing in Smarter.Poker play-credit Club Arena so clicking 2.5BB (or 3BB from SB) becomes a habit.',
    lingoSlugs: ['rfi', 'isolation-raise', 'sizing-tell', 'blinds'],
    quickCheck: {
      prompt: 'The blinds are 1 and 2 chips. A player raises to 6. How many big blinds is that?',
      options: [
        'Three',
        'Two',
        'Six',
      ],
      answerIndex: 0,
      feedback: 'One big blind is 2 chips. Divide the total raise of 6 by 2 to get three big blinds.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 3.3: FACING RAISES: CALL, 3-BET, FOLD & BB DEFENSE
  // ═════════════════════════════════════════════════════════════════════════

  'face-an-opening-raise': {
    phaseNumber: 3,
    headline: 'Face an Opening Raise',
    summary:
      'A player has already shown strength by raising. Ask how your cards compare with the hands they might have and who can act after you.',
    workedExample:
      'Someone raises and you hold king-jack. Compare your hand with ace-king and king-queen, two stronger hands the raiser might have.',
    durationMin: 6,
    sections: [
      {
        heading: 'The Two Hidden Edges You Lose When Facing A Raise',
        paragraphs: [
          'Suppose you gladly open-raise A♦ T♣ from the cutoff when folded to you. On the very next hand, the player under the gun opens to 2.5BB and action reaches you in the cutoff with that exact same A♦ T♣. Should you call? Usually not: it is a fold.',
          'That difference is the gap concept: you need a stronger hand to call a raise than to make a raise first in. Why? Because two advantages just switched against you:',
        ],
        bullets: [
          '1. Zero Preflop Fold Equity: When you open-raise, everyone can fold and hand you the blinds right now. When you call a raise, you cannot win the pot preflop; you must beat their cards after the flop.',
          '2. Stronger Opponent Range: When you open, the blinds hold random cards, which are usually weak. An UTG raiser has already told you they hold one of the top 15% or so of hands from Lesson 3.2.2 (pairs 55 and up, AK, AQ, AJ, KQ and strong suited hands). Your ATo is often well behind AK, AQ, AJ, and big pairs.',
          'Pot odds are the price of a call compared with the pot you could win. In one line: divide the chips you must call by the total pot after your call. That fraction is how often you must win just to break even. Lesson 3.4.3 teaches this in full; the price box earlier in this lesson used it once.',
          'Suited versions hold up better: AJs can sometimes continue against an early raise in position where AJo should fold, because the flush chance adds equity when the ace or jack does not pair.',
        ],
        cards: ['Ad', 'Tc'],
        mathBox: {
          formula: 'Price of cold-calling a 2.5BB open outside the blinds',
          inputs: 'Call 2.5BB into a pot of 4BB (0.5 SB + 1 BB + 2.5 opener), so the pot after your call is 6.5BB',
          result: `2.5 / 6.5 = ${COLD_CALL_VS_25}: you must win at least that often just to break even, and the opener holds a tight top-15% range.`,
        },
      },
      {
        heading: 'How Seat Position Widens Or Shrinks The Gap',
        paragraphs: [
          'The tighter the opener’s seat, the wider the gap. Against a 15% UTG open, you should usually fold hands like KJo, QJo, ATo, and A9o even from the cutoff or button. Calling a raise when you have not already put chips in voluntarily is a cold call (Lesson 2.1.2), and these hands make poor cold calls.',
          'Against a wide button open of about 44% when you sit in the big blind, the opener’s range is much weaker and you get a discount, so the gap shrinks a lot.',
        ],
        bullets: [
          'Always ask "who raised?" before looking at your cards. An UTG raise means a strong range; a button raise means a wide one.',
          'Hands that rely on high-card strength (ATo, KJo) suffer most from the gap concept because of domination.',
          'Pocket pairs and suited connectors suffer less from domination when stacks are deep and you hold position.',
        ],
      },
    ],
    keyTakeaways: [
      'The gap concept: calling an opponent’s raise requires a significantly stronger hand than opening first in yourself.',
      'Calling gives you zero preflop fold equity while forcing you to battle a narrowed, stronger raising range.',
      'Always evaluate the opener’s seat before responding: an UTG raise calls for far tighter defense than a button steal.',
    ],
    mythBuster: {
      myth: 'If a hand like KJo is good enough for me to raise with, it must be good enough to call a raise with.',
      truth: 'Opening KJo attacks random hands with fold equity. Calling an UTG raise with KJo runs straight into AK, AQ, KQ, and JJ+ with zero fold equity and severe reverse implied odds.',
    },
    beginnerTrap:
      'Cold-calling early-position raises with dominated offsuit broadways (ATo, KJo, QJo) because they "look too pretty to fold."',
    proTip:
      'Before calling any preflop raise, picture the top 15% UTG range on the 13x13 grid. Ask honestly: how does my exact hand perform against that grid, not against two random cards?',
    lingoSlugs: ['cold-call', 'rfi', 'range', 'reverse-implied-odds'],
    quickCheck: {
      prompt: 'You have king-jack. Which hand could a raiser hold that would leave you behind on a king-seven-two flop with no flush?',
      options: [
        'Queen-jack',
        'Ace-nine',
        'Ace-king',
      ],
      answerIndex: 2,
      feedback: 'Ace-king and king-jack both pair the king. The ace is the higher kicker.',
    },
  },

  'understand-a-re-raise': {
    phaseNumber: 3,
    headline: 'Understand a Re-Raise',
    summary:
      'Raising an opening raise is called a three-bet. Strong hands can welcome calls. A bluff instead needs opponents to fold often enough.',
    workedExample:
      'The big blind is 2. An opponent raises to 6 and you re-raise to 18 with two aces. Your re-raise is the three-bet.',
    durationMin: 6,
    sections: [
      {
        heading: 'Value 3-Betting: Building Pots With Your Best Hands',
        paragraphs: [
          'As Lesson 2.1.2 showed, the big blind counts as the first bet, the opening raise is the second, and a re-raise over an open is called a 3-bet. Your primary reason to 3-bet is value: getting more chips into the pot while your hand is usually ahead.',
          'Against an early/middle open, your core value 3-bets are QQ+, AKs, and AKo (plus JJ and AQs against cutoff and button opens).',
        ],
        bullets: [
          'Standard 3-Bet Sizing In Position (IP): 3x the open size (e.g., facing a 2.5BB open, 3-bet to 7.5BB-8BB).',
          'Standard 3-Bet Sizing Out Of Position (OOP): 4x the open size (e.g., facing a 2.5BB open from SB or BB, 3-bet to 10BB) to deny cheap positional calls.',
          'When you 3-bet QQ+, you also make it expensive for players behind you to come along, so you do not take four players to a flop with pocket queens.',
        ],
        cards: ['As', '5s', 'Qd', 'Qh'],
        mathBox: {
          formula: 'Card removal: holding the A♠ takes an ace away from the villain’s strongest hands',
          inputs: `With no ace in your hand: AA = ${PAIR_COMBOS} combos, AK = ${combosWithDead('AK')} combos`,
          result: `Holding the A♠ cuts the villain’s AA to ${AA_WITH_ACE_BLOCKER} combos (half as many) and AK to ${AK_WITH_ACE_BLOCKER} combos (a quarter fewer).`,
        },
      },
      {
        heading: '3-Betting Light With Blockers (A5s, A4s, KTs)',
        paragraphs: [
          'If you only ever 3-bet AA, KK, QQ, and AK, observant opponents simply fold every medium hand when you 3-bet and never pay you off. Adding a handful of "light" 3-bets balances your range and wins the dead money, meaning the chips already in the pot from the opener and the blinds. A light 3-bet is a semi-bluff: a raise with a hand that is probably behind but can still improve if called.',
          'A blocker is a card in your hand that makes certain opponent hands less likely, because you hold one of the cards they would need. The single best beginner light 3-bet hands are suited wheel aces like A♠ 5♠ and A♥ 4♥. Their ace is a blocker (it cuts the opponent’s AA combos in half), and they still have good postflop playability (nut flush draws and wheel straights) when called.',
        ],
        bullets: [
          'Choose light 3-bets just below your calling threshold: hands too weak to call comfortably, yet carrying an ace or king blocker and suitedness.',
          'Target wide late-position openers (cutoff and button) who must fold a large chunk of their 28%-44% opening range to a 3-bet.',
          'Avoid light 3-betting against very tight UTG nits or loose calling stations who never fold preflop.',
        ],
      },
    ],
    keyTakeaways: [
      'Value 3-bet QQ+, AKs, and AKo against every seat (expanding to JJ, AQs against late-position opens).',
      'Use about 3x the open size when 3-betting in position and about 4x when 3-betting out of position.',
      'Suited wheel aces (A5s, A4s) are good light 3-bets because the ace blocker cuts villain’s AA and AK combos while keeping nut-flush equity.',
    ],
    mythBuster: {
      myth: 'A good bluff 3-bet can be any random weak hand like 83o as long as you act confident.',
      truth: 'Bluffing with 83o holds zero blockers to AA/KK/AK and flops horribly when called. Blockers (A5s, A4s, K5s) win more folds preflop and win more pots after the flop.',
    },
    beginnerTrap:
      'Mini-3-betting (e.g., raising 2.5BB to 5BB), which gives the opener a cheap price to call with their entire range and strips away most of your fold equity.',
    proTip:
      'At low-stakes live tables where players call 3-bets too loosely, lean heavier toward value (3-bet only your strongest hands, such as JJ+, AQ+ and KQs) and use fewer light bluffs.',
    lingoSlugs: ['3-bet', 'blocker', 'polarized-range', 'linear-range'],
    quickCheck: {
      prompt: 'The big blind is 2. One player raises to 6 and you raise to 18. Which action is the three-bet?',
      options: [
        'The raise to 6',
        'Your raise to 18',
        'Posting the big blind',
      ],
      answerIndex: 1,
      feedback: 'The big blind is the first bet. The opening raise is the second bet, and the next raise is called a three-bet.',
    },
  },

  'defend-the-big-blind': {
    phaseNumber: 3,
    headline: 'Defend the Big Blind',
    summary:
      'Your posted big blind already counts toward the call. Check how much more you need, the size of the pot and whether another player can raise.',
    workedExample:
      'You posted 2 and face a raise to 5. You need 3 more to call. A player who has posted nothing would need all 5.',
    durationMin: 6,
    sections: [
      {
        heading: 'The Two Mathematical Perks Of The Big Blind',
        paragraphs: [
          'In Lesson 3.3.1 you learned why cold-calling raises outside the blinds is dangerous. The big blind (BB) breaks that pattern for two mathematical reasons:',
          'First, you already paid 1BB into the pot, so facing a 2.5BB open costs you only 1.5BB more to contest a 4BB pot. Second, you close the action preflop: once you call, you see the flop with no risk of a squeeze from someone behind you.',
        ],
        bullets: [
          `Facing a 2.5BB open in the BB, you call 1.5BB to win the 4BB already in the pot. Using the pot-odds method from Lesson 3.3.1: 1.5 / (4 + 1.5) = 1.5 / 5.5 = ${BB_DEFENSE_VS_25} equity needed.`,
          `By contrast, a player outside the blinds facing the exact same 2.5BB open calls 2.5BB into 4BB: 2.5 / 6.5 = ${COLD_CALL_VS_25} equity needed, and a 3-bet can still come from behind them.`,
          `Facing a larger 3BB open in the BB, you call 2BB into a 4.5BB pot: 2 / 6.5 = ${BB_DEFENSE_VS_30}, so you tighten up accordingly.`,
        ],
        cards: ['Kd', '7d', '9c', '7c'],
        mathBox: {
          formula: 'BB Call Price = (Open Size − 1BB) / (Total Pot After Call)',
          inputs: 'Facing 2.5BB open (pot before call = 0.5 SB + 1 BB + 2.5 open = 4BB; call = 1.5BB)',
          result: `${BB_DEFENSE_VS_25} required equity in BB vs ${COLD_CALL_VS_25} outside the blinds`,
        },
      },
      {
        heading: 'Defending With The Right Hands',
        paragraphs: [
          'Getting a discount does not mean calling with every two cards. Remember you will play the entire postflop hand out of position, so you will win less often than your raw equity suggests: acting first makes it harder to see cheap cards, and you will fold some hands that would have won.',
          'Defend hands that flop clean pairs, straights, and flushes: suited connectors (87s, 76s, 65s), suited gappers (97s, 86s), suited kings and queens (K7s, Q8s), and pocket pairs. Keep folding disconnected offsuit hands like J4o, T3o, and 83o.',
        ],
        bullets: [
          'Against a wide button 2.5BB open: defend broadly (about 45%-55% total via calls + 3-bets), including most suited cards and connected offsuit hands (T9o, 98o).',
          'Against a tight UTG 3BB open: tighten a lot. Fold weak offsuit broadways (KTo, QTo, A9o) and defend mostly suited cards, pairs, and strong value 3-bets.',
          'Do not let "I already put 1BB in" pull you into a sunk-cost call. That 1BB now belongs to the pot; evaluate only the 1.5BB call in front of you.',
        ],
        tableHighlight: {
          seats: ['BB'],
          label: 'Big Blind Discount And Action Closer',
          note: `Only ${BB_DEFENSE_VS_25} pot-odds price vs a 2.5BB open: defend suited and connected hands wide vs BTN, stay tight vs UTG.`,
        },
      },
    ],
    keyTakeaways: [
      `In the BB facing a 2.5BB open, you need only ${BB_DEFENSE_VS_25} raw equity (compared to ${COLD_CALL_VS_25} outside the blinds) and you close the action with no squeeze risk.`,
      'Defend widest against small late-position opens (BTN/CO) and tightest against large early-position opens (UTG).',
      'Prioritize suited and connected hands that retain postflop playability out of position; keep folding weak offsuit hands like Q4o or 93o.',
    ],
    mythBuster: {
      myth: 'If you fold your big blind to steals, you are letting opponents run you over, so you should defend almost any two cards.',
      truth: 'Defending weak offsuit hands like 83o or J3o out of position loses more than folding. Losing 1BB by folding is better than losing 3BB check-folding or getting dominated after the flop.',
    },
    beginnerTrap:
      'Using the same wide button-defense calling range against an UTG 4BB live open, losing chips out of position with weak offsuit hands.',
    proTip:
      'Scale your BB defense to two variables: the opener’s raise size (smaller open = defend wider) and the opener’s seat (later seat = defend wider).',
    lingoSlugs: ['blinds', 'pot-odds', 'out-of-position', 'under-defense'],
    quickCheck: {
      prompt: 'You posted 2 in the big blind and face a raise to 5. How much more must you put in to call?',
      options: [
        '3 chips',
        '5 chips',
        '7 chips',
      ],
      answerIndex: 0,
      feedback: 'Your posted chips count toward the price. Add 3 to your 2 to match the total of 5.',
    },
  },

  'raise-after-raise-and-call': {
    phaseNumber: 3,
    headline: 'Raise After a Raise and a Call',
    summary:
      'A re-raise after one player opens and another calls is called a squeeze. Consider both opponents before committing chips.',
    workedExample:
      'A player raises to 6, another calls 6 and you raise to 24. Both the opener and the caller must now decide whether to continue.',
    durationMin: 5,
    sections: [
      {
        heading: 'Why A Squeeze Spot Is Valuable',
        paragraphs: [
          'Picture this common scenario: the hijack opens to 2.5BB, the cutoff flat-calls 2.5BB (just calls instead of re-raising), and action reaches you on the button or in the blinds. Now there is 6.5BB of dead money (2.5 + 2.5 + the 1.5BB of blinds) in the middle.',
          'The cutoff’s flat-call is also usually "capped" (Lesson 3.2.1): with AA, KK, QQ, or AK most players would have 3-bet themselves. And the original hijack opener is in a hard spot: if they call your big re-raise, the cutoff behind them might still wake up with a big hand and re-raise.',
        ],
        bullets: [
          'Because the caller is capped and the opener is squeezed in the middle, a squeeze often gets more folds than an ordinary 3-bet against a single opener.',
          'Squeeze Sizing Formula: Standard 3-bet size + 2BB to 3BB for each caller in between. Facing a 2.5BB open + 1 caller, squeeze to about 10BB-11BB IP or about 12BB-13BB OOP.',
          'Value Squeeze Core: QQ+, AKs, AKo, JJ, AQs (wider, adding TT, AJs, and KQs, from the button against loose openers and callers).',
          'Bluff/Semi-Bluff Squeeze Candidates: Suited aces (A5s-A2s, AJs, ATs) and suited broadways (KQs, KJs, QJs) that block strong hands and play smoothly if called.',
        ],
        cards: ['Ac', 'Jc', 'Ks', 'Qs'],
        mathBox: {
          formula: 'Pure bluff break-even = Chips You Risk / (Chips You Risk + Pot Before Squeeze)',
          inputs: 'Squeeze to 11BB from the Button (no blind posted) into a 6.5BB pot (2.5 open + 2.5 call + 1.5 blinds)',
          result: `11 / (11 + 6.5) = ${SQUEEZE_BLUFF_BE}: if everyone folds that often, the squeeze profits even if you never won after the flop, and with A5s or KQs you still win some pots when called.`,
        },
      },
      {
        heading: 'When Not To Squeeze Light',
        paragraphs: [
          'A squeeze bluff relies on fold equity. If the opener is a tight UTG nit and the caller is a live calling station who never folds any suited card preflop, keep your squeeze range strictly value-heavy (JJ+, AK, AQs).',
          'Do not size your squeeze too small. Squeezing to 7BB over a 2.5BB open and two callers invites a large four-way pot.',
        ],
        bullets: [
          'Plenty of dead money plus a capped flat-caller makes a good squeeze spot.',
          'Size up cleanly (+2BB to 3BB per caller) so opponents do not get profitable odds to flat-call your squeeze.',
        ],
      },
    ],
    keyTakeaways: [
      'A squeeze is a 3-bet over an open-raise plus one or more flat-callers in between.',
      'Callers usually hold capped ranges (no AA/KK/QQ/AK), adding dead money and fold equity.',
      'Size your squeeze larger than a normal 3-bet (+2BB to +3BB per caller) so nobody gets cheap pot odds to call.',
    ],
    mythBuster: {
      myth: 'When someone raises and another player calls, you should just call along with JJ or AQs to see a safe flop.',
      truth: 'Flat-calling with JJ or AQs invites even more callers behind you and lets weak hands outdraw you multiway. Squeezing isolates one opponent or wins the dead money immediately.',
    },
    beginnerTrap:
      'Using a normal 3x 3-bet size (7.5BB) when there is an open plus two callers: once one player calls, everyone else gets a very good price to join.',
    proTip:
      'Whenever you see an opener plus a loose flat-caller, look for a reason to squeeze (with value or strong suited blockers) rather than passively over-calling.',
    lingoSlugs: ['squeeze', 'capped-range', '3-bet', 'fold-equity'],
    quickCheck: {
      prompt: 'One player raises to 6, another calls, and you raise to 24. Which players face the new price?',
      options: [
        'Only the original raiser',
        'Both the original raiser and the caller',
        'Only the caller',
      ],
      answerIndex: 1,
      feedback: 'Your re-raise after a raise and a call is a squeeze. Each player still in the hand must respond to the new bet.',
    },
  },

  'think-before-calling': {
    phaseNumber: 3,
    headline: 'Think Before Calling',
    summary:
      'Calling a raise with players still behind you leaves the betting open. A later player may raise again and change the price.',
    workedExample:
      'You call a raise from the small blind. The big blind can still raise, so your call did not guarantee seeing the flop at that price.',
    durationMin: 5,
    sections: [
      {
        heading: 'Why Cold-Calling From The Small Blind Loses Chips',
        paragraphs: [
          'When the cutoff raises to 2.5BB and action reaches you in the small blind with hands like ATo, KJo, or 66, calling 2BB feels tempting because of the half-blind already posted. In practice, the small blind is the worst cold-calling seat at the table.',
          'Three problems hit small blind cold-callers at once:',
        ],
        bullets: [
          '1. Small Discount, Open Action: Your posted chips are only 0.5BB (the big blind has 1BB), yet you still do not close the action: the big blind sits directly behind you and can squeeze or call cheaply too.',
          '2. Worst Postflop Position: You act first on the flop, turn, and river against every opponent who stays in the pot.',
          '3. Rake Drag (In Cash Games): Entering marginal multiway pots out of position pays rake on small edges, turning borderline calls into losing ones.',
        ],
        cards: ['Ah', 'Td', 'Kd', 'Jc'],
        tableHighlight: {
          seats: ['SB'],
          label: 'Small Blind Facing A Raise: 3-Bet Or Fold',
          note: 'Eliminating SB cold-calls avoids getting squeezed by BB and prevents playing capped ranges OOP.',
        },
      },
      {
        heading: 'The "3-Bet Or Fold" Plan',
        paragraphs: [
          'Many winning online and live players use a near-pure "3-bet or fold" strategy from the small blind. From the hijack and cutoff against earlier opens they also lean toward 3-bet or fold, keeping only a few calls with pairs and strong suited hands such as AJs or KQs.',
          'If your hand is strong enough to continue against the opener (e.g., TT+, AQs+, AKo, KQs, plus select suited wheel-Ace bluffs vs. late opens), 3-bet to about 4x the open size. If not, fold and keep your chips.',
        ],
        bullets: [
          'The rare exception: cold-calling a tiny pocket pair (77-22) in a passive, low-3-bet live game when stacks are very deep (150BB+) and the big blind rarely squeezes.',
          'In middle seats (HJ facing an UTG open), also keep cold-calls very tight: favor 3-betting premiums and folding dominated offsuit hands like AJo and KQo.',
          'Remember: the button and big blind are your primary calling seats; the small blind is your 3-bet-or-fold seat.',
        ],
      },
    ],
    keyTakeaways: [
      'The small blind is the worst seat to cold-call raises because you play OOP against everyone and face big blind squeezes.',
      'Use a 3-bet-or-fold strategy from the small blind facing an open-raise.',
      'Save most of your preflop flat-calling for the button (position after the flop) and the big blind (1BB discount, closes the action).',
    ],
    mythBuster: {
      myth: 'Since I already posted half a blind in the small blind, I am getting good pot odds to call raises with hands like KTo and QJo.',
      truth: 'That 0.5BB discount is nowhere near enough to offset acting first on all three postflop streets and risking a squeeze from the big blind behind you.',
    },
    beginnerTrap:
      'Cold-calling 3BB raises from the small blind with A9o, KJo, or QTo, getting squeezed by the big blind, and folding away 3BB over and over.',
    proTip:
      'Review your recent hands in Smarter.Poker Hand History. If you spot small blind cold-calls facing opens, converting them to 3-bet-or-fold is one of the quickest fixes a beginner can make.',
    lingoSlugs: ['cold-call', '3-bet', 'squeeze', 'out-of-position'],
    quickCheck: {
      prompt: 'You call a raise from the small blind. The big blind still has cards. What can they do?',
      options: [
        'Only check',
        'Only fold',
        'Fold, call or raise',
      ],
      answerIndex: 2,
      feedback: 'Calling matches the current price. A player who has yet to act can raise again.',
    },
  },

  // ═════════════════════════════════════════════════════════════════════════
  // COURSE 3.4: EFFORTLESS POKER MATH: OUTS, RULE OF 4 & 2 & POT ODDS
  // ═════════════════════════════════════════════════════════════════════════

  'count-helpful-cards': {
    phaseNumber: 3,
    headline: 'Count Helpful Cards',
    summary:
      'An out is an unseen card that can improve your hand to a winner. Count each candidate once, and consider whether it also improves your opponent.',
    workedExample:
      'You hold two hearts and the flop has two more hearts. Thirteen hearts exist and four are visible to you, leaving nine unseen hearts.',
    durationMin: 6,
    sections: [
      {
        heading: 'Five Out Counts To Memorize',
        paragraphs: [
          'So far this phase has used a few percentages to choose hands before the flop. This course shows where those numbers come from, starting with outs: an out is an unseen card that would improve your hand to one you expect to win.',
          `On the flop, you see 5 cards (your 2 hole cards + 3 board cards), leaving ${UNSEEN_ON_FLOP} unseen cards. Opponents’ cards count as unseen too, because you cannot see them. On the turn, ${UNSEEN_ON_TURN} unseen cards remain. Counting how many of those unseen cards are outs is the foundation of poker math.`,
          'Memorize these five everyday counts so you never have to count on your fingers at the table:',
        ],
        bullets: [
          'Flush Draw (4 cards of one suit): 9 outs (13 cards of the suit minus the 4 you see).',
          'Open-Ended Straight Draw / OESD (e.g., 8-7 on 9-6-2): 8 outs (any of four 5s or four Ts).',
          'Gutshot (Inside) Straight Draw (e.g., J-T on K-9-4): 4 outs (only the four queens).',
          'Pocket Pair Hunting A Set (e.g., 7-7 on K-J-4): 2 outs (the two remaining sevens).',
          'Combo Draw (Flush Draw + OESD, e.g., 8♠ 7♠ on 9♠ 6♠ 2♦): 15 outs (9 spades + 6 non-spade straight cards; do not count the 5♠ and T♠ twice).',
        ],
        cards: ['8s', '7s', '9s', '6s', '2d'],
        mathBox: {
          formula: 'Unseen cards = 52 − the cards you can see',
          inputs: 'On the flop you see 5 cards (your 2 hole cards and 3 board cards). On the turn you see 6.',
          result: `52 − 5 = ${UNSEEN_ON_FLOP} unseen cards on the flop, and 52 − 6 = ${UNSEEN_ON_TURN} on the turn.`,
        },
      },
      {
        heading: 'Spotting Dirty (Tainted) Outs Before They Trap You',
        paragraphs: [
          'Not every card that makes your hand is a clean out. A "dirty out" completes your draw while simultaneously giving your opponent an even stronger hand.',
          'Suppose you hold J♦ T♦ on a Q♠ 9♠ 3♣ flop for an open-ended straight draw (8 raw outs). If your opponent holds A♠ 5♠ for the nut flush draw, two of your outs (the K♠ and 8♠) give you a straight while giving them a flush. You really have only 6 clean outs, not 8.',
        ],
        bullets: [
          'Flush-completing straight outs: discount 2 outs from an OESD when a two-tone board (two cards of one suit) means the opponent (the villain, Lesson 2.1.5) may hold a flush draw.',
          'Board-pairing flush outs: if an opponent may already have two pair or a set, cards that pair the board can give them a full house, so those cards can be dirty for your flush draw.',
          'Overcard outs (e.g., A-K missing a J-9-4 flop): count the 6 raw outs (three aces and three kings) as about 3-4 outs, because an opponent may already have two pair or better, or an ace or king may help them too.',
        ],
      },
    ],
    keyTakeaways: [
      'Memorize the core five: flush draw = 9, OESD = 8, gutshot = 4, pocket pair to set = 2, flush plus OESD combo = 15.',
      'Never double-count overlapping cards that complete both a straight and a flush.',
      'Subtract dirty outs: cards that complete your draw while making your opponent a higher flush, higher straight, or full house.',
    ],
    mythBuster: {
      myth: 'If you hold a flush draw AND an open-ended straight draw, you have 9 + 8 = 17 outs.',
      truth: 'Two cards (one at each end of the straight) belong to your flush suit and were already counted in the 9 flush outs. Adding them twice is a common error: a flush plus OESD combo has 15 outs, not 17.',
    },
    beginnerTrap:
      'Counting all 8 outs of an open-ended straight draw on a two-tone flop or counting weak kicker outs when dominated, leading to bad calls with far less real equity than assumed.',
    proTip:
      'When in doubt against a big bet that looks strong, shave 1 to 2 outs off your raw count as a safety buffer for dirty outs and reverse implied odds.',
    lingoSlugs: ['outs', 'equity', 'wet-board'],
    quickCheck: {
      prompt: 'You hold two hearts and see two hearts on the flop. How many hearts are unseen?',
      options: [
        'Eleven',
        'Nine',
        'Thirteen',
      ],
      answerIndex: 1,
      feedback: 'There are thirteen hearts in the deck. Subtract the four you can see. Another heart makes your flush, though a stronger hand could still win.',
    },
  },

  'estimate-a-draw': {
    phaseNumber: 3,
    headline: 'Estimate a Draw',
    summary:
      'With one card to come, twice your number of outs gives a rough percentage chance to hit. With two cards to come, four times your outs is a rough guide for common draws.',
    workedExample:
      'With nine outs and one card left, estimate about 18% using the rule of two. This is a quick approximation when making a decision.',
    durationMin: 6,
    sections: [
      {
        heading: 'One-Second Mental Equity At The Felt',
        paragraphs: [
          'Exact deck math uses 47 unseen cards on the flop and 46 unseen cards on the turn. Dividing by 47 or 46 in your head under a 20-second shot clock is slow, so poker players use the rule of 4 and 2:',
        ],
        bullets: [
          'On The Flop (2 cards to come, such as when facing an all-in): Outs × 4 gives a rough percentage chance to hit by the river.',
          'On The Turn (1 card to come): Outs × 2 gives a rough percentage chance to hit on the river.',
          `Important: if you face a flop bet and expect another big bet on the turn if you miss, use outs × 2 for just the next card. Use outs × 4 only when you will see both cards (all-in, or when you expect a free turn card).`,
        ],
        mathBox: {
          formula: 'Exact chance with two cards to come = 1 − ((47 − outs)/47 × (46 − outs)/46)',
          inputs: 'The exact deck odds compared with the rule of 4 and 2 for the core draws',
          result: `Two cards to come, exact versus rule of 4: flush draw (9 outs) ${FLUSH_BY_RIVER} versus ${FLUSH_R4}; open-ended straight draw (8 outs) ${OESD_BY_RIVER} versus ${OESD_R4}; gutshot (4 outs) ${GUTSHOT_BY_RIVER} versus ${GUTSHOT_R4}; pocket pair to a set (2 outs) ${SET_BY_RIVER} versus ${SET_R4}.`,
          ruleOf4And2: `One card to come, exact versus rule of 2: flush draw ${FLUSH_RIVER} versus ${FLUSH_R2}; open-ended straight draw ${OESD_RIVER} versus ${OESD_R2}; gutshot ${GUTSHOT_RIVER} versus ${GUTSHOT_R2}; set ${SET_RIVER} versus ${SET_R2}.`,
        },
      },
      {
        heading: 'Where The Shortcut Bends (Big Draws)',
        paragraphs: [
          `Compare the exact numbers in the box earlier in this lesson: up to 9 outs, the rule of 4 is accurate within about 1 percentage point (9 outs = ${FLUSH_BY_RIVER} exact vs ${FLUSH_R4} rule of 4). That is close enough for mental math.`,
          `With 10 or more outs, the rule of 4 starts over-estimating, because it counts the runouts where both the turn and the river are outs as two hits when you only need one. With a 15-out combo draw, the rule of 4 says ${COMBO_DRAW_R4}, while the chance of catching at least one of those cards by the river is ${COMBO_DRAW_BY_RIVER}. Optional tweak for 9+ outs on the flop: (Outs × 4) − (Outs − 8). For 15 outs: 60 − 7 = 53%, within about 1 percentage point of ${COMBO_DRAW_BY_RIVER}.`,
        ],
        bullets: [
          `On the turn (1 card left), the rule of 2 slightly underestimates because 1/46 is 2.17%, not 2% (9 outs = ${FLUSH_RIVER} exact versus ${FLUSH_R2} by the rule of 2).`,
          'Do not use the rule of 4 to call a flop bet if you plan to fold to a turn bet when you miss: you are only buying one card, so compare against outs × 2 plus implied odds.',
        ],
      },
    ],
    keyTakeaways: [
      `Rule of 4 (Flop, seeing both cards): Outs × 4. Flush (9) about ${FLUSH_R4} (${FLUSH_BY_RIVER} exact); OESD (8) about ${OESD_R4} (${OESD_BY_RIVER} exact).`,
      `Rule of 2 (Turn, 1 card left): Outs × 2. Flush (9) about ${FLUSH_R2} (${FLUSH_RIVER} exact); Gutshot (4) about ${GUTSHOT_R2} (${GUTSHOT_RIVER} exact).`,
      'Use the rule of 4 only when all-in or sure of a free river; otherwise you pay for one card at a time.',
    ],
    mythBuster: {
      myth: 'On the flop with a flush draw, you can always count on about 35% to make your flush when you call a flop bet, even when both players still have big stacks behind.',
      truth: `You only get the full ${FLUSH_BY_RIVER} flop-to-river chance if you see both the turn and river without paying extra. If your opponent will make a big turn bet when you miss, your single-street turn hit rate is only ${FLUSH_TURN}.`,
    },
    beginnerTrap:
      'Using outs × 4 to justify calling a large pot-sized flop bet with a 4-out gutshot (thinking 16% is "close enough"), then folding on the turn after only seeing one card.',
    proTip:
      'Drill the 4 core draws as exact chances with two cards to come / one card to come (9 outs: 35%/20%, 8: 31.5%/17%, 4: 16.5%/9%, 2: 8.4%/4%) in the Smarter.Poker Pot Odds Speed Lab until every draw decision feels automatic.',
    lingoSlugs: ['outs', 'equity', 'pot-odds'],
    quickCheck: {
      prompt: 'You have nine outs and one card left to come. What chance does the rule of two estimate?',
      options: [
        'About 18%',
        'About 9%',
        'About 36%',
      ],
      answerIndex: 0,
      feedback: 'Multiply nine by two for a quick estimate of 18%. With one card to come, the exact chance is nine out of 46, about 20%.',
    },
  },

  'price-of-a-call': {
    phaseNumber: 3,
    headline: 'Work Out the Price of a Call',
    summary:
      'Divide the chips you must call by the pot after your call. That fraction tells you how often you need to win to break even when there is no further betting.',
    workedExample:
      'The pot already contains 30 chips after your opponent’s bet. Calling costs 10. You would invest 10 of a final 40, so your break-even chance is 25%.',
    durationMin: 6,
    sections: [
      {
        heading: 'Four Pot-Odds Numbers To Memorize',
        paragraphs: [
          'Pot odds answer one simple question: "What percentage of the time must I win to break even on this call?" Divide your call by the pot after your call. The pot after your call is the pot before the bet, plus the bet, plus your call. Because your call matches the bet, the same price can be written as Bet ÷ (Pot Before Bet + 2 × Bet).',
          'Because most bets fall near four standard fractions of the pot, memorizing these four numbers lets you skip most of the division:',
        ],
        bullets: [
          `A bet of one third of the pot needs ${POT_ODDS_THIRD} equity. With a pot of 3 and a bet of 1, you call 1 into a final pot of 5, and 1 in 5 is ${POT_ODDS_THIRD}.`,
          `A bet of half the pot needs ${POT_ODDS_HALF} equity. With a pot of 2 and a bet of 1, you call 1 into a final pot of 4, and 1 in 4 is ${POT_ODDS_HALF}.`,
          `A bet of two thirds of the pot needs ${POT_ODDS_TWO_THIRDS} equity. With a pot of 3 and a bet of 2, you call 2 into a final pot of 7, and 2 in 7 is ${POT_ODDS_TWO_THIRDS}.`,
          `A full-pot bet needs ${POT_ODDS_FULL} equity. With a pot of 1 and a bet of 1, you call 1 into a final pot of 3, and 1 in 3 is ${POT_ODDS_FULL}.`,
        ],
        mathBox: {
          formula: 'Required Equity = Bet / (Pot Before Bet + 2 × Bet)',
          inputs: 'Standard bet sizes of one third, one half, two thirds and all of the pot',
          result: `One third of the pot needs ${POT_ODDS_THIRD}, half the pot ${POT_ODDS_HALF}, two thirds ${POT_ODDS_TWO_THIRDS} and a full pot ${POT_ODDS_FULL}.`,
        },
      },
      {
        heading: 'Comparing Your Equity Against The Price In Two Seconds',
        paragraphs: [
          'Step 1: Estimate your equity (the rule of 4 and 2 for draws, or estimated win-rate against villain’s range on the river). Step 2: Match villain’s bet size to the 4 cheat numbers. If your equity is higher than the required equity, the call makes chips on average when no more betting follows.',
          `Example: On the turn, the pot is 100 chips and villain bets 33 chips (one third of the pot). You hold a 9-out flush draw (${FLUSH_RIVER} chance to hit on the river). The price is 33 / (100 + 33 + 33) = 33 / 166 = ${pct(priceOfCall(33, 133))}, about the ${POT_ODDS_THIRD} cheat number. You are almost exactly break-even on direct odds alone, so a few extra chips won later when you hit (implied odds, Lesson 3.4.4) make the call profitable.`,
          `Now change villain’s turn bet to 100 chips (a full-pot bet). Calling now requires ${POT_ODDS_FULL} equity, while your turn flush draw only hits ${FLUSH_RIVER} of the time: a clear fold unless large implied odds exist.`,
        ],
        bullets: [
          'Watch for the most common beginner mistake: forgetting to include your own call in the denominator. Calling 50 into 100 (pot) + 50 (bet) is 50 / 200 = 25%, not 50 / 150 = 33.3%.',
          'On the river facing a full-pot bet, you only need to catch a bluff more than 1 in 3 times (33.3%) for a bluff-catch to be profitable.',
        ],
      },
    ],
    keyTakeaways: [
      `Memorize the 4 cheat numbers: one third of the pot needs ${POT_ODDS_THIRD}, half the pot ${POT_ODDS_HALF}, two thirds ${POT_ODDS_TWO_THIRDS} and a full pot ${POT_ODDS_FULL}.`,
      'Always include your own call in the final pot: Call ÷ (Pot Before The Bet + Bet + Your Call).',
      'Compare your hand’s equity directly to the required equity: when your equity is higher than the price, calling is profitable on average (Lesson 3.4.4 calls this +EV).',
    ],
    mythBuster: {
      myth: 'You need to win more than 50% of the time for a call to be profitable.',
      truth: `Because existing pot chips are already in the middle, you rarely need 50% equity to call. Facing a half-pot bet, winning just over ${POT_ODDS_HALF} (1 in 4 times) turns a long-term profit.`,
    },
    beginnerTrap:
      'Forgetting to add your own call to the denominator when computing pot odds, which makes every call look worse than it is.',
    proTip:
      'Say the four numbers out loud once a day: "Third is 20, half is 25, two-thirds is 29, pot is 33." Within a week you will know the price of the common bet sizes without working them out.',
    lingoSlugs: ['pot-odds', 'equity', 'expected-value'],
    quickCheck: {
      prompt: 'The pot contains 30 chips after a river bet. Calling costs 10. How often must you win to break even, ignoring fees and ties?',
      options: [
        'One time in three',
        'One time in two',
        'One time in four',
      ],
      answerIndex: 2,
      feedback: 'Calling makes the final pot 40 chips. Your 10-chip call is one quarter of that total.',
    },
  },

  'beyond-one-result': {
    phaseNumber: 3,
    headline: 'Look Beyond This One Result',
    summary:
      'Expected value describes the average result of repeating a decision. Chips you might win later can matter, but those future calls are uncertain.',
    workedExample:
      'A call could be profitable on average even if it loses this particular hand. Write down both the possible wins and losses before judging it.',
    durationMin: 6,
    sections: [
      {
        heading: 'Expected Value (+EV): How Winning Players Keep Score',
        paragraphs: [
          'Expected value (EV) is the average chip profit or loss a decision generates if you repeated that exact spot thousands of times. A decision with positive EV is called +EV; one with negative EV is -EV. A +EV decision makes money in the long run even when you lose the individual hand today.',
          `Formula: EV(Call) = (% Win × Chips You Win) − (% Lose × Chips You Risk). Suppose you face a 50-chip all-in bet into a 100-chip pot on the flop (150 chips in the middle to win) holding a clean 9-out flush draw (${FLUSH_BY_RIVER} to hit by the river). Assume the flush wins and every miss loses:`,
        ],
        bullets: [
          `Win ${pct(hitByRiver(9), 2)} × 150 = +${num(hitByRiver(9) * 150, 2)} chips; Lose ${pct(1 - hitByRiver(9), 2)} × 50 = −${num((1 - hitByRiver(9)) * 50, 2)} chips.`,
          `Net EV = ${num(hitByRiver(9) * 150, 2)} − ${num((1 - hitByRiver(9)) * 50, 2)}, about +${EV_FLUSH_ALLIN_CALL} chips per call on average. Even though you miss almost two-thirds of the time, the call gains about ${EV_FLUSH_ALLIN_CALL} chips each time you make it, averaged over many repeats.`,
          'Notice the turn contrast: if that same 50-chip bet into 100 happens on the turn (1 card left, equity = ' + FLUSH_RIVER + '), direct call EV is ' + EV_FLUSH_TURN_CALL_HALF + ' chips: negative unless you win enough extra chips on the river when you hit.',
        ],
        mathBox: {
          formula: 'EV = (Equity × Pot To Win) − ((1 − Equity) × Call)',
          inputs: `Flop all-in call of 50 to win 150 with 9-out flush draw (${FLUSH_BY_RIVER})`,
          result: `About +${EV_FLUSH_ALLIN_CALL} chips per call, so the call is +EV. On the turn (${FLUSH_RIVER}), the same call averages ${EV_FLUSH_TURN_CALL_HALF} chips and needs about ${IMPLIED_FLUSH_TURN_HALF} extra chips won on the river to break even.`,
        },
      },
      {
        heading: 'Implied Odds & The 15-To-1 Set-Mining Rule',
        paragraphs: [
          'Implied odds account for the future chips you expect to win on later streets when your draw lands. They are the reason calling a 3BB preflop raise with 5♠ 5♦ hoping to flop a set (called set-mining) can be profitable even though you only flop a set about 1 time in 8.5.',
          `Exact math: you flop a set (or better) with a pocket pair ${FLOP_SET_PCT} of the time. Calling a 3BB raise into a 4.5BB pot (0.5 + 1 blinds + the 3BB raise) requires winning roughly ${SET_MINE_IMPLIED_EXTRA}BB in extra postflop chips, on average, each time you hit just to break even. Because you do not always win a big pot even when you hit, many players use a 15-to-1 rule of thumb (some prefer 20 to 1).`,
        ],
        bullets: [
          'The 15-to-1 Set-Mining Rule: Both you and the raiser should have stacks of at least 15 times the call size (e.g., 45BB+ deep to call a 3BB raise; 150BB+ deep to call a 10BB 3-bet).',
          'Disguised draws have high implied odds (hidden sets, wheel straights, off-radar backdoors).',
          'Obvious draws have low implied odds (when the fourth spade hits the board, opponents often stop paying you off).',
        ],
        cards: ['5s', '5d'],
      },
    ],
    keyTakeaways: [
      'Expected value (EV) measures long-run average profit; a +EV call can still lose 65% of the time and make money over a large sample.',
      `A pocket pair flops a set only ${FLOP_SET_PCT} of the time (about 1 in 8.5), so check the 15-to-1 stack rule before set-mining.`,
      'Hidden hands (sets, well-disguised straights) carry high implied odds; obvious four-flush rivers carry low implied odds.',
    ],
    mythBuster: {
      myth: 'If I called with a flush draw and missed the river, I made a bad call.',
      truth: 'Do not grade a decision by the river card. If your call was +EV given pot odds and implied odds, it was a winning decision even when you miss.',
    },
    beginnerTrap:
      'Set-mining a short-stacked opponent (only 25BB effective) against a 3BB raise: even when you flop a set, they do not have enough chips left to pay for the roughly 7.5 misses you have for every hit.',
    proTip:
      'Before stretching direct pot odds with "implied odds," ask two questions: (1) Does my opponent have enough chips left? (2) Is my opponent actually the type who pays off big bets when my card hits?',
    lingoSlugs: ['expected-value', 'implied-odds', 'effective-stack', 'pot-odds'],
    quickCheck: {
      prompt: 'A call loses this time. What tells you whether the decision made sense?',
      options: [
        'The price and likely outcomes when you called',
        'The next card by itself',
        'Whether another player criticized the call',
      ],
      answerIndex: 0,
      feedback: 'Expected value considers the average across possible outcomes. One river card shows only one of those outcomes.',
    },
  },

  'stacks-and-the-pot': {
    phaseNumber: 3,
    headline: 'Compare Stacks With the Pot',
    summary:
      'Divide the smaller remaining stack by the pot. A low ratio means there are fewer chips left to bet relative to what is already in the middle.',
    workedExample:
      'The pot is 20 chips and the shorter remaining stack is 60. The stack-to-pot ratio is three. A pot-sized bet would use one third of that stack.',
    durationMin: 6,
    sections: [
      {
        heading: 'Computing SPR In One Second On The Flop',
        paragraphs: [
          'SPR stands for stack-to-pot ratio. It is the smaller remaining stack (the effective stack from Lesson 1.3.4) divided by the pot when the flop arrives: SPR = Effective Stack ÷ Flop Pot.',
          'Why does this one number shape every postflop street? Because the lower the SPR, the easier it is to get all the chips in by the river, which lowers the hand strength needed to commit your stack.',
        ],
        bullets: [
          `Low SPR (under 4, e.g., 4-bet pots or short-stack 3-bet pots; 76BB into 49.5BB = SPR ${SPR_4BET_100}): top pair with a good kicker and overpairs (QQ, KK, AA) are usually happy to play for stacks. Speculative draws lose implied odds.`,
          `Medium SPR (4 to 10, e.g., 100BB 3-bet pots like 91BB into 19.5BB = SPR ${SPR_3BET_100}, or a live raised pot like 188 chips into 27 chips = SPR ${SPR_LIVE_MED}): strong top pairs and overpairs can still get all in on dry boards, but proceed carefully against big turn or river raises.`,
          `High SPR (over 10, e.g., 100BB single-raised pot like 97.5BB into 5.5BB = SPR ${SPR_SRP_100}): one pair is rarely strong enough to play for 100BB or more. Deep stacks reward two pair or better: sets, straights, and nut flushes.`,
        ],
        cards: ['Ah', 'Kd', 'Kc', '8s', '3d'],
        mathBox: {
          formula: 'SPR = Effective Remaining Stack ÷ Flop Pot Size',
          inputs: 'With 100BB stacks: a single-raised pot (one raise and a call) leaves 97.5 behind with 5.5 in the pot, a 3-bet pot leaves 91 with 19.5, and a 4-bet pot leaves 76 with 49.5',
          result: `Single-raised pot SPR ${SPR_SRP_100} (high), 3-bet pot SPR ${SPR_3BET_100} (medium), 4-bet pot SPR ${SPR_4BET_100} (low)`,
        },
      },
      {
        heading: 'Using SPR To Prevent Costly One-Pair Stack-Offs',
        paragraphs: [
          'See how SPR clarifies confusing spots: you hold A♥ K♦ on a K♣ 8♠ 3♦ flop. In a 4-bet pot (SPR ' + SPR_4BET_100 + '), getting all-in with top pair top kicker is almost always right; folding it there gives up too much.',
          `In a deep single-raised pot (SPR ${SPR_SRP_100}), if your opponent check-raises the turn and shoves 80BB on the river, your single pair of kings is usually behind a set or two pair. High SPR usually calls for two pair or better to commit your whole stack.`,
        ],
        bullets: [
          'Plan your SPR preflop: 3-betting QQ+ and AK lowers the SPR to a level where one big pair plays well.',
          'Suited connectors and small pairs prefer a high SPR (10+), so your well-hidden strong hands can win big pots.',
          'Calculate SPR with the effective (smaller) stack: extra chips above your opponent’s stack cannot be won or lost.',
        ],
      },
    ],
    keyTakeaways: [
      'SPR = Effective Remaining Stack ÷ Flop Pot Size.',
      'Low SPR (under 4): top pair and overpairs usually commit. Medium SPR (4-10): strong pairs bet for value but respect big raises. High SPR (over 10): one pair rarely commits; look for sets, two pair or better, and nut draws.',
      'Hands like AA and KK like a low SPR (via 3-betting); hands like 66 and 87s like a high SPR (via deep stacks).',
    ],
    mythBuster: {
      myth: 'Pocket aces or top pair top kicker should always go all-in on the flop or turn regardless of stack depth.',
      truth: `At SPR ${SPR_4BET_100}, yes: you are committed. At SPR ${SPR_SRP_100}+ (100BB-200BB deep in a single-raised pot), committing your stack with one pair against heavy turn and river aggression is one of the fastest ways to lose a buy-in.`,
    },
    beginnerTrap:
      'Ignoring SPR in deep-stack cash games and putting 150BB into a 6BB single-raised pot with top pair and a weak kicker.',
    proTip:
      'Make checking SPR a habit the moment the flop lands: "Effective stack divided by pot: low, medium, or high?"',
    lingoSlugs: ['spr', 'effective-stack', '3-bet', 'implied-odds'],
    quickCheck: {
      prompt: 'The pot is 20 chips. You have 100 left and your only opponent has 60. What is the stack-to-pot ratio?',
      options: [
        '5',
        '3',
        '8',
      ],
      answerIndex: 1,
      feedback: 'Use the smaller remaining stack. You can each contribute at most 60 more, and 60 divided by 20 is 3.',
    },
  },
}, PHASE_3_CHOICE_WHY);
