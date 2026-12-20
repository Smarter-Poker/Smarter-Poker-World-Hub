/**
 * Image-header artwork for every /tools/<slug> calculator page (#SMARTERDESIGN).
 *
 * Each calculator page renders the Cashier-composition image header through
 * src/components/tools/ToolPageShell.jsx: a round chrome seal on the left, the
 * live page title, a scene on the right and the one painted chrome "?". The
 * seal and scene are the pair
 * public/images/smarterdesign/headers/<art>-seal.webp and <art>-scene.webp.
 *
 * Every page shows its own subject (`fit: 'specific'`). A page either uses the
 * pair painted for that subject elsewhere on the site (Tax for the tax
 * calculator, Staking for staking, the bluff-catcher art for bluff catching),
 * or its own `tool-<slug>` pair: a chrome emblem from
 * scripts/design/render-training-seals.mjs and a scene from
 * scripts/design/tool-header-scenes.py (provenance in
 * docs/design/tool-header-art.manifest.json).
 *
 * There are no stand-ins. Until 2026-12-18, 39 pages borrowed the nearest
 * pair from another page (`fit: 'stand-in'`); each now has its own, and
 * __tests__/tool-header-art-is-its-own.law.test.mjs refuses a stand-in, a pair
 * shared by two pages, a missing file and a picture that was swapped without
 * going through the export. A new page brings its own pair.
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
  'satellite-calculator': entry('tool-satellite-calculator', 'specific', 'Satellite Calculator'),
  'late-reg-calculator': entry('tool-late-reg-calculator', 'specific', 'Late Registration'),
  'payout-calculator': entry('tool-payout-calculator', 'specific', 'Payout Calculator'),
  'icm-calculator': entry('icm', 'specific', 'ICM Calculator'),
  'chop-calculator': entry('tool-chop-calculator', 'specific', 'Chop Calculator'),
  'bubble-factor-calculator': entry('tool-bubble-factor-calculator', 'specific', 'Bubble Factor'),
  'm-ratio-calculator': entry('tool-m-ratio-calculator', 'specific', 'M-Ratio Calculator'),
  'blind-structure-calculator': entry('tool-blind-structure-calculator', 'specific', 'Blind Structure'),
  'push-fold-calculator': entry('tool-push-fold-calculator', 'specific', 'Push Fold Chart'),
  'heads-up-push-fold-calculator': entry('tool-heads-up-push-fold-calculator', 'specific', 'Heads-Up Push Fold'),
  'blind-vs-blind-calculator': entry('tool-blind-vs-blind-calculator', 'specific', 'Blind Vs Blind'),
  'bounty-calculator': entry('training-bounty-trainer', 'specific', 'Bounty Calculator'),
  'mystery-bounty-tracker': entry('tool-mystery-bounty-tracker', 'specific', 'Mystery Bounty'),
  // Preflop
  '3bet-calculator': entry('tool-3bet-calculator', 'specific', '3-Bet Calculator'),
  'iso-calculator': entry('tool-iso-calculator', 'specific', 'Iso Raise Calculator'),
  // Equity and odds
  'poker-odds-calculator': entry('poker-odds', 'specific', 'Poker Odds Calculator'),
  'outs-calculator': entry('tool-outs-calculator', 'specific', 'Outs Calculator'),
  'plo-outs-calculator': entry('tool-plo-outs-calculator', 'specific', 'PLO Outs Calculator'),
  'who-wins-calculator': entry('tool-who-wins-calculator', 'specific', 'Who Wins Calculator'),
  'multiway-all-in-calculator': entry('tool-multiway-all-in-calculator', 'specific', 'Multiway All-In'),
  'pot-odds-calculator': entry('tool-pot-odds-calculator', 'specific', 'Pot Odds Calculator'),
  // Postflop and bet sizing
  'bluff-catching-calculator': entry('training-bluff-catcher', 'specific', 'Bluff Catching'),
  'board-texture-analyzer': entry('tool-board-texture-analyzer', 'specific', 'Board Texture'),
  'side-pot-calculator': entry('tool-side-pot-calculator', 'specific', 'Side Pot Calculator'),
  'plo-bet-calculator': entry('tool-plo-bet-calculator', 'specific', 'PLO Bet Calculator'),
  'geometric-bet-calculator': entry('training-pot-geometry', 'specific', 'Geometric Bet Sizing'),
  'spr-calculator': entry('training-spr-trainer', 'specific', 'SPR Calculator'),
  'multi-street-ev-calculator': entry('training-ev-trainer', 'specific', 'Multi-Street EV'),
  // Cash game economics
  'rake-calculator': entry('training-custom-rake', 'specific', 'Rake Calculator'),
  'straddle-calculator': entry('tool-straddle-calculator', 'specific', 'Straddle Calculator'),
  // Bankroll, results and money
  'bankroll-calculator': entry('bankroll', 'specific', 'Bankroll Calculator'),
  'variance-calculator': entry('tool-variance-calculator', 'specific', 'Variance Calculator'),
  'winrate-confidence-calculator': entry('tool-winrate-confidence-calculator', 'specific', 'Winrate Confidence'),
  'poker-winrate-calculator': entry('tool-poker-winrate-calculator', 'specific', 'Winrate Calculator'),
  'staking-calculator': entry('staking', 'specific', 'Staking Calculator'),
  'shot-taking-calculator': entry('tool-shot-taking-calculator', 'specific', 'Shot Taking'),
  'poker-tax-calculator': entry('tax', 'specific', 'Poker Tax Calculator'),
  'promo-ev-calculator': entry('tool-promo-ev-calculator', 'specific', 'Promo EV Calculator'),
  // Planning
  'session-planner': entry('tool-session-planner', 'specific', 'Session Planner'),
  'table-selection-calculator': entry('tool-table-selection-calculator', 'specific', 'Table Selection'),
  'mtt-grind-planner': entry('tool-mtt-grind-planner', 'specific', 'MTT Grind Planner'),
  'poker-trip-planner': entry('trips', 'specific', 'Poker Trip Planner'),
  // Home games and table tools
  'home-game-director': entry('pnm-homegames', 'specific', 'Home Game Director'),
  'home-game-kit': entry('tool-home-game-kit', 'specific', 'Home Game Kit'),
  'shot-clock': entry('tool-shot-clock', 'specific', 'Shot Clock'),
  'mixed-game-placards': entry('tool-mixed-game-placards', 'specific', 'Mixed Game Placards'),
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
