/**
 * Reader favorites (Dan, approved 2026-12-23): the features readers actually
 * try lead the "New On Smarter.Poker" lists, instead of always the newest.
 *
 * Where the numbers come from. The magazine already sends two kinds of event
 * through the site's consent-aware analytics wrapper (PostHog):
 *
 *   magazine_feature_click  one per "Try It On Smarter.Poker" / "Open" click,
 *                           with feature_id (the release note's id, run
 *                           through sanitizeUtmTag) and medium
 *                           (magazineWebAttribution.mjs)
 *   magazine_page_view      one per issue page a reader stayed on; the New
 *                           On Smarter.Poker pages carry kind
 *                           'new_on_smarter_poker' (magazineReaderMetrics.mjs)
 *
 * and PostHog's own $pageview for the Live Edition (/hub/magazine/live).
 *
 *   clicks    magazine_feature_click from the Live Edition and the web
 *             edition of an issue (medium live_edition or issue_edition).
 *             The newsstand strip's clicks are NOT counted: the strip only
 *             ever shows the feature that already leads, so counting it
 *             would let the leader feed itself.
 *   views     Live Edition page views plus New On Smarter.Poker page views,
 *             counted per Central day. A feature's exposure is the views on
 *             the days since it shipped, inside the window, because a
 *             feature cannot be clicked before it exists.
 *
 * Both are counted as distinct reader sessions per day, so one reader
 * clicking the same button ten times is one click.
 *
 * How a feature is scored (pure, rankFeaturesByReaderInterest):
 *
 *   score = (clicks + PRIOR_VIEWS x baseRate) / (exposure + PRIOR_VIEWS)
 *
 * where baseRate is the candidates' own clicks over their own exposure. The prior
 * pulls a small sample toward the average, and a feature seen fewer than
 * MIN_FEATURE_EXPOSURE times is scored exactly at the average (it has not
 * earned a place yet). Ties, including every feature with too little data,
 * fall back to recency (newest shipped first), then to the caller's own
 * order. When the whole window has fewer than MIN_TOTAL_CLICKS clicks or
 * MIN_TOTAL_VIEWS views, or the stored numbers are older than
 * MAX_STATS_AGE_MS, nothing is reordered: today's order stands.
 *
 * The ranking only ever reorders the candidates it is given. A feature id
 * that appears in the analytics but is not among the candidates (an excluded
 * vault row, a draft, an unpublished or future note) is ignored, so the
 * ranking can never surface something the page would not already show.
 *
 * Cache. The PostHog query runs twice a day inside the magazine's daily
 * refresh (pages/api/news/magazine.js, action=daily_refresh), and the result
 * is kept in its own cron_health_log row, READER_FAVORITES_JOB
 * (metadata.reader_favorites). Page views read that one row; they never
 * query PostHog. A failed query keeps the previous numbers until they age out.
 */
import { sanitizeUtmTag } from '../newsletter/utmAttribution.mjs';
import { MAGAZINE_FEATURE_CLICK_EVENT, MAGAZINE_WEB_MEDIUMS } from './magazineWebAttribution.mjs';
import { MAGAZINE_PAGE_VIEW_EVENT } from './magazineReaderMetrics.mjs';
import { MAGAZINE_LIVE_VIEW_EVENT, MAGAZINE_READER_RETENTION_DAYS, centralDay } from './magazineReaderCounts.mjs';

