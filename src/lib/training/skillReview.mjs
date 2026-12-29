import { TRAINING_LIBRARY } from '../../data/TRAINING_LIBRARY.js';
import { catalogCoachingCue } from './catalogCoach.mjs';
import { lessons } from './catalogLessons.mjs';
import { reviewedStudyChoices } from './curriculumLite.mjs';
import { reviewedGameId } from './trainingReviewCoverage.mjs';

// Read the public topic list only. The exercise builder and approval ledger
// contain grading information and must stay out of the lobby bundle.
const topics = {
  jam: 'All-In Pot Odds', steal: 'Break-Even Steals', jamEV: 'All-In Call EV',
  first: 'First Place', second: 'Second Place', prize: 'Prize Equity',
  risk: 'Payout Thresholds', satellite: 'Eliminations', premium: 'Risk Premium',
  ladder: 'Payout Jumps', bounty: 'Bounty Splits', cover: 'Stack Coverage',
  knockout: 'Knockout Rewards', short: 'Chips Remaining', orbit: 'Orbit Costs',
  depth: 'Effective Stacks', spr: 'Stack-To-Pot Ratio', deep: 'Deep Stack Ratio',
  resteal: 'Resteal Profit', squeeze: 'Squeeze Profit', threeBet: 'Three-Bet Pots',
  ante: 'Blinds And Antes', blind: 'Blind Calls', headsUp: 'Heads-Up Prize Equity',
  huLimp: 'Heads-Up Limps', call: 'Pot Odds', side: 'Side Pots',
  defend: 'Blind Defense', raise: 'Pot After A Raise', clock: 'Hands Per Level',
  levels: 'Blind Increases', fees: 'Entry Fees', entry: 'Prize Pool Overlay',
  barrel: 'Three Streets Of Bets', bluff: 'Break-Even Bluffs', size: 'Bet Size',
  open: 'Opening Pot Size', combos: 'Hand Combinations', ev: 'River Call EV',
  called: 'Extra Value From Calls', value: 'Value When Called', plo: 'Pot-Limit Raises',
  ploRaise: 'Calling A Pot Raise', ploHands: 'Omaha Card Pairs', fourBet: 'Four-Bet Pots',
  lead: 'Calling A Flop Lead', outs: 'River Outs', catch: 'Bluff Catching',
  probe: 'Probe Size', price: 'Calling A Raise', over: 'Overbet Size',
  overCall: 'Calling An Overbet', overFold: 'Folds Against Overbets', multi: 'Multiway Pots',
  rake: 'Capped Rake', net: 'Net Profit Per Hand', rakedCall: 'Pot Odds After Rake',
  limp: 'Calling After A Limp', straddle: 'Straddle Profit', straddleDepth: 'Straddle Depth',
  straddleCall: 'Straddle Calls', sample: 'Raise Frequency', denial: 'Equity Denial',
  check: 'Stack Ratio After Checks', jackpot: 'Jackpot Prizes', topTwo: 'Top Two Finishes',
  mix: 'Expected Bets', weighted: 'Weighted Equity', lock: 'Changes In Folds',
  bluffEV: 'Bluff EV', range: 'Card Removal', nut: 'Nut Combinations',
  rate: 'Bet Frequency', mdf: 'Minimum Defense', gap: 'Equity Gap',
};

const DAY = 86_400_000;
const cues = new Map(Object.entries(topics).map(([kind, name]) => [name, catalogCoachingCue(kind)]));

function topicName(gameId, id) {
  const match = /^curated_([a-z0-9-]+)_L1_exercise_([0-9]|[12][0-9])_v1$/.exec(id);
  if (!match || match[1] !== gameId || !Object.hasOwn(lessons, gameId)) return null;
  const [, ...kinds] = lessons[gameId];
  return topics[kinds[Number(match[2]) % kinds.length]] || null;
}

