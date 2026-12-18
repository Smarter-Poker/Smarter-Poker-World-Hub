# Phone verification pays 500 Diamonds, not a VIP month (2026-12-17)

## The rulings

Dan, 2026-12-17, 18:55 Chicago: "eliminate the 'verify your phone number' for
one month free vip, that doesn't exist anymore, its $1 VIP Only."

Dan, 2026-12-17, 18:57 Chicago: "no don't retire it completly, they can still
get 500 diamonds for verifying there phone number... make that the promo and
thing to do to get more phone number validations."

Together they supersede the 2026-12-14 ruling ("if they verify there phone
number they will still get 1 month vip, but only vip").

## What changed

- `pages/api/sms/verify-otp.js` no longer writes `is_vip`, `vip_tier` or
  `vip_expires_at` (the 30-day VIP grant and its zero-amount ledger note are
  gone). On the FIRST verification of an account with a non-disposable email,
  and only when `src/lib/welcomePackage.js` says the welcome package was never
  paid, it mints 500 promotional Diamonds through `fn_ca_mint` under op
  `signup:<uid>`, the same lifetime-once op the welcome package always used.
  A replayed op, an account paid at birth (created before 2026-09-03) or by an
  older seed/signup_bonus path, or an unreadable ledger pays nothing.
  Response shape is unchanged for older clients: `vipGranted` is always false,
  `vipDays` always 0, `welcomeDiamonds` is 500 when paid now, and
  `packageStatus` is one of `granted`, `already_claimed`, `phone_verified`
  (a re-verification or number change), `withheld_disposable`, `mint_refused`.
- `pages/api/auth/ensure-profile.js` (the orphan-profile INSERT) no longer
  gives a phone-verified account a 30-day VIP card at birth.
- Offer logic (`src/lib/store/phoneWelcomeOfferTerms.mjs`,
  `phoneWelcomeOffer.js`, the `phoneOffer` field of
  `/api/store/vip-membership-status`): eligible = unverified phone,
  non-disposable email, welcome ledger unpaid; answers
  `{ eligible, vipDays: 0, diamonds: 500 }`. VIP status no longer matters, so
  VIP and lifetime members are offered the Diamonds too. An account the ledger
  already paid is answered `already_claimed`.
- Every surface that said "verify your phone for a free VIP month" now says
  "Verify Your Phone For 500 Free Diamonds" (or the matching short form): the
  verify page and its success screen, the pick-one welcome, the VIP kit phone
  step (GameCostPopup, OutOfDiamondsModal, PreflopVipUpsell, Diamond Store),
  the hub nudge and hamburger item, SEO signup sheets and bars, newsletter,
  promo, lifecycle and drip emails, the magazine, the help assistants
  (Geeves, live help, Jarvis), the rewards catalog label and the email
  verification email. The Day-25 "your free VIP access wraps up" email now
  invites the player to VIP instead of describing a month they never had.
- `src/lib/store/vipSignupPromo.mjs`: `phoneVipDays: 0`, `phoneDiamonds: 500`,
  phone copy constants reworded.

## What stays

- Phone verification itself (the anti-multi-account control), the
  duplicate-number refusal, number change with current-factor proof, second
  factor rebind and the OTP flow.
- The paid $1 VIP signup: its own 500 Diamonds (Mint op `vip-signup:<uid>`,
  `public.fn_sp_vip_signup_promo_award`) and 25 chips are unchanged. The two
  500s are separate ops; nothing in either path reads the other's op, so
  neither blocks the other. A player can earn both.
- The separate Welcome-Back offer and the Reddit /start bonus still grant VIP;
  they are not phone verification.

## Existing free-month holders

Nothing is revoked or shortened: verify-otp no longer touches the VIP columns
at all, so a month granted before this change runs to its own
`vip_expires_at`. Accounts that verified between 2026-12-14 and 2026-12-17
received the VIP month and no Diamonds; they are already phone-verified, so
the first-verification rule does not pay them the 500 now. That is a
deliberate reading of "first verification only"; a back-pay, if wanted, is a
separate settlement.

## Known follow-ups (not changed here)

- A refused Mint (issuance freeze) on the first verification is not retried:
  the 2026-12-14 change removed ensure-profile's later-login re-ask, and the
  first-verification rule means a later verification will not ask again. The
  response reports `mint_refused`.
- `src/lib/phoneWelcome.js` still skips the phone onboarding screen for VIP
  card holders; with the reward now Diamonds, VIP members could be shown it too.
- `smarter_private.kings_phone_offer_refusal` (Club Arena) still reads
  `signup:<uid>` as "welcome package paid"; consistent with this change.

Pinned by `__tests__/phone-verification-pays-diamonds-not-vip.law.test.mjs`.
