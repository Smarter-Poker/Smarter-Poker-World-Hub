// Hand-authored interactive activities for Course 1, Phase 1 teaching pages
// (lessons 1.1.x to 1.4.x). Dependency-free data module.
//
// Shape: AUTHORED_ACTIVITIES[lessonId][pageIndex] = { en: Activity, es: Activity }
// pageIndex is the 0-based index into buildLessonReaderPages(lesson).
// Each entry is written once with paired English and Spanish text, so both
// languages always share type, ids, order, answer, cards and numbers.

const AUTHORED = {};

function pick(value, lang) {
  return Array.isArray(value) ? value[lang === 'en' ? 0 : 1] : value;
}

function build(spec, lang) {
  const activity = { type: spec.type, prompt: pick(spec.prompt, lang) };
  if (spec.scenario) {
    const scenario = {};
    for (const [key, value] of Object.entries(spec.scenario)) {
      scenario[key] = key === 'note' ? pick(value, lang) : Array.isArray(value) ? [...value] : value;
    }
    activity.scenario = scenario;
  }
  activity.options = spec.options.map(([id, en, es, cards]) => {
    const option = { id, label: lang === 'en' ? en : es };
    if (cards) option.cards = [...cards];
    return option;
  });
  activity.answer = Array.isArray(spec.answer) ? [...spec.answer] : spec.answer;
  activity.explain = pick(spec.explain, lang);
  if (spec.wrong) {
    activity.wrong = {};
    for (const [id, text] of Object.entries(spec.wrong)) activity.wrong[id] = pick(text, lang);
  }
  return activity;
}

function add(lessonId, pageIndex, spec) {
  AUTHORED[lessonId] ||= {};
  AUTHORED[lessonId][String(pageIndex)] = { en: build(spec, 'en'), es: build(spec, 'es') };
}

const TF = [['t', 'True', 'Verdadero'], ['f', 'False', 'Falso']];

/* ───────────── Lesson 1.1.2: How a hand is won ───────────── */

add('how-a-hand-is-won', 2, {
  type: 'scenario',
  prompt: ['All five shared cards are out. Who wins this pot at showdown?', 'Ya salieron las cinco cartas comunitarias. ¿Quién gana este bote en el showdown?'],
  scenario: { heroCards: ['Qh', '7c'], villainCards: ['Kd', '4s'], board: ['2s', 'Qd', '9c', '5h', 'Jd'], note: ['Your queen found a match on the board.', 'Tu reina encontró pareja en la mesa.'] },
  options: [['a', 'You: pair of queens', 'Tú: par de reinas'], ['b', 'Opponent: king high', 'Rival: carta alta de rey'], ['c', 'Split pot', 'Bote repartido']],
  answer: 'a',
  explain: ['Your Q♥ pairs the Q♦ on the board. Any pair beats a high-card hand, so your queens win.', 'Tu Q♥ forma pareja con la Q♦ de la mesa. Cualquier par le gana a una mano de carta alta, así que tus reinas ganan.'],
  wrong: {
    b: ['The king is the highest single card, but your opponent has no pair. A pair beats high card.', 'El rey es la carta suelta más alta, pero tu rival no tiene par. Un par le gana a carta alta.'],
    c: ['The pot is split only when both best hands are equal. A pair is stronger than king high.', 'El bote se reparte solo cuando las dos mejores manos son iguales. Un par es más fuerte que carta alta de rey.'],
  },
});

add('how-a-hand-is-won', 3, {
  type: 'choice',
  prompt: ['You bet on the flop and the only other player folds. What happens?', 'Apuestas en el flop y el único otro jugador se retira. ¿Qué pasa?'],
  options: [
    ['a', 'The hand ends and you win the pot', 'La mano termina y ganas el bote'],
    ['b', 'The dealer deals the turn and river', 'El repartidor da el turn y el river'],
    ['c', 'The pot is split between you', 'El bote se reparte entre los dos'],
  ],
  answer: 'a',
  explain: ['Folding gives up the cards and the chance at the pot. When the last other player folds, the hand ends at once and the chips are yours.', 'Retirarse es renunciar a las cartas y a la oportunidad de ganar el bote. Cuando el último rival se retira, la mano termina de inmediato y las fichas son tuyas.'],
  wrong: {
    b: ['No more cards are needed. With only one player left, the hand is over.', 'No hacen falta más cartas. Con un solo jugador en la mano, la mano terminó.'],
    c: ['A player who folds gives up any share of the pot.', 'Quien se retira renuncia a cualquier parte del bote.'],
  },
});

add('how-a-hand-is-won', 4, {
  type: 'truefalse',
  prompt: ['Everyone folds to your bet on the flop. You must show your cards before you can take the pot.', 'Todos se retiran ante tu apuesta en el flop. Debes mostrar tus cartas antes de llevarte el bote.'],
  options: TF,
  answer: 'f',
  explain: ['When everyone else folds you win before all five shared cards appear, and you generally do not have to show your cards.', 'Cuando todos los demás se retiran, ganas antes de que salgan las cinco cartas comunitarias y por lo general no tienes que mostrar tus cartas.'],
  wrong: { t: ['Showing is for a showdown between two or more players. Nobody is left to compare hands with.', 'Mostrar es para un showdown entre dos o más jugadores. No queda nadie con quien comparar manos.'] },
});

add('how-a-hand-is-won', 5, {
  type: 'multi',
  prompt: ['You hold a queen and another queen lands on the board. Tap every true statement.', 'Tienes una reina y sale otra reina en la mesa. Toca cada afirmación verdadera.'],
  options: [
    ['a', 'You have a pair of queens', 'Tienes un par de reinas'],
    ['b', 'Your pair beats ace high', 'Tu par le gana a carta alta de as'],
    ['c', 'Your pair beats king high', 'Tu par le gana a carta alta de rey'],
    ['d', 'Ace high beats your pair', 'Carta alta de as le gana a tu par'],
  ],
  answer: ['a', 'b', 'c'],
  explain: ['Two queens make a pair, and any pair beats a hand whose best is only high card, even ace high.', 'Dos reinas forman un par, y cualquier par le gana a una mano que solo tiene carta alta, incluso de as.'],
  wrong: { d: ['The ace is the highest rank, but a single ace is still high card. A pair is one step higher on the ladder.', 'El as es el valor más alto, pero un as solo sigue siendo carta alta. Un par está un escalón más arriba.'] },
});

/* ───────────── Lesson 1.1.3: Button and blinds ───────────── */

add('find-button-and-blinds', 0, {
  type: 'order',
  prompt: ['At a six-handed table, put these seats in clockwise order starting at the button.', 'En una mesa de seis jugadores, ordena estos asientos en sentido horario desde el botón.'],
  options: [['a', 'Big blind', 'Ciega grande'], ['b', 'Dealer button', 'Botón del repartidor'], ['c', 'Small blind', 'Ciega pequeña']],
  answer: ['b', 'c', 'a'],
  explain: ['The button marks the dealer position. The first card goes to the first player clockwise from the button. The next seat clockwise posts the small blind and the seat after it posts the big blind.', 'El botón indica la posición del repartidor. La primera carta va al primer jugador en sentido horario a partir del botón. El siguiente asiento en sentido horario pone la ciega pequeña y el siguiente pone la ciega grande.'],
});

add('find-button-and-blinds', 2, {
  type: 'choice',
  prompt: ['All six players stay for the next hand. Where does the button go?', 'Los seis jugadores siguen en la mesa. ¿A dónde pasa el botón?'],
  options: [
    ['a', 'One seat clockwise (left)', 'Un asiento en sentido horario (izquierda)'],
    ['b', 'One seat counterclockwise', 'Un asiento en sentido antihorario'],
    ['c', 'To the player who won', 'Al jugador que ganó'],
    ['d', 'It stays where it is', 'Se queda donde está'],
  ],
  answer: 'a',
  explain: ['The button moves one seat clockwise, to the left, after every hand. That way everyone takes turns paying the blinds.', 'El botón se mueve un asiento en sentido horario, hacia la izquierda, después de cada mano. Así todos se turnan para pagar las ciegas.'],
  wrong: {
    b: ['Clockwise means to the left. The button never moves backward.', 'Sentido horario significa hacia la izquierda. El botón nunca retrocede.'],
    c: ['Winning a pot does not move the button. Here it moves one seat clockwise.', 'Ganar un bote no mueve el botón. Aquí avanza un asiento en sentido horario.'],
    d: ['If it stayed, the same players would pay the blinds every hand.', 'Si se quedara, los mismos jugadores pagarían las ciegas en cada mano.'],
  },
});

add('find-button-and-blinds', 3, {
  type: 'scenario',
  prompt: ['You sit one seat clockwise from the button in a six-handed 1/2 game. How many chips do you post before the cards?', 'Estás un asiento en sentido horario desde el botón en una partida 1/2 de seis jugadores. ¿Cuántas fichas pones antes de las cartas?'],
  scenario: { position: 'SB', note: ['Stakes 1/2.', 'Niveles 1/2.'] },
  options: [['a', '1 chip', '1 ficha'], ['b', '2 chips', '2 fichas'], ['c', 'Nothing', 'Nada']],
  answer: 'a',
  explain: ['The first seat clockwise from the button is the small blind. It posts the smaller forced bet, here 1 chip, half of the big blind.', 'El primer asiento en sentido horario desde el botón es la ciega pequeña. Pone la apuesta obligatoria menor, aquí 1 ficha, la mitad de la ciega grande.'],
  wrong: {
    b: ['2 chips is the big blind, which is the second seat clockwise from the button.', '2 fichas es la ciega grande, que es el segundo asiento en sentido horario desde el botón.'],
    c: ['Your seat is a blind, so you must post a forced bet before any cards arrive.', 'Tu asiento es una ciega, así que debes poner una apuesta obligatoria antes de recibir cartas.'],
  },
});

add('find-button-and-blinds', 4, {
  type: 'choice',
  prompt: ['The game is listed as 5/10. What do the blinds post?', 'La partida aparece como 5/10. ¿Qué ponen las ciegas?'],
  options: [
    ['a', 'SB 5, BB 10', 'SB 5, BB 10'],
    ['b', 'SB 10, BB 5', 'SB 10, BB 5'],
    ['c', 'SB 5, BB 5', 'SB 5, BB 5'],
    ['d', 'SB 10, BB 20', 'SB 10, BB 20'],
  ],
  answer: 'a',
  explain: ['Stakes are written as small blind / big blind, so 5/10 means the small blind posts 5 and the big blind posts 10.', 'Los niveles se escriben como ciega pequeña / ciega grande, así que 5/10 significa que la ciega pequeña pone 5 y la ciega grande pone 10.'],
  wrong: {
    b: ['The small blind always comes first in the listing.', 'La ciega pequeña siempre va primero en el nivel.'],
    d: ['The numbers are the blinds themselves, not half of them.', 'Los números son las ciegas mismas, no la mitad.'],
  },
});

add('find-button-and-blinds', 5, {
  type: 'scenario',
  prompt: ['You posted the 2-chip big blind. Another player makes the price 6. How many more chips do you add to call?', 'Pusiste la ciega grande de 2 fichas. Otro jugador pone el precio en 6. ¿Cuántas fichas más agregas para igualar?'],
  scenario: { position: 'BB', pot: 9, note: ['Stakes 1/2. Your 2-chip blind is already in.', 'Niveles 1/2. Tu ciega de 2 fichas ya está puesta.'] },
  options: [['a', '4', '4'], ['b', '6', '6'], ['c', '8', '8'], ['d', '2', '2']],
  answer: 'a',
  explain: ['A blind is a real bet. Your 2 chips already count, so you only add 4 more to reach 6.', 'Una ciega es una apuesta real. Tus 2 fichas ya cuentan, así que solo agregas 4 más para llegar a 6.'],
  wrong: {
    b: ['That ignores your blind. The 2 chips you posted count toward the 6.', 'Eso ignora tu ciega. Las 2 fichas que pusiste cuentan para los 6.'],
    c: ['The blind is subtracted, not added: 6 minus 2 is 4.', 'La ciega se resta, no se suma: 6 menos 2 es 4.'],
  },
});

add('find-button-and-blinds', 6, {
  type: 'multi',
  prompt: ['1/2 game. Everyone else only called the 2-chip big blind. You are the big blind. Tap every action your option gives you.', 'Partida 1/2. Todos los demás solo igualaron la ciega grande de 2 fichas. Tú eres la ciega grande. Toca cada acción que te da tu opción.'],
  scenario: { position: 'BB', note: ['Everyone only called.', 'Todos solo igualaron.'] },
  options: [['a', 'Check', 'Pasar'], ['b', 'Raise', 'Subir'], ['c', 'Call 2 more chips', 'Igualar 2 fichas más']],
  answer: ['a', 'b'],
  explain: ['When the others only match the big blind, the big blind may still check or raise. This choice is called the big blind option.', 'Cuando los demás solo igualan la ciega grande, la ciega grande todavía puede pasar o subir. Esta elección se llama la opción de la ciega grande.'],
  wrong: { c: ['Your 2-chip blind already matches the price, so there is nothing more to call.', 'Tu ciega de 2 fichas ya cubre el precio, así que no hay nada más que igualar.'] },
});

add('find-button-and-blinds', 7, {
  type: 'choice',
  prompt: ['Only two players are at the table. Who posts the small blind?', 'Solo hay dos jugadores en la mesa. ¿Quién pone la ciega pequeña?'],
  options: [['a', 'The button', 'El botón'], ['b', 'The other player', 'El otro jugador'], ['c', 'Nobody posts it', 'Nadie la pone']],
  answer: 'a',
  explain: ['With only two players, the button posts the small blind and the other player posts the big blind.', 'Con solo dos jugadores, el botón pone la ciega pequeña y el otro jugador pone la ciega grande.'],
  wrong: {
    b: ['The other player posts the big blind when only two are playing.', 'El otro jugador pone la ciega grande cuando solo juegan dos.'],
    c: ['Both blinds are still posted with two players, so every hand has a pot.', 'Con dos jugadores se siguen poniendo las dos ciegas, así cada mano tiene bote.'],
  },
});

add('find-button-and-blinds', 8, {
  type: 'scenario',
  prompt: ['Tournament blinds are 500/1,000 with a 1,000 big blind ante. How many chips does the big blind put in before the cards?', 'Las ciegas del torneo son 500/1,000 con un ante de ciega grande de 1,000. ¿Cuántas fichas pone la ciega grande antes de las cartas?'],
  scenario: { position: 'BB', note: ['Big blind ante format.', 'Formato de ante de ciega grande.'] },
  options: [['a', '2,000', '2,000'], ['b', '1,000', '1,000'], ['c', '1,500', '1,500'], ['d', '3,000', '3,000']],
  answer: 'a',
  explain: ['The big blind pays the 1,000 ante for the table plus the 1,000 blind, so 2,000 in total.', 'La ciega grande paga el ante de 1,000 por la mesa más la ciega de 1,000, así que 2,000 en total.'],
  wrong: {
    b: ['That is only the blind. The ante is an extra forced amount on top of it.', 'Eso es solo la ciega. El ante es una cantidad obligatoria extra encima de ella.'],
    c: ['500 is the small blind, which the big blind does not pay.', '500 es la ciega pequeña, que la ciega grande no paga.'],
  },
});

add('find-button-and-blinds', 9, {
  type: 'truefalse',
  prompt: ['At a six-player table, the big blind sits one seat clockwise from the button.', 'En una mesa de seis jugadores, la ciega grande está un asiento en sentido horario desde el botón.'],
  options: TF,
  answer: 'f',
  explain: ['One seat clockwise from the button is the small blind. The big blind is the seat after that.', 'Un asiento en sentido horario desde el botón es la ciega pequeña. La ciega grande es el asiento siguiente.'],
  wrong: { t: ['Count again: button, then small blind, then big blind.', 'Cuenta otra vez: botón, luego ciega pequeña, luego ciega grande.'] },
});

/* ───────────── Lesson 1.1.4: The streets ───────────── */

add('follow-the-deal', 2, {
  type: 'multi',
  prompt: ['Tap every true statement about preflop and the flop.', 'Toca cada afirmación verdadera sobre el preflop y el flop.'],
  options: [
    ['a', 'Each player gets two private cards', 'Cada jugador recibe dos cartas privadas'],
    ['b', 'Preflop betting starts left of the big blind', 'Las apuestas preflop empiezan a la izquierda de la ciega grande'],
    ['c', 'The flop is three shared cards', 'El flop son tres cartas comunitarias'],
    ['d', 'The flop is one shared card', 'El flop es una carta comunitaria'],
  ],
  answer: ['a', 'b', 'c'],
  explain: ['Preflop, everyone gets two private cards and the betting starts left of the big blind. The flop then turns up three shared cards at once, and that round starts with the first player still in, left of the button.', 'En el preflop, todos reciben dos cartas privadas y las apuestas empiezan a la izquierda de la ciega grande. Luego el flop pone boca arriba tres cartas comunitarias a la vez, y esa ronda empieza con el primer jugador activo a la izquierda del botón.'],
  wrong: { d: ['One card alone is the turn or the river. The flop is three cards at once.', 'Una sola carta es el turn o el river. El flop son tres cartas a la vez.'] },
});

add('follow-the-deal', 3, {
  type: 'order',
  prompt: ['Put the four betting rounds in the order they happen.', 'Ordena las cuatro rondas de apuestas como ocurren.'],
  options: [['a', 'River', 'River'], ['b', 'Preflop', 'Preflop'], ['c', 'Turn', 'Turn'], ['d', 'Flop', 'Flop']],
  answer: ['b', 'd', 'c', 'a'],
  explain: ['Preflop comes first, then the flop of three cards, the turn as the fourth card and the river as the fifth.', 'Primero va el preflop, luego el flop de tres cartas, el turn como cuarta carta y el river como quinta.'],
});

add('follow-the-deal', 4, {
  type: 'choice',
  prompt: ['Why does the dealer burn a card before each new street?', '¿Por qué el repartidor quema una carta antes de cada calle nueva?'],
  options: [
    ['a', 'A marked top card stays off the board', 'Una carta superior marcada no sale en la mesa'],
    ['b', 'To give the button an extra card', 'Para darle una carta extra al botón'],
    ['c', 'It becomes a shared card later', 'Se vuelve carta comunitaria después'],
  ],
  answer: 'a',
  explain: ['Burning the top card keeps it off the board. A mark on that card cannot identify the next community card.', 'La carta quemada no sale en la mesa. Una marca en esa carta no identifica la siguiente carta comunitaria.'],
  wrong: {
    b: ['Nobody gets the burn card. It goes face down to one side.', 'Nadie recibe la carta quemada. Va boca abajo a un lado.'],
    c: ['Burn cards are never used by any player.', 'Las cartas quemadas nunca las usa ningún jugador.'],
  },
});

add('follow-the-deal', 5, {
  type: 'choice',
  prompt: ['A hand goes all the way to the river. How many burn cards did the dealer use?', 'Una mano llega hasta el river. ¿Cuántas cartas quemó el repartidor?'],
  options: [['a', '3', '3'], ['b', '1', '1'], ['c', '5', '5'], ['d', '0', '0']],
  answer: 'a',
  explain: ['One card is burned before the flop, one before the turn and one before the river: three in all.', 'Se quema una carta antes del flop, una antes del turn y una antes del river: tres en total.'],
  wrong: {
    b: ['A card is burned before every new street, not only the flop.', 'Se quema una carta antes de cada calle nueva, no solo antes del flop.'],
    c: ['Five is the number of shared cards. Burns happen only before the flop, turn and river.', 'Cinco es el número de cartas comunitarias. Solo se quema antes del flop, el turn y el river.'],
  },
});

