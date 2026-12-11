# 2026-12-10: Promo Code Claim In One Transaction, And The Second-Factor Proof Epoch

Lane WH-RPC, continuation of the 2026-12-08 security review. World Hub side of
Club Arena PR #13067 (lane CA-DB2).

## Merge Only After

This branch calls database objects that do not exist on production until Club
Arena PR #13067 merges and its migrations install (after the 04:15 America/Chicago
end of the nightly schema freeze, outside minute :50 to :03 UTC):

- `20261210071226_promo_code_redemption_claims_a_use_in_one_transaction`
  (`public.fn_promo_code_claim(text, uuid)`, `public.fn_promo_code_release(uuid, uuid)`,
  service_role only)
- `20261210071256_admin_second_factor_proof_epoch`
  (`public.user_mfa_factors.proof_epoch integer DEFAULT 0`, nullable)

Read both back before merging:

```sql
SELECT version, name FROM supabase_migrations.schema_migrations
 WHERE version IN ('20261210071226', '20261210071256');
SELECT proname FROM pg_proc WHERE proname IN ('fn_promo_code_claim', 'fn_promo_code_release');
SELECT column_name FROM information_schema.columns
 WHERE table_schema = 'public' AND table_name = 'user_mfa_factors' AND column_name = 'proof_epoch';
```

What breaks if this merges first: every promo redemption answers 503 "Promo code
is busy - please retry" (nothing is written or granted), and every second-factor
check that reads the factor row selects a missing column, so admin writes and the
step-up gates refuse with 503. Both fail closed; neither pays or opens anything.

## 1. Promo Redemption (WH-D4 follow-up)

**Cause.** `pages/api/promo/redeem.js` and `redeem-promo-code.js` inserted the
`promo_code_redemptions` row and moved `promo_codes.times_used`
(`claimPromoCodeUse` in `src/lib/promo/promoRedemption.js`) as two separate
requests. A route that stopped between them (timeout, deploy, lost connection)
left a redemption row with no use taken: the unique key then refused that account
the code for ever, and the counter was one short.

**Fix.** Both routes call `fn_promo_code_claim(p_code, p_account_id)` through the
service-role client with the account id verified from the session. One
transaction locks the code row, refuses (`not_found`, `inactive`, `expired`,
`already_redeemed`, `cap_reached`), inserts the row and adds the use. The routes
map each refusal to the answer they gave before. The reward is granted exactly as
before (same amounts, same `grantVipUntil` rule that never shortens a longer
term), then `reward_applied` is written on `redemption_id` (both routes now; only
`redeem.js` did before). A failed grant calls `fn_promo_code_release`, which
refuses once a reward is recorded. `claimPromoCodeUse` / `releasePromoCodeUse` and
the separate INSERT / DELETE are removed. `redeem-promo-code.js` keeps its early
read for the phone gate and its early answers; the claim is the authority, and
the phone gate is re-applied to the reward the claim actually locked.

**Callers traced.** `pages/hub/settings.js` (POST /api/promo/redeem, response
shape unchanged), `src/lib/pendingSignupCodes.mjs` (POST /api/promo/redeem-promo-code;
any 4xx other than 401/408/429 is final, 503 retries: unchanged). No other file
imported the removed helpers.

**What a player notices.** Nothing, except that a redemption interrupted part way
can now be retried instead of answering "already redeemed".

## 2. Second-Factor Proof Epoch (F2.12)

**Cause.** The `mfa_session` / `mfa_trusted_device` tokens were
`<user>.<issuedAt>.<hmac>`: nothing in them could be moved on the server, so a
password change, re-enrolment, a turned-off factor or a factor moved to another
phone left every copy valid for 12 hours / 30 days. `check-trusted.js` also
minted a fresh session from any such trusted device.

