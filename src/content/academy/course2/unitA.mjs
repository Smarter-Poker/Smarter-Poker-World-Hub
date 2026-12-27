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
      `Assume a fixed game, a true win rate of 5 big blinds per 100 hands and a standard deviation of 80 for each 100-hand block. The model estimates ${BI_5_AT_5} buy-ins for a 5% risk of ruin and ${BI_5_AT_1} for 1%.`,
    durationMin: 8,
    sections: [
      {
        heading: 'A Bankroll Is Not a Session Budget',
        paragraphs: [
          'Course 1 had you set a play budget for one session. A bankroll is bigger and lasts longer: all the money you have set aside for poker, kept apart from rent, bills and savings. If you lost all of it, your everyday life would not change.',
          'Cash players often count buy-ins of 100 big blinds. A table may allow other amounts. With a big blind of 2, a 100-big-blind buy-in is 200. A bankroll of 4,000 then represents 20 buy-ins.',
        ],
      },
      {
        heading: 'Why Good Players Still Go Broke',
        paragraphs: [
          'Standard deviation measures how widely results vary around the average. Suppose independent blocks of 100 hands have an average profit of 5 big blinds and a standard deviation of 80. We will use those numbers to estimate risk at fixed stakes. The estimate assumes a stable edge after costs.',
          'A win rate of 5 big blinds per 100 hands means an average gain of 5 over each block of 100. Individual blocks can swing by 80 big blinds or more in either direction.',
          'Risk of ruin is the probability of running out of poker funds if you continue indefinitely without adding money. With a positive edge and otherwise identical conditions, a bigger bankroll reduces this risk.',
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
          'At fixed stakes, a player with a negative win rate who keeps playing indefinitely without adding money faces a 100% risk of ruin in this model. A larger bankroll cannot create an edge.',
        ],
      },
      {
        heading: 'Tournaments Swing Even More',
        paragraphs: [
          `Suppose every tournament entry independently has a 15% chance of cashing. The chance of missing every payout over the next 10 entries is about ${NO_CASH_10}. Over the next 20 it is about ${NO_CASH_20}. Cash frequency alone does not tell you if a player is profitable.`,
          'Because a few deep runs pay for many empty entries, tournament players commonly keep 100 or more buy-ins for the events they play, and more for very large fields.',
        ],
      },
    ],
    keyTakeaways: [
      'A bankroll is money set aside only for poker, measured in buy-ins of the game you play.',
      `In this model with a standard deviation of 80 BB per 100 hands and 100 BB per buy-in, the estimated requirements are: about ${BI_5_AT_5} buy-ins for 5% risk and ${BI_5_AT_1} for 1% at a win rate of 5 BB per 100 hands.`,
      'A smaller or unknown edge needs more buy-ins, and no bankroll rescues a losing player.',
    ],
    mythBuster: {
      myth: 'A good player only needs a few buy-ins because skill wins quickly.',
      truth: 'Even a real winner loses for long stretches. The bankroll exists to survive those stretches, so its size comes from how much results swing.',
    },
    beginnerTrap:
      'Counting money you need for bills as part of your bankroll. A bankroll you cannot afford to lose changes how you play the moment it shrinks.',
    proTip:
      'Write your bankroll and your minimum buy-ins for each stake on one line, such as “4,000 = 20 buy-ins of 1/2, play 1/2 with at least 20 buy-ins.” A rule written in advance is easier to follow.',
    lingoSlugs: ['buy-in', 'variance', 'expected-value', 'cash-game', 'mtt'],
    quickCheck: {
      prompt: 'Your poker money is 3,000 and the game you play has a 200 buy-in. How many buy-ins is your bankroll?',
      options: ['15 buy-ins', '30 buy-ins', '1.5 buy-ins'],
      answerIndex: 0,
      feedback: 'Divide the bankroll by one buy-in: 3,000 ÷ 200 = 15. That is below the 20 buy-in floor many players use for this game.',
    },
    transferExample: {
      prompt: 'Two players play 1/2 with the same standard deviation. One wins about 5 big blinds per 100 hands, the other about 2. Who needs the larger bankroll for the same risk?',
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
          'Taking a shot means trying higher stakes with a fixed loss limit that you can afford. Set two boundaries in advance. Stop when the trial budget runs out or when the bankroll meets your rule for regular play. You can always stop sooner.',
          'The point of a shot is to try a tougher game without risking the bankroll that keeps you in your normal game.',
        ],
      },
      {
        heading: 'Plan the Numbers Before You Sit',
        paragraphs: [
          `For example, a bankroll of ${A_SHOT.bankroll.toLocaleString('en-US')} covers ${SHOT_LOW_BI} buy-ins of ${A_SHOT.lowBuyIn} at 1/2. At 2/5 with a ${A_SHOT.highBuyIn} buy-in, it covers only ${SHOT_HIGH_BI}. That falls below the example minimum of 20.`,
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
          'A separate rule for regular play might be to start at 2/5 with at least 25 buy-ins and return to 1/2 below 20. Between those thresholds you stay at your current level or move down.',
        ],
        bullets: [
          'Count a shot by buy-ins lost, never by how unlucky the hands felt.',
          'If fear or the urge to chase losses takes over, end the session even with budget left.',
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
      'Keep any trial within your normal spending limits. Skip it if you are tired or tempted to chase losses.',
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
      explanation: '4,000 ÷ 300 is about 13.3 buy-ins, below the example minimum of 20. That calculation alone cannot tell you what you can afford.',
      retryExample: 'With 4,000 and a 100 buy-in game, you hold 40 buy-ins. A shot of three 300 buy-ins risks 900 and leaves 3,100, still 31 buy-ins of the smaller game.',
    },
  },

  'c2-track-results': {
    headline: 'Track Your Results Honestly',
    summary:
      'Log every session the same way, including the bad ones, and read your win rate with its range. A few thousand hands tell you very little.',
    workedExample:
      `You won 600 big blinds in 12,000 hands, or ${num(TRACK_RATE)} big blinds per 100. Assume independent blocks of 100 hands with a stable standard deviation of 80. An approximate 95% confidence interval runs from ${TRACK_LOW} to ${TRACK_HIGH} big blinds per 100.`,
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
          'Cash-out minus total buy-ins gives your table result.',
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
          `Suppose independent blocks of 100 hands average 5 big blinds with a standard deviation of 80. A normal approximation puts about 95% of measured rates over 10,000 hands between ${num(RANGE_10K.low)} and ${num(RANGE_10K.high)} big blinds per 100. Results can also fall outside this range.`,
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
          'Many cash games take a percentage of eligible pots up to a maximum called the cap. Check the room rules. Some games charge for time instead. Under a no-flop, no-drop rule there is no pot rake if everyone folds before the flop.',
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
          'Include tips and rake in your results. If they already came out of the chips you cashed out, do not subtract them twice.',
          'Online rake varies. Even a small fee per hand adds up at a fast table.',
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
          'Check which pots are subject to rake before you sit down.',
        ],
        bullets: [
          'When a pot qualifies for rake but stays below the cap, the full percentage can apply even if nobody shows a hand.',
          'Calling many small pots “to see a flop” adds up. Tight, purposeful play wastes less to the rake.',
          'When two games look equally soft, the one with the lower rake leaves more for the players.',
        ],
      },
    ],
    keyTakeaways: [
      'Check the rake rules for cash games and the fee share for tournaments.',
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
      'Look for a game that fits your limits and experience. If seats are available, try to sit just left of a loose player so you often see their action first.',
    workedExample:
      'Two 1/2 tables have open seats. At the first, most hands see four or five players on the flop and several players call to the river. At the second, most pots end with one raise. The first table usually offers more chances to win chips with good hands.',
    durationMin: 7,
    sections: [
      {
        heading: 'Game Selection Is a Skill',
        paragraphs: [
          'Your potential advantage depends on the mistakes other players make and how you respond. Similar decisions can have different results against opponents who call too often and opponents who fold too often.',
          'Use the habits from Phase 5 of Course 1. Watch how many players enter pots and what hands they show down. Treat a few hands as clues.',
        ],
        bullets: [
          'Many players seeing each flop and calling down with weak pairs: usually a good sign.',
          'A loose player with a big stack can call larger bets, but only the effective stack is in play against you.',
          'Selective players who raise or fold may offer fewer chances to bet for value against weak calls.',
        ],
      },
      {
        heading: 'Pick Your Seat',
        paragraphs: [
          'Position tells you who acts first. At a full table, a player on your right usually acts before you. The button and blinds create exceptions.',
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
      'Choosing a softer game can raise your edge without changing your play.',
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
      feedback: 'Sitting to their left means they usually act before you, so you see their action before you decide.',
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
