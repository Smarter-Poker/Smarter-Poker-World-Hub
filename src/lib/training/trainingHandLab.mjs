// Pure practice only. Hands replay from the same seed, even when a different
// action is chosen. The UI receives visible cards and legal choices only.
import evaluator from '../poker-engine/HandEvaluator.js';
import cards from '../poker-engine/cards.js';
import pots from '../poker-engine/PotCalculator.js';

export const labText = lang => (en, es, pt) => lang === 'pt' ? pt : lang === 'es' ? es : en;
const ROTATION = ['holdem', 'plo', 'plo5'];
const RANKS_PT = ['', 'Carta alta', 'Um par', 'Dois pares', 'Trinca', 'Sequência', 'Flush', 'Full house', 'Quadra', 'Straight flush'];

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

function deal(id, number, variant) {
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
  // Keep both original pockets and the runout fixed. Draw any additional
  // Omaha cards from the unused tail so a variant switch never moves the board.
  const n = id === 'cash-005' ? 4 : 2;
  const count = variant === 'plo5' ? 5 : variant === 'plo' ? 4 : 2;
  const extra = deck.slice(2 * n + 5);
  const pocket = (offset, parity) => [
    ...deck.slice(offset, offset + n), ...extra.filter((_, i) => i % 2 === parity),
  ].slice(0, count);
  const leads = [0, ...Array.from({ length: 3 }, () => [0, 0, 0.5, 1][Math.floor(next() * 4)])];
  if (id === 'cash-011') leads[1] = 0.5;
  if (id === 'cash-002') leads[1] = 0;
  if (id === 'cash-013') { leads[1] = 0; leads[2] = 0.5; }
  if (id === 'cash-015') leads[3] = 1.5;
  if (['cash-003', 'cash-012', 'adv-012', 'bluff-catcher'].includes(id)) leads[3] = number % 2 ? 1 : 0.5;
  if (['cash-004', 'mtt-024'].includes(id)) leads[3] = 0;
  if (id === 'mtt-024') leads[1] = leads[2] = 0;
  return {
    stack: stackFor(id, number % 3), hero: pocket(0, 0), rival: pocket(n, 1), third: deck.slice(-count),
    board: deck.slice(2 * n, 2 * n + 5), leads, loose: next() < 0.5,
  };
}

export function bestPracticeHand(hole, board, lang) {
  if (board.length < 3) return null;
  const result = hole.length >= 4
    ? evaluator.evaluateOmaha(hole, board)
    : evaluator.evaluateHoldem([...hole, ...board]);
  return {
    score: result.score, category: result.category,
    name: labText(lang)(result.categoryName, RANKS_ES[result.category], RANKS_PT[result.category]),
    five: result.bestCards.map(cards.cardToString),
  };
}

function options({ street, pot, price, left, maxCost, committed, plo, shove }, t) {
  const actions = [];
  if (price) {
    actions.push({ id: 'fold', cost: 0, label: t('Fold', 'Retirarse', 'Desistir') });
    actions.push({ id: 'call', cost: price, label: t('Call ', 'Pagar ', 'Pagar ') + price });
  } else {
    actions.push({ id: 'check', cost: 0, label: t('Check', 'Pasar', 'Passar') });
  }
  // maxCost caps matched contributions, not the size a player may announce.
  // A covering player can still bet the legal minimum into a live short stack.
  // Only the bettor's own all-in permits an incomplete bet or raise.
  const minAdditional = price + Math.max(2, price);
  if (maxCost > price) {
    const potCost = pot + 2 * price;
    const target = shove && !plo ? maxCost : plo || !street ? potCost : price ? price * 2 : Math.ceil(pot / 2);
    const cost = Math.min(maxCost, target);
    const wager = Math.min(left, Math.max(minAdditional, cost));
    const label = wager === left ? t('All In ', 'Todo ', 'All-in ')
      : price ? t('Raise to ', 'Subir a ', 'Aumentar para ') : t('Bet ', 'Apostar ', 'Apostar ');
    actions.push({ id: price ? 'raise' : 'bet', cost, wager, refund: wager - cost, label: label + (wager + committed) });
  }
  return actions;
}