function questionBreakdown(gameId, sessions, now) {
  const questions = new Map();
  const skills = new Map();
  for (const session of sessions) {
    const hands = session.hand_history;
    // Old level-only results, partial histories and multi-decision hands do
    // not have a one-to-one correspondence to the summary's graded hands.
    if (!Array.isArray(hands) || hands.length !== session.hands_played
      || hands.filter(hand => hand?.isCorrect === true).length !== session.correct_count) return null;
    const seen = new Set();
    for (const hand of hands) {
      if (typeof hand?.questionId !== 'string' || !hand.questionId.trim()
        || typeof hand.isCorrect !== 'boolean' || (hand.decisionOrdinal ?? 1) !== 1) return null;
      // Repeated questions must come from different completed attempts.
      if (seen.has(hand.questionId)) return null;
      seen.add(hand.questionId);
      const answers = questions.get(hand.questionId) || [];
      answers.push(hand);
      questions.set(hand.questionId, answers);
      const name = topicName(gameId, hand.questionId);
      if (!name) continue;
      const skill = skills.get(name) || { name, correct: 0, total: 0 };
      skill.total++;
      if (hand.isCorrect) skill.correct++;
      skills.set(name, skill);
    }
  }

  const repeated = { total: 0, first: 0, latest: 0 };
  const recall = { repeatedMisses: 0, corrected: 0, retained: 0, retested: 0, lost: 0 };
  for (const answers of questions.values()) {
    if (answers.length < 2) continue;
    const policy = answers[0].policyChecksum;
    if (typeof policy !== 'string' || !policy.trim() || !answers.every(answer =>
      answer.policyChecksum === policy && typeof answer.answeredAt === 'string'
      && Number.isFinite(Date.parse(answer.answeredAt)))) continue;
    const times = answers.map(answer => Date.parse(answer.answeredAt));
    if (new Set(times).size !== times.length || times.some(time => time > now)) continue;
    // One vote per question, from the last two comparable answers. A second
    // try during the same session/day is not evidence of delayed recall.
    const [latest, previous] = [...answers].sort((a, b) => Date.parse(b.answeredAt) - Date.parse(a.answeredAt));
    if (!previous.isCorrect) {
      if (latest.isCorrect) recall.corrected++;
      else recall.repeatedMisses++;
    } else if (Date.parse(latest.answeredAt) - Date.parse(previous.answeredAt) >= DAY) {
      recall.retested++;
      if (latest.isCorrect) recall.retained++;
      else recall.lost++;
    }
    repeated.total++;
    if (answers[times.indexOf(Math.min(...times))].isCorrect) repeated.first++;
    if (answers[times.indexOf(Math.max(...times))].isCorrect) repeated.latest++;
  }
  return {
    breakdown: {
      distinct: questions.size,
      repeated: repeated.total ? repeated : null,
      skills: [...skills.values()].sort((a, b) => a.correct / a.total - b.correct / b.total || b.total - a.total),
    },
    recall,
  };
}

// get-sessions returns completed, non-practice attempts newest first. Keep
// comparisons inside that window and inside a game, even for shared topics.
export function skillReview(sessions, now = Date.now()) {
  if (!Array.isArray(sessions)) return [];
  const seen = new Set();
  const recent = sessions.slice(0, 10).filter(session => {
    const key = session?.attempt_id || session?.id;
    if (!key || (session.status != null && session.status !== 'completed')
      || session.practiceOnly || session.training_attempts?.practice_only
      || (session.training_attempts?.status != null && session.training_attempts.status !== 'completed')
      || typeof session.game_id !== 'string' || seen.has(key) || session.practice_only || session.trainer_config?.practiceOnly
      || !Number.isSafeInteger(session.hands_played) || session.hands_played < 1
      || !Number.isSafeInteger(session.correct_count) || session.correct_count < 0
      || session.correct_count > session.hands_played) return false;
    seen.add(key);
    return true;
  });
  return reviewedStudyChoices(TRAINING_LIBRARY.filter(game => reviewedGameId(game.id)), recent)
    .filter(choice => choice.score)
    .map(({ game, score }) => {
      const attempts = recent.filter(session => session.game_id === game.id);
      const detail = questionBreakdown(game.id, attempts, now);
      const breakdown = detail?.breakdown ?? null;
      const recall = detail?.recall ?? null;
      const focus = breakdown?.skills.find(skill => skill.correct < skill.total) ?? null;
      const review = reviewTiming(attempts, now);
      const reason = recall?.repeatedMisses ? 'repeat'
        : recall?.lost ? 'recall'
          : review?.due ? 'due'
            : score.correct < score.total ? 'practice' : 'refresh';
      return {
        game, ...score, breakdown, recall, focus, review, reason,
        sessions: attempts.length,
        tip: cues.get(focus?.name)?.reminder || game.focus,
      };
    });
}

