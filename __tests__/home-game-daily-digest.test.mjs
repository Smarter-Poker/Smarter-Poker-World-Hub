// Home Games card in the daily digest (2026-12-17). The digest exists, so the
// section joins it: loaded once with the other reports, rendered as a card in
// the HTML and the text version, and never added to Needs Your Attention.
import test from 'node:test';
import assert from 'node:assert/strict';
import { homeGameHostRows, homeGamesRows, invitationRows } from '../src/lib/dailyDigest/homeGames.mjs';
import { loadHomeGames, loadInvitations } from '../src/lib/dailyDigest/assemble.mjs';
import { buildHtml, buildText } from '../src/lib/dailyDigest/render.mjs';

const figures = { day: '2026-12-16', newGroups: 2, gamesRun: 5, seatsFilled: 31, alertsCreated: 140, emailsSent: 3,
  cappedPushes: 12, failedAlerts: 1, newSupport: 2, openSupport: 4, openOpsAlerts: 0 };

test('the card names every figure, red only where something failed or is open', () => {
  const rows = homeGamesRows({ home_games: figures });
  assert.deepEqual(rows.map((r) => r[0]), ['New Groups', 'Games Run', 'Seats Filled', 'Alerts Sent', 'Failed Alerts', 'Support Reports', 'Operational Alerts']);
  assert.deepEqual(rows.map((r) => r[1]), ['2', '5', '31', '140', '1', '4 Open', '0 Open']);
  assert.deepEqual(rows.map((r) => r[3]), [false, false, false, false, true, true, false]);
  assert.match(rows[3][2], /3 by fallback email; 12 kept in the bell/);
});

test('a missing report says so instead of showing zeros, and an absent one shows nothing', () => {
  const rows = homeGamesRows({ home_games: { error: 'permission denied' } });
  assert.equal(rows.length, 1);
  assert.equal(rows[0][1], 'Unavailable');
  assert.equal(rows[0][3], true);
  assert.deepEqual(homeGamesRows({}), []);
  assert.equal(homeGamesRows({ home_games: { newGroups: null } })[0][1], 'Unavailable');
});

test('the loader reads hg_daily_summary for the digest day and never throws', async () => {
  const calls = [];
  const ok = await loadHomeGames({ rpc: async (name, args) => { calls.push([name, args]); return { data: figures, error: null }; } }, '2026-12-16');
  assert.deepEqual(calls, [['hg_daily_summary', { p_day: '2026-12-16' }]]);
  assert.equal(ok.gamesRun, 5);
  assert.deepEqual(await loadHomeGames({ rpc: async () => ({ data: null, error: { message: 'boom' } }) }, '2026-12-16'), { day: '2026-12-16', error: 'boom' });
  assert.equal((await loadHomeGames({ rpc: async () => { throw new Error('down'); } }, '2026-12-16')).error, 'down');
});

test('the html and text digests carry the card and add nothing to Needs Your Attention', () => {
  const digest = { day: '2026-12-16', metrics: {}, attention: [], home_games: figures };
  const html = buildHtml(digest, {});
  const text = buildText(digest, {});
  assert.match(html, /Home Games/);
  assert.match(html, /Seats Filled/);
  assert.match(text, /HOME GAMES\nNew Groups: 2/);
  assert.match(html, /Nothing needs your attention\./);
  assert.match(text, /Nothing needs your attention\./);
});

test('the card follows invitations from sent to first game played, and says when it cannot', async () => {
  const f = { invited: 3, invitedTotal: 12, claimed: 1, claimedTotal: 4, setUp: 0, setUpTotal: 2, scheduled: 0, scheduledTotal: 1, played: 0, playedTotal: 0 };
  assert.deepEqual(invitationRows({ organizer_invitations: f }).map((r) => r.slice(0, 3)), [
    ['Venues Invited', '3', '12 in all'], ['Listings Claimed', '1', '4 in all'], ['Setups Finished', '0', '2 in all'],
    ['First Games Scheduled', '0', '1 in all'], ['First Games Played', '0', '0 in all']]);
  assert.equal(invitationRows({ organizer_invitations: { error: 'missing' } })[0][1], 'Unavailable');
  assert.match(buildText({ day: '2026-12-31', metrics: {}, attention: [], home_games: figures, organizer_invitations: f }, {}), /Venues Invited: 3/);
  const calls = [];
  await loadInvitations({ rpc: async (name, args) => { calls.push([name, args]); return { data: f, error: null }; } }, '2026-12-31');
  assert.deepEqual(calls, [['organizer_invite_funnel', { p_day: '2026-12-31' }]]);
  assert.equal((await loadInvitations({ rpc: async () => { throw new Error('down'); } }, '2026-12-31')).error, 'down');
});

test('the host card shows yesterday and the last seven days, and nothing when the figures are missing', () => {
  const hosts = { signedUp: 2, signedUpWeek: 9, published: 0, publishedWeek: 1234, firstGames: 1, firstGamesWeek: 3 };
  const digest = { day: '2026-12-30', metrics: {}, attention: [], home_games: { ...figures, hosts } };
  assert.deepEqual(homeGameHostRows(digest).map((r) => [r[0], r[1], r[3]]), [['Hosts Signed Up', '2', false], ['Listings Published', '0', false], ['First Games Played', '1', false]]);
  assert.match(homeGameHostRows(digest)[1][2], /^1,234 in the last 7 days\. /);
  assert.match(buildHtml(digest, {}), /Home Game Hosts[\s\S]*Hosts Signed Up[\s\S]*9 in the last 7 days/);
  assert.match(buildText(digest, {}), /HOME GAME HOSTS\nHosts Signed Up: 2  \(9 in the last 7 days\./);
  // Before the database file is installed, or when the read failed: no card and no invented zeros.
  for (const home_games of [figures, { error: 'down' }, undefined]) {
    assert.deepEqual(homeGameHostRows({ home_games }), []);
    assert.doesNotMatch(buildHtml({ day: '2026-12-30', metrics: {}, attention: [], home_games }, {}), /Home Game Hosts/);
  }
  assert.equal(homeGameHostRows({ home_games: { hosts: { signedUp: 1 } } })[1][1], 'Unavailable');
});
