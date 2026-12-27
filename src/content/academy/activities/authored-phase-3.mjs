// Hand-authored interactive activities for Course 1, Phase 3 (Preflop Strategy
// and Core Math, lessons 3.1.1 to 3.4.5) of the Smarter.Poker Poker Academy.
//
// Shape: AUTHORED_ACTIVITIES[lessonId][pageIndex] = { en: Activity, es: Activity }
// pageIndex is the 0-based index into buildLessonReaderPages(lesson); only
// teaching pages appear. Every activity is built from the page it sits on, and
// the Spanish edition shares type, option ids, order, answer, cards and
// scenario numbers with the English one (the helper below guarantees it).
// Dependency-free on purpose.

const IDS = 'abcdef';
const TF = { en: ['True', 'False'], es: ['Verdadero', 'Falso'] };

export const AUTHORED_ACTIVITIES = {};

function build(lang, type, shared, text) {
  const count = type === 'truefalse' ? 2 : text.o.length;
  const ids = type === 'truefalse' ? ['t', 'f'] : IDS.slice(0, count).split('');
  const labels = type === 'truefalse' ? TF[lang] : text.o;
  const options = ids.map((id, index) => {
    const option = { id, label: labels[index] };
    const cards = shared.cards && shared.cards[index];
    if (cards && cards.length) option.cards = cards.slice();
    return option;
  });
  const activity = { type, prompt: text.p };
  if (shared.sc) {
    activity.scenario = { ...shared.sc };
    if (shared.sc.heroCards) activity.scenario.heroCards = shared.sc.heroCards.slice();
    if (shared.sc.board) activity.scenario.board = shared.sc.board.slice();
    if (shared.sc.villainCards) activity.scenario.villainCards = shared.sc.villainCards.slice();
    if (text.n) activity.scenario.note = text.n;
  }
  activity.options = options;
  activity.answer = Array.isArray(shared.ans) ? shared.ans.slice() : shared.ans;
  activity.explain = text.x;
  if (text.w) activity.wrong = { ...text.w };
  return activity;
}

function add(lessonId, pageIndex, type, shared, en, es) {
  const lesson = (AUTHORED_ACTIVITIES[lessonId] ||= {});
  lesson[String(pageIndex)] = { en: build('en', type, shared, en), es: build('es', type, shared, es) };
}

// ─── Lesson 3.1.1: Reading The 169-Hand Chart ─────────────────────────────

add('read-a-starting-hand-chart', 0, 'scenario', { ans: 'a', sc: { heroCards: ['As', 'Ks'] } },
  { p: 'You hold A♠ K♠. Which chart cell is your hand?',
    o: ['AKs', 'AKo', 'AA', 'KK'],
    x: 'An ace and a king of the same suit is AKs, the suited cell above the diagonal.',
    w: { b: 'AKo is an ace and a king of different suits; both of your cards are spades.', c: 'AA is a pair of aces on the diagonal; you hold only one ace.', d: 'KK is a pair of kings on the diagonal; you hold only one king.' } },
  { p: 'Tienes A♠ K♠. ¿Qué casilla de la tabla es tu mano?',
    o: ['AKs', 'AKo', 'AA', 'KK'],
    x: 'Un as y un rey del mismo palo son AKs, la casilla suited encima de la diagonal.',
    w: { b: 'AKo es un as y un rey de palos distintos; tus dos cartas son picas.', c: 'AA es un par de ases en la diagonal; solo tienes un as.', d: 'KK es un par de reyes en la diagonal; solo tienes un rey.' } });

add('read-a-starting-hand-chart', 1, 'choice', { ans: 'a' },
  { p: 'How many hand classes does the 13 by 13 starting-hand chart hold?',
    o: ['169', '1,326', '52', '13'],
    x: 'Thirteen rows times thirteen columns gives 169 cells, and each cell groups every suit version of one hand.',
    w: { b: '1,326 counts every exact two-card combination; the chart groups them into 169 cells.', c: '52 is the number of cards in the deck.', d: '13 is the number of ranks along one side of the chart.' } },
  { p: '¿Cuántas clases de manos tiene la tabla de manos iniciales de 13 por 13?',
    o: ['169', '1,326', '52', '13'],
    x: 'Trece filas por trece columnas dan 169 casillas, y cada casilla agrupa todas las versiones de palo de una misma mano.',
    w: { b: '1,326 cuenta cada combinación exacta de dos cartas; la tabla las agrupa en 169 casillas.', c: '52 es el número de cartas de la baraja.', d: '13 es el número de rangos en un lado de la tabla.' } });

add('read-a-starting-hand-chart', 2, 'choice', { ans: 'a' },
  { p: 'The 13 pairs give 78 combos and the 78 suited hands give 312. How many combos come from the 78 offsuit hands?',
    o: ['936', '312', '78', '1,326'],
    x: 'Each offsuit hand has 12 combos, so 78 × 12 = 936. Add 78 + 312 + 936 and you reach all 1,326 starting hands.',
    w: { b: '312 is the suited total: 78 hands with 4 combos each.', c: '78 is the number of offsuit hands, not combos; each one has 12.', d: '1,326 is all three groups added together.' } },
  { p: 'Los 13 pares dan 78 combinaciones y las 78 manos suited dan 312. ¿Cuántas combinaciones salen de las 78 manos offsuit?',
    o: ['936', '312', '78', '1,326'],
    x: 'Cada mano offsuit tiene 12 combinaciones, así que 78 × 12 = 936. Suma 78 + 312 + 936 y llegas a las 1,326 manos iniciales.',
    w: { b: '312 es el total suited: 78 manos con 4 combinaciones cada una.', c: '78 es el número de manos offsuit, no de combinaciones; cada una tiene 12.', d: '1,326 es la suma de los tres grupos.' } });

add('read-a-starting-hand-chart', 3, 'choice', { ans: 'a' },
  { p: 'Where does 76s sit on the chart, and how many combos does its cell hold?',
    o: ['Upper-right, 4 combos', 'Diagonal, 6 combos', 'Lower-left, 12 combos', 'Upper-right, 12 combos'],
    x: 'Suited non-pairs like 76s live above the diagonal, and each has only 4 combos, one per suit.',
    w: { b: 'The diagonal holds pocket pairs only, like 77 or 66.', c: 'Lower-left is for offsuit hands like 76o.', d: 'Right region, wrong count: a suited hand has one combo per suit, so 4.' } },
  { p: '¿Dónde está 76s en la tabla y cuántas combinaciones tiene su casilla?',
    o: ['Arriba a la derecha, 4 comb.', 'Diagonal, 6 comb.', 'Abajo a la izquierda, 12 comb.', 'Arriba a la derecha, 12 comb.'],
    x: 'Las manos suited que no son pares, como 76s, están encima de la diagonal, y cada una tiene solo 4 combinaciones, una por palo.',
    w: { b: 'La diagonal solo tiene pares de mano, como 77 o 66.', c: 'Abajo a la izquierda están las offsuit, como 76o.', d: 'Zona correcta, cuenta equivocada: una mano suited tiene una combinación por palo, es decir 4.' } });

add('read-a-starting-hand-chart', 4, 'order', { ans: ['b', 'c', 'a'] },
  { p: 'Order these chart cells from fewest combos to most.',
    o: ['AKo', 'AKs', '88'],
    x: 'AKs has 4 combos, a pair like 88 has 6, and AKo has 12, three times its suited version.' },
  { p: 'Ordena estas casillas de menos combinaciones a más.',
    o: ['AKo', 'AKs', '88'],
    x: 'AKs tiene 4 combinaciones, un par como 88 tiene 6 y AKo tiene 12, el triple que su versión suited.' });

add('read-a-starting-hand-chart', 5, 'multi', { ans: ['a', 'b', 'c'] },
  { p: 'Tap every hand found in the strong upper-left corner of the chart.',
    o: ['AA', 'KK', 'AKo', 'A2s', '72o', '22'],
    x: 'The upper-left corner holds AA, KK, QQ, AKs and AKo. A2s sits at the far right of the top row, and 22 at the bottom of the diagonal.',
    w: { d: 'A2s keeps the ace but sits at the far right of the top row, where the kicker is lowest.', e: '72o is deep in the lower-left, far from the strong corner.', f: '22 is the last pair at the bottom of the diagonal.' } },
  { p: 'Toca cada mano que está en la fuerte esquina superior izquierda de la tabla.',
    o: ['AA', 'KK', 'AKo', 'A2s', '72o', '22'],
    x: 'La esquina superior izquierda reúne AA, KK, QQ, AKs y AKo. A2s está al final de la fila superior y 22 al final de la diagonal.',
    w: { d: 'A2s conserva el as, pero está al final de la fila superior, donde el kicker es el más bajo.', e: '72o está muy abajo a la izquierda, lejos de la esquina fuerte.', f: '22 es el último par, al final de la diagonal.' } });

add('read-a-starting-hand-chart', 6, 'truefalse', { ans: 't' },
  { p: 'On a starting-hand chart, a range is simply the group of shaded cells.',
    x: 'A range is every hand you would play a certain way in a certain spot, and a chart shows it as the shaded cells.' },
  { p: 'En una tabla de manos iniciales, un rango es simplemente el grupo de casillas sombreadas.',
    x: 'Un rango son todas las manos que jugarías de cierta manera en cierta situación, y la tabla lo muestra como las casillas sombreadas.' });

add('read-a-starting-hand-chart', 7, 'choice', { ans: 'a' },
  { p: 'Which single cell widens your range the most if you add it?',
    o: ['K9o', 'K9s', '98s', '55'],
    x: 'Offsuit cells hold 12 combos each, so adding K9o grows your range three times as fast as a suited cell.',
    w: { b: 'K9s adds only 4 combos, one per suit.', c: '98s is suited, so it adds just 4 combos.', d: 'A pocket pair adds 6 combos, fewer than an offsuit cell.' } },
  { p: '¿Qué casilla amplía más tu rango si la añades?',
    o: ['K9o', 'K9s', '98s', '55'],
    x: 'Cada casilla offsuit tiene 12 combinaciones, así que añadir K9o amplía tu rango el triple de rápido que una casilla suited.',
    w: { b: 'K9s añade solo 4 combinaciones, una por palo.', c: '98s es suited, así que solo añade 4 combinaciones.', d: 'Un par de mano añade 6 combinaciones, menos que una casilla offsuit.' } });

add('read-a-starting-hand-chart', 8, 'choice', { ans: 'a' },
  { p: 'Read row K, column A, below the diagonal. Which hand is it?',
    o: ['AKo', 'AKs', 'KK', 'AA'],
    x: 'Below the diagonal means offsuit, so row K, column A is AKo. Row A, column K above the diagonal is AKs.',
    w: { b: 'AKs is row A, column K, above the diagonal.', c: 'KK sits on the diagonal where row K meets column K.', d: 'AA is the top-left cell of the diagonal.' } },
  { p: 'Lee la fila K, columna A, debajo de la diagonal. ¿Qué mano es?',
    o: ['AKo', 'AKs', 'KK', 'AA'],
    x: 'Debajo de la diagonal significa offsuit, así que fila K, columna A es AKo. Fila A, columna K encima de la diagonal es AKs.',
    w: { b: 'AKs es fila A, columna K, encima de la diagonal.', c: 'KK está en la diagonal, donde se cruzan la fila K y la columna K.', d: 'AA es la casilla superior izquierda de la diagonal.' } });

add('read-a-starting-hand-chart', 9, 'scenario', { ans: 'c', sc: { heroCards: ['As', 'Kd'], board: ['Ah', '7c', '2d'] } },
  { p: 'You hold A♠ and the A♥ is on the board. How many combos of AA can your opponent still hold?',
    o: ['6', '3', '1', '0'],
    n: 'Two of the four aces are visible to you.',
    x: 'Only two aces remain unseen, and two cards make exactly 1 combination of AA.',
    w: { a: '6 is the full count when you can see no aces.', b: '3 combos remain when you see one ace; here you see two.', d: 'Two aces are still unseen, so one AA combo is possible.' } },
  { p: 'Tienes A♠ y el A♥ está en el tablero. ¿Cuántas combinaciones de AA puede tener todavía tu rival?',
    o: ['6', '3', '1', '0'],
    n: 'Ves dos de los cuatro ases.',
    x: 'Solo quedan dos ases sin ver, y dos cartas forman exactamente 1 combinación de AA.',
    w: { a: '6 es la cuenta completa cuando no ves ningún as.', b: 'Quedan 3 combinaciones cuando ves un as; aquí ves dos.', d: 'Todavía quedan dos ases sin ver, así que es posible una combinación de AA.' } });

add('read-a-starting-hand-chart', 10, 'choice', { ans: 'a' },
  { p: 'What is the fastest way to make reading a chart feel automatic?',
    o: ['Practice zones in the Matrix Lab', 'Memorize all 1,326 combos', 'Only read charts mid-hand'],
    x: 'Clicking zones in the 169-Hand Matrix Lab drills the diagonal, suited and offsuit regions until you read them at a glance.' },
  { p: '¿Cuál es la forma más rápida de que leer una tabla te salga automático?',
    o: ['Practicar zonas en el Matrix Lab', 'Memorizar las 1,326 combinaciones', 'Leer tablas solo durante la mano'],
    x: 'Marcar zonas en el 169-Hand Matrix Lab entrena la diagonal y las zonas suited y offsuit hasta que las lees de un vistazo.' });

add('read-a-starting-hand-chart', 11, 'multi', { ans: ['a', 'c', 'd'], cards: [['As', 'Kd'], ['Ah', 'Kh'], ['Kc', 'Ad'], ['Ac', 'Ks']] },
  { p: 'Tap every hand that belongs in the AKo cell.',
    o: ['A♠ K♦', 'A♥ K♥', 'K♣ A♦', 'A♣ K♠'],
    x: 'AKo means an ace and a king of different suits. A♥ K♥ shares one suit, so it lives in the separate AKs cell.',
    w: { b: 'Both cards are hearts, so this is AKs, a different cell.' } },
  { p: 'Toca cada mano que pertenece a la casilla AKo.',
    o: ['A♠ K♦', 'A♥ K♥', 'K♣ A♦', 'A♣ K♠'],
    x: 'AKo significa un as y un rey de palos distintos. A♥ K♥ comparte palo, así que va en la casilla separada de AKs.',
    w: { b: 'Las dos cartas son de corazones, así que es AKs, otra casilla.' } });

// ─── Lesson 3.1.2: The Five Playable Tiers ────────────────────────────────

add('compare-starting-hands', 0, 'multi', { ans: ['a', 'b', 'c', 'd'] },
  { p: 'Tap every feature that makes a starting hand stronger.',
    o: ['It is already a pair', 'High ranks', 'Close ranks', 'Matching suits', 'Low ranks far apart'],
    x: 'A pair is already made, high cards make strong pairs, and close ranks and matching suits help make straights and flushes.',
    w: { e: 'Low cards far apart, like seven-two, rarely make a strong pair, a straight or a flush.' } },
  { p: 'Toca cada rasgo que hace más fuerte una mano inicial.',
    o: ['Ya es un par', 'Rangos altos', 'Rangos cercanos', 'Palos iguales', 'Rangos bajos y separados'],
    x: 'Un par ya está hecho, las cartas altas forman pares fuertes, y los rangos cercanos y los palos iguales ayudan a formar escaleras y colores.',
    w: { e: 'Las cartas bajas y separadas, como siete-dos, rara vez forman un par fuerte, una escalera o un color.' } });

add('compare-starting-hands', 1, 'order', { ans: ['a', 'b', 'c'] },
  { p: 'Put the beginner preflop routine in order.',
    o: ['Check your seat at the table', 'Look at your two hole cards', 'Sort the hand into one of five tiers'],
    x: 'Find your position, look at your cards, then identify your hand tier.' },
  { p: 'Ordena la rutina de antes del flop para principiantes.',
    o: ['Mira tu asiento en la mesa', 'Mira tus dos cartas propias', 'Clasifica la mano en uno de los cinco niveles'],
    x: 'Identifica tu posición, mira tus cartas y clasifica tu mano.' });

add('compare-starting-hands', 10, 'multi', { ans: ['a', 'b', 'c'], sc: { position: 'UTG' } },
  { p: 'Under the gun at a six-player table, everyone else is still to act. Tap every hand you open.',
    o: ['A9s', '66', 'A5s', 'KTo', 'K8s'],
    x: 'Under the gun you open Tiers 1 and 2, the Tier 3 pairs and suited hands except K8s, and a few Tier 4 hands such as A5s.',
    w: { d: 'KTo is in Tier 3, but it is offsuit; offsuit Tier 3 hands wait for later seats.', e: 'K8s is the one Tier 3 suited hand left out under the gun.' } },
  { p: 'Under the gun en una mesa de seis jugadores, todos los demás aún deben actuar. Toca cada mano que abres.',
    o: ['A9s', '66', 'A5s', 'KTo', 'K8s'],
    x: 'Under the gun abres los Niveles 1 y 2, los pares y manos suited del Nivel 3 salvo K8s, y unas pocas manos del Nivel 4 como A5s.',
    w: { d: 'KTo es del Nivel 3, pero es offsuit; las manos offsuit del Nivel 3 esperan a asientos posteriores.', e: 'K8s es la única mano suited del Nivel 3 que queda fuera under the gun.' } });

add('compare-starting-hands', 2, 'truefalse', { ans: 'f' },
  { p: 'The bottom tier of starting hands is usually played from every seat.',
    x: 'Each tier has a job, and the bottom tier is usually folded.' },
  { p: 'El nivel más bajo de manos iniciales normalmente se juega desde cualquier asiento.',
    x: 'Cada nivel tiene una función, y el nivel más bajo normalmente se tira.' });

add('compare-starting-hands', 3, 'choice', { ans: 'c' },
  { p: 'A starting hand appears in none of the Tier 1 to 4 lists. Which tier is it?',
    o: ['Tier 3', 'Tier 4', 'Tier 5', 'No tier at all'],
    x: 'The Tier 1 to 4 lists are complete, so every hand not named there is Tier 5.' },
  { p: 'Una mano inicial no aparece en ninguna lista de los Niveles 1 a 4. ¿De qué nivel es?',
    o: ['Nivel 3', 'Nivel 4', 'Nivel 5', 'De ningún nivel'],
    x: 'Las listas de los Niveles 1 a 4 están completas, así que toda mano que no aparece ahí es Nivel 5.' });

add('compare-starting-hands', 4, 'multi', { ans: ['a', 'b', 'c', 'f'] },
  { p: 'Tap every hand included in the range JTs-76s.',
    o: ['T9s', '87s', '76s', 'J9s', '65s', '98s'],
    x: 'When both cards drop together, the dash walks a run of connectors: JTs, T9s, 98s, 87s and 76s.',
    w: { d: 'J9s has a gap; the run keeps both cards connected.', e: '65s is below 76s, the end of the range.' } },
  { p: 'Toca cada mano incluida en el rango JTs-76s.',
    o: ['T9s', '87s', '76s', 'J9s', '65s', '98s'],
    x: 'Cuando ambas cartas bajan juntas, el guion recorre una serie de conectores: JTs, T9s, 98s, 87s y 76s.',
    w: { d: 'J9s tiene un hueco; la serie mantiene las dos cartas conectadas.', e: '65s está por debajo de 76s, el final del rango.' } });

add('compare-starting-hands', 5, 'scenario', { ans: 'a', sc: { position: 'UTG', heroCards: ['Jh', 'Jc'] } },
  { p: 'You are first to act with J♥ J♣. What is your play?',
    o: ['Raise', 'Limp', 'Fold'],
    n: 'Every other player is still to act behind you.',
    x: 'JJ is Tier 1, a premium hand you raise from every seat.',
    w: { b: 'Tier 1 hands raise from every seat; they are glad to build big pots.', c: 'Folding a premium Tier 1 hand gives away one of your best starts.' } },
  { p: 'Eres el primero en hablar con J♥ J♣. ¿Qué haces?',
    o: ['Subir', 'Entrar de limp', 'Retirarte'],
    n: 'Todos los demás jugadores todavía hablan después de ti.',
    x: 'JJ es Nivel 1, una mano premium con la que subes desde cualquier asiento.',
    w: { b: 'Las manos de Nivel 1 suben desde cualquier asiento; les conviene construir botes grandes.', c: 'Tirar una mano premium de Nivel 1 regala uno de tus mejores comienzos.' } });

add('compare-starting-hands', 6, 'multi', { ans: ['a', 'b', 'c'] },
  { p: 'Tap every Tier 2 hand.',
    o: ['99', 'AJo', 'KTs', 'JJ', 'A9s', 'KJo'],
    x: 'Tier 2 is TT-88, AQs-ATs, KQs-KTs, QJs, QTs, JTs, AQo, AJo and KQo. JJ is Tier 1; A9s and KJo are Tier 3.',
    w: { d: 'JJ is a premium Tier 1 hand.', e: 'A9s falls just below AQs-ATs, so it is Tier 3.', f: 'KJo is not in the Tier 2 list; it is Tier 3.' } },
  { p: 'Toca cada mano de Nivel 2.',
    o: ['99', 'AJo', 'KTs', 'JJ', 'A9s', 'KJo'],
    x: 'El Nivel 2 es TT-88, AQs-ATs, KQs-KTs, QJs, QTs, JTs, AQo, AJo y KQo. JJ es Nivel 1; A9s y KJo son Nivel 3.',
    w: { d: 'JJ es una mano premium de Nivel 1.', e: 'A9s queda justo por debajo de AQs-ATs, así que es Nivel 3.', f: 'KJo no está en la lista del Nivel 2; es Nivel 3.' } });

add('compare-starting-hands', 7, 'scenario', { ans: 'a', sc: { position: 'CO', heroCards: ['Ad', '9c'] } },
  { p: 'Everyone folds to you in the cutoff with A♦ 9♣. Which tier is it, and what is the play?',
    o: ['Tier 3: open-raise', 'Tier 5: fold', 'Tier 1: limp to trap'],
    x: 'A9o is in Tier 3. The cutoff chart includes it when everyone folds to you.',
    w: { b: 'ATo-A8o are Tier 3, so A9o is a playable open here.', c: 'A9o is not premium, and limping to trap is not the plan for any tier.' } },
  { p: 'Todos se retiran hasta ti en el cutoff con A♦ 9♣. ¿De qué nivel es y qué haces?',
    o: ['Nivel 3: abrir subiendo', 'Nivel 5: retirarte', 'Nivel 1: limp para atrapar'],
    x: 'A9o es de Nivel 3. La tabla del cutoff la incluye cuando todos se retiran hasta ti.',
    w: { b: 'ATo-A8o son Nivel 3, así que A9o es una apertura jugable aquí.', c: 'A9o no es premium, y entrar de limp para atrapar no es el plan de ningún nivel.' } });

add('compare-starting-hands', 8, 'multi', { ans: ['a', 'b', 'c'] },
  { p: 'Tap every Tier 4 hand.',
    o: ['54s', 'K9o', '33', '77', '72o', 'AQs'],
    x: 'Tier 4 holds 55-22, small suited connectors like 54s and offsuit hands like K9o. 77 is Tier 3, AQs is Tier 2 and 72o is Tier 5.',
    w: { d: '77 is listed in Tier 3.', e: '72o is a Tier 5 fold.', f: 'AQs is a strong Tier 2 hand.' } },
  { p: 'Toca cada mano de Nivel 4.',
    o: ['54s', 'K9o', '33', '77', '72o', 'AQs'],
    x: 'El Nivel 4 incluye 55-22, conectores suited pequeños como 54s y manos offsuit como K9o. 77 es Nivel 3, AQs es Nivel 2 y 72o es Nivel 5.',
    w: { d: '77 aparece en el Nivel 3.', e: '72o es una retirada de Nivel 5.', f: 'AQs es una mano fuerte de Nivel 2.' } });

add('compare-starting-hands', 9, 'scenario', { ans: 'a', sc: { position: 'BB', heroCards: ['7c', '2d'] } },
  { p: 'Nobody raised and the action reaches you in the big blind with 7♣ 2♦. What is your play?',
    o: ['Check', 'Fold', 'Raise'],
    n: 'You can see the flop for free.',
    x: 'With 72o in the big blind and no raise to call, check and see the flop for free.',
    w: { b: 'Folding when checking costs nothing throws away a free flop.', c: 'Raising builds a pot with one of the weakest hands in the deck.' } },
  { p: 'Nadie subió y la acción te llega en la ciega grande con 7♣ 2♦. ¿Qué haces?',
    o: ['Pasar', 'Retirarte', 'Subir'],
    n: 'Puedes ver el flop gratis.',
    x: 'Con 72o en la ciega grande y sin subida, pasa para ver el flop gratis.',
    w: { b: 'Tirar la mano cuando pasar no cuesta nada desperdicia un flop gratis.', c: 'Subir construye un bote con una de las manos más débiles de la baraja.' } });

add('compare-starting-hands', 11, 'scenario', { ans: 'a', sc: { position: 'CO', heroCards: ['Qd', '4s'] } },
  { p: 'A player raises before you and you hold Q♦ 4♠. What is your play?',
    o: ['Fold', 'Call', 'Re-raise'],
    x: 'Q4o is Tier 5. Cutting out Tier 5 calls is one of the fastest ways to stop losing chips at low stakes.',
    w: { b: 'Calling with Tier 5 hands is exactly the leak this lesson cuts out.', c: 'Q4o is far too weak to re-raise a raiser.' } },
  { p: 'Un jugador sube antes que tú y tienes Q♦ 4♠. ¿Qué haces?',
    o: ['Retirarte', 'Igualar', 'Resubir'],
    x: 'Q4o es Nivel 5. Dejar de igualar con manos de Nivel 5 es una de las formas más rápidas de dejar de perder fichas en límites bajos.',
    w: { b: 'Igualar con manos de Nivel 5 es justo la fuga que esta lección elimina.', c: 'Q4o es demasiado débil para resubir a quien subió.' } });

