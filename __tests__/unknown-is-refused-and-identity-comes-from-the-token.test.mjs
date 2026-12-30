/**
 * Contained fixes from the 2026-12-10 route audit (lane WH-D3), each proven by
 * running the REAL route file against stand-in clients.
 *
 *   1. /api/client-crash: the account on a crash row is the one the bearer
 *      token proves, never body.userId.
 *   2. /api/messenger/start-conversation: an unreadable block list or
 *      friendship is a 503, not "not blocked" / "friends".
 *   3. /api/auth/mfa/check-trusted: an unreadable factor row is a 503, not
 *      "no second factor".
 *   4. /api/kyc/start: the provider is one of the five the webhook knows.
 *   5. /api/geeves/conversations: the page size is bounded.
 *   6. /api/live/moderate: the co-host invite code is judged in constant time
 *      and a non-string code is never a match.
 *   7. Database and provider error text stays in the server log.
 *
 * The restricted cases fail on the code before the fix:
 *   H2_SOURCE_ROOT=<checkout of 82fac9b6> node --experimental-vm-modules --test <this file>
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ON_FIXED_SOURCE, ROOT, fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';

const ME = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const VICTIM = '33333333-3333-4333-8333-333333333333';
const DB_TEXT = 'relation "secret_internal_table" does not exist (SQLSTATE 42P01)';
const ENV = { NEXT_PUBLIC_SUPABASE_URL: 'https://unit-test.invalid', SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-role-key-0123456789', NODE_ENV: 'test' };

/**
 * A chainable stand-in for the Supabase client. `answer(table, calls)` decides
 * what a finished query returns; every query is recorded.
 */
function fakeDb({ answer = () => ({ data: null, error: null }), rpc = () => ({ data: null, error: null }), getUser } = {}) {
  const queries = [];
  const from = (table) => {
    const query = { table, calls: [] };
    queries.push(query);
    const builder = new Proxy({}, {
      get(_t, prop) {
        if (prop === 'then') {
          return (resolve, reject) => Promise.resolve(answer(table, query.calls, query)).then(resolve, reject);
        }
        return (...args) => { query.calls.push([prop, ...args]); return builder; };
      },
    });
    return builder;
  };
  return {
    queries,
    from,
    rpc: async (name, args) => { queries.push({ table: `rpc:${name}`, calls: [['rpc', args]] }); return rpc(name, args); },
    auth: { getUser: async (token) => (getUser ? getUser(token) : { data: { user: null }, error: { message: 'no' } }) },
  };
}

const rateLimit = { applyRateLimit: () => true, rateLimit: () => ({ ok: true }), LIMITS: { read: {}, write: {}, default: {} } };
const signedIn = (id) => ({ getServerUserWithFallback: async () => ({ user: { id }, error: null }) });
const reporting = { reportApiError: () => {} };

// ---------------------------------------------------------------- 1. client-crash

async function crash({ headers = {}, body }) {
  const db = fakeDb({
    getUser: async (token) => (token === 'good-token' ? { data: { user: { id: ME } }, error: null } : { data: { user: null }, error: { message: 'bad jwt' } }),
  });
  const route = await loadRoute('pages/api/client-crash.js', {
    doubles: {
      '../../src/lib/supabaseServerClient': { createClient: () => db },
      '../../src/lib/server/callerSupabase': { callerSupabase: () => db },
      '../../src/lib/apiRateLimit': rateLimit,
      '../../src/lib/crashSource.mjs': { nonProductionCrashReason: () => null },
      '../../src/lib/crashTriage.mjs': { buildPersistedCrashStack: (_t, stack) => stack, enrichClientCrash: () => ({ fingerprint: 'fp', freshness: { status: 'active_regression' } }) },
    },
    real: ['../../src/lib/expectedAuthRejections.mjs'],
  });
  const res = fakeRes();
  await route.default(fakeReq({ method: 'POST', headers, body }), res);
  const insert = db.queries.find((q) => q.table === 'client_crash_log')?.calls.find((c) => c[0] === 'insert');
  return { res, row: insert?.[1] };
}

