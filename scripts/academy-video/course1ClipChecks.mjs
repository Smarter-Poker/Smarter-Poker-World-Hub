/**
 * Pure checks of what a Course 1 clip script puts on screen, shared by the
 * renderer and scripts/ci/check-academy-clips.mjs:
 *
 *   - the 13x13 starting-hand chart's cell names;
 *   - a five-card poker hand evaluator, so a showdown scene's "One Pair" and
 *     its winner are computed from the cards drawn, not trusted;
 *   - every sum written on screen ("20 / 60 = 33.3%", "25 + 15 + 4 = 44").
 */

export const HAND_MATRIX_RANKS = Object.freeze(['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2']);

/** The hand in row r, column c of the chart: pairs on the diagonal, suited above it, offsuit below. */
export function matrixHandName(r, c) {
  const hi = HAND_MATRIX_RANKS[Math.min(r, c)];
  const lo = HAND_MATRIX_RANKS[Math.max(r, c)];
  if (r === c) return hi + lo;
  return hi + lo + (c > r ? 's' : 'o');
}

export const MATRIX_HANDS = Object.freeze(new Set(HAND_MATRIX_RANKS.flatMap((_, r) => HAND_MATRIX_RANKS.map((__, c) => matrixHandName(r, c)))));

const RANK_VALUE = Object.freeze({ 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, T: 10, J: 11, Q: 12, K: 13, A: 14 });
export const CARD_CODE = /^(?:[2-9]|T|J|Q|K|A)[shdc]$/;

export const HAND_CATEGORIES = Object.freeze([
  'High Card', 'One Pair', 'Two Pair', 'Three Of A Kind', 'Straight', 'Flush', 'Full House', 'Four Of A Kind', 'Straight Flush', 'Royal Flush',
]);

