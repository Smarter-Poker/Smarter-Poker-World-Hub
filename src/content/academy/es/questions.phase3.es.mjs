/**
 * POKER ACADEMY IN SPANISH: PHASE 3 GRADED QUESTIONS
 * ===========================================================================
 * Spanish text for every graded question whose review lesson is in Phase 3:
 * the Course 3.1 to 3.4 quizzes, the Phase 3 exam and the capstone questions
 * that review a Phase 3 topic. Keyed by question id from questionBank.server.js.
 * Only display text lives here: option ids match the English, and which option
 * is correct stays on the server. Numbers are the resolved English values.
 * Parity is pinned by __tests__/academy-es-phase3.test.mjs.
 * ===========================================================================
 */

export const QUESTIONS_ES_PHASE_3 = Object.freeze({
  'c31-q1': {
    prompt: 'En una matriz estándar de manos iniciales de 13x13 (169 clases de manos distintas), ¿dónde están los pares de mano, las manos suited y las manos offsuit?',
    options: {
      a: 'Pares en la diagonal, suited arriba a la derecha, offsuit abajo a la izquierda',
      b: 'Pares en la diagonal, offsuit arriba a la derecha, suited abajo a la izquierda',
      c: 'Pares en la fila superior, suited en la diagonal, offsuit en la fila inferior',
      d: 'Pares en la fila inferior, offsuit en la diagonal, suited en la fila superior',
    },
    explanation: 'La cuadrícula de 13x13 se aprende rápido: Diagonal = pares de mano (6 combinaciones cada uno), triángulo superior derecho = suited (4 combinaciones cada una), triángulo inferior izquierdo = offsuit (12 combinaciones cada una).',
  },
  'c31-q2': {
    prompt: '¿Cuántas combinaciones iniciales exactas existen para un par de ases (AA), as-rey suited (AKs) y as-rey offsuit (AKo), respectivamente?',
    options: {
      a: '4, 6 y 12',
      b: '6, 12 y 4',
      c: '6, 4 y 12',
      d: '4, 12 y 6',
    },
    explanation: 'En una baraja de 52 cartas hay 6 combinaciones de cualquier par de mano, 4 combinaciones de cualquier mano suited y 12 combinaciones de cualquier mano offsuit (16 combinaciones de AK en total). Por eso las manos offsuit aparecen 3 veces más que las manos suited.',
    caption: 'Combinaciones exactas en una baraja de 52 cartas',
  },
  'c31-q3': {
    prompt: '¿Qué grupo de manos pertenece al Nivel 1 («Monstruos Premium») en la jerarquía de 5 niveles de manos iniciales para principiantes?',
    options: {
      a: 'De TT a KK más AQ',
      b: 'De QQ a AA más AJ',
      c: 'De JJ a AA más AK',
      d: 'De 99 a QQ más KQ',
    },
    explanation: 'El Nivel 1 reúne las manos iniciales más fuertes del Hold’em (AA, KK, QQ, JJ, AK), cerca del 3% superior de todas las manos iniciales. Son manos fuertes para abrir. Ante una subida, revisa las posiciones y los stacks antes de decidir si haces 3-bet.',
    caption: 'Manos Iniciales Premium Del Nivel 1',
  },
  'c31-q4': {
    prompt: '¿Qué mano inicial es la apertura más débil desde posición temprana en una mesa completa con 100 BB?',
    options: {
      a: 'Jc 4d',
      b: 'As Qd',
      c: '8s 8h',
      d: 'Kh Jh',
    },
    explanation: 'J4o no puede formar color con ambas cartas, rara vez forma escalera y pierde contra una jota mejor (AJ, KJ, QJ, JT) cuando sale una jota. Manos como J4o, Q3o y 92o se tiran.',
    caption: 'Sin conexión, offsuit, kicker débil',
  },
  'c31-q5': {
    prompt: 'Contra un rival con una mano al azar, ¿cuánta equity añade aproximadamente que dos cartas sin pareja sean suited?',
    options: {
      a: 'Entre 6 y 8 puntos porcentuales',
      b: 'Entre 10 y 12 puntos porcentuales',
      c: 'Cerca de medio punto porcentual',
      d: 'Entre 2 y 3 puntos porcentuales',
    },
    explanation: 'Solo ligas un color en el flop cerca del 0.8% de las veces y un proyecto de color cerca del 11% de las veces. Ser suited añade entre 2 y 3 puntos porcentuales de equity. Eso ayuda a las manos que ya tienen cartas altas o conectadas (KJs, 76s); no es una razón para jugar 92s.',
    caption: 'Basura suited frente a fuerza suited',
  },
  'c31-q6': {
    prompt: '¿Por qué 8s 7s suele jugarse mejor que Kc 6d en botes con varios jugadores y stacks de 100 ciegas grandes, aunque la carta alta rey le gane a la carta alta ocho preflop?',
    options: {
      a: '87s tiene mejor valor de carta alta que K6o en botes multijugador',
      b: '87s puede formar escaleras y colores; K6o arriesga problemas de kicker',
      c: '87s liga el par más alto más a menudo cuando igualan varios jugadores',
      d: '87s gana más a menudo que cualquier mano con rey alto antes del flop',
    },
    explanation: 'K6o tiene probabilidades implícitas inversas: cuando sale un rey en el flop, puedes perder un bote grande contra AK, KQ, KJ o KT y ganar poco contra manos peores. 8s 7s puede retirarse barato cuando no liga y ganar botes grandes cuando forma escalera o color.',
    caption: 'Conector suited frente a rey offsuit débil (K6o)',
  },
  'c31-q7': {
    prompt: '¿Qué es la «dominación» en el Hold’em preflop (por ejemplo, tener Ah 5d contra As Kd de un rival)?',
    options: {
      a: 'Dos jugadores tienen pares de mano distintos',
      b: 'Ambas manos buscan la misma escalera',
      c: 'Una mano tiene dos cartas más altas que el par de la otra',
      d: 'Una carta alta compartida deja a una mano con peor kicker',
    },
    explanation: 'A5o gana solo cerca del 28% contra AK (contando los botes divididos como medio). Peor aún, si ligas un par de ases en el flop y puedes perder un bote grande a lo largo de tres rondas de apuestas contra el mejor kicker. Eso son las probabilidades implícitas inversas.',
    caption: 'Dominación: ambas manos comparten el as y la tuya tiene un kicker mucho más débil',
  },
  'c31-q8': {
    prompt: 'Frente a una subida desde under the gun (UTG) en una mesa 9-max, miras tus cartas y tienes Kd 8c en posición media. ¿Por qué igualar aquí es un error caro de principiante?',
    options: {
      a: 'Igualar hace que la mano sea suited en más tableros posibles',
      b: 'UTG suele tener un rey mejor cuando sale un rey',
      c: 'Hablar después de UTG garantiza la última acción preflop',
      d: 'Un rey en el flop quita todos los reyes mejores del rango de UTG',
    },
    explanation: 'Las manos offsuit débiles como K8o, Q7o y A5o pierden fichas contra jugadores ajustados que suben. Cuando emparejas tu rey, UTG suele tener mejor kicker; cuando no ligas, te retiras. Tirar K8o aquí ahorra fichas.',
    caption: 'Frente a una apertura desde posición temprana con K8o',
  },
  'c31-q9': {
    prompt: 'Un jugador invierte fichas voluntariamente antes del flop en el 22% al 26% de las manos. ¿En qué porcentaje no invierte fichas voluntariamente?',
    options: {
      a: 'Entre el 50% y el 55%',
      b: 'Entre el 20% y el 25%',
      c: 'Entre el 74% y el 78%',
      d: 'Entre el 35% y el 40%',
    },
    explanation: 'Resta la tasa de participación voluntaria del 100%. Queda un 74%-78%, incluidas las manos en las que pasa gratis en la ciega grande.',
  },
  'c31-q10': {
    prompt: 'Llevas 35 minutos con cartas débiles y por fin recibes Qc 6d en posición temprana. ¿Qué deberías hacer?',
    options: {
      a: 'Tirar la dama offsuit débil como lo harías en cualquier vuelta normal',
      b: 'Abrir porque ya te toca una mano jugable',
      c: 'Entrar de limp porque tu imagen fortalece el par más alto',
      d: 'Subir porque en la última vuelta no hubo manos premium',
    },
    explanation: 'El aburrimiento les cuesta muchas fichas a los principiantes. Cada mano es una decisión nueva: Q6o desde UTG sigue siendo una retirada, ya sea que hayas tirado 1 mano o 40 manos seguidas.',
    caption: '35 minutos de cartas débiles, Q6o desde UTG',
  },
  'c32-q1': {
    prompt: 'Todos se retiran hasta ti en el hijack con Td Th. ¿Cuáles son tres razones principales para subir primero (RFI) en lugar de entrar de limp por 1BB?',
    options: {
      a: 'Ver un flop barato, ocultar tu rango e invitar a más jugadores a igualar',
      b: 'Ganar las ciegas ya, sacar valor de manos peores y enfrentar a menos jugadores',
      c: 'Asegurar la posición, fijar el rake y obligar a ambas ciegas a igualar',
      d: 'Comprar un river gratis, bloquear sobrecartas y garantizar un bote de dos',
    },
    explanation: 'Entrar de limp no puede ganar las ciegas de inmediato, invita a varios jugadores, entre los que un doble par cualquiera puede superar tu overpair, y cede el liderazgo de las apuestas. Si una mano es lo bastante buena para jugarla primero, sube con ella; si no, retírate.',
    caption: 'Todos se retiran hasta ti en el hijack: subir frente a entrar de limp',
  },
  'c32-q2': {
    prompt: '¿Por qué entrar de limp desde posición temprana o media es especialmente dañino frente a la ciega grande?',
    options: {
      a: 'La ciega grande debe tirar todas las manos por debajo de un par',
      b: 'La ciega grande cierra la acción sin arriesgar una ciega',
      c: 'La ciega grande puede recuperar su ciega antes del flop',
      d: 'Un bote sin subidas deja que la ciega grande pase con cualquier mano',
    },
    explanation: 'Si entras de limp y nadie sube, la ciega grande puede pasar y ver 3 cartas comunitarias con manos débiles que habría tirado ante una subida de 2.5BB-3BB.',
  },
  'c32-q3': {
    prompt: 'Aproximadamente, ¿qué porcentaje de las manos iniciales forma un rango de apertura RFI disciplinado desde posición temprana (UTG en 6-max / UTG-UTG+1 en 9-max)?',
    options: {
      a: 'Entre el 12% y el 17%',
      b: 'Entre el 25% y el 30%',
      c: 'Entre el 38% y el 43%',
      d: 'Entre el 55% y el 60%',
    },
    explanation: 'Abrir cerca del 15% de las manos desde UTG (cerca del 12% en una mesa de 9 jugadores) reduce el riesgo de dominación y te deja lo bastante fuerte para manejar 3-bets y calls de quienes hablan después de ti.',
    caption: 'Núcleo de apertura disciplinado desde posición temprana',
  },
  'c32-q4': {
    prompt: '¿Qué mano se tira claramente desde under the gun (UTG) en una mesa completa 9-max?',
    options: {
      a: 'Ac Kd',
      b: 'Jh Jc',
      c: 'Ah 8c',
      d: 'Ks Qs',
    },
    explanation: 'Con 8 rivales detrás de ti, A8o es demasiado débil: los ases mejores (AA, AK, AQ, AJ, AT) la dominan, y no es suited. Guarda A8o para posición tardía.',
    caption: 'Decisión en UTG de mesa completa con A8o',
  },
  'c32-q5': {
    prompt: 'Cuando todos se retiran hasta ti en el hijack (HJ) y quedan menos jugadores detrás, ¿qué categoría de manos entra con sentido en tu rango de apertura comparado con UTG?',
    options: {
      a: 'Más manos offsuit desconectadas con kickers bajos',
      b: 'Todas las damas offsuit, sea cual sea la otra carta',
      c: 'Más broadways suited y algunos pares más pequeños',
      d: 'Solo pares de mano más grandes y los ases suited más fuertes',
    },
    explanation: 'Con menos rivales que puedan tener una mano fuerte, tu rango se amplía de UTG (cerca del 15%) a HJ (cerca del 20%-24%), CO (cerca del 27%-30%) y BTN (cerca del 43%-45%), añadiendo broadways suited, ases suited y pares medios.',
    caption: 'Abrir más manos de UTG (cerca del 15%) al hijack (cerca del 20%-24%)',
  },
  'c32-q6': {
    prompt: 'Todos se retiran hasta ti en el hijack (6-max, 100BB) con Qh Th. ¿Cuál es la jugada estándar?',
    options: {
      a: 'Subir de apertura',
      b: 'Entrar de limp',
      c: 'Retirarte preflop',
      d: 'Pasar detrás',
    },
    explanation: 'QTs tiene cartas altas y puede formar escaleras y colores, así que es una subida de apertura estándar desde el hijack (y desde UTG en una mesa de seis jugadores).',
    caption: 'Broadway suited en el hijack, todos se retiran hasta ti',
  },
  'c32-q7': {
    prompt: 'Todos se retiran hasta ti en el botón (BTN) con 100BB. ¿Por qué aquí puedes abrir cerca del 43%-45% de todas las manos?',
    options: {
      a: 'El botón puede pasar preflop y aun así jugar en posición',
      b: 'Ambas ciegas deben igualar para que el botón vea un flop',
      c: 'El botón recibe un descuento igual a la ciega pequeña',
      d: 'Solo quedan las ciegas y el botón habla último postflop',
    },
    explanation: 'Ganar las ciegas desde el CO y el BTN es una gran parte de las ganancias de un jugador ganador. Solo dos jugadores pueden tener todavía una mano grande, y si uno iguala, hablas último en cada calle después del flop.',
    caption: 'Solo quedan SB y BB, y hablas último después del flop',
  },
  'c32-q8': {
    prompt: 'Todos se retiran hasta ti en el botón (6-max, 100BB) con 9s 7s. ¿Cuál es la mejor acción?',
    options: {
      a: 'Retirarte porque ambas cartas son menores que diez',
      b: 'Subir de apertura a un tamaño estándar',
      c: 'Ir all-in de apertura con las 100 BB completas',
      d: 'Pasar para ver el flop gratis',
    },
    explanation: '97s es una apertura estándar desde el botón. Gana las ciegas cuando SB y BB se retiran, y cuando te igualan puede ligar pares, proyectos de color y proyectos de escalera mientras hablas último.',
    caption: 'Todos se retiran hasta ti en el botón con 9s 7s',
  },
  'c32-q9': {
    prompt: 'En una partida de cash en vivo de 1/3, dos jugadores entran de limp por 3 fichas antes de que la acción te llegue en el botón con As Jd. Con la regla de tamaño en vivo (base de 3BB + 1BB por limper), ¿cuál es tu tamaño estándar de subida de aislamiento?',
    options: {
      a: '12 fichas en total',
      b: '18 fichas en total',
      c: '21 fichas en total',
      d: '15 fichas en total',
    },
    explanation: 'Una subida pequeña contra dos limpers invita a ambos limpers y a ambas ciegas a un bote de cinco jugadores. Añadir 1BB por limper (3BB + 2BB = 5BB = 15 fichas) les hace pagar más para continuar y te da más posibilidades de jugar contra uno solo de ellos mientras hablas último.',
    caption: 'Partida en vivo de 1/3, 2 limpers delante -> fórmula de 3BB + 1BB/limper',
  },
  'c32-q10': {
    prompt: 'Todos se retiran hasta ti en la ciega pequeña (SB) y solo queda la ciega grande (BB). ¿Cuál es la estrategia más simple para un principiante en una partida de cash con rake?',
    options: {
      a: 'Completar en todas las manos para ver un flop barato',
      b: 'Subir con las manos jugables y tirar el resto',
      c: 'Tirar todas las manos por debajo de un par de mano',
      d: 'Ir all-in con las manos que se juegan mal postflop',
    },
    explanation: 'Algunos jugadores fuertes a veces solo igualan desde la ciega pequeña, pero una estrategia simple de subir o retirarse (una apertura de cerca de 3BB) es mucho más fácil de jugar bien en partidas de cash con rake: si la sala solo cobra rake al ver el flop, ganas el bote sin rake cuando la BB se retira, y conservas el liderazgo de las apuestas cuando te igualan.',
    caption: 'Todos se retiran hasta la ciega pequeña, solo contra la ciega grande',
  },
  'c33-q1': {
    prompt: '¿Qué es el «concepto de la brecha» (Gap Concept) en el póker preflop?',
    options: {
      a: 'Subir primero suele requerir una mano más fuerte que igualar',
      b: 'Quien abre y quien iguala usan rangos idénticos en posición tardía',
      c: 'Igualar una subida suele requerir una mano más fuerte que abrir',
      d: 'El costo de igualar depende solo de la cantidad absoluta de fichas',
    },
    explanation: 'Cuando abres subiendo, todos pueden retirarse y entregarte las ciegas. Cuando igualas la subida de otro, no puedes ganar el bote antes del flop y te enfrentas a un rango que ya es fuerte, así que a menudo necesitas una mano más fuerte para igualar. La ciega grande puede defender más manos porque paga menos.',
  },
  'c33-q2': {
    prompt: 'Abrirías con gusto Kh Ts si todos se retiraran hasta ti en el cutoff. En cambio, un jugador ajustado abre a 3BB desde UTG antes que tú. Aplicando el concepto de la brecha, ¿qué deberías hacer con Kh Ts?',
    options: {
      a: 'Tirar el rey offsuit dominado',
      b: 'Igualar porque KTo es apertura desde el cutoff',
      c: 'Entrar de limp detrás para limitar el costo',
      d: 'Resubir por valor contra quien abrió ajustado',
    },
    explanation: 'KTo contra un jugador ajustado desde UTG a menudo choca con AK, KQ, KJ, AA, KK y TT. El concepto de la brecha te aleja de situaciones en las que tu par más alto pierde contra un mejor kicker.',
    caption: 'Frente a una apertura ajustada desde UTG con KTo en el cutoff',
  },
  'c33-q3': {
    prompt: 'El cutoff abre a 2.5BB y estás en el botón con Qh Qs (100BB). ¿Por qué hacer 3-bet a cerca de 7.5BB-8BB es mucho mejor que solo igualar para esconder tu fuerza?',
    options: {
      a: 'Garantiza que el cutoff tire todas sus manos más fuertes',
      b: 'Construye valor y cobra a los jugadores que siguen detrás',
      c: 'Abarata los calls de las ciegas con dinero muerto extra',
      d: 'Evita que aparezca cualquier sobrecarta en el flop',
    },
    explanation: 'Igualar con QQ da mejor precio a las ciegas. Subir aumenta el bote frente a manos peores y puede reducir el número de rivales. Haz 3-bet con tus manos más fuertes (QQ o mejor, AK).',
    caption: 'Botón frente a una apertura de 2.5BB del cutoff con un par de damas',
  },
  'c33-q4': {
    prompt: '¿Por qué As 5s es una buena candidata para un «3-bet ligero» (3-bet de farol) en el botón contra una apertura del cutoff, comparada con 9h 4d?',
    options: {
      a: 'Bloquea los pares de reyes y todos los ases suited más altos',
      b: 'Tiene más equity bruta que cualquier par de mano',
      c: 'Quita los flops con as alto del rango del rival',
      d: 'Bloquea ases fuertes y puede formar colores máximos',
    },
    explanation: 'Los bloqueadores importan. Tener A♠ reduce las combinaciones de AA del rival de 6 a 3 y las de AK de 16 a 12. Con A5s también puedes formar el color máximo o una escalera al cinco. Por eso es una candidata para un 3-bet ligero contra quien abre y se retira con suficiente frecuencia ante una resubida.',
    caption: 'A5s: bloquea ases y puede formar una escalera al cinco o un color',
  },
  'c33-q5': {
    prompt: 'El botón abre a 2.5BB y la SB se retira. Estás en la ciega grande (ya invertiste 1BB), así que debes igualar 1.5BB para disputar un bote total de 5.5BB (2.5 + 0.5 + 1.0 + 1.5). ¿Qué equity requiere ese precio y qué segunda ventaja tienes?',
    options: {
      a: '27.3% de equity, y cierras la acción',
      b: '37.5% de equity, y hablas último postflop',
      c: '27.3% de equity, y hablas último postflop',
      d: '37.5% de equity, y cierras la acción',
    },
    explanation: 'Igualar 1.5BB en un bote existente de 4BB (apertura de 2.5BB + 0.5BB de SB + 1BB de BB) te da un precio de 27.3%. Ese umbral supone que no hay rake ni más apuestas. Considera cuánta equity podrás realizar después del flop. Suma ese buen precio a cerrar la acción antes del flop (no queda nadie detrás que pueda subir), y la BB puede igualar con muchas más manos que cualquier otro asiento, sobre todo contra una apertura amplia del botón.',
    caption: 'La BB enfrenta una apertura de 2.5BB del BTN: 1.5BB más en un bote de 4BB = 27.3% de equity necesaria',
  },
  'c33-q6': {
    prompt: 'En una partida de cash con 100 BB y un rake normal, el botón abre a 2.5 BB y la ciega pequeña se retira. Tienes 8d 6d en la ciega grande. ¿Qué defensa estándar corresponde?',
    options: {
      a: 'Tirar toda mano suited con un hueco',
      b: 'Ir all-in con las 100 BB efectivas',
      c: 'Igualar las 1.5 BB extra',
      d: 'Pasar sin igualar la subida',
    },
    explanation: 'Contra una apertura amplia del botón (cerca del 45% de las manos), 8d 6d puede formar escaleras, colores y doble par en tableros bajos y medios, así que vale la pena por el precio barato en la BB.',
    caption: 'La BB frente a una apertura amplia de 2.5BB del botón con 8d 6d',
  },
  'c33-q7': {
    prompt: 'El cutoff abre a 3BB y el botón hace flat-call de 3BB. La ciega pequeña se retira. Tienes Ac Kc en la ciega grande con 100BB efectivas. ¿Cuál es la jugada más fuerte y qué tamaño funciona mejor para un squeeze fuera de posición?',
    options: {
      a: 'Igualar las 2 BB adicionales para mantener dentro a quien abrió',
      b: 'Subir a 5 BB para cobrarles a ambos jugadores',
      c: 'Hacer squeeze a cerca de 14-15 BB',
      d: 'Pasar usando la opción de la ciega grande',
    },
    explanation: 'Solo igualar con AKs fuera de posición contra dos jugadores desperdicia una mano fuerte. Un squeeze grande desde la BB (un 3-bet estándar fuera de posición de cerca de 12BB más 2BB-3BB por quien igualó, cerca de 14-15BB) puede ganar las 7.5BB del bote de inmediato o formar un bote grande con una mano fuerte frente a uno o ambos rivales.',
    caption: 'CO abre 3BB -> BTN iguala 3BB -> tú en la BB con Ac Kc',
  },
  'c33-q8': {
    prompt: '¿Por qué una jugada de squeeze es especialmente eficaz cuando alguien hace flat-call a quien abrió desde un asiento intermedio?',
    options: {
      a: 'Hay dinero muerto y quien iguala a menudo no tiene manos premium',
      b: 'El rango del primero que iguala contiene solo ases y reyes',
      c: 'Quien abre debe hablar último si ambos rivales igualan la subida',
      d: 'Quien igualó primero está obligado a retirarse si quien abre sigue',
    },
    explanation: 'Al solo igualar, quien igualó mostró una mano lo bastante buena para igualar pero normalmente no lo bastante para hacer 3-bet, así que rara vez tiene las mejores manos. Un squeeze grande pone a ambos jugadores en una situación difícil: quien abrió debe preocuparse por quien igualó, y quien igualó debe preocuparse por ustedes dos.',
  },
  'c33-q9': {
    prompt: 'El cutoff abre a 3BB y estás en la ciega pequeña con Ks Jd (100BB, partida de cash con rake). ¿Por qué igualar en frío desde la ciega pequeña suele ser un error?',
    options: {
      a: 'Cierras la acción y pagas una segunda ciega pequeña',
      b: 'Solo cedes la posición si la ciega grande se retira',
      c: 'Renuncias al derecho de subir en calles posteriores',
      d: 'Juegas fuera de posición y la ciega grande puede hacer squeeze',
    },
    explanation: 'La ciega pequeña es el peor asiento para igualar en frío: solo tienes 0.5BB puestas, hablas primero después del flop en cada calle y la ciega grande todavía puede subir detrás de ti. Usa un plan simple de «3-bet o retírate» desde la ciega pequeña.',
    caption: 'Frente a una apertura de 3BB del cutoff desde la ciega pequeña',
  },
  'c33-q10': {
    prompt: 'UTG abre a 3BB en una mesa 6-max. Estás en el hijack con Qd Ts (offsuit). ¿Por qué igualar en frío aquí es un error?',
    options: {
      a: 'Igualar asegura la posición contra todos los que faltan por hablar',
      b: 'QTo enfrenta dominación y un posible squeeze detrás',
      c: 'QTo gana potencial de color máximo contra quien abre ajustado',
      d: 'Un call impide que los jugadores restantes resuban',
    },
    explanation: 'Igualar en frío con manos offsuit medias desde asientos tempranos y medios te deja entre un jugador ajustado que abrió delante y jugadores detrás que pueden hacer squeeze. Retírate y espera una mejor oportunidad.',
    caption: 'Frente a una apertura desde UTG en el hijack con 4 jugadores todavía por hablar detrás',
  },
  'c34-q1': {
    prompt: 'Tienes Jh Th en un flop 9c 8d 2s (un proyecto de escalera abierta sin proyecto de color en el tablero). ¿Cuántos outs limpios tienes para formar escalera?',
    options: {
      a: '4 outs',
      b: '6 outs',
      c: '9 outs',
      d: '8 outs',
    },
    explanation: 'Cuentas de outs comunes: proyecto de color = 9 outs, proyecto de escalera abierta (OESD) = 8 outs (aquí 4 damas + 4 sietes), gutshot (escalera interna) = 4 outs, par de mano a set = 2 outs.',
    caption: 'Proyecto de escalera abierta (necesitas cualquier dama o cualquier 7)',
  },
  'c34-q2': {
    prompt: 'Tienes Jh Td en un flop 9s 8s 2c (tienes un proyecto de escalera abierta de 8 outs, frente a un rival que puede tener dos picas). ¿Por qué Qs y 7s se consideran «outs sucios»?',
    options: {
      a: 'Cualquiera de esas picas empareja el tablero y le da full al rival',
      b: 'Una pica puede completar tu escalera y dar color a quien tenga dos picas',
      c: 'Cualquiera de esas picas le asegura al rival una escalera más alta',
      d: 'Cualquiera de esas picas deja tu mano a un valor de la escalera',
    },
    explanation: 'Un «out sucio» mejora tu mano pero también mejora a tu rival a una mano todavía más fuerte (como completar un color o emparejar el tablero para un full house). No cuentes los outs sucios como outs completos: 6 de las 8 cartas que completan tu escalera evitan poner una tercera pica en la mesa.',
    caption: 'Dos picas en el tablero: cuidado con la Qs y el 7s',
  },
  'c34-q3': {
    prompt: 'En el flop tienes As Ks en 9s 4s 2d (9 outs limpios de color, 2 cartas todavía por salir). Con la regla del 4, ¿cuál es tu estimación mental rápida de completar el color de aquí al river, incluido el river, y qué tan cerca está de la probabilidad aproximada de la baraja?',
    options: {
      a: 'Cerca del 18% estimado y 20% redondeado',
      b: 'Cerca del 36% estimado y 39% redondeado',
      c: 'Cerca del 36% estimado y 35% redondeado',
      d: 'Cerca del 18% estimado y 35% redondeado',
    },
    explanation: 'Con dos cartas por salir (del flop al river, cuando estás all-in o seguro de ver ambas cartas), multiplica los outs x 4: 9 x 4 = 36% frente al 35% redondeado. Usa x4 solo cuando vayas a ver ambas cartas. Si puedes enfrentar otra apuesta en el turn, usa la estimación de una carta (x2).',
    caption: '9 outs x 4 = 36% (cálculo con la baraja ≈ 35%)',
  },
  'c34-q4': {
    prompt: 'En el turn (solo queda 1 carta, el river), tienes 9h 8h en 7c 6d 2s Kc (8 outs limpios de OESD). ¿Qué estima la regla del 2 y cuál es la probabilidad aproximada de ligar en el river con 46 cartas no vistas?',
    options: {
      a: '16% estimado y 17.4% redondeado',
      b: '32% estimado y 34.8% redondeado',
      c: '16% estimado y 15.4% redondeado',
      d: '32% estimado y 17.4% redondeado',
    },
    explanation: 'En el turn quedan 46 cartas no vistas (52 - 2 privadas - 4 del tablero). 8 / 46 ≈ 17.4%, y la regla del 2 (8 x 2 = 16%) se acerca a unos 1.4 puntos porcentuales, lo bastante rápido para usarla en la mesa.',
    caption: 'Turn con 8 outs limpios: 8 x 2 = 16% | 8/46 ≈ 17.4%',
  },
  'c34-q5': {
    prompt: 'Sin rake ni apuestas posteriores, frente a una apuesta de 1/3 del bote, 1/2 del bote, 2/3 del bote y el bote completo, ¿qué equity mínima necesitas para no perder con un call?',
    options: {
      a: '25%, 33.3%, 40%, 50%',
      b: '20%, 25%, 28.6%, 33.3%',
      c: '33.3%, 50%, 66.7%, 100%',
      d: '16.7%, 20%, 25%, 28.6%',
    },
    explanation: 'No confundas el tamaño de la apuesta con la equity que necesitas. Cuando alguien apuesta en un bote, tu call también entra en el bote final: apuesta / (bote + 2 * apuesta). Así que 1/3 del bote = 20%, 1/2 del bote = 25%, 2/3 del bote = 28.6% (cerca del 29%) y el bote completo = 33.3% (cerca del 33%).',
    caption: 'Probabilidades del bote para cuatro tamaños de apuesta comunes',
  },
  'c34-q6': {
    prompt: 'En Kd 8d 4c 2s tienes Qd Jd y nueve outs limpios de color. Frente a 30 en un bote de 90 con una carta por salir, ¿cómo se compara tu proyecto con el precio directo del call?',
    options: {
      a: '25% necesario, apenas rentable con las probabilidades directas',
      b: '20% necesario, rentable con holgura con las probabilidades directas',
      c: '33.3% necesario, exactamente en equilibrio con las probabilidades directas',
      d: '20% necesario, apenas por debajo con las probabilidades directas',
    },
    explanation: 'El bote final después de un call sería de 150, así que la equity de equilibrio es 30/150 = 20%. El proyecto liga 9/46 de las veces, cerca del 19.6%. Con estos supuestos necesitas un poco más de tres fichas extra en promedio cuando ligas para compensar la diferencia.',
    caption: 'Igualas 30 para ganar un bote total de 150 -> 20% necesario frente a 19.6% redondeado',
  },
  'c34-q7': {
    prompt: 'Enfrentas un all-in de 40 fichas en el river en un bote de 60 fichas (bote total antes de tu call = 100 fichas). Estimas que tu mano gana el 35% de las veces. ¿Cuál es el valor esperado (EV) de igualar?',
    options: {
      a: '+9 fichas',
      b: '−15 fichas',
      c: '0 fichas',
      d: '+35 fichas',
    },
    explanation: 'EV = (Equity x Lo que ganas) - (% de derrota x Lo que arriesgas) = (0.35 x 100) - (0.65 x 40) = 35 - 26 = +9 fichas. Puedes perder el 65% de las veces y aun así ganar fichas con el tiempo cuando el precio es el correcto.',
    caption: 'EV = (0.35 x 100) - (0.65 x 40) = +9 fichas',
  },
  'c34-q8': {
    prompt: 'En el turn enfrentas una apuesta de 20 fichas en un bote de 30 fichas (50 en el centro antes de tu call). Tu proyecto tiene 20% de equity de ligar y ganar (las probabilidades directas exigen 28.6%, así que ahora mismo te quedas corto). ¿Cuántas fichas extra debes ganar en el river cuando ligas (probabilidades implícitas) para que igualar quede en equilibrio?',
    options: {
      a: '20 fichas más',
      b: '50 fichas más',
      c: '30 fichas más',
      d: '80 fichas más',
    },
    explanation: 'Con 20% de equity (1 victoria por cada 4 derrotas), igualar 20 cuesta 80 a lo largo de los 4 fallos. El bote actual solo devuelve 50, así que necesitas 30 fichas extra en el river cuando ligas para no perder. Las probabilidades implícitas son más altas cuando los stacks son profundos y tu proyecto está disimulado (como una escalera difícil de detectar frente a una mesa con 4 cartas del mismo palo).',
    caption: 'Igualas 20 en un bote de 50 con 20% de equity -> fichas extra necesarias en el river = 30',
  },
  'c34-q10': {
    prompt: 'Tienes 5h 5d preflop y enfrentas una apertura de 3BB de un rival ajustado. ¿Por qué la «regla de 15 a 1 para buscar sets» dice que necesitas stacks profundos para igualar solo para ligar al menos otro cinco en el flop (cerca del 11.8%, o 1 de cada 8.5)?',
    options: {
      a: 'El set llega rara vez y a veces gana poco cuando llega',
      b: 'El set siempre gana, pero un par no tiene valor en el enfrentamiento',
      c: 'El set aparece una vez cada cuatro flops y siempre gana todo a una overpair',
      d: 'El set llega rara vez, así que el bote actual siempre paga el call',
    },
    explanation: 'Ligas al menos otro cinco en el flop cerca del 11.8% de las veces (cerca de 1 de cada 8.5). Tu rival a menudo no ligará y se retirará incluso cuando tú ligues, así que ambos necesitan stacks profundos (al menos 15 veces el call preflop). Así, las veces que ganas un bote grande pueden pagar todos los pequeños calls preflop en los que te retiras en el flop.',
    caption: 'Buscar set con un par de cincos: cerca de 1 de cada 8.5 flops trae otro cinco',
  },
  'c34-q9': {
    prompt: 'Llegas al flop con 180 fichas de stack efectivo y 60 fichas en el bote. ¿Cuál es la proporción entre stack y bote (SPR) y qué significa para un par alto fuerte o una overpair (como AA o AK en K-8-3)?',
    options: {
      a: 'SPR 3, por lo que un set es imprescindible antes de comprometerte',
      b: 'SPR 0.33, por lo que pasar es obligatorio con el par más alto',
      c: 'SPR 3, por lo que comprometerte con un solo par es más razonable',
      d: 'SPR 4, por lo que una mano de un solo par se tira automáticamente',
    },
    explanation: 'SPR = Stack efectivo / Bote en el flop = 180 / 60 = 3. Un SPR bajo (menos de 4, común en botes resubidos antes del flop) favorece a los pares grandes y al par más alto con buen kicker, porque los stacks pueden entrar en dos calles. Un SPR alto (más de 10, común en botes profundos con una sola subida) pide cautela con un solo par y premia los sets, las escaleras y los colores.',
    caption: 'Stack efectivo = 180 | Bote en el flop = 60 -> SPR = 3',
  },
  'ex3-q1': {
    prompt: '¿Cuántas clases distintas de manos iniciales aparecen en la cuadrícula de manos de 13x13, y cuántas combinaciones exactas de 2 cartas existen en total en una baraja de 52 cartas?',
    options: {
      a: '169 clases y 2,652 combinaciones',
      b: '182 clases y 1,326 combinaciones',
      c: '132 clases y 1,692 combinaciones',
      d: '169 clases y 1,326 combinaciones',
    },
    explanation: 'La cuadrícula de 13x13 contiene 169 clases (13 pares x 6 = 78 combinaciones; 78 suited x 4 = 312 combinaciones; 78 offsuit x 12 = 936 combinaciones -> 78 + 312 + 936 = 1,326 manos iniciales exactas).',
    caption: 'Matriz de manos iniciales de 13x13 frente a las combinaciones exactas de 2 cartas entre 52',
  },
  'ex3-q2': {
    prompt: 'Tienes As Kd en un flop Ah 9c 4s. ¿Cuántas combinaciones exactas de un par de ases (AA) y de un par de nueves (99) siguen siendo posibles para tu rival?',
    options: {
      a: 'Tres de AA y tres de 99',
      b: 'Una de AA y tres de 99',
      c: 'Una de AA y seis de 99',
      d: 'Seis de AA y una de 99',
    },
    explanation: 'Con el As en tu mano y el Ah en el tablero, solo quedan el Ad y el Ac en la baraja -> solo 1 combinación posible de AA. Con el 9c en el tablero, quedan 3 nueves -> 3 combinaciones de 99. Las cartas que puedes ver reducen mucho cuántas manos fuertes puede tener tu rival.',
    caption: 'Cartas muertas: As, Kd, Ah, 9c, 4s -> combinaciones de AA = 1, combinaciones de 99 = 3',
  },
  'ex3-q3': {
    prompt: '¿Cuál de estas cuatro manos sufre más las probabilidades implícitas inversas (ganar botes pequeños cuando va por delante y perder botes grandes cuando está dominada)?',
    options: {
      a: 'As Ks',
      b: '9h 9d',
      c: 'Kd 7c',
      d: 'Jh Th',
    },
    explanation: 'K7o es una mano típica de probabilidades implícitas inversas: rara vez forma escaleras o colores, y cuando empareja su rey contra alguien que subió, los reyes mejores pueden ganarle un bote grande.',
  },
  'ex3-q4': {
    prompt: 'En una partida de cash 6-max (100BB), todos se retiran hasta ti en el cutoff (CO) con 6s 6d. ¿Cuál es la jugada estándar más fuerte?',
    options: {
      a: 'Subir de apertura a un tamaño estándar',
      b: 'Retirarte porque un par necesita ligar un set',
      c: 'Entrar de limp en el bote sin abrir',
      d: 'Pasar y conservar la opción de subir',
    },
    explanation: '66 es una apertura estándar desde el cutoff (y desde el hijack y UTG en una mesa de seis jugadores). No entres de limp con pares de mano: subir puede ganar las ciegas de inmediato y construye un bote cuando ligas un set.',
    caption: 'Todos se retiran hasta el cutoff, 100BB de profundidad con un par de seises',
  },
  'ex3-q5': {
    prompt: 'En una partida de cash de 1/2, tres jugadores entran de limp antes que tú en el botón con Ah Qc. Usando exactamente 3 BB más 1 BB por limper, ¿cuál es tu subida total?',
    options: {
      a: '8 fichas en total',
      b: '12 fichas en total',
      c: '10 fichas en total',
      d: '16 fichas en total',
    },
    explanation: 'La regla de tamaño de la pregunta da 3 BB más otras 3 BB. A dos fichas por ciega grande, son 12 fichas en total.',
    caption: 'Cash en vivo de 1/2: 3 limpers delante -> 3BB + 3BB = 6BB (12 fichas)',
  },
  'ex3-q6': {
    prompt: 'UTG abre a 3BB en una mesa 6-max (100BB). Estás en el cutoff con As Js. ¿Por qué AJs puede continuar aquí (igualar, o a veces hacer 3-bet) mientras que AJo (offsuit) está mucho más cerca de retirarse?',
    options: {
      a: 'AJs no puede quedar dominada cuando sale un as en el flop',
      b: 'AJo bloquea menos combinaciones de as-rey que AJs',
      c: 'AJo pierde el derecho a hacer four-bet después de un squeeze',
      d: 'AJs añade potencial de color máximo y conserva la posición',
    },
    explanation: 'Ambas manos tienen posición sobre UTG. Con AJs de picas y dos picas en el flop puedes tener un proyecto de color máximo. También influyen los jugadores que faltan por actuar y la comisión.',
    caption: 'Cutoff IP frente a una apertura desde UTG: AJs frente a AJo',
  },
  'ex3-q7': {
    prompt: 'El cutoff abre a 2.5BB y estás en el botón con Ks Kd (100BB). ¿Cuál es el tamaño estándar de 3-bet en posición?',
    options: {
      a: 'Cerca de 7.5-8 BB',
      b: 'Cerca de 5-5.5 BB',
      c: 'Cerca de 12-13 BB',
      d: 'Cerca de 16-17 BB',
    },
    explanation: 'Una guía simple para el tamaño del 3-bet: cerca de 3 veces la apertura cuando estás en posición (aquí 7.5BB-8BB), y cerca de 4 veces cuando estás fuera de posición, porque quien iguale hablará después de ti y debe pagar más por hacerlo.',
    caption: 'BTN frente a una apertura de 2.5BB del CO con un par de reyes',
  },
  'ex3-q8': {
    prompt: 'UTG abre a 3BB y el hijack iguala 3BB. Estás en el botón con Qh Qs (100BB). ¿Qué deberías hacer?',
    options: {
      a: 'Solo igualar y ver un flop de tres jugadores',
      b: 'Subir a 4 BB para un squeeze barato',
      c: 'Hacer squeeze a cerca de 11-12 BB sobre ambos jugadores',
      d: 'Pasar para conservar la posición contra ambos jugadores',
    },
    explanation: 'Si igualas, las ciegas reciben un buen precio. Un squeeze a 11-12 BB puede ganar el bote de inmediato. Si te igualan, juegas un bote mayor con QQ y con posición.',
    caption: 'UTG abre 3BB -> HJ iguala 3BB -> tú en el botón con QQ',
  },
  'ex3-q9': {
    prompt: 'El botón abre a 2.5BB y la SB se retira. Estás en la ciega grande con 7c 5c (100BB). ¿Por qué igualar aquí es mucho mejor que igualar desde la ciega pequeña?',
    options: {
      a: 'La ciega pequeña recibe un precio más barato que la ciega grande',
      b: 'La ciega grande tiene posición postflop sobre el botón',
      c: 'Un call más barato cierra la acción sin un squeeze detrás',
      d: 'Un call de la ciega grande obliga al botón a pasar en el flop',
    },
    explanation: 'Pagas 1.5 BB en vez de 2 BB y nadie puede resubir detrás de ti. La rentabilidad del call con 75s depende del rango de apertura y de la comisión.',
    caption: 'La BB cierra la acción frente a una apertura de 2.5BB del BTN con 7c 5c',
  },
  'ex3-q10': {
    prompt: 'Tienes Ks Qd en un flop Jh Td 4c (proyecto de escalera abierta: cualquier as o cualquier 9 forma escalera, más dos sobrecartas si están limpias). Contando solo tus outs de escalera, ¿cuántos outs forman escalera?',
    options: {
      a: 'Ocho outs de escalera',
      b: 'Cuatro outs de escalera',
      c: 'Diez outs de escalera',
      d: 'Seis outs de escalera',
    },
    explanation: 'Un proyecto de escalera abierta tiene 4 outs por arriba (los ases) y 4 por abajo (los nueves), así que 8 outs de escalera. Contra un solo par como Jx, un rey o una dama también podrían darte un par ganador, pero esos no son outs de escalera.',
    caption: 'KQ en J-T-4 de tres palos: cuenta solo los outs de escalera',
  },
  'ex3-q11': {
    prompt: 'Ligas un gran proyecto combinado en el flop: Qh Jh en Th 9h 2c (9 outs de color de corazones + 6 outs de escalera que no son corazones: Kc, Kd, Ks, 8c, 8d, 8s = 15 outs para escalera o color). ¿Por qué la regla del 4 (15 x 4 = 60%) sobreestima tu probabilidad real de ligar del flop al river (54.1%)?',
    options: {
      a: 'La aproximación trata el turn como la última carta repartida',
      b: 'La aproximación cuenta solo los seis outs de escalera sin corazones',
      c: 'La aproximación quita un out limpio después de cada turn fallado',
      d: 'La aproximación cuenta de más los desarrollos que ligan en ambas calles',
    },
    explanation: 'Contar por separado un acierto en el turn y un acierto en el river cuenta de más los desarrollos que ligan en ambas. Con 15 outs para escalera o color, la probabilidad de al menos un acierto es 1 − (32/47 × 31/46), cerca del 54.1%. Esta es la probabilidad de que el proyecto ligue, no su equity en el enfrentamiento contra cualquier mano.',
    caption: 'Proyecto combinado de 15 outs: regla del 4 = 60% | Cálculo con la baraja ≈ 54.1%',
  },
  'ex3-q12': {
    prompt: 'En el flop tienes Ac Jd en Ks Qs 4c (un gutshot que solo necesita un diez, y el Ts es un out sucio si tu rival tiene un proyecto de color de picas). Con 3 dieces limpios que no son picas, ¿cuál es tu probabilidad aproximada de ligar un diez limpio en la siguiente carta (el turn)?',
    options: {
      a: '8.5%',
      b: '6.4%',
      c: '12.8%',
      d: '17.0%',
    },
    explanation: 'Descontando el Ts sucio quedan 3 dieces limpios (Th, Td, Tc) entre 47 cartas no vistas ≈ 6.4% en el turn. Compara esa probabilidad con el precio de igualar y ten en cuenta las fichas adicionales que podrías ganar o perder después.',
    caption: '3 dieces limpios / 47 cartas no vistas ≈ 6.4% (regla del 2 = 6%)',
  },
  'ex3-q13': {
    prompt: 'El bote es de 75 fichas y tu rival apuesta 50 fichas (2/3 del bote). Sin comisión ni apuestas posteriores, ¿qué equity mínima aproximada necesitas para que un call quede en equilibrio?',
    options: {
      a: '40.0%',
      b: '33.3%',
      c: '66.7%',
      d: '28.6%',
    },
    explanation: 'Equity necesaria = 50 / (75 + 50 + 50) = 50 / 175 ≈ 28.6% (cerca del 29%). Saber 1/3 del bote -> 20%, 1/2 del bote -> 25%, 2/3 del bote -> 29% y bote completo -> 33% te permite revisar las probabilidades del bote en un segundo.',
    caption: 'Igualas 50 en 75 + 50 (bote final de 175) -> 28.6%',
  },
  'ex3-q14': {
    prompt: 'En el river el bote es de 100 fichas y tu rival apuesta 1.5 veces el bote (150 fichas). ¿Qué equity exacta debe tener tu mano para que un call quede en equilibrio?',
    options: {
      a: '60.0%',
      b: '37.5%',
      c: '40.0%',
      d: '33.3%',
    },
    explanation: 'Igualas 150 en un bote final de 100 + 150 + 150 = 400 -> 150 / 400 = 37.5%. Incluso una apuesta mayor que el bote necesita menos del 50% de equity para igualar: aquí necesita 37.5%.',
    caption: 'Apuesta de 1.5 veces el bote (150 en 100): 150 / (100 + 300) = 37.5%',
  },
  'ex3-q15': {
    prompt: 'Enfrentas una apuesta de 50 fichas en el river en un bote de 100 fichas (150 en total en el centro antes de que iguales). Supón que estimas que tu mano gana el 30% de las veces y pierde el resto, sin comisión. ¿Cuál es el valor esperado (EV) de igualar?',
    options: {
      a: '−5 fichas',
      b: '+15 fichas',
      c: '+10 fichas',
      d: '−10 fichas',
    },
    explanation: 'EV = (0.30 x 150) - (0.70 x 50) = 45 - 35 = +10 fichas. Como una apuesta de medio bote necesita solo 25% de equity, ganar el 30% de las veces gana +10 fichas en promedio por cada call.',
    caption: 'EV = (0.30 x 150) - (0.70 x 50) = +10 fichas',
  },
  'ex3-q16': {
    prompt: 'En el turn tienes 8h 7h en 6c 5d 2s Kc (tienes un proyecto de escalera abierta, 8 outs limpios -> cerca del 17.4% en el river, suponiendo que pierdes si fallas). El bote es de 40 y el villano apuesta 40 (así que hay 80 en el centro antes de tu call). Aproximadamente, ¿cuántas fichas extra en el river (probabilidades implícitas) debes ganar cuando ligas para quedar en equilibrio?',
    options: {
      a: 'Cerca de 110 fichas',
      b: 'Cerca de 40 fichas',
      c: 'Cerca de 70 fichas',
      d: 'Cerca de 150 fichas',
    },
    explanation: 'Con una equity de 8/46, un call de 40 necesita una ganancia neta promedio de 190 cuando liga para cubrir los fallos. El bote ya ofrece 80, así que faltan cerca de 110 más en un river exitoso.',
    caption: 'Igualas 40 en 80 con 17.4% de equity -> fichas extra necesarias en el river = cerca de 110',
  },
  'ex3-q17': {
    prompt: 'Empiezas la mano con 100BB de profundidad en un bote con una sola subida antes del flop: el bote en el flop es de 7BB y el stack efectivo detrás es de 97BB (SPR = 13.9). ¿Cómo debería afectar un SPR alto (cerca de 14) a la soltura con la que comprometes 100BB con el par más alto y buen kicker?',
    options: {
      a: 'Comprometer un solo par con más facilidad a medida que crece la profundidad',
      b: 'Controlar el bote y reevaluar el par más alto ante mucha acción',
      c: 'Tratar el par más alto como la mejor mano posible en un bote con una subida',
      d: 'Ignorar los rangos rivales cuando el bote en el flop supera seis ciegas',
    },
    explanation: 'El SPR es de aproximadamente 13.9. Con tantas fichas por apostar, piensa qué manos peores arriesgarían todo el stack antes de comprometerte con un solo par.',
    caption: 'Stack efectivo = 97BB | Bote = 7BB -> SPR alto = 13.9',
  },
  'ex3-q18': {
    prompt: '¿Por qué en general deberías evitar hacer flat-call a una apertura de 3BB del cutoff desde la ciega pequeña con ATo o KJo en una partida de cash de 100BB con rake?',
    options: {
      a: 'Tu call cierra la acción a mejor precio que en la ciega grande',
      b: 'Igualar hace menos probable que las cartas altas offsuit queden dominadas',
      c: 'Quien abrió pierde el derecho a apostar cuando la ciega pequeña iguala',
      d: 'Juegas fuera de posición y dejas un posible squeeze detrás',
    },
    explanation: 'La ciega grande todavía puede hacer squeeze. Si ves el flop, actúas primero y un kicker superior puede costarte un bote grande.',
    caption: 'Ciega pequeña frente a una apertura del cutoff: riesgos de igualar en frío',
  },
  'cap-q11': {
    prompt: 'En una partida de cash 6-max (100BB), todos se retiran hasta ti en el botón con Ks 8s. ¿Cuál es la jugada estándar y cómo se compara con tener Ks 8s under the gun (UTG) en una mesa 9-max?',
    options: {
      a: 'Retirarte en el botón y abrir en UTG con nueve jugadores',
      b: 'Abrir en ambos porque ser suited define el rango',
      c: 'Retirarte en ambos porque un ocho está por debajo de una broadway',
      d: 'Abrir en el botón y retirarte en UTG con nueve jugadores',
    },
    explanation: 'Tu asiento decide cuántas manos juegas. K8s a menudo queda dominada con 8 jugadores detrás de ti en UTG, y en cambio es una buena apertura desde el botón con solo SB y BB por hablar.',
    caption: 'K8s: RFI desde el botón frente a retirarte en UTG en 9-max',
  },
  'cap-q12': {
    prompt: 'UTG abre a 3BB y el hijack hace flat-call de 3BB (partida de cash de 100BB). Estás en el botón con Ah Kh. ¿Cuál es tu jugada más fuerte?',
    options: {
      a: 'Hacer squeeze a cerca de 11-12 BB sobre ambos',
      b: 'Solo igualar para mantener el bote más pequeño',
      c: 'Subir a 4 BB como squeeze mínimo legal',
      d: 'Retirarte porque AKs necesita ligar color en el flop',
    },
    explanation: 'AKs es una mano de Nivel 1. Un squeeze grande desde el botón puede reducir el número de rivales, presiona a un jugador que igualó y que rara vez tiene las mejores manos, y construye un bote grande en el que hablas último.',
    caption: 'UTG abre 3BB -> HJ iguala 3BB -> tú en el botón con Ah Kh',
  },
  'cap-q13': {
    prompt: 'En el turn (queda 1 carta por salir), tienes Ah 9h en Kh 7h 3d 2c (9 outs limpios de color -> aproximadamente 19.6% en el river, cerca del 18% con la regla del 2). El bote es de 100 fichas y tu rival apuesta 50 fichas (medio bote -> se necesita 25% según las probabilidades directas del bote). Suponiendo que pierdes si fallas, si tu rival tiene 200 fichas detrás y le encanta pagar colores, ¿cómo se combinan aquí las probabilidades del bote y las implícitas?',
    options: {
      a: 'Cerca de 6 fichas extra en los rivers de color para el equilibrio',
      b: 'Las probabilidades directas ya bastan sin pago adicional',
      c: 'Cerca de 56 fichas extra en los rivers de color para el equilibrio',
      d: 'Cerca de 150 fichas extra en los rivers de color para el equilibrio',
    },
    explanation: 'Con 19.6% (9/46), igualar 50 en 150 requiere ganar cerca de 56 fichas extra en el river (cerca del 28% del stack de 200 fichas del rival). Necesitas ganar esa cantidad en promedio cada vez que completes el color en el river, incluso contando las veces que tu rival se retire. Las 200 fichas que le quedan hacen posible ese pago, pero debes estimar con qué frecuencia igualará.',
    caption: 'Las probabilidades directas exigen 25% | Acierto en el river ≈ 19.6% | Fichas extra necesarias en el river = cerca de 56',
  },
  'cap-q14': {
    prompt: 'En un bote de 3-bet, llegas al flop con 140 fichas efectivas detrás y un bote de 40 fichas (SPR = 3.5). Tienes Qh Qs en Td 6c 2h (overpair en un flop seco). ¿Qué te dice este SPR bajo sobre comprometerte?',
    options: {
      a: 'Un SPR bajo abarata buscar un set de forma especulativa',
      b: 'Un SPR bajo convierte toda overpair en una retirada automática',
      c: 'Un SPR bajo hace razonable ir all-in por valor',
      d: 'Un SPR bajo significa que solo puedes apostar una vez más',
    },
    explanation: 'SPR = 140 / 40 = 3.5. Una apuesta de 40 y un call dejan un bote de 120 con 100 detrás. Jugar por todo el stack puede tener sentido si manos peores como AT pagan.',
    caption: 'Bote de 3-bet: stack efectivo 140 / bote 40 -> SPR bajo = 3.5',
  },
  'cap-q15': {
    prompt: 'Frente a una apuesta de 2/3 del bote en el river (60 en 90, bote total antes del call = 150), tu mano para pagar faroles le gana a los faroles del villano y estimas que el villano farolea el 32% de las veces. ¿Cuál es el EV de igualar?',
    options: {
      a: '+7.2 fichas',
      b: '−7.2 fichas',
      c: '+19.2 fichas',
      d: '−12.0 fichas',
    },
    explanation: 'EV = (0.32 x 150) - (0.68 x 60) = 48 - 40.8 = +7.2 fichas. Aunque pierdes más de dos tercios de las veces, el precio de 28.6% según las probabilidades del bote hace rentable igualar.',
    caption: 'Igualas 60 en 150 (necesitas 28.6%) con 32% de equity -> EV = +7.2 fichas',
  },
});
