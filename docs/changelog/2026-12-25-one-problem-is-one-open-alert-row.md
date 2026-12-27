# One Problem Is One Open Alert Row (2026-12-25)

**What was wrong.** One refused Vercel token stood as 12 firing `ProviderAccountWatchCoverageGap` rows.

**Why.** The event key held the day, so the alert store saw a new event every morning. Eight other
producers here were written the same way.

**What changed.** Each of them sends `payload.problem_key`, the problem without the day. Club Arena
migration `20261225162754` keeps one open row per key: a repeat updates it, a worse severity raises it, a
recovery closes it, and the next failure opens a new row. Until that migration is installed, rows are
written as before. `AGENTS.md` now says how to claim a problem before building its fix.

**What stops it coming back.** `__tests__/one-problem-is-one-open-alert-row.law.test.mjs` fails on a
producer whose firing key holds a day and whose payload names no problem.
