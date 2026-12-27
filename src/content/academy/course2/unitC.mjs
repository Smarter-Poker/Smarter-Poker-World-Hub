/**
 * COURSE 2, UNIT C: TOURNAMENTS IN DEPTH AND YOUR FIRST OMAHA (Days 45-52)
 * Lesson text keyed by topic; course2Lessons.mjs places each topic in its
 * 'lesson-c2-c-N' slot. Final table ICM figures come from pokerMath.icmEquities
 * and icmCallThreshold; satellite seat figures come from the exact satellite
 * module (src/lib/poker/satelliteIcm.mjs, the one the Satellite Calculator
 * uses); Omaha counts and pot-limit sizes from course2Math.mjs.
 */

import { bountyRequiredEquity, depthIn, icmCallThreshold, icmEquities, mRatio, num, pct } from '../../../lib/learn/pokerMath.js';
import {
  OMAHA_UNSEEN_ON_FLOP,
  hitByRiverFrom,
  hitNextCard,
  omahaShowdownHands,
  potLimitMaxRaiseTo,
  startingHands,
} from '../../../lib/learn/course2Math.mjs';
import { solveSatelliteSpot } from '../../../lib/poker/satelliteIcm.mjs';

// Stack depth through the stages.
const EARLY_BB = num(depthIn(20000, 200));
const MID_BB = num(depthIn(30000, 2000));
const MID_M = num(mRatio(30000, 1000, 2000, 2000));
const LATE_BB = num(depthIn(12000, 4000));
const LATE_M = num(mRatio(12000, 2000, 4000, 4000), 1);

// Five-handed final table, payouts in % of the prize pool.
export const C_FT_STACKS = Object.freeze([40000, 25000, 20000, 10000, 5000]);
export const C_FT_PAYOUTS = Object.freeze([35, 25, 18, 12, 10]);
const FT_EQ = icmEquities([...C_FT_STACKS], [...C_FT_PAYOUTS]);
const FT_VS_BIG = icmCallThreshold([...C_FT_STACKS], [...C_FT_PAYOUTS], 1, 0);
const FT_VS_SHORT = icmCallThreshold([...C_FT_STACKS], [...C_FT_PAYOUTS], 1, 4);
export const C_FT_VS_BIG_PCT = pct(FT_VS_BIG.icm);
export const C_FT_VS_SHORT_PCT = pct(FT_VS_SHORT.icm);
const FT_LEADER_EQ = pct(FT_EQ[0] / 100);
const FT_SHORT_EQ = pct(FT_EQ[4] / 100);

// Satellite: 11 players left, 10 equal seats.
export const C_SAT_STACKS = Object.freeze([20000, 25000, 9000, 9000, 9000, 9000, 9000, 9000, 9000, 9000, 2000]);
const SAT_CALL = solveSatelliteSpot({ stacks: [...C_SAT_STACKS], seats: 10, heroIndex: 0, villainIndex: 1 });
export const C_SAT_NEED_PCT = pct(SAT_CALL.requiredEquity);
const SAT_NOW_PCT = pct(SAT_CALL.seatProbability);

// Bounty: call 10,000 into 11,500 with and without a bounty worth 5,000 chips.
const BOUNTY_PLAIN = pct(bountyRequiredEquity(10000, 11500, 0));
const BOUNTY_WITH = pct(bountyRequiredEquity(10000, 11500, 5000));

// Omaha counts and pot-limit sizes.
const PLO_HANDS = startingHands(4).toLocaleString('en-US');
const NLH_HANDS = startingHands(2).toLocaleString('en-US');
const PLO_SHOWDOWN = omahaShowdownHands();
const NFD_BY_RIVER = pct(hitByRiverFrom(9, OMAHA_UNSEEN_ON_FLOP));
export const C_PL_OPEN = potLimitMaxRaiseTo(3, 2);
export const C_PL_BB_RERAISE = potLimitMaxRaiseTo(10, 7, 2);
export const C_PL_FLOP_RAISE = potLimitMaxRaiseTo(40, 20);
const WRAP_TURN = pct(hitNextCard(13, OMAHA_UNSEEN_ON_FLOP));
const WRAP_RIVER = pct(hitByRiverFrom(13, OMAHA_UNSEEN_ON_FLOP));

