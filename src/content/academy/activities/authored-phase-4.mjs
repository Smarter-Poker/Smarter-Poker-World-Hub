// Hand-authored interactive activities for Course 1, Phase 4 teaching pages
// (lessons 4.1.1 to 4.4.5). Dependency-free ES module.
//
// Shape: AUTHORED_ACTIVITIES[lessonId][pageIndex] = { en: Activity, es: Activity }
// pageIndex is the 0-based index into buildLessonReaderPages(lesson).
// English and Spanish share type, option ids, order, answer, cards and numbers.

const IDS = ['a', 'b', 'c', 'd', 'e', 'f'];
const TF = { en: ['True', 'False'], es: ['Verdadero', 'Falso'] };

function side(spec, lang) {
  const text = spec[lang];
  const ids = spec.type === 'truefalse' ? ['t', 'f'] : IDS.slice(0, text.o.length);
  const labels = spec.type === 'truefalse' ? TF[lang] : text.o;
  const options = ids.map((id, i) => {
    const option = { id, label: labels[i] };
    if (spec.cards && spec.cards[id]) option.cards = spec.cards[id].slice();
    return option;
  });
  const activity = { type: spec.type, prompt: text.p, options, answer: Array.isArray(spec.answer) ? spec.answer.slice() : spec.answer, explain: text.x };
  if (spec.scenario || text.pos || text.note) {
    const scenario = { ...(spec.scenario || {}) };
    for (const key of ['heroCards', 'board', 'villainCards']) if (scenario[key]) scenario[key] = scenario[key].slice();
    if (text.pos) scenario.position = text.pos;
    if (text.note) scenario.note = text.note;
    activity.scenario = scenario;
  }
  if (text.w) activity.wrong = { ...text.w };
  return activity;
}

function act(spec) {
  return { en: side(spec, 'en'), es: side(spec, 'es') };
}

const L = {};
function put(lessonId, pageIndex, spec) {
  (L[lessonId] ||= {})[String(pageIndex)] = act(spec);
}

// ─── Lesson 4.1.1: Name what you have, sort it into a bucket ───────────────
put('what-the-flop-gave-you', 2, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['As', 'Qd'], board: ['Qh', '7c', '2s'] },
  en: {
    p: 'You hold ace-queen and the flop comes Q-7-2. What do you have?',
    o: ['An overpair', 'Top pair, ace kicker', 'Middle pair', 'A gutshot'],
    x: 'Your queen pairs the highest board card, so this is top pair, and your ace is the kicker.',
    w: { a: 'An overpair is a pocket pair above every board card. You paired a board card instead.', c: 'Middle pair pairs a lower board card. The queen is the highest card here.', d: 'A gutshot is a straight draw needing one middle rank. You already have a pair.' },
  },
  es: {
    p: 'Tienes as-dama y el flop sale Q-7-2. ¿Qué tienes?',
    o: ['Un par superior', 'Par mayor, kicker as', 'Par medio', 'Un gutshot'],
    x: 'Tu dama empareja la carta más alta del tablero, así que es par mayor, y tu as es el kicker.',
    w: { a: 'Un par superior es un par de mano más alto que todo el tablero. Tú emparejaste una carta del tablero.', c: 'El par medio empareja una carta más baja del tablero. La dama es aquí la carta más alta.', d: 'Un gutshot es un proyecto de escalera que necesita un valor del medio. Tú ya tienes un par.' },
  },
});

put('what-the-flop-gave-you', 3, {
  type: 'multi', answer: ['a', 'c', 'e'],
  scenario: { board: ['9s', '6d', '2c'] },
  cards: { a: ['Jh', 'Jc'], b: ['8h', '8c'], c: ['Th', 'Td'], d: ['Ah', '9h'], e: ['Qs', 'Qc'] },
  en: {
    p: 'The flop is 9-6-2. Tap every hand that is an overpair.',
    o: ['Jacks', 'Eights', 'Tens', 'Ace-nine', 'Queens'],
    x: 'An overpair is a pocket pair higher than every board card. Eights sit below the nine, so they are an underpair.',
    w: { b: 'Eights are below the 9 on the board, which makes them an underpair.', d: 'Ace-nine pairs the top board card. That is top pair, not a pocket pair.' },
  },
  es: {
    p: 'El flop es 9-6-2. Toca cada mano que sea un par superior.',
    o: ['Jotas', 'Ochos', 'Dieces', 'As-nueve', 'Damas'],
    x: 'Un par superior es un par de mano más alto que todas las cartas del tablero. Los ochos están por debajo del nueve, así que son un par inferior.',
    w: { b: 'Los ochos están por debajo del 9 del tablero, lo que los convierte en un par inferior.', d: 'As-nueve empareja la carta más alta del tablero. Eso es par mayor, no un par de mano.' },
  },
});

put('what-the-flop-gave-you', 4, {
  type: 'order', answer: ['b', 'c', 'a'],
  en: {
    p: 'Order these draws from most outs to fewest.',
    o: ['Gutshot', 'Flush draw', 'Open-ended straight draw'],
    x: 'A flush draw has 9 outs, an open-ended straight draw 8 and a gutshot only 4.',
  },
  es: {
    p: 'Ordena estos proyectos de más outs a menos.',
    o: ['Gutshot', 'Proyecto de color', 'Proyecto de escalera abierta'],
    x: 'Un proyecto de color tiene 9 outs, un proyecto de escalera abierta 8 y un gutshot solo 4.',
  },
});

put('what-the-flop-gave-you', 5, {
  type: 'truefalse', answer: 't',
  scenario: { heroCards: ['Ks', 'Qd'], board: ['9c', '5h', '2d'] },
  en: {
    p: 'With K-Q on 9-5-2 you have no pair and no real draw. Players call this air.',
    x: 'True. King-high with no pair and no draw is nothing, which players call air.',
  },
  es: {
    p: 'Con K-Q en 9-5-2 no tienes par ni un proyecto real. Los jugadores lo llaman aire.',
    x: 'Verdadero. Rey alto sin par ni proyecto es nada, lo que los jugadores llaman aire.',
  },
});

put('what-the-flop-gave-you', 7, {
  type: 'choice', answer: 'b',
  cards: { a: ['Kh', '7d', '2c'], b: ['Js', 'Ts', '9h'] },
  en: {
    p: 'You flop top pair with an ace kicker. On which flop is that hand more fragile?',
    o: ['K-7-2, three suits', 'J-10-9, two spades'],
    x: 'On J-10-9 with two spades, straights and flush draws are everywhere, so the same top pair is much weaker.',
    w: { a: 'On K-7-2 in three suits few hands beat you or draw well, so top pair is strong there.' },
  },
  es: {
    p: 'Ligas par mayor con el as como kicker. ¿En qué flop es más frágil esa mano?',
    o: ['K-7-2, tres palos', 'J-10-9, dos picas'],
    x: 'En J-10-9 con dos picas hay escaleras y proyectos de color por todas partes, así que el mismo par mayor es mucho más débil.',
    w: { a: 'En K-7-2 de tres palos pocas manos te ganan o tienen buenos proyectos, así que ahí el par mayor es fuerte.' },
  },
});

put('what-the-flop-gave-you', 8, {
  type: 'multi', answer: ['a', 'b', 'd'],
  en: {
    p: 'Tap every hand that belongs in Bucket 1, very strong.',
    o: ['Two pair', 'A set', 'An overpair', 'A flush', 'Top pair, good kicker'],
    x: 'Bucket 1 holds two pair, sets, straights, flushes and better. Overpairs and top pair with a good kicker are Bucket 2.',
    w: { c: 'An overpair is a strong one pair hand, Bucket 2.', e: 'Top pair with a good kicker is Bucket 2: bet for value, but slow down if raised big.' },
  },
  es: {
    p: 'Toca cada mano que pertenece a la Categoría 1, muy fuerte.',
    o: ['Doble par', 'Un set', 'Un par superior', 'Un color', 'Par mayor, buen kicker'],
    x: 'La Categoría 1 incluye doble par, sets, escaleras, colores y mejores. Los pares superiores y el par mayor con buen kicker son Categoría 2.',
    w: { c: 'Un par superior es un par fuerte, Categoría 2.', e: 'Par mayor con buen kicker es Categoría 2: apuesta por valor, pero frena si te suben fuerte.' },
  },
});

put('what-the-flop-gave-you', 9, {
  type: 'scenario', answer: 'c',
  scenario: { heroCards: ['9h', '9c'], board: ['Kd', '7s', '2h'] },
  en: {
    p: 'Your nines are an underpair on K-7-2. Which plan fits this bucket?',
    o: ['Build a big pot', 'Fold to any bet now', 'Keep the pot small'],
    x: 'An underpair is Bucket 3, medium: keep the pot small and try to reach showdown cheaply.',
    w: { a: 'Building a big pot is for Bucket 1. With a medium hand, only better hands stay in.', b: 'Weak hands with no pair give up to bets. A medium pair can still win at showdown.' },
  },
  es: {
    p: 'Tus nueves son un par inferior en K-7-2. ¿Qué plan encaja con esta categoría?',
    o: ['Hacer un bote grande', 'Retirarte ante cualquier apuesta', 'Mantener el bote pequeño'],
    x: 'Un par inferior es Categoría 3, media: mantén el bote pequeño e intenta llegar al enfrentamiento final gastando poco.',
    w: { a: 'Hacer un bote grande es para la Categoría 1. Con una mano media solo siguen las manos mejores.', b: 'Las manos débiles sin par abandonan ante una apuesta. Un par medio todavía puede ganar en el enfrentamiento final.' },
  },
});

put('what-the-flop-gave-you', 11, {
  type: 'multi', answer: ['a', 'c'],
  en: {
    p: 'Tap the two classic bucket mistakes.',
    o: ['Huge pot with a Bucket 3 hand', 'Small pot with middle pair', 'Checking Bucket 1 again and again', 'Betting a set on the flop'],
    x: 'A huge pot with a medium hand only gets paid by better hands, and checking a very strong hand again and again lets weaker hands never pay you.',
    w: { b: 'Keeping the pot small with middle pair is exactly the Bucket 3 plan.', d: 'Betting a set builds the pot, which is the right Bucket 1 plan.' },
  },
  es: {
    p: 'Toca los dos errores clásicos de categoría.',
    o: ['Bote enorme con Categoría 3', 'Bote pequeño con par medio', 'Pasar una y otra vez con Categoría 1', 'Apostar un set en el flop'],
    x: 'Un bote enorme con una mano media solo lo pagan manos mejores, y pasar una y otra vez con una mano muy fuerte hace que las manos más débiles nunca te paguen.',
    w: { b: 'Mantener el bote pequeño con par medio es justo el plan de la Categoría 3.', d: 'Apostar un set hace crecer el bote, que es el plan correcto de la Categoría 1.' },
  },
});

put('what-the-flop-gave-you', 12, {
  type: 'scenario', answer: 'd',
  scenario: { heroCards: ['Ac', 'Qd'], board: ['Jh', 'Ts', '4c'] },
  en: {
    p: 'You hold ace-queen on J-10-4. What do you have?',
    o: ['Top pair', 'Open-ended straight draw', 'Air', 'A gutshot'],
    x: 'Ace, queen, jack and ten need exactly one rank, a king, to make a straight. That one-card draw is a gutshot with 4 outs.',
    w: { a: 'Neither your ace nor your queen pairs the board.', b: 'An open-ended draw can finish at either end. Here only a king works.', c: 'You do hold a real draw: any king gives you a straight.' },
  },
  es: {
    p: 'Tienes as-dama en J-10-4. ¿Qué tienes?',
    o: ['Par mayor', 'Proyecto de escalera abierta', 'Aire', 'Un gutshot'],
    x: 'As, dama, jota y diez necesitan exactamente un valor, un rey, para hacer escalera. Ese proyecto de una sola carta es un gutshot con 4 outs.',
    w: { a: 'Ni tu as ni tu dama emparejan el tablero.', b: 'Un proyecto abierto se completa por cualquiera de los dos extremos. Aquí solo sirve un rey.', c: 'Sí tienes un proyecto real: cualquier rey te da escalera.' },
  },
});

// ─── Lesson 4.1.2: Dry and wet flops ───────────────────────────────────────
put('read-the-flop', 2, {
  type: 'multi', answer: ['a', 'b', 'd'],
  cards: { a: ['Ks', '7d', '2c'], b: ['Ah', '8d', '3c'], c: ['Jh', 'Th', '8s'], d: ['Qs', 'Qd', '4h'], e: ['9c', '8c', '6d'] },
  en: {
    p: 'Tap every flop that is dry.',
    o: ['K-7-2', 'A-8-3', 'J-10-8', 'Q-Q-4', '9-8-6'],
    x: 'Dry flops have different suits, big gaps between ranks, or a pair on the board. J-10-8 and 9-8-6 are close together with two of a suit.',
    w: { c: 'J-10-8 with two hearts is connected and two-tone: a wet flop.', e: '9-8-6 with two clubs has close ranks and a flush draw: a wet flop.' },
  },
  es: {
    p: 'Toca cada flop que sea seco.',
    o: ['K-7-2', 'A-8-3', 'J-10-8', 'Q-Q-4', '9-8-6'],
    x: 'Los flops secos tienen palos distintos, grandes huecos entre valores o un par en el tablero. J-10-8 y 9-8-6 tienen valores cercanos y dos cartas de un palo.',
    w: { c: 'J-10-8 con dos corazones es conectado y de dos palos: un flop húmedo.', e: '9-8-6 con dos tréboles tiene valores cercanos y proyecto de color: un flop húmedo.' },
  },
});

put('read-the-flop', 3, {
  type: 'truefalse', answer: 'f',
  scenario: { board: ['Ks', '7d', '2c'] },
  en: {
    p: 'On a dry flop like K-7-2 in three suits, your opponent often holds a draw for your bet to charge.',
    x: 'False. On dry flops players mostly have a pair or nothing, so there are few draws for a bet to charge.',
  },
  es: {
    p: 'En un flop seco como K-7-2 de tres palos, tu rival a menudo tiene un proyecto al que cobrar con tu apuesta.',
    x: 'Falso. En los flops secos los jugadores casi siempre tienen un par o nada, así que hay pocos proyectos a los que cobrar.',
  },
});

put('read-the-flop', 5, {
  type: 'scenario', answer: 'c',
  scenario: { heroCards: ['Ac', 'Jd'], board: ['Jh', 'Th', '8s'] },
  cards: { a: ['Qh'], b: ['9c'], c: ['2c'], d: ['7h'] },
  en: {
    p: 'You have top pair on this wet flop. Which turn card is the safest for you?',
    o: ['Queen of hearts', 'Nine of clubs', 'Two of clubs', 'Seven of hearts'],
    x: 'Any heart, and any queen, nine or seven, can change who is ahead here. The 2♣ is none of those.',
    w: { a: 'A heart adds flush danger and a queen can make straights.', b: 'A nine can complete straights on J-10-8.', d: 'A seven can make straights and a heart helps flush draws.' },
  },
  es: {
    p: 'Tienes par mayor en este flop húmedo. ¿Qué carta del turn es la más segura para ti?',
    o: ['Dama de corazones', 'Nueve de tréboles', 'Dos de tréboles', 'Siete de corazones'],
    x: 'Cualquier corazón, y cualquier dama, nueve o siete, puede cambiar quién va por delante aquí. El 2♣ no es ninguna de ellas.',
    w: { a: 'Un corazón añade peligro de color y una dama puede hacer escaleras.', b: 'Un nueve puede completar escaleras en J-10-8.', d: 'Un siete puede hacer escaleras y un corazón ayuda a los proyectos de color.' },
  },
});

put('read-the-flop', 6, {
  type: 'choice', answer: 'a',
  en: {
    p: 'Why are medium hands in more danger on wet flops?',
    o: ['More rival hands are draws or better', 'Pairs never win on wet flops', 'Bets must always be tiny'],
    x: 'On wet flops more of your opponent’s hands are draws, two pairs and straights, so a medium hand is passed or beaten more often.',
    w: { b: 'Pairs can still win. They are just in more danger.', c: 'Texture changes bet size, but wet flops do not force tiny bets.' },
  },
  es: {
    p: '¿Por qué las manos medias corren más peligro en los flops húmedos?',
    o: ['Más manos rivales son proyectos o mejores', 'Los pares nunca ganan en flops húmedos', 'Las apuestas siempre deben ser mínimas'],
    x: 'En los flops húmedos más manos de tu rival son proyectos, dobles pares y escaleras, así que una mano media es superada con más frecuencia.',
    w: { b: 'Los pares todavía pueden ganar. Solo corren más peligro.', c: 'La textura cambia el tamaño de la apuesta, pero los flops húmedos no obligan a apuestas mínimas.' },
  },
});

put('read-the-flop', 7, {
  type: 'scenario', answer: 'c',
  scenario: { board: ['8c', '5c', '2c'] },
  en: {
    p: 'Ask the suits question. What kind of flop is this?',
    o: ['Rainbow', 'Two-tone', 'Monotone'],
    x: 'All three cards are clubs, so the flop is monotone.',
    w: { a: 'Rainbow means three different suits.', b: 'Two-tone means exactly two cards share a suit.' },
  },
  es: {
    p: 'Hazte la pregunta de los palos. ¿Qué tipo de flop es este?',
    o: ['Arcoíris', 'Dos palos', 'Monocolor'],
    x: 'Las tres cartas son tréboles, así que el flop es monocolor.',
    w: { a: 'Arcoíris significa tres palos distintos.', b: 'Dos palos significa que exactamente dos cartas comparten palo.' },
  },
});

put('read-the-flop', 8, {
  type: 'multi', answer: ['a', 'b', 'd', 'e'],
  en: {
    p: 'Ranks question: tap every flop whose ranks fit within a five-rank stretch.',
    o: ['J-10-8', '10-9-7', 'K-7-2', '9-8-6', 'Q-9-8', 'A-8-3'],
    x: 'When three ranks fit inside five in a row, straights become possible. K-7-2 and A-8-3 are spread too far apart.',
    w: { c: 'K down to 7 already spans seven ranks.', f: 'A-8-3 has big gaps, so it does not fit five in a row.' },
  },
  es: {
    p: 'Pregunta de los valores: toca cada flop cuyos valores caben en un tramo de cinco.',
    o: ['J-10-8', '10-9-7', 'K-7-2', '9-8-6', 'Q-9-8', 'A-8-3'],
    x: 'Cuando tres valores caben en cinco seguidos, las escaleras se vuelven posibles. K-7-2 y A-8-3 están demasiado separados.',
    w: { c: 'Del K al 7 ya hay siete valores.', f: 'A-8-3 tiene grandes huecos, así que no cabe en cinco seguidos.' },
  },
});

put('read-the-flop', 9, {
  type: 'truefalse', answer: 't',
  scenario: { board: ['Ks', '7d', '2c'] },
  en: {
    p: 'On K♠ 7♦ 2♣, nobody can hold a straight draw or a flush draw.',
    x: 'True. Three suits and big gaps leave no flush or straight draws, unlike J♥ 10♥ 8♠ where many turns change who is ahead.',
  },
  es: {
    p: 'En K♠ 7♦ 2♣, nadie puede tener un proyecto de escalera ni un proyecto de color.',
    x: 'Verdadero. Tres palos y grandes huecos no dejan proyectos de color ni de escalera, a diferencia de J♥ 10♥ 8♠, donde muchos turns cambian quién va por delante.',
  },
});

// ─── Lesson 4.1.3: Paired, monotone and ace-high flops ─────────────────────
put('paired-and-single-suit-boards', 2, {
  type: 'scenario', answer: 'b',
  scenario: { board: ['Qs', 'Qh', '5d'], villainCards: ['5c', '5s'] },
  en: {
    p: 'Your opponent shows 5-5 on Q-Q-5. What do they hold?',
    o: ['Two pair', 'Fives full of queens', 'Queens full of fives', 'Three fives only'],
    x: 'Three fives plus the pair of queens make a full house: fives full of queens.',
    w: { a: 'They have three fives, not just two pairs.', c: 'The three of a kind names the full house first. They hold three fives.', d: 'Three fives plus the board pair of queens is already a full house.' },
  },
  es: {
    p: 'Tu rival muestra 5-5 en Q-Q-5. ¿Qué tiene?',
    o: ['Doble par', 'Full de cincos con damas', 'Full de damas con cincos', 'Solo trío de cincos'],
    x: 'Tres cincos más el par de damas forman un full house: full de cincos con damas.',
    w: { a: 'Tiene tres cincos, no solo dos pares.', c: 'El trío da nombre al full primero. Tiene tres cincos.', d: 'Tres cincos más el par de damas del tablero ya son un full house.' },
  },
});

put('paired-and-single-suit-boards', 3, {
  type: 'choice', answer: 'b',
  scenario: { board: ['6c', '6d', '2h'] },
  en: {
    p: 'Low paired flop: 6-6-2. Whose range does it suit a little more?',
    o: ['The preflop raiser', 'The preflop caller', 'Exactly even'],
    x: 'Low paired flops suit the player who called before the flop a little more, because callers play more small cards.',
    w: { a: 'High paired flops like K-K-4 are the dry ones that favor small bets. Low ones lean to the caller.', c: 'Callers play more small cards, so this board tilts toward them.' },
  },
  es: {
    p: 'Flop emparejado bajo: 6-6-2. ¿Al rango de quién favorece un poco más?',
    o: ['Quien subió antes del flop', 'Quien igualó antes del flop', 'Exactamente igual'],
    x: 'Los flops emparejados bajos favorecen un poco más a quien igualó antes del flop, porque quienes igualan juegan más cartas pequeñas.',
    w: { a: 'Los flops emparejados altos como K-K-4 son los secos que favorecen apuestas pequeñas. Los bajos se inclinan hacia quien igualó.', c: 'Quienes igualan juegan más cartas pequeñas, así que este tablero se inclina hacia ellos.' },
  },
});

put('paired-and-single-suit-boards', 5, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['Kh', 'Kd'], board: ['Js', '8s', '4s'] },
  en: {
    p: 'You hold kings with no spade on a three-spade flop. How do you play them?',
    o: ['Carefully: smaller bets, more checks', 'Bet big every street', 'Fold right away'],
    x: 'You cannot make a flush yourself, and every spade makes your hand weaker, so use smaller bets, more checks and caution if raised.',
    w: { b: 'Big bets on all streets build a pot that flushes are happy to win.', c: 'Kings are still a strong pair. They just need careful play.' },
  },
  es: {
    p: 'Tienes reyes sin pica en un flop de tres picas. ¿Cómo los juegas?',
    o: ['Con cuidado: apuestas pequeñas, más pases', 'Apostar fuerte en cada calle', 'Retirarte ya'],
    x: 'No puedes hacer color tú mismo y cada pica debilita tu mano, así que usa apuestas más pequeñas, más pases y prudencia si te suben.',
    w: { b: 'Apostar fuerte en todas las calles construye un bote que los colores ganarán encantados.', c: 'Los reyes siguen siendo un par fuerte. Solo necesitan jugarse con cuidado.' },
  },
});

put('paired-and-single-suit-boards', 6, {
  type: 'choice', answer: 'c',
  scenario: { board: ['9s', '6s', '3s'] },
  cards: { a: ['Ks'], b: ['Ah'], c: ['As'], d: ['Qs'] },
  en: {
    p: 'Which card in your hand means nobody else can hold the best possible flush?',
    o: ['King of spades', 'Ace of hearts', 'Ace of spades', 'Queen of spades'],
    x: 'With the A♠ in your hand, nobody else can make the ace-high spade flush, the best possible flush.',
    w: { a: 'The K♠ makes a strong flush, but someone holding the A♠ still beats it.', b: 'The A♥ is not a spade, so it does nothing for the flush.', d: 'The Q♠ leaves both the A♠ and the K♠ for other players.' },
  },
  es: {
    p: '¿Qué carta en tu mano significa que nadie más puede tener el mejor color posible?',
    o: ['Rey de picas', 'As de corazones', 'As de picas', 'Dama de picas'],
    x: 'Con el A♠ en tu mano, nadie más puede hacer el color de picas al as, el mejor color posible.',
    w: { a: 'El K♠ hace un color fuerte, pero quien tenga el A♠ todavía le gana.', b: 'El A♥ no es una pica, así que no ayuda al color.', d: 'La Q♠ deja el A♠ y el K♠ para otros jugadores.' },
  },
});

put('paired-and-single-suit-boards', 8, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['Kc', 'Kh'], board: ['Ad', '8s', '3c'] },
  en: {
    p: 'Your kings were an overpair before the flop. An ace lands. How should you treat them now?',
    o: ['Bucket 1: build a big pot', 'Medium hand: keep the pot small', 'Air: give up'],
    x: 'Any ace now beats your kings, so treat them as a medium hand and keep the pot small rather than betting big three times.',
    w: { a: 'Kings are not two pair or better, and any ace beats them here.', c: 'A pair of kings still beats many hands. It is not air.' },
  },
  es: {
    p: 'Tus reyes eran un par superior antes del flop. Sale un as. ¿Cómo los tratas ahora?',
    o: ['Categoría 1: bote grande', 'Mano media: bote pequeño', 'Aire: abandonar'],
    x: 'Cualquier as ahora gana a tus reyes, así que trátalos como una mano media y mantén el bote pequeño en lugar de apostar fuerte tres veces.',
    w: { a: 'Los reyes no son doble par ni mejor, y aquí cualquier as les gana.', c: 'Un par de reyes todavía gana a muchas manos. No es aire.' },
  },
});

