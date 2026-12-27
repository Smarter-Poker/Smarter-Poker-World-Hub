// The host is told once a day about each follower OF EACH PAGE. The lookup
// that stops repeats matched the follower alone, so a player who followed two
// of one host's games was announced for the first and never for the second,
// whose request then waited for an approval nobody knew about.
//   ROUTE_SOURCE_REF=origin/main node --experimental-vm-modules --test <this file>
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadRoute, routeSource } from './helpers/route-harness.mjs';

const pages = { friday: { id: 'page-1', slug: 'friday', name: 'Friday', page_type: 'home_game', is_public: true, linked_entity_id: 'g1', follower_count: 0 },
  sunday: { id: 'page-2', slug: 'sunday', name: 'Sunday', page_type: 'home_game', is_public: true, linked_entity_id: 'g2', follower_count: 0 } };

function database(queue = false) {
  const notices = [];
  const from = table => {
    const where = [];
    let insert = null;
    const rows = () => {
      if (insert) { if (table === 'notifications') notices.push({ ...insert, created_at: new Date().toISOString() }); return []; }
      const pick = list => list.filter(row => where.every(([key, value]) => {
        const json = /^data->>(\w+)$/.exec(key);
        return String(json ? row.data?.[json[1]] : row[key]) === String(value);
      }));
      if (table === 'social_pages') return pick(Object.values(pages));
      if (table === 'commander_home_groups') return pick([{ id: 'g1', owner_id: 'host', name: 'Friday' }, { id: 'g2', owner_id: 'host', name: 'Sunday' }]);
      if (queue && table === 'social_page_followers') return pick([{id:'r1',page_id:'page-1',status:'pending',user_id:'ana'}, {id:'r2',page_id:'page-1',status:'approved',user_id:'lee'}]);
      if (table === 'profiles') return [{ display_name: 'Ana Rivers' }];
      if (table === 'notifications') return pick(notices);
      return [];
    };
    const query = {
      select: () => query, in: () => query, gte: () => query, limit: () => query, order: () => query,
      eq(key, value) { where.push([key, value]); return query; },
      filter(key, _op, value) { where.push([key, value]); return query; },
      insert(row) { insert = row; return query; },
      maybeSingle: async () => ({ data: rows()[0] || null, error: null }),
      then: (done, failed) => Promise.resolve({ data: rows(), error: null }).then(done, failed),
    };
    return query;
  };
  return { notices, client: { from, auth: { getUser: async () => ({ data: { user: { id: 'ana' } }, error: null }) } } };
}

test('following a second page of the same host is its own news, and a repeat is not', async () => {
  const { notices, client } = database();
  const { default: handler } = await loadRoute('pages/api/public/home-games/[slug]/follow.js', {
    imports: {
      supabaseServerClient: { createClient: () => client },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: 1, write: 1 } },
      apiErrorHandler: { reportApiError: () => {} },
      pushNotifications: { sendPushNotification: async () => {} },
      socialFollowPrivacy: { homeGameFollowContext: async () => ({ homeGame: true, active: true, denied: false }) },
    },
    globals: { process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'fixture' } } },
  });
  const follow = async slug => {
    const res = { statusCode: 0, headersSent: false, setHeader() {}, status(code) { this.statusCode = code; return this; }, json() { this.headersSent = true; return this; }, end() { return this; } };
    await handler({ method: 'POST', query: { slug }, headers: { authorization: 'Bearer fixture' }, body: {} }, res);
    assert.equal(res.statusCode, 201);
  };
  await follow('friday');
  await follow('friday');
  await follow('sunday');
  assert.equal(notices[0].link, 'https://smarter.poker/hub/commander/home-games/g1/manage?tab=saves');
  assert.deepEqual(notices.map(notice => notice.data.page_id), ['page-1', 'page-2']);
});

test('the notice names its type once', async () => {
  const source = await routeSource('pages/api/public/home-games/[slug]/follow.js');
  assert.equal(source.match(/type: 'home_game_new_follower'/g).filter(Boolean).length, 2, 'one bell row and one push payload');
});

test('only verified staff see pending requests and public lists still contain approved rows only', async () => {
  const { client } = database(true);
  const { default: handler } = await loadRoute('pages/api/social/pages/follow.js', {
    imports: {
      supabaseServerClient: { createClient: () => client },
      'auth-middleware': { optionalAuth: async req => ({id:req.viewer}), requireAuth: async () => null },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: {read:1} },
      apiErrorHandler: { reportApiError: () => {} },
      socialFollowPrivacy: { homeGameFollowContext: async (_db,_page,user) => ({ homeGame:true,staff:user==='host',public:true }), publicHomeGameFollowPage:p=>p },
    },
    globals: {process:{env:{SUPABASE_SERVICE_ROLE_KEY:'fixture',NEXT_PUBLIC_SUPABASE_URL:'https://fixture.invalid'}}},
  });
  for (const [viewer,queue,status,ids] of [['ana','pending',403,[]],['host','pending',200,['r1']],['ana','',200,['r2']]]) {
    const res = {setHeader(){},status(n){this.code=n;return this;},json(body){this.body=body;}};
    await handler({method:'GET',headers:{},viewer,query:{page_id:'page-1',queue}},res);
    assert.equal(res.code,status);
    assert.deepEqual(Array.from(res.body.data || [],row=>row.id),ids);
  }
});
