// Saved search alerts (2026-12-22): "notify me whenever a matching home game
// has an opening".
//
// A saved search used to live on one device, so nothing on the server knew it
// existed and nothing could ever tell the player about a new match. Searches
// now live on the account (public.hg_saved_searches) and this sweep checks the
// ones whose owner opted in.
//
// It rides the existing minute push dispatcher (pages/api/cron/push-dispatch.js)
// exactly as the Home Games email fallback does: no schedule of its own, bounded
// work, a hard time budget, and it NEVER throws, so a saved search failure can
// not block or delay an unrelated push.
//
// What matches is not decided here:
//   - what is publicly listed: discoverHomeGames, the same in-process code the
//     public discovery route answers with (never an HTTP call to ourselves);
//   - which listed games a saved value matches, and their fingerprints:
//     savedSearchMatch.mjs, the same module the directory page uses;
//   - who may be told what, the 12 hour limit, the preference, the daily cap,
//     the link and the words: the database (hg_finish_saved_search_alert and
//     the alert gate). This file sends group ids and fingerprints only.
import { featureOn } from './featureSwitches.mjs';
import { discoverHomeGames } from './discoverServer.mjs';
import { withoutBlockedHosts } from './playerBlocks.server.mjs';
import { alertBlocker, discoveryParams, savedSearchMatches, freshOpenMatches, matchFingerprint, DISCOVERY_PAGE_SIZE } from './savedSearchMatch.mjs';

/** At most this many due searches are claimed by one dispatcher run. */
export const SWEEP_CLAIM_LIMIT = 20;
/** The sweep stops starting new checks after this long, whatever is left. */
export const SWEEP_BUDGET_MS = 3000;
/** No check starts with less time than this left: a check cut short is only repeated work. */
export const SWEEP_MIN_CHECK_MS = 1000;
/** Discovery pages read for one search. Beyond it the answer is partial, and still true. */
export const SWEEP_MAX_PAGES = 10;
/**
 * New matches sent to the database for one search: the most
 * hg_finish_saved_search_alert accepts. When some are left out it is told so
 * (p_more), and the silent first check goes on until every listed game is marked.
 */
export const SWEEP_MAX_FRESH = 100;

function within(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Saved Search Check Timed Out')), Math.max(1, ms)); });
  // The check keeps running if it loses the race; its late result is refused
  // by the claim token and its late failure must not become an unhandled rejection.
  promise.catch(() => {});
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Every listed group discovery returns for one request, page by page. Throws on any refusal. */
export async function readListedGroups(db, params, discover = discoverHomeGames) {
  const groups = [];
  let offset = 0;
  for (let page = 0; page < SWEEP_MAX_PAGES; page += 1) {
    const result = await discover(db, { ...params, limit: String(DISCOVERY_PAGE_SIZE), offset: String(offset) });
    if (result?.status !== 200 || result.body?.success !== true || !Array.isArray(result.body.groups)) {
      throw new Error('Home Games Discovery Unavailable');
    }
    groups.push(...result.body.groups);
    const next = result.body.pagination?.next_offset;
    if (result.body.pagination?.has_more !== true) return { groups, complete: true };
    if (!Number.isSafeInteger(next) || next <= offset) throw new Error('Home Games Discovery Paging Is Invalid');
    offset = next;
  }
  return { groups, complete: false };
}

async function checkOne(db, claim, discover, now) {
  const value = claim.search_value;
  const location = claim.point_lat != null && claim.point_lng != null
    ? { lat: Number(claim.point_lat), lng: Number(claim.point_lng) } : null;
  let fresh = [];
  let more = false;
  // A search that cannot be checked from here (it should not have alerts on)
  // releases its claim with nothing to announce.
  if (!alertBlocker(value, location)) {
    const listed = await readListedGroups(db, discoveryParams(value, location), discover);
    // Nobody is told about a game whose host is on either side of a block with
    // them. An unreadable block list fails this check, and it is due again later.
    const groups = await withoutBlockedHosts(db, claim.owner_id, listed.groups);
    const rows = savedSearchMatches(value, groups, { location, now });
    const found = freshOpenMatches(rows, claim.seen_marks);
    more = found.length > SWEEP_MAX_FRESH;
    fresh = found.slice(0, SWEEP_MAX_FRESH)
      .map(row => ({ group: row.id, fp: matchFingerprint(row) }));
  }
  const { data, error } = await db.rpc('hg_finish_saved_search_alert', {
    p_id: claim.search_id, p_claim: claim.claim_id, p_fresh: fresh, p_more: more,
  });
  if (error || !data || typeof data !== 'object') throw new Error('Saved Search Result Was Not Recorded');
  return data;
}

/**
 * One bounded pass. Resolves to counts, never rejects.
 *   paused  - the staff switch is off: nothing was claimed, nothing sent
 *   claimed - searches this run held; checked - checks recorded
 *   alerted - alerts the database created
 *   failed  - checks that did not finish (their fingerprints are untouched and
 *             the search is due again in 30 minutes)
 *
 * Searches are claimed ONE AT A TIME, while there is time to check one. Claiming
 * stamps a search as checked, so claiming twenty and running out of time after
 * eight made the other twelve wait 30 minutes and then lose the same race again:
 * they were never checked. A search the budget does not reach is now simply not
 * claimed, keeps its older stamp, and is first in line a minute later.
 */
export async function sweepSavedSearchAlerts(db, { discover = discoverHomeGames, clock = Date.now, budgetMs = SWEEP_BUDGET_MS, limit = SWEEP_CLAIM_LIMIT } = {}) {
  const stats = { paused: false, claimed: 0, checked: 0, alerted: 0, failed: 0 };
  try {
    const deadline = clock() + budgetMs;
    if (!(await featureOn(db, 'saved_search_alerts'))) { stats.paused = true; return stats; }
    // The longest check of this run is the best guess at the next one's length.
    let needed = Math.min(SWEEP_MIN_CHECK_MS, budgetMs / 3);
    while (stats.claimed < limit) {
      const started = clock();
      const left = deadline - started;
      if (left < needed) break;
      const { data, error } = await db.rpc('hg_claim_saved_search_alerts', { p_limit: 1 });
      if (error || !Array.isArray(data)) { stats.failed += 1; break; }
      const claim = data[0];
      if (!claim?.search_id || !claim.claim_id) break;
      stats.claimed += 1;
      try {
        const result = await within(checkOne(db, claim, discover, started), deadline - clock());
        stats.checked += 1;
        if (result.alerted === true) stats.alerted += 1;
      } catch {
        stats.failed += 1;
      }
      needed = Math.max(needed, clock() - started);
    }
  } catch {
    stats.failed += 1;
  }
  return stats;
}
