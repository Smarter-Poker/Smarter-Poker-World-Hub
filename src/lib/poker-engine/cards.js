/**
 * Smarter.Poker - Core Poker Engine
 * Module: Cards
 *
 * What a card is: the 0-51 mapping, parsing and printing. No randomness and no
 * Node module, so a page can use it. Deck.js needs Node's crypto to shuffle;
 * until 2026-12-25 these helpers lived there, so the training arena downloaded
 * the browser copy of crypto, whose util part calls Function(). The page policy
 * refuses that, and it was reported as a blocked eval (CspViolationSpike).
 *
 * Mapping:
 *   card = rank * 4 + suit
 *   rank: 0=2, 1=3, 2=4, ..., 8=T, 9=J, 10=Q, 11=K, 12=A
 *   suit: 0=clubs, 1=diamonds, 2=hearts, 3=spades
 */

// ============ CONSTANTS ============

const SUITS = ['c', 'd', 'h', 's'];
const SUIT_NAMES = ['clubs', 'diamonds', 'hearts', 'spades'];
const SUIT_SYMBOLS = ['♣', '♦', '♥', '♠'];

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
const RANK_NAMES = ['Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King', 'Ace'];

const FULL_DECK_SIZE = 52;
const SHORT_DECK_SIZE = 36; // 6+ Hold'em (remove 2-5)

// ============ CARD HELPERS ============

/**
 * Create a card integer from rank and suit indices.
 * @param {number} rank - 0-12 (2 through Ace)
 * @param {number} suit - 0-3 (clubs, diamonds, hearts, spades)
 * @returns {number} Card integer 0-51
 */
function makeCard(rank, suit) {
  if (rank < 0 || rank > 12) throw new Error(`Invalid rank: ${rank}`);
  if (suit < 0 || suit > 3) throw new Error(`Invalid suit: ${suit}`);
  return rank * 4 + suit;
}

/**
 * Parse a card string like "Ah", "Tc", "2d" into a card integer.
 * @param {string} str - Two-character card string (rank + suit)
 * @returns {number} Card integer
 */
function parseCard(str) {
  if (typeof str !== 'string' || str.length !== 2) {
    throw new Error(`Invalid card string: "${str}"`);
  }
  const rankChar = str[0].toUpperCase();
  const suitChar = str[1].toLowerCase();
  
  const rankIdx = RANKS.indexOf(rankChar);
  if (rankIdx === -1) throw new Error(`Invalid rank character: "${rankChar}"`);
  
  const suitIdx = SUITS.indexOf(suitChar);
  if (suitIdx === -1) throw new Error(`Invalid suit character: "${suitChar}"`);
  
  return makeCard(rankIdx, suitIdx);
}

/**
 * Parse multiple card strings. Accepts "AhKs" or "Ah Ks" or ["Ah", "Ks"].
 * @param {string|string[]} input
 * @returns {number[]} Array of card integers
 */
function parseCards(input) {
  if (Array.isArray(input)) {
    return input.map(parseCard);
  }
  if (typeof input === 'string') {
    // Remove spaces and split into 2-char chunks
    const clean = input.replace(/\s+/g, '');
    const cards = [];
    for (let i = 0; i < clean.length; i += 2) {
      cards.push(parseCard(clean.substring(i, i + 2)));
    }
    return cards;
  }
  throw new Error('Input must be a string or array of strings');
}

/**
 * Get the rank index (0-12) from a card integer.
 * @param {number} card
 * @returns {number}
 */
function getRank(card) {
  return Math.floor(card / 4);
}

/**
 * Get the suit index (0-3) from a card integer.
 * @param {number} card
 * @returns {number}
 */
function getSuit(card) {
  return card % 4;
}

/**
 * Convert a card integer to a two-character string like "Ah".
 * @param {number} card
 * @returns {string}
 */
function cardToString(card) {
  return RANKS[getRank(card)] + SUITS[getSuit(card)];
}

/**
 * Convert a card integer to a display string like "A♥".
 * @param {number} card
 * @returns {string}
 */
function cardToDisplay(card) {
  return RANKS[getRank(card)] + SUIT_SYMBOLS[getSuit(card)];
}

/**
 * Convert a card integer to a full name like "Ace of Hearts".
 * @param {number} card
 * @returns {string}
 */
function cardToFullName(card) {
  return `${RANK_NAMES[getRank(card)]} of ${SUIT_NAMES[getSuit(card)]}`;
}

/**
 * Convert an array of card integers to string representation.
 * @param {number[]} cards
 * @returns {string}
 */
function cardsToString(cards) {
  return cards.map(cardToString).join(' ');
}

/**
 * Convert an array of card integers to display representation.
 * @param {number[]} cards
 * @returns {string}
 */
function cardsToDisplay(cards) {
  return cards.map(cardToDisplay).join(' ');
}

module.exports = {
  SUITS,
  SUIT_NAMES,
  SUIT_SYMBOLS,
  RANKS,
  RANK_NAMES,
  FULL_DECK_SIZE,
  SHORT_DECK_SIZE,
  makeCard,
  parseCard,
  parseCards,
  getRank,
  getSuit,
  cardToString,
  cardToDisplay,
  cardToFullName,
  cardsToString,
  cardsToDisplay,
};
