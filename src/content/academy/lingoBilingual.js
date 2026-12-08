/**
 * ZERO-TO-HERO POKER ACADEMY - BILINGUAL LINGO & QUICK REFERENCE (EN / ES / PT)
 * ===========================================================================
 * Spanish (es) and Portuguese (pt) translations for core Poker Academy lingo,
 * hand rankings, and quick-reference cheat sheet headers.
 *
 * Plain JS, zero JSX, SSR-safe. Every key in BILINGUAL_LINGO_MAP matches an
 * exact canonical slug in src/content/academy/lingo.js.
 * ===========================================================================
 */

import { getLingoBySlug } from './lingo.js';

export const SUPPORTED_ACADEMY_LANGS = Object.freeze(['en', 'es', 'pt']);

export const ACADEMY_LANG_META = Object.freeze({
  en: Object.freeze({ code: 'en', label: 'English', shortLabel: 'EN' }),
  es: Object.freeze({ code: 'es', label: 'Español', shortLabel: 'ES' }),
  pt: Object.freeze({ code: 'pt', label: 'Português', shortLabel: 'PT' }),
});

export const BILINGUAL_CHEAT_SHEET_HEADERS = Object.freeze({
  en: Object.freeze({
    title: 'Poker Quick Reference',
    handRankings: 'Hand Rankings Ladder',
    potOdds: 'Pot Odds & Outs',
    positions: 'Table Positions',
    liveRules: 'Live Casino Rules & Etiquette',
    lingoVault: 'Poker Lingo Vault',
  }),
  es: Object.freeze({
    title: 'Referencia Rápida De Póker',
    handRankings: 'Escalera De Manos',
    potOdds: 'Probabilidades Del Bote Y Outs',
    positions: 'Posiciones En La Mesa',
    liveRules: 'Reglas Y Etiqueta En Vivo',
    lingoVault: 'Diccionario De Póker',
  }),
  pt: Object.freeze({
    title: 'Guia Rápido De Poker',
    handRankings: 'Ranking De Mãos',
    potOdds: 'Pot Odds E Outs',
    positions: 'Posições Na Mesa',
    liveRules: 'Regras E Etiqueta Ao Vivo',
    lingoVault: 'Vocabulário De Poker',
  }),
});

export const BILINGUAL_HAND_RANKINGS = Object.freeze([
  {
    rank: 1,
    id: 'royal-flush',
    en: { name: 'Royal Flush', summary: 'A-K-Q-J-T All Of The Same Suit - Unbeatable Top Hand.' },
    es: { name: 'Escalera Real', summary: 'A-K-Q-J-10 Del Mismo Palo - La Mano Más Alta E Invencible.' },
    pt: { name: 'Royal Flush (Sequência Real)', summary: 'A-K-Q-J-10 Do Mesmo Naipe - A Mão Mais Forte Do Poker.' },
  },
  {
    rank: 2,
    id: 'straight-flush',
    en: { name: 'Straight Flush', summary: 'Five Consecutive Cards Sharing The Same Suit.' },
    es: { name: 'Escalera De Color', summary: 'Cinco Cartas Consecutivas Del Mismo Palo.' },
    pt: { name: 'Straight Flush', summary: 'Cinco Cartas Consecutivas Do Mesmo Naipe.' },
  },
  {
    rank: 3,
    id: 'four-of-a-kind',
    en: { name: 'Four Of A Kind (Quads)', summary: 'All Four Cards Of The Same Rank Plus One Kicker.' },
    es: { name: 'Póker (Cuatro Iguales)', summary: 'Cuatro Cartas Del Mismo Valor Más Una Carta Kicker.' },
    pt: { name: 'Quadra', summary: 'Quatro Cartas Do Mesmo Valor Mais Um Kicker.' },
  },
  {
    rank: 4,
    id: 'full-house',
    en: { name: 'Full House', summary: 'Three Of A Kind Combined With A Separate Pair.' },
    es: { name: 'Full House', summary: 'Un Trío Combinado Con Un Par Distinto.' },
    pt: { name: 'Full House', summary: 'Uma Trinca Combinada Com Um Par Diferente.' },
  },
  {
    rank: 5,
    id: 'flush',
    en: { name: 'Flush', summary: 'Any Five Cards Of The Same Suit In Any Rank Order.' },
    es: { name: 'Color', summary: 'Cinco Cartas Cualesquiera Del Mismo Palo Sin Orden Consecutivo.' },
    pt: { name: 'Flush (Cor)', summary: 'Cinco Cartas Quaisquer Do Mesmo Naipe Em Qualquer Ordem.' },
  },
  {
    rank: 6,
    id: 'straight',
    en: { name: 'Straight', summary: 'Five Consecutive Cards Across Mixed Suits.' },
    es: { name: 'Escalera', summary: 'Cinco Cartas En Orden Consecutivo De Distintos Palos.' },
    pt: { name: 'Sequência (Straight)', summary: 'Cinco Cartas Consecutivas De Naipes Mistos.' },
  },
  {
    rank: 7,
    id: 'three-of-a-kind',
    en: { name: 'Three Of A Kind (Set / Trips)', summary: 'Three Matching Rank Cards Plus Two Kickers.' },
    es: { name: 'Trío (Set / Trips)', summary: 'Tres Cartas Del Mismo Valor Más Dos Kickers.' },
    pt: { name: 'Trinca (Set / Trips)', summary: 'Três Cartas Do Mesmo Valor Mais Dois Kickers.' },
  },
  {
    rank: 8,
    id: 'two-pair',
    en: { name: 'Two Pair', summary: 'Two Distinct Pairs Plus The Highest Single Kicker.' },
    es: { name: 'Doble Par', summary: 'Dos Pares Distintos Más La Carta Kicker Más Alta.' },
    pt: { name: 'Dois Pares', summary: 'Dois Pares Diferentes Mais O Maior Kicker.' },
  },
  {
    rank: 9,
    id: 'one-pair',
    en: { name: 'One Pair', summary: 'Two Cards Of Equal Rank Plus Three Side Kickers.' },
    es: { name: 'Un Par', summary: 'Dos Cartas Del Mismo Valor Más Tres Kickers.' },
    pt: { name: 'Um Par', summary: 'Duas Cartas Do Mesmo Valor Mais Três Kickers.' },
  },
  {
    rank: 10,
    id: 'high-card',
    en: { name: 'High Card', summary: 'No Pair Or Made Hand - Highest Unpaired Card Plays.' },
    es: { name: 'Carta Alta', summary: 'Sin Par Ni Jugada Hecha - Gana La Carta Más Alta.' },
    pt: { name: 'Carta Alta', summary: 'Sem Par Ou Combinação - Vale A Carta Mais Alta.' },
  },
]);

