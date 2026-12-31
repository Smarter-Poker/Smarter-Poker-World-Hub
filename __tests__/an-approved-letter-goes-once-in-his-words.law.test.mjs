// LAW: a letter leaves once, to the person and in the words the owner approved (2026-12-31).
import test from 'node:test';
import assert from 'node:assert/strict';
import { sendApprovedLetters, LETTER } from '../src/lib/growth/approvedLetters.mjs';
import { emailFingerprint, outreachTokenFromRecipients } from '../src/lib/growth/outreachIdentity.mjs';

const env = { RESEND_API_KEY: 're_a', RESEND_BULK_API_KEY: 're_b' };
const letter = { subject: 'Working together', text: 'Hi,\n\nI run a site <b>.\n\nDan\nFounder' };
const row = (over = {}, approval = {}) => ({ id: 'l1', tracking_token: 'ao_' + 'a'.repeat(28), prospect_email: 'owner@site.test', outreach_status: 'queued', created_at: '1',
  metadata: { letter, ownerApproval: { recipient: 'owner@site.test', touches: [LETTER], fingerprints: [emailFingerprint(letter)], at: '2026-12-31', words: 'Yes send that email', ...approval } }, ...over });
function db(rows) {
  return { from() { const t = []; let patch = null;
    const q = { select: () => q, order: () => q, limit: () => q, not: () => { t.push((r) => r.metadata.letter); return q; }, eq: (k, v) => { t.push((r) => r[k] === v); return q; }, update: (p) => { patch = p; return q; },
      then: (ok) => { const hit = rows.filter((r) => t.every((f) => f(r))); const out = hit.map((r) => ({ ...r })); if (patch) hit.forEach((r) => Object.assign(r, patch)); return Promise.resolve({ data: out, error: null }).then(ok); } };
    return q; } };
}
async function run(rows, { status = 200, optedOut = async () => false, mail = env } = {}) {
  const saved = process.env.CRON_SECRET; process.env.CRON_SECRET = 'fixture';
  const sent = []; const store = db(rows);
  const opt = { env: mail, optedOut, fetchImpl: async (_u, i) => { sent.push(JSON.parse(i.body)); return Response.json(status === 200 ? { id: 'm1' } : { message: 'no' }, { status }); } };
  try { await sendApprovedLetters(store, opt); await sendApprovedLetters(store, opt); } finally { if (saved === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved; }
  return sent;
}

test('an approved letter goes once, word for word, and its reply comes back to its own row', async () => {
  const rows = [row()]; const sent = await run(rows);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].to, ['owner@site.test']); assert.equal(sent[0].subject, letter.subject);
  assert.ok(sent[0].text.startsWith(letter.text)); assert.match(sent[0].html, /site &lt;b&gt;\./);
  assert.match(sent[0].from, /^Dan at Smarter\.Poker/); assert.equal(outreachTokenFromRecipients([sent[0].reply_to].flat()), rows[0].tracking_token);
  assert.equal(rows[0].outreach_status, 'touch1_sent'); assert.equal(rows[0].next_touch_after, null);
});

test('a changed word, another address, no approval or an opt-out stops it', async () => {
  const changed = row(); changed.metadata = { ...changed.metadata, letter: { ...letter, text: letter.text + ' more' } };
  for (const r of [changed, row({ prospect_email: 'else@site.test' }), row({}, { touches: [1] }), row({}, { words: '' })]) assert.equal((await run([r])).length, 0);
  assert.equal((await run([row()], { optedOut: async () => true })).length, 0);
  assert.equal((await run([row()], { optedOut: async () => null })).length, 0, 'an unreadable opt-out list waits');
  assert.equal((await run([row()], { mail: { RESEND_API_KEY: 're_a' } })).length, 0, 'never from a no-reply address');
});

test('a letter that failed is reported, never sent again by itself', async () => {
  const rows = [row()]; assert.equal((await run(rows, { status: 500 })).length, 1);
  assert.equal(rows[0].outreach_status, 'failed'); assert.match(rows[0].last_error, /letter_not_sent/);
});
