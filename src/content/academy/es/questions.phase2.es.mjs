/**
 * POKER ACADEMY, PHASE 2 GRADED QUESTIONS IN SPANISH
 * ===========================================================================
 * Spanish text for every graded question whose review lesson is in Phase 2:
 * the Course 2.1 to 2.4 quizzes (course-2-*), the Phase 2 exam (phase-2) and
 * the capstone questions whose reviewTopic is a Phase 2 lesson. Keyed by
 * question id from src/content/academy/questionBank.server.js.
 *
 * Only strings are translated. Option ids, the correct option, card codes,
 * numbers and chip amounts are unchanged, and option lengths stay close to
 * the English so length never hints at the answer. A caption appears only
 * where the English visual has one.
 * ===========================================================================
 */

export const QUESTIONS_ES_PHASE_2 = Object.freeze({
  // ─── CURSO 2.1 ──────────────────────────────────────────────────────────
  'c21-q1': {
    prompt: 'En la notación abreviada estándar del póker, ¿qué significan “AKs” y “QJo”?',
    options: {
      a: 'As-rey de distinto palo y reina-jota del mismo palo',
      b: 'As-rey del mismo palo y reina-jota del mismo palo',
      c: 'As-rey del mismo palo y reina-jota de distinto palo',
      d: 'As-rey de distinto palo y reina-jota de distinto palo',
    },
    explanation: 'Una “s” minúscula significa suited, del mismo palo (las dos cartas comparten un palo, cualquiera de los cuatro, no solo picas), y una “o” minúscula significa offsuit, de distinto palo (dos palos diferentes).',
    caption: 'Cómo descifrar la notación abreviada de las manos',
  },
  'c21-q2': {
    prompt: '¿Qué significa tener “las nuts” en un board determinado?',
    options: {
      a: 'La mejor mano posible con el board actual',
      b: 'La mano inicial más fuerte posible antes del flop',
      c: 'Una mano que seguro sigue delante hasta el river',
      d: 'Top pair con el kicker más fuerte posible',
    },
    explanation: '“Las nuts” son la mejor mano posible con el board actual. Una escalera real nunca puede perder. En cambio, en un flop K-7-2 rainbow, las nuts son un set de reyes, porque todavía no es posible ninguna escalera ni color.',
    caption: 'La mejor mano posible e imbatible en este board',
  },
  'c21-q3': {
    prompt: 'Antes del flop, UTG sube a 3BB, el cutoff iguala 3BB y el botón resube a 12BB. ¿Cómo se llama la resubida del botón?',
    options: {
      a: 'Una subida de apertura de aislamiento',
      b: 'Un squeeze (three-bet)',
      c: 'Un four-bet en frío',
      d: 'Una apuesta de continuación retrasada',
    },
    explanation: 'Antes del flop, la ciega grande es la 1.ª apuesta, la subida de apertura (RFI) es la apuesta 2 y la primera resubida es el 3-bet. Hacer ese 3-bet después de un jugador que abrió y uno o más que igualaron se llama squeeze.',
    caption: 'UTG abre 3BB -> CO iguala -> BTN sube a 12BB',
  },
  'c21-q4': {
    prompt: '¿Qué es un “straddle vivo” en una partida de cash de casino?',
    options: {
      a: 'Un ante extra que se pone después de ver las cartas',
      b: 'Una ciega muerta que se paga al volver a un asiento',
      c: 'Un call extra obligatorio para quien está a la izquierda de la ciega',
      d: 'Una ciega viva opcional que se pone antes del reparto',
    },
    explanation: 'Un straddle es una ciega extra opcional (normalmente 2x la BB) que se pone a ciegas antes de repartir las cartas; en la práctica duplica lo que está en juego en esa mano y le da a quien hace el straddle la última opción antes del flop.',
  },
  'c21-q5': {
    prompt: 'Subiste antes del flop desde el cutoff y la ciega grande igualó. Antes de que puedas actuar en el flop, la ciega grande sale apostando hacia ti. ¿Cómo se llama esa jugada?',
    options: {
      a: 'Un donk bet',
      b: 'Un check-raise',
      c: 'Una apuesta de continuación',
      d: 'Un c-bet retrasado',
    },
    explanation: 'Apostar primero, fuera de posición, hacia el jugador que subió en la calle anterior se llama donk bet (o apuesta de salida). Un c-bet lo hace quien subió antes del flop, y una apuesta de sondeo (probe) es la que se hace después de que ese jugador pasó en la calle anterior.',
  },
  'c21-q6': {
    prompt: '¿Qué significa hacer “float” en el flop con posición?',
    options: {
      a: 'Subir ahora para cobrarle los proyectos al rival',
      b: 'Igualar ahora solo para llegar a un showdown barato',
      c: 'Igualar ahora con el plan de llevarte el bote después',
      d: 'Pasar detrás en el flop para proteger una mano media',
    },
    explanation: 'Hacer float significa igualar una apuesta en el flop (normalmente cuando actúas último) con una mano modesta o un proyecto, con el plan de quitarle el bote al rival en el turn o el river si quien apostó frena.',
  },
  'c21-q7': {
    prompt: 'Sale un flop Ks 7d 2c (tres palos distintos, valores muy separados). ¿Cómo describen los jugadores de póker este board?',
    options: {
      a: 'Monotone y mojado',
      b: 'Doblado y coordinado',
      c: 'Seco y rainbow',
      d: 'Cuatro al color',
    },
    explanation: '“Rainbow” significa que las tres cartas del flop son de palos distintos (no hay proyecto de color inmediato). “Seco” significa que los valores están muy separados y casi no hay proyectos de escalera posibles.',
    caption: 'Tres palos distintos, valores sin conexión',
  },
  'c21-q8': {
    prompt: '¿Cuál es la diferencia entre un “cooler” y un “bad beat”?',
    options: {
      a: 'Choque de manos fuertes frente a un favorito que pierde al final',
      b: 'Un proyecto fallido frente a dos manos fuertes que van al showdown',
      c: 'Un favorito que pierde al final frente a dos manos fuertes que chocan',
      d: 'Un call arriesgado frente a un farol que recibe call',
    },
    explanation: 'En un cooler (como un set contra un set más alto, o reyes contra ases), los dos jugadores tienen manos muy fuertes y la mano que pierde no podía retirarse razonablemente. En un bad beat, un jugador metió las fichas siendo gran favorito (por ejemplo con 90% o más) y perdió por una carta afortunada en el turn o el river.',
  },
  'c21-q9': {
    prompt: '¿Qué tipo de jugador juega muy pocas manos y normalmente solo sube con manos fuertes?',
    options: {
      a: 'LAG (abierto y agresivo)',
      b: 'Maníaco (hiperagresivo)',
      c: 'Calling station (abierto y pasivo)',
      d: 'Nit (ultracerrado, evita el riesgo)',
    },
    explanation: 'Un “nit” tira casi todo y rara vez pone apuestas grandes sin una mano muy fuerte. En cambio, una calling station juega demasiadas manos de forma pasiva, mientras que un LAG juega muchas manos de forma agresiva.',
  },
  'c21-q10': {
    prompt: 'En una sala de póker en vivo, ¿qué son el “rake” y el “muck”?',
    options: {
      a: 'El rake es la propina del crupier. El muck guarda las cartas sin repartir',
      b: 'El rake es la comisión de la casa. El muck guarda las cartas muertas',
      c: 'El rake es el ante de la mesa. El muck guarda las apuestas retiradas',
      d: 'El rake es la comisión del buy-in. El muck guarda las cartas comunitarias',
    },
    explanation: 'Las salas de póker cobran un rake con tope (o un cobro por tiempo) para pagar a los crupieres, las mesas y la seguridad. El muck es el montón de descartes con las cartas muertas frente al crupier.',
  },

  // ─── CURSO 2.2 ──────────────────────────────────────────────────────────
  'c22-q1': {
    prompt: 'En un torneo, las ciegas son 1/3. Todos se retiran hasta ti en el botón y pones en silencio una sola ficha de 25. ¿Qué acción hiciste?',
    options: {
      a: 'Subir a 25 con la ficha completa',
      b: 'Subir a 6 y recibir 19 de vuelta',
      c: 'Igualar 25 porque la ficha se puso adelante',
      d: 'Igualar la ciega de 3 fichas, con 22 fichas de cambio',
    },
    explanation: 'Antes del flop, la ciega grande cuenta como apuesta. Poner en silencio una sola ficha de 25 es un call de 3 (un limp), no una subida. Para subir, di “subo” y la cantidad antes de poner las fichas.',
    caption: 'Ante la BB de 3 fichas, sueltas en silencio una ficha de 25',
  },
  'c22-q2': {
    prompt: 'En el flop, todos pasan hasta ti (todavía no hay apuesta). Sin hablar, arrojas una sola ficha de 25 al bote. ¿Cuál es tu apuesta?',
    options: {
      a: 'Pasar detrás',
      b: 'Una apuesta de 25',
      c: 'Una apuesta de 5',
      d: 'Un call de 25',
    },
    explanation: 'Cuando nadie ha apostado todavía en una calle después del flop, no puedes “igualar” cero. Así que poner adelante una sola ficha de 25 sin apuesta previa es una apuesta legal de 25. La regla del call con una sola ficha se aplica solo cuando enfrentas una apuesta existente.',
    caption: 'Pasan hasta ti en el flop (apuesta de 0 frente a ti): sueltas en silencio una ficha de 25',
  },
  'c22-q3': {
    prompt: 'Ante una apuesta de 20 fichas, no dices nada, empujas 20 fichas hacia adelante y luego vuelves a tu stack por 40 fichas más para llegar a 60. ¿Qué decidirá el crupier?',
    options: {
      a: 'Subida a 60. Los dos movimientos cuentan',
      b: 'Subida a 40. Solo cuenta el segundo movimiento',
      c: 'Call de 20. El segundo movimiento no cuenta',
      d: 'Call de 20 y eliges si agregas la subida',
    },
    explanation: 'Volver a tu stack sin anunciar antes “subo” es una string bet (apuesta en dos tiempos). No está permitida, porque un jugador podría usarla para observar una reacción antes de decidir. Para subir, di primero “subo” o empuja todas las fichas de la subida en un solo movimiento.',
    caption: 'Dos movimientos separados y en silencio hacia el bote',
  },
  'c22-q4': {
    prompt: '¿Qué hábito sencillo del póker en vivo evita tanto las string bets como los errores de la ficha única?',
    options: {
      a: 'Decir la acción y el total antes de mover fichas',
      b: 'Deslizar el call y después elegir la subida',
      c: 'Poner una ficha grande en silencio y anunciar después',
      d: 'Esperar a que el crupier cuente antes de decir una acción',
    },
    explanation: 'Hablar primero (“Igualo”, “Subo a 45”, “All-in”) hace que tu acción sea vinculante y clara. Una vez que anuncias “Subo a 45”, puedes hacer dos viajes a tu stack para juntar las 45 fichas sin riesgo de string bet.',
  },
  'c22-q5': {
    prompt: 'Ante la primera apuesta de 30 en el flop, con 200 detrás, dices “subo” en tu turno y luego intentas retractarte. ¿Cuál es tu obligación?',
    options: {
      a: 'Igualar la apuesta de 30 fichas',
      b: 'Subir al menos a 60',
      c: 'Retirar la subida y pasar',
      d: 'Retirarte y entregar el call de 30 fichas',
    },
    explanation: 'Lo que dices en tu turno es vinculante y cuenta antes de cualquier movimiento de fichas. Decir “subo” te compromete al menos a una subida mínima legal; nunca puedes rebajarla a un call ni a un fold.',
  },
  'c22-q6': {
    prompt: '¿Por qué debes evitar decir “Igualo tus 20 y te subo 40” en una sala de póker en vivo?',
    options: {
      a: 'Decir “subo” anula el call inicial',
      b: 'Las dos cantidades siempre se vuelven una subida',
      c: 'La primera declaración solo obliga si se mueven fichas',
      d: 'Decir “igualo” te compromete con el call',
    },
    explanation: 'Las frases de las películas de póker causan problemas en las partidas reales. Según las reglas estándar, “igualo y subo” se trata como un call vinculante, porque “igualo” se dijo primero. Di siempre simplemente “Subo” o “Subo a 60”.',
  },
  'c22-q7': {
    prompt: 'Quedan tres jugadores. El asiento 3 actúa primero en el flop. El asiento 4 anuncia “apuesto 50” fuera de turno. Ahora el asiento 3 pasa. Según las reglas estándar, ¿qué pasa con la apuesta del asiento 4?',
    options: {
      a: 'La apuesta anunciada de 50 del asiento 4 se mantiene',
      b: 'El asiento 4 puede retirar la apuesta tras un check',
      c: 'El asiento 4 debe pasar porque el asiento 3 pasó',
      d: 'El asiento 4 debe hacer la apuesta mínima de la mesa',
    },
    explanation: 'Según las reglas estándar sobre actuar fuera de turno, esta declaración sigue siendo vinculante cuando la acción anterior no ha cambiado. El check del asiento 3 deja al asiento 4 ante la misma acción.',
  },
  'c22-q8': {
    prompt: 'En el showdown crees que perdiste y tiras tus cartas boca abajo al muck, donde se mezclan con las cartas retiradas. Luego te das cuenta de que tu rival leyó mal su mano y en realidad tú tenías la ganadora. ¿Puede el floor sacar tus cartas de ahí?',
    options: {
      a: 'Sí. El floor acepta las cartas que el jugador recuerda',
      b: 'Sí. El crupier puede tomar dos cartas de los valores reclamados',
      c: 'No. Las cartas ya no se pueden identificar',
      d: 'No. Una mano muere siempre en cuanto se pone boca abajo',
    },
    explanation: 'Una vez que tu mano toca el muck y ya no se puede identificar, está muerta para siempre, aunque tuvieras la mano ganadora. Mantén un protector de cartas (o una ficha) sobre tus cartas, y en el showdown voltea siempre tu mano boca arriba en lugar de tirarla por lo que otro diga de palabra.',
  },
  'c22-q9': {
    prompt: 'Con 9h 6h 2c 4h Jd muestras Jc Js para trío de jotas. Tu rival pone Ah Kh en la mesa y anuncia “carta alta al as”. ¿Quién gana?',
    options: {
      a: 'El rival juega solo la carta alta que anunció',
      b: 'La mano está muerta por nombrar mal su valor',
      c: 'El rival gana con el color que mostró',
      d: 'El resultado depende de quién nombró primero su mano',
    },
    explanation: 'Las cartas hablan. Una vez que una mano está bien mostrada boca arriba sobre el paño, el crupier y la mesa leen su verdadero valor de 5 cartas; los errores de palabra no pueden matar una mano ganadora mostrada. (Y recuerda: en el river, el último jugador que apostó o subió muestra primero; si todos pasaron, muestra primero el primer jugador activo a la izquierda del botón).',
    caption: 'El villano pone Ah Kh boca arriba y lo lee mal como “carta alta al as”',
  },
  'c22-q10': {
    prompt: 'Después de ganar un bote sin oposición, le muestras tus cartas boca arriba al amigo que está sentado a tu lado mientras las escondes del resto de la mesa. ¿Qué regla acabas de activar?',
    options: {
      a: 'Si enseñas a uno, enseñas a todos',
      b: 'Una ficha, un call',
      c: 'Las cartas hablan en el showdown',
      d: 'El último que apuesta muestra primero',
    },
    explanation: 'La información en la mesa debe ser justa: “si enseñas a uno, enseñas a todos” significa que, si le muestras tu mano a un jugador (aunque sea un amigo), toda la mesa tiene derecho a verla.',
  },

  // ─── CURSO 2.3 ──────────────────────────────────────────────────────────
  'c23-q1': {
    prompt: 'Te retiraste con Ah 7c antes del flop. Con un flop As 7s 2d, otros dos jugadores están en un bote grande y tú sueltas: “¡Uy, tiré as-siete!”. ¿Por qué esto rompe las reglas y los modales de la mesa?',
    options: {
      a: 'Cambia el orden en que el crupier entrega el bote',
      b: 'Obliga al crupier a declarar muertas las demás manos',
      c: 'Te obliga a mostrar las dos cartas en el siguiente reparto',
      d: 'Da a los jugadores activos información sobre cartas muertas',
    },
    explanation: 'No hables de cartas retiradas, no reacciones al board y no aconsejes a nadie mientras una mano sigue en juego. Saber que un as y un siete ya no están cambia cómo los jugadores que siguen en la mano calculan sus posibilidades y sus faroles.',
  },
  'c23-q2': {
    prompt: 'Tu amigo enfrenta un call difícil de all-in en el river y te pregunta: “¿Igualo?”. ¿Cuál es la respuesta correcta según la regla “una mano, un jugador”?',
    options: {
      a: 'Señalar el bote con la cabeza sin hablar',
      b: 'Esperar a que termine la mano para hablarlo',
      c: 'Aconsejarlo después de mirar solo el board',
      d: 'Decirle el precio sin decir si debe igualar',
    },
    explanation: 'La regla de una mano, un jugador se aplica en todas las salas en vivo y en todos los torneos. Dar consejos o leer las cartas de un jugador activo puede hacer que declaren muerta su mano o que le pongan una penalización.',
  },
  'c23-q3': {
    prompt: 'Tu rival va all-in en el river. Tienes las nuts (una escalera real). Suspiras de forma dramática, haces una pausa de 40 segundos fingiendo que podrías retirarte y luego sonríes con burla y volteas tu mano ganadora. ¿Cómo se llama esta jugada grosera?',
    options: {
      a: 'Un slowplay',
      b: 'Un squeeze',
      c: 'Un tell inverso',
      d: 'Un slowroll',
    },
    explanation: 'Hacer slowroll significa tardar en igualar o en mostrar tus cartas cuando sabes que ganaste, lo que le da a tu rival una falsa esperanza. Es una de las cosas más groseras que puedes hacer en una mesa. Con las nuts frente a un all-in, iguala sin demora y muestra tus cartas con limpieza.',
  },
  'c23-q4': {
    prompt: '¿Por qué “salpicar el bote” (arrojar tus fichas directamente al montón del centro para que se mezclen con las que ya están) es mala etiqueta?',
    options: {
      a: 'Compromete la apuesta legal más pequeña posible',
      b: 'Hace difícil verificar la cantidad que pusiste',
      c: 'Le da al siguiente jugador derecho a retirar un call',
      d: 'Cambia quién debe actuar primero en la siguiente calle',
    },
    explanation: 'Pon siempre tus fichas ordenadas frente a ti, pasando la línea de apuestas, para que todos puedan verificar la cantidad exacta antes de que el crupier las lleve al bote. Del mismo modo, evita el “rabbit hunting” (pedir ver las cartas del turn o del river que no se repartieron), que hace más lento el juego y alimenta el tilt.',
  },
  'c23-q5': {
    prompt: 'En el showdown, un rival dice “Ganas tú, no ligué” sin empujar sus cartas al muck, con la esperanza de que tú tires primero boca abajo tu par ganador. ¿Qué táctica es esta y cómo te proteges?',
    options: {
      a: 'Una rendición vinculante. Tira tus cartas de inmediato',
      b: 'Un reparto erróneo. Pide al crupier que devuelva las apuestas',
      c: 'Un angle. Muestra tu mano y deja que el crupier la lea',
      d: 'Un fold verbal. Recoge el bote antes de mostrar',
    },
    explanation: 'Es un angle shoot muy antiguo. Si tú tiras primero tus cartas, su mano sigue viva y gana aunque haya mentido o leído mal. Protégete: mantén tus cartas seguras y muéstralas boca arriba hasta que el crupier te entregue el bote.',
  },
  'c23-q6': {
    prompt: 'En una mesa en vivo surge una disputa sobre si el movimiento de fichas hacia adelante de un rival fue una apuesta vinculante, y el rival empieza a discutir a gritos. ¿Qué es lo correcto?',
    options: {
      a: 'Proteger tu mano y pedirle al crupier que llame al floor',
      b: 'Recuperar tus fichas hasta que los dos se pongan de acuerdo',
      c: 'Pedir al resto de la mesa que decida por mayoría de votos',
      d: 'Jugar la siguiente calle y plantear la disputa después',
    },
    explanation: 'Llamar al floor es una protección normal. No es nada personal ni algo de qué avergonzarse. Mantén la calma, protege tu mano, deja que el supervisor de sala tome la decisión y sigue adelante con limpieza.',
  },
  'c23-q7': {
    prompt: 'Una partida casera cobra un 10% sin tope de cada bote. ¿Cómo puede afectar ese rake al resultado de un jugador a largo plazo?',
    options: {
      a: 'Una comisión más alta siempre aumenta el rendimiento esperado',
      b: 'Las comisiones grandes sin tope pueden borrar la ventaja de un jugador',
      c: 'Una comisión del 10% solo se aplica a las fichas sobre el mínimo',
      d: 'Una comisión cambia el precio solo para el jugador en el botón',
    },
    explanation: 'El rake saca fichas antes de que el ganador cobre el bote. La ventaja de un jugador antes del rake puede ser menor que las comisiones, sobre todo con un porcentaje alto y sin tope.',
  },
  'c23-q8': {
    prompt: 'Un jugador recreativo iguala tu apuesta del turn con el par más bajo y liga doble par en el river para ganarle a tus ases. Otro jugador empieza a reprocharle que “jugó fatal”. ¿Qué enseña “no golpees el cristal”?',
    options: {
      a: 'Explicar el error solo después de mostrar tu mano',
      b: 'Comentar el mal call con otros jugadores de la mesa',
      c: 'Decirle al ganador por qué igualar le bajó su rendimiento',
      d: 'Dejar pasar la mano y mantener la mesa acogedora',
    },
    explanation: 'Regañar a los jugadores más flojos los ahuyenta o les enseña a jugar mejor, lo que hace la mesa menos divertida y el juego más difícil de ganar con el tiempo. Un simple “buena mano” mantiene el juego divertido y rentable.',
  },
  'c23-q9': {
    prompt: '¿Qué hábito en la mesa mantiene un ritmo fluido y respetuoso en una sala de póker en vivo?',
    options: {
      a: 'Seguir la acción y retirarte sin demora en tu turno',
      b: 'Tirar las manos rutinarias en cuanto las ves',
      c: 'Usar todo tu tiempo en cada decisión rutinaria',
      d: 'Contar el bote jalando fichas hacia tu stack',
    },
    explanation: 'Un buen ritmo ayuda a todos (más manos por hora). Guarda el teléfono cuando estés en una mano, presta atención a la acción y reserva el tiempo de reflexión para las decisiones de verdad ajustadas.',
  },
  'c23-q10': {
    prompt: '¿Cuál es la etiqueta correcta en las mesas en línea y en las del Club Arena de Smarter.Poker?',
    options: {
      a: 'Dar consejos en el chat mientras sigue la acción',
      b: 'Usar toda la reserva de tiempo para tirar una mano rutinaria',
      c: 'Actuar a tiempo en tu turno y no hablar de manos vivas en el chat',
      d: 'Contar tus cartas retiradas en cuanto sales de la mano',
    },
    explanation: 'Los modales en línea son los mismos que en vivo: actúa rápido en las decisiones fáciles, guarda tu reserva de tiempo para las difíciles, nunca escribas sobre cartas en el chat durante una mano y trata a los rivales con respeto.',
  },

  // ─── CURSO 2.4 ──────────────────────────────────────────────────────────
  'c24-q1': {
    prompt: 'Antes de manejar hasta una sala de póker en vivo para tu primera sesión, ¿cómo te ahorran tiempo y frustración las herramientas Poker Near Me y Commander de Smarter.Poker?',
    options: {
      a: 'Reservan el primer asiento libre sin importar la política de la sala',
      b: 'Muestran el tamaño exacto del stack de cada jugador de la mesa',
      c: 'Muestran las partidas activas, los límites, las listas de espera y los horarios',
      d: 'Fijan el nivel de ciegas de la partida para toda la noche',
    },
    explanation: 'Revisar con anticipación las partidas activas y las listas de espera en Poker Near Me o Commander te asegura que la partida que buscas de verdad esté activa y te ayuda a anotarte en la lista sin contratiempos, en lugar de esperar dos horas sin haberlo previsto.',
  },
  'c24-q2': {
    prompt: 'En Pot-Limit Omaha tienes As Kc Qd Jd, y el board es 9s 7s 5s 2s 4c. Tienes una pica y el board tiene cuatro. ¿Tienes color?',
    options: {
      a: 'Color máximo, usando As con las cuatro picas del board',
      b: 'Color al rey, usando Kc con las picas del board',
      c: 'Escalera al nueve, usando los cuatro valores propios',
      d: 'No hay color, tu mejor mano es carta alta as-rey',
    },
    explanation: 'No. En Omaha tu mano tiene que usar exactamente dos de tus cuatro cartas propias y exactamente tres cartas comunitarias. Con una sola pica propia, una mano legal de cinco cartas puede tener como mucho cuatro picas, así que no hay color. Tu mejor mano es carta alta as-rey: As Kc con 9s 7s 5s. En Hold’em, el mismo As con cuatro picas en el board sería color.',
    caption: 'Omaha: una pica propia en un board con cuatro picas',
  },
  'c24-q3': {
    prompt: 'Puedes elegir entre poner ahora una ciega extra o esperar a tu ciega grande. ¿Qué opción evita pagar una ciega de entrada adicional?',
    options: {
      a: 'Poner ahora la ciega extra',
      b: 'Pagar dos veces la ciega pequeña',
      c: 'Poner ante hasta que pase el botón',
      d: 'Esperar a la ciega grande',
    },
    explanation: 'Esperar evita poner una ciega extra antes del turno que te corresponde. Las reglas de la sala determinan las ciegas de entrada y cuándo puede recibir cartas un jugador recién sentado.',
    caption: 'Jugador nuevo eligiendo cuándo entrar en una partida de cash',
  },
  'c24-q4': {
    prompt: 'Cuando te sientas en una mesa de cash con un rack nuevo de fichas, ¿dónde debes poner tus fichas de mayor valor (como las de 25 o de 100)?',
    options: {
      a: 'Detrás de las fichas más pequeñas, al fondo del stack',
      b: 'A la vista, delante o encima de las columnas',
      c: 'En un rack aparte, por debajo del borde de la mesa',
      d: 'En la base de una columna de fichas pequeñas',
    },
    explanation: 'Todos los jugadores de la mesa tienen derecho a ver sin obstáculos el tamaño de tu stack. Mantén las fichas de alto valor bien visibles, al frente o encima, y nunca juegues fichas de tu bolsillo (las apuestas de mesa, o “table stakes”, significan que solo están en juego las fichas que hay sobre el paño).',
  },
  'c24-q5': {
    prompt: '¿Cuántas fichas tiene una columna estándar de fichas de póker, y cuánto vale una columna completa de fichas rojas de 5?',
    options: {
      a: '25 fichas que valen 125 en total',
      b: '20 fichas que valen 125 en total',
      c: '25 fichas que valen 100 en total',
      d: '20 fichas que valen 100 en total',
    },
    explanation: 'Las fichas de póker suelen acomodarse en columnas de 20 (cinco columnas llenan un rack estándar de 100 fichas). Una columna de fichas de 5 = 100, una columna de fichas de 1 = 20 y una columna de fichas de 25 = 500, lo que hace que un stack se cuente rápido.',
    caption: 'Una columna estándar = 20 fichas del mismo color',
  },
  'c24-q6': {
    prompt: '¿Qué significa hacer “color up” en una partida de póker en vivo o en un torneo?',
    options: {
      a: 'Agregar fichas al stack entre manos a su valor nominal',
      b: 'Cambiar fichas pequeñas por fichas más grandes del mismo valor',
      c: 'Cambiar fichas de torneo por efectivo en la caja',
      d: 'Convertir una ficha grande en cambio para una apuesta',
    },
    explanation: 'Hacer color up cambia montones de fichas pequeñas (por ejemplo, veinte fichas de 5) por menos fichas de mayor valor (por ejemplo, cuatro fichas de 25 o una de 100), lo que mantiene ordenada la mesa y agiliza las apuestas.',
  },
  'c24-q7': {
    prompt: 'En una partida de cash en vivo, todos se retiran hasta la ciega pequeña, que le pregunta a la ciega grande: “¿Chop?”. ¿Qué está ofreciendo la ciega pequeña?',
    options: {
      a: 'Que las dos pasen hasta el showdown y dividan el bote en partes iguales',
      b: 'Que las dos igualen la ciega grande y dividan el bote antes del flop',
      c: 'Que las dos recuperen las ciegas que pusieron y se salten la mano',
      d: 'Que la ciega grande se quede con la ciega pequeña sin repartir',
    },
    explanation: 'El chop permite que la SB y la BB simplemente recuperen sus ciegas cuando todos los demás se retiran, para no pagar rake en un bote diminuto. Sé coherente: o siempre haces chop o nunca, en lugar de hacerlo solo cuando tus cartas son débiles.',
  },
  'c24-q8': {
    prompt: 'Dos jugadores están all-in en el flop en una partida de cash amistosa y acuerdan “correrla dos veces” (run it twice). ¿Qué pasa?',
    options: {
      a: 'Se reparte dos veces el resto del board, medio bote en cada uno',
      b: 'Se reparten dos boards y el bote va a la mejor mano entre los dos',
      c: 'Se reparte dos veces el turn y luego un river para los dos boards',
      d: 'Se reparten dos boards y se usa el de mayor margen ganador',
    },
    explanation: 'Correrla dos veces reparte dos boards independientes, cada uno por la mitad del bote. Mantiene igual la parte promedio del bote de cada jugador y hace que el resultado tenga menos oscilaciones. (En cambio, un “bomb pot” es cuando todos ponen un ante fijo y van directo al flop sin apuestas antes del flop).',
  },
  'c24-q9': {
    prompt: 'Una mesa anuncia un “bomb pot de doble board” en el que cada jugador pone un ante de 5 fichas y se va directo a dos flops a la vez. ¿Cuál es una estrategia inteligente para un principiante?',
    options: {
      a: 'Valorar un board bueno como si fuera el bote completo',
      b: 'Buscar formas de ganar las dos mitades contra varias manos',
      c: 'Comprometerte con top pair cuando un flop no esté doblado',
      d: 'Calcular las apuestas según el más pequeño de los dos boards',
    },
    explanation: 'Con 6 a 9 manos al azar viendo el flop, un solo par rara vez aguanta, y una mano que gana solo un board gana solo la mitad del bote. En los bomb pots de doble board, juega manos fuertes que puedan ganar en los dos boards y tira el par que solo ayuda en un board.',
  },
  'c24-q10': {
    prompt: '¿Cómo te prepara concretamente ensayar en el Club Arena de Smarter.Poker para tu primera partida en vivo en un casino o en casa?',
    options: {
      a: 'Aprendes cómo maneja exactamente cada sala una apuesta en disputa',
      b: 'Predices qué manos mostrará un rival concreto en vivo',
      c: 'Mides tu tasa de ganancia en vivo solo con créditos de juego',
      d: 'Practicas leer boards, calcular apuestas y actuar en tu turno',
    },
    explanation: 'El Club Arena reparte muchas más manos por hora que una mesa en vivo, así que puedes practicar seguir la acción, llevar la cuenta del bote y decidir a tiempo, con créditos de juego y sin nada en riesgo.',
  },

  // ─── EXAMEN DE LA FASE 2 ────────────────────────────────────────────────
  'ex2-q1': {
    prompt: 'En un torneo con ciegas de 2/5, UTG sube a 20. Sin fichas puestas antes, pones en silencio dos fichas de 25 en un solo movimiento. ¿Cuál es tu acción?',
    options: {
      a: 'Subida a 50',
      b: 'Call de 20 y te devuelven 30',
      c: 'Subida a 35',
      d: 'Call de 25 y te devuelven 25',
    },
    explanation: 'Dos fichas no son una sola ficha grande. Sin una ficha de 25 quedarían 25, que todavía cubren el call de 20, así que las dos fichas forman una subida. 50 es más que la subida mínima a 35, así que es una subida a 50. Habla primero (“Subo a 50” o “Igualo”) para que no haya dudas.',
    caption: 'Ante 20, empujas en silencio dos fichas de 25 (50 en total) en un solo movimiento',
  },
  'ex2-q2': {
    prompt: 'En el river, un rival apuesta 60. Arrojas en silencio una sola ficha de 500 más allá de la línea de apuestas y dos segundos después dices: “¡En realidad quería subir a 200!”. ¿Qué decide el floor?',
    options: {
      a: 'Subida a 200, como anunciaste después',
      b: 'Subida a 500 porque toda la ficha cruzó',
      c: 'Subida a 120 porque la ficha cubre una subida',
      d: 'Call de 60 y te devuelven 440 de cambio',
    },
    explanation: 'El momento importa. Tienes que decir “subo” antes de que la ficha grande caiga o cruce la línea. Una vez que cae sin una palabra, es un call.',
    caption: 'Una sola ficha de 500 toca el paño antes de que hables',
  },
  'ex2-q3': {
    prompt: 'La acción está en ti ante una apuesta de 15 fichas en el flop. Dices con claridad “Subo a 45” y luego haces dos viajes separados a tu stack para empujar 45 fichas. ¿Hiciste una string bet?',
    options: {
      a: 'Sí. Cada viaje al stack es una nueva apuesta',
      b: 'No. El total vinculante se anunció primero',
      c: 'No. Dos viajes se permiten solo en una subida mínima',
      d: 'Sí. Las primeras fichas puestas fijan el total final',
    },
    explanation: 'Por eso hablar primero te protege. Una vez que dices la cantidad de la subida, la acción queda fijada, y mover las fichas en dos o tres viajes está permitido.',
  },
  'ex2-q4': {
    prompt: 'Te sientas en una sala de póker que no conoces y que tiene una línea de apuestas impresa. ¿Cómo debes saber si las fichas que se mueven hacia adelante son una apuesta vinculante?',
    options: {
      a: 'Suponer que toda sala solo obliga con fichas soltadas tras la línea',
      b: 'Suponer que la regla de la línea funciona igual en todas las salas',
      c: 'Tomar la reacción de un rival como permiso para retirar fichas',
      d: 'Preguntar cómo decide esta sala las fichas que cruzan la línea',
    },
    explanation: 'Una línea impresa por sí sola no establece una regla de apuestas uniforme. Pregúntale al crupier qué movimientos comprometen fichas aquí, di tu apuesta con claridad y evita los movimientos de fichas ambiguos.',
  },
  'ex2-q5': {
    prompt: 'Quedan tres jugadores y la acción está en el asiento 5. El asiento 6 anuncia “¡All-in!” fuera de turno. Luego el asiento 5 decide apostar 40 fichas, lo que cambia la acción. Según las reglas estándar, ¿qué pasa con el all-in fuera de turno del asiento 6?',
    options: {
      a: 'El all-in del asiento 6 se mantiene sin importar la apuesta del 5',
      b: 'El asiento 6 recupera todas sus opciones al cambiar la acción',
      c: 'El asiento 6 solo puede igualar porque la apuesta llegó antes',
      d: 'El asiento 6 debe retirarse porque declaró antes de tiempo',
    },
    explanation: 'Las reglas estándar sobre actuar fuera de turno cubren dos casos: 1) Si la acción anterior no cambia (check, call o fold), la acción fuera de turno se mantiene. 2) Si cambia (apuesta o subida), la apuesta fuera de turno se devuelve y el jugador recupera todas sus opciones. Actuar fuera de turno una y otra vez puede costar una penalización.',
  },
  'ex2-q6': {
    prompt: 'En el showdown, con un river en el que todos pasaron (nadie apostó en el river), quedan tres jugadores: ciega pequeña, hijack y botón. ¿Quién tiene que mostrar primero sus cartas?',
    options: {
      a: 'El hijack',
      b: 'El botón',
      c: 'La ciega pequeña',
      d: 'El jugador con más fichas',
    },
    explanation: 'Si hubo una apuesta o una subida en el river, el último jugador que apostó o subió en el river muestra primero. Si todos pasaron en el river, muestra primero el primer jugador que sigue en la mano a la izquierda del botón (aquí, la ciega pequeña).',
    caption: 'En el river pasaron los tres: SB contra HJ contra BTN',
  },
  'ex2-q7': {
    prompt: 'Cuando estás all-in y te igualan en un torneo en vivo (sin más apuestas en las calles que faltan), ¿qué deben hacer los dos jugadores con sus cartas propias?',
    options: {
      a: 'Mostrar todas las manos vivas antes de repartir lo que falta',
      b: 'Mostrar solo la mano que hizo la apuesta all-in',
      c: 'Mostrar las manos solo después de repartir todo el board',
      d: 'Dejar que quien iguala guarde una carta boca abajo',
    },
    explanation: 'En los torneos, una vez que un jugador está all-in y no puede haber más apuestas, todas las manos se voltean boca arriba de inmediato. Esto evita que los amigos se traten con suavidad entre ellos o se pasen fichas.',
  },
  'ex2-q8': {
    prompt: 'Durante un bote tenso a tres bandas, tú ya te retiraste antes del flop, y tu vecino se inclina y te muestra en silencio sus ases en mano, todavía vivos, a mitad de la mano. ¿Qué debes hacer?',
    options: {
      a: 'Decirles a los demás que el vecino quizás tiene una mano fuerte',
      b: 'Mantenerte neutral y no dar consejos durante la mano',
      c: 'Sugerir en voz baja un tamaño de apuesta porque ya te retiraste',
      d: 'Decirle al crupier los valores en voz alta mientras sigue la acción',
    },
    explanation: 'Mantén la cara seria y no digas nada hasta que se entregue el bote. Reaccionar o aconsejar rompe la regla de una mano, un jugador y es injusto con los demás jugadores.',
  },
  'ex2-q9': {
    prompt: 'Después de retirarte en el turn ante una apuesta grande de tu rival, le pides al crupier que voltee la siguiente carta del mazo “solo para ver si habría ligado mi color”. ¿Cómo se llama esto y por qué deberías evitarlo?',
    options: {
      a: 'Correrla dos veces, que cambia el resultado original',
      b: 'Un nuevo reparto, obligatorio tras retirar un proyecto de color',
      c: 'Un chequeo de la quemada, que verifica la acción del crupier',
      d: 'Rabbit hunting, que muestra cartas después de terminar la mano',
    },
    explanation: 'Ver que tu color “habría ligado” no dice nada sobre si tu fold fue correcto. Hace más lento al crupier y te invita a lamentarte, así que deja ir las manos terminadas.',
  },
  'ex2-q10': {
    prompt: 'Un jugador al otro lado de la mesa esconde una y otra vez dos fichas verdes de 25 detrás de su columna de fichas de 1, y de pronto las saca cuando va all-in contra ti. ¿Qué es esto y cómo debes manejarlo?',
    options: {
      a: 'Pedirle al crupier que las fichas de alto valor queden a la vista',
      b: 'Estirarte y reacomodar tú mismo las fichas del rival',
      c: 'Tratar las fichas escondidas como muertas en cualquier decisión',
      d: 'Esperar hasta el river para preguntar qué hay en los stacks',
    },
    explanation: 'Todos los jugadores tienen derecho a ver con claridad y honestidad los stacks de sus rivales. No toques sus fichas; pídele con amabilidad al crupier o al floor que las fichas de alto valor queden al frente y a la vista.',
  },
  'ex2-q11': {
    prompt: '¿Qué es una “apuesta de sondeo” (probe bet) en el lenguaje del póker?',
    options: {
      a: 'Una apuesta en el flop de quien subió originalmente antes del flop',
      b: 'Una resubida hecha después de que un jugador iguala en frío una subida',
      c: 'Una apuesta sin posición después de que quien subió pasó detrás',
      d: 'Un call con posición para farolear en una calle posterior',
    },
    explanation: 'Cuando quien subió antes del flop actúa último y pasa detrás en el flop, y luego quien igualó sin posición apuesta en el turn, esa apuesta es una apuesta de sondeo. Un donk bet es distinto: se hace antes de que quien subió haya tenido oportunidad de actuar.',
  },
  'ex2-q12': {
    prompt: 'En el vocabulario del póker, ¿qué significa “barrel” (por ejemplo, “disparar un segundo barrel” o hacer “triple barrel”)?',
    options: {
      a: 'Subir dos veces en la misma ronda de apuestas',
      b: 'Igualar a dos rivales distintos en la misma calle',
      c: 'Apostar en calles sucesivas después del flop',
      d: 'Contar un stack completo de fichas antes de apostar',
    },
    explanation: 'Volver a apostar en la siguiente calle, después de haber apostado en la anterior, se llama hacer barrel (double barrel = flop y turn; triple barrel = flop, turn y river).',
  },
  'ex2-q13': {
    prompt: 'En una mesa en vivo, miras un montón mezclado de fichas en el centro: seis fichas verdes de 25, doce fichas rojas de 5 y diez fichas blancas de 1. ¿Cuál es el total exacto del bote?',
    options: {
      a: '220 fichas',
      b: '210 fichas',
      c: '230 fichas',
      d: '240 fichas',
    },
    explanation: 'Cuenta primero las denominaciones más grandes: 6 x 25 = 150, más 12 x 5 = 60 (210), más 10 x 1 = 10 -> 220 fichas en total. Llevar la cuenta del bote a medida que entra cada apuesta es todavía más rápido.',
    caption: '6 x 25 (verdes) + 12 x 5 (rojas) + 10 x 1 (blancas) = ?',
  },
  'ex2-q14': {
    prompt: 'En una partida de cash en vivo donde los jugadores suelen repartir las ciegas cuando todos se retiran hasta la ciega pequeña, te niegas a hacer chop cuando ves que tienes ases en mano, y la siguiente vez pides hacer chop con 7-2 de distinto palo. ¿Qué política deberías seguir en su lugar?',
    options: {
      a: 'Ofrecer chop solo cuando las dos manos estén bajo el promedio',
      b: 'Esperar hasta el flop para tomar la decisión del chop',
      c: 'Hacer chop solo cuando la ciega grande tenga una carta más alta',
      d: 'Usar una política coherente que no dependa de tus cartas',
    },
    explanation: 'Elige una regla antes de que se repartan las cartas (“siempre hago chop” o “prefiero jugarla”) y mantenla sean cuales sean tus cartas.',
  },
  'ex2-q15': {
    prompt: 'Un jugador recreativo acaba de hacer un call disparatado con el par más bajo, le ganó a tu set de reyes con una carta afortunada y lo está celebrando. ¿Cuál es la mejor reacción en la mesa?',
    options: {
      a: 'Explicar por qué igualar fue malo cuando el ganador recoja el bote',
      b: 'Mantener la cordialidad y pasar a la siguiente mano',
      c: 'Pedirle al crupier que cuente las cartas afortunadas del ganador',
      d: 'Comentar el mal call con otro jugador al alcance del oído',
    },
    explanation: 'El crupier no controla las cartas, y los jugadores recreativos flojos son los que hacen que valga la pena jugar una partida. Mantener la cortesía te deja la cabeza clara y la partida acogedora.',
  },

  // ─── EXAMEN FINAL (PREGUNTAS DE LA FASE 2) ──────────────────────────────
  'cap-q6': {
    prompt: 'En un torneo, enfrentas 20 en el turn y pones en silencio una sola ficha de 100, sin fichas comprometidas antes en esta calle. ¿Cuál es la decisión?',
    options: {
      a: 'Subida a 100, comprometiendo la ficha completa',
      b: 'Subida a 40, la subida mínima legal',
      c: 'Call de 100 porque una sola ficha cruzó la línea',
      d: 'Call de la apuesta de 20 fichas y te devuelven 80 de cambio',
    },
    explanation: 'Una sola ficha grande en silencio ante una apuesta es un call. Di “subo” o “subo a 100” antes de tocar las fichas y la regla de la ficha única nunca te costará nada.',
    caption: 'Una sola ficha de 100 soltada en silencio ante una apuesta de 20 fichas',
  },
  'cap-q7': {
    prompt: 'Ante una apuesta de 35 fichas en el river, anuncias “¡Igualo tus 35... y subo 100!”. Según las reglas estándar del póker en vivo, ¿qué pasa?',
    options: {
      a: 'Subida a 100 en total',
      b: 'Call de los 35 originales',
      c: 'Subida a 135 en total',
      d: 'Subida a 70, el mínimo legal',
    },
    explanation: 'Lo que dices primero es vinculante. Deja “igualo y subo” para las películas; en las salas reales, di simplemente “Subo a 135”.',
  },
  'cap-q8': {
    prompt: 'Igualas la apuesta de un rival en el river. Frunce el ceño y dice “Ganas tú, solo tengo carta alta a la jota”, sin soltar sus cartas boca abajo y sin empujarlas al muck. ¿Qué debes hacer?',
    options: {
      a: 'Tirar tus cartas ya, porque la rendición de palabra es vinculante',
      b: 'Mostrar una carta alta y empujar el resto al muck',
      c: 'Proteger tus cartas y mostrarlas para reclamar el bote',
      d: 'Tomar el bote antes de que el crupier lea las manos',
    },
    explanation: 'Muestra tu mano ganadora boca arriba y protege tus cartas hasta que te entreguen el bote. Recuerda: las cartas hablan, y una mano tirada al muck nunca puede ganar un bote.',
  },
  'cap-q9': {
    prompt: 'En una partida de cash te sientas dos asientos a la izquierda de la ciega grande. ¿Qué opción evita poner una ciega extra antes de tu turno normal?',
    options: {
      a: 'Esperar las dos manos hasta tu ciega grande normal',
      b: 'Poner una ciega extra para ahorrar lo mismo en la siguiente vuelta',
      c: 'Pagar ahora las dos ciegas en lugar de esperar dos manos',
      d: 'Pagar un ante voluntario en lugar de la siguiente ciega',
    },
    explanation: 'Esperar permite que el jugador entre cuando la ciega grande llega de forma natural, sin una ciega de entrada extra. Una ciega de jugador nuevo puede ser viva según las reglas de la sala.',
  },
  'cap-q10': {
    prompt: '¿Qué combinación de tres hábitos te convierte en un habitual respetado y bienvenido en cualquier mesa en vivo y del Club Arena?',
    options: {
      a: 'Retirarte antes de tiempo, esconder fichas grandes y aconsejar en juego',
      b: 'Actuar en tu turno, mostrar las fichas grandes y tratar con respeto',
      c: 'Hablar por el siguiente jugador, apilar ordenado y actuar rápido',
      d: 'Actuar en tu turno, revelar cartas retiradas y explicar errores ajenos',
    },
    explanation: 'Las acciones claras, los stacks visibles, el buen ritmo y los modales amables hacen que las partidas sean más fluidas y agradables para todos en la mesa.',
  },
});