// These are suggested study intervals, never eligibility, mastery or forecasts.
// A recent high score gets more space only after another high score on a
// separate day. A lower result shortens the interval immediately.
function reviewTiming(attempts, now) {
  const [last, previous] = attempts;
  const at = typeof last.created_at === 'string' ? Date.parse(last.created_at) : NaN;
  if (!Number.isFinite(at) || at > now || !Number.isFinite(now)) return null;
  const earlier = typeof previous?.created_at === 'string' ? Date.parse(previous.created_at) : NaN;
  const confirmed = at - earlier >= DAY && previous.correct_count / previous.hands_played >= 0.8;
  const accuracy = last.correct_count / last.hands_played;
  const interval = accuracy < 0.6 ? 1 : accuracy < 0.8 ? 3 : confirmed ? 14 : 7;
  const days = Math.floor((now - at) / DAY);
  return { days, interval, due: days >= interval, correct: last.correct_count, total: last.hands_played };
}

const subjects = {
  CASH: 'Cash', MTT: 'Tournaments', SPINS: 'Spins', PSYCHOLOGY: 'Mental Game', ADVANCED: 'Strategy',
};

export function pokerDNA(sessions, { games = TRAINING_LIBRARY, now = Date.now() } = {}) {
  const reviews = skillReview(sessions, now);
  const domains = new Map();
  for (const { game, correct, total } of reviews) {
    const name = subjects[game.category];
    const domain = domains.get(name) || { name, total: 0, correct: 0 };
    domain.total += total;
    domain.correct += correct;
    domains.set(name, domain);
  }

  // Keep the picker in score order. Prioritize a question missed twice,
  // a missed delayed repeat, then a due review before unspaced practice.
  const available = new Set(games.map(game => game.id));
  const choices = reviews.filter(row => available.has(row.game.id));
  const overdue = row => row.review.days - row.review.interval;
  const due = choices.filter(row => row.reason === 'due')
    .sort((left, right) => overdue(right) - overdue(left));
  const suggested = choices.find(row => row.reason === 'repeat')
    ?? choices.find(row => row.reason === 'recall') ?? due[0]
    ?? choices.find(row => row.reason === 'practice') ?? null;
  return { reviews, suggested, domains: [...domains.values()] };
}

// One free introductory round per subject. Only real results populate the
// profile. A choice here never changes the level or bypasses the Arena.
export const placementGames = ['cash-002', 'mtt-001', 'spins-001', 'psy-001', 'adv-013']
  .map(id => TRAINING_LIBRARY.find(game => game.id === id))
  .filter(game => game && !game.vipOnly && reviewedGameId(game.id));

