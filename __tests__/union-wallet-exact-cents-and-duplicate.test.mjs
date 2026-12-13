import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const UNION_ID = '22222222-2222-4222-8222-222222222222';
const CLUB_ID = '33333333-3333-4333-8333-333333333333';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const OP_ID = '44444444-4444-4444-8444-444444444444';

function compiled(relPath, dependencies, globals = {}) {
  const source = readFileSync(new URL(relPath, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {
    fileName: relPath,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(
    code,
    {
      module,
      exports: module.exports,
      require(name) {
        assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
        return dependencies[name];
      },
      ...globals,
    },
    { filename: relPath }
  );
  return module.exports;
}

const contracts = compiled('../src/contracts/orb4_syndicate.ts', { zod: require('zod') });
const handlerSource = readFileSync(
  new URL('../pages/api/club-arena/union-wallet.js', import.meta.url),
  'utf8'
);

test('validateUnionWallet preserves exact-cent decimals without Math.floor truncation', () => {
  const cases = [
    { action: 'send_to_club', unionId: UNION_ID, clubId: CLUB_ID, amount: 25.58 },
    { action: 'send_to_club', unionId: UNION_ID, clubId: CLUB_ID, amount: 0.5 },
    { action: 'send_to_club', unionId: UNION_ID, clubId: CLUB_ID, amount: 0.01 },
    { action: 'fund_bbj_pool', unionId: UNION_ID, amount: 19.99 },
    { action: 'fund_spin_reserve', unionId: UNION_ID, amount: 999_999_999.99, fromWallet: 'chip_balance' },
    { action: 'bbj_backup_transfer', unionId: UNION_ID, amount: 123.45, destination: 'main' },
    { action: 'promo_send', unionId: UNION_ID, amount: 0.25, destination: 'club', clubId: CLUB_ID },
  ];

  for (const payload of cases) {
    const res = contracts.validateUnionWallet(payload);
    assert.equal(res.success, true, `Expected ${payload.action} ${payload.amount} to pass: ${res.error}`);
    assert.equal(res.data.amount, payload.amount, `Amount ${payload.amount} must not be truncated`);
  }
});

test('validateUnionWallet rejects sub-cent dust, zero, negative, non-finite, and > 1B amounts', () => {
  for (const badAmount of [0, -10, 0.0001, 0.001, 10.005, 1_000_000_000.01, NaN, Infinity]) {
    const res = contracts.validateUnionWallet({
      action: 'send_to_club',
      unionId: UNION_ID,
      clubId: CLUB_ID,
      amount: badAmount,
    });
    assert.equal(res.success, false, `Expected ${String(badAmount)} to be rejected`);
  }
});

test('validateMintChips stays whole-chip only and rejects fractional dust', () => {
  assert.equal(
    contracts.validateMintChips({ clubId: CLUB_ID, amount: 100 }).success,
    true
  );
  for (const bad of [0, -1, 0.0001, 25.58, 1_000_000_001]) {
    assert.equal(
      contracts.validateMintChips({ clubId: CLUB_ID, amount: bad }).success,
      false,
      `MintChips should reject ${bad}`
    );
  }
});

test('union-wallet handler emits duplicate: true on 409 DB replays and enforces platform freeze on mutations', async () => {
  assert.doesNotMatch(
    handlerSource,
    /\.status\(409\)\s*\.json\(\{\s*success:\s*false,\s*error:/,
    'Every 409 DB duplicate response must include duplicate: true so clients can distinguish confirmed replays from in-flight 409s'
  );
  assert.match(handlerSource, /refuseWhileFrozen\(supabaseAdmin,\s*res,\s*\{\s*route:\s*'union-wallet'\s*\}\)/);

  function loadHandler({ frozen = false, rpcResponse = { data: { success: true }, error: null } } = {}) {
    const rpcs = [];
    const supabaseMock = {
      auth: {
        async getUser() {
          return { data: { user: { id: USER_ID } }, error: null };
        },
      },
      from(table) {
        return {
          select() {
            return {
              eq() {
                return {
                  eq() {
                    return {
                      async maybeSingle() {
                        if (table === 'union_admins') return { data: { role: 'union_lead' }, error: null };
                        return { data: null, error: null };
                      },
                    };
                  },
                  async maybeSingle() {
                    if (table === 'clubs') return { data: { id: CLUB_ID, name: 'Kings Club' }, error: null };
                    if (table === 'unions') return { data: { settings: {} }, error: null };
                    return { data: null, error: null };
                  },
                };
              },
            };
          },
        };
      },
      async rpc(name, args) {
        rpcs.push({ name, args });
        if (name === 'fn_platform_frozen') return { data: frozen, error: null };
        return typeof rpcResponse === 'function' ? rpcResponse(name, args) : rpcResponse;
      },
    };

    const mod = compiled(
      '../pages/api/club-arena/union-wallet.js',
      {
        '../../../src/lib/supabaseServerClient': { createClient: () => supabaseMock },
        '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {} } },
        '../../../src/contracts/orb4_syndicate': contracts,
        '../../../src/lib/club-arena/idempotency': { checkIdempotency: () => false, cacheResponse: () => {} },
        '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
        '../../../src/lib/adminSecondFactor.js': { requirePlatformAuthoritySecondFactor: async () => true },
        '../../../src/lib/club-arena/platformFreeze': {
          async refuseWhileFrozen(db, res) {
            const { data } = await db.rpc('fn_platform_frozen');
            if (data) {
              res.status(503).json({ success: false, error: 'platform_frozen', retryable: true });
              return true;
            }
            return false;
          },
        },
      },
      { process: { env: {} }, console: { warn() {}, error() {} } }
    );
    return { handler: mod.default, rpcs };
  }

  function makeRes() {
    const out = { statusCode: 200, body: null };
    return {
      out,
      headersSent: false,
      status(code) {
        out.statusCode = code;
        return this;
      },
      json(body) {
        out.body = body;
        this.headersSent = true;
        return this;
      },
    };
  }

  // 1. Exact-cent transfer passes 25.58 untouched to fn_union_send_to_club_atomic
  {
    const { handler, rpcs } = loadHandler({
      rpcResponse: { data: { success: true, union_balance_after: 974.42 }, error: null },
    });
    const res = makeRes();
    await handler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer tok', 'x-idempotency-key': OP_ID },
        body: { action: 'send_to_club', unionId: UNION_ID, clubId: CLUB_ID, amount: 25.58 },
      },
      res
    );
    assert.equal(res.out.statusCode, 200);
    assert.equal(res.out.body.success, true);
    assert.equal(res.out.body.amount, 25.58);
    const sendCall = rpcs.find((c) => c.name === 'fn_union_send_to_club_atomic');
    assert.equal(sendCall.args.p_amount, 25.58);
    assert.equal(sendCall.args.p_op_id, OP_ID);
  }

  // 2. DB duplicate returns 409 WITH duplicate: true
  {
    const { handler } = loadHandler({
      rpcResponse: { data: { success: false, duplicate: true, error: 'operation already processed' }, error: null },
    });
    const res = makeRes();
    await handler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer tok', 'x-idempotency-key': OP_ID },
        body: { action: 'bbj_backup_transfer', unionId: UNION_ID, amount: 12.34, destination: 'main' },
      },
      res
    );
    assert.equal(res.out.statusCode, 409);
    assert.equal(res.out.body.duplicate, true);
  }

  // 3. Frozen platform refuses mutations with 503 before touching money RPCs
  {
    const { handler, rpcs } = loadHandler({ frozen: true });
    const res = makeRes();
    await handler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer tok', 'x-idempotency-key': OP_ID },
        body: { action: 'send_to_club', unionId: UNION_ID, clubId: CLUB_ID, amount: 25.58 },
      },
      res
    );
    assert.equal(res.out.statusCode, 503);
    assert.equal(res.out.body.error, 'platform_frozen');
    assert.equal(
      rpcs.some((c) => c.name === 'fn_union_send_to_club_atomic'),
      false
    );
  }

  // 4. fund_spin_reserve DB duplicate returns 409 WITH duplicate: true
  {
    const { handler } = loadHandler({
      rpcResponse: { data: { ok: false, duplicate: true, reason: 'already_processed' }, error: null },
    });
    const res = makeRes();
    await handler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer tok', 'x-idempotency-key': OP_ID },
        body: { action: 'fund_spin_reserve', unionId: UNION_ID, amount: 25.58, fromWallet: 'chip_balance' },
      },
      res
    );
    assert.equal(res.out.statusCode, 409);
    assert.equal(res.out.body.duplicate, true);
  }

  // 5. classifyUnionRpcStatus maps deterministic refusals to 400/404 and keeps unexpected failures at 500
  {
    const { handler } = loadHandler({
      rpcResponse: { data: { success: false, error: 'club not found' }, error: null },
    });
    const res = makeRes();
    await handler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer tok', 'x-idempotency-key': OP_ID },
        body: { action: 'send_to_club', unionId: UNION_ID, clubId: CLUB_ID, amount: 10 },
      },
      res
    );
    assert.equal(res.out.statusCode, 404);
  }
  {
    const { handler } = loadHandler({
      rpcResponse: { data: { success: false, error: 'amount must be to two decimals' }, error: null },
    });
    const res = makeRes();
    await handler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer tok', 'x-idempotency-key': OP_ID },
        body: { action: 'send_to_club', unionId: UNION_ID, clubId: CLUB_ID, amount: 10 },
      },
      res
    );
    assert.equal(res.out.statusCode, 400);
  }
  {
    const { handler } = loadHandler({
      rpcResponse: { data: { success: false, error: 'unexpected storage failure' }, error: null },
    });
    const res = makeRes();
    await handler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer tok', 'x-idempotency-key': OP_ID },
        body: { action: 'send_to_club', unionId: UNION_ID, clubId: CLUB_ID, amount: 10 },
      },
      res
    );
    assert.equal(res.out.statusCode, 500);
  }
});
