import { tournamentCard, offeredGames } from '../src/lib/home-games/venueSchedule.mjs';
import {cameraHealth} from '../src/lib/home-games/cameraHealth.mjs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { homeGamePostAccess } from '../src/lib/home-games/socialPostAccessServer.mjs';
import { isGroupPubliclyVisible } from '../src/lib/home-games/locationUtils.js';
import { publicLocationFilter } from '../src/lib/home-games/memberPrivacy.mjs';
import { homeListingHidden, publicVenueSocialPage, publicHomeGameSettings, publicHomeGroupsByLinkedPages } from '../src/lib/home-games/publicVenueProjection.mjs';
import { homeGameSocialWriteAccess } from '../src/lib/home-games/socialPrivacyServer.mjs';
import { serviceRoleKeyDoubleFor, isServiceRoleKeySpecifier } from './helpers/service-role-key-double.mjs';
// 2026-12-11 (security wave 2): routes resolve their server key through src/lib/server/serviceRoleKey.js;
// these suites run as a configured server.
const SERVICE_ROLE_KEY_DOUBLE = serviceRoleKeyDoubleFor();


const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = process.env.HG_PRIVACY_BEFORE === '1'
  ? execFileSync('git', ['show', 'HEAD:pages/api/social/pages/engage.js'], { encoding: 'utf8' })
  : fs.readFileSync(new URL('../pages/api/social/pages/engage.js', import.meta.url), 'utf8');

function fixture({ games = [], privateGroup = true, active = true, member = null, bannedAt = null, generic = false, error = null, listed = true, paused = false } = {}) {
  const reads = [];
  const rows = {
    social_page_posts: [{ id: 'private-post', page_id: 'home-page' }, { id: 'public-post', page_id: 'public-page' }],
    social_pages: [{ id: 'home-page', page_type: generic ? 'club' : 'home_game', linked_entity_type: generic ? 'club' : 'home_group', linked_entity_id: 'group', is_public: listed, home_listing: { paused } }, { id: 'public-page', page_type: 'club' }],
    commander_home_games: games,
    commander_home_groups: [{ id: 'group', owner_id: 'host', is_active: active, is_private: privateGroup, inactivity_hidden_sent_at: null }],
    commander_home_members: member ? [{ group_id: 'group', user_id: 'viewer', status: member, banned_at: bannedAt, role: 'member' }] : [],
    social_page_post_comments: [{ id: 'secret-comment', post_id: 'private-post', user_id: 'viewer', content: 'Protected comment' }],
  };
  return {
    reads,
    from(table) {
      reads.push(table);
      const filters = [];
      const q = {
        select() { return q; }, eq(key, value) { filters.push(row => row[key] === value); return q; },
        neq(key, value) { filters.push(row => row[key] !== value); return q; },
        insert() { return q; }, update() { return q; }, delete() { return q; },
        order() { return q; }, range() { return q; }, limit() { return q; }, in() { return q; },
        maybeSingle() { return Promise.resolve(result(true)); },
        then(resolve, reject) { return Promise.resolve(result(false)).then(resolve, reject); },
      };
      const result = single => {
        const matched = (rows[table] || []).filter(row => filters.every(predicate => predicate(row)));
        return { data: single ? matched[0] || null : matched, error: table === 'commander_home_groups' ? error : null };
      };
      return q;
    },
  };
}

function load(sb, userId = null, routeSource = source) {
  const module = { exports: {} };
  const mocks = {
    '../../../../src/lib/supabaseServerClient': { createClient: () => sb },
    '../../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: userId ? { id: userId } : null }) },
    '../../../../src/lib/auth-middleware': { requireAuth: async () => userId ? { id: userId } : null },
    '../../../../src/lib/apiErrorHandler': { reportApiError() {} },
    '../../../../src/lib/apiRateLimit': { LIMITS: {}, applyRateLimit: () => true },
    '../../../../src/lib/home-games/socialPostAccessServer.mjs': { homeGamePostAccess },
  };
  const code = ts.transpileModule(routeSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const previous = [process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY];
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://privacy-fixture.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture-key-not-a-secret';
  new Function('require', 'module', 'exports', 'fetch', code)(name => mocks[name] || (isServiceRoleKeySpecifier(name) ? SERVICE_ROLE_KEY_DOUBLE : null) || (() => { throw Error(`Unexpected import ${name}`); })(), module, module.exports, async () => ({ ok: true }));
  for (const [index, key] of ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'].entries()) {
    if (previous[index] === undefined) delete process.env[key];
    else process.env[key] = previous[index];
  }
  return module.exports.default;
}

async function run(handler, method = 'GET', body = {}) {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.statusCode = n; return this; }, json(value) { this.body = value; return this; } };
  await handler({ method, headers: {}, query: { post_id: 'private-post' }, body }, res);
  return res;
}

test('anonymous comments cannot bypass a private, inactive or unlisted Home Game parent', async () => {
  for (const options of [{}, { privateGroup: false, active: false }, { privateGroup: false, listed: false }]) {
    const sb = fixture(options);
    const result = await run(load(sb));
    assert.equal(result.statusCode, 403);
    assert.equal(sb.reads.includes('social_page_post_comments'), false);
  }
});

test('approved members retain private comment reads, pending and banned members do not', async () => {
  for (const member of ['approved', 'pending', 'banned']) {
    const result = await run(load(fixture({ member }), 'viewer'));
    assert.equal(result.statusCode, member === 'approved' ? 200 : 403);
  }
});

test('public Home Game comments and unrelated generic page behavior remain readable', async () => {
  assert.equal((await run(load(fixture({ privateGroup: false })))).statusCode, 200);
  assert.equal((await run(load(fixture({ generic: true })))).statusCode, 200);
});

test('comment-like uses the actual comment parent, not an unrelated claimed public post', async () => {
  const result = await run(load(fixture(), 'viewer'), 'POST', { action: 'like_comment', post_id: 'public-post', comment_id: 'secret-comment' });
  assert.equal(result.statusCode, 403);
});

test('a stale public mirror cannot reopen paused Home Game comments', async () => {
  for (const state of [{ paused: true }, { listed: null }]) {
    const result = await run(load(fixture({ privateGroup: false, ...state })));
    assert.equal(result.statusCode, 403);
  }
});

test('public group strangers cannot bypass canonical membership for engagement writes', async () => {
  for (const action of ['like', 'comment', 'bookmark']) {
    const result = await run(load(fixture({ privateGroup: false }), 'viewer'), 'POST', { action, post_id: 'private-post', content: 'test' });
    assert.equal(result.statusCode, 403);
  }
});

test('unavailable group decision fails closed, rather than returning private comments', async () => {
  const result = await run(load(fixture({ error: { message: 'Unavailable' } })));
  assert.equal(result.statusCode, 500);
  assert.equal(result.body.data, undefined);
});

test('public venue settings project only published schedule fields, never arbitrary host JSON', () => {
  const projected = publicHomeGameSettings({
    invitation_token: 'Never Publish', full_address: 'Private Residence', schedule_summary: 'Saturday',
    tables: [{ game_type: 'NLH', stakes: '1/2', access_code: 'Private' }],
    tournaments: [{ name: 'Weekly', buy_in: 20, scheduled_date: '2026-11-14', private_notes: 'Private' }],
  });
  assert.deepEqual(projected, {
    schedule_summary: 'Saturday', tables: [{ game_type: 'NLH', stakes: '1/2' }],
    tournaments: [{ name: 'Weekly', buy_in: 20, scheduled_date: '2026-11-14' }],
  });
  assert.deepEqual(publicHomeGameSettings({ schedule_summary: { full_address: 'Secret' } }), {});
  assert.deepEqual(publicHomeGroupsByLinkedPages([{ id: 'a' }, { id: 'b' }, { id: 'c' }], [
    { linked_entity_id: 'a', is_public: true }, { linked_entity_id: 'a', is_public: false },
    { linked_entity_id: 'b', is_public: true },
  ]), [{ id: 'b' }, { id: 'c' }]);
});

