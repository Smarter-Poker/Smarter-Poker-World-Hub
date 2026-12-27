/**
 * COURSE 2 DEMONSTRATION SCRIPTS
 * ===========================================================================
 * One short, narrated demonstration per Course 2 lesson. Each frame is a full
 * picture (rendered by renderCourse2Demos.mjs from SVG) held for `dur`
 * seconds, with one English and one Spanish caption cue. The captions are
 * also the transcript, so the words a learner reads in the transcript panel
 * are exactly the words shown under the video, and the English narration
 * (narrateCourse2Demos.py, Kokoro-82M voice af_heart) speaks each English cue
 * word for word.
 *
 * Every figure here is copied from the lesson text in
 * src/content/academy/course2/unit*.mjs, which computes it. The contract test
 * __tests__/academy-lesson-video-player.test.mjs checks that every number in
 * an English cue appears in its lesson, so a script cannot drift from the
 * lesson it demonstrates.
 *
 * Visual types: stat, cards, bars, table, formula, list. Tones are the
 * shared TONES of clipPalette.mjs (white, silver, cyan, ice, red, slate), red
 * for a loss or a warning only: no green and no yellow in a frame.
 * Cards are the four-colour card art (cardArt.mjs).
 *
 * Every English word a learner sees or hears starts with a capital: the
 * renderer Title Cases every drawn string and f() Title Cases every English
 * cue (src/lib/learn/titleCase.js, the rules of scripts/ci/check-title-case.mjs).
 * Spanish cues are left as written (Spanish work is on hold).
 * ===========================================================================
 */

import { readFileSync } from 'node:fs';
import { fitFramesToNarration } from './course2DemoTimeline.mjs';
import { titleCase } from '../../src/lib/learn/titleCase.js';

const f = (heading, visuals, en, es, dur = 4) => ({ heading, visuals, cue: { en: titleCase(en), es }, dur });

/**
 * Spoken length of every English cue, written by narrateCourse2Demos.py from
 * the Kokoro-82M recording. A frame holds for its authored `dur` or, when the
 * narration needs longer, long enough for the whole cue to be spoken inside
 * its caption window (fitFramesToNarration).
 */
export const COURSE2_DEMO_NARRATION = JSON.parse(readFileSync(new URL('./course2DemoNarration.json', import.meta.url), 'utf8'));

