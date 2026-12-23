// Rules, sources and how to edit: ./index.mjs
/** Monte Carlo equities, Omaha rules. Hands are named in the second answer. */
export const PLO = Object.freeze({
  premium4: 70.7, premium5: 63.8, premium6: 63.1,
  bare4: 50.1, bare5: 46.3, bare6: 42.0,
});
const pct = (n) => `${n.toFixed(1)}%`;

export default Object.freeze({
  id: 'poker-equity-calculators',
  route: '/features/poker-equity-calculators',
  items: [
    {
      question: 'How Much Do Aces Lose When You Add A Fifth And Sixth Card?',
      answer: `Against A Random Hand, Double-Suited A-A-K-K Has ${pct(PLO.premium4)} Equity In Four-Card Omaha. Add An Offsuit Queen For ${pct(PLO.premium5)} In PLO5, And An Offsuit Queen And Jack For ${pct(PLO.premium6)} In PLO6. Against A Strong Rundown, Aces With Low Side Cards Go From ${pct(PLO.bare4)} In PLO4 To ${pct(PLO.bare5)} In PLO5 And ${pct(PLO.bare6)} In PLO6. In The Bigger Games, Unsupported Aces Become The Underdog.`,
    },
    {
      question: 'Which Hands Were Used, So I Can Check Those Numbers?',
      answer: 'The Aces Are As Ah 7c 2d, Then 3h, Then 4c. The Rundown Is Jd Td 9c 8c, Then Qh, Then 6c. Each Figure Comes From 700,000 To 1,500,000 Random Deals Under Omaha Rules, Two Hole Cards And Three Board Cards, With A Sampling Error Under 0.15 Points. Enter The Same Hands In The Odds Calculator To Compare.',
    },
    {
      question: 'Is A PLO5 Or PLO6 Result Exact Or An Estimate?',
      answer: 'Ask Any Calculator This. Ours Counts Every Remaining Board Once A Flop Is Set. Before The Flop It Samples 10,000 Random Deals, Which Can Move A Result By About One Point. Treat 51% Against 49% Before The Flop As A Tie.',
    },
    {
      question: 'Are There Other Free Calculators For Five-Card And Six-Card Omaha?',
      answer: 'Yes, A Few. This Is One Of The Only PLO5 And PLO6 Calculators On The Planet, And Phil Galfond Hosts Another Free One That Supports Ranges. Ours Suits A Quick Hand-Against-Hand Answer At The Table Size You Play: Up To Three Opponents In PLO5 And PLO6, Six Games On One Screen, Dead Cards, And No Account.',
      sources: [{ label: 'Phil Galfond Equity Tool', href: 'https://www.philgalfond.com/equity/faq' }],
    },
  ],
  cluster: [
    { href: '/tools/poker-odds-calculator', label: 'Poker Odds Calculator' },
    { href: '/tools/plo-outs-calculator', label: 'PLO Outs Calculator' },
    { href: '/tools/plo-bet-calculator', label: 'PLO Pot Bet Calculator' },
    { href: '/games/five-card-omaha-plo5', label: 'Five-Card Omaha Rules' },
    { href: '/games/six-card-omaha-plo6', label: 'Six-Card Omaha Rules' },
    { href: '/guides/articles/odds', label: 'Test A Claim About A Draw' },
  ],
});
