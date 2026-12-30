// Prefill for the Schedule Game form. A draft carries only what a host, a poll
// or an earlier game actually said; every missing detail keeps the value the
// form already shows, and nothing is saved until the host presses Schedule Game.
import { nextGameDate } from './playerSchedule.mjs';
import { isIsoCalendarDate } from '../poker-near-me/pnmToday.mjs';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const FORMATS = [
  [/\bplo ?6\b|\b6[- ]card\b/i, 'plo6'], [/\bplo ?5\b|\b5[- ]card\b/i, 'plo5'], [/\bbig o\b/i, 'Big O'],
  [/\bplo ?4?\b|\bomaha\b/i, 'plo'], [/\bshort[- ]deck\b/i, 'Short Deck'], [/\bhorse\b/i, 'HORSE'],
  [/\bdealer['’]?s choice\b/i, 'Dealer’s Choice'], [/\bmixed\b/i, 'mixed'], [/\bnl(?:he?)?\b|\bhold ?['’]?em\b/i, 'nlhe'],
];
const pad = (n) => String(n).padStart(2, '0');

function statedDate(text, today) {
  const iso = text.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  if (iso && isIsoCalendarDate(iso)) return iso;
  const named = text.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?\b(?!\s*(?::|am|pm))/i);
  if (named) {
    const day = `-${pad(MONTHS.indexOf(named[1].toLowerCase()) + 1)}-${pad(named[2])}`;
    const year = Number(today.slice(0, 4));
    const next = [year, year + 1].map((y) => y + day).find((date) => isIsoCalendarDate(date) && date >= today);
    if (next) return next;
  }
  if (/\b(?:tonight|today)\b/i.test(text)) return today;
  if (/\btomorrow\b/i.test(text)) return new Date(Date.parse(today + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);
  const weekday = DAY_NAMES.findIndex((day) => new RegExp(`\\b${day}s?\\b`, 'i').test(text));
  return weekday < 0 ? undefined : nextGameDate(today, weekday);
}

/** The schedule details stated in one line of text. Details it does not state are left out. */
export function readScheduleText(value, today) {
  const text = String(value || '').slice(0, 300);
  const clock = text.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i);
  const military = clock ? null : text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  // Without a dollar sign 1/2 is as likely a date as a blind level.
  const stakes = text.match(/\$\d+(?:\.\d+)?\s*\/\s*\$?\d+(?:\.\d+)?/)
    || text.match(/\b\d+\/\d+(?=\s*(?:nl|plo|limit|hold|omaha|blinds|stakes|mixed|big o))/i);
  const seats = text.match(/\b(\d{1,3})[- ]?(?:seats?|players?|max|handed)\b/i);
  const stated = {
    scheduled_date: statedDate(text, today),
    scheduled_time: clock ? `${pad(Number(clock[1]) % 12 + (clock[3].toLowerCase() === 'pm' ? 12 : 0))}:${clock[2] || '00'}`
      : military ? `${pad(military[1])}:${military[2]}` : undefined,
    game_type: FORMATS.find(([pattern]) => pattern.test(text))?.[1],
    stakes: stakes?.[0].replace(/\s+/g, ''),
    max_players: seats && Number(seats[1]) >= 2 && Number(seats[1]) <= 100 ? Number(seats[1]) : undefined,
  };
  return Object.fromEntries(Object.entries(stated).filter(([, detail]) => detail !== undefined));
}

export const mentionsTournament = (text) => /\btourn(?:ey|ament)s?\b|\bfreeze ?out\b/i.test(String(text || ''));

const FIELDS = ['title', 'scheduled_date', 'scheduled_time', 'end_time', 'game_type', 'stakes', 'max_players', 'min_players',
  'buyin_min', 'buyin_max', 'food_drinks', 'allow_guests', 'guest_limit', 'notes'];

/** Merges a draft ({ fields } from a game, or { text } from a host or poll) into the form values. */
export function applyScheduleDraft(form, draft, today) {
  const given = { ...(draft?.text ? readScheduleText(draft.text, today) : {}), ...draft?.fields };
  const next = { ...form };
  for (const key of FIELDS) if (given[key] !== undefined && given[key] !== null) next[key] = given[key];
  if (Number(next.min_players) > Number(next.max_players)) next.min_players = next.max_players;
  return next;
}

/** The one option with the most votes. A tie or an unanswered poll has no winner. */
export function winningOption(poll) {
  const options = Array.isArray(poll?.options) ? poll.options : [];
  const top = Math.max(0, ...options.map((option) => Number(option?.votes) || 0));
  const leaders = options.filter((option) => Number(option?.votes) === top);
  return top > 0 && leaders.length === 1 ? leaders[0] : null;
}
