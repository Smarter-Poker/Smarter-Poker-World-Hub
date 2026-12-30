import { STATE_ABBREV_TO_NAME, STATE_NAME_TO_ABBREV } from '../poker-near-me/venueQueryHelpers.mjs';
import { omahaNotation } from './omahaNotation.mjs';

// Facts a public poker advertisement states in ordinary words. Shared by the
// source collector, host import, duplicate check and coverage board, so one
// spelling never means two things. Nothing here is part of a listing's
// fingerprint: the collector keeps its original rules for that.

const plain = value => typeof value === 'string'
  ? value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() : '';

export function stateCode(value) {
  const name = plain(value);
  const code = name.toUpperCase();
  return Object.hasOwn(STATE_ABBREV_TO_NAME, code) ? code : STATE_NAME_TO_ABBREV[name] || null;
}

export function sameState(reported, expected, country) {
  const known = country === 'US' && stateCode(expected);
  return known ? stateCode(reported) === known : plain(reported) === plain(expected);
}

export function sameCountry(reported, expected) {
  const name = plain(reported);
  if (name === plain(expected)) return true;
  if (expected === 'US') return /^(?:u ?s ?a?|(?:the )?united states(?: of america)?)$/.test(name);
  try { return name === plain(new Intl.DisplayNames('en', { type: 'region' }).of(expected)); }
  catch { return false; }
}

