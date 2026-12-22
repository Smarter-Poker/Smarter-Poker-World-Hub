/**
 * LAW: WAVE 5 WORLD HUB CACHE COHERENCY, SARGABILITY, REALTIME FILTERING & CPU HYGIENE (2026-12-22)
 *
 * Enforces permanent regression protection across all Wave 5 World Hub fixes:
 *  1. Video Library L1 cache coherency (`existingFlight.generation === cacheGeneration` + mutator invalidations + `sitemap-videos.xml.js` coalesced cache).
 *  2. News & Club Metadata L1 cache coherency + sargable lookups (`weeklyWireEngine`, `removePicture`, `floor-admin`, `qrcode`, `source-boxes` GIN `textSearch`, `article.js` & `sitemapBuilders.mjs` singleton clients + `ARTICLE_DETAIL_SELECT`).
 *  3. Public profile sargability (`.eq('username', lookupUsername)` + `_publicProfileInFlight`) & `PassportProfileAccents` client coalescing.
 *  4. Realtime `postgres_changes` filter hygiene (`useUnreadCount`, `messenger/requests`, `hub/user/[username]`).
 *  5. `locationPages` degraded-response cache-poisoning prevention, page-0 venue count elimination, concurrent header-stats preference loading, and bounded `callerSupabase` caching.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import crypto from 'node:crypto';

import {
  invalidateVideoLibraryCatalogCache,
  readThroughVideoLibraryCatalogCache,
  registerVideoLibraryCatalogCacheInvalidator,
} from '../src/lib/videoLibraryCatalogCache.mjs';
import * as supabaseKeysMod from '../src/lib/supabaseKeys.js';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const ROOT = join(import.meta.dirname, '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

function loadCallerSupabaseModule(createClientSpy) {
  const cjsCode = ts.transpileModule(read('src/lib/server/callerSupabase.js'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const mod = { exports: {} };
  const customRequire = (spec) => {
    if (spec === 'node:crypto' || spec === 'crypto') return crypto;
    if (spec === '../supabaseServerClient' || spec === '../supabaseServerClient.js') {
      return { createClient: createClientSpy };
    }
    if (spec === '../supabaseKeys' || spec === '../supabaseKeys.js') {
      return supabaseKeysMod;
    }
    return require(spec);
  };
  const fn = new vm.Script(`(function(exports, require, module, process) {\n${cjsCode}\n})`, {
    filename: 'callerSupabase.js',
  }).runInThisContext();
  fn(mod.exports, customRequire, mod, process);
  return mod.exports;
}

describe('LAW: Wave 5 World Hub Cache Coherency, Sargability, Realtime Filtering & CPU Hygiene', () => {
  it('LAW 1: videoLibraryCatalogCache never lets a post-invalidation reader share a pre-invalidation in-flight promise, and notifies dependent invalidators', async () => {
    invalidateVideoLibraryCatalogCache();
    let invalidatedCount = 0;
    const unregister = registerVideoLibraryCatalogCacheInvalidator(() => {
      invalidatedCount += 1;
    });

    try {
      let resolveFirst;
      let loaderCalls = 0;
      const p1 = readThroughVideoLibraryCatalogCache({ limit: 10, offset: 0 }, () => {
        loaderCalls += 1;
        return new Promise((res) => {
          resolveFirst = () => res({ items: ['stale-before-invalidation'] });
        });
      });

      invalidateVideoLibraryCatalogCache();
      assert.equal(invalidatedCount, 1);

      const p2Promise = readThroughVideoLibraryCatalogCache({ limit: 10, offset: 0 }, async () => {
        loaderCalls += 1;
        return { items: ['fresh-after-invalidation'] };
      });

      resolveFirst();
      const [r1, r2] = await Promise.all([p1, p2Promise]);
      assert.equal(loaderCalls, 2);
      assert.deepEqual(r1, { items: ['stale-before-invalidation'] });
      assert.deepEqual(r2, { items: ['fresh-after-invalidation'] });

      const r3 = await readThroughVideoLibraryCatalogCache({ limit: 10, offset: 0 }, async () => {
        loaderCalls += 1;
        return { items: ['unexpected'] };
      });
      assert.deepEqual(r3, { items: ['fresh-after-invalidation'] });
      assert.equal(loaderCalls, 2);
    } finally {
      unregister();
      invalidateVideoLibraryCatalogCache();
    }
  });

  it('LAW 2: all video library, news, and club metadata mutators invalidate their authoritative L1 caches', () => {
    const editorialSrc = read('pages/api/admin/video-editorial.js');
    const editorialInvalidations = editorialSrc.match(/invalidateVideoLibraryCatalogCache\(\)/g) || [];
    assert.ok(editorialInvalidations.length >= 2, 'video-editorial must invalidate both PATCH branches');

    const studioSrc = read('pages/api/admin/video-native-studio.js');
    const studioInvalidations = studioSrc.match(/invalidateVideoLibraryCatalogCache\(\)/g) || [];
    assert.ok(studioInvalidations.length >= 4, 'video-native-studio must invalidate all mutation actions');

    const portalSrc = read('pages/api/video-rights/portal.js');
    assert.ok(portalSrc.includes('invalidateVideoLibraryCatalogCache()'));

    const sitemapVideosSrc = read('pages/sitemap-videos.xml.js');
    assert.ok(sitemapVideosSrc.includes('registerVideoLibraryCatalogCacheInvalidator(invalidateVideoSitemapCache)'));
    assert.ok(sitemapVideosSrc.includes('getVideoSitemapXmlCoalesced()'));

    const weeklyWireSrc = read('src/lib/newsletter/weeklyWireEngine.mjs');
    assert.ok(weeklyWireSrc.includes('invalidatePokerNewsCache()'));

    const removePicSrc = read('src/lib/news/removePicture.mjs');
    assert.ok(removePicSrc.includes('invalidatePokerNewsCache()'));

    const floorAdminSrc = read('pages/api/horses/floor-admin.js');
    assert.ok(floorAdminSrc.includes('invalidateMessengerClubMetadataCache(clubId)'));

    const qrSrc = read('pages/api/social/pages/qrcode.js');
    assert.ok(qrSrc.includes('invalidateMessengerClubMetadataCache(page_id)'));
  });

  it('LAW 3: public profile endpoint uses lowercase B-tree equality (.eq) + single-flight coalescing, and PassportProfileAccents coalesces client requests', () => {
    const publicProfileSrc = read('pages/api/profile/public.js');
    assert.ok(publicProfileSrc.includes('const lookupUsername = username.toLowerCase();'));
    assert.ok(publicProfileSrc.includes(".eq('username', lookupUsername)"));
    assert.ok(!publicProfileSrc.includes(".ilike('username'"));
    assert.ok(publicProfileSrc.includes('_publicProfileInFlight'));

    const accentsSrc = read('src/components/rewards/PassportProfileAccents.jsx');
    assert.ok(accentsSrc.includes('loadPassportAccentsCoalesced'));
    assert.ok(accentsSrc.includes('invalidatePassportProfileAccentsCache()'));
    assert.ok(accentsSrc.includes('"sp:passport-equipped"'));
  });

  it('LAW 4: news source-boxes, article SSR, and sitemapBuilders reuse singleton server clients, readThroughPokerNewsCache, explicit non-tsvector projections, and GIN textSearch', () => {
    const sourceBoxesSrc = read('pages/api/news/source-boxes.js');
    assert.ok(sourceBoxesSrc.includes('readThroughPokerNewsCache('));
    assert.ok(sourceBoxesSrc.includes(".textSearch('search_vector', \"'mspt'\""));
    assert.ok(!sourceBoxesSrc.includes(".ilike('title', '%MSPT%')"));

    const articleSrc = read('pages/hub/article.js');
    assert.ok(articleSrc.includes('readThroughPokerNewsCache('));
    assert.ok(articleSrc.includes('ARTICLE_DETAIL_SELECT'));
    assert.ok(!articleSrc.includes('@supabase/supabase-js'));
    assert.ok(!/from\(['"]poker_news['"]\)\.select\(['"]\*['"]\)/.test(articleSrc));
    assert.ok(!articleSrc.includes('search_vector'));

    const sitemapBuildersSrc = read('src/lib/seo/sitemapBuilders.mjs');
    assert.ok(sitemapBuildersSrc.includes('getSitemapNewsServerClient('));
    assert.ok(sitemapBuildersSrc.includes('readThroughPokerNewsCache('));
    assert.ok(!sitemapBuildersSrc.includes("import('@supabase/supabase-js')"));
  });

  it('LAW 5: scopes social_conversations, social_conversation_participants, and social_follows Realtime subscriptions and removes unused friendships exact counts while preserving live notice-board badge updates', () => {
    const unreadSrc = read('src/hooks/useUnreadCount.jsx');
    assert.ok(unreadSrc.includes("table: 'club_notice_board'"));

    const requestsSrc = read('pages/hub/messenger/requests.js');
    assert.ok(requestsSrc.includes("table: 'social_conversation_participants'"));
    assert.ok(requestsSrc.includes('filter: `user_id=eq.${user.id}`'));
    assert.ok(requestsSrc.includes("filter: 'is_request=eq.true'"));

    const userPageSrc = read('pages/hub/user/[username].js');
    assert.ok(!userPageSrc.includes(".select('friend_id', { count: 'exact' })"));
    assert.ok(!userPageSrc.includes(".select('user_id', { count: 'exact' })"));
    assert.ok(!userPageSrc.includes("{ event: '*', schema: 'public', table: 'social_follows' }"));
    assert.ok(userPageSrc.includes('filter: `follower_id=eq.${realtimeId}`'));
    assert.ok(userPageSrc.includes('filter: `following_id=eq.${realtimeId}`'));
  });

  it('LAW 6: prevents locationPages degraded-response cache poisoning, omits page-0 exact count on poker/venues, parallelizes header turnedOffKeys, and bounds callerSupabase client reuse', () => {
    const locationSrc = read('src/lib/poker-near-me/locationPages.js');
    assert.ok(locationSrc.includes('LOCATION_CACHE_MAX_ENTRIES = 256'));
    assert.ok(locationSrc.includes('if (locationCacheGeneration === startGen && !value.degraded)'));
    assert.ok(!locationSrc.includes('value.degraded ? 60_000'));

    const venuesSrc = read('pages/api/poker/venues.js');
    assert.ok(venuesSrc.includes(".select(PUBLIC_VENUE_SELECT)"));
    assert.ok(venuesSrc.includes('if (matchedCount === null && offset === 0 && returnedLen < maxResults)'));

    const headerStatsSrc = read('pages/api/user/get-header-stats.js');
    const promiseAllIdx = headerStatsSrc.indexOf('await Promise.all([');
    const headerTurnedOffIdx = headerStatsSrc.indexOf('const turnedOffKeys = await loadTurnedOffKeys(sb, userId);');
    assert.ok(promiseAllIdx > -1 && headerTurnedOffIdx > promiseAllIdx, 'loadTurnedOffKeys must run concurrently inside Promise.all');

    const unreadCountSrc = read('pages/api/notifications/unread-count.js');
    assert.ok(unreadCountSrc.includes('const turnedOffPromise = loadTurnedOffKeys(sb, uid);'));
    assert.ok(!unreadCountSrc.includes('const turnedOffKeys = await loadTurnedOffKeys(sb, uid);'));

    const feedSrc = read('pages/api/social/feed.js');
    assert.ok(feedSrc.includes('async function getFeedServiceClient()'));

    const callerSrc = read('src/lib/server/callerSupabase.js');
    assert.ok(callerSrc.includes('const CALLER_CLIENT_CACHE_MAX_ENTRIES = 256;'));
    let createCalls = 0;
    const {
      callerSupabase,
    } = loadCallerSupabaseModule((url, key, opts) => {
      createCalls += 1;
      return { url, key, authHeader: opts?.global?.headers?.Authorization, callIndex: createCalls };
    });
    const tokenA = 'eyJhbGciOiJIUzI1NiJ9.token_alpha_1234567890.sigA';
    const tokenB = 'eyJhbGciOiJIUzI1NiJ9.token_bravo_1234567890.sigB';
    const clientA1 = callerSupabase(tokenA);
    const clientA2 = callerSupabase({ headers: { authorization: `Bearer ${tokenA}` } });
    const clientB = callerSupabase(tokenB);
    assert.equal(clientA1, clientA2);
    assert.notEqual(clientA1, clientB);
    assert.equal(createCalls, 2);
  });
});