// Keep translated labels keyed to the same reviewed topic IDs. They do
// not participate in ranking, scoring, or question identity.
const spanishLabels = {
  jam: 'Precio de igualar un all-in', steal: 'Umbral de robo', jamEV: 'Valor de igualar un all-in',
  first: 'Primer puesto', second: 'Segundo puesto', prize: 'Valor de los premios',
  risk: 'Umbral de premios', satellite: 'Eliminaciones', premium: 'Prima de riesgo',
  ladder: 'Saltos de premios', bounty: 'Reparto de recompensas', cover: 'Cobertura de fichas',
  knockout: 'Premios por eliminación', short: 'Fichas restantes', orbit: 'Coste de una vuelta',
  depth: 'Fichas efectivas', spr: 'Relación fichas/bote', deep: 'Relación con muchas fichas',
  resteal: 'Ganancia del contrarrobo', squeeze: 'Ganancia del squeeze', threeBet: 'Botes con resubida',
  ante: 'Ciegas y antes', blind: 'Igualar desde las ciegas', headsUp: 'Premios mano a mano',
  huLimp: 'Igualar la ciega mano a mano', call: 'Precio de igualar', side: 'Botes secundarios',
  defend: 'Defensa de ciegas', raise: 'Bote tras una subida', clock: 'Manos por nivel',
  levels: 'Aumento de ciegas', fees: 'Comisiones de entrada', entry: 'Premio garantizado adicional',
  barrel: 'Apuestas en tres calles', bluff: 'Umbral del farol', size: 'Tamaño de la apuesta',
  open: 'Bote de apertura', combos: 'Combinaciones', ev: 'Valor de igualar en el river',
  called: 'Valor adicional al recibir un pago', value: 'Valor cuando igualan', plo: 'Subidas con límite de bote',
  ploRaise: 'Igualar una subida del tamaño del bote', ploHands: 'Pares de cartas en Omaha', fourBet: 'Botes con cuarta apuesta',
  lead: 'Igualar en el flop', outs: 'Cartas favorables en el river', catch: 'Detectar faroles',
  probe: 'Tamaño de la apuesta de prueba', price: 'Igualar una subida', over: 'Tamaño de la sobreapuesta',
  overCall: 'Igualar una sobreapuesta', overFold: 'Retiradas ante sobreapuestas', multi: 'Botes con varios rivales',
  rake: 'Comisión máxima', net: 'Ganancia neta por mano', rakedCall: 'Precio tras la comisión',
  limp: 'Igualar tras un limp', straddle: 'Ganancia del straddle', straddleDepth: 'Fichas en straddles',
  straddleCall: 'Igualar el straddle', sample: 'Frecuencia de subida', denial: 'Negar equity',
  check: 'Relación fichas/bote tras pasar', jackpot: 'Premios del bote especial', topTwo: 'Dos primeros puestos',
  mix: 'Apuestas esperadas', weighted: 'Equity ponderada', lock: 'Cambios en las retiradas',
  bluffEV: 'Valor del farol', range: 'Eliminación de cartas', nut: 'Combinaciones máximas',
  rate: 'Frecuencia de apuesta', mdf: 'Defensa mínima', gap: 'Diferencia de equity',
};
const translations = new Map([
  ...Object.entries(topics).map(([id, name]) => [name, spanishLabels[id]]),
  ['Cash', 'Dinero'], ['Tournaments', 'Torneos'], ['Mental Game', 'Juego mental'], ['Strategy', 'Estrategia'],
]);
const portugueseLabels = {
  jam: 'Preço para pagar um all-in', steal: 'Ponto de equilíbrio do roubo', jamEV: 'Valor ao pagar um all-in',
  first: 'Primeiro lugar', second: 'Segundo lugar', prize: 'Equidade em prêmios',
  risk: 'Limites de premiação', satellite: 'Eliminações', premium: 'Prêmio de risco',
  ladder: 'Saltos de premiação', bounty: 'Divisão da recompensa', cover: 'Cobertura de fichas',
  knockout: 'Prêmios por eliminação', short: 'Fichas restantes', orbit: 'Custo da órbita',
  depth: 'Stacks efetivos', spr: 'Relação stack/pote', deep: 'Relação com stacks grandes',
  resteal: 'Lucro do contra-roubo', squeeze: 'Lucro do squeeze', threeBet: 'Potes com 3-bet',
  ante: 'Blinds e antes', blind: 'Pagar nos blinds', headsUp: 'Equidade em prêmios no heads-up',
  huLimp: 'Limp no heads-up', call: 'Preço para pagar', side: 'Potes paralelos',
  defend: 'Defesa dos blinds', raise: 'Pote após aumento', clock: 'Mãos por nível',
  levels: 'Aumento dos blinds', fees: 'Taxas de entrada', entry: 'Complemento da premiação',
  barrel: 'Apostas nas três rodadas', bluff: 'Equilíbrio do blefe', size: 'Tamanho da aposta',
  open: 'Pote de abertura', combos: 'Combinações de mãos', ev: 'Valor ao pagar no river',
  called: 'Valor extra recebido', value: 'Valor quando pagam', plo: 'Aumentos pot-limit',
  ploRaise: 'Pagar um aumento do tamanho do pote', ploHands: 'Pares de cartas no Omaha', fourBet: 'Potes com 4-bet',
  lead: 'Pagar no flop', outs: 'Outs no river', catch: 'Captura de blefes',
  probe: 'Tamanho da aposta de sondagem', price: 'Pagar um aumento', over: 'Tamanho da overbet',
  overCall: 'Pagar uma overbet', overFold: 'Desistências contra overbets', multi: 'Potes com vários oponentes',
  rake: 'Limite de rake', net: 'Lucro líquido por mão', rakedCall: 'Preço após o rake',
  limp: 'Pagar após um limp', straddle: 'Lucro do straddle', straddleDepth: 'Stack em straddles',
  straddleCall: 'Pagar o straddle', sample: 'Frequência de aumento', denial: 'Negação de equidade',
  check: 'Relação após mesa', jackpot: 'Prêmios do jackpot', topTwo: 'Dois primeiros lugares',
  mix: 'Apostas esperadas', weighted: 'Equidade ponderada', lock: 'Variação nas desistências',
  bluffEV: 'Valor do blefe', range: 'Remoção de cartas', nut: 'Combinações máximas',
  rate: 'Frequência de aposta', mdf: 'Defesa mínima', gap: 'Diferença de equidade',
};
const portuguese = new Map([
  ...Object.entries(topics).map(([id, name]) => [name, portugueseLabels[id]]),
  ['Cash', 'Dinheiro'], ['Tournaments', 'Torneios'], ['Mental Game', 'Jogo mental'], ['Strategy', 'Estratégia'],
]);
export const skillLabel = (label, es, pt) => pt ? portuguese.get(label) || label : es ? translations.get(label) || label : label;
export const skillId = label => Object.keys(topics).find(id => topics[id] === label);

