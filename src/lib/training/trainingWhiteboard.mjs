// Independent, ungraded chip examples. No live hand, grading bank or player data.
export const whiteboardTopics = {
  call: 'Pot Odds',
  bluff: 'Bluff Break-Even',
  value: 'Call Value',
  stack: 'Stack-To-Pot Ratio',
  outs: 'River Outs In Hold’em',
  omaha: 'Pot-Limit Omaha Raise',
};

const spanishTopics = {
  call: 'Precio de igualar',
  bluff: 'Umbral del farol',
  value: 'Valor de igualar',
  stack: 'Relación fichas/bote',
  outs: 'River en Hold’em',
  omaha: 'Subida en Omaha PL',
};

export function whiteboardTopicLabels(lang = 'en') {
  return lang === 'es' ? spanishTopics : whiteboardTopics;
}

export function whiteboardExample(gameId) {
  const base = { topic: 'call', pot: 100, bet: 50, stack: 300, outs: 9, equity: 30 };
  if (gameId === 'cash-005') return { ...base, topic: 'omaha', pot: 60, bet: 20 };
  if (['cash-009', 'adv-011', 'cash-024', 'mtt-007'].includes(gameId)) {
    return { ...base, topic: 'stack', pot: 20, bet: 10, stack: 60 };
  }
  if (['mtt-001', 'mtt-019'].includes(gameId)) return { ...base, pot: 60, bet: 20 };
  if (['mtt-018', 'spins-008', 'adv-007'].includes(gameId)) return { ...base, topic: 'bluff', pot: 60, bet: 30 };
  if (gameId === 'adv-012') return { ...base, topic: 'bluff' };
  if (['cash-011', 'cash-023', 'hand-lab'].includes(gameId)) return { ...base, topic: 'outs' };
  if (['cash-012', 'adv-006'].includes(gameId)) return { ...base, topic: 'value' };
  if (['adv-018', 'bluff-catcher'].includes(gameId)) return { ...base, pot: 60, bet: 30 };
  if (gameId === 'cash-015') return { ...base, pot: 80, bet: 100 };
  return base;
}

export function whiteboardControls({ topic, pot, stack }, lang = 'en') {
  const es = lang === 'es';
  const theirBet = es ? 'Apuesta rival' : 'Their Bet';
  if (topic === 'outs') return [['outs', es ? 'Cartas favorables limpias' : 'Clean Outs', 0, 46]];
  const controls = [['pot', es ? 'Bote inicial' : 'Starting Pot', 1, 500]];
  if (topic === 'stack') return [...controls, ['stack', es ? 'Menor cantidad de fichas' : 'Smaller Stack', 1, 1000]];
  if (topic === 'omaha') return [
    ...controls, ['stack', es ? 'Tus fichas' : 'Your Stack', 1, 1000], ['bet', theirBet, 1, Math.min(pot, stack)],
  ];
  controls.push(['bet', topic === 'bluff' ? (es ? 'Tu farol' : 'Your Bluff') : theirBet, 1, 500]);
  if (topic === 'value') controls.push(['equity', es ? 'Tu parte esperada del bote' : 'Your Equity', 0, 100]);
  return controls;
}

export function changeWhiteboard(state, name, value) {
  const next = { ...state, [name]: value };
  // A pot-limit opener cannot overbet. This example only models fully covered calls.
  if (next.topic === 'omaha') next.bet = Math.min(next.bet, next.pot, next.stack);
  return next;
}

