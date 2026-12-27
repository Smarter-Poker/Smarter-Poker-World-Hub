# Micro Tasks catalog, live-check comparison, and webpack memory hardening (2026-12-27)

Payment rules are unchanged: $1 = 100 Diamonds, a single reward of 5,000 or
more waits 7 days, screen-out consolation stays 500 a day, Player Survey pays
1,000 Diamonds. No postback is invented, replayed, or deduped off.

## CHECK 9 went red because production moved before main

At 10:45:58 UTC production recorded `micro_task_streak_day` from migration
`20261227104558`. Main's `src/config/diamondRewards.js` did not list that key
until #4944 merged at 11:04. CHECK 9 compares the live table with that file,
so Live Drift opened issue #4960: production and main disagreed.

The catalog row was installed from the progress-streak change before that
change's config was on main. CHECK 17 required the new
`micro_task_offer_alerts` table before merge, and the same migration inserted
`micro_task_streak_day`, so satisfying CHECK 17 published the catalog row
while main's config still lacked the key. CHECK 9 was right to fail.

`scripts/ci/check-reward-catalog-source.mjs` is the source gate. A new
migration may not declare a catalog row that `diamondRewards.js` in the same
tree does not already match, and a catalog write may not share a file with a
table, column or function CHECK 17 requires before merge. Catalog rows
install only after the matching config is on main. The source step runs even
when the database secret is absent. CHECK 9 is unchanged and still compares
the live table.

## The live-check comparison treated a Node warning as a new problem

`only-new-problems.mjs` compared every stdout and stderr line. CHECK 9 imports
`diamondRewards.js`, and Node prints `MODULE_TYPELESS_PACKAGE_JSON` on stderr
with a process id and an absolute path. Main is checked in a temporary
worktree, so the warning was never the same line. Fraud protection (#4939)
and other open pull requests failed CHECK 9 for a catalog drift they did not
cause. The "added" lines were the warning, not the catalog finding.

Each wrapped live check now writes `CHECK_FINDINGS_JSON` on stdout. The
wrapper compares those findings. stderr is never a finding. `--json` callers
still get parseable JSON: the findings line is omitted in that mode, because
the wrapper never passes `--json`.

## Webpack heap OOM

#4946 moved the Training review ledgers to JSON so webpack would not parse
about 4 MB of object literals. The reader still joined `process.cwd()` to a
variable file name. The two readers now use literal JSON names only, and the
law refuses a dynamic path. That law now runs in the required safety gate;
#4946 left the test in the tree without listing it on the gate.

## Other failures in the same deliveries

- Shared-schema lineage refused a migration until production recorded it.
  That gate is doing its job; the freeze held the install.
- Store-safe (#4942) hit a merge conflict in `aggregate.mjs`, the Vercel
  route budget, and U4.2 before `earn_diamonds_consent` existed. Those were
  resolved on the branch before merge.
- #4940 decoded `import.meta.url` with `fileURLToPath`. #4941 and #4938
  installed the map fallback listener even when the module loaded first.

Pinned by `__tests__/a-change-is-judged-on-what-it-adds.law.test.mjs`,
`__tests__/reward-catalog-source-matches-config.law.test.mjs`, and
`__tests__/the-training-review-ledger-is-not-parsed-by-webpack.law.test.mjs`.
