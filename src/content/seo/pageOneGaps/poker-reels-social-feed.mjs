// Rules, sources and how to edit: ./index.mjs

export default Object.freeze({
  id: 'poker-reels-social-feed',
  route: '/features/poker-reels-social-feed',
  items: [
    {
      question: 'How Do I Post A Hand So People Give Useful Answers?',
      answer: 'Give The Stacks, Positions, Blinds And Every Bet In Order. Stop At Your Decision And Leave Out The Result. Readers Who Know You Lost Will Find A Reason To Fold. End With One Question, Not Five.',
    },
    {
      question: 'Is A Clip Enough To Judge A Play?',
      answer: 'Usually Not. A Short Clip Hides The Preflop Action And The Stacks. Find The Start Of The Hand Before You Argue About The River.',
    },
    {
      question: 'What Should I Remove Before I Share?',
      answer: 'Other Players’ Names, Club Names And Anything That Shows An Account. A Hand Is Just As Useful With Seats Named By Position.',
    },
  ],
  cluster: [
    { href: '/guides/community', label: 'Turn A Clip Into A Study Discussion' },
    { href: '/guides/articles/social', label: 'Share A Hand Without Exposing The Table' },
    { href: '/tools/hand-converter', label: 'Hand History Converter' },
  ],
});
