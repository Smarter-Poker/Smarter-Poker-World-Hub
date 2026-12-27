export const SUITS = { s: 'picas', h: 'corazones', d: 'diamantes', c: 'tréboles' };
export const RANKS = {
  A: { label: 'As', detail: 'Es la carta más alta. También puede ser la más baja en la escalera A-2-3-4-5.' },
  K: { label: 'Rey', detail: 'Solo el as supera al rey. Forma parte de la escalera más alta: 10-J-Q-K-A.' },
  Q: { label: 'Dama', detail: 'La dama está por debajo del rey y por encima de la jota.' },
  J: { label: 'Jota', detail: 'La jota está entre el diez y la dama. Puede formar una escalera con cartas altas.' },
  T: { label: 'Diez', detail: 'El diez se escribe T en la notación de póker. Es la carta más baja de la escalera al as.' },
  9: { label: 'Nueve', detail: 'Puede formar una escalera tanto con cartas medias como con cartas altas.' },
  8: { label: 'Ocho', detail: 'El ocho completa, por ejemplo, la escalera 5-6-7-8-9.' },
  7: { label: 'Siete', detail: 'Con un seis de su mismo palo puede aspirar tanto a escalera como a color.' },
  6: { label: 'Seis', detail: 'El seis participa en escaleras con cartas bajas, como 2-3-4-5-6.' },
  5: { label: 'Cinco', detail: 'Toda escalera de cinco cartas contiene un cinco o un diez.' },
  4: { label: 'Cuatro', detail: 'Desde A-2-3-4-5 hasta 4-5-6-7-8, varias escaleras incluyen un cuatro.' },
  3: { label: 'Tres', detail: 'Puede formar una pareja con otro tres o una escalera baja con un as.' },
  2: { label: 'Dos', detail: 'Es la carta más baja. Una pareja de doses vence a una mano que solo tenga as alto.' },
};
export const CHIPS = {
  1: { colorName: 'Blanca o gris', role: 'Sirve para ciegas pequeñas, antes y propinas en mesas de 1/2 y 1/3.', stack12: '5 blancas (5) + 39 rojas (195) = 200, o 100 ciegas grandes.', stack13: '10 blancas (10) + 58 rojas (290) = 300, o 100 ciegas grandes.' },
  5: { colorName: 'Roja', role: 'Es una ficha de uso frecuente en las mesas de 1/2 y 1/3.', stack12: 'Dos pilas de 20 fichas rojas suman 200.', stack13: 'Tres pilas de 20 fichas rojas suman 300.' },
  25: { colorName: 'Verde', role: 'Facilita las subidas medianas y las resubidas sin mover muchas fichas.', stack12: '4 verdes (100) + 20 rojas (100) = 200.', stack13: '4 verdes (100) + 40 rojas (200) = 300.' },
  100: { colorName: 'Negra o cian', role: 'Mantén las fichas grandes a la vista para que los demás puedan estimar cuánto tienes.', stack12: '1 negra (100) + 20 rojas (100) = 200.', stack13: '1 negra (100) + 40 rojas (200) = 300.' },
  500: { colorName: 'Plateada', role: 'Es una ficha de valor alto. Déjala visible sobre la pila o delante de ella.', stack12: 'Una ficha de 500 equivale a 250 ciegas grandes en 1/2.', stack13: 'Una ficha de 500 cubre más de una entrada de 300, pero menos de dos.' },
};

