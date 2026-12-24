# The server could not read the Earn Diamonds ledger it checks

Found 2026-12-23 in the production Postgres error log. No alert row existed for it.

## What production showed

- 14 refusals, `42501 permission denied for table offerwall_ledger`, 16:58:52Z to 17:00:49Z. The API log
  shows the same 14 requests as HTTP 403 from the World Hub server.
- They match the three queries added by #4675, which went live at 16:43Z: the chargeback check in
  `/api/offerwall/launch`, the completed list in `/api/offerwall/feed`, and the P&L in
  `/api/admin/micro-task-health`.
- Live privileges on `offerwall_ledger`: `postgres` all, `authenticated` SELECT, `service_role` none.
  The sibling tables those routes read all allow it.

## Cause

Migration `20261222180335` removed the server's rights on the ledger because nothing on the server read it.
#4675 added server readers without granting the read, and every reader treated the refusal as "no rows".

## Effect

- The chargeback check counted 0 reversals for every player.
- Completed offers did not appear, and the partner P&L showed zeros.
- Nobody was affected yet: the ledger held one row (`daily_cap`) at 17:10Z, with no credits or reversals.

## Proof

- `__tests__/the-server-reads-the-ledger-it-checks.law.test.mjs`: 5 of 7 cases fail on `4f064d56`; all pass here.
  The other two (a normal launch, and the new module's own alert logic) pass on both.
- PostgreSQL 16, with `20261222180335` applied first: the server's read is refused before this migration and
  answers after it; its insert is still refused. Applying the migration twice is harmless.
