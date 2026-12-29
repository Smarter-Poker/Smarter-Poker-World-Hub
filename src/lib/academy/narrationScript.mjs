// What the Poker Academy voice says on each reader page, in English and
// Spanish, and the content address of each recording.
//
// Pure and dependency-free apart from repo content modules, so the reader can
// import it in the browser and the voice pipeline can import it in Node
// (scripts/academy-voice). Every recording is addressed by narrationHash():
// a SHA-256 of the voice settings and the exact spoken text, so changing a
// word, the voice or the encoding produces a new file and never overwrites an
// old one. The reader looks the hash up in public/academy/voice/<group>.json
// (written by scripts/academy-voice/exportNarrationManifest.mjs) and plays
//   base + "/" + lang + "/" + hash + ".m4a".
//
// Spoken-text rules (speakable()):
//   - card codes and symbols become words: A♠ is "ace of spades" / "as de picas";
//   - hand notation is read the way players say it: AKs "ace king suited",
//     TT+ "pocket tens or better", K-7-2 "king, seven, two";
//   - abbreviations are expanded: BB "big blinds" / "ciegas grandes",
//     UTG "under the gun", % "percent" / "por ciento", x "times";
//   - every number is written out in words, with stakes (1/2), fractions
//     (1/3 pot), ranges (20%-24%), decimals, signs and thousands separators;
//   - markdown, quotation marks and brackets are removed and lists read as
//     sentences.
// Practice and check pages read the question and its options only, never the
// answer, the explanation or the retry hint.

import { cardAccessibleName } from '../../components/training/academy/cardAccessibleName.mjs';
import { academyUi } from '../../content/academy/es/readerUi.mjs';
import { authoredKeyFor } from '../../content/academy/activities/authoredKey.mjs';

/** The voice every recording is made with. Changing any field re-addresses every file. */
export const VOICE = Object.freeze({
  model: 'hexgrad/Kokoro-82M',
  revision: 'f3ff3571791e39611d31c381e3a41a3af07b4987',
  en: 'af_heart',
  es: 'ef_dora',
  // A little slower than the model's natural pace (about 160 words a minute
  // instead of 174) with fuller pauses between sentences, so a first-time
  // player hears each new word and has a breath to take it in. The pauses are
  // seconds of silence after a sentence ending in that mark (a long sentence
  // split at a comma uses ','); renderNarration.py reads them from here.
  speed: 0.92,
  pauses: Object.freeze({ '.': 0.48, '?': 0.52, '!': 0.48, ':': 0.34, ';': 0.3, ',': 0.22 }),
  format: 'm4a',
  bitrate: '48k',
});

/** Public Supabase Storage folder holding every recording (bucket academy-voice). */
export const NARRATION_BASE = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/academy-voice';
export const NARRATION_GROUPS = Object.freeze(['phase-1', 'phase-2', 'phase-3', 'phase-4', 'phase-5', 'course-2']);
export const NARRATION_MANIFEST_PATH = '/academy/voice/';

const LANGS = new Set(['en', 'es']);
const langOf = (lang) => (LANGS.has(lang) ? lang : 'en');

/**
 * Short recordings outside the reader pages, listed in
 * public/academy/voice/phrases.json as phrases[key][lang] = hash:
 *   lingo:<slug>       a glossary term and its short definition (the Lingo Vault)
 *   lingo-term:<slug>  the term alone, in English (the Lingo page's Hear EN)
 *   lingo-es:<slug>    its Spanish name (the Lingo page's Hear ES)
 *   dealer:<id>        a dealer callout in the First Night walkthrough
 */
export const PHRASE_GROUP = 'phrases';
// 'limits': the pages of Play Within Your Limits (src/content/academy/playWithinLimits.mjs).
export const PHRASE_KINDS = Object.freeze(['lingo', 'lingo-term', 'lingo-es', 'dealer', 'limits']);
export function phraseKey(kind, id) {
  return PHRASE_KINDS.includes(kind) && /^[a-z0-9][a-z0-9-]*$/.test(String(id || '')) ? kind + ':' + id : null;
}

/** The manifest group of a lesson (phase-1 .. phase-5, course-2), or null. */
export function narrationGroupFor(lessonId) {
  const id = String(lessonId || '');
  if (id.startsWith('lesson-c2-')) return 'course-2';
  const match = id.match(/^lesson-([1-5])-\d+-\d+$/);
  return match ? 'phase-' + match[1] : null;
}

/** The same-origin URL of a group's manifest, or null. */
export function narrationManifestUrl(group) {
  return NARRATION_GROUPS.includes(group) ? NARRATION_MANIFEST_PATH + group + '.json' : null;
}

/** Where a lesson page's recordings are listed: manifest lessons[key][pageIndex]. */
export function narrationKeyForPage(lessonId, pageIndex) {
  return { key: authoredKeyFor(lessonId), pageIndex };
}

/** The public URL of one recording. */
export function narrationAudioUrl(base, lang, hash) {
  if (!/^[0-9a-f]{64}$/.test(String(hash || '')) || !LANGS.has(lang)) return null;
  return String(base || NARRATION_BASE).replace(/\/+$/, '') + '/' + lang + '/' + hash + '.m4a';
}

// ------------------------------------------------------------------ sha-256
// A small synchronous SHA-256 so the same hash is computed in the browser and
// in Node without a dependency (node:crypto gives the identical digest; the
// voice tests compare the two).
const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8Bytes(text) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
  const bytes = [];
  for (const char of text) {
    let code = char.codePointAt(0);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return Uint8Array.from(bytes);
}

