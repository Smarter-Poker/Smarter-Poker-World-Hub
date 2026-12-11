/**
 * COURSE 2, UNIT A: BANKROLL AND MOVING UP (Days 31-37)
 * Lesson text keyed by topic; course2Lessons.mjs places each topic in its
 * 'lesson-c2-a-N' slot. Every figure is computed from pokerMath.js or
 * course2Math.mjs, never typed by hand.
 */

import { num, pct, rakeFor, riskOfRuin } from '../../../lib/learn/pokerMath.js';
import {
  bankrollForRiskOfRuin,
  bbPer100,
  chanceOfNoCash,
  entryFeeShare,
  hourlyRate,
  inBuyIns,
  rakePer100Hands,
  winRateInterval,
} from '../../../lib/learn/course2Math.mjs';

// Bankroll from risk of ruin (win rate and standard deviation in big blinds per 100 hands).
export const A_BR_5_AT_5 = bankrollForRiskOfRuin(5, 80, 0.05);
export const A_BR_5_AT_1 = bankrollForRiskOfRuin(5, 80, 0.01);
export const A_BR_2_AT_1 = bankrollForRiskOfRuin(2, 80, 0.01);
const BI_5_AT_5 = num(inBuyIns(A_BR_5_AT_5, 100));
const BI_5_AT_1 = num(inBuyIns(A_BR_5_AT_1, 100));
const BI_2_AT_1 = num(inBuyIns(A_BR_2_AT_1, 100));
const ROR_2_30BI = pct(riskOfRuin(2, 80, 3000));
const NO_CASH_10 = pct(chanceOfNoCash(0.15, 10));
const NO_CASH_20 = pct(chanceOfNoCash(0.15, 20));

// Shot taking: bankroll 6,000; 1/2 buy-in 200; 2/5 buy-in 500; shot budget 3 buy-ins at 2/5.
export const A_SHOT = Object.freeze({
  bankroll: 6000,
  lowBuyIn: 200,
  highBuyIn: 500,
  shotBuyIns: 3,
});
const SHOT_LOW_BI = num(inBuyIns(A_SHOT.bankroll, A_SHOT.lowBuyIn));
const SHOT_HIGH_BI = num(inBuyIns(A_SHOT.bankroll, A_SHOT.highBuyIn));
const SHOT_BUDGET = A_SHOT.shotBuyIns * A_SHOT.highBuyIn;
const AFTER_SHOT = A_SHOT.bankroll - SHOT_BUDGET;
const AFTER_SHOT_LOW_BI = num(inBuyIns(AFTER_SHOT, A_SHOT.lowBuyIn));

// Tracking: +600 big blinds over 12,000 hands; 70 hours for +1,050.
const TRACK_RATE = bbPer100(600, 12000);
const TRACK_RANGE = winRateInterval(TRACK_RATE, 80, 12000);
const TRACK_LOW = num(TRACK_RANGE.low);
const TRACK_HIGH = num(TRACK_RANGE.high);
const TRACK_HOURLY = num(hourlyRate(1050, 70));
const RANGE_10K = winRateInterval(5, 80, 10000);

// Rake: 10% up to a 5 cap; a 1/2 table that pays 3 per hand on average, 9 players.
const RAKE_SMALL_POT = rakeFor(40, 0.1, 5);
const RAKE_BIG_POT = rakeFor(120, 0.1, 5);
const RAKE_BIG_POT_SHARE = pct(RAKE_BIG_POT / 120);
const RAKE_TABLE = rakePer100Hands(3, 2, 9);
const RAKE_TABLE_BB = num(RAKE_TABLE.table);
const RAKE_SEAT_BB = num(RAKE_TABLE.perPlayer);
const FEE_SHARE_112 = pct(entryFeeShare(100, 12));
const FEE_SHARE_215 = pct(entryFeeShare(200, 15));

