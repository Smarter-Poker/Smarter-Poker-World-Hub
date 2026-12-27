/**
 * META GROWTH, ATTRIBUTION, AUTH SECURITY & IAB HARDENING LAW SUITE (Phase 2 — Dec 19, 2026)
 *
 * Permanently locks down every Phase 2 Meta acquisition, security, and conversion fix:
 *  - Law 8:  First-party attribution (`sp_meta_attr`) & OAuth continuity (`sp_oauth_next`) cookies
 *            in `middleware.ts` survive cross-origin iOS WKWebView redirects.
 *  - Law 9:  `/api/meta/complete-registration` and `/api/meta/track-event` require verified
 *            Supabase Bearer JWTs (401 on unauth), derive userId/email strictly from the session,
 *            deduplicate atomically via `public.meta_conversion_receipts`, and reserve `Purchase`
 *            strictly for verified server-side Stripe settlement.
 *  - Law 10: High-intent post-signup activation triggers (`FirstHandPlayed`, `FirstDrillCompleted`,
 *            `FirstTriviaCompleted`, Stripe `StartTrial` & `Purchase`) are wired cleanly with
 *            deterministic `stripe_cs_<sessionId>` browser+server deduplication.
 *  - Law 11: Meta Lead Ads webhook (`/api/webhooks/meta-leads`) verifies `X-Hub-Signature-256`
 *            in constant time, persists only `email_sha256 -> leadgen_id` (zero raw email), and
 *            builds idempotent Resend abandoned-lead recovery emails.
 *  - Law 12: Graceful Meta OAuth error recovery, PostHog `$set_once` attribution, Connected
 *            Accounts (`ConnectedAccountsCard` with iframe top-window redirect & last-identity
 *            unlink guard), IAB Copy Link + returning-player shortcut, and shareable OG cards.
 *  - Law 13: Daily Meta OAuth + Graph API version + Pixel canary (`/api/cron/meta-oauth-canary`)
 *            registered in OpenClaw (never exceeding vercel.json's 16/16 cap) + Playwright E2E gate
 *            wired into `Required browser gates` without `--retries`.
 */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

import {
  META_ATTR_COOKIE_NAME,
  cookieDomainForHost,
  extractMetaAttrFromSearch,
  mergeMetaAttr,
  parseMetaAttrCookie,
  sanitizeOAuthNextPath,
  serializeMetaAttrCookie,
} from '../src/lib/meta/attributionCookie.mjs';
import {
  META_ACTIVATION_EVENTS,
  hashEmailForCrm,
  sendMetaPurchase,
} from '../src/lib/meta/conversionsApi.mjs';
import {
  buildLeadRecoveryEmail,
  buildLeadRecoverySignupUrl,
  extractLeadgenEvents,
  parseLeadFieldData,
  verifyMetaHubSignature256,
  verifyMetaWebhookChallenge,
} from '../src/lib/meta/leadAdsWebhook.mjs';
import {
  EXPECTED_META_APP_ID,
  EXPECTED_META_DOMAIN_TOKEN,
  RETIRED_ORPHAN_PIXEL_ID,
  parseGraphApiMajor,
  runMetaOAuthCanary,
} from '../src/lib/meta/oauthCanary.mjs';