put('paired-and-single-suit-boards', 9, {
  type: 'multi', answer: ['a', 'b'],
  scenario: { board: ['9c', '6c', '2c'] },
  cards: { a: ['Ac', '5c'], b: ['Kc', 'Qc'], c: ['Jc', 'Th'], d: ['Ah', 'Ad'] },
  en: {
    p: 'The board shows three clubs. Tap every hand that already has a flush.',
    o: ['Ace-five of clubs', 'King-queen of clubs', 'Jack of clubs, ten', 'Two aces'],
    x: 'Two clubs in hand plus three on the board make five clubs. One club needs a fourth club on the board.',
    w: { c: 'One club makes only four clubs. It needs another club to come.', d: 'Aces are a pair with no club at all.' },
  },
  es: {
    p: 'El tablero muestra tres tréboles. Toca cada mano que ya tiene color.',
    o: ['As-cinco de tréboles', 'Rey-dama de tréboles', 'Jota de tréboles, diez', 'Dos ases'],
    x: 'Dos tréboles en la mano más tres en el tablero hacen cinco tréboles. Con un solo trébol hace falta un cuarto trébol en el tablero.',
    w: { c: 'Un trébol solo hace cuatro tréboles. Necesita que salga otro.', d: 'Los ases son un par sin ningún trébol.' },
  },
});

// ─── Lesson 4.1.4: Range and nut advantage ──────────────────────────────────
put('strongest-possible-hand', 2, {
  type: 'scenario', answer: 'a',
  scenario: { board: ['As', 'Kd', '5c'] },
  en: {
    p: 'A tight early raiser gets called by the big blind. Whose hands like this flop better?',
    pos: 'Early raiser vs big blind',
    o: ['The early raiser', 'The big blind', 'Neither side'],
    x: 'The raiser’s chart is full of A-A, K-K, A-K and A-Q, while the big blind calls with many hands like 8-7 suited and Q-9 that missed completely.',
    w: { b: 'The big blind usually re-raises its best hands, and its calling hands mostly missed A-K-5.', c: 'One side clearly hits this flop more: the raiser.' },
  },
  es: {
    p: 'Un jugador cerrado sube desde primera posición y la ciega grande iguala. ¿A las manos de quién les gusta más este flop?',
    pos: 'Primera posición contra ciega grande',
    o: ['Quien subió', 'La ciega grande', 'A ninguno'],
    x: 'La tabla de quien subió está llena de A-A, K-K, A-K y A-Q, mientras que la ciega grande iguala con muchas manos como 8-7 del mismo palo y Q-9 que fallaron por completo.',
    w: { b: 'La ciega grande suele resubir con sus mejores manos, y sus manos de igualar casi siempre fallan en A-K-5.', c: 'Un lado conecta claramente más con este flop: quien subió.' },
  },
});

put('strongest-possible-hand', 3, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'A player with the range advantage should bet big and rarely, because the opponent’s weak hands will call anyway.',
    x: 'False. With the range advantage you can bet small and often: the opponent’s many weak hands struggle to continue even against a small bet.',
  },
  es: {
    p: 'Un jugador con ventaja de rango debe apostar grande y pocas veces, porque las manos débiles del rival igualarán de todos modos.',
    x: 'Falso. Con ventaja de rango puedes apostar pequeño y a menudo: a las muchas manos débiles del rival les cuesta continuar incluso ante una apuesta pequeña.',
  },
});

put('strongest-possible-hand', 5, {
  type: 'multi', answer: ['a', 'c'],
  scenario: { board: ['7h', '6c', '5d'] },
  en: {
    p: 'On 7-6-5, tap every big blind hand that makes a straight.',
    o: ['9-8', '7-6', '8-4', '6-5', 'K-K'],
    x: '9-8 and 8-4 make straights. 7-6 and 6-5 make two pair, and kings are only an overpair.',
    w: { b: '7-6 pairs two board cards: two pair, not a straight.', d: '6-5 makes two pair, not a straight.', e: 'Kings are an overpair with no straight.' },
  },
  es: {
    p: 'En 7-6-5, toca cada mano de la ciega grande que hace escalera.',
    o: ['9-8', '7-6', '8-4', '6-5', 'K-K'],
    x: '9-8 y 8-4 hacen escalera. 7-6 y 6-5 hacen doble par, y los reyes son solo un par superior.',
    w: { b: '7-6 empareja dos cartas del tablero: doble par, no escalera.', d: '6-5 hace doble par, no escalera.', e: 'Los reyes son un par superior sin escalera.' },
  },
});

put('strongest-possible-hand', 6, {
  type: 'choice', answer: 'b',
  en: {
    p: 'Your opponent holds more of the best hands on this board, and you have one pair. What is your plan?',
    o: ['Bet big to build the pot', 'Check more, keep the pot small', 'Raise every bet'],
    x: 'When your opponent holds more of the best hands, check more often and avoid building a big pot with one pair.',
    w: { a: 'Large bets suit the player who holds more of the best hands, which here is not you.', c: 'Raising with one pair builds the big pot you want to avoid.' },
  },
  es: {
    p: 'Tu rival tiene más de las mejores manos en este tablero y tú tienes un par. ¿Cuál es tu plan?',
    o: ['Apostar fuerte para hacer bote', 'Pasar más, bote pequeño', 'Subir cada apuesta'],
    x: 'Cuando tu rival tiene más de las mejores manos, pasa más a menudo y evita construir un bote grande con un solo par.',
    w: { a: 'Las apuestas grandes favorecen a quien tiene más de las mejores manos, que aquí no eres tú.', c: 'Subir con un solo par construye el bote grande que quieres evitar.' },
  },
});

put('strongest-possible-hand', 7, {
  type: 'multi', answer: ['b', 'c'],
  en: {
    p: 'Tap every flop that suits the big blind caller more than the preflop raiser.',
    o: ['A-K-5', '8-7-5', '6-5-4', 'K-Q-4'],
    x: 'Low, connected flops suit the big blind caller. High, spread-out flops suit the preflop raiser.',
    w: { a: 'A-K-5 is high and spread out, the raiser’s kind of flop.', d: 'K-Q-4 is high and spread out, so it suits the raiser.' },
  },
  es: {
    p: 'Toca cada flop que favorece más a la ciega grande que igualó que a quien subió.',
    o: ['A-K-5', '8-7-5', '6-5-4', 'K-Q-4'],
    x: 'Los flops bajos y conectados favorecen a la ciega grande que igualó. Los flops altos y separados favorecen a quien subió antes del flop.',
    w: { a: 'A-K-5 es alto y separado, el tipo de flop de quien subió.', d: 'K-Q-4 es alto y separado, así que favorece a quien subió.' },
  },
});

put('strongest-possible-hand', 8, {
  type: 'scenario', answer: 'c',
  scenario: { heroCards: ['8c', '4c'], board: ['7h', '6c', '5d'] },
  en: {
    p: 'You called in the big blind with 8-4 suited. Why does the early raiser rarely hold your hand?',
    pos: 'Big blind',
    o: ['They would re-raise it', 'It is only one pair', 'A tight early raise folds 8-4'],
    x: 'You have a straight, and a tight early raise folds hands like 8-4, which is why the big blind holds more straights here.',
    w: { a: 'A tight early raiser does not play 8-4 at all.', b: '8-4 makes an 8-7-6-5-4 straight on this board, not one pair.' },
  },
  es: {
    p: 'Igualaste en la ciega grande con 8-4 del mismo palo. ¿Por qué quien subió desde primera posición rara vez tiene tu mano?',
    pos: 'Ciega grande',
    o: ['La resubiría', 'Es solo un par', 'Una subida cerrada tira 8-4'],
    x: 'Tienes escalera, y una subida cerrada desde primera posición tira manos como 8-4, por eso la ciega grande tiene más escaleras aquí.',
    w: { a: 'Un jugador cerrado en primera posición no juega 8-4 en absoluto.', b: '8-4 hace la escalera 8-7-6-5-4 en este tablero, no un solo par.' },
  },
});

// ─── Lesson 4.1.5: Narrow the range one action at a time ───────────────────
put('groups-of-hands', 2, {
  type: 'multi', answer: ['a', 'b', 'd'],
  scenario: { heroCards: ['Ac', 'Kd'] },
  en: {
    p: 'You raise on the button and the big blind only calls. Tap the hands that are now less likely.',
    pos: 'Button',
    o: ['A-A', 'K-K', 'Medium pairs', 'A-K', 'Suited connectors'],
    x: 'The big blind would usually re-raise A-A, K-K and A-K. Medium pairs, suited aces and suited connectors remain.',
    w: { c: 'Medium pairs are exactly the hands that just call.', e: 'Suited connectors stay in the calling range.' },
  },
  es: {
    p: 'Subes en el botón y la ciega grande solo iguala. Toca las manos que ahora son menos probables.',
    pos: 'Botón',
    o: ['A-A', 'K-K', 'Pares medios', 'A-K', 'Conectores del mismo palo'],
    x: 'La ciega grande normalmente resubiría A-A, K-K y A-K. Quedan pares medios, ases del mismo palo y conectores del mismo palo.',
    w: { c: 'Los pares medios son justo las manos que solo igualan.', e: 'Los conectores del mismo palo siguen en el rango de igualar.' },
  },
});

put('groups-of-hands', 3, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['Ac', 'Kd'], board: ['Ks', '9h', '4d'] },
  en: {
    p: 'They check, you bet a third of the pot, and they call. Which hand usually folds here?',
    pos: 'Button',
    o: ['Q-J', '7-6', '8-8', 'K-10'],
    x: 'Hands that missed completely, like 7-6, usually fold. Kings, nines, pairs like 8-8 and straight draws like Q-J stay in.',
    w: { a: 'Q-J is a straight draw, and draws stay in to see the turn.', c: '8-8 is a pocket pair that often calls a small bet.', d: 'K-10 has a king, so it calls.' },
  },
  es: {
    p: 'Pasa, apuestas un tercio del bote e iguala. ¿Qué mano normalmente se retira aquí?',
    pos: 'Botón',
    o: ['Q-J', '7-6', '8-8', 'K-10'],
    x: 'Las manos que fallaron por completo, como 7-6, normalmente se retiran. Reyes, nueves, pares como 8-8 y proyectos de escalera como Q-J siguen.',
    w: { a: 'Q-J es un proyecto de escalera, y los proyectos siguen para ver el turn.', c: '8-8 es un par de mano que a menudo iguala una apuesta pequeña.', d: 'K-10 tiene un rey, así que iguala.' },
  },
});

put('groups-of-hands', 4, {
  type: 'choice', answer: 'c',
  scenario: { heroCards: ['Ac', 'Kd'], board: ['Ks', '9h', '4d', '2c'] },
  en: {
    p: 'They check and call your second bet on the 2♣ turn. Which group folds most now?',
    o: ['Kings', 'Straight draws', 'Small pairs', 'Sets'],
    x: 'Many small pairs fold on the turn, so the range leans toward kings, good nines, the straight draws and the rare set.',
    w: { a: 'Kings keep calling with top pair.', b: 'Straight draws still have a river to come, so they keep calling.', d: 'Sets are far too strong to fold.' },
  },
  es: {
    p: 'Pasa e iguala tu segunda apuesta en el turn 2♣. ¿Qué grupo se retira más ahora?',
    o: ['Reyes', 'Proyectos de escalera', 'Pares pequeños', 'Sets'],
    x: 'Muchos pares pequeños se retiran en el turn, así que el rango se inclina hacia reyes, nueves buenos, los proyectos de escalera y algún set.',
    w: { a: 'Los reyes siguen igualando con par mayor.', b: 'Los proyectos de escalera todavía tienen el river por salir, así que siguen igualando.', d: 'Los sets son demasiado fuertes para retirarse.' },
  },
});

put('groups-of-hands', 5, {
  type: 'multi', answer: ['a', 'b', 'd'],
  scenario: { heroCards: ['Ac', 'Kd'], board: ['Ks', '9h', '4d', '2c', '7c'] },
  en: {
    p: 'River 7♣. Tap every hand in their range that your ace-king beats.',
    o: ['K-Q', '9-8', '4-4', 'Missed Q-J', '9-9'],
    x: 'You beat weaker kings, nines and missed straight draws. Sets like 4-4 or 9-9 beat you.',
    w: { c: '4-4 is a set of fours, which beats your top pair.', e: '9-9 is a set of nines, which beats your top pair.' },
  },
  es: {
    p: 'River 7♣. Toca cada mano de su rango a la que gana tu as-rey.',
    o: ['K-Q', '9-8', '4-4', 'Q-J fallado', '9-9'],
    x: 'Ganas a reyes más débiles, nueves y proyectos de escalera fallidos. Sets como 4-4 o 9-9 te ganan.',
    w: { c: '4-4 es un set de cuatros, que gana a tu par mayor.', e: '9-9 es un set de nueves, que gana a tu par mayor.' },
  },
});

put('groups-of-hands', 6, {
  type: 'choice', answer: 'b',
  scenario: { board: ['Ks', '9h', '4d', '2c', '7c'] },
  en: {
    p: 'One four is on the board. How many ways can the big blind be dealt 4-4?',
    o: ['6', '3', '1', '4'],
    x: 'Only three fours are left, which pair up in three ways. That is few next to the many king and nine hands you beat.',
    w: { a: 'Six ways is for a pair with no card of that rank showing. One four is on the board.', c: 'Three fours remain, and any two of them make 4-4, so there is more than one way.', d: 'Three fours left combine into three pairs, not four.' },
  },
  es: {
    p: 'Hay un cuatro en el tablero. ¿De cuántas formas puede recibir 4-4 la ciega grande?',
    o: ['6', '3', '1', '4'],
    x: 'Solo quedan tres cuatros, que se emparejan de tres formas. Es poco frente a las muchas manos de rey y de nueve a las que ganas.',
    w: { a: 'Seis formas es para un par sin ninguna carta de ese valor a la vista. Hay un cuatro en el tablero.', c: 'Quedan tres cuatros y dos cualesquiera forman 4-4, así que hay más de una forma.', d: 'Tres cuatros restantes forman tres parejas, no cuatro.' },
  },
});

put('groups-of-hands', 7, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'If the range left by the river is mostly pairs that do not like to fold, a bluff is a good idea.',
    x: 'False. Against a range of pairs that do not like to fold, a bluff will rarely work.',
  },
  es: {
    p: 'Si el rango que queda en el river es sobre todo pares a los que no les gusta retirarse, un farol es buena idea.',
    x: 'Falso. Contra un rango de pares a los que no les gusta retirarse, un farol rara vez funcionará.',
  },
});

put('groups-of-hands', 8, {
  type: 'multi', answer: ['a', 'c', 'd'],
  en: {
    p: 'Tap the three rough groups you sort a range into.',
    o: ['Hands that beat you', 'Hands from early seats', 'Hands you beat', 'Missed draws'],
    x: 'After removing what their actions make unlikely, sort what remains into hands that beat you, hands you beat and missed draws.',
    w: { b: 'Seat is about who acted, not one of the three strength groups.' },
  },
  es: {
    p: 'Toca los tres grupos aproximados en los que ordenas un rango.',
    o: ['Manos que te ganan', 'Manos de primeras posiciones', 'Manos a las que ganas', 'Proyectos fallidos'],
    x: 'Después de quitar lo que sus acciones hacen improbable, ordena lo que queda en manos que te ganan, manos a las que ganas y proyectos fallidos.',
    w: { b: 'El asiento indica quién actuó, no es uno de los tres grupos de fuerza.' },
  },
});

put('groups-of-hands', 9, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['Qs', 'Qd'], board: ['Kh', '7c', '2d'] },
  en: {
    p: 'A player raised before the flop and now bets K-7-2. What should you put them on?',
    o: ['Strong kings, pairs and bluffs', 'Only ace-king', 'Only bluffs'],
    x: 'A preflop raiser bets this flop with a range: strong kings, pairs and bluffs. Deciding they must hold ace-king is the mistake.',
    w: { b: 'Ace-king is one hand in a wide range, not the whole range.', c: 'They also bet strong kings and pairs for value.' },
  },
  es: {
    p: 'Un jugador subió antes del flop y ahora apuesta en K-7-2. ¿Qué rango le pones?',
    o: ['Reyes fuertes, pares y faroles', 'Solo as-rey', 'Solo faroles'],
    x: 'Quien subió antes del flop apuesta aquí con un rango: reyes fuertes, pares y faroles. Decidir que debe tener as-rey es el error.',
    w: { b: 'As-rey es una mano de un rango amplio, no todo el rango.', c: 'También apuesta reyes fuertes y pares por valor.' },
  },
});

// ─── Lesson 4.2.1: Give your bet a purpose ─────────────────────────────────
put('bet-with-a-purpose', 1, {
  type: 'choice', answer: 'c',
  en: {
    p: 'You are about to put chips in. What must you know before any bet?',
    o: ['Which card comes next', 'Your total chips won today', 'Why you are making it'],
    x: 'Before any bet, know why you are making it. There are only two main reasons.',
    w: { a: 'Nobody knows the next card. Your reason for betting is what you control.', b: 'Past results do not change this decision.' },
  },
  es: {
    p: 'Vas a meter fichas. ¿Qué debes tener claro antes de cualquier apuesta?',
    o: ['Qué carta saldrá', 'Las fichas que ganaste hoy', 'Por qué la haces'],
    x: 'Antes de cualquier apuesta, ten claro por qué la haces. Solo hay dos motivos principales.',
    w: { a: 'Nadie sabe la próxima carta. Lo que controlas es el motivo de tu apuesta.', b: 'Los resultados anteriores no cambian esta decisión.' },
  },
});

put('bet-with-a-purpose', 2, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['Ah', 'Kc'], board: ['Kd', '8s', '3c'] },
  en: {
    p: 'Your opponent checks. You bet expecting hands like K-J and 8-8 to call. What kind of bet is this?',
    o: ['A value bet', 'A bluff', 'A bet with no reason'],
    x: 'You expect worse hands to call, so it is a value bet. It earns chips when you win more than half the time when called.',
    w: { b: 'A bluff wants a better hand to fold. Here you want worse hands to call.', c: 'Worse hands calling is the clearest reason to bet.' },
  },
  es: {
    p: 'Tu rival pasa. Apuestas esperando que manos como K-J y 8-8 igualen. ¿Qué tipo de apuesta es?',
    o: ['Una apuesta por valor', 'Un farol', 'Una apuesta sin motivo'],
    x: 'Esperas que igualen manos peores, así que es una apuesta por valor. Gana fichas cuando ganas más de la mitad de las veces que te igualan.',
    w: { b: 'Un farol busca que una mano mejor se retire. Aquí quieres que igualen manos peores.', c: 'Que igualen manos peores es el motivo más claro para apostar.' },
  },
});

put('bet-with-a-purpose', 3, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['8h', '8d'], board: ['7c', '5s', '2h'] },
  en: {
    p: 'Your bet might make Q-J fold. How many outs does Q-J have against your eights?',
    o: ['4', '6', '8', '9'],
    x: 'Three queens and three jacks give Q-J 6 outs, about one chance in four by the river, so a fold helps you. Protection is only a bonus reason.',
    w: { a: 'Count both ranks: three queens and three jacks.', c: 'Q-J has no straight draw on 7-5-2. Only queens and jacks help.', d: 'Nine outs is a flush draw. Q-J has none here.' },
  },
  es: {
    p: 'Tu apuesta podría hacer que Q-J se retire. ¿Cuántos outs tiene Q-J contra tus ochos?',
    o: ['4', '6', '8', '9'],
    x: 'Tres damas y tres jotas dan a Q-J 6 outs, más o menos una probabilidad entre cuatro antes del river, así que su retirada te ayuda. La protección es solo un motivo extra.',
    w: { a: 'Cuenta los dos valores: tres damas y tres jotas.', c: 'Q-J no tiene proyecto de escalera en 7-5-2. Solo le ayudan damas y jotas.', d: 'Nueve outs es un proyecto de color. Q-J no tiene ninguno aquí.' },
  },
});

put('bet-with-a-purpose', 5, {
  type: 'scenario', answer: 'c',
  scenario: { heroCards: ['Js', '9s'], board: ['Kd', '9c', '4h', '2d', 'Ac'] },
  en: {
    p: 'Your opponent checks the river. You have a pair of nines. What is your play?',
    o: ['Bet for value', 'Bet to see where you stand', 'Check'],
    x: 'If you bet, worse hands fold and kings and aces call. Nothing worse calls and nothing better folds, so check: your nines can still win at showdown.',
    w: { a: 'Worse hands than a pair of nines will not call here.', b: 'Betting to find out costs chips, because only better hands keep playing.' },
  },
  es: {
    p: 'Tu rival pasa en el river. Tienes un par de nueves. ¿Cuál es tu jugada?',
    o: ['Apostar por valor', 'Apostar para ver dónde estás', 'Pasar'],
    x: 'Si apuestas, las manos peores se retiran y los reyes y los ases igualan. Nada peor iguala y nada mejor se retira, así que pasa: tus nueves todavía pueden ganar en el enfrentamiento final.',
    w: { a: 'Las manos peores que un par de nueves no igualarán aquí.', b: 'Apostar para saber dónde estás cuesta fichas, porque solo siguen las manos mejores.' },
  },
});

put('bet-with-a-purpose', 6, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'Betting “to find out where I stand” is a good reason to bet.',
    x: 'False: that bet costs chips, because only better hands keep playing. If worse hands will not call and better hands will not fold, check.',
  },
  es: {
    p: 'Apostar “para saber dónde estoy” es un buen motivo para apostar.',
    x: 'Falso: esa apuesta cuesta fichas, porque solo siguen jugando las manos mejores. Si las peores no igualan y las mejores no se retiran, pasa.',
  },
});

put('bet-with-a-purpose', 7, {
  type: 'multi', answer: ['a', 'c'],
  en: {
    p: 'Tap every bet that is a value bet.',
    o: ['Strong pair, weaker pair calls', 'Missed draw, better pair folds', 'Set, top pair calls', 'Pair, only better hands call'],
    x: 'A value bet expects a worse hand to call. A bluff instead needs a better hand to fold.',
    w: { b: 'Making a better hand fold is a bluff, not a value bet.', d: 'If only better hands call, the bet loses chips. Check instead.' },
  },
  es: {
    p: 'Toca cada apuesta que sea una apuesta por valor.',
    o: ['Par fuerte, iguala un par peor', 'Proyecto fallido, se retira un par mejor', 'Set, iguala un par mayor', 'Par, solo igualan manos mejores'],
    x: 'Una apuesta por valor espera que una mano peor iguale. Un farol, en cambio, necesita que una mano mejor se retire.',
    w: { b: 'Hacer que una mano mejor se retire es un farol, no una apuesta por valor.', d: 'Si solo igualan manos mejores, la apuesta pierde fichas. Pasa.' },
  },
});

// ─── Lesson 4.2.2: Small flop bets ──────────────────────────────────────────
put('small-flop-bet', 0, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['Ah', 'Kc'], board: ['Kd', '7c', '2s'], pot: 30 },
  en: {
    p: 'You raised before the flop and your opponent checks this dry flop. Which bet fits?',
    note: 'Pot 30',
    o: ['Bet 90', 'Bet 10', 'Bet 60'],
    x: 'On dry flops a small bet gets called by weaker hands or folds out missed hands while risking fewer chips.',
    w: { a: 'A bet of three times the pot risks far more than this dry flop needs.', c: 'Twice the pot folds out the weaker hands you want calling.' },
  },
  es: {
    p: 'Subiste antes del flop y tu rival pasa en este flop seco. ¿Qué apuesta encaja?',
    note: 'Bote 30',
    o: ['Apostar 90', 'Apostar 10', 'Apostar 60'],
    x: 'En flops secos, una apuesta pequeña recibe igualadas de manos más débiles o hace retirarse a las que fallaron, arriesgando menos fichas.',
    w: { a: 'Una apuesta de tres veces el bote arriesga mucho más de lo que pide este flop seco.', c: 'El doble del bote hace retirarse a las manos débiles que quieres que igualen.' },
  },
});

put('small-flop-bet', 2, {
  type: 'choice', answer: 'a',
  en: {
    p: 'What is your own price as a bluffer?',
    o: ['Bet ÷ (pot + bet)', 'Call ÷ pot before the call', 'Pot ÷ bet'],
    x: 'A bluff risks your bet to win the pot already there, so its price is your bet divided by the pot plus your bet.',
    w: { b: 'The caller’s price uses the pot after the call, and it is the opponent’s price, not yours.', c: 'That ratio flips the price upside down.' },
  },
  es: {
    p: '¿Cuál es tu propio precio como farolero?',
    o: ['Apuesta ÷ (bote + apuesta)', 'Igualar ÷ bote antes de igualar', 'Bote ÷ apuesta'],
    x: 'Un farol arriesga tu apuesta para ganar el bote que ya hay, así que su precio es tu apuesta dividida entre el bote más tu apuesta.',
    w: { b: 'El precio de igualar usa el bote después de igualar, y es el precio del rival, no el tuyo.', c: 'Esa división pone el precio al revés.' },
  },
});