function feedback(step, t) {
  const { action, cost, price, pot, response } = step;
  if (action === 'fold') return t(
    'You folded without adding chips and gave up your chance to win the pot.',
    'Te retiraste sin invertir más. Ya no puedes ganar el bote.',
    'Você desistiu sem investir mais fichas e não pode ganhar o pote.');
  if (action === 'check') return t('Everyone checked. The pot stayed at ',
    'Todos pasaron. El bote se mantuvo en ', 'Todos passaram. O pote ficou em ') + pot + '.';
  if (step.refund) {
    const total = step.total ?? pot + 2 * cost - price;
    const returned = t('Uncalled chips returned', 'Se devuelve la parte no igualada', 'Devolução da parte não paga') + ' (' + step.refund + ')';
    if (response === 'fold') return t('Opponent folded. ', 'El rival se retiró. ', 'O adversário desistiu. ') + returned + '.';
    return returned + t('. You added ', '. Añadiste ', '. Você colocou ') + cost +
      t('. After calls the pot is ', '. Tras los pagos el bote es de ', '. Após os pagamentos o pote tem ') + total + '.';
  }
  if (step.total) return t('You added ', 'Añadiste ', 'Você colocou ') + cost
    + t('. After the calls, the pot is ', '. Tras los pagos, el bote es de ', '. Após os pagamentos, o pote tem ') + step.total + '.';
  if (action === 'call') {
    const total = pot + price;
    const fraction = (price * 100 / total).toFixed(1) + '%';
    return t('You called ' + price + ', or ' + fraction + ' of the ' + total + ' in the pot after calling.',
      'Pagaste ' + price + ' de un bote final de ' + total + ' en esta ronda (' + fraction + ').',
      'Você pagou ' + price + ' de um pote de ' + total + ' nesta rodada (' + fraction + ').');
  }
  return t('You added ', 'Añadiste ', 'Você colocou ') + cost
    + t('. Your opponent called ', '. El rival pagó ', '. O adversário pagou ') + (cost - price)
    + t(', bringing the pot to ', '. El bote llegó a ', '. O pote chegou a ') + (pot + 2 * cost - price) + '.';
}

// Seat IDs are always 0 = learner, 1 = first opponent, 2 = small blind.
// Giving the evaluator the seats clockwise left of the button also resolves
// odd chips in ties. Folded contributions stay in the pot.
function settleThree(invested, hands, bb, folded) {
  const calculator = new pots.PotCalculator();
  invested.forEach((amount, i) => calculator.addContribution(i, amount));
  if (folded) calculator.markFolded(0);
  const order = bb ? [2, 0, 1] : [2, 1, 0];
  const rankings = order.filter(i => i || !folded).map(i => ({ playerId: i, handScore: hands[i].score }));
  const result = calculator.distribute(rankings);
  return {
    paid: invested.map((_, i) => result.payouts.get(i) || 0),
    pots: result.pots.map(({ pot, winners }) => ({ ...pot, winners })),
  };
}

