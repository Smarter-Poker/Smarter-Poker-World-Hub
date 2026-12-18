# A Paid Yearly VIP Renewal Pays Its Promo Chips

Date: 2026-12-18.

The store and its FAQ promise 500 Diamonds and 20 Promo Chips on every paid
Monthly And Yearly renewal. `vipPromoAwardFor` returned nothing for a yearly
subscription, so a yearly renewal would have paid no chips while the renewal
notice said it had. No yearly subscription existed, so nobody was shorted.

A paid yearly renewal now earns the same `fn_sp_vip_renewal_promo_award`. The
$1 signup reward stays monthly only. The law test reads the store's own promise,
so the promise and the payout cannot drift apart again.
