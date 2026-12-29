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
  ['tee', 'R01', 'Original Steel', 'Faded Black'],
  ['tee', 'R02', 'Black Ice', 'Faded Black'],
  ['tee', 'R03', 'Sapphire Crown', 'Faded Black'],
  ['tee', 'R04', 'Royal Edge', 'Faded Black'],
  ['tee', 'R05', 'Crowned in Steel', 'Faded Black'],
  ['tee', 'R06', 'Breakthrough', 'Faded Black'],
  ['tee', 'R07', 'Liquid Chrome', 'Faded Black'],
  ['tee', 'R08', 'Twin Kings', 'Faded Black'],
  ['tee', 'R09', 'Sapphire Vault', 'Faded Black'],
  ['tee', 'R10', 'Queen of Ice', 'Faded Black'],
  ['tee', 'R11', 'Black Knight', 'Faded Black'],
  ['tee', 'R12', 'Court Jester', 'Faded Black'],
  ['tee', 'R13', 'Twin Lions', 'Faded Black'],
  ['tee', 'R14', 'Dragon’s Hoard', 'Faded Black'],
  ['tee', 'R15', 'King of the North', 'Faded Black'],
  ['tee', 'R16', 'Phoenix Rising', 'Faded Black'],
  ['tee', 'R17', 'Midnight Outlaw', 'Faded Black'],
  ['tee', 'R18', 'The Oracle', 'Faded Black'],
  ['tee', 'R19', 'Samurai King', 'Faded Black'],
  ['tee', 'R20', 'Moonlit Royal', 'Faded Black'],
  ['tee', 'R21', 'Vamos!', 'Faded Black'],
  ['tee', 'R22', 'Not Like That!', 'Faded Black'],
  ['tee', 'R23', 'Casino Royale', 'Faded Black'],
  ['tee', 'Q01', 'Midnight Empress', 'Faded Black'],
  ['tee', 'Q02', 'Frost Sovereign', 'Faded Black'],
  ['tee', 'Q03', 'Moonlit Empress', 'Faded Black'],
  ['tee', 'Q04', 'Velvet Queen', 'Faded Black'],
  ['tee', 'Q05', 'Celestial Queen', 'Faded Black'],
  ['tee', 'Q06', 'Glacier Rose', 'Faded Black'],
  ['tee', 'Q07', 'Ocean Regent', 'Faded Black'],
  ['tee', 'Q08', 'Aurora', 'Faded Black'],
  ['tee', 'Q09', 'Duchess of Night', 'Faded Black'],
  ['tee', 'Q10', 'Valkyrie', 'Faded Black'],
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
  ['pullover', 'R01', 'Original Steel', 'Black'],
  ['pullover', 'R02', 'Black Ice', 'Black'],
  ['pullover', 'R03', 'Sapphire Crown', 'Black'],
  ['pullover', 'R04', 'Royal Edge', 'Black'],
  ['pullover', 'R05', 'Crowned in Steel', 'Black'],
  ['pullover', 'R06', 'Breakthrough', 'Black'],
  ['pullover', 'R07', 'Liquid Chrome', 'Black'],
  ['pullover', 'R08', 'Twin Kings', 'Black'],
  ['pullover', 'R09', 'Sapphire Vault', 'Black'],
  ['pullover', 'R10', 'Queen of Ice', 'Black'],
  ['pullover', 'R11', 'Black Knight', 'Black'],
  ['pullover', 'R12', 'Court Jester', 'Black'],
  ['pullover', 'R13', 'Twin Lions', 'Black'],
  ['pullover', 'R14', 'Dragon’s Hoard', 'Black'],
  ['pullover', 'R15', 'King of the North', 'Black'],
  ['pullover', 'R16', 'Phoenix Rising', 'Black'],
  ['pullover', 'R17', 'Midnight Outlaw', 'Black'],
  ['pullover', 'R18', 'The Oracle', 'Black'],
  ['pullover', 'R19', 'Samurai King', 'Black'],
  ['pullover', 'R20', 'Moonlit Royal', 'Black'],
  ['pullover', 'R21', 'Vamos!', 'Black'],
  ['pullover', 'R22', 'Not Like That!', 'Black'],
  ['pullover', 'R23', 'Casino Royale', 'Black'],
  ['pullover', 'K01', 'Original Steel', 'Black'],
  ['pullover', 'A07', 'Liquid Heart', 'Black'],
  ['full-zip', 'R01', 'Original Steel', 'Navy'],
  ['full-zip', 'R02', 'Black Ice', 'Navy'],
  ['full-zip', 'R03', 'Sapphire Crown', 'Navy'],
  ['full-zip', 'R04', 'Royal Edge', 'Navy'],
  ['full-zip', 'R05', 'Crowned in Steel', 'Navy'],
  ['full-zip', 'R06', 'Breakthrough', 'Navy'],
  ['full-zip', 'R07', 'Liquid Chrome', 'Navy'],
  ['full-zip', 'R08', 'Twin Kings', 'Navy'],
  ['full-zip', 'R09', 'Sapphire Vault', 'Navy'],
  ['full-zip', 'R10', 'Queen of Ice', 'Navy'],
  ['full-zip', 'R11', 'Black Knight', 'Navy'],
  ['full-zip', 'R12', 'Court Jester', 'Navy'],
  ['full-zip', 'R13', 'Twin Lions', 'Navy'],
  ['full-zip', 'R14', 'Dragon’s Hoard', 'Navy'],
  ['full-zip', 'R15', 'King of the North', 'Navy'],
  ['full-zip', 'R16', 'Phoenix Rising', 'Navy'],
  ['full-zip', 'R17', 'Midnight Outlaw', 'Navy'],
  ['full-zip', 'R18', 'The Oracle', 'Navy'],
  ['full-zip', 'R19', 'Samurai King', 'Navy'],
  ['full-zip', 'R20', 'Moonlit Royal', 'Navy'],
  ['full-zip', 'R21', 'Vamos!', 'Navy'],
  ['full-zip', 'R22', 'Not Like That!', 'Navy'],
  ['full-zip', 'R23', 'Casino Royale', 'Navy'],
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
    const blank = code.startsWith('R')
      ? 'AS Colour 5082 oversized tee. Faded Black, Bone, Eucalyptus and Khaki in XS–3XL. Faded Coal, Grey, Indigo and White in S–3XL. Dry Fit A4 N3142 in all ten colors, S–4XL'
      : faded ? 'AS Colour 5082 oversized tee, XS–3XL' : 'Bella + Canvas 3001 tee, S–2XL';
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
      ...(code.startsWith('R') && { image: base + 'graphic-full-zip-navy-front.webp' }),
      backImage: base + key + '-back.webp',
      description: 'Navy Lane Seven LS14003 full zip, S–3XL. Smarter.Poker on the chest and ' + design + ' on the back. Printful mockups. Placement may vary.',
    };
  }
  return {
    ...item,
    name: brand + ' ' + design + ' Pullover',
    description: 'Black Cotton Heritage M2580 pullover hoodie, XS–4XL. ' + design + ' scaled to fill the 12-inch print area in width or height above the pocket without cropping. Printful mockup. Placement may vary.',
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
export const teeArt = {
  "a01": 0,
  "a02": 1,
  "a03": 2,
  "a04": 3,
  "a05": 4,
  "a06": 5,
  "a07": 6,
  "a08": 7,
  "a09": 8,
  "a10": 9,
  "a11": 10,
  "a12": 11,
  "a13": 12,
  "e09": 13,
  "e21": 14,
  "e22": 15,
  "e23": 16,
  "e24": 17,
  "e25": 18,
  "e26": 19,
  "e27": 20,
  "e28": 21,
  "f21": 22,
  "f22": 23,
  "f23": 24,
  "f24": 25,
  "f25": 26,
  "f26": 27,
  "f27": 28,
  "f28": 29,
  "r01": 51,
  "r02": 52,
  "r03": 53,
  "r04": 54,
  "r05": 55,
  "r06": 56,
  "r07": 57,
  "r08": 58,
  "r09": 59,
  "r10": 60,
  "r11": 61,
  "r12": 62,
  "r13": 63,
  "r14": 64,
  "r15": 65,
  "r16": 66,
  "r17": 67,
  "r18": 68,
  "r19": 69,
  "r20": 70,
  "r21": 71,
  "r22": 72,
  "r23": 73,
  "q01": 41,
  "q02": 42,
  "q03": 43,
  "q04": 44,
  "q05": 45,
  "q06": 46,
  "q07": 47,
  "q08": 48,
  "q09": 49,
  "q10": 50,
  "k01": 30,
  "k02": 31,
  "k03": 32,
  "k04": 33,
  "k05": 34,
  "k06": 35,
  "k07": 36,
  "k08": 37
};

// Printful 3001, 5082 and A4 N3142 catalog swatches. Availability is checked separately.
export const teeColors = {
  "Classic": {
    "Aqua": "#008db5",
    "Army": "#5f5849",
    "Ash": "#f0f1ea",
    "Asphalt": "#52514f",
    "Athletic Heather": "#cececc",
    "Autumn": "#c85313",
    "Baby Blue": "#c7d7ef",
    "Berry": "#c02773",
    "Black": "#0c0c0c",
    "Black Heather": "#0b0b0b",
    "Brown": "#322622",
    "Burnt Orange": "#ed8043",
    "Cardinal": "#890c1e",
    "Charity Pink": "#FF6284",
    "Dark Grey": "#2A2929",
    "Dark Grey Heather": "#3E3C3D",
    "Forest": "#223e25",
    "Gold": "#ff9e00",
    "Heather Aqua": "#27a8c8",
    "Heather Autumn": "#D5743F",
    "Heather Brown": "#6A513A",
    "Heather Carolina Blue": "#ABC3EF",
    "Heather Clay": "#994836",
    "Heather Columbia Blue": "#7D95E8",
    "Heather Deep Teal": "#447085",
    "Heather Dust": "#e5d9c9",
    "Heather Emerald": "#1E2C1C",
    "Heather Forest": "#425040",
    "Heather Grass Green": "#477749",
    "Heather Ice Blue": "#e8fdff",
    "Heather Kelly": "#00a263",
    "Heather Mauve": "#B2736F",
    "Heather Midnight Navy": "#302d4b",
    "Heather Mint": "#b2ebcf",
    "Heather Natural": "#F9E9CF",
    "Heather Navy": "#303643",
    "Heather Olive": "#5c5531",
    "Heather Orange": "#ff6f4e",
    "Heather Orchid": "#c2878e",
    "Heather Prism Dusty Blue": "#a5c8bc",
    "Heather Prism Ice Blue": "#c3e2e3",
    "Heather Prism Lilac": "#deafcd",
    "Heather Prism Mint": "#aad5b9",
    "Heather Prism Peach": "#f3c2b2",
    "Heather Raspberry": "#d23d62",
    "Heather Red": "#ed5359",
    "Heather Slate": "#4C626E",
    "Heather Team Purple": "#B680C1",
    "Heather True Royal": "#536ba7",
    "Heather Yellow Gold": "#FFB834",
    "Kelly": "#1a9462",
    "Leaf": "#5c9346",
    "Light Blue": "#cfd5e1",
    "Lilac": "#efbbe3",
    "Maroon": "#721d37",
    "Mauve": "#bf6e6e",
    "Military Green": "#4d4c36",
    "Mint": "#a5f4bd",
    "Mustard": "#eda027",
    "Natural": "#fef1d1",
    "Navy": "#212642",
    "Ocean Blue": "#a9dff6",
    "Olive": "#5b642f",
    "Orange": "#ff6f32",
    "Oxblood Black": "#2c1013",
    "Pebble": "#9a8479",
    "Pink": "#fdbfc7",
    "Red": "#d0071e",
    "Sage": "#9eab96",
    "Silver": "#e3e3dd",
    "Soft Cream": "#e7d4c0",
    "Soft Pink": "#ffd8e1",
    "Solid White Blend": "#FCFCFC",
    "Steel Blue": "#668ea7",
    "Tan": "#ddb792",
    "Teal": "#00e3cf",
    "Team Purple": "#230f46",
    "Toast": "#cf8d4c",
    "True Royal": "#01408d",
    "Turquoise": "#54d9eb",
    "Vintage Black": "#151515",
    "Vintage White": "#fcf4e8",
    "White": "#ffffff",
    "Yellow": "#ffd667"
  },
  "Oversized": {
    "Faded Black": "#424242",
    "Faded Bone": "#f3ede4",
    "Faded Eucalyptus": "#d1cbad",
    "Faded Khaki": "#dbc4a2",
    "Faded White": "#ffffff",
    "Faded Coal": "#484946",
    "Faded Grey": "#8c837e",
    "Faded Indigo": "#546274"
  },
  "Dry Fit": {
    "Black": "#191919",
    "Forest Green": "#00572f",
    "Graphite": "#818181",
    "Navy": "#1f3045",
    "Purple": "#58367b",
    "Royal": "#1c5baa",
    "Safety Orange": "#ff4300",
    "Safety Yellow": "#e6fe1a",
    "Silver": "#e3e3e3",
    "White": "#ffffff"
  }
};

// Classic colors are published separately because availability and sleeve ink vary by shade.
const classicPastels = new Set([
  'Ash', 'Heather Ice Blue', 'Heather Natural', 'Mint', 'Natural',
  'Silver', 'Soft Pink', 'Solid White Blend', 'Vintage White', 'White',
]);
const completeClassic = new Set(['graphic-tee-r01', 'graphic-tee-r02', 'graphic-tee-r03']);

// Preview choices are never order identifiers. A purchasable SKU must still come from the live catalog.
export function teeChoice(key, fit, color) {
  if (!/^(signature|graphic)-tee-/.test(key) || !Object.hasOwn(teeColors, fit)) return null;
  const art = key.startsWith('signature-tee-') ? 40 : teeArt[key.slice(12)];
  if (!Number.isInteger(art) || !Object.hasOwn(teeColors[fit], color)) return null;
  const hex = teeColors[fit][color];
  const rgb = hex.slice(1).match(/../g).map(pair => parseInt(pair, 16));
  const linear = rgb.map(c => c <= 10 ? c / 3294.6 : ((c / 255 + .055) / 1.055) ** 2.4);
  const light = .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2] > .179;
  const release = /^graphic-tee-r(0[1-9]|1[0-9]|2[0-3])$/.exec(key);
  const unavailable = fit === 'Classic' && color === 'Heather Prism Peach';
  const published = Boolean(release && !unavailable && (
    fit === 'Oversized' || fit === 'Dry Fit' ||
    (fit === 'Classic' && (classicPastels.has(color) || completeClassic.has(key)))
  ));
  const photo = published && fit === 'Dry Fit' && color === 'Black' ? Number(release[1]) - 1 : null;
  return { art, rgb, light, fit, color, hex, photo, published, unavailable };
}
