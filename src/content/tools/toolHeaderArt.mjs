/**
 * Image-header artwork for every /tools/<slug> calculator page (#SMARTERDESIGN).
 *
 * Each calculator page renders the Cashier-composition image header through
 * src/components/tools/ToolPageShell.jsx: a round chrome seal on the left, the
 * live page title, a scene on the right and the one painted chrome "?". The
 * seal and scene are an existing pair under
 * public/images/smarterdesign/headers/<art>-seal.webp and <art>-scene.webp.
 *
 * No calculator has artwork painted for it yet, so every entry borrows the
 * closest existing pair. `fit` says how close that is, so the owner can see
 * which pages still need their own art:
 *   - 'specific'  the borrowed pair shows this calculator's own subject
 *                 (Tax for the tax calculator, Staking for staking, the
 *                 bluff-catcher art for the bluff-catching calculator);
 *   - 'stand-in'  the nearest available pair, shared or only related, to be
 *                 replaced when the page gets art of its own.
 *
 * One entry per slug in TOOL_METHODS (src/content/tools/toolMethods.mjs).
 * __tests__/tool-pages-smarterdesign-shell.law.test.mjs fails when a slug has
 * no entry or names a seal or scene file that does not exist.
 */

import extraR1 from './toolHeaderArtExtra/R1.mjs';
import extraR2 from './toolHeaderArtExtra/R2.mjs';
import extraR3 from './toolHeaderArtExtra/R3.mjs';
import extraR4 from './toolHeaderArtExtra/R4.mjs';
import extraR5 from './toolHeaderArtExtra/R5.mjs';

const entry = (art, fit, shortTitle) => Object.freeze({ art, fit, shortTitle });

