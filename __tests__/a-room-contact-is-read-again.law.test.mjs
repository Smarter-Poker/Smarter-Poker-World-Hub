// LAW: a room's contacts are read again every 30 days, and a dead address never comes back (2026-12-31).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crawlUnclaimedPokerVenuesForOutreach, CURRENT_OUTREACH_EXTRACTOR_VERSION } from '../src/lib/growth/autonomousLeadScraper.server.mjs';
import { roomProof } from '../src/lib/poker-near-me/venueScheduleFreshness.mjs';
import { PUBLIC_VENUE_COLUMNS } from '../src/lib/poker-near-me/publicVenueFields.mjs';

const NOW = '2027-02-15T18:00:00.000Z';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ago = (days) => new Date(Date.parse(NOW) - days * 86400000).toISOString();
const room = (over = {}) => ({
  id: 7001, name: 'Riverbend Poker Club', city: 'Austin', state: 'TX', address: '1 Main St', phone: '+15125550100', website: 'https://riverbendpoker.com',
  email: 'info@riverbendpoker.com', outreach_email_source: 'auto_crawler:mailto', venue_type: 'poker_club', is_active: true, is_claimed: false, commander_enabled: false,
  is_suppressed: false, last_outreach_crawled_at: ago(45), outreach_extractor_version: CURRENT_OUTREACH_EXTRACTOR_VERSION, website_health_status: 'verified_poker', social_links: {}, ...over,
});

function world(rows, refused = []) {
  const patches = [];
  const from = (table) => {
    const filters = []; let patch = null;
    const q = new Proxy({}, { get: (_, key) => {
      if (key === 'then') return (resolve) => {
        if (patch) { if (table === 'poker_venues') patches.push(patch); return resolve({ data: [{ id: 7001 }], error: null }); }
        if (table === 'growth_suppressions') return resolve({ data: refused.map((normalized_value) => ({ normalized_value })), error: null });
        return resolve({ data: table === 'poker_venues' ? rows.filter((r) => filters.every(([k, v]) => r[k] === v)) : [], error: null });
      };
      return (...args) => { if (key === 'update') patch = args[0]; if (key === 'eq' && table === 'poker_venues') filters.push(args); return q; };
    } });
    return q;
  };
  return { patches, db: { from, rpc: async () => ({ data: null, error: null }) } };
}
async function crawl(row, { html = '', refused = [], status = 503, fail = null } = {}) {
  const w = world([row], refused); const asked = [];
  const fetchImpl = async (url) => { asked.push(String(url)); if (fail) throw fail; return new Response(html, { status: html ? 200 : status, headers: { 'content-type': 'text/html' } }); };
  const dnsResolver = { resolveMx: async () => [{ exchange: 'mail.example.net', priority: 10 }], resolve4: async () => ['93.184.216.34'] };
  await crawlUnclaimedPokerVenuesForOutreach(w.db, { batchSize: 1, fetchImpl, dnsResolver, nowIso: NOW });
  return { patch: w.patches[0], asked };
}
const PAGE = '<title>Riverbend Poker Club</title><h1>Poker Room in Austin TX</h1><p>Texas Holdem cash games and poker tournaments daily</p>';

test('a room read 45 days ago is read again, one read last week is not', async () => {
  assert.equal((await crawl(room(), { html: PAGE })).patch.last_outreach_crawled_at, NOW);
  assert.equal((await crawl(room({ last_outreach_crawled_at: ago(7) }), { html: PAGE })).patch, undefined);
});

test('a room with a known email still has its website opened, so a closing notice is seen', async () => {
  const closed = await crawl(room(), { html: PAGE + '<p>We have permanently closed.</p>' });
  assert.ok(closed.asked.some((url) => url.includes('riverbendpoker.com')));
  assert.equal(closed.patch.website_health_status, 'permanently_closed');
  assert.deepEqual(roomProof({ website_health_status: 'permanently_closed', last_verified_at: NOW }, Date.parse(NOW)), { confirmed: false, label: 'Its Website Mentions A Closing. Call Before You Go.' });
});

test('an address that bounced is dropped, and the same website cannot bring it back', async () => {
  const again = await crawl(room(), { html: PAGE + '<a href="mailto:info@riverbendpoker.com">Email</a>', refused: ['info@riverbendpoker.com'] });
  assert.equal(again.patch.email, null);
  const other = await crawl(room(), { html: PAGE + '<a href="mailto:info@riverbendpoker.com">Email</a> <a href="mailto:poker@riverbendpoker.com">Poker</a>', refused: ['info@riverbendpoker.com'] });
  assert.equal(other.patch.email, 'poker@riverbendpoker.com');
});

test('one bad answer never replaces a website that worked last time', async () => {
  const down = await crawl(room({ email: null, outreach_email_source: null }));
  assert.equal(down.patch.website, undefined);
  assert.ok(!down.asked.some((url) => url.includes('bing.')), 'no search for another website');
});