/** Lowercase hex SHA-256 of a string's UTF-8 bytes. */
export function sha256Hex(text) {
  const data = utf8Bytes(String(text));
  const bitLength = data.length * 8;
  const padded = new Uint8Array(((data.length + 9 + 63) >> 6) << 6);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bitLength / 0x100000000));
  view.setUint32(padded.length - 4, bitLength >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, '0')).join('');
}

/** The content address of one recording: the voice settings and the exact text. */
export function narrationHash(text, lang) {
  const language = langOf(lang);
  return sha256Hex(JSON.stringify([VOICE.model, VOICE.revision, VOICE[language], VOICE.speed, VOICE.pauses,
    VOICE.format, VOICE.bitrate, language, String(text)]));
}

// ------------------------------------------------------------ number words
const EN_ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven',
  'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function enUnder1000(n) {
  const parts = [];
  if (n >= 100) { parts.push(EN_ONES[Math.floor(n / 100)] + ' hundred'); n %= 100; }
  if (n >= 20) parts.push(EN_TENS[Math.floor(n / 10)] + (n % 10 ? '-' + EN_ONES[n % 10] : ''));
  else if (n > 0 || !parts.length) parts.push(EN_ONES[n]);
  return parts.join(' ');
}

function enInteger(n) {
  if (n === 0) return 'zero';
  const scales = [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
  const parts = [];
  for (const [value, word] of scales) {
    if (n >= value) { parts.push(enUnder1000(Math.floor(n / value)) + ' ' + word); n %= value; }
  }
  if (n > 0) parts.push(enUnder1000(n));
  return parts.join(' ');
}

const ES_ONES = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once',
  'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno',
  'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const ES_TENS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const ES_HUNDREDS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos',
  'setecientos', 'ochocientos', 'novecientos'];

function esUnder100(n) {
  if (n < 30) return ES_ONES[n];
  return ES_TENS[Math.floor(n / 10)] + (n % 10 ? ' y ' + ES_ONES[n % 10] : '');
}

function esUnder1000(n) {
  if (n === 100) return 'cien';
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  return [hundreds ? ES_HUNDREDS[hundreds] : '', rest || !hundreds ? esUnder100(rest) : ''].filter(Boolean).join(' ');
}

// "uno" shortens before a noun: "un millón", "veintiún mil".
const esApocope = (words) => words.replace(/veintiuno$/, 'veintiún').replace(/(^|\s)uno$/, '$1un');

function esInteger(n) {
  if (n === 0) return 'cero';
  const parts = [];
  const millions = Math.floor(n / 1e6);
  if (millions) parts.push(millions === 1 ? 'un millón' : esApocope(esInteger(millions)) + ' millones');
  n %= 1e6;
  const thousands = Math.floor(n / 1000);
  if (thousands) parts.push(thousands === 1 ? 'mil' : esApocope(esUnder1000(thousands)) + ' mil');
  n %= 1000;
  if (n) parts.push(esUnder1000(n));
  return parts.join(' ');
}

function digitsWords(digits, lang) {
  const ones = lang === 'es' ? ES_ONES : EN_ONES;
  return [...digits].map((d) => ones[Number(d)]).join(' ');
}

/** "1,326" -> "one thousand three hundred twenty-six"; "19.6" -> "nineteen point six". */
export function numberWords(raw, lang = 'en') {
  const language = langOf(lang);
  const text = String(raw).replace(/,/g, '');
  const match = text.match(/^(\d+)(?:\.(\d+))?$/);
  if (!match) return String(raw);
  const whole = Number(match[1]);
  const integer = language === 'es' ? esInteger(whole) : enInteger(whole);
  if (!match[2]) return integer;
  return integer + (language === 'es' ? ' punto ' : ' point ') + digitsWords(match[2], language);
}

// ------------------------------------------------------------- vocabulary
const RANK_ORDER = '23456789TJQKA';
const RANK_EN = { A: 'ace', K: 'king', Q: 'queen', J: 'jack', T: 'ten', 9: 'nine', 8: 'eight', 7: 'seven', 6: 'six',
  5: 'five', 4: 'four', 3: 'three', 2: 'two', x: 'x' };
const RANK_EN_PLURAL = { A: 'aces', K: 'kings', Q: 'queens', J: 'jacks', T: 'tens', 9: 'nines', 8: 'eights',
  7: 'sevens', 6: 'sixes', 5: 'fives', 4: 'fours', 3: 'threes', 2: 'twos' };
const RANK_ES = { A: 'as', K: 'rey', Q: 'reina', J: 'jota', T: 'diez', 9: 'nueve', 8: 'ocho', 7: 'siete', 6: 'seis',
  5: 'cinco', 4: 'cuatro', 3: 'tres', 2: 'dos', x: 'x' };
const RANK_ES_PLURAL = { A: 'ases', K: 'reyes', Q: 'reinas', J: 'jotas', T: 'dieces', 9: 'nueves', 8: 'ochos',
  7: 'sietes', 6: 'seises', 5: 'cincos', 4: 'cuatros', 3: 'treses', 2: 'doses' };
const SUIT_EN = { '♠': 'spades', '♥': 'hearts', '♦': 'diamonds', '♣': 'clubs' };
const SUIT_ES = { '♠': 'picas', '♥': 'corazones', '♦': 'diamantes', '♣': 'tréboles' };

const SUIT_SYMBOL_EN = { '♠': 'the spade symbol', '♥': 'the heart symbol', '♦': 'the diamond symbol', '♣': 'the club symbol' };
const SUIT_SYMBOL_ES = { '♠': 'el símbolo de picas', '♥': 'el símbolo de corazones', '♦': 'el símbolo de diamantes', '♣': 'el símbolo de tréboles' };
const rankKey = (rank) => (rank === '10' ? 'T' : rank);
const rankWordFor = (rank, lang) => (lang === 'es' ? RANK_ES : RANK_EN)[rankKey(rank)] || rank;
const rankPluralFor = (rank, lang) => (lang === 'es' ? RANK_ES_PLURAL : RANK_EN_PLURAL)[rankKey(rank)] || rank;

