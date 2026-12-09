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
    body: 'There are 13 ranks. From lowest to highest they run 2, 3, 4, 5, 6, 7, 8, 9, 10, jack, queen, king and ace. The ace is the highest rank. Later you will see one hand where it can also count as the lowest.',
    examples: [
      { label: 'Say each number', cards: ['2c', '3d', '4s', '5h', '6c'], highlight: [] },
      { label: 'Continue up to ten', cards: ['7d', '8s', '9h', 'Tc'], highlight: [], note: 'The ten shows 10 on the card. When hands are written out, ten is often shortened to T, so T♣ means the ten of clubs.' },
      { label: 'Read the letters', cards: ['Jd', 'Qs', 'Kh', 'Ac'], highlight: [], note: 'J = jack. Q = queen. K = king. A = ace. Each letter card ranks above every number card.' },
    ],
  },
  {
    id: 'suits',
    videoId: 'suits',
    title: 'The Four Suits',
    body: 'There are four suits, and each of the 13 ranks appears once in every suit: 13 ranks times 4 suits makes 52 cards. These four cards are all queens. The suit only tells you which queen you have. In Hold’em no suit ranks above another, so these four queens are equal.',
    examples: [
      { label: 'Spades, hearts, diamonds, clubs', cards: ['Qs', 'Qh', 'Qd', 'Qc'], highlight: [], note: 'Use the shapes to read ♠ as spades, ♥ as hearts, ♦ as diamonds and ♣ as clubs. Suits matter in one way: five cards of the same suit make a hand called a flush, which you will meet below.' },
    ],
  },
  {
    id: 'deal',
    videoId: 'deal',
    title: 'Your Cards And The Board',
    body: 'Each player gets two private cards, called hole cards. Only you see yours. The dealer then turns up five shared cards in the middle of the table, called the board. Every player still in the hand may use the board.',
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
    body: 'By the river you can see seven cards. Your hand is the strongest five-card combination you can make. You may use one, both, or neither of your private cards.',
    examples: [
      { label: 'Keep the ace from your hand', cards: ['Ac', '4d'], highlight: [0] },
      { label: 'Keep four shared cards', cards: ['Ah', 'Ks', 'Kd', '7c', '2s'], highlight: [0, 1, 2, 3] },
      { label: 'Your five-card hand', cards: ['Ac', 'Ah', 'Ks', 'Kd', '7c'], highlight: [0], note: 'Only the ace of clubs came from your hand. Two aces and two kings make a hand called two pair. The seven is higher than the four or the two, so it fills the fifth spot.' },
    ],
  },
  {
    id: 'both-private-cards',
    videoId: 'best-five',
    title: 'Use Both Private Cards',
    body: 'This time both of your private cards fit into the best five. Follow the highlighted cards from your hand and the board into the last row.',
    examples: [
      { label: 'Keep both private cards', cards: ['7s', '7d'], highlight: [0, 1] },
      { label: 'Keep these three shared cards', cards: ['7h', 'Kc', 'Kh', '4d', '2s'], highlight: [0, 1, 2] },
      { label: 'Two private + three shared = five', cards: ['7s', '7d', '7h', 'Kc', 'Kh'], highlight: [0, 1], note: 'Both private sevens join the shared seven and the two kings. Three of one rank plus two of another is a full house, one of the strong hands you will meet below.' },
    ],
  },
  {
    id: 'play-the-board',
    videoId: 'best-five',
    title: 'Use All Five Shared Cards',
    body: 'Sometimes the five shared cards already make your best hand. Using the entire board is called playing the board.',
    examples: [
      { label: 'Your private cards', cards: ['2c', '3d'], highlight: [] },
      { label: 'Your five-card hand is on the board', cards: ['Tc', 'Jh', 'Qs', 'Kd', 'Ac'], highlight: [0, 1, 2, 3, 4], note: 'Ten, jack, queen, king, ace are five ranks in a row, a hand called a straight. Replacing any of them with your two or three would break that sequence.' },
    ],
  },
  {
    id: 'high-card',
    videoId: 'high-card',
    title: 'High Card',
    body: 'Now meet the hand names, from weakest to strongest. You do not need to memorize them today: course 1.2 practices every one. The weakest is high card. If your five cards hold no pair, no straight and no flush, name the hand for its highest card.',
    examples: [
      { label: 'Ace high', cards: ['As', 'Jd', '8c', '5h', '2d'], highlight: [0], note: 'The ace is the highest rank. All five cards still belong to your hand.' },
    ],
  },
  {
    id: 'pair',
    videoId: 'pair',
    title: 'One Pair',
    body: 'Find two cards of the same rank. They form a pair. In a one-pair hand, the other three cards each have a different rank. Any pair beats any high-card hand.',
    examples: [
      { label: 'One pair of nines', cards: ['9s', '9h', 'Kd', '6c', '2h'], highlight: [0, 1], note: 'The nine of spades and nine of hearts match by rank. The king, six and two fill the other spots.' },
    ],
  },
  {
    id: 'two-pair',
    videoId: 'two-pair',
    title: 'Two Pair',
    body: 'Look for two matching ranks, then two cards of another rank. That makes two different pairs, and one card remains to complete the five. Two pair beats one pair.',
    examples: [
      { label: 'Kings and fours', cards: ['Kc', 'Kd', '4s', '4h', '9c'], highlight: [0, 1, 2, 3], note: 'Two kings make one pair. Two fours make the other. The nine is the fifth card, often called the kicker.' },
    ],
  },
  {
    id: 'three-kind',
    videoId: 'three-kind',
    title: 'Making A Set',
    body: 'Three cards of the same rank make three of a kind, which beats two pair. In Hold’em, when you start with a private pair and find a third matching card on the board, players call it a set.',
    examples: [
      { label: 'Your private pair', cards: ['7c', '7d'], highlight: [0, 1] },
      { label: 'A third seven on the board', cards: ['7h', 'Ks', '2d', '9h', '3c'], highlight: [0] },
      { label: 'A set of sevens', cards: ['7c', '7d', '7h', 'Ks', '9h'], highlight: [0, 1, 2] },
    ],
  },
  {
    id: 'trips',
    videoId: 'three-kind',
    title: 'Making Trips',
    body: 'Here the pair is on the board. One private card matches it. Players call that trips. A set and trips are two ways to make the same hand category, three of a kind.',
    examples: [
      { label: 'One private seven', cards: ['7c', 'Ac'], highlight: [0] },
      { label: 'Two shared sevens', cards: ['7d', '7h', 'Ks', '9h', '3c'], highlight: [0, 1] },
      { label: 'Trip sevens', cards: ['7c', '7d', '7h', 'Ac', 'Ks'], highlight: [0, 1, 2] },
    ],
  },
  {
    id: 'straight',
    videoId: 'straight',
    title: 'A Straight',
    body: 'A straight uses five different ranks in order with no gaps, and it beats three of a kind. Lay the cards out from low to high to see the run. The suits can be mixed.',
    examples: [
      { label: 'Nine-high straight', cards: ['5c', '6d', '7s', '8h', '9c'], highlight: [0, 1, 2, 3, 4], note: 'Count from five through nine, one rank at a time. Name the straight for its top card, the nine.' },
    ],
  },
  {
    id: 'ace-in-a-straight',
    videoId: 'straight',
    title: 'Where An Ace Fits',
    body: 'An ace can sit at either end of a straight. At the low end it comes before the two. At the high end it comes after the king. A straight cannot wrap around the ace, so king, ace, two, three, four is not a straight.',
    examples: [
      { label: 'Five-high straight, also called a wheel', cards: ['Ac', '2d', '3s', '4h', '5c'], highlight: [0, 4], note: 'Count ace as one here. The five is the top of the straight.' },
      { label: 'Ace-high straight', cards: ['Tc', 'Jh', 'Qs', 'Kd', 'Ac'], highlight: [0, 4], note: 'Ten, jack, queen, king, ace. Here the ace is the top card.' },
    ],
  },
  {
    id: 'flush',
    videoId: 'flush',
    title: 'A Flush',
    body: 'Find five cards with the same suit symbol. They make a flush, which beats a straight. Hearts and diamonds are both red, so match the shape on each card, not the color.',
    examples: [
      { label: 'Five hearts make an ace-high flush', cards: ['Ah', 'Jh', '8h', '4h', '2h'], highlight: [0, 1, 2, 3, 4], note: 'All five show ♥. Their ranks can have gaps.' },
    ],
  },
  {
    id: 'full-house',
    videoId: 'full-house',
    title: 'A Full House',
    body: 'Use three cards of one rank and two cards of a different rank to make a full house, which beats a flush. Say the rank of the three first, then the rank of the pair.',
    examples: [
      { label: 'Queens full of fives', cards: ['Qc', 'Qd', 'Qs', '5h', '5c'], highlight: [0, 1, 2], note: 'The three queens and the two fives use all five spots.' },
    ],
  },
  {
    id: 'quads',
    videoId: 'quads',
    title: 'Four Of A Kind',
    body: 'Four cards of one rank make four of a kind, also called quads. It beats a full house. The fifth card completes the hand.',
    examples: [
      { label: 'Four eights and a king', cards: ['8s', '8h', '8d', '8c', 'Kh'], highlight: [0, 1, 2, 3], note: 'Every eight in the deck is here. The king is the kicker.' },
    ],
  },
  {
    id: 'straight-flush',
    videoId: 'straight-flush',
    title: 'A Straight Flush',
    body: 'A straight flush is a straight and a flush in the same five cards: the ranks run in order and the suits all match. It beats four of a kind.',
    examples: [
      { label: 'Nine-high straight flush', cards: ['5s', '6s', '7s', '8s', '9s'], highlight: [0, 1, 2, 3, 4], note: 'Five through nine are in order, and all five are spades.' },
    ],
  },
  {
    id: 'royal-flush',
    videoId: 'straight-flush',
    title: 'A Royal Flush',
    body: 'Ten, jack, queen, king and ace of one suit form a royal flush. It is the highest straight flush and the best hand in Hold’em. That completes the ladder, from high card at the bottom to the royal flush at the top.',
    examples: [
      { label: 'A royal flush in hearts', cards: ['Th', 'Jh', 'Qh', 'Kh', 'Ah'], highlight: [0, 1, 2, 3, 4], note: 'Trace the ranks from ten to ace, then check that all five have a heart.' },
    ],
  },
];
