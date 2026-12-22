# 459468: "26 questions await review; no review recorded in 48 h" was a false alarm

Read from production on 2026-12-22, between 23:10 and 23:18 UTC. Read-only; nothing was installed or probed.

| time (UTC) | fact | source |
| --- | --- | --- |
| 12-17 05:05 | last review before the alarm | `trivia_question_reviews` |
| 12-19 15:30 | health run: `review_queue` 0 | `trivia_question_health_runs` |
| 12-19 15:36 | `20261219153611` widens the queue | `schema_migrations` |
| 12-19 16:30 | health run: `review_queue` 26, alarm raised | `trivia_question_health_runs` |
| 12-20 05:06 | 25 verified and 1 failed by the model reviewer | `trivia_question_reviews` |
| 12-20 05:30 | queue 0, alarm resolved (row 460115) | `trivia_question_health_runs` |

The questions waited under 14 hours. The alarm measured the 59 hours since the last review.

Replaying all 676 recorded health runs (since 2026-10-01): the old rule is true in 13, all in this episode, and
the new rule in none.

The migration pins the live definition (`md5(pg_get_functiondef(...)) = c7410aac2cd4026f562dd5b0f10ce330`) and the
replaced condition occurs in it exactly once; both were read from production.

Test: `__tests__/trivia-review-queue-alarm-postgres.test.mjs` runs the real migration on PostgreSQL over a stand-in
function carrying the live condition word for word. It passes with the fix and fails ("questions that just arrived
are reported as stalled") when the condition is left unchanged. Run locally on PostgreSQL 16; CI uses 17.

Install order (World Hub installs before it records): install `20261222231548`, read it back from
`supabase_migrations.schema_migrations`, add it to `supabase/history/installed-after-baseline.json`, then merge.
`shared-schema-lineage` stays red until that entry exists. The alert lane never installs migrations.
