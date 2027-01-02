/**
 * PERMANENT LAW: Wave 6 World Hub Forensic Cache Coherency, Sargability,
 * Inverted FK Watch Chapters, Realtime WAL Scoping & Single-Pass Page-0 Counts (2026-12-23)
 *
 * Forensic root-cause provenance prevented:
 *  - WH-0 (`0ac8edade79`, PR #3198): `pages/hub/video-library/watch/[videoId]/[[...slug]].js`
 *    queried `FROM video_enrichment_records INNER JOIN LATERAL video_library_videos`, forcing
 *    PostgreSQL to sequentially scan 29,613 rows (27,540 buffers/call, 1.46B buffers total).
 *    Inverted to drive from `video_library_videos` (`UNIQUE (youtube_video_id)`) embedding
 *    `video_enrichment_records(chapters)` by PK (~6 buffers).
 *  - WH-1 (`0a6421f1f7d` PR #3704 / `31a9a7bfcb9` PR #4530): `pages/api/profile/public.js`
 *    reverted to non-sargable `.ilike('username', escapedUsername)`. Normalized to lowercase
 *    `.eq('username', lookupUsername)` backed by `trg_normalize_username` + `idx_profiles_username`.
 *  - WH-2 (`dc52976d304` PR #4456 & `32aa28cd863` PR #3848): `clubMetadataCache.mjs` missed
 *    mid-flight `invalidateMessengerClubMetadataCache(pageId)` when cold/expired (`clubIdByPageId`
 *    unpopulated until settle), allowing stale pre-mutation social_pages writes into L1 for 30s;
 *    `pages/api/horses/club-arena-admin.js` (`setClubStatus`) omitted `invalidateMessengerClubMetadataCache(clubId)`.
 *  - WH-3 (`0363577bb87` PR #4486 & `7b803815aa5` PR #4506): `loadVideoLibraryChannels` captured
 *    generation AFTER `await resolveVideoLibraryChannel(...)`, caching stale channel metadata under
 *    the post-invalidation generation; `pages/api/video-library/live.js` held an unfenced 45s cache.
 *  - WH-4 (`60469e1e100` PR #4108 / `31a9a7bfcb9` PR #4530 / `af82eef1c8d` PR #3967):
 *    `locationPages.js` lacked `invalidatePokerVenueLocationCache()` across `venue-reports.js`,
 *    `venue-integrity.js`, and `venue-contributions.js`; `pages/api/news/digest.js` (`queue_update`)
 *    inserted into `poker_news` without calling `invalidatePokerNewsCache()`.
 *  - WH-5 (`7b803815aa5` PR #4506 / `dc52976d304` PR #4456): Unfiltered `postgres_changes` WAL
 *    subscriptions in `commander/rewards`, `commander/services`, and `commander/leaderboard/[venueId]`;
 *    unconditional `{ count: 'exact' }` on page-0 (`offset === 0`) in `pages/api/social/pages/index.js`.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { exactEmailPattern } from '../src/lib/security/exactEmailPattern.mjs';
import { describe, it } from 'node:test';

import { stripComments } from '../scripts/ci/lib/rpc-calls.mjs';
import { CREATOR_CHAPTER_SOURCE, creatorChapters } from '../src/lib/videoLibraryChapters.mjs';
import * as availabilityMod from '../src/lib/videoLibraryAvailability.js';
import * as curationMod from '../src/lib/videoLibraryCuration.mjs';
import * as watchMod from '../src/lib/videoLibraryWatch.mjs';
import * as compatibilityMod from '../src/data/videoLibraryCompatibility.js';
import * as channelPureMod from '../src/lib/videoLibraryChannels.mjs';
import * as catalogCacheMod from '../src/lib/videoLibraryCatalogCache.mjs';
import * as clubMetadataCacheMod from '../src/lib/messenger/clubMetadataCache.mjs';
import * as pokerNewsCacheMod from '../src/lib/news/pokerNewsCache.mjs';
import * as clubMembership from '../src/lib/clubMembership.mjs';
import * as privatePageViewer from '../src/lib/social/privatePageViewer.mjs';
import { publicAccents } from '../src/lib/rewards/profileCosmetics.mjs';
import { serviceRoleKeyDoubleFor } from './helpers/service-role-key-double.mjs';
import * as nodeCrypto from 'node:crypto';

const require = createRequire(import.meta.url);
const ts = require('typescript');

function fakeRes() {
  return {
    statusCode: 200,
    headersSent: false,
    headers: {},
    body: undefined,
    setHeader(name, value) { this.headers[String(name).toLowerCase()] = value; return this; },
    getHeader(name) { return this.headers[String(name).toLowerCase()]; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = JSON.parse(JSON.stringify(value ?? null)); this.headersSent = true; return this; },
    send(value) { this.body = value; this.headersSent = true; return this; },
    end(value) { if (value !== undefined) this.body = value; this.headersSent = true; return this; },
  };
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const HCL_UUID = '11111111-1111-4111-8111-111111111111';
const CLUB_1 = '10000000-0000-4000-8000-000000000001';
const CLUB_2 = '10000000-0000-4000-8000-000000000002';
const PAGE_1 = '20000000-0000-4000-8000-000000000001';
const PAGE_2 = '20000000-0000-4000-8000-000000000002';
const USER_1 = '30000000-0000-4000-8000-000000000001';

const VALID_CREATOR_CHAPTERS = [
  { start_seconds: 0, title: 'Intro', source: CREATOR_CHAPTER_SOURCE },
  { start_seconds: 75, title: 'First Hand: AA vs KK', source: CREATOR_CHAPTER_SOURCE },
  { start_seconds: 240, title: 'Turn Check-Raise Breakdown', source: CREATOR_CHAPTER_SOURCE },
  { start_seconds: 600, title: 'Final River Decision', source: CREATOR_CHAPTER_SOURCE },
];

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
        SUPABASE_URL: 'https://pokeriq-wave6-law.supabase.co',
        NEXT_PUBLIC_SUPABASE_URL: 'https://pokeriq-wave6-law.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'wave6-anon-fixture',
        SUPABASE_SERVICE_ROLE_KEY: 'wave6-service-role-fixture',
        CRON_SECRET: 'wave6-cron-secret-fixture',
      },
    },
    console: { log() {}, warn() {}, error() {}, info() {}, debug() {} },
    Date,
    WeakMap,
    WeakRef,
    Map,
    Set,
    Promise,
    AbortController,
    AbortSignal,
    Buffer,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    structuredClone,
    setTimeout,
    clearTimeout,
    setImmediate,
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

describe('LAW: Wave 6 World Hub Forensic Coherency, Sargability, Realtime Scoping & CPU Hygiene', () => {
  it('WH-0: watch page SSR drives chapters lookup from video_library_videos unique youtube_video_id index (zero video_enrichment_records lateral seq scans) and normalizes object/array/null/error shapes', async () => {
    const watchRel = 'pages/hub/video-library/watch/[videoId]/[[...slug]].js';
    const watchSrc = read(watchRel);
    const watchCode = stripComments(watchSrc);

    assert.doesNotMatch(
      watchCode,
      /\.from\(\s*['"]video_enrichment_records['"]\s*\)/,
      'Watch page SSR must NEVER drive from video_enrichment_records (causes 29,613-row lateral seq scan)',
    );
    assert.match(
      watchCode,
      /\.from\(\s*['"]video_library_videos['"]\s*\)[\s\S]*?\.select\(\s*['"]video_enrichment_records\(chapters\)['"]\s*\)[\s\S]*?\.eq\(\s*['"]youtube_video_id['"]\s*,\s*videoId\s*\)/,
      'Watch page SSR must drive from video_library_videos by unique youtube_video_id and embed video_enrichment_records(chapters)',
    );

    // Behavioral execution of getServerSideProps across 1:1 object, 1-element array, null, and DB error shapes
    const videoId = 'dQw4w9WgXcQ';
    const checkedAt = new Date(Date.now() - 30_000).toISOString();
    const catalogRow = {
      id: '99999999-9999-4999-8999-999999999999',
      youtube_video_id: videoId,
      source_id: 'HCL',
      source_name: 'Hustler Casino Live',
      title: 'High Stakes Cash Game Final Table Analysis',
      type: 'cash',
      duration: '25:00',
      views_count: 42000,
      published_at: '2026-11-01T12:00:00.000Z',
      scraped_at: '2026-11-01T12:05:00.000Z',
      availability_status: 'verified',
      embeddable: true,
      availability_checked_at: checkedAt,
      tags: ['Phil Ivey'],
    };

    let chaptersResponse = { data: { video_enrichment_records: { chapters: VALID_CREATOR_CHAPTERS } }, error: null };
    const tableCalls = [];

    const mockDb = {
      from(table) {
        const entry = { table, select: null, eqs: [] };
        tableCalls.push(entry);
        let isSingle = false;
        const builder = {
          select(cols) { entry.select = cols; return builder; },
          eq(col, val) { entry.eqs.push([col, val]); return builder; },
          neq() { return builder; },
          in() { return builder; },
          or() { return builder; },
          order() { return builder; },
          limit() { return builder; },
          maybeSingle() { isSingle = true; return builder; },
          then(resolve, reject) {
            const run = async () => {
              if (table === 'video_enrichment_records') {
                throw new Error('FORBIDDEN: video_enrichment_records must not be queried as driving table');
              }
              if (table === 'video_library_videos') {
                return chaptersResponse;
              }
              if (table === 'video_library_public_catalog') {
                return isSingle ? { data: { ...catalogRow }, error: null } : { data: [], error: null };
              }
              return { data: null, error: null };
            };
            return run().then(resolve, reject);
          },
        };
        return builder;
      },
    };

    const StubComponent = () => null;
    const watchPageMod = compileVmModule(watchRel, (spec) => {
      if (spec === 'react' || spec.startsWith('react/')) return { __esModule: true, default: {}, useCallback() {}, useEffect() {}, useMemo() {}, useRef() {}, useState() {} };
      if (spec === 'next/dynamic') return { __esModule: true, default: () => StubComponent };
      if (spec === 'next/head' || spec === 'next/link') return { __esModule: true, default: StubComponent };
      if (spec === 'next/router') return { useRouter: () => ({ query: {} }) };
      if (spec.endsWith('SEOHead')) return { __esModule: true, default: StubComponent };
      if (spec.endsWith('supabaseServerClient')) return { createClient: () => mockDb };
      if (spec.endsWith('videoLibraryAvailability')) return availabilityMod;
      if (spec.endsWith('videoLibraryCuration.mjs')) return curationMod;
      if (spec.endsWith('videoLibraryChapters.mjs')) return { creatorChapters };
      if (spec.endsWith('videoLibraryWatch.mjs')) return watchMod;
      if (spec.endsWith('videoLibraryChannels.mjs')) return channelPureMod;
      if (spec.endsWith('videoLibraryChannels')) {
        return { resolveVideoLibraryChannel: async () => ({ channel: { path: `/hub/video-library/channels/${HCL_UUID}` } }) };
      }
      if (spec.includes('videoLibraryHelpSteps')) return { VIDEO_LIBRARY_HELP_STEPS: { watch: [] } };
      if (spec.includes('videoLibraryCards')) {
        return {
          formatViewCount: () => '42K',
          getVideoChannel: () => ({ name: 'Hustler Casino Live', logo: '/hcl.webp' }),
          getVideoMetaLine: () => '25m',
        };
      }
      if (spec.includes('hamburgerMenus')) return { getMenuConfig: () => ({}) };
      if (spec.includes('seoFunnelTelemetry')) return { trackSeoFunnelEvent() {} };
      if (spec.includes('useYouTubeErrorManager')) return { useYouTubeErrorManager: () => ({}) };
      if (spec.includes('/components/')) return { __esModule: true, default: StubComponent, ShareSheet: StubComponent, WatchDescription: StubComponent, subscribeWatchPlayer() {}, openQuickSignup() {} };
      if (spec.includes('useVideoWatchTracking') || spec.includes('useVideoLibraryWatchTracking')) return { __esModule: true, default: () => ({}) };
      if (spec.includes('useVideoLibraryQueue')) return { __esModule: true, default: () => ({}) };
      if (spec.includes('AvatarContext')) return { useAvatar: () => ({}) };
      if (spec.includes('videoWatchHistory')) return { claimEarnedWatchReward: async () => ({}) };
      if (spec.includes('videoLibrarySocialShare')) return { videoLibrarySocialShareHref: () => '/hub' };
      if (spec.includes('videoLibraryPlayback')) return { PLAYER_ORIGIN: 'https://www.youtube-nocookie.com' };
      if (spec.includes('videoLibraryAuth')) return {};
      if (spec.includes('markdownAlternates')) return { renderVideoWatchMarkdown: () => '# Watch' };
      return { __esModule: true, default: StubComponent };
    });

    const expectedParsed = creatorChapters(VALID_CREATOR_CHAPTERS, 1500);
    assert.equal(expectedParsed.length, 4);

    const makeCtx = () => ({
      req: { url: `/hub/video-library/watch/${videoId}/high-stakes-cash-game-final-table-analysis`, headers: {} },
      res: { statusCode: 200, setHeader() {} },
      params: { videoId, slug: ['high-stakes-cash-game-final-table-analysis'] },
      query: { videoId },
    });

    const toHostJson = (val) => JSON.parse(JSON.stringify(val));

    // 1) PostgREST 1-to-1 object embed `{ video_enrichment_records: { chapters } }`
    tableCalls.length = 0;
    chaptersResponse = { data: { video_enrichment_records: { chapters: VALID_CREATOR_CHAPTERS } }, error: null };
    const resObj = await watchPageMod.getServerSideProps(makeCtx());
    assert.deepEqual(toHostJson(resObj.props.chapters), expectedParsed);
    const vlvCall = tableCalls.find((c) => c.table === 'video_library_videos');
    assert.ok(vlvCall, 'must query video_library_videos');
    assert.equal(vlvCall.select, 'video_enrichment_records(chapters)');
    assert.deepEqual(vlvCall.eqs, [['youtube_video_id', videoId]]);
    assert.equal(tableCalls.some((c) => c.table === 'video_enrichment_records'), false);

    // 2) PostgREST 1-element array embed `{ video_enrichment_records: [{ chapters }] }`
    chaptersResponse = { data: { video_enrichment_records: [{ chapters: VALID_CREATOR_CHAPTERS }] }, error: null };
    const resArr = await watchPageMod.getServerSideProps(makeCtx());
    assert.deepEqual(toHostJson(resArr.props.chapters), expectedParsed);

    // 3) Video with no enrichment record yet `{ video_enrichment_records: null }`
    chaptersResponse = { data: { video_enrichment_records: null }, error: null };
    const resNull = await watchPageMod.getServerSideProps(makeCtx());
    assert.deepEqual(toHostJson(resNull.props.chapters), []);

    // 4) Enrichment lookup error degrades gracefully to `chapters: []` without failing SSR
    chaptersResponse = { data: null, error: { message: 'enrichment read timeout' } };
    const resErr = await watchPageMod.getServerSideProps(makeCtx());
    assert.deepEqual(toHostJson(resErr.props.chapters), []);
  });

  it('WH-1: pages/api/profile/public.js forbids non-sargable .ilike("username") and executes lowercased .eq("username", lookupUsername) with single-flight coalescing', async () => {
    const routeRel = 'pages/api/profile/public.js';
    const src = read(routeRel);
    const code = stripComments(src);

    assert.doesNotMatch(
      code,
      /\.ilike\(\s*['"]username['"]/,
      'pages/api/profile/public.js must NEVER call .ilike("username", ...) (forces sequential scan)',
    );
    assert.match(
      code,
      /\.eq\(\s*['"]username['"]\s*,\s*lookupUsername\s*\)/,
      'pages/api/profile/public.js must query .eq("username", lookupUsername)',
    );

    const eqCalls = [];
    let releaseLookup;
    const gate = new Promise((r) => { releaseLookup = r; });

    const supabase = {
      from(table) {
        return {
          select(columns) {
            return {
              ilike() {
                throw new Error('FORBIDDEN: .ilike() must never be called on profiles.username');
              },
              eq(column, value) {
                return {
                  async maybeSingle() {
                    eqCalls.push({ table, columns, column, value });
                    await gate;
                    return {
                      data: {
                        id: USER_1,
                        username: 'river_player',
                        display_name: 'River Player',
                        bio: 'GTO grinder',
                        avatar_url: '/a.png',
                        arena_avatar_url: null,
                        use_avatar_as_profile_pic: false,
                        player_number: 77,
                        level: 5,
                        tier: 'gold',
                        created_at: '2026-01-01T00:00:00Z',
                        website: null,
                        twitter: null,
                        instagram: null,
                        favorite_game: 'NLH',
                        favorite_hand: 'AsKs',
                        favorite_hand_plo: null,
                        home_casino: null,
                        cover_photo_url: null,
                        cover_photo_position: null,
                        status: 'active',
                        email: 'secret@example.test',
                      },
                      error: null,
                    };
                  },
                };
              },
            };
          },
        };
      },
      async rpc() {
        return { data: [], error: null };
      },
    };

    const route = compileVmModule(routeRel, (spec) => {
      if (spec.endsWith('supabaseServerClient')) return { createClient: () => supabase };
      if (spec.endsWith('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {} } };
      if (spec.endsWith('profileCosmetics.mjs') || spec.endsWith('profileCosmetics')) return { publicAccents };
      if (spec.endsWith('apiErrorHandler')) return { reportApiError() {} };
      throw new Error(`Unexpected import in public.js: ${spec}`);
    });

    const res1 = fakeRes();
    const res2 = fakeRes();
    const p1 = route.default({ method: 'GET', query: { username: '  River_Player  ' }, headers: {} }, res1);
    const p2 = route.default({ method: 'GET', query: { username: 'river_player' }, headers: {} }, res2);
    await new Promise((r) => setImmediate(r));
    releaseLookup();
    await Promise.all([p1, p2]);

    assert.equal(res1.statusCode, 200);
    assert.equal(res2.statusCode, 200);
    assert.equal(eqCalls.length, 1, 'mixed-case concurrent lookups must coalesce to 1 DB query');
    assert.equal(eqCalls[0].column, 'username');
    assert.equal(eqCalls[0].value, 'river_player', 'lookup value must be trimmed + lowercased without backslash-escaping underscores');
    assert.equal(Object.hasOwn(res1.body.profile, 'email'), false);
  });

  it('WH-2: clubMetadataCache fences cold/expired mid-flight reads invalidated by social_pages.id (pageId) via monotonic generation + bounded 512-entry invalidatedAtGen LRU, and club-arena-admin invalidates on setClubStatus', async () => {
    clubMetadataCacheMod.clearMessengerClubMetadataCacheForTests();

    try {
      const db = { supabaseUrl: 'https://wh2-race-test.supabase.co' };
      let currentPageName = 'Stale Pre-Mutation Page';
      let releaseColdPageFetch;
      let pageFetchCalls = 0;

      const loaders = {
        fetchClubsByIds: async (ids) => ids.map((id) => ({ id, name: `Club ${id.slice(-1)}`, avatar_url: null, owner_id: USER_1 })),
        fetchSocialPagesByClubIds: async (ids) => {
          pageFetchCalls += 1;
          const capturedName = currentPageName;
          if (pageFetchCalls === 1 && releaseColdPageFetch === undefined) {
            await new Promise((r) => { releaseColdPageFetch = r; });
          }
          return ids.map((cid) => ({
            id: cid === CLUB_1 ? PAGE_1 : PAGE_2,
            name: capturedName,
            avatar_url: null,
            linked_entity_id: cid,
            linked_entity_type: 'club',
          }));
        },
      };

      // 1) Cold start: clubIdByPageId does NOT have PAGE_1 -> CLUB_1 yet!
      const inflight1 = clubMetadataCacheMod.loadCachedMessengerClubAndPageMetadata(db, [CLUB_1], loaders);
      while (typeof releaseColdPageFetch !== 'function') {
        await new Promise((r) => setImmediate(r));
      }

      // 2) Mid-flight mutation invalidates ONLY by social_pages.id (PAGE_1), e.g. qrcode.js!
      currentPageName = 'Fresh Post-Mutation Page';
      clubMetadataCacheMod.invalidateMessengerClubMetadataCache(PAGE_1);

      // 2b) A post-invalidation reader arriving BEFORE the stale flight settles must also get fresh data!
      const postInvConcurrentReader = clubMetadataCacheMod.loadCachedMessengerClubAndPageMetadata(db, [CLUB_1], loaders);

      // 3) Release the pre-mutation cold flight
      releaseColdPageFetch();
      const [, concurrentRes] = await Promise.all([inflight1, postInvConcurrentReader]);
      assert.equal(
        concurrentRes.socialPagesByClubId.get(CLUB_1)?.name,
        'Fresh Post-Mutation Page',
        'post-invalidation reader arriving while stale cold flight is still in flight must receive fresh post-mutation data',
      );

      // 4) Subsequent read within 30s TTL MUST NOT see stale L1 data!
      const afterSettle = await clubMetadataCacheMod.loadCachedMessengerClubAndPageMetadata(db, [CLUB_1], loaders);
      assert.equal(
        afterSettle.socialPagesByClubId.get(CLUB_1)?.name,
        'Fresh Post-Mutation Page',
        'mid-flight invalidation by pageId on a cold partition must NEVER write stale pre-mutation data into L1',
      );
      assert.equal(pageFetchCalls, 2);

      // 5) Tombstone wrap (>512 invalidations mid-flight) still fails closed and refuses stale L1 write
      clubMetadataCacheMod.clearMessengerClubMetadataCacheForTests();
      let releaseSlowFetch;
      let wrapCalls = 0;
      let wrapName = 'Stale Before 600 Invalidations';
      const wrapLoaders = {
        fetchClubsByIds: async (ids) => ids.map((id) => ({ id, name: wrapName, avatar_url: null, owner_id: USER_1 })),
        fetchSocialPagesByClubIds: async (ids) => {
          wrapCalls += 1;
          const snap = wrapName;
          if (wrapCalls === 1) await new Promise((r) => { releaseSlowFetch = r; });
          return ids.map((cid) => ({ id: PAGE_1, name: snap, avatar_url: null, linked_entity_id: cid, linked_entity_type: 'club' }));
        },
      };
      const slowFlight = clubMetadataCacheMod.loadCachedMessengerClubAndPageMetadata(db, [CLUB_1], wrapLoaders);
      while (typeof releaseSlowFetch !== 'function') {
        await new Promise((r) => setImmediate(r));
      }
      wrapName = 'Fresh After 600 Invalidations';
      clubMetadataCacheMod.invalidateMessengerClubMetadataCache(PAGE_1);
      for (let i = 0; i < 600; i += 1) {
        clubMetadataCacheMod.invalidateMessengerClubMetadataCache(`unrelated-target-${i}`);
      }
      releaseSlowFetch();
      await slowFlight;

      const afterWrap = await clubMetadataCacheMod.loadCachedMessengerClubAndPageMetadata(db, [CLUB_1], wrapLoaders);
      assert.equal(afterWrap.socialPagesByClubId.get(CLUB_1)?.name, 'Fresh After 600 Invalidations');

      // 6) Verify pages/api/horses/club-arena-admin.js wires invalidateMessengerClubMetadataCache(clubId) in setClubStatus
      const caAdminSrc = read('pages/api/horses/club-arena-admin.js');
      assert.match(
        caAdminSrc,
        /import\s*\{\s*invalidateMessengerClubMetadataCache\s*\}\s*from\s*['"]\.\.\/\.\.\/\.\.\/src\/lib\/messenger\/clubMetadataCache\.mjs['"]/,
        'club-arena-admin.js must import invalidateMessengerClubMetadataCache',
      );
      assert.match(
        caAdminSrc,
        /invalidateMessengerClubMetadataCache\(\s*clubId\s*\)/,
        'club-arena-admin.js setClubStatus must call invalidateMessengerClubMetadataCache(clubId)',
      );

      // 7) Behavioral execution of club-arena-admin.js handle() POST set_club_status evicting primed club L1 cache
      clubMetadataCacheMod.clearMessengerClubMetadataCacheForTests();
      let clubAdminCacheLoads = 0;
      const adminCacheLoaders = {
        fetchClubsByIds: async (ids) => {
          clubAdminCacheLoads += 1;
          return ids.map((id) => ({ id, name: `Cached Club v${clubAdminCacheLoads}`, avatar_url: null, owner_id: USER_1 }));
        },
        fetchSocialPagesByClubIds: async () => [],
      };
      await clubMetadataCacheMod.loadCachedMessengerClubAndPageMetadata(db, [CLUB_1], adminCacheLoaders);
      assert.equal(clubAdminCacheLoads, 1);

      const caAdminMod = await import('../pages/api/horses/club-arena-admin.js');
      let clubRowStatus = 'active';
      const caAdminDb = {
        from(table) {
          assert.equal(table, 'clubs');
          let isUpdate = false;
          let nextStatus = null;
          const q = {
            select() { return q; },
            update(patch) { isUpdate = true; nextStatus = patch.status; return q; },
            eq() { return q; },
            async maybeSingle() {
              if (isUpdate) {
                clubRowStatus = nextStatus;
                return { data: { id: CLUB_1, status: clubRowStatus }, error: null };
              }
              return { data: { id: CLUB_1, name: 'Cached Club v1', status: clubRowStatus }, error: null };
            },
          };
          return q;
        },
        async rpc() {
          return { data: { ok: true }, error: null };
        },
      };

      const setRes = await caAdminMod.handle({
        req: { headers: {}, socket: {} },
        op: { user: { id: USER_1 }, permissions: ['clubs.read', 'clubs.write'] },
        db: caAdminDb,
        body: { action: 'set_club_status', clubId: CLUB_1, status: 'suspended', reason: 'Operator compliance suspension review' },
        query: {},
        method: 'POST',
        requestId: 'wh2-test',
      });
      assert.equal(setRes.club.status, 'suspended');

      const reloadedAfterAdmin = await clubMetadataCacheMod.loadCachedMessengerClubAndPageMetadata(db, [CLUB_1], adminCacheLoaders);
      assert.equal(clubAdminCacheLoads, 2, 'club-arena-admin set_club_status must evict clubMetadataCache immediately');
      assert.equal(reloadedAfterAdmin.clubsById.get(CLUB_1)?.name, 'Cached Club v2');
    } finally {
      clubMetadataCacheMod.clearMessengerClubMetadataCacheForTests();
    }
  });

  it('WH-3: loadVideoLibraryChannels captures generation BEFORE awaiting resolveVideoLibraryChannel, exports getVideoLibraryChannelRegistryGeneration(), and fences pages/api/video-library/live.js cache + single-flight coalescer', async () => {
    const channelsSrc = read('src/lib/server/videoLibraryChannels.js');
    const liveSrc = read('pages/api/video-library/live.js');

    assert.match(
      channelsSrc,
      /export\s+function\s+getVideoLibraryChannelRegistryGeneration\s*\(/,
      'videoLibraryChannels.js must export getVideoLibraryChannelRegistryGeneration()',
    );
    assert.match(
      liveSrc,
      /\bgetVideoLibraryChannelRegistryGeneration\b/,
      'pages/api/video-library/live.js must import and fence cache/coalescer with getVideoLibraryChannelRegistryGeneration()',
    );

    let aliasHandle = 'HCL_OLD';
    let catalogQueries = 0;
    let triggerMidResolveInvalidation = false;
    let channelsMod;

    const mockClient = {
      from(table) {
        const builder = {
          select() { return builder; },
          eq() { return builder; },
          in() { return builder; },
          order() { return builder; },
          limit() { return builder; },
          range() { return builder; },
          then(resolve, reject) {
            const run = async () => {
              if (table === 'content_sources') {
                return {
                  data: [{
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
                  }],
                  error: null,
                };
              }
              if (table === 'video_library_channel_aliases') {
                const rows = [{ source_key: aliasHandle, source_id: HCL_UUID }];
                if (triggerMidResolveInvalidation) {
                  triggerMidResolveInvalidation = false;
                  aliasHandle = 'HCL_FRESH';
                  // Fires DURING await resolveVideoLibraryChannel(), BEFORE loadVideoLibraryChannels resumes!
                  channelsMod.invalidateVideoLibraryChannelRegistryCache();
                }
                return { data: rows, error: null };
              }
              if (table === 'video_library_public_catalog') {
                catalogQueries += 1;
                return { data: [], count: 0, error: null };
              }
              return { data: [], error: null };
            };
            return run().then(resolve, reject);
          },
        };
        return builder;
      },
    };

    channelsMod = compileVmModule('src/lib/server/videoLibraryChannels.js', (spec) => {
      if (spec.endsWith('supabaseServerClient')) return { createClient: () => mockClient };
      if (spec.endsWith('videoLibraryAvailability')) return availabilityMod;
      if (spec.endsWith('videoLibraryCuration.mjs')) return curationMod;
      if (spec.endsWith('videoLibraryWatch.mjs')) return watchMod;
      if (spec.endsWith('videoLibraryCompatibility')) return compatibilityMod;
      if (spec.endsWith('videoLibraryChannels.mjs')) return channelPureMod;
      if (spec.endsWith('videoLibraryCatalogCache.mjs')) return catalogCacheMod;
      throw new Error(`Unexpected import in videoLibraryChannels.js: ${spec}`);
    });

    assert.equal(typeof channelsMod.getVideoLibraryChannelRegistryGeneration, 'function');
    const g0 = channelsMod.getVideoLibraryChannelRegistryGeneration();

    // Trigger invalidation mid-flight during resolveVideoLibraryChannel()
    triggerMidResolveInvalidation = true;
    const firstLoad = await channelsMod.loadVideoLibraryChannels({ channelId: HCL_UUID, offset: 0, limit: 10 });
    assert.ok(firstLoad.channel.aliases.includes('HCL_OLD'));
    assert.equal(channelsMod.getVideoLibraryChannelRegistryGeneration(), g0 + 1);
    assert.equal(catalogQueries, 1);

    // Next load MUST NOT hit a stale cache entry stored under generation g0 + 1!
    const secondLoad = await channelsMod.loadVideoLibraryChannels({ channelId: HCL_UUID, offset: 0, limit: 10 });
    assert.ok(
      secondLoad.channel.aliases.includes('HCL_FRESH'),
      'mid-resolveVideoLibraryChannel invalidation must NOT cache stale gen-0 channel aliases under gen-1',
    );
    assert.equal(catalogQueries, 2, 'post-invalidation load must re-query catalog rather than hitting stale cache');

    // Behavioral test on pages/api/video-library/live.js: generation fencing + single-flight coalescing
    let liveProviderCalls = 0;
    let releaseLiveProvider;
    const liveMod = compileVmModule('pages/api/video-library/live.js', (spec) => {
      if (spec.endsWith('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {} } };
      if (spec.endsWith('videoLibraryChannels')) return channelsMod;
      if (spec.endsWith('videoLibraryLive.mjs')) {
        return {
          LIVE_CACHE_MS: 45_000,
          checkLiveChannels: async (chs) => {
            liveProviderCalls += 1;
            const callNum = liveProviderCalls;
            if (callNum === 1 && releaseLiveProvider === undefined) {
              await new Promise((r) => { releaseLiveProvider = r; });
            }
            return { data: [{ channelId: chs[0]?.id, callNum }], channelsChecked: chs.length };
          },
        };
      }
      throw new Error(`Unexpected import in live.js: ${spec}`);
    });

    // Two concurrent requests in same generation coalesce to 1 provider call
    const rA = fakeRes();
    const rB = fakeRes();
    const pA = liveMod.default({ method: 'GET', query: { channelId: HCL_UUID } }, rA);
    const pB = liveMod.default({ method: 'GET', query: { channelId: HCL_UUID } }, rB);
    while (typeof releaseLiveProvider !== 'function') {
      await new Promise((r) => setImmediate(r));
    }
    releaseLiveProvider();
    await Promise.all([pA, pB]);
    assert.equal(liveProviderCalls, 1, 'concurrent live.js requests in same generation must coalesce');
    assert.equal(rA.body.data[0].callNum, 1);
    assert.equal(rB.body.data[0].callNum, 1);

    // Cached hit within 45s while generation unchanged
    const rCached = fakeRes();
    await liveMod.default({ method: 'GET', query: { channelId: HCL_UUID } }, rCached);
    assert.equal(liveProviderCalls, 1, 'same-generation request within 45s hits live.js L1 cache');

    // Bumping channelRegistryGeneration immediately invalidates live.js 45s cache!
    channelsMod.invalidateVideoLibraryChannelRegistryCache();
    const rAfterInvalidation = fakeRes();
    await liveMod.default({ method: 'GET', query: { channelId: HCL_UUID } }, rAfterInvalidation);
    assert.equal(
      liveProviderCalls,
      2,
      'invalidateVideoLibraryChannelRegistryCache() must immediately invalidate live.js 45s cache via generation fence',
    );
    assert.equal(rAfterInvalidation.body.data[0].callNum, 2);
  });

  it('WH-4: exports & wires invalidatePokerVenueLocationCache() across venue-reports, venue-integrity, and venue-contributions, and wires invalidatePokerNewsCache() in pages/api/news/digest.js queue_update', async () => {
    const locationSrc = read('src/lib/poker-near-me/locationPages.js');
    assert.match(
      locationSrc,
      /export\s+function\s+invalidatePokerVenueLocationCache\s*\(/,
      'locationPages.js must export invalidatePokerVenueLocationCache()',
    );

    // Behavioral verification of locationPages.js invalidation & mid-flight fencing
    let dirCalls = 0;
    let venueName = 'Bellagio Before Patch';
    const locationMod = compileVmModule('src/lib/poker-near-me/locationPages.js', (spec) => {
      if (spec.endsWith('locationUtils')) {
        return {
          US_STATES_BY_CODE: { NV: 'Nevada' },
          cityTitleToSlug: (c) => String(c || '').toLowerCase().replace(/\s+/g, '-'),
          stateCodeToName: () => 'Nevada',
          stateCodeToSlug: () => 'nevada',
          stateSlugToCode: () => 'NV',
        };
      }
      if (spec.endsWith('supabaseServerClient')) return { createClient: () => ({}) };
      if (spec.endsWith('venueDirectoryServer')) {
        return {
          fetchVenueDirectoryResilient: async () => {
            dirCalls += 1;
            return {
              data: [{ id: 101, name: venueName, city: 'Las Vegas', state: 'NV', venue_type: 'poker_room', trust_score: 95 }],
              degraded: false,
              data_source: 'supabase',
            };
          },
        };
      }
      if (spec.endsWith('poker-venue-directory-snapshot.json')) return { venues: [], metadata: {} };
      if (spec.endsWith('hostedVenueImage.mjs')) return { hostedImageUrl: (u) => u || '' };
      if (spec.endsWith('nearbyRooms.mjs')) return { NEARBY_ROOM_MAX_MILES: 50, nearbyRoomsForCity: () => [] };
      if (spec.endsWith('majorMetroPages.mjs')) return { findMajorMetro: () => null, majorMetroRooms: () => [] };
      throw new Error(`Unexpected import in locationPages.js: ${spec}`);
    });

    assert.equal(typeof locationMod.invalidatePokerVenueLocationCache, 'function');
    const firstLoc = await locationMod.fetchPokerVenueLocation({ state: 'NV', city: 'Las Vegas' });
    assert.equal(firstLoc.venues[0].name, 'Bellagio Before Patch');
    assert.equal(dirCalls, 1);

    venueName = 'Bellagio After Admin Patch';
    const cachedLoc = await locationMod.fetchPokerVenueLocation({ state: 'NV', city: 'Las Vegas' });
    assert.equal(cachedLoc.venues[0].name, 'Bellagio Before Patch');
    assert.equal(dirCalls, 1);

    locationMod.invalidatePokerVenueLocationCache();
    const freshLoc = await locationMod.fetchPokerVenueLocation({ state: 'NV', city: 'Las Vegas' });
    assert.equal(freshLoc.venues[0].name, 'Bellagio After Admin Patch');
    assert.equal(dirCalls, 2);

    // Verify all 3 poker_venues admin mutators wire invalidatePokerVenueLocationCache()
    const venueReportsCode = stripComments(read('pages/api/admin/venue-reports.js'));
    assert.match(venueReportsCode, /\binvalidatePokerVenueLocationCache\s*\(\s*\)/, 'venue-reports.js must call invalidatePokerVenueLocationCache()');

    const venueIntegrityCode = stripComments(read('pages/api/admin/venue-integrity.js'));
    const integrityCalls = venueIntegrityCode.match(/\binvalidatePokerVenueLocationCache\s*\(\s*\)/g) || [];
    assert.ok(
      integrityCalls.length >= 3,
      `venue-integrity.js must call invalidatePokerVenueLocationCache() in location correction, enrichment, and duplicate retirement (found ${integrityCalls.length})`,
    );

    const venueContributionsCode = stripComments(read('pages/api/admin/venue-contributions.js'));
    assert.match(
      venueContributionsCode,
      /\binvalidatePokerVenueLocationCache\s*\(\s*\)/,
      'venue-contributions.js must call invalidatePokerVenueLocationCache()',
    );

    // Verify pages/api/news/digest.js imports and calls invalidatePokerNewsCache() on queue_update insert
    const digestCode = stripComments(read('pages/api/news/digest.js'));
    assert.match(digestCode, /\binvalidatePokerNewsCache\s*\(\s*\)/, 'pages/api/news/digest.js must call invalidatePokerNewsCache() after poker_news insert');

    // Behavioral execution of POST /api/news/digest { action: 'queue_update' } evicting primed pokerNewsCache
    const newsDb = {};
    let newsLoads = 0;
    await pokerNewsCacheMod.readThroughPokerNewsCache(newsDb, 'wire-test', 30_000, async () => {
      newsLoads += 1;
      return { items: ['before-digest-queue-update'] };
    });
    assert.equal(newsLoads, 1);

    const digestSb = {
      from(table) {
        assert.equal(table, 'poker_news');
        return {
          insert(payload) {
            return {
              select() {
                return {
                  async maybeSingle() {
                    return { data: { id: 'news-1', ...payload }, error: null };
                  },
                };
              },
            };
          },
        };
      },
    };

    const digestRoute = compileVmModule('pages/api/news/digest.js', (spec) => {
      if (spec === 'crypto' || spec === 'node:crypto') return { __esModule: true, default: nodeCrypto, ...nodeCrypto };
      if (spec === 'resend') return { Resend: class {} };
      if (spec.includes('resendAccount')) return { resendApiKey: () => 're_test', resendFrom: (f) => f };
      if (spec.includes('dailyDigest/delivery')) return { sendEmail: async () => ({ ok: true }) };
      if (spec.includes('promoCampaigns/dispatch')) {
        return {
          DEFAULT_POSTAL_ADDRESS: '1 Main St',
          isAllowedSmarterPokerUrl: (u) => String(u).startsWith('https://smarter.poker/'),
          verifyOperatorTestSignature: () => false,
        };
      }
      if (spec.includes('weeklyWireEngine')) {
        return {
          buildPromoBlockForSegment: () => null,
          curateWeeklyWireEdition: async () => ({ articles: [], platformUpdates: [] }),
          formatValidSignupReferralCode: () => '',
          normalizeExplicitTestEmail: (e) => e,
          renderWeeklyWireEmail: () => ({ html: '', text: '' }),
          resolveWeeklyWireRecipients: async () => ({ recipients: [], segmentCounts: {} }),
        };
      }
      if (spec.includes('campaignTelemetry')) return { mergeFinalCampaignErrorSummary: () => null };
      if (spec.includes('vaultHarvester')) return { harvestWeeklyWireEditionToVault: async () => {} };
      if (spec.includes('indexingService')) return { submitToIndexNow: async () => {} };
      if (spec.endsWith('supabaseServerClient')) return { createClient: () => digestSb };
      if (spec.endsWith('serverAuth')) return { getServerUserWithFallback: async () => ({ user: null }) };
      if (spec.endsWith('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } };
      if (spec.endsWith('apiErrorHandler')) return { reportApiError() {} };
      if (spec.includes('operationalAlerts')) return { authorizedAlert: (_req, secret) => secret === 'wave6-cron-secret-fixture' };
      if (spec.includes('decoyCredentials')) return { refuseIfDecoy: async () => false };
      if (spec.includes('pokerNewsCache') || spec.includes('newsArchiveServer')) return pokerNewsCacheMod;
      if (spec.includes('exactEmailPattern')) return { exactEmailPattern };
      throw new Error(`Unexpected import in digest.js: ${spec}`);
    });

    const digestRes = fakeRes();
    await digestRoute.default(
      {
        method: 'POST',
        headers: { authorization: 'Bearer wave6-cron-secret-fixture' },
        query: {},
        body: {
          action: 'queue_update',
          badge: 'Speed Upgrade',
          title: 'Wave 6 Sargable Reads Live',
          summary: 'Eliminated 1.46B lateral enrichment buffers.',
          ctaUrl: 'https://smarter.poker/hub/video-library',
        },
      },
      digestRes,
    );
    assert.equal(digestRes.statusCode, 200);

    await pokerNewsCacheMod.readThroughPokerNewsCache(newsDb, 'wire-test', 30_000, async () => {
      newsLoads += 1;
      return { items: ['after-digest-queue-update'] };
    });
    assert.equal(newsLoads, 2, 'POST /api/news/digest queue_update must invalidate pokerNewsCache immediately');
  });

  it('WH-5: scopes commander rewards, services, and leaderboard postgres_changes subscriptions and eliminates page-0 { count: "exact" } in pages/api/social/pages/index.js', async () => {
    // 1) Commander rewards Realtime filter scoping
    const rewardsCode = stripComments(read('pages/hub/commander/rewards/index.js'));
    assert.doesNotMatch(
      rewardsCode,
      /table:\s*['"]commander_comp_balances['"]\s*\}/,
      'commander/rewards must not subscribe to commander_comp_balances without a player_id filter',
    );
    assert.doesNotMatch(
      rewardsCode,
      /table:\s*['"]commander_comp_transactions['"]\s*\}/,
      'commander/rewards must not subscribe to commander_comp_transactions without a player_id filter',
    );
    assert.match(
      rewardsCode,
      /table:\s*['"]commander_comp_balances['"]\s*,\s*filter:\s*`player_id=eq\.\$\{playerId\}`/,
      'commander/rewards must filter commander_comp_balances by player_id=eq.${playerId}',
    );
    assert.match(
      rewardsCode,
      /table:\s*['"]commander_comp_transactions['"]\s*,\s*filter:\s*`player_id=eq\.\$\{playerId\}`/,
      'commander/rewards must filter commander_comp_transactions by player_id=eq.${playerId}',
    );

    // 2) Commander services Realtime filter scoping
    const servicesCode = stripComments(read('pages/hub/commander/services/index.js'));
    assert.doesNotMatch(
      servicesCode,
      /table:\s*['"]commander_service_requests['"]\s*\}/,
      'commander/services must not subscribe to commander_service_requests without a player_id filter',
    );
    assert.match(
      servicesCode,
      /table:\s*['"]commander_service_requests['"]\s*,\s*filter:\s*`player_id=eq\.\$\{user\.id\}`/,
      'commander/services must filter commander_service_requests by player_id=eq.${user.id}',
    );

    // 3) Commander leaderboard Realtime filter scoping
    const leaderboardCode = stripComments(read('pages/hub/commander/leaderboard/[venueId].js'));
    assert.doesNotMatch(
      leaderboardCode,
      /table:\s*['"]commander_leaderboard_entries['"]\s*\}/,
      'commander/leaderboard/[venueId] must NEVER subscribe to unfiltered commander_leaderboard_entries',
    );
    assert.match(
      leaderboardCode,
      /table:\s*['"]commander_leaderboard_entries['"]\s*,\s*filter:\s*`leaderboard_id=eq\.\$\{selectedLeaderboardId\}`/,
      'commander/leaderboard/[venueId] must filter commander_leaderboard_entries by leaderboard_id=eq.${selectedLeaderboardId}',
    );

    // 4) Behavioral verification of pages/api/social/pages/index.js page-0 single-pass count optimization
    const pagesRows = Array.from({ length: 5 }, (_, idx) => ({
      id: `f0000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
      owner_id: USER_1,
      name: `Poker Club Page ${idx + 1}`,
      slug: `poker-club-page-${idx + 1}`,
      page_type: 'club',
      is_public: true,
      follower_count: 100 - idx,
      avatar_url: `/images/club-${idx + 1}.png`,
      metadata: {},
    }));

    const socialPagesQueries = [];
    const trackedDb = {
      from(table) {
        let selectCols = '*';
        let selectOpts = null;
        let rangeBounds = null;
        let limitN = null;
        const filters = [];
        const q = {
          select(cols = '*', opts = null) { selectCols = cols; selectOpts = opts; return q; },
          eq(col, val) { filters.push((r) => r[col] === val); return q; },
          neq(col, val) { filters.push((r) => r[col] !== val); return q; },
          in(col, vals) { filters.push((r) => vals.includes(r[col])); return q; },
          ilike() { return q; },
          or() { return q; },
          order() { return q; },
          limit(n) { limitN = n; return q; },
          range(from, to) { rangeBounds = [from, to]; return q; },
          maybeSingle() {
            return {
              async then(res, rej) {
                const r = await q;
                return Promise.resolve({ data: r.data?.[0] ?? null, error: null }).then(res, rej);
              },
            };
          },
          then(resolve, reject) {
            const countExact = selectOpts?.count === 'exact';
            const headOnly = selectOpts?.head === true;
            if (table === 'social_pages') {
              socialPagesQueries.push({ selectCols, countExact, headOnly, rangeBounds, limitN });
            }
            const sourceRows = table === 'social_pages' ? pagesRows : [];
            let matched = sourceRows.filter((r) => filters.every((fn) => fn(r)));
            const totalMatched = matched.length;
            if (rangeBounds) {
              matched = matched.slice(rangeBounds[0], rangeBounds[1] + 1);
            } else if (Number.isFinite(limitN)) {
              matched = matched.slice(0, limitN);
            }
            return Promise.resolve({
              data: headOnly ? null : matched.map((r) => structuredClone(r)),
              count: countExact ? totalMatched : null,
              error: null,
            }).then(resolve, reject);
          },
        };
        return q;
      },
      async rpc() {
        return { data: [], error: null };
      },
    };

    const socialPagesRoute = compileVmModule('pages/api/social/pages/index.js', (spec) => {
      if (spec.endsWith('supabaseServerClient')) return { createClient: () => trackedDb };
      if (spec.includes('serviceRoleKey')) return serviceRoleKeyDoubleFor();
      if (spec.includes('auth-middleware')) return { requireAuth: async () => null, optionalAuth: async () => null };
      if (spec.includes('check-slug')) return { formatSlug: (v) => v, validateSlug: () => ({ valid: true }) };
      if (spec.endsWith('apiErrorHandler')) return { reportApiError() {} };
      if (spec.endsWith('apiRateLimit')) return { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } };
      if (spec.includes('clubMetadataCache')) return clubMetadataCacheMod;
      if (spec.includes('clubLiveSnapshot')) {
        return {
          fetchLiveSnapshotsForPages: async () => new Map(),
          isSyntheticTestClub: () => false,
          resolveCanonicalClubSlug: () => null,
        };
      }
      if (spec.includes('privatePageViewer')) return privatePageViewer;
      if (spec.includes('clubMembership')) return clubMembership;
      throw new Error(`Unexpected import in social/pages/index.js: ${spec}`);
    });

    // Case A: offset=0, limit=20 (5 rows <= 20) -> 1 single-pass DB query with countExact === false and range(0, 20)!
    socialPagesQueries.length = 0;
    const resPage0Small = fakeRes();
    await socialPagesRoute.default({ method: 'GET', headers: {}, query: { include_live: 'false', limit: '20', offset: '0' } }, resPage0Small);
    assert.equal(resPage0Small.statusCode, 200);
    assert.equal(resPage0Small.body.data.length, 5);
    assert.equal(resPage0Small.body.total, 5);
    assert.equal(socialPagesQueries.length, 1, 'offset=0 with rows <= limit must execute only 1 social_pages DB query');
    assert.equal(socialPagesQueries[0].countExact, false, 'offset=0 initial probe must omit { count: "exact" }');
    assert.deepEqual(socialPagesQueries[0].rangeBounds, [0, 20], 'offset=0 must probe limit + 1 rows (0..limit)');

    // Case B: offset=0, limit=2 (5 rows > 2) -> probe returns 3 rows, slices to 2 rows, and falls back to exact count (total = 5)!
    socialPagesQueries.length = 0;
    const resPage0Overflow = fakeRes();
    await socialPagesRoute.default({ method: 'GET', headers: {}, query: { include_live: 'false', limit: '2', offset: '0' } }, resPage0Overflow);
    assert.equal(resPage0Overflow.statusCode, 200);
    assert.equal(resPage0Overflow.body.data.length, 2, 'must slice probed limit+1 rows back to exact limit');
    assert.equal(resPage0Overflow.body.total, 5, 'overflowed page-0 probe must return exact total count');
    assert.equal(socialPagesQueries.length, 2);
    assert.equal(socialPagesQueries[0].countExact, false);
    assert.equal(socialPagesQueries[1].countExact, true);

    // Case C: offset=2, limit=2 (offset > 0) -> single query with { count: 'exact' } and range(2, 3)!
    socialPagesQueries.length = 0;
    const resPage1 = fakeRes();
    await socialPagesRoute.default({ method: 'GET', headers: {}, query: { include_live: 'false', limit: '2', offset: '2' } }, resPage1);
    assert.equal(resPage1.statusCode, 200);
    assert.equal(resPage1.body.data.length, 2);
    assert.equal(resPage1.body.total, 5);
    assert.equal(socialPagesQueries.length, 1);
    assert.equal(socialPagesQueries[0].countExact, true);
    assert.deepEqual(socialPagesQueries[0].rangeBounds, [2, 3]);
  });
});