describe('Law 8: First-Party Attribution & OAuth Continuity Cookies', () => {
  test('extractMetaAttrFromSearch, mergeMetaAttr, and cookieDomainForHost preserve Meta clicks across .smarter.poker', () => {
    assert.equal(cookieDomainForHost('smarter.poker'), '.smarter.poker');
    assert.equal(cookieDomainForHost('auth.smarter.poker'), '.smarter.poker');
    assert.equal(cookieDomainForHost('localhost'), undefined);
    assert.equal(cookieDomainForHost('evil-smarter.poker'), undefined);

    const first = extractMetaAttrFromSearch(
      '?utm_source=facebook&utm_medium=lead_ad&utm_campaign=gto_q4&fbclid=IwAR_click_one_12345',
      1797640000000
    );
    assert.equal(first.fbclid, 'IwAR_click_one_12345');
    assert.equal(first.utmSource, 'facebook');
    assert.equal(first.utmCampaign, 'gto_q4');

    const serialized = serializeMetaAttrCookie(first);
    const parsed = parseMetaAttrCookie(serialized);
    assert.deepEqual(parsed, first);

    const second = extractMetaAttrFromSearch('?lead_id=987654321&fbclid=IwAR_click_two_67890', 1797640050000);
    const merged = mergeMetaAttr(parsed, second);
    assert.equal(merged.utmSource, 'facebook', 'first-touch utmSource preserved');
    assert.equal(merged.utmCampaign, 'gto_q4', 'first-touch utmCampaign preserved');
    assert.equal(merged.fbclid, 'IwAR_click_two_67890', 'latest fbclid updated');
    assert.equal(merged.leadId, '987654321', 'leadId captured');

    assert.equal(sanitizeOAuthNextPath('/hub/club-arena?invite=ABC'), '/hub/club-arena?invite=ABC');
    assert.equal(sanitizeOAuthNextPath('//evil.example.com'), '');
    assert.equal(sanitizeOAuthNextPath('https://evil.example.com'), '');
    assert.equal(sanitizeOAuthNextPath('/foo\r\nSet-Cookie: x=1'), '');
  });

  test('middleware.ts attaches sp_meta_attr on document landings and paid academy redirects', () => {
    const mw = readFileSync('middleware.ts', 'utf8');
    assert.match(mw, /META_ATTR_COOKIE_NAME/);
    assert.match(mw, /attachMetaAttrCookie\(request,\s*NextResponse\.next\(\)\)/);
    assert.match(mw, /attachMetaAttrCookie\(request,\s*response\)/);
  });
});

