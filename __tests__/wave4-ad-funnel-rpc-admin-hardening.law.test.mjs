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

import { loadRealHumanSignupActivity } from '../src/lib/acquisition/attributionSummary.mjs';
import { firstTouchMetadata } from '../src/lib/acquisition/firstTouch.mjs';
import { runStep2AbandonmentRecovery } from '../src/lib/acquisition/step2Recovery.mjs';
import {
  reconcileTicketQueueStatuses,
  evaluateSilentFunnelHealth,
} from '../src/lib/acquisition/ticketQueueReconcile.mjs';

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