/** One card ("As", "10h", "T♦") as words in a language. */
export function spokenCard(code, lang = 'en') {
  return cardAccessibleName(code, undefined, langOf(lang));
}

const PHRASES = {
  en: {
    pocket: (rank) => 'pocket ' + rankPluralFor(rank, 'en'),
    suited: 'suited', offsuit: 'offsuit', orBetter: 'or better', through: 'through', to: 'to', orMore: 'or more',
    percent: 'percent', plus: 'plus', minus: 'minus', times: 'times', dividedBy: 'divided by', equals: 'equals',
    about: 'is about', plusMinus: 'plus or minus', sqrt: 'the square root of', squared: 'squared', ln: 'the natural log of',
    and: 'and', or: 'or', so: 'so', over: 'over', by: 'by', forExample: 'for example', versus: 'versus', anyCard: 'x',
    bigBlind: 'big blind', bigBlinds: 'big blinds', chooseOne: 'Choose one:', cardsShown: 'Cards shown:',
  },
  es: {
    pocket: (rank) => 'pareja de ' + rankPluralFor(rank, 'es'),
    suited: 'del mismo palo', offsuit: 'de distinto palo', orBetter: 'o mejor', through: 'hasta', to: 'a', orMore: 'o más',
    percent: 'por ciento', plus: 'más', minus: 'menos', times: 'por', dividedBy: 'dividido entre', equals: 'es igual a',
    about: 'es aproximadamente', plusMinus: 'más o menos', sqrt: 'la raíz cuadrada de', squared: 'al cuadrado',
    ln: 'el logaritmo natural de', and: 'y', or: 'o', so: 'entonces', over: 'sobre', by: 'por', forExample: 'por ejemplo',
    versus: 'contra', anyCard: 'x',
    bigBlind: 'ciega grande', bigBlinds: 'ciegas grandes', chooseOne: 'Elige una opción:', cardsShown: 'Cartas mostradas:',
  },
};

// Abbreviations read as words. A parenthetical that only repeats the words
// before it ("Under the gun (UTG)") is dropped after expansion.
const ABBREVIATIONS = {
  en: {
    'UTG+1': 'under the gun plus one', 'UTG+2': 'under the gun plus two', UTG: 'under the gun', BTN: 'button',
    SB: 'small blind', BB: 'big blind', HJ: 'hijack', CO: 'cutoff', LJ: 'lojack', MP: 'middle position',
    IP: 'in position', OOP: 'out of position', SPR: 'S P R', VPIP: 'V P I P', PFR: 'P F R', EV: 'E V', ICM: 'I C M',
    GTO: 'G T O', RFI: 'R F I', OESD: 'open-ended straight draw', TPTK: 'top pair top kicker', SRP: 'single-raised pot',
    PLO: 'P L O', TAG: 'tag', LAG: 'lag', ID: 'I D', US: 'U S', R4: 'rule of four', R2: 'rule of two', NLHE: 'no-limit hold em',
  },
  es: {
    'UTG+1': 'under the gun más uno', 'UTG+2': 'under the gun más dos', UTG: 'under the gun', BTN: 'botón',
    SB: 'ciega pequeña', BB: 'ciega grande', HJ: 'hijack', CO: 'cutoff', LJ: 'lojack', MP: 'posición media',
    IP: 'en posición', OOP: 'fuera de posición', SPR: 'ese pe erre', VPIP: 'uve pe i pe', PFR: 'pe efe erre', EV: 'e uve',
    ICM: 'i ce eme', GTO: 'ge te o', RFI: 'erre efe i', OESD: 'proyecto de escalera abierta', TPTK: 'top pair top kicker',
    SRP: 'bote de una sola subida', PLO: 'pe ele o', TAG: 'tag', LAG: 'lag', ID: 'identificación', US: 'Estados Unidos',
    R4: 'regla del cuatro', R2: 'regla del dos', NLHE: 'no-limit hold em',
  },
};

