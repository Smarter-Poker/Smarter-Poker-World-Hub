# VIP Is Bought With Money Only (2026-12-22)

Ruling (Dan): VIP is $1 for the first month, then $20 a month, and VIP is only
ever bought. Diamonds do not buy VIP, for yourself or as a gift.

A production audit on 2026-12-22 found Diamonds still bought VIP: on the store
page, through `/api/store/purchase-vip-with-diamonds`, as the payment method
of a VIP gift, and in the Club Arena Marketplace. One membership was sold this
way (2026-11-02, 2,000 Diamonds); that member keeps it.

## Changed

- `/api/store/purchase-vip-with-diamonds` answers 410 and reads nothing.
- The store page has no Diamond payment for VIP. The button, review dialog,
  request, recovery state and helpers are deleted.
- No plan is `diamondCheckoutReady`, in the data file or the Club Arena catalog.
- A VIP gift is paid by card; a Diamond-paid gift is refused with 410 before
  the database.
- The compare page, product structured data, markdown tool and five help
  knowledge sources no longer offer or price VIP in Diamonds.
- The deployment verifier expects the 410 and Diamond-off plans.

## Why it broke

The terms were given Diamond prices on 2026-09-05. The 2026-12-18 "VIP Is Only
Ever Bought" work removed free grants but counted a Diamond debit as a
purchase and allowlisted the Diamond route in its own law.

## Guard

`__tests__/vip-is-only-ever-bought.law.test.mjs`, section 2 (no Diamond-for-VIP
function may be named) and new section 7. Database side: Club Arena migration
`20261223045248`. Full record:
`.agent/audits/2026-12-22-vip-is-bought-with-money-only.md`.

## Release order

Merge after the Club Arena client that accepts either catalog value is
published; a tab on the previous Club Arena bundle rejects a catalog whose VIP
plans are not Diamond-ready.
