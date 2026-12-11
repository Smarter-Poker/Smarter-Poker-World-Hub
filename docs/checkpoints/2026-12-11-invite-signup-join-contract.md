# Invite Signup Reaches The Club Join (cross-repo contract)

Lane L3 (signup-chain), Dec 11 2026 notification hardening.

On Dec 3, #3612 made the new signup flow join Kings Club through
`fn_join_club_atomic` without the invite, so the Club Arena database never tied
the join to the inviter. Each repository's tests passed alone.

- `__tests__/fixtures/club-arena-join-contract.json` is byte-identical to Club
  Arena `tests/fixtures/world-hub-club-join-contract.json` (SHA-256
  `aa45f879ce3055eba44ddea5235cce8d41a5357daff856817e59b53e6c269ae2` pinned in
  both tests).
- `__tests__/invite-signup-reaches-the-club-join.law.test.mjs` (CI step "An
  Invite Signup Reaches The Club Join" in Pre-Deploy Safety Checks):
  static scan of every contracted RPC call in pages/, src/, lib/ (exact argument
  names, required arguments, object literals only); the real social signup route
  run against recording clients records `fn_club_invite_claim(p_code=<invite>)`
  and `fn_settle_signup_referral`; email-code signup completion, auth callback,
  pending-invite redirect, invite link landing join path, and the automatic Kings
  Club join (only contracted arguments, run as the player). A mutation of the
  real route with the claim removed (the #3612 shape) is proved to fail.
- Club Arena half: `tests/the-world-hub-join-contract-holds.law.test.ts` pins
  the signatures in its newest migrations and that a no-code join reads the
  recorded claim (Club Arena PR #13170).

Changing a contracted signature means changing both fixtures and both pinned
hashes in the same change set.