export const READER_FAVORITES_WINDOW_DAYS = 30;
export const READER_FAVORITES_META_KEY = 'reader_favorites';
/** The cron_health_log row that holds the cached numbers (its own run record). */
export const READER_FAVORITES_JOB = 'magazine-reader-favorites';
/** Fewest clicks in the whole window before anything is reordered. */
export const MIN_TOTAL_CLICKS = 10;
/** Fewest views in the whole window before anything is reordered. */
export const MIN_TOTAL_VIEWS = 100;
/** Fewest views a feature needs before its own click rate counts. */
export const MIN_FEATURE_EXPOSURE = 50;
/** Pseudo views at the average rate added to every feature (smoothing). */
export const PRIOR_VIEWS = 50;
/** Stored numbers older than this are ignored (three days: six missed refreshes). */
export const MAX_STATS_AGE_MS = 72 * 3_600_000;
/** The Live Edition's path, whose $pageview counts as a view of its feature list. */
export const LIVE_EDITION_PATH = '/hub/magazine/live';
/** The kind the New On Smarter.Poker issue pages carry (magazineHouseSections.mjs). */
export const NEW_ON_PAGE_KIND = 'new_on_smarter_poker';
/** Click mediums that count: the two places that list every feature. */
export const COUNTED_CLICK_MEDIUMS = Object.freeze([MAGAZINE_WEB_MEDIUMS.liveEdition, MAGAZINE_WEB_MEDIUMS.issueEdition]);

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_STORED_FEATURES = 300;
const str = (v) => (v == null ? '' : String(v));

/** The key a release note's clicks are counted under (what the click event sends). */
export function readerFeatureKey(id) {
    return sanitizeUtmTag(str(id)) || '';
}

function count(n) {
    const v = Number(n);
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/**
 * The HogQL query: distinct sessions per (event, Central day, feature) over
 * [start, end). Only fixed event names and fixed property values are
 * interpolated; the window is validated ISO time.
 */
export function readerFavoritesQuery(start, end) {
    const from = new Date(start).toISOString();
    const to = new Date(end).toISOString();
    if (!(from < to) || Date.parse(to) - Date.parse(from) > 31 * 86_400_000) throw new Error('Invalid Window');
    const mediums = COUNTED_CLICK_MEDIUMS.map((m) => `'${m}'`).join(', ');
    return `SELECT event,
  toString(toDate(toTimeZone(timestamp, 'America/Chicago'))) AS day,
  if(event = '${MAGAZINE_FEATURE_CLICK_EVENT}', toString(properties.feature_id), '') AS feature_id,
  uniqExact(coalesce(toString(properties.$session_id), toString(distinct_id))) AS sessions
FROM events
WHERE timestamp >= toDateTime64('${from}', 3, 'UTC')
  AND timestamp < toDateTime64('${to}', 3, 'UTC')
  AND (
    (event = '${MAGAZINE_FEATURE_CLICK_EVENT}' AND properties.medium IN (${mediums}) AND toString(properties.feature_id) != '')
    OR (event = '${MAGAZINE_PAGE_VIEW_EVENT}' AND properties.kind = '${NEW_ON_PAGE_KIND}')
    OR (event = '$pageview' AND properties.$pathname = '${LIVE_EDITION_PATH}')
  )
GROUP BY event, day, feature_id
LIMIT 10000`;
}

/**
 * Turns the query's rows into the stored shape. Pure.
 * Rows are [event, day, feature_id, sessions].
 */
export function summarizeReaderRows(rows, { now = new Date(), windowDays = READER_FAVORITES_WINDOW_DAYS } = {}) {
    const viewsByDay = {};
    const clicksByFeature = {};
    let totalViews = 0;
    let totalClicks = 0;
    for (const row of Array.isArray(rows) ? rows : []) {
        if (!Array.isArray(row) || row.length < 4) continue;
        const [event, day, featureId, sessions] = row;
        const n = count(sessions);
        if (!n || !DAY_RE.test(str(day))) continue;
        if (event === MAGAZINE_FEATURE_CLICK_EVENT) {
            const key = readerFeatureKey(featureId);
            if (!key) continue;
            const entry = clicksByFeature[key] || { clicks: 0, firstDay: day, lastDay: day };
            entry.clicks += n;
            if (day < entry.firstDay) entry.firstDay = day;
            if (day > entry.lastDay) entry.lastDay = day;
            clicksByFeature[key] = entry;
            totalClicks += n;
        } else if (event === MAGAZINE_PAGE_VIEW_EVENT || event === MAGAZINE_LIVE_VIEW_EVENT || event === '$pageview') {
            viewsByDay[day] = (viewsByDay[day] || 0) + n;
            totalViews += n;
        }
    }
    // Keep the stored row small: the most-clicked features only.
    const kept = Object.entries(clicksByFeature)
        .sort((a, b) => b[1].clicks - a[1].clicks)
        .slice(0, MAX_STORED_FEATURES);
    return {
        computedAt: new Date(now).toISOString(),
        windowDays,
        totalViews,
        totalClicks,
        viewsByDay,
        clicksByFeature: Object.fromEntries(kept),
    };
}

/**
 * Reads the last `windowDays` from PostHog with the reporting key. Returns the
 * summarized stats, or null when the key is missing or the query fails (the
 * caller keeps what it had). Never throws, never sends anything about a reader.
 */
export async function fetchReaderFavoriteStats({ now = new Date(), env = process.env, fetchImpl = globalThis.fetch, windowDays = READER_FAVORITES_WINDOW_DAYS } = {}) {
    const key = str(env?.POSTHOG_REPORTING_API_KEY).trim();
    const project = str(env?.POSTHOG_REPORTING_PROJECT_ID).trim();
    if (!key || !/^\d+$/.test(project) || typeof fetchImpl !== 'function') return null;
    try {
        const end = new Date(now);
        const start = new Date(end.getTime() - windowDays * 86_400_000);
        const response = await fetchImpl(`https://us.posthog.com/api/projects/${project}/query/`, {
            method: 'POST',
            redirect: 'error',
            cache: 'no-store',
            signal: AbortSignal.timeout(15_000),
            headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                query: { kind: 'HogQLQuery', query: readerFavoritesQuery(start, end) },
                name: 'Smarter Magazine Reader Favorites',
                refresh: 'force_blocking',
            }),
        });
        if (!response || !response.ok) return null;
        const result = await response.json();
        if (result?.error || result?.query_status?.complete === false || !Array.isArray(result?.results)) return null;
        return summarizeReaderRows(result.results, { now: end, windowDays });
    } catch {
        return null;
    }
}

