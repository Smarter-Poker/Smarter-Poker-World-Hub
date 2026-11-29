# 2026-11-29 - Nightly Trivia Nov 28: no-show made whole

**Case.** The 2026-11-28 public nightly (`22b0aacf-9e2d-4b54-92dc-996b0f12d648`) had one human
entrant, participant `47965354-0e56-43ef-931c-ddaab82af765` (KingFish). They paid the
10-diamond entry from their wallet. Their Round 1 seat is `no_show`; final rank 256, payout 0.
All eight paid places went to house-funded horses, so every prize returned to `treasury:trivia`.

**Cause.** Round 1 never opened on the player's screen. The tournament page required a manual
tap to open a round and did not reliably offer it. Fixed 2026-11-29: rounds now open
automatically (PR #3420), and from tonight entrants get a push at 7:57 PM CT and a push when
each of their rounds opens (PR #3423).

**Decision (CLAUDE.md 10.6).** The no-show was the platform's fault, so the player gets the full
10 back, rake included. The outcome is read from `trivia_tournament_entrants` and
`trivia_tournament_seats`; nobody is paid twice (one idempotency key through
`trivia_ledger_repair`); nothing is taken from anyone; the call was proven in a rolled-back
transaction first; the migration asserts the case before posting.

**Record.**
- Migration `20261129214340_trivia_nightly_nov28_noshow_make_whole` (installed 21:43 UTC).
- Journal `repair`, key `trivia_nightly_noshow_make_whole_22b0aacf..._47965354...`: wallet +10
  (`tournament_entry_refund`), `treasury:trivia` -10 (100,000 to 99,990).
- No open `financial_alerts` row referenced this event.
- Settled settlement `052830d2-6bf5-4326-a8cf-ab62e886fa05` and the entrant rows are unchanged.
