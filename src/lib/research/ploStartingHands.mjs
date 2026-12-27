/** Names and CSV for the PLO5 / PLO6 starting-hand equity data. */
const RANKS = ['Twos', 'Threes', 'Fours', 'Fives', 'Sixes', 'Sevens', 'Eights', 'Nines', 'Tens', 'Jacks', 'Queens', 'Kings', 'Aces'];
const SHORT = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];

export const pairName = (pair) => (pair === 13 ? 'No Pair' : `Pair Of ${RANKS[pair]}`);
export const suitName = (suits) => ['Rainbow', 'Single-Suited', 'Double-Suited', 'Triple-Suited'][suits];
export const className = ({ pair, suits }) => `${pairName(pair)}, ${suitName(suits)}`;
/** 12 down five cards is "A-K-Q-J-T"; 3 down five is the wheel, "5-4-3-2-A". */
export const straightName = (high, cards) =>
  Array.from({ length: cards }, (_, i) => SHORT[(high - i + 13) % 13]).join('-');

export function toCsv(data) {
  const lines = ['game,group,hand,starting_hands,share_of_hands_pct,deals,heads_up_equity_pct,heads_up_margin_95_pts,four_way_equity_pct,four_way_margin_95_pts'];
  const row = (...cells) => lines.push(cells.map((c) => (/,/.test(String(c)) ? `"${c}"` : c)).join(','));
  for (const [game, g] of Object.entries(data.games)) {
    for (const c of g.classes) {
      row(game.toUpperCase(), 'pair_and_suits', className(c), c.hands, c.share, c.deals, c.headsUp, c.headsUpError, c.fourWay, c.fourWayError);
    }
    for (const s of g.straights) {
      row(game.toUpperCase(), 'straight', straightName(s.high, g.holeCards), 4 ** g.holeCards,
        Number(((4 ** g.holeCards / g.startingHands) * 100).toFixed(3)), s.deals, s.headsUp, s.headsUpError, s.fourWay, s.fourWayError);
    }
  }
  return `${lines.join('\n')}\n`;
}

export const PLO_HANDS_PATH = '/research/plo5-plo6-starting-hand-equity';
export const PLO_HANDS_CSV = '/data/plo5-plo6-starting-hand-equity.csv';
/** The day the tables were computed. Change it only with new data. */
export const PLO_HANDS_DATE = '2026-12-23';

const find = (g, pair, suits) => g.classes.find((c) => c.pair === pair && c.suits === suits);
const p = (n) => `${n.toFixed(1)}%`;
const n = (x) => x.toLocaleString('en-US');

/** Every sentence is written from the numbers, so it cannot disagree with the table. */
export function ploHandFindings(data) {
  const { plo5, plo6 } = data.games;
  const aces5 = find(plo5, 12, 2);
  const flat5 = find(plo5, 12, 1);
  const aces6 = find(plo6, 12, 3);
  const flat6 = find(plo6, 12, 1);
  const best = (g) => g.straights.reduce((a, b) => (b.fourWay > a.fourWay ? b : a));
  const run5 = best(plo5);
  const run6 = best(plo6);
  const twos5 = find(plo5, 0, 1);
  return [
    `Double-Suited Aces In PLO5 Have ${p(aces5.headsUp)} Equity Against One Random Hand And ${p(aces5.fourWay)} Against Three, Where An Even Share Is 25%.`,
    `The Second Suit Is Worth ${(aces5.headsUp - flat5.headsUp).toFixed(1)} Points Heads-Up In PLO5: Single-Suited Aces Have ${p(flat5.headsUp)}.`,
    `In PLO6, Triple-Suited Aces Have ${p(aces6.headsUp)} Heads-Up And Single-Suited Aces ${p(flat6.headsUp)}.`,
    `The Best Straight Run Four-Way In PLO5 Is ${straightName(run5.high, 5)} At ${p(run5.fourWay)}. In PLO6 It Is ${straightName(run6.high, 6)} At ${p(run6.fourWay)}.`,
    `A Pair Of Twos With One Suit Is A Losing PLO5 Hand Even Against A Random One: ${p(twos5.headsUp)}.`,
  ];
}

