/**
 * PERMANENT LAW: Video Library Single-Pass Page-0 Pagination, Coalesced Channel Registry,
 * Zero-Catalog Watch-Page Channel Resolution & Bounded L1 Public Catalog Coalescer
 *
 * Root-cause provenance prevented (`PokerIQ-Production` `pg_stat_statements` — 13,317s CPU,
 * 2.67B buffer blocks across 140,593 World Hub calls to `public.video_library_public_catalog`):
 *   1. `baa33e82829` (PR #2386): Watch page (`pages/hub/video-library/watch/[videoId]/[[...slug]].js`)
 *      called `loadVideoLibraryChannels({ channelId: video.source, limit: 1 })` on every SSR watch
 *      request solely to read `resolved?.channel?.path || null`, issuing an uncached `content_sources`
 *      + `video_library_channel_aliases` read AND a throwaway `{ count: 'exact' }` scan of
 *      `video_library_public_catalog` whose `data` and `pagination` were discarded.
 *   2. `3ae958c1b5e` (PR #2364): `src/lib/server/videoLibraryChannels.js` re-queried static
 *      `content_sources` + `video_library_channel_aliases` uncached on every channel/watch request
 *      and passed `{ count: 'exact' }` unconditionally on page 0 even when `rows.length < limit`.
 *   3. `2f398b65efa` (PR #890) & `c0c3ee95e82` (PR #2370): `pages/api/video-library/catalog.js` and
 *      `src/lib/server/videoLibraryPlayers.js` passed `{ count: 'exact' }` unconditionally on page 0
 *      (`offset === 0`) even when `rows.length < limit`, forcing double view evaluation, and public
 *      `/api/video-library/catalog` lacked single-flight coalescing and a short bounded L1 cache.
 */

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
import * as browseMod from '../src/lib/videoLibraryBrowse.mjs';
import * as playerPureMod from '../src/lib/videoLibraryPlayers.mjs';
import * as catalogCacheStaticMod from '../src/lib/videoLibraryCatalogCache.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const HCL_UUID = '11111111-1111-4111-8111-111111111111';
const WSOP_UUID = '22222222-2222-4222-8222-222222222222';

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

/**
 * Realistic PostgREST mock rig that tracks exact query executions, `select`
 * count/head options, gates for single-flight concurrency, and injected faults.
 */
