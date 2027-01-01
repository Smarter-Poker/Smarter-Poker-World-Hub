import { stateCode } from './adFacts.mjs';
import { metros } from './metroSearch.mjs';

// Staff-only planning data. Demand is totals per metro area: no account, note
// or query text is returned, and a group smaller than three people is not counted
// out loud.
const PAGE = 1000;
const MAX_PAGES = 20;
const PEOPLE_FLOOR = 3;
const OVERDUE_HOURS = 36;
const plain = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const byPlace = new Map(metros.map(metro => [plain(metro.city) + '|' + metro.state, metro.id]));
const metroOf = row => byPlace.get(plain(row.city) + '|' + stateCode(row.state));

// PostgREST answers at most 1000 rows, so read on. A number that could be
// short is never shown as a total.
async function every(build) {
  const rows = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await build().range(page * PAGE, page * PAGE + PAGE - 1);
    if (error || !Array.isArray(data)) throw error || Error('Coverage Unavailable');
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
  throw Error('Coverage Too Large');
}

/** All-time search history per metro, never only this calendar month. */
export async function searchHistory(db) {
  const rows = await every(() => db.from('pnm_game_search_runs').select('metro,started_at,result_count,failed')
    .order('started_at', { ascending: false }).order('id'));
  const history = {};
  for (const row of rows) {
    const entry = history[row.metro] ??= { lastSearch: null, lastResults: null, lastAttempt: row.started_at, searches: 0, failures: 0 };
    entry.searches++;
    if (row.failed) entry.failures++;
    if (row.result_count != null && !entry.lastSearch) {
      entry.lastSearch = row.started_at;
      entry.lastResults = row.result_count;
    }
  }
  return history;
}

async function activeListings(db) {
  const rows = await every(() => db.from('pnm_game_imports').select('id,city,state,pnm_game_sources!inner(enabled)')
    .eq('status', 'published').eq('pnm_game_sources.enabled', true).gt('expires_at', new Date().toISOString()).order('id'));
  return tally(rows, () => 1);
}

function tally(rows, weight) {
  const totals = {};
  for (const row of rows) {
    const id = metroOf(row);
    if (id) totals[id] = (totals[id] || 0) + weight(row);
  }
  return totals;
}

async function emptySearches(db) {
  const rows = await every(() => db.from('pnm_search_gaps').select('id,surface,filters,city,state,search_count').order('id'));
  // Tournament and series searches are not demand for a home game.
  return tally(rows.filter(row => row.surface === 'global-search' && !/series|tour/i.test(row.filters?.type || '')),
    row => Number(row.search_count) || 0);
}

// One player can post several requests. Count players, so the floor below is a
// floor on people. The account ids go no further than this function.
async function openRequests(db) {
  const rows = await every(() => db.from('commander_home_local_requests').select('id,user_id,city,state')
    .eq('status', 'open').order('id'));
  const players = new Set();
  return tally(rows.filter(row => {
    const key = metroOf(row) + '|' + row.user_id;
    return !players.has(key) && players.add(key);
  }), () => 1);
}

const people = count => (!count ? '0' : count < PEOPLE_FLOOR ? 'Fewer Than ' + PEOPLE_FLOOR : String(count));

/** One row per metro. A part that could not be read is null, never zero. */
export async function discoveryCoverage(db) {
  const [history, active, gaps, requests] = (await Promise.allSettled([
    searchHistory(db), activeListings(db), emptySearches(db), openRequests(db),
  ])).map(result => (result.status === 'fulfilled' ? result.value : null));
  if (!history && !active && !gaps && !requests) throw Error('Coverage Unavailable');
  const rows = metros.map(({ id, city, state }) => ({
    id, city, state,
    search: history && (history[id] || null),
    searchKnown: Boolean(history),
    active: active && (active[id] || 0),
    emptySearches: gaps && (gaps[id] || 0),
    requests: requests && people(requests[id]),
  }));
  // Most wanted and least covered first.
  return rows.sort((a, b) => (b.emptySearches || 0) - (a.emptySearches || 0) || (a.active || 0) - (b.active || 0)
    || a.city.localeCompare(b.city));
}

/** What staff should know about one feed. Worst first in the list. */
export function sourceHealth(source, now = Date.now()) {
  if (!source.enabled) return source.failed ? { rank: 2, label: 'Paused By Website Rules' } : { rank: 4, label: 'Paused' };
  if (source.url?.startsWith('https://smarter.poker/host-sent/')) return { rank: 3, label: 'Sent By The Host' };
  if (source.read_by === 'person') return source.failed ? { rank: 1, label: 'Not Confirmed At The Last Check' } : { rank: 3, label: 'Read By A Person' };
  if (source.failed) return { rank: 0, label: 'Failed' };
  const seen = Date.parse(source.last_run || source.created_at);
  if (!(now - seen <= OVERDUE_HOURS * 3600000)) return { rank: 1, label: 'Overdue' };
  if (!source.last_run) return { rank: 2, label: 'Never Run' };
  return source.accepted ? { rank: 3, label: 'Healthy' } : { rank: 2, label: 'Nothing Accepted' };
}
