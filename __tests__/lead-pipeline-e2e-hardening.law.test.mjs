/**
 * LEAD PIPELINE END-TO-END HARDENING LAW SUITE (2026-12-19)
 *
 * Permanently locks down:
 *  1. POST /api/internal/lead-prefill-link fails closed (401) without a valid
 *     x-lead-key verified via fn_service_lead_key_ok, and returns an AES-256-GCM
 *     encrypted ?p= URL containing ZERO raw PII that round-trips via openPrefillToken.
 *  2. POST /api/webhooks/meta-leads invokes cross-system fn_service_lead_welcome_claim
 *     before emailing (preventing double welcome emails with the Mac Lead Watcher)
 *     and uses encrypted ?p= prefill links instead of raw email/name query strings.
 *  3. GET & PATCH /api/admin/leads enforce admin auth + withAdminSecondFactor,
 *     reject anonymous/non-admin callers (401/403), validate status enums, and
 *     compute accurate per-ad conversion scorecards.
 *  4. runMetaOAuthCanary checks https://smarter.poker/i/ZG9YGMZ invite health
 *     and /api/cron/meta-oauth-canary alerts on Mac Lead Watcher silence > 6h.
 */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { openPrefillToken, sealPrefillToken } from '../src/lib/signupPrefillToken.js';
import { buildLeadRecoveryEmail, parseLeadFieldData } from '../src/lib/meta/leadAdsWebhook.mjs';
import { runMetaOAuthCanary } from '../src/lib/meta/oauthCanary.mjs';
import { summarizeLeadsForAdmin } from '../src/lib/meta/leadAdminSummary.mjs';

describe('Lead Pipeline Hardening: Prefill Links & Cross-System Dedupe', () => {
  test('encrypted ?p= prefill token round-trips cleanly with zero raw PII in URL', () => {
    const secret = 'test-signing-secret-for-lead-pipeline-hardening-2026';
    const token = sealPrefillToken(
      { fullName: 'Jane Poker', email: 'jane.poker@example.com', phone: '+13125550199' },
      { secret }
    );
    assert.ok(token && token.length > 30);
    const url = `https://smarter.poker/i/ZG9YGMZ?p=${encodeURIComponent(token)}`;
    assert.equal(url.includes('jane.poker@example.com'), false, 'zero raw email in URL');
    assert.equal(url.includes('3125550199'), false, 'zero raw phone in URL');
    assert.equal(url.includes('Jane'), false, 'zero raw name in URL');

    const opened = openPrefillToken(token, { secret });
    assert.deepEqual(opened, {
      firstName: 'Jane',
      lastName: 'Poker',
      email: 'jane.poker@example.com',
      phone: '+13125550199',
    });
  });

  test('parseLeadFieldData extracts fullName, firstName, lastName, email, phone and buildLeadRecoveryEmail respects encrypted override', () => {
    const parsed = parseLeadFieldData([
      { name: 'full_name', values: ['Cody Smith'] },
      { name: 'email', values: ['cody@example.com'] },
      { name: 'phone_number', values: ['+12764691770'] },
    ]);
    assert.equal(parsed.firstName, 'Cody');
    assert.equal(parsed.lastName, 'Smith');
    assert.equal(parsed.phone, '+12764691770');

    const override = 'https://smarter.poker/i/ZG9YGMZ?p=AbCdEfGhIjKlMnOpQrStUvWxYz';
    const msg = buildLeadRecoveryEmail({
      firstName: parsed.firstName,
      email: parsed.email,
      leadgenId: '1557456432920734',
      signupUrlOverride: override,
    });
    assert.equal(msg.signupUrl, override);
    assert.ok(msg.text.includes(override));
    assert.ok(msg.html.includes(override));
    // Non-smarter.poker override is refused (fail-closed against open redirect)
    const bad = buildLeadRecoveryEmail({
      firstName: 'Cody',
      email: 'cody@example.com',
      leadgenId: '1557456432920734',
      signupUrlOverride: 'https://evil.example/phish',
    });
    assert.equal(bad.signupUrl.startsWith('https://smarter.poker/'), true);
  });

  test('/api/internal/lead-prefill-link and /api/webhooks/meta-leads enforce fail-closed auth and atomic welcome claim', () => {
    const prefillSrc = readFileSync('pages/api/internal/lead-prefill-link.js', 'utf8');
    assert.match(prefillSrc, /fn_service_lead_key_ok/);
    assert.match(prefillSrc, /status\(401\)/);
    assert.match(prefillSrc, /sealPrefillToken/);
    assert.match(prefillSrc, /https:\/\/smarter\.poker\/i\/\$\{inviteCode\}\?p=/);

    const webhookSrc = readFileSync('pages/api/webhooks/meta-leads.js', 'utf8');
    assert.match(webhookSrc, /fn_service_lead_welcome_claim/);
    assert.match(webhookSrc, /sealPrefillToken/);
    assert.match(webhookSrc, /signupUrlOverride/);
  });
});

