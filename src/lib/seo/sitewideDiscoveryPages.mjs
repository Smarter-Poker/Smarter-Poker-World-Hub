/**
 * Public training games and trivia modes that must load like the round 2
 * landers: unique title, description, canonical, FAQ, facts and schema.
 * Sitemaps, llms files, IndexNow and the sitewide SEO law all read this list.
 */

export const SIGNUP_DIAMONDS_SENTENCE =
  'Every Player Gets 500+ Free Diamonds When They Sign Up.';

const trainingFaqs = (name, trains) => ([
  {
    question: `What Does ${name} Train?`,
    answer: `${name} On Smarter.Poker Trains ${trains}. Each Answer Is Graded With An Explanation Of The Best Line.`,
  },
  {
    question: `Can I Open ${name} Without An Account?`,
    answer: `Yes. The Briefing, The Facts And This FAQ Are Public. Create A Free Account To Save Progress. ${SIGNUP_DIAMONDS_SENTENCE}`,
  },
  {
    question: `Is ${name} Free To Play?`,
    answer: `${name} Is Free To Open. The First Levels Are Free. Higher Levels Need VIP Or A GTO Training Day Pass Paid In Diamonds. No Buy-In Necessary.`,
  },
]);

const triviaFaqs = (name, topic) => ([
  {
    question: `What Is ${name}?`,
    answer: `${name} Is A Smarter.Poker Trivia Mode About ${topic}. Read The Public Briefing, Then Sign In To Play A Graded Run.`,
  },
  {
    question: `Do I Need An Account To Read About ${name}?`,
    answer: `No. The Rules, FAQ And Facts Are Public. A Graded Run Needs A Free Account. ${SIGNUP_DIAMONDS_SENTENCE}`,
  },
  {
    question: `Is ${name} Free?`,
    answer: `${name} Is Free To Read. Some Trivia Rooms Cost Diamonds To Enter. No Buy-In Necessary.`,
  },
]);

function trainingPage({ path, title, description, trains, gameId }) {
  return Object.freeze({
    path,
    kind: 'training',
    title,
    description,
    heading: title,
    lead: `${title} Is A Free Smarter.Poker Training Game. ${description} Open The Briefing Without An Account, Then Play When You Are Ready. No Buy-In Necessary.`,
    audience: 'Poker Players Who Want Graded Practice On One Skill At A Time.',
    features: Object.freeze([
      'Public Briefing With Table Facts And Difficulty',
      'Graded Hands With An Explanation After Each Decision',
      'Levels That Advance After A Passing Score',
    ]),
    faqs: Object.freeze(trainingFaqs(title, trains)),
    facts: Object.freeze([
      ['Product', title],
      ['Publisher', 'Smarter.Poker'],
      ['Canonical URL', `https://smarter.poker${path}`],
      ['Game Id', gameId],
      ['Price', 'Free To Open. No Buy-In Necessary.'],
      ['Account', SIGNUP_DIAMONDS_SENTENCE],
    ]),
    related: Object.freeze([
      { href: '/hub/training', label: 'Training Games' },
      { href: '/features/poker-training-games', label: 'Poker Training Games Feature' },
      { href: '/hub/poker-academy', label: 'Poker Academy' },
    ]),
    trail: Object.freeze([
      ['Hub', '/hub'],
      ['Training', '/hub/training'],
      [title, path],
    ]),
  });
}

function triviaPage({ path, title, description, topic }) {
  return Object.freeze({
    path,
    kind: 'trivia',
    title,
    description,
    heading: title,
    lead: `${title} Is A Public Smarter.Poker Trivia Mode. ${description} Read The Rules Here, Then Sign In To Play. No Buy-In Necessary.`,
    audience: 'Players Who Want Poker Trivia Built Around One Strategy Topic.',
    features: Object.freeze([
      'Public Rules And Topic Briefing',
      'Graded Questions After Sign In',
      'Links Back To Training Games And The Trivia Hub',
    ]),
    faqs: Object.freeze(triviaFaqs(title, topic)),
    facts: Object.freeze([
      ['Product', title],
      ['Publisher', 'Smarter.Poker'],
      ['Canonical URL', `https://smarter.poker${path}`],
      ['Price', 'Free To Read. No Buy-In Necessary.'],
      ['Account', SIGNUP_DIAMONDS_SENTENCE],
    ]),
    related: Object.freeze([
      { href: '/hub/trivia', label: 'Poker Trivia' },
      { href: '/hub/trivia/daily', label: 'Daily Trivia' },
      { href: '/features/poker-trivia', label: 'Poker Trivia Feature' },
    ]),
    trail: Object.freeze([
      ['Hub', '/hub'],
      ['Trivia', '/hub/trivia'],
      [title, path],
    ]),
  });
}