add('follow-the-deal', 6, {
  type: 'scenario',
  prompt: ['On the flop the small blind bets 10, the big blind calls 10 and you call 10 on the button. What happens next?', 'En el flop la ciega pequeña apuesta 10, la ciega grande iguala 10 y tú igualas 10 en el botón. ¿Qué pasa ahora?'],
  scenario: { position: 'BTN', board: ['Jc', '8d', '4s'], note: ['Three players saw the flop.', 'Tres jugadores vieron el flop.'] },
  options: [
    ['a', 'The round ends; the turn comes', 'La ronda termina; sale el turn'],
    ['b', 'The small blind must bet again', 'La ciega pequeña debe apostar otra vez'],
    ['c', 'The dealer deals the river', 'El repartidor da el river'],
  ],
  answer: 'a',
  explain: ['Everyone has had a turn and put in the same amount, so the betting round is over and the dealer moves on to the turn.', 'Todos tuvieron su turno y pusieron la misma cantidad, así que la ronda de apuestas terminó y el repartidor pasa al turn.'],
  wrong: {
    b: ['Once every player has acted and the amounts match, nobody acts again on this street.', 'Cuando todos actuaron y las cantidades son iguales, nadie vuelve a actuar en esta calle.'],
    c: ['The turn always comes before the river.', 'El turn siempre sale antes que el river.'],
  },
});

add('follow-the-deal', 7, {
  type: 'truefalse',
  prompt: ['Everyone but one player folds on the flop. The dealer still deals the turn and river before awarding the pot.', 'Todos menos un jugador se retiran en el flop. El repartidor igual da el turn y el river antes de entregar el bote.'],
  options: TF,
  answer: 'f',
  explain: ['A hand can end early on any street. When all but one player fold, that player wins the pot and no more cards are dealt.', 'Una mano puede terminar antes en cualquier calle. Cuando todos menos uno se retiran, ese jugador gana el bote y no se reparten más cartas.'],
  wrong: { t: ['With one player left there is nobody to compare hands with, so no more cards come.', 'Con un solo jugador no hay con quién comparar manos, así que no salen más cartas.'] },
});

add('follow-the-deal', 8, {
  type: 'choice',
  prompt: ['The turn has just been dealt. How many shared cards are face up in the middle?', 'Acaba de salir el turn. ¿Cuántas cartas comunitarias hay boca arriba en el centro?'],
  options: [['a', '4', '4'], ['b', '3', '3'], ['c', '5', '5'], ['d', '1', '1']],
  answer: 'a',
  explain: ['Three cards came on the flop and one more on the turn, so four shared cards are showing. The river adds the fifth.', 'Salieron tres cartas en el flop y una más en el turn, así que hay cuatro cartas comunitarias. El river agrega la quinta.'],
  wrong: {
    b: ['Three is the flop alone. The turn adds one more.', 'Tres es solo el flop. El turn agrega una más.'],
    c: ['Five appear only after the river.', 'Cinco aparecen solo después del river.'],
  },
});

/* ───────────── Lesson 1.1.5: Actions ───────────── */

add('the-five-actions', 0, {
  type: 'multi',
  prompt: ['Your opponent bets 4 on the flop and it is your turn. Tap every action you can take.', 'Tu rival apuesta 4 en el flop y es tu turno. Toca cada acción que puedes tomar.'],
  scenario: { heroCards: ['Qs', 'Qc'], board: ['Kh', '7d', '2c'], pot: 14, toCall: 4 },
  options: [['a', 'Call', 'Igualar'], ['b', 'Raise', 'Subir'], ['c', 'Fold', 'Retirarse'], ['d', 'Check', 'Pasar']],
  answer: ['a', 'b', 'c'],
  explain: ['Facing a bet you can call to match it, raise the price or fold your cards.', 'Frente a una apuesta puedes igualar para cubrirla, subir el precio o retirarte.'],
  wrong: { d: ['Checking is only possible when nobody has bet this round. There is a 4-chip bet to answer.', 'Pasar solo es posible cuando nadie ha apostado en esta ronda. Hay una apuesta de 4 fichas que responder.'] },
});

add('the-five-actions', 1, {
  type: 'scenario',
  prompt: ['Nobody has bet on this flop and you check. What did you just do?', 'Nadie ha apostado en este flop y pasas. ¿Qué acabas de hacer?'],
  scenario: { heroCards: ['9h', '9c'], board: ['Ad', '6s', '3h'], pot: 8 },
  options: [
    ['a', 'Put in nothing and stayed in', 'No puse nada y sigo en la mano'],
    ['b', 'Gave up my cards', 'Renuncié a mis cartas'],
    ['c', 'Matched the last bet', 'Igualé la última apuesta'],
  ],
  answer: 'a',
  explain: ['A check puts in nothing and passes the turn to the next player. You stay in the hand.', 'Pasar no pone nada y cede el turno al siguiente jugador. Sigues en la mano.'],
  wrong: {
    b: ['Giving up your cards is folding. A check keeps you in the hand.', 'Renunciar a tus cartas es retirarse. Pasar te mantiene en la mano.'],
    c: ['Nobody has bet, so there is nothing to match.', 'Nadie ha apostado, así que no hay nada que igualar.'],
  },
});

add('the-five-actions', 2, {
  type: 'choice',
  prompt: ['You have 20 chips in a 1/2 no-limit game. Nobody has bet on the flop. What is the smallest bet you can make?', 'Tienes 20 fichas en una partida 1/2 sin límite. Nadie ha apostado en el flop. ¿Cuál es la apuesta más pequeña que puedes hacer?'],
  options: [['a', '2 chips', '2 fichas'], ['b', '1 chip', '1 ficha'], ['c', '4 chips', '4 fichas']],
  answer: 'a',
  explain: ['With 20 chips behind, your minimum bet is one big blind, or 2 chips.', 'Con 20 fichas disponibles, la apuesta mínima es una ciega grande, o sea, 2 fichas.'],
  wrong: {
    b: ['You could open for 1 chip only if it were your last chip.', 'Solo podrías abrir por 1 ficha si fuera la última que te queda.'],
    c: ['You may bet 4, but the smallest legal bet is one big blind: 2 chips.', 'Puedes apostar 4, pero la apuesta legal más pequeña es una ciega grande: 2 fichas.'],
  },
});

add('the-five-actions', 3, {
  type: 'truefalse',
  prompt: ['Before the flop, the first player to act may check.', 'Antes del flop, el primer jugador en actuar puede pasar.'],
  options: TF,
  answer: 'f',
  explain: ['Before the flop the big blind counts as a bet, so the first player must call, raise or fold.', 'Antes del flop la ciega grande cuenta como una apuesta, así que el primer jugador debe igualar, subir o retirarse.'],
  wrong: { t: ['There is already a bet you have not matched: the big blind. You can no longer check.', 'Ya hay una apuesta que no has igualado: la ciega grande. Ya no puedes pasar.'] },
});

add('the-five-actions', 4, {
  type: 'choice',
  prompt: ['Before the flop in a 1/2 game, a player just calls the 2-chip big blind. What is this called?', 'Antes del flop en una partida 1/2, un jugador solo iguala la ciega grande de 2 fichas. ¿Cómo se llama esto?'],
  options: [['a', 'Limping', 'Limpear'], ['b', 'Raising', 'Subir'], ['c', 'Checking', 'Pasar'], ['d', 'Folding', 'Retirarse']],
  answer: 'a',
  explain: ['A call puts in just enough to match the current bet. Calling only the big blind before the flop is called limping.', 'Igualar es poner justo lo necesario para cubrir la apuesta actual. Igualar solo la ciega grande antes del flop se llama limpear.'],
  wrong: {
    b: ['A raise adds more than the current bet. This player only matched it.', 'Subir agrega más que la apuesta actual. Este jugador solo la igualó.'],
    c: ['The player put in 2 chips. A check puts in nothing.', 'El jugador puso 2 fichas. Pasar no pone nada.'],
  },
});

add('the-five-actions', 5, {
  type: 'choice',
  prompt: ['In no-limit Hold’em, what is the most you can raise?', 'En Hold’em sin límite, ¿cuánto es lo máximo que puedes subir?'],
  options: [
    ['a', 'Every chip you have', 'Todas tus fichas'],
    ['b', 'Double the current bet', 'El doble de la apuesta actual'],
    ['c', 'One big blind', 'Una ciega grande'],
  ],
  answer: 'a',
  explain: ['A raise matches the bet and adds more. In no-limit Hold’em the most you can raise is every chip you have.', 'Subir es igualar la apuesta y agregar más. En Hold’em sin límite lo máximo que puedes subir son todas tus fichas.'],
  wrong: {
    b: ['No-limit has no cap except your own stack.', 'Sin límite no tiene tope, salvo tu propio stack.'],
    c: ['One big blind is the smallest bet, not the largest raise.', 'Una ciega grande es la apuesta más pequeña, no la subida más grande.'],
  },
});

add('the-five-actions', 6, {
  type: 'scenario',
  prompt: ['Everyone only called the 2-chip big blind. You are the big blind with 7♣ 2♦. What is your play?', 'Todos solo igualaron la ciega grande de 2 fichas. Eres la ciega grande con 7♣ 2♦. ¿Cuál es tu jugada?'],
  scenario: { position: 'BB', heroCards: ['7c', '2d'], note: ['1/2 game. Nobody raised.', 'Partida 1/2. Nadie subió.'] },
  options: [['a', 'Check', 'Pasar'], ['b', 'Fold', 'Retirarse'], ['c', 'Call 2 more', 'Igualar 2 más']],
  answer: 'a',
  explain: ['Checking is free here, so you see the flop without adding a chip. Folding would throw away a hand for nothing.', 'Aquí pasar es gratis, así que ves el flop sin agregar fichas. Retirarte sería tirar una mano a cambio de nada.'],
  wrong: {
    b: ['Never fold when checking is free. Even a weak hand gets to see the flop for nothing.', 'Nunca te retires cuando pasar es gratis. Incluso una mano débil puede ver el flop sin costo.'],
    c: ['Your blind already matches the 2-chip price. There is nothing to call.', 'Tu ciega ya cubre el precio de 2 fichas. No hay nada que igualar.'],
  },
});

add('the-five-actions', 7, {
  type: 'truefalse',
  prompt: ['Checking first and then raising after someone bets (a check-raise) is allowed in cardrooms, tournaments and online games.', 'Pasar primero y luego subir cuando alguien apuesta (check-raise) está permitido en salas, torneos y juegos en línea.'],
  options: TF,
  answer: 't',
  explain: ['Standard no-limit Hold’em allows a check-raise: you check, someone bets, and you raise when the action returns.', 'El Hold’em sin límite estándar permite el check-raise: pasas, alguien apuesta y subes cuando la acción vuelve a ti.'],
  wrong: { f: ['It is allowed. Checking does not stop you from raising later in the same round.', 'Está permitido. Pasar no te impide subir más tarde en la misma ronda.'] },
});

add('the-five-actions', 8, {
  type: 'choice',
  prompt: ['Someone bets 10 and you want to raise to 20. What do you say?', 'Alguien apuesta 10 y quieres subir a 20. ¿Qué dices?'],
  options: [
    ['a', '"Raise to 20"', '"Subo a 20"'],
    ['b', '"I call your 10 and raise 10"', '"Igualo tus 10 y subo 10"'],
    ['c', 'Push 10, then 10 more, silently', 'Empujar 10 y luego 10 más, en silencio'],
  ],
  answer: 'a',
  explain: ['Say your whole action at once. "Raise to 20" leaves no doubt about what you mean.', 'Di toda tu acción de una vez. "Subo a 20" no deja dudas sobre lo que quieres hacer.'],
  wrong: {
    b: ['That is a string bet, and the dealer may hold you to just the call.', 'Eso es una apuesta en cadena, y el repartidor puede dejarte solo en igualar.'],
    c: ['Adding chips in two separate motions is a string bet too.', 'Agregar fichas en dos movimientos separados también es una apuesta en cadena.'],
  },
});

add('the-five-actions', 9, {
  type: 'scenario',
  prompt: ['You face a bet of 6 chips and have put in nothing this round. How many chips do you put in to call?', 'Enfrentas una apuesta de 6 fichas y no has puesto nada en esta ronda. ¿Cuántas fichas pones para igualar?'],
  scenario: { heroCards: ['Ah', 'Td'], board: ['Tc', '5s', '3d'], pot: 16 },
  options: [['a', '6', '6'], ['b', '3', '3'], ['c', '12', '12'], ['d', '0', '0']],
  answer: 'a',
  explain: ['A call matches the current bet. You have nothing in yet, so you put in all 6.', 'Igualar cubre la apuesta actual. Todavía no has puesto nada, así que pones los 6.'],
  wrong: {
    c: ['12 would be a raise. To stay in at the current price, you only match 6.', '12 sería una subida. Para seguir al precio actual, solo cubres 6.'],
    d: ['Putting in nothing is a check, and you cannot check when facing a bet.', 'No poner nada es pasar, y no puedes pasar frente a una apuesta.'],
  },
});

/* ───────────── Lesson 1.2.1: Pairs, two pair, three of a kind ───────────── */

add('spot-a-pair', 2, {
  type: 'choice',
  prompt: ['Your hand is Q♠ Q♥ A♦ 9♣ 5♠. Which cards are the kickers?', 'Tu mano es Q♠ Q♥ A♦ 9♣ 5♠. ¿Cuáles son los kickers?'],
  options: [['a', 'A♦ 9♣ 5♠', 'A♦ 9♣ 5♠'], ['b', 'Q♠ Q♥', 'Q♠ Q♥'], ['c', 'A♦ only', 'Solo el A♦']],
  answer: 'a',
  explain: ['A hand is always five cards. With one pair, the three leftover cards still count and are called kickers.', 'Una mano siempre tiene cinco cartas. Con un par, las tres cartas sobrantes siguen contando y se llaman kickers.'],
  wrong: {
    b: ['The two queens are the pair itself. Kickers are the other cards.', 'Las dos reinas son el par. Los kickers son las otras cartas.'],
    c: ['The ace is a kicker, but so are the 9 and the 5. All three leftover cards count.', 'El as es kicker, pero también el 9 y el 5. Las tres cartas sobrantes cuentan.'],
  },
});

add('spot-a-pair', 3, {
  type: 'multi',
  prompt: ['Tap every hand that is one pair.', 'Toca cada mano que sea un par.'],
  options: [
    ['a', 'Q♠ Q♥ A♦ 9♣ 5♠', 'Q♠ Q♥ A♦ 9♣ 5♠'],
    ['b', 'A♠ K♦ J♣ 8♥ 4♠', 'A♠ K♦ J♣ 8♥ 4♠'],
    ['c', '7♦ 7♣ K♥ 6♠ 2♦', '7♦ 7♣ K♥ 6♠ 2♦'],
    ['d', 'J♥ T♠ 8♦ 5♣ 3♥', 'J♥ T♠ 8♦ 5♣ 3♥'],
  ],
  answer: ['a', 'c'],
  explain: ['One pair is two cards of one rank plus three kickers: queens in the first hand, sevens in the third.', 'Un par son dos cartas del mismo valor más tres kickers: reinas en la primera mano, sietes en la tercera.'],
  wrong: {
    b: ['No two cards share a rank, so this is high card: ace high.', 'Ninguna carta repite valor, así que es carta alta: carta alta de as.'],
    d: ['No two cards share a rank, so this is jack high.', 'Ninguna carta repite valor, así que es carta alta de jota.'],
  },
});

add('spot-a-pair', 4, {
  type: 'order',
  prompt: ['Order these hands from weakest to strongest.', 'Ordena estas manos de la más débil a la más fuerte.'],
  options: [['a', 'Three of a kind', 'Trío'], ['b', 'High card', 'Carta alta'], ['c', 'Two pair', 'Doble par'], ['d', 'One pair', 'Un par']],
  answer: ['b', 'd', 'c', 'a'],
  explain: ['High card is weakest, then one pair, then two pair, and three of a kind is the strongest of the four common hands.', 'Carta alta es la más débil, luego un par, luego doble par, y el trío es la más fuerte de las cuatro manos comunes.'],
});

add('spot-a-pair', 5, {
  type: 'scenario',
  prompt: ['You hold a pocket pair and the flop brings a third eight. What do you have?', 'Tienes una pareja de mano y el flop trae un tercer ocho. ¿Qué tienes?'],
  scenario: { heroCards: ['8s', '8d'], board: ['8h', 'Kc', '3d'] },
  options: [['a', 'A set of eights', 'Un set de ochos'], ['b', 'Trips', 'Trips'], ['c', 'Two pair', 'Doble par'], ['d', 'One pair', 'Un par']],
  answer: 'a',
  explain: ['A pair in your hand plus one matching card on the board is a set. The board shows only one eight, so it is hard for others to see.', 'Un par en tu mano más una carta igual en la mesa es un set. La mesa muestra un solo ocho, así que a los demás les cuesta verlo.'],
  wrong: {
    b: ['Trips is one card in your hand plus a pair on the board. Here the pair is in your hand.', 'Trips es una carta en tu mano más un par en la mesa. Aquí el par está en tu mano.'],
    c: ['All three eights share one rank, so this is three of a kind, not two pair.', 'Los tres ochos tienen el mismo valor, así que es un trío, no doble par.'],
  },
});

add('spot-a-pair', 6, {
  type: 'truefalse',
  prompt: ['You hold A♠ 8♦ and the board shows 8♥ 8♣. Another player holding the last eight would also have trips, and the kickers would decide.', 'Tienes A♠ 8♦ y la mesa muestra 8♥ 8♣. Otro jugador con el último ocho también tendría trips, y decidirían los kickers.'],
  options: TF,
  answer: 't',
  explain: ['With trips everyone can see the pair on the board. A player with the last eight has the same three of a kind, so the kickers decide.', 'Con trips todos ven el par de la mesa. Un jugador con el último ocho tiene el mismo trío, así que deciden los kickers.'],
  wrong: { f: ['Both players use the 8♥ 8♣ from the board plus their own eight. The hands tie on rank, so kickers break it.', 'Los dos usan el 8♥ 8♣ de la mesa más su propio ocho. Empatan en valor, así que los kickers deciden.'] },
});

add('spot-a-pair', 7, {
  type: 'scenario',
  prompt: ['Both players made three of a kind by the river. Who wins?', 'Los dos jugadores formaron un trío en el river. ¿Quién gana?'],
  scenario: { heroCards: ['9s', '9h'], villainCards: ['8c', '8d'], board: ['9d', '8s', '2c', 'Kh', '5d'] },
  options: [['a', 'You: three nines', 'Tú: trío de nueves'], ['b', 'Opponent: three eights', 'Rival: trío de ochos'], ['c', 'Split pot', 'Bote repartido']],
  answer: 'a',
  explain: ['Between two three-of-a-kind hands, the higher rank wins. Three nines beat three eights.', 'Entre dos tríos gana el de valor más alto. Trío de nueves le gana a trío de ochos.'],
  wrong: {
    b: ['Compare the rank of the three cards: nines are higher than eights.', 'Compara el valor de las tres cartas: los nueves son más altos que los ochos.'],
    c: ['The hands share a category but not a rank, so one of them wins outright.', 'Las manos comparten categoría pero no valor, así que una gana sola.'],
  },
});

