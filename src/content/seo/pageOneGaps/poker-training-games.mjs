// Rules, sources and how to edit: ./index.mjs

export default Object.freeze({
  id: 'poker-training-games',
  route: '/features/poker-training-games',
  items: [
    {
      question: 'Is GTO Practice Useful If My Live Game Never Bluffs The River?',
      answer: 'Yes, As A Baseline You Then Leave On Purpose. Facing A Pot-Size River Bet You Need To Win 33.3% Of The Time. If This Opponent Bluffs Only 15% Of The Time, Calling With A Hand That Beats Only Bluffs Loses 0.55 Pots On Average. Drill The Baseline, Then Fold More Against That Player.',
    },
    {
      question: 'How Should I Practice So It Carries Over To The Table?',
      answer: 'Pick One Decision And Stay On It For A Week. Answer Before You Look, Say The Reason Aloud, And Repeat The Ones You Missed On Another Day. Mixing Twenty Spots In One Night Feels Productive And Is Harder To Recall.',
    },
    {
      question: 'What Is Free And What Is Not?',
      answer: 'The First Three Levels Of Each Training Game Are Free. Higher Levels, Autopilot And Some Chart Sets Need VIP Or A Diamond Day Pass.',
    },
  ],
  cluster: [
    { href: '/guides/training', label: 'Build A Session Around One Mistake' },
    { href: '/guides/drills', label: 'Find A Game By The Decision You Miss' },
    { href: '/tools/bluff-catching-calculator', label: 'Bluff Catching Calculator' },
    { href: '/compare/best-free-gto-poker-trainers-2027', label: 'Free GTO Trainers Compared' },
  ],
});
