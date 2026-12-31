// Home Games card in the daily digest (2026-12-17). The digest exists, so the
// section joins it: loaded once with the other reports, rendered as a card in
// the HTML and the text version, and never added to Needs Your Attention.
import test from 'node:test';
import assert from 'node:assert/strict';
import { homeGamesRows } from '../src/lib/dailyDigest/homeGames.mjs';
import { loadHomeGames } from '../src/lib/dailyDigest/assemble.mjs';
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