add('spot-a-pair', 8, {
  type: 'scenario',
  prompt: ['Your pair of threes meets your opponent’s ace-high hand. Who wins?', 'Tu par de treses se enfrenta a la mano de carta alta de as de tu rival. ¿Quién gana?'],
  scenario: { heroCards: ['3c', '3d'], villainCards: ['Ah', 'Js'], board: ['Kd', '9s', '7c', '5h', '2s'] },
  options: [['a', 'You: pair of threes', 'Tú: par de treses'], ['b', 'Opponent: ace high', 'Rival: carta alta de as'], ['c', 'Split pot', 'Bote repartido']],
  answer: 'a',
  explain: ['Start with the hand category. Any pair, even threes, beats high card, even ace high.', 'Empieza por la categoría de la mano. Cualquier par, incluso de treses, le gana a carta alta, incluso de as.'],
  wrong: { b: ['The ace is the highest single card, but category comes first: a pair beats high card.', 'El as es la carta suelta más alta, pero la categoría va primero: un par le gana a carta alta.'] },
});

/* ───────────── Lesson 1.2.2: The stronger hands ───────────── */

add('stronger-hands', 2, {
  type: 'multi',
  prompt: ['Tap every hand that is a flush. Check the suit symbol on every card.', 'Toca cada mano que sea color. Fíjate en la figura del palo, no en el color.'],
  options: [
    ['a', 'A♥ J♥ 9♥ 5♥ 2♥', 'A♥ J♥ 9♥ 5♥ 2♥'],
    ['b', 'K♦ T♦ 8♦ 6♦ 3♦', 'K♦ T♦ 8♦ 6♦ 3♦'],
    ['c', 'Q♥ 9♦ 7♥ 4♦ 2♥', 'Q♥ 9♦ 7♥ 4♦ 2♥'],
    ['d', '9♠ 8♦ 7♣ 6♥ 5♠', '9♠ 8♦ 7♣ 6♥ 5♠'],
  ],
  answer: ['a', 'b'],
  explain: ['A flush is five cards of one suit that do not run in order: all hearts in the first hand, all diamonds in the second.', 'Un color son cinco cartas del mismo palo que no van en orden: todo corazones en la primera mano, todo diamantes en la segunda.'],
  wrong: {
    c: ['It mixes hearts and diamonds, so the five cards are not one suit. Check the symbol on every card.', 'Las cinco cartas son rojas, pero mezclan corazones y diamantes. Compara la figura, no el color.'],
    d: ['Five ranks in a row in mixed suits is a straight, not a flush.', 'Cinco valores seguidos de palos mezclados es una escalera, no un color.'],
  },
});

add('stronger-hands', 3, {
  type: 'choice',
  prompt: ['K♠ K♦ K♣ 6♥ 6♠: what is this hand called?', 'K♠ K♦ K♣ 6♥ 6♠: ¿cómo se llama esta mano?'],
  options: [['a', 'Kings full of sixes', 'Full de reyes con seises'], ['b', 'Sixes full of kings', 'Full de seises con reyes'], ['c', 'Two pair', 'Doble par'], ['d', 'Three kings', 'Trío de reyes']],
  answer: 'a',
  explain: ['Three of one rank plus two of another is a full house. Say the rank of the three first, then the pair: kings full of sixes.', 'Tres de un valor más dos de otro es un full house. Di primero el valor del trío y luego el del par: full de reyes con seises.'],
  wrong: {
    b: ['Name the three-of-a-kind part first. There are three kings and two sixes.', 'Nombra primero la parte del trío. Hay tres reyes y dos seises.'],
    d: ['Three kings alone ignores the pair of sixes. Together they make a full house.', 'Trío de reyes ignora el par de seises. Juntos forman un full house.'],
  },
});

add('stronger-hands', 4, {
  type: 'truefalse',
  prompt: ['J♠ J♥ J♦ J♣ A♠ is four of a kind, and it uses every jack in the deck.', 'J♠ J♥ J♦ J♣ A♠ es un póker, y usa todas las jotas de la baraja.'],
  options: TF,
  answer: 't',
  explain: ['Four of a kind, or quads, is all four cards of one rank plus a kicker. The deck holds one jack in each suit, so quads use every one.', 'El póker son las cuatro cartas de un valor más un kicker. La baraja tiene una jota de cada palo, así que el póker las usa todas.'],
  wrong: { f: ['There are only four suits, so four jacks are all the jacks there are.', 'Solo hay cuatro palos, así que cuatro jotas son todas las jotas que existen.'] },
});

add('stronger-hands', 5, {
  type: 'order',
  prompt: ['Order these hands from strongest to weakest.', 'Ordena estas manos de la más fuerte a la más débil.'],
  options: [['a', 'Four of a kind', 'Póker'], ['b', 'Royal flush', 'Escalera real'], ['c', 'Full house', 'Full house'], ['d', 'Straight flush', 'Escalera de color']],
  answer: ['b', 'd', 'a', 'c'],
  explain: ['No hand beats a royal flush. A straight flush is a straight and a flush at once, so it beats four of a kind, which beats a full house.', 'Ninguna mano le gana a la escalera real. La escalera de color es escalera y color a la vez, así que le gana al póker, que le gana al full house.'],
});

add('stronger-hands', 6, {
  type: 'choice',
  prompt: ['Showdown: 9-9-9-2-2 against 8-8-8-A-A. Who wins?', 'Showdown: 9-9-9-2-2 contra 8-8-8-A-A. ¿Quién gana?'],
  options: [['a', 'Nines full of twos', 'Full de nueves con doses'], ['b', 'Eights full of aces', 'Full de ochos con ases'], ['c', 'Split pot', 'Bote repartido']],
  answer: 'a',
  explain: ['For two full houses, compare the three-of-a-kind part first. Three nines beat three eights, so the pair never comes into it.', 'Con dos full house, compara primero la parte del trío. Tres nueves le ganan a tres ochos, así que el par no cuenta.'],
  wrong: {
    b: ['Aces are higher than twos, but the pair only matters when both players share the same three of a kind.', 'Los ases son más altos que los doses, pero el par solo importa cuando los dos tienen el mismo trío.'],
    c: ['The threes differ, nines against eights, so one hand wins.', 'Los tríos son distintos, nueves contra ochos, así que una mano gana.'],
  },
});

add('stronger-hands', 7, {
  type: 'scenario',
  prompt: ['Three hearts are on the board and both players have a flush. Who wins?', 'Hay tres corazones en la mesa y los dos jugadores tienen color. ¿Quién gana?'],
  scenario: { heroCards: ['Ah', '3h'], villainCards: ['Qh', 'Th'], board: ['Kh', '9h', '6h', '2c', 'Jd'] },
  options: [['a', 'You: ace-high flush', 'Tú: color al as'], ['b', 'Opponent: king-high flush', 'Rival: color al rey'], ['c', 'Split pot', 'Bote repartido']],
  answer: 'a',
  explain: ['Compare the highest card in each five-card flush first. Your A♥ tops their K♥ Q♥ T♥ 9♥, so your flush wins.', 'Compara primero la carta más alta de cada color de cinco cartas. Tu A♥ supera su K♥ Q♥ T♥ 9♥, así que tu color gana.'],
  wrong: {
    b: ['Their flush is K♥ Q♥ T♥ 9♥ 6♥. Your flush starts with the ace, which is higher than the king.', 'Su color es K♥ Q♥ T♥ 9♥ 6♥. Tu color empieza con el as, que es más alto que el rey.'],
    c: ['The top cards differ, ace against king, so there is no tie.', 'Las cartas más altas son distintas, as contra rey, así que no hay empate.'],
  },
});

add('stronger-hands', 8, {
  type: 'scenario',
  prompt: ['You made the ace-high flush. Your opponent shows K♦ K♣ on this paired board. Who wins?', 'Formaste el color al as. Tu rival muestra K♦ K♣ en esta mesa con par. ¿Quién gana?'],
  scenario: { heroCards: ['As', '9s'], villainCards: ['Kd', 'Kc'], board: ['7s', '7d', 'Ks', '4s', '2h'] },
  options: [['a', 'Opponent: full house', 'Rival: full house'], ['b', 'You: ace-high flush', 'Tú: color al as'], ['c', 'Split pot', 'Bote repartido']],
  answer: 'a',
  explain: ['Their K♦ K♣ with the K♠ and the pair of sevens make kings full of sevens. A full house always beats a flush.', 'Su K♦ K♣ con el K♠ y el par de sietes forman full de reyes con sietes. Un full house siempre le gana a un color.'],
  wrong: {
    b: ['Your flush is strong, but the board pair made a full house possible, and a full house beats a flush.', 'Tu color es fuerte, pero el par de la mesa hizo posible un full house, y el full house le gana al color.'],
    c: ['The hands are in different categories, so one wins outright.', 'Las manos son de categorías distintas, así que una gana sola.'],
  },
});

add('stronger-hands', 9, {
  type: 'truefalse',
  prompt: ['A straight beats a flush.', 'Una escalera le gana a un color.'],
  options: TF,
  answer: 'f',
  explain: ['A flush always beats a straight. Five hearts beat five ranks in a row in mixed suits.', 'Un color siempre le gana a una escalera. Cinco corazones le ganan a cinco valores seguidos de palos mezclados.'],
  wrong: { t: ['It is the other way around: the flush sits one step higher on the ladder.', 'Es al revés: el color está un escalón más arriba.'] },
});

/* ───────────── Lesson 1.2.3: Your best five cards ───────────── */

add('best-five-cards', 2, {
  type: 'choice',
  prompt: ['Your best hand uses all five board cards and neither of your private cards. What is this called?', 'Tu mejor mano usa las cinco cartas de la mesa y ninguna de tus cartas privadas. ¿Cómo se llama esto?'],
  options: [['a', 'Playing the board', 'Jugar la mesa'], ['b', 'A set', 'Un set'], ['c', 'A kicker', 'Un kicker']],
  answer: 'a',
  explain: ['In Hold’em you may use two, one or no private cards. Using all five board cards is called playing the board.', 'En Hold’em puedes usar dos, una o ninguna carta privada. Usar las cinco cartas de la mesa se llama jugar la mesa.'],
  wrong: {
    b: ['A set is a pocket pair plus one matching board card. It always uses both private cards.', 'Un set es una pareja de mano más una carta igual en la mesa. Siempre usa tus dos cartas privadas.'],
    c: ['A kicker is a side card in a hand, not a way of using the board.', 'Un kicker es una carta de desempate, no una forma de usar la mesa.'],
  },
});

add('best-five-cards', 3, {
  type: 'scenario',
  prompt: ['Four hearts are on the board. How many of your private cards play in your best hand?', 'Hay cuatro corazones en la mesa. ¿Cuántas de tus cartas privadas juegan en tu mejor mano?'],
  scenario: { heroCards: ['Ah', '3d'], board: ['Kh', '9h', '6h', '2h', 'Qc'] },
  options: [['a', 'One: the A♥', 'Una: el A♥'], ['b', 'Both cards', 'Las dos'], ['c', 'Neither card', 'Ninguna']],
  answer: 'a',
  explain: ['You use only the A♥ with K♥ 9♥ 6♥ 2♥ for an ace-high flush. Your 3♦ does not play.', 'Usas solo el A♥ con K♥ 9♥ 6♥ 2♥ para un color al as. Tu 3♦ no juega.'],
  wrong: {
    b: ['The 3♦ is not a heart and cannot help. Your best five use just one private card.', 'El 3♦ no es corazón y no ayuda. Tus mejores cinco usan solo una carta privada.'],
    c: ['The board alone has only four hearts. Your A♥ completes the flush.', 'La mesa sola tiene solo cuatro corazones. Tu A♥ completa el color.'],
  },
});

add('best-five-cards', 4, {
  type: 'choice',
  prompt: ['You hold 5♣ 4♣ and the board is A♠ K♦ Q♥ J♣ T♠. What is your best hand?', 'Tienes 5♣ 4♣ y la mesa es A♠ K♦ Q♥ J♣ T♠. ¿Cuál es tu mejor mano?'],
  options: [['a', 'Ace-high straight (the board)', 'Escalera al as (la mesa)'], ['b', 'Five high', 'Carta alta de cinco'], ['c', 'One pair', 'Un par']],
  answer: 'a',
  explain: ['The board itself is an ace-high straight. You play the board and split the pot with anyone who cannot beat it.', 'La mesa misma es una escalera al as. Juegas la mesa y repartes el bote con quien no pueda superarla.'],
  wrong: {
    b: ['Your hand is the best five of all seven cards, and the five board cards make a straight.', 'Tu mano son las mejores cinco de las siete cartas, y las cinco de la mesa forman una escalera.'],
    c: ['No two of the seven cards share a rank, so there is no pair.', 'Ninguna de las siete cartas repite valor, así que no hay par.'],
  },
});

add('best-five-cards', 5, {
  type: 'multi',
  prompt: ['The board shows four ranks in a row. Tap every holding that makes a straight.', 'La mesa muestra cuatro valores seguidos. Toca cada mano que forme escalera.'],
  scenario: { board: ['9s', '8d', '7c', '6h', '2s'] },
  options: [
    ['a', 'T♦ 3♣', 'T♦ 3♣', ['Td', '3c']],
    ['b', '5♣ K♦', '5♣ K♦', ['5c', 'Kd']],
    ['c', 'A♥ A♦', 'A♥ A♦', ['Ah', 'Ad']],
    ['d', 'J♣ 4♥', 'J♣ 4♥', ['Jc', '4h']],
  ],
  answer: ['a', 'b'],
  explain: ['With 9-8-7-6 on the board, a single ten makes T-9-8-7-6 and a single five makes 9-8-7-6-5.', 'Con 9-8-7-6 en la mesa, un solo diez forma T-9-8-7-6 y un solo cinco forma 9-8-7-6-5.'],
  wrong: {
    c: ['Aces do not touch 9-8-7-6. You need a ten or a five.', 'Los ases no conectan con 9-8-7-6. Necesitas un diez o un cinco.'],
    d: ['A jack needs a ten too, and a four needs a five. Neither alone completes the run.', 'Una jota también necesita un diez, y un cuatro necesita un cinco. Ninguno solo completa la serie.'],
  },
});

add('best-five-cards', 6, {
  type: 'scenario',
  prompt: ['Four hearts are on the board and you hold just one heart. Do you have a flush?', 'Hay cuatro corazones en la mesa y tienes un solo corazón. ¿Tienes color?'],
  scenario: { heroCards: ['Jh', '4c'], board: ['Kh', '9h', '6h', '2h', 'Qc'] },
  options: [['a', 'Yes: king-high flush', 'Sí: color al rey'], ['b', 'No: you need two hearts', 'No: necesitas dos corazones'], ['c', 'No: only jack high', 'No: solo carta alta de jota']],
  answer: 'a',
  explain: ['Four hearts on the board plus one heart in your hand make a flush: K♥ J♥ 9♥ 6♥ 2♥.', 'Cuatro corazones en la mesa más un corazón en tu mano forman color: K♥ J♥ 9♥ 6♥ 2♥.'],
  wrong: {
    b: ['Hold’em has no rule about how many private cards you use. One heart is enough here.', 'Hold’em no exige un número de cartas privadas. Aquí basta un corazón.'],
    c: ['Count the hearts across all seven cards: there are five, so you have a flush.', 'Cuenta los corazones en las siete cartas: hay cinco, así que tienes color.'],
  },
});

add('best-five-cards', 7, {
  type: 'truefalse',
  prompt: ['When you play the board, you can collect your share without showing your cards.', 'Cuando juegas la mesa, puedes cobrar tu parte sin mostrar tus cartas.'],
  options: TF,
  answer: 'f',
  explain: ['Even when you play the board, you still show your cards at showdown to claim your share.', 'Aunque juegues la mesa, igual muestras tus cartas en el showdown para reclamar tu parte.'],
  wrong: { t: ['Show your cards. The dealer needs to see that nobody beats the board before splitting the pot.', 'Muestra tus cartas. El repartidor necesita ver que nadie supera la mesa antes de repartir el bote.'] },
});

add('best-five-cards', 8, {
  type: 'scenario',
  prompt: ['The board is a straight. You hold 3♦ 4♥ and your opponent shows a pair of twos. Who wins?', 'La mesa es una escalera. Tienes 3♦ 4♥ y tu rival muestra un par de doses. ¿Quién gana?'],
  scenario: { heroCards: ['3d', '4h'], villainCards: ['2s', '2d'], board: ['Tc', 'Jd', 'Qs', 'Kh', 'Ac'] },
  options: [['a', 'Split pot', 'Bote repartido'], ['b', 'Opponent: pair of twos', 'Rival: par de doses'], ['c', 'You win alone', 'Ganas tú solo']],
  answer: 'a',
  explain: ['Both players use the T-J-Q-K-A straight on the board as their best five cards, so nobody beats the board and the pot is split.', 'Los dos usan la escalera T-J-Q-K-A de la mesa como sus mejores cinco cartas, así que nadie supera la mesa y el bote se reparte.'],
  wrong: {
    b: ['A pair is weaker than the straight on the board, and your opponent may use that straight too.', 'Un par es más débil que la escalera de la mesa, y tu rival también puede usarla.'],
    c: ['Your 3 and 4 do not play. You and your opponent hold the same five cards.', 'Tu 3 y tu 4 no juegan. Tú y tu rival tienen las mismas cinco cartas.'],
  },
});

/* ───────────── Lesson 1.2.4: Breaking ties ───────────── */

add('break-a-tie', 3, {
  type: 'scenario',
  prompt: ['You and your opponent both have a pair of queens. Who wins?', 'Tú y tu rival tienen un par de reinas. ¿Quién gana?'],
  scenario: { heroCards: ['Qh', 'Ac'], villainCards: ['Qs', 'Kh'], board: ['Qd', '9c', '6s', '4h', '2d'] },
  options: [['a', 'You: ace kicker', 'Tú: kicker de as'], ['b', 'Opponent: king kicker', 'Rival: kicker de rey'], ['c', 'Split pot', 'Bote repartido']],
  answer: 'a',
  explain: ['The pairs match, so compare the next highest card. Your ace kicker beats their king kicker.', 'Los pares son iguales, así que compara la siguiente carta más alta. Tu kicker de as le gana a su kicker de rey.'],
  wrong: {
    b: ['The king is a fine kicker, but the ace is higher.', 'El rey es buen kicker, pero el as es más alto.'],
    c: ['A split needs all five ranks to match. The kickers differ: ace against king.', 'Para repartir deben coincidir los cinco valores. Los kickers son distintos: as contra rey.'],
  },
});

/* ───────────── Lesson 1.2.5: Where an ace fits ───────────── */

add('where-an-ace-fits', 2, {
  type: 'choice',
  prompt: ['Which straight wins: 5-4-3-2-A or 6-5-4-3-2?', '¿Qué escalera gana: 5-4-3-2-A o 6-5-4-3-2?'],
  options: [['a', '6-5-4-3-2', '6-5-4-3-2'], ['b', '5-4-3-2-A', '5-4-3-2-A'], ['c', 'They split', 'Se reparten']],
  answer: 'a',
  explain: ['In the wheel the ace counts as one, so 5-4-3-2-A is only five-high. A six-high straight beats it.', 'En la wheel el as vale uno, así que 5-4-3-2-A es solo una escalera al cinco. Una escalera al seis le gana.'],
  wrong: {
    b: ['The ace plays low in the wheel. It is a five-high straight, not ace-high.', 'En la wheel el as juega bajo. Es una escalera al cinco, no al as.'],
    c: ['The top cards differ, six against five, so the six-high straight wins.', 'Las cartas más altas son distintas, seis contra cinco, así que gana la escalera al seis.'],
  },
});

