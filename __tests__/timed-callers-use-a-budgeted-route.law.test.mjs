// TIMED-CALLERS-USE-A-BUDGETED-ROUTE-1
//
// One check for every route. The root cause of the 2026-12-20 "Too many
// requests" sweep (docs/rate-limits/ROOT-CAUSE-AND-HARDENING-LEDGER.md): a
// page calls a route on a timer, per keystroke or once per item, while the
// route uses a generic cap (LIMITS.write 30, LIMITS.read 120, ...) that
// nobody compared with the page's pace.
//
// This reads the page code (src/**, pages/** outside pages/api) with
// scripts/ci/timed-callers-scan.mjs, finds every /api/ call made from a
// setInterval, a timeout that runs itself again, a debounce, a polling hook
// or a loop over a collection, finds the route file, and fails when that
// route's limiter argument is a generic LIMITS.* or a bare literal rather
// than a named budget imported from a budget module.
//
// A call that is clearly under its cap is settled in ALLOWED below, per
// route: the cap, the worst case a minute from every reported caller, and
// how that number was arrived at. An entry is a decision, not a hole: the
// test fails when `worst` is over `cap`, and when an entry no longer matches
// anything (a fixed route must leave the list).
//
// What the reader cannot see is BLIND_SPOTS in the scanner; it is printed
// with every failure.

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    BLIND_SPOTS, classifyRouteSource, formatViolation, resolveRoute, scanClientSource, scanRepository,
} from '../scripts/ci/timed-callers-scan.mjs';
import {
    PACED_ROUTE_BUDGETS, PACE_WINDOW_MS, paceDelay, pacedCeiling, pacedTimeout, resetPaceForTests,
} from '../src/lib/requestPace/pacedRouteBudget.mjs';
import { rateLimit } from '../src/lib/apiRateLimit.js';
import {
    MAX_OPEN_TABLES, TABLE_ENDPOINT_LIMITS, TABLE_REQUEST_WINDOW_MS, TOURNAMENT_DIRECT_CALLS_PER_WINDOW, TOURNAMENT_STATE_POLL_MS,
} from '../src/lib/poker-engine/tableRequestBudget.mjs';
// 2026-12-21: ceilings use the shared closed-window count (window / gap + 1), not Math.ceil.
import { mostCallsInWindow } from '../src/lib/requestPace/windowCeiling.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const READ = 120; // LIMITS.read
const WRITE = 30; // LIMITS.write