export const SITEWIDE_DISCOVERY_PAGES = Object.freeze([
  trainingPage({
    path: '/hub/training/blind-defense',
    title: 'Blind Defense Trainer',
    description: 'Practice Defending Your Blind Against A Raise With Graded Call, Fold And Raise Decisions On Smarter.Poker. Free To Open. No Buy-In Necessary.',
    trains: 'Blind Defense Against A Raise',
    gameId: 'cash-003',
  }),
  trainingPage({
    path: '/hub/training/bluff-catcher',
    title: 'Bluff Catcher Trainer',
    description: 'Calculate Break Even Bluff Rates, Overbet Call Thresholds And Call EV In Graded River Spots On Smarter.Poker. Free To Open. No Buy-In Necessary.',
    trains: 'Bluff Catching And Call Thresholds',
    gameId: 'bluff-catcher',
  }),
  trainingPage({
    path: '/hub/training/bounty-trainer',
    title: 'Bounty Trainer',
    description: 'Practice When To Chase A Knockout And When To Protect Your Stack In Tournament Bounty Spots On Smarter.Poker. Free To Open. No Buy-In Necessary.',
    trains: 'Bounty Hunting Versus Stack Protection',
    gameId: 'mtt-005',
  }),
  trainingPage({
    path: '/hub/training/ev-trainer',
    title: 'Expected Value Trainer',
    description: 'Practice Choosing The Action With The Best Long Term Value, Including Break Even Equity And Call EV, On Smarter.Poker. Free To Open. No Buy-In Necessary.',
    trains: 'Expected Value And Call Decisions',
    gameId: 'adv-006',
  }),
  trainingPage({
    path: '/hub/training/frequency-locking',
    title: 'Frequency Math Trainer',
    description: 'Practice Choosing How Often To Take Each Action In Mixed Spots With Graded Frequency Questions On Smarter.Poker. Free To Open. No Buy-In Necessary.',
    trains: 'Action Frequencies In Mixed Spots',
    gameId: 'adv-005',
  }),
  trainingPage({
    path: '/hub/training/gto-vs-exploitative',
    title: 'GTO Versus Exploitative',
    description: 'Practice Adjusting From Baseline GTO Poker Strategy To Exploitative Counter Play Against Opponent Tendencies On Smarter.Poker. Free To Open.',
    trains: 'GTO Baselines And Exploitative Adjustments',
    gameId: 'adv-003',
  }),
  trainingPage({
    path: '/hub/training/icm-final-table',
    title: 'Final Table ICM Trainer',
    description: 'Practice Final Table Decisions When Pay Jumps Change What Your Chips Are Worth On Smarter.Poker. Free To Open. No Buy-In Necessary.',
    trains: 'Final Table ICM And Pay Jumps',
    gameId: 'mtt-004',
  }),
  trainingPage({
    path: '/hub/training/mixed-strategy-lab',
    title: 'Mixed Strategy Lab',
    description: 'Practice Choosing Actions In Spots Where More Than One Play Can Work, With Graded Mixed Strategy Questions On Smarter.Poker. Free To Open.',
    trains: 'Mixed Strategies Where More Than One Action Works',
    gameId: 'mixed-strategy-lab',
  }),
  trainingPage({
    path: '/hub/training/multiway-postflop',
    title: 'Multiway Postflop Trainer',
    description: 'Practice Playing A Pot With Several Players Still In, Using Graded Multiway Postflop Decisions On Smarter.Poker. Free To Open. No Buy-In Necessary.',
    trains: 'Postflop Play In Multiway Pots',
    gameId: 'cash-016',
  }),
  trainingPage({
    path: '/hub/training/nodelocking',
    title: 'Node Locking Trainer',
    description: 'Practice Adjusting To A Player Who Deviates From The Expected Strategy With Graded Node Locking Spots On Smarter.Poker. Free To Open.',
    trains: 'Adjusting To A Locked Or Deviating Strategy',
    gameId: 'adv-003',
  }),
  trainingPage({
    path: '/hub/training/player-profiles',
    title: 'Population Reads Trainer',
    description: 'Practice Adjusting To Common Opponent Tendencies With Graded Population Read Questions On Smarter.Poker. Free To Open. No Buy-In Necessary.',
    trains: 'Adjusting To Common Opponent Tendencies',
    gameId: 'adv-015',
  }),
  trainingPage({
    path: '/hub/training/pot-geometry',
    title: 'Pot Geometry Trainer',
    description: 'Practice Planning Bets Around The Pot And Remaining Stacks With Graded Pot Geometry Questions On Smarter.Poker. Free To Open. No Buy-In Necessary.',
    trains: 'Bet Planning Around Pot Size And Stacks',
    gameId: 'adv-011',
  }),
  trainingPage({
    path: '/hub/training/preflop-advisor',
    title: 'Preflop Decisions Trainer',
    description: 'Practice Choosing Which Hands To Play Before The Flop With Graded Preflop Decisions On Smarter.Poker. Free To Open. No Buy-In Necessary.',
    trains: 'Starting Hand Selection Before The Flop',
    gameId: 'cash-001',
  }),
  trainingPage({
    path: '/hub/training/range-advisor',
    title: 'Range Construction Trainer',
    description: 'Practice Which Hands Belong In A Range With Graded Range Construction Questions On Smarter.Poker. Free To Open. No Buy-In Necessary.',
    trains: 'Which Hands Belong In A Range',
    gameId: 'adv-004',
  }),
  trainingPage({
    path: '/hub/training/spr-trainer',
    title: 'Stack To Pot Ratio Trainer',
    description: 'Practice How The Pot And Remaining Stacks Shape Your Decision With Graded Stack To Pot Ratio Questions On Smarter.Poker. Free To Open.',
    trains: 'Stack To Pot Ratio Decisions',
    gameId: 'adv-011',
  }),
  trainingPage({
    path: '/hub/training/three-way-postflop',
    title: 'Three Way Postflop Trainer',
    description: 'Practice Postflop Decisions Against Two Opponents With Graded Three Way Spots On Smarter.Poker. Free To Open. No Buy-In Necessary.',
    trains: 'Postflop Decisions Against Two Opponents',
    gameId: 'cash-016',
  }),
  trainingPage({
    path: '/hub/training/villain-range',
    title: 'Range Advantage Trainer',
    description: 'Practice Recognizing Which Player Has The Stronger Range With Graded Range Advantage Questions On Smarter.Poker. Free To Open. No Buy-In Necessary.',
    trains: 'Recognizing Which Player Has The Stronger Range',
    gameId: 'adv-008',
  }),
  trainingPage({
    path: '/hub/training/final-table-sim',
    title: 'Final Table Sim',
    description: 'Practice The Math Behind Final Table Pay Jump Decisions. Calculate Payout Differences, ICM Prize Equity And Break Even Win Rates On Smarter.Poker.',
    trains: 'Final Table Pay Jumps And ICM Prize Equity',
    gameId: 'final-table-sim',
  }),
  triviaPage({
    path: '/hub/trivia/cash',
    title: 'Cash Game Trivia',
    description: 'Test Cash Game Knowledge With Deep Stack Scenarios, Implied Odds And Table Dynamics On Smarter.Poker. Read The Public Briefing, Then Play.',
    topic: 'Cash Game Scenarios, Implied Odds And Table Dynamics',
  }),
  triviaPage({
    path: '/hub/trivia/gto',
    title: 'GTO Trivia',
    description: 'Test GTO Knowledge With Game Theory Strategy Scenarios On Smarter.Poker. Read The Public Briefing And FAQ, Then Sign In To Play A Graded Run.',
    topic: 'Game Theory Strategy Scenarios',
  }),
  triviaPage({
    path: '/hub/trivia/icm',
    title: 'ICM Trivia',
    description: 'Test ICM Knowledge With Tournament Equity And Chip EV Decisions On Smarter.Poker. Read The Public Briefing And FAQ, Then Sign In To Play.',
    topic: 'Tournament Equity And Chip EV',
  }),
  triviaPage({
    path: '/hub/trivia/mtt',
    title: 'MTT Trivia',
    description: 'Test Multi Table Tournament Knowledge With Real MTT Situations And Decisions On Smarter.Poker. Read The Public Briefing, Then Sign In To Play.',
    topic: 'Multi Table Tournament Situations',
  }),
]);

export const SITEWIDE_DISCOVERY_PATHS = Object.freeze(
  SITEWIDE_DISCOVERY_PAGES.map((page) => page.path),
);

export function discoveryPageFor(path) {
  const clean = String(path || '').split('?')[0].replace(/\/+$/, '') || '/';
  return SITEWIDE_DISCOVERY_PAGES.find((page) => page.path === clean) || null;
}

export function discoverySitemapEntries() {
  return SITEWIDE_DISCOVERY_PAGES.map((page) => ({
    path: page.path,
    priority: page.kind === 'trivia' ? '0.7' : '0.75',
    changefreq: 'weekly',
  }));
}
