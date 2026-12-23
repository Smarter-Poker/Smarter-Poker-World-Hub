// Rules, sources and how to edit: ./index.mjs

export default Object.freeze({
  id: 'poker-news',
  route: '/hub/news',
  items: [
    {
      question: 'How Do I Know A Poker Headline Is Confirmed?',
      answer: 'Open The Original Story And Look For Who Said It. A Result Should Trace To The Event Organizer, And A Rule Change To The Tour Or Regulator. Five Sites Repeating One Post Is Still One Source.',
    },
    {
      question: 'How Often Is This Feed Updated?',
      answer: 'Several Times A Day From Published Outlets. Every Story Links To The Outlet That Published It, So You Can Read The Original.',
    },
    {
      question: 'Where Can I Find Older Poker News?',
      answer: 'The Archive Is Sorted By Date. Search The Event Name With The Year, Because Many Series Reuse The Same Name.',
    },
  ],
  cluster: [
    { href: '/hub/news/archive', label: 'Poker News Archive' },
    { href: '/hub/news/sources', label: 'News Sources' },
    { href: '/guides/articles/media', label: 'Publish A Weekly Reading List' },
  ],
});