put('small-flop-bet', 3, {
  type: 'scenario', answer: 'c',
  scenario: { pot: 30 },
  en: {
    p: 'You bluff 10 into a pot of 30. How often must your opponent fold for the bluff to profit?',
    note: 'You bet 10',
    o: ['20%', '33%', '25%', '50%'],
    x: 'You risk 10 to win the 30 already there, so 10 out of 40: the bluff profits if they fold more than 25% of the time.',
    w: { a: '20% is your opponent’s price to call: 10 to play for a final pot of 50.', b: 'Divide by the pot plus your bet, 40, not by the 30 in the pot.', d: '50% would be the price of a pot-sized bluff.' },
  },
  es: {
    p: 'Te tiras un farol de 10 en un bote de 30. ¿Con qué frecuencia debe retirarse tu rival para que el farol sea rentable?',
    note: 'Apuestas 10',
    o: ['20%', '33%', '25%', '50%'],
    x: 'Arriesgas 10 para ganar los 30 que ya hay, así que 10 de cada 40: el farol es rentable si se retira más del 25% de las veces.',
    w: { a: 'El 20% es el precio de igualar de tu rival: 10 para jugar por un bote final de 50.', b: 'Divide entre el bote más tu apuesta, 40, no entre los 30 del bote.', d: 'El 50% sería el precio de un farol del tamaño del bote.' },
  },
});

put('small-flop-bet', 5, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'On a dry flop, a small c-bet folds far fewer hands that missed completely than a big bet would.',
    x: 'False. Hands with nothing fold to small and big bets almost alike, so the small c-bet gets nearly the same folds while risking fewer chips.',
  },
  es: {
    p: 'En un flop seco, una apuesta de continuación pequeña hace retirarse a muchas menos manos que fallaron por completo que una apuesta grande.',
    x: 'Falso. Las manos sin nada se retiran casi igual ante apuestas pequeñas y grandes, así que la pequeña consigue casi las mismas retiradas arriesgando menos fichas.',
  },
});

put('small-flop-bet', 6, {
  type: 'choice', answer: 'b',
  en: {
    p: 'Why use the same small size with your strong hands and your bluffs?',
    o: ['Small bets always win', 'The size hides which one you hold', 'Bluffs need bigger pots'],
    x: 'One size for both means your bet does not tell opponents whether you are strong or bluffing, and it keeps weaker pairs like 8-x calling.',
    w: { a: 'No bet size always wins. The point is not giving away your hand.', c: 'Using the same size is about hiding information, not pot size.' },
  },
  es: {
    p: '¿Por qué usar el mismo tamaño pequeño con tus manos fuertes y con tus faroles?',
    o: ['Las apuestas pequeñas siempre ganan', 'El tamaño oculta cuál tienes', 'Los faroles necesitan botes mayores'],
    x: 'Un solo tamaño para ambos hace que tu apuesta no diga a los rivales si vas fuerte o de farol, y mantiene igualando a pares más débiles como 8-x.',
    w: { a: 'Ningún tamaño gana siempre. Se trata de no revelar tu mano.', c: 'Usar el mismo tamaño sirve para ocultar información, no para el tamaño del bote.' },
  },
});

put('small-flop-bet', 7, {
  type: 'scenario', answer: 'a',
  scenario: { pot: 30 },
  en: {
    p: 'There are 30 chips in the pot. How much is a one-third-pot bet?',
    o: ['10', '15', '20', '30'],
    x: 'One third of 30 is 10. Then ask which weaker hands might call and which missed hands might fold.',
    w: { b: '15 is half the pot.', c: '20 is two thirds of the pot.', d: '30 is a full pot-sized bet.' },
  },
  es: {
    p: 'Hay 30 fichas en el bote. ¿Cuánto es una apuesta de un tercio del bote?',
    o: ['10', '15', '20', '30'],
    x: 'Un tercio de 30 son 10. Luego pregúntate qué manos más débiles podrían igualar y qué manos que fallaron podrían retirarse.',
    w: { b: '15 es medio bote.', c: '20 son dos tercios del bote.', d: '30 es una apuesta del tamaño del bote.' },
  },
});

// ─── Lesson 4.2.3: Bigger bets on wet flops ────────────────────────────────
put('larger-bet', 3, {
  type: 'scenario', answer: 'c',
  scenario: { heroCards: ['Jh', 'Jc'], board: ['Td', '9d', '5c'], pot: 30 },
  en: {
    p: 'Wet flop, and you decide to bet your overpair. Which size fits?',
    o: ['5', '10', '21', '90'],
    x: 'On wet flops use around two-thirds to three-quarters of the pot. Into 30 that is 20 to about 22, so 21 fits.',
    w: { a: 'A tiny bet lets draws continue far too cheaply.', b: 'One third of the pot is the dry-flop size.', d: 'Three times the pot is far beyond the two-thirds to three-quarters range.' },
  },
  es: {
    p: 'Flop húmedo, y decides apostar tu par superior. ¿Qué tamaño encaja?',
    o: ['5', '10', '21', '90'],
    x: 'En flops húmedos usa entre dos tercios y tres cuartos del bote. En un bote de 30 son de 20 a unos 22, así que 21 encaja.',
    w: { a: 'Una apuesta mínima deja seguir a los proyectos demasiado barato.', b: 'Un tercio del bote es el tamaño de los flops secos.', d: 'Tres veces el bote está muy por encima de dos tercios o tres cuartos.' },
  },
});

put('larger-bet', 4, {
  type: 'truefalse', answer: 't',
  en: {
    p: 'If your opponent calls a large bet on a wet flop, they likely hold a real pair or a real draw.',
    x: 'True. Medium hands check and weak hands fold, so a call of a large wet-flop bet points to a real pair or draw, which makes the turn easier to plan.',
  },
  es: {
    p: 'Si tu rival iguala una apuesta grande en un flop húmedo, probablemente tiene un par real o un proyecto real.',
    x: 'Verdadero. Las manos medias pasan y las débiles se retiran, así que igualar una apuesta grande en un flop húmedo indica un par o un proyecto real, lo que facilita planificar el turn.',
  },
});

put('larger-bet', 5, {
  type: 'multi', answer: ['a', 'b', 'd', 'e'],
  en: {
    p: 'On a wet flop, tap every hand that should bet bigger.',
    o: ['Overpair', 'Set', 'Small pocket pair', 'Flush draw', 'Open-ended straight draw'],
    x: 'Bet bigger for value with overpairs, top pair with a good kicker, two pair, sets and straights, and with strong draws like flush draws and open-ended straight draws.',
    w: { c: 'Small pocket pairs check on wet flops.' },
  },
  es: {
    p: 'En un flop húmedo, toca cada mano que debe apostar más grande.',
    o: ['Par superior', 'Set', 'Par de mano pequeño', 'Proyecto de color', 'Proyecto de escalera abierta'],
    x: 'Apuesta más grande por valor con pares superiores, par mayor con buen kicker, doble par, sets y escaleras, y con proyectos fuertes como proyectos de color y de escalera abierta.',
    w: { c: 'Los pares de mano pequeños pasan en flops húmedos.' },
  },
});

put('larger-bet', 6, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['4c', '4d'], board: ['Jh', 'Th', '8s'] },
  en: {
    p: 'You hold a small pocket pair on this wet flop and your opponent checks. What is your play?',
    o: ['Bet two-thirds pot', 'Check', 'Bet three-quarters pot'],
    x: 'Weak middle pairs, small pocket pairs and hands with no pair and no draw check on wet flops.',
    w: { a: 'Bigger bets are for strong hands and strong draws, not small pairs.', c: 'Your fours are behind many hands that would call a big bet.' },
  },
  es: {
    p: 'Tienes un par de mano pequeño en este flop húmedo y tu rival pasa. ¿Cuál es tu jugada?',
    o: ['Apostar dos tercios del bote', 'Pasar', 'Apostar tres cuartos del bote'],
    x: 'Los pares medios débiles, los pares de mano pequeños y las manos sin par ni proyecto pasan en los flops húmedos.',
    w: { a: 'Las apuestas grandes son para manos fuertes y proyectos fuertes, no para pares pequeños.', c: 'Tus cuatros van por detrás de muchas manos que igualarían una apuesta grande.' },
  },
});

put('larger-bet', 7, {
  type: 'choice', answer: 'a',
  scenario: { heroCards: ['7s', '7c'], board: ['7d', 'Kd', '2h'], pot: 30 },
  en: {
    p: 'You flop a set on a board with two diamonds. Which bet fits?',
    o: ['About 20, two-thirds pot', 'A check on every street', 'All-in for ten times the pot'],
    x: 'A larger bet still gets called by a pair or a draw, so pick a size those hands can continue against.',
    w: { b: 'Checking lets the diamond draws see cards for free and keeps the pot small.', c: 'A huge overbet folds out the pairs and draws you want calling.' },
  },
  es: {
    p: 'Ligas un set en un tablero con dos diamantes. ¿Qué apuesta encaja?',
    o: ['Unos 20, dos tercios del bote', 'Pasar en cada calle', 'All-in por diez veces el bote'],
    x: 'Una apuesta más grande todavía recibe la igualada de un par o un proyecto, así que elige un tamaño contra el que esas manos puedan continuar.',
    w: { b: 'Pasar deja ver cartas gratis a los proyectos de diamantes y mantiene pequeño el bote.', c: 'Una sobreapuesta enorme hace retirarse a los pares y proyectos que quieres que igualen.' },
  },
});

// ─── Lesson 4.2.4: Check behind ─────────────────────────────────────────────
put('check-behind', 2, {
  type: 'multi', answer: ['a', 'c'],
  scenario: { heroCards: ['Ah', 'Td'], board: ['Ks', 'Tc', '5d'] },
  en: {
    p: 'Second pair, and your opponent checks to you. Tap what checking behind gains.',
    o: ['Keeps the pot small', 'Makes their kings fold', 'Keeps their bluffs in', 'Builds a big pot'],
    x: 'Checking behind keeps the pot small for a medium hand and lets opponents bluff the turn or river, where your pair can call and win.',
    w: { b: 'A check never makes anyone fold.', d: 'Checking does the opposite: the pot stays small.' },
  },
  es: {
    p: 'Segundo par, y tu rival te pasa. Toca lo que ganas al pasar detrás.',
    o: ['Mantiene el bote pequeño', 'Hace retirarse a sus reyes', 'Mantiene dentro sus faroles', 'Construye un bote grande'],
    x: 'Pasar detrás mantiene el bote pequeño para una mano media y deja que los rivales se tiren faroles en el turn o el river, donde tu par puede igualar y ganar.',
    w: { b: 'Un pase nunca hace retirarse a nadie.', d: 'Pasar hace lo contrario: el bote sigue pequeño.' },
  },
});

put('check-behind', 3, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'When you check behind on the flop, you still have to pay to see the turn card.',
    x: 'False. Checking behind gives you a free card: you see the turn without paying more, and you cannot be check-raised off a hand that was ahead.',
  },
  es: {
    p: 'Cuando pasas detrás en el flop, igual tienes que pagar para ver la carta del turn.',
    x: 'Falso. Pasar detrás te da una carta gratis: ves el turn sin pagar más, y nadie puede hacerte check-raise para echarte de una mano que iba por delante.',
  },
});

put('check-behind', 4, {
  type: 'choice', answer: 'c',
  en: {
    p: 'Both players checked the flop. The player who checked first now bets the turn. What is that bet called?',
    o: ['A c-bet', 'A check-raise', 'A probe bet', 'A value raise'],
    x: 'A turn bet by the player who checked the flop is often called a probe bet, and it targets players whose checks always mean weakness.',
    w: { a: 'A c-bet comes from the preflop raiser continuing on the flop.', b: 'A check-raise is a check followed by a raise in the same round.', d: 'Nobody bet before, so there is nothing to raise.' },
  },
  es: {
    p: 'Ambos pasaron en el flop. El jugador que pasó primero ahora apuesta en el turn. ¿Cómo se llama esa apuesta?',
    o: ['Apuesta de continuación', 'Check-raise', 'Apuesta de sondeo', 'Subida por valor'],
    x: 'Una apuesta en el turn del jugador que pasó en el flop suele llamarse apuesta de sondeo (probe bet), y ataca a jugadores cuyos pases siempre significan debilidad.',
    w: { a: 'La apuesta de continuación la hace quien subió antes del flop al apostar en el flop.', b: 'Un check-raise es pasar y luego subir en la misma ronda.', d: 'Nadie apostó antes, así que no hay nada que subir.' },
  },
});

put('check-behind', 5, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['Jc', 'Jh'], board: ['Qd', '8c', '3s'] },
  en: {
    p: 'You hold J-J on Q-8-3 and your opponent checks. Why does checking behind here help your whole strategy?',
    o: ['Jacks are too weak to call later', 'Your checks are not always weak', 'It forces them to fold the turn'],
    x: 'Checking some medium hands means your checks are not always weak, so turn probe bets can run into a hand that calls.',
    w: { a: 'Jacks can comfortably call a modest turn bet after checking.', c: 'A check forces nothing. It keeps their bluffs in.' },
  },
  es: {
    p: 'Tienes J-J en Q-8-3 y tu rival pasa. ¿Por qué pasar detrás aquí ayuda a toda tu estrategia?',
    o: ['Las jotas son demasiado débiles para igualar', 'Tus pases no siempre son débiles', 'Le obliga a retirarse en el turn'],
    x: 'Pasar con algunas manos medias hace que tus pases no siempre sean débiles, así que las apuestas de sondeo en el turn pueden toparse con una mano que iguala.',
    w: { a: 'Las jotas pueden igualar cómodamente una apuesta moderada en el turn después de pasar.', c: 'Un pase no obliga a nada. Mantiene dentro sus faroles.' },
  },
});

put('check-behind', 6, {
  type: 'multi', answer: ['a', 'b', 'd'],
  en: {
    p: 'Tap every hand that is a good candidate to check behind on the flop.',
    o: ['Second pair', 'Weak top pair', 'A set', 'Ace-high that may win'],
    x: 'Good check-behind hands are second pair, weak top pair, pocket pairs below the top card and ace-high that may still win.',
    w: { c: 'A set is Bucket 1. Bet it to build the pot.' },
  },
  es: {
    p: 'Toca cada mano que sea buena candidata para pasar detrás en el flop.',
    o: ['Segundo par', 'Par mayor débil', 'Un set', 'As alto que puede ganar'],
    x: 'Buenas manos para pasar detrás son segundo par, par mayor débil, pares de mano por debajo de la carta más alta y as alto que todavía puede ganar.',
    w: { c: 'Un set es Categoría 1. Apuéstalo para hacer crecer el bote.' },
  },
});

put('check-behind', 7, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['9h', '8h'], board: ['Ks', '9c', '4d'] },
  en: {
    p: 'You have middle pair and the other player checks to you. What is your play?',
    pos: 'Acting last',
    o: ['Check behind, see the turn', 'Bet big to protect it', 'Fold'],
    x: 'Checking behind lets you see the turn without making the pot bigger, which suits a medium hand.',
    w: { b: 'A big bet with middle pair builds a pot that mostly better hands will pay into.', c: 'Nobody bet, so you can check for free. Never fold when checking is allowed.' },
  },
  es: {
    p: 'Tienes par medio y el otro jugador te pasa. ¿Cuál es tu jugada?',
    pos: 'Actúas último',
    o: ['Pasar detrás, ver el turn', 'Apostar fuerte para protegerlo', 'Retirarte'],
    x: 'Pasar detrás te permite ver el turn sin hacer crecer el bote, lo que encaja con una mano media.',
    w: { b: 'Una apuesta grande con par medio construye un bote que pagan sobre todo manos mejores.', c: 'Nadie apostó, así que puedes pasar gratis. No te retires cuando puedes pasar.' },
  },
});

// ─── Lesson 4.2.5: Several opponents ───────────────────────────────────────
put('several-opponents', 2, {
  type: 'multi', answer: ['b', 'd'],
  scenario: { board: ['Ts', '8d', '2c'], villainCards: ['9h', '7h'] },
  en: {
    p: 'One of three opponents holds 9-7 on 10-8-2. Tap the turn ranks that give 9-7 a straight.',
    o: ['Any queen', 'Any jack', 'Any nine', 'Any six'],
    x: '9-7 with 10-8 needs a six or a jack, so that player wants to see the turn even if another opponent folds.',
    w: { a: 'A queen does not help: 9-7 with 10-8 still needs a jack or a six.', c: 'A nine only pairs the 9-7.' },
  },
  es: {
    p: 'Uno de tres rivales tiene 9-7 en 10-8-2. Toca los valores del turn que dan escalera a 9-7.',
    o: ['Cualquier dama', 'Cualquier jota', 'Cualquier nueve', 'Cualquier seis'],
    x: '9-7 con 10-8 necesita un seis o una jota, así que ese jugador quiere ver el turn aunque otro rival se retire.',
    w: { a: 'Una dama no basta: Q-10-9-8-7 necesita también una jota.', c: 'Un nueve solo empareja el 9-7.' },
  },
});

put('several-opponents', 3, {
  type: 'choice', answer: 'd',
  en: {
    p: 'Each of three opponents would fold half the time on their own. How often do all three fold together?',
    o: ['50%', '33%', '25%', '12.5%'],
    x: 'Half of a half of a half is one time in eight, 12.5%. Each extra opponent is another chance someone connected.',
    w: { a: '50% is one player alone. All three must fold.', b: 'Multiply the chances: 0.5 × 0.5 × 0.5.', c: '25% is two players folding. Add the third.' },
  },
  es: {
    p: 'Cada uno de tres rivales se retiraría la mitad de las veces por su cuenta. ¿Con qué frecuencia se retiran los tres juntos?',
    o: ['50%', '33%', '25%', '12.5%'],
    x: 'La mitad de la mitad de la mitad es una vez de cada ocho, el 12.5%. Cada rival extra es otra posibilidad de que alguien conecte.',
    w: { a: 'El 50% es un solo jugador. Los tres deben retirarse.', b: 'Multiplica las probabilidades: 0.5 × 0.5 × 0.5.', c: 'El 25% son dos jugadores retirándose. Añade el tercero.' },
  },
});

put('several-opponents', 4, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['Ac', 'Qc'], board: ['8h', '7d', '6s'], pot: 24 },
  en: {
    p: 'You missed this flop and three opponents check to you. What is your play?',
    note: 'Three opponents',
    o: ['Check', 'Bluff 20', 'Bluff 60'],
    x: 'Against several opponents bet mostly for value and check more misses. If everyone checks, the turn comes with no more chips added.',
    w: { b: 'All three must fold for a bluff to win, which rarely happens.', c: 'A bigger bluff risks more against three chances that someone connected.' },
  },
  es: {
    p: 'Fallaste este flop y tres rivales te pasan. ¿Cuál es tu jugada?',
    note: 'Tres rivales',
    o: ['Pasar', 'Farol de 20', 'Farol de 60'],
    x: 'Contra varios rivales apuesta sobre todo por valor y pasa con más manos falladas. Si todos pasan, sale el turn sin añadir más fichas.',
    w: { b: 'Los tres deben retirarse para que el farol gane, y eso rara vez pasa.', c: 'Un farol mayor arriesga más contra tres posibilidades de que alguien conecte.' },
  },
});

put('several-opponents', 5, {
  type: 'order', answer: ['b', 'c', 'a'],
  en: {
    p: 'Put your multiway betting routine in order.',
    o: ['If someone raises, include it', 'Count the players with cards', 'With a strong hand, ask who calls worse'],
    x: 'First count the players still in, then ask which of them could call with a worse hand, and include any raise before your next decision.',
  },
  es: {
    p: 'Ordena tu rutina de apuestas con varios rivales.',
    o: ['Si alguien sube, tenlo en cuenta', 'Cuenta los jugadores con cartas', 'Con mano fuerte, mira quién iguala peor'],
    x: 'Primero cuenta los jugadores que siguen, luego pregúntate cuáles podrían igualar con una mano peor y ten en cuenta cualquier subida antes de tu siguiente decisión.',
  },
});

put('several-opponents', 6, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'You missed the flop against three opponents. If one of them would fold to a bet, that is enough to win the pot.',
    x: 'False. Even if one folds, the two others might call, so checking deserves a look.',
  },
  es: {
    p: 'Fallaste el flop contra tres rivales. Si uno de ellos se retiraría ante una apuesta, eso basta para ganar el bote.',
    x: 'Falso. Aunque uno se retire, los otros dos podrían igualar, así que vale la pena considerar pasar.',
  },
});

// ─── Lesson 4.3.1: Continuation bets ────────────────────────────────────────
put('bet-again', 1, {
  type: 'choice', answer: 'b',
  en: {
    p: 'You raised before the flop, one player called, and they check to you. What is a bet now called?',
    o: ['A probe bet', 'A continuation bet', 'A check-raise', 'An all-in'],
    x: 'A bet by the preflop raiser on the flop is a continuation bet, or c-bet.',
    w: { a: 'A probe bet comes from the player who checked the flop, on the turn.', c: 'A check-raise needs a check and then a raise.', d: 'An all-in is a bet size, not the name for the raiser betting again.' },
  },
  es: {
    p: 'Subiste antes del flop, un jugador igualó y te pasa. ¿Cómo se llama una apuesta ahora?',
    o: ['Apuesta de sondeo', 'Apuesta de continuación', 'Check-raise', 'Un all-in'],
    x: 'Una apuesta en el flop de quien subió antes del flop es una apuesta de continuación (c-bet).',
    w: { a: 'La apuesta de sondeo la hace en el turn el jugador que pasó en el flop.', c: 'Un check-raise necesita un pase y luego una subida.', d: 'Un all-in es un tamaño de apuesta, no el nombre de la apuesta de quien subió.' },
  },
});

put('bet-again', 2, {
  type: 'choice', answer: 'c',
  en: {
    p: 'How often do two unpaired cards miss the flop, with no pair or better?',
    o: ['About 1 in 10', 'About 1 in 3', 'About 2 in 3', 'Almost never'],
    x: 'Two unpaired cards miss about two times in three, and your preflop raise makes a bet on a fitting flop believable.',
    w: { a: 'Missing is far more common than that.', b: 'One in three is roughly how often they hit, not miss.', d: 'Missing is the usual result, not a rare one.' },
  },
  es: {
    p: '¿Con qué frecuencia dos cartas sin emparejar fallan el flop, sin par ni nada mejor?',
    o: ['1 de cada 10', '1 de cada 3', '2 de cada 3', 'Casi nunca'],
    x: 'Dos cartas sin emparejar fallan alrededor de dos veces de cada tres, y tu subida antes del flop hace creíble una apuesta en un flop que encaja.',
    w: { a: 'Fallar es mucho más común que eso.', b: 'Una de cada tres es más o menos cuánto conectan, no cuánto fallan.', d: 'Fallar es el resultado habitual, no algo raro.' },
  },
});

put('bet-again', 3, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'Acting first, you can c-bet more freely than when you act last.',
    x: 'False. Acting first, be more selective: if you get called, your opponent acts after you on every later street. Acting last, you choose between a bet and a free card.',
  },
  es: {
    p: 'Actuando primero puedes hacer apuestas de continuación con más libertad que cuando actúas último.',
    x: 'Falso. Actuando primero sé más selectivo: si te igualan, tu rival actúa después de ti en cada calle siguiente. Actuando último eliges entre apostar y ver una carta gratis.',
  },
});

put('bet-again', 4, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['Ad', 'Jc'], board: ['8s', '7s', '6h'] },
  en: {
    p: 'You raised preflop, missed this flop, and your opponent checks. Must you bet because you raised?',
    o: ['Yes, the raise requires it', 'No, checking is allowed', 'Yes, unless you hold a pair'],
    x: 'Checking is always allowed when nobody has bet. A preflop raise never forces you to bet again.',
    w: { a: 'No rule forces a c-bet. You choose.', c: 'Even with no pair, checking is still allowed.' },
  },
  es: {
    p: 'Subiste antes del flop, fallaste este flop y tu rival pasa. ¿Debes apostar porque subiste?',
    o: ['Sí, la subida lo exige', 'No, puedes pasar', 'Sí, salvo que tengas un par'],
    x: 'Pasar siempre está permitido cuando nadie ha apostado. Una subida antes del flop nunca te obliga a volver a apostar.',
    w: { a: 'Ninguna regla obliga a la apuesta de continuación. Tú eliges.', c: 'Incluso sin par, pasar sigue estando permitido.' },
  },
});

put('bet-again', 6, {
  type: 'multi', answer: ['a', 'b', 'd'],
  en: {
    p: 'Tap every job that can justify a c-bet.',
    o: ['Value', 'A bluff that folds better hands', 'Because you raised', 'A strong draw', 'To see where you stand'],
    x: 'A c-bet needs a job: value, a bluff that can fold better hands, or a strong draw. If none fits, check.',
    w: { c: 'Raising before the flop never forces another bet.', e: 'Betting to find out costs chips, because only better hands continue.' },
  },
  es: {
    p: 'Toca cada función que puede justificar una apuesta de continuación.',
    o: ['Valor', 'Farol que retira manos mejores', 'Porque subiste', 'Un proyecto fuerte', 'Para ver dónde estás'],
    x: 'Una apuesta de continuación necesita una función: valor, un farol que pueda hacer retirarse a manos mejores o un proyecto fuerte. Si ninguna encaja, pasa.',
    w: { c: 'Subir antes del flop nunca obliga a otra apuesta.', e: 'Apostar para saber dónde estás cuesta fichas, porque solo siguen las manos mejores.' },
  },
});

