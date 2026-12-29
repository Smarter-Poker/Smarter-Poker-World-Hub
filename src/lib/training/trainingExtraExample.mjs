import { trainingSampleLesson } from './trainingSampleLessons.mjs';
import { trainingSampleSpanish } from './trainingSampleSpanish.mjs';

// The same concept is practiced three more times. Each variant owns its
// inputs and solution together. No private questions or attempt keys enter here.
function exercise(id, index, es, base) {
  const t = (en, spanish) => es ? spanish : en;
  const pick = (a, b, c) => [a, b, c][index];
  const n = index + 2;
  const x = n * 10;
  const yes = t('Yes', 'Sí');
  const pot = t('Pot ', 'Bote ');
  const bet = t('Bet ', 'Apuesta ');
  const blind = t('Big Blind ', 'Ciega grande ');
  const blinds = t('Blinds ', 'Ciegas ');
  const you = t('You ', 'Tú ');
  const rival = t('Opponent ', 'Rival ');
  const pct = value => String(Math.round(value * 10) / 10).replace('.', es ? ',' : '.') + '%';
  const signed = value => value > 0 ? '+' + value : String(value).replace('-', '−');
  function make(facts, value, alternate, why, question = base.question) {
    const answer = String(value);
    const choices = [answer, String(alternate)];
    if ((index + id.charCodeAt(id.length - 1)) % 2) choices.reverse();
    return { principle: base.principle, facts, question, answer, choices, why };
  }
  function calc(facts, value, alternate, formula, question) {
    return make(facts, value, alternate, formula + ' = ' + value + '.', question);
  }

  switch (id) {
    case 'cash-001':
    case 'spins-001': {
      const small = id === 'cash-001' ? n : x;
      const open = small * (n + 2);
      return calc([blinds + small + ' / ' + small * 2, t('Button Opens To ', 'El botón sube a ') + open, t('Small Blind Folds', 'La ciega pequeña se retira')],
        small + 2 * open, small * 3 + 2 * open, [small, open, open].join(' + '));
    }
    case 'cash-002': {
      const opener = pick('Cutoff', t('Small Blind', 'Ciega pequeña'), t('Big Blind', 'Ciega grande'));
      const caller = pick(t('Button', 'Botón'), t('Big Blind', 'Ciega grande'), t('Small Blind', 'Ciega pequeña'));
      return make([opener + t(' Raises', ' sube'), caller + t(' Calls', ' paga'), 'Flop'],
        opener, caller, opener + t(' made the last raise before the flop.', ' hizo la última subida antes del flop.'));
    }
    case 'cash-003':
    case 'mtt-001':
    case 'mtt-019':
    case 'bluff-catcher':
    case 'cash-025': {
      const fee = id === 'cash-025' ? n : 0;
      const wager = id === 'mtt-001' ? 5 * x : id === 'bluff-catcher' ? x / 2 : id === 'mtt-019' ? 2 * x : x;
      const initial = wager * (id === 'mtt-001' ? n + 2 : id === 'bluff-catcher' ? n : n + 1) + fee;
      const scene = [pot + initial, (id === 'mtt-019' ? t('You Shove ', 'Vas con todo por ') : t('All-In Bet ', 'Apuesta con todo por ')) + wager];
      if (fee) scene.push(t('Fee ', 'Comisión ') + fee);
      scene.push(t('Caller Covers', 'Quien paga cubre la apuesta'));
      return calc(scene, pct(100 * wager / (initial + 2 * wager - fee)), pct(100 * wager / (initial + wager - fee)),
        wager + ' ÷ (' + initial + ' + ' + wager + ' + ' + wager + (fee ? ' − ' + fee : '') + ') × 100');
    }
    case 'cash-004': {
      const rate = pick(25, 60, 75);
      return calc([bet + x, t('Calls ', 'Paga ') + pct(rate), t('Otherwise Folds', 'Si no, se retira')],
        x * rate / 100, x, x + ' × ' + pct(rate));
    }
    case 'cash-005':
      return calc([pot + (x + 40), bet + x], 40 + 4 * x, 40 + 3 * x, x + ' + (' + (x + 40) + ' + ' + x + ' + ' + x + ')');
    case 'cash-006': {
      const street = pick('Flop', 'Turn', 'River');
      const facing = index === 1;
      return make([street, pot + x, facing ? t('Rival Bets 10', 'El rival apuesta 10') : t('Rival Checks', 'El rival pasa'), t('You Act Last', 'Hablas al final')],
        facing ? t('Call', 'Pagar') : t('Check', 'Pasar'), facing ? t('Raise', 'Subir') : t('Bet', 'Apostar'),
        t('Nobody still needs to respond after this action.', 'Tras esta acción nadie más debe responder.'));
    }
    case 'cash-007':
    case 'cash-008': {
      const fourth = id === 'cash-008';
      const total = n * (fourth ? 20 : 8);
      const facts = [blind + 2 * n, t('Open To ', 'Apertura a ') + 4 * n, t('Raise To ', 'Subida a ') + 8 * n];
      if (fourth) facts.push(t('Raise To ', 'Subida a ') + total);
      return calc(facts, total - (fourth ? 8 : 4) * n, total, total + ' − ' + (fourth ? 8 : 4) * n,
        fourth ? t('How Much More Must the Three-Bettor Call?', '¿Cuánto más debe pagar quien hizo la tercera apuesta?')
          : t('How Much More Must the Opener Call?', '¿Cuánto más debe pagar quien abrió?'));
    }
    case 'cash-009':
    case 'mtt-007': {
      const bb = id === 'cash-009' ? n : x * 10;
      const smaller = bb * (120 + x);
      const larger = smaller + 50 * bb;
      return calc([you + (index === 1 ? smaller : larger), rival + (index === 1 ? larger : smaller), blind + bb],
        smaller / bb, larger / bb, smaller + ' ÷ ' + bb);
    }
    case 'cash-010':
      return calc([t('Start ', 'Inicio ') + 4 * x, t('Already In ', 'Ya apostaste ') + x, blind + 5], 6 * n, 8 * n, '(' + 4 * x + ' − ' + x + ') ÷ 5');
    case 'cash-011':
      return calc([pot + 3 * x, t('Flop Lead ', 'Apuesta inicial en el flop ') + x, t('You Call', 'Pagas')], 5 * x, 4 * x, 3 * x + ' + ' + x + ' + ' + x);
    case 'cash-012': {
      const rate = pick(10, 25, 20);
      const value = x * 4 * rate / 100 - x;
      return calc([pot + 2 * x, bet + x, t('Bluffs ', 'Faroles ') + pct(rate)], signed(value), signed(value + x),
        pct(rate) + ' × (' + 2 * x + ' + ' + x + ' + ' + x + ') − ' + x,
        t('How Many Chips Is a River Call Worth on Average, Without Fees?', 'Sin comisión, ¿cuánto vale en promedio pagar en el river?'));
    }
    case 'cash-013':
    case 'cash-015': {
      const size = 25 * (id === 'cash-015' ? n + 4 : n - 1);
      const amount = 4 * x * size / 100;
      return calc([pot + 4 * x, (id === 'cash-015' ? bet : t('Turn Probe ', 'Apuesta de sondeo en el turn ')) + amount],
        pct(size), pct(size + 25), amount + ' ÷ ' + 4 * x + ' × 100');
    }
    case 'cash-014':
      return calc([t('Opponent Checks', 'El rival pasa'), bet + x, t('Raise To ', 'Subida a ') + x * n],
        x * (n - 1), x * n, x * n + ' − ' + x);
    case 'cash-016':
    case 'mtt-016': {
      const amount = id === 'cash-016' ? x : n;
      return calc([t('You Are All In For ', 'Vas con todo por ') + amount, t('Two Rivals Each Put In ', 'Dos rivales ponen cada uno ') + 2 * amount],
        3 * amount, 5 * amount, '3 × ' + amount);
    }
    case 'cash-017':
    case 'quiz-gauntlet': {
      const gross = (n + 1) * (id === 'cash-017' ? 40 : 60);
      const cap = pick(8, 5, 9);
      const fee = gross / 20;
      return calc([pot + gross, t('Fee 5%', 'Comisión 5%'), t('Cap ', 'Tope ') + cap],
        gross - Math.min(cap, fee), gross - Math.max(cap, fee),
        gross + ' × 5% = ' + fee + '. ' + gross + ' − ' + Math.min(cap, fee));
    }
    case 'cash-018':
    case 'mtt-017': {
      const bb = id === 'cash-018' ? n * 2 : x * 10;
      const price = bb * (n + 3) / 2;
      const facts = [blind + bb];
      if (id === 'mtt-017') facts.push('Ante ' + bb);
      facts.push((id === 'mtt-017' ? t('Button Raises To ', 'El botón sube a ') : t('Small Blind Raises To ', 'La ciega pequeña sube a ')) + price);
      return calc(facts, price - bb, price, price + ' − ' + bb);
    }
    case 'cash-019':
      return calc([blinds + n + ' / ' + 2 * n, t('Live Straddle ', 'Straddle activo ') + 4 * n], 4 * n, 2 * n, 4 * n + ' − 0');
    case 'cash-020':
      return calc([t('Equal Pots ', 'Botes iguales ') + 4 * x, t('Fee A ', 'Comisión A ') + n, t('Fee B ', 'Comisión B ') + (3 * n + 1)],
        2 * n + 1, 3 * n + 1, (3 * n + 1) + ' − ' + n);
    case 'cash-021':
      return calc([bet + pct(x + 5), t('Check ', 'Pasar ') + pct(95 - x)], (x + 5) / 5, (95 - x) / 5, '20 × ' + pct(x + 5));
    case 'cash-022': {
      const rank = pick('Q', 'J', '9');
      return make([rank + 's', '4h', rank + 'd'], pick(t('Queen','Reina'), t('Jack','Jota'), t('Nine','Nueve')), t('Four','Cuatro'),
        t('The spade and diamond share a rank.', 'La pica y el diamante tienen el mismo valor.'));
    }
    case 'cash-023':
    case 'hand-lab': {
      const outs = id === 'cash-023' ? pick(4, 8, 12) : pick(2, 5, 15);
      return make(['Hold’em · Turn', t('Winning Outs ', 'Cartas ganadoras ') + outs, t('Six Known Cards', 'Seis cartas conocidas')],
        outs + ' / 46', outs + ' / 47', '52 − 6 = 46. ' + outs + ' ÷ 46 = ' + pct(outs / 46 * 100) + '.');
    }
    case 'cash-024':
      return calc([t('Turn Pot ', 'Bote en el turn ') + 4 * x, t('Both Check', 'Ambos pasan')], 4 * x, 8 * x, 4 * x + ' + 0 + 0');
    case 'mtt-002':
      return calc([you + 2 * x, t('Rivals ', 'Rivales ') + x + ' / ' + (200 - 3 * x)],
        pct(x), pct(2 * x), 2 * x + ' ÷ (' + 2 * x + ' + ' + x + ' + ' + (200 - 3 * x) + ') × 100');
    case 'mtt-003':
      return calc([t('Fold ', 'Retirarte ') + (x + 10), t('Win 110', 'Ganar 110'), t('Lose 10', 'Perder 10')],
        pct(x), pct(100 - x), '(' + (x + 10) + ' − 10) ÷ (110 − 10) × 100');
    case 'mtt-004':
      return calc([t('First 200 · ', 'Primero 200 · ') + pct(x), t('Second 100 · 30%', 'Segundo 100 · 30%'), t('Third 0 · ', 'Tercero 0 · ') + pct(70 - x)],
        2 * x + 30, 2 * x, '200 × ' + pct(x) + ' + 100 × 30% + 0');
    case 'mtt-005':
      return calc([t('Bounty 200', 'Recompensa 200'), t('Paid Now ', 'Pago inmediato ') + pct(x)], 200 - 2 * x, 2 * x, '200 × ' + pct(100 - x));
    case 'mtt-006':
      return calc([t('Players ', 'Jugadores ') + (3 * n + 1), t('Seats ', 'Plazas ') + (2 * n + 1)], n, n + 1, (3 * n + 1) + ' − ' + (2 * n + 1));
    case 'mtt-008':
      return calc([t('Stack ', 'Fichas ') + 200 * n, blinds + '50 / 100'], n * 2, n * 4, 200 * n + ' ÷ 100');
    case 'mtt-009':
    case 'mtt-010': {
      const squeeze = id === 'mtt-010';
      const facts = [blinds + n + ' / ' + n * 2, t('Open To ', 'Apertura a ') + 5 * n,
        squeeze ? t('One Call', 'Un jugador paga') : t('You Reraise To ', 'Resubes a ') + 15 * n];
      return calc(facts, (squeeze ? 13 : 8) * n, (squeeze ? 8 : 23) * n, n + ' + ' + 2 * n + ' + ' + 5 * n + (squeeze ? ' + ' + 5 * n : ''));
    }
    case 'mtt-011':
      return calc([blinds + x + ' / ' + 2 * x, t('Big Blind Ante ', 'Ante de la ciega grande ') + 2 * x],
        5 * x, 3 * x, x + ' + ' + 2 * x + ' + ' + 2 * x);
    case 'mtt-012': {
      const a = index === 1 ? 2 * x : x - 5;
      const b = index === 1 ? x - 5 : 2 * x;
      return make([you + x, 'A · ' + a, 'B · ' + b], a < x ? 'A' : 'B', a < x ? 'B' : 'A', (x - 5) + ' < ' + x + ' < ' + 2 * x + '.');
    }
    case 'mtt-013':
      return calc([t('Now ', 'Ahora ') + 2 * x, t('Next ', 'Luego ') + 3 * x, t('Then ', 'Después ') + 5 * x], 3 * x, 5 * x, 5 * x + ' − ' + 2 * x);
    case 'mtt-014': {
      const each = (100 - x) / 2;
      return calc([you + x, 'A · ' + each, 'B · ' + each],
        pct(2 * each * x / (100 - each)), pct(x), '2 × ' + pct(each) + ' × (' + x + ' ÷ ' + (100 - each) + ')');
    }
    case 'mtt-015':
    case 'spins-010': {
      const share = id === 'mtt-015' ? 50 : x;
      const second = x + 10;
      return calc([you + share, rival + (100 - share), t('First ', 'Primero ') + (second + 100), t('Second ', 'Segundo ') + second],
        second + share, share, second + ' + ' + pct(share) + ' × 100');
    }
    case 'mtt-018':
      return calc([blinds + '50 / 100', t('Button Opens To ', 'El botón sube a ') + 150 * n, t('No Antes', 'Sin antes')],
        pct(100 * n / (n + 1)), pct(100 / (n + 1)), 150 * n + ' ÷ (' + 150 * n + ' + 150) × 100');
    case 'mtt-020':
      return calc([t('Solo ', 'Individual ') + x, t('Split Equally With One Rival ', 'A medias con un rival ') + 4 * x],
        3 * x, 5 * x, x + ' + ' + 4 * x + ' ÷ 2');
    case 'mtt-021':
      return calc([pot + 3 * x, t('You Check', 'Pasas'), bet + x, t('You Shove To ', 'Subes con todo a ') + 4 * x],
        11 * x, 12 * x, 3 * x + ' + ' + 4 * x + ' + ' + 4 * x);
    case 'mtt-022': {
      const seconds = pick(26, 32, 41);
      const count = Math.floor(60 * n / seconds);
      return make([n + ' min', seconds + t(' Seconds Per Hand', ' segundos por mano')],
        count, count + 1, count + ' × ' + seconds + ' = ' + seconds * count + ' s. ' + (60 * n - seconds * count) + t(' seconds remain.', ' segundos de sobra.'));
    }
    case 'mtt-023':
      return calc([t('Entries ', 'Entradas ') + 2 * n + ' × 22', t('Fee Included 2 Each', 'Comisión incluida de 2 por entrada'), t('Guarantee 200', 'Garantía 200')],
        200 - 40 * n, 200 - 44 * n, '200 − ' + 2 * n + ' × (22 − 2)');
    case 'mtt-024':
      return calc([t('Flop Pot ', 'Bote en el flop ') + x, t('Half Pot Each Street','Medio bote en cada ronda')],
        8 * x, 4 * x, x + ' × 2 × 2 × 2');
    case 'mtt-025':
    case 'adv-019': {
      const payout = id === 'mtt-025';
      const high = payout ? 40 + 2 * n : 50 + n;
      const low = payout ? 30 : 50 - n;
      return calc([(payout ? t('Chips ', 'Fichas ') : 'B ') + pct(low), (payout ? t('Prizes ', 'Premios ') : 'A ') + pct(high)],
        high - low, high, high + ' − ' + low);
    }
    case 'tournament-prep':
      return calc([t('Stack 12000', 'Fichas 12000'), t('Big Blind Now 100', 'Ciega grande ahora 100'), t('At Entry ', 'Al entrar ') + 100 * n],
        120 / n, 120, '12000 ÷ ' + 100 * n);
    case 'final-table-sim': {
      const second = index === 1 ? 120 : 60;
      const first = 150 + x;
      const a = second - x;
      const b = first - second;
      const early = t('Third To Second', 'De tercero a segundo');
      const late = t('Second To First', 'De segundo a primero');
      return make([t('Third ', 'Tercero ') + x, t('Second ', 'Segundo ') + second, t('First ', 'Primero ') + first],
        a > b ? early : late, a > b ? late : early, second + ' − ' + x + ' = ' + a + '. ' + first + ' − ' + second + ' = ' + b + '.');
    }
    case 'spins-002':
      return calc([t('Entry 20', 'Entrada 20'), t('Multiplier ', 'Multiplicador ') + n, t('First Gets 75%', 'Primero recibe 75%')],
        15 * n, 20 * n, '20 × ' + n + ' × 75%');
    case 'spins-003':
      return calc([blinds + x + ' / ' + 2 * x, t('Button Limps','El botón paga')], x, 2 * x, 2 * x + ' − ' + x);
    case 'spins-004':
      return calc([blinds + x + ' / ' + 2 * x, t('Button Completes','El botón completa'), t('Big Blind Raises To ', 'La ciega grande sube a ') + 5 * x],
        3 * x, 4 * x, 5 * x + ' − ' + 2 * x);
    case 'spins-005':
      return calc([t('Stack ', 'Fichas ') + 200 * n, blind + '25 → 50'], 4 * n, 8 * n, 200 * n + ' ÷ 50');
    case 'spins-006':
      return calc([t('Button Limps To ', 'El botón paga ') + x, t('Big Blind Raises To ', 'La ciega grande sube a ') + 3 * x, t('Button Reraises To ', 'El botón resube a ') + 7 * x],
        4 * x, 6 * x, 7 * x + ' − ' + 3 * x);
    case 'spins-007':
      return calc([t('First ', 'Primero ') + pct(x), t('Second 35%', 'Segundo 35%'), t('Two Equal Prizes','Dos premios iguales')],
        pct(x + 35), pct(x), pct(x) + ' + 35%');
    case 'spins-008':
    case 'adv-020': {
      const rate = id === 'spins-008' ? pick(20, 40, 60) : pick(10, 25, 50);
      const value = rate - 30;
      return calc([pot + '70', t('Bluff 30', 'Farol 30'), t('Folds ', 'Se retira ') + pct(rate), t('Lose If Called','Pierdes si te pagan')],
        signed(value), signed(-value), '70 × ' + pct(rate) + ' − 30 × ' + pct(100 - rate));
    }
    case 'spins-009':
      return calc([you + 20 * x, t('Rival All In ', 'Rival va con todo por ') + 5 * x, t('Third Player Folds','El tercero se retira')],
        15 * x, 20 * x, 20 * x + ' − ' + 5 * x);
    case 'adv-001':
      return calc([t('Hands 40', 'Manos 40'), t('Raise Chances 20', 'Oportunidades de subir 20'), t('Raises ', 'Subidas ') + n * 2],
        pct(x), pct(x / 2), 2 * n + ' ÷ 20 × 100');
    case 'adv-002': {
      const blocked = index !== 1;
      return make([t('You Hold ', 'Tienes ') + pick('Qs 7c', 'Qh 7s', 'As 2h')], blocked ? 'No' : yes, blocked ? yes : 'No',
        blocked ? t('One of those exact cards is already in your hand.', 'Ya tienes una de esas cartas exactas.')
          : t('Neither exact card is in your hand. The suits matter.', 'No tienes ninguna de esas cartas exactas. Importan los palos.'));
    }
    case 'adv-003':
      return calc([t('Original Fold Rate ', 'Retiradas originales ') + pct(x), t('Locked Rate 65%', 'Frecuencia fijada 65%')],
        65 - x, 65, '100 × (65% − ' + pct(x) + ')');
    case 'adv-004':
      return calc([t('Suited Hands Only', 'Solo cartas del mismo palo'), pick('KQ · KJ · KT', 'AQ · AJ · AT · A9', 'QJ · QT · Q9 · Q8 · Q7')],
        4 * (n + 1), 12 * (n + 1), (n + 1) + ' × 4');
    case 'adv-005':
      return calc([t('Bets ', 'Apuestas ') + 2 * n, t('Checks ', 'Pases ') + (20 - 2 * n), t('No Other Actions','Sin otras acciones')],
        pct(x), pct(100 - x), 2 * n + ' ÷ (' + 2 * n + ' + ' + (20 - 2 * n) + ') × 100');
    case 'adv-006':
      return calc([pot + '60', bet + '20', t('Equity ', 'Equidad ') + pct(x)], signed(x - 20), signed(x), '(60 + 20 + 20) × ' + pct(x) + ' − 20');
    case 'adv-007': {
      const rate = pick(25, 40, 30);
      const betSize = pick(25, 30, 30);
      const even = rate === betSize;
      const tie = t('Break Even', 'Quedar tablas');
      const profit = t('Gain Chips', 'Ganar fichas');
      return make([pot + (100 - betSize), t('Bluff ', 'Farol ') + betSize, t('Folds ', 'Se retira ') + pct(rate)],
        even ? tie : profit, even ? profit : tie, (100 - betSize) + ' × ' + pct(rate) + ' − ' + betSize + ' × ' + pct(100 - rate) + ' = ' + (rate - betSize) + '.');
    }
    case 'adv-008':
      return calc([pct(x) + t(' At 70% Equity', ' con 70% de equidad'), pct(100 - x) + t(' At 20% Equity', ' con 20% de equidad')],
        pct(20 + x / 2), '45%', pct(x) + ' × 70% + ' + pct(100 - x) + ' × 20%');
    case 'adv-009':
    case 'adv-018': {
      const nuts = id === 'adv-009';
      return calc([(nuts ? t('Nut Hands ', 'Manos máximas ') : t('Bluffs ', 'Faroles ')) + n, (nuts ? t('Other Hands ', 'Otras manos ') : t('Strong Hands ', 'Manos fuertes ')) + (10 - n), t('Equal Weights','Pesos iguales')],
        pct(x), pct(100 - x), n + ' ÷ (' + n + ' + ' + (10 - n) + ') × 100');
    }
    case 'adv-010':
      return calc([t('Initial Holdings 30', 'Manos iniciales 30'), t('Blocked ', 'Bloqueadas ') + 3 * n],
        pct(100 - x), pct(x), '(30 − ' + 3 * n + ') ÷ 30 × 100');
    case 'adv-011':
      return calc([pot + x, you + 2 * n * x, rival + n * x], n, n * 2, (n * x) + ' ÷ ' + x);
    case 'adv-012':
      return calc([pot + (100 - x), t('Bluff ', 'Farol ') + x, t('No Fees','Sin comisión')],
        pct(100 - x), pct(x), (100 - x) + ' ÷ (' + (100 - x) + ' + ' + x + ') × 100');
    case 'adv-013': {
      const count = 4 - index;
      return calc([t('Visible Cards ', 'Cartas visibles ') + pick('7d 9s', 'As 9s', 'Ad Ah')],
        count * (count - 1) / 2, count * (count - 1), count + ' × ' + (count - 1) + ' ÷ 2');
    }
    case 'adv-014':
      return calc([pot + 4 * x, t('Target 75%', 'Objetivo 75%')], 3 * x, x, 4 * x + ' × 75%');
    case 'adv-015':
      return calc([t('Table A Bets ', 'Apuestas en A ') + n + ' / 10', t('Table B Bets ', 'Apuestas en B ') + '15 / 30'],
        pct((n + 15) * 2.5), pct((x + 50) / 2), '(' + n + ' + 15) ÷ (10 + 30) × 100');
    case 'adv-016':
      return calc([pot + '70', t('Bluff 30', 'Farol 30'), t('Folds ', 'Retiradas ') + '10% → ' + pct(x)],
        x - 10, x, '(70 + 30) × (' + pct(x) + ' − 10%)');
    case 'adv-017':
      return calc([t('Nut Hands ', 'Manos máximas ') + n * 3, t('Nut Hands Removed ', 'Manos máximas eliminadas ') + n],
        2 * n, n, 3 * n + ' − ' + n);
    case 'study-group':
      return calc([t('Notes 22', 'Notas 22'), t('Bets ', 'Apuestas ') + (2 + 2 * n), t('Two Duplicate Bet Notes','Dos notas de apuesta duplicadas')],
        pct(x), pct(x + 10), '(' + (2 + 2 * n) + ' − 2) ÷ (22 − 2) × 100');
    case 'mixed-strategy-lab':
      return calc([t('Roll 1 To 100', 'Sorteo del 1 al 100'), t('Bet On 1 To ', 'Apuesta del 1 al ') + (x + 5), t('Otherwise Check','Si no, pasa')],
        pct(95 - x), pct(x + 5), '100% − ' + pct(x + 5));
    default: {
      const scene = mental[id]?.[index];
      if (!scene) return null;
      const [valid, english, spanish, whyEn, whyEs] = scene;
      return make([t(english, spanish)], valid ? yes : 'No', valid ? 'No' : yes, t(whyEn, whyEs),
        t('Does This Follow the Principle Above?', '¿Se aplica bien el principio anterior?'));
    }
  }
}

