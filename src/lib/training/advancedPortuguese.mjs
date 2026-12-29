// Render only text that has already arrived in the active question or its
// server reveal. Hand, range, frequency and arithmetic inputs remain verbatim.
const comparisons = {
  'A Checks More Often': 'A dá check com mais frequência',
  'B Checks More Often': 'B dá check com mais frequência',
  'Both Check Equally Often Above Zero': 'Ambas dão check com a mesma frequência acima de zero',
  'Neither Ever Checks': 'Nenhuma dá check',
};

export function advancedOption(text) {
  if (Object.hasOwn(comparisons, text)) return comparisons[text];
  if (/^\d+ Combos$/.test(text)) return text.replace(' Combos', ' combinações');
  if (/^Minus \d+ Chips$/.test(text)) return text.replace('Minus ', '−').replace(' Chips', ' fichas');
  return null;
}

export function advancedPrompt(id, question) {
  const text = question.question;
  if (id === 'adv-002' && question.scenario.isSuitComparison === true &&
      /^curated_adv-002_L1_suit_\d+_v1$/.test(question.id)) {
    const match = /^6-Handed Cash\. No Rake\. 80 BB Effective On The Flop\. Preflop: (.+)\. Flop (.+) \(([\d.]+) BB Pot\)\. (\w+) Checks\. Compare A \((.+)\) And B \((.+)\)\. How Do The Opener's Check-Back Frequencies Compare In This Solve\?$/.exec(text);
    if (!match) return null;
    const [, history, flop, pot, caller, a, b] = match;
    const actions = history.replaceAll(' Folds', ' desiste').replaceAll(' Raises To ', ' aumenta para ').replaceAll(' Calls', ' paga');
    return { prompt: 'Cash com 6 jogadores. Sem comissão. 80 BB efetivos no flop. Pré-flop: ' + actions +
      '. Flop ' + flop + ' (pote de ' + pot + ' BB). ' + caller + ' dá check. Compare A (' + a + ') e B (' + b +
      '). Com que frequência quem abriu também dá check em cada caso segundo o solver?' };
  }
  if (question.scenario.isExactArithmetic !== true) return null;
  if (id === 'adv-013' && /^curated_adv-013_L1_math_\d+_combo_math_v3$/.test(question.id)) {
    const match = /^You Hold (.+)\. The Board Is (.+)\. How Many Exact Combinations Remain In (\{.+\}) After Removing Those Cards\?$/.exec(text);
    return match && { context: 'Conte as combinações de duas cartas sem bloqueios',
      prompt: 'Você tem ' + match[1] + '. Na mesa: ' + match[2] + '. Quantas combinações exatas restam em ' +
        match[3] + ' após remover essas cartas?' };
  }
  if (id === 'adv-006' && /^curated_adv-006_L1_math_\d+_ev_math_v3$/.test(question.id)) {
    const match = /^Heads-Up On The River With No Rake\. The Pot Is (\d+) Chips Before Your Opponent Bets (\d+) Chips\. Calling The Full Bet Closes The Action\. (.+)$/.exec(text);
    if (!match) return null;
    const start = 'Duelo no river sem comissão. O pote tem ' + match[1] + ' fichas antes de o rival apostar ' +
      match[2] + ' fichas. Pagar a aposta inteira encerra a ação. ';
    if (match[3] === 'What Showdown Equity Makes Calling Break Even Against Folding?') {
      return { context: 'Equidade de equilíbrio', prompt: start + 'Com que equidade na abertura das cartas pagar equivale a desistir?' };
    }
    const equity = /^Assume (\d+)% Showdown Equity\. What Is The EV Of Calling Compared With Folding\?$/.exec(match[3]);
    return equity && { context: 'Valor de pagar em vez de desistir', prompt: start + 'Considere ' + equity[1] +
      '% de equidade na abertura das cartas. Qual é o valor esperado de pagar em vez de desistir?' };
  }
  return null;
}