export function skillTrends(data, gameId) {
  if (data?.success !== true || data.gameId !== gameId || !reviewedGameId(gameId)
    || !Array.isArray(data.questions) || !Array.isArray(data.windows) || data.windows.length !== 3) return null;
  const misses = [];
  const skills = new Map();
  const totals = [7, 30, 90].map(() => [0, 0, 0, 0]);
  for (const question of data.questions) {
    const name = topicName(gameId, question?.id);
    if (typeof question?.id !== 'string' || !question.id || !Array.isArray(question.counts) || question.counts.length !== 3) return null;
    if (name && !skills.has(name)) skills.set(name, totals.map(() => [0, 0, 0, 0]));
    for (const [i, counts] of question.counts.entries()) {
      if (!Array.isArray(counts) || counts.length !== 4 || !counts.every(n => Number.isSafeInteger(n) && n >= 0)
        || counts[0] > counts[1] || counts[2] > counts[3]) return null;
      counts.forEach((value, index) => {
        totals[i][index] += value;
        if (name) skills.get(name)[i][index] += value;
      });
    }
    if (question.miss?.parentAttemptId && Number.isFinite(question.miss.at) && question.counts[2][0] < question.counts[2][1]) {
      misses.push({ ...question.miss, gameId, id: question.id, name });
    }
  }
  const periods = [];
  for (const [i, days] of [7, 30, 90].entries()) {
    const window = data.windows[i];
    if (window?.days !== days || typeof window.complete !== 'boolean' || typeof window.priorComplete !== 'boolean') return null;
    const score = ([correct, total, previous, prior]) => ({
      recent: window.complete ? { correct, total } : null,
      prior: window.priorComplete ? { correct: previous, total: prior } : null,
    });
    periods.push({ days, ...score(totals[i]),
      skills: [...skills].map(([name, counts]) => ({ name, ...score(counts[i]) }))
        .filter(row => row.recent?.total || row.prior?.total),
    });
  }
  return { periods, misses, limited: data.limited === true };
}
