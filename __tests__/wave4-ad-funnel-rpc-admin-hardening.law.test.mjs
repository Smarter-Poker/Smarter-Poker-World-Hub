/**
 * Wave 4 Forensic Hardening & Regression Laws
 *
 * Permanently locks down every Wave 4 root-cause fix and optimization:
 *  1. Single-RPC sp_real_humans rollup fast path + providerCompletionMatrix in attributionSummary.mjs
 *  2. Synchronous recordFirstTouch() on /i/[code] + sp_meta_attr cookie fallback in firstTouch.mjs (+ public mirror sync)
 *  3. Zero-typing Step 2 defaults (default free avatar, social name hydration for Quick Picks, non-US geo chip)
 *  4. Meta CAPI authMethod pass-through, KingsClubJoined DB receipt idempotency, and FirstHandPlayed auto-CAPI
 *  5. ticketQueueReconcile first_hand_played sync from profiles.total_hands_played & ca_hand_player_stat
 *  6. step2Recovery DB-backed recent incomplete profiles query (fixes 500-user listUsers cliff)
 *  7. evaluateSilentFunnelHealth zero-signup silence & provider-drop anomaly detection
 *  8. SmarterGoogleOneTap Meta IAB WebView skip + authMethod/accessToken pass-through
 *  9. /admin/signup-health completion matrix, search/CSV export, batch reminders, and admin_audit_log trail
 * 10. Unified admin auth/fetch across trivia-pool, venue-contributions, newsletter, push/notification hooks, video-rights
 * 11. User-initiated non-intrusive PwaUpdatePill (separate from headless ServiceWorkerUpdater)
 * 12. CI drift guard: synthetic probe domains & usernames stay excluded by sp_real_humans + attributionSummary.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  loadRealHumanSignupActivity,
  canonicalizeAttributionSource,
  summarizeSignupAttribution,
} from '../src/lib/acquisition/attributionSummary.mjs';
import { inviteOfferWork, isRetryableChipOfferSmsError } from '../src/lib/acquisition/kingsClubInviteOffers.mjs';
import { firstTouchMetadata } from '../src/lib/acquisition/firstTouch.mjs';
import { runStep2AbandonmentRecovery } from '../src/lib/acquisition/step2Recovery.mjs';
import {
  reconcileTicketQueueStatuses,
  evaluateSilentFunnelHealth,
} from '../src/lib/acquisition/ticketQueueReconcile.mjs';
import {
  SIGNUP_ALIAS_PATTERN,
  buildAliasCandidates,
  findAvailableAliasSuggestions,
} from '../src/lib/signupAlias.mjs';
import { buildSeoFunnelSummary } from '../src/lib/acquisition/seoFunnelRollup.mjs';
import {
  classifyAuthErrorBrowser,
  encodeFunnelBrowserSessionHash,
  decodeFunnelBrowserBucket,
  summarizeFunnelByBrowser,
  summarizeMetaLeadPipeline,
  summarizeClientAuthErrors,
  summarizeSmsOtpDelivery,
  buildCampaignFunnelCsv,
  RETIRED_PROBE_NAMES,
  filterActiveProbeHeartbeats,
} from '../src/lib/acquisition/metaLeadPipelineSummary.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

class MemoryStorage {
  constructor() { this.map = new Map(); }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}

test('Wave 4 Law 1: loadRealHumanSignupActivity uses single-RPC fast path when sb.rpc exists and computes providerCompletionMatrix', async () => {
  const now = Date.parse('2026-12-20T18:00:00.000Z');
  const h2 = new Date(now - 2 * 3600_000).toISOString();
  const h30 = new Date(now - 30 * 3600_000).toISOString();
  let rpcCalled = false;

  const mockSb = {
    rpc: async (name) => {
      assert.equal(name, 'fn_real_human_signup_activity');
      rpcCalled = true;
      return {
        data: {
          checked_at: new Date(now).toISOString(),
          window_days: 7,
          counts: {
            new_users_15m: 0,
            new_users_1h: 0,
            new_users_24h: 2,
            prior_24h: 1,
            new_users_7d: 3,
            prior_7d: 2,
            last_signup_at: h2,
            excluded_total: 1500,
            excluded_24h: 12,
            excluded_7d: 40,
          },
          users: [
            {
              id: 'u-fb',
              created_at: h2,
              email_confirmed_at: h2,
              provider: 'facebook',
              email_ownership: null,
              user_metadata: { acquisition_utm_source: 'fb', acquisition_utm_medium: 'paid_social' },
              app_metadata: { provider: 'facebook' },
              username: 'FbAce',
              display_name: 'FB Ace',
              email_verified: true,
              phone_verified: true,
              social_profile_completed: true,
              total_hands_played: 15,
              club_joined: true,
            },
            {
              id: 'u-g',
              created_at: h2,
              email_confirmed_at: h2,
              provider: 'google',
              email_ownership: null,
              user_metadata: { acquisition_utm_source: 'google', acquisition_utm_medium: 'organic' },
              app_metadata: { provider: 'google' },
              username: 'GoogPro',
              display_name: 'Goog Pro',
              email_verified: true,
              phone_verified: false,
              social_profile_completed: true,
              total_hands_played: 0,
              club_joined: false,
            },
            {
              id: 'u-e',
              created_at: h30,
              email_confirmed_at: null,
              provider: 'email',
              email_ownership: null,
              user_metadata: {},
              app_metadata: { provider: 'email' },
              username: 'MailGrinder',
              display_name: null,
              email_verified: false,
              phone_verified: false,
              social_profile_completed: false,
              total_hands_played: 4,
              club_joined: true,
            },
          ],
        },
        error: null,
      };
    },
    auth: {
      admin: {
        listUsers: async () => {
          throw new Error('listUsers must NOT be called when fn_real_human_signup_activity succeeds');
        },
      },
    },
  };

  const act = await loadRealHumanSignupActivity(mockSb, { now, includeRecent: true });
  assert.equal(rpcCalled, true);
  assert.equal(act.available, true);
  assert.equal(act.truncated, false);
  assert.equal(act.realCounts.new_users_24h, 2);
  assert.equal(act.realCounts.new_users_7d, 3);
  assert.equal(act.realCounts.excludedSyntheticCount, 1500);
  assert.equal(act.deltas.prior24h, 1);
  assert.equal(act.deltas.prior7d, 2);
  assert.equal(act.recentSignups.length, 3);

  const matrix = Object.fromEntries(act.providerCompletionMatrix.map((m) => [m.provider, m]));
  assert.equal(matrix.facebook.signups, 1);
  assert.equal(matrix.facebook.clubJoined, 1);
  assert.equal(matrix.facebook.firstHandPlayed, 1);
  assert.equal(matrix.facebook.firstHandPct, 100);
  assert.equal(matrix.google.signups, 1);
  assert.equal(matrix.google.emailVerifiedPct, 100);
  assert.equal(matrix.google.firstHandPlayed, 0);
  assert.equal(matrix.email.signups, 1);
  assert.equal(matrix.email.emailVerified, 0);
  assert.equal(matrix.email.firstHandPlayed, 1);

  const mig = read('supabase/migrations/20261220180316_wave4_real_humans_rpc.sql');
  assert.match(mig, /CREATE OR REPLACE FUNCTION public\.fn_real_human_signup_activity/);
  assert.match(mig, /SECURITY DEFINER/);
  assert.match(mig, /JOIN smarter_private\.sp_real_humans/);
  assert.match(mig, /REVOKE ALL ON FUNCTION public\.fn_real_human_signup_activity/);
  assert.match(mig, /GRANT EXECUTE ON FUNCTION public\.fn_real_human_signup_activity.*TO service_role/);

  const idxMig = read('supabase/migrations/20261220180317_wave4_chip_offers_pending_index.sql');
  assert.match(idxMig, /idx_club_invite_chip_offers_pending_created/);
});

test('Wave 4 Law 2: firstTouchMetadata recovers ad attribution from sp_meta_attr cookie when localStorage is empty and /i/[code] records synchronously', () => {
  const storage = new MemoryStorage();
  const cookieVal = encodeURIComponent(JSON.stringify({
    utmSource: 'fb',
    utmMedium: 'paid_social',
    utmCampaign: 'kings_club_v4',
    fbclid: 'IwAR12345abc',
    ts: Date.parse('2026-12-20T12:00:00.000Z'),
  }));
  const mockWin = {
    localStorage: storage,
    location: { search: '', pathname: '/auth/signup' },
    document: { referrer: '', cookie: `sp_meta_attr=${cookieVal}` },
  };
  const meta = firstTouchMetadata(mockWin, Date.parse('2026-12-20T12:05:00.000Z'));
  assert.equal(meta.acquisition_utm_source, 'fb');
  assert.equal(meta.acquisition_utm_medium, 'paid_social');
  assert.equal(meta.acquisition_utm_campaign, 'kings_club_v4');
  assert.equal(meta.acquisition_fbclid, 'IwAR12345abc');

  const invitePage = read('pages/i/[code].js');
  assert.match(invitePage, /recordFirstTouch\(window\)/);
  assert.equal(
    read('src/lib/acquisition/firstTouch.mjs'),
    read('public/start/lib/firstTouch.mjs'),
    'public/start/lib/firstTouch.mjs mirror must match src/lib/acquisition/firstTouch.mjs byte-for-byte',
  );
});

test('Wave 4 Law 3: step2Recovery queries recent incomplete profiles from DB instead of stalling past GoTrue 500-user listUsers cliff', async () => {
  const nowMs = Date.parse('2026-12-20T18:00:00.000Z');
  const created40mAgo = new Date(nowMs - 40 * 60_000).toISOString();
  const sentEmails = [];
  const stamped = [];

  const mockSb = {
    from: (table) => {
      assert.equal(table, 'profiles');
      const chain = {
        select: () => chain,
        gte: () => chain,
        is: () => chain,
        or: () => chain,
        order: () => chain,
        limit: async () => ({ data: [{ id: 'u-recent-oauth' }], error: null }),
      };
      return chain;
    },
    auth: {
      admin: {
        listUsers: async () => {
          throw new Error('listUsers must NOT be called when DB profiles query succeeds');
        },
        getUserById: async (id) => ({
          data: {
            user: {
              id,
              email: 'player@gmail.com',
              created_at: created40mAgo,
              app_metadata: {
                signup_profile_details_pending: true,
                signup_referral: { kind: 'club', code: 'ZG9YGMZ', clubName: 'KINGS CLUB' },
              },
              user_metadata: { full_name: 'Alex Rivera' },
            },
          },
          error: null,
        }),
        updateUserById: async (id, payload) => {
          stamped.push({ id, payload });
          return { data: { user: { id } }, error: null };
        },
      },
    },
  };

  const result = await runStep2AbandonmentRecovery(mockSb, {
    nowMs,
    sendEmail: async (msg) => { sentEmails.push(msg); },
  });
  assert.equal(result.sent, 1);
  assert.equal(stamped.length, 1);
  assert.equal(sentEmails.length, 1);
  assert.match(sentEmails[0].html, /signup_referral=ZG9YGMZ/);
});

test('Wave 4 Law 4: reconcileTicketQueueStatuses detects first_hand_played via profiles.total_hands_played & ca_hand_player_stat and claims FirstHandPlayed CAPI receipt', async () => {
  const queueUpdates = [];
  const receiptInserts = [];
  const mockSb = {
    from: (table) => {
      if (table === 'club_invite_attributions') {
        const c = { select: () => c, gte: () => c, not: () => c, order: () => c, limit: async () => ({ data: [], error: null }) };
        return c;
      }
      if (table === 'club_invite_ticket_queue') {
        const c = {
          select: () => c,
          or: () => c,
          order: () => c,
          limit: async () => ({
            data: [
              { id: 't-1', user_id: 'u-played-profile', club_id: 'c-1', club_joined: true, phone_verified: true, first_hand_played: false },
              { id: 't-2', user_id: 'u-played-stat', club_id: 'c-1', club_joined: true, phone_verified: true, first_hand_played: false },
            ],
            error: null,
          }),
          update: (patch) => ({
            eq: async (_col, id) => {
              queueUpdates.push({ id, patch });
              return { error: null };
            },
          }),
        };
        return c;
      }
      if (table === 'club_members') {
        return { select: () => ({ in: async () => ({ data: [], error: null }) }) };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            in: async () => ({
              data: [
                { id: 'u-played-profile', phone_verified: true, total_hands_played: 12, email: 'a@gmail.com' },
                { id: 'u-played-stat', phone_verified: true, total_hands_played: 0, email: 'b@gmail.com' },
              ],
              error: null,
            }),
          }),
        };
      }
      if (table === 'ca_hand_player_stat') {
        return {
          select: () => ({
            in: () => ({
              limit: async () => ({ data: [{ user_id: 'u-played-stat' }], error: null }),
            }),
          }),
        };
      }
      if (table === 'meta_conversion_receipts') {
        return {
          select: () => ({
            eq: () => ({
              in: async () => ({ data: [], error: null }),
            }),
          }),
          insert: (payload) => {
            receiptInserts.push(payload);
            return {
              select: () => ({
                maybeSingle: async () => ({ data: payload, error: null }),
              }),
            };
          },
        };
      }
      return { select: () => ({ in: async () => ({ data: [], error: null }) }) };
    },
  };

  const prevTok = process.env.META_CAPI_TOKEN;
  delete process.env.META_CAPI_TOKEN;
  try {
    const out = await reconcileTicketQueueStatuses(mockSb);
    assert.equal(out.firstHandSynced, 2, 'both profiles.total_hands_played > 0 and ca_hand_player_stat must sync first_hand_played');
    assert.equal(queueUpdates.filter((u) => u.patch.first_hand_played === true).length, 2);
    assert.equal(receiptInserts.filter((r) => r.event_name === 'FirstHandPlayed').length, 2, 'FirstHandPlayed CAPI receipt must be claimed for replay');
  } finally {
    if (prevTok !== undefined) process.env.META_CAPI_TOKEN = prevTok;
  }
});

test('Wave 4 Law 5: evaluateSilentFunnelHealth flags 6h daytime signup silence and 12h provider drops', async () => {
  const daytimeNoonChicagoUtc = Date.parse('2026-12-20T18:00:00.000Z'); // 12:00 PM America/Chicago
  const h8Ago = new Date(daytimeNoonChicagoUtc - 8 * 3600_000).toISOString();
  const mockSb = {
    from: () => {
      const c = { select: () => c, gte: () => c, lte: () => c, is: () => c, limit: async () => ({ data: [], error: null }) };
      return c;
    },
    rpc: async () => ({
      data: {
        counts: { new_users_7d: 20 },
        users: [
          ...Array.from({ length: 6 }, (_, i) => ({ id: `e-${i}`, provider: 'email', created_at: h8Ago })),
          ...Array.from({ length: 14 }, (_, i) => ({ id: `fb-${i}`, provider: 'facebook', created_at: new Date(daytimeNoonChicagoUtc - 36 * 3600_000).toISOString() })),
        ],
      },
      error: null,
    }),
  };

  const health = await evaluateSilentFunnelHealth(mockSb, {
    env: { META_CAPI_TOKEN: 'configured-token' },
    nowMs: daytimeNoonChicagoUtc,
  });
  const codes = health.issues.map((i) => i.code);
  assert.ok(codes.includes('signup_silence_6h'), '0 daytime signups in 6h with 7d baseline >=10 must raise signup_silence_6h');
  assert.ok(codes.includes('provider_drop_facebook'), '0 Facebook signups in 12h with >=20% 7d share must raise provider_drop_facebook');
});

test('Wave 4 Law 6: Ad-signup automation, CAPI receipts, /admin/signup-health upgrades, admin auth consolidation, PwaUpdatePill, and synthetic drift guard', () => {
  // Zero-typing Step 2 defaults & social name hydration
  const signup = read('pages/auth/signup.js');
  assert.match(signup, /SIGNUP_AVATAR_OPTIONS\[0\]\?\.url/);
  assert.match(signup, /firstName: prev\.firstName \|\| metaFirst/);
  assert.match(signup, /\(initialGeo\.outsideUs && initialGeo\.city && initialGeo\.country\)/);

  // Meta CAPI authMethod pass-through & KingsClubJoined receipts
  assert.match(read('src/lib/meta/completeRegistration.js'), /authMethod:\s*typeof authMethod === 'string'/);
  assert.match(read('pages/api/meta/complete-registration.js'), /eventName:\s*'KingsClubJoined'[\s\S]*?claimMetaConversionReceipt|claimMetaConversionReceipt[\s\S]*?eventName:\s*'KingsClubJoined'/);
  assert.match(read('pages/api/profile/signup-details.js'), /claimMetaConversionReceipt/);

  // SmarterGoogleOneTap IAB block + authMethod pass-through
  const oneTap = read('src/components/seo/SmarterGoogleOneTap.jsx');
  assert.match(oneTap, /IN_APP_GOOGLE_BLOCKED_RE/);
  assert.match(oneTap, /authMethod:\s*'google_one_tap'/);

  // /admin/signup-health upgrades + host-ticket-action batch reminders & audit log
  const signupHealth = read('pages/admin/signup-health.js');
  assert.match(signupHealth, /provider-completion-matrix-card/);
  assert.match(signupHealth, /recent-operator-actions-card/);
  assert.match(signupHealth, /export-signups-csv-btn/);
  assert.match(signupHealth, /export-tickets-csv-btn/);
  assert.match(signupHealth, /batch-send-reminders-btn/);
  assert.match(signupHealth, /function csvSafeCell\(/);
  assert.match(read('pages/api/admin/host-ticket-action.js'), /batch_send_reminder/);
  assert.match(read('pages/api/admin/host-ticket-action.js'), /admin_audit_log/);

  // Remaining active admin consoles carry credentials: 'include' + 401 refresh
  for (const rel of [
    'pages/admin/trivia-pool.js',
    'pages/admin/venue-contributions.js',
    'pages/admin/newsletter.js',
  ]) {
    assert.match(read(rel), /adminClientFetch/, `${rel} must use adminClientFetch`);
  }
  for (const rel of ['src/hooks/usePushHealth.js', 'src/hooks/useNotificationHealth.js']) {
    assert.match(read(rel), /credentials:\s*'include'/, `${rel} must send MFA cookies`);
    assert.match(read(rel), /refreshSession/, `${rel} must retry once on 401`);
  }
  assert.match(read('src/components/video-rights/VideoCreatorRightsConsole.jsx'), /resolveFreshAccessToken/);

  // PwaUpdatePill is separate from ServiceWorkerUpdater (never auto-reloads)
  const pill = read('src/components/ui/PwaUpdatePill.jsx');
  assert.match(pill, /data-testid="pwa-update-pill"/);
  assert.match(pill, /New Version Ready/);
  assert.match(pill, /Reload Now/);
  assert.match(read('pages/_app.js'), /PwaUpdatePill/);
  assert.doesNotMatch(read('src/components/ui/ServiceWorkerUpdater.jsx'), /location\.reload\(/);

  // CI synthetic-account drift guard: all known synthetic test domains/prefixes stay excluded
  const attrSrc = read('src/lib/acquisition/attributionSummary.mjs');
  for (const token of ['.invalid', '@hydra.bot', 'pepnationlab', 'bekavactrading', 'crest_cert_', 'postdeploy', 'reels_qa', 'trivia_canary']) {
    assert.ok(attrSrc.includes(token), `attributionSummary.mjs must keep excluding ${token}`);
  }
});

test('Wave 5 Law 7: socialProfileValues, handle_new_user, ensure-profile, and step2Recovery keep birth_year and social_profile_completed accurate', async () => {
  const { socialProfileValues } = await import('../src/lib/signupProfileDetails.mjs');
  const parsed = socialProfileValues({
    birthMonth: '05',
    birthYear: '1992',
    city: 'Austin',
    state: 'TX',
    outsideUs: false,
    pokerAlias: 'RiverAce99',
    avatarUrl: '/avatars/free/shark.webp',
    ageConfirmed: true,
  });
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.profile.social_profile_completed, true);
  assert.equal(parsed.profile.birth_year, 1992);

  const ensureSrc = read('pages/api/auth/ensure-profile.js');
  assert.match(ensureSrc, /needsSocialCompleteHeal/);
  assert.match(ensureSrc, /social_profile_completed:\s*true/);

  const step2Src = read('src/lib/acquisition/step2Recovery.mjs');
  assert.match(step2Src, /\.is\('birth_year',\s*null\)/);
  assert.doesNotMatch(step2Src, /social_profile_completed\.eq\.false/);

  const mig = read('supabase/migrations/20261220212648_wave5_handle_new_user_birth_year_and_social_completed.sql');
  assert.match(mig, /e8ad8c44d2be3f385e8276e9386820c8/);
  assert.match(mig, /city, state, country, birth_year, social_profile_completed,/);
  assert.match(mig, /false, NULL, NULL,/);
  assert.doesNotMatch(mig, /fn_ca_mint/);
});

test('Wave 5 Law 8: complete-registration merges user_metadata UTMs/offer, signup-health SSR/401 parity, PwaUpdatePill clears bottom nav, and transactionalEmail retries 429 opt-in', async () => {
  const { sendTransactionalEmail } = await import('../src/lib/email/transactionalEmail.mjs');

  // Default payment path stays strictly single-attempt
  let singleAttempts = 0;
  const singleRes = await sendTransactionalEmail({
    to: 'player@gmail.com',
    subject: 'Test',
    html: '<p>Hi</p>',
    text: 'Hi',
    idempotencyKey: 'wave5-single-429',
    env: { RESEND_BULK_API_KEY: 're_test_key' },
    fetchImpl: async () => {
      singleAttempts += 1;
      return { ok: false, status: 429, json: async () => ({ message: 'Too many requests' }) };
    },
  });
  assert.equal(singleAttempts, 1);
  assert.equal(singleRes.ok, false);
  assert.equal(singleRes.error, 'resend_429');
  assert.equal(singleRes.detail, 'Too many requests');

  // Opt-in retryOn429 succeeds cleanly on the second attempt
  let retryAttempts = 0;
  const retryRes = await sendTransactionalEmail({
    to: 'player@gmail.com',
    subject: 'Follow-up',
    html: '<p>Hi</p>',
    text: 'Hi',
    idempotencyKey: 'wave5-retry-429',
    retryOn429: true,
    env: { RESEND_BULK_API_KEY: 're_test_key' },
    fetchImpl: async () => {
      retryAttempts += 1;
      if (retryAttempts === 1) {
        return { ok: false, status: 429, json: async () => ({ message: 'Rate limited' }) };
      }
      return { ok: true, status: 200, json: async () => ({ id: 're_scheduled_123' }) };
    },
  });
  assert.equal(retryAttempts, 2);
  assert.equal(retryRes.ok, true);
  assert.equal(retryRes.id, 're_scheduled_123');

  // complete-registration merges user_metadata UTMs and explicit ad offer
  const crSrc = read('pages/api/meta/complete-registration.js');
  assert.match(crSrc, /userMeta\.acquisition_utm_source/);
  assert.match(crSrc, /userMeta\.ad_offer_type/);
  assert.match(crSrc, /explicitOffer,/);

  // signup-health SSR carries providerCompletionMatrix, recentOperatorActions, first_hand per provider, and 401 retry
  const shSrc = read('pages/admin/signup-health.js');
  assert.match(shSrc, /providerCompletionMatrix:\s*Array\.isArray\(realActivity\?\.providerCompletionMatrix\)/);
  assert.match(shSrc, /recentOperatorActions:\s*Array\.isArray\(auditRes\?\.data\)/);
  assert.match(shSrc, /byProvider\[pKey\]\s*=\s*\{[^}]*first_hand:\s*0/);
  assert.match(shSrc, /sendBatch\(token\)[\s\S]{0,400}resolveFreshAccessToken\(true\)/);
  assert.match(shSrc, /sendReconcile\(token\)[\s\S]{0,400}resolveFreshAccessToken\(true\)/);

  // PwaUpdatePill clears mobile BottomNavBar via --sp-bottom-nav-height
  assert.match(read('src/components/ui/PwaUpdatePill.jsx'), /var\(--sp-bottom-nav-height,\s*0px\)/);

  // Follow-up schedulers use retryOn429 + safe 71h Day 3 window + non-PII warning logs
  for (const rel of ['pages/api/internal/lead-prefill-link.js', 'pages/api/webhooks/meta-leads.js']) {
    const src = read(rel);
    assert.match(src, /retryOn429:\s*true/, `${rel} must opt into 429 retry`);
    assert.match(src, /71 \* 60 \* 60 \* 1000/, `${rel} must keep Day 3 schedule inside Resend 72h ceiling`);
    assert.match(src, /Day 1 follow-up scheduling failed/, `${rel} must log Day 1 failures`);
  }
});

test('Wave 6 Law 9: server-verified alias suggestions, zero-stall Step 2, WebOTP, and welcome referral share', async () => {
  const candidates = buildAliasCandidates('KingFish', 6);
  assert.ok(candidates.length >= 4);
  for (const c of candidates) {
    assert.match(c, SIGNUP_ALIAS_PATTERN);
    assert.notEqual(c.toLowerCase(), 'kingfish');
  }

  const taken = new Set(['kingfish', 'kingfish21']);
  const mockDb = {
    async rpc(fn, { p_username }) {
      if (fn === 'is_reserved_username') return { data: false, error: null };
      if (fn === 'check_username_available') return { data: !taken.has(String(p_username).toLowerCase()), error: null };
      return { data: false, error: null };
    },
  };
  const verified = await findAvailableAliasSuggestions(mockDb, 'KingFish', { max: 3 });
  assert.equal(verified.length, 3);
  assert.ok(!verified.some((v) => taken.has(v.toLowerCase())));

  // Never throws when RPC fails
  const brokenDb = { async rpc() { throw new Error('rpc down'); } };
  assert.deepEqual(await findAvailableAliasSuggestions(brokenDb, 'KingFish'), []);

  // Route returns server-verified suggestions when alias is taken
  const aliasApi = read('pages/api/profile/signup-alias.js');
  assert.match(aliasApi, /findAvailableAliasSuggestions/);
  assert.match(aliasApi, /available:\s*false,\s*suggestions/);

  // Signup Step 2 auto-adopts verified suggestion on untouched default collision
  const signupSrc = read('pages/auth/signup.js');
  assert.match(signupSrc, /!available && !aliasEditedRef\.current && suggestions\.length > 0/);
  assert.match(signupSrc, /const verifiedSet = new Set/);

  // Phone verification supports browser WebOTP 1-tap SMS code read
  const verifyPhoneSrc = read('pages/hub/verify-phone.js');
  assert.match(verifyPhoneSrc, /OTPCredential/);
  assert.match(verifyPhoneSrc, /navigator\.credentials/);
  assert.match(verifyPhoneSrc, /transport:\s*\['sms'\]/);

  // Post-signup welcome card offers 1-tap native share / clipboard referral with telemetry
  const welcomeSrc = read('src/components/auth/SignupWelcome.jsx');
  assert.match(welcomeSrc, /signup-welcome-invite-friend/);
  assert.match(welcomeSrc, /navigator\.share/);
  assert.match(welcomeSrc, /seo_member_referral_link_copied/);
});

test('Wave 6 Law 10: KingsClubOfferBanner clearance/session parity, verify-otp chip claim, and seoFunnel 100% cap', () => {
  const bannerSrc = read('src/components/seo/KingsClubOfferBanner.jsx');
  assert.match(bannerSrc, /var\(--sp-bottom-nav-height,\s*0px\)/, 'banner must clear mobile BottomNavBar');
  assert.match(bannerSrc, /if \(!token\) return;/, 'banner must not fire 401 requests for anonymous visitors');
  assert.match(bannerSrc, /credentials:\s*'include'/, 'banner must send session credentials alongside bearer token');
  assert.match(bannerSrc, /router\?\.asPath/, 'banner must re-check on navigation');
  assert.match(bannerSrc, /setOffer\(null\)/, 'banner must clear once offer is claimed');

  const verifyOtpSrc = read('pages/api/sms/verify-otp.js');
  assert.match(verifyOtpSrc, /fn_claim_club_invite_chip_offers/, 'verify-otp must claim pending club invite chip offers');

  // seoFunnel must never emit impossible >100% conversion rates (live 10/4 = 250% bug)
  const summary = buildSeoFunnelSummary({
    seo_local_action_bar_click: 4,
    seo_quick_signup_opened: 10,
    seo_quick_signup_oauth_click: 3,
    seo_quick_signup_email_continue: 2,
    seo_post_signup_activation_shown: 2,
  });
  assert.equal(summary.rates.engagedToSheetPct, 100);
  assert.equal(summary.rates.sheetToAuthIntentPct, 50);
  assert.equal(summary.rates.authIntentToActivatedPct, 40);
});

test('Wave 6 Law 11: funnel first_hand/club_joined sync, chip-offer/client-error alerts, Meta Lead pipeline, and formula-safe CSV', async () => {
  // 1. reconcileTicketQueueStatuses emits club_joined and first_hand into club_invite_funnel_events
  const insertedFunnelRows = [];
  const mockReconcileDb = {
    from(table) {
      if (table === 'club_invite_funnel_events') {
        return {
          async insert(row) {
            insertedFunnelRows.push(row);
            return { error: null };
          },
        };
      }
      if (table === 'club_invite_ticket_queue') {
        return {
          select() {
            return {
              or() {
                return {
                  order() {
                    return {
                      async limit() {
                        return {
                          data: [{
                            id: 'tq-1',
                            user_id: 'u-w6',
                            club_id: 'c-kings',
                            invite_code: 'ZG9YGMZ',
                            auth_method: 'facebook',
                            utm_source: 'fb',
                            utm_campaign: 'kings_summer',
                            utm_content: 'ad_1',
                            club_joined: false,
                            phone_verified: true,
                            first_hand_played: false,
                          }],
                          error: null,
                        };
                      },
                    };
                  },
                };
              },
              in() { return Promise.resolve({ data: [] }); },
            };
          },
          update() {
            return { eq: async () => ({ error: null }) };
          },
        };
      }
      if (table === 'club_members') {
        return {
          select() {
            return { in: async () => ({ data: [{ user_id: 'u-w6', club_id: 'c-kings', hands_played: 3 }] }) };
          },
        };
      }
      if (table === 'profiles') {
        return {
          select() {
            return { in: async () => ({ data: [{ id: 'u-w6', phone_verified: true, total_hands_played: 3 }] }) };
          },
        };
      }
      if (table === 'club_invite_attributions') {
        return {
          select() {
            return {
              gte() {
                return {
                  order() {
                    return { limit: async () => ({ data: [] }) };
                  },
                };
              },
            };
          },
        };
      }
      return {
        select() {
          return {
            eq() { return { in: async () => ({ data: [] }) }; },
            in() { return { limit: async () => ({ data: [] }) }; },
          };
        },
        upsert: async () => ({ error: null }),
      };
    },
  };
  const rec = await reconcileTicketQueueStatuses(mockReconcileDb, { limit: 10 });
  assert.equal(rec.clubJoinedSynced, 1);
  assert.equal(rec.firstHandSynced, 1);
  assert.deepEqual(
    insertedFunnelRows.map((r) => r.step).sort(),
    ['club_joined', 'first_hand'],
  );
  assert.equal(insertedFunnelRows[0].utm_campaign, 'kings_summer');

  // 2. evaluateSilentFunnelHealth flags chip_offers_zero_claims and client_auth_errors_spike
  const pendingOffers = Array.from({ length: 12 }, () => ({ status: 'pending' }));
  const authCrashes = Array.from({ length: 6 }, () => ({ section: 'signup_oauth_init' }));
  const mockAlertDb = {
    from(table) {
      const chain = (data) => ({
        select() { return this; },
        eq() { return this; },
        gte() { return this; },
        lte() { return this; },
        is() { return this; },
        limit() { return Promise.resolve({ data }); },
      });
      if (table === 'club_invite_chip_offers') return chain(pendingOffers);
      if (table === 'client_crash_log') return chain(authCrashes);
      return chain([]);
    },
    async rpc() {
      return { data: { counts: { new_users_7d: 0 }, users: [] }, error: null };
    },
  };
  const health = await evaluateSilentFunnelHealth(mockAlertDb, { env: { META_CAPI_TOKEN: 'tok' } });
  const codes = health.issues.map((i) => i.code);
  assert.ok(codes.includes('chip_offers_zero_claims'));
  assert.ok(codes.includes('client_auth_errors_spike'));
  assert.equal(health.metrics.chipOffers.pending7d, 12);
  assert.equal(health.metrics.clientAuthErrors.total24h, 6);

  // 3. Pure Meta Lead pipeline, client auth error summary, and formula-safe CSV export
  const now = Date.parse('2026-12-20T22:00:00Z');
  const pipeline = summarizeMetaLeadPipeline([
    { created_at: '2026-12-18T10:00:00Z', welcome_email_sent_at: '2026-12-18T10:00:02Z', followup_24h_email_id: 'e1', followup_72h_email_id: 'e2', matched_user_id: null, encrypted_prefill: 'tok', offer_type: 'chips25' },
    { created_at: '2026-12-20T20:00:00Z', welcome_email_sent_at: '2026-12-20T20:00:02Z', followup_24h_email_id: null, followup_72h_email_id: null, matched_user_id: 'u1', followups_cancelled_at: '2026-12-20T20:05:00Z', encrypted_prefill: null, offer_type: 'ticket35' },
  ], { nowMs: now });
  assert.equal(pipeline.total, 2);
  assert.equal(pipeline.welcomeRatePct, 100);
  assert.equal(pipeline.matchRatePct, 50);
  assert.equal(pipeline.unmatchedOver24h, 1);

  assert.equal(classifyAuthErrorBrowser('Mozilla/5.0 Instagram 300.0'), 'Instagram IAB');
  assert.equal(classifyAuthErrorBrowser('Mozilla/5.0 FBAN/FBIOS;FBAV/440'), 'Facebook IAB');
  const errSummary = summarizeClientAuthErrors([
    { section: 'signup_oauth_init', user_agent: 'Mozilla/5.0 FBAN/FBIOS', created_at: '2026-12-20T21:00:00Z' },
    { section: 'signup_oauth_init', user_agent: 'Mozilla/5.0 Instagram 300', created_at: '2026-12-18T21:00:00Z' },
  ], { nowMs: now });
  assert.equal(errSummary.total7d, 2);
  assert.equal(errSummary.total24h, 1);
  assert.equal(errSummary.byFlow[0].flow, 'signup_oauth_init');

  const csv = buildCampaignFunnelCsv(
    [{ campaign: '=cmd|calc', content: 'ad,1', click: 10, view_step1: 8, oauth_tap: 5, step2_reached: 4, signup_completed: 2, club_joined: 2, first_hand: 1 }],
    [{ adName: '+evil', offerType: 'chips25', leads: 5, matchedSignups: 2, kingsClubJoined: 2, firstHandPlayed: 1 }],
  );
  assert.match(csv, /'=cmd\|calc/, 'CSV must neutralize leading = formula injection');
  assert.match(csv, /'\+evil/, 'CSV must neutralize leading + formula injection');
  assert.match(csv, /"ad,1"/, 'CSV must RFC-4180 quote commas');

  // 4. SSR + API parity for metaLeadPipeline, clientAuthErrors, and Export Funnel CSV
  const authHealthApi = read('pages/api/admin/auth-health-data.js');
  const signupHealthUi = read('pages/admin/signup-health.js');
  for (const sym of ['metaLeadPipeline', 'clientAuthErrors', 'summarizeMetaLeadPipeline', 'summarizeClientAuthErrors']) {
    assert.match(authHealthApi, new RegExp(sym), `auth-health-data.js missing ${sym}`);
    assert.match(signupHealthUi, new RegExp(sym), `signup-health.js missing ${sym}`);
  }
  assert.match(signupHealthUi, /export-funnel-csv-btn/);
  assert.match(signupHealthUi, /meta-lead-pipeline-card/);
  assert.match(signupHealthUi, /client-auth-errors-card/);
});

test('Wave 7 Law 12: Lead Watcher match sync, ground-truth follow-up RPC, 1-tap chip claim, and /i fallback rescue', async () => {
  // 1. Migration pins NEW functions explicitly and locks execute to service_role
  const mig = read('supabase/migrations/20261221002046_wave7_lead_pipeline_match_sync_and_retention_rpcs.sql');
  assert.match(mig, /fn_sync_lead_contact_match\(text, uuid\)/);
  assert.match(mig, /fn_lead_pipeline_7d_summary\(integer\)/);
  assert.match(mig, /fn_real_human_retention_summary\(integer\)/);
  assert.match(mig, /REVOKE ALL ON FUNCTION public\.fn_sync_lead_contact_match/);
  assert.match(mig, /REVOKE ALL ON FUNCTION public\.fn_lead_pipeline_7d_summary/);
  assert.match(mig, /REVOKE ALL ON FUNCTION public\.fn_real_human_retention_summary/);

  // 2. capiReceipts mirrors matched_user_id into smarter_private.lead_contacts
  const capiSrc = read('src/lib/meta/capiReceipts.mjs');
  assert.match(capiSrc, /fn_sync_lead_contact_match/);

  // 3. lead-prefill-link accepts leadgenId / leadgen_id / leadId (string or number)
  const prefillSrc = read('pages/api/internal/lead-prefill-link.js');
  assert.match(prefillSrc, /body\.leadgenId \?\? body\.leadgen_id \?\? body\.leadId/);

  // 4. evaluateSilentFunnelHealth prefers fn_lead_pipeline_7d_summary so Watcher follow-ups prevent false stall alerts
  const mockWatcherDb = {
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        gte() { return this; },
        lte() { return this; },
        is() { return this; },
        limit() { return Promise.resolve({ data: [] }); },
      };
    },
    async rpc(fn) {
      if (fn === 'fn_lead_pipeline_7d_summary') {
        return {
          data: { total: 75, unmatchedOver24h: 22, unmatchedMissing24hFollowup: 0, watcherFollowup24hSent: 22 },
          error: null,
        };
      }
      return { data: { counts: { new_users_7d: 0 }, users: [] }, error: null };
    },
  };
  const health = await evaluateSilentFunnelHealth(mockWatcherDb, { env: { META_CAPI_TOKEN: 'tok' } });
  assert.equal(health.metrics.leadFollowups.unmatchedOlder24h, 22);
  assert.equal(health.metrics.leadFollowups.missing24hFollowup, 0);
  assert.ok(!health.issues.some((i) => i.code === 'meta_lead_followups_stalled'));

  // 5. Invalid /i/[code] offers direct signup rescue CTA; KingsClubOfferBanner offers 1-tap join+claim
  assert.match(read('pages/i/[code].js'), /invite-fallback-signup/);
  const bannerSrc = read('src/components/seo/KingsClubOfferBanner.jsx');
  assert.match(bannerSrc, /kings-club-banner-one-tap-claim/);
  assert.match(bannerSrc, /\/api\/club-arena\/join-club/);
  assert.match(read('pages/api/club-arena/my-pending-chip-offer.js'), /clubCode:\s*25450/);
});

test('Wave 7 Law 13: SMS OTP delivery summary, 30d provider retention, cross-device deep-link, A/B enrollment, and calm health warn', () => {
  // 1. summarizeSmsOtpDelivery produces zero-PII carrier delivery stats
  const sms = summarizeSmsOtpDelivery(
    [
      { outcome: 'sent', provider_error_code: null },
      { outcome: 'sent', provider_error_code: null },
      { outcome: 'rate_limited', provider_error_code: null },
      { outcome: 'failed', provider_error_code: '30007' },
    ],
    [
      { status: 'delivered', error_code: null },
      { status: 'delivered', error_code: null },
      { status: 'undelivered', error_code: '30007' },
    ],
  );
  assert.equal(sms.sent, 2);
  assert.equal(sms.rateLimited, 1);
  assert.equal(sms.providerErrors, 1);
  assert.equal(sms.delivered, 2);
  assert.equal(sms.failed, 1);
  assert.equal(sms.deliveryPct, 67);
  assert.deepEqual(sms.topErrorCodes[0], { code: '30007', count: 2 });

  // 2. Cross-device club_join_path fallback + A/B experiment enrollment on signup + callback
  const signupSrc = read('pages/auth/signup.js');
  const callbackSrc = read('pages/auth/callback.js');
  assert.match(signupSrc, /getSeoOfferExperiment/);
  assert.match(signupSrc, /recheck && recheck\.available === false/, '500 collision retry must unwrap { available } object');
  assert.match(callbackSrc, /user\?\.user_metadata\?\.club_join_path/);
  assert.match(callbackSrc, /getSeoOfferExperiment/);

  // 3. /api/health/signup calibrates 1h silence warning by daytime Central hours / baseline
  assert.match(read('pages/api/health/signup.js'), /isDaytimeCentral/);

  // 4. SSR + API parity for smsOtpDelivery, retentionSummary, fn_lead_pipeline_7d_summary, and unified audit log
  const authApi = read('pages/api/admin/auth-health-data.js');
  const healthUi = read('pages/admin/signup-health.js');
  for (const sym of [
    'fn_lead_pipeline_7d_summary',
    'fn_real_human_retention_summary',
    'smsOtpDelivery',
    'retentionSummary',
    'step2_recovery',
  ]) {
    assert.match(authApi, new RegExp(sym), `auth-health-data.js missing ${sym}`);
    assert.match(healthUi, new RegExp(sym), `signup-health.js missing ${sym}`);
  }
  assert.match(healthUi, /sms-otp-delivery-card/);
  assert.match(healthUi, /provider-retention-card/);

  // 5. Post-deploy live smoke script exists and is read-only
  const smoke = read('scripts/ops/verify-signup-funnel-live.mjs');
  assert.match(smoke, /\/api\/health\/signup/);
  assert.match(smoke, /\/api\/profile\/signup-alias/);
});

test('Wave 8 Law 14: Resend lead bounce suppression, verify-otp chip feedback, browser funnel breakdown, and recovery-probe MAU safety', () => {
  // 1. Browser session hash encoding/decoding emits zero raw UA PII and aggregates cleanly
  const fbHash = encodeFunnelBrowserSessionHash('Mozilla/5.0 FBAN/FBIOS;FBAV/440', 'abc123');
  const igHash = encodeFunnelBrowserSessionHash('Mozilla/5.0 Instagram 301.0', null);
  assert.equal(fbHash, 'bw:fb_iab:abc123');
  assert.equal(igHash, 'bw:ig_iab');
  assert.equal(decodeFunnelBrowserBucket(fbHash), 'Facebook IAB');
  assert.equal(decodeFunnelBrowserBucket(igHash), 'Instagram IAB');
  assert.equal(decodeFunnelBrowserBucket('plain_hex_hash'), null);

  const byBrowser = summarizeFunnelByBrowser([
    { step: 'click', session_hash: fbHash },
    { step: 'view_step1', session_hash: fbHash },
    { step: 'oauth_blocked_iab', session_hash: fbHash },
    { step: 'click', session_hash: igHash },
    { step: 'signup_completed', session_hash: igHash },
    { step: 'click', session_hash: 'legacy_untagged' },
  ]);
  assert.equal(byBrowser.length, 2);
  const fbRow = byBrowser.find((r) => r.browser === 'Facebook IAB');
  assert.equal(fbRow.click, 1);
  assert.equal(fbRow.oauth_blocked_iab, 1);

  // 2. Both funnel producers tag session_hash; both admin readers select session_hash & summarize byBrowser
  assert.match(read('pages/api/analytics/invite-funnel.js'), /encodeFunnelBrowserSessionHash/);
  assert.match(read('pages/i/[code].js'), /encodeFunnelBrowserSessionHash/);
  assert.match(read('pages/api/admin/auth-health-data.js'), /summarizeFunnelByBrowser/);
  assert.match(read('pages/admin/signup-health.js'), /summarizeFunnelByBrowser/);
  assert.match(read('pages/admin/signup-health.js'), /funnel-by-browser-table/);

  // 3. Resend bounce/complaint webhook mirrors suppression to smarter_private.lead_contacts
  assert.match(read('pages/api/webhooks/resend.js'), /fn_record_lead_bounce/);
  const bounceMig = read('supabase/migrations/20261221020354_wave8_record_lead_bounce_rpc.sql');
  assert.match(bounceMig, /fn_record_lead_bounce\(text\)/);
  assert.match(bounceMig, /REVOKE ALL ON FUNCTION public\.fn_record_lead_bounce/);

  // 4. verify-otp folds claimed club_invite_chip_offers into promoChipsGranted
  const verifyOtpSrc = read('pages/api/sms/verify-otp.js');
  assert.match(verifyOtpSrc, /claimedInviteChips/);
  assert.match(verifyOtpSrc, /Number\(claimRes\.claimed_count \|\| 0\) > 0/);

  // 5. recovery-probe remains strictly read-only on auth.users (MAU-safety law)
  const recSrc = read('pages/api/cron/recovery-probe.js');
  assert.doesNotMatch(recSrc, /admin\.auth\.admin\.(createUser|deleteUser)\s*\(/);
});

test('Wave 8 Law 15: checkBulkMailDns recognizes Resend bounce.mail & send.mail Return-Path SPF and warns when neither authorizes Resend', async () => {
  const emailSrc = read('pages/api/cron/email-deliverability-check.js');
  assert.match(emailSrc, /checkBulkMailDnsForDomain/);

  const { checkBulkMailDnsForDomain } = await import('../src/lib/email/resendAccount.mjs');

  const mkFetch = (records) => async (url) => {
    const u = new URL(url);
    const name = u.searchParams.get('name');
    const ans = records[name] || [];
    return { ok: true, json: async () => ({ Answer: ans.map((data) => ({ data })) }) };
  };

  // Case A: Live Resend Pro shape — bounce.mail.smarter.poker has SES SPF, send.mail has none
  const liveRes = await checkBulkMailDnsForDomain('smarter.poker', mkFetch({
    'bounce.mail.smarter.poker': ['"v=spf1 include:amazonses.com ~all"'],
    '_dmarc.smarter.poker': ['"v=DMARC1; p=reject; adkim=r; aspf=r; pct=100"'],
  }));
  assert.equal(liveRes.ok, true);
  assert.equal(liveRes.severity, undefined, 'verified bounce.mail.smarter.poker SPF must not emit warn');
  assert.match(liveRes.detail, /bounce\.mail\.smarter\.poker/);

  // Case B: Fallback send.mail.smarter.poker shape
  const sendRes = await checkBulkMailDnsForDomain('smarter.poker', mkFetch({
    'send.mail.smarter.poker': ['"v=spf1 include:amazonses.com ~all"'],
    '_dmarc.smarter.poker': ['"v=DMARC1; p=reject;"'],
  }));
  assert.equal(sendRes.ok, true);
  assert.equal(sendRes.severity, undefined);
  assert.match(sendRes.detail, /send\.mail\.smarter\.poker/);

  // Case C: Missing SPF on both Return-Path hosts still warns
  const missingRes = await checkBulkMailDnsForDomain('smarter.poker', mkFetch({
    '_dmarc.smarter.poker': ['"v=DMARC1; p=reject;"'],
  }));
  assert.equal(missingRes.severity, 'warn');
  assert.match(missingRes.detail, /missing Resend SPF record/i);
});

test('Wave 9 Law 16: chip-offer SMS transient retry & no_phone recovery, attribution source canonicalization, and retired probe filtering', () => {
  // 1. Transient Twilio errors retry; permanent/suppressed outcomes do not
  assert.equal(isRetryableChipOfferSmsError('twilio 401: authentication failed, account not active'), true);
  assert.equal(isRetryableChipOfferSmsError('twilio 429: too many requests'), true);
  assert.equal(isRetryableChipOfferSmsError('twilio 503: service unavailable'), true);
  // Twilio may have sent it: a second try is a second text (2026-12-26).
  assert.equal(isRetryableChipOfferSmsError('twilio threw: timeout'), false);
  assert.equal(isRetryableChipOfferSmsError('no_phone'), false);
  assert.equal(isRetryableChipOfferSmsError('number refused by the carrier (suppressed)'), false);
  assert.equal(isRetryableChipOfferSmsError(''), false);

  const offerSrc = read('src/lib/acquisition/kingsClubInviteOffers.mjs');
  assert.match(offerSrc, /SMS_RETRIED_TAG/);
  assert.equal(inviteOfferWork({ sms_error: 'twilio 503: down' }, '+13122340100', 0).smsRetry, true);
  assert.equal(inviteOfferWork({ sms_error: 'no_phone' }, '+13122340100', 0).smsRetry, true);

  // 2. Attribution sources merge fb/facebook -> facebook and ig/instagram -> instagram
  assert.equal(canonicalizeAttributionSource('fb'), 'facebook');
  assert.equal(canonicalizeAttributionSource('Facebook'), 'facebook');
  assert.equal(canonicalizeAttributionSource('ig'), 'instagram');
  assert.equal(canonicalizeAttributionSource('button: guest-bar'), 'button: guest-bar');

  const attrSummary = summarizeSignupAttribution([
    { user_metadata: { acquisition_utm_source: 'fb' }, app_metadata: { provider: 'facebook' } },
    { user_metadata: { acquisition_utm_source: 'facebook' }, app_metadata: { provider: 'email' } },
    { user_metadata: { acquisition_utm_source: 'ig' }, app_metadata: { provider: 'google' } },
    { user_metadata: { acquisition_utm_source: 'instagram' }, app_metadata: { provider: 'email' } },
  ]);
  const fbSrc = attrSummary.sources.find((s) => s.source === 'facebook');
  const igSrc = attrSummary.sources.find((s) => s.source === 'instagram');
  assert.equal(fbSrc?.count, 2, 'fb and facebook must roll into one canonical facebook row');
  assert.equal(igSrc?.count, 2, 'ig and instagram must roll into one canonical instagram row');
  assert.equal(attrSummary.sources.some((s) => s.source === 'fb' || s.source === 'ig'), false);

  // 3. Retired probes filtered from all admin heartbeat views & sms_errors exposed
  assert.ok(RETIRED_PROBE_NAMES.includes('video-library-stale'));
  const filtered = filterActiveProbeHeartbeats([
    { probe_name: 'legacy-signup-bridge', status: 'failed' },
    { probe_name: 'video-library-stale', status: 'partial' },
    { probe_name: 'recovery-probe', status: 'ok' },
    { probe_name: 'email-deliverability', status: 'ok' },
  ]);
  assert.deepEqual(filtered.map((r) => r.probe_name), ['recovery-probe', 'email-deliverability']);

  for (const rel of [
    'pages/admin/signup-health.js',
    'pages/api/admin/auth-health-data.js',
    'pages/admin/auth-health.js',
  ]) {
    assert.match(read(rel), /filterActiveProbeHeartbeats/, `${rel} must filter retired probes`);
  }
  assert.match(read('pages/admin/signup-health.js'), /sms_errors:/);
  assert.match(read('pages/api/admin/auth-health-data.js'), /sms_errors:/);
});

test('Wave 9 Law 17: CAPI EMQ profile+geo enrichment, non-trapping Meta IAB Google demotion, post-verify CTA+PWA prompt, and lead offer inference RPC', () => {
  // 1. CAPI EMQ enrichment wired into both complete-registration and track-event
  const capiServerSrc = read('src/lib/meta/capiServer.mjs');
  assert.match(capiServerSrc, /export async function enrichCapiUserData\(/);
  assert.match(capiServerSrc, /x-vercel-ip-city/);
  assert.match(capiServerSrc, /x-vercel-ip-country-region/);
  assert.match(capiServerSrc, /x-vercel-ip-country/);
  assert.match(read('pages/api/meta/complete-registration.js'), /enrichCapiUserData\(/);
  assert.match(read('pages/api/meta/track-event.js'), /enrichCapiUserData\(/);

  // 2. Meta IAB signup promotes Facebook 1-tap and demotes Google with explicit Safari/Chrome label + copy fallback
  const signupSrc = read('pages/auth/signup.js');
  assert.match(signupSrc, /Fastest In \$\{iabInfo\.appName \|\| 'App'\}/);
  assert.match(signupSrc, /Google Sign-In \(Requires Safari \/ Chrome\)/);
  assert.match(signupSrc, /signup-iab-google-copy-fallback/);
  assert.match(signupSrc, /signup-iab-google-demoted/);
  assert.match(signupSrc, /oauth_blocked_iab/);

  // 3. VerificationConsole done stage stays stateless and offers Play Your First Hand CTA + PWA install tip wired from verify-phone.js
  const vcSrc = read('src/components/gates/VerificationConsole.jsx');
  assert.match(vcSrc, /verify-phone-continue-now/);
  assert.match(vcSrc, /Play Your First Hand Now/);
  assert.match(vcSrc, /verify-phone-pwa-install/);
  assert.doesNotMatch(vcSrc, /useState|useEffect/, 'VerificationConsole must remain pure stateless for direct-call tests');
  assert.match(read('pages/hub/verify-phone.js'), /beforeinstallprompt/);

  // 4. Wave 9 lead offer inference migration pins installed body and keeps service_role-only grants
  const migSrc = read('supabase/migrations/20261221130917_wave9_lead_pipeline_offer_inference_pinned.sql');
  assert.match(migSrc, /md5\(pg_get_functiondef\('public\.fn_lead_pipeline_7d_summary\(integer\)'::regprocedure\)\)/);
  assert.match(migSrc, /CREATE OR REPLACE FUNCTION public\.fn_lead_pipeline_7d_summary/);
  assert.match(migSrc, /club_invite_ad_offer_map/);
  assert.match(migSrc, /REVOKE ALL ON FUNCTION public\.fn_lead_pipeline_7d_summary/);
});
