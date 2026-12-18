/**
 * Header art for /tools pages converted in rollout batch R2 that are not in
 * TOOL_METHODS (non-calculator pages and dynamic page templates). Same shape
 * as TOOL_HEADER_ART in ../toolHeaderArt.mjs. Merged into the lookup there.
 *
 * Keys are template ids, not slugs: one entry covers every page a dynamic
 * template generates, and the page passes the id to ToolPageShell.
 *   odds-matchup    pages/tools/odds/[matchup].js       (150 hand-vs-hand pages)
 *   push-fold-spot  pages/tools/push-fold/[slug].js     (short-stack spot guides)
 *   plo-matchup     pages/tools/plo-matchups/[slug].js  (PLO matchup guides)
 */
const entry = (art, fit, shortTitle) => Object.freeze({ art, fit, shortTitle });

export default {
  // Two hands compared head to head: the hand-comparison art is its subject.
  'odds-matchup': entry('training-hand-comparison', 'specific', 'Hand Vs Hand Odds'),
  // Short-stack tournament spot: the same stand-in as the push/fold calculator.
  'push-fold-spot': entry('training-category-mtt', 'stand-in', 'Push Fold Spot'),
  // Omaha hand against hand: nearest pair is the multiway postflop scene.
  'plo-matchup': entry('training-multiway-postflop', 'stand-in', 'PLO Matchup'),
};