// Shared pieces are written into a pattern by their upper-case name.
const pieces = {
  DAY: /(?:mon|tues|wednes|thurs|fri|satur|sun)day/.source,
  ABROAD: /(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados?|domingos?|(?:lun|mar|mercre|jeu|vendre|same)dis?|dimanches?|(?:segunda|ter[cç]a|quarta|quinta|sexta)s?(?:[- ]feiras?)?)/.source,
  MONEY: /(?:\d{1,5}(?:\.\d{1,2})?|\.\d{1,2})/.source,
  WORD: /(?:nlh?e?|no[- ]limit|plo\d?|pot[- ]limit|limit|texas|hold[\s'’-]{0,2}em|omaha|cash(?: games?)?|blinds?|stakes|mixed)/.source,
};
Object.assign(pieces, {
  // What may not stand before or after a bare 1/3, because it makes it a date.
  CLEAR: /(?<![\w./$£€-])(?<!(?<!\b(?:every|each) )\bDAY,? )(?<!\b(?:mon|tue|tues|wed|thu|thurs|fri|sat|sun|on|date|starts?|starting|from|until|by),? )/.source.replace('DAY', pieces.DAY),
  UNDATED: /(?![\w/-]|\.\d|,? \d{4}\b|,? (?:at|@) ?\d|,? \d{1,2}(?::\d\d)? ?[ap]\.?m)/.source,
});
pieces.BLINDPAIR = /(\d{1,3}(?:\.\d{1,2})?|\.\d{1,2})\s?\/\s?(\d{1,3}(?:\.\d{1,2})?|\.\d{1,2})(?:\s?\/\s?(\d{1,3}))?/.source + pieces.UNDATED;
const build = pattern => new RegExp(pattern.source.replace(/BLINDPAIR|UNDATED|CLEAR|DAY|ABROAD|MONEY|WORD/g, name => pieces[name]), pattern.flags);
// Accented letters are not \w, so \b cannot end a Spanish, French or
// Portuguese word safely.
const words = pattern => new RegExp('(?<![\\p{L}\\p{N}])(?:' + build(pattern).source + ')(?![\\p{L}\\p{N}])', 'iu');
const recurrence = [
  ['biweekly', words(/(?:alternat(?:e|ing)|(?:every|each) second) DAYs?|each other week|quincenal(?:mente)?|quinzenal(?:mente)?|bimensuel(?:le)?|cada (?:dos|2) semanas|toutes les (?:deux|2) semaines|a cada (?:duas|2) semanas/)],
  ['monthly', words(/(?:first|second|third|fourth|last|1st|2nd|3rd|4th) (?:DAYs|DAY (?:of|in) (?:the|each|every) month)|each month|mensual(?:mente)?|mensal(?:mente)?|mensuel(?:le)?|cada mes|todos los meses|chaque mois|tous les mois|todo m[eê]s|todos os meses/)],
  ['weekly', words(/each (?:week|DAY)|(?<!(?:no|not|not on|except|except on|closed|closed on|excluding) )DAY(?:s| nights)|semanal(?:mente)?|hebdomadaire|cada semana|todas las semanas|chaque semaine|toutes les semaines|toda semana|todas as semanas|(?:cada|chaque|tous les|todos los|todas? as|todos os|tod[ao]) ABROAD/)],
  ['daily', words(/each day|todos los d[ií]as|tous les jours|todos os dias/)],
];
export const advertisedRecurrence = text => recurrence.find(([, pattern]) => pattern.test(text))?.[0] || null;

const holdem = /\bhold[\s'’-]{0,2}em\b/i;
const splitPot = /\bhi(?:gh)?[\s/-]?lo(?:w)?\b|\b(?:8|eight) or better\b/i;
const omaha = /\b(?:plo|omaha)\b/i;
const fixedHoldem = /(?<!\b(?:no|pot)[\s-])\b(?:limit|fl)\s(?:texas\s)?hold/i;
const fixedOmaha = /(?<!\b(?:no|pot)[\s-])\b(?:limit|fl)\somaha/i;
const five = /\b(?:5|five)[\s-]?cards? (?:plo|pot[\s-]limit omaha|omaha)\b/i;
const six = /\b(?:6|six)[\s-]?cards? (?:plo|pot[\s-]limit omaha|omaha)\b/i;

// Null when an ad names no game, or names two that one label cannot carry.
export function advertisedGame(raw) {
  const text = omahaNotation(raw);
  const split = splitPot.test(text);
  const nlh = (holdem.test(text) || /\bnlhe?\b/i.test(text)) && !fixedHoldem.test(text);
  let game = null;
  if (five.test(text)) game = split ? 'Big O' : 'PLO5';
  else if (six.test(text)) game = 'PLO6';
  else if (omaha.test(text) && !fixedOmaha.test(text)) game = split ? 'PLO8' : 'PLO';
  return game && nlh ? null : game || (nlh ? 'NLH' : null);
}

const BLINDS = new Set(['0.05/0.1', '0.1/0.2', '0.1/0.25', '0.2/0.4', '0.25/0.25', '0.25/0.5', '0.5/0.5', '0.5/1', '1/1', '1/2',
  '1/3', '2/2', '2/3', '2/4', '2/5', '3/5', '3/6', '4/8', '5/5', '5/10', '10/20', '10/25', '20/40', '25/25', '25/50', '50/100', '100/200']);
const symbols = build(/(?<![\w./])([$£€]MONEY)\s?\/\s?([$£€]?MONEY)(?:\s?\/\s?([$£€]?MONEY))?(?![\w/]|\.\d)/u);
const dashed = build(/(?<![\w./])(?<!\b(?:buy[ \-]?in|rebuys?|min|max|prizes?|food|fee|save)[: ]{1,2})([$£€])(MONEY)\s?[\-–]\s?[$£€]?(MONEY)(?![\w/]|\.\d|\s?[\-–]\s?[$£€\d]|\s+(?:buy|re-?buy|min|max|per|each|entry|prize|food|for food|add|tournament))/iu);
const cents = /(?<![\w./])(\d{1,2}) ?[c¢]? ?\/ ?(\d{1,2}) ?[c¢](?![\w/])/iu;
// A bare 1/3 can be January 3. It counts only beside a poker word, in a real
// blind structure, away from a weekday, "on", a year or a clock time.
const bare = [
  build(/CLEARBLINDPAIR(?=,? WORD\b)/i),
  build(/\bWORD ?[:,(]? ?CLEARBLINDPAIR/i),
  build(/CLEAR(\d{1,2})\/(\d{1,2})\/(\d)UNDATED/i),
];
const blinds = (low, high) => BLINDS.has(Number(low) + '/' + Number(high));

// Keeps the advertisement's own notation. A currency is never assumed.
export function advertisedStakes(text) {
  const money = symbols.exec(text);
  if (money) return money.slice(1).filter(Boolean).join('/');
  const range = dashed.exec(text);
  if (range && Number(range[2]) <= 10 && blinds(range[2], range[3])) return range[1] + range[2] + '/' + range[1] + range[3];
  const small = cents.exec(text);
  if (small && blinds(small[1] / 100, small[2] / 100)) return small[1] + 'c/' + small[2] + 'c';
  for (const pattern of bare) {
    const found = pattern.exec(text);
    if (!found || !blinds(found[1], found[2])) continue;
    const [, low, high, third] = found;
    // 5/10/25 is a date in 2025 as easily as a straddled game.
    if (third && (Number(third) < Number(high) || (Number(third) >= 20 && Number(third) < 40))) continue;
    return [low, high, third].filter(Boolean).join('/');
  }
  return null;
}

// Two comparable numbers from any stored or advertised form, else null.
export function blindPair(stakes) {
  if (typeof stakes !== 'string') return null;
  const values = [...stakes.matchAll(/(\d+(?:\.\d+)?|\.\d+) ?([c¢])?/gi)].map(([, n, cent]) => Number(n) / (cent ? 100 : 1));
  return values.length >= 2 && values[0] > 0 ? values.slice(0, 2) : null;
}
