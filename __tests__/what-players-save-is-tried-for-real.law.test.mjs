// Blocking somebody on their profile did not stop their messages: three block lists, each
// read by a different feature. A report was kept and nobody was told. Both were found by
// hand on 2026-12-26. The database now keeps the lists together, and a scheduled check does
// every one of these things as two test players.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { clearBetween, clearNights, clearPhotoCount, playerActions, runSteps, wentCheck } from '../scripts/ci/player-actions-live.mjs';
import { reasons } from '../scripts/ci/hub-live-reason.mjs';

const migration = (name) => {
  const file = readdirSync('supabase/migrations').find((f) => f.endsWith(`_${name}.sql`));
  assert.ok(file, `${name} is recorded`);
  return readFileSync(`supabase/migrations/${file}`, 'utf8');
};

test('a block or an unblock in any list reaches all three', () => {
  const body = migration('one_block_covers_everything_and_reports_reach_staff');
  for (const list of ['blocked_users', 'user_blocks', 'messenger_blocked']) {
    assert.match(body, new RegExp(`INSERT INTO public\\.${list}\\s`), list);
    assert.match(body, new RegExp(`DELETE FROM public\\.${list}\\s`), list);
    assert.match(migration('blocks_and_reports_are_wired'), new RegExp(`AFTER INSERT OR DELETE ON public\\.${list}\\n`), list);
  }
});

/** A signed-in client over plain rows. `broken` tables answer an error, as a refused write does. */
function world(broken = []) {
  let nextId = 0;
  const rows = { poker_news: [{ id: 'n1' }] };
  const client = () => ({
    rpc: async () => { rows.friendships = []; rows.social_follows = [{ id: 1 }]; return { data: { success: true } }; },
    from(table) {
      rows[table] ||= [];
      const answer = (data) => (broken.includes(table) ? { data: null, error: { message: `${table} refused` } } : { data, error: null });
      let result = () => answer(rows[table]);
      const q = {
        select: () => q, eq: () => q, or: () => q, limit: () => q,
        maybeSingle: async () => answer(rows[table][0] ?? null),
        insert: (row) => { result = () => {
          if (rows.blocked_users?.length && ['friendships', 'social_follows'].includes(table)) return { data: null, error: { message: 'not available' } };
          const saved = { id: ++nextId, ...row };
          const out = answer([saved]);
          if (out.error) return out;
          rows[table].push(saved);
          if (table === 'friendships' && (!rows.notifications || !broken.includes('stale'))) {
            rows.notifications = [{ data: { friendship_id: saved.id } }];
          }
          return out;
        }; return q; },
        delete: () => { result = () => { const was = rows[table]; rows[table] = []; return answer(was); }; return q; },
        then: (yes, no) => Promise.resolve().then(() => result()).then(yes, no),
      };
      return q;
    },
  });
  const status = () => (rows.blocked_users?.length ? 403 : 200);
  return { rows, args: { first: { id: 'a', db: client() }, second: { id: 'b', token: 't', db: client() }, fetchImpl: async (url, options = {}) => {
    if (String(url).includes('/api/poker/venue-photos')) return options.method === 'POST' ? { status: 201, json: async () => ({ success: true, id: 'photo' }) } : { status: 200, json: async () => ({ success: true, photos: [] }) };
    if (url.endsWith('/daily-login')) return { status: 409, json: async () => ({ error: 'club_membership_required' }) };
    const say = (body) => ({ status: 200, json: async () => body });
    if (url.includes('/daily-tournaments')) return say({ tournaments: [{ id: '11111111-1111-4111-8111-111111111111', start_time: '7:00PM', event_date: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10) }] });
    if (url.includes('/tournament-alerts?reminder')) {
      if (options.method === 'POST' && !broken.includes('reminders')) rows.reminders = [JSON.parse(options.body).reminder];
      if (options.method === 'DELETE') rows.reminders = [];
      return say(options.method === 'POST' ? { reminding: true, sends_at: new Date(Date.now() + 1e8).toISOString() } : { reminders: rows.reminders || [] });
    }
    if (url.includes('/home-games/imported')) {
      const body = options.body ? JSON.parse(options.body) : {};
      const night = { id: 'n1', last_seen_at: '2027-01-01', nights: [{ id: 'n1' }], contact: { kind: 'bar' } };
      if (body.action === 'save' && !broken.includes('nights')) rows.nights = [night];
      if (body.action === 'unsave') rows.nights = [];
      if (body.action === 'vote' && (body.vote === 'running' || body.id !== 'n1')) throw Error('the check may not keep a real night listed, or join an answer a player gave');
      if (body.action === 'vote') rows.nightVotes = body.vote === 'none' ? [] : [body.vote];
      return say(body.action ? { success: true, votes: { running: 0, closed: rows.nightVotes?.length || 0 } } : { listings: url.includes('saved=1') ? rows.nights || [] : [{ ...night, id: 'answered', votes: { running: 1, closed: 0 } }, night] });
    }
    return { status: status() };
  } } };
}

