// How the Poker Academy reader speaks a page.
//
// The reader text is written for the eye: suit symbols, "1/2" stakes, "AKs",
// "2.5BB", "42 × 5 = 210", "Lesson 3.4.4". A speech voice reads those as
// "one half", "A K S" or "three point four point four", which teaches the
// wrong thing to a learner who is listening. speakableNarration() turns the
// written page into the words a person at the table would say, in English or
// Spanish, without changing what the page teaches.
//
// splitNarrationChunks() cuts the text at sentence ends, because some
// browsers stop a long utterance part way through, and pickNarrationVoice()
// chooses the most natural voice the device offers for the course language
// instead of the device default, which is often the most robotic one.
//
// narrationHash() names a recorded narration file by the text it speaks, so a
// recording is used only while the page still says exactly what was recorded.

import { cardAccessibleName } from '../../components/training/academy/cardAccessibleName.mjs';

const WORDS = {
  en: {
    times: ' times ', dividedBy: ' divided by ', minus: ' minus ', plusMinus: ' plus or minus ', about: ' about ',
    isAbout: ' is about ', squared: ' squared', through: ' through ',
    root: ' the square root of ', equals: ' equals ', plus: ' plus ', and: ' and ', over: ' over ', to: ' to ',
    suitSymbol: { '♠': 'the spade symbol', '♥': 'the heart symbol', '♦': 'the diamond symbol', '♣': 'the club symbol' },
    bigBlind: 'big blind', bigBlinds: 'big blinds', orMore: ' or more',
    suited: 'suited', offsuit: 'offsuit', orBetter: ' or better', pocket: rank => 'pocket ' + rank,
    fractions: { '1/2': 'half', '1/3': 'one third', '2/3': 'two thirds', '1/4': 'a quarter', '3/4': 'three quarters' },
    ranks: { A: 'ace', K: 'king', Q: 'queen', J: 'jack', T: 'ten', 9: 'nine', 8: 'eight', 7: 'seven', 6: 'six', 5: 'five', 4: 'four', 3: 'three', 2: 'two' },
    pairs: { A: 'aces', K: 'kings', Q: 'queens', J: 'jacks', T: 'tens', 9: 'nines', 8: 'eights', 7: 'sevens', 6: 'sixes', 5: 'fives', 4: 'fours', 3: 'threes', 2: 'twos' },
    stakesWords: /^\s*(game|games|stakes|blinds|cash|table|no-limit)/i,
    stakesBefore: /(\bat|\bof|\ba|\bplaying)\s$/i,
    numberedWords: /\b(Lessons?|Courses?|Phases?|Chapters?)\s+(\d+(?:\.\d+)+)/g,
  },
  es: {
    times: ' por ', dividedBy: ' dividido entre ', minus: ' menos ', plusMinus: ' más o menos ', about: ' aproximadamente ',
    isAbout: ' es aproximadamente ', squared: ' al cuadrado', through: ' hasta ',
    root: ' la raíz cuadrada de ', equals: ' es igual a ', plus: ' más ', and: ' y ', over: ' entre ', to: ' a ',
    suitSymbol: { '♠': 'el símbolo de picas', '♥': 'el símbolo de corazones', '♦': 'el símbolo de diamantes', '♣': 'el símbolo de tréboles' },
    bigBlind: 'ciega grande', bigBlinds: 'ciegas grandes', orMore: ' o más',
    suited: 'del mismo palo', offsuit: 'de distinto palo', orBetter: ' o mejor', pocket: rank => 'pareja de ' + rank,
    fractions: { '1/2': 'la mitad', '1/3': 'un tercio', '2/3': 'dos tercios', '1/4': 'un cuarto', '3/4': 'tres cuartos' },
    ranks: { A: 'as', K: 'rey', Q: 'reina', J: 'jota', T: 'diez', 9: 'nueve', 8: 'ocho', 7: 'siete', 6: 'seis', 5: 'cinco', 4: 'cuatro', 3: 'tres', 2: 'dos' },
    pairs: { A: 'ases', K: 'reyes', Q: 'reinas', J: 'jotas', T: 'dieces', 9: 'nueves', 8: 'ochos', 7: 'sietes', 6: 'seises', 5: 'cincos', 4: 'cuatros', 3: 'treses', 2: 'doses' },
    stakesWords: /^\s*(de ciegas|juego|juegos|ciegas|mesa|cash)/i,
    stakesBefore: /(\ben|\bde|\ba)\s$/i,
    numberedWords: /\b(Lecci[oó]n|Lecciones|Cursos?|Fases?|Cap[ií]tulos?)\s+(\d+(?:\.\d+)+)/g,
  },
};

