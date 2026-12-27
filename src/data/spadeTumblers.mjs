const finishes = [
  ['Sapphire Black', 'A sapphire blue faceted spade above the white and blue Smarter.Poker wordmark on black.'],
  ['Arctic Silver', 'A silver and graphite spade in shaded ink above a black Smarter.Poker wordmark on white.'],
  ['Midnight Stealth', 'A charcoal spade behind the white and blue Smarter.Poker wordmark on black.'],
];

export const spadeTumblers = finishes.map(([finish, detail]) => {
  const key = 'tumbler-' + finish.toLowerCase().replace(' ', '-');
  return {
    key,
    name: finish + ' Tumbler · 20 oz',
    category: 'lifestyle',
    image: `/images/merch/neural-steel/mockups/${key}.webp`,
    description: detail + ' UV printed on straight-sided stainless steel. Includes a lid and metal straw. Hand wash only. Concept image shown. Shape and colors may vary.',
    preview: true,
    launchUsd: 29,
  };
});
