const guard = '__tests__/product-claims-follow-the-gates.law.test.mjs';
const date = '2026-12-23';

export default [
  {
    id: 'pf1-training-and-charts-are-not-all-free',
    date,
    title: 'Training Games And Preflop Charts Were Called Free Forever',
    affected: ['/features/poker-training-games', '/features/preflop-charts-matrix', '/compare/best-free-gto-wizard-alternatives', '/compare/best-free-poker-preflop-charts-and-range-trainers', '/compare'],
    whatWasWrong:
      'These Pages Said Every Training Level And Every Chart Was Free With No Limits. Levels 4 And Up, Autopilot, And The Vs 3-Bet And Big Blind Defense Charts Need VIP Or A Day Pass. The Free Opening Charts Were Also Called Solver Output From 15 To 100 Big Blinds.',
    whatItSaysNow:
      'Levels 1 To 3 Of Every Game And The Opening Charts Are Free. The Rest Needs VIP Or 25 Diamonds Per 24 Hours. The Opening Charts Are Described As Teaching References At 100 Big Blinds.',
    guard,
  },
  {
    id: 'pf1-club-commander-is-a-paid-plan',
    date,
    title: 'Club Commander Was Listed As Free Or At Old Prices',
    affected: ['/features/club-commander', '/club-commander/pricing', '/club-commander/home-game-and-league-software', '/compare/decision-matrix', '/compare/smarter-poker-vs-pokeratlas', '/club-commander/vs-bravo-poker-live', '/club-commander/vs-pokeratlas-tablecaptain'],
    whatWasWrong:
      'Several Pages Said Club Commander Was Free For Rooms Or Home Games, Or Cost $199 To $499 A Month. Pricing Changed On December 7 And The Pages Did Not.',
    whatItSaysNow:
      'Home Game $29, Charity $199 And Club $299 A Month, With A $1 First Month. Players Use It Free. Home Game Changed Again On December 30 To $1 A Month For 3 Months, Then $29 A Month, Directory Listing Included.',
    guard,
  },
  {
    id: 'pf1-calls-are-one-on-one',
    date,
    title: 'Messenger And Club Pages Promised Group Video At The Table',
    affected: ['/features/poker-messenger-video-calls', '/features/private-poker-clubs'],
    whatWasWrong:
      'The Pages Described Group Video Rooms Around Live Tables, Spatial Audio, Screen Sharing And Call Handoff. Messenger Calls Are For Two People, And Club Tables Have Voice Chat Without Video.',
    whatItSaysNow: 'One-On-One Voice And Video Calls In Messenger, And Voice Chat At Club Tables.',
    guard,
  },
  {
    id: 'pf1-running-a-club-has-a-cost',
    date,
    title: 'Club Hosting Was Called Free With No Diamond Costs',
    affected: ['/features/private-poker-clubs', '/compare/best-free-online-poker-clubs-with-friends'],
    whatWasWrong:
      'The Pages Said Clubs Had Zero Table Fees, Zero Diamond Costs And Zero Hosting Charges. After A Free First Month, Club Operating Access Is Priced In Diamonds.',
    whatItSaysNow: 'Creating And Joining A Club Is Free, The First 30 Days Of Running One Are Free, And After That Operating Access Is Paid In Diamonds.',
    guard,
  },
  {
    id: 'pf1-host-badge-and-alerts',
    date,
    title: 'Home Games Page Said Hosts Were Identity-Verified',
    affected: ['/features/home-poker-games'],
    whatWasWrong:
      'The Page Said Hosts Were Identity-Verified And Vetted And That Players Got Text Alerts. The Badge Means The Host Confirmed A Phone Number, And Seat Alerts Are App Notifications.',
    whatItSaysNow: 'The Page Says What The Badge Means, That It Is Not An Identity Check, And That Alerts Come From The App.',
    guard,
  },
  {
    id: 'pf1-exports-videos-and-odds',
    date,
    title: 'Feature Pages Listed Tools That Do Not Exist',
    affected: ['/features/bankroll-tax-tracker', '/features/interactive-video-coaching', '/features/poker-equity-calculators', '/features/poker-reels-social-feed', '/features/poker-trivia', '/features/poker-near-me', '/features/poker-dealer-toke-tracker'],
    whatWasWrong:
      'We Listed A Schedule C Export, Graded Quizzes In Masterclasses, Runout Heatmaps In The Odds Calculator, Hand Replays Attached To Reels, And A Free Trivia And Toke Tracker With No Paid Parts.',
    whatItSaysNow:
      'Each Page Lists What The Product Does Today And Which Parts Need VIP, A Day Pass Or Diamonds.',
    guard,
  },
];
