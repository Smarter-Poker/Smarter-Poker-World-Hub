const guard = '__tests__/feature-pages-claim-what-exists.law.test.mjs';
const date = '2026-12-22';

export default [
  {
    id: 'fc1-ai-coach-page-says-what-exists',
    date,
    title: 'AI Coach Page No Longer Promises Chat, Voice Entry Or Unlimited Free Audits',
    affected: ['/features/poker-ai-coach', '/compare/best-ai-poker-coaches-2027'],
    whatWasWrong:
      'The AI Coach Page Offered A Jarvis Voice And Chat Assistant And Dictated Hands, And Said Everything Was Free Forever With No Limits. No Page Has A Jarvis Chat Or Voice Entry, And Live Spot Analysis And Leak Audits Need VIP Or A Day Pass.',
    whatItSaysNow:
      'The Page Describes Hand Review, Leak Finder, Drills And The Sandbox, Lists What Is Free And What Needs VIP, And Says The Tools Are For Study After A Session.',
    guard,
  },
  {
    id: 'fc1-our-rankings-say-they-are-ours',
    date,
    title: 'Buyer Guides Say Smarter.Poker Wrote Them',
    affected: ['/compare/best-ai-poker-coaches-2027', '/compare/best-free-gto-poker-trainers-2027', '/compare/best-poker-trivia-and-quiz-apps', '/compare/best-free-poker-bankroll-tracker-apps', '/compare/best-poker-dealer-toke-tracker-apps', '/compare/best-poker-home-game-apps', '/club-commander/best-poker-room-management-software'],
    whatWasWrong:
      'Seven Guides Called Themselves An Independent 2027 Ranking While Ranking Our Own Product First.',
    whatItSaysNow:
      'The Guides Say Our 2027 Ranking, And Every Guide States That Smarter.Poker Wrote It And Makes The Product Ranked First.',
    guard,
  },
];
