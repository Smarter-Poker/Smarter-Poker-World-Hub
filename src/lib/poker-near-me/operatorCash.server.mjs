// Only public, identified operator boards. Never accept a host or waitlist URL from a request.
// The operator's room address is checked independently of the geocoded directory pin.
import { load } from 'cheerio/slim';

const rooms = new Map([
  [2806, ['sharktank', 'sharktnk', 'Shark Tank Poker Club, Columbus OH', '1508 Bethel Rd., Columbus, OH 43220', '6144592678']],
  [2930, ['rustlersclub', 'rustlers', 'Rustlers Club, San Antonio TX', '6436 NW Loop 410, San Antonio, TX 78238', '2109571550']],
  [2807, ['thereserve', 'ReserveP', 'The Reserve, Toledo OH', '5115 Glendale Ave, Toledo, OH 43614', '4192798830']],
  [2186, ['thegardens', 'HGardens', 'The Gardens Casino, Hawaiian Gardens CA', '11871 E Carson St, Hawaiian Gardens, CA 90716', '5628605887']],
  [3415, ['crystalcasino', 'crystlla', 'Crystal Casino, Compton CA', '123 E Artesia Blvd, Compton, CA 90220', '3106614884']],
]);
export const operatorCashVenueIds = Object.freeze([...rooms.keys()]);
const MAX_BYTES = 512 * 1024;
const MAX_AGE_MS = 60_000;
const clean = node => node.text().replace(/\s+/g, ' ').trim();
const single = node => node.length === 1 ? clean(node) : '';
const normalizeId = id => typeof id === 'string' && /^\d{4}$/.test(id) ? Number(id) : id;

// Running rows and waitlist cards are independent summaries in the same response.
// An interest list, available seats, a jackpot or a tournament clock cannot supply a count.
export function parseOperatorCash(venueId, html) {
  const room = rooms.get(normalizeId(venueId));
  if (!room || typeof html !== 'string' || !html || Buffer.byteLength(html) > MAX_BYTES) return null;
  const [, slug, title, address, phone] = room;
  const $ = load(html);
  const tel = $('a[href^="tel:"]');
  if (single($('title')) !== title || single($('.ll-contact-row__text').first()) !== address ||
      tel.length !== 1 || tel.attr('href').replace(/\D/g, '') !== phone) return null;
  const heading = $('h3.ll-sub-heading').filter((_, el) => clean($(el)) === 'Cash games running');
  const cards = $('a.ll-game-card');
  if (heading.length !== 1 || !cards.length || cards.length > 100) return null;
  const running = new Map();
  const ids = new Set();
  for (const el of cards.toArray()) {
    const card = $(el);
    const href = card.attr('href');
    if (!href?.startsWith('/LiveLinq/Waitlist/' + slug + '?waitlistId=') ||
        !/\?waitlistId=[1-9]\d{0,9}$/.test(href) || ids.has(href)) return null;
    ids.add(href);
    const badge = card.find('.ll-game-card__badge');
    if (!badge.length && !/tables? going/i.test(clean(card))) continue;
    if (single(badge) !== 'Running now') return null;
    running.set(href, card);
  }
  const board = heading.next();
  if (board.is('p.ll-today-empty')) {
    return !running.size && clean(board) === 'No cash game is running right now. See all cash games' ? [] : null;
  }
  if (!board.is('div.ll-today-list') || !running.size) return null;
  const games = [];
  for (const el of board.children().toArray()) {
    const row = $(el);
    if (row.is('a.ll-today-row--more[data-tab-link="games"]')) continue;
    const href = row.attr('href');
    const card = running.get(href);
    if (!row.is('a.ll-today-row') || !card) return null;
    running.delete(href);
    const game = single(row.find('.ll-today-row__name'));
    // Other CardOpz games include house-banked Ultimate Texas Hold'em and baccarat.
    if (!/^\d{1,5}\/\d{1,5}(?:\/\d{1,5})? (?:NLH|NLHE|PLO|PLO5|PLO6|LB)$/.test(game) ||
        game !== single(card.find('.ll-game-card__name')) || games.some(g => g.game === game)) return null;
    const meta = single(row.find('.ll-today-row__meta'));
    const counts = /^(?:(\d{1,3}|Nobody) waiting · )?([1-9]\d?) tables?$/.exec(meta);
    if (!counts) return null;
    const facts = card.find('.ll-game-card__fact').toArray().map(f => clean($(f)));
    const tables = facts.filter(f => /tables? going/i.test(f));
    const waiting = facts.filter(f => /waiting/i.test(f));
    if (tables.length !== 1 || tables[0] !== counts[2] + (counts[2] === '1' ? ' table going' : ' tables going')) return null;
    let players = null;
    if (counts[1] === 'Nobody') {
      if (waiting.length !== 1 || waiting[0] !== 'Nobody waiting yet') return null;
      players = 0;
    } else if (counts[1] !== undefined) {
      if (waiting.length !== 1 || waiting[0] !== counts[1] + (counts[1] === '1' ? ' person waiting' : ' people waiting')) return null;
      players = Number(counts[1]);
    }
    games.push(Object.freeze({ game, tables_running: Number(counts[2]), players_waiting: players }));
  }
  return running.size || !games.length ? null : games;
}

async function observe(venueId, request, now) {
  const sourceUrl = 'https://' + rooms.get(venueId)[0] + '.cardopz.com/';
  const response = await request(sourceUrl, {
    signal: AbortSignal.timeout(2500), redirect: 'error', cache: 'no-store', credentials: 'omit',
  });
  if (!response.body) return null;
  const reader = response.body.getReader();
  try {
    const date = Date.parse(response.headers.get('date'));
    const age = Number(response.headers.get('age') || '0');
    if (response.status !== 200 || response.redirected || (response.url && response.url !== sourceUrl) ||
        !/^text\/html(?:;|$)/i.test(response.headers.get('content-type') || '') ||
        !Number.isFinite(date) || date > now() || now() - date > MAX_AGE_MS ||
        !Number.isSafeInteger(age) || age < 0 || age * 1000 > MAX_AGE_MS ||
        Number(response.headers.get('content-length')) > MAX_BYTES) return null;
    const chunks = [];
    let length = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BYTES) return null;
      chunks.push(value);
    }
    const games = parseOperatorCash(venueId, Buffer.concat(chunks).toString('utf8'));
    if (!games || now() - date > MAX_AGE_MS) return null;
    return Object.freeze({ venueId, sourceUrl, observedAt: new Date(date).toISOString(), games: Object.freeze(games) });
  } finally {
    await reader.cancel().catch(() => {});
  }
}

// One in-flight request per known room per instance. On failure, never serve the previous count.
export function createOperatorCashReader(request = globalThis.fetch, now = Date.now) {
  const cache = new Map();
  return async function read(venue) {
    const id = normalizeId(venue);
    if (!rooms.has(id)) return null;
    const prior = cache.get(id);
    if (prior && (prior.pending || prior.expires > now())) return prior.pending || prior.value;
    const pending = observe(id, request, now).catch(() => null);
    cache.set(id, { pending });
    const value = await pending;
    const expires = value ? Math.min(now() + 30_000, Date.parse(value.observedAt) + MAX_AGE_MS) : now() + 10_000;
    cache.set(id, { value, expires });
    return value;
  };
}
export const readOperatorCash = createOperatorCashReader();
