// Unscored transfer practice. A ticket only names the prompt. It is neither
// a grading receipt nor a credential for any attempt, completion or award.
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { isDedicatedTrainingGradingReceiptSecret } from './gradingReceiptSecret.mjs';
import { reviewedGameId } from './trainingReviewCoverage.mjs';
import { lessons } from './catalogLessons.mjs';

const ttl = 20 * 60 * 1000;
const invalid = { status: 400, data: { success: false, code: 'INVALID_CHECK' } };
const expired = { status: 409, data: { success: false, code: 'RESTART_CHECK' } };
const ok = data => ({ status: 200, data: { success: true, practiceOnly: true, ...data } });

function topicFor(gameId, skill) {
  if (gameId.startsWith('psy-')) return 'discipline';
  const kinds = lessons[gameId]?.slice(1) || [];
  const kind = kinds.includes(skill) ? skill : kinds[0];
  if (kind === 'outs' || kind === 'combos' || kind === 'rake') return kind;
  if (/^(jam|call|catch|blind|defend|ev|jamEV|price|lead|overCall|ploRaise|rakedCall|straddleCall|huLimp|limp)$/.test(kind)) return 'call';
  if (/^(bluff|bluffEV|steal|squeeze|resteal|mdf|overFold|probe|over|barrel|size)$/.test(kind)) return 'bluff';
  if (/^(first|second|prize|risk|satellite|premium|ladder|bounty|headsUp|knockout|topTwo|jackpot|entry|fees)$/.test(kind)) return 'share';
  if (/^(depth|spr|deep|short|check|cover|orbit|ante|levels|clock|straddleDepth|threeBet|fourBet|open|side|multi|raise|plo)$/.test(kind)) return 'spr';
  if (gameId === 'cash-002' || gameId === 'cash-021') return 'bluff';
  return 'rate';
}