put('bet-again', 7, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['Ah', 'Qd'], board: ['7c', '6d', '5c'] },
  en: {
    p: 'You raised with ace-queen and missed this low connected flop. What should you ask before betting again?',
    o: ['What they called with preflop', 'How much you raised preflop', 'Whether the dealer shuffled well'],
    x: 'Low connected flops hit the hands a caller plays, so ask which hands your opponent called with before the flop.',
    w: { b: 'Your raise size does not tell you how this flop hit their range.', c: 'The shuffle is not a poker decision. Their range is.' },
  },
  es: {
    p: 'Subiste con as-dama y fallaste este flop bajo y conectado. ¿Qué debes preguntarte antes de volver a apostar?',
    o: ['Con qué igualó antes del flop', 'Cuánto subiste antes del flop', 'Si el crupier barajó bien'],
    x: 'Los flops bajos y conectados conectan con las manos que juega quien iguala, así que pregúntate con qué manos igualó tu rival antes del flop.',
    w: { b: 'El tamaño de tu subida no te dice cómo conectó este flop con su rango.', c: 'Barajar no es una decisión de póker. Su rango sí lo es.' },
  },
});

// ─── Lesson 4.3.2: Build a pot with a strong hand ──────────────────────────
put('build-a-pot', 2, {
  type: 'scenario', answer: 'c',
  scenario: { pot: 6 },
  en: {
    p: 'The pot is 6 big blinds. You bet 4 on the flop, 10 on the turn and 25 on the river, and get called each time. How big is the final pot?',
    o: ['34', '45', '84', '70'],
    x: '6 + 4 + 4 = 14, then 14 + 10 + 10 = 34, then 34 + 25 + 25 = 84. Checking the flop instead ends at only 34.',
    w: { a: '34 is where the pot ends if you check the flop and bet only 4 and 10.', b: 'Count each bet twice: yours and the call.', d: 'Add both the bet and the call on every street.' },
  },
  es: {
    p: 'El bote es de 6 ciegas grandes. Apuestas 4 en el flop, 10 en el turn y 25 en el river, y te igualan cada vez. ¿De cuánto es el bote final?',
    o: ['34', '45', '84', '70'],
    x: '6 + 4 + 4 = 14, luego 14 + 10 + 10 = 34, luego 34 + 25 + 25 = 84. Si pasas en el flop, termina en solo 34.',
    w: { a: '34 es donde termina el bote si pasas en el flop y solo apuestas 4 y 10.', b: 'Cuenta cada apuesta dos veces: la tuya y la igualada.', d: 'Suma la apuesta y la igualada en cada calle.' },
  },
});

put('build-a-pot', 3, {
  type: 'multi', answer: ['a', 'b', 'd'],
  en: {
    p: 'You check a strong hand and give a free card. Tap what that free card can do.',
    o: ['Bring an ace that stops their calls', 'Bring a flush card', 'Make them pay you more', 'Even beat you'],
    x: 'A free card can bring an ace, a flush card or a straight card that makes them stop calling, or even beats you.',
    w: { c: 'A free card means they paid nothing on that street.' },
  },
  es: {
    p: 'Pasas con una mano fuerte y das una carta gratis. Toca lo que puede hacer esa carta gratis.',
    o: ['Traer un as que frene sus igualadas', 'Traer una carta de color', 'Hacer que te paguen más', 'Incluso ganarte'],
    x: 'Una carta gratis puede traer un as, una carta de color o una carta de escalera que haga que deje de igualar, o que incluso te gane.',
    w: { c: 'Una carta gratis significa que no pagaron nada en esa calle.' },
  },
});

put('build-a-pot', 4, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'You hold a set of sevens on K-7-4. Checking lets hands like K-Q and K-J pay you more.',
    x: 'False. Those hands would call a bet anyway, so checking just lets them pay less. Betting your strong hand collects more from them.',
  },
  es: {
    p: 'Tienes un set de sietes en K-7-4. Pasar hace que manos como K-Q y K-J te paguen más.',
    x: 'Falso. Esas manos igualarían una apuesta de todos modos, así que pasar solo hace que paguen menos. Apostar tu mano fuerte les cobra más.',
  },
});

put('build-a-pot', 5, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['Ks', 'Kh'], board: ['Kd', '7c', '2s'] },
  en: {
    p: 'You flop top set on this very dry board. Against which player can a check win more?',
    o: ['One who calls a lot', 'One who bluffs when checked to', 'Three players in the pot'],
    x: 'You hold two of the kings, so your opponent rarely has one. Against a player who likes to bluff when checked to, a check can win more.',
    w: { a: 'Against players who call a lot, bet your strong hands.', c: 'In pots with several players, bet your strong hands.' },
  },
  es: {
    p: 'Ligas el set máximo en este tablero muy seco. ¿Contra qué jugador puede ganar más pasar?',
    o: ['Uno que iguala mucho', 'Uno que farolea si le pasan', 'Tres jugadores en el bote'],
    x: 'Tienes dos de los reyes, así que tu rival rara vez tiene uno. Contra un jugador al que le gusta tirarse faroles cuando le pasan, pasar puede ganar más.',
    w: { a: 'Contra jugadores que igualan mucho, apuesta tus manos fuertes.', c: 'En botes con varios jugadores, apuesta tus manos fuertes.' },
  },
});

put('build-a-pot', 6, {
  type: 'multi', answer: ['a', 'b', 'c'],
  en: {
    p: 'Tap every spot where you should bet your strong hand instead of slow-playing.',
    o: ['Board with flush draws', 'Opponent who calls a lot', 'Pot with several players', 'Very dry board, bluffer'],
    x: 'On boards with draws, against players who call a lot and in multiway pots, bet your strong hands. Slow-playing is for very dry boards against bluffers.',
    w: { d: 'This is the rare spot where a slow-play can win more.' },
  },
  es: {
    p: 'Toca cada situación en la que debes apostar tu mano fuerte en lugar de jugar lento.',
    o: ['Tablero con proyecto de color', 'Rival que iguala mucho', 'Bote con varios jugadores', 'Tablero muy seco, rival faroleador'],
    x: 'En tableros con proyectos, contra jugadores que igualan mucho y en botes con varios jugadores, apuesta tus manos fuertes. Jugar lento es para tableros muy secos contra faroleros.',
    w: { d: 'Esta es la rara situación en la que jugar lento puede ganar más.' },
  },
});

put('build-a-pot', 7, {
  type: 'choice', answer: 'a',
  scenario: { heroCards: ['7d', '7s'], board: ['7c', 'Qh', '2d'] },
  en: {
    p: 'You flop three of a kind against a player who often calls with a pair. What is your play?',
    o: ['Bet now', 'Check and hope they bluff', 'Check every street'],
    x: 'Betting now collects chips while their pair still looks good to them. Players who call a lot pay off strong hands.',
    w: { b: 'This opponent calls more than they bluff, so checking wastes their calls.', c: 'Checking every street lets a calling player pay you almost nothing.' },
  },
  es: {
    p: 'Ligas un trío en el flop contra un jugador que suele igualar con un par. ¿Cuál es tu jugada?',
    o: ['Apostar ya', 'Pasar y esperar su farol', 'Pasar en cada calle'],
    x: 'Apostar ahora cobra fichas mientras su par todavía le parece bueno. Los jugadores que igualan mucho pagan las manos fuertes.',
    w: { b: 'Este rival iguala más de lo que farolea, así que pasar desperdicia sus igualadas.', c: 'Pasar en cada calle deja que un jugador que iguala no te pague casi nada.' },
  },
});

// ─── Lesson 4.3.3: Thin river value bets ───────────────────────────────────
put('small-river-value-bet', 2, {
  type: 'multi', answer: ['a', 'b', 'd'],
  scenario: { heroCards: ['As', 'Jd'], board: ['Jc', '8s', '4d', '2h', '6c'] },
  en: {
    p: 'Your opponent checks the river. Tap every hand that might call a bet and that you beat.',
    o: ['K-J', 'J-10', '7-5', '9-9', 'J-8'],
    x: 'Weaker jacks, eights and pairs like 9-9 can call. Two pair, sets and the rare 7-5 straight beat you, but there are fewer of them.',
    w: { c: '7-5 makes a straight, 8-7-6-5-4, which beats you.', e: 'J-8 is two pair, which beats your pair of jacks.' },
  },
  es: {
    p: 'Tu rival pasa en el river. Toca cada mano que podría igualar una apuesta y a la que ganas.',
    o: ['K-J', 'J-10', '7-5', '9-9', 'J-8'],
    x: 'Jotas más débiles, ochos y pares como 9-9 pueden igualar. El doble par, los sets y la rara escalera con 7-5 te ganan, pero hay menos.',
    w: { c: '7-5 hace escalera, 8-7-6-5-4, que te gana.', e: 'J-8 es doble par, que gana a tu par de jotas.' },
  },
});

put('small-river-value-bet', 3, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['As', 'Jd'], board: ['Jc', '8s', '4d', '2h', '6c'], pot: 40 },
  en: {
    p: 'You decide to make a thin value bet into 40. Which size fits?',
    o: ['5', '16', '40', '80'],
    x: 'Thin value uses about one-third to one-half of the pot, 13 to 20 here. Weaker pairs call small bets they would fold to a pot-sized bet.',
    w: { a: 'Five is so small it wins almost nothing from the pairs that call.', c: 'A pot-sized bet makes the weaker pairs fold.', d: 'Twice the pot only gets called by hands that beat you.' },
  },
  es: {
    p: 'Decides hacer una apuesta de valor ajustado en un bote de 40. ¿Qué tamaño encaja?',
    o: ['5', '16', '40', '80'],
    x: 'El valor ajustado usa entre un tercio y la mitad del bote, de 13 a 20 aquí. Los pares más débiles igualan apuestas pequeñas que retirarían ante una del tamaño del bote.',
    w: { a: 'Cinco es tan poco que apenas cobra a los pares que igualan.', c: 'Una apuesta del tamaño del bote hace retirarse a los pares más débiles.', d: 'El doble del bote solo lo igualan manos que te ganan.' },
  },
});

put('small-river-value-bet', 4, {
  type: 'choice', answer: 'd',
  en: {
    p: 'You value bet thin, then plan to fold if a cautious opponent suddenly raises. What is this called?',
    o: ['A slow-play', 'A c-bet', 'A check-raise', 'A bet-fold'],
    x: 'Betting and then folding to a raise from a cautious opponent is called a bet-fold. Fear of a raise is no reason to skip thin value.',
    w: { a: 'A slow-play checks a strong hand to win more later.', b: 'A c-bet is the preflop raiser betting the flop.', c: 'A check-raise starts with a check, not a bet.' },
  },
  es: {
    p: 'Haces una apuesta de valor ajustado y planeas retirarte si un rival prudente sube de repente. ¿Cómo se llama esto?',
    o: ['Jugar lento', 'Apuesta de continuación', 'Check-raise', 'Apostar y retirarse'],
    x: 'Apostar y luego retirarte ante la subida de un rival prudente se llama apostar y retirarse (bet-fold). El miedo a una subida no es motivo para saltarte el valor ajustado.',
    w: { a: 'Jugar lento es pasar con una mano fuerte para ganar más después.', b: 'La apuesta de continuación es la de quien subió antes del flop al apostar en el flop.', c: 'Un check-raise empieza con un pase, no con una apuesta.' },
  },
});

put('small-river-value-bet', 5, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'The best targets for a thin river value bet are players who often raise the river as a bluff.',
    x: 'False. The best targets call down with any pair. Players who raise rivers as bluffs make a bet-fold costly, so skip thin value against them.',
  },
  es: {
    p: 'Los mejores objetivos para una apuesta de valor ajustado en el river son los jugadores que a menudo suben el river de farol.',
    x: 'Falso. Los mejores objetivos igualan hasta el final con cualquier par. Los que suben el river de farol hacen caro apostar y retirarse, así que contra ellos evita el valor ajustado.',
  },
});

put('small-river-value-bet', 6, {
  type: 'multi', answer: ['a', 'c'],
  en: {
    p: 'Tap every spot where you should skip a thin value bet.',
    o: ['Opponent raises rivers as bluffs', 'Opponent calls down with any pair', 'River completes a four-card flush'],
    x: 'Skip thin value against very aggressive river bluff-raisers and on rivers that complete four-card straights or flushes, where worse pairs will not call.',
    w: { b: 'Players who call down with any pair are the best targets for thin value.' },
  },
  es: {
    p: 'Toca cada situación en la que debes evitar una apuesta de valor ajustado.',
    o: ['El rival sube rivers de farol', 'El rival iguala con cualquier par', 'El river completa un color de cuatro'],
    x: 'Evita el valor ajustado contra jugadores muy agresivos que suben el river de farol y en rivers que completan escaleras o colores de cuatro cartas, donde los pares peores no igualarán.',
    w: { b: 'Los jugadores que igualan hasta el final con cualquier par son los mejores objetivos del valor ajustado.' },
  },
});

put('small-river-value-bet', 7, {
  type: 'scenario', answer: 'c',
  scenario: { heroCards: ['Kh', 'Qs'], board: ['Kc', '9d', '5s', '3h', '2c'] },
  en: {
    p: 'You hold top pair on the river and your opponent checks. What decides whether a small bet is right?',
    o: ['Being sure you are ahead', 'Whether they might raise', 'Beating most hands that call'],
    x: 'Picture the weaker pairs that would call a small bet and compare them with the better hands that would call too. You need to beat most of the callers.',
    w: { a: 'You do not need to be sure you are ahead, only to beat most hands that call.', b: 'If a cautious player raises, you can bet-fold.' },
  },
  es: {
    p: 'Tienes par mayor en el river y tu rival pasa. ¿Qué decide si una apuesta pequeña es correcta?',
    o: ['Estar seguro de ir delante', 'Si podría subirte', 'Ganar a la mayoría que iguala'],
    x: 'Imagina los pares más débiles que igualarían una apuesta pequeña y compáralos con las manos mejores que también igualarían. Necesitas ganar a la mayoría de quienes igualan.',
    w: { a: 'No necesitas estar seguro de ir por delante, solo ganar a la mayoría de las manos que igualan.', b: 'Si un jugador prudente sube, puedes apostar y retirarte.' },
  },
});

// ─── Lesson 4.3.4: Pot control ─────────────────────────────────────────────
put('medium-hand-control', 2, {
  type: 'choice', answer: 'a',
  en: {
    p: 'Keeping the pot small on purpose, often by skipping one betting round, is called:',
    o: ['Pot control', 'A slow-play', 'A bet-fold', 'A probe bet'],
    x: 'Pot control usually skips one betting round so a medium hand bets on two streets instead of three.',
    w: { b: 'A slow-play checks a strong hand to win more, not a medium hand to keep the pot small.', c: 'A bet-fold is betting thin and folding to a raise.', d: 'A probe bet is a turn bet from the player who checked the flop.' },
  },
  es: {
    p: 'Mantener el bote pequeño a propósito, a menudo saltándose una ronda de apuestas, se llama:',
    o: ['Control del bote', 'Jugar lento', 'Apostar y retirarse', 'Apuesta de sondeo'],
    x: 'El control del bote suele saltarse una ronda de apuestas para que una mano media apueste en dos calles en lugar de tres.',
    w: { b: 'Jugar lento es pasar con una mano fuerte para ganar más, no con una mano media para mantener el bote pequeño.', c: 'Apostar y retirarse es apostar ajustado y retirarse ante una subida.', d: 'La apuesta de sondeo es una apuesta en el turn de quien pasó en el flop.' },
  },
});

put('medium-hand-control', 3, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['Th', 'Tc'], board: ['Ks', '7d', '2c'] },
  en: {
    p: 'You hold 10-10 on dry K-7-2, acting last. Which pot-control line fits?',
    pos: 'Acting last',
    o: ['Bet flop, turn and river', 'Check the flop, call or bet later', 'Raise all-in'],
    x: 'On dry boards with second pair or a pocket pair like 10-10 on K-7-2, check the flop and then call or bet later.',
    w: { a: 'Three bets build a big pot that mostly better hands will pay.', c: 'Going all-in with a medium hand is the opposite of pot control.' },
  },
  es: {
    p: 'Tienes 10-10 en un K-7-2 seco y actúas último. ¿Qué línea de control del bote encaja?',
    pos: 'Actúas último',
    o: ['Apostar flop, turn y river', 'Pasar el flop, igualar o apostar luego', 'Subir all-in'],
    x: 'En tableros secos con segundo par o un par de mano como 10-10 en K-7-2, pasa en el flop y luego iguala o apuesta más tarde.',
    w: { a: 'Tres apuestas construyen un bote grande que pagan sobre todo manos mejores.', c: 'Ir all-in con una mano media es lo contrario del control del bote.' },
  },
});

put('medium-hand-control', 4, {
  type: 'choice', answer: 'c',
  en: {
    p: 'You act first with a medium hand. How do you keep the pot small?',
    pos: 'Acting first',
    o: ['Bet big to take control', 'Check, then raise their bet', 'Check and call a modest bet'],
    x: 'Acting first, check and call a modest bet instead of betting or raising, so the pot stays small and your opponent’s bluffs stay in.',
    w: { a: 'Betting big grows the pot with a medium hand.', b: 'A check-raise grows the pot fast, the opposite of pot control.' },
  },
  es: {
    p: 'Actúas primero con una mano media. ¿Cómo mantienes el bote pequeño?',
    pos: 'Actúas primero',
    o: ['Apostar fuerte para tomar el control', 'Pasar y subir su apuesta', 'Pasar e igualar una apuesta moderada'],
    x: 'Actuando primero, pasa e iguala una apuesta moderada en lugar de apostar o subir, para que el bote siga pequeño y los faroles de tu rival sigan dentro.',
    w: { a: 'Apostar fuerte hace crecer el bote con una mano media.', b: 'Un check-raise hace crecer el bote rápido, lo contrario del control del bote.' },
  },
});

put('medium-hand-control', 5, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'When you act first, your check ends the betting round.',
    x: 'False. Acting first, your opponent can still bet after your check. Only when you act last does your check end the round, so you decide whether the pot grows.',
  },
  es: {
    p: 'Cuando actúas primero, tu pase cierra la ronda de apuestas.',
    x: 'Falso. Actuando primero, tu rival todavía puede apostar después de tu pase. Solo cuando actúas último tu pase cierra la ronda, así que tú decides si el bote crece.',
  },
});

put('medium-hand-control', 6, {
  type: 'multi', answer: ['a', 'c'],
  en: {
    p: 'Pot control is not passive. Tap what a medium-sized pot lets you do.',
    o: ['Call a river bluff comfortably', 'Never bet again in the hand', 'Thin value bet on a safe river', 'Fold to every river bet'],
    x: 'You keep the pot medium so you can comfortably call a river bluff or make a thin value bet on a safe river.',
    w: { b: 'Pot control still bets when the river is safe for thin value.', d: 'A medium pot lets you call river bluffs, not fold to them all.' },
  },
  es: {
    p: 'El control del bote no es pasividad. Toca lo que te permite un bote mediano.',
    o: ['Igualar cómodo un farol en el river', 'No volver a apostar en la mano', 'Valor ajustado en un river seguro', 'Retirarte ante cada apuesta en el river'],
    x: 'Mantienes el bote mediano para poder igualar cómodamente un farol en el river o hacer una apuesta de valor ajustado en un river seguro.',
    w: { b: 'El control del bote todavía apuesta cuando el river es seguro para el valor ajustado.', d: 'Un bote mediano te deja igualar faroles en el river, no retirarte ante todos.' },
  },
});

put('medium-hand-control', 7, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['Qd', 'Tc'], board: ['Ah', 'Qc', '6s', '3d'] },
  en: {
    p: 'You have second pair and act last on the turn. Your opponent checks. What does a check give you?',
    pos: 'Acting last',
    o: ['The river for the current pot', 'A bigger pot', 'A fold from their aces'],
    x: 'With no one else left to act, your check ends the round and you see the river for the current pot.',
    w: { b: 'Checking keeps the pot the same size.', c: 'A check never makes anyone fold.' },
  },
  es: {
    p: 'Tienes segundo par y actúas último en el turn. Tu rival pasa. ¿Qué te da pasar?',
    pos: 'Actúas último',
    o: ['El river con el bote actual', 'Un bote más grande', 'Que retire sus ases'],
    x: 'Sin nadie más por actuar, tu pase cierra la ronda y ves el river con el bote actual.',
    w: { b: 'Pasar mantiene el bote del mismo tamaño.', c: 'Un pase nunca hace retirarse a nadie.' },
  },
});

// ─── Lesson 4.3.5: Reconsider after a big raise ────────────────────────────
put('big-raise-reconsider', 2, {
  type: 'multi', answer: ['a', 'b', 'd'],
  en: {
    p: 'A player who has only been calling suddenly raises the turn. Tap what their range usually holds.',
    o: ['Two pair', 'A set', 'Ace-high bluff', 'A straight or flush'],
    x: 'Far fewer everyday players bluff-raise the turn, where bets are bigger, so this raise is usually two pair, a set, a straight or a flush.',
    w: { c: 'Many players bluff the flop, but few bluff-raise the turn.' },
  },
  es: {
    p: 'Un jugador que solo ha estado igualando sube de repente en el turn. Toca lo que suele tener su rango.',
    o: ['Doble par', 'Un set', 'Farol con as alto', 'Escalera o color'],
    x: 'Muchos menos jugadores habituales suben de farol en el turn, donde las apuestas son más grandes, así que esta subida suele ser doble par, un set, una escalera o un color.',
    w: { c: 'Muchos jugadores se tiran faroles en el flop, pero pocos suben de farol en el turn.' },
  },
});

put('big-raise-reconsider', 3, {
  type: 'scenario', answer: 'c',
  scenario: { heroCards: ['Ah', 'Ks'], board: ['Kd', '9c', '6s', '4d'] },
  en: {
    p: 'A careful opponent check-raises the 4♦ turn. Which of these hands beats your top pair?',
    o: ['K-Q', 'Q-J', '6-4', 'A-9'],
    x: 'Hands like K-9, 6-4, 9-9 or 6-6 beat you, and against them your top pair has few outs, or none.',
    w: { a: 'K-Q is top pair with a worse kicker than your ace.', b: 'Q-J has no pair at all on this board.', d: 'A-9 is only a pair of nines.' },
  },
  es: {
    p: 'Un rival cuidadoso te hace check-raise en el turn 4♦. ¿Cuál de estas manos gana a tu par mayor?',
    o: ['K-Q', 'Q-J', '6-4', 'A-9'],
    x: 'Manos como K-9, 6-4, 9-9 o 6-6 te ganan, y contra ellas tu par mayor tiene pocos outs, o ninguno.',
    w: { a: 'K-Q es par mayor con peor kicker que tu as.', b: 'Q-J no tiene ningún par en este tablero.', d: 'A-9 es solo un par de nueves.' },
  },
});

put('big-raise-reconsider', 4, {
  type: 'multi', answer: ['a', 'b', 'd'],
  en: {
    p: 'Tap every reason that makes calling a turn raise with one pair more sensible.',
    o: ['Stacks left are small vs the pot', 'They have shown big bluffs before', 'They are very cautious', 'You also hold a strong draw'],
    x: 'Calling with one pair makes more sense when the stacks left are small compared with the pot, when this player has bluffed big before, or when you also hold a strong draw.',
    w: { c: 'A cautious player’s raise is even more likely to be a strong hand.' },
  },
  es: {
    p: 'Toca cada motivo que hace más sensato igualar una subida en el turn con un solo par.',
    o: ['Stacks pequeños frente al bote', 'Ha mostrado faroles grandes', 'Es muy prudente', 'También tienes un proyecto fuerte'],
    x: 'Igualar con un solo par tiene más sentido cuando los stacks que quedan son pequeños frente al bote, cuando este rival ya ha mostrado faroles grandes o cuando también tienes un proyecto fuerte.',
    w: { c: 'La subida de un jugador prudente es todavía más probablemente una mano fuerte.' },
  },
});

put('big-raise-reconsider', 5, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'Folding a strong-looking pair to a cautious player’s big raise is a sign of fear.',
    x: 'False. Folding is reading what the raise means, and a chip you save is worth the same as a chip you win.',
  },
  es: {
    p: 'Retirar un par que parece fuerte ante la subida grande de un jugador prudente es señal de miedo.',
    x: 'Falso. Retirarte es leer lo que significa la subida, y una ficha que ahorras vale lo mismo que una ficha que ganas.',
  },
});

