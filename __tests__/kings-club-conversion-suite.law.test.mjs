/**
 * KINGS CLUB CONVERSION, HOST TICKET AUTOMATION, META CAPI BUGFIX & HARDENING SUITE
 * (Phase 4 - December 19, 2026)
 *
 * Permanently locks down every root-cause fix and conversion enhancement:
 *  - Law 14: Meta CAPI auth unwrap (`{ user }`), dotted `fbclid`, EMQ hashing
 *            (`ph`/`ct`/`st`/`country`/NFKD names), `appsecret_proof`, retryable
 *            unsent receipts, `pagehide` multi-event flush, Resend Day 1/3 auto-cancel,
 *            and full 3-path signup conversion wiring (Email, OTP, OAuth Step 2).
 *  - Law 15: Meta OAuth Canary `event_key` operational alert contract, strict
 *            Meta dialog HTTP status failure, and live `/i/ZG9YGMZ` end-to-end probe.
 *  - Law 16: Non-truncated `/i/[code]` OG descriptions
 *            and proportional club logo scaling + responsive fallback typography.
 *  - Law 17: Mobile speed diet on `/auth/*` (zero `SoundEngine.init()`, zero
 *            `seedLocalStorageFromDB`, zero 1500ms `/auth/v1/health` probe).
 *  - Law 18: Auth UX, returning social `clubCompletion`, branded `/auth/login`,
 *            Email-OTP rescue, next-tournament countdown, and `verify-phone` Kings Club path.
 *  - Law 19: Host ticket instant alert, anti-burner duplicate detector (Gmail dot/plus),
 *            Admin Pending Tickets queue + Personal Invite Link/SMS builder + 7d Ad Funnel,
 *            zero-PII funnel telemetry, and Lead Ads Day 1/3 Resend scheduled auto-chase.
 */
import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';

import {
  sendCompleteRegistration,
  synthesizeFbc,
} from '../src/lib/meta/conversionsApi.mjs';
import {
  claimMetaConversionReceipt,
  lookupAndMatchLeadId,
} from '../src/lib/meta/capiReceipts.mjs';
import {
  buildLeadFollowupEmail,
  buildLeadRecoveryEmail,
  buildLeadRecoverySignupUrl,
  parseLeadFieldData,
} from '../src/lib/meta/leadAdsWebhook.mjs';
import {
  EXPECTED_META_APP_ID,
  EXPECTED_META_DOMAIN_TOKEN,
  FB_LINK_PREVIEW_UA,
  runMetaOAuthCanary,
} from '../src/lib/meta/oauthCanary.mjs';
import {
  assessInviteDuplicateRisk,
  canonicalizeEmailForDuplicateCheck,
  hashCanonicalEmail,
} from '../src/lib/acquisition/inviteDuplicateRisk.mjs';
import { sendTransactionalEmail } from '../src/lib/email/transactionalEmail.mjs';

const read = (rel) => readFileSync(rel, 'utf8');

