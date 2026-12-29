import { spadeDeskMats } from './spadeDeskMats.mjs';
import { spadeTumblers } from './spadeTumblers.mjs';
import { signatureApparel, premiumPolos, longSleeveTees } from './signatureApparel.mjs';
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

export const cuffedBeanies = [
  ['Sapphire Black', 'Black knit with a blue faceted spade and white and blue lettering.'],
  ['Platinum Navy', 'Navy knit with a faceted spade in white, grey and black and a white and grey wordmark.'],
  ['Signature Charcoal', 'Dark grey knit with the white and blue wordmark low on the cuff.'],
].map(([finish, detail]) => {
  const key = 'beanie-' + finish.toLowerCase().replace(' ', '-');
  return {
    key,
    name: 'Smarter.Poker Cuffed Beanie · ' + finish,
    category: 'headwear',
    image: '/images/merch/neural-steel/mockups/' + key + '.webp',
    description: detail + ' Smarter.Poker embroidered on one line across the front cuff. Yupoong 1501KC, one size. Illustrated preview. Thread colors and placement may vary.',
    preview: true,
    launchUsd: 35,
  };
});

const fullZipHoodies = [
  ['Sapphire Black', 'Black', 'blue', 'white and blue'],
  ['Platinum Navy', 'Navy', 'silver-tone', 'white and grey'],
  ['Sapphire Sandshell', 'Sandshell', 'blue', 'black and blue'],
].map(([finish, fabric, spade, lettering]) => {
  const key = 'zip-' + finish.toLowerCase().replace(' ', '-');
  return {
    key,
    name: 'Smarter.Poker Full-Zip Hoodie · ' + finish,
    category: 'apparel',
    image: '/images/merch/neural-steel/mockups/' + key + '.webp',
    description: `${fabric} full-zip hoodie with a ${spade} faceted spade above Smarter.Poker in ${lettering} on one line. Left chest embroidery on the Lane Seven LS14003. Illustrated preview. Thread colors and placement may vary.`,
    preview: true,
    launchUsd: 79,
  };
});

const premiumCrewnecks = [
  ['Smoke', 'Sapphire', 'blue', 'white and blue'],
  ['Sandshell', 'Onyx', 'black and grey', 'black'],
  ['Cardinal', 'Platinum', 'silver-tone', 'white and grey'],
].map(([fabric, finish, spade, lettering]) => {
  const key = `crew-${fabric}-${finish}`.toLowerCase();
  return {
    key,
    name: `Smarter.Poker Premium Crewneck · ${fabric} ${finish}`,
    category: 'apparel',
    image: `/images/merch/printful/${key}-front.webp`,
    description: `${fabric} crewneck with a ${spade} faceted spade above Smarter.Poker in ${lettering} on one line. Left chest embroidery on the Lane Seven LS14004. Printful mockup. Thread colors and placement may vary.`,
    preview: true,
    launchUsd: 69,
  };
});

const travelFinishes = [
  ['01', 'Steel Grey', 'Wordmark'],
  ['02', 'Midnight Navy', 'Wordmark'],
  ['03', 'Black', 'Wordmark'],
  ['04', 'Steel Grey', 'Silver King'],
  ['05', 'Midnight Navy', 'Silver King'],
  ['06', 'Black', 'Silver King'],
];

const laptopSleeves = travelFinishes.map(([id, color, design]) => {
  const key = 'laptop-' + id;
  const motif = design === 'Wordmark' ? 'one-line Smarter.Poker wordmark' : 'Silver King crest';
  return {
    key,
    name: `Smarter.Poker Laptop Sleeve · ${color} ${design}`,
    category: 'accessories',
    image: `/images/merch/printful/${key}-front.webp`,
    description: `${color} neoprene sleeve with the ${motif} printed on the front and a black back. Choose 13″ or 15″. Both sizes have a soft faux fur lining and a padded zipper with two sliders. Printful mockup. Printed colors and placement may vary.`,
    preview: true,
    launchUsd: 49,
  };
});

const duffelBags = travelFinishes.map(([id, color, design]) => {
  const key = 'duffel-' + id;
  const motif = design === 'Wordmark' ? 'one-line Smarter.Poker wordmark' : 'Silver King crest';
  return {
    key,
    name: `Smarter.Poker Duffel Bag · ${color} ${design}`,
    category: 'accessories',
    image: `/images/merch/printful/${key}-front.webp`,
    description: `${color} duffel with the ${motif} printed between the handles. The bag measures 22 × 11.5 × 11.5 inches and has a removable padded shoulder strap, an interior zip pocket and a mesh side pocket. Printful mockup. Printed colors and placement may vary.`,
    preview: true,
    launchUsd: 119,
  };
});