test('a website that refuses, stalls or fails is not dead: it keeps its place and its email', async () => {
  const before = { email: null, outreach_email_source: null, website_health_status: null };
  const cases = { refused: { status: 403 }, busy: { status: 429 }, failing: { status: 503 }, slow: { fail: Object.assign(new Error('x'), { name: 'TimeoutError' }) },
    dropped: { fail: Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }) } };
  for (const [why, over] of Object.entries(cases)) {
    const seen = await crawl(room(before), over);
    assert.equal(seen.patch.website_health_status, 'unreachable', why); assert.equal(seen.patch.website, undefined, why);
    assert.ok(!seen.asked.some((url) => url.includes('bing.')), why + ': no other website is looked for');
    assert.ok(!('email' in seen.patch), why);
  }
  for (const over of [{ status: 404 }, { status: 410 }, { fail: Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }) }]) {
    assert.equal((await crawl(room(before), over)).patch.website_health_status, 'dead_or_parked');
  }
});

test('a hard bounce clears the room that used the address, never a claimed one', () => {
  const hook = read('pages/api/webhooks/resend.js');
  const part = hook.slice(hook.indexOf("type === 'email.bounced' && !/transient/i"));
  assert.match(part.slice(0, 700), /from\('poker_venues'\)[\s\S]*last_outreach_crawled_at: null[\s\S]*exactEmailPattern\(email\)[\s\S]*eq\('is_claimed', false\)/);
});

test('the page and the search both carry what the answer is decided from', () => {
  const page = read('pages/hub/venues/[id].js');
  const fields = page.slice(page.indexOf('const PUBLIC_VENUE_FIELDS = ['), page.indexOf('function pickPublicVenueFields'));
  for (const field of ['last_verified_at', 'website_health_status', 'is_claimed', 'commander_enabled']) {
    assert.ok(fields.includes(`'${field}'`), field); assert.ok(PUBLIC_VENUE_COLUMNS.includes(field), field);
  }
});

test('a player who checks in is asked to rate the room', () => {
  const page = read('pages/hub/venues/[id].js');
  const banner = page.slice(page.indexOf('{checkinConfirm && ('), page.indexOf('{showCheckinForm && !hasCheckedIn && ('));
  assert.match(banner, /data-review-after-checkin[\s\S]*setReviewOpenRequest[\s\S]*Rate This Room/);
});

test('a website builder or a dictionary is never a room\'s social page', async () => {
  const { extractContactsFromOrgHtml } = await import('../src/lib/growth/autonomousLeadScraper.server.mjs');
  const page = (...urls) => extractContactsFromOrgHtml(
    `<h1>Final Table Poker Club</h1>${urls.map((u) => `<a href="${u}">Follow</a>`).join('')}`,
    'https://finaltable.example.com/', { organizationName: 'Final Table Poker Club' }
  );
  const wrong = page('https://www.facebook.com/CUPCambridgeDictionary', 'https://www.instagram.com/wix');
  assert.equal(wrong.facebookUrl, null);
  assert.equal(wrong.instagramUrl, null);
  const right = page('https://www.facebook.com/squarespace', 'https://www.facebook.com/FinalTablePoker', 'https://www.instagram.com/finaltable');
  assert.equal(right.facebookUrl, 'https://www.facebook.com/FinalTablePoker');
  assert.equal(right.instagramUrl, 'https://www.instagram.com/finaltable');
});

test('the spa desk is not the poker room, and a reference site is not a prospect', async () => {
  const { isPrintedOnlyForAnotherDesk, classifyCommercialPokerProspect } =
    await import('../src/lib/growth/autonomousLeadScraper.server.mjs');
  const site = 'https://www.riverspirittulsa.com/contact/';
  const spa = '<p>Call us at 1-918-995-8909 or <a href="mailto:info@emergeriverspirit.com">Contact the Spa</a> (info@emergeriverspirit.com)</p>';
  assert.equal(isPrintedOnlyForAnotherDesk(spa, 'info@emergeriverspirit.com', site), true);
  assert.equal(isPrintedOnlyForAnotherDesk('<p>Spa hours 9 to 5. Poker room: club@gmail.com</p>', 'club@gmail.com', site), false);
  assert.equal(isPrintedOnlyForAnotherDesk('<p>Spa: info@riverspirittulsa.com</p>', 'info@riverspirittulsa.com', site), false);
  const ref = classifyCommercialPokerProspect({ url: 'https://ballotpedia.org/Nevada', email: 'data@ballotpedia.org' });
  assert.equal(ref.reason, 'disqualified_non_prospect_domain');
});

test('a room whose page is on social media is never called off topic or given another website', async () => {
  const blank = '<title>X</title>' + '<p>Something went wrong. Try reloading.</p>'.repeat(20);
  for (const website of ['https://x.com/riverbendpoker', 'https://www.facebook.com/riverbendpoker', 'https://linktr.ee/riverbend']) {
    const seen = await crawl(room({ website, email: null, outreach_email_source: null, website_health_status: null }), { html: blank });
    assert.ok(!['healed_off_topic', 'dead_or_parked'].includes(seen.patch.website_health_status), website);
    assert.equal(seen.patch.website, undefined, website);
    assert.ok(!seen.asked.some((url) => url.includes('bing.')), website);
  }
  const ordinary = await crawl(room({ email: null, outreach_email_source: null, website_health_status: null }), { html: blank });
  assert.equal(ordinary.patch.website_health_status, 'healed_off_topic');
});