const RANK_ORDER = 'AKQJT98765432';

function rankStrength(rank) {
  return RANK_ORDER.length - RANK_ORDER.indexOf(rank);
}

// Common blind levels, so "25/50" or "500/1,000" read as stakes, not as a
// fraction. Anything else with a slash reads as "over".
function looksLikeStakes(a, b, before, after, words) {
  const small = Number(a.replace(/,/g, ''));
  const big = Number(b.replace(/,/g, ''));
  if (!Number.isFinite(small) || !Number.isFinite(big) || small <= 0 || big <= small) return false;
  if (words.stakesWords.test(after) || words.stakesBefore.test(before)) return true;
  return big === small * 2 || (small === 1 && big === 3) || (small === 2 && big === 5);
}

function sayHandClass(match, high, low, shape, plus, words, rangeContext = false) {
  const digitsOnly = /\d/.test(high) && /\d/.test(low);
  if (high === low) {
    // "QQ" and "QQ+", but "22" alone is a number unless the sentence is a
    // list of hands ("JJ, 88 and 22", "77-22").
    if (digitsOnly && !plus && !rangeContext) return match;
    return words.pocket(words.pairs[high]) + (plus ? words.orBetter : '');
  }
  // Hand names list the higher rank first ("76s", never "67s"), so "25s"
  // (a stack of 25-chip chips) is never read as a hand.
  if (rankStrength(high) < rankStrength(low)) return match;
  if (!shape && !plus && (/\d/.test(high) || /\d/.test(low))) return match;
  const name = words.ranks[high] + ' ' + words.ranks[low];
  const kind = shape === 's' ? ' ' + words.suited : shape === 'o' ? ' ' + words.offsuit : '';
  return name + kind + (plus ? words.orBetter : '');
}

/**
 * The words a person would say for a written reader page.
 * @param {string} text  readerPageNarration() output
 * @param {'en'|'es'} lang
 */