test('every action passes when the product works, and nothing is left behind', async () => {
  const { rows, args } = world();
  assert.equal((await runSteps(playerActions(args))).failed, 0);
  assert.deepEqual([rows.blocked_users, rows.news_bookmarks, rows.news_read_later], [[], [], []]);
});

test('a retained notice pointing at the declined request fails the repeat request check', async () => {
  const [, request] = playerActions(world(['stale']).args).find(([title]) => title === 'Decline A Friend Request');
  await assert.rejects(request, /stale request/);
});

test('one refused save fails its own step, is named in the alert, and hides no other', async () => {
  const log = console.log; console.log = () => {};
  try {
    const report = await runSteps(playerActions(world(['news_read_later']).args));
    assert.equal(report.failed, 1);
    assert.equal(reasons(report), '- Save An Article And Remove It (player): news_read_later: news_read_later refused');
    const open = world().args;
    const leaky = await runSteps(playerActions({ ...open, fetchImpl: async () => ({ status: 200, json: async () => ({}) }) }));
    assert.match(reasons(leaky), /a blocked player could start a conversation/);
    assert.match(reasons(leaky), /the claim answered HTTP 200/);
  } finally { console.log = log; }
});

test('a reminder that says it was set and was not kept fails', async () => {
  const { rows, args } = world(['reminders']);
  const [, reminder] = playerActions(args).find(([title]) => title === 'Set A Tournament Reminder And Cancel It');
  await assert.rejects(reminder, /was not kept/);
  assert.deepEqual(rows.reminders, []);
});

test('a poker night that says it was saved and was not kept fails, and the answer is taken back', async () => {
  const { rows, args } = world(['nights']);
  const [, night] = playerActions(args).find(([title]) => title === 'Save A Poker Night, Confirm It And Take Both Back');
  await assert.rejects(night, /was not kept/);
  assert.deepEqual([rows.nights, rows.nightVotes], [[], []]);
});

