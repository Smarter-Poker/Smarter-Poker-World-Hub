/**
 * Header art for /tools pages converted in rollout batch R1 that are not in
 * TOOL_METHODS (non-calculator pages and dynamic page templates). Same shape
 * as TOOL_HEADER_ART in ../toolHeaderArt.mjs. Merged into the lookup there.
 *
 * Every entry shows its page's own subject (`fit: 'specific'`): either the
 * pair painted for that subject elsewhere on the site or its own
 * `tool-<slug>` pair. No stand-ins (see ../toolHeaderArt.mjs).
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
  tools: entry('tool-tools', 'specific', 'Poker Tools'),
  embeds: entry('tool-embeds', 'specific', 'Embeddable Tools'),
  'format-quiz': entry('tool-format-quiz', 'specific', 'Format Quiz'),
  'hand-converter': entry('training-hand-history-upload', 'specific', 'Hand Converter'),
  'poker-iq-test': entry('tool-poker-iq-test', 'specific', 'Poker IQ Test'),
  'warmup-cooldown-routine': entry('training-session-warmup', 'specific', 'Warmup And Cooldown'),
  'preflop-ranges': entry('preflop-charts', 'specific', 'Preflop Ranges'),
  'preflop-ranges-position': entry('training-range-browser', 'specific', 'Preflop Range'),
  'gto-leak-finder': entry('training-weakness-scanner', 'specific', 'GTO Leak Finder'),
};
