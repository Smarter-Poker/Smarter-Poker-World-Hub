const finishes = [
  ['Sapphire Black', 'A faceted blue spade on the left and Smarter.Poker in the lower right corner.'],
  ['Platinum Edition', 'A silver spade and white Smarter.Poker wordmark framed by fine blue curves on navy.'],
  ['Midnight Stealth', 'A tonal graphite spade behind the white and blue Smarter.Poker wordmark.'],
];

export const spadeDeskMats = finishes.map(([finish, detail]) => {
  const key = 'desk-mat-' + finish.toLowerCase().replace(' ', '-');
  return {
    key,
    name: finish + ' Desk Mat · 32 × 16 in',
    category: 'accessories',
    image: `/images/merch/neural-steel/mockups/${key}.webp`,
    description: detail + ' Smooth polyester surface, hemmed edges and a nonslip rubber base. Print placement may vary by half an inch. Dark colors may lighten along the stitching.',
    preview: true,
    launchUsd: 25,
  };
});