test('client-crash: a crash is filed under the account the token proves, and a body userId is ignored (FAILS before the fix)', async () => {
  await withEnv(ENV, async () => {
    const forged = await crash({ body: { message: 'boom', userId: VICTIM } });
    assert.equal(forged.res.statusCode, 200);
    assert.equal(forged.row.user_id, null, 'no token: nobody is named, whatever the body says');

    const signed = await crash({ headers: { authorization: 'Bearer good-token' }, body: { message: 'boom', userId: VICTIM } });
    assert.equal(signed.row.user_id, ME, 'the verified account, not the one in the body');

    const expired = await crash({ headers: { authorization: 'Bearer stale-token' }, body: { message: 'boom', userId: VICTIM } });
    assert.equal(expired.res.body.ok, true, 'the crash is still kept');
    assert.equal(expired.row.user_id, null);
  });
});

test('client-crash: the browser reporter sends the session token and no account id', () => {
  if (!ON_FIXED_SOURCE) return;
  const source = readFileSync(join(ROOT, 'src/lib/reportClientCrash.js'), 'utf8');
  assert.match(source, /Authorization: `Bearer \$\{token\}`/);
  assert.match(source, /body: JSON\.stringify\(payload\),/);
  assert.doesNotMatch(source, /userId/);
});

// ---------------------------------------------------------------- 2. start-conversation

async function startConversation({ blockedError = null, friendshipError = null }) {
  const db = fakeDb({
    answer: (table) => {
      if (table === 'messenger_blocked') return blockedError ? { data: null, error: { message: blockedError } } : { data: [], error: null };
      if (table === 'friendships') return friendshipError ? { data: null, error: { message: friendshipError } } : { data: null, error: null };
      if (table === 'club_members') return { data: [], error: null };
      return { data: null, error: null };
    },
    rpc: name => name==='fn_ca_is_cert_account' ? {data:false} : ({ data: { success: true, conversation_id: 'c1', created: true }, error: null }),
  });
  const route = await loadRoute('pages/api/messenger/start-conversation.js', {
    doubles: {
      '../../../src/lib/serverAuth': signedIn(ME),
      '../../../src/lib/apiRateLimit': rateLimit,
      '../../../src/lib/supabaseServerClient': { createClient: () => db },
      '../../../src/lib/server/callerSupabase': { callerSupabase: () => db },
      '../../../src/lib/inBatches.mjs': { findSharedConversation: async () => ({ data: null, error: null }) },
    },
    real: ['../../../src/lib/security/postgrestInput.mjs', '../../../src/lib/messenger/directRecipient.mjs'],
  });
  const res = fakeRes();
  await route.default(fakeReq({ method: 'POST', headers: { authorization: 'Bearer x' }, body: { otherUserId: OTHER } }), res);
  return { res, db };
}

test('start-conversation: an unreadable block list or friendship refuses with 503 and creates nothing (FAILS before the fix)', async () => {
  await withEnv(ENV, async () => {
    const blockDown = await startConversation({ blockedError: DB_TEXT });
    assert.equal(blockDown.res.statusCode, 503, 'unknown is not "not blocked"');
    assert.ok(!JSON.stringify(blockDown.res.body).includes('secret_internal_table'));
    assert.ok(!blockDown.db.queries.some((q) => q.table.startsWith('rpc:')), 'no conversation was opened');

    const friendsDown = await startConversation({ friendshipError: DB_TEXT });
    assert.equal(friendsDown.res.statusCode, 503, 'unknown is not "friends"');
    assert.ok(!friendsDown.db.queries.some((q) => q.table.startsWith('rpc:')), 'no conversation was opened');

    const healthy = await startConversation({});
    assert.notEqual(healthy.res.statusCode, 503, 'a readable lookup carries on as before');
    assert.ok(healthy.db.queries.some((q) => q.table === 'rpc:fn_get_or_create_conversation'));
  });
});