export function advancedExplanation(text) {
  const combo = /^Remove (.+)\. Count Each Pair Of Cards Once\. Suited Hands Use Matching Suits And Offsuit Hands Use Different Suits\. (.+) = (\d+) Combos\.$/.exec(text);
  if (combo) return 'Remova ' + combo[1] + '. Conte cada par de cartas uma vez. Suited indica cartas do mesmo naipe e offsuit indica naipes diferentes. ' +
    combo[2] + ' = ' + combo[3] + ' combinações.';
  const ev = /^Final Pot = ([\d +]+ = \d+) Chips\. (.+)$/.exec(text);
  if (ev) {
    const start = 'Pote final = ' + ev[1] + ' fichas. ';
    const equity = /^Break Even When Your Share Covers The Call\. Required Equity = (.+)\.$/.exec(ev[2]);
    if (equity) return start + 'Você empata quando sua parcela cobre o pagamento. Equidade necessária = ' + equity[1] + '.';
    const value = /^Your Expected Share Is (\d+)% Of (\d+) = (\d+) Chips\. Folding Has Zero EV From Here\. Subtract Only The Call: (.+) Chips\.$/.exec(ev[2]);
    if (value) return start + 'Sua parcela esperada é ' + value[1] + '% de ' + value[2] + ' = ' + value[3] +
      ' fichas. Desistir tem valor esperado zero a partir daqui. Desconte só o pagamento: ' + value[4].replace('Minus ', '−') + ' fichas.';
  }
  const suit = /^In This Solve, A \((.+)\) Checks ([\d.]+)% And B \((.+)\) Checks ([\d.]+)%\. ([^.]+)\. (.+)$/.exec(text);
  if (suit && Object.hasOwn(comparisons, suit[5]) && Object.hasOwn(observations, suit[6])) {
    return 'Neste cálculo, A (' + suit[1] + ') dá check ' + suit[2].replace('.', ',') + '% das vezes e B (' +
      suit[3] + ') dá check ' + suit[4].replace('.', ',') + '% das vezes. ' + comparisons[suit[5]] + '. ' + observations[suit[6]];
  }
  return null;
}

