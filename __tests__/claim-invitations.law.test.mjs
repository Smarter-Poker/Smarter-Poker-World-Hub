// LAW: a venue is invited to claim its listing once, by a link that works (2026-12-30).
//
// Invitations use the organizer outreach queue and sender, so an opt-out, the daily
// limit and the contact history cover them. They stop on a day the claim check fails.
import { STARTER_CONTACTS, STARTER_SOURCES } from '../src/lib/home-games/starterSources.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';


const { outreachTokenFromRecipients } = await import('../src/lib/growth/outreachIdentity.mjs');
const claims = await import('../src/lib/growth/claimInvitations.server.mjs');
const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
const NOW = Date.parse('2026-12-31T17:00:00Z');

function world({ venues = [], imports = [], requests = [], contacts = {}, queue = [], suppressions = [], canary = { ok: true }, issue = null } = {}) {
  const tables = { growth_auto_outreach_queue: queue, poker_venues: venues, pnm_game_imports: imports, pnm_game_requests: requests, growth_suppressions: suppressions, newsletter_subscribers: [], growth_captured_leads: [] };
  const issued = [];
  const path = (row, key) => key === 'metadata->claim' ? row.metadata?.claim ?? null : key.includes('.') ? key.split('.').reduce((o, k) => o?.[k], row) ?? null : row[key] ?? null;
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
      const tests = []; let patch = null; let added = null; let single = false; let max = Infinity; let start = 0;
      const q = new Proxy({}, { get(_, key) {
        if (key === 'then') return (resolve, reject) => Promise.resolve().then(() => {
          const rows = tables[table] || [];
          if (added) {
            const list = [added].flat().filter((r) => !rows.some((o) => (r.dedupe_key && o.dedupe_key === r.dedupe_key) || (r.normalized_value && o.normalized_value === r.normalized_value)));
            list.forEach((r, i) => rows.push({ id: r.id || '00000000-0000-4000-8000-' + String(rows.length + i).padStart(12, '0'), created_at: new Date(NOW).toISOString(), ...r }));
            return { data: single ? list[0] && { id: rows.at(-1).id } || null : list, error: null };
          }
          const hit = rows.filter((r) => tests.every((t) => t(r))).slice(start, start + max);
          if (patch) hit.forEach((r) => Object.assign(r, patch));
          return { data: single ? hit[0] || null : hit.map((r) => ({ ...r })), error: null, count: hit.length };
        }).then(resolve, reject);
        return (...a) => {
          if (key === 'update') [patch] = a; if (key === 'upsert' || key === 'insert') [added] = a;
          if (key === 'eq') tests.push((r) => path(r, a[0]) === a[1]); if (key === 'in') tests.push((r) => a[1].includes(path(r, a[0])));
          if (key === 'ilike') tests.push((r) => String(path(r, a[0])).toLowerCase() === String(a[1]).replace(/\\/g, '').toLowerCase()
            || (/^%.+%$/.test(a[1]) && String(path(r, a[0])).includes(a[1].slice(1, -1))));
          if (key === 'is') tests.push((r) => path(r, a[0]) === a[1]); if (key === 'not' && a[1] === 'is') tests.push((r) => path(r, a[0]) !== a[2]);
          if (key === 'gt') tests.push((r) => path(r, a[0]) > a[1]); if (key === 'gte') tests.push((r) => path(r, a[0]) >= a[1]); if (key === 'lte') tests.push((r) => path(r, a[0]) <= a[1]);
          if (key === 'maybeSingle') single = true; if (key === 'limit') [max] = a; if (key === 'range') { [start] = a; max = a[1] - a[0] + 1; }
          return q;
        };
      } });
      return q;
    },
  };
  return db;
}
const venue = (id, over = {}) => ({ id, name: 'Room ' + id, city: 'Joliet', state: 'IL', venue_type: 'poker_club', website: `https://room${id}.test/`, slug: 'room-' + id,
  is_active: true, canonical_venue_id: null, retired_at: null, claimed_by: null, home_group_id: null, ...over });
