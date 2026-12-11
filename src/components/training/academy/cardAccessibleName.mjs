// One accessible-name builder for every playing card the Poker Academy draws.
//
// A screen reader must hear "queen of spades", never "Qs", "Q" or a suit
// symbol, and a learner who cannot tell the suit colours apart must still get
// the rank and suit in words. Every card surface in the Academy (lesson cards,
// inline card pills, exam boards, hand diagrams) builds its name here, and
// __tests__/academy-accessibility.law.test.mjs fails the build if a surface
// renders a card without it.

const RANK_WORDS = Object.freeze({
  A: 'ace', K: 'king', Q: 'queen', J: 'jack', T: 'ten', 10: 'ten',
  9: 'nine', 8: 'eight', 7: 'seven', 6: 'six', 5: 'five', 4: 'four', 3: 'three', 2: 'two',
});

const SUIT_WORDS = Object.freeze({
  s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs',
  '♠': 'spades', '♥': 'hearts', '♦': 'diamonds', '♣': 'clubs',
});

export function rankWord(rank) {
  const key = String(rank ?? '').trim().toUpperCase();
  return RANK_WORDS[key] || RANK_WORDS[key.replace(/^10$/, 'T')] || '';
}

export function suitWord(suit) {
  const key = String(suit ?? '').trim();
  return SUIT_WORDS[key.toLowerCase()] || SUIT_WORDS[key] || '';
}

function splitCard(card) {
  if (card && typeof card === 'object') return [card.rank, card.suit];
  const raw = String(card ?? '').trim();
  if (!raw) return ['', ''];
  // The suit is the last character ("Qs", "10h", "T♦").
  return [raw.slice(0, -1), raw.slice(-1)];
}

/**
 * "queen of spades" for Qs, { rank: 'Q', suit: 's' } or ('Q', 's').
 * An unknown rank or suit is spelled out as far as it is known, so the name is
 * never a bare code.
 */
const RANK_ES = {
  ace: 'as', king: 'rey', queen: 'reina', jack: 'jota', ten: 'diez', nine: 'nueve',
  eight: 'ocho', seven: 'siete', six: 'seis', five: 'cinco', four: 'cuatro', three: 'tres', two: 'dos',
};
const SUIT_ES = { spades: 'picas', hearts: 'corazones', diamonds: 'diamantes', clubs: 'tréboles' };

export function cardAccessibleName(card, suitArg, lang = 'en') {
  const [rank, suit] = suitArg !== undefined ? [card, suitArg] : splitCard(card);
  const r = rankWord(rank);
  const s = suitWord(suit);
  if (lang === 'es') {
    if (r && s) return `${RANK_ES[r]} de ${SUIT_ES[s]}`;
    if (r) return `${RANK_ES[r]}, palo desconocido`;
    if (s) return `carta de ${SUIT_ES[s]}`;
    return 'carta boca abajo';
  }
  if (r && s) return `${r} of ${s}`;
  if (r) return `${r}, suit unknown`;
  if (s) return `card of ${s}`;
  return 'face-down card';
}

/**
 * The full spoken label for one drawn card: its name, then whether the lesson
 * highlights it, then where it sits ("queen of diamonds, your hand"). It is a
 * natural phrase in lower case, read in that order; the element carrying it
 * also carries data-natural-label so the World copy policy leaves it alone
 * instead of retitling it ("Queen Of Diamonds, Your Hand").
 */
export function cardAccessibleLabel(card, suitArg, { lang = 'en', highlighted = false, context = '' } = {}) {
  const parts = [cardAccessibleName(card, suitArg, lang)];
  if (highlighted) parts.push(lang === 'es' ? 'resaltada' : 'highlighted');
  const where = String(context || '').trim();
  if (where) parts.push(lang === 'es' ? where : where.toLowerCase());
  return parts.join(', ');
}

/** "ace of spades and king of hearts", for a list of cards. */
export function cardsAccessibleName(cards) {
  const names = (Array.isArray(cards) ? cards : []).map(card => cardAccessibleName(card));
  if (names.length <= 1) return names[0] || 'no cards';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const POSITION_WORDS = Object.freeze({
  BTN: 'the button', SB: 'the small blind', BB: 'the big blind', UTG: 'under the gun',
  'UTG+1': 'under the gun plus one', MP: 'middle position', HJ: 'the hijack', CO: 'the cutoff',
});

function positionWords(position) {
  return POSITION_WORDS[position] || String(position || 'a seat');
}

/**
 * Words for a whole hand diagram: hero seat and cards, opponents, board, pot.
 * The diagram is a picture of a table, so it is announced as one image with
 * this name rather than as a pile of unlabelled seats.
 */
export function handDiagramAccessibleName({
  hero = [], board = [], heroPosition = 'BTN', opponents = [], opponentCards, opponentFolded, pot,
} = {}) {
  const parts = [];
  parts.push(hero.length
    ? `Hand diagram. You are on ${positionWords(heroPosition)} holding ${cardsAccessibleName(hero)}`
    : `Hand diagram. You are on ${positionWords(heroPosition)}`);
  if (opponents.length) {
    const seats = opponents.map(positionWords);
    parts.push(`Opponent${opponents.length > 1 ? 's' : ''} on ${seats.join(', ')}${opponentFolded ? ', folded' : ''}`);
  }
  if (Array.isArray(opponentCards) && opponentCards.length) {
    parts.push(`Opponent shows ${cardsAccessibleName(opponentCards)}`);
  }
  const street = ({ 0: 'Preflop, no board cards yet', 3: 'Flop', 4: 'Turn', 5: 'River' })[board.length];
  if (board.length) parts.push(`${street || 'Board'}: ${cardsAccessibleName(board)}`);
  else parts.push(street || 'No board cards');
  if (Number.isFinite(pot)) parts.push(`Pot ${pot} chips`);
  return parts.join('. ') + '.';
}
