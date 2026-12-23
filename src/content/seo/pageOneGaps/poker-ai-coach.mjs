// Rules, sources and how to edit: ./index.mjs

export default Object.freeze({
  id: 'poker-ai-coach',
  route: '/features/poker-ai-coach',
  items: [
    {
      question: 'Can I Trust A General Chatbot With A Poker Hand?',
      answer: 'Not Without Checking It. Published Tests Found That General Chatbots Play Too Tight Or Too Loose Compared With Solver Ranges, And One Well-Known Writer Watched A Chatbot Get Nearly Every Step Of A Simulated Hand Wrong. Use Them To Explain Ideas, Not To Settle A Close Decision.',
      sources: [{ label: 'Study: Are ChatGPT And GPT-4 Good Poker Players?', href: 'https://arxiv.org/abs/2308.12466' }, { label: 'Nate Silver On ChatGPT And Poker', href: 'https://www.natesilver.net/p/chatgpt-is-shockingly-bad-at-poker' }],
    },
    {
      question: 'How Do I Spot A Wrong AI Answer In One Minute?',
      answer: 'Check Three Things. Does The Pot Add Up On Every Street? Did It Keep The Right Stacks And Positions? Does It Name The Hands The Opponent Can Hold? If One Fails, The Advice Rests On A Different Hand From Yours.',
    },
    {
      question: 'Can I Use An AI Coach During A Hand?',
      answer: 'No. Real-Time Help Is Against The Rules At Most Sites And Live Rooms. Write The Hand Down, Play On, And Review It After The Session.',
    },
  ],
  cluster: [
    { href: '/guides/articles/jarvis', label: 'Ask A Question Another Player Can Check' },
    { href: '/guides/hand-review', label: 'How To Review A Hand' },
    { href: '/guides/articles/session-study', label: 'Connect A Result To The Hand That Mattered' },
    { href: '/compare/best-ai-poker-coaches-2027', label: 'AI Poker Coaches Compared' },
  ],
});
