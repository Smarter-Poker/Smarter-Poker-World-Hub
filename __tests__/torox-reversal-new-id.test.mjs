import assert from 'node:assert/strict';
import test from 'node:test';
import { settleWithDatabase } from '../src/lib/offerwall/settle.mjs';
import { getProvider } from '../src/lib/offerwall/providers.mjs';
import { toroxPostbackHash } from '../src/lib/offerwall/crypto.mjs';

const USER = '11111111-1111-4111-8111-111111111111';

function ledgerDb(rows, { refuse = false } = {}) {
  const calls = [];
  return {
    calls,
    async rpc(name, args) {
      calls.push(args);
      return { data: { ok: true, status: args.p_kind === 'reversal' ? 'reversed' : 'credited', diamonds: 0 }, error: null };
    },
    from(name) {
      const tests = [];
      const q = {
        select: () => q,
        eq: (k, v) => { tests.push((row) => row[k] === v); return q; },
        limit: () => q,
        then: (ok, bad) => Promise.resolve().then(() => {
          if (refuse) return { data: null, error: { message: 'down' } };
          if (name === 'offerwall_ledger' && tests.some(() => false)) return { data: [], error: null };
          // alreadyDecided reads kind/status for credits; reversals skip it.
          return { data: rows.filter((row) => tests.every((t) => t(row))), error: null };
        }).then(ok, bad),
      };
      return q;
    },
  };
}

const credit = (id, oid, diamonds, status = 'credited', at = '2026-12-20T00:00:00Z') => ({
  provider: 'torox', user_id: USER, kind: 'credit', transaction_id: id, status, diamonds,
  raw_payload: { query: { id, oid, user_id: USER } }, created_at: at,
});

test('a Torox reversal with a new id is pointed at the credit for the same player and offer', async () => {
  const db = ledgerDb([credit('credit-1', 'offer-9', 150), credit('credit-2', 'offer-other', 40)]);
  const result = await settleWithDatabase(db, {
    provider: 'torox', kind: 'reversal', transactionId: 'reversal-77', referenceId: 'reversal-77',
    userId: USER, diamonds: -150, payoutUsd: -1.5, raw: { query: { id: 'reversal-77', oid: 'offer-9' } },
  }, {});
  assert.equal(result.status, 'reversed');
  assert.equal(db.calls[0].p_reference_id, 'credit-1');
  assert.equal(db.calls[0].p_transaction_id, 'reversal-77');
  assert.equal(db.calls[0].p_diamonds, -150);
});

test('a Torox reversal picks the credit whose amount matches', async () => {
  const db = ledgerDb([
    credit('step-1', 'offer-9', 50, 'credited', '2026-12-21T00:00:00Z'),
    credit('step-2', 'offer-9', 200, 'credited', '2026-12-19T00:00:00Z'),
  ]);
  await settleWithDatabase(db, {
    provider: 'torox', kind: 'reversal', transactionId: 'reversal-78', referenceId: 'reversal-78',
    userId: USER, diamonds: -200, raw: { query: { oid: 'offer-9' } },
  }, {});
  assert.equal(db.calls[0].p_reference_id, 'step-2');
});

test('a Torox reversal that reuses the credit id, or finds no open credit, keeps its own reference', async () => {
  const same = ledgerDb([credit('credit-1', 'offer-9', 150)]);
  await settleWithDatabase(same, {
    provider: 'torox', kind: 'reversal', transactionId: 'credit-1', referenceId: 'credit-1',
    userId: USER, diamonds: -150, raw: { query: { oid: 'offer-9' } },
  }, {});
  assert.equal(same.calls[0].p_reference_id, 'credit-1');

  const gone = ledgerDb([credit('credit-1', 'offer-9', 150, 'reversed')]);
  await settleWithDatabase(gone, {
    provider: 'torox', kind: 'reversal', transactionId: 'reversal-79', referenceId: 'reversal-79',
    userId: USER, diamonds: -150, raw: { query: { oid: 'offer-9' } },
  }, {});
  assert.equal(gone.calls[0].p_reference_id, 'reversal-79');
});

test('an unreadable ledger makes Torox send the reversal again', async () => {
  const db = ledgerDb([], { refuse: true });
  const result = await settleWithDatabase(db, {
    provider: 'torox', kind: 'reversal', transactionId: 'reversal-80', referenceId: 'reversal-80',
    userId: USER, diamonds: -10, raw: { query: { oid: 'offer-9' } },
  }, {});
  assert.equal(result.status, 'db_error');
  assert.equal(db.calls.length, 0);
});

test('Torox credits are not looked up, and other partners are untouched', async () => {
  const db = ledgerDb([credit('credit-1', 'offer-9', 150)]);
  const ok = await settleWithDatabase(db, {
    provider: 'torox', kind: 'credit', transactionId: 'credit-3', userId: USER, diamonds: 10, raw: { query: { oid: 'offer-9' } },
  }, {});
  assert.equal(ok.status, 'credited');
  const other = ledgerDb([], { refuse: true });
  const r2 = await settleWithDatabase(other, {
    provider: 'cpx', kind: 'reversal', transactionId: 'r', referenceId: 'r', userId: USER, diamonds: -10, raw: {},
  }, {});
  assert.equal(r2.status, 'reversed');
});

test('Torox postback: signature, IP allowlist, negative reversal, 100 diamonds per dollar, plain 1/0', () => {
  const env = { TOROX_APP_TOKEN: 'app-key' };
  const torox = getProvider('torox');
  const sig = toroxPostbackHash('offer-9', USER, 'app-key');
  const base = { id: 'c1', oid: 'offer-9', amount: '150', user_id: USER, payout: '1.5', sig };
  const good = torox.parse({ query: base, env, ip: '44.212.211.226' });
  assert.equal(good.verified, true);
  assert.equal(good.kind, 'credit');
  assert.equal(good.diamonds, 150);
  assert.equal(good.transactionId, 'c1');
  assert.equal(torox.parse({ query: { ...base, sig: 'bad' }, env, ip: '44.212.211.226' }).verified, false);
  assert.equal(torox.parse({ query: base, env, ip: '203.0.113.9' }).verified, false);
  assert.deepEqual(good.ipAllowlist, ['44.212.211.226']);
  const rev = torox.parse({ query: { ...base, id: 'r1', amount: '-150', payout: '-1.5' }, env, ip: '44.212.211.226' });
  assert.equal(rev.kind, 'reversal');
  assert.equal(rev.diamonds, -150);
  assert.equal(torox.successBody, '1');
  assert.equal(torox.failureBody, '0');
});
