# Sign Up For VIP row: what broke, how, and what now stops it (2026-12-17)

Dan, 2026-12-17: "FULLY BUILD, FIX AND ENHANCE ALL OF THESE ... GO BACK THROUGH EACH ONE, FIGURE OUT WHY IT
BROKE AND HOW. THEN HARDEN EACH AND EVERY ONE OF THE ISSUES".

Scope: the World Hub side of the menu row (PR "Sign Up For VIP row states"), with Club Arena's own record in its
`docs/changelog/2026-12-17-vip-signup-row-states-and-hardening.md`.

## 1. A member whose renewal failed was sent into a refused checkout

- What: VIP is revoked when a Card renewal fails (owner ruling 2026-11-27) but the subscription stays open while
  Stripe retries. The row read "is this account VIP?" only, so it said "Sign Up For VIP"; the purchase page then
  got `ACTIVE_SUBSCRIPTION_EXISTS` from Checkout. No double charge was possible (Checkout already blocks
  past_due/unpaid), but the member hit a dead end, and the manage page only showed a generic "Did a renewal fail?".
- How: `/api/store/vip-membership-status` read subscriptions in `active|trialing` only, so no display could know
  a failed renewal existed. Each surface inferred the offer from `isVip`.
- Fix: the route also reads the newest `past_due|unpaid|incomplete|paused` VIP Card row and publishes one
  `menuOffer` decided by `resolveVipMenuOffer` (src/lib/store/vipMenuOffer.mjs): `update_card` leads to the manage
  page, which now leads with "Update Your Card" (`membership.renewalFailed`).
- Guard: `__tests__/sign-up-for-vip-is-the-top-menu-setting.law.test.mjs` pins the precedence (both failed
  statuses -> update_card, settling statuses -> hidden) and the route's query, Card-only filter and fields.

## 2. Members on a free or prepaid VIP term never saw the offer

- What: the phone-verification free month (and diamond passes) make the account VIP, so the row was hidden until
  the term had already lapsed; and Checkout refuses Card checkout while the term runs (VIP_ENTITLEMENT_ACTIVE), so
  a member who found the plan page was refused without being told when it would open.
- How: visibility was `!isVip`; the purchase page never read `introOffer.checkoutOpensAt`, which the route has
  published since the $1 offer shipped.
- Fix: `term_ending` ("Keep Your VIP") in the term's last 7 days, priced by what follows it; the purchase page
  reads `checkoutOpensAt`, disables the Card button and says the date.
- Guard: law pins the 7-day window, the after-term price and the page's disabled state and notice.

## 3. The row could stay up after paying, and could flash at a member

- What/How: the World Hub cached the intro answer for 60 s and Club Arena read VIP once per mount, ignoring expiry.
- Fix: one visibility rule (`vipMenuRowVisible`): unanswered -> hidden, member -> hidden, the app's live VIP flag
  (realtime) hides it at once, and a change of that flag re-reads the answer (`useVipMenuOffer`).
- Guard: law pins the rule; Club Arena pins its own use of `useHeaderDataStore.isVipActive`.

## 4. Two apps, two sets of words ("1 USD" against "$1")

- How: each app wrote its own copy from its own reading of the offer.
- Fix: one server state, one copy table (contract section 3, `vipSignupRowCopy` here, its mirror in Club Arena),
  and the wording test's hash vectors pinned in both repositories so both split players the same way.
- Limit, stated: two repositories cannot share one test file; each pins the identical table and vectors.

## 5. The approved row was cramped on a phone

- What: at a 375 px phone (320 px drawer) the right-hand price pill cut the title to "Sign Up ..." and wrapped the
  line to 4-6 rows.
- How: the design was reviewed from a wide render only, against this repository's own mobile-first rule.
- Fix: the pill sits under the words. Guard: the law pins the pill's position and that no width rule hides it;
  renders are now made at 375 px.

## 6. Two defects caught by the new tests before shipping

- A destructuring default (`otherCardStatus = null`) turned "the subscription read failed" into "no subscription",
  which would have offered checkout instead of saying nothing. Now an explicit `subscriptionsUnread` flag.
- With an unread subscription, a Card member in the last week of the month would have been told "Your VIP Ends".
  The unread check now precedes the term check. Both pinned in the law.

## 7. A tracking design that would have broken Stripe idempotency (not shipped)

Putting the row's `entry` into Checkout metadata would have sent different parameters under a reused checkout
request id (same plan, different entry), which Stripe rejects. The entry goes to the first-party funnel
(`marketplace_funnel_events`, same tab session as the checkout) instead; pinned in `vip-purchase-wiring.test.mjs`.

## 8. Not built, with reasons

- World Hub home plate: the owner's 2026-08-29 rule in pages/hub/index.js forbids adverts on the hub home (the
  fixed carousel means any in-flow strip covers the cards).
- Club Commander staff back office: staff are venue operators, not the VIP audience; Commander's player pages
  under /hub already use this drawer and get the row.
