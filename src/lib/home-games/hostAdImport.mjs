import { listingTextProblem } from './listingText.mjs';
import { locationProblem } from './memberPrivacy.mjs';

export const INVITE_LIMIT = 4096;
const types = {
  NLH: 'nlhe', PLO: 'plo', PLO5: 'plo5', PLO6: 'plo6', Mixed: 'mixed', Tournament: 'tournament',
};
const omahaFive = /\b(?:plo-?5|(?:5|five)[ -]?card (?:plo|omaha))\b/i;
const omahaSix = /\b(?:plo-?6|(?:6|six)[ -]?card (?:plo|omaha))\b/i;
const variants = [
  ['NLH', /\b(?:nlhe?|no[ -]?limit (?:texas )?hold['’ ]?em)\b/i],
  ['PLO5', omahaFive],
  ['PLO6', omahaSix],
  ['Mixed', /\b(?:mixed games?|dealer['’]?s choice)\b/i],
  ['Tournament', /\b(?:tournament|mtt|sng)\b/i],
];
function unique(values) {
  const options = new Set(values);
  return options.size === 1 ? options.values().next().value : null;
}

// Keep only typed values and fixed labels. Redacting pieces of the original
// invitation cannot reliably remove private names, addresses and entry codes.
export function parseExistingInviteText(raw) {
  if (typeof raw !== 'string' || raw.length > INVITE_LIMIT) return { problem: 'Use Up To ' + INVITE_LIMIT + ' Characters.', safeNotes: '' };
  const text = raw.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
    .replace(/(?:https?:\/\/|www\.)\S+|\S*@\S+/gi, ' ').replace(/\s+/g, ' ').trim();
  const problem = listingTextProblem(text);
  if (problem) return { problem, safeNotes: '' };
  // "PLO 6-max" and "PLO 8 PM" are neither six-card nor split-pot games.
  const gameText = text.replace(/\bplo ([568])\b(?![ -]?(?:max|handed|players?|seats?|am|pm)\b|:)/gi, 'PLO$1');
  const games = variants.filter(([, pattern]) => pattern.test(gameText)).map(([name]) => name);
  const rest = gameText.replace(omahaFive, '').replace(omahaSix, '');
  if (/\b(?:plo|pot[ -]?limit omaha)\b/i.test(rest) && !/\b(?:hi[ -]?lo|high[ -]?low|plo-?8)\b/i.test(rest)) games.push('PLO');
  const gameType = games.includes('Tournament') && !/\bcash\b/i.test(text) ? 'Tournament' : unique(games);
  const day = unique([...text.matchAll(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)s?\b/gi)]
    .map(([, name]) => name[0].toUpperCase() + name.slice(1).toLowerCase()));
  const weekly = !!day && !/\b(?:every other|bi[ -]?weekly|monthly|alternate|first|last)\b/i.test(text)
    && new RegExp('\\b(?:(?:every|each|weekly) ' + day + '|' + day + 's)\\b', 'i').test(text);
  const startTime = unique([...text.matchAll(/(?<![\d:])\b(1[0-2]|0?[1-9])(?::([0-5]\d))? ?(am|pm)\b|\b([01]\d|2[0-3]):([0-5]\d)\b(?! ?[ap]m)/gi)]
    .map(([, hour, minute, period, h24, m24]) => h24 ? h24 + ':' + m24 :
      String(Number(hour) % 12 + (/pm/i.test(period) ? 12 : 0)).padStart(2, '0') + ':' + (minute || '00')));
  const stakes = unique([...text.matchAll(/(?<![\/\w])(?<!\/ )\$(\d{1,6}(?:\.\d{1,2})?) ?\/ ?\$?(\d{1,6}(?:\.\d{1,2})?)(?![\w\/]|\.\d| ?\/)/g)]
    .map(([, low, high]) => Number(low) > 0 && Number(high) >= Number(low) ? '$' + low + '/$' + high : null));
  const maxPlayers = unique([...text.matchAll(/(?<![$.\/])\b(\d{1,3})(?:-max|[ -]?handed| seats? (?:total|maximum)| players? max)\b/gi)]
    .map(([, n]) => Number(n) >= 2 && Number(n) <= 100 ? Number(n) : null));
  const range = unique([...text.matchAll(/\bbuy[ -]?in[: ]+(\$\d{1,7} ?(?:to|[-–]) ?\$?\d{1,7})(?!\w|[.,]\d)|(\$\d{1,7} ?(?:to|[-–]) ?\$?\d{1,7}) buy[ -]?in\b/gi)]
    .map(([, after, before]) => (after || before).match(/\d+/g).map(Number).join('-')));
  const [min, max] = range ? range.split('-').map(Number) : [];
  const buyIn = max >= min && max <= 1000000 ? [min, max] : null;
  const safeNotes = [gameType, stakes, buyIn && '$' + min + ' To $' + max + ' Buy-In',
    maxPlayers && maxPlayers + ' Max', day && (weekly ? 'Every ' : '') + day, startTime].filter(Boolean).join(' · ');
  return { gameType, stakes, maxPlayers, day, weekly, startTime, buyIn, safeNotes };
}

export function hostImportChoices(raw, stakesOptions) {
  const ad = parseExistingInviteText(raw);
  const problem = ad.problem || locationProblem(raw);
  if (problem) return { problem, choices: [] };
  const choices = [];
  if (ad.gameType) choices.push({ label: 'Game · ' + ad.gameType, fields: { game_type: types[ad.gameType] } });
  if (ad.stakes) {
    const preset = stakesOptions.includes(ad.stakes);
    choices.push({ label: 'Blinds · ' + ad.stakes, fields: {
      stakes: preset ? ad.stakes : 'Custom', custom_stakes: preset ? '' : ad.stakes,
    } });
  }
  if (ad.buyIn) {
    const [min, max] = ad.buyIn;
    choices.push({ label: 'Buy-In · $' + min + ' To $' + max, fields: { min_buyin: min, max_buyin: max } });
  }
  if (ad.maxPlayers) choices.push({ label: 'Player Limit · ' + ad.maxPlayers, fields: { max_players: ad.maxPlayers } });
  if (ad.weekly && ad.startTime) choices.push({
    label: 'Every ' + ad.day + ' At ' + ad.startTime,
    fields: { recurring: true, schedule_days: [ad.day.toLowerCase()], start_time: ad.startTime },
  });
  return { choices, problem: choices.length ? null : 'No Clear Match. Include A Game Type, Blinds, Buy-In Range, Seat Limit Or Weekly Day And Time.' };
}
