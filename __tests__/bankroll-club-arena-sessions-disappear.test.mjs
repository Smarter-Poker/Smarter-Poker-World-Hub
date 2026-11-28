// Owner, 2026-11-28: "log club arena sessions" should auto disappear when there
// is nothing to add to it or after you logged them. The dashboard card and the
// Log sheet panel both derive from the ledger read (external_ref / old notes
// marker), never from a dismissal flag, so they stay gone across a reload.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  logSessions,
  markLogged,
  panelView,
  promptView,
  unloggedSessions,
} from '../src/lib/bankroll/clubArenaSessions.mjs';

const ME = 'user-1';
const s = (key, extra = {}) => ({ kind: 'cash', key, marker: `[club-arena:cash:${key}]`, startAt: `2026-11-2${key.length}T10:00:00Z`, logged: false, ...extra });
const ready = (sessions, extra = {}) => ({ userId: ME, loading: false, error: null, sessions, ...extra });

test('(1) nothing to log: the dashboard card and the panel render nothing', () => {
  assert.equal(promptView(ready([])), 'hidden');
  assert.equal(panelView(ready([])), 'hidden');
  const allLogged = [s('a', { logged: true }), s('bb', { logged: true })];
  assert.equal(promptView(ready(allLogged)), 'hidden', 'not "0 sessions"');
  assert.equal(promptView(ready(allLogged), true), 'hidden', 'an opened card closes too');
  assert.equal(panelView(ready(allLogged)), 'hidden');
  assert.equal(promptView(ready([s('a')])), 'prompt');
  assert.equal(promptView(ready([s('a')]), true), 'panel');
  assert.equal(panelView(ready([s('a')])), 'list');
});

test('(2) Log All: every landed session leaves; a failed one stays and is the only one shown', async () => {
  const targets = [s('a'), s('bb'), s('ccc'), s('dddd')];
  const written = [];
  const outcome = await logSessions(targets, {
    fresh: new Set(['club-arena:cash:dddd']), // logged on another device a moment ago
    write: async (session) => {
      if (session.key === 'bb') throw Object.assign(new Error('network'), { code: 'NET' });
      if (session.key === 'ccc') throw { code: '23505', message: 'duplicate key' };
      written.push(session.key);
    },
  });
  assert.deepEqual(written, ['a'], 'one insert per session, none for one the ledger already holds');
  assert.equal(outcome.done, 1);
  assert.equal(outcome.already, 2);
  assert.deepEqual(outcome.failed.map((f) => f.session.key), ['bb'], 'a failure does not stop the rest');
  assert.deepEqual([...outcome.loggedRefs].sort(), ['club-arena:cash:a', 'club-arena:cash:ccc', 'club-arena:cash:dddd']);
  const after = markLogged(targets, outcome.loggedRefs);
  assert.deepEqual(unloggedSessions(after).map((x) => x.key), ['bb']);
  assert.equal(promptView(ready(after)), 'prompt', 'drops to the remaining count');
  assert.equal(panelView(ready(after)), 'list');
});

test('(2) Log All with everything landing: the card and panel disappear at once', async () => {
  const targets = [s('a'), s('bb')];
  const outcome = await logSessions(targets, { write: async () => {} });
  const after = markLogged(targets, outcome.loggedRefs);
  assert.equal(promptView(ready(after), true), 'hidden');
  assert.equal(panelView(ready(after)), 'hidden');
});

test('(3) the count comes from the ledger read, so a reload after logging stays empty', () => {
  // A reload rebuilds sessions with logged = isLogged(ledger refs); the views
  // read nothing else (no dismissal flag, no stored count).
  const reloaded = [s('a', { logged: true })];
  assert.equal(promptView(ready(reloaded)), 'hidden');
  const component = readFileSync(new URL('../src/components/bankroll/ClubArenaSessions.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(component, /localStorage|sessionStorage|dismiss/i, 'no dismissal state');
  assert.match(component, /promptView\(\{ \.\.\.data, userId \}, open\)/);
  assert.match(component, /panelView\(\{ \.\.\.data, userId \}\)/);
  // A Log in one surface makes the other read the ledger again.
  assert.match(component, /addEventListener\('bankroll-updated'/);
  assert.match(component, /new CustomEvent\('bankroll-updated', \{ detail: \{ source: instance\.current \} \}\)/);
});

test('(4) loading shows nothing; a read error hides the card but shows on the panel', () => {
  assert.equal(promptView(ready([s('a')], { loading: true })), 'hidden');
  assert.equal(panelView(ready([s('a')], { loading: true })), 'hidden');
  assert.equal(promptView(ready([], { error: 'Could Not Read Your Club Arena Buy-Ins: boom' })), 'hidden');
  assert.equal(promptView(ready([], { error: 'x' }), true), 'hidden');
  assert.equal(panelView(ready([], { error: 'x' })), 'error', 'never hidden silently on the panel');
  assert.equal(promptView({ userId: null, loading: false, error: null, sessions: [s('a')] }), 'hidden');
  assert.equal(panelView({ userId: null, loading: false, error: null, sessions: [s('a')] }), 'hidden');
});

test('the panel lists only sessions still to log', () => {
  const component = readFileSync(new URL('../src/components/bankroll/ClubArenaSessions.jsx', import.meta.url), 'utf8');
  assert.match(component, /const rows = waiting\.slice\(\)\.reverse\(\);/);
  assert.match(component, /\{rows\.map\(\(session\) =>/);
  assert.doesNotMatch(component, /Reading Your Club Arena History/, 'no loading placeholder that then vanishes');
  assert.doesNotMatch(component, /No Finished Club Arena Sessions Since/, 'no empty card');
});