const hustleBackpacks = [
  ['Black', 'Sapphire', 'blue', 'white and blue'],
  ['Castlerock', 'Onyx', 'black and white', 'black'],
  ['Midnight Navy', 'Platinum', 'silver-tone', 'white and grey'],
].map(([fabric, finish, spade, lettering]) => {
  const key = `backpack-${fabric}-${finish}`.toLowerCase().replace(' ', '-');
  return {
    key,
    name: `Smarter.Poker Hustle Backpack · ${fabric} ${finish}`,
    category: 'accessories',
    image: `/images/merch/printful/${key}-front.webp`,
    description: `${fabric} Under Armour Team Hustle Backpack 6.0 with a ${spade} faceted spade above Smarter.Poker in ${lettering} on one line. Front embroidery. The 27.4 L bag has a soft-lined pocket for a 16-inch laptop. Printful mockup. Thread colors and placement may vary.`,
    preview: true,
    launchUsd: 99,
  };
});

const warmupHoodies = [
  ['01', 'Black Silver', 'King'],
  ['02', 'Graphite Royal', 'King'],
  ['03', 'Black Sapphire', 'Spade'],
  ['04', 'White Onyx', 'Spade'],
  ['05', 'Navy Platinum', 'Spade'],
  ['06', 'Smoke Sapphire', 'Spade'],
  ['07', 'Sand Onyx', 'Spade'],
  ['08', 'Cardinal Platinum', 'Spade'],
].map(([id, color, motif]) => {
  const key = 'warmup-' + id;
  return {
    key,
    name: `Smarter.Poker Warmup · ${color} ${motif}`,
    category: 'apparel',
    image: `/images/merch/printful/${key}-front.webp`,
    description: `${color} warmup hoodie with a ${motif.toLowerCase()} on the chest and Smarter.Poker printed on one line low on the wearer’s right sleeve. The panels are sublimation printed, then cut and sewn. Made from 100% moisture-wicking polyester with UPF 50+ protection. White inside the hood. US sizes XS–4XL. Printful mockup. Placement may vary.`,
    preview: true,
    launchUsd: 79,
  };
});

const quarterZips = [
  ['01', 'Iron Grey Silver King'],
  ['02', 'True Royal King'],
  ['03', 'Black Silver King'],
].map(([id, finish]) => {
  const key = 'quarter-zip-' + id;
  return {
    key,
    name: 'Smarter.Poker Quarter-Zip · ' + finish,
    category: 'apparel',
    image: `/images/merch/printful/${key}-front.webp`,
    backImage: `/images/merch/printful/${key}-back.webp`,
    description: 'A spade and one-line Smarter.Poker wordmark on the front, with a full king graphic on the back. Direct-to-film (DTF) printing on the Sport-Tek ST357 in moisture-wicking polyester. Sizes XS–4XL. Printful mockups. Placement may vary.',
    preview: true,
    launchUsd: 69,
  };
});

const fleeceJoggers = [
  ['01', 'Black Heather', 'Sapphire'],
  ['02', 'J. Navy', 'Platinum'],
  ['03', 'Black', 'Sapphire'],
].map(([id, fabric, finish]) => {
  const key = 'jogger-' + id;
  return {
    key,
    name: `Smarter.Poker Joggers · ${fabric} ${finish}`,
    category: 'apparel',
    image: `/images/merch/printful/${key}-left.webp`,
    description: `${fabric} joggers with a vertical Smarter.Poker wordmark printed on the wearer’s left leg only. The right leg is blank. Direct-to-garment (DTG) print on Jerzees 975MPR tapered fleece with side pockets and ribbed cuffs. 60% cotton, 40% polyester. Sizes S–2XL. Printful mockup. Placement may vary.`,
    preview: true,
    launchUsd: 59,
  };
});

