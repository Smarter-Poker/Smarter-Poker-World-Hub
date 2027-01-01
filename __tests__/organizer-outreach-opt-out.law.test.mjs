// LAW: one business, one history, one opt-out (2026-12-30).
//
// Hon-Dah Casino pressed Unsubscribe within a minute of an email. A routine decided
// that must have been a mail scanner, deleted the opt-out and scheduled the next
// email. These rules hold for every organizer email the platform sends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

import { createRouteContext, loadModule } from './helpers/api-route-vm.mjs';

const identity = await import('../src/lib/growth/outreachIdentity.mjs');
const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
const alerts = [];
const inbound = (await loadModule('pages/api/webhooks/resend.js', {
  supabaseServerClient: { createClient: () => null }, svixSignature: { verifySvixSignature: () => true }, webhookReplay: { claimWebhookEventId: async () => ({}) },
  campaignTelemetry: { applyCampaignTelemetryEvent() {}, parseCampaignTelemetrySummary() {}, parseCampaignSectionClicks() {} },
  utmAttribution: { classifyClickedEmailSection() {} }, growthEventLifecycle: {}, 'growthEventLifecycle.server': { ...lifecycle, notifyOwnerOnInboundGrowthReply: (sb, lead, entry, options) => {
    alerts.push([sb, lead, entry, options]);
    return lifecycle.notifyOwnerOnInboundGrowthReply(sb, lead, entry, { ...options, notifyFn: async () => ({ ok: true }), fetchImpl: async () => Response.json({ id: 'm' }) });
  } },
  outreachIdentity: identity, resendAccount: await import('../src/lib/email/resendAccount.mjs'),
  pokerLeadEngine: { isSyntheticDeliverabilityProbeEmail: () => false },
}, createRouteContext())).namespace;
const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-31T17:00:00Z');

function world({ venues = [], contacts = {}, queue = [], suppressions = [], canary = { ok: true }, issue = null } = {}) {
  const tables = { growth_auto_outreach_queue: queue, poker_venues: venues, growth_suppressions: suppressions, newsletter_subscribers: [], growth_captured_leads: [] };
  const issued = [];
  const path = (row, key) => key === 'metadata->claim' ? row.metadata?.claim ?? null : row[key] ?? null;
  const db = {
    tables, issued,
    async rpc(name, args) {
      if (name === 'organizer_invite_canary') return canary instanceof Error ? { error: canary } : { data: canary };
      if (name === 'organizer_contacts') return { data: { blocked: null, website: 'https://x.test', contacts: contacts[args.p_id] || [], checkedAt: null } };
      if (name === 'organizer_contact_blocks') return { data: args.p_rows.rows.filter((r) => suppressions.some((s) => s.normalized_value === r.email)).map((r) => r.id) };
      if (name === 'organizer_invite_staff' && args.p_input.action === 'list') return { data: { rows: [{ id: args.p_input.q, name: 'x', blocked: null, invitation: null }], hasMore: false } };
      if (name === 'organizer_invite_staff') { issued.push(args); return issue ? { error: issue } : { data: { id: args.p_input.requestId, expiresAt: new Date(Date.now() + 7 * 864e5).toISOString() } }; }
      return { error: { message: 'unexpected ' + name } };
    },
    from(table) {
      const tests = []; let patch = null; let added = null; let single = false; let max = Infinity;
      const q = new Proxy({}, { get(_, key) {
        if (key === 'then') return (resolve, reject) => Promise.resolve().then(() => {
          const rows = tables[table] || [];
          if (added) {
            const list = [added].flat().filter((r) => !rows.some((o) => (r.dedupe_key && o.dedupe_key === r.dedupe_key) || (r.normalized_value && o.normalized_value === r.normalized_value)));
            list.forEach((r, i) => rows.push({ id: r.id || '00000000-0000-4000-8000-' + String(rows.length + i).padStart(12, '0'), created_at: new Date(NOW).toISOString(), ...r }));
            return { data: single ? list[0] && { id: rows.at(-1).id } || null : list, error: null };
          }
          const hit = rows.filter((r) => tests.every((t) => t(r))).slice(0, max);
          if (patch) hit.forEach((r) => Object.assign(r, patch));
          return { data: single ? hit[0] || null : hit.map((r) => ({ ...r })), error: null, count: hit.length };
        }).then(resolve, reject);
        return (...a) => {
          if (key === 'update') [patch] = a; if (key === 'upsert' || key === 'insert') [added] = a;
          if (key === 'eq') tests.push((r) => path(r, a[0]) === a[1]); if (key === 'in') tests.push((r) => a[1].includes(path(r, a[0])));
          if (key === 'ilike') tests.push((r) => String(path(r, a[0])).toLowerCase() === String(a[1]).replace(/\\/g, '').toLowerCase());
          if (key === 'is') tests.push((r) => path(r, a[0]) === a[1]); if (key === 'not' && a[1] === 'is') tests.push((r) => path(r, a[0]) !== a[2]);
          if (key === 'gte') tests.push((r) => path(r, a[0]) >= a[1]); if (key === 'lte') tests.push((r) => path(r, a[0]) <= a[1]);
          if (key === 'maybeSingle') single = true; if (key === 'limit') [max] = a;
          return q;
        };
      } });
      return q;
    },
  };
  return db;
}
async function withEnv(values, run) {
  const saved = Object.fromEntries(Object.keys(values).map((k) => [k, process.env[k]]));
  Object.assign(process.env, values);
  try { return await run(); } finally { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}
const send = (db, sent = [], referenceDate = new Date(NOW)) => withEnv({ RESEND_BULK_API_KEY: 're_bulk', CRON_SECRET: 'fixture', GROWTH_CAPTURE_SECRET: 'fixture-secret-1234567' }, async () => ({ sent,
  result: await lifecycle.runAutonomousLeadOutreachAndFollowups(db, { approval: () => true, referenceDate, verifyMxImpl: async () => ({ valid: true }),
    fetchImpl: async (_u, init) => { sent.push(JSON.parse(init.body)); return Response.json({ id: 'm' + sent.length }); } }) }));

const cold = (over = {}) => ({ id: 'cold', dedupe_key: 'email:poker@room1.test', prospect_email: 'poker@room1.test', organization_name: 'Room 1', prospect_name: 'Room 1',
  website_url: 'https://room1.test/', venue_id: 1, vertical: 'poker_clubs', outreach_status: 'queued', touch_count: 0, metadata: { extractionMethod: 'mailto' }, tracking_token: 'ao_' + '1'.repeat(28), ...over });

test('organizer mail leaves from its own domain, and each email has its own reply address', async () => {
  const db = world({ queue: [cold()] });
  const { sent } = await send(db);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].from, 'Dan at Smarter.Poker <dan@outreach.smarter.poker>');
  assert.equal(identity.outreachTokenFromRecipients([sent[0].reply_to]), 'ao_' + '1'.repeat(28));
  assert.match(sent[0].headers['List-Unsubscribe'], /unsubscribe\?t=/);
  assert.deepEqual(identity.outreachSender('ao_x', {}), { replyTo: 'organizers@smarter.poker' }, 'without that mail account nothing changes');
});

