/**
 * Reader favorites (Dan, approved 2026-12-23): the features readers try most
 * lead the New On Smarter.Poker lists. Laws:
 *
 *   FAV LAW 1  the score is smoothed clicks per view since the feature shipped
 *   FAV LAW 2  a minimum sample: thin data (the window or the feature) never
 *              reorders, so one click cannot flip the order
 *   FAV LAW 3  no usable, fresh numbers means today's order, unchanged
 *   FAV LAW 4  ties break by recency, then the caller's order
 *   FAV LAW 5  the ranking only reorders its candidates: an id from analytics
 *              that is not a published candidate (draft, excluded, future)
 *              never surfaces
 *   FAV LAW 6  the newsstand strip's clicks never count (the leader cannot feed itself)
 *   FAV LAW 7  cached: pages read the daily refresh's run row, never PostHog
 *   FAV LAW 8  the Live Edition board and the compiled issue both use it
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.env.REPO_ROOT || process.cwd();
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');

const fav = await import('../src/lib/magazine/readerFavorites.mjs');
const { buildWeekBoard } = await import('../src/lib/magazine/magazineWeekBoard.mjs');
const { selectReleaseNotesForPeriod } = await import('../src/lib/magazine/magazineHouseSections.mjs');

const NOW = new Date('2026-12-23T18:00:00Z');

function days(start, n, perDay) {
    const out = {};
    const t0 = Date.parse(`${start}T12:00:00Z`);
    for (let i = 0; i < n; i += 1) out[new Date(t0 + i * 86_400_000).toISOString().slice(0, 10)] = perDay;
    return out;
}

function stats({ viewsByDay = days('2026-12-01', 23, 20), clicks = {}, computedAt = NOW.toISOString() } = {}) {
    const clicksByFeature = Object.fromEntries(Object.entries(clicks).map(([k, v]) => [k, { clicks: v, firstDay: '2026-12-01', lastDay: '2026-12-23' }]));
    const totalViews = Object.values(viewsByDay).reduce((a, b) => a + b, 0);
    const totalClicks = Object.values(clicks).reduce((a, b) => a + b, 0);
    return { computedAt, windowDays: 30, totalViews, totalClicks, viewsByDay, clicksByFeature };
}

const note = (id, shippedOn, extra = {}) => ({
    id,
    shippedOn,
    title: `Feature ${id}`,
    summary: `What ${id} does.`,
    area: 'World Hub',
    path: '/hub',
    prs: [{ repo: 'Smarter-Poker-World-Hub', number: Number(id.replace(/\D/g, '')) || 1 }],
    ...extra,
});

test('FAV LAW 1: a feature readers click more per view leads', () => {
    const a = note('rn-a1', '2026-12-20');
    const b = note('rn-b2', '2026-12-18');
    const c = note('rn-c3', '2026-12-10');
    // 460 views total; c was clicked far more per view than b, b more than a.
    const s = stats({ clicks: { 'rn-a1': 2, 'rn-b2': 12, 'rn-c3': 60 } });
    const ranked = fav.rankFeaturesByReaderInterest([a, b, c], s, { now: NOW });
    assert.deepEqual(ranked.map((n) => n.id), ['rn-c3', 'rn-b2', 'rn-a1']);

    // Exposure counts only the days since a feature shipped.
    assert.equal(fav.featureExposure(s, '2026-12-20'), 4 * 20);
    assert.equal(fav.featureExposure(s, '2026-12-01'), 23 * 20);
    const scores = fav.readerInterestScores([a, b, c], s, { now: NOW });
    const base = (2 + 12 + 60) / (fav.featureExposure(s, '2026-12-20') + fav.featureExposure(s, '2026-12-18') + fav.featureExposure(s, '2026-12-10'));
    const expectC = (60 + fav.PRIOR_VIEWS * base) / (fav.featureExposure(s, '2026-12-10') + fav.PRIOR_VIEWS);
    assert.ok(Math.abs(scores.get('rn-c3').score - expectC) < 1e-12);
});

test('FAV LAW 2: a minimum sample, so one click can never flip the order', () => {
    const a = note('rn-a1', '2026-12-22');
    const b = note('rn-b2', '2026-12-21');
    // Window below MIN_TOTAL_CLICKS: one click on b changes nothing.
    const thin = stats({ clicks: { 'rn-b2': 1 } });
    assert.ok(thin.totalClicks < fav.MIN_TOTAL_CLICKS);
    assert.deepEqual(fav.rankFeaturesByReaderInterest([a, b], thin, { now: NOW }).map((n) => n.id), ['rn-a1', 'rn-b2']);

    // Window busy enough, but both features seen fewer than MIN_FEATURE_EXPOSURE
    // times (shipped yesterday and today): b's clicks do not count yet.
    const busyOld = stats({ viewsByDay: { ...days('2026-12-01', 21, 20), '2026-12-22': 10, '2026-12-23': 10 }, clicks: { 'rn-old9': 30, 'rn-b2': 3 } });
    assert.ok(fav.featureExposure(busyOld, '2026-12-22') < fav.MIN_FEATURE_EXPOSURE);
    assert.deepEqual(fav.rankFeaturesByReaderInterest([a, b], busyOld, { now: NOW }).map((n) => n.id), ['rn-a1', 'rn-b2']);

    // Window below MIN_TOTAL_VIEWS.
    const fewViews = stats({ viewsByDay: { '2026-12-22': 40, '2026-12-23': 40 }, clicks: { 'rn-b2': 20 } });
    assert.ok(fewViews.totalViews < fav.MIN_TOTAL_VIEWS);
    assert.deepEqual(fav.rankFeaturesByReaderInterest([a, b], fewViews, { now: NOW }).map((n) => n.id), ['rn-a1', 'rn-b2']);

    // Real data: one extra click on the trailing feature moves its score by
    // less than the smoothing allows to cross a clear leader.
    const x = note('rn-x1', '2026-12-01');
    const y = note('rn-y2', '2026-12-01');
    const s = stats({ clicks: { 'rn-x1': 30, 'rn-y2': 20 } });
    const one = stats({ clicks: { 'rn-x1': 30, 'rn-y2': 21 } });
    assert.deepEqual(fav.rankFeaturesByReaderInterest([y, x], s, { now: NOW }).map((n) => n.id), ['rn-x1', 'rn-y2']);
    assert.deepEqual(fav.rankFeaturesByReaderInterest([y, x], one, { now: NOW }).map((n) => n.id), ['rn-x1', 'rn-y2']);
});

test('FAV LAW 3: no usable numbers means today\'s order, unchanged', () => {
    const list = [note('rn-a1', '2026-12-22'), note('rn-b2', '2026-12-20'), note('rn-c3', '2026-12-19')];
    const strong = { 'rn-c3': 80, 'rn-a1': 1 };
    for (const s of [
        null,
        undefined,
        {},
        stats({ clicks: strong, computedAt: new Date(NOW.getTime() - fav.MAX_STATS_AGE_MS - 60_000).toISOString() }),
        stats({ clicks: strong, computedAt: 'not a time' }),
        { ...stats({ clicks: strong }), viewsByDay: null },
    ]) {
        const out = fav.rankFeaturesByReaderInterest(list, s, { now: NOW });
        assert.deepEqual(out.map((n) => n.id), ['rn-a1', 'rn-b2', 'rn-c3']);
        assert.notEqual(out, list, 'returns a new array, never the caller\'s');
    }
    assert.equal(fav.usableReaderStats(stats({ clicks: strong }), NOW), true);
});

test('FAV LAW 4: ties break by recency, then the caller\'s order', () => {
    const s = stats({ clicks: { 'rn-z9': 50 } });
    // None of these were clicked and all were seen enough: equal scores.
    const older = note('rn-a1', '2026-12-05');
    const newer = note('rn-b2', '2026-12-05');
    const newest = note('rn-c3', '2026-12-06');
    const out = fav.rankFeaturesByReaderInterest([older, newer, newest], s, { now: NOW });
    assert.deepEqual(out.map((n) => n.id), ['rn-c3', 'rn-a1', 'rn-b2']);
});

test('FAV LAW 5: never surfaces an unpublished, draft or excluded item', () => {
    const published = [note('rn-a1', '2026-12-20'), note('rn-b2', '2026-12-12')];
    // Analytics holds heavy clicks for ids that are not candidates.
    const s = stats({ clicks: { 'rn-draft7': 400, 'rn-excluded8': 300, 'rn-b2': 40, 'rn-a1': 1 } });
    const out = fav.rankFeaturesByReaderInterest(published, s, { now: NOW });
    assert.deepEqual(out.map((n) => n.id).sort(), ['rn-a1', 'rn-b2']);
    assert.equal(out.length, published.length);
    assert.equal(out[0].id, 'rn-b2');
    // Clicks on non-candidates never move the scores of the candidates.
    const quiet = stats({ clicks: { 'rn-b2': 40, 'rn-a1': 1, 'rn-pad5': 10 } });
    const loud = stats({ clicks: { 'rn-b2': 40, 'rn-a1': 1, 'rn-pad5': 10, 'rn-draft7': 5000 } });
    const qs = fav.readerInterestScores(published, quiet, { now: NOW });
    const ls = fav.readerInterestScores(published, loud, { now: NOW });
    for (const id of ['rn-a1', 'rn-b2']) assert.equal(qs.get(id).score, ls.get(id).score);

    // The Live Edition board: an excluded vault note and a note shipping
    // tomorrow never appear, however many clicks they have.
    const vault = (sourceId, shippedOn, extra = {}) => ({
        id: sourceId,
        source_type: 'release_note',
        source_id: sourceId,
        section: 'platform_highlight',
        headline: `Feature ${sourceId}`,
        deck: 'What it does.',
        body_text: '',
        is_excluded: false,
        metadata_json: { shippedOn, area: 'World Hub', path: '/hub', prs: [{ repo: 'Smarter-Poker-World-Hub', number: Number(sourceId.replace(/\D/g, '')) }] },
        ...extra,
    });
    const releaseNotes = [
        note('rn-live1', '2026-12-21'),
        note('rn-live2', '2026-12-20'),
        note('rn-future3', '2026-12-25'),
    ];
    const board = buildWeekBoard({
        vaultItems: [vault('rn-excl4', '2026-12-22', { is_excluded: true })],
        releaseNotes,
        now: NOW,
        readerStats: stats({ clicks: { 'rn-future3': 500, 'rn-excl4': 500, 'rn-live2': 40 } }),
    });
    const ids = board.thisWeek.features.map((f) => f.id);
    assert.deepEqual(ids, ['rn-live2', 'rn-live1']);
    assert.equal(board.thisWeek.featuresRankedByReaders, true);

    // The compiled issue: only shipped notes with merged PRs, reordered.
    const month = [note('rn-m1', '2026-12-20'), note('rn-m2', '2026-12-10'), { ...note('rn-noprs', '2026-12-15'), prs: [] }];
    const picked = selectReleaseNotesForPeriod('2026-12', { notes: month, readerStats: stats({ clicks: { 'rn-m2': 40, 'rn-noprs': 900 } }), now: NOW });
    assert.deepEqual(picked.map((n) => n.id), ['rn-m2', 'rn-m1']);
});

test('FAV LAW 6: the newsstand strip\'s clicks never count', () => {
    assert.deepEqual([...fav.COUNTED_CLICK_MEDIUMS].sort(), ['issue_edition', 'live_edition']);
    const q = fav.readerFavoritesQuery(new Date(NOW.getTime() - 30 * 86_400_000), NOW);
    assert.match(q, /properties\.medium IN \('live_edition', 'issue_edition'\)/);
    assert.doesNotMatch(q, /newsstand_strip/);
    assert.match(q, /magazine_feature_click/);
    assert.match(q, /properties\.kind = 'new_on_smarter_poker'/);
    assert.match(q, /\$pathname = '\/hub\/magazine\/live'/);
    assert.match(q, /uniqExact\(/, 'distinct sessions, so repeat clicks by one reader count once');
    assert.throws(() => fav.readerFavoritesQuery(NOW, NOW));
    assert.throws(() => fav.readerFavoritesQuery(new Date(NOW.getTime() - 40 * 86_400_000), NOW));

    const rows = [
        ['magazine_feature_click', '2026-12-20', 'RN-A1', 3],
        ['magazine_feature_click', '2026-12-21', 'rn-a1', 2],
        ['magazine_page_view', '2026-12-20', '', 40],
        ['$pageview', '2026-12-20', '', 60],
        ['$pageview', 'bad-day', '', 999],
        ['magazine_feature_click', '2026-12-20', '', 9],
        'junk',
    ];
    const sum = fav.summarizeReaderRows(rows, { now: NOW });
    assert.equal(sum.totalClicks, 5);
    assert.equal(sum.totalViews, 100);
    assert.equal(sum.clicksByFeature['rn-a1'].clicks, 5);
    assert.deepEqual(sum.viewsByDay, { '2026-12-20': 100 });
});

test('FAV LAW 7: cached in the daily refresh run row; pages never query PostHog', async () => {
    // Its own run row, apart from the daily refresh's.
    assert.equal(fav.READER_FAVORITES_JOB, 'magazine-reader-favorites');
    // The page loaders read the stored row, and the fetcher runs only in the refresh.
    const board = read('src/lib/magazine/magazineWeekBoard.mjs');
    assert.match(board, /readStoredReaderStats\(sb\)/);
    assert.doesNotMatch(board, /fetchReaderFavoriteStats|posthog/i);
    const compiler = read('src/lib/magazine/magazineCompiler.mjs');
    assert.match(compiler, /readStoredReaderStats\(client\)/);
    assert.doesNotMatch(compiler, /fetchReaderFavoriteStats/);
    for (const page of ['pages/hub/magazine/live.js', 'pages/hub/magazine/index.js', 'pages/hub/magazine/[issue].js']) {
        assert.doesNotMatch(read(page), /fetchReaderFavoriteStats|POSTHOG_REPORTING/, page);
    }
    const api = read('pages/api/news/magazine.js');
    assert.match(api, /fetchReaderFavoriteStats\)\(\{ now \}\)/);
    assert.match(api, /recordMagazineRun\)\(sb, READER_FAVORITES_JOB, \{\s*startedMs,\s*meta: \{ \[READER_FAVORITES_META_KEY\]: stats \}/);
    // Refreshed before the rebuild, so the draft uses the new numbers.
    assert.ok(api.indexOf('const readerFavorites = await refreshReaderFavorites(sb);') < api.indexOf('refreshed = await runDailyMagazineRefresh(sb, { siteUrl });'));

    // No key: no request at all. A failed request: null (keep the old numbers).
    let calls = 0;
    const fetchImpl = async () => {
        calls += 1;
        return { ok: false, json: async () => ({}) };
    };
    assert.equal(await fav.fetchReaderFavoriteStats({ now: NOW, env: {}, fetchImpl }), null);
    assert.equal(calls, 0);
    assert.equal(await fav.fetchReaderFavoriteStats({ now: NOW, env: { POSTHOG_REPORTING_API_KEY: 'k', POSTHOG_REPORTING_PROJECT_ID: '../x' }, fetchImpl }), null);
    assert.equal(calls, 0);
    assert.equal(await fav.fetchReaderFavoriteStats({ now: NOW, env: { POSTHOG_REPORTING_API_KEY: 'k', POSTHOG_REPORTING_PROJECT_ID: '123' }, fetchImpl }), null);
    assert.equal(calls, 1);

    // A good answer is summarized; the request names only aggregate counts.
    let body = null;
    const okFetch = async (url, init) => {
        body = JSON.parse(init.body);
        assert.equal(url, 'https://us.posthog.com/api/projects/123/query/');
        return { ok: true, json: async () => ({ results: [['magazine_feature_click', '2026-12-20', 'rn-a1', 4], ['$pageview', '2026-12-20', '', 50]] }) };
    };
    const got = await fav.fetchReaderFavoriteStats({ now: NOW, env: { POSTHOG_REPORTING_API_KEY: 'k', POSTHOG_REPORTING_PROJECT_ID: '123' }, fetchImpl: okFetch });
    assert.equal(body.query.kind, 'HogQLQuery');
    assert.equal(got.totalClicks, 4);
    assert.equal(got.totalViews, 50);

    // The stored row is read with one select by job name.
    const seen = [];
    const sb = {
        from(t) {
            seen.push(t);
            return {
                select() { return this; },
                eq(col, v) { seen.push(`${col}=${v}`); return this; },
                async maybeSingle() { return { data: { metadata: { reader_favorites: { computedAt: 'x' } } } }; },
            };
        },
    };
    assert.deepEqual(await fav.readStoredReaderStats(sb), { computedAt: 'x' });
    assert.deepEqual(seen, ['cron_health_log', `cron_name=${fav.READER_FAVORITES_JOB}`]);
});

test('FAV LAW 8: the Live Edition board and the compiled issue both rank by readers', () => {
    const board = read('src/lib/magazine/magazineWeekBoard.mjs');
    assert.match(board, /rankFeaturesByReaderInterest\(featureCandidates, readerStats, \{ now \}\)\s*\n\s*\.slice\(0, 6\)/);
    const house = read('src/lib/magazine/magazineHouseSections.mjs');
    assert.match(house, /const inMonth = rankFeaturesByReaderInterest\(newestFirst, readerStats, \{ now \}\)/);
    const compiler = read('src/lib/magazine/magazineCompiler.mjs');
    assert.match(compiler, /readerStats: overrides\?\.readerStats \|\| null/);
    // With no numbers the board keeps the newest-first order it always had.
    const b = buildWeekBoard({ releaseNotes: [note('rn-a1', '2026-12-19'), note('rn-b2', '2026-12-22')], now: NOW });
    assert.deepEqual(b.thisWeek.features.map((f) => f.id), ['rn-b2', 'rn-a1']);
    assert.equal(b.thisWeek.featuresRankedByReaders, false);
});
