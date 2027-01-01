# VIP Diamonds are restricted (2026-12-31)

Dan: Diamonds bought in a pack pay regular chips on Diamond Spins. Diamonds received in a $1 VIP month or a VIP renewal
are restricted, so they pay promo chips.

It already works that way. Only a settled Diamond purchase writes a `diamond_purchase_lots` row, and that row is what
makes Diamonds pay regular chips. Every VIP Diamond grant is installed from this repository and nothing here held the
rule in place.

`__tests__/vip-diamonds-are-restricted.law.test.mjs` now fails if any of the four grants (the first month, a renewal, the
yearly months in between, the lifetime month) stops being promotional or touches a purchase, and if anything but
`settle_diamond_card_purchase_atomic` gives Diamonds a lot. The shared test run picks it up by name.

A test only. No function, balance or player row changes.
