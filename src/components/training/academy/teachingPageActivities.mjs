// One interactive activity for every teaching page of the Poker Academy
// reader (Course 1, Course 2 and the Spanish edition of Course 1).
//
// Activities are generated from the page's own teaching content, never typed
// by hand per page:
//   - cards on the page: card reading (suit, tap the named card), suit counts,
//     starting-hand notation, the best five-card hand (Hold'em and Omaha) and
//     showdown winners, all computed with showdownEvaluator.js;
//   - chips: the total value of the chips shown;
//   - a calculation box: pick the authored result against altered results;
//   - a table diagram: the dealer button seat, or which seat acts last after
//     the flop;
//   - a two-part situation: match the situation to its action;
//   - text with a figure: pick the page's sentence against the same sentence
//     with that figure altered;
//   - any other text: recall which point this page made.
//
// The choice of activity, the option ids, every number and every card code
// depend only on data the Spanish overlay copies from English (es/overlay.mjs:
// card codes, chip values, seats, page layout) or on figures both languages
// print identically. A Spanish page therefore gets the same activity, ids,
// numbers and cards as its English page, with Spanish text.
// __tests__/academy-teaching-page-activities.law.test.mjs proves this for
// every teaching page.

import { evaluateBestHand, evaluateFiveCards, normalizeCardCode, resolveShowdown } from '../../../lib/academy/showdownEvaluator.js';
import { cardAccessibleName } from './cardAccessibleName.mjs';
import { AUTHORED_ACTIVITY_INDEX } from '../../../content/academy/activities/authoredActivityCards.mjs';
import { authoredKeyFor } from '../../../content/academy/activities/authoredKey.mjs';

// Node callers register the full authored library (the activities index). The
// reader passes one lesson's fetched entries instead, so the library never
// enters a page bundle.
let authoredResolver = null;
export function setAuthoredActivityResolver(resolver) {
  authoredResolver = typeof resolver === 'function' ? resolver : null;
}

/** One page's authored activity in a language from a lesson's entries. Course 2 has no Spanish edition, so it falls back to English. */
export function authoredActivityFromEntries(entries, lessonId, pageIndex, lang = 'en') {
  const entry = entries && typeof entries === 'object' ? entries[String(pageIndex)] : null;
  if (!entry || typeof entry !== 'object') return null;
  const language = lang === 'es' ? 'es' : 'en';
  if (entry[language]) return entry[language];
  return String(lessonId || '').startsWith('lesson-c2-') ? entry.en || null : null;
}

