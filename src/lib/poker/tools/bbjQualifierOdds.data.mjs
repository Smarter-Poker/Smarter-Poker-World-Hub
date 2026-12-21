/**
 * GENERATED FILE. Do not edit by hand.
 * Written by scripts/generate-bbj-qualifier-odds.mjs from an exact walk of all
 * 2,598,960 boards (src/lib/poker/tools/bbjQualifierEnumeration.mjs).
 *
 * qualifyingTwoPlayerDeals: unordered two-player deals (two hole-card pairs
 * plus five board cards) where the weaker hand meets the tier minimum, the
 * stronger hand strictly beats it, and both players play both hole cards
 * (pocket pair required for quads). Divide by totalTwoPlayerDeals for the
 * probability that two given players form a qualifying bad beat when both
 * reach showdown.
 */
export const BBJ_QUALIFIER_ODDS_DATA = Object.freeze({
  boardsEnumerated: 2598960,
  totalTwoPlayerDeals: 1390690501200,
  tiers: Object.freeze([
    Object.freeze({"id":"ACES_FULL_TENS","label":"Aces Full Of Tens+ Beaten","qualifyingTwoPlayerDeals":1975768}),
    Object.freeze({"id":"ACES_FULL_KINGS","label":"Aces Full Of Kings+ Beaten","qualifyingTwoPlayerDeals":437524}),
    Object.freeze({"id":"QUAD_2S","label":"Quad 2s+ Beaten","qualifyingTwoPlayerDeals":335104}),
    Object.freeze({"id":"QUAD_8S","label":"Quad 8s+ Beaten","qualifyingTwoPlayerDeals":162112}),
    Object.freeze({"id":"QUAD_TENS","label":"Quad Tens+ Beaten","qualifyingTwoPlayerDeals":111568}),
    Object.freeze({"id":"QUAD_JACKS","label":"Quad Jacks+ Beaten","qualifyingTwoPlayerDeals":88600}),
  ]),
});
