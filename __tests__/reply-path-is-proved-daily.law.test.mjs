// LAW: a reply from a venue reaches us, and that is proved every day (2026-12-31).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { REPLY_PROBE, outreachTokenFromRecipients, recordReplyProbe, replyPathState } from '../src/lib/growth/outreachIdentity.mjs';
import { runReplyProbe } from '../src/lib/growth/replyProbe.mjs';
import { invitationRows } from '../src/lib/dailyDigest/homeGames.mjs';

const NOW = Date.parse('2026-12-31T18:26:00Z');
const env = { RESEND_BULK_API_KEY: 're_bulk' };
function store(row = null) {
  const db = { row, from(table) {
    assert.equal(table, 'cron_health_log');
    let write = null;
    const q = { select: () => q, eq: (_, v) => { assert.equal(v, REPLY_PROBE.job); return q; }, maybeSingle: async () => ({ data: db.row && structuredClone(db.row), error: null }),
      upsert: (v) => { write = v; return q; }, update: (v) => { write = { ...db.row, ...v }; return q; },
      then: (ok) => { if (write) db.row = write; return Promise.resolve({ data: [db.row], error: null }).then(ok); } };
    return q;
  } };
  return db;
}
const mailbox = (status = 200) => { const sent = []; return { sent, fetchImpl: async (_u, init) => { sent.push(JSON.parse(init.body)); return Response.json(status === 200 ? { id: 'm' } : { message: 'no' }, { status }); } }; };
const received = (mail, over = {}) => ({ type: 'email.received', data: { from: mail.from, to: mail.to, text: mail.text, ...over } });

test('the test email goes to our own reply address and passes only when it comes back readable', async () => {
  const db = store(); const box = mailbox();
  assert.deepEqual(await runReplyProbe(db, { now: NOW, env, fetchImpl: box.fetchImpl }), { state: 'waiting', sent: true });
  const [mail] = box.sent;
  assert.deepEqual(mail.to, [REPLY_PROBE.address]); assert.match(mail.from, /@outreach\.smarter\.poker>$/);
  assert.equal(outreachTokenFromRecipients(mail.to), REPLY_PROBE.token);
  assert.equal(replyPathState(db.row.metadata, NOW + 5 * 60000), 'waiting');
  assert.equal(replyPathState(db.row.metadata, NOW + 61 * 60000), 'broken');
  assert.deepEqual(await recordReplyProbe(db, received(mail, { text: '', bodyUnavailable: true })), { probe: true, matched: false }, 'an unreadable reply is not proof');
  assert.deepEqual(await recordReplyProbe(db, received(mail, { text: 'Reply check 00000000-0000-4000-8000-000000000000' })), { probe: true, matched: false }, 'nor is an old or invented one');
  assert.deepEqual(await recordReplyProbe(db, received(mail), new Date(NOW + 9000).toISOString()), { probe: true, matched: true });
  assert.equal(replyPathState(db.row.metadata, NOW + 60000), 'working');
});

test('it runs once a day, again each hour while broken, and a stopped test is not a pass', async () => {
  const good = { cron_name: REPLY_PROBE.job, metadata: { nonce: 'x', sentAt: new Date(NOW).toISOString(), receivedAt: new Date(NOW + 5000).toISOString() } };
  const box = mailbox();
  assert.deepEqual(await runReplyProbe(store(good), { now: NOW + 5 * 3600000, env, fetchImpl: box.fetchImpl }), { state: 'working' });
  assert.equal(box.sent.length, 0);
  await runReplyProbe(store(good), { now: NOW + 24 * 3600000, env, fetchImpl: box.fetchImpl });
  assert.equal(box.sent.length, 1);
  assert.equal(replyPathState(good.metadata, NOW + 51 * 3600000), 'broken');
  const refused = store();
  assert.equal((await runReplyProbe(refused, { now: NOW, env, fetchImpl: mailbox(403).fetchImpl })).state, 'broken');
  assert.equal(refused.row.last_status, 'error');
  assert.equal((await runReplyProbe(refused, { now: NOW + 3600000, env, fetchImpl: box.fetchImpl })).sent, true);
  assert.equal((await runReplyProbe(store(), { now: NOW, env: {}, fetchImpl: box.fetchImpl })).state, null);
});

test('a real reply is untouched, and the webhook and the daily email use the answer', async () => {
  assert.equal(await recordReplyProbe(store(), received({ from: 'a@b.test', to: ['organizers+' + 'ab'.repeat(14) + '@outreach.smarter.poker'], text: 'yes' })), null);
  const hook = readFileSync(new URL('../pages/api/webhooks/resend.js', import.meta.url), 'utf8');
  assert.match(hook, /const probe = await recordReplyProbe\(createClient\(\), inbound\);\s*if \(probe\) return/);
  assert.match(readFileSync(new URL('../pages/api/cron/live-reminders.js', import.meta.url), 'utf8'), /await runReplyProbe\(supabase\)/);
  const row = (replies) => invitationRows({ organizer_invitations: { sending: { cap: 10, sent: 1, replies } } }).find((r) => r[0] === 'Organizer Replies');
  assert.equal(row('broken')[3], true); assert.equal(row('working')[1], 'Arriving'); assert.equal(row(null), undefined);
});
