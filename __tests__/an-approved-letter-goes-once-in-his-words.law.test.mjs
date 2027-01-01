// LAW: a letter leaves once, to the business and in the words the owner approved (2026-12-31).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LETTERS, LINK, decideLetters, listLetters, sendApprovedLetters, writeLetter } from '../src/lib/growth/outreachLetters.server.mjs';
import { outreachAllowance, readOutreachAllowance } from '../src/lib/growth/growthEventLifecycle.server.mjs';
import { outreachTokenFromRecipients } from '../src/lib/growth/outreachIdentity.mjs';

const NOW = Date.parse('2026-12-31T20:44:00Z');
const OWNER = '47965354-0e56-43ef-931c-ddaab82af765';
const env = { RESEND_API_KEY: 're_a', RESEND_BULK_API_KEY: 're_b' };
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (n, over = {}) => ({ id: uuid(n), tracking_token: 'ao_' + String(n).padStart(28, 'a'), organization_name: `Room ${n}`, prospect_email: `info@room${n}.test`, prospect_phone: null,
  city: 'Tampa', state: 'FL', vertical: 'poker_clubs', venue_id: n, website_url: `https://room${n}.test/`, source_url: `https://room${n}.test/contact`, outreach_status: 'queued',
  last_error: null, touch_count: 0, touch1_sent_at: null, created_at: String(n).padStart(4, '0'), metadata: { extractionMethod: 'mailto' }, ...over });
