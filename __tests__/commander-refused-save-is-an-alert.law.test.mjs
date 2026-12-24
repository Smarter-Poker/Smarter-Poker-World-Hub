// A SAVE CLUB COMMANDER IS REFUSED IS AN ALERT (2026-12-24).
//
// On 2026-12-23 the check-out button failed on 27 hourly tries, for two
// different reasons. Commander logged every refusal and no alert was raised.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SAVE_WATCH_SOURCE, commanderSaveConditions, watchCommanderSaves } from '../src/lib/ops/commanderSaveWatch.mjs';

const NOW = Date.parse('2026-12-24T04:55:00Z');
const refused = (message, code) => ({ venue_id: 3711, created_at: '2026-12-24T04:51:12Z',
  details: { label: 'playerSessionClose:commander_player_sessions.update', code, message } });

function database({ rows = [], open = [], error = null }) {
  const asked = [];
  return { asked, from: (table) => {
    const q = { then: (done) => done({ data: table === 'commander_system_log' ? rows : open,
      error: table === 'commander_system_log' ? error : null }) };
    for (const m of ['select', 'eq', 'gte', 'in', 'order', 'limit']) q[m] = (...args) => { asked.push([table, m, ...args]); return q; };
    return q;
  } };
}

test('a refused Commander save opens one alert, stays one alert, and closes when it stops', async () => {
  const sent = [];
  const record = async (events) => { sent.push(...events); };
  const rows = [refused('numeric field overflow', '22003'), refused('numeric field overflow', '22003')];
  const db = database({ rows });
  await watchCommanderSaves(db, { nowMs: NOW, record });
  assert.ok(db.asked.some((a) => a[1] === 'gte' && a[3] === '2026-12-24T02:55:00.000Z'));
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0].source, sent[0].alertname, sent[0].status], [SAVE_WATCH_SOURCE, 'CommanderSaveRefused', 'firing']);
  assert.match(sent[0].payload.summary, /numeric field overflow \(2 in the last 2 hours\)/);
  assert.deepEqual(sent[0].payload.detail.venues, [3711]);

  const open = [{ id: 9, alertname: sent[0].alertname, payload: sent[0].payload }];
  await watchCommanderSaves(database({ rows, open }), { nowMs: NOW, record });
  assert.equal(sent.length, 1, 'a save still failing is not a second alert');
  await watchCommanderSaves(database({ open }), { nowMs: NOW, record });
  assert.deepEqual([sent[1].status, sent[1].payload.resolves_event_ids], ['resolved', [9]]);
});

test('two faults behind one button are two alerts, and an unreadable log is an error', async () => {
  assert.equal(commanderSaveConditions([refused('numeric field overflow', '22003'), refused('no function', '42883')]).length, 2);
  await assert.rejects(watchCommanderSaves(database({ error: { message: 'down' } }), { nowMs: NOW, record: async () => {} }), /commander saves: down/);
});

test('the critical pager runs the watch and fails when it cannot', () => {
  const pager = readFileSync(new URL('../pages/api/cron/critical-pager.js', import.meta.url), 'utf8');
  assert.match(pager, /commanderSaves = await watchCommanderSaves\(sb\)/);
  assert.match(pager, /!commanderSaves\.error/);
});
