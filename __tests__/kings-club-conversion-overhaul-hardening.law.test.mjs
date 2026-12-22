/**
 * Root-Cause Regression Laws for the 2026-12-20 Kings Club Conversion Overhaul.
 *
 * Pure Node ESM (zero external deps) so CHECK 8 runs every law on every PR.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  normalizeLeadPhoneDigits,
  hashPhoneForLeadMatch,
  lookupLeadPrefillByPhone,
} from '../src/lib/meta/leadPhoneMatch.mjs';
import { buildLeadFollowupEmail } from '../src/lib/meta/leadAdsWebhook.mjs';
import { lookupAndMatchLeadId } from '../src/lib/meta/capiReceipts.mjs';
import {
  reconcileTicketQueueStatuses,
  flushPendingMetaCapiReceipts,
  evaluateSilentFunnelHealth,
} from '../src/lib/acquisition/ticketQueueReconcile.mjs';
import { buildPokerAliasSuggestions } from '../src/lib/pokerAliasSuggestions.mjs';
import { fetchClubInvitePulse, clearClubInvitePulseCache } from '../src/lib/clubInvitePulse.mjs';
import { buildAdIdRoiLeaderboard } from '../src/lib/meta/adCreativeRoi.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('LAW 1: Route B Phone Number Match normalizes, hashes, decrypts sealed payload, and wires API + /auth/signup', async () => {
  assert.equal(normalizeLeadPhoneDigits('+1 (312) 555-0199'), '3125550199');
  assert.equal(normalizeLeadPhoneDigits('312-555-0199'), '3125550199');
  assert.equal(normalizeLeadPhoneDigits('123'), '');
  const hashA = hashPhoneForLeadMatch('+1 (312) 555-0199');
  const hashB = hashPhoneForLeadMatch('3125550199');
  assert.equal(hashA.length, 64);
  assert.equal(hashA, hashB, 'US 10-digit and +1 11-digit phones must produce the same SHA-256 hash');

  const mockDb = {
    from(table) {
      assert.equal(table, 'meta_lead_ads_intake');
      let eqVal = null;
      return {
        select() { return this; },
        eq(_col, val) { eqVal = val; return this; },
        gte() { return this; },
        order() { return this; },
        limit() { return this; },
        async maybeSingle() {
          return {
            data: eqVal === hashA
              ? { leadgen_id: '99887766', first_name: 'Mike', encrypted_prefill: 'sealed-tok-1', created_at: new Date().toISOString() }
              : null,
            error: null,
          };
        },
      };
    },
  };

  const matched = await lookupLeadPrefillByPhone(mockDb, {
    phone: '(312) 555-0199',
    openTokenFn: (tok) => tok === 'sealed-tok-1'
      ? { firstName: 'Mike', lastName: 'Keller', email: 'mike@example.com', phone: '3125550199' }
      : null,
  });
  assert.equal(matched.matched, true);
  assert.equal(matched.firstName, 'Mike');
  assert.equal(matched.lastName, 'Keller');
  assert.equal(matched.email, 'mike@example.com');
  assert.equal(matched.phone, '3125550199');

  const missed = await lookupLeadPrefillByPhone(mockDb, {
    phone: '(312) 555-9999',
    openTokenFn: () => null,
  });
  assert.equal(missed.matched, false);

  const apiSrc = readRepo('pages/api/auth/lead-phone-match.js');
  assert.match(apiSrc, /writePrefillCookie\(res,\s*\{\},\s*undefined/, 'Route B API must write HttpOnly prefill & verify-phone cookies');
  assert.match(apiSrc, /route_b_match/, 'Route B API must log route_b_match telemetry');

  const signupSrc = readRepo('pages/auth/signup.js');
  assert.match(signupSrc, /signup-route-b-phone-match/, 'signup.js must render the Route B phone match bar');
  assert.match(signupSrc, /\/api\/auth\/lead-phone-match/, 'signup.js must call /api/auth/lead-phone-match');
});

test('LAW 2: 24h/72h lead follow-ups schedule even when Mac Lead Watcher sent welcome, carry encrypted ?p= URLs, and cancel on phone match', async () => {
  const encryptedUrl = 'https://smarter.poker/i/ZG9YGMZ?p=sealedCipher123';
  const d1 = buildLeadFollowupEmail({
    day: 1,
    firstName: 'Dan',
    email: 'lead@example.com',
    phone: '3125550199',
    leadgenId: '12345678',
    inviteCode: 'ZG9YGMZ',
    signupUrlOverride: encryptedUrl,
  });
  assert.equal(d1.signupUrl, encryptedUrl);
  assert.ok(!d1.html.includes('lead@example.com'), 'encrypted follow-up HTML must never leak raw email into link');
  assert.ok(!d1.text.includes('3125550199'), 'encrypted follow-up text must never leak raw phone into link');

  const webhookSrc = readRepo('pages/api/webhooks/meta-leads.js');
  const welcomeBlockIdx = webhookSrc.indexOf('if (!alreadyEmailed && email)');
  const followupBlockIdx = webhookSrc.indexOf('if (email && !alreadyMatched)');
  assert.ok(welcomeBlockIdx > 0, 'meta-leads webhook must still guard duplicate welcome emails');
  assert.ok(followupBlockIdx > welcomeBlockIdx, 'Day 1 / Day 3 follow-ups must run in their own unnested if (email && !alreadyMatched) block');
  assert.match(webhookSrc, /phone_sha256:\s*phoneSha256/, 'meta-leads webhook must persist phone_sha256');
  assert.match(webhookSrc, /encrypted_prefill:\s*prefillToken/, 'meta-leads webhook must persist sealed encrypted_prefill');

  // Behavioral check: lookupAndMatchLeadId matches by phone_sha256 when email misses and cancels Resend follow-ups
  const cancelledIds = [];
  const updatedPatches = [];
  const phoneHash = hashPhoneForLeadMatch('3125550199');
  const mockDb = {
    from(table) {
      assert.equal(table, 'meta_lead_ads_intake');
      let eqCol = null;
      let eqVal = null;
      return {
        select() { return this; },
        eq(col, val) { eqCol = col; eqVal = val; return this; },
        order() { return this; },
        limit() { return this; },
        async maybeSingle() {
          return {
            data: eqCol === 'phone_sha256' && eqVal === phoneHash
              ? {
                  leadgen_id: '88776655',
                  matched_user_id: null,
                  followup_24h_email_id: 're_d1_abc',
                  followup_72h_email_id: 're_d3_xyz',
                  followups_cancelled_at: null,
                }
              : null,
            error: null,
          };
        },
        update(patch) {
          updatedPatches.push(patch);
          return {
            eq() { return { select: async () => ({ data: [{ leadgen_id: '88776655' }], error: null }) }; },
          };
        },
      };
    },
  };
  const matchedLead = await lookupAndMatchLeadId(mockDb, {
    email: 'different-email@example.com',
    phone: '(312) 555-0199',
    userId: 'user-phone-match-1',
    env: { RESEND_API_KEY: 're_test_key' },
    fetchImpl: async (url) => {
      cancelledIds.push(url);
      return { ok: true };
    },
  });
  assert.equal(matchedLead, '88776655', 'must match Meta lead by phone_sha256 when email differs');
  assert.equal(cancelledIds.length, 2, 'must cancel both Day 1 and Day 3 scheduled Resend emails');
  assert.equal(updatedPatches[0].matched_user_id, 'user-phone-match-1');
  assert.ok(updatedPatches[0].followups_cancelled_at);
});

test('LAW 3: ticket-queue reconciliation syncs stale club_joined/phone_verified/first_hand_played and silent-failure alerts detect CAPI & follow-up stalls', async () => {
  const queueUpdates = [];
  const mockDb = {
    from(table) {
      return {
        select() { return this; },
        or() { return this; },
        eq() { return this; },
        in() { return this; },
        gte() { return this; },
        lte() { return this; },
        is() { return this; },
        order() { return this; },
        limit() {
          if (table === 'club_invite_ticket_queue') {
            return Promise.resolve({
              data: [{ id: 'q-1', user_id: 'u-1', club_id: 'c-1', club_joined: false, phone_verified: false, first_hand_played: false }],
              error: null,
            });
          }
          if (table === 'meta_conversion_receipts') {
            return Promise.resolve({
              data: [
                { event_name: 'CompleteRegistration', meta_sent: false },
                { event_name: 'CompleteRegistration', meta_sent: false },
                { event_name: 'PhoneVerified', meta_sent: false },
              ],
              error: null,
            });
          }
          if (table === 'meta_lead_ads_intake') {
            return Promise.resolve({
              data: [
                { leadgen_id: '1', matched_user_id: null, followup_24h_email_id: null },
                { leadgen_id: '2', matched_user_id: null, followup_24h_email_id: null },
                { leadgen_id: '3', matched_user_id: null, followup_24h_email_id: null },
              ],
              error: null,
            });
          }
          if (table === 'club_invite_funnel_events') {
            return Promise.resolve({
              data: Array.from({ length: 5 }, () => ({ step: 'oauth_error', provider: 'google' })),
              error: null,
            });
          }
          return Promise.resolve({ data: [], error: null });
        },
        then(resolve) {
          if (table === 'club_members') {
            return Promise.resolve({ data: [{ user_id: 'u-1', club_id: 'c-1', hands_played: 12 }], error: null }).then(resolve);
          }
          if (table === 'profiles') {
            return Promise.resolve({ data: [{ id: 'u-1', phone_verified: true }], error: null }).then(resolve);
          }
          if (table === 'meta_conversion_receipts') {
            return Promise.resolve({ data: [{ user_id: 'u-1' }], error: null }).then(resolve);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve);
        },
        update(patch) {
          queueUpdates.push(patch);
          return { eq: async () => ({ error: null }) };
        },
      };
    },
  };

  const rec = await reconcileTicketQueueStatuses(mockDb);
  assert.equal(rec.updated, 1);
  assert.equal(rec.clubJoinedSynced, 1);
  assert.equal(rec.phoneVerifiedSynced, 1);
  assert.equal(rec.firstHandSynced, 1);
  assert.equal(queueUpdates[0].club_joined, true);
  assert.equal(queueUpdates[0].phone_verified, true);
  assert.equal(queueUpdates[0].first_hand_played, true);

  const healthMissing = await evaluateSilentFunnelHealth(mockDb, { env: {} });
  assert.equal(healthMissing.ok, false);
  const issueCodes = healthMissing.issues.map((i) => i.code);
  assert.ok(issueCodes.includes('meta_capi_token_missing'));
  assert.ok(issueCodes.includes('meta_lead_followups_stalled'));
  assert.ok(issueCodes.includes('oauth_error_spike'));

  const healthZeroDelivery = await evaluateSilentFunnelHealth(mockDb, { env: { META_CAPI_TOKEN: 'EAAG_test_token' } });
  assert.ok(healthZeroDelivery.issues.some((i) => i.code === 'meta_capi_zero_delivery'));

  // Verify live endpoint wiring
  assert.match(readRepo('pages/api/sms/verify-otp.js'), /club_invite_ticket_queue[\s\S]*phone_verified:\s*true/);
  assert.match(readRepo('pages/api/meta/track-event.js'), /club_invite_ticket_queue[\s\S]*first_hand_played:\s*true/);
  assert.match(readRepo('pages/api/cron/signup-welcome-back.js'), /runTicketQueueReconcileAndAlerts/);
  assert.match(readRepo('pages/api/admin/host-ticket-action.js'), /reconcile_queue[\s\S]*generate_prefill_link/);
});

test('LAW 4: signup-details resolves real Google/Facebook OAuth provider and sends host auto-welcome notification', () => {
  const detailsSrc = readRepo('pages/api/profile/signup-details.js');
  assert.match(detailsSrc, /account\.app_metadata\?\.provider[\s\S]*account\.identities\[0\]\?\.provider/);
  assert.match(detailsSrc, /authMethod:\s*resolvedAuthProvider/);
  assert.match(detailsSrc, /club_host_auto_welcome/, 'signup-details must send automatic in-app welcome message from club host');
});

test('LAW 5: smart poker alias suggestions, email typo autofix, Meta IAB Google demotion, and retargeting pixel events', () => {
  const suggestions = buildPokerAliasSuggestions({ firstName: 'Michael', lastName: 'Keller', takenAlias: 'MichaelK45' });
  assert.equal(suggestions.length, 3);
  for (const s of suggestions) {
    assert.match(s, /^[A-Za-z0-9_]{4,18}$/);
    assert.notEqual(s.toLowerCase(), 'michaelk45');
  }

  const signupSrc = readRepo('pages/auth/signup.js');
  assert.match(signupSrc, /signup-email-typo-pill[\s\S]*typo_autofix/);
  assert.match(signupSrc, /buildPokerAliasSuggestions[\s\S]*signup-alias-suggestions/);
  assert.match(signupSrc, /signup-iab-google-demoted/);
  assert.match(signupSrc, /oauth_blocked_iab/);
  assert.match(signupSrc, /InviteSignupViewed[\s\S]*InviteStep2Started/);
});

test('LAW 6: cached club pulse, historical Player... Hub nudge, and per-Ad-ID ROI leaderboard work and are wired', async () => {
  clearClubInvitePulseCache();
  let clubQueryCount = 0;
  const pulseDb = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        in() { return this; },
        gte() { return this; },
        order() { return this; },
        limit: async () => ({
          data: table === 'tournaments' ? [{ name: 'Sunday Kings Freeroll', start_time: '2026-12-21T01:00:00Z' }] : [],
          error: null,
        }),
        maybeSingle: async () => {
          clubQueryCount += 1;
          return { data: { id: 'club-uuid-1', member_count: 142 }, error: null };
        },
      };
    },
  };
  const p1 = await fetchClubInvitePulse(pulseDb, { clubUuid: 'club-uuid-1', nowMs: 1000 });
  const p2 = await fetchClubInvitePulse(pulseDb, { clubUuid: 'club-uuid-1', nowMs: 2000 });
  assert.equal(p1.memberCount, 142);
  assert.equal(p1.nextTournament.name, 'Sunday Kings Freeroll');
  assert.equal(p2.memberCount, 142);
  assert.equal(clubQueryCount, 1, 'pulse must be cached for 60s');

  const roiDb = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        in() { return this; },
        gte() { return this; },
        limit: async () => ({
          data: table === 'meta_lead_ads_intake'
            ? [
                { ad_id: 'ad_winner_1', matched_user_id: 'u1', followup_24h_email_id: 'f1' },
                { ad_id: 'ad_winner_1', matched_user_id: 'u2', followup_24h_email_id: null },
                { ad_id: 'ad_dud_2', matched_user_id: null, followup_24h_email_id: 'f2' },
              ]
            : [],
          error: null,
        }),
        then(resolve) {
          if (table === 'club_members') return Promise.resolve({ data: [{ user_id: 'u1', hands_played: 5 }, { user_id: 'u2', hands_played: 0 }], error: null }).then(resolve);
          if (table === 'profiles') return Promise.resolve({ data: [{ id: 'u1', phone_verified: true }], error: null }).then(resolve);
          if (table === 'meta_conversion_receipts') return Promise.resolve({ data: [{ user_id: 'u1' }], error: null }).then(resolve);
          return Promise.resolve({ data: [], error: null }).then(resolve);
        },
      };
    },
  };
  const roi = await buildAdIdRoiLeaderboard(roiDb);
  assert.equal(roi[0].adId, 'ad_winner_1');
  assert.equal(roi[0].leads, 2);
  assert.equal(roi[0].kingsClubJoined, 2);
  assert.equal(roi[0].phoneVerified, 1);
  assert.equal(roi[0].firstHandPlayed, 1);
  assert.equal(roi[0].joinRatePct, 100);

  const hubSrc = readRepo('pages/hub/index.js');
  assert.match(hubSrc, /placeholderAliasNudge[\s\S]*\^Player\[0-9a-f\]\{8,\}/);

  const adminSrc = readRepo('pages/admin/signup-health.js');
  assert.match(adminSrc, /funnel-pipeline-health-strip/);
  assert.match(adminSrc, /sync-ticket-queue-btn/);
  assert.match(adminSrc, /meta-ad-id-roi-table/);
});

test('LAW 7: Route B and diagnostic funnel migration exists and preserves RLS/constraints', () => {
  const sql = readRepo('supabase/migrations/20261220151000_kings_club_route_b_prefill_and_funnel_diagnostics.sql');
  assert.match(sql, /ADD COLUMN IF NOT EXISTS phone_sha256 TEXT/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS encrypted_prefill TEXT/);
  assert.match(sql, /club_invite_funnel_events_step_check/);
  assert.match(sql, /'oauth_blocked_iab'[\s\S]*'route_b_match'[\s\S]*'typo_autofix'/);
});

test('LAW 8: 7-day unsent CAPI receipts replay cleanly, missing ticket-queue rows backfill from attributions, and lead-prefill-link schedules follow-ups & persists ad_id', async () => {
  // 1. flushPendingMetaCapiReceipts replays unsent receipts with original eventTime & marks meta_sent=true
  const replayed = [];
  const markedSent = [];
  const capiDb = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        gte() { return this; },
        order() { return this; },
        in() { return this; },
        limit: async () => ({
          data: table === 'meta_conversion_receipts'
            ? [{
                user_id: 'u-capi-1',
                event_name: 'CompleteRegistration',
                dedupe_key: 'once',
                event_id: 'reg_u-capi-1',
                lead_id: '99112233',
                created_at: new Date(Date.now() - 3600_000).toISOString(),
              }]
            : [],
          error: null,
        }),
        then(resolve) {
          if (table === 'profiles') {
            return Promise.resolve({
              data: [{ id: 'u-capi-1', email: 'player@example.com', full_name: 'Dan Tester', city: 'Chicago', state: 'IL', country: 'US' }],
              error: null,
            }).then(resolve);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve);
        },
        update(patch) {
          markedSent.push(patch);
          return { eq() { return this; }, then(resolve) { return Promise.resolve({ error: null }).then(resolve); } };
        },
      };
    },
  };

  // No-op when META_CAPI_TOKEN is unset
  const skipped = await flushPendingMetaCapiReceipts(capiDb, { env: {} });
  assert.equal(skipped.enabled, false);
  assert.equal(skipped.sent, 0);

  // Replays and stamps meta_sent=true when META_CAPI_TOKEN is set
  const flushed = await flushPendingMetaCapiReceipts(capiDb, {
    env: { META_CAPI_TOKEN: 'EAA_test_token' },
    sendEventFn: async (evt) => {
      replayed.push(evt);
      return { sent: true };
    },
  });
  assert.equal(flushed.enabled, true);
  assert.equal(flushed.sent, 1);
  assert.equal(replayed[0].eventName, 'CompleteRegistration');
  assert.equal(replayed[0].eventId, 'reg_u-capi-1');
  assert.equal(replayed[0].leadId, '99112233');
  assert.ok(Number.isInteger(replayed[0].eventTime), 'replayed CAPI event must preserve original eventTime');
  assert.equal(markedSent[0].meta_sent, true);

  // 2. lead-prefill-link persists ad_id and schedules encrypted ?p= Day 1 & Day 3 follow-ups
  const linkApiSrc = readRepo('pages/api/internal/lead-prefill-link.js');
  assert.match(linkApiSrc, /ad_id:\s*adId/, 'lead-prefill-link must persist ad_id for Per-Ad-ID ROI leaderboard');
  assert.match(linkApiSrc, /buildLeadFollowupEmail[\s\S]*signupUrlOverride:\s*(?:emailUrl|url)/, 'lead-prefill-link must schedule Day 1 / Day 3 follow-ups with encrypted ?p= URL');
  assert.match(linkApiSrc, /body\.skipFollowups\s*!==\s*true/, 'lead-prefill-link must honor skipFollowups to avoid duplicate sends');

  // 3. host-ticket-action reconcile_queue triggers flushPendingMetaCapiReceipts too
  const hostActionSrc = readRepo('pages/api/admin/host-ticket-action.js');
  assert.match(hostActionSrc, /flushPendingMetaCapiReceipts\(adm\)/);
});
