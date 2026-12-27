/**
 * COURSE 2, UNIT D: MENTAL GAME AND STUDY (Days 53-60)
 * Lesson text keyed by topic; course2Lessons.mjs places each topic in its
 * 'lesson-c2-d-N' slot. Routine totals are computed, never typed.
 */

import { pct } from '../../../lib/learn/pokerMath.js';
import { winRateInterval } from '../../../lib/learn/course2Math.mjs';

// A sample weekly study routine, in minutes.
export const D_WEEKLY_ROUTINE = Object.freeze([
  Object.freeze({ day: 'Monday', minutes: 30, task: 'Drills on one topic, such as pot odds or preflop ranges' }),
  Object.freeze({ day: 'Wednesday', minutes: 45, task: 'Review three hands from your last session' }),
  Object.freeze({ day: 'Friday', minutes: 30, task: 'Re-read one lesson and do its practice' }),
  Object.freeze({ day: 'Sunday', minutes: 15, task: 'Weekly check: log, goals and one focus for next week' }),
]);
const ROUTINE_MINUTES = D_WEEKLY_ROUTINE.reduce((sum, row) => sum + row.minutes, 0);
const ROUTINE_HOURS = ROUTINE_MINUTES / 60;
const REVIEW_SHARE = pct(D_WEEKLY_ROUTINE[1].minutes / ROUTINE_MINUTES);

// One week of results is noise: 1,500 hands for a true 5 big blind per 100 winner.
const WEEK_RANGE = winRateInterval(5, 80, 1500);
const WEEK_LOW = Math.round(WEEK_RANGE.low);
const WEEK_HIGH = Math.round(WEEK_RANGE.high);