// In this practice line the blinds are 1/2. When the learner is the big
// blind, the button opens to four and the small blind calls. The opponents
// check or call thereafter, checking down if the learner folds or is all in.
function threeWay({ game, variant, seat, stack, opponentStack, thirdStack, moves, lang, deal }) {
  const { hero, rival, third, board } = deal;
  const t = labText(lang);
  const bb = seat === 'bb';
  const plo = variant !== 'holdem';
  const stacks = [stack, opponentStack, thirdStack];
  const invested = bb ? [2, 4, 4] : [0, 2, 1];
  const effective = Math.min(stack, Math.max(opponentStack, thirdStack));
  const history = [];
  let folded = false;
  let choices = [];
  let price = 2;
  let sum = invested.reduce((a, b) => a + b);
  while (!folded && history.length < 4 && invested[0] < effective) {
    const street = history.length;
    price = street ? 0 : 2;
    choices = options({
      street, pot: sum, price, left: stack - invested[0], maxCost: effective - invested[0],
      committed: street ? 0 : invested[0], plo, shove: false,
    }, t);
    // A call can be partial. Each player matches only to their stack.
    for (const choice of choices) {
      if (choice.id === 'fold') continue;
      const total = invested[0] + choice.cost;
      choice.after = stacks.map(limit => Math.min(limit, total));
    }
    if (moves.length === street) break;
    const choice = choices.find(option => option.id === moves[street]);
    if (!choice) return null;
    folded = choice.id === 'fold';
    if (folded) {
      // The small blind completes if the button folds before opening.
      if (!bb) invested[2] = 2;
    } else {
      invested.splice(0, 3, ...choice.after);
    }
    const step = {
      street: STREETS[street], action: choice.id, label: choice.label, cost: choice.cost, price,
      wager: choice.wager ?? choice.cost, refund: choice.refund ?? 0,
      pot: sum, total: invested.reduce((a, b) => a + b),
    };
    history.push({ ...step, feedback: feedback(step, t) });
    sum = step.total;
  }
  if (history.length !== moves.length) return null;
  const done = folded || history.length === 4 || invested[0] === effective;
  const shown = board.slice(0, done ? 5 : SHOWN[history.length]);
  const made = folded ? null : bestPracticeHand(hero, shown, lang);
  const other = done ? bestPracticeHand(rival, shown, lang) : null;
  const last = done ? bestPracticeHand(third, shown, lang) : null;
  const result = done ? settleThree(invested, [made, other, last], bb, folded) : null;
  const remaining = stacks.map((initial, i) => initial - invested[i] + (result?.paid[i] || 0));
  const change = done ? remaining[0] - stack : 0;
  return {
    players: 3, game, variant, seat, stack, opponentStack, thirdStack, effective, plo,
    street: done ? t('Showdown', 'Manos finales', 'Confronto final') : STREETS[history.length],
    hero: hero.map(cards.cardToString), board: shown.map(cards.cardToString),
    rival: done ? rival.map(cards.cardToString) : null, third: done ? third.map(cards.cardToString) : null,
    made, other, last, history, invested, pots: result?.pots || [], change,
    outcome: !done ? null : folded ? 'fold' : change === 0 ? 'tie' : change > 0 ? 'win' : 'loss',
    choices: done ? [] : choices, pot: done ? 0 : sum, price: done ? 0 : price,
    left: remaining[0], opponentLeft: remaining[1], thirdLeft: remaining[2],
  };
}

// Closed betting rounds always have equal contributions. There are no side
// pots, antes, rake or prizes. After an all-in call, run out the remaining board.
export function practiceTable(id, number = 0, moves = [], lang = 'en', setup = {}) {
  if (typeof id !== 'string' || !id || !Number.isSafeInteger(number) || number < 0 || !Array.isArray(moves)) return null;
  const t = labText(lang);
  if (!setup || typeof setup !== 'object' || Array.isArray(setup)) return null;
  const { seat = 'button', variant: game = id === 'cash-005' ? 'plo' : 'holdem', players = 2 } = setup;
  const variant = game === 'mixed' ? ROTATION[number % ROTATION.length] : game;
  if (players !== 2 && players !== 3) return null;
  if (!['button', 'bb'].includes(seat) || !ROTATION.includes(variant)) return null;
  const dealt = deal(id, number, variant);
  const { stack: initial, hero, rival, board, leads, loose } = dealt;
  const { stack = initial, opponentStack = initial, thirdStack = 5 } = setup;
  if (![stack, opponentStack, thirdStack].every(size => Number.isInteger(size) && size >= 4 && size <= 1000)) return null;
  if (players === 3) return threeWay({ game, variant, seat, stack, opponentStack, thirdStack, moves, lang, deal: dealt });
  const effective = Math.min(stack, opponentStack);
  const bb = seat === 'bb';
  const plo = hero.length >= 4;
  const history = [];
  let matched = 0;
  let street = 0;
  let outcome = null;
  let change = 0;
  let pot = 0;
  let left = stack;
  let opponentLeft = opponentStack;
  let choices = [];
  let price = 0;
  while (street < 4) {
    // In the big blind you face a button open to four, then act first
    // postflop. This opponent checks back if given the option.
    const prior = street ? 0 : bb ? 2 : 1;
    const canLead = !bb && (effective - matched >= 2 || effective === opponentStack);
    const fraction = canLead ? Math.min(leads[street], plo ? 1 : Infinity) : 0;
    const lead = street === 0 ? (bb ? 4 : 2)
      : fraction ? Math.min(effective - matched, Math.max(2, Math.ceil(2 * matched * fraction))) : 0;
    price = lead - prior;
    pot = matched * 2 + lead + prior;
    left = stack - matched - prior;
    opponentLeft = opponentStack - matched - lead;
    choices = options({
      street, pot, price, left, committed: prior, maxCost: effective - matched - prior,
      plo, shove: !street && ['mtt-001', 'mtt-016'].includes(id),
    }, t);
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
    const checksBack = bb ? action === 'check' : street === 0 && action === 'call';
    const step = {
      street: STREETS[street], action, label: choice.label, cost: releases ? price : cost, pot, price,
      wager: choice.wager ?? cost, refund: releases ? choice.wager - price : choice.refund ?? 0,
      response: releases ? 'fold' : extra > 0 ? 'call' : checksBack ? 'check' : null,
    };
    history.push({ ...step, feedback: feedback(step, t) });
    if (action === 'fold' || releases) {
      outcome = releases ? 'rivalFold' : 'fold';
      change = releases ? matched + lead : -(matched + prior);
      break;
    }
    matched += prior + cost;
    street = matched === effective ? 4 : street + 1;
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
    street: showdown ? t('Showdown', 'Manos finales', 'Confronto final') : STREETS[street],
    players, game, seat, variant, stack, opponentStack, effective, plo, hero: hero.map(cards.cardToString), board: shown.map(cards.cardToString),
    rival: showdown ? rival.map(cards.cardToString) : null, made, other,
    history, outcome, change, choices: outcome ? [] : choices,
    pot: outcome ? 0 : pot, price: outcome ? 0 : price,
    left: outcome ? stack + change : left,
    opponentLeft: outcome ? opponentStack - change : opponentLeft,
  };
}

