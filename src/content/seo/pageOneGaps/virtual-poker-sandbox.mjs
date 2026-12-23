// Rules, sources and how to edit: ./index.mjs

export default Object.freeze({
  id: 'virtual-poker-sandbox',
  route: '/features/virtual-poker-sandbox',
  items: [
    {
      question: 'Why Can The Hand With More Equity Be Worth Less?',
      answer: 'Equity Assumes Every Hand Reaches The River For Free. Real Hands Fold. A Weak Pair May Show 45% And Still Give Up To A Turn Bet, While A Nut Flush Draw With Less Equity Can Keep Going And Win A Big Pot. Use The Sandbox Number To Start The Discussion, Then Ask How Often You Get To Showdown.',
    },
    {
      question: 'Should I Test Against One Hand Or A Range?',
      answer: 'A Range. Putting An Opponent On Exactly Ace-King Turns A Guess Into A Fact. Give The Opponent Every Hand They Would Play The Same Way, Then Remove The Ones That Do Not Fit The River Action.',
    },
    {
      question: 'Does The Sandbox Tell Me If My Play Was Right?',
      answer: 'No. It Is An Ungraded Lab That Reports Equity For The Setup You Build. Graded Practice Is In GTO Training.',
    },
  ],
  cluster: [
    { href: '/guides/articles/spot-lab', label: 'Compare Two Strategies In A Spot' },
    { href: '/tools/multi-street-ev-calculator', label: 'Multi-Street EV Calculator' },
    { href: '/tools/spr-calculator', label: 'SPR Calculator' },
  ],
});
