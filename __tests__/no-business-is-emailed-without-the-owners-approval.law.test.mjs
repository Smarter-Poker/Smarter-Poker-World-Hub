// LAW: no business is emailed until the owner has approved that recipient and that wording (2026-12-31).
//
// Owner: "Before you ever send a message you should of asked me for approval".
// Being queued used to be enough: a scraper found an address, queued it, and the
// next hourly run wrote to it in his name. Twenty left on December 30 that way,
// among them a girls' shelter, a film agency and a pipe factory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const identity = await import('../src/lib/growth/outreachIdentity.mjs');
const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
const scraper = await import('../src/lib/growth/autonomousLeadScraper.server.mjs');
const { invitationRows } = await import('../src/lib/dailyDigest/homeGames.mjs');
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-31T20:44:00Z');
const at = (hours) => new Date(NOW - hours * 3600000).toISOString();

function database(tables) {
  return { from(table) {
    const tests = []; let patch = null; let max = Infinity;
    const value = (r, k) => k === 'metadata->claim' ? r.metadata?.claim ?? null : k === 'metadata->ownerApproval' ? r.metadata?.ownerApproval ?? null : r[k] ?? null;
    const q = new Proxy({}, { get(_, key) {
      if (key === 'then') return (ok, no) => Promise.resolve().then(() => {
        const hit = (tables[table] || []).filter((r) => tests.every((t) => t(r))).slice(0, max);
        if (patch) hit.forEach((r) => Object.assign(r, patch));
        return { data: hit.map((r) => ({ ...r })), error: null, count: hit.length };
      }).then(ok, no);
      return (...a) => {
        if (key === 'update') [patch] = a;
        if (key === 'eq' || key === 'is') tests.push((r) => value(r, a[0]) === a[1]);
        if (key === 'not') tests.push((r) => value(r, a[0]) !== a[2]);
        if (key === 'gte') tests.push((r) => value(r, a[0]) >= a[1]);
        if (key === 'lte') tests.push((r) => value(r, a[0]) !== null && value(r, a[0]) <= a[1]);
        if (key === 'limit') [max] = a;
        return q;
      };
    } });
    return q;
  }, rpc: async () => ({ data: null, error: { message: 'none' } }) };
}
const row = (n, over = {}) => ({ id: 'r' + n, dedupe_key: `email:info@room${n}.test`, prospect_email: `info@room${n}.test`, organization_name: 'Room ' + n,
  prospect_name: 'Room ' + n, website_url: `https://room${n}.test/`, vertical: 'poker_clubs', source_type: 'poker_venue_website', state: 'IL', subject_variant: 'a',
  tracking_token: 'ao_' + String(n).padStart(28, '0'), metadata: { extractionMethod: 'mailto' }, outreach_status: 'queued', touch_count: 0,
  touch1_sent_at: null, mx_verified_at: at(1), created_at: at(20), recipient_domain: `room${n}.test`, ...over });

