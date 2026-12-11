import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { checkMessageRpcReadiness } from '../scripts/ci/check-message-rpc-readiness.mjs';

const env = Object.freeze({
  NEXT_PUBLIC_SUPABASE_URL: 'https://database.example.invalid',
  SUPABASE_SERVICE_ROLE_KEY: 'test-only-service-key',
});
const refusal = { code: '22023', message: 'Invalid Message Notification Preview', details: null, hint: null };
const response = (status, body) => ({ status, async json() { return body; } });
const sendRefusal = () => response(400, refusal);
const emptyClaim = () => response(200, []);
const script = fileURLToPath(new URL('../scripts/ci/check-message-rpc-readiness.mjs', import.meta.url));

test('only the two fixed null-input POSTs can prove readiness', async () => {
  const calls = [];
  const result = await checkMessageRpcReadiness({ env, fetchImpl: async (url, options) => {
    calls.push({ url, options });
    return calls.length === 1 ? sendRefusal() : emptyClaim();
  } });
  assert.deepEqual(result, { sendPreviewRefused: true, nullClaimEmpty: true });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/fn_send_message_once`);
  assert.equal(calls[1].url, `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/fn_claim_message_push`);
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    p_conversation_id: null, p_sender_id: null, p_request_id: null,
    p_content: null, p_message_type: null, p_metadata: null, p_notification_preview: null,
  });
  assert.deepEqual(JSON.parse(calls[1].options.body), { p_sender_id: null, p_request_id: null });
  for (const { options } of calls) {
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
    assert.equal(options.headers.Authorization, `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`);
    assert.equal(options.headers['Content-Type'], 'application/json');
    assert.equal(options.headers.Accept, 'application/json');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    assert.ok(options.signal instanceof AbortSignal);
    assert.ok(Object.values(JSON.parse(options.body)).every(value => value === null));
  }
});

for (const missing of ['SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SUPABASE_URL']) {
  test(`missing ${missing} fails before any request`, async () => {
    let calls = 0;
    await assert.rejects(checkMessageRpcReadiness({
      env: { ...env, [missing]: ' ' },
      fetchImpl: async () => { calls += 1; return sendRefusal(); },
    }), /required; readiness was not checked/);
    assert.equal(calls, 0);
  });
}

for (const configuredUrl of ['http://database.example.invalid', 'https://user:password@database.example.invalid',
  'https://database.example.invalid/rest/v1', 'https://database.example.invalid?secret=value']) {
  test(`refuses a non-origin or insecure destination: ${configuredUrl.split('@').at(-1)}`, async () => {
    let calls = 0;
    await assert.rejects(checkMessageRpcReadiness({
      env: { ...env, NEXT_PUBLIC_SUPABASE_URL: configuredUrl },
      fetchImpl: async () => { calls += 1; return sendRefusal(); },
    }), /must be an HTTPS origin/);
    assert.equal(calls, 0);
  });
}

for (const [name, status, body] of [
  ['missing overload or stale schema cache', 404, { code: 'PGRST202', message: 'Function was not found' }],
  ['ambiguous overload', 300, { code: 'PGRST203', message: 'Multiple functions matched' }],
  ['wrong old overload refusal', 400, { code: '22023', message: 'Invalid Message' }],
  ['authorization refusal', 403, { code: '42501', message: 'Message Notification Send Is Server Only' }],
  ['successful response with error-shaped JSON', 200, refusal],
  ['server failure with expected text', 500, refusal],
  ['array-wrapped refusal', 400, [refusal]],
  ['numeric SQLSTATE', 400, { ...refusal, code: 22023 }],
]) {
  test(`send rejects ${name} without attempting the claim`, async () => {
    let calls = 0;
    await assert.rejects(checkMessageRpcReadiness({ env, fetchImpl: async () => {
      calls += 1;
      return response(status, body);
    } }), /seven-argument readiness was not proved/);
    assert.equal(calls, 1);
  });
}

for (const [name, status, body] of [
  ['missing claim', 404, { code: 'PGRST202' }],
  ['null body', 200, null], ['object body', 200, {}],
  ['nonempty array', 200, [{ id: 'unexpected-row' }]],
  ['string array', 200, '[]'], ['partial response', 206, []], ['no-content response', 204, []],
]) {
  test(`claim rejects ${name}`, async () => {
    let calls = 0;
    await assert.rejects(checkMessageRpcReadiness({ env, fetchImpl: async () => {
      calls += 1;
      return calls === 1 ? sendRefusal() : response(status, body);
    } }), /claim readiness was not proved/);
    assert.equal(calls, 2);
  });
}

test('transport and malformed JSON errors are sanitized and never retried', async () => {
  for (const malformedJson of [false, true]) {
    let calls = 0;
    const fail = () => { throw new Error(`reflected ${env.SUPABASE_SERVICE_ROLE_KEY}`); };
    await assert.rejects(checkMessageRpcReadiness({ env, fetchImpl: async () => {
      calls += 1;
      return malformedJson ? { status: 400, json: fail } : fail();
    } }), error => {
      assert.equal(error.message, 'fn_send_message_once: readiness request failed');
      assert.ok(!error.message.includes(env.SUPABASE_SERVICE_ROLE_KEY));
      return true;
    });
    assert.equal(calls, 1);
  }
});

for (const stage of ['send request', 'send response body', 'claim request']) {
  test(`deadline aborts ${stage}, including mocks which do not honor abort, without retry`, async () => {
    let calls = 0;
    let signal;
    const never = () => new Promise(() => {});
    await assert.rejects(checkMessageRpcReadiness({ env, timeoutMs: 10, fetchImpl: async (_url, options) => {
      calls += 1;
      signal = options.signal;
      if (stage === 'claim request' && calls === 1) return sendRefusal();
      if (stage === 'send response body') return { status: 400, json: never };
      return never();
    } }), /readiness timed out/);
    assert.equal(calls, stage === 'claim request' ? 2 : 1);
    assert.equal(signal.aborted, true);
  });
}

test('the deadline cannot be disabled or extended beyond the maintained maximum', async () => {
  for (const timeoutMs of [0, -1, 5001, Infinity, NaN, '5000']) {
    let calls = 0;
    await assert.rejects(checkMessageRpcReadiness({ env, timeoutMs, fetchImpl: async () => {
      calls += 1;
      return sendRefusal();
    } }), /positive integer no greater than 5000/);
    assert.equal(calls, 0);
  }
});

test('CLI fails visibly for missing credentials and accepts no input overrides', () => {
  const noCredential = spawnSync(process.execPath, [script], {
    env: { NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL }, encoding: 'utf8', timeout: 2_000,
  });
  assert.equal(noCredential.status, 1);
  assert.match(noCredential.stderr, /required; readiness was not checked/);
  assert.equal(noCredential.stdout, '');
  const override = spawnSync(process.execPath, [script, '--sender-id=unexpected'], {
    env: {}, encoding: 'utf8', timeout: 2_000,
  });
  assert.equal(override.status, 1);
  assert.match(override.stderr, /accepts no arguments/);
});

test('the required Safety Gate runs focused tests and the authenticated probe without a skip', () => {
  const workflow = readFileSync(new URL('../.github/workflows/build-safety-gate.yml', import.meta.url), 'utf8');
  const step = workflow.split('      - name: "CHECK 26a: Message RPC contract is installed"')[1]?.split('\n      - name:')[0];
  assert.ok(step, 'The readiness probe must remain in the existing required Safety Gate');
  assert.match(step, /SUPABASE_SERVICE_ROLE_KEY: \$\{\{ secrets\.SUPABASE_SERVICE_ROLE_KEY \}\}/);
  assert.match(step, /NEXT_PUBLIC_SUPABASE_URL: https:\/\/kuklfnapbkmacvwxktbh\.supabase\.co/);
  assert.match(step, /node --test __tests__\/message-rpc-readiness\.test\.mjs/);
  assert.match(step, /node scripts\/ci\/check-message-rpc-readiness\.mjs/);
  assert.doesNotMatch(step, /continue-on-error|if:|exit 0|\|\| true/);
  for (const file of ['message-push-delivery.test.mjs', 'push-worker-device-receipt.test.mjs', 'push-test-diagnostics.test.mjs']) {
    assert.equal(workflow.split(`__tests__/${file}`).length - 1, 1, `${file} remains enforced exactly once`);
  }
});
