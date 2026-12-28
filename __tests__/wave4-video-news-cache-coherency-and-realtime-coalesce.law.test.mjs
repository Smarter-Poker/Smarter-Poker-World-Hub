/**
 * PERMANENT LAW: Wave 4 Video Library & Poker News Cache Coherency, Single-Flight
 * SSR/API L1 Coalescing, Singleton Server Clients, Page-0 Single-Pass Counts,
 * and Client Realtime Initial-SUBSCRIBED Coalescing & Hidden-Tab Preservation
 *
 * Forensic root-cause provenance prevented:
 *   1. `dc52976d304` (PR #4456): `pages/api/social/pages/index.js` omitted
 *      `linked_entity_id` from `existing` `.select(...)` in `PUT` & `DELETE`,
 *      passing `[id, undefined]` to `invalidateMessengerClubMetadataCache` and
 *      leaving pre-mutation in-flight `socialPagesByClub` reads attached.
 *   2. `0363577bb87` (PR #4486): `invalidateVideoLibraryCatalogCache` and
 *      `invalidateVideoLibraryChannelRegistryCache` were exported with zero
 *      production mutation callers across `video-sources.js`,
 *      `report-embed-failure.js`, `moderation.js`, `video-editorial.js`, and `tag.js`.
 *   3. `30894a0a815` / `f677c84989e` (PR #2364 / #2735): `channel-follow.js`,
 *      `live.js`, and `pages/hub/video-library/channels/index.js` called
 *      `loadVideoLibraryChannels({ ..., limit: 1 | 50 })`, triggering throwaway
 *      `video_library_public_catalog` row + `{ count: 'exact', head: true }` scans.
 *   4. `3d94c0842b3` (PR #3707) & `30894a0a815`: per-request `@supabase/supabase-js`
 *      client allocations in watch SSR, `videoArchiveServer.mjs`, `sitemap-videos.xml.js`,
 *      and `newsArchiveServer.mjs`; uncached 12,000-row catalog scans per archive page;
 *      uncached `loadVideoLibraryChannels` / `loadVideoLibraryPlayer`; unconditional
 *      `{ count: 'exact' }` on page 0 and full `content` projection in Poker News.
 *   5. `6073a1fa274` (PR #4239) & `7d94ac673d4` (PR #3719): `PrivateAlbum.jsx`
 *      double-fetched on mount + initial `SUBSCRIBED` and wiped loaded photos + open
 *      photo modal on `visibilitychange` when `document.hidden` became true;
 *      `ActivePokerSeatLink.jsx` lacked `sawDisconnect` + `2500ms` initial
 *      `SUBSCRIBED` coalescing when `supabase.realtime.setAuth` re-joined on hydration.
 */

import * as memberPrivacy from '../src/lib/home-games/memberPrivacy.mjs';
import * as keepLastRead from '../src/lib/home-games/keepLastRead.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import * as availabilityMod from '../src/lib/videoLibraryAvailability.js';
import * as curationMod from '../src/lib/videoLibraryCuration.mjs';
import * as watchMod from '../src/lib/videoLibraryWatch.mjs';
import * as compatibilityMod from '../src/data/videoLibraryCompatibility.js';
import * as channelPureMod from '../src/lib/videoLibraryChannels.mjs';
import * as playerPureMod from '../src/lib/videoLibraryPlayers.mjs';
import * as catalogCacheMod from '../src/lib/videoLibraryCatalogCache.mjs';
import * as clubMetadataCacheMod from '../src/lib/messenger/clubMetadataCache.mjs';
import * as storyDeskMod from '../src/lib/news/storyDesk.mjs';
import * as editorialCleanersMod from '../src/lib/newsletter/editorialCleaners.mjs';
import * as weeklyWireEngineMod from '../src/lib/newsletter/weeklyWireEngine.mjs';
import * as seatsMod from '../src/components/ui/activePokerSeats.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const renderer = require('react-test-renderer');
const esbuild = require('esbuild');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const HCL_UUID = '11111111-1111-4111-8111-111111111111';
const CLUB_UUID = '22222222-2222-4222-8222-222222222222';
const PAGE_UUID = '33333333-3333-4333-8333-333333333333';
const USER_UUID = '44444444-4444-4444-8444-444444444444';

function parseAst(rel) {
    const src = read(rel);
    return {
        src,
        sf: ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX),
    };
}

function collectAstInfo(sf) {
    const imports = [];
    const calls = [];
    function visit(node) {
        if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
            const spec = node.moduleSpecifier.text;
            const names = [];
            if (node.importClause?.name) names.push(node.importClause.name.text);
            const named = node.importClause?.namedBindings;
            if (named && ts.isNamedImports(named)) {
                for (const el of named.elements) names.push((el.propertyName || el.name).text);
            }
            imports.push({ spec, names });
        }
        if (ts.isCallExpression(node)) {
            calls.push({
                callee: node.expression.getText(sf).trim(),
                argsText: node.arguments.map((a) => a.getText(sf).trim()),
                pos: node.getStart(sf),
            });
        }
        ts.forEachChild(node, visit);
    }
    visit(sf);
    return { imports, calls };
}

function makeVideoRow(index, overrides = {}) {
    const id = `${String(index).padStart(3, '0')}45678901`.slice(0, 11);
    const checkedAt = new Date(Date.now() - 60_000).toISOString();
    return {
        id,
        youtube_video_id: id,
        source_id: 'HCL',
        source_name: 'Hustler Casino Live',
        title: `Daniel Negreanu High Stakes Poker Hand ${index}`,
        type: 'cash',
        duration: '18:30',
        views_count: 15000 + index,
        published_at: '2026-10-15T12:00:00.000Z',
        scraped_at: '2026-10-15T12:05:00.000Z',
        availability_status: 'verified',
        embeddable: true,
        availability_checked_at: checkedAt,
        tags: ['Daniel Negreanu'],
        ...overrides,
    };
}

function makeNewsRow(index, overrides = {}) {
    const id = `55555555-5555-4555-8555-${String(index).padStart(12, '0')}`;
    return {
        id,
        title: `WSOP High Roller Final Table Report ${index}`,
        slug: `wsop-high-roller-${index}`,
        excerpt: `Concise excerpt for poker story ${index}.`,
        summary: `Detailed summary for poker story ${index}.`,
        content: 'Full scraped body '.repeat(120),
        image_url: `https://cdn.smarter.poker/news-${index}.webp`,
        category: 'tournament',
        tags: ['timed', 'WSOP'],
        read_time: 4,
        views: 100 + index,
        author_name: 'Staff Desk',
        source_name: 'PokerNews',
        source_url: `https://pokernews.example/story-${index}`,
        source_box: 'pokernews',
        is_featured: false,
        is_published: true,
        published_at: new Date(Date.UTC(2026, 11, 20, 12, 0, 0) - index * 60_000).toISOString(),
        updated_at: new Date(Date.UTC(2026, 11, 20, 12, 5, 0) - index * 60_000).toISOString(),
        ...overrides,
    };
}