test('promoted Home Game pages use Commander location and visibility, never ordinary club geocoding', () => {
  const page = { id: 'page', is_public: true, page_type: 'club', linked_entity_type: 'home_group', linked_entity_id: 'group',
    linked_venue_id: 88, location_city: 'Private Lane', metadata: { geocoded_locations: { lat: 10.123456 }, run_schedule: { door: 7 } } };
  const groups = new Map([['group', { id: 'group', social_page_id: 'page', name: 'Friday', city: 'Austin', state: 'TX', slug: 'friday' }]]);
  assert.equal(publicVenueSocialPage(page, new Map()), null);
  assert.equal(publicVenueSocialPage({ ...page, is_public: false }, groups), null);
  assert.equal(publicVenueSocialPage({ ...page, metadata: { home_listing: { paused: true } } }, groups), null);
  for (const page_type of ['club', 'home_game']) {
    const result = publicVenueSocialPage({ ...page, page_type }, groups);
    assert.equal(result.page_type, 'home_game');
    assert.equal(result.location_city, 'Austin');
    assert.equal(result.linked_venue_id, undefined);
    assert.equal(result.metadata, undefined);
    assert.doesNotMatch(JSON.stringify(result), /Private Lane|10.123456/);
  }
  const ordinary = { ...page, linked_entity_type: 'club' };
  assert.equal(publicVenueSocialPage(ordinary, groups), ordinary);
});

test('the venue list excludes paused and undecided linked pages', () => {
  for (const decision of [{ is_public: null }, { is_public: true, home_listing: { paused: true } }]) {
    assert.deepEqual(publicHomeGroupsByLinkedPages([{ id: 'g' }], [{ linked_entity_id: 'g', ...decision }]), []);
  }
});

test('actual venue UUID branch withholds private/unlisted groups and projects eligible settings', async () => {
  const venueSource = process.env.HG_PRIVACY_BEFORE === '1'
    ? execFileSync('git', ['show', 'HEAD:pages/api/poker/venues.js'], { encoding: 'utf8' })
    : fs.readFileSync(new URL('../pages/api/poker/venues.js', import.meta.url), 'utf8');
  const start = venueSource.indexOf('                  const { data: homeGroup');
  const end = venueSource.indexOf('              } else if (!isNaN(numericId)', start);
  assert.ok(start > 0 && end > start);
  // Execute the actual UUID branch in isolation, preserving its DB predicates,
  // response decisions and complete public projection. No rewritten adapter.
  const execute = new Function('isGroupPubliclyVisible', 'homeListingHidden', 'sb', 'req', 'res', 'id', 'jitterCoord', 'publicHomeGameSettings', 'venues', 'offeredGames', 'tournamentCard', 'venueTournaments',
    `return (async () => { ${venueSource.slice(start, end)}; return venues; })();`);
  for (const [isPrivate, listed, expected, paused = false, stale = false] of [
    [true, true, 404], [false, false, 404], [false, true, 200], [false, null, 404],
    [false, true, 404, true], [false, true, 404, false, true],
  ]) {
    const group = { id: 'group', inactivity_hidden_sent_at: stale ? '2026-12-01' : null, is_active: true, is_private: isPrivate, settings: { full_address: 'Secret', tables: [{ game_type: 'NLH', stakes: '1/2' }] } };
    const sb = { from(table) {
      const filters = [];
      const rows = table === 'commander_home_groups' ? [group] : [{ id: 'page', linked_entity_type: 'home_group', linked_entity_id: 'group', is_public: listed, home_listing: { paused } }];
      const q = { select() { return q; }, eq(key, value) { filters.push(row => row[key] === value); return q; }, async maybeSingle() { return { data: rows.find(row => filters.every(filter => filter(row))) || null, error: null }; } };
      return q;
    } };
    const res = { headers: {}, setHeader(key, value) { this.headers[key] = value; }, status(n) { this.statusCode = n; return this; }, json(body) { this.body = body; return this; } };
    const value = await execute(isGroupPubliclyVisible, homeListingHidden, sb, {}, res, 'group', () => ({ lat: 10, lng: 20 }), publicHomeGameSettings, [], offeredGames, tournamentCard, async () => new Map());
    assert.equal(res.statusCode || 200, expected);
    if (expected === 200) {
      assert.equal(value.length, 1);
      assert.equal(value[0].settings.full_address, undefined);
      assert.equal(value[0].latitude, 10);
      assert.deepEqual(value[0].daily_tournaments, []);
    }
  }
  // Revocable mixed lists are cached no longer than the public Home Games
  // directory itself (2026-11-30, src/lib/poker-near-me/venueApiCache.mjs):
  // the list used to be no-store, so every visitor paid a 2.5 s uncached read.
  assert.match(venueSource, /if \(!id && \(!effectiveType \|\| \['home_game', 'home_games'\]\.includes\(effectiveType\)\)\)[\s\S]*?venueCacheControl\(\{ req, homeGames: true \}\)/, 'revocable mixed lists use the short Home Games window');
  assert.match(venueSource.slice(venueSource.indexOf('// Phase 41: Native UUID lookup'), end), /Cache-Control.*no-store/, 'eligible UUID detail cannot be cached after privacy revocation');
});

const GROUP_ID = '00000000-0000-4000-8000-000000000001';
const REPORT_ID = '00000000-0000-4000-8000-000000000002';
const NATIVE_POST_ID = '00000000-0000-4000-8000-000000000003';