function createVideoDbRig({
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
        {
            id: WSOP_UUID,
            name: 'World Series Of Poker',
            kind: 'youtube_channel',
            provider: 'youtube',
            ingestion_mode: 'creator_uploads',
            handle: '@WSOP',
            provider_source_id: 'UC4ab7c8d9e0f1a2b3c4d5e6',
            attribution_url: 'https://www.youtube.com/@WSOP',
            ingest_topic: 'poker',
            is_active: true,
            lifecycle_status: 'active',
        },
    ],
    aliases = [
        { source_key: 'HCL', source_id: HCL_UUID },
        { source_key: 'WSOP', source_id: WSOP_UUID },
    ],
    catalogRows = [],
} = {}) {
    const tables = {
        content_sources: sources.map((r) => ({ ...r })),
        video_library_channel_aliases: aliases.map((r) => ({ ...r })),
        video_library_public_catalog: catalogRows.map((r) => ({ ...r })),
    };
    const stats = {
        tables: {},
        catalogCalls: [],
        total: 0,
    };
    const gates = {
        content_sources: null,
        video_library_channel_aliases: null,
        video_library_public_catalog: null,
    };
    const faults = {
        content_sources: null,
        video_library_channel_aliases: null,
        video_library_public_catalog: null,
    };

    const db = {
        from(table) {
            let selectCols = '*';
            let selectOptions = null;
            let rangeBounds = null;
            let limitN = null;
            const filters = [];

            const builder = {
                select(cols = '*', opts = null) {
                    selectCols = cols;
                    selectOptions = opts;
                    return builder;
                },
                eq(col, val) {
                    filters.push((row) => row[col] === val);
                    return builder;
                },
                neq(col, val) {
                    filters.push((row) => row[col] !== val);
                    return builder;
                },
                in(col, vals) {
                    const set = new Set(vals);
                    filters.push((row) => set.has(row[col]));
                    return builder;
                },
                not(col, op, val) {
                    if (op === 'in' && typeof val === 'string') {
                        const blocked = new Set(
                            val.replace(/^\(|\)$/g, '').split(',').map((s) => s.trim()).filter(Boolean),
                        );
                        filters.push((row) => !blocked.has(row[col]));
                    }
                    return builder;
                },
                or(expr) {
                    if (typeof expr === 'string' && expr.startsWith('title.ilike.%')) {
                        // Search or player filter: keep matching rows if search term misses
                        const m = /^title\.ilike\.%([^%,]+)%/.exec(expr);
                        if (m && !expr.includes('tags.cs.')) {
                            const needle = m[1].toLowerCase();
                            filters.push((row) =>
                                String(row.title || '').toLowerCase().includes(needle)
                                || String(row.source_name || '').toLowerCase().includes(needle)
                                || String(row.source_id || '').toLowerCase().includes(needle),
                            );
                        }
                    }
                    return builder;
                },
                order() {
                    return builder;
                },
                limit(n) {
                    limitN = n;
                    return builder;
                },
                range(from, to) {
                    rangeBounds = [from, to];
                    return builder;
                },
                abortSignal() {
                    return builder;
                },
                then(resolve, reject) {
                    stats.total += 1;
                    stats.tables[table] = (stats.tables[table] || 0) + 1;
                    // Unconditional `{ count: 'exact' }` with data payload costs 2 scans in PostgreSQL;
                    // count-only `head: true` is recorded separately so tests can verify exact call behavior.
                    const countExact = selectOptions?.count === 'exact';
                    const headOnly = selectOptions?.head === true;
                    if (table === 'video_library_public_catalog') {
                        stats.catalogCalls.push({
                            selectCols,
                            countExact,
                            headOnly,
                            rangeBounds,
                            // Effective PostgreSQL catalog evaluations:
                            // data + count: 'exact' (non-head) evaluates view twice (2);
                            // data-only or head-only evaluates view once (1).
                            pgEvaluations: countExact && !headOnly ? 2 : 1,
                        });
                    }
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
            return builder;
        },
    };

    return { db, tables, stats, gates, faults };
}

function compileServerModule(relPath, customRequire, extraGlobals = {}) {
    const src = read(relPath);
    const compiled = ts.transpileModule(src, {
        fileName: path.basename(relPath),
        compilerOptions: {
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
                SUPABASE_URL: 'https://pokeriq-law-fixture.supabase.co',
                NEXT_PUBLIC_SUPABASE_URL: 'https://pokeriq-law-fixture.supabase.co',
                SUPABASE_SERVICE_ROLE_KEY: 'law-fixture-service-role',
            },
        },
        console: { log() {}, warn() {}, error() {} },
        Date,
        WeakMap,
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
        ...extraGlobals,
    });
    return mod.exports;
}

function loadChannelsServerModule({ createClient, DateGlobal = Date } = {}) {
    return compileServerModule(
        'src/lib/server/videoLibraryChannels.js',
        (spec) => {
            if (spec.endsWith('supabaseServerClient')) return { createClient };
            if (spec.endsWith('videoLibraryAvailability')) return availabilityMod;
            if (spec.endsWith('videoLibraryCuration.mjs')) return curationMod;
            if (spec.endsWith('videoLibraryWatch.mjs')) return watchMod;
            if (spec.endsWith('videoLibraryCompatibility')) return compatibilityMod;
            if (spec.endsWith('videoLibraryChannels.mjs')) return channelPureMod;
            if (spec.endsWith('videoLibraryCatalogCache.mjs')) return catalogCacheStaticMod;
            throw new Error(`Unexpected import in videoLibraryChannels.js: ${spec}`);
        },
        { Date: DateGlobal },
    );
}

function loadPlayersServerModule({ channelServerClient }) {
    return compileServerModule(
        'src/lib/server/videoLibraryPlayers.js',
        (spec) => {
            if (spec === './videoLibraryChannels') return { channelServerClient };
            if (spec.endsWith('videoLibraryAvailability')) return availabilityMod;
            if (spec.endsWith('videoLibraryCuration.mjs')) return curationMod;
            if (spec.endsWith('videoLibraryWatch.mjs')) return watchMod;
            if (spec.endsWith('videoLibraryPlayers.mjs')) return playerPureMod;
            if (spec.endsWith('videoLibraryCatalogCache.mjs')) return catalogCacheStaticMod;
            throw new Error(`Unexpected import in videoLibraryPlayers.js: ${spec}`);
        },
    );
}

async function loadCatalogApiModule({ createClient, DateGlobal = Date } = {}) {
    let cacheMod = {};
    const cacheAbs = path.join(ROOT, 'src/lib/videoLibraryCatalogCache.mjs');
    if (fs.existsSync(cacheAbs)) {
        cacheMod = await import('../src/lib/videoLibraryCatalogCache.mjs');
    }
    const compiled = compileServerModule(
        'pages/api/video-library/catalog.js',
        (spec) => {
            if (spec.endsWith('supabaseServerClient')) return { createClient };
            if (spec.endsWith('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {} } };
            if (spec.endsWith('apiErrorHandler')) return { reportApiError: () => {} };
            if (spec.endsWith('videoLibraryAvailability')) return availabilityMod;
            if (spec.endsWith('videoLibraryCuration.mjs')) return curationMod;
            if (spec.endsWith('videoLibraryWatch.mjs')) return watchMod;
            if (spec.endsWith('videoLibraryBrowse.mjs')) return browseMod;
            if (spec.endsWith('videoLibraryPlayers.mjs')) return playerPureMod;
            if (spec.endsWith('videoLibraryCatalogCache.mjs')) return cacheMod;
            throw new Error(`Unexpected import in catalog.js: ${spec}`);
        },
        { Date: DateGlobal },
    );
    return { handler: compiled.default, cacheMod };
}

function mockRes() {
    const headers = {};
    return {
        statusCode: 200,
        headers,
        payload: null,
        setHeader(k, v) { headers[k] = v; },
        status(code) { this.statusCode = code; return this; },
        json(body) { this.payload = body; return this; },
    };
}

test('LAW 1: resolveVideoLibraryChannel resolves canonical UUIDs, legacy aliases & _SHORTS with 0 catalog queries, coalesces 15 concurrent calls into 1 registry read, isolates WeakMap per db client, never caches errors, and returns defensive clones', async () => {
    let nowMs = Date.now();
    const FakeDate = function (...args) {
        return args.length ? new Date(...args) : new Date(nowMs);
    };
    FakeDate.now = () => nowMs;
    FakeDate.parse = Date.parse;
    FakeDate.UTC = Date.UTC;

    const rig = createVideoDbRig({
        catalogRows: [makeVideoRow(1), makeVideoRow(2)],
    });
    const mod = loadChannelsServerModule({
        createClient: () => rig.db,
        DateGlobal: FakeDate,
    });

    assert.equal(typeof mod.resolveVideoLibraryChannel, 'function', 'resolveVideoLibraryChannel must be exported');
    assert.equal(
        typeof mod.invalidateVideoLibraryChannelRegistryCache,
        'function',
        'invalidateVideoLibraryChannelRegistryCache must be exported',
    );

    // 1. Coalesce 15 concurrent calls across canonical UUID, legacy alias, _SHORTS alias, and unknown key
    let releaseSources;
    let releaseAliases;
    rig.gates.content_sources = new Promise((r) => { releaseSources = r; });
    rig.gates.video_library_channel_aliases = new Promise((r) => { releaseAliases = r; });

    const keys = [
        'HCL', 'hcl', 'HCL_SHORTS', 'hcl_shorts', HCL_UUID,
        'WSOP', 'WSOP_SHORTS', WSOP_UUID, 'UNREGISTERED_SOURCE',
        'HCL', 'HCL_SHORTS', 'WSOP', HCL_UUID, WSOP_UUID, 'HCL',
    ];
    assert.equal(keys.length, 15);
    const pending = keys.map((k) => mod.resolveVideoLibraryChannel(k));
    await new Promise((r) => setImmediate(r));
    releaseSources();
    releaseAliases();
    const results = await Promise.all(pending);

    // ZERO video_library_public_catalog queries!
    assert.equal(
        rig.stats.tables.video_library_public_catalog || 0,
        0,
        'resolveVideoLibraryChannel must execute 0 video_library_public_catalog queries',
    );
    assert.equal(rig.stats.tables.content_sources, 1, '15 concurrent calls must coalesce to 1 content_sources query');
    assert.equal(
        rig.stats.tables.video_library_channel_aliases,
        1,
        '15 concurrent calls must coalesce to 1 video_library_channel_aliases query',
    );

    // Verify canonical paths & alias/_SHORTS resolution
    for (const idx of [0, 1, 2, 3, 4]) {
        assert.equal(results[idx].channel?.id, HCL_UUID);
        assert.equal(results[idx].channel?.path, `/hub/video-library/channels/${HCL_UUID}`);
    }
    for (const idx of [5, 6, 7]) {
        assert.equal(results[idx].channel?.id, WSOP_UUID);
        assert.equal(results[idx].channel?.path, `/hub/video-library/channels/${WSOP_UUID}`);
    }
    assert.equal(results[8].channel, null, 'unregistered channel key resolves to null channel');
    assert.equal(results[8].channels.length, 2);

    // 2. Defensive cloning: mutating returned channel / channels must not corrupt sibling or cached reads
    results[0].channel.name = 'CORRUPTED_NAME';
    results[0].channel.path = '/corrupted';
    results[0].channel.aliases.push('INJECTED_ALIAS');
    results[0].channels.length = 0;

    assert.equal(results[1].channel.name, 'Hustler Casino Live', 'concurrent caller receives defensive clone');
    nowMs += 30_000; // still inside 60_000 ms TTL
    const cached = await mod.resolveVideoLibraryChannel('HCL_SHORTS');
    assert.equal(cached.channel.name, 'Hustler Casino Live', 'cached entry is protected from caller mutation');
    assert.equal(cached.channel.path, `/hub/video-library/channels/${HCL_UUID}`);
    assert.deepEqual(cached.channel.aliases, ['HCL']);
    assert.equal(cached.channels.length, 2);
    assert.equal(rig.stats.tables.content_sources, 1, 'within 60s TTL performs 0 new content_sources queries');
    assert.equal(rig.stats.tables.video_library_channel_aliases, 1, 'within 60s TTL performs 0 new alias queries');

    // 3. Custom `db` client isolation via WeakMap
    const isolatedRig = createVideoDbRig({
        sources: [
            {
                id: WSOP_UUID,
                name: 'Isolated Custom DB WSOP',
                kind: 'youtube_channel',
                provider: 'youtube',
                ingestion_mode: 'creator_uploads',
                is_active: true,
                lifecycle_status: 'active',
            },
        ],
        aliases: [{ source_key: 'WSOP', source_id: WSOP_UUID }],
    });
    const isolatedRes = await mod.resolveVideoLibraryChannel('WSOP', { db: isolatedRig.db });
    assert.equal(isolatedRes.channel?.name, 'Isolated Custom DB WSOP');
    assert.equal(isolatedRig.stats.tables.content_sources, 1);

    // 4. TTL expiry at > 60_000 ms + error non-caching + invalidation
    rig.gates.content_sources = null;
    rig.gates.video_library_channel_aliases = null;
    nowMs += 30_001; // total +60,001 ms -> expired!
    rig.faults.content_sources = { code: '57014', message: 'statement timeout' };
    await assert.rejects(
        () => mod.resolveVideoLibraryChannel('HCL'),
        (err) => err?.message === 'statement timeout',
    );
    rig.faults.content_sources = new Error('socket hang up');
    await assert.rejects(() => mod.resolveVideoLibraryChannel('HCL'), /socket hang up/);
    rig.faults.content_sources = null;

    // Immediate retry (0 ms elapsed) must NOT serve a cached error - it must re-query and succeed!
    const afterFault = await mod.resolveVideoLibraryChannel('HCL');
    assert.equal(afterFault.channel?.id, HCL_UUID);
    assert.equal(rig.stats.tables.content_sources, 4, 'failed refreshes must not be cached');

    // Explicit cache invalidation forces fresh DB read immediately
    rig.tables.content_sources[0].name = 'Hustler Casino Live Renamed';
    mod.invalidateVideoLibraryChannelRegistryCache();
    const afterInvalidate = await mod.resolveVideoLibraryChannel('HCL');
    assert.equal(afterInvalidate.channel?.name, 'Hustler Casino Live Renamed');
    assert.equal(rig.stats.tables.content_sources, 5);
});

test('LAW 2: Watch page SSR calls resolveVideoLibraryChannel(video.source) and NEVER calls loadVideoLibraryChannels', () => {
    const watchSrc = read('pages/hub/video-library/watch/[videoId]/[[...slug]].js');
    assert.match(
        watchSrc,
        /resolveVideoLibraryChannel\(\s*video\.source\s*\)/,
        'Watch page must resolve channelHref via resolveVideoLibraryChannel(video.source)',
    );
    assert.doesNotMatch(
        watchSrc,
        /loadVideoLibraryChannels/,
        'Watch page must NEVER call loadVideoLibraryChannels (eliminates throwaway video_library_public_catalog count=exact scan)',
    );
    assert.match(watchSrc, /channelHref = resolved\?\.channel\?\.path \|\| null/);
});

test('LAW 3: loadVideoLibraryChannels, loadVideoLibraryPlayer, and /api/video-library/catalog execute 1 catalog query (not 2) on page 0 when rows.length < limit, and compute exact total / hasMore when rows.length === limit or offset > 0', async () => {
    // --- A. loadVideoLibraryChannels ---
    {
        // Case A1: offset=0, limit=10, 4 matching rows (< limit) -> 1 catalog query (countExact: false)
        const rigFew = createVideoDbRig({
            catalogRows: [1, 2, 3, 4].map((i) => makeVideoRow(i)),
        });
        const modFew = loadChannelsServerModule({ createClient: () => rigFew.db });
        const resFew = await modFew.loadVideoLibraryChannels({ channelId: 'HCL', offset: 0, limit: 10 });
        assert.equal(rigFew.stats.catalogCalls.length, 1, 'channels offset=0 rows<limit must issue 1 catalog query');
        assert.equal(
            rigFew.stats.catalogCalls[0].countExact,
            false,
            'channels page-0 initial query must omit { count: "exact" }',
        );
        assert.equal(rigFew.stats.catalogCalls[0].pgEvaluations, 1);
        assert.equal(resFew.pagination.total, 4);
        assert.equal(resFew.pagination.hasMore, false);

        // Case A2: offset=0, limit=3, 3 matching rows (exact single page: rows.length === limit, total === 3)
        const rigExactPage = createVideoDbRig({
            catalogRows: [1, 2, 3].map((i) => makeVideoRow(i)),
        });
        const modExact = loadChannelsServerModule({ createClient: () => rigExactPage.db });
        const resExact = await modExact.loadVideoLibraryChannels({ channelId: 'HCL', offset: 0, limit: 3 });
        assert.equal(rigExactPage.stats.catalogCalls.length, 2, 'rows.length === limit triggers head count query');
        assert.equal(rigExactPage.stats.catalogCalls[0].countExact, false);
        assert.equal(rigExactPage.stats.catalogCalls[1].countExact, true);
        assert.equal(rigExactPage.stats.catalogCalls[1].headOnly, true);
        assert.equal(resExact.pagination.total, 3);
        assert.equal(resExact.pagination.hasMore, false);

        // Case A3: offset=0, limit=3, 8 matching rows (multi-page: rows.length === limit, total === 8)
        const rigMore = createVideoDbRig({
            catalogRows: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => makeVideoRow(i)),
        });
        const modMore = loadChannelsServerModule({ createClient: () => rigMore.db });
        const resMore = await modMore.loadVideoLibraryChannels({ channelId: 'HCL', offset: 0, limit: 3 });
        assert.equal(resMore.pagination.total, 8);
        assert.equal(resMore.pagination.nextOffset, 3);
        assert.equal(resMore.pagination.hasMore, true);

        // Case A4: offset=3 (> 0), limit=3, 8 matching rows -> preserves exact total & hasMore
        const resPage2 = await modMore.loadVideoLibraryChannels({ channelId: 'HCL', offset: 3, limit: 3 });
        assert.equal(resPage2.pagination.total, 8);
        assert.equal(resPage2.pagination.nextOffset, 6);
        assert.equal(resPage2.pagination.hasMore, true);
    }

    // --- B. loadVideoLibraryPlayer ---
    {
        // Case B1: offset=0, limit=10, 4 matching rows (< limit) -> 1 catalog query (countExact: false)
        const rigFew = createVideoDbRig({
            catalogRows: [1, 2, 3, 4].map((i) => makeVideoRow(i)),
        });
        const modFew = loadPlayersServerModule({ channelServerClient: () => rigFew.db });
        const resFew = await modFew.loadVideoLibraryPlayer({ playerId: 'daniel-negreanu', offset: 0, limit: 10 });
        assert.equal(rigFew.stats.catalogCalls.length, 1, 'players offset=0 rows<limit must issue 1 catalog query');
        assert.equal(
            rigFew.stats.catalogCalls[0].countExact,
            false,
            'players page-0 initial query must omit { count: "exact" }',
        );
        assert.equal(resFew.pagination.hasMore, false);
        assert.equal(resFew.pagination.nextOffset, 4);

        // Case B2: offset=0, limit=3, 3 matching rows -> head count proves hasMore === false
        const rigExact = createVideoDbRig({
            catalogRows: [1, 2, 3].map((i) => makeVideoRow(i)),
        });
        const modExact = loadPlayersServerModule({ channelServerClient: () => rigExact.db });
        const resExact = await modExact.loadVideoLibraryPlayer({ playerId: 'daniel-negreanu', offset: 0, limit: 3 });
        assert.equal(rigExact.stats.catalogCalls.length, 2);
        assert.equal(rigExact.stats.catalogCalls[1].headOnly, true);
        assert.equal(resExact.pagination.hasMore, false);

        // Case B3: offset=0, limit=3, 7 matching rows -> head count proves hasMore === true; offset=3 preserves deep pagination
        const rigMore = createVideoDbRig({
            catalogRows: [1, 2, 3, 4, 5, 6, 7].map((i) => makeVideoRow(i)),
        });
        const modMore = loadPlayersServerModule({ channelServerClient: () => rigMore.db });
        const resMore = await modMore.loadVideoLibraryPlayer({ playerId: 'daniel-negreanu', offset: 0, limit: 3 });
        assert.equal(resMore.pagination.hasMore, true);
        const resDeep = await modMore.loadVideoLibraryPlayer({ playerId: 'daniel-negreanu', offset: 3, limit: 3 });
        assert.equal(resDeep.pagination.offset, 3);
        assert.equal(resDeep.pagination.nextOffset, 6);
        assert.equal(resDeep.pagination.hasMore, true);
    }

    // --- C. /api/video-library/catalog ---
    {
        // Case C1: offset=0, limit=10, 4 matching rows (< limit) -> 1 catalog query (countExact: false)
        const rigFew = createVideoDbRig({
            catalogRows: [1, 2, 3, 4].map((i) => makeVideoRow(i)),
        });
        const { handler, cacheMod } = await loadCatalogApiModule({ createClient: () => rigFew.db });
        cacheMod.invalidateVideoLibraryCatalogCache?.();

        const resFew = mockRes();
        await handler({ method: 'GET', query: { limit: '10', offset: '0' } }, resFew);
        assert.equal(resFew.statusCode, 200);
        assert.equal(rigFew.stats.catalogCalls.length, 1, 'catalog API offset=0 rows<limit must issue 1 query');
        assert.equal(
            rigFew.stats.catalogCalls[0].countExact,
            false,
            'catalog API page-0 initial query must omit { count: "exact" }',
        );
        assert.equal(resFew.payload.pagination.total, 4);
        assert.equal(resFew.payload.pagination.hasMore, false);

        // Case C2: offset=0, limit=3, 3 matching rows (exact single page) -> head count -> total=3, hasMore=false
        cacheMod.invalidateVideoLibraryCatalogCache?.();
        const rigExact = createVideoDbRig({
            catalogRows: [1, 2, 3].map((i) => makeVideoRow(i)),
        });
        const { handler: handlerExact } = await loadCatalogApiModule({ createClient: () => rigExact.db });
        const resExact = mockRes();
        await handlerExact({ method: 'GET', query: { limit: '3', offset: '0' } }, resExact);
        assert.equal(rigExact.stats.catalogCalls.length, 2);
        assert.equal(rigExact.stats.catalogCalls[0].countExact, false);
        assert.equal(rigExact.stats.catalogCalls[1].headOnly, true);
        assert.equal(resExact.payload.pagination.total, 3);
        assert.equal(resExact.payload.pagination.hasMore, false);

        // Case C3: offset=0, limit=3, 9 matching rows -> total=9, hasMore=true; offset=3 -> total=9, hasMore=true
        cacheMod.invalidateVideoLibraryCatalogCache?.();
        const rigMore = createVideoDbRig({
            catalogRows: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => makeVideoRow(i)),
        });
        const { handler: handlerMore } = await loadCatalogApiModule({ createClient: () => rigMore.db });
        const resMore = mockRes();
        await handlerMore({ method: 'GET', query: { limit: '3', offset: '0' } }, resMore);
        assert.equal(resMore.payload.pagination.total, 9);
        assert.equal(resMore.payload.pagination.hasMore, true);

        const resPage2 = mockRes();
        await handlerMore({ method: 'GET', query: { limit: '3', offset: '3' } }, resPage2);
        assert.equal(resPage2.payload.pagination.total, 9);
        assert.equal(resPage2.payload.pagination.nextOffset, 6);
        assert.equal(resPage2.payload.pagination.hasMore, true);
        cacheMod.invalidateVideoLibraryCatalogCache?.();
    }
});

test('LAW 4: /api/video-library/catalog coalesces 15 concurrent identical public requests into 1 DB query, serves within 30s TTL with defensive deep clones, bounds cache at 256 entries, bypasses cache for ids=... personal lookups, and never caches 503 errors', async (t) => {
    let nowMs = Date.now();
    const realDateNow = Date.now;
    Date.now = () => nowMs;
    t.after(() => {
        Date.now = realDateNow;
    });

    const rows = [1, 2, 3, 4].map((i) => makeVideoRow(i));
    const rig = createVideoDbRig({ catalogRows: rows });
    const { handler, cacheMod } = await loadCatalogApiModule({ createClient: () => rig.db });

    assert.equal(
        typeof cacheMod.invalidateVideoLibraryCatalogCache,
        'function',
        'src/lib/videoLibraryCatalogCache.mjs must export invalidateVideoLibraryCatalogCache',
    );
    assert.equal(cacheMod.VIDEO_LIBRARY_CATALOG_CACHE_TTL_MS, 30_000);
    assert.equal(cacheMod.VIDEO_LIBRARY_CATALOG_CACHE_MAX_ENTRIES, 256);
    cacheMod.invalidateVideoLibraryCatalogCache();
    t.after(() => cacheMod.invalidateVideoLibraryCatalogCache?.());

    // 1. Coalesce 15 concurrent equivalent public requests (including default vs explicit ALL/latest) into 1 DB query
    let releaseCatalog;
    rig.gates.video_library_public_catalog = new Promise((r) => { releaseCatalog = r; });

    const responses = Array.from({ length: 15 }, () => mockRes());
    const pending = responses.map((res, idx) =>
        handler(
            {
                method: 'GET',
                query: idx % 2 === 0
                    ? { limit: '10', offset: '0', source: 'ALL', sort: 'latest' }
                    : { limit: '10' },
            },
            res,
        ),
    );
    await new Promise((r) => setImmediate(r));
    releaseCatalog();
    rig.gates.video_library_public_catalog = null;
    await Promise.all(pending);

    assert.equal(
        rig.stats.catalogCalls.length,
        1,
        '15 concurrent identical public catalog requests must coalesce into 1 DB query',
    );
    for (const res of responses) {
        assert.equal(res.statusCode, 200);
        assert.equal(res.payload?.success, true);
        assert.equal(res.payload?.data?.length, 4);
    }

    // 2. Defensive deep clone check + 30s TTL hit (0 DB queries within 30_000 ms)
    responses[0].payload.data[0].title = 'MUTATED_TITLE';
    responses[0].payload.data[0].tags.push('MUTATED_TAG');
    responses[0].payload.pagination.total = 999999;

    nowMs += 29_500; // within 30_000 ms TTL
    const cachedRes = mockRes();
    await handler({ method: 'GET', query: { limit: '10' } }, cachedRes);
    assert.equal(rig.stats.catalogCalls.length, 1, 'request within 30s TTL must execute 0 DB queries');
    assert.notEqual(cachedRes.payload.data[0].title, 'MUTATED_TITLE', 'cached payload must be deep-cloned');
    assert.ok(!cachedRes.payload.data[0].tags.includes('MUTATED_TAG'), 'nested arrays must be deep-cloned');
    assert.equal(cachedRes.payload.pagination.total, 4);

    // 3. Personal saved-library `ids=...` lookups MUST bypass L1 cache on every request
    const savedId = rows[0].youtube_video_id;
    const idsRes1 = mockRes();
    const idsRes2 = mockRes();
    await handler({ method: 'GET', query: { ids: savedId, limit: '10' } }, idsRes1);
    await handler({ method: 'GET', query: { ids: savedId, limit: '10' } }, idsRes2);
    assert.equal(idsRes1.statusCode, 200);
    assert.equal(idsRes2.statusCode, 200);
    assert.equal(
        rig.stats.catalogCalls.length,
        3,
        'personal ids=... requests must bypass L1 cache and query DB live each time',
    );

    // 4. Advance past 30_000 ms TTL -> expired entry re-queries DB; 503 errors are NEVER cached
    nowMs += 1_000; // total +30,500 ms -> expired!
    rig.faults.video_library_public_catalog = { code: '57014', message: 'canceling statement due to statement timeout' };
    const errRes = mockRes();
    await handler({ method: 'GET', query: { limit: '10' } }, errRes);
    assert.equal(errRes.statusCode, 503);
    assert.equal(errRes.headers['Cache-Control'], 'private, no-store');
    const callsAfter503 = rig.stats.catalogCalls.length;

    rig.faults.video_library_public_catalog = null;
    const recoveredRes = mockRes();
    await handler({ method: 'GET', query: { limit: '10' } }, recoveredRes);
    assert.equal(recoveredRes.statusCode, 200);
    assert.equal(rig.stats.catalogCalls.length, callsAfter503 + 1, '503 error must never be cached');

    // 5. Max 256 bounded entries eviction check
    cacheMod.invalidateVideoLibraryCatalogCache();
    for (let i = 0; i < 265; i += 1) {
        const res = mockRes();
        await handler({ method: 'GET', query: { limit: '10', q: `spot_${i}` } }, res);
        assert.equal(res.statusCode, 200);
    }
    assert.ok(
        cacheMod.getVideoLibraryCatalogCacheSize() <= 256,
        `catalog cache size (${cacheMod.getVideoLibraryCatalogCacheSize()}) must never exceed 256 entries`,
    );
});
