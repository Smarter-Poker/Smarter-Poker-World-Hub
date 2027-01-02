/**
 * Nobody becomes a page's organizer by typing an email address (2027-01-02).
 *
 * The charity page and the bar league page had a form that marked anybody "organizer_verified" for
 * any address they typed, sent no proof to it, and answered with that address's own key: somebody
 * who typed another organizer's email would have been handed that organizer's session. Nobody had
 * used it. A venue is claimed by a review, a home game by its emailed link, a club by its owner.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRouteContext, fakeSupabase, loadModule, response } from './helpers/api-route-vm.mjs';
import * as engine from '../src/lib/growth/pokerLeadEngine.mjs';
import * as tokens from '../src/lib/growth/pokerLeadTokens.server.mjs';
import * as lifecycle from '../src/lib/growth/growthEventLifecycle.server.mjs';
import * as homeGameSolvers from '../src/lib/home-games/homeGameSolvers.mjs';

const ROOT = new URL('../', import.meta.url);

async function claim(path, body) {
  const db = fakeSupabase({
    tables: {
      growth_charity_events: [{ id: 'e', slug: 'a-night', table_code: 'CH-AAAAAA', organization_name: 'A Charity', event_title: 'A Night', listing_origin: 'public_unclaimed', is_public: true }],
      growth_live_clocks: [{ table_code: 'BL-AAAAAA', vertical: 'bar_leagues', event_title: 'A League', listing_origin: 'public_unclaimed', is_public_league: true, payout_structure: [] }],
      growth_captured_leads: [{ id: 'host', vertical: 'bar_leagues', contact_key: 'email:owner@example.org', table_code: 'BL-BBBBBB', capture_token_hash: 'their-own-key', tool_config: {} }],
    },
  });
  const route = await loadModule(path, {
    apiSupabase: { getServiceSupabase: () => db },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
    apiErrorHandler: { reportApiError() {} },
    pokerLeadEngine: engine, 'pokerLeadTokens.server': tokens, 'growthEventLifecycle.server': lifecycle,
    'growthReceiptDelivery.server': { sendGrowthCaptureReceipt: async () => ({ ok: true }) }, homeGameSolvers,
  }, createRouteContext({ process: { env: { GROWTH_CAPTURE_SECRET: 'test-only' } } }));
  const res = response();
  await route.namespace.default({ method: 'POST', query: {}, headers: {}, body: { action: 'claim_unclaimed_listing', email: 'owner@example.org', ...body } }, res);
  return { res, db };
}

test('typing an email takes over nothing and hands out no key', async () => {
  for (const [path, body] of [
    ['pages/api/growth/clock-sync.js', { tableCode: 'BL-AAAAAA' }],
    ['pages/api/growth/charity-event.js', { slug: 'a-night' }],
  ]) {
    const { res, db } = await claim(path, body);
    assert.equal(res.statusCode, 410, path);
    assert.equal(res.body.captureToken, undefined, path);
    assert.equal(db.calls.writes.length, 0, `${path} wrote something`);
    assert.equal(db.tables.growth_captured_leads[0].capture_token_hash, 'their-own-key', path);
  }
});

test('no code marks a page verified because somebody filled in a form', () => {
  const files = execFileSync('git', ['ls-files', 'pages', 'src', 'lib'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n').filter((f) => /\.(m?js|jsx|ts|tsx)$/.test(f));
  const found = files.filter((file) => {
    try { return /listing_origin:\s*'organizer_verified'|claimed_by:\s*(?!null)(?!user\.id, claimed_at)\w|is_claimed:\s*true/.test(readFileSync(new URL(file, ROOT), 'utf8')); } catch { return false; }
  });
  assert.deepEqual(found, []);
});