add('compare-starting-hands', 12, 'order', { ans: ['b', 'c', 'a'], cards: [['7c', '2s'], ['Ah', 'Ad'], ['Kd', 'Qd']] },
  { p: 'Order these starting hands from strongest to weakest.',
    o: ['7♣ 2♠', 'A♥ A♦', 'K♦ Q♦'],
    x: 'Aces start with a made pair (Tier 1), KQs is Tier 2, and seven-two offsuit is Tier 5 and needs a lot of help.' },
  { p: 'Ordena estas manos iniciales de la más fuerte a la más débil.',
    o: ['7♣ 2♠', 'A♥ A♦', 'K♦ Q♦'],
    x: 'Los ases empiezan con un par hecho (Nivel 1), KQs es Nivel 2 y siete-dos offsuit es Nivel 5 y necesita mucha ayuda.' });

// ─── Lesson 3.1.3: Suitedness And Connectivity ────────────────────────────

add('connected-cards', 0, 'multi', { ans: ['a', 'b'], sc: { heroCards: ['8h', '7h'] } },
  { p: 'Which hands can you make using both the eight and seven of hearts?',
    o: ['A flush', 'A straight', 'A royal flush'],
    x: 'Matching suits can make a flush, and close ranks like eight and seven can make a straight.',
    w: { c: 'A royal flush is ten through ace of one suit, so an eight and a seven can never be part of it.' } },
  { p: '¿Qué manos puedes formar usando tanto el ocho como el siete de corazones?',
    o: ['Un color', 'Una escalera', 'Una escalera real'],
    x: 'Los palos iguales pueden formar un color, y los rangos cercanos como ocho y siete pueden formar una escalera.',
    w: { c: 'Una escalera real va del diez al as de un mismo palo, así que un ocho y un siete nunca forman parte de ella.' } });

add('connected-cards', 1, 'choice', { ans: 'a' },
  { p: 'Your equity is 30%. If ties are impossible, how many wins would you expect in 100 deals?',
    o: ['30', '70', '3'],
    x: 'With no ties, your equity equals your chance to win. Expect about 30 wins in 100 deals.',
    w: { b: '70 is how often the other hand wins.', c: '30% means 30 out of 100, not 3.' } },
  { p: 'Tienes un 30% de equity. Si no hay posibilidad de empate, ¿cuántas victorias esperas en 100 repartos?',
    o: ['30', '70', '3'],
    x: 'Sin empates, la equity equivale a la probabilidad de ganar. Esperas unas 30 victorias en 100 repartos.',
    w: { b: '70 es cuántas veces gana la otra mano.', c: '30% significa 30 de cada 100, no 3.' } });

add('connected-cards', 2, 'choice', { ans: 'a' },
  { p: 'About how much preflop equity does being suited add against a random hand?',
    o: ['About 2 to 3 percentage points', 'About 10 to 15 percentage points', 'It doubles your equity', 'Nothing at all'],
    x: 'Against a random hand, sharing a suit typically adds a few percentage points of equity.',
    w: { b: 'Compare both hands against a random opponent. The difference is usually much smaller than ten points.', c: 'Suits help, but nowhere near that much.', d: 'Being suited does add a little, about 2 to 3 points.' } },
  { p: '¿Cuánta equity antes del flop añade que la mano sea suited contra una mano al azar?',
    o: ['Cerca de 2 a 3 puntos', 'Cerca de 10 a 15 puntos', 'Duplica tu equity', 'Nada'],
    x: 'Contra una mano aleatoria, compartir palo suele sumar unos pocos puntos de equity.',
    w: { b: 'Compara ambas manos contra un rival aleatorio. La diferencia suele ser mucho menor que diez puntos.', c: 'El palo ayuda, pero ni de lejos tanto.', d: 'Ser suited sí añade algo, cerca de 2 a 3 puntos.' } });

add('connected-cards', 3, 'choice', { ans: 'a' },
  { p: 'With a suited hand, how often do you flop a completed flush?',
    o: ['Less than 1%', 'About 11%', 'About 35%', 'About 25%'],
    x: 'You flop a made flush only about 0.84% of the time. About 10.9% of flops give you a four-card flush draw instead.',
    w: { b: 'About 10.9% is how often you flop a flush draw, not a made flush.', c: '35% is the chance to finish a flopped flush draw by the river.' } },
  { p: 'Con una mano suited, ¿con qué frecuencia ligas un color completo en el flop?',
    o: ['Menos del 1%', 'Cerca del 11%', 'Cerca del 35%', 'Cerca del 25%'],
    x: 'Ligas un color hecho en el flop solo cerca del 0.84% de las veces. Cerca del 10.9% de los flops te dan un proyecto de color de cuatro cartas.',
    w: { b: 'Cerca del 10.9% es la frecuencia de ligar un proyecto de color, no un color hecho.', c: 'El 35% es la probabilidad de completar un proyecto de color en el turn o el river.' } });

add('connected-cards', 4, 'scenario', { ans: 'b', sc: { heroCards: ['Ah', '5h'], board: ['Kh', '9h', '2c'] } },
  { p: 'You flopped a flush draw (9 outs). How often will you complete it by the river?',
    o: ['19.1%', '35%', '50%', '9%'],
    x: 'A flopped flush draw gets there about 35% of the time by the river; the turn alone is 19.1%.',
    w: { a: '19.1% is the turn card alone; you see two more cards.', c: 'Even a 9-out draw misses most of the time.', d: '9 is your number of outs, not your percentage.' } },
  { p: 'Ligaste un proyecto de color en el flop (9 outs). ¿Con qué frecuencia lo completarás en el turn o el river?',
    o: ['19.1%', '35%', '50%', '9%'],
    x: 'Un proyecto de color en el flop se completa cerca del 35% de las veces en el turn o el river; solo en el turn es el 19.1%.',
    w: { a: 'El 19.1% es solo la carta del turn; ves dos cartas más.', c: 'Incluso un proyecto de 9 outs falla la mayoría de las veces.', d: '9 es tu número de outs, no tu porcentaje.' } });

add('connected-cards', 5, 'scenario', { ans: 'a', sc: { heroCards: ['8d', '7d'], board: ['Kd', '4s', '2c'] } },
  { p: 'You hold 8♦ 7♦ on K♦ 4♠ 2♣. What flush draw do you have?',
    o: ['Backdoor flush draw', 'Flush draw, 9 outs', 'Made flush', 'No flush chance'],
    x: 'Three cards of your suit after the flop is a backdoor flush draw: you need both the turn and the river to be diamonds.',
    w: { b: 'A 9-out flush draw needs four diamonds; you have three.', c: 'A made flush needs five diamonds.', d: 'Three diamonds still give you a backdoor chance.' } },
  { p: 'Tienes 8♦ 7♦ en K♦ 4♠ 2♣. ¿Qué proyecto de color tienes?',
    o: ['Proyecto de color backdoor', 'Proyecto de color, 9 outs', 'Color hecho', 'Sin opción de color'],
    x: 'Tres cartas de tu palo después del flop es un proyecto de color backdoor: necesitas que el turn y el river sean diamantes.',
    w: { b: 'Un proyecto de 9 outs necesita cuatro diamantes; tienes tres.', c: 'Un color hecho necesita cinco diamantes.', d: 'Tres diamantes todavía te dan una opción backdoor.' } });

add('connected-cards', 6, 'truefalse', { ans: 'f' },
  { p: 'With 7♣ 4♣, a completed flush is always safe to play for a big pot.',
    x: 'A low flush like 74s can lose a whole stack to a higher flush; A5s wins big pots because it makes the ace-high flush.' },
  { p: 'Con 7♣ 4♣, un color completo siempre es seguro para jugar un bote grande.',
    x: 'Un color bajo como 74s puede perder un stack entero contra un color más alto; A5s gana botes grandes porque forma el color al as.' });

add('connected-cards', 7, 'multi', { ans: ['a', 'b', 'c', 'd'], sc: { heroCards: ['9s', '8s'] },
  cards: [['Qd', 'Jc', 'Th'], ['7h', '6c', '5d'], ['Jd', 'Tc', '7c'], ['Td', '7d', '6h'], ['7s', '6d', '4h'], ['Kc', 'Qh', 'Jh']] },
  { p: 'You hold 9♠ 8♠. Tap every flop that gives you a made straight.',
    o: ['Q J T', '7 6 5', 'J T 7', 'T 7 6', '7 6 4', 'K Q J'],
    x: 'Connected 98 flops a straight on four rank combinations: Q-J-T, J-T-7, T-7-6 and 7-6-5.',
    w: { e: '7-6-4 needs a five to complete 5-6-7-8-9; it is only a draw.', f: 'K-Q-J needs a ten; you have a draw, not a straight.' } },
  { p: 'Tienes 9♠ 8♠. Toca cada flop que te da una escalera hecha.',
    o: ['Q J T', '7 6 5', 'J T 7', 'T 7 6', '7 6 4', 'K Q J'],
    x: 'El 98 conectado liga escalera en el flop con cuatro combinaciones de valores: Q-J-T, J-T-7, T-7-6 y 7-6-5.',
    w: { e: '7-6-4 necesita un cinco para completar 5-6-7-8-9; es solo un proyecto.', f: 'K-Q-J necesita un diez; tienes un proyecto, no una escalera.' } });

add('connected-cards', 8, 'choice', { ans: 'a' },
  { p: 'When do middle suited connectors like 8♣ 7♣ play best?',
    o: ['In position, 80BB+ deep', 'Out of position, 20BB deep', 'From the blinds, short-stacked'],
    x: 'T9s to 76s want position and deep stacks (80BB+) so a well-hidden straight or two pair can win a big pot.' },
  { p: '¿Cuándo rinden mejor los conectores suited medios como 8♣ 7♣?',
    o: ['En posición, con 80BB+', 'Fuera de posición, con 20BB', 'Desde las ciegas, con stack corto'],
    x: 'De T9s a 76s quieren posición y stacks profundos (80BB+) para que una escalera o un doble par bien escondidos ganen un bote grande.' });

add('connected-cards', 9, 'truefalse', { ans: 'f' },
  { p: '76s has more raw equity than KQo because it is suited and connected.',
    x: 'High cards still outrank connectivity: KQo has clearly more raw equity than 76s, even though 76s flops more straight draws.' },
  { p: '76s tiene más equity bruta que KQo porque es suited y conectada.',
    x: 'Las cartas altas siguen pesando más que la conexión: KQo tiene claramente más equity bruta que 76s, aunque 76s ligue más proyectos de escalera.' });

add('connected-cards', 10, 'scenario', { ans: 'a', sc: { position: 'CO', heroCards: ['9d', '3d'] } },
  { p: 'Everyone folds to you in the cutoff with 9♦ 3♦. What is your play?',
    o: ['Fold', 'Raise, it is suited', 'Limp'],
    x: 'No straight can use both the nine and the three. Fold from the cutoff.',
    w: { b: 'Being suited does not rescue 93s; a higher flush can beat you.', c: 'Limping lets other players enter cheaply while you hold a weak hand.' } },
  { p: 'Todos se retiran hasta ti en el cutoff con 9♦ 3♦. ¿Qué haces?',
    o: ['Retirarte', 'Subir, es suited', 'Entrar de limp'],
    x: 'Ninguna escalera puede incluir el nueve y el tres. Retírate desde el cutoff.',
    w: { b: 'Ser suited no salva a 93s; un color más alto puede ganarte.', c: 'Entrar de limp permite que otros vean el flop a bajo precio mientras tú juegas una mano débil.' } });

add('connected-cards', 11, 'multi', { ans: ['a', 'b'], sc: { heroCards: ['8h', '7h'] },
  cards: [['Tc', '9d', '6s'], ['Kh', '4h', '2h'], ['5c', '4d', '3s'], ['Ah', 'Qc', '3d']] },
  { p: 'You hold 8♥ 7♥. Tap every flop that gives you a straight or a flush.',
    o: ['T 9 6', 'K 4 2 of hearts', '5 4 3', 'A Q 3'],
    x: 'Six, nine and ten complete 6-7-8-9-T, and three more hearts complete your flush.',
    w: { c: '5-4-3 needs a six to finish a straight; it is only a draw.', d: 'One heart on the board is not enough for a flush.' } },
  { p: 'Tienes 8♥ 7♥. Toca cada flop que te da escalera o color.',
    o: ['T 9 6', 'K 4 2 de corazones', '5 4 3', 'A Q 3'],
    x: 'Seis, nueve y diez completan 6-7-8-9-T, y tres corazones más completan tu color.',
    w: { c: '5-4-3 necesita un seis para la escalera; es solo un proyecto.', d: 'Un solo corazón en el tablero no basta para el color.' } });

// ─── Lesson 3.1.4: Domination And Reverse Implied Odds ────────────────────

add('second-best-pair', 0, 'choice', { ans: 'a' },
  { p: 'Two players both pair the ace. What usually decides who wins?',
    o: ['The highest kicker that differs', 'Who bet first', 'The suit of each ace'],
    x: 'Compare kickers from highest to lowest. On A-9-3-2-8, the king in A-A-K-9-8 beats the nine in A-A-9-8-5.',
    w: { b: 'Betting order never decides a showdown; the best five cards do.', c: 'Suits never rank in Texas Hold’em, so one ace is as good as another.' } },
  { p: 'Dos jugadores emparejan el as. ¿Qué suele decidir quién gana?',
    o: ['El kicker más alto que sea distinto', 'Quién apostó primero', 'El palo de cada as'],
    x: 'Compara los kickers de mayor a menor. En A-9-3-2-8, el rey de A-A-K-9-8 supera al nueve de A-A-9-8-5.',
    w: { b: 'El orden de apuesta nunca decide un enfrentamiento; deciden las mejores cinco cartas.', c: 'Los palos nunca tienen rango en Texas Hold’em, así que un as vale lo mismo que otro.' } });

add('second-best-pair', 1, 'multi', { ans: ['a', 'b'] },
  { p: 'Tap every matchup where your hand is dominated.',
    o: ['Your AQ against their AK', 'Your K8 against their KJ', 'Your A5 against their KQ', 'Your QJ against their 88'],
    x: 'You are dominated when the other player shares your high card and holds a bigger kicker, like AQ against AK or K8 against KJ.',
    w: { c: 'They hold no ace, so your ace is the high card and you are not dominated.', d: 'Their pair is ahead, but domination means they share your high card with a better kicker.' } },
  { p: 'Toca cada enfrentamiento en el que tu mano está dominada.',
    o: ['Tu AQ contra su AK', 'Tu K8 contra su KJ', 'Tu A5 contra su KQ', 'Tu QJ contra su 88'],
    x: 'Estás dominado cuando el otro jugador comparte tu carta alta y tiene un kicker mayor, como AQ contra AK o K8 contra KJ.',
    w: { c: 'No tiene as, así que tu as es la carta alta y no estás dominado.', d: 'Su par va por delante, pero dominar significa compartir tu carta alta con un kicker mejor.' } });

add('second-best-pair', 2, 'scenario', { ans: 'a', sc: { heroCards: ['Ad', '5c'], villainCards: ['As', 'Qs'], board: ['Ac', '9d', '3s'] } },
  { p: 'Both hands are face up on this flop. How many turn cards put you in the lead?',
    o: ['3', '4', '9'],
    x: 'Only a five gives you two pair, aces and fives. One five is in your hand, so three fives remain.',
    w: { b: 'Four counts the five in your own hand; only three fives are still unseen.', c: 'Nine counts the nines and threes too, but those pair the board for both of you, so the queen still beats your five.' } },
  { p: 'Las dos manos están boca arriba en este flop. ¿Cuántas cartas del turn te ponen por delante?',
    o: ['3', '4', '9'],
    x: 'Solo un cinco te da doble pareja, ases y cincos. Un cinco está en tu mano, así que quedan tres cincos.',
    w: { b: 'Cuatro cuenta el cinco de tu propia mano; solo quedan tres cincos sin ver.', c: 'Nueve cuenta también los nueves y los treses, pero esas cartas emparejan el tablero para los dos, así que la reina sigue ganando a tu cinco.' } });

add('second-best-pair', 3, 'scenario', { ans: 'a', sc: { heroCards: ['Ad', '9c'], villainCards: ['As', 'Kh'], board: ['Ah', '7c', '2d'] } },
  { p: 'You called a raise with A♦ 9♣ and hit your ace. Your opponent holds A♠ K♥. What usually happens?',
    o: ['You lose a big pot', 'You win a big pot', 'You fold and lose little'],
    x: 'When you are dominated and hit your ace, top pair is hard to fold, so you often pay off a big pot to the better kicker.',
    w: { b: 'Their king kicker beats your nine; you are the one behind.', c: 'You only lose a small pot when you miss; hitting top pair keeps you in.' } },
  { p: 'Igualaste una subida con A♦ 9♣ y ligaste tu as. Tu rival tiene A♠ K♥. ¿Qué suele pasar?',
    o: ['Pierdes un bote grande', 'Ganas un bote grande', 'Te retiras y pierdes poco'],
    x: 'Cuando estás dominado y ligas tu as, es difícil tirar el par más alto, así que a menudo pagas un bote grande al mejor kicker.',
    w: { b: 'Su kicker rey supera a tu nueve; el que va por detrás eres tú.', c: 'Solo pierdes un bote pequeño cuando no ligas; ligar el par más alto te mantiene en la mano.' } });

add('second-best-pair', 4, 'scenario', { ans: 'a', sc: { heroCards: ['Ac', '5c'], villainCards: ['Ad', 'Qs'], board: ['Ah', '9c', '3d', '5s', 'Qh'] } },
  { p: 'The turn 5♠ gave you aces and fives. Then the river is the Q♥. Who wins?',
    o: ['Villain: aces and queens', 'You: aces and fives', 'Split pot'],
    x: 'The five put you ahead on the turn, but the river queen gives the other player two pair, aces and queens, which beats aces and fives.',
    w: { b: 'Aces and fives lose to the bigger two pair, aces and queens.', c: 'Both players have two pair, but the second pair differs, so nobody splits.' } },
  { p: 'El 5♠ del turn te dio ases y cincos. Luego el river es la Q♥. ¿Quién gana?',
    o: ['El rival: ases y damas', 'Tú: ases y cincos', 'Bote dividido'],
    x: 'El cinco te puso por delante en el turn, pero la dama del river le da al otro jugador doble par de ases y damas, que supera a ases y cincos.',
    w: { b: 'El doble par de ases y cincos pierde contra el doble par más alto, ases y damas.', c: 'Ambos tienen doble par, pero el segundo par es distinto, así que no se divide.' } });

add('second-best-pair', 5, 'choice', { ans: 'a' },
  { p: 'What are reverse implied odds?',
    o: ['Chips you lose with a second-best hand', 'Chips you win later when you hit', 'The price of a call versus the pot'],
    x: 'Implied odds are extra chips you win when you hit; reverse implied odds are the mirror: extra chips you lose with a good-looking second-best hand.',
    w: { b: 'That describes ordinary implied odds, the mirror image.' } },
  { p: '¿Qué son las probabilidades implícitas inversas?',
    o: ['Fichas que pierdes con la segunda mejor mano', 'Fichas que ganas después cuando ligas', 'El precio de igualar frente al bote'],
    x: 'Las probabilidades implícitas son fichas extra que ganas al ligar; las inversas son su reflejo: fichas extra que pierdes con una mano que parece buena pero es la segunda mejor.',
    w: { b: 'Eso describe las probabilidades implícitas normales, su reflejo.' } });

add('second-best-pair', 6, 'multi', { ans: ['a', 'b', 'c'] },
  { p: 'Facing an early raise, tap every hand with heavy reverse implied odds.',
    o: ['KTo', 'A4o', 'JTo', '55'],
    x: 'Offsuit broadways and weak offsuit aces can make expensive second-best pairs. With 55 you can often fold cheaply if you miss your set.',
    w: { d: 'With 55 you can win a big pot with a set. A higher set is possible, but uncommon.' } },
  { p: 'Frente a una subida temprana, toca cada mano con fuertes probabilidades implícitas inversas.',
    o: ['KTo', 'A4o', 'JTo', '55'],
    x: 'Las broadways offsuit y los ases débiles offsuit pueden ligar pares dominados. Con 55 suele costar poco retirarse si no ligas un trío.',
    w: { d: 'Con 55 puedes ganar un bote grande si ligas un trío. Es posible perder contra un trío mayor, aunque es poco frecuente.' } });

add('second-best-pair', 7, 'scenario', { ans: 'a', sc: { position: 'CO', heroCards: ['Kd', 'Js'] } },
  { p: 'The under-the-gun player raises and it folds to you with K♦ J♠. What is your play?',
    o: ['Fold', 'Call', 'Call and stack off on top pair'],
    x: 'Ask: "If I hit top pair, will I be happy playing a big pot?" Against an UTG raise KJo is a classic domination trap, so fold.',
    w: { b: 'Against an UTG range, your top pair often runs into AK or KQ.', c: 'Stacking off with a dominated top pair is how the big pots are lost.' } },
  { p: 'El jugador under the gun sube y todos se retiran hasta ti con K♦ J♠. ¿Qué haces?',
    o: ['Retirarte', 'Igualar', 'Igualar y jugarte el stack con par alto'],
    x: 'Pregúntate: «Si ligo el par más alto, ¿estaré contento jugando un bote grande?». Contra una subida de UTG, KJo es una trampa de dominación clásica, así que retírate.',
    w: { b: 'Contra un rango de UTG, tu par más alto suele chocar con AK o KQ.', c: 'Jugarte el stack con un par alto dominado es justo como se pierden los botes grandes.' } });

add('second-best-pair', 8, 'truefalse', { ans: 'f' },
  { p: 'With A♠ 5♦, three shared spades are enough to give you an ace-high flush.',
    x: 'With only one spade in hand you need four shared spades. A♠ 5♠ needs just three, which is part of why suited A-5 plays better.' },
  { p: 'Con A♠ 5♦, tres picas compartidas bastan para darte un color al as.',
    x: 'Con una sola pica en la mano necesitas cuatro picas compartidas. A♠ 5♠ solo necesita tres, parte de la razón por la que A-5 suited se juega mejor.' });

add('second-best-pair', 9, 'scenario', { ans: 'a', sc: { heroCards: ['Ac', '5d'], villainCards: ['As', 'Kh'], board: ['Ad', '9c', '3h', '2s', '8d'] } },
  { p: 'Showdown on A-9-3-2-8 with no flush possible. Who wins?',
    o: ['Villain, with the king kicker', 'You, the five plays', 'Split pot'],
    x: 'Both players have a pair of aces, so the next cards decide: their king beats your nine, the best card you have after the aces.',
    w: { b: 'Your five only plays as your last card: your best five is A-A-9-8-5 and theirs is A-A-K-9-8, so their king beats your nine.', c: 'The king kicker breaks the tie, so the pot is not split.' } },
  { p: 'Enfrentamiento en A-9-3-2-8 sin color posible. ¿Quién gana?',
    o: ['El rival, con el kicker rey', 'Tú, juega el cinco', 'Bote dividido'],
    x: 'Ambos tienen par de ases, así que deciden las siguientes cartas: su rey le gana a tu nueve, tu mejor carta después de los ases.',
    w: { b: 'Tu cinco solo juega como última carta: tus mejores cinco son A-A-9-8-5 y las suyas A-A-K-9-8, así que su rey le gana a tu nueve.', c: 'El kicker rey rompe el empate, así que el bote no se divide.' } });

// ─── Lesson 3.1.5: Preflop Discipline And VPIP ────────────────────────────

add('fold-and-wait', 0, 'multi', { ans: ['a', 'b', 'c', 'd'] },
  { p: 'Tap everything that shapes a fold before the flop.',
    o: ['Your cards', 'Your seat', 'Your stack', 'The action ahead of you', 'Whether you won the last hand'],
    x: 'Your cards, your seat, your stack and the action in front of you decide whether a hand is worth playing.',
    w: { e: 'The last hand has no effect on the cards you hold now.' } },
  { p: 'Toca todo lo que influye en retirarte antes del flop.',
    o: ['Tus cartas', 'Tu asiento', 'Tu stack', 'La acción antes que tú', 'Si ganaste la mano anterior'],
    x: 'Tus cartas, tu asiento, tu stack y la acción por delante deciden si vale la pena jugar una mano.',
    w: { e: 'La mano anterior no cambia nada de las cartas que tienes ahora.' } });

add('fold-and-wait', 1, 'multi', { ans: ['a', 'b'] },
  { p: 'Tap every action that counts toward your VPIP.',
    o: ['Calling a raise before the flop', 'Opening with a raise', 'Posting the big blind', 'Checking for free in the big blind', 'Folding before the flop'],
    x: 'VPIP counts the hands where you choose to put chips in before the flop, by calling or raising.',
    w: { c: 'Posting a blind is forced, not voluntary.', d: 'A free check puts no new chips in by choice.', e: 'Folding puts no chips in at all.' } },
  { p: 'Toca cada acción que cuenta para tu VPIP.',
    o: ['Igualar una subida antes del flop', 'Abrir con una subida', 'Poner la ciega grande', 'Pasar gratis en la ciega grande', 'Retirarte antes del flop'],
    x: 'El VPIP cuenta las manos en las que eliges poner fichas antes del flop, igualando o subiendo.',
    w: { c: 'Poner una ciega es obligatorio, no voluntario.', d: 'Pasar gratis no añade fichas por decisión propia.', e: 'Retirarte no pone ninguna ficha.' } });

add('fold-and-wait', 2, 'choice', { ans: 'a' },
  { p: 'What VPIP does a strong TAG player usually run at a 6-max table?',
    o: ['22% to 26%', '17% to 21%', '40% to 50%', '8% to 12%'],
    x: 'Strong TAGs play about 22% to 26% at 6-max and about 17% to 21% at 9-max, including calls and raises but excluding free checks.',
    w: { b: 'That is the full-ring 9-max range.', c: 'Playing that many hands pulls in lots of Tier 5 trash.', d: 'That is tighter than winning 6-max players need to be.' } },
  { p: '¿Qué VPIP suele tener un jugador TAG sólido en una mesa 6-max?',
    o: ['22% a 26%', '17% a 21%', '40% a 50%', '8% a 12%'],
    x: 'Los TAG sólidos juegan cerca del 22% al 26% en 6-max y cerca del 17% al 21% en 9-max, contando las igualadas y subidas pero excluyendo los pases gratuitos.',
    w: { b: 'Ese es el rango de mesa completa 9-max.', c: 'Jugar tantas manos mete mucha basura de Nivel 5.', d: 'Eso es más ajustado de lo que necesitan los ganadores en 6-max.' } });