put('big-raise-reconsider', 6, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['Ah', 'Ks'], board: ['Kd', '9c', '6s', '4d'] },
  en: {
    p: 'This player is cautious, and your top pair beats none of the hands they would raise for value. What do you do?',
    o: ['Call', 'Fold', 'Re-raise all-in'],
    x: 'If the player is cautious and you beat none of their value hands, fold.',
    w: { a: 'Calling pays off the two pairs and sets that make up their range.', c: 'Re-raising only gets called by hands that beat you.' },
  },
  es: {
    p: 'Este jugador es prudente y tu par mayor no gana a ninguna de las manos con las que subiría por valor. ¿Qué haces?',
    o: ['Igualar', 'Retirarte', 'Resubir all-in'],
    x: 'Si el jugador es prudente y no ganas a ninguna de sus manos de valor, retírate.',
    w: { a: 'Igualar paga los dobles pares y sets que forman su rango.', c: 'Resubir solo lo igualan manos que te ganan.' },
  },
});

put('big-raise-reconsider', 7, {
  type: 'multi', answer: ['a', 'b', 'c'],
  en: {
    p: 'A calling player suddenly raises your big turn bet. Tap every question worth asking before you call.',
    o: ['Do they ever raise big as a bluff?', 'Which draws could they bluff with?', 'Do I beat any of their value raises?', 'How many chips have I put in already?'],
    x: 'Ask whether this player bluff-raises, which draws or missed hands they could bluff with, and whether you beat any value hands. If cautious and you beat none, fold.',
    w: { d: 'Chips already in the pot are gone either way. Decide on what the raise means now, not on what you have spent.' },
  },
  es: {
    p: 'Un jugador que solo igualaba sube de pronto tu apuesta grande del turn. Toca cada pregunta que vale la pena hacerte antes de igualar.',
    o: ['¿Sube fuerte alguna vez de farol?', '¿Con qué proyectos podría farolear?', '¿Gano a alguna de sus subidas de valor?', '¿Cuántas fichas he metido ya?'],
    x: 'Pregúntate si este jugador sube de farol, con qué proyectos o manos falladas podría farolear y si ganas a alguna de sus manos de valor. Si es prudente y no ganas a ninguna, retírate.',
    w: { d: 'Las fichas que ya están en el bote se pierden igual. Decide por lo que significa la subida ahora, no por lo que ya gastaste.' },
  },
});

// ─── Lesson 4.4.1: Read the turn card ──────────────────────────────────────
put('read-the-turn-card', 2, {
  type: 'scenario', answer: 'a',
  scenario: { board: ['Ks', '9d', '5h', '2c'] },
  en: {
    p: 'Flop K-9-5, turn 2♣. What kind of turn card is this?',
    o: ['A blank', 'A high card', 'A draw-completing card', 'A board-pairing card'],
    x: 'The 2♣ changes nothing: no flush, no straight, no pair on the board. Hands that were ahead stay ahead.',
    w: { b: 'A high card like an ace fits the raiser’s range. A deuce does not.', c: 'No flush or straight draw finishes with this card.', d: 'No board card is a two, so nothing pairs.' },
  },
  es: {
    p: 'Flop K-9-5, turn 2♣. ¿Qué tipo de carta del turn es?',
    o: ['Una carta en blanco', 'Una carta alta', 'Una carta que completa proyectos', 'Una carta que empareja el tablero'],
    x: 'El 2♣ no cambia nada: ni color, ni escalera, ni par en el tablero. Las manos que iban por delante siguen por delante.',
    w: { b: 'Una carta alta como un as encaja con el rango de quien subió. Un dos no.', c: 'Ningún proyecto de color o de escalera se completa con esta carta.', d: 'No hay ningún dos en el tablero, así que nada se empareja.' },
  },
});

put('read-the-turn-card', 3, {
  type: 'multi', answer: ['a', 'b', 'c'],
  scenario: { board: ['Qh', '8h', '6c', '9h'] },
  en: {
    p: 'The 9♥ turn lands on Q♥ 8♥ 6♣. Tap every hand that now beats one pair.',
    o: ['10-7', 'J-10', 'Two hearts', 'K-K', 'A-Q'],
    x: 'A third heart allows flushes, and 10-7 or J-10 now make straights. Slow down with one pair: this is a scare card.',
    w: { d: 'Kings are still one pair.', e: 'Ace-queen is top pair, still one pair.' },
  },
  es: {
    p: 'El 9♥ cae en el turn sobre Q♥ 8♥ 6♣. Toca cada mano que ahora gana a un solo par.',
    o: ['10-7', 'J-10', 'Dos corazones', 'K-K', 'A-Q'],
    x: 'Un tercer corazón permite colores, y 10-7 o J-10 ahora hacen escalera. Frena con un solo par: es una carta amenazante.',
    w: { d: 'Los reyes siguen siendo un solo par.', e: 'As-dama es par mayor, sigue siendo un solo par.' },
  },
});

put('read-the-turn-card', 4, {
  type: 'choice', answer: 'b',
  scenario: { board: ['Qs', '8c', '3h', '8d'] },
  en: {
    p: 'The 8♦ pairs the board on Q-8-3. Who does a low or middle pairing card tend to help?',
    o: ['The preflop raiser', 'The preflop caller', 'Nobody, it is a blank'],
    x: 'Three eights and full houses become possible, and the caller plays more of those middle ranks.',
    w: { a: 'High cards like an ace fit the raiser. Low and middle pairs lean to the caller.', c: 'A pairing card is not a blank: trips and full houses become possible.' },
  },
  es: {
    p: 'El 8♦ empareja el tablero en Q-8-3. ¿A quién suele ayudar una carta baja o media que empareja?',
    o: ['A quien subió antes del flop', 'A quien igualó antes del flop', 'A nadie, es una carta en blanco'],
    x: 'El trío de ochos y los full house se vuelven posibles, y quien igualó juega más de esos valores medios.',
    w: { a: 'Las cartas altas como un as encajan con quien subió. Las bajas y medias que emparejan se inclinan hacia quien igualó.', c: 'Una carta que empareja no es en blanco: el trío y el full se vuelven posibles.' },
  },
});

put('read-the-turn-card', 5, {
  type: 'multi', answer: ['a', 'b', 'c', 'd'],
  scenario: { heroCards: ['Qs', 'Ts'], board: ['Jc', '8d', '4s'] },
  en: {
    p: 'You bet Q-10 of spades on J-8-4 with one spade on board. Tap the turns where you plan to bet again.',
    o: ['Any nine', 'Any spade', 'Any king', 'Any queen', 'The 2♥'],
    x: 'A nine makes your straight, a spade adds a flush draw, a king gives an open-ended draw and a queen a pair. A blank like the 2♥ is a reason to slow down.',
    w: { e: 'The 2♥ is a blank that does not help you, so slow down.' },
  },
  es: {
    p: 'Apuestas Q-10 de picas en J-8-4 con una pica en el tablero. Toca los turns en los que planeas volver a apostar.',
    o: ['Cualquier nueve', 'Cualquier pica', 'Cualquier rey', 'Cualquier dama', 'El 2♥'],
    x: 'Un nueve hace tu escalera, una pica añade proyecto de color, un rey da proyecto de escalera abierta y una dama un par. Una carta en blanco como el 2♥ es un motivo para frenar.',
    w: { e: 'El 2♥ es una carta en blanco que no te ayuda, así que frena.' },
  },
});

put('read-the-turn-card', 6, {
  type: 'scenario', answer: 'b',
  scenario: { pot: 60 },
  en: {
    p: 'You keep betting on a turn that helps your hand. Which size fits a turn bet into 60?',
    o: ['15', '42', '120'],
    x: 'Turn bets are often two-thirds to three-quarters of the pot, 40 to 45 here, because only one card is left and draws should pay to see it.',
    w: { a: 'A quarter of the pot lets draws see the river too cheaply.', c: 'Twice the pot is far beyond the usual turn size.' },
  },
  es: {
    p: 'Sigues apostando en un turn que ayuda a tu mano. ¿Qué tamaño encaja para apostar en un bote de 60?',
    o: ['15', '42', '120'],
    x: 'Las apuestas en el turn suelen ser de dos tercios a tres cuartos del bote, de 40 a 45 aquí, porque solo queda una carta y los proyectos deben pagar por verla.',
    w: { a: 'Un cuarto del bote deja ver el river a los proyectos demasiado barato.', c: 'El doble del bote está muy por encima del tamaño habitual en el turn.' },
  },
});

put('read-the-turn-card', 7, {
  type: 'truefalse', answer: 'f',
  scenario: { board: ['9c', '6c', '2d', 'Kc'] },
  en: {
    p: 'The flop had two clubs and the K♣ turn brings a third. A player holding just one club now has a flush.',
    x: 'False: three clubs on the board plus one in hand is only four. A flush now needs two clubs in hand.',
  },
  es: {
    p: 'El flop tenía dos tréboles y el turn K♣ trae un tercero. Un jugador con un solo trébol ya tiene color.',
    x: 'Falso: tres tréboles en el tablero más uno en la mano son solo cuatro. Ahora el color necesita dos tréboles en la mano.',
  },
});

// ─── Lesson 4.4.2: Semi-bluff with a draw ──────────────────────────────────
put('bluff-with-a-draw', 2, {
  type: 'scenario', answer: 'c',
  scenario: { heroCards: ['Jh', 'Th'], board: ['Kh', '6h', '2c'] },
  en: {
    p: 'You bet your flush draw. What is the way to win the pot right now?',
    o: ['Hit a heart on the turn', 'Your opponent checks', 'They fold a better hand'],
    x: 'If your opponent folds a better hand, like a small pair or ace-high, you win the pot at once.',
    w: { a: 'Making the flush later is the second way to win, not winning right now.', b: 'A check does not end the hand or give you the pot.' },
  },
  es: {
    p: 'Apuestas tu proyecto de color. ¿Cuál es la forma de ganar el bote ahora mismo?',
    o: ['Ligar un corazón en el turn', 'Que tu rival pase', 'Que retire una mano mejor'],
    x: 'Si tu rival retira una mano mejor, como un par pequeño o as alto, ganas el bote al instante.',
    w: { a: 'Completar el color después es la segunda forma de ganar, no ganar ahora mismo.', b: 'Un pase no termina la mano ni te da el bote.' },
  },
});

put('bluff-with-a-draw', 3, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['Ah', '5h'], board: ['Kh', '8h', '3c', '2d'] },
  en: {
    p: 'You have a flush draw, 9 outs, on the turn with only the river to come. About how often do you hit?',
    o: ['19.6%', '35%', '36%', '9%'],
    x: 'With one card to come, 9 outs hit about 19.6%. The 35% exact figure, about 36% by the rule of 4, is for two cards to come.',
    w: { b: '35% is the exact chance with two cards to come, from the flop.', c: '36% is the rule of 4 estimate with two cards to come.', d: 'Nine is the number of outs, not the percentage.' },
  },
  es: {
    p: 'Tienes proyecto de color, 9 outs, en el turn con solo el river por salir. ¿Más o menos con qué frecuencia ligas?',
    o: ['19.6%', '35%', '36%', '9%'],
    x: 'Con una carta por salir, 9 outs ligan alrededor del 19.6%. La cifra exacta del 35%, alrededor del 36% por la regla del 4, es con dos cartas por salir.',
    w: { b: 'El 35% es la probabilidad exacta con dos cartas por salir, desde el flop.', c: 'El 36% es la estimación de la regla del 4 con dos cartas por salir.', d: 'Nueve es el número de outs, no el porcentaje.' },
  },
});

put('bluff-with-a-draw', 4, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'Hitting your flush draw always wins the pot.',
    x: 'False. Hitting your draw usually wins, but a bigger flush or a full house can still beat you.',
  },
  es: {
    p: 'Completar tu proyecto de color siempre gana el bote.',
    x: 'Falso. Completar tu proyecto normalmente gana, pero un color más alto o un full house todavía pueden ganarte.',
  },
});

put('bluff-with-a-draw', 5, {
  type: 'choice', answer: 'b',
  en: {
    p: 'Which draw makes the best semi-bluff?',
    o: ['A weak draw vs a player who never folds', 'Many outs, cannot win by checking', 'A pair with a backup draw'],
    x: 'Bet draws that cannot win by checking and have many outs, and only against players who can fold.',
    w: { a: 'A semi-bluff only works against players who can fold, and weak draws are risky.', c: 'A pair can already win at showdown, so betting it as a bluff wastes that value.' },
  },
  es: {
    p: '¿Qué proyecto es el mejor semi-farol?',
    o: ['Proyecto débil contra quien nunca se retira', 'Muchos outs, no gana pasando', 'Un par con un proyecto extra'],
    x: 'Apuesta con proyectos que no pueden ganar pasando y que tienen muchos outs, y solo contra jugadores capaces de retirarse.',
    w: { a: 'Un semi-farol solo funciona contra jugadores capaces de retirarse, y los proyectos débiles son arriesgados.', c: 'Un par ya puede ganar en el enfrentamiento final, así que apostarlo de farol desperdicia ese valor.' },
  },
});

put('bluff-with-a-draw', 6, {
  type: 'order', answer: ['c', 'a', 'b'],
  en: {
    p: 'Order these flop draws by chance to hit by the river, highest first.',
    o: ['Flush draw, 9 outs', 'Open-ended draw, 8 outs', 'Combo draw, 15 outs'],
    x: 'A combo draw with 15 outs hits 54.1% by the river, a flush draw 35% and an open-ended straight draw 31.5%.',
  },
  es: {
    p: 'Ordena estos proyectos del flop por probabilidad de ligar hasta el river, de mayor a menor.',
    o: ['Proyecto de color, 9 outs', 'Escalera abierta, 8 outs', 'Proyecto combinado, 15 outs'],
    x: 'Un proyecto combinado con 15 outs liga el 54.1% hasta el river, un proyecto de color el 35% y un proyecto de escalera abierta el 31.5%.',
  },
});

put('bluff-with-a-draw', 7, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['8s', '7s'], board: ['Th', '8c', '6s'] },
  en: {
    p: 'You have a pair of eights plus a weak draw. Your opponent bets. What is your play?',
    o: ['Call', 'Raise as a semi-bluff', 'Fold'],
    x: 'A pair plus a weak draw can already win at showdown, so call and avoid getting raised off your hand.',
    w: { b: 'Raising risks getting re-raised off a hand that can win at showdown.', c: 'A pair plus a draw is too good to fold to one bet.' },
  },
  es: {
    p: 'Tienes un par de ochos más un proyecto débil. Tu rival apuesta. ¿Cuál es tu jugada?',
    o: ['Igualar', 'Subir como semi-farol', 'Retirarte'],
    x: 'Un par más un proyecto débil ya puede ganar en el enfrentamiento final, así que iguala y evita que te suban y te saquen de la mano.',
    w: { b: 'Subir arriesga que te resuban y te saquen de una mano que puede ganar en el enfrentamiento final.', c: 'Un par más un proyecto es demasiado bueno para retirarse ante una apuesta.' },
  },
});

put('bluff-with-a-draw', 8, {
  type: 'multi', answer: ['a', 'c'],
  scenario: { heroCards: ['Ah', '7h'], board: ['Kh', '9h', '4c', '2s'] },
  en: {
    p: 'You hold four hearts with the river still to come and bet the turn. Tap the ways this bet can win.',
    o: ['They fold now', 'They must show first', 'A heart on the river'],
    x: 'A semi-bluff wins two ways: a fold right now, or a fifth heart that improves you to a flush if called.',
    w: { b: 'Showing order does not win you anything.' },
  },
  es: {
    p: 'Tienes cuatro corazones con el river por salir y apuestas en el turn. Toca las formas en que esta apuesta puede ganar.',
    o: ['Se retira ahora', 'Debe enseñar primero', 'Un corazón en el river'],
    x: 'Un semi-farol gana de dos formas: una retirada ahora mismo, o un quinto corazón que te da color si te igualan.',
    w: { b: 'El orden al enseñar no te hace ganar nada.' },
  },
});

// ─── Lesson 4.4.3: Choose a bluff candidate ────────────────────────────────
put('bluff-candidate', 2, {
  type: 'multi', answer: ['a', 'c'],
  en: {
    p: 'The river is dealt. Tap every hand that is a good bluff candidate because it cannot win by checking.',
    o: ['8-7 high', '9-9 pair', 'Q-J high'],
    x: 'Bluff with missed hands like 8-7 or Q-J high, never with a pair like 9-9 that can already win at showdown.',
    w: { b: 'A pair like 9-9 can win at showdown, so check it.' },
  },
  es: {
    p: 'Sale el river. Toca cada mano que sea buena candidata a farol porque no puede ganar pasando.',
    o: ['8-7 alto', 'Par 9-9', 'Q-J alto'],
    x: 'Tírate faroles con manos falladas como 8-7 o Q-J alto, nunca con un par como 9-9 que ya puede ganar en el enfrentamiento final.',
    w: { b: 'Un par como 9-9 puede ganar en el enfrentamiento final, así que pasa.' },
  },
});

put('bluff-candidate', 3, {
  type: 'choice', answer: 'd',
  scenario: { heroCards: ['As', '5d'], board: ['Ks', '9d', '6s', '3c', '2s'] },
  en: {
    p: 'Holding the A♠ here means nobody else can have the ace-high flush. What is a card like that called?',
    o: ['An out', 'A kicker', 'A scare card', 'A blocker'],
    x: 'A card in your hand that removes your opponent’s best hands is called a blocker.',
    w: { a: 'An out is a card still to come that improves your hand.', b: 'A kicker breaks ties between equal pairs.', c: 'A scare card is a board card that completes draws.' },
  },
  es: {
    p: 'Tener el A♠ aquí significa que nadie más puede tener el color al as. ¿Cómo se llama una carta así?',
    o: ['Un out', 'Un kicker', 'Una carta amenazante', 'Un bloqueador'],
    x: 'Una carta en tu mano que elimina las mejores manos de tu rival se llama bloqueador (blocker).',
    w: { a: 'Un out es una carta por salir que mejora tu mano.', b: 'El kicker desempata entre pares iguales.', c: 'Una carta amenazante es una carta del tablero que completa proyectos.' },
  },
});

put('bluff-candidate', 4, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'You checked the flop and the turn on a dry board. A sudden big river bet tells a believable story.',
    x: 'False. Your earlier bets should fit the strong hand you pretend to have, and two checks on a dry board do not.',
  },
  es: {
    p: 'Pasaste en el flop y en el turn en un tablero seco. Una apuesta grande y repentina en el river cuenta una historia creíble.',
    x: 'Falso. Tus apuestas anteriores deben encajar con la mano fuerte que finges tener, y dos pases en un tablero seco no encajan.',
  },
});

put('bluff-candidate', 5, {
  type: 'choice', answer: 'a',
  en: {
    p: 'When you bluff, which of your opponent’s hands do you want your cards to block?',
    o: ['Hands that would call', 'Hands that would fold', 'Both equally'],
    x: 'You want to block hands that would call you and avoid blocking hands that would fold.',
    w: { b: 'Blocking folding hands leaves more calling hands in their range.', c: 'The two kinds pull in opposite directions, so they are not equal.' },
  },
  es: {
    p: 'Cuando te tiras un farol, ¿qué manos de tu rival quieres que bloqueen tus cartas?',
    o: ['Las que igualarían', 'Las que se retirarían', 'Ambas por igual'],
    x: 'Quieres bloquear las manos que te igualarían y evitar bloquear las manos que se retirarían.',
    w: { b: 'Bloquear manos que se retiran deja más manos que igualan en su rango.', c: 'Los dos tipos van en direcciones opuestas, así que no es igual.' },
  },
});

put('bluff-candidate', 6, {
  type: 'scenario', answer: 'b',
  scenario: { board: ['Jd', '9d', '4c', '2s', '7c'] },
  cards: { a: ['Kd', 'Td'], b: ['Qs', 'Ts'] },
  en: {
    p: 'The diamond draw missed. Which hand makes the better river bluff?',
    o: ['K♦ 10♦', 'Q♠ 10♠'],
    x: 'Q♠ 10♠ leaves all the missed diamond draws in their range, and those hands fold. K♦ 10♦ blocks them.',
    w: { a: 'Holding two diamonds means fewer missed diamond draws for them, which are the hands that fold.' },
  },
  es: {
    p: 'El proyecto de diamantes falló. ¿Qué mano es mejor farol en el river?',
    o: ['K♦ 10♦', 'Q♠ 10♠'],
    x: 'Q♠ 10♠ deja todos los proyectos de diamantes fallidos en su rango, y esas manos se retiran. K♦ 10♦ los bloquea.',
    w: { a: 'Tener dos diamantes significa que tu rival tiene menos proyectos de diamantes fallidos, que son las manos que se retiran.' },
  },
});

put('bluff-candidate', 7, {
  type: 'multi', answer: ['a', 'c'],
  en: {
    p: 'Tap every good river bluff.',
    o: ['Ace of a completed flush suit', 'Ace-high that may win', 'Missed draw not blocking theirs', 'Medium pair'],
    x: 'Good bluffs block the best flush or leave the opponent’s missed draws alone. Ace-high or a medium pair can win at showdown, so check them.',
    w: { b: 'Ace-high can win at showdown, which makes it a poor bluff.', d: 'A medium pair can win at showdown, so do not turn it into a bluff.' },
  },
  es: {
    p: 'Toca cada buen farol en el river.',
    o: ['As del palo del color completado', 'As alto que puede ganar', 'Proyecto fallido que no bloquea los suyos', 'Par medio'],
    x: 'Los buenos faroles bloquean el mejor color o dejan intactos los proyectos fallidos del rival. El as alto o un par medio pueden ganar en el enfrentamiento final, así que pasa con ellos.',
    w: { b: 'El as alto puede ganar en el enfrentamiento final, lo que lo convierte en mal farol.', d: 'Un par medio puede ganar en el enfrentamiento final, así que no lo conviertas en farol.' },
  },
});

put('bluff-candidate', 8, {
  type: 'scenario', answer: 'c',
  scenario: { heroCards: ['9s', '8s'], board: ['Jh', 'Td', '3c', '2s', '4h'] },
  en: {
    p: 'You missed your open-ended straight draw. Before you bluff, what must you name?',
    o: ['Your outs for next hand', 'The size of your last win', 'A better hand that might fold'],
    x: 'Name a better hand that might fold and check that your earlier bets fit the hand you represent.',
    w: { a: 'The river is out, so outs no longer matter.', b: 'Past wins do not change this river decision.' },
  },
  es: {
    p: 'Fallaste tu proyecto de escalera abierta. Antes de tirarte un farol, ¿qué debes nombrar?',
    o: ['Tus outs para la próxima mano', 'Lo que ganaste la última vez', 'Una mano mejor que podría retirarse'],
    x: 'Nombra una mano mejor que podría retirarse y comprueba que tus apuestas anteriores encajan con la mano que representas.',
    w: { a: 'El river ya salió, así que los outs ya no importan.', b: 'Las ganancias anteriores no cambian esta decisión del river.' },
  },
});

// ─── Lesson 4.4.4: Choose who to bluff ──────────────────────────────────────
put('who-to-bluff', 0, {
  type: 'choice', answer: 'b',
  en: {
    p: 'A player frequently calls with weak pairs. Which hands should you bet more against them?',
    o: ['Bluffs', 'Strong hands', 'Neither, never bet'],
    x: 'A bluff gains only when opponents fold enough. Against a frequent caller, strong hands make better betting candidates.',
    w: { a: 'Bluffs need folds, and this player rarely gives them.', c: 'A frequent caller pays off your strong hands, so bet them.' },
  },
  es: {
    p: 'Un jugador iguala a menudo con pares débiles. ¿Qué manos debes apostar más contra él?',
    o: ['Faroles', 'Manos fuertes', 'Ninguna, no apuestes'],
    x: 'Un farol solo gana cuando los rivales retiran suficientes manos. Contra quien iguala a menudo, las manos fuertes son mejores candidatas para apostar.',
    w: { a: 'Los faroles necesitan retiradas, y este jugador rara vez las da.', c: 'Quien iguala a menudo paga tus manos fuertes, así que apuéstalas.' },
  },
});

put('who-to-bluff', 1, {
  type: 'order', answer: ['c', 'a', 'b'],
  en: {
    p: 'Order these bluff sizes by how often the opponent must fold, lowest first.',
    o: ['Two-thirds pot', 'Pot-sized', 'One-third pot'],
    x: 'Using bet ÷ (pot + bet): one-third pot needs 25%, two-thirds pot needs 40% and a pot-sized bluff needs 50%.',
  },
  es: {
    p: 'Ordena estos tamaños de farol según la frecuencia con la que el rival debe retirarse, de menor a mayor.',
    o: ['Dos tercios del bote', 'Tamaño del bote', 'Un tercio del bote'],
    x: 'Con apuesta ÷ (bote + apuesta): un tercio del bote necesita el 25%, dos tercios el 40% y un farol del tamaño del bote el 50%.',
  },
});