function createTrackedDb({
    sources = [
        {
            id: HCL_UUID,
            name: 'Hustler Casino Live',
            kind: 'youtube_channel',
            provider: 'youtube',
            ingestion_mode: 'creator_uploads',
            handle: '@HustlerCasinoLive',
            provider_source_id: 'UCQe7wB0o_cZgv1miyYB9TMA',
            attribution_url: 'https://www.youtube.com/@HustlerCasinoLive',
            ingest_topic: 'poker',
            is_active: true,
            lifecycle_status: 'active',
        },
    ],
    aliases = [{ source_key: 'HCL', source_id: HCL_UUID }],
    catalogRows = [],
    newsRows = [],
    followsRows = [],
} = {}) {
    const tables = {
        content_sources: sources.map((r) => ({ ...r })),
        video_library_channel_aliases: aliases.map((r) => ({ ...r })),
        video_library_public_catalog: catalogRows.map((r) => ({ ...r })),
        poker_news: newsRows.map((r) => ({ ...r })),
        video_library_channel_follows: followsRows.map((r) => ({ ...r })),
    };
    const stats = {
        tables: {},
        selectCalls: [],
        rpcs: [],
    };
    const gates = {};
    const faults = {};

    const db = {
        from(table) {
            let selectCols = '*';
            let selectOpts = null;
            let rangeBounds = null;
            let limitN = null;
            const filters = [];
            const q = {
                select(cols = '*', opts = null) {
                    selectCols = cols;
                    selectOpts = opts;
                    return q;
                },
                eq(col, val) {
                    filters.push((r) => r[col] === val);
                    return q;
                },
                neq(col, val) {
                    filters.push((r) => r[col] !== val);
                    return q;
                },
                in(col, vals) {
                    const set = new Set(vals);
                    filters.push((r) => set.has(r[col]));
                    return q;
                },
                not(col, op, val) {
                    if (op === 'in' && typeof val === 'string') {
                        const set = new Set(val.replace(/^\(|\)$/g, '').split(',').map((s) => s.trim()).filter(Boolean));
                        filters.push((r) => !set.has(r[col]));
                    }
                    return q;
                },
                or() { return q; },
                is(col, val) {
                    filters.push((r) => (r[col] ?? null) === val);
                    return q;
                },
                order() { return q; },
                limit(n) { limitN = n; return q; },
                range(from, to) { rangeBounds = [from, to]; return q; },
                abortSignal() { return q; },
                async maybeSingle() {
                    const res = await q;
                    return { data: res.data?.[0] || null, error: res.error };
                },
                then(resolve, reject) {
                    stats.tables[table] = (stats.tables[table] || 0) + 1;
                    const countExact = selectOpts?.count === 'exact';
                    const headOnly = selectOpts?.head === true;
                    stats.selectCalls.push({ table, selectCols, countExact, headOnly, rangeBounds });
                    const run = async () => {
                        if (gates[table]) await gates[table];
                        const fault = faults[table];
                        if (fault instanceof Error) throw fault;
                        if (fault) return { data: null, count: null, error: fault };
                        let matched = (tables[table] || []).filter((r) => filters.every((fn) => fn(r)));
                        const totalMatched = matched.length;
                        if (rangeBounds) {
                            matched = matched.slice(rangeBounds[0], rangeBounds[1] + 1);
                        } else if (Number.isFinite(limitN)) {
                            matched = matched.slice(0, limitN);
                        }
                        return {
                            data: headOnly ? null : matched.map((r) => ({ ...r })),
                            count: countExact ? totalMatched : null,
                            error: null,
                        };
                    };
                    return run().then(resolve, reject);
                },
            };
            return q;
        },
        async rpc(name, args) {
            stats.rpcs.push({ name, args });
            return { data: { following: Boolean(args?.p_following), notificationsEnabled: Boolean(args?.p_notifications_enabled) }, error: null };
        },
    };
    return { db, tables, stats, gates, faults };
}

function compileVmModule(relPath, customRequire, extraGlobals = {}) {
    const src = read(relPath);
    const compiled = ts.transpileModule(src, {
        fileName: path.basename(relPath).replace(/\.mjs$/, '.js'),
        compilerOptions: {
            jsx: ts.JsxEmit.React,
            module: ts.ModuleKind.CommonJS,
            target: ts.ScriptTarget.ES2022,
            esModuleInterop: true,
        },
    }).outputText;
    const mod = { exports: {} };
    vm.runInNewContext(compiled, {
        exports: mod.exports,
        module: mod,
        require: customRequire,
        process: {
            env: {
                SUPABASE_URL: 'https://pokeriq-wave4-law.supabase.co',
                NEXT_PUBLIC_SUPABASE_URL: 'https://pokeriq-wave4-law.supabase.co',
                NEXT_PUBLIC_SUPABASE_ANON_KEY: 'wave4-anon-fixture',
                SUPABASE_SERVICE_ROLE_KEY: 'wave4-service-role-fixture',
            },
        },
        console: { log() {}, warn() {}, error() {}, debug() {} },
        Date,
        WeakMap,
        WeakRef,
        Map,
        Set,
        Promise,
        AbortController,
        setTimeout,
        clearTimeout,
        URL,
        URLSearchParams,
        JSON,
        Math,
        Number,
        String,
        Boolean,
        Array,
        Object,
        RegExp,
        Error,
        TypeError,
        parseInt,
        isNaN,
        ...extraGlobals,
    });
    return mod.exports;
}

function mockRes() {
    const headers = {};
    return {
        statusCode: 200,
        headers,
        headersSent: false,
        payload: null,
        setHeader(k, v) { headers[k] = v; },
        getHeader(k) { return headers[k]; },
        status(code) { this.statusCode = code; return this; },
        json(body) { this.payload = body; this.headersSent = true; return this; },
        end() { this.headersSent = true; return this; },
    };
}

