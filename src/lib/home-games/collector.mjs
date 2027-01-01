import { advertisedGame, advertisedRecurrence, advertisedStakes, sameCountry, sameState } from './adFacts.mjs';
import { omahaNotation } from './omahaNotation.mjs';
// This collector only produces review candidates. No raw advertisement, original
// title, address, contacts or third-party links are projected into a listing.
import { createHash } from 'node:crypto';
import { checkedSource, readSource } from './collectorSource.mjs';
import { listingTextProblem } from './listingText.mjs';
import { calendarRows, inArea, instant, isCalendar, plainText, publicVenue } from './calendarFeed.mjs';
import { venueOf } from './starterSources.mjs';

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

// Words that decide what a listing is called. A bar, lodge, senior center or
// charity night is never published as somebody's home game.
const ownHome = /\b(?:home (?:poker|games?|cash games?|card games?)|poker at home|private poker|partida (?:de p[oó]ker )?en casa|poker à domicile|p[oô]quer em casa)\b/i;
const charity = /\b(?:charity|charitable|fund-?rais(?:er|ers|ing)|benefit(?:s|ing)?|proceeds)\b/i;
const lodge = /\b(?:vfw|american legion|legion post|elks|moose lodge|moose family|eagles (?:club|lodge|aerie)|knights of columbus)\b/i;
const senior = /\bseniors?\b/i;
const bar = /\b(?:bar|pub|public house|tavern|grille?|saloon|brew(?:ery|ing|house|pub)|taproom|beer|cantina|lounge)\b/i;
const civic = /\b(?:seniors?|(?:community|civic|recreation|student) cent(?:er|re)|library|park district|university|college)\b/i;
const notAGame = /\b(?:poker (?:runs?|rides?|walks?|rally|rallies|paddles?|hikes?)|(?:video|strip) poker)\b/i;

function kindOf(text, venue, listed) {
  if (ownHome.test(text) && !venue) return 'Home Game';
  if (charity.test(text)) return 'Charity Poker Event';
  if (lodge.test(text)) return 'Lodge Poker Game';
  if (league.test(text)) return 'Poker League';
  if (senior.test(text)) return 'Senior Poker Club';
  if (bar.test(venue || '') || venueGame.test(text) || /\bbar poker\b/i.test(text)) return 'Bar Poker Game';
  return !venue && !listed && (homeGame.test(text) || cashGame.test(text)) ? 'Home Game' : 'Public Poker Game';
}

// A calendar event's own words count as its rhythm only when they name the
// weekday it falls on: "Every Monday" on a Monday, never "monthly" elsewhere.
function statedRate(text, weekday) {
  const own = RegExp('\\b(?:(?:every|each|alternate|first|second|third|fourth|last|1st|2nd|3rd|4th)(?: other)? ' + weekday + '|' + weekday + 's)\\b', 'i').exec(text)?.[0];
  return own ? rates.find(([, pattern]) => pattern.test(own))?.[0] || (/^(?:first|second|third|fourth|last|\d)/i.test(own) ? 'monthly' : advertisedRecurrence(own)) : null;
}