// route file -> { cap, worst, how }. `worst` is calls a minute to that route
// from the reported callers together, on one page. `dataBound: true` marks a
// loop whose length comes from the person's own data, not from the code: the
// number is the largest the code can explain, and the entry says what would
// have to be true to pass the cap.
const ALLOWED = {
    // ── timers ──
    'pages/api/admin/scraper-health.js': { cap: READ, worst: 1, how: 'operator panel, one read every 60 s' },
    'pages/api/club-arena/bbj.js': { cap: READ, worst: 4, how: 'jackpot display and ticker, one read every 30 s each' },
    'pages/api/commander/tournaments/[[...path]].js': { cap: READ, worst: 10, how: 'clock page reads the tournament and its clock every 15 s (8), my-status every 30 s (2)' },
    'pages/api/live/heartbeat.js': { cap: READ, worst: 2, how: 'one heartbeat every 30 s while live' },
    'pages/api/live/room-camera.js': { cap: WRITE, worst: 8, how: 'one status call every 8 s before the camera is active, every 15 s after' },
    'pages/api/poker/engine/tables.js': { cap: 60, worst: 8, how: 'lobby list every 8 s' },
    'pages/api/poker/leaderboards.js': { cap: READ, worst: 1, how: 'refresh every 60 s' },
    'pages/api/vip/check-status.js': { cap: READ, worst: 5, how: 'AvatarContext asks once per session start; only when the server does not answer does it ask again after 2, 5, 10, 20 and then every 30 s (calls at 0, 2, 7, 17, 37 s in the worst first minute, 2 a minute after), and it stops at the first answer' },
    'pages/api/hub/places.js': { cap: 600, worst: 2, how: 'names and live counts for pinned places once a minute while the Hub is on screen (FRESH_MS), and once more when a pin is changed' },
    'pages/api/hub/my-games.js': { cap: 600, worst: 2, how: 'Hub games strip once a minute while the Hub is on screen (FRESH_MS), and once on return after a minute away' },
    'pages/api/poker/live-tables.js': { cap: READ, worst: 9, how: 'live feed every 2 min, lobby map every 15 min, one read per compared room (4 at most), one per submitted search' },
    'pages/api/poker/platform-counts.js': { cap: READ, worst: 61, how: 'live count re-read at most once a second after a live update (60), lobby every 5 min (1)' },
    'pages/api/poker/scraper-health.js': { cap: READ, worst: 2, how: 'dashboard every 30 s' },
    'pages/api/poker/scraper-metrics.js': { cap: READ, worst: 2, how: 'dashboard every 30 s' },
    'pages/api/poker/series.js': { cap: READ, worst: 2, how: 'series page every 5 min (1); a shared road trip reads all of its series in one ?ids= batch request (1)' },
    'pages/api/poker/tours.js': { cap: READ, worst: 1, how: 'refresh every 5 min' },
    'pages/api/sms/otp-status.js': { cap: READ, worst: 15, how: 'one status read every 4 s while a code is pending' },
    'pages/api/social/live-clubs.js': { cap: READ, worst: 53, how: 'feed strip every 25 s (3); club directory re-reads at most once every 1.2 s after a live update (50)' },
    'pages/api/social/my-active-waitlist.js': { cap: READ, worst: 2, how: 'pill every 30 s' },
    'pages/api/social/pages/index.js': { cap: WRITE, worst: 1, how: 'identity refresh every 5 min; it is a GET, which this route does not limit, but the method is passed in a variable the reader cannot follow' },
    'pages/api/store/order-ledger.js': { cap: READ, worst: 1, how: 'orders page every 60 s' },
    'pages/api/store/vip-week-offer.js': { cap: READ, worst: 2, how: 'the 4 s timer only looks for a quiet page: one request when it finds one, then none for an hour (ASK_AGAIN_MS), so 1 from an open Hub page and 1 from an open Club Arena lobby' },
    'pages/api/training/streak.js': { cap: READ, worst: 2, how: 'refresh every 30 s' },
    'pages/api/training/study-groups/[groupId].js': { cap: READ, worst: 12, how: 'room every 5 s' },
    'pages/api/training/study-groups/[groupId]/messages.js': { cap: READ, worst: 12, how: 'messages every 5 s' },
    'pages/api/training/tournaments.js': { cap: READ, worst: 4, how: 'refresh every 15 s' },
    'pages/api/trivia/challenges.js': { cap: READ, worst: 8, how: 'open challenges every 10 s with jitter' },
    'pages/api/trivia/club-nights.js': { cap: READ, worst: 18, how: 'two reads every 12 s with jitter (12), plus results for 6 settled nights at most, once' },
    'pages/api/trivia/nightly/[action].js': { cap: READ, worst: 14, how: 'broadcast embed reads schedule, summary and bracket every 15 s with jitter (5 each, and each path has its own counter); the tournaments page bracket reload is already counted by NIGHTLY_BRACKET_AUTOMATIC_CEILING in src/lib/trivia/requestBudget.mjs' },
    'pages/api/trivia/session-review.js': { cap: READ, worst: 4, how: 'locked recap retried every 15 s, 40 tries at most' },
    'pages/api/video-library/study-list.js': { cap: WRITE, worst: 4, how: 'watch position saved every 15 s' },
    'pages/api/training/academy/telemetry.js': { cap: WRITE, worst: 21, how: 'single paced queue (including video_watched) drained at least 3 s apart (SEND_INTERVAL_MS, closed-window ceiling 21 < 80% near-miss threshold), waiting for Retry-After on 429' },
    'pages/api/pwa/prompt-status.js': { cap: WRITE, worst: 3, how: 'one record per prompt outcome (later, installed, standalone); the timer only decides when to show the prompt' },
    'pages/api/store/diamond-transactions.js': { cap: READ, worst: 20, how: 'one extra first-page read when a balance change lands during a read; bounded by balance changes, a purchase or gift every 3 s at the very most' },
    'pages/api/sandbox/[...path].js': { cap: READ, worst: 4, how: 'reads only: each panel (leaderboard, session stats twice, macro analysis) at most once a minute (useThrottledRefresh). The drill write, coach-result, has its own computed cap in src/lib/sandbox/quickDrillBudget.mjs' },

    'pages/api/home-games/tables/index.js': { cap: READ, worst: 7, how: 'seat picker asks again every 10 s only while its last refresh got no answer (GET tables)' },
    'pages/api/home-games/album.js': { cap: READ, worst: 7, how: 'private album asks again every 10 s only while its last refresh got no answer (the list action, a read)' },
    'pages/api/commander/home-games/groups/[id].js': { cap: READ, worst: 7, how: 'room page asks again every 10 s only while its last refresh got no answer' },
    'pages/api/commander/home-games/[id]/posts.js': { cap: READ, worst: 7, how: 'room page asks again every 10 s only while its last refresh got no answer' },

    // ── debounces and delayed one-shots ──
    'pages/api/calls/cancel.js': { cap: WRITE, worst: 2, how: 'one cancel when a ring times out (CALL_RING_TIMEOUT_MS); the timer is a ring timeout, not a debounce' },
    'pages/api/messenger/insert-missed-call-notification.js': { cap: WRITE, worst: 2, how: 'one notice when a ring times out' },
    'pages/api/link-preview/index.js': { cap: READ, worst: 20, how: 'composer asks once per link found in the text and removes the link from the text; a link every 3 s at the very most' },
    'pages/api/poker/daily-tournaments.js': { cap: READ, worst: 41, how: 'lobby re-read at most every 3 s (20); trip planner 4 dates at a time, a search 7 dates, compare 4 rooms, this-weekend 3 days: 21 on one page at most' },
    'pages/api/poker/search-telemetry.js': { cap: WRITE, worst: 12, how: 'one record per submitted search (Enter); the 10 ms timer is a focus delay, not a typing debounce' },
    'pages/api/posts/delete.js': { cap: WRITE, worst: 12, how: 'one delete 5 s after the tap, when Undo was not used' },
    'pages/api/poker/saved-hands.js': { cap: WRITE, worst: 12, how: 'one delete when the Undo window (DELETE_UNDO_SECONDS) ends' },
    'pages/api/proxy.js': { cap: READ, worst: 20, how: 'one fallback read 3 s after an article frame fails to load' },
    'pages/api/rewards/eggs/evaluate.js': { cap: WRITE, worst: 15, how: 'sweep at most every 4 s' },
    'pages/api/social/pages/schedule.js': { cap: READ, worst: 100, how: 'club page re-reads at most every 600 ms after a live update' },
    'pages/api/store/vip/confirm-checkout.js': { cap: WRITE, worst: 2, how: 'one POST on Stripe return plus at most one 5-15 s deferred-freeze retry' },
    'pages/api/growth/capture.js': { cap: WRITE, worst: 22, how: 'PokerRoomRoiCalculatorClient debounces record_roi_calculation at 3000 ms (closed-window ceiling 21 < 24 near-miss) only when outreach or org attribution is present, plus 1 proposal submission' },

    // ── one request per item ──
    'pages/api/commander-express-register.js': { cap: WRITE, worst: 10, how: 'Multi-Event Express Registration Cart on /clubs/[slug]/series/[seriesId] queues at most MAX_CART_EVENTS (10) selected events per checkout click' },
    'pages/api/admin/trivia-pool-curate.js': { cap: WRITE, worst: 3, how: 'one POST per difficulty tier (easy, medium, hard) per click' },
    'pages/api/link-preview/batch.js': { cap: READ, worst: 5, how: '20 links per POST; a feed page of 100 links is 5' },
    'pages/api/live-help/report-bug.js': { cap: WRITE, worst: 16, how: 'offline retry queue holds MAX_QUEUED_BUG_REPORTS (15) items at most, flushed sequentially on reconnect and stopping on 429, plus 1 live submission' },
    'pages/api/growth/clock-sync.js': { cap: WRITE, worst: 20, how: 'TvSpectatorClient offline queue flushes at most MAX_TV_OFFLINE_FLUSH_PER_PASS (15) queued floor mutations per 30 s pass on reconnect and stops on 429, plus up to 5 manual floor taps' },
    'pages/api/live/end-stream.js': { cap: WRITE, worst: 2, how: 'one POST per stream the person owns that is still live' },
    'pages/api/messenger/get-conversations.js': { cap: READ, worst: 12, how: 'the dock re-reads each open chat window once on restore; the dock holds a handful of windows' },
    'pages/api/notifications/mark-read.js': { cap: WRITE, worst: 5, how: '200 ids per POST; 1,000 unread notifications is 5' },
    'pages/api/poker/notifications.js': { cap: WRITE, worst: 5, how: '200 poker notification ids per PUT; 1,000 unread poker notifications is 5' },
    'pages/api/poker/checkins/batch-counts.js': { cap: READ, worst: 10, how: 'venue ids in batches of CHECKIN_BATCH_SIZE (the server cap) as the lobby list grows' },
    'pages/api/public/home-games/discover.js': { cap: READ, worst: 120, dataBound: true, how: '100 games per page until the list ends (safety stop at 501 pages), plus 5 pages for a listing filter. Under the cap while a search matches fewer than about 11,000 games' },
    'pages/api/reels/saved-status.js': { cap: READ, worst: 3, how: '100 reel ids per POST for the reels on screen' },
    'pages/api/reels/saved.js': { cap: READ, worst: 100, dataBound: true, how: '100 saved reels per page, MAX_SAVED_REELS_PAGES (100) pages at most' },
    'pages/api/social/upload-comment-image.js': { cap: WRITE, worst: 5, how: 'one upload per image in a paste or drop on a comment box' },
    'pages/api/social/upload.js': { cap: WRITE, worst: 10, how: 'one upload per file, MAX_MEDIA (10) per post' },
    'pages/api/training/academy/lesson-complete.js': { cap: WRITE, worst: 25, how: 'guest previews claimed at sign-in (25 at most); offline queue capped at MAX_OFFLINE_FLUSH_PER_PASS (25) per pass and stops on 429' },
    'pages/api/training/audit-hand-history.js': { cap: WRITE, worst: 25, how: 'multi-file drops >20 files pace at 2.5 s per file (closed-window ceiling 25) and wait Retry-After on 429' },
    'pages/api/training/batch-preload.js': { cap: READ, worst: 12, how: 'one read per level of the chosen game, 12 levels at most' },
    'pages/api/training/get-sessions.js': { cap: READ, worst: 51, how: 'list, then one read per session with mistakes, 50 at most' },
    'pages/api/trivia/achievements.js': { cap: WRITE, worst: 5, how: '50 achievement ids per POST; 250 eligible achievements is 5' },
    'pages/api/video-library/catalog.js': { cap: READ, worst: 5, how: '60 videos per read; a playlist of 300 is 5' },
};

