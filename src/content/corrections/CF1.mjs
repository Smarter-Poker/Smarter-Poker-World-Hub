/**
 * Corrections batch CF1 (2026-12-23): what we said about other companies.
 * Newest first, same shape as CORRECTIONS. The Claim Follows The Competitor's
 * Own Page Now, Through src/content/compare/competitors.
 */
const date = '2026-12-23';
const guard = '__tests__/competitor-claims-have-a-source.law.test.mjs';

export default [
  {
    id: 'cf1-competitor-prices',
    date,
    title: 'Competitor Prices Were Wrong Or Out Of Date',
    affected: ['/compare', '/compare/decision-matrix', '/features/bankroll-tax-tracker', '/features/interactive-video-coaching', '/features/poker-equity-calculators', '/features/poker-training-games', '/features/preflop-charts-matrix', '/features/virtual-poker-sandbox', '/compare/smarter-poker-vs-piosolver', '/compare/smarter-poker-vs-gto-wizard'],
    whatWasWrong:
      'We Printed The Wrong Price For ICMIZER, Pokerbase, Poker Bankroll Tracker, Pokercode, PokerCoaching, DTO Poker, Flopzilla And PioSOLVER, And Left Out The Higher GTO Wizard Tier. Some Products Had Three Different Prices On Three Pages.',
    whatItSaysNow: 'Each Price Is The One On The Maker’s Page, App Store Listing Or A Named Report, With A Link And The Day We Read It.',
    guard,
  },
  {
    id: 'cf1-equilab-is-not-windows-only',
    date,
    title: 'Equilab Was Called Windows-Only With A Paid Omaha Version',
    affected: ['/compare', '/compare/smarter-poker-vs-equilab', '/compare/best-free-poker-odds-calculators', '/features/poker-equity-calculators', '/features/virtual-poker-sandbox'],
    whatWasWrong: 'Equilab Has Run In Any Browser Since October 2026, Equilab Omaha Is Free, And It Has A Training Mode. Our Pages Said The Opposite.',
    whatItSaysNow: 'Equilab Is Free, Runs In A Browser Or On Windows, And Includes An Equity Trainer.',
    guard,
  },
  {
    id: 'cf1-claims-with-no-source',
    date,
    title: 'Negative Claims About Other Companies Had No Source',
    affected: ['/compare', '/features/private-poker-clubs', '/features/club-commander', '/club-commander/compare', '/club-commander/pricing', '/club-commander/vs-bravo-poker-live', '/club-commander/migrate-from-bravo-poker-live', '/club-commander/vs-pokeratlas-tablecaptain', '/club-commander/best-poker-room-management-software', '/club-commander/2027-cardroom-benchmark', '/club-commander/startup-cost-calculator', '/compare/smarter-poker-vs-pokerrrr-2'],
    whatWasWrong:
      'We Repeated Unsourced Allegations About PokerBros And PPPoker, Invented Server And TV Box Prices For Other Card Room Systems, Said Bravo Did Not Suit Independent Clubs, Described US Rules For Real-Money Sites Without A Source, And Said Hosting On Pokerrrr 2 Uses Up Gold.',
    whatItSaysNow: 'Those Lines Are Gone. The Card Room Cost Estimator Uses The Figures You Enter, And A Detail A Company Does Not Publish Says So.',
    guard,
  },
  {
    id: 'cf1-where-other-apps-run',
    date,
    title: 'We Said Other Products Needed An App Or Lacked A Free Plan',
    affected: ['/features/poker-near-me', '/features/bankroll-tax-tracker', '/features/private-poker-clubs', '/features/preflop-charts-matrix', '/compare/best-free-gto-wizard-alternatives', '/compare/best-free-poker-preflop-charts-and-range-trainers', '/club-commander/vs-lynx-poker'],
    whatWasWrong:
      'PokerAtlas And Bravo Poker Live Work In A Browser, Pokerbase Is On Android, ClubGG Has Desktop Apps, Upswing Has A Browser Chart App, And Lucid Poker And LynxPoker Have Free Plans. We Said Otherwise.',
    whatItSaysNow: 'Each Page Says Where The Product Runs And What Is Free, As Listed On December 23, 2026. LearnWPT Is Shown Under Its New Name, Fearless River.',
    guard,
  },
  {
    id: 'cf1-products-we-could-not-confirm',
    date,
    title: 'Some Products Were Ranked Without A Page To Check',
    affected: ['/compare/best-free-gto-poker-trainers-2027', '/compare/best-free-plo-trainers-and-calculators', '/compare/best-free-pko-bounty-calculators', '/compare/best-poker-trivia-and-quiz-apps', '/compare/best-poker-dealer-toke-tracker-apps', '/features/poker-dealer-toke-tracker', '/features/poker-trivia', '/features/home-poker-games', '/features/poker-reels-social-feed'],
    whatWasWrong: 'We Described Prices And Missing Features For Products Whose Official Pages We Had Not Read, Including GTO Nexus, DownCount And Several Small Calculators And Quiz Apps.',
    whatItSaysNow: 'Those Products Are Removed From Our Tables Or Marked As Not Confirmed, And The Tables That Depended On Them Are Gone.',
    guard,
  },
];