export function speakableNarration(text, lang = 'en') {
  const words = WORDS[lang === 'es' ? 'es' : 'en'];
  let out = String(text ?? '');
  // A written card: "T♣", "Q♠", "10♥". A run of cards ("K♣ J♦") is read
  // as a list.
  out = out.replace(/((?:^|[^\w])(?:10|[2-9TJQKA])[♠♥♦♣])\s+(?=(?:10|[2-9TJQKA])[♠♥♦♣])/g, '$1, ');
  out = out.replace(/((?:^|[^\w])(?:10|[2-9TJQKA])[♠♥♦♣])\s+(?=(?:10|[2-9TJQKA])[♠♥♦♣])/g, '$1, ');
  out = out.replace(/(^|[^\w])(10|[2-9TJQKA])([♠♥♦♣])/g, (m, lead, rank, suit) => lead + cardAccessibleName(rank, suit, lang === 'es' ? 'es' : 'en'));
  // A suit symbol on its own ("♠ means spades").
  out = out.replace(/[♠♥♦♣]/g, symbol => words.suitSymbol[symbol]);
  // "Lesson 3.4.3", "Course 1.2": numbered parts, never decimals.
  out = out.replace(words.numberedWords, (m, word, code) => word + ' ' + code.split('.').join(' '));
  out = out.replace(/\b(\d+)\.(\d+)\.(\d+)\b/g, '$1 $2 $3');
  // Stack sizes: "2.5BB", "1BB", "80BB+".
  out = out.replace(/(\d+(?:\.\d+)?)\s?BB\b(\+)?/g, (m, value, plus) =>
    value + ' ' + (value === '1' ? words.bigBlind : words.bigBlinds) + (plus ? words.orMore : ''));
  // Payout splits: "50/30/20".
  out = out.replace(/\b\d+(?:\/\d+){2,}\b/g, chain => chain.split('/').join(', '));
  // Hand names: "AKs", "QJo", "76s", "A2s+", "QQ+", "AK", and ranges such as
  // "AQs-ATs" or "55-22". A sentence that names a hand reads "88" as a pair.
  out = out.replace(/[^.!?]+[.!?]*/g, sentence => {
    const handList = /(^|[^\w])(?:[AKQJT][AKQJT2-9]|[2-9][2-9][so]|[AKQJT2-9]{2}\+|([2-9])\3-[2-9])/.test(sentence);
    const say = token => {
      const [, high, low, shape, plus] = token.match(/^([AKQJT2-9])([AKQJT2-9])([so])?(\+)?$/) || [];
      return high ? sayHandClass(token, high, low, shape, plus, words, handList) : token;
    };
    return sentence
      .replace(/(^|[^\w])([AKQJT2-9]{2}[so]?)-([AKQJT2-9]{2}[so]?)(?![\w])/g, (m, lead, a, b) => {
        const from = say(a);
        const to = say(b);
        return from === a || to === b ? m : lead + from + words.through + to;
      })
      .replace(/(^|[^\w])([AKQJT2-9])([AKQJT2-9])([so])?(\+)?(?![\w+])/g, (m, lead, high, low, shape, plus) =>
        lead + sayHandClass(m.slice(lead.length), high, low, shape, plus, words, handList));
  });
  // Stakes and fractions: "1/2 game", "500/1,000", "38/47", "1/3 pot".
  out = out.replace(/(\d[\d,]*(?:\.\d+)?)\s?\/\s?(\d[\d,]*(?:\.\d+)?)/g, (m, a, b, offset, whole) => {
    const before = whole.slice(Math.max(0, offset - 12), offset);
    const after = whole.slice(offset + m.length, offset + m.length + 16);
    const key = a + '/' + b;
    if (words.fractions[key] && /^\s*(of\s+)?(the\s+)?(pot|bote|del bote)/i.test(after)) return words.fractions[key];
    if (looksLikeStakes(a, b, before, after, words)) return a + ' ' + b;
    return a + words.over + b;
  });
  out = out
    .replace(/\s*×\s*/g, words.times)
    .replace(/\s*÷\s*/g, words.dividedBy)
    .replace(/\s*−\s*/g, words.minus)
    .replace(/\s*±\s*/g, words.plusMinus)
    .replace(/(?<=\w)\s*≈\s*/g, words.isAbout)
    .replace(/\s*≈\s*/g, words.about)
    .replace(/²/g, words.squared)
    .replace(/~\s?(?=\d)/g, words.about.trimStart())
    .replace(/√\s*/g, words.root.trimEnd() + ' ')
    .replace(/\s*→\s*/g, words.to)
    .replace(/\s+=\s+|(?<=\w)=(?=\w)/g, words.equals)
    .replace(/\s+\+\s+/g, words.plus)
    .replace(/\s+\/\s+/g, words.over)
    .replace(/\s+&\s+/g, words.and)
    .replace(/\s+\|\s+/g, '. ')
    .replace(/\s+[-–—]\s+/g, ', ')
    .replace(/\s+·\s+/g, ', ');
  return out
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/([.!?:;,])(?:\s*\.)+/g, '$1')
    .replace(/,\s*,/g, ',')
    .trim();
}

/**
 * Sentence-sized pieces of at most `max` characters, so a browser voice never
 * drops the end of a long page.
 */