let scan;
function repositoryScan() {
    if (!scan) scan = scanRepository(ROOT);
    return scan;
}

const blindSpots = () => `\nThis reader cannot see:\n${BLIND_SPOTS.map((spot) => `  - ${spot}`).join('\n')}`;

test('every timed or per-item caller reaches a budgeted route, or is a recorded decision', () => {
    const { violations } = repositoryScan();
    const unsettled = violations.filter((v) => !ALLOWED[v.routeFile]);
    assert.equal(unsettled.length, 0,
        `${unsettled.length} call(s) made on a timer, per keystroke or once per item reach a route with a generic or literal cap.\n`
        + 'Give the route a named budget that the page also reads (see src/lib/requestPace/pacedRouteBudget.mjs), or, when the pace is clearly under the cap, record it in ALLOWED with the numbers.\n'
        + 'client file:line -> route file:line (cap used)\n'
        + `${unsettled.map((v) => `  ${formatViolation(v)}`).join('\n')}\n${blindSpots()}`);
});

test('every allowlisted route still has a caller the reader reports (no stale entries)', () => {
    const reported = new Set(repositoryScan().violations.map((v) => v.routeFile));
    const stale = Object.keys(ALLOWED).filter((route) => !reported.has(route));
    assert.deepEqual(stale, [], `remove these from ALLOWED: nothing is reported against them any more\n  ${stale.join('\n  ')}`);
});

