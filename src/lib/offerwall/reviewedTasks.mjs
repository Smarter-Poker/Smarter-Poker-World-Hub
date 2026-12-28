import { createHash } from 'node:crypto';

// An ID alone is not approval. A new campaign, a changed description, a
// different goal or even a changed amount needs a fresh review. Keep
// settlement, dispute evidence and historical amounts independent of this.
export function termsDigest(row) {
  const steps = (row.milestones || []).map(m => [m.id, m.title, m.payoutDiamonds]);
  return createHash('sha256').update(JSON.stringify([
    row.id, row.title, row.category, row.description, row.requirements, row.payout_diamonds, steps,
  ])).digest('hex');
}

export function reviewedTask(row) {
  if (!row || WITHHELD.has(row.id) || !REVIEWED.has(row.id) || row.hidden_reason ||
      !['live', 'featured', 'probation'].includes(row.status)) return false;
  if (row.milestones != null && (!Array.isArray(row.milestones) || row.milestones.some(m => !m?.title || !(m.payoutDiamonds > 0)))) return false;
  return REVIEWED.get(row.id) === termsDigest(row);
}

export const HIDDEN_MILESTONE_REASON =
  'top milestone not realistically reachable without spending, per public no-spend review Dec 26 2026; needs real-device verification before republishing';

export const UNCERTAIN_IDENTITY_REASON =
  'uncertain identity: Offerwall.GG 296429 has no store link in the repo or evidence and may duplicate OneShot Pool Elite (offerwallgg:1431)';

export const WOODOKU_WITHHELD_REASON =
  'same campaign as withheld ogads:79609: identical description and icon, both iOS';
export const GOODS_PUZZLE_WITHHELD_REASON =
  'same campaign as withheld ogads:77461: identical description and near-identical icon, both iOS';
export const FUSION_BLOCKS_WITHHELD_REASON =
  'uncertain identity vs withheld admantum:97265: same Android icon, same Complete Level 10 goal, same AdMantum placement app=53700';
export const SKINCARE_WITHHELD_REASON =
  'uncertain identity vs withheld ogads:78380: identical description and icon, both Android; stay unpublished if renewed';

// Publication only. Stored partner terms, settlement, holds and claims stay on
// the reviewed digest above. A hidden milestone is withheld, not deleted.
const WITHHELD = new Map([
  ['offerwallgg:296429', UNCERTAIN_IDENTITY_REASON], // OneShot Pool iOS
  ['admantum:101483', WOODOKU_WITHHELD_REASON], // Woodoku Blast
  ['admantum:99940', GOODS_PUZZLE_WITHHELD_REASON], // Goods Puzzle: Sort Challenge
  ['admantum:100129', FUSION_BLOCKS_WITHHELD_REASON], // Fusion Blocks
  ['admantum:100615', SKINCARE_WITHHELD_REASON], // Skincare Time
]);

// Approvals whose normalized title collides with a rejected or withheld
// registry entry, kept because the December 26 title-collision review proved
// they are different campaigns. Evidence is recorded per listing.
export const PROVEN_DIFFERENT_CAMPAIGNS = new Map([
  ['admantum:19670967', {
    against: ['admantum:100661', 'admantum:100662', 'admantum:98958', 'ogads:76284'],
    evidence: 'Ipsos iSay iOS pays for registration plus 2 completed surveys (90). The withheld copies pay for profile registration and mobile verification, are categorized as signups, and use the Ipsos iSay wordmark rather than the approved blue-star icon.',
  }],
  ['admantum:19670968', {
    against: ['admantum:100661', 'admantum:100662', 'admantum:98958', 'ogads:76284'],
    evidence: 'Ipsos iSay Android pays for registration plus 2 completed surveys (90). The withheld copies pay for profile registration and mobile verification, are categorized as signups, and use the Ipsos iSay wordmark rather than the approved blue-star icon.',
  }],
  ['offerwallgg:1706', {
    against: ['offerwallgg:1705'],
    evidence: 'Unscrew Frenzy 3D iOS 1706 is the platform sibling of rejected Android 1705. Same 14 level steps, consecutive upstream IDs 32-21164 vs 32-21163, different amounts on every step. 1706 milestones sum to 3,751 = payout 3,751; 1705 is off by 1.',
  }],
  ['offerwallgg:471386', {
    against: ['offerwallgg:452251'],
    evidence: 'Solitaire Deluxe 2 Android 471386 is the platform sibling of withheld iOS 452251. Consecutive upstream IDs 96-1946 vs 96-1947, different amounts from Level 10 on. 471386 milestones sum to 9,288 = payout 9,288.',
  }],
]);

