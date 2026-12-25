/**
 * A DOOR IS CALLED BY ITS REAL PARAMETER NAMES (2026-12-25, Club Arena #13720).
 * Run: node --test __tests__/a-door-is-called-by-its-real-parameter-names.law.test.mjs
 *
 * PostgREST finds a function by the NAMES of the parameters it is sent. One
 * extra or misspelled name is a 404 on every call. Two routes shipped that way:
 *   - facebook-data-deletion sent fn_close_account a `p_reason`, so no Facebook
 *     deletion request could ever close an account, and the refusal was
 *     swallowed into a `queued` row that alerted nobody;
 *   - economy-admin sent fn_ca_verify_ledger_chain `p_limit` for `p_last_n`, so
 *     the money Burn-In section answered 503 on every read.
 * The doubles here refuse a wrong name the way PostgREST does.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  closeForDataDeletion, DATA_DELETION_ALERT, DATA_DELETION_ALERT_SOURCE, reportQueuedDataDeletion,
} from '../src/lib/account/dataDeletion.mjs';

const USER = '11111111-1111-4111-8111-111111111111';
const REQUEST = '33333333-3333-4333-8333-333333333333';

// Read from pg_proc on production, 2026-12-25.
const DOORS = {
  fn_close_account: ['p_user_id'],
  purge_personal_assistant_data: ['p_user_id', 'p_scope'],
  fn_mark_gdpr_completed: ['p_request_id'],
  fn_ca_verify_ledger_chain: ['p_last_n'],
};

function world(options = {}) {
  const calls = [];
  const removed = [];
  return {
    calls,
    removed,
    auth: { admin: {
      async getUserById() {
        calls.push('read.identities');
        if (options.userError) return { data: null, error: { message: 'unreadable' } };
        return { data: { user: { identities: options.identities ?? [{ provider: 'facebook' }] } }, error: null };
      },
      async deleteUser(id, soft) {
        assert.equal(soft, true, 'the login goes softly: a hard delete is refused by the journals');
        calls.push('auth.deleteUser');
        return { error: options.loginError ? { message: 'refused' } : null };
      },
    } },
    storage: { from: () => ({
      async list(folder) {
        if (options.storageError) return { data: null, error: { message: 'list refused' } };
        return { data: folder === `avatars/${USER}` ? [{ id: 'f', name: 'me.jpg' }] : [], error: null };
      },
      async remove(names) { removed.push(...names); return { error: null }; },
    }) },
    from(table) {
      assert.equal(table, 'vip_subscriptions');
      return { select: () => ({ eq: async () => (options.subscriptionError
        ? { data: null, error: { message: 'unreadable' } }
        : { data: options.subscriptions ?? [], error: null }) }) };
    },
    async rpc(name, args) {
      calls.push(`rpc.${name}`);
      if (Object.keys(args).some((key) => !DOORS[name]?.includes(key))) {
        return { data: null, error: { code: 'PGRST202', message: `Could not find the function public.${name}` } };
      }
      if (options.rpcError === name) return { data: null, error: { message: 'refused' } };
      if (name === 'fn_close_account') return { data: options.closed ?? { ok: true, request_id: REQUEST }, error: null };
      return { data: true, error: null };
    },
  };
}

test('a Facebook-only account is closed completely, in order, and only then called completed', async () => {
  const db = world();
  const result = await closeForDataDeletion(db, USER);
  assert.equal(result.status, 'completed');
  assert.deepEqual(db.calls, ['read.identities', 'rpc.fn_close_account', 'rpc.purge_personal_assistant_data',
    'auth.deleteUser', 'rpc.fn_mark_gdpr_completed']);
  assert.deepEqual(db.removed, [`avatars/${USER}/me.jpg`]);
});

test('nothing is closed when the request alone is not enough', async () => {
  const cases = [
    [{ identities: [{ provider: 'facebook' }, { provider: 'email' }] }, 'other_sign_in_methods'],
    [{ identities: [] }, 'sign_in_methods_unreadable'],
    [{ userError: true }, 'sign_in_methods_unreadable'],
    [{ subscriptions: [{ status: 'active' }] }, 'paid_membership_running'],
    [{ subscriptions: [{ status: 'past_due' }] }, 'paid_membership_running'],
    [{ subscriptionError: true }, 'membership_unreadable'],
  ];
  for (const [options, reason] of cases) {
    const db = world(options);
    const result = await closeForDataDeletion(db, USER);
    assert.equal(result.status, 'queued', reason);
    assert.equal(result.detail.closure_deferred, reason);
    assert.ok(!db.calls.includes('rpc.fn_close_account'), `${reason} must close nothing`);
  }
  assert.equal((await closeForDataDeletion(world({ subscriptions: [{ status: 'canceled' }] }), USER)).status, 'completed');
});

test('a refusal keeps its reason and touches nothing else', async () => {
  const db = world({ closed: { ok: false, reason: 'club_chips' } });
  const result = await closeForDataDeletion(db, USER);
  assert.deepEqual(result, { status: 'queued', detail: { closure_deferred: 'club_chips' } });
  assert.equal(db.calls.at(-1), 'rpc.fn_close_account');
  assert.deepEqual(db.removed, []);
});

test('a step that fails after the closure is never called completed', async () => {
  for (const options of [
    { rpcError: 'purge_personal_assistant_data' }, { storageError: true }, { loginError: true }, { rpcError: 'fn_mark_gdpr_completed' },
  ]) {
    const result = await closeForDataDeletion(world(options), USER);
    assert.equal(result.status, 'queued', JSON.stringify(options));
    assert.equal(result.detail.profile_closed, true);
  }
});

test('a queued request is put in front of someone, without naming the person', async () => {
  const sent = [];
  await reportQueuedDataDeletion(
    { confirmationCode: 'sp-del-0123456789abcdef0123', detail: { closure_deferred: 'club_chips' } },
    { record: async (events) => sent.push(...events) },
  );
  assert.equal(sent.length, 1);
  assert.equal(sent[0].source, DATA_DELETION_ALERT_SOURCE);
  assert.equal(sent[0].alertname, DATA_DELETION_ALERT);
  assert.equal(sent[0].payload.reason, 'club_chips');
  assert.doesNotMatch(JSON.stringify(sent[0]), /user_id|fb_user/);
  const route = readFileSync('pages/api/auth/facebook-data-deletion.js', 'utf8');
  assert.match(route, /if \(status === 'queued'\) \{\s+try \{\s+await reportQueuedDataDeletion/);
  assert.match(route, /status = matchedUserId \|\| lookupFailed \? 'queued' : 'no_account_found'/,
    'a lookup that failed is not proof that there is no account');
});

test('every literal call of these doors sends only names the function takes', () => {
  const files = [];
  const walk = (dir) => readdirSync(dir).forEach((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(m?js|ts)$/.test(name)) files.push(path);
  });
  ['pages/api', 'src/lib'].forEach(walk);
  let seen = 0;
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    if (!source.includes('.rpc(')) continue;
    for (const [, name, body] of source.matchAll(/\.rpc\(\s*'(\w+)'\s*,\s*\{([^{}]*)\}/g)) {
      if (!DOORS[name]) continue;
      seen += 1;
      for (const [, key] of body.matchAll(/(?:^|[,\s])(p_\w+)\s*:/g)) {
        assert.ok(DOORS[name].includes(key), `${file} sends ${name} "${key}"; it takes ${DOORS[name].join(', ')}`);
      }
    }
  }
  assert.ok(seen >= 6, `expected the known calls, found ${seen}`);
});