test('a venue is introduced once, whatever address was found for it', async () => {
  const second = cold({ id: 'second', dedupe_key: 'email:info@room1.test', prospect_email: 'info@room1.test', tracking_token: 'ao_' + '2'.repeat(28) });
  const db = world({ queue: [cold({ touch_count: 1, outreach_status: 'touch2_sent' }), second] });
  assert.equal((await send(db)).sent.length, 0);
  assert.equal(second.outreach_status, 'skipped');
});

test('an opt-out is permanent: no code deletes one, and an opted-out business is never written to', async () => {
  const db = world({ queue: [cold()], suppressions: [{ suppression_type: 'email', normalized_value: 'poker@room1.test' }] });
  assert.equal((await send(db)).sent.length, 0);
  const files = readdirSync(new URL('../', import.meta.url), { recursive: true }).filter((f) => /^(src|pages)\/.*\.(js|jsx|mjs)$/.test(f));
  assert.ok(files.length > 500);
  const guilty = files.filter((f) => /from\(['"]growth_suppressions['"]\)[\s\S]{0,80}?\.delete\(/.test(read(f)));
  // Staff in the admin screen, and a person who texts START, may lift one. A guess may not.
  assert.deepEqual(guilty.filter((f) => !['pages/api/admin/growth-leads.js', 'pages/api/webhooks/growth-sms-inbound.js', 'pages/api/webhooks/twilio-inbound.js'].includes(f)), []);
  for (const f of ['growth-sms-inbound', 'twilio-inbound']) assert.match(read(`pages/api/webhooks/${f}.js`), /START/);
  assert.doesNotMatch(read('src/lib/growth/growthEventLifecycle.server.mjs'), /healScanner|false_unsub/);
});

test('a reply is read in full, and "remove me" from a colleague stops the address we wrote to', async () => {
  const token = 'ao_' + 'ab'.repeat(14);
  const make = () => world({ queue: [{ id: 'q1', tracking_token: token, prospect_email: 'info@room1.test', organization_name: 'Room 1', outreach_status: 'touch1_sent', touch_count: 1 }] });
  const event = { type: 'email.received', data: { email_id: '11111111-1111-4111-8111-111111111111', from: 'Pat <pat@room1.test>', to: [`organizers+${token.slice(3)}@outreach.smarter.poker`], subject: 'Re: your listing' } };
  const body = (text) => ({ env: { RESEND_BULK_API_KEY: 'k' }, fetchImpl: async (url) => { assert.match(url, /\/emails\/receiving\/1{8}/); return Response.json({ text }); } });
  const db = make();
  await inbound.handleInboundGrowthEmailReply(db, await inbound.withInboundBody(event, body('Please remove me.')), new Date(NOW).toISOString());
  assert.deepEqual(db.tables.growth_suppressions.map((s) => s.normalized_value).sort(), ['info@room1.test', 'pat@room1.test']);
  assert.equal(db.tables.growth_auto_outreach_queue[0].outreach_status, 'unsubscribed');
  // Our own quoted footer says Unsubscribe. That is not a request.
  const keen = make();
  const quoted = 'Yes, who do I call?\n\nOn Thu, Dan wrote:\n> Hi team\n> Unsubscribe: https://smarter.poker';
  const outcome = await inbound.handleInboundGrowthEmailReply(keen, await inbound.withInboundBody(event, body(quoted)), new Date(NOW).toISOString());
  assert.notEqual(outcome.intent, 'unsubscribe');
  assert.equal(outcome.ownerAlerted, true); assert.equal(alerts.at(-1)[3].queueRows[0].id, 'q1', 'a venue without a lead record still reaches a person');
  assert.equal(keen.tables.growth_auto_outreach_queue[0].outreach_status, 'replied');
  assert.equal(keen.tables.growth_suppressions.length, 0);
  const blind = await inbound.withInboundBody(event, { env: {}, fetchImpl: async () => { throw new Error('down'); } });
  assert.equal(blind.data.bodyUnavailable, true);
});
