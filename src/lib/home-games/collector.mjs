import { omahaNotation } from './omahaNotation.mjs';
// This collector only produces review candidates. No raw advertisement, original
// title, address, contacts or third-party links are projected into a listing.
import { createHash } from 'node:crypto';
import { checkedSource, readSource } from './collectorSource.mjs';
import { listingTextProblem } from './listingText.mjs';
import { gameStart } from './playerSchedule.mjs';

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
  const address = row.location?.address || {};
  for (const [reported, expected] of [
    [row.city ?? address.addressLocality, city], [row.state ?? address.addressRegion, state],
    [row.country ?? address.addressCountry?.name ?? address.addressCountry, country],
  ]) {
    if (reported != null && normalize(str(reported)) !== normalize(expected)) return null;
  }
  if (row.cancelled === true || row.canceled === true || row.is_private === true || row.is_public === false || row.is_online === true
      || (row.location?.['@type'] === 'VirtualLocation')
      || (row.eventAttendanceMode && !/(^|\/)OfflineEventAttendanceMode$/i.test(str(row.eventAttendanceMode)))
      || (row.eventStatus && !/(^|\/)EventScheduled$/i.test(str(row.eventStatus)))
      || (row.status && !/^(active|scheduled|confirmed|published)$/i.test(str(row.status)))) return null;

  const title = str(row.name) || str(row.title);
  const text = [title, row.description, row.game_type, row.stakes, row.frequency, row.eventSchedule?.repeatFrequency]
    .map(str).join(' ').normalize('NFKC').replace(/[\u200B-\u200F\uFEFF]/g,'').replace(/\s+/g,' ').trim();
  if (!text || text.length > 8192 || !homeGame.test(text) || excluded.test(text) || listingTextProblem(text)) return null;
  const gameText = omahaNotation(text);
  const game_type = variants.find(([, pattern]) => pattern.test(gameText))?.[0] || null;
  if (!game_type && !/\b(?:p[oó]ker|p[oô]quer|hold['’ ]?em|omaha)\b/i.test(text)) return null;
  const frequency = rates.find(([, pattern]) => pattern.test(text))?.[0] || null;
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
  const stakes = text.match(/(?:^|\s)([$£€]\d{1,5}(?:\.\d{1,2})?\s*\/\s*[$£€]?\d{1,5}(?:\.\d{1,2})?)(?![\d./])/u)?.[1]?.replace(/\s/g, '') || null;
  const starts_at = start == null ? null : new Date(start).toISOString();
  const identity = normalize(title || str(row.id) || str(row['@id']) || text);
  if (!identity) return null;
  const key = [normalize(country), normalize(state), normalize(city), identity, game_type, frequency ? null : starts_at];
  return {
    name: [city, game_type, 'Home Game'].filter(Boolean).join(' '),
    city, state, country, game_type, stakes, frequency, starts_at, source_url: source.url,
    fingerprint: createHash('sha256').update(JSON.stringify(key)).digest('hex'),
  };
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
          if (/(^|\/)(Event|SocialEvent|SportsEvent)$/i.test(str(row?.['@type']))) structured.push(row);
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
  for (const row of rows) {
    const game = candidate(row, source, now);
    if (!game) continue;
    const existing = unique.get(game.fingerprint);
    // An earlier advertised date wins over a later or undated repeat.
    if (!existing || (game.starts_at && (!existing.starts_at || game.starts_at < existing.starts_at))) {
      unique.set(game.fingerprint, game);
    }
  }
  return { games: [...unique.values()], rejected: rows.length - unique.size };
}

export async function collectHomeGames(source) {
  const checked = checkedSource(source);
  return parseHomeGameFeed(checked, await readSource(checked));
}