const SUIT_SYMBOL = Object.freeze({ s: '♠', h: '♥', d: '♦', c: '♣' });
const RANK_ORDER = '23456789TJQKA';
const POSTFLOP_ORDER = ['SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ', 'CO', 'BTN'];
const SIX_MAX = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
const SEVEN_SEATS = ['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
const NINE_MAX = ['UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];

// Menu labels are nouns. In a sentence, some hands need an article
// (a flush) and others stand on their own (two pair).
function handInSentence(label, lang) {
  if (lang === 'es') {
    if (label === 'Carta alta') return 'una mano de carta alta';
    if (['Pareja', 'Escalera', 'Escalera de color', 'Escalera real'].includes(label)) return 'una ' + label.toLowerCase();
    if (['Trío', 'Full'].includes(label)) return 'un ' + label.toLowerCase();
    return label.toLowerCase();
  }
  if (label === 'High Card') return 'a high-card hand';
  if (['One Pair', 'Two Pair', 'Three Of A Kind', 'Four Of A Kind'].includes(label)) return label.toLowerCase();
  return 'a ' + label.toLowerCase();
}

const COPY = Object.freeze({
  en: Object.freeze({
    title: 'Quick Activity',
    reset: 'Reset',
    resetLabel: 'Reset This Activity',
    correct: 'Correct',
    notThisOne: 'Not This One',
    correctLead: 'Correct. ',
    retryLead: 'Not quite. Try another answer. ',
    suitPrompt: 'What is the suit of this card?',
    suitNames: { s: 'Spades', h: 'Hearts', d: 'Diamonds', c: 'Clubs' },
    suitExplain: (symbol, name) => `The symbol ${symbol} shows the suit, so this card is the ${name}.`,
    tapPrompt: name => `Tap the ${name}.`,
    tapExplain: (name, code) => `The ${name} shows ${code}: read the rank first, then the suit.`,
    suitCountPrompt: 'How many different suits appear in these cards?',
    suitCountExplain: (suits, count) => count === 1 ? `Only one suit appears: ${suits}.` : `The ${count} suits shown are ${suits}.`,
    notationPrompt: 'How is this starting hand written?',
    notationExplain: {
      pair: (label) => `Two cards of the same rank make a pocket pair, written ${label} without a suited or offsuit suffix.`,
      suited: (label) => `Both cards share a suit, so the hand is written ${label}, with "s" for suited.`,
      offsuit: (label) => `The suits are different, so the hand is written ${label}, with "o" for offsuit.`,
    },
    bestHandPrompt: 'What is your best five-card hand?',
    bestHandOmahaPrompt: 'In Omaha, use exactly two hole cards and three board cards. What is your best five-card hand?',
    boardHandPrompt: 'What is the best five-card hand these cards make?',
    bestHandExplain: (cards, category) => `The best five cards are ${cards}. Together they make ${handInSentence(category)}.`,
    categories: ['High Card', 'One Pair', 'Two Pair', 'Three Of A Kind', 'Straight', 'Flush', 'Full House',
      'Four Of A Kind', 'Straight Flush', 'Royal Flush'],
    showdownPrompt: 'Both hands are shown. Who wins the pot?',
    showdownOptions: { hero: 'You win', villain: 'Your opponent wins', split: 'The pot is split' },
    showdownExplain: (hero, villain, winner, sameType) => {
      const verdict = winner === 'hero' ? 'Your hand is better, so you win the pot.'
        : winner === 'villain' ? 'Your opponent’s hand is better, so they win the pot.'
          : 'Both players have the same five-card hand, so the pot is split.';
      const kicker = sameType && winner !== 'split' ? ' Both hands are in the same category. Compare the ranks that make each hand first, then any kickers in order.' : '';
      return `You have ${handInSentence(hero)}. Your opponent has ${handInSentence(villain)}.${kicker} ${verdict}`;
    },
    chipsPrompt: 'Add up every chip shown. What are they worth in total?',
    chipsExplain: (sum, total) => `${sum} = ${total}.`,
    mathPrompt: 'Which result does this calculation give?',
    mathExplain: result => `The page works it out: ${result}`,
    mathPartsPrompt: 'Which line is the result of this calculation?',
    buttonPrompt: 'Which seat has the dealer button?',
    buttonExplain: 'BTN is the button. With three or more players, the next two players clockwise usually post the small and big blinds. Heads-up, the button posts the small blind.',
    lastPrompt: 'Which of these seats acts last after the flop?',
    lastExplain: (seat, name) => `After the flop, start with the first player who can act clockwise from the button. Of these seats, ${seat} (${name}) acts last.`,
    situationPrompt: label => `Match the situation: “${label}”. Which goes with it?`,
    situationExplain: (label, action) => `${label}: ${action}.`,
    figurePrompt: 'Which statement matches this page?',
    figureExplain: sentence => `The page says: “${sentence}”`,
    recallPrompt: 'Which point did this page make?',
    recallExplain: sentence => `This page taught: “${sentence}”`,
    seatLabel: (seat, name) => `${seat} (${name})`,
    and: ' and ',
    checkAnswer: 'Check Answer',
    tryAgain: 'Try Again',
    undo: 'Undo',
    multiHint: 'Select Every Answer That Applies, Then Check.',
    orderHint: 'Tap The Options In The Right Order.',
    yourOrder: 'Your Order',
    correctOrder: 'Correct Order',
    orderEmpty: 'Tap An Option Below To Start.',
    multiMissed: 'You missed at least one right answer.',
    multiExtra: 'At least one choice you picked is not right.',
    orderWrongLead: 'Not quite. Compare your order with the correct order. ',
    selected: 'Selected',
    placed: step => `Step ${step}`,
    scenarioLabel: 'The Spot',
    scenario: { position: 'Position', hero: 'Your Hand', board: 'Board', villain: 'Opponent Shows', pot: 'Pot', toCall: 'To Call', stack: 'Your Stack' },
    // Where a drawn card sits, as a screen reader says it after the card's
    // name ("king of clubs, Your Opponent's Hand"). Cards inside an answer are
    // named by that answer, so two answers that show the same card differ.
    cardPlace: { hero: 'Your Hand', board: 'The Board', villain: "Your Opponent's Hand" },
    answerCards: number => `Answer ${number}`,
    noBoard: 'Preflop',
    streak: (right, tried, streak) => `Lesson Score: ${right} Of ${tried} Right` + (streak > 1 ? ` · Streak ${streak}` : ''),
  }),
  es: Object.freeze({
    title: 'Actividad Rápida',
    reset: 'Reiniciar',
    resetLabel: 'Reiniciar Esta Actividad',
    correct: 'Correcto',
    notThisOne: 'Esta No',
    correctLead: 'Correcto. ',
    retryLead: 'Todavía no. Prueba otra respuesta. ',
    suitPrompt: '¿De qué palo es esta carta?',
    suitNames: { s: 'Picas', h: 'Corazones', d: 'Diamantes', c: 'Tréboles' },
    suitExplain: (symbol, name) => `El símbolo ${symbol} indica el palo: esta carta es ${name}.`,
    tapPrompt: name => `Toca ${name}.`,
    tapExplain: (name, code) => `${name.charAt(0).toUpperCase() + name.slice(1)} se ve como ${code}: primero el valor y después el palo.`,
    suitCountPrompt: '¿Cuántos palos distintos aparecen en estas cartas?',
    suitCountExplain: (suits, count) => count === 1 ? `El único palo es ${suits}.` : `Los ${count} palos son ${suits}.`,
    notationPrompt: '¿Cómo se escribe esta mano inicial?',
    notationExplain: {
      pair: (label) => `Dos cartas del mismo valor forman un par en mano, que se escribe ${label} sin sufijo.`,
      suited: (label) => `Las dos cartas son del mismo palo, así que la mano se escribe ${label}, con "s" de suited.`,
      offsuit: (label) => `Los palos son distintos, así que la mano se escribe ${label}, con "o" de offsuit.`,
    },
    bestHandPrompt: '¿Cuál es tu mejor mano de cinco cartas?',
    bestHandOmahaPrompt: 'En Omaha debes usar exactamente dos cartas propias y tres comunitarias. ¿Cuál es tu mejor mano de cinco cartas?',
    boardHandPrompt: '¿Cuál es la mejor mano de cinco cartas que forman estas cartas?',
    bestHandExplain: (cards, category) => `Las mejores cinco cartas son ${cards}. El resultado es ${handInSentence(category, 'es')}.`,
    categories: ['Carta alta', 'Pareja', 'Doble pareja', 'Trío', 'Escalera', 'Color', 'Full',
      'Póker', 'Escalera de color', 'Escalera real'],
    showdownPrompt: 'Se muestran las dos manos. ¿Quién gana el bote?',
    showdownOptions: { hero: 'Ganas tú', villain: 'Gana tu rival', split: 'El bote se divide' },
    showdownExplain: (hero, villain, winner, sameType) => {
      const verdict = winner === 'hero' ? 'Tu mano es mejor, así que ganas el bote.'
        : winner === 'villain' ? 'La mano de tu rival es mejor, así que gana el bote.'
          : 'Los dos tienen la misma mano de cinco cartas, así que el bote se divide.';
      const kicker = sameType && winner !== 'split' ? ' Las dos manos son del mismo tipo. Compara primero los valores que forman la jugada y luego las cartas de desempate en orden.' : '';
      return `Tienes ${handInSentence(hero, 'es')}. Tu rival tiene ${handInSentence(villain, 'es')}.${kicker} ${verdict}`;
    },
    chipsPrompt: 'Suma todas las fichas que ves. ¿Cuánto valen en total?',
    chipsExplain: (sum, total) => `${sum} = ${total}.`,
    mathPrompt: '¿Qué resultado da este cálculo?',
    mathExplain: result => `La página lo calcula así: ${result}`,
    mathPartsPrompt: '¿Qué línea es el resultado de este cálculo?',
    buttonPrompt: '¿Qué asiento tiene el botón del crupier?',
    buttonExplain: 'BTN es el botón. Con tres o más jugadores, los dos siguientes en sentido horario suelen poner la ciega pequeña y la grande. Con dos jugadores, el botón pone la ciega pequeña.',
    lastPrompt: '¿Cuál de estos asientos actúa último después del flop?',
    lastExplain: (seat, name) => `Después del flop empieza quien pueda actuar primero a la izquierda del botón, en sentido horario. De estos asientos, ${seat} (${name}) actúa al final.`,
    situationPrompt: label => `Relaciona la situación: «${label}». ¿Qué le corresponde?`,
    situationExplain: (label, action) => `${label}: ${action}.`,
    figurePrompt: '¿Qué frase coincide con esta página?',
    figureExplain: sentence => `La página dice: «${sentence}»`,
    recallPrompt: '¿Qué idea explicó esta página?',
    recallExplain: sentence => `Esta página enseñó: «${sentence}»`,
    seatLabel: (seat, name) => `${seat} (${name})`,
    and: ' y ',
    checkAnswer: 'Comprobar Respuesta',
    tryAgain: 'Intentar De Nuevo',
    undo: 'Deshacer',
    multiHint: 'Elige Todas Las Respuestas Correctas Y Luego Comprueba.',
    orderHint: 'Toca Las Opciones En El Orden Correcto.',
    yourOrder: 'Tu Orden',
    correctOrder: 'Orden Correcto',
    orderEmpty: 'Toca Una Opción Para Empezar.',
    multiMissed: 'Te faltó al menos una respuesta correcta.',
    multiExtra: 'Al menos una de tus opciones no es correcta.',
    orderWrongLead: 'Todavía no. Compara tu orden con el orden correcto. ',
    selected: 'Elegida',
    placed: step => `Paso ${step}`,
    scenarioLabel: 'La Situación',
    scenario: { position: 'Posición', hero: 'Tu Mano', board: 'Mesa', villain: 'Tu Rival Muestra', pot: 'Bote', toCall: 'Para Igualar', stack: 'Tu Stack' },
    noBoard: 'Preflop',
    streak: (right, tried, streak) => `Puntaje De La Lección: ${right} De ${tried} ${right === 1 ? 'Correcta' : 'Correctas'}` + (streak > 1 ? ` · Racha ${streak}` : ''),
  }),
});

const SEAT_NAMES = Object.freeze({
  en: { BTN: 'button', SB: 'small blind', BB: 'big blind', CO: 'cutoff', UTG: 'under the gun',
    'UTG+1': 'one seat after under the gun', 'UTG+2': 'two seats after under the gun', LJ: 'lojack', HJ: 'hijack', MP: 'middle position' },
  es: { BTN: 'botón', SB: 'ciega pequeña', BB: 'ciega grande', CO: 'cutoff', UTG: 'under the gun',
    'UTG+1': 'un asiento después de under the gun', 'UTG+2': 'dos asientos después de under the gun', LJ: 'lojack', HJ: 'hijack', MP: 'posición media' },
});

export function activityCopy(lang) {
  return lang === 'es' ? COPY.es : COPY.en;
}

/**
 * Where an activity card sits, in words for its accessible name: 'hero',
 * 'board' or 'villain' in the scenario table, 'answer' with the answer's
 * number, or anything else for a card shown under the question. A language
 * without its own wording uses the visible labels it already has.
 */
export function activityCardContext(copy, where, number) {
  if (where === 'answer') return copy.answerCards ? copy.answerCards(number) : copy.title;
  if (where === 'hero' || where === 'board' || where === 'villain') return (copy.cardPlace || copy.scenario)[where];
  return copy.title;
}

// FNV-1a: a stable 32-bit hash, so every choice is the same on every device.
function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// Display order depends only on the activity id and option ids, so both
// languages show the same order and the answer is not always first.
function orderOptions(activityId, options) {
  return [...options].sort((a, b) => hash(activityId + '|' + a.id) - hash(activityId + '|' + b.id) || (a.id < b.id ? -1 : 1));
}

function normalizedCode(code) {
  return normalizeCardCode(String(code || '')) || null;
}

function uniqueCodes(codes) {
  const out = [];
  for (const code of codes) {
    const normal = normalizedCode(code);
    if (normal && !out.includes(normal)) out.push(normal);
  }
  return out;
}

function lessonStage(lessonId) {
  const id = String(lessonId || '');
  if (id.startsWith('lesson-c2-')) return { phase: 6, course: 1 };
  const match = id.match(/^lesson-(\d+)-(\d+)-\d+$/);
  return match ? { phase: Number(match[1]), course: Number(match[2]) } : { phase: 6, course: 1 };
}

// Hand rankings are taught in Course 1.2, starting-hand notation in Lesson
// 2.1.1 and position after the flop in Course 1.4. An activity never asks for
// something the learner has not been taught yet.
function taught(lessonId) {
  const { phase, course } = lessonStage(lessonId);
  return {
    rankings: phase > 1 || course >= 2,
    notation: phase >= 2,
    firstCourse: phase === 1 && course === 1,
  };
}

const cardWords = (codes, lang) => codes.map(code => cardAccessibleName(code, undefined, lang));

function joinWords(list, lang) {
  const and = activityCopy(lang).and;
  if (list.length <= 1) return list[0] || '';
  return list.slice(0, -1).join(', ') + and + list[list.length - 1];
}

function rankValue(code) {
  return RANK_ORDER.indexOf(code[0]);
}

// ---------------------------------------------------------------- cards

// "la reina de picas", "el as de picas": Spanish card names take an article.
function namedCard(code, lang) {
  const name = cardAccessibleName(code, undefined, lang);
  return lang === 'es' ? (/^(reina|jota)/.test(name) ? 'la ' : 'el ') + name : name;
}

function suitActivity(base, code, lang) {
  const copy = activityCopy(lang);
  const suit = code[1];
  return {
    ...base, kind: 'card-suit', prompt: copy.suitPrompt, cards: [code],
    options: ['s', 'h', 'd', 'c'].map(id => ({ id, label: `${copy.suitNames[id]} ${SUIT_SYMBOL[id]}` })),
    answerId: suit,
    explanation: copy.suitExplain(SUIT_SYMBOL[suit], namedCard(code, lang)),
  };
}

function tapCardActivity(base, codes, lang) {
  const copy = activityCopy(lang);
  const target = codes[hash(base.id + ':target') % codes.length];
  const name = namedCard(target, lang);
  return {
    ...base, kind: 'tap-card', prompt: copy.tapPrompt(name), cards: codes,
    options: codes.map(code => ({ id: code, card: code, label: cardAccessibleName(code, undefined, lang) })),
    answerId: target,
    explanation: copy.tapExplain(name, (target[0] === 'T' ? '10' : target[0]) + SUIT_SYMBOL[target[1]]),
  };
}

function suitCountActivity(base, codes, lang) {
  const copy = activityCopy(lang);
  const suits = [...new Set(codes.map(code => code[1]))];
  const max = Math.min(4, codes.length);
  return {
    ...base, kind: 'suit-count', prompt: copy.suitCountPrompt, cards: codes,
    options: Array.from({ length: max }, (_, index) => ({ id: String(index + 1), label: String(index + 1) })),
    answerId: String(suits.length),
    explanation: copy.suitCountExplain(joinWords(suits.map(suit => copy.suitNames[suit].toLowerCase() + ' ' + SUIT_SYMBOL[suit]), lang), suits.length),
  };
}

function notationActivity(base, codes, lang) {
  const copy = activityCopy(lang);
  const [high, low] = [...codes].sort((a, b) => rankValue(b) - rankValue(a));
  const answerId = high[0] === low[0] ? 'pair' : high[1] === low[1] ? 'suited' : 'offsuit';
  const pair = high[0] + high[0];
  const labels = answerId === 'pair'
    ? { pair, suited: pair + 's', offsuit: pair + 'o' }
    : { pair: high[0] + high[0], suited: high[0] + low[0] + 's', offsuit: high[0] + low[0] + 'o' };
  return {
    ...base, kind: 'hand-notation', prompt: copy.notationPrompt, cards: codes,
    options: ['pair', 'suited', 'offsuit'].map(id => ({ id, label: labels[id] })),
    answerId,
    explanation: copy.notationExplain[answerId](labels[answerId]),
  };
}

function combinations(list, size) {
  if (size === 0) return [[]];
  const out = [];
  list.forEach((item, index) => {
    for (const rest of combinations(list.slice(index + 1), size - 1)) out.push([item, ...rest]);
  });
  return out;
}

// Omaha: exactly two hole cards and three board cards.
function bestOmahaHand(hole, board) {
  let best = null;
  for (const two of combinations(hole, 2)) {
    for (const three of combinations(board, 3)) {
      const result = evaluateFiveCards([...two, ...three]);
      if (!best || result.score > best.score) best = result;
    }
  }
  return best;
}

function categoryOptions(category, lang) {
  const copy = activityCopy(lang);
  // Four neighbouring rungs of the hand-ranking ladder, the answer among them.
  const start = Math.max(0, Math.min(category - 1, copy.categories.length - 4));
  return [0, 1, 2, 3].map(step => ({ id: 'category-' + (start + step), label: copy.categories[start + step] }));
}

function bestHandActivity(base, { hero = [], board = [] }, lang) {
  const copy = activityCopy(lang);
  const omaha = hero.length === 4;
  const result = omaha ? bestOmahaHand(hero, board) : evaluateBestHand([...hero, ...board]);
  const prompt = !hero.length ? copy.boardHandPrompt : omaha ? copy.bestHandOmahaPrompt : copy.bestHandPrompt;
  return {
    ...base, kind: omaha ? 'best-hand-omaha' : 'best-hand', prompt, cards: [],
    options: categoryOptions(result.category, lang),
    answerId: 'category-' + result.category,
    explanation: copy.bestHandExplain(joinWords(cardWords(result.bestFive, lang), lang), copy.categories[result.category]),
    math: { category: result.category, bestFive: result.bestFive },
  };
}

function showdownActivity(base, { hero, villain, board }, lang) {
  const copy = activityCopy(lang);
  const result = resolveShowdown(hero, villain, board);
  const answerId = result.winner === 'A' ? 'hero' : result.winner === 'B' ? 'villain' : 'split';
  return {
    ...base, kind: 'showdown', prompt: copy.showdownPrompt, cards: [],
    options: ['hero', 'villain', 'split'].map(id => ({ id, label: copy.showdownOptions[id] })),
    answerId,
    explanation: copy.showdownExplain(copy.categories[result.playerA.category], copy.categories[result.playerB.category],
      answerId, result.playerA.category === result.playerB.category),
    math: { hero: result.playerA.category, villain: result.playerB.category, winner: answerId },
  };
}

function cardsActivity(base, page, lang, lessonId) {
  const when = taught(lessonId);
  if (page.examples?.length) {
    const codes = uniqueCodes(page.examples.flatMap(example => example.cards || []));
    if (codes.length === 1) return suitActivity(base, codes[0], lang);
    return codes.length ? tapCardActivity(base, codes, lang) : null;
  }
  if (Array.isArray(page.cards)) {
    const codes = uniqueCodes(page.cards);
    if (codes.length === 1) return suitActivity(base, codes[0], lang);
    if (codes.length === 2) return when.notation ? notationActivity(base, codes, lang) : tapCardActivity(base, codes, lang);
    if (codes.length === 3) return suitCountActivity(base, codes, lang);
    if (codes.length >= 5 && when.rankings) return bestHandActivity(base, { board: codes }, lang);
    return tapCardActivity(base, codes, lang);
  }
  const hero = uniqueCodes(page.cards.hero || []);
  const board = uniqueCodes(page.cards.board || []);
  const villain = uniqueCodes(page.cards.villain || []);
  if (hero.length === 2 && villain.length === 2 && board.length === 5) return showdownActivity(base, { hero, villain, board }, lang);
  if ((hero.length === 2 || hero.length === 4) && board.length >= 3 && when.rankings) return bestHandActivity(base, { hero, board }, lang);
  if (!hero.length && board.length >= 5 && when.rankings) return bestHandActivity(base, { board }, lang);
  if (!hero.length && board.length >= 3) return suitCountActivity(base, board, lang);
  if (hero.length === 2 && !board.length && when.notation) return notationActivity(base, hero, lang);
  const all = uniqueCodes([...hero, ...board, ...villain]);
  if (all.length === 1) return suitActivity(base, all[0], lang);
  return all.length ? tapCardActivity(base, all, lang) : null;
}

// ---------------------------------------------------------------- chips

function formatNumber(value, grouped) {
  const rounded = Math.round(value * 1e6) / 1e6;
  if (!grouped) return String(rounded);
  const [whole, fraction] = String(rounded).split('.');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction ? '.' + fraction : '');
}

function chipsActivity(base, page, lang) {
  const copy = activityCopy(lang);
  const rows = page.chips.filter(chip => Number.isFinite(chip.denomination) && chip.denomination > 0)
    .map(chip => ({ count: Number.isFinite(chip.count) && chip.count > 0 ? chip.count : 1, denomination: chip.denomination }));
  if (!rows.length) return null;
  const total = rows.reduce((sum, row) => sum + row.count * row.denomination, 0);
  const largest = Math.max(...rows.map(row => row.denomination));
  const wrong = [];
  for (const value of [total + largest, total - largest, total * 2, Math.floor(total / 2), total + 2 * largest, total * 3]) {
    if (value > 0 && value !== total && !wrong.includes(value) && wrong.length < 3) wrong.push(value);
  }
  const grouped = total >= 10000;
  return {
    ...base, kind: 'chip-total', prompt: copy.chipsPrompt, cards: [],
    options: [{ id: 'total', label: formatNumber(total, grouped) },
      ...wrong.map((value, index) => ({ id: 'other-' + (index + 1), label: formatNumber(value, grouped) }))],
    answerId: 'total',
    explanation: copy.chipsExplain(rows.map(row => `${row.count} × ${row.denomination}`).join(' + '), formatNumber(total, grouped)),
    math: { total, values: [total, ...wrong] },
  };
}

// ---------------------------------------------------------------- figures

const LABEL_WORDS = /(?<!\p{L})(?:course|courses|lesson|lessons|phase|phases|day|days|unit|units|hand|step|observation|chapter|level|levels|tier|tiers|page|round|curso|cursos|lecci[oó]n|lecciones|fase|fases|d[ií]a|d[ií]as|unidad|unidades|mano|paso|observaci[oó]n|cap[ií]tulo|nivel|niveles|p[aá]gina|ronda)\s*$/iu;

/**
 * Figures in a passage that an activity may alter: plain quantities, not
 * course or lesson numbers, stakes or fractions written with a slash, card
 * codes, years or sequences such as A-2-3-4-5. Returns { value, text, index }.
 */
export function alterableFigures(text) {
  const out = [];
  const source = String(text || '');
  for (const match of source.matchAll(/\d[\d.,]*\d|\d/g)) {
    let raw = match[0];
    // A sentence may end on a figure ("... 52."): drop trailing punctuation.
    raw = raw.replace(/[.,]+$/, '');
    const index = match.index;
    if (!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(raw)) continue;
    const before = source.slice(0, index);
    const after = source.slice(index + raw.length);
    const prev = before.slice(-1);
    const next = after.slice(0, 1);
    // A hyphen after a word ("top-15%") still introduces a quantity; one after a
    // figure or card ("20%-24%", "A-2-3-4-5") belongs to a range or sequence.
    if (/[-–]/.test(prev) ? !/\p{L}[-–]$/u.test(before) || /(?:^|[^\p{L}])[AKQJT][-–]$/u.test(before) : /[\p{L}\d/+·:]/u.test(prev)) continue;
    if (/^[/\-–x×:]\d/.test(after) || /^[/♠♥♦♣]/.test(after) || next === '/' || /^[\-–]\d/.test(after)) continue;
    if (/^\s?(?:[♠♥♦♣])/.test(after)) continue;
    // Starting-hand notation (86s, 72o, 33+) names cards, not a quantity.
    if (/^(?:[so](?![\p{L}])|[so]?\+)/u.test(after)) continue;
    // Names such as 3-bet, 6-max, 15-to-1 or 5-high are words, not quantities.
    if (/^[-–](?:bet\w*|to\b|max\b|handed\b|way\b|high\b|low\b|gap\w*|cards?\b|of\b|in\b|on\b)/i.test(after)) continue;
    if (LABEL_WORDS.test(before.slice(-20))) continue;
    // A list number ("4. Button") or a ratio's other side ("15-to-1").
    if (!before.trim() && /^[.)]\s/.test(after)) continue;
    if (/(?:^|[^\p{L}])(?:to|a)[-–]$/iu.test(before)) continue;
    const value = Number(raw.replace(/,/g, ''));
    if (!Number.isFinite(value) || value <= 0) continue;
    if (/^(?:19|20)\d\d$/.test(raw)) continue;
    out.push({ value, text: raw, index });
  }
  return out;
}