export const UNIT_A_LESSONS = {
  'c2-bankroll-rules': {
    headline: 'Size Your Bankroll',
    summary:
      'A bankroll is money set aside only for poker. Measure it in buy-ins for the game you play, and size it from how much results swing, not from how good you feel.',
    workedExample:
      `A player who truly wins 5 big blinds per 100 hands, with swings of 80 big blinds per 100 hands, needs about ${BI_5_AT_5} buy-ins to keep the chance of going broke near 5%, and about ${BI_5_AT_1} buy-ins to keep it near 1%.`,
    durationMin: 8,
    sections: [
      {
        heading: 'A Bankroll Is Not a Session Budget',
        paragraphs: [
          'Course 1 had you set a play budget for one session. A bankroll is bigger and lasts longer: all the money you have set aside for poker, kept apart from rent, bills and savings. If you lost all of it, your everyday life would not change.',
          'Players measure a cash-game bankroll in buy-ins. One buy-in is usually 100 big blinds, so at a game with a 2 big blind, one buy-in is 200 and a bankroll of 4,000 is 20 buy-ins.',
        ],
      },
      {
        heading: 'Why Good Players Still Go Broke',
        paragraphs: [
          'Poker results swing far more than most new players expect. Players describe the size of those swings with the standard deviation: a number that says how far a typical 100 hands lands from your average. In no-limit Hold’em cash games, 80 big blinds per 100 hands is a common figure, while a solid winner may average only a few big blinds per 100 hands.',
          'Win rate is written as big blinds per 100 hands. A 5 big blind per 100 hand winner earns, on average, 5 big blinds every 100 hands, while a single 100 hands can easily swing 80 big blinds either way.',
          'Risk of ruin is the chance that a losing stretch takes your whole bankroll before your edge shows up. The bigger the bankroll in buy-ins, the smaller that chance.',
        ],
        mathBox: {
          formula: 'Bankroll (big blinds) = standard deviation² × ln(1 ÷ risk) ÷ (2 × win rate)',
          inputs: 'Win rate 5 and standard deviation 80, both per 100 hands. Risk 5%, then 1%.',
          result: `5% risk: about ${num(A_BR_5_AT_5, 0)} big blinds, or ${BI_5_AT_5} buy-ins. 1% risk: about ${num(A_BR_5_AT_1, 0)} big blinds, or ${BI_5_AT_1} buy-ins.`,
        },
      },
      {
        heading: 'A Smaller Edge Needs Far More Money',
        paragraphs: [
          `Cut the win rate from 5 to 2 big blinds per 100 hands and the bankroll for 1% risk grows to about ${BI_2_AT_1} buy-ins. With only 30 buy-ins, that smaller winner faces about a ${ROR_2_30BI} chance of going broke.`,
          'The formula also assumes you know your true win rate. You do not, and nobody does after a few thousand hands. That is why many players keep 30 or more buy-ins for cash games and treat 20 as a floor, not a target.',
          'If you do not yet win at all, no bankroll protects you. The risk of ruin of a losing player is 100% over time. The bankroll rule keeps a winner in the game through bad luck. It does not turn a losing player into a winner.',
        ],
      },
      {
        heading: 'Tournaments Swing Even More',
        paragraphs: [
          `Most tournament entries finish out of the money. Suppose you cash 15% of the time, which is a solid result. The chance of 10 entries in a row with no cash is about ${NO_CASH_10}, and the chance of 20 in a row is about ${NO_CASH_20}. Over a long tournament career, streaks like that are certain to happen.`,
          'Because a few deep runs pay for many empty entries, tournament players commonly keep 100 or more buy-ins for the events they play, and more for very large fields.',
        ],
      },
    ],
    keyTakeaways: [
      'A bankroll is money set aside only for poker, measured in buy-ins of the game you play.',
      `Variance math, not confidence, sets the size: about ${BI_5_AT_5} buy-ins for 5% risk and ${BI_5_AT_1} for 1% at a 5 big blind per 100 win rate.`,
      'A smaller or unknown edge needs more buy-ins, and no bankroll rescues a losing player.',
    ],
    mythBuster: {
      myth: 'A good player only needs a few buy-ins because skill wins quickly.',
      truth: 'Even a real winner loses for long stretches. The bankroll exists to survive those stretches, so its size comes from how much results swing.',
    },
    beginnerTrap:
      'Counting money you need for bills as part of your bankroll. A bankroll you cannot afford to lose changes how you play the moment it shrinks.',
    proTip:
      'Write your bankroll and your minimum buy-ins for each stake on one line, such as “4,000 = 20 buy-ins of 1/2, play 1/2 while above 20.” A rule written in advance is easier to follow.',
    lingoSlugs: ['buy-in', 'variance', 'expected-value', 'cash-game', 'mtt'],
    quickCheck: {
      prompt: 'Your poker money is 3,000 and the game you play has a 200 buy-in. How many buy-ins is your bankroll?',
      options: ['15 buy-ins', '30 buy-ins', '1.5 buy-ins'],
      answerIndex: 0,
      feedback: 'Divide the bankroll by one buy-in: 3,000 ÷ 200 = 15. That is below the 20 buy-in floor many players use for this game.',
    },
    transferExample: {
      prompt: 'Two players both play 1/2. One wins about 5 big blinds per 100 hands, the other about 2. Who needs the larger bankroll for the same risk?',
      options: ['The 2 big blind per 100 player', 'The 5 big blind per 100 player'],
      answerIndex: 0,
      explanation: 'A smaller edge takes longer to outrun the swings, so it needs more buy-ins for the same chance of going broke.',
      retryExample: `At 1% risk, a 5 big blind winner needs about ${BI_5_AT_1} buy-ins, while a 2 big blind winner needs about ${BI_2_AT_1}.`,
    },
  },

  'c2-move-up-and-down': {
    headline: 'Take a Shot, Then Move Down by Rule',
    summary:
      'Moving up is a planned test with a fixed budget. Decide before you start how many buy-ins you will risk at the bigger game and when you will move back down.',
    workedExample:
      `With ${A_SHOT.bankroll.toLocaleString('en-US')} and a 1/2 buy-in of ${A_SHOT.lowBuyIn}, you hold ${SHOT_LOW_BI} buy-ins. A shot at 2/5 risks ${A_SHOT.shotBuyIns} buy-ins of ${A_SHOT.highBuyIn}. If all three are lost, ${AFTER_SHOT.toLocaleString('en-US')} remains, ${AFTER_SHOT_LOW_BI} buy-ins of 1/2.`,
    durationMin: 7,
    sections: [
      {
        heading: 'What a Shot Is',
        paragraphs: [
          'Taking a shot means playing a bigger game than your bankroll normally supports, with a small part of your bankroll that you have set aside for the attempt. The shot ends when that part is gone or when you reach the point where your bankroll supports the bigger game on its own.',
          'The point of a shot is to try a tougher game without risking the bankroll that keeps you in your normal game.',
        ],
      },
      {
        heading: 'Plan the Numbers Before You Sit',
        paragraphs: [
          `For example, say your bankroll is ${A_SHOT.bankroll.toLocaleString('en-US')}. At 1/2 with a ${A_SHOT.lowBuyIn} buy-in, that is ${SHOT_LOW_BI} buy-ins, comfortable. At 2/5 with a ${A_SHOT.highBuyIn} buy-in, the same money is only ${SHOT_HIGH_BI} buy-ins, far too few to play there full time.`,
          `So you set a shot budget of ${A_SHOT.shotBuyIns} buy-ins at 2/5, which is ${SHOT_BUDGET.toLocaleString('en-US')}. If it is lost, you still hold ${AFTER_SHOT.toLocaleString('en-US')}, or ${AFTER_SHOT_LOW_BI} buy-ins of 1/2, and you go straight back to 1/2.`,
        ],
        mathBox: {
          formula: 'Buy-ins = bankroll ÷ buy-in of the game',
          inputs: `${A_SHOT.bankroll.toLocaleString('en-US')} at 1/2 (${A_SHOT.lowBuyIn}) and at 2/5 (${A_SHOT.highBuyIn}); shot of ${A_SHOT.shotBuyIns} × ${A_SHOT.highBuyIn}`,
          result: `${SHOT_LOW_BI} buy-ins at 1/2, ${SHOT_HIGH_BI} at 2/5. After a lost shot: ${AFTER_SHOT_LOW_BI} buy-ins at 1/2.`,
        },
      },
      {
        heading: 'Move Down Without Shame',
        paragraphs: [
          'Moving down is part of the plan, not a defeat. Write the moving-down line next to the moving-up line, for example: “play 2/5 while the bankroll holds 25 buy-ins of 2/5, drop to 1/2 below 20.”',
        ],
        bullets: [
          'Count a shot by buy-ins lost, never by how unlucky the hands felt.',
          'Stop a shot early if you notice you are playing scared or chasing. Those are reasons to move down even with budget left.',
          'Check the bigger game first: who is playing, how big the pots are and how much rake it takes.',
          'Moving up because you are winning a lot this week is not a plan. A few good weeks are well inside normal swings.',
        ],
      },
    ],
    keyTakeaways: [
      'A shot risks a fixed number of buy-ins of the bigger game, chosen before you sit down.',
      'When the shot budget is gone, move back down at once. The rest of the bankroll protects your normal game.',
      'Write both lines in advance: when you move up and when you move down.',
    ],
    mythBuster: {
      myth: 'If you lose a shot, you just need to win it back at the same stakes.',
      truth: 'Chasing at the bigger game risks the bankroll that supports your normal game. The plan already decided what happens next: you move down.',
    },
    beginnerTrap:
      'Turning a three buy-in shot into five, then eight, after each loss. Every “one more” is a new decision made under pressure instead of the plan made at home.',
    proTip:
      'Take shots when you are rested and the bigger game looks soft, not after a losing night at your usual stakes.',
    lingoSlugs: ['buy-in', 'variance', 'tilt', 'cash-game'],
    quickCheck: {
      prompt: `Your shot budget is ${A_SHOT.shotBuyIns} buy-ins of ${A_SHOT.highBuyIn} at 2/5. You have lost all three. What does the plan say?`,
      options: ['Buy in once more to get even', 'Move back down to 1/2 now', 'Stay at 2/5 with a short buy-in'],
      answerIndex: 1,
      feedback: 'The shot ends when its budget is gone. Moving down protects the bankroll that supports your normal game.',
    },
    transferExample: {
      prompt: 'Your bankroll is 4,000. Your normal game has a 100 buy-in and the next game up has a 300 buy-in. How many buy-ins of the bigger game is your whole bankroll?',
      options: ['About 13', 'Exactly 40'],
      answerIndex: 0,
      explanation: '4,000 ÷ 300 is about 13.3 buy-ins, too few to play the bigger game full time, but enough to set aside a small shot.',
      retryExample: 'With 4,000 and a 100 buy-in game, you hold 40 buy-ins. A shot of three 300 buy-ins risks 900 and leaves 3,100, still 31 buy-ins of the smaller game.',
    },
  },

  'c2-track-results': {
    headline: 'Track Your Results Honestly',
    summary:
      'Log every session the same way, including the bad ones, and read your win rate with its range. A few thousand hands tell you very little.',
    workedExample:
      `You are up 600 big blinds over 12,000 hands: ${num(TRACK_RATE)} big blinds per 100 hands. With swings of 80 per 100 hands, your true rate could reasonably be anywhere from ${TRACK_LOW} to ${TRACK_HIGH}.`,
    durationMin: 8,
    sections: [
      {
        heading: 'Log Every Session the Same Way',
        paragraphs: [
          'A results log is only useful if it is complete. Record every session, winning or losing, on the day you play it.',
        ],
        bullets: [
          'Date, game, stakes and whether it was live or online.',
          'Start and end time, so you know the hours you played.',
          'Total bought in and total cashed out. The difference is your result.',
          'Hands played, if the site shows them. Live, about 30 hands per hour is a common estimate for a full table.',
          'One sentence about how you played: rested, tired, focused, tilted.',
        ],
      },
      {
        heading: 'Two Ways to Measure: Per Hour and Per 100 Hands',
        paragraphs: [
          `Per hour is result ÷ hours. Up 1,050 over 70 hours is ${TRACK_HOURLY} per hour. It is easy to understand, and it is how live players usually compare games.`,
          `Per 100 hands is big blinds won ÷ hands × 100. Up 600 big blinds over 12,000 hands is ${num(TRACK_RATE)} big blinds per 100 hands. It lets you compare games with different stakes and speeds.`,
        ],
        mathBox: {
          formula: 'Range for your true win rate ≈ measured rate ± 1.96 × standard deviation ÷ √(hands ÷ 100)',
          inputs: `Measured ${num(TRACK_RATE)} big blinds per 100, standard deviation 80, over 12,000 hands`,
          result: `About ${TRACK_LOW} to ${TRACK_HIGH} big blinds per 100 hands. A losing true rate is still possible.`,
        },
      },
      {
        heading: 'Why Honesty Matters More Than the Number',
        paragraphs: [
          `Even after 10,000 hands, a real 5 big blind per 100 winner could measure anywhere from about ${num(RANGE_10K.low)} to ${num(RANGE_10K.high)} big blinds per 100. Short samples flatter some players and crush others.`,
          'So never leave out a losing night because it felt unlucky, and never stop logging after a bad week. A log with gaps describes the player you wish you were.',
          'Use your log to spot patterns you can act on: which games you do best in, what time of night you start losing focus, and how often you broke your own stop rules.',
        ],
      },
    ],
    keyTakeaways: [
      'Log every session the same day: game, stakes, hours, hands, money in, money out and how you felt.',
      'Measure results per hour and in big blinds per 100 hands.',
      'Read your win rate as a range. A few thousand hands cannot prove you are a winner.',
    ],
    mythBuster: {
      myth: 'After a month of winning, you know you are a winning player.',
      truth: 'A month is usually a few thousand hands, and the range around that result is wide enough to include losing. Keep logging and judge your decisions as well as your results.',
    },
    beginnerTrap:
      'Writing down only the sessions you remember. Memory keeps the big wins and the bad beats and drops the quiet losing nights.',
    proTip:
      'Add one line to every log entry: the best and worst decision you made. Over months, that column teaches you more than the money column.',
    lingoSlugs: ['variance', 'expected-value', 'buy-in'],
    actionLinks: [
      { label: 'Open Session Notes', href: '/hub/training/session-notes' },
      { label: 'Win Rate Confidence Calculator', href: '/tools/winrate-confidence-calculator' },
    ],
    quickCheck: {
      prompt: 'You won 300 big blinds over 6,000 hands. What is your win rate in big blinds per 100 hands?',
      options: ['50 big blinds per 100', '0.5 big blinds per 100', '5 big blinds per 100'],
      answerIndex: 2,
      feedback: '300 ÷ 6,000 × 100 = 5. It is a short sample, so the true rate could be far from 5.',
    },
    transferExample: {
      prompt: 'After a losing night you think about leaving it out of your log because the cards were bad. What keeps the log useful?',
      options: ['Record the losing night like any other', 'Leave it out as an unlucky outlier'],
      answerIndex: 0,
      explanation: 'Every session belongs in the log. Leaving out losses makes the win rate look better than it is.',
      retryExample: 'You lost 2 buy-ins in a session where you played well. Log the loss and add a note that your decisions were sound. Both facts are useful later.',
    },
  },

  'c2-rake-cost': {
    headline: 'What the Rake Costs You',
    summary:
      'Rake is the house fee taken from pots or tournament entries. Count it per 100 hands and you will see it can be larger than a typical winner’s edge.',
    workedExample:
      `If a 1/2 table pays the house 3 per hand on average, it pays ${RAKE_TABLE_BB} big blinds every 100 hands. Shared by 9 players, that averages ${RAKE_SEAT_BB} big blinds per 100 hands per seat.`,
    durationMin: 7,
    sections: [
      {
        heading: 'How Cash-Game Rake Works',
        paragraphs: [
          'In most live cash games the house takes a percentage of each pot, up to a maximum called the cap. Many rooms do not take rake from a pot that ends before the flop.',
          `With 10% up to a cap of 5, a 40 pot pays ${RAKE_SMALL_POT} and a 120 pot pays ${RAKE_BIG_POT}. The cap means the big pot pays only ${RAKE_BIG_POT_SHARE} of itself, while small pots pay the full 10%.`,
        ],
      },
      {
        heading: 'Count It Per 100 Hands',
        paragraphs: [
          'Rake is easy to ignore one pot at a time. Measured per 100 hands, it is one of the biggest numbers in your results.',
        ],
        mathBox: {
          formula: 'Rake per 100 hands (big blinds) = average rake per hand × 100 ÷ big blind; per seat = that ÷ players',
          inputs: 'Average rake 3 per hand at a 1/2 game with 9 players',
          result: `The table pays ${RAKE_TABLE_BB} big blinds per 100 hands, about ${RAKE_SEAT_BB} per seat on average.`,
        },
        bullets: [
          `Compare that with a solid winner’s 5 big blinds per 100 hands: the average seat pays more than three times that much to the house.`,
          'Dealer tips are paid from your winnings too. They are a kind choice and a real cost, so count them in your log.',
          'Online games usually take a smaller share per hand, but they deal many more hands per hour, so the total still adds up.',
        ],
      },
      {
        heading: 'Tournament Fees',
        paragraphs: [
          `A tournament listed as 100 + 12 puts 100 in the prize pool and 12 to the house: ${FEE_SHARE_112} of what you pay. A 200 + 15 event takes ${FEE_SHARE_215}. A lower fee share leaves more of every entry in the prize pool.`,
        ],
      },
      {
        heading: 'What Rake Means for How You Play',
        paragraphs: [
          'You cannot avoid rake, but you can stop paying it for nothing.',
        ],
        bullets: [
          'Small pots that you win without a showdown pay the full percentage, so loose limped pots are expensive for everyone.',
          'Calling many small pots “to see a flop” adds up. Tight, purposeful play wastes less to the rake.',
          'When two games look equally soft, the one with the lower rake leaves more for the players.',
        ],
      },
    ],
    keyTakeaways: [
      'Rake is a percentage of each pot up to a cap, or a fee added to each tournament entry.',
      `Measured per 100 hands, a typical live table pays the house more than many winners earn: here ${RAKE_SEAT_BB} big blinds per seat.`,
      'Lower rake, fewer small pointless pots and counting tips in your log all help.',
    ],
    mythBuster: {
      myth: 'Rake is a few chips a pot, so it hardly matters.',
      truth: 'Across hundreds of hands, rake is often the largest cost at the table. It is one reason many players lose over time even when they play about as well as the field.',
    },
    beginnerTrap:
      'Comparing games only by stakes. Two 1/2 games can take very different rake, and the difference shows up in every session.',
    proTip:
      'Before you sit, ask the floor how the rake works: the percentage, the cap, whether it is taken before the flop and any jackpot drop.',
    lingoSlugs: ['rake', 'cash-game', 'buy-in', 'mtt'],
    actionLinks: [
      { label: 'Open the Rake Calculator', href: '/tools/rake-calculator' },
    ],
    quickCheck: {
      prompt: 'A room takes 10% of each pot up to a cap of 5. How much rake does a 30 pot pay?',
      options: ['5', '3', '0.5'],
      answerIndex: 1,
      feedback: '10% of 30 is 3, which is under the cap of 5, so the pot pays 3.',
    },
    transferExample: {
      prompt: 'Tournament A costs 50 + 10. Tournament B costs 100 + 10. Which keeps a larger share of each entry in the prize pool?',
      options: ['Tournament B', 'Tournament A'],
      answerIndex: 0,
      explanation: 'B’s fee is 10 of 110, about 9.1%. A’s fee is 10 of 60, about 16.7%.',
      retryExample: 'A 30 + 5 event sends 5 of 35, about 14.3%, to the house. A 300 + 25 event sends 25 of 325, about 7.7%.',
    },
  },

  'c2-game-and-seat-selection': {
    headline: 'Choose Your Game and Seat',
    summary:
      'Your results depend on who you play against as much as on how you play. Choose the softest game you can and a seat with the loosest players acting before you.',
    workedExample:
      'Two 1/2 tables have open seats. At the first, most hands see four or five players on the flop and several players call to the river. At the second, most pots end with one raise. The first table usually offers more chances to win chips with good hands.',
    durationMin: 7,
    sections: [
      {
        heading: 'Game Selection Is a Skill',
        paragraphs: [
          'Your edge is the gap between your decisions and your opponents’ decisions. Sitting with players who make bigger mistakes makes that gap wider, without you changing anything about your play.',
          'Phase 5 of Course 1 taught you to spot calling stations, nits and maniacs. Use those labels before you sit: watch a table for a few hands while you wait.',
        ],
        bullets: [
          'Many players seeing each flop and calling down with weak pairs: usually a good sign.',
          'Big stacks in front of loose players: more chips to win with your strong hands.',
          'A table full of quiet, tight players who raise or fold: usually the toughest kind.',
        ],
      },
      {
        heading: 'Pick Your Seat',
        paragraphs: [
          'Position is about who acts before you. A player directly to your right acts just before you on almost every hand, so you see what they did before you decide.',
        ],
        bullets: [
          'Loose players to your right: you can raise to isolate them and play pots against them with position.',
          'Aggressive players to your right, not your left. A player on your left acts after you and can raise behind you on most hands.',
          'Ask the floor for a seat change when a better seat opens. It is a normal request.',
        ],
        tableHighlight: {
          seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'],
          active: ['CO', 'BTN'],
          note: 'You are on the button. A loose player in the cutoff acts just before you.',
        },
      },
      {
        heading: 'Know When to Leave',
        paragraphs: [
          'Tables change. When the loose players leave and the game turns tight and aggressive, it is fine to ask for a table change or end the session.',
          'Playing a tough game to prove you can is a cost, not a strategy. Your bankroll lesson applies here too: protect it by playing where your edge is largest.',
        ],
      },
    ],
    keyTakeaways: [
      'Choosing a softer game raises your edge without changing your play.',
      'Sit with loose players and aggressive players to your right when you can, so they act before you.',
      'Leave or change tables when a game turns tough. Ego is not a reason to stay.',
    ],
    mythBuster: {
      myth: 'Good players should be able to beat any table.',
      truth: 'Every player has a bigger edge against some opponents than others. Strong players choose games carefully because it raises their win rate.',
    },
    beginnerTrap:
      'Sitting in the first open seat at the first table called. A minute of watching often shows which table is softer.',
    proTip:
      'Put your name on the waiting list for two games at once if the room allows it, then take the one that looks better when you are called.',
    lingoSlugs: ['calling-station', 'nit', 'maniac', 'in-position', 'waitlist', 'exploitative-play'],
    actionLinks: [
      { label: 'Table Selection Calculator', href: '/tools/table-selection-calculator' },
    ],
    quickCheck: {
      prompt: 'Which seat helps you most at a table with one very loose player?',
      options: ['The seat to the loose player’s left', 'The seat to the loose player’s right', 'Any seat, it makes no difference'],
      answerIndex: 0,
      feedback: 'Sitting to their left means they act just before you, so you see their action before you decide.',
    },
    transferExample: {
      prompt: 'Your table has turned into six tight, aggressive regulars. A softer game has a seat open. What is the better choice?',
      options: ['Move to the softer game', 'Stay to prove you can beat them'],
      answerIndex: 0,
      explanation: 'Your edge is larger against players who make more mistakes. Moving is a skill decision.',
      retryExample: 'The calling station on your right leaves and a strong player takes the seat. Watching for a better seat or table is part of playing well.',
    },
  },
};
