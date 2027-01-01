// LAW: the bounce guard counts people, forgets old bounces and always reopens (2026-12-31).
//
// Two bounces on December 30 were counted as three, because an organizer is a row
// in two tables, and a rescue job kept the bounce looking new. Behind it a second
// guard would have held every email, invitations included, for seven days.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lifecycle = await import('../src/lib/growth/growthEventLifecycle.server.mjs');
const scraper = await import('../src/lib/growth/autonomousLeadScraper.server.mjs');
const { homeGamesRows, invitationRows } = await import('../src/lib/dailyDigest/homeGames.mjs');
const NOW = Date.parse('2026-12-31T22:44:00Z');
const at = (hours) => new Date(NOW - hours * 3600000).toISOString();

function database(tables) {
  return { from(table) {
    const tests = []; let patch = null; let max = Infinity;
    const value = (row, key) => key === 'metadata->claim' ? row.metadata?.claim ?? null : row[key] ?? null;
    const q = new Proxy({}, { get(_, key) {
      if (key === 'then') return (ok, no) => Promise.resolve().then(() => {
        const hit = (tables[table] || []).filter((r) => tests.every((t) => t(r))).slice(0, max);
        if (patch) hit.forEach((r) => Object.assign(r, patch));
        return { data: hit.map((r) => ({ ...r })), error: null, count: hit.length };
      }).then(ok, no);
      return (...a) => {
        if (key === 'update') [patch] = a;
        if (key === 'eq') tests.push((r) => value(r, a[0]) === a[1]);
        if (key === 'is') tests.push((r) => value(r, a[0]) === a[1]);
        if (key === 'not') tests.push((r) => value(r, a[0]) !== a[2]);
        if (key === 'gt') tests.push((r) => value(r, a[0]) > a[1]);
        if (key === 'gte') tests.push((r) => value(r, a[0]) >= a[1]);
        if (key === 'lte') tests.push((r) => value(r, a[0]) !== null && value(r, a[0]) <= a[1]);
        if (key === 'limit') [max] = a;
        return q;
      };
    } });
    return q;
  }, rpc: async () => ({ data: null, error: { message: 'none' } }) };
}
const row = (n, over = {}) => ({ id: 'r' + n, dedupe_key: 'email:info@room' + n + '.test', prospect_email: `info@room${n}.test`, organization_name: 'Room ' + n,
  prospect_name: 'Room ' + n, website_url: `https://room${n}.test/`, vertical: 'poker_clubs', source_type: 'poker_venue_website', state: 'IL',
  tracking_token: 'ao_' + String(n).padStart(28, '0'), metadata: { extractionMethod: 'mailto' }, outreach_status: 'queued', touch_count: 0,
  touch1_sent_at: null, mx_verified_at: at(1), created_at: at(20), recipient_domain: `room${n}.test`, ...over });
const sentRow = (n, hours, over = {}) => row(n, { outreach_status: 'touch1_sent', touch_count: 1, touch1_sent_at: at(hours), ...over });

