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

const rightSleeve = ' One-line Smarter.Poker embroidery low on the wearer’s right sleeve.';

const printfulViews = (key) => ({
  image: `/images/merch/printful/${key}-front.webp`,
  rightSleeveImage: `/images/merch/printful/${key}-right.webp`,
});

const proofNote = ' Printful mockups. Thread colors and placement may vary.';

export const signatureApparel = ['Hoodie', 'Tee'].flatMap((style) =>
  colorways.map(([fabric, thread]) => {
    const key = ['signature', style, fabric, thread].join('-').toLowerCase().replace(/[^a-z]+/g, '-');
    return {
      key,
      name: `Signature ${style} · ${fabric} / ${thread}`,
      category: 'apparel',
      ...(style === 'Tee' ? printfulViews(key) : { image: `/images/merch/neural-steel/mockups/${key}.webp` }),
      description: `${fabric} unisex ${style.toLowerCase()} with Smarter.Poker embroidered in ${thread === 'Gunmetal' ? (style === 'Tee' ? 'Printful 1718 Grey' : 'Printful 1718 Grey (lighter than the gunmetal rendering)') : thread.toLowerCase()} across the chest. The wordmark measures approximately 9.9 inches wide on every size.${style === 'Tee' ? rightSleeve + proofNote : ' Artwork shown is a concept rendering.'}`,
      preview: true,
      launchUsd: style === 'Hoodie' ? 79 : 39,
    };
  })
);

export const premiumPolos = [
  ['Sapphire Black', 'Black', 'blue', 'white and blue'],
  ['Onyx White', 'White', 'black and grey', 'black'],
  ['Platinum Navy', 'Navy', 'silver-tone', 'white and grey'],
].map(([finish, fabric, spade, lettering]) => {
  const key = 'polo-' + finish.toLowerCase().replace(' ', '-');
  return {
    key,
    name: 'Smarter.Poker Premium Polo · ' + finish,
    category: 'apparel',
    ...printfulViews(key),
    description: `${fabric} polo with a ${spade} faceted spade above Smarter.Poker in ${lettering} on one line. Left chest embroidery on the Port Authority K500.${rightSleeve}${proofNote}`,
    preview: true,
    launchUsd: 59,
  };
});

export const longSleeveTees = [
  ['01', 'Carbon Grey', 'Wordmark'],
  ['02', 'Harbor Blue', 'Wordmark'],
  ['03', 'Black', 'Wordmark'],
  ['04', 'Carbon Grey', 'Silver King'],
  ['05', 'Harbor Blue', 'Silver King'],
  ['06', 'Black', 'Silver King'],
].map(([id, fabric, design]) => {
  const key = 'long-sleeve-' + id;
  const graphic = design === 'Silver King' ? 'Silver King crest' : 'one-line Smarter.Poker wordmark';
  return {
    key,
    name: `Smarter.Poker Long Sleeve Tee · ${fabric} ${design}`,
    category: 'apparel',
    ...printfulViews(key),
    description: `${fabric} heavyweight tee with a ${graphic} on the front. A single line of Smarter.Poker lettering sits on the wearer’s right forearm, about 8 inches above the cuff. Both designs use DTFlex printing on a Cotton Heritage MC1186. Sizes S–3XL. Printful mockups. Placement may vary.`,
    preview: true,
    launchUsd: 49,
  };
});
