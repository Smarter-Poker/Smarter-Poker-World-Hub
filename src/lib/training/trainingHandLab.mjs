// Pure practice only. Hands replay from the same seed, even when a different
// action is chosen. The UI receives visible cards and legal choices only.
import evaluator from '../poker-engine/HandEvaluator.js';
import cards from '../poker-engine/cards.js';

const STREETS = ['Preflop', 'Flop', 'Turn', 'River'];
const SHOWN = [0, 3, 4, 5];
const RANKS_ES = ['', 'Carta alta', 'Pareja', 'Doble pareja', 'Trío', 'Escalera', 'Color', 'Full', 'Póquer', 'Escalera de color'];

function stackFor(id, index) {
  if (['mtt-001', 'mtt-008', 'mtt-016', 'mtt-019', 'mtt-021'].includes(id)) return [16, 24, 20][index];
  if (id.startsWith('spins-') || id === 'cash-010') return [40, 30, 48][index];
  if (id === 'cash-009' || id === 'mtt-007') return [400, 320, 500][index];
  if (id.startsWith('mtt-') || ['tournament-prep', 'final-table-sim'].includes(id)) return [60, 80, 50][index];
  return [200, 160, 240][index];
}

function deal(id, number) {
  // Reproducible shuffle for these ungraded examples only.
  let seed = number;
  for (const c of id) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
  function next() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const n = id === 'cash-005' ? 4 : 2;
  const leads = [0, ...Array.from({ length: 3 }, () => [0, 0, 0.5, 1][Math.floor(next() * 4)])];
  if (id === 'cash-011') leads[1] = 0.5;
  if (id === 'cash-002') leads[1] = 0;
  if (id === 'cash-013') { leads[1] = 0; leads[2] = 0.5; }
  if (id === 'cash-015') leads[3] = 1.5;
  if (['cash-003', 'cash-012', 'adv-012', 'bluff-catcher'].includes(id)) leads[3] = number % 2 ? 1 : 0.5;
  if (['cash-004', 'mtt-024'].includes(id)) leads[3] = 0;
  if (id === 'mtt-024') leads[1] = leads[2] = 0;
  return {
    stack: stackFor(id, number % 3), hero: deck.slice(0, n), rival: deck.slice(n, 2 * n),
    board: deck.slice(2 * n, 2 * n + 5), leads, loose: next() < 0.5,
  };
}

export function bestPracticeHand(hole, board, lang) {
  if (board.length < 3) return null;
  const result = hole.length === 4
    ? evaluator.evaluateOmaha(hole, board)
    : evaluator.evaluateHoldem([...hole, ...board]);
  return {
    score: result.score, category: result.category,
    name: lang === 'es' ? RANKS_ES[result.category] : result.categoryName,
    five: result.bestCards.map(cards.cardToString),
  };
}

function options({ street, pot, price, left, plo, shove }, es) {
  const actions = [];
  const committed = street === 0 ? 1 : 0;
  if (price) {
    actions.push({ id: 'fold', cost: 0, label: es ? 'Retirarse' : 'Fold' });
    actions.push({ id: 'call', cost: price, label: (es ? 'Pagar ' : 'Call ') + price });
  } else {
    actions.push({ id: 'check', cost: 0, label: es ? 'Pasar' : 'Check' });
  }
  if (left > price) {
    const potCost = pot + 2 * price;
    const target = shove ? left : plo || !street ? potCost : price ? price * 2 : Math.ceil(pot / 2);
    const cost = Math.min(left, target);
    const label = cost === left ? (es ? 'Todo ' : 'All In ')
      : price ? (es ? 'Subir a ' : 'Raise to ') : (es ? 'Apostar ' : 'Bet ');
    actions.push({ id: price ? 'raise' : 'bet', cost, label: label + (cost + committed) });
  }
  return actions;
}

function feedback(step, es) {
  const { action, cost, price, pot, response } = step;
  if (action === 'fold') return es
    ? 'Te retiraste sin invertir más. Ya no puedes ganar el bote.'
    : 'You folded without adding chips and gave up your chance to win the pot.';
  if (action === 'check') return es
    ? 'Ambos pasaron. El bote se mantuvo en ' + pot + '.'
    : 'Both checked. The pot stayed at ' + pot + '.';
  if (action === 'call') {
    const total = pot + price;
    const fraction = (price * 100 / total).toFixed(1) + '%';
    return es
      ? 'Pagaste ' + price + ' de un bote final de ' + total + ' en esta ronda (' + fraction + ').'
      : 'You called ' + price + ', or ' + fraction + ' of the ' + total + ' in the pot after calling.';
  }
  if (response === 'fold') return es
    ? 'El rival se retiró. Recibes el bote y recuperas la parte sin igualar.'
    : 'Your opponent folded. You take the pot and get the unmatched amount back.';
  return es
    ? 'Añadiste ' + cost + '. El rival pagó ' + (cost - price) + '. El bote llegó a ' + (pot + 2 * cost - price) + '.'
    : 'You added ' + cost + '. Your opponent called ' + (cost - price) + ', bringing the pot to ' + (pot + 2 * cost - price) + '.';
}