function db(rows) {
  return { rows, from(table) { const tests = []; let patch = null;
    const value = (r, k) => (k === 'metadata->letter' ? r.metadata?.letter : r[k]) ?? null;
    const q = new Proxy({}, { get(_, key) {
      if (key === 'then') return (ok, no) => Promise.resolve().then(() => {
        const hit = (table === 'growth_auto_outreach_queue' ? rows : []).filter((r) => tests.every((t) => t(r)));
        if (patch) hit.forEach((r) => Object.assign(r, structuredClone(patch)));
        return { data: hit.map((r) => structuredClone(r)), error: null, count: hit.length };
      }).then(ok, no);
      return (...a) => {
        if (key === 'update') [patch] = a;
        if (key === 'eq' || key === 'is') tests.push((r) => value(r, a[0]) === a[1]);
        if (key === 'neq') tests.push((r) => value(r, a[0]) !== a[1]);
        if (key === 'not') tests.push((r) => value(r, a[0]) !== a[2]);
        if (key === 'in') tests.push((r) => a[1].includes(value(r, a[0])));
        if (key === 'gte') tests.push((r) => value(r, a[0]) !== null && value(r, a[0]) >= a[1]);
        return q;
      };
    } });
    return q; } };
}
async function send(store, { status = 200, now = NOW, ...over } = {}) {
  const saved = process.env.CRON_SECRET; process.env.CRON_SECRET = 'fixture';
  const sent = [];
  try { const result = await sendApprovedLetters(store, { now, env, optedOut: async () => false, allowance: async () => ({ left: 10 }), mailbox: async () => ({ valid: true }),
    invite: async (_db, r) => ({ state: 'ready', link: `https://smarter.poker/api/growth/capture?outreach=${r.tracking_token}&dest=%2Fclaim#proof=x` }),
    fetchImpl: async (_u, i) => { sent.push(JSON.parse(i.body)); return Response.json(status === 200 ? { id: 'm' + sent.length } : { message: 'no' }, { status }); }, ...over });
    return Object.assign(sent, { result }); } finally { if (saved === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved; }
}
const approve = (store, ids, words = LETTERS.room) => decideLetters(store, { decision: 'approve', ids: ids.map(uuid), ...words }, OWNER, new Date(NOW));

test('what he reads is what leaves, once, with the private link in it and the reply coming back to its row', async () => {
  const store = db([row(1), row(2)]);
  assert.deepEqual(await send(store), Object.assign([], { result: { sent: 0 } }), 'a draft is not permission');
  assert.deepEqual((await approve(store, [1])).done, ['Room 1']);
  const [mail, ...more] = await send(store);
  assert.equal(more.length, 0); assert.deepEqual(mail.to, ['info@room1.test']);
  assert.equal(mail.subject, 'Is this right for Room 1?');
  assert.match(mail.text, /Room 1 is already listed, but I put it together from your website/);
  assert.match(mail.text, /Here's your listing: https:\/\/smarter\.poker\/api\/growth\/capture\?outreach=ao_/);
  assert.doesNotMatch(mail.text + mail.html + mail.subject, /\{\{|\}\}/);
  assert.match(mail.html, />See Your Listing<\/a>/);
  assert.match(mail.from, /^Dan at Smarter\.Poker/);
  assert.equal(outreachTokenFromRecipients([mail.reply_to].flat()), store.rows[0].tracking_token);
  assert.equal((await send(store)).length, 0, 'it is never sent twice');
  Object.assign(store.rows[0], { outreach_status: 'queued', touch_count: 0 });
  assert.equal((await send(store)).length, 0, 'not even when somebody presses requeue');
  assert.equal(store.rows[0].next_touch_after ?? null, null, 'and has no follow-up');
});

test('a changed word, another address, an opt-out, a dead mailbox or a closed hour stops it', async () => {
  const ready = async () => { const s = db([row(1)]); await approve(s, [1]); return s; };
  let s = await ready(); s.rows[0].metadata.letter.text += ' One more line.'; assert.equal((await send(s)).length, 0, 'words');
  s = await ready(); s.rows[0].prospect_email = 'else@room1.test'; assert.equal((await send(s)).length, 0, 'address');
  s = await ready(); assert.equal((await send(s, { optedOut: async () => true })).length, 0); assert.equal(s.rows[0].outreach_status, 'unsubscribed');
  s = await ready(); assert.equal((await send(s, { optedOut: async () => null })).length, 0); assert.equal(s.rows[0].outreach_status, 'queued', 'an unreadable opt-out list waits');
  s = await ready(); assert.equal((await send(s, { mailbox: async () => ({ valid: false }) })).length, 0);
  s = await ready(); assert.equal((await send(s, { now: Date.parse('2027-01-01T04:00:00Z') })).length, 0, 'eleven at night');
  s = await ready(); assert.equal((await send(s, { env: { RESEND_API_KEY: 're_a' } })).length, 0, 'never from a no-reply address');
  s = await ready(); assert.equal((await send(s, { invite: async () => ({ state: 'gone' }) })).length, 0, 'a listing somebody claimed'); assert.equal(s.rows[0].outreach_status, 'skipped');
  s = await ready(); assert.equal((await send(s, { invite: async () => ({ state: 'later' }) })).length, 0); assert.equal(s.rows[0].outreach_status, 'queued');
  s = await ready(); assert.equal((await send(s, { status: 500 })).length, 1); assert.equal(s.rows[0].outreach_status, 'failed'); assert.equal((await send(s)).length, 0, 'a failure is not retried by itself');
});

test('the daily limit holds, and a bounce or a complaint stops every letter and says why', async () => {
  const s = db(Array.from({ length: 30 }, (_, i) => row(i + 1))); await approve(s, s.rows.map((_, i) => i + 1));
  assert.equal((await send(s, { allowance: async () => ({ left: 4 }) })).length, 4);
  assert.deepEqual((await send(s, { allowance: async () => ({ left: 0, paused: 'bounces' }) })).result, { sent: 0, reason: 'bounces' });
  const past = (n, over = {}) => row(100 + n, { outreach_status: 'touch1_sent', touch1_sent_at: new Date(NOW - 3600000 * (n + 1)).toISOString(), updated_at: new Date(NOW - 3600000).toISOString(), ...over });
  const good = Array.from({ length: 20 }, (_, i) => past(i));
  assert.ok(outreachAllowance(good, NOW).cap >= 10);
  assert.deepEqual([outreachAllowance([...good, past(1, { last_error: 'email.complained' })], NOW)].map((a) => [a.cap, a.paused]), [[0, 'complaint']]);
  const bounced = [...good.slice(0, 12), ...Array.from({ length: 8 }, (_, i) => past(i, { outreach_status: 'bounced', last_error: 'email.bounced' }))];
  assert.deepEqual([outreachAllowance(bounced, NOW)].map((a) => [a.cap, a.paused]), [[0, 'bounces']]);
  assert.equal((await readOutreachAllowance(db(bounced), NOW)).left, 0);
  const live = await readOutreachAllowance(db(good.slice(0, 3)), NOW);
  assert.equal(live.sent, 3); assert.equal(live.left, live.cap - 3);
  assert.equal((await readOutreachAllowance({ from: () => ({ select: () => ({ gte: () => ({ limit: async () => ({ data: null, error: { message: 'down' } }) }) }) }) }, NOW)).paused, 'unreadable');
});

test('only a letter that fits can be approved, and only by the owner signed in as himself', async () => {
  assert.equal(writeLetter(row(1), { ...LETTERS.room, text: LETTERS.room.text.replace(LINK, 'soon') }), null, 'a room letter without its link');
  assert.equal(writeLetter(row(1), { ...LETTERS.room, text: LETTERS.room.text + ' {{name}}' }), null, 'a blank nobody fills');
  const league = row(5, { venue_id: null, vertical: 'bar_leagues' }); const tour = row(6, { venue_id: null, vertical: 'poker_clubs' });
  assert.match(writeLetter(league, LETTERS.league).subject, /Room 5 games/); assert.ok(writeLetter(row(7, { venue_id: null, vertical: 'home_games' }), LETTERS.host)); assert.equal(writeLetter(league, LETTERS.room), null); assert.equal(writeLetter(tour, LETTERS.room), null);
  const s = db([row(1, { touch1_sent_at: '2026-12-30' }), row(2, { last_error: 'wrong_contact_2026_12_31', outreach_status: 'skipped' }), row(3, { last_error: 'owner_approval_required', outreach_status: 'skipped' })]);
  const answer = await approve(s, [1, 2, 3]);
  assert.deepEqual([answer.done, answer.refused], [['Room 3'], ['Room 1', 'Room 2']]);
  await decideLetters(s, { decision: 'reject', ids: [uuid(3)] }, OWNER);
  assert.equal(s.rows[2].metadata.ownerApproval, undefined); assert.equal((await send(s)).length, 0, 'a no takes back a yes');
  assert.deepEqual((await listLetters(s, NOW)).letters.map((l) => l.state), ['sent', 'rejected']);
  assert.equal((await decideLetters(s, { decision: 'approve', ids: [uuid(3)], ...LETTERS.room }, null)).ok, false);
  const api = readFileSync(new URL('../pages/api/admin/growth-leads.js', import.meta.url), 'utf8');
  const start = api.indexOf("body.action === 'decide_letters'"); const block = api.slice(start, start + 900);
  assert.ok(block.indexOf('gate.userId !== OWNER_USER_ID') > 0 && block.indexOf('gate.userId !== OWNER_USER_ID') < block.indexOf('decideLetters('));
  assert.ok(block.indexOf('ensureWriteSecondFactor') > 0 && block.indexOf('ensureWriteSecondFactor') < block.indexOf('decideLetters('));
});

test('a reached daily limit no longer hides how many emails wait for him', () => {
  const life = readFileSync(new URL('../src/lib/growth/growthEventLifecycle.server.mjs', import.meta.url), 'utf8');
  const at = life.indexOf('dailyCapReached: true'); assert.match(life.slice(at, at + 300), /awaitingApprovalCount: draftsAwaitingApproval/);
});

test('there is one way to approve an email, and it is this one', () => {
  // On 2026-12-31 a second one was added the same afternoon: one click, up to fifty
  // businesses, three emails each, only the subjects shown, and the stored key could press it.
  const root = fileURLToPath(new URL('..', import.meta.url));
  const files = execFileSync('git', ['grep', '-lE', 'ownerApproval\\s*[:,]', '--', 'src', 'pages'], { cwd: root, encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(files, ['src/lib/growth/outreachLetters.server.mjs']);
});
