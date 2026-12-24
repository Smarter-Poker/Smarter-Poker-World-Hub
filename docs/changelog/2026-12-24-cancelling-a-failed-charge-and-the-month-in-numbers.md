# Cancelling, a failed charge, and the month in numbers (2026-12-24)

The first 34 members reach their first $20 charge from January 11, 2027. Four things they meet around it.

**Cancelling is Cancel VIP, then Cancel VIP.** The button was called "Schedule End Of Membership" at the foot of the
second panel. Its dialog said what the member would "give up", sold the yearly plan and the diamond pass, made Keep
Membership the bright button and put the real one below a phone's fold. Now Cancel VIP is on the first screen of
`/hub/vip-membership/manage` and the screen it opens says what stays, until when, and what stops, with the buttons in a
bar that never scrolls away. The reason is optional and still goes to `vip_subscriptions.cancel_reason`. The route and
its Stripe call are unchanged. There is no pause and no cheaper card: neither is approved. Do not add an offer, a
second question or a plea here; a subscription that is hard to cancel is a legal risk.

**A failed charge has one banner and one button.** `VipPaymentBanner` is straight under the title on Manage, where it
opens the existing Stripe card page, and in Settings, which used to tell the same member "No Active Membership" and
offer a second signup that checkout refuses. The VIP page uses the same words (`vipPaymentFailedCopy.mjs`). They say
access from the card is off until the charge clears; the old words said until the card is updated, which is not what
happens. The notice existed (`buildVipPaymentFailedNotice`, one per invoice by primary key); its words changed. It is
not on the Hub home page: the owner allows no floating bars there.

**The VIP page states the month.** What was used, what it would have cost at the `feature_pricing` rows, the next charge
from the member's own `vip_subscriptions` row ("Your First $20 Charge" until a renewal is recorded), and the reset as the
moment it happens. Allowances reset at midnight UTC on the first, 6 PM Central the evening before; the page said
"January 1". A price, meter or charge that was not read is left out. The total used to fill a missing price from a copy
in the app.

**A quiet line in the last ten days.** The least used allowance, when under a tenth of it is used. On the page only;
nothing is sent.

**Guards.** `cancelling-vip-is-two-taps.law`, `a-failed-vip-charge-has-one-way-back.law`,
`the-vip-value-statement-is-real-numbers.law`. Renders: `scripts/render-marketplace/vip-retention-states.mjs`, which
fails when a Cancel VIP or Update Card button is off the first screen.
