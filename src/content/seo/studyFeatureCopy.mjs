/**
 * Public SEO copy for Bankroll Manager, Training Games and the Personal
 * Poker Assistant / Leak Finder. Feature landers, markdown twins and the
 * study SEO law all read this module so a FAQ, intro or related link cannot
 * drift between HTML and Markdown.
 *
 * House style: Title Case headings, no em dashes, no hyphens between words.
 * Public copy uses No Buy-In Necessary. Dollar stakes use a dollar sign.
 */

export const STUDY_LANDER_PATHS = Object.freeze([
  '/features/bankroll-tax-tracker',
  '/features/poker-training-games',
  '/features/poker-ai-coach',
]);

export const STUDY_HUB_PATHS = Object.freeze([
  '/hub/bankroll-manager',
  '/hub/training',
  '/hub/personal-assistant',
  '/hub/personal-assistant/leaks',
]);

export const BANKROLL_INTRO =
  'Bankroll Manager Is The Smarter.Poker Ledger For Poker Sessions You Log Yourself. Players Record Cash Games And Tournaments, See Wins, Losses And A Profit Graph, And Keep The Record In One Place. Session Logging Is Free. Receipt Scanning, Tax Reports, Exports And The Other Bankroll Pro Tools Need VIP Or A 24 Hour Pass For 25 Diamonds. Smarter.Poker Itself Is Free To Play. No Buy-In Necessary.';

export const TRAINING_INTRO =
  'Training Games Are The Smarter.Poker Practice Hands For Cash Games, Tournaments, Spins, Mental Game And Advanced Spots. There Are 107 Games, And The Server Grades Every Answer. Levels 1 To 3 Of Every Game Are Free With An Account. Higher Levels Need VIP Or A 24 Hour Pass For 25 Diamonds. No Buy-In Necessary.';

export const ASSISTANT_INTRO =
  'The Personal Poker Assistant Is The Smarter.Poker Study Desk For Hands You Have Already Finished. Players Replay A Hand Street By Street, Open Leak Finder To Group Mistakes That Keep Coming Back, And Drill Those Spots. Opening It, Replaying Hands And The Virtual Sandbox Are Free. Leak Audits Need VIP Or A 24 Hour Pass For 100 Diamonds. It Is For Study After The Session, Not Help During A Hand.';

export const BANKROLL_FAQS = Object.freeze([
  {
    question: 'How Much Bankroll Do I Need For $1/$2?',
    answer:
      'A Common Cash Game Guideline Is 20 To 50 Buy Ins For The Stake You Play. If Your $1/$2 Game Uses A $200 Buy In, 20 Buy Ins Is $4,000 And 30 Buy Ins Is $6,000. Confirm The Room Buy In Before You Sit. These Counts Are Conventions, Not A Smarter.Poker Measurement.',
  },
  {
    question: 'How Much Bankroll Do I Need For $2/$5?',
    answer:
      'Use The Same Buy In Count At The Higher Stake. If Your $2/$5 Game Uses A $500 Buy In, 20 Buy Ins Is $10,000 And 40 Buy Ins Is $20,000. Log The Actual Buy In You Used So The Ledger Matches The Session.',
  },
  {
    question: 'How Do I Track Poker Results?',
    answer:
      'Log Each Session With The Date, Game, Stake, Buy In, Cash Out And Time Played. Bankroll Manager Totals Wins And Losses And Draws The Profit Graph From Those Sessions. Session Logging Is Free.',
  },
  {
    question: 'Is Smarter.Poker Bankroll Manager Free?',
    answer:
      'Session Logging, Win Loss Tracking And The Profit Graph Are Free. Trips, Staking, Receipt Scanning, Tax Reports, Exports And Leak Analysis Are Included With VIP Or A 24 Hour Pass For 25 Diamonds.',
  },
  {
    question: 'Can Bankroll Manager Keep Tax Records?',
    answer:
      'Yes, With Bankroll Pro. You Can Keep Form W-2G Amounts And Tax Withheld In A Vault, Scan Receipts, And Download CSV, JSON Or PDF Records For Your Preparer. Smarter.Poker Does Not Fill In A Tax Form.',
  },
  {
    question: 'Does Bankroll Manager Hold Or Move Money?',
    answer:
      'No. It Is A Record Of Sessions You Enter Yourself, Wherever You Played Them. Smarter.Poker Does Not Take A Poker Buy In. No Buy-In Necessary.',
  },
  {
    question: 'How Do Cash Game And Tournament Bankrolls Differ?',
    answer:
      'Cash Games Often Use 20 To 50 Buy Ins Because You Can Leave When You Choose. Tournaments Often Use A Larger Count Because Most Entrants Finish Outside The Paid Places. Read The Existing Bankroll Lessons For The Guideline Behind Each Format.',
  },
  {
    question: 'Where Do I Open Bankroll Manager?',
    answer:
      'Open https://smarter.poker/hub/bankroll-manager After You Sign In. The Public Guide Is https://smarter.poker/features/bankroll-tax-tracker.',
  },
]);