const fleeceShorts = [
  ['01', 'Heather Grey Sapphire', 'black and blue'],
  ['02', 'White Onyx', 'black'],
  ['03', 'Black Sapphire', 'white and blue'],
].map(([id, finish, thread]) => {
  const key = 'shorts-' + id;
  return {
    key,
    name: 'Smarter.Poker Fleece Shorts · ' + finish,
    category: 'apparel',
    image: `/images/merch/printful/${key}-left.webp`,
    description: `A small, horizontal Smarter.Poker wordmark embroidered in ${thread} on one line at the wearer’s left hem. Independent Trading Co. IND20SRT men’s fleece shorts with a relaxed fit, a drawcord waist and three pockets. Sizes S–2XL. Printful mockup. Thread colors and placement may vary.`,
    preview: true,
    launchUsd: 55,
  };
});

const kingShorts = [
  ['04', 'Heather Grey'],
  ['05', 'White'],
  ['06', 'Black'],
].map(([id, fabric]) => {
  const key = 'shorts-' + id;
  return {
    key,
    name: `Smarter.Poker Fleece Shorts · ${fabric} Silver King`,
    category: 'apparel',
    image: `/images/merch/printful/${key}-front.webp`,
    description: `${fabric} fleece shorts with the Silver King crest printed on the front of the wearer’s left leg. Independent Trading Co. IND20SRT men’s shorts with a relaxed fit, a drawcord waist and three pockets. Sizes S–2XL. Printful mockup. Placement may vary.`,
    preview: true,
    launchUsd: 55,
  };
});

const windbreakers = [
  ['04', 'Graphite Silver King', null],
  ['05', 'Navy Silver King', null],
  ['06', 'Black Silver King', null],
  ['01', 'Graphite Onyx', 'black'],
  ['02', 'Navy Platinum', 'white and grey'],
  ['03', 'Black Sapphire', 'white and blue'],
].map(([id, finish, thread]) => {
  const key = 'windbreaker-' + id;
  const detail = thread
    ? `Smarter.Poker embroidered in ${thread} on one line on the wearer’s left chest.`
    : 'A simplified Silver King crest on the wearer’s left chest, 3.76 × 4 inches in flat, unlimited-color embroidery.';
  return {
    key,
    name: 'Smarter.Poker Windbreaker · ' + finish,
    category: 'apparel',
    image: `/images/merch/printful/${key}-front.webp`,
    description: `${detail} The Champion CO200 is a wind- and rain-resistant hooded pullover that packs into its own zippered pocket. Sizes S–2XL. Printful mockup. Thread colors and placement may vary.`,
    preview: true,
    launchUsd: 89,
  };
});

// Use the same image and label in the tile, preview dialog and product viewer.
export function alternateMerchPhoto(item) {
  if (item?.backImage) return { image: item.backImage, label: 'Back' };
  if (item?.rightSleeveImage) return { image: item.rightSleeveImage, label: 'Right Sleeve' };
  return null;
}

