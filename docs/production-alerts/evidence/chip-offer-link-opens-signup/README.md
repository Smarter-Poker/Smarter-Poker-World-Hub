# The 25-chip offer sent existing members to Create Account (alert 463133)

Read from production on 2026-12-23, about 10:10 UTC. Totals only.

| Measure | Count |
|---|---|
| Offers ever made (since 2026-12-15) | 29 |
| Emailed / texted | 28 / 1 |
| Offers claimed, or refused with an error | 0 / 0 |
| Offered players who joined any club | 0 |
| Offered players who signed in, or whose saved session refreshed, after the offer | 0 |

- The chip payment never failed: no offered player joined, so it was never tried.
- Every offer goes to a player who already has an account and no club. The link in the email, text, reminder and app
  notice was `/i/ZG9YGMZ`, which sends anyone signed out to Create Account.
- Not proven: how many opened the email. We do not record opens or clicks for this message, so this fix removes a
  definite wrong turn but may not be the only reason nobody claimed.

## Test

`__tests__/signup-referral-binding.test.mjs`, "the chip offer a member receives opens Sign In": takes the link out of
the real email and text and follows it through the real invite page. On `34f13225` it lands on `/auth/signup`; with the
fix it lands on `/auth/login` with the club kept. An ordinary shared link still opens Create Account.
