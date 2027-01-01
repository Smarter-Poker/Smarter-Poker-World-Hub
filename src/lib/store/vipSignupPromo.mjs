/**
 * THE VIP SIGNUP PROMO (Dan, 2026-12-14).
 *
 *   "they need to actually sign up for vip, with a credit card and $1 cost to
 *    get this promo."
 *   "if they verify there phone number they will still get 1 month vip, but
 *    only vip. no diamonds, no 25 chips."
 *   "recurring billing should award 20 promo chips and 500 diamonds."
 *
 * One place owns the terms and the words, so every screen, email and help
 * answer says the same thing and the figures match what the server pays.
 *
 * PHONE VERIFICATION (Dan, 2026-12-17, superseding the 2026-12-14 VIP month):
 *   "eliminate the 'verify your phone number' for one month free vip, that
 *    doesn't exist anymore, its $1 VIP Only." and then "no don't retire it
 *    completly, they can still get 500 diamonds for verifying there phone
 *    number... make that the promo and thing to do to get more phone number
 *    validations."
 *
 * Who pays what:
 *   - Verifying a phone: 500 promotional Diamonds once per account, never VIP
 *     (pages/api/sms/verify-otp.js, Mint op signup:<uid>).
 *   - The paid $1 first month of VIP (a card subscription whose first invoice
 *     is paid): 500 promotional Diamonds once per account and the 25 signup
 *     chips for paid signups (public.fn_sp_vip_signup_promo_award, called by
 *     the Stripe webhook). The paid award is independent of the
 *     limited-time phone bonus and may only be claimed once per account.
 *   - Every paid renewal invoice: 25 promo chips from the Midway Union, once
 *     per invoice (public.fn_sp_vip_renewal_promo_award), plus 500 Diamonds on the
 *     same invoice. The calendar stipend excludes these paid months.
 */

// Immutable offer identifier. New signup economics require a new version. The
// renewal gift is every member's (20 to 25 chips, 2026-12-31), so it did not. Historical
// sessions without metadata predate the version and retain their original terms.
export const VIP_MONTHLY_VERSION = 'monthly-usd-1-20-v1';
export const VIP_SIGNUP_PROMO = Object.freeze({
  priceUsd: 1,
  vipDays: 30,
  diamonds: 500,
  chips: 25,
  // 25 since 2026-12-31 (Dan: "make all VIP renewals 25 chips, and 500 diamonds").
  // The database pays it: public.fn_sp_vip_renewal_promo_award. No renewal had been paid at 20.
  renewalChips: 25,
  renewalDiamonds: 500,
  phoneVipDays: 0,
  phoneDiamonds: 500,
});