test('LAW 1: pages/api/social/pages/index.js selects linked_entity_id in PUT and DELETE before calling invalidateMessengerClubMetadataCache, detaching pre-mutation in-flight club reads', async () => {
    const { src, sf } = parseAst('pages/api/social/pages/index.js');
    const putStart = src.indexOf("req.method === 'PUT'");
    const deleteStart = src.indexOf("req.method === 'DELETE'");
    assert.ok(putStart > 0 && deleteStart > putStart, 'PUT and DELETE branches must exist');

    const putSlice = src.slice(putStart, deleteStart);
    const deleteSlice = src.slice(deleteStart);

    // AST check on PUT & DELETE social_pages .select(...) and invalidateMessengerClubMetadataCache([...])
    const { calls } = collectAstInfo(sf);
    const selectCallsInPut = calls.filter(
        (c) => c.pos >= putStart && c.pos < deleteStart && c.callee.endsWith('.select') && c.argsText[0]?.includes('owner_id'),
    );
    assert.equal(selectCallsInPut.length, 1, 'PUT must have existing social_pages .select(owner_id, ...)');
    assert.match(
        selectCallsInPut[0].argsText[0],
        /\blinked_entity_id\b/,
        'PUT existing .select(...) must include linked_entity_id',
    );

    const invalidateInPut = calls.filter(
        (c) => c.pos >= putStart && c.pos < deleteStart && c.callee === 'invalidateMessengerClubMetadataCache',
    );
    assert.equal(invalidateInPut.length, 1, 'PUT must call invalidateMessengerClubMetadataCache');
    assert.match(
        invalidateInPut[0].argsText[0],
        /existing\?\.linked_entity_id/,
        'PUT invalidateMessengerClubMetadataCache must include existing?.linked_entity_id',
    );
    assert.match(putSlice, /data\?\.linked_entity_id/);

    const selectCallsInDelete = calls.filter(
        (c) => c.pos >= deleteStart && c.callee.endsWith('.select') && c.argsText[0]?.includes('owner_id'),
    );
    assert.equal(selectCallsInDelete.length, 1, 'DELETE must have existing social_pages .select(owner_id, ...)');
    assert.match(
        selectCallsInDelete[0].argsText[0],
        /\blinked_entity_id\b/,
        'DELETE existing .select(...) must include linked_entity_id',
    );

    const invalidateInDelete = calls.filter(
        (c) => c.pos >= deleteStart && c.callee === 'invalidateMessengerClubMetadataCache',
    );
    assert.equal(invalidateInDelete.length, 1, 'DELETE must call invalidateMessengerClubMetadataCache');
    assert.match(
        invalidateInDelete[0].argsText[0],
        /existing\?\.linked_entity_id/,
        'DELETE invalidateMessengerClubMetadataCache must include existing?.linked_entity_id',
    );
    assert.ok(deleteSlice.includes('linked_entity_id'));

    // Behavioral proof: when socialPagesByClub is mid-flight (before clubIdByPageId is populated),
    // passing [pageId, existing.linked_entity_id] detaches the pre-delete read so stale page data cannot land in L1!
    clubMetadataCacheMod.clearMessengerClubMetadataCacheForTests();
    const fakeDb = { supabaseUrl: 'https://wave4-coherency.supabase.co' };
    let releasePageQuery;
    const gate = new Promise((r) => { releasePageQuery = r; });
    let deletedInDb = false;

    const staleFlight = clubMetadataCacheMod.loadCachedMessengerClubAndPageMetadata(fakeDb, [CLUB_UUID], {
        fetchClubsByIds: async () => [{ id: CLUB_UUID, name: 'Kings Club', avatar_url: null, owner_id: USER_UUID }],
        fetchSocialPagesByClubIds: async () => {
            const snapshot = deletedInDb
                ? []
                : [{ id: PAGE_UUID, name: 'Pre-Delete Stale Page', avatar_url: null, linked_entity_id: CLUB_UUID, linked_entity_type: 'club' }];
            await gate;
            return snapshot;
        },
    });
    await new Promise((r) => setImmediate(r));

    // Concurrent DELETE mutates DB and invalidates with [PAGE_UUID, existing.linked_entity_id (CLUB_UUID)]
    deletedInDb = true;
    clubMetadataCacheMod.invalidateMessengerClubMetadataCache([PAGE_UUID, CLUB_UUID]);

    releasePageQuery();
    await staleFlight;

    const postDeleteRead = await clubMetadataCacheMod.loadCachedMessengerClubAndPageMetadata(fakeDb, [CLUB_UUID], {
        fetchClubsByIds: async () => [{ id: CLUB_UUID, name: 'Kings Club', avatar_url: null, owner_id: USER_UUID }],
        fetchSocialPagesByClubIds: async () => [],
    });
    assert.equal(
        postDeleteRead.socialPagesByClubId.get(CLUB_UUID),
        null,
        'in-flight pre-delete social_pages read must not poison L1 cache when existing.linked_entity_id is passed',
    );
    clubMetadataCacheMod.clearMessengerClubMetadataCacheForTests();
});

test('LAW 2: Static AST enforcement that all 5 Video Library mutation routes import and call invalidateVideoLibraryCatalogCache (and channel registry invalidation where sources/rights mutate)', () => {
    const expectations = [
        {
            file: 'pages/api/admin/video-sources.js',
            minCatalogCalls: 2, // POST + PATCH
            minChannelCalls: 2, // POST + PATCH
        },
        {
            file: 'pages/api/youtube/report-embed-failure.js',
            minCatalogCalls: 1, // confirmed block verdict
            minChannelCalls: 0,
        },
        {
            file: 'pages/api/video-rights/moderation.js',
            minCatalogCalls: 1, // post-RPC
            minChannelCalls: 1, // post-RPC
        },
        {
            file: 'pages/api/admin/video-editorial.js',
            minCatalogCalls: 1, // post fn_apply_video_editorial_action
            minChannelCalls: 0,
        },
        {
            file: 'pages/api/video/tag.js',
            minCatalogCalls: 2, // POST single-video + GET batch when processed > 0
            minChannelCalls: 0,
        },
    ];

    for (const exp of expectations) {
        const { sf } = parseAst(exp.file);
        const { imports, calls } = collectAstInfo(sf);

        const importsCatalogInvalidator = imports.some((i) => i.names.includes('invalidateVideoLibraryCatalogCache'));
        assert.equal(
            importsCatalogInvalidator,
            true,
            `${exp.file} must import invalidateVideoLibraryCatalogCache`,
        );

        const catalogCalls = calls.filter((c) => c.callee === 'invalidateVideoLibraryCatalogCache');
        assert.ok(
            catalogCalls.length >= exp.minCatalogCalls,
            `${exp.file} must call invalidateVideoLibraryCatalogCache() at least ${exp.minCatalogCalls} time(s), found ${catalogCalls.length}`,
        );

        if (exp.minChannelCalls > 0) {
            const importsChannelInvalidator = imports.some((i) => i.names.includes('invalidateVideoLibraryChannelRegistryCache'));
            assert.equal(
                importsChannelInvalidator,
                true,
                `${exp.file} must import invalidateVideoLibraryChannelRegistryCache`,
            );
            const channelCalls = calls.filter((c) => c.callee === 'invalidateVideoLibraryChannelRegistryCache');
            assert.ok(
                channelCalls.length >= exp.minChannelCalls,
                `${exp.file} must call invalidateVideoLibraryChannelRegistryCache() at least ${exp.minChannelCalls} time(s), found ${channelCalls.length}`,
            );
        }
    }
});

