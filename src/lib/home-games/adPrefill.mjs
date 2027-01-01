// Paste an ad, get a listing (2026-12-31). A host pastes the text of their own
// ad and the setup form is filled with what the text really says. It runs in
// the browser; the text is never sent or stored.
//
// Blinds, game, buy-in and seats come from the one existing invite reader
// (hostAdImport.mjs). This file adds what that reader leaves out on purpose:
// every weekly day, a start time on its own, the city, a name and a
// description. Those last three are the host's own words, so a sentence with an
// address, a way to reach somebody, a link or payment wording is dropped whole.
// Anything unclear or said two ways stays blank.
import { INVITE_LIMIT, parseExistingInviteText, settingChoices } from './hostAdImport.mjs';
import { listingTextProblem } from './listingText.mjs';
import { locationProblem, withoutStreetAddress } from './memberPrivacy.mjs';
import { mentionsPayment } from './paymentSafety.mjs';
import { cityLabel, cleanCity } from './localInterest.mjs';
import { STATE_NAME_PATTERN, US_STATES_BY_CODE, stateSlugToCode } from './locationUtils.js';

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const title = word => word[0].toUpperCase() + word.slice(1);

const PHONE = /(?<![\d$])(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)|(?<![\d$-])\d{3}[-.]\d{4}(?!\d)/g;
// Ten digits read out or spaced out to get past a filter.
const SPELLED_PHONE = /(?:\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|\d)\b[\s.,-]*){7,}/i;
const EMAIL = /[^\s@]{1,64}@[^\s@.]{1,64}\.[^\s@]+|\b[\w.+-]{1,64}\s{0,3}[[(]\s{0,3}at\s{0,3}[\])]\s{0,3}[\w.-]+|\b[\w.+-]{1,64}\s+at\s+[\w-]+\s+(?:dot|\.)\s*(?:com|net|org)\b/gi;
const LINK = /(?:https?:\/\/|www\.)\S+|\b[\w-]{1,64}\.(?:com|net|org|gg|me|link|io|co|app|us|info|ly)\b(?:\/\S*)?|(?<![\w.])@[a-z_][a-z0-9_.]+/gi;