test('an allowlisted entry is a decision: a cap, a worst case under it, and how it was counted', () => {
    for (const [route, entry] of Object.entries(ALLOWED)) {
        assert.ok(Number.isInteger(entry.cap) && entry.cap > 0, `${route}: cap`);
        assert.ok(Number.isInteger(entry.worst) && entry.worst > 0, `${route}: worst`);
        assert.ok(typeof entry.how === 'string' && entry.how.length >= 10, `${route}: how`);
        assert.ok(entry.worst <= entry.cap, `${route}: worst case ${entry.worst} a minute is over the cap ${entry.cap}. Fix the route, do not allowlist it.`);
        if (!entry.dataBound) assert.ok(entry.worst < entry.cap, `${route}: a code-bounded worst case must be under the cap, not at it`);
    }
    // The caps written above are the real generic caps.
    const probe = (max) => rateLimit({ url: `/probe-${max}`, headers: { 'x-real-ip': `10.9.${max}.1` } }, { max, windowMs: 60_000 });
    assert.equal(probe(READ).headers['X-RateLimit-Limit'], '120');
    assert.equal(probe(WRITE).headers['X-RateLimit-Limit'], '30');
});

test('the scan covered the repository and found the budgeted callers', () => {
    const result = repositoryScan();
    assert.ok(result.clientFileCount > 1000, 'page files were read');
    assert.ok(result.routeFileCount > 500, 'route files were read');
    const budgeted = new Set(result.budgeted.map((v) => v.routeFile));
    for (const route of [
        'pages/api/messenger/gif-search.js', 'pages/api/poker/venues.js', 'pages/api/profile/check-username.js',
        'pages/api/profile/signup-alias.js', 'pages/api/social/pages/check-slug.js', 'pages/api/admin/venue-integrity.js',
        'pages/api/messenger/notice-board.js', 'pages/api/public/venue/[id].js', 'pages/api/user/get-header-stats.js',
        'pages/api/poker/tournament-alerts.js', 'pages/api/training/preferences.js', 'pages/api/training/tool-records.js',
        'pages/api/promo/validate-promo-code.js', 'pages/api/poker/engine/tournament.js',
    ]) {
        assert.ok(budgeted.has(route), `${route}: its timed caller is seen and the route is budgeted`);
    }
});