add('fold-and-wait', 3, 'multi', { ans: ['a', 'b', 'c'] },
  { p: 'You act first at a six-player table. Which hands does the course chart fold?',
    o: ['J5o', 'Q7o', 'T7o', 'KQo', '99'],
    x: 'J5o, Q7o and T7o lose chips on average, so folding them is a good decision. KQo and 99 are strong Tier 2 hands.',
    w: { d: 'KQo is a Tier 2 hand you play.', e: '99 is a Tier 2 pair you play.' } },
  { p: 'Actúas primero en una mesa de seis. ¿Qué manos descarta la tabla del curso?',
    o: ['J5o', 'Q7o', 'T7o', 'KQo', '99'],
    x: 'J5o, Q7o y T7o pierden fichas en promedio, así que tirarlas es una buena decisión. KQo y 99 son manos fuertes de Nivel 2.',
    w: { d: 'KQo es una mano de Nivel 2 que juegas.', e: '99 es un par de Nivel 2 que juegas.' } });

add('fold-and-wait', 4, 'truefalse', { ans: 't' },
  { p: 'If you enter few pots, observant opponents may give your raises more credit.',
    x: 'A tight image can help a steal. It can also mean getting fewer calls with your best hands.' },
  { p: 'Si entras en pocos botes, los rivales atentos pueden dar más crédito a tus subidas.',
    x: 'Una imagen selectiva puede facilitar un robo. También puede hacer que te igualen menos cuando tengas una mano fuerte.' });

add('fold-and-wait', 5, 'scenario', { ans: 'a', sc: { position: 'UTG', heroCards: ['Th', '7c'] } },
  { p: 'You have folded four hands in a row and now hold T♥ 7♣. What do winning players do?',
    o: ['Fold and watch the table', 'Play it to stay involved', 'Limp in cheaply'],
    x: 'Boredom is not a reason to play T7o. Winning players fold it and use the time to gather free information.',
    w: { b: 'Inventing excuses to play T7o is the beginner mistake this page describes.', c: 'A cheap limp is still a voluntary chip on a losing hand.' } },
  { p: 'Ya tiraste cuatro manos seguidas y ahora tienes T♥ 7♣. ¿Qué hacen los jugadores ganadores?',
    o: ['Retirarse y observar la mesa', 'Jugarla para no aburrirse', 'Entrar de limp barato'],
    x: 'El aburrimiento no es razón para jugar T7o. Los ganadores la tiran y usan ese tiempo para reunir información gratis.',
    w: { b: 'Inventar excusas para jugar T7o es justo el error de principiante que describe la página.', c: 'Un limp barato sigue siendo una ficha voluntaria en una mano perdedora.' } });

add('fold-and-wait', 6, 'choice', { ans: 'a' },
  { p: 'You noticed a player who calls three streets with middle pair. How do you adjust later?',
    o: ['Value-bet more against them', 'Bluff them more often', 'Stop betting into them'],
    x: 'A player who calls too much is a calling station: bet your good hands for value because they keep paying.',
    w: { b: 'Players who call too often make bluffs less profitable.', c: 'Not betting wastes the value they hand you.' } },
  { p: 'Notaste a un jugador que iguala tres calles con un par medio. ¿Cómo te ajustas después?',
    o: ['Apostar más por valor contra él', 'Farolearle más a menudo', 'Dejar de apostarle'],
    x: 'Un jugador que iguala demasiado es una calling station: apuesta por valor con tus buenas manos porque te sigue pagando.',
    w: { b: 'Si un rival iguala demasiado, los faroles suelen ser menos rentables.', c: 'No apostar desperdicia el valor que te regalan.' } });

add('fold-and-wait', 7, 'multi', { ans: ['a', 'b'] },
  { p: 'Tap every good adjustment against a nit, a player who rarely raises without a strong hand.',
    o: ['Steal their blinds often', 'Fold easily when they raise', 'Call their raises lightly', 'Bluff them when they wake up'],
    x: 'Nits fold too much, so steal their blinds, and when they finally raise they usually have it, so let your marginal hands go.',
    w: { c: 'Their raises are strong; light calls lose chips.', d: 'When a nit wakes up with a raise, they rarely fold.' } },
  { p: 'Toca cada buen ajuste contra un nit, un jugador que casi nunca sube sin una mano fuerte.',
    o: ['Robarle las ciegas a menudo', 'Retirarte fácil cuando sube', 'Igualar sus subidas a la ligera', 'Farolearle cuando despierta'],
    x: 'Los nits se retiran demasiado, así que róbales las ciegas, y cuando por fin suben normalmente tienen mano, así que suelta tus manos marginales.',
    w: { c: 'Sus subidas son fuertes; igualar a la ligera pierde fichas.', d: 'Cuando un nit despierta con una subida, casi nunca se retira.' } });

add('fold-and-wait', 8, 'scenario', { ans: 'a', sc: { position: 'CO', heroCards: ['7d', '2c'] } },
  { p: 'A player raises before your turn and you hold 7♦ 2♣. What is your play?',
    o: ['Fold', 'Call', 'Re-raise'],
    x: 'Seven-two offsuit is a Tier 5 fold. Folding keeps your remaining chips for a better deal.',
    w: { b: 'Calling a raise with the weakest kind of hand bleeds chips.', c: 'A re-raise with 72o risks more chips with poor prospects when called.' } },
  { p: 'Un jugador sube antes de tu turno y tienes 7♦ 2♣. ¿Qué haces?',
    o: ['Retirarte', 'Igualar', 'Resubir'],
    x: 'Siete-dos offsuit es una retirada de Nivel 5. Retirarte guarda tus fichas restantes para un reparto mejor.',
    w: { b: 'Igualar una subida con la mano más débil desangra fichas.', c: 'Si te igualan la resubida con 72o, arriesgas más fichas con pocas posibilidades de ganar.' } });

// ─── Lesson 3.2.1: Raise Or Fold, Never Open-Limp ─────────────────────────

add('be-first-to-raise', 0, 'choice', { ans: 'a' },
  { p: 'Everyone folds to you. What does it mean that the pot is unopened?',
    o: ['Nobody has called or raised yet', 'Nobody has posted a blind yet', 'The flop has not been dealt yet'],
    x: 'Nobody has called or raised. Forced bets such as blinds and antes do not count as opening the pot.',
    w: { b: 'The blinds are always posted before the cards are dealt.', c: 'Every preflop pot comes before the flop; unopened means nobody has entered it.' } },
  { p: 'Todos se retiran hasta ti. ¿Qué significa que el bote no está abierto?',
    o: ['Nadie ha igualado ni subido todavía', 'Nadie ha puesto una ciega todavía', 'Aún no se ha repartido el flop'],
    x: 'Nadie ha igualado ni subido. Las apuestas obligatorias, como las ciegas y los antes, no cuentan como apertura.',
    w: { b: 'Las ciegas siempre se ponen antes de repartir las cartas.', c: 'Puede haber una subida antes del flop. En ese caso el bote ya está abierto.' } });

add('be-first-to-raise', 1, 'choice', { ans: 'a' },
  { p: 'Everyone folds to you and you just call the big blind. What is that play called?',
    o: ['An open-limp', 'A 3-bet', 'A raise first in'],
    x: 'Being the first player in by only calling 1BB is an open-limp.',
    w: { b: 'A 3-bet is a re-raise over an opening raise.', c: 'Raising first in means raising, not calling.' } },
  { p: 'Todos se retiran hasta ti y solo igualas la ciega grande. ¿Cómo se llama esa jugada?',
    o: ['Un open-limp', 'Un 3-bet', 'Una subida como primer jugador'],
    x: 'Ser el primer jugador en entrar igualando solo 1BB es un open-limp.',
    w: { b: 'Un 3-bet es una resubida sobre una subida de apertura.', c: 'Subir como primer jugador significa subir, no igualar.' } });

add('be-first-to-raise', 2, 'choice', { ans: 'a' },
  { p: 'Same idea with a bigger open: you risk 3BB to win the 1.5BB in the blinds. What fold rate breaks even?',
    o: ['66.7%', '62.5%', '50%', '33.3%'],
    x: 'Risk divided by risk plus the blinds: 3 / (3 + 1.5) = 3 / 4.5 = 66.7%. A bigger raise needs the blinds to fold more often.',
    w: { b: '62.5% is the price of a 2.5BB open; the bigger raise needs more folds.', c: 'Divide 3 by 4.5, not 1.5 by 3.', d: '33.3% is the blinds divided by the total; the break-even uses your risk on top.' } },
  { p: 'La misma idea con una apertura mayor: arriesgas 3BB para ganar las 1.5BB de las ciegas. ¿Qué porcentaje de retiradas te deja sin perder?',
    o: ['66.7%', '62.5%', '50%', '33.3%'],
    x: 'Riesgo dividido entre riesgo más ciegas: 3 / (3 + 1.5) = 3 / 4.5 = 66.7%. Una subida mayor necesita que las ciegas se retiren más a menudo.',
    w: { b: 'El 62.5% es el precio de una apertura de 2.5BB; la subida mayor necesita más retiradas.', c: 'Divide 3 entre 4.5, no 1.5 entre 3.', d: 'El 33.3% son las ciegas divididas entre el total; el punto de equilibrio pone tu riesgo arriba.' } });

add('be-first-to-raise', 3, 'truefalse', { ans: 'f' },
  { p: 'An open-limp can win the pot before the flop if everyone else folds.',
    x: 'The big blind can always check, so a limp has zero fold equity. Raising first in is what lets you win the blinds right now.' },
  { p: 'Un limp de apertura puede ganar el bote antes del flop si todos los demás se retiran.',
    x: 'La ciega grande siempre puede pasar, así que un limp no tiene fold equity. Subir primero es lo que te permite ganar las ciegas en ese momento.' });

add('be-first-to-raise', 4, 'choice', { ans: 'a' },
  { p: 'AJo has about 64% equity against one random hand. What is its equity against four random hands?',
    o: ['About 29%', 'About 50%', 'About 64%', 'About 10%'],
    x: 'Multiway equity collapses: AJo drops to about 29% against four random hands, which is why limping and inviting a crowd costs you.',
    w: { b: 'More opponents cut your share much further than that.', c: '64% is the heads-up figure against one hand.' } },
  { p: 'AJo tiene cerca del 64% de equity contra una mano al azar. ¿Cuánta equity tiene contra cuatro manos al azar?',
    o: ['Cerca del 29%', 'Cerca del 50%', 'Cerca del 64%', 'Cerca del 10%'],
    x: 'La equity se desploma en botes multijugador: AJo baja a cerca del 29% contra cuatro manos al azar, por eso entrar de limp e invitar a muchos te cuesta.',
    w: { b: 'Más rivales recortan tu parte mucho más que eso.', c: 'El 64% es la cifra contra una sola mano.' } });

add('be-first-to-raise', 5, 'choice', { ans: 'a' },
  { p: 'If you always raise your strongest hands, why is your open-limping range capped?',
    o: ['It is missing the strongest hands', 'It holds only premium hands', 'It is always all-in'],
    x: 'You would have raised your best hands, so a limp tells alert players your range lacks them, and they attack with isolation raises.',
    w: { b: 'It is the opposite: the premiums would have been raised.' } },
  { p: 'Si siempre subes tus mejores manos, ¿por qué queda limitado tu rango de limp de apertura?',
    o: ['Le faltan las manos más fuertes', 'Solo tiene manos premium', 'Siempre va all-in'],
    x: 'Con tus mejores manos habrías subido, así que un limp les dice a los jugadores atentos que tu rango no las tiene, y te atacan con subidas de aislamiento.',
    w: { b: 'Es al revés: con las premium habrías subido.' } });

add('be-first-to-raise', 6, 'choice', { ans: 'a' },
  { p: 'Which spot fits the advanced over-limp exception?',
    o: ['33 behind two limpers, no raise likely', 'AA first in, to be sneaky', 'KQs folded to you on the button', '72o behind one limper'],
    x: 'Calling after even one limper is an over-limp. With deep stacks, 33 can be a candidate behind two limpers if a raise is unlikely.',
    w: { b: 'Limping aces when first in is the classic backfire.', c: 'When it folds to you, raise or fold; KQs is a raise.', d: 'Fold 72o. It rarely makes a strong hand.' } },
  { p: '¿Qué situación encaja con la excepción avanzada del over-limp?',
    o: ['33 tras dos limpers, sin subida probable', 'AA primero, para disimular', 'KQs en el botón sin nadie dentro', '72o tras un limper'],
    x: 'Basta con igualar tras un limper para hacer over-limp. Con stacks profundos, 33 puede servir tras dos limpers si es poco probable que alguien suba.',
    w: { b: 'Entrar de limp con ases cuando eres el primero es el error clásico.', c: 'Cuando nadie entró antes, subes o te retiras; con KQs subes.', d: 'Retírate con 72o. Rara vez forma una mano fuerte.' } });

add('be-first-to-raise', 7, 'scenario', { ans: 'a', sc: { position: 'HJ', heroCards: ['Kh', 'Qh'] } },
  { p: 'Everyone folds to you in the hijack with K♥ Q♥. What is your play?',
    o: ['Raise', 'Limp', 'Fold'],
    x: 'First to enter the pot, use raise or fold. KQs is good enough to play, so it is good enough to raise.',
    w: { b: 'An open-limp gives up fold equity and the betting lead.', c: 'KQs is a strong Tier 2 hand; folding it first in throws away value.' } },
  { p: 'Todos se retiran hasta ti en el hijack con K♥ Q♥. ¿Qué haces?',
    o: ['Subir', 'Entrar de limp', 'Retirarte'],
    x: 'Si eres el primero en entrar, subes o te retiras. KQs es lo bastante buena para jugarla, así que es lo bastante buena para subir.',
    w: { b: 'Un limp de apertura renuncia a la fold equity y al liderazgo de las apuestas.', c: 'KQs es una mano fuerte de Nivel 2; tirarla cuando eres el primero desperdicia valor.' } });

add('be-first-to-raise', 8, 'truefalse', { ans: 't' },
  { p: 'Opening KQs, 88 and AA to the same size helps hide which hand you hold.',
    x: 'One open size for every playable hand disguises your strongest hands, while limping aces to be sneaky usually backfires.' },
  { p: 'Abrir KQs, 88 y AA con el mismo tamaño ayuda a ocultar qué mano tienes.',
    x: 'Un solo tamaño de apertura para todas tus manos jugables disfraza tus manos más fuertes, mientras que entrar de limp con ases para disimular suele salir mal.' });

add('be-first-to-raise', 9, 'multi', { ans: ['a', 'b'], sc: { heroCards: ['Qs', 'Qd'] } },
  { p: 'Everyone folds to you with two queens. Tap every reason to raise.',
    o: ['Builds a pot you often lead', 'Can win the blinds right away', 'Gives the big blind a free flop', 'Keeps the pot small'],
    x: 'A raise charges anyone who continues to put more chips into a pot you usually lead, and it can win the blinds on the spot.',
    w: { c: 'A raise does the opposite: the big blind must pay to see the flop.', d: 'With queens you want a bigger pot, not a smaller one.' } },
  { p: 'Todos se retiran hasta ti con dos damas. Toca cada razón para subir.',
    o: ['Construye un bote donde sueles ir delante', 'Puede ganar las ciegas al instante', 'Da un flop gratis a la ciega grande', 'Mantiene el bote pequeño'],
    x: 'Una subida obliga a quien quiera seguir a poner más fichas en un bote en el que normalmente vas por delante, y puede ganar las ciegas en el acto.',
    w: { c: 'Una subida hace lo contrario: la ciega grande debe pagar para ver el flop.', d: 'Con damas quieres un bote más grande, no más pequeño.' } });

// ─── Lesson 3.2.2: Under The Gun Opening Range ────────────────────────────

add('open-early-position', 0, 'choice', { ans: 'a' },
  { p: 'Why should you start with hands that can stand up to a raise when you sit in an early seat?',
    o: ['Many players behind you could hold a strong hand', 'Early seats are dealt weaker cards', 'You will act last after the flop'],
    x: 'With several players still to act, someone may wake up with a strong hand, so your hand needs to hold up against a raise.',
    w: { b: 'Cards are dealt at random; the risk comes from how many players are left.', c: 'An early seat usually acts first after the flop, not last.' } },
  { p: '¿Por qué debes empezar con manos que aguanten una subida cuando estás en un asiento temprano?',
    o: ['Muchos jugadores detrás pueden tener una mano fuerte', 'Los asientos tempranos reciben peores cartas', 'Actuarás último después del flop'],
    x: 'Con varios jugadores aún por actuar, alguno puede despertar con una mano fuerte, así que tu mano debe aguantar una subida.',
    w: { b: 'Las cartas se reparten al azar; el riesgo viene de cuántos jugadores quedan.', c: 'Un asiento temprano suele actuar primero después del flop, no último.' } });

add('open-early-position', 1, 'choice', { ans: 'a', sc: { position: 'UTG' } },
  { p: 'Under the gun at a 9-max table, how many players still act behind you?',
    o: ['8', '5', '2'],
    x: 'At a full 9-max table, all eight other players act after under the gun, which is why the range gets even tighter.',
    w: { b: 'Five players act behind under the gun at a 6-max table.', c: 'Only the two blinds act behind the button.' } },
  { p: 'Under the gun en una mesa 9-max, ¿cuántos jugadores actúan aún detrás de ti?',
    o: ['8', '5', '2'],
    x: 'En una mesa completa 9-max, los otros ocho jugadores actúan después de under the gun, por eso el rango se ajusta aún más.',
    w: { b: 'Cinco jugadores actúan detrás de under the gun en una mesa 6-max.', c: 'Solo las dos ciegas actúan detrás del botón.' } });

add('open-early-position', 2, 'choice', { ans: 'a', sc: { position: 'UTG' } },
  { p: 'You open under the gun and only the button calls. Who acts first on the flop?',
    o: ['You', 'The button'],
    x: 'The button acts last on every street after the flop, so you act first, out of position, with less information.',
    w: { b: 'The button always acts last after the flop; that is its big advantage.' } },
  { p: 'Abres under the gun y solo el botón iguala. ¿Quién actúa primero en el flop?',
    o: ['Tú', 'El botón'],
    x: 'El botón actúa último en cada calle después del flop, así que tú actúas primero, fuera de posición y con menos información.',
    w: { b: 'El botón siempre actúa último después del flop; esa es su gran ventaja.' } });

add('open-early-position', 3, 'multi', { ans: ['a', 'b', 'd'] },
  { p: 'Tap every hand in the 6-max UTG opening range.',
    o: ['55', 'A3s', 'KJo', 'T9s', 'ATo', '54s'],
    x: 'The 6-max UTG core holds pairs 55+, suited aces A9s-A2s and top suited connectors like T9s. KJo, ATo and 54s are not in it.',
    w: { c: 'Only AKo, AQo, AJo and KQo make the offsuit list.', e: 'ATo is not one of the offsuit high broadways UTG opens.', f: 'The suited connectors stop at 98s.' } },
  { p: 'Toca cada mano del rango de apertura UTG en 6-max.',
    o: ['55', 'A3s', 'KJo', 'T9s', 'ATo', '54s'],
    x: 'El núcleo UTG en 6-max tiene pares 55+, ases suited A9s-A2s y los mejores conectores suited como T9s. KJo, ATo y 54s no están.',
    w: { c: 'Solo AKo, AQo, AJo y KQo entran en la lista offsuit.', e: 'ATo no es una de las broadways altas offsuit que abre UTG.', f: 'Los conectores suited llegan solo hasta 98s.' } });

add('open-early-position', 4, 'scenario', { ans: 'a', sc: { position: 'UTG', heroCards: ['Ac', 'Jd'] } },
  { p: 'At a nine-handed table you are first to act with A♣ J♦. What is your play?',
    o: ['Fold', 'Raise', 'Limp'],
    n: 'Eight players act behind you.',
    x: 'AJo is in the 6-max UTG core, but at 9-max it is one of the hands you drop so your early opens hold up against eight players.',
    w: { b: 'At 9-max UTG, AJo is dropped from the core.', c: 'Never open-limp; if a hand is not a raise, it is a fold.' } },
  { p: 'En una mesa de nueve jugadores eres el primero en hablar con A♣ J♦. ¿Qué haces?',
    o: ['Retirarte', 'Subir', 'Entrar de limp'],
    n: 'Ocho jugadores hablan después de ti.',
    x: 'AJo está en el núcleo UTG de 6-max, pero en 9-max es una de las manos que quitas para que tus aperturas tempranas aguanten contra ocho jugadores.',
    w: { b: 'En 9-max desde UTG, AJo sale del núcleo.', c: 'Nunca abras de limp; si una mano no es para subir, se tira.' } });

add('open-early-position', 5, 'choice', { ans: 'a', cards: [['Ks', '7d', '2c'], ['8h', '7c', '6h'], ['5d', '4s', '3h']] },
  { p: 'Your tight UTG range does best on which flop?',
    o: ['K-7-2', '8-7-6', '5-4-3'],
    x: 'A tight UTG range is full of AA, KK, QQ, AK and AQ, so it hits high-card flops, and opponents respect your c-bets there.',
    w: { b: 'Low connected boards favor wider ranges with small connectors.', c: 'Very low boards miss most of your big cards.' } },
  { p: '¿En qué flop le va mejor a tu rango ajustado de UTG?',
    o: ['K-7-2', '8-7-6', '5-4-3'],
    x: 'Un rango UTG ajustado está lleno de AA, KK, QQ, AK y AQ, así que conecta con flops de cartas altas, y los rivales respetan ahí tus c-bets.',
    w: { b: 'Los tableros bajos y conectados favorecen rangos más amplios con conectores pequeños.', c: 'Los tableros muy bajos fallan a la mayoría de tus cartas grandes.' } });

add('open-early-position', 6, 'choice', { ans: 'a' },
  { p: 'Opening about 15% from UTG at 6-max means roughly how many of the 1,326 starting combos?',
    o: ['About 200', 'About 100', 'About 400', 'About 650'],
    x: '15% of 1,326 is about 199, so roughly 200 combos, mostly strong hands with big kickers.' },
  { p: 'Abrir cerca del 15% desde UTG en 6-max, ¿a cuántas de las 1,326 combinaciones iniciales equivale aproximadamente?',
    o: ['Cerca de 200', 'Cerca de 100', 'Cerca de 400', 'Cerca de 650'],
    x: 'El 15% de 1,326 es cerca de 199, así que aproximadamente 200 combinaciones, casi todas manos fuertes con kickers grandes.' });

add('open-early-position', 7, 'multi', { ans: ['a', 'b'], sc: { position: 'UTG', heroCards: ['Kd', 'Kc'] } },
  { p: 'You opened UTG with K♦ K♣ and the button 3-bets. Tap every play a strong core lets you make comfortably.',
    o: ['Call', '4-bet (re-raise)', 'Fold to be safe'],
    x: 'A strong UTG core gives you plenty of hands that can comfortably call or 4-bet a 3-bet without guessing.',
    w: { c: 'Kings are near the top of your range; folding them to a 3-bet gives up far too much.' } },
  { p: 'Abriste desde UTG con K♦ K♣ y el botón hace 3-bet. Toca cada jugada que un núcleo fuerte te permite hacer con comodidad.',
    o: ['Igualar', 'Hacer 4-bet (resubir)', 'Retirarte por seguridad'],
    x: 'Un núcleo UTG fuerte te da muchas manos que pueden igualar o hacer 4-bet con comodidad ante un 3-bet sin adivinar.',
    w: { c: 'Los reyes están en lo más alto de tu rango; tirarlos ante un 3-bet regala demasiado.' } });

add('open-early-position', 8, 'scenario', { ans: 'a', sc: { position: 'UTG', heroCards: ['Kd', '8s'] } },
  { p: 'From the earliest seat at a 6-max table you hold K♦ 8♠. What is your play?',
    o: ['Fold', 'Raise', 'Limp'],
    n: 'Five players act behind you.',
    x: 'K8o is not in the UTG range, and the five players behind you could easily hold a stronger king or a pair. Pass on it.',
    w: { b: 'K8o is far below the UTG core; it is often dominated when called.', c: 'Limping a weak hand from the first seat is never the plan.' } },
  { p: 'Desde el primer asiento de una mesa 6-max tienes K♦ 8♠. ¿Qué haces?',
    o: ['Retirarte', 'Subir', 'Entrar de limp'],
    n: 'Cinco jugadores hablan después de ti.',
    x: 'K8o no está en el rango de UTG, y los cinco jugadores detrás de ti podrían tener fácilmente un rey más fuerte o un par. Déjala pasar.',
    w: { b: 'K8o está muy por debajo del núcleo de UTG; cuando te igualan suele estar dominada.', c: 'Entrar de limp con una mano débil desde el primer asiento nunca es el plan.' } });

// ─── Lesson 3.2.3: Middle Position And The Hijack ─────────────────────────

add('open-middle-position', 0, 'choice', { ans: 'a' },
  { p: 'Why can you open more hands in middle position than under the gun?',
    o: ['Fewer players are left to act behind you', 'The blinds are bigger', 'You always act last after the flop'],
    x: 'Each seat closer to the button leaves fewer players who could wake up with a strong hand.',
    w: { b: 'The blinds are the same size from every seat.', c: 'Only the button is sure to act last after the flop.' } },
  { p: '¿Por qué puedes abrir más manos en posición media que under the gun?',
    o: ['Quedan menos jugadores por actuar detrás de ti', 'Las ciegas son mayores', 'Siempre actúas último después del flop'],
    x: 'Cada asiento más cerca del botón deja menos jugadores que puedan despertar con una mano fuerte.',
    w: { b: 'Las ciegas tienen el mismo tamaño desde cualquier asiento.', c: 'Solo el botón tiene asegurado actuar último después del flop.' } });

