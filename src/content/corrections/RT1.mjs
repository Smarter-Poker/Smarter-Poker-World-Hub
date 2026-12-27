const guard = '__tests__/no-real-time-help-during-a-hand.law.test.mjs';

export default [
  {
    id: 'rt1-poker-brain-is-finished-hands-only',
    date: '2026-12-23',
    title: 'Poker Brain No Longer Gives Advice During A Hand',
    affected: ['/pokerbrain'],
    whatWasWrong:
      'Poker Brain Could Read Another Poker App From The Screen And Suggest A Play During The Hand. Most Poker Sites Ban That Help, And Our Own AI Coach Page Says We Do Not Offer It.',
    whatItSaysNow:
      'Screen Reading And In-Hand Advice Were Removed. Poker Brain Shows Past Sessions And Reviews Finished Hands Only.',
    guard,
  },
];
