// Rules, sources and how to edit: ./index.mjs

export default Object.freeze({
  id: 'preflop-charts-matrix',
  route: '/features/preflop-charts-matrix',
  items: [
    {
      question: 'Can I Use An Online Preflop Chart When Live Players Open To 5x?',
      answer: 'Use It For Opening, Not For Defending The Big Blind. Facing A 2.5 Big Blind Open With The Small Blind Folded, You Call 1.5 To Win 4, So You Need 27.3% Equity. Facing 5 Big Blinds, You Call 4 To Win 6.5 And Need 38.1%. Drop The Weakest Offsuit Hands First.',
    },
    {
      question: 'Why Do Two Good Charts Disagree About The Same Hand?',
      answer: 'They Answered Different Questions. Check Four Settings Before You Blame Either One: Stack Depth, Open Size, Rake And Number Of Players. A Hand At The Edge Of A Range Is Worth Close To Zero Either Way, So A Disagreement There Costs Little.',
    },
    {
      question: 'Which Chart Should I Memorize First?',
      answer: 'Start With First-In Raises From Every Seat, Because You Use Them Most. Then Learn The Big Blind Against A Button Open. Leave Four-Bet Charts Until Those Two Are Automatic.',
    },
  ],
  cluster: [
    { href: '/guides/articles/charts', label: 'Why Two Charts Differ On Ace-Jack' },
    { href: '/tools/preflop-ranges', label: 'Preflop Ranges' },
    { href: '/tools/pot-odds-calculator', label: 'Pot Odds Calculator' },
    { href: '/learn/big-blind-defense', label: 'Big Blind Defense' },
  ],
});
