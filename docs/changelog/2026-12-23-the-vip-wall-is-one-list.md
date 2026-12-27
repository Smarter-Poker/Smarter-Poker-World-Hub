# The VIP page is the VIP wall, and every VIP surface reads one list (2026-12-23)

Awaiting the owner's approval of the renders. Not published.

**What was wrong.** What VIP gives was typed in three places: two lists in `src/data/diamondStoreData.js` and the
rows inside the upgrade prompts. Nothing tied them to the game, so they sold emoji packs and player tags that no screen
delivers, and left out the card squeeze.

**Now.** `src/data/vipWall.js` is the only list. Each row has a group, a label, what VIP gets, what it costs without
VIP, and `live`. The VIP page, the store, Compare, the feature gate popup and the out-of-diamonds prompt read it, and `GET /api/store/vip-wall` serves it. A row that is not live stays in the file with the reason and cannot leave
it. Allowances come from `src/data/vipMonthlyAllowances.js`; per-use prices come from `public.feature_pricing` at read
time, so a re-price changes the wall without a release.

**The states.** Visitor and non-member (offer), trial, expired trial, member (usage, saving, renewal date), payment
failed (what is off, one button), plus loading, settling and unreadable. `src/lib/store/vipWallState.mjs` decides from
server answers only. The free week comes from `public.fn_vip_entitlement_report`, the call the server gate already
makes: a running week is the trial view, an ended one the expired view, and a member is always the member view. The
days left are counted from the server's clock. While the free week is switched off the report names no week and nobody
sees either. The recap and usage figures are null, never zero, when they cannot be read.

**Order.** Club Arena's `fn_vip_monthly_allowances()` is installed, so 500 / 200 / 500 is what the game enforces.

**Guard.** `__tests__/vip-wall-one-list.law.test.mjs`. Renders: `scripts/render-marketplace/vip-wall-states.mjs`.

**Free for everyone, so not on the wall.** Auto time bank and offline protection are not VIP perks: nobody ever bought
either and the purchase did nothing. They are off the list, the prompts, Compare and the public catalog. Double daily
diamonds is live: `smarter_private.daily_v1_reward_terms` version 2 pays a perfect week 270 to VIP and 135 to everyone
else from December 24, 2026.

**Prices are the server's.** Day pass prices on the wall come from `public.fn_premium_pass_catalog()` through the wall's
route, as the gate popup's already do (#4642, #4655). A pass the catalog stops selling reads Not Sold. Until the route
answers, the wall prints `src/content/product/passes.mjs`, which a required check compares with the live catalog.

**One upgrade prompt.** `VIPGateModal` printed "25 Diamonds" for every feature and is deleted. The six screens that used
it open `FeatureGatePopup`, which prints and charges the server's price. The Bankroll tools now ask for the pass that is
sold (`bankroll_pro`); they asked for `bankroll_manager`, which nobody can buy, so a payer stayed locked out. Hand
History has no pass of its own, so it offers VIP or All-Access, and
the hook now accepts the server's All-Access answer there (it ignored it). `no-upgrade-prompt-types-a-price.law.test.mjs` fails on
any typed price in a prompt.

**The Starter Checklist** no longer opens on the VIP pages, where it covered the edge of the $1 button.