// ── the reader itself, on small examples ───────────────────────────────────

const reasons = (source, file = 'src/x.jsx') => scanClientSource(file, source).map((hit) => `${hit.method} /${hit.segments.join('/')} :: ${hit.reason.replace(/ at line \d+.*$/, '')}`);

test('the reader sees an interval, a self-rescheduling timeout, a debounce, a polling hook and a loop', () => {
    assert.deepEqual(reasons(`
        function A() { useEffect(() => { const load = async () => { await fetch('/api/a/list'); }; const id = setInterval(load, 5000); return () => clearInterval(id); }, []); }
    `), ['GET /api/a/list :: setInterval every 5000']);
    assert.deepEqual(reasons(`
        async function poll() { await fetch(\`/api/b/\${id}/status\`); timer = setTimeout(poll, 4000); }
    `), ['GET /api/b/*/status :: setTimeout of 4000 that runs poll again, line 2']);
    assert.deepEqual(reasons(`
        function onType(value) { clearTimeout(ref.current); ref.current = setTimeout(async () => { await fetch('/api/c/search?q=' + value); }, 300); }
    `), ['GET /api/c/search :: debounce of 300 (clearTimeout + setTimeout)']);
    assert.deepEqual(reasons(`
        function C() { useEffect(() => { const t = setTimeout(() => { fetch('/api/c/save', { method: 'POST', body }); }, 400); return () => clearTimeout(t); }, [text]); }
    `), ['POST /api/c/save :: debounce of 400 (clearTimeout + setTimeout)']);
    assert.deepEqual(reasons(`
        function D() { const { data } = useSWR('/api/d/board', fetcher, { refreshInterval: 15000 }); }
    `), ['GET /api/d/board :: useSWR refreshing every 15000']);
    assert.deepEqual(reasons(`
        async function sendAll(ids) { for (const id of ids) { await fetch('/api/e/send', { method: 'POST', body: id }); } }
    `), ['POST /api/e/send :: one request per item (loop)']);
    assert.deepEqual(reasons(`
        const all = () => Promise.all(ids.map((id) => fetch(\`/api/f/item?id=\${id}\`)));
    `), ['GET /api/f/item :: one request per item (.map)']);
    assert.deepEqual(reasons(`
        function G() { return <input onChange={(e) => { fetch('/api/g/check?u=' + e.target.value); }} />; }
    `), ['GET /api/g/check :: per keystroke (onChange)']);
    assert.deepEqual(reasons(`
        function H() { ref.current = pacedTimeout(SOME_BUDGET, async () => { await fetch('/api/h/search'); }, 300); }
    `), ['GET /api/h/search :: paced timer (SOME_BUDGET)']);
});

