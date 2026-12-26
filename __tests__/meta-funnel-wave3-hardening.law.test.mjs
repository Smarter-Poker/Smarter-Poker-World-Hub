import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  isVerifiedGoogleOAuthUser,
  isVerifiedFacebookOAuthUser,
} from '../src/lib/acquisition/deviceIdCookie.mjs';
import { resolveKingsClubAdCreativeHook } from '../src/lib/acquisition/kingsClubAdOffers.mjs';
import { resolveClubInvitePromo } from '../src/lib/clubInvitePromo.mjs';
import { buildOAuthRecoverySignupHref } from '../src/lib/auth/oauthRecoveryReturn.mjs';
import { VOIP_REFUSAL_MESSAGE } from '../src/lib/smsSendGuard.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function readRepo(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

test('LAW: verified non-disposable Facebook OAuth users qualify for 1-step SMS payout without breaking Google-only helper', () => {
  const verifiedFbUser = {
    email: 'player@yahoo.com',
    email_confirmed_at: '2026-12-25T16:00:00Z',
    app_metadata: { provider: 'facebook' },
    user_metadata: { email_verified: true },
    identities: [{ provider: 'facebook', identity_data: { email_verified: true } }],
  };

  // Existing Google-only contract remains strictly Google-only
  assert.equal(isVerifiedGoogleOAuthUser(verifiedFbUser), false);
  // New verified Facebook helper accepts explicitly verified non-disposable Facebook OAuth accounts
  assert.equal(isVerifiedFacebookOAuthUser(verifiedFbUser), true);

  // Rejects unconfirmed, disposable, email_verified=false, and non-Facebook accounts
  assert.equal(isVerifiedFacebookOAuthUser({ ...verifiedFbUser, email_confirmed_at: null }), false);
  assert.equal(isVerifiedFacebookOAuthUser({ ...verifiedFbUser, email: 'test@mailinator.com' }), false);
  assert.equal(
    isVerifiedFacebookOAuthUser({
      ...verifiedFbUser,
      user_metadata: { email_verified: false },
      identities: [{ provider: 'facebook', identity_data: { email_verified: false } }],
    }),
    false,
  );
  assert.equal(
    isVerifiedFacebookOAuthUser({
      ...verifiedFbUser,
      app_metadata: { provider: 'email' },
      identities: [{ provider: 'email', identity_data: { email_verified: true } }],
    }),
    false,
  );

  // Both signup-details and verify-otp wire isVerifiedFacebookOAuthUser alongside isVerifiedGoogleOAuthUser
  assert.match(readRepo('pages/api/profile/signup-details.js'), /isVerifiedFacebookOAuthUser/);
  assert.match(readRepo('pages/api/sms/verify-otp.js'), /isVerifiedFacebookOAuthUser/);
});

test('LAW: all 10 live Meta ad IDs map to creative-matched Kings Club landing hooks without altering non-Kings clubs', () => {
  const kcReferral = {
    kind: 'club',
    code: 'ZG9YGMZ',
    clubNumber: '25450',
    clubName: 'KINGS CLUB',
    playerNumber: '1',
    inviterName: 'Dan Bekavac',
    alias: 'KingFish',
  };

  const lightning = resolveClubInvitePromo(kcReferral, { utmContent: '120249467579190539' });
  assert.equal(lightning.adOffer, 'chips25');
  assert.match(lightning.offerBadge, /Fast-Fold Action/i);
  assert.match(lightning.step1Promise, /Zero Waiting Between Hands/i);

  const mystery = resolveClubInvitePromo(kcReferral, { utmContent: '120249467579230539' });
  assert.equal(mystery.adOffer, 'chips25');
  assert.match(mystery.offerBadge, /Mystery Bounty/i);

  const nightly = resolveClubInvitePromo(kcReferral, { utmContent: '120249467533830539' });
  assert.equal(nightly.adOffer, 'ticket35');
  assert.match(nightly.offerBadge, /Nightly \$35K GTD/i);

  const bankroll = resolveClubInvitePromo(kcReferral, { utmContent: '120249467533790539' });
  assert.equal(bankroll.adOffer, 'chips25');
  assert.match(bankroll.step1Promise, /Bankroll Builder/i);

  // Non-Kings clubs must never inherit Kings Club ad creative hooks
  const otherClub = resolveClubInvitePromo(
    { kind: 'club', code: 'ABCDEF2', clubNumber: '99999', clubName: 'Other Poker Club', playerNumber: '42', alias: 'Host' },
    { utmContent: '120249467533830539' },
  );
  assert.equal(otherClub.adOffer, null);
  assert.equal(otherClub.offerBadge, null);

  // Original Lead Form ad IDs also map to video-matched creative hooks
  const origMystery = resolveClubInvitePromo(kcReferral, { utmContent: '120249425747690539' });
  assert.equal(origMystery.adOffer, 'chips25');
  assert.match(origMystery.offerBadge, /Mystery Bounty/i);
  const origTicket = resolveClubInvitePromo(kcReferral, { utmContent: '120249378908160539' });
  assert.equal(origTicket.adOffer, 'ticket35');
  assert.match(origTicket.offerBadge, /Nightly \$35K GTD/i);

  // Unknown utm_content returns null hook cleanly
  assert.equal(resolveKingsClubAdCreativeHook({ utmContent: 'unknown_id' }), null);
});