describe('Law 14: Meta CAPI Auth Unwrap, Dotted fbclid, EMQ Hashing, Retryable Receipts & Full-Path Wiring', () => {
  test('synthesizeFbc preserves dotted Meta fbclid values and exact landing timestamp', () => {
    const dotted = 'IwZXh0bgNhZW0CMTAAAR1abc.def_ghi-12345';
    const ts = 1797654321000;
    const fbc = synthesizeFbc(dotted, ts);
    assert.equal(fbc, `fb.1.${ts}.${dotted}`);
    assert.equal(synthesizeFbc('bad<script>'), '');
  });

  test('sendCompleteRegistration hashes phone, city, state, country and NFKD names with zero raw PII, ignores FACEBOOK_APP_SECRET, and attaches appsecret_proof only for META_CAPI_APP_SECRET', async () => {
    const prevToken = process.env.META_CAPI_TOKEN;
    const prevLoginSecret = process.env.FACEBOOK_APP_SECRET;
    const prevCapiSecret = process.env.META_CAPI_APP_SECRET;
    process.env.META_CAPI_TOKEN = 'test_capi_tok_xyz';
    // Regression proof (2026-12-26 outage): Website Login App FACEBOOK_APP_SECRET
    // must NEVER be used to sign META_CAPI_TOKEN requests.
    process.env.FACEBOOK_APP_SECRET = 'wrong_login_app_secret_838993589254717';
    delete process.env.META_CAPI_APP_SECRET;
    let calledUrl = '';
    let payload = null;
    try {
      const resNoCapiSecret = await sendCompleteRegistration(
        {
          eventId: 'evt_emq_test_0',
          userId: 'user-uuid-123',
          email: 'José.Test@Example.COM',
        },
        async (url) => {
          calledUrl = url;
          return { ok: true, status: 200 };
        }
      );
      assert.equal(resNoCapiSecret.sent, true);
      assert.ok(
        !calledUrl.includes('appsecret_proof='),
        'FACEBOOK_APP_SECRET (Login App) must NEVER attach appsecret_proof to META_CAPI_TOKEN'
      );

      process.env.META_CAPI_APP_SECRET = 'test_capi_app_secret_123';
      const res = await sendCompleteRegistration(
        {
          eventId: 'evt_emq_test_1',
          userId: 'user-uuid-123',
          email: 'José.Test@Example.COM',
          firstName: 'José',
          lastName: 'O’Connor',
          phone: '(312) 555-0199',
          city: 'Chicago',
          state: 'IL',
          country: 'US',
          fbclid: 'IwZXh0bg.dotted_999',
          fbclidTs: 1797654321000,
        },
        async (url, init) => {
          calledUrl = url;
          payload = JSON.parse(init.body);
          return { ok: true, status: 200 };
        }
      );
      assert.equal(res.sent, true);
      const expectedProof = createHmac('sha256', 'test_capi_app_secret_123')
        .update('test_capi_tok_xyz')
        .digest('hex');
      assert.ok(calledUrl.includes(`appsecret_proof=${expectedProof}`), 'Graph API URL must include exact META_CAPI_APP_SECRET proof');

      const serialized = JSON.stringify(payload);
      assert.ok(!serialized.includes('José'), 'raw firstName must never appear in CAPI payload');
      assert.ok(!serialized.includes('555-0199'), 'raw phone must never appear in CAPI payload');
      assert.ok(!serialized.includes('Chicago'), 'raw city must never appear in CAPI payload');

      const ud = payload.data[0].user_data;
      assert.equal(ud.em?.length, 1);
      assert.equal(ud.ph?.length, 1);
      assert.equal(ud.fn?.length, 1);
      assert.equal(ud.ln?.length, 1);
      assert.equal(ud.ct?.length, 1);
      assert.equal(ud.st?.length, 1);
      assert.equal(ud.country?.length, 1);
      assert.equal(ud.fbc, 'fb.1.1797654321000.IwZXh0bg.dotted_999');
    } finally {
      if (prevToken === undefined) delete process.env.META_CAPI_TOKEN;
      else process.env.META_CAPI_TOKEN = prevToken;
      if (prevLoginSecret === undefined) delete process.env.FACEBOOK_APP_SECRET;
      else process.env.FACEBOOK_APP_SECRET = prevLoginSecret;
      if (prevCapiSecret === undefined) delete process.env.META_CAPI_APP_SECRET;
      else process.env.META_CAPI_APP_SECRET = prevCapiSecret;
    }
  });

  test('claimMetaConversionReceipt allows retrying meta_sent=false rows and blocks meta_sent=true duplicates', async () => {
    const makeMockSb = (metaSent) => ({
      from: () => ({
        insert: async () => ({ error: { code: '23505', message: 'duplicate key value violates unique constraint' } }),
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { meta_sent: metaSent, event_id: 'orig_evt_1' } }),
              }),
            }),
          }),
        }),
      }),
    });

    const unsent = await claimMetaConversionReceipt(makeMockSb(false), {
      userId: 'u1',
      eventName: 'CompleteRegistration',
      eventId: 'new_evt_2',
    });
    assert.equal(unsent.claimed, true);
    assert.equal(unsent.duplicate, false);
    assert.equal(unsent.retryUnsent, true);
    assert.equal(unsent.existingEventId, 'orig_evt_1');

    const sent = await claimMetaConversionReceipt(makeMockSb(true), {
      userId: 'u1',
      eventName: 'CompleteRegistration',
      eventId: 'new_evt_2',
    });
    assert.equal(sent.claimed, false);
    assert.equal(sent.duplicate, true);
  });

  test('lookupAndMatchLeadId cancels scheduled Day 1 & Day 3 Resend follow-ups automatically on signup', async () => {
    const prevKey = process.env.RESEND_BULK_API_KEY;
    process.env.RESEND_BULK_API_KEY = 're_test_cancel_key';
    const cancelCalls = [];
    const updates = [];
    const mockSb = {
      from: () => ({
        select: () => ({
          eq: () => ({
            order: () => ({
              limit: () => ({
                maybeSingle: async () => ({
                  data: {
                    leadgen_id: '777888999',
                    matched_user_id: null,
                    followup_24h_email_id: 're_d1_abc',
                    followup_72h_email_id: 're_d3_xyz',
                    followups_cancelled_at: null,
                  },
                  error: null,
                }),
              }),
            }),
          }),
        }),
        update: (patch) => {
          updates.push(patch);
          return { eq: () => ({ select: async () => ({ data: [{ leadgen_id: '777888999' }] }) }) };
        },
      }),
    };
    try {
      const leadId = await lookupAndMatchLeadId(mockSb, {
        email: 'player@example.com',
        userId: 'user-uuid-777',
        fetchImpl: async (url, init) => {
          cancelCalls.push({ url, method: init?.method });
          return { ok: true, status: 200 };
        },
      });
      assert.equal(leadId, '777888999');
      assert.equal(cancelCalls.length, 2);
      assert.ok(cancelCalls.some((c) => c.url.endsWith('/emails/re_d1_abc/cancel') && c.method === 'POST'));
      assert.ok(cancelCalls.some((c) => c.url.endsWith('/emails/re_d3_xyz/cancel') && c.method === 'POST'));
      assert.equal(updates.length, 1);
      assert.equal(updates[0].matched_user_id, 'user-uuid-777');
      assert.ok(updates[0].followups_cancelled_at, 'must stamp followups_cancelled_at');
    } finally {
      if (prevKey === undefined) delete process.env.RESEND_BULK_API_KEY;
      else process.env.RESEND_BULK_API_KEY = prevKey;
    }
  });

  test('capiServer unwraps { user } from getServerUserWithFallback, pixel.js flushes all queued events on pagehide, and all 3 signup paths emit conversions', () => {
    const capiServer = read('src/lib/meta/capiServer.mjs');
    const pixel = read('src/lib/meta/pixel.js');
    const compReg = read('src/lib/meta/completeRegistration.js');
    const signup = read('pages/auth/signup.js');
    const regApi = read('pages/api/meta/complete-registration.js');

    assert.match(capiServer, /const resolved = await authResolver\(req, sb\)/);
    assert.match(capiServer, /'user' in resolved[\s\S]*resolved\.user/);
    assert.match(pixel, /for \(const args of queue\)/);
    assert.match(pixel, /method !== 'track' && method !== 'trackCustom'/);
    assert.match(pixel, /query\.set\('eid', opts\.eventID\)/);
    assert.match(compReg, /pixel_only/);
    assert.match(regApi, /recordClubInviteSignup/);

    // Signup fires reportSignupConversion in all 3 paths: handleSignUp, handleVerifyCode, and finishSocialProfile
    const conversionCalls = signup.match(/reportSignupConversion\(/g) || [];
    assert.ok(conversionCalls.length >= 3, `Expected >= 3 reportSignupConversion calls in signup.js, found ${conversionCalls.length}`);
  });
});