// House numbers and unit codes the shared address rule does not know: "123
// Broadway", "Apt 4B", "gate code 77", "5th and Main".
const NOT_A_STREET = '(?:Buy|Max|Min|Player|Seat|Chip|Stack|Start|Rebuy|Re|Add|Entry|Entries|Guarantee|Gtd|Bb|Big|Small|People|Person|Dollar|Hand|Bonus|Cash|Prize|Freeroll|Tournament|Nl|No|Plo|Pot|Texas|Hold|Limit|Omaha|Table|Game|Pm|Am|Minute|Hour|Cent|Total|Deep|Straddle|And|Or|To|Card|Level|Blind|Regular|Top|Mile)';
const HOUSE = new RegExp(String.raw`(?<![$€£\d.,/:-])\b(?!(?:19|20)\d\d\b)\d{2,6}\s+(?:[NSEW]\.?\s+)?(?!${NOT_A_STREET}[a-z]*\b)(?!${NOT_A_STREET.toUpperCase()}[A-Z]*\b)[A-Z][A-Za-z'.-]+`, 'g');
const PLACE = [
  /\b(?:apt|apartment|unit|suite|ste|bldg|building|floor)\.?\s*#?\s*\d+\w?\b/i,
  /\b(?:gate|door|entry|access|garage|lock\s?box)\s+code\b|\bbuzz(?:er)?\b|\bcross\s+streets?\b|\bcorner\s+of\b|\bp\.?\s?o\.?\s+box\b/i,
  /\b\d{1,3}(?:st|nd|rd|th)\s+(?:and|&|\/)\s+\p{L}|\p{L}\s+(?:and|&)\s+\d{1,3}(?:st|nd|rd|th)\b(?!\s+place)/iu,
  /\b(?:on|off|at)\s+(?:[\p{L}\d.'-]+\s+){1,3}(?:street|avenue|ave|road|rd|lane|ln|drive|dr|boulevard|blvd|court|circle|parkway|pkwy|highway|hwy)\b/iu,
  /^\s*(?:street\s+)?(?:address|directions)\s*[:-]/i,
];
const STATES = STATE_NAME_PATTERN + '|' + Object.keys(US_STATES_BY_CODE).join('|');
const ZIP = new RegExp(`(\\b(?:${STATES})\\.?),?\\s+\\d{5}(?:-\\d{4})?\\b`, 'gi');
const has = (pattern, text) => text.search(pattern) >= 0;

// What must never reach a listing, in the words the host sees.
const PRIVATE = [
  ['Address Wording', text => !!locationProblem(text) || has(HOUSE, text) || PLACE.some(rule => has(rule, text))],
  ['Email Address', text => has(EMAIL, text)],
  ['Phone Number', text => has(PHONE, text) || has(SPELLED_PHONE, text)],
  ['Link Or Account Name', text => has(LINK, text.replace(EMAIL, ' '))],
  ['Payment Wording', mentionsPayment],
  ['House Fee Wording', text => !!listingTextProblem(text)],
];
const privateIn = text => PRIVATE.filter(([, found]) => found(text)).map(([label]) => label);

// "123 N. Main St. Joliet" is one sentence: an initial or a street word does not end it.
const sentences = text => text.split(/\n+|(?<=[!?])\s+|(?<!\b(?:\p{L}|st|ave|rd|dr|ln|ct|blvd|apt|ste|no|mt|ft|vs)\.)(?<=\.)\s+/iu)
  .map(part => part.trim()).filter(Boolean);

// The settings reader refuses a whole text for one fee word, so it is given the
// clauses that are clean. It returns typed values only, never the words.
function settingsText(parts) {
  return parts.map(part => {
    const line = part.replace(EMAIL, ' ').replace(LINK, ' ').replace(PHONE, ' ');
    const unfit = text => !!listingTextProblem(text) || mentionsPayment(text);
    return unfit(line) ? line.split(/[,;|]/).filter(clause => !unfit(clause)).join(', ') : line;
  }).filter(line => !listingTextProblem(line)).join(' . ')
    .replace(/@(?=\d)/g, 'at ')
    .replace(/\b(?:tournaments|tourneys?)\b/gi, 'tournament')
    // Common ways to write what the reader knows under one spelling.
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
    .replace(/(?<![\d$/-])(\d{1,2})-(\d{1,2})(?= (?:nlh?e?|no[ -]limit|plo|pot[ -]limit|hold|omaha|cash|blinds)\b)/gi,
      (all, low, high) => (Number(high) >= Number(low) && Number(high) <= 3 * Number(low) ? '$' + low + '/$' + high : all))
    .replace(/\b(?:max(?:imum)?(?: of)?|up to|limit(?:ed)?(?: to)?) (\d{1,3}) (?:players?|seats?|people)\b/gi, '$1-max')
    .replace(/\b(?:seats|max(?:imum)? players|players max)\s*[:=]\s*(\d{1,3})\b/gi, '$1-max')
    .replace(/\bbuy[ -]?ins?\s*[:=]?\s*(\d{2,6}) ?(?:-|–|to) ?\$?(\d{2,6})\b/gi, 'buy-in $$$1 to $$$2')
    .replace(/(?:\bbuy[ -]?ins?[: ]*)?\$(\d{1,6}) ?min(?:imum)?\b(?: buy[ -]?in)?[\s,/&-]*(?:and )?\$(\d{1,6}) ?max(?:imum)?\b(?: buy[ -]?in)?/gi, ' buy-in $$$1 to $$$2 ')
    .replace(/\bmin(?:imum)?(?: buy[ -]?in)?(?: of)?[: ]+\$(\d{1,6})[\s,/&-]*(?:and )?max(?:imum)?(?: buy[ -]?in)?(?: of)?[: ]+\$(\d{1,6})\b/gi, ' buy-in $$$1 to $$$2 ')
    // "7-11pm" and "7 PM To Midnight" start at seven.
    .replace(/(?<![\d:$/.-])(\d{1,2}(?::[0-5]\d)?) ?([ap]\.?m\b\.?)? ?(?:-|–|to|till?|until) ?(?:(\d{1,2})(?::[0-5]\d)? ?([ap])\.?m\b\.?|(midnight|late|close|noon)\b)/gi,
      (all, start, own, end, half) => (own ? start + own
        : half && Number(end) !== 12 && parseInt(start, 10) < Number(end) ? start + ' ' + half + 'm' : ' '));
}

const DAY = '(?:mon(?:day)?|tues?(?:day)?|wed(?:s|nesday)?|thu(?:rs?|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)s?\\b\\.?';
const JOIN = '\\s*(?:,\\s*(?:and\\s+|&\\s*)?|and\\s+|&\\s*|/\\s*|\\+\\s*)';
const dayList = list => (list.match(new RegExp('\\b' + DAY, 'gi')) || []).map(day => DAYS.find(name => name.startsWith(day.slice(0, 3).toLowerCase())));

/** The days a text says the game runs every week, in week order. Empty when it does not say. */
function weeklyDays(text) {
  if (/\b(?:every other|bi[ -]?weekly|monthly|(?:each|every|once a) month|alternat\w*|semi[ -]?monthly)\b/i.test(text)
    || new RegExp('\\b(?:1st|2nd|3rd|4th|5th|first|second|third|fourth|last)(?:\\s*(?:and|&|,)\\s*\\w+)? ' + DAY, 'i').test(text)
    || new RegExp('\\b(?:no|not|except|excluding|closed|skip(?:ping)?|but)\\b(?: \\w+){0,3} ' + DAY, 'i').test(text)) return [];
  if (/\b(?:every (?:single )?(?:day|night)|daily|nightly|7 (?:days|nights) a week|seven (?:days|nights) a week)\b/i.test(text)) return DAYS;
  const found = new Set();
  const lists = [new RegExp(`\\b(?:every|each|weekly(?: on)?)\\s+(${DAY}(?:${JOIN}(?:every |each )?${DAY})*)`, 'gi'),
    new RegExp(`\\b((?:${DAY}${JOIN})*(?:mon|tues|wednes|thurs|fri|satur|sun)days\\b(?:${JOIN}(?:mon|tues|wednes|thurs|fri|satur|sun)days\\b)*)`, 'gi')];
  for (const pattern of lists) for (const [, list] of text.matchAll(pattern)) dayList(list).forEach(day => found.add(day));
  return DAYS.filter(day => found.has(day));
}

// A city is the words between a state and the nearest word that cannot be part of one.
const BEFORE_A_CITY = new RegExp('^(?:in|near|at|around|from|of|to|by|on|for|the|a|an|our|my|your|we|we\'re|is|are|and|or|with|this|area|downtown|greater|suburban|nearby'
  + '|play|playing|come|join|host|hosts|hosting|hosted|visit|located|location|where|games?|poker|night|nights|club|league|home|house|cash|private|friendly|weekly|every|live|social|casual|local|open'
  + '|nlhe?|plo\\d?|hold\'?em|holdem|omaha|texas|limit|mixed|tournaments?|players?|seats?|handed|max|pm|am|' + DAY + ')$', 'i');
const WORDY_CODES = new Set(['IN', 'OR', 'ME', 'HI', 'OK', 'LA', 'DE', 'AL', 'MA', 'PA', 'CO']);
const STATE = new RegExp(`(,\\s*|\\s+)(${STATES})\\b(?!['’]|\\s+(?:hold|(?:city|beach|street|st|ave|avenue|road|rd|blvd)\\b))`, 'gi');
// "New York, NY": the first name is the city.
const THEN_A_STATE = new RegExp(`^,?\\s+(?:${STATES}|${STATE_NAME_PATTERN.replace(/\b[a-z]/g, letter => letter.toUpperCase())})\\b`);
const POKER_WORDS = /\b(?:nl|nlhe?|plo\d?|hold'?em|players?|max|seats?|blinds?|game|games|[ap]m|at|in|for)\b/i;

function places(text) {
  const found = new Map();
  for (const match of text.matchAll(STATE)) {
    const [, gap, name] = match;
    const comma = gap.includes(',');
    const code = name.length === 2;
    if (!code && THEN_A_STATE.test(text.slice(match.index + match[0].length))) continue;
    if (code && name !== name.toUpperCase() && (!comma || WORDY_CODES.has(name.toUpperCase()))) continue;
    // Without a comma "Joliet IL" is a place, but "PLO OR NLH" and "Port Washington" are not.
    if (!comma && (WORDY_CODES.has(name) || /^washington$/i.test(name) || (!code && name[0] === name[0].toLowerCase()))) continue;
    const words = [];
    const before = text.slice(0, match.index).split(/\s+/);
    let ended = 'start';
    while (before.length) {
      const word = before.pop();
      if (!word) continue;
      if (word === '#') { ended = 'address'; break; }
      if (BEFORE_A_CITY.test(word) || !/^\p{L}[\p{L}.'’-]*$/u.test(word)) { ended = 'word'; break; }
      words.unshift(word);
      if (words.length > 3) break;
    }
    const city = words.length <= 3 && ended !== 'address' ? cleanCity(words.join(' ')) : '';
    // "come on down joliet il" in lower case gives nothing to tell the city by.
    if (!city || (!comma && city === city.toLowerCase())) continue;
    const label = cityLabel(city);
    const state = stateSlugToCode(name);
    found.set((label + state).toLowerCase(), { city: label, state });
  }
  return [...found.values()];
}

const NAMING = /\b(?:home|poker|card|cards|game|games|club|league|night|nights|hold'?em|holdem|omaha|tournament|series|social)\b/i;
const PITCH = /^(?:weekly|monthly|looking|need|needed|anyone|any|join|come|we|we're|i|i'm|im|my|hey|hi|hello|who|want|wanted|new|now|seeking|calling|starting|hosting|players|open|is|are|please|there|this|if|have|got)\b/i;
const tidy = text => text.replace(/[\p{Extended_Pictographic}\u200b-\u200f\ufe0f\ufeff*_~#"“”]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[\s\-–|:•.,]+|[\s\-–|:•,.!]+$/g, '').trim();

/** The ad's own title: a "Name:" line, a "called" name, or a short first line that reads as one. */
function adName(parts) {
  const said = parts.map(part => part.match(/^(?:group |game |club )?name\s*[:=]\s*(.+)$/i)?.[1]
    || part.match(/\b(?:called|named)\s+(?:the\s+)?["“]([^"”]{3,60})["”]/i)?.[1]).find(Boolean);
  const first = (parts[0] || '').split(/\s+[-–|•]\s+|[:|•]/)[0];
  const name = tidy(said || first);
  if (name.length < 4 || name.length > 60 || privateIn(name).length) return '';
  if (!said && (!NAMING.test(name) || PITCH.test(name) || /[$\d?]|,/.test(name) || name.split(' ').length < 2 || name.split(' ').length > 7)) return '';
  return name;
}

/** The host's own sentences, without any that carry something private. */
function adDescription(text, name) {
  let kept = '';
  for (const line of text.split('\n')) for (const [index, part] of sentences(line).entries()) {
    if (tidy(part) === name || /^(?:location|where|phone|cell|call|text|contact|email|link|address|directions)\s*[:\-–]?$/i.test(part)) continue;
    // Checked joined: a house number on one line and its street on the next is an address.
    const next = kept ? kept + (index ? ' ' : '\n') + part : part;
    if (next.length > 2000 || privateIn(part).length) continue;
    if (!privateIn(next).length) kept = next;
    else kept = kept.replace(/\s*\b\d+\s*(?:[NSEW]\.?)?$/i, '');
  }
  return kept.length >= 20 ? kept : '';
}

/**
 * What the ad says, as choices for the setup form, and what was left out of it.
 * { problem, choices: [{ label, fields }], left: ['Street Address', ...] }
 */
export function adPrefill(raw, stakesOptions) {
  if (typeof raw !== 'string' || raw.length > INVITE_LIMIT) return { problem: 'Use Up To ' + INVITE_LIMIT + ' Characters.', choices: [], left: [] };
  const text = raw.normalize('NFKC').replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/\r/g, '').replace(/[^\S\n]+/g, ' ').replace(ZIP, '$1').trim();
  const parts = sentences(text);
  const whole = privateIn(text);
  const left = PRIVATE.map(([label]) => label).filter(label => whole.includes(label) || parts.some(part => privateIn(part).includes(label)));

  const facts = settingsText(parts);
  const ad = parseExistingInviteText(facts);
  const choices = ad.problem ? [] : settingChoices(ad, stakesOptions);
  const days = weeklyDays(facts);
  if (days.length) choices.push({ label: 'Every ' + (days.length === 7 ? 'Day' : days.map(title).join(', ')), fields: { recurring: true, schedule_days: [...days] } });
  if (ad.startTime) choices.push({ label: 'Start Time · ' + ad.startTime, fields: { start_time: ad.startTime } });

  // '#' stands where a house number was: the words after it may be its street.
  const open = parts.map(part => withoutStreetAddress(part, found => (POKER_WORDS.test(found) ? found : ' | ')).replace(EMAIL, ' ').replace(LINK, ' ').replace(HOUSE, ' # ')).join(' | ');
  const found = places(open);
  if (found.length === 1) {
    const [{ city, state }] = found;
    // A pin set earlier belongs to another place.
    choices.push({ label: 'Location · ' + city + ', ' + state,
      fields: { city, state, approximate_lat: null, approximate_lng: null, neighborhood: '', zip_code: '' } });
  }
  const name = adName(parts);
  if (name) choices.push({ label: 'Group Name · ' + name, fields: { name } });
  const description = adDescription(text, name);
  // Alone it would only copy the paste into the form, which is not reading an ad.
  if (description && choices.length) choices.push({ label: 'Description', text: description, fields: { description } });
  return { choices, left, problem: choices.length ? null
    : 'No Clear Match. Include A Game Type, Blinds, Buy-In Range, Seat Limit, Weekly Day, Start Time Or City And State.' };
}