test('the reader leaves alone what is not a timed request', () => {
    assert.deepEqual(reasons(`
        function A() { useEffect(() => { fetch('/api/a/once'); }, []); return <button onClick={() => fetch('/api/a/click', { method: 'POST' })}>Go</button>; }
    `), [], 'a mount read and a click');
    assert.deepEqual(reasons(`
        function B({ rows }) { return rows.map((row) => <a key={row.id} href={\`/api/b/file?id=\${row.id}\`} onClick={() => fetch('/api/b/open')}>Open</a>); }
    `), [], 'a drawn list: links and click handlers');
    assert.deepEqual(reasons(`
        async function C() { for (let attempt = 0; attempt < 3; attempt += 1) { const r = await fetch('/api/c/thing'); if (r.ok) return r; } }
    `), [], 'a bounded retry is left to the retry rule');
    assert.deepEqual(reasons(`
        function D() { useEffect(() => { const t = setTimeout(() => fetch('/api/d/late'), 2000); return () => clearTimeout(t); }, []); }
    `), [], 'a one-off delayed read on mount');
});

test('a path finds its route file: static names before [id], [id] before [...rest]', () => {
    const routes = ['pages/api/a/list.js', 'pages/api/a/[id].js', 'pages/api/a/[id]/status.js', 'pages/api/b/[...path].js', 'pages/api/c/index.js'];
    assert.equal(resolveRoute(['api', 'a', 'list'], routes), 'pages/api/a/list.js');
    assert.equal(resolveRoute(['api', 'a', '*'], routes), 'pages/api/a/[id].js');
    assert.equal(resolveRoute(['api', 'a', '*', 'status'], routes), 'pages/api/a/[id]/status.js');
    assert.equal(resolveRoute(['api', 'b', 'x', 'y'], routes), 'pages/api/b/[...path].js');
    assert.equal(resolveRoute(['api', 'c'], routes), 'pages/api/c/index.js');
    assert.equal(resolveRoute(['api', 'nowhere'], routes), null);
});

test('a route cap is read per method: generic, literal, default and budget', () => {
    const kinds = (source, method) => classifyRouteSource('pages/api/x.js', source).capsFor(method).map((cap) => cap.kind);
    const head = "import { applyRateLimit, LIMITS } from '../../src/lib/apiRateLimit';\nimport { SAVE } from '../../src/lib/thing/thingBudget.mjs';\nimport { OTHER } from '../../src/lib/thing/other.mjs';\n";
    assert.deepEqual(kinds(`${head}export default function h(req, res) { if (!applyRateLimit(req, res, LIMITS.read)) return; }`, 'GET'), ['generic']);
    assert.deepEqual(kinds(`${head}export default function h(req, res) { if (!applyRateLimit(req, res, { max: 40, windowMs: 60000 })) return; }`, 'GET'), ['literal']);
    assert.deepEqual(kinds(`${head}export default function h(req, res) { if (!applyRateLimit(req, res)) return; }`, 'GET'), ['default']);
    assert.deepEqual(kinds(`${head}export default function h(req, res) { if (!applyRateLimit(req, res, SAVE.limit)) return; }`, 'POST'), ['budget']);
    assert.deepEqual(kinds(`${head}export default function h(req, res) { if (!applyRateLimit(req, res, OTHER)) return; }`, 'POST'), ['named']);
    const byMethod = `${head}export default function h(req, res) { const limit = req.method === 'GET' ? LIMITS.read : SAVE.limit; if (!applyRateLimit(req, res, { ...limit, scope: 'x' })) return; }`;
    assert.deepEqual(kinds(byMethod, 'GET'), ['generic']);
    assert.deepEqual(kinds(byMethod, 'POST'), ['budget']);
    assert.deepEqual(kinds(byMethod, null), ['generic'], 'an unread method is judged by the worst branch');
    const writesOnly = `${head}export default function h(req, res) { if (['POST', 'DELETE'].includes(req.method)) { if (!applyRateLimit(req, res, LIMITS.write)) return; } }`;
    assert.deepEqual(kinds(writesOnly, 'GET'), [], 'GET is not limited by a writes-only limiter');
    assert.deepEqual(kinds(writesOnly, 'POST'), ['generic']);
});

