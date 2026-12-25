/**
 * LAW: AN RPC CALL FITS THE LIVE FUNCTION IT NAMES (2026-12-25, Club Arena #13720).
 *
 * facebook-data-deletion sent fn_close_account a `p_reason` it does not take, and
 * economy-admin sent `p_limit` where fn_ca_verify_ledger_chain takes `p_last_n`.
 * PostgREST refused both on every call. CHECK 26 passed them, because the names
 * exist. This pins the reader and the judge behind CHECK 26b, which would not have.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { parse, rpcContractCalls } from '../scripts/ci/lib/rpc-contract.mjs';
import { collectCalls, judge, questions } from '../scripts/ci/check-rpc-contract.mjs';

const read = (text) => rpcContractCalls(parse(text, 'route.js')).map(({ fn, variants, role, exempt, anyOf }) => ({ fn, variants, role, exempt, anyOf }));
const sends = (text) => read(text).map((c) => [c.fn, c.variants]);

/** What the database answers, from [parameters, how many have defaults, roles that may execute]. */
function database(functions) {
  return (asked) => ({
    calls: asked.length,
    findings: asked.flatMap(({ line, fn, keys, role }) => {
      const f = functions[fn];
      if (!f) return [{ line, kind: 'missing_function' }];
      const [names, defaults, roles] = f;
      const out = roles.includes(role) ? [] : [{ line, kind: `not_executable_by_${role}` }];
      const fits = !keys || (keys.every((k) => names.includes(k)) && names.every((n, i) => keys.includes(n) || i >= names.length - defaults));
      return fits ? out : [...out, { line, kind: 'signature_mismatch', sent: keys, live: `(${names.join(', ')})` }];
    }),
  });
}
const S = ['service_role'];
const live = database({
  fn_close_account: [['p_user_id'], 0, S],
  fn_ca_verify_ledger_chain: [['p_last_n'], 1, S],
  fn_page: [['p_user', 'p_limit', 'p_cursor'], 2, S],
  fn_player_only: [['p_x'], 0, ['authenticated']],
  fn_nobody: [['p_x'], 0, []],
});
const verdict = (text) => {
  const calls = rpcContractCalls(parse(text, 'route.js')).map((c) => ({ file: 'route.js', ...c }));
  const asked = questions(calls);
  return judge(calls, asked, live(asked));
};

test('the two calls that failed for a week are refused', () => {
  assert.match(verdict("await admin.rpc('fn_close_account', { p_user_id: id, p_reason: 'facebook' });")[0], /fn_close_account {2}signature_mismatch.*p_reason/);
  assert.match(verdict("await db.rpc('fn_ca_verify_ledger_chain', { p_limit: 500 });")[0], /signature_mismatch.*p_limit.*live \(p_last_n\)/);
  assert.deepEqual(verdict("await admin.rpc('fn_close_account', { p_user_id: id }); await db.rpc('fn_ca_verify_ledger_chain', { p_last_n: 5 });"), []);
});

test('a dropped function and a missing required name are refused', () => {
  assert.match(verdict("db.rpc('fn_dropped', { p_a: 1 })")[0], /missing_function/);
  assert.match(verdict("db.rpc('fn_close_account')")[0], /signature_mismatch/);
  assert.deepEqual(verdict("db.rpc('fn_ca_verify_ledger_chain')"), [], 'every parameter has a default');
});

test('a payload in a variable, a helper or a branch is read', () => {
  assert.deepEqual(sends("const args = { p_a: 1 }; if (x) args.p_b = 2; db.rpc('fn_x', args);"), [['fn_x', [['p_a'], ['p_a', 'p_b']]]]);
  assert.deepEqual(sends("const build = (u) => ({ p_u: u }); db.rpc('fn_x', build(1));"), [['fn_x', [['p_u']]]]);
  assert.deepEqual(sends("db.rpc('fn_x', { p_a: 1, ...(q ? { p_q: q } : {}) });"), [['fn_x', [['p_a', 'p_q'], ['p_a']]]]);
  assert.deepEqual(sends("const call = (name, args) => db.rpc(name, args); call('fn_x', { p_a: 1 }); call('fn_y');"), [['fn_x', [['p_a']]], ['fn_y', [[]]]]);
  assert.deepEqual(sends("let fn; let args; if (a) { fn = 'fn_x'; args = { p_x: 1 }; } else { fn = 'fn_y'; args = { p_y: 1 }; } db.rpc(fn, args);"), [['fn_x', [['p_x']]], ['fn_y', [['p_y']]]]);
  assert.deepEqual(sends('fetch(`${url}/rest/v1/rpc/fn_x`, { body: JSON.stringify({ p_a: 1 }) });'), [['fn_x', [['p_a']]]]);
});

test('every shape the payload can take must fit, not only the first', () => {
  assert.deepEqual(verdict("db.rpc('fn_page', { p_user: 1, ...(c ? { p_cursor: c } : {}) })"), []);
  assert.match(verdict("db.rpc('fn_page', { p_user: 1, ...(c ? { p_after: c } : {}) })")[0], /p_after/);
});

test('what cannot be read is said, never passed as read', () => {
  for (const text of ["db.rpc('fn_x', req.body)", "db.rpc('fn_x', { ...req.body })", "db.rpc('fn_x', { [k]: 1 })"]) {
    assert.deepEqual(sends(text), [['fn_x', null]], text);
  }
  assert.deepEqual(sends('db.rpc(req.body.fn, {})'), [[null, [[]]]]);
});

test('a comment is not a call', () => assert.deepEqual(sends("// db.rpc('fn_x', { p_a })\n/* db.rpc('fn_y') */"), []));

test('the role the route calls as is the one asked about', () => {
  const player = "const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { global: { headers: { Authorization: `Bearer ${token}` } } });";
  const server = 'const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY);';
  assert.deepEqual(verdict(`${player} db.rpc('fn_player_only', { p_x: 1 });`), []);
  assert.match(verdict(`${server} db.rpc('fn_player_only', { p_x: 1 });`)[0], /not_executable_by_service_role/);
  assert.match(verdict(`${player} db.rpc('fn_close_account', { p_user_id: 1 });`)[0], /not_executable_by_authenticated/);
  assert.deepEqual(verdict("export default (db) => db.rpc('fn_player_only', { p_x: 1 });"), [], 'unknown: one of the two may');
  assert.match(verdict("export default (db) => db.rpc('fn_nobody', { p_x: 1 });")[0], /not_executable_by_any_server_role/);
});

test('an answer that skipped a question is not a pass', () => {
  assert.throws(() => judge([], [{}], { calls: 0, findings: [] }), /did not answer every question/);
});

test('a finding reads the same wherever its line moves, so main can excuse it', () => {
  const call = "db.rpc('fn_close_account', { p_reason: 1 });";
  assert.deepEqual(verdict(call), verdict(`\n\n\n${call}`));
});

test('the calls in this repository are read, not skipped', () => {
  const calls = collectCalls();
  const blind = calls.filter((c) => !c.fn || !c.variants).map((c) => c.file);
  assert.ok(calls.length > 900, `${calls.length} calls`);
  // Each is a generic transport whose callers are read where they name the function,
  // except welcome-message, which is handed to executeClubWelcomeRequest.
  assert.deepEqual([...new Set(blind)].sort(), [
    'pages/api/messenger/welcome-message.js',
    'src/lib/security/decoyCredentials.mjs',
    'src/lib/security/providerAccountWatch.mjs',
  ], 'write the payload where it can be read: an object literal, a constant or a function in the same file');
});
