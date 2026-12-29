import { isFixedFlopGame } from './pioV31GameIds.mjs';

const tasks = {
  'cash-002': ['Which play does the solver use at least 5% of the time? Choose one.',
    'Escolha uma ação que o solver usa pelo menos 5% das vezes.'],
  'cash-006': ['You act last on this street. Which play does the solver use at least 5% of the time? Choose one.',
    'Você age por último nesta rodada. Escolha uma ação que o solver usa pelo menos 5% das vezes.'],
  'cash-021': ['The solver mixes actions here. Choose one play it uses at least 5% of the time.',
    'Aqui o solver alterna ações. Escolha uma que ele usa pelo menos 5% das vezes.'],
  'cash-022': ['Look at how your suits connect with this flop. Which play does the solver use at least 5% of the time? Choose one.',
    'Observe os naipes da sua mão e do flop. Escolha uma ação que o solver usa pelo menos 5% das vezes.'],
};

const decimal = text => text.replace(/(\d)\.(?=\d)/g, '$1,');

export function flopOptionPt(label) {
  if (label === 'Check') return 'Dar check';
  const bet = /^Bet (\d+(?:\.\d+)?) BB \((\d+)% Pot\)$/.exec(label);
  return bet ? 'Apostar ' + decimal(bet[1]) + ' BB (' + bet[2] + '% do pote)' : null;
}

// Only the approved six-seat flop exercise format. Keep other solver variants,
// tournament prompts and changed assumptions in their source language.
export function flopPromptPt(gameId, question) {
  if (!isFixedFlopGame(gameId) || !Object.hasOwn(tasks, gameId) ||
      !question?.id?.startsWith?.('pio31:' + gameId + ':') ||
      (question.gameId && question.gameId !== gameId) ||
      !Array.isArray(question.options) || !question.options.length ||
      !question.options.every(o => flopOptionPt(o?.text))) return null;
  const match = /^6-Handed Cash\. You started with ([\d.]+) BB\. 80 BB effective on the flop, no rake, conditional on authored preflop ranges\. Preflop: (.+)\. Flop ([\w ]+) \(([\d.]+) BB pot\): the (Big|Small) Blind checks\. You hold ([\w ]+) \((\w+)\)\. (.+)$/.exec(question.question);
  if (!match) return null;
  const [, stack, line, flop, pot, blind, hand, notation, task] = match;
  if (task !== tasks[gameId][0]) return null;
  const actions = line.split(', ').map(action => {
    const fold = /^(UTG|HJ|CO|BTN|SB|BB) folds$/.exec(action);
    if (fold) return fold[1] + ' desiste';
    const raise = /^You raise to ([\d.]+) BB from (under the gun|the Button|the Cutoff|the Hijack|the Small Blind)$/.exec(action);
    if (raise) return 'você aumenta para ' + decimal(raise[1]) + ' BB no ' +
      (raise[2] === 'under the gun' ? 'UTG' : raise[2].slice(4).replace('Button', 'botão'));
    const call = /^the (Big|Small) Blind calls$/.exec(action);
    return call ? call[1] + ' Blind paga' : null;
  });
  if (actions.length !== 6 || actions.includes(null)) return null;
  return [
    'Cash com 6 jogadores. Você começou com ' + decimal(stack) +
      ' BB. 80 BB efetivos no flop, sem comissão, com as seleções de mãos pré-flop definidas para o exercício.',
    'Pré-flop: ' + actions.join(', ') + '.',
    'Flop ' + flop + ' (pote de ' + decimal(pot) + ' BB). ' + blind + ' Blind dá check. Você tem ' + hand + ' (' + notation + ').',
    tasks[gameId][1],
  ];
}

const feedback = {
  'Assigned Roll': 'Sorteio atribuído',
  'Most Frequent': 'Mais frequente',
  'Correct. Matched the assigned roll': 'Correto. Você seguiu o sorteio',
  'Incorrect. Missed the assigned roll': 'Incorreto. Você não seguiu o sorteio',
  'Correct. Meets the 5% frequency threshold': 'Correto. Frequência de pelo menos 5%',
  'Incorrect. Below the 5% frequency threshold': 'Incorreto. Frequência abaixo de 5%',
};