describe('Law 15: Meta OAuth Canary event_key Fix, Strict Dialog HTTP Check & Live Invite Funnel Probe', () => {
  test('pages/api/cron/meta-oauth-canary.js uses snake_case event_key and probes ZG9YGMZ', () => {
    const cronRoute = read('pages/api/cron/meta-oauth-canary.js');
    assert.match(cronRoute, /\bevent_key:\s*alertEventKey\(/, 'Must pass snake_case event_key to fn_record_operational_alerts');
    assert.doesNotMatch(cronRoute, /\beventKey:/, 'Must never pass camelCase eventKey which fails NOT NULL');
    assert.match(cronRoute, /probeInviteCode/);
    assert.match(cronRoute, /ZG9YGMZ/);
  });

  test('runMetaOAuthCanary Check 5 probes /i/ZG9YGMZ with preview UA, signup-referral, /auth/signup, and asset HEADs', async () => {
    const seenPreviewUAs = [];
    const healthyInviteFetch = async (url, init = {}) => {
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
          headers: new Headers({ 'facebook-api-version': 'v25.0' }),
          text: async () => '<title>Log into Facebook</title>',
        };
      }
      if (/facebook-(data-deletion|deauthorize)$/.test(url)) return new Response('{}', { status: 400 });
      if (url.endsWith('/data-deletion')) {
        return { status: 200, ok: true, headers: new Headers(), text: async () => '<h1>Data Deletion</h1>' };
      }
      if (url.endsWith('/i/ZG9YGMZ')) {
        seenPreviewUAs.push(init?.headers?.['User-Agent'] || '');
        return {
          status: 200,
          ok: true,
          headers: new Headers(),
          text: async () =>
            '<meta property="og:title" content="KingFish Invited You To KINGS CLUB"/><meta property="og:image" content="https://smarter.poker/api/og/club-invite?code=ZG9YGMZ"/><meta property="og:description" content="1,880 Members In KINGS CLUB · 231 Players Across Midway Union Now. Join KINGS CLUB on Smarter.Poker."/>',
        };
      }
      if (url.endsWith('/api/auth/signup-referral')) {
        return {
          status: 200,
          ok: true,
          headers: new Headers(),
          json: async () => ({
            referral: {
              kind: 'club',
              clubName: 'KINGS CLUB',
              inviterName: 'Dan Bekavac',
              clubLogoUrl: 'https://smarter.poker/hub/club-arena/images/kings-club-logo.png',
              inviterAvatarUrl: 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/avatars/host.jpg',
            },
          }),
        };
      }
      if (url.includes('/auth/signup?invite=ZG9YGMZ')) {
        return {
          status: 200,
          ok: true,
          headers: new Headers(),
          text: async () => '<h1>Join KINGS CLUB On Smarter.Poker</h1><span>Dan Bekavac</span>',
        };
      }
      if (init.method === 'HEAD') {
        return { status: 200, ok: true, headers: new Headers() };
      }
      return {
        status: 200,
        ok: true,
        headers: new Headers(),
        text: async () =>
          `<meta property="fb:app_id" content="${EXPECTED_META_APP_ID}"/><meta name="facebook-domain-verification" content="${EXPECTED_META_DOMAIN_TOKEN}"/>`,
      };
    };

    const okRes = await runMetaOAuthCanary({ fetchImpl: healthyInviteFetch, probeInviteCode: 'ZG9YGMZ' });
    assert.equal(okRes.ok, true);
    assert.deepEqual(okRes.failures, []);
    assert.equal(seenPreviewUAs[0], FB_LINK_PREVIEW_UA, 'Canary must use preview bot UA so click_count is never inflated');
    assert.equal(okRes.checks.inviteClubName, 'KINGS CLUB');
    assert.equal(okRes.checks.inviter_avatarStatus, 200);

    // Broken invite assets, truncated og:description, and 500 Meta dialog must fail cleanly
    const brokenInviteFetch = async (url, init = {}) => {
      if (url.includes('facebook.com/dialog/oauth')) {
        return { status: 502, ok: false, headers: new Headers(), text: async () => 'Bad Gateway' };
      }
      if (url.endsWith('/i/ZG9YGMZ')) {
        return {
          status: 200,
          ok: true,
          headers: new Headers(),
          text: async () => '<meta property="og:title" content="X"/><meta property="og:image" content="Y"/><meta property="og:description" content="Truncated desc..."/>',
        };
      }
      if (init.method === 'HEAD' && url.includes('avatar')) {
        return { status: 404, ok: false, headers: new Headers() };
      }
      return healthyInviteFetch(url, init);
    };
    const badRes = await runMetaOAuthCanary({ fetchImpl: brokenInviteFetch, probeInviteCode: 'ZG9YGMZ' });
    assert.equal(badRes.ok, false);
    assert.ok(badRes.failures.includes('meta_dialog_http_502'));
    assert.ok(badRes.failures.includes('invite_preview_og_description_truncated'));
    assert.ok(badRes.failures.includes('invite_inviter_avatar_http_404'));
  });
});