export function calculateWhiteboard(state, lang = 'en') {
  if (!state || !Object.hasOwn(whiteboardTopics, state.topic)) return null;
  for (const [key, , min, max] of whiteboardControls(state)) {
    if (!Number.isInteger(state[key]) || state[key] < min || state[key] > max) return null;
  }
  const { topic, pot, bet, stack, outs, equity } = state;
  const es = lang === 'es';
  const rounded = value => String(Number(value.toFixed(2))).replace('.', es ? ',' : '.');
  const percent = share => rounded(share * 100) + '%';
  const chips = value => es ? (Math.abs(value) === 1 ? ' ficha' : ' fichas') : ' Chips';
  if (topic === 'outs') {
    return {
      label: es ? 'Probabilidad de acertar' : 'Chance To Hit', result: percent(outs / 46), formula: outs + ' ÷ 46',
      parts: [outs, 46 - outs],
      note: es ? 'En el turn conoces tus dos cartas y las cuatro de la mesa. Las 46 restantes son igual de probables. Cuenta cada carta que te sirve una sola vez.'
        : 'On the turn you know two hole cards and four board cards. Each of the 46 unseen cards is equally likely. Count each helpful card once.',
    };
  }
  if (topic === 'stack') {
    return {
      label: es ? 'Relación fichas/bote' : 'Stack-To-Pot Ratio', result: rounded(stack / pot), formula: stack + ' ÷ ' + pot,
      parts: [stack, pot],
      note: es ? 'Entre dos jugadores, solo se puede igualar la cantidad menor. Divide esa cantidad de fichas entre el bote antes de apostar.'
        : 'With two players, only the smaller stack can be matched. Divide the chips behind by the pot before betting.',
    };
  }
  if (topic === 'bluff') {
    return {
      label: es ? 'Retiradas necesarias' : 'Folds Needed', result: percent(bet / (pot + bet)), formula: bet + ' ÷ (' + pot + ' + ' + bet + ')',
      parts: [bet, pot],
      note: es ? 'Un rival y sin comisión. Si se retira, ganas el bote inicial. Si sigue, pierdes toda tu apuesta. El farol es rentable si se retira más a menudo que este porcentaje.'
        : 'One opponent, no rake. A fold wins the starting pot. Any defense costs your entire bluff. More folds than this make the bluff profitable in chips.',
    };
  }
  const total = pot + 2 * bet;
  if (topic === 'omaha') {
    const limit = total + bet;
    const maximum = Math.min(limit, stack);
    const [call, short, full] = es
      ? ['Solo puedes igualar', 'All-in inferior a la subida mínima', 'Subida máxima hasta']
      : ['Call Only', 'Short All-In To', 'Maximum Raise To'];
    const status = stack === bet ? call : stack < 2 * bet ? short : full;
    return {
      label: status, result: maximum + chips(maximum), parts: [bet, maximum - bet],
      formula: (es ? 'Igualar ' : 'Call ') + bet + (es ? ' + Subir ' : ' + Raise ') + (maximum - bet) + ' = ' + maximum,
      note: es
        ? 'Primera apuesta de esta ronda. Tu rival te cubre. Al igualar, el bote llega a ' + total +
          ' y el límite total es ' + limit + '.' +
          (stack < limit ? ' Solo puedes apostar las fichas que tienes.' : '')
        : 'First bet this street. The opponent covers you. Calling makes the pot ' + total +
        ', so the pot limit is ' + limit + ' total.' +
        (stack < limit ? ' Your stack caps what you can put in.' : ''),
    };
  }
  if (topic === 'value') {
    const expected = (equity * total - bet * 100) / 100;
    return {
      label: es ? 'Valor de igualar frente a retirarte' : 'Call Value Over Folding', result: (expected > 0 ? '+' : '') + rounded(expected) + chips(expected),
      formula: equity + '% × ' + total + ' − ' + bet,
      parts: [equity, 100 - equity],
      note: es ? 'Dos jugadores, sin comisión ni más apuestas. Multiplica tu porcentaje esperado por el bote final y resta lo que pagas. El resultado es tu ganancia o pérdida media.'
        : 'Heads up with no rake or further bets. Multiply your equity by the final pot, then subtract your call. This is the average gain or loss.',
    };
  }
  return {
    label: es ? 'Porcentaje mínimo para igualar' : 'Break-Even Equity', result: percent(bet / total),
    formula: bet + ' ÷ (' + pot + ' + ' + bet + ' + ' + bet + ')',
    parts: [bet, pot + bet],
    note: es
      ? 'Dos jugadores, sin comisión ni más apuestas. Al igualar, el bote llega a ' + total +
        '. Arriesgas ' + bet + ' para ganar ' + (pot + bet) + ' fichas. La relación es de ' + rounded((pot + bet) / bet) + ' a 1.'
      : 'Heads up with no rake or further bets. Your call makes the pot ' + total +
      '. You risk ' + bet + ' to win ' + (pot + bet) + ' in chips. Pot odds are ' + rounded((pot + bet) / bet) + ' to 1.',
  };
}