add('where-an-ace-fits', 3, {
  type: 'multi',
  prompt: ['Tap every run that is a real straight.', 'Toca cada serie que sea una escalera de verdad.'],
  options: [
    ['a', 'A-K-Q-J-T', 'A-K-Q-J-T'],
    ['b', '5-4-3-2-A', '5-4-3-2-A'],
    ['c', 'K-A-2-3-4', 'K-A-2-3-4'],
    ['d', 'Q-K-A-2-3', 'Q-K-A-2-3'],
    ['e', '9-8-7-6-5', '9-8-7-6-5'],
  ],
  answer: ['a', 'b', 'e'],
  explain: ['The ace can sit at either end of a straight, as in Broadway or the wheel, but never in the middle.', 'El as puede ir en cualquiera de los dos extremos de una escalera, como en Broadway o la wheel, pero nunca en el medio.'],
  wrong: {
    c: ['No wrapping around: K-A-2-3-4 puts the ace in the middle. It is just ace high.', 'No se da la vuelta: K-A-2-3-4 pone el as en el medio. Es solo carta alta de as.'],
    d: ['Q-K-A-2-3 wraps around the ace, so it is not a straight.', 'Q-K-A-2-3 da la vuelta por el as, así que no es escalera.'],
  },
});

add('where-an-ace-fits', 4, {
  type: 'truefalse',
  prompt: ['A wheel in spades beats a wheel in hearts.', 'Una wheel de picas le gana a una wheel de corazones.'],
  options: TF,
  answer: 'f',
  explain: ['Suits never break ties, so two identical straights split the pot. Only a hand of five cards of one suit, a straight flush, would be higher.', 'Los palos nunca rompen empates, así que dos escaleras idénticas se reparten el bote. Solo cinco cartas del mismo palo, una escalera de color, serían más altas.'],
  wrong: { t: ['No suit ranks above another in Hold’em. Same five ranks means a split.', 'En Hold’em ningún palo vale más que otro. Los mismos cinco valores significan reparto.'] },
});

add('where-an-ace-fits', 5, {
  type: 'scenario',
  prompt: ['Six cards in a row are available to you. What is your best hand?', 'Tienes seis cartas seguidas a tu alcance. ¿Cuál es tu mejor mano?'],
  scenario: { heroCards: ['9c', '4d'], board: ['8s', '7h', '6d', '5c', '2h'] },
  options: [['a', 'Nine-high straight', 'Escalera al nueve'], ['b', 'Eight-high straight', 'Escalera al ocho'], ['c', 'A six-card straight', 'Escalera de seis cartas']],
  answer: 'a',
  explain: ['A hand is only ever five cards, so use the highest five in the run: 9-8-7-6-5.', 'Una mano siempre tiene solo cinco cartas, así que usa las cinco más altas de la serie: 9-8-7-6-5.'],
  wrong: {
    b: ['8-7-6-5-4 is a straight too, but your nine makes a higher one.', '8-7-6-5-4 también es escalera, pero tu nueve forma una más alta.'],
    c: ['There is no six-card hand. Only the best five cards count.', 'No existen manos de seis cartas. Solo cuentan las mejores cinco.'],
  },
});

add('where-an-ace-fits', 6, {
  type: 'choice',
  prompt: ['A♠ 2♠ 3♠ 4♠ 5♠: which hand is this?', 'A♠ 2♠ 3♠ 4♠ 5♠: ¿qué mano es esta?'],
  options: [['a', 'Straight flush', 'Escalera de color'], ['b', 'Five-high straight', 'Escalera al cinco'], ['c', 'Ace-high flush', 'Color al as'], ['d', 'Royal flush', 'Escalera real']],
  answer: 'a',
  explain: ['Five cards in a row, all spades, make a straight flush. This one is sometimes called a steel wheel.', 'Cinco cartas seguidas, todas de picas, forman una escalera de color. A esta a veces se le llama steel wheel.'],
  wrong: {
    b: ['It is a wheel, but all five cards are one suit, which makes it more than a straight.', 'Es una wheel, pero las cinco cartas son del mismo palo, lo que la hace más que una escalera.'],
    c: ['It is a flush, but the cards also run in order, which makes it a straight flush.', 'Es color, pero las cartas además van seguidas, lo que la hace escalera de color.'],
    d: ['A royal flush is the ace-high straight flush, A-K-Q-J-T. Here the ace plays low.', 'La escalera real es la escalera de color al as, A-K-Q-J-T. Aquí el as juega bajo.'],
  },
});

add('where-an-ace-fits', 7, {
  type: 'order',
  prompt: ['Order these five-card hands from strongest to weakest.', 'Ordena estas manos de cinco cartas de la más fuerte a la más débil.'],
  options: [['a', '5-4-3-2-A', '5-4-3-2-A'], ['b', 'A-K-Q-J-T', 'A-K-Q-J-T'], ['c', 'Q-K-A-2-3', 'Q-K-A-2-3'], ['d', '6-5-4-3-2', '6-5-4-3-2']],
  answer: ['b', 'd', 'a', 'c'],
  explain: ['Broadway is the highest straight, six-high beats the five-high wheel, and Q-K-A-2-3 is no straight at all, just ace high.', 'Broadway es la escalera más alta, la escalera al seis le gana a la wheel al cinco, y Q-K-A-2-3 no es escalera, solo carta alta de as.'],
});

add('where-an-ace-fits', 8, {
  type: 'scenario',
  prompt: ['You made the wheel. Your opponent shows 6♠ 3♦. Who wins?', 'Formaste la wheel. Tu rival muestra 6♠ 3♦. ¿Quién gana?'],
  scenario: { heroCards: ['Ah', '3c'], villainCards: ['6s', '3d'], board: ['5d', '4s', '2c', 'Kh', '9d'] },
  options: [['a', 'Opponent: six-high straight', 'Rival: escalera al seis'], ['b', 'You: your ace is higher', 'Tú: tu as es más alto'], ['c', 'Split pot', 'Bote repartido']],
  answer: 'a',
  explain: ['Your A-2-3-4-5 is a five-high straight. Their 2-3-4-5-6 is six-high, so it wins.', 'Tu A-2-3-4-5 es una escalera al cinco. Su 2-3-4-5-6 es al seis, así que gana.'],
  wrong: {
    b: ['In the wheel the ace counts as one, so your straight tops out at the five.', 'En la wheel el as vale uno, así que tu escalera llega solo al cinco.'],
    c: ['The straights have different top cards, six against five.', 'Las escaleras tienen cartas altas distintas, seis contra cinco.'],
  },
});

/* ───────────── Lesson 1.3.1: Stack in big blinds ───────────── */

add('count-your-chips', 0, {
  type: 'scenario',
  prompt: ['You sit down with 60 chips in a 1/2 game. How many big blinds is your stack?', 'Te sientas con 60 fichas en una partida 1/2. ¿Cuántas ciegas grandes es tu stack?'],
  scenario: { stack: 60, note: ['Stakes 1/2.', 'Niveles 1/2.'] },
  options: [['a', '30', '30'], ['b', '60', '60'], ['c', '120', '120'], ['d', '20', '20']],
  answer: 'a',
  explain: ['Divide your stack by the big blind: 60 ÷ 2 = 30 big blinds.', 'Divide tu stack entre la ciega grande: 60 ÷ 2 = 30 ciegas grandes.'],
  wrong: {
    b: ['60 is the chip count. Divide it by the 2-chip big blind.', '60 es el número de fichas. Divídelo entre la ciega grande de 2 fichas.'],
    c: ['That multiplies by 2. Divide by the big blind instead.', 'Eso multiplica por 2. Hay que dividir entre la ciega grande.'],
  },
});

add('count-your-chips', 2, {
  type: 'multi',
  prompt: ['Tap every stack that equals 20 big blinds.', 'Toca cada stack que equivalga a 20 ciegas grandes.'],
  options: [
    ['a', '40 chips at 1/2', '40 fichas en 1/2'],
    ['b', '1,000 chips at 25/50', '1,000 fichas en 25/50'],
    ['c', '200 chips at 1/2', '200 fichas en 1/2'],
    ['d', '500 chips at 25/50', '500 fichas en 25/50'],
  ],
  answer: ['a', 'b'],
  explain: ['40 ÷ 2 = 20 and 1,000 ÷ 50 = 20. Measuring in big blinds lets you compare stacks at any table.', '40 ÷ 2 = 20 y 1,000 ÷ 50 = 20. Medir en ciegas grandes te deja comparar stacks en cualquier mesa.'],
  wrong: {
    c: ['200 ÷ 2 = 100 big blinds, not 20.', '200 ÷ 2 = 100 ciegas grandes, no 20.'],
    d: ['500 ÷ 50 = 10 big blinds, not 20.', '500 ÷ 50 = 10 ciegas grandes, no 20.'],
  },
});

add('count-your-chips', 3, {
  type: 'order',
  prompt: ['Order these stacks from shortest to deepest, measured in big blinds.', 'Ordena estos stacks del más corto al más profundo, medidos en ciegas grandes.'],
  options: [['a', '200 chips at 1/2', '200 fichas en 1/2'], ['b', '500 chips at 25/50', '500 fichas en 25/50'], ['c', '40 chips at 1/2', '40 fichas en 1/2']],
  answer: ['b', 'c', 'a'],
  explain: ['500 at 25/50 is only 10 big blinds, 40 at 1/2 is 20, and 200 at 1/2 is 100. The most chips is not always the deepest stack.', '500 en 25/50 son solo 10 ciegas grandes, 40 en 1/2 son 20, y 200 en 1/2 son 100. Más fichas no siempre es el stack más profundo.'],
});

add('count-your-chips', 4, {
  type: 'truefalse',
  prompt: ['150 chips in a 5/10 game is a stack of 15 big blinds.', '150 fichas en una partida 5/10 es un stack de 15 ciegas grandes.'],
  options: TF,
  answer: 't',
  explain: ['The big blind is 10, and 150 ÷ 10 = 15 big blinds.', 'La ciega grande es 10, y 150 ÷ 10 = 15 ciegas grandes.'],
  wrong: { f: ['Divide by the big blind, the second number: 150 ÷ 10 = 15.', 'Divide entre la ciega grande, el segundo número: 150 ÷ 10 = 15.'] },
});

/* ───────────── Lesson 1.3.2: Reading stacks ───────────── */

add('read-a-stack', 0, {
  type: 'scenario',
  prompt: ['Your stack is one full column of 20 green 25-chips plus 4 loose green 25-chips. What is it worth?', 'Tu stack es una columna completa de 20 fichas verdes de 25 más 4 fichas verdes sueltas de 25. ¿Cuánto vale?'],
  scenario: { note: ['Green chips are worth 25 each.', 'Cada ficha verde vale 25.'] },
  options: [['a', '600', '600'], ['b', '524', '524'], ['c', '500', '500'], ['d', '120', '120']],
  answer: 'a',
  explain: ['One column is 20 × 25 = 500, and the 4 loose chips add 4 × 25 = 100, for 600.', 'Una columna es 20 × 25 = 500, y las 4 fichas sueltas suman 4 × 25 = 100, para 600.'],
  wrong: {
    b: ['Each loose chip is worth 25, not 1. Four of them add 100.', 'Cada ficha suelta vale 25, no 1. Las cuatro suman 100.'],
    c: ['That is only the column. Add the 4 loose chips too.', 'Eso es solo la columna. Suma también las 4 fichas sueltas.'],
    d: ['120 counts chips, not value. Multiply by 25 first.', '120 cuenta fichas, no valor. Primero multiplica por 25.'],
  },
});

add('read-a-stack', 2, {
  type: 'choice',
  prompt: ['How much is one column of 20 red 5-chips?', '¿Cuánto vale una columna de 20 fichas rojas de 5?'],
  options: [['a', '100', '100'], ['b', '20', '20'], ['c', '25', '25'], ['d', '200', '200']],
  answer: 'a',
  explain: ['Check the value, then multiply by 20: 20 × 5 = 100, the most common column in live games.', 'Revisa el valor y multiplica por 20: 20 × 5 = 100, la columna más común en las partidas en vivo.'],
  wrong: {
    b: ['20 is the number of chips. Each one is worth 5.', '20 es el número de fichas. Cada una vale 5.'],
    d: ['20 × 5 is 100, not 200.', '20 × 5 es 100, no 200.'],
  },
});

add('read-a-stack', 3, {
  type: 'order',
  prompt: ['Order these columns of 20 chips from lowest to highest value.', 'Ordena estas columnas de 20 fichas del menor al mayor valor.'],
  options: [['a', 'Black 100-chips', 'Fichas negras de 100'], ['b', 'White 1-chips', 'Fichas blancas de 1'], ['c', 'Green 25-chips', 'Fichas verdes de 25'], ['d', 'Red 5-chips', 'Fichas rojas de 5']],
  answer: ['b', 'd', 'c', 'a'],
  explain: ['A column of 20 is worth 20 in white, 100 in red, 500 in green and 2,000 in black.', 'Una columna de 20 vale 20 en blancas, 100 en rojas, 500 en verdes y 2,000 en negras.'],
});

add('read-a-stack', 4, {
  type: 'truefalse',
  prompt: ['You have 300 chips and your only opponent has 80. In this hand you can lose at most 80 chips to that player.', 'Tienes 300 fichas y tu único rival tiene 80. En esta mano puedes perder como máximo 80 fichas ante ese jugador.'],
  options: TF,
  answer: 't',
  explain: ['Your opponent started the hand with 80 chips, so they can never win more than 80 from you. The smaller stack limits what is at stake.', 'Tu rival empezó la mano con 80 fichas, así que nunca puede ganarte más de 80. El stack más pequeño limita lo que está en juego.'],
  wrong: { f: ['Your opponent can only win the 80 chips they can match. The small stack sets the limit.', 'Tu rival solo puede ganar las 80 fichas que puede cubrir. El stack pequeño fija el límite.'] },
});

add('read-a-stack', 5, {
  type: 'choice',
  prompt: ['When you play live, where should your higher-value chips be?', 'Cuando juegas en vivo, ¿dónde deben estar tus fichas de mayor valor?'],
  options: [['a', 'Visible at the front of your stack', 'Visibles al frente de tu stack'], ['b', 'Hidden behind smaller chips', 'Escondidas detrás de las pequeñas'], ['c', 'Off the table until needed', 'Fuera de la mesa hasta usarlas']],
  answer: 'a',
  explain: ['Keep your higher-value chips visible at the front so other players can read your stack.', 'Mantén tus fichas de mayor valor visibles al frente para que los demás puedan leer tu stack.'],
  wrong: {
    b: ['Hiding big chips makes your stack hard to read. Keep them visible at the front.', 'Esconder las fichas grandes hace difícil leer tu stack. Mantenlas visibles al frente.'],
    c: ['You can only bet the chips on the table, so keep them there and in view.', 'Solo puedes apostar las fichas que están en la mesa, así que déjalas ahí y a la vista.'],
  },
});

add('read-a-stack', 6, {
  type: 'truefalse',
  prompt: ['If you cannot see another player’s stack clearly, you may ask for a count.', 'Si no puedes ver con claridad el stack de otro jugador, puedes pedir que lo cuenten.'],
  options: TF,
  answer: 't',
  explain: ['You may ask for a count whenever you cannot see a stack clearly. Knowing the stacks tells you what is really at stake.', 'Puedes pedir que lo cuenten siempre que no veas bien un stack. Conocer los stacks te dice qué está realmente en juego.'],
  wrong: { f: ['Asking for a count is allowed. It helps you know how much is really at stake.', 'Pedir que lo cuenten está permitido. Te ayuda a saber cuánto está realmente en juego.'] },
});

add('read-a-stack', 7, {
  type: 'scenario',
  prompt: ['A player has two columns of 20 red 5-chips and 2 loose red 5-chips. What is the stack worth?', 'Un jugador tiene dos columnas de 20 fichas rojas de 5 y 2 fichas rojas sueltas de 5. ¿Cuánto vale el stack?'],
  scenario: { note: ['Red chips are worth 5 each.', 'Cada ficha roja vale 5.'] },
  options: [['a', '210', '210'], ['b', '202', '202'], ['c', '110', '110'], ['d', '42', '42']],
  answer: 'a',
  explain: ['Each column of 20 red chips is 100, so two columns are 200. The 2 loose chips add 10, for 210.', 'Cada columna de 20 fichas rojas es 100, así que dos columnas son 200. Las 2 sueltas suman 10, para 210.'],
  wrong: {
    b: ['The loose chips are worth 5 each, so they add 10, not 2.', 'Las fichas sueltas valen 5 cada una, así que suman 10, no 2.'],
    c: ['There are two matching columns, so count 100 twice.', 'Hay dos columnas iguales, así que cuenta 100 dos veces.'],
    d: ['42 is the number of chips. Multiply by 5 for the value.', '42 es el número de fichas. Multiplica por 5 para el valor.'],
  },
});

/* ───────────── Lesson 1.3.3: Legal raises ───────────── */

add('size-a-legal-raise', 0, {
  type: 'scenario',
  prompt: ['A player bets 8 on the flop. What is the smallest full raise you can make?', 'Un jugador apuesta 8 en el flop. ¿Cuál es la subida completa más pequeña que puedes hacer?'],
  scenario: { board: ['Qd', '7s', '4c'], pot: 28, note: ['No-limit Hold’em, 1/2.', 'Hold’em sin límite, 1/2.'] },
  options: [['a', 'To 16', 'A 16'], ['b', 'To 10', 'A 10'], ['c', 'To 9', 'A 9'], ['d', 'To 24', 'A 24']],
  answer: 'a',
  explain: ['A full raise must add at least the last increase. The bet added 8, so the smallest raise is 8 + 8 = 16.', 'Una subida completa debe agregar al menos el último aumento. La apuesta agregó 8, así que la subida mínima es 8 + 8 = 16.'],
  wrong: {
    b: ['Adding one big blind is not enough. The raise must add at least the 8 the bet added.', 'Agregar una ciega grande no basta. La subida debe agregar al menos los 8 que agregó la apuesta.'],
    d: ['You may raise to 24, but it is not the smallest legal raise.', 'Puedes subir a 24, pero no es la subida legal más pequeña.'],
  },
});

add('size-a-legal-raise', 2, {
  type: 'truefalse',
  prompt: ['The smallest legal raise is always double the current bet.', 'La subida legal más pequeña siempre es el doble de la apuesta actual.'],
  options: TF,
  answer: 'f',
  explain: ['Smallest raise total = current bet + size of the last increase. It is not simply double the current bet.', 'Total de la subida mínima = apuesta actual + tamaño del último aumento. No es simplemente el doble de la apuesta actual.'],
  wrong: { t: ['Doubling only works when the bet was the first increase. After a raise, add the last increase instead.', 'Doblar solo sirve cuando la apuesta fue el primer aumento. Después de una subida, suma el último aumento.'] },
});

add('size-a-legal-raise', 3, {
  type: 'scenario',
  prompt: ['Blinds are 1/2. The first player raises to 7. What is the smallest re-raise total?', 'Las ciegas son 1/2. El primer jugador sube a 7. ¿Cuál es el total de la resubida más pequeña?'],
  scenario: { position: 'CO', note: ['Before the flop. Big blind 2.', 'Antes del flop. Ciega grande 2.'] },
  options: [['a', '12', '12'], ['b', '14', '14'], ['c', '9', '9'], ['d', '10', '10']],
  answer: 'a',
  explain: ['The raise to 7 added 5 to the big blind of 2. The smallest re-raise is 7 + 5 = 12.', 'La subida a 7 agregó 5 a la ciega grande de 2. La resubida más pequeña es 7 + 5 = 12.'],
  wrong: {
    b: ['14 is double the bet. The rule adds the last increase, 5, not the whole bet.', '14 es el doble de la apuesta. La regla suma el último aumento, 5, no toda la apuesta.'],
    c: ['9 adds only 2. A re-raise must add at least the 5 the last raise added.', '9 agrega solo 2. Una resubida debe agregar al menos los 5 que agregó la última subida.'],
  },
});

