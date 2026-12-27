# Why owner Micro Task postback, reconciliation and revenue views were missing

## Postback health

The daily sync already ran a signing canary and catalog anomaly checks (two empty syncs, reversal spike). Those catch a broken parser or a dead catalog. They do not catch a partner that still signs test calls while live postbacks stop, or a player who started a task and was never credited. The canary writes nothing and never reads the ledger. The health page showed last sync, not last postback.

## Monthly reconciliation

Partner profit on `/admin/micro-task-health` is lifetime. A partner statement is monthly. There was no place to enter the partner's reported total, so a mismatch could only be found by exporting rows by hand. The Dec 26 final report recorded that publisher revenue was not reconciled to any provider statement.

## Revenue dashboard

The scorecard is per partner, lifetime, and does not join `offerwall_user_activity` for the offer id. Profit per active player was never computed. The two live Offerwall.GG ledger rows do not carry an offer id in the stored query, which is why the dashboard joins activity by provider and transaction id.

## Repair

Read the live tables. Alert through the existing operational inbox on the existing Micro Task sync schedule. Store partner statements in a new server-only table. Do not change settlement.
