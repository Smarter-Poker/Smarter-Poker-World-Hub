/** LAW: a table report earns diamonds only when a different player confirms it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { agreeingReport, inLaunch, LAUNCH, rewardAgreement } from '../src/lib/poker-near-me/tableReportReward.mjs';
import { REWARDS } from '../src/config/diamondRewards.js';

const now = new Date('2027-01-16T02:00:00Z');
const report = (user_id, table_count, minutesAgo = 10, extra = {}) => ({ user_id, table_count, at_room: true, venue_id: 7, stakes: '1/3', game_type: 'No Limit Holdem',
  created_at: new Date(now - minutesAgo * 60000).toISOString(), ...extra });
const mine = report('me', 3, 0);

test('agreement is another player, the same game, the same hour and nearly the same count', () => {
  assert.equal(agreeingReport(mine, [report('you', 4)]).user_id, 'you');
  assert.equal(agreeingReport(mine, [report('you', 3, 10, { stakes: '$1/$3' })]).user_id, 'you');
  for (const no of [report('me', 3), report('you', 5), report('you', 3, 61), report('you', 3, 5, { stakes: '2/5' }), report(null, 3)]) {
    assert.equal(agreeingReport(mine, [no]), null);
  }
});

function database(others, ages, together = { count: 0, error: null }, room = []) {
  const paid = [];
  const chain = (data, more = { error: null }) => { const step = new Proxy({}, { get: (_t, key) => key === 'then' ? (done) => done({ data, ...more }) : () => step }); return step; };
  return { paid, supabase: { from: (table) => table === 'diamond_transactions' ? chain(null, together) : table === 'poker_venues' ? chain(room) : chain(table === 'live_games' ? others : Object.entries(ages).map(([id, days]) => ({ id, created_at: new Date(now - days * 86400000).toISOString() }))) },
    award: async (_db, call) => { paid.push(call); return { ok: true, data: { success: true, awarded: 10 } }; } };
}

test('both players are paid once per room per Chicago day, by the one capped payer', async () => {
  const db = database([report('you', 3)], { me: 9, you: 9 });
  assert.equal(await rewardAgreement({ ...db, mine, now }), 10);
  assert.deepEqual(db.paid.map((call) => call.p_reference_id), ['table_report_confirmed_7_2027-01-15_me', 'table_report_confirmed_7_2027-01-15_you']);
});

test('no agreement, or an account made today, pays nobody, and a failure never loses the report', async () => {
  for (const db of [database([], { me: 9 }), database([report('you', 3)], { me: 9, you: 0.5 }), database([report('you', 3)], { me: 0.5, you: 9 })]) {
    assert.equal(await rewardAgreement({ ...db, mine, now }), 0);
    assert.deepEqual(db.paid, []);
  }
  assert.equal(await rewardAgreement({ supabase: { from: () => { throw new Error('down'); } }, mine, now }), 0);
});

test('the same two players are paid together three times in thirty days, no more', async () => {
  const ages = { me: 9, you: 9 };
  const third = database([report('you', 3)], ages, { count: 2, error: null });
  assert.equal(await rewardAgreement({ ...third, mine, now }), 10);
  assert.deepEqual(third.paid.map((call) => [call.p_user_id, call.p_metadata.agreed_with]), [['me', 'you'], ['you', 'me']], 'each payment names the other player, which is what is counted');
  for (const together of [{ count: 3, error: null }, { count: null, error: { message: 'down' } }]) {
    const db = database([report('you', 3)], ages, together);
    assert.equal(await rewardAgreement({ ...db, mine, now }), 0);
    assert.deepEqual(db.paid, []);
  }
});

test('the route pays, the player is told, and the amount is the catalog one', () => {
  const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  assert.match(read('pages/api/poker/live-games.js'), /rewardAgreement\(\{ supabase: getSupabase\(\), award: safeAward/);
  assert.match(read('src/components/poker-near-me/ReportTables.jsx'), /body\.diamonds > 0/);
  assert.deepEqual([REWARDS.table_report_confirmed.diamonds, REWARDS.table_report_confirmed.maxPerDay, REWARDS.table_report_confirmed.countsTowardDailyCap], [10, 2, true]);
});

test('a room sees its own week only when it may see its numbers', () => {
  const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  assert.match(read('pages/hub/venues/[id].js'), /permissions\?\.can_view_analytics === true && <RoomWeek/);
  assert.match(read('pages/api/poker/venue-contributions.js'), /contributionRpc\(session\.client, 'pnm_room_week'/, 'as the player, so the database decides');
});

test('Chicago rooms pay more for the launch weeks, by their own catalog row, and everywhere else is unchanged', async () => {
  const elgin = { latitude: 42.0354, longitude: -88.2826 }; const vegas = { latitude: 36.1, longitude: -115.17 };
  assert.equal(inLaunch(elgin, now), true);
  assert.equal(inLaunch(vegas, now), false);
  assert.equal(inLaunch({}, now), false, 'a room with no position is not in Chicago');
  assert.equal(inLaunch(elgin, new Date('2027-02-15T05:59:00Z')), true, 'the last night, Chicago time');
  assert.equal(inLaunch(elgin, new Date('2027-02-15T06:01:00Z')), false);
  for (const [room, action] of [[elgin, LAUNCH.action], [vegas, 'table_report_confirmed']]) {
    const db = database([report('you', 3)], { me: 9, you: 9 }, undefined, [room]);
    await rewardAgreement({ ...db, mine, now });
    assert.deepEqual(db.paid.map((call) => call.p_action_key), [action, action]);
    assert.match(db.paid[0].p_reference_id, /^table_report_confirmed_7_/, 'one reference either way, so a report is never paid twice');
  }
  const sql = fs.readFileSync(new URL('../supabase/migrations/20270102062813_chicago_table_reports_earn_more_for_six_weeks.sql', import.meta.url), 'utf8');
  assert.match(sql, new RegExp(`'${LAUNCH.action}', ${LAUNCH.diamonds}, 2, true, false`), 'the amount on the page is the amount the database pays');
});
