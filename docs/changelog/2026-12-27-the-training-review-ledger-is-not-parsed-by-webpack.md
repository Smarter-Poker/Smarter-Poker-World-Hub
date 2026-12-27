# 2026-12-27: the Training review ledger is not parsed by webpack

## What broke

`Vercel Build Parity (webpack)` on PR #4926, job 160955609285, died during
`Creating an optimized production build`:

```
FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory
Next.js webpack worker (server) exited with code: null and signal: SIGABRT
```

An empty-commit rerun of the same tree passed. The job was not skipped,
retried as a policy, or marked optional.

## Why it broke

The GitHub `ubuntu-24.04` runner has 16 GB. The failed job's process tree
peaked at 5,467 MB PSS, under the 6,000 MB ceiling, so the runner was not
out of RAM. This was a V8 heap abort, not a container SIGKILL.

`build:vercel` sets `NODE_OPTIONS=--max-old-space-size=4096`. Next.js
webpack workers inherit that flag. Node 24's default heap on a 16 GB
machine is about 2.2 GB; the dying worker's heap was 3,315 MB used of
3,598 MB allocated, so the 4,096 MB cap was in force and nearly full.

The server compilation graph includes every Training API that imports
`questionReviewGate.mjs`. That gate statically imported
`approvedQuestionReviews.mjs` (1.3 MB of object literals), which imported
`catalogExerciseReviews.mjs` (2.8 MB). Webpack parsed about 4 MB of nested
review records into the server AST. Cold cache (the failed job restored no
`.next/cache`) plus GC fragmentation made the abort intermittent: the
successful rerun of the same cold tree peaked at 5,630 MB PSS.

Raising `--max-old-space-size` is not the fix. The law keeps the cap at
4,096 MB because Vercel Standard is 8 GB, and a larger heap lets V8 defer
collection until the container kills the build.

## The fix

The ledgers now live in `approvedQuestionReviews.json` and
`catalogExerciseReviews.json`. The `.mjs` files are thin runtime readers.
Webpack never walks the review AST. The reader uses literal JSON names:
`import.meta.url` for the source tree, then `process.cwd()` plus the same
literal after webpack bundles the module. A first draft joined
`process.cwd()` to a dynamic file name; `@vercel/nft` treated that as a
repo-wide glob, traced non-API pages, and the required static-page trace
law OOMed. `pages/api/training/**` still traces the two JSON files into
each Training function.

## Hardening

- `__tests__/the-training-review-ledger-is-not-parsed-by-webpack.law.test.mjs`
  refuses a loader that grows back into a ledger, checks the JSON still
  loads 2,400 catalog reviews and 3,297 combined reviews, and pins the
  tracing includes.
- `scripts/ci/measure-build-memory.py` names a heap OOM in the build log
  and refuses the job with the cause, even when tree PSS stayed under the
  ceiling.
