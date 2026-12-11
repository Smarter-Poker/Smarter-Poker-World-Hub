/**
 * POKER ACADEMY, SPANISH LESSON TEXT: PHASE 5
 * ===========================================================================
 * Neutral Latin American Spanish ("tú" form) for the 20 Phase 5 lessons,
 * including each lesson's transfer example. Keyed by the permanent topic key
 * from src/content/academy/lessonRegistry.mjs, in course order.
 *
 * Only strings are translated. Card codes, card symbols, numbers, chip
 * amounts, ids, hrefs and field names are not part of this file: the wiring
 * reads them from the English lesson. Every array here has the same length
 * and order as the English one it mirrors.
 *
 * Responsible play stays precise: real-money play is for adults (21 in most
 * US cardrooms, some 18, check local law), Smarter.Poker uses play credits
 * only, nothing promises profit, and the 1-800-GAMBLER helpline line is kept.
 *
 * Parity is pinned by __tests__/academy-es-phase5.test.mjs.
 * ===========================================================================
 */

export const LESSONS_ES_PHASE_5 = Object.freeze({
  // Course 5.1
  'playing-patterns': {
    headline: 'Observa los patrones de juego',
    summary: 'Fíjate en con qué frecuencia un jugador entra en los botes y si suele pagar o subir. Trata las primeras observaciones como pistas que pueden cambiar.',
    workedExample: 'A lo largo de varias manos, alguien entra en muchos botes pero casi nunca sube. Anota esas dos observaciones por separado. Ninguna de las dos te dice sus cartas exactas en esta mano.',
    sections: [
      {
        heading: 'Dos preguntas sobre cada jugador',
        paragraphs: [
          'La Fase 4 te enseñó a pensar en el grupo de manos que un rival podría tener. Ahora vas a reducir ese grupo observando cómo juega cada persona. Solo necesitas responder dos preguntas.',
          'Primera pregunta: ¿cuántas manos juega? Un jugador que se retira en la mayoría de las manos antes del flop es cerrado (tight). Un jugador que entra en muchos botes es suelto (loose). Los jugadores lo miden con el VPIP, el porcentaje de manos en las que alguien decide poner fichas antes del flop. Poner una ciega no cuenta.',
          'Segunda pregunta: ¿cómo juega una vez que entra? Un jugador que sobre todo pasa y paga es pasivo. Un jugador que apuesta y sube con frecuencia es agresivo.',
        ],
      },
      {
        heading: 'Cuatro tipos de jugador comunes',
        paragraphs: [
          'Junta las dos respuestas y la mayoría de los rivales encaja en uno de cuatro tipos. Son etiquetas aproximadas, no una ciencia exacta.',
        ],
        bullets: [
          'Calling station o pagador (suelto y pasivo): juega muchas manos, limpea a menudo y paga apuestas con pares débiles y proyectos. Rara vez sube, salvo con una mano muy fuerte.',
          'Nit, también llamado roca (cerrado y pasivo): se retira en la mayoría de las manos, espera cartas muy fuertes y se rinde con facilidad cuando el flop no lo ayuda.',
          'Maniaco (muy suelto y agresivo): juega muchas manos y apuesta y sube a menudo, incluso con manos débiles y faroles. A una versión más moderada se le llama LAG, abreviatura de suelto-agresivo en inglés.',
          'TAG (cerrado y agresivo): juega un grupo bastante reducido de buenas manos y normalmente sube o apuesta con ellas. Es el estilo que te ha enseñado este curso.',
        ],
      },
      {
        heading: 'Observa mientras esperas',
        paragraphs: [
          'Te retiras en la mayoría de las manos antes del flop, así que aprovecha ese tiempo. Observa quién entra, quién sube y quién llega al showdown con manos débiles. Escribe una nota breve o recuerda una palabra por jugador.',
        ],
        bullets: [
          'Limpea tres manos seguidas y paga hasta el river con un par pequeño: probablemente es un calling station.',
          'Se retira durante mucho tiempo y luego sube desde un asiento temprano: probablemente es un nit con una mano fuerte.',
          'Sube y resube a varios jugadores en una sola vuelta de la mesa: probablemente es un maniaco.',
          'Sube desde asientos tardíos, se retira con manos débiles y casi nunca limpea: probablemente es un TAG sólido.',
        ],
      },
      {
        heading: 'Por qué importa',
        paragraphs: [
          'Algunos jugadores estudian una estrategia diseñada para ser difícil de vencer sin importar quién se siente enfrente. Suele llamarse GTO, abreviatura de teoría de juegos óptima en inglés. En la mayoría de las mesas de principiantes y de límites bajos puedes ganar más si notas un hábito claro y te ajustas a él. Ajustarte a un jugador concreto se llama juego explotador.',
          'Las tres lecciones siguientes muestran el ajuste para cada tipo: calling stations, jugadores selectivos y jugadores que suben con frecuencia.',
        ],
      },
    ],
    keyTakeaways: [
      'Hazte dos preguntas sobre cada jugador: ¿cuántas manos juega?, ¿sobre todo paga, o sobre todo apuesta y sube?',
      'Los cuatro tipos aproximados son calling station (suelto y pasivo), nit (cerrado y pasivo), maniaco (suelto y agresivo) y TAG (cerrado y agresivo).',
      'Usa las manos en las que te retiras para observar la mesa, y trata cada etiqueta como una pista que puedes corregir.',
    ],
    mythBuster: {
      myth: 'Debes jugar exactamente igual contra todos los rivales.',
      truth: 'Una estrategia básica sólida es tu punto de partida. Cuando un jugador muestra un hábito claro, como no retirarse nunca, ajustarte a él suele hacerte ganar más.',
    },
    beginnerTrap: 'Etiquetar a un jugador después de una sola mano. Alguien que sube dos veces seguidas quizá simplemente recibió dos manos fuertes. Espera a ver el mismo patrón varias veces.',
    proTip: 'Escribe tus observaciones como acciones que viste, por ejemplo “pagó tres apuestas en el river con un par”, no como suposiciones del tipo “siempre farolea”. Las acciones son más fáciles de comprobar y actualizar.',
    quickCheck: {
      prompt: 'Un jugador entra en muchos botes y normalmente paga en lugar de subir. ¿Qué nota registra lo que realmente viste?',
      options: [
        'Siempre tiene una mano débil',
        'Nunca farolea en el river',
        'Entra a menudo y suele pagar',
      ],
      feedback: 'La frecuencia con la que entra y su forma de apostar son observaciones. Ninguna revela las cartas exactas de un jugador.',
    },
    transferExample: {
      prompt: '¿Qué nota es una observación: “pagó tres apuestas en el river con un par” o “nunca se retira”?',
      options: [
        'Pagó tres apuestas en el river con un par',
        'Nunca se retira',
      ],
      explanation: 'Anota lo que realmente viste. Tres pagos no demuestran lo que pasa siempre.',
      retryExample: '“Pasó detrás con una reina débil en dos rivers” registra acciones que viste. “Siempre tiene miedo” adivina un motivo y predice demasiado.',
    },
  },

  'frequent-callers': {
    headline: 'Juega contra quienes pagan a menudo',
    summary: 'Cuando un rival paga a menudo con manos débiles, busca apuestas por valor con manos más fuertes. Los faroles necesitan suficientes retiradas para salir rentables.',
    workedExample: 'Un rival paga a menudo con el par más bajo. Con par mayor en una mesa segura, considera una apuesta por valor que pueda pagar. Replantéatelo si su acción cambia de pronto.',
    sections: [
      {
        heading: 'Apuesta tus buenas manos y farolea menos',
        paragraphs: [
          'El error principal de un calling station es pagar demasiado. Aprovechas ese error apostando cuando tu mano es buena y pasando cuando no lo es.',
        ],
        bullets: [
          'Apuesta más por valor: apuesta en cada calle con par mayor y buen kicker, overpairs, doble par y mejores manos. Los pares más débiles con los que este jugador paga te están pagando a ti.',
          'Apuesta un poco más grande: un calling station suele pagar una apuesta grande casi con la misma facilidad que una pequeña, así que una apuesta por valor mayor puede ganar más.',
          'Farolea mucho menos: un farol solo funciona cuando el rival se retira lo suficiente, y este jugador casi nunca se retira. Cuando no ligas, pasa y renuncia al bote sin gastar de más.',
          'Créele cuando sube: cuando un jugador pasivo sube de repente en el turn o el river, suele tener una mano muy fuerte. La Lección 4.3.5 mostró por qué un solo par puede retirarse aquí.',
        ],
      },
      {
        heading: 'Una mano de ejemplo',
        paragraphs: [
          'Tienes A♥ K♦. La mesa es A♦ 7♥ 2♣. En manos anteriores, un calling station ya pagó hasta el river con ases más débiles y con pares pequeños.',
          'Apuesta por valor en cada calle. Los ases más débiles y los pares de sietes o de doses pueden seguir pagando. Si el calling station sube de repente, frena, porque eso es raro en él.',
        ],
      },
      {
        heading: 'Cuando limpean primero',
        paragraphs: [
          'Cuando un calling station limpea (solo iguala la ciega grande) y tienes una buena mano, como un par alto, as-jota o mejor, o rey-reina, sube en lugar de limpear detrás. Esto se llama subida de aislamiento. Busca que los demás jugadores se retiren para que juegues solo contra el calling station, idealmente con posición.',
          'Un tamaño común es tu subida de apertura normal más una ciega grande extra por cada limper.',
        ],
        bullets: [
          '¿No ligaste el flop contra un calling station? Pasar está bien. Tu farol rara vez lo haría retirarse.',
          '¿Perdiste un bote por un pago débil? Ese pago es el error que te paga a lo largo de muchas manos. Mantén la calma y sigue apostando por valor.',
        ],
      },
    ],
    keyTakeaways: [
      'Contra un calling station, apuesta por valor más a menudo y un poco más grande con buenas manos.',
      'Farolea mucho menos, porque un farol necesita retiradas y este jugador rara vez se retira.',
      'Una subida repentina de un jugador pasivo suele indicar una mano muy fuerte. Un solo par puede retirarse.',
    ],
    mythBuster: {
      myth: 'No puedes vencer a los calling stations porque nunca se retiran y siguen ligando cartas de suerte.',
      truth: 'Sus pagos son el error. Deja de farolearles, apuesta tus buenas manos y, a lo largo de muchas manos, sus pagos débiles te dan más de lo que te cuestan sus golpes de suerte.',
    },
    beginnerTrap: 'Frustrarte cuando un calling station paga con el par más bajo y gana, y luego farolear todavía más grande para “darle una lección”. Eso juega a favor de su única fortaleza.',
    proTip: 'En un river seguro contra un calling station, un par con el que pasarías contra un jugador cuidadoso, como par mayor con kicker débil, a menudo puede ser una apuesta por valor.',
    quickCheck: {
      prompt: 'Tienes par mayor. Tu rival ha pagado varias veces apuestas pequeñas en el river con pares más bajos. ¿Qué respalda una apuesta por valor aquí?',
      options: [
        'Un par más débil debe pagar por regla.',
        'Un par más débil podría pagar otra vez.',
        'Apostar hace más fuerte el par mayor.',
      ],
      feedback: 'Piensa en una mano peor que pueda pagarte. Vuelve a evaluar si este rival hace una acción distinta.',
    },
    transferExample: {
      prompt: 'Apuestas un par fuerte contra alguien que paga con pares peores. ¿Qué quieres que haga?',
      options: [
        'Que se retire con toda mano peor',
        'Que pague con una mano peor',
      ],
      explanation: 'Un pago de una mano más débil suma valor.',
      retryExample: 'Tienes un set y un rival que paga a menudo ha llegado al showdown con segundo par. Un pago de un par peor suma fichas a tu apuesta por valor.',
    },
  },

  'selective-opponents': {
    headline: 'Juega contra rivales selectivos',
    summary: 'Alguien que entra en pocos botes puede retirarse a menudo, pero su subida merece atención. Revisa la acción actual antes de confiar en una etiqueta.',
    workedExample: 'Un rival ha entrado en pocos botes y ahora resube. Compara tu mano con sus manos fuertes plausibles antes de pagar el nuevo precio.',
    sections: [
      {
        heading: 'Llévate los botes pequeños',
        paragraphs: [
          'Un nit se retira mucho. Ese hábito te da botes pequeños que puedes ganar sin llegar al showdown.',
        ],
        bullets: [
          'Róbale las ciegas: cuando un nit está en la ciega pequeña o en la grande y todos se retiran hasta ti en un asiento tardío, sube con más manos de lo habitual. A menudo se retirará.',
          'Apuesta cuando no liga: si un nit paga tu subida y luego pasa en un flop que probablemente no lo ayudó, una apuesta de continuación pequeña suele ganar el bote.',
        ],
        mathBox: {
          formula: 'Precio de robar las ciegas',
          inputs: 'Subes 2.5 ciegas grandes para ganar las 1.5 ciegas grandes ya puestas',
          result: 'El robo queda en equilibrio si las ciegas se retiran el 62.5% de las veces (2.5 dividido entre 4), incluso antes de contar los botes que ganas tras un pago.',
        },
      },
      {
        heading: 'Respeta sus jugadas fuertes',
        paragraphs: [
          'La otra mitad del plan importa igual. Cuando un nit por fin sube o resube, créele. La subida sobre una subida se llama 3-bet, y la subida sobre un 3-bet es un 4-bet. Viniendo de un jugador muy cerrado, suelen indicar pares altos o as-rey, y un 4-bet a menudo es solo ases o reyes.',
          'Contra ese grupo tan reducido, incluso reinas o as-reina pueden retirarse. Después del flop, una subida repentina de un nit suele indicar doble par o mejor, así que un solo par puede retirarse.',
        ],
        bullets: [
          'No intentes farolear a un nit para que suelte una mano con la que ya subió. Su rango fuerte rara vez se retira.',
          'Con un par de mano pequeño y stacks profundos, pagar la subida de un nit para intentar ligar un trío puede funcionar. Solo lo consigues en el flop alrededor de 1 vez de cada 8, así que necesitas muchas fichas detrás para ganar lo suficiente cuando ocurre.',
        ],
      },
    ],
    keyTakeaways: [
      'Róbales las ciegas a los nits y llévate los botes pequeños cuando no ligan.',
      'Cuando un nit sube o resube, ponle una mano fuerte y retírate con manos que solo son buenas, como un solo par.',
      'Su acción en esta mano importa más que la etiqueta. Revisa lo que está haciendo ahora.',
    ],
    mythBuster: {
      myth: 'Es difícil jugar contra los nits porque solo juegan buenas manos.',
      truth: 'Su estilo cerrado los hace predecibles. Puedes ganarles muchos botes pequeños y evitar pagarles cuando por fin muestran fuerza.',
    },
    beginnerTrap: 'Pagar la resubida de un jugador muy cerrado con as-reina o jotas porque “no puede tenerla siempre”. Contra este jugador, normalmente sí la tiene.',
    proTip: 'Un nit sentado en las ciegas mientras tú tienes el botón es uno de los mejores lugares de la mesa para abrir subiendo.',
    quickCheck: {
      prompt: 'Un jugador se ha retirado en muchas manos y ahora resube. ¿Qué te dice eso?',
      options: [
        'Las manos fuertes merecen consideración, pero las cartas exactas son desconocidas.',
        'Tiene que tener dos ases.',
        'Sus retiradas anteriores hacen de esta subida un farol.',
      ],
      feedback: 'La acción es una pista. Compara el precio con las manos que podría tener antes de responder.',
    },
    transferExample: {
      prompt: 'Un jugador normalmente cerrado resube. ¿Debes suponer que tiene exactamente ases?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'Su acción puede sugerir fuerza sin identificar las cartas exactas.',
      retryExample: 'Un jugador selectivo que suele retirarse abre desde posición temprana. Dale más peso a las manos fuertes, aceptando que varias manos distintas pueden hacer esa subida.',
    },
  },

  'frequent-raisers': {
    headline: 'Juega contra quienes suben a menudo',
    summary: 'Un jugador que sube a menudo también puede tener cartas fuertes. Elige manos que soporten la presión y compara el precio con las manos a las que les ganas.',
    workedExample: 'Un jugador que sube a menudo vuelve a apostar. Puedes darle más faroles a su rango sin dejar de contar con manos hechas. Compara el precio antes de decidir si pagas.',
    sections: [
      {
        heading: 'Deja que él haga las apuestas',
        paragraphs: [
          'Los principiantes cometen dos errores opuestos contra un maniaco. Algunos se retiran con toda mano decente porque las apuestas dan miedo. Otros intentan superar los faroles del maniaco con cartas débiles. Ambos pierden fichas.',
          'Un plan más tranquilo funciona mejor:',
        ],
        bullets: [
          'Juega manos más fuertes: entra en los botes con manos que forman buenos pares mayores, como as-jota o mejor, rey-reina y pares medianos o altos. El maniaco juega muchas manos más débiles, así que tu par mayor a menudo va por delante.',
          'Pasa y paga con manos fuertes: contra alguien que apuesta casi cada vez que pasas, pasar con una mano fuerte le deja seguir apostando sus faroles contra ti.',
          'Paga hasta el final con un poco menos: sus apuestas incluyen muchos faroles, así que un par decente puede valer la pena pagarlo más a menudo que contra un jugador cuidadoso. Aun así, compara el precio con las manos a las que les ganas.',
        ],
      },
      {
        heading: 'Espera oscilaciones más grandes',
        paragraphs: [
          'Los botes crecen cuando hay un maniaco en la mesa, y a veces su mano débil ligará y te ganará. Eso es parte de jugar contra él, no una señal de que tu plan esté mal.',
          'Evita las guerras de resubidas con cartas débiles. Espera una mano fuerte y deja que él ponga las fichas.',
        ],
        bullets: [
          'Elección de asiento: sentarte a la izquierda del maniaco significa que él actúa antes que tú en la mayoría de las manos, así que ves su subida antes de decidir.',
          'Reduce tus propios faroles. A un jugador al que le encanta apostar también suele gustarle pagar y resubir.',
        ],
      },
    ],
    keyTakeaways: [
      'Contra un maniaco, juega manos iniciales más fuertes y deja que apueste contra ti.',
      'Sus apuestas incluyen muchos faroles, así que paga hasta el final con un poco menos cuando tengas pares decentes, sin dejar de revisar el precio.',
      'Siéntate a su izquierda cuando puedas, para actuar después de él.',
    ],
    mythBuster: {
      myth: 'Tienes que devolverle los faroles a un maniaco para que te respete.',
      truth: 'Farolear a un jugador al que le encanta apostar y pagar te mete en su tipo de mano favorito. Apostar por valor con paciencia y pagar con cuidado le gana más a menudo.',
    },
    beginnerTrap: 'Retirarte con un par fuerte, como K-J en K-8-4-2-7, ante la apuesta de un maniaco en el river después de verlo farolear varios botes seguidos.',
    proTip: 'Cuando se siente un maniaco, recuérdate: más pasar y pagar con manos fuertes, menos faroles.',
    quickCheck: {
      prompt: 'Un jugador que sube a menudo hace otra apuesta. ¿Qué debes incluir entre sus manos posibles?',
      options: [
        'Solo faroles',
        'Tanto faroles como manos fuertes',
        'Solo manos que superan la tuya',
      ],
      feedback: 'Quien apuesta a menudo también puede tener una mano fuerte. Considera el precio y a qué manos les gana la tuya.',
    },
    transferExample: {
      prompt: 'Un jugador que apuesta a menudo vuelve a apostar. ¿Su rango todavía puede contener una mano fuerte?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'Un estilo agresivo puede incluir tanto manos fuertes como faroles.',
      retryExample: 'Un apostador agresivo muestra un full house después de apostar en las tres calles. Un rango agresivo puede incluir tanto faroles como manos realmente fuertes.',
    },
  },

  'comfortable-table': {
    headline: 'Elige una mesa cómoda',
    summary: 'Revisa el juego, el ritmo, las ciegas y el tamaño de los stacks antes de sentarte. Elige un ambiente en el que puedas seguir la acción y mantenerte dentro de tu presupuesto.',
    workedExample: 'Dos mesas de práctica tienen las mismas ciegas. Una va demasiado rápido para que puedas seguirla. En la mesa más lenta tienes tiempo de leer cada acción.',
    sections: [
      {
        heading: 'Revisa el juego antes de sentarte',
        paragraphs: [
          'Lee el nombre del juego, las ciegas y el buy-in. Si una mesa dice Omaha y viniste a jugar Hold’em, elige una mesa de Hold’em. Escoge ciegas que encajen con el presupuesto que fijarás en el Curso 5.3.',
          'Observa una mano. ¿Puedes saber quién actúa después, cuánto ha apostado y quién sigue jugando? Una mesa más lenta te da tiempo de practicar estos hábitos.',
        ],
      },
      {
        heading: 'Elige también a los jugadores',
        paragraphs: [
          'Usa lo que aprendiste en este curso. Una mesa con varios jugadores sueltos y relajados que limpean y pagan mucho suele ser más fácil que una mesa llena de jugadores cerrados y concentrados. Elegir tu partida de esta manera se llama selección de mesa.',
          'En una sala de póker normalmente puedes pedirle al floor que te ponga en lista de espera para otra mesa.',
        ],
        bullets: [
          'Elección de asiento: cuando puedas elegir, siéntate a la izquierda del jugador más agresivo para actuar después de él. Los jugadores cerrados y predecibles son un problema menor a tu izquierda.',
          'Las salas de póker reales también cobran una comisión de la mayoría de los botes, llamada rake. Es una razón más para evitar pagar con manos con las que normalmente te retirarías.',
        ],
      },
      {
        heading: 'Encuentra tu posición',
        paragraphs: [
          'El botón se mueve alrededor de la mesa. Un jugador a tu derecha a menudo actúa antes que tú, pero las ciegas y el botón pueden cambiar ese orden. Vuelve a localizar el botón al inicio de cada mano.',
        ],
        tableHighlight: {
          label: '¿Quién Actúa Antes Que Tú?',
          note: 'Si estás en el botón, el cutoff actúa antes que tú después del flop. Las ciegas normalmente actúan todavía antes.',
        },
      },
    ],
    keyTakeaways: [
      'Elige el juego y los límites que pensabas jugar.',
      'Un ritmo cómodo te deja tiempo para leer la acción.',
      'Cuando puedas elegir, prefiere mesas más sueltas y siéntate a la izquierda de los jugadores agresivos.',
    ],
    mythBuster: {
      myth: 'Tengo que quedarme en una mesa que va demasiado rápido.',
      truth: 'Puedes dejar de jugar unas manos y preguntar por una mesa más lenta o una partida de práctica.',
    },
    beginnerTrap: 'Sentarte antes de revisar el juego y el tamaño de la ciega grande.',
    proTip: 'Observa una mano de principio a fin antes de ocupar un asiento desconocido.',
    quickCheck: {
      prompt: 'Dos mesas tienen las mismas ciegas. En una, la acción va demasiado rápido para que puedas seguirla. ¿Cuál es mejor para practicar las reglas?',
      options: [
        'La mesa rápida, porque las cartas son más fuertes',
        'Cualquiera, porque el ritmo nunca afecta el aprendizaje',
        'La mesa en la que puedes seguir cada turno',
      ],
      feedback: 'Seguir la acción te da tiempo de notar la apuesta, quién debe actuar y cuánto hay que pagar.',
    },
    transferExample: {
      prompt: 'Estás aprendiendo cómo funcionan los turnos. ¿Qué mesa de práctica te deja leer la acción, una con tiempo suficiente o una que te apura?',
      options: [
        'La mesa con tiempo suficiente',
        'La mesa más rápida',
      ],
      explanation: 'Elige un ritmo que te permita identificar quién actúa y el precio en cada turno.',
      retryExample: 'En una mesa de práctica, el tiempo se agota antes de que puedas contar lo que debes pagar. En otra tienes tiempo de leer la cantidad e identificar quién actuó. Elige la segunda mientras aprendes.',
    },
  },

  // Course 5.2
  'cash-games-and-tournaments': {
    headline: 'Partidas de efectivo y torneos',
    summary: 'En las partidas de efectivo, las ciegas normalmente se mantienen fijas. En los torneos, las ciegas suben según un calendario, así que la misma pila de fichas alcanza para menos vueltas más adelante.',
    workedExample: 'Un nivel de torneo cambia de 50/100 a 100/200. Tu stack de 2,000 fichas, sin tocar, baja de 20 ciegas grandes a 10 ciegas grandes.',
    sections: [
      {
        heading: 'Cinco diferencias de los torneos',
        paragraphs: [
          'La Lección 1.3.5 presentó ambos formatos. En una partida de efectivo (cash), las fichas representan dinero, las ciegas no cambian y puedes comprar más fichas entre manos. En un torneo, todos pagan una inscripción a cambio de un stack inicial y juegan hasta quedarse sin fichas o hasta que termina el evento.',
        ],
        bullets: [
          'Los stacks se encogen: las ciegas suben en cada nivel, así que un stack que empieza profundo se mide en cada vez menos ciegas grandes, a menos que crezca.',
          'Antes: muchos torneos añaden un ante, a menudo un ante de ciega grande, en el que el jugador de la ciega grande pone una ciega grande extra por toda la mesa. Hay más fichas en el centro antes de que nadie actúe, así que ganar las ciegas vale más.',
          'Comisiones: los torneos normalmente cobran una sola comisión junto con la inscripción. Las partidas de efectivo suelen cobrar un poco de rake de cada bote.',
          'Premios: solo los mejores clasificados ganan premios, a menudo alrededor del 10% al 15% superior. Quedarte sin fichas termina tu evento, así que las fichas de torneo no valen una cantidad fija de dinero.',
          'Tamaños de subida: a medida que los stacks se acortan, los jugadores de torneo suelen abrir más pequeño, alrededor de dos a dos ciegas grandes y media.',
        ],
      },
      {
        heading: 'Cambia de mentalidad',
        paragraphs: [
          'En una partida de efectivo puedes juzgar cada decisión por las fichas ganadas o perdidas y retirarte cuando quieras.',
          'En un torneo, juega póker sólido al principio, mientras las ciegas son pequeñas. A medida que crecen las ciegas y los antes, necesitas ganar botes más a menudo para mantener el ritmo. Cerca de los premios, sobrevivir empieza a importar, como explica la Lección 5.2.4.',
        ],
      },
    ],
    keyTakeaways: [
      'Las partidas de efectivo mantienen las ciegas fijas y te dejan irte o añadir fichas entre manos.',
      'En los torneos, las ciegas y los antes suben, así que tu stack medido en ciegas grandes se encoge a menos que crezca.',
      'En un torneo solo cobran los mejores clasificados, así que fichas y premios no son lo mismo.',
    ],
    mythBuster: {
      myth: 'El buen póker es buen póker, así que las partidas de efectivo y los torneos deben jugarse igual.',
      truth: 'Las bases son las mismas, pero las ciegas que suben, los antes y el reparto de premios cambian cuánto vale cada ficha y qué manos vale la pena jugar.',
    },
    beginnerTrap: 'Jugar muy suelto en el primer nivel de un torneo, cuando las ciegas son diminutas y los botes valen poco, y luego paralizarte más tarde cuando las ciegas son grandes.',
    proTip: 'Mira el nivel de ciegas y tu stack en ciegas grandes al inicio de cada vuelta de la mesa. La Lección 5.2.2 muestra por qué ese número guía tus decisiones.',
    quickCheck: {
      prompt: 'Tu stack de torneo se mantiene en 2,000 fichas. La ciega grande sube de 100 a 200. ¿Cuántas ciegas grandes tienes ahora?',
      options: [
        '20',
        '10',
        '40',
      ],
      feedback: 'Divide las mismas 2,000 fichas entre la nueva ciega grande de 200 fichas. Las ciegas que suben reducen tu stack medido en ciegas grandes.',
    },
    transferExample: {
      prompt: 'Con 1,200 fichas, las ciegas suben de 30/60 a 60/120. ¿Cuántas ciegas grandes te quedan?',
      options: [
        '20',
        '10',
      ],
      explanation: 'Tu stack sigue siendo 1,200. Divídelo entre la nueva ciega grande de 120.',
      retryExample: 'Un stack de 900 fichas equivale a 18 BB con una ciega grande de 50. Cuando la ciega grande sube a 100, el mismo stack pasa a ser 9 BB.',
    },
  },

  'tournament-stack': {
    headline: 'Mide un stack de torneo',
    summary: 'Divide tus fichas entre la ciega grande actual. Eso te dice cuánto margen tienes para subir, pagar o esperar mientras suben las ciegas.',
    workedExample: 'Con 3,000 fichas y una ciega grande de 100 fichas, tienes 30 ciegas grandes. Si el siguiente nivel duplica la ciega grande, tendrás 15 sin jugar una sola mano.',
    sections: [
      {
        heading: 'Cuatro tamaños de stack',
        paragraphs: [
          'El número bruto de fichas significa poco por sí solo. Divide tu stack entre la ciega grande, como aprendiste en la Lección 1.3.1. Luego usa el resultado para elegir un estilo. Estos rangos son guías aproximadas:',
        ],
        bullets: [
          'Profundo (unas 60 ciegas grandes o más): juega de forma parecida a una partida de efectivo. Los pares pequeños y los conectores del mismo palo pueden valer la pena porque una mano grande puede ganar un bote grande.',
          'Mediano (unas 25 a 60 ciegas grandes): abre un poco más pequeño, alrededor de dos ciegas grandes. Las cartas altas fuertes ganan valor. Cerca de 25 ciegas grandes, ir all-in sobre la subida de un jugador que abre muy a menudo puede ganar el bote. Esto se llama re-steal (contrarrobo).',
          'Corto (unas 10 a 25 ciegas grandes): los pares y las cartas altas fuertes son lo que más importa. Las manos que necesitan ayuda de la mesa pierden valor. Por debajo de unas 12 ciegas grandes (hasta unas 14 con antes), ir all-in o retirarte pasa a ser la decisión principal.',
          'Peligro (menos de 10 ciegas grandes): no hay margen para subir y luego retirarte. Cuando todos se retiran hasta ti, ir all-in con una mano razonable suele ser mejor que esperar.',
        ],
        mathBox: {
          formula: 'M = stack ÷ (ciega pequeña + ciega grande + todos los antes de una vuelta)',
          inputs: 'Ciegas de 500/1,000 con un ante de ciega grande de 1,000 cuestan 2,500 por vuelta: 15,000 fichas frente a 10,000 fichas',
          result: '15,000 fichas dan M = 6. 10,000 fichas dan M = 4. Esa es la cantidad de vueltas de la mesa que puedes aguantar sin ganar un bote.',
        },
      },
      {
        heading: 'Por qué las manos especulativas pierden valor',
        paragraphs: [
          'Tener 7♠ 6♠ con 100 ciegas grandes está bien porque, cuando ligas una escalera, quedan muchas fichas por ganar. Con 18 ciegas grandes normalmente no ligarás el flop y, aun cuando ligues, no hay suficientes fichas detrás para compensar las veces que fallaste.',
          'Con stacks más cortos, prefiere manos como as-nueve, rey-jota o reina-diez, que forman pares mayores fuertes y se defienden bien cuando todas las fichas entran antes del flop.',
        ],
        bullets: [
          'Revisa el stack efectivo: el menor entre tu stack y el de tu rival. Un stack grande que juega contra un jugador de 12 ciegas grandes en realidad está jugando una mano de 12 ciegas grandes.',
          'Con unas 11 ciegas grandes, evita subir a tres y luego retirarte ante un all-in. Perderías una gran parte de tu stack.',
        ],
      },
    ],
    keyTakeaways: [
      'Mide siempre tu stack de torneo en ciegas grandes y vuelve a revisarlo cuando suban las ciegas.',
      'Los stacks profundos pueden jugar más como en una partida de efectivo. Los stacks cortos se mueven hacia all-in o retirarse.',
      'Las cartas altas y los pares ganan valor a medida que los stacks se encogen, mientras que los conectores del mismo palo y los pares pequeños pierden valor.',
    ],
    mythBuster: {
      myth: 'Cuando tu stack baja a 12 ciegas grandes, espera con paciencia ases o reyes.',
      truth: 'Esperar deja que las ciegas y los antes te reduzcan a unas pocas ciegas grandes, y entonces tu all-in ya no hace retirarse a nadie. Ir all-in antes con manos razonables mantiene esa presión.',
    },
    beginnerTrap: 'Subir a 3.5 ciegas grandes con un stack de 14 ciegas grandes, enfrentar un all-in y retirarte dejando ir una cuarta parte de tus fichas.',
    proTip: 'Muchos jugadores consideran que unas 12 ciegas grandes es el último tamaño de stack en el que un all-in todavía asusta a los stacks más grandes y los hace retirarse. Úsalo antes de que se te acabe.',
    quickCheck: {
      prompt: 'Tienes 3,000 fichas y la ciega grande es de 100. ¿Cuántas ciegas grandes tiene tu stack?',
      options: [
        '30',
        '3',
        '300',
      ],
      feedback: 'Divide tus fichas entre la ciega grande actual. Tres mil entre 100 da 30.',
    },
    transferExample: {
      prompt: 'Tu stack es de 2,400 con una ciega grande de 200 fichas. ¿Cuántas ciegas grandes son?',
      options: [
        '12',
        '24',
      ],
      explanation: '2,400 ÷ 200 es 12.',
      retryExample: 'Un stack de 1,800 con ciegas de 25/50 contiene 36 ciegas grandes: divide 1,800 entre 50.',
    },
  },

  'short-stack': {
    headline: 'Cuando el stack se queda corto',
    summary: 'Con pocas ciegas grandes, una subida pequeña puede comprometer gran parte de tu stack. Compara un all-in, una acción más pequeña y retirarte en la situación real.',
    workedExample: 'Con ocho ciegas grandes, una subida a tres usa una gran fracción de tu stack. Decide de antemano cómo responderías si alguien fuera all-in.',
    sections: [
      {
        heading: 'Por qué ir all-in suele superar a una subida pequeña',
        paragraphs: [
          'Imagina 11 ciegas grandes en el botón, con un ante de ciega grande en juego. Las ciegas y el ante ya ponen 2.5 ciegas grandes en el centro. Si subes a 2.5 con A♣ 7♦ y te resuben all-in, tienes que retirarte dejando una gran parte de tu stack o pagar con una mano que no elegiste jugar por todo.',
          'Ir all-in tú mismo, lo que se llama shove, evita ese problema y te ayuda de tres maneras:',
        ],
        bullets: [
          'Se retiran: las ciegas tienen que arriesgar una gran parte de sus propios stacks para pagar, así que se retiran a menudo. Ganar las 2.5 ciegas grandes que ya están en el centro hace crecer un stack de 11 ciegas grandes alrededor de un 23% sin showdown.',
          'Ves todas las cartas: cuando alguien paga, ves las cinco cartas comunitarias y nadie puede sacarte de tu mano con una apuesta. Incluso K♠ 9♠ pagado por A♦ Q♣ todavía gana casi 4 veces de cada 10.',
          'Pagan un precio: ante un shove de 12 ciegas grandes con 14.5 ciegas grandes ya en el centro, la ciega grande debe pagar 11 más y necesita ganar el 43.1% de las veces solo para quedar en equilibrio.',
        ],
        mathBox: {
          formula: 'Precio de la ciega grande para pagar un shove de 12 ciegas grandes desde el botón (con ante de ciega grande)',
          inputs: 'Pagar 11 más en un bote de 14.5 (shove de 12 + ciega pequeña de 0.5 + ciega grande de 1 + ante de 1). Bote final de 25.5.',
          result: '11 dividido entre 25.5 es 43.1%. Muchas manos no pueden ganar tan a menudo, así que se retiran.',
        },
      },
      {
        heading: 'Con qué manos hacer shove con unas 10 ciegas grandes',
        paragraphs: [
          'Las computadoras han calculado tablas de shove o retirada para stacks cortos. Aquí tienes una versión simplificada para unas 10 ciegas grandes con antes, cuando todos se retiran hasta ti. Cada lista es el rango completo de shove para ese asiento.',
          'Cómo leer las listas: un signo más significa esa mano y todas las mejores del mismo tipo. 33+ significa treses o cualquier par más alto. A7s+ significa as-siete del mismo palo hasta as-rey del mismo palo. ATo+ significa as-diez de distinto palo hasta as-rey.',
        ],
        bullets: [
          'Posición temprana (UTG, 8 jugadores detrás): cerrado (alrededor del 12%-16%): 33+, A7s+, ATo+, KTs+, KQo, QTs+, JTs.',
          'Hijack / Cutoff (3-4 jugadores detrás): de mediano a amplio (alrededor del 24%-34%): 22+, A2s+, A2o+, K5s+, KTo+, Q9s+, QTo+, J9s+, JTo, T9s.',
          'Botón (solo quedan las 2 ciegas): muy amplio (alrededor del 42%-52%): 22+, A2s+, A2o+, K2s+, K2o+, Q2s+, Q8o+, J5s+, J9o+, T7s+, T9o, 97s+, 86s+, 76s, 65s.',
          'Ciega pequeña (solo queda 1 ciega): muy amplio (alrededor del 60%-75%): la mayoría de los ases, reyes, reinas, pares, cartas del mismo palo y manos conectadas de distinto palo.',
        ],
        tableHighlight: {
          label: 'Haz Shove Con Más Manos Cuando Quedan Menos Jugadores',
          note: 'UTG alrededor del 14%, CO alrededor del 30%, BTN alrededor del 48%, SB alrededor del 65% o más. Cuantos menos jugadores falten por actuar, con más manos puedes hacer shove.',
        },
      },
      {
        heading: 'Pagar no es lo mismo que hacer shove',
        paragraphs: [
          'Cuando haces shove, los rivales pueden retirarse y darte el bote. Cuando pagas el shove de otro, nadie puede retirarse, así que solo ganas si tienes la mejor mano en el showdown. Por eso los rangos para pagar son mucho más cerrados que los rangos de shove.',
          'Cerca de los premios, ambas listas se cierran. La siguiente lección explica por qué.',
        ],
      },
    ],
    keyTakeaways: [
      'Por debajo de unas 12 ciegas grandes (hasta unas 14 con antes), hacer shove suele ser mejor que una subida pequeña ante la que quizá tengas que retirarte.',
      'Un shove gana cuando todos se retiran y todavía tiene opciones de ganar cuando lo pagan. Ganar las ciegas y el ante hace crecer un stack de 10 ciegas grandes alrededor de un 25%.',
      'Haz shove con más manos desde asientos tardíos, y paga shoves con muchas menos manos de las que usarías para hacer shove tú.',
    ],
    mythBuster: {
      myth: 'Hacer shove con rey-ocho o as-tres en el botón con 10 ciegas grandes es imprudente.',
      truth: 'Las tablas de shove o retirada muestran que son shoves rentables en esa situación. Retirarte con ellas y dejar que las ciegas encojan tu stack suele ser el error más grande.',
    },
    beginnerTrap: 'Pagar un shove de 10 ciegas grandes con todas las manos con las que harías shove tú. Hacer shove consigue retiradas. Pagar no.',
    proTip: 'Practica situaciones de stack corto en los juegos de entrenamiento de torneos de Smarter.Poker hasta que las listas por asiento te resulten familiares.',
    quickCheck: {
      prompt: 'Tienes ocho ciegas grandes y subes a tres ciegas grandes. ¿Cuánto te queda para una decisión posterior?',
      options: [
        'Tres ciegas grandes',
        'Ocho ciegas grandes',
        'Cinco ciegas grandes',
      ],
      feedback: 'Tres de las ocho originales están en el bote. Planea tu respuesta a una resubida mientras todavía tienes la opción de retirarte.',
    },
    transferExample: {
      prompt: 'Empiezas con 8 ciegas grandes y piensas abrir a 3. ¿Qué debes decidir antes de subir?',
      options: [
        'Qué cartas saldrán en el flop',
        'Cómo responder si alguien va all-in',
      ],
      explanation: 'La subida comprometería tres de tus ocho ciegas y te dejaría cinco. Planea qué harás ante una resubida del rival antes de poner esas fichas.',
      retryExample: 'Con 12 BB, una subida a 4 BB te deja 8 BB. Compara esa línea con retirarte o ir all-in, teniendo en cuenta tu mano y los stacks que quedan por actuar.',
    },
  },

  'money-bubble': {
    headline: 'Entiende la burbuja de premios',
    summary: 'Cerca de los puestos pagados, sobrevivir puede valer más que tu número de fichas. El tamaño de los stacks y la tabla de premios pueden cambiar el costo de un pago ajustado.',
    workedExample: 'Quedan seis jugadores y pagan cinco puestos. Perder todo tu stack tiene una consecuencia distinta a perder un bote pequeño. Mira primero los demás stacks.',
    sections: [
      {
        heading: 'Qué es la burbuja',
        paragraphs: [
          'La burbuja es el momento justo antes de que empiecen los premios. Si pagan cinco puestos y quedan seis jugadores, el siguiente eliminado no gana nada y todos los demás ganan un premio.',
          'En una partida de efectivo, duplicar tus fichas duplica su valor. En un torneo, no. Duplicar tu stack no puede darte más que el primer premio, pero perder tu stack deja tu premio en nada.',
        ],
      },
      {
        heading: 'Convertir fichas en valor de premio',
        paragraphs: [
          'Los jugadores usan un modelo llamado ICM, siglas en inglés de Modelo Independiente de Fichas, para estimar cuánto vale cada stack en premios. Aquí tienes un ejemplo con cuatro jugadores, tres puestos pagados y una bolsa de premios de 100 unidades repartida en 50, 30 y 20.',
        ],
        bullets: [
          'Hoy: tienes 3,000 fichas, que valen unas 30.8 unidades. Incluso el stack corto de 500 fichas vale unas 7.6 unidades solo por seguir vivo.',
          'Si pagas el all-in del stack grande de 4,500 fichas y ganas: llegas a 6,000 fichas, que valen unas 40.6 unidades, una ganancia de unas 9.8.',
          'Si pagas y pierdes: terminas cuarto sin nada, una pérdida de unas 30.8 unidades.',
          'Así que necesitas ganar alrededor del 75.8% de las veces para quedar en equilibrio con el pago, no el 50% que necesitarías en una pelea pareja de fichas.',
        ],
        mathBox: {
          formula: 'Porcentaje de victorias para quedar en equilibrio = (valor actual − valor si pierdes) ÷ (valor si ganas − valor si pierdes)',
          inputs: 'Stacks de 3,000 (tú), 4,500, 2,000 y 500. Premios de 50/30/20. Enfrentas el all-in del stack de 4,500.',
          result: 'Pelea pareja de fichas: 50%. Pago en la burbuja: alrededor del 75.8%. Con cuatro stacks iguales seguiría siendo alrededor del 65.2%.',
        },
      },
      {
        heading: 'Cómo juega la burbuja cada stack',
        paragraphs: [
          'El porcentaje de victorias extra que necesitas a veces se llama prima de riesgo. Explica el plan para cada tamaño de stack.',
        ],
        bullets: [
          'Stack grande: puede subir y hacer shove más a menudo, porque los stacks medianos no pueden permitirse pagar sin manos muy fuertes.',
          'Stack mediano: evita las peleas de all-in ajustadas con stacks que te cubren, sobre todo mientras un stack mucho más corto podría ser eliminado primero.',
          'Stack corto (menos de unas 8 ciegas grandes): no esperes a quedarte sin fichas. Busca un buen momento para hacer shove cuando todos se retiren hasta ti.',
        ],
      },
    ],
    keyTakeaways: [
      'Cerca de los premios, las fichas que pierdes te cuestan más valor de premio del que te sumarían esas mismas fichas ganadas.',
      'En el ejemplo de esta lección, pagar el all-in del stack grande necesita alrededor del 75.8% para quedar en equilibrio, frente al 50% de una simple pelea de fichas.',
      'Los stacks grandes pueden presionar en la burbuja. Los stacks medianos evitan las peleas ajustadas con stacks que los cubren.',
    ],
    mythBuster: {
      myth: 'En la burbuja, una mano que gana el 55% de las veces contra el all-in de un stack grande es un pago fácil.',
      truth: 'Una mano del 55% ganaría fichas en promedio, pero en esta burbuja pierde valor de premio porque el pago necesita alrededor del 75.8%. Retirarte puede ser lo correcto.',
    },
    beginnerTrap: 'Pagar con un stack mediano cómodo y as-jota o nueves el shove del chip leader mientras dos stacks diminutos están a punto de ser eliminados.',
    proTip: 'Antes de una decisión grande en la burbuja, mira los stacks más cortos. Cuanto más cerca estén de ser eliminados, más cuidadoso debe ser un stack mediano.',
    quickCheck: {
      prompt: 'Quedan seis jugadores y pagan cinco puestos. ¿Qué pasa si eres el siguiente eliminado?',
      options: [
        'Terminas fuera de los puestos pagados.',
        'Recibes el premio del quinto puesto.',
        'Puedes esperar a que vuelvan las ciegas.',
      ],
      feedback: 'La siguiente eliminación termina la burbuja. El costo de perder todas tus fichas depende de dónde empiezan los premios.',
    },
    transferExample: {
      prompt: 'Quedan cuatro jugadores y pagan tres puestos. Un stack grande hace shove contra tu stack mediano mientras otro jugador tiene una sola ciega. ¿Qué hace que un pago ajustado sea distinto a uno en una partida de efectivo?',
      options: [
        'Caer antes que el stack corto puede costarte un premio',
        'Cada ficha de torneo gana el mismo valor en dinero',
      ],
      explanation: 'El salto de premio le da valor a sobrevivir. Compara los tamaños de los stacks y los premios además de las probabilidades del bote.',
      retryExample: 'Quedan seis jugadores para cinco premios. Duplicar un stack mediano suma fichas, mientras que perderlo ahora no da ningún premio. Un rival con una sola ciega hace que ese equilibrio sea especialmente importante.',
    },
  },

  'final-table': {
    headline: 'Ajústate en una mesa final',
    summary: 'Con menos jugadores, las ciegas te llegan más a menudo. Revisa quién tiene los stacks más cortos y cómo cambia el premio con el siguiente puesto.',
    workedExample: 'En una mesa de cuatro personas pones ciegas más a menudo que en una mesa de nueve. Vuelve a revisar tanto la presión de las ciegas como el siguiente premio antes de actuar.',
    sections: [
      {
        heading: 'Saltos de premio',
        paragraphs: [
          'La mesa final es la última mesa de un torneo. Los premios normalmente suben con cada puesto, así que cada eliminación es una pequeña burbuja. Los saltos crecen cerca de la cima, y el del segundo al primer puesto suele ser el mayor de todos.',
          'Cuando todavía queda un stack muy corto, los stacks medianos deben evitar las peleas de all-in ajustadas con stacks más grandes hasta que ese stack corto sea eliminado.',
        ],
        bullets: [
          'Chip leader (líder en fichas): presiona a los stacks medianos, que son los que más tienen que perder en una pelea ajustada.',
          'Stack mediano con un stack corto todavía en juego: evita los all-in marginales contra stacks más grandes y vuelve a abrir tu juego cuando el stack corto quede fuera.',
          'Heads-up (quedan dos jugadores): el efecto burbuja desaparece, porque la diferencia de premio restante se reparte solo según las fichas. Vuelve a jugar para ganar fichas.',
        ],
      },
      {
        heading: 'Menos jugadores significa más manos',
        paragraphs: [
          'A medida que eliminan jugadores, los asientos tempranos desaparecen primero. Con cuatro jugadores, el primero en actuar ocupa lo que sería el cutoff en una mesa completa, con solo tres jugadores detrás. La Lección 1.4.5 mostró que con menos jugadores detrás puedes jugar más manos.',
          'Además, las ciegas dan la vuelta mucho más rápido, así que esperar manos premium cuesta más.',
        ],
        bullets: [
          'Cinco jugadores: el primer asiento en actuar es el hijack, luego el cutoff, el botón, la ciega pequeña y la ciega grande.',
          'Cuatro jugadores: el primer asiento en actuar es el cutoff, luego el botón y las ciegas.',
          'Tres jugadores: el botón actúa primero antes del flop, y luego la ciega pequeña y la grande.',
          'Dos jugadores: el botón pone la ciega pequeña, actúa primero antes del flop y último después. Juega muchas manos.',
        ],
        tableHighlight: {
          label: 'Con Cuatro Jugadores, Todo Asiento Es Tardío',
          note: 'A medida que se van jugadores, quita asientos del principio del orden. El primero en actuar con cuatro jugadores juega como un cutoff.',
        },
      },
    ],
    keyTakeaways: [
      'Respeta los saltos de premio mientras siga en juego un stack corto, y presiona cuando seas el chip leader.',
      'Con menos jugadores, los asientos tempranos desaparecen, así que abre más manos desde cada asiento.',
      'Cuando quedan dos jugadores, el efecto burbuja desaparece y el valor de las fichas vuelve a ser sencillo.',
    ],
    mythBuster: {
      myth: 'En una mesa final de cuatro jugadores, el primero en actuar todavía debe jugar un rango cerrado de posición temprana.',
      truth: 'Con solo tres jugadores detrás, ese asiento es como el cutoff en una mesa completa. Jugar demasiado cerrado deja que las ciegas rápidas encojan tu stack.',
    },
    beginnerTrap: 'Ponerte nervioso por los saltos de premio con tres jugadores y retirarte en casi todas las manos mientras los demás se llevan tus ciegas.',
    proTip: 'Cada vez que eliminan a un jugador, renombra los asientos en tu cabeza: “Quedan cinco, así que el primer asiento ahora es el hijack”.',
    quickCheck: {
      prompt: 'En una mesa de cuatro jugadores, ¿cada cuánto pones la ciega grande si los cuatro siguen sentados?',
      options: [
        'Una vez cada nueve manos',
        'Una vez cada cuatro manos',
        'Una mano sí y otra no',
      ],
      feedback: 'El botón avanza un asiento en cada mano. Con cuatro jugadores, las ciegas vuelven a llegarte después de cuatro manos.',
    },
    transferExample: {
      prompt: 'Quedan tres jugadores sentados. ¿Cada cuánto pones la ciega grande si el botón se mueve con normalidad?',
      options: [
        'Una vez cada seis manos',
        'Una vez cada tres manos',
      ],
      explanation: 'Cada jugador ocupa cada papel una vez por vuelta de tres manos.',
      retryExample: 'Cinco jugadores siguen sentados todo el tiempo y el botón avanza con normalidad. Pones la ciega grande una vez cada cinco manos.',
    },
  },

  // Course 5.3
  'play-budget': {
    headline: 'Fija un presupuesto de juego',
    summary: 'Decide de antemano cuánto puedes permitirte gastar y dónde vas a parar. Una guía de buy-ins no puede garantizar que tus fondos alcancen.',
    workedExample: 'Aparta una cantidad fija de créditos de juego antes de una sesión de práctica. Mantener ese total separado te ayuda a reconocer cuándo debe terminar la sesión.',
    sections: [
      {
        heading: 'Empieza por lo que puedes permitirte perder',
        paragraphs: [
          'Smarter.Poker usa solo créditos de juego, sin apuestas de dinero real, así que aquí puedes practicar sin riesgo económico. Los hábitos de esta lección son para el día en que juegues una partida con dinero real en una sala de póker o en línea. Las apuestas con dinero real son solo para adultos. La mayoría de las salas de póker y casinos de Estados Unidos exigen que los jugadores tengan 21 años, algunos permiten 18, y las reglas cambian según el estado y el país, así que revisa la ley local antes de jugar dinero en cualquier lugar.',
          'El póker con dinero real es una apuesta. Tu presupuesto de póker debe ser dinero que puedas permitirte perder, separado del dinero de la renta, las cuentas, la comida y los ahorros. Decide la cantidad antes de jugar, no durante una sesión.',
        ],
      },
      {
        heading: 'Guías de buy-ins',
        paragraphs: [
          'Los jugadores suelen mantener un presupuesto de póker, llamado bankroll, que equivale a muchas veces el tamaño de un buy-in. Las oscilaciones son grandes, así que arriesgar una parte importante de tu presupuesto en una sola sesión puede acabar con él en una mala noche.',
        ],
        bullets: [
          'Partidas de efectivo: una guía común es tener de 20 a 30 buy-ins para los límites que juegas. Una partida de 1/2 con un buy-in de 200 requeriría de 4,000 a 6,000.',
          'Torneos: una guía común es tener de 50 a 100 buy-ins o más, porque solo unos pocos jugadores terminan en los premios y las rachas largas sin premio son normales.',
          'Baja de límite cuando te quedes corto: si tu presupuesto cae por debajo de la guía, juega límites más bajos o toma un descanso. Nunca subas de límite para recuperar pérdidas.',
        ],
        mathBox: {
          formula: 'Probabilidad de perder todo el bankroll, para un jugador ganador sólido',
          inputs: 'Un jugador que gana en promedio 5 ciegas grandes cada 100 manos, con oscilaciones típicas, con 20 buy-ins frente a 30 buy-ins',
          result: 'Alrededor del 4.4% con 20 buy-ins y del 0.9% con 30. Un jugador que todavía no es ganador perderá cualquier bankroll con el tiempo.',
        },
      },
      {
        heading: 'Las guías no son garantías',
        paragraphs: [
          'Esas cifras suponen un jugador ganador comprobado. Un jugador nuevo normalmente todavía no lo es, así que una guía de bankroll no puede prometer que tu dinero alcance. Trata lo que llevas como el costo del entretenimiento y del aprendizaje.',
          'Un presupuesto cómodo tiene otra ventaja. Cuando un buy-in es una parte pequeña de él, puedes hacer el pago o la apuesta correcta sin miedo. Jugar con miedo a perder el dinero se llama jugar con dinero asustado (scared money).',
        ],
      },
    ],
    keyTakeaways: [
      'Juega con dinero real solo con dinero que puedas permitirte perder, separado de las cuentas y los ahorros.',
      'Las guías comunes son de 20 a 30 buy-ins para partidas de efectivo y de 50 a 100 o más para torneos.',
      'Baja de límite o haz una pausa cuando tu presupuesto se reduzca. Una guía no puede garantizar que tu dinero alcance.',
    ],
    mythBuster: {
      myth: 'Un jugador ganador solo necesita de 3 a 5 buy-ins, porque ganará la mayoría de las sesiones.',
      truth: 'Incluso los jugadores fuertes pierden con regularidad de 5 a 10 buy-ins seguidos por simple mala suerte. Un presupuesto pequeño puede agotarse antes de que la habilidad tenga tiempo de notarse.',
    },
    beginnerTrap: 'Subir a límites más altos después de perder dos buy-ins para intentar recuperarlos rápido. Eso se llama perseguir pérdidas.',
    proTip: 'Practica la misma disciplina con créditos de juego en Smarter.Poker. Fija una cantidad para la sesión y para cuando la hayas usado. Los hábitos que construyes al practicar se trasladan.',
    quickCheck: {
      prompt: 'Usaste los créditos de juego que apartaste para esta sesión. ¿Qué respeta tu presupuesto?',
      options: [
        'Duplicar el límite para recuperar la pérdida.',
        'Seguir jugando hasta ganar un bote.',
        'Terminar la sesión en el límite que fijaste.',
      ],
      feedback: 'Un límite sirve cuando te dice cuándo parar. Fíjalo antes de que el resultado de la siguiente mano pueda influirte.',
    },
    transferExample: {
      prompt: 'Planeaste una sesión de 40 créditos y llegas a ese límite. ¿Qué respeta tu plan?',
      options: [
        'Terminar la sesión',
        'Añadir otros 40 automáticamente',
      ],
      explanation: 'Un límite de sesión es un punto de parada que elegiste antes de la acción.',
      retryExample: 'Tu presupuesto de práctica es de 25 créditos. Después de usar los 25, termina esa sesión y revísala más tarde en lugar de añadir otro buy-in.',
    },
  },

  'ups-and-downs': {
    headline: 'Espera subidas y bajadas',
    summary: 'Incluso una mano que va por delante puede perder cuando llega la siguiente carta. Un puñado de resultados dice poco sobre la calidad de tus decisiones.',
    workedExample: 'Metes todas las fichas antes del flop con dos ases y pierdes contra un par más pequeño. El par más pequeño puede ganar a veces aunque los ases empezaran por delante.',
    sections: [
      {
        heading: 'Los favoritos pierden a menudo',
        paragraphs: [
          'Las subidas y bajadas del póker a corto plazo se llaman varianza. Una moneda que cae cara el 55% de las veces es una buena apuesta, pero en diez lanzamientos podrías ver fácilmente más cruces que caras. El póker funciona igual.',
        ],
        bullets: [
          'Ases contra reyes antes del flop: los reyes todavía ganan alrededor del 18% de las veces, un poco menos de 1 vez de cada 5.',
          'Un proyecto de color en el flop: se completa para el river alrededor del 35% de las veces, así que tu par mayor pierde contra él alrededor de 1 vez de cada 3.',
          'Perder una mano, por sí solo, no dice nada sobre si tu decisión fue correcta.',
        ],
      },
      {
        heading: 'Incluso a lo largo de muchas manos',
        paragraphs: [
          'Los jugadores miden los resultados en ciegas grandes ganadas cada 100 manos. Esto es lo que le pasa a un jugador fuerte que gana en promedio 5 ciegas grandes cada 100 manos, con oscilaciones típicas.',
        ],
        bullets: [
          'Después de 10,000 manos (unas 330 horas de juego en vivo): espera ir ganando 500 ciegas grandes, pero los resultados suelen ir desde 1,068 ciegas grandes perdidas hasta 2,068 ganadas. Todavía va perdiendo alrededor del 26.6% de las veces.',
          'Después de 100,000 manos: la probabilidad de ir perdiendo baja a alrededor del 2.4%.',
        ],
        mathBox: {
          formula: 'Probabilidad de que un jugador ganador sólido todavía vaya perdiendo',
          inputs: 'Gana en promedio 5 ciegas grandes cada 100 manos, con oscilaciones típicas',
          result: 'Después de 10,000 manos: alrededor del 26.6%. Después de 100,000 manos: alrededor del 2.4%.',
        },
      },
      {
        heading: 'Por qué la suerte mantiene vivas las partidas',
        paragraphs: [
          'En el ajedrez, un principiante casi nunca le gana a un maestro, así que los principiantes rara vez siguen jugando contra maestros. En el póker, cualquiera puede ganar en una noche determinada. Esa suerte mantiene animadas las partidas, y es la razón por la que las buenas decisiones solo muestran su valor a largo plazo.',
        ],
        bullets: [
          'No cambies un plan sólido por una mala noche.',
          'Juzga tu juego revisando tus decisiones, como enseña la siguiente lección, no por el resultado de una sesión.',
        ],
      },
    ],
    keyTakeaways: [
      'Las manos fuertes pierden a menudo. Los ases pierden contra los reyes alrededor de 1 vez de cada 5.',
      'Incluso un jugador fuerte puede ir perdiendo después de 10,000 manos, alrededor del 26.6% de las veces en el ejemplo de esta lección.',
      'Los resultados a corto plazo tienen mucho ruido, así que juzga las decisiones y no las sesiones sueltas.',
    ],
    mythBuster: {
      myth: 'Si pierdo tres sesiones seguidas, mi estrategia debe estar rota.',
      truth: 'Los jugadores fuertes pierden tres sesiones seguidas con regularidad. Revisa tus decisiones antes de cambiar un plan sólido.',
    },
    beginnerTrap: 'Hacer cambios por enojo después de dos derrotas improbables (bad beats), como pagarlo todo o negarte a jugar proyectos fuertes a buen precio.',
    proTip: 'Piensa en tu póker como una sola sesión muy larga, interrumpida por las horas de sueño. El resultado de esta noche es una parte diminuta de ella.',
    quickCheck: {
      prompt: 'Tu par de ases pierde contra un par más pequeño después de meter las fichas antes del flop. ¿Qué muestra ese resultado?',
      options: [
        'Una mano que empieza por delante todavía puede perder.',
        'El par más pequeño empezó por delante.',
        'Debes retirarte con cada par de ases en el futuro.',
      ],
      feedback: 'Las cartas comunitarias pueden cambiar qué mano va por delante. Un solo resultado no te dice qué mano era más fuerte al principio.',
    },
    transferExample: {
      prompt: 'Fuiste all-in por delante y perdiste en el river. ¿Una mejor mano inicial puede perder un reparto concreto de las cartas?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'Una mano favorita todavía puede perder. La probabilidad describe muchos repartos posibles.',
      retryExample: 'Un par de reinas va por delante de un par de sietes antes del flop. Un siete en el river todavía puede darle la mano al par más bajo.',
    },
  },

  'review-the-decision': {
    headline: 'Revisa la decisión',
    summary: 'Anota lo que sabías cuando actuaste. Solo después mira el resultado, para que una carta afortunada o desafortunada no decida tu veredicto.',
    workedExample: 'Pagaste en el turn con buenas probabilidades, pero no ligaste en el river. Revisa el precio y las cartas que faltaban por salir en el momento en que pagaste.',
    sections: [
      {
        heading: 'Decisiones y resultados son cosas distintas',
        paragraphs: [
          'Cada mano tiene dos partes: la decisión que tomaste y el resultado que obtuviste. No siempre coinciden. Juzgar una decisión solo por su resultado se llama pensamiento orientado a resultados, y frena el aprendizaje.',
        ],
        bullets: [
          'Buena decisión, buen resultado: ases contra reyes, all-in antes del flop, y los ases aguantan. Disfrútalo y sigue adelante.',
          'Buena decisión, mal resultado: el mismo all-in, pero llega un rey en el river. Sin arrepentimiento. Volverías a tomar la misma decisión.',
          'Mala decisión, mal resultado: pagas una subida grande con una mano débil y pierdes. Anota el error y corrígelo.',
          'Mala decisión, buen resultado: pagas una apuesta enorme con un proyecto de 4 outs a un precio terrible y ligas en el river. Esta es la casilla más peligrosa, porque ganar hace que el error parezca correcto.',
        ],
      },
      {
        heading: 'Cómo calificar una mano',
        paragraphs: [
          'Tapa la carta del river y el resultado. Pregúntate solo por lo que sabías cuando actuaste:',
        ],
        bullets: [
          '¿Mi acción antes del flop encajaba con mi asiento y mis cartas?',
          '¿Leí la mesa y pensé en las manos que mi rival podía tener?',
          '¿Mi apuesta tenía un propósito, valor o farol, y mi pago pasó la prueba del precio de la Lección 3.4.3?',
          'Si las tres respuestas son sí, fue una buena decisión, trajera lo que trajera el river.',
        ],
      },
    ],
    keyTakeaways: [
      'Juzga una mano por la decisión que tomaste con la información que tenías, no por la última carta.',
      'Vigila las malas decisiones que por casualidad ganaron. Enseñan la lección equivocada.',
      'Tapa el resultado cuando revises, para que lo que sabes después no influya en tu veredicto.',
    ],
    mythBuster: {
      myth: 'Si me retiré con jotas ante el 4-bet de un jugador muy cerrado y salió una jota en el flop, retirarme fue un error.',
      truth: 'No podías conocer el flop. Contra un rango formado sobre todo por ases y reyes, retirarte fue lo correcto.',
    },
    beginnerTrap: 'Pedir ver las cartas que habrían salido después de que te retiraste, lo que se llama rabbit hunting, y luego culparte por cartas que no podías conocer.',
    proTip: 'Califica cada sesión según lo bien que seguiste tu plan, no por las fichas ganadas o perdidas.',
    quickCheck: {
      prompt: 'Pagas en el turn con un proyecto y luego no ligas en el river. ¿Qué debes usar para revisar el pago?',
      options: [
        'Solo la carta del river que viste',
        'El precio y las probabilidades que conocías en el turn',
        'Solo si ganaste la última mano',
      ],
      feedback: 'Juzga la decisión con la información disponible cuando la tomaste. El river todavía era desconocido.',
    },
    transferExample: {
      prompt: 'Ganaste después de pagar demasiado por un proyecto. ¿Ganar demuestra que el pago fue rentable?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'Usa tu probabilidad estimada y el precio en el momento del pago.',
      retryExample: 'Pagas 20 por un bote final de 50 con solo un 10% de probabilidad de ganar. Aunque salga la carta ganadora, el 40% necesario era más alto que tu estimación.',
    },
  },

  'know-when-to-pause': {
    headline: 'Sabe cuándo hacer una pausa',
    summary: 'Si la frustración, el cansancio o la euforia empiezan a cambiar tus decisiones, deja pasar una mano. Fija un límite de tiempo y de gasto antes de empezar.',
    workedExample: 'Notas que quieres subir en la siguiente mano solo para recuperar el último bote. Usa el botón para ausentarte de la mesa y toma un descanso antes de otra decisión.',
    sections: [
      {
        heading: 'Cuatro tipos de tilt',
        paragraphs: [
          'Tilt significa dejar que la emoción, y no el juicio, tome tus decisiones de póker. No solo viene del enojo. Vigila cuatro tipos comunes:',
        ],
        bullets: [
          'Tilt por bad beat: pierdes un bote grande por una carta de suerte y sientes que te deben esas fichas. Esto lleva a faroles por enojo y pagos sueltos.',
          'Tilt por error: cometes un error y lo sigues repasando en tu cabeza, y luego cometes más errores en las manos siguientes.',
          'Tilt por merecimiento: sientes que mereces ganar porque estudiaste más que los otros jugadores, y te frustras cuando ellos ganan de todos modos.',
          'Tilt del ganador: después de una gran ganancia te sientes imbatible, empiezas a jugar manos débiles y devuelves lo ganado. Las fichas que ganaste hace una hora son tan reales como las que tenías al empezar.',
        ],
      },
      {
        heading: 'Tus barreras de protección',
        paragraphs: [
          'No puedes apagar las emociones, pero puedes prepararte para ellas:',
        ],
        bullets: [
          'Stop-loss (límite de pérdidas): decide antes de sentarte cuánto estás dispuesto a perder en la sesión, por ejemplo dos o tres buy-ins. Cuando llegues a esa cantidad, para. Sin excepciones.',
          'Reinicio: después de una mano dolorosa o de un error, deja pasar una mano o aléjate unos minutos. Respira despacio y recuérdate que las buenas decisiones dan fruto con el tiempo.',
          'Señales de alerta: actuar más rápido de lo normal, murmurar contra los rivales, sentirte acalorado o tenso, o querer de repente jugar una mano débil. Cualquiera de ellas es una señal para hacer una pausa.',
        ],
      },
      {
        heading: 'Cuando jugar deja de ser divertido',
        paragraphs: [
          'El póker con dinero real es una apuesta. Juega solo con dinero que puedas permitirte perder, y nunca con dinero destinado a la renta, las cuentas, la comida o los ahorros. Un límite solo funciona si lo fijas antes de sentarte y lo respetas cuando vas perdiendo. Además, las apuestas con dinero real son solo para adultos: la mayoría de las salas de póker y casinos de Estados Unidos exigen que los jugadores tengan 21 años, y algunos permiten 18, así que revisa la ley local. Smarter.Poker en sí usa solo créditos de juego.',
          'Algunas señales de que el juego se ha convertido en un problema: perseguir pérdidas, ocultar cuánto juegas o gastas, pedir prestado para jugar o sentir que no puedes parar. Si alguna te resulta familiar, o te preocupa alguien cercano, habla con alguien. En Estados Unidos, la Línea Nacional de Ayuda para el Juego Problemático (National Problem Gambling Helpline) es gratuita y está abierta las 24 horas: llama al 1-800-GAMBLER, envía un mensaje de texto al 800GAM o chatea en ncpgambling.org/chat. Fuera de Estados Unidos, busca la línea de ayuda para el juego problemático de tu país.',
        ],
        bullets: [
          'Fija un límite de dinero y un límite de tiempo antes de cada sesión, y para cuando llegues a cualquiera de los dos.',
          'La mayoría de las salas de póker y de los reguladores de juego ofrecen la autoexclusión. Puedes pedir que se te prohíba jugar durante el periodo que elijas.',
          'Tomarte un descanso largo, o decidir que jugar con dinero real no es para ti, siempre es una buena decisión.',
        ],
      },
    ],
    keyTakeaways: [
      'Conoce los cuatro tipos de tilt: por bad beat, por error, por merecimiento y del ganador.',
      'No existe el “dinero de la casa”. Las fichas que ganaste son tan reales como las fichas con las que empezaste.',
      'Fija un stop-loss y un límite de tiempo antes de cada sesión y respétalos.',
      'Juega solo con dinero que puedas permitirte perder. Si jugar deja de ser divertido o se vuelve difícil de controlar, hay ayuda gratuita en el 1-800-GAMBLER.',
    ],
    mythBuster: {
      myth: 'Debes quedarte en la mesa hasta recuperar tus pérdidas para terminar la noche sin perder.',
      truth: 'Jugar cansado y molesto para quedar a mano es como las pérdidas pequeñas se vuelven grandes. Irte al llegar a tu límite con tu disciplina intacta es un éxito.',
    },
    beginnerTrap: 'Tilt del ganador: soltarte después de una buena primera hora porque “estoy jugando con ganancias”, y luego devolverlo todo.',
    proTip: 'Usa los ejercicios de juego mental de Smarter.Poker para practicar cómo detectar el tilt antes de que te cueste una mano.',
    quickCheck: {
      prompt: 'Quieres subir en la siguiente mano solo para recuperar el bote que perdiste. ¿Qué puede ayudarte ahora mismo?',
      options: [
        'Subir antes de mirar tus cartas.',
        'Ausentarte y tomar un descanso.',
        'Aumentar tu límite de gasto.',
      ],
      feedback: 'Las ganas de perseguir una pérdida son una señal para hacer una pausa. Un descanso te da tiempo de volver a tus decisiones habituales.',
    },
    transferExample: {
      prompt: 'Te sientes apurado y enojado después de una pérdida. ¿Qué te da tiempo para tomar una decisión pensada?',
      options: [
        'Aumentar de inmediato la siguiente apuesta',
        'Dejar pasar una mano',
      ],
      explanation: 'Un descanso breve interrumpe las ganas de perseguir el bote anterior.',
      retryExample: 'Después de dos pagos apresurados, deja pasar la siguiente mano. Vuelve cuando puedas decir el precio y tus opciones antes de actuar.',
    },
  },

  'prepare-and-reflect': {
    headline: 'Prepárate y reflexiona',
    summary: 'Antes de jugar, elige una habilidad para practicar. Después de la sesión, anota una mano que te gustaría entender mejor.',
    workedExample: 'Antes de sentarte, elige un objetivo, como revisar cuánto hay que pagar. Después, busca una mano en la que ese hábito marcó la diferencia.',
    sections: [
      {
        heading: 'Un calentamiento de cinco minutos',
        paragraphs: [
          'Dedica cinco minutos tranquilos antes de cada sesión:',
        ],
        bullets: [
          'Revísate: ¿estás descansado, alimentado y tranquilo? Si estás agotado, enojado o distraído, sáltate la sesión o haz ejercicios de práctica.',
          'Elige un enfoque: escoge un hábito para hoy, como “retirarme con manos débiles desde asientos tempranos” o “contar el bote antes de cada pago”. Un objetivo claro es más fácil de practicar que varios difusos.',
          'Calienta: prueba unas cuantas situaciones rápidas en el entrenamiento de Smarter.Poker, como manos iniciales o probabilidades del bote.',
          'Fija tus límites: elige una hora de parada y el stop-loss de la Lección 5.3.4 antes de la primera mano.',
        ],
      },
      {
        heading: 'Durante y después de la sesión',
        paragraphs: [
          'Más o menos cada 30 minutos, pregúntate: “¿Sigo pensando cada decisión, o estoy jugando en piloto automático?”.',
          'Cuando termines, dedica diez minutos a revisar antes de mirar el resultado en fichas:',
        ],
        bullets: [
          'Elige dos o tres manos en las que dudaste. Aprenderás a registrarlas en la Lección 5.4.2.',
          'Escribe en tus notas de sesión una cosa que hiciste bien y una cosa que mejorar la próxima vez.',
          'Luego deja el póker a un lado para volver con la mente fresca.',
        ],
      },
    ],
    keyTakeaways: [
      'Antes de jugar: revisa cómo te sientes, elige un enfoque y fija tus límites.',
      'Durante el juego: comprueba cada 30 minutos que sigues pensando y no estás en piloto automático.',
      'Después del juego: revisa dos o tres manos y anota una fortaleza y una cosa que trabajar.',
    ],
    mythBuster: {
      myth: 'Mejorar en el póker requiere horas de estudio todas las noches.',
      truth: 'Un calentamiento corto y una revisión honesta de unas pocas manos después de cada sesión suman rápido.',
    },
    beginnerTrap: 'Jugar una sesión muy larga estando cansado y distraído, y devolver lo que ganaste en la última hora.',
    proTip: 'Mantén tu práctica diaria pequeña y constante. Cinco minutos de entrenamiento concentrado casi todos los días valen más que una sesión larga al mes.',
    quickCheck: {
      prompt: 'Tu objetivo de práctica era revisar cuánto hay que pagar. ¿Qué nota es útil después de la sesión?',
      options: [
        'Una mano, el precio que enfrentaste y cómo decidiste',
        'Solo tu número final de fichas',
        'Solo el bote más grande que ganó otro jugador',
      ],
      feedback: 'Una mano concreta muestra cómo usaste la habilidad y qué vigilar la próxima vez.',
    },
    transferExample: {
      prompt: '¿Qué nota te ayuda a practicar en la próxima sesión: “no vi el precio dos veces” o “perdí 20 fichas”?',
      options: [
        'No vi el precio dos veces',
        'Perdí 20 fichas',
      ],
      explanation: 'La primera nota identifica una acción repetible que puedes mejorar.',
      retryExample: 'Después de una sesión, escribe “En el turn olvidé contar mis ocho outs. Mañana los contaré antes de decidir”. Te da un ejercicio concreto.',
    },
  },

  // Course 5.4
  'hand-checklist': {
    headline: 'Usa una lista de control para cada mano',
    summary: 'Antes de actuar, revisa tu asiento, el precio, el bote y las manos que podrían ganarte. Repite la revisión cada vez que llegue una nueva carta comunitaria.',
    workedExample: 'En el flop, di en voz alta tu posición, tu mano y el precio. En el turn, repite la revisión con la nueva carta antes de actuar.',
    sections: [
      {
        heading: 'Antes del flop',
        paragraphs: [
          'Esta lista de control reúne el curso en unas pocas preguntas que puedes hacerte en cada mano. No necesitas jugadas sofisticadas para que te vaya bien contra jugadores principiantes y de límites bajos. Evitar los errores grandes es la mayor parte del trabajo.',
        ],
        bullets: [
          '¿Dónde estoy sentado? Los asientos tempranos necesitan manos más fuertes. Los asientos tardíos pueden jugar más (Curso 3.2).',
          '¿Qué pasó antes de mí? Las retiradas, los limps o una subida cambian lo que necesitas (Curso 3.3).',
          '¿Mi mano es lo bastante buena para este asiento y esta acción? Si todos se retiraron hasta ti, sube o retírate en lugar de limpear. Evita las manos débiles que quedan dominadas con facilidad, como rey-ocho ante una subida.',
          '¿Qué tan profundos son los stacks? Cuenta tu stack y el de tu rival en ciegas grandes.',
        ],
      },
      {
        heading: 'En cada carta nueva',
        paragraphs: [
          'Vuelve a hacerte estas preguntas en el flop, el turn y el river:',
        ],
        bullets: [
          '¿Qué tengo ahora y qué podría ganarme? Lee la mesa buscando pares, escaleras y colores (Curso 4.1).',
          '¿Cuánto cuesta? Compara el pago con el bote. Números de referencia: una apuesta de un tercio del bote te obliga a ganar el 20% de las veces, la mitad del bote el 25%, dos tercios del bote el 28.6% y una apuesta del tamaño del bote el 33.3%.',
          '¿Contra quién estoy jugando? Ajústate a los calling stations, los nits y los maniacos (Curso 5.1).',
          '¿Por qué apostaría? Nombra una mano peor que pague (valor) o una mano mejor que se retire (farol). Si no puedes nombrar ninguna, pasa (Curso 4.2).',
        ],
      },
      {
        heading: 'Tres hábitos que más ganan',
        paragraphs: [
          'La mayor parte de tus resultados a largo plazo viene de tres hábitos sencillos.',
        ],
        bullets: [
          'Empieza con buenas manos: unas manos iniciales más cerradas te mantienen lejos de los problemas.',
          'Apuesta tus manos fuertes: deja que las manos más débiles te paguen, sobre todo los calling stations.',
          'Respeta las subidas grandes: cuando un jugador tranquilo sube fuerte de repente, un solo par a menudo va perdiendo (Lección 4.3.5).',
        ],
      },
    ],
    keyTakeaways: [
      'Antes del flop, revisa tu asiento, la acción anterior a ti, tu mano y los stacks.',
      'En cada carta nueva, revisa tu mano, lo que podría ganarte, el precio, a tu rival y el propósito de cualquier apuesta.',
      'Empieza con buenas manos, apuesta las fuertes y respeta las subidas grandes.',
    ],
    mythBuster: {
      myth: 'El póker simple y sólido es demasiado predecible para ganar.',
      truth: 'En las mesas de principiantes y de límites bajos, los rivales cometen muchos errores básicos. El juego sólido más pequeños ajustes a cada jugador basta para que te vaya bien con el tiempo.',
    },
    beginnerTrap: 'Abandonar los fundamentos sólidos para copiar faroles locos de partidas televisadas de límites altos.',
    proTip: 'Guarda esta lista de control en tu Pocket Cheat Sheet y léela durante tu calentamiento hasta que las preguntas te salgan solas.',
    quickCheck: {
      prompt: 'Aparece una nueva carta en el turn. ¿Qué parte de tu lista de control del flop debes volver a revisar?',
      options: [
        'Qué manos hace posibles la nueva mesa',
        'Solo quién ganó el bote anterior',
        'Solo el número de tu asiento original',
      ],
      feedback: 'El turn puede completar un proyecto o darle a alguien un par mejor. Lee la nueva mesa antes de actuar.',
    },
    transferExample: {
      prompt: 'El turn empareja la mesa. ¿Qué posibilidad debes reconsiderar?',
      options: [
        'Una sexta carta comunitaria',
        'Un full house',
      ],
      explanation: 'Una mesa emparejada puede darle a un jugador un full house. Actualiza tu mano y las posibilidades de tu rival.',
      retryExample: 'El river cambia Q-8-5-2 a Q-8-5-2-8. Un jugador con Q-8 ahora puede tener un full house, así que reconsidera una mano de un par que antes era fuerte.',
    },
  },

  'record-a-hand': {
    headline: 'Registra una mano',
    summary: 'Anota las posiciones, el tamaño de los stacks, las cartas y las acciones en orden. Incluye la cantidad de cada apuesta para poder reconstruir tu decisión más tarde.',
    workedExample: 'Registra “el botón sube a 6, la ciega grande paga”. Así conservas quién actuó y la cantidad. “Tuve un bote grande” deja muy poco que revisar.',
    sections: [
      {
        heading: 'Registra la acción en orden',
        paragraphs: [
          'Una buena nota de una mano tarda unos 15 segundos en escribirse entre manos. Aquí tienes un ejemplo completo.',
          'Las ciegas son de 1 y 3. Tú y la ciega grande empiezan con 300 fichas cada uno. Subes a 12 desde el cutoff con el as de corazones y la reina de diamantes. La ciega grande paga y todos los demás se retiran.',
          'El bote es de 25 fichas, contando la ciega pequeña que se retiró. El flop es reina de picas, nueve de picas y cuatro de diamantes. La ciega grande pasa. Apuestas 18 y la ciega grande paga. El bote ahora es de 61.',
        ],
      },
      {
        heading: 'Detén la nota en tu decisión',
        paragraphs: [
          'El turn es el dos de tréboles. La ciega grande pasa, apuestas 45 y la ciega grande sube a 135. Pagar te cuesta 90 más. Tu nota ya contiene suficiente información para volver a jugar esa decisión.',
        ],
        bullets: [
          'Incluye los límites, ambos stacks, los asientos, tus cartas, la mesa y la cantidad de cada apuesta.',
          'Escribe una subida por su total, como “sube a 135”.',
          'Añade una nota breve sobre el rival, como “tranquilo, rara vez sube”.',
          'Pon el resultado al final para que primero consideres lo que sabías cuando actuaste.',
          'Guarda las notas en Session Notes, o sube historiales completos al Hand History Analyzer para una revisión más a fondo.',
        ],
      },
    ],
    keyTakeaways: [
      'Registra los límites, los stacks iniciales, los asientos, las cartas y las acciones en orden.',
      'Incluye cuánto costaba continuar cuando te llegó la decisión.',
      'Anota las manos en las que dudaste, no solo los botes más grandes.',
    ],
    mythBuster: {
      myth: 'El ganador y el tamaño del bote final cuentan toda la historia.',
      truth: 'Los tamaños de las apuestas y de los stacks en ese momento te dicen qué opciones tenía cada jugador.',
    },
    beginnerTrap: 'Escribir “subida grande” sin una cantidad hace difícil calcular el precio después.',
    proTip: 'Si no recuerdas un detalle, márcalo como estimación en tu nota.',
    actionLinks: [
      { label: 'Abrir El Hand History Analyzer' },
      { label: 'Guardar La Mano En Session Notes' },
    ],
    quickCheck: {
      prompt: '¿Qué nota te ayudaría a volver a jugar una decisión más tarde?',
      options: [
        'Fue un bote grande.',
        'Jugué una buena mano.',
        'El botón subió a 6 y la ciega grande pagó, con 60 fichas detrás cada uno.',
      ],
      feedback: 'Las posiciones, los tamaños de las apuestas y los stacks restantes ayudan a reconstruir lo que cada jugador podía hacer después.',
    },
    transferExample: {
      prompt: '¿Qué nota conserva las cartas, la acción y el precio necesarios para revisar un pago en el river?',
      options: [
        'Mesa, posiciones, cartas, bote y tamaño de la apuesta',
        'Solo el tamaño del bote que perdiste',
      ],
      explanation: 'Registra lo que sabías al enfrentar la apuesta. Añade después las cartas mostradas para que el resultado no reemplace la decisión.',
      retryExample: 'La mesa en el river es K♣ 9♥ 6♦ 3♣ 2♠. Tienes K♦ Q♠ en la ciega grande. Pasas con un bote de 40, el botón apuesta 10 y pagas 10. El bote final es de 60.',
    },
  },

  'five-common-decisions': {
    headline: 'Practica cinco decisiones comunes',
    summary: 'Resuelve cinco manos y elige una acción antes de leer la explicación. En cada una, nombra el precio o la mano más débil que podría pagarte.',
    workedExample: 'Primero identifica la mano más fuerte que puedes formar con las cartas que se muestran. Luego compara el precio para continuar antes de elegir una acción de práctica.',
    sections: [
      {
        heading: 'Mano 1: un proyecto y un precio',
        paragraphs: [
          'Tienes A♥ 5♥ en K♥ 9♦ 4♥ 2♣. El bote era de 30 ciegas grandes y tu rival apuesta 10. Pagar 10 dejaría el bote en 50, así que necesitas ganar el 20% de las veces para quedar en equilibrio si no hay más apuestas.',
          'Nueve corazones que no has visto forman color y tres treses que no son de corazones forman escalera. Alrededor del 26% supera el precio del 20%, así que paga, aunque algunas de estas cartas todavía podrían perder contra una mano más fuerte.',
        ],
        mathBox: {
          formula: 'Mano 1: cuenta las cartas que completan un color o una escalera',
          inputs: 'Se ven cuatro corazones. Cuenta los nueve corazones restantes y solo los tres treses que no son de corazones, ya que el tres de corazones ya está contado.',
          result: '12 de las 46 cartas no vistas completan un color o una escalera, alrededor del 26.1%. La probabilidad de completar un proyecto y la probabilidad de ganar el bote pueden ser distintas.',
        },
      },
      {
        heading: 'Mano 2: una apuesta pequeña en un flop seco',
        paragraphs: [
          'Subes con A♠ J♦ desde el hijack a 2.5 ciegas grandes y la ciega grande paga. El bote es de 5.5. El flop es K♦ 7♣ 2♠: sin proyecto de color y con pocos proyectos de escalera.',
          'No ligaste, pero la ciega grande a menudo tampoco. Una apuesta pequeña de alrededor de un tercio del bote (1.8) solo necesita que se retire el 25% de las veces para quedar en equilibrio, y muchas de sus manos se retirarán.',
        ],
      },
      {
        heading: 'Mano 3: trío en una mesa con mucho movimiento',
        paragraphs: [
          'Pagas una subida en el botón con 8♥ 8♣. El flop es J♠ 9♠ 8♦, y tienes trío de ochos. El que subió apuesta 4 en un bote de 6.5.',
          'Sube. El par mayor, un par de nueves, los proyectos de escalera y los proyectos de picas pueden pagar, y la siguiente carta podría completar un proyecto. Hacer crecer el bote ahora hace que esas manos te paguen. Algunas manos, como reina-diez, ya te ganan, así que observa cómo responde el rival.',
        ],
      },
      {
        heading: 'Manos 4 y 5: mantén el bote pequeño y luego apuesta en el river',
        paragraphs: [
          'Mano 4: abres con Q♠ T♠ en el botón y la ciega grande paga. El flop es Q♦ 8♣ 3♠. Apuestas pequeño y te pagan. El turn es el 4♥ y la ciega grande pasa. Pasar detrás mantiene el bote manejable con par mayor y kicker mediano, como enseñó la Lección 4.3.4.',
          'Mano 5: el river es el 2♦ y la ciega grande vuelve a pasar. As-cinco y seis-cinco ahora forman escalera, pero las reinas más débiles, los ochos y los pares pequeños todavía pueden pagar. Una apuesta por valor mediana de alrededor de la mitad del bote es razonable. Si este jugador pasivo sube de repente, retírate.',
        ],
      },
    ],
    keyTakeaways: [
      'Mano 1: cuenta solo las cartas no vistas que te ayudan y luego compara esa probabilidad con el precio.',
      'Mano 2: en un flop seco, quien subió antes del flop a menudo puede ganar con una apuesta pequeña.',
      'Manos 3 a 5: haz crecer el bote con manos fuertes en mesas con mucho movimiento, mantenlo pequeño con manos medianas y busca una apuesta por valor en el river cuando manos peores puedan pagar.',
    ],
    mythBuster: {
      myth: 'Cada mano de póker necesita su propia respuesta memorizada.',
      truth: 'Estas cinco manos usaron las mismas pocas ideas: el precio de un pago, la textura de la mesa, apostar por valor y mantener el bote pequeño con manos medianas.',
    },
    beginnerTrap: 'Solo pagar en el flop con trío de ochos en J♠ 9♠ 8♦ y dejar que llegue gratis una pica o un diez.',
    proTip: 'En cada mano, di tu respuesta en voz alta antes de leer la explicación. Luego compara tu razonamiento con el que se da.',
    quickCheck: {
      prompt: 'Tienes dos ochos en jota-nueve-ocho con dos picas. ¿Por qué podrías subir una apuesta en el flop?',
      options: [
        'Subir evita que salga una pica en el turn.',
        'Un par más débil o un proyecto puede pagar mientras tienes trío de ochos.',
        'Pagar convertiría tu set en un par.',
      ],
      feedback: 'Una subida puede sacar valor ahora. Algunas manos, incluida reina-diez, ya le ganan a tu set, así que considera qué manos seguirán.',
    },
    transferExample: {
      prompt: 'Ligas un set en el flop en 10♥ 9♥ 4♣. ¿Una subida puede sacar valor y a la vez cobrarle a un proyecto?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'Una mano hecha más débil o un proyecto pueden pagar y sumar fichas al bote.',
      retryExample: 'Con 6♠ 6♥ en 6♦ J♣ 9♣, una subida puede recibir el pago de una jota y hacer que un proyecto de dos tréboles pague por continuar.',
    },
  },

  'five-new-situations': {
    headline: 'Practica cinco situaciones nuevas',
    summary: 'Compara cómo cambia tu decisión contra distintos rivales y tamaños de stack. Retirarte también es una decisión que puedes explicar.',
    workedExample: 'En una mano de práctica apuesta un jugador que paga a menudo, y en otra sube un jugador selectivo. Explica qué información nueva te da cada acción.',
    sections: [
      {
        heading: 'Manos 6 a 8: lee a los jugadores',
        paragraphs: [
          'Estas manos usan juntas la Fase 4 y el Curso 5.1.',
        ],
        bullets: [
          'Mano 6: subes con A♣ K♠ desde un asiento temprano y tres jugadores pagan. El flop es T♦ 8♥ 6♦ y todos pasan hasta ti. Pasa. Con tres rivales en una mesa conectada, probablemente alguien tiene un par o un proyecto fuerte, y un farol necesita que los tres se retiren.',
          'Mano 7: contra un calling station, tienes A♦ J♣ en A♠ 9♣ 4♦ 6♥ 2♠. Pagó tus apuestas en el flop y el turn y pasa en el river. Apuesta fuerte por valor. Los ases más débiles y los nueves pagarán a menudo.',
          'Mano 8: tienes K♠ K♥ en Q♦ 8♣ 5♠ 3♥ con stacks profundos. Un jugador cerrado y pasivo pagó tu apuesta en el flop y luego hace check-raise a tu apuesta en el turn. Retirarte suele ser lo correcto. Este jugador rara vez sube sin doble par o trío.',
        ],
      },
      {
        heading: 'Manos 9 y 10: situaciones de torneo',
        paragraphs: [
          'Estas dos manos usan el Curso 5.2.',
        ],
        bullets: [
          'Mano 9: en un torneo con ante de ciega grande, todos se retiran hasta ti en el botón con K♥ 8♥ y 10 ciegas grandes. Haz shove. Ganar las 2.5 ciegas grandes del centro hace crecer tu stack un 25%, y si te pagan todavía ves las cinco cartas.',
          'Mano 10: quedan cuatro jugadores y cobran tres. Tienes 3,000 fichas en la ciega grande, otro jugador tiene 2,000, un stack corto tiene 500, y el chip leader, con 4,500 fichas, hace shove desde el botón. Tienes A♦ J♠. Retírate. As-jota sería un buen pago en una simple pelea de fichas, pero aquí necesitas ganar alrededor del 75.8% de las veces, y el stack corto podría ser eliminado primero.',
        ],
      },
    ],
    keyTakeaways: [
      'Manos 6 y 7: ríndete sin nada contra varios rivales, y apuesta fuerte por valor contra un calling station.',
      'Mano 8: una subida repentina de un jugador cerrado y pasivo puede significar que un solo par, incluso reyes, va perdiendo.',
      'Manos 9 y 10: haz shove con stacks cortos desde asientos tardíos, y retírate en los pagos ajustados de la burbuja cuando necesiten alrededor del 75.8%.',
    ],
    mythBuster: {
      myth: 'Ganar en el póker se trata sobre todo de grandes faroles y lecturas asombrosas.',
      truth: 'Vuelve a mirar estas manos: la mayor parte de la ganancia vino de hábitos constantes, como rendirte sin nada, apostar por valor contra quienes pagan, retirarte ante las subidas de jugadores tranquilos y respetar la burbuja.',
    },
    beginnerTrap: 'Pagar con as-jota en la Mano 10 porque parece demasiado fuerte para retirarse, y terminar cuarto sin nada mientras el stack de 500 fichas llega a los premios.',
    proTip: 'Practica situaciones parecidas en el Felt Lab y luego pasa a la lección de graduación y al examen final.',
    quickCheck: {
      prompt: 'Tienes as-rey en diez-ocho-seis contra tres rivales. ¿Qué hace menos probable que un farol gane de inmediato?',
      options: [
        'As-rey no puede apostar legalmente sin un par.',
        'Pasar entrega el bote automáticamente.',
        'Los tres rivales tienen que retirarse.',
      ],
      feedback: 'Varios jugadores pueden tener pares o proyectos en esta mesa. Pasar conserva tus cartas cuando nadie ha apostado.',
    },
    transferExample: {
      prompt: 'Le haces un farol a cuatro rivales. Tres se retiran. ¿Ya ganaste el bote?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'Todavía necesitas que el último rival se retire o ganarle a esa mano más adelante.',
      retryExample: 'Apuestas contra tres rivales. Los tres se retiran. Ganas de inmediato. Si uno hubiera pagado, la mano seguiría.',
    },
  },

  'first-real-session': {
    headline: 'Juega tu primera sesión real',
    summary: 'Lleva todo el curso a una partida real. Planea tu presupuesto, tus límites y tu enfoque antes de sentarte, repasa tu lista de control en cada mano, para al llegar a tus límites y revisa después unas cuantas decisiones.',
    workedExample: 'Antes de una partida de efectivo de 1/2, apartas dinero que puedes permitirte perder, decides parar después de dos horas o tras perder un buy-in, y eliges un enfoque: retirarte con manos débiles desde asientos tempranos. Juegas, paras a tiempo y anotas dos manos para revisar.',
    sections: [
      {
        heading: 'Todo el curso en una sesión',
        paragraphs: [
          'Hace treinta días empezaste aprendiendo a leer una carta. Hoy puedes sentarte en una mesa real y jugar una sesión completa con un plan. Cada fase te dio una parte de ese plan:',
        ],
        bullets: [
          'Fase 1: las cartas, el valor de las manos, las ciegas, el reparto, las cinco acciones, las fichas en ciegas grandes y dónde te sientas.',
          'Fase 2: el lenguaje de la mesa, cómo actuar con claridad en una partida en vivo, los buenos modales y qué esperar en tu primera visita.',
          'Fase 3: qué manos iniciales jugar desde cada asiento, qué hacer cuando alguien sube y cómo calcular el precio de un pago.',
          'Fase 4: leer el flop, el turn y el river, apostar con un propósito y saber cuándo frenar o retirarte.',
          'Fase 5: leer a los rivales, los stacks de torneo, los presupuestos, el tilt y la revisión de tus manos.',
        ],
      },
      {
        heading: 'Antes de sentarte',
        paragraphs: [
          'Haz tu plan en casa, cuando todavía no hay nada en juego.',
        ],
        bullets: [
          'Presupuesto: usa el presupuesto de la Lección 5.3.1. Para una partida con dinero real, debe ser dinero que puedas permitirte perder, nunca dinero destinado a la renta, las cuentas, la comida o los ahorros.',
          'Juego y límites: elige la partida más pequeña que tengas disponible, en la que un buy-in sea una parte pequeña de ese presupuesto. Una partida de efectivo te permite irte entre manos. Un torneo necesita varias horas libres.',
          'Límites: escribe una hora de parada y un stop-loss, como uno o dos buy-ins.',
          'Un enfoque: elige una habilidad para la sesión, como retirarte con manos débiles desde asientos tempranos.',
          'Preparación: el póker con dinero real es solo para adultos. La mayoría de las salas de póker y casinos de Estados Unidos exigen que los jugadores tengan 21 años, y algunos permiten 18, así que revisa la ley local y lleva una identificación con foto. Todo lo que practicaste en Smarter.Poker usó créditos de juego, nunca dinero real. Si estás cansado, alterado o con prisa, espera a otro día.',
        ],
      },
      {
        heading: 'En la mesa',
        paragraphs: [
          'Elige una mesa cómoda y observa una mano antes de sentarte (Lección 5.1.5). Luego sigue la misma rutina en cada mano:',
        ],
        bullets: [
          'Repasa la lista de control de la Lección 5.4.1 antes de cada acción.',
          'Juega cerrado desde los asientos tempranos y abre más manos cerca del botón, donde actúas último después del flop.',
          'Apuesta por valor tus buenas manos contra los calling stations, y no les hagas faroles.',
          'Ante una agresión grande e inesperada sin una mano fuerte, retírate. La subida repentina de un jugador tranquilo suele indicar fuerza.',
          'Lleva la cuenta del bote para saber siempre el precio antes de pagar.',
          'Anuncia tu acción con claridad, mueve tus fichas en un solo movimiento y pregúntale al crupier siempre que dudes de una regla o de la cantidad (Fase 2).',
        ],
      },
      {
        heading: 'Cuándo parar',
        paragraphs: [
          'Para cuando llegues a tu hora de parada o a tu stop-loss, pase lo que pase. Para antes si notas tilt: perseguir un bote perdido, actuar rápido, sentir enojo o sentirte imbatible después de una gran ganancia (Lección 5.3.4).',
          'Puedes jugar bien y aun así perder una sesión. La varianza es real, y una sesión no dice casi nada sobre tu habilidad (Lección 5.3.2). Si jugar deja de ser divertido o se vuelve difícil de controlar, toma un descanso. La Lección 5.3.4 menciona ayuda gratuita y confidencial.',
        ],
      },
      {
        heading: 'Después de la sesión',
        paragraphs: [
          'Dedica diez minutos antes de pensar en el resultado final:',
        ],
        bullets: [
          'Registra dos o tres manos en las que dudaste, con el formato de la Lección 5.4.2.',
          'Califica cada una por la decisión que tomaste con lo que sabías, no por el resultado (Lección 5.3.3).',
          'Escribe una cosa que hiciste bien, una cosa que mejorar y tu enfoque para la próxima vez.',
        ],
      },
      {
        heading: 'Sigue creciendo',
        paragraphs: [
          'Graduarte es el inicio de tu camino en el póker, no el final. Los jugadores siguen mejorando de la misma manera en que aprendiste aquí: un poco de práctica, una revisión honesta y un enfoque a la vez.',
        ],
        bullets: [
          'Sigue practicando en los juegos de entrenamiento de Smarter.Poker y en las mesas de Club Arena con créditos de juego.',
          'Revisa tus manos en Session Notes y en el Hand History Analyzer.',
          'Vuelve a la Pocket Cheat Sheet y relee cualquier lección que corresponda a un error que sigues cometiendo.',
          'Sube de límite solo cuando tu presupuesto lo permita con holgura, y baja sin dudarlo cuando no sea así.',
        ],
      },
    ],
    keyTakeaways: [
      'Planea antes de jugar: un presupuesto que puedas permitirte perder, límites bajos, una hora de parada, un stop-loss y un enfoque.',
      'En la mesa, repasa tu lista de control en cada mano, juega cerrado desde los asientos tempranos, apuesta por valor contra quienes pagan y respeta las subidas grandes.',
      'Para al llegar a tus límites o a la primera señal de tilt, y luego revisa unas cuantas manos por sus decisiones, no por sus resultados.',
      'Nadie gana todas las sesiones, y ningún curso puede prometer ganancias. Sigue practicando, revisando y aprendiendo.',
    ],
    mythBuster: {
      myth: 'Después de terminar un curso, debería ganar mi primera sesión real.',
      truth: 'Incluso las buenas decisiones pierden sesiones por la varianza. Juzga tu primera sesión por lo bien que seguiste tu plan, no por el dinero.',
    },
    beginnerTrap: 'Sentarte sin un stop-loss y decidir cuándo irte solo cuando ya vas perdiendo. Toma esa decisión en casa, antes de la primera mano.',
    proTip: 'Escribe tu plan en una tarjeta pequeña o en las notas de tu teléfono antes de salir de casa: presupuesto, hora de parada, stop-loss y el enfoque de hoy. Vuelve a leerlo una vez cuando te sientes.',
    quickCheck: {
      prompt: 'Durante tu primera sesión real, llegas al stop-loss que fijaste antes de sentarte, y te sientes seguro de que la próxima hora lo recuperará. ¿Qué dice tu plan?',
      options: [
        'Termina la sesión y revisa unas cuantas manos más tarde.',
        'Quédate hasta quedar a mano otra vez.',
        'Pasa a una partida más grande para recuperar más rápido.',
      ],
      feedback: 'Fijaste el límite antes de la sesión para que una mala racha no decidiera por ti. Para y revisa tus decisiones más tarde.',
    },
    transferExample: {
      prompt: 'Antes de tu primera sesión con dinero real, ¿qué plan sigue el curso: “llevar solo dinero que puedo permitirme perder y fijar una hora de parada” o “llevar dinero extra por si necesito recuperar pérdidas”?',
      options: [
        'Llevar solo dinero que puedo permitirme perder y fijar una hora de parada',
        'Llevar dinero extra por si necesito recuperar pérdidas',
      ],
      explanation: 'Decide tu presupuesto y tus límites en casa, antes de que los resultados puedan presionarte. El dinero extra que llevas para perseguir pérdidas convierte una mala noche en una peor.',
      retryExample: 'Planeas una sesión de dos horas con un buy-in que puedes permitirte perder. A los noventa minutos has perdido ese buy-in. Tu plan dice que pares ahora y revises dos manos más tarde, no que vuelvas a comprar fichas.',
    },
  },
});