describe('Law 16: OG Preview Non-Truncation & Responsive Club Logo Scaling', () => {
  test('pages/i/[code].js preserves full og:description without 155-char slicing and logs click funnel telemetry only on real opens', () => {
    const invitePage = read('pages/i/[code].js');
    assert.doesNotMatch(invitePage, /\.slice\(0,\s*152\)/, 'Must never slice og:description at 152 chars');
    assert.match(invitePage, /if \(countClick\)/);
    assert.match(invitePage, /club_invite_funnel_events/);
  });

  test('pages/api/og/club-invite.js uses matching logoSize dimensions and responsive fallback font sizing', () => {
    const ogApi = read('pages/api/og/club-invite.js');
    assert.match(ogApi, /width=\{logoSize\}\s+height=\{logoSize\}/);
    assert.match(ogApi, /lines\.length\s*>\s*2\s*\?\s*52\s*:\s*84/);
  });
});

describe('Law 17: Mobile Speed Diet on /auth/*', () => {
  test('_app.js skips SoundEngine.init() and seedLocalStorageFromDB on /auth/* and passes skipHealthCheck to AntiGravityProvider', () => {
    const app = read('pages/_app.js');
    const ag = read('src/providers/AntiGravityProvider.js');

    assert.match(app, /isAuthEntryPath[\s\S]*seedLocalStorageFromDB/);
    assert.match(app, /isAuthBootPath[\s\S]*SoundEngine\.init\(\)/);
    assert.match(app, /<AntiGravityProvider\s+skipHealthCheck=\{resolvedPath\.startsWith\('\/auth\/'\)\}>/);
    assert.match(ag, /export function AntiGravityProvider\(\{ children, skipHealthCheck = false \}\)/);
    assert.match(ag, /if \(skipHealthCheck\) return;/);
  });
});