async function publicNativePosts({ expired = false, paused = false, privateGroup = false, active = true, listed = true, groupError = null, pageError = null, postError = null, offset = 0, limit = 20 } = {}) {
  const reads = [];
  const rows = {
    commander_home_groups: [{ id: GROUP_ID, club_code: 'SHARE', is_active: active, is_private: privateGroup, inactivity_hidden_sent_at: expired ? '2026-12-01' : null }],
    social_pages: [{ id: 'page', linked_entity_type: 'home_group', linked_entity_id: GROUP_ID, is_public: listed, home_listing: { paused } }],
    commander_home_posts: [
      { id: 'visible', group_id: GROUP_ID, is_published: true, visible_to: 'public', is_hidden: false,
        content: 'Meet at 123 Main Street', author: { display_name: '123 Main Street' },
        image_urls: ['https://example.org/room.jpg', 'https://example.org/123-Main-Street.jpg'],
        video_url: 'https://maps.apple.com/?q=home' },
      { id: 'legacy-null', group_id: GROUP_ID, is_published: true, visible_to: 'public', is_hidden: null },
      { id: 'hidden', group_id: GROUP_ID, is_published: true, visible_to: 'public', is_hidden: true },
      { id: 'draft', group_id: GROUP_ID, is_published: false, visible_to: 'public', is_hidden: false },
      { id: 'members', group_id: GROUP_ID, is_published: true, visible_to: 'members', is_hidden: false },
      { id: 'foreign', group_id: 'foreign', is_published: true, visible_to: 'public', is_hidden: false },
    ],
  };
  const sb = { from(table) {
    reads.push(table);
    const predicates = [];
    let bounds = null;
    const q = {
      select() { return q; }, eq(key, value) { predicates.push(row => row[key] === value); return q; },
      or(value) { assert.equal(value, 'is_hidden.is.null,is_hidden.eq.false'); predicates.push(row => row.is_hidden !== true); return q; },
      order() { return q; }, range(start, end) { bounds = [start, end]; return q; },
      maybeSingle() { return Promise.resolve(result(true)); },
      then(resolve, reject) { return Promise.resolve(result(false)).then(resolve, reject); },
    };
    function result(single) {
      const error = table === 'commander_home_groups' ? groupError : table === 'social_pages' ? pageError : postError;
      const matched = (rows[table] || []).filter(row => predicates.every(predicate => predicate(row)));
      return { data: single ? matched[0] || null : bounds ? matched.slice(bounds[0], bounds[1] + 1) : matched, error, count: matched.length };
    }
    return q;
  } };
  const routeSource = process.env.HG_PUBLIC_POSTS_BEFORE === '1'
    ? execFileSync('git', ['show', 'HEAD:pages/api/public/home-game/[code]/posts.js'], { encoding: 'utf8' })
    : fs.readFileSync(new URL('../pages/api/public/home-game/[code]/posts.js', import.meta.url), 'utf8');
  const module = { exports: {} };
  const mocks = {
    '../../../../../src/lib/home-games/locationUtils.js': { isGroupPubliclyVisible },
    '../../../../../src/lib/home-games/memberPrivacy.mjs': { publicLocationFilter },
    '../../../../../src/lib/home-games/publicVenueProjection.mjs': { homeListingHidden },
    '../../../../../src/lib/supabaseServerClient': { createClient: () => sb },
    '../../../../../src/lib/apiRateLimit': { LIMITS: { read: {} }, applyRateLimit: () => true },
    '../../../../../src/lib/apiErrorHandler': { reportApiError() {} },
  };
  const code = ts.transpileModule(routeSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  new Function('require', 'module', 'exports', code)(name => mocks[name], module, module.exports);
  const previous = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'fixture-not-a-secret';
  const res = { headers: {}, setHeader(key, value) { this.headers[key] = value; }, status(n) { this.statusCode = n; return this; }, json(body) { this.body = body; return this; } };
  try {
    await module.exports.default({ method: 'GET', headers: {}, query: { code: 'SHARE', offset, limit } }, res);
  } finally {
    if (previous === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previous;
  }
  return { ...res, reads };
}

test('a paused native feed cannot publish posts even with a stale public bit', async () => {
  for (const fields of [{ paused: true }, { listed: null }, { expired: true }]) {
    const result = await publicNativePosts(fields);
    assert.equal(result.statusCode, 404);
    assert.ok(!result.reads.includes('commander_home_posts'));
  }
});

test('public native feed excludes hidden/draft/member/foreign posts and keeps legacy NULL visibility', async () => {
  const result = await publicNativePosts();
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.body.data.posts.map(post => post.id), ['visible', 'legacy-null']);
  const [visible] = result.body.data.posts;
  assert.match(visible.content, /Contact The Host Directly/);
  assert.equal(visible.author.display_name, 'Host');
  assert.deepEqual(visible.image_urls, ['https://example.org/room.jpg']);
  assert.equal(visible.video_url, null);
  assert.equal(result.body.data.total, 2);
  assert.match(result.headers['Cache-Control'], /no-store/);
  const page = await publicNativePosts({ limit: 1, offset: 1 });
  assert.deepEqual(page.body.data.posts.map(post => post.id), ['legacy-null']);
  assert.equal(page.body.data.total, 2);
});

test('public native feed honors current private/inactive/unlisted parent before reading content', async () => {
  for (const options of [{ privateGroup: true }, { active: false }, { listed: false }]) {
    const result = await publicNativePosts(options);
    assert.equal(result.statusCode, 404);
    assert.ok(!result.reads.includes('commander_home_posts'));
    assert.match(result.headers['Cache-Control'], /no-store/);
  }
});

test('public native feed fails closed honestly when group/page/content reads are unavailable', async () => {
  for (const options of [{ groupError: { code: 'CONNECTION' } }, { pageError: { code: 'CONNECTION' } }, { postError: { code: 'CONNECTION' } }]) {
    const result = await publicNativePosts(options);
    assert.equal(result.statusCode, 500);
    assert.equal(result.body.success, false);
    assert.equal(result.body.data, undefined);
    assert.match(result.headers['Cache-Control'], /no-store/);
  }
});

function moderationFixture({ memberStatus = 'approved', role = 'co_host', foreign = false, severity = 'other', unknownAck = false, hidden = false } = {}) {
  let writes = 0;
  const report = { id: REPORT_ID, reported_type: 'post', reported_id: NATIVE_POST_ID, status: 'pending', content_author_id: 'writer', reason_category: severity };
  const post = { id: NATIVE_POST_ID, group_id: foreign ? 'foreign-group' : GROUP_ID, is_hidden: hidden };
  const tables = {
    commander_home_groups: [{ id: GROUP_ID, owner_id: 'host', is_active: true, is_private: true, inactivity_hidden_sent_at: null }],
    commander_home_members: [{ group_id: GROUP_ID, user_id: 'member', role, status: memberStatus }],
    commander_home_content_reports: [report], commander_home_posts: [post],
  };
  const client = {
    get writes() { return writes; }, report, post,
    async rpc(name, args) {
      assert.equal(name, 'list_home_group_reports_for_host');
      assert.equal(args.p_group_id, GROUP_ID);
      return { data: { success: true, reports: [report], total: 1 }, error: null };
    },
    from(table) {
      const predicates = [];
      let updates = null;
      const q = {
        select() { return q; }, eq(k, v) { predicates.push(row => row[k] === v); return q; },
        is(k, v) { predicates.push(row => row[k] === v); return q; },
        in(k, values) { predicates.push(row => values.includes(row[k])); return q; },
        update(value) { updates = value; return q; },
        async maybeSingle() { return result(true); },
        then(resolve, reject) { return Promise.resolve(result(false)).then(resolve, reject); },
      };
      function result(single) {
        const rows = (tables[table] || []).filter(row => predicates.every(predicate => predicate(row)));
        if (updates && rows.length) {
          writes += 1;
          for (const row of rows) Object.assign(row, updates);
          if (unknownAck) return { data: null, error: { message: 'Acknowledgment lost' } };
        }
        return { data: single ? rows[0] || null : rows, error: null };
      }
      return q;
    },
  };
  return client;
}

function loadModeration(client, userId) {
  const route = fs.readFileSync(new URL('../pages/api/commander/home-games/groups/[id]/posts.js', import.meta.url), 'utf8');
  const mocks = {
    '../../../../../../src/lib/supabaseServerClient': { createClient: () => client },
    '../../../../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: userId ? { id: userId } : null, error: null }) },
    '../../../../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: {} },
    '../../../../../../src/lib/home-games/socialPrivacyServer.mjs': { homeGameSocialWriteAccess },
  };
  const code = ts.transpileModule(route, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', 'process', code)(name => mocks[name], mod, mod.exports,
    { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'fixture-key', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fixture-public-key' } });
  return mod.exports.default;
}

async function runModeration(client, userId = 'host', method = 'PATCH') {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.statusCode = n; return this; }, json(body) { this.body = body; return this; } };
  await loadModeration(client, userId)({ method, headers: { authorization: 'Bearer synthetic-fixture-token' }, query: { id: GROUP_ID }, body: { report_id: REPORT_ID, action: 'hide' } }, res);
  return res;
}

test('deployed Home Games moderation rewrite selects the local authoritative alias before Commander catch-all', async () => {
  const { match, compile } = require('next/dist/compiled/path-to-regexp');
  const rules = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).rewrites;
  const route = (path) => {
    for (const rule of rules) {
      const result = match(rule.source)(path);
      if (!result) continue;
      return rule.destination.startsWith('https:')
        ? 'https://commander.smarter.poker' + compile(new URL(rule.destination).pathname)(result.params)
        : compile(rule.destination)(result.params);
    }
    return null;
  };
  const publicPath = `/api/commander/home-games/groups/${GROUP_ID}/posts`;
  assert.equal(route(publicPath), `/api/home-games/groups/${GROUP_ID}/posts`);
  for (const path of [`/api/commander/home-games/${GROUP_ID}/posts`, `/api/commander/home-games/groups/${GROUP_ID}`, '/api/commander/home-games/join/code', '/api/commander/activity']) {
    assert.equal(route(path), `https://commander.smarter.poker/api/${path.slice('/api/commander/'.length)}`, 'all unrelated canonical Commander paths retain external ownership');
  }
  const sb = moderationFixture();
  const actual = loadModeration(sb, 'host');
  const aliasPath = new URL('../pages/api/home-games/groups/[id]/posts.js', import.meta.url);
  const alias = fs.readFileSync(aliasPath, 'utf8');
  const code = ts.transpileModule(alias, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', code)(name => {
    const target = new URL(name + '.js', aliasPath);
    assert.equal(target.pathname, fileURLToPath(new URL('../pages/api/commander/home-games/groups/[id]/posts.js', import.meta.url)));
    return { default: actual, __esModule: true };
  }, mod, mod.exports);
  assert.equal(mod.exports.default, actual, 'alias is the same handler, no copied auth/write logic');
  const res = { headers: {}, setHeader(k,v){this.headers[k]=v;}, status(n){this.statusCode=n;return this;}, json(body){this.body=body;return this;} };
  await mod.exports.default({ method:'GET', headers:{authorization:'Bearer fixture'}, query:{id:GROUP_ID,moderation:'1',limit:'50',offset:'0'} },res);
  assert.equal(res.statusCode,200); assert.equal(res.body.reports[0].id,REPORT_ID);
  assert.match(res.headers['Cache-Control'],/no-store/);
});