// Each graphic is a separate approved listing. The 5082 side profile shows only the shared sleeve. The 3001 angle also shows the front print.
const graphicApparel = [
  ['tee', 'K01', 'Original Steel', 'Faded Black'],
  ['tee', 'K02', 'Old Gold', 'White'],
  ['tee', 'K03', 'Sapphire Crown', 'Navy'],
  ['tee', 'K04', 'Royal Ace', 'Cardinal'],
  ['tee', 'K05', 'Crowned in Gold', 'Faded Black'],
  ['tee', 'K06', 'Breakthrough', 'Athletic Heather'],
  ['tee', 'K07', 'Liquid Chrome', 'True Royal'],
  ['tee', 'K08', 'Pocket Kings', 'Faded Black'],
  ['tee', 'F21', 'Past Tense', 'Faded Black'],
  ['tee', 'F22', 'Called', 'True Royal'],
  ['tee', 'F23', 'Almost Folded', 'Athletic Heather'],
  ['tee', 'F24', 'The Math', 'Forest'],
  ['tee', 'F25', 'Low Bankroll', 'Asphalt'],
  ['tee', 'F26', 'No Refunds', 'Natural'],
  ['tee', 'F27', 'Reading Tells', 'Team Purple'],
  ['tee', 'F28', 'Panic', 'Faded Black'],
  ['tee', 'E21', 'Heartbreaker', 'Faded Black'],
  ['tee', 'E22', 'Race Condition', 'White'],
  ['tee', 'E23', 'Deck Storm', 'Faded Black'],
  ['tee', 'E24', 'Unzipped', 'Natural'],
  ['tee', 'E25', 'Heart Read', 'Faded Black'],
  ['tee', 'E26', 'King Break', 'Forest'],
  ['tee', 'E27', 'Re-Raise', 'Red'],
  ['tee', 'E28', 'Vegas After Dark', 'Faded Black'],
  ['tee', 'A01', 'Folded the Winner', 'Faded Black'],
  ['tee', 'A02', 'My Range', 'True Royal'],
  ['tee', 'A03', 'The Plan', 'Athletic Heather'],
  ['tee', 'A04', 'One Pair Receipt', 'Natural'],
  ['tee', 'A05', 'Pot Odds', 'Military Green'],
  ['tee', 'A06', 'I Know', 'Faded Black'],
  ['tee', 'A07', 'Liquid Heart', 'Faded Black'],
  ['tee', 'A08', 'Flight Risk', 'White'],
  ['tee', 'A09', 'The Wave', 'Faded Black'],
  ['tee', 'A10', 'Torn Open', 'Natural'],
  ['tee', 'A11', 'Knight Cut', 'Forest'],
  ['tee', 'A12', 'The Read', 'Faded Black'],
  ['tee', 'A13', 'Chrome All In', 'True Royal'],
  ['tee', 'E09', 'Burn Card', 'Faded Black'],
  ['pullover', 'K01', 'Original Steel', 'Black'],
  ['pullover', 'A07', 'Liquid Heart', 'Black'],
  ['full-zip', 'K03', 'Sapphire Crown', 'Navy'],
  ['full-zip', 'K08', 'Pocket Kings', 'Navy'],
].map(([style, code, design, color]) => {
  const key = 'graphic-' + style + '-' + code.toLowerCase();
  const base = '/images/merch/printful/';
  const brand = code.startsWith('K') ? 'KINGS CLUB' : 'Smarter.Poker';
  const item = {
    key,
    category: 'apparel',
    image: base + key + '-front.webp',
    preview: true,
    launchUsd: style === 'tee' ? 39 : 79,
  };
  if (style === 'tee') {
    const faded = color === 'Faded Black';
    const blank = faded ? 'AS Colour 5082 oversized tee, XS–3XL' : 'Bella + Canvas 3001 tee, S–2XL';
    const sleeve = faded ? 'faded-black' : code.toLowerCase();
    return {
      ...item,
      name: brand + ' ' + design + ' Tee',
      rightSleeveImage: base + 'graphic-tee-' + sleeve + '-right.webp',
      description: color + ' ' + blank + '. ' + design + ' printed on the front with Smarter.Poker on one line low on the wearer’s right sleeve. Printful mockups. Placement may vary.',
    };
  }
  if (style === 'full-zip') {
    return {
      ...item,
      name: brand + ' ' + design + ' Full Zip',
      backImage: base + key + '-back.webp',
      description: 'Navy Lane Seven LS14003 full zip, S–3XL. Smarter.Poker on the chest and ' + design + ' on the back. Printful mockups. Placement may vary.',
    };
  }
  return {
    ...item,
    name: brand + ' ' + design + ' Pullover',
    description: 'Black Cotton Heritage M2580 pullover hoodie, XS–4XL. ' + design + ' printed on the front above the pocket. Printful mockup. Placement may vary.',
  };
});

// Discovery and the reviewed-art resolver must agree as each listing goes live.
export const signatureMerch = [
  ...graphicApparel, ...laptopSleeves, ...duffelBags, ...longSleeveTees, ...windbreakers, ...kingShorts, ...fleeceShorts, ...fleeceJoggers, ...quarterZips,
  ...warmupHoodies, ...hustleBackpacks, ...premiumCrewnecks, ...premiumPolos, ...fullZipHoodies,
  ...cuffedBeanies, ...spadeDecks, ...spadeDeskMats, ...spadeTumblers, ...signatureApparel, ...facetedSnapbacks,
];

// Publication requires both design approval here and an active catalog row.
// Historical orders resolve independently so retiring a design never erases a receipt.
const approvedDesigns = new Map(signatureMerch.map((item) => [item.key, item]));
export const isApprovedMerch = (id) => approvedDesigns.has(id);
export const approvedMerchById = (id) => approvedDesigns.get(id);

export const isApprovedMerchLine = (item) =>
  item?.type !== 'diamonds' && item?.type !== 'vip' &&
  isApprovedMerch(item?.catalogId || String(item?.id || '').split('::')[0]);

export const isVisibleCartLine = (item) =>
  item?.type === 'diamonds' || item?.type === 'vip' || isApprovedMerchLine(item);

export const visibleCartCount = (state) =>
  state.items.reduce((count, item) =>
    isVisibleCartLine(item) ? count + (Number(item.quantity) || 1) : count, 0);