**Fix.** The token is now `<user>.<issuedAt>.<epoch>.<hmac of user.issuedAt.epoch>`.
Mint: `challenge.js` and `check-trusted.js` read `proof_epoch` (NULL is 0) and sign
it via `signMfaProofToken` (`src/lib/mfaGate.js`; byte-identical to
`mintMfaProofToken` in `src/lib/adminMfaProof.js`, pinned by a test). Verify: a
three-part token from before the deploy is epoch 0, so existing sessions keep
working until the first raise; a token with a lower epoch than the row is refused.
Raise (`src/lib/mfaProofEpoch.js`, compare-and-set, only goes up):
`mfa/disable.js` (before turning the factor off; 503 if it cannot raise),
`mfa/verify.js` (enrolment; 503 if it cannot raise), `sms/verify-otp.js` (factor
moved to the new number; logged if it cannot raise, the number change already
saved), `auth/password-changed-notice.js` (before the mail limiter; reported as
`proofsRevoked`).

**Which layer checks the epoch.**

| Layer | Checks |
| --- | --- |
| `middleware.ts` (edge) | signature, user bound to the bearer's claimed subject, lifetime, issue time. No epoch: the edge cannot read the database. Unchanged. |
| `src/lib/adminSecondFactor.js` (every admin, debug, emergency, clawbot and operator route) | the above, factor enabled, and the epoch read from `user_mfa_factors` |
| `src/lib/mfaGate.js` `requireMfaIfEnrolled`, `requireMfaEnrolled`, `requireRecentMfa` | the above and the epoch (one service-role read when a cookie verifies) |
| `mfaGate.js` `verifyMfaCookie`, `verifyTrustedDevice` (sync) | signature, user, lifetime; report `epoch`. Used for display in `admin/trivia-operations.js` and by `check-trusted.js`, which compares the epoch itself |

An unreadable factor row refuses with 503 in every Node layer. `requireMfaIfEnrolled`
used to read an unreadable row as "not enrolled" and pass; it now refuses.

**Callers traced.** `requireMfaEnrolled` / `requireRecentMfa` / `requireMfaIfEnrolled`:
venue-integrity, venue-reports, trivia-operations, trivia-pool-curate,
trivia-reports-workbench, users/delete-gdpr, auth/delete-account, sms/verify-otp,
club-arena/approve-cashout, accountClosureProof, venueContributionsServer. Each
passes the service-role client (needed: `proof_epoch` has no browser grant), except
`trivia-reports-workbench.js`, which passed `res` as the client and tested `!mfa`
(always truthy), so its gate could never refuse; fixed to pass the service client
and test `mfa.ok` (its wrapper still required a proof on writes).

**No "sign out everywhere" route exists** in this repository: `sessions/revoke.js`
removes one row from the tracked device list and says the sign-in stays valid. The
password change and turning the factor off are the two server-visible ways to end
proofs everywhere, and both raise the epoch now.

**What a user notices.** After a password change, a factor change or re-enrolment,
other browsers are asked for a fresh text code at the next gated action. Nothing
else.

## Tests

- `__tests__/promo-code-cap-and-vip-date-hold-under-concurrency.test.mjs`: the
  stand-in database implements `fn_promo_code_claim` / `fn_promo_code_release`
  (row lock, one transaction, rollback on a lost connection). New cases: a lost
  connection part way leaves no redemption without its use and the retry pays;
  the grant is recorded on the claim's redemption and can no longer be released;
  expired / inactive / unknown answers; the phone gate writes nothing. Before:
  4 fail (the lost-connection and reward-recorded cases on both routes). After: 23 pass.
- `__tests__/second-factor-proof-epoch-voids-older-proofs.test.mjs` (new, imported
  in `_test-guards-exist.test.mjs`): disable, re-enrolment, password change and
  check-trusted void older proofs; legacy tokens work until the first raise; the
  mint signs the current epoch; unreadable row is 503; edge versus Node layer;
  concurrent raises. Before: 8 of 9 fail. After: 9 pass.
- Updated: `admin-second-factor` (format now carries the epoch),
  `password-change-tells-the-account-address` (+ the raise case),
  `second-factor-phone-change-needs-the-current-factor` (enrolment and rebind raise
  the epoch), `unknown-is-refused-and-identity-comes-from-the-token` (double gains
  `signMfaProofToken`), `helpers/api-route-vm.mjs` (`signCookie` can sign either form).
