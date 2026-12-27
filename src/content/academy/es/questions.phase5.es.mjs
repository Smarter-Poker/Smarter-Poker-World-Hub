/**
 * POKER ACADEMY, SPANISH GRADED QUESTIONS: PHASE 5
 * ===========================================================================
 * Neutral Latin American Spanish ("tú" form) for every graded question whose
 * review lesson is in Phase 5: the four Phase 5 course quizzes (c51 to c54),
 * the Phase 5 exam (ex5) and the capstone questions that review a Phase 5
 * lesson (cap-q21 to cap-q25). Keyed by question id.
 *
 * Text only. Option ids, the correct option, card codes, numbers and visual
 * data stay in src/content/academy/questionBank.server.js and are never
 * restated or changed here; every number and card code in the English text
 * appears unchanged in the Spanish text. A caption is present exactly when
 * the English visual has one.
 *
 * Parity is pinned by __tests__/academy-es-phase5.test.mjs.
 * ===========================================================================
 */

export const QUESTIONS_ES_PHASE_5 = Object.freeze({
  // Course 5.1 quiz
  'c51-q1': {
    prompt: 'En la cuadrícula simple de dos por dos de tipos de jugador (cerrado frente a suelto, pasivo frente a agresivo), ¿cuáles son los cuatro tipos principales?',
    options: {
      a: 'Cerrado-pasivo, suelto-pasivo, posición temprana, posición tardía',
      b: 'Cerrado-agresivo, suelto-agresivo, stack corto, stack profundo',
      c: 'Cerrado-pasivo, suelto-pasivo, cerrado-agresivo, suelto-agresivo',
      d: 'Mesa corta, mesa completa, stack corto, stack profundo',
    },
    explanation: 'Cada rival puede ubicarse en dos escalas sencillas: cuántas manos juega (cerrado o suelto) y cómo las juega (pasivo: paga y pasa; agresivo: apuesta y sube). Detectar estos dos rasgos te dice cómo ajustarte de inmediato.',
  },
  'c51-q2': {
    prompt: 'Te sientas en una mesa nueva y notas que el Asiento 2 limpea el 60% de las manos, paga apuestas en el flop y el turn con el par más bajo y casi nunca sube, salvo cuando muestra un color o un full house. ¿Cómo clasificas al Asiento 2?',
    options: {
      a: 'Calling station suelto-pasivo',
      b: 'Regular cerrado-agresivo',
      c: 'Maniaco suelto-agresivo',
      d: 'Roca cerrada-pasiva',
    },
    explanation: 'Jugar muchas manos y pagar con manos débiles convierte al Asiento 2 en un calling station suelto-pasivo, uno de los tipos de rival más rentables en el póker de límites bajos.',
  },
  'c51-q3': {
    prompt: '¿Cuál es el mejor plan contra un calling station suelto-pasivo?',
    options: {
      a: 'Farolear más, apostar menos por valor y pagar cada subida en el river',
      b: 'Apostar más por valor, farolear menos y respetar sus subidas repentinas',
      c: 'Pasar con manos fuertes y farolear cuando fallan los proyectos',
      d: 'Agrandar los faroles hasta que el par más bajo se retire siempre',
    },
    explanation: 'Los calling stations te dan fichas por un solo error: pagar demasiado. No intentes farolear a alguien que odia retirarse. Apuesta más por valor, apuesta un poco más grande con buenas manos y créele cuando suba, que será pocas veces.',
  },
  'c51-q4': {
    prompt: 'Tienes Kd Qd en una mesa de Ks 9d 4c 2h 7s contra un calling station que pagó en el flop y el turn. En el river pasa. ¿Cuál es la mejor jugada?',
    options: {
      a: 'Pasar para inducir otra acción en el river',
      b: 'Apostar de farol para que se retiren todos los reyes peores',
      c: 'Ir all-in para que un proyecto de escalera fallido pague',
      d: 'Apostar por valor para que paguen pares peores',
    },
    explanation: 'Contra un calling station, pasar detrás con KQ en K-9-4-2-7 regala fichas fáciles. Si pasas detrás, se acaban las apuestas. Este jugador a menudo paga apuestas en el river con reyes peores y con 9-x.',
    caption: 'Par mayor con buen kicker en un river seguro contra un calling station',
  },
  'c51-q5': {
    prompt: '¿Cómo te ajustas contra un nit cerrado-pasivo (alguien que se retira en casi todas las manos antes del flop y rara vez arriesga fichas sin una mano muy fuerte)?',
    options: {
      a: 'Robar más y darle más crédito a su agresión fuerte',
      b: 'Defender más contra sus 4-bets muy cerrados',
      c: 'Apostar por valor ajustado cuando su rango fuerte sube',
      d: 'Abrir menos en posición tardía y pagar más con un par',
    },
    explanation: 'Los nits pierden fichas por retirarse demasiado. Sube a menudo cuando están en las ciegas y llévate los botes pequeños sin pelea, y luego dales poca acción cuando por fin metan muchas fichas.',
  },
  'c51-q6': {
    prompt: 'Un nit muy cerrado que no ha hecho un 3-bet en dos horas de pronto hace un 4-bet grande contra ti antes del flop desde UTG. Tienes Qh Qs con 150BB de profundidad. ¿Qué ajuste debes considerar?',
    options: {
      a: 'Hacer 5-bet all-in porque QQ bloquea AA y KK',
      b: 'Pagar siempre para ligar una reina, sin importar el precio',
      c: 'Considerar retirarte con QQ ante este rango tan fuerte',
      d: 'Hacer 5-bet de farol porque UTG tiene un rango limitado',
    },
    explanation: 'Si un verdadero nit solo hace 4-bet con AA y KK, QQ tiene apenas alrededor del 18% de equidad contra ese rango, así que meter 150BB pierde mucho. Creer en la agresión poco frecuente de un nit te ahorra botes grandes.',
    caption: 'Un nit muy cerrado hace un 4-bet grande desde UTG con 150BB de profundidad',
  },
  'c51-q7': {
    prompt: 'Un maniaco desatado (jugador hiperagresivo) sube el 65% de las manos antes del flop y hace grandes faroles en cada flop, turn y river. ¿Cuál es la contraestrategia ganadora?',
    options: {
      a: 'Farolear más a menudo para competir con su agresividad',
      b: 'Pagar con cualquier par de cartas para atrapar cada farol',
      c: 'Dejar que farolee contra manos fuertes y ampliar algunos pagos',
      d: 'Retirarte con toda mano que no sea la máxima hasta que deje de apostar',
    },
    explanation: 'No intentes superar en faroles a un maniaco. Juega manos más fuertes, pasa para que siga faroleando cuando tengas un par fuerte o mejor, y paga más a menudo con manos que le ganan a un farol.',
  },
  'c51-q8': {
    prompt: 'Contra un jugador que a menudo apuesta en el flop, el turn y el river con proyectos fallidos, tienes Ah Qd en Qs 8c 4d 2s 6c. ¿Por qué pagar su all-in del tamaño del bote en el river puede ser más atractivo que pagar el mismo tamaño de un rival cerrado-pasivo?',
    options: {
      a: 'Llega a este river con más faroles que un jugador cerrado',
      b: 'Tu mano tiene más outs cuando el rival es agresivo',
      c: 'Un all-in de este jugador en el river garantiza un proyecto fallido',
      d: 'El precio de pagar baja cuando un jugador farolea a menudo',
    },
    explanation: 'Ajústate a la frecuencia real con la que farolea cada jugador. Contra un nit que farolea el 5% de las veces en el river, retírate. Contra un maniaco que farolea más de la mitad de las veces para ese tamaño, paga con AQ.',
    caption: 'Decisión en el river con AQ contra un maniaco que apuesta en las tres calles',
  },
  'c51-q9': {
    prompt: 'Al elegir tu asiento en una mesa (selección de asiento), ¿cuál es el mejor lugar respecto a un maniaco desatado y agresivo o a un jugador suelto que salpica fichas?',
    options: {
      a: 'Justo a su derecha',
      b: 'Frente al crupier',
      c: 'Lo más lejos posible del botón',
      d: 'Justo a su izquierda',
    },
    explanation: 'Siéntate con los jugadores sueltos y agresivos a tu derecha (así sueles actuar después de ellos) y con los nits cerrados y predecibles a tu izquierda (rara vez te molestan cuando subes).',
    caption: 'Selección de asiento: sentarte justo a la izquierda del jugador agresivo',
  },
  'c51-q10': {
    prompt: 'Te sientas en una mesa con 7 regulares cerrados y disciplinados y ningún jugador recreativo, mientras que en la mesa de al lado hay cuatro jugadores sueltos y risueños que limpean en cada bote. ¿Qué te dice la “selección de mesa”?',
    options: {
      a: 'Quedarte, porque las mesas cerradas siempre dan los botes más grandes',
      b: 'Pedir el cambio a la mesa con más jugadores sueltos que pagan',
      c: 'Elegir la mesa solo por la profundidad media de los stacks',
      d: 'Cambiarte solo después de perder un buy-in en la mesa actual',
    },
    explanation: 'Tus resultados dependen de la diferencia de habilidad entre tú y la mesa. Una mesa con jugadores sueltos y relajados que pagan a menudo suele ofrecer decisiones más fáciles que una llena de regulares cerrados y concentrados, así que pedir un cambio es razonable.',
  },

  // Course 5.2 quiz
  'c52-q1': {
    prompt: '¿En qué se diferencia sobrevivir en un torneo sin recompras de una partida de efectivo en la que puedes comprar más fichas?',
    options: {
      a: 'Las fichas de torneo siempre se cambian por su valor impreso',
      b: 'Una eliminación en cash cambia la equidad de premio de los demás',
      c: 'En cash las ciegas suben cada vez que alguien pierde un buy-in',
      d: 'En torneo las ciegas suben y caer puede acabar tu opción de premio',
    },
    explanation: 'En una partida de efectivo, cada ficha conserva el mismo valor y normalmente se puede recargar entre manos dentro de los límites de la mesa. En los torneos, las ciegas que suben y los antes de ciega grande siguen encogiendo los stacks, y sobrevivir hacia los puestos pagados cambia cuánto riesgo vale la pena asumir.',
  },
  'c52-q2': {
    prompt: '¿Por qué un ante de ciega grande en un torneo invita a abrir algo más amplio y a pagar más desde la ciega grande que en una partida de efectivo sin antes?',
    options: {
      a: 'El ante cuenta para el pago de la ciega grande',
      b: 'Más fichas en el bote premian los robos y mejoran el precio de pagar',
      c: 'El ante hace más profundo el stack efectivo de cada jugador',
      d: 'El ante le garantiza al botón una subida de apertura legal menor',
    },
    explanation: 'Sin ante, robar las ciegas gana 1.5BB. Con un ante de ciega grande de 1BB, gana 2.5BB, alrededor de un 67% más en cada mano. Esperar demasiado deja que las ciegas y los antes se coman tu stack.',
  },
  'c52-q3': {
    prompt: 'En un torneo, ¿cuáles son los cuatro tamaños de stack y cómo cambia tu estrategia desde profundo (60BB+) hasta corto (10-25BB)?',
    options: {
      a: 'Profundo, mediano, corto, peligro: priorizar pares pequeños y buscar sets cuando los stacks se encogen',
      b: 'Profundo, mediano, corto, peligro: mantener los mismos rangos de apertura y de pago todo el tiempo',
      c: 'Profundo, mediano, corto, peligro: priorizar cartas altas y shoves cuando los stacks se encogen',
      d: 'Profundo, mediano, corto, peligro: aumentar los pagos especulativos cuando bajan las implícitas',
    },
    explanation: 'Las probabilidades implícitas se encogen con tu stack. Con 80BB, 76s y 44 pueden ganar botes grandes. Con 14BB, las cartas altas (KJo, A9o) ganan valor porque forman pares mayores fuertes y a menudo ganan los all-in sin mejorar.',
  },
  'c52-q4': {
    prompt: 'Con ciegas de 50/100 y un ante de ciega grande de 100 (el costo de una vuelta de la mesa = 250 fichas), tienes 1,500 fichas (15BB). ¿Cuál es tu M y en cuál de los cuatro tamaños de stack estás?',
    options: {
      a: 'M de 6, stack corto',
      b: 'M de 15, stack mediano',
      c: 'M de 10, stack profundo',
      d: 'M de 3, stack en peligro',
    },
    explanation: 'M = stack / (SB + BB + antes de una vuelta) = 1,500 / 250 = 6. 15BB suena cómodo, pero con un ante de ciega grande en este nivel alcanza para 6 vueltas de la mesa sin ganar un bote, y 15 ciegas grandes es un stack corto: busca buenos momentos para ir all-in.',
    caption: 'Stack = 1,500 | Una vuelta cuesta (50+100+100) = 250 -> M = 6',
  },
  'c52-q5': {
    prompt: 'Te quedan 11BB en un torneo con ante de ciega grande, y todos se retiran hasta ti en el botón con Kh 9d. ¿Qué ventaja puede tener ir all-in de entrada frente a subir a 2.5BB y retirarte ante un 3-bet?',
    options: {
      a: 'El shove garantiza que ambas ciegas suelten todo rey mejor',
      b: 'Puedes ganar sin que te paguen y ves toda la mesa si te pagan',
      c: 'Conservas fichas para retirarte si el botón resube',
      d: 'El shove hace más probable que las manos débiles ganen',
    },
    explanation: 'Con 11BB, subir a 2.5BB y luego retirarte ante un all-in tira casi una cuarta parte de tu stack y renuncia a las buenas opciones de K9o en un all-in. Ir all-in pone la mayor presión posible sobre la SB y la BB, y si te pagan ves las cinco cartas comunitarias.',
    caption: 'Stack efectivo de 11BB: todos se retiran hasta el botón con K9o (con BBA en juego)',
  },
  'c52-q6': {
    prompt: 'Cuando tienes 12BB en un torneo, ¿qué ventaja tiene ir all-in primero en lugar de pagar el all-in de 12BB de otro con una mano marginal como K9o?',
    options: {
      a: 'Quien va all-in primero siempre tiene mejor equidad en el showdown',
      b: 'Quien paga arriesga más fichas con el mismo tamaño de stack',
      c: 'Quien paga puede obligar al jugador all-in a retirarse después',
      d: 'Quien va all-in primero puede ganar sin llegar al showdown',
    },
    explanation: 'Hacer shove puede ganar de dos maneras: todos se retiran o ganas en el showdown. Pagar solo puede ganar en el showdown. Por eso las tablas de shove o retirada hacen shove con muchas manos desde asientos tardíos, mientras que pagar un all-in necesita una mano mucho más fuerte.',
  },
  'c52-q7': {
    prompt: '¿Qué es el ICM (Modelo Independiente de Fichas) y cuál es su lección principal en la burbuja de premios de un torneo?',
    options: {
      a: 'Estima el valor en premios: perder fichas duele más que ganarlas',
      b: 'Asigna a cada ficha de torneo la misma fracción de la bolsa de premios',
      c: 'Da a cada jugador restante la misma equidad en la burbuja de premios',
      d: 'Fija la ganancia esperada de la siguiente mano usando solo las cartas propias',
    },
    explanation: 'Como los premios se reparten entre varios puestos (no se lo lleva todo el ganador), duplicar tu stack nunca duplica tu valor de premio, mientras que caer lo deja en cero. Por eso las fichas que pierdes duelen más de lo que ayudan las fichas que ganas.',
  },
  'c52-q8': {
    prompt: 'Cuatro jugadores tienen 40, 25, 25 y 10 fichas, con premios de 50/30/20. Ignora las ciegas y los antes. Uno de los stacks de 25 pone all-in al otro stack de 25. Según el ICM estándar, ¿qué probabilidad aproximada de ganar necesita quien paga?',
    options: {
      a: '50.0%',
      b: '58.3%',
      c: '68.7%',
      d: '75.0%',
    },
    explanation: 'Caer en 4.º lugar no paga nada, mientras que retirarte mantiene una buena opción de premio, sobre todo con el stack de 10 fichas cerca de caer. Así que el porcentaje de victorias que necesitas para pagar sube del 50% al 68.7%. Esa cantidad extra se llama prima de riesgo.',
    caption: 'Burbuja con 4 jugadores [40, 25, 25, 10], premios [50, 30, 20]: solo fichas = 50% frente a ICM = 68.7%',
  },
  'c52-q9': {
    prompt: 'En una mesa final de 6 jugadores con grandes saltos de premio, eres el chip leader (65BB) y tres stacks medianos nerviosos (18BB-25BB) intentan sobrevivir a un stack corto de 4BB. ¿Cómo debes usar el ICM como stack grande?',
    options: {
      a: 'Desafiar al stack corto en cada mano para proteger a los medianos',
      b: 'Pagar cada shove de un stack mediano porque cubres a la mesa',
      c: 'Presionar a los medianos que arriesgan caer antes que el corto',
      d: 'Evitar todo robo hasta tener garantizado el siguiente premio',
    },
    explanation: 'Un stack grande puede usar la presión del ICM. Los stacks medianos no pueden permitirse caer antes que el stack corto de 4BB, así que subir cuando están en las ciegas a menudo gana muchos botes sin pelea y con poco riesgo.',
  },
  'c52-q10': {
    prompt: 'A medida que una mesa final pasa de 9 jugadores a 4 (juego con pocos jugadores), ¿cómo deben ajustarse tus rangos antes del flop?',
    options: {
      a: 'Abrir más manos, porque hay menos jugadores detrás',
      b: 'Mantener en cada asiento los rangos tempranos de mesa completa',
      c: 'Cerrar todos los rangos porque las ciegas llegan antes',
      d: 'Esperar un par de mano siempre que estés en UTG con cuatro',
    },
    explanation: 'En una mesa de cuatro jugadores, el cutoff (CO) actúa primero antes del flop. Le siguen BTN, SB y BB. En el CO normalmente puedes abrir más manos que en posición temprana en una mesa completa. Considera también los saltos de premio.',
  },

  // Course 5.3 quiz
  'c53-q1': {
    prompt: '¿Por qué las guías comunes de bankroll son más grandes para los torneos multimesa (50-100+ buy-ins) que para las partidas de efectivo (20-30+ buy-ins)?',
    options: {
      a: 'Las partidas de efectivo nunca dan una sesión perdedora a un ganador',
      b: 'Las fichas de torneo se revalorizan al mismo ritmo que las ciegas',
      c: 'En torneo recuperas tu buy-in con cada eliminación que haces',
      d: 'Los premios concentrados arriba causan oscilaciones mayores',
    },
    explanation: 'Los premios de los torneos se concentran arriba: la mayor parte del dinero va a los últimos jugadores de entre cientos de inscritos, así que las rachas largas sin un gran resultado son normales. Ninguna cifra garantiza que te duren los fondos. Fija un límite de pérdidas que puedas permitirte y para cuando lo alcances.',
  },
  'c53-q2': {
    prompt: '¿Cuál es la regla principal que mantiene un bankroll de póker separado del dinero para el día a día?',
    options: {
      a: 'Reponer las pérdidas con fondos reservados para las próximas cuentas',
      b: 'Separar un presupuesto y no tocar el dinero de las cuentas',
      c: 'Usar todo el saldo de la cuenta bancaria para calcular los límites',
      d: 'Subir de límite tras perder para recuperar el bankroll más rápido',
    },
    explanation: 'Mantén un presupuesto de póker separado, formado solo por dinero que puedas permitirte perder, y nunca lo completes con dinero destinado a la renta, las cuentas, la comida o los ahorros. Si el presupuesto se reduce, baja de límite o toma un descanso en lugar de añadir más.',
  },
  'c53-q3': {
    prompt: 'Si dos jugadores van all-in antes del flop, ¿con qué frecuencia aproximada pierden los ases contra los reyes?',
    options: {
      a: 'Alrededor de una vez cada cincuenta repartos',
      b: 'Aproximadamente una vez cada dos repartos',
      c: 'Aproximadamente una vez cada tres repartos',
      d: 'Alrededor de una vez cada cinco repartos',
    },
    explanation: 'Incluso los favoritos del 80%-82% pierden casi 1 vez de cada 5, y los favoritos del 65%-70% pierden alrededor de 1 vez de cada 3. Incluso un gran favorito puede perder. Evalúa tu decisión según la información que tenías en ese momento.',
    caption: 'AA contra KK all-in antes del flop: favorito de alrededor del 82% que aun así pierde alrededor del 18% de las veces',
  },
  'c53-q4': {
    prompt: 'Un jugador gana 3 sesiones seguidas (600 manos en total) y se declara imbatible; otro pierde 4 sesiones seguidas (800 manos) y cree que olvidó cómo jugar. ¿Qué les falta ver a ambos?',
    options: {
      a: 'Ganar tres sesiones demuestra una tasa positiva a largo plazo',
      b: 'Ambas muestras pueden estar dominadas por la varianza',
      c: 'Perder cuatro sesiones demuestra que la estrategia de fondo cambió',
      d: 'Solo el número de sesiones decide cuándo son fiables los resultados',
    },
    explanation: 'Incluso los jugadores ganadores fuertes pueden pasar miles de manos sin obtener una ganancia neta y pueden perder varias sesiones seguidas. No reacciones de más a unas pocas sesiones; juzga tus decisiones.',
  },
  'c53-q5': {
    prompt: '¿Qué es el “pensamiento orientado a resultados” y por qué frena la mejora de un principiante?',
    options: {
      a: 'Evaluar una decisión frente al rango conocido en ese momento',
      b: 'Revisar el precio antes de decidir si un proyecto podía pagar',
      c: 'Juzgar una decisión por el único resultado que se observó',
      d: 'Separar una decisión rentable de un reparto desafortunado',
    },
    explanation: 'Si haces un mal pago con un 8% de equidad y ligas un river con suerte, aun así fue una mala decisión. Si metes tus fichas con un 80% de equidad y pierdes, aun así fue una buena decisión. Califica la decisión, no la carta del river.',
  },
  'c53-q6': {
    prompt: 'Haces un pago claramente malo en el river con el par más bajo ante el all-in de dos veces el bote de un nit cerrado, y él muestra un farol poco común, así que ganas el bote. ¿Cómo debe calificar esa mano un jugador que califica decisiones y no resultados?',
    options: {
      a: 'Registrar el mal pago a pesar del resultado favorable',
      b: 'Marcar el pago como rentable porque ganó este bote',
      c: 'Tratar todo futuro shove de dos botes como un farol',
      d: 'Ignorar la mano porque solo las perdidas necesitan revisión',
    },
    explanation: 'Las victorias con suerte pueden enseñar malos hábitos. Revísalas con honestidad: el pago fue malo aunque esta vez ganó.',
  },
  'c53-q7': {
    prompt: 'Acabas de ganar tres botes enormes seguidos y te sientes invencible, así que empiezas a abrir 73o desde UTG y a lanzar faroles imprudentes “porque juegas con fichas de la casa”. ¿Qué tipo de tilt es este?',
    options: {
      a: 'Tilt por perseguir pérdidas',
      b: 'Tilt del ganador',
      c: 'Tilt de venganza',
      d: 'Tilt por cansancio',
    },
    explanation: 'El tilt no es solo enojo. Cuatro ejemplos son: 1) tilt por bad beat (enojo con la suerte), 2) tilt por error (caer en espiral después de un error), 3) tilt por merecimiento (“estudié más, merezco ganar”) y 4) tilt del ganador (descuidarte después de una gran ganancia). Las fichas que ganaste hace una hora son tan reales como las que tenías al empezar.',
  },
  'c53-q8': {
    prompt: '¿Qué es una regla de stop-loss y por qué los jugadores ganadores la fijan antes de sentarse a jugar?',
    options: {
      a: 'Una meta que termina la sesión solo después de recuperar las pérdidas',
      b: 'Un plan para volver a comprar fichas por más después de cada pérdida',
      c: 'Una garantía de que el bankroll no bajará del buy-in original',
      d: 'Un límite de pérdidas fijado de antemano para saber cuándo parar',
    },
    explanation: 'Decidir si dejar de jugar mientras estás enojado y vas perdiendo 3 buy-ins es muy difícil, porque una mente en tilt quiere “recuperarlo”. Fija un límite de pérdidas dentro de tu presupuesto antes de empezar. Para cuando lo alcances o antes si pierdes la concentración.',
  },
  'c53-q9': {
    prompt: '¿Qué incluye un calentamiento de cinco minutos antes de jugar tu primera mano?',
    options: {
      a: 'Revisar tu estado, fijar un enfoque y tus límites',
      b: 'Fijar una cuota de ganancia y quedarte hasta alcanzarla',
      c: 'Repasar tu mayor victoria y abrir en el límite siguiente',
      d: 'Elegir un rival objetivo y prometer ganarle un bote',
    },
    explanation: 'Fija un objetivo de decisión (“jugar cerrado desde asientos tempranos”), no una meta de ganancia (“tengo que ganar 3 buy-ins”), porque tú controlas tus decisiones, no las cartas.',
  },
  'c53-q10': {
    prompt: 'Durante una sesión larga, te das cuenta de que estás apurando decisiones, te sientes irritado y pagas con manos más débiles de lo habitual. ¿Cuál es la mejor jugada que puedes hacer ahora mismo?',
    options: {
      a: 'Subir de límite para que cada decisión se sienta importante',
      b: 'Seguir jugando hasta volver a tu saldo inicial',
      c: 'Tomar un descanso y terminar la sesión si no vuelve la concentración',
      d: 'Añadir mesas para tener menos tiempo de pensar en las pérdidas',
    },
    explanation: 'Pagar con prisa y sentir irritación son señales para tomar un descanso. Si no recuperas la concentración, termina la sesión.',
  },

  // Course 5.4 quiz
  'c54-q1': {
    prompt: '¿Qué lista coincide mejor con la lista de control que repasas en cada mano?',
    options: {
      a: 'Buy-in, crupier, último ganador, ganancia de la sesión actual',
      b: 'Tamaño del bote, número de asiento, pérdidas previas, próximo nivel',
      c: 'Asiento, stacks, mano y mesa, precio, rival',
      d: 'Valor de la mano, buy-in, último showdown, ganancia deseada',
    },
    explanation: 'La lista de control pregunta dónde te sientas y qué pasó antes de ti, qué tan profundos son los stacks, qué tienes y qué podría ganarte, cuánto cuesta un pago, contra quién juegas y por qué apostarías. Preguntártelo en cada mano te mantiene lejos de los errores grandes.',
  },
  'c54-q2': {
    prompt: 'Cuando aplicas la lista de control en una mesa típica de límites bajos, ¿de dónde viene la mayor parte de tus resultados a largo plazo?',
    options: {
      a: 'Evitar manos dominadas, apostar por valor a quienes pagan y respetar subidas grandes',
      b: 'Farolear a quienes pagan a menudo, perseguir proyectos y pagar subidas grandes',
      c: 'Jugar más manos dominadas para ocultar la parte alta de tu rango',
      d: 'Usar el mismo tamaño en cada decisión contra cada rival',
    },
    explanation: 'No necesitas faroles sofisticados para que te vaya bien en límites bajos. Manos iniciales más cerradas, apostar tus manos fuertes y retirarte cuando un jugador tranquilo sube fuerte forman la mayor parte de un resultado ganador.',
  },
  'c54-q3': {
    prompt: 'Acabas de terminar una mano en vivo interesante y quieres registrarla rápido para revisarla después sin frenar la mesa. ¿Qué va en una nota de 15 segundos?',
    options: {
      a: 'Límites, buy-in original, sala, crupier, bote final y pago',
      b: 'Stacks, cartas, mesa final, ganador y cantidad ganada o perdida',
      c: 'Posiciones, hora, apodo de la mano, última apuesta y ganador',
      d: 'Límites, stacks, asientos, cartas, mesa, apuestas y lecturas',
    },
    explanation: 'Sin los límites, los stacks, los asientos y los tamaños de las apuestas, nadie, ni siquiera un entrenador, puede revisar bien una mano. Escribir estos pocos datos en unos 15 segundos entre manos convierte cada sesión en material útil de revisión.',
  },
  'c54-q4': {
    prompt: '¿Qué manos debes anotar primero para revisarlas después de una sesión?',
    options: {
      a: 'Solo el bote ganado más grande de cada sesión',
      b: 'Manos con una decisión de la que no estabas seguro',
      c: 'Solo las manos en las que la mesa causó un bad beat',
      d: 'Toda mano que habrías ganado si hubieras pagado',
    },
    explanation: 'Que AA haya perdido contra KK dice poco sobre tus decisiones. Anota 3-5 situaciones difíciles con el precio, los stacks y la acción para revisarlas.',
  },
  'c54-q5': {
    prompt: 'Mano de práctica: abres en el BTN (100BB) con Ks Qs y la BB (un calling station suelto) paga. El flop es Kd 8c 3s (bote = 18). Apuestas 6 (1/3 del bote) y la BB paga. El turn es 5d (bote = 30) y la BB pasa. Apuestas 20 (2/3 del bote) y la BB paga. El river es 2h (bote = 70) y la BB pasa. ¿Cuál es la mejor jugada en el river?',
    options: {
      a: 'Pasar para evitar que te superen',
      b: 'Apostar 40-45 de farol contra reyes peores',
      c: 'Retirarte porque un proyecto fallido podría farolear',
      d: 'Apostar alrededor de 40-45 por valor',
    },
    explanation: 'Esta es una situación para una tercera apuesta por valor. El proyecto de diamantes falló, las manos con las que paga la BB están llenas de reyes peores y de 8-x, y una apuesta de alrededor del 60% del bote gana fichas contra un jugador suelto que paga.',
    caption: 'Decisión en el river contra una BB calling station suelta: KQ para una tercera apuesta por valor',
  },
  'c54-q6': {
    prompt: 'Mano de práctica: en el turn tienes Jh Th en 9h 4h 2c Ad (9 outs limpios de color, 19.6% de probabilidad aproximada en el river). El bote es de 80 y un rival cerrado apuesta 80 (bote completo -> se necesita un 33.3% de equidad) y solo quedan 25 fichas detrás (casi sin probabilidades implícitas). ¿Cuál es la jugada disciplinada?',
    options: {
      a: 'Pagar solo por las probabilidades directas',
      b: 'Retirarte con el proyecto a este precio',
      c: 'Ir all-in como favorito si te pagan',
      d: 'Pagar porque el river garantiza cobrar 150 más',
    },
    explanation: 'En el turn, usa la regla del 2 (18% aproximado / 19.6% redondeado), no la regla del 4. Pagar un precio que necesita un 33.3% con un proyecto del 19.6% y casi sin fichas que ganar después pierde fichas con el tiempo, así que retírate.',
    caption: 'Apuesta del tamaño del bote en el turn (se necesita 33.3%) contra 9 outs (19.6% redondeado) y solo 25 fichas detrás',
  },
  'c54-q7': {
    prompt: 'En el ejercicio de shove o retirada del curso, tienes 14 BB y eres el primero en entrar desde el cutoff con As 7d, con ante de ciega grande y sin presión de premios. ¿Qué jugada como primero en entrar encaja con ese modelo?',
    options: {
      a: 'Retirarte con todo as de distinto palo',
      b: 'Limpear para asegurarte un flop gratis',
      c: 'Ir all-in como primer jugador en entrar',
      d: 'Pasar porque la ciega grande ya puso su ciega',
    },
    explanation: 'Con 14BB en el cutoff y un ante de ciega grande, este modelo de shove o retirada elige ir all-in con A7o. Su rentabilidad depende de los rangos con que paguen los rivales. Tener un as hace menos probable que el BTN, la SB o la BB tengan AA, AK, AQ o AJ, y ganar las 2.5BB del centro hace crecer tu stack alrededor de un 18%.',
    caption: 'Stack de torneo de 14BB con ante de ciega grande: todos se retiran hasta el cutoff con A7o',
  },
  'c54-q8': {
    prompt: 'Mano de práctica: tienes As Ad en un flop de Tc 8c 4d. Un rival muy cerrado y pasivo hace check-call a tu apuesta en el flop, y cuando el turn trae el 6c (que completa tanto el color de tréboles como una escalera con 9-7), de pronto te hace check-raise de 3.5x all-in. ¿Cuál es la jugada ganadora?',
    options: {
      a: 'Retirarte con los ases ante ese check-raise',
      b: 'Pagar porque los ases son el par más alto',
      c: 'Pagar para buscar un trébol que dé el color máximo',
      d: 'Pagar porque el par de ases bloquea ambas escaleras posibles',
    },
    explanation: 'AA es una mano muy fuerte antes del flop, pero en T-8-4-6 con tres tréboles y sin trébol en tu mano, es solo un par. Creer en el gran check-raise en el turn de un jugador cerrado y pasivo en esta situación es un hábito de los jugadores ganadores.',
    caption: 'Ases (sin trébol) ante un check-raise all-in de 3.5x en el turn después de completarse el color y la escalera',
  },
  'c54-q9': {
    prompt: 'Estás planeando tu primera partida de efectivo con dinero real. ¿Qué plan sigue la lección de graduación?',
    options: {
      a: 'Llevar dinero extra para recuperar cualquier pérdida temprana',
      b: 'Elegir la partida más grande en la que puedas pagar un solo buy-in',
      c: 'Dinero que puedes perder, límites bajos, hora de parada y enfoque',
      d: 'Seguir jugando hasta ir ganando y luego pasar a una partida mayor',
    },
    explanation: 'Planea antes de jugar: el póker con dinero real debe usar dinero que puedas permitirte perder, en límites donde un buy-in sea una parte pequeña de tu presupuesto. Fija una hora de parada y un stop-loss, y elige una habilidad en la que concentrarte. Llevar dinero extra para recuperar pérdidas, o subir de límite después de ganar, deja que los resultados tomen tus decisiones.',
  },
  'c54-q10': {
    prompt: 'Después de tu primera sesión real vas perdiendo un buy-in, pero seguiste tu plan y paraste al llegar a tu límite. ¿Cuál es la mejor revisión?',
    options: {
      a: 'Decidir que el plan falló porque la sesión perdió dinero',
      b: 'Revisar dos o tres manos por sus decisiones, no por sus resultados',
      c: 'Revisar solo el bote más grande que perdiste y la carta que te ganó',
      d: 'Saltarte la revisión y recuperarlo mañana en límites más altos',
    },
    explanation: 'Una sesión te dice muy poco por la varianza. Registra dos o tres manos en las que dudaste, califica cada una por lo que sabías cuando actuaste y anota una cosa que mejorar. Respetar tus límites fue un éxito, sea cual sea el resultado.',
  },

  // Phase 5 exam
  'ex5-q1': {
    prompt: 'Detectas a un jugador que entra solo en alrededor del 11% de los botes antes del flop y casi nunca sube después del flop sin doble par o mejor, pero que se retira constantemente ante los robos desde posición tardía y las apuestas de continuación en el flop. ¿Qué tipo de jugador es y cómo debes ajustarte?',
    options: {
      a: 'Un calling station: farolear a menudo y evitar el valor ajustado',
      b: 'Un maniaco: retirarte con todas las manos de fuerza media',
      c: 'Un nit: robar más y respetar sus subidas fuertes',
      d: 'Un LAG: meter tu stack con cualquier par pequeño',
    },
    explanation: 'Los nits ceden muchos botes pequeños sin pelea y normalmente tienen una mano muy fuerte cuando suben. Roba a menudo y dales poca acción cuando por fin suban.',
  },
  'ex5-q2': {
    prompt: 'Juegas contra un calling station suelto-pasivo que paga hasta el final con cualquier par. Tienes As Qs en Kc 9d 6s 2h 4c (una mano fallida, carta alta as). Tu rival pasa en el river. ¿Cuál es el ajuste correcto?',
    options: {
      a: 'Pasar detrás y mostrar carta alta as',
      b: 'Apostar fuerte por valor para que paguen pares pequeños',
      c: 'Farolear al calling station con una apuesta mínima',
      d: 'Subir sobre su pase para negarle otra carta',
    },
    explanation: 'Pasar detrás gana dos veces: no tiras fichas faroleando a un calling station, y la carta alta A-Q todavía puede ganar en el showdown contra proyectos fallidos como QJ, JT, J8 y T8.',
    caption: 'As-reina sin ligar, carta alta, contra un calling station en el river',
  },
  'ex5-q3': {
    prompt: 'Un maniaco desatado sube en cada botón y apuesta el 75% del bote en casi cada flop y turn. Defiendes la BB con Ks Qd y ligas par mayor con buen kicker en Kh 7d 3c. ¿Qué línea le gana más fichas a un maniaco?',
    options: {
      a: 'Retirarte en el flop porque el rival apostó fuerte',
      b: 'Hacer check-call en calles seguras para mantener sus faroles',
      c: 'Subir solo para quitar todos los faroles de su rango',
      d: 'Apostar pequeño porque el par mayor no puede pagar un segundo barril',
    },
    explanation: 'No espantes los faroles de un maniaco. Hacer check-call con un par mayor fuerte cuando el turn y el river son tranquilos mantiene todos sus faroles, así que sigue metiendo fichas en el bote para ti.',
    caption: 'Par mayor con buen kicker fuera de posición contra un maniaco hiperagresivo',
  },
  'ex5-q4': {
    prompt: 'Te sientas en una mesa en vivo de 9 jugadores y notas que el asiento justo a tu izquierda es un LAG agresivo y difícil que hace 3-bet constantemente, mientras que el asiento a tu derecha es un nit tranquilo. Si se libera un asiento justo a la izquierda del LAG, ¿por qué debes pedir el cambio de asiento?',
    options: {
      a: 'El jugador agresivo siempre pondrá tu ciega pequeña',
      b: 'El cambio de asiento hace más fuertes tus manos de apertura',
      c: 'El cambio te da el botón del crupier una mano sí y otra no',
      d: 'Actuarás después del jugador agresivo con más frecuencia',
    },
    explanation: 'Un solo cambio de asiento puede convertir un asiento difícil en uno mucho mejor. Intenta sentarte a la izquierda de los jugadores sueltos y agresivos para actuar después de ellos.',
  },
  'ex5-q5': {
    prompt: 'En un ejercicio de shove o retirada de un torneo de seis jugadores, eres el primero en entrar desde el hijack con 9 BB y As 5d. Hay ante de ciega grande y no hay presión de premios. ¿Qué jugada encaja?',
    options: {
      a: 'Ir all-in de entrada con valor de retirada y de showdown',
      b: 'Esperar a que las ciegas se retiren antes de entrar en el bote',
      c: 'Limpear para que el as vea las cinco cartas comunitarias',
      d: 'Retirarte porque un as de distinto palo no puede formar color',
    },
    explanation: 'Con 9 BB puedes ganar las ciegas y el ante de inmediato. Si te igualan, tu as aún puede ganar en el showdown. Con solo 3 BB le das un precio mucho mejor a la ciega grande para igualar.',
    caption: 'Stack de 9BB con ante de ciega grande: todos se retiran hasta el hijack con A5o',
  },
  'ex5-q6': {
    prompt: 'En un torneo con alrededor de 22BB efectivas, ¿por qué un re-steal (ir all-in por 20-25BB sobre una apertura suelta de 2.2BB desde posición tardía) es tan eficaz?',
    options: {
      a: 'Quien abrió debe pagar porque su primera subida está en el bote',
      b: 'El shove le da a cada ciega un precio menor para pagar',
      c: 'Abre con más manos de las que puede usar para pagar el shove',
      d: 'Un shove solo rinde si lo paga un rango exactamente parejo',
    },
    explanation: 'Contra jugadores que abren muchas manos desde asientos tardíos, hacer re-steal con manos como ATo, KQs, 88-TT y A5s a menudo gana las fichas que ya están en el bote, sin necesidad de ligar un flop fuera de posición.',
  },
  'ex5-q7': {
    prompt: 'Cuatro stacks son de 45, 25, 22 y 8, con premios de 50/30/20. Ignora las ciegas y los antes. El stack de 45 hace shove contra el stack de 22 mientras los demás se retiran. Según el ICM estándar, ¿qué probabilidad de ganar hace que pagar quede en equilibrio para el stack de 22?',
    options: {
      a: '50.0%',
      b: '63.5%',
      c: '72.8%',
      d: '80.0%',
    },
    explanation: 'Contra el chip leader en la burbuja, mientras el stack de 8 está cerca de caer, perder deja tu premio en cero. El ICM dice que necesitas un 72.8% de equidad para pagar, y por eso el chip leader puede presionar a los stacks medianos en la burbuja.',
    caption: 'Stacks [45, 25, 22, 8], premios [50, 30, 20]: tú (22) contra el chip leader (45) -> equidad necesaria según ICM = 72.8%',
  },
  'ex5-q8': {
    prompt: 'En una mesa final con 5 jugadores y enormes saltos de premio, un stack corto de 5BB está en la ciega grande en esta mano. Tienes un stack mediano de 24BB en el cutoff con 8h 8c y el chip leader de 60BB abre desde UTG. ¿Qué sugiere el ICM aquí?',
    options: {
      a: 'Evitar un all-in marginal contra el stack que te cubre',
      b: 'Buscar un flip porque igual EV en fichas es igual EV en premios',
      c: 'Pagar cualquier subida porque el stack corto está en la ciega',
      d: 'Ir all-in porque los stacks medianos nunca pierden equidad de premio',
    },
    explanation: 'Los saltos de premio valen mucho dinero. Arriesgar tu stack contra el chip leader mientras un stack corto de 5BB está cerca de caer es uno de los errores de torneo más caros.',
    caption: 'Mesa final con 5 jugadores: tú con 24BB contra la apertura del chip leader de 60BB (el stack corto de 5BB sigue en juego)',
  },
  'ex5-q9': {
    prompt: 'Tu presupuesto para partidas de efectivo está fijado en 25 buy-ins de 1/2 (200 por buy-in = 5,000). Tras una racha de mala suerte, baja a 3,600 (18 buy-ins de 1/2). ¿Qué pide una buena gestión del bankroll?',
    options: {
      a: 'Aumentar el buy-in para recuperar los siete buy-ins que faltan',
      b: 'Usar el dinero de la renta para volver a los 25 buy-ins originales',
      c: 'Mantener el límite porque las ganancias previas siguen contando',
      d: 'Bajar de límite o pausar para respetar lo planeado',
    },
    explanation: 'Bajar de límite cuando caes por debajo de tu guía te mantiene en el juego a largo plazo. No juegues con dinero que te dé miedo perder, y no subas de límite para perseguir pérdidas.',
  },
  'ex5-q10': {
    prompt: 'En una sola semana de 1,000 manos, un jugador ganador fuerte (que de verdad gana alrededor de 6 ciegas grandes cada 100 manos) pierde 4 buy-ins. ¿Debe tirar toda su estrategia y pasar a limpear en cada mano?',
    options: {
      a: 'Cambiar la estrategia porque cuatro buy-ins prueban una ventaja negativa',
      b: 'Revisar las decisiones y contar con la varianza de una muestra corta',
      c: 'Subir de límite porque ahora toca una semana ganadora',
      d: 'Juzgar la nueva estrategia solo por el resultado de la próxima sesión',
    },
    explanation: 'Los resultados oscilan mucho en el Hold’em sin límite. En solo 1,000 manos, ir ganando o perdiendo de 3 a 4 buy-ins pasa con regularidad incluso a los mejores jugadores, así que revisa tus decisiones en lugar de cambiarlo todo.',
  },
  'ex5-q11': {
    prompt: 'Te das cuenta de que hiciste un pago descuidado antes del flop que te costó medio buy-in, y ahora estás furioso contigo mismo, lo que te tienta a jugar suelto en la siguiente vuelta para “arreglar tu error”. ¿Cuál de los cuatro tipos de tilt te acaba de golpear?',
    options: {
      a: 'Tilt del ganador',
      b: 'Tilt por merecimiento',
      c: 'Tilt por aburrimiento',
      d: 'Tilt por error',
    },
    explanation: 'El tilt por error es engañoso porque se siente como “exigirte un nivel alto”. La solución: anota la mano en 15 segundos para revisarla después, respira hondo y déjala ir para que la siguiente mano tenga toda tu atención.',
  },
  'ex5-q12': {
    prompt: '¿Qué es el “tilt por merecimiento”?',
    options: {
      a: 'Jugar demasiado suelto porque la sesión ya va en ganancia',
      b: 'Sentir que mereces ganar porque estudiaste o jugaste mejor',
      c: 'Perder la concentración por cansancio al final de una sesión larga',
      d: 'Frustrarte solo por un error en tu última decisión',
    },
    explanation: 'A nadie le deben una victoria en ninguna mano ni sesión. Las buenas decisiones rinden en promedio a lo largo de muchos miles de manos, y mantener la humildad aleja el tilt por merecimiento.',
  },
  'ex5-q13': {
    prompt: 'Haces una revisión de cinco minutos después de jugar. ¿Qué hábito te ayuda a identificar decisiones que puedes practicar en los próximos 30 días?',
    options: {
      a: 'Revisar solo las manos perdidas y anotar la mayor pérdida',
      b: 'Revisar solo las manos ganadas para repetir las mismas líneas',
      c: 'Revisar decisiones dudosas y fijar un enfoque nuevo',
      d: 'Usar el cobro final como única medida de tu juego',
    },
    explanation: 'Una revisión breve de las manos en las que dudaste, más un enfoque claro para la próxima vez, corrige errores reales. Revisar solo las victorias o las derrotas, o juzgar por el cobro final, te enseña sobre la suerte en lugar de sobre las decisiones.',
  },
  'ex5-q14': {
    prompt: 'En una nota de una mano de 15 segundos, ¿por qué debes incluir el stack efectivo y los asientos de ambos jugadores?',
    options: {
      a: 'El asiento y la profundidad cambian rangos, tamaños y compromiso',
      b: 'El asiento y la profundidad le dicen al revisor qué cartas saldrán',
      c: 'El asiento y la profundidad sustituyen registrar la acción de apuestas',
      d: 'El asiento y la profundidad revelan la mano exacta del rival en cada calle',
    },
    explanation: 'Una nota de una mano sin los stacks y los asientos es como pedirle a un médico un diagnóstico sin describirle tus síntomas. Anota los límites y los stacks, los asientos, las cartas, las acciones, la mesa y los tamaños de las apuestas, y una nota breve sobre el rival.',
  },
  'ex5-q15': {
    prompt: 'Al calificar una mano terminada con el criterio de “el proceso por encima de los resultados”, ¿qué desenlace merece la calificación de decisión más alta?',
    options: {
      a: 'Ganar un bote después de pagar sin equidad suficiente',
      b: 'Perder un bote tras una decisión de EV positivo',
      c: 'Ganar un bote después de leer mal el valor de tu mano',
      d: 'Ganar un bote tras perseguir pérdidas más allá del límite',
    },
    explanation: 'Califica la decisión usando el rango y el precio disponibles antes de conocer el resultado. Una decisión rentable puede perder un bote concreto.',
  },
  'ex5-q16': {
    prompt: 'Tu presupuesto de póker para partidas de efectivo con dinero real es de 1,000, dinero que puedes permitirte perder. Según las guías de buy-ins del curso, ¿qué partida encaja con tu primera sesión?',
    options: {
      a: 'Una partida con buy-in de 50, unos 20 buy-ins de presupuesto',
      b: 'Una partida con buy-in de 200, unos 5 buy-ins de presupuesto',
      c: 'Una partida con buy-in de 500, unos 2 buy-ins de presupuesto',
      d: 'Cualquier partida, siempre que pares después de ganar una vez',
    },
    explanation: 'La guía para partidas de efectivo es de unos 20 a 30 buy-ins, así que un presupuesto de 1,000 encaja con una partida de buy-in de unos 50. Las partidas más grandes arriesgan la mayor parte del presupuesto en una o dos malas sesiones, y parar después de ganar una vez no te protege de las pérdidas.',
  },
  'ex5-q17': {
    prompt: 'En tu primera sesión real, tu enfoque es retirarte con manos débiles desde asientos tempranos. Eres el primero en actuar en una mesa completa con Kc 9d. ¿Qué jugada encaja con tu rutina?',
    options: {
      a: 'Retirarte: los asientos tempranos necesitan más fuerza',
      b: 'Limpear para ver un flop barato con un rey',
      c: 'Subir, porque cualquier rey juega bien desde cualquier asiento',
      d: 'Ir all-in para ganar las ciegas antes de que nadie actúe',
    },
    explanation: 'Con todos los demás jugadores todavía por actuar, a menudo alguien tiene un rey mejor o un par alto. La rutina es jugar cerrado desde los asientos tempranos y abrir más manos cerca del botón. Retirarte con rey-nueve de distinto palo aquí es la decisión planeada y explicable.',
    caption: 'Primero en actuar en una mesa completa con rey-nueve de distinto palo',
  },

  // Capstone questions reviewed in Phase 5
  'cap-q21': {
    prompt: 'Relaciona cada tipo de jugador de límites bajos con el ajuste principal contra él:',
    options: {
      a: 'Valor a los stations, robar a los nits, pagar faroles de maniacos',
      b: 'Farolear a los stations, tender trampas a nits, soltar de más ante maniacos',
      c: 'Tender trampas a stations, pagar faroles de nits, robar a los maniacos',
      d: 'Soltar de más ante stations, pagarles a los nits, farolear a maniacos',
    },
    explanation: 'Cada tipo tiene un hábito principal que aprovechar: apuesta por valor a los calling stations, róbales a los nits y créeles cuando suban, y deja que los maniacos apuesten contra tus manos fuertes mientras pagas hasta el final con un poco menos.',
  },
  'cap-q22': {
    prompt: 'En un torneo con 12BB (con ante de ciega grande en juego) y sin presión de premios, todos se retiran hasta ti en el botón con Qs 9s. ¿Cuál es la mejor jugada y cómo cambiaría si fueras un stack mediano de 25BB ante el shove del chip leader en la burbuja de premios con 4 jugadores, mientras sigue en juego un stack corto de 3BB?',
    options: {
      a: 'Retirarte como primero en entrar y pagar al stack que te cubre en la burbuja',
      b: 'Hacer shove en el botón y retirarte con Q9s ante el shove en la burbuja',
      c: 'Pagar en ambos casos porque las reinas del mismo palo conservan equidad',
      d: 'Shove como primero en entrar y pagar todo shove porque cubres al corto',
    },
    explanation: 'El buen juego de torneo usa ambas ideas: haz shove a menudo cuando estés corto y tu all-in todavía pueda hacer que los jugadores se retiren (por debajo de unas 15BB), y evita los pagos ajustados en la burbuja contra un stack más grande mientras un stack mucho más corto está a punto de caer.',
    caption: 'Torneo: shove de 12BB como primero en entrar frente a decisión de 25BB en la burbuja',
  },
  'cap-q23': {
    prompt: 'Durante una sesión, tus ases pierden contra un par de jotas en un all-in antes del flop, y 10 minutos después tu color máximo pierde contra un full house formado en el turn y el river. Sientes que se te acelera el pulso y te descubres mirando una mano débil (K7o en UTG) para “recuperar tus fichas”. ¿Qué debes hacer?',
    options: {
      a: 'Limpear con K7o para recuperar la pérdida en un bote más pequeño',
      b: 'Subir con K7o para mostrarle a la mesa que las pérdidas no importan',
      c: 'Esperar a quedar a mano en la sesión antes de tomar un descanso',
      d: 'Retirarte con K7o y tomar un descanso o terminar la sesión',
    },
    explanation: 'Todo jugador ganador sufre bad beats. Lo que importa es detectar el tilt cuando empieza, negarte a jugar mientras estás alterado y respetar tu stop-loss.',
  },
  'cap-q24': {
    prompt: '¿Qué conjunto de datos hace que un registro rápido de una mano sirva para reconstruir una decisión difícil en el river?',
    options: {
      a: 'Límites/stacks, asientos, cartas, mesa completa, acciones, tamaños y lectura',
      b: 'Límites/stacks, asientos, mesa completa, resultado y total de sesión',
      c: 'Límites, asientos, bote final, última acción, ganador y hora',
      d: 'Límites/stacks, cartas, flop, primera apuesta, bote final y resultado',
    },
    explanation: 'Una nota breve con los límites y los stacks, los asientos, una línea sobre el rival, tus cartas exactas, la mesa completa y cada acción con su tamaño de apuesta toma unos 15 segundos entre manos, y basta para que tú o un entrenador revisen la decisión después.',
  },
  'cap-q25': {
    prompt: 'Revisión final de graduación: ¿qué conjunto de hábitos describe mejor una primera sesión real bien llevada?',
    options: {
      a: 'Fijar presupuesto y límites, repasar la lista, revisar decisiones',
      b: 'Límites altos para ganar mucho, farolear a menudo, revisar solo pérdidas',
      c: 'Sin límites fijos, jugar cualquier mano, juzgar por el conteo final',
      d: 'Parar solo si vas ganando, perseguir pérdidas, no revisar manos',
    },
    explanation: 'El curso termina con una sola rutina. Planea un presupuesto que puedas permitirte perder con una hora de parada y un stop-loss, repasa la lista de control en cada decisión, para al llegar a tus límites o a la primera señal de tilt, y revisa unas cuantas manos por sus decisiones. Ningún plan garantiza una sesión ganadora, pero este te permite seguir aprendiendo de forma segura.',
  },
});
