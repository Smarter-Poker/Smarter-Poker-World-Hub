/**
 * End-of-phase practice session metadata: ids, titles and glossary terms for
 * the four 20-hand sessions. No hands live here, so the Felt Lab page can
 * recognise a session link without shipping the scripted hands
 * (phasePracticePacks.js), which the table loads only when a session opens.
 */

export const PHASE_PRACTICE_HAND_COUNT = 20;
export const PHASE_PRACTICE_PHASES = Object.freeze([1, 2, 3, 4]);

export const PHASE_PRACTICE_PACKS = Object.freeze([
  {
    id: 'phase-1',
    phase: 1,
    shortLabel: 'Phase 1 Session',
    title: 'Phase 1 Practice Session',
    tableLabel: '6-Seat Table',
    summary:
      'Twenty hands on action order and showdown. Check when it is free, act when it is your turn, and know who wins when the cards are shown.',
    terms: [
      { term: 'Check', meaning: 'Passing the action when nobody has bet. It costs nothing.' },
      { term: 'Showdown', meaning: 'Comparing the remaining hands after betting ends. The best five cards win, and tied winners split the pot.' },
      { term: 'Kicker', meaning: 'A side card in your best five. Compare kickers from highest to lowest when the pairs match.' },
    ],
  },
  {
    id: 'phase-2',
    phase: 2,
    shortLabel: 'Phase 2 Session',
    title: 'Phase 2 Practice Session',
    tableLabel: '6-Seat Live Room Table',
    summary:
      'Twenty hands on live cardroom rules. Announce your raises, act in turn, protect your cards and show both cards at showdown.',
    terms: [
      { term: 'One chip rule', meaning: 'Silently putting out one large chip when facing a bet counts as a call.' },
      { term: 'Limp', meaning: 'Entering an unraised pot by calling the big blind before the flop.' },
      { term: 'Straddle', meaning: 'An optional extra blind posted before the cards are dealt.' },
    ],
  },
  {
    id: 'phase-3',
    phase: 3,
    shortLabel: 'Phase 3 Session',
    title: 'Phase 3 Practice Session',
    tableLabel: '6-Seat Table',
    summary:
      'Twenty hands on starting hands, opening raises and the price of a call. Choose hands by seat and compare your outs with the price.',
    terms: [
      { term: 'Open', meaning: 'Raising first into a pot that nobody has voluntarily entered.' },
      { term: 'Outs', meaning: 'Unseen cards that improve your hand to a likely winner.' },
      { term: 'Price', meaning: 'Your call divided by the pot after your call.' },
    ],
  },
  {
    id: 'phase-4',
    phase: 4,
    shortLabel: 'Phase 4 Session',
    title: 'Phase 4 Practice Session',
    tableLabel: '6-Seat Table',
    summary:
      'Twenty hands on the flop, turn and river. Give each bet a purpose, control the pot with medium-strength hands and decide on the river with the price in mind.',
    terms: [
      { term: 'Value bet', meaning: 'A bet that weaker hands can call.' },
      { term: 'Semi-bluff', meaning: 'A bet with a draw that can win now or improve later.' },
      { term: 'Check behind', meaning: 'Checking when you act last, which ends the betting round.' },
    ],
  },
]);

export const PHASE_PRACTICE_PACK_IDS = PHASE_PRACTICE_PACKS.map((pack) => pack.id);

export function isPhasePracticePackId(id) {
  return typeof id === 'string' && PHASE_PRACTICE_PACK_IDS.includes(id);
}

export function getPhasePracticePack(id) {
  return PHASE_PRACTICE_PACKS.find((pack) => pack.id === id) || null;
}

/** 'phase-2' for 2 or '2' or 'phase-2'; null for anything that has no session. */
export function phasePracticePackIdFor(phase) {
  const match = /^(?:phase-)?([1-4])$/.exec(String(phase ?? '').trim());
  return match ? `phase-${match[1]}` : null;
}