export function flopLabelPt(text) {
  return Object.hasOwn(feedback, text) ? feedback[text] : flopOptionPt(text) || text;
}

const suits = { clubs: 'paus', diamonds: 'ouros', hearts: 'copas', spades: 'espadas' };
const patterns = { monotone: 'um só naipe', 'two-tone': 'dois naipes', rainbow: 'três naipes' };

// Never derive a recommended action, EV, frequency or texture. These phrases
// translate a revealed explanation only, keeping every measured value.
export function flopExplanationPt(text) {
  if (typeof text !== 'string' || !text.startsWith('PioSOLVER strategy for ')) return text;
  const value = text
    .replace(/^PioSOLVER strategy for (.+?) at this exact node:/, 'Estratégia do PioSOLVER para $1 nesta decisão:')
    .replace(/You act last against the (Big|Small) Blind\. Checking back ends the flop with ([\d.]+) BB in the pot\. If you bet ([\d.]+) BB and the blind calls, the turn pot is ([\d.]+) BB\./,
      'Você age por último contra o $1 Blind. Dar check encerra o flop com $2 BB no pote. Se apostar $3 BB e o blind pagar, o pote no turn terá $4 BB.')
    .replace(/The flop is (paired and )?(monotone|two-tone|rainbow)\./,
      (_, paired, type) => 'O flop tem ' + (paired ? 'um par e ' : '') + patterns[type] + '.')
    .replace(/All five cards are (clubs|diamonds|hearts|spades)\. You already have a flush\./,
      (_, suit) => 'Todas as cinco cartas são de ' + suits[suit] + '. Você já tem um flush.')
    .replace(/Four of your five visible cards are (clubs|diamonds|hearts|spades)\. One more gives you a flush\./,
      (_, suit) => 'Quatro das cinco cartas visíveis são de ' + suits[suit] + '. Mais uma dá um flush.')
    .replace(/Three of your five visible cards are (clubs|diamonds|hearts|spades)\. You need two more of that suit for a flush\./,
      (_, suit) => 'Três das cinco cartas visíveis são de ' + suits[suit] + '. Faltam duas desse naipe para um flush.')
    .replace('No suit appears more than twice across your cards and the flop. You cannot make a flush by the river.',
      'Nenhum naipe aparece mais de duas vezes entre suas cartas e o flop. Não é possível fazer flush até o river.')
    .replace(/The two most frequent plays are (.+?) and (.+?)\. Both earn full regular credit\. Use their individual frequencies when practicing the mix\./,
      'Duas ações predominam: $1 e $2. Ambas valem a pontuação normal completa. Treine a estratégia mista conforme a frequência de cada uma.')
    .replace(' has the highest frequency. For these exact choices, regular scoring uses unrounded frequencies. Best means the highest frequency or at least 20%. Other plays at 5% or higher also earn credit. A rarer play can miss credit even with zero EV loss. Randomizer mode scores the assigned roll.',
      ' é a ação mais frequente. A pontuação normal usa frequências sem arredondar. A ação mais frequente e as de pelo menos 20% recebem a melhor avaliação. Outras ações a partir de 5% também pontuam. Uma ação mais rara pode não pontuar mesmo sem perda de EV. No modo aleatório vale a ação sorteada.')
    .replace('EV is in big blinds, measured for every action against the solved ranges; the highest measured EV is ',
      'O EV de cada ação é medido em big blinds contra as seleções de mãos do cálculo. O maior EV medido é ')
    .replace(/Bet [\d.]+ BB \(\d+% Pot\)|\bCheck\b/g, flopLabelPt);
  return /\b(?:the|your|you|with|are|has|is|and|for|of|have|at(?!é)|same|from|Bet|Pot|only)\b/.test(value) ? text : decimal(value);
}
