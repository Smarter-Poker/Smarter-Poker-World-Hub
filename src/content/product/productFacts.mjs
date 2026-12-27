/**
 * One record per product: what is free, what needs VIP or a day pass, and the
 * words we use for it. Feature pages, their Markdown twins, the MCP server and
 * the AI JSON routes print these; they do not write their own.
 *
 * SERVER AND TESTS ONLY. A page imports its own file from ./facts/ so it never
 * ships the others. Law: __tests__/product-claims-follow-the-gates.law.test.mjs
 *
 * access: 'free'  no part of the product is charged or gated
 *         'mixed' some of it needs VIP, a day pass or Diamonds
 *         'paid'  the product itself is a paid plan
 */
import bankroll from './facts/bankroll-tax-tracker.mjs';
import commander from './facts/club-commander.mjs';
import homeGames from './facts/home-poker-games.mjs';
import video from './facts/interactive-video-coaching.mjs';
import academy from './facts/poker-academy.mjs';
import coach from './facts/poker-ai-coach.mjs';
import toke from './facts/poker-dealer-toke-tracker.mjs';
import equity from './facts/poker-equity-calculators.mjs';
import messenger from './facts/poker-messenger-video-calls.mjs';
import nearMe from './facts/poker-near-me.mjs';
import reels from './facts/poker-reels-social-feed.mjs';
import training from './facts/poker-training-games.mjs';
import trivia from './facts/poker-trivia.mjs';
import preflop from './facts/preflop-charts-matrix.mjs';
import clubs from './facts/private-poker-clubs.mjs';
import sandbox from './facts/virtual-poker-sandbox.mjs';

export { bankroll, commander, homeGames, video, academy, coach, toke, equity, messenger, nearMe, reels, training, trivia, preflop, clubs, sandbox };

export const PRODUCT_FACTS = Object.freeze(Object.fromEntries(
  [bankroll, commander, homeGames, video, academy, coach, toke, equity, messenger, nearMe, reels, training, trivia, preflop, clubs, sandbox]
    .map((fact) => [fact.id, fact]),
));

/** The features list of a fact as Markdown bullets, for the plain-text twins. */
export const factBullets = (fact) => fact.features.map((f) => `- **${f.title}**: ${f.description}`);

/** What it is, then what it costs. A free product's summary already says so. */
export const factLine = (fact) => (fact.access === 'free' ? fact.summary : `${fact.summary} ${fact.price}.`);

/** One sentence for pages that describe the whole site. */
export const PLATFORM_ACCESS =
  'Smarter.Poker Is Free To Join. The Calculators, Poker Academy, Room Directory And Messenger Are Free. Some Tools Need VIP Or A Day Pass Paid In Diamonds, And Club Commander Is A Paid Plan For Poker Rooms.';
