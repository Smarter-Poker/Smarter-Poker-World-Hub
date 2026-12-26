// LAW: THE ALL-DAY PLAYER CHECK GOES THROUGH THE DOORS PLAYERS GO THROUGH (2026-12-25).
//
// On 2026-12-24 nobody new could get into Club Arena from 4:24 to 8:12 AM
// Chicago, and the five-minute table probe stayed green: it never read the
// published client and never accepted its terms. These tests replay that
// morning, and pin that the check takes no seat, moves no chip, and raises one
// critical alert naming the step.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  acceptPublishedTerms, alreadyCoveredByLaterTerms, askForASeat, inClosedWindow, openLobby, readPublishedClient,
} from '../src/lib/playerCheck.mjs';
import { cronFailureEvent, nextFailureEpisode, settleFailureEpisode } from '../src/lib/ops/cronFailureAlerts.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const ROUTE = read('pages/api/cron/table-socket-probe.js');
const CODE = ROUTE.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
const REVISION = '2026-12-24-8dec828dc0465029';

function site(files) {
  return async (url) => {
    const body = files[new URL(url).pathname];
    return { ok: body !== undefined, status: body === undefined ? 404 : 200, text: async () => body, json: async () => JSON.parse(body) };
  };
}
const A = '/hub/club-arena';
const PUBLISHED = {
  [A]: `<script src="${A}/boot-self-heal.js"></script><script type="module" crossorigin src="${A}/assets/index-D9-v6.js"></script>`,
  [`${A}/assets/index-D9-v6.js`]: 'const x=()=>import("./legalDates-weoGW7XE-v6.js")',
  [`${A}/assets/legalDates-weoGW7XE-v6.js`]: `const a="${REVISION}";export{a as T}`,
  [`${A}/build-info.json`]: '{"ca_sha":"75d7c74e24ec4ac5bd1876bdc29534cf3eea0669"}',
};

test('it reads the terms revision from the files players are served', async () => {
  assert.deepEqual(await readPublishedClient({ fetchImpl: site(PUBLISHED) }),
    { terms_revision: REVISION, release: '75d7c74e24ec4ac5bd1876bdc29534cf3eea0669' });
});

test('a missing script, or a client naming no single revision, is a failure and never a pass', async () => {
  const without = { ...PUBLISHED };
  delete without[`${A}/assets/index-D9-v6.js`];
  await assert.rejects(readPublishedClient({ fetchImpl: site(without) }), /HTTP 404/);
  await assert.rejects(readPublishedClient({ fetchImpl: site({ ...PUBLISHED, [`${A}/assets/legalDates-weoGW7XE-v6.js`]: 'x' }) }), /0 terms revisions/);
});

test('December 24: the published terms are refused, and the second run in a row opens one critical alert naming the step', async () => {
  const refuse = async (url, init) => {
    assert.equal(new URL(url).pathname, '/api/club-arena/accept-tos');
    assert.deepEqual(JSON.parse(init.body), { termsRevision: REVISION });
    assert.ok(init.headers['X-Idempotency-Key']);
    return { ok: false, status: 409, json: async () => ({ error: 'Terms have changed. Refresh Club Arena before accepting' }) };
  };
  const error = await acceptPublishedTerms({ token: 't', revision: REVISION, fetchImpl: refuse }).then(() => null, (e) => e.message);
  assert.match(error, /refused \(HTTP 409: Terms have changed/);

  const events = [];
  const deps = { nowMs: Date.parse('2026-12-24T10:28:00Z'), record: async (e) => events.push(...e), findOpen: async (q) => { events.push(q); return [41]; } };
  let row = { last_run_at: '2026-12-24T10:23:00Z', metadata: {} };
  for (const minute of [28, 33, 38]) {
    const nowMs = Date.parse(`2026-12-24T10:${minute}:00Z`);
    const next = nextFailureEpisode({ previous: row, failed: true, errorMessage: `http_503: step accept_terms: ${error}`, nowMs });
    const episode = await settleFailureEpisode('table-socket-probe', next, deps);
    row = { last_run_at: new Date(nowMs).toISOString(), metadata: { failure_episode: episode } };
    assert.equal(events.length, minute === 28 ? 0 : 1);
  }
  assert.equal(events[0].alertname, 'PlayerCheckFailing');
  assert.equal(events[0].severity, 'critical');
  assert.match(events[0].payload.summary, /step accept_terms/);

  const next = nextFailureEpisode({ previous: row, failed: false, nowMs: deps.nowMs });
  await settleFailureEpisode('table-socket-probe', next, deps);
  assert.equal(events[1].alertname, 'PlayerCheckFailing', 'recovery looks for the same alert');
  assert.equal(events[2].status, 'resolved');
  assert.deepEqual(events[2].payload.resolves_event_ids, [41]);
  assert.equal(cronFailureEvent('any-other-job', { since: 'x' }).severity, 'warning', 'other jobs are unchanged');
});

test('an older client put back does not read as a lockout: a player who accepted later terms is not asked', async () => {
  const holding = (row, error = null) => ({ from: (table) => { assert.equal(table, 'profiles'); return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error }) }) }) }; } });
  const covered = (held, error) => alreadyCoveredByLaterTerms({ player: holding(held === undefined ? null : { club_arena_tos_revision: held }, error), playerId: 'u1', revision: REVISION });
  assert.equal(await covered('2026-12-26-c88157f0fe748ea6'), true);
  assert.equal(await covered('2026-12-23-18f2aacce0a36ac0'), false, 'December 24: the newer, refused terms are still sent');
  assert.equal(await covered(REVISION), false);
  assert.equal(await covered(null), false);
  await assert.rejects(covered(undefined), /could not be read/);
});