test('native host moderation hides the reported post once without resolving the report', async () => {
  const sb = moderationFixture();
  const hidden = await runModeration(sb);
  assert.equal(hidden.statusCode, 200);
  assert.equal(hidden.body.post_id, NATIVE_POST_ID);
  assert.equal(hidden.body.report_id, REPORT_ID);
  assert.equal(hidden.body.awaiting_review, true);
  assert.equal(sb.report.status, 'pending');
  assert.equal(sb.post.is_hidden, true);
  assert.equal((await runModeration(sb)).statusCode, 200);
  assert.equal(sb.writes, 1, 'duplicate hide does not repeat mutation');
  const queue = await runModeration(sb, 'host', 'GET');
  assert.equal(queue.body.reports.length, 1);
  assert.equal(queue.body.reports[0].is_hidden, true, 'hidden content remains pending review, not falsely resolved');
});

test('native moderation hides a visible legacy NULL preimage exactly once', async () => {
  const sb = moderationFixture({ hidden: null });
  const hidden = await runModeration(sb);
  assert.equal(hidden.statusCode, 200);
  assert.equal(sb.post.is_hidden, true);
  assert.equal(sb.report.status, 'pending');
  assert.equal((await runModeration(sb)).statusCode, 200);
  assert.equal(sb.writes, 1);
});

test('native moderation requires canonical approved staff and excludes foreign/high-severity targets', async () => {
  assert.equal((await runModeration(moderationFixture(), null)).statusCode, 401);
  for (const memberStatus of ['pending', 'banned']) {
    const sb = moderationFixture({ memberStatus });
    assert.equal((await runModeration(sb, 'member')).statusCode, 403);
    assert.equal(sb.writes, 0);
  }
  assert.equal((await runModeration(moderationFixture(), 'member')).statusCode, 200, 'approved co-host can hide');
  for (const [options, expected] of [[{ foreign: true }, 404], [{ severity: 'illegal' }, 403], [{ role: 'member' }, 403]]) {
    const sb = moderationFixture(options);
    assert.equal((await runModeration(sb, options.role ? 'member' : 'host')).statusCode, expected);
    assert.equal(sb.writes, 0);
  }
});

test('an unconfirmed native hide fails honestly then recovers by persisted readback without duplicate mutation', async () => {
  const sb = moderationFixture({ unknownAck: true });
  assert.equal((await runModeration(sb)).statusCode, 503);
  assert.equal(sb.post.is_hidden, true);
  assert.equal((await runModeration(sb)).statusCode, 200);
  assert.equal(sb.writes, 1);
});

function loadNativeReader({ privateGroup = false, listed = true, active = true, member = null, userId = null, unavailable = false, forward = null } = {}) {
  const reads = [];
  const tables = {
    social_pages: [{ page_type: 'home_game', linked_entity_id: GROUP_ID, is_public: listed }],
    commander_home_groups: [{ id: GROUP_ID, owner_id: 'host', is_active: active, is_private: privateGroup, inactivity_hidden_sent_at: null }],
    commander_home_members: member ? [{ group_id: GROUP_ID, user_id: userId, role: 'member', status: member }] : [],
    commander_home_posts: [
      { id: 'public', group_id: GROUP_ID, is_published: true, is_hidden: false, visible_to: 'public' },
      { id: 'members', group_id: GROUP_ID, is_published: true, is_hidden: false, visible_to: 'members' },
      { id: 'hidden', group_id: GROUP_ID, is_published: true, is_hidden: true, visible_to: 'public' },
      { id: 'draft', group_id: GROUP_ID, is_published: false, is_hidden: false, visible_to: 'public' },
      { id: 'foreign', group_id: 'foreign', is_published: true, is_hidden: false, visible_to: 'public' },
    ],
  };
  let clientNumber = 0;
  const createClient = () => {
    const caller = clientNumber++ > 0;
    return { from(table) {
      reads.push({ table, caller });
      const predicates = [];
      const q = {
        select() { return q; }, eq(k, v) { predicates.push(row => row[k] === v); return q; },
        or(value) { assert.equal(value, 'is_hidden.is.null,is_hidden.eq.false'); predicates.push(row => row.is_hidden !== true); return q; },
        order() { return q; }, range() { return q; }, limit() { return q; },
        async maybeSingle() { return result(true); },
        then(resolve, reject) { return Promise.resolve(result(false)).then(resolve, reject); },
      };
      function result(single) {
        const rows = (tables[table] || []).filter(row => predicates.every(fn => fn(row)));
        return { data: single ? rows[0] || null : rows, count: rows.length, error: unavailable && table === 'commander_home_groups' ? { message: 'Unavailable' } : null };
      }
      return q;
    } };
  };
  const mocks = {
    '../../../../../src/lib/supabaseServerClient': { createClient },
    '../../../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: userId ? { id: userId } : null, error: null }) },
    '../../../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: {} },
    '../../../../../src/lib/home-games/socialPrivacyServer.mjs': { homeGameSocialWriteAccess },
  };
  const route = fs.readFileSync(new URL('../pages/api/commander/home-games/[id]/posts.js', import.meta.url), 'utf8');
  const code = ts.transpileModule(route, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', 'process', 'fetch', code)(name => mocks[name], mod, mod.exports,
    { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'fixture-key', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'fixture-public-key' } }, forward || (async () => { throw new Error('Unexpected network'); }));
  return { handler: mod.exports.default, reads };
}