export const BILINGUAL_LINGO_MAP = Object.freeze({
  "rank": { es: { label: "Valor", shortDef: "Valor de la carta, del dos al as. El nueve de picas y el nueve de corazones tienen el mismo valor." } },
  "suit": { es: { label: "Palo", shortDef: "Cada uno de los cuatro grupos de cartas: corazones, diamantes, tréboles y picas." } },
  "position": { es: { label: "Posición", shortDef: "Tu lugar en el orden de actuación respecto al botón. Actuar después permite ver lo que hacen los demás." } },
  "suited-gapper": { es: { label: "Cartas del mismo palo con hueco", shortDef: "Dos cartas del mismo palo con valores intermedios que faltan. Entre el 9 y el 7 de corazones falta el 8." } },
  "wheel": { es: { label: "Escalera al cinco", shortDef: "La escalera A-2-3-4-5. El as vale uno y el cinco es su carta más alta." } },
  "combo": { es: { label: "Combinación", shortDef: "Una forma concreta de recibir una mano, con los palos especificados." } },
  "monster-hand": { es: { label: "Mano muy fuerte", shortDef: "Una mano especialmente fuerte para la situación, como dos ases antes del flop." } },
  "rag": { es: { label: "Carta de poco valor", shortDef: "Nombre informal para una carta débil o una mano inicial de poco potencial." } },
  "straddle": { es: { label: "Apuesta ciega voluntaria", shortDef: "Apuesta adicional hecha antes de ver las cartas. La sala determina su tamaño y el orden de actuación." } },
  "float": { es: { label: "Pagar para apostar después", shortDef: "Pagar una apuesta con la intención de ganar el bote en una calle posterior si el rival muestra debilidad." } },
  "probe-bet": { es: { label: "Apuesta de sondeo", shortDef: "Apuesta en el turn o el river, fuera de posición, después de que el rival con la iniciativa pasara detrás en la calle anterior." } },
  "barrel": { es: { label: "Apuesta en calles sucesivas", shortDef: "Seguir apostando en la siguiente calle tras haber apostado en la anterior." } },
  "thin-value-bet": { es: { label: "Apuesta de valor ajustado", shortDef: "Apuesta por valor cuando esperas ganar por poco más de la mitad de las veces que te paguen." } },
  "slow-play": { es: { label: "Jugar despacio una mano fuerte", shortDef: "Pasar o pagar con una mano fuerte para inducir apuestas o dejar que el rival mejore." } },
  "overbet": { es: { label: "Apuesta superior al bote", shortDef: "Apuesta que supera el tamaño del bote existente." } },
  "block-bet": { es: { label: "Apuesta de bloqueo", shortDef: "Apuesta pequeña, normalmente fuera de posición, para fijar un precio bajo. El rival aún puede subir." } },
  "fold-equity": { es: { label: "Valor de provocar un abandono", shortDef: "Parte del valor de una apuesta que procede de la posibilidad de que el rival se retire." } },
  "check-back": { es: { label: "Pasar detrás", shortDef: "Pasar después de que todos los jugadores anteriores hayan pasado, cerrando la ronda." } },
  "two-tone-board": { es: { label: "Mesa con dos palos", shortDef: "Flop en el que dos cartas son del mismo palo y la tercera es de otro." } },
  "brick": { es: { label: "Carta intrascendente", shortDef: "Carta comunitaria que difícilmente mejora las manos o los proyectos más probables." } },
  "scare-card": { es: { label: "Carta amenazante", shortDef: "Carta que puede completar una mano fuerte y hace que el rival reconsidere la fuerza de la suya." } },
  "cooler": { es: { label: "Choque entre dos manos fuertes", shortDef: "Choque entre dos manos tan fuertes que perder un bote grande suele ser difícil de evitar incluso jugando bien." } },
  "bad-beat": { es: { label: "Derrota improbable", shortDef: "Perder una mano en la que se tenía una clara ventaja antes de que salieran las últimas cartas." } },
  "suckout": { es: { label: "Remontada improbable", shortDef: "Ganar tras ir por detrás gracias a una de las últimas cartas comunitarias." } },
  "counterfeited": { es: { label: "Mano devaluada por la mesa", shortDef: "Una carta comunitaria reduce la ventaja de tu combinación, por ejemplo al formar una pareja superior en la mesa." } },
  "backdoor-draw": { es: { label: "Proyecto de dos cartas consecutivas", shortDef: "Proyecto que necesita ayuda tanto en el turn como en el river para completarse." } },
  "maniac": { es: { label: "Jugador extremadamente agresivo", shortDef: "Jugador que entra en muchas manos y apuesta o sube con mucha frecuencia." } },
  "rock": { es: { label: "Jugador muy conservador", shortDef: "Jugador que participa en pocas manos y suele mostrar fuerza cuando apuesta." } },
  "fish": { es: { label: "Jugador recreativo", shortDef: "Expresión informal para un rival poco experimentado. Describe conductas concretas al analizar una mano." } },
  "shark": { es: { label: "Jugador experimentado", shortDef: "Nombre informal para un jugador hábil que identifica y aprovecha errores habituales." } },
  "hero": { es: { label: "Protagonista de la mano", shortDef: "Jugador cuya decisión se analiza en el ejemplo." } },
  "villain": { es: { label: "Rival en la mano", shortDef: "Oponente del jugador cuya decisión se analiza." } },
  "vpip": { es: { label: "Participación voluntaria en el bote", shortDef: "Porcentaje de manos en las que un jugador invierte fichas voluntariamente antes del flop. Las ciegas obligatorias por sí solas no cuentan." } },
  "capped-range": { es: { label: "Rango limitado", shortDef: "Conjunto de manos que, por la acción anterior, rara vez incluye las combinaciones más fuertes." } },
  "show-one-show-all": { es: { label: "Si enseñas a uno, enseñas a todos", shortDef: "Cuando muestras cartas a otro jugador, las reglas de la sala pueden dar al resto el mismo derecho a verlas." } },
  "one-player-to-a-hand": { es: { label: "Una mano, un jugador", shortDef: "Cada participante decide por sí mismo. Los demás deben evitar aconsejarle durante la mano." } },
  "splashing-the-pot": { es: { label: "Arrojar fichas al bote", shortDef: "Lanzar fichas directamente al centro impidiendo comprobar con claridad el importe apostado." } },
  "rabbit-hunting": { es: { label: "Ver las cartas que habrían salido", shortDef: "Pedir ver cartas comunitarias sin repartir después de terminar la mano. Muchas salas lo prohíben." } },
  "dont-tap-the-glass": { es: { label: "Respeta a los jugadores recreativos", shortDef: "Consejo para evitar burlarse de las decisiones de otros jugadores o criticarlas en la mesa." } },
  "odd-chip-rule": { es: { label: "Regla de la ficha sobrante", shortDef: "Norma de la sala que asigna la ficha indivisible cuando dos o más ganadores reparten un bote." } },
  "burn-card": { es: { label: "Carta quemada", shortDef: "Carta que el crupier aparta boca abajo antes del flop, del turn o del river." } },
  "big-chips-in-front": { es: { label: "Fichas grandes a la vista", shortDef: "Colocar las fichas de mayor valor delante o encima de las demás para que los jugadores puedan estimar cuánto tienes." } },
  "chop-the-blinds": { es: { label: "Repartir las ciegas", shortDef: "En algunas partidas de efectivo, si todos se retiran hasta las ciegas, ambos jugadores pueden acordar recuperar lo apostado y dar por terminada la mano." } },
  "sng": { es: { label: "Torneo Sit & Go", shortDef: "Torneo que comienza cuando se ocupa el número requerido de plazas." } },
  "rake": { es: { label: "Comisión de la sala", shortDef: "Comisión de la sala. En una partida de efectivo suele descontarse del bote o cobrarse por tiempo." } },
  "waitlist": { es: { label: "Lista de espera", shortDef: "Registro de jugadores que esperan un asiento en una partida." } },
  "must-move-table": { es: { label: "Mesa de traslado obligatorio", shortDef: "Mesa desde la que la sala traslada jugadores a la partida principal cuando se liberan plazas." } },
  "color-up": { es: { label: "Cambio a fichas de mayor valor", shortDef: "Canjear fichas pequeñas por otras de mayor valor. En torneos sirve para retirar denominaciones que ya no se usan." } },
  "run-it-twice": { es: { label: "Repartir dos veces", shortDef: "Si ya no queda acción y la sala lo permite, los jugadores pueden acordar repartir dos veces las cartas comunitarias pendientes. Cada reparto decide la mitad del bote." } },
  "bomb-pot": { es: { label: "Bote con aportación de todos", shortDef: "Variante en la que todos aportan una cantidad acordada antes del reparto y la acción suele empezar en el flop." } },
  "time-bank": { es: { label: "Reserva de tiempo", shortDef: "Tiempo adicional disponible para tomar una decisión después de agotarse el plazo ordinario." } },
  "six-max": { es: { label: "Mesa de seis frente a mesa completa", shortDef: "Una mesa de seis admite hasta seis jugadores. Una mesa completa suele tener nueve asientos." } },
  "buy-in": { es: { label: "Entrada y recarga", shortDef: "La entrada es lo que aportas para jugar. En una partida de efectivo puedes añadir fichas dentro de los límites de la sala." } },
  "play-credit": { es: { label: "Póker con créditos de juego", shortDef: "Partida del club en la que se juega con créditos virtuales de la plataforma, sin apuestas de dinero real." } },
  "table-balancing": { es: { label: "Equilibrio de mesas", shortDef: "Trasladar jugadores entre mesas de un torneo para mantener tamaños de mesa similares." } },
  "bad-beat-jackpot": { es: { label: "Premio por una derrota excepcional", shortDef: "Premio promocional cuando una mano fuerte pierde cumpliendo los requisitos concretos de la sala." } },
  "reverse-implied-odds": { es: { label: "Probabilidades implícitas inversas", shortDef: "Pérdidas futuras que puedes sufrir si mejoras tu mano y aun así un rival tiene una mejor." } },
  "expected-value": { es: { label: "Valor esperado", shortDef: "Resultado medio de una decisión al ponderar cada ganancia o pérdida por su probabilidad." } },
  "board-texture": { es: { label: "Textura de la mesa", shortDef: "Relación entre valores y palos de las cartas comunitarias y los proyectos que permiten." } },
  "range-advantage": { es: { label: "Ventaja de rango", shortDef: "Un conjunto de manos tiene más fuerza o equidad media que el rango del rival en esa mesa." } },
  "nut-advantage": { es: { label: "Ventaja de manos máximas", shortDef: "Un jugador tiene mayor proporción de las mejores manos posibles dentro de su rango." } },
  "polarized-range": { es: { label: "Rango polarizado", shortDef: "Rango compuesto principalmente por manos muy fuertes y faroles, con pocas manos intermedias." } },
  "linear-range": { es: { label: "Rango lineal", shortDef: "Selección continua que empieza por las mejores manos e incluye otras progresivamente más débiles." } },
  "geometric-sizing": { es: { label: "Tamaño geométrico de apuesta", shortDef: "Apostar el mismo porcentaje del bote en cada calle restante, de modo que la apuesta final permita ir all-in en el river." } },
  "under-defense": { es: { label: "Defensa insuficiente", shortDef: "Retirarse con demasiada frecuencia ante ciertas apuestas, dando al rival faroles rentables." } },
  "trap": { es: { label: "Trampa con una mano fuerte", shortDef: "Ocultar la fuerza de una mano para inducir al rival a apostar o subir." } },
  "sizing-tell": { es: { label: "Indicio por tamaño de apuesta", shortDef: "Patrón repetido en las cantidades apostadas que puede revelar información sobre la mano de un jugador." } },
  "exploitative-play": { es: { label: "Juego explotador", shortDef: "Ajustar tu estrategia para aprovechar errores concretos y repetidos de un rival." } },
  "nash-equilibrium": { es: { label: "Equilibrio de Nash", shortDef: "Conjunto de estrategias en el que ningún jugador aumenta su valor esperado cambiando solo su propia estrategia." } },

  // ─── Hand Notation & Hand Strength ───────────────────────────────────────
  suited: {
    es: { label: 'Del Mismo Palo (Suited)', shortDef: 'Dos cartas iniciales que comparten el mismo palo, escritas con "s" como AKs.' },
    pt: { label: 'Do Mesmo Naipe (Suited)', shortDef: 'Duas cartas iniciais do mesmo naipe, escritas com "s" como AKs.' },
  },
  offsuit: {
    es: { label: 'Distinto Palo (Offsuit)', shortDef: 'Dos cartas iniciales de palos diferentes, escritas con "o" como AKo.' },
    pt: { label: 'Naipes Diferentes (Offsuit)', shortDef: 'Duas cartas iniciais de naipes diferentes, escritas com "o" como AKo.' },
  },
  'pocket-pair': {
    es: { label: 'Par De Mano (Pocket Pair)', shortDef: 'Dos cartas iniciales del mismo valor, desde 22 hasta AA.' },
    pt: { label: 'Par Na Mão (Pocket Pair)', shortDef: 'Duas cartas iniciais do mesmo valor, de 22 até AA.' },
  },
  broadway: {
    es: { label: 'Broadway', shortDef: 'Cartas del 10 al As (T, J, Q, K, A) o la escalera más alta A-K-Q-J-T.' },
    pt: { label: 'Broadway', shortDef: 'Cartas do 10 ao Ás (T, J, Q, K, A) ou a maior sequência A-K-Q-J-T.' },
  },
  'suited-connector': {
    es: { label: 'Conectores Del Mismo Palo', shortDef: 'Dos cartas consecutivas del mismo palo, como 87s, ideales para color y escalera.' },
    pt: { label: 'Conectores Do Mesmo Naipe', shortDef: 'Duas cartas consecutivas do mesmo naipe, como 87s, ótimas para sequências e flushes.' },
  },
  kicker: {
    es: { label: 'Kicker (Desempate)', shortDef: 'Carta lateral sin emparejar que decide el ganador cuando dos jugadores empatan jugada.' },
    pt: { label: 'Kicker (Desempate)', shortDef: 'Carta lateral que define o vencedor quando dois jogadores empatam a mão principal.' },
  },
  'the-nuts': {
    es: { label: 'Las Nuts (La Mejor Mano Posible)', shortDef: 'La combinación de cinco cartas absolutamente invencible según la mesa actual.' },
    pt: { label: 'Nuts (A Melhor Mão Possível)', shortDef: 'A combinação de cinco cartas absolutamente imbatível para o bordo atual.' },
  },
  set: {
    es: { label: 'Set (Trío Oculto)', shortDef: 'Trío formado con un par de mano más una carta coincidente en la mesa.' },
    pt: { label: 'Set (Trinca Oculta)', shortDef: 'Trinca feita com um par na mão mais uma carta igual no bordo.' },
  },
  trips: {
    es: { label: 'Trips (Trío Con Par En Mesa)', shortDef: 'Trío formado con una carta en mano y un par visible en las cartas comunitarias.' },
    pt: { label: 'Trips (Trinca Com Par No Bordo)', shortDef: 'Trinca feita com uma carta na mão e um par já aberto no bordo.' },
  },
  overpair: {
    es: { label: 'Overpair (Par Superior)', shortDef: 'Par de mano más alto que todas las cartas comunitarias de la mesa.' },
    pt: { label: 'Overpair (Par Acima Do Bordo)', shortDef: 'Par na mão mais alto do que todas as cartas abertas na mesa.' },
  },
  'top-pair-top-kicker': {
    es: { label: 'Par Mayor Con Mejor Kicker (TPTK)', shortDef: 'Emparejar la carta más alta de la mesa con el mejor kicker posible.' },
    pt: { label: 'Top Pair Top Kicker (TPTK)', shortDef: 'Acertar o maior par do bordo segurando o maior kicker disponível.' },
  },
  blocker: {
    es: { label: 'Bloqueador (Blocker)', shortDef: 'Carta en tu mano que reduce las combinaciones fuertes que puede tener tu rival.' },
    pt: { label: 'Bloqueador (Blocker)', shortDef: 'Carta na sua mão que diminui as combinações fortes que o oponente pode ter.' },
  },

  // ─── Positions & Preflop Actions ─────────────────────────────────────────
  'small-blind': {
    es: { label: 'Ciega Pequeña (SB)', shortDef: 'Apuesta obligatoria de medio tamaño puesta a la izquierda inmediata del Botón.' },
    pt: { label: 'Small Blind (SB)', shortDef: 'Aposta obrigatória menor colocada imediatamente à esquerda do Botão.' },
  },
  'big-blind': {
    es: { label: 'Ciega Grande (BB)', shortDef: 'Apuesta obligatoria completa dos asientos a la izquierda del Botón; unidad base del stack.' },
    pt: { label: 'Big Blind (BB)', shortDef: 'Aposta obrigatória cheia dois assentos à esquerda do Botão; unidade padrão de fichas.' },
  },
  blinds: {
    es: { label: 'Ciegas (Blinds)', shortDef: 'Apuestas forzadas previas al reparto que garantizan fichas en disputa en cada mano.' },
    pt: { label: 'Blinds', shortDef: 'Apostas forçadas antes das cartas serem distribuídas para criar ação em toda mão.' },
  },
  ante: {
    es: { label: 'Ante (Big Blind Ante)', shortDef: 'Aporte obligatorio adicional en torneos; hoy suele pagarlo la Ciega Grande por toda la mesa.' },
    pt: { label: 'Ante (Big Blind Ante)', shortDef: 'Contribuição forçada extra em torneios; hoje paga pelo Big Blind em nome da mesa.' },
  },
  'dealer-button': {
    es: { label: 'Botón Del Repartidor (BTN)', shortDef: 'La mejor posición de la mesa: actúa al final en flop, turn y river con información completa.' },
    pt: { label: 'Botão Do Dealer (BTN)', shortDef: 'A posição mais lucrativa da mesa: age por último em todas as ruas pós-flop.' },
  },
  'under-the-gun': {
    es: { label: 'Under The Gun (UTG)', shortDef: 'Primer asiento en hablar preflop, a la izquierda de la Ciega Grande; exige rango cerrado.' },
    pt: { label: 'Under The Gun (UTG)', shortDef: 'Primeiro jogador a agir pré-flop, à esquerda do Big Blind; exige seleção rígida de mãos.' },
  },
  hijack: {
    es: { label: 'Hijack (HJ)', shortDef: 'Asiento situado dos puestos a la derecha del Botón, entrada a las posiciones tardías.' },
    pt: { label: 'Hijack (HJ)', shortDef: 'Assento duas posições à direita do Botão, marcando a transição para posições finais.' },
  },
  cutoff: {
    es: { label: 'Cutoff (CO)', shortDef: 'Asiento justo a la derecha del Botón: segunda mejor posición de toda la mesa.' },
    pt: { label: 'Cutoff (CO)', shortDef: 'Assento imediatamente à direita do Botão: segunda melhor posição da mesa.' },
  },
  limp: {
    es: { label: 'Limpear (Limp)', shortDef: 'Entrar al bote preflop solo igualando la Ciega Grande en lugar de subir.' },
    pt: { label: 'Dar Limp', shortDef: 'Entrar na mão pré-flop apenas pagando o Big Blind em vez de aumentar.' },
  },
  rfi: {
    es: { label: 'Abrir Subiendo (RFI)', shortDef: 'Ser el primer jugador en entrar voluntariamente al bote preflop mediante una subida.' },
    pt: { label: 'Raise First In (RFI)', shortDef: 'Ser o primeiro jogador a entrar voluntariamente no pote pré-flop com um aumento.' },
  },
  '3-bet': {
    es: { label: '3-Bet (Resubida)', shortDef: 'Primera resubida preflop sobre una apertura inicial, o cualquier resubida postflop.' },
    pt: { label: '3-Bet (Reaumento)', shortDef: 'Primeiro reaumento pré-flop sobre um raise inicial, ou reaumento pós-flop.' },
  },
  '4-bet': {
    es: { label: '4-Bet', shortDef: 'Resubida frente a un 3-bet; representa manos muy fuertes o faroles con bloqueadores.' },
    pt: { label: '4-Bet', shortDef: 'Reaumento contra uma 3-bet; geralmente indica mãos premium ou blefes com blockers.' },
  },
  'cold-call': {
    es: { label: 'Pagar En Frío (Cold Call)', shortDef: 'Igualar una subida o 3-bet sin haber invertido fichas voluntarias previas en esa calle.' },
    pt: { label: 'Cold Call', shortDef: 'Pagar um aumento ou 3-bet sem ter colocado fichas voluntariamente antes naquela rua.' },
  },
  squeeze: {
    es: { label: 'Squeeze', shortDef: 'Hacer un 3-bet grande tras una apertura y uno o más pagos para presionar el dinero muerto.' },
    pt: { label: 'Squeeze', shortDef: 'Aplicar uma 3-bet maior após um raise e um ou mais calls para pressionar o dinheiro morto.' },
  },
  'isolation-raise': {
    es: { label: 'Subida De Aislamiento (Iso)', shortDef: 'Subir sobre uno o más limpers para jugar mano a mano contra un rango más débil.' },
    pt: { label: 'Raise De Isolamento (Iso)', shortDef: 'Aumentar sobre limpers para isolar um oponente mais fraco, de preferência em posição.' },
  },
  'all-in': {
    es: { label: 'All-In (Resto)', shortDef: 'Apostar todas las fichas restantes de tu stack en una sola jugada.' },
    pt: { label: 'All-In', shortDef: 'Colocar todas as suas fichas restantes em jogo na mão.' },
  },
  'min-raise': {
    es: { label: 'Subida Mínima (Min-Raise)', shortDef: 'La subida legal más pequeña: debe sumar al menos el incremento exacto de la apuesta anterior.' },
    pt: { label: 'Aumento Mínimo (Min-Raise)', shortDef: 'O menor aumento legal: deve somar pelo menos o incremento exato da aposta anterior.' },
  },
  range: {
    es: { label: 'Rango (Range)', shortDef: 'Conjunto completo de manos posibles que un jugador puede tener en una situación concreta.' },
    pt: { label: 'Range (Leque De Mãos)', shortDef: 'Conjunto completo de mãos que um jogador pode logicamente segurar em um cenário.' },
  },

  // ─── Postflop Actions & Math ─────────────────────────────────────────────
  'c-bet': {
    es: { label: 'Apuesta De Continuación (C-Bet)', shortDef: 'Apuesta en el flop hecha por quien llevó la iniciativa agresiva preflop.' },
    pt: { label: 'Continuation Bet (C-Bet)', shortDef: 'Aposta no flop feita pelo jogador que foi o último agressor pré-flop.' },
  },
  'check-raise': {
    es: { label: 'Check-Raise (Pasar Y Subir)', shortDef: 'Pasar primero en tu turno y luego subir cuando otro jugador apuesta en la misma calle.' },
    pt: { label: 'Check-Raise', shortDef: 'Dar check primeiro e depois aumentar quando o adversário aposta na mesma rua.' },
  },
  'donk-bet': {
    es: { label: 'Donk Bet', shortDef: 'Apostar primero fuera de posición contra el agresor preflop en lugar de pasar hacia él.' },
    pt: { label: 'Donk Bet', shortDef: 'Apostar primeiro fora de posição contra o agressor pré-flop em vez de dar check.' },
  },
  'value-bet': {
    es: { label: 'Apuesta Por Valor (Value Bet)', shortDef: 'Apuesta con una mano fuerte buscando que peores manos paguen y aumenten tu ganancia.' },
    pt: { label: 'Aposta Por Valor (Value Bet)', shortDef: 'Aposta feita com mão forte esperando ser paga por mãos piores.' },
  },
  bluff: {
    es: { label: 'Farol Puro (Bluff)', shortDef: 'Apostar o subir con una mano débil buscando que el rival tire una mano mejor.' },
    pt: { label: 'Blefe Puro (Bluff)', shortDef: 'Apostar ou aumentar com mão fraca para fazer o adversário largar mãos melhores.' },
  },
  'semi-bluff': {
    es: { label: 'Semi-Farol (Semi-Bluff)', shortDef: 'Apostar con un proyecto de color o escalera: ganas si el rival tira o si completas tu jugada.' },
    pt: { label: 'Semi-Blefe (Semi-Bluff)', shortDef: 'Apostar com um draw forte: você ganha se o oponente desistir ou se acertar o bordo.' },
  },
  'pot-control': {
    es: { label: 'Control Del Bote (Pot Control)', shortDef: 'Mantener el bote pequeño con manos medias pasando o apostando moderado hasta el showdown.' },
    pt: { label: 'Controle De Pote (Pot Control)', shortDef: 'Manter o pote sob controle com mãos médias dando check ou apostando menor.' },
  },
  'in-position': {
    es: { label: 'En Posición (IP)', shortDef: 'Actuar después de tu rival postflop, viendo su acción antes de decidir.' },
    pt: { label: 'Em Posição (IP)', shortDef: 'Agir depois do adversário pós-flop, tendo informação completa antes de decidir.' },
  },
  'out-of-position': {
    es: { label: 'Fuera De Posición (OOP)', shortDef: 'Actuar antes que tu rival postflop, tomando decisiones con menos información.' },
    pt: { label: 'Fora De Posição (OOP)', shortDef: 'Agir antes do adversário pós-flop, decidindo sem ver a ação dele.' },
  },
  'pot-odds': {
    es: { label: 'Probabilidades Del Bote (Pot Odds)', shortDef: 'Relación entre lo que cuesta pagar y el bote total final: indica la equidad mínima necesaria.' },
    pt: { label: 'Pot Odds', shortDef: 'Proporção entre o valor do call e o pote final: mostra a equidade mínima para pagar.' },
  },
  'implied-odds': {
    es: { label: 'Probabilidades Implícitas', shortDef: 'Fichas extra que esperas ganar en calles futuras después de completar un proyecto oculto.' },
    pt: { label: 'Implied Odds (Odds Implícitas)', shortDef: 'Fichas extras que você espera ganhar nas ruas seguintes após acertar um draw ou set.' },
  },
  outs: {
    es: { label: 'Outs (Cartas Salvadoras)', shortDef: 'Cartas restantes en la baraja que completan tu proyecto y te dan la mejor mano.' },
    pt: { label: 'Outs', shortDef: 'Cartas restantes no baralho que melhoram seu draw para uma mão vencedora.' },
  },
  equity: {
    es: { label: 'Equidad (Equity)', shortDef: 'Tu porcentaje estadístico del bote si todas las cartas comunitarias se repartieran al final.' },
    pt: { label: 'Equidade (Equity)', shortDef: 'Sua porcentagem esperada do pote caso a mão vá até o showdown.' },
  },
  spr: {
    es: { label: 'SPR (Relación Stack-Bote)', shortDef: 'Stack efectivo dividido por el bote del flop; SPR bajo compromete pares altos con facilidad.' },
    pt: { label: 'SPR (Stack-To-Pot Ratio)', shortDef: 'Stack efetivo dividido pelo pote no flop; SPR baixo facilita ir all-in com top pair.' },
  },
  mdf: {
    es: { label: 'MDF (Frecuencia Mínima De Defensa)', shortDef: 'Porcentaje base de tu rango que debes defender frente a una apuesta para evitar faroles automáticos.' },
    pt: { label: 'MDF (Frequência Mínima De Defesa)', shortDef: 'Porcentagem mínima do seu range que deve continuar contra uma aposta para barrar blefes.' },
  },

  // ─── Board Textures & Outcomes ───────────────────────────────────────────
  flop: {
    es: { label: 'Flop', shortDef: 'Las tres primeras cartas comunitarias repartidas boca arriba en el centro de la mesa.' },
    pt: { label: 'Flop', shortDef: 'As três primeiras cartas comunitárias abertas no centro da mesa.' },
  },
  turn: {
    es: { label: 'Turn (Cuarta Calle)', shortDef: 'La cuarta carta comunitaria boca arriba tras concluir las apuestas del flop.' },
    pt: { label: 'Turn (Quarta Rua)', shortDef: 'A quarta carta comunitária revelada após a rodada de apostas do flop.' },
  },
  river: {
    es: { label: 'River (Quinta Calle)', shortDef: 'La quinta y última carta comunitaria antes de la ronda final de apuestas y el showdown.' },
    pt: { label: 'River (Quinta Rua)', shortDef: 'A quinta e última carta comunitária antes da rodada final e do showdown.' },
  },
  'rainbow-board': {
    es: { label: 'Mesa Arcoíris (Rainbow)', shortDef: 'Flop con tres palos distintos, donde nadie tiene color ni proyecto directo de color.' },
    pt: { label: 'Bordo Rainbow', shortDef: 'Flop com três naipes diferentes, impedindo flush ou flush draw direto no flop.' },
  },
  'wet-board': {
    es: { label: 'Mesa Mojada (Wet Board)', shortDef: 'Mesa muy conectada con múltiples proyectos de color y escalera que cambian la equidad.' },
    pt: { label: 'Bordo Molhado (Wet Board)', shortDef: 'Bordo bem conectado com vários draws de sequência e flush que exigem proteção.' },
  },
  'dry-board': {
    es: { label: 'Mesa Seca (Dry Board)', shortDef: 'Mesa desconectada sin proyectos evidentes donde las manos hechas mantienen ventaja.' },
    pt: { label: 'Bordo Seco (Dry Board)', shortDef: 'Bordo desconectado e sem draws fortes, ideal para c-bets pequenas e frequentes.' },
  },
  'monotone-board': {
    es: { label: 'Mesa Monotono', shortDef: 'Flop en el que las tres cartas comparten el mismo palo y ya existe color hecho posible.' },
    pt: { label: 'Bordo Monotone', shortDef: 'Flop em que todas as três cartas têm o mesmo naipe, tornando o flush já possível.' },
  },
  'paired-board': {
    es: { label: 'Mesa Emparejada', shortDef: 'Mesa con dos cartas del mismo valor donde entran en juego tríos, full houses y póker.' },
    pt: { label: 'Bordo Dobrado', shortDef: 'Bordo com duas cartas iguais que traz trincas, full houses e quadras para o jogo.' },
  },
  'split-pot': {
    es: { label: 'Bote Dividido (Split Pot)', shortDef: 'Empate exacto entre las mejores manos de cinco cartas, repartiendo el bote en partes iguales.' },
    pt: { label: 'Pote Dividido (Split Pot)', shortDef: 'Empate exato nas cinco melhores cartas, dividindo o pote igualmente entre os jogadores.' },
  },
  'side-pot': {
    es: { label: 'Bote Secundario Y Principal', shortDef: 'Cuando un jugador corto va all-in contra dos rivales profundos, las fichas extra forman un bote aparte.' },
    pt: { label: 'Pote Principal E Side Pot', shortDef: 'Quando um short stack vai all-in contra dois stacks maiores, as apostas extras vão para o side pot.' },
  },

  // ─── Player Types & Mindset ──────────────────────────────────────────────
  tag: {
    es: { label: 'TAG (Cerrado-Agresivo)', shortDef: 'Estilo ganador clásico: selecciona pocas manos fuertes y las juega con agresividad controlada.' },
    pt: { label: 'TAG (Tight-Aggressive)', shortDef: 'Estilo vencedor clássico: entra com mãos selecionadas e joga de forma agressiva.' },
  },
  lag: {
    es: { label: 'LAG (Suelto-Agresivo)', shortDef: 'Jugador que entra con un rango amplio y ejerce presión constante mediante subidas.' },
    pt: { label: 'LAG (Loose-Aggressive)', shortDef: 'Jogador que joga muitas mãos com alta agressividade e pressão pós-flop.' },
  },
  'calling-station': {
    es: { label: 'Calling Station (Pagador)', shortDef: 'Rival pasivo que paga demasiado con pares débiles: nunca le farolees, apuéstale por valor.' },
    pt: { label: 'Calling Station', shortDef: 'Oponente passivo que paga demais com mãos fracas: evite blefar e aposte muito por valor.' },
  },
  nit: {
    es: { label: 'Nit (Ultra Cerrado)', shortDef: 'Jugador extremadamente conservador que solo apuesta fuerte con manos monstruosas.' },
    pt: { label: 'Nit (Muito Tight)', shortDef: 'Jogador extremamente fechado que só coloca muitas fichas com mãos premium.' },
  },
  tilt: {
    es: { label: 'Tilt (Descontrol Emocional)', shortDef: 'Frustración o enojo que te lleva a abandonar tu estrategia y regalar fichas.' },
    pt: { label: 'Tilt', shortDef: 'Estado emocional de frustração ou raiva que leva a decisões ruins e perda de fichas.' },
  },

  // ─── Live Casino Rules & Etiquette ───────────────────────────────────────
  'one-chip-rule': {
    es: { label: 'Regla De Una Sola Ficha', shortDef: 'Lanzar una ficha grande sin anunciar "Raise" antes siempre cuenta oficialmente como PAGO (Call).' },
    pt: { label: 'Regra Da Ficha Única', shortDef: 'Colocar uma ficha de valor maior sem falar "Raise" antes é sempre julgado como CALL.' },
  },
  'string-bet': {
    es: { label: 'Apuesta En Cadena (String Bet)', shortDef: 'Movimiento ilegal de llevar fichas en varios viajes sin declarar antes el monto verbalmente.' },
    pt: { label: 'String Bet', shortDef: 'Aposta ilegal em dois movimentos sem anunciar o valor verbalmente antes de mover as fichas.' },
  },
  'verbal-is-binding': {
    es: { label: 'La Palabra Obliga (Verbal Is Binding)', shortDef: 'En tu turno, anunciar claramente "Call", "Fold" o "Raise" es vinculante de inmediato.' },
    pt: { label: 'Declaração Verbal É Obrigatória', shortDef: 'Na sua vez de agir, falar "Call", "Fold" ou "Raise" vincula sua ação imediatamente.' },
  },
  'acting-out-of-turn': {
    es: { label: 'Actuar Fuera De Turno', shortDef: 'Pasar, pagar o tirar cartas antes de que terminen los jugadores anteriores; mala etiqueta.' },
    pt: { label: 'Agir Fora De Vez', shortDef: 'Agir antes dos jogadores à sua direita concluírem; quebra de etiqueta que vaza informação.' },
  },
  'protecting-your-hand': {
    es: { label: 'Proteger Tu Mano', shortDef: 'Colocar una ficha sobre tus cartas boca abajo para que el repartidor nunca las retire por error.' },
    pt: { label: 'Proteger Suas Cartas', shortDef: 'Manter uma ficha sobre suas cartas fechadas para evitar que o dealer as recolha ao muck.' },
  },
  muck: {
    es: { label: 'Muck (Descarte)', shortDef: 'Montón de cartas descartadas; cuando tu mano toca el muck sin identificarse queda muerta.' },
    pt: { label: 'Muck (Descarte)', shortDef: 'Pilha de cartas descartadas; uma vez no muck de forma irreconhecível, sua mão está morta.' },
  },
  showdown: {
    es: { label: 'Showdown (Mostrar Cartas)', shortDef: 'Revelar las cartas al final del river: muestra primero el último agresor de esa calle.' },
    pt: { label: 'Showdown', shortDef: 'Abertura das cartas após o river: o último agressor do river mostra a mão primeiro.' },
  },
  'cards-speak': {
    es: { label: 'Las Cartas Hablan (Cards Speak)', shortDef: 'Al mostrar boca arriba, gana el valor real de la mano aunque el jugador se equivoque al leerla.' },
    pt: { label: 'As Cartas Falam (Cards Speak)', shortDef: 'No showdown, vale a força real das cartas abertas na mesa, independente do que foi falado.' },
  },
  slowroll: {
    es: { label: 'Slowroll', shortDef: 'Demorar a propósito antes de pagar o mostrar una mano ganadora obvia; falta grave de respeto.' },
    pt: { label: 'Slowroll', shortDef: 'Demorar de propósito antes de pagar ou abrir uma mão claramente vencedora; péssima etiqueta.' },
  },
  'angle-shoot': {
    es: { label: 'Angle-Shoot (Trampa De Etiqueta)', shortDef: 'Táctica poco ética que explota vacíos de reglas para engañar a rivales; llama al Floor.' },
    pt: { label: 'Angle-Shoot', shortDef: 'Manobra antiética para enganar adversários nas zonas cinzentas das regras; chame o Floor.' },
  },
  'calling-floor': {
    es: { label: 'Llamar Al Floor (Supervisor)', shortDef: 'Pausar con calma y pedir un supervisor neutral ante cualquier duda reglamentaria en mesa.' },
    pt: { label: 'Chamar O Floor', shortDef: 'Pausar educadamente e solicitar o supervisor neutro para resolver qualquer disputa de regra.' },
  },

  // ─── Formats, Tournaments & ICM ──────────────────────────────────────────
  'cash-game': {
    es: { label: 'Mesa De Cash (Ring Game)', shortDef: 'Formato con ciegas fijas donde puedes sentarte, recargar fichas o retirarte en cualquier momento.' },
    pt: { label: 'Cash Game', shortDef: 'Formato com blinds fixos onde cada ficha vale valor direto e você pode entrar ou sair quando quiser.' },
  },
  mtt: {
    es: { label: 'Torneo Multimesa (MTT)', shortDef: 'Competencia con ciegas crecientes donde todos inician con fichas iguales hasta quedar un campeón.' },
    pt: { label: 'Torneio Multimesas (MTT)', shortDef: 'Competição com blinds crescentes onde todos começam iguais até restar um único vencedor.' },
  },
  icm: {
    es: { label: 'ICM (Modelo Independiente De Fichas)', shortDef: 'Modelo matemático de torneos: cerca de premios, las fichas que pierdes valen más que las que ganas.' },
    pt: { label: 'ICM (Modelo Independente De Fichas)', shortDef: 'Modelo de torneios mostrando que na bolha e mesa final sobreviver vale mais do que fichas extras.' },
  },
  'effective-stack': {
    es: { label: 'Stack Efectivo', shortDef: 'El stack más pequeño entre dos jugadores involucrados: lo máximo que puede ganarse o perderse.' },
    pt: { label: 'Stack Efetivo', shortDef: 'O menor stack entre dois jogadores na mão: o máximo de fichas realmente em disputa.' },
  },
  variance: {
    es: { label: 'Varianza', shortDef: 'Subidas y bajadas estadísticas a corto plazo causadas por el azar de las cartas.' },
    pt: { label: 'Variância', shortDef: 'Oscilações naturais de curto prazo causadas pela aleatoriedade das cartas.' },
  },
  gto: {
    es: { label: 'GTO (Teoría De Juegos Óptima)', shortDef: 'Estrategia matemáticamente equilibrada que sirve de base sólida antes de explotar rivales.' },
    pt: { label: 'GTO (Teoria Dos Jogos Ótima)', shortDef: 'Estratégia matematicamente balanceada usada como base antes de ajustes explorativos.' },
  },
});

/**
 * Resolve a lingo term's localized label and concise definition in 'en', 'es', or 'pt'.
 * Falls back cleanly to English if the slug has no dedicated translation yet.
 */
export function getBilingualLingo(slug, lang = 'en') {
  const cleanSlug = String(slug || '').trim().toLowerCase();
  const cleanLang = SUPPORTED_ACADEMY_LANGS.includes(String(lang || '').trim().toLowerCase())
    ? String(lang).trim().toLowerCase()
    : 'en';

  const base = getLingoBySlug(cleanSlug);
  const localized = BILINGUAL_LINGO_MAP[cleanSlug]?.[cleanLang] || null;

  if (cleanLang !== 'en' && localized) {
    return {
      slug: cleanSlug,
      lang: cleanLang,
      label: localized.label,
      shortDef: localized.shortDef,
      englishTerm: base?.term || cleanSlug,
      category: base?.category || 'General',
      isTranslated: true,
    };
  }

  if (base) {
    return {
      slug: base.slug,
      lang: 'en',
      label: base.term,
      shortDef: base.shortDef,
      englishTerm: base.term,
      category: base.category,
      isTranslated: cleanLang === 'en',
    };
  }

  return null;
}