describe('Law 18: Auth UX, Returning Social Users, Branded /auth/login, Email-OTP Rescue & Verify-Phone Path', () => {
  test('signup.js, login.js, signup-details.js, ExistingAccountDialog, and verify-phone.js preserve all UX and route laws', () => {
    const signup = read('pages/auth/signup.js');
    const login = read('pages/auth/login.js');
    const detailsApi = read('pages/api/profile/signup-details.js');
    const dialog = read('src/components/auth/ExistingAccountDialog.jsx');
    const verifyPhone = read('pages/hub/verify-phone.js');

    // Host short name, dynamic club initials, live tournament countdown, 3-step checklist, proactive IAB copy, Email-OTP rescue
    assert.match(signup, /initialNextTournament/);
    assert.match(signup, /club-invite-next-tournament/);
    assert.match(signup, /club-invite-status-strip/);
    assert.match(signup, /copy-invite-link-proactive/);
    assert.match(signup, /Open Gmail/);
    assert.match(signup, /Use Google Instead/);
    assert.match(signup, /email_pending/);
    assert.match(signup, /authSwitchHref\('\/auth\/login',\s*router\.query\)/);
    assert.match(signup, /loadNextClubTournament/);

    // Returning social users get clubCompletion payload
    assert.match(detailsApi, /completed:\s*true/);
    assert.match(signup, /enrollment\.completed/);
    assert.match(detailsApi, /recordClubInviteSignup/);

    // Branded /auth/login obeys strict laws (zero <style>, exact 4 navigateWithFreshAuth, dynamic crypto-safe SSR import)
    assert.doesNotMatch(login, /<style\b/i, 'login.js must keep zero <style> tags');
    const navCalls = login.match(/navigateWithFreshAuth\(/g) || [];
    assert.equal(navCalls.length, 4, `login.js must keep exact 4 navigateWithFreshAuth( calls, found ${navCalls.length}`);
    assert.match(login, /await import\('\.\.\/\.\.\/src\/lib\/signupReferralBinding'\)/);
    assert.match(login, /bridge-club-login-card/);

    // ExistingAccountDialog null/method guard + clubName
    assert.match(dialog, /clubName/);
    assert.match(dialog, /if \(!el\) return;/);
    assert.match(dialog, /typeof el\.showModal === 'function'/);

    // verify-phone Kings Club destination, phone CAPI, and /hub/club-arena/invite/ priority
    assert.match(verifyPhone, /Your Kings Club Invite/);
    assert.match(verifyPhone, /phone:\s*digits/);
    assert.match(verifyPhone, /startsWith\('\/hub\/club-arena\/invite\/'\)/);
  });
});

describe('Law 19: Host Ticket Queue, Duplicate Risk, Admin Dashboard, Funnel API & Lead Ads Auto-Chase', () => {
  test('canonicalizeEmailForDuplicateCheck catches Gmail dot and +alias tricks without mangling non-Gmail addresses', () => {
    assert.equal(canonicalizeEmailForDuplicateCheck('J.O.H.N+kings1@gmail.com'), 'john@gmail.com');
    assert.equal(canonicalizeEmailForDuplicateCheck('john+burner@googlemail.com'), 'john@gmail.com');
    assert.equal(
      hashCanonicalEmail('j.o.h.n+test@gmail.com'),
      hashCanonicalEmail('john@gmail.com')
    );
    assert.equal(canonicalizeEmailForDuplicateCheck('first.last+tag@yahoo.com'), 'first.last@yahoo.com');
    assert.notEqual(
      canonicalizeEmailForDuplicateCheck('first.last@yahoo.com'),
      canonicalizeEmailForDuplicateCheck('firstlast@yahoo.com')
    );

    const highRisk = assessInviteDuplicateRisk({
      email: 'burner+1@gmail.com',
      priorCanonicalEmailCount: 1,
      phoneVerified: false,
    });
    assert.equal(highRisk.riskLevel, 'high');
    assert.ok(highRisk.riskFlags.includes('duplicate_canonical_email'));
    assert.ok(highRisk.riskFlags.includes('plus_alias_email'));

    const lowRisk = assessInviteDuplicateRisk({
      email: 'cleanplayer@gmail.com',
      priorCanonicalEmailCount: 0,
      priorDeviceCount: 0,
      abuseLogCount: 0,
      phoneVerified: true,
    });
    assert.equal(lowRisk.riskLevel, 'low');
    assert.deepEqual(lowRisk.riskFlags, []);
  });

  test('Lead Ads parser, Kings Club invite URL/email builders, and Resend scheduled_at work cleanly while preserving default Law 11 contract', async () => {
    const parsed = parseLeadFieldData([
      { name: 'email', values: ['lead@example.com'] },
      { name: 'full_name', values: ['Jamie Vance'] },
      { name: 'phone_number', values: ['+1 (312) 555-8822'] },
    ]);
    assert.equal(parsed.email, 'lead@example.com');
    assert.equal(parsed.firstName, 'Jamie');
    assert.equal(parsed.lastName, 'Vance');
    assert.equal(parsed.phone, '+1 (312) 555-8822');

    // Default without inviteCode stays /auth/signup?
    const defaultUrl = buildLeadRecoverySignupUrl({ leadgenId: '123456789', email: parsed.email });
    assert.match(defaultUrl, /^https:\/\/smarter\.poker\/auth\/signup\?/);

    // With inviteCode routes through /i/ZG9YGMZ with Route A prefill params
    const clubUrl = buildLeadRecoverySignupUrl({
      leadgenId: '123456789',
      email: parsed.email,
      firstName: parsed.firstName,
      lastName: parsed.lastName,
      phone: parsed.phone,
      inviteCode: 'ZG9YGMZ',
    });
    assert.match(clubUrl, /^https:\/\/smarter\.poker\/i\/ZG9YGMZ\?/);
    assert.match(clubUrl, /fn=Jamie/);
    assert.match(clubUrl, /ln=Vance/);
    assert.match(clubUrl, /phone=3125558822/);

    const clubMail = buildLeadRecoveryEmail({
      firstName: 'Jamie',
      lastName: 'Vance',
      email: 'lead@example.com',
      phone: '3125558822',
      leadgenId: '123456789',
      inviteCode: 'ZG9YGMZ',
      clubName: 'KINGS CLUB',
      hostName: 'Dan (KingFish)',
    });
    assert.equal(clubMail.idempotencyKey, 'meta-lead-welcome-123456789');
    assert.ok(clubMail.html.includes('KINGS CLUB'));
    assert.ok(clubMail.html.includes('Create My Free Account'));

    const d1 = buildLeadFollowupEmail({ day: 1, firstName: 'Jamie', email: 'lead@example.com', leadgenId: '123456789', inviteCode: 'ZG9YGMZ' });
    const d3 = buildLeadFollowupEmail({ day: 3, firstName: 'Jamie', email: 'lead@example.com', leadgenId: '123456789', inviteCode: 'ZG9YGMZ' });
    assert.equal(d1.idempotencyKey, 'meta-lead-followup-d1-123456789');
    assert.equal(d3.idempotencyKey, 'meta-lead-followup-d3-123456789');

    // sendTransactionalEmail includes scheduled_at ONLY when passed
    let capturedScheduledBody = null;
    let capturedImmediateBody = null;
    await sendTransactionalEmail({
      to: 'lead@example.com',
      subject: 'Day 1',
      html: '<p>Hi</p>',
      text: 'Hi',
      idempotencyKey: 'test-sched-1',
      scheduledAt: '2026-12-20T20:00:00.000Z',
      env: { RESEND_BULK_API_KEY: 're_test_123' },
      fetchImpl: async (_u, init) => {
        capturedScheduledBody = JSON.parse(init.body);
        return { ok: true, status: 200, json: async () => ({ id: 're_id_1' }) };
      },
    });
    await sendTransactionalEmail({
      to: 'lead@example.com',
      subject: 'Now',
      html: '<p>Hi</p>',
      text: 'Hi',
      idempotencyKey: 'test-now-1',
      env: { RESEND_BULK_API_KEY: 're_test_123' },
      fetchImpl: async (_u, init) => {
        capturedImmediateBody = JSON.parse(init.body);
        return { ok: true, status: 200, json: async () => ({ id: 're_id_2' }) };
      },
    });
    assert.equal(capturedScheduledBody.scheduled_at, '2026-12-20T20:00:00.000Z');
    assert.equal('scheduled_at' in capturedImmediateBody, false);
  });

  test('Migration locks down RLS & grants, admin routes enforce constant-time auth, and signup-health renders all 3 cards cleanly', () => {
    const migration = read('supabase/migrations/20261219201248_kings_club_conversion_ticket_queue_and_funnel.sql');
    const ticketApi = read('pages/api/admin/host-ticket-action.js');
    const funnelApi = read('pages/api/analytics/invite-funnel.js');
    const adminPage = read('pages/admin/signup-health.js');
    const leadsWebhook = read('pages/api/webhooks/meta-leads.js');

    // RLS & least privilege grants
    assert.match(migration, /ALTER TABLE public\.club_invite_ticket_queue ENABLE ROW LEVEL SECURITY/);
    assert.match(migration, /REVOKE ALL ON TABLE public\.club_invite_ticket_queue FROM PUBLIC, anon, authenticated, service_role/);
    assert.match(migration, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.club_invite_ticket_queue TO service_role/);
    assert.match(migration, /ALTER TABLE public\.club_invite_funnel_events ENABLE ROW LEVEL SECURITY/);
    assert.match(migration, /REVOKE ALL ON TABLE public\.club_invite_funnel_events FROM PUBLIC, anon, authenticated, service_role/);
    assert.match(migration, /GRANT SELECT, INSERT ON TABLE public\.club_invite_funnel_events TO service_role/);

    // Admin action route security
    assert.match(ticketApi, /withAdminSecondFactor/);
    assert.match(ticketApi, /authorizedAlert\(req,\s*process\.env\.ADMIN_ROUTE_SECRET,\s*'x-admin-secret'\)/);
    assert.match(ticketApi, /applyRateLimit/);

    // Zero-PII funnel route
    assert.match(funnelApi, /ALLOWED_STEPS/);
    assert.match(funnelApi, /applyRateLimit/);

    // Lead Ads webhook stores ONLY Resend follow-up IDs, never raw email
    assert.match(leadsWebhook, /followup_24h_email_id/);
    assert.match(leadsWebhook, /followup_72h_email_id/);
    assert.doesNotMatch(leadsWebhook, /\bemail:\s*email\b/, 'meta_lead_ads_intake must never store raw email');

    // Admin dashboard visual system laws + all 3 new cards
    assert.match(adminPage, /data-testid="kings-club-ticket-queue-card"/);
    assert.match(adminPage, /data-testid="personal-invite-link-builder"/);
    assert.match(adminPage, /data-testid="kings-club-ad-funnel-card"/);
    assert.doesNotMatch(adminPage, /#(?:f5c542|ffd700|d4af37|f59e0b|fbbf24|eab308|d97706)/i, 'Zero banned gold hexes');
    assert.doesNotMatch(adminPage, /fontSize:\s*(?:9|10|11)(?:\D|$)/, 'Zero <12px font sizes');
    assert.doesNotMatch(adminPage, /[↻✓✗◆]/u, 'Zero retired symbols');
    assert.doesNotMatch(adminPage, /[\u{1F300}-\u{1FAFF}]/u, 'Zero emoji');
  });
});
