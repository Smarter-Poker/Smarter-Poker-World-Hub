# The Diamond Store sells the VIP the game gives: 500 rabbit hunts, 200 time banks (2026-12-22)

Owner ruling, December 22, 2026: a monthly VIP gets 500 rabbit hunts, 500 throwables and 200 time banks a month (200
uses of 20 seconds). It was 100 rabbit hunts and 120 seconds.

**Why the store was wrong the moment the ruling was made.** The allowances were typed into sentences: three in
`src/data/diamondStoreData.js` (title, description and value of the rabbit hunt and time bank benefits) and one in the
VIP questions of `pages/hub/diamond-store.js`. Club Arena enforces the numbers, and nothing tied these sentences to it.

**Fix.** `src/data/vipMonthlyAllowances.js` is World Hub's one copy of Club Arena's
`public.fn_vip_monthly_allowances()` (Club Arena migration 20261223044912). The benefit rows and the VIP answer read it.
The time bank benefit is now stated in time banks ("200 Free Time Banks Every Month"), not seconds. No layout changed.

**Guard.** `__tests__/vip-monthly-allowances-one-copy.law.test.mjs` (in `npm run test:marketplace`) fails when the copy
leaves the ruling or when any file under `src/` or `pages/` writes an allowance as a number again. It proves it
recognises every sentence the store used to hold.

**Order.** Publish after Club Arena's migration is installed, so the store never promises more than the game gives.
