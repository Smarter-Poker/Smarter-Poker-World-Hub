/**
 * POKER ACADEMY IN SPANISH: PHASE 3 BEGINNER PRACTICE
 * ===========================================================================
 * Spanish text for the Phase 3 step-by-step practice sequences in
 * src/components/training/academy/AcademyBeginnerPractice.jsx, keyed by lesson
 * topic. Each round mirrors the English prompt, options, hint and feedback in
 * the same order, so the English answer index and cards still apply.
 * Parity is pinned by __tests__/academy-es-phase3.test.mjs.
 * ===========================================================================
 */

export const PRACTICE_ES_PHASE_3 = Object.freeze({
  'read-a-starting-hand-chart': {
    title: 'Lee La Tabla De Manos Iniciales',
    rounds: [
      {
        prompt: 'En una tabla de manos iniciales de 13 por 13, ¿dónde están los pares de mano?',
        options: ['Encima de la diagonal', 'En la diagonal, de AA a 22', 'Debajo de la diagonal'],
        hint: 'En una pareja, la fila y la columna muestran el mismo número o la misma letra.',
        feedback: 'Los 13 pares de mano bajan por la diagonal, de AA arriba a la izquierda a 22 abajo a la derecha.',
      },
      {
        prompt: 'La fila A se cruza con la columna K encima de la diagonal. ¿Qué mano está en esa casilla?',
        options: ['AKo', 'AA', 'AKs'],
        hint: 'Encima de la diagonal están las manos del mismo palo (suited).',
        feedback: 'La fila A y la columna K indican AKs, as y rey del mismo palo. Debajo de la diagonal, la fila K y la columna A indican AKo, de palos distintos.',
      },
      {
        prompt: '¿De cuántas maneras puedes recibir una mano suited concreta, como AKs?',
        options: ['4', '6', '12', '16'],
        hint: 'Ambas cartas deben compartir el palo, y hay cuatro palos.',
        feedback: 'Una combinación por palo: picas, corazones, diamantes y tréboles. Son 4.',
      },
      {
        prompt: '¿De cuántas maneras puedes recibir una mano offsuit concreta, como AKo?',
        options: ['4', '6', '12', '16'],
        hint: 'Hay 4 ases y 4 reyes, que se combinan de 16 maneras. Resta las manos del mismo palo.',
        feedback: '16 combinaciones de as-rey menos las 4 suited dejan 12 combinaciones offsuit.',
      },
      {
        prompt: '¿De cuántas maneras puedes recibir un par de mano concreto, como AA?',
        options: ['4', '6', '12'],
        hint: 'Cuenta los distintos pares de palos que puedes elegir entre cuatro ases.',
        feedback: 'Cuatro ases se pueden emparejar de 6 maneras, así que cada par de mano tiene 6 combinaciones.',
      },
      {
        prompt: 'Tienes el as de picas. ¿Cuántas combinaciones de AA puede tener todavía un rival?',
        options: ['6', '1', '3'],
        hint: 'Solo quedan tres ases para los demás. Cuenta las maneras de elegir dos de ellos.',
        feedback: 'Con un as en tu mano quedan tres ases, y se pueden emparejar solo de 3 maneras.',
      },
    ],
  },
  'compare-starting-hands': {
    title: 'Clasifica Las Manos Por Niveles',
    rounds: [
      {
        prompt: '¿Cuál de estas manos iniciales ya es un par hecho?',
        options: ['As-rey de corazones', 'Siete de corazones y siete de tréboles', 'Dama-jota de palos distintos'],
        hint: 'Un par necesita dos cartas del mismo valor. Compartir el palo no es un par.',
        feedback: 'Los dos sietes ya son un par antes de que aparezca cualquier carta compartida.',
      },
      {
        prompt: '¿A qué nivel pertenece AKo?',
        options: ['Nivel 1', 'Nivel 2', 'Nivel 3', 'Nivel 5'],
        hint: 'El Nivel 1 es AA, KK, QQ, JJ y las dos versiones de as-rey.',
        feedback: 'AKo está en el Nivel 1 con AA, KK, QQ, JJ y AKs. Según esta tabla, abre con ella si todos se retiran antes de tu turno.',
      },
      {
        prompt: '¿A qué nivel pertenece KJo?',
        options: ['Nivel 1', 'Nivel 2', 'Nivel 3', 'Nivel 5'],
        hint: 'KQo es Nivel 2. Los reyes offsuit un paso más débiles vienen después.',
        feedback: 'KJo es una mano de Nivel 3: una buena apertura desde asientos medios y tardíos, no desde el primer asiento.',
      },
      {
        prompt: '¿Cuál de estas manos es Nivel 5, una retirada desde casi cualquier asiento?',
        options: ['T9s', '55', 'K5o'],
        hint: 'El Nivel 5 reúne las manos offsuit desconectadas que rara vez forman un par fuerte.',
        feedback: 'K5o es desconectada y offsuit, una retirada de Nivel 5. T9s es Nivel 3 y 55 es Nivel 4.',
      },
      {
        prompt: '¿Con qué frecuencia recibes AKo en comparación con AKs?',
        options: ['El doble de veces', 'El triple de veces', 'Las mismas veces'],
        hint: 'Compara 12 combinaciones offsuit con 4 suited.',
        feedback: '12 combinaciones contra 4: recibes AKo el triple de veces que AKs.',
      },
    ],
  },
  'open-early-position': {
    title: 'Abre Desde El Primer Asiento',
    rounds: [
      {
        prompt: 'En una mesa de seis jugadores estás under the gun. ¿Cuántos jugadores hablan todavía después de ti antes del flop?',
        options: ['Dos', 'Tres', 'Cinco'],
        hint: 'Under the gun es el primer asiento en hablar. Cuenta a todos los demás de la mesa.',
        feedback: 'Cinco jugadores hablan todavía detrás de ti, así que alguien puede tener una mano fuerte.',
      },
      {
        prompt: 'Mesa de seis jugadores, estás under the gun con rey-jota de palos distintos. ¿Subes o te retiras?',
        options: ['Subo', 'Me retiro'],
        hint: 'Las únicas manos offsuit de la lista de under the gun son AKo, AQo, AJo y KQo.',
        feedback: 'KJo no está en la lista de under the gun. Tírala y espera un asiento posterior.',
      },
      {
        prompt: 'Mesa de seis jugadores, estás under the gun con dos seises. ¿Subes o te retiras?',
        options: ['Subo', 'Me retiro'],
        hint: 'La lista de under the gun incluye todos los pares de 55 en adelante.',
        feedback: 'Los pares de 55 y más altos están en la lista, así que dos seises es una subida.',
      },
      {
        prompt: '¿Cuál de estas manos está en la lista de apertura de under the gun en una mesa de seis jugadores?',
        options: ['ATo', 'A5s', 'KTo'],
        hint: 'Los ases suited entran. Busca la mano cuyas cartas comparten palo.',
        feedback: 'Los ases suited de A9s a A2s están en la lista. ATo y KTo no.',
      },
      {
        prompt: 'En una mesa de nueve jugadores la lista temprana se ajusta más. ¿Qué mano sale?',
        options: ['66', 'AKo', 'QQ'],
        hint: 'Con ocho jugadores detrás de ti, los pares más pequeños son los primeros en salir.',
        feedback: 'En mesas de nueve jugadores salen 66 y 55. AKo y QQ siguen dentro desde cualquier asiento.',
      },
    ],
  },
  'open-late-position': {
    title: 'Abre Desde El Cutoff Y El Botón',
    rounds: [
      {
        prompt: 'Todos se retiran hasta ti en el botón. Tienes as-cuatro de palos distintos. ¿Subes o te retiras?',
        options: ['Subo', 'Me retiro'],
        hint: 'La lista del botón incluye todos los ases offsuit.',
        feedback: 'En el botón, todo as offsuit es una subida cuando todos se retiran hasta ti.',
      },
      {
        prompt: 'Ahora todos se retiran hasta ti en el cutoff con el mismo as-cuatro offsuit. ¿Subes o te retiras?',
        options: ['Subo', 'Me retiro'],
        hint: 'En el cutoff, los ases offsuit van solo de AKo a A9o.',
        feedback: 'A4o está por debajo de A9o, así que se tira en el cutoff aunque sea una subida en el botón.',
      },
      {
        prompt: '¿Qué mano es una subida en el botón pero una retirada en el cutoff cuando todos se retiran hasta ti?',
        options: ['77', 'K3s', 'AQo'],
        hint: 'El cutoff juega reyes suited hasta K5s. El botón juega todos los reyes suited.',
        feedback: 'K3s está por debajo de K5s, así que el cutoff la tira y el botón sube con ella. 77 y AQo son subidas desde ambos asientos.',
      },
      {
        prompt: 'Desde el botón subes a 2.5 ciegas grandes para ganar un bote de 1.5 ciegas grandes. Si solo cuentas lo que ganas cuando ambas ciegas se retiran y pierdes toda tu apuesta en los demás casos, ¿con qué frecuencia deben retirarse las dos para quedar en equilibrio?',
        options: ['37.5%', '50%', '62.5%'],
        hint: 'Divide lo que arriesgas entre lo que arriesgas más lo que puedes ganar.',
        feedback: '2.5 dividido entre (2.5 + 1.5) es 62.5%. Cuando una ciega iguala, sigues hablando último después del flop.',
      },
      {
        prompt: 'Aproximadamente, ¿qué parte de las manos sube el botón cuando todos se retiran hasta él?',
        options: ['Cerca del 15%', 'Cerca del 28%', 'Cerca del 44%'],
        hint: 'Solo quedan por hablar las dos ciegas, así que el botón juega la lista más amplia.',
        feedback: 'En la tabla de esta lección, el botón abre cerca del 44% de las manos. El cutoff sube cerca del 28% y under the gun cerca del 15%.',
      },
    ],
  },
  'opening-size': {
    title: 'Elige El Tamaño De Apertura',
    rounds: [
      {
        prompt: 'Online con ciegas de 1 y 2 fichas, usas la apertura estándar de 2.5 ciegas grandes. ¿A cuántas fichas subes?',
        options: ['4 fichas', '5 fichas', '6 fichas'],
        hint: 'Multiplica 2.5 por la ciega grande de 2.',
        feedback: 'Con una ciega grande de 2 fichas, abrir a 2.5 ciegas grandes significa subir a 5 fichas.',
      },
      {
        prompt: 'En una partida en vivo de 1/3 todos se retiran hasta ti y abres a 3 ciegas grandes. ¿A cuánto subes?',
        options: ['9 fichas', '6 fichas', '12 fichas'],
        hint: 'La ciega grande es de 3 fichas. Multiplica por 3.',
        feedback: 'Tres ciegas grandes de 3 fichas suman 9. Di «subo a nueve».',
      },
      {
        prompt: 'Partida en vivo de 1/3, dos jugadores entraron de limp y tú hablarás después de ellos. Partes de una apertura de 3 ciegas grandes. ¿A cuánto subes?',
        options: ['9 fichas', '12 fichas', '15 fichas'],
        hint: 'Añade 1 ciega grande por cada limper a tu tamaño base.',
        feedback: '3 ciegas grandes más 2 por los limpers son 5 ciegas grandes, es decir, 15 fichas en 1/3.',
      },
      {
        prompt: 'Con ciegas de 1 y 2 fichas, un jugador sube a 10. ¿Cuántas ciegas grandes son?',
        options: ['Dos y media', 'Cinco', 'Diez'],
        hint: 'Divide la subida total entre la ciega grande.',
        feedback: '10 fichas divididas entre una ciega grande de 2 fichas son 5 ciegas grandes.',
      },
      {
        prompt: 'Todos se retiran hasta ti y tienes dos ases. ¿Qué tan grande debería ser tu subida?',
        options: ['Más grande de lo normal, para proteger los ases', 'Del mismo tamaño que usas con todas las manos', 'Solo igualar la ciega grande'],
        hint: 'Un tamaño que cambia según tus cartas le dice a la mesa lo que tienes.',
        feedback: 'Desde el mismo asiento, usa el mismo tamaño de apertura para que el importe no delate la fuerza de tu mano.',
      },
      {
        prompt: 'Todos se retiran hasta ti en la ciega pequeña y decides jugar. ¿Qué tamaño usa la lección?',
        options: ['Completar por media ciega grande', '2 ciegas grandes', '3 ciegas grandes'],
        hint: 'La ciega grande hablará después de ti en todas las calles siguientes, así que encarece el call.',
        feedback: 'Sube a 3 ciegas grandes o retírate. Si completas, la ciega grande puede pasar gratis o subir. Tú hablas primero después del flop.',
      },
    ],
  },
  'face-an-opening-raise': {
    title: 'Enfrenta Una Subida Antes Del Flop',
    rounds: [
      {
        prompt: 'Under the gun sube a 2.5 ciegas grandes. El bote tiene ahora 4 ciegas grandes y estás en el cutoff. ¿Qué parte del bote final es tu call?',
        options: ['27.3%', '38.5%', '62.5%'],
        hint: 'Divide tu call de 2.5 entre el bote después de tu call: 4 más 2.5.',
        feedback: '2.5 dividido entre 6.5 es 38.5%. Esa es la equidad necesaria si los demás se retiran y no hay más apuestas ni comisión.',
      },
      {
        prompt: 'Under the gun sube y tienes as-diez de palos distintos en el cutoff. ¿Qué hace la lección?',
        options: ['Igualar', 'Retirarse', 'Resubir'],
        hint: 'Quien sube temprano a menudo tiene AK, AQ o AJ, que le ganan a tu as.',
        feedback: 'Retírate. Abrirías con ATo si todos se retiraran hasta ti en el cutoff, pero igualar una subida temprana exige una mano más fuerte.',
      },
      {
        prompt: '¿Por qué necesitas una mano más fuerte para igualar una subida que para subir primero?',
        options: ['Igualar cuesta más fichas que subir', 'El repartidor les da mejores cartas a quienes suben', 'Un call no puede ganar el bote antes del flop, y quien subió ya mostró fuerza'],
        hint: 'Piensa en lo que una subida puede ganar de inmediato y en lo que te dijo la subida.',
        feedback: 'Quien iguala no puede hacer que todos se retiren, y quien subió tiene un rango más fuerte que cartas al azar.',
      },
      {
        prompt: 'Tienes rey-jota y enfrentas una subida. ¿Qué mano de quien subió le gana a tu rey con un mejor kicker?',
        options: ['Dama-diez', 'As-rey', 'Nueve-ocho'],
        hint: 'Busca la mano que comparte tu rey y tiene una segunda carta más alta.',
        feedback: 'As-rey comparte tu rey y su as supera a tu jota como kicker.',
      },
      {
        prompt: '¿Qué subida debería hacerte ajustar más tu rango?',
        options: ['Una subida desde under the gun', 'Una subida desde el botón'],
        hint: 'Pregúntate quién subió antes de mirar tus cartas.',
        feedback: 'En este ejemplo se abre cerca del 15% de las manos desde under the gun. El rango de apertura del botón es mucho más amplio.',
      },
    ],
  },
  'defend-the-big-blind': {
    title: 'Defiende Tu Ciega Grande',
    rounds: [
      {
        prompt: 'Pusiste 2 fichas en la ciega grande y enfrentas una subida a 6. ¿Cuántas fichas más añades para igualar?',
        options: ['4 fichas', '6 fichas', '8 fichas'],
        hint: 'La ciega que pusiste ya cuenta para los 6.',
        feedback: 'Ya tienes 2 dentro, así que 4 más igualan la subida a 6.',
      },
      {
        prompt: 'En la ciega grande enfrentas una subida a 2.5 ciegas grandes y el bote tiene 4 ciegas grandes. Igualas 1.5 más. ¿Con qué frecuencia debes ganar para quedar en equilibrio?',
        options: ['38.5%', '27.3%', '33.3%'],
        hint: 'Divide 1.5 entre el bote después de tu call: 4 más 1.5.',
        feedback: '1.5 dividido entre 5.5 es 27.3% si no hay más apuestas ni comisión. La ciega que ya pusiste reduce el precio.',
      },
      {
        prompt: 'Ahora la subida es a 3 ciegas grandes, así que el bote tiene 4.5 e igualas 2 más. ¿Cuál es tu precio?',
        options: ['25%', '44.4%', '30.8%'],
        hint: 'Recuerda sumar tu propio call: 2 dividido entre (4.5 + 2).',
        feedback: '2 dividido entre 6.5 es 30.8%. Dividir solo entre 4.5 olvida tu propio call.',
      },
      {
        prompt: 'El botón sube a 2.5 ciegas grandes y la ciega pequeña se retira. Tienes ocho-siete de picas en la ciega grande. ¿Te retiras o igualas?',
        options: ['Me retiro', 'Igualo'],
        hint: 'Contra una subida amplia del botón, vale la pena defender con manos suited conectadas.',
        feedback: 'Iguala. 87s puede formar escaleras y colores, y el precio es bajo contra el rango amplio del botón.',
      },
      {
        prompt: 'Misma subida del botón, pero tienes jota-cuatro de palos distintos. ¿Te retiras o igualas?',
        options: ['Me retiro', 'Igualo'],
        hint: 'Un descuento no es una razón para jugar cartas offsuit desconectadas desde la peor posición.',
        feedback: 'Retírate. J4o rara vez forma una mano fuerte, y jugarías cada calle siguiente hablando primero.',
      },
    ],
  },
  'count-helpful-cards': {
    title: 'Cuenta Tus Outs',
    rounds: [
      {
        prompt: 'Tienes nueve-ocho de corazones y el flop es K♥ 5♥ 2♣. ¿Cuántas cartas forman tu color?',
        options: ['9', '13', '11'],
        hint: 'Hay 13 corazones. Resta los corazones que puedes ver.',
        feedback: '13 corazones menos los 4 que ves dejan 9 outs.',
      },
      {
        prompt: 'Tienes ocho-siete y el flop es 9 6 2 de tres palos distintos. ¿Cuántas cartas completan tu escalera en el turn?',
        options: ['4', '8', '6'],
        hint: 'Un cinco por abajo o un diez por arriba terminan la escalera.',
        feedback: 'Cuatro cincos y cuatro dieces: 8 outs para un proyecto de escalera abierta.',
      },
      {
        prompt: 'Tienes jota-diez y el flop es K 9 4. ¿Cuántas cartas completan tu escalera?',
        options: ['8', '2', '4'],
        hint: 'Solo un valor llena el hueco entre tus cartas y el tablero.',
        feedback: 'Solo una dama forma K Q J T 9. Cuatro damas significan 4 outs para este gutshot.',
      },
      {
        prompt: 'Tienes dos sietes y el flop es K J 4. ¿Cuántas cartas te dan un trío?',
        options: ['2', '4', '3'],
        hint: 'Dos sietes están en tu mano. ¿Cuántos quedan en la baraja?',
        feedback: 'Solo quedan 2 sietes sin ver, así que tienes 2 outs para formar un set.',
      },
      {
        prompt: 'Tienes ocho-siete de picas y el flop es 9♠ 6♠ 2♦. ¿Cuántas cartas distintas te dan escalera o color?',
        options: ['17', '15', '9'],
        hint: 'El cinco de picas y el diez de picas terminan ambos proyectos. Cuéntalos una sola vez.',
        feedback: '9 picas más los 6 cincos y dieces que no son picas suman 15 outs, no 17.',
      },
    ],
  },
  'estimate-a-draw': {
    title: 'Usa La Regla Del 2 Y Del 4',
    rounds: [
      {
        prompt: 'En el flop tienes un proyecto de color con 9 outs y estás all-in, así que ves ambas cartas. ¿Qué estima la regla del 4?',
        options: ['18%', '36%', '27%'],
        hint: 'Con dos cartas por salir, multiplica tus outs por 4.',
        feedback: 'Multiplicar 9 por 4 da una estimación del 36%. Al calcular la probabilidad de completar el color en el turn o en el river, obtenemos aproximadamente el 35%.',
      },
      {
        prompt: 'En el turn tienes un proyecto de escalera abierta con 8 outs. ¿Qué estima la regla del 2 para el river?',
        options: ['16%', '32%', '8%'],
        hint: 'Con una carta por salir, multiplica tus outs por 2.',
        feedback: '8 por 2 da una estimación del 16%. La probabilidad es de 8 entre 46, aproximadamente el 17.4%.',
      },
      {
        prompt: 'En el turn tienes un gutshot con 4 outs. ¿Qué estima la regla del 2?',
        options: ['4%', '16%', '8%'],
        hint: 'Una carta por salir: outs por 2.',
        feedback: '4 por 2 da una estimación del 8%. La probabilidad es de 4 entre 46, aproximadamente el 8.7%.',
      },
      {
        prompt: 'La regla del 2 dice cerca del 18% para 9 outs en el turn. ¿A qué porcentaje equivale 9 de 46, redondeado a un decimal?',
        options: ['17.0%', '19.6%', '35.0%'],
        hint: 'Divide 9 entre 46.',
        feedback: '9 dividido entre 46 da aproximadamente un 19.6%. La regla del 2 se queda un poco corta en el turn.',
      },
      {
        prompt: 'Enfrentas una apuesta en el flop y esperas otra apuesta grande en el turn si no ligas. ¿Qué estimación corresponde a tu call?',
        options: ['La regla del 2, solo para la siguiente carta', 'La regla del 4, para ambas cartas'],
        hint: 'Solo estás pagando para ver una carta antes de la siguiente apuesta.',
        feedback: 'Usa outs por 2. La regla del 4 es para cuando tienes asegurado ver ambas cartas.',
      },
      {
        prompt: 'Estás all-in en el flop con un proyecto combinado de 15 outs. La regla del 4 estima un 60%. ¿Cuál es la probabilidad de ligar en el turn o en el river, redondeada a un decimal?',
        options: ['60.0%', '54.1%', '45.0%'],
        hint: 'La regla del 4 puede sobreestimar el resultado. Calcula la probabilidad de fallar en ambas cartas y réstala del total.',
        feedback: 'La probabilidad redondeada es del 54.1%. Con más de 9 outs, la regla del 4 sobreestima cada vez más la probabilidad de completar el proyecto.',
      },
    ],
  },
  'price-of-a-call': {
    title: 'Calcula El Precio De Un Call',
    rounds: [
      {
        prompt: 'El bote es de 100 fichas y tu rival apuesta 50, medio bote. ¿Con qué frecuencia debe ganar tu call para quedar en equilibrio?',
        options: ['33.3%', '25%', '50%'],
        hint: 'Tu call de 50 entra en un bote final de 100 + 50 + 50.',
        feedback: '50 dividido entre 200 es 25%. Dividir entre 150 olvida tu propio call.',
      },
      {
        prompt: 'El bote es de 60 fichas y tu rival apuesta 20, un tercio del bote. ¿Cuál es tu precio?',
        options: ['20%', '25%', '33.3%'],
        hint: 'Tu call de 20 entra en un bote final de 60 + 20 + 20.',
        feedback: '20 dividido entre 100 es 20%.',
      },
      {
        prompt: 'El bote es de 90 fichas y tu rival apuesta 60, dos tercios del bote. ¿Cuál es tu precio?',
        options: ['40%', '33.3%', '28.6%'],
        hint: 'Tu call de 60 entra en un bote final de 90 + 60 + 60.',
        feedback: '60 dividido entre 210 es 28.6%.',
      },
      {
        prompt: 'El bote es de 40 fichas y tu rival apuesta 40, una apuesta del tamaño del bote. ¿Cuál es tu precio?',
        options: ['50%', '33.3%', '25%'],
        hint: 'Tu call de 40 entra en un bote final de 40 + 40 + 40.',
        feedback: '40 dividido entre 120 es 33.3%, una vez de cada tres.',
      },
      {
        prompt: 'Después de una apuesta en el river el bote tiene 45 fichas e igualar cuesta 15. ¿Con qué frecuencia debes ganar?',
        options: ['33.3%', '20%', '25%'],
        hint: 'Los 45 ya incluyen la apuesta. Suma solo tu call.',
        feedback: '15 dividido entre 60 es 25%, una vez de cada cuatro.',
      },
      {
        prompt: 'En el turn el bote es de 100 y tu rival apuesta 100. Tu proyecto de color liga en el river el 19.6% de las veces. Si solo ganas al completar el color y no habrá más apuestas, ¿igualas o te retiras?',
        options: ['Igualo', 'Me retiro'],
        hint: 'Compara el precio de una apuesta del tamaño del bote con tu probabilidad de ligar.',
        feedback: 'Retírate. Una apuesta del tamaño del bote necesita 33.3%, más que tu 19.6% de probabilidad.',
      },
    ],
  },
});
