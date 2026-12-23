/**
 * 25 player notes are free and members keep unlimited (2026-12-23). The database
 * applies it to every new note (Club Arena migration 20261223151946). This law holds
 * the World Hub to its half: a player always reads and edits their own notes, a new
 * note past the allowance is told apart from a failed save, and old hands lose only
 * their action log.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, fakeReq, fakeRes, loadRoute } from './helpers/admin-second-factor-harness.mjs';

const ME = '33333333-3333-4333-8333-333333333333';
const THEM = '44444444-4444-4444-8444-444444444444';
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

function notesDb({ row = null, writeError = null } = {}) {
  const writes = [];
  const chain = (result) => {
    const c = {};
    for (const name of ['select', 'eq', 'order']) c[name] = () => c;
    c.maybeSingle = async () => result;
    return c;
  };
  const write = (op) => (payload) => {
    writes.push({ op, payload });
    return chain({ data: writeError ? null : { ...row, ...payload }, error: writeError });
  };
  return { writes, from: () => ({ ...chain({ data: row, error: null }), insert: write('insert'), update: write('update') }), rpc: async () => { throw new Error('no gate is asked'); } };
}

async function call(db, req) {
  const route = await loadRoute('pages/api/poker/player-notes.js', {
    real: ['../../../src/lib/poker/playerNotesLimit.mjs'],
    doubles: {
      '../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: { id: ME }, error: null }) },
      '../../../src/lib/apiSupabase': { getServiceSupabase: () => db },
      '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, rateLimit: () => true, LIMITS: {} },
      '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
    },
  });
  const res = fakeRes();
  await (route.default ?? route.namespace?.default ?? route)(fakeReq({ headers: { authorization: 'Bearer t' }, ...req }), res);
  return res;
}

test('a player reads their own note with no membership and no gate', async () => {
  const row = { id: 'n1', user_id: ME, target_user_id: THEM, notes: 'folds rivers', color_label: 'red' };
  const res = await call(notesDb({ row }), { method: 'GET', query: { targetPlayerId: THEM } });
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.note.note_content, 'folds rivers');
  assert.equal(res.body.note.color_tag, '#E74C3C');
});

test('the 26th note is named as the limit, not as a failed save', async () => {
  const body = { targetPlayerId: THEM, noteContent: 'x' };
  const limit = await call(notesDb({ writeError: { message: 'PLAYER_NOTES_LIMIT' } }), { method: 'POST', query: {}, body });
  assert.equal(limit.statusCode, 403);
  assert.equal(limit.body.code, 'PLAYER_NOTES_LIMIT');
  const broken = await call(notesDb({ writeError: { message: 'timeout' } }), { method: 'POST', query: {}, body });
  assert.equal(broken.statusCode, 500);
});

test('a colour is stored as the label the table accepts, and only when it changed', async () => {
  const fresh = notesDb();
  await call(fresh, { method: 'POST', query: {}, body: { targetPlayerId: THEM, noteContent: 'x', colorTag: '#9B59B6' } });
  assert.equal(fresh.writes[0].payload.color_label, 'purple');
  const yellow = notesDb({ row: { id: 'n1', color_label: 'yellow' } });
  await call(yellow, { method: 'POST', query: {}, body: { targetPlayerId: THEM, noteContent: 'x', colorTag: '#F39C12' } });
  assert.equal(yellow.writes[0].op, 'update');
  assert.equal('color_label' in yellow.writes[0].payload, false);
});

test('no screen puts a wall in front of notes a player already has', () => {
  const screen = read('src/components/poker/PlayerNotes.js');
  assert.doesNotMatch(screen, /useVIPGate|VIPGateModal/);
  assert.match(read('src/components/bankroll/PlayerNotes.jsx'), /isNotesLimit\(err\) \? NOTES_LIMIT_MESSAGE/);
});

test('an old hand from the table history loses its log and nothing else, and only on a clear no', async () => {
  const at = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
  const rows = [8, 1].map((days) => ({ id: `d${days}`, created_at: at(days), pot_size: 40, rake_amount: 2, winners: [1], actions: [{ action: 'raise' }] }));
  const chain = { then: (done) => done({ data: rows, error: null, count: 2 }) };
  for (const name of ['select', 'eq', 'contains', 'order', 'range']) chain[name] = () => chain;
  const ask = async (entitlement) => {
    const route = await loadRoute('pages/api/poker/engine/hand-history.js', {
      doubles: {
        '../../../../src/lib/serverAuth': { getServerUserWithFallback: async () => ({ user: { id: ME }, error: null }) },
        '../../../../src/lib/supabaseServerClient': { createClient: () => ({ from: () => chain }) },
        '../../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
        '../../../../src/lib/club-arena/handHistoryForViewer.mjs': { maskHandRowsForViewer: async (_db, hands) => ({ rows: hands }) },
        '../../../../src/lib/gates/serverFeatureGate': { readVipEntitlement: async () => entitlement },
      },
    });
    const res = fakeRes();
    await (route.default ?? route)(fakeReq({ headers: { authorization: 'Bearer t' }, query: { tableId: 't' } }), res);
    return res.body.hands;
  };
  const [old, recent] = await ask({ state: 'none' });
  assert.deepEqual(old, { ...rows[0], actions: null, actions_locked: true });
  assert.deepEqual(recent, rows[1]);
  for (const open of [{ state: 'vip' }, { state: 'trial' }, { state: 'pass' }, null]) assert.deepEqual(await ask(open), rows);
});
