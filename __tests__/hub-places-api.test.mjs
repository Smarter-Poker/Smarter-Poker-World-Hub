import assert from 'node:assert/strict';
import test from 'node:test';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';
import * as shortcuts from '../src/lib/hub/shortcuts.mjs';
import * as privatePageViewer from '../src/lib/social/privatePageViewer.mjs';

const ME = '00000000-0000-4000-8000-00000000000a';
const [OPEN, PRIVATE, MINE, LOST] = [1, 2, 3, 4].map(n => '00000000-0000-4000-8000-00000000000' + n);
const TABLES = {
  social_pages: [
    { id: OPEN, name: 'Club JAQK', avatar_url: null, is_public: true, owner_id: 'x' },
    { id: PRIVATE, name: 'Secret', is_public: false, owner_id: 'x', linked_entity_type: 'club', linked_entity_id: 'c' }, { id: MINE, name: 'My Draft', is_public: false, owner_id: ME },
  ],
  profiles: [{ id: OPEN, username: 'dan', display_name: 'Dan', status: 'active' }, { id: PRIVATE, username: 'bad', status: 'Banned' }],
  poker_venues: [{ id: 7, name: 'Room', is_active: true }, { id: 8, name: 'Shut', is_active: false }],
  social_page_posts: [{ page_id: OPEN, created_at: '2026-12-25T10:00:00Z' }],
};
function database(broken = [], more = {}) {
  return { from: table => {
    const answer = broken.includes(table) ? { data: null, error: new Error('offline') } : { data: more[table] ?? TABLES[table] ?? [], error: null };
    const query = { then: (done, fail) => Promise.resolve(answer).then(done, fail) };
    for (const step of ['select', 'in', 'eq', 'or', 'gte', 'order', 'limit']) query[step] = () => query;
    return query;
  } };
}
async function ask(ids, { db = database(), session = { user: { id: ME, role: 'authenticated' } }, live = async () => new Map([[OPEN, { tables_running: 3 }]]) } = {}) {
  const res = response();
  res.end = () => { res.headersSent = true; };
  const route = await loadModule('pages/api/hub/places.js', {
    serverAuth: { getServerUserWithFallback: async () => session }, apiSupabase: { getServiceSupabase: () => db },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: {} }, shortcuts, privatePageViewer,
    clubLiveSnapshot: { fetchLiveSnapshotsForPages: live, fetchLiveSummariesForVenues: async () => ({ liveByVenueId: new Map() }) },
  }, createRouteContext());
  await route.namespace.default({ method: 'GET', headers: {}, query: { ids: ids.join(',') } }, res);
  return res;
}
const plain = value => JSON.parse(JSON.stringify(value));

test('open pages, players and rooms answer; private, banned, closed and missing ones are gone', async () => {
  const ids = ['page:' + OPEN, 'page:' + PRIVATE, 'page:' + MINE, 'page:' + LOST, 'player:' + OPEN, 'player:' + PRIVATE, 'room:7', 'room:8'];
  const { statusCode, body } = await ask(ids);
  assert.equal(statusCode, 200);
  assert.deepEqual(plain(body.gone), ['page:' + PRIVATE, 'page:' + LOST, 'player:' + PRIVATE, 'room:8']);
  assert.deepEqual(plain(body.found['page:' + OPEN]), { name: 'Club JAQK', image: null, tables: 3, posts: ['2026-12-25T10:00:00Z'] });
  assert.deepEqual(plain(body.found['player:' + OPEN]), { name: 'Dan', image: null, slug: 'dan' });
  assert.ok(body.found['page:' + MINE], 'an owner keeps their own private page');
  assert.ok(!JSON.stringify(body).includes('Secret'));
  const asMember = await ask(['page:' + PRIVATE], { db: database([], { club_members: [{ club_id: 'c' }] }) });
  assert.equal(asMember.body.found['page:' + PRIVATE].name, 'Secret', 'a member of the linked club can open it, so it is not gone');
});

test('one page that could not be checked is neither found nor gone, and the rest still answer', async () => {
  const { statusCode, body } = await ask(['page:' + PRIVATE, 'page:' + OPEN, 'page:' + LOST], { db: database(['club_members']) });
  assert.equal(statusCode, 200);
  assert.deepEqual([Object.keys(body.found), plain(body.gone)], [['page:' + OPEN, 'page:' + MINE], ['page:' + LOST]]);
});

test('a private page asks for this viewer, a current member, and this venue by its number', async () => {
  const { maySeePrivatePage } = privatePageViewer;
  const seen = [];
  const db = (rows, broken = []) => ({ from: table => {
    const tests = [];
    const query = { select: () => query, eq: (column, value) => { seen.push([table, column, value]); tests.push(row => row[column] === value); return query; },
      in: (column, values) => { tests.push(row => values.includes(row[column])); return query; },
      or: text => { const ids = text.split(',').map(part => part.split('.eq.')); tests.push(row => ids.some(([column, value]) => row[column] === value)); return query; },
      limit: async () => (broken.includes(table) ? { data: null, error: new Error('offline') } : { data: (rows[table] ?? []).filter(row => tests.every(ok => ok(row))), error: null }) };
    return query;
  } });
  const page = { owner_id: 'x', linked_entity_type: 'club', linked_entity_id: 'c', linked_venue_id: '7' };
  const member = (status, user_id = ME) => ({ club_members: [{ club_id: 'c', user_id, status }] });
  const staff = { commander_staff: [{ venue_id: 7, is_active: true, linked_user_id: ME }] };
  for (const [status, allowed] of [['active', true], ['approved', true], ['pending', false], ['banned', false]]) {
    assert.equal(await maySeePrivatePage(db(member(status)), ME, page), allowed, status);
  }
  assert.equal(await maySeePrivatePage(db(member('active', 'someone')), ME, page), false);
  assert.equal(await maySeePrivatePage(db(staff), ME, page), true);
  assert.equal(await maySeePrivatePage(db(staff, ['club_members', 'venue_managers']), ME, page), true, 'one yes is enough');
  await assert.rejects(maySeePrivatePage(db({}, ['club_members']), ME, page), 'not knowing is not a no');
  seen.length = 0;
  assert.equal(await maySeePrivatePage(db(staff), ME, { ...page, linked_venue_id: ME }), false);
  assert.ok(!seen.some(([, column]) => column === 'venue_id'), 'both staff tables hold a number, and asking with a uuid is an error');
});

test('a failed read never calls a pin gone, and a failed live count never hides one', async () => {
  for (const table of ['social_pages', 'profiles', 'poker_venues']) {
    assert.equal((await ask(['page:' + OPEN, 'player:' + OPEN, 'room:7'], { db: database([table]) })).statusCode, 503, table);
  }
  const quiet = await ask(['page:' + OPEN], { db: database(['social_page_posts']), live: async () => { throw new Error('floor'); } });
  assert.deepEqual([quiet.statusCode, quiet.body.found['page:' + OPEN].tables, plain(quiet.body.gone)], [200, 0, []]);
});

test('only a signed-in player may ask, and only for places', async () => {
  assert.equal((await ask(['page:' + OPEN], { session: {} })).statusCode, 401);
  for (const ids of [[], ['news'], ['club:' + OPEN], ['page:1;drop']]) assert.equal((await ask(ids)).statusCode, 400, ids.join());
});
