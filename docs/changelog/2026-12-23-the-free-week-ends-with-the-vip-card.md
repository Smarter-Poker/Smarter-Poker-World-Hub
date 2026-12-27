# The free week ends with the VIP card in front of the player (2026-12-23)

Awaiting the owner's approval of the renders. Not published.

**What was wrong.** The free month converted nobody of 996: it ended and nothing said so.

**Now.** `src/components/vip/VipWeekOffer.jsx` shows the VIP card on days 5, 6 and 7 of the free week, on the first
visit after it ends, and once on day 14. Club Arena's `fn_vip_week_offer_due` decides which is due and
`fn_vip_week_offer_show` records it before the browser is told, so nothing about it is kept in the browser.
`POST /api/store/vip-week-offer` puts the price on it by the rule checkout charges from (`resolveVipIntroOffer`): $1,
or $20 for an account that has used the $1. A price that cannot be read shows nothing and uses nothing up.

**Where.** Pages a member reads (`vipWeekOfferMayOpen`), when no other dialog is open and nobody is typing. The database
refuses while the player is in a seat. Club Arena's own screens do not show it.

**Found on the way.** The Hub's closed command menu is always in the page as a modal dialog. A plain `aria-modal` query
matches it, so a prompt that waits for other dialogs waits for ever. `hasOpenModalDialog` asks what is on screen.

**Guard.** `__tests__/vip-week-offer.law.test.mjs`. Renders and the walk: `scripts/render-marketplace/vip-week-offer.mjs`.
