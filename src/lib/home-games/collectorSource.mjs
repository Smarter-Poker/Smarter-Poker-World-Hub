// Server only. The caller supplies a permission-checked source registry row.
// Never fetch an event's link, embed, redirect, image or user-submitted URL.
import dns from 'node:dns';
import https from 'node:https';
import { isIPv4 } from 'node:net';
import { generalArea } from './safety.mjs';
import { locationProblem } from './memberPrivacy.mjs';

const MAX_BYTES = 512 * 1024;
const media = {
  json: ['application/json', 'application/ld+json'],
  // An iCalendar feed is registered as text and recognized by its first line.
  text: ['text/plain', 'text/calendar'],
  html: ['text/html'],
};

export function checkedSourceUrl(url) {
  if (typeof url !== 'string' || url.length > 2048 || !url.startsWith('https://')
      // The one permitted query is the export switch WordPress calendars use.
      // It is a constant, so no token, filter or address can travel in it.
      || /[\s\\?#@]/.test(url.replace(/\?ical=1$/, '')) || locationProblem(url)) throw Error('Invalid Source URL');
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

export async function readSource(source) {
  const { url, format } = checkedSource(source);
  return readPublicSource(url, format, 'Smarter.Poker Home Games (+https://smarter.poker/)');
}

// Contact discovery uses the same socket-bound public resolver, body limits
// and redirect rejection. Only a missing robots file can mean no directives.
export const BUSINESS_BOT = 'SmarterPokerBot';
export async function readBusinessPage(input) {
  const url = checkedSourceUrl(input);
  const robots = new URL(url).pathname === '/robots.txt';
  return readPublicSource(url, robots ? 'text' : 'html', BUSINESS_BOT + ' (+https://smarter.poker/)', robots);
}

async function readPublicSource(url, format, agent, robots = false) {
  const response = await new Promise((resolve, reject) => {
    https.get(url, {
      agent: false, family: 4, lookup, signal: AbortSignal.timeout(6000),
      headers: { Accept: media[format].join(', '), 'Accept-Encoding': 'identity',
        'User-Agent': agent },
    }, resolve).once('error', () => reject(Error('Source Request Failed')));
  });
  try {
    if (robots && response.statusCode === 404) return '';
    if (!robots && agent.startsWith(BUSINESS_BOT) &&
        /\b(?:none|noindex|nofollow|nosnippet)\b/i.test(response.headers['x-robots-tag'] || '')) {
      throw Error('Website Disallows Collection');
    }
    const type = response.headers['content-type']?.split(';')[0].trim().toLowerCase();
    if (response.statusCode !== 200 || !media[format].includes(type)
        || (response.headers['content-encoding'] || 'identity') !== 'identity') {
      throw Error('Unexpected Source Response');
    }
    let size = 0;
    const chunks = [];
    if (Number(response.headers['content-length']) > MAX_BYTES) throw Error('Source Too Large');
    for await (const chunk of response) {
      size += chunk.length;
      if (size > MAX_BYTES) throw Error('Source Too Large');
      chunks.push(chunk);
    }
    if (!size || !response.complete) throw Error('Incomplete Source');
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
  } finally {
    response.destroy();
  }
}
