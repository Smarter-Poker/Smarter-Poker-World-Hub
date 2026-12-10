/**
 * POKER ACADEMY, SPANISH LESSONS: PHASE 4 (Courses 4.1 to 4.4)
 * ===========================================================================
 * Neutral Latin American Spanish ("tú") translation of the 20 Phase 4
 * lessons and their practice (transfer) examples, keyed by lesson topic
 * (src/content/academy/lessonRegistry.mjs LESSON_SLOTS[].topic), in course
 * order.
 *
 * Contract (docs: the Spanish Academy brief): only strings are translated.
 * Every object mirrors the English lesson returned by
 * getLessonContent(lessonIdForTopic(topic)) plus its transfer example, with
 * the same keys, the same array lengths and the same order. Card codes,
 * inline card symbols, numbers and chip amounts are copied exactly. Card
 * arrays, mathBox numbers and answer indexes are not repeated here; the
 * wiring layer takes them from the English source.
 *
 * Term choices follow lingoBilingual.js and videoCaptionsEs.json: bote,
 * tablero, proyecto, farol, semi-farol, igualar, retirarse, pasar, subir,
 * apuesta de continuación (c-bet), enfrentamiento final (showdown),
 * categoría for the four postflop hand buckets.
 *
 * Parity is pinned by __tests__/academy-es-phase4.test.mjs.
 * ===========================================================================
 */