export const TOOL_HEADER_ART = Object.freeze({
  // Tournament and ICM
  'satellite-calculator': entry('training-tournament-prep', 'stand-in', 'Satellite Calculator'),
  'late-reg-calculator': entry('tournament-calendar', 'stand-in', 'Late Registration'),
  'payout-calculator': entry('poker_mtt', 'stand-in', 'Payout Calculator'),
  'icm-calculator': entry('icm', 'specific', 'ICM Calculator'),
  'chop-calculator': entry('training-icm-final-table', 'stand-in', 'Chop Calculator'),
  'bubble-factor-calculator': entry('training-icm-simulator', 'stand-in', 'Bubble Factor'),
  'm-ratio-calculator': entry('training-session-dashboard', 'stand-in', 'M-Ratio Calculator'),
  'blind-structure-calculator': entry('training-focus-timer', 'stand-in', 'Blind Structure'),
  'push-fold-calculator': entry('training-category-mtt', 'stand-in', 'Push Fold Chart'),
  'heads-up-push-fold-calculator': entry('preflop-charts', 'stand-in', 'Heads-Up Push Fold'),
  'blind-vs-blind-calculator': entry('training-blind-defense', 'stand-in', 'Blind Vs Blind'),
  'bounty-calculator': entry('training-bounty-trainer', 'specific', 'Bounty Calculator'),
  'mystery-bounty-tracker': entry('training-bounty-trainer', 'stand-in', 'Mystery Bounty'),
  // Preflop
  '3bet-calculator': entry('training-preflop-advisor', 'stand-in', '3-Bet Calculator'),
  'iso-calculator': entry('training-position-mastery', 'stand-in', 'Iso Raise Calculator'),
  // Equity and odds
  'poker-odds-calculator': entry('poker-odds', 'specific', 'Poker Odds Calculator'),
  'outs-calculator': entry('training-equity-calculator', 'stand-in', 'Outs Calculator'),
  'plo-outs-calculator': entry('training-multiway-postflop', 'stand-in', 'PLO Outs Calculator'),
  'who-wins-calculator': entry('training-hand-comparison', 'stand-in', 'Who Wins Calculator'),
  'multiway-all-in-calculator': entry('training-multiway-preflop', 'stand-in', 'Multiway All-In'),
  'pot-odds-calculator': entry('training-equity-calculator', 'stand-in', 'Pot Odds Calculator'),
  // Postflop and bet sizing
  'bluff-catching-calculator': entry('training-bluff-catcher', 'specific', 'Bluff Catching'),
  'board-texture-analyzer': entry('training-three-way-postflop', 'stand-in', 'Board Texture'),
  'side-pot-calculator': entry('poker_cash', 'stand-in', 'Side Pot Calculator'),
  'plo-bet-calculator': entry('training-range-builder', 'stand-in', 'PLO Bet Calculator'),
  'geometric-bet-calculator': entry('training-pot-geometry', 'specific', 'Geometric Bet Sizing'),
  'spr-calculator': entry('training-spr-trainer', 'specific', 'SPR Calculator'),
  'multi-street-ev-calculator': entry('training-ev-trainer', 'specific', 'Multi-Street EV'),
  // Cash game economics
  'rake-calculator': entry('training-custom-rake', 'specific', 'Rake Calculator'),
  'straddle-calculator': entry('poker_cash', 'stand-in', 'Straddle Calculator'),
  // Bankroll, results and money
  'bankroll-calculator': entry('bankroll', 'specific', 'Bankroll Calculator'),
  'variance-calculator': entry('training-risk-analyzer', 'stand-in', 'Variance Calculator'),
  'winrate-confidence-calculator': entry('reports', 'stand-in', 'Winrate Confidence'),
  'poker-winrate-calculator': entry('jarvis', 'stand-in', 'Winrate Calculator'),
  'staking-calculator': entry('staking', 'specific', 'Staking Calculator'),
  'shot-taking-calculator': entry('goals', 'stand-in', 'Shot Taking'),
  'poker-tax-calculator': entry('tax', 'specific', 'Poker Tax Calculator'),
  'promo-ev-calculator': entry('training-rake-solutions', 'stand-in', 'Promo EV Calculator'),
  // Planning
  'session-planner': entry('training-study-plan', 'stand-in', 'Session Planner'),
  'table-selection-calculator': entry('training-table-wizard', 'stand-in', 'Table Selection'),
  'mtt-grind-planner': entry('training-tournaments', 'stand-in', 'MTT Grind Planner'),
  'poker-trip-planner': entry('trips', 'specific', 'Poker Trip Planner'),
  // Home games and table tools
  'home-game-director': entry('pnm-homegames', 'specific', 'Home Game Director'),
  'home-game-kit': entry('pnm-live', 'stand-in', 'Home Game Kit'),
  'shot-clock': entry('training-quick-warmup', 'stand-in', 'Shot Clock'),
  'mixed-game-placards': entry('training-multi-table', 'stand-in', 'Mixed Game Placards'),
});

export const TOOL_HEADER_ART_DIR = '/images/smarterdesign/headers/';

/**
 * Pages outside TOOL_METHODS (the /tools index, embeds, quizzes, dynamic page
 * templates) keep their entries in ./toolHeaderArtExtra/, one file per rollout
 * batch so parallel work never edits the same file. A key may appear once.
 */
export const TOOL_HEADER_ART_EXTRA = Object.freeze(
  [extraR1, extraR2, extraR3, extraR4, extraR5].reduce((all, part) => {
    for (const [key, value] of Object.entries(part)) {
      if (Object.prototype.hasOwnProperty.call(all, key) || Object.prototype.hasOwnProperty.call(TOOL_HEADER_ART, key)) {
        throw new Error(`toolHeaderArt: duplicate entry ${key}`);
      }
      all[key] = Object.freeze({ ...value });
    }
    return all;
  }, {}),
);

/** The header art for a tool slug, or null when it has none. */
export function toolHeaderArtFor(slug) {
  const own = Object.prototype.hasOwnProperty;
  if (own.call(TOOL_HEADER_ART, slug)) return TOOL_HEADER_ART[slug];
  if (own.call(TOOL_HEADER_ART_EXTRA, slug)) return TOOL_HEADER_ART_EXTRA[slug];
  return null;
}