describe('Law 9: Authenticated & Database-Idempotent Meta CAPI Routes', () => {
  test('CAPI routes require verified Bearer JWT, never trust spoofed userId/email, and enforce DB idempotency', () => {
    const regRoute = readFileSync('pages/api/meta/complete-registration.js', 'utf8');
    const trackRoute = readFileSync('pages/api/meta/track-event.js', 'utf8');
    const capiServer = readFileSync('src/lib/meta/capiServer.mjs', 'utf8');
    const migration = readFileSync(
      'supabase/migrations/20261219031500_meta_conversion_receipts_and_leads.sql',
      'utf8'
    );

    for (const [label, src] of [
      ['complete-registration.js', regRoute],
      ['track-event.js', trackRoute],
    ]) {
      assert.match(src, /resolveAuthenticatedCapiCaller\(req\)/, `${label} must verify caller JWT`);
      assert.match(src, /status\(401\)/, `${label} must reject unauthenticated callers with 401`);
      assert.match(src, /userId:\s*caller\.userId/, `${label} must use verified caller.userId`);
      assert.match(src, /email:\s*caller\.email/, `${label} must use verified caller.email`);
      assert.doesNotMatch(src, /userId:\s*body\.userId/, `${label} must never trust body.userId`);
      assert.doesNotMatch(src, /email:\s*body\.email/, `${label} must never trust body.email`);
      assert.match(src, /claimMetaConversionReceipt/, `${label} must claim atomic DB receipt`);
      assert.match(src, /lookupAndMatchLeadId/, `${label} must look up CRM lead_id`);
    }

    assert.doesNotMatch(
      trackRoute,
      /CLIENT_ALLOWED_EVENTS\s*=\s*new Set\(\[[^\]]*'Purchase'/,
      'Purchase must remain server-only (never directly forgeable by clients)'
    );
    assert.match(capiServer, /meta_conversion_receipts/);
    assert.match(capiServer, /meta_lead_ads_intake/);
    assert.match(capiServer, /META_ATTR_COOKIE_NAME/);

    // Migration locks down RLS & least-privilege grants
    assert.match(migration, /ALTER TABLE public\.meta_conversion_receipts ENABLE ROW LEVEL SECURITY/);
    assert.match(migration, /REVOKE ALL ON TABLE public\.meta_conversion_receipts FROM PUBLIC, anon, authenticated, service_role/);
    assert.match(migration, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.meta_conversion_receipts TO service_role/);
    assert.match(migration, /ALTER TABLE public\.meta_lead_ads_intake ENABLE ROW LEVEL SECURITY/);
    assert.match(migration, /REVOKE ALL ON TABLE public\.meta_lead_ads_intake FROM PUBLIC, anon, authenticated, service_role/);
    assert.match(migration, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.meta_lead_ads_intake TO service_role/);
  });

  test('sendMetaPurchase dispatches standard Purchase/StartTrial event with hashed user_data and value/currency', async () => {
    const prevToken = process.env.META_CAPI_TOKEN;
    process.env.META_CAPI_TOKEN = 'test_capi_token_p2';
    let captured;
    try {
      assert.ok(META_ACTIVATION_EVENTS.has('Purchase'));
      const res = await sendMetaPurchase(
        {
          eventName: 'Purchase',
          eventId: 'stripe_cs_cs_test_12345',
          userId: 'user-uuid-999',
          email: 'vip@example.com',
          leadId: '123456789',
          value: 19.99,
          currency: 'usd',
          customData: { content_type: 'vip_lifetime' },
        },
        async (url, init) => {
          captured = { url, body: JSON.parse(init.body) };
          return { ok: true, status: 200 };
        }
      );
      assert.equal(res.sent, true);
      const evt = captured.body.data[0];
      assert.equal(evt.event_name, 'Purchase');
      assert.equal(evt.event_id, 'stripe_cs_cs_test_12345');
      assert.equal(evt.custom_data.value, 19.99);
      assert.equal(evt.custom_data.currency, 'USD');
      assert.equal(evt.user_data.lead_id, '123456789');
      assert.equal(evt.user_data.em[0], hashEmailForCrm('vip@example.com'));
      assert.ok(!JSON.stringify(captured.body).includes('vip@example.com'));
    } finally {
      if (prevToken === undefined) delete process.env.META_CAPI_TOKEN;
      else process.env.META_CAPI_TOKEN = prevToken;
    }
  });
});

describe('Law 10: High-Intent Activation Milestones & Stripe Deduplication Wiring', () => {
  test('GTO Trainer, Daily Challenge, Felt Lab, Trivia, Diamond Store & Stripe Webhook wire all activation milestones', () => {
    const gto = readFileSync('src/hooks/useGTOTrainer.js', 'utf8');
    const daily = readFileSync('pages/hub/training/daily-challenge.js', 'utf8');
    const felt = readFileSync('src/components/training/academy/labs/FeltLabPracticeTable.jsx', 'utf8');
    const trivia = readFileSync('src/hooks/useServerGradedRun.js', 'utf8');
    const store = readFileSync('pages/hub/diamond-store.js', 'utf8');
    const stripe = readFileSync('pages/api/store/webhooks/stripe.js', 'utf8');
    const pixel = readFileSync('src/lib/meta/pixel.js', 'utf8');

    assert.match(gto, /eventName:\s*'FirstHandPlayed'/);
    assert.match(gto, /eventName:\s*'FirstDrillCompleted'/);
    assert.match(daily, /eventName:\s*'FirstDrillCompleted'/);
    assert.match(felt, /eventName:\s*'FirstHandPlayed'/);
    assert.match(trivia, /eventName:\s*'FirstTriviaCompleted'/);
    assert.match(store, /reportMetaPurchasePixel/);
    assert.match(stripe, /emitStripeMetaConversion/);
    assert.match(stripe, /eventId:\s*`stripe_cs_\$\{id\}`/);
    assert.match(stripe, /eventName:\s*'StartTrial'/);
    assert.match(stripe, /eventName:\s*'Purchase'/);
    // Purchase & StartTrial fire as Meta Standard Events (`fbq('track', ...)`)
    assert.match(pixel, /STANDARD_PIXEL_EVENTS/);
  });
});

describe('Law 11: Meta Lead Ads Webhook Signature, CRM Hash Storage & Instant Recovery Email', () => {
  test('verifyMetaHubSignature256 and verifyMetaWebhookChallenge fail closed on tampering or missing secrets', () => {
    const secret = 'meta_leads_secret_abc';
    const raw = Buffer.from(JSON.stringify({ object: 'page', entry: [] }), 'utf8');
    const validSig = 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex');

    assert.equal(verifyMetaHubSignature256(raw, validSig, secret).ok, true);
    assert.equal(verifyMetaHubSignature256(raw, 'sha256=' + '0'.repeat(64), secret).ok, false);
    assert.equal(verifyMetaHubSignature256(raw, '', secret).ok, false);
    assert.equal(verifyMetaHubSignature256(raw, validSig, '').ok, false);

    assert.deepEqual(
      verifyMetaWebhookChallenge({ 'hub.mode': 'subscribe', 'hub.verify_token': 'tok123', 'hub.challenge': 'ch_999' }, 'tok123'),
      { ok: true, status: 200, challenge: 'ch_999' }
    );
    assert.equal(
      verifyMetaWebhookChallenge({ 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': 'ch_999' }, 'tok123').status,
      403
    );
    assert.equal(
      verifyMetaWebhookChallenge({ 'hub.mode': 'subscribe', 'hub.verify_token': 'tok123', 'hub.challenge': 'ch_999' }, '').status,
      503
    );
  });

  test('Lead parsing, CRM email hashing, and instant recovery email builder produce valid idempotent payloads', () => {
    const events = extractLeadgenEvents({
      entry: [
        {
          changes: [
            {
              field: 'leadgen',
              value: {
                leadgen_id: '4455667788',
                page_id: '1426450423895828',
                form_id: '99887766',
                field_data: [
                  { name: 'email', values: ['  PokerPro@Example.COM '] },
                  { name: 'full_name', values: ['Alex Rivera'] },
                ],
              },
            },
          ],
        },
      ],
    });
    assert.equal(events.length, 1);
    const fields = parseLeadFieldData(events[0].fieldData);
    assert.equal(fields.email, 'PokerPro@Example.COM');
    assert.equal(fields.firstName, 'Alex');

    const url = buildLeadRecoverySignupUrl({ leadgenId: '4455667788', email: fields.email });
    assert.match(url, /^https:\/\/smarter\.poker\/auth\/signup\?/);
    assert.match(url, /utm_source=facebook/);
    assert.match(url, /lead_id=4455667788/);

    const mail = buildLeadRecoveryEmail({
      firstName: fields.firstName,
      email: fields.email,
      leadgenId: '4455667788',
    });
    assert.equal(mail.idempotencyKey, 'meta-lead-welcome-4455667788');
    assert.equal(mail.emailSha256, hashEmailForCrm('pokerpro@example.com'));
    assert.ok(mail.html.includes('Create My Free Account'));

    const routeSrc = readFileSync('pages/api/webhooks/meta-leads.js', 'utf8');
    assert.match(routeSrc, /bodyParser:\s*false/);
    assert.match(routeSrc, /verifyMetaHubSignature256/);
    assert.match(routeSrc, /sendTransactionalEmail/);
    assert.match(routeSrc, /email_sha256/);
  });
});

describe('Law 12: OAuth Error Recovery, PostHog $set_once, Connected Accounts, IAB Polish & OG Tags', () => {
  test('OAuth recovery, PostHog $set_once, ConnectedAccountsCard, IAB Copy Link, and shareable OG routes are wired', () => {
    const callback = readFileSync('pages/auth/callback.js', 'utf8');
    const signup = readFileSync('pages/auth/signup.js', 'utf8');
    const login = readFileSync('pages/auth/login.js', 'utf8');
    const analytics = readFileSync('src/lib/analytics.js', 'utf8');
    const compReg = readFileSync('src/lib/meta/completeRegistration.js', 'utf8');
    const connected = readFileSync('src/components/settings/ConnectedAccountsCard.js', 'utf8');
    const settings = readFileSync('pages/hub/settings.js', 'utf8');

    // Graceful OAuth error recovery + deep-link cookie fallback
    assert.match(callback, /data-testid="oauth-error-recovery"/);
    assert.match(callback, /OAUTH_ERROR/);
    assert.match(callback, /readAndClearOAuthNextCookie/);
    assert.match(callback, /authMethod:\s*oauthProvider/);

    // PostHog $set_once
    assert.match(analytics, /setOnceProperties/);
    assert.match(analytics, /OAUTH_ERROR:\s*'oauth_error'/);
    assert.match(compReg, /buildPosthogSetOnceProperties/);
    assert.match(compReg, /Authorization:\s*`Bearer \$\{token\}`/);
    assert.match(compReg, /isMessengerIAB/);

    // Connected Accounts card with iframe top-window redirect, scope dedupe, and last-identity guard
    assert.match(connected, /linkIdentity/);
    assert.match(connected, /unlinkIdentity/);
    assert.match(connected, /FACEBOOK_OAUTH_SCOPES/);
    assert.match(connected, /googleBlockedInAppMessage/);
    assert.match(connected, /identities\.length\s*<=\s*1/);
    assert.match(connected, /window\.top\.location\.assign/);
    assert.doesNotMatch(connected, /—/, 'No em dashes in ConnectedAccountsCard');
    assert.match(settings, /ConnectedAccountsCard/);

    // Signup & Login IAB Copy Link + returning-player shortcut + alternate-email escape + email pre-fill
    assert.match(signup, /data-testid="copy-signup-link-btn"/);
    assert.match(signup, /data-testid="signup-iab-returning-shortcut"/);
    assert.match(signup, /data-testid="signup-social-switch-account"/);
    assert.match(signup, /persistOAuthNextCookie/);
    assert.match(signup, /ogDescription=/);
    assert.match(login, /data-testid="copy-login-link-btn"/);
    assert.match(login, /persistOAuthNextCookie/);
    assert.match(login, /property="og:image:alt"/);
    assert.doesNotMatch(login, /<style\b/i, 'login.js must keep zero <style> tags');

    // Shareable OG tag audit
    assert.match(readFileSync('pages/i/[code].js', 'utf8'), /property="og:image:alt"/);
    assert.match(readFileSync('pages/r/[code].js', 'utf8'), /property="og:image:alt"/);
    assert.match(readFileSync('pages/club-invite/[token].js', 'utf8'), /ogDescription="/);
    assert.match(readFileSync('pages/data-deletion.js', 'utf8'), /ogDescription="/);
  });
});

describe('Law 13: Daily Meta OAuth Canary (OpenClaw) & Playwright E2E Gate', () => {
  test('runMetaOAuthCanary detects healthy state, App not active errors, retired pixel, and Graph API version drift', async () => {
    assert.equal(parseGraphApiMajor('v25.0'), 25);
    assert.equal(parseGraphApiMajor('v22.0'), 22);
    assert.equal(parseGraphApiMajor('invalid'), null);

    const healthyFetch = async (url) => {
      if (url.includes('/auth/v1/authorize')) {
        return {
          status: 302,
          headers: new Headers({
            location: `https://www.facebook.com/dialog/oauth?client_id=${EXPECTED_META_APP_ID}&scope=email+public_profile&state=test`,
          }),
        };
      }
      if (url.includes('facebook.com/dialog/oauth')) {
        return {
          status: 200,
          ok: true,
          headers: new Headers({ 'facebook-api-version': 'v25.0' }),
          text: async () => '<title>Log into Facebook</title>',
        };
      }
      if (/facebook-(data-deletion|deauthorize)$/.test(url)) return new Response('{}', { status: 400 });
      if (url.endsWith('/data-deletion')) {
        return { status: 200, ok: true, headers: new Headers(), text: async () => '<h1>Data Deletion</h1>' };
      }
      return {
        status: 200,
        ok: true,
        headers: new Headers(),
        text: async () =>
          `<meta property="fb:app_id" content="${EXPECTED_META_APP_ID}"/><meta name="facebook-domain-verification" content="${EXPECTED_META_DOMAIN_TOKEN}"/>`,
      };
    };

    const okRes = await runMetaOAuthCanary({ fetchImpl: healthyFetch });
    assert.equal(okRes.ok, true);
    assert.deepEqual(okRes.failures, []);
    assert.deepEqual(okRes.warnings, []);
    assert.equal(okRes.graphApiVersion, 'v25.0');

    // Production on 2026-12-25: the page answers 200 and the callback behind it 503.
    const noSecret = await runMetaOAuthCanary({
      fetchImpl: async (url, init) => (/facebook-data-deletion$/.test(url) ? new Response('{}', { status: 503 }) : healthyFetch(url, init)),
    });
    assert.equal(noSecret.checks.dataDeletionStatus, 200);
    assert.deepEqual(noSecret.failures, ['data_deletion_callback_cannot_check_signatures']);

    const brokenFetch = async (url) => {
      if (url.includes('/auth/v1/authorize')) {
        return {
          status: 302,
          headers: new Headers({
            location: `https://www.facebook.com/dialog/oauth?client_id=${EXPECTED_META_APP_ID}&scope=email+public_profile`,
          }),
        };
      }
      if (url.includes('facebook.com/dialog/oauth')) {
        return {
          status: 200,
          ok: true,
          headers: new Headers({ 'facebook-api-version': 'v21.0' }),
          text: async () => 'App not active. This app is not accessible right now.',
        };
      }
      if (/facebook-(data-deletion|deauthorize)$/.test(url)) return new Response('{}', { status: 400 });
      if (url.endsWith('/data-deletion')) {
        return { status: 500, ok: false, headers: new Headers(), text: async () => '' };
      }
      return {
        status: 200,
        ok: true,
        headers: new Headers(),
        text: async () => `fbq('init','${RETIRED_ORPHAN_PIXEL_ID}')`,
      };
    };

    const badRes = await runMetaOAuthCanary({ fetchImpl: brokenFetch });
    assert.equal(badRes.ok, false);
    assert.ok(badRes.failures.includes('meta_app_not_active_error_detected'));
    assert.ok(badRes.failures.includes('retired_orphan_pixel_id_present_on_homepage'));
    assert.ok(badRes.failures.includes('data_deletion_http_500'));
    assert.ok(badRes.warnings.some((w) => w.includes('graph_api_version_drifted:v21.0')));
  });

  test('Canary is registered in OpenClaw (vercel.json stays at 16/16) and Playwright E2E is wired into Required browser gates without --retries', () => {
    const cronRoute = readFileSync('pages/api/cron/meta-oauth-canary.js', 'utf8');
    const dispatcher = readFileSync('scripts/openclaw-cron-dispatcher.py', 'utf8');
    const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
    const e2eWorkflow = readFileSync('.github/workflows/global-footer-e2e.yml', 'utf8');
    const pwConfig = readFileSync('playwright.config.ts', 'utf8');

    assert.match(cronRoute, /validateCronAuth/);
    assert.match(cronRoute, /withCronHealth\('meta-oauth-canary'/);
    assert.match(cronRoute, /recordOperationalAlerts/);
    assert.match(dispatcher, /'\/api\/cron\/meta-oauth-canary'/);
    assert.ok((vercel.crons || []).length <= 16, 'vercel.json crons must not exceed 16/16 cap');
    assert.match(pwConfig, /name:\s*'meta-growth-chromium'/);
    assert.match(e2eWorkflow, /e2e\/meta-growth-hardening\.spec\.ts --project=meta-growth-chromium --workers=1/);
    assert.doesNotMatch(
      e2eWorkflow,
      /meta-growth-hardening\.spec\.ts[^\n]*--retries/,
      'Required browser gates must never pass --retries on CLI'
    );
  });
});