const player = (error, calls = []) => ({ calls, rpc: async (fn, args) => { calls.push([fn, args]); return { data: null, error: error && { message: error } }; } });
const TABLE = { id: 't1', club_id: 'c1', min_buy_in: 100 };

test('the seat step asks for one hundredth of a chip, and only the below-minimum refusal passes', async () => {
  const p = player('Buy-in below table minimum (min 100)');
  assert.deepEqual(await askForASeat({ player: p, playerId: 'u1', table: TABLE }), { refused_as_expected: true });
  assert.equal(p.calls.length, 1);
  assert.equal(p.calls[0][0], 'atomic_table_buyin');
  assert.equal(p.calls[0][1].p_amount, 0.01);
  assert.ok(!('p_idempotency_key' in p.calls[0][1]), 'no receipt key is spent');
  await assert.rejects(askForASeat({ player: player(null), playerId: 'u1', table: TABLE }), /accepted a buy-in below the minimum/);
  await assert.rejects(askForASeat({ player: player('SESSION_REVOKED: this session is signed out'), playerId: 'u1', table: TABLE }), /refused the player/);
  assert.ok((await askForASeat({ player: player('PLATFORM_FROZEN: scheduled maintenance'), playerId: 'u1', table: TABLE })).skipped);
  const none = player(null);
  assert.ok((await askForASeat({ player: none, playerId: 'u1', table: { ...TABLE, min_buy_in: 0 } })).skipped);
  assert.equal(none.calls.length, 0, 'a table that could accept the amount is never asked');
});

test('the lobby is read as the player, and a lobby that does not open is a failure', async () => {
  const lobby = (row, home) => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => row }) }) }),
    rpc: async () => home,
  });
  assert.equal((await openLobby({ player: lobby({ data: TABLE }, { data: { found: true } }), tableId: 't1' })).id, 't1');
  await assert.rejects(openLobby({ player: lobby({ data: null }, {}), tableId: 't1' }), /does not show/);
  await assert.rejects(openLobby({ player: lobby({ data: TABLE }, { data: { found: false, reason: 'membership_required' } }), tableId: 't1' }), /membership_required/);
});

test('the four new steps pause from 04:00 to 06:00 Chicago, summer and winter, and the original steps never do', () => {
  for (const [at, closed] of [['2026-12-25T09:59:00Z', false], ['2026-12-25T10:00:00Z', true], ['2026-12-25T11:59:00Z', true],
    ['2026-12-25T12:00:00Z', false], ['2026-07-01T09:30:00Z', true], ['2026-07-01T11:00:00Z', false]]) {
    assert.equal(inClosedWindow(new Date(at)), closed, at);
  }
  for (const step of ['published_client', 'accept_terms', 'lobby', 'seat_door']) {
    const at = CODE.indexOf(`door('${step}'`);
    assert.ok(at > 0, `${step} runs`);
    assert.ok(CODE.lastIndexOf('if (doors) {', at) > CODE.lastIndexOf('\n    }\n', at), `${step} is inside the window guard`);
  }
});

test('the route runs in order, names its failing step, and a run that measured nothing counts for nothing', () => {
  const order = ['signInWithPassword({ email, password })', "door('published_client'", "door('accept_terms'", 'await pickProbeTable(admin', "door('lobby'", "door('seat_door'", 'await openTableSocket('].map((s) => CODE.indexOf(s));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.equal([...CODE.matchAll(/res\.cronFailureReason = `step /g)].length, 2);
  assert.equal([...CODE.matchAll(/res\.cronRunSkipped = true;\s+return res\.status\(200\)\.json\(skipped\)/g)].length, 3);
  assert.match(read('src/lib/cronHealth.js'), /res\.cronRunSkipped \? \{\} : await failureMetadata\(/);
  assert.ok(!/atomic_table_buyin|chip_balance|cashout/.test(CODE), 'the route itself holds no money call');
});

test('a slow hand is not a dead table: the wait is well over the longest seen live and inside the function limit', () => {
  const wait = Number(/MOVE_TIMEOUT_MS = ([\d_]+)/.exec(CODE)[1].replace('_', ''));
  const socket = Number(/SOCKET_TIMEOUT_MS = ([\d_]+)/.exec(CODE)[1].replace('_', ''));
  assert.ok(wait >= 2 * 8_793);
  assert.ok(wait + socket <= 45_000, 'leaves 15 s of maxDuration 60 for the doors');
  assert.match(CODE, /maxDuration: 60/);
});

/* The socket helper, taken from the route's own text and driven by a stand-in socket. */
test('a table that arrives and then never moves is a failure; one that moves passes', async () => {
  const start = ROUTE.indexOf('export function openTableSocket(');
  const source = ROUTE.slice(start, ROUTE.indexOf('\n}\n', start) + 2).replace('export function', 'function');
  const drive = (frames) => {
    class FakeSocket {
      constructor() { setTimeout(() => { this.onopen(); for (const f of frames) this.onmessage({ data: JSON.stringify({ type: f }) }); }, 1); }
      close() {}
    }
    return new Function('WebSocket', 'PROBE_PROTOCOL_VERSION', 'SOCKET_TIMEOUT_MS', 'MOVE_TIMEOUT_MS', 'CLOSE_CODES',
      `${source}; return openTableSocket;`)(FakeSocket, 1, 50, 30, {})('https://e', 't', 'j');
  };
  assert.equal((await drive(['SNAPSHOT', 'DELTA'])).outcome, 'ok');
  assert.equal((await drive(['SNAPSHOT', 'PING'])).outcome, 'table_not_moving');
  assert.equal((await drive([])).outcome, 'no_snapshot');
});
