/**
 * POKER ACADEMY, SPANISH: PHASE 1 LESSONS (LO MÁS BÁSICO)
 * ===========================================================================
 * Neutral Latin American Spanish ("tú") for the 20 Phase 1 lessons, keyed by
 * topic (lessonRegistry.mjs LESSON_SLOTS[].topic) in course order.
 *
 * Contract (see the Spanish Academy brief): every translatable English string
 * of getLessonContent(lessonIdForTopic(topic)), including its transfer
 * example, has a Spanish string under the same key, with the same array
 * lengths and order. Card codes, card symbols, numbers, chip amounts, ids
 * and field names are never translated. Non-string data (cards, seats,
 * clips) stays in the English lesson and is not repeated here.
 *
 * Term choices follow lingoBilingual.js and videoCaptionsEs.json: bote,
 * ciega pequeña, ciega grande, botón, ficha, pasar (check), apostar,
 * igualar (call), subir, retirarse (fold), mesa (board), showdown.
 * __tests__/academy-es-phase1.test.mjs pins structural parity with English.
 * ===========================================================================
 */

export const LESSONS_ES_PHASE_1 = Object.freeze({
  // ─── CURSO 1.1: CARTAS, CIEGAS Y TU PRIMERA MANO ───────────────────────────
  'meet-the-cards': {
    headline: 'Conoce Las Cartas',
    summary:
      'Lee el valor y el palo de una carta. Luego mira cómo tus dos cartas privadas y las cinco cartas comunitarias forman una mano de Hold’em de cinco cartas.',
    workedExample:
      'Tienes A♣ 4♦. Las cinco cartas comunitarias son A♥ K♠ K♦ 7♣ 2♠. Quédate con tu as, el as de la mesa, los dos reyes y el siete. Tu cuatro y el dos de la mesa quedan fuera de tu mano de cinco cartas.',
    sections: [
      {
        heading: 'Conoce Las Cartas',
        paragraphs: [
          'El póker usa una baraja estándar de 52 cartas. Mira la esquina de una carta. El número o la letra es su valor. El pequeño símbolo es su palo. Di primero el valor y luego el palo.',
          'Q es el valor. ♠ es el palo. Léelos juntos como “reina de picas”.',
        ],
      },
      {
        heading: 'Cómo Leer El Valor De Las Cartas',
        paragraphs: [
          'Hay 13 valores. De menor a mayor son 2, 3, 4, 5, 6, 7, 8, 9, 10, jota, reina, rey y as. El as es el valor más alto. Tiene un segundo papel: en una mano especial también puede contar como la carta más baja, por debajo del dos. El Curso 1.2 te muestra esa mano.',
          'El diez muestra 10 en la carta. Cuando las cartas se escriben, el diez se escribe como T, así que T♣ significa el diez de tréboles.',
          'J = jota. Q = reina. K = rey. A = as. Cada carta con letra tiene un valor más alto que todas las cartas con número.',
        ],
      },
      {
        heading: 'Los Cuatro Palos',
        paragraphs: [
          'Hay cuatro palos, y cada uno de los 13 valores aparece una vez en cada palo: 13 valores por 4 palos dan 52 cartas. Estas cuatro cartas son todas reinas. El palo solo te dice cuál reina tienes. En Hold’em ningún palo vale más que otro, así que estas cuatro reinas son iguales.',
          'Usa las figuras para leer ♠ como picas, ♥ como corazones, ♦ como diamantes y ♣ como tréboles. En una baraja tradicional los corazones y los diamantes son rojos. Fíjate en la forma del símbolo. En el Curso 1.2 aprenderás a reconocer cinco cartas del mismo palo.',
        ],
      },
      {
        heading: 'Tus Cartas Y La Mesa',
        paragraphs: [
          'En Hold’em recibes dos cartas privadas. Las cartas comunitarias forman el tablero. Si la mano continúa, el flop trae tres cartas comunitarias. El turn agrega una y el river otra. Solo entonces se ven las cinco cartas del tablero.',
          'Las cartas comunitarias llegan tres a la vez (el flop), luego una (el turn) y luego una más (el river). Seguirás este reparto paso a paso más adelante en este curso.',
        ],
      },
      {
        heading: 'Arma Una Mano De Exactamente Cinco',
        paragraphs: [
          'Al llegar al river puedes ver siete cartas. Tu mano es la combinación de cinco cartas más fuerte que puedas formar. Puedes usar una, las dos o ninguna de tus cartas privadas. Las otras dos cartas simplemente no cuentan.',
          'Solo el as de tréboles salió de tu mano. Dos ases y dos reyes son las cartas más fuertes aquí, y el siete es más alto que el cuatro o el dos, así que ocupa el quinto lugar. Tu cuatro y el dos de la mesa quedan fuera.',
        ],
      },
      {
        heading: 'Las Manos Suben Por Una Escalera',
        paragraphs: [
          'No todas las manos de cinco cartas son iguales. Las manos de póker se ordenan en una escalera de la más débil a la más fuerte, y gana la mano que está más arriba. Este es el primer escalón: un par, que son dos cartas del mismo valor. Un par le gana a carta alta, la categoría más baja. El Curso 1.2 te enseña toda la escalera, un escalón a la vez.',
          'El nueve de picas y el nueve de corazones tienen el mismo valor, así que forman un par. El rey, el seis y el dos ocupan los otros tres lugares de la mano de cinco cartas.',
        ],
      },
    ],
    keyTakeaways: [
      'Una baraja tiene 52 cartas: 13 valores, del 2 al as, en cada uno de los cuatro palos. El diez se escribe como T. Ningún palo vale más que otro.',
      'Recibes dos cartas privadas y compartes cinco cartas en la mesa. Tu mano son las mejores cinco de esas siete, usando las dos, una o ninguna de tus cartas privadas.',
      'Las manos se ordenan en una escalera de la más débil a la más fuerte. Un par es el primer escalón, y el Curso 1.2 te enseña toda la escalera.',
    ],
    mythBuster: {
      myth: 'Tengo que usar mis dos cartas privadas.',
      truth: 'Tus mejores cinco pueden incluir cero, una o dos cartas privadas.',
    },
    beginnerTrap: 'En la baraja de la Academia, los corazones son rojos y los diamantes azules. Reconoce el palo por el símbolo.',
    proTip: 'Di en voz alta las cinco cartas con las que te quedas, empezando por el valor más alto.',
    quickCheck: {
      prompt: 'Tienes A♣ 4♦. Las cinco cartas comunitarias son A♥ K♠ K♦ 7♣ 2♠. ¿Qué cartas forman tu mano?',
      options: ['Las mejores cinco de las siete cartas', 'Las siete cartas', 'Solo tus dos cartas privadas'],
      feedback: 'Eliges entre siete cartas, dos privadas y cinco comunitarias, y tu mano siempre son las mejores cinco: A♣ A♥ K♠ K♦ 7♣.',
    },
    transferExample: {
      prompt: '¿Qué dos cartas forman el par en Q♣ Q♥ 8♠ 4♦ 2♣?',
      options: ['Las dos reinas', 'Los dos tréboles'],
      explanation: 'Un par necesita dos cartas del mismo valor. Las dos reinas llevan la letra Q.',
      retryExample: 'Mira 5♦ 5♣ K♥ 9♠ 3♦. Los dos cincos forman un par. El cinco y el tres de diamantes comparten palo, pero tienen valores distintos.',
    },
  },

  'how-a-hand-is-won': {
    headline: 'Cómo Se Gana Una Mano',
    summary:
      'Las fichas del centro son el bote. Las ganas si tienes las mejores cinco cartas cuando se muestran las manos, o si eres el último jugador que todavía tiene cartas.',
    workedExample:
      'Tienes una reina. Otra reina aparece entre las cinco cartas comunitarias. Tu par le gana a un rival cuya mejor mano es carta alta.',
    sections: [
      {
        heading: 'Mira Quién Gana Cuando Se Muestran Las Manos',
        paragraphs: [
          'Solo tú puedes usar tus dos cartas privadas. Todos los que siguen jugando pueden usar las cartas del centro. Si quedan dos o más jugadores cuando terminan las apuestas, comparan sus mejores cinco cartas. Esto se llama showdown.',
          'En esa mano tu Q♦ forma pareja con la Q♠ de la mesa, así que tienes un par de reinas. Con K♣ J♦ tu rival solo tiene carta alta. Su carta más alta es el rey. Un par le gana a carta alta, así que ganas el bote.',
        ],
      },
      {
        heading: 'Gana Cuando Todos Los Demás Se Retiran',
        paragraphs: [
          'Apostar es poner fichas en el bote que los demás jugadores deben igualar para seguir jugando. Retirarse (fold) es renunciar a tus cartas y a tu oportunidad de ganar este bote. Imagina que apuestas y el único otro jugador se retira. La mano termina de inmediato. Las fichas del centro son tuyas.',
          'Puedes ganar así antes de que aparezcan las cinco cartas comunitarias, y por lo general no tienes que mostrar tus cartas. A continuación verás de dónde salen las primeras fichas de cada bote.',
        ],
      },
    ],
    keyTakeaways: [
      'En el showdown gana la mano de cinco cartas más fuerte. Las manos iguales se reparten el bote.',
      'Si todos los demás jugadores se retiran, el jugador que queda se lleva el bote.',
    ],
    mythBuster: {
      myth: 'El repartidor siempre reparte todas las cartas comunitarias.',
      truth: 'El reparto se detiene en cuanto queda un solo jugador.',
    },
    beginnerTrap: 'Una vez que te retiras, no puedes reclamar el bote aunque una carta posterior te hubiera ayudado.',
    proTip: 'Empieza cada decisión contando cuántos jugadores todavía tienen cartas frente a ellos.',
    quickCheck: {
      prompt: 'Apuestas y tus dos rivales se retiran. ¿Qué pasa ahora?',
      options: [
        'El repartidor pone una carta comunitaria más.',
        'Te llevas el bote de inmediato.',
        'Debes mostrar un par para ganar el bote.',
      ],
      feedback: 'Eres el único jugador que queda en la mano. El repartidor te entrega el bote sin comparar cartas.',
    },
    transferExample: {
      prompt: 'Tres jugadores ven el flop. Apuestas y un rival se retira. ¿El bote es tuyo?',
      options: ['Sí', 'No'],
      explanation: 'Un rival todavía tiene cartas y debe responder.',
      retryExample: 'Cuatro jugadores ven el turn. Apuestas, dos se retiran y uno iguala. Siguen vivas dos manos, así que el repartidor deja el bote en el centro.',
    },
  },

  'find-button-and-blinds': {
    headline: 'Encuentra El Botón Y Las Ciegas',
    summary:
      'El botón del repartidor indica la posición del repartidor. La primera carta va al primer jugador en sentido horario a partir del botón. En una mesa de tres o más jugadores, los dos asientos siguientes en sentido horario ponen la ciega pequeña y la ciega grande antes de que lleguen las cartas.',
    workedExample:
      'En una mesa de seis jugadores, busca la ciega pequeña un asiento en sentido horario desde el botón. El asiento siguiente pone la ciega grande. Las dos apuestas cuentan para la primera ronda.',
    sections: [
      {
        heading: 'Por Qué Cada Mano Empieza Con Apuestas Obligatorias',
        paragraphs: [
          'Acabas de ver que una mano se juega por el bote. Si nadie tuviera que poner fichas, un jugador podría esperar toda la noche por cartas perfectas sin arriesgar nada. Por eso, antes de repartir las cartas, dos jugadores deben poner cada uno una cantidad fija. Estas apuestas obligatorias se llaman ciegas, porque se ponen antes de que nadie vea una carta. Ellas inician el bote, así que en cada mano hay algo que ganar.',
          'Un disco redondo llamado botón del repartidor (BTN) indica qué asiento es el repartidor en esta mano, aunque la sala tenga un repartidor pagado. Si siguen los mismos jugadores, el botón pasa después de cada mano al jugador de la izquierda, en sentido horario. Así todos se turnan para pagar las ciegas.',
        ],
        bullets: [
          'Botón del repartidor (BTN): indica quién reparte. Con dos jugadores, el botón pone la ciega pequeña y el rival pone la grande.',
          'Ciega pequeña (SB): con tres o más jugadores, el primer asiento en sentido horario desde el botón. Suele ser la mitad de la grande.',
          'Ciega grande (BB): con tres o más jugadores, el segundo asiento en sentido horario desde el botón. Pone la ciega completa.',
          'Los niveles se escriben como ciega pequeña / ciega grande. En una partida 1/2, la ciega pequeña pone 1 ficha y la ciega grande pone 2.',
        ],
        tableHighlight: {
          note: 'BTN marca el asiento del repartidor. SB pone la ciega pequeña. BB pone la ciega grande.',
        },
      },
      {
        heading: 'Tu Ciega Cuenta Para Tu Apuesta',
        paragraphs: [
          'Una ciega es una apuesta real. Las fichas que pusiste ya cuentan como tuyas en la primera ronda de apuestas. Supón que pusiste una ciega grande de 2 fichas y otro jugador sube el precio a 6. Para seguir, igualas los 6, lo que se llama igualar (call), y solo agregas 4 más. Las dos lecciones siguientes recorren las rondas de apuestas y cada acción que puedes tomar.',
        ],
        bullets: [
          'Si todos se retiran hasta la ciega grande, la ciega grande gana el bote sin mostrar cartas.',
          'Si los demás jugadores solo igualan la ciega grande, la ciega grande todavía puede pasar (check, no agregar nada) o subir (raise, poner más). Esta elección se llama la opción de la ciega grande.',
          'Con solo dos jugadores en la mesa, el botón pone la ciega pequeña y el otro jugador pone la ciega grande.',
        ],
      },
      {
        heading: 'Los Antes En Los Torneos',
        paragraphs: [
          'Algunas partidas, sobre todo los torneos, también usan un ante: una cantidad obligatoria extra que va directo al bote. Hoy la mayoría de los torneos usa el ante de ciega grande, en el que la ciega grande paga un ante por toda la mesa en cada mano. A diferencia de una ciega, el ante no cuenta para igualar una apuesta. Con ciegas de 500/1,000 y un ante de 1,000, la ciega grande pone 1,000 por el ante y 1,000 por la ciega.',
        ],
      },
    ],
    keyTakeaways: [
      'En una mesa completa sin cambios de jugadores, el botón se mueve un asiento en sentido horario después de cada mano, así que todos se turnan para pagar las ciegas.',
      'Con tres o más jugadores, la ciega pequeña se sitúa un asiento en sentido horario desde el botón y la ciega grande dos asientos. La ciega grande es la apuesta obligatoria mayor.',
      'Una ciega puesta cuenta para el precio que debes igualar. Un ante no.',
    ],
    mythBuster: {
      myth: 'Una vez que puse mi ciega grande, tengo que seguir jugando la mano para protegerla.',
      truth: 'Las fichas que pusiste ya pertenecen al bote. Cada nueva decisión trata de las fichas que agregarías después, no de las que ya están dentro.',
    },
    beginnerTrap: 'Olvidar poner tu ciega en una mesa en vivo. Con tres o más jugadores, vigila el botón. Cuando está uno o dos asientos a tu derecha, te toca poner una ciega antes de que salgan las cartas.',
    proTip: 'Antes de mirar tus cartas, encuentra el botón y di qué asientos ponen las ciegas. Toma dos segundos y te ayuda a saber cuándo llega tu turno.',
    quickCheck: {
      prompt: 'La ciega grande es 2. Ya la pusiste y alguien sube a 6. ¿Cuántas fichas más pondrías para igualar?',
      options: ['2.', '6.', '4.', '8.'],
      feedback: 'Tus 2 fichas ya cuentan para los 6. Agrega 4 para igualar la apuesta.',
    },
    transferExample: {
      prompt: 'Pusiste una ciega pequeña de 1 ficha y ahora el precio es 8. ¿Cuántas fichas más necesitas para igualar?',
      options: ['7', '8'],
      explanation: 'Tu ficha puesta cuenta. Agrega 8 menos 1.',
      retryExample: 'Pusiste una ciega pequeña de 2 fichas y el primero en subir pone 11. Nueve fichas más llevan tu aporte a 11.',
    },
  },

  'follow-the-deal': {
    headline: 'Sigue El Reparto',
    summary:
      'Primero recibes dos cartas privadas. Luego todos comparten tres cartas llamadas el flop, una más llamada el turn y una última llamada el river. Cada etapa tiene una ronda de apuestas.',
    workedExample:
      'Empieza con dos cartas en tu mano y ninguna en el centro. Reparte tres al centro, luego una y luego otra. Esas cartas comunitarias son el flop, el turn y el river.',
    sections: [
      {
        heading: 'Cuatro Rondas De Apuestas, Llamadas Calles',
        paragraphs: [
          'Una vez puestas las ciegas, la mano pasa por cuatro rondas de apuestas, llamadas calles. La primera ocurre antes de que aparezca cualquier carta comunitaria. Cada una de las otras tres empieza cuando se ponen boca arriba nuevas cartas comunitarias.',
        ],
        bullets: [
          'Preflop: se dan dos cartas por jugador, una por vez, desde la izquierda del botón. Se apuesta desde la izquierda de la ciega grande.',
          'Flop: se ponen boca arriba tres cartas comunitarias. La segunda ronda empieza con el primer jugador activo a la izquierda del botón.',
          'Turn: el repartidor pone boca arriba una carta comunitaria más, y ya son cuatro. Sigue la tercera ronda de apuestas.',
          'River: el repartidor pone boca arriba la quinta y última carta comunitaria. Sigue la ronda final de apuestas. Si después de ella siguen dos o más jugadores, muestran sus manos en el showdown.',
        ],
        cards: {
          caption: 'El flop es Q♠ 9♦ 4♠. El turn es el 2♣. El river es el 8♥. Las tres cartas del flop abren una sola ronda de apuestas. El turn y el river abren una ronda cada uno.',
        },
      },
      {
        heading: 'Por Qué El Repartidor Quema Una Carta',
        paragraphs: [
          'Antes del flop, del turn y del river, el repartidor aparta la carta superior boca abajo. Es la carta quemada. Si alguien vio una marca en esa carta durante las apuestas, la marca no le indica qué carta saldrá en la mesa.',
        ],
        bullets: [
          'Una mano que llega al river usa tres cartas quemadas, una antes del flop, una antes del turn y una antes del river.',
          'Deja las cartas quemadas boca abajo. Mirar qué cartas comunitarias habrían salido tras terminar una mano antes de tiempo se llama rabbit hunting. Muchas salas lo prohíben.',
        ],
      },
      {
        heading: '¿Cuándo Termina Una Ronda De Apuestas?',
        paragraphs: [
          'Si todos pasan, termina la ronda. Tras una apuesta, quienes sigan en la mano deben responder a la última acción e igualar la apuesta o estar all-in, con todas sus fichas en juego. Quien va all-in por menos todavía puede ganar la parte que cubrió.',
          'Una mano también puede terminar antes, en cualquier calle, cuando todos los jugadores menos uno se retiran. Ese jugador gana el bote y no se reparten más cartas. A continuación aprenderás las cinco acciones que puedes elegir cuando es tu turno.',
        ],
      },
    ],
    keyTakeaways: [
      'Las cuatro calles son el preflop (dos cartas privadas), el flop (tres cartas comunitarias), el turn (la cuarta) y el river (la quinta).',
      'La ronda puede terminar con aportes distintos si alguien está all-in.',
      'Una mano puede terminar en cualquier calle cuando todos los demás se retiran.',
    ],
    mythBuster: {
      myth: 'Quemar una carta cambia tus probabilidades de recibir la carta que quieres.',
      truth: 'Una carta quemada no se ve, igual que cualquier otra carta que queda en la baraja. No hace que ninguna carta sea más o menos probable.',
    },
    beginnerTrap: 'Esperar ayuda después del river. El river es la última carta. Si tu mano no está hecha para entonces, no va a mejorar, así que juzga la mano que realmente tienes.',
    proTip: 'Cada vez que aparezca una nueva carta comunitaria, detente y di qué cambió: ¿emparejó una carta de la mesa, agregó una tercera carta de un palo o completó una serie de valores? Ese hábito te ayuda a ver la mejor mano en el showdown.',
    quickCheck: {
      prompt: 'Hay tres cartas comunitarias en la mesa después del flop. ¿Cuántas salen en el turn?',
      options: [
        'Una carta comunitaria más.',
        'Dos cartas comunitarias más.',
        'Tres cartas comunitarias más.',
        'Una carta privada más por jugador.',
      ],
      feedback: 'El flop trae tres cartas comunitarias, el turn agrega la cuarta y el river agrega la quinta.',
    },
    transferExample: {
      prompt: 'Hay cuatro cartas comunitarias boca arriba después del turn. ¿Cuántas aparecen en el river?',
      options: ['Dos', 'Una'],
      explanation: 'El river agrega una carta y la mesa llega a cinco.',
      retryExample: 'Después de una carta quemada, el repartidor pone el flop de tres cartas. La siguiente quemada va antes de una carta de turn. Una quemada más va antes de una carta de river.',
    },
  },

  'the-five-actions': {
    headline: 'Pasar, Apostar, Igualar, Subir O Retirarse',
    summary:
      'Si nadie ha apostado en esta ronda, puedes pasar (check) para ceder la acción o apostar fichas. Frente a una apuesta, puedes igualar (call) para cubrirla, subir (raise) el precio o retirarte (fold) con tus cartas.',
    workedExample:
      'Enfrentas una apuesta de 6 fichas y no has puesto nada en esta ronda. Para seguir al precio actual, iguala 6. Si nadie hubiera apostado, podrías pasar gratis.',
    sections: [
      {
        heading: 'Cuando Nadie Ha Apostado Todavía',
        paragraphs: [
          'Cuando es tu turno, hazte primero una pregunta. ¿Alguien puso en esta ronda una apuesta que yo no he igualado? Si no, tienes dos opciones.',
        ],
        bullets: [
          'Pasar (check): no pones nada y cedes el turno al siguiente jugador. Sigues en la mano. En una mesa en vivo, da un toque en la mesa o di "paso".',
          'Apostar (bet): abres las apuestas de esta calle. En Hold’em sin límite, desde el flop la apuesta mínima es una ciega grande. Si te queda menos, puedes apostar todas tus fichas.',
        ],
      },
      {
        heading: 'Cuando Alguien Ha Apostado',
        paragraphs: [
          'En cuanto hay una apuesta que no has igualado, ya no puedes pasar. Antes del flop la ciega grande cuenta como esa apuesta, así que el primer jugador en actuar en el preflop debe igualar, subir o retirarse.',
        ],
        bullets: [
          'Retirarse (fold): renuncias a tus cartas. No pones nada más, y las fichas que ya pusiste se quedan en el bote.',
          'Igualar (call): pones justo lo necesario para igualar la apuesta actual. Igualar solo la ciega grande antes del flop se llama limpear (limp).',
          'Subir (raise): igualas la apuesta y agregas más, así que todos los demás deben poner más para seguir. Una subida tiene un tamaño mínimo, que el Curso 1.3 te enseña a calcular. En Hold’em sin límite lo máximo que puedes subir son todas tus fichas.',
        ],
      },
      {
        heading: 'No Te Retires Cuando Pasar Es Gratis',
        paragraphs: [
          'Si puedes pasar, retirarte es tirar una mano a cambio de nada. Un ejemplo común: todos solo igualan la ciega grande, y la ciega grande se retira en lugar de pasar. Pasar le habría mostrado el flop gratis.',
          'Pasar no te deja fuera de la ronda. Si alguien apuesta después de que pasas, la acción vuelve a ti y puedes igualar, subir o retirarte.',
        ],
        bullets: [
          'Pasar primero y luego subir cuando alguien apuesta se llama check-raise (pasar y subir). Está permitido en salas, torneos y juegos en línea.',
          'Di «subo a 20» antes de mover las fichas. Si dices «igualo» primero, te comprometes a igualar. Si subes sin hablar, coloca todo el importe de una vez. Igualar en silencio y luego añadir más fichas es una apuesta en cadena (string bet).',
        ],
      },
    ],
    keyTakeaways: [
      'Nadie ha apostado en esta ronda: puedes pasar o apostar.',
      'Frente a una apuesta, puedes retirarte o igualar. Puedes subir si aún tienes derecho a hacerlo y a un rival le quedan fichas para responder.',
      'Di tu acción con claridad antes de mover fichas. Lo que dices te obliga.',
    ],
    mythBuster: {
      myth: 'Hacer check-raise es de mala educación o va contra las reglas.',
      truth: 'El check-raise está permitido en salas, torneos y juegos en línea. Una partida casera privada podría prohibirlo, así que pregúntale al anfitrión si no estás seguro.',
    },
    beginnerTrap: 'Decir "igualo" cuando querías subir. En una mesa en vivo lo que dices te obliga: una vez que dices "igualo", no puedes agregar fichas para convertirlo en subida.',
    proTip: 'Antes de tocar tus fichas, di una frase clara: "paso", "apuesto 15", "igualo", "subo a 40" o "me retiro". Hablar claro evita la mayoría de los errores de principiante en una mesa en vivo.',
    quickCheck: {
      prompt: 'Nadie ha apostado en esta ronda. Quieres conservar tu mano sin poner fichas. ¿Qué acción tomas?',
      options: ['Pasar.', 'Igualar.', 'Subir.', 'Retirarte.'],
      feedback: 'Pasar cede la acción y conservas tu mano. Igualar significa cubrir una apuesta que enfrentas.',
    },
    transferExample: {
      prompt: 'Un rival apuesta 6. ¿Puedes pasar para seguir sin pagar?',
      options: ['No', 'Sí'],
      explanation: 'Frente a una apuesta, para seguir debes igualar o hacer una subida legal.',
      retryExample: 'En el flop actúas primero y pasas. Tu rival apuesta 9. Cuando vuelve la acción, igualar cuesta 9, y no puedes pasar por segunda vez.',
    },
  },

  // ─── CURSO 1.2: LA ESCALERA DE MANOS ───────────────────────────────────────
  'spot-a-pair': {
    headline: 'Reconoce Un Par',
    summary:
      'Dos cartas del mismo valor forman un par. Cualquier par le gana a carta alta, doble par le gana a un par y trío le gana a doble par.',
    workedExample:
      'Compara un par de treses con carta alta de as. Empieza por la categoría de la mano. El par gana aunque el as sea la carta suelta más alta.',
    sections: [
      {
        heading: 'Las Cuatro Manos Más Comunes',
        paragraphs: [
          'En la lección 1 viste que las manos suben por una escalera, con el par un escalón por encima de carta alta. Este curso te enseña cada escalón de esa escalera para que puedas juzgar cualquier showdown. Empieza por las cuatro manos que formarás con más frecuencia.',
          'Toda mano de póker tiene exactamente cinco cartas. Cuando tu mano es un par, las otras tres cartas siguen contando. Esas cartas sobrantes se llaman kickers (cartas de desempate), y pueden decidir un showdown ajustado.',
        ],
        bullets: [
          'Carta alta (la más débil): sin par, sin escalera y sin color. Se nombra por su carta más alta: A♠ K♦ J♣ 8♥ 4♠ es carta alta de as.',
          'Un par: dos cartas del mismo valor más tres kickers. Q♠ Q♥ A♦ 9♣ 5♠ es un par de reinas.',
          'Doble par: dos pares distintos más un kicker. K♠ K♦ 7♣ 7♥ A♠ es reyes y sietes con kicker de as.',
          'Trío (la más fuerte de las cuatro): tres cartas del mismo valor más dos kickers. 8♠ 8♦ 8♣ A♥ T♠ es trío de ochos.',
        ],
        cards: {
          caption: 'Tus tres ochos le ganan al doble par del rival, reyes y sietes. Las próximas páginas te enseñan las dos manos.',
        },
      },
      {
        heading: 'Set O Trips: Dos Nombres Para El Trío',
        paragraphs: [
          'Con una pareja de mano (dos cartas privadas del mismo valor) como 8♠ 8♦, un tercer ocho en la mesa te da un set. La mesa muestra un solo ocho, así que a los demás jugadores les cuesta ver tu mano.',
          'Tienes A♠ 8♦ y el flop es 8♥ 8♣ 5♠. Tu rival tiene K♣ 8♠. Ambos tienen trips. Por ahora ganas porque tu kicker es un as y el suyo es un rey. El turn y el river aún pueden cambiar el resultado.',
        ],
        bullets: [
          'Set: un par en tu mano más una carta igual en la mesa.',
          'Trips: una carta en tu mano más un par en la mesa.',
          'Entre dos tríos gana el de valor más alto: trío de nueves le gana a trío de ochos.',
        ],
      },
    ],
    keyTakeaways: [
      'De la más débil a la más fuerte: carta alta, un par, doble par, trío.',
      'Compara primero la categoría de la mano. Un par de doses (2-2-6-4-3) le gana a carta alta de as y rey (A-K-Q-J-9).',
      'Un set y unos trips son ambos un trío. Un set es más difícil de detectar para los demás jugadores.',
    ],
    mythBuster: {
      myth: 'Carta alta de as y rey le gana a un par pequeño como los doses porque el as y el rey son cartas más altas.',
      truth: 'Cualquier par, incluso un par de doses, le gana a toda mano de carta alta, incluida as, rey, reina, jota, nueve.',
    },
    beginnerTrap: 'Llamar a una mano "tres pares". Una mano tiene solo cinco cartas, así que si ves tres pares entre tus siete cartas, solo cuentan los dos pares más altos y un kicker.',
    proTip: 'Siempre que la mesa muestre un par, revisa si otro jugador podría tener trío o algo mejor antes de confiar en tu propia mano.',
    quickCheck: {
      prompt: 'Un jugador tiene un par de doses. El otro tiene carta alta de as. ¿Quién gana?',
      options: [
        'El jugador con el par.',
        'El jugador con el as.',
        'El jugador con más fichas.',
        'Se reparten el bote.',
      ],
      feedback: 'Compara primero las categorías de mano. Incluso el par más pequeño le gana a una mano cuya mejor categoría es carta alta.',
    },
    transferExample: {
      prompt: 'Tu mejor mano es un par de treses. Tu rival tiene carta alta de rey. ¿Quién gana?',
      options: ['Tu rival', 'Tú'],
      explanation: 'Incluso el par más pequeño le gana a cualquier mano de carta alta.',
      retryExample: 'Un par de cuatros le gana a un rival con carta alta de as y reina. Compara el par con la categoría de carta alta antes de comparar valores sueltos.',
    },
  },

  'stronger-hands': {
    headline: 'Reconoce Las Manos Más Fuertes',
    summary:
      'Una escalera usa cinco valores seguidos. Un color usa cinco cartas del mismo palo. Un full house combina tres de un valor con dos de otro.',
    workedExample:
      'Un jugador tiene cinco corazones. Otro tiene cinco valores consecutivos de palos mezclados. El color le gana a la escalera.',
    sections: [
      {
        heading: 'Las Seis Manos Más Fuertes',
        paragraphs: [
          'Por encima del trío hay seis manos más fuertes. La última es un caso especial. La escalera real es la escalera de color más alta posible.',
        ],
        bullets: [
          'Escalera: cinco valores seguidos de palos mezclados. 9♠ 8♦ 7♣ 6♥ 5♠ es una escalera al nueve. Gana la de carta más alta.',
          'Color: cinco cartas del mismo palo que no van en orden. A♥ J♥ 9♥ 5♥ 2♥ es un color al as. Aquí los corazones son rojos y los diamantes azules. En una baraja tradicional ambos son rojos. Fíjate en el símbolo. Compara primero la carta más alta, luego la siguiente, hasta la quinta.',
          'Full house: tres de un valor más dos de otro. K♠ K♦ K♣ 6♥ 6♠ es full de reyes con seises: di primero el valor del trío y luego el del par. Compara primero la parte del trío.',
          'Póker, también llamado cuatro iguales (quads): las cuatro cartas de un valor más un kicker, como en J♠ J♥ J♦ J♣ A♠. La baraja tiene una jota de cada palo, así que el póker usa todas.',
          'Escalera de color: cinco cartas seguidas, todas del mismo palo, como en 8♦ 7♦ 6♦ 5♦ 4♦. Es escalera y color en las mismas cinco cartas, así que le gana al póker.',
          'Escalera real: la escalera de color al as, como en A♠ K♠ Q♠ J♠ T♠. Ninguna mano le gana.',
        ],
        cards: {
          caption: 'Tu escalera al diez (T♠ 9♦ 8♣ 7♥ 6♠) le gana al trío de reyes del rival.',
        },
      },
      {
        heading: 'Cómo Comparar Dos Full House O Dos Colores',
        paragraphs: [
          'Con dos full house, compara primero la parte del trío. 9-9-9-2-2 (full de nueves con doses) le gana a 8-8-8-A-A (full de ochos con ases), aunque los ases sean más altos que los doses. El par solo importa cuando los dos jugadores comparten el mismo trío.',
          'Dos jugadores pueden tener color a la vez cuando hay tres o más cartas de un palo en la mesa. Compara la carta más alta de cada color de cinco cartas, luego la segunda más alta, y así hasta la quinta.',
        ],
        bullets: [
          'Un color siempre le gana a una escalera.',
          'Un full house siempre le gana a un color. Cuando la mesa muestra un par, el full house se vuelve posible.',
        ],
      },
    ],
    keyTakeaways: [
      'De la más débil a la más fuerte: escalera, color, full house, póker, escalera de color, escalera real.',
      'Un color siempre le gana a una escalera, y un full house siempre le gana a un color.',
      'En un full house, el valor del trío decide primero al ganador (7-7-7-2-2 le gana a 6-6-6-A-A).',
    ],
    mythBuster: {
      myth: 'Una escalera le gana a un color porque cinco números seguidos parecen más difíciles de conseguir.',
      truth: 'Entre las manos de cinco cartas de una baraja de 52, sin contar las escaleras de color, hay 10,200 formas de formar una escalera, pero solo 5,108 formas de formar un color. El color es más raro, así que vale más.',
    },
    beginnerTrap: 'Tener color en una mesa emparejada como Q♥ 9♥ 9♣ 4♥ 2♠ y apostarlo todo sin notar que un jugador con Q-9 o 9-4 tiene full house, que le gana a todo color.',
    proTip: 'Practica decir toda la escalera desde arriba hasta que te salga sola: escalera real, escalera de color, póker, full house, color, escalera, trío, doble par, un par, carta alta.',
    quickCheck: {
      prompt: 'Un jugador forma una escalera. El otro forma un color. ¿Qué mano gana?',
      options: [
        'La escalera.',
        'La que tenga un corazón.',
        'El color.',
        'La que usó las dos cartas privadas.',
      ],
      feedback: 'Un color son cinco cartas del mismo palo. Vale más que una escalera, que son cinco valores consecutivos.',
    },
    transferExample: {
      prompt: 'En el showdown una mano es full house y la otra es color. ¿Cuál gana?',
      options: ['Full house', 'Color'],
      explanation: 'Tres de un valor y dos de otro forman un full house, que vale más que un color.',
      retryExample: 'En mesas emparejadas, compara las manos completas. Tres reyes más dos jotas le ganan a cualquier color de cinco corazones que no forme también escalera de color.',
    },
  },

  'best-five-cards': {
    headline: 'Elige Tus Mejores Cinco Cartas',
    summary:
      'En Hold’em, elige las mejores cinco cartas entre tus dos cartas privadas y las cinco de la mesa. Pueden contar las dos, una o ninguna de tus cartas privadas.',
    workedExample:
      'Las cartas comunitarias son diez, jota, reina, rey y as de palos mezclados. Puedes usar esa escalera aunque tus dos cartas sean un tres y un cuatro.',
    sections: [
      {
        heading: 'Usar Dos, Una O Ninguna Carta Privada',
        paragraphs: [
          'En Hold’em tu mano son las mejores cinco cartas de siete, elegidas entre tus dos cartas privadas y las cinco de la mesa. Las otras dos cartas simplemente no cuentan.',
          'Puedes usar las dos cartas privadas con tres de la mesa, una carta privada con cuatro de la mesa, o ninguna carta privada. Usar las cinco cartas de la mesa se llama jugar la mesa. Otros juegos de póker exigen un número fijo de cartas privadas, pero Hold’em no.',
        ],
        bullets: [
          'Dos cartas privadas: tienes K♠ Q♠ con J♠ 9♠ 2♠ 7♦ 4♣. Usas K♠ Q♠ con J♠ 9♠ 2♠ para un color al rey.',
          'Una carta privada: tienes A♥ 3♦ con K♥ 9♥ 6♥ 2♥ Q♣. Usas solo A♥ con K♥ 9♥ 6♥ 2♥ para un color al as. Tu 3♦ no juega.',
          'Ninguna carta privada: tienes 5♣ 4♣ con A♠ K♦ Q♥ J♣ T♠. La mesa misma es una escalera al as. Juegas la mesa y repartes el bote con quien no pueda superarla.',
        ],
        cards: {
          caption: 'Tu color al as le gana al color al rey del rival. Cuenta tus cinco corazones: as, rey, nueve, seis y dos.',
        },
      },
      {
        heading: 'Atención A Mesas Con Cuatro Del Mismo Palo O Cuatro Seguidas',
        paragraphs: [
          'Cuando hay cuatro cartas de un palo en la mesa, como en K♥ 9♥ 6♥ 2♥ Q♣, cualquier jugador con un solo corazón tiene color. No necesitas dos corazones en tu mano.',
          'Del mismo modo, cuando hay cuatro valores seguidos en la mesa, como en 9-8-7-6-2, un solo diez o un solo cinco forma escalera.',
        ],
        bullets: [
          'Cuatro corazones en la mesa más un corazón en tu mano forman un color.',
          'Con cinco corazones en la mesa, compara los mejores cinco corazones que puede usar cada jugador. Revisa también si alguien puede formar escalera de color.',
          'Cuando juegas la mesa, igual muestras tus cartas en el showdown para reclamar tu parte. Solo repartes el bote si nadie puede superar la mesa.',
        ],
      },
    ],
    keyTakeaways: [
      'Tu mano de Hold’em son las mejores cinco de siete cartas, usando dos, una o ninguna de tus cartas privadas.',
      'Una carta privada puede completar un color con cuatro comunitarias de su palo o una escalera si con otras cuatro forma cinco valores consecutivos.',
      'Si las cinco cartas de la mesa son tu mejor mano, juegas la mesa. Sigue en la mano y muestra para reclamar tu parte.',
    ],
    mythBuster: {
      myth: 'Tienes que usar al menos una de tus cartas privadas para formar una mano.',
      truth: 'En Hold’em puedes usar dos, una o ninguna de tus cartas privadas.',
    },
    beginnerTrap: 'Tirar tus cartas en el showdown con una mesa como A♣ K♦ Q♥ J♠ T♣ porque "solo tienes 4-2". La mesa es tu escalera, y acabas de renunciar a tu parte del bote.',
    proTip: 'En cada river, identifica en silencio tus cinco mejores cartas antes de apostar o igualar, para no leer mal nunca una mesa con cuatro del mismo palo o cuatro seguidas.',
    quickCheck: {
      prompt: 'Las cinco cartas comunitarias forman una escalera al as de palos mezclados. Tus cartas privadas no la mejoran. ¿Qué puedes usar?',
      options: [
        'Exactamente una carta privada.',
        'Las cinco cartas comunitarias.',
        'Las dos cartas privadas siempre.',
        'Solo cuatro cartas comunitarias.',
      ],
      feedback: 'Hold’em te deja usar cero, una o dos cartas privadas para formar tu mejor mano de cinco cartas.',
    },
    transferExample: {
      prompt: 'La mesa es A♣ K♦ Q♥ J♠ 10♣. Tienes 8♦ 2♥. ¿Cuántas cartas privadas juegan?',
      options: ['Dos', 'Cero'],
      explanation: 'Las cinco cartas comunitarias ya forman la escalera más alta. Hold’em te permite usar las cinco.',
      retryExample: 'La mesa es 9♠ 9♥ 9♦ 9♣ A♣. Con 6♦ 3♥, los cuatro nueves y el as de la mesa ya son tus mejores cinco. Tus dos cartas propias quedan fuera.',
    },
  },

  'break-a-tie': {
    headline: 'Desempata',
    summary:
      'Compara las mejores cinco cartas de cada jugador. Con pares iguales, compara en orden las cartas restantes más altas. Con doble par, compara primero el par más alto, luego el par más bajo y luego el kicker. Las manos de cinco cartas idénticas se reparten el bote.',
    workedExample:
      'Tú y otro jugador tienen un par de reinas. Tu siguiente mejor carta es un as y la suya es un rey. El as rompe el empate.',
    sections: [
      {
        heading: 'Compara La Siguiente Carta Más Alta',
        paragraphs: [
          'Si los dos jugadores tienen el mismo par, compara la siguiente carta más alta de cada mano de cinco cartas. Esa carta lateral se llama kicker. Gana el jugador con el kicker más alto. Si esos coinciden, compara el siguiente.',
        ],
        bullets: [
          'Par de reinas + as le gana a par de reinas + rey.',
        ],
        cards: {
          caption: 'Los dos jugadores tienen un par de reinas. Tu as le gana a su rey como primer kicker.',
        },
      },
      {
        heading: 'Cuando Las Dos Manos Son Iguales',
        paragraphs: [
          'Compara primero las categorías. Si la categoría y los cinco valores coinciden, los jugadores se reparten el bote. Los palos nunca rompen un empate.',
          'Si un bote repartido no se puede dividir en partes iguales, la ficha sobrante va al primer jugador empatado en sentido horario desde el botón.',
        ],
        cards: {
          caption: 'Los dos jugadores usan los pares de la mesa y un kicker de as, así que se reparten el bote.',
        },
      },
    ],
    keyTakeaways: [
      'Compara la siguiente carta más alta cuando los pares coinciden.',
      'Si las dos manos de cinco cartas coinciden, se reparte el bote. Los palos nunca rompen un empate.',
    ],
    mythBuster: {
      myth: 'Cuando dos jugadores tienen la misma mano de cinco cartas, las picas le ganan a los corazones para romper el empate.',
      truth: 'Los palos nunca rompen empates en Hold’em. Solo decide una carta más alta dentro de las mejores cinco; las manos de cinco cartas idénticas se reparten el bote.',
    },
    beginnerTrap: 'No compares solo el par; revisa también las cartas restantes.',
    proTip: 'Al practicar, compara primero el par. Si hay empate, compara los tres kickers de mayor a menor.',
    quickCheck: {
      prompt: 'Los dos jugadores tienen un par de reinas. Uno tiene un as como carta lateral más alta y el otro un rey. ¿Quién gana?',
      options: [
        'El jugador con el rey.',
        'El jugador con el as.',
        'El que tiene la reina de picas.',
        'Siempre se reparten si sus pares coinciden.',
      ],
      feedback: 'Cuando los pares coinciden, compara las cartas restantes de la más alta a la más baja. Aquí el as rompe el empate.',
    },
    transferExample: {
      prompt: 'La mesa es 10♣ 10♦ A♠ 5♥ 2♣. Tienes 8♣ 4♣ y tu rival tiene 7♥ 6♥. ¿Quién gana el showdown?',
      options: ['Ganas tú', 'Se reparten el bote'],
      explanation: 'Las dos manos usan los dieces y el as. Tu ocho le gana al siete del rival en el siguiente kicker.',
      retryExample: 'Con 7♠ 7♦ K♥ 5♣ 2♠, Q♦ 3♣ le gana a J♠ 10♥. Las dos manos empiezan con los sietes y el rey, y luego la reina le gana a la jota.',
    },
  },

  'where-an-ace-fits': {
    headline: 'Dónde Encaja El As',
    summary:
      'Un as puede cerrar diez, jota, reina, rey, as o abrir as, dos, tres, cuatro, cinco. Una escalera no puede dar la vuelta del rey al as y al dos.',
    workedExample:
      'Tienes A-3 con una mesa 5-4-2-K-9. Tus cinco cartas en orden son A-2-3-4-5. Un rival con 6-3 puede usar la misma mesa para formar 2-3-4-5-6 y ganar.',
    sections: [
      {
        heading: 'La Escalera Más Alta Y La Más Baja',
        paragraphs: [
          'En una escalera, el as puede ir por encima del rey o por debajo del dos. Nunca puede conectar el rey con el dos.',
          'Arriba está A-K-Q-J-T, la escalera más alta, a menudo llamada Broadway. Abajo está 5-4-3-2-A, llamada escalera al cinco (wheel), donde el as vale uno. La wheel es una escalera al cinco, no una escalera al as, así que 6-5-4-3-2 (escalera al seis) le gana.',
        ],
        bullets: [
          'Broadway: A-K-Q-J-T, la escalera más alta. El as juega alto.',
          'Wheel: 5-4-3-2-A, la escalera más baja. El as juega bajo, así que la mano es una escalera al cinco.',
          'No se da la vuelta: K-A-2-3-4 y Q-K-A-2-3 no son escaleras. Son solo carta alta de as.',
        ],
        cards: {
          caption: 'Formas la wheel (5-4-3-2-A), pero gana la escalera al seis del rival (6-5-4-3-2).',
        },
      },
      {
        heading: 'Dos Preguntas Más Sobre Escaleras',
        paragraphs: [
          'Compara una wheel de picas con una de corazones de otro reparto. Ambas son escaleras de color al cinco. Valen lo mismo porque los palos nunca rompen empates. Las dos superan a una escalera al cinco de palos mezclados.',
          '¿Seis cartas seguidas le ganan a una escalera de cinco? Una mano siempre tiene solo cinco cartas, así que usa las cinco más altas de la serie. Con 8-7-6-5-2 en la mesa y 9-4 en tu mano, tu mano es una escalera al nueve, 9-8-7-6-5.',
          'Una wheel más que debes conocer. Cuando las cinco cartas de una wheel son del mismo palo, la mano ya no es solo una escalera. Es una escalera de color, que le gana al póker y a todas las manos por debajo.',
        ],
        bullets: [
          'A♠ 2♠ 3♠ 4♠ 5♠ es una escalera de color, a veces llamada steel wheel.',
          'Q-K-A-2-3 nunca cuenta como escalera. Una escalera se detiene en el as en cualquiera de los dos extremos.',
        ],
      },
    ],
    keyTakeaways: [
      'Broadway (A-K-Q-J-T) es la escalera más alta; la wheel (5-4-3-2-A) es la más baja.',
      'Como el as vale uno en la wheel, cualquier escalera al seis (6-5-4-3-2) le gana.',
      'Las series que dan la vuelta, como Q-K-A-2-3, no son escaleras en Hold’em.',
    ],
    mythBuster: {
      myth: 'A-2-3-4-5 le gana a 6-5-4-3-2 porque contiene un as, y K-A-2-3-4 cuenta como escalera.',
      truth: 'En A-2-3-4-5 el as vale uno, lo que la convierte en una escalera al cinco que pierde contra 6-5-4-3-2. Las escaleras que dan la vuelta, como K-A-2-3-4, no existen.',
    },
    beginnerTrap: 'Con 5-4-2-K-9, tu A-3 forma una wheel. Un seis solo no puede ganarle. Compara 6-8, al que le falta un tres, con 6-3, que forma una escalera al seis.',
    proTip: 'Si la mesa cambia a 5-4-3-2-K, los cuatro valores bajos son compartidos. Ahora un rival puede formar una escalera más alta con solo un seis.',
    quickCheck: {
      prompt: 'Un as, un dos, un tres, un cuatro y un cinco. ¿A qué carta llega esta escalera?',
      options: [
        'Al cinco.',
        'Al as.',
        'Al cuatro.',
        'No puede ser escalera.',
      ],
      feedback: 'En esta secuencia el as juega bajo. Una escalera al seis le gana.',
    },
    transferExample: {
      prompt: 'Tienes A-2 con 3-4-5-9-K de palos mezclados. Un rival tiene 6-7. ¿Quién tiene la escalera más alta?',
      options: ['Tú', 'El rival'],
      explanation: 'Tu as juega bajo para una escalera al cinco. El rival juega 3-4-5-6-7 para una escalera al siete.',
      retryExample: 'Tienes A-4 con 2-3-5-8-Q de palos mezclados. Tu escalera al cinco pierde contra un rival que usa 4-6 para una escalera al seis.',
    },
  },

  // ─── CURSO 1.3: FICHAS, STACKS Y FORMATOS ──────────────────────────────────
  'count-your-chips': {
    headline: 'Cuenta Tus Fichas',
    summary:
      'Tu stack son las fichas que tienes frente a ti. Para compararlo entre mesas distintas, divide tu stack entre la ciega grande.',
    workedExample:
      'Tienes 40 fichas y la ciega grande es 2. Tu stack es de 20 ciegas grandes: 40 dividido entre 2.',
    sections: [
      {
        heading: 'Cuenta Las Fichas Que Tienes',
        paragraphs: [
          'Tu stack es cada ficha que tienes frente a ti. Suma el valor impreso en cada ficha. Los colores cambian de una sala a otra, así que revisa el número o pregúntale al repartidor.',
        ],
        chips: [
          { label: 'Blanca (1)' },
          { label: 'Roja (5)' },
          { label: 'Verde (25)' },
        ],
      },
      {
        heading: 'Mide Tu Stack En Ciegas Grandes',
        paragraphs: [
          'Conociste la ciega grande, la apuesta obligatoria mayor, en el Curso 1.1. Divide tu stack entre la ciega grande para ver cuántas ciegas grandes tienes. Ese número sirve para comparar stacks en cualquier mesa.',
        ],
        bullets: [
          '40 fichas ÷ una ciega grande de 2 fichas = 20 ciegas grandes.',
          '200 fichas en 1/2 son 100 ciegas grandes; 500 fichas en 25/50 son solo 10.',
        ],
      },
    ],
    keyTakeaways: [
      'Tu stack son las fichas que puedes jugar.',
      'Tamaño del stack en ciegas grandes = tu total de fichas ÷ la ciega grande.',
    ],
    mythBuster: {
      myth: 'Tener 500 fichas siempre significa que tienes un stack más profundo que alguien con 200 fichas en otra mesa.',
      truth: 'Un conteo de fichas dice poco sin la ciega grande. Quinientas fichas en una mesa de 25/50 son solo 10 ciegas grandes, mientras que 200 fichas en una mesa de 1/2 son 100 ciegas grandes.',
    },
    beginnerTrap: 'No compares totales de fichas sin revisar la ciega grande.',
    proTip: 'Revisa el valor impreso antes de contar una ficha.',
    quickCheck: {
      prompt: 'Tienes 60 fichas. La ciega grande es de 3 fichas. ¿Cuántas ciegas grandes tienes?',
      options: [
        '3 ciegas grandes.',
        '20 ciegas grandes.',
        '57 ciegas grandes.',
        '180 ciegas grandes.',
      ],
      feedback: 'Divide tus fichas entre la ciega grande actual. Sesenta dividido entre tres es veinte.',
    },
    transferExample: {
      prompt: 'La ciega grande es de 4 fichas. ¿Cuánto vale un stack de 48 fichas en ciegas grandes?',
      options: ['12', '48'],
      explanation: 'Divide tu stack entre la ciega grande. 48 ÷ 4 = 12.',
      retryExample: 'Con 75 fichas y una ciega grande de 5, cada grupo de 5 es una ciega grande. Tu stack contiene 15 de esos grupos.',
    },
  },

  'read-a-stack': {
    headline: 'Lee Un Stack De Un Vistazo',
    summary:
      'Cuenta una columna de fichas, multiplica por el número de columnas iguales y suma las fichas sueltas. Revisa primero el valor impreso de cada ficha.',
    workedExample:
      'Una pila tiene veinte fichas de 5 cada una. Una pila igual y dos fichas sueltas de 5 cada una suman 42 fichas con un valor total de 210.',
    sections: [
      {
        heading: 'Pilas De Veinte',
        paragraphs: [
          'En la mayoría de las salas, jugadores y repartidores apilan las fichas en columnas de 20. Veinte encaja bien con todos los valores de ficha comunes, así que en cuanto sabes qué altura tiene una columna de 20, puedes contar un stack contando columnas en vez de fichas sueltas.',
          'Revisa el valor de las fichas de una columna, multiplica por 20 y luego suma las fichas sueltas.',
        ],
        bullets: [
          'Una columna de 20 fichas blancas de 1 = 20.',
          'Una columna de 20 fichas rojas de 5 = 100, la columna más común en las partidas en vivo.',
          'Una columna de 20 fichas verdes de 25 = 500.',
          'Una columna de 20 fichas negras de 100 = 2,000.',
        ],
        chips: [
          { label: '20 rojas (de 5) = 100' },
          { label: '4 verdes (de 25) = 100' },
        ],
      },
      {
        heading: 'Lee También Los Otros Stacks',
        paragraphs: [
          'Antes de apostar, mira los stacks de los demás jugadores que siguen en la mano. Nadie puede perder en una mano más que las fichas con las que la empezó, ni ganarle más que eso a un mismo rival, así que un stack pequeño frente a ti limita lo que realmente está en juego. Una lección posterior de este curso muestra cómo funciona eso cuando un jugador apuesta todas sus fichas.',
          'Smarter.Poker usa créditos de juego, nunca dinero real, así que puedes practicar la lectura de stacks durante cientos de manos antes de sentarte en una partida en vivo.',
        ],
        bullets: [
          'Mantén tus fichas de mayor valor visibles al frente de tu stack cuando juegues en vivo.',
          'Pide que las fichas queden a la vista. En torneos, puedes solicitar un recuento exacto cuando te toca actuar y te enfrentas a un all-in.',
        ],
      },
    ],
    keyTakeaways: [
      'Verifica las denominaciones de tu mesa. En este ejemplo, 20 rojas = 100, 20 verdes = 500, 20 negras = 2,000.',
      'Cuenta las columnas, multiplica por el valor de la columna y luego suma las fichas sueltas.',
      'Revisa los otros stacks de la mano antes de apostar.',
    ],
    mythBuster: {
      myth: 'Tienes que arriesgar dinero real desde el principio para aprender cómo funciona el póker.',
      truth: 'Practicar con créditos de juego te permite aprender las reglas, el ritmo de una mano y la lectura de stacks sin arriesgar nada.',
    },
    beginnerTrap: 'Armar torres desiguales de 13 o 17 fichas en una mesa en vivo. Son lentas de contar, para ti y para cualquiera que intente leer tu stack.',
    proTip: 'Practica en casa apilar columnas de 20 con un juego de fichas barato, para que tus manos conozcan el movimiento antes de tu primera partida en vivo.',
    quickCheck: {
      prompt: 'Tienes veinte fichas de 5 cada una y dos más de 25 cada una. ¿Cuánto vale el stack?',
      options: ['22.', '100.', '150.', '250.'],
      feedback: 'La primera pila vale 100. Las dos fichas más grandes agregan otros 50.',
    },
    transferExample: {
      prompt: 'Tienes tres fichas de 25 y cuatro fichas de 5. ¿Cuántas fichas de valor suman?',
      options: ['95', '80'],
      explanation: 'Tres por 25 son 75. Cuatro por 5 agregan otros 20.',
      retryExample: 'Dos fichas de 10 cada una y seis de 1 cada una suman un valor de 20 + 6 = 26.',
    },
  },

  'size-a-legal-raise': {
    headline: 'Calcula Una Subida Legal',
    summary:
      'En Hold’em sin límite, una subida completa aumenta el precio al menos en el tamaño de la última apuesta o subida completa. El repartidor puede decirte el mínimo antes de que actúes.',
    workedExample:
      'La ciega grande es 2 y un jugador sube a 6. El aumento fue de 4. Una resubida completa debe agregar al menos 4 más, así que el nuevo total es de al menos 10.',
    sections: [
      {
        heading: 'La Subida Legal Más Pequeña',
        paragraphs: [
          'En Hold’em sin límite puedes subir hasta todas las fichas que tienes, pero hay un piso para la subida más pequeña. Una subida completa debe añadir al menos el importe de la última apuesta o subida completa de la ronda.',
          'Para calcular la subida mínima completa, suma el último aumento completo a la apuesta actual. Doblar la apuesta actual puede dar un resultado incorrecto.',
        ],
        bullets: [
          'La apuesta mínima después del flop es una ciega grande, o 2 en una partida 1/2. Quien tenga menos puede ir all-in.',
          'Antes del flop, con ciegas de 1/2, el primero en subir la pone en 10. Esa subida agregó 8 a la ciega grande de 2.',
          'Así que la resubida más pequeña es a 10 + 8 = 18 fichas, no a 20.',
          'Después del flop, el jugador A apuesta 10 y el jugador B sube a 35, un aumento de 25. La resubida más pequeña del jugador C es a 35 + 25 = 60, no a 70.',
        ],
        chips: [
          { label: 'Ciega grande: 2 fichas' },
          { label: 'Subida a 10 fichas' },
          { label: 'Resubida mínima: 18 fichas' },
        ],
      },
      {
        heading: 'Cuando Un Jugador Va All-In Por Menos',
        paragraphs: [
          'Ir all-in significa poner todas las fichas que te quedan, y la siguiente lección lo explica por completo. Si puedes subir pero te faltan fichas para una subida completa, puedes ir all-in. Supón que un jugador tiene solo 13 fichas y va all-in sobre la subida de 10 fichas. Eso agrega solo 3, no 8 completas.',
          'Con las reglas estándar de las salas, un all-in menor que una subida completa no reabre las apuestas para los jugadores que ya actuaron. Si todos los demás solo igualan los 13, el jugador que subió a 10 puede igualar los 3 extra o retirarse, pero no puede volver a subir.',
        ],
        bullets: [
          'Para ir all-in por más de lo que cuesta igualar, debes tener derecho a subir.',
          'Varios all-ins cortos pueden reabrir la acción si el aumento total desde tu última acción alcanza una subida completa.',
          'El botón de subida mínima muestra el total legal.',
        ],
      },
    ],
    keyTakeaways: [
      'Después del flop, la apuesta completa más pequeña es una ciega grande.',
      'Total de la subida mínima = apuesta actual + el importe de la última apuesta completa o del último incremento completo en esta calle. Con una ciega grande de 2 y una subida a 10, la resubida más pequeña es a 18, no a 20.',
      'Si puedes subir, puedes ir all-in por menos de una subida completa. Comprueba el aumento total que afronta cada jugador.',
    ],
    mythBuster: {
      myth: 'Una subida mínima siempre significa duplicar la apuesta anterior.',
      truth: 'Duplicar solo funciona cuando la última apuesta fue la primera de la ronda (una apuesta de 10 se puede subir a 20). Una vez que hubo una subida completa, suma su aumento: después de que 2 se sube a 10, un aumento de 8, la resubida más pequeña es a 18.',
    },
    beginnerTrap: 'Poner una subida demasiado pequeña en una mesa en vivo. Si te quedan fichas, según lo que anuncies y las fichas que muevas, el crupier te pedirá completar la subida mínima o considerará que igualaste.',
    proTip: 'En una mesa en vivo, si quieres la subida más pequeña y no estás seguro de la cantidad, di "subida mínima" con claridad. El repartidor calculará el total legal.',
    quickCheck: {
      prompt: 'La ciega grande es 2 y alguien sube a 6. ¿A cuánto es la resubida completa más pequeña?',
      options: ['10.', '8.', '12 es siempre el mínimo.', '6.'],
      feedback: 'La última subida aumentó el precio en 4. Suma 4 al precio actual de 6.',
    },
    transferExample: {
      prompt: 'La ciega grande es 4. Alguien sube a 12. ¿Cuál es el total de la resubida completa mínima?',
      options: ['20', '24'],
      explanation: 'La subida agregó 8, así que otra subida completa debe agregar al menos 8 a 12.',
      retryExample: 'Una ciega grande de 5 enfrenta una subida de apertura a 15. Ese aumento es de 10, así que la resubida completa más pequeña es a 25.',
    },
  },

  'what-all-in-means': {
    headline: 'Qué Significa All-In',
    summary:
      'All-in significa poner tus fichas restantes. Solo puedes ganar las fichas igualadas contra tu aporte. Las apuestas adicionales de otros jugadores forman un bote secundario aparte.',
    workedExample:
      'Te quedan 8 fichas. Dos rivales ponen 20 cada uno y tú igualas all-in por 8. Tus 8 y 8 de cada rival forman un bote principal de 24 fichas. Las otras 24 van a un bote secundario.',
    sections: [
      {
        heading: 'Solo Puedes Apostar Lo Que Tienes Frente A Ti',
        paragraphs: [
          'El póker se juega con la regla de table stakes (lo que hay en la mesa). Solo puedes apostar las fichas que tenías en la mesa cuando empezó la mano. Nadie puede sacar dinero del bolsillo a mitad de una mano, y nadie puede sacarte de una mano apostando más de lo que tienes.',
          'Si una apuesta es mayor que tu stack, puedes igualar all-in por lo que te quede. En una mano entre dos jugadores, el stack más pequeño fija lo máximo que cualquiera de los dos puede ganar o perder. Esto se llama stack efectivo. Si tienes 200 fichas y tu rival tiene 60, el stack efectivo es 60, y tus otras 140 fichas no están en riesgo.',
        ],
        bullets: [
          'Stack efectivo: el menor de los dos stacks en una mano entre dos jugadores.',
          'Una vez que estás all-in, no tomas más acciones. Tu mano llega al showdown a menos que todos los demás se retiren.',
          'Si apuestas más de lo que cualquier rival puede igualar, la parte que nadie igualó vuelve a ti.',
        ],
      },
      {
        heading: 'Bote Principal Y Botes Secundarios',
        paragraphs: [
          'Ahora tres jugadores van all-in. El jugador A tiene 50 fichas, el jugador B tiene 150 y el jugador C tiene 150.',
          'Paso 1, el bote principal: cada jugador pone tanto como el stack más pequeño, 50 cada uno, para 150 fichas. Los tres jugadores pueden ganarlo.',
          'Paso 2, el bote secundario: B y C ponen 100 más cada uno, para 200 fichas. Solo B y C pueden ganarlo, porque a A no le quedaban fichas para igualarlo.',
        ],
        bullets: [
          'Bote principal, 150 fichas: A, B o C pueden ganarlo.',
          'Bote secundario, 200 fichas: solo B o C pueden ganarlo.',
          'En el showdown, el repartidor resuelve primero el bote secundario y al final el bote principal.',
        ],
        chips: [
          { label: 'Bote principal = 150 (A, B, C)' },
          { label: 'Bote secundario = 200 (solo B y C, se resuelve primero)' },
        ],
      },
      {
        heading: 'Por Qué El Bote Secundario Va Primero',
        paragraphs: [
          'Supón que A muestra póker, B tiene color y C tiene doble par. El repartidor compara primero a B y C por el bote secundario: el color de B gana los 200. Luego viene el bote principal: el póker de A le gana al color de B y gana los 150.',
          'Resolver de afuera hacia adentro significa que nadie tira una mano que todavía podría ganar un bote secundario.',
        ],
        bullets: [
          'Paga primero los botes secundarios, empezando por el que tiene menos jugadores, y al final el bote principal.',
          'Si el jugador all-in muestra una mano que no puedes superar, conserva tus cartas. Todavía puedes ganar el bote secundario.',
        ],
      },
    ],
    keyTakeaways: [
      'Solo puedes apostar las fichas que tienes frente a ti. Si no puedes igualar una apuesta, puedes igualar all-in por lo que tienes.',
      'De cada rival solo puedes ganar tanto como pusiste. Las fichas extra entre stacks más grandes forman un bote secundario.',
      'El repartidor resuelve primero el bote secundario y al final el bote principal.',
    ],
    mythBuster: {
      myth: 'Si tienes menos fichas que la apuesta, debes retirarte o conseguir más dinero.',
      truth: 'La regla de table stakes te protege: igualas all-in con lo que tienes y todavía puedes ganar el bote principal.',
    },
    beginnerTrap: 'Tirar tus cartas por frustración cuando el jugador all-in muestra una mano fuerte. Todavía podrías ganarle al otro jugador y llevarte el bote secundario.',
    proTip: 'Cuando un stack corto ya está all-in, cualquier apuesta adicional igualada entre los stacks más grandes va al bote secundario. Antes de apostar, pregúntate por cuál bote estás jugando.',
    quickCheck: {
      prompt: 'Pones tus últimas 8 fichas. Dos rivales ponen 20 cada uno. ¿Qué fichas puedes ganar?',
      options: [
        'Las 48 fichas.',
        'El bote principal de 24 fichas.',
        'Solo tus propias 8 fichas.',
        'Solo el bote secundario de 24 fichas.',
      ],
      feedback: 'Cada jugador aporta 8 al bote principal. Solo los otros dos jugadores compiten por las fichas extra que pusieron.',
    },
    transferExample: {
      prompt: 'Tres jugadores ponen 5, 12 y 12. ¿Qué bote puede ganar el jugador de 5 fichas?',
      options: ['Las 29 fichas', 'El bote principal de 15 fichas'],
      explanation: 'Cinco fichas igualadas de cada jugador suman 15. Solo los stacks más profundos se disputan las otras 14.',
      retryExample: 'Tres jugadores aportan 4, 9 y 9. Todos pueden ganar el bote principal de 12 fichas. Solo los dos que pusieron 9 pueden ganar los 10 restantes.',
    },
  },

  'choose-a-game-format': {
    headline: 'Elige Un Formato De Juego',
    summary:
      'Las partidas de cash te dejan entrar o salir entre manos. Los torneos te mantienen jugando por un puesto final mientras suben las ciegas.',
    workedExample:
      'En una partida de cash, puedes irte después de una mano con tus fichas. En un torneo, sigues hasta que te eliminan o termina el evento.',
    sections: [
      {
        heading: '¿Partida De Cash O Torneo?',
        paragraphs: [
          'Revisa el tipo de partida antes de sentarte. Te dice cuánto tiempo puedes jugar y cuánto valen tus fichas.',
        ],
        bullets: [
          'Partida de cash: las ciegas no cambian. Tus fichas conservan su valor y puedes irte entre manos.',
          'Torneo: las ciegas suben con el tiempo. Los premios dependen del puesto final, y las fichas de torneo no se pueden cambiar.',
        ],
      },
      {
        heading: 'Antes De Entrar',
        paragraphs: [
          'Elige un formato que se ajuste al tiempo que tienes. Smarter.Poker usa créditos de juego, no apuestas con dinero real. A continuación, el Curso 1.4 muestra por qué tu asiento también importa.',
        ],
      },
    ],
    keyTakeaways: [
      'Las partidas de cash tienen ciegas fijas; los torneos suben las ciegas.',
      'Las fichas de cash conservan su valor; los premios de torneo dependen de tu puesto final.',
      'Revisa el formato y la estructura de ciegas antes de entrar.',
    ],
    mythBuster: {
      myth: 'Las partidas de cash y los torneos se juegan exactamente igual porque los dos usan las reglas de Hold’em.',
      truth: 'En cash las ciegas son fijas y puedes irte entre manos. En torneo las ciegas suben con un reloj y los premios dependen del puesto final, lo que cambia algunas decisiones.',
    },
    beginnerTrap: 'No supongas que las ciegas de un torneo se quedan igual.',
    proTip: 'Elige un formato que se ajuste al tiempo que tienes.',
    quickCheck: {
      prompt: 'Quieres irte después de tu próxima mano y llevarte tus fichas restantes. ¿Qué formato te conviene?',
      options: [
        'Una partida de cash.',
        'Un torneo que sigue en curso.',
        'Cualquier formato, si se lo pides al repartidor.',
        'Ningún formato lo permite.',
      ],
      feedback: 'Las fichas de cash conservan su valor cuando te vas. En un torneo, tu puesto final determina el premio.',
    },
    transferExample: {
      prompt: 'Empiezas un torneo con 1,500 fichas. Te quedan 900 fichas. ¿Puedes cambiarlas por dinero si te retiras del torneo?',
      options: ['Sí', 'No'],
      explanation: 'Las fichas de torneo miden tu stack. Los premios siguen las reglas de pago del torneo.',
      retryExample: 'Un jugador de torneo con 3,000 fichas de torneo pide canjear la mitad en la caja. Esas fichas representan un stack de torneo. El premio depende de la tabla de pagos.',
    },
  },

  // ─── CURSO 1.4: ASIENTOS Y POSICIÓN ────────────────────────────────────────
  'find-your-seat': {
    headline: 'Encuentra Tu Asiento',
    summary:
      'Usa el botón del repartidor como punto de referencia. Los asientos cambian de nombre cuando el botón se mueve en sentido horario, aunque todos sigan en la misma silla.',
    workedExample:
      'Encuentra el botón del repartidor. En una mesa de seis jugadores, el asiento justo antes de él en sentido horario es el cutoff. Cuando el botón avanza un asiento, los nombres de los asientos también avanzan.',
    sections: [
      {
        heading: 'Seis Nombres De Asiento En Una Mesa De Seis',
        paragraphs: [
          'El nombre de tu asiento depende de dónde te sientas respecto al botón del repartidor, no del número impreso en tu lugar. Dónde te sientas respecto al botón se llama tu posición. El botón avanza un asiento en sentido horario (hacia la izquierda) después de cada mano, así que el nombre de tu asiento cambia en cada mano aunque nunca te muevas.',
          'Ya conoces tres asientos del Curso 1.1, el botón y las dos ciegas. Una mesa para seis jugadores, a menudo llamada 6-max, tiene seis nombres de asiento. Las próximas páginas los muestran en el orden en que actúan antes del flop.',
        ],
        bullets: [
          '1. Under the gun (UTG): el primer asiento en sentido horario después de la ciega grande. Actúa primero antes del flop.',
          '2. Hijack (HJ): dos asientos a la derecha del botón.',
          '3. Cutoff (CO): un asiento a la derecha del botón, así que actúa justo antes del botón.',
          '4. Botón (BTN): actúa al final en el flop, el turn y el river.',
          '5. Ciega pequeña (SB): un asiento a la izquierda del botón. Pone la ciega pequeña y actúa primero después del flop.',
          '6. Ciega grande (BB): dos asientos a la izquierda del botón. Pone la ciega grande y actúa al final antes del flop.',
        ],
        tableHighlight: {
          note: 'Orden 6-max antes del flop: UTG, HJ, CO, BTN, SB, BB.',
        },
      },
      {
        heading: 'Mesas De Nueve Jugadores',
        paragraphs: [
          'Muchas mesas en vivo tienen nueve jugadores, lo que se llama mesa completa (full ring). No necesitas un mapa nuevo. Los últimos cinco asientos conservan sus nombres (hijack, cutoff, botón, ciega pequeña y ciega grande), y tres asientos extra se ubican entre el under the gun y el hijack: UTG+1, UTG+2 y el lojack (LJ).',
        ],
        bullets: [
          'Posición temprana: UTG, UTG+1 y UTG+2.',
          'Posición media: lojack y hijack.',
          'Posición tardía: cutoff y botón.',
          'Las ciegas: ciega pequeña y ciega grande.',
        ],
        tableHighlight: {
          note: 'Una mesa de nueve jugadores agrega UTG+1, UTG+2 y el lojack antes del hijack. Los últimos cinco asientos conservan sus nombres.',
        },
      },
    ],
    keyTakeaways: [
      'El nombre de tu asiento depende de dónde está el botón, y cambia en cada mano.',
      'Asientos 6-max en orden antes del flop: UTG, HJ, CO, BTN, SB, BB.',
      'Una mesa de nueve jugadores agrega UTG+1, UTG+2 y el lojack entre el UTG y el hijack.',
    ],
    mythBuster: {
      myth: 'El número de asiento impreso en tu lugar (asiento 1, asiento 5, asiento 9) decide tu posición.',
      truth: 'Solo tu distancia al botón, que se mueve, decide tu posición. En una mesa de seis jugadores, el jugador que está under the gun en esta mano tendrá el botón tres manos después.',
    },
    beginnerTrap: 'Contar desde el asiento 1 en lugar de desde el botón. Encuentra primero el botón: el cutoff está un asiento a su derecha, el hijack a dos y el lojack a tres; la ciega pequeña está un asiento a su izquierda y la ciega grande a dos.',
    proTip: 'Al comienzo de cada mano, encuentra el botón y di el nombre de tu asiento antes de mirar tus cartas. Más adelante en este curso verás por qué tu asiento cambia qué cartas vale la pena jugar.',
    quickCheck: {
      prompt: 'En una mesa de seis jugadores, ¿qué asiento está justo antes del botón del repartidor en sentido horario?',
      options: [
        'El cutoff.',
        'La ciega pequeña.',
        'La ciega grande.',
        'El propio botón.',
      ],
      feedback: 'En sentido horario estos asientos son cutoff, botón, ciega pequeña y luego ciega grande.',
    },
    transferExample: {
      prompt: 'Hay seis jugadores sentados. ¿Qué asiento está justo después del cutoff en sentido horario?',
      options: ['Ciega grande', 'Botón'],
      explanation: 'Aquí el orden es cutoff, botón, ciega pequeña, ciega grande.',
      retryExample: 'Nora tiene el botón del repartidor. Luis se sienta justo antes de Nora en sentido horario y es el cutoff. Cuando Nora pasa el botón, Luis ya no tiene ese nombre de asiento.',
    },
  },

  'whose-turn-is-it': {
    headline: '¿De Quién Es El Turno?',
    summary:
      'Antes del flop empieza a la izquierda de la ciega grande. Después, avanza en sentido horario desde el botón. Salta a quienes se retiraron o están all-in.',
    workedExample:
      'En una mesa de seis jugadores, el jugador que sigue a la ciega grande actúa primero antes del flop. Si todos siguen en la mano, la ciega pequeña actúa primero en el flop.',
    sections: [
      {
        heading: 'Antes Del Flop Y Después',
        paragraphs: [
          'Los jugadores nuevos suelen preguntar por qué la ciega grande actúa al final antes del flop, pero casi al principio después.',
          'Antes del flop, las dos ciegas ya tienen fichas puestas, así que la acción empieza con el jugador siguiente, el under the gun, y avanza en sentido horario. La ciega grande actúa al final.',
          'Del flop en adelante, nadie tiene una apuesta obligatoria frente a sí. En el flop, el turn y el river, la acción empieza con el primer jugador que sigue en la mano en sentido horario desde el botón: primero la ciega pequeña, luego la ciega grande y al final el botón.',
        ],
        bullets: [
          'Antes del flop: UTG, HJ, CO, BTN, SB, BB.',
          'Flop, turn y river: SB, BB, UTG, HJ, CO, BTN.',
          'Salta a quien se retiró o está all-in. Si la ciega pequeña se retira, empieza la grande si puede actuar.',
          'Con solo dos jugadores, el botón pone la ciega pequeña, actúa primero antes del flop y actúa al final después del flop.',
        ],
        tableHighlight: {
          note: 'Después del flop la ciega pequeña actúa primero y el botón actúa al final.',
        },
      },
      {
        heading: 'Cómo Evitar Actuar Fuera De Turno',
        paragraphs: [
          'En el flop, avanza en sentido horario desde el botón hasta el primer jugador con cartas y fichas para apostar. Espera tu turno antes de pasar, apostar o incluso acercar la mano a tus fichas.',
        ],
        bullets: [
          'Antes del flop, empieza a contar desde la ciega grande.',
          'Después del flop, empieza a contar desde el botón.',
          'Si puede actuar, el botón juega al final de la primera vuelta. Una subida puede dar lugar a otra vuelta.',
        ],
      },
    ],
    keyTakeaways: [
      'En una partida normal con dos ciegas, la acción antes del flop empieza a la izquierda de la ciega grande. La ciega grande cierra la primera vuelta.',
      'En el flop, el turn y el river, la acción empieza a la izquierda del botón, y el botón actúa al final de la primera vuelta si sigue en la mano con fichas.',
      'Encuentra el botón en cuanto cae el flop para nunca actuar fuera de turno.',
    ],
    mythBuster: {
      myth: 'Quien subió antes del flop tiene que actuar primero en el flop.',
      truth: 'La subida preflop no determina el orden en el flop. Después del flop siempre empieza con el primer jugador que sigue en la mano a la izquierda del botón.',
    },
    beginnerTrap: 'Subir desde el botón antes del flop, ver que la ciega grande iguala y luego apostar en el flop antes de que la ciega grande haya actuado. Después del flop, la ciega grande va primero.',
    proTip: 'Cuando estás en el botón y cae el flop, mantén las manos quietas hasta que te toque actuar.',
    quickCheck: {
      prompt: 'En una mesa de seis jugadores, todos siguen en la mano para el flop. ¿Quién actúa primero en el flop?',
      options: [
        'El botón del repartidor.',
        'El último jugador que subió.',
        'La ciega pequeña.',
        'El jugador con el stack más grande.',
      ],
      feedback: 'Después del flop, la acción empieza con el primer jugador que sigue en la mano en sentido horario desde el botón. En esta mano es la ciega pequeña.',
    },
    transferExample: {
      prompt: 'Tres jugadores ven el flop. La ciega pequeña se retiró antes. La ciega grande todavía tiene cartas. ¿Quién actúa primero?',
      options: ['Ciega grande', 'Botón'],
      explanation: 'Empieza en sentido horario después del botón y salta los asientos que se retiraron.',
      retryExample: 'El botón, el cutoff y la ciega pequeña llegan al turn. La ciega pequeña actúa primero. Si la ciega pequeña se hubiera retirado en el flop, empezaría el cutoff.',
    },
  },

  'why-acting-last-helps': {
    headline: 'Por Qué Ayuda Actuar Al Final',
    summary:
      'Cuando alguien actúa antes que tú, ves si pasa o apuesta. Esa información extra puede ayudarte a elegir tu siguiente jugada.',
    workedExample:
      'Estás en el botón. Un rival te pasa en el flop. Ahora sabes que puedes ver el turn sin poner fichas si pasas detrás.',
    sections: [
      {
        heading: 'Lo Que Te Da Actuar Al Final',
        paragraphs: [
          'Imagina piedra, papel o tijera donde tu rival tiene que mostrar su elección un segundo antes de que tú elijas. Actuar al final después del flop te da una versión más pequeña de esa ventaja.',
          'Cuando actúas después de tu rival, estás en posición (IP). Ves si pasa o apuesta, y cuánto, antes de decidir. Cuando actúas primero, estás fuera de posición (OOP) y debes decidir sin esa información.',
        ],
        bullets: [
          'Ves la acción del otro jugador antes de elegir la tuya.',
          'Si pasa, tú también puedes pasar y ver la siguiente carta gratis.',
          'Con una mano mediana, puedes mantener el bote pequeño pasando detrás.',
          'Con una mano fuerte, ves si apuesta antes de decidir cuánto poner.',
        ],
        tableHighlight: {
          note: 'El botón siempre está en posición después del flop. El cutoff está en posición contra todos excepto el botón.',
        },
      },
      {
        heading: 'Mismas Cartas, Distinto Asiento',
        paragraphs: [
          'Q♠ J♠ son las mismas dos cartas en cualquier asiento. Son más fáciles de jugar en el botón, donde actúas al final después del flop, que en la ciega pequeña, donde actúas primero en el flop, el turn y el river en una mesa de seis.',
          'Así que la pregunta nunca es solo "¿cuáles son mis cartas?". Es "¿cuáles son mis cartas, y voy a actuar antes o después de los demás jugadores?".',
        ],
        bullets: [
          'En posición: actúas después de tu rival en el flop, el turn y el river.',
          'Fuera de posición: actúas antes que tu rival.',
          'La posición es relativa: el cutoff está en posición contra el UTG, pero fuera de posición contra el botón.',
        ],
      },
    ],
    keyTakeaways: [
      'En posición significa actuar después de tu rival en el flop, el turn y el river.',
      'Actuar al final te deja ver un pase o una apuesta antes de decidir, tomar cartas gratis y mantener botes pequeños.',
      'Fuera de posición debes decidir primero, así que ahí quieres manos más fuertes.',
    ],
    mythBuster: {
      myth: 'Una buena mano se juega igual desde cualquier asiento.',
      truth: 'Las mismas dos cartas son más fáciles de jugar bien cuando actúas al final después del flop. Tu asiento cambia cuánto vale una mano.',
    },
    beginnerTrap: 'Igualar muchas subidas desde la ciega pequeña porque cuesta media ciega grande menos. El pequeño ahorro te deja actuando primero en cada calle posterior.',
    proTip: 'Cuando no estés seguro de si jugar una mano, deja que la posición desempate: inclínate a jugar cuando vayas a actuar al final, y a retirarte cuando vayas a actuar primero.',
    quickCheck: {
      prompt: 'Solo quedan dos jugadores en el flop. Tu rival te pasa. ¿Qué puedes hacer para ver el turn sin apostar?',
      options: [
        'Igualar el pase.',
        'Pasar detrás.',
        'Retirarte.',
        'Poner otra ciega.',
      ],
      feedback: 'Actúas al final. Si tú también pasas, la ronda termina y se reparte el turn.',
    },
    transferExample: {
      prompt: 'Actúas al final en el turn y tu rival apuesta. ¿Puedes pasar para ver el river?',
      options: ['Sí', 'No'],
      explanation: 'Solo puedes pasar detrás cuando nadie ha apostado en esta ronda.',
      retryExample: 'Tu rival te pasa en el river y tú estás en el botón. Puedes pasar detrás para ir al showdown. Si apuesta 7, seguir cuesta al menos 7.',
    },
  },

  'play-from-the-button': {
    headline: 'Juega Desde El Botón',
    summary:
      'Después del flop, el botón actúa al final siempre que sigue en la mano. Las ciegas a menudo tienen que actuar antes que los demás jugadores.',
    workedExample:
      'El botón y la ciega grande ven un flop juntos. La ciega grande debe decidir primero. El botón ve esa decisión antes de actuar.',
    sections: [
      {
        heading: 'Qué Asientos Ganan Más',
        paragraphs: [
          'En una mesa de seis, el botón tiene la mejor posición después del flop. Le sigue el cutoff. Incluso los jugadores ganadores suelen perder fichas en las ciegas.',
          '¿Cómo pueden los buenos jugadores perder en las ciegas? Cada mano en la ciega grande empieza con 1 ciega grande ya pagada. Un jugador que se retirara en cada ciega grande perdería 100 ciegas grandes por cada 100 manos en ese asiento. Elegir cuándo defender puede reducir esa pérdida.',
        ],
        bullets: [
          'Botón: no paga ciega y actúa al final en cada calle después del flop. El mejor asiento.',
          'Cutoff: después del flop, solo el botón puede actuar después de él. El segundo mejor asiento.',
          'Ciega pequeña: paga 1 en una partida 1/2 y actúa primero en el flop, el turn y el river.',
          'Ciega grande: paga una ciega grande completa y actúa antes que todos excepto la ciega pequeña después del flop, pero actúa al final antes del flop.',
        ],
        tableHighlight: {
          note: 'El botón actúa al final después del flop. Las ciegas pagan apuestas obligatorias y actúan antes.',
        },
      },
      {
        heading: 'Por Qué Esto Te Quita Presión',
        paragraphs: [
          'Retirarte de tu ciega grande varias veces seguidas puede sentirse como perder. La racha por sí sola dice poco. Evalúa cada decisión según tus cartas, el precio y los rivales que quedan.',
          'Tu ventaja viene de jugar más manos desde el cutoff y el botón, tener cuidado en los asientos tempranos y no meter más fichas desde las ciegas solo porque ya pagaste.',
        ],
        bullets: [
          'Retirar una mano débil como ocho y tres en la ciega grande no cuesta nada extra. Jugarla puede costar muchas más fichas más adelante en la mano.',
          'Espera con ganas tus manos en el cutoff y el botón. Ahí es donde puedes jugar más manos y ganar las ciegas.',
        ],
      },
    ],
    keyTakeaways: [
      'Con tres o más jugadores, el botón suele ser el asiento más rentable porque no paga ciega y actúa al final después del flop.',
      'Incluso los jugadores fuertes pierden fichas con el tiempo en la ciega pequeña y la ciega grande por las apuestas obligatorias y por actuar pronto.',
      'Los jugadores ganadores ganan más desde el cutoff y el botón y pierden lo menos posible en las ciegas.',
    ],
    mythBuster: {
      myth: 'Los jugadores ganadores obtienen ganancia desde todos los asientos, incluidas las ciegas.',
      truth: 'Como empiezas media ciega grande abajo en la ciega pequeña y una ciega grande completa abajo en la ciega grande, incluso los jugadores fuertes pierden fichas ahí. Ganan perdiendo menos de lo que cuestan las ciegas y ganando en posición tardía.',
    },
    beginnerTrap: 'Pelear cada ciega grande con manos débiles como reina y cinco solo para protegerla, convirtiendo un costo de 1 ciega grande en una pérdida mucho mayor.',
    proTip: 'Con tres o más jugadores, en la ciega pequeña actuarás primero en cada calle después del flop. Como principiante, juega menos manos desde ahí que desde el botón.',
    quickCheck: {
      prompt: 'El botón y la ciega grande son los únicos jugadores que ven el flop. ¿Quién actúa al final?',
      options: [
        'El botón.',
        'La ciega grande.',
        'Quien tenga más fichas.',
        'Quien igualó antes del flop.',
      ],
      feedback: 'En esta situación la ciega grande actúa primero después del flop. El botón ve esa decisión antes de actuar.',
    },
    transferExample: {
      prompt: 'El cutoff y el botón llegan al river. ¿Quién actúa primero?',
      options: ['Cutoff', 'Botón'],
      explanation: 'El botón actúa al final después del flop cuando todavía tiene cartas.',
      retryExample: 'Solo el hijack y el cutoff llegan al turn, después de que el botón se retiró. El hijack actúa primero y luego el cutoff.',
    },
  },

  'hands-by-position': {
    headline: 'Elige Manos Según La Posición',
    summary:
      'Cuando muchos jugadores todavía esperan para actuar, empieza con cartas más fuertes. Si todos se retiran hasta ti cerca del botón, menos jugadores pueden desafiar tu subida.',
    workedExample:
      'Supón que todos se retiraron hasta ti en el botón. Solo quedan las dos ciegas. Desde el asiento más temprano de una mesa de seis jugadores, todavía estarían esperando cinco jugadores.',
    sections: [
      {
        heading: 'Más Jugadores Detrás De Ti Exigen Una Mano Más Fuerte',
        paragraphs: [
          'Antes del flop, los jugadores que actúan después de ti todavía pueden igualar o subir. Dos cosas mejoran a medida que tu asiento se acerca al botón.',
          'Primero, quedan menos jugadores detrás de ti. Desde el primer asiento de una mesa de seis jugadores, quedan cinco jugadores por actuar y cualquiera de ellos puede tener una mano fuerte. En el botón, solo quedan las dos ciegas.',
          'Segundo, si subes en el botón y la ciega grande iguala, actúas al final en el flop. Si subes en posición temprana y el botón iguala, el botón actúa después de ti.',
        ],
        bullets: [
          'Asientos tempranos: juega menos manos, y solo las más fuertes.',
          'Asientos tardíos, sobre todo el cutoff y el botón: puedes jugar más manos cuando todos los anteriores se retiraron.',
          'Ejemplo: rey y nueve de distinto palo suele ser para retirarse desde el primer asiento de una mesa de seis jugadores, pero es una subida razonable en el botón cuando todos se retiran hasta ti.',
        ],
        tableHighlight: {
          note: 'Cuanto más cerca del botón esté tu asiento, más manos puedes jugar cuando todos los anteriores se retiran.',
        },
      },
      {
        heading: 'Fase 1 Completa',
        paragraphs: [
          'Esta es la última lección de la Fase 1. Ya puedes leer cada carta, nombrar la mejor mano de cinco cartas, seguir una mano de las ciegas al showdown, elegir una acción legal, contar un stack en ciegas grandes, calcular una subida legal, separar el bote principal de los botes secundarios y nombrar cada asiento.',
          'Exactamente qué manos jugar desde cada asiento es un tema propio, y la Fase 3 lo enseña con tablas de manos iniciales. Primero, haz el Examen Final de la Fase 1 para ganar tu insignia Table Ready. Luego la Fase 2 te enseña las palabras, las reglas y los modales de una mesa de póker real.',
        ],
        bullets: [
          'Antes de cada mano: encuentra primero tu asiento y luego mira tus cartas.',
          'Practica todo lo de la Fase 1 en las mesas de Smarter.Poker, donde juegas con créditos de juego, nunca con dinero real.',
        ],
      },
    ],
    keyTakeaways: [
      'Revisa tu asiento antes de decidir si vale la pena jugar tus cartas.',
      'Cuantos más jugadores queden por actuar detrás de ti, más fuerte debe ser tu mano.',
      'La Fase 3 convierte esta idea en tablas de manos iniciales para cada asiento.',
    ],
    mythBuster: {
      myth: 'Si una mano es lo bastante buena para jugarla en el botón, es lo bastante buena para jugarla desde cualquier asiento.',
      truth: 'Un rey y un nueve de distinto palo pueden ser una buena subida en el botón con solo dos jugadores detrás, pero desde un asiento temprano a menudo chocan con reyes más fuertes en manos de los jugadores que aún deben actuar.',
    },
    beginnerTrap: 'Mirar primero tus cartas, entusiasmarte con cualquier as o cualquier rey y subir desde un asiento temprano sin notar cuántos jugadores todavía actúan detrás de ti.',
    proTip: 'Crea un hábito desde el primer día: en cada mano, encuentra el botón y di el nombre de tu asiento ("estoy under the gun", "estoy en el cutoff") antes de mirar tus cartas.',
    quickCheck: {
      prompt: '¿Por qué puedes considerar más manos iniciales en el botón después de que todos los anteriores se retiraron?',
      options: [
        'Tus cartas privadas ahora valen más.',
        'Puedes ver el flop antes de elegir.',
        'Solo quedan por actuar las dos ciegas.',
        'Las dos ciegas deben igualar.',
      ],
      feedback: 'Quedan menos jugadores que podrían tener una mano fuerte. Si alguien iguala, el botón además actúa al final después del flop.',
    },
    transferExample: {
      prompt: 'Todos se retiran hasta el botón en una mesa de seis jugadores. ¿Cuántos jugadores todavía pueden desafiar una subida de apertura?',
      options: ['Cinco', 'Dos'],
      explanation: 'Solo la ciega pequeña y la ciega grande todavía tienen decisiones.',
      retryExample: 'En una mesa de seis jugadores el cutoff abre primero. El botón y las dos ciegas todavía están detrás: tres jugadores pueden igualar o subir.',
    },
  },
});
