// DRAFT - REQUIRES LAWYER REVIEW. NOT LEGAL ADVICE. NOT WIRED TO ANYTHING.
//
// A per-state summary of how state law treats private (home) poker games, for a
// future listing notice in Poker Near Me and the Home Game host setup. Built
// 2026-12-18 from a secondary summary (pokerdiy.com, 'USA Home Poker Law') and
// the statutes it cites; no statute text was read for this draft. Social
// gambling law changes and turns on facts (who profits, stakes, public or
// private place), so every entry must be checked by a lawyer licensed in that
// state before any screen shows it or any listing is blocked by it. Until then
// nothing imports this module; __tests__/home-games-state-rules-draft.test.mjs
// fails if anything does.
//
// status: 'social-exception' (the summary reads a private no-profit game as
// allowed), 'restricted' (the summary reads private games as prohibited or
// licensed), 'unclear' (the summary or the law is unsettled).

export const STATE_RULES_DRAFT = true;
export const STATE_RULES_REVIEW = Object.freeze({ reviewedBy: null, reviewedOn: null, note: 'DRAFT - REQUIRES LAWYER REVIEW' });
const SUMMARY = 'https://pokerdiy.com/usa-home-poker-law/';

export const NOTICES = Object.freeze({
  'social-exception': 'State law appears to allow a private social poker game where no one, host included, profits from it. No rake, fee or charge of any kind.',
  'restricted': 'State law may prohibit private poker games for money even when no one takes a rake. Check local law before hosting or playing.',
  'unclear': 'State law on private poker games is unsettled. Check local law before hosting or playing.',
});

