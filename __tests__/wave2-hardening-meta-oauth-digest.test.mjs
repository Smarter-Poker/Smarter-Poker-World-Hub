import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { autoRegisterObservedMetaAd } from '../src/lib/acquisition/kingsClubAdOffers.mjs';
import { isSensitiveVercelEvent } from '../src/lib/security/providerAccountWatch.mjs';
import { attentionHtml, isBusinessOpsAttentionItem } from '../src/lib/dailyDigest/render.mjs';

const ROOT = resolve(import.meta.dirname, '..');

test('autoRegisterObservedMetaAd hydrates missing/numeric labels via Graph API and re-infers ticket35', async () => {
  let upserted = null;
  const fakeSb = {
    from(table) {
      assert.equal(table, 'club_invite_ad_offer_map');
      return {
        async upsert(row, opts) {
          upserted = { row, opts };
          return { error: null };
        },
      };
    },
  };
  const fakeFetch = async (url) => {
    assert.match(url, /graph\.facebook\.com\/v25\.0\/120249467533800539/);
    return {
      ok: true,
      async json() {
        return { name: 'New Leads Ad - Nightly 35K Free Ticket Copy', campaign: { name: 'Nightly 35K' } };
      },
    };
  };

  const res = await autoRegisterObservedMetaAd(fakeSb, {
    adId: '120249467533800539',
    offerType: 'chips25',
    label: '120249467533780539',
    fetchImpl: fakeFetch,
    accessToken: 'test-token',
  });

  assert.equal(res.registered, true);
  assert.equal(res.offerType, 'ticket35');
  assert.equal(upserted.row.offer_type, 'ticket35');
  assert.equal(upserted.row.label, 'New Leads Ad - Nightly 35K Free Ticket Copy');
  assert.equal(upserted.row.source, 'auto_inferred');
  assert.equal(upserted.opts.ignoreDuplicates, true);
});

test('isSensitiveVercelEvent ignores read-only cli env:ls while keeping env:pull and secret mutations critical', () => {
  assert.equal(isSensitiveVercelEvent('env-variable-read:cli:env:ls'), false);
  assert.equal(isSensitiveVercelEvent('env-variable-read:cli:env:pull'), true);
  assert.equal(isSensitiveVercelEvent('env-variable-read:api:secret'), true);
  assert.equal(isSensitiveVercelEvent('user-token-created'), true);
  assert.equal(isSensitiveVercelEvent('password-protection-disabled'), true);
});

test('auth callback pre-populates recoveryEmail from session prefill helper on oauth_no_email', async () => {
  const { readPrefillEmail, rememberPrefillEmail } = await import('../src/lib/signupPrefill.mjs');
  const map = new Map();
  const fakeStore = {
    setItem: (k, v) => map.set(k, v),
    getItem: (k) => map.get(k) ?? null,
    removeItem: (k) => map.delete(k),
  };
  assert.equal(rememberPrefillEmail('Lead@Example.com', 1000, fakeStore), true);
  assert.equal(readPrefillEmail(2000, fakeStore), 'lead@example.com');
  assert.equal(readPrefillEmail(3000, fakeStore), '');

  const src = readFileSync(resolve(ROOT, 'pages/auth/callback.js'), 'utf8');
  assert.match(src, /readPrefillEmail\(\)/);
  assert.match(src, /setRecoveryEmail\(\(cur\) => cur \|\| preEmail\)/);
});

test('dailyDigest separates Business & Room Ops from Tracked by System & Fleet', () => {
  assert.equal(isBusinessOpsAttentionItem({ rule: 'commander_room_health' }), true);
  assert.equal(isBusinessOpsAttentionItem({ rule: 'invoices_overdue' }), true);
  assert.equal(isBusinessOpsAttentionItem({ rule: 'critical_alert_rising' }), false);

  const html = attentionHtml({
    attention: [
      { rule: 'critical_alert_rising', severity: 'critical', status: 'not_picked_up', title: 'ReliabilityControllerStale' },
      { rule: 'invoices_overdue', severity: 'warning', status: 'not_picked_up', title: '7 invoices overdue' },
    ],
    attention_status: { fixed: 0, in_progress: 0, recovered: 0, not_picked_up: 2, tracked: 0 },
  });
  assert.match(html, /Tracked by System &amp; Fleet \(1\)/);
  assert.match(html, /Business &amp; Room Ops \(1\)/);
});
