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
      'A tournament stack keeps the same chips while the blinds rise, so your stack in big blinds falls. Change your plan as you move from deep, to middle, to short.',
    workedExample:
      `You start with 20,000 chips at 100/200: ${EARLY_BB} big blinds. Hours later you hold 30,000 at 1,000/2,000 with a 2,000 big blind ante: ${MID_BB} big blinds, an M of ${MID_M}.`,
    durationMin: 9,
    sections: [
      {
        heading: 'Measure in Big Blinds, Not Chips',
        paragraphs: [
          'Course 1 taught you to read a stack in big blinds and to use M, the number of rounds of the table you can pay without winning a pot. In a tournament, both fall every time the level goes up.',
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
          'With 100 big blinds or more, play much like a cash game. You can play suited connectors and small pairs in position because a big hand can win a big pot.',
          'Avoid risking your whole stack early with one pair. Busting early with a marginal hand ends your tournament, while patience keeps you in.',
        ],
      },
      {
        heading: 'Middle: Antes Make Stealing Worth More',
        paragraphs: [
          'Once antes start, there is more money in the middle before anyone acts. Raising first from late seats wins that money more often, so open a little wider from the cutoff and button.',
          'Players with 20 to 40 big blinds can re-raise all in against frequent openers. Fold more speculative hands, because you can no longer wait for them to pay off.',
        ],
      },
      {
        heading: 'Late: Short Stacks and Push or Fold',
        paragraphs: [
          'Below about 15 big blinds, most decisions become all in or fold, as you practised in Course 1. A small raise then a fold wastes chips you need.',
          'Watch the stacks around you. A short stack behind you may call all in with many hands, and a big stack can put you all in at any time.',
        ],
      },
    ],
    keyTakeaways: [
      'Measure your stack in big blinds and M at every new level.',
      'Deep: play like a cash game and avoid big pots with one pair. Middle: steal more once antes start.',
      'Short: switch to all in or fold below about 15 big blinds.',
    ],
    mythBuster: {
      myth: 'You should play the same way all tournament long.',
      truth: 'The same chips are worth fewer big blinds every level. The right play changes with the stack depth.',
    },
    beginnerTrap:
      'Still playing small pairs and suited connectors for set value with 15 big blinds. They need deep stacks to pay off.',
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
      feedback: '18,000 ÷ 1,200 = 15 big blinds: time to think in all-in-or-fold terms.',
    },
    transferExample: {
      prompt: 'Antes have just started and everyone folds to you on the button. Compared with the level before antes, should you raise more hands or fewer?',
      options: ['More hands', 'Fewer hands'],
      answerIndex: 0,
      explanation: 'Antes add money to the middle, so winning the blinds and antes is worth more and stealing pays more often.',
      retryExample: 'At 500/1,000 with a 1,000 big blind ante there are 2,500 chips in the middle before anyone acts, compared with 1,500 without the ante.',
    },
  },

  'c2-icm-final-tables': {
    headline: 'Use ICM at Final Tables',
    summary:
      'At a final table, prize money is paid by finishing place, so chips you could lose are worth more than chips you could win. ICM turns that into how often you must win to call.',
    workedExample:
      `Five players remain. You have the second-biggest stack. Calling the chip leader’s all in needs about ${C_FT_VS_BIG_PCT} to win, while calling the shortest stack’s all in needs about ${C_FT_VS_SHORT_PCT}.`,
    durationMin: 9,
    sections: [
      {
        heading: 'Chips Are Not Money at a Final Table',
        paragraphs: [
          'Course 1 introduced ICM, the Independent Chip Model. It turns every stack into a share of the prize pool. At a final table its effect is large, because each place you move up pays more.',
          `For example, say the payouts are 35%, 25%, 18%, 12% and 10% of the prize pool, and the stacks are 40,000, 25,000, 20,000, 10,000 and 5,000. The leader holds 40% of the chips but only ${FT_LEADER_EQ} of the prize money. The shortest stack holds 5% of the chips but ${FT_SHORT_EQ} of the prize money, because fifth place is already paid.`,
        ],
      },
      {
        heading: 'Who Can Bust You Matters',
        paragraphs: [
          'You hold 25,000. If the chip leader puts you all in and you lose, you finish fifth. If the 5,000 stack puts you all in and you lose, you still have 20,000.',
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
          'When a bigger stack can bust you, call all in only with your strongest hands.',
          'When you cover a player, you can call them more widely, because losing does not end your tournament.',
          'The chip leader can raise often against medium stacks, who must avoid busting.',
          'Short stacks: every pay jump you reach is real money, but blinds also shrink you. Pick spots to move all in first, rather than waiting until you are forced.',
        ],
        paragraphs: [
          'Before each decision, look at who covers whom and how big the next pay jump is.',
        ],
      },
    ],
    keyTakeaways: [
      'Prize money follows finishing place, so losing chips costs more than winning chips gains.',
      `Facing a bigger stack’s all in needs much more than 50%: here about ${C_FT_VS_BIG_PCT}.`,
      'Call wider against stacks you cover, and tighten against stacks that cover you.',
    ],
    mythBuster: {
      myth: 'At a final table, a call that wins chips on average is always right.',
      truth: 'Chips you lose can drop you places, and chips you win add less money. Many calls that gain chips on average lose prize money.',
    },
    beginnerTrap:
      'Calling the chip leader’s all in with a medium hand because it would be a call in a cash game.',
    proTip:
      'Practise final-table spots with an ICM calculator after each tournament. Enter the real stacks and payouts from a hand you played.',
    lingoSlugs: ['icm', 'all-in', 'effective-stack', 'fold-equity', 'mtt'],
    actionLinks: [
      { label: 'Open the ICM Calculator', href: '/tools/icm-calculator' },
    ],
    quickCheck: {
      prompt: 'At a final table, who usually needs the stronger hand to call an all in?',
      options: ['A player who is covered by the bettor', 'A player who covers the bettor', 'Both need the same hand'],
      answerIndex: 0,
      feedback: 'If the bettor covers you, losing ends your tournament, so ICM asks for a stronger hand.',
    },
    transferExample: {
      prompt: 'You have the biggest stack at a final table. A medium stack must avoid busting before the shortest stack. Should you raise their blind often or rarely?',
      options: ['Often', 'Rarely'],
      answerIndex: 0,
      explanation: 'The medium stack needs a strong hand to call you, so your raises win the blinds more often.',
      retryExample: 'Four players left, one very short. The two medium stacks fold most hands to the leader’s raises, because busting before the short stack costs them a pay jump.',
    },
  },

  'c2-satellites-and-bounties': {
    headline: 'Satellites and Bounty Tournaments',
    summary:
      'A satellite pays equal seats, so extra chips stop mattering once you are sure of a seat. A bounty tournament pays a prize for each player you knock out, so calls get cheaper.',
    workedExample:
      `Eleven players remain in a satellite that awards ten equal seats. One player has only 2,000 chips. You have 20,000 and a 25,000 stack puts you all in. You need about ${C_SAT_NEED_PCT} to call, so you fold even pocket aces.`,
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
          'A short stack must take risks before the blinds eat it.',
          'Check the payout first: some satellites also pay cash for the place just outside the seats.',
        ],
      },
      {
        heading: 'Bounty Tournaments',
        paragraphs: [
          'In a bounty tournament, also called a knockout, part of each entry is a bounty on that player. Whoever knocks a player out collects it. In progressive versions, part of each bounty you win is added to your own.',
          'A bounty is extra prize for winning the pot, so it lowers the share of the time you need to win a call against a player you cover.',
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
          'Satellites are a cheaper way to reach a big event, but you need the time for both tournaments.',
          'Bounty events reward calling stacks you cover; regular events reward survival and pay jumps more.',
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
      'In bounty events, the bounty only helps when you cover the player. If they cover you, losing still ends your tournament.',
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
          'Course 1 showed you the Omaha rule. Use exactly two of your four hole cards and exactly three of the five board cards. Pot-Limit Omaha, often written PLO, also limits every bet to the size of the pot, which the next lesson teaches.',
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
          'Three or four cards of one suit: you can only use two, so the extra cards of that suit are wasted and block your own flush.',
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
          'Play fewer hands than you would in Hold’em, and prefer hands that can make the nut straight or the nut flush.',
        ],
      },
    ],
    keyTakeaways: [
      'Use exactly two hole cards and three board cards. Strong hands are common in Omaha.',
      'Choose connected, suited (ideally double-suited) hands that can make the nuts.',
      'Avoid three of a suit, weak lone pairs, danglers and small flush draws.',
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
      prompt: 'The flop has two hearts. You hold 8♥ 6♥ and an opponent may hold the ace of hearts. Why is your flush draw riskier in Omaha than in Hold’em?',
      options: ['Higher flushes are common because players hold four cards', 'Flushes are not allowed in Omaha'],
      answerIndex: 0,
      explanation: 'With four cards each, players hold suited aces and kings far more often, so a small flush can lose to a bigger one.',
      retryExample: 'On K♥ 9♥ 4♣, A♥ 5♥ draws to the nut flush, while 7♥ 6♥ draws to a flush that loses to any higher heart.',
    },
  },

  'c2-plo-pot-limit-math': {
    headline: 'Pot-Limit Betting and Nut Draws',
    summary:
      'In pot-limit games the largest raise is the size of the pot after you call. Learn to count it, and use the big draws Omaha gives you, with the right number of unseen cards.',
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
          'Live dealers will count the pot for you if you say “pot” and ask. Online, the pot button does it.',
        ],
      },
      {
        heading: 'Big Draws: Count the Outs',
        paragraphs: [
          'Four hole cards make huge draws possible. A wrap is a straight draw that uses three or four of your cards around the board.',
          `With J♥ 10♦ 8♠ 7♣ on 9♦ 6♥ 2♣, any 5, 7, 8 or 10 makes a straight. You hold a 7, an 8 and a 10, so 3 of each are left, plus all 4 fives: 13 cards. With ${OMAHA_UNSEEN_ON_FLOP} unseen cards, you hit on the turn ${WRAP_TURN} of the time and by the river ${WRAP_RIVER} of the time.`,
        ],
        cards: { hero: ['Jh', 'Td', '8s', '7c'], board: ['9d', '6h', '2c'] },
      },
      {
        heading: 'Nut Draws First',
        bullets: [
          'A draw to the nuts can win a big pot when it hits. A draw to the second-best hand can lose one.',
          'Big draws often have as much equity as a made hand on the flop, so betting and raising them is common in PLO.',
          'The pot-limit cap means stacks go in over several streets. Plan which turn cards you would continue on before you call the flop.',
        ],
        paragraphs: [
          'Use pot odds from Course 1 exactly as before, but count unseen cards as 45 after the flop and 44 after the turn.',
        ],
      },
    ],
    keyTakeaways: [
      'Largest raise = the bet you face plus the pot after your call.',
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
      'Practise the pot-limit count with a calculator until you can do it in your head, so you never slow the game or misstate a raise.',
    lingoSlugs: ['outs', 'equity', 'pot-odds', 'the-nuts', 'semi-bluff'],
    actionLinks: [
      { label: 'Open the PLO Bet Calculator', href: '/tools/plo-bet-calculator' },
      { label: 'Open the PLO Outs Calculator', href: '/tools/plo-outs-calculator' },
    ],
    quickCheck: {
      prompt: 'The pot is 30 and an opponent bets 30. What is the largest raise you can make, as a raise-to amount?',
      options: ['60', '90', '120'],
      answerIndex: 2,
      feedback: 'Call 30 to make the pot 90, then raise 90 more: 30 + 90 = 120.',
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