/** Score of exactly five cards: [category index, ...tie-break ranks], comparable element by element. */
export function scoreFive(cards) {
  if (cards.length !== 5) throw new Error('a poker hand is exactly five cards');
  const ranks = cards.map((c) => RANK_VALUE[c[0]]).sort((a, b) => b - a);
  const flush = new Set(cards.map((c) => c[1])).size === 1;
  const distinct = [...new Set(ranks)];
  let straightHigh = 0;
  if (distinct.length === 5) {
    if (ranks[0] - ranks[4] === 4) straightHigh = ranks[0];
    else if (ranks.join() === '14,5,4,3,2') straightHigh = 5;
  }
  const groups = distinct.map((r) => [ranks.filter((x) => x === r).length, r]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const shape = groups.map((g) => g[0]).join('');
  const order = groups.map((g) => g[1]);
  if (straightHigh && flush) return [straightHigh === 14 ? 9 : 8, straightHigh];
  if (shape === '41') return [7, ...order];
  if (shape === '32') return [6, ...order];
  if (flush) return [5, ...ranks];
  if (straightHigh) return [4, straightHigh];
  if (shape === '311') return [3, ...order];
  if (shape === '221') return [2, ...order];
  if (shape === '2111') return [1, ...order];
  return [0, ...ranks];
}

export function compareScores(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}

/** The best five-card score from five, six or seven cards. */
export function bestScore(cards) {
  if (cards.length < 5) throw new Error('need at least five cards');
  let best = null;
  const pick = (start, chosen) => {
    if (chosen.length === 5) {
      const score = scoreFive(chosen);
      if (!best || compareScores(score, best) > 0) best = score;
      return;
    }
    for (let i = start; i < cards.length; i += 1) pick(i + 1, [...chosen, cards[i]]);
  };
  pick(0, []);
  return best;
}

export const categoryOf = (score) => HAND_CATEGORIES[score[0]];

/**
 * Problems on one `hands` visual. A row with `makes` is evaluated: its own
 * five cards, or its private cards with the visual's `board`. `wins: true`
 * must mark exactly the best evaluated rows (several when they tie).
 */
export function handsVisualProblems(where, v) {
  const problems = [];
  const board = v.board || [];
  const scored = [];
  const dealt = [...board];
  for (const row of v.rows) {
    for (const code of row.cards) if (!CARD_CODE.test(code)) problems.push(`${where} "${row.label}": ${code} is not a card`);
    if (row.isBoard) {
      if (row.cards.join() !== board.join()) problems.push(`${where} "${row.label}": the board row differs from the board the hands are judged on`);
      continue;
    }
    if (board.length) dealt.push(...row.cards);
    if (!row.makes) {
      if (row.wins) problems.push(`${where} "${row.label}": a winner needs the hand it makes`);
      continue;
    }
    const all = [...row.cards, ...board];
    if (all.length < 5 || all.some((c) => !CARD_CODE.test(c))) { problems.push(`${where} "${row.label}": cannot judge ${all.length} cards`); continue; }
    if (new Set(all).size !== all.length) { problems.push(`${where} "${row.label}": a card appears twice`); continue; }
    const score = bestScore(all);
    if (categoryOf(score) !== row.makes) problems.push(`${where} "${row.label}": says ${row.makes} but the cards make ${categoryOf(score)}`);
    scored.push({ row, score });
  }
  if (board.length && new Set(dealt).size !== dealt.length) problems.push(`${where}: the same card is dealt twice`);
  if (scored.some((s) => s.row.wins !== undefined)) {
    const best = scored.reduce((b, s) => (!b || compareScores(s.score, b) > 0 ? s.score : b), null);
    for (const { row, score } of scored) {
      const isBest = compareScores(score, best) === 0;
      if (Boolean(row.wins) !== isBest) problems.push(`${where} "${row.label}": ${isBest ? 'has the best hand but is not marked the winner' : 'is marked the winner but does not have the best hand'}`);
    }
  }
  return problems;
}

/** Every string a visual prints. */
export function visualTexts(v) {
  const out = [];
  const push = (...values) => values.forEach((value) => { if (typeof value === 'string' && value) out.push(value); });
  if (v.type === 'table') { push(v.pot, v.note); v.seats.forEach((s) => push(s.name, s.action)); }
  if (v.type === 'buttons' || v.type === 'tiles') v.items.forEach((item) => push(item.label, item.sub, item.value));
  if (v.type === 'list') push(...v.items);
  if (v.type === 'formula') push(...v.lines);
  if (v.type === 'cards') v.groups.forEach((g) => push(g.label));
  if (v.type === 'hands') v.rows.forEach((r) => push(r.label, r.note));
  return out;
}

const NUMBER = '\\d[\\d,]*(?:\\.\\d+)?';
const SUM = new RegExp(`(${NUMBER}(?:\\s+[+\\-x/]\\s+${NUMBER})+)\\s+=\\s+(${NUMBER})(\\s?%)?`, 'g');

function evaluate(expression) {
  const tokens = expression.trim().split(/\s+/);
  const terms = [];
  let product = Number(tokens[0].replace(/,/g, ''));
  let sign = 1;
  for (let i = 1; i < tokens.length; i += 2) {
    const op = tokens[i];
    const n = Number(tokens[i + 1].replace(/,/g, ''));
    if (op === 'x') product *= n;
    else if (op === '/') product /= n;
    else { terms.push(sign * product); sign = op === '-' ? -1 : 1; product = n; }
  }
  terms.push(sign * product);
  return terms.reduce((a, b) => a + b, 0);
}

/** Every sum written in a text that does not add up. "a / b = N%" is read as a percentage. */
export function sumProblems(where, text) {
  const problems = [];
  for (const m of String(text).matchAll(SUM)) {
    const [, expression, shown, percent] = m;
    let value = evaluate(expression);
    if (percent && expression.includes('/')) value *= 100;
    const decimals = (shown.split('.')[1] || '').length;
    const said = Number(shown.replace(/,/g, ''));
    if (Math.abs(value - said) > 0.5 * 10 ** -decimals + 1e-9) {
      problems.push(`${where}: "${m[0]}" is wrong, ${expression.trim()} is ${Number(value.toFixed(3))}${percent ? '%' : ''}`);
    }
  }
  return problems;
}

/** Problems on every non-table visual of one script: sums, showdowns, chart marks, card codes. */
export function screenProblems(slug, script) {
  const problems = [];
  script.frames.forEach((frame, f) => {
    const where = `${slug} frame ${f + 1} (${frame.step})`;
    frame.visuals.forEach((v) => {
      for (const text of visualTexts(v)) problems.push(...sumProblems(where, text));
      if (v.type === 'hands') problems.push(...handsVisualProblems(where, v));
      if (v.type === 'matrix') {
        for (const m of v.mark || []) if (!MATRIX_HANDS.has(m.hand)) problems.push(`${where}: ${m.hand} is not a hand on the chart`);
      }
      if (v.type === 'cards') {
        for (const g of v.groups) for (const code of g.cards) if (!CARD_CODE.test(code)) problems.push(`${where}: ${code} is not a card`);
        // `makes` on a group names the hand its own cards make; on the visual, the hand all its groups make together.
        const claims = [...v.groups.filter((g) => g.makes).map((g) => [g.makes, g.cards, g.label]), ...(v.makes ? [[v.makes, v.groups.flatMap((g) => g.cards), 'all its cards']] : [])];
        for (const [makes, cards, label] of claims) {
          if (cards.length < 5 || cards.length > 7 || new Set(cards).size !== cards.length || cards.some((c) => !CARD_CODE.test(c))) { problems.push(`${where} "${label}": cannot judge these cards`); continue; }
          const made = categoryOf(bestScore(cards));
          if (made !== makes) problems.push(`${where} "${label}": says ${makes} but the cards make ${made}`);
        }
      }
      if (v.type === 'table') {
        const cards = [...(v.board || []), ...v.seats.flatMap((s) => s.heroCards || [])];
        for (const code of cards) if (!CARD_CODE.test(code)) problems.push(`${where}: ${code} is not a card`);
        if (new Set(cards).size !== cards.length) problems.push(`${where}: the same card is on the table twice`);
      }
    });
  });
  return problems;
}