function decimals(text) {
  return (text.split('.')[1] || '').length;
}

// Three altered values for an authored figure, kept in its written style.
export function alteredFigures(figure) {
  const places = decimals(figure.text);
  const grouped = figure.text.includes(',');
  const round = value => Number(value.toFixed(places));
  const v = figure.value;
  const candidates = places === 0
    ? [v * 2, v >= 4 ? Math.round(v / 2) : v + 1, v * 3, v + 2, v * 4, v + 3]
    : [round(v * 2), round(v / 2), round(v * 3), round(v + 1), round(v + 2)];
  const out = [];
  for (const value of candidates) {
    if (value > 0 && value !== v && !out.some(item => item.value === value) && out.length < 3) {
      const [whole, fraction] = value.toFixed(places).split('.');
      const text = (grouped ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : whole) + (fraction ? '.' + fraction : '');
      out.push({ value, text });
    }
  }
  return out;
}

const SENTENCE_BREAK = /(?<=[.!?…])\s+(?=[\p{Lu}¿¡“"«(])/u;

function sentenceAround(text, index) {
  let start = 0;
  for (const part of text.split(SENTENCE_BREAK)) {
    const at = text.indexOf(part, start);
    if (index >= at && index < at + part.length) return { sentence: part, offset: index - at };
    start = at + part.length;
  }
  return { sentence: text, offset: index };
}

/**
 * The sentence that best states a passage's point: the first sentence long
 * enough to carry an idea (a short lead-in such as "You have a queen." is
 * skipped), otherwise the longest one.
 */
export function keySentence(text) {
  const sentences = String(text || '').split(SENTENCE_BREAK).map(part => part.trim()).filter(Boolean);
  return sentences.find(sentence => sentence.length >= 45) ||
    sentences.reduce((longest, sentence) => sentence.length > longest.length ? sentence : longest, '');
}

function pageTexts(page) {
  return [page.copy, ...(page.blocks || []).map(block => block.text)].filter(text => typeof text === 'string' && text.trim());
}

function figureActivity(base, page, lang) {
  const copy = activityCopy(lang);
  const texts = pageTexts(page);
  for (const [textIndex, text] of texts.entries()) {
    const figures = alterableFigures(text);
    if (!figures.length) continue;
    const figure = figures[figures.length - 1];
    const changes = alteredFigures(figure);
    if (changes.length < 3) continue;
    const { sentence, offset } = sentenceAround(text, figure.index);
    const swap = replacement => sentence.slice(0, offset) + replacement + sentence.slice(offset + figure.text.length);
    // An altered statement must not also be true somewhere on the same page.
    if (changes.some(change => texts.some(other => other.includes(swap(change.text))))) continue;
    return {
      ...base, kind: 'figure', prompt: copy.figurePrompt, cards: [],
      options: [{ id: 'page', label: sentence }, ...changes.map((change, index) => ({ id: 'changed-' + (index + 1), label: swap(change.text) }))],
      answerId: 'page',
      explanation: copy.figureExplain(sentence),
      math: { textIndex, values: [figure.value, ...changes.map(change => change.value)] },
    };
  }
  return null;
}

function mathActivity(base, page, lang) {
  const copy = activityCopy(lang);
  const { formula, inputs, result } = page.mathBox;
  const figures = alterableFigures(result);
  if (figures.length) {
    const figure = figures[figures.length - 1];
    const changes = alteredFigures(figure);
    if (changes.length === 3) {
      const swap = replacement => result.slice(0, figure.index) + replacement + result.slice(figure.index + figure.text.length);
      return {
        ...base, kind: 'math-result', prompt: copy.mathPrompt, cards: [],
        options: [{ id: 'result', label: result }, ...changes.map((change, index) => ({ id: 'changed-' + (index + 1), label: swap(change.text) }))],
        answerId: 'result',
        explanation: copy.mathExplain(result),
        math: { values: [figure.value, ...changes.map(change => change.value)] },
      };
    }
  }
  const parts = [['formula', formula], ['inputs', inputs], ['result', result]].filter(([, text]) => typeof text === 'string' && text.trim());
  if (parts.length < 2) return null;
  return {
    ...base, kind: 'math-parts', prompt: copy.mathPartsPrompt, cards: [],
    options: parts.map(([id, label]) => ({ id, label })),
    answerId: 'result',
    explanation: copy.mathExplain(result),
  };
}

// ---------------------------------------------------------------- seats

function tableSeats(highlight) {
  const raw = Array.isArray(highlight?.seats) ? highlight.seats : [];
  const active = Array.isArray(highlight?.active) ? highlight.active : [];
  if (active.length || raw.length >= 6) return { seats: raw, marked: active.length ? active : raw };
  const table = raw.some(seat => ['UTG+1', 'UTG+2', 'LJ'].includes(seat)) ? NINE_MAX : raw.includes('MP') ? SEVEN_SEATS : SIX_MAX;
  return { seats: table, marked: raw };
}

function seatsActivity(base, page, lang, lessonId) {
  const copy = activityCopy(lang);
  const names = SEAT_NAMES[lang === 'es' ? 'es' : 'en'];
  const { seats, marked } = tableSeats(page.tableHighlight);
  const label = seat => copy.seatLabel(seat, names[seat] || seat);
  if (taught(lessonId).firstCourse && seats.includes('BTN')) {
    return {
      ...base, kind: 'button-seat', prompt: copy.buttonPrompt, cards: [],
      options: seats.map(seat => ({ id: seat, label: label(seat) })),
      answerId: 'BTN',
      explanation: copy.buttonExplain,
    };
  }
  const known = list => list.filter(seat => POSTFLOP_ORDER.includes(seat));
  const pool = known(marked).length >= 2 ? known(marked) : known(seats);
  if (pool.length < 2) return null;
  const last = [...pool].sort((a, b) => POSTFLOP_ORDER.indexOf(b) - POSTFLOP_ORDER.indexOf(a))[0];
  return {
    ...base, kind: 'acts-last', prompt: copy.lastPrompt, cards: [],
    options: pool.map(seat => ({ id: seat, label: label(seat) })),
    answerId: last,
    explanation: copy.lastExplain(last, names[last] || last),
  };
}

// ---------------------------------------------------------------- text

function situationActivity(base, page, lang, pageIndex) {
  const copy = activityCopy(lang);
  const pairs = page.situation.filter(pair => Array.isArray(pair) && pair[0] && pair[1]);
  if (pairs.length < 2) return null;
  const target = pageIndex % pairs.length;
  return {
    ...base, kind: 'situation', prompt: copy.situationPrompt(pairs[target][0]), cards: [],
    options: pairs.map((pair, index) => ({ id: 'situation-' + index, label: pair[1] })),
    answerId: 'situation-' + target,
    explanation: copy.situationExplain(pairs[target][0], pairs[target][1]),
  };
}

function recallActivity(base, pages, pageIndex, lang) {
  const copy = activityCopy(lang);
  const own = keySentence(pageTexts(pages[pageIndex])[0]);
  if (!own) return null;
  const section = pages[pageIndex].section;
  // Distractors come from other sections of the same lesson, chosen by page
  // position only, so English and Spanish pick the same pages.
  const candidates = pages.map((page, index) => ({ page, index }))
    .filter(({ page, index }) => index !== pageIndex && page.kind === 'teaching' && pageTexts(page).length);
  const otherSection = candidates.filter(({ page }) => page.section !== section);
  const pool = otherSection.length >= 3 ? otherSection : candidates;
  if (pool.length < 2) return null;
  const start = hash(base.id + ':recall') % pool.length;
  const chosen = [];
  for (const sameSectionAllowed of [false, true]) {
    for (let step = 0; step < pool.length && chosen.length < 3; step++) {
      const pick = pool[(start + step) % pool.length];
      if (chosen.some(item => item.index === pick.index)) continue;
      if (!sameSectionAllowed && chosen.some(item => item.section === pick.page.section)) continue;
      chosen.push({ index: pick.index, section: pick.page.section, label: keySentence(pageTexts(pick.page)[0]) });
    }
  }
  return {
    ...base, kind: 'recall', prompt: copy.recallPrompt, cards: [],
    options: [{ id: 'page-' + (pageIndex + 1), label: own }, ...chosen.map(item => ({ id: 'page-' + (item.index + 1), label: item.label }))],
    answerId: 'page-' + (pageIndex + 1),
    explanation: copy.recallExplain(own),
  };
}

// ---------------------------------------------------------------- entry points

// ---------------------------------------------------------------- authored

const SINGLE_ANSWER_TYPES = new Set(['choice', 'truefalse', 'scenario']);
const AUTHORED_KINDS = new Set(['choice', 'multi', 'order', 'truefalse', 'scenario']);

function cardList(codes) {
  return Array.isArray(codes) ? codes.map(normalizedCode).filter(Boolean) : [];
}

function authoredScenario(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const number = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
  return {
    position: typeof raw.position === 'string' && raw.position.trim() ? raw.position.trim() : null,
    heroCards: cardList(raw.heroCards),
    board: cardList(raw.board),
    villainCards: cardList(raw.villainCards),
    pot: number(raw.pot),
    toCall: number(raw.toCall),
    stack: number(raw.stack),
    note: typeof raw.note === 'string' && raw.note.trim() ? raw.note.trim() : null,
  };
}

/**
 * A hand-authored activity (src/content/academy/activities) in the shape the
 * reader renders. Option display order is shuffled by id (both languages show
 * the same order); true or false keeps True first; an order task never starts
 * in its correct order.
 */
export function authoredTeachingActivity(raw, base) {
  if (!raw || !AUTHORED_KINDS.has(raw.type) || !Array.isArray(raw.options)) return null;
  const options = raw.options.map(option => {
    const cards = cardList(option.cards);
    return { id: String(option.id), label: String(option.label ?? ''), ...(cards.length ? { cards } : {}) };
  });
  let shown = options;
  if (raw.type === 'truefalse') {
    shown = [...options].sort((a, b) => (a.id === 't' ? -1 : b.id === 't' ? 1 : 0));
  } else {
    shown = orderOptions(base.id, options);
    if (raw.type === 'order' && Array.isArray(raw.answer) && shown.map(o => o.id).join('|') === raw.answer.join('|') && shown.length > 1) {
      shown = [...shown.slice(1), shown[0]];
    }
  }
  const answer = Array.isArray(raw.answer) ? raw.answer.map(String) : String(raw.answer);
  return {
    ...base,
    kind: raw.type,
    authored: true,
    prompt: String(raw.prompt || ''),
    cards: [],
    scenario: authoredScenario(raw.scenario),
    options: shown,
    ...(SINGLE_ANSWER_TYPES.has(raw.type) ? { answerId: String(raw.answer) } : {}),
    answer,
    explanation: String(raw.explain || ''),
    wrong: raw.wrong && typeof raw.wrong === 'object' ? { ...raw.wrong } : {},
  };
}

// ---------------------------------------------------------------- entry points

/**
 * The activity for one reader page (pages from buildLessonReaderPages), or
 * null for a question page. `lessonId` is the slot id, the same in every
 * language; `lang` picks the activity text. A hand-authored activity for the
 * page wins over the generated one unless `authored: false`.
 */
export function buildTeachingActivity(pages, pageIndex, { lessonId, lang = 'en', authored = true, entries } = {}) {
  const page = pages?.[pageIndex];
  if (!page || page.kind !== 'teaching') return null;
  const language = lang === 'es' ? 'es' : 'en';
  const base = { id: `${lessonId}:page-${pageIndex + 1}`, lang: language };
  if (authored) {
    const lessonEntries = entries !== undefined ? entries : authoredResolver?.(lessonId);
    const own = authoredTeachingActivity(authoredActivityFromEntries(lessonEntries, lessonId, pageIndex, language), base);
    if (own) return own;
  }
  const builders = [
    () => (page.examples?.length || page.cards) ? cardsActivity(base, page, language, lessonId) : null,
    () => page.chips?.length ? chipsActivity(base, page, language) : null,
    () => page.mathBox ? mathActivity(base, page, language) : null,
    () => page.tableHighlight ? seatsActivity(base, page, language, lessonId) : null,
    () => Array.isArray(page.situation) ? situationActivity(base, page, language, pageIndex) : null,
    () => figureActivity(base, page, language),
    () => recallActivity(base, pages, pageIndex, language),
  ];
  for (const build of builders) {
    const activity = build();
    if (activity) return { ...activity, options: orderOptions(activity.id, activity.options) };
  }
  return null;
}

/** Every page's activity for a lesson (null on question pages). */
export function lessonTeachingActivities(pages, lessonId, lang = 'en', options = {}) {
  return (pages || []).map((_, index) => buildTeachingActivity(pages, index, { lessonId, lang, ...options }));
}

/** The ids that make an answer right: one id, every id of a multi, or the full sequence of an order task. */
export function activityAnswerIds(activity) {
  if (!activity) return [];
  if (Array.isArray(activity.answer)) return activity.answer;
  return activity.answerId != null ? [activity.answerId] : [];
}

/** True when `optionId` is (one of) the activity's answer(s). Order tasks have no single answer. */
export function isActivityAnswer(activity, optionId) {
  if (!activity) return false;
  if (activity.kind === 'order') return false;
  if (activity.kind === 'multi') return activityAnswerIds(activity).includes(optionId);
  return optionId === activity.answerId;
}

/** True when a multi selection or an order sequence is exactly right. */
export function isActivitySolution(activity, ids) {
  if (!activity || !Array.isArray(ids)) return false;
  const answer = activityAnswerIds(activity);
  if (activity.kind === 'order') return ids.length === answer.length && ids.every((id, i) => id === answer[i]);
  if (activity.kind === 'multi') return ids.length === answer.length && answer.every(id => ids.includes(id));
  return ids.length === 1 && isActivityAnswer(activity, ids[0]);
}

/** Every card code an activity draws as a picture (cards, card options, option card rows and the scenario table). */
export function activityCardCodes(activity) {
  if (!activity) return [];
  const scenario = activity.scenario || {};
  return uniqueCodes([
    ...(activity.cards || []),
    ...(activity.options || []).map(option => option.card).filter(Boolean),
    ...(activity.options || []).flatMap(option => option.cards || []),
    ...(scenario.heroCards || []), ...(scenario.board || []), ...(scenario.villainCards || []),
  ]);
}

/**
 * Every card a lesson's activities can draw in any language: the generated
 * activities and the authored English and Spanish ones. The offline chapter
 * pack downloads all of them.
 */
export function lessonActivityCardCodes(pages, lessonId) {
  const codes = [];
  for (const lang of ['en', 'es']) {
    for (const activity of lessonTeachingActivities(pages, lessonId, lang, { authored: false })) codes.push(...activityCardCodes(activity));
  }
  codes.push(...(String(AUTHORED_ACTIVITY_INDEX[authoredKeyFor(lessonId)]?.cards || '').match(/../g) || []));
  return uniqueCodes(codes);
}