/* Display copy, written once. Title Case for UI labels (#SmarterDesign). */
export const VIP_SIGNUP_PROMO_COPY = Object.freeze({
  // The paid offer.
  offerTitle: 'Join VIP For $1',
  offerLine: '$1 First Month Of VIP Includes 500 Diamonds And 25 Chips',
  offerShort: '$1 VIP: 500 Diamonds + 25 Chips',
  offerIncludes: 'Includes 500 Diamonds, 25 Chips And Your First Month Of VIP',
  offerChipsNote: '25 Promo Chips Once Per Account With Your Paid VIP Signup.',
  changeCard: 'A Saved Card Has Already Received The $1 Offer. No New Charge Was Made. Choose A Different Card At Checkout.',
  paymentLimit: 'One $1 Signup Per Account And Payment Method. If Your Payment Method Was Used Before, We Refund The $1 And Cancel The New Subscription.',
  reusedRefund: 'This Payment Method Already Received The $1 Offer. We Refunded The Full $1 And Canceled This Signup. No New VIP Month, Chips Or Diamonds Were Added. Use A Different Eligible Payment Method.',
  offerCta: 'Join VIP For $1',
  // Phone verification only.
  phoneTitle: 'Verify Your Phone For 500 Free Diamonds',
  phoneLine: 'Verify Your Phone Number To Get 500 Free Diamonds. No Card Needed.',
  phoneShort: '500 Free Diamonds On Phone Verify',
  phoneMenu: 'Get 500 Free Diamonds',
  // Both, for marketing lines that name the two ways in.
  bothShort: '500 Free Diamonds On Phone Verify, Or $1 VIP With 500 Diamonds + 25 Chips',
  // The renewal perk.
  renewalPerk: '25 Promo Chips And 500 Diamonds Every Paid Renewal',
  renewalPerkShort: '25 Promo Chips + 500 Diamonds Each Renewal',
  /* What the $1 buyer must know before paying (Dan, 2026-12-17: "user who
     sign up for the $1 vip need to know that the following month, they will
     be charged the $20, but they will receive 20 in promo chips, 500 diamonds
     and the one month vip for there $20 monthly vip card charge."). */
  renewalDisclosure: 'Next Month Your Card Is Charged $20. Every $20 Charge Includes 25 Promo Chips, 500 Diamonds And 1 Month Of VIP. Cancel Anytime After The First 10 Days Of Activation.',
  renewalDisclosureShort: 'Then $20/Month With 25 Promo Chips, 500 Diamonds And VIP. Cancel Anytime After The First 10 Days Of Activation.',
  /* A member whose VIP is already running (a promotional grant; the phone
     verification month was retired on 2026-12-17) may still take the $1 signup. It adds no VIP
     time: the membership month restarts on the signup day (Dan, 2026-12-17). */
  activeMemberTitle: 'Your VIP Is Active. The $1 Signup Is Still Yours.',
  activeMemberLine: 'Pay $1 Today And Get 500 Diamonds And 25 Chips. No Extra VIP Time Is Added: Your Membership Month Restarts Today.',
  activeMemberCta: 'Sign Up For $1',
  /* Active 25 To 1,000 Bankroll Challenge pre-acceptance disclosure (Dan, 2026-12-21):
     accepting the $1 VIP signup promo (500 Diamonds + 25 more chips) does not
     disqualify the challenge, and increases the payout target from 1,000 to 1,500
     chips upon explicit player confirmation before checkout. */
  bankrollChallengeTitle: 'Bankroll Challenge Target Increases To 1,500 Chips',
  bankrollChallengeNotice: 'Active 25 To 1,000 Bankroll Challenge: Accepting The $1 VIP Promo (500 Diamonds And 25 More Chips) Keeps Your Challenge Active And Increases Your Payout Target From 1,000 To 1,500 Chips.',
  bankrollChallengeDetail: 'You Are Active In The 25 To 1,000 Bankroll Challenge. Joining VIP For $1 Grants 500 Diamonds And 25 More Chips Without Ending Your Challenge. If You Accept This Promo, Your Bankroll Challenge Target Increases From 1,000 To 1,500 Chips Within Your 45-Day Time Limit For The 2,500 Chip Bonus.',
  bankrollChallengeConfirmRequired: 'You Have An Active 25 To 1,000 Bankroll Challenge. Accepting The $1 VIP Promo (500 Diamonds And 25 More Chips) Keeps Your Challenge Active And Increases Your Payout Target From 1,000 To 1,500 Chips. Confirm The 1,500 Target Before Continuing.',
  bankrollChallengeAcceptCta: 'Accept 1,500 Target & Continue',
  bankrollChallengeCancelCta: 'Keep 1,000 Target',
});

/** Chip statuses that end in the 25 chips being paid later, not refused. */
export const VIP_SIGNUP_CHIPS_PENDING_STATUSES = Object.freeze([
  'phone_not_verified',
  'waiting_for_club_join',
]);

/**
 * The locked claim checks paid VIP eligibility and can also settle the
 * separate seasonal phone offer for accounts without a paid subscription.
 * The operation identifier is internal. It lets the verification receipt
 * distinguish this credit from any already posted by the profile trigger.
 */
export async function requestVipSignupChips(supabase, userId) {
  try {
    const { data: grant, error } = await supabase.rpc('fn_sp_vip_signup_promo_claim_chips', {
      p_user_id: userId,
    });
    if (error) return { status: 'rpc_error', amount: 0 };
    const paid = grant?.success === true && grant?.replayed !== true && grant?.status === 'granted';
    return {
      status: grant?.status || 'refused',
      amount: paid ? Number(grant.amount || 0) : 0,
      operation: grant?.op_id || null,
      clubId: grant?.club_id || null,
    };
  } catch (_error) {
    return { status: 'rpc_exception', amount: 0 };
  }
}