// Words read better respelled for the voice.
const RESPELL = {
  en: [
    [/\bHold[’']em\b/gi, 'hold em'], [/\bSmarter\.Poker\b/g, 'Smarter Poker'],
    [/\bncpgambling\.org\/chat\b/gi, 'N C P gambling dot org slash chat'], [/\bpokerMath\.js\s*/g, ''],
    [/\b1-800-MY-RESET\b/g, 'one eight hundred, six nine seven, three seven three eight'],
    [/\b1-800-GAMBLER\b/g, 'one eight hundred gambler'], [/\b800GAM\b/g, 'eight hundred G A M'],
    [/\be\.g\.,?/gi, 'for example,'], [/\bi\.e\.,?/gi, 'that is,'], [/\bvs\.?(?=\s)/gi, 'versus'], [/\betc\./gi, 'and so on.'],
    [/\b[Cc]-[Bb]et/g, 'C bet'], [/\bEV\(([^)]+)\)/g, 'E V of $1'],
  ],
  es: [
    [/\bHold[’']em\b/gi, 'hold em'], [/\bSmarter\.Poker\b/g, 'Smarter Poker'],
    [/\bncpgambling\.org\/chat\b/gi, 'ene ce pe gambling punto org barra chat'], [/\bpokerMath\.js\s*/g, ''],
    [/\b1-800-MY-RESET\b/g, 'uno ochocientos, seis nueve siete, tres siete tres ocho'],
    [/\b1-800-GAMBLER\b/g, 'uno ochocientos gambler'], [/\b800GAM\b/g, 'ochocientos ge a eme'],
    [/\be\.g\.,?/gi, 'por ejemplo,'], [/\bp\. ?ej\.,?/gi, 'por ejemplo,'], [/\bvs\.?(?=\s)/gi, 'contra'], [/\betc\./gi, 'etcétera.'],
    [/\b[Cc]-[Bb]et/g, 'ci bet'], [/\bEV\(([^)]+)\)/g, 'e uve de $1'],
    [/\bsuited\b/gi, 'del mismo palo'], [/\boffsuit\b/gi, 'de distinto palo'],
  ],
};

// English poker words inside Spanish text, respelled so the Spanish voice
// says them the way Spanish-speaking players do.
const ES_LOANWORDS = [
  [/\bbuy-ins\b/gi, 'bai ins'], [/\bbuy-in\b/gi, 'bai in'], [/\brakeback\b/gi, 'reikbak'], [/\brake\b/gi, 'reik'],
  [/\bbankrolls\b/gi, 'bankrols'], [/\bbankroll\b/gi, 'bankrol'], [/\bstacks\b/gi, 'staks'], [/\bstack\b/gi, 'stak'],
  [/\bcheck\b/gi, 'chek'], [/\bturn\b/gi, 'tern'], [/\briver\b/gi, 'ríver'], [/\bkickers?\b/gi, (w) => 'kíker' + (w.endsWith('s') ? 's' : '')],
  [/\bouts\b/gi, 'auts'], [/\bshowdown\b/gi, 'chou daun'], [/\ball-in\b/gi, 'ol in'], [/\bcash\b/gi, 'cach'],
  [/\bhijack\b/gi, 'jái yak'], [/\bcutoff\b/gi, 'cátof'], [/\blojack\b/gi, 'lóu yak'], [/\bunder the gun\b/gi, 'ánder de gan'],
  [/\bequity\b/gi, 'écuiti'], [/\bcall\b/gi, 'col'], [/\braise\b/gi, 'réis'], [/\bfold\b/gi, 'fould'],
  [/\bboard\b/gi, 'bord'], [/\bgutshot\b/gi, 'gátchot'], [/\bnuts\b/gi, 'nats'], [/\bstraddle\b/gi, 'strádel'],
  [/\bmuck\b/gi, 'mak'], [/\bpoker\b/gi, 'póker'], [/\btop pair\b/gi, 'top per'], [/\bheads-up\b/gi, 'jeds ap'],
  [/\bhold em\b/gi, 'jold em'], [/\bfreerolls?\b/gi, (w) => 'frírol' + (w.endsWith('s') ? 'es' : '')],
];

function keepCase(source, replacement) {
  return /^\p{Lu}/u.test(source) ? replacement.charAt(0).toUpperCase() + replacement.slice(1) : replacement;
}

const UNIT_WORDS = /^(?:outs?|players?|jugadores?|base|chips?|fichas?|big|ciegas?|seconds?|segundos?|minutes?|minutos?|hands?|manos?|buy-ins?|percent|por)\b/i;
const BET_ORDINAL = { en: { 2: 'two', 3: 'three', 4: 'four', 5: 'five' }, es: { 2: 'two', 3: 'tri', 4: 'for', 5: 'faif' } };
const FRACTION_EN = { 2: ['half', 'halves'], 3: ['third', 'thirds'], 4: ['quarter', 'quarters'], 5: ['fifth', 'fifths'],
  6: ['sixth', 'sixths'], 7: ['seventh', 'sevenths'], 8: ['eighth', 'eighths'], 9: ['ninth', 'ninths'], 10: ['tenth', 'tenths'] };
const FRACTION_ES = { 2: ['medio', 'medios'], 3: ['tercio', 'tercios'], 4: ['cuarto', 'cuartos'], 5: ['quinto', 'quintos'],
  6: ['sexto', 'sextos'], 7: ['séptimo', 'séptimos'], 8: ['octavo', 'octavos'], 9: ['noveno', 'novenos'], 10: ['décimo', 'décimos'] };
const ES_FEMININE = /^(?:ciegas?|fichas?|cartas?|manos?|apuestas?|subidas?|veces|vez|opci[oó]n|opciones|pareja|parejas|ronda|rondas|calle|calles|mesa|mesas|posici[oó]n|combinaci[oó]n|combinaciones|hora|horas|semana|semanas|sesi[oó]n|sesiones|regla|reglas|jugadas?|decisi[oó]n|decisiones|entrada|entradas)\b/i;

// The hundreds agree with a feminine noun, including after “mil”.
// “Millones” keeps its own masculine agreement. Standalone ranks and
// lesson numbers continue to use the uninflected numberWords form.
function esFeminineCount(words) {
  if (words.includes(' punto ')) return words;
  const boundary = words.lastIndexOf('millones ');
  const start = boundary < 0 ? 0 : boundary + 'millones '.length;
  return words.slice(0, start) + words.slice(start)
    .replace(/ientos\b/g, 'ientas')
    .replace(/uno$/, 'una');
}

const ES_NOT_A_NOUN = /^(?:cada|y|o|a|al|de|del|en|por|para|con|sin|que|m[aá]s|menos|entre|sobre|contra|es|son|era|hasta|desde|u|ni|como|vez)(?!\p{L})/iu;
const NUM = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;
const RANK = '(?:10|[2-9TJQKA])';
const SUITS = '[♠♥♦♣]';

function validHand(token) {
  const m = token.match(/^([2-9TJQKA])([2-9TJQKA])([so])?$/);
  if (!m) return null;
  const [, a, b, kind] = m;
  if (RANK_ORDER.indexOf(a) < RANK_ORDER.indexOf(b)) return null;
  if (a === b && kind) return null;
  return { a, b, kind, pair: a === b };
}

function handWords(hand, lang) {
  const p = PHRASES[lang];
  if (hand.pair) return p.pocket(hand.a);
  const base = rankWordFor(hand.a, lang) + ' ' + rankWordFor(hand.b, lang);
  return hand.kind === 's' ? base + ' ' + p.suited : hand.kind === 'o' ? base + ' ' + p.offsuit : base;
}

function cardRunWords(run, lang) {
  const cards = [...run.matchAll(new RegExp(`(${RANK})(${SUITS})`, 'g'))];
  const suits = lang === 'es' ? SUIT_ES : SUIT_EN;
  return cards.map(([, rank, suit]) => rankWordFor(rank, lang) + (lang === 'es' ? ' de ' : ' of ') + suits[suit]).join(', ');
}

function fractionWords(numerator, denominator, lang) {
  const n = Number(numerator);
  const d = Number(denominator);
  const table = lang === 'es' ? FRACTION_ES : FRACTION_EN;
  if (table[d] && n >= 1 && n < d) {
    if (lang === 'es') return (n === 1 ? 'un' : numberWords(n, 'es')) + ' ' + table[d][n === 1 ? 0 : 1];
    return (n === 1 ? (d === 2 ? 'one' : 'one') : numberWords(n, 'en')) + ' ' + table[d][n === 1 ? 0 : 1];
  }
  return numberWords(numerator, lang) + ' ' + PHRASES[lang].over + ' ' + numberWords(denominator, lang);
}

// Stakes are written small blind / big blind and read "one two"; a fraction
// of the pot, a result after "=" or a ratio that is not a blind pair reads as
// a fraction.
function slashWords(match, before, after, lang) {
  const parts = match.split('/');
  if (parts.length > 2) return parts.map((part) => numberWords(part, lang)).join(', ');
  const [a, b] = parts.map((part) => Number(part.replace(/,/g, '')));
  const fractionContext = (lang === 'es' && /^\s+del?\s+bote\b/i.test(after)) || /^\s*(?:pot|bote)\b/i.test(after) || /[=×(]\s*$/.test(before) || /^\s*[×)]/.test(after) ||
    /^\s*(?:is|es)\s+\d/.test(after) || /(?:of|de)\s+$/.test(before) && b > 10;
  const ratio = b / a;
  const stakes = !fractionContext && a > 0 && (ratio === 2 || ratio === 2.5 || ratio === 3);
  if (stakes) return numberWords(parts[0], lang) + ' ' + numberWords(parts[1], lang);
  return fractionWords(parts[0].replace(/,/g, ''), parts[1].replace(/,/g, ''), lang);
}

function bigBlindWords(number, lang) {
  const p = PHRASES[lang];
  const words = numberWords(number, lang);
  return (lang === 'es' ? esFeminineCount(words) : words) + ' ' + (Number(String(number).replace(/,/g, '')) === 1 ? p.bigBlind : p.bigBlinds);
}

function dropEchoedParentheticals(text) {
  let out = text;
  for (let pass = 0; pass < 3; pass++) {
    out = out.replace(/([^()]*?)\s*\(([^()]+)\)/g, (whole, before, inner) => {
      const head = before.toLowerCase().replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
      const words = inner.toLowerCase().replace(/[^\p{L}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
      if (words && (head === words || head.endsWith(' ' + words))) return before;
      return whole;
    });
  }
  return out;
}

/**
 * Text as the voice should say it: no card codes, symbols, digits,
 * abbreviations, markdown or brackets.
 */
export function speakable(raw, lang = 'en', { loanwords = true } = {}) {
  const language = langOf(lang);
  const p = PHRASES[language];
  const abbreviations = ABBREVIATIONS[language];
  let t = String(raw ?? '').normalize('NFC');
  if (!t.trim()) return '';

  // Markdown and typography.
  t = t.replace(/\*\*|__|`/g, '').replace(/^\s*#+\s*/gm, '').replace(/^\s*[-*•]\s+/gm, '')
    .replace(/[“”«»"]/g, '').replace(/[‘’]/g, '\'').replace(/…/g, '...').replace(/ /g, ' ')
    .replace(/\s*·\s*/g, ', ').replace(/[\u2013\u2014]/g, ', ');

  for (const [pattern, replacement] of RESPELL[language]) t = t.replace(pattern, replacement);

  // Cards: "A♠ K♠" -> "ace of spades, king of spades"; lone suit glyphs.
  t = t.replace(new RegExp(`${RANK}${SUITS}(?:\\s*${RANK}${SUITS})*`, 'g'), (run) => cardRunWords(run, language));
  t = t.replace(/[♠♥♦♣]/g, (suit) => (language === 'es' ? SUIT_SYMBOL_ES : SUIT_SYMBOL_EN)[suit]);

  // Times of day before ratios and lesson numbers: "11:55".
  t = t.replace(/\b(\d{1,2}):(\d{2})\b/g, (m, h, min) => numberWords(h, language) + ' ' +
    (min === '00' ? (language === 'es' ? 'en punto' : 'o\'clock') : min.startsWith('0') ? (language === 'es' ? 'cero ' : 'oh ') +
      numberWords(min.slice(1), language) : numberWords(min, language)));

  // Lesson, course, phase and unit numbers: "Lesson 3.3.1" -> "three three one".
  t = t.replace(/\b(Lesson|Lessons|Lección|Lecciones|Course|Curso|Phase|Fase|Unit|Unidad)\s+(\d+(?:\.\d+)+)/gi,
    (m, word, num) => word + ' ' + num.split('.').map((n) => numberWords(n, language)).join(' '));
  t = t.replace(/\b\d+\.\d+\.\d+\b/g, (num) => num.split('.').map((n) => numberWords(n, language)).join(' '));

  // Bet levels: 3-bet, 4-betting, Three-bet stays.
  t = t.replace(/\b([2-5])-([Bb]et)(s|ting|tor|tors)?\b/g, (m, n, bet, suffix = '') =>
    BET_ORDINAL[language][n] + '-' + bet.toLowerCase() + suffix);

  // Big blinds: "7.5BB-8BB", "45BB+", "2.5BB", "3 BB", "+1BB".
  t = t.replace(new RegExp(`(${NUM})\\s?BB\\s?-\\s?(${NUM})\\s?BB`, 'g'), (m, a, b) =>
    numberWords(a, language) + ' ' + p.to + ' ' + bigBlindWords(b, language));
  t = t.replace(new RegExp(`(${NUM})\\s?BB\\+`, 'g'), (m, a) => bigBlindWords(a, language) + ' ' + p.orMore);
  t = t.replace(new RegExp(`(${NUM})\\s?BBs?\\b`, 'g'), (m, a) => bigBlindWords(a, language));

  // Hand ranges and notation: TT+, AQs-ATs, 55-22, A7s+, AKo, AK, JJ.
  t = t.replace(/(?<![\w./-])([2-9TJQKA]{2}[so]?)(?:-([2-9TJQKA]{2}[so]?)|(\+))?(?![\w/])/g, (whole, first, last, plus) => {
    const a = validHand(first);
    if (!a) return whole;
    const hasLetter = /[TJQKA]/.test(first) || a.kind;
    if (last) {
      const b = validHand(last);
      if (!b || b.pair !== a.pair) return whole;
      if (!hasLetter && !a.pair) return whole;
      return handWords(a, language) + ' ' + p.through + ' ' + handWords(b, language);
    }
    if (plus) return handWords(a, language) + ' ' + p.orBetter;
    if (!hasLetter) return whole;
    return handWords(a, language);
  });
  // A bare pocket pair of digits ("88") when it sits in a list of hands.
  const handish = /(?:pocket|pareja|suited|offsuit|mismo palo|distinto palo|or better|o mejor)/;
  // Two passes: a pair after another bare pair ("99 and 88") sees the first already read.
  for (let pass = 0; pass < 2; pass++) {
    t = t.replace(/(?<![\w.,/-])([2-9])\1(?![\w%.,]?\d|[\w%])/g, (whole, rank, offset, str) => {
      const before = str.slice(Math.max(0, offset - 40), offset);
      const after = str.slice(offset + 2, offset + 42);
      const neighbour = new RegExp(`(?:${handish.source})[^.;:]{0,6}$`).test(before) ||
        /(?:pocket|pareja de|del mismo palo|de distinto palo|suited|offsuit|or better|o mejor)(?:\s+\p{L}+)?(?:,|\s+(?:and|or|y|o))\s+$/u.test(before) ||
        /(?:pocket|pareja de) \p{L}+\s+(?:through|to|a|hasta)\s+$/u.test(before) ||
        /^\s+(?:through|to|a|hasta)\s+(?:pocket|pareja)/.test(after) ||
        /^(?:,|\s(?:and|or|y|o))\s+(?:pocket|pareja|[2-9]{2}\b|(?:ace|king|queen|jack|ten|as|rey|reina|jota|diez)\b)/.test(after) ||
        /(?:pairs?|pares?|pares de|pair like|like|such as|como|add|Add|añade|Añade|drop|for|para)\s+$/.test(before) && !/^\s*(?:combos|combinaciones|chips|fichas|%)/.test(after);
      return neighbour ? p.pocket(rank) : whole;
    });
  }

  // Rank sequences: "K-7-2", "A-K", "9-x", "8-7" (not "3-4 outs").
  t = t.replace(new RegExp(`(?<![\\w.,-])(${RANK}|x)((?:-(?:${RANK}|x))+)(?![\\w-]|\\.\\d)`, 'g'), (whole, head, rest, offset, str) => {
    const parts = [head, ...rest.split('-').slice(1)];
    const letters = parts.some((part) => /[TJQKAx]/.test(part));
    const after = str.slice(offset + whole.length);
    if (parts.length === 2 && !letters) {
      if (UNIT_WORDS.test(after.trim()) || parts.some((part) => part === '10' && !/^\s*(?:on|en)\b/.test(after))) return whole;
    }
    if (parts.length === 2 && parts.includes('x') && !letters) return whole;
    const words = parts.map((part) => rankWordFor(part, language));
    return parts.length === 2 ? words.join(' ') : words.join(', ');
  });

  // Plural chip and rank numbers: "red 5s", "black 100s", "four Ts".
  t = t.replace(/\b(\d+)s\b/g, (m, n) => {
    const word = numberWords(n, language);
    if (language === 'es') return word + (/[aeiouáéó]$/.test(word) ? 's' : 'es');
    return word.replace(/y$/, 'ie').replace(/(six)$/, '$1e') + 's';
  });
  t = t.replace(/\bTs\b/g, language === 'es' ? 'dieces' : 'tens');

  // Abbreviations, longest first.
  for (const key of Object.keys(abbreviations).sort((a, b) => b.length - a.length)) {
    const escaped = key.replace(/[+]/g, '\\+');
    t = t.replace(new RegExp(`(?<![\\w])${escaped}(?![\\w+])`, 'g'), abbreviations[key]);
  }

  // Multipliers and grid sizes: "13x13", "3x the open".
  t = t.replace(new RegExp(`(${NUM})x(${NUM})`, 'g'), (m, a, b) => numberWords(a, language) + ' ' + p.by + ' ' + numberWords(b, language));
  t = t.replace(new RegExp(`(${NUM})x\\b`, 'g'), (m, a) => numberWords(a, language) + ' ' + p.times);

  // Percent ranges and percents.
  t = t.replace(new RegExp(`(${NUM})%\\s?(?:-|to|a)\\s?(${NUM})%`, 'g'), (m, a, b) =>
    numberWords(a, language) + ' ' + p.to + ' ' + numberWords(b, language) + ' ' + p.percent);
  t = t.replace(new RegExp(`(${NUM})\\s?%\\+`, 'g'), (m, a) => numberWords(a, language) + ' ' + p.percent + ' ' + p.orMore);
  t = t.replace(new RegExp(`(${NUM})\\s?%`, 'g'), (m, a) => numberWords(a, language) + ' ' + p.percent);
  t = t.replace(/%/g, ' ' + p.percent + ' ');
  t = t.replace(new RegExp(`(${NUM})\\+(?!\\d)`, 'g'), (m, a) => numberWords(a, language) + ' ' + p.orMore);

  // Stakes, fractions and payout lists: "1/2", "1/3 pot", "35/25/18/12/10".
  t = t.replace(new RegExp(`(?<![\\w.])(?:${NUM})(?:/(?:${NUM}))+(?![\\w.]\\d)`, 'g'), (m, offset, str) =>
    slashWords(m, str.slice(Math.max(0, offset - 12), offset), str.slice(offset + m.length, offset + m.length + 12), language));

  // Arithmetic and signs.
  t = t.replace(/\s*≈\s*/g, ' ' + p.about + ' ').replace(/\s*×\s*/g, ' ' + p.times + ' ')
    .replace(/\s*÷\s*/g, ' ' + p.dividedBy + ' ').replace(/\s*±\s*/g, ' ' + p.plusMinus + ' ')
    .replace(/√\s*/g, p.sqrt + ' ').replace(/²/g, ' ' + p.squared).replace(/\bln\(/g, p.ln + ' (')
    .replace(/\s+=\s+|\s*=\s*/g, ' ' + p.equals + ' ')
    .replace(/(?<=\))\s*\/\s*(?=[\d(])|\s+\/\s+(?=[\d(])|(?<=[\d)])\s+\/\s+/g, ' ' + p.dividedBy + ' ')
    .replace(/\s+\/\s+/g, ' ' + p.over + ' ')
    .replace(/\s+→\s+/g, ', ' + p.so + ' ').replace(/→/g, ' ' + p.to + ' ')
    .replace(/\s+&\s+|&/g, ' ' + p.and + ' ').replace(/\s*\|\s*/g, '. ');
  t = t.replace(new RegExp(`(^|[\\s(:;,])[+](${NUM})`, 'g'), (m, lead, n) => lead + p.plus + ' ' + n);
  t = t.replace(new RegExp(`(^|[\\s(:;,=])[-−](${NUM})`, 'g'), (m, lead, n) => lead + p.minus + ' ' + n);
  t = t.replace(/\s*−\s*(?=[\w(])/g, ' ' + p.minus + ' ');
  t = t.replace(/\s+[−-]\s+(?=[\w(])/g, (m, offset, str) => (/[\d)]\s*$/.test(str.slice(0, offset)) ? ' ' + p.minus + ' ' : ', '));
  t = t.replace(/(^|[\s(])[+]\s?(?=[A-Za-z])/g, '$1' + p.plus + ' ').replace(/\s+[+]\s+/g, ' ' + p.plus + ' ');
  t = t.replace(/−/g, ' ' + p.minus + ' ');

  // Numeric ranges: "9-12 chips", "3-4 outs", "15-to-1".
  t = t.replace(new RegExp(`(${NUM})\\s?-\\s?(${NUM})(?![\\w.]\\d)`, 'g'), (m, a, b) =>
    numberWords(a, language) + ' ' + p.to + ' ' + numberWords(b, language));

  // Every remaining number.
  t = t.replace(new RegExp(`(${NUM})`, 'g'), (m, n, offset, str) => {
    let words = numberWords(n, language);
    if (language === 'es' && !n.includes('.')) {
      // A numbered lesson is a label, even before a verb ("lección uno viste").
      if (/\b(?:lecci[oó]n|cap[ií]tulo|curso|p[aá]gina)\s+$/iu.test(str.slice(0, offset))) return words;
      const next = str.slice(offset + n.length).trimStart();
      if (ES_FEMININE.test(next)) words = esFeminineCount(words);
      else if (/^\p{L}/u.test(next) && !ES_NOT_A_NOUN.test(next)) words = esApocope(words);
    }
    return words;
  });

  // Word/word choices: "Check/Fold" -> "check or fold".
  t = t.replace(/(\p{L})\/(?=\p{L})/gu, '$1 ' + p.or + ' ');
  t = t.replace(/\//g, ' ');

  // Brackets become pauses; echoed parentheticals disappear.
  t = dropEchoedParentheticals(t);
  t = t.replace(/\s*\(\s*/g, ', ').replace(/\s*\)\s*(?=[.,;:?!])/g, '').replace(/\s*\)\s*/g, ', ')
    .replace(/[[\]{}]/g, ' ');

  // Tidy punctuation and spacing.
  t = t.replace(/\s+/g, ' ').replace(/\s+([.,;:?!])/g, '$1').replace(/([,;:])(?:\s*[,;:])+/g, '$1')
    .replace(/,\s*([.?!])/g, '$1').replace(/([.?!])\s*,/g, '$1').replace(/:\s*\./g, '.').replace(/^\s*[,;:.]\s*/, '')
    .replace(/\.{2,}(?!\.)/g, '.').replace(/(\p{L})-\s/gu, '$1 ').trim();
  if (language === 'es' && loanwords) {
    for (const [pattern, replacement] of ES_LOANWORDS) {
      t = t.replace(pattern, (word) => keepCase(word, typeof replacement === 'function' ? replacement(word) : replacement));
    }
  }
  return t;
}

function sentence(text) {
  let out = String(text || '').trim().replace(/[\s,;]+$/, '');
  if (!out) return '';
  out = out.replace(/^([¿¡]?)(\p{Ll})/u, (m, mark, letter) => mark + letter.toUpperCase());
  return /[.?!:]$/.test(out) ? out : out + '.';
}

// Capitalize the first letter after a sentence end, so "twelve" opens a sentence as "Twelve".
const capitalizeSentences = (text) => text.replace(/([.?!]\s+[¿¡]?)(\p{Ll})/gu, (m, lead, letter) => lead + letter.toUpperCase());

function joinChoices(options, lang) {
  const list = options.map((option) => String(option ?? '').trim().replace(/[.?!:;,]+$/, '')).filter(Boolean);
  if (!list.length) return '';
  const p = PHRASES[lang];
  if (list.length === 1) return list[0] + '.';
  return list.slice(0, -1).join('; ') + '; ' + p.or + ' ' + list.at(-1) + '.';
}

function cardList(cards, lang) {
  return (Array.isArray(cards) ? cards : []).map((code) => spokenCard(code, lang)).filter(Boolean).join(', ');
}

const hasCardText = (text) => /(?:10|[2-9TJQKA])[♠♥♦♣]/.test(String(text || ''));

/**
 * What the voice says for one reader page (buildLessonReaderPages entry), in
 * reading order. Practice and check pages read the question and the options,
 * never the answer, explanation or retry example.
 */
export function narrationTextForPage(page, options = {}) {
  return narrationPartsForPage(page, options).text;
}

/**
 * The same narration with where each piece came from, for the reader's
 * read-along highlight (readAlong.mjs). `parts` are the pieces in spoken
 * order with their character range in `text`; `field` names the page text
 * the piece reads aloud ('title', 'copy', 'block-<n>', 'prompt', 'options'),
 * or null for spoken descriptions of figures (cards, chips, seats, math).
 * `text` is exactly narrationTextForPage(page): the recordings are addressed
 * by its hash, so it must never change shape here.
 */
export function narrationPartsForPage(page, { lang = 'en', loanwords = true } = {}) {
  if (!page || typeof page !== 'object') return { text: '', parts: [] };
  const language = langOf(lang);
  const ui = academyUi(language);
  const p = PHRASES[language];
  const parts = [];
  const add = (text, field = null) => parts.push({ text, field });
  const say = (text, field = null) => { const spoken = speakable(text, language, { loanwords }); if (spoken) add(sentence(spoken), field); };
  const finish = () => {
    const joined = parts.map((part) => part.text).join(' ');
    const text = capitalizeSentences(joined);
    let offset = 0;
    const ranges = parts.map((part) => {
      const range = { field: part.field, start: offset, end: offset + part.text.length };
      offset = range.end + 1;
      return range;
    });
    // Capitalizing never changes a length in practice; if it ever did, the
    // ranges would be wrong, so none are given and nothing is highlighted.
    return { text, parts: text.length === joined.length ? ranges : [] };
  };

  if (page.kind === 'practice' || page.kind === 'check') {
    const question = page.question || {};
    const prompt = question.prompt || page.title;
    say(prompt, 'prompt');
    const cards = question.cards || page.cards;
    if (Array.isArray(cards) && cards.length && !hasCardText(prompt)) add(sentence(p.cardsShown + ' ' + cardList(cards, language)));
    const options = (question.options || []).map((option) => speakable(typeof option === 'string' ? option : option?.label, language, { loanwords }));
    const choices = joinChoices(options, language);
    if (choices) add(p.chooseOne + ' ' + choices, 'options');
    return finish();
  }

  say(page.title, 'title');
  say(page.copy, 'copy');
  (page.blocks || []).forEach((block, index) => say(block?.text, 'block-' + index));
  for (const example of page.examples || []) {
    say(example.label);
    const cards = cardList(example.cards, language);
    if (cards) add(sentence(cards));
    say(example.note);
  }
  if (Array.isArray(page.cards) && page.cards.length) {
    add(sentence(ui.cardsShown + ': ' + cardList(page.cards, language)));
  } else if (page.cards && typeof page.cards === 'object') {
    for (const [label, cards] of [[ui.yourCards, page.cards.hero], [ui.sharedCards, page.cards.board], [ui.opponentCards, page.cards.villain]]) {
      const list = cardList(cards, language);
      if (list) add(sentence(label + ': ' + list));
    }
    say(page.cards.caption);
  }
  for (const chip of page.chips || []) {
    const label = chip.label ? speakable(chip.label, language, { loanwords }).replace(/[\s,;:.]+$/, '') : '';
    const amount = chip.count == null ? ui.chipDenomination(chip.denomination) : ui.chipCount(chip.count, chip.denomination);
    add(sentence([label, speakable(amount, language, { loanwords })].filter(Boolean).join(', ')));
  }
  if (Array.isArray(page.situation)) {
    for (const row of page.situation) say(Array.isArray(row) ? row.filter(Boolean).join(': ') : row);
  }
  if (page.tableHighlight) {
    const { label, active, seats, note } = page.tableHighlight;
    say(label);
    const highlighted = (active || seats || []).map((seat) => ui.seatNames?.[seat] || seat);
    if (highlighted.length) {
      const joiner = language === 'es' ? ' y ' : ' and ';
      const list = highlighted.length > 1 ? highlighted.slice(0, -1).join(', ') + joiner + highlighted.at(-1) : highlighted[0];
      say(ui.highlightedSeats + list);
    }
    say(note);
  }
  if (page.mathBox) {
    for (const key of ['formula', 'inputs', 'result', 'ruleOf4And2']) say(page.mathBox[key]);
  }
  return finish();
}
