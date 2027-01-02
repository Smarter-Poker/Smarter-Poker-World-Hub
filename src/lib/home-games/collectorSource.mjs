// Server only. The caller supplies a permission-checked source registry row.
// Never fetch an event's link, embed, redirect, image or user-submitted URL.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isIPv4 } from 'node:net';
import { generalArea } from './safety.mjs';
import { locationProblem } from './memberPrivacy.mjs';
import { collectionRules } from './robotsRules.mjs';

const MAX_BYTES = 512 * 1024;
// A page made with a website builder is often over 512 KB before compression.
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const media = {
  json: ['application/json', 'application/ld+json'],
  // An iCalendar feed is registered as text and recognized by its first line.
  text: ['text/plain', 'text/calendar'],
  html: ['text/html'],
};

// World Tavern Poker's finder names one area in its address ("?findagame=1083").
export const PAGE_QUERY = /\?(?:ical=1|findagame=\d{1,6}|(?:[a-z]{1,10})?id=[a-z0-9]{1,8})$/i;
export function checkedSourceUrl(url) {
  if (typeof url !== 'string' || url.length > 2048 || !url.startsWith('https://')
      // Two queries are permitted: the export switch WordPress calendars use, and one
      // short page number ("?venueId=875"). Neither can carry a token, filter or address.
      || /[\s\\?#@]/.test(url.replace(PAGE_QUERY, '')) || locationProblem(url)) throw Error('Invalid Source URL');
  const parsed = new URL(url);
  if (parsed.port || isIPv4(parsed.hostname) || !/^(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/.test(parsed.hostname)
      || /\.(?:local|internal|localhost|home|lan|arpa|onion)$/.test(parsed.hostname)) throw Error('Invalid Source Host');
  return parsed.href;
}

export function checkedSource(source) {
  const { city, state, country = 'US', format } = source;
  const url = checkedSourceUrl(source.url);
  if (![city, state, country].every(v => typeof v === 'string' && generalArea(v) && generalArea(v) === v)
      || !Object.hasOwn(media, format)) throw Error('Invalid Collection Source');
  return { ...source, url, city, state, country };
}

// Validate in the socket's own resolver, with IPv4 only, so that no later
// independent resolution or pooled connection can change the destination.
function publicAddress(address) {
  if (!isIPv4(address)) return false;
  const [a,b,c] = address.split('.').map(Number);
  return a > 0 && a !== 10 && a !== 127 && a < 224
    && !(a === 100 && b >= 64 && b <= 127)
    && !(a === 169 && b === 254)
    && !(a === 172 && b >= 16 && b <= 31)
    && !(a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99)))
    && !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100)))
    && !(a === 203 && b === 0 && c === 113);
}

function lookup(host, options, callback) {
  dns.lookup(host, { family: 4, all: true }, (err, records) => {
    if (err || !records?.length || !records.every(row => publicAddress(row.address))) {
      callback(Error('Unreachable Public Source'));
      return;
    }
    callback(null, records[0].address, 4);
  });
}

const GAME_AGENT = 'Smarter.Poker Home Games (+https://smarter.poker/)';
const GAME_AGENT_NAMES = ['smarter.poker', 'smarterpokerbot'];
const LONGEST_WAIT = 20000;
// The one refusal that pauses a source. Every other refusal is about one run.
export const DISALLOWED = 'Website Disallows Collection';

// Permission is read again on every run, never remembered from registration.
// `run` holds one answer per website for one run, and spaces out its requests.
async function robotsAllow(url, run, robots = true) {
  const { origin, pathname, search } = new URL(url);
  if (!run.has(origin)) {
    run.set(origin, readPublicSource(origin + '/robots.txt', 'text', GAME_AGENT, robots)
      .then(body => { const rules = collectionRules(body, GAME_AGENT_NAMES); return { ...rules, next: Date.now() + rules.delay * 1000 }; }));
  }
  let site;
  // A file that cannot be read is not a refusal. This run is skipped.
  try { site = await run.get(origin); } catch { throw Error('Website Rules Unavailable'); }
  if (!site.allows(pathname + search)) throw Error(DISALLOWED);
  const wait = site.next - Date.now();
  if (wait > LONGEST_WAIT) throw Error('Website Asks For Slower Visits');
  site.next = Math.max(site.next, Date.now()) + site.delay * 1000;
  if (wait > 0) await new Promise(done => setTimeout(done, wait));
}