async function run(queue, extra = {}) {
  const sent = [];
  const env = { RESEND_API_KEY: 're_test', RESEND_BULK_API_KEY: 're_bulk', CRON_SECRET: 'fixture' };
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.assign(process.env, env);
  try {
    const result = await lifecycle.runAutonomousLeadOutreachAndFollowups(database({ growth_auto_outreach_queue: queue, growth_captured_leads: [] }), {
      referenceDate: new Date(NOW), maxTouch1: 30, verifyMxImpl: async () => ({ valid: true }),
      fetchImpl: async (_u, init) => { const b = JSON.parse(init.body); sent.push({ to: [b.to].flat()[0], subject: b.subject, text: b.text }); return Response.json({ id: 'm' + sent.length }); }, ...extra });
    return { sent, result };
  } finally { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}
const approve = (r, fingerprints, over = {}) => ({ ...r, metadata: { ...r.metadata, ownerApproval: {
  recipient: r.prospect_email, touches: [1], fingerprints, at: at(1), words: 'approved', ...over } } });

test('a queued address is a draft: nothing is sent, at any step, without an approval', async () => {
  const queue = [...Array.from({ length: 25 }, (_, i) => row(i)),
    row(50, { outreach_status: 'touch1_sent', touch_count: 1, touch1_sent_at: at(200), next_touch_after: at(2) }),
    row(51, { outreach_status: 'touch2_sent', touch_count: 2, touch1_sent_at: at(400), next_touch_after: at(2) }),
    row(52, { outreach_status: 'clicked', touch_count: 1, touch1_sent_at: at(100), human_click_count: 2, first_clicked_at: at(60) }),
    row(53, { outreach_status: 'touch1_sent', touch_count: 1, touch1_sent_at: at(100), demo_launched_at: at(2) })];
  const { sent, result } = await run(queue);
  assert.deepEqual(sent, []);
  assert.ok(result.awaitingApprovalCount >= 25);
});

test('an approval covers one address, one step and the exact words he read', async () => {
  const shown = (await run([row(1)], { approval: () => true })).sent[0];
  assert.ok(shown?.text);
  const print = identity.emailFingerprint(shown);
  assert.deepEqual((await run([approve(row(1), [print])])).sent.map((m) => m.to), ['info@room1.test']);
  assert.equal((await run([approve(row(1), [print], { recipient: 'other@room1.test' })])).sent.length, 0, 'another address');
  assert.equal((await run([approve(row(1), [print], { touches: [2] })])).sent.length, 0, 'another step');
  assert.equal((await run([approve(row(1), [print], { words: '' })])).sent.length, 0, 'his words are kept with it');
  const changed = approve(row(1), [identity.emailFingerprint({ ...shown, text: shown.text + ' One more line.' })]);
  assert.equal((await run([changed])).sent.length, 0, 'one changed line');
  assert.equal(changed.outreach_status, 'queued', 'it waits, it is not lost');
});

test('an approved email is not hidden behind older drafts', async () => {
  const print = identity.emailFingerprint((await run([row(99)], { approval: () => true })).sent[0]);
  const { sent } = await run([...Array.from({ length: 45 }, (_, i) => row(i, { created_at: at(90) })), approve(row(99), [print])]);
  assert.deepEqual(sent.map((m) => m.to), ['info@room99.test']);
});

test('the live job uses the real approval, and no automatic answer leaves by email or text', () => {
  const life = read('src/lib/growth/growthEventLifecycle.server.mjs');
  assert.match(life, /approval = ownerApproved,/);
  for (const p of ['pages/api/cron/live-reminders.js', 'pages/api/admin/growth-leads.js', 'pages/api/growth/capture.js']) {
    assert.doesNotMatch(read(p), /approval:/, p);
  }
  assert.equal(identity.AUTO_REPLIES_APPROVED, false);
  assert.match(read('pages/api/webhooks/resend.js'), /if \(\s*AUTO_REPLIES_APPROVED === true &&\s*\(CONCIERGE_AUTO_REPLY_INTENTS/);
  assert.match(
    read('pages/api/webhooks/growth-sms-inbound.js'),
    /if \(closer\.smsReplyDraft && AUTO_REPLIES_APPROVED === true\) \{\s*return sendTwiml\(res, closer\.smsReplyDraft\);\s*\}\s*return sendTwiml\(res, ''\);/
  );
  assert.match(read('pages/api/webhooks/twilio-inbound.js'), /b2bCloserSmsReply && AUTO_REPLIES_APPROVED === true/);
});

test('a 3+-screen behavioral demo visit never emails a business until the owner approved that exact behavioral follow-up', async () => {
  const hot = row(77, {
    outreach_status: 'clicked',
    demo_surfaces_explored: ['/commander/tables', '/commander/cashier', '/commander/tournaments'],
    demo_followup_sent_at: null,
  });
  const db = database({
    growth_auto_outreach_queue: [hot],
    growth_captured_leads: [],
    growth_suppressions: [],
    newsletter_subscribers: [],
    notification_preferences: [],
  });
  const env = { RESEND_API_KEY: 're_test', RESEND_BULK_API_KEY: 're_bulk', CRON_SECRET: 'fixture' };
  const held = await lifecycle.maybeDispatchBehavioralDemoFollowup(db, hot, {
    nowIso: at(0),
    env,
    fetchImpl: async () => {
      throw new Error('behavioral follow-up must never send without owner approval');
    },
  });
  assert.equal(held.dispatched, false);
  assert.equal(held.queuedForApproval, true);
  assert.equal(held.reason, 'owner_approval_required');
  assert.equal(hot.demo_followup_sent_at, null);
  assert.equal(hot.last_error, 'owner_approval_required');

  const draft = lifecycle.buildBehavioralDemoFollowupEmail(hot, {
    exploredSurfaces: hot.demo_surfaces_explored,
  });
  const approvedHot = approve(hot, [identity.emailFingerprint(draft)], {
    touches: ['behavioral_demo_followup'],
  });
  const dbApproved = database({
    growth_auto_outreach_queue: [approvedHot],
    growth_captured_leads: [],
    growth_suppressions: [],
    newsletter_subscribers: [],
    notification_preferences: [],
  });
  const sentPayloads = [];
  const sent = await lifecycle.maybeDispatchBehavioralDemoFollowup(dbApproved, approvedHot, {
    nowIso: at(0),
    env,
    fetchImpl: async (_u, init) => {
      sentPayloads.push(JSON.parse(init.body));
      return Response.json({ id: 'm_behav_approved' });
    },
  });
  assert.equal(sent.dispatched, true);
  assert.equal(sentPayloads.length, 1);
  assert.match(sentPayloads[0].reply_to, /^organizers\+0+77@outreach\.smarter\.poker$/);
});

test('no follow-up made for people who signed up can reach a business the scraper found', () => {
  const life = read('src/lib/growth/growthEventLifecycle.server.mjs');
  for (const name of ['sendHostRecapMessage', 'sendStep1NurtureDripMessage', 'sendStep1AbandonedRecoveryNudge', 'sendPreAnniversaryCloneDripMessage', 'sendDormantHostReactivationMessage']) {
    const start = life.indexOf(`async function ${name}(`);
    assert.match(life.slice(start, start + 420), /isScrapedColdLead\(/, name);
  }
});

test('a tournament series is not a business, and a front desk mailbox is not a poker room', () => {
  const source = read('src/lib/growth/autonomousLeadScraper.server.mjs');
  assert.equal(source.split(".neq('venue_type', 'series')").length - 1, 4, 'every venue read');
  assert.match(source, /if \(hostVenue\?\.name\) orgName =/);
  for (const email of ['safeguarding@downs.test', 'onlinecustomerservice@sun.test', 'reservations@resort.test', 'email@e.casino.test'])
    assert.equal(scraper.isEligibleScrapedOutreachEmail(email, { sourceMethod: 'mailto' }), false, email);
  for (const email of ['poker.reservations@resort.test', 'info@room.test', 'poker@room.test'])
    assert.equal(scraper.isEligibleScrapedOutreachEmail(email, { sourceMethod: 'mailto' }), true, email);
});

test('the daily email says organizer email is waiting for him', () => {
  const day = { organizer_invitations: { sending: { cap: 10, sent: 0, waiting: 12 } } };
  assert.deepEqual(invitationRows(day).at(-1).slice(0, 2), ['Organizer Email', 'Waiting For You']);
});
