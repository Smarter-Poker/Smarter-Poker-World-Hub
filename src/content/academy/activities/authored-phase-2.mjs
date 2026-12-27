/**
 * Hand-authored teaching-page activities for Course 1, Phase 2
 * (lessons 2.1.1 to 2.4.5). Dependency-free ES module.
 *
 * Shape (fixed contract):
 *   AUTHORED_ACTIVITIES[lessonId][pageIndex] = { en: Activity, es: Activity }
 * pageIndex is the 0-based index into buildLessonReaderPages(lesson).
 *
 * Each page is written once below with its English and Spanish text side by
 * side ([en, es] pairs), so both languages always share the same type, ids,
 * option order, answer, cards and scenario numbers.
 */

const TF = [['t', 'True', 'Verdadero'], ['f', 'False', 'Falso']];

const SPECS = {
  'read-a-hand-name': {
    0: {
      type: 'multi',
      prompt: ['Tap every hand that players write with an “s” at the end.', 'Toca cada mano que los jugadores escriben con una “s” al final.'],
      options: [['a', 'K♥ Q♥', 'K♥ Q♥', ['Kh', 'Qh']], ['b', 'A♠ K♠', 'A♠ K♠', ['As', 'Ks']], ['c', 'A♦ K♣', 'A♦ K♣', ['Ad', 'Kc']], ['d', '8♣ 8♦', '8♣ 8♦', ['8c', '8d']]],
      answer: ['a', 'b'],
      explain: ['“s” means suited: both cards share a suit. K♥ Q♥ is KQs and A♠ K♠ is AKs.', 'La “s” significa suited: las dos cartas comparten palo. K♥ Q♥ es KQs y A♠ K♠ es AKs.'],
      wrong: {
        c: ['A diamond and a club are different suits, so this is AKo.', 'Un diamante y un trébol son palos distintos, así que esta es AKo.'],
        d: ['A pocket pair takes no letter: this is 88.', 'Un par en mano no lleva letra: esta es 88.'],
      },
    },
    1: {
      type: 'scenario',
      scenario: { heroCards: ['9c', 'Jh'] },
      prompt: ['You are dealt these two cards. How do players write your hand?', 'Te reparten estas dos cartas. ¿Cómo escriben los jugadores tu mano?'],
      options: [['a', 'J9o', 'J9o'], ['b', '9Jo', '9Jo'], ['c', 'J9s', 'J9s'], ['d', 'JJ', 'JJ']],
      answer: 'a',
      explain: ['Write the higher rank first, the jack, then the nine, and add “o” because a club and a heart are different suits.', 'Escribe primero el valor más alto, la jota, luego el nueve, y añade la “o” porque un trébol y un corazón son palos distintos.'],
      wrong: {
        b: ['Players always write the higher rank first: J before 9.', 'Los jugadores siempre escriben primero el valor más alto: J antes que 9.'],
        c: ['“s” means both cards share a suit. Yours are a club and a heart.', 'La “s” significa que las dos cartas comparten palo. Las tuyas son un trébol y un corazón.'],
        d: ['JJ would be a pocket pair of jacks. You hold a jack and a nine.', 'JJ sería un par de jotas en mano. Tú tienes una jota y un nueve.'],
      },
    },
    2: {
      type: 'scenario',
      scenario: { heroCards: ['Ks', 'Ts'] },
      prompt: ['You look down at these two cards. How do players write your hand?', 'Miras tus dos cartas. ¿Cómo escriben los jugadores tu mano?'],
      options: [['a', 'KTs', 'KTs'], ['b', 'KTo', 'KTo'], ['c', 'TKs', 'TKs'], ['d', 'K10s', 'K10s']],
      answer: 'a',
      explain: ['Ten is written T, the higher rank goes first, and both cards are spades, so the hand is KTs, one of its 4 combos.', 'El diez se escribe T, el valor más alto va primero y las dos cartas son picas, así que la mano es KTs, uno de sus 4 combos.'],
      wrong: {
        b: ['The “o” means offsuit, but both of your cards are spades.', 'La “o” significa de distinto palo, pero tus dos cartas son picas.'],
        c: ['Players always write the higher rank first: K before T.', 'Los jugadores siempre escriben primero el valor más alto: K antes que T.'],
        d: ['Ten is written as the single letter T, not 10.', 'El diez se escribe con una sola letra, T, no 10.'],
      },
    },
    3: {
      type: 'order',
      prompt: ['Order these hands from fewest combos to most.', 'Ordena estas manos de menos combos a más.'],
      options: [['a', 'QJo', 'QJo'], ['b', 'AK (no letter)', 'AK (sin letra)'], ['c', 'AKs', 'AKs'], ['d', '88', '88']],
      answer: ['c', 'd', 'a', 'b'],
      explain: ['AKs has 4 combos, a pocket pair like 88 has 6, an offsuit hand like QJo has 12, and bare AK counts all 16 (4 suited plus 12 offsuit).', 'AKs tiene 4 combos, un par en mano como 88 tiene 6, una mano de distinto palo como QJo tiene 12 y AK a secas cuenta los 16 (4 del mismo palo más 12 de distinto palo).'],
    },
    4: {
      type: 'multi',
      prompt: ['Tap every suited connector.', 'Toca cada conector del mismo palo.'],
      options: [['a', '87s', '87s', ['8h', '7h']], ['b', '65s', '65s', ['6c', '5c']], ['c', 'T8s', 'T8s', ['Td', '8d']], ['d', '98o', '98o', ['9s', '8c']]],
      answer: ['a', 'b'],
      explain: ['A suited connector is two cards of one suit next to each other in rank, like 87s and 65s.', 'Un conector del mismo palo son dos cartas de un palo con valores seguidos, como 87s y 65s.'],
      wrong: {
        c: ['T8s skips the nine, so it is a suited gapper, not a connector.', 'T8s salta el nueve, así que es un gapper del mismo palo, no un conector.'],
        d: ['The ranks touch, but the suits differ, so it is not suited.', 'Los valores son seguidos, pero los palos son distintos, así que no es del mismo palo.'],
      },
    },
    5: {
      type: 'truefalse',
      prompt: ['If you hold the nuts on the flop, you are sure to still hold the nuts on the river.', 'Si tienes las nuts en el flop, seguro que sigues teniendo las nuts en el river.'],
      options: TF,
      answer: 'f',
      explain: ['The nuts is the best possible hand on the current board, and it can change when more shared cards arrive.', 'Las nuts son la mejor mano posible con el board actual, y pueden cambiar cuando salen más cartas comunitarias.'],
    },
    6: {
      type: 'scenario',
      scenario: { heroCards: ['Ah', 'Qc'], board: ['Qd', '8s', '3h'] },
      prompt: ['You hold A-Q on a Q-8-3 flop. What do players call your hand?', 'Tienes A-Q en un flop Q-8-3. ¿Cómo llaman los jugadores a tu mano?'],
      options: [['a', 'Top pair top kicker', 'Top pair top kicker (TPTK)'], ['b', 'An overpair', 'Una overpair'], ['c', 'Second pair', 'Segundo par']],
      answer: 'a',
      explain: ['You paired the highest board card, the queen, and your ace is the best possible kicker: top pair top kicker.', 'Emparejaste la carta más alta del board, la reina, y tu as es el mejor kicker posible: top pair top kicker.'],
      wrong: {
        b: ['An overpair is a pocket pair higher than every board card, like Q-Q on J-7-2.', 'Una overpair es un par en mano más alto que todas las cartas del board, como Q-Q con J-7-2.'],
        c: ['Your queen pairs the highest card on the board, so it is top pair.', 'Tu reina empareja la carta más alta del board, así que es el par máximo.'],
      },
    },
    7: {
      type: 'choice',
      prompt: ['A player says they were dealt “cowboys.” Which hand do they hold?', 'Un jugador dice que le salieron “cowboys”. ¿Qué mano tiene?'],
      options: [['a', 'Pocket aces', 'Ases en mano', ['As', 'Ad']], ['b', 'Pocket kings', 'Reyes en mano', ['Kc', 'Kh']], ['c', 'Pocket queens', 'Reinas en mano', ['Qs', 'Qh']], ['d', '7-2 offsuit', '7-2 de distinto palo', ['7d', '2c']]],
      answer: 'b',
      explain: ['Pocket kings are “cowboys.” Aces are “rockets,” queens are “ladies” and 7-2 offsuit is “the hammer.”', 'Los reyes en mano son “cowboys”. Los ases son “rockets”, las reinas son “ladies” y 7-2 de distinto palo es “the hammer”.'],
    },
    8: {
      type: 'scenario',
      scenario: { heroCards: ['9s', '9d'], board: ['9h', 'Kc', '4d'] },
      prompt: ['You hold a pocket pair of nines and the flop brings a third nine. What is the name of your hand?', 'Tienes un par de nueves en mano y el flop trae un tercer nueve. ¿Cómo se llama tu mano?'],
      options: [['a', 'A set', 'Un set'], ['b', 'Trips', 'Trips'], ['c', 'An overpair', 'Una overpair']],
      answer: 'a',
      explain: ['A pocket pair plus one matching board card is a set. Both a set and trips are three of a kind; the name only says how it was made.', 'Un par en mano más una carta del board que hace juego es un set. El set y los trips son un trío; el nombre solo dice cómo se formó.'],
      wrong: {
        b: ['Trips means one of your cards matches a pair already on the board, like K♣ with K♦ K♥.', 'Trips significa que una de tus cartas hace juego con un par que ya está en el board, como K♣ con K♦ K♥.'],
        c: ['An overpair needs a pocket pair above every board card, and the king is higher than your nines.', 'Una overpair necesita un par en mano por encima de todas las cartas del board, y el rey es más alto que tus nueves.'],
      },
    },
    9: {
      type: 'choice',
      prompt: ['Which of these hands is KQo?', '¿Cuál de estas manos es KQo?'],
      options: [['a', 'K♥ Q♥', 'K♥ Q♥', ['Kh', 'Qh']], ['b', 'K♠ Q♦', 'K♠ Q♦', ['Ks', 'Qd']], ['c', 'K♦ K♣', 'K♦ K♣', ['Kd', 'Kc']]],
      answer: 'b',
      explain: ['KQo is a king and a queen of different suits. K♥ Q♥ share a suit, so that one is KQs.', 'KQo es un rey y una reina de palos distintos. K♥ Q♥ comparten palo, así que esa es KQs.'],
      wrong: {
        a: ['Both cards are hearts, so this is KQs, not KQo.', 'Las dos cartas son corazones, así que es KQs, no KQo.'],
        c: ['That is a pocket pair of kings, written KK.', 'Ese es un par de reyes en mano, que se escribe KK.'],
      },
    },
  },

  'name-the-first-bets': {
    0: {
      type: 'scenario',
      scenario: { note: ['1/2 game. Under the gun puts in 2. The hijack then raises to 6.', 'Partida de 1/2. Under the gun pone 2. Luego el hijack sube a 6.'] },
      prompt: ['What did the under-the-gun player do?', '¿Qué hizo el jugador under the gun?'],
      options: [['a', 'Limped', 'Hizo limp'], ['b', 'Opened', 'Abrió'], ['c', 'Folded', 'Se retiró']],
      answer: 'a',
      explain: ['Matching the big blind before anyone raises is a limp. The hijack, the first player to raise, is the one who raised the price.', 'Igualar la ciega grande antes de que nadie suba es un limp. El hijack, el primero en subir, es quien subió el precio.'],
      wrong: {
        b: ['An opening raise requires increasing the price. Putting in exactly 2 only matches the big blind.', 'Para abrir con una subida hay que aumentar la apuesta. Poner exactamente 2 solo iguala la ciega grande.'],
        c: ['They put chips in to match the big blind, so they are still in the hand.', 'Puso fichas para igualar la ciega grande, así que sigue en la mano.'],
      },
    },
    1: {
      type: 'choice',
      prompt: ['At 1/2, the cutoff raises to 6 and the button re-raises to 18. Why do players call the button’s raise a 3-bet?', 'En 1/2, el cutoff sube a 6 y el botón resube a 18. ¿Por qué los jugadores llaman 3-bet a la subida del botón?'],
      options: [['a', 'It is the third bet: big blind, open, re-raise', 'Es la tercera apuesta: ciega grande, open, resubida'], ['b', 'It is three times the open', 'Es tres veces el open'], ['c', 'It is 3 big blinds or more', 'Es de 3 ciegas grandes o más']],
      answer: 'a',
      explain: ['The big blind counts as bet 1, the cutoff’s open is bet 2 and the button’s re-raise is bet 3. The name counts bets, not chips.', 'La ciega grande cuenta como apuesta 1, el open del cutoff es la apuesta 2 y la resubida del botón es la apuesta 3. El nombre cuenta apuestas, no fichas.'],
      wrong: {
        b: ['18 happens to be three times 6, but the name says nothing about size. A re-raise to 15 or 24 is still a 3-bet.', '18 resulta ser tres veces 6, pero el nombre no dice nada del tamaño. Una resubida a 15 o a 24 sigue siendo un 3-bet.'],
        c: ['A 3-bet can be any legal size. The name counts the bets made so far.', 'Un 3-bet puede ser de cualquier tamaño legal. El nombre cuenta las apuestas hechas hasta ahora.'],
      },
    },
    2: {
      type: 'choice',
      prompt: ['Everyone folds to you on the cutoff and you make the first raise. What is that raise called?', 'Todos se retiran hasta ti en el cutoff y haces la primera subida. ¿Cómo se llama esa subida?'],
      options: [['a', 'An open (RFI)', 'Un open (RFI)'], ['b', 'A limp', 'Un limp'], ['c', 'A 3-bet', 'Un 3-bet']],
      answer: 'a',
      explain: ['Everyone folded to you, so your raise is an open raise or raise first in (RFI). It counts as bet 2 because the big blind is bet 1.', 'Todos se retiraron antes de tu subida, así que es una apertura o raise first in (RFI). Cuenta como apuesta 2 porque la ciega grande es la apuesta 1.'],
      wrong: {
        b: ['A limp only calls the big blind. You raised.', 'Un limp solo iguala la ciega grande. Tú subiste.'],
        c: ['A 3-bet re-raises an open. Nobody had raised before you.', 'Un 3-bet resube sobre un open. Nadie había subido antes que tú.'],
      },
    },
    3: {
      type: 'scenario',
      scenario: { position: ['Button', 'Botón'], note: ['Two players limp in for 2. Nobody has raised. You raise to 10 to play against fewer opponents.', 'Dos jugadores hacen limp por 2. Nadie ha subido. Subes a 10 para jugar contra menos rivales.'] },
      prompt: ['What is the name of your raise?', '¿Cómo se llama tu subida?'],
      options: [['a', 'Isolation raise', 'Subida de aislamiento'], ['b', '3-bet', '3-bet'], ['c', '4-bet', '4-bet']],
      answer: 'a',
      explain: ['Raising after one or more limpers, aiming to face fewer opponents, is an isolation raise.', 'Subir después de uno o más limps, buscando enfrentar a menos rivales, es una subida de aislamiento.'],
      wrong: {
        b: ['A 3-bet re-raises an open, like a cutoff open to 3 big blinds and a button re-raise to 9. Here nobody had raised.', 'Un 3-bet resube sobre un open, como un open del cutoff a 3 ciegas grandes y una resubida del botón a 9. Aquí nadie había subido.'],
        c: ['A 4-bet comes after a 3-bet. There was no raise before yours.', 'Un 4-bet llega después de un 3-bet. No hubo ninguna subida antes de la tuya.'],
      },
    },
    4: {
      type: 'order',
      prompt: ['Put these bets in the order players count them before the flop.', 'Pon estas apuestas en el orden en que los jugadores las cuentan antes del flop.'],
      options: [['a', '3-bet', '3-bet'], ['b', 'Big blind', 'Ciega grande'], ['c', '4-bet', '4-bet'], ['d', 'Open (RFI)', 'Open (RFI)']],
      answer: ['b', 'd', 'a', 'c'],
      explain: ['The big blind is bet 1, the open is bet 2, the re-raise is the 3-bet and a re-raise of that is the 4-bet.', 'La ciega grande es la apuesta 1, el open es la apuesta 2, la resubida es el 3-bet y una resubida sobre ese es el 4-bet.'],
    },
    5: {
      type: 'scenario',
      scenario: { position: ['Button', 'Botón'], note: ['The hijack opens to 6. You have put no chips in yet and you call.', 'El hijack abre a 6. Todavía no has puesto fichas y igualas.'] },
      prompt: ['What do players call your call?', '¿Cómo llaman los jugadores a tu call?'],
      options: [['a', 'A cold call', 'Un cold call'], ['b', 'A limp', 'Un limp'], ['c', 'An open', 'Un open']],
      answer: 'a',
      explain: ['Calling a raise when you have not put any chips in by choice on this round is a cold call.', 'Igualar una subida cuando no has puesto fichas por decisión propia en esta ronda es un cold call.'],
      wrong: {
        b: ['A limp calls only the big blind when nobody has raised. The hijack already raised.', 'Un limp iguala solo la ciega grande cuando nadie ha subido. El hijack ya subió.'],
        c: ['The hijack made the open. You only called it.', 'El open lo hizo el hijack. Tú solo lo igualaste.'],
      },
    },
    6: {
      type: 'multi',
      prompt: ['Tap every sequence that ends in a squeeze.', 'Toca cada secuencia que termina en un squeeze.'],
      options: [
        ['a', 'HJ opens, CO calls, BTN 3-bets', 'HJ abre, CO iguala, BTN hace 3-bet'],
        ['b', 'HJ opens, CO 3-bets', 'HJ abre, CO hace 3-bet'],
        ['c', 'UTG opens, two call, BTN 3-bets', 'UTG abre, dos igualan, BTN hace 3-bet'],
        ['d', 'Two limp, BTN raises', 'Dos hacen limp, BTN sube'],
      ],
      answer: ['a', 'c'],
      explain: ['A squeeze is a 3-bet made after one player has opened and at least one other player has called.', 'Un squeeze es un 3-bet que se hace después de que un jugador abrió y al menos otro igualó.'],
      wrong: {
        b: ['Nobody called the open before the 3-bet, so it is a plain 3-bet.', 'Nadie igualó el open antes del 3-bet, así que es un 3-bet normal.'],
        d: ['Nobody opened. Raising over limpers is an isolation raise.', 'Nadie abrió. Subir sobre limps es una subida de aislamiento.'],
      },
    },
    7: {
      type: 'truefalse',
      prompt: ['In a 1/2 cash game with a live under-the-gun straddle of 4, the straddler acts last on the first preflop pass.', 'En una partida de 1/2 con un straddle en vivo de 4 de UTG, UTG actúa al final de la primera vuelta antes del flop.'],
      options: TF,
      answer: 't',
      explain: ['In this game the action starts to the left of the live straddle and comes back to the straddler.', 'En esta partida la acción empieza a la izquierda de quien puso el straddle y vuelve a ese jugador.'],
    },
    8: {
      type: 'choice',
      prompt: ['The big blind is 2. Player A puts in 2, then Player B raises to 8. What happened?', 'La ciega grande es de 2. El jugador A pone 2 y luego el jugador B sube a 8. ¿Qué pasó?'],
      options: [['a', 'A limped, B raised', 'A hizo limp, B subió'], ['b', 'A opened, B 3-bet', 'A abrió, B hizo 3-bet'], ['c', 'A raised, B called', 'A subió, B igualó']],
      answer: 'a',
      explain: ['Putting in just the big blind is a limp, and raising after a limper is an isolation raise, not a 3-bet.', 'Poner solo la ciega grande es un limp, y subir después de un limp es una subida de aislamiento, no un 3-bet.'],
      wrong: {
        b: ['Player A only matched the big blind of 2, so A did not open.', 'El jugador A solo igualó la ciega grande de 2, así que A no abrió.'],
        c: ['Matching the big blind is not a raise. B is the one who raised.', 'Igualar la ciega grande no es subir. Quien subió fue B.'],
      },
    },
  },

  'name-bets-after-the-flop': {
    0: {
      type: 'scenario',
      scenario: { position: ['Button', 'Botón'], heroCards: ['Ah', 'Kh'], board: ['Kd', '7c', '2s'], note: ['You raised before the flop and the big blind called. The big blind checks, and you bet.', 'Subiste antes del flop y la ciega grande igualó. La ciega grande pasa y tú apuestas.'] },
      prompt: ['What is your flop bet called?', '¿Cómo se llama tu apuesta en el flop?'],
      options: [['a', 'Continuation bet (c-bet)', 'Apuesta de continuación (c-bet)'], ['b', 'Limp', 'Limp'], ['c', '3-bet', '3-bet']],
      answer: 'a',
      explain: ['You raised before the flop and bet again on the flop, so it is a continuation bet, or c-bet.', 'Subiste antes del flop y volviste a apostar en el flop, así que es una apuesta de continuación, o c-bet.'],
    },
    1: {
      type: 'choice',
      prompt: ['The button opens, the big blind 3-bets and the button calls. Who has the betting lead on the flop?', 'El botón abre, la ciega grande hace 3-bet y el botón iguala. ¿Quién tiene la iniciativa de apuesta en el flop?'],
      options: [['a', 'The big blind', 'La ciega grande'], ['b', 'The button', 'El botón'], ['c', 'Nobody', 'Nadie']],
      answer: 'a',
      explain: ['The betting lead belongs to whoever made the last raise before the flop. The big blind’s 3-bet was the last raise.', 'La iniciativa de apuesta es de quien hizo la última subida antes del flop. El 3-bet de la ciega grande fue la última subida.'],
      wrong: {
        b: ['The button made the first raise, but the big blind re-raised after it.', 'El botón hizo la primera subida, pero la ciega grande resubió después.'],
        c: ['Someone raised before the flop, so someone has the lead.', 'Alguien subió antes del flop, así que alguien tiene la iniciativa.'],
      },
    },
    2: {
      type: 'scenario',
      scenario: { position: ['Big blind', 'Ciega grande'], pot: 13, note: ['You called a raise before the flop. On the flop you check, the raiser bets 6, and you raise to 20.', 'Igualaste una subida antes del flop. En el flop pasas, quien subió apuesta 6 y tú subes a 20.'] },
      prompt: ['What is your flop play called?', '¿Cómo se llama tu jugada en el flop?'],
      options: [['a', 'Check-raise', 'Check-raise'], ['b', 'Continuation bet', 'Apuesta de continuación'], ['c', 'Cold call', 'Cold call']],
      answer: 'a',
      explain: ['You checked, an opponent bet, and you raised on the same betting round: a check-raise.', 'Pasaste, un rival apostó y subiste en la misma ronda de apuestas: un check-raise.'],
      wrong: {
        b: ['A c-bet is made by the last raiser before the flop. You were the caller.', 'El c-bet lo hace el último que subió antes del flop. Tú fuiste quien igualó.'],
        c: ['A cold call is a call. You raised.', 'Un cold call es igualar. Tú subiste.'],
      },
    },
    3: {
      type: 'truefalse',
      prompt: ['The big blind calls a button open. On the flop the big blind acts first and bets before the button can c-bet. That is a donk bet.', 'La ciega grande iguala un open del botón. En el flop la ciega grande actúa primero y apuesta antes de que el botón pueda hacer c-bet. Eso es un donk bet.'],
      options: TF,
      answer: 't',
      explain: ['A donk bet is the preflop caller betting first into the raiser on the flop, before the raiser can c-bet.', 'Un donk bet es cuando quien igualó antes del flop apuesta primero hacia quien subió, antes de que este pueda hacer c-bet.'],
    },
    4: {
      type: 'scenario',
      scenario: { position: ['Button', 'Botón'], note: ['You open on the button and only the big blind calls. The flop comes.', 'Abres en el botón y solo la ciega grande iguala. Sale el flop.'] },
      prompt: ['As the flop comes down, who acts first and who has the betting lead?', 'Al salir el flop, ¿quién actúa primero y quién tiene la iniciativa de apuesta?'],
      options: [['a', 'Big blind acts first; you have the lead', 'La ciega grande actúa primero; tú tienes la iniciativa'], ['b', 'You act first; the big blind has the lead', 'Tú actúas primero; la ciega grande tiene la iniciativa'], ['c', 'Big blind acts first and has the lead', 'La ciega grande actúa primero y tiene la iniciativa']],
      answer: 'a',
      explain: ['The big blind acts before the button. Your preflop raise gives you the lead going into the flop. If the big blind check-raises and you call, the big blind takes the lead into the turn.', 'La ciega grande actúa antes que el botón. Tu subida antes del flop te da la iniciativa al llegar al flop. Si la ciega grande hace check-raise y tú igualas, la ciega grande toma la iniciativa para el turn.'],
      wrong: {
        b: ['The button acts last after the flop, not first.', 'El botón actúa último después del flop, no primero.'],
        c: ['The big blind only called. The lead belongs to the last raiser before the flop: you.', 'La ciega grande solo igualó. La iniciativa es del último que subió antes del flop: tú.'],
      },
    },
    5: {
      type: 'scenario',
      scenario: { position: ['Big blind', 'Ciega grande'], note: ['The preflop raiser checked behind on the flop. On the turn you act first and bet.', 'Quien subió antes del flop pasó detrás en el flop. En el turn actúas primero y apuestas.'] },
      prompt: ['What is your turn bet called?', '¿Cómo se llama tu apuesta en el turn?'],
      options: [['a', 'Probe bet', 'Apuesta de sondeo (probe)'], ['b', 'Float', 'Float'], ['c', 'Donk bet', 'Donk bet']],
      answer: 'a',
      explain: ['A probe bet is a bet from the player who acts first on the turn or river after the original raiser checked behind.', 'Una apuesta de sondeo es la apuesta de quien actúa primero en el turn o el river después de que quien subió originalmente pasó detrás.'],
      wrong: {
        b: ['A float is a call of a flop bet, planning to bet later. You made a bet.', 'Un float es igualar una apuesta en el flop con el plan de apostar después. Tú hiciste una apuesta.'],
        c: ['A donk bet happens on the flop, before the raiser can c-bet. The raiser already checked.', 'El donk bet ocurre en el flop, antes de que quien subió pueda hacer c-bet. Quien subió ya pasó.'],
      },
    },
    6: {
      type: 'choice',
      prompt: ['You bet the flop, then bet the turn. What have you fired?', 'Apostaste en el flop y luego en el turn. ¿Qué hiciste?'],
      options: [['a', 'A double barrel', 'Un double barrel'], ['b', 'A triple barrel', 'Un triple barrel'], ['c', 'A float', 'Un float']],
      answer: 'a',
      explain: ['A flop bet followed by a turn bet is a double barrel. Adding a river bet would make it a triple barrel.', 'Una apuesta en el flop seguida de otra en el turn es un double barrel. Si sumas una en el river, es un triple barrel.'],
      wrong: {
        b: ['A triple barrel needs a third bet on the river.', 'Un triple barrel necesita una tercera apuesta en el river.'],
        c: ['A float is a call, not a bet.', 'Un float es igualar, no apostar.'],
      },
    },
    7: {
      type: 'multi',
      prompt: ['Tap each bet made by the player who called before the flop, not the raiser.', 'Toca cada apuesta que hace quien igualó antes del flop, no quien subió.'],
      options: [['a', 'Donk bet', 'Donk bet'], ['b', 'Probe bet', 'Apuesta de sondeo'], ['c', 'Continuation bet', 'Apuesta de continuación']],
      answer: ['a', 'b'],
      explain: ['The caller makes donk bets and probe bets. A continuation bet always comes from the last raiser before the flop.', 'Quien igualó hace el donk bet y la apuesta de sondeo. La apuesta de continuación siempre viene del último que subió antes del flop.'],
      wrong: {
        c: ['A c-bet is the raiser betting again, like when you raise and the big blind calls and checks.', 'Un c-bet es quien subió apostando otra vez, como cuando subes y la ciega grande iguala y pasa.'],
      },
    },
  },

  'describe-the-board': {
    0: {
      type: 'choice',
      prompt: ['Which of these flops is not rainbow?', '¿Cuál de estos flops no es rainbow?'],
      options: [['a', 'K♥ 7♣ 2♠', 'K♥ 7♣ 2♠', ['Kh', '7c', '2s']], ['b', 'Q♦ 9♦ 4♣', 'Q♦ 9♦ 4♣', ['Qd', '9d', '4c']], ['c', 'A♠ 8♥ 3♦', 'A♠ 8♥ 3♦', ['As', '8h', '3d']]],
      answer: 'b',
      explain: ['Rainbow means three different suits. Q♦ 9♦ 4♣ has two diamonds, so it is not rainbow.', 'Rainbow significa tres palos distintos. Q♦ 9♦ 4♣ tiene dos diamantes, así que no es rainbow.'],
      wrong: {
        a: ['A heart, a club and a spade: three different suits, so this flop is rainbow.', 'Un corazón, un trébol y una pica: tres palos distintos, así que este flop es rainbow.'],
        c: ['A spade, a heart and a diamond: three different suits, so this flop is rainbow.', 'Una pica, un corazón y un diamante: tres palos distintos, así que este flop es rainbow.'],
      },
    },
    1: {
      type: 'scenario',
      scenario: { heroCards: ['Ah', 'Qh'], board: ['Ks', '7d', '2c'] },
      prompt: ['You hold two hearts on this rainbow flop. Do you have a flush draw?', 'Tienes dos corazones en este flop rainbow. ¿Tienes proyecto de color?'],
      options: [['a', 'No: you need three more hearts', 'No: te faltan tres corazones más'], ['b', 'Yes: one more heart makes a flush', 'Sí: un corazón más forma color'], ['c', 'You already have a flush', 'Ya tienes color']],
      answer: 'a',
      explain: ['You would need three hearts in just two remaining cards. You hold two hearts and the board has none, so even a heart on the turn leaves you two short.', 'Necesitarías tres corazones y solo faltan dos cartas. Tienes dos corazones y el board no tiene ninguno, así que incluso con un corazón en el turn te faltarían dos.'],
      wrong: {
        b: ['A flush needs five hearts. With two in your hand and none on the board, one more heart makes only three.', 'Un color necesita cinco corazones. Con dos en tu mano y ninguno en el board, un corazón más solo suma tres.'],
        c: ['A flush is five cards of one suit. You can see only two hearts.', 'Un color son cinco cartas de un palo. Solo ves dos corazones.'],
      },
    },
    2: {
      type: 'scenario',
      scenario: { heroCards: ['Ah', '5h'], board: ['Qh', '8h', '3h'] },
      prompt: ['How do you describe this flop, and what do you hold?', '¿Cómo describes este flop y qué tienes?'],
      options: [['a', 'Monotone, you have a flush', 'Monotone, tienes color'], ['b', 'Two-tone, a flush draw', 'Two-tone, proyecto de color'], ['c', 'Rainbow, no flush yet', 'Rainbow, todavía sin color']],
      answer: 'a',
      explain: ['All three flop cards are hearts, so the flop is monotone, and with two hearts of your own you already have a flush.', 'Las tres cartas del flop son corazones, así que el flop es monotone, y con dos corazones propios ya tienes color.'],
      wrong: {
        b: ['Two-tone means two cards of one suit. Here all three flop cards are hearts.', 'Two-tone significa dos cartas de un palo. Aquí las tres cartas del flop son corazones.'],
        c: ['Rainbow means three different suits. This flop is all hearts.', 'Rainbow significa tres palos distintos. Este flop es todo de corazones.'],
      },
    },
    3: {
      type: 'multi',
      prompt: ['Tap every wet flop.', 'Toca cada flop mojado.'],
      options: [['a', 'J♥ T♥ 8♣', 'J♥ T♥ 8♣', ['Jh', 'Th', '8c']], ['b', 'K♠ 7♦ 2♣', 'K♠ 7♦ 2♣', ['Ks', '7d', '2c']], ['c', '9♦ 8♦ 7♠', '9♦ 8♦ 7♠', ['9d', '8d', '7s']], ['d', 'A♣ 6♥ 2♦', 'A♣ 6♥ 2♦', ['Ac', '6h', '2d']]],
      answer: ['a', 'c'],
      explain: ['A wet flop offers many draws. Both examples have close ranks and two cards of one suit. Even a rainbow flop like 9♣ 8♦ 7♠ can be wet because so many straights are possible.', 'Un flop mojado ofrece muchos proyectos. En ambos ejemplos hay valores cercanos y dos cartas del mismo palo. Incluso un flop rainbow como 9♣ 8♦ 7♠ puede ser mojado por las posibles escaleras.'],
      wrong: {
        b: ['K-7-2 in three suits has ranks far apart and few draws: a dry flop.', 'K-7-2 de tres palos tiene valores muy separados y pocos proyectos: un flop seco.'],
        d: ['A-6-2 in three suits is spread out with few draws, so it is dry.', 'A-6-2 de tres palos está separado y con pocos proyectos, así que es seco.'],
      },
    },
    4: {
      type: 'scenario',
      scenario: { board: ['Jh', 'Th', '8c', 'Qh'] },
      prompt: ['The flop was J♥ T♥ 8♣ and the turn is the Q♥. What kind of turn card is it?', 'El flop fue J♥ T♥ 8♣ y el turn es la Q♥. ¿Qué tipo de carta de turn es?'],
      options: [['a', 'A scare card', 'Una carta amenazante'], ['b', 'A brick', 'Un brick'], ['c', 'A monotone card', 'Una carta monotone']],
      answer: 'a',
      explain: ['The Q♥ puts a third heart on the board and makes a straight possible with a nine, so it is a scare card.', 'La Q♥ pone un tercer corazón en el board y hace posible una escalera con un nueve, así que es una carta amenazante.'],
      wrong: {
        b: ['A brick changes little. This card completes possible flushes and straights.', 'Un brick cambia poco. Esta carta completa posibles colores y escaleras.'],
        c: ['Monotone describes a flop with all three cards of one suit, not a single turn card.', 'Monotone describe un flop con las tres cartas de un palo, no una sola carta del turn.'],
      },
    },
    5: {
      type: 'truefalse',
      prompt: ['“Cooler” and “bad beat” are two names for the same thing.', '“Cooler” y “bad beat” son dos nombres para lo mismo.'],
      options: TF,
      answer: 'f',
      explain: ['They are two different words that players often mix up. Telling them apart helps you judge your own play fairly.', 'Son dos palabras distintas que los jugadores confunden a menudo. Distinguirlas te ayuda a juzgar tu propio juego con justicia.'],
    },
    6: {
      type: 'scenario',
      scenario: { heroCards: ['Kc', 'Kd'], villainCards: ['As', 'Ah'], note: ['A player shoves 15 big blinds on the button in a cash game. You call with kings in the big blind and lose to aces.', 'En una partida de cash, el botón va all-in por 15 ciegas grandes. Igualas con reyes en la ciega grande y pierdes contra ases.'] },
      prompt: ['How should you judge this loss?', '¿Cómo debes juzgar esta derrota?'],
      options: [['a', 'A cooler: no mistake', 'Un cooler: sin error'], ['b', 'You should have folded KK', 'Debiste retirar KK']],
      answer: 'a',
      explain: ['Two very strong hands met and the weaker one could not reasonably fold. That is a cooler, and nobody made a mistake.', 'Dos manos muy fuertes se encontraron y la más débil no podía retirarse razonablemente. Eso es un cooler, y nadie cometió un error.'],
      wrong: {
        b: ['Kings are strong enough to call this button shove. Running into aces is a cooler.', 'Los reyes son lo bastante fuertes para igualar este all-in del botón. Encontrarte con ases es un cooler.'],
      },
    },
    7: {
      type: 'scenario',
      scenario: { heroCards: ['Ah', 'Ad'], villainCards: ['7c', '2s'], board: ['7d', '2h', '9c', 'Kc', '3s'], note: ['All in before the flop, you were more than 80% to win. The board gives your opponent two pair.', 'All-in antes del flop, tenías más de 80% de probabilidad de ganar. El board le da doble par a tu rival.'] },
      prompt: ['What do players call your loss?', '¿Cómo llaman los jugadores a tu derrota?'],
      options: [['a', 'A bad beat', 'Un bad beat'], ['b', 'A cooler', 'Un cooler'], ['c', 'A brick', 'Un brick']],
      answer: 'a',
      explain: ['You got your chips in as a big favorite and lost because the later cards helped your opponent: a bad beat. Your opponent’s win is a suckout.', 'Metiste tus fichas siendo gran favorito y perdiste porque las cartas posteriores ayudaron a tu rival: un bad beat. La victoria de tu rival es un suckout.'],
      wrong: {
        b: ['A cooler is two very strong hands meeting. 7-2 offsuit is far from strong; you were the big favorite.', 'Un cooler es el choque de dos manos muy fuertes. 7-2 de distinto palo está lejos de ser fuerte; tú eras el gran favorito.'],
        c: ['A brick is a card that changes little. These cards changed the winner.', 'Un brick es una carta que cambia poco. Estas cartas cambiaron al ganador.'],
      },
    },
    8: {
      type: 'choice',
      prompt: ['Tap the rainbow flop.', 'Toca el flop rainbow.'],
      options: [['a', 'K♥ 7♣ 2♠', 'K♥ 7♣ 2♠', ['Kh', '7c', '2s']], ['b', 'Q♠ 8♠ 3♠', 'Q♠ 8♠ 3♠', ['Qs', '8s', '3s']], ['c', 'J♦ T♦ 6♣', 'J♦ T♦ 6♣', ['Jd', 'Td', '6c']]],
      answer: 'a',
      explain: ['Three different suits make a rainbow flop, like a heart, a club and a spade.', 'Tres palos distintos forman un flop rainbow, como un corazón, un trébol y una pica.'],
      wrong: {
        b: ['All three cards are spades, so this flop is monotone.', 'Las tres cartas son picas, así que este flop es monotone.'],
        c: ['Two diamonds make this flop two-tone.', 'Dos diamantes hacen que este flop sea two-tone.'],
      },
    },
  },

  'table-talk': {
    0: {
      type: 'choice',
      prompt: ['A player has folded almost every hand for an hour. What word describes them?', 'Un jugador se ha retirado en casi todas las manos durante una hora. ¿Qué palabra lo describe?'],
      options: [['a', 'Tight', 'Tight (cerrado)'], ['b', 'Loose', 'Loose (abierto)'], ['c', 'Muck', 'Muck']],
      answer: 'a',
      explain: ['A tight player chooses few hands. The muck is the pile of discarded cards, not a type of player.', 'Un jugador tight (cerrado) elige pocas manos. El muck es el montón de cartas descartadas, no un tipo de jugador.'],
      wrong: {
        b: ['A loose player plays many hands. This player plays very few.', 'Un jugador loose juega muchas manos. Este juega muy pocas.'],
        c: ['The muck is the pile of discarded cards, not a person.', 'El muck es el montón de cartas descartadas, no una persona.'],
      },
    },
    1: {
      type: 'truefalse',
      prompt: ['Loose or tight tells you how many hands a player plays; passive or aggressive tells you whether they mostly call or mostly bet and raise.', 'Loose o tight te dice cuántas manos juega alguien; pasivo o agresivo te dice si sobre todo iguala o sobre todo apuesta y sube.'],
      options: TF,
      answer: 't',
      explain: ['Players describe opponents with those two questions. A nit, for example, is very tight and bets big only with very strong cards.', 'Los jugadores describen a sus rivales con esas dos preguntas. Un nit, por ejemplo, es muy cerrado y solo apuesta fuerte con cartas muy fuertes.'],
    },
    2: {
      type: 'choice',
      prompt: ['Which style plays a selective set of hands and usually bets and raises with them?', '¿Qué estilo juega una selección de manos y normalmente apuesta y sube con ellas?'],
      options: [['a', 'TAG', 'TAG'], ['b', 'LAG', 'LAG'], ['c', 'Nit', 'Nit']],
      answer: 'a',
      explain: ['Tight-aggressive (TAG) is selective and active with its hands. It is the style this course builds.', 'El estilo cerrado y agresivo (TAG) es selectivo y activo con sus manos. Es el estilo que construye este curso.'],
      wrong: {
        b: ['A LAG plays many hands, not a selective set.', 'Un LAG juega muchas manos, no una selección.'],
        c: ['A nit is very tight and bets big only with very strong cards.', 'Un nit es muy cerrado y solo apuesta fuerte con cartas muy fuertes.'],
      },
    },
    3: {
      type: 'scenario',
      scenario: { note: ['Your opponent called your flop, turn and river bets with bottom pair. All night they have raised once and almost never folded.', 'Tu rival igualó tus apuestas del flop, del turn y del river con el par más bajo. En toda la noche ha subido una vez y casi nunca se retira.'] },
      prompt: ['Which player type is this?', '¿Qué tipo de jugador es?'],
      options: [['a', 'Calling station', 'Calling station'], ['b', 'Maniac', 'Maníaco'], ['c', 'Nit', 'Nit']],
      answer: 'a',
      explain: ['A calling station is loose-passive: calls a lot, rarely raises and rarely folds.', 'Una calling station es abierta y pasiva: iguala mucho, rara vez sube y rara vez se retira.'],
      wrong: {
        b: ['A maniac bets and raises with almost anything. This player mostly calls.', 'Un maníaco apuesta y sube con casi cualquier cosa. Este jugador sobre todo iguala.'],
        c: ['A nit plays very few hands. This player keeps calling.', 'Un nit juega muy pocas manos. Este jugador sigue igualando.'],
      },
    },
    4: {
      type: 'truefalse',
      prompt: ['In a hand review, calling your opponent “villain” is an insult.', 'En un repaso de manos, llamar “villano” a tu rival es un insulto.'],
      options: TF,
      answer: 'f',
      explain: ['In hand reviews, “hero” is the player whose decisions we study and “villain” is an opponent. Neither word is an insult.', 'En el repaso de manos, “hero” es el jugador cuyas decisiones analizamos y “villano” es un rival. Ninguna de las dos palabras es un insulto.'],
    },
    5: {
      type: 'choice',
      prompt: ['At showdown you throw your losing hand away without showing it. What did you do?', 'En el showdown tiras tu mano perdedora sin mostrarla. ¿Qué hiciste?'],
      options: [['a', 'Mucked it', 'La muckeaste'], ['b', 'Limped', 'Hiciste limp'], ['c', 'Straddled', 'Hiciste straddle']],
      answer: 'a',
      explain: ['To muck means to fold, or to throw your cards away unshown at showdown, into the pile of folded cards near the dealer.', 'Muckear significa retirarse, o tirar tus cartas sin mostrarlas en el showdown, al montón de cartas retiradas junto al crupier.'],
    },
    6: {
      type: 'multi',
      prompt: ['Tap every way a cardroom can charge for running the game.', 'Toca cada forma en que una sala de póker puede cobrar por organizar la partida.'],
      options: [
        ['a', 'A % of each pot, up to a cap', 'Un % de cada bote, hasta un tope'],
        ['b', 'A fixed charge per half hour', 'Un cobro fijo por media hora'],
        ['c', 'Part of a tournament entry', 'Parte de la entrada al torneo'],
        ['d', 'Chips taken from folded hands', 'Fichas quitadas a manos retiradas'],
      ],
      answer: ['a', 'b', 'c'],
      explain: ['Rake can be a capped percentage of each pot, a fixed charge per half hour called time, or part of a tournament’s entry price.', 'El rake puede ser un porcentaje con tope de cada bote, un cobro fijo por media hora llamado time, o parte del precio de entrada de un torneo.'],
      wrong: {
        d: ['The fee comes from pots, time in your seat or the tournament entry, not from folded hands.', 'La tarifa sale de los botes, del tiempo en tu asiento o de la entrada al torneo, no de las manos retiradas.'],
      },
    },
    7: {
      type: 'scenario',
      scenario: { note: ['Over 100 hands, a player called or raised before the flop in 20 hands. In 30 other hands they only posted a blind and then folded.', 'En 100 manos, un jugador igualó o subió antes del flop en 20 manos. En otras 30 solo puso una ciega y luego se retiró.'] },
      prompt: ['What is this player’s VPIP?', '¿Cuál es el VPIP de este jugador?'],
      options: [['a', '20%', '20%'], ['b', '50%', '50%'], ['c', '30%', '30%']],
      answer: 'a',
      explain: ['VPIP counts only hands where the player chose to call or raise before the flop. Posting a blind does not count, so it is 20 out of 100.', 'El VPIP cuenta solo las manos en que el jugador decidió igualar o subir antes del flop. Poner una ciega no cuenta, así que son 20 de 100.'],
      wrong: {
        b: ['Those 30 hands belong in the total of 100. Posting a blind alone adds nothing to the count of voluntary actions.', 'Esas 30 manos forman parte del total de 100. Poner solo la ciega no suma acciones voluntarias.'],
        c: ['The 30 hands were blinds the player was forced to post. Count only the 20 voluntary hands.', 'Las 30 manos fueron ciegas que el jugador tuvo que poner. Cuenta solo las 20 manos voluntarias.'],
      },
    },
    8: {
      type: 'truefalse',
      prompt: ['After your folded cards go into the muck, you can take them back if the flop would have helped.', 'Después de que tus cartas retiradas van al muck, puedes recuperarlas si el flop te habría ayudado.'],
      options: TF,
      answer: 'f',
      explain: ['Once you fold into the muck, the dealer can move your cards away. A fold into that pile is final.', 'Una vez que te retiras al muck, el crupier puede retirar tus cartas. Un fold a ese montón es definitivo.'],
    },
  },

  'call-with-one-chip': {
    0: {
      type: 'scenario',
      scenario: { pot: 30, toCall: 10, note: ['1/2 live game, on the flop. Your opponent bets 10. You silently put out one 100 chip.', 'Partida en vivo de 1/2, en el flop. Tu rival apuesta 10. Pones en silencio una ficha de 100.'] },
      prompt: ['How does the dealer rule your action?', '¿Cómo declara el crupier tu acción?'],
      options: [['a', 'A call of 10', 'Un call de 10'], ['b', 'A raise to 100', 'Una subida a 100']],
      answer: 'a',
      explain: ['One oversized chip put out silently when facing a bet is a call. To raise, say “raise” before the chip moves.', 'Una sola ficha grande puesta en silencio ante una apuesta es un call. Para subir, di “subo” antes de mover la ficha.'],
      wrong: {
        b: ['Without a word, a single chip facing a bet counts only as a call, however large it is.', 'Sin decir nada, una sola ficha ante una apuesta cuenta solo como call, por grande que sea.'],
      },
    },
    1: {
      type: 'scenario',
      scenario: { toCall: 10, note: ['1/2 game. Someone bets 10 on the flop. You want to raise, so you silently push one 25 chip forward. The dealer says “call” and hands you 15.', 'Partida de 1/2. Alguien apuesta 10 en el flop. Quieres subir, así que empujas en silencio una ficha de 25. El crupier dice “call” y te devuelve 15.'] },
      prompt: ['Why did the dealer rule a call?', '¿Por qué el crupier lo declaró call?'],
      options: [['a', 'Facing a bet, one silent chip is a call', 'Ante una apuesta, una ficha en silencio es call'], ['b', 'A 25 chip is too small to raise', 'Una ficha de 25 es muy pequeña para subir'], ['c', 'Raises are not allowed on the flop', 'No se permiten subidas en el flop']],
      answer: 'a',
      explain: ['That is the one-chip rule: facing a bet, a single chip put out without a word is a call, however large the chip. Saying “raise to 25” first would have made it a raise.', 'Esa es la regla de la ficha única: ante una apuesta, una sola ficha puesta sin decir nada es un call, por grande que sea. Decir primero “subo a 25” la habría convertido en subida.'],
      wrong: {
        b: ['The minimum full raise is to 20, so 25 is enough. The problem was saying nothing.', 'La subida mínima es a 20, así que 25 es suficiente. El problema fue no decir nada.'],
        c: ['You can raise on any betting round. The chip was silent, so it only called.', 'Puedes subir en cualquier ronda de apuestas. La ficha fue en silencio, así que solo igualó.'],
      },
    },
    2: {
      type: 'truefalse',
      prompt: ['The one-chip rule applies only after the flop, because before the flop nobody has bet yet.', 'La regla de la ficha única solo se aplica después del flop, porque antes del flop nadie ha apostado todavía.'],
      options: TF,
      answer: 'f',
      explain: ['Before the flop the big blind counts as a bet, so one silent chip is a call there too.', 'Antes del flop la ciega grande cuenta como apuesta, así que una ficha en silencio también es un call ahí.'],
    },
    3: {
      type: 'scenario',
      scenario: { toCall: 2, note: ['Before the flop at 1/2. Nobody has raised. You silently put out one 25 chip.', 'Antes del flop en 1/2. Nadie ha subido. Pones en silencio una ficha de 25.'] },
      prompt: ['What did you just do?', '¿Qué acabas de hacer?'],
      options: [['a', 'Called 2, a limp', 'Igualaste 2, un limp'], ['b', 'Raised to 25', 'Subiste a 25'], ['c', 'Bet 25', 'Apostaste 25']],
      answer: 'a',
      explain: ['The big blind is the bet you face, so one silent chip is a call of 2, a limp. To raise, say “raise to 25” before the chip leaves your hand.', 'La ciega grande es la apuesta que enfrentas, así que una ficha en silencio es un call de 2, un limp. Para subir, di “subo a 25” antes de que la ficha salga de tu mano.'],
      wrong: {
        b: ['A silent single chip never raises when you face a bet, and the big blind counts as a bet.', 'Una sola ficha en silencio nunca sube cuando enfrentas una apuesta, y la ciega grande cuenta como apuesta.'],
        c: ['There is already a bet to face, the big blind, so this is not a fresh bet.', 'Ya hay una apuesta que enfrentar, la ciega grande, así que no es una apuesta nueva.'],
      },
    },
    4: {
      type: 'scenario',
      scenario: { pot: 12, note: ['On the flop, nobody has bet yet. You silently put out one 25 chip.', 'En el flop nadie ha apostado todavía. Pones en silencio una ficha de 25.'] },
      prompt: ['What is your action?', '¿Cuál es tu acción?'],
      options: [['a', 'A bet of 25', 'Una apuesta de 25'], ['b', 'A check', 'Un check (paso)'], ['c', 'A bet of 2', 'Una apuesta de 2']],
      answer: 'a',
      explain: ['With nothing to call, one silent chip is a bet of that chip’s full value.', 'Sin nada que igualar, una ficha en silencio es una apuesta por el valor completo de esa ficha.'],
      wrong: {
        b: ['Putting a chip out is not a check. With no bet to call, it bets the chip’s value.', 'Poner una ficha no es pasar. Sin apuesta que igualar, apuesta el valor de la ficha.'],
        c: ['There is no bet to call, so the chip counts for its full value of 25.', 'No hay apuesta que igualar, así que la ficha cuenta por su valor completo de 25.'],
      },
    },
    5: {
      type: 'scenario',
      scenario: { toCall: 10, note: ['You face a bet of 10. Without a word, you put out one 25 chip and one 5 chip, 30 in all.', 'Enfrentas una apuesta de 10. Sin decir nada, pones una ficha de 25 y una de 5, 30 en total.'] },
      prompt: ['In most rooms, how is this ruled?', 'En la mayoría de las salas, ¿cómo se declara?'],
      options: [['a', 'A raise to 30', 'Una subida a 30'], ['b', 'A call of 10', 'Un call de 10']],
      answer: 'a',
      explain: ['The 25 alone covers the call. The total of 30 also exceeds the minimum raise to 20, so the wager stands at 30.', 'La ficha de 25 cubre el call. El total de 30 supera la subida mínima a 20, así que la subida a 30 es válida.'],
      wrong: {
        b: ['The one-chip rule covers a single chip. With several chips, check whether the call is still covered after removing a smallest chip.', 'La regla de la ficha única cubre una sola ficha. Con varias fichas, revisa si el call sigue cubierto al quitar una de las más pequeñas.'],
      },
    },
    6: {
      type: 'multi',
      prompt: ['Tap every silent single-chip action that counts as a call.', 'Toca cada acción en silencio con una sola ficha que cuenta como call.'],
      options: [
        ['a', 'One 25 facing a bet of 10', 'Una de 25 ante una apuesta de 10'],
        ['b', 'One 5 facing only the big blind of 2', 'Una de 5 ante la ciega grande de 2, sin subidas'],
        ['c', 'One 25 when nobody has bet', 'Una de 25 cuando nadie ha apostado'],
      ],
      answer: ['a', 'b'],
      explain: ['One silent chip facing any bet, including the big blind, is a call. With no bet yet on the round, it is a bet of the chip’s value.', 'Una ficha en silencio ante cualquier apuesta, incluida la ciega grande, es un call. Sin apuestas en la ronda, es una apuesta por el valor de la ficha.'],
      wrong: {
        c: ['With no bet to call, a single silent chip is a bet of its full value, 25.', 'Sin apuesta que igualar, una sola ficha en silencio es una apuesta por su valor completo, 25.'],
      },
    },
    7: {
      type: 'choice',
      prompt: ['You face a bet of 10 and want to raise to 30 using one 100 chip. What should you do?', 'Enfrentas una apuesta de 10 y quieres subir a 30 con una ficha de 100. ¿Qué debes hacer?'],
      options: [['a', 'Say “raise to 30,” then the chip', 'Decir “subo a 30” y luego la ficha'], ['b', 'Put the chip out, then say it', 'Poner la ficha y luego decirlo'], ['c', 'Put the chip out silently', 'Poner la ficha en silencio']],
      answer: 'a',
      explain: ['Say “raise to” and the total before your chips touch the table, so the dealer never has to guess.', 'Di “subo a” y el total antes de que tus fichas toquen la mesa, para que el crupier nunca tenga que adivinar.'],
      wrong: {
        b: ['Once a single chip is out silently, it is already a call. Speak first.', 'Una vez que la ficha está fuera en silencio, ya es un call. Habla primero.'],
        c: ['A silent single chip facing a bet is only a call of 10.', 'Una sola ficha en silencio ante una apuesta es solo un call de 10.'],
      },
    },
    8: {
      type: 'scenario',
      scenario: { toCall: 5, note: ['You face a bet of 5. You silently put out a single 25 chip.', 'Enfrentas una apuesta de 5. Pones en silencio una sola ficha de 25.'] },
      prompt: ['How much change does the dealer give back?', '¿Cuánto cambio te devuelve el crupier?'],
      options: [['a', '20', '20'], ['b', '0', '0'], ['c', '5', '5']],
      answer: 'a',
      explain: ['In most live rooms one silent chip is a call. You owe 5, so the dealer returns 25 minus 5, which is 20.', 'En la mayoría de las salas en vivo una ficha en silencio es un call. Debes 5, así que el crupier devuelve 25 menos 5, es decir, 20.'],
      wrong: {
        b: ['Giving no change would make it a raise to 25, but a silent single chip only calls.', 'No dar cambio la convertiría en una subida a 25, pero una sola ficha en silencio solo iguala.'],
        c: ['5 is the bet you called. The change is what is left of the 25 chip: 20.', '5 es la apuesta que igualaste. El cambio es lo que sobra de la ficha de 25: 20.'],
      },
    },
  },

  'bet-in-one-motion': {
    0: {
      type: 'scenario',
      scenario: { toCall: 10, note: ['Your opponent bets 10. Without speaking, you push 10 forward, then reach back to your stack for 20 more.', 'Tu rival apuesta 10. Sin hablar, empujas 10 hacia adelante y luego vuelves a tu stack por 20 más.'] },
      prompt: ['How is your action likely to be ruled?', '¿Cómo es probable que se declare tu acción?'],
      options: [['a', 'A call of 10', 'Un call de 10'], ['b', 'A raise to 30', 'Una subida a 30']],
      answer: 'a',
      explain: ['Reaching back for more without announcing first can make an intended raise count only as a call. Say the amount before you move chips.', 'Volver por más fichas sin anunciar primero puede hacer que una subida que querías hacer cuente solo como call. Di la cantidad antes de mover fichas.'],
      wrong: {
        b: ['A raise must be announced first or made in one motion. Two trips without speaking is not a raise.', 'Una subida se debe anunciar primero o hacer en un solo movimiento. Dos viajes sin hablar no son una subida.'],
      },
    },
    1: {
      type: 'choice',
      prompt: ['A player says “I see your 50 and raise you 100” while pushing chips in two trips. How does a real dealer rule it?', 'Un jugador dice “veo tus 50 y subo 100” mientras empuja fichas en dos viajes. ¿Cómo lo declara un crupier real?'],
      options: [['a', 'A call of 50', 'Un call de 50'], ['b', 'A raise of 100 more', 'Una subida de 100 más'], ['c', 'A raise to 100', 'Una subida a 100']],
      answer: 'a',
      explain: ['In a real cardroom the dealer stops the second trip and rules a call. The movie line does not work.', 'En una sala de póker real el crupier detiene el segundo viaje y lo declara call. La frase de película no funciona.'],
    },
    2: {
      type: 'choice',
      prompt: ['Why must a raise be announced first or made in one motion?', '¿Por qué una subida se debe anunciar primero o hacer en un solo movimiento?'],
      options: [['a', 'So nobody can fish for reactions', 'Para que nadie pesque reacciones'], ['b', 'So the dealer counts faster', 'Para que el crupier cuente más rápido'], ['c', 'Because big chips are heavy', 'Porque las fichas grandes pesan']],
      answer: 'a',
      explain: ['If you could push some chips, watch your opponent react and then add more, you could fish for information. The rule keeps the game fair.', 'Si pudieras empujar algunas fichas, ver la reacción del rival y luego agregar más, podrías pescar información. La regla mantiene el juego justo.'],
    },
    3: {
      type: 'truefalse',
      prompt: ['Saying “I call your 10 and raise 20” makes a legal raise to 30.', 'Decir “igualo tus 10 y subo 20” es una subida legal a 30.'],
      options: TF,
      answer: 'f',
      explain: ['Once you say “call,” that is your action, so the movie line is ruled a call.', 'Una vez que dices “igualo”, esa es tu acción, así que la frase de película se declara call.'],
    },
    4: {
      type: 'order',
      prompt: ['Put the safest way to raise to 30 in order.', 'Ordena la forma más segura de subir a 30.'],
      options: [['a', 'Count out the chips', 'Contar las fichas'], ['b', 'Wait for your turn', 'Esperar tu turno'], ['c', 'Say “raise to 30”', 'Decir “subo a 30”']],
      answer: ['b', 'c', 'a'],
      explain: ['Say “raise to 30” first when it is your turn. After that you may take a few trips to count out the chips.', 'Di primero “subo a 30” cuando sea tu turno. Después puedes hacer varios viajes para contar las fichas.'],
    },
    5: {
      type: 'multi',
      prompt: ['Tap every clean way to bet 40.', 'Toca cada forma limpia de apostar 40.'],
      options: [
        ['a', 'Say “bet 40,” then count chips', 'Decir “apuesto 40” y luego contar fichas'],
        ['b', 'Push all 40 out in one motion', 'Empujar las 40 en un solo movimiento'],
        ['c', 'Drop chips a few at a time', 'Soltar fichas de a pocas'],
        ['d', 'Say “call,” then add more', 'Decir “igualo” y luego agregar más'],
      ],
      answer: ['a', 'b'],
      explain: ['Speak first, or pick up the whole amount and move it forward in one motion. Speaking first prevents most chip-handling mistakes.', 'Habla primero, o toma la cantidad completa y muévela hacia adelante en un solo movimiento. Hablar primero evita la mayoría de los errores al manejar fichas.'],
      wrong: {
        c: ['Dropping a few chips at a time along the way can be ruled a string bet.', 'Soltar unas pocas fichas a la vez por el camino puede declararse string bet.'],
        d: ['Never say “call” if you mean to raise. The word “call” is your action.', 'Nunca digas “igualo” si quieres subir. La palabra “igualo” es tu acción.'],
      },
    },
    6: {
      type: 'scenario',
      scenario: { toCall: 10, note: ['Your opponent bets 10. You want your raise to total 35.', 'Tu rival apuesta 10. Quieres que tu subida sume 35 en total.'] },
      prompt: ['What should you say?', '¿Qué debes decir?'],
      options: [['a', '“Raise to 35”', '“Subo a 35”'], ['b', '“Raise 25 more”', '“Subo 25 más”'], ['c', '“Call 10 and raise 25”', '“Igualo 10 y subo 25”']],
      answer: 'a',
      explain: ['Say the total, “raise to 35,” not the extra amount, so nobody wonders what you meant.', 'Di el total, “subo a 35”, no la cantidad extra, para que nadie dude de lo que quisiste decir.'],
      wrong: {
        b: ['Saying the extra amount invites confusion. Say the total instead.', 'Decir la cantidad extra invita a confusiones. Di el total.'],
        c: ['Once you say “call,” the call is your action.', 'Una vez que dices “igualo”, el call es tu acción.'],
      },
    },
    7: {
      type: 'truefalse',
      prompt: ['To bet 12, you can say “bet twelve” once and then count out the chips.', 'Para apostar 12, puedes decir “apuesto doce” una vez y luego contar las fichas.'],
      options: TF,
      answer: 't',
      explain: ['Saying the amount first communicates the whole bet before your hands move, so counting afterward is fine.', 'Decir la cantidad primero comunica la apuesta completa antes de que se muevan tus manos, así que contar después está bien.'],
    },
  },

  'say-what-you-mean': {
    0: {
      type: 'scenario',
      scenario: { note: ['Two players still have to act before you. You already know you want to raise to 20.', 'Todavía faltan dos jugadores por actuar antes que tú. Ya sabes que quieres subir a 20.'] },
      prompt: ['What is your play?', '¿Cuál es tu jugada?'],
      options: [['a', 'Wait, then say “raise to 20”', 'Esperar y luego decir “subo a 20”'], ['b', 'Say “raise” now to save time', 'Decir “subo” ya para ahorrar tiempo'], ['c', 'Slide chips out early', 'Adelantar las fichas']],
      answer: 'a',
      explain: ['Your words can commit you, so wait for your turn and then say one clear action with its amount.', 'Tus palabras te pueden comprometer, así que espera tu turno y luego di una acción clara con su cantidad.'],
    },
    1: {
      type: 'scenario',
      scenario: { note: ['It is your turn on the river. You say “call,” and a second later you realize you misread the board.', 'Es tu turno en el river. Dices “igualo” y un segundo después te das cuenta de que leíste mal el board.'] },
      prompt: ['Can you take it back?', '¿Puedes retractarte?'],
      options: [['a', 'No, the call is locked in', 'No, el call queda fijo'], ['b', 'Yes, if you speak up quickly', 'Sí, si hablas rápido']],
      answer: 'a',
      explain: ['When it is your turn, what you say is your action. A clear spoken action is locked in, even if you misread the board.', 'Cuando es tu turno, lo que dices es tu acción. Una acción hablada clara queda fija, aunque hayas leído mal el board.'],
      wrong: {
        b: ['There is no grace period. A clear spoken action in turn is binding.', 'No hay periodo de gracia. Una acción hablada clara en tu turno es vinculante.'],
      },
    },
    2: {
      type: 'truefalse',
      prompt: ['Saying “all in” as a joke while the action is on you is harmless, because the dealer knows you were kidding.', 'No pasa nada si dices “all-in” en broma durante tu turno porque el crupier sabe que no hablas en serio.'],
      options: TF,
      answer: 'f',
      explain: ['Dealers and floor staff take what you say in turn literally. Never joke with action words while the action is on you.', 'Los crupieres y el floor toman al pie de la letra lo que dices en tu turno. Cuando sea tu turno, evita las bromas que puedan interpretarse como una jugada.'],
    },
    3: {
      type: 'scenario',
      scenario: { toCall: 10, note: ['On the flop your opponent makes the first bet, 10. You say only “raise,” with no number.', 'En el flop tu rival hace la primera apuesta, de 10. Dices solo “subo”, sin número.'] },
      prompt: ['What is the smallest total you must raise to?', '¿Cuál es el total mínimo al que debes subir?'],
      options: [['a', '20', '20'], ['b', '11', '11'], ['c', '15', '15']],
      answer: 'a',
      explain: ['Saying “raise” without a number means at least the minimum legal raise: the 10 bet plus an increase of at least 10, a total of 20.', 'Decir “subo” sin número significa al menos la subida mínima legal: la apuesta de 10 más un aumento de al menos 10, un total de 20.'],
      wrong: {
        b: ['A raise must add at least as much as the last bet, 10, so the total is at least 20.', 'Una subida debe agregar al menos lo mismo que la última apuesta, 10, así que el total es al menos 20.'],
        c: ['Adding 5 is less than the 10 bet. The smallest legal raise adds 10, to 20.', 'Agregar 5 es menos que la apuesta de 10. La subida legal mínima agrega 10, hasta 20.'],
      },
    },
    4: {
      type: 'choice',
      prompt: ['In a room that uses a forward-motion rule, which chips are committed?', 'En una sala con regla de movimiento hacia adelante, ¿qué fichas quedan comprometidas?'],
      options: [['a', 'Chips you push toward the pot', 'Las que empujas hacia el bote'], ['b', 'Only chips past a printed line', 'Solo las que pasan una línea impresa'], ['c', 'Only chips the dealer touches', 'Solo las que toca el crupier']],
      answer: 'a',
      explain: ['Under forward motion, chips you deliberately push toward the pot are committed, line or no line.', 'Con la regla de movimiento hacia adelante, las fichas que empujas a propósito hacia el bote quedan comprometidas, haya línea o no.'],
      wrong: {
        b: ['That describes a betting-line room. Forward motion commits chips with or without a line.', 'Eso describe una sala con línea de apuestas. El movimiento hacia adelante compromete fichas con o sin línea.'],
      },
    },
    5: {
      type: 'multi',
      prompt: ['Tap every habit that protects you under both the betting-line and forward-motion rules.', 'Toca cada hábito que te protege tanto con la línea de apuestas como con el movimiento hacia adelante.'],
      options: [
        ['a', 'Keep chips behind your cards', 'Fichas detrás de tus cartas'],
        ['b', 'Move chips only when decided', 'Mover fichas solo al decidir'],
        ['c', 'Ask the dealer which rule applies', 'Preguntar al crupier qué regla aplica'],
        ['d', 'Slide chips forward while thinking', 'Deslizar fichas mientras piensas'],
      ],
      answer: ['a', 'b', 'c'],
      explain: ['Keep your hands and chips well behind your cards while you think, move them only once your decision is final, and ask if unsure.', 'Mantén las manos y las fichas bien detrás de tus cartas mientras piensas, muévelas solo cuando tu decisión sea definitiva y pregunta si no estás seguro.'],
      wrong: {
        d: ['Sliding chips forward while you think can commit them under either rule.', 'Deslizar fichas mientras piensas puede comprometerlas con cualquiera de las dos reglas.'],
      },
    },
    6: {
      type: 'scenario',
      scenario: { toCall: 20, note: ['In turn you clearly say “call,” facing a bet of 20, then push out 50 in chips.', 'En tu turno dices con claridad “igualo” ante una apuesta de 20 y después empujas 50 en fichas.'] },
      prompt: ['Which action normally counts?', '¿Qué acción cuenta normalmente?'],
      options: [['a', 'A call of 20', 'Un call de 20'], ['b', 'A raise to 50', 'Una subida a 50']],
      answer: 'a',
      explain: ['You said “call” in turn before moving chips. That commits you to 20.', 'En tu turno dijiste “igualo” antes de mover las fichas. Eso te compromete a pagar 20.'],
    },
    7: {
      type: 'choice',
      prompt: ['The action reaches you and you are not sure how big the bet is. What should you do first?', 'La acción llega a ti y no estás seguro de cuánto es la apuesta. ¿Qué debes hacer primero?'],
      options: [['a', 'Ask the amount', 'Preguntar la cantidad'], ['b', 'Say “call” and check later', 'Decir “igualo” y revisar después'], ['c', 'Push some chips forward', 'Empujar algunas fichas']],
      answer: 'a',
      explain: ['Your words can bind you, so ask the amount before you say “call.”', 'Tus palabras te pueden obligar, así que pregunta la cantidad antes de decir “igualo”.'],
      wrong: {
        b: ['Once you say “call,” you are bound to it, even if the bet is bigger than you thought.', 'Una vez que dices “igualo”, quedas obligado, aunque la apuesta sea más grande de lo que creías.'],
        c: ['Pushing chips forward can commit them. Find out the amount first.', 'Empujar fichas puede comprometerlas. Averigua primero la cantidad.'],
      },
    },
  },

  'protect-your-cards': {
    0: {
      type: 'choice',
      prompt: ['You are in a hand at a live table. Where should your cards be while you wait?', 'Estás en una mano en una mesa en vivo. ¿Dónde deben estar tus cartas mientras esperas?'],
      options: [['a', 'In front of your seat, in view', 'Frente a tu asiento, a la vista'], ['b', 'In your lap', 'En tu regazo'], ['c', 'Near the middle of the table', 'Cerca del centro de la mesa']],
      answer: 'a',
      explain: ['Keep your cards in front of your seat and visible to the dealer, and wait your turn so the players ahead can decide first.', 'Mantén tus cartas frente a tu asiento y a la vista del crupier, y espera tu turno para que los jugadores que actúan antes decidan primero.'],
      wrong: {
        b: ['Cards held out of sight cause problems for the dealer. Keep them in front of you on the table.', 'Las cartas fuera de la vista causan problemas al crupier. Mantenlas frente a ti sobre la mesa.'],
        c: ['Cards near the middle can get mixed with the muck. Keep them in front of your own seat.', 'Las cartas cerca del centro se pueden mezclar con el muck. Mantenlas frente a tu propio asiento.'],
      },
    },
    1: {
      type: 'choice',
      prompt: ['The first player is still thinking and you fold early, out of turn. Why does that hurt the game?', 'El primer jugador todavía está pensando y te retiras antes de tiempo, fuera de turno. ¿Por qué perjudica al juego?'],
      options: [['a', 'It gives free information', 'Da información gratis'], ['b', 'It only saves time', 'Solo ahorra tiempo'], ['c', 'It is fine if you’d fold anyway', 'Está bien si ibas a retirarte']],
      answer: 'a',
      explain: ['Acting out of turn gives free information to the players who still have to decide, and it disrupts the game.', 'Actuar fuera de turno da información gratis a los jugadores que todavía tienen que decidir, y entorpece el juego.'],
    },
    2: {
      type: 'scenario',
      scenario: { note: ['Out of turn you say “raise to 15.” The player you skipped then just calls.', 'Fuera de turno dices “subo a 15”. El jugador al que te saltaste luego solo iguala.'] },
      prompt: ['Does your raise stand?', '¿Se mantiene tu subida?'],
      options: [['a', 'Yes, it is binding', 'Sí, es vinculante'], ['b', 'No, you may choose again', 'No, puedes volver a elegir']],
      answer: 'a',
      explain: ['If the skipped players do not change the action by checking, calling or folding, your out-of-turn action stands. Only a bet or raise frees you to choose again.', 'Si los jugadores saltados no cambian la acción porque pasan, igualan o se retiran, tu acción fuera de turno se mantiene. Solo una apuesta o subida te deja libre para volver a elegir.'],
      wrong: {
        b: ['A call does not change the action, so your raise to 15 stands.', 'Un call no cambia la acción, así que tu subida a 15 se mantiene.'],
      },
    },
    3: {
      type: 'multi',
      prompt: ['Tap each out-of-turn action that usually stands.', 'Toca cada acción fuera de turno que normalmente se mantiene.'],
      options: [
        ['a', 'A fold, in any case', 'Un fold, en cualquier caso'],
        ['b', 'A call; nobody before you changes it', 'Un call; nadie antes cambia la acción'],
        ['c', 'A bet, after the skipped player raises', 'Una apuesta, tras subir el jugador saltado'],
      ],
      answer: ['a', 'b'],
      explain: ['An out-of-turn fold is final, and a check, call or bet usually stands if the action before you does not change.', 'Un fold fuera de turno es definitivo, y un check, call o apuesta normalmente se mantiene si la acción antes de ti no cambia.'],
      wrong: {
        c: ['When a skipped player bets or raises, the action changed, so you are free to choose again.', 'Cuando un jugador saltado apuesta o sube, la acción cambió, así que quedas libre para volver a elegir.'],
      },
    },
    4: {
      type: 'truefalse',
      prompt: ['Your unprotected hand is lost in the muck. You get back bets that opponents have already called.', 'Tu mano desprotegida se pierde en el muck. Recuperas las apuestas que tus rivales ya igualaron.'],
      options: TF,
      answer: 'f',
      explain: ['Called bets stay in the pot. Only the uncalled part comes back.', 'Las apuestas igualadas quedan en el bote. Solo recuperas la parte que nadie igualó.'],
    },
    5: {
      type: 'choice',
      prompt: ['You call a raise and stay in the hand. What should you do with your cards?', 'Igualas una subida y sigues en la mano. ¿Qué debes hacer con tus cartas?'],
      options: [['a', 'Put a chip or protector on them', 'Poner una ficha o protector encima'], ['b', 'Slide them toward the middle', 'Deslizarlas hacia el centro'], ['c', 'Hold them up to look again', 'Levantarlas para volver a mirar']],
      answer: 'a',
      explain: ['Rest a chip or a small card protector on top of your cards every time you stay in a pot. It takes one second.', 'Pon una ficha o un pequeño protector sobre tus cartas cada vez que sigas en un bote. Toma un segundo.'],
      wrong: {
        b: ['Loose cards near the middle can be swept into the muck and ruled dead.', 'Las cartas sueltas cerca del centro pueden ser barridas al muck y declararse muertas.'],
      },
    },
    6: {
      type: 'scenario',
      scenario: { note: ['At showdown your opponent says “I have a straight,” but has not turned any cards over.', 'En el showdown tu rival dice “tengo escalera”, pero no ha volteado ninguna carta.'] },
      prompt: ['What do you do with your cards?', '¿Qué haces con tus cartas?'],
      options: [['a', 'Hold them until a hand is shown', 'Guardarlas hasta que se muestre una mano'], ['b', 'Muck, since they said it', 'Tirarlas, ya que lo dijo']],
      answer: 'a',
      explain: ['Do not let go of your cards until the pot is awarded to a better hand that has actually been shown. Mucked cards that cannot be identified are dead.', 'No sueltes tus cartas hasta que el bote se entregue a una mano mejor que de verdad se haya mostrado. Las cartas en el muck que no se pueden identificar están muertas.'],
      wrong: {
        b: ['Words do not win pots. If your cards are lost in the muck and cannot be identified, the dealer cannot award you the pot.', 'Las palabras no ganan botes. Si tus cartas se pierden en el muck y no se pueden identificar, no puedes reclamar el bote.'],
      },
    },
    7: {
      type: 'order',
      prompt: ['The player ahead of you is still counting chips. Put your steps in order.', 'El jugador que actúa antes que tú todavía cuenta fichas. Ordena tus pasos.'],
      options: [['a', 'Say your action', 'Decir tu acción'], ['b', 'Keep cards in front of you and wait', 'Mantener tus cartas frente a ti y esperar'], ['c', 'They finish their decision', 'El otro termina su decisión']],
      answer: ['b', 'c', 'a'],
      explain: ['Keep your cards in front of you, wait for the player on your right to finish, then act.', 'Mantén tus cartas frente a ti, espera a que el jugador a tu derecha termine y luego actúa.'],
    },
  },

  'show-for-the-pot': {
    0: {
      type: 'scenario',
      scenario: { heroCards: ['8h', '9c'], board: ['5s', '6d', '7c', '8d', 'Ks'] },
      prompt: ['The river betting is over and you want this pot. What do you do with your cards?', 'Terminaron las apuestas del river y quieres este bote. ¿Qué haces con tus cartas?'],
      options: [['a', 'Turn both face up on the table', 'Poner las dos boca arriba en la mesa'], ['b', 'Show just the nine', 'Mostrar solo el nueve'], ['c', 'Say “straight” and keep them down', 'Decir “escalera” y dejarlas boca abajo']],
      answer: 'a',
      explain: ['To claim a pot at showdown, table both cards face up. The dealer then reads your best five: here the five-through-nine straight.', 'Para reclamar un bote en el showdown, pon las dos cartas boca arriba. El crupier lee tu mejor mano de cinco: aquí la escalera del cinco al nueve.'],
      wrong: {
        b: ['Showing only one card cannot win a pot. Table both.', 'Mostrar solo una carta no puede ganar un bote. Muestra las dos.'],
        c: ['Words do not win pots. The dealer can read only cards that are face up.', 'Las palabras no ganan botes. El crupier solo puede leer cartas boca arriba.'],
      },
    },
    2: {
      type: 'scenario',
      scenario: { note: ['On the river you bet 40 and your opponent calls.', 'En el river apuestas 40 y tu rival iguala.'] },
      prompt: ['Who shows their cards first?', '¿Quién muestra sus cartas primero?'],
      options: [['a', 'You', 'Tú'], ['b', 'Your opponent', 'Tu rival']],
      answer: 'a',
      explain: ['After a river bet or raise, the last player to bet or raise shows first. The caller may then show a better hand or fold without showing.', 'Después de una apuesta o subida en el river, el último que apostó o subió muestra primero. Quien igualó puede mostrar una mano mejor o retirarse sin mostrar.'],
    },
    3: {
      type: 'scenario',
      scenario: { position: ['Button', 'Botón'], note: ['Heads-up against the big blind. Both of you check the river.', 'Mano a mano contra la ciega grande. Los dos pasan en el river.'] },
      prompt: ['Who shows first?', '¿Quién muestra primero?'],
      options: [['a', 'The big blind', 'La ciega grande'], ['b', 'You, on the button', 'Tú, en el botón']],
      answer: 'a',
      explain: ['When the river is checked through, the first player still in clockwise from the button shows first, the same order as betting after the flop.', 'Cuando todos pasan en el river, muestra primero el primer jugador que sigue en la mano en el sentido de las agujas del reloj desde el botón, el mismo orden que las apuestas después del flop.'],
      wrong: {
        b: ['Showing order starts clockwise from the button, so the button is last here.', 'El orden para mostrar empieza en el sentido de las agujas del reloj desde el botón, así que el botón es el último aquí.'],
      },
    },
    4: {
      type: 'scenario',
      scenario: { heroCards: ['9h', '8h'], board: ['7c', '6d', '5s', 'Kc', '2d'], note: ['You table both cards and announce “just king high.”', 'Pones tus dos cartas en la mesa y anuncias “solo carta alta rey”.'] },
      prompt: ['What does the dealer read?', '¿Qué lee el crupier?'],
      options: [['a', 'A straight', 'Una escalera'], ['b', 'King high, as you said', 'Carta alta rey, como dijiste'], ['c', 'Nothing; you misnamed it', 'Nada; la nombraste mal']],
      answer: 'a',
      explain: ['Once both cards are tabled, cards speak: the dealer reads your real best hand, the 9-8-7-6-5 straight.', 'Una vez que las dos cartas están en la mesa, las cartas hablan: el crupier lee tu verdadera mejor mano, la escalera 9-8-7-6-5.'],
      wrong: {
        b: ['What you say does not change the hand. The dealer reads the real best five cards.', 'Lo que dices no cambia la mano. El crupier lee las verdaderas mejores cinco cartas.'],
        c: ['Naming a hand wrong does not kill it once both cards are face up.', 'Nombrar mal una mano no la anula una vez que las dos cartas están boca arriba.'],
      },
    },
    5: {
      type: 'multi',
      prompt: ['Tap every true showdown rule.', 'Toca cada regla de showdown verdadera.'],
      options: [
        ['a', 'River bet and call: bettor shows first', 'River con apuesta y call: muestra quien apostó'],
        ['b', 'Checked river: button shows first', 'River pasado: muestra primero el botón'],
        ['c', 'Best tabled hand wins', 'Gana la mejor mano mostrada'],
      ],
      answer: ['a', 'c'],
      explain: ['The last bettor or raiser shows first, and cards speak: the best tabled hand wins whatever anyone says.', 'El último que apostó o subió muestra primero, y las cartas hablan: gana la mejor mano mostrada, diga lo que diga cualquiera.'],
      wrong: {
        b: ['When the river is checked through, the first remaining player clockwise from the button shows first.', 'Cuando todos pasan en el river, muestra primero el primer jugador que queda en el sentido de las agujas del reloj desde el botón.'],
      },
    },
    6: {
      type: 'truefalse',
      prompt: ['In a tournament, once a player is all in and no more betting is possible, every hand still in is turned face up before the rest of the board is dealt.', 'En un torneo, una vez que un jugador está all-in y no puede haber más apuestas, todas las manos que siguen se voltean antes de repartir el resto del board.'],
      options: TF,
      answer: 't',
      explain: ['That is the standard tournament rule once no more betting is possible.', 'Esa es la regla estándar de torneo cuando ya no puede haber más apuestas.'],
    },
    7: {
      type: 'scenario',
      scenario: { note: ['You win a pot without a showdown. You quietly show your cards to the friend beside you. Another player asks to see them too.', 'Ganas un bote sin showdown. Le muestras discretamente tus cartas al amigo que está a tu lado. Otro jugador pide verlas también.'] },
      prompt: ['What does “show one, show all” mean here?', '¿Qué significa aquí “show one, show all”?'],
      options: [['a', 'Any player may now see them', 'Cualquier jugador puede verlas ahora'], ['b', 'Only your friend may see them', 'Solo tu amigo puede verlas'], ['c', 'Only players still in the hand', 'Solo los jugadores que siguen en la mano']],
      answer: 'a',
      explain: ['Once you show your cards to one player, any player at the table can ask to see them. Keep your cards private or show the whole table.', 'En cuanto muestras tus cartas a un jugador, cualquier jugador de la mesa puede pedir verlas. Mantén tus cartas en privado o muéstralas a toda la mesa.'],
      wrong: {
        b: ['A private peek gives one player information the others do not have, so the rule opens it to everyone.', 'Mostrarlas en privado le da a un jugador información que los demás no tienen, así que la regla la abre a todos.'],
        c: ['The hand is over. The rule covers every player at the table.', 'La mano ya terminó. La regla cubre a todos los jugadores de la mesa.'],
      },
    },
    8: {
      type: 'multi',
      prompt: ['Tap every action that breaks these house rules.', 'Toca cada acción que rompe estas reglas de la casa.'],
      options: [
        ['a', 'Hiding 100s behind stacks of 1s', 'Esconder fichas de 100 tras columnas de 1'],
        ['b', 'Flashing your cards to one friend', 'Enseñar tus cartas solo a un amigo'],
        ['c', 'Keeping big chips on top of your stack', 'Fichas grandes encima de tu stack'],
      ],
      answer: ['a', 'b'],
      explain: ['Keep your highest-value chips clearly visible, and keep your cards private or show the whole table.', 'Mantén bien visibles tus fichas de mayor valor, y guarda tus cartas en privado o muéstralas a toda la mesa.'],
      wrong: {
        c: ['Keep your highest-value chips on top of or in front of your stack so everyone can see them.', 'La regla pide que las fichas de mayor valor estén encima o delante de tu stack.'],
      },
    },
    9: {
      type: 'scenario',
      scenario: { heroCards: ['Tc', '9c'], villainCards: ['Kd', '8d'], board: ['8h', '7s', '6d', 'Kh', '2c'], note: ['Your opponent bet the river and you called. They show two pair.', 'Tu rival apostó en el river y tú igualaste. Muestra doble par.'] },
      prompt: ['You hold a straight. What do you do?', 'Tienes escalera. ¿Qué haces?'],
      options: [['a', 'Turn it over right away', 'Voltearla de inmediato'], ['b', 'Wait to build drama', 'Esperar para crear drama'], ['c', 'Show one card first', 'Mostrar primero una carta']],
      answer: 'a',
      explain: ['When you know your hand is strong at showdown, turn it over promptly, and show both cards.', 'Cuando sabes que tu mano es fuerte en el showdown, voltéala sin demora, y muestra las dos cartas.'],
      wrong: {
        b: ['Stalling with a hand you know is best delays the game. Turn it over promptly.', 'Tardar con una mano que sabes que es la mejor retrasa el juego. Voltéala sin demora.'],
        c: ['Showing only one card cannot win a pot. Table both cards.', 'Mostrar solo una carta no puede ganar un bote. Pon las dos cartas en la mesa.'],
      },
    },
    10: {
      type: 'truefalse',
      prompt: ['If you table both cards but call your straight “a pair,” the dealer still awards the pot to your straight when it is best.', 'Si pones tus dos cartas en la mesa pero llamas “un par” a tu escalera, el crupier igual le entrega el bote a tu escalera si es la mejor.'],
      options: TF,
      answer: 't',
      explain: ['Cards speak. With both cards tabled properly, the cards determine the winner, not what you say.', 'Las cartas hablan. Con las dos cartas bien puestas en la mesa, las cartas deciden quién gana, no lo que dices.'],
    },
  },

  'let-each-player-decide': {
    0: {
      type: 'scenario',
      scenario: { note: ['You folded this hand. Your friend is still in it and leans over to ask what you would do.', 'Te retiraste en esta mano. Tu amigo sigue en ella y se inclina para preguntarte qué harías.'] },
      prompt: ['What is your play?', '¿Cuál es tu jugada?'],
      options: [['a', 'Say nothing until the hand ends', 'No decir nada hasta que termine la mano'], ['b', 'Whisper quick advice', 'Darle un consejo en voz baja'], ['c', 'Tell them what you folded', 'Decirle con qué te retiraste']],
      answer: 'a',
      explain: ['During a hand, keep advice and information about folded cards to yourself. The other players still have decisions to make.', 'Durante una mano, guárdate los consejos y la información sobre las cartas que retiraste. Los demás jugadores todavía tienen decisiones que tomar.'],
      wrong: {
        b: ['Even a whisper is help from outside the hand. Each player decides alone.', 'Incluso un susurro es ayuda de fuera de la mano. Cada jugador decide solo.'],
        c: ['Information about folded cards changes the decisions of the players still in.', 'La información sobre cartas retiradas cambia las decisiones de los que siguen en la mano.'],
      },
    },
    1: {
      type: 'scenario',
      scenario: { board: ['9h', '9d', '2s'], note: ['You folded A♠ 9♣ before the flop. Two players are still in a big pot.', 'Te retiraste con A♠ 9♣ antes del flop. Dos jugadores siguen en un bote grande.'] },
      prompt: ['What can you say about this flop while they play?', '¿Qué puedes decir sobre este flop mientras ellos juegan?'],
      options: [['a', 'Nothing until the hand is over', 'Nada hasta que termine la mano'], ['b', '“Ugh, I folded a nine!”', '“¡Uf, tiré un nueve!”'], ['c', 'Only that you folded an ace', 'Solo que tiraste un as']],
      answer: 'a',
      explain: ['Any word about your folded cards changes what the two players believe about the cards still unseen. Stay silent until the pot is pushed.', 'Cualquier palabra sobre tus cartas retiradas cambia lo que los dos jugadores creen sobre las cartas que aún no se ven. Quédate en silencio hasta que se entregue el bote.'],
      wrong: {
        b: ['Now both players know one of the two unseen nines is out of play, which changes their decisions.', 'Ahora los dos jugadores saben que uno de los dos nueves que no se ven está fuera de juego, y eso cambia sus decisiones.'],
        c: ['Any folded card is information. Even naming the ace tells them it is out of play.', 'Cualquier carta retirada es información. Incluso nombrar el as les dice que está fuera de juego.'],
      },
    },
    2: {
      type: 'scenario',
      scenario: { heroCards: ['As', '9c'], board: ['9h', '9d', '2s'], note: ['You folded before the flop. Two players are still in a big pot. You say, “Ugh, I folded a nine!”', 'Te retiraste antes del flop. Dos jugadores siguen en un bote grande. Dices: “¡Uf, tiré un nueve!”.'] },
      prompt: ['Why is that comment a problem?', '¿Por qué ese comentario es un problema?'],
      options: [['a', 'They learn a nine is out of play', 'Saben que un nueve está fuera'], ['b', 'It is fine once you fold', 'Está bien una vez que te retiras']],
      answer: 'a',
      explain: ['Both players now know one of the two unseen nines is gone, which changes their decisions. Each player must decide with no help from anyone.', 'Los dos jugadores ahora saben que uno de los dos nueves no vistos ya no está, y eso cambia sus decisiones. Cada jugador debe decidir sin ayuda de nadie.'],
      wrong: {
        b: ['Folding takes you out of the hand, not out of the rule. One player to a hand still applies.', 'Retirarte te saca de la mano, no de la regla. Una mano, un jugador sigue aplicando.'],
      },
    },
    3: {
      type: 'multi',
      prompt: ['Tap every action that breaks “one player to a hand.”', 'Toca cada acción que rompe la regla “una mano, un jugador”.'],
      options: [
        ['a', 'Groaning at a card that hit your fold', 'Quejarte de una carta que te habría servido'],
        ['b', 'Advising a friend mid-hand', 'Aconsejar a un amigo en plena mano'],
        ['c', 'Staying quiet until the hand ends', 'Callar hasta que termine la mano'],
        ['d', 'Pointing at the board after folding', 'Señalar el board tras retirarte'],
      ],
      answer: ['a', 'b', 'd'],
      explain: ['Never mention folded cards, react to the board, or give or ask for advice while a hand is being played.', 'Nunca menciones cartas retiradas, reacciones al board ni des o pidas consejos mientras se juega una mano.'],
      wrong: {
        c: ['Staying quiet is exactly what the rule asks for.', 'Callar es justo lo que pide la regla.'],
      },
    },
    4: {
      type: 'truefalse',
      prompt: ['Once the players are all in, it is fine to tell the table what you folded.', 'Una vez que los jugadores están all-in, está bien contarle a la mesa con qué te retiraste.'],
      options: TF,
      answer: 'f',
      explain: ['Even if the remaining players are all in and their cards are face up, keep your folded cards private until the hand ends.', 'Aunque los demás estén all-in y sus cartas estén boca arriba, no reveles tus cartas descartadas hasta que termine la mano.'],
    },
    5: {
      type: 'choice',
      prompt: ['In some cash games, house rules may allow chat about the hand. Who may chat?', 'En algunas partidas de cash, las reglas de la casa pueden permitir hablar de la mano. ¿Quién puede hablar?'],
      options: [['a', 'The two players left in the pot', 'Los dos jugadores que quedan en el bote'], ['b', 'Players who folded', 'Los jugadores que se retiraron'], ['c', 'Anyone watching', 'Cualquiera que esté mirando']],
      answer: 'a',
      explain: ['Only the two players left in a pot may sometimes chat, and house rules vary. Folded players and spectators stay silent until the pot is awarded.', 'Solo los dos jugadores que quedan en un bote pueden a veces conversar, y las reglas de la casa varían. Los retirados y los espectadores guardan silencio hasta que se entrega el bote.'],
      wrong: {
        b: ['Folded players always stay silent until the pot has been awarded.', 'Los jugadores retirados siempre guardan silencio hasta que se entrega el bote.'],
        c: ['Anyone watching should stay silent until the pot has been awarded.', 'Cualquiera que esté mirando debe guardar silencio hasta que se entrega el bote.'],
      },
    },
    6: {
      type: 'multi',
      prompt: ['Tap everyone who must stay silent about the hand until the pot is pushed.', 'Toca a todos los que deben guardar silencio sobre la mano hasta que se entregue el bote.'],
      options: [
        ['a', 'A player who folded', 'Un jugador que se retiró'],
        ['b', 'A railbird watching', 'Un railbird que mira'],
        ['c', 'Last two players, chat allowed', 'Los dos últimos, con charla permitida'],
      ],
      answer: ['a', 'b'],
      explain: ['Folded players and spectators, often called railbirds, stay silent and never advise a seated player.', 'Los jugadores retirados y los espectadores, a menudo llamados railbirds, guardan silencio y nunca aconsejan a un jugador sentado.'],
      wrong: {
        c: ['Where house rules allow it, the two players left in a cash-game pot may chat with each other.', 'Donde las reglas de la casa lo permiten, los dos jugadores que quedan en un bote de cash pueden conversar entre ellos.'],
      },
    },
    7: {
      type: 'choice',
      prompt: ['You folded a seven, and the next shared card is another seven. When may you mention it?', 'Te retiraste con un siete y la siguiente carta comunitaria es otro siete. ¿Cuándo puedes mencionarlo?'],
      options: [['a', 'After everyone finishes the hand', 'Cuando todos terminen la mano'], ['b', 'Right away, quietly', 'Ya, en voz baja'], ['c', 'Once the river is dealt', 'Cuando salga el river']],
      answer: 'a',
      explain: ['Keep that information to yourself until all players have finished the hand.', 'Guárdate esa información hasta que todos los jugadores hayan terminado la mano.'],
      wrong: {
        b: ['Even a quiet comment gives the players still in the hand information.', 'Incluso un comentario en voz baja da información a los jugadores que siguen en la mano.'],
        c: ['Players may still be deciding on the river. Wait until the hand is over.', 'Los jugadores todavía pueden estar decidiendo en el river. Espera a que termine la mano.'],
      },
    },
  },

  'move-chips-clearly': {
    0: {
      type: 'multi',
      prompt: ['Tap every clear way to handle chips and cards.', 'Toca cada forma clara de manejar fichas y cartas.'],
      options: [
        ['a', 'Bet placed in front of you', 'Apuesta puesta frente a ti'],
        ['b', 'Winning hand shown promptly', 'Mano ganadora mostrada sin demora'],
        ['c', 'Chips tossed into the middle', 'Fichas arrojadas al centro'],
      ],
      answer: ['a', 'b'],
      explain: ['Place your bet in front of you so the dealer can count it, and at showdown show a winning hand promptly when it is your turn.', 'Pon tu apuesta frente a ti para que el crupier pueda contarla, y en el showdown muestra sin demora una mano ganadora cuando sea tu turno.'],
      wrong: {
        c: ['Chips tossed into the middle cannot be counted by the dealer. Place them in front of you.', 'El crupier no puede contar fichas arrojadas al centro. Ponlas frente a ti.'],
      },
    },
    1: {
      type: 'scenario',
      scenario: { heroCards: ['Ah', 'Kh'], board: ['Qh', 'Jh', 'Th', '3c'], note: ['Your opponent moves all in. You sigh, shake your head and wait 30 seconds before calling.', 'Tu rival va all-in. Suspiras, niegas con la cabeza y esperas 30 segundos antes de igualar.'] },
      prompt: ['You hold the nuts. What is this behavior called?', 'Tienes las nuts. ¿Cómo se llama este comportamiento?'],
      options: [['a', 'A slowroll', 'Un slowroll'], ['b', 'Fair thinking time', 'Tiempo justo para pensar']],
      answer: 'a',
      explain: ['Pretending to struggle with a decision when you know you have the winning hand is a slowroll.', 'Fingir que te cuesta decidir cuando sabes que tienes la mano ganadora es un slowroll.'],
      wrong: {
        b: ['With a royal flush there is nothing to think about. Acting unsure is a slowroll.', 'Con una escalera real no hay nada que pensar. Fingir duda es un slowroll.'],
      },
    },
    2: {
      type: 'truefalse',
      prompt: ['Taking a few seconds to check that your flush really beats the board counts as a slowroll.', 'Tomarte unos segundos para comprobar que tu color de verdad supera al board cuenta como slowroll.'],
      options: TF,
      answer: 'f',
      explain: ['Checking your hand is fine. A slowroll is pretending you might lose when you know you have won.', 'Revisar tu mano está bien. Un slowroll es fingir que podrías perder cuando sabes que ganaste.'],
    },
    3: {
      type: 'choice',
      prompt: ['Heads-up on the river, you hold the nuts and face an all-in. What is the polite play?', 'Mano a mano en el river, tienes las nuts y enfrentas un all-in. ¿Cuál es la jugada educada?'],
      options: [['a', 'Call promptly, show both cards', 'Igualar sin demora y mostrar las dos'], ['b', 'Call slowly, show one card', 'Igualar despacio y mostrar una'], ['c', 'Sigh first, then call', 'Suspirar primero y luego igualar']],
      answer: 'a',
      explain: ['Your call ends the betting. Show both cards promptly.', 'Al igualar se cierran las apuestas. Muestra ambas cartas sin demora.'],
    },
    4: {
      type: 'scenario',
      scenario: { toCall: 20, note: ['Your opponent bets 20 and you call.', 'Tu rival apuesta 20 y tú igualas.'] },
      prompt: ['Where do your chips go?', '¿Dónde van tus fichas?'],
      options: [['a', 'Neatly in front of your cards', 'Ordenadas frente a tus cartas'], ['b', 'Tossed into the pot', 'Arrojadas al bote']],
      answer: 'a',
      explain: ['Set your chips neatly in front of your own cards. The dealer gathers them into the pot when the betting round ends.', 'Coloca tus fichas ordenadas frente a tus propias cartas. El crupier las recoge al bote cuando termina la ronda de apuestas.'],
      wrong: {
        b: ['That is splashing the pot. Once chips mix with the pot, nobody can tell if you put in 20 or 25.', 'Eso es salpicar el bote. Una vez que las fichas se mezclan con el bote, nadie puede saber si pusiste 20 o 25.'],
      },
    },
    5: {
      type: 'scenario',
      scenario: { note: ['Everyone folds to a bet on the turn, so the hand ends. A player who folded asks the dealer to show the river card that would have come.', 'Todos se retiran ante una apuesta en el turn, así que la mano termina. Un jugador que se retiró le pide al crupier que muestre la carta del river que habría salido.'] },
      prompt: ['What is this request called?', '¿Cómo se llama esta petición?'],
      options: [['a', 'Rabbit hunting', 'Rabbit hunting'], ['b', 'Slowrolling', 'Slowroll'], ['c', 'Splashing the pot', 'Salpicar el bote']],
      answer: 'a',
      wrong: {
        b: ['A slowroll is stalling before showing a hand you know has won.', 'Un slowroll es tardar a propósito en mostrar una mano que sabes que ganó.'],
        c: ['Splashing the pot means tossing chips into the middle so they mix with the pot.', 'Salpicar el bote significa tirar fichas al centro para que se mezclen con el bote.'],
      },
      explain: ['Many rooms do not allow it because it slows the game, and seeing the card that “would have saved you” only adds frustration.', 'Muchas salas no lo permiten porque hace más lento el juego, y ver la carta que “te habría salvado” solo suma frustración.'],
    },
    6: {
      type: 'multi',
      prompt: ['Tap every habit that earns the respect of dealers and players.', 'Toca cada hábito que te gana el respeto de crupieres y jugadores.'],
      options: [
        ['a', 'Bet stacked in front of your seat', 'Apuesta en columna frente a tu asiento'],
        ['b', 'Taking losses calmly', 'Aceptar las derrotas con calma'],
        ['c', 'Asking to see the next card', 'Pedir ver la siguiente carta'],
        ['d', 'Tossing chips into the pot', 'Arrojar fichas al bote'],
      ],
      answer: ['a', 'b'],
      explain: ['Moving chips cleanly and taking losses calmly earns respect at the table.', 'Mover las fichas con limpieza y aceptar las derrotas con calma te gana respeto en la mesa.'],
      wrong: {
        c: ['Asking the dealer to turn over cards after a hand ends is rabbit hunting.', 'Pedirle al crupier que voltee cartas después de que termina una mano es rabbit hunting.'],
        d: ['Tossing chips into the pot is splashing, and it hides how much you bet.', 'Arrojar fichas al bote es salpicar, y oculta cuánto apostaste.'],
      },
    },
    7: {
      type: 'order',
      prompt: ['You call a bet of 10. Put what happens in order.', 'Igualas una apuesta de 10. Ordena lo que pasa.'],
      options: [['a', 'Dealer gathers the chips', 'El crupier recoge las fichas'], ['b', 'Place 10 in one stack in front of you', 'Poner 10 en una columna frente a ti'], ['c', 'Everyone can see the count', 'Todos pueden ver la cuenta']],
      answer: ['b', 'c', 'a'],
      explain: ['Put the chips in one stack in front of you so everyone sees the count before the dealer gathers them.', 'Pon las fichas en una sola columna frente a ti para que todos vean la cuenta antes de que el crupier las recoja.'],
    },
  },

  'ask-for-a-ruling': {
    0: {
      type: 'scenario',
      scenario: { note: ['An opponent’s action is unclear, and you are not sure whether they bet or not.', 'La acción de un rival no está clara, y no sabes si apostó o no.'] },
      prompt: ['What is your play?', '¿Cuál es tu jugada?'],
      options: [['a', 'Protect cards, pause, ask', 'Proteger cartas, pausar, preguntar'], ['b', 'Act fast and move on', 'Actuar rápido y seguir'], ['c', 'Muck to avoid trouble', 'Tirar las cartas para evitar líos']],
      answer: 'a',
      explain: ['Keep your cards safe and pause. Ask the dealer to explain, or request a floor supervisor for a ruling.', 'Mantén tus cartas seguras y haz una pausa. Pídele al crupier que lo explique, o solicita al floor para que tome una decisión.'],
      wrong: {
        b: ['Acting before the action is clear can cost you. Pause and ask first.', 'Actuar antes de que la acción esté clara te puede costar. Pausa y pregunta primero.'],
        c: ['Mucking gives up the hand. Protect your cards and ask for a ruling instead.', 'Tirar las cartas es renunciar a la mano. Protege tus cartas y pide una decisión.'],
      },
    },
    1: {
      type: 'choice',
      prompt: ['What is an angle shoot?', '¿Qué es un angle shoot?'],
      options: [['a', 'An unethical trick in rule gray areas', 'Una trampa poco ética en zonas grises'], ['b', 'A big bluff on the river', 'Un farol grande en el river'], ['c', 'A legal bet size', 'Un tamaño de apuesta legal']],
      answer: 'a',
      explain: ['An angle shoot uses gray areas in the rules to win a pot. Most players never try one, but knowing them keeps you safe.', 'Un angle shoot aprovecha las zonas grises de las reglas para ganar un bote. La mayoría nunca lo intenta, pero conocerlos te protege.'],
    },
    2: {
      type: 'scenario',
      scenario: { note: ['On the river your opponent says “you win” but does not show any cards.', 'En el river tu rival dice “ganas tú”, pero no muestra ninguna carta.'] },
      prompt: ['What is your play?', '¿Cuál es tu jugada?'],
      options: [['a', 'Hold your cards until it is settled', 'Guardar tus cartas hasta que se resuelva'], ['b', 'Toss your cards in, you won', 'Tirar tus cartas, ganaste'], ['c', 'Show one card to be polite', 'Mostrar una carta por cortesía']],
      answer: 'a',
      explain: ['This may be a fake concession. Never let go of your cards until the opponent shows a better hand or the dealer pushes you the pot.', 'Puede ser una falsa rendición. Nunca sueltes tus cartas hasta que el rival muestre una mano mejor o el crupier te entregue el bote.'],
      wrong: {
        b: ['If your cards hit the muck, they can be ruled dead, and the opponent may still win the pot.', 'Si tus cartas llegan al muck, pueden declararse muertas, y el rival todavía puede ganar el bote.'],
        c: ['Showing one card cannot win a pot. Keep both cards safe until the pot is awarded.', 'Mostrar una carta no puede ganar un bote. Protege las dos cartas hasta que se entregue el bote.'],
      },
    },
    3: {
      type: 'choice',
      prompt: ['An opponent moves chips halfway forward, watches you, then pulls them back. What do you do?', 'Un rival mueve fichas a medio camino, te observa y luego las retira. ¿Qué haces?'],
      options: [['a', 'Stay still; let the dealer rule', 'Quedarte quieto; que decida el crupier'], ['b', 'Act fast before they decide', 'Actuar rápido antes de que decida'], ['c', 'Argue that it was a bet', 'Discutir que fue una apuesta']],
      answer: 'a',
      explain: ['That is the fake push. Stay still and let the dealer rule whether it was a bet.', 'Ese es el falso empujón. Quédate quieto y deja que el crupier decida si fue una apuesta.'],
    },
    4: {
      type: 'scenario',
      scenario: { note: ['Your opponent moves all in. You cannot see how many large chips are in their stack.', 'Tu rival va all-in. No puedes ver cuántas fichas grandes hay en su stack.'] },
      prompt: ['Before you commit to a big call, what do you do?', 'Antes de comprometerte con un call grande, ¿qué haces?'],
      options: [['a', 'Ask the dealer for a count', 'Pedir al crupier que cuente'], ['b', 'Guess and call', 'Adivinar e igualar'], ['c', 'Reach over and count it', 'Estirarte y contarlo tú']],
      answer: 'a',
      explain: ['Hidden big chips make you misjudge a stack. On your turn, ask the dealer to count the all-in before calling.', 'Las fichas grandes escondidas te hacen calcular mal un stack. En tu turno, pide al crupier que cuente el all-in antes de igualar.'],
    },
    5: {
      type: 'scenario',
      scenario: { toCall: 10, note: ['One player bets 10. The next player silently puts out one 100 chip. You act next.', 'Un jugador apuesta 10. El siguiente pone en silencio una ficha de 100. Tú actúas después.'] },
      prompt: ['What should you do before acting?', '¿Qué debes hacer antes de actuar?'],
      options: [['a', 'Wait for the dealer to announce it', 'Esperar a que el crupier lo anuncie'], ['b', 'Treat it as a raise and fold', 'Tomarlo como subida y retirarte']],
      answer: 'a',
      explain: ['Under the one-chip rule that silent 100 is only a call of 10. Wait for the dealer to announce “call” or “raise” before you act.', 'Con la regla de la ficha única, esa ficha de 100 en silencio es solo un call de 10. Espera a que el crupier anuncie “call” o “raise” antes de actuar.'],
      wrong: {
        b: ['That is exactly what the trick hopes for. A single silent chip facing a bet is a call.', 'Eso es justo lo que busca la trampa. Una sola ficha en silencio ante una apuesta es un call.'],
      },
    },
    6: {
      type: 'choice',
      prompt: ['An opponent acts early to pressure you. What is your defense?', 'Un rival actúa antes de tiempo para presionarte. ¿Cuál es tu defensa?'],
      options: [['a', 'Slow down and take your turn', 'Tomarte tu tiempo y jugar tu turno'], ['b', 'Match their speed', 'Igualar su velocidad'], ['c', 'Fold to avoid trouble', 'Retirarte para evitar problemas']],
      answer: 'a',
      explain: ['Slow down, look at the dealer and take your turn. Rushing is a pressure trick.', 'Tómate tu tiempo, mira al crupier y juega tu turno. Apurarte es un truco de presión.'],
    },
    7: {
      type: 'scenario',
      scenario: { pot: 200, note: ['1/2 game. The posted rake is 10% of each pot, capped at 5.', 'Partida de 1/2. El rake anunciado es 10% de cada bote, con tope de 5.'] },
      prompt: ['How much does the house take from this 200 pot?', '¿Cuánto se lleva la casa de este bote de 200?'],
      options: [['a', '5', '5'], ['b', '20', '20'], ['c', '10', '10']],
      answer: 'a',
      explain: ['10% of 200 is 20, but the cap limits the rake to 5. A private game with no cap would take all 20.', 'El 10% de 200 es 20, pero el tope limita el rake a 5. Una partida privada sin tope se llevaría los 20.'],
      wrong: {
        b: ['20 is 10% with no cap. This room caps the rake at 5.', '20 es el 10% sin tope. Esta sala limita el rake a 5.'],
        c: ['The cap is 5, so the house never takes more than 5 from one pot.', 'El tope es 5, así que la casa nunca toma más de 5 de un bote.'],
      },
    },
    8: {
      type: 'choice',
      prompt: ['A dispute breaks out at a cardroom table. What is your play?', 'Surge una disputa en una mesa de una sala de póker. ¿Cuál es tu jugada?'],
      options: [['a', 'Protect cards; ask for the floor', 'Proteger cartas; pedir al floor'], ['b', 'Argue it out with the player', 'Discutirlo con el jugador'], ['c', 'Muck and move on', 'Tirar las cartas y seguir']],
      answer: 'a',
      explain: ['Protect your cards, stay calm and ask, “Could we call the floor, please?” The floor supervisor gives a neutral ruling.', 'Protege tus cartas, mantén la calma y pregunta: “¿Podemos llamar al floor, por favor?”. El supervisor de sala toma una decisión neutral.'],
    },
    9: {
      type: 'multi',
      prompt: ['Tap every warning sign in a private game.', 'Toca cada señal de alerta en una partida privada.'],
      options: [
        ['a', 'No cap on the rake', 'Rake sin tope'],
        ['b', 'Surprise extra charges', 'Cobros extra por sorpresa'],
        ['c', 'Nobody will tell you the fee', 'Nadie te dice la comisión'],
        ['d', 'A posted rake with a clear cap', 'Rake anunciado con tope claro'],
      ],
      answer: ['a', 'b', 'c'],
      explain: ['A fair rake is posted clearly and capped. No cap, surprise charges or a secret fee are reasons to politely decline.', 'Un rake justo está anunciado con claridad y tiene tope. Sin tope, cobros sorpresa o una comisión secreta son motivos para declinar con amabilidad.'],
      wrong: {
        d: ['A posted cap tells you the maximum rake. Check for other fees before you sit down.', 'El tope anunciado indica la comisión máxima por bote. Pregunta si hay otros cargos antes de sentarte.'],
      },
    },
    10: {
      type: 'order',
      prompt: ['An opponent moves chips forward, then pulls some back. Put your steps in order.', 'Un rival mueve fichas hacia adelante y luego retira algunas. Ordena tus pasos.'],
      options: [['a', 'Act once the action is clear', 'Actuar cuando la acción esté clara'], ['b', 'Keep your cards and chips still', 'Mantener quietas tus cartas y fichas'], ['c', 'Let the dealer confirm the action', 'Dejar que el crupier confirme la acción']],
      answer: ['b', 'c', 'a'],
      explain: ['Stay still and let the dealer confirm what counts. Asking for the floor is normal if it stays unclear.', 'Quédate quieto y deja que el crupier confirme lo que cuenta. Pedir al floor es normal si no queda claro.'],
    },
  },

  'keep-the-game-moving': {
    0: {
      type: 'multi',
      prompt: ['Tap every habit that keeps the game moving.', 'Toca cada hábito que mantiene el juego en marcha.'],
      options: [
        ['a', 'Following the action as others decide', 'Seguir la acción mientras otros deciden'],
        ['b', 'Phone away during a hand', 'Teléfono guardado durante una mano'],
        ['c', 'Rushing new players', 'Apurar a los jugadores nuevos'],
      ],
      answer: ['a', 'b'],
      explain: ['Follow the action while others decide, keep your phone away during a hand and give everyone time to learn.', 'Sigue la acción mientras otros deciden, guarda tu teléfono durante una mano y dales a todos tiempo para aprender.'],
      wrong: {
        c: ['Give everyone time to learn. Rushing new players makes the game less welcoming.', 'Dales a todos tiempo para aprender. Apurar a los nuevos hace el juego menos acogedor.'],
      },
    },
    1: {
      type: 'choice',
      prompt: ['What does “don’t tap the glass” mean at a poker table?', '¿Qué significa “no golpees el cristal” en una mesa de póker?'],
      options: [['a', 'Never lecture or tease players', 'Nunca sermonear ni burlarse de nadie'], ['b', 'Never touch the felt', 'Nunca tocar el paño'], ['c', 'Never watch other players', 'Nunca mirar a otros jugadores']],
      answer: 'a',
      explain: ['Tapping an aquarium scares the fish, and lecturing a casual player scares them away from the game.', 'Golpear un acuario asusta a los peces, y sermonear a un jugador recreativo lo espanta del juego.'],
    },
    2: {
      type: 'scenario',
      scenario: { note: ['A casual player makes a loose call and hits a lucky river card to beat you.', 'Un jugador recreativo hace un call flojo y le llega una carta afortunada en el river para ganarte.'] },
      prompt: ['What is your play?', '¿Cuál es tu jugada?'],
      options: [['a', 'Smile and say “nice hand”', 'Sonreír y decir “buena mano”'], ['b', 'Explain why their call was bad', 'Explicarle por qué su call fue malo'], ['c', 'Complain about the river card', 'Quejarte de la carta del river']],
      answer: 'a',
      explain: ['Say “nice hand” and move on. Scolding makes the table unpleasant and may drive the player out of the game.', 'Di “buena mano” y sigue adelante. Regañar vuelve desagradable la mesa y puede sacar al jugador del juego.'],
      wrong: {
        b: ['Unrequested lessons, especially right after they beat you, are exactly what to avoid.', 'Las lecciones no pedidas, sobre todo justo después de que te ganen, son justo lo que hay que evitar.'],
        c: ['Complaining can spoil the other player’s win. Acknowledge the hand and move on.', 'Quejarte puede arruinarle la alegría al ganador. Reconoce su mano y sigue jugando.'],
      },
    },
    3: {
      type: 'truefalse',
      prompt: ['Asking “Why did you call with that?” is a helpful lesson most players welcome.', 'Preguntar “¿Por qué igualaste con eso?” es una lección útil que la mayoría agradece.'],
      options: TF,
      answer: 'f',
      explain: ['Never give unrequested strategy lessons. Friendly, welcoming players are welcome back at any table.', 'Nunca des lecciones de estrategia que nadie te pidió. Los jugadores amables y acogedores son bienvenidos en cualquier mesa.'],
    },
    4: {
      type: 'choice',
      prompt: ['The action is three seats away and you hold a hand you will fold. What is the best habit?', 'La acción está a tres asientos y tienes una mano que vas a retirar. ¿Cuál es el mejor hábito?'],
      options: [['a', 'Follow the action and fold promptly in turn', 'Seguir la acción y retirarte en tu turno'], ['b', 'Wait to be told it is your turn', 'Esperar a que te avisen tu turno'], ['c', 'Fold now, before your turn', 'Retirarte ya, antes de tu turno']],
      answer: 'a',
      explain: ['Watch the action before it reaches you so an easy fold takes a second rather than fifteen. Save long thinking for hard decisions.', 'Sigue la acción antes de que llegue a ti para que un fold fácil tome un segundo y no quince. Guarda las reflexiones largas para las decisiones difíciles.'],
      wrong: {
        c: ['Folding out of turn gives away information. Be ready, then fold quickly when it is your turn.', 'Retirarte fuera de turno regala información. Prepárate y retírate rápido cuando sea tu turno.'],
      },
    },
    5: {
      type: 'multi',
      prompt: ['Tap each phone habit that is usually fine.', 'Toca cada hábito con el teléfono que normalmente está bien.'],
      options: [
        ['a', 'Quick use between hands', 'Usarlo un momento entre manos'],
        ['b', 'Putting it down during a hand', 'Dejarlo durante una mano'],
        ['c', 'Taking a call at the table', 'Contestar una llamada en la mesa'],
        ['d', 'Scrolling while action is on you', 'Mirar la pantalla en tu turno'],
      ],
      answer: ['a', 'b'],
      explain: ['Quick use between hands is usually fine. Put the phone down in a hand, never take calls at the table and never hold up the game.', 'Usarlo un momento entre manos normalmente está bien. Déjalo durante una mano, nunca contestes llamadas en la mesa y nunca detengas el juego.'],
      wrong: {
        c: ['Never take calls at the table.', 'Nunca contestes llamadas en la mesa.'],
        d: ['Looking at a screen while the action is on you holds up the game.', 'Mirar una pantalla mientras la acción está en ti detiene el juego.'],
      },
    },
    6: {
      type: 'choice',
      prompt: ['You win a normal pot in a US cardroom. What is a customary tip for the dealer?', 'Ganas un bote normal en una sala de póker de Estados Unidos. ¿Qué propina es costumbre para el crupier?'],
      options: [['a', 'One small chip, such as a 1', 'Una ficha pequeña, como una de 1'], ['b', 'Half the pot', 'La mitad del bote'], ['c', 'Tips are not allowed', 'No se permiten propinas']],
      answer: 'a',
      explain: ['In many US rooms the winner tips one small chip, sometimes a little more after a big pot. Customs vary, and tipping is always your choice.', 'En muchas salas de Estados Unidos el ganador da una ficha pequeña, a veces un poco más tras un bote grande. Las costumbres varían y la propina siempre es decisión tuya.'],
    },
    7: {
      type: 'scenario',
      scenario: { note: ['You are not in the hand. A new player asks how much it costs to call.', 'No estás en la mano. Un jugador nuevo pregunta cuánto cuesta igualar.'] },
      prompt: ['What is your play?', '¿Cuál es tu jugada?'],
      options: [['a', 'Let the dealer answer', 'Dejar que responda el crupier'], ['b', 'Tell them to fold', 'Decirle que se retire'], ['c', 'Explain the best strategy', 'Explicarle la mejor estrategia']],
      answer: 'a',
      explain: ['Give the dealer time to answer and offer no strategy while the hand is live. One player to a hand.', 'Dale tiempo al crupier para responder y no des estrategia mientras la mano sigue viva. Una mano, un jugador.'],
    },
  },

  'take-your-seat-online': {
    0: {
      type: 'order',
      prompt: ['Online, put your steps before pressing an action in order.', 'En línea, ordena tus pasos antes de pulsar una acción.'],
      options: [['a', 'Press your action', 'Pulsar tu acción'], ['b', 'Read the amount to call', 'Leer la cantidad para igualar'], ['c', 'Find the turn indicator', 'Buscar el indicador de turno']],
      answer: ['c', 'b', 'a'],
      explain: ['Look for the turn indicator and the amount to call before pressing an action. Use the time bank if you need longer.', 'Busca el indicador de turno y la cantidad para igualar antes de pulsar una acción. Usa la reserva de tiempo si necesitas más.'],
    },
    1: {
      type: 'scenario',
      scenario: { toCall: 6, note: ['Your seat lights up and the timer starts. The buttons read “Fold,” “Call 6” and “Raise to 14.” You want to match the bet.', 'Tu asiento se ilumina y empieza el reloj. Los botones dicen “Retirarse”, “Igualar 6” y “Subir a 14”. Quieres igualar la apuesta.'] },
      prompt: ['Which button do you tap?', '¿Qué botón tocas?'],
      options: [['a', 'Call 6', 'Igualar 6'], ['b', 'Raise to 14', 'Subir a 14'], ['c', 'Fold', 'Retirarse']],
      answer: 'a',
      explain: ['The lit seat and running timer say it is your turn, and “Call 6” puts in exactly the 6 needed to match the bet.', 'El asiento iluminado y el reloj corriendo dicen que es tu turno, e “Igualar 6” pone justo los 6 que hacen falta para igualar la apuesta.'],
      wrong: {
        b: ['“Raise to 14” makes the total bet 14, more than you need to match.', '“Subir a 14” lleva la apuesta total a 14, más de lo que necesitas para igualar.'],
        c: ['Folding gives up the hand. You wanted to match the bet.', 'Retirarte abandona la mano. Querías igualar la apuesta.'],
      },
    },
    2: {
      type: 'choice',
      prompt: ['The table offers an option to post blinds automatically. What should you do?', 'La mesa ofrece la opción de poner las ciegas automáticamente. ¿Qué debes hacer?'],
      options: [['a', 'Turn it on', 'Activarla'], ['b', 'Leave it off', 'Dejarla apagada']],
      answer: 'a',
      explain: ['Turn on automatic blinds so nobody has to wait for you each round.', 'Activa las ciegas automáticas para que nadie te tenga que esperar en cada vuelta.'],
    },
    3: {
      type: 'scenario',
      scenario: { heroCards: ['7c', '2d'], note: ['Online, you face a raise before the flop. You have a time bank saved.', 'En línea, enfrentas una subida antes del flop. Tienes una reserva de tiempo guardada.'] },
      prompt: ['What is your play?', '¿Cuál es tu jugada?'],
      options: [['a', 'Fold quickly; save the time bank', 'Retirarte rápido; guardar la reserva'], ['b', 'Use the time bank first', 'Usar primero la reserva'], ['c', 'Let the clock run down', 'Dejar correr el reloj']],
      answer: 'a',
      explain: ['7-2 offsuit is an easy fold. Save the time bank for genuinely tough spots and never let the clock run down on easy folds.', '7-2 de distinto palo es un fold fácil. Guarda la reserva de tiempo para los spots de verdad difíciles y no dejes correr el reloj en folds fáciles.'],
    },
    4: {
      type: 'multi',
      prompt: ['Tap every fair-play rule for online tables.', 'Toca cada regla de juego limpio para mesas en línea.'],
      options: [
        ['a', 'One person per seat', 'Una persona por asiento'],
        ['b', 'No outside help during a hand', 'Sin ayuda externa en una mano'],
        ['c', 'Typing your folded cards', 'Escribir con qué te retiraste'],
        ['d', 'Teaming up with a friend', 'Ponerte de acuerdo con un amigo'],
      ],
      answer: ['a', 'b'],
      explain: ['Fair play means one person per seat, no outside help and no teaming up. One player to a hand applies in chat too.', 'Juego limpio significa una persona por asiento, sin ayuda externa y sin ponerse de acuerdo. Una mano, un jugador también aplica en el chat.'],
      wrong: {
        c: ['Never type what you folded while a hand is being played.', 'Nunca escribas con qué te retiraste mientras se juega una mano.'],
        d: ['Teaming up with other players is not allowed.', 'Ponerse de acuerdo con otros jugadores no está permitido.'],
      },
    },
    5: {
      type: 'scenario',
      scenario: { note: ['You have 30 left and pre-select “Call Any.” An opponent bets 50.', 'Te quedan 30 y eliges “Igualar cualquier apuesta”. Un rival apuesta 50.'] },
      prompt: ['What happens when the action reaches you?', '¿Qué pasa cuando la acción llega a ti?'],
      options: [['a', 'It calls with your whole stack', 'Iguala con todo tu stack'], ['b', 'It folds for you', 'Se retira por ti'], ['c', 'It calls just the big blind', 'Iguala solo la ciega grande']],
      answer: 'a',
      explain: ['Calling 50 with only 30 left commits all 30. A bet of 10 would cost you only 10.', 'Igualar 50 cuando solo te quedan 30 compromete esas 30. Igualar una apuesta de 10 solo costaría 10.'],
    },
    6: {
      type: 'multi',
      prompt: ['You already face a bet and intend to fold. Which shortcuts avoid committing more chips?', 'Ya hay una apuesta y vas a retirarte. ¿Qué atajos evitan que pongas más fichas?'],
      options: [['a', 'Fold', 'Retirarse'], ['b', 'Check/Fold', 'Pasar/Retirarse'], ['c', 'Call Any', 'Igualar cualquier apuesta'], ['d', 'Raise Any', 'Subir cualquier apuesta']],
      answer: ['a', 'b'],
      explain: ['Both fold when facing a bet. If checking is free, “Check/Fold” preserves the check. Avoid “Call Any” and “Raise Any” and read the actual bet on your turn.', 'Con una apuesta pendiente, ambas opciones te retiran. Si puedes pasar gratis, “Pasar/Retirarse” conserva esa opción. Evita “Igualar cualquier apuesta” y “Subir cualquier apuesta” y lee la apuesta real en tu turno.'],
      wrong: {
        c: ['“Call Any” can call an all-in with your whole stack.', '“Igualar cualquier apuesta” puede igualar un all-in con todo tu stack.'],
        d: ['“Raise Any” commits chips before you see the real bet.', '“Subir cualquier apuesta” compromete fichas antes de ver la apuesta real.'],
      },
    },
    7: {
      type: 'choice',
      prompt: ['Which display setting does the lesson suggest looking for?', '¿Qué ajuste de pantalla sugiere buscar la lección?'],
      options: [['a', 'A different color for each suit', 'Un color distinto para cada palo'], ['b', 'Hiding the pot size', 'Ocultar el tamaño del bote'], ['c', 'Smaller cards', 'Cartas más pequeñas']],
      answer: 'a',
      explain: ['A deck with a different color for each suit, if the site offers one, makes suits easier to read at a glance.', 'Una baraja con un color distinto para cada palo, si el sitio la ofrece, hace que los palos se lean de un vistazo.'],
    },
    8: {
      type: 'order',
      prompt: ['The online table shows “Call 4.” Put your steps in order.', 'La mesa en línea muestra “Igualar 4”. Ordena tus pasos.'],
      options: [['a', 'Tap your button', 'Pulsar tu botón'], ['b', 'Read the amount: Call 4', 'Leer la cantidad: Igualar 4'], ['c', 'Confirm your seat is highlighted', 'Confirmar que tu asiento está resaltado']],
      answer: ['c', 'b', 'a'],
      explain: ['Confirm it is your turn, read the amount to call, and only then select a button.', 'Confirma que es tu turno, lee la cantidad para igualar y solo entonces elige un botón.'],
    },
  },

  'before-your-first-visit': {
    0: {
      type: 'multi',
      prompt: ['Tap everything to check before you travel to a cardroom.', 'Toca todo lo que debes revisar antes de ir a una sala de póker.'],
      options: [
        ['a', 'The game and the blinds', 'El juego y las ciegas'],
        ['b', 'The allowed buy-in', 'El buy-in permitido'],
        ['c', 'The waiting list', 'La lista de espera'],
        ['d', 'The dealers’ names', 'Los nombres de los crupieres'],
      ],
      answer: ['a', 'b', 'c'],
      explain: ['Check the game, blinds, allowed buy-in and waiting list before you travel, and ask what you will need to take a seat.', 'Revisa el juego, las ciegas, el buy-in permitido y la lista de espera antes de salir, y pregunta qué vas a necesitar para sentarte.'],
      wrong: {
        d: ['Who deals does not affect whether you can play. The game, buy-in and list do.', 'Quién reparte no afecta si puedes jugar. El juego, el buy-in y la lista sí.'],
      },
    },
    1: {
      type: 'multi',
      prompt: ['A room lists a 1/2 No-Limit Hold’em game. Tap what to find out before you travel.', 'Una sala anuncia una partida de No-Limit Hold’em de 1/2. Toca lo que debes averiguar antes de salir.'],
      options: [
        ['a', 'Minimum and maximum buy-in', 'Buy-in mínimo y máximo'],
        ['b', 'Whether a seat is open', 'Si hay un asiento libre'],
        ['c', 'How the waiting list works', 'Cómo funciona la lista de espera'],
        ['d', 'Which dealer will be working', 'Qué crupier va a trabajar'],
      ],
      answer: ['a', 'b', 'c'],
      explain: ['Before you travel, find out the buy-in range, whether a seat is open and, if the game is full, how its waiting list works.', 'Antes de salir, averigua el rango de buy-in, si hay un asiento libre y, si la partida está llena, cómo funciona su lista de espera.'],
      wrong: {
        d: ['The dealer does not change your plan. The buy-in, seats and waiting list do.', 'El crupier no cambia tu plan. El buy-in, los asientos y la lista de espera sí.'],
      },
    },
    2: {
      type: 'multi',
      prompt: ['The 1/2 game posts a buy-in of 100 to 300. Tap every amount you may buy in for.', 'La partida de 1/2 anuncia un buy-in de 100 a 300. Toca cada cantidad con la que puedes entrar.'],
      options: [['a', '80', '80'], ['b', '150', '150'], ['c', '300', '300'], ['d', '400', '400']],
      answer: ['b', 'c'],
      explain: ['Your buy-in must be between the posted minimum and maximum, so anything from 100 to 300 works.', 'Tu buy-in tiene que estar entre el mínimo y el máximo anunciados, así que sirve cualquier cantidad de 100 a 300.'],
      wrong: {
        a: ['80 is below the 100 minimum.', '80 está por debajo del mínimo de 100.'],
        d: ['400 is above the 300 maximum.', '400 está por encima del máximo de 300.'],
      },
    },
    3: {
      type: 'choice',
      prompt: ['The game is full. Who usually runs the waiting list?', 'La partida está llena. ¿Quién suele manejar la lista de espera?'],
      options: [['a', 'The brush', 'El brush'], ['b', 'The player on the button', 'El jugador en el botón'], ['c', 'The straddler', 'Quien hace el straddle']],
      answer: 'a',
      explain: ['The staff member who runs the waiting list is often called the brush, at the brush desk. Many rooms let you join by phone or app.', 'Al empleado que maneja la lista de espera muchas veces se le llama el brush, en el brush desk. Muchas salas te dejan anotarte por teléfono o por app.'],
    },
    4: {
      type: 'scenario',
      scenario: { note: ['You joined the waiting list by app an hour ago. You just walked into the cardroom.', 'Te anotaste en la lista de espera por app hace una hora. Acabas de entrar a la sala de póker.'] },
      prompt: ['What do you do first?', '¿Qué haces primero?'],
      options: [['a', 'Check in at the desk', 'Registrarte en el mostrador'], ['b', 'Wait by the tables to be called', 'Esperar junto a las mesas'], ['c', 'Sit in any empty seat', 'Sentarte en un asiento vacío']],
      answer: 'a',
      explain: ['Check in at the desk as soon as you arrive, even if you joined remotely. Names of players who have not checked in can be skipped.', 'Regístrate en el mostrador en cuanto llegues, aunque te hayas anotado a distancia. Los nombres de quienes no se han registrado se pueden saltar.'],
      wrong: {
        b: ['The desk may not know you are there, and your name can be skipped.', 'Puede que en el mostrador no sepan que estás ahí, y tu nombre se puede saltar.'],
        c: ['Seats go through the waiting list. Check in first.', 'Los asientos se asignan con la lista de espera. Regístrate primero.'],
      },
    },
    5: {
      type: 'truefalse',
      prompt: ['At a busy room with a must-move table, you may start at a second table of the same game and move to the main table as seats open.', 'En una sala con mucho movimiento y una mesa must-move, puedes empezar en una segunda mesa del mismo juego y pasar a la principal cuando se liberen asientos.'],
      options: TF,
      answer: 't',
      explain: ['That is how must-move tables work: new players start at a second table and move to the main game as seats open.', 'Así funcionan las mesas must-move: los nuevos empiezan en una segunda mesa y pasan a la partida principal cuando se liberan asientos.'],
    },
    6: {
      type: 'choice',
      prompt: ['A table sign reads only “1/2.” What do you still need to find out before you sit?', 'El letrero de una mesa solo dice “1/2”. ¿Qué te falta averiguar antes de sentarte?'],
      options: [['a', 'Whether it is Hold’em or Omaha', 'Si es Hold’em u Omaha'], ['b', 'Nothing: 1/2 means Hold’em', 'Nada: 1/2 significa Hold’em'], ['c', 'Who won the last pot', 'Quién ganó el último bote']],
      answer: 'a',
      explain: ['“1/2” gives only the blinds. Many rooms run Pot-Limit Omaha at similar stakes, so read the game sign or ask the desk.', '“1/2” solo indica las ciegas. Muchas salas tienen Pot-Limit Omaha con límites parecidos, así que lee el letrero del juego o pregunta en el mostrador.'],
      wrong: {
        b: ['The blinds do not name the game. An Omaha table can also be 1/2.', 'Las ciegas no dicen el juego. Una mesa de Omaha también puede ser de 1/2.'],
        c: ['That does not change which game you would be joining.', 'Eso no cambia a qué juego te unirías.'],
      },
    },
    7: {
      type: 'choice',
      prompt: ['In Omaha, how many private cards do you get, and how many must your hand use?', 'En Omaha, ¿cuántas cartas propias recibes y cuántas debe usar tu mano?'],
      options: [['a', 'Four; use exactly two', 'Cuatro; usar exactamente dos'], ['b', 'Two; use any of them', 'Dos; usar cualquiera'], ['c', 'Four; use any of them', 'Cuatro; usar cualquiera']],
      answer: 'a',
      explain: ['Omaha gives you four private cards, and your hand must use exactly two of them with exactly three shared cards.', 'Omaha te da cuatro cartas propias, y tu mano tiene que usar exactamente dos de ellas con exactamente tres cartas comunitarias.'],
      wrong: {
        b: ['That is Hold’em, where you get two cards and may use any five of your seven.', 'Eso es Hold’em, donde recibes dos cartas y puedes usar cualesquiera cinco de tus siete.'],
        c: ['Omaha does give four cards, but you must use exactly two of them.', 'Omaha sí da cuatro cartas, pero tienes que usar exactamente dos de ellas.'],
      },
    },
    8: {
      type: 'scenario',
      scenario: { heroCards: ['As', 'Kc', 'Qd', 'Jd'], board: ['9s', '7s', '5s', '2s', '4c'], note: ['Pot-Limit Omaha table.', 'Mesa de Pot-Limit Omaha.'] },
      prompt: ['What is your best hand?', '¿Cuál es tu mejor mano?'],
      options: [['a', 'Ace-king high', 'Carta alta as-rey'], ['b', 'Ace-high flush', 'Color al as'], ['c', 'A straight', 'Una escalera']],
      answer: 'a',
      explain: ['In Omaha you may use only three board cards, so a flush needs two spades of your own. You hold one, leaving ace-king high.', 'En Omaha solo puedes usar tres cartas del board, así que el color necesita dos picas propias. Tienes una, y te queda carta alta as-rey.'],
      wrong: {
        b: ['That would be true in Hold’em, but Omaha requires exactly two of your own cards, and you hold only one spade.', 'Eso sería cierto en Hold’em, pero Omaha exige exactamente dos cartas propias, y solo tienes una pica.'],
        c: ['No two of your cards plus three board cards make five in a row.', 'Ninguna combinación de dos de tus cartas con tres del board forma cinco seguidas.'],
      },
    },
    9: {
      type: 'multi',
      prompt: ['Tap every true statement.', 'Toca cada afirmación verdadera.'],
      options: [
        ['a', 'NLHE: use any 5 of your 7 cards', 'NLHE: usas cualesquiera 5 de tus 7'],
        ['b', 'PLO: exactly 2 private + 3 shared', 'PLO: exactamente 2 propias + 3 comunes'],
        ['c', 'PLO: one private card is enough', 'PLO: basta con una carta propia'],
      ],
      answer: ['a', 'b'],
      explain: ['Hold’em lets you use any five of your seven cards; Pot-Limit Omaha needs exactly two private cards with exactly three shared cards.', 'Hold’em te deja usar cualesquiera cinco de tus siete cartas; Pot-Limit Omaha exige exactamente dos cartas propias con exactamente tres comunitarias.'],
      wrong: {
        c: ['Omaha always requires exactly two of your private cards.', 'Omaha siempre exige exactamente dos de tus cartas propias.'],
      },
    },
    10: {
      type: 'choice',
      prompt: ['Besides your buy-in, which two costs belong in your budget?', 'Además de tu buy-in, ¿qué dos gastos van en tu presupuesto?'],
      options: [['a', 'Rake and dealer tips', 'Rake y propinas al crupier'], ['b', 'Seat rental and chip fees', 'Alquiler de asiento y fichas'], ['c', 'Nothing else', 'Nada más']],
      answer: 'a',
      explain: ['The room takes rake, usually from larger pots up to the cap or as a time charge, and winners often tip the dealer. Both come out of your chips.', 'La sala cobra rake, normalmente de los botes más grandes hasta el tope o como cobro por tiempo, y los ganadores suelen dar propina al crupier. Las dos cosas salen de tus fichas.'],
    },
    11: {
      type: 'truefalse',
      prompt: ['Before visiting a cardroom, check the local age requirement and the room’s rules, and bring photo ID.', 'Antes de ir, revisa la edad mínima local y las normas de la sala, y lleva identificación con foto.'],
      options: TF,
      answer: 't',
      explain: ['Real-money poker is for adults only. Check the local law and the room’s rule, and bring photo ID for entry and buying or cashing chips.', 'El póker con dinero real es solo para adultos. Revisa la ley local y la regla de la sala, y lleva identificación con foto para entrar y para comprar o cambiar fichas.'],
    },
    12: {
      type: 'multi',
      prompt: ['Tap what belongs in your plan for the visit.', 'Toca lo que va en tu plan para la visita.'],
      options: [
        ['a', 'A light jacket', 'Una chaqueta ligera'],
        ['b', 'A set amount you can afford', 'Una cantidad fija que puedas permitirte'],
        ['c', 'Rent money, just in case', 'El dinero de la renta, por si acaso'],
      ],
      answer: ['a', 'b'],
      explain: ['Cardrooms are often kept cool, and you should bring only a set amount you can comfortably treat as entertainment.', 'Las salas de póker suelen estar frescas, y solo debes llevar una cantidad fija que puedas tratar cómodamente como entretenimiento.'],
      wrong: {
        c: ['Never bring money you need for rent or bills.', 'Nunca lleves dinero que necesitas para la renta o las cuentas.'],
      },
    },
    13: {
      type: 'scenario',
      scenario: { note: ['It is your first time in this room and you do not know where to get chips.', 'Es tu primera vez en esta sala y no sabes dónde conseguir fichas.'] },
      prompt: ['What is your play?', '¿Cuál es tu jugada?'],
      options: [['a', 'Ask the desk', 'Preguntar en el mostrador'], ['b', 'Sit and hope someone notices', 'Sentarte y esperar a que alguien se dé cuenta'], ['c', 'Leave and come back later', 'Irte y volver después']],
      answer: 'a',
      explain: ['It is fine to tell the desk, “This is my first time here. Where do I get chips?” Staff are used to helping newcomers.', 'Está bien decir en el mostrador: “Es mi primera vez aquí. ¿Dónde consigo fichas?”. El personal está acostumbrado a ayudar a los recién llegados.'],
    },
    14: {
      type: 'order',
      prompt: ['Put your first-visit steps in order.', 'Ordena los pasos de tu primera visita.'],
      options: [['a', 'Travel to the room', 'Ir a la sala'], ['b', 'Check in at the desk', 'Registrarte en el mostrador'], ['c', 'Check the game and waiting list', 'Revisar el juego y la lista de espera']],
      answer: ['c', 'a', 'b'],
      explain: ['Find out what game is running and whether there is a waiting list before leaving home, then check in as soon as you arrive.', 'Averigua qué juego está activo y si hay lista de espera antes de salir de casa, y luego regístrate en cuanto llegues.'],
    },
  },

  'join-a-live-table': {
    0: {
      type: 'order',
      prompt: ['Put the steps for joining a live table in order.', 'Ordena los pasos para unirte a una mesa en vivo.'],
      options: [['a', 'Ask: post now or wait for the big blind?', 'Preguntar: ¿poner ciega ahora o esperar a la ciega grande?'], ['b', 'Take the seat you are given and buy chips', 'Tomar el asiento asignado y comprar fichas'], ['c', 'Check in at the desk', 'Registrarte en el mostrador']],
      answer: ['c', 'b', 'a'],
      explain: ['Check in at the desk, take the seat you are given and buy chips. Then ask the dealer whether to post a blind now or wait for the big blind.', 'Regístrate en el mostrador, toma el asiento asignado y compra fichas. Luego pregúntale al crupier si debes poner una ciega ahora o esperar a la ciega grande.'],
    },
    1: {
      type: 'multi',
      prompt: ['Tap every usual way to buy chips at a cardroom.', 'Toca cada forma habitual de comprar fichas en una sala de póker.'],
      options: [
        ['a', 'At the cage', 'En la caja (cage)'],
        ['b', 'From a chip runner', 'Con un chip runner'],
        ['c', 'From the dealer between hands', 'Con el crupier entre manos'],
        ['d', 'From a player during a hand', 'Con un jugador durante una mano'],
      ],
      answer: ['a', 'b', 'c'],
      explain: ['Depending on the room, you buy chips at the cashier window (the cage), from a chip runner, or from the dealer between hands.', 'Según la sala, compras fichas en la ventanilla de caja, con un chip runner o con el crupier entre manos.'],
      wrong: {
        d: ['Chips come from the room, never from another player mid-hand.', 'Las fichas las da la sala, nunca otro jugador en plena mano.'],
      },
    },
    2: {
      type: 'choice',
      prompt: ['At a 1/2 game you want to buy in for about 100 big blinds. How much is that?', 'En una partida de 1/2 quieres entrar con unas 100 ciegas grandes. ¿Cuánto es?'],
      options: [['a', '200', '200'], ['b', '100', '100'], ['c', '300', '300']],
      answer: 'a',
      explain: ['The big blind is 2, so 100 big blinds is 100 × 2 = 200, when that fits your budget.', 'La ciega grande es 2, así que 100 ciegas grandes son 100 × 2 = 200, cuando eso cabe en tu presupuesto.'],
      wrong: {
        b: ['100 chips is only 50 big blinds of 2.', '100 fichas son solo 50 ciegas grandes de 2.'],
        c: ['300 is 150 big blinds at 1/2.', '300 son 150 ciegas grandes en 1/2.'],
      },
    },
    3: {
      type: 'truefalse',
      prompt: ['During a hand, you may add cash from your pocket to cover a big bet.', 'Durante una mano puedes agregar dinero de tu bolsillo para cubrir una apuesta grande.'],
      options: TF,
      answer: 'f',
      explain: ['Table stakes: only the chips in front of you when the hand begins can be played. You can add chips between hands, up to the maximum.', 'Apuestas de mesa: solo las fichas que tienes frente a ti cuando empieza la mano se pueden jugar. Puedes agregar fichas entre manos, hasta el máximo.'],
    },
    4: {
      type: 'choice',
      prompt: ['When should you hand money to the dealer or chip runner?', '¿Cuándo debes entregar dinero al crupier o al chip runner?'],
      options: [['a', 'Only between hands', 'Solo entre manos'], ['b', 'Whenever you are short', 'Cuando te falten fichas'], ['c', 'During the flop betting', 'Durante las apuestas del flop']],
      answer: 'a',
      explain: ['Hand over money only between hands, never while a pot is being played, and stay within the posted buy-in range.', 'Entrega el dinero solo entre manos, nunca mientras se juega un bote, y mantente dentro del rango de buy-in anunciado.'],
    },
    5: {
      type: 'choice',
      prompt: ['You have stacks of 1s, 5s and some 25s. Which chips go where they are easy to see?', 'Tienes columnas de 1, de 5 y algunas de 25. ¿Qué fichas van donde se vean con facilidad?'],
      options: [['a', 'The 25s', 'Las de 25'], ['b', 'The 1s', 'Las de 1'], ['c', 'It does not matter', 'Da igual']],
      answer: 'a',
      explain: ['Stack your chips so the highest-value ones are easy to see.', 'Acomoda tus fichas para que las de mayor valor se vean con facilidad.'],
    },
    6: {
      type: 'choice',
      prompt: ['The dealer asks, “Do you want to post, or wait for the big blind?” What does posting mean here?', 'El crupier pregunta: “¿Quieres poner la ciega o esperar a la ciega grande?”. ¿Qué significa aquí poner la ciega?'],
      options: [['a', 'Put in a blind now to get cards this hand', 'Poner una ciega ahora para recibir cartas en esta mano'], ['b', 'Buy more chips from the dealer', 'Comprar más fichas al crupier'], ['c', 'Sit out until the button passes', 'Quedarte fuera hasta que pase el botón']],
      answer: 'a',
      explain: ['Posting means putting in a blind right away so you are dealt in now. Waiting means sitting out until the big blind reaches your seat.', 'Poner la ciega significa poner una ciega de inmediato para que te repartan ya. Esperar significa quedarte fuera hasta que la ciega grande llegue a tu asiento.'],
      wrong: {
        b: ['Buying chips is separate. Posting is about paying a blind to get cards sooner.', 'Comprar fichas es otra cosa. Poner la ciega es pagar una ciega para recibir cartas antes.'],
        c: ['Sitting out is the waiting choice, the opposite of posting.', 'Quedarte fuera es la opción de esperar, lo contrario de poner la ciega.'],
      },
    },
    7: {
      type: 'scenario',
      scenario: { note: ['You just sat down at 1/2. The dealer asks, “Post now, or wait for the big blind?”', 'Te acabas de sentar en 1/2. El crupier pregunta: “¿Pones ahora o esperas a la ciega grande?”.'] },
      prompt: ['As a beginner, what is your best choice?', 'Como principiante, ¿cuál es tu mejor opción?'],
      options: [['a', 'Wait for the big blind', 'Esperar a la ciega grande'], ['b', 'Post now', 'Poner ahora']],
      answer: 'a',
      explain: ['Waiting costs nothing and gives you a few hands to watch the table. Posting now costs an extra 2 you would not otherwise pay.', 'Esperar no cuesta nada y te da unas manos para observar la mesa. Poner ahora cuesta 2 extra que de otro modo no pagarías.'],
      wrong: {
        b: ['Posting costs one big blind, and your normal blinds still come around later.', 'Poner cuesta una ciega grande, y tus ciegas normales igual llegan después.'],
      },
    },
    8: {
      type: 'scenario',
      scenario: { note: ['The only open seat is between the button and the small blind.', 'El único asiento libre está entre el botón y la ciega pequeña.'] },
      prompt: ['In most rooms, when do you get your first hand?', 'En la mayoría de las salas, ¿cuándo recibes tu primera mano?'],
      options: [['a', 'After the button passes you', 'Cuando el botón te haya pasado'], ['b', 'Right away, on the next deal', 'De inmediato, en el siguiente reparto']],
      answer: 'a',
      explain: ['Most rooms make a player seated between the button and the small blind wait until the button has passed. Rooms differ, so ask the dealer.', 'La mayoría de las salas hacen esperar a quien se sienta entre el botón y la ciega pequeña hasta que el botón haya pasado. Las reglas varían según la sala, así que pregúntale al crupier.'],
    },
    9: {
      type: 'choice',
      prompt: ['While you wait for the big blind, what is the most useful thing to do?', 'Mientras esperas a la ciega grande, ¿qué es lo más útil que puedes hacer?'],
      options: [['a', 'Notice who plays many hands', 'Notar quién juega muchas manos'], ['b', 'Look at your phone', 'Mirar tu teléfono'], ['c', 'Chat about live hands', 'Hablar de las manos en juego']],
      answer: 'a',
      explain: ['Use the hands you sit out to notice who plays many hands and who plays few.', 'Usa las manos que te quedas fuera para notar quién juega muchas manos y quién juega pocas.'],
    },
    10: {
      type: 'order',
      prompt: ['Put your first minutes at the table in order.', 'Ordena tus primeros minutos en la mesa.'],
      options: [['a', 'Ask about waiting for the big blind', 'Preguntar si puedes esperar a la ciega grande'], ['b', 'The floor shows you a seat', 'El floor te muestra un asiento'], ['c', 'Get your first hand in the big blind', 'Recibir tu primera mano en la ciega grande']],
      answer: ['b', 'a', 'c'],
      explain: ['Take the seat, ask the dealer whether you can wait for the big blind, then get your first hand when the big blind reaches you.', 'Ocupa el asiento, pregúntale al crupier si puedes esperar a la ciega grande y recibe tu primera mano cuando la ciega grande llegue a ti.'],
    },
  },

  'stack-and-count-chips': {
    0: {
      type: 'scenario',
      scenario: { note: ['You counted one column of twenty 5 chips: it is worth 100. A second column of 5s is exactly the same height.', 'Contaste una columna de veinte fichas de 5: vale 100. Una segunda columna de fichas de 5 tiene exactamente la misma altura.'] },
      prompt: ['What is the second column worth?', '¿Cuánto vale la segunda columna?'],
      options: [['a', '100', '100'], ['b', '20', '20'], ['c', '50', '50']],
      answer: 'a',
      explain: ['Matching chips stacked to the same height hold the same count, so a counted column of twenty lets you value the next one at a glance: 100.', 'Las fichas iguales apiladas a la misma altura tienen la misma cantidad, así que una columna contada de veinte te permite valorar la siguiente de un vistazo: 100.'],
      wrong: {
        b: ['20 is the number of chips. Each chip is worth 5, so the column is worth 100.', '20 es la cantidad de fichas. Cada ficha vale 5, así que la columna vale 100.'],
        c: ['Same height means the same twenty chips, not half as many.', 'La misma altura significa las mismas veinte fichas, no la mitad.'],
      },
    },
    1: {
      type: 'scenario',
      scenario: { note: ['Your red 5s: one full column of 20 chips, and next to it a column exactly half as tall.', 'Tus fichas rojas de 5: una columna completa de 20 fichas y, a su lado, una columna exactamente de la mitad de altura.'] },
      prompt: ['What are your red 5s worth in all?', '¿Cuánto valen en total tus fichas rojas de 5?'],
      options: [['a', '150', '150'], ['b', '200', '200'], ['c', '125', '125']],
      answer: 'a',
      explain: ['A full column of 5s is 100. Half a column is 10 chips, worth 50. Together they make 150.', 'Una columna completa de 5 vale 100. Media columna son 10 fichas, que valen 50. Juntas suman 150.'],
      wrong: {
        b: ['That counts two full columns. The second column is only half as tall: 10 chips, worth 50.', 'Eso cuenta dos columnas completas. La segunda columna mide solo la mitad: 10 fichas, que valen 50.'],
        c: ['Five chips would be 25, but a half column is 10 chips: 50. The total is 150.', 'Cinco fichas serían 25, pero media columna son 10 fichas: 50. El total es 150.'],
      },
    },
    2: {
      type: 'scenario',
      scenario: { note: ['Your stack: two full columns of green 25s and one full column of red 5s, all at 20 chips each.', 'Tu stack: dos columnas completas de fichas verdes de 25 y una columna completa de rojas de 5, todas de 20 fichas.'] },
      prompt: ['How much is your stack worth?', '¿Cuánto vale tu stack?'],
      options: [['a', '1,100', '1.100'], ['b', '1,000', '1.000'], ['c', '600', '600']],
      answer: 'a',
      explain: ['A full column of 25s is 20 × 25 = 500, so two are 1,000. A column of 5s is 20 × 5 = 100. Total: 1,100.', 'Una columna completa de 25 es 20 × 25 = 500, así que dos son 1.000. Una columna de 5 es 20 × 5 = 100. Total: 1.100.'],
      wrong: {
        b: ['That counts the two green columns but forgets the red column of 5s, worth 100.', 'Eso cuenta las dos columnas verdes pero olvida la columna roja de 5, que vale 100.'],
        c: ['Only one green column is 500. You have two, worth 1,000.', 'Solo una columna verde son 500. Tienes dos, que valen 1.000.'],
      },
    },
    3: {
      type: 'choice',
      prompt: ['Why keep a few loose small chips to one side?', '¿Por qué dejar unas cuantas fichas pequeñas sueltas a un lado?'],
      options: [['a', 'For blinds, tips and small bets', 'Para ciegas, propinas y apuestas pequeñas'], ['b', 'To hide your stack size', 'Para ocultar tu stack'], ['c', 'To color up later', 'Para cambiarlas después']],
      answer: 'a',
      explain: ['Loose small chips cover blinds, tips and small bets, so you do not have to break up full columns.', 'Las fichas pequeñas sueltas cubren ciegas, propinas y apuestas pequeñas, así no tienes que deshacer columnas completas.'],
    },
    4: {
      type: 'truefalse',
      prompt: ['At a live table, the best way to know the pot is to count the pile in the middle.', 'En una mesa en vivo, la mejor forma de saber el bote es contar el montón del centro.'],
      options: TF,
      answer: 'f',
      explain: ['Do not try to count the pile. Add up each betting round as it closes.', 'No intentes contar el montón. Suma cada ronda de apuestas cuando se cierra.'],
    },
    5: {
      type: 'scenario',
      scenario: { note: ['1/2 game. The button raises to 8, the small blind folds and the big blind calls. On the flop the big blind checks, the button bets 10 and the big blind calls.', 'Partida de 1/2. El botón sube a 8, la ciega pequeña se retira y la ciega grande iguala. En el flop la ciega grande pasa, el botón apuesta 10 y la ciega grande iguala.'] },
      prompt: ['About how much goes to the turn?', '¿Cuánto llega aproximadamente al turn?'],
      options: [['a', '37', '37'], ['b', '36', '36'], ['c', '27', '27']],
      answer: 'a',
      explain: ['Before the flop: 8 + 8 + 1 from the small blind = 17. The flop adds 10 + 10 = 20, so 37 goes to the turn.', 'Antes del flop: 8 + 8 + 1 de la ciega pequeña = 17. El flop suma 10 + 10 = 20, así que llegan 37 al turn.'],
      wrong: {
        b: ['Do not forget the small blind’s 1 chip, which stays in the pot after the fold.', 'No olvides la ficha de 1 de la ciega pequeña, que se queda en el bote tras retirarse.'],
        c: ['Both players put 10 in on the flop, adding 20, not 10.', 'Los dos jugadores pusieron 10 en el flop, lo que suma 20, no 10.'],
      },
    },
    6: {
      type: 'order',
      prompt: ['Order how you track the pot through a hand.', 'Ordena cómo llevas la cuenta del bote durante una mano.'],
      options: [['a', 'Add the flop bets', 'Sumar las apuestas del flop'], ['b', 'Add the turn bets', 'Sumar las apuestas del turn'], ['c', 'Total the betting before the flop', 'Sumar las apuestas antes del flop']],
      answer: ['c', 'a', 'b'],
      explain: ['Track the pot by adding each round as it closes: before the flop, then the flop bets, then the turn bets.', 'Lleva la cuenta del bote sumando cada ronda cuando se cierra: antes del flop, luego las apuestas del flop, luego las del turn.'],
    },
    7: {
      type: 'choice',
      prompt: ['In which game will the dealer tell you the pot size, because it sets the largest bet allowed?', '¿En qué juego te dice el crupier el tamaño del bote, porque fija la apuesta máxima permitida?'],
      options: [['a', 'Pot-Limit Omaha', 'Pot-Limit Omaha'], ['b', 'No-Limit Hold’em', 'No-Limit Hold’em']],
      answer: 'a',
      explain: ['In pot-limit games the pot sets the maximum bet, so the dealer tells you its size. In no-limit, many rooms will not count it for you.', 'En los juegos con límite de bote, el bote fija la apuesta máxima, así que el crupier te dice su tamaño. En no-limit, muchas salas no te lo cuentan.'],
      wrong: {
        b: ['In no-limit games many rooms will not count the pot, though you can ask the dealer to spread the chips.', 'En los juegos no-limit muchas salas no cuentan el bote, aunque puedes pedirle al crupier que extienda las fichas.'],
      },
    },
    8: {
      type: 'scenario',
      scenario: { note: ['Between hands, your stack is cluttered with forty 1 chips. You ask the dealer to “color up.”', 'Entre manos, tu stack está lleno de cuarenta fichas de 1. Le pides al crupier que te haga “color up”.'] },
      prompt: ['What will the dealer do?', '¿Qué hará el crupier?'],
      options: [['a', 'Swap them for fewer, larger chips', 'Cambiarlas por menos fichas más grandes'], ['b', 'Cash them out for you', 'Cobrarlas por ti'], ['c', 'Add them to the pot', 'Agregarlas al bote']],
      answer: 'a',
      explain: ['Coloring up swaps small chips for fewer larger chips of the same total, such as forty 1s for eight 5s, still worth 40.', 'Cambiar a fichas de mayor valor cambia fichas pequeñas por menos fichas grandes del mismo total, como cuarenta de 1 por ocho de 5, que siguen valiendo 40.'],
    },
    9: {
      type: 'multi',
      prompt: ['Tap every true statement about leaving a game.', 'Toca cada afirmación verdadera sobre dejar una partida.'],
      options: [
        ['a', 'Finish the hand before leaving', 'Termina la mano antes de irte'],
        ['b', 'Take all your chips to the cage', 'Lleva todas tus fichas a la caja'],
        ['c', 'Tournament chips cash out at the cage', 'Las fichas de torneo se cobran en la caja'],
      ],
      answer: ['a', 'b'],
      explain: ['Finish the hand, rack all your chips and exchange them at the cage. Tournament chips have no cash value.', 'Termina la mano, pon todas tus fichas en el rack y cámbialas en la caja. Las fichas de torneo no tienen valor en efectivo.'],
      wrong: {
        c: ['Tournament chips cannot be cashed in. Any prize follows the payout list.', 'Las fichas de torneo no se pueden cambiar por dinero. Cualquier premio sigue la tabla de pagos.'],
      },
    },
    10: {
      type: 'truefalse',
      prompt: ['You can ask the dealer to color up your chips in the middle of a hand.', 'Puedes pedirle al crupier que te cambie a fichas de mayor valor en plena mano.'],
      options: TF,
      answer: 'f',
      explain: ['Color up between hands when your stack gets cluttered, never while a hand is being played.', 'Cambia a fichas de mayor valor entre manos cuando tu stack se llene, nunca mientras se juega una mano.'],
    },
    11: {
      type: 'scenario',
      scenario: { note: ['Your stack: twenty 5 chips, one 25 chip and four 1 chips.', 'Tu stack: veinte fichas de 5, una ficha de 25 y cuatro fichas de 1.'] },
      prompt: ['What is your stack worth?', '¿Cuánto vale tu stack?'],
      options: [['a', '129', '129'], ['b', '125', '125'], ['c', '49', '49']],
      answer: 'a',
      explain: ['Twenty 5s are a full column worth 100, plus 25, plus 4, for 129. Keep the 25 visible.', 'Veinte fichas de 5 son una columna completa que vale 100, más 25, más 4, en total 129. Mantén a la vista la ficha de 25.'],
      wrong: {
        b: ['You left out the four 1 chips.', 'Dejaste fuera las cuatro fichas de 1.'],
        c: ['Twenty 5 chips are worth 100, not 20.', 'Veinte fichas de 5 valen 100, no 20.'],
      },
    },
  },

  'optional-rules': {
    0: {
      type: 'choice',
      prompt: ['Your table offers an extra blind, a second board and a special pot. When should you ask how they work?', 'Tu mesa ofrece una ciega extra, un segundo board y un bote especial. ¿Cuándo debes preguntar cómo funcionan?'],
      options: [['a', 'Before the deal', 'Antes del reparto'], ['b', 'After you look at your cards', 'Después de ver tus cartas'], ['c', 'At showdown', 'En el showdown']],
      answer: 'a',
      explain: ['Ask the dealer how an optional rule works and whether you have a choice before the cards are dealt.', 'Pregúntale al crupier cómo funciona una regla opcional y si tienes opción antes de que se repartan las cartas.'],
      wrong: {
        b: ['Some choices, like an extra blind, are made before you see your cards. Ask first.', 'Algunas decisiones, como una ciega extra, se toman antes de ver tus cartas. Pregunta primero.'],
        c: ['By showdown it is too late to choose. Ask before the deal.', 'En el showdown ya es tarde para elegir. Pregunta antes del reparto.'],
      },
    },
    1: {
      type: 'scenario',
      scenario: { position: ['Under the gun', 'Under the gun (UTG)'], note: ['1/3 game. You decide to post a straddle before the cards are dealt.', 'Partida de 1/3. Decides poner un straddle antes de que se repartan las cartas.'] },
      prompt: ['What is a usual straddle here, and when do you act before the flop?', '¿Cuál es un straddle normal aquí y cuándo actúas antes del flop?'],
      options: [['a', '6, and you act last', '6, y actúas último'], ['b', '6, and you act first', '6, y actúas primero'], ['c', '3, and you act last', '3, y actúas último']],
      answer: 'a',
      explain: ['A straddle is usually twice the big blind, so 6 at 1/3, and the straddler acts last before the flop. This table makes it optional.', 'El straddle suele ser el doble de la ciega grande, así que 6 en 1/3, y quien lo hace actúa último antes del flop. En esta mesa es opcional.'],
      wrong: {
        b: ['The straddler acts last before the flop, not first.', 'Quien hace el straddle actúa último antes del flop, no primero.'],
        c: ['3 is the big blind itself. A straddle is usually twice that.', '3 es la propia ciega grande. El straddle suele ser el doble.'],
      },
    },
    2: {
      type: 'scenario',
      scenario: { position: ['Big blind', 'Ciega grande'], heroCards: ['As', 'Ad'], note: ['Everyone folds to the small blind, who offers to chop. You always chop.', 'Todos se retiran hasta la ciega pequeña, que ofrece hacer chop. Tú siempre haces chop.'] },
      prompt: ['You look down at pocket aces. What do you do?', 'Ves que tienes ases en mano. ¿Qué haces?'],
      options: [['a', 'Chop, as you always do', 'Hacer chop, como siempre'], ['b', 'Refuse because you hold aces', 'Negarte porque tienes ases']],
      answer: 'a',
      explain: ['Be consistent: always chop or never chop. Refusing only when you hold aces is poor etiquette.', 'Sé coherente: siempre chop o nunca. Negarte solo cuando tienes ases es mala etiqueta.'],
      wrong: {
        b: ['Changing your policy based on your cards is exactly the poor etiquette the lesson warns about.', 'Cambiar tu política según tus cartas es justo la mala etiqueta de la que avisa la lección.'],
      },
    },
    3: {
      type: 'truefalse',
      prompt: ['In a game with an optional straddle, the under-the-gun player must post it.', 'Si el straddle es opcional, el jugador under the gun tiene que ponerlo.'],
      options: TF,
      answer: 'f',
      explain: ['You can decline an optional straddle. Check before joining because some games require it.', 'Puedes rechazar un straddle opcional. Consulta las reglas porque en algunas partidas es obligatorio.'],
    },
    4: {
      type: 'choice',
      prompt: ['Two players all in before the river agree to run it twice. What does that change?', 'Dos jugadores all-in antes del river acuerdan correrla dos veces. ¿Qué cambia eso?'],
      options: [['a', 'Results get less all-or-nothing', 'El resultado es menos de todo o nada'], ['b', 'Who is the favorite', 'Quién es favorito'], ['c', 'How much each wins on average', 'Cuánto gana cada uno en promedio']],
      answer: 'a',
      explain: ['Each run awards half the pot. It does not change who is favored or the average result; it only makes one result less all-or-nothing.', 'Cada reparto entrega la mitad del bote. No cambia quién es favorito ni el resultado promedio; solo hace que un resultado sea menos de todo o nada.'],
      wrong: {
        b: ['The cards each player holds are the same, so the favorite does not change.', 'Las cartas de cada jugador son las mismas, así que el favorito no cambia.'],
        c: ['Over many hands, each player wins the same amount on average either way.', 'A lo largo de muchas manos, cada jugador gana lo mismo en promedio de las dos formas.'],
      },
    },
    5: {
      type: 'scenario',
      scenario: { pot: 60, note: ['1/2 game. Six players each put in 5 big blinds (10) for a bomb pot with two boards. You win one board and lose the other.', 'Partida de 1/2. Seis jugadores ponen 5 ciegas grandes (10) cada uno para un bomb pot con dos boards. Ganas un board y pierdes el otro.'] },
      prompt: ['How much of the 60 pot do you win?', '¿Cuánto del bote de 60 ganas?'],
      options: [['a', '30', '30'], ['b', '60', '60'], ['c', '10', '10']],
      answer: 'a',
      explain: ['With two boards the pot is split between them, so winning one board wins only half: 30.', 'Con dos boards el bote se divide entre ellos, así que ganar un board gana solo la mitad: 30.'],
      wrong: {
        b: ['You would need to win both boards to take the whole 60.', 'Tendrías que ganar los dos boards para llevarte los 60.'],
        c: ['10 is only your own contribution. One board is worth half the pot.', '10 es solo tu propio aporte. Un board vale la mitad del bote.'],
      },
    },
    6: {
      type: 'multi',
      prompt: ['Tap every true statement.', 'Toca cada afirmación verdadera.'],
      options: [
        ['a', 'Running it twice: same average', 'Correrla dos veces: mismo promedio'],
        ['b', 'Running it twice: smaller swings', 'Correrla dos veces: menos oscilación'],
        ['c', 'Bomb pot: one pair is usually enough', 'Bomb pot: un par suele bastar'],
      ],
      answer: ['a', 'b'],
      explain: ['Running it twice keeps your average result the same and shrinks the swings. In a bomb pot everyone sees the flop, so it takes a strong hand.', 'Correrla dos veces mantiene igual tu resultado promedio y reduce las oscilaciones. En un bomb pot todos ven el flop, así que hace falta una mano fuerte.'],
      wrong: {
        c: ['With so many players in, one pair is rarely strong enough to play a big pot.', 'Con tantos jugadores dentro, un solo par rara vez es lo bastante fuerte para jugar un bote grande.'],
      },
    },
    7: {
      type: 'choice',
      prompt: ['A player asks to run it twice. What is your first step?', 'Un jugador pide correrla dos veces. ¿Cuál es tu primer paso?'],
      options: [['a', 'Ask the dealer how it works here', 'Preguntar al crupier cómo funciona aquí'], ['b', 'Agree right away', 'Aceptar de inmediato'], ['c', 'Muck your cards', 'Tirar tus cartas']],
      answer: 'a',
      explain: ['Ask the dealer what running it twice means for this pot and who needs to agree before you decide.', 'Pregúntale al crupier qué significa correrla dos veces para este bote y quién tiene que estar de acuerdo antes de decidir.'],
    },
  },

  'rehearse-first-session': {
    0: {
      type: 'multi',
      prompt: ['In a practice hand, tap everything to find before you tap an action.', 'En una mano de práctica, toca todo lo que debes encontrar antes de tocar una acción.'],
      options: [['a', 'Your two cards', 'Tus dos cartas'], ['b', 'The dealer button', 'El botón del crupier'], ['c', 'The amount to call', 'La cantidad para igualar'], ['d', 'Who won the last hand', 'Quién ganó la mano anterior']],
      answer: ['a', 'b', 'c'],
      explain: ['Find your cards, the button and the amount to call, one at a time. Rehearsing these with play credits makes them automatic before your first live session.', 'Encuentra tus cartas, el botón y la cantidad para igualar, uno a la vez. Ensayarlos con créditos de juego los vuelve automáticos antes de tu primera sesión en vivo.'],
      wrong: {
        d: ['The last hand is over. Your decision depends on this hand: your cards, your position and the price.', 'La mano anterior ya terminó. Tu decisión depende de esta mano: tus cartas, tu posición y el precio.'],
      },
    },
    1: {
      type: 'choice',
      prompt: ['At a six-player table, the dealer button sits one seat to your right. What is your position?', 'En una mesa de seis jugadores, el botón del crupier está un asiento a tu derecha. ¿Cuál es tu posición?'],
      options: [['a', 'Small blind', 'Ciega pequeña'], ['b', 'Big blind', 'Ciega grande'], ['c', 'Button', 'Botón']],
      answer: 'a',
      explain: ['Play moves clockwise from the button, so the seat just to its left, yours, is the small blind.', 'El juego avanza en el sentido de las agujas del reloj desde el botón, así que el asiento justo a su izquierda, el tuyo, es la ciega pequeña.'],
      wrong: {
        b: ['The big blind is two seats to the left of the button.', 'La ciega grande está dos asientos a la izquierda del botón.'],
        c: ['The button is the seat to your right, not yours.', 'El botón es el asiento a tu derecha, no el tuyo.'],
      },
    },
    2: {
      type: 'choice',
      prompt: ['Why find the button before you act?', '¿Por qué buscar el botón antes de actuar?'],
      options: [['a', 'It shows where you act', 'Muestra dónde actúas'], ['b', 'It shows the pot size', 'Muestra el tamaño del bote'], ['c', 'It shows your cards', 'Muestra tus cartas']],
      answer: 'a',
      explain: ['Identify your own two cards, then find the button to work out where you act in the hand.', 'Identifica tus dos cartas y luego encuentra el botón para saber dónde actúas en la mano.'],
    },
    3: {
      type: 'scenario',
      scenario: { position: ['Small blind', 'Ciega pequeña'], note: ['You posted 1 as the small blind. The big blind is 2 and the button raises to 8.', 'Pusiste 1 como ciega pequeña. La ciega grande es de 2 y el botón sube a 8.'] },
      prompt: ['How much more does a call cost you?', '¿Cuánto más te cuesta igualar?'],
      options: [['a', '7', '7'], ['b', '8', '8'], ['c', '6', '6']],
      answer: 'a',
      explain: ['Your posted chip counts, so a call is 8 minus the 1 you already put in: 7 more.', 'La ficha que pusiste cuenta, así que igualar es 8 menos el 1 que ya pusiste: 7 más.'],
      wrong: {
        b: ['8 is the total bet, but your posted 1 already counts toward it.', '8 es la apuesta total, pero tu ficha de 1 ya cuenta.'],
        c: ['That subtracts the big blind’s 2, but only your own chips in this round count. You put in 1.', 'Eso resta los 2 de la ciega grande, pero solo cuentan tus propias fichas en esta ronda. Tú pusiste 1.'],
      },
    },
    4: {
      type: 'scenario',
      scenario: { position: ['Big blind', 'Ciega grande'], note: ['You posted 2 as the big blind. The cutoff raises to 7, and everyone else folds to you.', 'Pusiste 2 como ciega grande. El cutoff sube a 7 y todos los demás se retiran hasta ti.'] },
      prompt: ['What is the price of your call?', '¿Cuál es el precio de tu call?'],
      options: [['a', '5', '5'], ['b', '7', '7'], ['c', '9', '9']],
      answer: 'a',
      explain: ['The price of a call is the current bet minus what you already put in this round: 7 minus 2 is 5.', 'El precio de un call es la apuesta actual menos lo que ya pusiste en esta ronda: 7 menos 2 es 5.'],
      wrong: {
        b: ['Your big blind of 2 already counts toward the 7.', 'Tu ciega grande de 2 ya cuenta para los 7.'],
        c: ['You subtract what you have in, not add it.', 'Se resta lo que ya pusiste, no se suma.'],
      },
    },
    5: {
      type: 'order',
      prompt: ['Put your first cardroom visit in order.', 'Ordena tu primera visita a una sala de póker.'],
      options: [['a', 'Buy chips and wait for the big blind', 'Comprar fichas y esperar la ciega grande'], ['b', 'Check the game and the waiting list', 'Revisar el juego y la lista de espera'], ['c', 'Rack your chips and cash out', 'Guardar tus fichas en el rack y cobrar'], ['d', 'Check in at the desk', 'Registrarte en el mostrador']],
      answer: ['b', 'd', 'a', 'c'],
      explain: ['Check the game before you go, check in when you arrive, buy chips and wait for the big blind, and cash out at the cage when you leave. Rehearse each step with play credits first.', 'Revisa el juego antes de salir, regístrate al llegar, compra fichas y espera la ciega grande, y cobra en la caja al irte. Ensaya cada paso primero con créditos de juego.'],
    },
    6: {
      type: 'multi',
      prompt: ['Tap each item on your before-you-go list.', 'Toca cada punto de tu lista antes de ir.'],
      options: [
        ['a', 'Meet the age rule; pack photo ID', 'Cumplir la edad; llevar identificación'],
        ['b', 'Check the game is NLHE and the blinds', 'Comprobar que es NLHE y las ciegas'],
        ['c', 'Check the buy-in and waiting list', 'Revisar el buy-in y la lista de espera'],
        ['d', 'Plan to straddle every orbit', 'Planear hacer straddle cada vuelta'],
      ],
      answer: ['a', 'b', 'c'],
      explain: ['Before you go: meet the minimum age for the venue and location, pack photo ID, and check the game, blinds, buy-in and waiting list.', 'Antes de ir: cumple la edad mínima de la sala y la ley local, lleva identificación con foto y revisa el juego, las ciegas, el buy-in y la lista de espera.'],
      wrong: {
        d: ['Check the straddle rules before joining. You may decline an optional straddle.', 'Pregunta por las reglas del straddle. Si es opcional, puedes rechazarlo.'],
      },
    },
    7: {
      type: 'order',
      prompt: ['Put your arrival steps in order.', 'Ordena tus pasos al llegar.'],
      options: [['a', 'Buy chips', 'Comprar fichas'], ['b', 'Wait for the big blind', 'Esperar a la ciega grande'], ['c', 'Check in at the desk', 'Registrarte en el mostrador']],
      answer: ['c', 'a', 'b'],
      explain: ['Arrive: check in at the desk, buy chips and wait for the big blind.', 'Al llegar: regístrate en el mostrador, compra fichas y espera a la ciega grande.'],
    },
    8: {
      type: 'choice',
      prompt: ['You are ready to leave the game. What do you do?', 'Estás listo para dejar la partida. ¿Qué haces?'],
      options: [['a', 'Rack chips after the hand; cash at the cage', 'Rack tras la mano; cobrar en la caja'], ['b', 'Leave mid-hand with your chips', 'Irte en plena mano con tus fichas'], ['c', 'Leave your chips on the table', 'Dejar tus fichas en la mesa']],
      answer: 'a',
      explain: ['Leaving: rack your chips after a hand ends and cash them at the cage.', 'Al irte: pon tus fichas en el rack después de que termine una mano y cámbialas en la caja.'],
    },
    9: {
      type: 'order',
      prompt: ['In a practice hand, put these steps in order.', 'En una mano de práctica, ordena estos pasos.'],
      options: [['a', 'Read the amount to call', 'Leer la cantidad para igualar'], ['b', 'Find your private cards', 'Encontrar tus cartas propias'], ['c', 'Review after the hand', 'Repasar al terminar la mano'], ['d', 'Find the button', 'Encontrar el botón']],
      answer: ['b', 'd', 'a', 'c'],
      explain: ['Find your private cards, the button and the amount to call before deciding. Review strategy after the hand.', 'Encuentra tus cartas propias, el botón y la cantidad para igualar antes de decidir. Repasa la estrategia al terminar la mano.'],
    },
  },
};

