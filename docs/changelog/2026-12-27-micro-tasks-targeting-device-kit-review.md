# Micro Tasks country targeting, real-device kit, and app review pages (2026-12-27)

Payment rules are unchanged: $1 = 100 Diamonds, a single reward of 5,000 or
more waits 7 days, screen-out consolation stays 500 a day, Player Survey pays
1,000 Diamonds. No postback is invented, replayed, or deduped off.

## Country and device targeting

The feed used to treat an unknown country as the United States catalog, and
device lists only ranked or labelled a task. A player could be shown a task
they could not finish.

`src/lib/offerwall/playerTargeting.mjs` is now the one rule. Feed, launch,
start, and activity ask it. A stated country or device the player cannot use
is hidden. In app-store-safe mode, unknown country or device hides every
partner offer.

## Real-device test kit

The designated account is `micro-tasks-device@probe.smarter.poker`. The
checklist is on Earn Diamonds for that account and on
`/admin/micro-task-device-test`. Evidence is stored in
`micro_task_device_test_evidence`. Certification stays off until a real phone
records one no-spend game and one survey. Simulated rows never certify.

The account is created only by `scripts/ci/micro-task-device-qa-identity.mjs`
with the service credential. This delivery did not create the Auth user,
because that credential is not in this environment.

## App review pages

`/privacy` (via the shared Privacy section), `/diamonds`, `/diamonds-terms`,
and `/offerwall-disclosure` are the reviewer pages. Screenshot steps are in
`docs/app-store/SCREENSHOTS.md`.

## Why earlier tests failed while this was built

Feed fixtures used User-Agent `test` or empty headers. Device targeting then
hid iOS-only fixture offers, which was the new rule working. Fixtures now
send a real phone or desktop User-Agent and a country, matching production.

`taskStanding` now closes a stated country list when the player country is
unknown. Tests that asked standing with no country now pass `US`.

The Title Case gate read `3.2.2(x)` as the word `x` and wanted `X`. The
disclosure page writes `3.2.2`.

Shared-schema lineage refused the pull request because the evidence
migration was installed in production and not recorded in
`supabase/history/installed-after-baseline.json`. CHECK 17 only asks that
the table exists. Lineage also requires the installed version, name, and
file hash. The history entry was added only after
`SELECT version, name FROM supabase_migrations.schema_migrations WHERE version = '20261227173917'`
returned that row. The kit law now refuses a tree that ships the migration
without that record.

The description-length law only scans pages the sitemap offers. Adding
`/diamonds`, `/diamonds-terms`, and `/offerwall-disclosure` to the sitemap
made three short descriptions fail. `/diamonds-terms` already shipped 82
characters while it was absent from the sitemap. The three descriptions
now meet the 110-character floor, and the review-page law refuses a
shorter one.

`/hub/personal-assistant` was already at 850KB of first-party JS. The app
shell preloads the Earn Diamonds feed on every page, and that preload
imported `FEED_PATH` from `unifiedEarnFeed.mjs`, so every page downloaded
the task-list helpers. After offer intelligence added fields to that
module, the route measured 851KB and the mobile budget failed. The
preload now imports the address from `feedPath.mjs` only.