// ── the budgets this check produced ────────────────────────────────────────

test('a paced page can never pass its route cap: the real timer against the real limiter', () => {
    for (const budget of PACED_ROUTE_BUDGETS) {
        resetPaceForTests();
        assert.equal(budget.ceiling, pacedCeiling(budget.minGapMs), `${budget.name}: ceiling follows the gap`);
        assert.equal(budget.limit.max, budget.ceiling + budget.direct, `${budget.name}: cap is the ceiling plus the stated allowance`);
        assert.equal(budget.limit.windowMs, PACE_WINDOW_MS);

        // The worst a page can do: an edit lands the instant the last call
        // went out, for a whole minute, with the page's own delay at zero.
        let clock = 1_000_000;
        const sentAt = [];
        const fake = { now: () => clock, setTimeout: (fn, wait) => ({ fn, at: clock + wait }) };
        const end = clock + PACE_WINDOW_MS;
        while (clock < end) {
            const timer = pacedTimeout(budget, () => { sentAt.push(clock); }, 0, fake);
            clock = timer.at;
            if (clock >= end) break;
            timer.fn();
        }
        assert.ok(sentAt.length <= budget.ceiling, `${budget.name}: ${sentAt.length} calls in a minute, ceiling ${budget.ceiling}`);
        for (let i = 1; i < sentAt.length; i += 1) {
            assert.ok(sentAt[i] - sentAt[i - 1] >= budget.minGapMs, `${budget.name}: two calls closer than ${budget.minGapMs} ms`);
        }

        // Those calls, plus the direct allowance, are all accepted; one more is refused.
        const request = { url: `/api/law/${budget.name}`, headers: { 'x-real-ip': '10.8.0.1', authorization: `Bearer ${'t'.repeat(40)}${budget.name.padEnd(32, 'x').slice(0, 32)}` } };
        const answers = [];
        for (let i = 0; i < sentAt.length + budget.direct; i += 1) answers.push(rateLimit(request, budget.limit).ok);
        assert.ok(answers.every(Boolean), `${budget.name}: a paced page plus its direct calls is never refused`);
        for (let i = answers.length; i < budget.limit.max; i += 1) rateLimit(request, budget.limit);
        assert.equal(rateLimit(request, budget.limit).ok, false, `${budget.name}: the call after the cap is still refused`);
    }
    resetPaceForTests();
});

test('a paced page waits its own delay when the route has been quiet, and no cap went up', () => {
    resetPaceForTests();
    const [budget] = PACED_ROUTE_BUDGETS;
    assert.equal(paceDelay(budget, 300, 5_000), 300, 'first call: the page delay, unchanged');
    for (const b of PACED_ROUTE_BUDGETS) {
        assert.ok(b.limit.max === READ || b.limit.max === WRITE, `${b.name}: cap ${b.limit.max} is the generic cap it replaced, now computed`);
    }
    resetPaceForTests();
});

test('the tournament poll of every open table fits its cap, and the cap is computed', () => {
    const polls = MAX_OPEN_TABLES * mostCallsInWindow(TOURNAMENT_STATE_POLL_MS, TABLE_REQUEST_WINDOW_MS);
    assert.equal(TABLE_ENDPOINT_LIMITS['poker/engine/tournament'], polls + TOURNAMENT_DIRECT_CALLS_PER_WINDOW);
    assert.ok(polls > 30, 'four tables poll more than the 30 a minute the route used to allow');
    const request = { url: '/api/poker/engine/tournament', headers: { 'x-real-ip': '10.8.0.2', authorization: `Bearer ${'u'.repeat(72)}` } };
    const limit = { max: TABLE_ENDPOINT_LIMITS['poker/engine/tournament'], windowMs: TABLE_REQUEST_WINDOW_MS, scope: ':poker/engine/tournament' };
    const answers = [];
    for (let i = 0; i < polls + TOURNAMENT_DIRECT_CALLS_PER_WINDOW; i += 1) answers.push(rateLimit(request, limit).ok);
    assert.ok(answers.every(Boolean), 'four tables and a registration are never refused');
    assert.equal(rateLimit(request, limit).ok, false, 'the call after the cap is refused');
});
