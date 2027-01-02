import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const readRepo = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');

test('LAW: isDualVerifiedOfferStalled never false-alarms during cutover freeze, grace window, or settled offers', async () => {
  const {
    PENDING_DUAL_VERIFIED_GRACE_MS,
    isDualVerifiedOfferStalled,
  } = await import('../src/lib/acquisition/kingsClubAdOfferPayout.mjs');

  assert.equal(PENDING_DUAL_VERIFIED_GRACE_MS, 10 * 60 * 1000);
  const nowMs = Date.parse('2027-01-02T01:04:07.000Z');

  // 1. Players who verified during the :58-:05 engine cutover break (within 10m grace)
  assert.equal(
    isDualVerifiedOfferStalled({
      phoneVerified: true,
      emailVerified: true,
      offer: { status: 'pending', hold_reason: null, created_at: '2027-01-02T00:55:29Z', updated_at: '2027-01-02T00:59:51Z' },
      alreadyAwarded: false,
      alreadyDenied: false,
      platformFrozen: false,
      nowMs,
    }),
    false,
    'Offer within 10-minute settlement grace window must not trigger stall alert'
  );

  // 2. Active platform/entry-purchase freeze never triggers stall alert
  assert.equal(
    isDualVerifiedOfferStalled({
      phoneVerified: true,
      emailVerified: true,
      offer: { status: 'pending', hold_reason: null, created_at: '2027-01-02T00:30:00Z', updated_at: '2027-01-02T00:30:00Z' },
      alreadyAwarded: false,
      alreadyDenied: false,
      platformFrozen: true,
      nowMs,
    }),
    false,
    'Active platform freeze must not trigger stall alert'
  );

  // 3. Player already paid in sp_signup_welcome_back_awards (stale pending offer row)
  assert.equal(
    isDualVerifiedOfferStalled({
      phoneVerified: true,
      emailVerified: true,
      offer: { status: 'pending', hold_reason: null, created_at: '2027-01-02T00:10:00Z', updated_at: '2027-01-02T00:10:00Z' },
      alreadyAwarded: true,
      alreadyDenied: false,
      platformFrozen: false,
      nowMs,
    }),
    false,
    'Already-awarded player must never be counted as stalled'
  );

  // 4. Player already denied in ca_signup_bonus_reviews
  assert.equal(
    isDualVerifiedOfferStalled({
      phoneVerified: true,
      emailVerified: true,
      offer: { status: 'pending', hold_reason: null, created_at: '2027-01-02T00:10:00Z', updated_at: '2027-01-02T00:10:00Z' },
      alreadyAwarded: false,
      alreadyDenied: true,
      platformFrozen: false,
      nowMs,
    }),
    false,
    'Already-denied player must never be counted as stalled'
  );

  // 5. Player waiting on alias or club join prerequisite
  for (const hold_reason of ['waiting_alias', 'waiting_club_join']) {
    assert.equal(
      isDualVerifiedOfferStalled({
        phoneVerified: true,
        emailVerified: true,
        offer: { status: 'pending', hold_reason, created_at: '2027-01-02T00:10:00Z', updated_at: '2027-01-02T00:10:00Z' },
        alreadyAwarded: false,
        alreadyDenied: false,
        platformFrozen: false,
        nowMs,
      }),
      false,
      `hold_reason=${hold_reason} is a player prerequisite, not a payout stall`
    );
  }

  // 6. Genuine stall: dual-verified, pending > 10m, not awarded, not denied, not frozen
  assert.equal(
    isDualVerifiedOfferStalled({
      phoneVerified: true,
      emailVerified: true,
      offer: { status: 'pending', hold_reason: null, created_at: '2027-01-02T00:40:00Z', updated_at: '2027-01-02T00:40:00Z' },
      alreadyAwarded: false,
      alreadyDenied: false,
      platformFrozen: false,
      nowMs,
    }),
    true,
    'Genuine >10m stalled dual-verified pending offer must still trigger stall canary'
  );
});

test('LAW: funnel_health queries authoritative award/review/freeze state and kingsClubAdOfferPayout reconciles all settled states', () => {
  const feedSrc = readRepo('pages/api/internal/kings-club-lead-feed.js');
  assert.match(feedSrc, /sp_signup_welcome_back_awards/);
  assert.match(feedSrc, /ca_signup_bonus_reviews/);
  assert.match(feedSrc, /fn_platform_frozen/);
  assert.match(feedSrc, /fn_entry_purchases_frozen/);
  assert.match(feedSrc, /isDualVerifiedOfferStalled\(/);
  assert.match(feedSrc, /platformFrozen/);

  const payoutSrc = readRepo('src/lib/acquisition/kingsClubAdOfferPayout.mjs');
  assert.match(payoutSrc, /status === 'declined' \|\| status === 'review_denied' \|\| status === 'chip_dumping_disqualified'/);
  assert.match(payoutSrc, /\['auto_issued', 'already_claimed', 'declined'\]/);
  assert.match(payoutSrc, /5b\. Reconcile pending club_invite_ticket_queue rows/);
  assert.match(payoutSrc, /sp_signup_welcome_back_awards/);
  assert.match(payoutSrc, /ca_signup_bonus_reviews/);
});