export const LESSONS_ES_PHASE_4 = Object.freeze({
  // Course 4.1
  'what-the-flop-gave-you': {
    headline: '¿Qué te dio el flop?',
    summary: 'Compara tus dos cartas con el flop. Identifica qué tienes ahora, qué cartas podrían mejorarlo y qué manos más fuertes son posibles.',
    workedExample: 'Tienes as-dama. En dama-siete-dos, tienes un par de damas con el as como kicker, lo que se llama par mayor (top pair). En jota-diez-cuatro no tienes par, pero un rey te daría as-rey-dama-jota-diez, una escalera. Ese proyecto que necesita una sola carta concreta se llama proyecto de escalera interna (gutshot).',
    sections: [
      {
        heading: 'Nombra lo que tienes ahora mismo',
        paragraphs: [
          'La Fase 3 te llevó al flop con manos iniciales sensatas y te enseñó a contar outs y a calcular el precio de igualar. A partir de aquí hay cartas comunitarias a la vista, y cada decisión empieza con una pregunta sencilla: ¿qué forman mis dos cartas con este tablero?',
          'Los jugadores usan nombres cortos para las respuestas más comunes. Apréndelos ahora, porque el resto de esta fase los usa.',
        ],
        bullets: [
          'Par mayor (top pair): una de tus cartas empareja la carta más alta del tablero. Con as-dama en Q-7-2 tienes par mayor con el as como kicker.',
          'Par superior (overpair): un par de mano más alto que todas las cartas del tablero, como un par de jotas en 9-6-2.',
          'Par medio, par bajo o par inferior (underpair): emparejas una carta más baja del tablero, o tienes un par de mano por debajo de la carta más alta del tablero, como un par de nueves en K-7-2.',
          'Manos muy fuertes: doble par, un set, una escalera, un color o algo mejor.',
          'Proyectos: cuatro cartas para un color (un proyecto de color, 9 outs), cuatro cartas seguidas abiertas por ambos extremos (un proyecto de escalera abierta, 8 outs) o cuatro cartas que necesitan un valor en el medio (un gutshot, 4 outs).',
          'Nada: sin par y sin un proyecto real, a menudo solo cartas altas. Los jugadores lo llaman aire.',
        ],
        cards: {
          caption: 'Con as-dama en Q-7-2: par mayor con el as como kicker.',
        },
      },
      {
        heading: 'Clasifica tu mano en una de cuatro categorías',
        paragraphs: [
          'Cuando ya sabes nombrar tu mano, colócala en una categoría. Cada categoría tiene una tarea sencilla, así que la categoría te dice más o menos hasta qué tamaño quieres que crezca el bote.',
          'Una categoría describe la fuerza en este tablero, no en general. Par mayor con el as como kicker en K♥ 7♦ 2♣ es una mano fuerte. El mismo par mayor en J♠ 10♠ 9♥, donde hay escaleras y proyectos de color por todas partes, es mucho más frágil.',
        ],
        bullets: [
          'Categoría 1, muy fuerte (doble par, sets, escaleras, colores y mejores): haz crecer el bote durante varias rondas de apuestas.',
          'Categoría 2, un par fuerte (pares superiores, par mayor con buen kicker): apuesta por valor, pero frena cuando un rival haga una subida grande.',
          'Categoría 3, media (par medio, par mayor débil, pares inferiores): mantén el bote pequeño e intenta llegar al enfrentamiento final (showdown) gastando poco.',
          'Categoría 4, proyectos y nada: los proyectos fuertes pueden apostar (aprenderás cómo en el Curso 4.4); las manos débiles suelen pasar y abandonar ante una apuesta.',
        ],
      },
      {
        heading: 'Vuelve a clasificar con cada carta nueva',
        paragraphs: [
          'La categoría puede cambiar cada vez que llega una carta. Con Q♣ Q♦ en J♥ 8♠ 3♥ tienes un par superior, Categoría 2. Si el turn es el 10♥, un tercer corazón permite que las manos con dos corazones hagan color, y manos como 9-7 ahora hacen escalera. Tus damas bajan a la Categoría 3.',
          'Los dos errores clásicos son construir un bote enorme con una mano de Categoría 3, de modo que solo siguen las manos mejores, y pasar una y otra vez con una mano de Categoría 1, de modo que las manos más débiles nunca te pagan.',
        ],
        cards: {
          caption: 'Un par superior en el flop se convierte en una mano media después del 10♥.',
        },
      },
    ],
    keyTakeaways: [
      'Primero nombra tu mano: par mayor, par superior, un par más bajo, una mano muy fuerte, un proyecto o nada.',
      'Colócala en una categoría: la muy fuerte hace crecer el bote, el par fuerte apuesta por valor, la media mantiene el bote pequeño, y los proyectos y la nada apuestan solo con un motivo claro.',
      'Vuelve a clasificarla cada vez que el turn o el river cambien el tablero.',
    ],
    mythBuster: {
      myth: 'Cualquier par es una buena mano después del flop.',
      truth: 'La fuerza de un par depende del tablero. Par mayor en un tablero tranquilo con rey alto es fuerte. Un par bajo, o cualquier par en un tablero con muchas escaleras y colores posibles, suele ser una mano para jugar barata.',
    },
    beginnerTrap: 'Tratar par mayor con un kicker débil, como Q-5 en Q-J-8, como una mano muy fuerte y meter todo tu stack.',
    proTip: 'Di en silencio el nombre de tu mano y su categoría en cada flop, por ejemplo “segundo par, Categoría 3, bote pequeño”. Una sola frase evita muchos errores caros.',
    quickCheck: {
      prompt: 'Tienes as-dama en un flop de jota-diez-cuatro. ¿Qué valor en el turn te da escalera?',
      options: [
        'Dama',
        'Rey',
        'Nueve',
      ],
      feedback: 'Un rey te da diez, jota, dama, rey y as. Una dama, en cambio, emparejaría tu mano.',
    },
    transferExample: {
      prompt: 'Tienes J-9 en Q-10-3. ¿Qué valor en el turn hace una escalera al rey?',
      options: [
        'Un rey',
        'Un as',
      ],
      explanation: 'K-Q-J-10-9 son cinco valores consecutivos. Un as todavía deja un hueco.',
      retryExample: 'Tienes Q-J en 10-9-2. Un rey en el turn une 9-10-J-Q-K para una escalera al rey.',
    },
  },
  'read-the-flop': {
    headline: 'Lee el flop',
    summary: 'Tres valores separados de palos distintos dejan pocos proyectos inmediatos. Cuando los valores se conectan o los palos coinciden, más cartas del turn pueden cambiar quién va por delante.',
    workedExample: 'Compara K♠ 7♦ 2♣ con J♥ 10♥ 8♠. En el primer flop nadie puede tener un proyecto de escalera ni un proyecto de color. En el segundo, dos corazones permiten proyectos de color, y los valores cercanos permiten escaleras y proyectos de escalera, así que muchas cartas del turn pueden cambiar quién va por delante.',
    sections: [
      {
        heading: 'Tableros secos: pocos proyectos, pocos cambios',
        paragraphs: [
          'La textura del tablero es la forma en que encajan entre sí las cartas del flop. Mira K♠ 7♦ 2♣. Los tres palos son distintos, lo que los jugadores llaman un flop arcoíris (rainbow), así que nadie tiene un proyecto de color. Los valores están muy separados, así que nadie tiene tampoco cuatro cartas hacia una escalera.',
          'Un flop así se llama seco. Quien va por delante ahora normalmente seguirá por delante en el river, porque pocas cartas del turn y del river pueden cambiar el orden de las manos.',
        ],
        bullets: [
          'Señales de un flop seco: tres palos distintos, valores con grandes huecos (K-7-2, A-8-3, Q-6-2) o un par en el tablero (Q-Q-4).',
          'En los flops secos, los jugadores casi siempre tienen un par o nada. Hay pocos proyectos a los que cobrar con una apuesta.',
        ],
      },
      {
        heading: 'Tableros húmedos: muchos proyectos, muchos cambios',
        paragraphs: [
          'Ahora mira J♥ 10♥ 8♠. Dos cartas comparten palo, lo que los jugadores llaman un flop de dos palos (two-tone), así que cualquiera con dos corazones tiene un proyecto de color. Los valores están cerca, así que un jugador con Q-9 o 9-7 ya tiene escalera, y manos como K-Q, 9-x o 7-x tienen proyectos de escalera.',
          'Un flop así se llama húmedo. Cualquier corazón, y cualquier dama, nueve o siete, puede cambiar quién va por delante en el turn. Eso significa que una mano que lidera ahora puede ser superada fácilmente más adelante.',
        ],
        bullets: [
          'Señales de un flop húmedo: dos o tres cartas de un mismo palo y valores cercanos entre sí (J-10-8, 10-9-7, 9-8-6).',
          'En los flops húmedos, más manos de tu rival son proyectos, dobles pares y escaleras, así que las manos medias corren más peligro.',
          'El Curso 4.2 muestra cómo la textura cambia el tamaño de tus apuestas.',
        ],
      },
      {
        heading: 'Dos preguntas en cada flop',
        paragraphs: [
          'No necesitas memorizar cientos de flops. Hazte dos preguntas cada vez y sabrás si el tablero es seco o húmedo.',
        ],
        bullets: [
          'Palos: ¿son los tres distintos (arcoíris), hay dos iguales (dos palos) o son los tres iguales (monocolor)?',
          'Valores: ¿están separados, o caben dentro de un tramo de cinco valores donde las escaleras se vuelven posibles?',
        ],
      },
    ],
    keyTakeaways: [
      'Los flops secos (K-7-2 arcoíris, A-8-3) tienen pocos proyectos, así que la mano que lidera ahora normalmente sigue liderando después.',
      'Los flops húmedos (J-10-8 de dos palos, 9-8-6 de dos palos) tienen muchos proyectos, así que muchas cartas del turn pueden cambiar quién va por delante.',
      'Revisa los palos y los huecos entre valores en cada flop para distinguir seco de húmedo.',
    ],
    mythBuster: {
      myth: 'Un flop son solo tres cartas al azar, así que su aspecto no importa.',
      truth: 'La misma mano puede ser fuerte en un flop y frágil en otro. Par mayor en K-7-2 arcoíris rara vez es superado. Par mayor en J-10-8 con dos corazones puede ser superado por muchas cartas del turn.',
    },
    beginnerTrap: 'Mirar solo tus dos cartas y no ver que el tablero le da a tu rival una escalera o un proyecto de color.',
    proTip: 'Practica nombrar cada flop como “seco” o “húmedo” en un par de segundos en el laboratorio de textura del tablero (Board Texture) de Smarter.Poker.',
    quickCheck: {
      prompt: '¿Qué flop ofrece a la vez un proyecto de escalera y un proyecto de color a más manos iniciales?',
      options: [
        'La jota de corazones, el diez de corazones y el nueve de tréboles',
        'El rey de corazones, el siete de tréboles y el dos de picas',
        'El as de tréboles, el ocho de diamantes y el tres de corazones',
      ],
      feedback: 'La jota, el diez y el nueve son valores consecutivos. Los dos corazones también dan un proyecto de color a quien tenga dos corazones.',
    },
    transferExample: {
      prompt: '¿Qué flop está más conectado, 9♥ 8♥ 7♣ o K♠ 7♥ 2♦?',
      options: [
        'K♠ 7♥ 2♦',
        '9♥ 8♥ 7♣',
      ],
      explanation: 'Los valores vecinos y los dos corazones ofrecen más proyectos inmediatos.',
      retryExample: 'Un flop 10♣ 9♣ 8♦ ofrece proyectos de escalera y de color. A♠ 7♥ 2♦ tiene huecos más amplios entre valores y tres palos distintos.',
    },
  },
  'paired-and-single-suit-boards': {
    headline: 'Detecta tableros emparejados y de un solo palo',
    summary: 'Un par en el tablero hace posibles los full house. Tres cartas comunitarias de un mismo palo significan que alguien ya puede tener color.',
    workedExample: 'El tablero muestra tres tréboles. Un rival con dos tréboles ya tiene cinco tréboles. Un cuarto trébol permitiría hacer color a alguien con un solo trébol.',
    sections: [
      {
        heading: 'Flops emparejados',
        paragraphs: [
          'En un flop como Q♠ Q♦ 5♣, solo quedan dos damas entre las cartas no vistas, así que es difícil que alguien tenga tres damas. La mayoría de las veces ambos jugadores han fallado, y el jugador con un par de mano o cartas altas suele tener la mejor mano.',
          'Un par en el tablero también hace posibles los full house. Un jugador con 5-5 ya tiene full de cincos con damas. Cuando un jugador hace una subida grande en un tablero emparejado, toma en serio la posibilidad de un trío o un full house.',
        ],
        bullets: [
          'Los flops emparejados altos (Q-Q-5, K-K-4) suelen ser secos: pocas manos mejoraron y las apuestas pequeñas a menudo ganan el bote.',
          'Los flops emparejados bajos (6-6-2, 4-4-2) favorecen un poco más al jugador que igualó antes del flop, porque quienes igualan juegan más cartas pequeñas.',
        ],
      },
      {
        heading: 'Flops monocolor',
        paragraphs: [
          'Un flop monocolor tiene tres cartas de un mismo palo, como J♠ 8♠ 4♠. Cualquiera con dos picas ya tiene color. Cualquiera con una pica tiene un proyecto de color que necesita una pica más.',
          'Si tienes un par fuerte sin pica, como K♥ K♦, no tienes forma de hacer color tú mismo, y cada pica en el turn o el river debilita tu mano. Juega estas manos con más cuidado: apuestas más pequeñas, más pases y prudencia si alguien sube.',
          'Tener el as del palo importa. Con el A♠ en tu mano, nadie más puede tener el mejor color posible.',
        ],
        cards: {
          caption: 'Reyes sin pica en un flop monocolor.',
        },
      },
      {
        heading: 'Flops con as',
        paragraphs: [
          'En un flop como A♦ 9♣ 4♥, piensa en quién es más probable que tenga un as. El jugador que subió antes del flop tiene muchas manos con as en su tabla de subidas (A-K, A-Q, A-J, A-A). Un jugador que solo igualó normalmente habría resubido con sus mejores ases, así que le quedan menos ases fuertes en su rango.',
          'Un as en el flop también cambia tu propia mano. K♣ K♥ era antes un par superior, pero ahora cualquier as lo supera. Trátalo como una mano media: mantén el bote pequeño en lugar de apostar fuerte tres veces.',
        ],
        cards: {
          caption: 'Los reyes pasan a ser una mano media cuando sale un as en el flop.',
        },
      },
    ],
    keyTakeaways: [
      'Los flops emparejados son difíciles de ligar, pero una subida grande en ellos a menudo significa trío o full house.',
      'En los flops monocolor, dos cartas del palo ya hacen color; una carta del palo es un proyecto.',
      'Los flops con as favorecen a quien subió antes del flop y convierten los reyes o las damas en manos medias.',
    ],
    mythBuster: {
      myth: 'En un flop monocolor debes apostar enorme con un par superior para espantar los proyectos de color.',
      truth: 'Una apuesta enorme hace que se retiren las manos peores a las que ganas y mantiene dentro los colores que te ganan. Las apuestas más pequeñas o los pases pierden menos cuando vas por detrás.',
    },
    beginnerTrap: 'Apostar fuerte en cada calle con un par de reyes en un tablero A-9-4 porque los reyes son una mano inicial premium. Después de que llega el as, te igualarán sobre todo manos mejores.',
    proTip: 'En un flop monocolor, mira primero los palos de tus cartas. Tener el as o el rey de ese palo cambia mucho tus opciones.',
    quickCheck: {
      prompt: 'Las tres cartas del flop son tréboles en Hold’em. ¿Qué debe tener un rival para tener ya color?',
      options: [
        'Un trébol',
        'Cualquier par de mano',
        'Dos tréboles',
      ],
      feedback: 'Tres tréboles en la mesa más dos tréboles en la mano suman cinco. Un trébol en la mano da solo cuatro por ahora.',
    },
    transferExample: {
      prompt: 'Salen tres diamantes en el flop y tú tienes un solo diamante. ¿Ya tienes color?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'Tres en el tablero más uno en la mano son cuatro. Un color necesita cinco.',
      retryExample: 'En K♣ 8♣ 3♣, un jugador que solo tiene el A♣ suma cuatro tréboles entre su mano y el tablero. Todavía necesita un quinto trébol para hacer color.',
    },
  },
  'strongest-possible-hand': {
    headline: '¿Quién puede tener la mano más fuerte?',
    summary: 'Piensa en las manos que podría tener cada jugador. Un jugador puede tener manos más fuertes en promedio mientras otro tiene más de las combinaciones más fuertes de todas.',
    workedExample: 'Un jugador en primera posición sube y la ciega grande iguala. En A♠ K♦ 5♣, quien subió tiene ases, reyes y as-rey con mucha más frecuencia. En 7♥ 6♣ 5♦, la ciega grande tiene más escaleras y dobles pares, porque iguala con manos como 8-4 y 6-5 que una subida cerrada desde primera posición tira.',
    sections: [
      {
        heading: '¿A las manos de quién les gusta más este tablero?',
        paragraphs: [
          'Casi nunca conoces las dos cartas exactas de un rival. En su lugar, piensa en todo el grupo de manos que podría tener. Los jugadores llaman a este grupo un rango. En la Fase 3 viste los rangos como tablas de manos iniciales: las manos con las que un jugador sube o iguala desde cada asiento.',
          'Supón que un jugador sube desde primera posición con una tabla cerrada y la ciega grande iguala. El flop es A♠ K♦ 5♣. La tabla de quien subió está llena de A-A, K-K, A-K y A-Q. La ciega grande normalmente resube antes del flop con sus mejores manos e iguala con muchas manos como 8-7 del mismo palo y Q-9 que fallaron este flop por completo.',
          'Cuando el rango de un jugador tiene más manos buenas en un tablero, ese jugador tiene la ventaja de rango. Un jugador con ventaja de rango puede apostar pequeño y a menudo, porque a las muchas manos débiles del rival les cuesta continuar.',
        ],
      },
      {
        heading: '¿Quién tiene más de las mejores manos?',
        paragraphs: [
          'Una segunda pregunta es quién tiene más de las manos más fuertes, como sets, dobles pares, escaleras y colores. Eso se llama ventaja de manos máximas (nut advantage). Las nuts son la mejor mano posible en el tablero.',
          'Cambia el flop a 7♥ 6♣ 5♦. Quien subió desde primera posición todavía tiene pares altos como A-A y K-K, y puede tener un set con 7-7 o 6-6. Pero la ciega grande iguala con muchas más manos bajas conectadas: 9-8 y 8-4 hacen escalera, y 7-6, 7-5 y 6-5 hacen doble par. En este flop, quien igualó tiene la ventaja de manos máximas.',
        ],
        bullets: [
          'Cuando tienes más de las mejores manos, las apuestas más grandes se vuelven posibles, porque tus manos más fuertes quieren un bote grande.',
          'Cuando tu rival tiene más de las mejores manos, pasa más a menudo y evita construir un bote grande con un solo par.',
          'Regla práctica: los flops altos y separados (A-K-5, K-Q-4) favorecen a quien subió antes del flop; los flops bajos y conectados (8-7-5, 6-5-4) favorecen a la ciega grande que igualó.',
        ],
      },
    ],
    keyTakeaways: [
      'Un rango es el grupo de manos que un jugador podría tener. Piensa en rangos, no en cartas exactas.',
      'La ventaja de rango significa más manos buenas en conjunto. Permite apuestas pequeñas y frecuentes.',
      'La ventaja de manos máximas significa más de las mejores manos. Los tableros altos suelen favorecer a quien subió; los tableros bajos y conectados suelen favorecer a quien igualó.',
    ],
    mythBuster: {
      myth: 'El jugador que subió antes del flop tiene ventaja en todos los flops.',
      truth: 'En flops bajos y conectados como 8-7-5 o 6-5-4, quien igualó tiene muchas escaleras y dobles pares que un jugador que sube con un rango cerrado tiró antes del flop.',
    },
    beginnerTrap: 'Lanzar apuestas grandes con A-K o Q-Q en 7-6-5 u 8-7-4 después de subir desde primera posición, directamente contra las escaleras y los dobles pares de quien igualó.',
    proTip: 'Hazte una pregunta en cada flop: “¿Quién tiene más de las manos muy fuertes aquí, el que subió o el que igualó?” Si es el que igualó, pasa más a menudo.',
    quickCheck: {
      prompt: 'El flop es siete-seis-cuatro. ¿Qué cartas privadas ya hacen escalera?',
      options: [
        'Un ocho y un cinco',
        'Un as y un rey',
        'Un par de sietes',
      ],
      feedback: 'Cuatro, cinco, seis, siete y ocho forman una escalera. Las cartas bajas conectadas pueden ser más fuertes aquí que un par alto.',
    },
    transferExample: {
      prompt: 'En 4♦ 7♣ 8♥, el rango de quien subió contiene solo A-A y K-K. El rango de quien igualó contiene 6-5 del mismo palo y 9-9. ¿Qué rango puede tener una escalera?',
      options: [
        'El de quien subió',
        'El de quien igualó',
      ],
      explanation: 'Seis-cinco hace una escalera al ocho. Los pares de quien subió siguen siendo un solo par en este flop. Quien igualó no necesita tener realmente seis-cinco.',
      retryExample: 'En 7♠ 8♦ 9♣, un rango que contiene J-10 del mismo palo puede tener la escalera a la jota. Un rango que solo contiene damas, reyes y ases como pares de mano no puede.',
    },
  },
  'groups-of-hands': {
    headline: 'Piensa en grupos de manos',
    summary: 'Rara vez conoces las cartas exactas de un rival. Empieza con varias manos plausibles y reduce el grupo a medida que pasa, apuesta, iguala o sube.',
    workedExample: 'Un jugador sube antes del flop y apuesta en rey-siete-dos. Considera reyes fuertes, pares y faroles antes de decidir que debe tener as-rey.',
    sections: [
      {
        heading: 'Reduce el rango acción por acción',
        paragraphs: [
          'Adivinar una mano exacta (“tiene un par de jotas”) lleva a malas decisiones, porque dejas de ver todo lo demás que podría tener. En su lugar, empieza con su rango y quita manos a medida que cada acción te dice más. Piensa en un embudo que se estrecha en cada calle.',
          'Sigue una mano. Subes en el botón con A♣ K♦ y la ciega grande iguala.',
        ],
        bullets: [
          'Antes del flop: la ciega grande igualó en lugar de resubir, así que A-A, K-K y A-K son menos probables. Quedan muchos pares medios, ases del mismo palo, cartas altas y conectores del mismo palo.',
          'Flop K♠ 9♥ 4♦: pasa, apuestas un tercio del bote e iguala. Las manos que fallaron por completo, como 7-6 o Q-3, normalmente se retiran. Quedan reyes, nueves, cuatros, pares de mano como 8-8, proyectos de escalera como Q-J, J-10 y Q-10, y algunos sets.',
          'Turn 2♣: pasa, vuelves a apostar e iguala. Muchos pares pequeños se retiran ahora. Su rango se inclina hacia reyes, nueves buenos, los proyectos de escalera y algún set ocasional.',
          'River 7♣: no llegó ninguna escalera ni ningún color. Su rango es sobre todo reyes y nueves a los que ganas, algunos sets que te ganan y proyectos de escalera fallidos.',
        ],
        cards: {
          caption: 'Cada igualada quita algunas manos del rango de la ciega grande.',
        },
      },
      {
        heading: 'Usa el rango para decidir',
        paragraphs: [
          'Pensar en rangos evita los abandonos por “el monstruo debajo de la cama”. Sí, la ciega grande podría tener 4-4, pero aquí solo hay tres formas de recibirlo, porque hay un cuatro en el tablero. Compáralo con las muchas manos de rey y de nueve a las que ganas.',
          'También evita faroles desperdiciados. Si el rango que queda en el river es sobre todo pares a los que no les gusta retirarse, un farol rara vez funcionará.',
        ],
        bullets: [
          'Primero quita lo que sus acciones hacen improbable: “Solo igualó antes del flop, así que sus mejores manos son menos probables.”',
          'Ordena lo que queda en tres grupos aproximados: manos que te ganan, manos a las que ganas y proyectos fallidos.',
          'Planifica: antes de apostar en el flop, piensa en qué cartas del turn volverás a apostar y cuáles te harán frenar.',
        ],
      },
    ],
    keyTakeaways: [
      'Asigna a tus rivales un rango que se reduce después de cada acción, no una mano exacta.',
      'Pregúntate qué hicieron improbable sus acciones anteriores y luego compara tu mano con todo lo que queda.',
      'Haz un plan aproximado para la siguiente carta antes de meter fichas.',
    ],
    mythBuster: {
      myth: 'Los grandes jugadores miran a los ojos a un rival y nombran sus dos cartas exactas.',
      truth: 'Los jugadores fuertes piensan en rangos y los reducen con cada acción. Lo que parece una lectura perfecta suele ser una eliminación cuidadosa.',
    },
    beginnerTrap: 'Decidir “seguro que tiene el set” y retirar par mayor con el mejor kicker contra un rango que tiene muchos más reyes peores y proyectos fallidos.',
    proTip: 'Cuando revises una mano, escribe el rango del rival en el river en tres partes: manos que me ganan, manos a las que gano, proyectos fallidos.',
    quickCheck: {
      prompt: 'Un jugador sube antes del flop y apuesta en rey-siete-dos. ¿Qué puedes concluir razonablemente?',
      options: [
        'Debe tener as-rey.',
        'Varias manos podrían jugar así.',
        'Ya no puede estar tirándose un farol.',
      ],
      feedback: 'Un rey, otro par o un farol podrían llevar a la misma apuesta. Ten en mente más de una posibilidad.',
    },
    transferExample: {
      prompt: 'Quien subió antes del flop apuesta en un flop con as. ¿Eso demuestra que tiene un as?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'La apuesta es una pista. Muchas manos iniciales distintas pueden tomar esa acción.',
      retryExample: 'Un jugador que subió con 9-8 puede apostar igualmente en K-7-2. Esa apuesta es una pista sobre un rango, y quien apuesta no necesita tener un rey.',
    },
  },
  // Course 4.2
  'bet-with-a-purpose': {
    headline: 'Dale un propósito a tu apuesta',
    summary: 'Antes de apostar, nombra una mano más débil que podría igualar o una mano más fuerte que podría retirarse. Esto te ayuda a distinguir una apuesta por valor de un farol.',
    workedExample: 'Tienes un par fuerte y esperas que alguien con un par más débil iguale. Eso es una apuesta por valor. Un farol, en cambio, necesita que una mano mejor se retire.',
    sections: [
      {
        heading: 'Los dos motivos para apostar',
        paragraphs: [
          'El Curso 4.1 te enseñó a leer tu mano, el tablero y el rango de tu rival. Ahora empiezas a meter fichas. Antes de cualquier apuesta, ten claro por qué la haces. Solo hay dos motivos principales.',
        ],
        bullets: [
          'Una apuesta por valor: esperas que una mano peor iguale. Si ganas más de la mitad de las veces cuando te igualan, la apuesta gana fichas.',
          'Un farol: esperas que una mano mejor se retire. Gana fichas cuando el rival se retira con suficiente frecuencia.',
          'Un motivo extra menor es la protección. Con 8-8 en 7-5-2, una apuesta puede hacer que Q-J se retire. Q-J tiene 6 outs (tres damas y tres jotas), más o menos una probabilidad entre cuatro de superarte antes del river, así que es mejor que se retire. La protección es un extra, nunca el único motivo para apostar.',
        ],
      },
      {
        heading: 'Pon a prueba cada apuesta antes de hacerla',
        paragraphs: [
          'Hazte dos preguntas: “Si mi rival iguala, ¿qué manos peores igualan?” y “Si se retira, ¿qué manos mejores se retiran?” Si no puedes responder ninguna de las dos, la apuesta no tiene propósito.',
          'Ejemplo: tienes J♠ 9♠ en K♦ 9♣ 4♥ 2♦ A♣ y tu rival pasa en el river. Si apuestas, las manos peores que tu par de nueves se retiran, y los reyes y los ases igualan. Nada peor iguala y nada mejor se retira, así que pasar es mejor. Tus nueves todavía pueden ganar en el enfrentamiento final.',
        ],
        bullets: [
          'Las manos peores igualarán: apuesta por valor.',
          'Las manos mejores se retirarán con suficiente frecuencia: un farol puede funcionar.',
          'Ninguna de las dos: pasa. “Apostar para saber dónde estoy” cuesta fichas, porque solo las manos mejores siguen jugando.',
        ],
        cards: {
          caption: 'Par medio en el river: las manos peores se retiran y las mejores igualan.',
        },
      },
    ],
    keyTakeaways: [
      'Apuesta por valor (una mano peor iguala) o como farol (una mano mejor se retira).',
      '“Apostar para obtener información” pierde fichas: las manos peores se retiran y las mejores igualan o suben.',
      'Antes de apostar, nombra las manos peores que igualan o las manos mejores que se retiran. Si no puedes, pasa.',
    ],
    mythBuster: {
      myth: 'Apostar con un par medio para saber dónde estás es jugar con cuidado.',
      truth: 'Aprendes poco y pagas por ello. Pasar mantiene el bote pequeño y permite que tu par gane en el enfrentamiento final contra las manos a las que ganas.',
    },
    beginnerTrap: 'Apostar en el river con una mano media con la que ninguna mano peor igualará y ninguna mano mejor se retirará, convirtiendo una victoria en el enfrentamiento final en una derrota.',
    proTip: 'Antes de pulsar Apostar, di para ti “valor” o “farol”. Si ninguna de las dos palabras encaja, pulsa Pasar.',
    quickCheck: {
      prompt: 'Apuestas porque esperas que un jugador con un par más débil iguale. ¿Cómo se llama esa apuesta?',
      options: [
        'Un farol',
        'Una apuesta por valor',
        'Una ciega',
      ],
      feedback: 'Una apuesta por valor gana fichas cuando iguala una mano peor. Piensa en qué manos pagarían ese precio.',
    },
    transferExample: {
      prompt: 'Apuestas con un par fuerte y esperas que un par más pequeño iguale. ¿Apuestas por valor o te estás tirando un farol?',
      options: [
        'Por valor',
        'Es un farol',
      ],
      explanation: 'Quieres que te iguale una mano peor.',
      retryExample: 'Con los dos pares más altos, apuestas esperando que un solo par iguale. Cuando lo hace, ganas fichas de una mano peor, lo que convierte esta apuesta en una apuesta por valor.',
    },
  },
  'small-flop-bet': {
    headline: 'Prueba una apuesta pequeña en el flop',
    summary: 'En algunos flops con pocos proyectos, una apuesta pequeña puede recibir igualadas de manos más débiles o hacer que se retiren las manos que fallaron, arriesgando menos fichas.',
    workedExample: 'Con 30 fichas en el bote, una apuesta de un tercio del bote son 10. Pregúntate qué manos más débiles podrían igualar y qué manos que fallaron podrían retirarse.',
    sections: [
      {
        heading: 'Las apuestas se miden respecto al bote',
        paragraphs: [
          'Los jugadores describen el tamaño de las apuestas como una fracción del bote. Con 30 en el bote, una apuesta de un tercio del bote son 10, una de medio bote son 15 y una del tamaño del bote son 30.',
          'El tamaño fija dos precios. El precio de igualar de tu rival funciona como enseñó la Fase 3: lo que cuesta igualar dividido entre el bote después de igualar. Tu propio precio como farolero es tu apuesta dividida entre el bote más tu apuesta.',
        ],
        bullets: [
          'Apuestas 10 en un bote de 30: tu rival iguala 10 para jugar por un bote final de 50, así que necesita ganar el 20% de las veces.',
          'La misma apuesta como farol arriesga 10 para ganar los 30 que ya hay, así que es rentable si se retira más de 10 de cada 40 veces, es decir, el 25% de las veces.',
        ],
        mathBox: {
          formula: 'Precio de quien iguala = lo que iguala ÷ bote después de igualar | Retiradas que necesita el farol = apuesta ÷ (bote + apuesta)',
          inputs: 'Bote 30, apuesta 10',
          result: 'Quien iguala necesita ganar el 20% | El farol necesita un 25% de retiradas',
        },
      },
      {
        heading: 'Por qué las apuestas pequeñas encajan en flops secos y altos',
        paragraphs: [
          'Supón que subiste en el botón, la ciega grande igualó y el flop es K♥ 8♣ 3♦. Es seco, y por la Lección 4.1.4 sabes que aquí quien subió tiene más reyes fuertes y pares altos.',
          'Una apuesta en el flop de quien subió antes del flop se llama apuesta de continuación (c-bet). El Curso 4.3 explica cuándo hacerla. Aquí, una pequeña cumple dos funciones a la vez.',
        ],
        bullets: [
          'Hace que las manos que fallaron por completo se retiren casi tan a menudo como con una apuesta grande, arriesgando menos.',
          'Cuando tienes un rey fuerte, una apuesta pequeña mantiene igualando a pares más débiles como 8-7 o 6-6, que con una apuesta grande podrían retirarse.',
          'Usa el mismo tamaño pequeño con tus manos fuertes y con tus faroles, para que el tamaño de tu apuesta no les diga a los rivales cuál tienes.',
        ],
      },
    ],
    keyTakeaways: [
      'Mide las apuestas como fracción del bote: un tercio, la mitad, dos tercios o el bote entero.',
      'Un farol de un tercio del bote necesita retiradas el 25% de las veces; quien iguala necesita ganar el 20% de las veces.',
      'En flops secos y altos que favorecen tu rango, una apuesta pequeña a menudo gana el bote y mantiene pagando a los pares más débiles.',
    ],
    mythBuster: {
      myth: 'Una apuesta pequeña parece débil e invita a los rivales a subirte.',
      truth: 'Si apuestas el mismo tamaño pequeño con tus manos fuertes, los jugadores que la suban a menudo se toparán con esas manos fuertes.',
    },
    beginnerTrap: 'Apostar pequeño cuando fallas y grande cuando ligas, lo que permite a los rivales atentos leer tu mano por el tamaño.',
    proTip: 'Haz una vez la cuenta del farol en la mesa: apuesta ÷ (bote + apuesta). Un tercio del bote necesita un 25% de retiradas, medio bote un 33%, un bote completo un 50%.',
    quickCheck: {
      prompt: 'Con 30 fichas en el bote, ¿cuántas fichas son una apuesta de un tercio del bote?',
      options: [
        '10',
        '15',
        '30',
      ],
      feedback: 'Divide 30 en tres partes iguales. Apostar una parte arriesga 10 fichas.',
    },
    transferExample: {
      prompt: 'El bote es de 48 fichas. ¿Cuánto es una apuesta de un cuarto del bote?',
      options: [
        '12',
        '16',
      ],
      explanation: 'Un cuarto significa cuatro partes iguales. 48 ÷ 4 es 12.',
      retryExample: 'El bote tiene 60. Una apuesta de un tercio del bote son 20. Una apuesta de medio bote son 30.',
    },
  },
  'larger-bet': {
    headline: 'Cuándo tiene sentido una apuesta más grande',
    summary: 'En tableros con muchos proyectos, las manos fuertes pueden querer una apuesta mayor. Piensa en qué manos más débiles y qué proyectos todavía pueden igualar a ese precio.',
    workedExample: 'Tienes un set en un tablero con dos diamantes. Una apuesta más grande todavía puede recibir la igualada de un par o de un proyecto. Elige un tamaño contra el que esas manos puedan continuar.',
    sections: [
      {
        heading: 'Haz que los proyectos paguen más en flops húmedos',
        paragraphs: [
          'En un flop húmedo como Q♦ 9♦ 7♣, muchas de las manos con las que iguala tu rival son proyectos. Una apuesta diminuta le da a cada proyecto un precio barato para ver la siguiente carta. Una apuesta más grande hace que el mismo proyecto pague más.',
          'Compara los precios. Ante una apuesta de un tercio del bote, quien iguala necesita ganar el 20% de las veces. Ante una apuesta de tres cuartos del bote, necesita el 30%. Un proyecto de color en el flop liga en la carta siguiente solo alrededor del 19.1% de las veces. La apuesta pequeña pone a ese proyecto un precio casi justo; la apuesta más grande le cobra bastante más de lo que vale una carta. Los proyectos todavía pueden ganar más fichas después cuando ligan, así que las apuestas más grandes no hacen que toda igualada sea un error, pero sí hacen pagar a los proyectos.',
        ],
        cards: {
          caption: 'Un set de sietes en un flop húmedo: apuesta más grande para que los proyectos paguen.',
        },
        mathBox: {
          formula: 'Precio de quien iguala = lo que iguala ÷ bote después de igualar',
          inputs: 'Apuesta de un tercio del bote frente a apuesta de tres cuartos del bote, contra un proyecto de color con una carta por salir',
          result: 'Un tercio del bote: quien iguala necesita el 20% | Tres cuartos del bote: quien iguala necesita el 30% | El proyecto de color liga en la carta siguiente alrededor del 19.1%',
        },
      },
      {
        heading: 'Apuesta menos a menudo, pero más grande',
        paragraphs: [
          'En los flops húmedos tu rival conecta más a menudo, así que apuesta con menos manos. Cuando apuestes, usa un tamaño de entre dos tercios y tres cuartos del bote.',
          'Las manos que apuestan acaban siendo manos fuertes y proyectos fuertes, mientras que las manos medias pasan. Si tu rival iguala una apuesta grande en el flop, sabes que probablemente tiene un par real o un proyecto real, lo que hace más fácil planificar el turn.',
        ],
        bullets: [
          'Apuesta más grande por valor: pares superiores, par mayor con buen kicker, doble par, sets y escaleras.',
          'Apuesta más grande con proyectos fuertes: proyectos de color y proyectos de escalera abierta (el Curso 4.4 explica este “semi-farol”).',
          'Pasa: pares medios débiles, pares de mano pequeños y manos sin par y sin proyecto.',
        ],
      },
    ],
    keyTakeaways: [
      'En flops húmedos y conectados, apuesta menos a menudo y más grande, entre dos tercios y tres cuartos del bote.',
      'Las apuestas más grandes cobran más a los proyectos: un 30% para igualar una apuesta de tres cuartos del bote frente a un 20% contra un tercio del bote.',
      'Flop seco: pequeño y a menudo. Flop húmedo: más grande y selectivo.',
    ],
    mythBuster: {
      myth: 'Apostar grande en tableros húmedos es arriesgado porque te pueden subir.',
      truth: 'Apostar diminuto en tableros húmedos es más arriesgado: le da a cada proyecto una mirada barata a la siguiente carta e invita a subidas baratas.',
    },
    beginnerTrap: 'Apostar tres cuartos del bote sin nada, como A♠ 3♣ en J♥ 10♥ 8♠, donde tu rival conecta a menudo y rara vez se retira.',
    proTip: 'Recuerda una frase: “Flop seco, pequeño y a menudo. Flop húmedo, grande y selectivo.”',
    quickCheck: {
      prompt: 'Tienes un trío en un flop con dos corazones. ¿Por qué podrías hacer una apuesta más grande?',
      options: [
        'Una apuesta más grande saca los corazones de la baraja.',
        'Un par más débil o un proyecto de corazones todavía puede igualar el precio más alto.',
        'Una apuesta más grande garantiza que la siguiente carta sea segura.',
      ],
      feedback: 'Una apuesta más grande cambia el precio de continuar. No cambia qué carta sale después.',
    },
    transferExample: {
      prompt: 'Tienes una mano hecha fuerte. ¿Podría una apuesta más grande hacer más caro que el proyecto de color de un rival continúe?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'Una igualada más grande cuesta más en comparación con las fichas que ya hay en el bote.',
      retryExample: 'El bote empieza en 40. Ante una apuesta de 10, cuesta 10 disputar un bote final de 60. Ante una de 30, cuesta 30 disputar uno de 100. La apuesta más grande cobra más a un proyecto.',
    },
  },
  'check-behind': {
    headline: 'Pasa detrás',
    summary: 'Cuando todos te pasan y actúas último, puedes pasar para cerrar la ronda. Esto puede ser útil cuando tu mano podría ganar sin un bote más grande.',
    workedExample: 'Tienes un par medio y el otro jugador te pasa. Pasar detrás te permite ver el turn sin hacer crecer el bote.',
    sections: [
      {
        heading: 'Qué ganas al pasar detrás',
        paragraphs: [
          'Cuando actúas último y todos te pasan, pasar cierra la ronda de apuestas. Los jugadores lo llaman pasar detrás (check behind o check back). No es rendirse. Con una mano media de la Categoría 3, a menudo es mejor que apostar.',
          'Ejemplo: tienes A♥ 10♦ en K♠ 10♣ 5♦, segundo par, y tu rival pasa.',
        ],
        bullets: [
          'Mantiene el bote pequeño. Las manos medias rara vez quieren tres rondas de apuestas.',
          'Mantiene dentro los faroles. Después de que pasas, algunos rivales apuestan en el turn o el river sin nada, y tu par puede igualar y ganar.',
          'Evita un check-raise. Si apuestas y te suben, quizá tengas que retirar una mano que iba por delante.',
          'Te da una carta gratis. Ves el turn sin pagar más.',
        ],
        cards: {
          caption: 'Segundo par actuando último: una buena mano para pasar detrás.',
        },
      },
      {
        heading: 'No pases detrás solo con tus peores manos',
        paragraphs: [
          'Si solo pasas detrás cuando no tienes nada, los rivales atentos aprenden que tu pase significa debilidad y apuestan en el turn cada vez para llevarse el bote. Una apuesta en el turn del jugador que pasó en el flop suele llamarse apuesta de sondeo (probe bet).',
          'Pasar con algunas manos medias, como segundo par, par mayor débil o J-J en Q-8-3, hace que tus pases no siempre sean débiles, así que esas apuestas en el turn pueden toparse con una mano que iguala.',
        ],
        bullets: [
          'Buenas manos para pasar detrás: segundo par, par mayor débil, pares de mano por debajo de la carta más alta y as alto que todavía puede ganar.',
          'Después de pasar en el flop, a menudo puedes igualar una apuesta moderada en el turn, o apostar tú si tu rival vuelve a pasar en el turn.',
        ],
      },
    ],
    keyTakeaways: [
      'Actuando último, pasar detrás con una mano media mantiene el bote pequeño, deja que los rivales se tiren faroles y evita los check-raises.',
      'Pasa con algunas manos medias, no solo con las peores, para que tus pases no sean un blanco fácil.',
      'Si tu rival vuelve a pasar en el turn, puedes apostar entonces con la carta nueva a la vista.',
    ],
    mythBuster: {
      myth: 'Pasar detrás en el flop significa que renunciaste al bote.',
      truth: 'Sigues teniendo tus cartas y a menudo ganas el bote después, en el enfrentamiento final o igualando un farol.',
    },
    beginnerTrap: 'Apostar con segundo par en el flop, recibir un check-raise y retirar la mejor mano. Pasar detrás lo habría evitado.',
    proTip: 'Antes de apostar con un par medio en posición, pregúntate: “¿Me igualarán manos peores en tres calles?” Si no, pasar detrás suele ser más limpio.',
    quickCheck: {
      prompt: 'Tienes par medio y actúas último. Todos te pasan en el flop. ¿Qué pasa si tú también pasas?',
      options: [
        'Renuncias a tu mano.',
        'El primer jugador ahora puede subir tu pase.',
        'Se reparte el turn sin añadir más fichas.',
      ],
      feedback: 'Sin ninguna apuesta pendiente, el último pase cierra esa ronda de apuestas. Conservas tu mano.',
    },
    transferExample: {
      prompt: 'Subiste antes del flop, tienes 8♣ 8♠ en Q♦ 7♥ 2♣ y tu único rival pasa. ¿Qué acción te deja ver el turn con el bote actual?',
      options: [
        'Pasar detrás',
        'Apostar medio bote',
      ],
      explanation: 'Actuar último te permite cerrar la ronda pasando. Tu par todavía puede ganar en el enfrentamiento final.',
      retryExample: 'En K♣ 6♥ 2♦, pasas detrás con un par de nueves. Si la ciega grande también pasa en el turn, puedes reconsiderar una apuesta con la carta nueva a la vista.',
    },
  },
  'several-opponents': {
    headline: 'Juega contra varios rivales',
    summary: 'Más jugadores significa más posibilidades de que alguien conecte con el tablero. Un farol tiene que superar a todos los jugadores que quedan para ganar de inmediato.',
    workedExample: 'Fallaste el flop contra tres rivales. Aunque uno se retire ante una apuesta, los otros dos podrían igualar. Vale la pena considerar pasar.',
    sections: [
      {
        heading: 'Una apuesta, tres decisiones',
        paragraphs: [
          'Subiste antes del flop con as-dama. Tres rivales igualaron. El flop trae diez-ocho-cinco de tres palos distintos. Ni tu as ni tu dama se han emparejado.',
          'Un rival podría retirar rey-tres. Otro podría igualar con un diez. Un tercero podría tener nueve-siete, que necesita un seis o una jota para la escalera, y querer ver el turn. La primera retirada por sí sola no puede ganarte el bote.',
        ],
        cards: {
          caption: 'Tu mano de as alto se enfrenta a tres decisiones distintas.',
        },
      },
      {
        heading: 'Por qué los faroles fallan más a menudo',
        paragraphs: [
          'Cada rival extra es otra posibilidad de que alguien haya conectado con el tablero. Si cada uno de tres jugadores se retirara la mitad de las veces por su cuenta, los tres juntos se retiran solo alrededor de una vez de cada ocho (la mitad de la mitad de la mitad, 12.5%).',
          'Así que contra varios rivales, apuesta sobre todo por valor con manos fuertes y pasa con más de tus manos falladas. Si nadie ha apostado, puedes pasar. Un jugador detrás de ti todavía puede apostar. Si todos pasan, se reparte el turn sin añadir más fichas.',
        ],
        bullets: [
          'Cuenta los jugadores que todavía tienen cartas antes de apostar.',
          'Con una mano fuerte, pregúntate cuáles de ellos podrían igualar con una mano peor.',
          'Si alguien sube, ten en cuenta esa nueva acción antes de decidir qué hacer.',
        ],
      },
    ],
    keyTakeaways: [
      'Una apuesta gana de inmediato solo cuando todos los demás se retiran.',
      'Contra varios rivales, tírate menos faroles y apuesta sobre todo con manos fuertes.',
      'Pasar le da la decisión al siguiente jugador, salvo que actúes último.',
    ],
    mythBuster: {
      myth: 'Subir antes del flop me obliga a apostar cuando fallo.',
      truth: 'Cada ronda de apuestas empieza una decisión nueva. Puedes pasar cuando nadie ha apostado.',
    },
    beginnerTrap: 'Contar la primera retirada como un farol exitoso mientras dos rivales todavía tienen cartas.',
    proTip: 'Antes de apostar, cuenta las manos que siguen vivas.',
    quickCheck: {
      prompt: 'Fallas el flop contra tres rivales. ¿Cuántos tienen que retirarse ante tu apuesta para que ganes de inmediato?',
      options: [
        'Los tres',
        'Cualquiera de ellos',
        'Cualquier par de ellos',
      ],
      feedback: 'Basta con que uno iguale para que la mano continúe. Un farol contra varios jugadores necesita más retiradas.',
    },
    transferExample: {
      prompt: 'Te tiras un farol contra dos jugadores. Uno se retira y otro iguala. ¿Ganó el farol de inmediato?',
      options: [
        'Sí',
        'No',
      ],
      explanation: 'Quien igualó todavía tiene una mano viva.',
      retryExample: 'Te tiras un farol contra tres rivales. Dos se retiran y uno sube. No has ganado el bote, porque quien subió todavía tiene una mano viva.',
    },
  },
  // Course 4.3
  'bet-again': {
    headline: 'Decide si vuelves a apostar',
    summary: 'Después de subir antes del flop, mira las cartas comunitarias y a tu rival antes de volver a apostar. Pasar es una opción legal cuando nadie ha apostado.',
    workedExample: 'Subiste con as-dama y fallaste un flop bajo y conectado. Antes de volver a apostar, pregúntate con qué manos igualó tu rival antes del flop.',
    sections: [
      {
        heading: 'Por qué quien subió antes del flop suele volver a apostar',
        paragraphs: [
          'El Curso 4.2 le dio una función a cada apuesta. Ahora pon esas herramientas a trabajar en la decisión más común del flop. Subiste antes del flop, un jugador igualó y te pasa. Una apuesta ahora es una apuesta de continuación (c-bet).',
          'Dos hechos hacen útiles las apuestas de continuación. Primero, dos cartas sin emparejar fallan el flop, sin par ni nada mejor, alrededor de dos veces de cada tres. Segundo, tu subida antes del flop ya contó una historia de cartas fuertes, así que una apuesta en un flop que encaja con tu rango resulta creíble.',
        ],
        bullets: [
          'Actuando último (en posición): eliges entre apostar y ver gratis la carta del turn, y también actúas último en las calles siguientes.',
          'Actuando primero (fuera de posición): sé más selectivo. Si apuestas y te igualan, tu rival sigue actuando después de ti en cada calle siguiente.',
          'Pasar siempre está permitido cuando nadie ha apostado. Una subida antes del flop nunca te obliga a volver a apostar.',
        ],
      },
      {
        heading: 'Tres preguntas antes de cada apuesta de continuación',
        paragraphs: [
          'Haz tres comprobaciones rápidas, cada una de una lección anterior.',
        ],
        bullets: [
          '¿Al rango de quién favorece este tablero (Lección 4.1.4)? A-K-4 favorece a quien subió; 8-7-5 favorece a la ciega grande.',
          '¿Cuántos rivales quedan (Lección 4.2.5)? Contra dos o más, apuesta sobre todo con manos fuertes.',
          '¿Cuál es la función de la apuesta (Lección 4.2.1)? Valor, un farol que puede hacer retirarse a manos mejores, o un proyecto fuerte. Si ninguna encaja, pasa.',
        ],
        cards: {
          caption: 'Con as-dama fallaste un flop bajo y conectado que favorece a quien igualó.',
        },
      },
    ],
    keyTakeaways: [
      'Una c-bet es una apuesta en el flop de quien subió antes del flop. Las manos sin emparejar fallan el flop alrededor de dos veces de cada tres, así que las c-bets ganan a menudo.',
      'Haz c-bet con más libertad cuando actúas último y en flops que favorecen tu rango; sé más selectivo cuando actúas primero.',
      'Nunca hagas c-bet en todos los flops. Pasa cuando el tablero favorece a tu rival o quedan varios jugadores.',
    ],
    mythBuster: {
      myth: 'Si subiste antes del flop, siempre debes apostar en el flop para no parecer débil.',
      truth: 'Apostar en todos los flops pierde fichas en tableros como 8-7-5 y en botes con varios jugadores. Pasar ahí es parte de jugar para ganar.',
    },
    beginnerTrap: 'Apostar fuerte con dos cartas altas sin ligar, actuando primero, en un flop 9-8-6 de dos palos, y luego enfrentarte a una subida ante la que tienes que retirarte.',
    proTip: 'Piensa en la c-bet como el segundo capítulo de la historia que empezó tu subida antes del flop. Si el flop no encaja con esa historia, pasa.',
    quickCheck: {
      prompt: 'Subiste antes del flop y fallaste. Tu único rival te pasa. ¿Qué acción está disponible?',
      options: [
        'Igualar el pase',
        'Volver a igualar tu subida de antes del flop',
        'Pasar detrás o apostar',
      ],
      feedback: 'No hay ninguna apuesta nueva que igualar. Mira el tablero y al rival antes de decidir si apuestas.',
    },
    transferExample: {
      prompt: 'Abres con A♣ Q♦ y la ciega grande iguala. En 9♥ 8♥ 7♣ pasa. ¿Qué detalle apoya pasar detrás?',
      options: [
        'Quien abrió subiendo siempre debe volver a apostar',
        'Muchas manos conectadas con las que igualó ligaron este flop',
      ],
      explanation: 'Tienes as alto. Pares, proyectos y escaleras pueden continuar ante una apuesta aquí, y pasar te deja ver el turn.',
      retryExample: 'Abriste con K♦ Q♣ y fallaste 8♠ 7♠ 6♥. Contra un rival que iguala con muchos conectores del mismo palo, considera con qué frecuencia te igualarían o te subirían una apuesta antes de decidir disparar.',
    },
  },
  'build-a-pot': {
    headline: 'Haz crecer el bote con una mano fuerte',
    summary: 'Cuando las manos más débiles pueden igualar, apostar les da un precio para continuar. Vuelve a revisar el tablero antes de apostar en la siguiente ronda.',
    workedExample: 'Ligas un trío en el flop contra un jugador que suele igualar con un par. Apostar ahora puede cobrar fichas mientras su par todavía le parece bueno.',
    sections: [
      {
        heading: 'Apuesta pronto con tus manos fuertes',
        paragraphs: [
          'Cuando los principiantes ligan un set en el flop, como 7♠ 7♥ en K♦ 7♣ 4♠, a menudo pasan para no espantar a nadie. Pasar con una mano fuerte para atraer a los rivales se llama jugar lento (slow-play), y normalmente es un error.',
          'Los botes crecen rápido cuando cada apuesta es una fracción de un bote más grande. Empieza con 6 ciegas grandes en el bote. Apuesta 4 en el flop, 10 en el turn y 25 en el river, cada una de entre dos tercios y tres cuartos del bote. Si te igualan cada vez, el bote termina en 84. Pasa en el flop y haz las mismas apuestas en el turn (4) y en el river (10), y termina en solo 34.',
        ],
        bullets: [
          'Los rivales igualan apuestas en el flop con par mayor, par medio y proyectos. Cada igualada se suma al bote que esperas ganar.',
          'Una carta gratis puede traer un as, una carta de color o una carta de escalera que haga que deje de igualar, o que incluso te gane.',
          'Muchas manos que igualarían una apuesta, como K-Q o K-J aquí, igualarán de todos modos. Pasar solo hace que paguen menos.',
        ],
        cards: {
          caption: 'Un set de sietes: apuesta para que el bote crezca mientras el rey iguala.',
        },
      },
      {
        heading: 'La rara ocasión para jugar lento',
        paragraphs: [
          'Jugar lento puede funcionar en tableros muy secos donde tus propias cartas hacen difícil que el rival tenga algo con lo que igualar. Por ejemplo, con K♠ K♥ en K♦ 7♣ 2♠ tienes dos de los reyes, así que tu rival rara vez tiene un rey. Contra un jugador al que le gusta tirarse faroles cuando le pasan, pasar puede ganar más.',
          'En tableros con proyectos de color o de escalera, contra jugadores que igualan mucho y en botes con varios jugadores, apuesta con tus manos fuertes.',
        ],
      },
    ],
    keyTakeaways: [
      'Apuesta con tus manos de Categoría 1 en el flop, el turn y el river para que el bote crezca mientras las manos más débiles igualan.',
      'Pasar en el flop puede dejar el bote final en menos de la mitad y les da una carta gratis a los proyectos.',
      'Juega lento solo en tableros muy secos donde tus cartas bloquean las manos con las que tu rival igualaría.',
    ],
    mythBuster: {
      myth: 'Tender trampas con sets y colores es como los buenos jugadores ganan botes grandes.',
      truth: 'Los botes grandes se construyen apuesta a apuesta. Apostar pronto con manos fuertes cobra a los pares mayores, a los pares superiores y a los proyectos.',
    },
    beginnerTrap: 'Pasar con un set en J♥ 9♥ 6♣ para ser astuto y luego ver cómo el 8♥ en el turn completa escaleras y colores gratis.',
    proTip: 'Piensa hacia atrás desde el river: “¿Qué tamaño debe tener el bote para entonces para que mi apuesta en el river gane mucho?” Luego empieza a apostar en el flop.',
    quickCheck: {
      prompt: 'Ligas un trío en el flop contra un jugador que suele igualar con un solo par. ¿Cuál es un motivo para apostar ahora?',
      options: [
        'Pasar le daría el bote de inmediato.',
        'Apostar garantiza que el trío siga por delante.',
        'Su par más débil puede meter más fichas en el bote.',
      ],
      feedback: 'Una igualada de una mano más débil suma valor ahora. Una carta posterior puede cambiar qué manos van por delante o están dispuestas a igualar.',
    },
    transferExample: {
      prompt: 'Tu rival pasa con proyectos y pares débiles en su rango. ¿Por qué apostar ahora con un set?',
      options: [
        'Tienes garantizada una igualada',
        'Las manos más débiles pueden igualar ahora',
      ],
      explanation: 'Una apuesta por valor les da a esas manos un precio para continuar mientras vas por delante.',
      retryExample: 'Ligas trío de ochos en 8♣ K♥ 5♥. Apostar puede sacar fichas a un rey ahora y cobrarle a una mano con dos corazones por ver el turn.',
    },
  },
  'small-river-value-bet': {
    headline: 'Encuentra una apuesta pequeña por valor en el river',
    summary: 'Sin cartas por salir, piensa en las manos más débiles que podrían igualar. Una apuesta por valor ajustada depende de con qué pagará tu rival.',
    workedExample: 'Tienes par mayor en el river. Imagina los pares más débiles que igualarían una apuesta pequeña y compáralos con las manos mejores que también igualarían.',
    sections: [
      {
        heading: 'Qué es una apuesta de valor ajustado',
        paragraphs: [
          'La Lección 4.2.1 dijo que una apuesta por valor quiere que iguale una mano peor. En el river no salen más cartas, así que la prueba es sencilla: de las manos que igualarían tu apuesta, ¿ganas a más de la mitad? Si es así, la apuesta gana fichas aunque a veces pierdas contra una mano mejor. Una apuesta por valor ajustada como esta se llama apuesta de valor ajustado (thin value bet).',
          'Ejemplo: tienes A♠ J♦ en J♣ 8♠ 4♦ 2♥ 6♣. Tu rival pasa en el river. Jotas más débiles (K-J, Q-J, J-10), ochos y pares de mano como 9-9 o 10-10 pueden igualar. Existen manos mejores como Q-Q, doble par, un set o una rara escalera como 7-5, pero hay menos.',
        ],
        bullets: [
          'No necesitas estar seguro de ir por delante. Necesitas ganar a la mayoría de las manos que igualan.',
          'Usa un tamaño más pequeño, de entre un tercio y la mitad del bote. Los pares más débiles igualan apuestas pequeñas que retirarían ante una apuesta del tamaño del bote.',
        ],
        cards: {
          caption: 'Par mayor con el as como kicker en un river tranquilo.',
        },
      },
      {
        heading: 'Apuesta y luego retírate si te suben',
        paragraphs: [
          'Muchos principiantes no hacen apuestas de valor ajustado porque temen una subida. Pero puedes apostar y luego retirarte si un rival prudente sube de repente. Esto se llama apostar y retirarse (bet-fold).',
          'Muchos jugadores rara vez suben en el river como farol. Así que una apuesta pequeña en el river cobra a sus pares peores, y cuando sí suben, normalmente puedes soltar la mano (la Lección 4.3.5 trata esa decisión).',
        ],
        bullets: [
          'Mejores objetivos: jugadores que igualan hasta el final con cualquier par.',
          'Evita el valor ajustado contra jugadores muy agresivos que suben en el river como farol, y en rivers que completan escaleras o colores de cuatro cartas, donde los pares peores no igualarán.',
        ],
      },
    ],
    keyTakeaways: [
      'Apuesta en el river por valor ajustado cuando tu mano gana a más de la mitad de las manos que igualarán.',
      'Usa un tamaño moderado, de alrededor de un tercio a la mitad del bote, para que los pares más débiles todavía puedan igualar.',
      'Apostar y retirarse: haz la apuesta pequeña por valor y retírate si un rival prudente sube.',
    ],
    mythBuster: {
      myth: 'Si una mano mejor iguala tu apuesta por valor en el river, apostar fue un error.',
      truth: 'Una apuesta que gana dos veces de cada tres cuando la igualan sigue ganando fichas. Perder a veces es parte de una buena apuesta por valor.',
    },
    beginnerTrap: 'Pasar detrás con par mayor y buen kicker en un river tranquilo “solo para ver el enfrentamiento final” y perder las fichas que un par más débil habría pagado.',
    proTip: 'Cuando te pasen en un river tranquilo, pregúntate: “¿Igualaría un par peor una apuesta de un tercio o de la mitad del bote?” Si es así, apuesta, y prepárate para retirarte ante una subida.',
    quickCheck: {
      prompt: 'Tienes par mayor en el river. ¿Qué observación apoya una apuesta pequeña por valor?',
      options: [
        'Todas las manos más débiles se retiran y todas las mejores igualan.',
        'El rival suele igualar apuestas pequeñas con pares más débiles.',
        'Todavía falta repartir la carta del turn.',
      ],
      feedback: 'Sin cartas por salir, una apuesta por valor necesita que las manos peores igualen con suficiente frecuencia para que sea rentable.',
    },
    transferExample: {
      prompt: 'Un jugador retira casi todas sus manos más débiles ante apuestas grandes, pero iguala apuestas más pequeñas con pares débiles. ¿Qué tamaño podría sacar valor de un par más débil?',
      options: [
        'Uno más pequeño',
        'Siempre all-in',
      ],
      explanation: 'El valor viene de que te iguale una mano peor, así que piensa en qué igualará este jugador.',
      retryExample: 'Un rival igualará 8 con tercer par, pero lo retirará ante 30. Una apuesta de 8 puede sacar valor de esa mano, mientras que la apuesta más grande no.',
    },
  },
  'medium-hand-control': {
    headline: 'Mantén manejable una mano media',
    summary: 'Con una mano que puede ganar en el enfrentamiento final, pasar puede mantener el bote pequeño. Reevalúa si tu rival apuesta o si el tablero cambia.',
    workedExample: 'Tienes segundo par y actúas último en el turn. Pasar te deja ver el river con el bote actual, siempre que no quede nadie más por actuar.',
    sections: [
      {
        heading: 'Ajusta el bote a tu mano',
        paragraphs: [
          'La Lección 4.3.2 mostró lo rápido que crecen los botes cuando apuestas en cada calle. Eso es estupendo con una mano muy fuerte y peligroso con una media. Si una mano de Categoría 3, como Q-J en Q-9-4 o 9-9 en J-7-2, apuesta tres veces, en el river las que siguen igualando son sobre todo manos mejores.',
          'Mantener el bote pequeño a propósito se llama control del bote (pot control). La forma habitual es saltarse una ronda de apuestas, a menudo pasando detrás en el flop o en el turn cuando actúas último, para que una mano media apueste en dos calles en lugar de tres.',
        ],
        bullets: [
          'Apuesta en el flop, pasa en el turn y luego apuesta o iguala en el river: bueno cuando quieres cobrar a los proyectos en el flop pero evitar un bote grande después.',
          'Pasa en el flop y luego iguala o apuesta más tarde: bueno en tableros secos con segundo par o un par de mano, como 10-10 en K-7-2.',
          'Actuando primero: pasa e iguala una apuesta moderada en lugar de apostar o subir, para que el bote siga pequeño y los faroles de tu rival sigan dentro.',
        ],
        cards: {
          caption: 'Par mayor con kicker de jota: a menudo vale dos apuestas, no tres.',
        },
      },
      {
        heading: 'Por qué ayuda actuar último',
        paragraphs: [
          'Cuando actúas último y tu rival pasa, tu propio pase cierra la ronda. Tú decides si el bote crece. Cuando actúas primero, no puedes impedir que tu rival apueste, que es uno de los motivos por los que la Fase 3 sugería jugar menos manos desde los primeros asientos.',
          'El control del bote no es pasividad. Mantienes el bote mediano para poder igualar cómodamente un farol en el river o hacer una apuesta de valor ajustado en un river seguro (Lección 4.3.3).',
        ],
      },
    ],
    keyTakeaways: [
      'Controlar el bote significa mantenerlo pequeño con una mano media, normalmente saltándose una ronda de apuestas.',
      'Actuar último facilita el control del bote: tu pase cierra la ronda.',
      'Pasar detrás en el turn con un par mayor medio evita un check-raise y mantiene dentro a los pares más débiles para el river.',
    ],
    mythBuster: {
      myth: 'Si apuestas en el flop con par mayor y un kicker débil, debes seguir apostando en el turn.',
      truth: 'Apostar en cada calle con un par mayor débil hace que te igualen sobre todo pares mayores mejores y dobles pares. Pasar en el turn mantiene el bote manejable.',
    },
    beginnerTrap: 'Apostar tres veces con Q-10 en Q-8-4-2-7 contra un jugador cuidadoso que sigue igualando con K-Q, A-Q y sets.',
    proTip: 'Antes de apostar en el turn con un solo par, pregúntate: “¿Me alegraría que me subiera ahora mismo?” Si no, pasa detrás.',
    quickCheck: {
      prompt: 'Tienes segundo par y actúas último en el turn. Tu único rival pasa. ¿Cómo puedes ver el river sin añadir fichas?',
      options: [
        'Hacer una apuesta pequeña',
        'Retirar tu par',
        'Pasar detrás',
      ],
      feedback: 'Cuando el último jugador pasa y no hay apuesta que igualar, la ronda de apuestas termina con el bote actual.',
    },
    transferExample: {
      prompt: 'Tienes A♦ 9♣ en K♠ 9♥ 4♦ 2♣. Un rival te pasa en el turn. Para ver el river sin agrandar el bote, ¿qué acción encaja?',
      options: [
        'Apostar dos tercios del bote',
        'Pasar detrás',
      ],
      explanation: 'Tu par de nueves puede ganar en el enfrentamiento final. Actuando último, puedes mantener el bote en su tamaño actual y reevaluar en el river.',
      retryExample: 'Tienes 8♣ 8♦ en J♠ 6♥ 3♣ 2♦. Cuando tu único rival pasa en el turn, pasar detrás mantiene dentro sus pares más débiles y evita enfrentarte a un check-raise en el turn.',
    },
  },
  'big-raise-reconsider': {
    headline: 'Reconsidera después de una subida grande',
    summary: 'Una subida cambia el precio y lo que tu rival podría tener. Un par que parece fuerte todavía puede ser una retirada razonable.',
    workedExample: 'Tienes un solo par. Un jugador que solo ha igualado de repente sube fuerte en el turn. Reevalúa la mano antes de igualar la subida.',
    sections: [
      {
        heading: 'Una subida en el turn es una señal muy clara',
        paragraphs: [
          'El entrenador de póker Andrew Seidman popularizó una regla que a menudo se llama el teorema de Baluga: cuando un rival te sube en el turn, piensa bien si un solo par sigue siendo bueno.',
          'El motivo es cómo se comporta la mayoría de los jugadores habituales. Muchos se tiran faroles en el flop, pero muchos menos suben de farol en el turn o en el river, donde las apuestas son más grandes. Cuando un jugador que solo ha estado igualando sube de repente en el turn, su rango suele ser doble par, un set, una escalera o un color.',
        ],
        bullets: [
          'Ejemplo: tienes A♥ K♠ en K♦ 9♣ 6♠ y apuestas; un rival cuidadoso iguala. En el turn 4♦ vuelves a apostar y te hace check-raise. Manos como K-9, 6-4, 9-9 o 6-6 te ganan, y contra ellas tu par mayor tiene pocos outs, o ninguno.',
          'Igualar con un solo par ante una subida en el turn o el river tiene más sentido cuando los stacks que quedan son pequeños en comparación con el bote, cuando este rival ya ha mostrado faroles grandes o cuando también tienes un proyecto fuerte.',
        ],
        cards: {
          caption: 'Par mayor con el mejor kicker ante un check-raise en el turn.',
        },
      },
      {
        heading: 'Tres preguntas antes de igualar',
        paragraphs: [
          'Una ficha que ahorras vale lo mismo que una ficha que ganas. Retirar un par que parece fuerte no es miedo: es leer lo que significa la subida.',
        ],
        bullets: [
          '¿Este jugador sube fuerte alguna vez como farol?',
          '¿Con qué proyectos o manos falladas podría estar tirándose un farol en este tablero?',
          '¿Mi mano gana a alguna de las manos con las que subiría por valor?',
          'Si el jugador es prudente y no ganas a ninguna de sus manos de valor, retírate.',
        ],
      },
    ],
    keyTakeaways: [
      'Ante una subida en el turn o el river, reevalúa tu par; contra jugadores prudentes, a menudo es una retirada.',
      'La mayoría de los jugadores habituales rara vez suben de farol en el turn o el river, así que esas subidas suelen significar doble par o algo mejor.',
      'Iguala más cuando los stacks son pequeños, el jugador se tira muchos faroles o también tienes un proyecto fuerte.',
    ],
    mythBuster: {
      myth: 'Nunca puedes retirar un par de ases ni par mayor con el mejor kicker.',
      truth: 'Negarse a retirar un solo par ante la subida grande de un jugador prudente es uno de los hábitos más caros del póker.',
    },
    beginnerTrap: 'Decir “seguramente tiene un set, pero tengo que verlo” y pagar una igualada grande por curiosidad.',
    proTip: 'Anota tus mejores retiradas cuando revises tus sesiones. Una retirada correcta ahorró fichas igual que una victoria las ganó.',
    quickCheck: {
      prompt: 'Tienes un solo par. Un jugador que venía igualando de repente hace una subida grande en el turn. ¿Qué cambió?',
      options: [
        'El precio y las manos que sugiere su acción',
        'El valor de tus cartas privadas',
        'El número de cartas en el tablero',
      ],
      feedback: 'Una subida te pide pagar más. Compara tu par con las manos que podrían hacer esa subida antes de decidir.',
    },
    transferExample: {
      prompt: 'Un jugador que suele igualar sube en el river. ¿Qué te dice con certeza su subida?',
      options: [
        'Cambió el precio para continuar',
        'Debe tener las nuts',
      ],
      explanation: 'Una subida puede cambiar el rango que consideras. No revela una mano exacta.',
      retryExample: 'Un rival normalmente pasivo sube a 25. Sabes que el precio ha aumentado. Usa el tablero y la acción anterior para sopesar manos fuertes y posibles faroles.',
    },
  },
  // Course 4.4
  'read-the-turn-card': {
    headline: 'Lee la carta del turn',
    summary: 'Compara la cuarta carta comunitaria con el flop. Podría completar un proyecto, hacer posible un par más alto o cambiar muy poco.',
    workedExample: 'El flop tiene dos tréboles y el turn trae un tercero. Vuelve a revisar qué colores son posibles ahora y si alguno de los jugadores podría tener uno de forma realista.',
    sections: [
      {
        heading: 'Cuatro tipos de carta en el turn',
        paragraphs: [
          'El Curso 4.3 mostró cómo jugar manos fuertes, medias y débiles. El resto de esta fase sigue una mano hasta el final: el turn, los faroles y el river. Cuando llegue la cuarta carta, clasifícala en uno de cuatro tipos y luego vuelve a colocar tu mano en su categoría (Lección 4.1.1).',
        ],
        bullets: [
          'Una carta en blanco (también llamada brick), como el 2♣ en K♠ 9♦ 5♥: no cambia nada. Las manos que iban por delante siguen por delante.',
          'Una carta alta, como el A♦ en J♣ 8♠ 4♦: encaja mejor con el rango de quien subió antes del flop que con el de quien igualó, y hace que los pares del flop, como una jota o un ocho, parezcan más débiles.',
          'Una carta que completa proyectos, como el 9♥ en Q♥ 8♥ 6♣: un tercer corazón permite colores, y 10-7 o J-10 ahora hacen escalera. Frena con un solo par; el rango de quien igualó tiene muchos de esos proyectos. Los jugadores la llaman carta amenazante (scare card).',
          'Una carta que empareja el tablero, como el 8♦ en Q♠ 8♣ 3♥: el trío de ochos y los full house se vuelven posibles. Una carta baja o media que empareja el tablero suele ayudar a quien igualó, que juega más de esos valores.',
        ],
        cards: {
          caption: 'Un as en el turn después de un flop con jota alta.',
        },
      },
      {
        heading: 'Planifica el turn antes de apostar en el flop',
        paragraphs: [
          'La Lección 4.1.5 te pidió planificar con antelación. Hazlo siempre que apuestes en el flop. Digamos que apuestas con Q♠ 10♠ en J♣ 8♦ 4♠: tienes un gutshot (cualquier nueve hace escalera) y una pica. Buenos turns para volver a apostar son un nueve (tu escalera), una pica (ahora también un proyecto de color), un rey (ahora un proyecto de escalera abierta) y una dama (un par). Una carta en blanco como el 2♥ es un motivo para frenar.',
          'Las apuestas en el turn suelen ser más grandes que las apuestas en flops secos, de entre dos tercios y tres cuartos del bote, porque solo queda una carta y los proyectos deben pagar por verla.',
        ],
        bullets: [
          'Sigue apostando con cartas que ayudan a tu rango o a tu mano.',
          'Frena con un solo par cuando el turn completa colores o escaleras.',
        ],
      },
    ],
    keyTakeaways: [
      'Clasifica cada turn: carta en blanco, carta alta, carta que completa proyectos o carta que empareja el tablero.',
      'Una carta alta en un flop bajo ayuda a quien subió antes del flop y es una buena carta para seguir apostando.',
      'Cuando el turn completa un color o una escalera, pasa más con un solo par para mantener el bote pequeño.',
    ],
    mythBuster: {
      myth: 'Cuando sale una carta de color en el turn, apuesta fuerte para espantar a tu rival.',
      truth: 'Si tu rival igualó el flop en un tablero de dos palos, tiene más proyectos de color que una mano cualquiera. Apostar fuerte con un solo par les paga a sus colores y solo hace retirarse a las manos peores.',
    },
    beginnerTrap: 'Pasar en todos los turns después de apostar en el flop incluso cuando llega un as o un rey, que están entre las mejores cartas para seguir apostando cuando subiste antes del flop.',
    proTip: 'En un flop bajo como 9-7-3, un as, un rey o una dama en el turn ayudan a quien subió antes del flop; un 6, un 8, un 10 o una tercera carta de un palo ayudan a quien igualó.',
    quickCheck: {
      prompt: 'El flop tiene dos tréboles y el turn es otro trébol. ¿Qué puede tener ahora un jugador con dos tréboles?',
      options: [
        'Solo un proyecto de color',
        'Un color hecho',
        'Un full house solo con los tres tréboles',
      ],
      feedback: 'Tres tréboles en el tablero más dos en la mano forman un color de cinco cartas. Reconsidera tu mano cuando el turn cambia el tablero.',
    },
    transferExample: {
      prompt: 'Tienes dos diamantes. El turn trae el tercer diamante comunitario. ¿Cuántos diamantes puedes usar ahora?',
      options: [
        'Cinco',
        'Cuatro',
      ],
      explanation: 'Dos diamantes privados más tres diamantes comunitarios forman un color en Hold’em.',
      retryExample: 'Con A♠ 5♠ en K♠ 8♠ 3♦, tienes cuatro picas. Un turn de 2♠ te da un color de cinco picas.',
    },
  },
  'bluff-with-a-draw': {
    headline: 'Tírate un farol con un proyecto',
    summary: 'Una apuesta con un proyecto puede ganar cuando los rivales se retiran. Si te igualan, una carta todavía por ver puede completar tu mano. Esto se llama semi-farol.',
    workedExample: 'Tienes cuatro corazones y todavía queda una carta comunitaria por salir. Una apuesta podría ganar ahora. Si te igualan, un quinto corazón todavía podría mejorarte a color.',
    sections: [
      {
        heading: 'Dos formas de ganar',
        paragraphs: [
          'La Lección 4.2.1 llamó farol a una apuesta que quiere que las manos mejores se retiren. Un farol puro sin nada pierde siempre que lo igualan. Un semi-farol es una apuesta o subida con una mano que va por detrás ahora pero puede mejorar, normalmente un proyecto. Gana de dos formas.',
        ],
        bullets: [
          'Retirada ahora: tu rival retira una mano mejor, como un par pequeño o as alto, y ganas el bote al instante.',
          'Mejora después: si te igualan, todavía puedes completar tu mano. La regla del 4 de la Fase 3 dice que 9 outs son alrededor del 36% con dos cartas por salir; la cifra exacta es el 35%. En el turn, con solo el river por salir, es alrededor del 19.6%.',
          'Completar tu proyecto normalmente gana, pero no siempre: un color más alto o un full house todavía pueden ganarte.',
        ],
        cards: {
          caption: 'El mejor proyecto de color posible: el proyecto de color al as (nut flush draw).',
        },
      },
      {
        heading: 'Qué proyectos apostar',
        paragraphs: [
          'Apuesta con proyectos que no pueden ganar pasando y que tienen muchos outs. Ten cuidado al apostar con proyectos débiles, y recuerda que un semi-farol solo funciona contra jugadores capaces de retirarse.',
        ],
        bullets: [
          'Buenos semi-faroles: proyectos de color (mejor con el as del palo), proyectos de escalera abierta como J-10 en Q-9-3 (8 outs, 31.5% hasta el river) y proyectos combinados como 8♠ 7♠ en 9♠ 6♠ 2♦, un proyecto de color más un proyecto de escalera abierta (15 outs, 54.1% hasta el river).',
          'Mejor igualar: un par más un proyecto débil, como 8♠ 7♠ en 10♥ 8♣ 6♠. Ya puedes ganar en el enfrentamiento final, así que evita que te suban y te saquen de la mano.',
          'Normalmente no: un gutshot pequeño (4 outs) contra un jugador que nunca se retira.',
        ],
      },
    ],
    keyTakeaways: [
      'Un semi-farol apuesta con un proyecto: gana cuando el rival se retira ahora o cuando el proyecto liga después.',
      'Con dos cartas por salir, un proyecto de color liga alrededor del 35% de las veces y un proyecto de escalera abierta alrededor del 31.5%.',
      'Haz semi-faroles con proyectos fuertes contra jugadores que pueden retirarse; iguala con proyectos más débiles que ya tienen un par.',
    ],
    mythBuster: {
      myth: 'Con proyectos, iguala siempre para ver la siguiente carta lo más barato posible.',
      truth: 'Igualar con todos los proyectos renuncia a la posibilidad de ganar el bote al instante y deja el bote pequeño las veces que ligas.',
    },
    beginnerTrap: 'Ir all-in con un gutshot de 4 outs contra un jugador que nunca retira par mayor.',
    proTip: 'Cuenta tus outs antes de apostar con un proyecto. Ocho outs o más sin par es un buen punto de partida para un semi-farol.',
    quickCheck: {
      prompt: 'Apuestas con cuatro corazones y una carta por salir. Además de conseguir una retirada, ¿cómo podrías ganar?',
      options: [
        'Una igualada hace que cuatro corazones cuenten como color.',
        'Apostar te concede una carta extra en el river.',
        'Un corazón en el river podría darte un color ganador.',
      ],
      feedback: 'Un semi-farol te da dos caminos posibles. Un rival puede retirarse ahora, o tu mano puede mejorar después de una igualada.',
    },
    transferExample: {
      prompt: 'Haces un semi-farol con un proyecto de escalera abierta y te igualan. ¿Puede ayudarte todavía la siguiente carta?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'Puedes ganar completando la escalera aunque el rival siga en la mano.',
      retryExample: 'Apuestas con 8-7 en 9-6-2 y te igualan. Un cinco o un diez todavía pueden completar tu escalera en una calle posterior.',
    },
  },
  'bluff-candidate': {
    headline: 'Elige una mano para tirarte un farol',
    summary: 'Considera si tus cartas pueden mejorar y si eliminan manos fuertes que tu rival podría tener. Pregúntate también qué manos mejores podrían retirarse de verdad.',
    workedExample: 'Fallaste un proyecto de escalera abierta. Antes de tirarte un farol, nombra una mano mejor que podría retirarse y comprueba si tus apuestas anteriores encajan con la mano que representas.',
    sections: [
      {
        heading: 'Una lista de tres puntos para el farol',
        paragraphs: [
          'Cuando tu proyecto falla, o nunca lo tuviste, quizá pienses en un farol en el turn o el river. Pon tu mano a prueba con tres criterios. El primero y el tercero son obligatorios; el bloqueador es un extra que mejora un buen farol.',
        ],
        bullets: [
          'No puede ganar pasando. Tírate faroles con manos falladas como 8-7 o Q-J alto, nunca con un par como 9-9 que ya puede ganar en el enfrentamiento final.',
          'Tiene una carta que elimina las mejores manos de tu rival. En K♠ 9♦ 6♠ 3♣ 2♠, tener el A♠ significa que nadie más puede tener el color al as, la mejor mano posible. Una carta que hace esto se llama bloqueador (blocker).',
          'Cuenta una historia creíble. Tus apuestas anteriores deben encajar con la mano fuerte que finges tener. Si pasaste en el flop y en el turn en un tablero seco, una apuesta grande y repentina en el river es difícil de creer.',
        ],
        cards: {
          caption: 'Tener el A♠ cuando hay tres picas en el tablero.',
        },
      },
      {
        heading: 'Los bloqueadores funcionan en ambos sentidos',
        paragraphs: [
          'Quieres bloquear las manos que te igualarían y quieres evitar bloquear las manos que se retirarían.',
          'En J♦ 9♦ 4♣ 2♠ 7♣, el proyecto de diamantes falló. Tirarte un farol con K♦ 10♦ significa que tienes dos de los diamantes, así que tu rival tiene menos proyectos de diamantes fallidos, que son manos que se retirarían. Q♠ 10♠, otro proyecto de escalera fallido, deja todos esos proyectos de diamantes fallidos en su rango, así que un farol consigue más retiradas.',
        ],
        bullets: [
          'Buen farol en el river: el as de un palo con el color completado en el tablero, que bloquea el mejor color.',
          'Buen farol en el river: un proyecto fallido que no bloquea los proyectos fallidos de tu rival.',
          'Mal farol en el river: un par medio, o as alto que todavía puede ganar a proyectos fallados en el enfrentamiento final.',
        ],
      },
    ],
    keyTakeaways: [
      'Los buenos faroles no pueden ganar pasando, tienen bloqueadores útiles y cuentan una historia creíble.',
      'Tener el as de un palo del que hay tres cartas en el tablero bloquea el mejor color.',
      'No conviertas en farol una mano que puede ganar en el enfrentamiento final.',
    ],
    mythBuster: {
      myth: 'La mejor mano para tirarse un farol es siempre la peor mano que podrías tener.',
      truth: 'Las manos falladas no son todas iguales. Una con el bloqueador adecuado consigue más retiradas que una cualquiera.',
    },
    beginnerTrap: 'Tirarte un farol con un proyecto de diamantes fallido en un river tranquilo y olvidar que tus dos diamantes eliminan los proyectos de diamantes fallidos que se habrían retirado.',
    proTip: 'Antes de un farol en el river, pregúntate: “¿Qué mano fuerte estoy representando, y la habría jugado así en el flop y en el turn?” Si no, pasa.',
    quickCheck: {
      prompt: 'Una tercera pica cae en el river. Solo tienes el as de picas y ningún par. ¿Qué mano rival puedes descartar?',
      options: [
        'Todo color de picas',
        'Un color de picas al as',
        'Todo par de ases',
      ],
      feedback: 'Tienes el único as de picas, así que nadie más puede tener ese color al as. Otras dos picas todavía pueden darle color a un rival.',
    },
    transferExample: {
      prompt: 'El tablero muestra tres corazones. Tienes el A♥. ¿Puede un rival tener el color de corazones al as con el A♥ en su mano?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'Solo hay un as de corazones. Un rival todavía puede tener un color más bajo.',
      retryExample: 'Tienes el K♣ en A♣ 8♣ 4♣. Ningún rival puede tener ese mismo K♣. Otras manos con dos tréboles todavía pueden hacer color.',
    },
  },
  'who-to-bluff': {
    headline: 'Elige a quién tirarte un farol',
    summary: 'Un farol gana valor cuando los rivales retiran suficientes manos. Si un jugador iguala a menudo con pares débiles, las manos fuertes son mejores candidatas para apostar.',
    workedExample: 'Un jugador ha igualado varias apuestas en el river con pares débiles. Antes de intentar un farol contra él, piensa si lo has visto retirar manos parecidas.',
    sections: [
      {
        heading: 'No te tires un farol contra un jugador que no se retira',
        paragraphs: [
          'Recuerda el precio del farol, tu apuesta dividida entre el bote más tu apuesta. Un farol de dos tercios del bote necesita que tu rival se retire más del 40% de las veces; un farol del tamaño del bote necesita el 50%.',
          'Algunos jugadores igualan casi cualquier apuesta con cualquier par. Los jugadores los llaman calling stations. Contra ellos no sirve ningún bloqueador ni ninguna historia: la retirada que necesitas rara vez llega.',
        ],
        bullets: [
          'Contra quienes igualan a menudo: tírate faroles muy rara vez y apuesta más por valor, incluso con par mayor y kicker débil o con un buen segundo par.',
          'Contra jugadores cerrados que se retiran mucho: tírate faroles más a menudo, sobre todo cuando llega un turn o un river que asusta.',
        ],
      },
      {
        heading: 'Tírate un farol cuando su rango está limitado',
        paragraphs: [
          'Incluso un jugador sólido es un buen objetivo para un farol cuando sus acciones anteriores hacen improbables las manos fuertes. Un rango con pocas manos fuertes en la parte alta se llama rango limitado (capped range).',
          'Ejemplo: subiste antes del flop y apostaste en J♦ 8♣ 4♠; tu rival igualó. En el turn 2♥, ambos pasaron. El river es el A♠. La mayoría de los jugadores ya habrían apostado o subido con sets y dobles pares, así que su rango es sobre todo una jota, un ocho o un par de mano. Tu subida antes del flop incluye muchos ases, así que una apuesta grande en el river cuenta una historia creíble y pone a sus manos de un solo par en un aprieto.',
        ],
        bullets: [
          'Señales de un rango limitado: solo igualó antes del flop, pasó o igualó en lugar de subir en un tablero donde normalmente subiría con manos fuertes, o pasó detrás cuando podía haber apostado.',
          'Cuando tu rango todavía tiene manos fuertes y el suyo tiene sobre todo un solo par, una apuesta grande es la que más presión le pone.',
        ],
        cards: {
          caption: 'Después de los pases en el turn, un as en el river favorece a quien subió antes del flop.',
        },
      },
    ],
    keyTakeaways: [
      'No te tires faroles contra las calling stations; apuéstales por valor.',
      'Tírate faroles contra jugadores cerrados y contra rivales cuyos pases e igualadas anteriores hacen improbables las manos fuertes.',
      'Compara con qué frecuencia se retirarán con tu precio: 25% para un tercio del bote, 33.3% para medio bote, 40% para dos tercios del bote, 50% para una apuesta del tamaño del bote.',
    ],
    mythBuster: {
      myth: 'Si alguien igualó mis apuestas en el flop y en el turn, necesito un gran farol en el river para sacarlo por fin de la mano.',
      truth: 'Un jugador que ya igualó dos veces a menudo tiene una mano que le gusta. Contra quienes igualan a menudo, abandona el farol y apuéstales por valor en manos posteriores.',
    },
    beginnerTrap: 'Intentar un farol de tres calles contra un jugador que igualó hasta el final con par bajo hace unas pocas manos.',
    proTip: 'Antes de cualquier farol en el river, etiqueta al jugador: “iguala a menudo: abandono” o “se retira mucho, o rango limitado: considero el farol”.',
    quickCheck: {
      prompt: 'Un jugador suele igualar apuestas en el river con pares débiles. ¿Qué hace más difícil tirarle un farol?',
      options: [
        'Puede quedarse con una mano mejor en lugar de retirarse.',
        'Por reglamento debes apostar el doble.',
        'Sus igualadas cambian la carta del river.',
      ],
      feedback: 'Un farol necesita que las manos mejores se retiren. Usa sus igualadas pasadas como pista y sigue atento a los cambios.',
    },
    transferExample: {
      prompt: 'Fallaste tu proyecto en el river. Con este tamaño de apuesta, Ana ha retirado pares débiles repetidamente y Bo ha igualado con ellos. ¿Contra quién es más prometedor el farol?',
      options: [
        'Bo',
        'Ana',
      ],
      explanation: 'Esas retiradas observadas le dan al farol más posibilidades contra Ana. Ten en cuenta también el tablero y el precio.',
      retryExample: 'Dos rivales se enfrentaron a apuestas parecidas en el river. Uno igualó dos veces con tercer par, mientras que el otro enseñó segundo par al retirarse varias veces. El segundo ha mostrado que está dispuesto a retirar una mano que gana a tu proyecto fallido.',
    },
  },
  'decide-on-the-river': {
    headline: 'Decide en el river',
    summary: 'Ya no quedan más cartas comunitarias por salir. Ante una apuesta, compara el precio de igualar con la frecuencia con la que tu mano podría ganar a las manos con las que apostaría tu rival.',
    workedExample: 'Hay 60 fichas en el centro después de la apuesta de tu rival en el river. Igualar te cuesta 20. Necesitas ganar al menos una vez de cada cuatro para no perder.',
    sections: [
      {
        heading: 'En el river, las manos están terminadas',
        paragraphs: [
          'En el flop y en el turn, los proyectos todavía pueden mejorar. En el river no sale nada más: tu mano gana o pierde. Eso hace del river la decisión más limpia del póker y te permite usar la misma rutina cada vez.',
          'Como las manos medias prefieren pasar y llegar al enfrentamiento final gastando poco, las apuestas en el river suelen venir de dos tipos de manos: manos fuertes que apuestan por valor y manos falladas que se tiran un farol. Los jugadores llaman a esto un rango polarizado. Apuestas que parecen iguales pueden venir de cualquiera de los dos extremos, y por eso importa tu precio.',
        ],
      },
      {
        heading: 'Tu rutina en el river cuando te toca apostar',
        paragraphs: [
          'Primero vuelve a nombrar la categoría de tu mano (Lección 4.1.1) y luego sigue la línea que le corresponde.',
        ],
        bullets: [
          'Mano fuerte: apuesta por valor. Elige un tamaño que igualen las manos peores a las que ganas.',
          'Mano ajustada, como par mayor: pregúntate “¿Igualarían manos peores una apuesta de un tercio o de la mitad del bote?” Si es así, haz una apuesta de valor ajustado (Lección 4.3.3). Si no, pasa.',
          'Mano media que puede ganar en el enfrentamiento final: pasa. Es demasiado débil para que la igualen manos peores y demasiado fuerte para tirarse un farol con ella.',
          'Nada: tírate un farol solo si se cumplen las tres cosas: tu historia es creíble, este rival se retira lo suficiente (Lección 4.4.4) y tu mano supera la lista del farol (Lección 4.4.3). Si no, pasa y abandona.',
        ],
      },
      {
        heading: 'Tu rutina en el river cuando te enfrentas a una apuesta',
        paragraphs: [
          'Una mano media que gana a los faroles de tu rival pero pierde contra sus apuestas por valor se llama atrapafaroles (bluff-catcher). Ante una apuesta en el river con una de ellas, usa la cuenta de probabilidades del bote de la Fase 3.',
          'Paso 1, el precio: divide lo que igualas entre el bote después de igualar. Ante una apuesta de medio bote necesitas ganar el 25% de las veces; ante una apuesta del tamaño del bote, el 33.3%.',
          'Paso 2, los faroles: piensa en con qué frecuencia este rival apuesta aquí con una mano a la que ganas. ¿Fallaron proyectos evidentes? ¿Este jugador se tira faroles? Un jugador prudente que rara vez se tira faroles empeora la igualada; un jugador con muchos proyectos fallidos la mejora.',
          'Paso 3, decide: si tu mano gana más a menudo que el precio, iguala. Si no, retírate. Sube solo cuando tu mano sea lo bastante fuerte como para que manos peores puedan igualar la subida.',
        ],
        bullets: [
          'Ejemplo: tienes Q♣ J♣ en Q♥ 9♥ 5♣ 2♦ 3♠. El proyecto de corazones falló. Tu rival apuesta 20 en un bote de 40. Debes igualar 20 para formar un bote de 80 fichas, así que necesitas ganar una vez de cada cuatro, el 25%.',
          'Si puedes nombrar suficientes proyectos de corazones fallidos y faroles entre sus apuestas como para llegar a una de cada cuatro, iguala. Si este jugador solo apuesta en el river con doble par o algo mejor, retírate.',
          'Una relación útil: si un jugador apuesta medio bote, puede tirarse un farol en alrededor de una apuesta de cada cuatro (25%) antes de que igualar se vuelva rentable para ti; con una apuesta del tamaño del bote, alrededor de una de cada tres (33.3%).',
        ],
        cards: {
          caption: 'Par mayor ante una apuesta de medio bote en el river después de que fallara el proyecto de corazones.',
        },
        mathBox: {
          formula: 'Punto de equilibrio = lo que igualas ÷ bote después de igualar',
          inputs: 'Bote 40, apuesta en el river 20, igualas 20',
          result: '20 ÷ 80 = 25%: iguala si ganas más de una vez de cada cuatro',
        },
      },
      {
        heading: 'Listo para la Fase 5',
        paragraphs: [
          'Ahora tienes un plan para cada calle: leer el flop, darle una función a cada apuesta, controlar el bote, leer el turn y terminar con la rutina del river. La Fase 5 lo junta todo: leer a los rivales, decisiones de torneo, gestionar tu presupuesto y revisar manos completas.',
        ],
      },
    ],
    keyTakeaways: [
      'Cuando te toca apostar: apuesta por valor con manos fuertes, haz apuestas de valor ajustado con manos ajustadas que igualarán manos peores, pasa con manos medias y tírate un farol solo cuando la historia, el rival y la lista coinciden.',
      'Ante una apuesta: precio = lo que igualas ÷ bote después de igualar. 25% ante una apuesta de medio bote, 33.3% ante una apuesta del tamaño del bote.',
      'Iguala con un atrapafaroles cuando los proyectos fallaron y el jugador se tira faroles; retírate contra jugadores prudentes o cuando los proyectos se completaron.',
    ],
    mythBuster: {
      myth: 'Una apuesta enorme en el river tiene que ser un farol, porque una mano fuerte apostaría pequeño para que la igualen.',
      truth: 'La mayoría de los jugadores habituales hacen sus apuestas más grandes en el river con sus manos más fuertes. Busca proyectos fallidos y revisa los hábitos del jugador antes de igualar una apuesta grande.',
    },
    beginnerTrap: 'Igualar apuestas grandes en el river después de que se completa el color contra un jugador prudente “solo para que no me engañe”.',
    proTip: 'Ante una apuesta difícil en el river, nombra tres faroles realistas que podría tener tu rival. Si no puedes nombrar ni dos, retírate.',
    quickCheck: {
      prompt: 'Hay 60 fichas en el bote después de una apuesta en el river. Igualar cuesta 20. Sin contar empates ni comisiones, ¿con qué frecuencia debes ganar para no perder?',
      options: [
        'Una vez de cada tres',
        'Una vez de cada dos',
        'Una vez de cada cuatro',
      ],
      feedback: 'Si igualas, el bote suma 80. Tu igualada de 20 fichas es un cuarto de ese bote final.',
    },
    transferExample: {
      prompt: 'Después de una apuesta en el river, el bote tiene 45. Debes igualar 15. ¿Con qué frecuencia debes ganar para no perder?',
      options: [
        'Un tercio',
        '25%',
      ],
      explanation: 'Igualar crea un bote final de 60 fichas. 15 ÷ 60 es el 25%, sin contar comisiones ni empates.',
      retryExample: 'El bote del river tiene 70 después de la apuesta y cuesta 30 igualar. Treinta de un bote final de 100 es un punto de equilibrio del 30%.',
    },
  },
});