add('open-middle-position', 1, 'choice', { ans: 'a', sc: { position: 'HJ' } },
  { p: 'At a 6-max table, how many players act behind the hijack?',
    o: ['4', '2', '3', '5'],
    x: 'The hijack is two seats right of the button, so the cutoff, the button and both blinds act after it: four players.',
    w: { b: 'Two players, the blinds, act behind the button.', c: 'Three players act behind the cutoff.', d: 'Five players act behind under the gun.' } },
  { p: 'En una mesa 6-max, ¿cuántos jugadores actúan detrás del hijack?',
    o: ['4', '2', '3', '5'],
    x: 'El hijack está dos asientos a la derecha del botón, así que el cutoff, el botón y las dos ciegas actúan después: cuatro jugadores.',
    w: { b: 'Dos jugadores, las ciegas, actúan detrás del botón.', c: 'Tres jugadores actúan detrás del cutoff.', d: 'Cinco jugadores actúan detrás de under the gun.' } });

add('open-middle-position', 2, 'multi', { ans: ['a', 'b', 'c'], sc: { position: 'HJ' } },
  { p: 'Everyone folds to you in the hijack at 6-max. Tap every pair that is now an open.',
    o: ['55', '44', '33', '22'],
    x: 'You already open 55 and up from under the gun, and the hijack adds 44 and 33.',
    w: { d: '22 waits for the cutoff, or for very passive tables.' } },
  { p: 'Todos se retiran hasta ti en el hijack en 6-max. Toca cada par que ahora abres.',
    o: ['55', '44', '33', '22'],
    x: 'Ya abres 55 o más desde under the gun, y el hijack añade 44 y 33.',
    w: { d: '22 espera al cutoff, o a mesas muy pasivas.' } });

add('open-middle-position', 3, 'multi', { ans: ['a', 'b', 'c'] },
  { p: 'Tap every hand you unlock when widening from UTG toward the hijack.',
    o: ['K7s', '65s', 'J8s', 'K9o', '75s', 'A9o'],
    x: 'You add suited K8s, K7s, Q8s, J8s, T8s, the suited one-gapper 97s and the suited connectors 87s, 76s, 65s and 54s. K9o, 75s and A9o are not added.',
    w: { d: 'Weak offsuit kings like K9o stay in the fold pile.', e: '75s is not in the unlocked list.', f: 'Weaker offsuit aces A9o-A2o still fold.' } },
  { p: 'Toca cada mano que desbloqueas al ampliar desde UTG hacia el hijack.',
    o: ['K7s', '65s', 'J8s', 'K9o', '75s', 'A9o'],
    x: 'Añades K8s, K7s, Q8s, J8s y T8s suited, 97s con un hueco y los conectores 87s, 76s, 65s y 54s. K9o, 75s y A9o no se añaden.',
    w: { d: 'Los reyes offsuit débiles como K9o siguen en el montón para tirar.', e: '75s no está en la lista desbloqueada.', f: 'Los ases offsuit más débiles A9o-A2o se siguen tirando.' } });

add('open-middle-position', 4, 'scenario', { ans: 'a', sc: { position: 'HJ', heroCards: ['Ad', '9s'] } },
  { p: 'Everyone folds to you in the hijack with A♦ 9♠. What is your play?',
    o: ['Fold', 'Raise'],
    x: 'Only ATo, KJo and QJo join cautiously. Weaker offsuit aces, A9o down to A2o, stay in the fold pile.',
    w: { b: 'A9o is below ATo, the weakest offsuit ace you add here.' } },
  { p: 'Todos se retiran hasta ti en el hijack con A♦ 9♠. ¿Qué haces?',
    o: ['Retirarte', 'Subir'],
    x: 'Solo ATo, KJo y QJo se añaden con cautela. Los ases offsuit más débiles, de A9o a A2o, siguen en el montón para tirar.',
    w: { b: 'A9o está por debajo de ATo, el as offsuit más débil que añades aquí.' } });

add('open-middle-position', 5, 'choice', { ans: 'a' },
  { p: 'From UTG to the hijack, how many new suited hands and high offsuit broadways do you add?',
    o: ['10 suited, 3 offsuit', '3 suited, 10 offsuit', '5 suited, 5 offsuit'],
    x: 'You add 10 suited hands (K8s to 54s) alongside 44-33, and only three offsuit broadways: ATo, KJo and QJo.' },
  { p: 'De UTG al hijack, ¿cuántas manos suited nuevas y cuántas broadways altas offsuit añades?',
    o: ['10 suited, 3 offsuit', '3 suited, 10 offsuit', '5 suited, 5 offsuit'],
    x: 'Añades 10 manos suited (de K8s a 54s) junto con 44-33, y solo tres broadways offsuit: ATo, KJo y QJo.' });

add('open-middle-position', 6, 'truefalse', { ans: 'f' },
  { p: 'Adding one suited cell such as 76s adds 12 combos to your range.',
    x: 'A suited cell adds only 4 combos, and those hands keep winning chances through flush and straight draws.' },
  { p: 'Añadir una casilla suited como 76s suma 12 combinaciones a tu rango.',
    x: 'Una casilla suited añade solo 4 combinaciones, y esas manos conservan opciones de ganar gracias a los proyectos de color y de escalera.' });

add('open-middle-position', 7, 'scenario', { ans: 'a', sc: { position: 'HJ' } },
  { p: 'You are in the hijack. How wide should you open here?',
    o: ['Stay near 19%', 'Open the full 22%', 'Open about 45%'],
    n: 'The cutoff and button 3-bet aggressively.',
    x: 'Watch the players on your left: if CO and BTN 3-bet a lot, stay closer to about 19% from the hijack.',
    w: { b: 'The full 22% is for when CO and BTN are passive folders.', c: 'About 45% is a button range, not a hijack range.' } },
  { p: 'Estás en el hijack. ¿Con qué amplitud deberías abrir aquí?',
    o: ['Quedarte cerca del 19%', 'Abrir el 22% completo', 'Abrir cerca del 45%'],
    n: 'El cutoff y el botón hacen 3-bet de forma agresiva.',
    x: 'Observa a los jugadores a tu izquierda: si CO y BTN hacen mucho 3-bet, quédate más cerca del 19% desde el hijack.',
    w: { b: 'El 22% completo es para cuando CO y BTN son pasivos y se retiran mucho.', c: 'Cerca del 45% es un rango de botón, no de hijack.' } });

add('open-middle-position', 8, 'choice', { ans: 'a', sc: { position: 'HJ', heroCards: ['9h', '9c'] } },
  { p: 'Nine-handed, everyone folds to you in the hijack with 9♥ 9♣. How many players are left to act?',
    o: ['4', '8', '2', '6'],
    x: 'Behind the hijack sit the cutoff, button, small blind and big blind: four players, against eight when you open under the gun.',
    w: { b: 'Eight players act after you only when you are under the gun.' } },
  { p: 'En nueve jugadores, todos se retiran hasta ti en el hijack con 9♥ 9♣. ¿Cuántos jugadores quedan por hablar?',
    o: ['4', '8', '2', '6'],
    x: 'Detrás del hijack están el cutoff, el botón, la ciega pequeña y la ciega grande: cuatro jugadores, frente a ocho cuando abres under the gun.',
    w: { b: 'Ocho jugadores hablan después de ti solo cuando estás under the gun.' } });

// ─── Lesson 3.2.4: Cutoff And Button Opens ────────────────────────────────

add('open-late-position', 0, 'choice', { ans: 'a' },
  { p: 'Why do some hands you fold from an early seat become opens near the button?',
    o: ['You often act last after the flop', 'Late seats are dealt better cards', 'The blinds must call your raise'],
    x: 'Near the button few players are left behind you, and you often act last on every street after the flop.',
    w: { b: 'Cards are dealt at random to every seat.', c: 'The blinds can fold, call or raise as they like.' } },
  { p: '¿Por qué algunas manos que tiras desde un asiento temprano se abren cerca del botón?',
    o: ['A menudo actúas último después del flop', 'Los asientos tardíos reciben mejores cartas', 'Las ciegas deben igualar tu subida'],
    x: 'Cerca del botón quedan pocos jugadores detrás y a menudo actúas último en cada calle después del flop.',
    w: { b: 'Las cartas se reparten al azar en todos los asientos.', c: 'Las ciegas pueden retirarse, igualar o subir como quieran.' } });

add('open-late-position', 1, 'truefalse', { ans: 't', sc: { position: 'BTN' } },
  { p: 'If either blind calls your button open, you act last on the flop, turn and river.',
    x: 'The button acts after both blinds on every street after the flop.' },
  { p: 'Si cualquiera de las ciegas iguala tu apertura desde el botón, actúas último en el flop, el turn y el river.',
    x: 'El botón actúa después de las dos ciegas en cada calle después del flop.' });

add('open-late-position', 2, 'choice', { ans: 'a' },
  { p: 'What is a steal?',
    o: ['A late-position raise made mainly to win the blinds', 'An early raise with pocket aces', 'A call to see a cheap flop'],
    x: 'A steal is a raise from a late seat, such as the cutoff or button, whose main goal is to pick up the blinds.',
    w: { b: 'A steal comes from a late seat and aims at the blinds, not at playing a premium hand.', c: 'A steal is a raise, not a call.' } },
  { p: '¿Qué es un robo de ciegas?',
    o: ['Una subida desde posición tardía para ganar las ciegas', 'Una subida temprana con un par de ases', 'Un call para ver un flop barato'],
    x: 'Un robo es una subida desde un asiento tardío, como el cutoff o el botón, cuyo objetivo principal es llevarse las ciegas.',
    w: { b: 'Un robo sale de un asiento tardío y apunta a las ciegas, no a jugar una mano premium.', c: 'Un robo es una subida, no un call.' } });

add('open-late-position', 3, 'multi', { ans: ['a', 'b', 'c'], sc: { position: 'CO' } },
  { p: 'Everyone folds to you in the cutoff. Tap every hand in the cutoff list.',
    o: ['K5s', '22', 'A9o', 'A8o', 'K4s'],
    x: 'The cutoff opens all pairs, suited kings down to K5s, and offsuit aces down to A9o.',
    w: { d: 'Offsuit aces stop at A9o in the cutoff.', e: 'Suited kings stop at K5s in the cutoff.' } },
  { p: 'Todos se retiran hasta ti en el cutoff. Toca cada mano de la lista del cutoff.',
    o: ['K5s', '22', 'A9o', 'A8o', 'K4s'],
    x: 'El cutoff abre todos los pares, los reyes suited hasta K5s y los ases offsuit hasta A9o.',
    w: { d: 'Los ases offsuit llegan solo hasta A9o en el cutoff.', e: 'Los reyes suited llegan solo hasta K5s en el cutoff.' } });

add('open-late-position', 4, 'multi', { ans: ['a', 'b', 'c'] },
  { p: 'Tap every hand in the full button opening range.',
    o: ['Q4s', 'K9o', 'A2o', 'J5s', 'K8o', '63s'],
    x: 'The button opens suited queens to Q4s, offsuit kings to K9o and every offsuit ace. Suited jacks stop at J6s.',
    w: { d: 'Suited jacks go down to J6s, one step above J5s.', e: 'Offsuit kings run KQo-K9o, so K8o is out.', f: '63s is not among the listed connectors and gappers.' } },
  { p: 'Toca cada mano del rango completo de apertura desde el botón.',
    o: ['Q4s', 'K9o', 'A2o', 'J5s', 'K8o', '63s'],
    x: 'El botón abre damas suited hasta Q4s, reyes offsuit hasta K9o y todos los ases offsuit. Las jotas suited llegan hasta J6s.',
    w: { d: 'Las jotas suited bajan hasta J6s, un paso por encima de J5s.', e: 'Los reyes offsuit van de KQo a K9o, así que K8o queda fuera.', f: '63s no está entre los conectores y manos con hueco de la lista.' } });

add('open-late-position', 5, 'truefalse', { ans: 'f' },
  { p: 'Your button opening range is fixed and never depends on who sits in the blinds.',
    x: 'Your button range changes with the two players in the small blind and big blind.' },
  { p: 'Tu rango de apertura en el botón es fijo y nunca depende de quién está en las ciegas.',
    x: 'Tu rango en el botón cambia según los dos jugadores de la ciega pequeña y la ciega grande.' });

add('open-late-position', 6, 'scenario', { ans: 'a', sc: { position: 'BTN', heroCards: ['Qs', '9h'] } },
  { p: 'Folded to you on the button with Q♠ 9♥. What is your play?',
    o: ['Fold: trim weak offsuit hands', 'Raise: keep stealing', 'Limp'],
    n: 'Both blinds 3-bet a lot.',
    x: 'Against blinds who 3-bet often, trim the weakest offsuit hands like Q9o and keep your strong suited playables.',
    w: { b: 'Q9o is exactly the kind of offsuit hand you cut against aggressive blinds.', c: 'Limping is never the answer; it is raise or fold.' } },
  { p: 'Todos se retiran hasta ti en el botón con Q♠ 9♥. ¿Qué haces?',
    o: ['Retirarte: recortar offsuit débiles', 'Subir: seguir robando', 'Entrar de limp'],
    n: 'Las dos ciegas hacen mucho 3-bet.',
    x: 'Contra ciegas que hacen 3-bet a menudo, recorta las manos offsuit más débiles como Q9o y conserva tus manos suited jugables fuertes.',
    w: { b: 'Q9o es justo el tipo de mano offsuit que recortas contra ciegas agresivas.', c: 'Entrar de limp nunca es la respuesta; es subir o retirarte.' } });

add('open-late-position', 7, 'multi', { ans: ['a', 'b', 'c'], sc: { position: 'BTN' } },
  { p: 'Folded to you on the button against normal blinds. Tap every hand you should raise as a steal.',
    o: ['K5s', '86s', 'A8o', '72o', 'J3o'],
    x: 'Do not skip steals with K5s, 86s or A8o just because they are not premium; the button is your most profitable seat.',
    w: { d: '72o is not in the button range.', e: 'J3o is too weak even on the button.' } },
  { p: 'Todos se retiran hasta ti en el botón con ciegas normales. Toca cada mano con la que deberías subir para robar.',
    o: ['K5s', '86s', 'A8o', '72o', 'J3o'],
    x: 'No dejes pasar robos con K5s, 86s o A8o solo porque no son premium; el botón es tu asiento más rentable.',
    w: { d: '72o no está en el rango del botón.', e: 'J3o es demasiado débil incluso en el botón.' } });

add('open-late-position', 8, 'order', { ans: ['c', 'a', 'd', 'b'], sc: { position: 'BTN', heroCards: ['Ah', '7h'] } },
  { p: 'You hold A♥ 7♥ on the button. Put the hand in order.',
    o: ['You raise', 'You act on your plan', 'Everyone folds to you', 'A blind re-raises'],
    x: 'When it folds to you, raise with A7s, and plan in advance what you will do if a blind re-raises.' },
  { p: 'Tienes A♥ 7♥ en el botón. Ordena la mano.',
    o: ['Subes', 'Actúas según tu plan', 'Todos se retiran hasta ti', 'Una ciega resube'],
    x: 'Cuando todos se retiran hasta ti, sube con A7s y planea de antemano qué harás si una ciega resube.' });

// ─── Lesson 3.2.5: Open-Raise Sizing ──────────────────────────────────────

add('opening-size', 1, 'truefalse', { ans: 'f' },
  { p: 'Raising to 2BB with pocket eights but to 6BB with pocket aces is a good way to hide your hand.',
    x: 'Changing your size with hand strength is a sizing tell: alert players fold to your big raises and attack your small ones. Use the same size with every hand.' },
  { p: 'Subir a 2BB con un par de ochos pero a 6BB con un par de ases es una buena manera de esconder tu mano.',
    x: 'Cambiar el tamaño según la fuerza de la mano es una pista de tamaño: los jugadores atentos se retiran ante tus subidas grandes y atacan las pequeñas. Usa el mismo tamaño con todas las manos.' });

add('opening-size', 5, 'choice', { ans: 'a', sc: { position: 'SB' } },
  { p: 'Everyone folds to you in the small blind, you raise and the big blind calls. Who acts first on the flop?',
    o: ['You, in the small blind', 'The big blind'],
    x: 'The small blind acts first on every street after the flop, which is why it plays the hand out of position.',
    w: { b: 'The big blind acts after the small blind on every street after the flop.' } },
  { p: 'Todos se retiran hasta ti en la ciega pequeña, subes y la ciega grande iguala. ¿Quién actúa primero en el flop?',
    o: ['Tú, en la ciega pequeña', 'La ciega grande'],
    x: 'La ciega pequeña actúa primero en cada calle después del flop, por eso juega la mano fuera de posición.',
    w: { b: 'La ciega grande actúa después de la ciega pequeña en cada calle después del flop.' } });

add('opening-size', 0, 'choice', { ans: 'a' },
  { p: 'Blinds are 5 and 10. A raise to 25 is how many big blinds?',
    o: ['2.5BB', '25BB', '5BB', '1.5BB'],
    x: 'Measure an open in big blinds: 25 divided by the 10 big blind is 2.5BB.',
    w: { b: 'That counts chips, not big blinds; divide by the big blind of 10.', c: '5BB would be a raise to 50.' } },
  { p: 'Las ciegas son 5 y 10. ¿A cuántas ciegas grandes equivale una subida a 25?',
    o: ['2.5BB', '25BB', '5BB', '1.5BB'],
    x: 'Mide la apertura en ciegas grandes: 25 entre la ciega grande de 10 da 2.5BB.',
    w: { b: 'Eso cuenta fichas, no ciegas grandes; divide entre la ciega grande de 10.', c: '5BB sería una subida a 50.' } });

add('opening-size', 2, 'scenario', { ans: 'a', sc: { position: 'SB', heroCards: ['Ah', 'Td'] } },
  { p: 'Online 6-max, everyone folds to you in the small blind with A♥ T♦. What open size?',
    o: ['3BB', '2.5BB', '2BB', '5BB'],
    x: 'Online you open 2.5BB from every seat except the small blind, where 3BB stops the big blind from calling cheaply.',
    w: { b: '2.5BB is the standard everywhere except the small blind.', d: 'Far bigger than the standard; it risks too much with your whole range.' } },
  { p: 'Online en 6-max, todos se retiran hasta ti en la ciega pequeña con A♥ T♦. ¿Qué tamaño de apertura?',
    o: ['3BB', '2.5BB', '2BB', '5BB'],
    x: 'Online abres 2.5BB desde cualquier asiento salvo la ciega pequeña, donde 3BB evita que la ciega grande iguale barato.',
    w: { b: '2.5BB es el estándar en todos los asientos salvo la ciega pequeña.', d: 'Mucho más que el estándar; arriesga demasiado con todo tu rango.' } });

add('opening-size', 3, 'choice', { ans: 'b' },
  { p: 'Live cash game with blinds of 1 and 3, everyone folds to you. Which open fits the live standard?',
    o: ['Raise to 5', 'Raise to 10', 'Raise to 25'],
    x: 'Live players call wider, so open 3BB to 4BB: 9 to 12 chips with blinds of 1 and 3. A raise to 10 fits.',
    w: { a: 'With a big blind of 3, the minimum full opening raise is to 6. Only a short all-in can raise to 5.', c: '25 chips is over 8BB, well beyond the live standard.' } },
  { p: 'Partida de cash en vivo con ciegas de 1 y 3, todos se retiran hasta ti. ¿Qué apertura encaja con el estándar en vivo?',
    o: ['Subir a 5', 'Subir a 10', 'Subir a 25'],
    x: 'Los jugadores en vivo igualan más, así que abre de 3BB a 4BB: de 9 a 12 fichas con ciegas de 1 y 3. Subir a 10 encaja.',
    w: { a: 'Con una ciega grande de 3, la subida mínima completa es a 6. Solo puedes subir a 5 si vas all-in.', c: '25 fichas son más de 8BB, muy por encima del estándar en vivo.' } });

add('opening-size', 4, 'scenario', { ans: 'a', sc: { position: 'BTN', heroCards: ['Ad', 'Qc'] } },
  { p: 'Live game with blinds of 1 and 2: two players limp to you on the button. What isolation raise?',
    o: ['10 to 12 chips', '6 to 8 chips', '12 to 14 chips', '4 chips'],
    n: 'You are in position.',
    x: 'Standard open (6 to 8) plus 1BB per limper (4) gives 10 to 12 chips in position.',
    w: { b: 'That ignores the two limpers; add 2 chips for each.', c: 'The extra 2 chips are only for when you are out of position.', d: '4 chips is a minimum raise that invites everyone in.' } },
  { p: 'En vivo con ciegas de 1 y 2, dos jugadores entran de limp hasta ti en el botón. ¿Qué subida de aislamiento?',
    o: ['10 a 12 fichas', '6 a 8 fichas', '12 a 14 fichas', '4 fichas'],
    n: 'Estás en posición.',
    x: 'La apertura estándar (6 a 8) más 1BB por limper (4) da de 10 a 12 fichas en posición.',
    w: { b: 'Eso ignora a los dos limpers; suma 2 fichas por cada uno.', c: 'Las 2 fichas extra son solo para cuando estás fuera de posición.', d: '4 fichas es una subida mínima que invita a entrar a todos.' } });

add('opening-size', 6, 'choice', { ans: 'a' },
  { p: 'Everyone folds to you in the small blind. What is the simple beginner plan?',
    o: ['Raise 3BB or fold', 'Complete with most hands', 'Raise 2BB with 80% of hands'],
    x: 'Raise-or-fold from the small blind, about 35% to 40% of hands at 3BB, wins the blinds often and keeps postflop simple.',
    w: { b: 'Completing out of position is what this plan replaces.', c: 'Both the size and the width are off: 3BB with about 35% to 40%.' } },
  { p: 'Todos se retiran hasta ti en la ciega pequeña. ¿Cuál es el plan simple para principiantes?',
    o: ['Subir 3BB o retirarte', 'Completar con la mayoría', 'Subir 2BB con el 80%'],
    x: 'Subir o retirarte desde la ciega pequeña, cerca del 35% al 40% de las manos a 3BB, gana a menudo las ciegas y simplifica el juego postflop.',
    w: { b: 'Completar fuera de posición es justo lo que este plan reemplaza.', c: 'Fallan el tamaño y la amplitud: 3BB con cerca del 35% al 40%.' } });

add('opening-size', 7, 'truefalse', { ans: 't' },
  { p: 'You open a bit bigger from the small blind because the big blind will have position on you after the flop.',
    x: 'Opening 3BB instead of 2.5BB makes the big blind pay more for the positional edge they get after the flop.' },
  { p: 'Abres un poco más grande desde la ciega pequeña porque la ciega grande tendrá posición sobre ti después del flop.',
    x: 'Abrir a 3BB en vez de 2.5BB hace que la ciega grande pague más por la ventaja de posición que tendrá después del flop.' });

add('opening-size', 8, 'multi', { ans: ['a', 'b', 'c'], sc: { position: 'SB' } },
  { p: 'Everyone folds to you in the small blind. Tap every hand you should fold.',
    o: ['93o', 'J4o', 'K2o', 'AKo', '77'],
    x: 'Weak disconnected hands lose chips out of position even though completing costs only 0.5BB. Strong hands raise, always to the same size.',
    w: { d: 'AKo is a premium raise.', e: '77 is a clear raise from the small blind.' } },
  { p: 'Todos se retiran hasta ti en la ciega pequeña. Toca cada mano que deberías tirar.',
    o: ['93o', 'J4o', 'K2o', 'AKo', '77'],
    x: 'Las manos débiles y desconectadas pierden fichas fuera de posición aunque completar cueste solo 0.5BB. Las manos fuertes suben, siempre con el mismo tamaño.',
    w: { d: 'AKo es una subida premium.', e: '77 es una subida clara desde la ciega pequeña.' } });

add('opening-size', 9, 'choice', { ans: 'a' },
  { p: 'Blinds are 1 and 2 and you want to open to 3BB. What do you announce?',
    o: ['"Raise to six"', '"Raise three"', '"Raise to three"', '"Raise by six"'],
    x: '3BB at a 2 big blind is 6 chips. Announcing the total, "raise to six", tells the table the exact price.',
    w: { b: 'An unclear amount can be ruled as something you did not intend; say the total.', c: 'Three chips is 1.5BB, not 3BB.', d: 'Raising by six would make it 8 chips, not 6.' } },
  { p: 'Las ciegas son 1 y 2 y quieres abrir a 3BB. ¿Qué anuncias?',
    o: ['«Subo a seis»', '«Subo tres»', '«Subo a tres»', '«Subo seis más»'],
    x: '3BB con una ciega grande de 2 son 6 fichas. Anunciar el total, «subo a seis», le dice a la mesa el precio exacto.',
    w: { b: 'Una cantidad poco clara puede interpretarse distinto a lo que querías; di el total.', c: 'Tres fichas son 1.5BB, no 3BB.', d: 'Subir seis más daría 8 fichas, no 6.' } });

// ─── Lesson 3.3.1: Facing A Raise, The Gap Concept ────────────────────────

add('face-an-opening-raise', 0, 'multi', { ans: ['a', 'b'] },
  { p: 'Someone raises before you. Tap the two questions to ask before you call.',
    o: ['How do my cards compare with the hands they might hold?', 'Who can still act after me?', 'Did I win the last pot?'],
    x: 'A raise shows strength, so compare your cards with the raiser’s likely hands and check who can still act behind you.',
    w: { c: 'The last pot has no effect on this decision.' } },
  { p: 'Alguien sube antes que tú. Toca las dos preguntas que debes hacerte antes de igualar.',
    o: ['¿Cómo se comparan mis cartas con las manos que puede tener?', '¿Quién puede actuar aún después de mí?', '¿Gané el bote anterior?'],
    x: 'Una subida muestra fuerza, así que compara tus cartas con las manos probables de quien sube y mira quién puede actuar aún detrás de ti.',
    w: { c: 'El bote anterior no influye en esta decisión.' } });

add('face-an-opening-raise', 1, 'scenario', { ans: 'a', sc: { position: 'CO', heroCards: ['Ad', 'Tc'] } },
  { p: 'Under the gun opens to 2.5BB. You are in the cutoff with A♦ T♣. What is your play?',
    o: ['Fold', 'Call', 'Re-raise'],
    x: 'You would open this hand when folded to you, but against a tight early raise it is usually behind, so you fold.',
    w: { b: 'The same hand you would open is too weak to call a tight early raise.', c: 'A re-raise puts many chips in with a hand that is usually behind a tight early range.' } },
  { p: 'Under the gun abre a 2.5BB. Estás en el cutoff con A♦ T♣. ¿Qué haces?',
    o: ['Retirarte', 'Igualar', 'Resubir'],
    x: 'Abrirías esta mano si todos se retiran hasta ti, pero contra una subida temprana y ajustada suele ir por detrás, así que te retiras.',
    w: { b: 'La misma mano que abrirías es demasiado débil para igualar una subida temprana y ajustada.', c: 'Resubir pone muchas fichas con una mano que suele ir por detrás de un rango temprano y ajustado.' } });