// Closed betting rounds always have equal contributions. There are no side
// pots, antes, rake or prizes. After an all-in call, run out the remaining board.
export function practiceTable(id, number = 0, moves = [], lang = 'en') {
  if (!id || !Number.isSafeInteger(number) || number < 0 || !Array.isArray(moves)) return null;
  const es = lang === 'es';
  const { stack, hero, rival, board, leads, loose } = deal(id, number);
  const plo = hero.length === 4;
  const history = [];
  let matched = 0;
  let street = 0;
  let outcome = null;
  let change = 0;
  let pot = 0;
  let left = stack;
  let opponentLeft = stack;
  let choices = [];
  let price = 0;
  while (street < 4) {
    const prior = street ? 0 : 1;
    const lead = street ? Math.min(stack - matched, Math.max(leads[street] ? 2 : 0, Math.ceil(2 * matched * leads[street]))) : 2;
    price = lead - prior;
    pot = matched * 2 + lead + prior;
    left = stack - matched - prior;
    opponentLeft = stack - matched - lead;
    choices = options({ street, pot, price, left, plo, shove: !street && ['mtt-001','mtt-016'].includes(id) }, es);
    if (moves.length === street) break;
    const action = moves[street];
    const choice = choices.find(item => item.id === action);
    if (!choice) return null;
    const cost = choice.cost;
    const extra = cost - price;
    // Deliberately simple practice script. A tighter opponent releases
    // high card to a postflop bet or raise. Never inspect the next street.
    const releases = street > 0 && extra > 0 && !loose
      && bestPracticeHand(rival, board.slice(0, SHOWN[street]), lang).category === 1;
    const step = {
      street: STREETS[street], action, label: choice.label, cost, pot, price,
      response: releases ? 'fold' : extra > 0 ? 'call' : street === 0 && action === 'call' ? 'check' : null,
    };
    history.push({ ...step, feedback: feedback(step, es) });
    if (action === 'fold' || releases) {
      outcome = releases ? 'rivalFold' : 'fold';
      change = releases ? matched + lead : -(matched + prior);
      break;
    }
    matched += prior + cost;
    street = matched === stack ? 4 : street + 1;
  }
  if (moves.length !== history.length) return null;
  const showdown = street === 4;
  const shown = board.slice(0, showdown ? 5 : SHOWN[street]);
  const made = bestPracticeHand(hero, shown, lang);
  const other = showdown ? bestPracticeHand(rival, shown, lang) : null;
  if (showdown) {
    const sign = Math.sign(made.score - other.score);
    outcome = sign === 0 ? 'tie' : sign > 0 ? 'win' : 'loss';
    change = sign * matched;
  }
  return {
    street: showdown ? (es ? 'Manos finales' : 'Showdown') : STREETS[street],
    stack, plo, hero: hero.map(cards.cardToString), board: shown.map(cards.cardToString),
    rival: showdown ? rival.map(cards.cardToString) : null, made, other,
    history, outcome, change, choices: outcome ? [] : choices,
    pot: outcome ? 0 : pot, price: outcome ? 0 : price,
    left: outcome ? stack + change : left,
    opponentLeft: outcome ? stack - change : opponentLeft,
  };
}

// Every question follows the player's actual branch. No hand-strength
// estimate or strategy recommendation is inferred from a price.
export function practiceQuestion(table, number, lang = 'en') {
  const { price, left, pot, choices, outcome, history, hero, board } = table;
  if (outcome) return null;
  const es = lang === 'es';
  const aggressive = choices.find(item => item.id === 'raise' || item.id === 'bet');
  const variations = [];
  if (price) {
    const total = pot + price;
    const ratio = (a, b) => (100 * a / b).toFixed(1) + '%';
    variations.push([
      es ? '¿Qué porcentaje del bote tras pagar representa tu pago?' : 'What Share of the Pot After Calling Is Your Call?',
      ratio(price, total), ratio(price, pot), price + ' ÷ (' + pot + ' + ' + price + ') × 100',
    ]);
    variations.push([
      es ? '¿Cuántas fichas te quedarán si pagas?' : 'How Many Chips Will You Have Left After Calling?',
      left - price, left, left + ' − ' + price,
    ]);
  }
  if (aggressive) {
    const { label, cost } = aggressive;
    variations.push([
      es ? label + '. ¿Qué bote habrá si el rival paga?' : label + '. How Big Is the Pot If Called?',
      pot + 2 * cost - price, pot + cost, pot + ' + ' + cost + ' + ' + (cost - price),
    ]);
    variations.push([
      es ? label + '. ¿Cuántas fichas te quedarán?' : label + '. How Many Chips Will You Have Left?',
      left - cost, left - price, left + ' − ' + cost,
    ]);
  }
  if (board.length) {
    const unseen = 52 - hero.length - board.length;
    variations.push([
      es ? '¿Cuántas cartas no ves, incluidas las del rival?' : 'How Many Cards Are Unseen, Including Your Opponent’s?',
      unseen, unseen - hero.length, '52 − ' + hero.length + ' − ' + board.length,
    ]);
  }
  const key = number + history.length + hero[0].charCodeAt(0);
  const [question, value, alternate, formula] = variations[key % variations.length];
  const answer = String(value);
  const options = [answer, String(alternate)];
  if ((pot + key + hero[1].charCodeAt(0)) % 2) options.reverse();
  return { question, answer, choices: options, why: formula + ' = ' + answer };
}
