/**
 * LAW: Torox offers use the same catalog, screen and publication path as every
 * other approved partner. An unreviewed or rejected Torox listing stays unpublished.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import toroxAdapter, { mapToroxOffer, toroxFeedEnabled } from '../src/lib/offerwall/adapters/torox.mjs';
import { BUNDLED_ADAPTERS } from '../src/lib/offerwall/adapters/index.mjs';
import { getMicroTaskProvider, providerEnabled } from '../src/lib/offerwall/engine/registry.mjs';
import { pullPartners } from '../src/lib/offerwall/engine/sync.mjs';
import { runLightRefresh } from '../src/lib/offerwall/engine/refresh.mjs';
import { screenCampaign, publishableTask, catalogHideReason } from '../src/lib/offerwall/campaignScreen.mjs';
import { buildOfferFeed, clearOfferFeedCache } from '../src/lib/offerwall/feed/aggregate.mjs';

const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const ENV = { TOROX_PLACEMENT_ID: '17309', TOROX_APP_TOKEN: 'torox-token', TOROX_ENABLED: '1' };
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

function memoryDb(tables = {}) {
  const writes = [];
  return {
    tables,
    writes,
    from(table) {
      const rows = tables[table] || (tables[table] = []);
      const tests = [];
      let write = null;
      const run = () => {
        const hit = rows.filter((row) => tests.every((ok) => ok(row)));
        if (write?.kind === 'update') {
          for (const row of hit) Object.assign(row, write.patch);
          writes.push({ table, ...write });
          return { data: null, error: null };
        }
        if (write) {
          for (const next of [].concat(write.rows)) {
            const old = write.kind === 'upsert' && rows.find((row) => row.id === next.id);
            if (old) Object.assign(old, next); else rows.push({ ...next });
          }
          writes.push({ table, ...write });
          return { data: null, error: null };
        }
        return { data: hit.map((row) => ({ ...row })), error: null };
      };
      const q = {
        select: () => q, order: () => q, limit: () => q, gte: () => q, range: () => q,
        eq: (k, v) => { tests.push((row) => row[k] === v); return q; },
        is: () => q, not: () => q,
        in: (k, v) => { tests.push((row) => v.includes(row[k])); return q; },
        update: (patch) => { write = { kind: 'update', patch }; return q; },
        upsert: (next) => { write = { kind: 'upsert', rows: next }; return q; },
        insert: (next) => { write = { kind: 'insert', rows: next }; return q; },
        maybeSingle: async () => { const { data } = run(); return { data: data?.[0] || null, error: null }; },
        then: (ok, bad) => Promise.resolve().then(run).then(ok, bad),
      };
      return q;
    },
  };
}

test('Torox is a catalog partner, not a postback-only leftover', () => {
  assert.ok(BUNDLED_ADAPTERS.some((adapter) => adapter.id === 'torox'));
  assert.equal(getMicroTaskProvider('torox')?.adapter, 'torox.mjs');
  assert.equal(toroxFeedEnabled({ TOROX_PLACEMENT_ID: '17309', TOROX_APP_TOKEN: 't' }), false);
  assert.equal(providerEnabled(getMicroTaskProvider('torox'), ENV), true);
  assert.match(read('src/lib/offerwall/engine/refresh.mjs'), /recordProviderReports/);
  assert.match(read('pages/api/offerwall/feed.js'), /reviewedOnly: true/);
});

test('a Torox campaign maps, then the screen decides publication', async () => {
  const mapped = mapToroxOffer({
    offerId: 19660001,
    name: 'Puzzle Garden',
    description: 'Install and finish the tutorial.',
    payout: 1.2,
    os: 'android',
    geos: 'US',
  }, { env: ENV, userId: USER, share: 1, now: 1_700_000_000_000 });
  assert.equal(mapped.provider, 'torox');
  assert.equal(mapped.payoutDiamonds, 120);

  const unreviewed = {
    id: 'torox:19660001', provider: 'torox', offer_id: '19660001',
    title: 'Puzzle Garden', category: 'games', status: 'probation',
    payout_diamonds: 120, description: 'Install and finish the tutorial.',
    tracking_url: mapped.clickUrl,
  };
  assert.equal(publishableTask(unreviewed), false);
  assert.equal(screenCampaign(unreviewed).reason, 'not_reviewed');
  assert.equal(catalogHideReason(unreviewed), null);

  const bait = {
    ...unreviewed,
    id: 'torox:185385', offer_id: '185385',
    title: 'eBay $500 Gift Card',
    description: 'Register, answer a survey, then complete deals.',
    category: 'games',
  };
  const rejected = screenCampaign(bait);
  assert.equal(rejected.publish, false);
  assert.ok(rejected.step <= 4);
});

test('the light refresh records Torox on the provider table', async () => {
  const db = memoryDb({ micro_task_offers: [], micro_task_providers: [] });
  await runLightRefresh({
    supabase: db,
    env: ENV,
    now: new Date('2026-12-27T05:07:00Z'),
    fetchImpl: async (url) => {
      if (String(url).includes('api.wall.torox.io/partner/campaigns')) {
        return new Response(JSON.stringify([{
          offerId: 19660001, name: 'Puzzle Garden', description: 'Install and finish the tutorial.',
          payout: 1.2, os: 'android', geos: 'US',
        }]), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({ success: false }), { status: 404 });
    },
  });
  const torox = db.tables.micro_task_providers.find((row) => row.id === 'torox');
  assert.ok(torox, 'Torox never reached micro_task_providers');
  assert.equal(torox.enabled, true);
  assert.ok(db.tables.micro_task_offers.some((row) => row.provider === 'torox'));
});

test('the player feed does not publish an unreviewed Torox catalog row', async () => {
  clearOfferFeedCache();
  const feed = await buildOfferFeed({
    reviewedOnly: true,
    userId: USER,
    env: ENV,
    req: { headers: {}, query: {} },
    catalogRows: [{
      id: 'torox:19660001', provider: 'torox', offer_id: '19660001',
      title: 'Puzzle Garden', category: 'games', status: 'probation',
      payout_diamonds: 120, hidden_reason: null,
      tracking_url: `https://api.wall.torox.io/click/r?uid=${USER}&campaign_id=19660001`,
    }],
  });
  assert.equal(feed.offers.some((offer) => offer.provider === 'torox'), false);
});

test('Torox stays off the live pull until its flag and keys are set', async () => {
  const { providerReports } = await pullPartners({
    env: { TOROX_PLACEMENT_ID: '17309', TOROX_APP_TOKEN: 'torox-token' },
    fetchImpl: async () => { throw new Error('Torox must not be asked while disabled'); },
  });
  const torox = providerReports.find((row) => row.id === 'torox');
  assert.equal(torox.enabled, false);
  assert.equal(torox.rawCount, 0);
  assert.equal(typeof toroxAdapter.fetchOffers, 'function');
});

test('reviewed Torox games retain their exact free goals and the signed launch survives reading the instructions', async () => {
  const { toroxClickUrl } = await import('../src/lib/offerwall/adapters/torox.mjs');
  const { stampCatalogRowClickUrl } = await import('../src/lib/offerwall/feed/aggregate.mjs');
  const { publishedReviewedOffer } = await import('../src/lib/offerwall/reviewedTasks.mjs');
  const games = JSON.parse(read('__tests__/fixtures/reviewed-torox-games.json'));
  for (const game of games) {
    const [phone] = game.devices;
    const headers = { 'x-vercel-ip-country': 'US', 'user-agent': phone === 'ios' ? 'iPhone' : 'Android' };
    const row = { ...game, tracking_url: 'https://api.wall.torox.io/click/r' };
    assert.equal(publishableTask(row), true, row.id);
    assert.equal(publishableTask({ ...row, requirements: 'Make a purchase' }), false);
    assert.equal(publishableTask({ ...row, payout_diamonds: 99999 }), false);
    const visible = publishedReviewedOffer(row);
    assert.equal(visible.milestones.length, 1);
    assert.equal(visible.payout_diamonds, row.id === 'torox:19660417' ? 35 : 1);
    clearOfferFeedCache();
    const feed = await buildOfferFeed({ reviewedOnly: true, req: { headers }, userId: USER, env: { ...ENV, TOROX_ENABLED: '0' }, catalogRows: [row] });
    const offer = feed.offers.find((o) => o.id === row.id);
    assert.equal(offer?.payoutDiamonds, visible.payout_diamonds, row.id);
    const issuedUrl = toroxClickUrl({ env: ENV, userId: USER, campaignId: row.offer_id, now: Date.now() - 60000 });
    const rebuild = (url) => stampCatalogRowClickUrl(row, { userId: USER, env: ENV, issuedUrl: url });
    assert.ok(issuedUrl);
    assert.equal(rebuild(issuedUrl), issuedUrl);
    assert.notEqual(rebuild(issuedUrl + '&extra=1'), issuedUrl + '&extra=1');
    const old = toroxClickUrl({ env: ENV, userId: USER, campaignId: row.offer_id, now: Date.now() - 3600000 });
    assert.equal(rebuild(old), '');
  }
});