export function trainingExtraExample(gameId, lang, index) {
  if (!Number.isInteger(index) || index < 0 || index >= 3 || typeof gameId !== 'string') return null;
  const base = lang === 'es' ? trainingSampleSpanish(gameId) : trainingSampleLesson(gameId);
  return base ? exercise(gameId, index, lang === 'es', base) : null;
}

export function extraCount(gameId) {
  return trainingExtraExample(gameId, 'en', 0) ? 3 : 0;
}

// [fits the principle, scenario in each language, reason in each language].
const mental = {
  'psy-001': [
    [false, 'After losing twice, you move up a level to get even.', 'Tras perder dos veces subes de nivel para recuperarte.', 'The loss is driving a bigger risk.', 'La pérdida te lleva a arriesgar más.'],
    [true, 'You want revenge and sit out the next orbit.', 'Quieres revancha y descansas una vuelta.', 'A pause interrupts the urge to chase.', 'La pausa frena el impulso de recuperar lo perdido.'],
    [false, 'You reopen a table until your balance recovers.', 'Reabres una mesa hasta recuperar tu saldo.', 'Getting even has replaced your stop plan.', 'Recuperar el saldo ha sustituido tu plan de parar.'],
  ],
  'psy-002': [
    [true, 'With a draw, you check the price and stacks as usual.', 'Con un proyecto, revisas coste y fichas como siempre.', 'You kept your normal sequence.', 'Mantuviste tu rutina habitual.'],
    [false, 'You only count the pot with weak hands.', 'Solo cuentas el bote con manos débiles.', 'Your routine changes with hand strength.', 'Cambias la rutina según la fuerza de la mano.'],
    [true, 'You check position before acting even with aces.', 'Compruebas tu posición incluso con ases.', 'Strong cards still get the normal review.', 'También revisas las manos fuertes.'],
  ],
  'psy-003': [
    [false, 'A river flush beats your set. You judge your flop call by that card.', 'Un color en el river vence a tu trío. Juzgas tu pago del flop por esa carta.', 'The river was unknown on the flop.', 'En el flop no conocías el river.'],
    [false, 'You blame a preflop raise because a rival hit a set later.', 'Culpas a tu subida preflop porque luego el rival ligó trío.', 'The later set was not available information.', 'Aún no sabías que llegaría ese trío.'],
    [true, 'You hide the last two cards to review a lost flop all-in.', 'Ocultas las dos últimas cartas para revisar un all-in perdido en el flop.', 'The review uses only what you knew.', 'Solo usas la información que tenías.'],
  ],
  'psy-004': [
    [true, 'At the final table you count the chips needed to call.', 'En la mesa final cuentas las fichas que cuesta pagar.', 'The price is observable.', 'Puedes verificar el coste.'],
    [false, 'With spectators nearby, you bet to impress them.', 'Con público cerca, apuestas para impresionar.', 'Audience reaction tells you nothing about the pot.', 'La reacción del público no dice nada del bote.'],
    [false, 'A loud countdown makes you assume a bluff.', 'La cuenta atrás te hace suponer que hay un farol.', 'The clock gives no evidence about the hand.', 'El reloj no aporta datos sobre la mano.'],
  ],
  'psy-005': [
    [false, 'You think an ace is due after ten low hands.', 'Crees que ya toca un as tras diez manos bajas.', 'A fresh shuffle resets the deal.', 'Cada reparto parte de una nueva mezcla.'],
    [true, 'You review position after folding for two orbits.', 'Revisas tu posición tras dos vueltas sin jugar.', 'Position affects this decision.', 'La posición sí influye en esta decisión.'],
    [true, 'After a long wait you still check the price.', 'Tras una larga espera aún compruebas el precio.', 'The cost matters regardless of the wait.', 'El coste importa sin importar la espera.'],
  ],
  'psy-006': [
    [true, 'A chip stack hides a bet. You ask the dealer for its size.', 'Una pila tapa una apuesta. Pides al crupier que la cuente.', 'You establish the current price.', 'Confirmas el precio actual.'],
    [false, 'You miss a raise and copy the previous caller.', 'Te pierdes una subida e imitas a quien pagó antes.', 'That player may have faced a different amount.', 'Ese jugador pudo pagar otra cantidad.'],
    [true, 'After an interruption you check the action log.', 'Tras una interrupción revisas el historial de acciones.', 'The log can restore the sequence.', 'El historial permite reconstruir la secuencia.'],
  ],
  'psy-007': [
    [false, 'A successful bluff convinces you its size was perfect.', 'Un farol exitoso te convence de que el tamaño era perfecto.', 'One fold cannot compare other sizes.', 'Una retirada no permite comparar otros tamaños.'],
    [true, 'You review the price even though your draw hit.', 'Revisas el coste aunque completaste tu proyecto.', 'The price was known at the decision.', 'Sabías el coste al decidir.'],
    [false, 'A lost showdown proves to you that folding was best.', 'Crees que perder al mostrar las cartas demuestra que debiste retirarte.', 'A single result leaves other possibilities unseen.', 'Un solo resultado no muestra los demás desenlaces posibles.'],
  ],
  'psy-008': [
    [true, 'You compare several river raises at similar stack depths.', 'Comparas varias subidas del river con cantidades de fichas similares.', 'These decisions share a useful context.', 'Las decisiones comparten un contexto útil.'],
    [false, 'One limp convinces you the player never raises.', 'Un solo pago te convence de que el rival nunca sube.', 'A single chance cannot establish that pattern.', 'Una oportunidad no establece ese patrón.'],
    [true, 'You track both raises and chances to raise.', 'Registras subidas y oportunidades de subir.', 'The second count gives the comparison a denominator.', 'El segundo recuento permite calcular una frecuencia.'],
  ],
  'psy-009': [
    [false, 'You feel distressed and add a second table.', 'Te angustias y añades una segunda mesa.', 'More decisions can increase the pressure.', 'Más decisiones pueden aumentar la presión.'],
    [true, 'You leave when the stakes make you uneasy.', 'Te vas cuando las apuestas te incomodan.', 'Leaving ends exposure to this game.', 'Salir termina tu exposición a esta partida.'],
    [true, 'You switch to a free exercise when the cost feels stressful.', 'Pasas a un ejercicio gratuito cuando el coste te agobia.', 'You can practice without risking money.', 'Puedes practicar sin arriesgar dinero.'],
  ],
  'psy-010': [
    [false, 'You call solely to silence a critic.', 'Pagas solo para callar a quien te critica.', 'A comment gives no price or hand information.', 'Un comentario no determina el coste ni las cartas.'],
    [true, 'You mute chat and recount the pot.', 'Silencias el chat y vuelves a contar el bote.', 'This puts the decision back on verifiable facts.', 'Vuelves a basarte en datos comprobables.'],
    [false, 'You target the player who laughed at your fold.', 'Buscas revancha contra quien se rio de tu retirada.', 'Embarrassment is setting your goal.', 'La vergüenza está guiando tu objetivo.'],
  ],
  'psy-011': [
    [true, 'You miscount twice and leave for a rest.', 'Cuentas mal dos veces y sales a descansar.', 'Repeated errors deserve attention.', 'Los errores repetidos merecen atención.'],
    [false, 'You keep playing while struggling to stay awake.', 'Sigues jugando aunque apenas te mantienes despierto.', 'Drowsiness can undermine the next decision.', 'El sueño puede afectar la siguiente decisión.'],
    [false, 'You skip a planned break after missing two turns to act.', 'Te saltas la pausa tras perder dos turnos de acción.', 'Missed turns are a reason to rest.', 'Perder turnos es una razón para descansar.'],
  ],
  'psy-012': [
    [false, 'You trust a hunch because it feels intense.', 'Confías en una corazonada por su intensidad.', 'Intensity is not an observable pattern.', 'La intensidad no es un patrón observable.'],
    [true, 'You compare this small bet with three similar showdowns.', 'Comparas esta apuesta pequeña con tres manos similares que llegaron al final.', 'The size and prior hands can be checked.', 'Puedes comprobar el tamaño y las manos anteriores.'],
    [true, 'Before reacting you name the change in bet size.', 'Antes de reaccionar identificas el cambio de tamaño de apuesta.', 'A specific change is testable.', 'Un cambio concreto se puede comprobar.'],
  ],
  'psy-013': [
    [true, 'You compare a long pause with this player’s normal pace.', 'Comparas una pausa larga con el ritmo habitual del rival.', 'A baseline helps identify changes.', 'Una referencia ayuda a detectar cambios.'],
    [false, 'A new rival looks away. You decide it always means strength.', 'Un rival nuevo desvía la mirada. Decides que siempre indica fuerza.', 'You lack a baseline for this player.', 'No conoces la conducta habitual de este rival.'],
    [false, 'You treat a constant smile as a new sign of weakness.', 'Tomas una sonrisa constante como señal nueva de debilidad.', 'A constant habit has not changed.', 'Ese hábito sigue igual.'],
  ],
  'psy-014': [
    [true, 'You keep rent money outside your play budget.', 'Dejas el dinero del alquiler fuera de tu presupuesto de juego.', 'Essential costs stay covered.', 'Los gastos esenciales siguen cubiertos.'],
    [false, 'You use grocery funds after reaching your play limit.', 'Usas dinero de la comida al agotar tu límite de juego.', 'Food money belongs outside that limit.', 'El dinero de la comida debe quedar fuera del juego.'],
    [true, 'You skip a game because the entry would touch bill money.', 'Descartas jugar porque la entrada afectaría al dinero de las facturas.', 'You protect a committed expense.', 'Proteges un gasto comprometido.'],
  ],
  'psy-015': [
    [false, 'You double your limit because you won the first hand.', 'Duplicas tu límite porque ganaste la primera mano.', 'The win changed a limit you set in advance.', 'La victoria cambió el límite que fijaste antes.'],
    [false, 'You stay past your stop time to protect a winning streak.', 'Sigues tras la hora de salida para mantener una racha.', 'The streak replaced your time limit.', 'La racha sustituyó tu límite de tiempo.'],
    [true, 'You finish on schedule after a big pot.', 'Terminas a la hora prevista tras un bote grande.', 'Your stop time stayed fixed.', 'Mantuviste la hora de salida.'],
  ],
  'psy-016': [
    [false, 'You conclude a draw never hits after four misses.', 'Concluyes que un proyecto nunca se completa tras fallar cuatro veces.', 'A short run can miss all four times.', 'En una serie corta puedes fallar las cuatro veces.'],
    [true, 'You compare many similar calls before estimating a rate.', 'Comparas muchos pagos parecidos antes de estimar una frecuencia.', 'More comparable cases reduce short-run noise.', 'Más casos comparables reducen el efecto del azar a corto plazo.'],
    [false, 'Two victories convince you the same call always wins.', 'Dos victorias te convencen de que ese pago siempre gana.', 'Two outcomes cannot guarantee the next one.', 'Dos resultados no garantizan el siguiente.'],
  ],
  'psy-017': [
    [true, 'You record positions, stacks and the exact raise.', 'Anotas posiciones, fichas y la subida exacta.', 'Those details let you reconstruct the choice.', 'Esos detalles permiten reconstruir la decisión.'],
    [false, 'Your entire note says unlucky.', 'Tu única nota dice mala suerte.', 'There is no action or price to review.', 'Faltan la acción y el precio para revisar.'],
    [true, 'You save the board and betting order after the hand.', 'Guardas las cartas comunes y el orden de apuestas tras la mano.', 'Both help a later review.', 'Ambos datos ayudan al revisar.'],
  ],
  'psy-018': [
    [false, 'You assume opponents know your unshown fold was a pair.', 'Supones que los rivales saben que tiraste una pareja sin mostrarla.', 'They saw the fold but could not see the rank.', 'Vieron la retirada pero no el valor de las cartas.'],
    [true, 'You distinguish a public raise from your hidden cards.', 'Distingues una subida pública de tus cartas ocultas.', 'Everyone saw the bet size.', 'Todos vieron el tamaño de la apuesta.'],
    [true, 'You count a shown bluff as information others saw.', 'Cuentas un farol mostrado como información visible para los demás.', 'Revealing the cards made that bluff public.', 'Mostrar las cartas hizo público ese farol.'],
  ],
  'psy-019': [
    [true, 'A second player calls. You count the pot again.', 'Paga un segundo rival. Vuelves a contar el bote.', 'The new call changed the total.', 'El nuevo pago cambió el total.'],
    [false, 'The blind doubles and you reuse your old stack depth.', 'Se duplica la ciega y usas tu profundidad anterior.', 'The same chips now buy fewer blinds.', 'Las mismas fichas ahora equivalen a menos ciegas.'],
    [false, 'A familiar flop makes you ignore a new all-in.', 'Un flop conocido te hace ignorar un nuevo all-in.', 'The wager changes the price of continuing.', 'La apuesta cambia el coste de seguir.'],
  ],
  'psy-020': [
    [false, 'Tired and angry, you start a faster game.', 'Con cansancio y enfado empiezas una partida más rápida.', 'Faster play adds decisions before you recover.', 'Jugar más rápido añade decisiones antes de recuperarte.'],
    [true, 'You close the game after repeated mistakes and rising frustration.', 'Cierras la partida tras varios errores y frustración creciente.', 'Stopping prevents further rushed choices.', 'Parar evita más decisiones precipitadas.'],
    [true, 'You leave while distracted and upset about a loss.', 'Te vas al sentir distracción y disgusto por una pérdida.', 'Leaving breaks the cycle of pressured decisions.', 'Salir interrumpe la cadena de decisiones bajo presión.'],
  ],
};
