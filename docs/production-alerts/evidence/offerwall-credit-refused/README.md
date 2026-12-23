# Earn Diamonds rewards were refused by the diamond guard

Read from production on 2026-12-23, 02:08 to 02:10 UTC.

| What | Result |
|---|---|
| Postgres errors `DR6 ... (writer fn_offerwall_settle, delta 10)`, last 24 h | 4: 01:26, 01:30, 01:40 and 02:00 UTC |
| `POST /rest/v1/rpc/fn_offerwall_settle`, last 24 h | 4 answered 500, 1 answered 200 |
| `offerwall_ledger` | 1 row, `daily_cap`, 0 Diamonds (the one 200) |
| `diamond_transactions` with an offer wall type | 0 rows, ever |
| `ca_diamond_rule_modes` for DR6 | `refuse` since 2026-09-15 |
| `operational_alert_events` for this fault | 0 rows |

The settlement function shipped on 2026-12-22, so it never paid a player account.

The refused calls rolled back, so the database does not say which player or
transaction they were for. Their spacing looks like one provider retrying one
transaction; that is an inference.

## Test

`__tests__/offerwall-settle-postgres.test.mjs` runs production's own guard and
settlement function (the md5 of each installed body is checked) in PostgreSQL.
The installed function fails with the production error. After the migration the
same transaction pays 10 once, a duplicate pays nothing, the daily cap holds,
and screen-out and reversal both work, with a journal row for every change.
Run locally on PostgreSQL 16; CI uses 17.

## Not tested

A live postback. The journal's other triggers (classifier, register, daily
caps) were read, not run. The engine for these rewards is `other`, which has no
cap, and three installed functions already journal before the balance.