add('face-an-opening-raise', 2, 'choice', { ans: 'a' },
  { p: 'Outside the blinds you face a 3BB open. The pot before your call is 4.5BB (0.5 + 1 + 3). What equity do you need to call?',
    o: ['40%', '38.5%', '66.7%'],
    x: 'You call 3BB and the pot after your call is 4.5 + 3 = 7.5BB, so 3 / 7.5 = 40%.',
    w: { b: '38.5% is the price against a 2.5BB open.', c: '3 / 4.5 leaves your own call out of the pot after your call.' } },
  { p: 'Fuera de las ciegas enfrentas una apertura de 3BB. El bote antes de tu call es de 4.5BB (0.5 + 1 + 3). ¿Qué equity necesitas para igualar?',
    o: ['40%', '38.5%', '66.7%'],
    x: 'Igualas 3BB y el bote después de tu call es 4.5 + 3 = 7.5BB, así que 3 / 7.5 = 40%.',
    w: { b: 'El 38.5% es el precio contra una apertura de 2.5BB.', c: '3 / 4.5 deja tu propio call fuera del bote después de tu call.' } });

add('face-an-opening-raise', 3, 'truefalse', { ans: 'f' },
  { p: 'After you call a raise preflop, you can still win the pot right there if the raiser folds.',
    x: 'A call cannot force the raiser to fold. A later bet or raise could still win the pot without a showdown.' },
  { p: 'Después de igualar una subida preflop, todavía puedes ganar el bote ahí mismo si quien subió se retira.',
    x: 'Igualar no obliga a quien subió a retirarse. Una apuesta o subida posterior aún podría ganar el bote sin mostrar las cartas.' });

add('face-an-opening-raise', 4, 'multi', { ans: ['a', 'b', 'c'], sc: { heroCards: ['Ad', 'Tc'] } },
  { p: 'An UTG player raises and you hold A♦ T♣. Tap every hand in their range that has you well behind.',
    o: ['AK', 'AQ', 'QQ', '72o'],
    x: 'An UTG raise means a top 15% or so range, full of AK, AQ, AJ and big pairs that crush ATo.',
    w: { d: '72o is nowhere near a 15% UTG range.' } },
  { p: 'Un jugador de UTG sube y tienes A♦ T♣. Toca cada mano de su rango que te deja muy por detrás.',
    o: ['AK', 'AQ', 'QQ', '72o'],
    x: 'Una subida desde UTG significa un rango del 15% superior más o menos, lleno de AK, AQ, AJ y pares grandes que aplastan a ATo.',
    w: { d: '72o no está ni cerca de un rango UTG del 15%.' } });

add('face-an-opening-raise', 5, 'choice', { ans: 'a' },
  { p: 'The pot holds 40 including the bet, and you must call 10. What share must you win to break even?',
    o: ['20%', '25%', '10%', '40%'],
    x: 'Divide your call by the total pot after your call: 10 / (40 + 10) = 10 / 50 = 20%.',
    w: { b: 'That is 10 / 40; you forgot to add your own call to the pot.', d: '40% treats the pot as your price; divide your call, 10, by the final pot of 50.' } },
  { p: 'El bote tiene 40 contando la apuesta y debes igualar 10. ¿Qué parte debes ganar para no perder?',
    o: ['20%', '25%', '10%', '40%'],
    x: 'Divide tu call entre el bote total después de tu call: 10 / (40 + 10) = 10 / 50 = 20%.',
    w: { b: 'Eso es 10 / 40; olvidaste sumar tu propio call al bote.', d: 'El 40% toma el bote como tu precio; divide tu call, 10, entre el bote final de 50.' } });

add('face-an-opening-raise', 6, 'choice', { ans: 'a', sc: { position: 'BTN' }, cards: [['Ah', 'Jh'], ['Ad', 'Jc']] },
  { p: 'An early-position player raises and you are on the button. Which hand can sometimes continue?',
    o: ['A♥ J♥', 'A♦ J♣', 'Neither'],
    x: 'AJs holds up better than AJo: the flush chance adds equity when the ace or jack does not pair.',
    w: { b: 'AJo should fold to an early raise.', c: 'The suited version can sometimes continue in position.' } },
  { p: 'Un jugador en posición temprana sube y estás en el botón. ¿Qué mano puede seguir a veces?',
    o: ['A♥ J♥', 'A♦ J♣', 'Ninguna'],
    x: 'AJs aguanta mejor que AJo: la posibilidad de color añade equity cuando el as o la jota no emparejan.',
    w: { b: 'AJo debería retirarse ante una subida temprana.', c: 'La versión suited a veces puede seguir en posición.' } });

add('face-an-opening-raise', 7, 'scenario', { ans: 'a', sc: { position: 'BTN', heroCards: ['Qs', 'Jd'] } },
  { p: 'UTG opens and it folds to you on the button with Q♠ J♦. What is your play?',
    o: ['Fold', 'Cold call', 'Re-raise'],
    x: 'Against a 15% UTG open, hands like QJo, KJo, ATo and A9o make poor cold calls, even from the button.',
    w: { b: 'QJo is often dominated by the UTG range; it is a poor cold call.', c: 'QJo is not strong enough to re-raise a tight UTG range.' } },
  { p: 'UTG abre y todos se retiran hasta ti en el botón con Q♠ J♦. ¿Qué haces?',
    o: ['Retirarte', 'Igualar en frío', 'Resubir'],
    x: 'Contra una apertura del 15% desde UTG, manos como QJo, KJo, ATo y A9o son malos calls en frío, incluso desde el botón.',
    w: { b: 'QJo suele estar dominada por el rango de UTG; es un mal call en frío.', c: 'QJo no es lo bastante fuerte para resubir a un rango UTG ajustado.' } });

add('face-an-opening-raise', 8, 'choice', { ans: 'a' },
  { p: 'Which raise lets you defend the widest?',
    o: ['Button opens, you are in the BB', 'UTG opens, you are on the BTN', 'UTG opens, you are in the SB'],
    x: 'Always ask who raised. A button open of about 44% is weak and you get a discount in the big blind, so the gap shrinks a lot.',
    w: { b: 'An UTG raise means a strong range, so the gap is wide.', c: 'An UTG range is strong whatever seat you defend from.' } },
  { p: '¿Ante qué subida puedes defender con más amplitud?',
    o: ['Abre el botón, estás en la BB', 'Abre UTG, estás en el BTN', 'Abre UTG, estás en la SB'],
    x: 'Pregunta siempre quién subió. Una apertura del botón de cerca del 44% es débil y en la ciega grande recibes un descuento, así que la brecha se reduce mucho.',
    w: { b: 'Una subida de UTG significa un rango fuerte, así que la brecha es amplia.', c: 'Un rango de UTG es fuerte desde cualquier asiento que defiendas.' } });

add('face-an-opening-raise', 9, 'multi', { ans: ['a', 'b'] },
  { p: 'Tap every hand that suffers most from domination when you call a raise.',
    o: ['ATo', 'KJo', '66', '87s'],
    x: 'Hands that rely on high-card strength suffer most. Pocket pairs and suited connectors suffer less when deep and in position.',
    w: { c: 'Pairs aim to flop sets, so domination hurts them less.', d: 'Suited connectors aim for straights and flushes, not top pair.' } },
  { p: 'Toca cada mano que más sufre la dominación cuando igualas una subida.',
    o: ['ATo', 'KJo', '66', '87s'],
    x: 'Las manos que dependen de la fuerza de sus cartas altas son las que más sufren. Los pares y los conectores suited sufren menos con stacks profundos y posición.',
    w: { c: 'Los pares buscan ligar sets, así que la dominación les afecta menos.', d: 'Los conectores suited buscan escaleras y colores, no el par más alto.' } });

add('face-an-opening-raise', 10, 'multi', { ans: ['a', 'b'], sc: { heroCards: ['Kh', 'Jc'] },
  cards: [['As', 'Kd'], ['Kc', 'Qd'], ['Ts', '9s'], ['Ac', 'Qh']] },
  { p: 'Someone raises and you hold K♥ J♣. Tap every raiser hand that dominates you.',
    o: ['A♠ K♦', 'K♣ Q♦', 'T♠ 9♠', 'A♣ Q♥'],
    x: 'AK and KQ share your king with a better kicker, so when you pair the king you are still behind.',
    w: { c: 'T9s shares no card with you; KJ is ahead preflop.', d: 'AQ is ahead but shares no card, so it is not domination.' } },
  { p: 'Alguien sube y tienes K♥ J♣. Toca cada mano de quien subió que te domina.',
    o: ['A♠ K♦', 'K♣ Q♦', 'T♠ 9♠', 'A♣ Q♥'],
    x: 'AK y KQ comparten tu rey con un kicker mejor, así que cuando emparejas el rey sigues por detrás.',
    w: { c: 'T9s no comparte cartas contigo; KJ va por delante preflop.', d: 'AQ va por delante pero no comparte cartas, así que no es dominación.' } });

// ─── Lesson 3.3.2: The 3-Bet ──────────────────────────────────────────────

add('understand-a-re-raise', 1, 'choice', { ans: 'a' },
  { p: 'What is the main reason to 3-bet?',
    o: ['Value: more chips go in while you are usually ahead', 'To see the flop more cheaply', 'To make the opener fold every hand'],
    x: 'Your primary 3-bets are value hands: you build the pot while your hand is usually the best one.',
    w: { b: 'A 3-bet makes the pot bigger, not cheaper.', c: 'With value hands you are happy when the opener calls.' } },
  { p: '¿Cuál es la razón principal para hacer un 3-bet?',
    o: ['Valor: entran más fichas cuando sueles ir por delante', 'Ver el flop más barato', 'Que quien abrió se retire con cualquier mano'],
    x: 'Tus 3-bets principales son manos de valor: construyes el bote mientras tu mano suele ser la mejor.',
    w: { b: 'Un 3-bet hace el bote más grande, no más barato.', c: 'Con manos de valor te alegra que quien abrió iguale.' } });

add('understand-a-re-raise', 2, 'choice', { ans: 'a' },
  { p: 'A player opens to 3BB and you 3-bet in position. What size fits the 3x rule?',
    o: ['9BB', '6BB', '15BB', '3BB'],
    x: 'In position, 3-bet to about three times the open: 3 × 3BB = 9BB.',
    w: { b: '6BB is only twice the open, a cheap price for the opener.', c: '15BB is five times the open, far more than the standard.', d: '3BB just matches the open; that is a call, not a 3-bet.' } },
  { p: 'Un jugador abre a 3BB y haces un 3-bet en posición. ¿Qué tamaño encaja con la regla de 3x?',
    o: ['9BB', '6BB', '15BB', '3BB'],
    x: 'En posición, haz el 3-bet a unas tres veces la apertura: 3 × 3BB = 9BB.',
    w: { b: '6BB es solo el doble de la apertura, un precio barato para quien abrió.', c: '15BB es cinco veces la apertura, mucho más que el estándar.', d: '3BB solo iguala la apertura; eso es un call, no un 3-bet.' } });

add('understand-a-re-raise', 0, 'choice', { ans: 'a' },
  { p: 'A player opens with a raise and you raise again. What is your raise called?',
    o: ['A three-bet', 'A four-bet', 'An isolation raise', 'A cold call'],
    x: 'Raising an opening raise is a three-bet. With a strong hand you welcome a call; as a bluff you need folds.',
    w: { b: 'A four-bet re-raises a three-bet.', c: 'An isolation raise goes over limpers, not over a raise.', d: 'A cold call only matches the raise.' } },
  { p: 'Un jugador abre subiendo y tú vuelves a subir. ¿Cómo se llama tu subida?',
    o: ['Un three-bet', 'Un four-bet', 'Una subida de aislamiento', 'Un call en frío'],
    x: 'Subir sobre una subida de apertura es un three-bet. Con una mano fuerte te viene bien un call; como farol necesitas retiradas.',
    w: { b: 'Un four-bet resube un three-bet.', c: 'La subida de aislamiento va sobre limpers, no sobre una subida.', d: 'Un call en frío solo iguala la subida.' } });

add('understand-a-re-raise', 3, 'scenario', { ans: 'a', sc: { position: 'BB', heroCards: ['Qh', 'Qd'] } },
  { p: 'The cutoff opens to 3BB and you 3-bet for value from the big blind. What size?',
    o: ['12BB', '7.5BB', '6BB', '20BB'],
    n: 'You will be out of position after the flop.',
    x: 'Out of position, 3-bet to 4x the open: 4 times 3BB is 12BB, which denies cheap positional calls.',
    w: { b: '7.5BB is only 2.5x; out of position use 4x.', c: 'A raise to 6BB gives the opener a cheap call in position. The minimum here is 5BB.', d: '20BB is far beyond the 4x standard.' } },
  { p: 'El cutoff abre a 3BB y haces 3-bet por valor desde la ciega grande. ¿Qué tamaño?',
    o: ['12BB', '7.5BB', '6BB', '20BB'],
    n: 'Estarás fuera de posición después del flop.',
    x: 'Fuera de posición, haz 3-bet a 4x la apertura: 4 por 3BB son 12BB, lo que niega calls baratos con posición.',
    w: { b: '7.5BB es solo 2.5x; fuera de posición usa 4x.', c: 'Subir a 6BB permite igualar a bajo precio con posición. El mínimo aquí es 5BB.', d: '20BB está muy por encima del estándar de 4x.' } });

add('understand-a-re-raise', 4, 'choice', { ans: 'a', sc: { heroCards: ['Qs', 'Qc'] } },
  { p: 'Someone opens and you hold Q♠ Q♣ with players behind. Why 3-bet instead of calling?',
    o: ['To charge players behind', 'To see a free flop', 'To keep the pot small'],
    x: '3-betting QQ+ makes it expensive for players behind to come along, making a four-way flop less likely.',
    w: { b: 'Nothing about a 3-bet is free; you build the pot.', c: 'With queens you want the pot bigger and the field smaller.' } },
  { p: 'Alguien abre y tienes Q♠ Q♣ con jugadores detrás. ¿Por qué hacer 3-bet en vez de igualar?',
    o: ['Para cobrar a los de detrás', 'Para ver un flop gratis', 'Para mantener el bote pequeño'],
    x: 'Hacer 3-bet con QQ+ encarece la entrada a los jugadores detrás, lo que hace menos probable un flop entre cuatro.',
    w: { b: 'Un 3-bet no tiene nada de gratis; construyes el bote.', c: 'Con damas quieres un bote más grande y menos rivales.' } });

add('understand-a-re-raise', 5, 'truefalse', { ans: 't' },
  { p: 'If you only ever 3-bet AA, KK, QQ and AK, observant opponents can fold more medium hands against you.',
    x: 'A value-only 3-bet range is easy to read. Adding some light 3-bets can balance it and win the dead money already in the pot.' },
  { p: 'Si solo haces 3-bet con AA, KK, QQ y AK, los rivales atentos pueden retirarse con más manos medias.',
    x: 'Un rango de 3-bet solo de valor es fácil de leer. Añadir algunos 3-bets ligeros puede equilibrarlo y ganar el dinero muerto que ya está en el bote.' });

add('understand-a-re-raise', 6, 'scenario', { ans: 'a', sc: { heroCards: ['As', '5s'] } },
  { p: 'You hold A♠ 5♠. How many combos of AA can the opener still hold?',
    o: ['3', '6', '1', '4'],
    x: 'Your ace is a blocker: with only three aces left, AA drops from 6 combos to 3, cut in half.',
    w: { b: '6 is the count when you hold no ace.', c: '1 combo would need two aces to be visible.' } },
  { p: 'Tienes A♠ 5♠. ¿Cuántas combinaciones de AA puede tener todavía quien abrió?',
    o: ['3', '6', '1', '4'],
    x: 'Tu as es un bloqueador: con solo tres ases restantes, AA baja de 6 combinaciones a 3, la mitad.',
    w: { b: '6 es la cuenta cuando no tienes ningún as.', c: 'Para que quedara 1 combinación tendrías que ver dos ases.' } });

add('understand-a-re-raise', 7, 'choice', { ans: 'a', sc: { position: 'BB' }, cards: [['Ah', '4h'], ['8c', '3d'], ['Qs', '6d']] },
  { p: 'The button opens with a wide range. Which hand is the best light 3-bet?',
    o: ['A♥ 4♥', '8♣ 3♦', 'Q♠ 6♦'],
    x: 'Choose light 3-bets just below your calling range that carry an ace or king blocker and are suited, like A4s.',
    w: { b: 'No blocker, not suited and no playability: just fold.', c: 'Offsuit and no ace or king blocker; it plays badly when called.' } },
  { p: 'El botón abre con un rango amplio. ¿Cuál es la mejor mano para un 3-bet ligero?',
    o: ['A♥ 4♥', '8♣ 3♦', 'Q♠ 6♦'],
    x: 'Elige 3-bets ligeros justo por debajo de tu rango de call que lleven un as o un rey como bloqueador y sean suited, como A4s.',
    w: { b: 'Sin bloqueador, sin ser suited y sin jugabilidad: simplemente retírate.', c: 'Es offsuit y no tiene as ni rey como bloqueador; se juega mal si te igualan.' } });

add('understand-a-re-raise', 8, 'multi', { ans: ['a', 'b'] },
  { p: 'Tap every opponent you should avoid light 3-betting.',
    o: ['A very tight UTG nit', 'A station who never folds', 'A wide button opener', 'A loose cutoff opener'],
    x: 'A light 3-bet needs folds. Tight UTG nits hold strong ranges and calling stations rarely fold, so save your bluffs for wide late openers.',
    w: { c: 'Look for a wide button opener who also folds often to a 3-bet.', d: 'A loose cutoff opener who folds often to a 3-bet can be a good target.' } },
  { p: 'Toca cada rival contra el que deberías evitar el 3-bet ligero.',
    o: ['Un nit muy ajustado en UTG', 'Una station que nunca se retira', 'Quien abre amplio en el botón', 'Quien abre suelto en el cutoff'],
    x: 'Un 3-bet ligero necesita retiradas. Los nits de UTG tienen rangos fuertes y las calling stations rara vez se retiran, así que guarda tus faroles para quienes abren amplio en posición tardía.',
    w: { c: 'Busca a quien abre amplio desde el botón y suele retirarse ante un 3-bet.', d: 'Un rival que abre amplio desde el cutoff y se retira a menudo ante un 3-bet puede ser un buen objetivo.' } });

add('understand-a-re-raise', 9, 'order', { ans: ['c', 'a', 'b'], sc: { heroCards: ['Ac', 'Ad'] } },
  { p: 'Put the preflop action in order. The three-bet comes last.',
    o: ['Opponent raises to 6', 'You re-raise to 18', 'Big blind posts 2'],
    x: 'The big blind posts 2, the opener raises to 6, and your re-raise to 18 with aces is the three-bet.' },
  { p: 'Ordena la acción preflop. El three-bet va al final.',
    o: ['Un rival sube a 6', 'Tú resubes a 18', 'La ciega grande pone 2'],
    x: 'La ciega grande pone 2, quien abre sube a 6 y tu resubida a 18 con ases es el three-bet.' });

// ─── Lesson 3.3.3: Defending The Big Blind ────────────────────────────────

add('defend-the-big-blind', 1, 'choice', { ans: 'a', sc: { position: 'BB' } },
  { p: 'How much has the big blind already put in the pot before anyone acts?',
    o: ['1BB', '0.5BB', 'Nothing'],
    x: 'The big blind posts a forced 1BB before the cards are dealt, and that money already in the pot is the start of its discount.',
    w: { b: '0.5BB is the small blind.', c: 'The big blind is a forced bet posted before the deal.' } },
  { p: '¿Cuánto ha puesto ya la ciega grande en el bote antes de que nadie actúe?',
    o: ['1BB', '0.5BB', 'Nada'],
    x: 'La ciega grande pone 1BB obligatoria antes de repartir, y ese dinero que ya está en el bote es el comienzo de su descuento.',
    w: { b: '0.5BB es la ciega pequeña.', c: 'La ciega grande es una apuesta obligatoria que se pone antes del reparto.' } });

add('defend-the-big-blind', 2, 'choice', { ans: 'a', sc: { position: 'BB' } },
  { p: 'In the big blind you face a 3BB open and call 2BB more. The pot after your call is 6.5BB. What equity do you need?',
    o: ['30.8%', '27.3%', '46.2%'],
    x: 'You pay only the 2BB you have not posted: 2 / 6.5 = 30.8%.',
    w: { b: '27.3% is the price against a 2.5BB open.', c: '3 / 6.5 forgets that 1BB of the call is already in the pot.' } },
  { p: 'En la ciega grande enfrentas una apertura de 3BB e igualas 2BB más. El bote después de tu call es de 6.5BB. ¿Qué equity necesitas?',
    o: ['30.8%', '27.3%', '46.2%'],
    x: 'Solo pagas las 2BB que aún no pusiste: 2 / 6.5 = 30.8%.',
    w: { b: 'El 27.3% es el precio contra una apertura de 2.5BB.', c: '3 / 6.5 olvida que 1BB del call ya está en el bote.' } });

add('defend-the-big-blind', 6, 'truefalse', { ans: 't', sc: { position: 'BB' } },
  { p: 'Against the button, the big blind acts first after the flop and may have to fold a hand that would have won.',
    x: 'Out of position you see fewer cheap cards and fold some hands that would have won, so you keep less of your equity.' },
  { p: 'Contra el botón, la ciega grande actúa primero después del flop y puede tener que tirar una mano que habría ganado.',
    x: 'Fuera de posición ves menos cartas baratas y tiras algunas manos que habrían ganado, así que conservas menos de tu equity.' });

add('defend-the-big-blind', 0, 'scenario', { ans: 'a', sc: { position: 'BB', heroCards: ['8s', '7s'] } },
  { p: 'Blinds are 1 and 2. The button raises to 6. How many more chips do you need to call?',
    o: ['4', '6', '2', '8'],
    x: 'Your posted big blind of 2 already counts toward the call, so you need 6 minus 2, which is 4 more.',
    w: { b: '6 is the full raise; your posted 2 is already in.', c: '2 is what you posted, not what you still owe.' } },
  { p: 'Las ciegas son 1 y 2. El botón sube a 6. ¿Cuántas fichas más necesitas para igualar?',
    o: ['4', '6', '2', '8'],
    x: 'La ciega grande de 2 que pusiste ya cuenta para el call, así que necesitas 6 menos 2, es decir 4 más.',
    w: { b: '6 es la subida completa; tus 2 ya están puestas.', c: '2 es lo que pusiste, no lo que todavía debes.' } });

add('defend-the-big-blind', 3, 'choice', { ans: 'a', sc: { position: 'BB' } },
  { p: 'In the big blind facing a 2.5BB open, you call 1.5BB to win the 4BB in the pot. What equity do you need?',
    o: ['27.3%', '37.5%', '38.5%', '20%'],
    x: 'Call divided by pot after your call: 1.5 / (4 + 1.5) = 1.5 / 5.5 = 27.3%.',
    w: { b: 'That is 1.5 / 4; include your own call in the pot.', c: '38.5% is the price for a player who has no blind posted.' } },
  { p: 'En la ciega grande frente a una apertura de 2.5BB, igualas 1.5BB para ganar las 4BB del bote. ¿Qué equity necesitas?',
    o: ['27.3%', '37.5%', '38.5%', '20%'],
    x: 'Call entre bote después de tu call: 1.5 / (4 + 1.5) = 1.5 / 5.5 = 27.3%.',
    w: { b: 'Eso es 1.5 / 4; incluye tu propio call en el bote.', c: 'El 38.5% es el precio para un jugador sin ciega puesta.' } });

add('defend-the-big-blind', 4, 'scenario', { ans: 'a', sc: { position: 'CO' } },
  { p: 'You face a 2.5BB open with no blind posted. The pot holds 4BB. What equity do you need to call?',
    o: ['38.5%', '27.3%', '25%', '50%'],
    n: 'A 3-bet can still come from behind you.',
    x: 'You call the full 2.5BB into 4BB: 2.5 / 6.5 = 38.5%, and players behind can still 3-bet.',
    w: { b: '27.3% is the big blind price, where 1BB is already posted.' } },
  { p: 'Enfrentas una apertura de 2.5BB sin ciega puesta. El bote tiene 4BB. ¿Qué equity necesitas para igualar?',
    o: ['38.5%', '27.3%', '25%', '50%'],
    n: 'Todavía te puede llegar un 3-bet desde atrás.',
    x: 'Igualas las 2.5BB completas en un bote de 4BB: 2.5 / 6.5 = 38.5%, y los jugadores de detrás todavía pueden hacer 3-bet.',
    w: { b: 'El 27.3% es el precio de la ciega grande, que ya tiene 1BB puesta.' } });

add('defend-the-big-blind', 5, 'order', { ans: ['b', 'c', 'a'] },
  { p: 'Order these calls from the least equity needed to the most.',
    o: ['2.5BB open, no blind posted', 'BB vs a 2.5BB open', 'BB vs a 3BB open'],
    x: 'BB vs 2.5BB needs 27.3%, BB vs 3BB needs 2 / 6.5 = 30.8%, and calling 2.5BB with no blind posted needs 38.5%.' },
  { p: 'Ordena estos calls de menos equity necesaria a más.',
    o: ['Apertura de 2.5BB, sin ciega', 'BB vs apertura de 2.5BB', 'BB vs apertura de 3BB'],
    x: 'BB contra 2.5BB necesita 27.3%, BB contra 3BB necesita 2 / 6.5 = 30.8%, e igualar 2.5BB sin ciega puesta necesita 38.5%.' });

