# VIP Is Bought With Money Only (2026-12-22)

## The ruling

VIP is $1 for the first month, then $20 a month, and VIP is only ever bought.
Bought means money. Diamonds do not buy VIP, for yourself or as a gift.

## What a production audit found on 2026-12-22

The 2026-12-18 audit (`2026-12-18-vip-is-only-bought.md`) removed every free
grant of VIP. It kept one thing it should not have: it listed "paid Diamond
terms" as a way to buy VIP and allowlisted the Diamond route by name in the
law. So after a change called "VIP is only ever bought", a member could still
turn Diamonds into VIP in four places:

| # | Where | What it did |
|---|-------|-------------|
| 1 | `pages/hub/diamond-store.js` | "Pay With Diamonds Instead" under every plan, a review dialog, a protected request to the route below, and "Lifetime VIP Is Bought With Diamonds" where Card checkout was off |
| 2 | `pages/api/store/purchase-vip-with-diamonds.js` | Debited 2,000 / 20,000 / 50,000 Diamonds and wrote the membership through the database's Diamond-for-VIP function |
| 3 | `src/components/store/VipGifts.jsx`, `pages/api/store/vip-gifts.js`, `src/lib/store/vipGiftContract.mjs` | A VIP gift could be paid from the sender's Diamond wallet; the friend redeemed it as VIP |
| 4 | Club Arena Marketplace, Membership tab | "Pay N Diamonds" on every plan, calling the same route |

One membership was sold this way (2026-11-02, monthly, 2,000 Diamonds). That
member keeps the term. No Diamond-paid gift was ever sent.

Copy that promised it: the store FAQ ("Every VIP Term Also Accepts
Diamonds"), the compare page ("Pay By Card Or With Diamonds", a Diamond line
on every plan, "All Diamond Plans Live"), the structured data for six product
pages ("Alternative One-Time Diamond Payment"), the markdown tool, and five
help-assistant knowledge sources ("a Diamond-funded month is 2,000 Diamonds").

## Why it existed

On 2026-09-05 the three terms were each given a Diamond price ("VIP is
monthly, yearly or lifetime"; `docs/changelog/2026-09-05-vip-is-monthly-yearly-or-lifetime.md`).
It was a product decision then. The later ruling replaced it, and the audit
that applied the ruling classified a Diamond debit as a purchase.

## What changed in this repository

- The route is a 410 tombstone. It reads no body, opens no database
  connection and names no database function. A browser tab or an installed
  Club Arena bundle that still holds the old button is told why.
- The store page has no Diamond payment for VIP: the button, the review
  dialog, the request, the recovery state and their helpers are deleted
  (about 600 lines). A plan whose Card checkout is off shows "Card Checkout Is
  Not Available For This Plan" and is disabled.
- `diamondCheckoutReady` is false on every plan in
  `src/data/diamondStoreData.js` and in `/api/club-arena/store-catalog`, and
  the catalog self-check now treats a Diamond-ready plan as a defect.
- Gifts are paid by card. The contract builds no Diamond offer, the route
  refuses `method: 'diamonds'` with 410 before the database, and the form has
  no payment-method choice.
- Structured data publishes no Diamond payment even for a catalog edited to
  say Diamond checkout is ready.
- All copy above says VIP is paid by card. The five knowledge sources say VIP
  cannot be bought with Diamonds.
- `scripts/verify-marketplace-deployment.mjs` expects 410 from the route and
  `diamondCheckoutReady: false` on every plan.

Kept on purpose: the labels that describe a term a member already holds
("Paid With Diamonds" in Settings, "Diamond Pass" in Manage, the `vip_diamonds`
source in the order ledger and receipts). They are history, and history does
not change because a product was retired.

## What changed in the database

Club Arena migration `20261223045248` (its pull request carries the file):
the function that debited the wallet and wrote the membership refuses and
touches nothing; a Diamond-paid gift is refused before the wallet; `vip_pricing`
can hold no active row. The same file removes the app-store VIP products
priced at $9.99 / $99.99, reprices two permanent packs and drops two dead VIP
definitions. Nothing in it touches a profile.

## What stops it returning

`__tests__/vip-is-only-ever-bought.law.test.mjs`:

- Section 2 no longer allowlists a Diamond-for-VIP function: naming any of
  them anywhere in `pages/` or `src/` fails.
- Section 7 (new): the route must stay a tombstone that reads and grants
  nothing; no plan may be Diamond-ready; no surface may carry any of the
  retired controls or sentences; the gift contract builds no Diamond offer and
  the gift route refuses one before the database.

## Order of release

The Club Arena client accepts the catalog with `diamondCheckoutReady` true or
false once its pull request is published. A tab still on the previous Club
Arena bundle requires `true` and would treat this catalog as unverified, which
switches its VIP purchase buttons off until it reloads. Merge this after the
Club Arena client is published.

## Not verified

No browser run of the store page or the gift form. The page was parse-checked
and its source-contract tests pass; nobody has looked at it rendered.