add('size-a-legal-raise', 4, {
  type: 'choice',
  prompt: ['After the flop, player A bets 20 and player B raises to 50. What is player C’s smallest re-raise?', 'Después del flop, el jugador A apuesta 20 y el jugador B sube a 50. ¿Cuál es la resubida más pequeña del jugador C?'],
  options: [['a', 'To 80', 'A 80'], ['b', 'To 100', 'A 100'], ['c', 'To 70', 'A 70'], ['d', 'To 60', 'A 60']],
  answer: 'a',
  explain: ['B’s raise added 30 (from 20 to 50). C must add at least 30 more: 50 + 30 = 80.', 'La subida de B agregó 30 (de 20 a 50). C debe agregar al menos 30 más: 50 + 30 = 80.'],
  wrong: {
    b: ['100 doubles the bet. The smallest raise adds only the last increase of 30.', '100 dobla la apuesta. La subida mínima agrega solo el último aumento de 30.'],
    c: ['70 adds A’s bet of 20, but the last increase was B’s 30.', '70 suma la apuesta de 20 de A, pero el último aumento fue el de 30 de B.'],
  },
});

add('size-a-legal-raise', 5, {
  type: 'choice',
  prompt: ['A player raises to 10. The next player has only 13 chips and goes all-in. How much did the all-in add?', 'Un jugador sube a 10. El siguiente tiene solo 13 fichas y va all-in. ¿Cuánto agregó el all-in?'],
  options: [['a', '3', '3'], ['b', '13', '13'], ['c', '8', '8']],
  answer: 'a',
  explain: ['The price went from 10 to 13, so the all-in added just 3, less than a full raise. Going all-in is always allowed.', 'El precio pasó de 10 a 13, así que el all-in agregó solo 3, menos que una subida completa. Ir all-in siempre está permitido.'],
  wrong: {
    b: ['13 is the total, not the increase. Subtract the 10 already bet.', '13 es el total, no el aumento. Resta los 10 ya apostados.'],
    c: ['A full raise would have added 8. With 13 chips, this all-in adds only 3.', 'Una subida completa habría agregado 8. Con 13 fichas, este all-in agrega solo 3.'],
  },
});

add('size-a-legal-raise', 6, {
  type: 'multi',
  prompt: ['You raised to 10. A player goes all-in for 13 and everyone else calls. Tap every action you may take.', 'Subiste a 10. Un jugador va all-in por 13 y todos los demás igualan. Toca cada acción que puedes tomar.'],
  scenario: { toCall: 3, note: ['Standard cardroom rules.', 'Reglas estándar de sala.'] },
  options: [['a', 'Call the extra 3', 'Igualar los 3 extra'], ['b', 'Fold', 'Retirarse'], ['c', 'Raise again', 'Volver a subir']],
  answer: ['a', 'b'],
  explain: ['An all-in smaller than a full raise does not reopen the betting for players who already acted. You may call the extra 3 or fold.', 'Un all-in menor que una subida completa no reabre las apuestas para quienes ya actuaron. Puedes igualar los 3 extra o retirarte.'],
  wrong: { c: ['The all-in added only 3, less than a full raise, so you may not raise again.', 'El all-in agregó solo 3, menos que una subida completa, así que no puedes volver a subir.'] },
});

add('size-a-legal-raise', 7, {
  type: 'truefalse',
  prompt: ['You may go all-in even when your chips are less than a full raise.', 'Puedes ir all-in aunque tus fichas sean menos que una subida completa.'],
  options: TF,
  answer: 't',
  explain: ['Going all-in is always allowed, for any number of chips. It just may not reopen the betting.', 'Ir all-in siempre está permitido, por cualquier cantidad de fichas. Solo que puede no reabrir las apuestas.'],
  wrong: { f: ['A short stack can always put in every chip it has. The minimum raise rule never stops an all-in.', 'Un stack corto siempre puede poner todas sus fichas. La regla de subida mínima nunca impide un all-in.'] },
});

add('size-a-legal-raise', 8, {
  type: 'order',
  prompt: ['The big blind is 2 and a player raises to 6. Put the steps for the smallest re-raise in order.', 'La ciega grande es 2 y un jugador sube a 6. Ordena los pasos para la resubida más pequeña.'],
  options: [
    ['a', 'Raise to at least 10', 'Subir al menos a 10'],
    ['b', 'Last increase: 6 - 2 = 4', 'Último aumento: 6 - 2 = 4'],
    ['c', 'Add it: 6 + 4 = 10', 'Sumarlo: 6 + 4 = 10'],
  ],
  answer: ['b', 'c', 'a'],
  explain: ['Find the last increase, add it to the current bet, and that total is your smallest legal re-raise: 10.', 'Encuentra el último aumento, súmalo a la apuesta actual, y ese total es tu resubida legal más pequeña: 10.'],
});

/* ───────────── Lesson 1.3.4: All-in and side pots ───────────── */

add('what-all-in-means', 0, {
  type: 'scenario',
  prompt: ['You go all-in for 30. Two opponents each call 30, then keep betting between themselves. Which chips can you win?', 'Vas all-in por 30. Dos rivales igualan 30 cada uno y luego siguen apostando entre ellos. ¿Qué fichas puedes ganar?'],
  scenario: { stack: 30, note: ['You are all-in.', 'Estás all-in.'] },
  options: [['a', 'The 90-chip main pot only', 'Solo el bote principal de 90'], ['b', 'Main pot and side pot', 'Bote principal y secundario'], ['c', 'Only your own 30', 'Solo tus propias 30']],
  answer: 'a',
  explain: ['You can win only the chips matched against your 30: 30 from each player, a 90-chip main pot. Their extra bets form a side pot.', 'Solo puedes ganar las fichas igualadas contra tus 30: 30 de cada jugador, un bote principal de 90. Sus apuestas extra forman un bote secundario.'],
  wrong: {
    b: ['You had no chips to match the extra bets, so the side pot is only for the other two players.', 'No tenías fichas para igualar las apuestas extra, así que el bote secundario es solo de los otros dos.'],
    c: ['Each opponent matched your 30, so you can win their 30 as well: 90 in all.', 'Cada rival igualó tus 30, así que puedes ganar también sus 30: 90 en total.'],
  },
});

add('what-all-in-means', 1, {
  type: 'choice',
  prompt: ['Your opponent bets 500 and you have only 120 chips on the table. Which is true?', 'Tu rival apuesta 500 y solo tienes 120 fichas en la mesa. ¿Qué es verdad?'],
  options: [
    ['a', 'You can still play for your 120', 'Igual puedes jugar por tus 120'],
    ['b', 'Add money from your pocket or fold', 'Saca dinero del bolsillo o retírate'],
    ['c', 'You are forced to fold', 'Estás obligado a retirarte'],
  ],
  answer: 'a',
  explain: ['Poker is played table stakes: you bet only the chips you had on the table when the hand began, and nobody can push you out by betting more than you have.', 'El póker se juega con la regla de table stakes: solo apuestas las fichas que tenías en la mesa al empezar la mano, y nadie puede sacarte de la mano apostando más de lo que tienes.'],
  wrong: {
    b: ['Nobody can add money from a pocket in the middle of a hand. Only the chips on the table play.', 'Nadie puede sacar dinero del bolsillo en medio de una mano. Solo juegan las fichas de la mesa.'],
    c: ['A bigger bet cannot push you out of the hand. You may play for every chip you have.', 'Una apuesta más grande no puede sacarte de la mano. Puedes jugar por todas tus fichas.'],
  },
});

add('what-all-in-means', 2, {
  type: 'scenario',
  prompt: ['You have 200 chips and your only opponent has 60. What is the effective stack?', 'Tienes 200 fichas y tu único rival tiene 60. ¿Cuál es el stack efectivo?'],
  scenario: { stack: 200, note: ['Opponent stack: 60.', 'Stack del rival: 60.'] },
  options: [['a', '60', '60'], ['b', '200', '200'], ['c', '140', '140'], ['d', '260', '260']],
  answer: 'a',
  explain: ['The smaller stack sets the most either player can win or lose, so the effective stack is 60. Your other 140 are not at risk.', 'El stack más pequeño fija lo máximo que cualquiera puede ganar o perder, así que el stack efectivo es 60. Tus otras 140 no están en riesgo.'],
  wrong: {
    b: ['Your opponent can never put in more than 60, so you cannot win or lose 200 here.', 'Tu rival nunca puede poner más de 60, así que aquí no puedes ganar ni perder 200.'],
    c: ['140 is the part of your stack that is not at risk. The effective stack is the smaller stack, 60.', '140 es la parte de tu stack que no está en riesgo. El stack efectivo es el menor, 60.'],
  },
});

add('what-all-in-means', 3, {
  type: 'truefalse',
  prompt: ['You bet 100 and your only opponent calls all-in for 40. The 60 nobody matched comes back to you.', 'Apuestas 100 y tu único rival iguala all-in por 40. Los 60 que nadie igualó vuelven a ti.'],
  options: TF,
  answer: 't',
  explain: ['If you bet more than any opponent can match, the part nobody matched comes back to you. Only 40 from each of you is at stake.', 'Si apuestas más de lo que cualquier rival puede igualar, la parte que nadie igualó vuelve a ti. Solo están en juego 40 de cada uno.'],
  wrong: { f: ['Nobody matched those 60 chips, so they cannot be won. They return to you.', 'Nadie igualó esas 60 fichas, así que no se pueden ganar. Vuelven a ti.'] },
});

add('what-all-in-means', 5, {
  type: 'multi',
  prompt: ['A goes all-in for 50. B and C each have 150 and go all-in too. Tap every player who can win the 200-chip side pot.', 'A va all-in por 50. B y C tienen 150 cada uno y también van all-in. Toca cada jugador que puede ganar el bote secundario de 200.'],
  options: [['a', 'Player B', 'Jugador B'], ['b', 'Player C', 'Jugador C'], ['c', 'Player A', 'Jugador A']],
  answer: ['a', 'b'],
  explain: ['B and C each put 100 more into the side pot. Only they can win it, because A had no chips left to match it.', 'B y C pusieron 100 más cada uno en el bote secundario. Solo ellos pueden ganarlo, porque a A no le quedaban fichas para igualarlo.'],
  wrong: { c: ['A can win only the 150-chip main pot. A had no chips to put into the side pot.', 'A solo puede ganar el bote principal de 150. A no tenía fichas para poner en el bote secundario.'] },
});

add('what-all-in-means', 6, {
  type: 'truefalse',
  prompt: ['At showdown, the dealer settles the main pot first.', 'En el showdown, el repartidor resuelve primero el bote principal.'],
  options: TF,
  answer: 'f',
  explain: ['The dealer settles the side pot first and the main pot last.', 'El repartidor resuelve primero el bote secundario y al final el bote principal.'],
  wrong: { t: ['It is the reverse: side pot first, main pot last.', 'Es al revés: primero el bote secundario, al final el principal.'] },
});

add('what-all-in-means', 7, {
  type: 'choice',
  prompt: ['A (all-in, main pot only) shows four of a kind, B a flush, C two pair. Who wins each pot?', 'A (all-in, solo bote principal) muestra póker, B color y C doble par. ¿Quién gana cada bote?'],
  options: [
    ['a', 'A main, B side', 'A el principal, B el secundario'],
    ['b', 'A wins both pots', 'A gana los dos botes'],
    ['c', 'B wins both pots', 'B gana los dos botes'],
    ['d', 'A main, C side', 'A el principal, C el secundario'],
  ],
  answer: 'a',
  explain: ['The side pot is settled first between B and C: the flush wins it. Then A’s four of a kind beats the flush for the main pot.', 'El bote secundario se resuelve primero entre B y C: el color lo gana. Luego el póker de A le gana al color en el bote principal.'],
  wrong: {
    b: ['A could not match the side pot, so A cannot win it, however strong the hand.', 'A no pudo igualar el bote secundario, así que no puede ganarlo, por fuerte que sea su mano.'],
    c: ['B wins the side pot, but A’s four of a kind beats the flush in the main pot.', 'B gana el bote secundario, pero el póker de A le gana al color en el bote principal.'],
    d: ['Two pair loses to a flush, so C does not win the side pot.', 'El doble par pierde contra el color, así que C no gana el bote secundario.'],
  },
});

add('what-all-in-means', 8, {
  type: 'order',
  prompt: ['A hand has three pots. Put them in the order the dealer pays them.', 'Una mano tiene tres botes. Ordénalos como los paga el repartidor.'],
  options: [['a', 'Main pot (4 players)', 'Bote principal (4 jugadores)'], ['b', 'Side pot 1 (3 players)', 'Bote secundario 1 (3 jugadores)'], ['c', 'Side pot 2 (2 players)', 'Bote secundario 2 (2 jugadores)']],
  answer: ['c', 'b', 'a'],
  explain: ['Pay side pots first, starting with the one with the fewest players, and the main pot last. Settling from the outside in keeps every live hand in play.', 'Paga primero los botes secundarios, empezando por el que tiene menos jugadores, y al final el bote principal. Resolver de afuera hacia adentro mantiene en juego toda mano viva.'],
});

add('what-all-in-means', 9, {
  type: 'scenario',
  prompt: ['Two opponents each put in 20 and you call all-in for your last 8. How big is the main pot?', 'Dos rivales ponen 20 cada uno y tú igualas all-in con tus últimas 8. ¿De cuánto es el bote principal?'],
  scenario: { stack: 8, note: ['Ignore the blinds for this count.', 'Ignora las ciegas para esta cuenta.'] },
  options: [['a', '24', '24'], ['b', '48', '48'], ['c', '8', '8'], ['d', '40', '40']],
  answer: 'a',
  explain: ['Your 8 plus 8 from each opponent make a 24-chip main pot. Their other 12 each, 24 in all, go into a side pot.', 'Tus 8 más 8 de cada rival forman un bote principal de 24 fichas. Sus otras 12 cada uno, 24 en total, van a un bote secundario.'],
  wrong: {
    b: ['48 is every chip in the middle. You can only win what was matched against your 8.', '48 son todas las fichas del centro. Solo puedes ganar lo igualado contra tus 8.'],
    d: ['40 is the two opponents’ chips alone. The main pot is 8 from each of the three players.', '40 son solo las fichas de los dos rivales. El bote principal son 8 de cada uno de los tres jugadores.'],
  },
});

/* ───────────── Lesson 1.3.5: Game format ───────────── */

add('choose-a-game-format', 0, {
  type: 'scenario',
  prompt: ['You have 45 minutes free and want to be able to stop after any hand. Which format fits?', 'Tienes 45 minutos libres y quieres poder parar después de cualquier mano. ¿Qué formato te conviene?'],
  scenario: { note: ['45 minutes until you must leave.', '45 minutos hasta que debas irte.'] },
  options: [['a', 'Cash game', 'Partida de cash'], ['b', 'Tournament', 'Torneo']],
  answer: 'a',
  explain: ['Cash games let you join or leave between hands. A tournament keeps you playing toward a finishing place.', 'Las partidas de cash te dejan entrar o salir entre manos. Un torneo te mantiene jugando por un puesto final.'],
  wrong: { b: ['In a tournament you stay in until you are eliminated or the event ends, which may take far longer.', 'En un torneo sigues hasta que te eliminan o termina el evento, lo que puede tardar mucho más.'] },
});

add('choose-a-game-format', 1, {
  type: 'multi',
  prompt: ['Tap every feature of a cash game.', 'Toca cada característica de una partida de cash.'],
  options: [
    ['a', 'Blinds stay the same', 'Las ciegas no cambian'],
    ['b', 'You can leave between hands', 'Puedes irte entre manos'],
    ['c', 'Blinds rise over time', 'Las ciegas suben con el tiempo'],
    ['d', 'Prizes go by finishing place', 'Premios según el puesto final'],
  ],
  answer: ['a', 'b'],
  explain: ['In a cash game the blinds stay the same, your chips keep their value and you can leave between hands.', 'En una partida de cash las ciegas no cambian, tus fichas conservan su valor y puedes irte entre manos.'],
  wrong: {
    c: ['Rising blinds are a tournament feature.', 'Las ciegas que suben son propias de los torneos.'],
    d: ['Prizes by finishing place belong to tournaments.', 'Los premios por puesto final son de los torneos.'],
  },
});

add('choose-a-game-format', 2, {
  type: 'truefalse',
  prompt: ['Tournament chips can be cashed in whenever you leave.', 'Las fichas de torneo se pueden cambiar cuando te vayas.'],
  options: TF,
  answer: 'f',
  explain: ['Tournament chips cannot be cashed in. Prizes go by finishing place while the blinds rise over time.', 'Las fichas de torneo no se pueden cambiar. Los premios dependen del puesto final mientras las ciegas suben con el tiempo.'],
  wrong: { t: ['That describes cash game chips. Tournament chips only count toward your finishing place.', 'Eso describe las fichas de cash. Las fichas de torneo solo cuentan para tu puesto final.'] },
});

add('choose-a-game-format', 3, {
  type: 'choice',
  prompt: ['What do Smarter.Poker games use?', '¿Qué usan las partidas de Smarter.Poker?'],
  options: [['a', 'Play credits, never real money', 'Créditos de juego, nunca dinero real'], ['b', 'Real money', 'Dinero real'], ['c', 'Chips you cash at a cage', 'Fichas que cambias en caja']],
  answer: 'a',
  explain: ['Smarter.Poker uses play credits, not real-money gambling, so you can choose a format that fits your time and practice freely.', 'Smarter.Poker usa créditos de juego, no apuestas con dinero real, así que puedes elegir un formato según tu tiempo y practicar con libertad.'],
  wrong: {
    b: ['Smarter.Poker never uses real money.', 'Smarter.Poker nunca usa dinero real.'],
    c: ['Play credits are for practice. Nothing is cashed for money.', 'Los créditos de juego son para practicar. Nada se cambia por dinero.'],
  },
});

add('choose-a-game-format', 4, {
  type: 'choice',
  prompt: ['You are in a tournament and would like to stop for the night. When are you done?', 'Estás en un torneo y te gustaría parar por hoy. ¿Cuándo terminas?'],
  options: [
    ['a', 'When eliminated or the event ends', 'Cuando te eliminan o termina el evento'],
    ['b', 'After any hand, chips in hand', 'Después de cualquier mano, con tus fichas'],
    ['c', 'When the blinds go up', 'Cuando suben las ciegas'],
  ],
  answer: 'a',
  explain: ['In a tournament you stay in until you are eliminated or the event ends. Leaving with your chips after a hand is a cash game feature.', 'En un torneo sigues hasta que te eliminan o termina el evento. Irte con tus fichas después de una mano es propio del cash.'],
  wrong: {
    b: ['That is how a cash game works, not a tournament.', 'Así funciona una partida de cash, no un torneo.'],
    c: ['Rising blinds are normal in a tournament. They do not end your event.', 'Que suban las ciegas es normal en un torneo. No termina tu evento.'],
  },
});

/* ───────────── Lesson 1.4.1: Seat names ───────────── */