function pick(value, lang) {
  return Array.isArray(value) ? value[lang === 'es' ? 1 : 0] : value;
}

function buildActivity(spec, lang) {
  const activity = { type: spec.type, prompt: pick(spec.prompt, lang) };
  if (spec.scenario) {
    const s = spec.scenario;
    const scenario = {};
    if (s.position) scenario.position = pick(s.position, lang);
    for (const key of ['heroCards', 'board', 'villainCards']) if (s[key]) scenario[key] = [...s[key]];
    for (const key of ['pot', 'toCall', 'stack']) if (typeof s[key] === 'number') scenario[key] = s[key];
    if (s.note) scenario.note = pick(s.note, lang);
    activity.scenario = scenario;
  }
  activity.options = spec.options.map(([id, en, es, cards]) => {
    const option = { id, label: lang === 'es' ? es : en };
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

export const AUTHORED_ACTIVITIES = Object.fromEntries(
  Object.entries(SPECS).map(([lessonId, pages]) => [
    lessonId,
    Object.fromEntries(
      Object.entries(pages).map(([pageIndex, spec]) => [
        pageIndex,
        { en: buildActivity(spec, 'en'), es: buildActivity(spec, 'es') },
      ]),
    ),
  ]),
);

export default AUTHORED_ACTIVITIES;