export async function readSource(source, run = new Map()) {
  const { url, format } = checkedSource(source);
  await robotsAllow(url, run);
  return readPublicSource(url, format, GAME_AGENT);
}

/**
 * A league's own published week, at an address written in our code and never one anybody typed.
 * Two leagues have no secure website. Theirs is read as it is, and may only keep a night we
 * already list: anybody on the way could have changed the page, so nothing on it is copied
 * and it gets no larger limit.
 */
export async function readLeagueFeed(url, format, run = new Map()) {
  await robotsAllow(url, run, 'league');
  return readPublicSource(url, format, GAME_AGENT, false, url.startsWith('http:') ? MAX_BYTES : MAX_PAGE_BYTES);
}

// Contact discovery uses the same socket-bound public resolver and body limits.
// Only a missing robots file can mean no directives. One redirect is followed,
// between a website's own www and bare address, with the path unchanged. Any
// other destination is refused, as every redirect is for the game collector.
export const BUSINESS_BOT = 'SmarterPokerBot';
export async function readBusinessPage(input) {
  const url = checkedSourceUrl(input);
  const robots = new URL(url).pathname === '/robots.txt';
  const read = address => readPublicSource(address, robots ? 'text' : 'html', BUSINESS_BOT + ' (+https://smarter.poker/)', robots);
  try {
    return { text: await read(url), host: new URL(url).hostname };
  } catch (error) {
    const twin = new URL(url);
    twin.hostname = twin.hostname.startsWith('www.') ? twin.hostname.slice(4) : 'www.' + twin.hostname;
    if (error?.movedTo !== twin.href) throw error;
    return { text: await read(checkedSourceUrl(twin.href)), host: twin.hostname };
  }
}

async function readPublicSource(url, format, agent, robots = false, limit = agent.startsWith(BUSINESS_BOT) && !robots ? MAX_PAGE_BYTES : MAX_BYTES) {
  const response = await new Promise((resolve, reject) => {
    (url.startsWith('http:') ? http : https).get(url, {
      agent: false, family: 4, lookup, signal: AbortSignal.timeout(6000),
      headers: { Accept: media[format].join(', '), 'Accept-Encoding': 'identity',
        'User-Agent': agent },
    }, resolve).once('error', () => reject(Error('Source Request Failed')));
  });
  try {
    if (robots && response.statusCode === 404) return '';
    if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
      const to = String(response.headers.location || '');
      throw Object.assign(Error('Website Address Moved'), { movedTo: URL.canParse(to, url) ? new URL(to, url).href : null });
    }
    if ([401, 403, 429].includes(response.statusCode)) throw Error('Website Refused The Visit');
    if (!robots && agent.startsWith(BUSINESS_BOT) &&
        /\b(?:none|noindex|nofollow|nosnippet)\b/i.test(response.headers['x-robots-tag'] || '')) {
      throw Error(DISALLOWED);
    }
    const type = response.headers['content-type']?.split(';')[0].trim().toLowerCase();
    // World Tavern Poker answers every unknown address with its home page. For a league named in our
    // code that is no rules file, unless the page is one that stops a visitor to check it. For any
    // other website it stays an answer nobody can read.
    const home = robots === 'league' && type === 'text/html';
    if (response.statusCode !== 200 || !(home || media[format].includes(type))
        || (response.headers['content-encoding'] || 'identity') !== 'identity') {
      // A page that is gone says something. A page that will not answer a robot says nothing.
      throw Object.assign(Error('Unexpected Source Response'), { gone: [404, 410].includes(response.statusCode) });
    }
    let size = 0;
    const chunks = [];
    if (Number(response.headers['content-length']) > limit) throw Error('Source Too Large');
    for await (const chunk of response) {
      size += chunk.length;
      if (size > limit) throw Error('Source Too Large');
      chunks.push(chunk);
    }
    // An empty robots file is a complete answer: it sets no rule.
    if ((!size && !robots) || !response.complete) throw Error('Incomplete Source');
    const body = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
    if (!home) return body;
    if (/verify(?:ing)? (?:that )?you|checking your (?:browser|connection)|cf-challenge|access denied/i.test(body)) throw Error('Website Refused The Visit');
    return '';
  } finally {
    response.destroy();
  }
}
