/**
 * PAGE ONE GAPS (2026-12-22): the questions page one leaves open, answered on
 * the page that should rank for them. One file per page in this folder.
 *
 * A page imports ITS OWN file and hands it to <PageOneGaps entry={...} />. Do
 * not import this index from a page or component: it carries every page's text
 * and once put the Poker Academy over its first-load budget. The index is for
 * the plain-text twins, which render on the server, and for tests.
 *
 * Rules for an entry:
 *   - What page one covered and missed for each query is recorded in
 *     docs/seo/page-one-gaps-research.md, so it can be rechecked.
 *   - An outside fact carries its source. A tax figure comes from
 *     poker-tax-calculator.mjs, a freeroll fact from freeBuySchedule.mjs and
 *     the VIP renewal from vipSignupPromo.mjs. Never type a copy here.
 *   - A computed figure is recomputed by the law test.
 *   - "One of the only PLO5 and PLO6 calculators" is the approved wording
 *     (Dan, 2026-12-22). Never "the only": the research found a few others.
 *   - No link exchange. Google lists excessive exchanges as link spam.
 *
 * Law: __tests__/page-one-gaps.law.test.mjs
 */
import pokerDealerTokeTracker from './poker-dealer-toke-tracker.mjs';
import bankrollTaxTracker from './bankroll-tax-tracker.mjs';
import pokerEquityCalculators from './poker-equity-calculators.mjs';
import preflopChartsMatrix from './preflop-charts-matrix.mjs';
import pokerTrainingGames from './poker-training-games.mjs';
import pokerAiCoach from './poker-ai-coach.mjs';
import virtualPokerSandbox from './virtual-poker-sandbox.mjs';
import clubCommander from './club-commander.mjs';
import pokerNearMe from './poker-near-me.mjs';
import homePokerGames from './home-poker-games.mjs';
import privatePokerClubs from './private-poker-clubs.mjs';
import pokerTrivia from './poker-trivia.mjs';
import pokerReelsSocialFeed from './poker-reels-social-feed.mjs';
import interactiveVideoCoaching from './interactive-video-coaching.mjs';
import pokerMessengerVideoCalls from './poker-messenger-video-calls.mjs';
import freerolls from './freerolls.mjs';
import pokerAcademy from './poker-academy.mjs';
import pokerNews from './poker-news.mjs';
import marketplace from './marketplace.mjs';
import playerStats from './player-stats.mjs';

export const PAGE_ONE_GAPS = Object.freeze({
  'poker-dealer-toke-tracker': pokerDealerTokeTracker,
  'bankroll-tax-tracker': bankrollTaxTracker,
  'poker-equity-calculators': pokerEquityCalculators,
  'preflop-charts-matrix': preflopChartsMatrix,
  'poker-training-games': pokerTrainingGames,
  'poker-ai-coach': pokerAiCoach,
  'virtual-poker-sandbox': virtualPokerSandbox,
  'club-commander': clubCommander,
  'poker-near-me': pokerNearMe,
  'home-poker-games': homePokerGames,
  'private-poker-clubs': privatePokerClubs,
  'poker-trivia': pokerTrivia,
  'poker-reels-social-feed': pokerReelsSocialFeed,
  'interactive-video-coaching': interactiveVideoCoaching,
  'poker-messenger-video-calls': pokerMessengerVideoCalls,
  'freerolls': freerolls,
  'poker-academy': pokerAcademy,
  'poker-news': pokerNews,
  'marketplace': marketplace,
  'player-stats': playerStats,
});

/** The same questions for the page's plain-text twin. */
export function pageOneGapsMarkdown(route) {
  const entry = Object.values(PAGE_ONE_GAPS).find((item) => item.route === route);
  if (!entry) return [];
  return [
    '## Questions Other Guides Leave Open',
    '',
    ...entry.items.flatMap((item) => [
      `### ${item.question}`,
      item.answer,
      ...(item.sources ? [`Sources: ${item.sources.map((s) => `[${s.label}](${s.href})`).join(', ')}`] : []),
      '',
    ]),
    '### Keep Reading',
    ...entry.cluster.map((link) => `- [${link.label}](https://smarter.poker${link.href})`),
    '',
  ];
}
