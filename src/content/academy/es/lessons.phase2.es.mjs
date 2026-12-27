/**
 * POKER ACADEMY, PHASE 2 LESSONS IN SPANISH (LINGO, REGLAS Y ETIQUETA)
 * ===========================================================================
 * Spanish text for the 20 Phase 2 lessons (Courses 2.1 to 2.4), keyed by the
 * topic keys of src/content/academy/lessonRegistry.mjs, in course order.
 * Each entry mirrors the translatable strings of the English lesson in
 * src/content/academy/phases/phase2.js plus its transfer example from
 * src/content/academy/transferExamples.js: same keys, same array lengths,
 * same order. Card codes, numbers, chip amounts and ids are never changed.
 * Non-string data (cards, seats, chip denominations, hrefs) stays in English
 * source and is not repeated here.
 *
 * Register: neutral Latin American Spanish, "tú" form, with the cardroom
 * vocabulary Spanish-speaking players hear in US and Latin American rooms
 * (ciega grande, botón, crupier, apuesta verbal, lista de espera, rake o
 * comisión de la casa, propina al crupier). Standard poker English that
 * Spanish players use as is (flop, turn, river, all-in, check) is kept.
 * ===========================================================================
 */

export const LESSONS_ES_PHASE_2 = Object.freeze({
  // ─── CURSO 2.1: PALABRAS QUE VAS A ESCUCHAR ─────────────────────────────
  'read-a-hand-name': {
    headline: 'Lee el nombre de una mano',
    summary:
      'AK significa as y rey. Escribe AKs cuando las dos cartas son del mismo palo y AKo cuando sus palos son distintos. AA significa dos ases.',
    workedExample:
      'KQs significa rey y reina del mismo palo. KQo significa rey y reina de palos distintos. En los dos casos los valores son rey y reina.',
    sections: [
      {
        heading: 'Cómo escriben los jugadores las manos iniciales',
        paragraphs: [
          'En la Fase 1 aprendiste a leer cada carta. Ahora vas a aprender las palabras que usan los jugadores para hablar de ellas. En lugar de decir “reina de picas y jota de diamantes”, los jugadores escriben los dos valores, primero el más alto, y añaden una letra minúscula: “s” cuando las dos cartas son del mismo palo (suited) y “o” cuando los palos son distintos (offsuit). Un par en mano (pocket pair), como JJ, no lleva letra, porque dos cartas del mismo valor siempre tienen palos distintos.',
          'El diez se escribe T, así que rey-diez del mismo palo es KTs y as-diez de distinto palo es ATo. Cada versión exacta de dos cartas de una mano se llama combinación (combo). Contar combos te dice qué tan común es una mano.',
        ],
        bullets: [
          'AKs: as-rey del mismo palo (suited). Tiene 4 combos, uno en cada palo: picas, corazones, diamantes y tréboles.',
          'QJo: reina-jota de distinto palo (offsuit). Tiene 12 combos, el triple que QJs.',
          'JJ, 88 y 22: pares en mano. Cada par tiene 6 combos. Puedes oír apodos como “snowmen” (muñecos de nieve) para 88 y “ducks” (patitos) para 22.',
          'AK a secas, sin letra, significa todos los as-rey: 4 del mismo palo más 12 de distinto palo, 16 combos en total.',
          'Las cartas broadway son los valores del diez al as (T, J, Q, K, A). KQs es una mano broadway del mismo palo.',
          'Un conector del mismo palo (suited connector) son dos cartas del mismo palo con valores seguidos, como 87s. Un gapper del mismo palo salta un valor, como T8s.',
        ],
        cards: {
          caption: 'Se escribe QJo: la reina va primero porque es de mayor valor, y la “o” significa que los dos palos son distintos.',
        },
      },
      {
        heading: 'Palabras para manos hechas, más algunos apodos',
        paragraphs: [
          '“Las nuts” significa la mejor mano posible con el board actual, es decir, con las cartas comunitarias que hay en la mesa. Puede cambiar cuando salen más cartas comunitarias.',
          'Top pair top kicker (TPTK), o par máximo con el mejor kicker, significa que emparejaste la carta más alta del board y tienes el mejor kicker posible, como A-Q en un board Q-8-3. Una overpair (sobrepar) es un par en mano más alto que todas las cartas del board, como Q-Q con J-7-2.',
          'También vas a oír apodos: los ases en mano son “rockets” (cohetes) o “bullets” (balas), los reyes en mano son “cowboys” (vaqueros), las reinas en mano son “ladies” (damas), as-rey es “big slick” y 7-2 de distinto palo es “the hammer” (el martillo), al que muchos llaman la peor mano inicial del Hold’em.',
        ],
        bullets: [
          'Set: un par en mano más una carta del board que hace juego. Tienes 9♠ 9♦ y el board muestra 9♥.',
          'Trips: una de tus cartas hace juego con un par que ya está en el board. Tienes K♣ y el board muestra K♦ K♥.',
          'Un set y unos trips son los dos un trío. Los nombres solo describen cómo se formó.',
        ],
      },
    ],
    keyTakeaways: [
      'Escribe primero el valor más alto, usa T para el diez y añade una letra minúscula para mismo palo (s) o distinto palo (o).',
      'Una mano del mismo palo como AKs tiene 4 combos, una de distinto palo como AKo tiene 12 y un par en mano tiene 6.',
      'Las nuts son la mejor mano posible con el board actual. Un set y unos trips son los dos un trío.',
    ],
    mythBuster: {
      myth: 'Escribir “AK” sin letra significa as-rey de distinto palo.',
      truth: 'AK a secas significa todos los as-rey: 4 combos del mismo palo más 12 de distinto palo, 16 en total. Escribe AKs o AKo cuando los palos importan.',
    },
    beginnerTrap:
      'Creer que cualquier color es las nuts. Con 9♠ 8♠ en K♠ 6♠ 2♠ tienes color, pero un jugador con dos picas, una de ellas más alta que tu nueve, como el A♠, tiene uno mejor.',
    proTip:
      'Anota las manos interesantes en forma abreviada, por ejemplo: “El botón sube con QJs a 2.5 ciegas grandes, la ciega grande iguala”. Así repasar manos es mucho más rápido.',
    quickCheck: {
      prompt: '¿Qué te dice la última letra de KQs?',
      options: [
        'Las dos cartas son picas.',
        'Las dos cartas son comunitarias.',
        'El rey y la reina son del mismo palo.',
        'Las cartas forman un par.',
      ],
      feedback: 'KQs significa que el rey y la reina comparten uno de los cuatro palos. KQo significa que sus palos son distintos.',
    },
    transferExample: {
      prompt: '¿Qué te dice JTo sobre la jota y el diez?',
      options: [
        'Palos distintos',
        'Mismo palo',
      ],
      explanation: 'JTo significa que la jota y el diez tienen palos distintos. JTs significa que comparten palo.',
      retryExample: 'La abreviatura 98s puede describir 9♥ 8♥. Los mismos valores como 9♥ 8♣ se escriben 98o porque sus palos son distintos.',
    },
  },

  'name-the-first-bets': {
    headline: 'Nombra las primeras apuestas',
    summary:
      'Un jugador que iguala la ciega grande antes de que nadie suba está haciendo limp (limpeando). Si todos se retiran hasta ti y subes, haces una subida de apertura.',
    workedExample:
      'La ciega grande es de 2 fichas. Un jugador pone 2 y luego otro sube a 8. El primer jugador hizo limp y el segundo subió.',
    sections: [
      {
        heading: 'Cómo se cuentan las apuestas antes del flop',
        paragraphs: [
          'Los jugadores numeran las apuestas antes del flop, y la ciega grande cuenta como la primera apuesta. Por eso la primera resubida se llama three-bet (se escribe 3-bet). El nombre cuenta apuestas. No dice nada del tamaño.',
        ],
        bullets: [
          'Apuesta 1, la ciega grande: la apuesta obligatoria que se pone antes de repartir las cartas.',
          'Limp: igualar solo la ciega grande cuando nadie ha subido. La Fase 3 explica por qué los jugadores fuertes suelen subir en su lugar.',
          'Subida de apertura o raise first in (RFI): subes sin que nadie haya igualado ni subido. La ciega grande cuenta como apuesta 1 y tu subida es la apuesta 2.',
          'Subida de aislamiento (isolation raise): subir después de que uno o más jugadores hicieron limp, para jugar contra menos rivales.',
          '3-bet, apuesta 3: una resubida sobre el open. Por ejemplo, el cutoff abre a 3 ciegas grandes y el botón resube a 9.',
          '4-bet, apuesta 4: una resubida sobre un 3-bet. Suele mostrar una mano muy fuerte.',
        ],
        tableHighlight: {
          note: 'Ciega grande = apuesta 1. Open del cutoff = apuesta 2. Resubida del botón = 3-bet.',
        },
      },
      {
        heading: 'Cold calls, squeezes y straddles',
        paragraphs: [
          'Tres palabras más salen en casi todas las mesas:',
        ],
        bullets: [
          'Cold call (igualar en frío): igualar una subida cuando todavía no has puesto fichas por decisión propia en esta ronda de apuestas.',
          'Squeeze: un 3-bet que se hace después de que un jugador abrió y al menos otro igualó. Por ejemplo, el hijack abre, el cutoff iguala y el botón resube.',
          'Si la sala permite el straddle en vivo, el jugador under the gun puede poner una ciega extra antes del reparto, a menudo el doble de la ciega grande. Actúa al final de la primera vuelta antes del flop. Consulta las reglas de la sala.',
        ],
      },
    ],
    keyTakeaways: [
      'Antes del flop, la ciega grande es la apuesta 1, la subida de apertura es la apuesta 2, una resubida es un 3-bet y la siguiente resubida es un 4-bet.',
      'Un limp es igualar la ciega grande sin subir. Una subida de aislamiento llega después de los limps, y un squeeze llega después de un open y un call.',
      'Un straddle es una ciega voluntaria, normalmente del doble de la ciega grande, que se pone antes del reparto.',
    ],
    mythBuster: {
      myth: 'Un “3-bet” significa apostar tres veces la ciega grande.',
      truth: 'Un 3-bet es la tercera apuesta de la ronda: la ciega grande es la primera, la subida de apertura es la segunda y la resubida es la tercera. Puede ser de cualquier tamaño legal.',
    },
    beginnerTrap:
      'Llamar “3-bet” a una subida de apertura a 3 ciegas grandes. Esa subida es el open, la segunda apuesta. Un 3-bet es la resubida que llega después.',
    proTip:
      'Cuando alguien diga que “hizo squeeze desde la ciega grande”, ya conoces la historia: un jugador abrió, al menos otro igualó y luego llegó una resubida por encima de los dos.',
    quickCheck: {
      prompt: 'La ciega grande es de 2. Sin ninguna subida todavía, un jugador solo iguala 2 antes del flop. ¿Cómo se llama eso?',
      options: [
        'Pasar (check).',
        'Hacer limp.',
        'Hacer three-bet.',
        'Ir all-in sin importar el stack.',
      ],
      feedback: 'Un limp es igualar la ciega de apertura. Una subida aumentaría el precio.',
    },
    transferExample: {
      prompt: 'Con ciegas de 1 y 3, un jugador pone 3 antes del flop sin enfrentar ninguna subida. ¿Subió?',
      options: [
        'Sí, abrió a 3',
        'No, hizo limp',
      ],
      explanation: 'Igualar la ciega grande es entrar al bote con un call.',
      retryExample: 'Con ciegas de 2 y 5, igualar 5 antes de cualquier subida es un limp. Llevar el total a 15 sería una subida de apertura.',
    },
  },

  'name-bets-after-the-flop': {
    headline: 'Nombra las apuestas después del flop',
    summary:
      'Si quien hizo la última subida antes del flop hace la primera apuesta del flop, esa apuesta se llama apuesta de continuación o c-bet.',
    workedExample:
      'Subiste antes del flop. La ciega grande igualó y ahora pasa. Si apuestas en este flop, esa apuesta es una apuesta de continuación.',
    sections: [
      {
        heading: 'Palabras para las primeras apuestas en el flop',
        paragraphs: [
          'Después del flop, varias palabras dependen de una pregunta: ¿quién hizo la última subida antes del flop? Los jugadores dicen que esa persona tiene la iniciativa de apuesta.',
        ],
        bullets: [
          'Apuesta de continuación (c-bet): el último jugador que subió antes del flop vuelve a apostar en el flop. Si quien subió actúa después de quien igualó, normalmente quien igualó pasa primero.',
          'Check-raise: un jugador pasa, un rival apuesta y luego el primer jugador sube en la misma ronda de apuestas.',
          'Donk bet: el jugador que igualó antes del flop actúa primero en el flop y apuesta hacia quien subió, antes de que este pueda hacer su c-bet.',
        ],
      },
      {
        heading: 'Palabras para el turn y el river',
        paragraphs: [
          'Tres palabras más describen lo que hacen los jugadores en las rondas de apuestas posteriores. Igual que la c-bet, cada una depende de quién tiene la iniciativa de apuesta y de quién actúa primero. Por ahora solo necesitas reconocerlas. La Fase 4 explica cuándo tiene sentido cada jugada.',
        ],
        bullets: [
          'Float: igualar una apuesta en el flop, normalmente cuando actúas último, con una mano modesta o un proyecto, con el plan de apostar más tarde si el rival pasa.',
          'Apuesta de sondeo (probe bet): el jugador que actúa primero apuesta en el turn o el river después de que quien subió originalmente pasó detrás en la ronda anterior.',
          'Barrel (disparo): apostar ronda tras ronda. Una apuesta en el flop seguida de otra en el turn es un double barrel (doble disparo). Si se suma una apuesta en el river, es un triple barrel.',
        ],
      },
    ],
    keyTakeaways: [
      'Una c-bet en el flop la hace el último jugador que subió antes del flop. En un donk bet, quien igualó apuesta antes de que actúe ese jugador.',
      'Un check-raise es pasar primero y luego subir una apuesta en la misma ronda.',
      'Un float es un call con el plan de apostar después, una apuesta de sondeo se hace sin posición después de que quien subió pasó detrás, y un barrel es apostar ronda tras ronda.',
    ],
    mythBuster: {
      myth: 'Todo donk bet es un error de principiante.',
      truth: '“Donk bet” es solo el nombre de apostar primero hacia quien subió. Algunos jugadores lo usan mal, pero en boards que favorecen las cartas de quien igualó puede ser una apuesta sensata. Juzga la situación, no la etiqueta.',
    },
    beginnerTrap:
      'Apostar en el flop, el turn y el river solo porque subiste antes del flop. Cada apuesta necesita su propia razón, y la Fase 4 te las enseña.',
    proTip:
      'Cuando un jugador que igualó antes del flop de repente te apuesta, haz una pausa y pregúntate qué manos podría tener en lugar de reaccionar en automático.',
    quickCheck: {
      prompt: 'Subiste antes del flop. Tu rival iguala y luego pasa en el flop. Tú apuestas. ¿Cómo se llama esa apuesta?',
      options: [
        'Una ciega.',
        'Una apuesta de continuación.',
        'Un limp.',
        'Un check-back.',
      ],
      feedback: 'Estás continuando la apuesta después de subir antes del flop.',
    },
    transferExample: {
      prompt: 'Igualaste antes del flop. Quien subió pasa y tú apuestas. ¿Tu apuesta es una apuesta de continuación?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'Una apuesta de continuación la hace el jugador que tomó la iniciativa de apuesta en la calle anterior.',
      retryExample: 'Mira abrió antes del flop y Alex igualó. Mira pasa en el flop y Alex apuesta. La apuesta de Alex no es una apuesta de continuación, porque Mira tenía la iniciativa desde antes del flop.',
    },
  },

  'describe-the-board': {
    headline: 'Describe el board',
    summary:
      'El board es el conjunto de cartas comunitarias. Un flop con tres palos distintos se llama rainbow (arcoíris). Los valores seguidos o los palos repetidos dan más posibilidades de formar una escalera o un color.',
    workedExample:
      'Mira un flop con un rey de corazones, un siete de tréboles y un dos de picas. Tres palos distintos forman un flop rainbow.',
    sections: [
      {
        heading: 'Describe el flop en dos palabras',
        paragraphs: [
          'Los jugadores describen las cartas comunitarias por sus palos y por lo cerca que están sus valores. Un proyecto necesita ayuda de las cartas que faltan para completar una mano.',
        ],
        bullets: [
          'Rainbow (arcoíris): tres palos distintos en el flop, como K♠ 7♦ 2♣. Para formar color hacen falta tanto el turn como el river.',
          'Two-tone (de dos palos): dos cartas de un mismo palo, como J♥ T♥ 8♣. Un jugador con dos corazones tiene cuatro corazones y necesita uno más para el color.',
          'Monotone (de un solo palo): las tres cartas del mismo palo, como Q♠ 8♠ 3♠. Un jugador con dos picas ya tiene color.',
          'Seco (dry): valores muy separados y pocos proyectos, como K♠ 7♦ 2♣. La mano que va ganando ahora suele seguir delante.',
          'Mojado (wet): valores seguidos y palos repetidos, como J♥ T♥ 8♣. Muchas cartas del turn y del river pueden cambiar quién va ganando.',
          'Brick, o blank (carta en blanco): una carta posterior que cambia poco. Carta amenazante (scare card): una carta que completa una posible escalera o color, o que empareja el board.',
        ],
        cards: {
          caption: 'Un flop rainbow: una pica, un diamante y un trébol. Con dos picas en mano, necesitarías picas en el turn y el river. Es un proyecto de color backdoor.',
        },
      },
      {
        heading: '¿Cooler o bad beat?',
        paragraphs: [
          'Dos palabras para las derrotas dolorosas se confunden todo el tiempo. Distinguirlas te ayuda a juzgar tu propio juego con justicia.',
        ],
        bullets: [
          'En un cooler se enfrentan dos manos fuertes y es difícil retirarse con la más débil. Imagina reyes contra ases en una partida de cash con stacks cortos. Perder esa mano dice poco sobre la calidad de tu decisión.',
          'Bad beat: metiste tus fichas siendo gran favorito, por ejemplo con 80% o más de probabilidad de ganar, y perdiste porque las últimas cartas ayudaron a tu rival. Ganar así desde atrás se llama suckout.',
        ],
      },
    ],
    keyTakeaways: [
      'En el flop, rainbow significa tres palos, two-tone significa dos cartas de un palo y monotone significa las tres del mismo palo.',
      'Los boards secos tienen pocos proyectos, como K-7-2 rainbow. Los mojados tienen muchos, como J-T-8 de dos palos.',
      'Un cooler es el choque de dos manos fuertes. Un bad beat es perder después de meter tus fichas siendo gran favorito.',
    ],
    mythBuster: {
      myth: 'Todo bote doloroso que pierdes es un “bad beat”.',
      truth: 'Reyes en mano contra ases en mano antes del flop es un cooler: los reyes ganan solo cerca del 18% de las veces. Perder con los ases cuando sale un rey en el river es un bad beat.',
    },
    beginnerTrap:
      'Jugar un board mojado como J♥ T♥ 8♣ igual que un board seco como K♠ 7♦ 2♣. En los boards mojados, muchas cartas del turn y del river pueden superar a un solo par.',
    proTip:
      'Di para ti dos palabras de textura cada vez que caiga un flop, como “seco rainbow” o “mojado de dos palos”. Eso pone en marcha tu análisis de la mano.',
    quickCheck: {
      prompt: 'El flop es un rey de corazones, un siete de tréboles y un dos de picas. ¿Qué describe la palabra rainbow?',
      options: [
        'Las cartas forman una escalera.',
        'Tres cartas de un mismo palo.',
        'Las tres cartas tienen palos distintos.',
        'Todos los valores son figuras.',
      ],
      feedback: 'Rainbow describe los palos. No dice nada de lo cerca que están los valores.',
    },
    transferExample: {
      prompt: 'El flop es A♦ 8♦ 3♠. ¿Es rainbow?',
      options: [
        'Sí',
        'No',
      ],
      explanation: 'Dos cartas son de diamantes. Un flop rainbow tiene tres palos distintos.',
      retryExample: 'Un flop K♠ 7♥ 2♦ es rainbow. Si cambias el 2♦ por el 2♥, el board tiene dos corazones y deja de ser rainbow.',
    },
  },

  'table-talk': {
    headline: 'Entiende el lenguaje de la mesa',
    summary:
      'Algunas palabras describen a las personas y otras describen la sala. Un jugador tight (cerrado) elige pocas manos. El muck es el montón de cartas descartadas.',
    workedExample:
      'Un jugador dice “al muck”. Se refiere al montón de cartas descartadas. Una vez que te retiras echando tus cartas a ese montón, el crupier puede retirarlas.',
    sections: [
      {
        heading: 'Cinco tipos de jugador de los que vas a oír hablar',
        paragraphs: [
          'Los jugadores describen a sus rivales con dos preguntas. ¿Juega muchas manos (loose, abierto) o pocas (tight, cerrado)? ¿Sobre todo iguala (pasivo) o sobre todo apuesta y sube (agresivo)?',
        ],
        bullets: [
          'Nit: muy cerrado. Juega muy pocas manos y solo pone apuestas grandes con cartas muy fuertes.',
          'TAG (tight-aggressive, cerrado y agresivo): juega una selección de manos y normalmente apuesta y sube con ellas. Es el estilo que construye este curso.',
          'LAG (loose-aggressive, abierto y agresivo): juega muchas manos y presiona mucho. Un LAG con habilidad es difícil de enfrentar.',
          'Calling station (loose-passive, abierto y pasivo): iguala mucho, rara vez sube y rara vez se retira.',
          'Maníaco (maniac): apuesta y sube con casi cualquier cosa.',
        ],
      },
      {
        heading: 'Palabras de la sala y del repaso de manos',
        paragraphs: [
          'Cuatro palabras más completan el Curso 2.1. La Fase 5 muestra cómo adaptarte a cada tipo de jugador; por ahora, aprende los nombres.',
        ],
        bullets: [
          'Hero y villano (villain): en el repaso de manos, “hero” es el jugador cuyas decisiones analizamos y “villano” es un rival. Ninguna de las dos palabras es un insulto.',
          'Muck: el montón de cartas retiradas junto al crupier. “Muckear” también significa retirarse, o tirar tus cartas sin mostrarlas en el showdown.',
          'Rake (comisión de la casa): la tarifa que cobra la sala de póker por organizar la partida. En la mayoría de las partidas de cash en vivo, el crupier toma un pequeño porcentaje de cada bote, hasta un máximo anunciado. Algunas salas cobran en cambio una cantidad fija por cada media hora en tu asiento, lo que se llama time. En un torneo, la tarifa forma parte del precio de entrada.',
          'VPIP (voluntarily put money in pot, dinero puesto voluntariamente en el bote): el porcentaje de manos en que un jugador decide igualar o subir antes del flop. Poner una ciega no cuenta. Un jugador cerrado puede rondar el 20%, mientras que una calling station suele estar mucho más arriba.',
        ],
      },
    ],
    keyTakeaways: [
      'Loose o tight describe cuántas manos juega un jugador. Pasivo o agresivo describe si sobre todo iguala o sobre todo apuesta y sube.',
      'Hero eres tú, villano es tu rival y el muck es el montón de cartas descartadas.',
      'El rake es la tarifa de la sala: normalmente una parte de cada bote con un tope, o un cobro por el tiempo en tu asiento.',
    ],
    mythBuster: {
      myth: 'Llamar “villano” a alguien en un repaso de manos significa que fue grosero o que hizo trampa.',
      truth: '“Hero” y “villano” son etiquetas neutrales. Solo separan tu punto de vista del de tu rival.',
    },
    beginnerTrap:
      'Etiquetar a un jugador después de una o dos manos. Observa cómo juega durante un rato antes de decidir que es un nit o un maníaco.',
    proTip:
      'Después de unos 15 minutos en una mesa, ponle a cada rival una etiqueta provisional, y cámbiala si te sorprende.',
    quickCheck: {
      prompt: 'Un crupier echa una mano retirada al muck. ¿A dónde fue?',
      options: [
        'Al montón de cartas descartadas.',
        'Al bote.',
        'De vuelta al stack del jugador.',
        'Al board como cartas comunitarias.',
      ],
      feedback: 'El muck guarda las cartas descartadas. Un jugador que se retiró ya no compite por el bote.',
    },
    transferExample: {
      prompt: 'Un jugador se retira con un rey boca abajo. ¿Alguien puede usarlo como carta comunitaria?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'Las cartas retiradas quedan fuera del juego. Solo el board compartido está disponible para todos.',
      retryExample: 'Te retiras con 4♣ antes del flop. Aunque un cuatro completaría la escalera de otro jugador, tu carta descartada nunca pasa al board.',
    },
  },

  // ─── CURSO 2.2: TU TURNO EN UNA MESA EN VIVO ────────────────────────────
  'call-with-one-chip': {
    headline: 'Iguala con una sola ficha',
    summary:
      'En una partida en vivo, poner en silencio una sola ficha de valor mayor cuando enfrentas una apuesta normalmente significa igualar (call). Para subir, di “subo” (raise) antes de mover la ficha.',
    workedExample:
      'Enfrentas una apuesta de 5 fichas. Pones en silencio una sola ficha de 25. En la mayoría de las salas en vivo eso es un call, y el crupier te devuelve 20 de cambio.',
    sections: [
      {
        heading: 'La regla que sorprende a los jugadores nuevos',
        paragraphs: [
          'El Curso 2.1 te dio las palabras. El Curso 2.2 trata de cómo jugar tu turno en una mesa en vivo para que tus fichas y tus cartas digan exactamente lo que quieres decir. Imagina una partida de 1/2. Alguien apuesta 10 en el flop. Quieres subir, así que en silencio empujas hacia adelante una ficha verde de 25. El crupier anuncia “call” y te devuelve 15.',
          'Esa es la regla de la ficha única, que se usa en casi todas las salas de póker y en las reglas estándar de torneo: cuando enfrentas una apuesta, una sola ficha puesta sin decir nada es un call, por grande que sea la ficha. Antes del flop, la ciega grande cuenta como apuesta, así que la regla también se aplica ahí.',
        ],
        bullets: [
          'Ante una apuesta de 10, una ficha de 25 en silencio es un call de 10. El crupier devuelve 15.',
          'Antes del flop en una partida de 1/2, una ficha de 5 o de 25 en silencio es un call de 2, un limp, no una subida.',
          'Para subir con una sola ficha grande, di “subo a 25” antes de que la ficha salga de tu mano.',
          'Cuando nadie ha apostado todavía en esta ronda, una ficha en silencio es una apuesta por el valor completo de esa ficha, porque no hay nada que igualar.',
        ],
        chips: [
          { label: 'Una ficha de 25 en silencio ante una apuesta de 10 es un call de 10' },
        ],
      },
      {
        heading: '¿Y si son varias fichas?',
        paragraphs: [
          'En un torneo, si pones varias fichas en silencio, imagina quitar una de menor valor. Si falta dinero para igualar, es un call. Si aún alcanza y te quedan fichas detrás, un aumento inferior a la mitad de la subida mínima es un call. Desde la mitad debes completar al menos la subida mínima. Si pusiste todo y sobraba una ficha, es all-in.',
          'La solución sencilla es no hacer adivinar nunca al crupier. Di tu acción primero, siempre.',
        ],
        bullets: [
          'Una ficha en silencio ante cualquier apuesta, incluida la ciega grande, es un call.',
          'Una ficha en silencio cuando nadie ha apostado en esta ronda es una apuesta por el valor de esa ficha.',
          'Buen hábito: di “subo a” y el total antes de que tus fichas toquen la mesa.',
        ],
      },
    ],
    keyTakeaways: [
      'Ante una apuesta, incluida la ciega grande antes del flop, si no tienes fichas apostadas delante, poner en silencio una sola ficha de mayor valor es un call.',
      'Para subir con una sola ficha grande, di “subo a” y la cantidad antes de moverla.',
      'Cuando nadie ha apostado todavía en una ronda, una ficha de al menos el mínimo puesta en silencio es una apuesta por el valor completo de esa ficha.',
    ],
    mythBuster: {
      myth: 'Si pones en silencio una ficha de 100 ante una apuesta de 5, el tamaño de la ficha deja claro que querías subir.',
      truth: 'El tamaño de la ficha no cambia nada. Ante una apuesta de 5, una sola ficha de 100 puesta en silencio es un call de 5.',
    },
    beginnerTrap:
      'Intentar subir a 5 antes del flop en una partida de 1/2 deslizando en silencio una ficha de 5. El crupier lo declara un call de 2 y te devuelve 3.',
    proTip:
      'La regla también te puede ayudar: cuando sí quieres igualar una apuesta de 15, poner en silencio una ficha de 25 es un call limpio, y el crupier te da el cambio.',
    quickCheck: {
      prompt: 'Enfrentas una apuesta de 5 y pones en silencio una ficha de 25. Según la regla habitual de la ficha única, ¿qué hiciste?',
      options: [
        'Subiste a 25.',
        'Subiste 25 más.',
        'Igualaste 5.',
        'Te retiraste.',
      ],
      feedback: 'Una ficha de valor mayor sin una subida declarada normalmente significa un call. Aquí el crupier devuelve 20 de cambio.',
    },
    transferExample: {
      prompt: 'Enfrentas 8, dices “subo a 20” y luego pones una ficha de 25. ¿Qué cantidad declaraste?',
      options: [
        '8',
        '20',
      ],
      explanation: 'Tu apuesta verbal clara llega antes del movimiento de la ficha.',
      retryExample: 'Ante 6, dices “subo a 18” antes de soltar una sola ficha de 25. Con una declaración legal la apuesta es de 18, y el crupier devuelve 7.',
    },
  },

  'bet-in-one-motion': {
    headline: 'Haz tu apuesta en un solo movimiento',
    summary:
      'Di la cantidad antes de mover cualquier ficha. Volver por más fichas puede hacer que una subida que querías hacer cuente solo como un call.',
    workedExample:
      'Quieres apostar 12. Di “apuesto doce” una vez y luego cuenta las fichas. Así comunicas la apuesta completa antes de que se muevan tus manos.',
    sections: [
      {
        heading: 'Qué es una apuesta en dos tiempos (string bet)',
        paragraphs: [
          'En las películas, un jugador dice “veo tus 50 y subo 100” mientras empuja fichas hacia adelante en dos viajes. En una sala de póker real, el crupier detiene el segundo viaje y lo declara un call.',
          'La razón es la justicia. Si pudieras empujar algunas fichas, ver cómo reacciona tu rival y luego volver por más, podrías pescar información. Por eso una subida se tiene que anunciar en voz alta primero, o hacerse en un solo movimiento.',
        ],
        bullets: [
          'String bet (no permitida): empujar algunas fichas hacia adelante y luego volver a tu stack por más sin haber anunciado antes el importe total.',
          'Frase de película, declarada call: “Igualo tus 10 y subo 20”. Una vez que dices “call” (igualo), esa es tu acción.',
          'Método más seguro: di primero “subo a 30”. Después de eso puedes hacer varios viajes para contar las fichas.',
          'Método en silencio: cuenta las 30 fichas detrás de tus cartas primero y luego empújalas todas juntas en un solo movimiento suave.',
        ],
      },
      {
        heading: 'Cómo hacer una apuesta limpia en un solo movimiento',
        paragraphs: [
          'Si apuestas sin hablar, toma la cantidad completa, muévela hacia adelante en un solo movimiento y déjala frente a ti. Soltar unas pocas fichas a la vez por el camino puede declararse string bet.',
        ],
        bullets: [
          'Hablar primero evita la mayoría de los errores al manejar fichas.',
          'Nunca digas “call” (igualo) si quieres subir.',
          'Di el total (“subo a 35”), no la cantidad extra (“subo 25 más”), para evitar confusiones.',
        ],
      },
    ],
    keyTakeaways: [
      'Una string bet consiste en añadir fichas en varios movimientos sin anunciar antes el total. Si el primer movimiento solo iguala, las fichas adicionales no lo convierten en una subida.',
      'Decir “igualo y subo” te deja amarrado a un call, porque “igualo” llegó primero.',
      'Di “subo a” y el total antes de tocar las fichas, o mueve todas las fichas hacia adelante en un solo movimiento.',
    ],
    mythBuster: {
      myth: 'Decir “igualo tus 10 y te subo 20” es póker clásico y elegante.',
      truth: 'Esa frase viene de las películas. En una sala de póker real, tu primera palabra de acción clara, “igualo”, es tu acción, y la subida no se permite.',
    },
    beginnerTrap:
      'Ante una apuesta de 10, agarrar un puñado de fichas, soltar 10 en la mesa y luego volver por 15 más sin hablar. El crupier te regresa el segundo puñado y lo declara un call.',
    proTip:
      'En tus primeras sesiones en vivo, haz de “primero las palabras, después las fichas” tu rutina en cada subida. Evita tanto las string bets como los errores de la ficha única.',
    quickCheck: {
      prompt: 'Quieres subir a un total de 35. ¿Cómo puedes dejar clara tu intención antes de mover fichas?',
      options: [
        'Decir “igualo” y luego agregar fichas.',
        'Poner un call, hacer una pausa y luego agregar más en silencio.',
        'Decir “subo a treinta y cinco”.',
        'Esperar a que tu rival reaccione antes de decir la cantidad.',
      ],
      feedback: 'Anunciar primero el total permite que el crupier y los demás jugadores oigan la misma apuesta.',
    },
    transferExample: {
      prompt: 'Quieres subir a 40. ¿Qué debes decir antes de empujar las fichas?',
      options: [
        '“Subo a cuarenta”',
        '“Igualo”',
      ],
      explanation: 'Tu primera declaración de acción clara puede ser vinculante. Di el total al que quieres subir.',
      retryExample: 'Con 5 ya apostados, anuncia “subo a 15” antes de mover fichas. El crupier puede identificar 15 como tu apuesta completa.',
    },
  },

  'say-what-you-mean': {
    headline: 'Di exactamente lo que quieres decir',
    summary:
      'Tus palabras pueden comprometerte a una acción. Espera tu turno y luego di una acción clara, como “igualo” o “subo a veinte”.',
    workedExample:
      'La acción llega a ti. Dices “igualo” y luego te das cuenta de que la apuesta es más grande de lo que creías. Tus palabras te pueden obligar, así que pregunta primero la cantidad.',
    sections: [
      {
        heading: 'Tus palabras cuentan cuando es tu turno',
        paragraphs: [
          'Cuando es tu turno, lo que dices es tu acción. Di “paso” (check), “igualo” (call), “me retiro” (fold), “apuesto 20”, “subo a 50” o “all-in”, y esa acción queda fija. No puedes retractarte, aunque un segundo después te des cuenta de que leíste mal el board.',
          'Por eso nunca bromees con palabras de acción mientras la acción está en ti. Los crupieres y el personal de sala (el floor) toman al pie de la letra lo que dices en tu turno, y eso protege a todos de los jugadores que intentan engañar a otros con sus palabras.',
        ],
        bullets: [
          'Una acción hablada clara en tu turno es vinculante.',
          'No digas “me retiro”, “igualo”, “paso” o “all-in” en broma mientras tienes cartas vivas.',
          'Di el total de una subida (“subo a 45”), para que nadie dude si querías decir 45 más.',
          'Si dices “subo” sin un número, tienes que hacer al menos la subida mínima legal que aprendiste en la Fase 1.',
        ],
      },
      {
        heading: 'La línea de apuestas y el movimiento hacia adelante',
        paragraphs: [
          'Muchas mesas tienen una línea impresa en el paño llamada línea de apuestas. En algunas salas, las fichas que la cruzan quedan comprometidas. Otras salas usan una regla de movimiento hacia adelante: las fichas que empujas a propósito hacia el bote quedan comprometidas, haya línea o no.',
          'Un hábito te protege con los dos estilos: mantén las manos y las fichas bien detrás de tus cartas mientras piensas, y mueve las fichas hacia adelante solo cuando tu decisión sea definitiva.',
        ],
        bullets: [
          'Si no estás seguro de qué regla usa la sala, pregúntale al crupier.',
          'Nunca finjas empujar fichas hacia el bote para ver cómo reacciona un rival. No es ético y puede comprometer tus fichas.',
          'En tu turno suele contar tu primera acción. Si hablas y mueves fichas a la vez y hay contradicción, una declaración clara suele tener prioridad.',
        ],
      },
    ],
    keyTakeaways: [
      'Cuando es tu turno, las acciones habladas como “me retiro”, “igualo”, “subo a 40” o “all-in” son vinculantes.',
      'Nunca bromees con palabras de acción mientras la acción está en ti.',
      'Mantén las manos detrás de tus cartas mientras decides, y mueve las fichas hacia adelante solo cuando estés seguro.',
    ],
    mythBuster: {
      myth: 'Puedes cambiar de opinión después de decir “igualo” mientras tus fichas no se hayan movido.',
      truth: 'Una acción hablada en tu turno es vinculante desde el momento en que la dices. Una vez que dices “igualo”, debes las fichas del call.',
    },
    beginnerTrap:
      'Decir “subo 20” ante una apuesta de 15. ¿Querías decir un total de 20, que está por debajo de la subida mínima a 30, o 20 más, un total de 35? Di “subo a 35” para que el total quede claro.',
    proTip:
      'Para pasar en una mesa en vivo, di “paso” (check) o da un golpecito claro en la mesa. Evita tamborilear con los dedos mientras piensas, porque el crupier lo puede tomar como un check.',
    quickCheck: {
      prompt: 'En tu turno, no alcanzas a ver cuánto apostó alguien. ¿Qué debes hacer antes de decir “igualo”?',
      options: [
        'Decir “igualo” mientras cuentas.',
        'Preguntarle la cantidad al crupier.',
        'Retirar las cartas de otro jugador.',
        'Anunciar una subida para averiguar el precio.',
      ],
      feedback: 'Un call verbal en tu turno puede comprometerte con la apuesta. Pide la cuenta mientras tus opciones siguen abiertas.',
    },
    transferExample: {
      prompt: 'No sabes de cuánto es la apuesta. ¿Qué le preguntas al crupier?',
      options: [
        '“¿Debería igualar?”',
        '“¿De cuánto es la apuesta?”',
      ],
      explanation: 'El crupier puede aclarar el precio. Tú decides si vale la pena igualar.',
      retryExample: 'Un rival empuja una mezcla de fichas de 5 y de 25. Pregúntale al crupier: “¿Cuál es el total de la apuesta?”. Espera la cantidad antes de elegir tu respuesta.',
    },
  },

  'protect-your-cards': {
    headline: 'Protege tus cartas',
    summary:
      'Mantén tus cartas frente a tu asiento y a la vista del crupier. Espera tu turno para que los jugadores que actúan antes puedan tomar primero sus decisiones.',
    workedExample:
      'El jugador que actúa antes que tú todavía está contando fichas. Mantén tus cartas frente a ti, espera y actúa después de su decisión.',
    sections: [
      {
        heading: 'Por qué actuar fuera de turno sale caro',
        paragraphs: [
          'Supón que el primer jugador en actuar todavía está pensando y tú, con impaciencia, te retiras antes de tiempo o anuncias “subo a 15” antes de tu turno. Actuar fuera de turno da información gratis a los jugadores que todavía tienen que decidir, y entorpece el juego.',
          'Según las reglas estándar, si los jugadores que te saltaste no cambian la acción (pasan, igualan o se retiran), tu acción fuera de turno se mantiene y es vinculante. Solo si uno de ellos apuesta o sube quedas libre para volver a elegir. Un fold fuera de turno se mantiene en cualquier caso.',
        ],
        bullets: [
          'Espera a que el jugador a tu derecha termine antes de actuar.',
          'Si la acción antes de ti no cambia, tu check, call o apuesta fuera de turno normalmente se mantiene.',
          'Un fold fuera de turno es definitivo. No puedes recuperar tus cartas.',
        ],
      },
      {
        heading: 'Cómo proteger tu mano',
        paragraphs: [
          'Protege tus cartas. Si caen otras encima, pide ayuda al supervisor. Si se identifican con certeza, tu mano puede seguir en juego. Si se pierde en el muck y ya no se puede identificar, las apuestas igualadas quedan en el bote. Recuperas la parte de tu apuesta que nadie igualó.',
          'La solución toma un segundo: cuando sigues en una mano, pon una ficha o un pequeño protector de cartas encima de tus cartas.',
        ],
        bullets: [
          'Pon una ficha o un protector sobre tus cartas cada vez que sigas en un bote.',
          'En el showdown, no sueltes tus cartas boca abajo hasta que el bote se haya entregado a una mano mejor que de verdad se haya mostrado.',
          'Las cartas que llegan al muck y no se pueden identificar con claridad están muertas, aunque fueran la mejor mano.',
        ],
      },
    ],
    keyTakeaways: [
      'Sigue la acción en el sentido de las agujas del reloj y nunca actúes antes de que el jugador a tu derecha haya terminado.',
      'Pon una ficha sobre tus cartas siempre que sigas en una mano, para que nunca se barran al muck por error.',
      'Las cartas que llegan al muck y no se pueden identificar están muertas, así que protege tu mano hasta que se entregue el bote.',
    ],
    mythBuster: {
      myth: 'Si el crupier barre por accidente mis cartas sin proteger al muck, el floor reconstruirá mi mano o me devolverá mis apuestas.',
      truth: 'Las reglas de las salas de póker hacen que proteger tu mano sea responsabilidad del jugador. Si tus cartas ya no se pueden identificar, la mano está muerta. Las fichas igualadas se quedan en el bote y recuperas la parte de tu apuesta que nadie igualó.',
    },
    beginnerTrap:
      'Sentarte justo al lado del crupier con tus cartas empujadas hacia el centro. Un barrido rápido entre rondas de apuestas puede llevárselas en medio segundo.',
    proTip:
      'Mira tus cartas levantando solo las esquinas, manteniéndolas cerca de la mesa y tapadas con las manos, y luego pon una ficha encima en cuanto decidas jugar.',
    quickCheck: {
      prompt: 'El jugador que actúa antes que tú todavía está decidiendo. ¿Qué debes hacer con tus cartas?',
      options: [
        'Mantenerlas protegidas frente a ti y esperar.',
        'Empujarlas hacia el montón de descartes.',
        'Mostrárselas al siguiente jugador.',
        'Anunciar tu jugada de inmediato.',
      ],
      feedback: 'Mantener tus cartas bajo tu control ayuda al crupier a distinguir una mano viva de un fold.',
    },
    transferExample: {
      prompt: 'Quieres retirarte. El jugador a tu derecha no ha actuado. ¿Cuándo sueltas tus cartas?',
      options: [
        'Cuando la acción llegue a ti',
        'De inmediato',
      ],
      explanation: 'Retirarte antes de tiempo da información a los jugadores que todavía están decidiendo.',
      retryExample: 'El cutoff está contando fichas y tú eres el siguiente, en el botón. Deja tus cartas quietas hasta que termine la acción del cutoff, aunque ya pienses retirarte.',
    },
  },

  'show-for-the-pot': {
    headline: 'Muestra tu mano para ganar el bote',
    summary:
      'En el showdown, pon tus dos cartas propias boca arriba si quieres reclamar el bote. El crupier lee las cartas y compara las mejores cinco.',
    workedExample:
      'En el showdown crees que tienes un par, pero en realidad formaste una escalera. Si muestras bien tus dos cartas sobre la mesa, las cartas deciden quién gana.',
    sections: [
      {
        heading: 'Quién muestra primero, y “las cartas hablan”',
        paragraphs: [
          'Cuando termina la ronda de apuestas del river y quedan dos o más jugadores, ¿quién voltea primero sus cartas? Dos reglas lo resuelven:',
          'Si nadie está all-in, muestra primero quien hizo la última apuesta o subida del river. Quien igualó puede mostrar ambas cartas para reclamar la victoria o un empate, o conceder sin mostrarlas. Si dudas de quién ganó, muestra las dos cartas para que el crupier lea tu mano.',
          'Si todos pasaron en el river, muestra primero el primer jugador que sigue en la mano en el sentido de las agujas del reloj desde el botón, el mismo orden que las apuestas después del flop.',
          'Una vez que tus dos cartas están boca arriba sobre la mesa (“en la mesa”), se aplica la regla llamada las cartas hablan: el crupier lee la verdadera mejor mano de cinco cartas, aunque tú la hayas nombrado mal. Muestra las dos cartas. Mostrar solo una no puede ganar un bote.',
        ],
        bullets: [
          'Apuesta y call en el river: el último que apostó o subió muestra primero.',
          'Todos pasaron en el river: muestra primero el primer jugador que queda en el sentido de las agujas del reloj desde el botón.',
          'Las cartas hablan: gana la mejor mano mostrada en la mesa, diga lo que diga cualquiera en voz alta.',
          'En los torneos, una vez que un jugador está all-in y no puede haber más apuestas, todas las manos que siguen en juego se voltean boca arriba antes de repartir las cartas restantes.',
        ],
        cards: {
          caption: 'Muestre quien muestre primero, el crupier lee las cartas que están boca arriba. Aunque digas “solo carta alta al rey” al mostrar 7♠ 6♠ con 9-8-5-K-2, el crupier reconoce tu escalera al nueve. Si otro jugador muestra 7-6, empatan.',
        },
      },
      {
        heading: 'Si enseñas a uno, enseñas a todos, y fichas grandes al frente',
        paragraphs: [
          'Dos reglas más de la casa mantienen el juego justo para todos:',
          'Si enseñas a uno, enseñas a todos: si le muestras tus cartas a un jugador, cualquier jugador de la mesa puede pedir verlas también. Nunca le enseñes tus cartas a escondidas a un amigo.',
          'Fichas grandes al frente: mantén tus fichas de mayor valor bien visibles, delante o encima de tu stack, para que los rivales puedan calcular el tamaño de tu stack. Nunca las escondas detrás de columnas altas de fichas pequeñas.',
        ],
        bullets: [
          'Si enseñas a uno, enseñas a todos: guarda tus cartas en privado o muéstralas a toda la mesa.',
          'Fichas grandes al frente: mantén tus fichas más grandes donde todos puedan verlas.',
          'Cuando sabes que tu mano es fuerte en el showdown, voltéala sin demora.',
        ],
        chips: [
          { label: 'Al frente: fichas negras de 100, bien visibles' },
          { label: 'En medio: fichas verdes de 25' },
          { label: 'Atrás: una columna de fichas rojas de 5' },
        ],
      },
    ],
    keyTakeaways: [
      'En el showdown sin all-in, el último que apostó o subió en el river muestra primero. Si todos pasaron en el river, muestra primero el primer jugador que siga en la mano en el sentido de las agujas del reloj desde el botón.',
      'Las cartas hablan: pon tus dos cartas boca arriba en la mesa y deja que el crupier las lea. No tires tu mano hasta estar seguro de que perdió.',
      'Si enseñas a uno, enseñas a todos significa nada de mostrar cartas en privado. Fichas grandes al frente significa que tus fichas más grandes quedan a la vista.',
    ],
    mythBuster: {
      myth: 'Si nombras mal tu mano en el showdown, por ejemplo diciendo “un par” cuando tienes color, tu mano queda descalificada.',
      truth: 'Las cartas hablan. Si las dos cartas están boca arriba, cuenta la mano real. Eso sí, nombrar mal tu mano a propósito para engañar a un rival y que se retire no es ético.',
    },
    beginnerTrap:
      'Tirar una mano ganadora porque tu rival dijo “color” sin voltear sus cartas. Espera a ver de verdad sus cartas.',
    proTip:
      'Si tienes dudas en el showdown, voltea tus dos cartas boca arriba y deja que el crupier lea las manos. La regla de que las cartas hablan te salvará botes.',
    quickCheck: {
      prompt: 'Muestras tus dos cartas en el showdown y dices “un par”, pero en realidad las cartas forman una escalera. ¿Qué mano cuenta?',
      options: [
        'Solo el par que nombraste.',
        'La escalera que muestran las cartas.',
        'La mano que diga el rival.',
        'Ninguna, porque la nombraste mal.',
      ],
      feedback: 'Las cartas expuestas determinan tu mano. Puedes pedirle al crupier que las lea.',
    },
    transferExample: {
      prompt: 'Pones tus dos cartas en la mesa y dices que tienes escalera. Las cartas solo muestran un par. ¿Qué cuenta?',
      options: [
        'Escalera',
        'Un par',
      ],
      explanation: 'Las cartas reales determinan la mano en el showdown.',
      retryExample: 'Luis anuncia doble par. Sus dos cartas boca arriba y el board en realidad forman un color. En el showdown, las cartas establecen el color.',
    },
  },

  // ─── CURSO 2.3: CÓMO TRATAR A LOS DEMÁS JUGADORES ───────────────────────
  'let-each-player-decide': {
    headline: 'Deja que cada jugador decida',
    summary:
      'Durante una mano, guárdate los consejos y la información sobre las cartas que retiraste. Otros jugadores todavía tienen decisiones que tomar.',
    workedExample:
      'Te retiraste con un siete. La siguiente carta comunitaria es otro siete. Guárdate esa información hasta que todos los jugadores hayan terminado la mano.',
    sections: [
      {
        heading: 'Lo que protege la regla “una mano, un jugador”',
        paragraphs: [
          'El Curso 2.2 cubrió las reglas de tu propio turno. El Curso 2.3 trata de cómo tratar a los demás jugadores. Supón que te retiraste con A♠ 9♣ antes del flop, dos jugadores siguen en un bote grande y el flop sale 9♥ 9♦ 2♠. Dices: “¡Uf, tiré un nueve!”.',
          'Ahora los dos jugadores saben que uno de los dos nueves que no se han visto está fuera del juego, y eso cambia sus decisiones. Por eso todas las salas de póker hacen cumplir la regla llamada una mano, un jugador: cada jugador toma sus propias decisiones sin ayuda de nadie.',
        ],
        bullets: [
          'Nunca menciones las cartas que retiraste mientras la mano se sigue jugando.',
          'No te quejes, no golpees la mesa ni señales el board cuando habría ayudado a tu mano retirada.',
          'Nunca le des consejos a un amigo durante una mano, y nunca le pidas consejo a nadie.',
          'Aunque los demás estén all-in y sus cartas estén boca arriba, no reveles tus cartas descartadas hasta que termine la mano.',
        ],
      },
      {
        heading: 'Cuándo se permite hablar',
        paragraphs: [
          'En algunas partidas de cash, los dos jugadores que quedan en un bote pueden conversar entre ellos sobre la mano, pero las reglas de la casa varían y los torneos son más estrictos. Los jugadores que se retiraron, y cualquiera que esté mirando, siempre deben guardar silencio hasta que se entregue el bote. Cuando siguen tres o más jugadores, nadie debe hablar de lo que podría tener cada uno.',
        ],
        bullets: [
          'Jugadores retirados: silencio sobre la mano hasta que el crupier entregue el bote.',
          'Tres o más jugadores en el bote: nada de hablar de posibles manos hasta el showdown.',
          'Los espectadores, a menudo llamados railbirds, miran en silencio y nunca aconsejan a un jugador sentado.',
        ],
      },
    ],
    keyTakeaways: [
      'Una mano, un jugador significa nada de asesorar, aconsejar ni hablar de manos vivas mientras la mano se está jugando.',
      'Nunca reveles cartas retiradas ni reacciones al board después de retirarte. Les da información injusta a los demás jugadores.',
      'Espera a que se entregue el bote antes de hablar de lo que tiraste, o simplemente guárdatelo.',
    ],
    mythBuster: {
      myth: 'Decirle a la mesa “¡tiré un rey!” después del flop es una broma inofensiva.',
      truth: 'Revelar una carta retirada cambia las probabilidades que están calculando los jugadores que quedan. Rompe la regla de una mano, un jugador y en los torneos te puede costar una penalización.',
    },
    beginnerTrap:
      'Llevar a un amigo a ver tu primera sesión en vivo y susurrarle “¿Igualo?”. Eso rompe la regla de una mano, un jugador, y el floor te puede penalizar o incluso declarar muerta tu mano.',
    proTip:
      'Después de retirarte, da la mano por terminada para ti. Mira con calma, así nunca regalas información ni te alteras por lo que habría pasado.',
    quickCheck: {
      prompt: 'Te retiraste con un siete. Sale otro siete mientras dos jugadores siguen apostando. ¿Qué debes hacer?',
      options: [
        'Guardar en privado tus cartas retiradas.',
        'Decírselo al jugador que va perdiendo.',
        'Anunciar que se retiró un siete.',
        'Voltear boca arriba tus cartas descartadas.',
      ],
      feedback: 'La información sobre cartas retiradas puede afectar las decisiones de otros jugadores mientras la mano sigue viva.',
    },
    transferExample: {
      prompt: 'Te retiraste con dos corazones. Otro jugador se pregunta en voz alta cuántos corazones quedan. ¿Qué haces?',
      options: [
        'Guardar silencio durante la mano',
        'Contarle lo de los corazones',
      ],
      explanation: 'Tus cartas retiradas son información privada que podría cambiar una decisión en vivo.',
      retryExample: 'Te retiraste con una jota de tréboles y oyes a dos jugadores hablar de un posible color de tréboles. Guarda en privado la carta retirada mientras su mano siga viva.',
    },
  },

  'move-chips-clearly': {
    headline: 'Mueve las fichas y las cartas con claridad',
    summary:
      'Pon tu apuesta frente a ti para que el crupier pueda contarla. En el showdown, muestra sin demora una mano ganadora cuando sea tu turno.',
    workedExample:
      'Quieres igualar una apuesta de 10. Pon las fichas en una sola columna frente a ti para que todos puedan ver la cuenta antes de que el crupier las recoja.',
    sections: [
      {
        heading: 'No hagas slowroll',
        paragraphs: [
          'Un slowroll es fingir que te cuesta tomar una decisión, o tardar en mostrar tus cartas, cuando sabes que tienes la mano ganadora. Por ejemplo, tienes las nuts frente a un all-in, pero suspiras y esperas antes de igualar. O tu rival muestra una mano fuerte en el showdown y tú haces una pausa dramática antes de voltear una mejor.',
          'El slowroll se considera una de las cosas más groseras que puedes hacer en una mesa de póker. Tomarte unos segundos para comprobar si tu color de verdad supera al board está bien. Fingir que podrías perder cuando sabes que ganaste no lo está.',
        ],
        bullets: [
          '¿Estás mano a mano en el river con las nuts frente a un all-in? Iguala sin demora y muestra ambas cartas.',
          '¿Tu rival muestra doble par y tú tienes escalera? Voltea tu escalera de inmediato.',
        ],
      },
      {
        heading: 'No salpiques el bote ni pidas ver las cartas que faltaban',
        paragraphs: [
          'Salpicar el bote (splash the pot) significa arrojar tus fichas directamente al montón del centro. Una vez que se mezclan con el bote, nadie puede saber si pusiste 20 o 25. En lugar de eso, coloca tus fichas ordenadas frente a tus propias cartas. El crupier las recoge al bote cuando termina la ronda de apuestas.',
          'Rabbit hunting significa pedirle al crupier que muestre las cartas que habrían salido después de que una mano termina antes de tiempo. Muchas salas no lo permiten porque hace más lento el juego. Incluso donde se permite, ver la carta que “te habría salvado” solo suma frustración.',
        ],
        bullets: [
          'Mantén tu apuesta en una columna ordenada frente a tu asiento para que el crupier pueda comprobar la cantidad.',
          'No le pidas al crupier que voltee cartas después de que una mano haya terminado.',
          'Mover las fichas con limpieza y aceptar las derrotas con calma te gana el respeto de los crupieres y de los demás jugadores.',
        ],
      },
    ],
    keyTakeaways: [
      'Nunca hagas slowroll: iguala sin demora y muestra de inmediato una mano claramente ganadora.',
      'Nunca salpiques el bote: deja tu apuesta en una columna ordenada frente a tus cartas para que el crupier la cuente.',
      'Olvídate del rabbit hunting: pasa a la siguiente mano en lugar de preguntar qué habría salido.',
    ],
    mythBuster: {
      myth: 'Arrojar las fichas directamente al centro se ve bien y le ahorra tiempo al crupier.',
      truth: 'Salpicar el bote hace más lento el juego, porque el crupier tiene que detenerse y volver a contar el bote para confirmar lo que pusiste.',
    },
    beginnerTrap:
      'Retrasar a propósito el call ante un all-in en el river cuando tienes las nuts y eres el último en actuar. Esa demora crea falsas esperanzas en tu rival.',
    proTip:
      'En el showdown, voltea tus cartas boca arriba junto a tus fichas con un gesto amable. Los ganadores rápidos y cordiales son bienvenidos en cualquier mesa.',
    quickCheck: {
      prompt: '¿Dónde debes poner las fichas cuando igualas una apuesta en una mesa en vivo?',
      options: [
        'Mezcladas directamente en el centro del bote.',
        'Frente a ti, donde el crupier pueda contarlas.',
        'Dentro del stack de otro jugador.',
        'Encima de tus cartas propias.',
      ],
      feedback: 'Mantener la apuesta separada deja ver la cantidad antes de que el crupier la recoja.',
    },
    transferExample: {
      prompt: 'El crupier necesita contar tu call. ¿Dónde dejas las fichas?',
      options: [
        'Mezcladas en el bote',
        'Frente a tu asiento',
      ],
      explanation: 'Una columna separada permite que el crupier verifique tu cantidad antes de recogerla.',
      retryExample: 'Para igualar 12, pon tus fichas juntas frente a tu asiento. Deja espacio para que el crupier verifique la cantidad y la lleve al bote.',
    },
  },

  'ask-for-a-ruling': {
    headline: 'Pide una decisión del floor',
    summary:
      'Si una acción no está clara, mantén tus cartas seguras y haz una pausa. Pídele al crupier que lo explique, o solicita al supervisor de sala (el floor) para que tome una decisión.',
    workedExample:
      'Un rival mueve fichas hacia adelante y retira algunas. Mantén quietas tus propias cartas y fichas mientras el crupier confirma la acción.',
    sections: [
      {
        heading: 'Cinco angle shoots comunes y cómo manejarlos',
        paragraphs: [
          'Un angle shoot es una trampa poco ética que aprovecha las zonas grises de las reglas para ganar un bote. La mayoría de los jugadores nunca lo intentan, pero conocer los más comunes te protege:',
        ],
        bullets: [
          'La falsa rendición: un rival dice “ganas tú” o “tengo color” sin mostrar, con la esperanza de que tires tus cartas. Defensa: nunca sueltes tus cartas hasta que el rival muestre de verdad una mano mejor o el crupier te entregue el bote.',
          'El falso empujón: un rival mueve fichas a medio camino para ver tu reacción y luego las retira. Defensa: quédate quieto y deja que el crupier decida si fue una apuesta.',
          'Fichas grandes escondidas: un rival mantiene las fichas grandes fuera de la vista para que calcules mal su stack. Pide ver las fichas. Si te enfrentas a un all-in y es tu turno, pide al crupier que lo cuente antes de igualar.',
          'El truco de la ficha única en silencio: un rival pone en silencio una sola ficha grande, esperando que creas que es una subida. Defensa: espera a que el crupier anuncie “call” o “raise” antes de actuar.',
          'Apurarte: un rival actúa antes de tiempo para presionarte. Defensa: tómate tu tiempo, mira al crupier y juega tu turno.',
        ],
      },
      {
        heading: 'Comisiones de la casa en partidas privadas, y cómo llamar al floor',
        paragraphs: [
          'Antes de sentarte en cualquier partida privada, pregunta cómo funciona la comisión de la casa. Muchas salas anuncian una comisión con tope, por ejemplo 10% de cada bote hasta un máximo de 5 o 6 en una partida de 1/2, o anuncian un cobro fijo por cada media hora. Algunas partidas privadas cobran un porcentaje sin tope. Quitar el 10% de cada bote grande saca tantas fichas que incluso un jugador con habilidad puede terminar perdiendo con el tiempo.',
          'Si en una mesa de una sala de póker surge una disputa o un posible angle shoot, no discutas con el otro jugador ni con el crupier. Protege tus cartas, mantén la calma y pregunta: “¿Podemos llamar al floor, por favor?”. El supervisor de sala está ahí para tomar una decisión neutral.',
        ],
        bullets: [
          'Un rake justo está anunciado con claridad y tiene tope.',
          'Señales de alerta: sin tope, cobros extra por sorpresa, o nadie te quiere decir la comisión. Puedes declinar jugar con amabilidad.',
          'Pedir al floor es un procedimiento normal, no una falta de educación.',
        ],
      },
    ],
    keyTakeaways: [
      'En el showdown protege tus cartas mientras puedas ganar algún bote. Si hay un solo bote, nunca tires tus cartas hasta que un rival muestre de verdad una mano mejor o te entreguen el bote.',
      'Cuando los movimientos de fichas o las palabras no estén claros, espera a que el crupier confirme la acción antes de reaccionar.',
      'Pregunta cómo funciona la comisión de la casa antes de jugar en una partida privada, y pide al floor con calma en cualquier disputa.',
    ],
    mythBuster: {
      myth: 'Pedir al floor en una mesa de póker te hace ver como alguien complicado.',
      truth: 'Los jugadores con experiencia y los crupieres lo esperan. Una petición tranquila al floor resuelve rápido y con justicia las situaciones confusas.',
    },
    beginnerTrap:
      'Tirar un doble par porque un rival suspiró “Lo siento, tengo escalera” antes de mostrar una sola carta. Espera hasta ver las cartas.',
    proTip:
      'Siempre que no entiendas un movimiento de fichas o unas palabras murmuradas de un rival, mira al crupier y pregunta: “¿Cuál es la acción para mí?”.',
    quickCheck: {
      prompt: 'Dos jugadores no se ponen de acuerdo sobre si una subida cuenta. ¿Qué debes hacer mientras el crupier lo revisa?',
      options: [
        'Empujar todas las fichas al bote.',
        'Hacer una pausa y dejar que el crupier o el floor decidan.',
        'Anunciar tu siguiente apuesta fuera de turno.',
        'Retirar las fichas del otro jugador.',
      ],
      feedback: 'Dejar las cartas y las fichas en su lugar ayuda al crupier a reconstruir la acción.',
    },
    transferExample: {
      prompt: 'Crees que un crupier pasó por alto una apuesta. ¿Cuál es el mejor primer paso?',
      options: [
        'Pedir una aclaración con calma',
        'Retirar tú mismo las fichas',
      ],
      explanation: 'Deja la mesa tal como está para que el crupier o el floor puedan reconstruir la acción.',
      retryExample: 'El crupier empieza a recoger fichas mientras un jugador todavía tiene una decisión. Di con calma “Por favor, revise la acción” y deja que el crupier o el floor lo aclaren antes de tocar nada.',
    },
  },

  'keep-the-game-moving': {
    headline: 'Mantén el juego en marcha',
    summary:
      'Sigue la acción mientras otros deciden, guarda tu teléfono durante una mano y dales a todos tiempo para aprender.',
    workedExample:
      'Un jugador nuevo pregunta cuánto cuesta igualar. Dale tiempo al crupier para responder y evita dar consejos de estrategia mientras la mano sigue viva.',
    sections: [
      {
        heading: 'Sé amable con todos los jugadores',
        paragraphs: [
          'Los jugadores tienen un dicho: “No golpees el cristal” (don’t tap the glass). Golpear un acuario asusta a los peces, y sermonear a un jugador recreativo lo espanta del juego. Nunca critiques, te burles ni aconsejes a otro jugador en la mesa, sobre todo justo después de que tenga suerte y te gane.',
          'El póker debe ser divertido para todos. Si un jugador recreativo hace un call flojo y le llega una carta afortunada en el river, sonríe, di “buena mano” y sigue adelante. Regañarlo hace que toda la mesa se vuelva desagradable y puede sacarlo del juego.',
        ],
        bullets: [
          'Después de perder un bote difícil, di “buena mano” y sigue adelante.',
          'Nunca des lecciones de estrategia que nadie te pidió, como “¿Por qué igualaste con eso?”.',
          'Los jugadores amables y acogedores disfrutan más sus sesiones y son bienvenidos de nuevo en cualquier mesa.',
        ],
      },
      {
        heading: 'Ritmo, teléfonos y propinas',
        paragraphs: [
          'Tres hábitos cotidianos hacen que los crupieres y los demás jugadores se alegren de verte sentarte:',
        ],
        bullets: [
          'Ritmo: sigue la acción antes de que llegue a ti, para que un fold fácil tome un segundo y no quince. Guarda las reflexiones largas para las decisiones de verdad difíciles.',
          'Teléfonos: usarlo un momento entre manos normalmente está bien, pero nunca detengas el juego mirando una pantalla, nunca contestes llamadas en la mesa y deja el teléfono mientras estás en una mano. Algunas salas prohíben por completo el uso del teléfono durante las manos.',
          'Propina al crupier: en muchas salas de póker de Estados Unidos es costumbre que el ganador de un bote le dé propina al crupier, a menudo una ficha pequeña, como una de 1, y a veces un poco más después de un bote grande. Muchos jugadores no dan propina en botes muy pequeños. Las costumbres cambian entre países y salas, y la propina siempre es decisión tuya.',
        ],
      },
    ],
    keyTakeaways: [
      '“No golpees el cristal”: nunca sermonees, te burles ni aconsejes a otros jugadores en la mesa.',
      'Sigue la acción para que los folds fáciles sean rápidos, y guarda tu teléfono mientras estás en una mano.',
      'En muchas salas de póker de Estados Unidos, los ganadores acostumbran dar al crupier una ficha pequeña de propina. Las costumbres varían, y la propina es decisión tuya.',
    ],
    mythBuster: {
      myth: 'Regañar a los principiantes cuando hacen “malos calls” te da ventaja.',
      truth: 'Regañar a los jugadores recreativos acaba con el ambiente amable y relajado que hace que el póker sea agradable para todos. Los buenos modales tranquilos te sirven más.',
    },
    beginnerTrap:
      'Navegar en el teléfono con audífonos puestos, perderte tu turno y preguntar “¿Cuánto es para mí?” en cada mano.',
    proTip:
      'Aprende el nombre de tu crupier, mantén tus fichas ordenadas y di “buena mano” con sinceridad cuando un rival gane.',
    quickCheck: {
      prompt: 'Otro jugador pregunta cuánto cuesta igualar. ¿Cómo puedes ayudar a que la mano fluya?',
      options: [
        'Decirle al jugador si su mano debería igualar.',
        'Mostrar tus cartas para agilizar las cosas.',
        'Esperar mientras el crupier confirma el precio.',
        'Meter la mano al bote y contarlo tú mismo.',
      ],
      feedback: 'Todos pueden oír la cuenta del crupier, y el jugador puede tomar su propia decisión.',
    },
    transferExample: {
      prompt: 'Un principiante pregunta qué significa “subo a 12” durante una mano. ¿Quién debe confirmar la cantidad?',
      options: [
        'Un espectador que da consejos de estrategia',
        'El crupier',
      ],
      explanation: 'El crupier puede aclarar la acción sin influir en la decisión de nadie.',
      retryExample: 'Un jugador pregunta si una subida anunciada como 30 significa 30 en total. Dirígelo al crupier para que le diga la cantidad en juego, sin sugerirle si debe igualar.',
    },
  },

  'take-your-seat-online': {
    headline: 'Siéntate en una mesa en línea',
    summary:
      'Busca el indicador de turno y la cantidad para igualar antes de pulsar una acción. Usa la reserva de tiempo cuando necesites un poco más para decidir.',
    workedExample:
      'La mesa en línea resalta tu asiento y muestra “Igualar 4”. Lee la cantidad y confirma que es tu turno antes de elegir un botón.',
    sections: [
      {
        heading: 'Buenos hábitos en una mesa en línea',
        paragraphs: [
          'En línea, tu asiento se ilumina y empieza a correr un reloj cuando es tu turno. Los botones muestran cada opción con su cantidad, como “Retirarse”, “Igualar 4” o “Subir a 12”, así que lee la cantidad antes de tocar. Las mesas en línea también reparten muchas más manos por hora que las mesas en vivo, así que los pequeños hábitos importan. Las mesas del Club Arena funcionan así, con créditos de juego.',
        ],
        bullets: [
          'Ciegas automáticas: si la mesa ofrece la opción de poner las ciegas automáticamente, actívala para que nadie te espere en cada vuelta.',
          'Reserva de tiempo (time bank): muchas mesas te dan tiempo extra para las decisiones difíciles, llamado reserva de tiempo. Guárdala para los spots de verdad difíciles, y no dejes correr el reloj en folds fáciles.',
          'Chat: la regla de una mano, un jugador también se aplica en el chat. Nunca escribas con qué te retiraste mientras se juega una mano, y nunca insultes a otros jugadores.',
          'Juego limpio: una persona por asiento, nada de ayuda externa durante una mano y nada de ponerse de acuerdo con otros jugadores.',
        ],
      },
      {
        heading: 'Usa con cuidado los botones de acción anticipada',
        paragraphs: [
          'Muchas mesas en línea te dejan elegir una acción antes de tu turno, como “Pasar/Retirarse”. Usarla con una mano que de todos modos tirarías mantiene el juego en marcha. Eso sí, evita “Igualar cualquier apuesta” (Call Any): puede comprometer todo tu stack si igualar cuesta tanto como te queda o más.',
        ],
        bullets: [
          'Si vas a retirarte ante cualquier apuesta, “Pasar/Retirarse” te permite pasar gratis. Usa “Retirarse” solo si ya hay una apuesta y quieres retirarte.',
          'Atajo arriesgado: evita “Igualar cualquier apuesta” y “Subir cualquier apuesta”. Lee la apuesta real cuando llegue tu turno.',
          'Busca ajustes de pantalla que ayuden, como una baraja con un color distinto para cada palo, si el sitio la ofrece.',
        ],
      },
    ],
    keyTakeaways: [
      'Lee el indicador de turno y la cantidad antes de pulsar un botón.',
      'Guarda tu reserva de tiempo para las decisiones de verdad difíciles, y nunca escribas en el chat sobre manos vivas.',
      'Marca «Retirarse» por adelantado solo si vas a retirarte pase lo que pase. “Igualar cualquier apuesta” puede hacerte igualar con todo tu stack.',
    ],
    mythBuster: {
      myth: 'Dejar correr el reloj en cada decisión en línea te hace ver astuto.',
      truth: 'Demorarte en decisiones fáciles solo frustra a la mesa y hace más lento el juego. En los clubes privados, te pueden advertir o sacar.',
    },
    beginnerTrap:
      'Hacer clic en “Igualar cualquier apuesta” mientras estás distraído y luego ver cómo iguala un all-in inesperado con todo tu stack y una mano débil.',
    proTip:
      'Trata tu asiento del Club Arena con el mismo cuidado que un asiento en vivo. Los buenos hábitos en línea se trasladan directamente a una mesa real.',
    quickCheck: {
      prompt: 'Tu asiento en línea está resaltado y el botón dice “Igualar 4”. ¿Qué haría pulsarlo?',
      options: [
        'Poner 4 fichas más para igualar la apuesta.',
        'Subir el precio en 4.',
        'Pasar sin agregar fichas.',
        'Retirarte y quedarte con las 4 fichas.',
      ],
      feedback: 'Lee tanto la acción como su cantidad. Un call iguala la apuesta pendiente.',
    },
    transferExample: {
      prompt: 'La pantalla dice “Subir a 18”. ¿18 es el nuevo total o la cantidad que se agrega encima de la apuesta?',
      options: [
        'Nuevo total',
        'Cantidad agregada',
      ],
      explanation: 'Lee la etiqueta completa de la acción. “A” indica el precio total.',
      retryExample: 'Ya pusiste 2 y eliges “Subir a 10”. Tu total pasa a ser 10. El programa agrega los 8 que faltan.',
    },
  },

  // ─── CURSO 2.4: TU PRIMERA VISITA A UNA SALA DE PÓKER ───────────────────
  'before-your-first-visit': {
    headline: 'Antes de tu primera visita',
    summary:
      'Revisa el juego, las ciegas, el buy-in permitido y la lista de espera antes de salir. Pregunta en la sala qué vas a necesitar para sentarte.',
    workedExample:
      'Antes de salir de casa, averigua qué juego está activo y si hay lista de espera. Pregunta en la sala cómo manejan la llegada y el registro.',
    sections: [
      {
        heading: 'Tu lista de revisión antes de la visita',
        paragraphs: [
          'El Curso 2.4 te lleva paso a paso por tu primera visita a una sala de póker. Supón que una sala anuncia una partida de No-Limit Hold’em de 1/2. Antes de salir, averigua el buy-in mínimo y máximo, si hay un asiento libre y, si la partida está llena, cómo funciona su lista de espera.',
        ],
        bullets: [
          'Juegos y límites: busca la partida de No-Limit Hold’em más baja, a menudo 1/2 o 1/3, y comprueba que de verdad esté activa.',
          'Buy-in (entrada): consulta el mínimo y si hay un máximo. Una mesa de 1/2 podría admitir de 100 a 300. Decide de antemano cuánto vas a llevar.',
          'Lista de espera: cuando una partida está llena, la sala lleva una lista de nombres, que a menudo se muestra en una pantalla. Al empleado que la maneja muchas veces se le llama el brush, y al mostrador, el brush desk. Muchas salas te dejan anotarte por teléfono o por app antes de llegar.',
          'Regístrate al llegar: aunque te hayas anotado a distancia, ve al mostrador en cuanto llegues para que sepan que estás ahí. Los nombres de los jugadores que no se han registrado se pueden saltar.',
          'Mesas de traslado obligatorio (must-move): algunas salas con mucho movimiento empiezan a los jugadores nuevos en una segunda mesa del mismo juego y los pasan a la mesa principal cuando se liberan asientos.',
        ],
      },
      {
        heading: 'Asegúrate de que la mesa esté jugando Hold’em',
        paragraphs: [
          'Muchas salas de póker tienen Pot-Limit Omaha junto al No-Limit Hold’em, a menudo con límites parecidos, así que un letrero que dice “1/2” no te dice el juego. Lee el letrero del juego en la mesa, o pregunta en el mostrador, antes de sentarte.',
          'En Omaha recibes cuatro cartas propias en lugar de dos, y tu mano de cinco cartas tiene que usar exactamente dos de tus cartas propias y exactamente tres cartas comunitarias. En Hold’em puedes usar cualesquiera cinco de tus siete cartas. En pot-limit puedes apostar hasta el tamaño del bote. Si alguien ya apostó, suma primero al bote lo que te cuesta igualar. El nuevo total es lo máximo que puedes añadir por encima del call si tienes fichas suficientes.',
          'La regla de las dos cartas toma por sorpresa a los jugadores de Hold’em. Supón que tienes A♠ K♣ Q♦ J♦ y el board es 9♠ 7♠ 5♠ 2♠ 4♣. En Hold’em, tu A♠ con cuatro picas del board sería un color al as. En Omaha no es color en absoluto: solo puedes usar tres cartas del board, así que necesitarías dos picas propias. Tu mejor mano es carta alta as-rey.',
        ],
        bullets: [
          'No-Limit Hold’em: dos cartas propias, y puedes usar cualesquiera cinco de tus siete cartas.',
          'Pot-Limit Omaha: cuatro cartas propias, y tienes que usar exactamente dos de ellas con exactamente tres cartas comunitarias.',
          'Si no estás seguro de qué juego se juega en una mesa, pregunta antes de sentarte.',
        ],
        cards: {
          caption: 'Una mano de Omaha: cuatro cartas propias en lugar de dos. Muchos jugadores de Hold’em dirían que aquí tienes color. Las páginas siguientes muestran por qué no es así.',
        },
      },
      {
        heading: 'Qué llevar y cuánto cuesta',
        paragraphs: [
          'Además de tu buy-in, cuenta con dos gastos. La sala cobra rake (la comisión de la casa), que conociste en el Curso 2.1. En muchas salas no se cobra nada cuando una mano termina antes del flop, y la comisión sale de los botes más grandes, hasta el tope anunciado. Algunas salas cobran por tiempo en su lugar. En muchas salas de Estados Unidos, los ganadores también le dan propina al crupier, como se explica en “Mantén el juego en marcha”. Las dos cosas salen de tus fichas, así que inclúyelas en tu presupuesto.',
        ],
        bullets: [
          'Edad e identificación con foto: el póker con dinero real es solo para adultos. Tener 18 años no basta si la sala exige 21. Revisa la ley local y los requisitos de la sala antes de ir. Las salas suelen pedir identificación con foto en la entrada y cuando compras o cambias fichas.',
          'Una chaqueta ligera: las salas de póker suelen estar frescas.',
          'Una cantidad fija que puedas permitirte cómodamente y tratar como entretenimiento. Nunca lleves dinero que necesitas para la renta o las cuentas.',
          'Preguntas: está bien decir en el mostrador “Es mi primera vez aquí. ¿Dónde consigo fichas?”. El personal está acostumbrado a ayudar a los recién llegados.',
        ],
      },
    ],
    keyTakeaways: [
      'Revisa el juego, las ciegas, el buy-in mínimo y máximo y la lista de espera antes de salir, y regístrate en el mostrador cuando llegues.',
      'Asegúrate de que la mesa esté jugando Hold’em. En Pot-Limit Omaha tienes que usar exactamente dos de tus cuatro cartas propias y exactamente tres cartas comunitarias.',
      'Incluye en tu presupuesto el rake y las propinas acostumbradas, además de tu buy-in.',
    ],
    mythBuster: {
      myth: 'Preguntar en el mostrador “¿Dónde compro fichas?” hará que todos te miren con desprecio.',
      truth: 'Cada sala hace las cosas un poco distinto, ya sea en la ventanilla de caja, con un chip runner o en la mesa. Los jugadores con experiencia hacen la misma pregunta en cada sala nueva.',
    },
    beginnerTrap:
      'Anotarte en una lista de espera por app, entrar a la sala, sentarte en la zona de descanso sin registrarte y luego preguntarte por qué tu nombre desapareció de la lista.',
    proTip:
      'Para tu primera visita, elige una tarde tranquila o el comienzo de la noche. Las listas son más cortas y el ritmo es más fácil de seguir que un viernes tarde por la noche.',
    actionLinks: [
      { label: 'Encuentra Salas De Póker En Vivo Y Listas De Espera Cerca De Ti' },
    ],
    quickCheck: {
      prompt: 'Antes de ir a una sala de póker, ¿qué debes revisar?',
      options: [
        'Qué juegos están activos y cómo funciona la lista de espera.',
        'Las cartas que te van a repartir.',
        'Quién ganará la próxima mano.',
        'Los colores de las fichas en todas las demás salas.',
      ],
      feedback: 'Una consulta rápida con la sala te ayuda a elegir una partida y a saber cómo conseguir asiento.',
    },
    transferExample: {
      prompt: 'Dos salas de póker anuncian el mismo juego. ¿Qué te dice cuánto cuesta sentarte en cada una?',
      options: [
        'El número de mesa',
        'Las ciegas y los límites del buy-in',
      ],
      explanation: 'Revisa los límites de apuesta y el buy-in permitido antes de elegir una mesa.',
      retryExample: 'Una partida de 1/2 tiene un buy-in mínimo de 80 y otra tiene un mínimo de 100. Revisa los límites de buy-in anunciados y cualquier cargo por asiento o por entrada antes de elegir.',
    },
  },

  'join-a-live-table': {
    headline: 'Únete a una mesa en vivo',
    summary:
      'Regístrate en el mostrador, toma el asiento que te asignen y compra fichas. Luego pregúntale al crupier si debes poner una ciega ahora o esperar a la ciega grande.',
    workedExample:
      'El floor te muestra un asiento vacío. Pregúntale al crupier si puedes esperar a la ciega grande antes de poner fichas para tu primera mano.',
    sections: [
      {
        heading: 'Cómo conseguir fichas y ocupar tu asiento',
        paragraphs: [
          'Cuando en el mostrador dicen tu nombre y te mandan a un asiento, compras fichas de una de tres formas, según la sala: en la ventanilla de caja (la caja o cage), con un empleado que lleva las fichas a la mesa (un chip runner), o con el crupier entre manos.',
          'Tu buy-in tiene que estar entre el mínimo y el máximo anunciados. Muchos jugadores entran con unas 100 ciegas grandes, que son 200 en 1/2, cuando eso cabe en su presupuesto. Entrega el dinero solo entre manos, nunca mientras se juega un bote.',
          'Recuerda las apuestas de mesa (table stakes) de la Fase 1: solo las fichas que tienes frente a ti cuando empieza una mano se pueden jugar en esa mano. No puedes agregar dinero de tu bolsillo durante una mano. Entre manos puedes agregar más fichas, hasta el máximo, pero en la mayoría de las salas no puedes sacar fichas de la mesa mientras sigues jugando.',
        ],
        bullets: [
          'Mantente dentro del buy-in mínimo y máximo anunciados.',
          'Entrega el dinero al crupier o al chip runner solo entre manos.',
          'Si tus fichas vienen en camino con un chip runner, algunas salas permiten que tu efectivo juegue mientras tanto. Pregúntale al crupier antes de tu primera mano.',
          'Acomoda tus fichas para que las de mayor valor se vean con facilidad.',
        ],
      },
      {
        heading: 'Poner ahora o esperar a la ciega grande',
        paragraphs: [
          'En la mayoría de las partidas de cash, un jugador nuevo pone una ciega para recibir cartas de inmediato o espera hasta que la ciega grande llegue a su asiento. El crupier te puede preguntar: “¿Quieres poner la ciega o esperar a la ciega grande?”.',
          'Poner ahora cuesta una ciega grande que de otro modo no pagarías, y tus ciegas normales igual llegan después. Esperar no cuesta nada; simplemente te quedas fuera unas cuantas manos. La mayoría de los principiantes deberían esperar: te ahorras la ciega extra y tienes unas cuantas manos para observar la mesa.',
          'Las reglas varían según la sala. Algunas reparten cartas a los jugadores nuevos sin que pongan nada, y si tu asiento está entre el botón y la ciega pequeña, la mayoría de las salas te hacen esperar hasta que el botón te haya pasado. Pregúntale al crupier qué se aplica.',
        ],
        bullets: [
          'Esperar a la ciega grande es gratis. Poner ahora cuesta una ciega grande extra.',
          'Usa las manos que te quedas fuera para notar quién juega muchas manos y quién juega pocas.',
          '¿Te sentaste entre el botón y la ciega pequeña? Cuenta con esperar hasta que pase el botón.',
        ],
      },
    ],
    keyTakeaways: [
      'Compra fichas entre manos en la caja, con un chip runner o con el crupier, dentro del buy-in mínimo y máximo anunciados.',
      'Solo juegan las fichas que están en la mesa: no puedes agregar dinero durante una mano.',
      'Esperar a la ciega grande suele ser la forma más barata de empezar. Pregúntale al crupier por la regla de la sala.',
    ],
    mythBuster: {
      myth: 'Poner una ciega de inmediato no cuesta nada extra y te mete antes en la acción.',
      truth: 'Poner ahora cuesta una ciega grande extra, y tus ciegas normales igual llegan. Esperar unas cuantas manos no cuesta nada.',
    },
    beginnerTrap:
      'Sentarte nervioso, poner una ciega extra enseguida y meterte en un bote grande antes de revisar el valor de las fichas o de observar a los demás jugadores.',
    proTip:
      'Mientras esperas tu primera ciega grande, respira, acomoda tus fichas en columnas ordenadas y fíjate en qué jugadores entran en más botes.',
    actionLinks: [
      { label: 'Explora Salas De Póker Y Partidas Activas' },
    ],
    quickCheck: {
      prompt: 'Acabas de ocupar un asiento vacío en una mesa de cash en vivo. ¿Qué debes preguntar antes de entrar en tu primera mano?',
      options: [
        'Si al unirte te toca el botón.',
        'Si debes poner una ciega ahora o esperar a la ciega grande.',
        'Si puedes jugar la mano actual después de ver el flop.',
        'Si las fichas del último jugador son tuyas.',
      ],
      feedback: 'Las reglas para poner la ciega o esperar pueden variar. El crupier te puede decir cuándo puedes entrar.',
    },
    transferExample: {
      prompt: 'Te unes justo después de que pasó la ciega grande. ¿Quién te puede explicar tus opciones para poner la ciega en tu primera mano?',
      options: [
        'El crupier',
        'Un jugador de la otra partida',
      ],
      explanation: 'Las salas pueden dejar que un recién llegado ponga la ciega o espere a la ciega grande.',
      retryExample: 'Si te ofrecen un asiento nuevo entre las ciegas, pregúntale al crupier si debes poner la ciega o esperar a tu ciega grande según las reglas de esa sala.',
    },
  },

  'stack-and-count-chips': {
    headline: 'Acomoda y cuenta tus fichas',
    summary:
      'Mantén juntas las fichas iguales y las de mayor valor a la vista. Una columna contada de veinte te da una forma rápida de valorar la siguiente columna.',
    workedExample:
      'Tienes veinte fichas de 5 y una sola ficha de 25. Mantén a la vista la ficha más grande. Tu stack suma 125.',
    sections: [
      {
        heading: 'Las columnas ordenadas facilitan contar',
        paragraphs: [
          'Como viste en la Fase 1, los jugadores acomodan las fichas en columnas de 20. Una columna completa de fichas rojas de 5 vale 100, media columna (10 fichas) vale 50 y cinco fichas valen 25. Las columnas ordenadas te dejan saber tu stack de un vistazo.',
        ],
        bullets: [
          'Mantén las columnas completas en exactamente 20 fichas: una columna de 1 vale 20, una de 5 vale 100 y una de 25 vale 500.',
          'Mantén tus fichas de mayor valor, como las verdes de 25 y las negras de 100, al frente, donde todos puedan verlas.',
          'Deja unas cuantas fichas pequeñas sueltas a un lado para las ciegas, las propinas y las apuestas pequeñas, así no tienes que deshacer columnas completas.',
        ],
        chips: [
          { label: 'Al frente: una ficha negra de 100' },
          { label: 'Al frente: cuatro fichas verdes de 25 (100)' },
          { label: 'Atrás: una columna de fichas rojas de 5 (100). Total 300' },
        ],
      },
      {
        heading: 'Lleva la cuenta del bote',
        paragraphs: [
          'En línea, la pantalla muestra el bote. En una mesa en vivo llevas la cuenta tú mismo. No intentes contar el montón del centro. Suma cada ronda de apuestas cuando se cierra.',
          'Ejemplo en 1/2: el cutoff sube a 10, el botón iguala, la ciega pequeña se retira y la ciega grande iguala. El bote son 10 de cada uno de esos tres jugadores más la ficha de 1 de la ciega pequeña: 31. En el flop la ciega grande pasa, el cutoff apuesta 15, el botón iguala y la ciega grande se retira, lo que suma 30. Así llegan 61 al turn. En la mesa, con acercarte es suficiente.',
        ],
        bullets: [
          'Lleva la cuenta del bote sumando cada ronda: antes del flop, luego las apuestas del flop, luego las del turn.',
          'En los juegos sin límite (no-limit), muchas salas no te cuentan el bote, pero puedes pedirle al crupier que extienda las fichas para verlas.',
          'En los juegos con límite de bote (pot-limit), como Pot-Limit Omaha, el crupier te dice el tamaño del bote, porque fija la apuesta máxima permitida.',
        ],
      },
      {
        heading: 'Cambiar a fichas de mayor valor y cobrar',
        paragraphs: [
          'Si tu stack se llena de fichas pequeñas, pídele al crupier entre manos que te haga “color up”, es decir, que te las cambie por menos fichas más grandes por el mismo valor total.',
          'Cuando estés listo para dejar una partida de cash, termina la mano y luego llévate todas tus fichas. Muchas salas te dan un rack de plástico para cargarlas. Cámbialas por efectivo en la caja. Las fichas de torneo son distintas: no tienen valor en efectivo, y cualquier premio sigue la tabla de pagos del torneo.',
        ],
        bullets: [
          'Cambia a fichas de mayor valor entre manos cuando tu stack se llene de fichas.',
          'Para cobrar, retírate cuando termine una mano, pon todas tus fichas en el rack y llévalas a la caja.',
          'Las fichas de torneo no se pueden cambiar por dinero.',
        ],
      },
    ],
    keyTakeaways: [
      'Acomoda las fichas en columnas de 20 y mantén al frente y a la vista las de mayor valor.',
      'Lleva la cuenta del bote ronda por ronda en lugar de adivinar mirando el montón del centro.',
      'Para dejar una partida de cash, pon todas tus fichas en el rack después de una mano y cámbialas en la caja.',
    ],
    mythBuster: {
      myth: 'En el No-Limit Hold’em en vivo, el crupier siempre te dirá exactamente cuánto hay en el bote.',
      truth: 'En muchas salas sin límite, el crupier no cuenta el bote, aunque puedes pedir ver las fichas extendidas. Llevar la cuenta del bote es tu trabajo. Los juegos con límite de bote son distintos, porque el bote fija la apuesta máxima.',
    },
    beginnerTrap:
      'Perder la cuenta del bote y apostar 10 en un bote de 120 en el turn, una apuesta menor que una décima parte del bote.',
    proTip:
      'Practica decirte el tamaño del bote acumulado mientras miras o juegas. Después de un par de sesiones se vuelve automático.',
    quickCheck: {
      prompt: 'Tienes veinte fichas de 5 cada una y una ficha de 25. ¿Cuál es tu total?',
      options: [
        '100.',
        '105.',
        '125.',
        '525.',
      ],
      feedback: 'Veinte por cinco es 100. Los 25 extra hacen 125.',
    },
    transferExample: {
      prompt: 'Cinco fichas de 10 cada una y tres de 1 cada una, ¿qué total forman?',
      options: [
        '8',
        '53',
      ],
      explanation: 'Cuenta el valor por denominación. 5 × 10 más 3 × 1 es 53.',
      retryExample: 'Cuatro fichas de 5, dos de 25 y tres de 1 forman 20 + 50 + 3 = 73.',
    },
  },

  'optional-rules': {
    headline: 'Pregunta por las reglas opcionales',
    summary:
      'Algunas mesas ofrecen una ciega extra, un segundo board o un bote especial. Pregúntale al crupier cómo funciona y si tienes opción antes del reparto.',
    workedExample:
      'Un jugador pide correrla dos veces (run it twice). Pregúntale al crupier qué significa eso para este bote y quién tiene que estar de acuerdo antes de tomar una decisión.',
    sections: [
      {
        heading: 'Straddles y repartir las ciegas',
        paragraphs: [
          'Straddle: como aprendiste en el Curso 2.1, un jugador (normalmente el que está under the gun, o el botón en algunas salas) puede poner una ciega extra, normalmente del doble de la ciega grande, antes de repartir las cartas. Una partida de 1/2 tiene entonces ciegas de 1, 2 y 4 en esa mano, y quien hizo el straddle actúa último antes del flop. Consulta las reglas. En algunas partidas es obligatorio, pero en esta mesa es opcional. Como principiante, está bien no hacerlo: pone fichas antes de ver tus cartas y hace más grande la mano en relación con tu stack: 200 fichas son 100 ciegas grandes de 2, pero solo 50 straddles de 4.',
          'Repartir las ciegas (chop): cuando todos se retiran hasta la ciega pequeña, la ciega pequeña y la ciega grande pueden acordar hacer “chop”, es decir, que las dos recuperen sus ciegas y empiece la siguiente mano, para que ninguna pague rake en un bote diminuto. Sé coherente: o siempre haces chop o nunca. Aceptar con una mano débil y negarte cuando ves que tienes ases en mano es mala etiqueta.',
        ],
        bullets: [
          'El straddle es una ciega extra. En esta mesa puedes rechazarlo.',
          'Chop: las dos ciegas recuperan sus fichas cuando todos los demás se retiran. Elige una política y mantenla.',
        ],
      },
      {
        heading: 'Correrla dos veces y bomb pots',
        paragraphs: [
          'Correrla dos veces (run it twice): cuando dos jugadores están all-in antes del river en una partida de cash, muchas salas les permiten acordar repartir dos veces las cartas que faltan. Cada reparto entrega la mitad del bote. No cambia quién es favorito ni cuánto gana en promedio cada jugador a lo largo de muchas manos. Solo hace que un resultado individual sea menos de todo o nada.',
          'Bomb pot: algunas mesas juegan de vez en cuando una mano en la que todos los jugadores ponen una cantidad fija, como 5 ciegas grandes, no hay apuestas antes del flop y todos ven el flop. Algunos bomb pots reparten dos boards y dividen el bote entre ellos, así que una mano que gana solo un board gana solo la mitad. Con tantos jugadores dentro, un solo par rara vez es lo bastante fuerte para jugar un bote grande. Pregunta si puedes quedarte fuera de uno.',
        ],
        bullets: [
          'Correrla dos veces: el mismo bote, dividido entre dos repartos. Tu resultado promedio sigue igual y las oscilaciones se reducen.',
          'Bomb pots: todos ven el flop, así que hace falta una mano fuerte para jugar un bote grande.',
        ],
      },
    ],
    keyTakeaways: [
      'Si el straddle es voluntario, puedes rechazarlo, y está bien no hacerlo mientras aprendes.',
      'Al acordar que cada jugador recupere su ciega, sé coherente: siempre haz chop o nunca lo hagas.',
      'Correrla dos veces divide el mismo bote entre dos repartos. En un bomb pot de Hold’em todos los participantes ven el flop. Un solo par es vulnerable ante tantos rivales.',
    ],
    mythBuster: {
      myth: 'Correrla dos veces ayuda al jugador que va perdiendo y perjudica al que va ganando.',
      truth: 'Sin comisiones adicionales, correrla dos veces le da a cada jugador la misma parte promedio del bote que correrla una vez. Solo reduce las oscilaciones.',
    },
    beginnerTrap:
      'Meter todo tu stack con top pair (par máximo) en un bomb pot de ocho jugadores. Siete rivales tienen 14 cartas ocultas, y uno de ellos a menudo tiene doble par, un set o una escalera.',
    proTip:
      'Poco después de sentarte, pregúntale a tu vecino en un momento tranquilo: “¿Aquí se suele hacer chop de ciegas?”. Una pregunta amable evita una sorpresa incómoda.',
    quickCheck: {
      prompt: 'Alguien pide correrla dos veces. Nunca has oído esa expresión. ¿Qué debes hacer?',
      options: [
        'Preguntarle al crupier cómo se manejarían el bote y las cartas que faltan.',
        'Suponer que tienes que poner tu apuesta dos veces.',
        'Suponer que el primer board se va a descartar.',
        'Aceptar antes de preguntar quién tiene que dar su consentimiento.',
      ],
      feedback: 'Las reglas de la sala y los jugadores involucrados determinan si se pueden hacer varios repartos.',
    },
    transferExample: {
      prompt: '¿“Correrla dos veces” normalmente significa duplicar la cantidad que ya está en el bote?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'Cuando la mesa lo permite, los repartos separados dividen el mismo bote. Pregunta por el procedimiento de la sala.',
      retryExample: 'Dos jugadores acuerdan correr dos veces un bote de 90 fichas. Con mitades iguales y sin ficha sobrante, cada board entrega 45 de ese mismo bote.',
    },
  },

  'rehearse-first-session': {
    headline: 'Ensaya tu primera sesión',
    summary:
      'Practica encontrar tu asiento, poner una ciega y jugar un turno con créditos de juego. Concéntrate en una acción a la vez.',
    workedExample:
      'En una mano de práctica, encuentra tus cartas propias, el botón y la cantidad para igualar antes de decidir. Repasa la estrategia al terminar la mano.',
    sections: [
      {
        heading: 'Encuentra tu asiento y el botón',
        paragraphs: [
          'Imagina una mesa de seis jugadores. Tus dos cartas están frente a ti. El botón del crupier está un asiento a tu derecha, así que tú eres la ciega pequeña.',
          'Antes de elegir una acción, encuentra el botón y al jugador al que le toca. En una mesa en vivo, el crupier te puede decir a quién le toca.',
        ],
        bullets: [
          'Identifica tus dos cartas.',
          'Encuentra el botón para saber dónde actúas en la mano.',
        ],
      },
      {
        heading: 'Lee el precio antes de actuar',
        paragraphs: [
          'Pusiste 1 ficha como ciega pequeña. La ciega grande es de 2 fichas y el botón sube a 6. Cuando llega tu turno, igualar cuesta 5 más, porque la ficha que pusiste cuenta.',
          'Prueba decir en voz alta la acción y la cantidad. Puedes retirarte sin agregar nada, igualar con 5 más o subir a 10 como mínimo.',
        ],
        bullets: [
          'El precio de un call es la apuesta actual menos lo que ya pusiste en esta ronda.',
          'Si la cantidad no está clara, pregunta antes de actuar.',
        ],
      },
      {
        heading: 'Tu lista de revisión para la primera visita',
        paragraphs: [
          'Repasa la Fase 2 en el orden en que la vas a encontrar en una sala de póker real. Ensaya cada paso primero en una mesa con créditos de juego, para que el día de la visita te resulte familiar.',
        ],
        bullets: [
          'Antes de ir, consulta la ley local y la edad mínima de la sala. Si alguna exige 21 años, tener 18 no basta. Lleva identificación con foto. Confirma que sea No-Limit Hold’em y revisa las ciegas, los límites de entrada y la lista de espera.',
          'Al llegar: regístrate en el mostrador, compra fichas y espera a la ciega grande.',
          'En cada turno: espera tu turno, di tu acción y la cantidad, y luego mueve tus fichas en un solo movimiento.',
          'En cada mano: mantén una ficha sobre tus cartas y, en el showdown, pon las dos cartas en la mesa y deja que hablen.',
          'Toda la sesión: nada de hablar de manos vivas, nada de sermones, y pide al floor si algo no está claro.',
          'Al irte: pon tus fichas en el rack después de una mano y cámbialas en la caja.',
        ],
      },
    ],
    keyTakeaways: [
      'Encuentra tus cartas, el botón del crupier y al jugador al que le toca.',
      'Revisa cuánto pusiste ya antes de pagar un call.',
      'Ensaya toda la visita en orden, desde el registro hasta el cobro. A continuación, la Fase 3 pasa a la estrategia: qué manos jugar y cómo calcular el precio de un call.',
    ],
    mythBuster: {
      myth: 'Ante una subida a 6, igualar siempre cuesta 6 más.',
      truth: 'Las ciegas vivas y las apuestas de esta calle cuentan para el call.',
    },
    beginnerTrap:
      'Actuar mientras el jugador que va antes que tú todavía está decidiendo puede regalar información.',
    proTip:
      'Dite el precio antes de actuar. En este ejemplo, seis menos uno deja cinco más para igualar.',
    quickCheck: {
      prompt: 'Te sientas por primera vez en una mesa de práctica. ¿Qué debes identificar antes de pulsar una acción?',
      options: [
        'Tus cartas, a quién le toca y el precio para igualar.',
        'Solo el color de tu stack.',
        'Solo el tamaño del stack más grande.',
        'Quién ganó la mano anterior.',
      ],
      feedback: 'Empieza leyendo la mano actual. El botón del crupier y el asiento resaltado te ayudan a seguir la acción.',
    },
    transferExample: {
      prompt: 'Ves un botón de acción brillante. Antes de tocarlo, ¿qué cantidad importa?',
      options: [
        'El número de cartas que quedan en la baraja',
        'El precio mostrado para continuar',
      ],
      explanation: 'Confirma a quién le toca, la acción que se ofrece y su costo en fichas.',
      retryExample: 'La pantalla ofrece “Igualar 14” mientras tu stack es de 60. Lee la cantidad mostrada para igualar y revisa la acción antes de pulsar.',
    },
  },
});
