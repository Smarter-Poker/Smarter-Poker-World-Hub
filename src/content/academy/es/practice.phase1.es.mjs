/**
 * POKER ACADEMY, SPANISH: PHASE 1 BEGINNER PRACTICE
 * ===========================================================================
 * Spanish text for the Phase 1 step-by-step practice sequences in
 * src/components/training/academy/AcademyBeginnerPractice.jsx, keyed by
 * lesson topic. Each entry mirrors the English sequence: title, then rounds
 * in the same order, each with prompt, options (same length and order, so the
 * answer index still points at the right option), hint and feedback.
 * Cards, chips and answer indexes stay in the English sequence.
 * __tests__/academy-es-phase1.test.mjs pins the parity.
 * ===========================================================================
 */

export const PRACTICE_ES_PHASE_1 = Object.freeze({
  'meet-the-cards': {
    title: 'Lee Una Carta Y Encuentra Un Par',
    rounds: [
      {
        prompt: '¿Qué te dice la A en esta carta?',
        options: ['Su valor', 'Su palo', 'Su valor en fichas'],
        hint: 'Mira por separado la letra y la figura. ¿Cuál cambia cuando un rey se convierte en as?',
        feedback: 'La A es el valor. La figura de pica es el palo.',
      },
      {
        prompt: '¿Qué palo tiene esta carta?',
        options: ['Picas', 'Corazones', 'Diamantes', 'Tréboles'],
        hint: 'Mira la pequeña figura junto al siete. La figura nombra el palo.',
        feedback: 'La figura de corazón te dice que esta carta es de corazones.',
      },
      {
        prompt: '¿Qué dos cartas forman un par?',
        options: ['Los dos cuatros', 'Las dos picas', 'El rey y el diamante'],
        hint: 'Busca el mismo número o la misma letra en dos cartas.',
        feedback: 'El cuatro de picas y el cuatro de diamantes tienen el mismo valor. Juntos forman un par.',
      },
    ],
  },
  'how-a-hand-is-won': {
    title: 'Sigue Una Mano Hasta El Final',
    rounds: [
      {
        prompt: 'Todos los demás se retiran. ¿Qué pasa con el bote?',
        options: ['Te lo llevas ahora', 'El repartidor debe mostrar las cinco cartas comunitarias'],
        hint: 'Cuenta cuántos jugadores todavía tienen cartas después de que todos los demás se retiran.',
        feedback: 'Cuando eres el último jugador con cartas, ganas el bote sin showdown.',
      },
      {
        prompt: 'Quedan dos jugadores cuando terminan las apuestas. ¿Qué pasa ahora?',
        options: ['Comparan sus mejores cinco cartas', 'Gana el jugador con más fichas'],
        hint: 'En el showdown, compara las cartas que puede usar cada jugador.',
        feedback: 'En el showdown gana la mejor mano de cinco cartas. Si empatan, se reparten el bote.',
      },
    ],
  },
  'find-button-and-blinds': {
    title: 'Encuentra El Botón Y Las Ciegas',
    rounds: [
      {
        prompt: 'En una mesa de seis jugadores, el botón está justo a tu derecha. ¿Qué apuesta obligatoria pones en esta mano?',
        options: ['Ninguna ciega en esta mano', 'La ciega pequeña', 'La ciega grande'],
        hint: 'Cuenta en sentido horario desde el botón. El primer asiento a su izquierda pone la ciega pequeña.',
        feedback: 'Estás un asiento en sentido horario desde el botón, así que pones la ciega pequeña.',
      },
      {
        prompt: 'La partida es 1/2. ¿Cuántas fichas pone la ciega grande antes de que se repartan las cartas?',
        options: ['1 ficha', '2 fichas', '3 fichas'],
        hint: 'Los niveles se escriben como ciega pequeña y luego ciega grande.',
        feedback: 'En una partida 1/2 la ciega pequeña pone 1 ficha y la ciega grande pone 2.',
      },
      {
        prompt: 'Pusiste una ciega grande de 2 fichas. Otro jugador sube el precio a 6. ¿Cuántas fichas más agregas para igualar?',
        options: ['2 fichas', '4 fichas', '6 fichas'],
        hint: 'Las 2 fichas que pusiste ya cuentan para los 6.',
        feedback: 'Tu ciega cuenta como parte de tu apuesta. Agrega 4 más para llegar a 6.',
      },
      {
        prompt: 'Termina la mano y nadie cambia de asiento ni se va. ¿Hacia dónde se mueve el botón?',
        options: ['Un asiento en sentido horario, hacia la izquierda', 'Al jugador que ganó el bote', 'Se queda en el mismo asiento'],
        hint: 'Con los mismos jugadores en la mesa, todos se turnan para pagar las ciegas.',
        feedback: 'En este caso, el botón avanza un asiento en sentido horario y las ciegas también avanzan.',
      },
    ],
  },
  'follow-the-deal': {
    title: 'Sigue El Reparto',
    rounds: [
      {
        prompt: 'Estas tres cartas comunitarias se acaban de poner boca arriba juntas. ¿Qué calle es esta?',
        options: ['El turn', 'El flop', 'El river'],
        hint: 'Las primeras tres cartas comunitarias salen juntas. El turn y el river agregan una carta cada uno.',
        feedback: 'Tres cartas comunitarias a la vez forman el flop. Después sigue una ronda de apuestas.',
      },
      {
        prompt: 'El turn agregó una cuarta carta comunitaria. ¿Cuántas cartas comunitarias faltan por salir?',
        options: ['Dos más', 'Ninguna', 'Una más, el river'],
        hint: 'En una mano de Hold’em que llega al river se reparten cinco cartas comunitarias.',
        feedback: 'El river es la quinta y última carta comunitaria. Si quedan dos o más jugadores tras la última ronda de apuestas, se comparan las manos.',
      },
      {
        prompt: '¿Qué hace el repartidor justo antes de poner boca arriba el flop, el turn y el river?',
        options: ['Quema una carta boca abajo', 'Muestra una carta a cada jugador', 'Vuelve a barajar'],
        hint: 'La carta de arriba se aparta para que nadie pueda aprovechar haberla visto de reojo.',
        feedback: 'En un reparto normal en vivo, se quema una carta boca abajo antes de cada una de esas calles. Si se llega al river, se habrán quemado tres.',
      },
      {
        prompt: 'Una mano llega al river. ¿Cuántas rondas de apuestas pudo haber tenido?',
        options: ['Cuatro: preflop, flop, turn y river', 'Tres: flop, turn y river', 'Una, después de que salen las cinco cartas'],
        hint: 'La primera ronda de apuestas ocurre antes de que aparezca cualquier carta comunitaria.',
        feedback: 'Hay una ronda de apuestas en el preflop y una después de cada nuevo grupo de cartas comunitarias: cuatro en total.',
      },
    ],
  },
  'the-five-actions': {
    title: 'Elige Una Acción Legal',
    rounds: [
      {
        prompt: 'Nadie ha apostado en este flop y es tu turno. ¿Entre qué dos acciones eliges?',
        options: ['Igualar o subir', 'Pasar o apostar', 'Igualar o retirarte'],
        hint: 'Sin una apuesta que cubrir, no hay nada que igualar.',
        feedback: 'Sin una apuesta frente a ti, puedes pasar gratis o hacer la primera apuesta.',
      },
      {
        prompt: 'Un rival apuesta 6 y no has puesto nada en esta ronda. ¿Qué acción ya no está permitida?',
        options: ['Igualar', 'Subir', 'Pasar', 'Retirarte'],
        hint: 'Pasar significa no poner nada. ¿Alcanza eso para seguir ahora?',
        feedback: 'Frente a una apuesta, debes igualar, subir o retirarte. Pasar solo está permitido cuando no hay nada que cubrir.',
      },
      {
        prompt: 'Un rival apuesta 6 y no has puesto nada en esta ronda. ¿Cuántas fichas cuesta igualar?',
        options: ['6 fichas', '0 fichas', '12 fichas'],
        hint: 'Igualar cubre la apuesta actual, ni más ni menos.',
        feedback: 'Igualar pone exactamente 6 para cubrir la apuesta.',
      },
      {
        prompt: 'Eres la ciega grande. Todos los demás solo igualaron tu ciega. ¿Qué acción te deja ver el flop sin poner más fichas?',
        options: ['Retirarte', 'Igualar', 'Pasar'],
        hint: 'Tu ciega grande ya cubre la apuesta actual.',
        feedback: 'Nadie subió, así que no debes nada más. Puedes pasar y ver el flop sin pagar más.',
      },
    ],
  },
  'count-your-chips': {
    title: 'Cuenta Un Stack De Fichas',
    rounds: [
      {
        prompt: '¿Cuánto valen en total cinco fichas de 1, cuatro fichas de 5 y dos fichas de 25?',
        options: ['45', '75', '100'],
        hint: 'Multiplica el valor de cada ficha por su cantidad y luego suma los tres montos.',
        feedback: 'Las once fichas valen 5 + 20 + 50, un total de 75.',
      },
      {
        prompt: 'Tienes 60 fichas. La ciega grande es 3. ¿A cuántas ciegas grandes equivale tu stack?',
        options: ['20 ciegas grandes', '57 ciegas grandes', '180 ciegas grandes'],
        hint: 'Cuenta cuántos grupos de tres caben en sesenta.',
        feedback: 'Divide tu stack entre la ciega grande: 60 dividido entre 3 es 20.',
      },
    ],
  },
  'read-a-stack': {
    title: 'Cuenta Un Stack Por Grupos',
    rounds: [
      {
        prompt: 'Un stack tiene veinte fichas, cada una de 5. ¿Cuánto vale el stack?',
        options: ['25', '100', '200'],
        hint: 'Multiplica la cantidad de fichas por el valor de cada una.',
        feedback: 'Hay 20 fichas de 5 cada una. El total es 100.',
      },
      {
        prompt: 'Agrega dos fichas de 5 más a ese stack. ¿Cuál es el nuevo total?',
        options: ['110', '120', '210'],
        hint: 'Empieza con los cien originales y luego suma cinco dos veces.',
        feedback: 'El stack vale 100. Las dos fichas extra agregan 10, para 110 en total.',
      },
    ],
  },
  'choose-a-game-format': {
    title: 'Elige El Tipo De Partida',
    rounds: [
      {
        prompt: '¿Qué partida suele subir sus ciegas con el tiempo?',
        options: ['Un torneo', 'Una partida de cash'],
        hint: 'Piensa en qué partida necesita que el grupo de jugadores se reduzca a medida que avanza el evento.',
        feedback: 'Las ciegas de torneo suben según un calendario. Las ciegas de cash suelen quedarse igual.',
      },
      {
        prompt: '¿Qué partida te deja irte entre manos con tus fichas?',
        options: ['Una partida de cash', 'Un torneo todavía en curso'],
        hint: 'Piensa en qué partida te deja cambiar tu stack restante cuando te vas.',
        feedback: 'En una partida de cash puedes cobrar tus fichas entre manos. En un torneo no puedes cambiarlas por dinero al irte.',
      },
    ],
  },
});
