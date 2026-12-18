// Host offline mode (2026-12-18): changes made without a signal are kept in
// order with their own idempotency keys, a lost connection stops the replay
// without losing anything, a refusal is reported and dropped, and players
// never queue.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { QUEUEABLE, applyLocally, createOfflineQueue, isRefusal, lineupSender } from '../src/lib/home-games/offlineQueue.mjs';

function store() { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
let n = 0; const makeKey = () => 'k' + (++n);

test('only host changes that do not contest a seat can queue', () => {
  assert.deepEqual([...QUEUEABLE], ['checkin', 'late', 'move', 'release']);
  const q = createOfflineQueue({ storage: store(), groupId: 'g', makeKey });
  assert.throws(() => q.enqueue('game', 'claim', {}), /Needs A Connection/);
  assert.throws(() => q.enqueue('game', 'yes', {}), /Needs A Connection/);
});

test('changes replay in order with their keys; a lost connection keeps the rest', async () => {
  const s = store();
  const q = createOfflineQueue({ storage: s, groupId: 'g', makeKey });
  q.enqueue('game', 'checkin', { reservation: 'r1' });
  q.enqueue('game', 'late', { reservation: 'r2' });
  q.enqueue('game', 'release', { reservation: 'r3' });
  const again = createOfflineQueue({ storage: s, groupId: 'g', makeKey });
  assert.equal(again.size(), 3, 'a reload keeps the queue');
  const seen = [];
  const first = await again.replay(async (e) => {
    seen.push(e.action);
    if (e.action === 'late') throw new TypeError('Failed to fetch');
  });
  assert.deepEqual(seen, ['checkin', 'late']);
  assert.equal(first.stopped, true);
  assert.equal(again.size(), 2);
  const second = await again.replay(async () => {});
  assert.equal(second.sent.length, 2);
  assert.equal(again.size(), 0);
});

test('a refusal is reported and dropped so one stale move never blocks the night', async () => {
  const q = createOfflineQueue({ storage: store(), groupId: 'g', makeKey });
  q.enqueue('game', 'move', { reservation: 'r1', seat: 4 });
  q.enqueue('game', 'checkin', { reservation: 'r2' });
  const r = await q.replay(async (e) => { if (e.action === 'move') throw { code: 'SEAT_CHANGED', message: 'SEAT_CHANGED' }; });
  assert.equal(r.refused[0].code, 'SEAT_CHANGED');
  assert.equal(r.sent.length, 1);
  assert.equal(isRefusal(new TypeError('Failed to fetch')), false);
});

test('the sender carries the idempotency key to hg_lineup_action', async () => {
  const calls = [];
  await lineupSender({ rpc: async (n, a) => { calls.push([n, a]); return { error: null }; } })({ id: 'k9', game: 'game', action: 'checkin', input: { reservation: 'r1' } });
  assert.deepEqual(calls[0], ['hg_lineup_action', { p_game: 'game', p_action: 'checkin', p_input: { reservation: 'r1', idem: 'k9' } }]);
});

test('a queued check-in shows at once on the cached board', () => {
  const board = { events: [{ id: 'game', tables: [{ seats: [{ manage: 'r1', status: 'reserved' }, { manage: 'r2', status: 'reserved' }] }] }] };
  const out = applyLocally(board, { game: 'game', action: 'checkin', input: { reservation: 'r1' } });
  assert.equal(out.events[0].tables[0].seats[0].status, 'seated');
  assert.equal(out.events[0].tables[0].seats[0].pending, true);
  assert.equal(out.events[0].tables[0].seats[1].status, 'reserved');
});

test('the lineup keeps the board offline only for a host desk and players still refuse to queue', () => {
  const lineup = readFileSync(new URL('../src/components/home-games/HomeGameLineup.jsx', import.meta.url), 'utf8');
  assert.match(lineup, /hosting\.current = embedded && !readOnly && Boolean\(data\?\.events\?\.some\(g => g\.host\)\)/);
  assert.match(lineup, /if \(hosting\.current\) \{\s*\/\/ The host keeps working from the last verified board\./);
  assert.match(lineup, /setFailure\('Offline\. Reconnect To Verify Your Seat\. No Changes Will Be Queued\.'\)/);
  assert.match(lineup, /if \(host && QUEUEABLE\.includes\(action\) && queueChange\)/);
  assert.match(lineup, /event === 'SIGNED_OUT'\) offlineQueue\.clear\(\)/);
});
