import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reportSettlement, SETTLEMENT_ALERT_SOURCE } from '../src/lib/offerwall/settlementAlert.mjs';
import { ALERT_TASK_ID, withDestination } from '../src/lib/operationalAlerts.mjs';

const event = { provider: 'offerwallgg', transactionId: 'tx1', kind: 'credit', userId: 'u1', diamonds: 10 };
const refused = { ok: false, status: 'db_error', error: 'DR6: refused' };
const run = async (result, ids = []) => {
  const sent = [];
  const outcome = await reportSettlement(event, result, { record: async (e) => { sent.push(...e); }, openIds: async () => ids });
  return { outcome, sent };
};

test('a refused reward opens one critical row that a retry of the same transaction reuses', async () => {
  const first = await run(refused);
  assert.equal(first.outcome, 'firing');
  assert.equal(first.sent[0].source, SETTLEMENT_ALERT_SOURCE);
  assert.equal(first.sent[0].severity, 'critical');
  assert.equal(first.sent[0].payload.user_id, 'u1');
  assert.match(first.sent[0].payload.error, /DR6/);
  assert.equal(withDestination(first.sent[0].payload).target_task_id, ALERT_TASK_ID);
  assert.equal((await run(refused)).sent[0].event_key, first.sent[0].event_key);
});

test('the retry that settles resolves the open row, and an ordinary settlement writes nothing', async () => {
  const settled = await run({ ok: true, status: 'credited', diamonds: 10 }, [7]);
  assert.equal(settled.outcome, 'resolved');
  assert.deepEqual(settled.sent[0].payload.resolves_event_ids, [7]);
  assert.deepEqual((await run({ ok: true, status: 'credited' })).sent, []);
  assert.deepEqual((await run({ ok: false, status: 'unknown_user' }, [7])).sent, []);
});

test('a store that cannot be written never changes the answer to the provider', async () => {
  const outcome = await reportSettlement(event, refused, { record: async () => { throw new Error('down'); } });
  assert.equal(outcome, 'unrecorded');
});

test('the postback reports every settlement before it answers the provider', () => {
  const route = readFileSync(new URL('../pages/api/offerwall/[provider].js', import.meta.url), 'utf8');
  const report = route.indexOf('await reportSettlement({ ...event, provider: provider.id }, result);');
  assert.ok(report > route.indexOf('await settleWithDatabase('));
  assert.ok(report < route.indexOf("result.status === 'db_error'"));
});