export const UNIT_D_LESSONS = {
  'c2-tilt-and-reset': {
    headline: 'Spot Your Tilt and Reset',
    summary:
      'Tilt means losing control of your decisions. Anger, excitement or fatigue can all play a part. Learn your warning signs and decide in advance when to stop.',
    workedExample:
      'You lose a big pot to a lucky river. Your jaw is tight and you want to win it back right away. Your reset plan says: stand up, walk for five minutes, breathe slowly, and only return if you can name your next decision calmly.',
    durationMin: 8,
    sections: [
      {
        heading: 'The Common Kinds of Tilt',
        paragraphs: [
          'Course 1 taught you to pause when you notice tilt. Now name the kind, because each one has its own trigger.',
        ],
        bullets: [
          'Losing tilt: chasing losses, playing more hands and bigger pots to get even tonight.',
          'Bad-beat tilt: anger after a strong hand loses to a lucky card.',
          'Entitlement tilt: frustration that a weaker player keeps winning “your” pots.',
          'Revenge tilt: wanting to beat one particular player, even in bad spots.',
          'Winning tilt: feeling unbeatable after a good run and playing too loose or too high.',
          'Tired tilt: decisions slip late in a long session, without strong feelings at all.',
        ],
      },
      {
        heading: 'Catch It Early',
        paragraphs: [
          'Tilt is easier to stop before it controls your decisions. Learn your own early signs.',
        ],
        bullets: [
          'Body: faster heartbeat, clenched jaw, hot face, fidgeting.',
          'Thoughts: “I deserve this pot,” “I have to get it back,” “this guy again.”',
          'Actions: calling faster, raising hands you would fold, wanting to buy more chips at once.',
        ],
      },
      {
        heading: 'A Reset Plan You Decide in Advance',
        bullets: [
          'Stop after this hand. Sit out before the next deal or end the session.',
          'Move: stand up and walk away from the table for a few minutes.',
          'Breathe: slow breaths, longer out than in, for a minute.',
          'Check: can you describe your next decision in plain words? If not, end the session.',
          'Write: one line in your log about what set you off. Patterns appear over weeks.',
        ],
        paragraphs: [
          'Decide the plan at home, write it on your phone, and use it the same way every time. A plan made while angry is not a plan.',
        ],
      },
    ],
    keyTakeaways: [
      'Tilt can follow a loss, a winning streak or a long session without a break.',
      'Learn your early signs in your body, thoughts and actions.',
      'Use one written reset plan, and end the session when the reset does not work.',
    ],
    mythBuster: {
      myth: 'Only beginners tilt.',
      truth: 'Every player has emotions at the table. Strong players notice them early and have a routine that stops them from deciding hands.',
    },
    beginnerTrap:
      'Believing you are fine because you are not angry. Winning tilt and tired tilt feel calm but still cost money.',
    proTip:
      'Put your reset plan and your stop-loss on the same note. If you reach your stop-loss, end the session.',
    lingoSlugs: ['tilt', 'bad-beat', 'variance', 'suckout'],
    actionLinks: [
      { label: 'Open Tilt Guard', href: '/hub/training/tilt-guard' },
      { label: 'Open the Mental Journal', href: '/hub/training/mental-journal' },
    ],
    quickCheck: {
      prompt: 'After a great winning week you want to play twice your usual stakes tonight. Which kind of tilt could this be?',
      options: ['Bad-beat tilt', 'Winning tilt', 'Revenge tilt'],
      answerIndex: 1,
      feedback: 'Feeling unbeatable after a good run can lead to winning tilt. Stick to your limits.',
    },
    transferExample: {
      prompt: 'You notice you are calling faster and thinking “I have to get it back.” What does your reset plan say first?',
      options: ['Stop and sit out the next hand', 'Play one more orbit to see if it passes'],
      answerIndex: 0,
      explanation: 'The first step is to stop making decisions while the feeling is in control.',
      retryExample: 'After losing to a lucky river, step away for a few minutes and come back only if you can describe your next decision calmly.',
    },
  },

  'c2-sleep-and-session-length': {
    headline: 'Plan Sleep and Session Length',
    summary:
      'Tired players make more mistakes and notice them less. Choose your session length before you start, take breaks, and stop when your focus drops.',
    workedExample:
      'You plan a three-hour session after a good night’s sleep, with a short break each hour and a firm stop time. At the second break you notice you have missed two easy folds, so you end early.',
    durationMin: 7,
    sections: [
      {
        heading: 'Fatigue Costs More Than You Notice',
        paragraphs: [
          'Fatigue can make it harder to track bet sizes or remember who raised. You may still feel confident while you call out of habit.',
          'Compare decisions from the first and last hours of several sessions. Record your energy level and any missed details. A losing session alone cannot tell you whether fatigue played a part.',
        ],
      },
      {
        heading: 'Decide the Length in Advance',
        bullets: [
          'Pick a stop time before you sit down, and keep it even when you are winning.',
          'Take a short break about once an hour: stand, drink water, look away from the table or screen.',
          'If your concentration slips or you feel tired, end early. You can stop before a scheduled break.',
          'Avoid starting a session when you are already tired, hungry or have been drinking.',
        ],
        paragraphs: ['The plan is made before the cards are dealt, so tiredness cannot rewrite it.'],
      },
      {
        heading: 'Sleep, Food and Movement',
        bullets: [
          'Sleep comes first. Play on nights when you have had enough sleep and can sleep after.',
          'Eat before a long session and keep water at the table.',
          'If you have been drinking, skip the session. Alcohol can impair judgment.',
          'Between sessions, take a break away from the table. Try a short walk.',
        ],
        paragraphs: ['Your body is part of your preparation, the same as your bankroll and your plan.'],
      },
    ],
    keyTakeaways: [
      'You may overlook mistakes when tired, even if you feel confident.',
      'Choose a stop time and break schedule before you start, and keep them.',
      'Sleep, food, water and no alcohol are part of your preparation.',
    ],
    mythBuster: {
      myth: 'The longer you stay, the more you win.',
      truth: 'More hours played tired can cost more than they earn. Quality decisions matter more than hours.',
    },
    beginnerTrap:
      'Staying “until I am even” at the end of a losing night. That turns a session plan into chasing.',
    proTip:
      'Note your energy from 1 to 5 at the start and end of each session in your log. After a month, look for a pattern in when your energy drops.',
    lingoSlugs: ['tilt', 'variance'],
    actionLinks: [
      { label: 'Open the Session Planner', href: '/tools/session-planner' },
      { label: 'Open the Focus Timer', href: '/hub/training/focus-timer' },
    ],
    quickCheck: {
      prompt: 'You planned to stop at midnight and you are winning at 11:55. What does the plan say?',
      options: ['Stay while you are winning', 'Stop at midnight as planned', 'Play one more hour'],
      answerIndex: 1,
      feedback: 'A stop time protects your decisions whether you are winning or losing.',
    },
    transferExample: {
      prompt: 'You have slept badly and feel foggy. A good game is running. What is the better choice?',
      options: ['Skip the session and rest', 'Play your usual long session'],
      answerIndex: 0,
      explanation: 'Feeling foggy is a reason to stop before you start.',
      retryExample: 'After a long workday you feel slow. Skip the game and rest.',
    },
  },

  'c2-weekly-study-routine': {
    headline: 'Build a Weekly Study Routine',
    summary:
      'Short, regular study beats occasional marathons. Plan a few fixed study blocks each week, and spend the biggest one reviewing your own hands.',
    workedExample:
      `A routine of ${D_WEEKLY_ROUTINE.length} short blocks adds up to ${ROUTINE_MINUTES} minutes, ${ROUTINE_HOURS} hours a week. The largest block, reviewing your own hands, is ${REVIEW_SHARE} of it.`,
    durationMin: 7,
    sections: [
      {
        heading: 'Small Blocks You Can Keep',
        paragraphs: [
          'Course 1 ran on a daily rhythm. Keep that habit with a weekly plan you can follow even in a busy week.',
        ],
        bullets: D_WEEKLY_ROUTINE.map((row) => `${row.day}, ${row.minutes} minutes: ${row.task}.`),
      },
      {
        heading: 'Study What Your Play Shows',
        paragraphs: [
          'Choose topics from your own hands and notes, not from whatever is newest. If your log shows you lose most when facing river bets, study river decisions this week.',
        ],
        bullets: [
          'Choose one focus this week so you can practise it repeatedly.',
          'Practise, do not only read: drills and quizzes make you recall the idea.',
          'Come back to old topics. Re-reading a lesson a week later helps it last.',
        ],
      },
      {
        heading: 'Keep a Study Log',
        paragraphs: [
          'Record the date and topic. Sum up what you learned in one sentence. At the end of the month, read the log and choose your next focus.',
          'If you miss a week, restart with the smallest block. The routine matters more than any single session.',
        ],
      },
    ],
    keyTakeaways: [
      `A few fixed weekly blocks, such as ${ROUTINE_MINUTES} minutes in total, are easier to keep than long, rare sessions.`,
      'Pick one focus each week from your own hands and notes.',
      'Practice and revisit topics; keep a short study log.',
    ],
    mythBuster: {
      myth: 'You need hours every day to improve.',
      truth: 'Regular short practice, focused on your real mistakes, improves most players more than occasional long sessions.',
    },
    beginnerTrap:
      'Studying advanced topics you never face at your stakes while basic leaks from your own hands go unchecked.',
    proTip:
      'Put your study blocks in your calendar at fixed times, the same way you would a class.',
    lingoSlugs: ['gto', 'exploitative-play', 'range'],
    actionLinks: [
      { label: 'Open the Study Plan', href: '/hub/training/study-plan' },
    ],
    quickCheck: {
      prompt: 'Your log shows most of your losses come from calling river bets. What should this week’s study focus be?',
      options: ['A new preflop chart', 'River calling decisions', 'Tournament final tables'],
      answerIndex: 1,
      feedback: 'Review your river calls. Check the pot odds and likely hands before deciding whether a losing call was a mistake.',
    },
    transferExample: {
      prompt: 'You missed your study blocks for two weeks. What is the best way back?',
      options: ['Restart with one short block this week', 'Wait until you have a free weekend for a marathon'],
      answerIndex: 0,
      explanation: 'Restarting small rebuilds the habit. Waiting for a perfect time usually means more missed weeks.',
      retryExample: 'After a busy month, do one 30-minute block this week and add a second block next week.',
    },
  },

  'c2-review-with-tools': {
    headline: 'Review Hands With Smarter.Poker Tools',
    summary:
      'A hand review checks each decision, not the result. Use Session Notes to save hands, calculators to check the math, and practice tools to drill what you find.',
    workedExample:
      'You lost a river call. The price required 25% equity. Against your estimated range you had 35%, so the call was profitable under those assumptions. Check how often the opponent would bluff before trusting that range.',
    durationMin: 8,
    sections: [
      {
        heading: 'Pick the Right Hands',
        paragraphs: [
          'You cannot review every hand. Choose two or three per session where the decision was hard or a lot of chips moved.',
        ],
        bullets: [
          'Big pots you won or lost.',
          'Spots where you were unsure, even small ones.',
          'Hands where you broke one of your own rules.',
        ],
      },
      {
        heading: 'A Review Routine',
        bullets: [
          'Write the facts: stakes, stacks in big blinds, positions, every action and size.',
          'At each decision, write what you knew then, not what you learned at showdown.',
          'Build the opponent’s range street by street, as in Unit B, and count combos.',
          'Check the math: the price of a call, the outs, the equity you needed.',
          'Decide: good, close or mistake, and write one sentence about why.',
        ],
        paragraphs: ['Five steps, the same every time, so a review is quick and fair to your past self.'],
      },
      {
        heading: 'Tools on Smarter.Poker',
        bullets: [
          'Session Notes: save hands and thoughts right after a session.',
          'Hand History Upload: bring in hands from your sessions to replay and review.',
          'Equity Calculator: compare your hand against specific hands on a chosen board.',
          'The Felt Lab: replay decisions at a practice table with guidance.',
          'The Course 1 Mistake Vault warm-up: keep the basics fresh by retrying questions you missed.',
        ],
        paragraphs: [
          'Turn what you find into practice: if a review shows a pot-odds mistake, spend your next drill block on pot odds.',
        ],
      },
    ],
    keyTakeaways: [
      'Review two or three hard or big hands per session, judging decisions, not results.',
      'Write the facts, the range, the math and a verdict for each decision.',
      'Use Session Notes, Hand History Upload, the Equity Calculator and practice tools to check and drill.',
    ],
    mythBuster: {
      myth: 'If you won the pot, you played the hand well.',
      truth: 'Results include luck. A review asks whether each decision was right with what you knew at the time.',
    },
    beginnerTrap:
      'Reviewing only bad beats. They feel important, but your own close decisions teach far more.',
    proTip:
      'Mark each reviewed hand with the lesson it relates to, such as “Unit B, combos.” When one lesson keeps appearing, it becomes next week’s study focus.',
    lingoSlugs: ['range', 'equity', 'pot-odds', 'expected-value', 'showdown'],
    actionLinks: [
      { label: 'Open Session Notes', href: '/hub/training/session-notes' },
      { label: 'Open Hand History Upload', href: '/hub/training/hand-history-upload' },
      { label: 'Open the Equity Calculator', href: '/hub/training/equity-calculator' },
      { label: 'Open the Felt Lab', href: '/hub/training/academy/felt-lab' },
    ],
    quickCheck: {
      prompt: 'When reviewing a hand, what should you judge each decision by?',
      options: ['What you knew at the time you decided', 'Whether you won the pot', 'The cards shown at the end'],
      answerIndex: 0,
      feedback: 'A decision can only use what you knew then. The result and the cards shown later include luck.',
    },
    transferExample: {
      prompt: 'In a cash game, a river call needed 25% equity. You estimated 35% against the betting range and lost. How should you rate the call under those assumptions?',
      options: ['A good decision', 'A mistake, because it lost'],
      answerIndex: 0,
      explanation: 'Your estimated equity exceeded the break-even point. The outcome of one hand cannot tell you whether the estimate was accurate.',
      retryExample: 'A call that needs 30% with 20% equity is a mistake even on the nights it wins.',
    },
  },

  'c2-process-goals': {
    headline: 'Set Process Goals and Play Responsibly',
    summary:
      'Results swing too much to be your goal. Set goals about what you do, keep poker money and time within limits you choose, and know where to get help.',
    workedExample:
      `Assume a win rate of 5 big blinds per 100 hands and a standard deviation of 80 per 100. Over 1,500 independent hands, the approximate 95% range is ${WEEK_LOW} to ${WEEK_HIGH} big blinds per 100. You can control whether you review three hands each week.`,
    durationMin: 8,
    sections: [
      {
        heading: 'Process Goals Versus Result Goals',
        paragraphs: [
          'A result goal names an outcome: win a certain amount, reach a certain stake. A process goal names an action: follow your stop-loss, play only your planned stakes, review hands every week.',
          `Unit A showed how wide results are over a few thousand hands. Over a single week, a true winner can easily show a loss. Goals you can control keep you improving through those weeks.`,
        ],
        bullets: [
          'Follow the session plan: stop time, stop-loss and one focus.',
          'Log every session the same day.',
          'Complete the weekly study routine.',
          'Use the reset plan whenever tilt starts.',
        ],
      },
      {
        heading: 'Keep Poker in Its Place',
        paragraphs: [
          'Poker is a game with real swings. This course teaches skills that can improve your decisions, but no course or strategy guarantees profit, and after rake many players lose over time.',
        ],
        bullets: [
          'Play only with money set aside for poker that you can afford to lose.',
          'Set time limits as well as money limits, and keep time for work, sleep, family and friends.',
          'Never borrow to play or use money meant for bills.',
          'Follow the age requirements and rules that apply where you are playing, including online.',
        ],
      },
      {
        heading: 'Know the Warning Signs',
        paragraphs: [
          'Some signs that play has become a problem: chasing losses, hiding how much you play or spend, borrowing to play, or feeling unable to stop. If any of these sound familiar, or you are worried about someone close to you, talk to someone.',
          'In the United States, call or text 1-800-MY-RESET for the free, 24-hour National Problem Gambling Helpline. Elsewhere, look for local gambling support. Many sites and cardrooms offer limits or self-exclusion.',
        ],
      },
      {
        heading: 'Your Next Thirty Days',
        paragraphs: [
          'You now have a bankroll rule, a results log, hand-reading tools, a tournament plan, a first look at Omaha and a study routine. Pick three process goals for the next month, write them in your log, and check them every Sunday.',
        ],
      },
    ],
    keyTakeaways: [
      'Set goals about actions you control, because results swing too much week to week.',
      'Keep poker money and time within limits you set, and never play with money you need.',
      'No strategy guarantees profit. If play feels hard to control, call or text 1-800-MY-RESET (1-800-697-3738) in the United States.',
    ],
    mythBuster: {
      myth: 'Finishing a poker course means you will win.',
      truth: 'A course improves decisions. Results still depend on your opponents, the rake and a lot of luck in the short run.',
    },
    beginnerTrap:
      'Raising your stakes or playing longer to hit a money target by the end of the month.',
    proTip:
      'Score each week on your process goals from 0 to 3, not on money won. The score you control is the one that improves.',
    lingoSlugs: ['variance', 'tilt', 'expected-value', 'buy-in'],
    quickCheck: {
      prompt: 'Which of these is a process goal?',
      options: ['Win 10 buy-ins this month', 'Reach the next stake by spring', 'Review two hands after every session'],
      answerIndex: 2,
      feedback: 'Reviewing hands is an action you fully control. The other two depend on luck as well as skill.',
    },
    transferExample: {
      prompt: 'You are down for the month and feel you must play more to get back to even. What follows this lesson?',
      options: ['Keep your normal limits and review your decisions', 'Add extra sessions to win it back'],
      answerIndex: 0,
      explanation: 'Chasing losses is a warning sign. Your limits and process goals stay the same in losing months.',
      retryExample: 'If you borrow to play or hide how much you play, stop and seek support. In the United States, call or text 1-800-MY-RESET.',
    },
  },
};