export function provenDifferentCampaign(listingId) {
  return PROVEN_DIFFERENT_CAMPAIGNS.get(String(listingId || '').trim()) || null;
}

export function provenDifferentFrom(listingId, matchId) {
  const proven = provenDifferentCampaign(listingId);
  return Boolean(proven && Array.isArray(proven.against) && proven.against.includes(String(matchId || '').trim()) && proven.evidence);
}

const KEEP_MILESTONES = new Map([
  ['torox:19662104', ['Open the game!']],
  ['torox:19662105', ['Open the game!']],
  ['offerwallgg:122', ['Collect 50 Coins.', 'Collect 500 Coins.', 'Collect 2,500 Coins.']],
  ['offerwallgg:206', ['Collect 55 Coins.', 'Collect 250 Coins.', 'Collect 2,500 Coins.']],
  ['offerwallgg:1431', ['Collect 55 Coins.', 'Collect 250 Coins.', 'Collect 2,500 Coins.']],
  ['offerwallgg:513', ['Collect 150 Stars.']],
  ['offerwallgg:195', ['Collect 40 Gems.', 'Collect 550 Gems.']],
  ['offerwallgg:349', ['Collect 150 Gems.']],
  ['offerwallgg:66', ['Collect 150 Gems.']],
  ['offerwallgg:318', ['Install and open.', 'Complete Level 14.', 'Complete Level 20.', 'Complete Level 39.', 'Complete Level 80.', 'Complete Level 300.', 'Complete Level 500.', 'Complete Level 1,000.', 'Complete Level 1,600.', 'Complete Level 3,389.']],
  ['offerwallgg:740', ['Install and open.', 'Complete Level 14.', 'Complete Level 20.', 'Complete Level 39.', 'Complete Level 80.', 'Complete Level 300.', 'Complete Level 500.', 'Complete Level 1,000.', 'Complete Level 1,600.', 'Complete Level 3,389.']],
  ['offerwallgg:11165', ['Install and open.', 'Complete Level 3.', 'Complete Level 5.', 'Complete Level 11.', 'Complete Level 27.', 'Complete Level 50.', 'Complete Level 70.', 'Complete Level 180.', 'Complete Level 240.', 'Complete Level 400.', 'Complete Level 540.']],
  ['offerwallgg:579', ['Collect 150 Gems.', 'Collect 450 Gems.', 'Collect 1,650 Gems.']],
  ['offerwallgg:658', ['Complete Journey Level 5.', 'Complete Journey Level 10.', 'Complete Journey Level 40.']],
  ['offerwallgg:336', ['Collect 225 Coins.', 'Collect 3,750 Coins.']],
  ['offerwallgg:471386', ['Complete Level 2.', 'Complete Level 3.', 'Complete Level 5.', 'Complete Level 10.', 'Complete Level 15.', 'Complete Level 25.', 'Complete Level 50.']],
]);

export function withheldListingReason(id) {
  return WITHHELD.get(id) || '';
}

export function hiddenMilestonesOf(row) {
  const keep = KEEP_MILESTONES.get(row?.id);
  if (!keep || !Array.isArray(row?.milestones)) return [];
  const kept = new Set(keep);
  return row.milestones
    .filter((milestone) => milestone?.title && !kept.has(milestone.title))
    .map((milestone) => ({ id: milestone.id, title: milestone.title, payoutDiamonds: milestone.payoutDiamonds, reason: HIDDEN_MILESTONE_REASON }));
}

