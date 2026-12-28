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

test('a queued change shows on the cached board what the server will do with it', () => {
  const board = { events: [{ id: 'game', starts: '2026-12-20T01:00:00.000Z', arrivalMinutes: 10, tables: [
    { id: 't1', seats: [{ manage: 'r1', seat: 2, status: 'reserved' }, { manage: 'r2', seat: 4, status: 'reserved' }] }, { id: 't2', seats: [] }] }] };
  const after = (action, input, from = board) => applyLocally(from, { game: 'game', at: Date.parse('2026-12-19T00:00:00Z'), action, input: { reservation: 'r1', ...input } }).events[0].tables;
  // A check-in records the arrival; the seat is not playing until the table starts.
  assert.deepEqual(after('checkin')[0].seats[0], { manage: 'r1', seat: 2, status: 'reserved', arrival: '2026-12-19T00:00:00.000Z', late: null, pending: true });
  assert.equal(after('late')[0].seats[0].late, '2026-12-20T01:25:00.000Z', 'start, the check-in minutes and fifteen more, as hg_lineup_action sets it');
  const moved = applyLocally(board, { game: 'game', action: 'move', input: { reservation: 'r1', table: 't1', seat: 7 } });
  assert.deepEqual(moved.events[0].tables[0].seats.map((s) => [s.manage, s.seat]), [['r2', 4], ['r1', 7]]);
  assert.deepEqual(after('move', { table: 't2', seat: 1 }, moved).map((t) => t.seats.map((s) => [s.manage, s.seat])), [[['r2', 4]], [['r1', 1]]]);
  assert.deepEqual(after('release')[0].seats.map((s) => s.manage), ['r2']);
  assert.equal(after('release', { reservation: 'gone' }), board.events[0].tables, 'a seat this board does not hold changes nothing');
});

test('every browser wording of a dead connection keeps the change; only a decision drops it', () => {
  for (const message of ['TypeError: Failed to fetch', 'TypeError: Load failed', 'TypeError: NetworkError when attempting to fetch resource.', 'TypeError: The network connection was lost.', 'AbortError: signal is aborted without reason'])
    assert.equal(isRefusal({ message, code: '', status: 0 }), false, message);
  for (const status of [0, 401, 408, 429, 500, 502, 503, 504]) assert.equal(isRefusal({ message: 'upstream', code: 'X', status }), false, String(status));
  for (const status of [400, 403, 404, 409]) assert.equal(isRefusal({ message: 'SEAT_CHANGED', code: 'P0001', status }), true, String(status));
});

test('the sender hands the HTTP status on, so an outage is never taken for a refusal', async () => {
  const send = lineupSender({ rpc: async () => ({ error: { message: 'bad gateway', code: '' }, status: 502 }) });
  const q = createOfflineQueue({ storage: store(), groupId: 'g502', makeKey });
  q.enqueue('game', 'checkin', { reservation: 'r1' });
  const result = await q.replay(send);
  assert.equal(result.stopped, true);
  assert.equal(q.size(), 1);
});

test('two replays at once send each change once, and one added meanwhile is kept and sent', async () => {
  const s = store();
  const first = createOfflineQueue({ storage: s, groupId: 'twice', makeKey });
  const second = createOfflineQueue({ storage: s, groupId: 'twice', makeKey });
  first.enqueue('game', 'checkin', { reservation: 'r1' });
  const seen = [];
  const send = async (e) => { seen.push(e.input.reservation); await null; if (seen.length === 1) second.enqueue('game', 'release', { reservation: 'r2' }); };
  const [a, b] = await Promise.all([first.replay(send), second.replay(send)]);
  assert.deepEqual(seen, ['r1', 'r2']);
  assert.equal(a, b);
  assert.equal(first.size(), 0);
});

test('waiting changes belong to the account that made them', () => {
  const s = store();
  createOfflineQueue({ storage: s, groupId: 'g', userId: 'host-a', makeKey }).enqueue('game', 'checkin', { reservation: 'r1' });
  assert.equal(createOfflineQueue({ storage: s, groupId: 'g', userId: 'host-b', makeKey }).size(), 0);
  assert.equal(createOfflineQueue({ storage: s, groupId: 'g', userId: 'host-a', makeKey }).size(), 1);
});

test('the lineup keeps the board offline only for a host desk and players still refuse to queue', () => {
  const lineup = readFileSync(new URL('../src/components/home-games/HomeGameLineup.jsx', import.meta.url), 'utf8');
  assert.match(lineup, /hosting\.current = embedded && !readOnly && Boolean\(data\?\.events\?\.some\(g => g\.host\)\)/);
  assert.match(lineup, /if \(hosting\.current\) \{\s*\/\/ The host keeps working from the last verified board\./);
  assert.match(lineup, /setFailure\('Offline\. Reconnect To Verify Your Seat\. No Changes Will Be Queued\.'\)/);
  assert.match(lineup, /if \(host && QUEUEABLE\.includes\(action\) && queueChange\)/);
  assert.match(lineup, /event === 'SIGNED_OUT'\) offlineQueue\.clear\(\)/);
  assert.match(lineup, /const kept = embedded && !readOnly \?/);
  assert.match(lineup, /createOfflineQueue\(\{ groupId, userId \}\)/);
});

test('the desk around the lineup stays open offline, or the lineup could never show it', () => {
  const desk = readFileSync(new URL('../src/components/home-games/GameDesk.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(desk, /if\(document\.hidden\|\|!navigator\.onLine\)\{setRow\(null\)/);
  assert.match(desk, /if\(!navigator\.onLine\)\{hide\(false\);setRow\(kept\.current\?\.game===gameId\?kept\.current\.row:null\);return;\}/);
});

test('migrates legacy sessionStorage entries into durable storage and prunes entries older than 24 hours', async () => {
  const prevLocal = globalThis.localStorage;
  const prevSession = globalThis.sessionStorage;
  const primary = store();
  const legacy = store();
  globalThis.localStorage = primary;
  globalThis.sessionStorage = legacy;
  try {
    const now = Date.now();
    const legacyKey = 'hg-offline-queue:g-ttl:host-1';
    legacy.setItem(legacyKey, JSON.stringify([
      { id: 'stale-1', game: 'g1', action: 'checkin', input: { reservation: 'r-old' }, at: now - 90_000_000 },
      { id: 'fresh-1', game: 'g1', action: 'checkin', input: { reservation: 'r-new' }, at: now - 5_000 },
    ]));
    const q = createOfflineQueue({
      groupId: 'g-ttl',
      userId: 'host-1',
      makeKey,
    });
    assert.equal(q.size(), 1, 'expired 25-hour entry is pruned while fresh entry migrates');
    assert.equal(legacy.getItem(legacyKey), null, 'legacy sessionStorage entry is cleared after migration');
    assert.ok(primary.getItem(legacyKey), 'durable localStorage now holds migrated queue');
    const replayed = [];
    await q.replay(async (entry) => { replayed.push(entry.id); });
    assert.deepEqual(replayed, ['fresh-1']);
  } finally {
    globalThis.localStorage = prevLocal;
    globalThis.sessionStorage = prevSession;
  }
});
