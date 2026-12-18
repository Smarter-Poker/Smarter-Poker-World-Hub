/**
 * Whether a page was asked to render in embed mode (inside an iframe on
 * another site).
 *
 * The embed snippets Smarter.Poker hands out (CalculatorShareAndPresets,
 * SmarterScheduleEmbedBox, the variance and outs embed boxes) use
 * `?embed=1`, while 29 pages only switched on `?embed=true`. Every pasted
 * embed therefore showed the full page, header and all. Both spellings are
 * accepted here, and every page and ToolPageShell read the flag through this
 * one function. Pinned by __tests__/embed-mode-has-one-reader.law.test.mjs.
 */
export const EMBED_QUERY_VALUES = Object.freeze(['1', 'true']);

export function isEmbedQuery(value) {
  const v = Array.isArray(value) ? value[0] : value;
  return EMBED_QUERY_VALUES.includes(String(v ?? '').trim().toLowerCase());
}
