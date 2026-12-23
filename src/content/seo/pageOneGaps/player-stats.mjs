// Rules, sources and how to edit: ./index.mjs
/** 95% margin in points for a rate p after n chances. */
const margin = (p, n) => (196 * Math.sqrt((p * (1 - p)) / n)).toFixed(1);
export const STAT = Object.freeze({
  v50: margin(0.25, 50), v100: margin(0.25, 100), v500: margin(0.25, 500), v1000: margin(0.25, 1000), t100: margin(0.08, 100),
});

export default Object.freeze({
  id: 'player-stats',
  route: '/learn/hud-stats',
  items: [
    {
      question: 'How Far Off Can A VPIP Be After 50 Hands?',
      answer: `About ${STAT.v50} Points Either Way. A True 25% Player Can Easily Show 13% Or 37%. The Margin Is About ${STAT.v100} Points At 100 Hands, ${STAT.v500} At 500 And ${STAT.v1000} At 1,000. So 50 Hands Can Separate A Very Tight Player From A Very Loose One, But Not A 22 From A 28.`,
    },
    {
      question: 'Why Does A 3-Bet Number Take So Much Longer?',
      answer: `It Counts Only Hands Where The Player Could 3-Bet. After 100 Of Those Chances, An 8% Stat Still Has A Margin Of About ${STAT.t100} Points. Look At The Chances, Not The Total Hands.`,
    },
    {
      question: 'How Were Those Margins Calculated?',
      answer: 'They Are 95% Intervals: 1.96 Times The Square Root Of P Times (1 Minus P) Divided By The Number Of Chances. You Can Check Them With Any Calculator. They Assume The Player Does Not Change Style.',
    },
  ],
  cluster: [
    { href: '/guides/arena-stats', label: 'Read The Smarter HUD' },
    { href: '/guides/articles/preflop-hud', label: 'Preflop HUD Numbers' },
    { href: '/guides/articles/postflop-hud', label: 'Postflop HUD Numbers' },
    { href: '/tools/winrate-confidence-calculator', label: 'Winrate Confidence Calculator' },
  ],
});
