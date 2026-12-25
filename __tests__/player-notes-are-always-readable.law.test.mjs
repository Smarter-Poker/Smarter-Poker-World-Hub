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

test('no note colour is drawn yellow, amber or gold, and drawing one never changes what is saved', async () => {
  const { NOTE_COLORS, noteColor } = await import('../src/lib/poker/noteColors.mjs');
  const hue = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const max = Math.max(r, g, b); const d = max - Math.min(r, g, b);
    if (d < 40) return null; // a grey has no hue
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };
  assert.ok(hue('#F39C12') > 20 && hue('#F39C12') < 75, 'the check knows amber when it sees it');
  for (const { ink, label } of NOTE_COLORS) {
    const h = hue(ink);
    assert.ok(h === null || h <= 20 || h >= 75, `${label} is drawn ${ink}`);
  }
  assert.equal(new Set(NOTE_COLORS.map((c) => c.ink)).size, NOTE_COLORS.length, 'two tags would look the same');
  // The route turns exactly these values into the labels the table accepts.
  const route = read('pages/api/poker/player-notes.js');
  for (const { stored } of NOTE_COLORS) assert.ok(route.includes(`'${stored}'`), `${stored} is not a value the route knows`);
  assert.equal(noteColor('#f39c12').stored, '#F39C12');
  const screen = read('src/components/poker/PlayerNotes.js');
  assert.match(screen, /onClick=\{\(\) => setColorTag\(stored\)\}/);
});

test('the notes card and the saved hands page wear the steel kit, never the old flat boxes', () => {
  for (const rel of ['src/components/poker/PlayerNotes.js', 'pages/hub/hand-history.js']) {
    const source = read(rel);
    assert.match(source, /HandsAndNotes\.module\.css/, rel);
    assert.doesNotMatch(source, /borderRadius|background:|#FFD700|⭐/i, `${rel} paints its own box again`);
  }
  const css = read('src/components/poker/HandsAndNotes.module.css');
  assert.match(css, /\.panel \{\s*composes: kit frame from '\.\.\/vip\/VipKit\.module\.css';/);
  // A failed read is told apart from an empty note, which could be written over.
  assert.match(read('src/components/poker/PlayerNotes.js'), /loadFailed \? \(/);
});

test('a saved note is shown as it was typed, not in Title Case', () => {
  // WorldCopyPolicy capitalizes every word on World Hub pages except players' own words.
  assert.match(read('src/components/ui/WorldCopyPolicy.jsx'), /'\[data-user-content\]'/);
  assert.match(read('src/components/poker/PlayerNotes.js'), /<p data-user-content="true">\{note\.note_content\}<\/p>/);
  assert.match(read('src/components/poker/PlayerQuickView.jsx'), /<div data-user-content="true"[^>]*>\s*\{note\.notes\}/);
});
