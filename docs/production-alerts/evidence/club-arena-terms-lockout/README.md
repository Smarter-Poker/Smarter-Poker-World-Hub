# Nobody could accept the Club Arena terms for forty minutes, and no alert fired

Found 2026-12-23 11:12 UTC while reading client errors for `CspViolationSpike` 463152. No alert row existed.

## Measured (PokerIQ-Production and production builds, read-only)

- Last acceptance of the old revision: 10:17:45. Normally about nine people accept each hour.
- Club Arena migration `20261223083904` moved `fn_ca_accept_terms_revision` to `2026-12-23-18f2aacce0a36ac0`, the only
  revision it accepts. The published page still sent `2026-11-16-87a8e57589a09136`.
- Refusals in `client_error_events`: from 10:20:39, three signed-in players, none of whom had accepted by 11:14.
- The page that sends the new revision (`937cb551f`) was published at 10:58:28. Nine people had accepted by 11:16.
- The same message had not been recorded before that day (the table goes back to December 9).

## What this change does

It adds detection only. `evaluateSilentFunnelHealth` raises `club_arena_terms_refused` (critical, source
`worldhub.signup-funnel-health`, with `target_task_id`) when two or more players are refused within two hours. A replay
of the December 23 window counts three.

The cause is fixed by a Club Arena migration that accepts the current revision and the one before it. That patch is on
the Production Alerts board as `club-arena-terms-lockout`.