export const TRAINING_FAQS = Object.freeze([
  {
    question: 'What Are The Best Poker Training Games On Smarter.Poker?',
    answer:
      'Start With The Cash, Tournament Or Spins Games That Match How You Play, Then Use Mental Game And Advanced Sets. There Are 107 Training Games, And The Server Grades Every Answer.',
  },
  {
    question: 'How Do Smarter.Poker Training Games Grade My Decisions?',
    answer:
      'The Server Grades Every Answer. Solver Drills Use The Solved Strategy For The Hand And Ranges Shown, Math Drills Use The Numbers In The Question, And Mental Game Questions Ask Which Response Fits.',
  },
  {
    question: 'Are Tournament And Cash Scenarios Both Included?',
    answer:
      'Yes. There Are Separate Games For Cash, Tournaments And Spins, Plus Mental Game And Advanced Sets.',
  },
  {
    question: 'Is Smarter.Poker Training Free?',
    answer:
      'Levels 1 To 3 Of Every Game Are Free With An Account. Higher Levels, Autopilot And Some Chart Sets Need VIP Or A 24 Hour Pass For 25 Diamonds.',
  },
  {
    question: 'How Should I Practice So It Carries Over To The Table?',
    answer:
      'Pick One Decision And Stay On It For A Week. Answer Before You Look, Say The Reason Aloud, And Repeat The Hands You Missed On Another Day.',
  },
  {
    question: 'Can Training Games Find My Weak Spots?',
    answer:
      'Autopilot Picks Hands From The Positions And Streets Where You Miss Most. It Needs VIP Or A 24 Hour Pass For 25 Diamonds. Leak Finder In The Personal Poker Assistant Groups Repeated Mistakes After You Have Recorded Hands.',
  },
  {
    question: 'Do Training Games Use Dollar Stakes?',
    answer:
      'The Games Teach Decisions, Not A Cash Table. When A Guide Talks About A Live Stake It Uses Dollar Amounts Such As $1/$2 Or $2/$5.',
  },
  {
    question: 'Where Do I Start Training Games?',
    answer:
      'Open https://smarter.poker/hub/training. The Public Guide Is https://smarter.poker/features/poker-training-games.',
  },
]);

export const ASSISTANT_FAQS = Object.freeze([
  {
    question: 'How Do I Find Leaks In My Poker Game?',
    answer:
      'Save Or Upload Finished Hands, Then Run Leak Finder. It Groups Repeated Mistakes By Position, Street And Action, And Ranks Them By What They Cost. One Bad Beat Is Not A Leak.',
  },
  {
    question: 'How Does The Personal Poker Assistant Review A Hand?',
    answer:
      'Upload A Hand History Or Type A Live Hand In Plain English, Then Step Through Each Street. A Decision Gets A Grade Only When It Matches A Solved Spot. Other Hands Stay Replay Only.',
  },
  {
    question: 'Can I Use The Assistant During A Hand?',
    answer:
      'No. It Is For Study After The Session. Write The Hand Down, Play On, And Review It When The Hand Is Finished.',
  },
  {
    question: 'Is The Personal Poker Assistant Free?',
    answer:
      'Opening It, Replaying Hands And Using The Sandbox Are Free. Live Spot Analysis And Leak Audits Need VIP Or A 24 Hour Pass For 100 Diamonds.',
  },
  {
    question: 'Which Hand History Files Can I Upload?',
    answer:
      'It Reads Exports From PokerStars, GGPoker, ClubGG, Americas Cardroom, Ignition, Bovada And 888poker. You Can Also Type A Live Hand In Plain English.',
  },
  {
    question: 'What Happens After Leak Finder Names A Leak?',
    answer:
      'Open A Practice Drill From That Leak And Repeat The Spot. Training Games And The Personal Poker Assistant Both Link Into That Review Loop.',
  },
  {
    question: 'Is There A Chat Or Voice Coach?',
    answer:
      'No. Review Is Hand Replay, Leak Finder And Drills. There Is No Voice Entry. You Review Hands, Read Leak Finder, And Drill The Spots That Keep Coming Back.',
  },
  {
    question: 'Where Do I Open Leak Finder?',
    answer:
      'Open https://smarter.poker/hub/personal-assistant/leaks. The Public Guide Is https://smarter.poker/features/poker-ai-coach.',
  },
]);

export const BANKROLL_RELATED_LINKS = Object.freeze([
  { href: '/hub/bankroll-manager', label: 'Open Bankroll Manager' },
  { href: '/guides/how-much-bankroll-for-1-2', label: 'How Much Bankroll For $1/$2' },
  { href: '/guides/how-to-track-poker-results', label: 'How To Track Poker Results' },
  { href: '/learn/cash-game-bankroll', label: 'Bankroll Rules For Cash Games' },
  { href: '/learn/tournament-bankroll', label: 'Bankroll Rules For Tournaments' },
  { href: '/compare/best-free-poker-bankroll-tracker-apps', label: 'Best Free Poker Bankroll Trackers' },
]);

export const TRAINING_RELATED_LINKS = Object.freeze([
  { href: '/hub/training', label: 'Open Training Games' },
  { href: '/guides/best-poker-training-games', label: 'Best Poker Training Games' },
  { href: '/guides/how-to-practice-poker-decisions', label: 'How To Practice Poker Decisions' },
  { href: '/hub/personal-assistant/leaks', label: 'Open Leak Finder' },
  { href: '/learn/continuation-betting', label: 'Continuation Betting On The Flop' },
]);

export const ASSISTANT_RELATED_LINKS = Object.freeze([
  { href: '/hub/personal-assistant', label: 'Open Personal Poker Assistant' },
  { href: '/hub/personal-assistant/leaks', label: 'Open Leak Finder' },
  { href: '/guides/how-to-find-leaks-in-your-game', label: 'How To Find Leaks In Your Game' },
  { href: '/guides/how-to-review-poker-hands', label: 'How To Review Poker Hands' },
  { href: '/hub/training', label: 'Open Training Games' },
]);

export function faqMarkdown(faqs) {
  return [
    '## Frequently Asked Questions',
    '',
    ...faqs.flatMap((faq) => [`### ${faq.question}`, faq.answer, '']),
  ];
}
