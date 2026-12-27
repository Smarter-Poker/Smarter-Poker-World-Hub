const colorways = [
  ['Black', 'White'],
  ['Black', 'White & Royal'],
  ['Black', 'Red'],
  ['Black', 'Gunmetal'],
  ['White', 'White'],
  ['White', 'Royal'],
  ['Red', 'Red'],
  ['Navy', 'White & Royal'],
  ['Sand', 'Black'],
  ['Forest Green', 'White'],
];

export const signatureApparel = ['Hoodie', 'Tee'].flatMap((style) =>
  colorways.map(([fabric, thread]) => {
    const key = ['signature', style, fabric, thread].join('-').toLowerCase().replace(/[^a-z]+/g, '-');
    return {
      key,
      name: `Signature ${style} · ${fabric} / ${thread}`,
      category: 'apparel',
      image: `/images/merch/neural-steel/mockups/${key}.webp`,
      description: `${fabric} unisex ${style.toLowerCase()} with Smarter.Poker embroidered in ${thread === 'Gunmetal' ? 'Printful 1718 Grey (lighter than the gunmetal rendering)' : thread.toLowerCase()} across the chest. The wordmark measures approximately 9.9 inches wide on every size. Artwork shown is a concept rendering.`,
      preview: true,
      launchUsd: style === 'Hoodie' ? 79 : 39,
    };
  })
);