export const TALK = [
  { id: 'preflop-pressure', label: 'Frase 1. Apuestas en flop y turn', parts: [
    { text: 'El ' }, { slug: 'dealer-button', label: 'botón' }, { text: ' hizo una ' }, { slug: '3-bet', label: 'resubida' },
    { text: ' con una mano marginal. Hizo una ' }, { slug: 'c-bet', label: 'apuesta de continuación' }, { text: ' en una ' },
    { slug: 'dry-board', label: 'mesa seca' }, { text: ' y ' }, { slug: 'barrel', label: 'volvió a apostar' },
    { text: ' al salir una ' }, { slug: 'brick', label: 'carta intrascendente' }, { text: ' en el ' }, { slug: 'turn', label: 'turn' }, { text: '.' },
  ] },
  { id: 'live-rules', label: 'Frase 2. Reglas de apuestas en vivo', parts: [
    { text: 'Después de ' }, { slug: 'limp', label: 'igualar la ciega' }, { text: ' desde ' }, { slug: 'under-the-gun', label: 'primera posición' },
    { text: ', el ' }, { slug: 'villain', label: 'rival' }, { text: ' intentó hacer una ' }, { slug: 'string-bet', label: 'apuesta en dos movimientos' },
    { text: '. En la mano siguiente, ante una apuesta, alguien puso una sola ficha de valor superior sin decir nada. Igualó la apuesta según la ' },
    { slug: 'one-chip-rule', label: 'regla de una sola ficha' }, { text: '.' },
  ] },
  { id: 'position-draws', label: 'Frase 3. Posición y proyectos', parts: [
    { text: 'Jugando ' }, { slug: 'in-position', label: 'en posición' }, { text: ' con ' }, { slug: 'suited-connector', label: 'conectores del mismo palo' },
    { text: ', el ' }, { slug: 'hero', label: 'protagonista' }, { text: ' hizo un ' }, { slug: 'semi-bluff', label: 'semifarol' },
    { text: ' contra un ' }, { slug: 'calling-station', label: 'jugador que suele pagar' }, { text: '.' },
  ] },
  { id: 'showdown-table', label: 'Frase 4. Al mostrar las cartas', parts: [
    { text: 'Al ' }, { slug: 'showdown', label: 'mostrar las cartas' }, { text: ', ' }, { slug: 'the-nuts', label: 'la mejor mano posible' },
    { text: ' ganó el ' }, { slug: 'side-pot', label: 'bote secundario' }, { text: '. Evita ' }, { slug: 'slowroll', label: 'demorar la revelación' },
    { text: ' o ' }, { slug: 'muck', label: 'descartar' }, { text: ' una mano ganadora: ' }, { slug: 'cards-speak', label: 'las cartas hablan' }, { text: '.' },
  ] },
];
export const CATEGORIES = {
  'Preflop Actions': 'Acciones antes del flop', 'Postflop Actions': 'Acciones después del flop',
  'Board & Outcomes': 'Mesa y resultados', 'Player Types': 'Tipos de jugador',
  'Hand Notation': 'Notación de manos', 'Live Rules & Etiquette': 'Reglas y etiqueta en vivo',
};
export const EXAMPLES = {
  'dealer-button': 'El botón está frente a tu asiento. Después del flop actuarás en último lugar si sigues en la mano.',
  '3-bet': 'Hay una subida a 6. Tú vuelves a subir a 18: has hecho una resubida.',
  'c-bet': 'Subiste antes del flop y vuelves a apostar cuando el rival pasa en el flop.',
  'dry-board': 'En K♠ 7♥ 2♦ hay pocos proyectos inmediatos de escalera o color.',
  barrel: 'Apostaste en el flop y vuelves a apostar en el turn.',
  brick: 'En K♠ 9♥ 5♥ J♣, el 2♣ del river no completa ningún proyecto de escalera ni de color.',
  turn: 'Tras las primeras tres cartas comunes, el crupier descubre la cuarta.',
  limp: 'Con ciegas 1/2, nadie ha subido. Pones 2 para entrar.',
  'under-the-gun': 'En una mesa con seis jugadores, estás a la izquierda de la ciega grande y actúas primero antes del flop.',
  villain: 'Si analizas una mano que jugaste contra Ana, Ana es tu rival.',
  'string-bet': 'Sin anunciar cuánto subes, empujas unas fichas y luego vuelves a buscar más.',
  'one-chip-rule': 'Ante una apuesta de 10, dejas una ficha de 25 sin decir nada. Has igualado los 10.',
  'in-position': 'Tú estás en el botón y solo te paga la ciega grande. En el flop decides después de ella.',
  'suited-connector': 'El 8♥ y el 7♥ son consecutivos y tienen el mismo palo.',
  hero: 'En el historial de una mano que jugaste, tú eres el protagonista.',
  'semi-bluff': 'Apuestas con cuatro corazones entre tus cartas y la mesa. Puedes ganar si el rival se retira o si completas el color.',
  'calling-station': 'Un rival paga varias apuestas con la pareja más baja. Conviene apostar por valor cuando tienes mejor mano.',
  showdown: 'Tras la última apuesta igualada se muestran las cartas para decidir quién gana.',
  'the-nuts': 'Con A♠ J♠ sobre K♠ Q♠ 10♠ 4♦ 2♥ tienes escalera real, la mejor mano posible.',
  'side-pot': 'Una persona va all-in por 20. Las otras dos ponen 50 cada una: solo ellas dos pueden disputar los 60 adicionales.',
  slowroll: 'Después de que te igualen en el river, demoras a propósito mostrar la mano ganadora. Eso es un slowroll.',
  muck: 'Si crees que has perdido, comprueba tu mano antes de tirarla boca abajo.',
  'cards-speak': 'Anuncias una pareja, pero tus cartas expuestas forman color. El crupier cuenta el color.',
};
export const ETIQUETTE = {
  'showdown-speed': { title: 'Mostrar la mano a tiempo', proMove: 'Cuando te paguen en el river, muestra tu mano sin demoras.', violationMove: 'Tienes la mejor mano, pero esperas a propósito para que el rival crea que ganó.', proVerdict: 'Buena práctica. La mano termina con claridad.', violationVerdict: 'Mala práctica. Estás haciendo esperar al rival a propósito.', explanation: 'Una pausa para leer tus cartas es normal. Demorar la revelación sabiendo que has ganado puede humillar a quien pagó.' },
  'multiway-talk': { title: 'Hablar en un bote entre varios', proMove: 'Guarda silencio sobre tus cartas descartadas mientras otros siguen jugando.', violationMove: 'Dices «¡Yo tiré un rey!» cuando dos personas todavía deben decidir.', proVerdict: 'Buena práctica. Cada jugador decide con la misma información.', violationVerdict: 'El responsable de sala puede intervenir.', explanation: 'Revelar una carta o sugerir una jugada en mitad de la mano influye en decisiones que les corresponden a otros.' },
  'protect-cards': { title: 'Proteger tus cartas', proMove: 'Coloca una ficha o un protector encima de tus cartas.', violationMove: 'Deja tus cartas sin proteger junto a los descartes.', proVerdict: 'Buena práctica. El crupier ve que sigues en la mano.', violationVerdict: 'Corres el riesgo de que retiren tus cartas.', explanation: 'Mantén tus cartas protegidas durante la mano. Si tus cartas se mezclan con los descartes, llama al responsable de sala para que aplique la regla correspondiente.' },
  'out-of-turn': { title: 'Actuar fuera de turno', proMove: 'Sigue la acción y espera hasta que te toque.', violationMove: 'Igualas o te retiras cuando otras dos personas aún están pensando.', proVerdict: 'Buena práctica. Respetas el orden de decisión.', violationVerdict: 'Has revelado tu intención antes de tiempo.', explanation: 'Si te retiras fuera de turno, la retirada es vinculante según la TDA. Si igualas fuera de turno, debes mantener la igualada si la acción no cambia.' },
  'rabbit-hunting': { title: 'Pedir cartas tras finalizar la mano', proMove: 'Acepta el resultado y deja que el crupier prepare la mano siguiente.', violationMove: 'Insistes en ver el river que habría salido después de que todos menos un jugador se retiraran.', proVerdict: 'Buena práctica. La mesa sigue jugando.', violationVerdict: 'Retrasa el juego y puede contravenir las reglas de la sala.', explanation: 'Muchas salas prohíben revelar cartas que ya no hacen falta. Esa carta tampoco cambia el resultado de la mano.' },
  'tipping-dealer': { title: 'El trato al crupier', proMove: 'Agradece el servicio y, donde sea costumbre y esté permitido, considera una propina.', violationMove: 'Culpas al crupier de una carta desfavorable.', proVerdict: 'Buena práctica. Tratas al personal con respeto.', violationVerdict: 'No corresponde culpar al crupier del resultado.', explanation: 'El crupier no elige qué carta sale. Las costumbres sobre propinas varían según la sala.' },
};
export const OPENERS = {
  UTG: { label: 'Primera posición (UTG), rango del 13 %', tightness: 'Un rango estrecho de primera posición contiene muchas parejas altas y ases con buenas cartas de apoyo.' },
  BTN: { label: 'Botón (BTN), rango del 45 %', tightness: 'Desde el botón se puede subir con más manos, incluidas parejas bajas y conectores del mismo palo.' },
};