put('who-to-bluff', 2, {
  type: 'choice', answer: 'c',
  en: {
    p: 'Some players call almost every bet with any pair. What do players call them?',
    o: ['Tight players', 'Blockers', 'Calling stations', 'Range advantage'],
    x: 'They are calling stations. Against them no blocker or story helps, because the fold you need rarely comes.',
    w: { a: 'Tight players who fold a lot are the opposite of this player.', b: 'A blocker is a card in your hand, not a type of player.', d: 'Range advantage describes whose hands fit a board better.' },
  },
  es: {
    p: 'Algunos jugadores igualan casi cualquier apuesta con cualquier par. ¿Cómo los llaman los jugadores?',
    o: ['Jugadores cerrados', 'Bloqueadores', 'Calling stations', 'Ventaja de rango'],
    x: 'Son calling stations. Contra ellos no sirve ningún bloqueador ni ninguna historia, porque la retirada que necesitas rara vez llega.',
    w: { a: 'Los jugadores cerrados que se retiran mucho son lo contrario de este jugador.', b: 'Un bloqueador es una carta de tu mano, no un tipo de jugador.', d: 'La ventaja de rango describe a quién le encaja mejor un tablero.' },
  },
});

put('who-to-bluff', 3, {
  type: 'multi', answer: ['a', 'b', 'd'],
  en: {
    p: 'Against a frequent caller, tap every right adjustment.',
    o: ['Bluff very rarely', 'Value bet top pair, weak kicker', 'Bluff more on scary rivers', 'Value bet a good second pair'],
    x: 'Against frequent callers bluff very rarely and value-bet more, even top pair with a weak kicker or a good second pair.',
    w: { c: 'Bluffing more on scary cards works against tight players who fold a lot, not callers.' },
  },
  es: {
    p: 'Contra quien iguala a menudo, toca cada ajuste correcto.',
    o: ['Farolear muy rara vez', 'Valor con par mayor, kicker débil', 'Farolear más en rivers que asustan', 'Valor con un buen segundo par'],
    x: 'Contra quienes igualan a menudo, tírate faroles muy rara vez y apuesta más por valor, incluso con par mayor y kicker débil o con un buen segundo par.',
    w: { c: 'Farolear más en cartas que asustan funciona contra jugadores cerrados que se retiran mucho, no contra quienes igualan.' },
  },
});

put('who-to-bluff', 5, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['Kc', 'Qc'], board: ['Jd', '8c', '4s', '2h', 'As'] },
  en: {
    p: 'You raised preflop and bet the flop; they called. Both checked the turn. The river is the A♠. What is their range mostly?',
    o: ['A jack, an eight or a pocket pair', 'Sets and two pairs', 'Mostly aces'],
    x: 'Most players would have bet or raised sets and two pairs by now, so their range is capped at one pair, while your raise holds many aces.',
    w: { b: 'Those strong hands would usually have bet or raised earlier.', c: 'Your preflop raise holds many aces; their calling range on this line mostly does not.' },
  },
  es: {
    p: 'Subiste antes del flop y apostaste en el flop; tu rival igualó. Ambos pasaron en el turn. El river es el A♠. ¿Qué es sobre todo su rango?',
    o: ['Una jota, un ocho o un par de mano', 'Sets y dobles pares', 'Sobre todo ases'],
    x: 'La mayoría de los jugadores ya habrían apostado o subido con sets y dobles pares, así que su rango está limitado a un solo par, mientras tu subida incluye muchos ases.',
    w: { b: 'Esas manos fuertes normalmente habrían apostado o subido antes.', c: 'Tu subida antes del flop incluye muchos ases; su rango de igualar en esta línea casi no.' },
  },
});

put('who-to-bluff', 6, {
  type: 'multi', answer: ['a', 'b', 'd'],
  en: {
    p: 'Tap every sign that your opponent’s range is capped.',
    o: ['They only called preflop', 'Called where they would raise strong', 'They raised the flop', 'Checked back when they could bet'],
    x: 'A capped range shows when they only called preflop, checked or called instead of raising strong hands, or checked back when they could have bet.',
    w: { c: 'Raising the flop shows strength, so their range is not capped.' },
  },
  es: {
    p: 'Toca cada señal de que el rango de tu rival está limitado.',
    o: ['Solo igualó antes del flop', 'Igualó donde subiría lo fuerte', 'Subió en el flop', 'Pasó detrás pudiendo apostar'],
    x: 'Un rango limitado se ve cuando solo igualó antes del flop, pasó o igualó en lugar de subir con manos fuertes, o pasó detrás cuando podía haber apostado.',
    w: { c: 'Subir en el flop muestra fuerza, así que su rango no está limitado.' },
  },
});

put('who-to-bluff', 7, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'Your range still holds strong hands and theirs mostly holds one pair. A small bet puts the most pressure on them.',
    x: 'False. A large bet puts the most pressure on a capped range of one pair, because your range can still hold the strong hands that beat it.',
  },
  es: {
    p: 'Tu rango todavía tiene manos fuertes y el suyo tiene sobre todo un solo par. Una apuesta pequeña es la que más presión le pone.',
    x: 'Falso. Una apuesta grande es la que más presión pone a un rango limitado a un solo par, porque tu rango todavía puede tener las manos fuertes que le ganan.',
  },
});

put('who-to-bluff', 8, {
  type: 'choice', answer: 'b',
  en: {
    p: 'A player has called several river bets with weak pairs. What should you check before trying to bluff them?',
    o: ['If you hold a blocker', 'If they fold similar hands', 'If the pot is big'],
    x: 'Against a frequent caller the fold you need rarely comes, so first ask whether you have seen them fold similar hands.',
    w: { a: 'Against a player who will not fold, no blocker helps.', c: 'A big pot does not make a calling station fold.' },
  },
  es: {
    p: 'Un jugador ha igualado varias apuestas en el river con pares débiles. ¿Qué debes comprobar antes de intentar un farol?',
    o: ['Si tienes un bloqueador', 'Si retira manos parecidas', 'Si el bote es grande'],
    x: 'Contra quien iguala a menudo la retirada que necesitas rara vez llega, así que primero piensa si lo has visto retirar manos parecidas.',
    w: { a: 'Contra un jugador que no se retira, ningún bloqueador sirve.', c: 'Un bote grande no hace retirarse a una calling station.' },
  },
});

// ─── Lesson 4.4.5: Decide on the river ─────────────────────────────────────
put('decide-on-the-river', 0, {
  type: 'choice', answer: 'a',
  en: {
    p: 'No more cards are coming and you face a bet. What do you compare?',
    o: ['Call price vs how often you win', 'Your outs vs their outs', 'Your stack vs theirs'],
    x: 'Compare the price of the call with how often your hand beats the hands your opponent would bet.',
    w: { b: 'On the river there are no outs left: hands are finished.', c: 'Stack sizes do not tell you how often you win at showdown.' },
  },
  es: {
    p: 'Ya no salen más cartas y te enfrentas a una apuesta. ¿Qué comparas?',
    o: ['Precio de igualar vs cuánto ganas', 'Tus outs vs sus outs', 'Tu stack vs el suyo'],
    x: 'Compara el precio de igualar con la frecuencia con la que tu mano gana a las manos con las que apostaría tu rival.',
    w: { b: 'En el river ya no quedan outs: las manos están terminadas.', c: 'El tamaño de los stacks no te dice con qué frecuencia ganas en el enfrentamiento final.' },
  },
});

put('decide-on-the-river', 1, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'On the river, a draw can still improve.',
    x: 'False: nothing more comes on the river, so your hand either wins or loses. That makes it the cleanest decision in poker.',
  },
  es: {
    p: 'En el river, un proyecto todavía puede mejorar.',
    x: 'Falso: en el river no sale nada más, así que tu mano gana o pierde. Eso la hace la decisión más limpia del póker.',
  },
});

put('decide-on-the-river', 2, {
  type: 'choice', answer: 'c',
  en: {
    p: 'River bets usually come from strong hands betting for value and missed hands bluffing. What is that range called?',
    o: ['A capped range', 'Pot control', 'A polarized range', 'A blocker'],
    x: 'Medium hands prefer to check, so river bets come from both ends: a polarized range. That is why your price matters.',
    w: { a: 'A capped range is missing its strongest hands.', b: 'Pot control is keeping a pot small with a medium hand.', d: 'A blocker is a card that removes hands from a range.' },
  },
  es: {
    p: 'Las apuestas en el river suelen venir de manos fuertes por valor y de manos falladas de farol. ¿Cómo se llama ese rango?',
    o: ['Un rango limitado', 'Control del bote', 'Un rango polarizado', 'Un bloqueador'],
    x: 'Las manos medias prefieren pasar, así que las apuestas en el river vienen de los dos extremos: un rango polarizado. Por eso importa tu precio.',
    w: { a: 'Un rango limitado no tiene sus manos más fuertes.', b: 'El control del bote es mantener pequeño un bote con una mano media.', d: 'Un bloqueador es una carta que quita manos de un rango.' },
  },
});

put('decide-on-the-river', 3, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['8d', '8c'], board: ['Ks', '8h', '5d', '2c', 'Jh'] },
  en: {
    p: 'You hold a set of eights and it is your turn to bet the river. What is your line?',
    o: ['Check to reach showdown', 'Bet a size worse hands call', 'Bluff all-in'],
    x: 'Name the bucket first: a set is a strong hand, so bet for value with a size the worse hands you beat will call.',
    w: { a: 'Checking a strong hand lets the worse hands you beat pay nothing.', c: 'You are not bluffing: you want worse hands to call.' },
  },
  es: {
    p: 'Tienes un set de ochos y te toca apostar en el river. ¿Cuál es tu línea?',
    o: ['Pasar para ir a showdown', 'Apostar un tamaño que igualen peores', 'Farol all-in'],
    x: 'Primero nombra la categoría: un set es una mano fuerte, así que apuesta por valor con un tamaño que igualen las manos peores a las que ganas.',
    w: { a: 'Pasar con una mano fuerte deja que las manos peores no paguen nada.', c: 'No es un farol: quieres que igualen manos peores.' },
  },
});

put('decide-on-the-river', 4, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['Kh', '9h'], board: ['Kc', '8d', '5s', '2h', '3c'] },
  en: {
    p: 'Close hand: top pair. Worse kings and eights would call a half-pot bet. What is your river line?',
    o: ['Thin value bet', 'Check, it is too weak', 'Bluff big'],
    x: 'With a close hand, ask whether worse hands call a third or half the pot. If yes, make a thin value bet; if not, check.',
    w: { b: 'Worse hands will call, so checking leaves value behind.', c: 'Top pair is not a bluff. You want worse hands to call.' },
  },
  es: {
    p: 'Mano ajustada: par mayor. Reyes y ochos peores igualarían medio bote. ¿Cuál es tu línea en el river?',
    o: ['Apuesta de valor ajustado', 'Pasar, es muy débil', 'Farol grande'],
    x: 'Con una mano ajustada, pregúntate si manos peores igualan un tercio o la mitad del bote. Si es así, haz una apuesta de valor ajustado; si no, pasa.',
    w: { b: 'Las manos peores igualarán, así que pasar deja valor sin cobrar.', c: 'El par mayor no es un farol. Quieres que igualen manos peores.' },
  },
});

put('decide-on-the-river', 5, {
  type: 'multi', answer: ['a', 'c', 'd'],
  en: {
    p: 'You have nothing on the river. Tap the three things that must all hold before you bluff.',
    o: ['Your story is believable', 'You have a pair to fall back on', 'This opponent folds enough', 'Your hand passes the bluff checklist'],
    x: 'Bluff only if your story is believable, this opponent folds enough and your hand passes the bluff checklist. Otherwise check and give up.',
    w: { b: 'A hand with a pair can win at showdown and should not bluff.' },
  },
  es: {
    p: 'No tienes nada en el river. Toca las tres cosas que deben cumplirse antes de farolear.',
    o: ['Tu historia es creíble', 'Tienes un par de respaldo', 'Este rival se retira lo suficiente', 'Tu mano supera la lista del farol'],
    x: 'Tírate un farol solo si tu historia es creíble, este rival se retira lo suficiente y tu mano supera la lista del farol. Si no, pasa y abandona.',
    w: { b: 'Una mano con par puede ganar en el enfrentamiento final y no debe farolear.' },
  },
});

put('decide-on-the-river', 8, {
  type: 'choice', answer: 'b',
  en: {
    p: 'Step 2, the bluffs. Which fact makes calling a river bet better?',
    o: ['Opponent is cautious, rarely bluffs', 'Many obvious draws missed', 'The river paired the board'],
    x: 'A player with many missed draws in their betting range makes the call better; a cautious player who rarely bluffs makes it worse.',
    w: { a: 'A cautious player who rarely bluffs makes the call worse.', c: 'A paired board adds full houses to their value hands, not bluffs.' },
  },
  es: {
    p: 'Paso 2, los faroles. ¿Qué hecho mejora igualar una apuesta en el river?',
    o: ['Rival prudente, rara vez farolea', 'Fallaron muchos proyectos evidentes', 'El river emparejó el tablero'],
    x: 'Un jugador con muchos proyectos fallidos en su rango de apuesta mejora la igualada; un jugador prudente que rara vez farolea la empeora.',
    w: { a: 'Un jugador prudente que rara vez farolea empeora la igualada.', c: 'Un tablero emparejado añade full house a sus manos de valor, no faroles.' },
  },
});

put('decide-on-the-river', 9, {
  type: 'truefalse', answer: 'f',
  en: {
    p: 'Facing a river bet with a bluff-catcher, raising is a good way to win more from their bluffs.',
    x: 'False. Bluffs fold to a raise and value hands call or re-raise. Call if you win more often than the price, fold if not, and raise only when worse hands can call the raise.',
  },
  es: {
    p: 'Ante una apuesta en el river con un atrapafaroles, subir es una buena forma de ganar más a sus faroles.',
    x: 'Falso. Los faroles se retiran ante una subida y las manos de valor igualan o vuelven a subir. Iguala si ganas más a menudo que el precio, retírate si no, y sube solo cuando manos peores puedan igualar la subida.',
  },
});

put('decide-on-the-river', 10, {
  type: 'scenario', answer: 'c',
  scenario: { heroCards: ['Qc', 'Jc'], board: ['Qh', '9h', '5c', '2d', '3s'], pot: 40, toCall: 20 },
  en: {
    p: 'The heart draw missed. Your opponent bets 20 into 40. How often must you win to call?',
    note: 'Pot 40, bet 20',
    o: ['20%', '33%', '25%', '50%'],
    x: 'You call 20 to make an 80-chip pot, so you need to win one time in four, 25%.',
    w: { a: 'Divide your call by the final pot after you call: 20 ÷ 80.', b: '20 ÷ 60 leaves out your own call from the final pot.', d: '50% compares the call with the pot before the bet, which is not the price.' },
  },
  es: {
    p: 'El proyecto de corazones falló. Tu rival apuesta 20 en un bote de 40. ¿Con qué frecuencia debes ganar para igualar?',
    note: 'Bote 40, apuesta 20',
    o: ['20%', '33%', '25%', '50%'],
    x: 'Igualas 20 para formar un bote de 80 fichas, así que necesitas ganar una vez de cada cuatro, el 25%.',
    w: { a: 'Divide tu igualada entre el bote final después de igualar: 20 ÷ 80.', b: '20 ÷ 60 deja fuera tu propia igualada del bote final.', d: 'El 50% compara la igualada con el bote antes de la apuesta, y ese no es el precio.' },
  },
});

put('decide-on-the-river', 11, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['Qc', 'Jc'], board: ['Qh', '9h', '5c', '2d', '3s'], pot: 40, toCall: 20 },
  en: {
    p: 'You know this player only bets the river with two pair or better. What is your play?',
    note: 'Pot 40, bet 20',
    o: ['Call', 'Fold', 'Raise'],
    x: 'If they only bet two pair or better, you cannot reach one win in four, so fold. Against many missed heart draws and bluffs, call.',
    w: { a: 'Calling needs enough missed draws and bluffs in their range to win one time in four.', c: 'Raising only gets called by the two pairs and better that beat you.' },
  },
  es: {
    p: 'Sabes que este jugador solo apuesta en el river con doble par o algo mejor. ¿Cuál es tu jugada?',
    note: 'Bote 40, apuesta 20',
    o: ['Igualar', 'Retirarte', 'Subir'],
    x: 'Si solo apuesta con doble par o mejor, no llegas a ganar una vez de cada cuatro, así que retírate. Contra muchos proyectos de corazones fallidos y faroles, iguala.',
    w: { a: 'Igualar necesita suficientes proyectos fallidos y faroles en su rango para ganar una vez de cada cuatro.', c: 'Subir solo lo igualan los dobles pares y mejores que te ganan.' },
  },
});

put('decide-on-the-river', 12, {
  type: 'choice', answer: 'd',
  en: {
    p: 'A player bets the size of the pot on the river. About how often can they bluff before calling becomes profitable for you?',
    o: ['1 in 5 (20%)', '1 in 4 (25%)', '1 in 2 (50%)', '1 in 3 (33.3%)'],
    x: 'With a pot-sized bet they can bluff about one bet in three, 33.3%; with a half-pot bet, about one in four, 25%.',
    w: { a: 'Too low for a pot-sized bet.', b: 'One in four goes with a half-pot bet.', c: 'Half is the fold rate a pot-sized bluffer needs, not the bluff share.' },
  },
  es: {
    p: 'Un jugador apuesta el tamaño del bote en el river. ¿Más o menos con qué frecuencia puede farolear antes de que igualar se vuelva rentable para ti?',
    o: ['1 de cada 5 (20%)', '1 de cada 4 (25%)', '1 de cada 2 (50%)', '1 de cada 3 (33.3%)'],
    x: 'Con una apuesta del tamaño del bote puede farolear en alrededor de una apuesta de cada tres, el 33.3%; con medio bote, una de cada cuatro, el 25%.',
    w: { a: 'Demasiado bajo para una apuesta del tamaño del bote.', b: 'Una de cada cuatro corresponde a una apuesta de medio bote.', c: 'La mitad es la retirada que necesita quien farolea con el bote, no la parte de faroles.' },
  },
});

put('decide-on-the-river', 13, {
  type: 'order', answer: ['b', 'a', 'c'],
  en: {
    p: 'A hand unfolds street by street. Put these Phase 4 skills in the order you use them.',
    o: ['Read the turn card', 'Read the flop texture', 'Run the river routine'],
    x: 'The flop comes first, so read its texture; then read the turn card; then finish with the river routine. Giving each bet a job and managing the pot apply on every street.',
  },
  es: {
    p: 'Una mano se juega calle por calle. Ordena estas habilidades de la Fase 4 según el momento en que las usas.',
    o: ['Leer la carta del turn', 'Leer la textura del flop', 'Aplicar la rutina del river'],
    x: 'Primero llega el flop, así que lee su textura; luego lee la carta del turn; y termina con la rutina del river. Dar una función a cada apuesta y controlar el bote sirven en todas las calles.',
  },
});

put('decide-on-the-river', 14, {
  type: 'scenario', answer: 'b',
  scenario: { pot: 60, toCall: 20 },
  en: {
    p: 'There are 60 chips in the middle after your opponent’s river bet. A call costs 20. How often must you win to break even?',
    o: ['1 in 3', '1 in 4', '1 in 5'],
    x: 'Your call makes the pot 80, and 20 ÷ 80 is one in four, 25%.',
    w: { a: '20 ÷ 60 forgets that your call also goes into the pot.', c: 'One in five would need a final pot of 100.' },
  },
  es: {
    p: 'Hay 60 fichas en el centro después de la apuesta de tu rival en el river. Igualar cuesta 20. ¿Con qué frecuencia debes ganar para no perder?',
    o: ['1 de cada 3', '1 de cada 4', '1 de cada 5'],
    x: 'Tu igualada deja el bote en 80, y 20 ÷ 80 es una de cada cuatro, el 25%.',
    w: { a: '20 ÷ 60 olvida que tu igualada también entra en el bote.', c: 'Una de cada cinco necesitaría un bote final de 100.' },
  },
});

// ─── Pages added in the 2026-12-10 audit ───────────────────────────────────
// Each page below used to fall back to a generated card-count or hand-rank
// question that did not test the page's idea. Every one now checks the idea
// the page teaches.

// Lesson 4.1.1
put('what-the-flop-gave-you', 0, {
  type: 'multi', answer: ['a', 'b', 'c'],
  scenario: { heroCards: ['Ac', 'Qd'], board: ['Qh', '7c', '2s'] },
  en: {
    p: 'The flop is out. Tap the three things to work out before you act.',
    o: ['What you have now', 'Which cards could improve it', 'Which stronger hands are possible', 'Who dealt the cards'],
    x: 'Compare your two cards with the flop: what you have now, which cards could improve it and which stronger hands are possible.',
    w: { d: 'The dealer does not change what your cards make with this board.' },
  },
  es: {
    p: 'El flop ya salió. Toca las tres cosas que debes averiguar antes de actuar.',
    o: ['Qué tienes ahora', 'Qué cartas podrían mejorarlo', 'Qué manos más fuertes son posibles', 'Quién repartió las cartas'],
    x: 'Compara tus dos cartas con el flop: qué tienes ahora, qué cartas podrían mejorarlo y qué manos más fuertes son posibles.',
    w: { d: 'Quién reparte no cambia lo que tus cartas forman con este tablero.' },
  },
});

put('what-the-flop-gave-you', 1, {
  type: 'choice', answer: 'a',
  en: {
    p: 'Every decision after the flop starts with one plain question. Which one?',
    o: ['What do my two cards make with this board?', 'How many chips did I win last hand?', 'Which card will come next?'],
    x: 'From here on, shared cards are showing, so every decision starts with what your two cards make with this board.',
    w: { b: 'Past hands do not change what you hold now.', c: 'Nobody knows the next card. What you hold now is what you can read.' },
  },
  es: {
    p: 'Cada decisión después del flop empieza con una pregunta sencilla. ¿Cuál?',
    o: ['¿Qué forman mis dos cartas con este tablero?', '¿Cuántas fichas gané en la mano anterior?', '¿Qué carta saldrá ahora?'],
    x: 'A partir de aquí hay cartas comunitarias a la vista, así que cada decisión empieza con lo que forman tus dos cartas con este tablero.',
    w: { b: 'Las manos pasadas no cambian lo que tienes ahora.', c: 'Nadie conoce la próxima carta. Lo que tienes ahora es lo que puedes leer.' },
  },
});

put('what-the-flop-gave-you', 6, {
  type: 'choice', answer: 'b',
  en: {
    p: 'You have named your hand and sorted it into a bucket. What does the bucket tell you?',
    o: ['Your opponent’s exact two cards', 'Roughly how big you want the pot to get', 'Which card comes on the turn'],
    x: 'Each bucket has a simple job, so it tells you roughly how big you want the pot to get.',
    w: { a: 'A bucket describes your own hand, not your opponent’s cards.', c: 'No bucket can predict the next card.' },
  },
  es: {
    p: 'Ya nombraste tu mano y la colocaste en una categoría. ¿Qué te dice la categoría?',
    o: ['Las dos cartas exactas de tu rival', 'Más o menos hasta qué tamaño quieres que crezca el bote', 'Qué carta saldrá en el turn'],
    x: 'Cada categoría tiene una tarea sencilla, así que te dice más o menos hasta qué tamaño quieres que crezca el bote.',
    w: { a: 'Una categoría describe tu propia mano, no las cartas de tu rival.', c: 'Ninguna categoría puede predecir la próxima carta.' },
  },
});

put('what-the-flop-gave-you', 10, {
  type: 'scenario', answer: 'c',
  scenario: { heroCards: ['Qc', 'Qd'], board: ['Jh', '8s', '3h', 'Th'] },
  en: {
    p: 'Your queens were an overpair on J-8-3, Bucket 2. The turn is the 10♥, a third heart. Which bucket are they in now?',
    o: ['Bucket 1, very strong', 'Bucket 2, strong one pair', 'Bucket 3, medium', 'Bucket 4, draws and nothing'],
    x: 'A third heart lets two-heart hands make a flush, and hands like 9-7 or Q-9 now make a straight, so your queens drop to Bucket 3.',
    w: { a: 'Queens are still one pair, not two pair or better.', b: 'That was true on the flop. The new card brings flushes and straights.', d: 'A pair of queens can still win at showdown, so it is not nothing.' },
  },
  es: {
    p: 'Tus damas eran un par superior en J-8-3, Categoría 2. El turn es el 10♥, un tercer corazón. ¿En qué categoría están ahora?',
    o: ['Categoría 1, muy fuerte', 'Categoría 2, un par fuerte', 'Categoría 3, media', 'Categoría 4, proyectos y nada'],
    x: 'Un tercer corazón permite color a las manos con dos corazones, y manos como 9-7 o Q-9 ya forman escalera, así que tus damas bajan a la Categoría 3.',
    w: { a: 'Las damas siguen siendo un solo par, no doble par ni algo mejor.', b: 'Eso era cierto en el flop. La nueva carta trae colores y escaleras.', d: 'Un par de damas todavía puede ganar en el enfrentamiento final, así que no es nada.' },
  },
});

// Lesson 4.1.2
put('read-the-flop', 0, {
  type: 'truefalse', answer: 't',
  scenario: { board: ['Jh', 'Th', '9c'] },
  en: {
    p: 'On this J-10-9 flop with two hearts, many turn cards can change who is ahead.',
    x: 'True. The connected ranks allow straights and straight draws, and two hearts allow flush draws, so many turns change who leads.',
  },
  es: {
    p: 'En este flop J-10-9 con dos corazones, muchas cartas del turn pueden cambiar quién va por delante.',
    x: 'Verdadero. Los valores conectados permiten escaleras y proyectos de escalera, y dos corazones permiten proyectos de color, así que muchos turns cambian quién lidera.',
  },
});