add('defend-the-big-blind', 7, 'multi', { ans: ['a', 'b', 'c', 'd'], sc: { position: 'BB' } },
  { p: 'The button opens wide to 2.5BB and the small blind folds. Which hands can you defend in the big blind?',
    o: ['76s', '86s', 'K7s', '44', 'J4o', 'T3o'],
    x: 'Defend hands that flop clean pairs, straights and flushes: suited connectors and gappers, suited kings and queens, and pocket pairs.',
    w: { e: 'J4o is disconnected and offsuit; keep folding it.', f: 'T3o is disconnected and offsuit; keep folding it.' } },
  { p: 'El botón abre amplio a 2.5BB y la ciega pequeña se retira. ¿Qué manos puedes defender en la ciega grande?',
    o: ['76s', '86s', 'K7s', '44', 'J4o', 'T3o'],
    x: 'Defiende con manos que ligan pares, escaleras y colores limpios: conectores y manos con hueco suited, reyes y damas suited, y pares de mano.',
    w: { e: 'J4o es desconectada y offsuit; sigue tirándola.', f: 'T3o es desconectada y offsuit; sigue tirándola.' } });

add('defend-the-big-blind', 8, 'truefalse', { ans: 'f' },
  { p: 'Against a wide button 2.5BB open, you should defend the big blind only with premium pairs.',
    x: 'Against a wide button open you defend broadly, about 45% to 55% between calls and 3-bets, including most suited cards and hands like T9o and 98o.' },
  { p: 'Contra una apertura amplia de 2.5BB desde el botón, deberías defender la ciega grande solo con pares premium.',
    x: 'Contra una apertura amplia del botón defiendes con amplitud, cerca del 45% al 55% entre calls y 3-bets, incluida la mayoría de las cartas suited y manos como T9o y 98o.' });

add('defend-the-big-blind', 9, 'scenario', { ans: 'a', sc: { position: 'BB', heroCards: ['Kc', 'Td'] } },
  { p: 'A tight UTG player opens to 3BB and it folds to you in the big blind with K♣ T♦. What is your play?',
    o: ['Fold', 'Call', '3-bet'],
    x: 'Against a tight UTG 3BB open, tighten a lot: fold offsuit hands like KTo, QTo and A9o.',
    w: { b: 'KTo is often dominated by a tight UTG range, even with the big blind discount.', c: 'KTo is not a value 3-bet against a strong range.' } },
  { p: 'Un jugador ajustado de UTG abre a 3BB y todos se retiran hasta ti en la ciega grande con K♣ T♦. ¿Qué haces?',
    o: ['Retirarte', 'Igualar', 'Hacer 3-bet'],
    x: 'Contra una apertura ajustada de 3BB desde UTG, ajusta mucho: tira manos offsuit como KTo, QTo y A9o.',
    w: { b: 'KTo suele estar dominada por un rango UTG ajustado, incluso con el descuento de la ciega grande.', c: 'KTo no es un 3-bet de valor contra un rango fuerte.' } });

add('defend-the-big-blind', 10, 'choice', { ans: 'a' },
  { p: 'The 1BB you posted in the big blind: whose chips are they now?',
    o: ['They belong to the pot', 'Still yours until the flop', 'Refunded if you fold'],
    x: 'That blind now belongs to the pot. Judge only the call in front of you and do not let sunk cost pull you into a call.',
    w: { b: 'Once posted, the blind is part of the pot.', c: 'Posted blinds are never refunded when you fold.' } },
  { p: 'La 1BB que pusiste en la ciega grande: ¿de quién son ahora esas fichas?',
    o: ['Pertenecen al bote', 'Siguen siendo tuyas hasta el flop', 'Te las devuelven si te retiras'],
    x: 'Esa ciega ahora pertenece al bote. Evalúa solo el call que tienes delante y no dejes que el costo hundido te arrastre a igualar.',
    w: { b: 'Una vez puesta, la ciega es parte del bote.', c: 'Las ciegas puestas nunca se devuelven al retirarte.' } });

add('defend-the-big-blind', 11, 'multi', { ans: ['a', 'b'], sc: { position: 'BB' } },
  { p: 'You posted 2 in the big blind and face a raise to 5. Tap every true statement.',
    o: ['You need 3 more to call', 'A player with nothing posted needs 5', 'You need 5 more to call', 'Your posted 2 no longer counts'],
    x: 'Your posted 2 counts toward the call, so you need 3 more, while a player who has posted nothing must put in all 5.',
    w: { c: 'Your 2 already counts; 5 minus 2 is 3.', d: 'Your posted blind counts toward the call.' } },
  { p: 'Pusiste 2 en la ciega grande y enfrentas una subida a 5. Toca cada afirmación verdadera.',
    o: ['Necesitas 3 más para igualar', 'Quien no puso nada necesita 5', 'Necesitas 5 más para igualar', 'Tus 2 puestas ya no cuentan'],
    x: 'Tus 2 puestas cuentan para el call, así que necesitas 3 más, mientras que un jugador que no ha puesto nada debe poner los 5.',
    w: { c: 'Tus 2 ya cuentan; 5 menos 2 son 3.', d: 'Tu ciega puesta cuenta para el call.' } });

// ─── Lesson 3.3.4: The Squeeze ────────────────────────────────────────────

add('raise-after-raise-and-call', 1, 'choice', { ans: 'a' },
  { p: 'The hijack opens to 3BB and the cutoff calls. Counting the blinds, how much is in the pot when it reaches you?',
    o: ['7.5BB', '6BB', '4.5BB', '9BB'],
    x: 'Add both bets and the blinds: 3 + 3 + 1.5 = 7.5BB of dead money in the middle.',
    w: { b: '6BB leaves out the 1.5BB already in the blinds.', c: '4.5BB counts only one of the two 3BB bets.', d: '9BB counts the 1.5BB of blinds twice.' } },
  { p: 'El hijack abre a 3BB y el cutoff iguala. Contando las ciegas, ¿cuánto hay en el bote cuando llega a ti?',
    o: ['7.5BB', '6BB', '4.5BB', '9BB'],
    x: 'Suma las dos apuestas y las ciegas: 3 + 3 + 1.5 = 7.5BB de dinero muerto en el centro.',
    w: { b: '6BB deja fuera las 1.5BB que ya están en las ciegas.', c: '4.5BB cuenta solo una de las dos apuestas de 3BB.', d: '9BB cuenta dos veces las 1.5BB de las ciegas.' } });

add('raise-after-raise-and-call', 2, 'choice', { ans: 'a' },
  { p: 'Why is the cutoff’s flat-call usually capped?',
    o: ['Most players would 3-bet AA, KK, QQ and AK', 'The cutoff has fewer chips', 'The cutoff can no longer raise in this hand'],
    x: 'Capped means the very best hands are usually missing from the range, because most players re-raise them.',
    w: { b: 'Capped describes the range of hands, not the stack.', c: 'The cutoff can still raise later; capped only means the strongest hands are rarely there.' } },
  { p: '¿Por qué el call del cutoff suele estar limitado?',
    o: ['La mayoría haría 3-bet con AA, KK, QQ y AK', 'El cutoff tiene menos fichas', 'El cutoff ya no puede subir en esta mano'],
    x: 'Limitado significa que las mejores manos suelen faltar en el rango, porque la mayoría de jugadores las resube.',
    w: { b: 'Limitado describe el rango de manos, no el stack.', c: 'El cutoff aún puede subir más adelante; limitado solo significa que las manos más fuertes rara vez están ahí.' } });

add('raise-after-raise-and-call', 0, 'choice', { ans: 'a' },
  { p: 'One player opens, another calls, and then you re-raise. What is this play called?',
    o: ['A squeeze', 'A four-bet', 'An isolation raise', 'A cold call'],
    x: 'A re-raise after an open and a call is a squeeze, and you must consider both opponents before committing chips.',
    w: { b: 'A four-bet re-raises a three-bet.', c: 'An isolation raise goes over limpers.', d: 'A cold call just matches the raise.' } },
  { p: 'Un jugador abre, otro iguala y luego tú resubes. ¿Cómo se llama esta jugada?',
    o: ['Un squeeze', 'Un four-bet', 'Una subida de aislamiento', 'Un call en frío'],
    x: 'Una resubida después de una apertura y un call es un squeeze, y debes tener en cuenta a ambos rivales antes de comprometer fichas.',
    w: { b: 'Un four-bet resube un three-bet.', c: 'La subida de aislamiento va sobre limpers.', d: 'Un call en frío solo iguala la subida.' } });

add('raise-after-raise-and-call', 3, 'truefalse', { ans: 't' },
  { p: 'To win a squeeze immediately, you need all remaining opponents to fold.',
    x: 'The opener and the caller both face your raise. Either can continue, as can any player still to act.' },
  { p: 'Para ganar un squeeze de inmediato, necesitas que se retiren todos los demás jugadores.',
    x: 'Tanto quien abrió como quien igualó pueden continuar. También pueden hacerlo quienes aún no han actuado.' });

add('raise-after-raise-and-call', 4, 'scenario', { ans: 'a', sc: { position: 'BTN' } },
  { p: 'The hijack opens to 2.5BB and the cutoff calls. You squeeze on the button. What size?',
    o: ['About 10-11BB', 'About 12-13BB', 'About 5BB', 'About 25BB'],
    n: 'You will be in position.',
    x: 'Squeeze to the standard 3-bet plus 2BB to 3BB per caller: about 10BB to 11BB in position.',
    w: { b: 'About 12BB to 13BB is the out-of-position size.', c: 'Too small: the caller and opener get a cheap price.', d: 'Far larger than the formula calls for.' } },
  { p: 'El hijack abre a 2.5BB y el cutoff iguala. Haces squeeze en el botón. ¿Qué tamaño?',
    o: ['Cerca de 10-11BB', 'Cerca de 12-13BB', 'Cerca de 5BB', 'Cerca de 25BB'],
    n: 'Estarás en posición.',
    x: 'Haz squeeze al 3-bet estándar más 2BB a 3BB por cada call: cerca de 10BB a 11BB en posición.',
    w: { b: 'Cerca de 12BB a 13BB es el tamaño fuera de posición.', c: 'Demasiado pequeño: quien abrió y quien igualó reciben un precio barato.', d: 'Mucho más de lo que pide la fórmula.' } });

add('raise-after-raise-and-call', 5, 'multi', { ans: ['a', 'b', 'c'] },
  { p: 'Tap every hand in the value squeeze core.',
    o: ['JJ', 'AQs', 'AKo', 'AJo', '99', 'KQo'],
    x: 'The value squeeze core is QQ+, AKs, AKo, JJ and AQs, widening to TT, AJs and KQs from the button against loose players.',
    w: { d: 'AJo is not in the core; only AJs joins in the wider version.', e: '99 is below even the wider TT addition.', f: 'Only suited KQs joins the wider version.' } },
  { p: 'Toca cada mano del núcleo de squeeze por valor.',
    o: ['JJ', 'AQs', 'AKo', 'AJo', '99', 'KQo'],
    x: 'El núcleo de squeeze por valor es QQ+, AKs, AKo, JJ y AQs, y se amplía con TT, AJs y KQs desde el botón contra jugadores sueltos.',
    w: { d: 'AJo no está en el núcleo; solo AJs entra en la versión amplia.', e: '99 está por debajo incluso del añadido de TT.', f: 'Solo KQs suited entra en la versión amplia.' } });

add('raise-after-raise-and-call', 6, 'multi', { ans: ['a', 'b', 'c'] },
  { p: 'Tap every good bluff or semi-bluff squeeze candidate.',
    o: ['A4s', 'KJs', 'QJs', 'J4o', '96o'],
    x: 'Suited aces (A5s-A2s, AJs, ATs) and suited broadways (KQs, KJs, QJs) block strong hands and play smoothly if called.',
    w: { d: 'J4o has no useful blocker and plays badly when called.', e: '96o is offsuit and weak; it is a fold.' } },
  { p: 'Toca cada buena candidata para un squeeze de farol o semifarol.',
    o: ['A4s', 'KJs', 'QJs', 'J4o', '96o'],
    x: 'Los ases suited (A5s-A2s, AJs, ATs) y las broadways suited (KQs, KJs, QJs) bloquean manos fuertes y se juegan con soltura si te igualan.',
    w: { d: 'J4o no tiene un bloqueador útil y se juega mal si te igualan.', e: '96o es offsuit y débil; se tira.' } });

add('raise-after-raise-and-call', 7, 'choice', { ans: 'a', sc: { position: 'BTN' }, cards: [['Js', 'Jh'], ['Ac', '5c'], ['Kd', 'Jd']] },
  { p: 'A tight UTG nit opens and a live calling station calls. Which hand still squeezes?',
    o: ['J♠ J♥', 'A♣ 5♣', 'K♦ J♦'],
    x: 'A squeeze bluff needs fold equity. Against a nit and a station, keep your squeeze range value-heavy: JJ+, AK and AQs.',
    w: { b: 'A5s is a bluff candidate, and bluffs fail when nobody folds.', c: 'KJs is a bluff squeeze; here keep it value only.' } },
  { p: 'Un nit ajustado abre desde UTG y una calling station en vivo iguala. ¿Qué mano sigue haciendo squeeze?',
    o: ['J♠ J♥', 'A♣ 5♣', 'K♦ J♦'],
    x: 'Un squeeze de farol necesita fold equity. Contra un nit y una station, mantén tu rango de squeeze cargado de valor: JJ+, AK y AQs.',
    w: { b: 'A5s es candidata de farol, y los faroles fallan cuando nadie se retira.', c: 'KJs es un squeeze de farol; aquí juega solo por valor.' } });

add('raise-after-raise-and-call', 8, 'truefalse', { ans: 'f' },
  { p: 'Squeezing to 7BB over a 2.5BB open and two callers is a good way to thin the field.',
    x: 'A squeeze that small invites a large four-way pot. Plenty of dead money plus a capped caller is what makes a squeeze good, and it needs a real size.' },
  { p: 'Hacer squeeze a 7BB sobre una apertura de 2.5BB y dos calls es una buena forma de reducir rivales.',
    x: 'Un squeeze tan pequeño invita a un bote grande de cuatro jugadores. Mucho dinero muerto más un caller limitado hacen bueno un squeeze, y necesita un tamaño real.' });

add('raise-after-raise-and-call', 9, 'scenario', { ans: 'a', sc: { position: 'BB' } },
  { p: 'A player opens to 2.5BB and two players call. You squeeze from the big blind. What size?',
    o: ['About 14-16BB', 'About 10BB', 'About 7BB', 'About 30BB'],
    n: 'You will be out of position.',
    x: 'Out of position the standard 3-bet is 4x, so 10BB, plus 2BB to 3BB for each of the two callers: about 14BB to 16BB.',
    w: { b: '10BB ignores the two callers in between.', c: 'Too small; it invites a big four-way pot.', d: 'Much bigger than the per-caller formula needs.' } },
  { p: 'Un jugador abre a 2.5BB y dos jugadores igualan. Haces squeeze desde la ciega grande. ¿Qué tamaño?',
    o: ['Cerca de 14-16BB', 'Cerca de 10BB', 'Cerca de 7BB', 'Cerca de 30BB'],
    n: 'Estarás fuera de posición.',
    x: 'Fuera de posición el 3-bet estándar es 4x, es decir 10BB, más 2BB a 3BB por cada uno de los dos calls: cerca de 14BB a 16BB.',
    w: { b: '10BB ignora a los dos jugadores que igualaron en medio.', c: 'Demasiado pequeño; invita a un bote grande de cuatro jugadores.', d: 'Mucho más de lo que pide la fórmula por cada call.' } });

add('raise-after-raise-and-call', 10, 'choice', { ans: 'a' },
  { p: 'A player raises to 6, another calls 6, and you raise to 24. Who must now decide whether to continue?',
    o: ['Both the opener and the caller', 'Only the opener', 'Only the caller'],
    x: 'Your squeeze puts a new price in front of both players, so the opener and the caller each have to decide.' },
  { p: 'Un jugador sube a 6, otro iguala 6 y tú subes a 24. ¿Quién debe decidir ahora si continúa?',
    o: ['Quien abrió y quien igualó', 'Solo quien abrió', 'Solo quien igualó'],
    x: 'Tu squeeze pone un precio nuevo delante de ambos jugadores, así que quien abrió y quien igualó tienen que decidir.' });

// ─── Lesson 3.3.5: Cold-Calling And The Small Blind ───────────────────────

add('think-before-calling', 1, 'choice', { ans: 'a' },
  { p: 'Which seat is the worst one to cold-call a raise from?',
    o: ['The small blind', 'The button', 'The big blind'],
    x: 'The small blind gets only a small discount, does not close the action and plays the rest of the hand out of position.',
    w: { b: 'The button acts last after the flop, the best seat for playing a pot.', c: 'The big blind gets the biggest discount and closes the action.' } },
  { p: '¿Cuál es el peor asiento para igualar una subida en frío?',
    o: ['La ciega pequeña', 'El botón', 'La ciega grande'],
    x: 'La ciega pequeña recibe solo un pequeño descuento, no cierra la acción y juega el resto de la mano fuera de posición.',
    w: { b: 'El botón actúa último después del flop, el mejor asiento para jugar un bote.', c: 'La ciega grande recibe el mayor descuento y cierra la acción.' } });

add('think-before-calling', 2, 'choice', { ans: 'a', sc: { position: 'SB' } },
  { p: 'The cutoff raises, the button folds and you call from the small blind. Who can still squeeze behind you?',
    o: ['The big blind', 'The button', 'Nobody'],
    x: 'The big blind still acts after you before the flop and can squeeze or call cheaply.',
    w: { b: 'The button folded, so it is out of the hand.', c: 'The big blind still has a decision after your call.' } },
  { p: 'El cutoff sube, el botón se retira e igualas desde la ciega pequeña. ¿Quién puede hacer squeeze detrás de ti?',
    o: ['La ciega grande', 'El botón', 'Nadie'],
    x: 'La ciega grande actúa después de ti antes del flop y puede hacer squeeze o igualar barato.',
    w: { b: 'El botón se retiró, así que está fuera de la mano.', c: 'La ciega grande aún tiene una decisión después de tu call.' } });

add('think-before-calling', 0, 'truefalse', { ans: 'f' },
  { p: 'When you call a raise with players still behind you, the price to see the flop is locked in.',
    x: 'Calling leaves the betting open: a later player may raise again and change the price.' },
  { p: 'Cuando igualas una subida con jugadores todavía detrás de ti, el precio para ver el flop queda fijo.',
    x: 'Igualar deja abiertas las apuestas: un jugador posterior puede volver a subir y cambiar el precio.' });

add('think-before-calling', 3, 'multi', { ans: ['a', 'b'], sc: { position: 'SB' } },
  { p: 'In a cash game with rake, what can make calling from the small blind costly?',
    o: ['You act first on later streets', 'You pay rake on small edges', 'You close the preflop action', 'You get the best price'],
    x: 'The small blind acts first on the flop, turn and river, and marginal multiway pots out of position pay rake on thin edges.',
    w: { c: 'The big blind still acts after you, so the action is not closed.', d: 'Your discount is small and the big blind can still raise.' } },
  { p: 'En una partida de cash con comisión, ¿qué factores pueden encarecer una igualada desde la ciega pequeña?',
    o: ['Hablas primero en las calles siguientes', 'Pagas rake sobre ventajas pequeñas', 'Cierras la acción preflop', 'Consigues el mejor precio'],
    x: 'La ciega pequeña habla primero en el flop, el turn y el river, y los botes multijugador dudosos fuera de posición pagan rake sobre ventajas pequeñas.',
    w: { c: 'La ciega grande todavía habla después de ti, así que no cierras la acción.', d: 'Tu descuento es pequeño y la ciega grande todavía puede subir.' } });

add('think-before-calling', 4, 'choice', { ans: 'a', sc: { position: 'SB' } },
  { p: 'Someone opens and it folds to you in the small blind. What is your default plan?',
    o: ['3-bet or fold', 'Call or fold', 'Always call'],
    x: 'Many winning players use a near-pure 3-bet-or-fold strategy from the small blind.',
    w: { b: 'Calling from the small blind is the leak this lesson removes.', c: 'Calling every time pays rake and plays out of position.' } },
  { p: 'Alguien abre y todos se retiran hasta ti en la ciega pequeña. ¿Cuál es tu plan por defecto?',
    o: ['3-bet o retirarte', 'Igualar o retirarte', 'Igualar siempre'],
    x: 'Muchos jugadores ganadores usan una estrategia casi pura de 3-bet o retirarse desde la ciega pequeña.',
    w: { b: 'Igualar desde la ciega pequeña es la fuga que elimina esta lección.', c: 'Igualar siempre paga rake y juega fuera de posición.' } });

add('think-before-calling', 5, 'scenario', { ans: 'a', sc: { position: 'SB', heroCards: ['Kd', 'Qd'] } },
  { p: 'The button opens to 2.5BB and you hold K♦ Q♦ in the small blind. What is your play?',
    o: ['3-bet to about 10BB', 'Call 2BB more', 'Fold'],
    x: 'KQs is strong enough to continue, so 3-bet to about 4x the open: 4 times 2.5BB is 10BB.',
    w: { b: 'From the small blind it is 3-bet or fold; calling is the leak.', c: 'KQs is on the list of hands strong enough to continue.' } },
  { p: 'El botón abre a 2.5BB y tienes K♦ Q♦ en la ciega pequeña. ¿Qué haces?',
    o: ['3-bet a cerca de 10BB', 'Igualar poniendo 2BB más', 'Retirarte'],
    x: 'KQs es lo bastante fuerte para seguir, así que haz 3-bet a cerca de 4x la apertura: 4 por 2.5BB son 10BB.',
    w: { b: 'Desde la ciega pequeña es 3-bet o retirarte; igualar es la fuga.', c: 'KQs está en la lista de manos lo bastante fuertes para seguir.' } });

add('think-before-calling', 6, 'choice', { ans: 'a' },
  { p: 'Which spot fits the rare exception for cold-calling?',
    o: ['44, passive live game, 160BB deep', '44 online, 40BB, aggressive BB', 'KJo, passive live game, 160BB'],
    x: 'The exception is a tiny pair (77-22) in a passive, low-3-bet live game with very deep stacks (150BB+) and a big blind who rarely squeezes.',
    w: { b: 'Short stacks and an aggressive big blind break every condition.', c: 'The exception covers small pocket pairs, not offsuit broadways.' } },
  { p: '¿Qué situación encaja con la rara excepción para igualar en frío?',
    o: ['44, partida en vivo pasiva, 160BB', '44 online, 40BB, BB agresiva', 'KJo, partida en vivo pasiva, 160BB'],
    x: 'La excepción es un par muy pequeño (77-22) en una partida en vivo pasiva, con pocos 3-bets, stacks muy profundos (150BB+) y una ciega grande que rara vez hace squeeze.',
    w: { b: 'Stacks cortos y una ciega grande agresiva rompen todas las condiciones.', c: 'La excepción cubre pares pequeños, no broadways offsuit.' } });

add('think-before-calling', 7, 'multi', { ans: ['a', 'b'] },
  { p: 'Tap your primary calling seats when facing an open.',
    o: ['Button', 'Big blind', 'Small blind', 'Hijack vs UTG'],
    x: 'The button and big blind are your primary calling seats; the small blind is 3-bet or fold, and middle seats keep cold calls very tight.',
    w: { c: 'The small blind is your 3-bet-or-fold seat.', d: 'From the hijack against UTG, favor 3-betting premiums and folding hands like AJo.' } },
  { p: 'Toca tus asientos principales para igualar frente a una apertura.',
    o: ['Botón', 'Ciega grande', 'Ciega pequeña', 'Hijack contra UTG'],
    x: 'El botón y la ciega grande son tus asientos principales para igualar; la ciega pequeña es de 3-bet o retirarte, y los asientos medios mantienen los calls en frío muy ajustados.',
    w: { c: 'La ciega pequeña es tu asiento de 3-bet o retirarte.', d: 'Desde el hijack contra UTG, prefiere 3-bet con premium y tira manos como AJo.' } });

add('think-before-calling', 8, 'order', { ans: ['b', 'c', 'a'], sc: { position: 'SB' } },
  { p: 'Put the preflop actions in order, starting with the opening raise.',
    o: ['The big blind may raise', 'The button opens', 'You call in the small blind'],
    x: 'Your call does not close the action: the big blind still acts and can raise, so the flop price is not guaranteed.' },
  { p: 'Ordena las acciones preflop desde la subida de apertura.',
    o: ['La ciega grande puede subir', 'El botón abre', 'Igualas en la ciega pequeña'],
    x: 'Tu call no cierra la acción: la ciega grande todavía habla y puede subir, así que el precio del flop no está garantizado.' });

// ─── Lesson 3.4.1: Counting Outs ──────────────────────────────────────────

add('count-helpful-cards', 0, 'multi', { ans: ['a', 'b'], sc: { heroCards: ['Ah', '4h'], board: ['Kh', '8h', '2s'] }, cards: [['Qh'], ['5h'], ['Qs'], ['4d']] },
  { p: 'Tap every turn card that is an out for your flush.',
    o: ['Queen of hearts', 'Five of hearts', 'Queen of spades', 'Four of diamonds'],
    x: 'Any unseen heart completes your ace-high flush, and nine hearts are still unseen.',
    w: { c: 'The queen of spades is the wrong suit for your flush.', d: 'The four of diamonds pairs your four. You still need a heart to make a flush.' } },
  { p: 'Toca cada carta del turn que es un out para tu color.',
    o: ['Reina de corazones', 'Cinco de corazones', 'Reina de picas', 'Cuatro de diamantes'],
    x: 'Cualquier corazón no visto completa tu color al as, y aún quedan nueve corazones sin ver.',
    w: { c: 'La reina de picas es del palo equivocado para tu color.', d: 'El cuatro de diamantes te da pareja de cuatros. Aún necesitas un corazón para completar el color.' } });

add('count-helpful-cards', 1, 'choice', { ans: 'a' },
  { p: 'Which description fits an out?',
    o: ['An unseen card that improves your hand to one you expect to win', 'Any card that is already on the board', 'A card in your opponent’s hand'],
    x: 'An out is an unseen card that would turn your hand into one you expect to win.',
    w: { b: 'Board cards are already seen, so they cannot be outs.', c: 'You cannot get a card from your opponent’s hand; outs come from the cards still to be dealt.' } },
  { p: '¿Qué descripción encaja con un out?',
    o: ['Una carta no vista que mejora tu mano a una que esperas que gane', 'Cualquier carta que ya está en el tablero', 'Una carta en la mano de tu rival'],
    x: 'Un out es una carta no vista que convertiría tu mano en una que esperas que gane.',
    w: { b: 'Las cartas del tablero ya están vistas, así que no pueden ser outs.', c: 'No puedes recibir una carta de la mano de tu rival; los outs vienen de las cartas que faltan por repartir.' } });