async function run(tables, now = NOW) {
  const sent = [];
  const env = { RESEND_API_KEY: 're_test', RESEND_BULK_API_KEY: 're_bulk', CRON_SECRET: 'fixture' };
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.assign(process.env, env);
  try {
    const result = await lifecycle.runAutonomousLeadOutreachAndFollowups(database(tables), { approval: () => true, referenceDate: new Date(now), maxTouch1: 30,
      verifyMxImpl: async () => ({ valid: true }),
      fetchImpl: async (_u, init) => { sent.push([JSON.parse(init.body).to].flat()[0]); return Response.json({ id: 'm' + sent.length }); } });
    return { sent, result };
  } finally { for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}

test('one organizer who bounced is one bounce, though two tables hold it', async () => {
  const tables = {
    growth_auto_outreach_queue: [sentRow(0, 5, { outreach_status: 'bounced', updated_at: at(0) }), ...Array.from({ length: 19 }, (_, i) => sentRow(i + 1, 5))],
    growth_captured_leads: [{ id: 'l1', email: 'Info@room0.test', bounce_count: 1, updated_at: at(5) }, { id: 'l2', email: 'info@website.com', bounce_count: 1, updated_at: at(5) }],
  };
  const guard = await lifecycle.checkGrowthDeliverabilityCircuitBreaker(database(tables), { referenceDate: new Date(NOW) });
  assert.equal(guard.bounces24h, 2); assert.equal(guard.tripped, false);
  tables.growth_captured_leads.push({ id: 'l3', email: 'info@third.test', bounce_count: 1, updated_at: at(5) });
  assert.equal((await lifecycle.checkGrowthDeliverabilityCircuitBreaker(database(tables), { referenceDate: new Date(NOW) })).tripped, true, 'three people still stop it');
});

test('a bounce is dated by its email, so a job that touches the row cannot keep it new', async () => {
  const tables = { growth_captured_leads: [], growth_auto_outreach_queue: [sentRow(0, 30, { outreach_status: 'bounced', updated_at: at(0) })] };
  assert.equal((await lifecycle.checkGrowthDeliverabilityCircuitBreaker(database(tables), { referenceDate: new Date(NOW) })).bounces24h, 0);
});

test('a closed guard sends a small trial 12 hours after the last bounce, and none before', async () => {
  const history = (hours) => [sentRow(0, hours, { outreach_status: 'bounced' }), ...Array.from({ length: 19 }, (_, i) => sentRow(i + 1, 30))];
  const queue = () => Array.from({ length: 25 }, (_, i) => row(100 + i));
  const trial = await run({ growth_auto_outreach_queue: [...history(30), ...queue()], growth_captured_leads: [] });
  assert.equal(trial.result.deliverabilityCircuit.state, 'paused_high_bounce');
  assert.equal(trial.sent.length, lifecycle.OUTREACH_TRIAL_DAILY_CAP);
  const fresh = await run({ growth_auto_outreach_queue: [...history(11), ...queue()], growth_captured_leads: [] });
  assert.equal(fresh.sent.length, 0); assert.equal(fresh.result.pausedByCircuitBreaker, true);
  const complaint = history(30); complaint[3].last_error = 'email.complained';
  assert.equal((await run({ growth_auto_outreach_queue: [...complaint, ...queue()], growth_captured_leads: [] })).sent.length, 0, 'a spam complaint gets no trial');
});

test('a new sending domain at most doubles from one day to the next', () => {
  assert.equal(lifecycle.outreachRampCap([], NOW), 10);
  assert.equal(lifecycle.outreachRampCap(Array.from({ length: 12 }, (_, i) => sentRow(i, 30)), NOW), 24);
  assert.equal(lifecycle.outreachRampCap(Array.from({ length: 12 }, (_, i) => sentRow(i, 60)), NOW), 10);
});

const oregon = { name: "Action's Card House", city: 'Ontario', state: 'OR', address: '490 East Lane, Suite 9', phone: '(208) 559-7235' };
test('a website found by a name must be that business before anybody is written to', async () => {
  assert.equal(scraper.pageIsThisVenue('<title>Action Network</title> poker odds. Ontario card house picks', oregon), false);
  const elks = { name: 'Golden Gate Lodge 973 Improved Benevolent Protective Order Of Elk', city: 'Inkster' };
  assert.equal(scraper.pageIsThisOrganization('<title>Golden</title><p>golden gate poker</p>', elks), false);
  assert.equal(scraper.pageIsThisOrganization('<p>Path to healing for veterans</p>', { name: 'Path Veterans Inc', city: 'Scottsdale' }), false);
  assert.equal(scraper.pageIsThisOrganization('<h1>Girls Haven</h1><p>Casino night in Beaumont, Texas</p>', { name: 'Girls Haven Inc.', city: 'Beaumont' }), true);
  assert.equal(scraper.pageIsThisOrganization('<h1>Girls Haven</h1>', { name: 'Girls Haven Inc.' }), false, 'no town, no proof');

  const found = row(1, { source_type: 'propublica_nonprofit' });
  const healed = row(2, { metadata: { extractionMethod: 'mailto', healedWebsiteUrl: 'https://room2.test' } });
  const proved = row(3, { metadata: { extractionMethod: 'mailto', healedWebsiteUrl: 'https://room3.test', pageProof: true } });
  const tables = { growth_auto_outreach_queue: [found, healed, proved, row(4)], growth_captured_leads: [] };
  const { sent } = await run(tables);
  assert.deepEqual(sent.sort(), ['info@room3.test', 'info@room4.test']);
  assert.equal(found.outreach_status, 'skipped'); assert.equal(healed.outreach_status, 'skipped');

  const source = readFileSync(new URL('../src/lib/growth/autonomousLeadScraper.server.mjs', import.meta.url), 'utf8');
  const finder = source.slice(source.indexOf('async function discoverVerifiedPokerWebsiteViaBing'), source.indexOf('PIPELINE 1:'));
  assert.match(finder, /if \(!pageIsThisVenue\(probe\.html, venue\)\) continue;/);
  assert.doesNotMatch(finder, /matchesToken/);
});

test('a mailbox for job seekers or the press is not the person who runs the games', () => {
  for (const email of ['hr@maverick.test', 'careers@room.test', 'mediarelations@downs.test', 'webaccess@room.test'])
    assert.equal(scraper.isEligibleScrapedOutreachEmail(email, { sourceMethod: 'mailto' }), false, email);
  for (const email of ['poker@seatopen.com', 'info@rcgpoker.com', 'hrvoje@roomclub.com'])
    assert.equal(scraper.isEligibleScrapedOutreachEmail(email, { sourceMethod: 'mailto' }), true, email);
});

test('the daily email says when organizer email is stopped', () => {
  const funnel = { invited: 0, invitedTotal: 0 };
  assert.deepEqual(invitationRows({ organizer_invitations: { ...funnel, sending: { cap: 0, sent: 20 } } }).at(-1).slice(0, 2), ['Organizer Email', 'Stopped']);
  assert.equal(homeGamesRows({ organizer_invitations: { ...funnel, sending: { cap: 0, sent: 20 } } }).at(-1)[3], true);
  assert.deepEqual(invitationRows({ organizer_invitations: { ...funnel, sending: { cap: 10, sent: 4 } } }).at(-1).slice(0, 3), ['Organizer Email', 'On', '4 sent in the last 24 hours, limit 10']);
});