/**
 * Reads the last `windowDays` from the magazine's own counts
 * (public.magazine_reader_events, magazineReaderCounts.mjs) through
 * fn_magazine_reader_counts, which applies the same filters as the PostHog
 * query: counted click mediums only, New On Smarter.Poker page views and
 * Live Edition views. Also removes rows past MAGAZINE_READER_RETENTION_DAYS.
 * Returns the summarized stats, or null when the read fails. Never throws.
 */
export async function fetchFirstPartyReaderStats(sb, { now = new Date(), windowDays = READER_FAVORITES_WINDOW_DAYS } = {}) {
    if (!sb || typeof sb.rpc !== 'function') return null;
    try {
        const end = new Date(now);
        const dayAfter = new Date(end.getTime() + 86_400_000);
        const from = centralDay(new Date(end.getTime() - windowDays * 86_400_000));
        const to = centralDay(dayAfter);
        const { data, error } = await sb.rpc('fn_magazine_reader_counts', { p_from: from, p_to: to });
        if (error || !Array.isArray(data)) return null;
        try {
            const cutoff = centralDay(new Date(end.getTime() - MAGAZINE_READER_RETENTION_DAYS * 86_400_000));
            await sb.from('magazine_reader_events').delete().lt('day', cutoff);
        } catch {
            /* retention is housekeeping; the numbers are already read */
        }
        const rows = data.map((r) => [r?.event, r?.day, r?.feature_id, r?.sessions]);
        return summarizeReaderRows(rows, { now: end, windowDays });
    } catch {
        return null;
    }
}