add('count-helpful-cards', 2, 'choice', { ans: 'a' },
  { p: 'After the river card is dealt you can see 7 cards. Using the same rule, how many cards are unseen?',
    o: ['45', '46', '47', '52'],
    x: 'Take the cards you can see away from 52: 52 − 7 = 45.',
    w: { b: '46 is the turn count, when you can see 6 cards.', c: '47 is the flop count, when you can see 5 cards.', d: 'You must take away the cards you can see.' } },
  { p: 'Cuando se reparte el river puedes ver 7 cartas. Con la misma regla, ¿cuántas cartas no has visto?',
    o: ['45', '46', '47', '52'],
    x: 'Resta de 52 las cartas que puedes ver: 52 − 7 = 45.',
    w: { b: '46 es la cuenta del turn, cuando ves 6 cartas.', c: '47 es la cuenta del flop, cuando ves 5 cartas.', d: 'Debes restar las cartas que puedes ver.' } });

add('count-helpful-cards', 3, 'scenario', { ans: 'a', sc: { heroCards: ['8c', '7d'], board: ['9h', '6s', '2c'] } },
  { p: 'You hold 8♣ 7♦ on 9♥ 6♠ 2♣. How many outs does your straight draw have?',
    o: ['8', '4', '9', '15'],
    x: 'This is an open-ended straight draw: any of the four fives or four tens completes it, 8 outs.',
    w: { b: '4 outs is a gutshot; here two ranks complete your straight.', c: '9 outs is a flush draw, which you do not have.', d: '15 outs needs a flush draw on top of the straight draw.' } },
  { p: 'Tienes 8♣ 7♦ en 9♥ 6♠ 2♣. ¿Cuántos outs tiene tu proyecto de escalera?',
    o: ['8', '4', '9', '15'],
    x: 'Es un proyecto de escalera abierta: cualquiera de los cuatro cincos o de los cuatro dieces lo completa, 8 outs.',
    w: { b: '4 outs es un gutshot; aquí dos valores completan tu escalera.', c: '9 outs es un proyecto de color, que no tienes.', d: '15 outs necesita un proyecto de color además del de escalera.' } });

add('count-helpful-cards', 4, 'order', { ans: ['c', 'a', 'd', 'b'] },
  { p: 'Order these draws from fewest outs to most.',
    o: ['Gutshot', 'Flush draw', 'Pocket pair hunting a set', 'Open-ended straight draw'],
    x: 'A pair hunting a set has 2 outs, a gutshot 4, an open-ended straight draw 8 and a flush draw 9.' },
  { p: 'Ordena estos proyectos de menos outs a más.',
    o: ['Gutshot', 'Proyecto de color', 'Par de mano que busca un set', 'Escalera abierta'],
    x: 'Un par que busca un set tiene 2 outs, un gutshot 4, un proyecto de escalera abierta 8 y un proyecto de color 9.' });

add('count-helpful-cards', 5, 'scenario', { ans: 'a', sc: { heroCards: ['8s', '7s'], board: ['9s', '6s', '2d'] } },
  { p: 'You hold 8♠ 7♠ on 9♠ 6♠ 2♦. How many outs does your combo draw have?',
    o: ['15', '17', '9', '8'],
    x: '9 spades plus 6 non-spade straight cards make 15 outs. The 5♠ and T♠ count only once.',
    w: { b: '9 + 8 = 17 counts the 5♠ and T♠ twice.', c: '9 counts only the flush draw and ignores your straight draw.', d: '8 counts only the straight draw and ignores your flush draw.' } },
  { p: 'Tienes 8♠ 7♠ en 9♠ 6♠ 2♦. ¿Cuántos outs tiene tu proyecto combinado?',
    o: ['15', '17', '9', '8'],
    x: '9 picas más 6 cartas de escalera que no son picas dan 15 outs. El 5♠ y el T♠ cuentan una sola vez.',
    w: { b: '9 + 8 = 17 cuenta dos veces el 5♠ y el T♠.', c: '9 cuenta solo el proyecto de color e ignora tu proyecto de escalera.', d: '8 cuenta solo el proyecto de escalera e ignora tu proyecto de color.' } });

add('count-helpful-cards', 6, 'choice', { ans: 'a' },
  { p: 'What makes an out "dirty"?',
    o: ['Makes your hand but gives villain a better one', 'It does not complete your draw', 'It is already on the board'],
    x: 'A dirty out makes your hand and, at the same time, gives your opponent an even stronger one, so it is not a clean out.' },
  { p: '¿Qué hace que un out sea «sucio»?',
    o: ['Forma tu mano pero mejora más al rival', 'No completa tu proyecto', 'Ya está en el tablero'],
    x: 'Un out sucio forma tu mano y al mismo tiempo le da a tu rival una mano todavía más fuerte, así que no es un out limpio.' });

add('count-helpful-cards', 7, 'scenario', { ans: 'a', sc: { heroCards: ['Jd', 'Td'], board: ['Qs', '9s', '3c'], villainCards: ['As', '5s'] } },
  { p: 'You hold J♦ T♦ on Q♠ 9♠ 3♣ and your opponent has A♠ 5♠. How many straight cards put you ahead on the turn?',
    o: ['6', '8', '4', '9'],
    x: 'You have 8 raw straight outs, but the K♠ and 8♠ also give your opponent a flush, so only 6 are clean.',
    w: { b: '8 is the raw count; two of those cards complete their flush.', c: 'Only two of the eight outs are dirty.' } },
  { p: 'Tienes J♦ T♦ en Q♠ 9♠ 3♣ y tu rival tiene A♠ 5♠. ¿Cuántas cartas te dan escalera y te ponen por delante en el turn?',
    o: ['6', '8', '4', '9'],
    x: 'Tienes 8 outs de escalera en bruto, pero el K♠ y el 8♠ también le dan color a tu rival, así que solo 6 son limpios.',
    w: { b: '8 es la cuenta en bruto; dos de esas cartas completan su color.', c: 'Solo dos de los ocho outs son sucios.' } });

add('count-helpful-cards', 8, 'choice', { ans: 'a' },
  { p: 'Of eight cards that make your straight, two give your opponent a winning flush. How many straight outs remain?',
    o: ['6', '8', '4', '2'],
    x: 'The two flush cards lose against this hand. Subtract them from eight to get six.',
    w: { b: '8 ignores the two straight cards that also complete a flush.', c: 'Only the two cards of the flush suit are discounted.' } },
  { p: 'De ocho cartas que te dan escalera, dos dan al rival un color ganador. ¿Cuántos outs de escalera quedan?',
    o: ['6', '8', '4', '2'],
    x: 'Pierdes contra esta mano si sale una de esas dos cartas. Resta dos de ocho y quedan seis.',
    w: { b: '8 ignora las dos cartas de escalera que también completan un color.', c: 'Solo se descuentan las dos cartas del palo del color.' } });

add('count-helpful-cards', 9, 'choice', { ans: 'a', sc: { heroCards: ['Ah', 'Qh'], board: ['Ks', '9h', '4h'], villainCards: ['9c', '9d'] },
  cards: [['Kh'], ['2h'], ['Jh'], ['7h']] },
  { p: 'Your opponent has a set of nines. Which turn heart is a dirty out for your flush draw?',
    o: ['K♥', '2♥', 'J♥', '7♥'],
    x: 'The K♥ makes your flush but pairs the board, giving the set a full house, nines full of kings.',
    w: { b: 'The 2♥ does not pair the board, so your flush is ahead.', c: 'The J♥ does not pair the board, so your flush is ahead.', d: 'The 7♥ does not pair the board, so your flush is ahead.' } },
  { p: 'Tu rival tiene un set de nueves. ¿Qué corazón en el turn es un out sucio para tu proyecto de color?',
    o: ['K♥', '2♥', 'J♥', '7♥'],
    x: 'El K♥ te da el color pero empareja el tablero y le da al set un full house, nueves llenos de reyes.',
    w: { b: 'El 2♥ no empareja el tablero, así que tu color va por delante.', c: 'La J♥ no empareja el tablero, así que tu color va por delante.', d: 'El 7♥ no empareja el tablero, así que tu color va por delante.' } });

add('count-helpful-cards', 10, 'scenario', { ans: 'a', sc: { heroCards: ['As', 'Kd'], board: ['Jc', '9h', '4d'] } },
  { p: 'You hold A♠ K♦ and missed the J♣ 9♥ 4♦ flop. If half the cards that pair your overcards put you ahead, how many effective outs is that?',
    o: ['3 effective outs', '6 clean outs', '8 outs', 'No outs at all'],
    x: 'Three aces and three kings make six candidates. Half of six is three.',
    w: { b: '6 is the raw count; an ace or king may not be good.', c: 'Only six cards pair your overcards.', d: 'Pairing an ace or king still wins some of the time.' } },
  { p: 'Tienes A♠ K♦ y no ligaste el flop J♣ 9♥ 4♦. Si la mitad de las cartas que emparejan tus sobrecartas te ponen por delante, ¿cuántos outs efectivos tienes?',
    o: ['3 outs efectivos', '6 outs limpios', '8 outs', 'Ningún out'],
    x: 'Hay seis candidatas, tres ases y tres reyes. La mitad de seis es tres.',
    w: { b: '6 es la cuenta en bruto; un as o un rey puede no ser suficiente.', c: 'Solo seis cartas emparejan tus sobrecartas.', d: 'Emparejar un as o un rey todavía gana algunas veces.' } });

add('count-helpful-cards', 11, 'truefalse', { ans: 't', sc: { heroCards: ['Kh', '6h'], board: ['Qh', '8h', '3s'] } },
  { p: 'With two hearts in hand and two on the flop, nine hearts remain unseen.',
    x: 'Thirteen hearts exist and you can see four, leaving 9 unseen hearts, the 9 outs of a flush draw.' },
  { p: 'Con dos corazones en la mano y dos en el flop, quedan nueve corazones sin ver.',
    x: 'Existen trece corazones y ves cuatro, así que quedan 9 corazones sin ver, los 9 outs de un proyecto de color.' });

// ─── Lesson 3.4.2: The Rule Of 4 And 2 ────────────────────────────────────

add('estimate-a-draw', 1, 'choice', { ans: 'a' },
  { p: 'Why do players use the rule of 4 and 2 at the table instead of exact deck math?',
    o: ['It is fast and lands within about two points', 'It is more exact than deck math', 'The rules of the game require it'],
    x: 'Dividing by 47 or 46 is slow under a shot clock, and the rule of 4 and 2 stays within about two points for the common draws.',
    w: { b: 'It is an estimate; the exact deck math is the true number.', c: 'It is only a mental shortcut that players choose to use.' } },
  { p: '¿Por qué los jugadores usan la regla del 4 y del 2 en la mesa en lugar de la cuenta exacta de la baraja?',
    o: ['Es rápida y queda a unos dos puntos', 'Es más exacta que la cuenta de la baraja', 'Las reglas del juego la exigen'],
    x: 'Dividir entre 47 o 46 es lento con el reloj encima, y la regla del 4 y del 2 queda a unos dos puntos en los proyectos habituales.',
    w: { b: 'Es una estimación; la cuenta exacta de la baraja es el número real.', c: 'Es solo un atajo mental que los jugadores eligen usar.' } });

add('estimate-a-draw', 0, 'choice', { ans: 'a' },
  { p: 'You are all-in on the flop with an 8-out draw, so you will see both cards. Rough chance to hit?',
    o: ['About 32%', 'About 16%', 'About 8%', 'About 48%'],
    x: 'With two cards to come, four times your outs is a rough guide: 8 × 4 = 32%.',
    w: { b: '16% is outs × 2, the one-card estimate.', c: '8 is your outs, not a percentage.' } },
  { p: 'Estás all-in en el flop con un proyecto de 8 outs, así que verás las dos cartas. ¿Probabilidad aproximada de ligar?',
    o: ['Cerca del 32%', 'Cerca del 16%', 'Cerca del 8%', 'Cerca del 48%'],
    x: 'Con dos cartas por salir, cuatro veces tus outs es una guía aproximada: 8 × 4 = 32%.',
    w: { b: 'El 16% es outs × 2, la estimación de una carta.', c: '8 son tus outs, no un porcentaje.' } });

add('estimate-a-draw', 2, 'scenario', { ans: 'a', sc: { heroCards: ['Jc', 'Td'], board: ['Kh', '9s', '4d', '2c'] } },
  { p: 'On the turn you have a gutshot (4 outs) with one card to come. Estimate your chance to hit.',
    o: ['About 8%', 'About 16%', 'About 4%', 'About 30%'],
    x: 'On the turn, outs × 2: 4 × 2 = 8% to hit the queen on the river.',
    w: { b: '16% is outs × 4, which is for two cards to come.', c: '4 is your outs, not your percentage.' } },
  { p: 'En el turn tienes un gutshot (4 outs) con una carta por salir. Estima tu probabilidad de ligar.',
    o: ['Cerca del 8%', 'Cerca del 16%', 'Cerca del 4%', 'Cerca del 30%'],
    x: 'En el turn, outs × 2: 4 × 2 = 8% de ligar la dama en el river.',
    w: { b: 'El 16% es outs × 4, que es para dos cartas por salir.', c: '4 son tus outs, no tu porcentaje.' } });

add('estimate-a-draw', 3, 'scenario', { ans: 'a', sc: { heroCards: ['Ks', 'Qs'], board: ['9s', '5s', '2c'] } },
  { p: 'Counting only your 9 flush outs, you face a flop bet and expect another big bet on the turn if you miss. Which estimate do you use?',
    o: ['About 18% (outs × 2)', 'About 36% (outs × 4)', 'About 9%'],
    x: 'If a turn bet will make you fold when you miss, you are only buying one card, so use outs × 2.',
    w: { b: 'Outs × 4 assumes you see both cards, as when all-in or when the turn checks through.', c: '9 is your outs, not your percentage.' } },
  { p: 'Contando solo tus 9 outs de color, enfrentas una apuesta en el flop y esperas otra apuesta grande en el turn si no ligas. ¿Qué estimación usas?',
    o: ['Cerca del 18% (outs × 2)', 'Cerca del 36% (outs × 4)', 'Cerca del 9%'],
    x: 'Si una apuesta en el turn te hará retirarte cuando no ligues, solo compras una carta, así que usa outs × 2.',
    w: { b: 'Outs × 4 supone que ves las dos cartas, como cuando estás all-in o todos pasan en el turn.', c: '9 son tus outs, no tu porcentaje.' } });

add('estimate-a-draw', 4, 'truefalse', { ans: 't' },
  { p: 'With 9 outs on the flop, the rule of 4 (36%) is within about 1 point of the exact 35%.',
    x: 'Up to 9 outs the rule of 4 is accurate within about 1 percentage point, close enough for mental math.' },
  { p: 'Con 9 outs en el flop, la regla del 4 (36%) queda a cerca de 1 punto del 35% exacto.',
    x: 'Hasta 9 outs la regla del 4 acierta con un margen de cerca de 1 punto porcentual, suficiente para el cálculo mental.' });

add('estimate-a-draw', 5, 'choice', { ans: 'a' },
  { p: 'You have 12 outs on the flop with both cards to come. Use the tweak (Outs × 4) − (Outs − 8).',
    o: ['44%', '48%', '52%', '24%'],
    x: '12 × 4 = 48, minus (12 − 8) = 4, gives 44%, close to the exact chance of about 45%.',
    w: { b: '48% is the raw rule of 4, which overestimates at 10+ outs.', c: 'The tweak subtracts; it never adds.', d: '24% is outs × 2, the one-card estimate.' } },
  { p: 'Tienes 12 outs en el flop con las dos cartas por salir. Usa el ajuste (Outs × 4) − (Outs − 8).',
    o: ['44%', '48%', '52%', '24%'],
    x: '12 × 4 = 48, menos (12 − 8) = 4, da 44%, cerca de la probabilidad exacta de cerca del 45%.',
    w: { b: 'El 48% es la regla del 4 sin ajustar, que sobreestima con 10+ outs.', c: 'El ajuste resta; nunca suma.', d: 'El 24% es outs × 2, la estimación de una carta.' } });

add('estimate-a-draw', 6, 'choice', { ans: 'a' },
  { p: 'Why does the rule of 2 slightly underestimate on the turn?',
    o: ['Each out is 1/46, about 2.17%', 'It counts double hits twice', 'Some outs are dirty'],
    x: 'With 46 unseen cards each out is worth about 2.17%, not 2%, so 9 outs is 19.6% exact against 18% by the rule.',
    w: { b: 'Double counting is why the rule of 4 overestimates big draws on the flop.', c: 'Dirty outs are a separate adjustment, not why the shortcut bends.' } },
  { p: '¿Por qué la regla del 2 subestima un poco en el turn?',
    o: ['Cada out es 1/46, cerca del 2.17%', 'Cuenta dos veces los aciertos dobles', 'Algunos outs son sucios'],
    x: 'Con 46 cartas sin ver cada out vale cerca del 2.17%, no el 2%, así que 9 outs son 19.6% exacto frente al 18% de la regla.',
    w: { b: 'El doble conteo es la razón por la que la regla del 4 sobreestima los proyectos grandes en el flop.', c: 'Los outs sucios son un ajuste aparte, no la razón por la que se desvía el atajo.' } });

add('estimate-a-draw', 7, 'multi', { ans: ['a', 'b'] },
  { p: 'On the flop, tap every spot where outs × 4 is the right estimate.',
    o: ['You are all-in on the flop', 'You expect to see the river at no extra cost', 'You call but will fold to a turn bet', 'You plan to fold if you miss the turn'],
    x: 'Use outs × 4 only when you will see both cards. If a turn bet will make you fold, use outs × 2 for the turn and consider future bets separately.',
    w: { c: 'You are only buying the turn card, so use outs × 2.', d: 'Folding after a miss means you see just one card.' } },
  { p: 'En el flop, toca cada situación en la que outs × 4 es la estimación correcta.',
    o: ['Estás all-in en el flop', 'Esperas ver el river sin pagar más', 'Igualas y te retirarás ante apuesta en el turn', 'Piensas retirarte si no ligas el turn'],
    x: 'Usa outs × 4 solo cuando vayas a ver las dos cartas. Si una apuesta en el turn te hará retirarte, usa outs × 2 para el turn y evalúa las apuestas futuras por separado.',
    w: { c: 'Solo compras la carta del turn, así que usa outs × 2.', d: 'Retirarte si no ligas significa que ves solo una carta.' } });

add('estimate-a-draw', 8, 'scenario', { ans: 'a', sc: { heroCards: ['Ah', '7h'], board: ['Kh', '8h', '2c', '5s'] } },
  { p: 'On the turn you have nine flush outs and one card left. What does the rule of two estimate?',
    o: ['About 18%', 'About 36%', 'About 9%', 'About 27%'],
    x: 'Nine outs times two is about 18%, a quick approximation for the river card.',
    w: { b: '36% is the two-card rule of 4; only the river is left.', c: '9 is your outs, not your percentage.' } },
  { p: 'En el turn tienes nueve outs de color y queda una carta. ¿Qué estima la regla del dos?',
    o: ['Cerca del 18%', 'Cerca del 36%', 'Cerca del 9%', 'Cerca del 27%'],
    x: 'Nueve outs por dos es cerca del 18%, una aproximación rápida para la carta del river.',
    w: { b: 'El 36% es la regla del 4 para dos cartas; solo queda el river.', c: '9 son tus outs, no tu porcentaje.' } });

// ─── Lesson 3.4.3: Pot Odds ───────────────────────────────────────────────

add('price-of-a-call', 1, 'scenario', { ans: 'a', sc: { pot: 80, toCall: 40 } },
  { p: 'The pot is 80 and the villain bets 40. What is the pot after your call?',
    o: ['160', '120', '80', '200'],
    x: 'Add the pot, the bet and your call: 80 + 40 + 40 = 160. Your price is 40 / 160 = 25%.',
    w: { b: '120 leaves out your own call.', c: '80 is the pot before the bet.', d: 'Add the bet and your call once each: 80 + 40 + 40.' } },
  { p: 'El bote es de 80 y el villano apuesta 40. ¿Cuánto es el bote después de tu call?',
    o: ['160', '120', '80', '200'],
    x: 'Suma el bote, la apuesta y tu call: 80 + 40 + 40 = 160. Tu precio es 40 / 160 = 25%.',
    w: { b: '120 deja fuera tu propio call.', c: '80 es el bote antes de la apuesta.', d: 'Suma la apuesta y tu call una vez cada uno: 80 + 40 + 40.' } });

add('price-of-a-call', 0, 'choice', { ans: 'a' },
  { p: 'The pot holds 50 including the bet and calling costs 25. How often must you win to break even?',
    o: ['33.3%', '50%', '25%', '20%'],
    x: 'Divide the call by the pot after your call: 25 / (50 + 25) = 25 / 75 = 33.3%.',
    w: { b: '25 / 50 leaves your own call out of the pot.', c: 'Add your call to the pot first: the final pot is 75.' } },
  { p: 'El bote tiene 50 contando la apuesta e igualar cuesta 25. ¿Con qué frecuencia debes ganar para no perder?',
    o: ['33.3%', '50%', '25%', '20%'],
    x: 'Divide el call entre el bote después de tu call: 25 / (50 + 25) = 25 / 75 = 33.3%.',
    w: { b: '25 / 50 deja tu propio call fuera del bote.', c: 'Suma primero tu call al bote: el bote final es 75.' } });

add('price-of-a-call', 2, 'scenario', { ans: 'a', sc: { pot: 90, toCall: 30 } },
  { p: 'The pot is 90 and the villain bets 30, a bet of one third of the pot. What equity do you need to call?',
    o: ['20%', '25%', '33.3%', '28.6%'],
    x: 'Call 30 into a final pot of 90 + 30 + 30 = 150: 30 / 150 = 20%, the benchmark for a third of the pot.',
    w: { b: '25% is the price of a half-pot bet.', c: '33.3% is the price of a full-pot bet.', d: '28.6% is the price of a bet of two thirds of the pot.' } },
  { p: 'El bote es de 90 y el villano apuesta 30, un tercio del bote. ¿Qué equity necesitas para igualar?',
    o: ['20%', '25%', '33.3%', '28.6%'],
    x: 'Igualas 30 en un bote final de 90 + 30 + 30 = 150: 30 / 150 = 20%, el número clave de un tercio del bote.',
    w: { b: 'El 25% es el precio de una apuesta de medio bote.', c: 'El 33.3% es el precio de una apuesta del tamaño del bote.', d: 'El 28.6% es el precio de una apuesta de dos tercios del bote.' } });

add('price-of-a-call', 3, 'order', { ans: ['c', 'a', 'b'] },
  { p: 'Order these bet sizes by the equity you need to call, lowest first.',
    o: ['Half-pot bet', 'Two-thirds-pot bet', 'One-third-pot bet'],
    x: 'A bet of one third of the pot needs 20%, a half-pot bet 25% (1 in 4) and a bet of two thirds of the pot 28.6% (2 in 7).' },
  { p: 'Ordena estos tamaños de apuesta por la equity que necesitas para igualar, de menor a mayor.',
    o: ['Apuesta de medio bote', 'Apuesta de dos tercios del bote', 'Apuesta de un tercio del bote'],
    x: 'Una apuesta de un tercio del bote necesita 20%, una de medio bote el 25% (1 de cada 4) y una de dos tercios el 28.6% (2 de cada 7).' });

add('price-of-a-call', 4, 'scenario', { ans: 'a', sc: { pot: 60, toCall: 60 } },
  { p: 'On the river the pot is 60 and the villain bets 60, a full pot. What equity do you need to call?',
    o: ['33.3%', '50%', '25%', '28.6%'],
    x: 'Call 60 into a final pot of 60 + 60 + 60 = 180: 60 / 180 = one third, or 33.3%.',
    w: { b: '60 / 120 leaves your own call out of the final pot.', c: '25% is the half-pot price.', d: '28.6% is the price of a bet of two thirds of the pot.' } },
  { p: 'En el river el bote es de 60 y el villano apuesta 60, el tamaño del bote. ¿Qué equity necesitas para igualar?',
    o: ['33.3%', '50%', '25%', '28.6%'],
    x: 'Igualas 60 en un bote final de 60 + 60 + 60 = 180: 60 / 180 = un tercio, es decir 33.3%.',
    w: { b: '60 / 120 deja tu propio call fuera del bote final.', c: 'El 25% es el precio de medio bote.', d: 'El 28.6% es el precio de una apuesta de dos tercios del bote.' } });

add('price-of-a-call', 5, 'order', { ans: ['b', 'c', 'a'] },
  { p: 'Put the two-second pot-odds check in order.',
    o: ['Call if your equity is higher', 'Estimate your equity', 'Match the bet to a benchmark'],
    x: 'Estimate your equity, match the bet size to one of the four benchmarks, and call when your equity beats the required equity.' },
  { p: 'Ordena la comprobación de probabilidades del bote en dos segundos.',
    o: ['Iguala si tu equity es mayor', 'Estima tu equity', 'Relaciona la apuesta con un número clave'],
    x: 'Estima tu equity, relaciona el tamaño de la apuesta con uno de los cuatro números clave e iguala cuando tu equity supere la equity necesaria.' });

