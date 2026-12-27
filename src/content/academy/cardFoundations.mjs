// Lesson 1-1-1 (Meet the Cards) is built from these pages: the deck, the deal,
// the best five of seven and a one-page preview of the hand ladder. Every hand
// ranking is taught in course 1.2, whose sections carry the remaining narrated
// clips (see `clips` in phases/phase1.js and lessonReaderPages.mjs).
// Cards are written as rank plus suit. Highlight indexes refer to that example's row only.
export const foundationPages = [
  {
    id: 'read-card',
    videoId: 'read-card',
    title: 'Meet the Cards',
    body: 'Poker uses a standard deck of 52 cards. Look at the corner of a card. The number or letter is its rank. The small symbol is its suit. Say the rank first, then the suit.',
    examples: [
      { label: 'Q means queen. ♠ means spades.', cards: ['Qs'], highlight: [0], note: 'Q is the rank. ♠ is the suit. Read these together as “queen of spades.”', annotations: { rank: 'Q = queen', suit: '♠ = spades' } },
    ],
  },
  {
    id: 'ranks',
    videoId: 'ranks',
    title: 'Reading Card Ranks',
    body: 'There are 13 ranks. From lowest to highest they run 2, 3, 4, 5, 6, 7, 8, 9, 10, jack, queen, king and ace. The ace is the highest rank. It has one second job: in one special hand it can also count as the lowest card, below the two. Course 1.2 shows you that hand.',
    examples: [
      { label: 'Say each number', cards: ['2c', '3d', '4s', '5h', '6c'], highlight: [] },
      { label: 'Continue up to ten', cards: ['7d', '8s', '9h', 'Tc'], highlight: [], note: 'The ten shows 10 on the card. When cards are written out, ten is written as T, so T♣ means the ten of clubs.' },
      { label: 'Read the letters', cards: ['Jd', 'Qs', 'Kh', 'Ac'], highlight: [], note: 'J = jack. Q = queen. K = king. A = ace. Each letter card ranks above every number card.' },
    ],
  },
  {
    id: 'suits',
    videoId: 'suits',
    title: 'The Four Suits',
    body: 'There are four suits, and each of the 13 ranks appears once in every suit: 13 ranks times 4 suits makes 52 cards. These four cards are all queens. The suit only tells you which queen you have. In Hold’em no suit ranks above another, so these four queens are equal.',
    examples: [
      { label: 'Spades, hearts, diamonds, clubs', cards: ['Qs', 'Qh', 'Qd', 'Qc'], highlight: [], note: 'Use the shapes to read ♠ as spades, ♥ as hearts, ♦ as diamonds and ♣ as clubs. Here each suit has its own color: spades black, hearts red, diamonds blue, clubs green. A traditional deck makes diamonds red and clubs black, so the shape is the sure way to read a suit. Watch for five cards of the same suit. Course 1.2 shows you how to recognize that hand.' },
    ],
  },
  {
    id: 'deal',
    videoId: 'deal',
    title: 'Your Cards And The Board',
    body: 'In Hold’em you get two private cards, called hole cards. The shared cards form the board. If play continues, the flop brings three board cards. The turn adds one and the river adds one. Only then are all five shared cards face up.',
    examples: [
      { label: 'Your two private cards', cards: ['Ac', '4d'], highlight: [0, 1] },
      { label: 'The flop reveals three shared cards', cards: ['Ah', 'Ks', 'Kd'], highlight: [0, 1, 2] },
      { label: 'The turn adds one shared card', cards: ['Ah', 'Ks', 'Kd', '7c'], highlight: [3] },
      { label: 'The river adds the last shared card', cards: ['Ah', 'Ks', 'Kd', '7c', '2s'], highlight: [4], note: 'The shared cards arrive three at once (the flop), then one (the turn), then one more (the river). You will follow this deal step by step later in this course.' },
    ],
  },
  {
    id: 'best-five',
    videoId: 'best-five',
    title: 'Build A Hand Of Exactly Five',
    body: 'By the river you can see seven cards. Your hand is the strongest five-card combination you can make. You may use one, both, or neither of your private cards. The other two cards simply do not count.',
    examples: [
      { label: 'Keep the ace from your hand', cards: ['Ac', '4d'], highlight: [0] },
      { label: 'Keep four shared cards', cards: ['Ah', 'Ks', 'Kd', '7c', '2s'], highlight: [0, 1, 2, 3] },
      { label: 'Your five-card hand', cards: ['Ac', 'Ah', 'Ks', 'Kd', '7c'], highlight: [0], note: 'Only the ace of clubs came from your hand. Two aces and two kings are the strongest cards here, and the seven is higher than the four or the two, so it fills the fifth spot. Your four and the shared two are left out.' },
    ],
  },
  {
    id: 'hand-ladder',
    videoId: 'pair',
    title: 'Hands Climb A Ladder',
    body: 'Not every five-card hand is equal. Poker hands are ranked on a ladder from weakest to strongest, and the hand higher on the ladder wins. Here is the first step up: a pair, which is two cards of the same rank. High card is the lowest hand on the ladder. One pair beats high card. Course 1.2 teaches the whole ladder, one step at a time.',
    examples: [
      { label: 'One pair of nines', cards: ['9s', '9h', 'Kd', '6c', '2h'], highlight: [0, 1], note: 'The nine of spades and the nine of hearts share a rank, so they make a pair. The king, six and two fill the other three spots in the five-card hand.' },
    ],
  },
];