/** Player-facing copy of a reviewed row. Original catalog terms are not rewritten. */
export function publishedReviewedOffer(row) {
  if (!row || typeof row !== 'object') return row;
  if (WITHHELD.has(row.id)) return row;
  const keep = KEEP_MILESTONES.get(row.id);
  if (!keep || !Array.isArray(row.milestones)) return row;
  const kept = new Set(keep);
  // A partner may send 2,500 coins before 500. Follow the reviewed sequence.
  const milestones = row.milestones.filter((milestone) => kept.has(milestone?.title))
    .sort((a, b) => keep.indexOf(a.title) - keep.indexOf(b.title));
  const payout = milestones.reduce((sum, milestone) => sum + (Number(milestone.payoutDiamonds) || 0), 0);
  return {
    ...row,
    milestones,
    ...(row.provider === 'torox' && keep.length === 1 && keep[0] === 'Open the game!' ? {
      description: 'Install And Open The Free Game Within 30 Days.',
      requirements: 'Open The Game Within 30 Days.',
    } : {}),
    storedMilestones: row.milestones,
    payout_diamonds: payout,
    payoutDiamonds: payout,
  };
}

// 2026-12-26. Explicit gameplay or survey goals only. No purchase, prize,
// deal, subscription, vague lead form or mismatch between steps and total.
const REVIEWED = new Map([
  // Torox: two introductory quests, or opening the free game only.
  ['torox:19660417', '0abf69e808ddbb93dafb3f067039149b19081384fd38bbcca3fb431ccc8c399c'],
  ['torox:19662104', '5f90e0ef6631873f6f40d6cc9ccea26ec6bd86084ffa910ae76e013ad98a586e'],
  ['torox:19662105', '4e0fbb7ca23debcfa0bd3a19ab1315812b3613811d583a55cce70a2c490f5081'],
  ['admantum:100129', 'f3e724d85c6d767d8979c01bbe27b8cd6c36cbf1f364fb120a75464d53096cf0'], // Fusion Blocks - Android - CPE - US
  ['admantum:100615', '24821a50daeb1c094857d62cd49980373b91f17a76b48267241762a2fe96a91b'], // Skincare Time - Android - CPE - US
  ['admantum:101483', 'a80ee912a2077c4f85def12f2767bf696e5cc740598daadaa1d99b27532ba3f0'], // Woodoku Blast - iPhone - CPI - US
  ['admantum:19670967', '76cc797422637ebbf068aa5dd4267f039623799001cff605f8dfd4f88788c046'], // Ipsos iSay
  ['admantum:19670968', '0ec879d10bdc15a15579db50a8b2ccb32c5975ec22ac1eee3026295969f9b63c'], // Ipsos iSay
  ['admantum:19671501', '7fb454280fc7bdcfad80d84d9a21e09ca4eba8ed4939580e7cc3378762268cfd'], // Merge Cooking®
  ['admantum:99940', 'e0c322b2f212a954d70943230c7f690de9c0a75fdc292b0dd04410d46c410965'], // Goods Puzzle: Sort Challenge™ - iPhone - CPE - US
  ['offerwallgg:11165', 'b0749379d42c4e0addf66b354eae2f7cab6a5db8cad75c5a9e0692254617747f'], // Vita Mahjong
  ['offerwallgg:1206', '1a3edb14de8f4e6303a0837eb73b0e3cdd1225fc5a1435737660ee178eb4ed55'], // Word Tower: Relaxing Word Game
  ['offerwallgg:122', '57e2d62e12611ab49ef0589c5904e6babbff389c431e07863dc4e3bc9c565046'], // Risky Roller
  ['offerwallgg:1431', '187feb908923726fc9d227d7bfb6b9dce5f01160f13240ec149de85e09ef73bb'], // OneShot Pool Elite
  ['offerwallgg:144200', 'e984098b7e17e66b45e137572daeca183df11ce242f00a431d39e8e7f9aea74b'], // Goods Sorting - Sort Puzzle
  ['offerwallgg:161099', 'aaa5eabf8a31582380487567ffb457c78910bca0259606edce359d12c7c8afa2'], // Meowdoku!
  ['offerwallgg:1706', '93c9533b4b20c52670a6b394e0d43f8f76d657c6e0fd4e12be2ae287942e3b57'], // Unscrew Frenzy 3D
  ['offerwallgg:1885', '1dd21a82d83680dee610ae2e213b4499fac0e223497c2d40f64b4e0c75d20d16'], // Solitaire - Classic Card Game⁎
  ['offerwallgg:195', 'e5efa4fc6ec121319c771e868bd36370fdaf549df4c44566a3c1fdcf92dacfa7'], // Swap Rush - Match 3
  ['offerwallgg:2013', 'b54c932f604f079e79b3d3c72a63354577f40c6d0ba21e378502ea1adc8b766c'], // Tile Explorer: Tiles Clear!
  ['offerwallgg:206', '6197e641bae87e82bb9abbd8bde33da18b43348ff5e9a3c0c068522f5310407b'], // OneShot Pool
  ['offerwallgg:296429', '98984463007218b254304aac6cdd0e1ea131660ebbe5461faa4f08f9790718c7'], // OneShot Pool
  ['offerwallgg:318', 'a0ca7789c2b34e19e8e07d19fd1d5742a484703901c787ef7bf04efa57663ec1'], // Arrows – Puzzle Escape
  ['offerwallgg:336', '43e86fe794e3c7e3c70be9a2eb3ba53370d4e85a45af5c124ae535c767a31471'], // Frontline Platoon - FPS
  ['offerwallgg:349', '65e6a874d2fdcd0ada481c5613733b49b2f4fa4bf1784bd0baa0fbf457c50b99'], // Dragon Down
  ['offerwallgg:37', '93ce0faaee9816602228e995e1a065fc754718656543c9bc7c213f8e398f0391'], // Wood Match - Wood Block
  ['offerwallgg:394726', '33d267539313421567d1fb8d61cd52250a903c8f67af508d427fe0192182aa31'], // Screwdom
  ['offerwallgg:471386', '5bfa85f9c05b68f9ff312db5af6c4a83f84fb2e1a43330a59a4b784bdaba3956'], // Solitaire Deluxe® 2: Card Game
  ['offerwallgg:513', '6bae4616b4e764e9fe38e3cd246ad0ab4fa3717f6173860207a386093834b496'], // Mochi Fall
  ['offerwallgg:539591', '3b8a14379fac5f8f0a02637a5975b1af475b6918c98ff64e4864611caa8f267f'], // Paris: City Adventure
  ['offerwallgg:579', '5899ca6fd5588fa6dd58bf815d2e1e594a822e3b75239966c2d3ba7ab656c5ad'], // Bubble Pop Legends
  ['offerwallgg:605', '9d90acb7b72adafd67997dcfc9e2b18ad5420234d4cc4f6fba7b6d33839dadec'], // Blast it!
  ['offerwallgg:612520', 'bcd48dd5298de7eb68c6b54f0ac71933b5e385a48e29d869b641f236a285a56f'], // Warrior Master
  ['offerwallgg:612525', '46d5d1161b6e8b869aecae2ab60e8e7f964850ff35d2f0e46b3e4821b0c913c1'], // Sword Defense
  ['offerwallgg:658', '1a72b4864daf8f363c917c02b7fb230cc5d16f33736ae27707143c1ecf5a305b'], // Block Puzzle - Gems Adventure
  ['offerwallgg:66', '48b9f294371ea5180fc884eb0212f8c4d099047c16a18933eb38fd1c0e3d1ed1'], // Dragon Down Saga
  ['offerwallgg:740', '7381b9c8deb12952f552d021cce92d0f95bf218c408c8c55b96f3fa0b34b8c80'], // Arrows – Puzzle Escape
  ['offerwallgg:97', 'ad67feb91fe7b807cb7433ed2042103def9b651ad336b778202224b2b4a746a4'], // Find Hidden Objects - Spot It!
]);
