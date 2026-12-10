/**
 * POKER ACADEMY, SPANISH GRADED QUESTIONS: PHASE 4
 * ===========================================================================
 * Neutral Latin American Spanish ("tú") translation of every graded question
 * whose review lesson is in Phase 4: the four course quizzes (course-4-1 to
 * course-4-4, 40 questions), the Phase 4 exam (20 questions) and the
 * capstone questions whose reviewTopic is a Phase 4 topic (5 questions).
 *
 * Keyed by question id from src/content/academy/questionBank.server.js. Only
 * strings are translated: prompt, the four option labels (a to d, same ids,
 * same meaning, so the correct option never moves), explanation, and the
 * visual caption where the English question has one. Card codes such as
 * 'Kd' or 'Ts', hand shorthand such as 'K-8-3' or 'AK', and every number are
 * copied exactly. Correct answers stay server-side in the English bank.
 *
 * Parity is pinned by __tests__/academy-es-phase4.test.mjs.
 * ===========================================================================
 */

export const QUESTIONS_ES_PHASE_4 = Object.freeze({
  // Course 4.1 quiz
  'c41-q1': {
    prompt: 'Tienes Kd Jc en un flop de Kc 8s 3d (seco y arcoíris). ¿Cuál de las 4 categorías de mano después del flop describe mejor tu mano?',
    options: {
      a: 'Categoría 1, mano muy fuerte',
      b: 'Categoría 3, mano media',
      c: 'Categoría 4, proyecto o nada',
      d: 'Categoría 2, un par fuerte',
    },
    explanation: 'Las cuatro categorías: 1) muy fuerte (doble par o mejor: haz crecer el bote), 2) un par fuerte (pares superiores, par mayor con buen kicker: apuesta por valor y frena ante una subida grande), 3) media (par medio, par mayor débil: mantén el bote pequeño), 4) proyectos y nada (apuesta solo con un motivo claro). Kd Jc en K-8-3 es par mayor con buen kicker, Categoría 2.',
    caption: 'Par mayor con buen kicker en un flop seco y arcoíris',
  },
  'c41-q2': {
    prompt: 'Tienes Th 9d en un flop de Qs Td 4c (par medio con un kicker aceptable). ¿En qué categoría de mano está y cuál es tu plan principal?',
    options: {
      a: 'Un par fuerte, así que construye un bote grande',
      b: 'Mano media, así que mantén el bote pequeño',
      c: 'Un proyecto, así que cuenta solo outs de escalera',
      d: 'Mano muy fuerte, así que espera para subir en el river',
    },
    explanation: 'Par medio en Q-T-4 es una mano media de Categoría 3: demasiado fuerte para retirarla o convertirla en farol, pero demasiado débil para construir un bote grande contra damas. Mantener el bote pequeño te permite atrapar faroles y ganar a pares peores.',
    caption: 'Segundo par en Q-T-4 arcoíris',
  },
  'c41-q3': {
    prompt: 'Compara el tablero A (Kd 7s 2c) con el tablero B (Jh Th 8c). ¿Qué rasgo hace más húmedo el tablero B?',
    options: {
      a: 'El tablero A ofrece más proyectos de color inmediatos con dos cartas',
      b: 'El tablero B ya pone una escalera de cinco cartas en la mesa',
      c: 'El tablero A da a ambos jugadores más proyectos de escalera abierta',
      d: 'Más turns en el tablero B completan o refuerzan proyectos',
    },
    explanation: 'Cualquier corazón, dama, nueve o siete puede cambiar quién va por delante en J-10-8 de dos palos, lo que lo hace húmedo. En K-7-2 arcoíris, quien va por delante en el flop normalmente sigue por delante.',
    caption: 'Tablero húmedo: dos cartas de un palo, valores conectados y muchas cartas del turn cambian la mejor mano',
  },
  'c41-q4': {
    prompt: 'Tienes As Ah en un flop de Js Ts 8d contra una ciega grande que igualó. Como este tablero es muy húmedo, ¿cómo debes tratar tu par superior en comparación con K-7-2 arcoíris?',
    options: {
      a: 'Trata cada turn como seguro y compromete tu stack ante cualquier subida',
      b: 'Saca valor de los proyectos y reevalúa en desarrollos conectados',
      c: 'Pasa en cada calle porque un par superior no puede ganar a un proyecto',
      d: 'Usa la apuesta legal más pequeña para que todos los proyectos se retiren',
    },
    explanation: 'En tableros húmedos, las cartas gratis ayudan a los proyectos de escalera y de color, así que apuesta una cantidad razonable mientras vas por delante. Un solo par se debilita rápido si sale un 9, una Q o una tercera pica y tu rival luego hace una subida grande.',
    caption: 'Ases en J-T-8 de dos palos: vulnerables a escaleras, dobles pares y colores',
  },
  'c41-q5': {
    prompt: 'El flop trae 9s 6s 3s (monocolor: las tres cartas son picas). Tienes Kh Kd (sin pica). ¿Cómo cambia el nivel de peligro un flop monocolor?',
    options: {
      a: 'Un rival necesita tres picas en la mano para tener color',
      b: 'Tus reyes bloquean el proyecto de color máximo incluso sin pica',
      c: 'Un color es posible y una cuarta pica debilita tu mano',
      d: 'Una cuarta pica mejora tu mano contra todas las manos con una pica',
    },
    explanation: 'En flops monocolor sin una carta del palo en tu mano, te enfrentas tanto a colores hechos como a proyectos con una pica alta. Las apuestas más pequeñas o los pases evitan que el bote crezca cuando a menudo vas por detrás de un color hecho.',
    caption: 'Flop monocolor de picas: tienes KK sin pica',
  },
  'c41-q6': {
    prompt: '¿Por qué un flop bajo emparejado como 7c 7d 2s es muy distinto de un flop húmedo sin emparejar como Jc Td 8s?',
    options: {
      a: 'El tablero emparejado ofrece menos proyectos de escalera inmediatos',
      b: 'Un trío es más fácil de tener que un solo par en cualquier flop',
      c: 'Una apuesta pequeña obliga a retirarse a todas las cartas altas en ambos tableros',
      d: 'El tablero emparejado da a cada rival que iguala un proyecto de full house con nueve outs',
    },
    explanation: 'En 7-7-2, la mayoría de las manos con las que igualó tu rival fallaron. Las c-bets pequeñas ganan a menudo a un precio bajo, y una subida grande y repentina te avisa de que quizá tenga de verdad un 7 o 22.',
    caption: 'Flop emparejado: pocas manos hacen trío y las cartas altas suelen seguir por delante',
  },
  'c41-q7': {
    prompt: 'Abriste desde UTG y la ciega grande igualó. El flop trae As Kd 6c. ¿Quién tiene aquí tanto la ventaja de rango como la ventaja de manos máximas, y por qué?',
    options: {
      a: 'La ciega, cuyas igualadas contienen todas las combinaciones de AA y KK',
      b: 'UTG, cuyo rango de apertura conserva más AA, KK y AK',
      c: 'Ninguno, porque ambos jugadores tienen el mismo número de cartas',
      d: 'La ciega, porque defender da ventaja de rango automáticamente',
    },
    explanation: 'La ventaja de rango indica qué rango completo es más fuerte en promedio. La ventaja de manos máximas indica quién tiene más de las manos más fuertes (sets, dobles pares altos). En A-K-6, UTG va por delante en ambas, así que UTG puede hacer c-bet a menudo.',
    caption: 'Apertura de UTG contra igualada de la BB en As Kd 6c',
  },
  'c41-q8': {
    prompt: 'Ahora cambia el tablero: UTG abre, la ciega grande iguala y el flop trae 6h 5d 4c. ¿Por qué la ciega grande gana de repente una fuerte ventaja de manos máximas aquí?',
    options: {
      a: 'La ciega puede usar una carta privada extra después de igualar',
      b: 'Quien abrió ya no tiene ningún par de mano posible',
      c: 'Quien abrió debe pasar porque todos sus pares superiores están muertos',
      d: 'La ciega puede defender con más manos bajas conectadas',
    },
    explanation: 'UTG tira antes del flop manos como 73s, 64s y 87o, mientras que la BB puede igualar con algunas de ellas. Eso le da a la BB más dobles pares y escaleras en 6-5-4, así que UTG debe pasar más a menudo en lugar de hacer c-bet en todos los flops.',
    caption: 'Apertura de UTG contra igualada de la BB en 6h 5d 4c',
  },
  'c41-q9': {
    prompt: 'En lugar de adivinar “creo que tiene exactamente dama-jota”, ¿cómo leen a sus rivales después del flop los jugadores ganadores?',
    options: {
      a: 'Empiezan con un rango y lo actualizan después de cada acción',
      b: 'Eligen la mano exacta más probable y la mantienen en las calles siguientes',
      c: 'Leen solo la última apuesta, sin tener en cuenta el asiento ni la acción anterior',
      d: 'Quitan todas las manos sin emparejar en cuanto alguien iguala el flop',
    },
    explanation: 'Asignarle a alguien una mano exacta es adivinar. Empieza con todas las manos que podría tener y quita algunas después de cada acción (por ejemplo, “la BB igualó antes del flop, pasó e igualó en un flop K-8-3 y luego subió en el turn”) hasta que solo queden las manos fuertes y los faroles que encajan.',
  },
  'c41-q10': {
    prompt: 'Un rival cerrado iguala tu subida antes del flop en posición, pasa detrás en un flop Ks 9d 4c y pasa detrás en un turn 2h. ¿Cómo se ha reducido su rango para el river?',
    options: {
      a: 'Toda mano que pasó es ahora más débil que un par',
      b: 'Los sets pasan a ser las manos más probables tras dos pases',
      c: 'Las manos de fuerza media ganan peso, con quizá algunas manos fuertes escondidas',
      d: 'Los pases dejan el rango de igualada antes del flop exactamente como empezó',
    },
    explanation: 'Pasar dos veces quita la mayoría de las manos muy fuertes del rango de un jugador típico. Detectar este “rango limitado” te dice cuándo puedes apostar por valor con manos medio fuertes o intentar un farol en el river.',
    caption: 'El rival pasó detrás tanto en el flop como en el turn',
  },

  // Course 4.2 quiz
  'c42-q1': {
    prompt: '¿Qué puede darle a quien subió antes del flop un motivo para hacer una apuesta de continuación después de que quien igualó pase?',
    options: {
      a: 'Una subida antes del flop garantiza por reglamento la primera acción después del flop',
      b: 'Una igualada simple quita todas las manos fuertes del rango de quien igualó',
      c: 'Una subida antes del flop puede volver a representar manos fuertes en el flop',
      d: 'Quien sube antes del flop siempre tiene más equidad en todos los flops',
    },
    explanation: 'Dos cartas sin emparejar fallan el flop (sin par ni nada mejor) alrededor de dos veces de cada tres, y tu subida antes del flop ya contó una historia de cartas fuertes. Juntas, esas dos cosas hacen que una c-bet bien elegida gane a menudo.',
  },
  'c42-q2': {
    prompt: 'Antes de pulsar “Apostar” para una c-bet en el flop, ¿qué dos preguntas rápidas debes revisar siempre primero?',
    options: {
      a: '¿A qué rango favorece el tablero y cuántos rivales quedan?',
      b: '¿Qué palo es el más alto y quién tiene el botón del repartidor?',
      c: '¿Quién ganó la última mano y cuánto hace de mi última subida?',
      d: '¿Cuál fue mi entrada y qué jugador puso el ante?',
    },
    explanation: 'Hacer c-bet en todos los flops sin pensar pierde fichas. Preguntarte a las manos de quién favorece el tablero y cuántos rivales quedan lleva dos segundos y separa las buenas c-bets de las desperdiciadas.',
  },
  'c42-q3': {
    prompt: 'Abriste en el botón y solo la ciega grande igualó. El flop es As 8c 3d (seco, con as alto y arcoíris) y la BB pasa. Si haces una c-bet de 1/3 del bote (por ejemplo, 10 fichas en un bote de 30), ¿con qué frecuencia tiene que retirarse el rival para que tu farol no pierda?',
    options: {
      a: '33.3%',
      b: '20%',
      c: '50%',
      d: '25%',
    },
    explanation: 'Punto de equilibrio del farol = apuesta / (bote + apuesta) = 10 / (30 + 10) = 25%. La BB falla A-8-3 arcoíris a menudo y tiene pocos proyectos, así que una c-bet pequeña debería conseguir más de un 25% de retiradas arriesgando poco cuando la BB sí tiene un as.',
    caption: 'Retiradas para el equilibrio de una c-bet de 1/3 del bote = 25% (10 / 40)',
  },
  'c42-q4': {
    prompt: '¿Qué textura de flop encaja mejor con una c-bet pequeña (25%-33% del bote) y frecuente como quien subió antes del flop desde el botón contra la ciega grande?',
    options: {
      a: 'Jh Th 8s',
      b: 'Qs 7d 2c',
      c: '9c 8c 7d',
      d: '6s 5h 4h',
    },
    explanation: 'Qs 7d 2c es seco, sin conexión y con cartas altas, lo que favorece el rango de quien subió antes del flop. Las c-bets pequeñas y frecuentes funcionan mejor en tableros secos y altos, mientras que los tableros bajos y húmedos como 9-8-7 o 6-5-4 favorecen a la BB que igualó y exigen pasar mucho más a menudo.',
  },
  'c42-q5': {
    prompt: 'Abriste desde el cutoff con Ac Qc y la BB igualó. El flop trae Qs Td 9s (muy húmedo, lleno de proyectos) y la BB pasa. ¿Por qué el tamaño de tu c-bet debe subir del 33% del bote a alrededor del 66%-75% del bote aquí?',
    options: {
      a: 'Para mantener el bote pequeño mientras das a los proyectos un precio más barato',
      b: 'Para dejar sin precio a toda mano que tenga alguna equidad contra par mayor',
      c: 'Para asegurarte de que quien iguala solo pueda continuar con una escalera hecha',
      d: 'Para cobrar más a los proyectos y sacar valor cuando te igualan',
    },
    explanation: 'En tableros húmedos como Q-T-9 de dos palos, apuestas menos a menudo (con pares mayores fuertes, sets y proyectos fuertes) pero más grande (66%-75% del bote), para que los muchos proyectos de tu rival no tengan un precio barato para ligar.',
    caption: 'Flop húmedo lleno de proyectos: cóbrales con un tamaño del 66%-75% del bote',
  },
  'c42-q6': {
    prompt: 'En ese mismo flop húmedo Qs Td 9s (cutoff contra BB), tienes en cambio 5h 5c (sin pica, fallaste por completo). ¿Qué debes hacer cuando la BB pasa?',
    options: {
      a: 'Apostar fuerte para que te igualen pares peores',
      b: 'Pasar detrás con el par pequeño',
      c: 'Ir all-in con 100 BB como protección',
      d: 'Subir el pase de la ciega grande por valor',
    },
    explanation: 'En tableros húmedos, pasa detrás con manos débiles como 55. Mantienes el bote pequeño, evitas que un check-raise te saque de la mano y guardas tus apuestas grandes para manos fuertes y proyectos reales.',
    caption: 'Par inferior 55 en un tablero Q-T-9 de dos palos muy húmedo',
  },
  'c42-q7': {
    prompt: 'Abriste en el botón con Jh Jc y la BB igualó. El flop trae Kh 8d 4s y la BB pasa. ¿Por qué pasar detrás en el flop suele ser una jugada inteligente aquí?',
    options: {
      a: 'Para asegurar que el turn se pase sea cual sea la siguiente carta',
      b: 'Para evitar que todos los reyes mejores apuesten en las calles siguientes',
      c: 'Para mantener manejable el bote y proteger tu rango de pase',
      d: 'Para apostar por valor en el turn solo si cae una tercera jota',
    },
    explanation: 'Pasar detrás aquí cumple dos funciones: mantiene el bote pequeño con una mano media (JJ en K-8-4) e impide que los rivales atentos traten cada pase como una mano sin nada.',
    caption: 'Par de jotas en K-8-4 arcoíris: una mano media',
  },
  'c42-q8': {
    prompt: '¿Qué pasa si solo pasas detrás en el flop con manos sin remedio y haces c-bet con todos los pares y manos fuertes?',
    options: {
      a: 'Los rivales pueden presionar un rango de pase débil',
      b: 'Los rivales deben dejar de tirarse faroles cuando pasas',
      c: 'Pasar siempre consigue un enfrentamiento final gratis',
      d: 'Los jugadores no pueden deducir nada de tus frecuencias de pase',
    },
    explanation: 'Pasar detrás también con algunas manos medias (como segundo par, o JJ en K-8-4) hace que los rivales que apuestan en el turn cada vez que pasas se encuentren con igualadas fáciles.',
  },
  'c42-q9': {
    prompt: 'Subiste antes del flop desde el hijack con Ah Jd, y tres rivales igualaron (CO, BTN y BB: bote a 4 bandas). El flop trae 9s 7d 5c y la BB te pasa. ¿Cómo debe cambiar tu frecuencia de c-bet en un bote a 4 bandas?',
    options: {
      a: 'Apostar más a menudo porque el bote es más grande',
      b: 'Pasar más a menudo, sobre todo con esta mano fallada',
      c: 'Usar la misma frecuencia de farol que en un bote de dos jugadores',
      d: 'Apostar con todas las cartas altas porque tres jugadores comparten la defensa',
    },
    explanation: 'En un bote a 4 bandas en 9-7-5, intentar un farol contra tres jugadores a la vez desperdicia fichas. En botes con varios jugadores, haz c-bet sobre todo con manos fuertes (buen par mayor o mejor, sets, proyectos grandes), y pasa y abandona con las manos que fallaron.',
    caption: 'Bote a 4 bandas en un tablero bajo y coordinado: fallaste por completo con AJo',
  },
  'c42-q10': {
    prompt: '¿Por qué “buscar c-bets de farol ajustadas” es mucho menos rentable contra 3 rivales que contra 1 rival?',
    options: {
      a: 'Con retiradas independientes del 50%, los tres se retiran alrededor del 37.5%',
      b: 'La probabilidad de que todos se retiren sigue en el 50% con cualquier número de jugadores',
      c: 'La probabilidad de que los tres se retiren pasa a ser del 87.5% con tres defensores',
      d: 'Con retiradas independientes del 50%, los tres se retiran solo el 12.5%',
    },
    explanation: 'Si cada uno de tres jugadores se retira la mitad de las veces por su cuenta, los tres juntos se retiran solo 0.5 × 0.5 × 0.5 = 12.5%. Contra varios rivales, apuesta sobre todo con valor real.',
  },

  // Course 4.3 quiz
  'c43-q1': {
    prompt: '¿Qué respuesta describe la apuesta por valor y el farol, incluido hacer que un rival retire una mano que todavía podría ganar?',
    options: {
      a: 'Que te iguale una mano peor, o que se retire una mano mejor',
      b: 'Saber dónde estás o recuperar tu imagen en la mesa',
      c: 'Evitar una decisión difícil o mostrar tu mano barata',
      d: 'Obligar a las manos peores a retirarse o pagar a las mejores por valor',
    },
    explanation: '“Apostar para obtener información” es un error común: las manos peores se retiran y las mejores suben, así que solo te enteras de malas noticias. Cada apuesta debe tener un propósito claro: que te igualen manos peores (valor) o que se retiren manos mejores, o manos que todavía podrían ganar (farol).',
  },
  'c43-q2': {
    prompt: 'Tienes 8h 8d en un tablero en el river de As Kd Qs 6c 2h. Tu rival pasa. Si apuestas aquí, las manos peores se retiran y las mejores (cualquier A, K, Q, 99-JJ) igualan. ¿Qué error sería apostar con 88?',
    options: {
      a: 'Apostar por valor porque algunas manos peores llegan al river',
      b: 'Tirarte un farol porque los pares más débiles pueden soltar ante una apuesta',
      c: 'Pasar detrás porque las peores se retiran y las mejores igualan',
      d: 'Apostar como protección contra un proyecto en la siguiente calle',
    },
    explanation: 'Si una apuesta hace retirarse a todo lo que ganas y solo la igualan manos que te ganan, no es ni una apuesta por valor ni un farol. Pasa detrás con 88 y gana en el enfrentamiento final contra proyectos fallidos y manos como 6-x y 77.',
    caption: 'River con par de ochos en A-K-Q-6-2: el rival pasa',
  },
  'c43-q3': {
    prompt: 'Ligas set bajo (5s 5c) en un tablero de Kd Td 5h en un bote con stacks de 100BB que se subió una vez antes del flop. ¿Por qué “jugar lento” pasando detrás en el flop suele ser un error caro en partidas de límites bajos?',
    options: {
      a: 'Un pase permite una cuarta carta en el flop antes de que nadie actúe',
      b: 'Una apuesta garantiza que todos los proyectos se retiren y todos los reyes igualen',
      c: 'Un pase pierde una calle de valor y da a los proyectos una carta gratis',
      d: 'Una apuesta elimina la posibilidad de ser superado más adelante',
    },
    explanation: 'Pasar en el flop se salta una ronda de apuestas: apostar en tres calles puede hacer crecer un bote de 6 ciegas grandes hasta 84, mientras que apostar solo en el turn y el river llega a 34. Un pase también da a los proyectos una carta gratis.',
    caption: 'Set ligado en un tablero K-T-5 de dos palos y húmedo: haz crecer el bote ahora',
  },
  'c43-q4': {
    prompt: '¿Cuándo tiene sentido jugar lento una mano muy fuerte ligada en el flop (como el set más alto o un póker)?',
    options: {
      a: 'En un tablero seco cuando tus cartas bloquean las igualadas probables',
      b: 'En un tablero lleno de proyectos contra varios jugadores que igualan mucho',
      c: 'Siempre que un flop contenga dos cartas del mismo palo',
      d: 'Siempre que las manos peores ya quieran meter dinero',
    },
    explanation: 'Jugar lento tiene sentido solo cuando 1) casi ninguna carta del turn o del river puede hacerte daño, y 2) tienes las cartas que tu rival necesitaría para igualar (como los cuatro reyes en K-K-4). Si no, apuesta por valor.',
    caption: 'Póker de reyes en K-K-4 arcoíris: tienes las cartas que tu rival necesitaría para continuar',
  },
  'c43-q5': {
    prompt: 'En el river tienes As Jh en Ac 9d 6s 3c 2d (par mayor con buen kicker). Tu rival pasó e igualó en el flop y en el turn, y pasa en el river. ¿Por qué apostar alrededor de un tercio o la mitad del bote por “valor ajustado” es una buena jugada aquí?',
    options: {
      a: 'Una apuesta en el river hace soltar a todos los ases mejores',
      b: 'Solo los ases más fuertes pueden igualar una apuesta mediana',
      c: 'La apuesta niega a los ases más débiles una carta gratis para doble par',
      d: 'Los ases más débiles y algunos nueves pueden pagar la apuesta',
    },
    explanation: 'Muchos principiantes pasan detrás con AJ aquí porque temen AQ o un set jugado lento, y pierden fichas que podrían haber ganado. Cuando ganas a más de la mitad de las manos que igualarán tu apuesta en el river (AT, A8, A7, A5, A4, 9x), la apuesta gana fichas con el tiempo.',
    caption: 'River con AJ en un desarrollo seguro: el rival pasó e igualó dos veces y pasa en el river',
  },
  'c43-q6': {
    prompt: '¿Cuál es la regla principal de tamaño para una “apuesta de valor ajustado” en el river?',
    options: {
      a: 'Elegir un tamaño que haga retirarse a toda mano más débil de un par',
      b: 'Elegir un tamaño que las manos más débiles todavía igualen',
      c: 'Apostar siempre el bote, sin importar el rango que iguala',
      d: 'Fijar siempre el precio según el tamaño de la entrada original',
    },
    explanation: 'Una apuesta enorme en el river hace retirarse a los pares peores que querías que igualaran. Una apuesta de alrededor de un tercio a la mitad del bote es un precio que esas manos todavía pagarán, y puedes apostar y luego retirarte si un jugador prudente sube de repente.',
  },
  'c43-q7': {
    prompt: 'Abres en el botón con Ad 9d y la BB iguala. El flop es As 8c 5h (tienes par mayor con kicker débil). Apuestas en el flop, la BB iguala y el turn es 2s. La BB pasa. ¿Cómo funciona aquí el “control del bote”?',
    options: {
      a: 'Ir all-in para negar a quien iguala sus probabilidades implícitas',
      b: 'Subir el pase del turn para comprar un enfrentamiento final gratis',
      c: 'Apostar en cada turn y river con un mínimo del tamaño del bote',
      d: 'Pasar detrás y reevaluar en el river',
    },
    explanation: 'A9 en A-8-5-2 vale unas dos apuestas, no tres. Pasar detrás en el turn mantiene el bote mediano, invita a faroles en el river de manos falladas y te permite ganar una apuesta en el river de 8-x o de ases peores.',
    caption: 'Par mayor con kicker débil (A9): busca dos apuestas de valor, no tres',
  },
  'c43-q8': {
    prompt: '¿Por qué actuar último (en posición) es tan útil para el control del bote?',
    options: {
      a: 'Actuar último da un enfrentamiento final gratis después de una apuesta en el river',
      b: 'Pasar detrás cierra las apuestas de esa calle',
      c: 'La posición impide que un rival apueste en la siguiente calle',
      d: 'El botón puede reducir la apuesta anterior del rival',
    },
    explanation: 'En posición, puedes cerrar cualquier ronda de apuestas gratis pasando después de que tu rival pase. Fuera de posición, tu pase todavía le permite a tu rival hacer una apuesta grande, que es otro motivo para jugar más manos desde los asientos tardíos.',
  },
  'c43-q9': {
    prompt: '¿Qué enseña el “teorema de Baluga” (popularizado por el entrenador Andrew Seidman) sobre enfrentarse a una subida en el turn en partidas de límites bajos?',
    options: {
      a: 'Trata toda subida en el turn como un proyecto e iguala con cualquier par',
      b: 'Responde a una apuesta pequeña en el turn subiendo con toda mano de un par',
      c: 'Reevalúa tu par cuando un jugador pasivo sube en el turn',
      d: 'Iguala en el turn automáticamente cuando igualaste el flop',
    },
    explanation: 'El teorema de Baluga: en partidas de límites bajos, una subida o un check-raise en el turn suele significar doble par o algo mejor. Tómatelo en serio y prepárate para retirar un solo par.',
    caption: 'Apuestas en el flop y en el turn con TPTK (AK): un rival pasivo te hace check-raise en el turn',
  },
  'c43-q10': {
    prompt: 'En un river seco de Qh 8d 4s 2c 7h, tienes As Qs (par mayor con el mejor kicker) y apuestas medio bote por valor. Un rival cerrado y pasivo que igualó en el flop y en el turn de repente te hace check-raise de 3.5x all-in. ¿Cuál es la jugada ganadora?',
    options: {
      a: 'Retirarte ante la línea fuerte del jugador pasivo',
      b: 'Igualar porque el par mayor tiene el mejor kicker',
      c: 'Igualar porque la apuesta original ofrecía buenas probabilidades',
      d: 'Igualar porque el rival pasó antes de subir',
    },
    explanation: 'Igualar “solo para verlo” el check-raise en el river de un jugador cerrado y pasivo suele costarte todo el stack. Los jugadores ganadores retiran un solo par con calma aquí y conservan sus fichas.',
    caption: 'Un jugador cerrado y pasivo hace check-raise de 3.5x all-in en el river',
  },

  // Course 4.4 quiz
  'c44-q1': {
    prompt: '¿Por qué un “semi-farol” (apostar o subir con un proyecto fuerte como un proyecto de color o de escalera abierta) es tan útil para los principiantes?',
    options: {
      a: 'Puedes forzar una retirada incluso después de que el rival iguale',
      b: 'Puedes ganar por una retirada ahora o mejorando después',
      c: 'Tienes que hacer la mejor mano para ganar siempre',
      d: 'Un semi-farol siempre tiene más de la mitad de la equidad',
    },
    explanation: 'Un farol puro solo gana cuando tu rival se retira. Un semi-farol puede ganar ahora cuando se retira, o después cuando tu proyecto liga, lo que hace que apostar con proyectos fuertes sea más rentable que solo igualar.',
    caption: 'Proyecto de color más cartas altas: apostar te da dos formas de ganar',
  },
  'c44-q2': {
    prompt: 'Tienes As 8s en un flop de Qs 7s 3d (9 outs limpios de color = 35% hasta el river, más el as como carta alta). El rival apuesta y decides hacer check-raise como semi-farol. ¿Qué lo convierte en un buen semi-farol?',
    options: {
      a: 'Una igualada garantiza que el par mayor gane en el enfrentamiento final',
      b: 'El as impide que el rival tenga cualquier proyecto de color',
      c: 'Una subida en el flop te da la opción de una carta gratis en el river',
      d: 'Una retirada gana ahora y una pica puede darte el color máximo',
    },
    explanation: 'Hacer un semi-farol con el proyecto de color máximo funciona bien: puedes hacer retirarse a manos más débiles de inmediato, y cuando sale una pica tienes el mejor color posible, así que ningún color más alto puede ganarte.',
    caption: 'Proyecto de color máximo más el as como carta alta (35% solo con el color hasta el river)',
  },
  'c44-q3': {
    prompt: 'En un river de Ks 9s 4d 2s 7c (tres picas en el tablero), fallaste tu mano y eliges con qué mano tirarte un farol. ¿Por qué As 5h (con el as de picas) es mucho mejor candidata para un farol que Ah 5d?',
    options: {
      a: 'As elimina los colores al as del rival',
      b: 'As elimina todos los colores posibles del tablero',
      c: 'As le da a tu mano un color al as ya hecho',
      d: 'As bloquea más manos débiles del rival que se retirarían',
    },
    explanation: 'Los buenos faroles en el river tienen tres rasgos: 1) la mano no puede ganar en el enfrentamiento final, así que no conviertes una mano ganadora en farol, 2) tiene bloqueadores de las manos que igualarían (aquí As elimina todos los colores al as), y 3) cuenta una historia creíble que encaja con tus apuestas anteriores.',
    caption: 'As 5h bloquea el color máximo de tu rival',
  },
  'c44-q4': {
    prompt: '¿Qué significa que un farol “cuente una historia creíble”?',
    options: {
      a: 'La apuesta usa el mismo tamaño en cada calle',
      b: 'La apuesta es lo bastante grande para representar cualquier mano posible',
      c: 'La línea encaja con manos fuertes que de verdad podrías tener',
      d: 'La historia usa tu imagen en la mesa sin tener en cuenta el tablero',
    },
    explanation: 'Si tus apuestas no tienen sentido para ninguna mano fuerte (por ejemplo, igualar antes del flop fuera de posición, pasar e igualar dos veces en A-K-2-4 y luego hacer de repente una apuesta diminuta en un river 7 en blanco), los rivales reflexivos igualarán. Los buenos faroles se parecen a la forma en que juegas tus manos fuertes.',
  },
  'c44-q5': {
    prompt: '¿Quién es el peor rival para tirarle un farol en el river y quién es el mejor objetivo?',
    options: {
      a: 'Peor: quien se retira a menudo. Mejor: la calling station',
      b: 'Peor: rango limitado. Mejor: quien iguala sin rango limitado',
      c: 'Peor: la calling station. Mejor: quien se retira a menudo',
      d: 'Peor: proyecto fallido. Mejor: jugador con las nuts',
    },
    explanation: 'No te tires faroles contra una calling station. A ella le ganas apostando por valor con tus buenas manos. Guarda los faroles para jugadores cerrados y para situaciones en las que las acciones de tu rival muestran que rara vez tiene una mano fuerte.',
  },
  'c44-q6': {
    prompt: 'Un rival cerrado iguala desde el botón tu apertura desde el cutoff, iguala tu c-bet en el flop en 9c 6d 3s y pasa detrás cuando pasas en el turn 2h. El river es el Kd (una carta más alta que el tablero). ¿Por qué el rango del rival es un buen objetivo para un farol?',
    options: {
      a: 'El pase a menudo deja pares medios vulnerables ante un rey',
      b: 'El pase demuestra que quien igualó tiene exactamente un par de ochos',
      c: 'El rey quita de la baraja todos los sets y dobles pares',
      d: 'El rey le da a quien igualó más pares mayores que a quien abrió',
    },
    explanation: 'Cuando el rango de tu rival está limitado y una carta amenazante encaja mejor con tus manos, una apuesta le pone presión real: sus pares medios (9-x, 88, 77) son difíciles de igualar después de un rey que supera al tablero.',
    caption: 'El rival pasó detrás en el turn: el rey del river encaja mejor con tus manos',
  },
  'c44-q7': {
    prompt: 'Haces c-bet en el flop en 9d 6c 3s con Ah Jh (dos cartas más altas que el tablero) y la BB iguala. Compara dos posibles cartas del turn: carta A = Kc (una carta alta que encaja con quien subió antes del flop) frente a carta B = 2d (una carta en blanco que cambia poco). ¿Qué carta del turn es mejor para una segunda apuesta como farol?',
    options: {
      a: '2d, porque obliga a retirarse a todo par de mano por debajo de nueves',
      b: 'Kc, porque completa tu proyecto de color al as',
      c: '2d, porque cambia más manos de par mayor que una carta alta',
      d: 'Kc, porque mejora más el rango de quien subió',
    },
    explanation: 'Las cartas altas (A, K, Q) encajan con las manos de quien subió antes del flop y convierten el par mayor ligado en el flop por tu rival (9-x) en segundo par, así que son buenas cartas para una segunda apuesta. Una carta en blanco como el 2d no cambia nada, así que las manos que igualaron el flop vuelven a igualar.',
    caption: 'Carta amenazante en el turn (Kc) frente a carta en blanco (2d)',
  },
  'c44-q8': {
    prompt: 'Haces c-bet en un flop de Kh 8h 4c con Qd Jd (fallaste por completo) y la BB pasa e iguala. El turn es el 2s (una carta en blanco total). ¿Por qué abandonar (pasar detrás) suele ser más inteligente que volver a apostar sin nada?',
    options: {
      a: 'La carta en blanco quita todos los pares de rey del rival',
      b: 'La carta en blanco apenas presiona el rango con el que igualó el flop',
      c: 'La carta en blanco hace que tu mano sea favorita contra par mayor',
      d: 'La carta en blanco significa que un proyecto de color debe retirarse ante cualquier apuesta',
    },
    explanation: 'Saber cuándo abandonar es parte de ganar. Cuando un turn en blanco deja sin cambios las manos con las que tu rival iguala y no tienes proyecto, pasa detrás y pasa a la siguiente mano.',
    caption: 'El turn 2s no cambia nada: las igualadas del rival en el flop (Kx, 8x, proyectos de color) siguen sin retirarse',
  },
  'c44-q9': {
    prompt: 'En el river (sin más cartas por salir), ¿cómo es un rango de apuesta “polarizado” en el river?',
    options: {
      a: 'Los pares medios apuestan mientras las mejores manos y los faroles pasan',
      b: 'Todas las manos apuestan el mismo tamaño para disimular su valor',
      c: 'Solo apuestan los proyectos porque las manos hechas deben buscar el enfrentamiento final',
      d: 'Apuestan el valor fuerte y los faroles, y las manos intermedias suelen pasar',
    },
    explanation: 'Sin cartas por salir, las apuestas grandes vienen de dos tipos de manos: manos fuertes de valor y faroles, mientras que las manos medias pasan para llegar al enfrentamiento final gastando poco. Eso es un rango polarizado en el river.',
  },
  'c44-q10': {
    prompt: 'Un rival apuesta 100 en un bote de 100 en el river. Tu mano solo gana a sus faroles. ¿Qué parte de sus apuestas en el river deben ser faroles para que tu igualada no pierda?',
    options: {
      a: 'La mitad de sus apuestas',
      b: 'Un tercio de sus apuestas',
      c: 'Dos tercios de sus apuestas',
      d: 'Un cuarto de sus apuestas',
    },
    explanation: 'Igualar 100 hace que el bote final sea de 300, así que necesitas ganar 100 ÷ 300 = 33.3%, una vez de cada tres. Si al menos una apuesta de cada tres es un farol, la igualada queda en equilibrio. Contra jugadores prudentes que rara vez se tiran faroles en el river, retírate.',
    caption: 'Apuesta del tamaño del bote en el river: igualas 100 para ganar un bote final de 300, 33.3%',
  },

  // Phase 4 exam
  'ex4-q1': {
    prompt: 'Abres desde el hijack con Ac Ts y la BB iguala. El flop es Ah Th 4d (los dos pares más altos en un tablero de dos palos). ¿En qué categoría de mano estás y cuál es tu objetivo principal?',
    options: {
      a: 'Muy fuerte, haz crecer el bote contra pares y proyectos',
      b: 'Par medio, mantén el bote pequeño contra cartas altas',
      c: 'Un proyecto, busca una forma barata de llegar al river',
      d: 'Un par fuerte, retírate ante cualquier subida en el flop',
    },
    explanation: 'Los dos pares más altos en un tablero de dos palos son una mano muy fuerte de Categoría 1. Quieres ganar lo máximo de ases peores (AK, AQ, AJ, A9) y de proyectos de corazones, y hacer que los proyectos paguen antes de que salga un corazón o una carta de escalera que asuste.',
    caption: 'Los dos pares más altos en A-T-4 de dos palos: Categoría 1, muy fuerte',
  },
  'ex4-q2': {
    prompt: '¿Qué textura de flop le da a la ciega grande que igualó (contra una subida cerrada de UTG) la mayor ventaja de manos máximas?',
    options: {
      a: 'As Kc Qd',
      b: 'Ah Ad Ks',
      c: '8h 7d 6c',
      d: 'Ks Qc 2h',
    },
    explanation: 'En A-K-Q, A-A-K y K-Q-2, el rango de UTG es mucho más fuerte. En 8-7-6, UTG rara vez tiene 9-5, 5-4, 8-7 o 7-6, mientras que la BB puede igualar con algunas de ellas, así que la ventaja de manos máximas se inclina hacia la ciega grande.',
  },
  'ex4-q3': {
    prompt: 'Abres en el botón con Kc Jc y la BB iguala. El flop es Kd 6s 2h (seco y arcoíris) y la BB pasa. ¿Qué tamaño y frecuencia de c-bet funcionan mejor para tu rango completo de botón aquí?',
    options: {
      a: 'Apuestas del tamaño del bote con casi todas las manos',
      b: 'Apuestas pequeñas solo con sets o doble par',
      c: 'Apuestas pequeñas con una frecuencia relativamente alta',
      d: 'Pasar siempre porque el botón actúa último',
    },
    explanation: 'Los tableros secos, con cartas altas y arcoíris (K-6-2, A-8-3, Q-7-2) son los mejores lugares para c-bets pequeñas del 25%-33% del bote, hechas a menudo.',
    caption: 'K-6-2 seco y arcoíris: BTN contra pase de la BB',
  },
  'ex4-q4': {
    prompt: 'Abres desde el cutoff con As Kd y la BB iguala. El flop es 9s 8s 7d (muy húmedo, conectado, dos cartas de un palo) y la BB pasa. ¿Por qué debes pasar detrás con AK aquí en lugar de hacer una c-bet automática?',
    options: {
      a: 'El tablero conectado le da a la ciega muchas manos fuertes y proyectos',
      b: 'AK bloquea ambos extremos de todas las escaleras de este flop',
      c: 'Quien abrió tiene todas las escaleras ligadas y quien igualó ninguna',
      d: 'Una apuesta le daría a la ciega una mirada gratis al turn',
    },
    explanation: 'En 9-8-7 de dos palos, la BB rara vez se retira y a menudo hace check-raise. Pasar detrás con AK (el As también te da un proyecto de color máximo de dos cartas) te permite ver el turn gratis con tus dos cartas altas en lugar de que una subida te saque de la mano.',
    caption: 'AK fallado en un flop 9-8-7 de dos palos que favorece a la BB',
  },
  'ex4-q5': {
    prompt: 'Abres desde el hijack con Ah Kd y tres rivales igualan (cutoff, botón y ciega grande: bote a 4 bandas). El flop trae Ts 8h 6c. La BB te pasa. ¿Cuál es la jugada más fuerte?',
    options: {
      a: 'Apostar fuerte para proteger tu escalera hecha',
      b: 'Ir all-in porque todos los defensores deben retirarse por separado',
      c: 'Apostar por valor contra todos con as alto',
      d: 'Pasar con las cartas altas falladas ante tres rivales',
    },
    explanation: 'La disciplina en botes con varios jugadores ahorra fichas. Contra tres rivales en T-8-6, es muy probable que alguien tenga un diez, un ocho, un proyecto de escalera o un set. Pasa y sigue adelante.',
    caption: 'Bote a 4 bandas en T-8-6: fallaste por completo con AKo fuera de posición ante CO y BTN',
  },
  'ex4-q6': {
    prompt: 'Abres en el botón con Ad Qc y la BB iguala. El flop es Qs 9s 4d (húmedo y de dos palos). La BB pasa. ¿Qué tamaño de c-bet encaja mejor con par mayor y el mejor kicker en un tablero húmedo?',
    options: {
      a: 'Alrededor de una décima parte del bote para dejar sin precio a todos los proyectos de color',
      b: 'Alrededor de dos tercios del bote para cobrar a los proyectos probables',
      c: 'Pasar siempre porque una dama no puede ganar tres calles',
      d: 'Apostar más que el bote para que se retiren todas las damas más débiles',
    },
    explanation: 'En tableros húmedos de dos palos con un par mayor fuerte, apuesta más grande, alrededor del 66%-75% del bote. Las damas peores y los proyectos te pagan, y los proyectos no consiguen una mirada barata a la siguiente carta.',
    caption: 'TPTK en Q-9-4 húmedo de dos palos: haz pagar a los proyectos',
  },
  'ex4-q7': {
    prompt: 'Ligas set medio (8h 8c) en un flop de Jd 8d 4s en un bote con stacks de 100BB que se subió una vez antes del flop, contra un rival al que le encanta igualar. ¿Por qué jugar rápido (apostar o subir ahora) es mejor que jugar lento?',
    options: {
      a: 'Apostar solo cuando el rival ya tiene una mano mejor',
      b: 'Jugar lento para garantizar que los stacks entren antes del river',
      c: 'Pasar para evitar que salgan diamantes en el turn',
      d: 'Cobrar valor ahora mientras haces pagar a los proyectos por continuar',
    },
    explanation: 'Las manos grandes ganan más en botes grandes. Empieza a construir en el flop para que cada igualada se sume a un bote que sigue creciendo con cada apuesta posterior, y para que los proyectos paguen por ver el turn.',
    caption: 'Set medio en J-8-4 de dos palos: empieza a construir el bote en el flop',
  },
  'ex4-q8': {
    prompt: 'Abres con Ah Th desde el cutoff. En As 7d 3c la ciega grande iguala tu apuesta y luego pasa en el turn 9s. Pasas detrás. En un river 2d vuelve a pasar e igualará una apuesta mediana con pares más débiles. ¿Qué haces?',
    options: {
      a: 'Tirarte un farol solo para que se retiren pares más débiles en el river',
      b: 'Apostar por valor para que te igualen ases y pares más débiles',
      c: 'Pasar para tomar una carta gratis con el par mayor',
      d: 'Retirarte porque el rival pasó dos veces',
    },
    explanation: 'Por eso funciona apostar en el flop, pasar en el turn y apostar en el river: tu as medio fuerte consigue dos apuestas de valor de 9-x, 7-x y ases más débiles sin construir un bote enorme contra AJ, AQ o sets.',
    caption: 'Apuesta en el flop, pase detrás en el turn (control del bote), river 2d seguro, la BB pasa',
  },
  'ex4-q9': {
    prompt: 'En un tablero final en el river de Ks Td 6c 3h 2s (sin color posible, y solo 5-4 hace escalera), tienes Kh Jd (par mayor con buen kicker). Un rival estándar pasó e igualó en el flop y en el turn, y luego pasa en el river. ¿Por qué apostar alrededor de medio bote es mejor que pasar detrás?',
    options: {
      a: 'La apuesta hará retirarse a todas las escaleras y sets',
      b: 'Una apuesta mediana permite que KJ mejore en una calle posterior',
      c: 'Una apuesta mediana puede recibir la igualada de reyes más débiles y otros pares',
      d: 'Toda mano que igualó el turn debe igualar el river',
    },
    explanation: 'No necesitas las nuts para apostar por valor en el river. Cuando ganas a bastante más de la mitad de las manos que igualarán una apuesta de alrededor de medio bote, una apuesta de valor ajustado gana fichas.',
    caption: 'Desarrollo seco con KJ: el rival pasó e igualó dos veces y pasa en el river',
  },
  'ex4-q10': {
    prompt: 'Tienes As Kd en un tablero de Kh 8c 4s 5d (par mayor con el mejor kicker). Apuestas en el flop, un rival cerrado y pasivo iguala, apuestas en el turn 5d y de repente te hace check-raise de 3x. Aplicando el teorema de Baluga, ¿cuál es la jugada disciplinada?',
    options: {
      a: 'Retirar el par mayor ante la subida en el turn del jugador cerrado',
      b: 'Igualar porque el mejor kicker gana a cualquier doble par posible',
      c: 'Ir all-in porque el as bloquea todas las escaleras',
      d: 'Igualar porque haber apostado en el flop compromete el stack',
    },
    explanation: 'Este es el teorema de Baluga en acción. Los jugadores pasivos de límites bajos rara vez suben de farol en el turn, así que igualar con un solo par pierde fichas con el tiempo. Retirar AK aquí es lo que hacen los jugadores ganadores.',
    caption: 'Un rival cerrado y pasivo hace check-raise de 3x en el turn 5d',
  },
  'ex4-q11': {
    prompt: 'En un flop de Td 7d 3c, tienes Ad 5d (proyecto de color máximo más el as como carta alta) y te enfrentas a una c-bet pequeña de 1/3 del bote de un rival agresivo. ¿Por qué hacer check-raise como semi-farol es tan fuerte aquí?',
    options: {
      a: 'Una subida hace que los sets hechos del rival no puedan igualar',
      b: 'Puedes hacer retirarse a manos débiles o mejorar al color máximo',
      c: 'El as te da par mayor en este tablero con diez alto',
      d: 'Tienes que emparejar el cinco antes de que un diamante pueda ganar',
    },
    explanation: 'Un semi-farol puede ganar ahora cuando tu rival se retira, o después cuando un diamante te da el color máximo. También hace que tus check-raises no sean siempre sets, así que los rivales no pueden retirarse sin más cada vez que haces check-raise.',
    caption: 'Proyecto de color máximo más el as como carta alta ante una c-bet pequeña de 1/3 del bote',
  },
  'ex4-q12': {
    prompt: 'Llegas al river en Jc 9c 5d 2c 7s (tres tréboles en el tablero) con una mano fallada y quieres decidir si vas all-in de farol. Entre Ac 8h y As 8h, ¿qué mano es mucho mejor farol en el river?',
    options: {
      a: 'As 8h, que bloquea el color de tréboles al as',
      b: 'Ac 8h, que ya tiene el color al as',
      c: 'As 8h, que elimina más colores de tréboles posibles',
      d: 'Ac 8h, que bloquea el color de tréboles al as',
    },
    explanation: 'Tener el as del palo del color (Ac) elimina todos los colores de tréboles al as, las manos con más probabilidad de igualarte de inmediato. Los buenos bloqueadores pueden hacer que valga la pena intentar un farol ajustado en el river.',
    caption: 'Tres tréboles en el tablero: Ac 8h bloquea el color máximo',
  },
  'ex4-q13': {
    prompt: 'Fallaste tu proyecto de color en el river, y tu rival es una calling station conocida que hoy ya igualó tres apuestas grandes con tercer par. ¿Debes tirarte un farol en el river porque “no puedes ganar pasando”?',
    options: {
      a: 'Abandona contra un jugador que rara vez se retira',
      b: 'Farolea porque todo proyecto fallido debe apostar',
      c: 'Haz el farol lo bastante pequeño para que los pares tengan que retirarse',
      d: 'Farolea para que te igualen los pares débiles del rival',
    },
    explanation: '“No puedo ganar si paso” no es un motivo para tirarte un farol. Abandonar no te cuesta nada más desde este punto, mientras que un farol que una calling station casi siempre iguala pierde la mayoría de las fichas que apuestas.',
  },
  'ex4-q14': {
    prompt: 'Subiste antes del flop y luego apostaste en 8s 5d 2c con Ah Qd, y la ciega grande igualó. Compara un turn Kh con un turn 2h. ¿Cuál es la carta más verosímil para un segundo barril de farol contra pares bajos?',
    options: {
      a: '2h favorece el rango de quien subió más que Kh',
      b: 'Kh hace un par para tu mano en particular',
      c: 'Kh favorece el rango de quien subió más que 2h',
      d: '2h completa tu escalera para una apuesta por valor',
    },
    explanation: 'Un rey encaja con el rango de apertura y puede presionar a los pares bajos y medios. El dos que empareja el tablero normalmente cambia menos su fuerza relativa. La respuesta real de tu rival sigue importando.',
    caption: 'Flop 8-5-2 arcoíris: ¿qué turn hace más creíble una segunda apuesta de farol?',
  },
  'ex4-q15': {
    prompt: 'En el river, el bote es de 80 fichas y te tiras un farol de 60 fichas (tres cuartos del bote). ¿Con qué frecuencia debe retirarse tu rival para que el farol no pierda?',
    options: {
      a: '57.1%',
      b: '33.3%',
      c: '42.9%',
      d: '75.0%',
    },
    explanation: 'Retiradas para el equilibrio = apuesta ÷ (bote + apuesta) = 60 ÷ 140 = 42.9%. Si se retira más a menudo que eso, el farol gana fichas; si menos, pasa.',
    caption: 'Farol de 60 en un bote de 80: retiradas para el equilibrio = 60 ÷ 140 = 42.9%',
  },
  'ex4-q16': {
    prompt: 'Cuando tienes un “atrapafaroles” en el river (una mano de un par que pierde contra todas las apuestas por valor del rival y solo gana a sus faroles), ¿qué rasgo del rival debe guiar más tu decisión de igualar o retirarte?',
    options: {
      a: 'Con qué frecuencia esta línea contiene un farol en relación con tu precio',
      b: 'Cuánto de tu entrada original ya está en el bote',
      c: 'Con qué frecuencia el rival ha mostrado una mano grande en otros tableros',
      d: 'Cuánto tendrías que esperar para recibir otro par de mano',
    },
    explanation: 'Una decisión con un atrapafaroles depende del precio y de este rival. Pregúntate: “¿Fallaron los proyectos evidentes de color y de escalera, y este jugador de verdad se tira faroles con ellos?” Si es así, iguala. Si el jugador es cerrado y pasivo, o todos los proyectos se completaron, retírate.',
  },
  'ex4-q17': {
    prompt: 'Tienes Kd Qd en un flop de Kc 9c 4c (flop monocolor de tréboles, sin trébol en tu mano). ¿Por qué debes preferir una c-bet más pequeña (alrededor del 25%-33% del bote) o pasar detrás en lugar de apostar el 75% del bote aquí?',
    options: {
      a: 'Una apuesta grande hace que cualquier trébol suelto se retire en el flop',
      b: 'Tener Kd Qd elimina los proyectos de tréboles más altos posibles',
      c: 'Una apuesta más pequeña garantiza que el turn no pueda completar un color',
      d: 'Las apuestas grandes pueden aislarte contra manos fuertes con tréboles',
    },
    explanation: 'En un flop monocolor ya es posible un color hecho, y muchas manos están cerca en fuerza. Las apuestas pequeñas (25%-33%) o los pases evitan que metas 100BB contra un color ligado en el flop, mientras que los proyectos con un solo trébol todavía pagan algo.',
    caption: 'Flop monocolor de tréboles: par mayor con kicker fuerte y sin tréboles',
  },
  'ex4-q18': {
    prompt: 'Después de pasar detrás con 9h 9s en Qc 7d 2s, la ciega grande apuesta medio bote en el turn 4h. Este rival suele hacer apuestas de sondeo con pares más bajos y cartas altas falladas. ¿Qué respuesta encaja?',
    options: {
      a: 'Retirar todo par por debajo de una dama',
      b: 'Igualar y reevaluar en el river',
      c: 'Ir all-in para que se retiren las cartas altas falladas',
      d: 'Subir solo para que se retiren pares más débiles',
    },
    explanation: 'Por eso pasaste detrás con 99 en el flop. Ahora es una de las manos más fuertes con las que pasaste, así que puedes igualar la apuesta de la BB en el turn y atrapar a los rivales que apuestan demasiado a menudo cuando pasas.',
    caption: 'Pasaste detrás con 99 en Q-7-2 arcoíris, turn 4h en blanco, la BB apuesta medio bote',
  },
  'ex4-q19': {
    prompt: 'Tienes Js Jd en As Kh 9c 5d 2s. Tu rival pasa y retirará manos más débiles e igualará con un as o un rey. ¿Qué debes hacer?',
    options: {
      a: 'Apostar como protección contra un as posterior',
      b: 'Tirarte un farol para que se retire una mano con ocho alto',
      c: 'Apostar porque todos los reyes sueltos soltarán',
      d: 'Pasar detrás por su valor en el enfrentamiento final',
    },
    explanation: 'Esta es una situación de “ni valor ni farol”. JJ gana a muchas manos en el enfrentamiento final (TT, 9-x, 88, proyectos fallidos), pero si apuestas, te igualan sobre todo ases y reyes. Pasa detrás y llévala al enfrentamiento final.',
    caption: 'River con par de jotas en A-K-9-5-2: el rival pasa',
  },
  'ex4-q20': {
    prompt: '¿Cuál es la principal ventaja de hacer un “plan calle por calle” antes de meter fichas en el flop?',
    options: {
      a: 'Fija el tamaño de tu apuesta sin importar qué carta salga',
      b: 'Te prepara para distintos desarrollos y respuestas',
      c: 'Te permite decidir antes de considerar el rango del rival',
      d: 'Impide que las acciones posteriores afecten tu decisión',
    },
    explanation: 'Los principiantes juegan clic a clic y entran en pánico cuando les suben. Los jugadores ganadores se preguntan en el flop: “¿Vale esta mano tres apuestas, es una mano con la que mantengo el bote mediano o es un semi-farol, y con qué cartas del turn seguiré apostando?”',
  },

  // Capstone questions that review Phase 4 lessons
  'cap-q16': {
    prompt: 'Abres desde el CO con As Qd y la BB iguala. El flop es Ah 8d 3c (seco y arcoíris, donde el CO tiene tanto la ventaja de rango como la de manos máximas) y la BB pasa. Compara una c-bet del 33% del bote con una c-bet del 100% del bote para tu rango de CO:',
    options: {
      a: 'Una apuesta del tamaño del bote garantiza igualadas de más pares débiles',
      b: 'Una apuesta del tamaño del bote necesita menos retiradas para no perder como farol',
      c: 'Una apuesta pequeña hace que el cutoff renuncie a su posición en el turn',
      d: 'Una apuesta pequeña puede sacar valor arriesgando menos en los faroles',
    },
    explanation: 'En A-8-3 seco y arcoíris, una c-bet del 33% del bote presiona las manos de la BB que fallaron mientras mantiene dentro sus pares medios (8-x, 99-JJ) para que paguen a tus ases fuertes.',
    caption: 'A-8-3 seco y arcoíris: CO en posición contra pase de la BB',
  },
  'cap-q17': {
    prompt: 'Abres en el BTN con Kh Th y la BB iguala. El flop es Ks 7c 4s (bastante seco, dos picas). Apuestas en el flop y la BB iguala. El turn es 2d (en blanco) y la BB pasa. Con par mayor y kicker medio (KT), ¿cuál es un buen plan de control del bote para dos apuestas de valor?',
    options: {
      a: 'Apostar en cada calle para que los botes de tres calles sean lo más pequeños posible',
      b: 'Pasar detrás y buscar una segunda calle de valor en un river seguro',
      c: 'Subir el pase del turn y luego abandonar en todos los rivers',
      d: 'Retirarte de inmediato porque el kicker débil no puede mejorar',
    },
    explanation: 'Ajusta el número de apuestas de valor a la fuerza de tu mano: las manos muy fuertes y el par mayor con el mejor kicker pueden apostar tres veces, mientras que los pares mayores medios como KT quieren unas dos apuestas y un bote que se mantenga mediano.',
    caption: 'Par mayor con kicker medio (KT): evita construir un bote grande contra KQ y KJ',
  },
  'cap-q18': {
    prompt: 'Tienes Kd Qd en un flop de Qs 9s 4d. Apuestas en el flop y un rival cerrado y pasivo iguala. El turn es el 9h (el tablero empareja los nueves: Qs 9s 4d 9h). Apuestas medio bote y el jugador cerrado y pasivo de repente te hace check-raise de 3.5x. ¿Cuál es la jugada ganadora?',
    options: {
      a: 'Igualar porque tu dama bloquea todos los tríos de nueves',
      b: 'Ir all-in para sacar valor de los faroles del rival',
      c: 'Igualar porque un tablero emparejado elimina los full house',
      d: 'Retirarte ante el rango fuerte del jugador pasivo en el turn',
    },
    explanation: 'Retirar KQ ante el check-raise en el turn de un jugador cerrado y pasivo en Q-9-4-9 puede ahorrarte 70BB o más, lo que vale más que ganar muchos botes pequeños. Respeta las subidas en el turn de los jugadores pasivos.',
    caption: 'El tablero empareja el 9s: un rival cerrado y pasivo hace check-raise de 3.5x en el turn',
  },
  'cap-q19': {
    prompt: 'En Js 8s 3d tienes Ts 9s y te enfrentas a una apuesta de dos tercios del bote. ¿Qué puede conseguir subir como semi-farol que igualar por sí solo no puede?',
    options: {
      a: 'Una subida garantiza la mayor parte de la equidad contra cualquier mano',
      b: 'Una subida añade fold equity a un proyecto fuerte y vivo',
      c: 'Una subida hace independientes los outs de escalera y de color',
      d: 'Una subida solo gana cuando el rival se retira en esta calle',
    },
    explanation: 'Subir puede ganar el bote actual cuando quien apostó se retira. Si te igualan, los proyectos de escalera y de color todavía pueden mejorar. Con 15 outs limpios, la probabilidad de ligar al menos uno hasta el river es de alrededor del 54.1%. Las cartas del rival, sus posibilidades de mejorar más y el tamaño de la apuesta determinan la equidad real y el valor de subir.',
    caption: 'Proyecto combinado de 15 outs (alrededor del 54.1% de ligar hasta el river)',
  },
  'cap-q20': {
    prompt: 'Llegas al river en Qd Td 6c 2d 8s (tres diamantes en el tablero) con una mano fallada después de apostar en el flop y en el turn. ¿Qué mano es tu mejor candidata para un farol en el river, y contra qué rival?',
    options: {
      a: 'Ad Jc contra un jugador que iguala con cualquier par',
      b: 'Ac Jh contra una calling station, porque bloquea los colores de diamantes',
      c: 'Ad Jc contra un rival cerrado con un rango limitado',
      d: 'Ac Jh contra un jugador cerrado, porque los tréboles eliminan proyectos de diamantes',
    },
    explanation: 'Todo encaja para un farol en el river: 1) tu mano fallada rara vez gana en el enfrentamiento final si te igualan, 2) el Ad bloquea el color máximo, 3) tus apuestas en el flop y en el turn cuentan una historia creíble, y 4) el rival es capaz de retirar manos de un par.',
    caption: 'Tres diamantes en el river: Ad Jc tiene el as de diamantes, que bloquea el color máximo',
  },
});
