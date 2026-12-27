# A Premium Pass Is Bought On The Server

Date: 2026-12-23. Branch: agent/cw-vip/day-pass (on top of #4629). Database half:
Club Arena migration `20261223063806`.

## What Was Wrong

Nobody could buy a 24-hour pass. Every tap on either purchase button in the
upgrade popup was refused by the database. One pass has ever been sold
(2026-03-01).

## Why It Broke

`purchaseFeatureAccess` ran in the browser. It called `deduct_diamonds` with a
price the browser chose, fell back to `add_diamonds_to_balance` with a negative
amount, inserted into `premium_feature_access` itself and tried a refund when that
failed. Migration 20260803140000 took EXECUTE on the Diamond functions from
browser roles, correctly: a browser that can change a balance can mint. Game entry
charges were moved to `/api/diamonds/spend`; the pass purchase was not, and nothing
failed loudly because its error was only shown to the player.

## What Changed

- `POST /api/gates/purchase-pass` `{ featureKey, requestId }`. Buyer from the
  session (Bearer header only), verified email as on every store purchase, the store
  write rate limit, and one call to `fn_purchase_premium_pass`. Any other field,
  a price included, is refused.
- `purchaseFeatureAccess(userId, featureKey)` and `purchaseDailyUnlockAll(userId)`
  call that route. The browser debit, the direct inserts and the refund path are
  gone. A purchase whose answer never arrived keeps its request id, so Try Again
  asks about the same purchase and cannot charge twice.
- Prices are no longer in the browser. A `denied` answer from
  `/api/gates/feature-access` carries `passes`, read from the database function that
  charges for them; the popup shows those. Until they arrive it shows `--` and sells
  nothing. The popup's look is unchanged.
- "Already have it" (a VIP, or a pass bought in another tab) asks the gate again
  instead of leaving the player on a paywall.
- `purchaseVipWithDiamonds` and `VIP_DIAMOND_COST` are deleted. Nothing called them,
  and VIP is not sold for Diamonds (#4631).

## Release Order

The Club Arena migration must be installed first. Before it, the gate still
answers and the popup shows no price; no purchase is possible, as today. CHECK 26
(phantom RPCs) stays red on this pull request until both functions exist.

## What Guards It

`__tests__/a-pass-is-bought-on-the-server.law.test.mjs`: no browser code names
`deduct_diamonds` or `add_diamonds_to_balance` or writes `premium_feature_access`;
the real route and the real client functions are run against fakes; no pass price is
written in browser code. The transaction itself is proved on PostgreSQL in Club
Arena (`tests/unit/premiumPassPurchase.pg.test.ts`).

## Still Open

The database refuses to sell a pass during the free first week. World Hub's gate
(`checkServerFeatureAccess`) does not know that week yet, so it would refuse the
player the feature as well. The week installs switched off. The gate must read
`fn_vip_entitlement` before anybody turns it on.

`vendor/commander-shared` is a copy. The same purchase code is still upstream in
`Smarter-Poker/commander-shared` (pull request 221 changes only the access check).
Until upstream carries this, a vendor sync would bring the browser debit back; the
law here fails if it does.