const observations = {
  "A Already Has A Club Flush. B Has No Club.":
    "A já tem flush de paus. B não tem paus.",
  "A Can Make A Diamond Flush With Two More Diamonds. B Cannot Make A Club Flush By The River.":
    "A pode fazer flush de ouros com mais duas cartas de ouros. B não pode fazer flush de paus até o river.",
  "A Can Make A Heart Flush With Two More Hearts. B Cannot.":
    "A pode fazer flush de copas com mais duas copas. B não pode.",
  "A Cannot Make A Heart Flush By The River. B Can Make A Club Flush With Two More Clubs.":
    "A não pode fazer flush de copas até o river. B pode fazer flush de paus com mais duas cartas de paus.",
  "A Has A Backdoor Club Flush Draw. B Has A Spade Flush Draw.":
    "A precisa de duas cartas de paus para um flush. B precisa de uma de espadas.",
  "A Has A Club Flush Draw Along With Its Straight Draw. B Has The Same Ranks But No Club.":
    "A tem chances de flush de paus e de sequência. B tem os mesmos valores, sem paus.",
  "A Has Two Diamonds To Go With The Ace Of Diamonds. B Has Only One Diamond.":
    "A tem duas cartas de ouros além do ás de ouros na mesa. B tem só uma.",
  "A Holds No Club. B Holds The Ace Of Clubs On A Three-Club Flop.":
    "A não tem paus. B tem o ás de paus num flop com três cartas de paus.",
  "A Holds No Heart. B Has A Heart Flush Draw Along With Its Straight Draw.":
    "A não tem copas. B pode completar um flush de copas ou uma sequência.",
  "A Holds The Ace Of Hearts On A Three-Heart Board. B Holds No Heart.":
    "A tem o ás de copas numa mesa de três copas. B não tem copas.",
  "A Holds The Ace Of Hearts. B Holds The Ten Of Hearts. Neither Checks In This Solve.":
    "A tem o ás de copas. B tem o dez de copas. Nenhuma dá check neste cálculo.",
  "A Holds The Jack Of Clubs Alongside The Seven Of Clubs. B Holds No Club.":
    "A tem o valete e o sete de paus. B não tem paus.",
  "A Holds Two Hearts And B Holds Two Spades. Only B Has A Backdoor Flush Draw.":
    "A tem duas copas e B tem duas espadas. Só B pode fazer flush com mais duas cartas do mesmo naipe.",
  "B Has Two Clubs And Can Make A Flush With Two More Clubs. A Has Only One Club.":
    "B tem duas cartas de paus e pode fazer flush com mais duas. A só tem uma.",
  "Both Have A Backdoor Flush Draw In Different Suits. Neither Checks In This Solve.":
    "Ambas podem fazer flush com mais duas cartas, cada uma em um naipe diferente. Nenhuma dá check neste cálculo.",
  "Both Have A Queen-High Straight. Only B Also Has A Club Flush Draw.":
    "Ambas têm uma sequência até a dama. Só B também tem chance de flush de paus com mais uma carta.",
  "Both Have Ace-King Suited. Only A Can Make A Diamond Flush With Two More Diamonds.":
    "Ambas têm ás e rei do mesmo naipe. Só A pode fazer flush de ouros com mais duas cartas de ouros.",
  "Both Have Four Spades With The Flop. A Holds The Ace Of Spades And B Holds The Ten Of Spades.":
    "Com o flop, ambas têm quatro espadas. A tem o ás de espadas e B tem o dez de espadas.",
  "Both Have Top Pair. A Has Two Hearts And A Backdoor Heart Flush Draw.":
    "Ambas têm o par mais alto. A tem duas copas e pode fazer flush com mais duas.",
  "Both Hold Queen-Nine Offsuit. Neither Can Make A Flush By The River.":
    "Ambas têm dama e nove de naipes diferentes. Nenhuma pode fazer flush até o river.",
  "Both Hold The Eight Of Diamonds. B Also Has The King Of Diamonds For A Backdoor Flush Draw.":
    "Ambas têm o oito de ouros. B também tem o rei de ouros e pode fazer flush com mais duas cartas de ouros.",
  "Both Hold The Ten Of Diamonds. Only B Removes The Ace Of Spades From The Remaining Deck.":
    "Ambas têm o dez de ouros. Só B retira o ás de espadas do baralho restante.",
  "Both Pair The Eight. Only B Can Make A Club Flush With Two More Clubs.":
    "Ambas têm um par de oitos. Só B pode fazer flush de paus com mais duas cartas de paus.",
  "Both Pair The Eight. Only B Has A Heart Flush Draw.":
    "Ambas têm um par de oitos. Só B pode fazer flush de copas com mais uma carta.",
  "Both Pair The Four. B Also Has A Club Flush Draw.":
    "Ambas têm um par de quatros. B também tem chance de flush de paus com mais uma carta.",
  "Both Pair The Jack. Only B Can Make A Heart Flush With Two More Hearts.":
    "Ambas têm um par de valetes. Só B pode fazer flush de copas com mais duas copas.",
  "Both Pair The King. Only B Has A Backdoor Spade Flush Draw.":
    "Ambas têm um par de reis. Só B pode fazer flush de espadas com mais duas espadas.",
  "Both Pair The Nine. Only A Has A Diamond Flush Draw.":
    "Ambas têm um par de noves. Só A pode fazer flush de ouros com mais uma carta.",
  "Both Pair The Nine. The Suits Differ, Yet Each Checks Every Time In This Solve.":
    "Ambas têm um par de noves. Os naipes mudam, mas as duas sempre dão check neste cálculo.",
  "Both Pair The Queen. Only A Has A Heart Flush Draw.":
    "Ambas têm um par de damas. Só A tem chance de flush de copas com mais uma carta.",
  "Both Pair The Ten. Only A Has A Club Flush Draw.":
    "Ambas têm um par de dez. Só A pode fazer flush de paus com mais uma carta.",
  "Both Pair The Three. Neither Holds A Heart On This Three-Heart Flop.":
    "Ambas têm um par de três. Nenhuma tem copas neste flop com três copas.",
  "Neither Hand Holds A Club. Both Check Every Time In This Solve.":
    "Nenhuma tem paus. As duas sempre dão check neste cálculo.",
  "Only A Holds A Spade On This Three-Spade Flop.":
    "Só A tem espadas neste flop com três espadas.",
  "Only A Holds The Ace Of Hearts On This Three-Heart Flop.":
    "Só A tem o ás de copas neste flop com três copas.",
  "Only B Can Make A Club Flush On The Next Card.":
    "Só B pode fazer flush de paus na próxima carta.",
  "Only B Holds A Diamond On This Three-Diamond Board.":
    "Só B tem ouros nesta mesa com três cartas de ouros.",
  "Only B Holds A Diamond On This Two-Diamond Flop.":
    "Só B tem ouros neste flop com duas cartas de ouros.",
};