const AUTHORED = {
  'c2-bankroll-buy-ins': [
    f('One Buy-In = 100 Big Blinds', [{ type: 'stat', items: [
      { label: 'Big blind', value: '2' }, { label: 'One buy-in', value: '200', tone: 'cyan' },
      { label: 'Bankroll 4,000', value: '20 buy-ins', tone: 'ice' }] }],
    'Measure a bankroll in buy-ins. At a 2 big blind game, one buy-in is 200.',
    'Mide tu bankroll en buy-ins. Con una ciega grande de 2, un buy-in son 200.'),
    f('Results Swing', [{ type: 'bars', items: [
      { label: 'Win rate per 100', value: 5, max: 80, display: '+5', tone: 'ice' },
      { label: 'Swing per 100', value: 80, max: 80, display: '±80', tone: 'red' }] }],
    'A 5 big blind winner can still swing 80 big blinds in 100 hands.',
    'Un ganador de 5 ciegas grandes puede oscilar 80 ciegas grandes en 100 manos.'),
    f('Bankroll For The Risk You Accept', [{ type: 'bars', items: [
      { label: '5% risk of ruin', value: 19.2, max: 30, display: '19.2 buy-ins', tone: 'cyan' },
      { label: '1% risk of ruin', value: 29.5, max: 30, display: '29.5 buy-ins', tone: 'ice' }] }],
    'For a 5% risk of going broke, keep about 19.2 buy-ins. For 1%, about 29.5.',
    'Para un riesgo de ruina del 5%, guarda unos 19.2 buy-ins. Para el 1%, unos 29.5.', 5),
    f('A Smaller Edge Needs More', [{ type: 'stat', items: [
      { label: 'Win rate 2 per 100, 1% risk', value: '73.7 buy-ins', tone: 'red' }] }],
    'Cut the win rate to 2 and the 1% bankroll grows to about 73.7 buy-ins.',
    'Si la tasa de ganancia baja a 2, el bankroll para el 1% sube a unos 73.7 buy-ins.', 5),
    f('Rule Of Thumb', [{ type: 'list', items: ['30 or more buy-ins for cash games', '20 buy-ins is a floor, not a target'], done: 2 }],
    'Keep 30 or more buy-ins for cash games, and treat 20 as a floor.',
    'Guarda 30 o más buy-ins para cash y trata 20 como el mínimo.'),
  ],

  'c2-shot-budget': [
    f('Your Bankroll: 6,000', [{ type: 'stat', items: [
      { label: '1/2 game, buy-in 200', value: '30 buy-ins', tone: 'ice' },
      { label: '2/5 game, buy-in 500', value: '12 buy-ins', tone: 'red' }] }],
    'With 6,000, you hold 30 buy-ins at 1/2 but only 12 at 2/5.',
    'Con 6,000 tienes 30 buy-ins en 1/2, pero solo 12 en 2/5.', 5),
    f('Set The Shot Budget', [{ type: 'formula', lines: ['3 buy-ins × 500', '= 1,500 shot budget'] }],
    'Set a shot budget before you sit: 3 buy-ins of 500, which is 1,500.',
    'Fija el presupuesto del intento antes de sentarte: 3 buy-ins de 500, es decir 1,500.'),
    f('If The Shot Is Lost', [{ type: 'stat', items: [
      { label: 'Left after the shot', value: '4,500', tone: 'cyan' },
      { label: 'At 1/2', value: '22.5 buy-ins', tone: 'ice' }] }],
    'If all three are lost, 4,500 remains: 22.5 buy-ins of 1/2.',
    'Si pierdes los tres, quedan 4,500: 22.5 buy-ins de 1/2.'),
    f('Write Both Lines', [{ type: 'list', items: ['Play 2/5 while you hold 25 buy-ins of 2/5', 'Drop to 1/2 below 20'], done: 2 }],
    'Write the moving-down line next to the moving-up line, and follow it.',
    'Escribe la regla para bajar junto a la regla para subir, y cúmplela.'),
  ],

  'c2-win-rate-range': [
    f('Two Ways To Measure', [{ type: 'stat', items: [
      { label: 'Up 1,050 over 70 hours', value: '15 per hour', tone: 'cyan' },
      { label: 'Up 600 big blinds over 12,000 hands', value: '5 per 100', tone: 'ice' }] }],
    'Up 1,050 over 70 hours is 15 per hour. Up 600 big blinds over 12,000 hands is 5 per 100.',
    'Ganar 1,050 en 70 horas son 15 por hora. Ganar 600 ciegas grandes en 12,000 manos son 5 por cada 100.', 5),
    f('Your True Rate Is A Range', [{ type: 'bars', items: [
      { label: 'Low end', value: 9.3, max: 20, display: '-9.3', tone: 'red' },
      { label: 'Measured', value: 5, max: 20, display: '5', tone: 'white' },
      { label: 'High end', value: 19.3, max: 20, display: '19.3', tone: 'ice' }] }],
    'With swings of 80, your true rate could be anywhere from -9.3 to 19.3.',
    'Con oscilaciones de 80, tu tasa real podría estar entre -9.3 y 19.3.', 5),
    f('Log Every Session', [{ type: 'list', items: ['Date, game and stakes', 'Start and end time', 'Bought in and cashed out', 'One sentence on how you played'], done: 4 }],
    'Log every session, winning or losing, on the day you play it.',
    'Anota cada sesión, ganes o pierdas, el mismo día que juegas.'),
    f('Honest Logs Only', [{ type: 'list', items: ['Never skip a losing night', 'Never stop after a bad week'], done: 2 }],
    'A log with gaps describes the player you wish you were.',
    'Un registro con huecos describe al jugador que quisieras ser.'),
  ],

  'c2-rake-per-100': [
    f('10% Up To A Cap Of 5', [{ type: 'bars', items: [
      { label: 'Pot 40', value: 4, max: 6, display: 'pays 4', tone: 'red' },
      { label: 'Pot 120', value: 5, max: 6, display: 'pays 5', tone: 'red' }] }],
    'With 10% up to a cap of 5, a 40 pot pays 4 and a 120 pot pays 5.',
    'Con 10% hasta un tope de 5, un bote de 40 paga 4 y uno de 120 paga 5.', 5),
    f('Count It Per 100 Hands', [{ type: 'formula', lines: ['3 per hand × 100 ÷ big blind 2', '= 150 big blinds per 100 hands'] }],
    'A 1/2 table paying 3 per hand pays 150 big blinds every 100 hands.',
    'Una mesa de 1/2 que paga 3 por mano paga 150 ciegas grandes cada 100 manos.', 5),
    f('Shared By 9 Players', [{ type: 'bars', items: [
      { label: 'Rake per seat', value: 16.7, max: 17, display: '16.7 per 100', tone: 'red' },
      { label: 'Solid winner', value: 5, max: 17, display: '5 per 100', tone: 'ice' }] }],
    'Shared by 9 players, that is about 16.7 big blinds per 100 hands per seat.',
    'Repartido entre 9 jugadores, son unas 16.7 ciegas grandes cada 100 manos por asiento.', 5),
    f('Tournament Fees', [{ type: 'stat', items: [
      { label: '100 + 12', value: '10.7%', tone: 'red' }, { label: '200 + 15', value: '7%', tone: 'ice' }] }],
    'A 100 + 12 tournament takes 10.7% of what you pay. A 200 + 15 event takes 7%.',
    'Un torneo de 100 + 12 se queda con el 10.7% de lo que pagas. Uno de 200 + 15, con el 7%.', 5),
  ],

  'c2-seat-selection': [
    f('Watch Before You Sit', [{ type: 'list', items: ['Many players see each flop', 'Big stacks in front of loose players', 'Quiet, tight raise-or-fold tables are toughest'], done: 3 }],
    'Watch a table for a few hands while you wait for your seat.',
    'Observa la mesa unas manos mientras esperas tu asiento.'),
    f('Loose Player To Your Right', [{ type: 'table', seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'], active: ['CO', 'BTN'], hero: 'BTN', tags: { CO: 'Loose' } }],
    'You are on the button. A loose player in the cutoff acts just before you.',
    'Estás en el botón. Un jugador flojo en el cutoff actúa justo antes que tú.', 5),
    f('Use That Position', [{ type: 'table', seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'], active: ['BTN'], hero: 'BTN', tags: { CO: 'Limps', BTN: 'Raise' } }],
    'Raise to isolate the loose player and play the pot with position.',
    'Sube para aislar al jugador flojo y juega el bote con posición.'),
    f('Aggressive Players Belong On Your Right', [{ type: 'list', items: ['Ask the floor for a seat change', 'Change tables when the game turns tough'], done: 2 }],
    'Ask the floor for a better seat, or change tables when the game turns tough.',
    'Pide al floor un mejor asiento, o cambia de mesa cuando el juego se ponga difícil.'),
  ],

  'c2-narrow-range': [
    f('Start With The Preflop Range', [{ type: 'stat', items: [
      { label: 'Pairs 77+, AK, AQ, AJs, KQs', value: '88 combos', tone: 'cyan' }] }],
    'A tight early raiser starts with 88 combos.',
    'Un jugador tight que sube desde posición temprana empieza con 88 combos.'),
    f('Remove What The Board Blocks', [{ type: 'cards', groups: [{ label: 'Flop', cards: ['Ks', '8h', '3d'] }] }, { type: 'stat', items: [{ label: 'Range after the flop', value: '77 combos', tone: 'cyan' }] }],
    'The flop comes king, eight, three. Board cards cannot be in a hand, so 77 combos remain.',
    'El flop es rey, ocho, tres. Las cartas de la mesa no pueden estar en una mano, así que quedan 77 combos.', 5),
    f('Each Action Is A Filter', [{ type: 'cards', groups: [{ label: 'Turn', cards: ['Ks', '8h', '3d', 'Tc'], hi: [3] }] }, { type: 'stat', items: [{ label: 'Bets flop and turn', value: '27 combos', tone: 'ice' }] }],
    'Require top pair or better on each street. Tens check the flop, leaving twenty-seven combinations.',
    'Exige pareja máxima o mejor en cada calle. Los dieces pasan en el flop. Quedan 27 combinaciones.', 5),
    f('Keep The Range Honest', [{ type: 'list', items: ['Keep the whole group', 'Weak read: remove less'], done: 2 }],
    'Never shrink a range to one hand. Compare your hand to the whole group.',
    'Nunca reduzcas un rango a una sola mano. Compara tu mano con todo el grupo.'),
  ],

  'c2-blockers': [
    f('The Basic Counts', [{ type: 'stat', items: [
      { label: 'Pocket pair', value: '6' }, { label: 'Suited hand', value: '4' },
      { label: 'Offsuit hand', value: '12' }, { label: 'Ace-king', value: '16', tone: 'cyan' }] }],
    'A pair has 6 combos, a suited hand 4, an offsuit hand 12. Ace-king has 16.',
    'Una pareja tiene 6 combos, una mano suited 4 y una offsuit 12. As-rey tiene 16.', 5),
    f('You Hold A♥ K♦', [{ type: 'cards', groups: [{ label: 'Your cards', cards: ['Ah', 'Kd'], hi: [0, 1] }] }, { type: 'stat', items: [
      { label: 'Pocket aces', value: '6 → 3', tone: 'ice' }, { label: 'Ace-king', value: '16 → 12', tone: 'ice' }] }],
    'Holding an ace leaves three aces. Pocket aces drop from 6 combos to 3.',
    'Con un as en la mano quedan tres ases. Los ases de mano bajan de 6 combos a 3.', 5),
    f('The Range Shrinks', [{ type: 'bars', items: [
      { label: 'Before', value: 34, max: 34, display: '34 combos', tone: 'white' },
      { label: 'With A♥ K♦', value: 21, max: 34, display: '21 combos', tone: 'cyan' }] }],
    'Against aces, kings, queens and ace-king, the range falls from 34 combos to 21.',
    'Contra ases, reyes, damas y as-rey, el rango baja de 34 combos a 21.', 5),
    f('Blockers Break Close Spots', [{ type: 'list', items: ['They shift the odds slightly', 'They never turn a clear fold into a call'], done: 2 }],
    'Blockers help break close decisions. They never make a clear fold a call.',
    'Los bloqueadores ayudan en decisiones ajustadas. Nunca convierten un fold claro en call.'),
  ],

  'c2-betting-patterns': [
    f('Sizes Show Ranges', [{ type: 'bars', items: [
      { label: 'Draws', value: 1, max: 3, display: 'small bet', tone: 'cyan' },
      { label: 'Strong made hands', value: 3, max: 3, display: 'large bet', tone: 'ice' }] }],
    'For an hour, this player bets small with draws and large with strong made hands.',
    'Durante una hora, este jugador apuesta poco con proyectos y mucho con manos hechas fuertes.', 5),
    f('Wet Board, Large Bet', [{ type: 'cards', groups: [{ label: 'Board', cards: ['9h', 'Th', '7c'] }] }, { type: 'stat', items: [{ label: 'Their bet', value: 'Large', tone: 'ice' }] }],
    'On a wet board they bet large. Their own pattern points to a strong hand.',
    'En una mesa mojada apuesta fuerte. Su propio patrón apunta a una mano fuerte.'),
    f('Timing Is A Weak Clue', [{ type: 'list', items: ['Fast actions can be pre-selected buttons', 'Live: compare to their own normal'], done: 2 }],
    'Fast clicks can be pre-selected buttons. Sizing patterns are the better clue.',
    'Los clics rápidos pueden ser botones preseleccionados. Los patrones de tamaño son mejor pista.'),
  ],

  'c2-stat-sample-size': [
    f('VPIP And PFR', [{ type: 'stat', items: [
      { label: 'VPIP 45%, PFR 5%', value: 'Loose, passive', tone: 'red' },
      { label: 'VPIP 22%, PFR 18%', value: 'Tight, aggressive', tone: 'cyan' }] }],
    'The gap between VPIP and PFR matters: 45% and 5% calls far more than it raises.',
    'La diferencia entre VPIP y PFR importa: 45% y 5% paga mucho más de lo que sube.', 5),
    f('VPIP 30% After 50 Hands', [{ type: 'bars', items: [
      { label: 'After 50 hands', value: 12.7, max: 13, display: '±12.7 points', tone: 'red' },
      { label: 'After 500 hands', value: 4, max: 13, display: '±4 points', tone: 'ice' }] }],
    'After 50 hands, a 30% VPIP could be 12.7 points off. After 500, about 4.',
    'Tras 50 manos, un VPIP del 30% puede desviarse 12.7 puntos. Tras 500, unos 4.', 5),
    f('3-Bet Needs More Chances', [{ type: 'bars', items: [
      { label: '30 chances', value: 9.7, max: 13, display: '±9.7', tone: 'red' },
      { label: '300 chances', value: 3.1, max: 13, display: '±3.1', tone: 'ice' }] }],
    'A 3-bet percentage needs many more hands: ±9.7 after 30 chances, ±3.1 after 300.',
    'El porcentaje de 3-bet necesita muchas más manos: ±9.7 tras 30 ocasiones, ±3.1 tras 300.', 5),
    f('Notes That Stay True', [{ type: 'list', items: ['Called 3 streets with second pair', 'Not: bad player'], done: 1 }],
    'Write notes that record what happened, where and at what size.',
    'Escribe notas que registren qué pasó, dónde y con qué tamaño.'),
  ],

  'c2-isolate-recreational': [
    f('Recreational Player Limps', [{ type: 'table', seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'], active: ['HJ', 'BTN'], hero: 'BTN', tags: { HJ: 'Limps' } }],
    'A recreational player limps and calls a lot.',
    'Un jugador recreativo entra limpeando y paga mucho.'),
    f('Raise To Isolate', [{ type: 'table', seats: ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'], active: ['BTN'], hero: 'BTN', tags: { HJ: 'Limps', BTN: 'Raise' } }],
    'Raise your strong hands to isolate them and play them alone with position.',
    'Sube con tus manos fuertes para aislarlo y jugar solo contra él con posición.'),
    f('Against Calling Players', [{ type: 'list', items: ['Value bet more often', 'Bluff less'], done: 2 }],
    'Value bet more often and a little bigger. Bluff less.',
    'Apuesta por valor más a menudo y un poco más grande. Farolea menos.'),
    f('Against A Solid Regular', [{ type: 'list', items: ['Play closer to the standard strategy', 'Avoid re-raise battles for pride'], done: 2 }],
    'Against a solid regular, play closer to the standard strategy from Course 1.',
    'Contra un regular sólido, juega más cerca de la estrategia estándar del Curso 1.'),
  ],

  'c2-tournament-stages': [
    f('Early: 20,000 At 100/200', [{ type: 'stat', items: [{ label: 'Stack in big blinds', value: '100', tone: 'ice' }] }],
    'You start with 20,000 chips at 100/200: 100 big blinds.',
    'Empiezas con 20,000 fichas en 100/200: 100 ciegas grandes.'),
    f('Middle: 30,000 At 1,000/2,000', [{ type: 'stat', items: [
      { label: 'Big blinds', value: '15', tone: 'cyan' }, { label: 'M', value: '6', tone: 'cyan' }] }],
    'Hours later, 30,000 at 1,000/2,000 with a 2,000 ante is 15 big blinds, an M of 6.',
    'Horas después, 30,000 en 1,000/2,000 con ante de 2,000 son 15 ciegas grandes, una M de 6.', 5),
    f('Late: Push Or Fold', [{ type: 'stat', items: [
      { label: '12,000 at 2,000/4,000', value: '3 big blinds', tone: 'red' }, { label: 'M', value: '1.2', tone: 'red' }] }],
    'With three big blinds, look for a chance to shove first.',
    'Con tres ciegas grandes, busca una oportunidad de ir all in primero.', 5),
    f('Measure In Big Blinds', [{ type: 'list', items: ['Early: play like a cash game', 'Middle: open wider from late seats', 'Short: consider shoving'], done: 3 }],
    'Measure your stack in big blinds, not chips, at every level.',
    'Mide tu stack en ciegas grandes, no en fichas, en cada nivel.'),
  ],

  'c2-icm-who-covers': [
    f('Chips Are Not Money', [{ type: 'bars', items: [
      { label: 'Leader: chips', value: 40, max: 40, display: '40%', tone: 'white' },
      { label: 'Leader: prize money', value: 26.2, max: 40, display: '26.2%', tone: 'cyan' },
      { label: 'Short stack: chips', value: 5, max: 40, display: '5%', tone: 'white' },
      { label: 'Short stack: prize money', value: 13.5, max: 40, display: '13.5%', tone: 'cyan' }] }],
    'The leader holds 40% of the chips but only 26.2% of the prize money.',
    'El líder tiene el 40% de las fichas pero solo el 26.2% del dinero de premios.', 5),
    f('You Hold 25,000', [{ type: 'stat', items: [
      { label: 'Lose to the 40,000 leader', value: 'You finish fifth', tone: 'red' },
      { label: 'Lose to the 5,000 stack', value: '20,000 left', tone: 'ice' }] }],
    'If the chip leader busts you, you finish fifth. The 5,000 stack cannot bust you.',
    'Si el líder te elimina, terminas quinto. El stack de 5,000 no puede eliminarte.', 5),
    f('Share Needed To Call', [{ type: 'bars', items: [
      { label: 'Against the leader', value: 69.7, max: 70, display: '69.7%', tone: 'red' },
      { label: 'Against the short stack', value: 51.7, max: 70, display: '51.7%', tone: 'ice' }] }],
    'Calling the leader needs about 69.7%. Calling the short stack needs about 51.7%.',
    'Pagar al líder exige cerca del 69.7%. Pagar al stack corto, cerca del 51.7%.', 5),
    f('Look At Who Covers Whom', [{ type: 'list', items: ['A bigger stack can bust you: call tighter', 'You cover them: call wider'], done: 2 }],
    'Before each decision, look at who covers whom and the next pay jump.',
    'Antes de cada decisión, mira quién cubre a quién y el próximo salto de premio.'),
  ],

  'c2-satellite-bounty': [
    f('Ten Seats, Eleven Players', [{ type: 'stat', items: [
      { label: 'Your stack', value: '20,000', tone: 'cyan' }, { label: 'Shortest stack', value: '2,000', tone: 'red' },
      { label: 'Chance of a seat now', value: '99.5%', tone: 'ice' }] }],
    'Eleven players remain for ten equal seats. You hold 20,000; one player has 2,000.',
    'Quedan once jugadores para diez plazas iguales. Tienes 20,000; un jugador tiene 2,000.', 5),
    f('A 25,000 Stack Puts You All In', [{ type: 'cards', groups: [{ label: 'Your hand', cards: ['As', 'Ad'], hi: [0, 1] }] }, { type: 'stat', items: [{ label: 'Share needed to call', value: '99.5%', tone: 'red' }] }],
    'Calling needs about 99.5% to win, so you fold even pocket aces.',
    'Pagar exige ganar cerca del 99.5%, así que foldeas incluso ases.', 5),
    f('Bounties Lower The Price', [{ type: 'formula', lines: ['Call 10,000 into 11,500', 'Bounty worth 5,000'] }, { type: 'bars', items: [
      { label: 'Without the bounty', value: 46.5, max: 50, display: '46.5%', tone: 'white' },
      { label: 'With the bounty', value: 37.7, max: 50, display: '37.7%', tone: 'ice' }] }],
    'In a bounty event, the share you need falls from 46.5% to 37.7%.',
    'En un torneo de recompensas, el porcentaje necesario baja del 46.5% al 37.7%.', 5),
  ],

  'c2-plo-starting-hands': [
    f('Four Hole Cards', [{ type: 'cards', groups: [{ label: 'Good: high, connected, double-suited', cards: ['As', 'Ks', 'Qh', 'Jh'], hi: [0, 1, 2, 3] }] }],
    'Ace-king of spades with queen-jack of hearts is high, connected and double-suited.',
    'As-rey de picas con dama-jota de corazones es alta, conectada y doblemente suited.'),
    f('Use Exactly Two', [{ type: 'stat', items: [
      { label: 'Possible starting hands', value: '270,725', tone: 'cyan' }, { label: 'Five-card hands at showdown', value: '60', tone: 'cyan' }] }],
    'Use exactly two hole cards and three board cards: 60 five-card hands each.',
    'Usa exactamente dos cartas propias y tres de la mesa: 60 manos de cinco cartas cada uno.', 5),
    f('Looks Good, Is Not', [{ type: 'cards', groups: [{ label: 'Weak: one pair and little else', cards: ['Kd', '7c', '7s', '2h'], dim: [0, 3] }] }],
    'King, seven, seven, two has a pair and little else, so it rarely makes the best hand.',
    'Rey, siete, siete, dos tiene una pareja y poco más, así que rara vez hace la mejor mano.', 5),
    f('Draw To The Nuts', [{ type: 'stat', items: [
      { label: 'Nut flush draw, 9 outs', value: '36.4% by the river', tone: 'ice' }, { label: 'Unseen cards after the flop', value: '45', tone: 'cyan' }] }],
    'Aim for the nuts. A 9-out nut flush draw arrives by the river about 36.4% of the time.',
    'Busca las nuts. Un proyecto de color máximo de 9 outs llega al river cerca del 36.4% de las veces.', 5),
  ],

  'c2-pot-sized-raise': [
    f('Count The Call First', [{ type: 'formula', lines: ['Blinds 1/2: pot 3, bet faced 2', 'Call 2: pot 5', 'Raise 5 more: raise to 7'] }],
    'At 1/2, first in: count 2 for the call to make the pot 5, then raise 5 more. Raise to 7.',
    'En 1/2, primero en actuar: cuenta 2 para igualar y el bote es 5, luego sube 5 más. Sube a 7.', 5),
    f('On The Flop', [{ type: 'formula', lines: ['Pot 20, opponent bets 20', 'Your call: pot 60', 'Largest raise: to 80'] }],
    'Pot 20, an opponent bets 20. Your call makes 60, so the largest raise is to 80.',
    'Bote de 20 y el rival apuesta 20. Tu call deja 60, así que la subida máxima es a 80.', 5),
    f('A Wrap', [{ type: 'cards', groups: [{ label: 'Your hand', cards: ['Jh', 'Td', '8s', '7c'], hi: [0, 1, 2, 3] }, { label: 'Flop', cards: ['9d', '6h', '2c'] }] }],
    'With jack, 10, 8, 7 on a 9, 6, 2 board, any 5, 7, 8 or 10 makes a straight: 13 cards.',
    'Con jota, 10, 8, 7 en una mesa 9, 6, 2, cualquier 5, 7, 8 o 10 hace escalera: 13 cartas.', 5),
    f('Count The Outs With 45 Unseen', [{ type: 'bars', items: [
      { label: 'On the turn', value: 28.9, max: 50, display: '28.9%', tone: 'cyan' },
      { label: 'By the river', value: 49.9, max: 50, display: '49.9%', tone: 'ice' }] }],
    'You hit one of these thirteen cards on the turn 28.9% of the time and by the river 49.9%.',
    'Ligas una de estas trece cartas en el turn el 28.9% de las veces y al river el 49.9%.', 5),
  ],

  'c2-tilt-reset-plan': [
    f('Name The Tilt', [{ type: 'list', items: ['Losing tilt', 'Bad-beat tilt', 'Winning tilt', 'Tired tilt'], done: 0 }],
    'Name the kind of tilt, because each one has its own trigger.',
    'Ponle nombre al tipo de tilt, porque cada uno tiene su propio detonante.'),
    f('Early Signs', [{ type: 'list', items: ['Clenched jaw, hot face', '“I have to get it back”', 'Calling faster'], done: 3 }],
    'A lucky river beats you. Your jaw is tight and you want it back right away.',
    'Un river con suerte te gana. Aprietas la mandíbula y quieres recuperarlo ya.'),
    f('Run The Reset Plan', [{ type: 'list', items: ['Stop', 'Move', 'Breathe', 'Check', 'Write'], done: 5 }],
    'Stop, move, breathe slowly, check your next decision, and write one line.',
    'Para, muévete, respira despacio, revisa tu próxima decisión y escribe una línea.', 5),
    f('Decide It At Home', [{ type: 'list', items: ['Can you name your next decision calmly?', 'If not, end the session'], done: 2 }],
    'Return only if you can name your next decision calmly. If not, end the session.',
    'Vuelve solo si puedes explicar tu próxima decisión con calma. Si no, termina la sesión.'),
  ],

  'c2-session-plan': [
    f('Plan The Session First', [{ type: 'list', items: ['Stop time set before you sit', 'Short break each hour', 'Stop when focus slips'], done: 3 }],
    'Pick a stop time before you sit down, and keep it even when you are winning.',
    'Elige la hora de parar antes de sentarte, y cúmplela aunque vayas ganando.'),
    f('A Three-Hour Plan', [{ type: 'bars', items: [
      { label: 'First hour', value: 1, max: 3, display: 'break', tone: 'cyan' },
      { label: 'Second hour', value: 2, max: 3, display: 'break', tone: 'cyan' },
      { label: 'Third hour', value: 3, max: 3, display: 'stop', tone: 'ice' }] }],
    'Plan three hours after a good night’s sleep, with a short break each hour.',
    'Planea tres horas tras dormir bien, con un descanso corto cada hora.'),
    f('Second Break Check', [{ type: 'stat', items: [{ label: 'Missed two easy folds', value: 'End early', tone: 'red' }] }],
    'At the second break you notice two missed easy folds, so you end early.',
    'En el segundo descanso notas dos folds fáciles que no hiciste, así que terminas antes.'),
    f('Your Body Is Preparation', [{ type: 'list', items: ['Sleep first', 'Eat and keep water nearby', 'Skip play after drinking'], done: 3 }],
    'Sleep, food and movement are part of your preparation, like your bankroll.',
    'Dormir, comer y moverte forman parte de tu preparación, igual que tu bankroll.'),
  ],

  'c2-weekly-study': [
    f('Four Short Blocks', [{ type: 'bars', items: [
      { label: 'Monday: drills', value: 30, max: 45, display: '30 min', tone: 'cyan' },
      { label: 'Wednesday: review hands', value: 45, max: 45, display: '45 min', tone: 'ice' },
      { label: 'Friday: re-read a lesson', value: 30, max: 45, display: '30 min', tone: 'cyan' },
      { label: 'Sunday: weekly check', value: 15, max: 45, display: '15 min', tone: 'cyan' }] }],
    'Four short blocks: 30, 45, 30 and 15 minutes.',
    'Cuatro bloques cortos: 30, 45, 30 y 15 minutos.', 5),
    f('120 Minutes A Week', [{ type: 'stat', items: [
      { label: 'Total', value: '2 hours', tone: 'ice' }, { label: 'Reviewing your own hands', value: '37.5%', tone: 'cyan' }] }],
    'That is 120 minutes, 2 hours a week. Reviewing your hands is 37.5% of it.',
    'Son 120 minutos, 2 horas a la semana. Revisar tus manos es el 37.5%.', 5),
    f('One Focus Per Week', [{ type: 'list', items: ['Pick the topic from your own log', 'Practise, do not only read', 'Missed a week? Restart small'], done: 3 }],
    'Choose one focus from your own hands and notes, and practise it.',
    'Elige un enfoque a partir de tus propias manos y notas, y practícalo.'),
  ],

  'c2-hand-review-routine': [
    f('Pick Two Or Three Hands', [{ type: 'list', items: ['Big pots', 'Spots where you were unsure', 'Hands where you broke a rule'], done: 3 }],
    'Choose two or three hands per session where the decision was hard.',
    'Elige dos o tres manos por sesión en las que la decisión fue difícil.'),
    f('Five Review Steps', [{ type: 'list', items: ['Write the facts', 'What you knew then', 'Build the range', 'Check the math', 'Decide and write why'], done: 5 }],
    'Use the same five steps every time, so the review is quick and fair.',
    'Usa los mismos cinco pasos siempre, para que la revisión sea rápida y justa.', 5),
    f('A River Call You Lost', [{ type: 'stat', items: [
      { label: 'Price, range and needed equity', value: 'Written down', tone: 'cyan' },
      { label: 'Equity Calculator', value: 'Call was fine', tone: 'ice' }] }],
    'You lost a river call. The equity calculator shows the call was fine.',
    'Perdiste un call en el river. La calculadora de equity muestra que el call era correcto.', 5),
    f('Turn Findings Into Practice', [{ type: 'list', items: ['Session Notes', 'Equity Calculator', 'The Felt Lab'], done: 3 }],
    'Turn what you find into practice with Smarter.Poker tools.',
    'Convierte lo que encuentres en práctica con las herramientas de Smarter.Poker.'),
  ],

  'c2-process-goals': [
    f('Result Goal', [{ type: 'bars', items: [
      { label: 'Low end over 1,500 hands', value: 35, max: 45, display: '-35 per 100', tone: 'red' },
      { label: 'High end over 1,500 hands', value: 45, max: 45, display: '45 per 100', tone: 'ice' }] }],
    'Over 1,500 hands, a real winner could finish anywhere from about -35 to 45.',
    'En 1,500 manos, un ganador real podría terminar entre unos -35 y 45.', 5),
    f('Process Goals You Control', [{ type: 'list', items: ['Follow the session plan', 'Log every session the same day', 'Complete the weekly study routine', 'Use the reset plan'], done: 4 }],
    'A process goal names an action you fully control.',
    'Una meta de proceso nombra una acción que controlas por completo.'),
    f('Play Responsibly', [{ type: 'list', items: ['Only money set aside for poker', 'Time limits as well as money limits', 'Never borrow to play'], done: 3 }],
    'Play only with money set aside for poker, and set time limits too.',
    'Juega solo con dinero reservado para el póker, y fija también límites de tiempo.'),
    f('Help Is Free', [{ type: 'stat', items: [{ label: 'United States, 24 hours a day', value: '1-800-MY-RESET', tone: 'cyan' }] }],
    'In the United States, call or text one eight hundred, six nine seven, three seven three eight.',
    'Si el juego se vuelve un problema, habla con alguien. En Estados Unidos, llama al 1-800-MY-RESET.', 5),
  ],
};

export const COURSE2_DEMO_SCRIPTS = Object.fromEntries(Object.entries(AUTHORED).map(([slug, frames]) =>
  [slug, fitFramesToNarration(frames, COURSE2_DEMO_NARRATION.cues[slug])]));
