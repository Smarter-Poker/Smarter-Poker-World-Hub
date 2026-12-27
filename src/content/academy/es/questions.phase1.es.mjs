/**
 * POKER ACADEMY, SPANISH: PHASE 1 GRADED QUESTIONS
 * ===========================================================================
 * Spanish text for every graded question whose review lesson is in Phase 1:
 * the 6 placement questions, the course quizzes course-1-1 to course-1-4, the
 * phase-1 exam, and the capstone questions whose reviewTopic is a Phase 1
 * topic. Keyed by question id.
 *
 * Only display strings live here (prompt, option labels by option id,
 * explanation, and the visual caption when the English visual has one).
 * Which option is correct is decided by questionBank.server.js alone and is
 * never encoded in this file. Card codes (Ah, Kd, ...), card symbols and every
 * number match the resolved English text in ALL_ACADEMY_QUESTIONS.
 * __tests__/academy-es-phase1.test.mjs pins coverage and parity.
 * ===========================================================================
 */

export const QUESTIONS_ES_PHASE_1 = Object.freeze({
  // ─── Evaluación de nivel (6 preguntas) ─────────────────────────────────────
  'pl-1': {
    prompt: 'En el showdown, tienes Ah Kd y tu rival tiene As Js con una mesa de Ac 8d 8s 4c 2h. ¿Quién gana el bote?',
    options: {
      a: 'Bote repartido: los dos jugadores tienen el mismo doble par de la mesa',
      b: 'Ganas tú: los dos tienen ases y ochos, y tu kicker rey le gana a la jota',
      c: 'Gana el rival: las picas valen más que corazones y diamantes en Texas Hold’em',
      d: 'Bote repartido: el 4c de la mesa juega como quinta carta compartida',
    },
    explanation: 'En Hold’em siempre formas la mejor mano de 5 cartas. Cada jugador combina su as con Ac y usa 8d y 8s, así que decide la quinta carta (el kicker): tu Kd le gana a Js. Los palos nunca rompen empates, y el 4c es más bajo que los dos kickers.',
    caption: 'Los dos jugadores forman doble par (ases y ochos): compara la 5.ª carta',
  },
  'pl-2': {
    prompt: 'En una mano 6-max, el botón del repartidor (BTN) está en el asiento 4, la ciega pequeña en el asiento 5 y la ciega grande en el asiento 6. ¿Quién actúa primero en el flop (si todos vieron el flop)?',
    options: {
      a: 'Under the gun (asiento 1), igual que en el preflop',
      b: 'La ciega grande (asiento 6), porque puso la apuesta obligatoria mayor',
      c: 'El botón del repartidor (asiento 4), porque controla la acción',
      d: 'La ciega pequeña (asiento 5): primer jugador activo a la izquierda del botón',
    },
    explanation: 'El preflop empieza a la izquierda de la ciega grande (UTG), pero desde el flop en adelante (flop, turn, river) la acción empieza con el primer jugador activo a la izquierda del botón del repartidor, comenzando por la ciega pequeña. Por eso el botón actúa al final y ve primero lo que hacen todos los demás.',
    caption: 'Orden de acción 6-max después del flop: asiento 4 = BTN, asiento 5 = SB, asiento 6 = BB',
  },
  'pl-3': {
    prompt: 'En una partida en vivo de 1/3, un jugador apuesta 15 fichas. Sin decir nada, lanzas una sola ficha de 100 al otro lado de la línea. Según las reglas estándar de las salas, ¿cuál es tu acción obligatoria?',
    options: {
      a: 'Igualas 15 al poner una sola ficha de mayor valor sin anunciar una subida',
      b: 'Una subida a 100 porque empujaste 100 en fichas',
      c: 'Una subida mínima a 30 y el repartidor te da 70 de cambio',
      d: 'Una apuesta inválida que puedes retirar y repetir',
    },
    explanation: 'La regla de una sola ficha (ficha grande) dice que lanzar una sola ficha mayor que la apuesta sin anunciar antes "subo" cuenta como igualar. Di "subo" antes de tocar las fichas siempre que quieras subir.',
    caption: 'Frente a una apuesta de 15 fichas, empujas en silencio una ficha de 100',
  },
  'pl-4': {
    prompt: 'Todos se retiran hasta ti en el botón con Kh Qh y 100BB de profundidad. ¿Cuál es la jugada estándar más fuerte?',
    options: {
      a: 'Entrar limpeando por 1BB para ver un flop barato y disimular tu mano',
      b: 'Retirarte porque KQ queda dominada fácilmente por manos con as',
      c: 'Abrir subiendo (RFI) a unas 2.5BB-3BB para ganar las ciegas o aumentar el bote en posición',
      d: 'Ir all-in por 100BB para negar equity de inmediato',
    },
    explanation: 'Si solo igualas, pierdes la oportunidad de llevarte las ciegas de inmediato y la ciega grande puede pasar para ver el flop. Con Kh Qh en el botón conviene abrir con una subida (RFI). Desde el flop actúas en último lugar.',
    caption: 'Todos se retiran hasta ti en el botón: 100BB efectivas',
  },
  'pl-5': {
    prompt: 'En el turn tienes As 9s con Ks 7s 2d 4c (proyecto de color con 9 outs limpios). El bote es de 60 fichas y tu rival apuesta 30 fichas (medio bote). Con las probabilidades del bote (se necesita 25%) frente a la regla del 2 (18% aproximado / 19.6% redondeado), ¿las probabilidades directas del bote justifican por sí solas igualar?',
    options: {
      a: 'Sí: necesitas 25% de equity y un proyecto de 9 outs en el turn tiene 36%',
      b: 'Sí: igualar medio bote solo exige 15% de equity para no perder',
      c: 'No: necesitas 25% de equity, y 9 outs con 1 carta por salir es solo cerca de 18% (19.6% redondeado)',
      d: 'No: un proyecto de color solo tiene 4 outs limpios en el turn',
    },
    explanation: 'Frente a una apuesta de medio bote (30 en 60), arriesgas 30 para ganar un bote final de 120, lo que exige 25% de equity. Con una sola carta por salir (el river), usa la regla del 2 (no la regla del 4): 9 x 2 = 18% (19.6% redondeado). Las probabilidades directas no alcanzan, así que necesitarías probabilidades implícitas u outs vivos de sobrecartas para igualar.',
    caption: 'Apuesta de medio bote en el turn: igualas 30 para ganar 90 (bote total de 120)',
  },
  'pl-6': {
    prompt: 'Abriste desde el cutoff con Ac Jd y solo igualó la ciega grande. El flop es Kc 7d 2s (seco, arcoíris) y la BB pasa. ¿Cuál es la estrategia estándar de apuesta de continuación (C-bet) en esta textura?',
    options: {
      a: 'Apostar pequeño (25%-33% del bote) con alta frecuencia porque tu rango domina las mesas secas con K alta',
      b: 'Apostar 150% del bote de inmediato para sacar cada par de reyes',
      c: 'Hacer C-bet solo con al menos par mayor y pasar en cada flop que fallaste',
      d: 'Ir all-in para que la ciega grande no pueda buscar una escalera',
    },
    explanation: 'Las mesas secas de carta alta como K-7-2 arcoíris favorecen mucho a quien subió preflop (más AK, KQ, AA, KK). Una C-bet pequeña de 25%-33% del bote gana a menudo cuando la ciega grande falló y arriesga poco cuando no.',
    caption: 'Flop seco arcoíris con K alta: subiste preflop, actúas al final y la ciega grande pasa',
  },

  // ─── Curso 1.1 ─────────────────────────────────────────────────────────────
  'c11-q1': {
    prompt: 'Mira tus dos cartas privadas. ¿Cómo se llama la carta a la izquierda de la jota?',
    options: {
      a: 'Jota de tréboles',
      b: 'Diez de diamantes',
      c: 'Jota de diamantes',
      d: 'Diez de tréboles',
    },
    explanation: 'Lee juntos el valor y el palo. 10 (también escrito T) es diez, y ♣ es trébol.',
    caption: 'Lee tus dos cartas privadas.',
  },
  'c11-q2': {
    prompt: 'Tienes 7♦ J♣. Mira las cinco cartas comunitarias. ¿Qué cartas forman tu mano?',
    options: {
      a: 'Las siete cartas',
      b: 'Las mejores cinco de las siete',
      c: 'Solo tus dos cartas privadas',
      d: 'Solo las cinco cartas comunitarias',
    },
    explanation: 'Eliges entre siete cartas: tus dos cartas privadas y las cinco cartas comunitarias. Tu mano se forma con las cinco mejores.',
    caption: 'Forma tus mejores cinco cartas.',
  },
  'c11-q3': {
    prompt: '¿Cuáles son las dos formas de ganar un bote en Texas Hold’em?',
    options: {
      a: 'Mostrar un par o hacer que el repartidor se retire',
      b: 'Tener la carta más alta o ganar en el showdown',
      c: 'Igualar la mesa o apostar más fichas',
      d: 'Ganar en el showdown o hacer que todos se retiren',
    },
    explanation: 'Cada bote se gana en el showdown con la mejor mano de 5 cartas, o sin disputa cuando todos los rivales se retiran ante tu apuesta o subida. Toda mano termina de una de estas dos formas.',
  },
  'c11-q4': {
    prompt: 'Todos se retiran ante tu apuesta en el river cuando tienes 7c 6c (carta alta) con una mesa de Ks Td 4h 2s 9c. ¿Tienes que mostrar tus cartas para reclamar el bote?',
    options: {
      a: 'Sí, la apuesta del river debe verificarse',
      b: 'No, todos los rivales se retiraron',
      c: 'Solo si otro jugador muestra primero',
      d: 'Solo si el bote es muy grande',
    },
    explanation: 'Ganar sin disputa porque los demás se retiran significa que no hay showdown. Simplemente deslizas tus cartas boca abajo hacia el repartidor y te llevas el bote sin regalar información.',
    caption: 'Todos los rivales se retiraron ante tu apuesta en el river',
  },
  'c13-q1': {
    prompt: 'En un torneo moderno con ante de ciega grande (BBA) y ciegas de 200/400 (ante de 400), ¿quién pone el ante en cada mano?',
    options: {
      a: 'La ciega grande pone un ante de 400 fichas',
      b: 'Cada jugador pone un ante de 400 fichas',
      c: 'El botón pone el ante de 400 fichas de la mesa',
      d: 'Las dos ciegas ponen cada una un ante de 200 fichas',
    },
    explanation: 'Con el ante de ciega grande (hoy estándar en la mayoría de los torneos), la ciega grande pone un ante por toda la mesa en cada mano para agilizar el reparto. El ante no cuenta para el precio de igualar una subida.',
    caption: 'Nivel de torneo: 200 SB / 400 BB / 400 de ante de ciega grande',
  },
  'c13-q2': {
    prompt: 'En una mesa completa donde ningún jugador se mueve ni se va, ¿hacia dónde se mueve el botón después de una mano?',
    options: {
      a: 'Hacia quien ganó el bote anterior',
      b: 'Un asiento en sentido antihorario (hacia la derecha)',
      c: 'Un asiento en sentido horario (hacia la izquierda)',
      d: 'Se queda en el asiento 1 en todas las manos',
    },
    explanation: 'El botón del repartidor avanza exactamente un asiento en sentido horario después de cada mano, para que cada jugador pague la ciega pequeña y la ciega grande de forma justa y tenga los mismos turnos actuando al final en el botón.',
    caption: 'Sigue la rotación del botón del repartidor entre manos',
  },
  'c13-q3': {
    prompt: '¿En qué orden exacto y cuántas cartas comunitarias se reparten en las cuatro calles de Texas Hold’em?',
    options: {
      a: 'Una en el preflop, luego dos, una y una',
      b: 'Ninguna en el preflop, luego dos, dos y una',
      c: 'Ninguna en el preflop, luego tres, una y una',
      d: 'Dos en el preflop, luego una en cada calle posterior',
    },
    explanation: 'Cada jugador recibe 2 cartas privadas en el preflop. Luego el repartidor muestra 3 cartas comunitarias en el flop, 1 en el turn (cuarta calle) y 1 en el river (quinta calle): 5 cartas compartidas en la mesa en total.',
  },
  'c13-q4': {
    prompt: '¿Por qué el repartidor aparta una "carta quemada" boca abajo antes de repartir el flop, el turn y el river?',
    options: {
      a: 'Para protegerse de una carta de arriba marcada',
      b: 'Para reemplazar una carta comunitaria expuesta',
      c: 'Para cambiar las probabilidades de un proyecto de color',
      d: 'Para sortear el orden de apuestas de la siguiente calle',
    },
    explanation: 'Quemar la carta de arriba antes de cada calle de la mesa reduce el valor de reconocer una carta marcada en la parte superior de la baraja.',
  },
  'c13-q5': {
    prompt: 'Tienes fichas suficientes para una subida completa después de una apuesta de apertura de 25 fichas en el flop. ¿Qué acción de la lista no está disponible?',
    options: {
      a: 'Retirarte',
      b: 'Igualar (cubrir las 25 fichas)',
      c: 'Subir (al menos a 50 fichas)',
      d: 'Pasar',
    },
    explanation: 'Solo puedes pasar cuando no enfrentas ninguna apuesta (0 fichas para igualar). En cuanto un rival apuesta, tus opciones legales son retirarte, igualar o subir.',
    caption: 'Frente a una apuesta de 25 fichas en el flop',
  },
  'c13-q6': {
    prompt: '¿Cuál es la diferencia entre "apostar" y "subir"?',
    options: {
      a: 'Apostar cubre una apuesta y subir abre la acción',
      b: 'Apostar abre las apuestas y subir las aumenta',
      c: 'Apostar es solo después del flop y subir es solo preflop',
      d: 'Apostar fija una cantidad y subir duplica esa cantidad',
    },
    explanation: 'En el flop, el turn o el river, el primer jugador que pone fichas hace una apuesta; quien la aumenta hace una subida. En el preflop, la ciega grande funciona como la primera apuesta viva, así que el primer aumento voluntario es una subida.',
  },

  // ─── Curso 1.2 ─────────────────────────────────────────────────────────────
  'c12-q1': {
    prompt: '¿Cuál de estas cuatro manos vale MÁS en Texas Hold’em?',
    options: {
      a: 'Doble par (ases y reyes)',
      b: 'Un par (ases con kickers K-Q-J)',
      c: 'Trío (de doses)',
      d: 'Carta alta as-rey-reina-jota-9',
    },
    explanation: 'Un trío (incluso de doses) le gana a cualquier doble par (incluso ases y reyes). De abajo hacia arriba: carta alta, un par, doble par, trío.',
  },
  'c12-q2': {
    prompt: '¿Qué mano le gana a un color en Texas Hold’em?',
    options: {
      a: 'Un full house (incluso 2-2-2-3-3)',
      b: 'Un trío (tres ases)',
      c: 'Una escalera al as (Broadway)',
      d: 'Doble par con kicker de as',
    },
    explanation: 'Cualquier full house le gana a cualquier color, y cualquier color le gana a cualquier escalera. De abajo hacia arriba: escalera, color, full house, póker, escalera de color. La escalera real es la escalera de color más alta.',
  },
  'c12-q3': {
    prompt: 'En el showdown, el jugador A tiene 6h 6d y el jugador B tiene Ah Ks con una mesa de Ac Kh 6s Kc 6c. Compara las mejores cinco cartas de cada jugador. ¿Quién gana?',
    options: {
      a: 'Gana el jugador B con full de reyes con ases',
      b: 'Bote repartido con full de seises con reyes',
      c: 'Bote repartido con full de reyes con seises',
      d: 'Gana el jugador A con póker de seises',
    },
    explanation: 'Cuenta cada carta de la mesa. Con 6s y 6c en la mesa más 6h 6d en la mano, el jugador A tiene póker (cuatro seises con kicker de as), que le gana al full house del jugador B (full de reyes con ases).',
    caption: 'Compara las mejores cinco cartas de los dos jugadores.',
  },
  'c12-q4': {
    prompt: 'La mesa termina 9h 8h 7h 6h 5h (una escalera de color en la mesa). Tienes Ah 2c y tu rival tiene Th Td. ¿Quién gana?',
    options: {
      a: 'Ganas tú con un color de corazones al as',
      b: 'Gana el rival con una escalera de color al diez',
      c: 'Bote repartido con la escalera de color de la mesa',
      d: 'Ganas tú con una escalera de color al as',
    },
    explanation: 'En Texas Hold’em puedes usar 2, 1 o 0 de tus cartas propias. Tu rival usa Th para formar una escalera de color al diez (Th-9h-8h-7h-6h). Tu Ah solo forma un color al as (no conecta con 9-8-7-6), así que juegas la escalera de color al 9 de la mesa y pierdes contra la escalera al diez.',
    caption: 'La mesa tiene una escalera de color al 9: ¿alguno de los jugadores puede mejorarla?',
  },
  'c12-q5': {
    prompt: 'Tienes Kd Qd y tu rival tiene 4s 4c con una mesa de As Ks Qs Js Ts. ¿Cuál es el resultado en el showdown?',
    options: {
      a: 'Ganas tú con doble par, reyes y reinas',
      b: 'Gana el rival con un color de picas de seis cartas',
      c: 'Ganas tú con las dos cartas propias más altas',
      d: 'Bote repartido con la escalera real de la mesa',
    },
    explanation: 'En Hold’em puedes usar cero cartas propias ("jugar la mesa"). Ningún jugador puede superar As-Ks-Qs-Js-Ts, y los pares extra o las picas más bajas nunca agregan una sexta carta. Los dos jugadores tienen exactamente la misma escalera real y se reparten el bote.',
    caption: 'Escalera real en la mesa comunitaria',
  },
  'c12-q6': {
    prompt: 'Tienes Qh Jd y tu rival tiene Qs 9c con una mesa de Qd 8s 8h Ac Kd. ¿Quién gana el bote?',
    options: {
      a: 'Ganas tú con la jota de tu mano',
      b: 'Bote repartido con el kicker as de la mesa',
      c: 'Gana el rival con tres reinas',
      d: 'Bote repartido con reyes y ochos',
    },
    explanation: 'Los dos jugadores forman doble par (Q-Q-8-8) y deben elegir una quinta carta entre las restantes. El Ac de la mesa es más alto que Jd y 9c, así que las dos manos son idénticas (Q-Q-8-8-A) y se reparten el bote.',
    caption: 'Elige las mejores cinco cartas de cada jugador.',
  },
  'c12-q7': {
    prompt: 'Ligaste doble par en el flop con 5h 4h en 5c 4d 9s. El turn es 9d y el river es Kc. Tu rival muestra Ah 2c. ¿Qué pasó con tu doble par?',
    options: {
      a: 'Gana el rival con nueves y el kicker rey de la mesa',
      b: 'Bote repartido con doble par, nueves y reyes',
      c: 'Ganas tú con nueves y cincos contra un par de nueves',
      d: 'Gana el rival con un doble par más alto, ases y nueves',
    },
    explanation: 'Juegas 9-9-5-5-K. El par más alto de nueves reemplaza tu par de cuatros. Tu rival juega 9-9-A-K-5. El doble par le gana a un par aunque ese jugador tenga kicker de as.',
    caption: 'La mesa emparejó los nueves en el turn: revisa las mejores manos de 5 cartas',
  },
  'c12-q8': {
    prompt: 'Tienes 6h 5d y tu rival tiene Ac 2s con una mesa final de 6c 9h 9d Kc Ks. La mesa ahora muestra dos pares más altos que tus seises. ¿Quién gana?',
    options: {
      a: 'Gana el rival con kicker de as',
      b: 'Ganas tú con nueves y seises',
      c: 'Bote repartido con kicker de rey',
      d: 'Ganas tú con reyes y seises',
    },
    explanation: 'En el póker no existe el "tres pares". Los dos jugadores usan los dos mejores pares (K-K-9-9) más un kicker. Tu mejor kicker es un 6, ya sea 6c o 6h, que pierde contra el kicker as del rival (K-K-9-9-A).',
    caption: 'Mesa con dos pares (reyes y nueves) contra tu par de seises',
  },
  'c12-q9': {
    prompt: 'En un torneo de Hold’em, dos jugadores empatados se reparten un bote de 25 fichas. ¿Quién recibe la ficha indivisible?',
    options: {
      a: 'El jugador empatado más cercano al botón, en sentido antihorario',
      b: 'El primer jugador empatado a la izquierda del botón, en sentido horario',
      c: 'El jugador empatado con la carta propia individual más alta',
      d: 'El jugador empatado que hizo la última apuesta voluntaria',
    },
    explanation: 'Según la regla de la ficha sobrante, la ficha que sobra va al primer jugador empatado en sentido horario a la izquierda del botón del repartidor (el más cercano a la ciega pequeña). Nunca se asigna por palo ni se la queda la casa.',
    caption: 'Bote repartido de 25 fichas: 12 para cada uno y 1 ficha sobrante',
  },
  'c12-q10': {
    prompt: 'Tienes Ah 2d con una mesa de 3c 4s 5h Jd 9c, y tu rival tiene 6c 7s con la misma mesa. ¿Qué escalera gana, y pueden los ases "dar la vuelta" como Q-K-A-2-3?',
    options: {
      a: 'Ganas tú con escalera al as. El as puede dar la vuelta',
      b: 'Bote repartido con escalera al cinco. El as puede dar la vuelta',
      c: 'Gana el rival con escalera al seis. El as no puede dar la vuelta',
      d: 'Gana el rival con escalera al siete. El as no puede dar la vuelta',
    },
    explanation: 'Un as puede jugar alto (T-J-Q-K-A, Broadway) O bajo (A-2-3-4-5, la wheel, que cuenta como escalera al 5, la escalera más baja). Por eso 3-4-5-6-7 (al 7) le gana a A-2-3-4-5. Un as nunca une cartas altas y bajas: Q-K-A-2-3 no es escalera.',
    caption: 'Escalera wheel (A-2-3-4-5) contra escalera al 7 (3-4-5-6-7)',
  },

  // ─── Curso 1.3 ─────────────────────────────────────────────────────────────
  'c11-q5': {
    prompt: 'En una partida 1/2, tienes 160 fichas frente a ti. ¿A cuántas ciegas grandes (BB) equivale tu stack?',
    options: {
      a: '160 BB',
      b: '80 BB',
      c: '40 BB',
      d: '320 BB',
    },
    explanation: 'Divide tu stack total entre la ciega grande: 160 / 2 = 80 BB. Pensar en ciegas grandes mantiene tu estrategia coherente juegues 1/2, 2/5 o ciegas de torneo de 500/1,000.',
    caption: 'Ciegas: 1/2 | Tu stack: 160 fichas',
  },
  'c11-q6': {
    prompt: '¿Por qué los jugadores experimentados miden stacks, apuestas y botes en ciegas grandes (BB) en lugar de contar fichas sin más?',
    options: {
      a: 'Para comparar la profundidad de los stacks entre niveles distintos',
      b: 'Para convertir fichas de torneo en una cantidad de dinero',
      c: 'Para predecir el tamaño del próximo bote',
      d: 'Para medir el tamaño del stack sin conocer las ciegas',
    },
    explanation: '10,000 fichas es un stack grande con ciegas de 50/100 (100 BB), pero uno pequeño con ciegas de 500/1,000 (10 BB). Contar en ciegas grandes te dice de inmediato qué tan profundo o corto estás en realidad.',
  },
  'c11-q9': {
    prompt: 'Al mirar el stack de un rival antes de decidir si apuestas, ¿cuál es el hábito más rápido para estimar su stack con precisión?',
    options: {
      a: 'Contar las pilas por color y ubicar las fichas grandes',
      b: 'Multiplicar el número de pilas por el valor más bajo',
      c: 'Estimar por el número de fichas de la fila delantera',
      d: 'Usar la entrada original como stack actual',
    },
    explanation: 'La mayoría de los jugadores apila las fichas en columnas de 20 y deja visibles al frente las fichas de mayor valor. No toques las fichas de otro jugador; si no puedes ver un stack con claridad, pide que dejen las fichas a la vista. En torneos, por lo general solo puedes pedir un recuento exacto si te enfrentas a un all-in.',
  },
  'c11-q10': {
    prompt: '¿Por qué un jugador totalmente nuevo debería ensayar la mecánica de las manos y el ritmo de las apuestas en partidas de Club Arena con créditos de juego antes de arriesgar algo en una sala en vivo?',
    options: {
      a: 'Para aprender que todas las salas usan los mismos tamaños de apuesta',
      b: 'Para estimar la comisión de la casa según las manos jugadas',
      c: 'Para practicar el orden de turnos y los tamaños sin arriesgar dinero',
      d: 'Para memorizar la siguiente carta a partir de repartos repetidos',
    },
    explanation: 'Practicar con créditos de juego hace que el orden de las manos, el orden de turnos y el tamaño de las apuestas se sientan naturales, así que tu primera sesión en vivo se siente tranquila y familiar en lugar de abrumadora.',
  },
  'c13-q9': {
    prompt: 'En una partida 1/2 de Hold’em sin límite, el jugador A apuesta 10 en el flop y el jugador B sube a 30 (un aumento de 20). ¿Cuál es el total mínimo de una resubida completa para el jugador C?',
    options: {
      a: '40 fichas',
      b: '60 fichas',
      c: '50 fichas',
      d: '30 fichas',
    },
    explanation: 'Una resubida mínima agrega al menos el tamaño de la subida anterior (no el doble de la apuesta total). El jugador B subió de 10 a 30, un aumento de 20. Así que el jugador C debe subir al menos 20 más: 30 + 20 = 50 fichas.',
    caption: 'Apuesta 10 -> Subida a 30 (aumento = +20) -> ¿Resubida mínima = ?',
  },
  'c13-q10': {
    prompt: 'En una partida de cash sin límite 2/5, tienes fichas para una apuesta completa. Todos pasan hasta que te toca en el flop. ¿Cuál es la apuesta mínima legal que puedes hacer?',
    options: {
      a: '5 fichas',
      b: '2 fichas',
      c: '7 fichas',
      d: '10 fichas',
    },
    explanation: 'En Hold’em sin límite, la apuesta de apertura mínima en el flop, el turn o el river es siempre una ciega grande (5 fichas en una partida 2/5), salvo que vayas all-in por menos fichas.',
  },
  'c13-q7': {
    prompt: 'El jugador A tiene 60 fichas, el jugador B tiene 200 fichas y el jugador C tiene 250 fichas. Los tres van all-in en el preflop. ¿Cómo se forman y se pagan el bote principal y el bote secundario?',
    options: {
      a: '180 para A/B/C, 330 para B/C, no se devuelven fichas',
      b: '180 para A/B/C, 280 para A/B, se devuelven 50 a C',
      c: '360 para A/B/C, 100 para B/C, se devuelven 50 a C',
      d: '180 para A/B/C, 280 para B/C, se devuelven 50 a C',
    },
    explanation: 'De cada rival solo puedes ganar lo que tú mismo arriesgaste. El jugador A compite por el bote principal de 180 fichas (60 de cada uno de los 3 jugadores). Las 140 restantes de B y las 140 de C forman un bote secundario de 280 fichas que solo se disputan B y C (las 50 extra de C se devuelven sin igualar).',
    caption: 'Tres jugadores ponen 60, 200 y 250 fichas.',
  },
  'c13-q8': {
    prompt: 'Tienes 450 fichas y tu único rival en la mano tiene 120 fichas. ¿Cuál es el "stack efectivo" de esta mano?',
    options: {
      a: '330 fichas',
      b: '120 fichas',
      c: '450 fichas',
      d: '570 fichas',
    },
    explanation: 'Cuando hay dos jugadores en el bote, el stack efectivo es el menor de los dos stacks (aquí 120 fichas). Tus 330 fichas extra no se pueden ganar ni perder en esta mano, así que planea la mano como si los dos tuvieran 120 fichas.',
  },
  'c11-q7': {
    prompt: '¿Cuál es la diferencia principal entre una partida de cash y un torneo?',
    options: {
      a: 'En cash las ciegas suben con un reloj, y en torneo quedan fijas',
      b: 'En cash puedes cobrar tus fichas, y en torneo siguen en juego',
      c: 'En cash compras un asiento, y en torneo compras fichas retirables',
      d: 'En cash los stacks se reinician cada hora, y en torneo se mantienen',
    },
    explanation: 'En una partida de cash las ciegas no cambian, cada ficha conserva su valor y puedes agregar fichas o cobrar entre manos. En la mayoría de los torneos las ciegas suben según un horario. Los premios se pagan según la estructura del torneo.',
  },
  'c11-q8': {
    prompt: 'En un torneo, ¿qué suele pasar con las ciegas a medida que avanza el evento?',
    options: {
      a: 'Suben según un calendario',
      b: 'Se quedan igual todo el evento',
      c: 'Bajan cuando se van jugadores',
      d: 'Solo cambian si un jugador lo pide',
    },
    explanation: 'Las ciegas de torneo suben en momentos fijos para que el grupo de jugadores siga reduciéndose. Las ciegas de cash se quedan igual toda la sesión.',
  },

  // ─── Curso 1.4 ─────────────────────────────────────────────────────────────
  'c14-q1': {
    prompt: 'En una mesa 6-max estándar, ¿cuál es el orden exacto en sentido horario de los seis asientos, empezando justo a la izquierda de la ciega grande?',
    options: {
      a: 'UTG, CO, HJ, BTN, SB, BB',
      b: 'UTG, HJ, CO, BTN, SB, BB',
      c: 'HJ, UTG, CO, BTN, SB, BB',
      d: 'UTG, HJ, BTN, CO, BB, SB',
    },
    explanation: 'En sentido horario desde la izquierda de la ciega grande en 6-max: under the gun (UTG), hijack (HJ), cutoff (CO), botón del repartidor (BTN), ciega pequeña (SB) y ciega grande (BB). En 9-max, UTG+1, UTG+2 y el lojack se sientan entre UTG y HJ.',
    caption: 'Orden estándar de asientos 6-max',
  },
  'c14-q2': {
    prompt: 'En una mesa de seis jugadores, ¿qué asiento está justo a la derecha del botón del repartidor?',
    options: {
      a: 'Ciega pequeña (SB)',
      b: 'Ciega grande (BB)',
      c: 'Under the gun (UTG)',
      d: 'Cutoff (CO)',
    },
    explanation: 'El cutoff (CO) se sienta un asiento a la derecha del botón. Si ambos siguen en la mano, el cutoff actúa justo antes que el botón. La ciega pequeña se sienta a la izquierda del botón.',
  },
  'c14-q3': {
    prompt: 'En una mesa de seis jugadores, under the gun (UTG) actúa primero y la ciega grande tiene el último turno de la primera vuelta preflop. ¿Por qué cambia ese orden una vez repartido el flop?',
    options: {
      a: 'El preflop empieza después de la ciega grande. Después del flop empieza a la izquierda del botón',
      b: 'La acción empieza después de la apuesta más alta en cada calle',
      c: 'El preflop empieza después del botón. Después del flop empieza a la izquierda de la ciega grande',
      d: 'El jugador que subió preflop actúa primero en cada calle sin apuestas',
    },
    explanation: 'En el preflop, la SB y la BB ya pusieron sus apuestas obligatorias, así que la acción empieza a la izquierda de la BB (UTG) y le da a la BB la última opción. Cuando cae el flop, las apuestas obligatorias ya terminaron y la acción empieza a la izquierda del botón (SB -> BB -> UTG -> ... -> BTN).',
  },
  'c14-q4': {
    prompt: 'UTG sube en el preflop y solo el cutoff iguala (SB, BB y BTN se retiran). ¿Quién actúa primero en el flop, el turn y el river?',
    options: {
      a: 'El cutoff actúa primero en cada calle después del flop',
      b: 'UTG actúa primero solo en el flop',
      c: 'UTG actúa primero en cada calle después del flop',
      d: 'El cutoff actúa primero salvo que UTG haya subido en la calle anterior',
    },
    explanation: 'Avanza en sentido horario desde el botón: SB (retirada) -> BB (retirada) -> UTG (primer jugador que sigue) -> HJ (retirado) -> CO (último jugador que sigue). Así que UTG está fuera de posición y debe actuar primero en cada calle después del flop.',
    caption: 'Flop entre dos jugadores: UTG contra el cutoff (ciegas y BTN retirados)',
  },
  'c14-q5': {
    prompt: '¿Cuál es la mayor ventaja de jugar "en posición" (actuar después de tu rival una vez repartido el flop)?',
    options: {
      a: 'Fijas el tamaño máximo legal de cualquier subida',
      b: 'Conservas el derecho a pasar después de enfrentar una apuesta',
      c: 'Ves actuar al rival antes de comprometer fichas',
      d: 'Tienes la primera oportunidad de apostar en cada calle',
    },
    explanation: 'No puedes ver las cartas de tu rival, así que cada acción que toma es información útil. Si pasa en el flop, puedes pasar para ver el turn gratis o apostar. Si apuesta, conoces el precio antes de decidir.',
  },
  'c14-q6': {
    prompt: 'Estás fuera de posición (OOP) en la ciega grande contra el botón en el flop. ¿Por qué es más difícil jugar OOP con ganancia?',
    options: {
      a: 'Decides antes de ver lo que hace el botón',
      b: 'No puedes subir después de pasar en el flop',
      c: 'Tu apuesta máxima está limitada por el bote',
      d: 'Debes igualar cuando el botón pasa detrás',
    },
    explanation: 'Actuar primero en el flop, el turn y el river significa decidir si pasas o apuestas antes de ver qué hace tu rival. También puedes pasar con manos fuertes.',
  },
  'c14-q7': {
    prompt: 'A lo largo de muchos miles de manos de cash de seis jugadores, ¿qué asiento suele ganar más y qué asientos suelen perder fichas?',
    options: {
      a: 'Más en el cutoff, con pérdidas en los dos asientos más tempranos',
      b: 'Más en la ciega grande, con pérdidas en el botón y el cutoff',
      c: 'Más en el hijack, con pérdidas en el cutoff y la ciega pequeña',
      d: 'Más en el botón, con pérdidas en la ciega pequeña y la grande',
    },
    explanation: 'Incluso los jugadores fuertes pierden fichas en la ciega pequeña y la ciega grande, porque pagan apuestas obligatorias y actúan pronto después del flop. Su objetivo ahí es perder menos de lo que costaría retirarse en cada mano. El botón es el que más gana porque actúa al final en cada calle después del flop.',
    caption: 'Qué asientos ganan y cuáles pierden a lo largo de muchas manos',
  },
  'c14-q8': {
    prompt: 'Sin antes, si enfrentaras una subida en cada mano en la ciega grande y siempre te retiraras, perderías 100 ciegas grandes por cada 100 manos ahí. ¿Cómo manejan la ciega grande los jugadores ganadores?',
    options: {
      a: 'Igualan cada subida porque la ciega ya está invertida',
      b: 'Siguen jugando cuando continuar pierde menos que retirarse',
      c: 'Siguen jugando solo cuando la mano va por delante de los ases',
      d: 'Se retiran en cada mano para evitar cualquier pérdida extra',
    },
    explanation: 'No necesitas ganar fichas en la ciega grande para ser un jugador ganador. Reducir esa pérdida de 100 ciegas grandes por cada 100 manos a 30 ahorra 70 ciegas grandes por cada 100 manos, en esa posición.',
  },
  'c14-q9': {
    prompt: '¿Por qué deberías jugar menos manos, y más fuertes, en under the gun (UTG) que en el botón (BTN)?',
    options: {
      a: 'Menos jugadores pueden entrar detrás de UTG, así que los botes son más chicos',
      b: 'UTG debe cubrir una ciega grande adicional antes de abrir',
      c: 'UTG juega al final después del flop contra todos los que igualan',
      d: 'Más jugadores pueden entrar detrás de UTG, a menudo con posición',
    },
    explanation: 'Con cinco jugadores detrás de ti en UTG en una mesa de seis, es más probable que alguien tenga una mano fuerte, y los que igualen sin estar en las ciegas actuarán después de ti una vez repartido el flop. En el botón solo quedan la SB y la BB, y actúas al final después del flop si una de ellas iguala.',
    caption: 'Con seis jugadores, UTG tiene 5 jugadores por actuar; el BTN solo enfrenta a SB y BB',
  },
  'c14-q10': {
    prompt: 'Recibes K♣ 9♠ (un rey y un nueve de distinto palo). En una partida 6-max estándar, ¿cómo cambia tu asiento la decisión correcta preflop si nadie ha entrado en el bote?',
    options: {
      a: 'Por lo general abrir en UTG y retirarte en el botón',
      b: 'Por lo general retirarte en UTG y abrir en el botón',
      c: 'Por lo general abrir en ambos asientos con las mismas manos',
      d: 'Por lo general limpear en UTG y retirarte en el botón sin abrir',
    },
    explanation: 'Las mismas cartas pueden ser para retirarse en un asiento y para subir en otro. Rey y nueve de distinto palo suele perder desde UTG, donde reyes más fuertes a menudo esperan detrás de ti, pero es una subida razonable en el botón cuando solo quedan las dos ciegas.',
    caption: 'La misma mano: compara UTG con el botón',
  },

  // ─── Examen de la Fase 1 ───────────────────────────────────────────────────
  'ex1-q1': {
    prompt: 'En una partida 2/5, entras con 500 fichas y obtienes una ganancia neta de 150 fichas. ¿A cuántas ciegas grandes (BB) equivale tu nuevo stack de 650 fichas?',
    options: {
      a: '65 BB',
      b: '100 BB',
      c: '130 BB',
      d: '325 BB',
    },
    explanation: 'Divide tu stack entre la ciega grande (5 fichas): 650 / 5 = 130 BB. Divide siempre entre la ciega grande, nunca entre la ciega pequeña.',
    caption: 'Ciegas: 2/5 | Nuevo stack: 650 fichas',
  },
  'ex1-q2': {
    prompt: 'Los dos jugadores tienen un as y una reina. La mesa es K♦ J♠ 10♦ 4♠ 2♣. ¿Cuál es su resultado en el showdown?',
    options: {
      a: 'Gana el jugador A con un color',
      b: 'Gana el jugador B con un color',
      c: 'Bote repartido con escaleras al as',
      d: 'Bote repartido con escaleras al rey',
    },
    explanation: 'Cada jugador usa un as y una reina con el rey, la jota y el diez compartidos. Los dos tienen los mismos cinco valores, A-K-Q-J-10, así que se reparten el bote.',
    caption: 'Compara las mejores cinco cartas de cada jugador.',
  },
  'ex1-q3': {
    prompt: 'El jugador A tiene 9d 9c y el jugador B tiene Kh Qd con una mesa de Ks Kc 9h 4d 4s. Compara con cuidado sus dos full house. ¿Quién gana?',
    options: {
      a: 'Gana el jugador A con full de nueves con reyes',
      b: 'Bote repartido con full de reyes con nueves',
      c: 'Gana el jugador B con full de reyes con cuatros',
      d: 'Gana el jugador A con póker de nueves',
    },
    explanation: 'Compara primero la parte del trío de un full house. El jugador B tiene K-K-K-4-4 (full de reyes), que le gana al 9-9-9-K-K (full de nueves) del jugador A. La parte del par solo importa si los dos jugadores tienen el mismo trío.',
    caption: 'Full de nueves con reyes contra full de reyes con cuatros',
  },
  'ex1-q4': {
    prompt: 'El jugador A tiene 7h 6h y el jugador B tiene Ah 2c con una mesa de Jh 9h 5h 3h Kd (cuatro corazones en la mesa). ¿Quién gana?',
    options: {
      a: 'Gana el jugador B con un color al as',
      b: 'Gana el jugador A con una escalera de color al siete',
      c: 'Bote repartido con un color de corazones a la jota',
      d: 'Gana el jugador A por usar sus dos cartas propias de corazones',
    },
    explanation: 'En Texas Hold’em puedes usar una sola carta propia. El color al as Ah-Jh-9h-5h-3h del jugador B le gana al color a la jota del jugador A.',
    caption: 'Cuatro corazones en la mesa: 7h 6h (usa 2 corazones) contra Ah 2c (usa 1 corazón)',
  },
  'ex1-q5': {
    prompt: 'El jugador A tiene Ac 7d y el jugador B tiene As 4c con una mesa de Ah Kh Qs Js 9d. ¿Quién gana este showdown?',
    options: {
      a: 'Gana el jugador A con kicker siete',
      b: 'Gana el jugador B con kicker de picas',
      c: 'Bote repartido con A-A-K-Q-9',
      d: 'Bote repartido con A-A-K-Q-J',
    },
    explanation: 'Un par usa 2 cartas emparejadas más los 3 kickers más altos. Aquí K, Q y J de la mesa son más altas que 7d y 4c, así que los dos jugadores tienen el mismo A-A-K-Q-J y se reparten el bote.',
    caption: 'Los dos jugadores emparejan el as: revisa los tres kickers',
  },
  'ex1-q6': {
    prompt: 'El jugador A tiene 8s 7d y el jugador B tiene Jc 3s con una mesa de 8d 7c Ts Th Ks. La mesa emparejó los dieces en el turn. ¿Quién gana?',
    options: {
      a: 'Gana el jugador B con dieces y jotas',
      b: 'Gana el jugador A con dieces y ochos',
      c: 'Bote repartido con dieces y reyes',
      d: 'Gana el jugador B con una escalera al rey',
    },
    explanation: 'Solo uno de los pares del jugador A quedó fuera de las mejores cinco (los sietes). Las mejores 5 cartas del jugador A son Ts-Th-8s-8d-Ks (doble par), que le ganan a Ts-Th-Ks-Jc-8d (un par) del jugador B. El rey de la mesa es el kicker que acompaña a los dieces y ochos.',
    caption: 'La mesa emparejó los dieces en el turn: revisa las dos manos con cuidado',
  },
  'ex1-q7': {
    prompt: 'En un torneo de Hold’em, tres jugadores empatan por 100 fichas. Los jugadores empatados ocupan el asiento 2 (botón), el asiento 4 (ciega grande) y el asiento 6. ¿Qué jugador recibe la ficha sobrante?',
    options: {
      a: 'El asiento 2, el jugador con el botón del repartidor',
      b: 'El asiento 6, el último asiento empatado antes del botón',
      c: 'El asiento empatado con la carta propia de valor más alto',
      d: 'El asiento 4, el primer asiento empatado a la izquierda del botón',
    },
    explanation: 'Empieza justo a la izquierda del botón (asiento 2) y avanza en sentido horario: asiento 3 (no empatado) -> asiento 4 (BB, empatado). El asiento 4 recibe la ficha sobrante (34, mientras que los otros dos reciben 33 cada uno).',
    caption: 'Reparto de 100 fichas entre 3: BTN (asiento 2), BB (asiento 4), asiento 6',
  },
  'ex1-q8': {
    prompt: '¿Cuál de estas combinaciones de cinco cartas no es una escalera legal en Texas Hold’em?',
    options: {
      a: 'A-2-3-4-5',
      b: 'K-A-2-3-4',
      c: '9-T-J-Q-K',
      d: 'T-J-Q-K-A',
    },
    explanation: 'Los ases pueden jugar abajo (A-2-3-4-5) o arriba (T-J-Q-K-A), nunca en medio de una escalera. K-A-2-3-4 no forma una escalera.',
  },
  'ex1-q9': {
    prompt: 'En una partida 1/2, el jugador A apuesta 12 en el turn y el jugador B sube a 38 (un aumento de 26). El jugador C quiere hacer una resubida mínima legal. ¿Qué total exacto debe poner el jugador C?',
    options: {
      a: '50 fichas',
      b: '52 fichas',
      c: '64 fichas',
      d: '76 fichas',
    },
    explanation: 'Calcula el aumento de la subida anterior: 38 - 12 = 26. Suma ese aumento a la apuesta actual: 38 + 26 = 64 fichas.',
    caption: 'Apuesta 12 -> Subida a 38 (aumento = +26) -> ¿Total de resubida mínima = ?',
  },
  'ex1-q10': {
    prompt: 'El jugador A está all-in por 40 fichas, el jugador B está all-in por 110 fichas y el jugador C iguala 110 fichas. En el showdown, el jugador A tiene la mejor mano, el jugador C la segunda mejor y el jugador B la peor. ¿Quién gana el bote principal (120) y el bote secundario (140)?',
    options: {
      a: 'A se lleva el bote principal de 120 y C el secundario de 140',
      b: 'A se lleva el bote principal de 120 y B el secundario de 140',
      c: 'C se lleva el bote principal de 120 y A el secundario de 140',
      d: 'A se lleva el bote principal de 120 y también el secundario de 140',
    },
    explanation: 'El jugador A arriesgó 40, así que recibe 40 de cada rival y recupera sus 40 (bote principal de 120). En el bote secundario de 140 (70 de cada uno, B y C), solo compiten B y C, y C le gana a B y se lleva el bote secundario de 140.',
    caption: 'Bote principal = 120 (A,B,C) | Bote secundario = 140 (solo B,C) | Fuerza de la mano: A > C > B',
  },
  'ex1-q11': {
    prompt: 'En una mano 9-max (mesa completa), ¿quién actúa primero y quién actúa al final en el preflop (sin ciegas extra puestas)?',
    options: {
      a: 'La ciega pequeña primero y el botón al final en la ronda inicial',
      b: 'UTG primero y la ciega grande al final en la ronda inicial',
      c: 'UTG primero y el botón al final en la ronda inicial',
      d: 'El botón primero y la ciega grande al final en la ronda inicial',
    },
    explanation: 'El preflop siempre empieza justo a la izquierda de la ciega grande (UTG) y avanza en sentido horario alrededor de la mesa, hasta llegar a la ciega grande al final de la primera vuelta. Una subida puede devolver la acción a jugadores anteriores.',
    caption: 'Orden de acción preflop 9-max',
  },
  'ex1-q12': {
    prompt: 'En el preflop, la ciega pequeña sube y la ciega grande iguala (todos los demás se retiraron). ¿Quién actúa primero en el flop, el turn y el river?',
    options: {
      a: 'La ciega grande actúa primero en cada calle',
      b: 'La ciega pequeña actúa primero solo en el flop',
      c: 'La ciega grande actúa primero solo si la ciega pequeña subió preflop',
      d: 'La ciega pequeña actúa primero en cada calle',
    },
    explanation: 'Cuando solo juegan las dos ciegas, la ciega grande actúa al final después del flop. La ciega pequeña se sienta justo a la izquierda del botón, así que después del flop actúa primero contra cualquier otro asiento.',
    caption: 'Ciega contra ciega después del flop: SB contra BB',
  },
  'ex1-q13': {
    prompt: 'Terminadas las apuestas preflop, los dos jugadores que siguen en la mano tienen 250 fichas y 75 fichas restantes. ¿Cuál es su stack efectivo en el flop?',
    options: {
      a: '75 fichas',
      b: '175 fichas',
      c: '250 fichas',
      d: '325 fichas',
    },
    explanation: 'El stack efectivo es el menor de los dos stacks: 75 fichas. Las 175 fichas extra no se pueden ganar ni perder en este bote.',
  },
  'ex1-q14': {
    prompt: '¿Cuántas cartas quema en total el repartidor en una mano completa de Texas Hold’em que llega al river (sin repartos fallidos)?',
    options: {
      a: 'Dos cartas quemadas',
      b: 'Cuatro cartas quemadas',
      c: 'Tres cartas quemadas',
      d: 'Cinco cartas quemadas',
    },
    explanation: 'El repartidor quema exactamente 1 carta antes del flop de 3 cartas, 1 carta antes del turn y 1 carta antes del river: 3 cartas quemadas en total por cada mano que llega al river.',
  },
  'ex1-q15': {
    prompt: '¿Por qué actuar en posición (IP) vale tanto a lo largo de muchas manos?',
    options: {
      a: 'Pagas menos por igualar una apuesta cuando actúas al final',
      b: 'Ves la siguiente carta de la mesa antes de decidir en esta calle',
      c: 'Puedes responder a la acción del rival en cada calle',
      d: 'Puedes mover el botón después de elegir un tamaño de apuesta',
    },
    explanation: 'Actuar al final ayuda en el flop, el turn y el river: controlas el tamaño del bote, puedes pasar para ver una carta gratis con un proyecto y tomas decisiones en el river después de ver lo que hizo tu rival.',
  },

  // ─── Examen final (capstone), temas de la Fase 1 ───────────────────────────
  'cap-q1': {
    prompt: 'Revisión de showdown: el jugador A tiene Jc Td y el jugador B tiene As 3c con una mesa de Qs Qh 9d 9c 2h. ¿Quién gana el bote?',
    options: {
      a: 'Gana el jugador A con kicker jota',
      b: 'Bote repartido con el dos de la mesa',
      c: 'Gana el jugador B con kicker as',
      d: 'Gana el jugador B con tres reinas',
    },
    explanation: 'Los dos jugadores usan el Q-Q-9-9 de la mesa más su carta propia más alta como 5.ª carta: el Q-Q-9-9-A del jugador B le gana al Q-Q-9-9-J del jugador A.',
    caption: 'Mesa con dos pares (reinas y nueves): evalúa la 5.ª carta',
  },
  'cap-q2': {
    prompt: 'En el showdown, el jugador A tiene 4h 3h y el jugador B tiene Ac 5d con una mesa de 2c 3s 4d 5h 6s (una escalera al 6 en la mesa). ¿Quién gana?',
    options: {
      a: 'Gana el jugador A con doble par, cuatros y treses',
      b: 'Gana el jugador B con la escalera al as',
      c: 'Bote repartido con la escalera al seis de la mesa',
      d: 'Bote repartido con una escalera al cinco',
    },
    explanation: 'Las escaleras no tienen kickers: las 5 cartas forman la escalera. Ningún jugador tiene un 7 (para formar una escalera al 7), y los pares extra o los ases nunca rompen un empate de escaleras. Los dos juegan 2-3-4-5-6 y se reparten el bote.',
    caption: 'La mesa muestra la escalera 2-3-4-5-6: ¿alguno de los jugadores puede superar la escalera al 6?',
  },
  'cap-q3': {
    prompt: 'En una partida 1/3 de Hold’em sin límite, el jugador A apuesta 15 en el flop y el jugador B sube a 55 (un aumento de 40). ¿Cuál es el total mínimo de una resubida completa para el jugador C?',
    options: {
      a: '95 fichas en total',
      b: '80 fichas en total',
      c: '110 fichas en total',
      d: '70 fichas en total',
    },
    explanation: 'Aumento de la subida anterior = 55 - 15 = 40. Total de resubida mínima = 55 + 40 = 95 fichas.',
    caption: 'Apuesta en el flop 15 -> Subida a 55 (aumento de +40) -> ¿Resubida mínima = ?',
  },
  'cap-q4': {
    prompt: 'En una mano 6-max, el hijack abre, el cutoff iguala, el botón se retira, la ciega pequeña se retira y la ciega grande iguala. ¿Quién actúa primero en el flop y quién actúa al final (en posición)?',
    options: {
      a: 'El hijack primero, el cutoff al final',
      b: 'La ciega grande primero, el hijack al final',
      c: 'El cutoff primero, la ciega grande al final',
      d: 'La ciega grande primero, el cutoff al final',
    },
    explanation: 'Avanza en sentido horario desde el botón después del flop: SB (retirada) -> BB (primera) -> UTG (retirado) -> HJ (segundo) -> CO (último, en posición).',
    caption: 'Flop a 3 jugadores: BB, HJ y CO activos (BTN y SB retirados)',
  },
  'cap-q5': {
    prompt: 'El jugador A tiene 50 fichas, el jugador B tiene 150 fichas y el jugador C tiene 300 fichas. Los tres van all-in en el preflop. Si el jugador A gana el showdown con ases, B queda segundo con reyes y C tercero con reinas, ¿cuántas fichas cobra B antes de descontar su inversión?',
    options: {
      a: '150 fichas',
      b: '200 fichas',
      c: '300 fichas',
      d: '350 fichas',
    },
    explanation: 'Bote principal = 50 x 3 = 150 (lo gana AA del jugador A). Bote secundario = 100 de B + 100 de C = 200 (solo lo disputan B y C). KK del jugador B le gana a QQ del jugador C, así que el jugador B cobra 200 fichas y termina la mano con 50 fichas de ganancia.',
    caption: 'All-in: A=50 (AA), B=150 (KK), C=300 (QQ; se devuelven 150 sin igualar a C)',
  },
});