// ---------------------------------------------------------------- 3. check-trusted

test('mfa/check-trusted: an unreadable factor row is 503, never "no second factor" (FAILS before the fix)', async () => {
  await withEnv(ENV, async () => {
    const load = (factor) => loadRoute('pages/api/auth/mfa/check-trusted.js', {
      doubles: {
        crypto: { default: {} },
        '../../../../src/lib/supabaseServerClient': { createClient: () => fakeDb({ answer: () => factor }) },
        '../../../../src/lib/serverAuth': signedIn(ME),
        '../../../../src/lib/apiRateLimit': rateLimit,
        '../../../../src/lib/apiErrorHandler': reporting,
        '../../../../src/lib/mfaGate': { verifyTrustedDevice: () => ({ ok: false, reason: 'none' }), signMfaProofToken: () => 'unused' },
        '../../../../src/lib/adminMfaProof.js': { resolveMfaSigningSecret: () => ({ secret: 'unit-test-signing-secret', source: 'MFA_SESSION_SECRET' }) },
        // 2026-12-11: which factors are on (text code, authenticator app).
        '../../../../src/lib/authenticatorFactor': {
          listAuthenticatorFactors: async () => ({ ok: true, all: [], verified: [] }),
          factorMethods: (row) => ({ sms: row?.enabled === true, authenticator: false, preferred: row?.enabled === true ? 'sms' : null }),
        },
      },
    });
    const run = async (factor) => {
      const route = await load(factor);
      const res = fakeRes();
      await route.default(fakeReq({ method: 'POST', headers: { authorization: 'Bearer x' } }), res);
      return res;
    };
    const down = await run({ data: null, error: { message: DB_TEXT } });
    assert.equal(down.statusCode, 503);
    assert.notEqual(down.body.mfaEnabled, false, 'it does not state that the factor is off');
    assert.ok(!JSON.stringify(down.body).includes('secret_internal_table'));

    const none = await run({ data: null, error: null });
    assert.deepEqual([none.statusCode, none.body.mfaEnabled], [200, false], 'a readable "no factor" still answers so');
    const enrolled = await run({ data: { enabled: true }, error: null });
    assert.deepEqual([enrolled.statusCode, enrolled.body.mfaEnabled, enrolled.body.trusted], [200, true, false]);
  });
});

// ---------------------------------------------------------------- 4. kyc/start

test('kyc/start: only a known provider reaches the database (FAILS before the fix)', async () => {
  await withEnv({ ...ENV, KYC_PROVIDER: undefined }, async () => {
    const run = async (body) => {
      const db = fakeDb({ rpc: () => ({ data: { ok: true }, error: null }) });
      const route = await loadRoute('pages/api/kyc/start.js', {
        doubles: {
          '../../../src/lib/supabaseServerClient': { createClient: () => db },
          '../../../src/lib/server/callerSupabase': { callerSupabase: () => db },
          '../../../src/lib/serverAuth': signedIn(ME),
          '../../../src/lib/apiRateLimit': rateLimit,
          '../../../src/lib/apiErrorHandler': reporting,
        },
      });
      const res = fakeRes();
      await route.default(fakeReq({ method: 'POST', headers: { authorization: 'Bearer x' }, body }), res);
      return { res, args: db.queries.find((q) => q.table === 'rpc:fn_kyc_start_inquiry')?.calls[0][1] };
    };
    for (const provider of ['evil-provider', 'stub; drop', { a: 1 }, 7, ['persona']]) {
      const refused = await run({ provider });
      assert.equal(refused.res.statusCode, 400, JSON.stringify(provider));
      assert.equal(refused.args, undefined, 'nothing was started');
    }
    const named = await run({ provider: 'persona' });
    assert.deepEqual([named.res.statusCode, named.args.p_provider, named.args.p_user_id], [200, 'persona', ME]);
    const defaulted = await run({});
    assert.deepEqual([defaulted.res.statusCode, defaulted.args.p_provider], [200, 'stub']);
  });
});