/** True when stored stats are well formed and fresh enough to use. Pure. */
export function usableReaderStats(stats, now = new Date()) {
    if (!stats || typeof stats !== 'object') return false;
    const at = Date.parse(str(stats.computedAt));
    if (!Number.isFinite(at)) return false;
    const age = new Date(now).getTime() - at;
    if (age < -3_600_000 || age > MAX_STATS_AGE_MS) return false;
    if (!stats.viewsByDay || typeof stats.viewsByDay !== 'object') return false;
    if (!stats.clicksByFeature || typeof stats.clicksByFeature !== 'object') return false;
    return count(stats.totalClicks) >= MIN_TOTAL_CLICKS && count(stats.totalViews) >= MIN_TOTAL_VIEWS;
}

/** Views a feature could have been clicked in: the window's views on or after it shipped. */
export function featureExposure(stats, shippedOn) {
    const ship = str(shippedOn).slice(0, 10);
    let total = 0;
    for (const [day, n] of Object.entries(stats?.viewsByDay || {})) {
        if (!DAY_RE.test(ship) || day >= ship) total += count(n);
    }
    return total;
}

/**
 * The smoothed click rate per feature id for `candidates`, or null when the
 * stats are too thin or stale to use. Pure.
 */
export function readerInterestScores(candidates, stats, { now = new Date() } = {}) {
    if (!usableReaderStats(stats, now)) return null;
    const rows = [];
    let pooledClicks = 0;
    let pooledExposure = 0;
    for (const c of Array.isArray(candidates) ? candidates : []) {
        if (!c || !str(c.id)) continue;
        const exposure = featureExposure(stats, c.shippedOn);
        const clicks = count(stats.clicksByFeature[readerFeatureKey(c.id)]?.clicks);
        rows.push({ id: str(c.id), exposure, clicks });
        pooledClicks += clicks;
        pooledExposure += exposure;
    }
    if (pooledExposure <= 0) return null;
    // The average is the candidates' own pooled rate, so clicks on anything
    // that is not a candidate (a draft, an excluded or older feature) can
    // never move the order.
    const baseRate = pooledClicks / pooledExposure;
    const scores = new Map();
    for (const { id, exposure, clicks } of rows) {
        const ranked = exposure >= MIN_FEATURE_EXPOSURE;
        const score = ranked ? (clicks + PRIOR_VIEWS * baseRate) / (exposure + PRIOR_VIEWS) : baseRate;
        scores.set(id, { score, clicks, exposure, ranked });
    }
    return scores;
}

/**
 * Reorders `candidates` (release notes: { id, shippedOn, ... }) by reader
 * interest. Returns a new array holding exactly the same items; with no
 * usable stats it is today's order unchanged. Pure.
 */
export function rankFeaturesByReaderInterest(candidates, stats, { now = new Date() } = {}) {
    const list = (Array.isArray(candidates) ? candidates : []).slice();
    const scores = readerInterestScores(list, stats, { now });
    if (!scores) return list;
    const indexed = list.map((item, index) => ({ item, index, s: scores.get(str(item?.id))?.score }));
    const anyRanked = list.some((item) => scores.get(str(item?.id))?.ranked);
    if (!anyRanked) return list;
    indexed.sort((a, b) => {
        const sa = Number.isFinite(a.s) ? a.s : -1;
        const sb = Number.isFinite(b.s) ? b.s : -1;
        if (Math.abs(sb - sa) > 1e-12) return sb - sa;
        const ra = str(a.item?.shippedOn);
        const rb = str(b.item?.shippedOn);
        if (ra !== rb) return rb.localeCompare(ra);
        return a.index - b.index;
    });
    return indexed.map((x) => x.item);
}

/** The stored stats from the daily refresh's run row, or null. Never throws. */
export async function readStoredReaderStats(sb, { job = READER_FAVORITES_JOB } = {}) {
    try {
        const { data } = await sb.from('cron_health_log').select('metadata').eq('cron_name', job).maybeSingle();
        const stats = data?.metadata?.[READER_FAVORITES_META_KEY];
        return stats && typeof stats === 'object' ? stats : null;
    } catch {
        return null;
    }
}