test('LAW: OAuth error and phone-only recovery preserve club invite & attribution while stripping PII and error flags', () => {
  const href = buildOAuthRecoverySignupHref(
    '?ref=ZG9YGMZ&utm_source=fb&utm_content=120249467533830539&fbclid=abc123&email=leak@example.com&phone=5551234567&authError=provider&provider=facebook',
  );
  assert.match(href, /^\/auth\/signup\?/);
  assert.match(href, /ref=ZG9YGMZ/);
  assert.match(href, /utm_source=fb/);
  assert.match(href, /utm_content=120249467533830539/);
  assert.match(href, /fbclid=abc123/);
  assert.doesNotMatch(href, /email=/);
  assert.doesNotMatch(href, /phone=/);
  assert.doesNotMatch(href, /authError=/);
  assert.doesNotMatch(href, /provider=/);

  // Fallback query preserves signup_referral and rejects open redirects
  const fallbackHref = buildOAuthRecoverySignupHref('', {
    signup_referral: 'ZG9YGMZ',
    next: '//evil.example.com/phish',
    offer: 'ticket35',
  });
  assert.match(fallbackHref, /ref=ZG9YGMZ/);
  assert.match(fallbackHref, /offer=ticket35/);
  assert.doesNotMatch(fallbackHref, /evil\.example\.com/);

  // callback.js wires buildOAuthRecoverySignupHref into both recovery flows
  const cbSrc = readRepo('pages/auth/callback.js');
  assert.match(cbSrc, /buildOAuthRecoverySignupHref/);
  assert.match(cbSrc, /oauthErrorRecovery\.emailHref/);
});

test('LAW: VoIP refusal copy guides real mobile users and lead-feed exposes Midway promo wallet + OTP stall telemetry', () => {
  assert.match(VOIP_REFUSAL_MESSAGE, /Google Voice/i);
  assert.match(VOIP_REFUSAL_MESSAGE, /mobile carrier number/i);

  const feedSrc = readRepo('pages/api/internal/kings-club-lead-feed.js');
  assert.match(feedSrc, /union_wallets/);
  assert.match(feedSrc, /promoWalletChips/);
  assert.match(feedSrc, /promoWalletFloor/);
  assert.match(feedSrc, /pendingDualVerified/);
  // Root-cause regression guard: Lead Form ads must attribute via meta_lead_ads_intake
  // so high-performing Lead Form ads never report false 0 verified players.
  assert.match(feedSrc, /meta_lead_ads_intake/);
  assert.match(feedSrc, /leadIntakeByUser/);

  // Same-evening 2h first-hand activation nudge + lead_id forwarded on OfferAutoIssued, FirstHandPlayed, KingsClubJoined
  const payoutSrc = readRepo('src/lib/acquisition/kingsClubAdOfferPayout.mjs');
  assert.match(payoutSrc, /cutoff2hIso/);
  assert.match(payoutSrc, /leadId:\s*offerLeadId/);
  assert.match(payoutSrc, /leadId:\s*leadIdByUser\.get/);
  const detailsSrc = readRepo('pages/api/profile/signup-details.js');
  assert.match(detailsSrc, /lookupAndMatchLeadId/);
});