put('read-the-flop', 1, {
  type: 'scenario', answer: 'b',
  scenario: { board: ['Ks', '7d', '2c'] },
  en: {
    p: 'This flop is rainbow: three different suits. Can anyone hold a flush draw?',
    o: ['Yes, anyone with two suited cards', 'No, each suit shows only once'],
    x: 'A flush draw needs four cards of one suit. Two suited cards plus one board card of that suit make only three.',
    w: { a: 'Two suited cards plus the one board card of that suit is three cards, not four.' },
  },
  es: {
    p: 'Este flop es arcoíris: tres palos distintos. ¿Puede alguien tener un proyecto de color?',
    o: ['Sí, cualquiera con dos cartas del mismo palo', 'No, cada palo aparece solo una vez'],
    x: 'Un proyecto de color necesita cuatro cartas de un palo. Dos cartas del mismo palo más una del tablero de ese palo solo suman tres.',
    w: { a: 'Dos cartas del mismo palo más la única carta del tablero de ese palo son tres cartas, no cuatro.' },
  },
});

put('read-the-flop', 4, {
  type: 'multi', answer: ['a', 'b'],
  scenario: { board: ['Jh', 'Th', '8s'] },
  cards: { a: ['Qc', '9d'], b: ['9s', '7c'], c: ['Kd', 'Qs'], d: ['Ac', 'Ad'] },
  en: {
    p: 'On J♥ 10♥ 8♠, tap every hand that already has a straight.',
    o: ['Q-9', '9-7', 'K-Q', 'A-A'],
    x: 'Q-9 makes 8-9-10-J-Q and 9-7 makes 7-8-9-10-J. K-Q only has a straight draw, and aces are one pair.',
    w: { c: 'K-Q still needs a nine or an ace. That is a draw, not a straight yet.', d: 'Aces are one pair. On this wet flop they are in danger.' },
  },
  es: {
    p: 'En J♥ 10♥ 8♠, toca cada mano que ya tiene escalera.',
    o: ['Q-9', '9-7', 'K-Q', 'A-A'],
    x: 'Q-9 forma 8-9-10-J-Q y 9-7 forma 7-8-9-10-J. K-Q solo tiene proyecto de escalera, y los ases son un par.',
    w: { c: 'K-Q todavía necesita un nueve o un as. Es un proyecto, todavía no una escalera.', d: 'Los ases son un par. En este flop húmedo están en peligro.' },
  },
});

// Lesson 4.1.3
put('paired-and-single-suit-boards', 0, {
  type: 'choice', answer: 'a',
  cards: { a: ['Qs', 'Qd', '5c'], b: ['Kc', '8c', '3c'], c: ['Jh', '9s', '4d'] },
  en: {
    p: 'On which flop can a player already hold a full house?',
    o: ['Q-Q-5', 'K-8-3, all clubs', 'J-9-4, three suits'],
    x: 'A full house on the flop needs a pair on the board. On Q-Q-5, a player holding 5-5 already has fives full of queens.',
    w: { b: 'Three clubs make a flush possible, but with no pair on the board nobody can have a full house yet.', c: 'Three different ranks and no pair: the best possible hand here is a set.' },
  },
  es: {
    p: '¿En qué flop un jugador ya puede tener full?',
    o: ['Q-Q-5', 'K-8-3, todos tréboles', 'J-9-4, tres palos'],
    x: 'Un full en el flop necesita un par en el tablero. En Q-Q-5, un jugador con 5-5 ya tiene full de cincos con damas.',
    w: { b: 'Tres tréboles hacen posible un color, pero sin par en el tablero nadie puede tener full todavía.', c: 'Tres valores distintos y ningún par: la mejor mano posible aquí es un set.' },
  },
});

put('paired-and-single-suit-boards', 1, {
  type: 'scenario', answer: 'b',
  scenario: { board: ['Qs', 'Qd', '5c'] },
  en: {
    p: 'Two queens are on this flop. How many queens are left among the unseen cards?',
    o: ['None', 'Two', 'Four'],
    x: 'A deck has four queens. Two are on the board, so only two are unseen, which makes three queens hard for anyone to hold.',
    w: { a: 'The deck has four queens and only two are showing.', c: 'Four is the whole deck. Two of them are on the board already.' },
  },
  es: {
    p: 'Hay dos damas en este flop. ¿Cuántas damas quedan entre las cartas no vistas?',
    o: ['Ninguna', 'Dos', 'Cuatro'],
    x: 'Una baraja tiene cuatro damas. Dos están en el tablero, así que solo quedan dos sin ver, y por eso es difícil que alguien tenga tres damas.',
    w: { a: 'La baraja tiene cuatro damas y solo se ven dos.', c: 'Cuatro son todas las de la baraja. Dos ya están en el tablero.' },
  },
});

put('paired-and-single-suit-boards', 4, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['Kh', 'Kd'], board: ['Js', '8s', '4s'] },
  cards: { a: ['As', '2s'], b: ['Ac', '9s'], c: ['Qh', 'Qc'] },
  en: {
    p: 'You hold kings with no spade on a three-spade flop. Which opposing hand already beats you?',
    o: ['Any two spades', 'Exactly one spade', 'Q-Q, no spade'],
    x: 'Two spades in hand plus three on the board make a flush, which beats your kings. One spade is only a flush draw.',
    w: { b: 'One spade makes four spades: a flush draw that still needs one more spade.', c: 'Queens are a lower pair than your kings.' },
  },
  es: {
    p: 'Tienes reyes sin ninguna pica en un flop de tres picas. ¿Qué mano rival ya te gana?',
    o: ['Dos picas cualesquiera', 'Exactamente una pica', 'Q-Q sin pica'],
    x: 'Dos picas en la mano más tres en el tablero forman color, que gana a tus reyes. Una pica es solo un proyecto de color.',
    w: { b: 'Una pica suma cuatro picas: un proyecto de color que todavía necesita otra pica.', c: 'Las damas son un par más bajo que tus reyes.' },
  },
});

put('paired-and-single-suit-boards', 7, {
  type: 'choice', answer: 'a',
  scenario: { board: ['Ad', '9c', '4h'] },
  en: {
    p: 'One player raised before the flop and the other only called. Who is more likely to hold a strong ace on A-9-4?',
    o: ['The preflop raiser', 'The player who called', 'Both equally'],
    x: 'The raiser’s chart is full of A-K, A-Q, A-J and A-A. A caller would usually have re-raised their best aces, so fewer remain.',
    w: { b: 'A caller usually re-raises the best aces before the flop, so fewer strong aces are left in their range.', c: 'Their preflop actions differ, so their ranges hold different numbers of strong aces.' },
  },
  es: {
    p: 'Un jugador subió antes del flop y el otro solo igualó. ¿Quién tiene más probabilidad de tener un as fuerte en A-9-4?',
    o: ['Quien subió antes del flop', 'Quien igualó', 'Los dos por igual'],
    x: 'La tabla de quien subió está llena de A-K, A-Q, A-J y A-A. Quien igualó normalmente habría resubido sus mejores ases, así que le quedan menos.',
    w: { b: 'Quien iguala normalmente resube sus mejores ases antes del flop, así que le quedan menos ases fuertes en su rango.', c: 'Sus acciones antes del flop fueron distintas, así que sus rangos tienen cantidades distintas de ases fuertes.' },
  },
});

// Lesson 4.1.4
put('strongest-possible-hand', 0, {
  type: 'multi', answer: ['a', 'b', 'e'],
  scenario: { board: ['6h', '5s', '4c'] },
  en: {
    p: 'On 6-5-4, tap every pair of private cards that already makes a straight.',
    o: ['8-7', '7-3', 'A-A', 'K-Q', '3-2'],
    x: '8-7 makes 4 to 8, 7-3 makes 3 to 7 and 3-2 makes 2 to 6. Low connected cards can beat a big pair here.',
    w: { c: 'Aces are one pair. They do not connect with 6-5-4.', d: 'K-Q has no pair and no straight on this flop.' },
  },
  es: {
    p: 'En 6-5-4, toca cada par de cartas privadas que ya forma escalera.',
    o: ['8-7', '7-3', 'A-A', 'K-Q', '3-2'],
    x: '8-7 forma del 4 al 8, 7-3 forma del 3 al 7 y 3-2 forma del 2 al 6. Las cartas bajas conectadas pueden ganar aquí a un par alto.',
    w: { c: 'Los ases son un par. No conectan con 6-5-4.', d: 'K-Q no tiene par ni escalera en este flop.' },
  },
});

put('strongest-possible-hand', 1, {
  type: 'choice', answer: 'a',
  en: {
    p: 'You almost never know an opponent’s exact two cards. What do players call the whole group of hands they could hold?',
    o: ['A range', 'A kicker', 'An out', 'A bucket'],
    x: 'That group is a range. In Phase 3 you saw ranges as starting-hand charts: the hands a player raises or calls with from each seat.',
    w: { b: 'A kicker is the side card that breaks a tie between equal pairs.', c: 'An out is a card still to come that improves your hand.', d: 'A bucket sorts the strength of your own hand on this board.' },
  },
  es: {
    p: 'Casi nunca conoces las dos cartas exactas de un rival. ¿Cómo llaman los jugadores al grupo completo de manos que podría tener?',
    o: ['Un rango', 'Un kicker', 'Un out', 'Una categoría'],
    x: 'Ese grupo es un rango. En la Fase 3 viste los rangos como tablas de manos iniciales: las manos con las que un jugador sube o iguala desde cada asiento.',
    w: { b: 'El kicker es la carta acompañante que desempata entre pares iguales.', c: 'Un out es una carta por salir que mejora tu mano.', d: 'Una categoría clasifica la fuerza de tu propia mano en este tablero.' },
  },
});

put('strongest-possible-hand', 4, {
  type: 'choice', answer: 'b',
  scenario: { board: ['7h', '6c', '5d'] },
  en: {
    p: 'One player holds more of the very strongest hands on this board: sets, two pairs and straights. What is that called?',
    o: ['The range advantage', 'The nut advantage', 'A rainbow flop'],
    x: 'More of the very best hands is the nut advantage. The nuts means the best possible hand on the board.',
    w: { a: 'Range advantage means more good hands overall. The very best hands are the nut advantage.', c: 'Rainbow only describes three different suits on the flop.' },
  },
  es: {
    p: 'Un jugador tiene más de las manos más fuertes de este tablero: sets, dobles pares y escaleras. ¿Cómo se llama eso?',
    o: ['Ventaja de rango', 'Ventaja de manos máximas', 'Un flop arcoíris'],
    x: 'Tener más de las mejores manos es la ventaja de manos máximas. Las nuts son la mejor mano posible en el tablero.',
    w: { a: 'La ventaja de rango significa más manos buenas en general. Las mejores manos son la ventaja de manos máximas.', c: 'Arcoíris solo describe tres palos distintos en el flop.' },
  },
});

// Lesson 4.1.5
put('groups-of-hands', 0, {
  type: 'scenario', answer: 'a',
  scenario: { board: ['Ks', '7c', '2d'], note: 'The preflop raiser bets' },
  en: {
    p: 'You rarely know an opponent’s exact cards. What should you start with when they bet this flop?',
    o: ['Several plausible hands, narrowed as they act', 'One exact hand you keep all hand', 'Only the hand you would play this way'],
    x: 'Start with several plausible hands, like strong kings, other pairs and bluffs, and narrow the group each time they check, bet, call or raise.',
    w: { b: 'Fixing on one exact hand makes you stop noticing everything else they could hold.', c: 'Other players play differently from you, so keep several hands in mind.' },
  },
  es: {
    p: 'Rara vez conoces las cartas exactas de un rival. ¿Con qué debes empezar cuando apuesta en este flop?',
    o: ['Varias manos posibles, que reduces según actúa', 'Una mano exacta que mantienes toda la mano', 'Solo la mano con la que tú jugarías así'],
    x: 'Empieza con varias manos posibles, como reyes fuertes, otros pares y faroles, y reduce el grupo cada vez que pasa, apuesta, iguala o sube.',
    w: { b: 'Fijarte en una mano exacta hace que dejes de ver todo lo demás que podría tener.', c: 'Otros jugadores juegan distinto que tú, así que ten en mente varias manos.' },
  },
});

put('groups-of-hands', 1, {
  type: 'choice', answer: 'a',
  en: {
    p: 'Narrowing a range works like a funnel. What happens to the range on every street?',
    o: ['It gets narrower as each action removes hands', 'It gets wider as more cards come', 'It stays exactly the same'],
    x: 'Start with their range and remove hands as each action tells you more, so the funnel gets narrower on every street.',
    w: { b: 'New actions remove hands. They do not add hands back in.', c: 'Each check, bet, call or raise tells you something, so the range changes.' },
  },
  es: {
    p: 'Reducir un rango funciona como un embudo. ¿Qué le pasa al rango en cada calle?',
    o: ['Se estrecha porque cada acción quita manos', 'Se ensancha porque salen más cartas', 'Se queda exactamente igual'],
    x: 'Empieza con su rango y quita manos a medida que cada acción te dice más, así que el embudo se estrecha en cada calle.',
    w: { b: 'Las nuevas acciones quitan manos. No vuelven a añadirlas.', c: 'Cada pase, apuesta, igualada o subida te dice algo, así que el rango cambia.' },
  },
});

// Lesson 4.2.1
put('bet-with-a-purpose', 0, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['As', 'Qh'], board: ['Qc', '7d', '4h'] },
  en: {
    p: 'You hold ace-queen on Q-7-4 and think about betting. What should you be able to name first?',
    o: ['A weaker hand that calls, or a stronger hand that folds', 'The card that comes on the turn', 'Your opponent’s exact two cards'],
    x: 'Naming a weaker hand that might call, like a weaker queen, or a stronger hand that might fold tells you whether the bet is a value bet or a bluff.',
    w: { b: 'Nobody knows the next card. The reason for your bet is what you can name.', c: 'You rarely know exact cards. Think about which hands would call or fold.' },
  },
  es: {
    p: 'Tienes as-dama en Q-7-4 y piensas en apostar. ¿Qué deberías poder nombrar primero?',
    o: ['Una mano más débil que iguala, o una más fuerte que se retira', 'La carta que saldrá en el turn', 'Las dos cartas exactas de tu rival'],
    x: 'Nombrar una mano más débil que podría igualar, como una dama peor, o una más fuerte que podría retirarse te dice si la apuesta es de valor o un farol.',
    w: { b: 'Nadie conoce la próxima carta. El motivo de tu apuesta es lo que puedes nombrar.', c: 'Rara vez conoces las cartas exactas. Piensa en qué manos igualarían o se retirarían.' },
  },
});

put('bet-with-a-purpose', 4, {
  type: 'multi', answer: ['a', 'b'],
  en: {
    p: 'Tap the two questions to ask before every bet.',
    o: ['If they call, which worse hands call?', 'If they fold, which better hands fold?', 'Will this bet show me where I stand?', 'How much did I lose last hand?'],
    x: 'If worse hands call, bet for value. If better hands fold, a bluff can work. If you can answer neither, the bet has no purpose.',
    w: { c: 'Betting to find out where you stand costs chips, because only better hands keep playing.', d: 'Past results do not change this bet.' },
  },
  es: {
    p: 'Toca las dos preguntas que debes hacerte antes de cada apuesta.',
    o: ['Si iguala, ¿qué manos peores igualan?', 'Si se retira, ¿qué manos mejores se retiran?', '¿Me mostrará esta apuesta cómo voy?', '¿Cuánto perdí en la mano anterior?'],
    x: 'Si igualan manos peores, apuesta por valor. Si se retiran manos mejores, un farol puede funcionar. Si no puedes responder ninguna, la apuesta no tiene propósito.',
    w: { c: 'Apostar para saber cómo vas cuesta fichas, porque solo siguen jugando las manos mejores.', d: 'Los resultados pasados no cambian esta apuesta.' },
  },
});

// Lesson 4.2.2
put('small-flop-bet', 1, {
  type: 'scenario', answer: 'b',
  scenario: { pot: 60 },
  en: {
    p: 'The pot is 60 chips. How much is a half-pot bet?',
    o: ['20', '30', '40', '60'],
    x: 'Half of 60 is 30. Bets are described as a share of the pot: one third is 20, two thirds is 40 and a pot-sized bet is 60.',
    w: { a: '20 is one third of the pot.', c: '40 is two thirds of the pot.', d: '60 is a pot-sized bet.' },
  },
  es: {
    p: 'El bote es de 60 fichas. ¿Cuánto es una apuesta de medio bote?',
    o: ['20', '30', '40', '60'],
    x: 'La mitad de 60 es 30. Las apuestas se describen como fracción del bote: un tercio son 20, dos tercios son 40 y una apuesta del tamaño del bote son 60.',
    w: { a: '20 es un tercio del bote.', c: '40 son dos tercios del bote.', d: '60 es una apuesta del tamaño del bote.' },
  },
});

put('small-flop-bet', 4, {
  type: 'scenario', answer: 'a',
  scenario: { board: ['Kh', '8c', '3d'], position: 'Button' },
  en: {
    p: 'You raised on the button and the big blind called. The flop is K-8-3 in three suits. Whose range does it suit?',
    o: ['Yours, the preflop raiser', 'The big blind caller', 'Neither side'],
    x: 'It is a dry, high flop. The raiser has more strong kings and big pairs here, which is why a small bet works well.',
    w: { b: 'Low connected flops suit the caller. A dry king-high flop suits the raiser.', c: 'The raiser holds more strong kings and big pairs, so one side is ahead.' },
  },
  es: {
    p: 'Subiste desde el botón y la ciega grande igualó. El flop es K-8-3 de tres palos. ¿Al rango de quién favorece?',
    o: ['Al tuyo, quien subió antes del flop', 'Al de la ciega grande que igualó', 'A ninguno'],
    x: 'Es un flop seco y alto. Quien subió tiene aquí más reyes fuertes y pares altos, y por eso funciona bien una apuesta pequeña.',
    w: { b: 'Los flops bajos y conectados favorecen a quien iguala. Un flop seco con rey favorece a quien subió.', c: 'Quien subió tiene más reyes fuertes y pares altos, así que un lado va por delante.' },
  },
});

// Lesson 4.2.3
put('larger-bet', 0, {
  type: 'multi', answer: ['a', 'b'],
  scenario: { heroCards: ['8c', '8s'], board: ['8h', 'Kh', '2c'] },
  cards: { a: ['Kd', 'Qc'], b: ['Ah', '5h'], c: ['Ks', 'Kc'], d: ['Qs', 'Jd'] },
  en: {
    p: 'You flopped a set of eights. Tap every hand that might call a bigger bet and that you beat.',
    o: ['K-Q, top pair', 'Two hearts, a flush draw', 'K-K, a set of kings', 'Q-J, no pair'],
    x: 'A king and a heart draw can both keep calling a bigger bet, and your set beats them now. Pick a size those hands can continue against.',
    w: { c: 'A set of kings beats your set of eights.', d: 'Q-J has no pair and no draw here, so it folds to a bigger bet.' },
  },
  es: {
    p: 'Ligaste un set de ochos. Toca cada mano que podría igualar una apuesta mayor y a la que ganas.',
    o: ['K-Q, par mayor', 'Dos corazones, proyecto de color', 'K-K, set de reyes', 'Q-J, sin par'],
    x: 'Un rey y un proyecto de corazones pueden seguir igualando una apuesta mayor, y tu set les gana ahora. Elige un tamaño ante el que esas manos puedan continuar.',
    w: { c: 'Un set de reyes gana a tu set de ochos.', d: 'Q-J no tiene par ni proyecto aquí, así que se retira ante una apuesta mayor.' },
  },
});

put('larger-bet', 1, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['7h', '7s'], board: ['Qd', '9d', '7c'], pot: 40 },
  en: {
    p: 'You flopped a set of sevens on this wet flop. The pot is 40. Which play makes the draws pay more?',
    o: ['Bet 5', 'Bet 28', 'Check'],
    x: 'Many hands that call here are draws. A bet of 28, about 70% of the pot, makes them pay more to see the next card.',
    w: { a: 'A tiny bet gives every draw a cheap price to see the next card.', c: 'A check lets every draw see the next card for free.' },
  },
  es: {
    p: 'Ligaste un set de sietes en este flop húmedo. El bote es de 40. ¿Qué jugada hace pagar más a los proyectos?',
    o: ['Apostar 5', 'Apostar 28', 'Pasar'],
    x: 'Muchas manos que igualan aquí son proyectos. Una apuesta de 28, alrededor del 70% del bote, les hace pagar más por ver la siguiente carta.',
    w: { a: 'Una apuesta diminuta da a cada proyecto un precio barato para ver la siguiente carta.', c: 'Pasar deja ver la siguiente carta gratis a cada proyecto.' },
  },
});

put('larger-bet', 2, {
  type: 'choice', answer: 'b',
  en: {
    p: 'A flush draw hits on the next card about 19.1% of the time. Which bet charges it more than one card is worth?',
    o: ['One-third pot: caller needs 20%', 'Three-quarter pot: caller needs 30%'],
    x: 'Needing 30% against a 19.1% chance makes the draw overpay. The one-third-pot price of 20% is close to fair for it.',
    w: { a: '20% is close to the draw’s 19.1%, so that price is near fair, not expensive.' },
  },
  es: {
    p: 'Un proyecto de color liga en la siguiente carta alrededor del 19.1% de las veces. ¿Qué apuesta le cobra más de lo que vale una carta?',
    o: ['Un tercio del bote: quien iguala necesita el 20%', 'Tres cuartos del bote: quien iguala necesita el 30%'],
    x: 'Necesitar el 30% con un 19.1% de probabilidad hace que el proyecto pague de más. El precio del 20% con un tercio del bote es casi justo para él.',
    w: { a: 'El 20% está cerca del 19.1% del proyecto, así que ese precio es casi justo, no caro.' },
  },
});

// Lesson 4.2.4
put('check-behind', 0, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['8s', '9h'], board: ['Qc', '8h', '2s'], position: 'Acting last' },
  en: {
    p: 'You act last with middle pair, and your only opponent checks. What can you do?',
    o: ['Check to end the round, or bet', 'Call or raise their check', 'You must bet'],
    x: 'When everyone checks to you and you act last, you can check to end the betting round, or bet. A check keeps the pot small.',
    w: { b: 'Nobody has bet, so there is nothing to call or raise.', c: 'Checking is always allowed when nobody has bet.' },
  },
  es: {
    p: 'Actúas último con par medio y tu único rival pasa. ¿Qué puedes hacer?',
    o: ['Pasar para cerrar la ronda, o apostar', 'Igualar o subir su pase', 'Tienes que apostar'],
    x: 'Cuando todos te pasan y actúas último, puedes pasar para cerrar la ronda de apuestas, o apostar. Pasar mantiene el bote pequeño.',
    w: { b: 'Nadie ha apostado, así que no hay nada que igualar ni subir.', c: 'Pasar siempre está permitido cuando nadie ha apostado.' },
  },
});

put('check-behind', 1, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['Ah', 'Td'], board: ['Ks', 'Tc', '5d'], position: 'Acting last' },
  en: {
    p: 'Second pair, acting last, and your opponent checks. Which bucket is this, and what often beats betting?',
    o: ['Bucket 1: bet big every street', 'Bucket 3: check behind', 'Bucket 4: give up the pot'],
    x: 'Second pair is a medium hand, Bucket 3. Checking behind ends the round, and with a medium hand it often beats betting. It is not giving up.',
    w: { a: 'Second pair is not two pair or better. Big bets get paid mostly by better hands.', c: 'Your pair can still win at showdown. Checking behind keeps it in the hand.' },
  },
  es: {
    p: 'Segundo par, actúas último y tu rival pasa. ¿En qué categoría está y qué suele ser mejor que apostar?',
    o: ['Categoría 1: apostar fuerte en cada calle', 'Categoría 3: pasar detrás', 'Categoría 4: abandonar el bote'],
    x: 'El segundo par es una mano media, Categoría 3. Pasar detrás cierra la ronda, y con una mano media suele ser mejor que apostar. No es rendirse.',
    w: { a: 'El segundo par no es doble par ni algo mejor. Las apuestas grandes las pagan sobre todo manos mejores.', c: 'Tu par todavía puede ganar en el enfrentamiento final. Pasar detrás lo mantiene en la mano.' },
  },
});

// Lesson 4.2.5
put('several-opponents', 0, {
  type: 'multi', answer: ['a', 'b', 'c'],
  scenario: { heroCards: ['As', 'Jc'], board: ['8d', '7c', '6h'], note: 'Three opponents' },
  cards: { a: ['9s', '5s'], b: ['Td', '9c'], c: ['8s', '8h'], d: ['Kh', '2c'] },
  en: {
    p: 'You missed against three opponents. Tap every hand one of them could hold that will happily continue.',
    o: ['9-5', '10-9', '8-8', 'K-2'],
    x: '9-5 and 10-9 make straights, and 8-8 makes a set. With three opponents, the chance that someone connected keeps growing.',
    w: { d: 'K-2 missed this flop. But one miss among three players is not enough for a bluff to win.' },
  },
  es: {
    p: 'Fallaste contra tres rivales. Toca cada mano que podría tener uno de ellos y que seguirá con gusto.',
    o: ['9-5', '10-9', '8-8', 'K-2'],
    x: '9-5 y 10-9 forman escalera, y 8-8 forma un set. Con tres rivales, la probabilidad de que alguien haya conectado no deja de crecer.',
    w: { d: 'K-2 falló este flop. Pero un fallo entre tres jugadores no basta para que gane un farol.' },
  },
});

