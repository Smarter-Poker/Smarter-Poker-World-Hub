// Dan, 2026-12-24: critical alerts are messaged to KingFish on Smarter.Poker, never texted.
// Run: node --test __tests__/critical-alerts-reach-the-owner-in-messenger.law.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALERT_OWNER_ID, ALERT_SENDER_ID, messageOwner, pageMessage, pageRequestId } from '../src/lib/ops/ownerMessenger.mjs';

const ROOM = '11111111-1111-4111-8111-111111111111';
const page = { id: 763, rule: 'magazine_daily_stale', title: 'The daily refresh has not finished', detected_at: '2026-12-24T12:50:00Z' };
function db({ room = { success: true, conversation_id: ROOM }, sent = { success: true, message_id: 'm1', notifications_committed: true, push_outbox_ids: ['p1'] }, error = null } = {}) {
  const calls = [];
  return { calls, async rpc(name, args) {
    calls.push([name, args]);
    if (name === 'fn_get_or_create_conversation') return { data: room, error: null };
    return { data: error ? null : sent, error };
  } };
}

test('a page is one message from SmarterPoker to KingFish, with its phone notification', async () => {
  const sb = db(); const pushes = [];
  assert.deepEqual(await messageOwner(sb, page, { deliverPush: async (...a) => { pushes.push(a.slice(1)); } }), { ok: true, id: 'm1' });
  assert.deepEqual(sb.calls[0], ['fn_get_or_create_conversation', { p_user_id: ALERT_SENDER_ID, p_other_user_id: ALERT_OWNER_ID }]);
  const send = sb.calls[1][1];
  assert.equal(sb.calls[1][0], 'fn_send_message_once');
  assert.equal(send.p_conversation_id, ROOM);
  assert.equal(send.p_sender_id, ALERT_SENDER_ID);
  assert.match(send.p_content, /^CRITICAL ALERT\nThe daily refresh has not finished\nDetected Dec 24, 6:50\sAM Central\./);
  assert.deepEqual(pushes, [[ALERT_SENDER_ID, send.p_request_id, ['p1']]]);
});

test('a retry carries the same request id and the same words, so the database replays it', async () => {
  const a = db(); const b = db(); const deliverPush = async () => {};
  await messageOwner(a, page, { deliverPush }); await messageOwner(b, { ...page, attempts: 3 }, { deliverPush });
  assert.deepEqual(a.calls[1], b.calls[1]);
  assert.match(pageRequestId(763), /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  assert.notEqual(pageRequestId(763), pageRequestId(764));
});

test('only a message the database confirmed counts as delivered', async () => {
  const deliverPush = async () => {};
  for (const sb of [db({ room: { success: false, error: 'not authorized' } }), db({ error: { message: 'Cannot Send To This Conversation' } }), db({ sent: null }), db({ sent: { success: true } }), { rpc: async () => { throw new Error('down'); } }]) {
    const r = await messageOwner(sb, page, { deliverPush });
    assert.equal(r.ok, false); assert.ok(r.error);
  }
});

test('a push that fails leaves the message delivered', async () => {
  assert.equal((await messageOwner(db(), page, { deliverPush: async () => { throw new Error('push down'); } })).ok, true);
});

test('any title fits the limits the send enforces', () => {
  for (const title of ['x'.repeat(9000), '🂡'.repeat(3000), '', undefined]) {
    const text = pageMessage({ ...page, title });
    assert.ok(Array.from(text).length <= 2000 && text.length > 0);
  }
  assert.match(pageMessage({ title: 't', detected_at: 'nonsense' }), /^CRITICAL ALERT\nt\nThe details/);
});
