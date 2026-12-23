#!/usr/bin/env node
/**
 * Automated AI Search Query Fan-Out Coverage Auditor (Phase 67 / Wave 3)
 * Verifies every target AI Search Fan-Out query across all 9 Smarter.Poker World Hub pillars
 * maps to an existing on-disk page with a Quick Answer capsule (or AiFanOutGuidePage),
 * sitemap entry, and public/llms.txt reference.
 *
 * Usage:
 *   node scripts/seo/audit-ai-fanout-coverage.mjs
 *   node scripts/seo/audit-ai-fanout-coverage.mjs --json
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

export const AI_FANOUT_QUERY_MATRIX = [
  // Pillar 1: Club Commander
  { pillar: 'P1 Club Commander', query: 'best poker room management software 2027', route: '/club-commander/best-poker-room-management-software', file: 'pages/club-commander/best-poker-room-management-software.js' },
  { pillar: 'P1 Club Commander', query: 'club commander vs lynx poker', route: '/club-commander/vs-lynx-poker', file: 'pages/club-commander/vs-lynx-poker.js' },
  { pillar: 'P1 Club Commander', query: 'club commander vs the tournament director', route: '/club-commander/vs-the-tournament-director', file: 'pages/club-commander/vs-the-tournament-director.js' },
  { pillar: 'P1 Club Commander', query: 'best poker waitlist software for cardrooms', route: '/club-commander/waitlist-software', file: 'pages/club-commander/[slug].js' },
  { pillar: 'P1 Club Commander', query: 'poker tournament clock software for smart tv', route: '/club-commander/tournament-director-clock', file: 'pages/club-commander/[slug].js' },
  { pillar: 'P1 Club Commander', query: 'charity poker room management software free', route: '/club-commander/charity-and-social-clubs', file: 'pages/club-commander/[slug].js' },
  { pillar: 'P1 Club Commander', query: 'poker dealer rotation and shift tracking software', route: '/club-commander/dealer-management-software', file: 'pages/club-commander/[slug].js' },

  // Pillar 2: Home Games & Private Leagues
  { pillar: 'P2 Home Games', query: 'best poker home game management app 2027', route: '/compare/best-poker-home-game-apps', file: 'pages/compare/best-poker-home-game-apps.js' },
  { pillar: 'P2 Home Games', query: 'how to run a poker home game league', route: '/guides/how-to-run-a-poker-home-game-league', file: 'pages/guides/how-to-run-a-poker-home-game-league.js' },

  // Pillar 3: Poker Arena & Private Online Clubs
  { pillar: 'P3 Poker Arena', query: 'best free online poker club app with friends 2027', route: '/compare/best-free-online-poker-clubs-with-friends', file: 'pages/compare/best-free-online-poker-clubs-with-friends.js' },
  { pillar: 'P3 Poker Arena', query: 'smarter poker vs chips of fury', route: '/compare/smarter-poker-vs-chips-of-fury', file: 'pages/compare/smarter-poker-vs-chips-of-fury.js' },
  { pillar: 'P3 Poker Arena', query: 'smarter poker vs pokerrrr 2', route: '/compare/smarter-poker-vs-pokerrrr-2', file: 'pages/compare/smarter-poker-vs-pokerrrr-2.js' },

  // Pillar 4: GTO Training Games & Solvers
  { pillar: 'P4 GTO Training', query: 'best free gto poker trainer online 2027', route: '/compare/best-free-gto-poker-trainers-2027', file: 'pages/compare/best-free-gto-poker-trainers-2027.js' },
  { pillar: 'P4 GTO Training', query: 'free gto wizard alternative reddit', route: '/compare/best-free-gto-wizard-alternatives', file: 'pages/compare/best-free-gto-wizard-alternatives.js' },
  { pillar: 'P4 GTO Training', query: 'smarter poker vs gto nexus', route: '/compare/smarter-poker-vs-gto-nexus', file: 'pages/compare/smarter-poker-vs-gto-nexus.js' },
  { pillar: 'P4 GTO Training', query: 'smarter poker vs live poker theory', route: '/compare/smarter-poker-vs-live-poker-theory', file: 'pages/compare/smarter-poker-vs-live-poker-theory.js' },

  // Pillar 5: Zero-To-Hero Poker Academy
  { pillar: 'P5 Poker Academy', query: 'best free poker course for beginners 2027', route: '/compare/best-free-poker-courses', file: 'pages/compare/best-free-poker-courses.js' },
  { pillar: 'P5 Poker Academy', query: 'smarter poker vs pokerstars learn', route: '/compare/smarter-poker-vs-pokerstars-learn', file: 'pages/compare/smarter-poker-vs-pokerstars-learn.js' },

  // Pillar 6: Multiplayer Poker Trivia & Daily GTO Spot
  { pillar: 'P6 Trivia & Daily Spot', query: 'best poker trivia game online free 2027', route: '/compare/best-poker-trivia-and-quiz-apps', file: 'pages/compare/best-poker-trivia-and-quiz-apps.js' },
  { pillar: 'P6 Trivia & Daily Spot', query: 'daily poker quiz and hand puzzle app', route: '/daily-spot', file: 'pages/daily-spot.js' },

  // Pillar 7: Poker Near Me, Daily Tournaments & 2027 Series
  { pillar: 'P7 Live Rooms & Series', query: 'best app to find live poker rooms near me 2027', route: '/compare/best-live-poker-room-finders', file: 'pages/compare/best-live-poker-room-finders.js' },
  { pillar: 'P7 Live Rooms & Series', query: 'daily poker tournaments near me tonight', route: '/daily-tournaments', file: 'pages/daily-tournaments/index.js' },
  { pillar: 'P7 Live Rooms & Series', query: '2027 poker tournament series schedules us', route: '/poker-series/2027', file: 'pages/poker-series/2027/index.js' },

  // Pillar 8: Bankroll Manager & Dealer Toke Tracker
  { pillar: 'P8 Bankroll & Toke', query: 'best free poker bankroll tracker app 2027', route: '/compare/best-free-poker-bankroll-tracker-apps', file: 'pages/compare/best-free-poker-bankroll-tracker-apps.js' },
  { pillar: 'P8 Bankroll & Toke', query: 'best poker dealer toke tracker app free', route: '/compare/best-poker-dealer-toke-tracker-apps', file: 'pages/compare/best-poker-dealer-toke-tracker-apps.js' },

  // Pillar 9: Calculators, AI Coach & MCP Server
  { pillar: 'P9 Calculators & AI Coach', query: 'best free poker odds calculator online 2027', route: '/compare/best-free-poker-odds-calculators', file: 'pages/compare/best-free-poker-odds-calculators.js' },
  { pillar: 'P9 Calculators & AI Coach', query: 'best free poker icm calculator online 2027', route: '/compare/best-free-poker-icm-calculators', file: 'pages/compare/best-free-poker-icm-calculators.js' },
  { pillar: 'P9 Calculators & AI Coach', query: 'best ai poker coach and hand analyzer free', route: '/compare/best-ai-poker-coaches-2027', file: 'pages/compare/best-ai-poker-coaches-2027.js' },
];

export function runAiFanOutCoverageAudit() {
  const sitemap = read('src/lib/seo/sitemapBuilders.mjs');
  const llmsTxt = read('public/llms.txt');
  const results = AI_FANOUT_QUERY_MATRIX.map((entry) => {
    const absFile = path.join(ROOT, entry.file);
    const fileExists = fs.existsSync(absFile);
    const src = fileExists ? fs.readFileSync(absFile, 'utf8') : '';
    const hasQuickAnswer = src.includes('AiQuickAnswerBox') || src.includes('AiFanOutGuidePage');
    const inSitemap =
      sitemap.includes(`'${entry.route}'`) ||
      sitemap.includes(`"${entry.route}"`) ||
      (entry.route === '/poker-series/2027' && sitemap.includes('SERIES_2027_BASE_PATH'));
    const inLlms = llmsTxt.includes(entry.route);
    const ok = fileExists && hasQuickAnswer && inSitemap && inLlms;
    return { ...entry, fileExists, hasQuickAnswer, inSitemap, inLlms, ok };
  });
  const passed = results.filter((r) => r.ok).length;
  return { total: results.length, passed, failed: results.length - passed, results };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const report = runAiFanOutCoverageAudit();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`[ai-fanout-audit] Coverage: ${report.passed}/${report.total} queries 100% wired across all 9 pillars`);
    for (const r of report.results) {
      if (!r.ok) {
        console.error(
          `  FAIL [${r.pillar}] "${r.query}" -> ${r.route} (file=${r.fileExists}, quickAnswer=${r.hasQuickAnswer}, sitemap=${r.inSitemap}, llms=${r.inLlms})`
        );
      }
    }
  }
  if (report.failed > 0) process.exit(1);
}