export function splitNarrationChunks(text, max = 220) {
  const sentences = String(text ?? '').match(/[^.!?]+(?:[.!?]+|$)/g) || [];
  const chunks = [];
  let current = '';
  const push = piece => {
    const trimmed = piece.trim();
    if (trimmed) chunks.push(trimmed);
  };
  for (const raw of sentences) {
    const sentence = raw.trim();
    if (!sentence) continue;
    if (sentence.length > max) {
      push(current);
      current = '';
      let rest = sentence;
      while (rest.length > max) {
        const cut = Math.max(rest.lastIndexOf(', ', max), rest.lastIndexOf('; ', max), rest.lastIndexOf(' ', max));
        const at = cut > max / 3 ? cut + 1 : max;
        push(rest.slice(0, at));
        rest = rest.slice(at);
      }
      current = rest;
      continue;
    }
    if ((current + ' ' + sentence).trim().length > max) {
      push(current);
      current = sentence;
    } else {
      current = (current + ' ' + sentence).trim();
    }
  }
  push(current);
  return chunks;
}

// Voices that read like a person. Browsers name their neural voices this way:
// Edge "Microsoft Aria Online (Natural)", Safari "Ava (Premium)" or
// "Samantha (Enhanced)", Chrome "Google US English".
const NATURAL = /(natural|neural|premium|enhanced|wavenet|journey|studio|online)/i;
const GOOD = /^(google|siri|ava|samantha|allison|evan|zoe|nicky|aria|jenny|guy|paulina|monica|mónica|jorge|juan|paloma|elvira|dalia|sabina)\b/i;
const ROBOTIC = /(espeak|compact|novelty|whisper|bad news|bells|boing|bubbles|cellos|zarvox|trinoids|albert|bahh|jester|organ|superstar|wobble|desktop)/i;

function voiceScore(voice, speechLang) {
  const lang = String(voice?.lang || '').replace('_', '-').toLowerCase();
  const want = String(speechLang || 'en-US').toLowerCase();
  const base = want.split('-')[0];
  if (!lang.startsWith(base)) return -1;
  const name = String(voice?.name || '');
  let score = 0;
  if (lang === want) score += 4;
  else if (base === 'es' && /^es-(mx|us|419)/.test(lang)) score += 3;
  else if (base === 'en' && /^en-(us|gb|ca|au)/.test(lang)) score += 2;
  else score += 1;
  if (NATURAL.test(name)) score += 10;
  else if (GOOD.test(name)) score += 6;
  if (ROBOTIC.test(name)) score -= 20;
  if (voice?.localService === false) score += 1;
  return score;
}

/** The most natural installed voice for the course language, or null. */
export function pickNarrationVoice(voices, speechLang = 'en-US') {
  let best = null;
  let bestScore = -1;
  for (const voice of Array.isArray(voices) ? voices : []) {
    const score = voiceScore(voice, speechLang);
    if (score > bestScore) {
      best = voice;
      bestScore = score;
    }
  }
  return bestScore >= 0 ? best : null;
}

/**
 * A short, stable name for a narration text (two FNV-1a passes, 16 hex
 * characters), used as the file name of its recording.
 */
export function narrationHash(text) {
  const value = String(text ?? '');
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ value.length;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code ^ (i & 0xff), 0x01000193) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

export const RECORDED_NARRATION_BASE = '/academy/narration';

/** Where the recording of a narration text lives, if it was recorded. */
export function recordedNarrationUrl(manifest, text, lang = 'en') {
  const key = lang === 'es' ? 'es' : 'en';
  const list = manifest && Array.isArray(manifest[key]) ? manifest[key] : null;
  if (!list || !list.length) return null;
  const hash = narrationHash(text);
  if (!list.includes(hash)) return null;
  const ext = typeof manifest.ext === 'string' && /^[a-z0-9]{2,4}$/.test(manifest.ext) ? manifest.ext : 'm4a';
  return `${RECORDED_NARRATION_BASE}/${key}/${hash}.${ext}`;
}
