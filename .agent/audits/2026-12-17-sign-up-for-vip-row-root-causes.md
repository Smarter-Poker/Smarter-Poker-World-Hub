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

- What: the phone-verification free month made the account VIP, so the row (visibility `!isVip`) hid the $1
  offer from exactly the players it was built for; and a paid Diamond/gift term made Checkout refuse Card
  checkout (VIP_ENTITLEMENT_ACTIVE) without the plan page saying when it would open.
- How: visibility read "is VIP now", which conflates VIP access with a VIP signup. Migration 20261127074620
  already lets a complimentary term buy the $1 Card plan; the row never asked the server that question.
- Fix: the row shows whatever the server's `menuOffer` says. A free-month member gets `intro` (owner ruling
  2026-12-17, CLAUDE.md 10.46 "VIP access is not a VIP signup"). A paid term gets `term_ending` ("Keep Your VIP")
  in its last 7 days; the plan page reads `checkoutOpensAt`, disables the Card button and names the date.
- Guard: the law pins free month vs paid term vs Lifetime, the 7-day window and the page's blocked notice;
  `vip-free-month-is-not-a-diamond-pass` (the other session's law) stays green on top.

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

- Direct-to-checkout from the row: dropped. The owner's renewal-disclosure ruling (a $1 buyer must read that
  month two is $20 with 20 promo chips, 500 diamonds and VIP before paying) means the row opens the plan page,
  never Stripe. `start=checkout` is refused by the law in both apps.
- Double charge: never possible. Checkout already refuses a second subscription (ACTIVE_SUBSCRIPTION_EXISTS);
  the defect was a dead end for a member, fixed in 1 and 3.
- World Hub home plate: the owner's 2026-08-29 rule in pages/hub/index.js forbids adverts on the hub home.
- Club Arena lobby plate: the lobby promo strip was retired (tests/an-advert-is-a-picture.law.test.ts).
- Club Commander staff back office: staff are venue operators, not the VIP audience; Commander's player pages
  under /hub already use this drawer and get the row.

## 9. The live check copied the words it checks (caught before shipping)

- What: the nightly check carried its own hand copy of the row's words; it was stale within the hour the copy
  changed (pill moved, free-month rule).
- Fix and guard: `scripts/qualification/vipMenuLiveExpectations.mjs` imports `vipSignupRowCopy` and
  `vipSignupRowHref` from `src/lib/store/vipMenuOffer.mjs`, and its law refuses a literal row string in that file.

## 10. Gold, and a crown nobody asked for (twice)

- What: the plate shipped gold (the site uses none), a generic line crown, then a hand-drawn SVG crown, all
  rejected by Dan on 2026-12-17 ("use what we already use in the vip page").
- How: each look was invented instead of taken from the approved VIP surface.
- Fix: chrome and blue LED plate; the row wears `vip-crest.webp`, the crest the VIP page's plan cards wear
  (`src/components/store/StoreCards.js`). Club Arena imports a byte-identical copy.
- Guard: the row law refuses gold/amber colours, an SVG or icon-set crown, and requires the crest path; the Club
  Arena law pins the crest's sha256.

## 11. The Training drawer reference went red on main for every pull request

- What: from #4257 (the first Sign Up For VIP row, 2026-12-17 22:40 UTC) the "Chromium and WebKit footer contract"
  job failed on main and every PR: `e2e/022-world-menu-visual.spec.ts` Training drawer, ~28-29k pixels (0.16 > 0.15).
- How: the row joined every World drawer; its words and presence depend on the account and a server answer that
  lands after the drawer opens, so the fixed pixel references (made without it) could not hold it. The other
  drawers stayed under the 15% tolerance by luck. The job kept no images, so the failure could not even be inspected.
- Fix: the drawer screenshot hides `[data-menu-top="vip-signup"]` (the row has its own laws and the nightly live
  check); the job now uploads a failed drawer snapshot's actual/expected/diff images (`world-menu-visual-diffs`).
- Guard: the row law requires the spec's exclusion style.
