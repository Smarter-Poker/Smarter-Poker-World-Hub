// Email fallback worker for urgent Home Game alerts (2026-12-17). The
// database claims and composes; this pins that the worker sends exactly what
// was claimed, through the existing provider path, once per notification, and
// records an honest outcome. The SQL side is proved in
// home-game-alerts-postgres.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deliverHomeGameAlertEmails, failureCode, homeGameEmailHtml, safeGameLink } from '../src/lib/push/homeGameEmail.mjs';

const row = (over = {}) => ({
  notification_id: 'n1', claim: 'c1', address: 'p@player.test', subject: 'Tuesday Club: Seat Confirmed',
  body: 'Your Seat Is Reserved. Open The Lineup For Details.\n\nOpen The Game: https://smarter.poker/hub/home-games/tuesday?lineupEvent=e#lineup',
  link: 'https://smarter.poker/hub/home-games/tuesday?lineupEvent=e#lineup', ...over,
});
function fakeDb(rows, finishResult = true) {
  const calls = [];
  return {
    calls,
    async rpc(name, args) {
      calls.push([name, args]);
      if (name === 'hg_claim_alert_emails') return { data: rows, error: null };
      return { data: finishResult, error: null };
    },
  };
}

test('sends each claimed row once with the notification as the idempotency key', async () => {
  const db = fakeDb([row(), row({ notification_id: 'n2', claim: 'c2' })]);
  const sent = [];
  const out = await deliverHomeGameAlertEmails(db, async (msg) => { sent.push(msg); return { ok: true, id: 're_' + sent.length }; });
  assert.deepEqual(out, { sent: 2, unconfirmed: 0 });
  assert.deepEqual(sent.map((m) => m.idempotencyKey), ['home-game-alert/n1', 'home-game-alert/n2']);
  assert.deepEqual(sent[0].to, ['p@player.test']);
  assert.match(sent[0].html, /href="https:\/\/smarter\.poker\/hub\/home-games\/tuesday\?lineupEvent=e#lineup"/);
  const finishes = db.calls.filter(([name]) => name === 'hg_finish_alert_email').map(([, a]) => a);
  assert.deepEqual(finishes[0], { p_notification: 'n1', p_claim: 'c1', p_provider_id: 're_1', p_failure: null });
});

test('a provider failure is recorded as a short code, never the provider body', async () => {
  const db = fakeDb([row()]);
  const out = await deliverHomeGameAlertEmails(db, async () => ({ ok: false, error: 'resend 422: {"message":"p@player.test is invalid"}' }));
  assert.deepEqual(out, { sent: 0, unconfirmed: 1 });
  const [, args] = db.calls.find(([name]) => name === 'hg_finish_alert_email');
  assert.equal(args.p_failure, 'resend_422');
  assert.equal(args.p_provider_id, null);
  assert.equal(failureCode('RESEND_API_KEY not configured'), 'email_not_configured');
  assert.equal(failureCode(undefined), 'provider_acceptance_unconfirmed');
});

test('a row without a smarter.poker link or address is not sent', async () => {
  for (const bad of [{ link: 'https://evil.example/x' }, { link: 'javascript:alert(1)' }, { address: '' }, { body: '' }]) {
    const db = fakeDb([row(bad)]);
    let sends = 0;
    const out = await deliverHomeGameAlertEmails(db, async () => { sends++; return { ok: true, id: 'x' }; });
    assert.equal(sends, 0);
    assert.deepEqual(out, { sent: 0, unconfirmed: 1 });
  }
  assert.equal(safeGameLink('https://smarter.poker/hub/x'), 'https://smarter.poker/hub/x');
  assert.equal(safeGameLink('https://smarter.poker.evil.example/'), null);
});

test('an unacknowledged finish is not counted as sent, and a failed claim throws', async () => {
  const out = await deliverHomeGameAlertEmails(fakeDb([row()], false), async () => ({ ok: true, id: 're_1' }));
  assert.deepEqual(out, { sent: 0, unconfirmed: 1 });
  await assert.rejects(deliverHomeGameAlertEmails({ rpc: async () => ({ data: null, error: { message: 'x' } }) }));
});

test('a paused fallback claims nothing and sends nothing; a failed switch read keeps it on', async () => {
  const calls = [];
  const paused = {
    from: (table) => { assert.equal(table, 'hg_feature_switches'); return { select: async () => ({ data: [{ key: 'alert_email_fallback', enabled: false }], error: null }) }; },
    rpc: async (fn) => { calls.push(fn); return { data: [], error: null }; },
  };
  let sends = 0;
  assert.deepEqual(await deliverHomeGameAlertEmails(paused, async () => { sends++; return { ok: true, id: 'x' }; }), { sent: 0, unconfirmed: 0, paused: true });
  assert.deepEqual(calls, [], 'hg_claim_alert_emails is never called while paused');
  assert.equal(sends, 0);
  const unreadable = { ...fakeDb([row()]), from: () => ({ select: async () => ({ data: null, error: { message: 'down' } }) }) };
  assert.equal((await deliverHomeGameAlertEmails(unreadable, async () => ({ ok: true, id: 're_1' }))).sent, 1);
});

test('the html escapes every value and repeats no raw link text', () => {
  const html = homeGameEmailHtml({ subject: '<b>Club</b>: Game Is On', body: 'A & B\n\nOpen The Game: https://smarter.poker/x', link: 'https://smarter.poker/x' });
  assert.doesNotMatch(html, /<b>Club/);
  assert.match(html, /&lt;b&gt;Club/);
  assert.match(html, /A &amp; B/);
  assert.doesNotMatch(html, /Open The Game: https/);
});

test('the dispatcher runs the fallback, the summary and the operations watch with no new schedule', () => {
  const dispatch = readFileSync(new URL('../pages/api/cron/push-dispatch.js', import.meta.url), 'utf8');
  assert.match(dispatch, /deliverHomeGameAlertEmails\(supabase\)/);
  assert.match(dispatch, /rpc\('hg_fatigue_summaries'\)/);
  assert.match(dispatch, /rpc\('hg_ops_watch'/);
});
