/**
 * LAW: Kings Club Paid Ad Offer Auto-Payout (25-Chip Bankroll Builder & 35-Chip Tournament Ticket)
 *
 * Enforces owner requirements (Dan, 2026-12-20):
 *   1. Both Verified Phone (Twilio SMS) AND Verified Email (profiles.email_verified)
 *      plus chosen real Poker Alias & active Kings Club (#25450) membership required.
 *   2. 35-chip tournament tickets expire after 30 days (enforced by DB trigger guard
 *      AND hourly expiry sweep that refunds 35 chips back to Midway Union promo_wallet).
 *   3. Daily auto-payout safety cap of 50/day pauses excess signups into manual review.
 *   4. Zero edits to hash-pinned Club Arena cashier RPCs; full balanced ledger invariant.
 *   5. Offer attribution flows cleanly through /i/<code>, ?p= tokens, Route B phone match,
 *      signup branding, verify-otp, email/verify, join-club, cron sweep, and /admin/signup-health.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  KINGS_CLUB_AD_OFFERS,
  KINGS_CLUB_AD_OFFER_DAILY_CAP,
  describeKingsClubAdOffer,
  inferKingsClubAdOfferFromCampaign,
  normalizeKingsClubAdOffer,
} from '../src/lib/acquisition/kingsClubAdOffers.mjs';
import {
  attemptKingsClubAdOfferAutoPayout,
  buildAutoPayoutConfirmationEmail,
  lookupNextKingsClub35Tournament,
  resolveUserKingsClubAdOffer,
  runKingsClubAdOfferSweep,
  seedKingsClubAdOffer,
  sendDuplicateAccountDenialMessengerNotice,
} from '../src/lib/acquisition/kingsClubAdOfferPayout.mjs';
import {
  generateSixDigitEmailCode,
  hashEmailVerifyCode,
  verifyEmailVerifyCodeHash,
  hashClaimIpAddress,
  maskEmailAddress,
} from '../src/lib/email/emailVerifyCode.mjs';
import { resolveClubInvitePromo } from '../src/lib/clubInvitePromo.mjs';
import { sealPrefillToken, openPrefillToken } from '../src/lib/signupPrefillToken.js';
import { writePrefillCookie, takePrefillCookie } from '../src/lib/signupPrefill.mjs';
import { sendEmailVerification } from '../src/lib/email/sendEmailVerification.mjs';
import { buildLeadRecoveryEmail, buildLeadFollowupEmail } from '../src/lib/meta/leadAdsWebhook.mjs';

const ROOT = process.cwd();
const readRepo = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('offer classifier normalizes explicit tags and matches live Meta ad names accurately', () => {
  assert.equal(KINGS_CLUB_AD_OFFER_DAILY_CAP, 50);
  assert.equal(KINGS_CLUB_AD_OFFERS.chips25.amount, 25);
  assert.equal(KINGS_CLUB_AD_OFFERS.chips25.expiryDays, null);
  assert.equal(KINGS_CLUB_AD_OFFERS.ticket35.amount, 35);
  assert.equal(KINGS_CLUB_AD_OFFERS.ticket35.expiryDays, 30);

  assert.equal(normalizeKingsClubAdOffer('chips25'), 'chips25');
  assert.equal(normalizeKingsClubAdOffer('25'), 'chips25');
  assert.equal(normalizeKingsClubAdOffer('bankroll_builder'), 'chips25');
  assert.equal(normalizeKingsClubAdOffer('ticket35'), 'ticket35');
  assert.equal(normalizeKingsClubAdOffer('35'), 'ticket35');
  assert.equal(normalizeKingsClubAdOffer('nightly_35k'), 'ticket35');
  assert.equal(normalizeKingsClubAdOffer('1000_free_chips'), null);
  assert.equal(normalizeKingsClubAdOffer(''), null);

  // Live Meta ads from Dan's account
  assert.equal(
    inferKingsClubAdOfferFromCampaign({ adName: 'New Leads Ad - Bankroll Ad 3 v10' }),
    'chips25',
  );
  assert.equal(
    inferKingsClubAdOfferFromCampaign({ adName: 'New Leads Ad - Nightly 35K Free Ticket 4C' }),
    'ticket35',
  );
  assert.equal(
    inferKingsClubAdOfferFromCampaign({ adName: 'New Leads Ad - Nightly 35K Trailer v6' }),
    'ticket35',
  );
  // Generic / bounty Facebook ads default to chips25 when identified as Facebook/Meta traffic (Dan 2026-12-21),
  // while bare adName without isMetaLead still lets club_invite_ad_offer_map overrides win first.
  assert.equal(
    inferKingsClubAdOfferFromCampaign({ adName: 'New Leads Ad - Lightning Ad 1 v10', isMetaLead: true }),
    'chips25',
  );
  assert.equal(
    inferKingsClubAdOfferFromCampaign({ adName: 'Deposit Players Mystery Bounty', isMetaLead: true }),
    'chips25',
  );
  assert.equal(
    inferKingsClubAdOfferFromCampaign({ utmSource: 'fb', utmCampaign: '120249420838370539' }),
    'chips25',
  );
  assert.equal(
    inferKingsClubAdOfferFromCampaign({ adName: 'New Leads Ad - Lightning Ad 1 v10' }),
    null,
  );
  // Non-Facebook unknown campaigns still fail closed to null
  assert.equal(
    inferKingsClubAdOfferFromCampaign({ utmCampaign: 'random_organic_promo' }),
    null,
  );
  // clubJoinBenefits only labels ticket35 as Tournament Ticket; chips25 & default rows show Promo Chips
  const benefitsSrc = readRepo('src/lib/notifications/clubJoinBenefits.mjs');
  assert.match(benefitsSrc, /row\.offer_type === 'ticket35' \? 'Tournament Ticket' : 'Promo Chips'/);
  assert.equal(describeKingsClubAdOffer('ticket35')?.expiryDays, 30);
});

test('encrypted ?p= prefill token round-trips offer, adId, and formId securely', () => {
  const secret = 'test-signing-secret-for-kings-club-ad-offer-unit-test';
  const token = sealPrefillToken(
    {
      firstName: 'Mike',
      lastName: 'K',
      email: 'mike@example.com',
      phone: '5125550199',
      offer: 'ticket35',
      adId: '120249378908140539',
      formId: '1175032342182015',
    },
    { secret },
  );
  assert.ok(token);
  const opened = openPrefillToken(token, { secret });
  assert.equal(opened?.firstName, 'Mike');
  assert.equal(opened?.offer, 'ticket35');
  assert.equal(opened?.adId, '120249378908140539');
  assert.equal(opened?.formId, '1175032342182015');
});

test('resolveClubInvitePromo dynamically tailors Kings Club copy for chips25, ticket35, and default invites', () => {
  const base = {
    kind: 'club',
    code: 'ZG9YGMZ',
    clubNumber: '25450',
    clubName: 'KINGS CLUB',
    inviterName: 'Dan Bekavac',
    alias: 'KingFish',
    playerNumber: '1',
  };
  const chips = resolveClubInvitePromo({ ...base, adOffer: 'chips25' });
  assert.equal(chips.adOffer, 'chips25');
  assert.match(chips.step1Promise, /25 Free Bankroll Builder Chips/);
  assert.match(chips.step1Promise, /Verify Your Phone & Email/);

  const ticket = resolveClubInvitePromo({ ...base, adOffer: 'ticket35' });
  assert.equal(ticket.adOffer, 'ticket35');
  assert.match(ticket.step1Promise, /35 Free Tournament Ticket/);
  assert.match(ticket.step2Subline, /Valid 30 Days/);

  const plain = resolveClubInvitePromo(base);
  assert.equal(plain.adOffer, null);
  assert.match(plain.completionTicketLine, /Send This Username To Your Host/);
});

test('sendEmailVerification tailors email subject and CTA for chips25 and ticket35 offers', async () => {
  const sent = [];
  const mockSend = async (msg) => {
    sent.push(msg);
    return { ok: true, id: 'email_1' };
  };
  await sendEmailVerification({
    userId: '11111111-1111-4111-8111-111111111111',
    email: 'player@example.com',
    adOffer: 'chips25',
    send: mockSend,
    secret: 'test-verify-secret-key-123456',
  });
  await sendEmailVerification({
    userId: '22222222-2222-4222-8222-222222222222',
    email: 'player2@example.com',
    adOffer: 'ticket35',
    send: mockSend,
    secret: 'test-verify-secret-key-123456',
  });
  assert.equal(sent.length, 2);
  assert.match(sent[0].subject, /25 Free KINGS CLUB Chips/);
  assert.match(sent[1].subject, /35 KINGS CLUB Tournament Ticket/);
  assert.match(sent[1].html, /valid for 30 days/i);
});

test('attemptKingsClubAdOfferAutoPayout invokes RPC, sends player confirmation, and only updates the existing host card', async () => {
  const rpcCalls = [];
  const emails = [];
  const ownerNotices = [];
  const fakeDb = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        is() { return this; },
        order() { return this; },
        limit() { return this; },
        maybeSingle: async () => {
          if (table === 'club_invite_promo_offers') {
            return { data: { offer_type: 'ticket35', invite_code: 'ZG9YGMZ', status: 'pending' } };
          }
          if (table === 'profiles') {
            return { data: { username: 'AceHigh77' } };
          }
          return { data: null };
        },
        upsert: async () => ({ error: null }),
        update() { return this; },
      };
    },
    rpc: async (name, args) => {
      rpcCalls.push({ name, args });
      if (name === 'fn_claim_kings_club_ad_offer') {
        return {
          data: {
            success: true,
            replayed: false,
            status: 'auto_issued',
            offer_type: 'ticket35',
            amount: 35,
            ticket_id: '33333333-3333-4333-8333-333333333333',
            transaction_id: '44444444-4444-4444-8444-444444444444',
            expires_at: '2027-01-19T18:00:00.000Z',
            today_count: 1,
            daily_cap: 50,
          },
          error: null,
        };
      }
      if (name === 'fn_expire_kings_club_ad_promo_tickets') {
        return { data: { success: true, expired_count: 2, failed_count: 0 }, error: null };
      }
      return { data: null, error: null };
    },
  };

  const resolved = await resolveUserKingsClubAdOffer(fakeDb, { userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
  assert.equal(resolved?.offerType, 'ticket35');

  const seeded = await seedKingsClubAdOffer(fakeDb, {
    userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    offerType: 'ticket35',
  });
  assert.equal(seeded.seeded, true);

  const res = await attemptKingsClubAdOfferAutoPayout(fakeDb, {
    userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    email: 'ace@example.com',
    sendEmail: async (m) => { emails.push(m); return { ok: true }; },
    notifyOwner: async (n) => { ownerNotices.push(n); },
  });
  assert.equal(res.success, true);
  assert.equal(res.status, 'auto_issued');
  assert.equal(res.amount, 35);
  assert.equal(rpcCalls[0].name, 'fn_claim_kings_club_ad_offer');
  assert.equal(emails.length, 1);
  assert.match(emails[0].subject, /35 Free KINGS CLUB Tournament Ticket/);
  assert.deepEqual(ownerNotices, []);
  assert.deepEqual(rpcCalls.map((c) => c.name), ['fn_claim_kings_club_ad_offer', 'fn_get_or_create_conversation']);

  const sweep = await runKingsClubAdOfferSweep(fakeDb, { limit: 25 });
  assert.equal(sweep.expiredCount, 2);

  const chipsEmail = buildAutoPayoutConfirmationEmail({ offerType: 'chips25', username: 'Grinder99' });
  assert.match(chipsEmail.subject, /25 Free Bankroll Builder Chips/);
});

test('SQL migration enforces dual verification, 30-day expiry, 50/day cap, and balanced ledger without altering pinned cashier RPCs', () => {
  const sql = [
    readRepo('supabase/migrations/20261220180500_kings_club_ad_offer_autopayout_schema.sql'),
    readRepo('supabase/migrations/20261220180501_kings_club_ad_offer_autopayout_rpcs.sql'),
    readRepo('supabase/migrations/20261220180502_kings_club_ad_offer_autopayout_triggers.sql'),
  ].join('\n');
  // Dual verification (phone AND email)
  assert.match(sql, /v_profile\.phone_verified IS DISTINCT FROM true/);
  assert.match(sql, /v_profile\.email_verified IS DISTINCT FROM true/);
  // 30-day expiration (trigger guard + hourly sweep refunding to Midway Union promo_wallet)
  assert.match(sql, /interval '30 days'/);
  assert.match(sql, /trg_ca_union_promo_ticket_expiry_guard/);
  assert.match(sql, /fn_expire_kings_club_ad_promo_tickets/);
  assert.match(sql, /set_config\('app\.ledger_category', 'refund', true\)/);
  assert.doesNotMatch(sql, /'escrow_release'/);
  // Promo play-through trigger on ticket redemption
  assert.match(sql, /trg_ca_union_promo_ticket_play_through/);
  assert.match(sql, /fn_ca_promo_play_through_record_grant/);
  // Daily cap of 50/day
  assert.match(sql, /kings_club_ad_offer_daily_cap', 50/);
  // Exact Midway Union promo wallet debit -> escrow with club_id declaration
  assert.match(sql, /fade0000-0000-0000-0000-000000000001/);
  assert.match(sql, /set_config\('app\.ledger_category', 'ticket_issue', true\)/);
  assert.match(sql, /set_config\('app\.ledger_autoledger_club_id', v_offer\.club_id::text, true\)/);
  // Must NEVER redefine hash-pinned Club Arena cashier RPCs
  assert.doesNotMatch(sql, /FUNCTION\s+public\.fn_redeem_tournament_ticket/i);
  assert.doesNotMatch(sql, /FUNCTION\s+public\.fn_cancel_tournament_ticket/i);
  assert.doesNotMatch(sql, /FUNCTION\s+public\.fn_ca_use_cashier_entry_ticket/i);
  assert.doesNotMatch(sql, /FUNCTION\s+public\.fn_cashier_promo_ticket_send/i);
  // Service-role only ACL
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.fn_claim_kings_club_ad_offer/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.fn_expire_kings_club_ad_promo_tickets/);
  // Brand-new functions must use plain CREATE FUNCTION (never unpinned CREATE OR REPLACE)
  assert.doesNotMatch(sql, /CREATE\s+OR\s+REPLACE\s+FUNCTION/i);
  // All 3 installed migrations must match supabase/history/installed-after-baseline.json byte-for-byte
  const installedHistory = JSON.parse(readRepo('supabase/history/installed-after-baseline.json'));
  const byPath = new Map((installedHistory.files || []).map((f) => [f.path, f]));
  for (const rel of [
    'supabase/migrations/20261220180500_kings_club_ad_offer_autopayout_schema.sql',
    'supabase/migrations/20261220180501_kings_club_ad_offer_autopayout_rpcs.sql',
    'supabase/migrations/20261220180502_kings_club_ad_offer_autopayout_triggers.sql',
  ]) {
    const entry = byPath.get(rel);
    assert.ok(entry, `${rel} must be recorded in supabase/history/installed-after-baseline.json`);
    const actualHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
    assert.equal(entry.sha256, actualHash, `${rel} sha256 must match installed-after-baseline.json`);
    assert.match(String(entry.installedVersion || ''), /^\d{14}$/);
  }
});

test('all signup, verification, join, cron, and admin routes are wired cleanly', () => {
  assert.match(readRepo('pages/i/[code].js'), /inferKingsClubAdOfferFromCampaign/);
  assert.match(readRepo('pages/auth/signup.js'), /club-invite-offer-badge/);
  assert.match(readRepo('pages/api/auth/lead-phone-match.js'), /upgradeSignupReferralOffer/);
  assert.match(readRepo('pages/api/profile/signup-details.js'), /seedKingsClubAdOffer/);
  assert.match(readRepo('pages/api/meta/complete-registration.js'), /seedKingsClubAdOffer/);
  assert.match(readRepo('pages/api/sms/verify-otp.js'), /attemptKingsClubAdOfferAutoPayout/);
  assert.match(readRepo('pages/api/email/verify.js'), /attemptKingsClubAdOfferAutoPayout/);
  assert.match(readRepo('pages/api/club-arena/join-club.js'), /attemptKingsClubAdOfferAutoPayout/);
  assert.match(readRepo('pages/api/cron/signup-welcome-back.js'), /runKingsClubAdOfferSweep/);
  assert.match(readRepo('pages/api/admin/host-ticket-action.js'), /approve_and_payout/);
  assert.match(readRepo('pages/admin/signup-health.js'), /Auto-Payout Offer/);
});

test('HARDENING: ticket cancel guard, escrow entity parity, Meta webhook ad_name, offer emails, prefill adId/formId, verify-phone banner, and admin decline lockstep', () => {
  // 1 & 2. Hardening SQL migrations pin installed bodies, block unauthorized cancel,
  // bind tournament_ticket_issue escrow_entity_id, and match installed-after-baseline.json.
  const hardRpcs = readRepo('supabase/migrations/20261220213025_kings_club_ad_offer_hardening_rpcs.sql');
  const hardTrgs = readRepo('supabase/migrations/20261220213033_kings_club_ad_offer_hardening_triggers.sql');
  assert.match(hardRpcs, /md5\(pg_get_functiondef\(to_regprocedure\(v_row\.sig\)\)\)/);
  assert.match(hardRpcs, /app\.ca_union_promo_ticket_expire/);
  assert.match(hardRpcs, /ELSIF OLD\.status = 'issued' AND NEW\.status = 'cancelled' THEN/);
  assert.match(hardRpcs, /'tournament_ticket_issue'/);
  assert.match(hardRpcs, /'funding_source', 'union_promo_wallet'/);
  assert.match(hardRpcs, /ORDER BY \(cl\.from_entity_id = NEW\.id\) DESC/);
  assert.match(hardTrgs, /NEW\.status IN \('redeemed', 'cancelled'\)/);

  const installedHistory = JSON.parse(readRepo('supabase/history/installed-after-baseline.json'));
  const byPath = new Map((installedHistory.files || []).map((f) => [f.path, f]));
  for (const rel of [
    'supabase/migrations/20261220213025_kings_club_ad_offer_hardening_rpcs.sql',
    'supabase/migrations/20261220213033_kings_club_ad_offer_hardening_triggers.sql',
  ]) {
    const entry = byPath.get(rel);
    assert.ok(entry, `${rel} must be recorded in supabase/history/installed-after-baseline.json`);
    const actualHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
    assert.equal(entry.sha256, actualHash, `${rel} sha256 must match installed-after-baseline.json`);
  }

  // 3. Direct Meta Graph fetch requests ad_name & lead emails tailor for chips25/ticket35
  const webhookLib = readRepo('src/lib/meta/leadAdsWebhook.mjs');
  assert.match(webhookLib, /fields=field_data,ad_id,ad_name,adgroup_id,form_id/);
  assert.match(readRepo('pages/api/webhooks/meta-leads.js'), /offerType: offerType \|\| ''/);
  assert.match(readRepo('pages/api/internal/lead-prefill-link.js'), /offerType: offerType \|\| ''/);

  const chipsRec = buildLeadRecoveryEmail({ firstName: 'Alex', email: 'a@example.com', leadgenId: '123456', inviteCode: 'ZG9YGMZ', offerType: 'chips25' });
  assert.match(chipsRec.subject, /25 Free Bankroll Builder Chips/);
  const ticketRec = buildLeadRecoveryEmail({ firstName: 'Alex', email: 'a@example.com', leadgenId: '123456', inviteCode: 'ZG9YGMZ', offerType: 'ticket35' });
  assert.match(ticketRec.subject, /35 Free Kings Club Tournament Ticket/);
  const chipsFu1 = buildLeadFollowupEmail({ day: 1, firstName: 'Alex', email: 'a@example.com', leadgenId: '123456', inviteCode: 'ZG9YGMZ', offerType: 'chips25' });
  assert.match(chipsFu1.subject, /25 Free Bankroll Builder Chips/);
  const ticketFu3 = buildLeadFollowupEmail({ day: 3, firstName: 'Alex', email: 'a@example.com', leadgenId: '123456', inviteCode: 'ZG9YGMZ', offerType: 'ticket35' });
  assert.match(ticketFu3.subject, /35 Free Kings Club Tournament Ticket/);

  // 4. Prefill cookie preserves offer, adId, and formId across /i -> /auth/signup hop
  const headers = {};
  const fakeRes = {
    getHeader: (k) => headers[k],
    setHeader: (k, v) => { headers[k] = v; },
  };
  const wrote = writePrefillCookie(fakeRes, {}, true, {
    firstName: 'Sam',
    email: 'sam@example.com',
    offer: 'ticket35',
    adId: '120249378908140539',
    formId: '1175032342182015',
  });
  assert.equal(wrote, true);
  const rawCookie = (Array.isArray(headers['Set-Cookie']) ? headers['Set-Cookie'][0] : headers['Set-Cookie']).split(';')[0];
  const taken = takePrefillCookie({ headers: { cookie: rawCookie } }, fakeRes, true);
  assert.equal(taken?.offer, 'ticket35');
  assert.equal(taken?.adId, '120249378908140539');
  assert.equal(taken?.formId, '1175032342182015');
  assert.match(readRepo('pages/auth/signup.js'), /adId: initialPrefill\?\.adId \|\| (?:resolvedOffer\?\.adId \|\| )?null/);

  // 5. verify-phone surfaces reserved Kings Club ad offer before player skips
  assert.match(readRepo('pages/api/sms/send-otp.js'), /pendingAdOffer/);
  assert.match(readRepo('pages/hub/verify-phone.js'), /verify-phone-ad-offer-banner/);

  // 6. signup-details & complete-registration immediately trigger auto-payout if already verified
  assert.match(readRepo('pages/api/profile/signup-details.js'), /attemptKingsClubAdOfferAutoPayout/);
  assert.match(readRepo('pages/api/meta/complete-registration.js'), /attemptKingsClubAdOfferAutoPayout/);

  // 7. Admin mark_declined/mark_duplicate syncs club_invite_promo_offers to declined & logs approve_and_payout
  const adminAction = readRepo('pages/api/admin/host-ticket-action.js');
  assert.match(adminAction, /\.from\('club_invite_promo_offers'\)\s*\.update\(\{\s*status: 'declined'/);
  assert.match(adminAction, /offerType: requestedOffer/);
});

test('blocked awards use a deduplicated operational record with no player data', async () => {
  for (const status of ['insufficient_promo_balance','daily_cap_reached']) {
    const alerts = [];
    const db = {
      from() { return { select(){return this;}, eq(){return this;}, async maybeSingle(){return {data:{offer_type:'ticket35'}};} }; },
      async rpc(name,args) {
        if(name==='fn_claim_kings_club_ad_offer') return {data:{status,success:false}};
        alerts.push({name,args});
        return {data:10};
      },
    };
    const userId='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    for(let i=0;i<2;i++) {
      const result=await attemptKingsClubAdOfferAutoPayout(db,{userId});
      assert.equal(result.status,status);
    }
    assert.equal(alerts.length,2);
    assert.equal(alerts[0].name,'fn_record_operational_alert');
    assert.equal(alerts[0].args.p_event_key,alerts[1].args.p_event_key);
    assert.equal(alerts[0].args.p_payload.status,status);
    assert.ok(!JSON.stringify(alerts).includes(userId));
  }
});

test('SUITE HARDENING: 6-digit email code crypto, in-page verification, CAPI OfferAutoIssued, ad_offer_map, lifecycle nudges, stall canary, and admin controls', async () => {
  // 1. 6-digit email verification code crypto invariants
  const rawCode = generateSixDigitEmailCode();
  assert.match(rawCode, /^\d{6}$/);
  const secret = 'unit-test-hmac-secret-20261220';
  const h = hashEmailVerifyCode({ userId: 'u-1', email: 'Test@Example.com', code: rawCode, secret });
  assert.equal(h.length, 64);
  assert.equal(verifyEmailVerifyCodeHash({ userId: 'u-1', email: 'test@example.com', code: rawCode, expectedHash: h, secret }), true);
  assert.equal(verifyEmailVerifyCodeHash({ userId: 'u-1', email: 'test@example.com', code: '000000', expectedHash: h, secret }), rawCode === '000000');
  assert.equal(verifyEmailVerifyCodeHash({ userId: 'u-2', email: 'test@example.com', code: rawCode, expectedHash: h, secret }), false);
  assert.equal(hashClaimIpAddress('1.2.3.4, 5.6.7.8', secret), hashClaimIpAddress('1.2.3.4', secret));
  assert.equal(maskEmailAddress('dan@smarter.poker'), 'da***@smarter.poker');

  // 2. Primary-inbox email verification includes 6-digit code & bypassHourlyDedupe
  const sentEmails = [];
  await sendEmailVerification({
    userId: '11111111-1111-4111-8111-111111111111',
    email: 'lead@example.com',
    adOffer: 'chips25',
    emailCode: '482913',
    bypassHourlyDedupe: true,
    send: async (m) => { sentEmails.push(m); return { ok: true }; },
    secret,
  });
  assert.equal(sentEmails.length, 1);
  assert.match(sentEmails[0].subject, /482913/);
  assert.match(sentEmails[0].html, /482913/);
  assert.match(sentEmails[0].idempotencyKey, /^email-verify-resend:/);

  // 3. ad_offer_map fallback + next 35-chip tournament deep-link + Meta CAPI OfferAutoIssued
  const capiEvents = [];
  const fakeSuiteDb = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        in() { return this; },
        gte() { return this; },
        is() { return this; },
        order() { return this; },
        limit() {
          if (table === 'club_invite_ad_offer_map') {
            return Promise.resolve({ data: [{ ad_or_campaign_id: '120249378908140539', offer_type: 'chips25', label: 'Bankroll Ad 3' }] });
          }
          if (table === 'tournaments') {
            return Promise.resolve({
              data: [{
                id: 'tourney-35-1',
                name: 'Nightly 35K Main',
                club_id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4',
                union_id: 'fade0000-0000-0000-0000-000000000001',
                status: 'registering',
                start_time: new Date(Date.now() + 3600000).toISOString(),
                buy_in_amount: 35,
                guaranteed_prize: 35000,
              }],
              error: null,
            });
          }
          return this;
        },
        maybeSingle: async () => {
          if (table === 'profiles') return { data: { username: 'RiverKing', phone: '+15125550100' } };
          return { data: null };
        },
        upsert: async () => ({ error: null }),
        update() { return this; },
      };
    },
    rpc: async (name) => {
      if (name === 'fn_claim_kings_club_ad_offer') {
        return {
          data: {
            success: true,
            replayed: false,
            status: 'auto_issued',
            offer_type: 'ticket35',
            amount: 35,
            ticket_id: '99999999-9999-4999-8999-999999999999',
            expires_at: new Date(Date.now() + 30 * 86400000).toISOString(),
          },
          error: null,
        };
      }
      return { data: null, error: null };
    },
  };

  const mapped = await resolveUserKingsClubAdOffer(fakeSuiteDb, {
    userId: '77777777-7777-4777-8777-777777777777',
    utmCampaign: '120249378908140539',
  });
  assert.equal(mapped?.offerType, 'chips25');
  assert.equal(mapped?.offerSource, 'ad_offer_map');

  const nextT = await lookupNextKingsClub35Tournament(fakeSuiteDb);
  assert.equal(nextT?.id, 'tourney-35-1');
  assert.match(nextT?.path || '', /\/hub\/club-arena\/tournaments\/tourney-35-1/);

  const paid = await attemptKingsClubAdOfferAutoPayout(fakeSuiteDb, {
    userId: '77777777-7777-4777-8777-777777777777',
    explicitOffer: 'ticket35',
    email: 'river@example.com',
    sendEmail: async () => ({ ok: true }),
    sendCapi: async (ev) => { capiEvents.push(ev); return { sent: true }; },
  });
  assert.equal(paid.status, 'auto_issued');
  assert.equal(paid.nextTournament35?.id, 'tourney-35-1');
  assert.equal(capiEvents.length, 1);
  assert.equal(capiEvents[0].eventName, 'OfferAutoIssued');
  assert.equal(capiEvents[0].eventId, 'kc_offer_paid_77777777-7777-4777-8777-777777777777_ticket35');

  // 4. SQL Suite migrations enforce pause kill-switch, wallet floor, VoIP hold, IP velocity, & match lineage
  const suiteSchema = readRepo('supabase/migrations/20261220224347_kings_club_ad_offer_suite_schema.sql');
  const suiteRpcs = readRepo('supabase/migrations/20261220224447_kings_club_ad_offer_suite_rpcs.sql');
  assert.match(suiteSchema, /CREATE TABLE IF NOT EXISTS public\.club_invite_ad_offer_map/);
  assert.match(suiteSchema, /kings_club_ad_offer_min_promo_wallet/);
  assert.match(suiteSchema, /kings_club_ad_offer_paused_all/);
  assert.match(suiteRpcs, /md5\(pg_get_functiondef\(to_regprocedure\(v_row\.sig\)\)\)/);
  assert.match(suiteRpcs, /offer_paused/);
  assert.match(suiteRpcs, /voip_carrier_review/);
  assert.match(suiteRpcs, /ip_velocity_review/);
  assert.match(suiteRpcs, /v_wallet_floor/);

  const installedHistory = JSON.parse(readRepo('supabase/history/installed-after-baseline.json'));
  const byPath = new Map((installedHistory.files || []).map((f) => [f.path, f]));
  for (const rel of [
    'supabase/migrations/20261220224347_kings_club_ad_offer_suite_schema.sql',
    'supabase/migrations/20261220224447_kings_club_ad_offer_suite_rpcs.sql',
  ]) {
    const entry = byPath.get(rel);
    assert.ok(entry, `${rel} must be recorded in supabase/history/installed-after-baseline.json`);
    const actualHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
    assert.equal(entry.sha256, actualHash, `${rel} sha256 must match installed-after-baseline.json`);
  }

  // 5. Route & UI wiring invariants (zero banned gold hexes on verify-phone & banner!)
  const verifyCodeRoute = readRepo('pages/api/email/verify-code.js');
  assert.match(verifyCodeRoute, /supabase\.auth\.getUser\(token\)/);
  assert.match(verifyCodeRoute, /EMAIL_CODE_MAX_ATTEMPTS/);
  assert.match(verifyCodeRoute, /verifyEmailVerifyCodeHash/);
  assert.match(verifyCodeRoute, /attemptKingsClubAdOfferAutoPayout/);

  const verifyPhonePage = readRepo('pages/hub/verify-phone.js');
  assert.match(verifyPhonePage, /verify-email-code-step/);
  assert.match(verifyPhonePage, /\/api\/email\/verify-code/);
  assert.doesNotMatch(verifyPhonePage, /#f59e0b|#fcd34d|#f5c542/i);

  const bannerSrc = readRepo('src/components/acquisition/KingsClubAdOfferBanner.jsx');
  assert.match(bannerSrc, /\/api\/email\/verify-code/);
  assert.doesNotMatch(bannerSrc, /#f59e0b|#fcd34d|#f5c542/i);
  assert.match(readRepo('pages/_app.js'), /KingsClubAdOfferBanner/);
  assert.match(readRepo('pages/api/webhooks/resend.js'), /email_bounce_reason/);
  assert.match(readRepo('pages/api/admin/host-ticket-action.js'), /update_ad_offer_controls/);
  assert.match(readRepo('pages/api/admin/host-ticket-action.js'), /resend_verify_email/);
  assert.match(readRepo('pages/api/admin/auth-health-data.js'), /adOfferHealth/);
  assert.match(readRepo('pages/api/admin/auth-health-data.js'), /\.from\('union_wallets'\)\s*\.select\('promo_wallet'\)/);
  assert.match(readRepo('pages/admin/signup-health.js'), /ad-offer-health-controls/);
  assert.match(readRepo('pages/admin/signup-health.js'), /ad-offer-roi-table/);
});

test('V2 SUITE: Google 1-step OAuth, signed sp_did device cookie, iOS QuickType OTP, zero-cost VoIP, bounce SMS, ActivatedPlayer CAPI, Admin Mapper, Digest & Health', async () => {
  const {
    ensureDeviceIdCookie,
    readDeviceIdFromRequest,
    verifySignedDeviceToken,
    isVerifiedGoogleOAuthUser,
  } = await import('../src/lib/acquisition/deviceIdCookie.mjs');
  const { sendEmailVerification } = await import('../src/lib/email/sendEmailVerification.mjs');
  const { META_ACTIVATION_EVENTS } = await import('../src/lib/meta/conversionsApi.mjs');

  // 1. Signed sp_did cookie mint, verify, and tamper rejection
  const headers = {};
  const mockRes = {
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    getHeader(k) { return headers[k.toLowerCase()]; },
  };
  const mintedId = ensureDeviceIdCookie({ headers: {} }, mockRes, { secret: 'v2-test-secret', secure: true });
  assert.match(mintedId, /^[0-9a-f-]{36}$/);
  const cookieHeader = headers['set-cookie'][0].split(';')[0];
  assert.match(headers['set-cookie'][0], /HttpOnly/);
  assert.equal(readDeviceIdFromRequest({ headers: { cookie: cookieHeader } }, { secret: 'v2-test-secret' }), mintedId);
  assert.equal(verifySignedDeviceToken(`${mintedId}.000000000000000000000000`, { secret: 'v2-test-secret' }), null);

  // 2. isVerifiedGoogleOAuthUser accepts ONLY verified non-disposable Google OAuth accounts
  assert.equal(isVerifiedGoogleOAuthUser({
    email: 'pokerpro@gmail.com',
    app_metadata: { provider: 'google' },
    email_confirmed_at: '2026-12-21T00:00:00Z',
    identities: [{ provider: 'google', identity_data: { email_verified: true } }],
  }), true);
  assert.equal(isVerifiedGoogleOAuthUser({
    email: 'fbuser@gmail.com',
    app_metadata: { provider: 'facebook' },
    email_confirmed_at: '2026-12-21T00:00:00Z',
    identities: [{ provider: 'facebook', identity_data: { email_verified: true } }],
  }), false);
  assert.equal(isVerifiedGoogleOAuthUser({
    email: 'emailuser@gmail.com',
    app_metadata: { provider: 'email' },
    email_confirmed_at: '2026-12-21T00:00:00Z',
  }), false);
  assert.equal(isVerifiedGoogleOAuthUser({
    email: 'burner@mailinator.com',
    app_metadata: { provider: 'google' },
    email_confirmed_at: '2026-12-21T00:00:00Z',
  }), false);

  // 3. iOS QuickType OTP AutoFill first line
  const capturedEmails = [];
  await sendEmailVerification({
    userId: '22222222-2222-4222-8222-222222222222',
    email: 'ios@gmail.com',
    adOffer: 'ticket35',
    emailCode: '654321',
    secret: 'v2-email-secret',
    send: async (m) => { capturedEmails.push(m); return { ok: true }; },
  });
  assert.equal(capturedEmails.length, 1);
  assert.ok(capturedEmails[0].text.startsWith('Your Smarter.Poker code is: 654321'));

  // 4. ActivatedPlayer is registered in META_ACTIVATION_EVENTS
  assert.equal(META_ACTIVATION_EVENTS.has('ActivatedPlayer'), true);

  // 5. Celebration push + 2-step ticket35 instructions
  const pushed = [];
  const emailMsg = buildAutoPayoutConfirmationEmail({ offerType: 'ticket35', username: 'Grinder' });
  assert.match(emailMsg.text, /Tap Redeem in KINGS CLUB Cashier/);
  assert.match(emailMsg.text, /Nightly 35K/);

  const pushDb = {
    from(table) {
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        in() { return chain; },
        gte() { return chain; },
        order() { return chain; },
        limit() { return chain; },
        upsert: async () => ({ error: null }),
        update() { return chain; },
        async maybeSingle() {
          if (table === 'club_invite_promo_offers') return { data: { offer_type: 'chips25', invite_code: 'ZG9YGMZ', status: 'pending' }, error: null };
          if (table === 'profiles') return { data: { username: 'Grinder', phone: '+15551234567' }, error: null };
          return { data: null, error: null };
        },
        then(resolve) { return resolve({ data: [], error: null }); },
      };
      return chain;
    },
    async rpc(name) {
      if (name === 'fn_claim_kings_club_ad_offer') {
        return { data: { success: true, status: 'auto_issued', offer_type: 'chips25', amount: 25 }, error: null };
      }
      return { data: null, error: null };
    },
  };
  await attemptKingsClubAdOfferAutoPayout(pushDb, {
    userId: '33333333-3333-4333-8333-333333333333',
    explicitOffer: 'chips25',
    email: 'grinder@gmail.com',
    sendEmail: async () => ({ ok: true }),
    sendCapi: async () => ({ sent: true }),
    notifyPlayer: async (_sb, payload) => { pushed.push(payload); },
  });
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].type, 'kings_club_ad_offer_unlocked');

  // 6. v2 SQL migration lineage SHA-256 parity
  const v2SqlRel = 'supabase/migrations/20261221121922_kings_club_ad_offer_v2_seed_and_backfill.sql';
  const v2Sql = readRepo(v2SqlRel);
  assert.match(v2Sql, /activated_capi_sent_at/);
  assert.match(v2Sql, /120249378908160539/);
  const installedHistory = JSON.parse(readRepo('supabase/history/installed-after-baseline.json'));
  const v2Entry = (installedHistory.files || []).find((f) => f.path === v2SqlRel);
  assert.ok(v2Entry, `${v2SqlRel} must be recorded in supabase/history/installed-after-baseline.json`);
  const actualHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, v2SqlRel))).digest('hex');
  assert.equal(v2Entry.sha256, actualHash);

  // 7. V2 route & UI wiring checks
  assert.match(readRepo('pages/i/[code].js'), /ensureDeviceIdCookie/);
  assert.match(readRepo('pages/auth/signup.js'), /ensureDeviceIdCookie/);
  assert.match(readRepo('pages/auth/signup.js'), /OfferViewed/);
  assert.match(readRepo('pages/hub/verify-phone.js'), /OfferPendingEmail/);
  assert.match(readRepo('pages/hub/verify-phone.js'), /Share KINGS CLUB With A Poker Friend/);
  assert.match(readRepo('pages/api/sms/send-otp.js'), /checkSmsDestination/);
  assert.match(readRepo('pages/api/sms/verify-otp.js'), /isVerifiedGoogleOAuthUser/);
  assert.match(readRepo('pages/api/sms/verify-otp.js'), /readDeviceIdFromRequest/);
  assert.match(readRepo('pages/api/profile/signup-details.js'), /isVerifiedGoogleOAuthUser/);
  assert.match(readRepo('pages/api/email/verify.js'), /readDeviceIdFromRequest/);
  assert.match(readRepo('pages/api/club-arena/join-club.js'), /readDeviceIdFromRequest/);
  assert.match(readRepo('pages/api/internal/lead-prefill-link.js'), /club_invite_ad_offer_map/);
  assert.match(readRepo('pages/api/admin/host-ticket-action.js'), /upsert_ad_offer_map/);
  assert.match(readRepo('pages/api/admin/auth-health-data.js'), /adOfferMap/);
  assert.match(readRepo('pages/admin/signup-health.js'), /ad-offer-id-mapper/);
  assert.match(readRepo('pages/api/health/signup.js'), /adOfferAutoPayout/);
  assert.match(readRepo('src/lib/dailyDigest/assemble.mjs'), /kings_club_ad_offers/);
  assert.match(readRepo('src/lib/dailyDigest/render.mjs'), /KINGS CLUB Ad Offers/);
  assert.match(readRepo('src/components/acquisition/KingsClubAdOfferBanner.jsx'), /Pick Poker Alias/);
});

test('POST-DEPLOY HARDENING: cron bulk-email array adapter, zero-cost carrier fallback, queue missing-row backfill, meta-leads & Route B ad_offer_map, and Google 1-step verify-phone unlock screen', async () => {
  const { lookupLeadPrefillByPhone } = await import('../src/lib/meta/leadPhoneMatch.mjs');

  // 1. Cron signup-welcome-back.js normalizes `to` into an array for sendBulkEmail (never silently drops string `to`)
  const cronSrc = readRepo('pages/api/cron/signup-welcome-back.js');
  assert.match(cronSrc, /sendAdOfferBulkEmail[\s\S]*?Array\.isArray\(opts\.to\)/);

  // 2. Route B phone lookup falls back to club_invite_ad_offer_map when intake offer_type/ad_name lack keywords
  const routeBDb = {
    from(table) {
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        gte() { return chain; },
        in() { return chain; },
        order() { return chain; },
        limit() { return chain; },
        async maybeSingle() {
          if (table === 'meta_lead_ads_intake') {
            return {
              data: {
                leadgen_id: 'lead-map-1',
                first_name: 'Alex',
                encrypted_prefill: null,
                offer_type: null,
                ad_name: 'New Leads Ad - Lightning Ad 1 v10',
                ad_id: '120249378908160539',
                form_id: null,
              },
              error: null,
            };
          }
          return { data: null, error: null };
        },
        then(resolve) {
          if (table === 'club_invite_ad_offer_map') {
            return resolve({ data: [{ offer_type: 'ticket35' }], error: null });
          }
          return resolve({ data: [], error: null });
        },
      };
      return chain;
    },
  };
  const routeBHit = await lookupLeadPrefillByPhone(routeBDb, {
    phone: '3125551234',
    openTokenFn: () => null,
  });
  assert.equal(routeBHit.matched, true);
  assert.equal(routeBHit.offerType, 'ticket35');

  // 3. Meta Leads webhook falls back to club_invite_ad_offer_map
  assert.match(readRepo('pages/api/webhooks/meta-leads.js'), /club_invite_ad_offer_map/);

  // 4. verify-phone.js shows unlocked celebration card for Google 1-step auto_issued AND never bounces off after 2s
  const vpSrc = readRepo('pages/hub/verify-phone.js');
  assert.match(vpSrc, /data\.adOffer\?\.success[\s\S]*?setEmailOfferUnlocked\(/);
  assert.match(vpSrc, /stage !== 'done' \|\| needsReview \|\| waitingEmailForAdOffer \|\| emailOfferUnlocked/);

  // 5. send-otp.js stamps sp_did cookie lazily; kingsClubAdOfferPayout.mjs computes zero-cost carrier fallback & backfills missing queue rows
  assert.match(readRepo('pages/api/sms/send-otp.js'), /ensureDeviceIdCookie/);
  const payoutSrc = readRepo('src/lib/acquisition/kingsClubAdOfferPayout.mjs');
  assert.match(payoutSrc, /checkSmsDestination/);
  assert.match(payoutSrc, /Auto-Reconciled From Midway Union Promo Wallet/);
  assert.match(readRepo('src/components/acquisition/KingsClubAdOfferBanner.jsx'), /data\.autoUnlocked/);

  // 6. _app.js gates KingsClubAdOfferBanner with forMembers() so signed-out mobile routes never pay its JS chunk
  assert.match(
    readRepo('pages/_app.js'),
    /const KingsClubAdOfferBanner = forMembers\(\(\) => import\('\.\.\/src\/components\/acquisition\/KingsClubAdOfferBanner'\)\)/,
  );
});

test('LAW: Meta/WebView IAB visitors never see a dead-end clickable Google button on signup, login, or quick-signup sheet', () => {
  const signup = readRepo('pages/auth/signup.js');
  // Every Google provider button on /auth/signup is strictly gated behind !iabInfo?.googleBlocked
  const signupGoogleButtons = signup.match(/className="bridge-provider bridge-google"/g) || [];
  assert.equal(signupGoogleButtons.length, 2, 'signup.js has two provider-order branches for Google');
  const signupGatedGoogle = signup.match(/\{!iabInfo\?\.googleBlocked \? \(\s*<button[\s\S]*?bridge-google/g) || [];
  assert.equal(
    signupGatedGoogle.length,
    2,
    'both Google button branches on signup.js MUST be hidden when iabInfo.googleBlocked is true',
  );
  // IAB visitors get a direct Email/Phone CTA that focuses Route B Phone or Email/Password right in-page
  assert.match(signup, /data-testid="signup-iab-email-phone-cta"/);
  assert.match(signup, /handleFocusEmailOrPhoneSignup/);
  assert.match(signup, /signup-route-b-phone/);
  // Defense-in-depth: even programmatic Google calls inside IAB focus the Email/Phone form
  assert.match(signup, /oauth_blocked_iab[\s\S]*?handleFocusEmailOrPhoneSignup\(\{ skipBeacon: true \}\)/);

  const login = readRepo('pages/auth/login.js');
  const loginGoogleButtons = login.match(/className="bridge-provider bridge-google"/g) || [];
  assert.equal(loginGoogleButtons.length, 2);
  const loginGatedGoogle = login.match(/\{!iabInfo\?\.googleBlocked \? \(\s*<button[\s\S]*?bridge-google/g) || [];
  assert.equal(
    loginGatedGoogle.length,
    2,
    'both Google button branches on login.js MUST be hidden when iabInfo.googleBlocked is true',
  );
  assert.match(login, /data-testid="login-iab-google-hidden"/);

  const sheet = readRepo('src/components/seo/SmarterQuickSignupSheet.jsx');
  const sheetGoogleButtons = sheet.match(/data-testid="quick-signup-google-btn"/g) || [];
  assert.equal(sheetGoogleButtons.length, 2);
  const sheetGatedGoogle = sheet.match(/\{!iabInfo\?\.googleBlocked \? \(\s*<button[\s\S]*?quick-signup-google-btn/g) || [];
  assert.equal(
    sheetGatedGoogle.length,
    2,
    'both Google button branches on SmarterQuickSignupSheet MUST be hidden when iabInfo.googleBlocked is true',
  );
  assert.match(sheet, /data-testid="quick-signup-iab-google-hidden"/);
});

test('LAW: Meta lead ad_name tagging cannot drop to NULL across webhook, prefill-link, hourly sync RPC, and installed migrations', () => {
  // 1. meta-leads webhook fetches Graph whenever !fieldData || !adName, falls back to club_invite_ad_offer_map.label,
  //    and backfills ad_id / form_id / ad_name / offer_type on existing rows.
  const webhook = readRepo('pages/api/webhooks/meta-leads.js');
  assert.match(webhook, /if \(\(!fieldData \|\| !adName\) && graphToken\)/);
  assert.match(webhook, /\.select\('offer_type, label'\)/);
  assert.match(webhook, /if \(!adName && typeof mapped\[0\]\.label === 'string'/);
  assert.match(webhook, /if \(adId && !existing\.ad_id\) backfillPatch\.ad_id = adId/);
  assert.match(webhook, /if \(formId && !existing\.form_id\) backfillPatch\.form_id = formId/);

  // 2. lead-prefill-link falls back to club_invite_ad_offer_map.label when adName is omitted
  const prefill = readRepo('pages/api/internal/lead-prefill-link.js');
  assert.match(prefill, /\.select\('offer_type, label'\)/);
  assert.match(prefill, /if \(!adName && typeof mapped\[0\]\.label === 'string'/);

  // 3. Hourly cron calls fn_sync_meta_lead_intake_ad_names() so out-of-order lead_contacts / intake rows self-heal
  const cron = readRepo('pages/api/cron/signup-welcome-back.js');
  assert.match(cron, /sb\.rpc\('fn_sync_meta_lead_intake_ad_names'\)/);

  // 4. Both installed SQL migrations exist, enforce SECURITY DEFINER + service_role ACL, and match installed-after-baseline.json
  const hist = JSON.parse(readRepo('supabase/history/installed-after-baseline.json'));
  const byPath = new Map((hist.files || []).map((f) => [f.path, f]));
  const expected = [
    'supabase/migrations/20261221160901_meta_lead_ad_name_sync_rpcs.sql',
    'supabase/migrations/20261221160937_meta_lead_intake_ad_name_backfill_and_sync_rpc.sql',
  ];
  for (const rel of expected) {
    const sql = readRepo(rel);
    assert.doesNotMatch(sql, /CREATE\s+OR\s+REPLACE\s+FUNCTION/i, `${rel} must use plain CREATE FUNCTION`);
    assert.match(sql, /SECURITY DEFINER/);
    assert.match(sql, /REVOKE ALL ON FUNCTION/);
    const rec = byPath.get(rel);
    assert.ok(rec, `${rel} must be recorded in supabase/history/installed-after-baseline.json`);
    const actualSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
    assert.equal(rec.sha256, actualSha, `${rel} sha256 must match installed-after-baseline.json`);
  }
  const syncSql = readRepo(expected[1]);
  assert.match(syncSql, /CREATE FUNCTION public\.fn_sync_meta_lead_intake_ad_names\(\)/);
  assert.match(syncSql, /FROM smarter_private\.lead_contacts lc/);
  assert.match(syncSql, /FROM public\.club_invite_ad_offer_map aom/);
  assert.match(syncSql, /GRANT EXECUTE ON FUNCTION public\.fn_sync_meta_lead_intake_ad_names\(\) TO service_role/);
});

test('LAW: Promo funnel hardening — auth email sync, Welcome Promo copy, already_claimed queue reconciliation, low-wallet canary, cross-email lead link, and ad_offer_map auto-seed', async () => {
  const {
    chips25OfferLabel,
    syncEmailVerifiedFromAuth,
    buildAutoPayoutConfirmationEmail,
    MIDWAY_PROMO_WALLET_WARN_THRESHOLD,
  } = await import('../src/lib/acquisition/kingsClubAdOfferPayout.mjs');

  // 1. Tailored Welcome Promo vs Bankroll Builder copy
  assert.equal(chips25OfferLabel('facebook_welcome_default'), '25 Free Welcome Promo Chips');
  assert.equal(chips25OfferLabel('meta_lead_intake'), '25 Free Bankroll Builder Chips');
  assert.equal(chips25OfferLabel(null), '25 Free Bankroll Builder Chips');
  const welcomeEmail = buildAutoPayoutConfirmationEmail({
    offerType: 'chips25',
    offerSource: 'facebook_welcome_default',
    username: 'Black5sMatter',
  });
  assert.match(welcomeEmail.subject, /25 Free Welcome Promo Chips/);
  assert.match(welcomeEmail.html, /25 Free Welcome Promo Chips/);
  const bankrollEmail = buildAutoPayoutConfirmationEmail({
    offerType: 'chips25',
    offerSource: 'meta_lead_intake',
    username: 'PlayerOne',
  });
  assert.match(bankrollEmail.subject, /25 Free Bankroll Builder Chips/);

  // 2. syncEmailVerifiedFromAuth repairs profiles.email_verified when auth.users.email_confirmed_at is set
  let syncedPatch = null;
  const mockSb = {
    auth: {
      admin: {
        async getUserById() {
          return { data: { user: { id: 'u-1', email_confirmed_at: '2026-12-22T01:00:00Z' } } };
        },
      },
    },
    from(table) {
      assert.equal(table, 'profiles');
      return {
        update(patch) {
          syncedPatch = patch;
          return { eq() { return { neq: async () => ({ error: null }) }; } };
        },
      };
    },
  };
  assert.equal(await syncEmailVerifiedFromAuth(mockSb, 'u-1', { profileEmailVerified: false }), true);
  assert.equal(syncedPatch?.email_verified, true);

  // 3. Structural invariants in kingsClubAdOfferPayout.mjs & meta-leads.js
  const payoutSrc = readRepo('src/lib/acquisition/kingsClubAdOfferPayout.mjs');
  assert.match(payoutSrc, /await syncEmailVerifiedFromAuth\(supabase, userId\)/);
  assert.match(payoutSrc, /status === 'already_claimed'[\s\S]*?club_invite_ticket_queue/);
  assert.match(payoutSrc, /\.in\('status', \['auto_issued', 'already_claimed'\]\)/);
  assert.match(payoutSrc, /MidwayUnionPromoWalletLow/);
  assert.equal(MIDWAY_PROMO_WALLET_WARN_THRESHOLD, 10000);
  assert.match(payoutSrc, /update\(\{ matched_user_id: userId, matched_at:/);

  const webhookSrc = readRepo('pages/api/webhooks/meta-leads.js');
  assert.match(webhookSrc, /club_invite_ad_offer_map'\)\.upsert\([\s\S]*?ignoreDuplicates: true/);

  // 4. V2 funnel upgrades: 15-min verify nudge, FirstHandPlayed CAPI, 7d dormant chips25 nudge,
  //    low-chip reload prompt, verify-phone instant lobby redirect, and /api/health/signup metrics.
  assert.match(payoutSrc, /const nudgeMinMs = 15 \* 60 \* 1000;/);
  assert.match(payoutSrc, /eventName: 'FirstHandPlayed'/);
  assert.match(payoutSrc, /kc-chips25-dormant-7d:/);
  assert.match(payoutSrc, /type: 'kings_club_reload_ready'/);

  const verifyPhoneSrc = readRepo('pages/hub/verify-phone.js');
  // The next stop is decided in one place now (stopAfterVerify, src/lib/firstStops.mjs).
  assert.match(verifyPhoneSrc, /stopAfterVerify\(\{[^}]*emailOffer: emailOfferUnlocked/);
  assert.match(readRepo('src/lib/firstStops.mjs'), /emailOffer\?\.playUrl \? \{ \.\.\.emailOffer\.adOffer, playUrl: emailOffer\.playUrl \}/);

  const healthSignupSrc = readRepo('pages/api/health/signup.js');
  assert.match(healthSignupSrc, /pendingPhoneVerify24h/);
  assert.match(healthSignupSrc, /walletLowWarning/);

  // 5. V3 funnel upgrades: in-app phone-verify unlock banner, 1-click Join Card admin buttons,
  //    idempotent KingFish welcome Messenger DM, and hashed-PII Lookalike seed export.
  const myOfferSrc = readRepo('pages/api/club-arena/my-pending-chip-offer.js');
  assert.match(myOfferSrc, /requiresPhoneVerify: true/);
  assert.match(myOfferSrc, /claimUrl: '\/hub\/verify-phone'/);

  const bannerSrc = readRepo('src/components/seo/KingsClubOfferBanner.jsx');
  assert.match(bannerSrc, /Verify Phone To Unlock/);
  assert.match(bannerSrc, /Verify Phone & Unlock/);

  const joinActionsSrc = readRepo('src/components/notifications/JoinNoticeActions.jsx');
  assert.match(joinActionsSrc, /\/api\/admin\/host-ticket-action/);
  assert.match(joinActionsSrc, /Mark Already Paid/);

  const { openKingFishWelcomeThread, buildHighIntentLookalikeSeed } = await import('../src/lib/acquisition/kingsClubAdOfferPayout.mjs');
  let insertedMsg = null;
  const dmMock = {
    async rpc(name) {
      assert.equal(name, 'fn_get_or_create_conversation');
      return { data: { success: true, conversation_id: 'conv-1', created: true }, error: null };
    },
    from(table) {
      assert.equal(table, 'social_messages');
      return {
        select() { return this; },
        eq() { return this; },
        limit: async () => ({ data: [] }),
        insert: async (row) => { insertedMsg = row; return { error: null }; },
      };
    },
  };
  const dmRes = await openKingFishWelcomeThread(dmMock, { userId: 'player-1', offerType: 'chips25', offerSource: 'facebook_welcome_default' });
  assert.equal(dmRes.sent, true);
  assert.match(insertedMsg?.content || '', /25 Free Welcome Promo Chips/);

  const seedMock = {
    from(table) {
      if (table === 'club_invite_promo_offers') {
        return {
          select() { return this; },
          eq() { return this; },
          order() { return this; },
          limit: async () => ({
            data: [{ user_id: 'u-1', offer_type: 'chips25', email_sha256: 'ehash', phone_sha256: 'phash', claimed_at: '2026-12-22T01:00:00Z' }],
          }),
        };
      }
      return {
        select() { return this; },
        in() { return this; },
        gte: async () => ({ data: [{ id: 'u-1', total_hands_played: 25 }] }),
      };
    },
  };
  const seed = await buildHighIntentLookalikeSeed(seedMock, { minHands: 10 });
  assert.equal(seed.length, 1);
  assert.equal(seed[0].email_sha256, 'ehash');
  assert.equal(seed[0].hands_played, 25);
});

test('LAW: Meta CRM Conversion Leads CAPI, value-based signals, Graph error telemetry, and 6.5d reconciliation backfill', async () => {
  const {
    META_CRM_STAGES,
    META_MILESTONE_PROXY_VALUES,
    parseMetaGraphError,
    attachDefaultMilestoneValue,
    sendMetaCrmConversion,
    sendMetaEventByName,
  } = await import('../src/lib/meta/conversionsApi.mjs');

  // 1. Constants & proxy values
  assert.equal(META_CRM_STAGES.has('QualifiedLead'), true);
  assert.equal(META_CRM_STAGES.has('ConvertedLead'), true);
  assert.ok(META_MILESTONE_PROXY_VALUES.CompleteRegistration > 0);
  assert.ok(META_MILESTONE_PROXY_VALUES.FirstHandPlayed > META_MILESTONE_PROXY_VALUES.CompleteRegistration);
  assert.ok(META_MILESTONE_PROXY_VALUES.ConvertedLead > META_MILESTONE_PROXY_VALUES.QualifiedLead);

  // 2. Proxy value attachment preserves explicit caller value and fills default otherwise
  const withDefault = attachDefaultMilestoneValue('FirstHandPlayed', { club_number: '25450' });
  assert.equal(withDefault.currency, 'USD');
  assert.equal(withDefault.value, META_MILESTONE_PROXY_VALUES.FirstHandPlayed);
  const withExplicit = attachDefaultMilestoneValue('Purchase', { value: 99.99, currency: 'USD' });
  assert.equal(withExplicit.value, 99.99);

  // 3. Meta Graph error parser extracts structured code/subcode/type without leaking secrets
  const parsedErr = await parseMetaGraphError({
    ok: false,
    status: 400,
    json: async () => ({
      error: { code: 190, error_subcode: 463, type: 'OAuthException', message: 'Error validating access token' },
    }),
  });
  assert.equal(parsedErr.errorCode, 190);
  assert.equal(parsedErr.errorSubcode, 463);
  assert.equal(parsedErr.errorType, 'OAuthException');
  assert.equal((await parseMetaGraphError(null)).errorCode, undefined);

  const prevCapiToken = process.env.META_CAPI_TOKEN;
  process.env.META_CAPI_TOKEN = 'test-token-123';
  try {
    // 4. sendMetaCrmConversion fails closed without a valid 6-32 digit numeric lead_id
    let calledFetch = false;
    const noFetch = async () => { calledFetch = true; return { ok: true, status: 200, json: async () => ({ events_received: 1 }) }; };
    const badLead = await sendMetaCrmConversion({
      stage: 'QualifiedLead',
      leadId: '123',
      eventId: 'crm_qual_123456',
      email: 'lead@example.com',
    }, noFetch);
    assert.equal(badLead.sent, false);
    assert.equal(calledFetch, false);

    // 5. sendMetaCrmConversion sends exact Meta CRM Conversions API contract (system_generated + crm + lead_id)
    let capturedBody = null;
    const mockFetch = async (_url, opts) => {
      capturedBody = JSON.parse(opts.body);
      return { ok: true, status: 200, json: async () => ({ events_received: 1 }) };
    };
    const okCrm = await sendMetaCrmConversion({
      stage: 'QualifiedLead',
      leadId: '2228323818075746',
      eventId: 'crm_qual_2228323818075746',
      userId: 'user-crm-1',
      email: 'Player@Example.com',
      phone: '312-555-0199',
    }, mockFetch);
    assert.equal(okCrm.sent, true);
    const sentEvt = capturedBody?.data?.[0];
    assert.equal(sentEvt?.action_source, 'system_generated');
    assert.equal(sentEvt?.event_name, 'QualifiedLead');
    assert.equal(sentEvt?.user_data?.lead_id, '2228323818075746');
    assert.equal(sentEvt?.custom_data?.event_source, 'crm');
    assert.equal(sentEvt?.custom_data?.lead_event_source, 'Smarter.Poker');
    assert.equal(sentEvt?.custom_data?.currency, 'USD');
    assert.ok(sentEvt?.custom_data?.value > 0);
    assert.ok(Array.isArray(sentEvt?.user_data?.em) && sentEvt.user_data.em[0].length === 64);
    assert.ok(Array.isArray(sentEvt?.user_data?.ph) && sentEvt.user_data.ph[0].length === 64);

    // 6. sendMetaEventByName routes crm_qualified & crm_converted dedupe keys to CRM API
    capturedBody = null;
    const convRes = await sendMetaEventByName({
      eventName: 'FirstHandPlayed',
      dedupeKey: 'crm_converted',
      leadId: '2228323818075746',
      eventId: 'crm_conv_2228323818075746',
      userId: 'user-crm-1',
      email: 'Player@Example.com',
    }, mockFetch);
    assert.equal(convRes.sent, true);
    assert.equal(capturedBody?.data?.[0]?.event_name, 'ConvertedLead');
    assert.equal(capturedBody?.data?.[0]?.action_source, 'system_generated');
  } finally {
    if (prevCapiToken === undefined) delete process.env.META_CAPI_TOKEN;
    else process.env.META_CAPI_TOKEN = prevCapiToken;
  }

  // 7. Structural wiring across complete-registration, verify-otp, and hourly reconcile
  assert.match(readRepo('pages/api/meta/complete-registration.js'), /sendMetaCrmConversion/);
  assert.match(readRepo('pages/api/meta/complete-registration.js'), /dedupeKey: 'crm_qualified'/);
  assert.match(readRepo('pages/api/sms/verify-otp.js'), /dedupeKey: 'crm_qualified'/);
  const reconcileSrc = readRepo('src/lib/acquisition/ticketQueueReconcile.mjs');
  assert.match(reconcileSrc, /export async function syncMetaCrmLeadConversions/);
  assert.match(reconcileSrc, /dedupeKey: row\.dedupe_key/);
  assert.match(reconcileSrc, /crmSync = await syncMetaCrmLeadConversions/);
  assert.match(reconcileSrc, /meta_capi_partial_failures/);
});

test('LAW: Signed emailProven inbox auto-verify (fail-closed) and authenticated owner-only suggestedPhone prefill', async () => {
  const {
    EMAIL_PROVEN_COOKIE,
    sealPrefillToken,
    openPrefillToken,
    writeEmailProvenCookie,
    readEmailProvenFromRequest,
  } = await import('../src/lib/signupPrefillToken.js');

  const secret = 'test-signing-secret-2026-hardening';
  const emailTok = sealPrefillToken({ firstName: 'Dan', email: 'Dan@Smarter.Poker', phone: '3125550199', emailProven: true }, { secret });
  const smsTok = sealPrefillToken({ firstName: 'Dan', email: 'Dan@Smarter.Poker', phone: '3125550199' }, { secret });
  assert.ok(emailTok && smsTok);

  const openedEmail = openPrefillToken(emailTok, { secret });
  assert.equal(openedEmail?.emailProven, true);
  assert.equal(openedEmail?.email, 'dan@smarter.poker');

  const openedSms = openPrefillToken(smsTok, { secret });
  assert.equal(openedSms?.emailProven, undefined);

  // Tampering a single byte fails closed
  const tampered = `${emailTok.slice(0, -2)}${emailTok.slice(-2) === 'AA' ? 'BB' : 'AA'}`;
  assert.equal(openPrefillToken(tampered, { secret }), null);

  // Cookie writer enforces HttpOnly + SameSite=Lax + Secure; reader rejects SMS tokens & tampered values
  const headers = {};
  const fakeRes = {
    getHeader(k) { return headers[k]; },
    setHeader(k, v) { headers[k] = v; },
  };
  assert.equal(writeEmailProvenCookie(fakeRes, emailTok), true);
  const setCookie = Array.isArray(headers['Set-Cookie']) ? headers['Set-Cookie'].join('\n') : String(headers['Set-Cookie'] || '');
  assert.match(setCookie, new RegExp(`${EMAIL_PROVEN_COOKIE}=`));
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Lax/);
  assert.match(setCookie, /Secure/);

  const okCookieReq = { headers: { cookie: `${EMAIL_PROVEN_COOKIE}=${encodeURIComponent(emailTok)}` } };
  assert.equal(readEmailProvenFromRequest(okCookieReq, { secret }), 'dan@smarter.poker');
  const smsCookieReq = { headers: { cookie: `${EMAIL_PROVEN_COOKIE}=${encodeURIComponent(smsTok)}` } };
  assert.equal(readEmailProvenFromRequest(smsCookieReq, { secret }), null);
  const badCookieReq = { headers: { cookie: `${EMAIL_PROVEN_COOKIE}=${encodeURIComponent(tampered)}` } };
  assert.equal(readEmailProvenFromRequest(badCookieReq, { secret }), null);

  // Structural invariants across lead-prefill-link, meta-leads, /i/[code], signup-details, verify-code, verify-phone
  const prefillLinkSrc = readRepo('pages/api/internal/lead-prefill-link.js');
  assert.match(prefillLinkSrc, /emailProven: true/);
  assert.match(prefillLinkSrc, /emailUrl/);
  const metaLeadsSrc = readRepo('pages/api/webhooks/meta-leads.js');
  assert.match(metaLeadsSrc, /emailPrefillToken/);
  assert.match(metaLeadsSrc, /encrypted_prefill: prefillToken/);
  assert.match(readRepo('pages/i/[code].js'), /writeEmailProvenCookie/);
  assert.match(readRepo('pages/api/profile/signup-details.js'), /readEmailProvenFromRequest/);
  const verifyCodeSrc = readRepo('pages/api/email/verify-code.js');
  assert.match(verifyCodeSrc, /readEmailProvenFromRequest/);
  assert.match(verifyCodeSrc, /suggestedPhone/);
  assert.match(readRepo('pages/hub/verify-phone.js'), /info\.suggestedPhone/);
});

test('LAW: Ad Creative ROI (10+ hands, VIP, unmapped ads), Lookalike Seed SHA-256 CSV, Twilio human reply rescue, Daily Digest, and /api/health/signup metaAcquisition', async () => {
  const { buildAdIdRoiLeaderboard, detectUnmappedMetaAdIds, buildMetaLookalikeCsv } = await import('../src/lib/meta/adCreativeRoi.mjs');

  // 1. buildAdIdRoiLeaderboard groups by ad_id / ad_name and tracks 10+ hands & VIP/Purchase
  const roiDb = {
    from(table) {
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        gte() { return chain; },
        not() { return chain; },
        in() { return chain; },
        limit() { return chain; },
        then(resolve) {
          if (table === 'meta_lead_ads_intake') {
            return resolve({
              data: [
                { ad_id: 'ad_100', ad_name: 'Bankroll Builder 25', offer_type: 'chips25', matched_user_id: 'u1', followup_24h_email_id: 'e1' },
                { ad_id: 'ad_100', ad_name: 'Bankroll Builder 25', offer_type: 'chips25', matched_user_id: 'u2', followup_24h_email_id: null },
                { ad_id: null, ad_name: 'Organic Named Ad', offer_type: 'ticket35', matched_user_id: null, followup_24h_email_id: null },
              ],
              error: null,
            });
          }
          if (table === 'club_members') {
            return resolve({ data: [{ user_id: 'u1', hands_played: 25 }, { user_id: 'u2', hands_played: 2 }], error: null });
          }
          if (table === 'profiles') {
            return resolve({
              data: [
                { id: 'u1', phone_verified: true, email_verified: true, total_hands_played: 25, is_vip: true },
                { id: 'u2', phone_verified: true, email_verified: false, total_hands_played: 2, is_vip: false },
              ],
              error: null,
            });
          }
          if (table === 'meta_conversion_receipts') {
            return resolve({ data: [{ user_id: 'u1', event_name: 'FirstHandPlayed' }], error: null });
          }
          if (table === 'club_invite_ad_offer_map') {
            return resolve({ data: [{ ad_or_campaign_id: 'ad_mapped' }], error: null });
          }
          return resolve({ data: [], error: null });
        },
      };
      return chain;
    },
  };
  const lb = await buildAdIdRoiLeaderboard(roiDb, { windowDays: 14 });
  assert.equal(lb.length, 2);
  assert.equal(lb[0].adId, 'ad_100');
  assert.equal(lb[0].adName, 'Bankroll Builder 25');
  assert.equal(lb[0].retained10Hands, 1);
  assert.equal(lb[0].vipOrPurchased, 1);
  assert.equal(lb[0].dualVerified, 1);
  assert.equal(lb[1].adName, 'Organic Named Ad');

  const unmapped = await detectUnmappedMetaAdIds(roiDb, { windowDays: 14 });
  assert.equal(unmapped.length, 1);
  assert.equal(unmapped[0].adId, 'ad_100');

  // 2. buildMetaLookalikeCsv hashes all PII via SHA-256, excludes horses/synthetics, and assigns value tiers
  const { csv, rowCount } = buildMetaLookalikeCsv([
    { username: 'RealVip', email: 'VIP@Example.com', phone: '(312) 555-0199', full_name: 'Jane Doe', city: 'Chicago', state: 'IL', country: 'US', total_hands_played: 12, is_vip: true, is_horse: false },
    { username: 'ActiveGrinder', email: 'grinder@example.com', phone: '+13125550188', full_name: 'Bob Smith', total_hands_played: 75, is_vip: false, is_horse: false },
    { username: 'HorseBot', email: 'horse@example.com', phone: '3125550177', total_hands_played: 999, is_vip: true, is_horse: true },
    { username: 'probe_smoke_1', email: 'probe@example.com', phone: '3125550166', total_hands_played: 50, is_vip: false, is_horse: false },
  ]);
  assert.equal(rowCount, 2);
  const lines = csv.trim().split('\r\n');
  assert.equal(lines[0], 'email,phone,fn,ln,ct,st,country,value');
  assert.doesNotMatch(csv, /vip@example\.com/i, 'CSV must never contain plaintext email');
  assert.doesNotMatch(csv, /3125550199/, 'CSV must never contain plaintext phone');
  assert.doesNotMatch(csv, /Jane/i, 'CSV must never contain plaintext name');
  assert.match(lines[1], /^[0-9a-f]{64},[0-9a-f]{64},.*,50$/);
  assert.match(lines[2], /^[0-9a-f]{64},[0-9a-f]{64},.*,25$/);

  // 3. Admin auth, UI wiring, Twilio reply rescue, Daily Digest, and /api/health/signup proof block
  const seedRouteSrc = readRepo('pages/api/admin/meta-lookalike-seed.js');
  assert.match(seedRouteSrc, /export default withAdminSecondFactor\(handler\)/);
  assert.match(seedRouteSrc, /isAuthorizedAdminProfile/);

  const signupHealthUi = readRepo('pages/admin/signup-health.js');
  assert.match(signupHealthUi, /data-testid="export-lookalike-csv-btn"/);
  assert.match(signupHealthUi, /\/api\/admin\/meta-lookalike-seed/);
  assert.match(signupHealthUi, /10\+ Hands/);

  const twilioSrc = readRepo('pages/api/webhooks/twilio-inbound.js');
  assert.match(twilioSrc, /REPLY_DEDUPE_WINDOW_MS/);
  assert.doesNotMatch(twilioSrc, /\bsendSms\(/);
  assert.doesNotMatch(twilioSrc, /twilio_inbound_sms_dm/);
  assert.doesNotMatch(twilioSrc, /Inbound SMS Reply From/);

  const signupSrc = readRepo('pages/auth/signup.js');
  assert.match(signupSrc, /data-testid="club-invite-dm-btn"/);
  assert.match(signupSrc, /\/hub\/messenger\?recipientId=/);
  assert.doesNotMatch(signupSrc, /href=\{`sms:/);

  assert.match(readRepo('src/lib/dailyDigest/assemble.mjs'), /meta_ad_creative_roi/);
  assert.match(readRepo('src/lib/dailyDigest/assemble.mjs'), /meta_unmapped_ad_ids/);
  assert.match(readRepo('src/lib/dailyDigest/render.mjs'), /Top Meta Ad Creative \(14d\)/);

  const healthSrc = readRepo('pages/api/health/signup.js');
  assert.match(healthSrc, /metaAcquisition/);
  assert.match(healthSrc, /crmQualified7d/);
  assert.match(healthSrc, /crmConverted7d/);
  assert.match(healthSrc, /facebookAppId: '838993589254717'/);
});

test('same-device duplicate account auto-denies free chips, sends idempotent KingFish Messenger notice, and wires UI popups', async () => {
  // 1. Migration enforces auto-decline on shared anti_cheat_device_sightings & identity claims
  const migSrc = readRepo('supabase/migrations/20261223015000_kings_club_ad_offer_same_device_auto_deny.sql');
  assert.match(migSrc, /SAME_DEVICE_AUTO_DENY_20261222/);
  assert.match(migSrc, /anti_cheat_device_sightings/);
  assert.match(migSrc, /SET status = 'declined', hold_reason = 'duplicate_device'/);
  assert.match(migSrc, /'status', 'declined',\s*'reason', 'duplicate_device'/);

  // 2. attemptKingsClubAdOfferAutoPayout sends a Messenger notice in the KingFish <-> player thread once
  const insertedMsgs = [];
  const rpcCalls = [];
  const fakeDb = {
    rpc: async (name, params) => {
      rpcCalls.push({ name, params });
      if (name === 'fn_claim_kings_club_ad_offer') {
        return {
          data: {
            success: false,
            status: 'declined',
            reason: 'duplicate_device',
            offer_type: 'chips25',
            amount: 0,
          },
          error: null,
        };
      }
      if (name === 'fn_get_or_create_conversation') {
        return { data: { conversation_id: 'conv-dup-1' }, error: null };
      }
      return { data: null, error: null };
    },
    from: (table) => {
      const chain = {
        select: () => chain,
        eq: () => chain,
        in: () => chain,
        is: () => chain,
        neq: () => chain,
        order: () => chain,
        limit: () => chain,
        upsert: async () => ({ data: null, error: null }),
        update: () => chain,
        insert: async (row) => {
          if (table === 'social_messages') insertedMsgs.push(row);
          return { data: row, error: null };
        },
        maybeSingle: async () => {
          if (table === 'club_invite_promo_offers') {
            return { data: { offer_type: 'chips25', invite_code: 'ZG9YGMZ', status: 'pending' }, error: null };
          }
          if (table === 'profiles') {
            return { data: { phone: '+12104385123', email_verified: true }, error: null };
          }
          return { data: null, error: null };
        },
        then: (resolve) => {
          if (table === 'social_messages') {
            return resolve({ data: insertedMsgs, error: null });
          }
          return resolve({ data: [], error: null });
        },
      };
      return chain;
    },
  };

  const res1 = await attemptKingsClubAdOfferAutoPayout(fakeDb, {
    userId: '082e194a-1a93-4a9a-a217-59a261ecacc2',
    explicitOffer: 'chips25',
    deviceId: '2073098f-978b-42fe-a790-e1695951c62f',
  });
  assert.equal(res1.success, false);
  assert.equal(res1.status, 'declined');
  assert.equal(res1.reason, 'duplicate_device');
  assert.equal(insertedMsgs.length, 1);
  assert.equal(insertedMsgs[0].conversation_id, 'conv-dup-1');
  assert.match(insertedMsgs[0].content, /already have another account on this device and are not eligible for free chips/i);
  assert.equal(insertedMsgs[0].media_metadata?.kc_ad_offer_denial, 'duplicate_device');

  // Calling again is strictly idempotent (no duplicate Messenger notice)
  const second = await sendDuplicateAccountDenialMessengerNotice(fakeDb, {
    userId: '082e194a-1a93-4a9a-a217-59a261ecacc2',
    offerType: 'chips25',
    reason: 'duplicate_device',
  });
  assert.equal(second.sent, false);
  assert.equal(second.reason, 'already_notified');
  assert.equal(insertedMsgs.length, 1);

  // 3. API & UI popups wired in verify-code.js, KingsClubAdOfferBanner.jsx, and verify-phone.js
  assert.match(readRepo('pages/api/email/verify-code.js'), /deniedDuplicateAccount/);
  assert.match(readRepo('src/components/acquisition/KingsClubAdOfferBanner.jsx'), /kc-ad-offer-denied-popup/);
  assert.match(readRepo('src/components/acquisition/KingsClubAdOfferBanner.jsx'), /You Already Have Another Account On This Device And Are Not Eligible For Free Chips\./);
  assert.match(readRepo('pages/hub/verify-phone.js'), /verify-phone-dup-denied-popup/);
  assert.match(readRepo('pages/hub/verify-phone.js'), /You Already Have Another Account On This Device And Are Not Eligible For Free Chips\./);

  // 4. Hardening invariants (prevent all 7 audited regression classes):
  //    - Migration pins prior md5 and records p_device_id into anti_cheat_device_sightings
  const hardenMig = readRepo('supabase/migrations/20261223045500_kings_club_ad_offer_record_device_sighting.sql');
  assert.match(hardenMig, /815c678d610abbbd40b4fab84a17d212/);
  assert.match(hardenMig, /RECORD_DEVICE_SIGHTING_20261222/);
  assert.match(hardenMig, /INSERT INTO public\.anti_cheat_device_sightings/);
  //    - GET /api/email/verify-code returns userId and self-heals Messenger notice on deniedDuplicateAccount
  const verifyCodeSrc = readRepo('pages/api/email/verify-code.js');
  assert.match(verifyCodeSrc, /sendDuplicateAccountDenialMessengerNotice/);
  assert.match(verifyCodeSrc, /ok:\s*true,\s*userId,/);
  //    - Popups scope localStorage dismissal by userId (never colliding across shared-device accounts)
  //      and gate "Unlocked!" strictly on issued status (never claiming chips unlocked on non-issued statuses)
  const bannerSrc = readRepo('src/components/acquisition/KingsClubAdOfferBanner.jsx');
  assert.match(bannerSrc, /denialDismissStorageKey\(data\.userId/);
  assert.match(bannerSrc, /isIssuedAdOffer\(data\.adOffer\)/);
  const verifyPhoneSrc = readRepo('pages/hub/verify-phone.js');
  assert.match(verifyPhoneSrc, /sp_kc_dup_denied_dismissed_v1:\$\{user\.id\}/);
  assert.match(verifyPhoneSrc, /!needsInPageEmailCodeForReturningPhone && !dupDeniedModal/);
  //    - Admin Signup Health tracks declinedTotal and declinedDuplicateDevice
  const healthDataSrc = readRepo('pages/api/admin/auth-health-data.js');
  assert.match(healthDataSrc, /declinedTotal/);
  assert.match(healthDataSrc, /declinedDuplicateDevice/);
});

test('LAW: a ticket nobody has used gets its expiry warning (tournament_tickets says issued, never active)', async () => {
  const now = Date.parse('2027-01-14T18:00:00Z');
  const offers = [['u-issued', 't-issued', 5], ['u-redeemed', 't-redeemed', 5], ['u-last', 't-last', 1]]
    .map(([user_id, ticket_id, days]) => ({ user_id, ticket_id, expires_at: new Date(now + days * 86400000).toISOString() }));
  const tickets = [{ id: 't-issued', status: 'issued' }, { id: 't-redeemed', status: 'redeemed' }, { id: 't-last', status: 'issued' }];
  const sweep = async (ticketError = null) => {
    const stamped = [];
    const sent = [];
    const log = [];
    const from = (table) => {
      const f = {};
      const q = { update: (patch) => { f.patch = patch; return q; } };
      for (const m of ['select', 'in', 'is', 'not', 'gt', 'gte', 'lt', 'lte', 'order', 'limit', 'or', 'neq', 'insert', 'upsert']) q[m] = () => q;
      q.eq = (c, v) => { f[c] = v; return q; };
      q.maybeSingle = async () => ({ data: table === 'profiles' ? { username: 'river', email: `${f.id}@gmail.com` } : null, error: null });
      q.then = (done) => {
        if (f.patch) { stamped.push([f.user_id, Object.keys(f.patch)[0]]); return done({ data: [], error: null }); }
        if (table === 'club_invite_promo_offers' && f.offer_type === 'ticket35') return done({ data: offers, error: null });
        if (table === 'tournament_tickets') return done(ticketError ? { data: null, error: new Error(ticketError) } : { data: tickets, error: null });
        return done({ data: [], error: null });
      };
      return q;
    };
    const out = await runKingsClubAdOfferSweep({ from, rpc: async () => ({ data: null, error: null }) }, {
      nowMs: now, sendCapi: null, log: (m) => log.push(m), sendEmail: async (m) => { sent.push(m.idempotencyKey); return { ok: true }; },
    });
    return { out, sent, stamped, log };
  };
  const { out, sent, stamped } = await sweep();
  assert.deepEqual(sent, ['kc-ticket-expiry-warn:t-issued:7d', 'kc-ticket-expiry-warn:t-last:2d']);
  assert.deepEqual([out.expiryWarn7dSent, out.expiryWarn2dSent], [1, 1]);
  assert.deepEqual(stamped, [['u-issued', 'expiry_warn_7d_sent_at'], ['u-last', 'expiry_warn_2d_sent_at']]);
  const blind = await sweep('tickets timeout');
  assert.equal(blind.sent.length, 0);
  assert.match(blind.log.join(), /tickets timeout/, 'an unread table is said, not taken for no tickets');
});