// ---------------------------------------------------------------- 5. geeves/conversations

test('geeves/conversations: the page size is bounded (FAILS before the fix)', async () => {
  await withEnv(ENV, async () => {
    const run = async (limit) => {
      const db = fakeDb({ answer: () => ({ data: [], error: null }) });
      const route = await loadRoute('pages/api/geeves/conversations.js', {
        doubles: {
          '../../../src/lib/serverAuth': signedIn(ME),
          '../../../src/lib/supabaseServerClient': { createClient: () => db },
          '../../../src/lib/server/callerSupabase': { callerSupabase: () => db },
          '../../../src/lib/apiErrorHandler': reporting,
        },
      });
      const res = fakeRes();
      await route.default(fakeReq({ method: 'GET', headers: { authorization: 'Bearer x' }, query: limit === undefined ? {} : { limit } }), res);
      const query = db.queries.find((q) => q.table === 'geeves_conversations');
      return { res, limit: query.calls.find((c) => c[0] === 'limit')[1], owner: query.calls.find((c) => c[0] === 'eq') };
    };
    assert.equal((await run('1000000')).limit, 50);
    assert.equal((await run('-5')).limit, 1);
    assert.equal((await run('abc')).limit, 10);
    assert.equal((await run(['7', '900'])).limit, 7);
    const plain = await run(undefined);
    assert.equal(plain.limit, 10);
    assert.deepEqual(plain.owner, ['eq', 'user_id', ME], 'own conversations only');
  });
});

// ---------------------------------------------------------------- 6. live/moderate

test('live/moderate: the invite code is compared in constant time and a non-string code is never a co-host (source FAILS before the fix)', async () => {
  await withEnv(ENV, async () => {
    const run = async (guest_invite_code) => {
      const db = fakeDb({
        answer: (table) => {
          if (table === 'live_streams') return { data: { id: 's1', broadcaster_id: OTHER, guest_invite_code: 'invite-code-123456', livekit_room: 'r', status: 'live' }, error: null };
          return { data: null, error: null };
        },
      });
      const route = await loadRoute('pages/api/live/moderate.js', {
        doubles: {
          '../../../src/lib/serverAuth': signedIn(ME),
          '../../../src/lib/supabaseServerClient': { createClient: () => db },
          '../../../src/lib/server/callerSupabase': { callerSupabase: () => db },
          '../../../src/lib/apiRateLimit': rateLimit,
        },
        real: ON_FIXED_SOURCE ? ['../../../src/lib/adminMfaProof.js'] : [],
      });
      const res = fakeRes();
      await route.default(fakeReq({ method: 'POST', headers: { authorization: 'Bearer x' }, body: { action: 'unpin_comment', stream_id: 's1', guest_invite_code } }), res);
      return res;
    };
    assert.equal((await run('wrong-code-123456')).statusCode, 403);
    assert.equal((await run('')).statusCode, 403);
    assert.equal((await run(undefined)).statusCode, 403);
    assert.equal((await run(['invite-code-123456'])).statusCode, 403, 'an array is not the code');
    assert.notEqual((await run('invite-code-123456')).statusCode, 403, 'the right code still makes a co-host');
  });
  const source = readFileSync(join(process.env.H2_SOURCE_ROOT || ROOT, 'pages/api/live/moderate.js'), 'utf8');
  assert.doesNotMatch(source, /stream\.guest_invite_code === guest_invite_code/);
  assert.match(source, /await constantTimeSecretEquals\(guest_invite_code, stream\.guest_invite_code\)/);
});

// ---------------------------------------------------------------- 7. error text

