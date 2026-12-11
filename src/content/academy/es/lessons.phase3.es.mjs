/**
 * POKER ACADEMY IN SPANISH: PHASE 3 LESSONS
 * ===========================================================================
 * Neutral Latin American Spanish ("tú" form) for the 20 Phase 3 lessons
 * (Courses 3.1 to 3.4), keyed by lesson topic from lessonRegistry.mjs, in
 * course order. Each entry mirrors every translatable string of the English
 * lesson (src/content/academy/phases/phase3.js) and its transfer example
 * (src/content/academy/transferExamples.js), with the same keys, the same
 * array lengths and the same order. Card codes, range shorthand (A7s+, 66+,
 * AKo), numbers and chip amounts are copied unchanged from the English.
 * Non-string data (cards, answer indexes, lingo slugs) stays in the English
 * module. Parity is pinned by __tests__/academy-es-phase3.test.mjs.
 * ===========================================================================
 */

export const LESSONS_ES_PHASE_3 = Object.freeze({
  'read-a-starting-hand-chart': {
    headline: 'Lee Una Tabla De Manos Iniciales',
    summary: 'Cada casilla representa dos valores iniciales. Los pares bajan por la diagonal. Las versiones suited (del mismo palo) y offsuit (de distinto palo) de una mano quedan en lados opuestos.',
    workedExample: 'Busca AA en una tabla de manos iniciales, y luego AKs y AKo. Estas dos últimas comparten valores pero ocupan casillas distintas, porque solo una tiene las dos cartas del mismo palo.',
    sections: [
      {
        heading: 'Cómo Convertir 1,326 Combinaciones De Cartas En Un Solo Mapa Visual',
        paragraphs: [
          'Una baraja estándar de 52 cartas reparte 1,326 combinaciones iniciales distintas de dos cartas. Memorizar 1,326 manos por separado sería imposible, así que los jugadores de póker las agrupan en 169 clases de manos estratégicamente distintas, ordenadas en una cuadrícula de 13x13 que va de los ases (arriba a la izquierda) a los doses (abajo a la derecha).',
          'Como los cuatro palos valen lo mismo en Texas Hold’em, A♠ K♠ se juega exactamente igual que A♥ K♥ antes del flop. Agrupar las combinaciones de palos equivalentes convierte el caos en un mapa limpio y codificado por colores.',
        ],
        bullets: [
          'La Diagonal (De Arriba A La Izquierda A Abajo A La Derecha): los 13 pares de mano (de AA a 22). Cada par de mano tiene exactamente 6 combinaciones.',
          'Triángulo Superior Derecho (Encima De La Diagonal): las 78 manos suited que no son pares (AKs, QJs, 76s). Cada mano suited tiene solo 4 combinaciones (una por palo).',
          'Triángulo Inferior Izquierdo (Debajo De La Diagonal): las 78 manos offsuit que no son pares (AKo, KQo, 72o). Cada mano offsuit tiene 12 combinaciones, el triple que su versión suited.',
        ],
        mathBox: {
          formula: '13 pares × 6 + 78 suited × 4 + 78 offsuit × 12',
          inputs: 'Un par tiene 6 combinaciones, una mano suited 4 combinaciones y una mano offsuit 12 combinaciones',
          result: '78 + 312 + 936 = 1,326 manos iniciales en total',
        },
      },
      {
        heading: 'Cómo Ver Las Zonas Fuertes De Un Vistazo',
        paragraphs: [
          'La esquina superior izquierda reúne las manos de cartas altas más fuertes (AA, KK, QQ, AKs, AKo). Si avanzas a la derecha por la fila superior, conservas un as mientras baja el kicker (de AQs a A2s). Si bajas por la diagonal, recorres los pares de mano desde los ases hasta los doses.',
          'Un rango es el conjunto completo de manos que un jugador jugaría de cierta manera en cierta situación, por ejemplo todas las manos con las que subirías desde el botón. En una tabla, un rango es simplemente el grupo de casillas sombreadas.',
          'Fíjate por qué en las tablas ganadoras el triángulo superior derecho se sombrea mucho más lejos que el inferior izquierdo: las manos suited siguen siendo jugables mucho más tiempo que las offsuit, y como cada casilla offsuit contiene 12 combinaciones, añadir manos offsuit débiles amplía tu rango muy rápido.',
        ],
        bullets: [
          'Lee primero la fila y luego la columna: fila A, columna K encima de la diagonal es AKs; fila K, columna A debajo de la diagonal es AKo.',
          'Revisa el peso en combinaciones: jugar una sola casilla offsuit (12 combinaciones) añade tantas manos como tres casillas suited completas (4 combinaciones cada una).',
          'Las cartas que puedes ver cambian la cuenta. Si tienes A♠, solo quedan tres ases para los demás, así que un rival puede tener apenas 3 combinaciones de AA en lugar de 6. Si además el A♥ está en el tablero, queda solo 1 combinación de AA.',
          'Usa el laboratorio 169-Hand Matrix Lab de Smarter.Poker en este curso para practicar marcando zonas hasta que leer una tabla te salga de forma automática.',
        ],
      },
    ],
    keyTakeaways: [
      'Las 1,326 manos iniciales se agrupan limpiamente en 169 casillas de una cuadrícula de 13x13.',
      'Diagonal = pares de mano (6 combinaciones cada uno); arriba a la derecha = suited (4 combinaciones); abajo a la izquierda = offsuit (12 combinaciones).',
      'Las manos offsuit aparecen 3 veces más que las suited, así que las fugas en el triángulo inferior izquierdo cuestan muchas más fichas con el tiempo.',
    ],
    mythBuster: {
      myth: 'Todas las casillas de una tabla de manos de póker salen con la misma frecuencia en la mesa.',
      truth: 'Ni de cerca. Recibes AKo (12 combinaciones) el triple de veces que AKs (4 combinaciones) y el doble de veces que un par de ases (6 combinaciones).',
    },
    beginnerTrap: 'Confundir el triángulo suited de arriba a la derecha con el triángulo offsuit de abajo a la izquierda y abrir por error manos como J8o o Q7o desde posición temprana porque parecían estar cerca del centro de la tabla.',
    proTip: 'Cuando mires cualquier tabla de rangos preflop, busca primero tres puntos de referencia: el par de mano más bajo, el as suited más bajo y la mano broadway offsuit más débil que esté sombreada. Esas tres casillas te permiten reconstruir de memoria casi todo el rango.',
    quickCheck: {
      prompt: '¿Qué te indica la última letra de AKs?',
      options: [
        'El as y el rey forman un par.',
        'Las dos cartas son de palos distintos.',
        'El as y el rey son del mismo palo.',
      ],
      feedback: 'AKs significa que el as y el rey son del mismo palo. Un as y un rey de palos distintos aparecen en la casilla AKo.',
    },
    transferExample: {
      prompt: 'En una tabla de manos iniciales, ¿qué casilla representa A♥ Q♣?',
      options: [
        'AQo',
        'AQs',
      ],
      explanation: 'El as y la dama indican los valores. Sus palos distintos colocan esta mano en la casilla AQo.',
      retryExample: 'Busca JTs para J♣ 10♣. Cambia el diez por 10♦ y pasa a JTo, al otro lado de la diagonal. Los valores siguen siendo los mismos.',
    },
  },

  'compare-starting-hands': {
    headline: 'Compara Manos Iniciales',
    summary: 'Un par ya está hecho. Las cartas altas pueden formar pares fuertes, mientras que los valores cercanos y los palos iguales ayudan a formar escaleras y colores.',
    workedExample: 'Compara un par de ases con siete-dos de palos distintos. Los ases empiezan con un par hecho. Siete-dos normalmente necesita mucha más ayuda del tablero.',
    sections: [
      {
        heading: 'Cómo Agrupar La Matriz De 169 En 5 Niveles Jugables',
        paragraphs: [
          'Los principiantes que ganan no adivinan la fuerza de su mano desde cero en cada reparto. Clasifican sus dos cartas privadas en uno de cinco niveles antes de fijarse en su asiento en la mesa.',
          'Cada nivel tiene una función distinta: algunas manos pueden construir botes grandes de inmediato, otras se juegan bien en posición contra varios rivales, y el nivel más bajo normalmente se tira.',
          'Las listas de los Niveles 1 a 4 de abajo están completas, así que puedes contarlas: toda mano inicial que no aparezca ahí es Nivel 5.',
          'Las tablas y las listas usan una notación abreviada de rangos. Un guion cubre todas las manos entre sus dos extremos. Con pares, TT-88 significa TT, 99 y 88. Cuando la primera carta se mantiene, la segunda va bajando: AQs-ATs significa AQs, AJs y ATs. Cuando ambas cartas bajan juntas, el guion recorre una serie de cartas conectadas: JTs-76s significa JTs, T9s, 98s, 87s y 76s. Un signo más significa esa mano y todas las mejores de la misma línea: 66+ significa de 66 a AA, A7s+ significa A7s, A8s, A9s, ATs, AJs, AQs y AKs, y AQ+ sin letra significa AQ y AK, suited y offsuit.',
        ],
        bullets: [
          'Nivel 1 - Manos Premium (cerca del 3% de las manos): AA, KK, QQ, JJ, AKs, AKo. Sube desde cualquier asiento; estas manos normalmente están contentas de jugar botes grandes.',
          'Nivel 2 - Broadways Fuertes Y Pares Altos (cerca del 7%): TT-88, AQs-ATs, KQs-KTs, QJs, QTs, JTs, AQo, AJo, KQo. Se abren desde cualquier asiento en una mesa de seis jugadores; son lo bastante fuertes para igualar o hacer 3-bet (resubir una subida, de la Lección 2.1.2) según el asiento.',
          'Nivel 3 - Manos Jugables Sólidas (cerca del 11%): 77, 66, A9s-A6s, K9s, K8s, Q9s, J9s, T9s, 98s, ATo-A8o, KJo, KTo, QJo, QTo, JTo. Los pares, las manos suited, ATo, KJo y QJo abren desde posición media; casi todo el Nivel 3 abre desde el cutoff, y todo en el botón.',
          'Nivel 4 - Manos Especulativas Y De Posición Tardía (cerca del 15%): 55-22, A5s-A2s, K7s-K2s, Q8s-Q4s, J8s-J6s, T8s, T7s, 97s, 87s, 86s, 76s, 75s, 65s, 54s, A7o, K9o, Q9o, J9o, T9o, 98o. Rinden mejor en el cutoff y en el botón, o cuando los stacks son lo bastante profundos para que ligar una escalera, un color o un set pueda ganar un bote grande.',
          'Nivel 5 - Manos Débiles Y Retiradas Habituales (cerca del 64%): todo lo demás. Ejemplos: ases débiles offsuit (A6o-A2o), manos desconectadas (K5o, Q4o, J3o, 94o, 72o). Tíralas casi en cualquier situación. Las excepciones llegan más adelante en esta fase: pasar gratis en la ciega grande, unas pocas de las mejores manos de Nivel 5 (como A6o-A2o y conectores suited pequeños como 64s) que se convierten en subidas en el botón cuando todos se retiran hasta ti (Lección 3.2.4), y un juego algo más amplio desde las ciegas (Lecciones 3.2.5 y 3.3.3).',
        ],
      },
      {
        heading: 'Por Qué Los Límites De Los Niveles Cambian Con Tu Asiento',
        paragraphs: [
          'El nivel de tu mano nunca cambia, pero la cantidad de niveles que desbloqueas crece a medida que te acercas al botón del repartidor. Under the gun (UTG), el primer asiento en hablar en una mesa de seis jugadores, desbloquea los Niveles 1 y 2, todos los pares y manos suited del Nivel 3 salvo K8s, y unas pocas manos del Nivel 4 como 55 y A5s. En el botón desbloqueas los Niveles 1 a 4 más un puñado de las mejores manos del Nivel 5. El Curso 3.2 enumera las manos exactas de cada asiento.',
          'El Nivel 5 se sigue tirando en casi todos los asientos. Dejar de igualar con manos de Nivel 5 es una de las formas más rápidas de dejar de perder fichas en mesas de límites bajos.',
        ],
        tableHighlight: {
          label: 'Los Niveles Se Desbloquean En Sentido Horario',
          note: 'UTG juega los Niveles 1-2 más parte del Nivel 3; BTN desbloquea los Niveles 1-4 más algunas manos de Nivel 5; el Nivel 5 se tira casi en todas partes.',
        },
      },
    ],
    keyTakeaways: [
      'Clasifica cada mano inicial en uno de 5 niveles antes de mirar las fichas.',
      'El Nivel 1 (AA-JJ, AK) se juega de forma agresiva desde cualquier asiento; el Nivel 5 (cerca del 64% de todas las manos) se tira desde casi cualquier asiento.',
      'Las manos especulativas (pares pequeños, conectores suited, ases suited de rueda) van sobre todo en posición tardía, donde ves primero cómo actúan los rivales.',
    ],
    mythBuster: {
      myth: 'Cualquier as o cualquier par de figuras es automáticamente una mano fuerte que vale la pena jugar desde cualquier asiento.',
      truth: 'Los ases débiles offsuit como A6o y los reyes offsuit desiguales como K7o quedan de lleno en el Nivel 5 desde posiciones tempranas y medias, porque quedan dominados cada vez que ligan el par más alto.',
    },
    beginnerTrap: 'Sobrevalorar trampas broadway offsuit como KJo, QJo o ATo desde under the gun, donde enfrentar un 3-bet te obliga a retirarte o a perder fichas fuera de posición.',
    proTip: 'Cuando mires tus dos cartas, nombra el nivel en silencio en un segundo («Nivel 2» o «Nivel 5»). Clasificar rápido evita igualar por impulso cuando estás aburrido.',
    quickCheck: {
      prompt: '¿Qué mano ya tiene un par antes de que aparezca cualquier carta compartida?',
      options: [
        'As de corazones y as de tréboles',
        'Siete de corazones y dos de tréboles',
        'As de corazones y rey de corazones',
      ],
      feedback: 'Un par necesita dos cartas del mismo valor. Que coincidan los palos no forma un par.',
    },
    transferExample: {
      prompt: '¿Qué cartas iniciales ya forman un par, J♦ J♣ o A♠ K♠?',
      options: [
        'A♠ K♠',
        'J♦ J♣',
      ],
      explanation: 'Un par requiere el mismo valor. Compartir el palo no forma un par.',
      retryExample: '8♣ 8♥ empieza como un par. A♦ Q♦ empieza como dos valores distintos aunque ambas cartas sean de diamantes.',
    },
  },

  'connected-cards': {
    headline: 'Busca Cartas Conectadas',
    summary: 'Los palos iguales crean posibilidades de color. Los valores cercanos crean posibilidades de escalera. Revisa los valores y tu posición antes de decidir entrar.',
    workedExample: 'Ocho-siete de corazones puede formar color con tres corazones más. También puede formar escalera en un tablero con seis, nueve y diez.',
    sections: [
      {
        heading: 'Las Matemáticas Reales Detrás De «¡Eran Del Mismo Palo!»',
        paragraphs: [
          'Primero, una palabra nueva. La equity es tu parte del bote según la frecuencia con la que tu mano ganaría si se repartieran las cinco cartas compartidas y nadie se retirara. Una mano con 48% de equity contra otra ganaría unas 48 veces de cada 100 repartos así.',
          'En todas las salas de póker se oye la misma excusa después de un mal call: «¡Tenía que igualar, eran del mismo palo!». En realidad, convertir una mano offsuit en suited añade solo unos 2 a 3 puntos porcentuales de equity preflop contra una mano al azar (un poco más en manos débiles). Para ocho-siete, es más o menos la diferencia entre ganar el 45% y el 48% de las veces.',
          '¿Por qué la mejora es tan modesta? Porque ligas un color completo en el flop menos del 1% de las veces (cerca del 0.84%), e incluso cuando ligas un proyecto de color de cuatro cartas (cerca del 10.9% de los flops), todavía necesitas que llegue una de las 9 cartas no vistas de tu palo. Las cartas que completan tu mano así se llaman outs; el Curso 3.4 enseña a contarlas.',
        ],
        bullets: [
          'Una vez que ligas un proyecto de color en el flop (9 outs), tu probabilidad de completarlo antes del river es del 35% (19.1% solo en el turn).',
          'El verdadero regalo de ser suited es la jugabilidad: incluso un proyecto de color backdoor (tres cartas de tu palo después del flop, que necesita tanto el turn como el river) te da un motivo para seguir en flops donde una mano offsuit tendría que retirarse.',
          'El potencial de color máximo importa mucho: A5s puede ganar un bote grande con el color al as, mientras que 74s se arriesga a perder un stack contra un color más alto.',
        ],
        mathBox: {
          formula: 'Probabilidad de completar en el river un proyecto de color ligado en el flop = 1 − (38/47 × 37/46)',
          inputs: '9 cartas no vistas de tu palo, con 47 cartas no vistas en el flop y 46 en el turn',
          result: '35% hasta el river (19.1% solo en el turn)',
        },
      },
      {
        heading: 'Conexión Y Penalización Por Huecos',
        paragraphs: [
          'Las cartas conectadas como 9♠ 8♠ pueden ligar una escalera hecha en el flop con cuatro combinaciones de valores distintas (de Q-J-T a 7-6-5), mientras que una mano con dos huecos como 9♠ 6♠ liga escalera en el flop solo con dos (T-8-7 y 8-7-5) y más a menudo termina con un frágil proyecto de escalera interna que solo un valor completa (un gutshot).',
          'Los conectores suited medios (T9s, 98s, 87s, 76s) rinden mejor en posición y con stacks profundos (80BB+), para que puedas ganar un bote grande cuando formas una escalera o un doble par bien escondidos.',
        ],
        bullets: [
          'Los conectores sin hueco (JTs, T9s, 98s, 87s) son los que más proyectos de escalera abierta ligan en el flop, donde cualquiera de dos valores (8 cartas) completa la escalera.',
          'Las cartas altas siguen pesando más que la conexión: KQo tiene claramente más equity bruta que 76s.',
          'Las manos suited débiles como 93s o J3s rara vez forman escalera, y sus colores y pares suelen ser la segunda mejor mano. Sigue tirándolas.',
        ],
      },
    ],
    keyTakeaways: [
      'Ser suited añade solo unos 2 a 3 puntos porcentuales de equity preflop, nunca lo suficiente para convertir manos débiles como Q3s o J4s en manos buenas.',
      'Ser suited brilla en la jugabilidad postflop: proyectos de color, proyectos backdoor y oportunidades de apostar con un proyecto que todavía puede mejorar.',
      'Los ases suited (A5s-A2s) y los conectores suited sin hueco (JTs-76s) superan a las manos suited desiguales porque forman colores máximos y escaleras limpias.',
    ],
    mythBuster: {
      myth: 'Cualquier par de cartas del mismo palo (como K3s u 83s) vale para igualar una subida porque puedes ligar color.',
      truth: 'Ligas color en el flop menos del 1% de las veces y un proyecto de color solo cerca del 11% de las veces. Igualar subidas con cartas bajas suited desconectadas pierde fichas cada vez que ligas un par débil o no ligas nada.',
    },
    beginnerTrap: 'Igualar 3-bets fuera de posición con manos como 65s o Q8s solo porque son suited, y luego pasar y retirarte en el 70%+ de los flops.',
    proTip: 'Piensa en el palo como un desempate que mejora una mano jugable en el límite (como A5o que pasa a A5s, o KTo que pasa a KTs), no como algo que convierte una mano débil en una buena.',
    quickCheck: {
      prompt: 'Tienes el ocho y el siete de corazones. ¿Qué flop te da una escalera?',
      options: [
        'Dos, tres y cuatro',
        'Seis, nueve y diez',
        'Nueve, jota y rey',
      ],
      feedback: 'Ordena los valores. Seis, siete, ocho, nueve y diez son cinco valores consecutivos.',
    },
    transferExample: {
      prompt: 'Tienes 6♠ 5♠. ¿Qué flop da escalera, 4♦ 3♣ 2♥ o 9♥ 3♣ 2♦?',
      options: [
        '4♦ 3♣ 2♥',
        '9♥ 3♣ 2♦',
      ],
      explanation: 'Del dos al seis son consecutivos. Al segundo flop le falta un cuatro.',
      retryExample: 'Con 8♣ 7♣ en 6♦ 5♠ 4♥, los valores del 4 al 8 son consecutivos. Si cambias el cuatro por una dama, solo quedan cuatro en secuencia.',
    },
  },

  'second-best-pair': {
    headline: 'Cuando Un Par Es La Segunda Mejor Mano',
    summary: 'Dos jugadores pueden emparejar la misma carta alta. Si uno tiene as-rey y el otro as-cinco, el rey suele decidir quién gana.',
    workedExample: 'Tienes as-cinco y tu rival tiene as-rey. En as-nueve-tres-dos-ocho sin color posible, ambos tienen par de ases. El rey le gana a tu kicker.',
    sections: [
      {
        heading: 'Qué Significa Estar Dominado En La Mesa',
        paragraphs: [
          'Una mano está dominada cuando tu rival comparte tu carta alta pero tiene un kicker más grande: por ejemplo, tu A♦ 5♣ contra su A♠ Q♠, o tu K♥ 8♦ contra su K♠ J♠.',
          'Antes del flop, A5o gana solo cerca del 28% de las veces contra AQ (contando los botes divididos como medio), aproximadamente 5 a 2 en contra. Peor aún, el flop disfraza el peligro: cuando sale A♣ 9♦ 3♠, te alegra ver el par más alto, mientras tu rival tiene el mismo par con mejor kicker.',
        ],
        bullets: [
          'Cuando estás dominado y no ligas el flop, te retiras y pierdes un bote pequeño.',
          'Cuando estás dominado y ligas tu as o tu rey, a menudo pierdes un bote grande porque no es fácil tirar el par más alto.',
          'Si sale un cinco en el turn, tus ases y cincos toman la delantera. Una dama en el river puede volver a poner al otro jugador por delante.',
        ],
        mathBox: {
          formula: 'Probabilidad de que el turn sea un cinco cuando se muestran ambas manos',
          inputs: 'Se conocen siete cartas: las cuatro cartas privadas de ambos jugadores y las tres cartas del flop. Quedan tres cincos entre 45 cartas no vistas.',
          result: '3 ÷ 45 = 6.7%. Esa es la probabilidad de que salga un cinco en el turn. El river todavía puede cambiar al ganador.',
        },
      },
      {
        heading: 'Probabilidades Implícitas Inversas: Ganas Botes Pequeños Y Pierdes Botes Gigantes',
        paragraphs: [
          'Las probabilidades implícitas miden las fichas extra que esperas ganar en rondas de apuestas posteriores cuando ligas tu mano (la Lección 3.4.4 les pone números). Las probabilidades implícitas inversas son su reflejo: las fichas extra que esperas perder cuando formas una mano que parece buena pero es la segunda mejor.',
          'Las manos broadway offsuit (KTo, QTo, JTo contra subidas tempranas) y los ases débiles offsuit (A8o-A2o) cargan con fuertes probabilidades implícitas inversas. En cambio, un par de mano pequeño como 55 tiene probabilidades implícitas limpias: o ligas un set en el flop (un trío usando tu par) y puedes ganar un bote grande, o no ligas y te retiras barato.',
        ],
        bullets: [
          'Pregúntate antes de igualar una subida: «Si ligo el par más alto, ¿estaré contento jugando un bote grande?». Si la respuesta es no, retírate preflop.',
          'Contra una subida desde under the gun, manos como A9o, KJo y QJo son trampas de dominación clásicas.',
          'Tanto A-5 suited como offsuit forman una escalera al cinco en un flop 2-3-4. Con A♠ 5♠, tres picas compartidas también pueden darte un color al as. Con A♠ 5♦, necesitas cuatro picas compartidas para ese color.',
        ],
      },
    ],
    keyTakeaways: [
      'La dominación ocurre cuando un rival comparte tu carta alta con un kicker más fuerte (A5o contra AQ, K8o contra KJ).',
      'Las manos con altas probabilidades implícitas inversas ganan botes pequeños cuando van por delante y pierden botes grandes cuando van por detrás.',
      'Tirar ases offsuit dominados (A8o-A2o) y reyes débiles (K9o-K2o) contra subidas ahorra más fichas que casi cualquier truco postflop.',
    ],
    mythBuster: {
      myth: 'Igualar una subida con A7o está bien porque si sale un as en el flop, tienes el par más alto.',
      truth: 'Cuando sale un as contra alguien que sube con un rango ajustado, el par más alto con kicker 7 suele ir por detrás de AK, AQ, AJ y AT. Entonces terminas pagando o tirando justo el par que igualaste para ligar.',
    },
    beginnerTrap: 'Igualar subidas en posición temprana o media con A9o, KTo o QJo y luego perder todo el stack cada vez que el par más alto aparece en el tablero.',
    proTip: 'Compara qué tan claras serán tus decisiones postflop: 77 y 87s saben de inmediato dónde están en un flop A-K-4, mientras que A6o cae en la tentación de pagar tres calles.',
    quickCheck: {
      prompt: 'Tienes as-cinco. Un rival tiene as-rey. El tablero es as-nueve-tres-dos-ocho, sin color posible. ¿Quién gana?',
      options: [
        'As-cinco',
        'As-rey',
        'Los jugadores dividen el bote',
      ],
      feedback: 'Ambos jugadores emparejan el as. El rey es la carta distinta más alta en sus mejores manos de cinco cartas.',
    },
    transferExample: {
      prompt: 'A-Q se enfrenta a A-8 en A-9-6-3-2, sin color posible. ¿Qué kicker cuenta?',
      options: [
        'El ocho',
        'La dama',
      ],
      explanation: 'Ambos tienen par de ases. La dama es la carta lateral más alta.',
      retryExample: 'En J♠ 7♥ 4♦ 3♣ 2♥, J♦ K♠ y J♣ 10♣ comparten un par de jotas. El rey es el primer kicker y vence al diez.',
    },
  },

  'fold-and-wait': {
    headline: 'Retírate Y Espera Una Mejor Oportunidad',
    summary: 'Retirarse antes del flop es una parte normal del póker. La decisión depende de tus cartas, tu asiento, tu stack y la acción que hubo antes de ti.',
    workedExample: 'Un jugador sube antes de tu turno y tienes siete-dos de palos distintos. Retirarte guarda tus fichas restantes para otro reparto.',
    sections: [
      {
        heading: 'El Rango De VPIP Que Mantienen La Mayoría De Los Jugadores Ganadores',
        paragraphs: [
          'VPIP (de la Lección 2.1.5) significa dinero puesto voluntariamente en el bote (también se dice fichas en el bote): el porcentaje de manos en las que eliges igualar o subir antes del flop (poner una ciega o pasar gratis en la ciega grande no cuenta).',
          'En una mesa estándar 6-max, los jugadores sólidos tight-aggressive (TAG, ajustados y agresivos) tienen un VPIP de entre 22% y 26%. En una mesa completa 9-max, rondan entre 17% y 21%. Eso significa que aproximadamente tres de cada cuatro manos van directo a los descartes antes de que gastes una sola ficha voluntaria.',
        ],
        bullets: [
          'Jugar el 50% de las manos significa que muchas de tus manos vienen del Nivel 5 y empiezan por detrás antes del flop.',
          'Cada vez que tiras una mano que pierde fichas en promedio (como J5o o Q7o) tomas una buena decisión: a lo largo de cientos de manos, esas retiradas ahorran fichas.',
          'La disciplina preflop ajustada también construye tu imagen en la mesa: cuando por fin entras en un bote, los rivales respetan tus subidas.',
        ],
        tableHighlight: {
          label: 'Base Sana De Un TAG En 6-Max',
          note: 'Retírate preflop en cerca del 74%-78% de las manos en total; entra de forma agresiva en cerca del 22%-26% con una disciplina clara según el asiento.',
        },
      },
      {
        heading: 'Usa El Tiempo En Que Te Retiras Como Un Profesional',
        paragraphs: [
          'Los principiantes se aburren cuando tiran cuatro manos seguidas, así que inventan excusas para jugar T7o. Los jugadores ganadores usan las manos que tiran para reunir información gratis.',
          'Observa quién entra de limp, quién iguala tres calles con un par medio y quién se retira cada vez que alguien hace 3-bet. Esa información rinde frutos la próxima vez que recibas una mano de Nivel 1 o Nivel 2.',
        ],
        bullets: [
          'Anota quién juega demasiadas manos (calling stations, jugadores que igualan casi todo) para apostar más por valor contra ellos después.',
          'Detecta quién casi nunca sube sin una mano fuerte (nits) para robarle las ciegas y retirarte con facilidad cuando por fin despierta.',
          'Practica una disciplina preflop ajustada sin riesgo en las mesas de Club Arena con créditos de juego de Smarter.Poker antes de jugar en vivo.',
        ],
      },
    ],
    keyTakeaways: [
      'Los jugadores TAG ganadores en 6-max entran voluntariamente en aproximadamente el 22%-26% de las manos (se retiran en cerca del 75% preflop); en 9-max entran en cerca del 17%-21%.',
      'Tirar una mano inicial perdedora es una jugada rentable y basada en habilidad, no una debilidad pasiva.',
      'Usa las manos que tiras para estudiar a los rivales, de modo que cada bote en el que entres empiece con ventaja de cartas y de lectura.',
    ],
    mythBuster: {
      myth: 'No puedes ganar al póker si tiras el 75% de tus manos porque las ciegas se comerán tu stack.',
      truth: 'En las partidas de cash, las ciegas avanzan tan despacio que un solo bote de valor sólido paga docenas de vueltas. Perder fichas con manos dominadas de Nivel 5 vacía un stack mucho más rápido que poner ciegas.',
    },
    beginnerTrap: 'Jugar «manos por aburrimiento» después de 20 minutos sin cartas. La baraja no tiene memoria y no te debe un flop afortunado con Q6o.',
    proTip: 'Mide tu sesión por la calidad de tus decisiones, no por las manos jugadas. Tirar 12 manos débiles seguidas son 12 buenas decisiones seguidas.',
    quickCheck: {
      prompt: 'Tienes siete-dos de palos distintos y enfrentas una subida. ¿Qué pasa con tus fichas restantes si te retiras?',
      options: [
        'Se quedan en tu stack.',
        'Van al bote.',
        'Pasan al siguiente jugador.',
      ],
      feedback: 'Retirarte es renunciar a esta mano. Las fichas que ya están en el bote se quedan ahí, y conservas las fichas que siguen frente a ti.',
    },
    transferExample: {
      prompt: 'Te retiras después de poner una ciega de 2 fichas. ¿Recuperas esa ciega?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'Las fichas ya comprometidas se quedan en el bote. Las fichas que quedan en tu stack siguen siendo tuyas.',
      retryExample: 'Un jugador pone la ciega pequeña de 1 y se retira ante una subida a 8. Ese 1 se queda en el bote. No está obligado a añadir 7.',
    },
  },

  'be-first-to-raise': {
    headline: 'Sé El Primero En Subir',
    summary: 'Cuando todos se retiran hasta ti, subir puede ganar las ciegas de inmediato o construir un bote con una mano fuerte. Piensa qué lograría igualar antes de poner fichas.',
    workedExample: 'Todos se retiran hasta ti y tienes dos damas. Una subida obliga a cualquiera que quiera seguir a poner más fichas en un bote en el que a menudo vas por delante.',
    sections: [
      {
        heading: 'Las 3 Razones Matemáticas Por Las Que Entrar De Limp Pierde Fichas',
        paragraphs: [
          'Entrar de limp (open-limp) significa ser el primer jugador en entrar voluntariamente en el bote igualando solo 1BB en lugar de subir. Parece barato y seguro, por eso les gusta a los jugadores recreativos, y por eso la mayoría de los entrenadores les dicen a los principiantes que no lo hagan.',
          'Cada vez que entras de limp, renuncias a las tres ventajas centrales del póker antes de que siquiera se reparta el flop:',
        ],
        bullets: [
          '1. Cero Fold Equity: la fold equity es la probabilidad extra de ganar porque todos los demás se retiran. Subir primero (RFI, raise first in) te permite ganar las ciegas en ese momento, normalmente sin rake y sin necesidad de llegar al enfrentamiento. Un limp no puede ganar el bote antes del flop, porque la ciega grande siempre puede pasar.',
          '2. Se Desploma Tu Equity En Botes Multijugador: entrar de limp invita a más jugadores a ver un flop barato. AJo gana cerca del 64% de las veces contra una mano al azar, pero solo cerca del 29% cuando cuatro manos al azar ven el flop con ella, y la ciega grande ve un flop gratis con cualquier par de cartas.',
          '3. Cedes La Iniciativa Y Muestras Un Rango Limitado: al entrar de limp, entregas el liderazgo de las apuestas y muestras un rango limitado (capped), es decir, un rango al que le faltan las manos más fuertes (con esas habrías subido). Los jugadores atentos detrás de ti suelen atacar tu limp con una subida de aislamiento (una subida sobre los limpers, de la Lección 2.1.2) y jugar en posición contra ti.',
        ],
        mathBox: {
          formula: 'Frecuencia de retirada para no perder = Riesgo / (Riesgo + Ciegas que ganas)',
          inputs: 'Abre a 2.5BB para ganar las 1.5BB que ya están en las ciegas',
          result: '2.5 / (2.5 + 1.5) = 62.5%. Si ambas ciegas se retiran con esa frecuencia, la subida gana solo con las retiradas, y además tienes cartas reales con equity cuando alguien iguala.',
        },
      },
      {
        heading: '¿Y Entrar De Limp Detrás O Completar La Ciega Pequeña?',
        paragraphs: [
          'Hay una pequeña excepción para el juego avanzado: el «over-limp» (igualar detrás de 2+ limpers que ya entraron con un par de mano muy pequeño como 33 cuando es poco probable una subida detrás de ti) o, a veces, completar desde la ciega pequeña en ciertos formatos.',
          'Incluso en esas situaciones, los principiantes ganan más si siguen una regla simple de subir o retirarse cada vez que la acción les llega sin nadie dentro. Si tu mano es lo bastante buena para jugarla, es lo bastante buena para subir.',
        ],
        bullets: [
          '¿Eres el primero en entrar en el bote? Sube primero (RFI) o retírate; no entres de limp.',
          'Entrar de limp con un par de ases para «disimular» suele salir mal: dejas entrar barato a varios jugadores contra tu mejor mano y no construyes un bote.',
          'Subir con todas las manos jugables disfraza tus manos más fuertes, porque tus KQs, 88 y AA empiezan con exactamente el mismo tamaño de apertura.',
        ],
      },
    ],
    keyTakeaways: [
      'No entres de limp: cuando todos se retiran hasta ti, sube primero (RFI) o retírate.',
      'Subir crea fold equity, reduce el número de rivales para que tu equity aguante y te da la iniciativa de apuestas postflop.',
      'Usar un tamaño de subida constante oculta si tienes AA o T9s.',
    ],
    mythBuster: {
      myth: 'Entrar de limp me deja «ver un flop barato» y retirarme si no ligo, sin arriesgar mucho.',
      truth: 'Entrar de limp deja que la ciega grande vea un flop gratis, invita a subidas de aislamiento desde posición y mantiene los botes diminutos justo cuando ligas una mano fuerte. Los flops baratos con poca equity pierden fichas de forma constante.',
    },
    beginnerTrap: 'Entrar de limp con AA o KK desde posición temprana esperando que alguien suba detrás, y que en cambio cuatro jugadores entren de limp también y te rompan los ases con 96o en un flop 9-6-2.',
    proTip: 'Imagina una nota adhesiva sobre el botón de Igualar cada vez que nadie ha entrado en el bote antes que tú: solo subir o retirarte.',
    quickCheck: {
      prompt: 'Todos se retiran hasta ti. Subes con dos damas y ambas ciegas se retiran. ¿Quién gana?',
      options: [
        'Tú ganas el bote ahora.',
        'La ciega grande gana porque puso más.',
        'El repartidor debe repartir primero un flop.',
      ],
      feedback: 'Cuando todos los demás se retiran, el último jugador con cartas gana el bote. No hace falta un flop.',
    },
    transferExample: {
      prompt: 'Las ciegas son 1 y 2. Todos se retiran hasta ti en el botón. ¿Qué acción hace que la ciega grande pague más para ver el flop?',
      options: [
        'Igualar 2',
        'Subir a 6',
      ],
      explanation: 'Una subida de apertura cambia el precio. Si ambas ciegas se retiran, ganas las fichas que ya están en el centro.',
      retryExample: 'Con ciegas de 2 y 4, el cutoff abre a 10. El botón y la ciega pequeña se retiran. La ciega grande ahora debe poner 6 más para igualar, y también puede retirarse o resubir.',
    },
  },

  'open-early-position': {
    headline: 'Abre Desde Posición Temprana',
    summary: 'Con varios jugadores todavía por hablar, alguien puede despertar con una mano fuerte. Empieza con manos que aguanten una subida.',
    workedExample: 'Desde el primer asiento tienes rey-ocho de palos distintos. Las cinco personas detrás de ti podrían tener un rey más fuerte o un par. Puedes dejar pasar esta mano.',
    sections: [
      {
        heading: 'Por Qué Under The Gun Exige Disciplina Estricta',
        paragraphs: [
          'Cuando te sientas under the gun (UTG) en una mesa 6-max, cinco jugadores esperan detrás de ti con cartas que no has visto (ocho jugadores en una mesa 9-max). Cada jugador extra detrás de ti aumenta la probabilidad de que alguien haya despertado con QQ+, AK u otra mano fuerte lista para hacerte 3-bet.',
          'Incluso cuando alguien solo iguala desde el cutoff o el botón, jugarás el flop, el turn y el river fuera de posición (OOP), hablando primero y con menos información en cada calle.',
        ],
        bullets: [
          'Núcleo De RFI Desde UTG En 6-Max (cerca del 15% de las manos, lista completa): pares 55+, broadways suited (AKs, AQs, AJs, ATs, KQs, KJs, KTs, QJs, QTs, JTs), broadways altas offsuit (AKo, AQo, AJo, KQo), ases suited (A9s-A2s) y los mejores conectores suited (K9s, Q9s, J9s, T9s, 98s).',
          'Núcleo De RFI Desde UTG En 9-Max (cerca del 11%-13%): ajusta todavía más: quita 66, 55, AJo, A7s, A6s, Q9s, J9s, T9s y 98s para que tus aperturas tempranas aguanten contra ocho jugadores.',
          'Fíjate en lo que falta desde UTG: ATo-A2o, KJo, KTo, QJo, JTo y las manos bajas offsuit. Cada una de ellas se tira desde UTG.',
        ],
        tableHighlight: {
          label: 'RFI Desde Posición Temprana (cerca del 15% En 6-Max, cerca del 12% En 9-Max)',
          note: 'Solo cartas altas, pares fuertes y broadways suited limpias. Evita las trampas offsuit dominadas.',
        },
      },
      {
        heading: 'Cómo Un Rango UTG Ajustado Facilita El Juego Postflop',
        paragraphs: [
          'Cuando abres un núcleo ajustado de cerca del 15% desde UTG, a tu rango le va bien en flops de cartas altas (con as, con rey o con dama como carta más alta). Los rivales atentos saben que tu rango está lleno de AA, KK, QQ, AK y AQ, así que respetan tus apuestas de continuación (c-bets, de la Lección 2.1.3).',
          'También evitas muchas situaciones de probabilidades implícitas inversas, porque tus ases y reyes vienen con kickers grandes.',
        ],
        bullets: [
          'En 6-max, abrir cerca del 15% significa aproximadamente 200 de las 1,326 combinaciones iniciales totales.',
          'Si enfrentas un 3-bet después de abrir desde UTG, un núcleo fuerte significa que tienes muchas manos que pueden igualar con comodidad o hacer 4-bet (resubir el 3-bet) sin adivinar.',
        ],
      },
    ],
    keyTakeaways: [
      'Abre cerca del 15% de las manos desde UTG en 6-max (cerca del 12% en 9-max), porque es el asiento con más jugadores hablando detrás de ti.',
      'Basa tu núcleo UTG en 55+, broadways suited, ases suited, AKo-AJo y KQo.',
      'Tirar KJo, QJo y ATo desde UTG evita las trampas de dominación fuera de posición más caras.',
    ],
    mythBuster: {
      myth: 'Abrir ATo o KJo desde under the gun es póker ajustado estándar.',
      truth: 'En una mesa difícil de 6-max o 9-max, KJo y ATo desde UTG están justo en el límite de las manos dominadas. Tirarlas desde UTG y abrirlas desde posición media o desde el cutoff ahorra fichas.',
    },
    beginnerTrap: 'Abrir pares pequeños (55-22) y ases suited débiles (A7s-A6s) desde UTG en 9-max en mesas agresivas, donde los 3-bets frecuentes te obligan a tirar tu equity antes de ver un flop.',
    proTip: 'Visualiza el bloque UTG en la cuadrícula de 13x13 como un bloque compacto en la esquina superior izquierda: todo queda agrupado cerca de los ases, los reyes y las damas.',
    quickCheck: {
      prompt: '¿Por qué ser selectivo en el primer asiento antes del flop?',
      options: [
        'El primer asiento recibe menos cartas.',
        'Solo el botón puede retirarse.',
        'Muchos jugadores todavía pueden igualar o subir.',
      ],
      feedback: 'Cada jugador detrás de ti todavía tiene una decisión. Alguien puede tener una mano más fuerte o subir el precio.',
    },
    transferExample: {
      prompt: 'Eres el primero en hablar en una mesa de nueve jugadores. ¿Cuántos jugadores más todavía tienen una decisión?',
      options: [
        'Ocho',
        'Dos',
      ],
      explanation: 'Todos los demás asientos siguen activos, lo que da a más rivales la posibilidad de tener una mano fuerte.',
      retryExample: 'En una mesa de seis jugadores abres desde el primer asiento. Resta tu propio asiento de seis: otros cinco jugadores tienen decisiones.',
    },
  },

  'open-middle-position': {
    headline: 'Añade Manos En Posición Media',
    summary: 'En posición media quedan menos jugadores detrás de ti. Algunos pares y cartas altas suited se vuelven más fáciles de jugar cuando todos se retiran hasta ti.',
    workedExample: 'Tienes dos nueves en el hijack en una mesa de nueve jugadores y todos los anteriores se han retirado, así que solo quedan cuatro jugadores por hablar. Compara esta situación con tener nueves under the gun, donde otras ocho personas todavía hablan después de ti.',
    sections: [
      {
        heading: 'Cómo Ampliar Sin Saltos De Cerca Del 15% A Cerca Del 20%-24%',
        paragraphs: [
          'En una mesa 6-max, el hijack (HJ) está dos asientos a la derecha del botón, así que solo quedan cuatro jugadores detrás de ti. En una mesa 9-max, los asientos medios actúan después de los tempranos, así que cuando los asientos tempranos ya se retiraron, es menos probable que te topes con una mano muy fuerte.',
          'Ahora amplías tu núcleo de apertura una capa limpia hacia afuera en la matriz de 13x13, pasando de cerca del 15% a cerca del 20%-24% de las manos iniciales.',
        ],
        bullets: [
          'Pares Que Se Desbloquean: añade 44 y 33 (bajando por la diagonal de pares desde 55+; añade 22 en el cutoff o en mesas muy pasivas).',
          'Reyes, Damas, Jotas Y Dieces Suited Que Se Desbloquean: añade K8s, K7s, Q8s, J8s y T8s, cartas suited que se juegan bien después del flop.',
          'Conectores Suited Y Manos Con Un Hueco Que Se Desbloquean: añade 97s, 87s, 76s, 65s y 54s.',
          'Añadidos Offsuit: añade ATo, KJo y QJo con cautela, y sigue dejando los ases offsuit más débiles (A9o-A2o) y los reyes débiles (K9o-K2o) en el montón de manos para tirar.',
        ],
        tableHighlight: {
          label: 'RFI Desde Posición Media Y Hijack (cerca del 20%-24%)',
          note: 'Quedan menos jugadores que puedan despertar con una mano fuerte: amplía bajando por la diagonal de pares y por el borde derecho suited.',
        },
      },
      {
        heading: 'Por Qué Las Manos Suited Se Amplían Más Rápido Que Las Offsuit',
        paragraphs: [
          'Fíjate en el patrón a medida que tu rango se amplía de UTG al hijack: añades 10 manos suited nuevas (K8s, K7s, Q8s, J8s, T8s, 97s, 87s, 76s, 65s, 54s) junto con 44-33, y solo tres broadways altas offsuit (ATo, KJo, QJo).',
          'Cada casilla suited añade solo 4 combinaciones, y esas manos conservan posibilidades de ganar en el turn y el river gracias a los proyectos de color y de escalera, así que rinden mucho mejor que el relleno offsuit cuando las iguala el cutoff, el botón o la ciega grande.',
        ],
        bullets: [
          'Observa a los jugadores a tu izquierda (CO y BTN): si hacen 3-bet de forma agresiva, quédate más cerca del 19% desde HJ.',
          'Si CO y BTN son pasivos y se retiran mucho, abre con comodidad el rango completo del hijack, de cerca del 22%.',
        ],
      },
    ],
    keyTakeaways: [
      'El hijack y la posición media amplían tu rango de RFI a cerca del 22% (20%-24%) porque hay menos jugadores hablando detrás de ti.',
      'Amplía por la diagonal de pares de mano (añadiendo 44-33), por las casillas suited de arriba a la derecha (K8s-K7s, Q8s, J8s, T8s, 97s, 87s, 76s, 65s, 54s) y con ATo/KJo/QJo.',
      'Sigue tirando desde posición media las trampas offsuit dominadas como A8o, K9o y Q9o.',
    ],
    mythBuster: {
      myth: 'Una vez que UTG se retira, puedes abrir cualquier par de figuras o cualquier as desde posición media.',
      truth: 'Todavía quedan cuatro jugadores detrás del hijack (incluidos el botón y las dos ciegas). Abrir ases offsuit débiles como A6o desde HJ sigue chocando con 3-bets del cutoff y del botón y con defensas de la ciega grande.',
    },
    beginnerTrap: 'Olvidar fijarte en quién está en el botón y en el cutoff: abrir manos especulativas amplias como 76s desde HJ cuando un jugador muy agresivo que hace mucho 3-bet está sentado justo a tu izquierda.',
    proTip: 'Piensa en ampliar por asiento como pelar una cebolla desde la esquina superior izquierda de la cuadrícula de 13x13: cada asiento más cerca del botón quita una capa delgada y predecible.',
    quickCheck: {
      prompt: 'Tienes dos nueves. ¿Qué cambia cuando quedan tres jugadores por hablar en lugar de ocho?',
      options: [
        'Es más probable que salga un nueve en el flop.',
        'Menos jugadores pueden entrar detrás de ti.',
        'Tu par ahora le gana a dos dieces.',
      ],
      feedback: 'Tus cartas tienen el mismo valor en cualquier asiento. Lo que cambia es cuántos rivales pueden responder.',
    },
    transferExample: {
      prompt: 'Tu tabla de apertura añade 7♥ 6♥ en posición media después de tirarla en posición temprana. ¿Qué ayuda a explicar el cambio?',
      options: [
        'Las cartas ahora pueden formar un color más alto',
        'Menos rivales pueden subir detrás de ti',
      ],
      explanation: 'Acercarte al botón reduce el número de jugadores que quedan por hablar. Los valores y los palos conservan su mismo valor.',
      retryExample: 'En una mesa de nueve jugadores, un par de cuatros enfrenta a ocho jugadores detrás cuando hablas primero. El mismo par enfrenta solo al botón y a las ciegas cuando todos se retiran hasta ti en el cutoff.',
    },
  },

  'open-late-position': {
    headline: 'Abre Desde Posición Tardía',
    summary: 'Cerca del botón, a menudo hablas último después del flop. Eso hace jugables algunas manos que tirarías desde un asiento anterior.',
    workedExample: 'Estás en el botón con as-siete suited y todos se retiran hasta ti. Considera subir, y luego planea qué hacer si una ciega resube.',
    sections: [
      {
        heading: 'Por Qué El Cutoff Y El Botón Pueden Abrir Más Manos',
        paragraphs: [
          'Cuando todos se retiran hasta ti en el cutoff (CO), solo quedan tres jugadores detrás de ti. Cuando todos se retiran hasta ti en el botón (BTN), solo quedan las dos ciegas, y si alguna iguala, hablas último en el flop, el turn y el river.',
          'Hablar último en cada calle postflop te permite aprovechar más tu equity (ves cartas gratis y evitas adivinanzas difíciles), farolear cuando los rivales muestran debilidad, controlar el tamaño del bote con pares medios y apostar por valor ajustado con claridad. Una subida desde posición tardía hecha sobre todo para ganar las ciegas se llama robo (steal).',
        ],
        bullets: [
          'RFI Desde El Cutoff (CO) (cerca del 27%-30%, lista completa): todos los pares de mano (22+), todos los ases suited (A2s+), reyes suited hasta K5s (KQs-K5s), damas suited hasta Q7s (QJs-Q7s), jotas suited hasta J7s (JTs-J7s), dieces suited hasta T7s (T9s-T7s), conectores suited y manos con hueco (98s, 97s, 87s, 86s, 76s, 75s, 65s, 64s, 54s), y broadways offsuit más A9o (AKo-A9o, KQo-KTo, QJo, QTo, JTo).',
          'RFI Desde El Botón (BTN) (cerca del 43%-45%, lista completa): casi la mitad de la baraja. Todos los pares (22+), todos los ases suited (A2s+), todos los reyes suited (K2s+), damas suited hasta Q4s (QJs-Q4s), jotas suited hasta J6s (JTs-J6s), dieces suited hasta T6s (T9s-T6s), conectores suited y manos con hueco (98s-96s, 87s-85s, 76s, 75s, 65s, 64s, 54s, 53s, 43s), todos los ases offsuit (A2o+) y manos offsuit altas o conectadas (KQo-K9o, QJo-Q9o, JTo, J9o, T9o, T8o, 98o, 87o).',
        ],
        tableHighlight: {
          label: 'Aperturas Desde Posición Tardía (CO cerca del 28%, BTN cerca del 44.5%)',
          note: 'Menos jugadores detrás de ti, más la posición después del flop en el botón, hacen rentables los robos de ciegas.',
        },
        mathBox: {
          formula: 'Punto de equilibrio del robo = Riesgo / (Riesgo + Ciegas muertas)',
          inputs: 'Apertura de 2.5BB desde el botón para intentar ganar 1.5BB (SB + BB)',
          result: 'Queda en equilibrio de inmediato si SB + BB se retiran el 62.5% de las veces, y cuando te igualan, sigues jugando en posición.',
        },
      },
      {
        heading: 'Cómo Ajustar La Amplitud Del Botón A Las Ciegas',
        paragraphs: [
          'Tu rango en el botón no es fijo: cambia según los dos jugadores de la ciega pequeña y la ciega grande.',
          'Si ambas ciegas son nits ajustados (Lección 2.1.5) que se retiran ante los robos el 70%+ de las veces, puedes abrir de forma rentable el 50% o más desde el botón y ganar las ciegas a menudo. Si ambas ciegas hacen mucho 3-bet, recorta las manos offsuit más débiles (como Q9o o A7o) y conserva tus manos suited jugables fuertes.',
        ],
        bullets: [
          'Revisa tus propias estadísticas después de cada sesión: para la mayoría de los jugadores ganadores, el botón es por mucho el asiento más rentable.',
          'No dejes pasar un robo desde el botón con manos como K5s, 86s o A8o solo porque «no es una mano premium». Dejar pasar robos regala una de tus mayores ventajas.',
        ],
      },
    ],
    keyTakeaways: [
      'Cuando todos se retiran hasta ti, el cutoff abre cerca del 28% de las manos y el botón cerca del 44%.',
      'Las aperturas desde el botón combinan mucha fold equity inmediata contra solo dos ciegas con posición postflop garantizada.',
      'Amplía todavía más contra ciegas ajustadas; recorta el borde inferior offsuit contra ciegas agresivas que hacen mucho 3-bet.',
    ],
    mythBuster: {
      myth: 'Jugar el 44% de las manos en el botón significa que eres un jugador suelto que apuesta a lo loco.',
      truth: 'Abrir cerca del 44% en el botón cuando todos se retiran hasta ti es juego tight-aggressive (TAG) estándar. Como sigues retirándote en cerca del 85% desde UTG y cerca del 78% desde HJ, tu VPIP total se mantiene en la franja de 22%-26% de la Lección 3.1.5, mientras que el botón suele ser tu asiento más rentable.',
    },
    beginnerTrap: 'Jugar en el botón exactamente el mismo rango ajustado del 15% que juegas under the gun, y regalar muchos robos de ciegas fáciles.',
    proTip: 'Antes de retirarte en el botón, haz una pausa y pregúntate: «¿De verdad ambas ciegas defenderían con suficiente frecuencia para frenar un robo de 2.5BB?». Normalmente la respuesta es no, así que sube.',
    quickCheck: {
      prompt: 'Estás en el botón y las ciegas igualan tu subida. ¿Quién habla último en el flop?',
      options: [
        'La ciega pequeña',
        'La ciega grande',
        'Tú, en el botón',
      ],
      feedback: 'Después del flop, la acción empieza con el primer jugador que sigue en la mano en sentido horario desde el botón. El botón puede ver actuar a los demás.',
    },
    transferExample: {
      prompt: 'El botón se retira antes del flop. Solo quedan el cutoff y la ciega grande. ¿Quién habla último después del flop?',
      options: [
        'El cutoff',
        'La ciega grande',
      ],
      explanation: 'Empieza por el primer asiento activo en sentido horario desde el botón. La ciega grande habla primero.',
      retryExample: 'Un hijack y un cutoff juegan el flop después de que el botón se retira. El cutoff es el último de los dos en el orden postflop en sentido horario.',
    },
  },

  'opening-size': {
    headline: 'Elige El Tamaño De Apertura',
    summary: 'Una subida de apertura fija el precio para jugar. Mídela en ciegas grandes y ten en cuenta cuántos jugadores ya entraron.',
    workedExample: 'Con ciegas de 1 y 2, una subida a 6 son tres ciegas grandes. Anuncia el total como «subo a seis» para que la mesa oiga el precio.',
    sections: [
      {
        heading: 'Tamaño Estándar De La Subida De Apertura: Online Frente A Salas En Vivo',
        paragraphs: [
          'Los principiantes a menudo cambian el tamaño de su subida según sus cartas: suben 2BB con 88 y 6BB con un par de ases. Los rivales atentos detectan rápido ese indicio por tamaño: se retiran cuando subes mucho y atacan cuando subes poco.',
          'En cambio, usa un solo tamaño de apertura estándar para todo tu rango en cada entorno, y añade 1BB por cada limper que ya esté en el bote:',
        ],
        bullets: [
          'Estándar Online / Club Arena En 6-Max: 2.5BB desde cualquier asiento (2.2BB-2.5BB funciona bien; 3BB desde la ciega pequeña para que la ciega grande no pueda igualar barato).',
          'Estándar En Cash En Vivo (ciegas de 1 y 2 o de 1 y 3): 3BB a 4BB (por ejemplo, de 9 a 12 fichas con ciegas de 1 y 3) cuando todos se retiran hasta ti, porque los jugadores en vivo suelen igualar con rangos mucho más amplios que los jugadores online. Algunas partidas en vivo abren todavía más grande; observa qué iguala la mesa antes de subir el tamaño.',
          'Contra Limpers (Tamaño De Aislamiento): apertura estándar + 1BB por limper (más 1BB extra si estás fuera de posición). Ejemplo: con ciegas de 1 y 2 y dos limpers (2 fichas cada uno), sube a 10 a 12 fichas (base de 6 a 8 más 4 por los dos limpers), o a 12 a 14 fichas con las 2 fichas extra cuando estás fuera de posición.',
        ],
        mathBox: {
          formula: 'Subida de aislamiento = Apertura base + (1BB × Número de limpers)',
          inputs: 'Apertura base en vivo de 3BB frente a 2 limpers (en posición)',
          result: '3BB + 2BB = subida de 5BB (15 fichas con ciegas de 1 y 3). Online, la misma regla desde una base de 2.5BB da 4.5BB.',
        },
      },
      {
        heading: 'Estrategia En La Ciega Pequeña: Disciplina De Subir O Retirarte',
        paragraphs: [
          'Cuando todos se retiran hasta ti en la ciega pequeña (SB), solo queda la ciega grande. Ya pusiste 0.5BB, así que igualar otra 0.5BB («completar») parece tentador, pero jugarás el resto de la mano fuera de posición.',
          'Para los principiantes, una estrategia simple de subir o retirarse desde la ciega pequeña (cerca del 35%-40% de RFI con un tamaño de apertura de 3BB) rinde más que entrar de limp, porque a menudo gana las ciegas de inmediato, construye botes con manos fuertes y simplifica tu árbol de decisiones postflop.',
        ],
        bullets: [
          'Abre a 3BB desde SB (un poco más que 2.5BB) para que a la ciega grande le cueste más igualar, ya que tendrá posición sobre ti después del flop.',
          'Tira manos débiles y desconectadas como 93o, J4o y K2o aunque completar cueste solo 0.5BB; los calls baratos fuera de posición pierden fichas después del flop.',
          'Recuerda: nunca cambies tu tamaño de apertura porque tengas AA o 76s. Mismo asiento, mismo tamaño, en cada mano.',
        ],
        tableHighlight: {
          label: 'Batalla De Ciegas (SB Contra BB)',
          note: 'Usa subir o retirarte (apertura de cerca de 3BB, rango de cerca del 35%-40%) para ganar fold equity y evitar pasar y retirarte fuera de posición.',
        },
      },
    ],
    keyTakeaways: [
      'Usa un tamaño de apertura constante sin importar la fuerza de tu mano: cerca de 2.5BB online o en Club Arena, cerca de 3BB-4BB en las salas de cash en vivo.',
      'Contra limpers, añade +1BB por limper (y +1BB extra fuera de posición) para aislar y reducir el número de rivales.',
      'En la ciega pequeña, cuando todos se retiran hasta ti, prefiere una estrategia de subir a 3BB o retirarte (cerca del 35%-40%) en lugar de entrar de limp de forma pasiva.',
    ],
    mythBuster: {
      myth: 'Subir más grande con un par de ases o de reyes los protege para que nadie los rompa.',
      truth: 'Subir 6BB con AA y 2.5BB con KQs les dice a los rivales atentos lo que tienes, así que tiran todo salvo los sets cuando subes grande. El tamaño estándar hace que sus manos dominadas te sigan igualando.',
    },
    beginnerTrap: 'Hacer una subida diminuta de 2BB sobre tres limpers, dándole a cada limper un precio muy barato para igualar y creando un bote de cinco jugadores.',
    proTip: 'Practica tu tamaño exacto de subida preflop en Club Arena con créditos de juego de Smarter.Poker para que pulsar 2.5BB (o 3BB desde SB) se vuelva un hábito.',
    quickCheck: {
      prompt: 'Las ciegas son de 1 y 2 fichas. Un jugador sube a 6. ¿Cuántas ciegas grandes son?',
      options: [
        'Tres',
        'Dos',
        'Seis',
      ],
      feedback: 'Una ciega grande son 2 fichas. Divide la subida total de 6 entre 2 y obtienes tres ciegas grandes.',
    },
    transferExample: {
      prompt: 'Las ciegas son 2 y 4. ¿Cuánto es una subida a 12 en ciegas grandes?',
      options: [
        '6 BB',
        '3 BB',
      ],
      explanation: 'Divide 12 entre la ciega grande de 4.',
      retryExample: 'Con una ciega grande de 5, una apertura a 20 son 4 BB. Divide la apuesta total entre una ciega grande.',
    },
  },

  'face-an-opening-raise': {
    headline: 'Enfrenta Una Subida De Apertura',
    summary: 'Un jugador ya mostró fuerza al subir. Pregúntate cómo se comparan tus cartas con las manos que podría tener y quién puede hablar después de ti.',
    workedExample: 'Alguien sube y tienes rey-jota. Compara tu mano con as-rey y rey-dama, dos manos más fuertes que podría tener quien subió.',
    sections: [
      {
        heading: 'Las Dos Ventajas Ocultas Que Pierdes Al Enfrentar Una Subida',
        paragraphs: [
          'Supón que abres con gusto A♦ T♣ desde el cutoff cuando todos se retiran hasta ti. En la mano siguiente, el jugador under the gun abre a 2.5BB y la acción te llega en el cutoff con exactamente el mismo A♦ T♣. ¿Deberías igualar? Normalmente no: es una retirada.',
          'Esa diferencia es el concepto de la brecha (gap concept): necesitas una mano más fuerte para igualar una subida que para subir primero. ¿Por qué? Porque dos ventajas acaban de ponerse en tu contra:',
        ],
        bullets: [
          '1. Cero Fold Equity Preflop: cuando abres subiendo, todos pueden retirarse y entregarte las ciegas en ese momento. Cuando igualas una subida, no puedes ganar el bote preflop; tienes que superar sus cartas después del flop.',
          '2. Un Rango Rival Más Fuerte: cuando abres, las ciegas tienen cartas al azar, que normalmente son débiles. Quien sube desde UTG ya te dijo que tiene una mano dentro del 15% superior más o menos de la Lección 3.2.2 (pares de 55 en adelante, AK, AQ, AJ, KQ y manos suited fuertes). Tu ATo suele ir muy por detrás de AK, AQ, AJ y los pares grandes.',
          'Las probabilidades del bote (pot odds) son el precio de igualar comparado con el bote que podrías ganar. En una línea: divide las fichas que debes igualar entre el bote total después de tu call. Esa fracción indica con qué frecuencia debes ganar solo para no perder. La Lección 3.4.3 lo enseña completo; el recuadro de precio de antes en esta lección ya lo usó una vez.',
          'Las versiones suited aguantan mejor: AJs a veces puede seguir en posición contra una subida temprana cuando AJo debería retirarse, porque la posibilidad de color añade equity cuando el as o la jota no emparejan.',
        ],
        mathBox: {
          formula: 'Precio de igualar en frío una apertura de 2.5BB fuera de las ciegas',
          inputs: 'Igualas 2.5BB en un bote de 4BB (0.5 SB + 1 BB + 2.5 de quien abre), así que el bote después de tu call es de 6.5BB',
          result: '2.5 / 6.5 = 38.5%: debes ganar al menos esa proporción de veces solo para no perder, y quien abre tiene un rango ajustado del 15% superior.',
        },
      },
      {
        heading: 'Cómo La Posición Del Asiento Amplía O Reduce La Brecha',
        paragraphs: [
          'Cuanto más ajustado es el asiento de quien abre, más grande es la brecha. Contra una apertura del 15% desde UTG, normalmente deberías tirar manos como KJo, QJo, ATo y A9o incluso desde el cutoff o el botón. Igualar una subida cuando todavía no has puesto fichas voluntariamente es un call en frío (cold call, Lección 2.1.2), y estas manos son malos calls en frío.',
          'Contra una apertura amplia de cerca del 44% desde el botón cuando estás en la ciega grande, el rango de quien abre es mucho más débil y recibes un descuento, así que la brecha se reduce mucho.',
        ],
        bullets: [
          'Pregúntate siempre «¿quién subió?» antes de mirar tus cartas. Una subida desde UTG significa un rango fuerte; una subida desde el botón significa uno amplio.',
          'Las manos que dependen de la fuerza de sus cartas altas (ATo, KJo) son las que más sufren el concepto de la brecha por culpa de la dominación.',
          'Los pares de mano y los conectores suited sufren menos la dominación cuando los stacks son profundos y tienes posición.',
        ],
      },
    ],
    keyTakeaways: [
      'El concepto de la brecha: igualar la subida de un rival requiere una mano bastante más fuerte que abrir tú primero.',
      'Igualar te deja con cero fold equity preflop y te obliga a pelear contra un rango de subida más estrecho y más fuerte.',
      'Evalúa siempre el asiento de quien abre antes de responder: una subida desde UTG exige una defensa mucho más ajustada que un robo desde el botón.',
    ],
    mythBuster: {
      myth: 'Si una mano como KJo es lo bastante buena para subir con ella, tiene que ser lo bastante buena para igualar una subida.',
      truth: 'Abrir con KJo ataca manos al azar con fold equity. Igualar una subida desde UTG con KJo choca de frente con AK, AQ, KQ y JJ+, con cero fold equity y fuertes probabilidades implícitas inversas.',
    },
    beginnerTrap: 'Igualar en frío subidas desde posición temprana con broadways offsuit dominadas (ATo, KJo, QJo) porque «se ven demasiado bonitas para tirarlas».',
    proTip: 'Antes de igualar cualquier subida preflop, imagina el rango del 15% superior desde UTG en la cuadrícula de 13x13. Pregúntate con honestidad: ¿cómo rinde mi mano exacta contra esa cuadrícula, y no contra dos cartas al azar?',
    quickCheck: {
      prompt: 'Tienes rey-jota. ¿Qué mano podría tener quien subió que te dejaría por detrás en un flop rey-siete-dos sin color posible?',
      options: [
        'Dama-jota',
        'As-nueve',
        'As-rey',
      ],
      feedback: 'As-rey y rey-jota emparejan el rey. El as es el kicker más alto.',
    },
    transferExample: {
      prompt: 'Considerarías abrir K♦ J♣ en el botón. Un jugador ajustado sube desde posición temprana antes que tú. ¿Qué deberías volver a evaluar?',
      options: [
        'Cómo le va a K-J contra las manos con las que sube ese jugador',
        'Si el botón sigue hablando último después del flop',
      ],
      explanation: 'Su rango de apertura puede contener A-K y K-Q. Ligar un rey todavía puede dejar a K-J por detrás.',
      retryExample: 'Abrirías A-9 cuando todos se retiran hasta ti. Frente a alguien que abre de forma selectiva, haz una lista de los ases más fuertes con los que podría subir antes de decidir si igualas.',
    },
  },

  'understand-a-re-raise': {
    headline: 'Entiende Una Resubida',
    summary: 'Subir sobre una subida de apertura se llama three-bet. Las manos fuertes pueden recibir con gusto un call. Un farol, en cambio, necesita que los rivales se retiren con suficiente frecuencia.',
    workedExample: 'La ciega grande es 2. Un rival sube a 6 y tú resubes a 18 con dos ases. Tu resubida es el three-bet.',
    sections: [
      {
        heading: '3-Bet Por Valor: Construye Botes Con Tus Mejores Manos',
        paragraphs: [
          'Como mostró la Lección 2.1.2, la ciega grande cuenta como la primera apuesta, la subida de apertura es la segunda y una resubida sobre una apertura se llama 3-bet. Tu razón principal para hacer 3-bet es el valor: meter más fichas en el bote mientras tu mano normalmente va por delante.',
          'Contra una apertura temprana o media, tus 3-bets de valor centrales son QQ+, AKs y AKo (más JJ y AQs contra aperturas del cutoff y del botón).',
        ],
        bullets: [
          'Tamaño Estándar Del 3-Bet En Posición (IP): 3x el tamaño de la apertura (por ejemplo, frente a una apertura de 2.5BB, 3-bet a 7.5BB-8BB).',
          'Tamaño Estándar Del 3-Bet Fuera De Posición (OOP): 4x el tamaño de la apertura (por ejemplo, frente a una apertura de 2.5BB desde SB o BB, 3-bet a 10BB) para negar calls baratos con posición.',
          'Cuando haces 3-bet con QQ+, también encareces la entrada a los jugadores detrás de ti, así no llevas a cuatro jugadores a un flop con un par de damas.',
        ],
        mathBox: {
          formula: 'Eliminación de cartas: tener el A♠ le quita un as a las manos más fuertes del villano',
          inputs: 'Sin ningún as en tu mano: AA = 6 combinaciones, AK = 16 combinaciones',
          result: 'Tener el A♠ reduce las AA del villano a 3 combinaciones (la mitad) y las AK a 12 combinaciones (una cuarta parte menos).',
        },
      },
      {
        heading: '3-Bet Ligero Con Bloqueadores (A5s, A4s, KTs)',
        paragraphs: [
          'Si solo haces 3-bet con AA, KK, QQ y AK, los rivales atentos simplemente tiran todas sus manos medias cuando haces 3-bet y nunca te pagan. Añadir un puñado de 3-bets «ligeros» equilibra tu rango y gana el dinero muerto, es decir, las fichas que ya están en el bote de quien abrió y de las ciegas. Un 3-bet ligero es un semifarol: una subida con una mano que probablemente va por detrás pero que todavía puede mejorar si te igualan.',
          'Un bloqueador es una carta de tu mano que hace menos probables ciertas manos del rival, porque tienes una de las cartas que él necesitaría. Las mejores manos de 3-bet ligero para principiantes son los ases suited de rueda como A♠ 5♠ y A♥ 4♥. Su as es un bloqueador (reduce a la mitad las combinaciones de AA del rival), y siguen teniendo buena jugabilidad postflop (proyectos de color máximo y escaleras al cinco) cuando te igualan.',
        ],
        bullets: [
          'Elige 3-bets ligeros justo por debajo de tu umbral para igualar: manos demasiado débiles para igualar con comodidad, pero que llevan un as o un rey como bloqueador y son suited.',
          'Apunta a quienes abren amplio desde posición tardía (cutoff y botón), que deben tirar una buena parte de su rango de apertura del 28%-44% ante un 3-bet.',
          'Evita el 3-bet ligero contra nits muy ajustados que abren desde UTG o contra calling stations sueltas que nunca se retiran preflop.',
        ],
      },
    ],
    keyTakeaways: [
      'Haz 3-bet por valor con QQ+, AKs y AKo contra cualquier asiento (ampliando a JJ y AQs contra aperturas desde posición tardía).',
      'Usa cerca de 3x el tamaño de la apertura cuando haces 3-bet en posición y cerca de 4x cuando haces 3-bet fuera de posición.',
      'Los ases suited de rueda (A5s, A4s) son buenos 3-bets ligeros porque el as bloqueador reduce las combinaciones de AA y AK del rival y conserva equity de color máximo.',
    ],
    mythBuster: {
      myth: 'Un buen 3-bet de farol puede ser cualquier mano débil al azar como 83o, siempre que actúes con confianza.',
      truth: 'Farolear con 83o no tiene ningún bloqueador de AA/KK/AK y liga flops pésimos cuando te igualan. Los bloqueadores (A5s, A4s, K5s) consiguen más retiradas preflop y ganan más botes después del flop.',
    },
    beginnerTrap: 'Hacer un mini 3-bet (por ejemplo, subir de 2.5BB a 5BB), que le da a quien abrió un precio barato para igualar con todo su rango y te quita la mayor parte de tu fold equity.',
    proTip: 'En mesas en vivo de límites bajos donde los jugadores igualan 3-bets con demasiada facilidad, inclínate más hacia el valor (haz 3-bet solo con tus manos más fuertes, como JJ+, AQ+ y KQs) y usa menos faroles ligeros.',
    quickCheck: {
      prompt: 'La ciega grande es 2. Un jugador sube a 6 y tú subes a 18. ¿Qué acción es el three-bet?',
      options: [
        'La subida a 6',
        'Tu subida a 18',
        'Poner la ciega grande',
      ],
      feedback: 'La ciega grande es la primera apuesta. La subida de apertura es la segunda apuesta, y la siguiente subida se llama three-bet.',
    },
    transferExample: {
      prompt: 'Las ciegas son 1 y 2. Un jugador sube a 5 y otro sube a 15. ¿Cómo se llama la subida a 15?',
      options: [
        'Primera apuesta',
        'Three-bet',
      ],
      explanation: 'La ciega grande cuenta como la primera apuesta preflop, la apertura es la segunda y la resubida la tercera.',
      retryExample: 'Las ciegas son 2 y 4. El cutoff abre a 10 y el botón sube a 30. La resubida del botón es el three-bet.',
    },
  },

  'defend-the-big-blind': {
    headline: 'Defiende La Ciega Grande',
    summary: 'La ciega grande que pusiste ya cuenta para el call. Revisa cuánto más necesitas, el tamaño del bote y si otro jugador puede subir.',
    workedExample: 'Pusiste 2 y enfrentas una subida a 5. Necesitas 3 más para igualar. Un jugador que no ha puesto nada necesitaría los 5 completos.',
    sections: [
      {
        heading: 'Las Dos Ventajas Matemáticas De La Ciega Grande',
        paragraphs: [
          'En la Lección 3.3.1 aprendiste por qué igualar subidas en frío fuera de las ciegas es peligroso. La ciega grande (BB) rompe ese patrón por dos razones matemáticas:',
          'Primero, ya pagaste 1BB al bote, así que enfrentar una apertura de 2.5BB te cuesta solo 1.5BB más para disputar un bote de 4BB. Segundo, cierras la acción preflop: una vez que igualas, ves el flop sin riesgo de que alguien detrás de ti haga un squeeze.',
        ],
        bullets: [
          'Frente a una apertura de 2.5BB en la BB, igualas 1.5BB para ganar las 4BB que ya están en el bote. Con el método de las probabilidades del bote de la Lección 3.3.1: 1.5 / (4 + 1.5) = 1.5 / 5.5 = 27.3% de equity necesaria.',
          'En cambio, un jugador fuera de las ciegas que enfrenta exactamente la misma apertura de 2.5BB iguala 2.5BB en un bote de 4BB: 2.5 / 6.5 = 38.5% de equity necesaria, y además todavía puede llegarle un 3-bet desde atrás.',
          'Frente a una apertura más grande de 3BB en la BB, igualas 2BB en un bote de 4.5BB: 2 / 6.5 = 30.8%, así que ajustas tu rango en consecuencia.',
        ],
        mathBox: {
          formula: 'Precio del call en la BB = (Tamaño de la apertura − 1BB) / (Bote total después del call)',
          inputs: 'Frente a una apertura de 2.5BB (bote antes del call = 0.5 SB + 1 BB + 2.5 de la apertura = 4BB; call = 1.5BB)',
          result: '27.3% de equity necesaria en la BB frente a 38.5% fuera de las ciegas',
        },
      },
      {
        heading: 'Defiende Con Las Manos Correctas',
        paragraphs: [
          'Recibir un descuento no significa igualar con cualquier par de cartas. Recuerda que jugarás toda la mano postflop fuera de posición, así que ganarás menos de lo que sugiere tu equity bruta: hablar primero hace más difícil ver cartas baratas, y tirarás algunas manos que habrían ganado.',
          'Defiende con manos que ligan pares, escaleras y colores limpios: conectores suited (87s, 76s, 65s), manos suited con hueco (97s, 86s), reyes y damas suited (K7s, Q8s) y pares de mano. Sigue tirando manos offsuit desconectadas como J4o, T3o y 83o.',
        ],
        bullets: [
          'Contra una apertura amplia de 2.5BB desde el botón: defiende con amplitud (cerca del 45%-55% en total entre calls y 3-bets), incluida la mayoría de las cartas suited y las manos offsuit conectadas (T9o, 98o).',
          'Contra una apertura ajustada de 3BB desde UTG: ajusta mucho. Tira las broadways offsuit débiles (KTo, QTo, A9o) y defiende sobre todo con cartas suited, pares y 3-bets de valor fuertes.',
          'No dejes que «ya puse 1BB» te arrastre a un call por costo hundido. Esa 1BB ahora pertenece al bote; evalúa solo el call de 1.5BB que tienes delante.',
        ],
        tableHighlight: {
          label: 'Descuento De La Ciega Grande Y Cierras La Acción',
          note: 'Solo 27.3% de precio según las probabilidades del bote frente a una apertura de 2.5BB: defiende amplio con manos suited y conectadas contra BTN, y ajustado contra UTG.',
        },
      },
    ],
    keyTakeaways: [
      'En la BB frente a una apertura de 2.5BB, necesitas solo 27.3% de equity bruta (comparado con 38.5% fuera de las ciegas) y cierras la acción sin riesgo de squeeze.',
      'Defiende más amplio contra aperturas pequeñas desde posición tardía (BTN/CO) y más ajustado contra aperturas grandes desde posición temprana (UTG).',
      'Prioriza manos suited y conectadas que conservan jugabilidad postflop fuera de posición; sigue tirando manos offsuit débiles como Q4o o 93o.',
    ],
    mythBuster: {
      myth: 'Si tiras tu ciega grande ante los robos, dejas que los rivales te pasen por encima, así que deberías defender con casi cualquier par de cartas.',
      truth: 'Defender manos offsuit débiles como 83o o J3o fuera de posición pierde más que retirarte. Perder 1BB al retirarte es mejor que perder 3BB pasando y retirándote o quedando dominado después del flop.',
    },
    beginnerTrap: 'Usar el mismo rango amplio de calls con el que defiendes contra el botón frente a una apertura en vivo de 4BB desde UTG, y perder fichas fuera de posición con manos offsuit débiles.',
    proTip: 'Ajusta tu defensa en la BB según dos variables: el tamaño de la subida de quien abre (apertura más pequeña = defiende más amplio) y su asiento (asiento más tardío = defiende más amplio).',
    quickCheck: {
      prompt: 'Pusiste 2 en la ciega grande y enfrentas una subida a 5. ¿Cuánto más debes poner para igualar?',
      options: [
        '3 fichas',
        '5 fichas',
        '7 fichas',
      ],
      feedback: 'Las fichas que pusiste cuentan para el precio. Añade 3 a tus 2 para igualar el total de 5.',
    },
    transferExample: {
      prompt: 'Pusiste una ciega grande de 4 fichas. Alguien sube a 14. ¿Cuánto más para igualar?',
      options: [
        '10',
        '14',
      ],
      explanation: 'Resta de 14 las 4 que ya están comprometidas.',
      retryExample: 'Pusiste una ciega grande de 3 y enfrentas una subida a 12. Los 3 ya están comprometidos, así que te faltan 9 más para igualar.',
    },
  },

  'raise-after-raise-and-call': {
    headline: 'Sube Después De Una Subida Y Un Call',
    summary: 'Una resubida después de que un jugador abre y otro iguala se llama squeeze. Ten en cuenta a ambos rivales antes de comprometer fichas.',
    workedExample: 'Un jugador sube a 6, otro iguala 6 y tú subes a 24. Tanto quien abrió como quien igualó deben decidir ahora si continúan.',
    sections: [
      {
        heading: 'Por Qué Una Situación De Squeeze Es Valiosa',
        paragraphs: [
          'Imagina esta situación común: el hijack abre a 2.5BB, el cutoff hace flat-call de 2.5BB (solo iguala en lugar de resubir) y la acción te llega en el botón o en las ciegas. Ahora hay 6.5BB de dinero muerto (2.5 + 2.5 + las 1.5BB de las ciegas) en el centro.',
          'El flat-call del cutoff además suele estar «limitado» (capped, Lección 3.2.1): con AA, KK, QQ o AK la mayoría de los jugadores habría hecho 3-bet ellos mismos. Y quien abrió desde el hijack queda en una situación difícil: si iguala tu gran resubida, el cutoff detrás de él todavía podría despertar con una mano grande y resubir.',
        ],
        bullets: [
          'Como quien igualó está limitado y quien abrió queda atrapado en medio, un squeeze suele conseguir más retiradas que un 3-bet normal contra un solo jugador que abre.',
          'Fórmula Del Tamaño Del Squeeze: tamaño estándar del 3-bet + 2BB a 3BB por cada jugador que igualó en medio. Frente a una apertura de 2.5BB + 1 call, haz squeeze a cerca de 10BB-11BB IP o a cerca de 12BB-13BB OOP.',
          'Núcleo De Squeeze Por Valor: QQ+, AKs, AKo, JJ, AQs (más amplio, añadiendo TT, AJs y KQs, desde el botón contra jugadores sueltos que abren e igualan).',
          'Candidatas Para Squeeze De Farol O Semifarol: ases suited (A5s-A2s, AJs, ATs) y broadways suited (KQs, KJs, QJs), que bloquean manos fuertes y se juegan con soltura si te igualan.',
        ],
        mathBox: {
          formula: 'Punto de equilibrio de un farol puro = Fichas que arriesgas / (Fichas que arriesgas + Bote antes del squeeze)',
          inputs: 'Squeeze a 11BB desde el botón (sin ciega puesta) en un bote de 6.5BB (2.5 de apertura + 2.5 de call + 1.5 de ciegas)',
          result: '11 / (11 + 6.5) = 62.9%: si todos se retiran con esa frecuencia, el squeeze gana aunque nunca ganaras después del flop, y con A5s o KQs todavía ganas algunos botes cuando te igualan.',
        },
      },
      {
        heading: 'Cuándo No Hacer Squeeze Ligero',
        paragraphs: [
          'Un squeeze de farol depende de la fold equity. Si quien abrió es un nit ajustado desde UTG y quien igualó es una calling station en vivo que nunca tira ninguna carta suited preflop, mantén tu rango de squeeze estrictamente cargado de valor (JJ+, AK, AQs).',
          'No hagas tu squeeze demasiado pequeño. Hacer squeeze a 7BB sobre una apertura de 2.5BB y dos calls invita a un bote grande de cuatro jugadores.',
        ],
        bullets: [
          'Mucho dinero muerto más un flat-call limitado forman una buena situación de squeeze.',
          'Sube el tamaño de forma clara (+2BB a 3BB por cada jugador que igualó) para que los rivales no reciban probabilidades rentables para hacer flat-call a tu squeeze.',
        ],
      },
    ],
    keyTakeaways: [
      'Un squeeze es un 3-bet sobre una subida de apertura más uno o más flat-calls en medio.',
      'Quienes igualan suelen tener rangos limitados (sin AA/KK/QQ/AK), lo que añade dinero muerto y fold equity.',
      'Haz tu squeeze más grande que un 3-bet normal (+2BB a +3BB por cada jugador que igualó) para que nadie reciba probabilidades del bote baratas para igualar.',
    ],
    mythBuster: {
      myth: 'Cuando alguien sube y otro jugador iguala, deberías simplemente igualar también con JJ o AQs para ver un flop seguro.',
      truth: 'Hacer flat-call con JJ o AQs invita a todavía más jugadores detrás de ti y deja que manos débiles te superen en un bote multijugador. Hacer squeeze aísla a un rival o gana el dinero muerto de inmediato.',
    },
    beginnerTrap: 'Usar un tamaño normal de 3-bet de 3x (7.5BB) cuando hay una apertura más dos calls: en cuanto un jugador iguala, todos los demás reciben un precio muy bueno para entrar.',
    proTip: 'Cada vez que veas a alguien que abre más un jugador suelto que hace flat-call, busca una razón para hacer squeeze (con valor o con bloqueadores suited fuertes) en lugar de igualar también de forma pasiva.',
    quickCheck: {
      prompt: 'Un jugador sube a 6, otro iguala y tú subes a 24. ¿Qué jugadores enfrentan el nuevo precio?',
      options: [
        'Solo quien subió primero',
        'Tanto quien subió primero como quien igualó',
        'Solo quien igualó',
      ],
      feedback: 'Tu resubida después de una subida y un call es un squeeze. Cada jugador que sigue en la mano debe responder a la nueva apuesta.',
    },
    transferExample: {
      prompt: 'Subes a 20 después de una subida y un call. ¿Quien igualó puede seguir pagando su precio original?',
      options: [
        'Sí',
        'No',
      ],
      explanation: 'Cada jugador que queda debe igualar el nuevo total, subir si está permitido o retirarse.',
      retryExample: 'Alguien abre a 5, otro jugador iguala 5 y luego tú haces squeeze a 19. Quien igualó ahora necesita 14 más si el precio se queda en 19.',
    },
  },

  'think-before-calling': {
    headline: 'Piensa Antes De Igualar',
    summary: 'Igualar una subida con jugadores todavía detrás de ti deja abiertas las apuestas. Un jugador posterior puede volver a subir y cambiar el precio.',
    workedExample: 'Igualas una subida desde la ciega pequeña. La ciega grande todavía puede subir, así que tu call no garantizó ver el flop a ese precio.',
    sections: [
      {
        heading: 'Por Qué Igualar En Frío Desde La Ciega Pequeña Pierde Fichas',
        paragraphs: [
          'Cuando el cutoff sube a 2.5BB y la acción te llega en la ciega pequeña con manos como ATo, KJo o 66, igualar 2BB parece tentador por la media ciega que ya pusiste. En la práctica, la ciega pequeña es el peor asiento de la mesa para igualar en frío.',
          'Tres problemas golpean a la vez a quien iguala en frío desde la ciega pequeña:',
        ],
        bullets: [
          '1. Descuento Pequeño Y Acción Abierta: las fichas que pusiste son solo 0.5BB (la ciega grande tiene 1BB), y aun así no cierras la acción: la ciega grande está justo detrás de ti y puede hacer squeeze o también igualar barato.',
          '2. La Peor Posición Postflop: hablas primero en el flop, el turn y el river contra cada rival que siga en el bote.',
          '3. El Lastre Del Rake (En Partidas De Cash): entrar en botes multijugador dudosos fuera de posición paga rake sobre ventajas pequeñas y convierte calls en el límite en calls perdedores.',
        ],
        tableHighlight: {
          label: 'Ciega Pequeña Frente A Una Subida: 3-Bet O Retírate',
          note: 'Eliminar los calls en frío desde SB evita que la BB te haga squeeze y que juegues rangos limitados OOP.',
        },
      },
      {
        heading: 'El Plan De «3-Bet O Retírate»',
        paragraphs: [
          'Muchos jugadores ganadores online y en vivo usan una estrategia casi pura de «3-bet o retírate» desde la ciega pequeña. Desde el hijack y el cutoff contra aperturas anteriores también se inclinan por el 3-bet o la retirada, y solo conservan unos pocos calls con pares y manos suited fuertes como AJs o KQs.',
          'Si tu mano es lo bastante fuerte para seguir contra quien abrió (por ejemplo, TT+, AQs+, AKo, KQs, más algunos faroles seleccionados con ases suited de rueda contra aperturas tardías), haz 3-bet a cerca de 4x el tamaño de la apertura. Si no, retírate y conserva tus fichas.',
        ],
        bullets: [
          'La rara excepción: igualar en frío con un par de mano muy pequeño (77-22) en una partida en vivo pasiva, con pocos 3-bets, cuando los stacks son muy profundos (150BB+) y la ciega grande rara vez hace squeeze.',
          'En los asientos medios (HJ frente a una apertura desde UTG), mantén también los calls en frío muy ajustados: prefiere hacer 3-bet con manos premium y tirar manos offsuit dominadas como AJo y KQo.',
          'Recuerda: el botón y la ciega grande son tus asientos principales para igualar; la ciega pequeña es tu asiento de 3-bet o retírate.',
        ],
      },
    ],
    keyTakeaways: [
      'La ciega pequeña es el peor asiento para igualar subidas en frío, porque juegas OOP contra todos y enfrentas squeezes de la ciega grande.',
      'Usa una estrategia de 3-bet o retírate desde la ciega pequeña cuando enfrentas una subida de apertura.',
      'Reserva la mayoría de tus flat-calls preflop para el botón (posición después del flop) y la ciega grande (descuento de 1BB y cierras la acción).',
    ],
    mythBuster: {
      myth: 'Como ya puse media ciega en la ciega pequeña, recibo buenas probabilidades del bote para igualar subidas con manos como KTo y QJo.',
      truth: 'Ese descuento de 0.5BB no se acerca ni de lejos a compensar el hablar primero en las tres calles postflop y el riesgo de un squeeze de la ciega grande detrás de ti.',
    },
    beginnerTrap: 'Igualar en frío subidas de 3BB desde la ciega pequeña con A9o, KJo o QTo, recibir un squeeze de la ciega grande y tirar 3BB una y otra vez.',
    proTip: 'Revisa tus manos recientes en el Historial de Manos de Smarter.Poker. Si encuentras calls en frío desde la ciega pequeña frente a aperturas, convertirlos en 3-bet o retírate es una de las correcciones más rápidas que puede hacer un principiante.',
    quickCheck: {
      prompt: 'Igualas una subida desde la ciega pequeña. La ciega grande todavía tiene cartas. ¿Qué puede hacer?',
      options: [
        'Solo pasar',
        'Solo retirarse',
        'Retirarse, igualar o subir',
      ],
      feedback: 'Igualar empata el precio actual. Un jugador que todavía no ha hablado puede volver a subir.',
    },
    transferExample: {
      prompt: 'La ciega pequeña iguala una subida de apertura. ¿Está cerrada la acción si la ciega grande no ha hablado?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'La ciega grande todavía tiene una decisión, incluida una resubida legal.',
      retryExample: 'Un botón sube, la ciega pequeña iguala y la ciega grande todavía tiene cartas. La ciega grande puede retirarse, igualar o hacer una subida legal.',
    },
  },

  'count-helpful-cards': {
    headline: 'Cuenta Las Cartas Que Te Ayudan',
    summary: 'Un out es una carta no vista que puede mejorar tu mano hasta convertirla en ganadora. Cuenta cada candidata una sola vez y piensa si también mejora a tu rival.',
    workedExample: 'Tienes dos corazones y el flop trae dos corazones más. Existen trece corazones y ves cuatro, así que quedan nueve corazones sin ver.',
    sections: [
      {
        heading: 'Cinco Cuentas De Outs Para Memorizar',
        paragraphs: [
          'Hasta ahora esta fase ha usado algunos porcentajes para elegir manos antes del flop. Este curso muestra de dónde salen esos números, empezando por los outs: un out es una carta no vista que mejoraría tu mano hasta una con la que esperas ganar.',
          'En el flop ves 5 cartas (tus 2 cartas privadas + 3 cartas del tablero), así que quedan 47 cartas no vistas. Las cartas de los rivales también cuentan como no vistas, porque no puedes verlas. En el turn quedan 46 cartas no vistas. Contar cuántas de esas cartas no vistas son outs es la base de las matemáticas del póker.',
          'Memoriza estas cinco cuentas de todos los días para no tener que contar con los dedos en la mesa:',
        ],
        bullets: [
          'Proyecto De Color (4 cartas de un mismo palo): 9 outs (13 cartas del palo menos las 4 que ves).',
          'Proyecto De Escalera Abierta / OESD (por ejemplo, 8-7 en 9-6-2): 8 outs (cualquiera de los cuatro 5s o de los cuatro Ts).',
          'Proyecto De Escalera Interna O Gutshot (por ejemplo, J-T en K-9-4): 4 outs (solo las cuatro damas).',
          'Par De Mano Que Busca Un Set (por ejemplo, 7-7 en K-J-4): 2 outs (los dos sietes que quedan).',
          'Proyecto Combinado (Proyecto De Color + OESD, por ejemplo, 8♠ 7♠ en 9♠ 6♠ 2♦): 15 outs (9 picas + 6 cartas de escalera que no son picas; no cuentes dos veces el 5♠ y el T♠).',
        ],
        mathBox: {
          formula: 'Cartas no vistas = 52 − las cartas que puedes ver',
          inputs: 'En el flop ves 5 cartas (tus 2 cartas propias y 3 del tablero). En el turn ves 6.',
          result: '52 − 5 = 47 cartas no vistas en el flop, y 52 − 6 = 46 en el turn.',
        },
      },
      {
        heading: 'Detecta Los Outs Sucios (Contaminados) Antes De Que Te Atrapen',
        paragraphs: [
          'No todas las cartas que forman tu mano son outs limpios. Un «out sucio» completa tu proyecto y al mismo tiempo le da a tu rival una mano todavía más fuerte.',
          'Supón que tienes J♦ T♦ en un flop Q♠ 9♠ 3♣ con un proyecto de escalera abierta (8 outs en bruto). Si tu rival tiene A♠ 5♠ con el proyecto de color máximo, dos de tus outs (el K♠ y el 8♠) te dan escalera pero a él le dan color. En realidad tienes solo 6 outs limpios, no 8.',
        ],
        bullets: [
          'Outs de escalera que completan un color: descuenta 2 outs de un OESD cuando un tablero de dos palos (dos cartas de un mismo palo) significa que el rival (el villano, Lección 2.1.5) puede tener un proyecto de color.',
          'Outs de color que emparejan el tablero: si un rival puede tener ya doble par o un set, las cartas que emparejan el tablero pueden darle un full house, así que esas cartas pueden ser sucias para tu proyecto de color.',
          'Outs de sobrecartas (por ejemplo, A-K sin ligar un flop J-9-4): cuenta los 6 outs en bruto (tres ases y tres reyes) como unos 3-4 outs, porque un rival puede tener ya doble par o algo mejor, o un as o un rey también puede ayudarle a él.',
        ],
      },
    ],
    keyTakeaways: [
      'Memoriza las cinco cuentas básicas: proyecto de color = 9, OESD = 8, gutshot = 4, par de mano a set = 2, combinado de color más OESD = 15.',
      'Nunca cuentes dos veces las cartas que completan a la vez una escalera y un color.',
      'Resta los outs sucios: cartas que completan tu proyecto pero le dan a tu rival un color más alto, una escalera más alta o un full house.',
    ],
    mythBuster: {
      myth: 'Si tienes un proyecto de color Y un proyecto de escalera abierta, tienes 9 + 8 = 17 outs.',
      truth: 'Dos cartas (una en cada extremo de la escalera) son de tu palo del color y ya se contaron en los 9 outs de color. Sumarlas dos veces es un error común: un combinado de color más OESD tiene 15 outs, no 17.',
    },
    beginnerTrap: 'Contar los 8 outs de un proyecto de escalera abierta en un flop de dos palos, o contar outs de kicker débil cuando estás dominado, lo que lleva a malos calls con mucha menos equity real de la que creías.',
    proTip: 'Cuando dudes frente a una apuesta grande que parece fuerte, quita 1 a 2 outs de tu cuenta en bruto como margen de seguridad por los outs sucios y las probabilidades implícitas inversas.',
    quickCheck: {
      prompt: 'Tienes dos corazones y ves dos corazones en el flop. ¿Cuántos corazones quedan sin ver?',
      options: [
        'Once',
        'Nueve',
        'Trece',
      ],
      feedback: 'Hay trece corazones en la baraja. Resta los cuatro que puedes ver. Otro corazón forma tu color, aunque una mano más fuerte todavía podría ganar.',
    },
    transferExample: {
      prompt: 'Tienes dos tréboles. Hay dos tréboles en el flop. ¿Cuántos tréboles quedan sin ver?',
      options: [
        '11',
        '9',
      ],
      explanation: 'La baraja tiene 13 tréboles. Cuatro están a la vista, así que quedan nueve.',
      retryExample: 'Hay 13 diamantes. Con A♦ 6♦ en K♦ 9♦ 3♣ ya cuentas cuatro. Los otros nueve diamantes no están a la vista.',
    },
  },

  'estimate-a-draw': {
    headline: 'Estima Un Proyecto',
    summary: 'Con una carta por salir, el doble de tus outs te da un porcentaje aproximado de ligar. Con dos cartas por salir, cuatro veces tus outs es una guía aproximada para los proyectos comunes.',
    workedExample: 'Con nueve outs y una carta por salir, estima cerca del 18% con la regla del dos. Es una aproximación rápida para tomar una decisión.',
    sections: [
      {
        heading: 'Equity Mental En Un Segundo En La Mesa',
        paragraphs: [
          'Las matemáticas exactas de la baraja usan 47 cartas no vistas en el flop y 46 cartas no vistas en el turn. Dividir entre 47 o 46 de cabeza con un reloj de 20 segundos es lento, así que los jugadores de póker usan la regla del 4 y del 2:',
        ],
        bullets: [
          'En El Flop (2 cartas por salir, como cuando enfrentas un all-in): Outs × 4 da un porcentaje aproximado de probabilidad de ligar antes del river.',
          'En El Turn (1 carta por salir): Outs × 2 da un porcentaje aproximado de probabilidad de ligar en el river.',
          'Importante: si enfrentas una apuesta en el flop y esperas otra apuesta grande en el turn si no ligas, usa outs × 2 solo para la siguiente carta. Usa outs × 4 solo cuando vayas a ver las dos cartas (all-in, o cuando esperas una carta de turn gratis).',
        ],
        mathBox: {
          formula: 'Probabilidad exacta con dos cartas por salir = 1 − ((47 − outs)/47 × (46 − outs)/46)',
          inputs: 'Las probabilidades exactas de la baraja comparadas con la regla del 4 y del 2 en los proyectos básicos',
          result: 'Dos cartas por salir, exacto frente a la regla del 4: proyecto de color (9 outs) 35% frente a 36%; proyecto de escalera abierto (8 outs) 31.5% frente a 32%; gutshot (4 outs) 16.5% frente a 16%; par de mano a set (2 outs) 8.4% frente a 8%.',
          ruleOf4And2: 'Una carta por salir, exacto frente a la regla del 2: proyecto de color 19.6% frente a 18%; proyecto de escalera abierto 17.4% frente a 16%; gutshot 8.7% frente a 8%; set 4.3% frente a 4%.',
        },
      },
      {
        heading: 'Dónde Se Desvía El Atajo (Proyectos Grandes)',
        paragraphs: [
          'Compara los números exactos del recuadro de antes en esta lección: hasta 9 outs, la regla del 4 acierta con un margen de cerca de 1 punto porcentual (9 outs = 35% exacto frente a 36% con la regla del 4). Eso basta para el cálculo mental.',
          'Con 10 o más outs, la regla del 4 empieza a sobreestimar, porque cuenta como dos aciertos los desarrollos en los que tanto el turn como el river son outs, cuando solo necesitas uno. Con un proyecto combinado de 15 outs, la regla del 4 dice 60%, mientras que la probabilidad de ligar al menos una de esas cartas antes del river es del 54.1%. Ajuste opcional para 9+ outs en el flop: (Outs × 4) − (Outs − 8). Para 15 outs: 60 − 7 = 53%, a cerca de 1 punto porcentual de 54.1%.',
        ],
        bullets: [
          'En el turn (queda 1 carta), la regla del 2 subestima un poco, porque 1/46 es 2.17%, no 2% (9 outs = 19.6% exacto frente a 18% con la regla del 2).',
          'No uses la regla del 4 para igualar una apuesta en el flop si piensas retirarte ante una apuesta en el turn cuando no ligues: solo estás comprando una carta, así que compara con outs × 2 más las probabilidades implícitas.',
        ],
      },
    ],
    keyTakeaways: [
      'Regla del 4 (flop, viendo las dos cartas): Outs × 4. Color (9) cerca del 36% (35% exacto); OESD (8) cerca del 32% (31.5% exacto).',
      'Regla del 2 (turn, queda 1 carta): Outs × 2. Color (9) cerca del 18% (19.6% exacto); Gutshot (4) cerca del 8% (8.7% exacto).',
      'Usa la regla del 4 solo cuando estás all-in o seguro de ver el river gratis; si no, pagas carta por carta.',
    ],
    mythBuster: {
      myth: 'En el flop con un proyecto de color, siempre puedes contar con cerca del 35% de formar tu color cuando igualas una apuesta en el flop, aunque ambos jugadores todavía tengan stacks grandes detrás.',
      truth: 'Solo obtienes el 35% completo del flop al river si ves el turn y el river sin pagar de más. Si tu rival hará una apuesta grande en el turn cuando no ligues, tu probabilidad de ligar en el turn, en una sola calle, es solo del 19.1%.',
    },
    beginnerTrap: 'Usar outs × 4 para justificar igualar una apuesta grande del tamaño del bote en el flop con un gutshot de 4 outs (pensando que 16% está «bastante cerca»), y luego retirarte en el turn después de ver solo una carta.',
    proTip: 'Practica los 4 proyectos básicos como probabilidades exactas con dos cartas por salir / una carta por salir (9 outs: 35%/20%, 8: 31.5%/17%, 4: 16.5%/9%, 2: 8.4%/4%) en el Pot Odds Speed Lab de Smarter.Poker hasta que cada decisión con proyecto te salga de forma automática.',
    quickCheck: {
      prompt: 'Tienes nueve outs y queda una carta por salir. ¿Qué probabilidad estima la regla del dos?',
      options: [
        'Cerca del 18%',
        'Cerca del 9%',
        'Cerca del 36%',
      ],
      feedback: 'Multiplica nueve por dos para una estimación rápida del 18%. Con una carta por salir, la probabilidad exacta es nueve de 46, cerca del 20%.',
    },
    transferExample: {
      prompt: 'Con seis outs y una carta por salir, ¿qué porcentaje estima la regla del dos?',
      options: [
        'Cerca del 12%',
        'Cerca del 24%',
      ],
      explanation: 'Con una carta restante, multiplica los outs por aproximadamente dos.',
      retryExample: 'Con cuatro outs limpios y solo el river por salir, multiplica 4 por 2 para una estimación aproximada del 8%.',
    },
  },

  'price-of-a-call': {
    headline: 'Calcula El Precio De Un Call',
    summary: 'Divide las fichas que debes igualar entre el bote después de tu call. Esa fracción te dice con qué frecuencia necesitas ganar para no perder cuando ya no hay más apuestas.',
    workedExample: 'El bote ya contiene 30 fichas después de la apuesta de tu rival. Igualar cuesta 10. Invertirías 10 de un bote final de 40, así que tu probabilidad de equilibrio es del 25%.',
    sections: [
      {
        heading: 'Cuatro Números De Probabilidades Del Bote Para Memorizar',
        paragraphs: [
          'Las probabilidades del bote responden una sola pregunta simple: «¿Qué porcentaje de las veces debo ganar para no perder con este call?». Divide tu call entre el bote después de tu call. El bote después de tu call es el bote antes de la apuesta, más la apuesta, más tu call. Como tu call iguala la apuesta, el mismo precio puede escribirse como Apuesta ÷ (Bote antes de la apuesta + 2 × Apuesta).',
          'Como la mayoría de las apuestas quedan cerca de cuatro fracciones estándar del bote, memorizar estos cuatro números te ahorra casi todas las divisiones:',
        ],
        bullets: [
          'Una apuesta de un tercio del bote pide 20% de equity. Con un bote de 3 y una apuesta de 1, igualas 1 en un bote final de 5, y 1 de cada 5 es 20%.',
          'Una apuesta de medio bote pide 25% de equity. Con un bote de 2 y una apuesta de 1, igualas 1 en un bote final de 4, y 1 de cada 4 es 25%.',
          'Una apuesta de dos tercios del bote pide 28.6% de equity. Con un bote de 3 y una apuesta de 2, igualas 2 en un bote final de 7, y 2 de cada 7 es 28.6%.',
          'Una apuesta del tamaño del bote pide 33.3% de equity. Con un bote de 1 y una apuesta de 1, igualas 1 en un bote final de 3, y 1 de cada 3 es 33.3%.',
        ],
        mathBox: {
          formula: 'Equity necesaria = Apuesta / (Bote antes de la apuesta + 2 × Apuesta)',
          inputs: 'Tamaños de apuesta estándar de un tercio, la mitad, dos tercios y todo el bote',
          result: 'Un tercio del bote pide 20%, medio bote 25%, dos tercios 28.6% y un bote completo 33.3%.',
        },
      },
      {
        heading: 'Compara Tu Equity Con El Precio En Dos Segundos',
        paragraphs: [
          'Paso 1: estima tu equity (la regla del 4 y del 2 para los proyectos, o tu tasa de victorias estimada contra el rango del villano en el river). Paso 2: relaciona el tamaño de la apuesta del villano con los 4 números clave. Si tu equity es mayor que la equity necesaria, el call gana fichas en promedio cuando no siguen más apuestas.',
          'Ejemplo: en el turn el bote es de 100 fichas y el villano apuesta 33 fichas (un tercio del bote). Tienes un proyecto de color de 9 outs (19.6% de probabilidad de ligar en el river). El precio es 33 / (100 + 33 + 33) = 33 / 166 = 19.9%, cerca del número clave del 20%. Estás casi exactamente en equilibrio solo con las probabilidades directas, así que unas pocas fichas extra ganadas después cuando ligas (probabilidades implícitas, Lección 3.4.4) hacen rentable el call.',
          'Ahora cambia la apuesta del villano en el turn a 100 fichas (una apuesta del tamaño del bote). Igualar ahora requiere 33.3% de equity, mientras que tu proyecto de color en el turn solo liga el 19.6% de las veces: una retirada clara salvo que haya grandes probabilidades implícitas.',
        ],
        bullets: [
          'Cuidado con el error de principiante más común: olvidar incluir tu propio call en el denominador. Igualar 50 en un bote de 100 + 50 (apuesta) es 50 / 200 = 25%, no 50 / 150 = 33.3%.',
          'En el river frente a una apuesta del tamaño del bote, solo necesitas atrapar un farol más de 1 de cada 3 veces (33.3%) para que pagar a un posible farol sea rentable.',
        ],
      },
    ],
    keyTakeaways: [
      'Memoriza los 4 números clave: un tercio del bote pide 20%, medio bote 25%, dos tercios 28.6% y un bote completo 33.3%.',
      'Incluye siempre tu propio call en el bote final: Call ÷ (Bote antes de la apuesta + Apuesta + Tu call).',
      'Compara la equity de tu mano directamente con la equity necesaria: cuando tu equity es mayor que el precio, igualar es rentable en promedio (la Lección 3.4.4 lo llama +EV).',
    ],
    mythBuster: {
      myth: 'Necesitas ganar más del 50% de las veces para que un call sea rentable.',
      truth: 'Como las fichas que ya hay en el bote están en el centro, rara vez necesitas 50% de equity para igualar. Frente a una apuesta de medio bote, ganar apenas más del 25% (1 de cada 4 veces) da ganancia a largo plazo.',
    },
    beginnerTrap: 'Olvidar sumar tu propio call al denominador al calcular las probabilidades del bote, lo que hace que cada call parezca peor de lo que es.',
    proTip: 'Di los cuatro números en voz alta una vez al día: «Un tercio es 20, la mitad es 25, dos tercios es 29, el bote es 33». En una semana sabrás el precio de los tamaños de apuesta comunes sin tener que calcularlos.',
    quickCheck: {
      prompt: 'El bote contiene 30 fichas después de una apuesta en el river. Igualar cuesta 10. ¿Con qué frecuencia debes ganar para no perder, sin contar comisiones ni empates?',
      options: [
        'Una vez de cada tres',
        'Una vez de cada dos',
        'Una vez de cada cuatro',
      ],
      feedback: 'Igualar deja el bote final en 40 fichas. Tu call de 10 fichas es una cuarta parte de ese total.',
    },
    transferExample: {
      prompt: 'Igualar en el river cuesta 8 y el bote ya tiene 24 incluida la apuesta. ¿Cuál es el porcentaje de victorias de equilibrio?',
      options: [
        '33%',
        '25%',
      ],
      explanation: 'El bote final sería de 32. Tu call de 8 fichas es una cuarta parte de él.',
      retryExample: 'El bote tiene 35 después de la apuesta en el river e igualar cuesta 15. El bote final sería de 50, así que el equilibrio es 15 dividido entre 50, o 30%.',
    },
  },

  'beyond-one-result': {
    headline: 'Mira Más Allá De Este Resultado',
    summary: 'El valor esperado describe el resultado promedio de repetir una decisión. Las fichas que podrías ganar después pueden importar, pero esos calls futuros son inciertos.',
    workedExample: 'Un call puede ser rentable en promedio aunque pierda esta mano en particular. Anota tanto las posibles ganancias como las pérdidas antes de juzgarlo.',
    sections: [
      {
        heading: 'Valor Esperado (+EV): Cómo Llevan La Cuenta Los Jugadores Ganadores',
        paragraphs: [
          'El valor esperado (EV) es la ganancia o pérdida promedio de fichas que genera una decisión si repitieras exactamente esa situación miles de veces. Una decisión con EV positivo se llama +EV; una con EV negativo es -EV. Una decisión +EV gana dinero a largo plazo aunque hoy pierdas esa mano concreta.',
          'Fórmula: EV(Call) = (% de victoria × Fichas que ganas) − (% de derrota × Fichas que arriesgas). Supón que enfrentas una apuesta all-in de 50 fichas en un bote de 100 fichas en el flop (150 fichas en el centro por ganar) con un proyecto de color limpio de 9 outs (35% de ligar antes del river). Supón que el color gana y que cada vez que no ligas pierdes:',
        ],
        bullets: [
          'Ganas 34.97% × 150 = +52.45 fichas; pierdes 65.03% × 50 = −32.52 fichas.',
          'EV neto = 52.45 − 32.52, cerca de +19.9 fichas por call en promedio. Aunque no ligas casi dos tercios de las veces, el call gana cerca de 19.9 fichas cada vez que lo haces, en promedio sobre muchas repeticiones.',
          'Fíjate en el contraste con el turn: si esa misma apuesta de 50 fichas en un bote de 100 ocurre en el turn (queda 1 carta, equity = 19.6%), el EV directo del call es de -10.9 fichas: negativo salvo que ganes suficientes fichas extra en el river cuando ligas.',
        ],
        mathBox: {
          formula: 'EV = (Equity × Bote por ganar) − ((1 − Equity) × Call)',
          inputs: 'Call de 50 all-in en el flop para ganar 150 con un proyecto de color de 9 outs (35%)',
          result: 'Cerca de +19.9 fichas por call, así que el call es +EV. En el turn (19.6%), el mismo call promedia -10.9 fichas y necesita cerca de 55.6 fichas extra ganadas en el river para no perder.',
        },
      },
      {
        heading: 'Probabilidades Implícitas Y La Regla De 15 A 1 Para Buscar Sets',
        paragraphs: [
          'Las probabilidades implícitas tienen en cuenta las fichas futuras que esperas ganar en calles posteriores cuando tu proyecto llega. Son la razón por la que igualar una subida preflop de 3BB con 5♠ 5♦ esperando ligar un set en el flop (lo que se llama set-mining) puede ser rentable aunque solo ligues un set en el flop cerca de 1 vez de cada 8.5.',
          'Matemática exacta: con un par de mano ligas un set (o algo mejor) en el flop el 11.8% de las veces. Igualar una subida de 3BB en un bote de 4.5BB (0.5 + 1 de ciegas + la subida de 3BB) requiere ganar aproximadamente 18BB en fichas extra postflop, en promedio, cada vez que ligas, solo para no perder. Como no siempre ganas un bote grande aunque ligues, muchos jugadores usan una regla práctica de 15 a 1 (algunos prefieren 20 a 1).',
        ],
        bullets: [
          'La Regla De 15 A 1 Para Buscar Sets: tanto tú como quien subió deberían tener stacks de al menos 15 veces el tamaño del call (por ejemplo, 45BB+ de profundidad para igualar una subida de 3BB; 150BB+ de profundidad para igualar un 3-bet de 10BB).',
          'Los proyectos disimulados tienen probabilidades implícitas altas (sets ocultos, escaleras al cinco, backdoors que nadie ve venir).',
          'Los proyectos evidentes tienen probabilidades implícitas bajas (cuando la cuarta pica llega al tablero, los rivales a menudo dejan de pagarte).',
        ],
      },
    ],
    keyTakeaways: [
      'El valor esperado (EV) mide la ganancia promedio a largo plazo; un call +EV puede perder el 65% de las veces y aun así ganar dinero en una muestra grande.',
      'Un par de mano liga un set en el flop solo el 11.8% de las veces (cerca de 1 de cada 8.5), así que revisa la regla de stacks de 15 a 1 antes de buscar sets.',
      'Las manos ocultas (sets, escaleras bien disimuladas) tienen probabilidades implícitas altas; los rivers evidentes con cuatro cartas del mismo palo tienen probabilidades implícitas bajas.',
    ],
    mythBuster: {
      myth: 'Si igualé con un proyecto de color y no ligué en el river, hice un mal call.',
      truth: 'No califiques una decisión por la carta del river. Si tu call era +EV según las probabilidades del bote y las implícitas, fue una decisión ganadora aunque no hayas ligado.',
    },
    beginnerTrap: 'Buscar sets contra un rival con stack corto (solo 25BB efectivas) frente a una subida de 3BB: incluso cuando ligas un set en el flop, no le quedan suficientes fichas para pagar las aproximadamente 7.5 veces que fallas por cada acierto.',
    proTip: 'Antes de estirar las probabilidades directas del bote con «probabilidades implícitas», hazte dos preguntas: (1) ¿A mi rival le quedan suficientes fichas? (2) ¿Mi rival es realmente de los que pagan apuestas grandes cuando llega mi carta?',
    quickCheck: {
      prompt: 'Un call pierde esta vez. ¿Qué te dice si la decisión tenía sentido?',
      options: [
        'El precio y los resultados probables cuando igualaste',
        'La siguiente carta por sí sola',
        'Si otro jugador criticó el call',
      ],
      feedback: 'El valor esperado considera el promedio de todos los resultados posibles. Una carta del river muestra solo uno de esos resultados.',
    },
    transferExample: {
      prompt: 'Un call tenía suficiente equity para el precio, pero el river te ganó. ¿La pérdida por sí sola prueba que fue un mal call?',
      options: [
        'No',
        'Sí',
      ],
      explanation: 'Compara el precio y la probabilidad estimada usando la información disponible cuando actuaste.',
      retryExample: 'Arriesgas 5 por un bote final de 25 con un 30% de probabilidad de ganar. El umbral es 20%. Fallar esta vez no cambia el precio ni el cálculo de equity.',
    },
  },

  'stacks-and-the-pot': {
    headline: 'Compara Los Stacks Con El Bote',
    summary: 'Divide el stack restante más pequeño entre el bote. Una proporción baja significa que quedan menos fichas por apostar en relación con lo que ya está en el centro.',
    workedExample: 'El bote es de 20 fichas y el stack restante más corto es de 60. La proporción entre stack y bote es tres. Una apuesta del tamaño del bote usaría un tercio de ese stack.',
    sections: [
      {
        heading: 'Calcula El SPR En Un Segundo En El Flop',
        paragraphs: [
          'SPR significa stack-to-pot ratio, la proporción entre stack y bote. Es el stack restante más pequeño (el stack efectivo de la Lección 1.3.4) dividido entre el bote cuando llega el flop: SPR = Stack efectivo ÷ Bote en el flop.',
          '¿Por qué este solo número define cada calle postflop? Porque cuanto más bajo es el SPR, más fácil es meter todas las fichas antes del river, lo que reduce la fuerza de mano necesaria para comprometer tu stack.',
        ],
        bullets: [
          'SPR Bajo (menos de 4, por ejemplo botes de 4-bet o botes de 3-bet con stacks cortos; 76BB en 49.5BB = SPR 1.5): el par más alto con buen kicker y las overpairs (QQ, KK, AA) normalmente están contentos de jugarse el stack. Los proyectos especulativos pierden probabilidades implícitas.',
          'SPR Medio (de 4 a 10, por ejemplo botes de 3-bet con 100BB como 91BB en 19.5BB = SPR 4.7, o un bote con subida en vivo como 188 fichas en 27 fichas = SPR 7): los pares altos fuertes y las overpairs todavía pueden ir all-in en tableros secos, pero avanza con cuidado contra subidas grandes en el turn o el river.',
          'SPR Alto (más de 10, por ejemplo un bote con una sola subida y 100BB como 97.5BB en 5.5BB = SPR 17.7): un solo par rara vez es lo bastante fuerte para jugarse 100BB o más. Los stacks profundos premian el doble par o algo mejor: sets, escaleras y colores máximos.',
        ],
        mathBox: {
          formula: 'SPR = Stack efectivo restante ÷ Tamaño del bote en el flop',
          inputs: 'Con stacks de 100BB: un bote con una sola subida (una subida y un call) deja 97.5 detrás con 5.5 en el bote, un bote de 3-bet deja 91 con 19.5, y un bote de 4-bet deja 76 con 49.5',
          result: 'Bote con una sola subida SPR 17.7 (alto), bote de 3-bet SPR 4.7 (medio), bote de 4-bet SPR 1.5 (bajo)',
        },
      },
      {
        heading: 'Usa El SPR Para Evitar Jugarte El Stack Con Un Solo Par',
        paragraphs: [
          'Mira cómo el SPR aclara situaciones confusas: tienes A♥ K♦ en un flop K♣ 8♠ 3♦. En un bote de 4-bet (SPR 1.5), ir all-in con el par más alto y el mejor kicker casi siempre es correcto; retirarte ahí regala demasiado.',
          'En un bote profundo con una sola subida (SPR 17.7), si tu rival hace check-raise en el turn y empuja 80BB en el river, tu único par de reyes normalmente va por detrás de un set o de un doble par. Un SPR alto normalmente exige doble par o algo mejor para comprometer todo tu stack.',
        ],
        bullets: [
          'Planea tu SPR preflop: hacer 3-bet con QQ+ y AK baja el SPR a un nivel en el que un par grande se juega bien.',
          'Los conectores suited y los pares pequeños prefieren un SPR alto (10+), para que tus manos fuertes bien escondidas puedan ganar botes grandes.',
          'Calcula el SPR con el stack efectivo (el más pequeño): las fichas por encima del stack de tu rival no se pueden ganar ni perder.',
        ],
      },
    ],
    keyTakeaways: [
      'SPR = Stack efectivo restante ÷ Tamaño del bote en el flop.',
      'SPR bajo (menos de 4): el par más alto y las overpairs normalmente se comprometen. SPR medio (4-10): los pares fuertes apuestan por valor pero respetan las subidas grandes. SPR alto (más de 10): un solo par rara vez se compromete; busca sets, doble par o algo mejor, y proyectos máximos.',
      'Manos como AA y KK prefieren un SPR bajo (con 3-bets); manos como 66 y 87s prefieren un SPR alto (con stacks profundos).',
    ],
    mythBuster: {
      myth: 'Un par de ases o el par más alto con el mejor kicker siempre deberían ir all-in en el flop o el turn, sin importar la profundidad de los stacks.',
      truth: 'Con SPR 1.5, sí: estás comprometido. Con SPR 17.7+ (100BB-200BB de profundidad en un bote con una sola subida), comprometer tu stack con un solo par contra mucha agresión en el turn y el river es una de las formas más rápidas de perder un buy-in.',
    },
    beginnerTrap: 'Ignorar el SPR en partidas de cash con stacks profundos y meter 150BB en un bote de 6BB con una sola subida con el par más alto y un kicker débil.',
    proTip: 'Haz un hábito de revisar el SPR en cuanto cae el flop: «Stack efectivo dividido entre el bote: ¿bajo, medio o alto?».',
    quickCheck: {
      prompt: 'El bote es de 20 fichas. Te quedan 100 y tu único rival tiene 60. ¿Cuál es la proporción entre stack y bote?',
      options: [
        '5',
        '3',
        '8',
      ],
      feedback: 'Usa el stack restante más pequeño. Cada uno puede aportar como máximo 60 más, y 60 dividido entre 20 es 3.',
    },
    transferExample: {
      prompt: 'El bote es de 15. Los dos stacks restantes son de 45 y 90. ¿Cuál es la proporción entre stack y bote?',
      options: [
        '6',
        '3',
      ],
      explanation: 'Usa el stack efectivo más pequeño. 45 ÷ 15 es 3.',
      retryExample: 'Con stacks de 80 y 150 y un bote de 20, usa el más pequeño, 80. La proporción entre stack y bote es 4.',
    },
  },
});