test('LAW: Facebook Lead Form bridge guides prefilled leads directly to account completion with zero re-typing', () => {
  const signupSrc = readRepo('pages/auth/signup.js');
  // Guided prefill banner confirms saved Facebook info + offers direct Jump To Password CTA
  assert.match(signupSrc, /data-testid="signup-prefill-notice"/);
  assert.match(signupSrc, /data-testid="signup-prefill-jump-password"/);
  assert.match(signupSrc, /Your Facebook Details Are Already Filled In/);
  // Route B phone match marks prefillApplied=true and auto-focuses signup-password
  assert.match(signupSrc, /setPrefillApplied\(true\);\s*\n\s*setRouteBStatus\('matched'\)/);
  assert.match(signupSrc, /getElementById\('signup-password'\)/);
  // Meta IAB visitors see the Route B phone autofill bridge immediately above Or Use Email
  assert.match(signupSrc, /clubReferral && !prefillApplied && iabInfo\?\.isMetaIAB/);
});

test('LAW: cross-pollinated Deposit Players ad IDs + adName fallback hooks + fast-signup attribution backfill are permanently wired', () => {
  assert.equal(resolveKingsClubAdCreativeHook({ adId: '120249477013670539' })?.key, 'bankroll');
  assert.equal(resolveKingsClubAdCreativeHook({ adId: '120249477013680539' })?.key, 'nightly_35k');
  assert.equal(resolveKingsClubAdCreativeHook({ adName: 'Future Mystery Bounty Copy V9' })?.key, 'mystery_bounty');
  assert.equal(resolveKingsClubAdCreativeHook({ adName: 'Future Bankroll Builder V12' })?.key, 'bankroll');
  assert.equal(resolveKingsClubAdCreativeHook({ adName: 'Future Nightly 35K Free Ticket V9' })?.key, 'nightly_35k');

  const feedSrc = readRepo('pages/api/internal/kings-club-lead-feed.js');
  assert.match(feedSrc, /leadIntakeByEmailHash/);
  assert.match(feedSrc, /leadIntakeByPhoneHash/);
  assert.match(feedSrc, /attributionSinceIso/);

  const prefillSrc = readRepo('pages/api/internal/lead-prefill-link.js');
  assert.match(prefillSrc, /matched_user_id:\s*existingProf\.id/);
});

test('LAW: Meta App secrets are strictly isolated per Meta App (FACEBOOK_APP_SECRET never poisons CAPI or Lead Ads webhook; join-club CAPI is receipt-tracked)', () => {
  const capiSrc = readRepo('src/lib/meta/conversionsApi.mjs');
  assert.doesNotMatch(
    capiSrc,
    /process\.env\.FACEBOOK_APP_SECRET/,
    'conversionsApi.mjs must NEVER read FACEBOOK_APP_SECRET (Website Login App 838993589254717) to sign META_CAPI_TOKEN',
  );
  assert.match(capiSrc, /process\.env\.META_CAPI_APP_SECRET/, 'conversionsApi.mjs must only read dedicated META_CAPI_APP_SECRET');
  assert.match(capiSrc, /console\.warn\('\[meta-capi\] Graph API rejected event'/, 'conversionsApi.mjs must log sanitized Graph API rejection details');

  const leadsSrc = readRepo('pages/api/webhooks/meta-leads.js');
  assert.doesNotMatch(
    leadsSrc,
    /process\.env\.FACEBOOK_APP_SECRET/,
    'meta-leads webhook (App 3097921623904863) must NEVER fall back to FACEBOOK_APP_SECRET (Login App 838993589254717)',
  );
  assert.match(leadsSrc, /process\.env\.META_LEADS_APP_SECRET/);

  // Login App callbacks must still keep FACEBOOK_APP_SECRET intact
  assert.match(readRepo('pages/api/auth/facebook-data-deletion.js'), /process\.env\.FACEBOOK_APP_SECRET/);
  assert.match(readRepo('pages/api/auth/facebook-deauthorize.js'), /process\.env\.FACEBOOK_APP_SECRET/);

  // Direct join-club KingsClubJoined must claim/mark receipts + enrich EMQ + match leadId
  const joinClubSrc = readRepo('pages/api/club-arena/join-club.js');
  assert.match(joinClubSrc, /claimMetaConversionReceipt/);
  assert.match(joinClubSrc, /markMetaConversionReceiptSent/);
  assert.match(joinClubSrc, /enrichCapiUserData/);
  assert.match(joinClubSrc, /lookupAndMatchLeadId/);
});