async function runNative(options = {}, method = 'GET', body = {}) {
  const loaded = loadNativeReader(options);
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.statusCode = n; return this; }, json(value) { this.body = value; return this; }, send(value) { this.body = value; return this; } };
  await loaded.handler({ method, headers: options.userId ? { authorization: 'Bearer fixture', 'x-idempotency-key': 'stable-fixture-key' } : {}, query: { id: GROUP_ID }, body }, res);
  return { ...res, reads: loaded.reads };
}

test('native post reader preserves approved-only access and caller-scoped hidden/published filters', async () => {
  assert.equal((await runNative()).statusCode, 401, 'anonymous access is not newly exposed');
  const memberRead = await runNative({ member: 'approved', userId: 'viewer' });
  assert.equal(memberRead.statusCode, 200);
  assert.deepEqual(memberRead.body.data.posts.map(row => row.id), ['public', 'members']);
  assert.equal(memberRead.reads.find(row => row.table === 'commander_home_posts').caller, true, 'post rows are still caller RLS scoped');
  assert.match(memberRead.headers['Cache-Control'], /no-store/);
  for (const options of [{ privateGroup: true, userId: 'viewer' }, { userId: 'viewer' }, { active: false, member: 'approved', userId: 'viewer' }]) {
    const denied = await runNative(options);
    assert.equal(denied.statusCode, 403);
    assert.equal(denied.reads.some(row => row.table === 'commander_home_posts'), false);
  }
  for (const member of ['approved', 'pending', 'banned']) {
    const read = await runNative({ privateGroup: true, member, userId: 'viewer' });
    assert.equal(read.statusCode, member === 'approved' ? 200 : 403);
    if (member === 'approved') assert.deepEqual(read.body.data.posts.map(row => row.id), ['public', 'members']);
  }
  assert.equal((await runNative({ privateGroup: true, listed: false, userId: 'host' })).statusCode, 200);
  assert.equal((await runNative({ unavailable: true, userId: 'viewer' })).statusCode, 503);
});

test('native post creation forwards the original canonical contract without manufacturing success or retrying writes', async () => {
  let calls = 0;
  const body = { content: 'Preserved content', visible_to: 'members' };
  const forward = async (url, options) => {
    calls += 1;
    assert.equal(url, `https://commander.smarter.poker/api/home-games/${GROUP_ID}/posts`);
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    assert.equal(options.headers['X-Idempotency-Key'], 'stable-fixture-key');
    assert.deepEqual(JSON.parse(options.body), body);
    return { status: 409, text: async () => '{"success":false,"error":"canonical refusal"}', headers: new Map([['content-type', 'application/json']]) };
  };
  const response = await runNative({ userId: 'viewer', forward }, 'POST', body);
  assert.equal(response.statusCode, 409);
  assert.equal(calls, 1);
  assert.equal(response.reads.length, 0, 'canonical creation does not introduce a new local write');
  calls = 0;
  const failed = await runNative({ userId: 'viewer', forward: async () => { calls += 1; throw new Error('Acknowledgment lost'); } }, 'POST', body);
  assert.equal(failed.statusCode, 502);
  assert.equal(calls, 1);
  assert.match(failed.body.error, /Unconfirmed/);
});