add('find-your-seat', 2, {
  type: 'order',
  prompt: ['Put the six seats of a six-player table in the order they act before the flop.', 'Ordena los seis asientos de una mesa de seis según actúan antes del flop.'],
  options: [['a', 'Button (BTN)', 'Botón (BTN)'], ['b', 'Under the gun (UTG)', 'Under the gun (UTG)'], ['c', 'Big blind (BB)', 'Ciega grande (BB)'], ['d', 'Cutoff (CO)', 'Cutoff (CO)'], ['e', 'Small blind (SB)', 'Ciega pequeña (SB)'], ['f', 'Hijack (HJ)', 'Hijack (HJ)']],
  answer: ['b', 'f', 'd', 'a', 'e', 'c'],
  explain: ['Before the flop the order is UTG, hijack, cutoff, button, small blind and big blind, which acts last.', 'Antes del flop el orden es UTG, hijack, cutoff, botón, ciega pequeña y ciega grande, que actúa al final.'],
});

add('find-your-seat', 3, {
  type: 'choice',
  prompt: ['Which seat sits one seat to the right of the button?', '¿Qué asiento está un asiento a la derecha del botón?'],
  options: [['a', 'Cutoff (CO)', 'Cutoff (CO)'], ['b', 'Hijack (HJ)', 'Hijack (HJ)'], ['c', 'Small blind (SB)', 'Ciega pequeña (SB)'], ['d', 'Under the gun (UTG)', 'Under the gun (UTG)']],
  answer: 'a',
  explain: ['The cutoff is one seat to the right of the button, so it acts just before the button.', 'El cutoff está un asiento a la derecha del botón, así que actúa justo antes del botón.'],
  wrong: {
    b: ['The hijack is two seats to the right of the button.', 'El hijack está dos asientos a la derecha del botón.'],
    c: ['The small blind is one seat to the left of the button.', 'La ciega pequeña está un asiento a la izquierda del botón.'],
    d: ['UTG is the first seat clockwise after the big blind.', 'UTG es el primer asiento en sentido horario después de la ciega grande.'],
  },
});

add('find-your-seat', 4, {
  type: 'choice',
  prompt: ['Everyone sees the flop at a six-player table. Which seat acts first?', 'Todos ven el flop en una mesa de seis. ¿Qué asiento actúa primero?'],
  options: [['a', 'Small blind (SB)', 'Ciega pequeña (SB)'], ['b', 'Under the gun (UTG)', 'Under the gun (UTG)'], ['c', 'Big blind (BB)', 'Ciega grande (BB)'], ['d', 'Button (BTN)', 'Botón (BTN)']],
  answer: 'a',
  explain: ['The small blind acts first after the flop. The button acts last on the flop, turn and river.', 'La ciega pequeña actúa primero después del flop. El botón actúa al final en el flop, el turn y el river.'],
  wrong: {
    b: ['UTG acts first only before the flop.', 'UTG actúa primero solo antes del flop.'],
    c: ['The big blind acts last before the flop and second after it.', 'La ciega grande actúa al final antes del flop y segunda después.'],
    d: ['The button acts last after the flop, not first.', 'El botón actúa al final después del flop, no primero.'],
  },
});

add('find-your-seat', 6, {
  type: 'multi',
  prompt: ['Nine-player table. Tap every late position seat.', 'Mesa de nueve jugadores. Toca cada asiento de posición tardía.'],
  options: [['a', 'Cutoff', 'Cutoff'], ['b', 'Button', 'Botón'], ['c', 'Hijack', 'Hijack'], ['d', 'UTG+2', 'UTG+2'], ['e', 'Lojack', 'Lojack']],
  answer: ['a', 'b'],
  explain: ['Late position is the cutoff and the button. The lojack and hijack are middle position, and UTG to UTG+2 are early.', 'La posición tardía es el cutoff y el botón. El lojack y el hijack son posición media, y de UTG a UTG+2 son temprana.'],
  wrong: {
    c: ['The hijack is middle position, with the lojack.', 'El hijack es posición media, junto con el lojack.'],
    d: ['UTG+2 is early position.', 'UTG+2 es posición temprana.'],
    e: ['The lojack is middle position.', 'El lojack es posición media.'],
  },
});

add('find-your-seat', 7, {
  type: 'truefalse',
  prompt: ['At a nine-player table, the small blind and big blind are called the blinds, not early position.', 'En una mesa de nueve, la ciega pequeña y la ciega grande se llaman las ciegas, no posición temprana.'],
  options: TF,
  answer: 't',
  explain: ['The seats split into early (UTG, UTG+1, UTG+2), middle (lojack, hijack), late (cutoff, button) and the blinds (small blind, big blind).', 'Los asientos se dividen en temprana (UTG, UTG+1, UTG+2), media (lojack, hijack), tardía (cutoff, botón) y las ciegas (ciega pequeña, ciega grande).'],
  wrong: { f: ['Early position is UTG, UTG+1 and UTG+2. The two blinds are their own group.', 'La posición temprana es UTG, UTG+1 y UTG+2. Las dos ciegas son su propio grupo.'] },
});

add('find-your-seat', 8, {
  type: 'scenario',
  prompt: ['You are in the cutoff. The hand ends and the button moves one seat clockwise. What is your seat now?', 'Estás en el cutoff. La mano termina y el botón avanza un asiento en sentido horario. ¿Cuál es tu asiento ahora?'],
  scenario: { position: 'CO', note: ['Six-player table. You stay in your chair.', 'Mesa de seis. Te quedas en tu silla.'] },
  options: [['a', 'Hijack (HJ)', 'Hijack (HJ)'], ['b', 'Button (BTN)', 'Botón (BTN)'], ['c', 'Cutoff (CO)', 'Cutoff (CO)'], ['d', 'Small blind (SB)', 'Ciega pequeña (SB)']],
  answer: 'a',
  explain: ['The button moved one seat to the left, away from you, so you are now two seats to its right: the hijack.', 'El botón avanzó un asiento a la izquierda, alejándose de ti, así que ahora estás dos asientos a su derecha: el hijack.'],
  wrong: {
    b: ['The button moves clockwise, to the left, away from the cutoff, not into your seat.', 'El botón se mueve en sentido horario, a la izquierda, alejándose del cutoff, no hacia tu asiento.'],
    c: ['Seat names move with the button every hand, even if you never move.', 'Los nombres de asiento cambian con el botón en cada mano, aunque tú no te muevas.'],
  },
});

/* ───────────── Lesson 1.4.2: Order of action ───────────── */

add('whose-turn-is-it', 0, {
  type: 'scenario',
  prompt: ['Six-player table, cards just dealt, blinds posted. Who acts first?', 'Mesa de seis, cartas recién repartidas y ciegas puestas. ¿Quién actúa primero?'],
  scenario: { note: ['Before the flop.', 'Antes del flop.'] },
  options: [['a', 'Under the gun (UTG)', 'Under the gun (UTG)'], ['b', 'Small blind (SB)', 'Ciega pequeña (SB)'], ['c', 'Big blind (BB)', 'Ciega grande (BB)'], ['d', 'Button (BTN)', 'Botón (BTN)']],
  answer: 'a',
  explain: ['Before the flop, action starts to the left of the big blind, with under the gun.', 'Antes del flop, la acción empieza a la izquierda de la ciega grande, con under the gun.'],
  wrong: {
    b: ['The small blind acts first after the flop. Before it, the blinds already have chips in, so action starts after them.', 'La ciega pequeña actúa primero después del flop. Antes, las ciegas ya pusieron fichas, así que la acción empieza después de ellas.'],
    c: ['The big blind acts last before the flop.', 'La ciega grande actúa al final antes del flop.'],
  },
});

add('whose-turn-is-it', 2, {
  type: 'order',
  prompt: ['All six players saw the flop. Put them in the order they act on the flop.', 'Los seis jugadores vieron el flop. Ordénalos según actúan en el flop.'],
  options: [['a', 'BTN', 'BTN'], ['b', 'HJ', 'HJ'], ['c', 'SB', 'SB'], ['d', 'UTG', 'UTG'], ['e', 'BB', 'BB'], ['f', 'CO', 'CO']],
  answer: ['c', 'e', 'd', 'b', 'f', 'a'],
  explain: ['From the flop on, action starts with the first player clockwise from the button: SB, BB, UTG, HJ, CO, and the button last.', 'Del flop en adelante, la acción empieza con el primer jugador en sentido horario desde el botón: SB, BB, UTG, HJ, CO, y el botón al final.'],
});

add('whose-turn-is-it', 3, {
  type: 'scenario',
  prompt: ['The small blind folded before the flop. The big blind, the cutoff and you on the button see the flop. Who acts first?', 'La ciega pequeña se retiró antes del flop. La ciega grande, el cutoff y tú en el botón ven el flop. ¿Quién actúa primero?'],
  scenario: { position: 'BTN', board: ['Td', '6c', '2h'], note: ['Three players on the flop.', 'Tres jugadores en el flop.'] },
  options: [['a', 'Big blind', 'Ciega grande'], ['b', 'Cutoff', 'Cutoff'], ['c', 'You, the button', 'Tú, el botón']],
  answer: 'a',
  explain: ['Skip anyone who folded. With the small blind gone, the big blind is the first player clockwise from the button.', 'Salta a quien se retiró. Sin la ciega pequeña, la ciega grande es el primer jugador en sentido horario desde el botón.'],
  wrong: {
    b: ['The cutoff acts after both blinds on the flop.', 'El cutoff actúa después de las dos ciegas en el flop.'],
    c: ['The button acts last after the flop whenever it is still in the hand.', 'El botón actúa al final después del flop siempre que siga en la mano.'],
  },
});

add('whose-turn-is-it', 4, {
  type: 'choice',
  prompt: ['The flop comes. How do you find who acts first?', 'Sale el flop. ¿Cómo encuentras quién actúa primero?'],
  options: [
    ['a', 'Button, then clockwise to first live player', 'Botón, luego horario al primero con cartas'],
    ['b', 'Start with UTG every time', 'Empieza siempre por UTG'],
    ['c', 'Start with whoever raised', 'Empieza por quien subió'],
  ],
  answer: 'a',
  explain: ['After the flop, find the button and trace clockwise to the first player who still has cards. Wait for your turn before you act.', 'Después del flop, encuentra el botón y avanza en sentido horario hasta el primer jugador que todavía tiene cartas. Espera tu turno antes de actuar.'],
  wrong: {
    b: ['UTG starts only before the flop, when you count from the big blind.', 'UTG empieza solo antes del flop, cuando cuentas desde la ciega grande.'],
    c: ['The order of action depends on seats, not on who raised.', 'El orden de acción depende de los asientos, no de quién subió.'],
  },
});

add('whose-turn-is-it', 5, {
  type: 'truefalse',
  prompt: ['If the button is still in the hand, it always acts last after the flop.', 'Si el botón sigue en la mano, siempre actúa al final después del flop.'],
  options: TF,
  answer: 't',
  explain: ['After the flop you count from the button, so the button is always the last player to act while it has cards.', 'Después del flop se cuenta desde el botón, así que el botón siempre es el último en actuar mientras tenga cartas.'],
  wrong: { f: ['Counting starts just after the button, so it always comes around to the button last.', 'La cuenta empieza justo después del botón, así que el botón siempre queda al final.'] },
});

add('whose-turn-is-it', 6, {
  type: 'multi',
  prompt: ['Only two players are at the table. Tap every true statement about the button.', 'Solo hay dos jugadores en la mesa. Toca cada afirmación verdadera sobre el botón.'],
  options: [
    ['a', 'It posts the small blind', 'Pone la ciega pequeña'],
    ['b', 'It acts first before the flop', 'Actúa primero antes del flop'],
    ['c', 'It acts last after the flop', 'Actúa al final después del flop'],
    ['d', 'It acts first after the flop', 'Actúa primero después del flop'],
  ],
  answer: ['a', 'b', 'c'],
  explain: ['With only two players, the button posts the small blind, acts first before the flop and acts last after it.', 'Con solo dos jugadores, el botón pone la ciega pequeña, actúa primero antes del flop y al final después del flop.'],
  wrong: { d: ['After the flop the button still acts last, even with only two players.', 'Después del flop el botón sigue actuando al final, incluso con solo dos jugadores.'] },
});

/* ───────────── Lesson 1.4.3: Position ───────────── */

add('why-acting-last-helps', 0, {
  type: 'scenario',
  prompt: ['You are on the button against the big blind on the flop. What do you get to see before you choose?', 'Estás en el botón contra la ciega grande en el flop. ¿Qué puedes ver antes de elegir?'],
  scenario: { position: 'BTN', heroCards: ['Kh', 'Jh'], board: ['Jc', '7s', '3d'], pot: 11 },
  options: [['a', 'Whether they check or bet', 'Si pasa o apuesta'], ['b', 'Their two cards', 'Sus dos cartas'], ['c', 'Nothing; you act first', 'Nada; actúas primero']],
  answer: 'a',
  explain: ['The big blind acts before you, so you see whether they check or bet. That extra information helps you choose your move.', 'La ciega grande actúa antes que tú, así que ves si pasa o apuesta. Esa información extra te ayuda a elegir tu jugada.'],
  wrong: {
    b: ['Acting last shows you their action, not their cards.', 'Actuar al final te muestra su acción, no sus cartas.'],
    c: ['The button acts last after the flop, so the big blind goes first.', 'El botón actúa al final después del flop, así que la ciega grande va primero.'],
  },
});

add('why-acting-last-helps', 2, {
  type: 'choice',
  prompt: ['You act after your opponent on the flop, turn and river. What is that called?', 'Actúas después de tu rival en el flop, el turn y el river. ¿Cómo se llama eso?'],
  options: [['a', 'In position (IP)', 'En posición (IP)'], ['b', 'Out of position (OOP)', 'Fuera de posición (OOP)'], ['c', 'Under the gun (UTG)', 'Under the gun (UTG)']],
  answer: 'a',
  explain: ['Acting after your opponent puts you in position: you see their action before you decide.', 'Actuar después de tu rival te pone en posición: ves su acción antes de decidir.'],
  wrong: {
    b: ['Out of position means acting first, without that information.', 'Fuera de posición significa actuar primero, sin esa información.'],
    c: ['Under the gun is a seat name, the first to act before the flop.', 'Under the gun es un nombre de asiento, el primero en actuar antes del flop.'],
  },
});

add('why-acting-last-helps', 3, {
  type: 'multi',
  prompt: ['You are in position on the flop. Tap every edge that gives you.', 'Estás en posición en el flop. Toca cada ventaja que eso te da.'],
  options: [
    ['a', 'See their action before yours', 'Ver su acción antes de la tuya'],
    ['b', 'Check behind for a free card', 'Pasar detrás y ver carta gratis'],
    ['c', 'Keep the pot small with a middling hand', 'Mantener el bote pequeño con mano mediana'],
    ['d', 'Act first on every street', 'Actuar primero en cada calle'],
  ],
  answer: ['a', 'b', 'c'],
  explain: ['In position you see the other player act first. If they check you can check behind for a free card, and with a middling hand you can keep the pot small.', 'En posición ves actuar primero al otro jugador. Si pasa, puedes pasar detrás y ver una carta gratis, y con una mano mediana puedes mantener el bote pequeño.'],
  wrong: { d: ['Acting first is being out of position, the opposite of the edge.', 'Actuar primero es estar fuera de posición, lo contrario de la ventaja.'] },
});

add('why-acting-last-helps', 4, {
  type: 'scenario',
  prompt: ['You hold Q♠ J♠. In which seat are these cards easier to play?', 'Tienes Q♠ J♠. ¿En qué asiento son más fáciles de jugar estas cartas?'],
  scenario: { heroCards: ['Qs', 'Js'], note: ['Same two cards, different seats.', 'Mismas dos cartas, distintos asientos.'] },
  options: [['a', 'The button', 'El botón'], ['b', 'The small blind', 'La ciega pequeña'], ['c', 'No difference', 'No hay diferencia']],
  answer: 'a',
  explain: ['On the button you act last after the flop. In the small blind you act first on every street, so the same cards are harder to play.', 'En el botón actúas al final después del flop. En la ciega pequeña actúas primero en cada calle, así que las mismas cartas son más difíciles de jugar.'],
  wrong: {
    b: ['The small blind acts first on every street after the flop, which makes any hand harder to play.', 'La ciega pequeña actúa primero en cada calle después del flop, lo que hace más difícil jugar cualquier mano.'],
    c: ['The cards are the same, but your seat decides whether you act before or after the others.', 'Las cartas son las mismas, pero tu asiento decide si actúas antes o después de los demás.'],
  },
});

add('why-acting-last-helps', 5, {
  type: 'truefalse',
  prompt: ['Being out of position means you act before your opponent.', 'Estar fuera de posición significa que actúas antes que tu rival.'],
  options: TF,
  answer: 't',
  explain: ['Out of position you act before your opponent and must decide without seeing their action. In position you act after them.', 'Fuera de posición actúas antes que tu rival y decides sin ver su acción. En posición actúas después.'],
  wrong: { f: ['Acting after your opponent is in position. Out of position is acting first.', 'Actuar después de tu rival es estar en posición. Fuera de posición es actuar primero.'] },
});

add('why-acting-last-helps', 6, {
  type: 'multi',
  prompt: ['You are in the cutoff. Tap every opponent you are in position against after the flop.', 'Estás en el cutoff. Toca cada rival contra el que estás en posición después del flop.'],
  scenario: { position: 'CO', note: ['Six-player table.', 'Mesa de seis.'] },
  options: [['a', 'UTG', 'UTG'], ['b', 'Hijack', 'Hijack'], ['c', 'Button', 'Botón'], ['d', 'Big blind', 'Ciega grande']],
  answer: ['a', 'b', 'd'],
  explain: ['Position is relative. After the flop the cutoff acts after the blinds, UTG and the hijack, but before the button.', 'La posición es relativa. Después del flop el cutoff actúa después de las ciegas, UTG y el hijack, pero antes del botón.'],
  wrong: { c: ['The button acts after the cutoff, so against the button you are out of position.', 'El botón actúa después del cutoff, así que contra el botón estás fuera de posición.'] },
});

add('why-acting-last-helps', 7, {
  type: 'scenario',
  prompt: ['You are on the button and your opponent checks the flop to you. What does checking behind get you?', 'Estás en el botón y tu rival te pasa en el flop. ¿Qué consigues si pasas detrás?'],
  scenario: { position: 'BTN', heroCards: ['Ah', '6h'], board: ['Kc', '8d', '3s'], pot: 9, note: ['Opponent checked.', 'El rival pasó.'] },
  options: [['a', 'The turn for no extra chips', 'El turn sin poner más fichas'], ['b', 'The pot, right now', 'El bote, ahora mismo'], ['c', 'The first action on the turn', 'La primera acción en el turn']],
  answer: 'a',
  explain: ['When the player before you checks, you can check too and see the next card for free.', 'Cuando el jugador antes que tú pasa, tú también puedes pasar y ver la siguiente carta gratis.'],
  wrong: {
    b: ['Checking does not win the pot. Both players stay in and the turn is dealt.', 'Pasar no gana el bote. Los dos siguen en la mano y sale el turn.'],
    c: ['Your opponent acts first again on the turn. You keep acting last.', 'Tu rival vuelve a actuar primero en el turn. Tú sigues actuando al final.'],
  },
});

/* ───────────── Lesson 1.4.4: The button and the blinds ───────────── */