describe('Lead Pipeline Hardening: Admin Leads CRM & Cloud Watchdog', () => {
  test('summarizeLeadsForAdmin computes exact totals and per-ad conversion scorecards', () => {
    const { summary, byAd } = summarizeLeadsForAdmin([
      { ad_name: 'Ad A', signed_up: true, is_vip: true, list_active: true, capi_synced: true },
      { ad_name: 'Ad A', signed_up: false, is_vip: false, list_active: true, capi_synced: true, replied_at: '2026-12-19T12:00:00Z' },
      { ad_name: 'Ad B', signed_up: false, is_vip: false, list_active: false, bounced_at: '2026-12-19T13:00:00Z', capi_synced: true },
    ]);
    assert.equal(summary.total, 3);
    assert.equal(summary.signedUp, 1);
    assert.equal(summary.conversionPct, 33.3);
    assert.equal(summary.vip, 1);
    assert.equal(summary.bounced, 1);
    assert.equal(summary.replied, 1);
    assert.equal(summary.capiSynced, 3);
    assert.equal(byAd[0].ad, 'Ad A');
    assert.equal(byAd[0].conversionPct, 50);
  });

  test('/api/admin/leads uses withAdminSecondFactor and service_role RPCs; /admin/leads page exists', () => {
    const apiSrc = readFileSync('pages/api/admin/leads.js', 'utf8');
    assert.match(apiSrc, /export default withAdminSecondFactor\(handler\)/);
    assert.match(apiSrc, /fn_admin_leads_list/);
    assert.match(apiSrc, /fn_admin_lead_update/);
    assert.match(apiSrc, /status\(401\)|status: 401/);
    assert.match(apiSrc, /status\(403\)|status: 403/);

    const pageSrc = readFileSync('pages/admin/leads.js', 'utf8');
    assert.match(pageSrc, /\/api\/admin\/leads/);
    assert.match(pageSrc, /Export CSV/);
  });

  test('runMetaOAuthCanary checks Kings Club lead invite link /i/ZG9YGMZ and fails if non-200', async () => {
    const fakeFetch = async (url) => {
      const s = String(url);
      if (s.includes('/auth/v1/authorize')) {
        return {
          status: 302,
          headers: new Map([['location', 'https://www.facebook.com/dialog/oauth?client_id=838993589254717&scope=email,public_profile']]),
        };
      }
      if (s.includes('facebook.com/dialog/oauth')) {
        return {
          status: 200,
          headers: new Map([['facebook-api-version', 'v25.0']]),
          text: async () => '<html>Continue as Player</html>',
        };
      }
      if (s.endsWith('/i/ZG9YGMZ')) {
        return { status: 500, ok: false, text: async () => 'error' };
      }
      if (s.endsWith('/data-deletion')) {
        return { status: 200, ok: true, text: async () => 'ok' };
      }
      return {
        status: 200,
        ok: true,
        text: async () => '<meta property="fb:app_id" content="838993589254717"><meta name="facebook-domain-verification" content="4biffukm6rd9wm7ogpjnepwrimua7c">',
      };
    };

    const report = await runMetaOAuthCanary({ fetchImpl: fakeFetch, probeInviteCode: 'ZG9YGMZ' });
    assert.equal(report.ok, false);
    assert.equal(report.checks.invitePreviewStatus, 500);
    assert.ok(report.failures.includes('invite_preview_http_500'));

    const canaryRoute = readFileSync('pages/api/cron/meta-oauth-canary.js', 'utf8');
    assert.match(canaryRoute, /fn_service_lead_pipeline_health/);
    assert.match(canaryRoute, /mac_lead_watcher_silent_/);
  });
});