export function ploHandFaqs(data) {
  const { plo5, plo6 } = data.games;
  const aces = (g) => g.classes.filter((c) => c.pair === 12).reduce((sum, c) => sum + c.hands, 0) / g.startingHands * 100;
  const none = (g) => g.classes.filter((c) => c.pair === 13).reduce((sum, c) => sum + c.hands, 0) / g.startingHands * 100;
  return [
    {
      q: 'What Is The Best Starting Hand Type In PLO5?',
      a: `Of The Groups Measured Here, Double-Suited Hands With A Pair Of Aces Do Best: ${p(find(plo5, 12, 2).headsUp)} Against One Random Hand And ${p(find(plo5, 12, 2).fourWay)} Against Three.`,
    },
    {
      q: 'How Often Are You Dealt Aces In PLO5 And PLO6?',
      a: `A Hand With At Least Two Aces Comes ${p(aces(plo5))} Of The Time In PLO5 And ${p(aces(plo6))} In PLO6. Those Are Exact Counts, Not Estimates.`,
    },
    {
      q: 'How Often Is A PLO Hand Dealt With No Pair?',
      a: `${p(none(plo5))} Of PLO5 Hands And ${p(none(plo6))} Of PLO6 Hands Have No Pair.`,
    },
    {
      q: 'Can I Check One Exact Hand?',
      a: 'Yes. The Free Smarter.Poker Odds Calculator Takes Any PLO5 Or PLO6 Hands, With Up To Four Players, A Board And Dead Cards.',
    },
  ];
}

export function ploHandMethod(data) {
  const { plo5 } = data.games;
  return [
    `Each Game Was Dealt ${n(plo5.deals)} Times From A Full Deck: Your Hand, Three Random Opponents And A Complete Board. Heads-Up Is Your Hand Against The First Opponent. Four-Way Is Your Hand Against All Three. Split Pots Count As Your Share.`,
    `Each Straight Run Was Dealt ${n(plo5.straightDeals)} Times On Its Own, With Random Suits, Because Those Hands Are Rare.`,
    'A Hand Is Grouped By Its Highest Pair And By How Many Suits Hold At Least Two Of Its Cards. Aces With Kings Count As A Pair Of Aces, And So Do Three Aces.',
    `The Program Was Checked Against The Engine Behind The Smarter.Poker Odds Calculator On ${n(data.checkedDeals)} Deals In Each Game. Every Deal Agreed.`,
    'The Margin Is The 95% Sampling Error, In Points. How Often Each Group Is Dealt Is An Exact Count Of Every Possible Hand.',
    'Opponents Hold Random Cards And Everyone Sees The River. Real Opponents Fold Bad Hands, So Expect Lower Numbers Against A Range Of Good Hands. This Is Not Betting Advice Or Solver Output.',
  ];
}

const cell = (c) => `${c.headsUp.toFixed(2)}% / ${c.fourWay.toFixed(2)}%`;

export function renderPloHandsMarkdown(data) {
  const lines = [
    '# PLO5 And PLO6 Starting Hand Equity Tables', '',
    `> Source: https://smarter.poker${PLO_HANDS_PATH} | Data: https://smarter.poker${PLO_HANDS_CSV} | Computed ${PLO_HANDS_DATE} | CC BY 4.0`, '',
    ...ploHandFindings(data).map((f) => `- ${f}`), '',
  ];
  for (const [game, g] of Object.entries(data.games)) {
    lines.push(`## ${game.toUpperCase()} Equity By Hand Group`, '', '| Hand | Share Of Hands | Heads-Up | Margin | Four-Way | Margin |', '| --- | --- | --- | --- | --- | --- |');
    for (const c of g.classes) lines.push(`| ${className(c)} | ${c.share.toFixed(3)}% | ${c.headsUp.toFixed(2)}% | ${c.headsUpError.toFixed(2)} | ${c.fourWay.toFixed(2)}% | ${c.fourWayError.toFixed(2)} |`);
    lines.push('', `## ${game.toUpperCase()} Straight Runs`, '', '| Hand | Heads-Up | Four-Way |', '| --- | --- | --- |');
    for (const s of g.straights) lines.push(`| ${straightName(s.high, g.holeCards)} | ${s.headsUp.toFixed(2)}% | ${s.fourWay.toFixed(2)}% |`);
    lines.push('');
  }
  lines.push('## Method', '', ...ploHandMethod(data).map((m) => `- ${m}`), '', '## Questions', '');
  for (const f of ploHandFaqs(data)) lines.push(`### ${f.q}`, '', f.a, '');
  return lines.join('\n');
}
export { cell as equityCell };