const clockLabel = time => (Number(time.slice(0, 2)) % 12 || 12) + time.slice(2) + (time < '12' ? ' AM' : ' PM');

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
  // Many sites write the whole address as one line. It has an area too.
  if (typeof address === 'string' && !inArea(address, source)) return null;
  if (row.cancelled === true || row.canceled === true || row.is_private === true || row.is_public === false || row.is_online === true
      || places.some(place => typeNames(place['@type']).some(type => /(^|\/)VirtualLocation$/i.test(type)))
      || (row.eventAttendanceMode && !/(^|\/)OfflineEventAttendanceMode$/i.test(str(row.eventAttendanceMode)))
      || (row.eventStatus && !/(^|\/)EventScheduled$/i.test(str(row.eventStatus)))
      || (row.status && !/^(active|scheduled|confirmed|published)$/i.test(str(row.status)))) return null;

  const title = str(row.name) || str(row.title);
  const venue = row.slot ? row.venue || venueOf(source.url) : places.map(place => publicVenue(place.name)).find(Boolean) || null;
  const text = [title, row.description, row.game_type, row.stakes, row.frequency, row.eventSchedule?.repeatFrequency, row.category, row.calendar, venue]
    .map(plainText).join(' ').normalize('NFKC').replace(/[\u200B-\u200F\uFEFF]/g,'').replace(/\s+/g,' ').trim();
  const home = homeGame.test(text) || cashGame.test(text);
  if (!text || text.length > 8192 || (!row.slot && !venue && !home && !league.test(text) && !venueGame.test(text)) || listingTextProblem(text)) return null;
  // "Poker Club" is a card room in Texas and a weekly table at a senior center.
  const claims = (civic.test(text) ? text.replace(/\bpoker clubs?\b/gi, 'poker') : text).replace(notCommercial, ' ');
  if (excluded.test(claims) || notAGame.test(claims)) return null;
  const gameText = omahaNotation(text);
  const originalGame = variants.find(([, pattern]) => pattern.test(gameText))?.[0] || null;
  const originalRate = rates.find(([, pattern]) => pattern.test(text))?.[0] || null;
  const original = !row.slot && homeGame.test(text) && !excluded.test(text) && (originalGame || pokerWord.test(text));
  if (!original && !originalGame && !pokerWord.test(text) && !newPokerWord.test(text)) return null;
  // "Pot limit Omaha hi-lo" and "5 card Omaha" matched only the plain PLO rule.
  const game_type = originalGame && originalGame !== 'PLO' ? originalGame : advertisedGame(text) || originalGame;
  const dated = row.startDate ?? row.starts_at ?? /\b\d{4}-\d{2}-\d{2}T/.test(text);
  // A dated ad keeps its date and its original recurrence. Newly understood
  // words only rescue ads that had neither and were thrown away.
  const frequency = row.slot ? row.rate || statedRate(text, row.weekday) : originalRate || (dated ? null : advertisedRecurrence(text));
  if (!(original && (originalRate || dated)) && (commercial.test(claims) || closed.test(text))) return null;
  const raw = row.startDate ?? row.starts_at ?? text.match(/\b\d{4}-\d{2}-\d{2}T[0-9:.+-]+Z?\b/)?.[0];
  const start = instant(raw, timezone);
  if (raw != null ? start == null || start <= now : !frequency) return null;
  // Never discard an explicit date just because its time is missing.
  if (raw == null && /\b\d{4}-\d{2}-\d{2}\b/.test(text)) return null;
  const until = row.endDate ?? row.ends_at;
  // Some calendars write no length, so an event ends the moment it starts.
  const end = until == null ? null : instant(until, timezone);
  if (until != null && (end == null || end <= now || end < start)) return null;
  const posted = row.datePublished ?? row.published_at;
  if (posted != null && !start) {
    const at = instant(posted, timezone);
    if (at == null || at > now || now - at > 45 * 86400000) return null;
  }
  const stakes = text.match(/(?:^|\s)([$£€]\d{1,5}(?:\.\d{1,2})?\s*\/\s*[$£€]?\d{1,5}(?:\.\d{1,2})?)(?![\d./])/u)?.[1]?.replace(/\s/g, '') || advertisedStakes(text);
  const starts_at = start == null ? null : new Date(start).toISOString();
  const identity = normalize(title || str(row.id) || str(row['@id']) || text);
  if (!identity) return null;
  // A calendar game is its title, place, weekday and time. Its next date is not
  // part of it, so a removed game stays removed when the week moves on.
  const key = row.slot ? ['calendar', normalize(country), normalize(state), normalize(city), row.slot] : [normalize(country), normalize(state), normalize(city), identity, originalGame, originalRate ? null : starts_at];
  const game = {
    name: [city, game_type, kindOf(text, venue, Boolean(row.slot))].filter(Boolean).join(' ')
      + (venue ? ' At ' + venue : '') + (row.slot ? ', ' + row.weekday + ' ' + clockLabel(row.time) : ''),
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
  if (!Array.isArray(rows) && !parsed['@graph']) throw Error('Invalid Event Feed');
  return [rows].flat().flatMap(row => nested(row));
}

// Structured pages wrap events in graphs, lists and parent events. A child
// keeps its parent's place unless it names its own.
function nested(row, depth = 0) {
  if (!row || typeof row !== 'object' || depth > 4) return [row];
  if (Array.isArray(row)) return row.flatMap(item => nested(item, depth + 1));
  if (row['@graph']) return nested([row['@graph']].flat(), depth + 1);
  if (Array.isArray(row.itemListElement)) return row.itemListElement.flatMap(item => nested(item?.item ?? item, depth + 1));
  const { subEvent, subEvents, ...own } = row;
  const children = [subEvent ?? subEvents ?? []].flat().filter(child => child && typeof child === 'object');
  return [own, ...children.flatMap(child => nested({ location: own.location, ...child }, depth + 1))];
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
          if (typeNames(row?.['@type']).some(type => /(^|\/)(Event|SocialEvent|SportsEvent|EventSeries)$/i.test(type))) structured.push(row);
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
  const calendar = source.format === 'text' && isCalendar(body) ? calendarRows(body, source, now) : null;
  const rows = calendar ? calendar.rows : source.format === 'json' ? jsonRows(body) : source.format === 'html' ? htmlRows(body)
    : body.split(/\r?\n[ \t]*\r?\n/).filter(s => s.trim()).map(description => ({ description }));
  if (rows.length > 500) throw Error('Too Many Source Records');
  const unique = new Map();
  const seen = new Map();
  let merged = 0, used = 0;
  for (const row of rows) {
    const found = candidate(row, source, now);
    if (!found) continue;
    const { game, facts } = found;
    used += row.events || 0;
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
  return { games: [...unique.values()], rejected: calendar ? calendar.total - used : rows.length - unique.size, ...(merged && { merged }) };
}

export async function collectHomeGames(source, run) {
  const checked = checkedSource(source);
  return parseHomeGameFeed(checked, await readSource(checked, run));
}
