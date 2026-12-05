/**
 * Playing card artwork URL, split out of clubArenaTheme.js.
 *
 * clubArenaTheme.js carries the whole table-look catalog (skins, backgrounds,
 * dealer buttons, action controls, the theme cache reader). A surface that only
 * needs a card face imports this file instead and stays small. clubArenaTheme.js
 * re-exports resolveArenaCardUrl, so both import paths return the same function.
 */

/**
 * Resolve a playing card artwork URL for either Club Arena's 4-color WebP deck
 * or the classic 2-color bundled PNG deck (spades/clubs black, hearts/diamonds red).
 */
export function resolveArenaCardUrl(suitName, rankName, deckStyle = '4color') {
  if (!suitName || !rankName) return null;
  if (deckStyle === '2color') {
    return `/cards/${suitName}_${rankName}.png`;
  }
  return `/hub/club-arena/cards/4color/${suitName}_${rankName}.webp`;
}