test('actual moderation continuation retains rows on failure, advances empty slices, deduplicates and guards concurrent loads', async () => {
  const dashboard = fs.readFileSync(new URL('../pages/hub/home-games/[slug]/dashboard.js', import.meta.url), 'utf8');
  const start = dashboard.indexOf('  const load = useCallback(async (append = false)', dashboard.indexOf('function ModerationTab'));
  const end = dashboard.indexOf('  }, [token, group?.id]);', start) + '  }, [token, group?.id]);'.length;
  assert.ok(start > 0 && end > start, 'execute the maintained callback, not a replacement implementation');
  const state = { reports: [], hasMore: false, err: '', loading: false, loadingMore: false };
  const nextOffset = { current: 0 }, loadInFlight = { current: false }, loadGeneration = { current: 1 };
  const requests = [];
  let release;
  const answers = [
    { reports: [{ id: 'a', content: 'first' }], next_offset: 50, has_more: true },
    { reports: [], next_offset: 100, has_more: true },
    new Error('Unavailable'),
    { reports: [{ id: 'a', content: 'updated' }, { id: 'b' }], next_offset: 150, has_more: false },
  ];
  const apiFetch = async url => {
    requests.push(url);
    if (requests.length === 1) await new Promise(resolve => { release = resolve; });
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const setters = ['reports', 'hasMore', 'loadingMore', 'loading', 'err'].map(key => value => { state[key] = typeof value === 'function' ? value(state[key]) : value; });
  const load = new Function('useCallback', 'token', 'group', 'apiFetch', 'nextOffset', 'loadInFlight', 'loadGeneration', 'setReports', 'setHasMore', 'setLoadingMore', 'setLoading', 'setErr', `${dashboard.slice(start, end)}; return load;`)(fn => fn, 'fixture-token', { id: GROUP_ID }, apiFetch, nextOffset, loadInFlight, loadGeneration, ...setters);
  const first = load();
  await load(true);
  assert.equal(requests.length, 1, 'the ref blocks a second request before React can rerender');
  release(); await first;
  await load(true);
  assert.equal(nextOffset.current, 100, 'empty filtered slice still advances the authoritative raw offset');
  assert.equal(state.hasMore, true);
  await load(true);
  assert.equal(state.err, 'Unavailable');
  assert.deepEqual(state.reports, [{ id: 'a', content: 'first' }]);
  assert.equal(nextOffset.current, 100, 'failure preserves retry position');
  await load(true);
  assert.deepEqual(state.reports, [{ id: 'a', content: 'updated' }, { id: 'b' }]);
  assert.equal(state.hasMore, false);
  assert.deepEqual(requests.map(url => Number(new URL(url, 'https://fixture.invalid').searchParams.get('offset'))), [0, 50, 100, 100]);
  assert.equal(loadInFlight.current, false);
  assert.equal(state.loadingMore, false);
  assert.match(dashboard, /hasMore \? 'No Pending Items In This Slice\. More Reports Are Available\.'/);
  assert.match(dashboard, /onClick=\{\(\) => load\(hasMore\)\}[^\n]*minHeight: 44/);
});

test('room cameras restrict group access, including private rooms and stale reservations', async () => {
  const { roomAccess, roomScope, roomGrant, activeCamera } = await import('../src/lib/roomLive.mjs');
  const scope = { kind: 'group', id: 'group' };
  assert.equal(roomScope({ venue: '1', group: 'anything' }), null);
  assert.equal(roomScope({ venue: '-1' }), null);
  assert.equal(roomScope({ group: ['group'] }), null);
  assert.equal((await roomAccess(fixture(), scope, 'host')).host, true);
  for (const member of [null, 'pending', 'declined', 'banned']) {
    assert.equal(await roomAccess(fixture({ member }), scope, 'viewer'), null);
  }
  assert.equal(await roomAccess(fixture({ active: false }), scope, 'host'), null);
  assert.equal(await roomAccess(fixture({ member: 'approved', bannedAt: '2026-01-01' }), scope, 'viewer'), null);
  assert.equal((await roomAccess(fixture({ member: 'approved' }), scope, 'viewer')).host, false);
  await assert.rejects(roomAccess(fixture({ error: new Error('offline') }), scope, 'host'));
  assert.deepEqual(roomGrant('name', false), {
    room: 'name', roomJoin: true, roomAdmin: false, roomList: false, roomCreate: false,
    canPublish: false, canPublishData: false, canSubscribe: true,
  });
  const name = 'camera.group.group.9aba6fb8-2bcc-4889-92e4-ca3d910aab8d';
  const service = {
    listRooms: async () => [{ name: name.replace('group.group', 'group.other') }, { name }],
    listParticipants: async id => { assert.equal(id, name); return []; },
  };
  assert.equal(await activeCamera(service, scope), null);
  service.listParticipants = async () => [{ identity: 'camera', tracks: [] }];
  assert.equal(await activeCamera(service, scope), null, 'a viewer must wait for actual video');
  assert.equal(await activeCamera(service, scope, { publishing: true }), name, 'a second publisher cannot take an occupied camera');
  service.listParticipants = async () => [{ identity: 'camera', tracks: [{ type: 1, muted: false }] }];
  assert.equal(await activeCamera(service, scope), name);
});

test('camera issuer grants only camera video to a consenting host and read-only access to a member', async () => {
  const config = {
    LIVEKIT_API_KEY: 'fixture', LIVEKIT_API_SECRET: 'non-production-camera-test-fixture-000000000',
    NEXT_PUBLIC_LIVEKIT_URL: 'wss://camera.invalid',
  };
  const camera = await import('../src/lib/roomLive.mjs');
  const sdk = await import('livekit-server-sdk');
  const group = '07c6f44d-e041-43d0-b7f7-bbcf60933c29';
  let id = 'host';
  let member = 'approved';
  let active;
  let hasTrack = false;
  const games = [];
  let alerts = 0;
  let reserved = false;
  let authorityAvailable = true;
  let streamOn = true;
  const claimStart = async (fn, params) => {
    if (fn === 'hg_live_alert') {
      assert.equal(params.p_group_id, 'group');
      assert.equal(params.p_session_id, active.split('.').at(-1));
      // The database excludes the sender from the alert: the person filming, not always the owner.
      assert.equal(params.p_publisher, 'host');
      alerts += 1;
      return { data: { success: true, total: 1 } };
    }
    assert.equal(fn, 'fn_try_cron_lock');
    assert.equal(params.p_lock_name, 'room-camera:group:group');
    assert.equal(params.p_ttl_seconds, 45);
    assert.ok(params.p_owner_id);
    if (!authorityAvailable) return { error: { code: 'unavailable' } };
    const winner = !reserved;
    reserved = true;
    return { data: winner };
  };
  const mocks = {
    'node:crypto': require('node:crypto'),
    '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: { id } }) },
    '../../../src/lib/supabaseServerClient': { createClient: () => ({ ...fixture({ member, games }), rpc: claimStart }) },
    '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: {} },
    '../../../src/lib/server/serviceRoleKey': SERVICE_ROLE_KEY_DOUBLE,
    '../../../src/lib/home-games/featureSwitches.mjs': {
      FEATURE_PAUSED: 'FEATURE_PAUSED', pausedMessage: () => 'Stream The Room Is Paused Right Now. Try Again Later.',
      featureOn: async (_db, key) => { assert.equal(key, 'stream_the_room'); return streamOn; },
    },
    '../../../src/lib/roomLive.mjs': { ...camera, roomScope: body => {
      assert.deepEqual(camera.roomScope(body), { kind: 'group', id: group });
      return { kind: 'group', id: 'group' };
    } },
    'livekit-server-sdk': { ...sdk, RoomServiceClient: class {
      async listRooms() { return active ? [{ name: active }] : []; }
      async listParticipants() { return [{ identity: 'camera', tracks: hasTrack ? [{ type: sdk.TrackType.VIDEO }] : [] }]; }
      async deleteRoom(name) { assert.equal(name, active); active = null; }
    } },
  };
  const sourceText = fs.readFileSync(new URL('../pages/api/live/room-camera.js', import.meta.url), 'utf8');
  const code = ts.transpileModule(sourceText, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', 'process', code)(key => mocks[key], mod, mod.exports, { env: config });
  const execute = async (action, extra) => {
    const res = { setHeader() {}, status(n) { this.code = n; return this; }, json(body) { this.body = body; } };
    await mod.exports.default({ method: 'POST', headers: { authorization: 'Bearer test' }, body: { action, group, ...extra } }, res);
    return res;
  };
  assert.equal((await execute('publish')).code, 403);
  // Stream the Room paused by staff: no new camera and no pairing; the
  // consent check still answers first for a request that could never publish.
  streamOn = false;
  id = 'host';
  const pausedPair = await execute('pair');
  assert.equal(pausedPair.code, 503);
  assert.equal(pausedPair.body.code, 'FEATURE_PAUSED');
  assert.equal((await execute('publish', { consent: true })).code, 503);
  streamOn = true;
  const verifier = new sdk.TokenVerifier(config.LIVEKIT_API_KEY, config.LIVEKIT_API_SECRET);
  const pairing = (await execute('pair')).body;
  const display = await verifier.verify(pairing.token);
  const remote = await verifier.verify((await execute('remote', { ticket: pairing.ticket })).body.token);
  assert.match(remote.video.room, /^companion\./);
  assert.equal(remote.video.room, display.video.room);
  for (const claim of [remote, display]) {
    assert.equal(claim.video.canPublish, false);
    assert.equal(claim.video.canSubscribe, false);
    assert.equal(claim.video.canPublishData, true);
  }
  assert.equal((await execute('remote', { ticket: pairing.ticket.replace(/\.\d+\./, '.1000000000000.') })).code, 403);
  assert.equal((await execute('remote', { ticket: null })).code, 403);
  assert.equal((await execute('remote', { ticket: pairing.ticket.replace(/^tv/, 'camera') })).code, 403);
  const overlap = await Promise.all([execute('publish', { consent: true }), execute('publish', { consent: true })]);
  assert.equal(overlap.filter(r => r.code === 409).length, 1);
  assert.equal(overlap.filter(r => r.body.token).length, 1);
  const grant = overlap.find(r => r.body.token).body;
  const claim = await verifier.verify(grant.token);
  assert.ok(claim.exp - Math.floor(Date.now()/1000) <= 30);
  assert.equal(claim.video.canSubscribe, false);
  assert.deepEqual(claim.video.canPublishSources, ['camera']);
  active = claim.video.room;
  reserved = false; // The start reservation expires, but provider occupancy must still hold.
  assert.equal((await execute('publish', { consent: true })).code, 409);
  assert.equal((await execute('watch')).code, 409);
  assert.equal((await execute('announce', grant.binding)).code, 409);
  assert.equal(alerts, 0);
  hasTrack = true;
  assert.equal((await execute('announce', grant.binding)).body.total, 1);
  id = 'viewer';
  assert.equal((await execute('pair')).code, 403);
  assert.equal((await execute('remote', { ticket: pairing.ticket })).code, 403);
  assert.equal((await execute('publish', { consent: true })).code, 403);
  assert.equal((await execute('stop', { session: active })).code, 403);
  const ticket = (await execute('watch')).body;
  const { withdrawal } = (await execute('inspect')).body;
  assert.ok(withdrawal);
  assert.equal(ticket.withdrawal, withdrawal);
  assert.equal((await execute('withdraw', { withdrawal })).code, 403);
  assert.equal((await execute('withdraw', { withdrawal: withdrawal + 'tamper', inView: true })).code, 409);
  assert.equal((await execute('announce', ticket.binding)).code, 403);
  assert.equal((await execute('announce', grant.binding)).code, 403);
  assert.equal(alerts, 1);
  const watch = await verifier.verify(ticket.token);
  assert.ok(grant.allowed?.includes(watch.sub), 'issuer must authorize this viewer on the publisher');
  assert.notEqual(watch.sub, id);
  assert.equal(ticket.allowed, undefined);
  assert.equal((await execute('access', ticket.binding)).body.host, false);
  assert.equal((await execute('access', grant.binding)).code, 403);
  assert.equal((await execute('access', { ...ticket.binding, session: active + 'other' })).code, 403);
  member = 'banned';
  assert.equal((await execute('withdraw', { withdrawal, inView: true })).code, 403);
  assert.equal((await execute('access', ticket.binding)).code, 403);
  assert.equal((await execute('watch')).code, 403);
  assert.equal(watch.video.room, active);
  assert.equal(watch.video.canPublish, false);
  assert.equal(watch.video.canSubscribe, true);
  id = 'host';
  const updated = await execute('access', grant.binding);
  assert.equal(updated.body.allowed.includes(watch.sub), false);
  assert.equal(updated.body.token, undefined);
  assert.equal((await execute('stop', { session: 'old' })).code, 409);
  assert.equal((await execute('stop', { session: active })).body.live, false);
  assert.equal((await execute('watch')).code, 409);
  id = 'viewer';
  member = 'approved';
  active = claim.video.room;
  assert.equal((await execute('withdraw', { withdrawal, inView: true })).body.live, false);
  assert.equal(active, null);
  id = 'host';
  const early = (await execute('publish', { consent: true })).body;
  active = early.binding.session;
  id = 'viewer';
  assert.equal((await execute('withdraw', { withdrawal, inView: true })).code, 409);
  id = 'host';
  games.push({ group_id: 'group', id: 'first', status: 'in_progress' });
  const linked = (await execute('access', early.binding)).body.binding;
  assert.deepEqual(linked.games, ['first']);
  assert.equal((await execute('access', { ...linked, games: [] })).code, 403);
  games[0].status = 'completed';
  games.push({ group_id: 'group', id: 'next', status: 'in_progress' });
  assert.equal((await execute('access', linked)).code, 409);
  assert.equal(active, null);
  reserved = false;
  const next = (await execute('publish', { consent: true })).body.binding;
  assert.deepEqual(next.games, ['next']);
  active = next.session;
  games[1].status = 'cancelled';
  assert.equal((await execute('access', next)).code, 409);
  assert.equal(active, null);
  authorityAvailable = false;
  assert.equal((await execute('publish', { consent: true })).code, 503);
});

test('camera preview is local until consent and Stop Now releases the camera and disconnects', async () => {
  const React = require('react');
  const { create, act } = require('react-test-renderer');
  const page = fs.readFileSync(new URL('../pages/room-live.js', import.meta.url), 'utf8');
  const js = ts.transpileModule(page, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const actions = [];
  let autoEnd;
  let stopped = false;
  let disconnected = false;
  let sent = false;
  let live = false;
  let audience = ['approved'];
  let denied = false;
  let tick;
  let permissions;
  const track = { stop: () => { stopped = true; } };
  const mock = {
    'next/head': { default: () => null },
    'next/router': { useRouter: () => ({ isReady: true, query: { group: 'test' }, asPath: '/room-live?group=test' }) },
    '../src/lib/authUtils': { getFreshAccessToken: () => 'fixture', getAuthUserId: () => 'owner' },
    '../src/components/home-games/RoomCompanion': { RoomCompanion: () => null, CameraHealth: () => null, ViewerAlerts: () => null },
    '../src/lib/roomCameraMedia.mjs': { ...await import('../src/lib/roomCameraMedia.mjs'), readFloor: async () => null },
    'livekit-client': { RoomEvent: {}, Track: { Source: { Camera: 'camera' } }, Room: class {
      remoteParticipants = new Map(); on() {} removeAllListeners() {} async connect() {}
      disconnect() { disconnected = true; }
      localParticipant = {
        setTrackSubscriptionPermissions(all, viewers) { assert.equal(all, false); permissions = viewers; },
        publishTrack: async t => { sent = t === track && permissions?.[0]?.participantIdentity === 'approved'; },
      };
    } },
  };
  const mod = { exports: {} };
  const request = async (_, options) => {
    const { action, consent } = JSON.parse(options.body);
    actions.push({ action, consent });
    return denied ? { ok: false, status: 403, json: async () => ({ error: 'Denied' }) }
      : { ok: true, json: async () => ({ host: true, live, binding: { session: 'session', publisher: action === 'publish' }, allowed: audience }) };
  };
  const mediaDevices = { async getUserMedia(options) {
    assert.equal(options.audio, false);
    return { getVideoTracks: () => [track] };
  } };
  new Function('require', 'module', 'exports', 'window', 'navigator', 'fetch', 'document', 'setTimeout', js)(
    key => mock[key] || require(key), mod, mod.exports, {
      addEventListener() {}, removeEventListener() {},
      setInterval(fn) { tick = fn; return fn; },
      clearInterval(fn) { if (tick === fn) tick = null; },
    }, { mediaDevices }, request, { addEventListener() {}, removeEventListener() {} }, (fn, duration) => {
      if (duration === 120 * 60000) autoEnd = fn;
      return setTimeout(fn, duration);
    });
  let view;
  await act(async () => {
    view = create(React.createElement(mod.exports.default), { createNodeMock: () => ({ play: async () => {} }) });
  });
  const button = label => view.root.findAllByType('button').find(b => b.props.children === label);
  assert.equal(actions.length, 1);
  live = true;
  await act(async () => tick());
  assert.ok(button('Watch Live'));
  live = false;
  await act(async () => tick());
  assert.equal(button('Watch Live'), undefined);
  await act(async () => button('Preview Camera').props.onClick());
  assert.equal(button('Go Live').props.disabled, true);
  assert.equal(actions.length, 3);
  await act(async () => view.root.findByType('input').props.onChange({ target: { checked: true } }));
  await act(async () => button('Go Live').props.onClick());
  assert.deepEqual(actions[3], { action: 'publish', consent: true });
  assert.ok(sent);
  assert.ok(button('Withdraw Consent'));
  await act(async () => button('Privacy Pause').props.onClick());
  assert.equal(track.enabled, false);
  assert.equal(button('Resume Camera').props.disabled, true);
  await act(async () => view.root.findByType('input').props.onChange({ target: { checked: true } }));
  await act(async () => button('Resume Camera').props.onClick());
  assert.equal(track.enabled, true);
  assert.equal(actions[4].action, 'announce');
  audience = [];
  await act(async () => tick());
  assert.deepEqual(permissions, []);
  assert.equal(actions.at(-1).action, 'access');
  await act(async () => button('Stop Now').props.onClick());
  assert.ok(stopped && disconnected);
  await act(async () => tick());
  audience = ['approved'];
  await act(async () => button('Preview Camera').props.onClick());
  await act(async () => view.root.findByType('input').props.onChange({ target: { checked: true } }));
  await act(async () => button('Go Live').props.onClick());
  stopped = disconnected = false;
  await act(async () => autoEnd());
  assert.ok(stopped && disconnected);
  assert.equal(button('Copy Viewer Link'), undefined);
  await act(async () => tick());
  await act(async () => button('Preview Camera').props.onClick());
  await act(async () => view.root.findByType('input').props.onChange({ target: { checked: true } }));
  await act(async () => button('Go Live').props.onClick());
  stopped = disconnected = false;
  denied = true;
  await act(async () => tick());
  assert.ok(stopped && disconnected);
  assert.equal(button('Copy Viewer Link'), undefined);
  await act(async () => view.unmount());
  assert.equal(tick, null);
});

test('venue room camera never treats a linked Home Game as a commercial broadcast', async () => {
  const { roomAccess } = await import('../src/lib/roomLive.mjs');
  const db = venue => ({ from(name) {
    return { select(){ return this; }, eq(){ return this; }, in(){ return this; }, or(){ return this; },
      limit(){ return this; }, maybeSingle(){ return { data: name === 'poker_venues' ? venue : null }; } };
  } });
  const access = details => roomAccess(db({ is_active: true, commander_tier: 'club', venue_type: 'poker_club',
    name: 'Club', home_group_id: null, ...details }), { kind: 'venue', id: '12' }, 'viewer');
  assert.equal(await access({ venue_type: 'home_group', home_group_id: 'group' }), null);
  assert.equal(await access({ venue_type: 'home_game' }), null);
  assert.equal(await access({ home_group_id: 'group' }), null);
  assert.equal(await access({ commander_tier: 'home_game' }), null);
  assert.equal(await access({ is_active: false }), null);
  assert.equal((await access({})).host, false);
});

test('commercial camera permissions use active membership and publisher-selected privacy', async () => {
  const { eligibleVenueMember, activeCamera } = await import('../src/lib/roomLive.mjs');
  const member = { membership_active: true, membership_status: 'active' };
  assert.equal(eligibleVenueMember(member), true);
  assert.equal(eligibleVenueMember({ ...member, membership_active: false }), false);
  assert.equal(eligibleVenueMember({ ...member, membership_status: 'banned' }), false);
  assert.equal(eligibleVenueMember({ ...member, membership_expires: '2000-01-01' }), false);
  assert.equal(eligibleVenueMember({ ...member, membership_expires_at: 'invalid' }), false);
  const name = 'camera.venue.51.members.9aba6fb8-2bcc-4889-92e4-ca3d910aab8d';
  const service = {
    listRooms: async () => [{ name }],
    listParticipants: async () => [{ identity: 'camera', tracks: [{ type: 1 }] }],
  };
  assert.equal(await activeCamera(service, { kind: 'venue', id: '51' }), name);
  assert.equal(await activeCamera(service, { kind: 'venue', id: '5' }), null);
});

test('room broadcast delay never uses a newer frame and data saver reduces capture', async () => {
  const { takeDueFrame, cameraConstraints } = await import('../src/lib/roomCameraMedia.mjs');
  const frames = [0, 100, 200].map(timestamp => ({ timestamp }));
  assert.equal(takeDueFrame(frames, 4999, 5000), undefined);
  assert.deepEqual(takeDueFrame(frames, 5199, 5000), { timestamp: 100 });
  assert.deepEqual(frames, [{ timestamp: 200 }]);
  const power = cameraConstraints({ power: true });
  assert.equal(power.video.frameRate.max, 10);
  assert.equal(power.audio, false);
  const low = cameraConstraints({ saver: true, front: true });
  assert.equal(low.audio, false);
  assert.equal(low.video.facingMode.ideal, 'user');
  assert.ok(low.video.frameRate.max <= 15);
  assert.ok(low.video.width.ideal < cameraConstraints({}).video.width.ideal);
  const portrait = cameraConstraints({ portrait: true, saver: true, delay: 15 });
  assert.equal(portrait.video.width.ideal, low.video.height.ideal);
  assert.equal(portrait.video.height.ideal, low.video.width.ideal);
  assert.equal(portrait.audio, false);
});

test('camera privacy hold replaces the last frame with black and flushes queued and in-flight video before reconsent', async () => {
  const source = fs.readFileSync(new URL('../src/lib/roomCameraMedia.mjs', import.meta.url), 'utf8');
  const segment = source.slice(source.indexOf('export function takeDueFrame'), source.indexOf('const uniqueLabels'));
  let tick, time = 0, shown, current, release;
  let canvas = 0, shield;
  const track = { stop() {} };
  const document = { createElement() {
    const output = ++canvas === 2;
    return {
      getContext: () => ({
        drawImage(frame) { if (output) shown = frame.color; },
        fillRect(...rect) { if (output) shown = 'black'; else shield = rect; },
      }),
      captureStream: () => ({ getVideoTracks: () => [track] }),
      toBlob(fn) { assert.deepEqual(shield, [0, 180, 640, 180]); shield = undefined; fn({color:current,size:20}); },
    };
  } };
  const delayed = new Function('document','setInterval','clearInterval','performance','createImageBitmap',
    segment.replaceAll('export function', 'function') + '\nreturn bufferedCamera;')(
    document, fn => { tick = fn; }, () => {}, { now: () => time }, frame =>
      frame.color === 'inflight' ? new Promise(resolve => { release = () => resolve({ ...frame, close() {} }); })
        : Promise.resolve({ ...frame, close() {} }));
  const buffer = delayed({ videoWidth: 640, videoHeight: 360, readyState: 2 }, 5, assert.fail, true);
  current = 'live'; await tick();
  time = 5000; current = 'inflight'; await tick();
  assert.equal(await buffer.firstFrame, track);
  assert.equal(shown, 'live');
  time = 10000; current = 'queued'; const decoding = tick();
  buffer.hold(true);
  assert.equal(shown, 'black');
  release(); await decoding;
  time = 16000; await tick();
  assert.equal(shown, 'black');
  buffer.hold(false);
  current = 'fresh'; await tick();
  time = 20999; await tick();
  assert.equal(shown, 'black');
  time = 21000; await tick();
  assert.equal(shown, 'fresh');
  buffer.dispose();
});

test('room floor limits private details, counts held seats once and checks destinations', async () => {
  const { homeSummary, venueSummary } = await import('../src/lib/roomCameraMedia.mjs');
  const game = { id: 'g', waiting: 3, tables: [
    { capacity: 6, status: 'running', gameType: 'PLO', stakes: '1/2', seats: [
      { status: 'seated', name: 'Private' }, { status: 'reserved' },
    ], offers: [5] },
    { capacity: 4, status: 'open_for_rsvp', seats: [] },
  ] };
  const calendar = [{ game_id: 'g', group_id: 'h', group_slug: 'club', address: 'Hidden' }];
  const board = { events: [game], canReserve: true };
  assert.deepEqual(homeSummary(board, calendar, 'h'), {
    tables: 1, seated: 1, waiting: 3, open: 3, games: ['PLO 1/2'],
    join: '/hub/home-games/club?lineupEvent=g#lineup',
    reserve: '/hub/home-games/club?lineupEvent=g&rsvpAction=seat#lineup', directions: null,
  });
  calendar[0].address_visible = true;
  assert.match(homeSummary(board, calendar, 'h').directions, /destination=Hidden$/);
  assert.equal(homeSummary(board, calendar, 'other').directions, null);
  board.canReserve = false;
  assert.equal(homeSummary(board, calendar, 'h').reserve, null);
  const venue = { id: 1, latitude: 10, longitude: 20 };
  assert.equal(venueSummary({ venue }, '2'), null);
  assert.match(venueSummary({ venue }, '1').directions, /10%2C20$/);
  venue.location_quality = { status: 'conflict' };
  const result = venueSummary({ venue, links: { waitlist_join: 'https://example.org' } }, '1');
  assert.equal(result.directions, null);
  assert.equal(result.join, null);
});

test('camera health counts only valid home cameras and discloses no viewer identity',async()=>{
  const group='55555555-1111-2222-3333-123456789abc';
  const calls=[];
  const prefix='camera.group.'+group+'.';
  const rooms=[0,1,2,3].map(i=>prefix+group.slice(0,-1)+i);
  const service={
    listRooms:async()=>[...rooms,'unrelated',prefix+'invalid',prefix+group+'.extra','camera.venue.1.'+group].map(name=>({name})),
    listParticipants:async name=>{
      calls.push(name);
      const i=rooms.indexOf(name);
      if(i===2)throw new Error('Disconnected');
      return [{identity:i===3?'viewer':'camera',tracks:[{type:1,muted:i===1}]}];
    }
  };
  assert.deepEqual(await cameraHealth(service),{cameras:1,pausedOrStarting:1,unavailable:2});
  assert.deepEqual(calls,rooms);
});