add('play-from-the-button', 0, {
  type: 'scenario',
  prompt: ['You are on the button and both blinds call your raise. Who acts last on the flop?', 'Estás en el botón y las dos ciegas igualan tu subida. ¿Quién actúa al final en el flop?'],
  scenario: { position: 'BTN', heroCards: ['Ac', 'Td'], board: ['9s', '5h', '2d'], note: ['Three players on the flop.', 'Tres jugadores en el flop.'] },
  options: [['a', 'You, the button', 'Tú, el botón'], ['b', 'The big blind', 'La ciega grande'], ['c', 'The small blind', 'La ciega pequeña']],
  answer: 'a',
  explain: ['After the flop the button acts last whenever it is still in the hand. The blinds must act before you.', 'Después del flop el botón actúa al final siempre que sigue en la mano. Las ciegas deben actuar antes que tú.'],
  wrong: {
    b: ['The big blind acts last only before the flop. After it, the big blind acts second here.', 'La ciega grande actúa al final solo antes del flop. Después, aquí actúa segunda.'],
    c: ['The small blind acts first on every street after the flop.', 'La ciega pequeña actúa primero en cada calle después del flop.'],
  },
});

add('play-from-the-button', 2, {
  type: 'choice',
  prompt: ['A player folds every big blind for 100 hands in that seat. How many big blinds do they lose there?', 'Un jugador se retira en cada ciega grande durante 100 manos en ese asiento. ¿Cuántas ciegas grandes pierde ahí?'],
  options: [['a', '100', '100'], ['b', '50', '50'], ['c', '0', '0'], ['d', '200', '200']],
  answer: 'a',
  explain: ['Every big blind hand starts with 1 big blind already paid, so folding all 100 loses 100 big blinds. Good players lose far less there and win it back from the button and cutoff.', 'Cada mano en la ciega grande empieza con 1 ciega grande ya pagada, así que retirarse en las 100 pierde 100 ciegas grandes. Los buenos jugadores pierden mucho menos ahí y lo recuperan en el botón y el cutoff.'],
  wrong: {
    b: ['Half a big blind is the small blind. In the big blind you pay a full one each hand.', 'Media ciega grande es la ciega pequeña. En la ciega grande pagas una completa en cada mano.'],
    c: ['Folding still loses the blind you already posted.', 'Retirarte igual pierde la ciega que ya pusiste.'],
  },
});

add('play-from-the-button', 3, {
  type: 'order',
  prompt: ['Order these seats from best to hardest for winning players.', 'Ordena estos asientos del mejor al más difícil para los jugadores ganadores.'],
  options: [['a', 'Small blind', 'Ciega pequeña'], ['b', 'Cutoff', 'Cutoff'], ['c', 'Button', 'Botón'], ['d', 'Big blind', 'Ciega grande']],
  answer: ['c', 'b', 'd', 'a'],
  explain: ['The button is the best seat and the cutoff second. The big blind acts last before the flop, while the small blind acts first on every street after it: the hardest seat.', 'El botón es el mejor asiento y el cutoff el segundo. La ciega grande actúa al final antes del flop, mientras la ciega pequeña actúa primero en cada calle después: el asiento más difícil.'],
});

add('play-from-the-button', 4, {
  type: 'truefalse',
  prompt: ['The big blind acts last before the flop.', 'La ciega grande actúa al final antes del flop.'],
  options: TF,
  answer: 't',
  explain: ['The big blind pays a full big blind and acts last before the flop, but after the flop it acts before everyone except the small blind.', 'La ciega grande paga una ciega grande completa y actúa al final antes del flop, pero después del flop actúa antes que todos excepto la ciega pequeña.'],
  wrong: { f: ['Before the flop the action starts at UTG and ends with the big blind.', 'Antes del flop la acción empieza en UTG y termina en la ciega grande.'] },
});

add('play-from-the-button', 5, {
  type: 'choice',
  prompt: ['You have folded your big blind four times in a row. What is true?', 'Te has retirado en tu ciega grande cuatro veces seguidas. ¿Qué es verdad?'],
  options: [
    ['a', 'That is fine; everyone pays the same blinds', 'Está bien; todos pagan las mismas ciegas'],
    ['b', 'You are making a mistake', 'Estás cometiendo un error'],
    ['c', 'You must call next time to win it back', 'Debes igualar la próxima vez para recuperarlo'],
  ],
  answer: 'a',
  explain: ['Folding your big blind several times can feel like losing, but it is not a mistake. Everyone pays the same blinds as the button goes around.', 'Retirarte de tu ciega grande varias veces puede sentirse como perder, pero no es un error. Todos pagan las mismas ciegas a medida que el botón da la vuelta.'],
  wrong: {
    b: ['It is not a mistake. Every player loses some blinds as the button goes around.', 'No es un error. Todos pierden algunas ciegas a medida que el botón da la vuelta.'],
    c: ['Chasing lost blinds puts more chips in from the blinds just because you already paid.', 'Perseguir ciegas perdidas mete más fichas desde las ciegas solo porque ya pagaste.'],
  },
});

add('play-from-the-button', 6, {
  type: 'multi',
  prompt: ['Tap every habit that gives you an edge from your seat.', 'Toca cada hábito que te da ventaja según tu asiento.'],
  options: [
    ['a', 'Play more hands from the cutoff and button', 'Jugar más manos desde el cutoff y el botón'],
    ['b', 'Be careful in the early seats', 'Tener cuidado en los asientos tempranos'],
    ['c', 'Add chips from the blinds because you paid', 'Meter fichas desde las ciegas porque ya pagaste'],
  ],
  answer: ['a', 'b'],
  explain: ['Your edge comes from playing more hands from the cutoff and button and being careful in the early seats.', 'Tu ventaja viene de jugar más manos desde el cutoff y el botón y tener cuidado en los asientos tempranos.'],
  wrong: { c: ['The chips you already posted are gone either way. Do not put in more just because you paid.', 'Las fichas que ya pusiste se pierden de todos modos. No metas más solo porque ya pagaste.'] },
});

add('play-from-the-button', 7, {
  type: 'scenario',
  prompt: ['A player raises before you act. You are in the big blind with 8♣ 3♦. What is your play?', 'Un jugador sube antes de que actúes. Estás en la ciega grande con 8♣ 3♦. ¿Cuál es tu jugada?'],
  scenario: { position: 'BB', heroCards: ['8c', '3d'], note: ['Your 2-chip blind is already in.', 'Tu ciega de 2 fichas ya está puesta.'] },
  options: [['a', 'Fold', 'Retirarse'], ['b', 'Call; you already paid', 'Igualar; ya pagaste']],
  answer: 'a',
  explain: ['Folding a weak hand like eight-three in the big blind costs nothing extra. Playing it can cost many more chips later in the hand.', 'Retirar una mano débil como ocho y tres en la ciega grande no cuesta nada extra. Jugarla puede costar muchas más fichas más adelante.'],
  wrong: { b: ['Your blind is already spent either way. Calling with a weak hand only risks more chips.', 'Tu ciega ya está gastada de todos modos. Igualar con una mano débil solo arriesga más fichas.'] },
});

add('play-from-the-button', 8, {
  type: 'truefalse',
  prompt: ['When the button and the big blind see a flop together, the button must decide first.', 'Cuando el botón y la ciega grande ven un flop juntos, el botón debe decidir primero.'],
  options: TF,
  answer: 'f',
  explain: ['The big blind must decide first after the flop, and the button gets to see that choice before acting.', 'La ciega grande debe decidir primero después del flop, y el botón ve esa decisión antes de actuar.'],
  wrong: { t: ['The button acts last after the flop. The big blind goes first.', 'El botón actúa al final después del flop. La ciega grande va primero.'] },
});

/* ───────────── Lesson 1.4.5: Choosing hands by position ───────────── */

add('hands-by-position', 0, {
  type: 'choice',
  prompt: ['Which spot calls for stronger starting cards?', '¿Qué situación pide cartas iniciales más fuertes?'],
  options: [
    ['a', 'First to act, many players waiting', 'Primero en actuar, muchos esperando'],
    ['b', 'Folded to you on the button', 'Todos se retiran hasta ti en el botón'],
  ],
  answer: 'a',
  explain: ['When many players are still waiting to act, start with stronger cards. Near the button, fewer players can challenge your raise.', 'Cuando muchos jugadores todavía esperan para actuar, empieza con cartas más fuertes. Cerca del botón, menos jugadores pueden desafiar tu subida.'],
  wrong: { b: ['On the button only the two blinds are left to act, so you can play more hands there.', 'En el botón solo quedan las dos ciegas por actuar, así que ahí puedes jugar más manos.'] },
});

add('hands-by-position', 2, {
  type: 'choice',
  prompt: ['You are first to act at a six-player table. How many players still have cards to look at behind you?', 'Eres el primero en actuar en una mesa de seis. ¿Cuántos jugadores tienen cartas por mirar detrás de ti?'],
  options: [['a', '5', '5'], ['b', '2', '2'], ['c', '6', '6'], ['d', '4', '4']],
  answer: 'a',
  explain: ['From the first seat at a six-player table, five players still act after you, and any of them may hold a strong hand.', 'Desde el primer asiento de una mesa de seis, cinco jugadores actúan después de ti, y cualquiera puede tener una mano fuerte.'],
  wrong: {
    b: ['Only two remain when you are on the button. From the first seat, everyone else is behind you.', 'Solo quedan dos cuando estás en el botón. Desde el primer asiento, todos los demás están detrás de ti.'],
    c: ['Six counts you too. Five other players are behind you.', 'Seis te incluye a ti. Hay cinco jugadores detrás de ti.'],
  },
});

add('hands-by-position', 3, {
  type: 'truefalse',
  prompt: ['If a player calls your raise from the button, you will act last after the flop.', 'Si un jugador iguala tu subida desde el botón, actuarás al final después del flop.'],
  options: TF,
  answer: 't',
  explain: ['The button acts last after the flop, so anyone who calls your button raise must act before you on every later street.', 'El botón actúa al final después del flop, así que quien iguale tu subida desde el botón debe actuar antes que tú en cada calle siguiente.'],
  wrong: { f: ['The button is always last after the flop while it is in the hand.', 'El botón siempre actúa al final después del flop mientras siga en la mano.'] },
});

add('hands-by-position', 4, {
  type: 'scenario',
  prompt: ['You are first to act at a six-player table with K♦ 9♣. What is your play?', 'Eres el primero en actuar en una mesa de seis con K♦ 9♣. ¿Cuál es tu jugada?'],
  scenario: { position: 'UTG', heroCards: ['Kd', '9c'], note: ['Five players still to act behind you.', 'Cinco jugadores por actuar detrás de ti.'] },
  options: [['a', 'Fold', 'Retirarse'], ['b', 'Raise', 'Subir']],
  answer: 'a',
  explain: ['King-nine of different suits is usually a fold from the first seat, where five players remain behind you. On the button, folded to you, it is a reasonable raise.', 'Rey y nueve de distinto palo suele ser retirarse desde el primer asiento, con cinco jugadores detrás. En el botón, si todos se retiran hasta ti, es una subida razonable.'],
  wrong: { b: ['Early seats call for fewer and stronger hands. Save king-nine for the late seats.', 'Los asientos tempranos piden menos manos y más fuertes. Guarda el rey y nueve para los asientos tardíos.'] },
});

add('hands-by-position', 5, {
  type: 'multi',
  prompt: ['Phase 1 is complete. Tap every skill it taught you.', 'La Fase 1 está completa. Toca cada habilidad que te enseñó.'],
  options: [
    ['a', 'Count a stack in big blinds', 'Contar un stack en ciegas grandes'],
    ['b', 'Size a legal raise', 'Calcular una subida legal'],
    ['c', 'Split main and side pots', 'Separar botes principal y secundario'],
    ['d', 'Read starting-hand charts', 'Leer tablas de manos iniciales'],
  ],
  answer: ['a', 'b', 'c'],
  explain: ['Phase 1 taught you to read cards, rank hands, follow a hand, act legally, count stacks, size raises, split pots and name every seat.', 'La Fase 1 te enseñó a leer cartas, ordenar manos, seguir una mano, actuar legalmente, contar stacks, calcular subidas, separar botes y nombrar cada asiento.'],
  wrong: { d: ['Starting-hand charts come later, in Phase 3.', 'Las tablas de manos iniciales llegan más adelante, en la Fase 3.'] },
});

add('hands-by-position', 6, {
  type: 'order',
  prompt: ['Put these next steps in the order you will meet them.', 'Ordena estos próximos pasos según los encontrarás.'],
  options: [
    ['a', 'Phase 2: words, rules, manners', 'Fase 2: palabras, reglas, modales'],
    ['b', 'Phase 1 Boss Exam', 'Examen final de la Fase 1'],
    ['c', 'Phase 3: starting-hand charts', 'Fase 3: tablas de manos iniciales'],
  ],
  answer: ['b', 'a', 'c'],
  explain: ['First take the Phase 1 Boss Exam for your Table Ready badge, then Phase 2 teaches table words, rules and manners, and Phase 3 brings the starting-hand charts.', 'Primero haz el examen final de la Fase 1 para tu insignia, luego la Fase 2 enseña palabras, reglas y modales de la mesa, y la Fase 3 trae las tablas de manos iniciales.'],
});

add('hands-by-position', 7, {
  type: 'choice',
  prompt: ['A new hand is about to be dealt. What do you do first?', 'Está por repartirse una mano nueva. ¿Qué haces primero?'],
  options: [['a', 'Find your seat', 'Ubicar tu asiento'], ['b', 'Look at your cards', 'Mirar tus cartas'], ['c', 'Decide your bet size', 'Decidir cuánto apostar']],
  answer: 'a',
  explain: ['Before every hand, find your seat first, then look at your cards. Your seat tells you how strong a hand you need.', 'Antes de cada mano, ubica primero tu asiento y luego mira tus cartas. Tu asiento te dice qué tan fuerte debe ser tu mano.'],
  wrong: {
    b: ['Cards come second. The same cards play differently from each seat.', 'Las cartas van después. Las mismas cartas se juegan distinto en cada asiento.'],
    c: ['You cannot size a bet before you know your seat and your cards.', 'No puedes decidir una apuesta antes de conocer tu asiento y tus cartas.'],
  },
});

add('hands-by-position', 8, {
  type: 'scenario',
  prompt: ['Everyone has folded to you on the button. How many players are left to act after you?', 'Todos se han retirado hasta ti en el botón. ¿Cuántos jugadores quedan por actuar después de ti?'],
  scenario: { position: 'BTN', heroCards: ['Qc', 'Th'], note: ['Six-player table. Folded to you.', 'Mesa de seis. Todos se retiraron hasta ti.'] },
  options: [['a', '2: the blinds', '2: las ciegas'], ['b', '5', '5'], ['c', '0', '0']],
  answer: 'a',
  explain: ['On the button only the two blinds remain. From the earliest seat at a six-player table, five players would still be waiting.', 'En el botón solo quedan las dos ciegas. Desde el primer asiento de una mesa de seis, cinco jugadores seguirían esperando.'],
  wrong: {
    b: ['Five remain behind the earliest seat, not the button.', 'Cinco quedan detrás del primer asiento, no del botón.'],
    c: ['The small blind and big blind still act after the button before the flop.', 'La ciega pequeña y la ciega grande todavía actúan después del botón antes del flop.'],
  },
});

/* ───────────── Phase 1 audit (2026-12-10): pages that fell back to a generic generated activity ───────────── */

add('meet-the-cards', 1, {
  type: 'choice',
  prompt: ['Which card has the highest rank?', '¿Qué carta tiene el valor más alto?'],
  options: [['a', 'A♣', 'A♣', ['Ac']], ['b', 'K♥', 'K♥', ['Kh']], ['c', 'T♣', 'T♣', ['Tc']], ['d', '9♥', '9♥', ['9h']]],
  answer: 'a',
  explain: ['The ace is the highest rank. From the top down the cards run ace, king, queen, jack, then ten.', 'El as es el valor más alto. De arriba hacia abajo las cartas van as, rey, reina, jota y luego el diez.'],
  wrong: {
    b: ['The king is high, but the ace ranks above it.', 'El rey es alto, pero el as está por encima.'],
    c: ['T is how the ten is written. The jack, queen, king and ace all rank above it.', 'La T es como se escribe el diez. La jota, la reina, el rey y el as están por encima.'],
    d: ['The nine is a number card. Every letter card ranks above every number card.', 'El nueve es una carta con número. Toda carta con letra vale más que cualquier carta con número.'],
  },
});

add('meet-the-cards', 2, {
  type: 'choice',
  prompt: ['In Hold’em, which ranks higher: the Q♠ or the Q♥?', 'En Hold’em, ¿qué carta vale más: la Q♠ o la Q♥?'],
  options: [['a', 'Neither, they are equal', 'Ninguna, son iguales'], ['b', 'The Q♠', 'La Q♠'], ['c', 'The Q♥', 'La Q♥']],
  answer: 'a',
  explain: ['In Hold’em no suit ranks above another. Both cards are queens, so they are equal.', 'En Hold’em ningún palo vale más que otro. Las dos cartas son reinas, así que son iguales.'],
  wrong: {
    b: ['Spades do not beat hearts in Hold’em. Only the rank counts.', 'Las picas no le ganan a los corazones en Hold’em. Solo cuenta el valor.'],
    c: ['A red card does not rank higher. No suit ranks above another.', 'Una carta roja no vale más. Ningún palo vale más que otro.'],
  },
});

add('meet-the-cards', 3, {
  type: 'choice',
  prompt: ['By the river, how many shared cards are face up on the board?', 'En el river, ¿cuántas cartas comunitarias hay boca arriba en la mesa?'],
  options: [['a', '5', '5'], ['b', '3', '3'], ['c', '7', '7'], ['d', '2', '2']],
  answer: 'a',
  explain: ['Three come on the flop, one on the turn and one on the river: five shared cards. Your two private cards are not part of the board.', 'Tres llegan en el flop, una en el turn y una en el river: cinco cartas comunitarias. Tus dos cartas privadas no son parte de la mesa.'],
  wrong: {
    b: ['Three is only the flop. The turn and the river add one card each.', 'Tres es solo el flop. El turn y el river agregan una carta cada uno.'],
    c: ['Seven also counts your two private cards. Only five cards are shared.', 'Siete cuenta también tus dos cartas privadas. Solo cinco cartas son comunitarias.'],
    d: ['Two is the number of private cards each player gets.', 'Dos es el número de cartas privadas que recibe cada jugador.'],
  },
});

add('meet-the-cards', 4, {
  type: 'scenario',
  prompt: ['All five shared cards are out. How many of your private cards are in your best five-card hand?', 'Ya salieron las cinco cartas comunitarias. ¿Cuántas de tus cartas privadas están en tu mejor mano de cinco cartas?'],
  scenario: { heroCards: ['9h', '2c'], board: ['9s', 'Kd', 'Kh', '7s', '3d'] },
  options: [['a', 'One: the 9♥', 'Una: el 9♥'], ['b', 'Both', 'Las dos'], ['c', 'Neither', 'Ninguna']],
  answer: 'a',
  explain: ['Your best five are K♦ K♥ 9♥ 9♠ 7♠. Your 9♥ matches the 9♠ on the board, and your 2♣ is too low to make the cut.', 'Tus mejores cinco son K♦ K♥ 9♥ 9♠ 7♠. Tu 9♥ coincide con el 9♠ de la mesa, y tu 2♣ es demasiado bajo para entrar.'],
  wrong: {
    b: ['Your 2♣ is lower than the 7♠ on the board, so the seven takes the last spot.', 'Tu 2♣ es más bajo que el 7♠ de la mesa, así que el siete ocupa el último lugar.'],
    c: ['Leaving out your 9♥ loses the two nines. Your best five use it.', 'Si dejas fuera tu 9♥ pierdes los dos nueves. Tus mejores cinco lo usan.'],
  },
});