// All arithmetic uses integers. At level 0 the denominator is given,
// level 1 asks the player to build it, level 2 reverses the calculation.
function build({ lang, topic, level, step }, entropy) {
  const t = (en, es, pt) => lang === 'es' ? es : lang === 'pt' ? pt : en;
  const factor = 2 + (entropy[0] + 5 * step) % 13;
  const pct = 10 + 5 * ((entropy[1] + step) % 7);
  const total = 100 * factor;
  const part = pct * factor;
  const reverse = level === 2;
  const simple = level === 0;
  const pctUnit = '%';
  const chips = t('chips', 'fichas', 'fichas');
  const check = (prompt, unit, answer, method) => ({ prompt, unit, answer, explanation: method + ' = ' + answer + ' ' + unit });
  if (topic === 'discipline') {
    const unit = t('decisions', 'decisiones', 'decisões');
    const base = t('Decisions reviewed', 'Decisiones revisadas', 'Decisões revisadas');
    const followed = t('Followed your plan', 'Seguiste tu plan', 'Seguiu o plano');
    if (reverse) return check(`${base}: ${total}. ${followed}: ${pct}%. ` +
      t('How many followed the plan?', '¿Cuántas siguieron el plan?', 'Quantas seguiram o plano?'),
    unit, part, total + ' × ' + pct + '%');
    const missed = t('Departed from your plan', 'Te apartaste del plan', 'Saiu do plano');
    const context = simple ? base + ': ' + total : missed + ': ' + (total - part);
    return check(`${followed}: ${part}. ${context}. ` +
      t('What percentage followed your plan?', '¿Qué porcentaje siguió tu plan?', 'Que porcentagem seguiu o plano?'),
    pctUnit, pct, part + ' ÷ ' + (simple ? total : '(' + part + ' + ' + (total - part) + ')') + ' × 100');
  }
  if (topic === 'outs') {
    const flush = 5 + (entropy[2] + step) % 5;
    const straight = 4 + (entropy[3] + step) % 5;
    const overlap = 1 + (entropy[4] + step) % 2;
    const unique = flush + straight - overlap;
    const cards = t('cards', 'cartas', 'cartas');
    const both = t('In both groups', 'En ambos grupos', 'Nos dois grupos');
    const distinct = t('Distinct outs', 'Outs distintos', 'Outs distintos');
    const list = `Flush: ${flush}. ` + t('Straight', 'Escalera', 'Sequência') + ': ' + straight;
    if (reverse) return check(`${list}. ${distinct}: ${unique}. ${both}?`, cards, overlap, flush + ' + ' + straight + ' − ' + unique);
    const prefix = simple ? t('Total before removing duplicates', 'Total antes de quitar duplicados', 'Total antes de remover duplicatas') + ': ' + (flush + straight) : list;
    return check(`${prefix}. ${both}: ${overlap}. ${distinct}?`, cards, unique, flush + ' + ' + straight + ' − ' + overlap);
  }
  if (topic === 'combos') {
    const aces = 2 + (entropy[2] + step) % 3;
    const kings = 1 + (entropy[3] + step) % 4;
    const a = t('Available aces', 'Ases disponibles', 'Ases disponíveis');
    const k = t('Available kings', 'Reyes disponibles', 'Reis disponíveis');
    const all = t('All AK combinations', 'Todas las combinaciones de AK', 'Todas as combinações de AK');
    if (reverse) return check(`${a}: ${aces}. ${all}: ${aces * kings}. ${k}?`,
      t('kings', 'reyes', 'reis'), kings, aces * kings + ' ÷ ' + aces);
    return check(`${a}: ${aces}. ${k}: ${kings}. ${all}?` + (simple ? t(' Multiply.', ' Multiplica.', ' Multiplique.') : ''),
      t('combinations', 'combinaciones', 'combinações'), aces * kings, aces + ' × ' + kings);
  }
  if (topic === 'rake') {
    const rate = 2 + (entropy[2] + step) % 4;
    const fee = factor * rate;
    const pot = t('Pot before rake', 'Bote antes de la comisión', 'Pote antes do rake');
    const rake = t('Uncapped rake', 'Comisión sin límite', 'Rake sem limite');
    if (reverse) return check(`${rake}: ${rate}% = ${fee} ${chips}. ${pot}?`, chips, total, fee + ' × 100 ÷ ' + rate);
    return check(`${pot}: ${total}. ${rake}: ${rate}%. ` +
      t('How many chips are taken?', '¿Cuántas fichas se cobran?', 'Quantas fichas são descontadas?') +
      (simple ? ` (${total} × ${rate} ÷ 100)` : ''), chips, fee, total + ' × ' + rate + ' ÷ 100');
  }
  if (topic === 'spr') {
    const ratio = 2 + (entropy[2] + 3 * step) % 10;
    const pot = factor * 5;
    const effective = pot * ratio;
    const other = effective + 2 * factor;
    if (reverse) return check(t(
      `SPR is ${ratio}. Stacks are ${other} and ${effective}. How big is the pot?`,
      `El SPR es ${ratio}. Los stacks son ${other} y ${effective}. ¿Cuánto hay en el bote?`,
      `O SPR é ${ratio}. Os stacks são ${other} e ${effective}. Qual é o tamanho do pote?`),
    chips, pot, t('Shorter stack', 'Stack menor', 'Menor stack') + ' ÷ SPR · ' + effective + ' ÷ ' + ratio);
    const stacks = simple ? t('Effective stack', 'Stack efectivo', 'Stack efetivo') + ' ' + effective
      : 'Stacks ' + effective + ' / ' + other;
    return check(stacks + ' · ' + t(`Pot ${pot}. What is the stack-to-pot ratio?`, `Bote ${pot}. ¿Qué SPR hay?`, `Pote ${pot}. Qual é o SPR?`),
      'SPR', ratio, t('Effective stack ÷ pot', 'Stack efectivo ÷ bote', 'Stack efetivo ÷ pote') + ' · ' + effective + ' ÷ ' + pot);
  }
  if (topic === 'rate' || topic === 'share') {
    const prize = topic === 'share';
    const context = prize ? t('ICM chance of winning', 'Probabilidad de ganar según ICM', 'Chance de vencer pelo ICM')
      : t('Bet frequency', 'Frecuencia de apuesta', 'Frequência de aposta');
    const noun = prize ? chips : t('bets', 'apuestas', 'apostas');
    const base = prize ? t('Total chips', 'Fichas totales', 'Total de fichas') : t('Chances to bet', 'Oportunidades de apostar', 'Oportunidades de apostar');
    if (reverse) return check(`${base} ${total} · ${context} ${pct}%. ` + t(`How many ${noun} are yours?`, `¿Cuántas ${noun} son tuyas?`, `Quantas ${noun} são suas?`),
      noun, part, total + ' × ' + pct + '%');
    const rest = total - part;
    const given = simple ? base + ' ' + total : (prize ? t('Others', 'Rivales', 'Adversários') : t('Checks', 'Veces que pasaste', 'Vezes em que deu check')) + ' ' + rest;
    return check(t('You', 'Tú', 'Você') + ' · ' + part + ' ' + noun + '. ' + given + '. ' + context + '?',
      pctUnit, pct, part + ' ÷ ' + (simple ? total : '(' + part + ' + ' + rest + ')') + ' × 100');
  }
  const call = topic === 'call';
  const gap = total - part;
  const pot = call ? gap - part : gap;
  const context = call ? t('Break-even equity for a river call, no rake', 'Equity de equilibrio para pagar en el river sin comisión', 'Equidade de equilíbrio para pagar no river sem rake')
    : t('Fold rate to break even with a pure river bluff, one opponent', 'Frecuencia de retirada necesaria para un farol puro en el river contra un rival', 'Frequência de desistência necessária para um blefe puro no river contra um adversário');
  const base = call ? t('Final pot after calling', 'Bote final tras igualar', 'Pote final após pagar') : t('Pot plus bluff', 'Bote más farol', 'Pote mais blefe');
  const risk = call ? t('Call', 'Pago', 'Pagamento') : t('Bluff', 'Farol', 'Blefe');
  if (reverse) return check(`${context} ${pct}%. ${base} ${total}. ${risk}?`, chips, part, total + ' × ' + pct + '%');
  const given = simple ? base + ' ' + total : call
    ? t(`Pot ${pot} before a bet of ${part}`, `Bote ${pot} antes de una apuesta de ${part}`, `Pote ${pot} antes de uma aposta de ${part}`)
    : t('Pot', 'Bote', 'Pote') + ' ' + pot;
  const denominator = simple ? total : '(' + pot + ' + ' + part + (call ? ' + ' + part : '') + ')';
  return check(`${given}. ${risk} ${part}. ${context}?`, pctUnit, pct, risk + ' ÷ ' + base + ' · ' + part + ' ÷ ' + denominator + ' × 100');
}