// Every question follows the player's actual branch. No hand-strength
// estimate or strategy recommendation is inferred from a price.
export function practiceQuestion(table, number, lang = 'en') {
  const { price, left, pot, choices, outcome, history, hero, board } = table;
  if (outcome) return null;
  const t = labText(lang);
  const aggressive = choices.find(item => item.id === 'raise' || item.id === 'bet');
  const variations = [];
  if (price) {
    const total = pot + price;
    const ratio = (a, b) => (100 * a / b).toFixed(1) + '%';
    // A tiny call into a large pot can make both ratios round identically.
    if (table.players === 2 && ratio(price, total) !== ratio(price, pot)) variations.push([
      t('What Share of the Pot After Calling Is Your Call?', '¿Qué porcentaje del bote tras pagar representa tu pago?', 'Que porcentagem do pote após o pagamento você paga?'),
      ratio(price, total), ratio(price, pot), price + ' ÷ (' + pot + ' + ' + price + ') × 100',
    ]);
    variations.push([
      t('How Many Chips Will You Have Left After Calling?', '¿Cuántas fichas te quedarán si pagas?', 'Quantas fichas sobram se você pagar?'),
      left - price, left, left + ' − ' + price,
    ]);
  }
  if (aggressive) {
    const { label, cost, wager, refund } = aggressive;
    if (aggressive.after) {
      const total = aggressive.after.reduce((a, b) => a + b);
      const main = 3 * Math.min(...aggressive.after);
      variations.push([
        label + t('. Total Pot After Both Opponents Match What They Can?', '. ¿Bote total si ambos pagan lo que puedan?', '. Pote total se ambos pagarem o que puderem?'),
        total, pot + cost, aggressive.after.join(' + '),
      ]);
      if (total > main) variations.push([
        label + t('. Side Pot After Calls?', '. ¿Bote secundario tras los pagos?', '. Pote lateral após os pagamentos?'),
        total - main, total, total + ' − 3 × ' + Math.min(...aggressive.after),
      ]);
    } else variations.push([
      label + t('. How Big Is the Pot If Called?', '. ¿Qué bote habrá si el rival paga?', '. Qual será o pote se o adversário pagar?'),
      pot + 2 * cost - price, pot + cost, pot + ' + ' + cost + ' + ' + (cost - price),
    ]);
    variations.push([
      label + (refund
        ? t('. If called, chips left after the refund, before payout?', '. Si pagan, ¿cuántas fichas te quedan tras la devolución, antes del reparto?', '. Se pagarem, quantas fichas sobram após a devolução, antes de distribuir o pote?')
        : t('. How Many Chips Will You Have Left?', '. ¿Cuántas fichas te quedarán?', '. Quantas fichas vão sobrar?')),
      left - cost, left - price, left + ' − ' + wager + (refund ? ' + ' + refund : ''),
    ]);
  }
  if (board.length) {
    const unseen = 52 - hero.length - board.length;
    variations.push([
      t('How Many Cards Are Unseen, Including Opponents’ Cards?', '¿Cuántas cartas no ves, incluidas las de tus rivales?', 'Quantas cartas você não vê, incluindo as dos adversários?'),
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