export const STATE_RULES = Object.freeze({
  AL: Object.freeze({ name: 'Alabama', status: 'social-exception', citation: 'Code of Ala. 13A-12-21', sources: Object.freeze([SUMMARY]) }),
  AK: Object.freeze({ name: 'Alaska', status: 'social-exception', citation: null, sources: Object.freeze([SUMMARY]) }),
  AZ: Object.freeze({ name: 'Arizona', status: 'social-exception', citation: null, sources: Object.freeze([SUMMARY]) }),
  AR: Object.freeze({ name: 'Arkansas', status: 'restricted', citation: "Ark. Att\\'y Gen. Op. 2005-217", sources: Object.freeze([SUMMARY]) }),
  CA: Object.freeze({ name: 'California', status: 'social-exception', citation: null, sources: Object.freeze([SUMMARY]) }),
  CO: Object.freeze({ name: 'Colorado', status: 'social-exception', citation: null, sources: Object.freeze([SUMMARY]) }),
  CT: Object.freeze({ name: 'Connecticut', status: 'social-exception', citation: null, sources: Object.freeze([SUMMARY]) }),
  DE: Object.freeze({ name: 'Delaware', status: 'unclear', citation: 'Del. Const. art. II, 17', sources: Object.freeze([SUMMARY]) }),
  DC: Object.freeze({ name: 'District of Columbia', status: 'unclear', citation: 'D.C. Code 22-1704', sources: Object.freeze([SUMMARY, 'https://code.dccouncil.gov/us/dc/council/code/sections/22-1704']) }),
  FL: Object.freeze({ name: 'Florida', status: 'social-exception', citation: 'Fla. Stat. 849.085', sources: Object.freeze([SUMMARY]) }),
  GA: Object.freeze({ name: 'Georgia', status: 'restricted', citation: 'O.C.G.A. Title 16, Ch. 12', sources: Object.freeze([SUMMARY]) }),
  HI: Object.freeze({ name: 'Hawaii', status: 'social-exception', citation: 'HRS 712-1231', sources: Object.freeze([SUMMARY]) }),
  ID: Object.freeze({ name: 'Idaho', status: 'restricted', citation: 'Idaho Const. art. III, 20', sources: Object.freeze([SUMMARY]) }),
  IL: Object.freeze({ name: 'Illinois', status: 'restricted', citation: null, sources: Object.freeze([SUMMARY]) }),
  IN: Object.freeze({ name: 'Indiana', status: 'restricted', citation: 'IC 35-45-5', sources: Object.freeze([SUMMARY]) }),
  IA: Object.freeze({ name: 'Iowa', status: 'restricted', citation: 'Iowa Code 725.7', sources: Object.freeze([SUMMARY]) }),
  KS: Object.freeze({ name: 'Kansas', status: 'restricted', citation: 'K.S.A. 21-4302 (renumbered)', sources: Object.freeze([SUMMARY]) }),
  KY: Object.freeze({ name: 'Kentucky', status: 'unclear', citation: 'KRS 528.010', sources: Object.freeze([SUMMARY]) }),
  LA: Object.freeze({ name: 'Louisiana', status: 'social-exception', citation: null, sources: Object.freeze([SUMMARY]) }),
  ME: Object.freeze({ name: 'Maine', status: 'social-exception', citation: '17-A M.R.S. ch. 39', sources: Object.freeze([SUMMARY]) }),
  MD: Object.freeze({ name: 'Maryland', status: 'restricted', citation: null, sources: Object.freeze([SUMMARY]) }),
  MA: Object.freeze({ name: 'Massachusetts', status: 'unclear', citation: 'M.G.L. ch. 137', sources: Object.freeze([SUMMARY]) }),
  MI: Object.freeze({ name: 'Michigan', status: 'restricted', citation: null, sources: Object.freeze([SUMMARY]) }),
  MN: Object.freeze({ name: 'Minnesota', status: 'social-exception', citation: null, sources: Object.freeze([SUMMARY]) }),
  MS: Object.freeze({ name: 'Mississippi', status: 'restricted', citation: 'Miss. Code 97-33-1', sources: Object.freeze([SUMMARY]) }),
  MO: Object.freeze({ name: 'Missouri', status: 'restricted', citation: 'RSMo ch. 572', sources: Object.freeze([SUMMARY]) }),
  MT: Object.freeze({ name: 'Montana', status: 'social-exception', citation: null, sources: Object.freeze([SUMMARY]) }),
  NE: Object.freeze({ name: 'Nebraska', status: 'restricted', citation: null, sources: Object.freeze([SUMMARY]) }),
  NV: Object.freeze({ name: 'Nevada', status: 'social-exception', citation: 'NRS 463.0152', sources: Object.freeze([SUMMARY]) }),
  NH: Object.freeze({ name: 'New Hampshire', status: 'restricted', citation: null, sources: Object.freeze([SUMMARY]) }),
  NJ: Object.freeze({ name: 'New Jersey', status: 'restricted', citation: 'N.J.S.A. 2A:40-1', sources: Object.freeze([SUMMARY]) }),
  NM: Object.freeze({ name: 'New Mexico', status: 'restricted', citation: 'NMSA 30-19-1, 30-19-2', sources: Object.freeze([SUMMARY]) }),
  NY: Object.freeze({ name: 'New York', status: 'restricted', citation: 'N.Y. Penal Law art. 225', sources: Object.freeze([SUMMARY]) }),
  NC: Object.freeze({ name: 'North Carolina', status: 'restricted', citation: 'N.C.G.S. 14-292', sources: Object.freeze([SUMMARY]) }),
  ND: Object.freeze({ name: 'North Dakota', status: 'social-exception', citation: 'N.D.C.C. 12.1-28-02', sources: Object.freeze([SUMMARY]) }),
  OH: Object.freeze({ name: 'Ohio', status: 'social-exception', citation: null, sources: Object.freeze([SUMMARY]) }),
  OK: Object.freeze({ name: 'Oklahoma', status: 'restricted', citation: '21 O.S. 941', sources: Object.freeze([SUMMARY]) }),
  OR: Object.freeze({ name: 'Oregon', status: 'social-exception', citation: 'ORS ch. 167', sources: Object.freeze([SUMMARY]) }),
  PA: Object.freeze({ name: 'Pennsylvania', status: 'unclear', citation: '18 Pa.C.S. 5513', sources: Object.freeze([SUMMARY]) }),
  RI: Object.freeze({ name: 'Rhode Island', status: 'restricted', citation: null, sources: Object.freeze([SUMMARY]) }),
  SC: Object.freeze({ name: 'South Carolina', status: 'restricted', citation: 'S.C. Code 16-19-40', sources: Object.freeze([SUMMARY]) }),
  SD: Object.freeze({ name: 'South Dakota', status: 'restricted', citation: null, sources: Object.freeze([SUMMARY]) }),
  TN: Object.freeze({ name: 'Tennessee', status: 'restricted', citation: null, sources: Object.freeze([SUMMARY]) }),
  TX: Object.freeze({ name: 'Texas', status: 'social-exception', citation: 'Tex. Penal Code 47.02', sources: Object.freeze([SUMMARY]) }),
  UT: Object.freeze({ name: 'Utah', status: 'restricted', citation: 'Utah Code 76-10-11', sources: Object.freeze([SUMMARY]) }),
  VT: Object.freeze({ name: 'Vermont', status: 'restricted', citation: '13 V.S.A. ch. 51', sources: Object.freeze([SUMMARY]) }),
  VA: Object.freeze({ name: 'Virginia', status: 'social-exception', citation: null, sources: Object.freeze([SUMMARY]) }),
  WA: Object.freeze({ name: 'Washington', status: 'social-exception', citation: 'RCW 9.46.0282', sources: Object.freeze([SUMMARY]) }),
  WV: Object.freeze({ name: 'West Virginia', status: 'restricted', citation: 'W. Va. Code 61-10-5', sources: Object.freeze([SUMMARY]) }),
  WI: Object.freeze({ name: 'Wisconsin', status: 'restricted', citation: null, sources: Object.freeze([SUMMARY]) }),
  WY: Object.freeze({ name: 'Wyoming', status: 'social-exception', citation: 'Wyo. Stat. Title 6, Ch. 7', sources: Object.freeze([SUMMARY]) }),
});

/** The draft notice for a state, or null. Never shown to players until reviewed. */
export function draftNoticeFor(state) {
  const rule = STATE_RULES[String(state || '').toUpperCase()];
  return rule ? NOTICES[rule.status] : null;
}
