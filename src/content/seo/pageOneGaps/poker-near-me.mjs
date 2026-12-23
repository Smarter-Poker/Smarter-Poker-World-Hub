// Rules, sources and how to edit: ./index.mjs

export default Object.freeze({
  id: 'poker-near-me',
  route: '/features/poker-near-me',
  items: [
    {
      question: 'Does A Listed Game Mean The Table Is Running Right Now?',
      answer: 'No. A Listing Shows The Games A Room Spreads. A Running Count Needs A Live Report From That Room. When We Have No Qualified Report, We Show The Count As Unavailable And Do Not Guess. For Tonight, Call The Room.',
    },
    {
      question: 'Why Does A Room Appear In One App And Not Another?',
      answer: 'Some Apps List Only The Rooms That Use Their Own Management System. Bravo Says This In Its Store Listing. A Room Missing From One App May Still Be Open, So Check A Directory And The Room Itself.',
      sources: [{ label: 'Bravo Poker Live Store Listing', href: 'https://apps.apple.com/us/app/id470322257' }],
    },
    {
      question: 'What Should I Ask When I Call A Poker Room?',
      answer: 'Ask Three Questions. How Many Tables Of My Game Are Open? How Many Names Are Ahead Of Me? Is There A Must-Move Game? The Answers Tell You More Than A Table Count, And Most Rooms Can Add You To The List On The Same Call.',
    },
  ],
  cluster: [
    { href: '/guides/articles/rooms', label: 'Is A Room Worth The Drive Tonight' },
    { href: '/guides/articles/room-arrival', label: 'What To Do When You Arrive' },
    { href: '/tools/poker-trip-planner', label: 'Poker Trip Planner' },
    { href: '/guides/research/live-poker-rooms-2026', label: 'Live Poker Room Data Study' },
  ],
});
