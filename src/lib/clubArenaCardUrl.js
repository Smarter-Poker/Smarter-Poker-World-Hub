/**
 * Playing card artwork URL, split out of clubArenaTheme.js.
 *
 * clubArenaTheme.js carries the whole table-look catalog (skins, backgrounds,
 * dealer buttons, action controls, the theme cache reader). A surface that only
 * needs a card face imports this file instead and stays small. clubArenaTheme.js
 * re-exports resolveArenaCardUrl, so both import paths return the same function.
 */

/**
 * Resolve a playing card artwork URL for Club Arena's 4-color WebP deck,
 * the classic 2-color bundled PNG deck, or null for the Color-Blind Safe
 * vector/HTML deck face rendered directly by TableCard.
 */
export function resolveArenaCardUrl(suitName, rankName, deckStyle = '4color') {
  if (!suitName || !rankName) return null;
  if (deckStyle === 'colorblind') {
    return null;
  }
  if (deckStyle === '2color') {
    return `/cards/${suitName}_${rankName}.png`;
  }
  return `/hub/club-arena/cards/4color/${suitName}_${rankName}.webp`;
}