put('several-opponents', 1, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['Ah', 'Qc'], board: ['Ts', '8d', '5c'], note: 'Three opponents called' },
  en: {
    p: 'You raised with ace-queen and three players called. The flop is 10-8-5. What do you hold?',
    o: ['Ace-high, no pair', 'Top pair', 'A straight draw'],
    x: 'Neither your ace nor your queen paired, and you have no straight draw. Your ace-high hand faces three separate decisions.',
    w: { b: 'Top pair needs one of your cards to match the 10, the highest board card.', c: 'Ace-queen with 10-8-5 is not four cards in a row or one card short of a straight.' },
  },
  es: {
    p: 'Subiste con as-dama y tres jugadores igualaron. El flop es 10-8-5. ¿Qué tienes?',
    o: ['As alto, sin par', 'Par mayor', 'Un proyecto de escalera'],
    x: 'Ni tu as ni tu dama emparejaron, y no tienes proyecto de escalera. Tu mano de as alto se enfrenta a tres decisiones distintas.',
    w: { b: 'Para el par mayor una de tus cartas tiene que coincidir con el 10, la carta más alta del tablero.', c: 'As-dama con 10-8-5 no son cuatro cartas seguidas ni le falta una sola carta para la escalera.' },
  },
});

// Lesson 4.3.1
put('bet-again', 0, {
  type: 'multi', answer: ['a', 'b', 'c'],
  scenario: { heroCards: ['Ac', 'Qd'], board: ['7h', '6c', '4s'] },
  cards: { a: ['8s', '5s'], b: ['7d', '6d'], c: ['5h', '3h'], d: ['Ks', 'Jh'] },
  en: {
    p: 'Your ace-queen missed. Tap every big blind hand that connected with 7-6-4.',
    o: ['8-5', '7-6', '5-3', 'K-J'],
    x: '8-5 and 5-3 make straights and 7-6 makes two pair. Low connected flops hit the hands a caller plays, so think before betting again.',
    w: { d: 'K-J missed this flop just like your ace-queen.' },
  },
  es: {
    p: 'Tu as-dama falló. Toca cada mano de la ciega grande que conectó con 7-6-4.',
    o: ['8-5', '7-6', '5-3', 'K-J'],
    x: '8-5 y 5-3 forman escalera y 7-6 forma doble par. Los flops bajos y conectados ligan con las manos que juega quien iguala, así que piensa antes de volver a apostar.',
    w: { d: 'K-J falló este flop igual que tu as-dama.' },
  },
});

put('bet-again', 5, {
  type: 'scenario', answer: 'b',
  scenario: { heroCards: ['Ac', 'Qd'], board: ['9h', '8h', '7c'], position: 'Raiser vs big blind' },
  en: {
    p: 'First question before a c-bet: whose range does this 9-8-7 flop suit?',
    o: ['The preflop raiser', 'The big blind caller', 'Neither side'],
    x: 'Low connected flops suit the big blind, who calls with many hands that make pairs, straights and draws here. That points toward checking.',
    w: { a: 'High flops like A-K-4 suit the raiser. Low connected ones suit the caller.', c: 'The caller hits this kind of flop more, so one side is clearly ahead.' },
  },
  es: {
    p: 'Primera pregunta antes de una apuesta de continuación: ¿al rango de quién favorece este flop 9-8-7?',
    o: ['A quien subió antes del flop', 'A la ciega grande que igualó', 'A ninguno'],
    x: 'Los flops bajos y conectados favorecen a la ciega grande, que iguala con muchas manos que aquí forman pares, escaleras y proyectos. Eso apunta a pasar.',
    w: { a: 'Los flops altos como A-K-4 favorecen a quien subió. Los bajos y conectados favorecen a quien igualó.', c: 'Quien igualó liga más este tipo de flop, así que un lado va claramente por delante.' },
  },
});

// Lesson 4.3.2
put('build-a-pot', 0, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['5c', '5d'], board: ['Kh', '5h', '2s'] },
  en: {
    p: 'You flopped three fives on K-5-2 against a player who calls bets with a king. What is your plan?',
    o: ['Bet to start building the pot', 'Check every street to trap', 'Fold, a king beats you'],
    x: 'When weaker hands can call, betting gives them a price to continue. Start building the pot now, then recheck the board each round.',
    w: { b: 'Checking lets the king pay less, and free cards can bring a flush.', c: 'Three fives beat a pair of kings.' },
  },
  es: {
    p: 'Ligaste trío de cincos en K-5-2 contra un jugador que iguala apuestas con un rey. ¿Cuál es tu plan?',
    o: ['Apostar para empezar a hacer crecer el bote', 'Pasar en cada calle para tender una trampa', 'Retirarte, un rey te gana'],
    x: 'Cuando manos más débiles pueden igualar, apostar les da un precio para continuar. Empieza a hacer crecer el bote ya y vuelve a revisar el tablero en cada ronda.',
    w: { b: 'Pasar hace que el rey pague menos, y las cartas gratis pueden traer un color.', c: 'Un trío de cincos gana a un par de reyes.' },
  },
});

put('build-a-pot', 1, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['7s', '7h'], board: ['Kd', '7c', '4s'] },
  en: {
    p: 'Beginners with this set often check so they do not scare anyone away. What is that called, and is it usually right?',
    o: ['Slow-playing, usually a mistake', 'Slow-playing, always right', 'A value bet, usually right'],
    x: 'Checking a strong hand to lure opponents in is slow-playing, and it is usually a mistake: weaker hands like a king would have paid a bet.',
    w: { b: 'Slow-playing works only rarely, on very dry boards against players who bluff.', c: 'A value bet puts chips in. Checking is the opposite.' },
  },
  es: {
    p: 'Con este set, los principiantes suelen pasar para no asustar a nadie. ¿Cómo se llama eso y suele ser correcto?',
    o: ['Jugar lento, suele ser un error', 'Jugar lento, siempre es correcto', 'Una apuesta por valor, suele ser correcto'],
    x: 'Pasar con una mano fuerte para atraer a los rivales es jugar lento (slow-play), y suele ser un error: manos más débiles como un rey habrían pagado una apuesta.',
    w: { b: 'Jugar lento funciona muy pocas veces, en tableros muy secos contra jugadores que se tiran faroles.', c: 'Una apuesta por valor mete fichas. Pasar es lo contrario.' },
  },
});

// Lesson 4.3.3
put('small-river-value-bet', 0, {
  type: 'multi', answer: ['a', 'b', 'e'],
  scenario: { heroCards: ['Qh', 'Tc'], board: ['Qd', '8h', '6s', '3d', '2c'] },
  cards: { a: ['Qs', '9h'], b: ['8s', '7d'], c: ['Ac', 'Qc'], d: ['6h', '6c'], e: ['Jh', 'Jd'] },
  en: {
    p: 'You hold Q-10 on the river. Tap every hand that is worse than yours and might call a small bet.',
    o: ['Q-9', '8-7', 'A-Q', '6-6', 'J-J'],
    x: 'Q-9 has a worse kicker, 8-7 is a lower pair and J-J is a pair below the queen. Those are the hands a small river bet gets paid by.',
    w: { c: 'A-Q has a better kicker than your ten.', d: '6-6 makes three sixes, which beats your pair.' },
  },
  es: {
    p: 'Tienes Q-10 en el river. Toca cada mano peor que la tuya que podría igualar una apuesta pequeña.',
    o: ['Q-9', '8-7', 'A-Q', '6-6', 'J-J'],
    x: 'Q-9 tiene peor kicker, 8-7 es un par más bajo y J-J es un par por debajo de la dama. Esas son las manos que pagan una apuesta pequeña en el river.',
    w: { c: 'A-Q tiene mejor kicker que tu diez.', d: '6-6 forma trío de seises, que gana a tu par.' },
  },
});

put('small-river-value-bet', 1, {
  type: 'choice', answer: 'a',
  en: {
    p: 'On the river no more cards come. Which test decides a thin value bet?',
    o: ['Of the hands that call, do I beat more than half?', 'Am I sure I am ahead?', 'Will my opponent fold?'],
    x: 'If you beat more than half of the hands that would call, the bet earns chips even though a better hand sometimes calls.',
    w: { b: 'You do not need certainty. You need to beat most of the hands that call.', c: 'Folds earn nothing from a value bet. You want worse hands to call.' },
  },
  es: {
    p: 'En el river no salen más cartas. ¿Qué prueba decide una apuesta de valor ajustado?',
    o: ['De las manos que igualan, ¿le gano a más de la mitad?', '¿Estoy seguro de ir por delante?', '¿Se retirará mi rival?'],
    x: 'Si ganas a más de la mitad de las manos que igualarían, la apuesta gana fichas aunque a veces iguale una mano mejor.',
    w: { b: 'No necesitas certeza. Necesitas ganar a la mayoría de las manos que igualan.', c: 'Las retiradas no ganan nada con una apuesta de valor. Quieres que igualen manos peores.' },
  },
});

// Lesson 4.3.4
put('medium-hand-control', 0, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['Jc', '9h'], board: ['Ks', 'Jh', '6c', '2d'], position: 'Acting last' },
  en: {
    p: 'Your second pair can win at showdown. Your opponent checks the turn. What does checking behind do?',
    o: ['Keeps the pot small and shows you the river free', 'Makes their kings fold', 'Gives up the pot'],
    x: 'With a hand that can win at showdown, a check keeps the pot small and shows you the river for free. Reassess if they bet the river.',
    w: { b: 'A check never makes anyone fold.', c: 'You keep your cards and can still win at showdown.' },
  },
  es: {
    p: 'Tu segundo par puede ganar en el enfrentamiento final. Tu rival pasa en el turn. ¿Qué consigues al pasar detrás?',
    o: ['Mantener el bote pequeño y ver el river gratis', 'Que se retiren sus reyes', 'Abandonar el bote'],
    x: 'Con una mano que puede ganar en el enfrentamiento final, pasar mantiene el bote pequeño y te deja ver el river gratis. Vuelve a evaluar si apuesta en el river.',
    w: { b: 'Pasar nunca hace que nadie se retire.', c: 'Conservas tus cartas y todavía puedes ganar en el enfrentamiento final.' },
  },
});

put('medium-hand-control', 1, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['9s', '9d'], board: ['Jc', '7h', '2s'] },
  en: {
    p: 'You hold 9-9 on J-7-2, a medium hand, and bet the flop, turn and river. By the river, who is still calling?',
    o: ['Mostly better hands', 'Mostly worse hands', 'Nobody ever calls'],
    x: 'Weaker hands fold along the way, so after three bets mostly better hands are still calling. That is why a medium hand skips a betting round.',
    w: { b: 'Worse hands rarely call three bets. They fold on the flop or turn.', c: 'Jacks, two pairs and sets keep calling, and they beat you.' },
  },
  es: {
    p: 'Tienes 9-9 en J-7-2, una mano media, y apuestas en el flop, el turn y el river. Al llegar al river, ¿quién sigue igualando?',
    o: ['Sobre todo manos mejores', 'Sobre todo manos peores', 'Nadie iguala nunca'],
    x: 'Las manos más débiles se retiran por el camino, así que tras tres apuestas siguen igualando sobre todo manos mejores. Por eso una mano media se salta una ronda de apuestas.',
    w: { b: 'Las manos peores rara vez igualan tres apuestas. Se retiran en el flop o el turn.', c: 'Las jotas, los dobles pares y los sets siguen igualando, y te ganan.' },
  },
});

// Lesson 4.3.5
put('big-raise-reconsider', 0, {
  type: 'multi', answer: ['a', 'b', 'c'],
  scenario: { heroCards: ['Ac', 'Kh'], board: ['Kd', '9s', '7d', '8c'] },
  cards: { a: ['Js', 'Tc'], b: ['Th', '6h'], c: ['9h', '8h'], d: ['Ks', 'Qs'], e: ['Ah', '9c'] },
  en: {
    p: 'You hold top pair on K-9-7-8 and face a large turn raise. Tap every hand that now beats you.',
    o: ['J-10', '10-6', '9-8', 'K-Q', 'A-9'],
    x: 'J-10 and 10-6 make straights and 9-8 makes two pair. A big raise on this turn deserves a fresh look at one pair.',
    w: { d: 'K-Q is top pair with a worse kicker than your ace.', e: 'A-9 is a pair of nines, below your kings.' },
  },
  es: {
    p: 'Tienes par mayor en K-9-7-8 y te enfrentas a una subida grande en el turn. Toca cada mano que ahora te gana.',
    o: ['J-10', '10-6', '9-8', 'K-Q', 'A-9'],
    x: 'J-10 y 10-6 forman escalera y 9-8 forma doble par. Una subida grande en este turn merece volver a mirar tu único par.',
    w: { d: 'K-Q es par mayor con peor kicker que tu as.', e: 'A-9 es un par de nueves, por debajo de tus reyes.' },
  },
});

put('big-raise-reconsider', 1, {
  type: 'choice', answer: 'a',
  scenario: { heroCards: ['Ah', 'Ks'], board: ['Kd', '9c', '6s', '4d'] },
  en: {
    p: 'An opponent raises you on the turn. What does the Baluga Theorem tell you?',
    o: ['Think hard about whether one pair is still good', 'Always re-raise with top pair', 'Turn raises are usually bluffs'],
    x: 'When an opponent raises you on the turn, think hard about whether one pair is still good. Most everyday players rarely bluff-raise the turn.',
    w: { b: 'Re-raising one pair only gets called by the hands that beat you.', c: 'Far fewer players bluff-raise the turn than bluff the flop.' },
  },
  es: {
    p: 'Un rival te sube en el turn. ¿Qué te dice el teorema de Baluga?',
    o: ['Piensa bien si un solo par sigue siendo bueno', 'Vuelve a subir siempre con par mayor', 'Las subidas en el turn suelen ser faroles'],
    x: 'Cuando un rival te sube en el turn, piensa bien si un solo par sigue siendo bueno. La mayoría de los jugadores habituales rara vez suben de farol en el turn.',
    w: { b: 'Volver a subir con un solo par solo lo igualan las manos que te ganan.', c: 'Muchos menos jugadores suben de farol en el turn que los que farolean en el flop.' },
  },
});

// Lesson 4.4.1
put('read-the-turn-card', 0, {
  type: 'choice', answer: 'a',
  scenario: { board: ['Ac', '8c', '4d', 'Jc'] },
  cards: { a: ['Kc', 'Qc'], b: ['Kh', 'Qc'], c: ['Ah', 'Ad'] },
  en: {
    p: 'The turn J♣ is the third club. Which hand now has a made flush?',
    o: ['K-Q of clubs', 'K-Q, one club', 'A-A, no club'],
    x: 'Two clubs in hand plus three on the board make five. Recheck which flushes are possible whenever the turn changes the board.',
    w: { b: 'One club plus three on the board is four. A flush needs five.', c: 'Two aces with the ace on the board make three aces, a strong hand but not a flush.' },
  },
  es: {
    p: 'El J♣ del turn es el tercer trébol. ¿Qué mano tiene ya un color hecho?',
    o: ['K-Q de tréboles', 'K-Q, un trébol', 'A-A, sin trébol'],
    x: 'Dos tréboles en la mano más tres en el tablero suman cinco. Revisa qué colores son posibles cada vez que el turn cambia el tablero.',
    w: { b: 'Un trébol más tres en el tablero son cuatro. El color necesita cinco.', c: 'Dos ases con el as del tablero forman trío de ases, una mano fuerte pero no un color.' },
  },
});

put('read-the-turn-card', 1, {
  type: 'choice', answer: 'a',
  scenario: { board: ['Jc', '8s', '4d', 'Ad'] },
  en: {
    p: 'The turn card arrives and you sort it into its kind. What do you do next?',
    o: ['Sort your hand into its bucket again', 'Bet the same size as on the flop', 'Keep your flop plan no matter what'],
    x: 'A new card can change your hand’s strength, so sort your hand into its bucket again before you act.',
    w: { b: 'The size depends on your hand and the new card, not on the flop bet.', c: 'The turn can change who is ahead, so your plan may need to change.' },
  },
  es: {
    p: 'Llega la carta del turn y la clasificas por su tipo. ¿Qué haces después?',
    o: ['Vuelves a colocar tu mano en su categoría', 'Apuestas el mismo tamaño que en el flop', 'Mantienes tu plan del flop pase lo que pase'],
    x: 'Una carta nueva puede cambiar la fuerza de tu mano, así que vuelve a colocar tu mano en su categoría antes de actuar.',
    w: { b: 'El tamaño depende de tu mano y de la carta nueva, no de la apuesta del flop.', c: 'El turn puede cambiar quién va por delante, así que tu plan quizá deba cambiar.' },
  },
});

// Lesson 4.4.2
put('bluff-with-a-draw', 0, {
  type: 'choice', answer: 'a',
  scenario: { heroCards: ['Ah', '6h'], board: ['Jh', '5h', '3c', 'Ks'] },
  en: {
    p: 'You bet four hearts on the turn. You can win if they fold now, or a river heart can still complete your hand. What is this bet called?',
    o: ['A semi-bluff', 'A value bet', 'A slow-play'],
    x: 'A bet with a draw that can win by a fold now or by improving later is a semi-bluff.',
    w: { b: 'A value bet wants a worse hand to call. Right now your four hearts are behind.', c: 'A slow-play checks a strong hand. You are betting a draw.' },
  },
  es: {
    p: 'Apuestas cuatro corazones en el turn. Puedes ganar si se retira ahora, o un corazón en el river todavía puede completar tu mano. ¿Cómo se llama esta apuesta?',
    o: ['Un semi-farol', 'Una apuesta por valor', 'Jugar lento'],
    x: 'Una apuesta con un proyecto que puede ganar porque se retiren ahora o porque mejore después es un semi-farol.',
    w: { b: 'Una apuesta por valor quiere que iguale una mano peor. Ahora mismo tus cuatro corazones van por detrás.', c: 'Jugar lento es pasar con una mano fuerte. Tú estás apostando un proyecto.' },
  },
});

put('bluff-with-a-draw', 1, {
  type: 'choice', answer: 'a',
  scenario: { heroCards: ['As', 'Qs'], board: ['Ks', '7s', '4d'] },
  en: {
    p: 'How is a semi-bluff different from a pure bluff with nothing?',
    o: ['It can still improve if called', 'It always wins when called', 'It needs no fold to win now'],
    x: 'A pure bluff loses whenever it is called. A semi-bluff is behind now but can improve, usually a draw, so it has a second way to win.',
    w: { b: 'A semi-bluff is behind when called. It can improve, not win for sure.', c: 'Winning the pot right now still needs a fold. The draw is the backup.' },
  },
  es: {
    p: '¿En qué se diferencia un semi-farol de un farol puro sin nada?',
    o: ['Todavía puede mejorar si lo igualan', 'Siempre gana cuando lo igualan', 'No necesita una retirada para ganar ahora'],
    x: 'Un farol puro pierde siempre que lo igualan. Un semi-farol va por detrás ahora pero puede mejorar, normalmente un proyecto, así que tiene una segunda forma de ganar.',
    w: { b: 'Un semi-farol va por detrás cuando lo igualan. Puede mejorar, no ganar seguro.', c: 'Ganar el bote ahora mismo sigue necesitando una retirada. El proyecto es el respaldo.' },
  },
});

// Lesson 4.4.3
put('bluff-candidate', 0, {
  type: 'scenario', answer: 'a',
  scenario: { heroCards: ['8c', '7d'], board: ['Ks', '6c', '5h', '2d', 'Qh'] },
  en: {
    p: 'Neither a four nor a nine arrived, so your straight draw missed. What do you hold on the river?',
    o: ['Eight-high, no pair', 'A straight', 'A pair of eights'],
    x: 'You hold only eight-high. It cannot win by checking, so it is a bluff candidate if a better hand could fold.',
    w: { b: 'A straight needed a four or a nine. Neither came.', c: 'No eight is on the board, so your eight is unpaired.' },
  },
  es: {
    p: 'No salió ni un cuatro ni un nueve, así que tu proyecto de escalera falló. ¿Qué tienes en el river?',
    o: ['Ocho alto, sin par', 'Una escalera', 'Un par de ochos'],
    x: 'Solo tienes ocho alto. No puede ganar pasando, así que es candidata a farol si una mano mejor podría retirarse.',
    w: { b: 'La escalera necesitaba un cuatro o un nueve. No salió ninguno.', c: 'No hay ningún ocho en el tablero, así que tu ocho no está emparejado.' },
  },
});

put('bluff-candidate', 1, {
  type: 'truefalse', answer: 'f',
  scenario: { heroCards: ['As', 'Jd'], board: ['Ks', '9d', '6s', '3c', '2s'] },
  en: {
    p: 'A bluff should pass all three tests on the checklist, or you should not bluff.',
    x: 'False. The first and third tests are musts. The blocker is a bonus that makes a good bluff better, not a requirement.',
  },
  es: {
    p: 'Un farol debe superar las tres pruebas de la lista, o no deberías tirarlo.',
    x: 'Falso. La primera y la tercera prueba son obligatorias. El bloqueador es un extra que mejora un buen farol, no un requisito.',
  },
});

// Lesson 4.4.4
put('who-to-bluff', 4, {
  type: 'choice', answer: 'a',
  scenario: { board: ['Jd', '8c', '4s', '2h', 'As'] },
  en: {
    p: 'Your opponent’s earlier checks and calls make strong hands unlikely. What is a range with few strong hands at the top called?',
    o: ['A capped range', 'A dry board', 'A calling station'],
    x: 'That is a capped range. Even a solid player is a good bluff target when their range is capped.',
    w: { b: 'Dry describes the board’s cards, not an opponent’s range.', c: 'A calling station is a type of player who calls almost every bet.' },
  },
  es: {
    p: 'Los pases e igualadas anteriores de tu rival hacen poco probables las manos fuertes. ¿Cómo se llama un rango con pocas manos fuertes en la parte alta?',
    o: ['Un rango limitado', 'Un tablero seco', 'Un calling station'],
    x: 'Es un rango limitado. Incluso un jugador sólido es un buen objetivo para un farol cuando su rango está limitado.',
    w: { b: 'Seco describe las cartas del tablero, no el rango de un rival.', c: 'Un calling station es un tipo de jugador que iguala casi todas las apuestas.' },
  },
});

// Lesson 4.4.5
put('decide-on-the-river', 6, {
  type: 'choice', answer: 'a',
  scenario: { heroCards: ['Qc', 'Jc'], board: ['Qh', '9h', '5c', '2d', '3s'] },
  en: {
    p: 'Your hand beats your opponent’s bluffs but loses to their value bets. What is it called?',
    o: ['A bluff-catcher', 'A blocker', 'A blank'],
    x: 'A medium hand that beats bluffs but loses to value bets is a bluff-catcher. Facing a river bet with one, use the pot-odds math.',
    w: { b: 'A blocker is a card that removes hands from a range.', c: 'A blank is a turn or river card that changes nothing.' },
  },
  es: {
    p: 'Tu mano gana a los faroles de tu rival pero pierde contra sus apuestas por valor. ¿Cómo se llama?',
    o: ['Un atrapafaroles', 'Un bloqueador', 'Una carta en blanco'],
    x: 'Una mano media que gana a los faroles pero pierde contra las apuestas por valor es un atrapafaroles. Ante una apuesta en el river con una, usa las cuentas de las probabilidades del bote.',
    w: { b: 'Un bloqueador es una carta que quita manos de un rango.', c: 'Una carta en blanco es una carta del turn o del river que no cambia nada.' },
  },
});

put('decide-on-the-river', 7, {
  type: 'scenario', answer: 'b',
  scenario: { pot: 80, toCall: 40, note: 'Pot includes their 40 bet' },
  en: {
    p: 'Your opponent bets 40 into a pot of 40. You must call 40. How often must you win to break even?',
    o: ['25%', '33.3%', '50%'],
    x: 'Your call makes the pot 120, and 40 ÷ 120 is one in three, 33.3%. A pot-sized bet needs more wins than a half-pot bet.',
    w: { a: '25% is the price of a half-pot bet.', c: '40 ÷ 80 leaves your own call out of the final pot.' },
  },
  es: {
    p: 'Tu rival apuesta 40 en un bote de 40. Debes igualar 40. ¿Con qué frecuencia debes ganar para no perder?',
    o: ['25%', '33.3%', '50%'],
    x: 'Tu igualada deja el bote en 120, y 40 ÷ 120 es una de cada tres, el 33.3%. Una apuesta del tamaño del bote exige ganar más que una de medio bote.',
    w: { a: 'El 25% es el precio de una apuesta de medio bote.', c: '40 ÷ 80 deja tu propia igualada fuera del bote final.' },
  },
});

export const AUTHORED_ACTIVITIES = Object.freeze(L);
export default AUTHORED_ACTIVITIES;