test('I Went is tried with its photo, leaves the listing as it was, and fails on an answer that was not kept', async () => {
  const P = '11111111-1111-4111-8111-111111111111', N = '22222222-2222-4222-8222-222222222222', V = '33333333-3333-4333-8333-333333333333';
  const url = `https://x.test/venue-photos/game-photos/${N}/${V}.png`;
  const play = async (broken = '') => {
    const rows = { pnm_game_imports: [{ id: N, expires_at: 'early' }], pnm_game_visits: [], pnm_game_votes: [] }, removed = [];
    const admin = { storage: { from: () => ({ remove: async (paths) => { removed.push(...paths); return { error: null }; } }) }, from(table) {
      let change = null, drop = false; const tests = [];
      const run = () => { const hit = rows[table].filter((row) => tests.every(([key, value]) => row[key] === value)); if (drop) rows[table] = rows[table].filter((row) => !hit.includes(row)); if (change) for (const row of hit) Object.assign(row, change); return { data: hit.map((row) => ({ ...row })), error: null }; };
      const q = { select: () => q, eq: (key, value) => { tests.push([key, value]); return q; }, update: (to) => { change = to; return q; }, delete: () => { drop = true; return q; }, maybeSingle: async () => ({ data: run().data[0] || null, error: null }), then: (yes, no) => Promise.resolve(run()).then(yes, no) };
      return q;
    } };
    const say = (body, status = 200) => ({ status, json: async () => body });
    const fetchImpl = async (to, options = {}) => {
      if (to.includes('venue-photos')) {
        if (options.method !== 'POST') return say({ photos: broken === 'shown' ? [{ id: V }] : [] });
        Object.assign(rows.pnm_game_visits[0], { photo_url: url, photo_status: 'review' }); return say({ id: V }, 201);
      }
      if (!options.method) return say({ listings: [{ id: 'answered', starts: 'x', votes: { running: 1 } }, { id: N, starts: 'x' }] });
      const body = JSON.parse(options.body);
      rows.pnm_game_imports[0].expires_at = 'later'; rows.pnm_game_votes.push({ listing_id: body.id, user_id: P });
      rows.pnm_game_visits.push({ id: V, listing_id: body.id, user_id: P, went_on: '2027-01-01', table_count: broken === 'lost' ? null : body.tables, prize: body.prize, again: body.again });
      return say({ went_on: '2027-01-01' });
    };
    const [[, step]] = wentCheck({ admin, first: { id: P, token: 't' }, fetchImpl });
    const failure = await step().then(() => null, (error) => error.message);
    return { failure, left: [rows.pnm_game_visits.length, rows.pnm_game_votes.length, rows.pnm_game_imports[0].expires_at], removed };
  };
  const clean = [0, 0, 'early'];
  assert.deepEqual(await play(), { failure: null, left: clean, removed: [`game-photos/${N}/${V}.png`] });
  for (const [broken, says] of [['lost', /was not kept/], ['shown', /nobody approved is shown/]]) { const { failure, left } = await play(broken); assert.match(failure, says); assert.deepEqual(left, clean, 'and still cleans up'); }
});

test('the check clears rows between its two players and never anybody else', async () => {
  const filters = [];
  const q = { delete: () => q, or: (f) => { filters.push(f); return q; }, eq: (c, v) => { filters.push(`${c}=${v}`); return q; }, then: (yes) => yes({ data: [], error: null }) };
  await clearBetween({ from: () => q }, 'a', 'b');
  assert.equal(filters.length, 7);
  for (const f of filters) assert.match(f, /^(?:and\(\w+\.eq\.a,\w+\.eq\.b\),and\(\w+\.eq\.b,\w+\.eq\.a\)|reporter_id=a|reported_user_id=b)$/);
  await assert.rejects(() => clearBetween({ from: () => q }, 'a', 'a'));
  filters.length = 0;
  await clearNights({ from: () => q }, 'a');
  assert.deepEqual(filters, ['user_id=a', 'user_id=a']);
  await assert.rejects(() => clearNights({ from: () => q }, ''));
  filters.length = 0;
  await clearPhotoCount({ from: () => q }, 'a');
  assert.deepEqual(filters, ['bucket_key=pnm-venue-photo:a'], 'one player, one counter');
  assert.match(readFileSync('pages/api/poker/venue-photos.js', 'utf8'), /key: `pnm-venue-photo:\$\{user\.id\}`/, 'the page and the check name the same counter');
  await assert.rejects(() => clearPhotoCount({ from: () => q }, ''));
  assert.match(readFileSync('.github/workflows/hub-live-check.yml', 'utf8'), /run: node scripts\/ci\/player-actions-live\.mjs/);
});