add('meet-the-cards', 5, {
  type: 'choice',
  prompt: ['Which five-card hand is higher on the ladder?', '¿Qué mano de cinco cartas está más arriba en la escala?'],
  options: [['a', '4♠ 4♦ J♣ 7♥ 2♠', '4♠ 4♦ J♣ 7♥ 2♠', ['4s', '4d', 'Jc', '7h', '2s']], ['b', 'A♠ K♦ Q♣ 9♥ 6♦', 'A♠ K♦ Q♣ 9♥ 6♦', ['As', 'Kd', 'Qc', '9h', '6d']]],
  answer: 'a',
  explain: ['The two fours make a pair, and any pair beats a high-card hand, even one holding an ace and a king.', 'Los dos cuatros forman un par, y cualquier par le gana a una mano de carta alta, aunque tenga un as y un rey.'],
  wrong: {
    b: ['The ace is the highest card here, but this hand has no pair. A pair is the first step up the ladder.', 'El as es la carta más alta aquí, pero esta mano no tiene par. Un par es el primer escalón de la escala.'],
  },
});

add('how-a-hand-is-won', 0, {
  type: 'multi',
  prompt: ['Tap every way to win the pot.', 'Toca cada forma de ganar el bote.'],
  options: [
    ['a', 'Hold the best five cards when hands are shown', 'Tener las mejores cinco cartas cuando se muestran las manos'],
    ['b', 'Be the last player who still has cards', 'Ser el último jugador que todavía tiene cartas'],
    ['c', 'Have the most chips at the table', 'Tener más fichas en la mesa'],
    ['d', 'Sit in the dealer seat', 'Estar en el asiento del repartidor'],
  ],
  answer: ['a', 'b'],
  explain: ['You win the chips in the middle with the best five cards when hands are shown, or by being the last player who still has cards.', 'Ganas las fichas del centro con las mejores cinco cartas cuando se muestran las manos, o siendo el último jugador que todavía tiene cartas.'],
  wrong: {
    c: ['Your chip count does not win a pot. Your cards, or everyone else giving up, decide it.', 'La cantidad de fichas no gana un bote. Lo deciden tus cartas, o que todos los demás se rindan.'],
    d: ['Where you sit does not win a pot by itself.', 'Tu asiento no gana un bote por sí solo.'],
  },
});

add('find-button-and-blinds', 1, {
  type: 'choice',
  prompt: ['Why must two players post blinds before any cards are dealt?', '¿Por qué dos jugadores deben poner ciegas antes de que se reparta cualquier carta?'],
  options: [['a', 'So every hand starts with chips to win', 'Para que cada mano empiece con fichas en juego'], ['b', 'To pay the dealer for the hand', 'Para pagarle la mano al repartidor'], ['c', 'Because they hold the best cards', 'Porque tienen las mejores cartas']],
  answer: 'a',
  explain: ['If nobody had to put chips in, a player could wait for perfect cards and risk nothing. The blinds start the pot, so every hand has something to win.', 'Si nadie tuviera que poner fichas, un jugador podría esperar cartas perfectas sin arriesgar nada. Las ciegas empiezan el bote, así que cada mano tiene algo que ganar.'],
  wrong: {
    b: ['The blinds go into the pot, and whoever wins the hand takes them.', 'Las ciegas van al bote y se las lleva quien gane la mano.'],
    c: ['Blinds go in before anyone has seen a card, so nobody knows who has good cards yet.', 'Las ciegas se ponen antes de que nadie vea una carta, así que nadie sabe todavía quién tiene buenas cartas.'],
  },
});

add('follow-the-deal', 0, {
  type: 'choice',
  prompt: ['The shared cards came out in this order: Q♦ 6♠ 2♥ T♣ 3♦. Which card is the turn?', 'Las cartas comunitarias salieron en este orden: Q♦ 6♠ 2♥ T♣ 3♦. ¿Qué carta es el turn?'],
  options: [['a', 'T♣', 'T♣', ['Tc']], ['b', 'Q♦', 'Q♦', ['Qd']], ['c', '3♦', '3♦', ['3d']], ['d', '2♥', '2♥', ['2h']]],
  answer: 'a',
  explain: ['The first three shared cards are the flop, the fourth is the turn and the fifth is the river. The fourth card here is the T♣.', 'Las tres primeras cartas comunitarias son el flop, la cuarta es el turn y la quinta es el river. Aquí la cuarta carta es el T♣.'],
  wrong: {
    b: ['The Q♦ came first. It is one of the three flop cards.', 'La Q♦ salió primero. Es una de las tres cartas del flop.'],
    c: ['The 3♦ came fifth, so it is the river.', 'El 3♦ salió quinto, así que es el river.'],
    d: ['The 2♥ came third. It is the last of the three flop cards.', 'El 2♥ salió tercero. Es la última de las tres cartas del flop.'],
  },
});

add('follow-the-deal', 1, {
  type: 'choice',
  prompt: ['How many betting rounds can one hand have?', '¿Cuántas rondas de apuestas puede tener una mano?'],
  options: [['a', '4', '4'], ['b', '3', '3'], ['c', '5', '5'], ['d', '2', '2']],
  answer: 'a',
  explain: ['One round comes before any shared cards appear, then one each after the flop, the turn and the river: four rounds, called streets.', 'Una ronda llega antes de que aparezca cualquier carta comunitaria, y luego una después del flop, otra después del turn y otra después del river: cuatro rondas, llamadas calles.'],
  wrong: {
    b: ['Count the round that happens before any shared cards appear.', 'Cuenta la ronda que ocurre antes de que aparezca cualquier carta comunitaria.'],
    c: ['There are five shared cards, but the flop brings three at once, so there are only four rounds.', 'Hay cinco cartas comunitarias, pero el flop trae tres a la vez, así que solo hay cuatro rondas.'],
    d: ['A hand can keep going past the flop to the turn and the river.', 'Una mano puede seguir después del flop hasta el turn y el river.'],
  },
});

add('spot-a-pair', 1, {
  type: 'truefalse',
  prompt: ['A hand one step higher on the ladder always beats a hand below it, whatever the single cards are.', 'Una mano un escalón más arriba en la escala siempre le gana a una mano de abajo, sin importar las cartas sueltas.'],
  options: TF,
  answer: 't',
  explain: ['The hand category comes first. A pair beats every high-card hand, even ace-king high, and each step up the ladder beats every step below it.', 'Primero cuenta la categoría de la mano. Un par le gana a toda mano de carta alta, incluso a carta alta de as y rey, y cada escalón de la escala le gana a todos los de abajo.'],
  wrong: { f: ['High single cards only matter between two hands on the same step. The category always comes first.', 'Las cartas sueltas altas solo importan entre dos manos del mismo escalón. La categoría siempre va primero.'] },
});

add('where-an-ace-fits', 1, {
  type: 'multi',
  prompt: ['Where can an ace sit in a straight? Tap every place.', '¿Dónde puede ir un as en una escalera? Toca cada lugar.'],
  options: [['a', 'At the top, above the king', 'Arriba, por encima del rey'], ['b', 'At the bottom, below the two', 'Abajo, por debajo del dos'], ['c', 'In the middle, between the king and the two', 'En el medio, entre el rey y el dos']],
  answer: ['a', 'b'],
  explain: ['The ace can sit at either end of a straight, as in ten-jack-queen-king-ace or ace-two-three-four-five, but never in the middle.', 'El as puede ir en cualquiera de los dos extremos de una escalera, como en diez-jota-reina-rey-as o as-dos-tres-cuatro-cinco, pero nunca en el medio.'],
  wrong: { c: ['A straight cannot wrap around from the king through the ace to the two.', 'Una escalera no puede dar la vuelta del rey al as y al dos.'] },
});

add('size-a-legal-raise', 1, {
  type: 'choice',
  prompt: ['The big blind is 2 and a player raises to 10, adding 8. What is the least the next raise must add?', 'La ciega grande es 2 y un jugador sube a 10, agregando 8. ¿Qué es lo mínimo que debe agregar la siguiente subida?'],
  options: [['a', '8', '8'], ['b', '2', '2'], ['c', '10', '10'], ['d', '18', '18']],
  answer: 'a',
  explain: ['A raise must add at least as much as the last raise added. The raise to 10 added 8, so the next raise adds at least 8, for a total of 18.', 'Una subida debe agregar por lo menos lo mismo que agregó la última subida. La subida a 10 agregó 8, así que la siguiente agrega por lo menos 8, para un total de 18.'],
  wrong: {
    b: ['2 is the big blind. The last raise added 8, so the next one must add at least 8.', '2 es la ciega grande. La última subida agregó 8, así que la siguiente debe agregar por lo menos 8.'],
    c: ['10 is the current price, not the size of the last increase.', '10 es el precio actual, no el tamaño del último aumento.'],
    d: ['18 is the smallest total the next raise can make. It adds 8 to the 10.', '18 es el total más pequeño que puede hacer la siguiente subida. Agrega 8 a los 10.'],
  },
});

add('what-all-in-means', 4, {
  type: 'choice',
  prompt: ['A has 50 chips, and B and C have 150 each. All three go all-in. How big is the main pot?', 'A tiene 50 fichas, y B y C tienen 150 cada uno. Los tres van all-in. ¿De cuánto es el bote principal?'],
  options: [['a', '150', '150'], ['b', '350', '350'], ['c', '50', '50'], ['d', '200', '200']],
  answer: 'a',
  explain: ['Each player puts in as much as the smallest stack, 50. Three players at 50 each make a 150-chip main pot that all three can win.', 'Cada jugador pone tanto como el stack más pequeño, 50. Tres jugadores con 50 cada uno forman un bote principal de 150 fichas que los tres pueden ganar.'],
  wrong: {
    b: ['350 is every chip in the middle. The main pot holds only what A could match.', '350 son todas las fichas del centro. El bote principal solo tiene lo que A pudo cubrir.'],
    c: ['50 is what each player puts into the main pot. Three players put in 50 each.', '50 es lo que cada jugador pone en el bote principal. Tres jugadores ponen 50 cada uno.'],
    d: ['200 is the side pot: the extra 100 each from B and C.', '200 es el bote secundario: los 100 extra de B y de C.'],
  },
});

add('find-your-seat', 0, {
  type: 'choice',
  prompt: ['Where is the cutoff?', '¿Dónde está el cutoff?'],
  options: [['a', 'The seat just before the button, clockwise', 'El asiento justo antes del botón, en sentido horario'], ['b', 'The seat just after the button, clockwise', 'El asiento justo después del botón, en sentido horario'], ['c', 'Always seat number 1', 'Siempre el asiento número 1']],
  answer: 'a',
  explain: ['Use the dealer button as your landmark. The cutoff is the seat immediately before it in clockwise order.', 'Usa el botón del repartidor como punto de referencia. El cutoff es el asiento inmediatamente anterior en sentido horario.'],
  wrong: {
    b: ['The seat just after the button is the small blind.', 'El asiento justo después del botón es la ciega pequeña.'],
    c: ['Seat names come from the button, not from seat numbers.', 'Los nombres de los asientos dependen del botón, no de los números de asiento.'],
  },
});

add('find-your-seat', 1, {
  type: 'choice',
  prompt: ['What decides your seat name in a hand?', '¿Qué decide el nombre de tu asiento en una mano?'],
  options: [['a', 'Where you sit compared with the button', 'Dónde te sientas en relación con el botón'], ['b', 'The number printed at your seat', 'El número impreso en tu asiento'], ['c', 'How many chips you have', 'Cuántas fichas tienes']],
  answer: 'a',
  explain: ['Your seat name comes from where you sit compared with the dealer button. That is called your position, and it changes every hand as the button moves.', 'El nombre de tu asiento depende de dónde te sientas en relación con el botón del repartidor. Eso se llama tu posición, y cambia en cada mano cuando el botón se mueve.'],
  wrong: {
    b: ['The printed number never changes, but your seat name changes every hand as the button moves.', 'El número impreso nunca cambia, pero el nombre de tu asiento cambia en cada mano cuando el botón se mueve.'],
    c: ['Your chips do not set your seat name. The button does.', 'Tus fichas no deciden el nombre de tu asiento. Lo decide el botón.'],
  },
});

add('find-your-seat', 5, {
  type: 'multi',
  prompt: ['Nine-player table. Tap every seat that sits between under the gun and the hijack.', 'Mesa de nueve jugadores. Toca cada asiento que está entre under the gun y el hijack.'],
  options: [['a', 'UTG+1', 'UTG+1'], ['b', 'UTG+2', 'UTG+2'], ['c', 'Lojack (LJ)', 'Lojack (LJ)'], ['d', 'Cutoff (CO)', 'Cutoff (CO)'], ['e', 'Small blind (SB)', 'Ciega pequeña (SB)']],
  answer: ['a', 'b', 'c'],
  explain: ['A full ring adds three seats between under the gun and the hijack: UTG+1, UTG+2 and the lojack. The last five seats keep their names.', 'Una mesa completa agrega tres asientos entre under the gun y el hijack: UTG+1, UTG+2 y el lojack. Los últimos cinco asientos conservan sus nombres.'],
  wrong: {
    d: ['The cutoff comes after the hijack, just before the button.', 'El cutoff va después del hijack, justo antes del botón.'],
    e: ['The small blind sits just after the button.', 'La ciega pequeña está justo después del botón.'],
  },
});

add('whose-turn-is-it', 1, {
  type: 'choice',
  prompt: ['Six players, cards just dealt. Who acts last before the flop?', 'Seis jugadores, cartas recién repartidas. ¿Quién actúa último antes del flop?'],
  options: [['a', 'Big blind', 'Ciega grande'], ['b', 'Button', 'Botón'], ['c', 'Small blind', 'Ciega pequeña'], ['d', 'Under the gun', 'Under the gun']],
  answer: 'a',
  explain: ['Before the flop the two blinds already have chips in, so action starts with under the gun and goes clockwise. The big blind acts last.', 'Antes del flop las dos ciegas ya tienen fichas puestas, así que la acción empieza con under the gun y sigue en sentido horario. La ciega grande actúa al final.'],
  wrong: {
    b: ['The button acts last after the flop. Before the flop the two blinds still act after it.', 'El botón actúa al final después del flop. Antes del flop las dos ciegas todavía actúan después de él.'],
    c: ['The small blind acts just before the big blind, so the big blind is last.', 'La ciega pequeña actúa justo antes de la ciega grande, así que la ciega grande es la última.'],
    d: ['Under the gun acts first before the flop, not last.', 'Under the gun actúa primero antes del flop, no al final.'],
  },
});

add('why-acting-last-helps', 1, {
  type: 'choice',
  prompt: ['In rock, paper, scissors, your opponent must show their choice one second before you pick. Why does that help you?', 'En piedra, papel o tijera, tu rival debe mostrar su elección un segundo antes de que elijas. ¿Por qué te ayuda eso?'],
  options: [['a', 'You see their choice before you make yours', 'Ves su elección antes de hacer la tuya'], ['b', 'You get an extra turn', 'Tienes un turno extra'], ['c', 'You can change their choice', 'Puedes cambiar su elección']],
  answer: 'a',
  explain: ['Seeing their choice first lets you pick the best answer to it. Acting last after the flop gives you a smaller version of that edge.', 'Ver su elección primero te deja escoger la mejor respuesta. Actuar al final después del flop te da una versión más pequeña de esa ventaja.'],
  wrong: {
    b: ['You still get one choice. The edge is the information, not an extra turn.', 'Sigues teniendo una sola elección. La ventaja es la información, no un turno extra.'],
    c: ['You cannot change what they did. You only get to react to it.', 'No puedes cambiar lo que hicieron. Solo puedes reaccionar.'],
  },
});

add('play-from-the-button', 1, {
  type: 'choice',
  prompt: ['Over many thousands of hands, which seat wins the most for winning players?', 'A lo largo de muchos miles de manos, ¿qué asiento gana más para los jugadores ganadores?'],
  options: [['a', 'Button', 'Botón'], ['b', 'Big blind', 'Ciega grande'], ['c', 'Small blind', 'Ciega pequeña'], ['d', 'Under the gun', 'Under the gun']],
  answer: 'a',
  explain: ['The button wins the most and the cutoff comes next. Both blinds lose chips because they pay forced bets and act early after the flop.', 'El botón gana más y le sigue el cutoff. Las dos ciegas pierden fichas porque pagan apuestas obligatorias y actúan pronto después del flop.'],
  wrong: {
    b: ['The big blind loses chips over time: it pays a forced bet and acts early after the flop.', 'La ciega grande pierde fichas con el tiempo: paga una apuesta obligatoria y actúa pronto después del flop.'],
    c: ['The small blind pays a forced bet and acts first after the flop, so it loses chips over time.', 'La ciega pequeña paga una apuesta obligatoria y actúa primero después del flop, así que pierde fichas con el tiempo.'],
    d: ['Under the gun acts first before the flop with the most players still to act. It wins less than the button.', 'Under the gun actúa primero antes del flop con la mayor cantidad de jugadores por actuar. Gana menos que el botón.'],
  },
});

add('hands-by-position', 1, {
  type: 'choice',
  prompt: ['Everyone who acts before you folds. From which seat can you play the most hands?', 'Todos los que actúan antes que tú se retiran. ¿Desde qué asiento puedes jugar más manos?'],
  options: [['a', 'Button', 'Botón'], ['b', 'Cutoff', 'Cutoff'], ['c', 'Hijack', 'Hijack'], ['d', 'Under the gun', 'Under the gun']],
  answer: 'a',
  explain: ['The closer your seat is to the button, the more hands you can play when everyone before you folds. On the button only the two blinds are left.', 'Cuanto más cerca del botón está tu asiento, más manos puedes jugar cuando todos los anteriores se retiran. En el botón solo quedan las dos ciegas.'],
  wrong: {
    b: ['The cutoff can play many hands, but it still has the button behind it.', 'El cutoff puede jugar muchas manos, pero todavía tiene el botón detrás.'],
    c: ['The hijack still has the cutoff and the button behind it.', 'El hijack todavía tiene el cutoff y el botón detrás.'],
    d: ['Under the gun has the most players still to act, so it plays the fewest hands.', 'Under the gun tiene la mayor cantidad de jugadores por actuar, así que juega la menor cantidad de manos.'],
  },
});

add('break-a-tie', 0, {
  type: 'scenario',
  prompt: ['Both players have two pair. Who wins?', 'Los dos jugadores tienen doble par. ¿Quién gana?'],
  scenario: { heroCards: ['Kh', '7c'], board: ['Ks', '8d', '4c', '4h', '2s'], villainCards: ['Qd', '8h'] },
  options: [['a', 'You: kings and fours', 'Tú: reyes y cuatros'], ['b', 'Opponent: eights and fours', 'Rival: ochos y cuatros'], ['c', 'Split pot', 'Bote repartido']],
  answer: 'a',
  explain: ['With two pair, compare the higher pair first. Your kings beat their eights, so the lower pair and the kicker never come into it.', 'Con doble par, compara primero el par más alto. Tus reyes le ganan a sus ochos, así que el par más bajo y el kicker no llegan a contar.'],
  wrong: {
    b: ['Both hands share the fours. Their higher pair is eights, and your kings beat eights.', 'Las dos manos comparten los cuatros. Su par más alto es de ochos, y tus reyes le ganan a los ochos.'],
    c: ['The higher pairs differ, kings against eights, so the pot is not split.', 'Los pares más altos son distintos, reyes contra ochos, así que el bote no se reparte.'],
  },
});

export const AUTHORED_ACTIVITIES = AUTHORED;