export const UNIT_C_LESSONS = {
  'c2-tournament-stages': {
    headline: 'Play Each Tournament Stage',
    summary:
      'If your chip count stays the same while the blinds rise, you have fewer big blinds. Adapt to your stack depth at every stage of a tournament.',
    workedExample:
      `You start with 20,000 chips at 100/200: ${EARLY_BB} big blinds. Hours later you hold 30,000 at 1,000/2,000 with a 2,000 big blind ante: ${MID_BB} big blinds, an M of ${MID_M}.`,
    durationMin: 9,
    sections: [
      {
        heading: 'Measure in Big Blinds, Not Chips',
        paragraphs: [
          'Divide your chips by the big blind to find your stack depth. M estimates how many orbits of blinds and antes you can afford at the current level. Recalculate both when the level changes.',
        ],
        mathBox: {
          formula: 'Big blinds = stack ÷ big blind; M = stack ÷ (small blind + big blind + all antes in a round)',
          inputs: '20,000 at 100/200; 30,000 at 1,000/2,000 with a 2,000 big blind ante; 12,000 at 2,000/4,000 with a 4,000 big blind ante',
          result: `${EARLY_BB} big blinds early. ${MID_BB} big blinds and M ${MID_M} in the middle. ${LATE_BB} big blinds and M ${LATE_M} late.`,
        },
      },
      {
        heading: 'Early: Deep Stacks',
        paragraphs: [
          'With 100 big blinds or more behind both players, suited connectors and small pairs can be worth a call in position against a small raise. A strong hand can win a big pot.',
          'Compare the price with the hands you can beat. Even top pair with the best kicker can be a fold against a huge bet from a tight player.',
        ],
      },
      {
        heading: 'Middle: Antes Make Stealing Worth More',
        paragraphs: [
          'Antes add chips to the pot before anyone acts. If the players behind you defend at the same rate, opening a little wider from late position can pay off.',
          'Watch for all-in re-raises from stacks of 20 to 40 big blinds. Shorter effective stacks leave less to win when a speculative call hits.',
        ],
      },
      {
        heading: 'Late: Short Stacks and Push or Fold',
        paragraphs: [
          'Below about 15 big blinds, consider moving all in first. Small raises can still work, depending on position and payouts.',
          'Check the stacks behind you. Who can call for less? Who can put your whole stack at risk by raising?',
        ],
      },
    ],
    keyTakeaways: [
      'Measure your stack in big blinds and M at every new level.',
      'Deep stacks leave room to play after the flop. Consider the price and position.',
      'Short stacks can often move all in first to put pressure on the blinds.',
    ],
    mythBuster: {
      myth: 'You should play the same way all tournament long.',
      truth: 'The same chips are worth fewer big blinds when the big blind rises. The right play changes with the stack depth.',
    },
    beginnerTrap:
      'Calling too much with small pairs when the stacks leave little to win if you flop a set.',
    proTip:
      'At each break, write your stack, the next level’s big blind and your M. It takes one minute and tells you which plan to use next.',
    lingoSlugs: ['mtt', 'ante', 'effective-stack', 'fold-equity', 'all-in'],
    actionLinks: [
      { label: 'Open the M-Ratio Calculator', href: '/tools/m-ratio-calculator' },
    ],
    quickCheck: {
      prompt: 'You have 18,000 chips at 600/1,200 blinds. How many big blinds is that?',
      options: ['15', '30', '1.5'],
      answerIndex: 0,
      feedback: '18,000 divided by 1,200 is 15 big blinds. Recheck your depth at the next level.',
    },
    transferExample: {
      prompt: 'Antes have just started and everyone folds to you on the button. Compared with the level before antes, should you raise more hands or fewer?',
      options: ['More hands', 'Fewer hands'],
      answerIndex: 0,
      explanation: 'Antes make a successful steal more valuable. With other conditions unchanged, that can make more opening raises worthwhile.',
      retryExample: 'At 500/1,000 with a 1,000 big blind ante there are 2,500 chips in the middle before anyone acts, compared with 1,500 without the ante.',
    },
  },

  'c2-icm-final-tables': {
    headline: 'Use ICM at Final Tables',
    summary:
      'With several pay jumps left, losing chips usually costs more in expected prize money than gaining the same number adds. Use ICM to estimate the price of a call.',
    workedExample:
      `In this five-player example, ignore blinds, antes and ties. With 25,000, you need about ${C_FT_VS_BIG_PCT} to win against the leader’s shove and ${C_FT_VS_SHORT_PCT} against the shortest stack’s shove.`,
    durationMin: 9,
    sections: [
      {
        heading: 'Chips Are Not Money at a Final Table',
        paragraphs: [
          'The Independent Chip Model, or ICM, uses stack sizes and payouts to estimate each player’s share of the prize pool. It assumes equal skill and ignores position.',
          `Payouts are 35%, 25%, 18%, 12% and 10%. The stacks are 40,000, 25,000, 20,000, 10,000 and 5,000. ICM values the leader’s 40% of the chips at ${FT_LEADER_EQ} of the prize pool. The shortest stack has 5% of the chips and ${FT_SHORT_EQ} in expected prizes. Everyone has locked up 10%.`,
        ],
      },
      {
        heading: 'Who Can Bust You Matters',
        paragraphs: [
          'Ignore blinds, antes and ties. You have 25,000. Lose an all-in call against the chip leader and you finish fifth. Lose a call against the 5,000 shove and you keep 20,000.',
        ],
        mathBox: {
          formula: 'Win share needed = (value now − value if you lose) ÷ (value if you win − value if you lose)',
          inputs: 'Your 25,000 stack, payouts 35/25/18/12/10, against the 40,000 stack and against the 5,000 stack',
          result: `Against the leader: about ${C_FT_VS_BIG_PCT}. Against the short stack: about ${C_FT_VS_SHORT_PCT}. A chip count alone would say 50% for both.`,
        },
      },
      {
        heading: 'Playing a Final Table',
        bullets: [
          'When losing would knock you out, check how much extra equity you need to call.',
          'Covering a short stack often lets you call wider against a similar range.',
          'As chip leader, look for medium stacks that fold often to protect their chance at a pay jump.',
          'Short stacks: every pay jump you reach is real money, but blinds also shrink you. Pick spots to move all in first, rather than waiting until you are forced.',
        ],
        paragraphs: [
          'Before each decision, look at who covers whom and how big the next pay jump is.',
        ],
      },
    ],
    keyTakeaways: [
      'With several pay jumps left, the cost of losing chips can exceed the value of gaining as many.',
      `In this example the break-even win rate against the leader is about ${C_FT_VS_BIG_PCT}.`,
      'Call wider against stacks you cover, and tighten against stacks that cover you.',
    ],
    mythBuster: {
      myth: 'At a final table, a call that wins chips on average is always right.',
      truth: 'Chips you lose can drop you places, and chips you win add less money. Many calls that gain chips on average lose prize money.',
    },
    beginnerTrap:
      'Calling the chip leader’s all-in with a medium hand because it would be a call in a cash game.',
    proTip:
      'Practice final-table spots with an ICM calculator after each tournament. Enter the real stacks and payouts from a hand you played.',
    lingoSlugs: ['icm', 'all-in', 'effective-stack', 'fold-equity', 'mtt'],
    actionLinks: [
      { label: 'Open the ICM Calculator', href: '/tools/icm-calculator' },
    ],
    quickCheck: {
      prompt: 'At a final table with several pay jumps left, who usually needs a stronger hand to call a shove at similar pot odds and against similar ranges?',
      options: ['A player who is covered by the bettor', 'A player who covers the bettor', 'Both need the same hand'],
      answerIndex: 0,
      feedback: 'If the bettor covers you, losing ends your tournament, so ICM asks for a stronger hand.',
    },
    transferExample: {
      prompt: 'You lead the final table. A medium stack folds their big blind too often to outlast the shortest stack. Should you raise their blind often or rarely?',
      options: ['Often', 'Rarely'],
      answerIndex: 0,
      explanation: 'The medium stack needs a strong hand to call you, so your raises win the blinds more often.',
      retryExample: 'Four players left, one very short. The two medium stacks fold most hands to the leader’s raises, because busting before the short stack costs them a pay jump.',
    },
  },

  'c2-satellites-and-bounties': {
    headline: 'Satellites and Bounty Tournaments',
    summary:
      'In an equal-seat satellite, extra chips add little once a seat is nearly certain. In a knockout, a bounty you can win lowers the equity needed to call.',
    workedExample:
      `Eleven players compete for ten equal seats. You have 20,000. The leader shoves 25,000. Eight others have 9,000 each and one has 2,000. Ignoring blinds, antes and ties, ICM requires about ${C_SAT_NEED_PCT} to call. Fold even pocket aces.`,
    durationMin: 9,
    sections: [
      {
        heading: 'Satellites: Every Winner Gets the Same Prize',
        paragraphs: [
          'A satellite is a tournament whose prize is an entry, called a seat, into a bigger event. Everyone who wins a seat gets the same prize, no matter how many chips they finish with.',
          'So once your stack is very likely to win a seat, more chips add almost nothing, and losing chips can cost you the seat.',
        ],
        mathBox: {
          formula: 'ICM with ten equal prizes and eleven players',
          inputs: 'You 20,000; the bettor 25,000; eight players with 9,000; one with 2,000',
          result: `Your chance of a seat is already about ${SAT_NOW_PCT}. Calling needs about ${C_SAT_NEED_PCT} to win. No starting hand is that strong, so fold.`,
        },
        bullets: [
          'Near the end, a big stack can often fold into a seat.',
          'Even a short stack may be able to wait if another stack is much shorter. Compare the next blind costs.',
          'Check the payout first: some satellites also pay cash for the place just outside the seats.',
        ],
      },
      {
        heading: 'Bounty Tournaments',
        paragraphs: [
          'In a bounty tournament, also called a knockout, part of each entry is a bounty on that player. Whoever knocks a player out collects it. In progressive versions, part of each bounty you win is added to your own.',
          'Heads-up against a player you cover, count the immediate knockout reward in chip equivalents. This estimate ignores pay jumps and ties.',
        ],
        mathBox: {
          formula: 'Share needed = call ÷ (pot + call + bounty value)',
          inputs: 'Call 10,000 into a pot of 11,500; bounty worth 5,000 chips',
          result: `Without the bounty: ${BOUNTY_PLAIN}. With it: ${BOUNTY_WITH}.`,
        },
      },
      {
        heading: 'Satellite or Regular Event?',
        bullets: [
          'A satellite can offer a lower entry fee. Budget time for both events and include every attempt in your costs.',
          'In a knockout, check whose bounty you can win. In every format, check the next pay jump.',
          'Count each event’s fee and buy-in against your bankroll the same way, whatever its format.',
        ],
        paragraphs: [
          'Read the structure sheet before you register: the prize, the payout table and how bounties work.',
        ],
      },
    ],
    keyTakeaways: [
      'Satellite seats are all worth the same, so protect a near-certain seat even with strong hands.',
      `A bounty lowers the share of the time a call must win, here from ${BOUNTY_PLAIN} to ${BOUNTY_WITH}.`,
      'Read the payout structure before you register, and size it to your bankroll like any entry.',
    ],
    mythBuster: {
      myth: 'Folding pocket aces is always a mistake.',
      truth: 'Near the end of a satellite, a call can risk a seat you have almost already won while gaining almost nothing.',
    },
    beginnerTrap:
      'Calling all in near a satellite bubble because the hand is strong, without checking whether you would have won a seat by folding.',
    proTip:
      'In bounty events, count an immediate bounty only if you can eliminate the opponent. If they have more chips, they can survive losing the hand.',
    lingoSlugs: ['icm', 'mtt', 'sng', 'all-in', 'equity'],
    actionLinks: [
      { label: 'Open the Satellite Calculator', href: '/tools/satellite-calculator' },
      { label: 'Open the Bounty Calculator', href: '/tools/bounty-calculator' },
    ],
    quickCheck: {
      prompt: 'In a satellite with ten equal seats and eleven players left, why can a big stack fold a strong hand?',
      options: ['Folding makes them more chips', 'Strong hands lose more often in satellites', 'Extra chips add almost nothing to a seat they nearly have'],
      answerIndex: 2,
      feedback: 'Every seat is worth the same, so a big stack gains little from winning and can lose a seat by losing.',
    },
    transferExample: {
      prompt: 'In a bounty tournament you cover a player who moves all in. Compared with the same call without a bounty, do you need to win more or less often?',
      options: ['Less often', 'More often'],
      answerIndex: 0,
      explanation: 'The bounty adds to what the call wins, so the break-even share goes down.',
      retryExample: `Calling 10,000 into 11,500 needs ${BOUNTY_PLAIN} with no bounty and ${BOUNTY_WITH} with a bounty worth 5,000 chips.`,
    },
  },

  'c2-plo-hand-selection': {
    headline: 'Start Pot-Limit Omaha: Choose Your Hands',
    summary:
      'In Pot-Limit Omaha you get four cards and must use exactly two of them. Good starting hands have all four cards working together and can make the best possible hand.',
    workedExample:
      'A♠ K♠ Q♥ J♥ is suited twice and connected: every card helps make straights and flushes. K♦ 7♣ 7♠ 2♥ has a pair and little else, so it rarely makes the best hand.',
    durationMin: 9,
    sections: [
      {
        heading: 'The Rules You Already Know, Plus Four Cards',
        paragraphs: [
          'In four-card Pot-Limit Omaha, or PLO, use exactly two hole cards and three board cards. You can bet up to the pot. When facing a bet, count your call in the pot before calculating your maximum raise.',
          `Four cards give ${PLO_HANDS} possible starting hands, compared with ${NLH_HANDS} in Hold’em. At showdown each player has ${PLO_SHOWDOWN} different five-card hands to choose from (6 pairs of hole cards × 10 sets of three board cards), so strong hands are much more common.`,
        ],
        cards: { hero: ['As', 'Ks', 'Qh', 'Jh'] },
      },
      {
        heading: 'What Makes a Good Starting Hand',
        bullets: [
          'Connected: cards close in rank, such as J-10-9-8, make many straight draws. Gaps make fewer.',
          'Double-suited: two cards of one suit and two of another give you two flush chances.',
          'Nut potential: an ace with a card of the same suit can make the best possible flush, called the nut flush.',
          'High pairs that work with the other cards, such as aces with a suited king, play well.',
        ],
        paragraphs: [
          'The best hands have high cards that are connected and double-suited, like A♠ K♠ Q♥ J♥.',
        ],
      },
      {
        heading: 'Hands That Look Good but Are Not',
        bullets: [
          'With three or four cards of a suit, you can still use only two. Each extra card of that suit leaves one fewer to come on the board.',
          'One weak pair with two unrelated cards, such as 7-7 with K and 2.',
          'Small flush draws: a non-nut flush often loses to a higher flush in Omaha, because many players hold suited cards.',
          'A “dangler”: one card that does not connect or share a suit with the other three.',
        ],
        paragraphs: ['Each of these wastes part of your hand, and in Omaha you need all four cards pulling their weight.'],
      },
      {
        heading: 'Draw to the Best Hand',
        paragraphs: [
          `Because strong hands are common, aim to make the nuts, the best possible hand. A nut flush draw with 9 outs on the flop arrives by the river about ${NFD_BY_RIVER} of the time. In Omaha there are ${OMAHA_UNSEEN_ON_FLOP} unseen cards after the flop, not 47, because you hold four cards.`,
          'Choose hands that can make the nut straight or nut flush. Even when you make a flush, a full house can beat it on a paired board.',
        ],
      },
    ],
    keyTakeaways: [
      'Use exactly two hole cards and three board cards. Strong hands are common in Omaha.',
      'Choose connected, suited (ideally double-suited) hands that can make the nuts.',
      'Check for danglers, small flush draws and cards that block your own draws.',
    ],
    mythBuster: {
      myth: 'Four cards means you can play almost any hand.',
      truth: 'Every player has four cards, so the winning hand is usually very strong. Hands that make second-best flushes and straights lose big pots.',
    },
    beginnerTrap:
      'Playing hands with three hearts because “that is a lot of hearts.” Only two can play, and the third is one less heart for your flush.',
    proTip:
      'Before calling, ask whether your draw is to the nuts. A draw to the second-best hand often wins a small pot or loses a big one.',
    lingoSlugs: ['the-nuts', 'suited', 'equity', 'outs'],
    quickCheck: {
      prompt: 'Which Pot-Limit Omaha starting hand is strongest?',
      options: ['K♦ 7♣ 7♠ 2♥', 'Q♥ J♥ 10♠ 9♠', '9♥ 6♥ 4♥ 2♥'],
      answerIndex: 1,
      feedback: 'Q-J-10-9 double-suited is connected and has two flush chances. Four hearts waste two cards, and the lone sevens rarely make the best hand.',
    },
    transferExample: {
      prompt: 'The flop has two hearts. Your four cards include 8♥ 6♥ and two non-hearts. Why is this draw vulnerable in Omaha?',
      options: ['Higher flushes are common because players hold four cards', 'Flushes are not allowed in Omaha'],
      answerIndex: 0,
      explanation: 'With four cards each, players hold suited aces and kings far more often, so a small flush can lose to a bigger one.',
      retryExample: 'On K♥ 9♥ 4♣, compare A♥ 5♥ J♣ 2♠ with 7♥ 6♥ Q♣ 3♦. If the turn is 2♥, both make a flush. The ace-high flush wins at that point.',
    },
  },

  'c2-plo-pot-limit-math': {
    headline: 'Pot-Limit Betting and Nut Draws',
    summary:
      'In pot-limit games, count your call in the pot to find the largest raise increment. In Omaha, count all four of your hole cards when working out the number of unseen cards.',
    workedExample:
      `At 1/2 with no one in yet, the largest first raise is to ${C_PL_OPEN}. On a flop with 20 in the pot, if an opponent bets 20, the largest raise is to ${C_PL_FLOP_RAISE}.`,
    durationMin: 9,
    sections: [
      {
        heading: 'How a Pot-Sized Raise Is Counted',
        paragraphs: [
          'In pot limit, you may bet up to the size of the pot. When raising, you first count the call as if you had made it, then raise by the size of the pot after that call.',
        ],
        mathBox: {
          formula: 'Largest raise-to = the bet you face + the pot after you call',
          inputs: 'Blinds 1/2, first to act: pot 3, bet faced 2',
          result: `Call 2 makes the pot 5, then raise 5 more: raise to ${C_PL_OPEN}.`,
        },
        bullets: [
          `Big blind facing a raise to 7 after the small blind folds: pot 1 + 2 + 7 = 10, you already have 2 in, so a call is 5 and the pot becomes 15. The largest raise is to ${C_PL_BB_RERAISE}.`,
          `Flop: pot 20, an opponent bets 20. Your call makes it 60, so the largest raise is to ${C_PL_FLOP_RAISE}.`,
          'In live pot-limit play, ask “How much is in the pot?” Saying “pot” alone can commit you to a pot-sized bet or raise.',
        ],
      },
      {
        heading: 'Big Draws: Count the Outs',
        paragraphs: [
          'A wrap has more than eight straight outs. Different pairs of your four hole cards can complete a straight, but each straight still uses exactly two hole cards.',
          `With J♥ 10♦ 8♠ 7♣ on 9♦ 6♥ 2♣, any 5, 7, 8 or 10 makes a straight. Four fives and three of each other rank give 13 outs among ${OMAHA_UNSEEN_ON_FLOP} unseen cards. The chance of seeing one of those 13 is ${WRAP_TURN} on the turn and ${WRAP_RIVER} by the river.`,
        ],
        cards: { hero: ['Jh', 'Td', '8s', '7c'], board: ['9d', '6h', '2c'] },
      },
      {
        heading: 'Nut Draws First',
        bullets: [
          'A draw to the nuts can win a big pot when it hits. A draw to the second-best hand can lose one.',
          'A big draw can have as much equity as a made hand on the flop. Betting or raising can also win the pot immediately.',
          'Before calling the flop, plan which turns to continue on. Deep stacks can leave room for several rounds of betting.',
        ],
        paragraphs: [
          'Use pot odds from Course 1 exactly as before, but count unseen cards as 45 after the flop and 44 after the turn.',
        ],
      },
    ],
    keyTakeaways: [
      'Maximum raise-to amount equals the current total bet plus the pot after matching it.',
      `At 1/2 the largest first raise is to ${C_PL_OPEN}; facing a 20 bet into 20, the largest raise is to ${C_PL_FLOP_RAISE}.`,
      'Count Omaha outs against 45 unseen cards on the flop, and prefer draws to the nuts.',
    ],
    mythBuster: {
      myth: 'A pot-sized raise is twice the bet you face.',
      truth: `It depends on the pot too. Facing a 20 bet into 20, twice the bet would be 40, but the largest raise is to ${C_PL_FLOP_RAISE}.`,
    },
    beginnerTrap:
      'Using Hold’em card counts in Omaha. With four cards in your hand, there are 45 unseen cards after the flop, not 47.',
    proTip:
      'Practice the pot-limit count with a calculator until you can do it in your head, so you never slow the game or misstate a raise.',
    lingoSlugs: ['outs', 'equity', 'pot-odds', 'the-nuts', 'semi-bluff'],
    actionLinks: [
      { label: 'Open the PLO Bet Calculator', href: '/tools/plo-bet-calculator' },
      { label: 'Open the PLO Outs Calculator', href: '/tools/plo-outs-calculator' },
    ],
    quickCheck: {
      prompt: 'The pot is 30 and an opponent bets 30. What is the largest raise you can make, as a raise-to amount?',
      options: ['60', '90', '120'],
      answerIndex: 2,
      feedback: 'Count a call of 30 in the pot to get 90. Add the raise of 90 to the bet of 30 for a total of 120.',
    },
    transferExample: {
      prompt: 'In Omaha you have 9 outs on the flop. How many unseen cards should you count against?',
      options: ['45', '47'],
      answerIndex: 0,
      explanation: '52 cards minus your 4 hole cards and the 3 flop cards leaves 45.',
      retryExample: `With 9 outs and 45 unseen cards, you hit by the river about ${NFD_BY_RIVER} of the time.`,
    },
  },
};
