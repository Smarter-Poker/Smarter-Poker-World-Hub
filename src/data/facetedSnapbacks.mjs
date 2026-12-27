// Editorial artwork only. A live catalog row with the same key replaces its preview.
const colorways = [
  ['Black', 'Sapphire', 'white and blue'],
  ['Natural/Black', 'Onyx', 'black'],
  ['Black', 'Silver'],
  ['Black', 'Gold'],
  ['White', 'Sapphire'],
  ['Natural/Red', 'Ruby'],
  ['Natural/Navy', 'Gold'],
  ['Black', 'Emerald'],
  ['Black', 'Ruby'],
  ['Natural/Navy', 'Sapphire'],
  ['Natural/Green', 'Emerald'],
  ['Natural/Royal', 'Sapphire'],
  ['White', 'Onyx'],
];

export const facetedSnapbacks = colorways.map(([cap, spade, lettering = 'white']) => {
  const key = `spade-${cap.replace('/', '-')}-${spade}`.toLowerCase();
  const [crown, brim = crown] = cap.toLowerCase().split('/');
  return {
    key,
    name: `${spade} Spade Snapback · ${cap}`,
    category: 'headwear',
    image: `/images/merch/neural-steel/mockups/${key}.webp`,
    description: `A ${crown} crown with a curved ${brim} brim. The faceted ${spade.toLowerCase()} spade repeats above the snap closure. Smarter.Poker sits low on the left in ${lettering} embroidery.`,
    preview: true,
    launchUsd: 49,
  };
});