const published = (id) => [{ type: 'email', value: `info@room${id}.test`, sourceUrl: `https://room${id}.test/contact` }];
async function withEnv(values, run) {
  const saved = Object.fromEntries(Object.keys(values).map((k) => [k, process.env[k]]));
  Object.assign(process.env, values);
  try { return await run(); } finally { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}
const send = (db, sent = [], referenceDate = new Date(NOW)) => withEnv({ RESEND_BULK_API_KEY: 're_bulk', CRON_SECRET: 'fixture', GROWTH_CAPTURE_SECRET: 'fixture-secret-1234567' }, async () => ({ sent,
  result: await lifecycle.runAutonomousLeadOutreachAndFollowups(db, { approval: () => true, referenceDate, verifyMxImpl: async () => ({ valid: true }),
    fetchImpl: async (_u, init) => { sent.push(JSON.parse(init.body)); return Response.json({ id: 'm' + sent.length }); } }) }));

test('only nearby venues with an address on their own website are invited, three a day, once ever', async () => {
  const venues = [venue(1), venue(2), venue(3), venue(4), venue(5), venue(6, { city: 'Austin', state: 'TX' }), venue(7, { city: 'Unknown' }), venue(8, { city: null }), venue(9, { state: null })];
  const contacts = Object.fromEntries([1, 2, 3, 5, 6, 7, 8, 9].map((id) => [id, published(id)]));
  const db = world({ venues, contacts });
  assert.deepEqual(await claims.queueClaimInvitations(db, { now: NOW }), { queued: 3 });
  assert.deepEqual(db.tables.growth_auto_outreach_queue.map((r) => r.venue_id), [1, 2, 3]);
  assert.equal((await claims.queueClaimInvitations(db, { now: NOW })).reason, 'daily_limit');
  assert.deepEqual(await claims.queueClaimInvitations(db, { now: NOW + 864e5 }), { queued: 1 }, 'venue 4 publishes no address');
  assert.equal((await claims.queueClaimInvitations(db, { now: NOW + 2 * 864e5 })).queued, 0);
});

test('the nearest venues are invited first, Illinois and then its neighbors, still three a day', async () => {
  const far = [['Franklin', 'KY'], ['Detroit', 'MI'], ['St. Louis', 'MO'], ['Altoona', 'IA'], ['Milwaukee', 'WI'], ['Evansville', 'IN'], ['Hammond', 'IN'], ['Rockford', 'IL'], ['Joliet', 'IL']];
  const venues = far.map(([city, state], i) => venue(i + 1, { city, state }));
  const db = world({ venues, contacts: Object.fromEntries(venues.map((v) => [v.id, published(v.id)])) });
  const cities = [];
  for (let day = 0; day < 3; day++) {
    assert.equal((await claims.queueClaimInvitations(db, { now: NOW + day * 864e5 })).queued, 3);
    db.tables.growth_auto_outreach_queue.slice(cities.length).forEach((row) => { cities.push(row.city); row.created_at = new Date(NOW + day * 864e5).toISOString(); });
    assert.equal((await claims.queueClaimInvitations(db, { now: NOW + day * 864e5 })).reason, 'daily_limit');
  }
  assert.deepEqual(cities, far.map(([city]) => city).reverse());
});

test('nothing is queued on a day the claim path fails', async () => {
  for (const canary of [{ ok: false, step: 'accept', error: 'x' }, Object.assign(new Error('gone'), { code: 'PGRST202' })]) {
    const db = world({ venues: [venue(1)], contacts: { 1: published(1) }, canary });
    const outcome = await claims.queueClaimInvitations(db, { now: NOW });
    assert.equal(outcome.queued, 0); assert.equal(outcome.reason, 'claim_path_failed');
    assert.equal(db.tables.growth_auto_outreach_queue.length, 0);
  }
});

test('an invitation leaves from the outreach domain with a private link, one opt-out and its own reply address', async () => {
  const db = world({ venues: [venue(1)], contacts: { 1: published(1) } });
  const { sent } = await send(db);
  assert.equal(sent.length, 1);
  const [mail] = sent; const [row] = db.tables.growth_auto_outreach_queue;
  assert.equal(mail.from, 'Dan at Smarter.Poker <dan@outreach.smarter.poker>');
  assert.equal(outreachTokenFromRecipients(mail.reply_to), row.tracking_token);
  assert.match(mail.headers['List-Unsubscribe'], /unsubscribe\?t=/);
  assert.match(mail.subject, /Room 1/);
  const link = new URL(mail.text.match(/https:\/\/smarter\.poker\/api\/growth\/capture\S+/)[0]);
  assert.equal(link.searchParams.get('dest'), '/hub/poker-near-me/claim-venue?organizer=' + row.id);
  assert.match(link.hash, /^#proof=[0-9a-f]{64}$/);
  assert.ok(!link.search.includes(link.hash.slice(7)), 'the proof never reaches a server log');
  assert.equal(row.outreach_status, 'touch1_sent');
  // The reminder carries the same link, and it is the last one.
  const again = await send(db, [], new Date(NOW + 4 * 864e5 + 6e4));
  assert.equal(again.sent.length, 1); assert.ok(again.sent[0].text.includes(link.hash)); assert.match(again.sent[0].subject, /^Reminder/);
  assert.equal((await send(db, [], new Date(NOW + 9 * 864e5))).sent.length, 0);
  assert.equal(new Set(db.issued.map((i) => i.p_input.requestId + i.p_input.hash)).size, 1);
});

test('an invitation leaves before the cold email that was queued ahead of it', async () => {
  const cold = Array.from({ length: 45 }, (_, i) => ({ id: 'cold' + i, dedupe_key: `email:info@cold${i}.test`, prospect_email: `info@cold${i}.test`,
    organization_name: 'Cold ' + i, prospect_name: 'Cold ' + i, website_url: `https://cold${i}.test/`, recipient_domain: `cold${i}.test`, vertical: 'poker_clubs',
    source_type: 'poker_venue_website', tracking_token: 'ao_' + String(i).padStart(28, '0'), metadata: { extractionMethod: 'mailto' },
    outreach_status: 'queued', touch_count: 0, touch1_sent_at: null, created_at: new Date(NOW - 864e5 + i).toISOString() }));
  const { sent } = await send(world({ venues: [venue(1)], contacts: { 1: published(1) }, queue: cold }));
  assert.equal([sent[0].to].flat()[0], 'info@room1.test');
  assert.equal(sent.length, 10, 'and the day keeps its limit');
});

test('a claimed or changed listing is never reminded, and an unreadable answer waits', async () => {
  for (const [error, status] of [[{ code: 'PT409' }, 'skipped'], [{ code: '08006' }, 'queued']]) {
    const db = world({ venues: [venue(1)], contacts: { 1: published(1) }, issue: error });
    assert.equal((await send(db)).sent.length, 0);
    assert.equal(db.tables.growth_auto_outreach_queue[0].outreach_status, status);
  }
});

test('a venue is introduced once: no cold email after an invitation, and no invitation after a cold email', async () => {
  const cold = { id: 'cold', dedupe_key: 'email:poker@room1.test', prospect_email: 'poker@room1.test', organization_name: 'Room 1', prospect_name: 'Room 1', website_url: 'https://room1.test/',
    venue_id: null, vertical: 'poker_clubs', outreach_status: 'queued', touch_count: 0, metadata: { extractionMethod: 'mailto' }, tracking_token: 'ao_' + '1'.repeat(28), created_at: new Date(NOW + 864e5).toISOString() };
  const db = world({ venues: [venue(1)], contacts: { 1: published(1) } });
  await send(db);
  db.tables.growth_auto_outreach_queue.push(cold);
  assert.equal((await send(db, [], new Date(NOW + 2 * 864e5))).sent.length, 0);
  assert.equal(cold.outreach_status, 'skipped');
  const contacted = world({ venues: [venue(1)], contacts: { 1: published(1) }, queue: [{ ...cold, venue_id: 1, touch_count: 1, outreach_status: 'touch2_sent' }] });
  assert.equal((await claims.queueClaimInvitations(contacted, { now: NOW })).queued, 0);
});

// Public games and leagues (2026-12-31). The same queue, daily limit, opt-out and
// check, one organization once, and never a private host.
const game = (id, host, over = {}) => ({ id: '10000000-0000-4000-8000-' + String(id).padStart(12, '0'), name: 'Tuesday Hold\'em At Pub ' + id, city: 'Joliet', state: 'IL',
  status: 'published', frequency: 'weekly', group_id: null, expires_at: new Date(NOW + 25 * 864e5).toISOString(),
  pnm_game_sources: { url: `https://www.${host}/events/list/?ical=1`, enabled: true }, ...over });
const site = (asked = [], mail = (host) => 'info@' + host) => async ({ website }) => {
  asked.push(website);
  const host = new URL(website).hostname.replace(/^www\./, '');
  const value = mail(host);
  if (!value) throw new Error('Website Disallows Collection');
  return { contacts: [{ type: 'phone', value: '+18155550100', sourceUrl: website }, { type: 'email', value, sourceUrl: website + 'contact' }] };
};
const invite = (db, over = {}) => claims.queueGameInvitations(db, { now: NOW, collect: site(), env: {}, ...over });

test('a public league is invited once per organization, through the address on its own website', async () => {
  const db = world({ imports: [game(1, 'league1.test'), game(2, 'league1.test'), game(3, 'league2.test')] });
  assert.deepEqual(await invite(db), { queued: 2 });
  const [row] = db.tables.growth_auto_outreach_queue;
  assert.equal(row.dedupe_key, 'email:info@league1.test');
  assert.equal(row.recipient_domain, 'league1.test');
  assert.deepEqual([row.vertical, row.source_type, row.venue_id], ['bar_leagues', 'league_website', undefined]);
  assert.deepEqual([row.metadata.claim.kind, row.metadata.claim.id], ['import', game(1, 'x').id]);
  assert.equal((await invite(db, { now: NOW + 3 * 864e5 })).queued, 0, 'never twice');
});

test('every organizer is reached however many listings come before it', async () => {
  // On 2027-01-01 only the first 200 of 751 listings were read, by id, so most organizers could never be invited.
  const crowd = Array.from({ length: 1200 }, (_, i) => game(i + 1, 'x', { pnm_game_sources: { url: 'https://www.facebook.com/p' + i, enabled: true, read_by: 'person' }, pnm_game_contacts: { kind: 'bar', email: null } }));
  const db = world({ imports: [...crowd, game(5000, 'late.test')] });
  assert.deepEqual(await invite(db), { queued: 1 });
  assert.equal(db.tables.growth_auto_outreach_queue[0].recipient_domain, 'late.test');
});

test('a league that prints its address somewhere its website is not read is invited at the one a person checked', async () => {
  const league = () => world({ imports: [game(1, 'mortongroveil.org')] });
  const db = league();
  assert.equal((await invite(db, { collect: site([], () => 'mike@gmail.com') })).queued, 1);
  const [row] = db.tables.growth_auto_outreach_queue;
  assert.equal(row.prospect_email, 'seniorservices@mortongroveil.org');
  assert.match(row.metadata.claim.evidence, /^Read 2027-01-01: .* is published at https:\/\/mortongroveil\.org\//);
  assert.equal(row.metadata.ownerApproval, undefined, 'and it still waits for the owner');
  assert.equal((await invite(league(), { collect: site([], () => null) })).queued, 0, 'a website that refuses us is left alone');
  for (const [host, { email, proof, checked }] of Object.entries(STARTER_CONTACTS)) {
    assert.ok(STARTER_SOURCES.some((source) => new URL(source.url).hostname.replace(/^www\./, '') === host), host);
    assert.match(email, /^[a-z0-9._-]+@[a-z0-9.-]+$/); assert.match(checked, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok([host, 'facebook.com'].includes(new URL(proof).hostname.replace(/^www\./, '')), 'read from the organizer, never from a directory');
  }
});

test('a game a person found is invited at the address its organizer publishes, once, however many share the website', async () => {
  const found = (id, email, over = {}, contact = {}) => game(id, 'x', { pnm_game_sources: { url: 'https://www.facebook.com/pub' + id, enabled: true, read_by: 'person' },
    pnm_game_contacts: { organizer: 'League ' + id, kind: 'bar_league', email, proof_url: 'https://www.facebook.com/pub' + id, checked_on: '2027-01-01', ...contact }, ...over });
  const asked = [];
  const db = world({ imports: [found(1, 'one@gmail.com'), found(2, 'one@gmail.com'), found(3, 'two@gmail.com'), found(4, null), found(5, 'host@gmail.com', {}, { kind: 'home_group' })] });
  assert.equal((await invite(db, { collect: site(asked) })).queued, 2);
  assert.deepEqual(asked, [], 'a person already read the page, so nothing is opened');
  assert.deepEqual(db.tables.growth_auto_outreach_queue.map((row) => [row.prospect_email, row.organization_name]), [['one@gmail.com', 'League 1'], ['two@gmail.com', 'League 3']]);
  const [row] = db.tables.growth_auto_outreach_queue;
  assert.match(row.metadata.claim.evidence, /^Read 2027-01-01: one@gmail\.com is published at https:\/\/www\.facebook\.com\/pub1/);
  assert.equal(row.metadata.ownerApproval, undefined, 'it waits for the owner like every other');
  assert.match(claims.buildClaimInvitationEmail(row, { link: 'https://x.test', unsubUrl: 'https://x.test/u', postalLine: 'x' }).text, /because you advertise it on a public page/);
  assert.equal((await invite(db, { now: NOW + 3 * 864e5 })).queued, 0, 'never twice');
  const before = world({ imports: [found(1, 'info@lodge.test')], queue: [{ id: 'q', dedupe_key: 'email:bob@lodge.test', recipient_domain: 'lodge.test', created_at: '2026-01-01' }] });
  assert.equal((await invite(before)).queued, 0, 'an organization already written to at its own domain is left alone');
});

test('only a repeating, published, unclaimed launch-area game from a public organization is eligible', async () => {
  const asked = [];
  const refuse = [{ city: 'Austin', state: 'TX' }, { status: 'review' }, { status: 'suppressed' }, { frequency: null }, { group_id: 'g' },
    { expires_at: new Date(NOW + 5 * 864e5).toISOString() }, { name: 'Friday Home Game' }, { name: 'Private Card Room Night' },
    { pnm_game_sources: { url: 'https://off.test/x', enabled: false } }].map((over, i) => game(i + 1, `site${i}.test`, over));
  assert.equal((await invite(world({ imports: refuse }), { collect: site(asked) })).reason, 'nobody_due');
  assert.deepEqual(asked, [], 'no website is even opened');
  const cases = {
    'already asked to claim': world({ imports: [game(1, 'league1.test')], requests: [{ listing_id: game(1, 'x').id, action: 'claim' }] }),
    'already runs a claimed venue': world({ imports: [game(1, 'league1.test')], venues: [venue(9, { website: 'https://league1.test/', claimed_by: 'someone' })] }),
    'already written to at another address': world({ imports: [game(1, 'league1.test')], queue: [{ id: 'q', dedupe_key: 'email:bob@league1.test', recipient_domain: 'league1.test', created_at: '2026-01-01' }] }),
  };
  for (const [why, db] of Object.entries(cases)) assert.equal((await invite(db)).queued, 0, why);
  for (const mail of [() => null, () => 'mike@gmail.com', (host) => 'info@other-' + host]) {
    assert.equal((await invite(world({ imports: [game(1, 'league1.test')] }), { collect: site([], mail) })).queued, 0);
  }
});

test('games and venues share three a day, a failed check and the off switch', async () => {
  const imports = [1, 2, 3, 4, 5].map((id) => game(id, `league${id}.test`));
  const db = world({ venues: [venue(1), venue(2)], contacts: { 1: published(1), 2: published(2) }, imports });
  assert.equal((await claims.queueClaimInvitations(db, { now: NOW })).queued, 2);
  assert.equal((await invite(db)).queued, 1);
  assert.equal((await invite(db)).reason, 'daily_limit');
  assert.equal((await claims.queueClaimInvitations(db, { now: NOW })).reason, 'daily_limit');
  const broken = world({ imports, canary: { ok: false, step: 'accept', error: 'x' } });
  assert.equal((await invite(broken)).reason, 'claim_path_failed');
  assert.equal(broken.tables.growth_auto_outreach_queue.length, 0);
  assert.equal((await invite(world({ imports }), { env: { GROWTH_AUTO_OUTREACH_DISABLED: '1' } })).reason, 'paused');
});

test('three websites are read a day, and one without an address does not hold up the rest', async () => {
  const db = world({ imports: [1, 2, 3, 4, 5].map((id) => game(id, `league${id}.test`)) });
  const asked = [];
  const collect = site(asked, (host) => (host === 'league5.test' ? 'info@' + host : null));
  let queued = 0;
  for (let day = 0; day < 5; day += 1) {
    const before = asked.length;
    queued += (await invite(db, { now: NOW + day * 864e5, collect })).queued;
    assert.ok(asked.length - before <= 3);
  }
  assert.equal(queued, 1);
});

test('the league email says why it came, promises only a checked claim, and carries the same opt-out and private link', async () => {
  const expires_at = new Date(Date.now() + 25 * 864e5).toISOString();
  const db = world({ imports: [game(1, 'league1.test', { expires_at })] });
  await invite(db);
  const { sent } = await send(db);
  assert.equal(sent.length, 1);
  const [mail] = sent;
  assert.match(mail.headers['List-Unsubscribe'], /unsubscribe\?t=/);
  assert.match(mail.text, /Hi league1\.test team,/);
  assert.match(mail.text, /your website publishes it on a public calendar/);
  assert.match(mail.text, /we check the claim and connect the listing/);
  assert.doesNotMatch(mail.text, /it is yours|\$|\u2014/);
  assert.deepEqual([db.issued[0].p_input.kind, db.issued[0].p_input.id], ['import', game(1, 'x').id]);
  assert.match(mail.text, /#proof=[0-9a-f]{64}/);
  const page = readFileSync(new URL('../src/components/poker-near-me/OrganizerInvite.jsx', import.meta.url), 'utf8');
  assert.match(page, /seen\.kind === 'import' \? 'And We Check Your Claim Before Connecting The Listing\.'/, 'the page promises no more than the email');
});

test('a listing that was claimed or left the directory is not written about, and an opt-out is final', async () => {
  const expires_at = new Date(Date.now() + 25 * 864e5).toISOString();
  for (const change of [{ status: 'claimed', group_id: 'g' }, { status: 'review' }, { expires_at: '2026-01-01T00:00:00Z' }]) {
    const db = world({ imports: [game(1, 'league1.test', { expires_at })] });
    await invite(db);
    Object.assign(db.tables.pnm_game_imports[0], change);
    assert.equal((await send(db)).sent.length, 0, JSON.stringify(change));
    assert.equal(db.tables.growth_auto_outreach_queue[0].outreach_status, 'skipped');
  }
  const out = world({ imports: [game(1, 'league1.test', { expires_at })] });
  await invite(out);
  out.tables.growth_suppressions.push({ id: 's', normalized_value: 'info@league1.test' });
  assert.equal((await send(out)).sent.length, 0);
  assert.equal(out.tables.growth_auto_outreach_queue[0].outreach_status, 'unsubscribed');
});