test('LAW 3: channel-follow.js, live.js, and pages/hub/video-library/channels/index.js use resolveVideoLibraryChannel and execute 0 video_library_public_catalog queries', async () => {
    for (const rel of [
        'pages/api/video-library/channel-follow.js',
        'pages/api/video-library/live.js',
        'pages/hub/video-library/channels/index.js',
    ]) {
        const src = read(rel);
        assert.match(src, /\bresolveVideoLibraryChannel\b/, `${rel} must use resolveVideoLibraryChannel`);
        assert.doesNotMatch(src, /\bloadVideoLibraryChannels\b/, `${rel} must NEVER call loadVideoLibraryChannels`);
    }

    const rig = createTrackedDb({
        catalogRows: [makeVideoRow(1), makeVideoRow(2)],
        followsRows: [{ user_id: USER_UUID, source_id: HCL_UUID, notifications_enabled: true }],
    });

    const channelsMod = compileVmModule('src/lib/server/videoLibraryChannels.js', (spec) => {
        if (spec.endsWith('supabaseServerClient')) return { createClient: () => rig.db };
        if (spec.endsWith('videoLibraryAvailability')) return availabilityMod;
        if (spec.endsWith('videoLibraryCuration.mjs')) return curationMod;
        if (spec.endsWith('videoLibraryWatch.mjs')) return watchMod;
        if (spec.endsWith('videoLibraryCompatibility')) return compatibilityMod;
        if (spec.endsWith('videoLibraryChannels.mjs')) return channelPureMod;
        if (spec.endsWith('videoLibraryCatalogCache.mjs')) return catalogCacheMod;
        throw new Error(`Unexpected import in videoLibraryChannels.js: ${spec}`);
    });

    // 1. Execute channel-follow.js GET & POST
    const followMod = compileVmModule('pages/api/video-library/channel-follow.js', (spec) => {
        if (spec.endsWith('supabaseServerClient')) return { createClient: () => rig.db };
        if (spec.endsWith('serverAuth')) return { getServerUserWithFallback: async () => ({ user: { id: USER_UUID } }) };
        if (spec.endsWith('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } };
        if (spec.endsWith('videoLibraryChannels')) return channelsMod;
        throw new Error(`Unexpected import in channel-follow.js: ${spec}`);
    });

    const getFollowRes = mockRes();
    await followMod.default(
        { method: 'GET', headers: { authorization: 'Bearer test-jwt' }, query: { channelId: 'HCL' } },
        getFollowRes,
    );
    assert.equal(getFollowRes.statusCode, 200);
    assert.equal(getFollowRes.payload?.channelId, HCL_UUID);

    const postFollowRes = mockRes();
    await followMod.default(
        {
            method: 'POST',
            headers: { authorization: 'Bearer test-jwt' },
            body: { channelId: 'HCL', following: true, notificationsEnabled: false },
        },
        postFollowRes,
    );
    assert.equal(postFollowRes.statusCode, 200);

    // 2. Execute live.js GET (single channel + featured)
    const liveMod = compileVmModule('pages/api/video-library/live.js', (spec) => {
        if (spec.endsWith('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {} } };
        if (spec.endsWith('videoLibraryChannels')) return channelsMod;
        if (spec.endsWith('videoLibraryLive.mjs')) {
            return {
                LIVE_CACHE_MS: 60_000,
                checkLiveChannels: async (chs) => ({ live: [], checkedCount: chs.length }),
            };
        }
        throw new Error(`Unexpected import in live.js: ${spec}`);
    });

    const liveChannelRes = mockRes();
    await liveMod.default({ method: 'GET', query: { channelId: 'HCL' } }, liveChannelRes);
    assert.equal(liveChannelRes.statusCode, 200);
    assert.equal(liveChannelRes.payload?.checkedCount, 1);

    const liveFeaturedRes = mockRes();
    await liveMod.default({ method: 'GET', query: {} }, liveFeaturedRes);
    assert.equal(liveFeaturedRes.statusCode, 200);

    assert.equal(
        rig.stats.tables.video_library_public_catalog || 0,
        0,
        'channel-follow.js and live.js must execute ZERO video_library_public_catalog queries',
    );
});

test('LAW 4A: Singleton supabaseServerClient enforcement + videoArchiveServer 60s single-flight L1 snapshot coalescing, invalidation, mock bypass, and loadVideoLibraryChannels / loadVideoLibraryPlayer 30s L1 cache', async (t) => {
    for (const rel of [
        'pages/hub/video-library/watch/[videoId]/[[...slug]].js',
        'src/lib/seo/videoArchiveServer.mjs',
        'pages/sitemap-videos.xml.js',
        'src/lib/seo/newsArchiveServer.mjs',
    ]) {
        const src = read(rel);
        assert.doesNotMatch(
            src,
            /@supabase\/supabase-js/,
            `${rel} must use singleton supabaseServerClient instead of raw @supabase/supabase-js`,
        );
        assert.match(src, /supabaseServerClient/, `${rel} must reference supabaseServerClient`);
    }

    let nowMs = 1_760_000_000_000;
    const realDateNow = Date.now;
    Date.now = () => nowMs;
    t.after(() => {
        Date.now = realDateNow;
        catalogCacheMod.invalidateVideoLibraryCatalogCache();
    });

    const archiveRows = Array.from({ length: 130 }, (_, idx) => makeVideoRow(idx + 1));
    const rig = createTrackedDb({ catalogRows: archiveRows });
    let clientCreations = 0;

    const cardsMod = compileVmModule('src/lib/videoLibraryCards.js', (spec) => {
        if (spec.endsWith('videoLibraryCompatibility')) return compatibilityMod;
        if (spec.endsWith('videoLibraryChannels.mjs')) return channelPureMod;
        if (spec.endsWith('videoLibraryWatch.mjs')) return watchMod;
        throw new Error(`Unexpected import in videoLibraryCards.js: ${spec}`);
    });
    const archiveMod = compileVmModule('src/lib/seo/videoArchiveServer.mjs', (spec) => {
        if (spec.endsWith('supabaseServerClient.js') || spec.endsWith('supabaseServerClient')) {
            return {
                createClient: () => {
                    clientCreations += 1;
                    return rig.db;
                },
            };
        }
        if (spec.endsWith('videoLibraryCuration.mjs')) return curationMod;
        if (spec.endsWith('videoLibraryWatch.mjs')) return watchMod;
        if (spec.endsWith('videoLibraryAvailability.js') || spec.endsWith('videoLibraryAvailability')) return availabilityMod;
        if (spec.endsWith('videoLibraryCards.js') || spec.endsWith('videoLibraryCards')) return cardsMod;
        if (spec.endsWith('videoLibraryCatalogCache.mjs')) return catalogCacheMod;
        throw new Error(`Unexpected import in videoArchiveServer.mjs: ${spec}`);
    });

    catalogCacheMod.invalidateVideoLibraryCatalogCache();

    // 1. Concurrent crawler burst across /archive, /archive/2, /archive/3 shares ONE catalog scan and ONE singleton client
    let releaseArchive;
    rig.gates.video_library_public_catalog = new Promise((r) => { releaseArchive = r; });

    const burst = [1, 2, 3, 1, 2, 3, 1, 2, 3].map((page) =>
        archiveMod.fetchVideoArchivePage({ page, pageSize: 50 }),
    );
    await new Promise((r) => setImmediate(r));
    releaseArchive();
    rig.gates.video_library_public_catalog = null;
    const burstResults = await Promise.all(burst);

    assert.equal(clientCreations, 1, 'videoArchiveServer must allocate singleton supabaseServerClient once');
    assert.equal(
        rig.stats.tables.video_library_public_catalog,
        1,
        '9 concurrent archive page loads across pages 1..3 must coalesce into 1 catalog scan',
    );
    assert.equal(burstResults[0].status, 200);
    assert.equal(burstResults[0].videos.length, 50);
    assert.equal(burstResults[1].videos.length, 50);
    assert.equal(burstResults[2].videos.length, 30);

    // Defensive clone + 60s TTL hit
    burstResults[0].videos[0].title = 'CORRUPTED_ARCHIVE_TITLE';
    nowMs += 59_000;
    const cachedPage1 = await archiveMod.fetchVideoArchivePage({ page: 1, pageSize: 50 });
    assert.equal(rig.stats.tables.video_library_public_catalog, 1, 'within 60s TTL makes 0 catalog scans');
    assert.notEqual(cachedPage1.videos[0].title, 'CORRUPTED_ARCHIVE_TITLE', 'archive videos must be defensively cloned');

    // Injected custom `supabase` mock MUST bypass L1 cache!
    const customRig = createTrackedDb({ catalogRows: [makeVideoRow(999, { title: 'Injected Mock Video Hand' })] });
    const customRes = await archiveMod.fetchVideoArchivePage({ page: 1, pageSize: 50, supabase: customRig.db });
    assert.equal(customRes.status, 200);
    assert.equal(customRes.totalCount, 1);
    assert.equal(customRig.stats.tables.video_library_public_catalog, 1, 'injected supabase mock must bypass L1 cache');

    // invalidateVideoLibraryCatalogCache() immediately invalidates videoArchiveServer snapshot!
    rig.tables.video_library_public_catalog.push(makeVideoRow(131));
    catalogCacheMod.invalidateVideoLibraryCatalogCache();
    const afterInvalidate = await archiveMod.fetchVideoArchivePage({ page: 3, pageSize: 50 });
    assert.equal(afterInvalidate.totalCount, 131);
    assert.equal(rig.stats.tables.video_library_public_catalog, 2, 'invalidation forces fresh archive scan');

    // 2. loadVideoLibraryChannels + channels.js Cache-Control + loadVideoLibraryPlayer 30s L1 coalescing
    const chRig = createTrackedDb({ catalogRows: [1, 2, 3, 4].map((i) => makeVideoRow(i)) });
    const channelsServerMod = compileVmModule('src/lib/server/videoLibraryChannels.js', (spec) => {
        if (spec.endsWith('supabaseServerClient')) return { createClient: () => chRig.db };
        if (spec.endsWith('videoLibraryAvailability')) return availabilityMod;
        if (spec.endsWith('videoLibraryCuration.mjs')) return curationMod;
        if (spec.endsWith('videoLibraryWatch.mjs')) return watchMod;
        if (spec.endsWith('videoLibraryCompatibility')) return compatibilityMod;
        if (spec.endsWith('videoLibraryChannels.mjs')) return channelPureMod;
        if (spec.endsWith('videoLibraryCatalogCache.mjs')) return catalogCacheMod;
        throw new Error(`Unexpected import in videoLibraryChannels.js: ${spec}`);
    });
    const playersServerMod = compileVmModule('src/lib/server/videoLibraryPlayers.js', (spec) => {
        if (spec === './videoLibraryChannels') return { channelServerClient: channelsServerMod.channelServerClient };
        if (spec.endsWith('videoLibraryAvailability')) return availabilityMod;
        if (spec.endsWith('videoLibraryCuration.mjs')) return curationMod;
        if (spec.endsWith('videoLibraryWatch.mjs')) return watchMod;
        if (spec.endsWith('videoLibraryPlayers.mjs')) return playerPureMod;
        if (spec.endsWith('videoLibraryCatalogCache.mjs')) return catalogCacheMod;
        throw new Error(`Unexpected import in videoLibraryPlayers.js: ${spec}`);
    });
    const channelsApiMod = compileVmModule('pages/api/video-library/channels.js', (spec) => {
        if (spec.endsWith('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {} } };
        if (spec.endsWith('videoLibraryChannels')) return channelsServerMod;
        throw new Error(`Unexpected import in channels.js: ${spec}`);
    });

    let releaseChCatalog;
    chRig.gates.video_library_public_catalog = new Promise((r) => { releaseChCatalog = r; });
    const chCalls = [1, 2, 3, 4, 5].map(() => {
        const res = mockRes();
        return channelsApiMod.default({ method: 'GET', query: { channelId: 'HCL', limit: '10' } }, res).then(() => res);
    });
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    releaseChCatalog();
    chRig.gates.video_library_public_catalog = null;
    const chResponses = await Promise.all(chCalls);

    assert.equal(chRig.stats.tables.video_library_public_catalog, 1, '5 concurrent channel API reads coalesce to 1 catalog query');
    assert.equal(
        chResponses[0].headers['Cache-Control'],
        'public, s-maxage=60, stale-while-revalidate=300',
        'channels.js must set public edge Cache-Control on HTTP 200',
    );
    const missingChRes = mockRes();
    await channelsApiMod.default({ method: 'GET', query: { channelId: 'NO_SUCH_CHANNEL' } }, missingChRes);
    assert.equal(missingChRes.statusCode, 404);
    assert.equal(missingChRes.headers['Cache-Control'], 'no-store', '404 channel response stays no-store');

    let releasePlCatalog;
    chRig.gates.video_library_public_catalog = new Promise((r) => { releasePlCatalog = r; });
    const plPending = [1, 2, 3, 4].map(() =>
        playersServerMod.loadVideoLibraryPlayer({ playerId: 'daniel-negreanu', limit: 10 }),
    );
    await new Promise((r) => setImmediate(r));
    releasePlCatalog();
    chRig.gates.video_library_public_catalog = null;
    const plResults = await Promise.all(plPending);
    assert.equal(plResults[0].data.length, 4);
    assert.equal(chRig.stats.tables.video_library_public_catalog, 2, '4 concurrent player loads coalesce to 1 catalog query');

    // Invalidation clears both channel and player L1 caches
    catalogCacheMod.invalidateVideoLibraryCatalogCache();
    await playersServerMod.loadVideoLibraryPlayer({ playerId: 'daniel-negreanu', limit: 10 });
    assert.equal(chRig.stats.tables.video_library_public_catalog, 3, 'invalidateVideoLibraryCatalogCache clears player L1 cache');
});

test('LAW 4B: Poker News articles.js & newsArchiveServer.mjs skip { count: "exact" } on page 0 when rows < limit, omit content in newsArchiveServer, coalesce via bounded L1 cache, and wire invalidatePokerNewsCache()', async (t) => {
    const archiveSrc = read('src/lib/seo/newsArchiveServer.mjs');
    assert.doesNotMatch(
        archiveSrc,
        /\.select\([^)]*\bcontent\b/,
        'newsArchiveServer.mjs must NOT project full scraped content column',
    );
    assert.match(archiveSrc, /\bexcerpt\b/, 'newsArchiveServer.mjs must project excerpt');

    for (const mutRoute of [
        'pages/api/news/cleanup-google.js',
        'pages/api/news/fix-images.js',
        'pages/api/news/refetch-images.js',
        'pages/api/news/remove-picture.js',
    ]) {
        const { sf } = parseAst(mutRoute);
        const { imports, calls } = collectAstInfo(sf);
        assert.ok(
            imports.some((i) => i.names.includes('invalidatePokerNewsCache')),
            `${mutRoute} must import invalidatePokerNewsCache`,
        );
        assert.ok(
            calls.some((c) => c.callee === 'invalidatePokerNewsCache'),
            `${mutRoute} must call invalidatePokerNewsCache()`,
        );
    }

    let nowMs = 1_770_000_000_000;
    const realDateNow = Date.now;
    Date.now = () => nowMs;

    let pokerNewsCacheMod = {};
    const cacheAbs = path.join(ROOT, 'src/lib/news/pokerNewsCache.mjs');
    if (fs.existsSync(cacheAbs)) {
        pokerNewsCacheMod = await import('../src/lib/news/pokerNewsCache.mjs');
    }

    t.after(() => {
        Date.now = realDateNow;
        pokerNewsCacheMod.invalidatePokerNewsCache?.();
    });

    // 1. Page 0 with 4 rows (< limit=10) skips { count: 'exact' } in BOTH articles.js and newsArchiveServer.mjs!
    const rigFew = createTrackedDb({
        newsRows: [1, 2, 3, 4].map((i) => makeNewsRow(i)),
    });
    const articlesMod = compileVmModule('pages/api/news/articles.js', (spec) => {
        if (spec.endsWith('serviceRoleKey')) {
            return { requireServiceRoleKey: () => 'wave4-key', sendServiceKeyMissing: () => false };
        }
        if (spec.endsWith('supabaseServerClient')) return { createClient: () => rigFew.db };
        if (spec.endsWith('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { write: {} } };
        if (spec.endsWith('apiErrorHandler')) return { reportApiError: () => {} };
        if (spec.endsWith('editorialCleaners.mjs')) return editorialCleanersMod;
        if (spec.endsWith('storyDesk.mjs')) return storyDeskMod;
        if (spec.endsWith('weeklyWireEngine.mjs')) return weeklyWireEngineMod;
        if (spec.endsWith('pokerNewsCache.mjs')) return pokerNewsCacheMod;
        throw new Error(`Unexpected import in articles.js: ${spec}`);
    });
    assert.equal(typeof articlesMod.invalidatePokerNewsCache, 'function', 'articles.js must export invalidatePokerNewsCache');
    articlesMod.invalidatePokerNewsCache();

    let releaseNews;
    rigFew.gates.poker_news = new Promise((r) => { releaseNews = r; });
    const concurrentRes = Array.from({ length: 8 }, () => mockRes());
    const pendingGets = concurrentRes.map((res) =>
        articlesMod.default({ method: 'GET', query: { limit: '10', offset: '0' } }, res),
    );
    await new Promise((r) => setImmediate(r));
    releaseNews();
    rigFew.gates.poker_news = null;
    await Promise.all(pendingGets);

    assert.equal(rigFew.stats.selectCalls.length, 1, '8 concurrent GET /api/news/articles requests coalesce into 1 query');
    assert.equal(
        rigFew.stats.selectCalls[0].countExact,
        false,
        'articles.js offset=0 with rows < limit must NOT run { count: "exact" }',
    );
    assert.equal(concurrentRes[0].statusCode, 200);
    assert.equal(concurrentRes[0].payload?.pagination?.total, 4);
    assert.equal(concurrentRes[0].payload?.pagination?.hasMore, false);

    // Defensive clone + 30s TTL hit + invalidation
    concurrentRes[0].payload.data[0].title = 'MUTATED_NEWS_TITLE';
    nowMs += 25_000;
    const cachedNewsRes = mockRes();
    await articlesMod.default({ method: 'GET', query: { limit: '10', offset: '0' } }, cachedNewsRes);
    assert.equal(rigFew.stats.selectCalls.length, 1, 'within 30s TTL executes 0 poker_news queries');
    assert.notEqual(cachedNewsRes.payload.data[0].title, 'MUTATED_NEWS_TITLE');

    rigFew.tables.poker_news.push(makeNewsRow(5));
    articlesMod.invalidatePokerNewsCache();
    const afterNewsInvalidate = mockRes();
    await articlesMod.default({ method: 'GET', query: { limit: '10', offset: '0' } }, afterNewsInvalidate);
    assert.equal(afterNewsInvalidate.payload.pagination.total, 5);
    assert.equal(rigFew.stats.selectCalls.length, 2);

    // Page 0 when rows.length >= limit triggers head-only exact count
    const rigMany = createTrackedDb({
        newsRows: [1, 2, 3, 4, 5, 6].map((i) => makeNewsRow(i)),
    });
    const articlesManyMod = compileVmModule('pages/api/news/articles.js', (spec) => {
        if (spec.endsWith('serviceRoleKey')) {
            return { requireServiceRoleKey: () => 'wave4-key', sendServiceKeyMissing: () => false };
        }
        if (spec.endsWith('supabaseServerClient')) return { createClient: () => rigMany.db };
        if (spec.endsWith('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { write: {} } };
        if (spec.endsWith('apiErrorHandler')) return { reportApiError: () => {} };
        if (spec.endsWith('editorialCleaners.mjs')) return editorialCleanersMod;
        if (spec.endsWith('storyDesk.mjs')) return storyDeskMod;
        if (spec.endsWith('weeklyWireEngine.mjs')) return weeklyWireEngineMod;
        if (spec.endsWith('pokerNewsCache.mjs')) return pokerNewsCacheMod;
        throw new Error(`Unexpected import in articles.js: ${spec}`);
    });
    articlesManyMod.invalidatePokerNewsCache();
    const resMany = mockRes();
    await articlesManyMod.default({ method: 'GET', query: { limit: '3', offset: '0' } }, resMany);
    assert.equal(rigMany.stats.selectCalls.length, 2);
    assert.equal(rigMany.stats.selectCalls[0].countExact, false);
    assert.equal(rigMany.stats.selectCalls[1].countExact, true);
    assert.equal(rigMany.stats.selectCalls[1].headOnly, true);
    assert.equal(resMany.payload.pagination.total, 6);
    assert.equal(resMany.payload.pagination.hasMore, true);

    // newsArchiveServer.mjs 60s single-flight L1 coalescing + page-0 single-pass count
    const newsArchiveRig = createTrackedDb({
        newsRows: [1, 2, 3].map((i) => makeNewsRow(i, { summary: '', excerpt: `Fallback excerpt ${i}` })),
    });
    const newsArchiveMod = compileVmModule('src/lib/seo/newsArchiveServer.mjs', (spec) => {
        if (spec.endsWith('storyDesk.mjs')) return storyDeskMod;
        if (spec.endsWith('serviceRoleKey.js') || spec.endsWith('serviceRoleKey')) {
            return { serviceRoleKeyOrNull: () => 'wave4-key' };
        }
        if (spec.endsWith('supabaseServerClient.js') || spec.endsWith('supabaseServerClient')) {
            return { createClient: () => newsArchiveRig.db };
        }
        if (spec.endsWith('pokerNewsCache.mjs')) return pokerNewsCacheMod;
        throw new Error(`Unexpected import in newsArchiveServer.mjs: ${spec}`);
    });
    articlesMod.invalidatePokerNewsCache();

    let releaseArchiveNews;
    newsArchiveRig.gates.poker_news = new Promise((r) => { releaseArchiveNews = r; });
    const archivePending = [1, 2, 3, 4].map(() => newsArchiveMod.fetchNewsArchivePage({ page: 1, pageSize: 50 }));
    await new Promise((r) => setImmediate(r));
    releaseArchiveNews();
    newsArchiveRig.gates.poker_news = null;
    const archivePages = await Promise.all(archivePending);

    assert.equal(newsArchiveRig.stats.selectCalls.length, 1, 'concurrent newsArchiveServer page-1 reads coalesce to 1 query');
    assert.equal(newsArchiveRig.stats.selectCalls[0].countExact, false, 'newsArchiveServer page 1 rows < pageSize skips count:exact');
    assert.equal(archivePages[0].articles[0].excerpt, 'Fallback excerpt 1');
});

test('LAW 5: PrivateAlbum.jsx coalesces mount + initial SUBSCRIBED retaining album rows but dismissing private images on hide, and ActivePokerSeatLink.jsx coalesces duplicate initial SUBSCRIBED within 2500ms while reconciling after disconnect', async (t) => {
    // --- A. PrivateAlbum.jsx ---
    {
        const albumCode = esbuild.transformSync(read('src/components/home-games/PrivateAlbum.jsx'), {
            loader: 'jsx',
            format: 'cjs',
        }).code;

        const apiCalls = [];
        let subscribeCb = null;
        const docListeners = new Map();
        const winListeners = new Map();
        const doc = {
            hidden: false,
            addEventListener: (k, fn) => docListeners.set(k, fn),
            removeEventListener: (k) => docListeners.delete(k),
        };
        const win = {
            addEventListener: (k, fn) => winListeners.set(k, fn),
            removeEventListener: (k) => winListeners.delete(k),
            confirm: () => true,
        };
        const fakeSupabase = {
            channel() {
                const ch = {
                    on() { return ch; },
                    subscribe(cb) {
                        subscribeCb = cb;
                        if (cb) cb('SUBSCRIBED');
                        return ch;
                    },
                };
                return ch;
            },
            removeChannel() {},
        };

        const mod = { exports: {} };
        vm.runInNewContext(albumCode, {
            React,
            require: (spec) => {
                if (spec === 'react') return React;
                if (spec.endsWith('authUtils')) return { getAccessToken: () => 'member-jwt' };
                if (spec.endsWith('supabase')) return { supabase: fakeSupabase };
                if (spec.endsWith('memberPrivacy.mjs')) return memberPrivacy;
                if (spec.endsWith('keepLastRead.mjs')) return keepLastRead;
                return require(spec);
            },
            module: mod,
            exports: mod.exports,
            window: win,
            document: doc,
            navigator: { onLine: true },
            fetch: async (_url, opts) => {
                const body = JSON.parse(opts.body);
                apiCalls.push(body.action);
                if (body.action === 'list') {
                    return {
                        ok: true,
                        json: async () => ({
                            ok: true,
                            photos: [{ id: 'p1', album: 'Friday', caption: 'Royal Flush Pot', author: 'Dan', created: '2026-12-20T00:00:00Z', remove: false }],
                            anniversaries: [],
                            share: true,
                        }),
                    };
                }
                if (body.action === 'read') {
                    return { ok: true, json: async () => ({ ok: true, jpeg: 'QUJD' }) };
                }
                return { ok: true, json: async () => ({ ok: true }) };
            },
            FileReader: class {},
            Promise, Set, Array, Object, JSON, Date, Error,
        });

        let tree;
        await renderer.act(async () => {
            tree = renderer.create(React.createElement(mod.exports.default, { groupId: 'grp-1' }));
            await new Promise((r) => setImmediate(r));
        });
        t.after(() => renderer.act(() => tree.unmount()));

        // 1. Mount + immediate clean SUBSCRIBED must execute 'list' ONCE, not twice!
        assert.deepEqual(apiCalls, ['list'], 'PrivateAlbum mount + initial SUBSCRIBED must fire 1 list request, not 2');

        // Open photo p1 so photo modal/img is mounted
        const viewBtn = tree.root.findAllByType('button').find((b) => b.children.join('') === 'View Photo');
        assert.ok(viewBtn, 'View Photo button must render');
        await renderer.act(async () => {
            await viewBtn.props.onClick();
            await new Promise((r) => setImmediate(r));
        });
        assert.equal(tree.root.findAllByType('img').length, 1, 'opened photo must render <img>');

        // 2. Hide tab: visibilitychange when document.hidden === true must make 0 fetches and retain album rows but clear sensitive image data.
        doc.hidden = true;
        await renderer.act(async () => {
            docListeners.get('visibilitychange')?.();
            await new Promise((r) => setImmediate(r));
        });
        assert.deepEqual(apiCalls, ['list', 'read'], 'hiding tab must fire 0 album list requests');
        assert.equal(tree.root.findAllByType('article').length, 1, 'loaded album articles must NOT be wiped on tab hide');
        assert.equal(tree.root.findAllByType('img').length, 0, 'private image must be cleared on tab hide');

        // 3. Return to visible tab: reconciles with 1 'list' request and requires an explicit click to retrieve the image again
        doc.hidden = false;
        await renderer.act(async () => {
            docListeners.get('visibilitychange')?.();
            await new Promise((r) => setImmediate(r));
        });
        assert.deepEqual(apiCalls, ['list', 'read', 'list'], 'returning to visible tab reconciles once');
        assert.equal(tree.root.findAllByType('img').length, 0, 'a stale private image must not reopen on tab switch');

        // 4. Disconnect -> SUBSCRIBED reconnect reconciles once
        await renderer.act(async () => {
            subscribeCb('CHANNEL_ERROR');
            subscribeCb('SUBSCRIBED');
            await new Promise((r) => setImmediate(r));
        });
        assert.deepEqual(apiCalls, ['list', 'read', 'list', 'list'], 'CHANNEL_ERROR -> SUBSCRIBED reconnect reconciles');
    }

    // --- B. ActivePokerSeatLink.jsx ---
    {
        const seatCode = esbuild.transformSync(read('src/components/ui/ActivePokerSeatLink.jsx'), {
            loader: 'jsx',
            format: 'cjs',
        }).code;

        let nowMs = 1_780_000_000_000;
        const FakeDate = function (...args) {
            return args.length ? new Date(...args) : new Date(nowMs);
        };
        FakeDate.now = () => nowMs;
        FakeDate.parse = Date.parse;
        FakeDate.UTC = Date.UTC;

        let seatQueries = 0;
        let sessionRpcs = 0;
        let statusCb = null;
        const client = {
            from() {
                seatQueries += 1;
                const q = {
                    select: () => q,
                    eq: () => q,
                    is: () => Promise.resolve({
                        data: [{ id: 'occ-1', table_id: 'tbl-1', left_at: null, tables: { name: 'NLH 2/5', lifecycle: 'running' } }],
                        error: null,
                    }),
                };
                return q;
            },
            rpc() {
                sessionRpcs += 1;
                return Promise.resolve({ data: [], error: null });
            },
            auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
            channel() {
                const ch = {
                    on() { return ch; },
                    subscribe(cb) {
                        statusCb = cb;
                        if (cb) cb('SUBSCRIBED');
                        return ch;
                    },
                };
                return ch;
            },
            async removeChannel() {},
        };

        const mod = { exports: {} };
        vm.runInNewContext(seatCode, {
            React,
            require: (spec) => {
                if (spec === 'react') return React;
                if (spec.endsWith('/supabase')) return { supabase: client };
                if (spec.endsWith('/authUtils')) return { getAuthUser: () => Promise.resolve({ id: USER_UUID }) };
                if (spec.endsWith('activePokerSeats.mjs')) return seatsMod;
                if (spec.endsWith('.css')) return { default: { dock: 'dock' } };
                return require(spec);
            },
            module: mod,
            exports: mod.exports,
            window: { location: { assign() {} }, addEventListener() {}, removeEventListener() {} },
            document: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} },
            console: { error() {} },
            setTimeout: () => 1,
            clearTimeout: () => {},
            Date: FakeDate,
            Promise,
            Boolean,
        });

        let tree;
        await renderer.act(async () => {
            tree = renderer.create(React.createElement(mod.exports.default));
            await new Promise((r) => setImmediate(r));
        });
        t.after(() => renderer.act(() => tree.unmount()));

        assert.equal(seatQueries, 1);
        assert.equal(sessionRpcs, 1);

        // Duplicate clean SUBSCRIBED 180ms later (realtime.setAuth during hydration) -> coalesced (0 extra queries!)
        nowMs += 180;
        await renderer.act(async () => {
            statusCb('SUBSCRIBED');
            await new Promise((r) => setImmediate(r));
        });
        assert.equal(seatQueries, 1, 'duplicate clean SUBSCRIBED within <2500ms must NOT fire a 2nd table_seats query');
        assert.equal(sessionRpcs, 1, 'duplicate clean SUBSCRIBED within <2500ms must NOT fire a 2nd fn_lightning_my_sessions RPC');

        // CHANNEL_ERROR -> SUBSCRIBED reconnect (even within <2500ms) -> reconciles!
        nowMs += 200;
        await renderer.act(async () => {
            statusCb('CHANNEL_ERROR');
            statusCb('SUBSCRIBED');
            await new Promise((r) => setImmediate(r));
        });
        assert.equal(seatQueries, 2, 'CHANNEL_ERROR -> SUBSCRIBED reconnect must fire recovery table_seats query');
        assert.equal(sessionRpcs, 2, 'CHANNEL_ERROR -> SUBSCRIBED reconnect must fire recovery fn_lightning_my_sessions RPC');
    }
});