export function coachCheck(body, userId, {
  now = Date.now(), secret = process.env.TRAINING_GRADING_RECEIPT_SECRET,
} = {}) {
  if (!userId) return { status: 401, data: { success: false } };
  if (!isDedicatedTrainingGradingReceiptSecret(secret, process.env.SUPABASE_SERVICE_ROLE_KEY)) {
    return { status: 503, data: { success: false, code: 'CHECK_UNAVAILABLE' } };
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return invalid;
  const { gameId, lang, skill, action, ticket, answer } = body;
  if (!reviewedGameId(gameId) || !['en', 'es', 'pt'].includes(lang)) return invalid;
  const mac = (purpose, value) => createHmac('sha256', secret)
    .update('training-coach-v1:' + purpose + ':' + JSON.stringify([userId, gameId, lang, value])).digest();
  const problem = state => build({ ...state, lang }, mac('numbers', state.nonce));
  function issue(state) {
    const { prompt, unit } = problem(state);
    const token = Buffer.from(JSON.stringify(state)).toString('base64url');
    return { prompt, unit, step: state.step, ticket: token + '.' + mac('ticket', token).toString('hex') };
  }
  if (action === 'start' && Object.keys(body).every(k => ['action', 'gameId', 'lang', 'skill'].includes(k))) {
    if (skill != null && !lessons[gameId]?.slice(1).includes(skill)) return invalid;
    return ok({ question: issue({ nonce: randomUUID(), at: now, topic: topicFor(gameId, skill), step: 1, level: 1 }) });
  }
  if (action !== 'grade' || Object.keys(body).some(k => !['action', 'gameId', 'lang', 'ticket', 'answer'].includes(k))
    || !Number.isSafeInteger(answer) || answer < 0 || answer > 99999 || typeof ticket !== 'string'
    || !/^[A-Za-z0-9_-]{1,320}\.[a-f0-9]{64}$/.test(ticket)) return invalid;
  const [token, signature] = ticket.split('.');
  if (!timingSafeEqual(mac('ticket', token), Buffer.from(signature, 'hex'))) return expired;
  const state = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
  if (state.at > now || now - state.at >= ttl) return expired;
  const result = problem(state);
  const correct = answer === result.answer;
  const next = { ...state, step: state.step + 1, level: correct ? Math.min(2, state.level + 1) : 0 };
  return ok({ correct, explanation: result.explanation, question: state.step < 3 ? issue(next) : null });
}
