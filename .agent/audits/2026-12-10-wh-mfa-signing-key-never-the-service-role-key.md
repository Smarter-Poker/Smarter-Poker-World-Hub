# Second-Factor Proofs Are Never Signed With The Service-Role Key

Date: 2026-12-10

## Before

Four places chose the key that signs admin second-factor proof cookies, each with its own copy of the same order: `MFA_SESSION_SECRET`, then `SUPABASE_JWT_SECRET`, then `SUPABASE_SERVICE_ROLE_KEY`. Those places were the two mints (`pages/api/auth/mfa/challenge.js`, `check-trusted.js`), the Node gate (`src/lib/mfaGate.js`) and the edge verifier (`middleware.ts` through `src/lib/adminMfaProof.js`).

The service-role key is a database credential. The fallback had been held back because removing it while a mint still signed with it would lock every admin out.

## What Production Uses

Read from Vercel on 2026-12-10, names only, no values: `SUPABASE_JWT_SECRET` is set on hub-vanguard and `MFA_SESSION_SECRET` is not. So production signs with the JWT secret and never reached the service-role key. Removing that fallback changes no live proof and signs no admin out.

## Change

- `resolveMfaSigningSecret` in `src/lib/adminMfaProof.js` offers only `MFA_SESSION_SECRET`, then `SUPABASE_JWT_SECRET`. With neither set it returns null, which every caller treats as a refusal.
- The two mints, the Node gate and the edge verifier now all call that one resolver. No private copy of the order is left.
- `__tests__/admin-second-factor.test.mjs` pins three things: a service-role key alone resolves to nothing, every site calls the resolver, and no site offers the service-role key.

## Left

Two other signers still fall back to the service-role key as an HMAC key, because their dedicated secrets are not set in production:
- `src/lib/signupReferralBinding.js` (`SIGNUP_REFERRAL_SIGNING_SECRET`)
- `src/lib/academy/readerCheckpoint.server.mjs` (`TRAINING_RECEIPT_SECRET`)

This is key reuse, not exposure: an HMAC does not reveal its key. Changing the key needs a new secret value set at the provider, and it would void signatures already issued.
