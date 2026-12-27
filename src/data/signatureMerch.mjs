import { spadeDeskMats } from './spadeDeskMats.mjs';
import { spadeTumblers } from './spadeTumblers.mjs';
import { signatureApparel } from './signatureApparel.mjs';
import { facetedSnapbacks } from './facetedSnapbacks.mjs';

export const spadeDecks = ['Sapphire', 'Platinum', 'Onyx'].flatMap((finish) => [false, true].map((wordmark) => {
  const key = 'poker-deck-' + finish.toLowerCase() + (wordmark ? '-wordmark' : '');
  return {
    key,
    name: finish + (wordmark ? ' Smarter.Poker' : ' Two-Way') + ' Spade Poker Playing Cards',
    category: 'tabletop',
    image: '/images/merch/neural-steel/mockups/' + key + '.webp',
    description: (wordmark
      ? 'A single Smarter.Poker wordmark between two faceted spades. The lettering makes this back directional. '
      : 'Two faceted spades meet on a reversible back. ') +
      '52 cards and two jokers on smooth 305 gsm cardstock, 2.5 × 3.5 inches. Digitally printed with shaded ink effects.',
    preview: true,
    launchUsd: 25,
  };
}));

// Discovery and the reviewed-art resolver must agree as each listing goes live.
export const signatureMerch = [
  ...spadeDecks, ...spadeDeskMats, ...spadeTumblers, ...signatureApparel, ...facetedSnapbacks,
];
