// Rules, sources and how to edit: ./index.mjs

export default Object.freeze({
  id: 'poker-trivia',
  route: '/features/poker-trivia',
  items: [
    {
      question: 'Which Trivia Format Helps My Poker?',
      answer: 'Untimed Questions With An Explanation, Repeated A Few Days Later. A Clock Tests Recall And Also Adds Rushing Errors. Start Untimed, Note What You Miss, Then Use The Timed Modes To See Whether The Answer Comes Quickly.',
    },
    {
      question: 'Is Every Trivia Mode Free?',
      answer: 'No. Some Rooms Are Free And Challenge Modes Cost Diamonds To Enter. The Entry Cost And Reward Limits Are Shown Before You Start.',
    },
    {
      question: 'How Do I Run A Quiz At A Home Game?',
      answer: 'Pick Five Questions On One Subject. Everyone Writes An Answer Before Anyone Speaks. Then Ask Two People Who Disagree To Explain. The Argument Teaches More Than The Score.',
    },
  ],
  cluster: [
    { href: '/guides/trivia', label: 'Run A Poker Quiz That Teaches' },
    { href: '/guides/articles/trivia-night', label: 'Trivia Night Questions' },
    { href: '/tools/poker-iq-test', label: 'Poker IQ Test' },
  ],
});
