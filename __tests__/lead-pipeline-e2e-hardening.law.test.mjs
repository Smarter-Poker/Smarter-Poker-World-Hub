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
import { buildLeadRecoveryEmail, extractLeadgenEvents, parseLeadFieldData } from '../src/lib/meta/leadAdsWebhook.mjs';
import { runMetaOAuthCanary } from '../src/lib/meta/oauthCanary.mjs';
import { summarizeLeadsForAdmin } from '../src/lib/meta/leadAdminSummary.mjs';
import { lookupAndMatchLeadId } from '../src/lib/meta/capiReceipts.mjs';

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
      if (/facebook-(data-deletion|deauthorize)$/.test(s)) return new Response('{}', { status: 400 });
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
    assert.match(canaryRoute, /probe_heartbeats/);
    assert.doesNotMatch(canaryRoute, /OPS_ALERT_EMAIL/);
    assert.match(canaryRoute, /lead_pipeline_health_rpc_error/);
  });

  test('2026-12-21 forensic audit hardening: fail-closed welcome unclaim, eligibility check, multi-row cancel, CSV injection neutralization, and root-relative canary assets', async () => {
    // 1. sealPrefillToken + openPrefillToken round-trip optional leadgenId cleanly
    const secret = 'test-signing-secret-for-lead-pipeline-hardening-2026';
    const tok = sealPrefillToken(
      { fullName: 'Sam Player', email: 'sam@example.com', phone: '+13125550111', leadgenId: '1557456432920734', adId: '12024', formId: '10496' },
      { secret }
    );
    const opened = openPrefillToken(tok, { secret });
    assert.equal(opened.leadgenId, '1557456432920734');
    assert.equal(opened.adId, '12024');
    assert.equal(opened.formId, '10496');

    // 2. extractLeadgenEvents preserves adName when present in webhook payload
    const evts = extractLeadgenEvents({
      entry: [{ changes: [{ field: 'leadgen', value: { leadgen_id: '1557456432920734', ad_id: '999', ad_name: 'Kings Club 25 Free Chips' } }] }],
    });
    assert.equal(evts.length, 1);
    assert.equal(evts[0].adName, 'Kings Club 25 Free Chips');

    // 3. Source invariants for fail-closed claim/unclaim, eligibility checks, and always-match CAPI routes
    const webhookSrc = readFileSync('pages/api/webhooks/meta-leads.js', 'utf8');
    assert.match(webhookSrc, /fn_service_lead_welcome_unclaim/);
    assert.match(webhookSrc, /fn_service_lead_followup_eligible/);
    assert.match(webhookSrc, /inviteCode:\s*targetCode/);

    const prefillSrc = readFileSync('pages/api/internal/lead-prefill-link.js', 'utf8');
    assert.match(prefillSrc, /fn_service_lead_followup_eligible/);
    assert.match(prefillSrc, /\[0-9\]\{5,32\}/);

    const regSrc = readFileSync('pages/api/meta/complete-registration.js', 'utf8');
    const trackSrc = readFileSync('pages/api/meta/track-event.js', 'utf8');
    assert.doesNotMatch(regSrc, /if\s*\(\s*!leadId\s*&&\s*supabase/);
    assert.doesNotMatch(trackSrc, /if\s*\(\s*!leadId\s*&&\s*supabase/);

    const adminPageSrc = readFileSync('pages/admin/leads.js', 'utf8');
    assert.match(adminPageSrc, /\^\[\=\+\\\-@\\t\\r\]/);
    assert.match(adminPageSrc, /'No Email'/);
    assert.match(adminPageSrc, /24h Sched/);

    // 4. lookupAndMatchLeadId cancels ALL matching rows for repeat submitters and does NOT stamp
    //    followups_cancelled_at on partial cancel failure
    const updatedPatches = [];
    const syncedLeadIds = [];
    const mockRows = [
      { leadgen_id: '100001', matched_user_id: null, followup_24h_email_id: 're_a1', followup_72h_email_id: 're_a2', followups_cancelled_at: null },
      { leadgen_id: '100002', matched_user_id: null, followup_24h_email_id: 're_b1', followup_72h_email_id: 're_b2', followups_cancelled_at: null },
    ];
    const mockSb = {
      from() {
        return {
          select() {
            return {
              eq(col) {
                return {
                  order() {
                    return {
                      limit: async () => ({ data: col === 'email_sha256' ? mockRows : [], error: null }),
                    };
                  },
                  limit: async () => ({ data: [], error: null }),
                };
              },
            };
          },
          update(patch) {
            return {
              eq(_col, id) {
                updatedPatches.push({ id, patch });
                return { select: async () => ({ data: [{ leadgen_id: id }], error: null }) };
              },
            };
          },
        };
      },
      async rpc(fn, args) {
        if (fn === 'fn_sync_lead_contact_match') syncedLeadIds.push(args.p_leadgen_id);
        return { data: null, error: null };
      },
    };
    const prevKey = process.env.RESEND_API_KEY;
    process.env.RESEND_API_KEY = 're_test_key_hardening';
    try {
      const cancelCalls = [];
      const fakeCancelFetch = async (url) => {
        cancelCalls.push(String(url));
        // Fail re_b2 to verify partial failure does NOT stamp followups_cancelled_at on 100002
        return { ok: !String(url).includes('re_b2') };
      };
      const primary = await lookupAndMatchLeadId(mockSb, {
        email: 'repeat@example.com',
        userId: 'user-123',
        fetchImpl: fakeCancelFetch,
      });
      assert.equal(primary, '100001');
      assert.equal(cancelCalls.length, 4, 'must attempt cancellation across ALL matched rows');
      assert.deepEqual(syncedLeadIds, ['100001', '100002']);
      const p1 = updatedPatches.find((x) => x.id === '100001')?.patch;
      const p2 = updatedPatches.find((x) => x.id === '100002')?.patch;
      assert.ok(p1?.followups_cancelled_at, 'full cancel stamps followups_cancelled_at');
      assert.equal(p2?.followups_cancelled_at, undefined, 'partial cancel must NOT lock out retry');
    } finally {
      if (prevKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = prevKey;
    }

    // 5. runMetaOAuthCanary probes root-relative clubLogoUrl by resolving against siteOrigin
    const headUrls = [];
    const relFetch = async (url, opts) => {
      const s = String(url);
      if (opts?.method === 'HEAD') {
        headUrls.push(s);
        return { status: 200, ok: true };
      }
      if (s.includes('/auth/v1/authorize')) {
        return { status: 302, headers: new Map([['location', 'https://www.facebook.com/dialog/oauth?client_id=838993589254717&scope=email,public_profile']]) };
      }
      if (s.includes('facebook.com/dialog/oauth')) {
        return { status: 200, ok: true, headers: new Map([['facebook-api-version', 'v25.0']]), text: async () => '<html>Continue</html>' };
      }
      if (s.includes('/api/auth/signup-referral')) {
        return { status: 200, ok: true, json: async () => ({ referral: { kind: 'club', clubName: 'Kings Club', inviterName: 'Dan', clubNumber: '25450', clubLogoUrl: '/hub/club-arena/images/kings-club-logo.png' } }) };
      }
      if (/facebook-(data-deletion|deauthorize)$/.test(s)) return new Response('{}', { status: 400 });
      if (s.includes('/auth/signup')) {
        return { status: 200, ok: true, text: async () => '<html>Kings Club Dan</html>' };
      }
      if (s.includes('/i/ZG9YGMZ')) {
        return { status: 200, ok: true, text: async () => '<meta property="og:title" content="Kings Club"><meta property="og:image" content="https://smarter.poker/og.png">' };
      }
      return { status: 200, ok: true, text: async () => '<meta property="fb:app_id" content="838993589254717"><meta name="facebook-domain-verification" content="4biffukm6rd9wm7ogpjnepwrimua7c">' };
    };
    const relReport = await runMetaOAuthCanary({ fetchImpl: relFetch, probeInviteCode: 'ZG9YGMZ' });
    assert.equal(relReport.ok, true);
    assert.equal(relReport.checks.club_logoStatus, 200);
    assert.ok(headUrls.includes('https://smarter.poker/hub/club-arena/images/kings-club-logo.png'));
  });
});
