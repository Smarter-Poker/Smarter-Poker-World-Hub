import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const original = readFileSync(new URL('../pages/api/cron/critical-pager.js', import.meta.url), 'utf8');
function load(pending, { auth = true, scanError = null, messageError = null, texts = { working: true }, backup = async () => ({ delivered: false, webPush: { configured: false, ok: false }, webhook: { configured: false, ok: false } }), failover = async () => ({ triggered: false, staleSeconds: 12, ok: true }) } = {}) {
  const calls = [];
  const sb = { async rpc(name, args) { calls.push([name, args]); return name === 'fn_sp_critical_scan' ? { data: { pending, new: pending.length }, error: scanError } : { data: {} }; } };
  const context = { process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'isolated' } }, createClient: () => sb, validateCronAuth: () => auth, withCronHealth: (_, handler) => handler, adminRecipients: async () => [{ email: 'test@example.invalid' }], watchTextChannel: async () => texts, sendEmail: async (m) => { calls.push(['email', m]); return { ok: true }; }, messageOwner: async (_sb, page) => { calls.push(['message', page.id]); return messageError ? { ok: false, error: messageError } : { ok: true }; }, dispatchBackupPage: async (_sb, page) => { calls.push(['backup', page.id]); return backup(page); }, runTriviaFailover: failover, notifyTriviaChallengeAccepted: async () => ({ ok: true }), esc: String, watchHetznerSilence: async () => ({ silent: false }), watchScheduledJobs: async () => ({ conditions: 0, recorded: 0 }), correctRoomFacts: async () => ({ skipped: true }), watchRoomFacts: async () => ({ skipped: true }), watchPokerNearMe: async () => ({ skipped: true }), watchCommanderSaves: async () => ({ conditions: 0, recorded: 0 }), watchMagazine: async () => ({ conditions: [], recorded: 0 }), Date, JSON, String };
  const source = original.replace(/^import .*;\n/gm, '').replace('export const config', 'const config').replace('export default withCronHealth', 'globalThis.handler = withCronHealth');
  vm.runInNewContext(source, context);
  return { calls, async run() { const res = { status(n) { this.code = n; return this; }, json(value) { this.body = value; return this; } }; await context.handler({}, res); return res; } };
}
test('tournament failures retain chat destination with no message/email or fabricated delivery marks, including repeats', async () => {
  for (const page of [{ id: 1, rule: 'stuck_tournament' }, { id: 2, rule: 'future_tournament_rule', detail: { tournament_id: 'tournament' } }]) {
    const h = load([{ ...page, need_email: true, need_sms: true }]);
    for (let i = 0; i < 2; i++) { const r = await h.run(); assert.equal(r.code, 200); assert.equal(r.body.sent[0].destination, 'codex'); assert.equal(r.body.sent[0].emailed, false); assert.equal(r.body.sent[0].messaged, false); }
    assert.deepEqual(h.calls.map(x => x[0]), ['fn_sp_critical_scan', 'fn_sp_critical_scan']);
  }
});
test('unrelated critical delivery retains existing sender and receipt behavior', async () => {
  const h = load([{ id: 3, rule: 'payment_problem', title: 'isolated', need_email: true, need_sms: true }]);
  assert.equal((await h.run()).code, 200);
  assert.deepEqual(h.calls.map(x => x[0]), ['fn_sp_critical_scan', 'email', 'message', 'backup', 'fn_sp_critical_mark']);
  assert.equal(h.calls.at(-1)[1].p_sms, true);
});
test('a page whose message was refused is a failed run, and its receipt names the error', async () => {
  const h = load([{ id: 5, rule: 'payment_problem', title: 'isolated', need_email: true, need_sms: true }], { messageError: 'messenger send: refused' });
  assert.equal((await h.run()).code, 500);
  assert.equal(h.calls.at(-1)[1].p_error, 'messenger send: refused');
  assert.equal(h.calls.at(-1)[1].p_sms, false);
});
test('closed or unreadable texts never cost the owner a message', async () => {
  for (const texts of [{ working: false, reason: 'closed' }, { error: 'http 503' }]) {
    const h = load([{ id: 6, rule: 'payment_problem', title: 'isolated', need_email: true, need_sms: true }], { texts });
    assert.equal((await h.run()).code, texts.error ? 500 : 200);
    assert.deepEqual(h.calls.map(x => x[0]), ['fn_sp_critical_scan', 'email', 'message', 'backup', 'fn_sp_critical_mark']);
    assert.equal(h.calls.at(-1)[1].p_error, null);
  }
});
test('the page about texts is messaged like any other', async () => {
  const own = load([{ id: 7, rule: 'texts_down', title: 'isolated', need_email: true, need_sms: true }]);
  await own.run(); assert.ok(own.calls.some(x => x[0] === 'message'));
});
test('a page waits only for what it still needs, and a delivered page is never sent again', async () => {
  const waiting = load([{ id: 163, rule: 'payment_problem', title: 'isolated', need_email: false, need_sms: true }]);
  await waiting.run(); assert.deepEqual(waiting.calls.map(x => x[0]), ['fn_sp_critical_scan', 'message', 'backup', 'fn_sp_critical_mark']);
  const done = load([{ id: 164, rule: 'payment_problem', title: 'isolated', need_email: false, need_sms: false }]);
  await done.run(); assert.deepEqual(done.calls.map(x => x[0]), ['fn_sp_critical_scan']);
});
test('unauthorized calls and failed durable scans never claim chat delivery', async () => {
  const denied = load([], { auth: false }); assert.equal((await denied.run()).code, 401); assert.equal(denied.calls.length, 0);
  const failed = load([{ id: 4, rule: 'stuck_tournament' }], { scanError: { message: 'isolated failure' } }); assert.equal((await failed.run()).code, 500); assert.deepEqual(failed.calls.map(x => x[0]), ['fn_sp_critical_scan']);
});

test('the required operational inbox check executes this regression', () => {
  const workflow = readFileSync(new URL('../.github/workflows/build-safety-gate.yml', import.meta.url), 'utf8');
  assert.match(workflow, /run: node --test __tests__\/tournament-critical-pager-chat-only\.test\.mjs/);
});
