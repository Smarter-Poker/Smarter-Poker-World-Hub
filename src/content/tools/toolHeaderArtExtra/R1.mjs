/**
 * Header art for /tools pages converted in rollout batch R1 that are not in
 * TOOL_METHODS (non-calculator pages and dynamic page templates). Same shape
 * as TOOL_HEADER_ART in ../toolHeaderArt.mjs. Merged into the lookup there.
 *
 * Every pair is borrowed from an existing page (no tool has art of its own
 * yet); `fit` says how close it is:
 *   - 'specific'  the borrowed pair shows this page's own subject;
 *   - 'stand-in'  the nearest available pair, to be replaced by its own art.
 *
 * 'preflop-ranges-position' is the one entry behind every
 * /tools/preflop-ranges/<position> page (UTG, MP, HJ, CO, BTN, SB); the page
 * passes its own "<POS> Preflop Range" title to the header.
 *
 * Law: __tests__/tool-pages-smarterdesign-rollout-R1.law.test.mjs
 */
const entry = (art, fit, shortTitle) => Object.freeze({ art, fit, shortTitle });

export default {
  // The /tools directory itself.
  tools: entry('training-lobby', 'stand-in', 'Poker Tools'),
  embeds: entry('export', 'stand-in', 'Embeddable Tools'),
  'format-quiz': entry('training-quiz-builder', 'stand-in', 'Format Quiz'),
  'hand-converter': entry('training-hand-history-upload', 'specific', 'Hand Converter'),
  'poker-iq-test': entry('training-skill-tree', 'stand-in', 'Poker IQ Test'),
  'warmup-cooldown-routine': entry('training-session-warmup', 'specific', 'Warmup And Cooldown'),
  'preflop-ranges': entry('preflop-charts', 'specific', 'Preflop Ranges'),
  'preflop-ranges-position': entry('training-range-browser', 'specific', 'Preflop Range'),
  'gto-leak-finder': entry('training-weakness-scanner', 'specific', 'GTO Leak Finder'),
};
