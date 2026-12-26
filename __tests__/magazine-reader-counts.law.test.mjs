/**
 * MAGAZINE READER COUNTS LAW (2026-12-25)
 *
 * Root cause: Readers' Favorites ranked on PostHog counts, and the magazine's
 * events only reached PostHog through the analytics wrapper, which sends
 * nothing when NEXT_PUBLIC_POSTHOG_KEY is unset. The key was never set on the
 * production project, so the ranking saw zero views from the day it shipped,
 * and nothing reported it: the refresh stored totalViews 0 and the page fell
 * back to newest first, which looks exactly like a working ranking.
 *
 *   RC1: a count is validated and bounded; it carries nothing about the reader.
 *   RC2: every magazine event is counted first party, ahead of analytics, and
 *        the Live Edition counts its own view. No count needs an analytics key.
 *   RC3: the refresh reads our own counts first and falls back to PostHog only
 *        when our own read fails.
 *   RC4: our own read maps the database rows into the ranking's shape, prunes
 *        old rows, and never throws.
 *   RC5: the table is closed to the browser roles, and the counting function
 *        applies the same three filters the PostHog query did.
 *   RC6: the endpoint uses the patched server client, is rate limited, stores
 *        a repeat once, and never answers with an error status.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    MAGAZINE_LIVE_VIEW_EVENT,
    MAGAZINE_READER_EVENTS,
    centralDay,
    normalizeReaderEvent,
    readerEventDedupeSource,
} from '../src/lib/magazine/magazineReaderCounts.mjs';
import { fetchFirstPartyReaderStats, summarizeReaderRows } from '../src/lib/magazine/readerFavorites.mjs';
import { refreshReaderFavorites } from '../pages/api/news/magazine.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const SESSION = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
const NOW = new Date('2026-12-25T20:00:00Z');

test('RC1: a count is validated, bounded and anonymous', () => {
    const row = normalizeReaderEvent(
        {
            event: 'magazine_page_view',
            session: SESSION,
            properties: { issue: '2026-11', page_number: 37, kind: 'new_on_smarter_poker', view: 'reader', email: 'x@y.z', user_id: 'u1' },
        },
        { now: NOW }
    );
    assert.deepEqual(Object.keys(row).sort(), ['day', 'event', 'feature_id', 'issue', 'kind', 'medium', 'page_number', 'session_key', 'view']);
    assert.equal(row.day, '2026-12-25');
    assert.equal(row.page_number, 37);
    assert.equal(normalizeReaderEvent({ event: 'drop_table', session: SESSION }), null);
    assert.equal(normalizeReaderEvent({ event: 'magazine_page_view', session: 'short' }), null);
    assert.equal(normalizeReaderEvent({ event: 'magazine_feature_click', session: SESSION, properties: {} }), null);
    assert.equal(normalizeReaderEvent({ event: 'magazine_page_view', session: SESSION, properties: { issue: '2026-11', page_number: 9999 } }), null);
    const long = normalizeReaderEvent({ event: 'magazine_feature_click', session: SESSION, properties: { feature_id: 'f'.repeat(500), medium: 'm'.repeat(500), view: 'evil' } });
    assert.equal(long.feature_id.length, 80);
    assert.equal(long.medium.length, 40);
    assert.equal(long.view, '');
    assert.ok(MAGAZINE_READER_EVENTS.includes(MAGAZINE_LIVE_VIEW_EVENT));
    // Central day, not UTC: 11:30 PM Chicago on the 24th is still the 24th.
    assert.equal(centralDay(new Date('2026-12-25T05:30:00Z')), '2026-12-24');
    const a = readerEventDedupeSource(row);
    assert.equal(a, readerEventDedupeSource({ ...row }));
    assert.notEqual(a, readerEventDedupeSource({ ...row, page_number: 38 }));
});

test('RC2: every magazine event is counted first party, ahead of analytics', () => {
    const metrics = read('src/lib/magazine/magazineReaderMetrics.mjs');
    const send = metrics.slice(metrics.indexOf('export function sendMagazineEvent'));
    assert.ok(send.indexOf('sendMagazineReaderCount(event, properties)') > 0, 'sendMagazineEvent must count first party');
    assert.ok(send.indexOf('sendMagazineReaderCount(event, properties)') < send.indexOf("import('../analytics.js')"), 'our count goes before analytics');
    const live = read('pages/hub/magazine/live.js');
    assert.match(live, /sendMagazineReaderCount\(MAGAZINE_LIVE_VIEW_EVENT/);
    const counts = read('src/lib/magazine/magazineReaderCounts.mjs');
    assert.doesNotMatch(counts.replace(/\/\*[\s\S]*?\*\//g, ''), /POSTHOG|posthog/, 'a count must not depend on an analytics key');
    assert.match(counts, /doNotTrack/);
});

test('RC3: the refresh reads our own counts first, PostHog only on failure', async () => {
    const calls = [];
    const ours = summarizeReaderRows([['magazine_live_view', '2026-12-25', '', 3]], { now: NOW });
    const record = async () => true;
    const r1 = await refreshReaderFavorites(
        {},
        { now: NOW },
        {
            fetchFirstPartyReaderStats: async () => (calls.push('ours'), ours),
            fetchReaderFavoriteStats: async () => (calls.push('posthog'), null),
            recordMagazineRun: record,
        }
    );
    assert.deepEqual(calls, ['ours']);
    assert.equal(r1.totalViews, 3);
    calls.length = 0;
    await refreshReaderFavorites(
        {},
        { now: NOW },
        {
            fetchFirstPartyReaderStats: async () => (calls.push('ours'), null),
            fetchReaderFavoriteStats: async () => (calls.push('posthog'), ours),
            recordMagazineRun: record,
        }
    );
    assert.deepEqual(calls, ['ours', 'posthog']);
});

function fakeSb({ rows = [], error = null } = {}) {
    const log = { rpc: [], deletes: [] };
    return {
        log,
        rpc: async (name, args) => {
            log.rpc.push({ name, args });
            return { data: error ? null : rows, error };
        },
        from: (table) => ({
            delete: () => ({
                lt: async (col, val) => {
                    log.deletes.push({ table, col, val });
                    return { error: null };
                },
            }),
        }),
    };
}

test('RC4: our own read maps rows, prunes old rows and never throws', async () => {
    const sb = fakeSb({
        rows: [
            { event: 'magazine_feature_click', day: '2026-12-24', feature_id: 'trivia_pvp', sessions: 4 },
            { event: 'magazine_page_view', day: '2026-12-24', feature_id: '', sessions: 60 },
            { event: 'magazine_live_view', day: '2026-12-25', feature_id: '', sessions: 50 },
        ],
    });
    const stats = await fetchFirstPartyReaderStats(sb, { now: NOW });
    assert.equal(stats.totalViews, 110);
    assert.equal(stats.totalClicks, 4);
    assert.equal(stats.clicksByFeature.trivia_pvp.clicks, 4);
    assert.equal(sb.log.rpc[0].name, 'fn_magazine_reader_counts');
    assert.equal(sb.log.rpc[0].args.p_to, '2026-12-26');
    assert.equal(sb.log.deletes[0].table, 'magazine_reader_events');
    assert.equal(sb.log.deletes[0].val, '2026-10-26');
    assert.equal(await fetchFirstPartyReaderStats(fakeSb({ error: { message: 'down' } }), { now: NOW }), null);
    assert.equal(await fetchFirstPartyReaderStats(null), null);
    assert.equal(await fetchFirstPartyReaderStats({ rpc: () => { throw new Error('boom'); } }), null);
});

test('RC5: the table is closed to browsers and counts what the PostHog query counted', () => {
    const migrations = fs.readdirSync(path.join(root, 'supabase/migrations'));
    const table = migrations.find((f) => /_magazine_reader_events\.sql$/.test(f));
    const filters = migrations.find((f) => /_magazine_reader_counts_filters\.sql$/.test(f));
    assert.ok(table && filters, 'both reader count migrations are recorded');
    const t = read(`supabase/migrations/${table}`);
    assert.match(t, /ENABLE ROW LEVEL SECURITY/);
    assert.match(t, /REVOKE ALL ON public\.magazine_reader_events FROM anon, authenticated/);
    assert.match(t, /dedupe_key text NOT NULL UNIQUE/);
    assert.doesNotMatch(t, /user_id|email|ip_address|user_agent/i);
    const f = read(`supabase/migrations/${filters}`);
    assert.match(f, /e\.medium IN \('live_edition', 'issue_edition'\)/);
    assert.match(f, /e\.kind = 'new_on_smarter_poker'/);
    assert.match(f, /e\.event = 'magazine_live_view'/);
    assert.match(f, /REVOKE ALL ON FUNCTION public\.fn_magazine_reader_counts\(date, date\) FROM PUBLIC, anon, authenticated/);
});

test('RC6: the endpoint is safe, rate limited, stores a repeat once and never errors', () => {
    const api = read('pages/api/news/magazine-event.js');
    assert.match(api, /from '\.\.\/\.\.\/\.\.\/src\/lib\/supabaseServerClient'/);
    assert.doesNotMatch(api, /@supabase\/supabase-js/);
    assert.match(api, /applyRateLimit\(req, res, \{ max: 120/);
    assert.match(api, /onConflict: 'dedupe_key', ignoreDuplicates: true/);
    assert.match(api, /sizeLimit: '2kb'/);
    assert.doesNotMatch(api.replace(/res\.status\(405\)/, ''), /res\.status\((4\d\d|5\d\d)\)/);
    // Readers in every jurisdiction can read the magazine, so every reader counts.
    assert.match(read('middleware.ts'), /'\/api\/news\/magazine-event',/);
});
