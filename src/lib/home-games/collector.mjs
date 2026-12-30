import { advertisedGame, advertisedRecurrence, advertisedStakes, sameCountry, sameState } from './adFacts.mjs';
import { omahaNotation } from './omahaNotation.mjs';
// This collector only produces review candidates. No raw advertisement, original
// title, address, contacts or third-party links are projected into a listing.
import { createHash } from 'node:crypto';
import { checkedSource, readSource } from './collectorSource.mjs';
import { listingTextProblem } from './listingText.mjs';
import { gameStart } from './playerSchedule.mjs';

// FROZEN. variants, rates and homeGame decide the fingerprint, and a changed
// fingerprint brings a suppressed listing back as a new one. Teach the parser
// new words in adFacts.mjs or in the lists after these, never here.
const variants = [
  ['Big O', /\bbig[\s-]+o\b/i],
  ['PLO8', /\bplo-?8\b/i],
  ['PLO6', /\b(?:plo-?6|6[- ]card plo)\b/i],
  ['PLO5', /\b(?:plo-?5|5[- ]card plo)\b/i],
  ['PLO', /\b(?:plo|pot[- ]limit omaha)\b/i],
  ['NLH', /\b(?:nlhe?|no[- ]limit (?:texas )?hold['’ ]?em)\b/i],
  ['Stud', /\b(?:seven|7)[- ]card stud\b/i],
  ['Mixed', /\b(?:mixed games?|dealer['’]?s choice|h\.?o\.?r\.?s\.?e)\b/i],
];
const rates = [
  ['biweekly', /\b(?:bi[- ]?weekly|every (?:other|two)|fortnightly|P2W)\b/i],
  ['monthly', /\b(?:monthly|every month|P1M)\b/i],
  ['weekly', /\b(?:weekly|P1W|every (?:week|monday|tuesday|wednesday|thursday|friday|saturday|sunday))s?\b/i],
  ['daily', /\b(?:daily|every day|P1D)\b/i],
];
const homeGame = /\b(?:home (?:poker|games?)|poker (?:at home|night)|private poker|partida (?:de p[oó]ker )?en casa|poker à domicile|p[oô]quer em casa)\b/i;
const excluded = /\b(?:casino|card ?room|online|virtual|poker app|invite[- ]only|members[- ]only|do not (?:share|post|repost)|cancelled|canceled|postponed|no longer|no more home|(?:event|game) ended|no seats available|discontinued|(?:looking for|seeking) (?!players?\b|regulars?\b)(?:an? |some )?(?:\w+ ){0,5}(?:games?|poker|seat)|anyone hosting|who hosts)\b/i;
const cashGame = /\b(?:home ?games?|home (?:cash|card) games?|noche de p[oó]ker|soir[ée]e poker|noite de p[oô]quer)\b/i;
const league = /\b(?:poker leagues?|liga de p[oó]ker|liga de p[oô]quer|ligue de poker)\b/i;
const venueGame = /\b(?:(?:bar|pub|tavern) poker|poker (?:at|in) (?:the|a|our) (?:bar|pub|tavern))\b/i;
const pokerWord = /\b(?:p[oó]ker|p[oô]quer|hold['’ ]?em|omaha)\b/i;
const newPokerWord = /\b(?:hold[\s'’-]{0,2}em|cash games?)\b/i;
// "Not a casino" describes a private or recreational game, not a casino.
const notCommercial = /\b(?:not|no|isn['’]t|never) (?:(?:at|in) )?(?:an? |any |the )?(?:casinos?|card ?rooms?|poker rooms?)(?:,? (?:or|nor|and) (?:an? |any )?(?:casinos?|card ?rooms?|poker rooms?))?\b/gi;
// Applied only to ads the original rules could not read, so no listing that
// is already in the registry is dropped by a newer rule.
const commercial = /\b(?:casinos|cassinos?|card[- ]?(?:rooms?|houses?|clubs?)|poker ?rooms?|poker clubs?)\b/i;
const closed = /(?<![\p{L}])(?:en l[ií]nea|en ligne|cancelad[ao]s?|annul[ée]e?s?|suspendid[ao]|sur invitation|solo (?:por )?invitaci[oó]n|s[oó]lo miembros|apenas convidados|somente convidados|complet)(?![\p{L}])/iu;
const days = /\b(?:mon|tues|wednes|thurs|fri|satur|sun)day/gi;
const clock = /\b(?:1[0-2]|0?[1-9])(?::[0-5]\d)? ?[ap]\.? ?m\b|\b(?:[01]\d|2[0-3]):[0-5]\d\b/gi;
const facet = (text, pattern) => [...new Set((text.match(pattern) || []).map(value => value.toLowerCase().replace(/[ .]/g, '')))].sort().join(',');
const typeNames = value => [value].flat().map(str);
const normalize = value => value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const str = value => typeof value === 'string' ? value.trim() : '';

function instant(raw, zone) {
  const parts = /^(\d{4}-\d{2}-\d{2})T([01]\d:[0-5]\d|2[0-3]:[0-5]\d)(:[0-5]\d)?(?:\.\d{1,3})?(Z|[+-]\d\d:\d\d)?$/.exec(str(raw));
  if (!parts) return null;
  const [, day, time, seconds, offset] = parts;
  const date = Date.parse(day);
  if (!Number.isFinite(date) || new Date(date).toISOString().slice(0,10) !== day) return null;
  const at = offset ? Date.parse(raw) : gameStart({ scheduled_date: day, start_time: time + (seconds || '') }, zone);
  if (!Number.isFinite(at)) return null;
  // Fall-back overlaps admit two instants. Only an explicit offset can
  // resolve them. Spring-forward gaps fail the same wall-clock round trip.
  if (!offset) {
    const clock = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23',
    });
    const local = clock.format(at);
    if ([-120,-90,-60,-30,30,60,90,120].some(minutes => clock.format(at + minutes * 60000) === local)) return null;
  }
  return at;
}

function candidate(row, source, now) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const { city, state, country, timezone } = source;
  const places = [row.location].flat().filter(Boolean);
  const address = places.find(place => place.address)?.address || {};
  for (const [reported, matches] of [
    [row.city ?? address.addressLocality, value => normalize(value) === normalize(city)],
    [row.state ?? address.addressRegion, value => sameState(value, state, country)],
    [row.country ?? address.addressCountry?.name ?? address.addressCountry, value => sameCountry(value, country)],
  ]) {
    if (reported != null && !matches(str(reported))) return null;
  }
  if (row.cancelled === true || row.canceled === true || row.is_private === true || row.is_public === false || row.is_online === true
      || places.some(place => typeNames(place['@type']).some(type => /(^|\/)VirtualLocation$/i.test(type)))
      || (row.eventAttendanceMode && !/(^|\/)OfflineEventAttendanceMode$/i.test(str(row.eventAttendanceMode)))
      || (row.eventStatus && !/(^|\/)EventScheduled$/i.test(str(row.eventStatus)))
      || (row.status && !/^(active|scheduled|confirmed|published)$/i.test(str(row.status)))) return null;

  const title = str(row.name) || str(row.title);
  const text = [title, row.description, row.game_type, row.stakes, row.frequency, row.eventSchedule?.repeatFrequency]
    .map(str).join(' ').normalize('NFKC').replace(/[\u200B-\u200F\uFEFF]/g,'').replace(/\s+/g,' ').trim();
  const home = homeGame.test(text) || cashGame.test(text);
  if (!text || text.length > 8192 || (!home && !league.test(text) && !venueGame.test(text)) || listingTextProblem(text)) return null;
  const claims = text.replace(notCommercial, ' ');
  if (excluded.test(claims)) return null;
  const gameText = omahaNotation(text);
  const originalGame = variants.find(([, pattern]) => pattern.test(gameText))?.[0] || null;
  const originalRate = rates.find(([, pattern]) => pattern.test(text))?.[0] || null;
  const original = homeGame.test(text) && !excluded.test(text) && (originalGame || pokerWord.test(text));
  if (!original && !originalGame && !pokerWord.test(text) && !newPokerWord.test(text)) return null;
  // "Pot limit Omaha hi-lo" and "5 card Omaha" matched only the plain PLO rule.
  const game_type = originalGame && originalGame !== 'PLO' ? originalGame : advertisedGame(text) || originalGame;
  const dated = row.startDate ?? row.starts_at ?? /\b\d{4}-\d{2}-\d{2}T/.test(text);
  // A dated ad keeps its date and its original recurrence. Newly understood
  // words only rescue ads that had neither and were thrown away.
  const frequency = originalRate || (dated ? null : advertisedRecurrence(text));
  if (!(original && (originalRate || dated)) && (commercial.test(claims) || closed.test(text))) return null;
  const raw = row.startDate ?? row.starts_at ?? text.match(/\b\d{4}-\d{2}-\d{2}T[0-9:.+-]+Z?\b/)?.[0];
  const start = instant(raw, timezone);
  if (raw != null ? start == null || start <= now : !frequency) return null;
  // Never discard an explicit date just because its time is missing.
  if (raw == null && /\b\d{4}-\d{2}-\d{2}\b/.test(text)) return null;
  const until = row.endDate ?? row.ends_at;
  if (until != null && !(instant(until, timezone) > (start ?? now))) return null;
  const posted = row.datePublished ?? row.published_at;
  if (posted != null && !start) {
    const at = instant(posted, timezone);
    if (at == null || at > now || now - at > 45 * 86400000) return null;
  }
  const stakes = text.match(/(?:^|\s)([$£€]\d{1,5}(?:\.\d{1,2})?\s*\/\s*[$£€]?\d{1,5}(?:\.\d{1,2})?)(?![\d./])/u)?.[1]?.replace(/\s/g, '') || advertisedStakes(text);
  const starts_at = start == null ? null : new Date(start).toISOString();
  const identity = normalize(title || str(row.id) || str(row['@id']) || text);
  if (!identity) return null;
  const key = [normalize(country), normalize(state), normalize(city), identity, originalGame, originalRate ? null : starts_at];
  const kind = home ? 'Home Game' : league.test(text) ? 'Poker League' : 'Public Poker Game';
  const game = {
    name: [city, game_type, kind].filter(Boolean).join(' '),
    city, state, country, game_type, stakes, frequency, starts_at, source_url: source.url,
    fingerprint: createHash('sha256').update(JSON.stringify(key)).digest('hex'),
  };
  return { game, facts: [stakes || '', facet(text, days), facet(text, clock)] };
}

function jsonRows(body) {
  let parsed;
  try { parsed = JSON.parse(body); }
  catch { throw Error('Unreadable Event Feed'); }
  const rows = Array.isArray(parsed) ? parsed : parsed?.['@graph'] ?? parsed?.events ?? [parsed];
  if (!Array.isArray(rows)) throw Error('Invalid Event Feed');
  return rows;
}

// Only explicit structured scripts or self-contained article blocks count.
// Skip comments, scripts and styles. Never execute markup or fetch resources.
function htmlRows(body) {
  const structured = [], ads = [];
  const tags = /<!--|<\/?(script|article|style|time)\b[^<>]{0,1024}>/gi;
  const lower = body.replace(/[A-Z]/g, c => c.toLowerCase());
  let article, match;
  while ((match = tags.exec(body))) {
    const tag = match[1]?.toLowerCase();
    if (!tag || tag === 'script' || tag === 'style') {
      const close = tag ? '</' + tag + '>' : '-->';
      const end = lower.indexOf(close, tags.lastIndex);
      if (end < 0) throw Error('Incomplete Source Markup');
      if (tag === 'script' && /\stype\s*=\s*["']application\/ld\+json["']/i.test(match[0])) {
        for (const row of jsonRows(body.slice(tags.lastIndex, end))) {
          if (typeNames(row?.['@type']).some(type => /(^|\/)(Event|SocialEvent|SportsEvent)$/i.test(type))) structured.push(row);
        }
      }
      if (article) article.blocked = true;
      tags.lastIndex = end + close.length;
    } else if (tag === 'article') {
      if (match[0][1] !== '/') article = { offset: tags.lastIndex };
      else if (article) {
        if (!article.blocked) {
          const description = body.slice(article.offset, match.index).replace(/<[^<>]*>/g, ' ');
          ads.push({ description, startDate: article.time });
        }
        article = null;
      }
    } else if (article && tag === 'time') {
      article.time ??= match[0].match(/\sdatetime\s*=\s*["']([^"']+)["']/i)?.[1];
    }
  }
  if (!structured.length && !ads.length) throw Error('No Recognized Event Markup');
  return structured.length ? structured : ads;
}

export function parseHomeGameFeed(config, body, now = Date.now()) {
  const source = checkedSource(config);
  if (!Number.isFinite(now) || typeof body !== 'string' || !body.trim() || Buffer.byteLength(body) > 512 * 1024) {
    throw Error('Invalid Source Input');
  }
  const rows = source.format === 'json' ? jsonRows(body) : source.format === 'html' ? htmlRows(body)
    : body.split(/\r?\n[ \t]*\r?\n/).filter(s => s.trim()).map(description => ({ description }));
  if (rows.length > 500) throw Error('Too Many Source Records');
  const unique = new Map();
  const seen = new Map();
  let merged = 0;
  for (const row of rows) {
    const found = candidate(row, source, now);
    if (!found) continue;
    const { game, facts } = found;
    const existing = unique.get(game.fingerprint);
    // One title in one city is one fingerprint, and giving the second ad its
    // own would let a reordered feed revive a suppressed one. Count ads that
    // state different stakes, days or times so staff are told of the merge.
    const first = seen.get(game.fingerprint);
    if (!first) seen.set(game.fingerprint, facts);
    else if (facts.some((fact, i) => fact && first[i] && fact !== first[i])) merged++;
    // An earlier advertised date wins over a later or undated repeat.
    if (!existing || (game.starts_at && (!existing.starts_at || game.starts_at < existing.starts_at))) {
      unique.set(game.fingerprint, game);
    }
  }
  return { games: [...unique.values()], rejected: rows.length - unique.size, ...(merged && { merged }) };
}

export async function collectHomeGames(source) {
  const checked = checkedSource(source);
  return parseHomeGameFeed(checked, await readSource(checked));
}
