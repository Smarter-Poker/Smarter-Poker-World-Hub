# Trivia settlement repairs, 2026-12-17

The audit record that CLAUDE.md section 10.6 requires for the money changes shipped on 2026-12-17. The reasoning for each fix is in its migration header and in `docs/trivia/ROOT-CAUSE-AND-HARDENING-LEDGER.md` (rows 177 to 186). No `financial_alerts` row was open for any of these, so there was none to resolve.

## Solo runs settled on their recorded answers (row 182, migration 20261217233635, PR #4265)
Fifteen engine-3 solo runs had expired with recorded answers and were never paid. They were settled through the same `trivia_session_settle_solo_v5` chain, using the same idempotent keys as a normal submit and the daily cap of the run's own play day. Nothing was taken back from anyone.

| Player | Run | Result |
|---|---|---|
| 2e8073d8-ada2-4576-a879-02b9532a858e | Survival f9c43e54, 6 of 20 correct | 7 diamonds |
| 2e8073d8-ada2-4576-a879-02b9532a858e | ICM 1fe2dde3 | 0, score row recorded |
| a26be2bd-4a10-4b19-94e4-7e9024659439 | Daily fb9c4fbd, 1 correct, all 10 answered or voided | 10-diamond completion bonus, streak for 2026-11-26, score row |
| 47965354-0e56-43ef-931c-ddaab82af765 | Daily e37162ec, 1 of 6 correct, 5 of 10 completed | streak, score row, no bonus |
| 47965354-0e56-43ef-931c-ddaab82af765 | History 0d54eb5a, 277cc577; MTT 534a9b3a, af0c9435, 7b82b9c0 | 0 each, score rows |
| a379dc08-375e-4bcd-96f7-10e96a8a5c65 | Arcade 66a5478a; Survival 57dc00a7, b97f8f1d; History 6926db04; Pro 3a3f0a53; Rules 2a3e864b | 0 each, score rows |

Totals: 7 reward diamonds and 10 bonus diamonds, plus 2 Daily streaks. No Daily reached 8 correct, so no seat ticket was owed. No horse had an unpaid run. Production read back afterwards: 15 expired runs with answers, carrying 7 reward diamonds.

## PvP and tournament settlement changes (no back-pay owed)
- **Row 177/178** (`20261217224048`): an abandoned match settles on committed answers, and the hourly sweep settles overdue matches. No settled match had used the forfeit path.
- **Row 179** (`20261217224820`): one free entry per verified phone or device. This affects grants from now on; no grant had been used.
- **Row 180** (`20261217230747`): tournament horses answer at their planned instants. Nightly results already settled before the fix stand; across 14 days no horse-versus-human matchup had flipped.
- **Row 181** (`20261217231732`): a summoned seat that never played makes the match a no-contest. A rolled-back rehearsal found 0 settled matches the rule would change.
- **Row 185** (`20261217232326`): a rating failure is recorded. The three unrated matches predate ratings and are deliberately left unrated (see the ledger's decisions section).