add('price-of-a-call', 6, 'scenario', { ans: 'a', sc: { heroCards: ['Qd', 'Jd'], board: ['Ad', '7d', '3c', '2s'], pot: 100, toCall: 33 } },
  { p: 'Turn: the pot is 100 and the villain bets 33. You win only on nine flush cards and earn 3 extra chips on average when you hit. Call or fold?',
    o: ['Call: near break-even, implied odds help', 'Fold: you need 33.3%', 'Call: you are the favorite'],
    x: 'The price is 33 / 166 = 19.9%, almost exactly your 19.6%, so a few extra chips won when you hit make the call profitable.',
    w: { b: '33.3% is the price of a full-pot bet; this bet is one third of the pot, about 20%.', c: 'Hitting about once in five falls just short. The three extra chips make the difference.' } },
  { p: 'Turn: el bote es de 100 y el villano apuesta 33. Solo ganas con nueve cartas de color y cobras una media de 3 fichas extra cuando ligas. ¿Igualas o te retiras?',
    o: ['Igualar: casi equilibrio, ayudan implícitas', 'Retirarte: necesitas 33.3%', 'Igualar: eres favorito'],
    x: 'El precio es 33 / 166 = 19.9%, casi exactamente tu 19.6%, así que unas pocas fichas extra ganadas cuando ligas hacen rentable el call.',
    w: { b: 'El 33.3% es el precio de una apuesta del tamaño del bote; esta es de un tercio del bote, cerca del 20%.', c: 'Ligar cerca de una vez de cada cinco no basta por sí solo. Las tres fichas extra marcan la diferencia.' } });

add('price-of-a-call', 7, 'scenario', { ans: 'a', sc: { heroCards: ['Qd', 'Jd'], board: ['Ad', '7d', '3c', '2s'], pot: 100, toCall: 100 } },
  { p: 'Same turn, but now the villain bets 100 into 100. You win only when your flush hits (19.6%). With no further betting, what is your play?',
    o: ['Fold', 'Call'],
    x: 'A full-pot bet needs 33.3% equity and your draw hits only 19.6%: a clear fold unless large implied odds exist.',
    w: { b: 'You would need 33.3% and you have 19.6%; the call loses chips on average.' } },
  { p: 'El mismo turn, pero ahora el villano apuesta 100 en un bote de 100. Solo ganas cuando ligas el color (19.6%). Sin más apuestas, ¿qué haces?',
    o: ['Retirarte', 'Igualar'],
    x: 'Una apuesta del tamaño del bote requiere 33.3% de equity y tu proyecto liga solo el 19.6%: una retirada clara salvo que haya grandes probabilidades implícitas.',
    w: { b: 'Necesitarías 33.3% y tienes 19.6%; el call pierde fichas en promedio.' } });

add('price-of-a-call', 8, 'choice', { ans: 'a', sc: { pot: 100, toCall: 50 } },
  { p: 'The pot is 100 and the villain bets 50. What is the price to call?',
    o: ['25%', '33.3%', '50%', '20%'],
    x: 'Include your own call: 50 / (100 + 50 + 50) = 50 / 200 = 25%.',
    w: { b: '50 / 150 forgets to add your own call to the denominator, the most common beginner mistake.', c: '50 / 100 compares the bet with the old pot only.' } },
  { p: 'El bote es de 100 y el villano apuesta 50. ¿Cuál es el precio para igualar?',
    o: ['25%', '33.3%', '50%', '20%'],
    x: 'Incluye tu propio call: 50 / (100 + 50 + 50) = 50 / 200 = 25%.',
    w: { b: '50 / 150 olvida sumar tu propio call al denominador, el error de principiante más común.', c: '50 / 100 compara la apuesta solo con el bote anterior.' } });

add('price-of-a-call', 9, 'truefalse', { ans: 'f' },
  { p: 'Facing a full-pot bet on the river, your bluff-catcher must be good more than half the time to call.',
    x: 'A full-pot bet needs only 33.3% equity, so catching a bluff more than 1 time in 3 makes the call profitable.' },
  { p: 'Frente a una apuesta del tamaño del bote en el river, tu mano para pagar faroles debe ganar más de la mitad de las veces para igualar.',
    x: 'Una apuesta del tamaño del bote requiere solo 33.3% de equity, así que atrapar un farol más de 1 de cada 3 veces hace rentable el call.' });

add('price-of-a-call', 10, 'choice', { ans: 'a' },
  { p: 'The pot holds 40 after your opponent\'s bet, and calling costs 20. What is your break-even chance?',
    o: ['33.3%', '50%', '25%', '20%'],
    x: 'You would invest 20 of a final 60, so 20 / 60 = 33.3%.',
    w: { b: '20 / 40 leaves your own call out of the final pot.' } },
  { p: 'El bote tiene 40 después de la apuesta de tu rival e igualar cuesta 20. ¿Cuál es tu probabilidad de equilibrio?',
    o: ['33.3%', '50%', '25%', '20%'],
    x: 'Invertirías 20 de un bote final de 60, así que 20 / 60 = 33.3%.',
    w: { b: '20 / 40 deja tu propio call fuera del bote final.' } });

// ─── Lesson 3.4.4: Expected Value And Implied Odds ────────────────────────

add('beyond-one-result', 1, 'choice', { ans: 'a' },
  { p: 'A call wins chips on average over thousands of repeats, but it loses this time. What kind of decision is it?',
    o: ['+EV', '-EV', 'A mistake'],
    x: 'EV is the average result over many repeats, so a call that wins on average is +EV even when it loses today.',
    w: { b: '-EV means it loses on average; this call wins on average.', c: 'One losing result does not make a +EV decision a mistake.' } },
  { p: 'Un call gana fichas en promedio a lo largo de miles de repeticiones, pero esta vez pierde. ¿Qué tipo de decisión es?',
    o: ['+EV', '-EV', 'Un error'],
    x: 'El EV es el resultado promedio de muchas repeticiones, así que un call que gana en promedio es +EV aunque hoy pierda.',
    w: { b: '-EV significa que pierde en promedio; este call gana en promedio.', c: 'Un resultado perdedor no convierte en error una decisión +EV.' } });

add('beyond-one-result', 5, 'scenario', { ans: 'a', sc: { heroCards: ['5s', '5d'] } },
  { p: 'Why can calling a 3BB raise with 5♠ 5♦ be profitable when you flop a set only about 1 time in 8.5?',
    o: ['Implied odds: you win extra chips on later streets when you hit', 'Pocket fives are usually ahead', 'The price before the flop pays for it alone'],
    x: 'When you do flop a set, you can win many more chips on later streets, and those future chips pay for the misses.',
    w: { b: 'Small pairs often face higher cards and are not usually ahead after the flop.', c: 'The price alone is too high; the future chips are what make the call work.' } },
  { p: '¿Por qué igualar una subida de 3BB con 5♠ 5♦ puede ser rentable si solo ligas un set en el flop cerca de 1 vez de cada 8.5?',
    o: ['Probabilidades implícitas: ganas fichas extra en calles posteriores cuando ligas', 'Un par de cincos suele ir por delante', 'El precio antes del flop lo paga por sí solo'],
    x: 'Cuando sí ligas un set en el flop, puedes ganar muchas más fichas en calles posteriores, y esas fichas futuras pagan las veces que fallas.',
    w: { b: 'Los pares pequeños a menudo enfrentan cartas más altas y no suelen ir por delante después del flop.', c: 'El precio por sí solo es demasiado alto; las fichas futuras son las que hacen funcionar el call.' } });

add('beyond-one-result', 0, 'choice', { ans: 'a' },
  { p: 'What does expected value describe?',
    o: ['The average result of repeating a decision', 'The result of this one hand', 'The most you could possibly win'],
    x: 'EV is the average result if you made the same decision many times, so a single win or loss does not decide it.' },
  { p: '¿Qué describe el valor esperado?',
    o: ['El resultado promedio de repetir una decisión', 'El resultado de esta mano', 'Lo máximo que podrías ganar'],
    x: 'El EV es el resultado promedio si tomaras la misma decisión muchas veces, así que una sola victoria o derrota no lo decide.' });

add('beyond-one-result', 2, 'choice', { ans: 'a' },
  { p: 'Which formula gives EV(Call)?',
    o: ['Win% × chips won − Lose% × chips risked', 'Win% × the pot', 'Chips won − chips risked'],
    x: 'EV(Call) = (% Win × Chips You Win) − (% Lose × Chips You Risk), so both sides are weighted by how often they happen.',
    w: { b: 'This ignores what you lose when you miss.', c: 'Without the percentages this ignores how often each result happens.' } },
  { p: '¿Qué fórmula da el EV(Call)?',
    o: ['% gana × ganado − % pierde × arriesgado', '% gana × el bote', 'Fichas ganadas − fichas arriesgadas'],
    x: 'EV(Call) = (% de victoria × fichas que ganas) − (% de derrota × fichas que arriesgas), así que cada lado pesa según su frecuencia.',
    w: { b: 'Esto ignora lo que pierdes cuando no ligas.', c: 'Sin los porcentajes ignora con qué frecuencia ocurre cada resultado.' } });

add('beyond-one-result', 3, 'scenario', { ans: 'a', sc: { heroCards: ['Qh', '7h'], board: ['Kh', '4h', '2c'], pot: 100, toCall: 50 } },
  { p: 'Flop: a 50-chip all-in into a 100-chip pot, 150 to win. Your clean flush draw wins 35%. What is the EV of calling?',
    o: ['About +19.9 chips', 'About −32.5 chips', 'About +52.5 chips', 'Exactly 0'],
    x: 'The wins contribute about 52.45 chips and the losses cost about 32.52. Subtracting gives an average gain of about 19.9 chips.',
    w: { b: '−32.52 is only the losing side of the formula.', c: '+52.45 is only the winning side; subtract what you lose when you miss.', d: 'The winning side clearly outweighs the losing side.' } },
  { p: 'Flop: un all-in de 50 fichas en un bote de 100, 150 por ganar. Tu proyecto de color limpio gana el 35%. ¿Cuál es el EV de igualar?',
    o: ['Cerca de +19.9 fichas', 'Cerca de −32.5 fichas', 'Cerca de +52.5 fichas', 'Exactamente 0'],
    x: 'Las victorias aportan unas 52.45 fichas y las derrotas cuestan unas 32.52. La diferencia es una ganancia media de unas 19.9 fichas.',
    w: { b: '−32.52 es solo el lado perdedor de la fórmula.', c: '+52.45 es solo el lado ganador; resta lo que pierdes cuando no ligas.', d: 'El lado ganador supera claramente al lado perdedor.' } });

add('beyond-one-result', 4, 'scenario', { ans: 'a', sc: { heroCards: ['Qh', '7h'], board: ['Kh', '4h', '2c', '9s'], pot: 100, toCall: 50 } },
  { p: 'The same 50-chip bet into 100 comes on the turn, where your flush draw wins 19.6%. What is the direct EV of calling?',
    o: ['About −10.9 chips', 'About +19.9 chips', 'Exactly 0', 'About +10.9 chips'],
    x: 'With one card left, 9/46 × 150 is about 29.3 and 37/46 × 50 is about 40.2, so the call loses about 10.9 chips unless you win more on the river.',
    w: { b: '+19.9 is the flop figure with two cards to come.', d: 'Right size, wrong sign: the losing side is bigger here.' } },
  { p: 'La misma apuesta de 50 fichas en un bote de 100 llega en el turn, donde tu proyecto de color gana el 19.6%. ¿Cuál es el EV directo de igualar?',
    o: ['Cerca de −10.9 fichas', 'Cerca de +19.9 fichas', 'Exactamente 0', 'Cerca de +10.9 fichas'],
    x: 'Con una carta por salir, 9/46 × 150 da unas 29.3 fichas y 37/46 × 50 da unas 40.2, así que el call pierde cerca de 10.9 fichas salvo que ganes más en el river.',
    w: { b: '+19.9 es la cifra del flop con dos cartas por salir.', d: 'Tamaño correcto, signo equivocado: aquí pesa más el lado perdedor.' } });

add('beyond-one-result', 6, 'choice', { ans: 'a' },
  { p: 'How often does a pocket pair flop a set or better?',
    o: ['11.8%', '25%', '4%', '35%'],
    x: 'A pocket pair flops a set or better 11.8% of the time, so set mining needs big extra winnings when you hit.',
    w: { d: '35% is the chance to complete a flopped flush draw by the river.' } },
  { p: '¿Con qué frecuencia un par de mano liga un set o algo mejor en el flop?',
    o: ['11.8%', '25%', '4%', '35%'],
    x: 'Un par de mano liga un set o algo mejor en el flop el 11.8% de las veces, así que buscar sets necesita grandes ganancias extra cuando ligas.',
    w: { d: 'El 35% es la probabilidad de completar un proyecto de color en el turn o el river.' } });

add('beyond-one-result', 7, 'scenario', { ans: 'a', sc: { heroCards: ['5c', '5d'], stack: 30 } },
  { p: 'A player raises to 3BB and you hold 5♣ 5♦. You and the raiser both have 30BB. What does the 15-to-1 rule say?',
    o: ['Fold: 30BB is under 45BB', 'Call: set mining always pays', 'Call: you need only 15BB'],
    x: 'Both stacks should be at least 15 times the call: 15 × 3BB = 45BB. At 30BB the stacks fall short of that guideline.',
    w: { b: 'You flop a set only 11.8% of the time; without deep stacks the hits do not pay for the misses.', c: 'The rule is 15 times the call size, not 15BB.' } },
  { p: 'Un jugador sube a 3BB y tienes 5♣ 5♦. Tú y quien subió tienen 30BB. ¿Qué dice la regla de 15 a 1?',
    o: ['Retirarte: 30BB es menos de 45BB', 'Igualar: buscar sets siempre paga', 'Igualar: solo necesitas 15BB'],
    x: 'Ambos stacks deberían ser al menos 15 veces el call: 15 × 3BB = 45BB. Con 30BB los stacks no alcanzan ese umbral orientativo.',
    w: { b: 'Ligas un set solo el 11.8% de las veces; sin stacks profundos los aciertos no pagan los fallos.', c: 'La regla es 15 veces el tamaño del call, no 15BB.' } });

add('beyond-one-result', 8, 'multi', { ans: ['a', 'b'] },
  { p: 'Which hands are easier to disguise and may earn extra bets?',
    o: ['A hidden set', 'A disguised wheel straight', 'A flush when the fourth spade lands'],
    x: 'Disguised hands can earn extra bets. Obvious draws often have lower implied odds: when the fourth spade hits, opponents often stop paying you off.',
    w: { c: 'Everyone sees the four-flush board, so opponents often stop paying.' } },
  { p: '¿Qué manos son más fáciles de disimular y pueden ganar apuestas extra?',
    o: ['Un set oculto', 'Una escalera al cinco disimulada', 'Un color cuando cae la cuarta pica'],
    x: 'Las manos disimuladas pueden cobrar más. Los proyectos evidentes suelen tener peores probabilidades implícitas: cuando cae la cuarta pica, los rivales a menudo dejan de pagarte.',
    w: { c: 'Todos ven el tablero de cuatro picas, así que los rivales a menudo dejan de pagar.' } });

add('beyond-one-result', 9, 'truefalse', { ans: 'f' },
  { p: 'You called with a good price and lost the hand, so the call must have been a mistake.',
    x: 'A call can be profitable on average even if it loses this particular hand. Judge it by writing down both the possible wins and losses.' },
  { p: 'Igualaste con un buen precio y perdiste la mano, así que el call tuvo que ser un error.',
    x: 'Un call puede ser rentable en promedio aunque pierda esta mano en particular. Júzgalo anotando tanto las posibles ganancias como las pérdidas.' });

// ─── Lesson 3.4.5: Stack-To-Pot Ratio ─────────────────────────────────────

add('stacks-and-the-pot', 1, 'choice', { ans: 'a' },
  { p: 'When do you measure the initial postflop SPR?',
    o: ['When the flop arrives', 'Before the cards are dealt', 'On the river'],
    x: 'SPR divides the smaller remaining stack by the pot when the flop arrives, after the preflop betting is done.',
    w: { b: 'Blinds and antes can already be in the pot, but preflop betting has yet to finish.', c: 'By the river most of the betting is done; SPR is measured on the flop to plan every street.' } },
  { p: '¿Cuándo mides el SPR inicial postflop?',
    o: ['Cuando llega el flop', 'Antes de repartir las cartas', 'En el river'],
    x: 'El SPR divide el stack restante más pequeño entre el bote cuando llega el flop, después de las apuestas antes del flop.',
    w: { b: 'Las ciegas y los antes ya pueden estar en el bote, pero faltan las apuestas preflop.', c: 'En el river ya pasaron casi todas las apuestas; el SPR se mide en el flop para planear cada calle.' } });

add('stacks-and-the-pot', 2, 'order', { ans: ['c', 'a', 'b'] },
  { p: 'With 100BB stacks, order these pots from the highest SPR to the lowest.',
    o: ['A 3-bet pot', 'A 4-bet pot', 'A single-raised pot'],
    x: 'Each extra raise grows the pot and shrinks the stacks: about 17.7 in a single-raised pot, 4.7 in a 3-bet pot and 1.5 in a 4-bet pot.' },
  { p: 'Con stacks de 100BB, ordena estos botes del SPR más alto al más bajo.',
    o: ['Un bote de 3-bet', 'Un bote de 4-bet', 'Un bote con una sola subida'],
    x: 'Cada subida extra agranda el bote y achica los stacks: cerca de 17.7 en un bote con una sola subida, 4.7 en un bote de 3-bet y 1.5 en un bote de 4-bet.' });

add('stacks-and-the-pot', 0, 'choice', { ans: 'a', sc: { pot: 30 } },
  { p: 'The pot is 30. One player has 90 behind and the other has 150. What is the stack-to-pot ratio?',
    o: ['3', '5', '8', '1'],
    x: 'Divide the smaller remaining stack by the pot: 90 / 30 = 3.',
    w: { b: '150 / 30 uses the bigger stack; chips above the smaller stack cannot be won.', c: 'Do not add the stacks together; use only the smaller one.' } },
  { p: 'El bote es de 30. Un jugador tiene 90 detrás y el otro 150. ¿Cuál es la proporción entre stack y bote?',
    o: ['3', '5', '8', '1'],
    x: 'Divide el stack restante más pequeño entre el bote: 90 / 30 = 3.',
    w: { b: '150 / 30 usa el stack más grande; las fichas por encima del stack más pequeño no se pueden ganar.', c: 'No sumes los stacks; usa solo el más pequeño.' } });

add('stacks-and-the-pot', 3, 'multi', { ans: ['a', 'b'] },
  { p: 'The SPR is under 4. Tap every hand type that is usually happy to play for stacks.',
    o: ['Overpairs like QQ', 'Top pair, good kicker', 'Speculative draws', 'Bottom pair'],
    x: 'At low SPR, top pair with a good kicker and overpairs like QQ, KK and AA are usually happy to get it all in. Speculative draws lose implied odds.',
    w: { c: 'With few chips behind, draws lose the implied odds they depend on.', d: 'Bottom pair is not among the hands this page commits with.' } },
  { p: 'El SPR es menor que 4. Toca cada tipo de mano que normalmente está contento de jugarse el stack.',
    o: ['Overpairs como QQ', 'Par más alto, buen kicker', 'Proyectos especulativos', 'Par más bajo'],
    x: 'Con SPR bajo, el par más alto con buen kicker y las overpairs como QQ, KK y AA normalmente están contentos de ir all-in. Los proyectos especulativos pierden probabilidades implícitas.',
    w: { c: 'Con pocas fichas detrás, los proyectos pierden las probabilidades implícitas de las que dependen.', d: 'El par más bajo no está entre las manos con las que esta página se compromete.' } });

add('stacks-and-the-pot', 4, 'choice', { ans: 'a' },
  { p: 'In a 100BB 3-bet pot, 91BB remain behind with 19.5BB in the pot. What is the SPR?',
    o: ['4.7', '1.5', '9.1', '17.7'],
    x: '91 / 19.5 is about 4.7, a medium SPR: strong top pairs and overpairs can still get in on dry boards, with care against big raises.',
    w: { b: '1.5 is the 4-bet pot example.', d: '17.7 is the single-raised pot example.' } },
  { p: 'En un bote de 3-bet con 100BB quedan 91BB detrás y hay 19.5BB en el bote. ¿Cuál es el SPR?',
    o: ['4.7', '1.5', '9.1', '17.7'],
    x: '91 / 19.5 es cerca de 4.7, un SPR medio: los pares altos fuertes y las overpairs todavía pueden ir all-in en tableros secos, con cuidado ante subidas grandes.',
    w: { b: '1.5 es el ejemplo del bote de 4-bet.', d: '17.7 es el ejemplo del bote con una sola subida.' } });

add('stacks-and-the-pot', 5, 'truefalse', { ans: 'f' },
  { p: 'At an SPR of 17.7, one pair is usually strong enough to play for 100BB.',
    x: 'High SPR, over 10, rarely suits one pair. Deep stacks reward two pair or better: sets, straights and nut flushes.' },
  { p: 'Con un SPR de 17.7, un solo par normalmente es lo bastante fuerte para jugarse 100BB.',
    x: 'Un SPR alto, de más de 10, rara vez le sirve a un solo par. Los stacks profundos premian el doble par o algo mejor: sets, escaleras y colores máximos.' });

add('stacks-and-the-pot', 6, 'scenario', { ans: 'a', sc: { heroCards: ['Ah', 'Kd'], board: ['Kc', '8s', '3d'] } },
  { p: 'In a 4-bet pot (SPR 1.5) you hold A♥ K♦ on K♣ 8♠ 3♦ and face a shove. You estimate 45% equity. With no fees, what is your play?',
    o: ['Call: commit with top pair, top kicker', 'Fold: one pair is not enough'],
    x: 'Your 45% equity exceeds the 37.5% needed at SPR 1.5.',
    w: { b: 'Compare your estimated equity with the price before folding one pair.' } },
  { p: 'En un bote de 4-bet (SPR 1.5) tienes A♥ K♦ en K♣ 8♠ 3♦ y tu rival va all-in. Estimas un 45% de equity. Sin comisión, ¿qué haces?',
    o: ['Igualar: comprometerte con par alto', 'Retirarte: un par no basta'],
    x: 'Tu 45% de equity supera el 37.5% que necesitas con un SPR de 1.5.',
    w: { b: 'Compara tu equity estimada con el precio antes de retirarte con un par.' } });

add('stacks-and-the-pot', 7, 'scenario', { ans: 'a', sc: { heroCards: ['Ah', 'Kd'], board: ['Kc', '8s', '3d', '5h', '2c'] } },
  { p: 'Deep single-raised pot (SPR 17.7). A tight opponent who rarely bluffs or overplays a pair check-raised the turn and shoves 80BB on the river. What is your play?',
    o: ['Fold: often behind a set or two pair', 'Call: top pair, top kicker'],
    x: 'Against this opponent, too few bluffs and weaker hands reach the river shove to justify calling.',
    w: { b: 'At SPR 17.7 one pair of kings is usually behind after a turn check-raise and river shove.' } },
  { p: 'Bote profundo con una sola subida (SPR 17.7). Un rival que casi nunca va de farol ni sobrevalora un par hizo check-raise en el turn y apuesta sus últimas 80BB en el river. ¿Qué haces?',
    o: ['Retirarte: suele ir detrás de set o doble par', 'Igualar: par alto y mejor kicker'],
    x: 'Contra este rival, hay muy pocos faroles y manos peores en el all-in del river para justificar el call.',
    w: { b: 'Con SPR 17.7, un solo par de reyes normalmente va por detrás tras un check-raise en el turn y un all-in en el river.' } });

add('stacks-and-the-pot', 8, 'multi', { ans: ['a', 'b', 'c'] },
  { p: 'Tap the speculative hands that benefit from a high SPR (over 10).',
    o: ['76s', '44', '98s', 'AKo', 'QQ'],
    x: 'Suited connectors and small pairs want deep stacks so their well-hidden strong hands win big pots. QQ+ and AK prefer to 3-bet and lower the SPR.',
    w: { d: 'AK plays well when a 3-bet lowers the SPR.', e: 'QQ is one of the big pairs that 3-bets to lower the SPR.' } },
  { p: 'Toca las manos especulativas que se benefician de un SPR alto (más de 10).',
    o: ['76s', '44', '98s', 'AKo', 'QQ'],
    x: 'Los conectores suited y los pares pequeños quieren stacks profundos para que sus manos fuertes bien escondidas ganen botes grandes. QQ+ y AK prefieren hacer 3-bet y bajar el SPR.',
    w: { d: 'AK se juega bien cuando un 3-bet baja el SPR.', e: 'QQ es uno de los pares grandes que hacen 3-bet para bajar el SPR.' } });

add('stacks-and-the-pot', 9, 'choice', { ans: 'a', sc: { pot: 20, stack: 300 } },
  { p: 'You have 300 behind, your opponent has 80, and the pot is 20. What is the SPR?',
    o: ['4', '15', '19', '3'],
    x: 'Use the effective, smaller stack: 80 / 20 = 4. Chips above your opponent\'s stack cannot be won or lost.',
    w: { b: '300 / 20 uses your stack, but only 80 can be won or lost.', c: 'Never add the two stacks together.' } },
  { p: 'Tienes 300 detrás, tu rival tiene 80 y el bote es de 20. ¿Cuál es el SPR?',
    o: ['4', '15', '19', '3'],
    x: 'Usa el stack efectivo, el más pequeño: 80 / 20 = 4. Las fichas por encima del stack de tu rival no se pueden ganar ni perder.',
    w: { b: '300 / 20 usa tu stack, pero solo se pueden ganar o perder 80.', c: 'Nunca sumes los dos stacks.' } });

add('stacks-and-the-pot', 10, 'choice', { ans: 'a', sc: { pot: 50, stack: 100 } },
  { p: 'The pot is 50 and the shorter remaining stack is 100, an SPR of 2. What share of that stack does a pot-sized bet use?',
    o: ['Half', 'One third', 'All of it', 'One quarter'],
    x: 'A pot-sized bet is 50, and 50 of 100 is half. With SPR 3 the same bet would use one third.',
    w: { b: 'One third fits an SPR of 3, like a pot of 20 with 60 behind.', c: 'Only an SPR of 1 lets one pot-sized bet use the whole stack.' } },
  { p: 'El bote es de 50 y el stack restante más corto es de 100, un SPR de 2. ¿Qué parte de ese stack usa una apuesta del tamaño del bote?',
    o: ['La mitad', 'Un tercio', 'Todo', 'Un cuarto'],
    x: 'Una apuesta del tamaño del bote es 50, y 50 de 100 es la mitad. Con SPR 3 la misma apuesta usaría un tercio.',
    w: { b: 'Un tercio corresponde a un SPR de 3, como un bote de 20 con 60 detrás.', c: 'Solo con un SPR de 1 una apuesta del tamaño del bote usa todo el stack.' } });