test('live/heartbeat and memory/dashboard: a database error answers with a fixed sentence (FAILS before the fix)', async () => {
  await withEnv(ENV, async () => {
    const failing = () => fakeDb({
      answer: () => ({ data: null, error: { message: DB_TEXT } }),
      rpc: () => ({ data: null, error: { message: DB_TEXT } }),
      getUser: async () => ({ data: { user: { id: ME } }, error: null }),
    });
    const heartbeat = await loadRoute('pages/api/live/heartbeat.js', {
      doubles: {
        '../../../src/lib/serverAuth': signedIn(ME),
        '../../../src/lib/supabaseServerClient': { createClient: failing },
        // The heartbeat writes the caller's own stream with the caller's token (2026-12-11).
        '../../../src/lib/server/callerSupabase': { callerSupabase: failing },
        '../../../src/lib/apiRateLimit': rateLimit,
      },
    });
    const beat = fakeRes();
    await heartbeat.default(fakeReq({ method: 'POST', headers: { authorization: 'Bearer x' }, body: { stream_id: 's1' } }), beat);
    assert.equal(beat.statusCode, 500);
    assert.ok(!JSON.stringify(beat.body).includes('secret_internal_table'), JSON.stringify(beat.body));

    const dashboard = await loadRoute('pages/api/memory/dashboard.js', {
      doubles: {
        '../../../src/lib/supabaseServerClient': { createClient: failing },
        '../../../src/lib/apiRateLimit': rateLimit,
        '../../../src/utils/trainingApiUtils': { withTiming: () => {} },
        '../../../src/lib/apiErrorHandler': reporting,
      },
    });
    const dash = fakeRes();
    await dashboard.default(fakeReq({ method: 'GET', headers: { authorization: 'Bearer x' } }), dash);
    assert.equal(dash.statusCode, 500);
    assert.ok(!JSON.stringify(dash.body).includes('secret_internal_table'), JSON.stringify(dash.body));
  });
});

test('no route in this set answers with the text of a database or provider error', () => {
  if (!ON_FIXED_SOURCE) return;
  const files = [
    'live/cleanup-stale.js', 'live/comment.js', 'live/create-live-post.js', 'live/end-stream.js', 'live/gifts.js',
    'live/heartbeat.js', 'live/leave-stream.js', 'live/moderate.js', 'live/preview-token.js', 'live/schedule.js',
    'live/share-stream-to-feed.js', 'live/start-stream.js', 'live/token.js', 'memory/dashboard.js',
    'hendonmob/auto-sync.js', 'hendonmob/auto-sync-receive.js', 'health/header.js', 'avatar/edit-avatar.js',
    'live-help/send-message.js', 'gto/generate-scenario.js', 'kyc/start.js',
  ];
  for (const file of files) {
    const source = readFileSync(join(ROOT, 'pages/api', file), 'utf8');
    const lines = source.split('\n');
    // A multi-line console call is the server log, which is where the detail belongs.
    const inLogCall = (index) => lines.slice(Math.max(0, index - 6), index).some((prior, offset, window) =>
      /console\.\w+\([^)]*\{\s*$/.test(prior) && !window.slice(offset + 1).some((between) => /^\s*\}\);/.test(between)));
    const answers = lines
      .map((line, index) => ({ line, index }))
      .filter(({ line, index }) => (/res\.(status\(\d+\)\.)?json\(/.test(line) || /^\s*(error|message|details|detail|kick_error):/.test(line)) && !inLogCall(index))
      .map(({ line }) => line);
    for (const line of answers) {
      if (/console\.|reportApiError/.test(line)) continue;
      assert.doesNotMatch(line, /\b(err|error|e|[a-zA-Z]+Err)\??\.(message|details|hint|stack)\b|response\?\.data|\.toString\(\)|kick_error: kickError\s*[,}]/, `pages/api/${file}: ${line.trim()}`);
    }
  }
});
