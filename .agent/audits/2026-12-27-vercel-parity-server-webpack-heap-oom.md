# 2026-12-27: Vercel Build Parity server webpack heap OOM

Incident: `vercel-parity-server-webpack-heap-oom`

## Evidence

| run | job | result | tree PSS | server worker RSS | notes |
|---|---|---|---|---|---|
| 52055299743 | 160955609285 | fail | 5,467 MB | 5,355 MB | heap OOM, SIGABRT, no `.next/cache` |
| 52057608102 | 160962936807 | pass | 5,630 MB | 5,478 MB | same cold tree, empty-commit rerun |
| 52031352755 | 160882209902 | fail | 6,124 MB | 6,012 MB | compile finished, then PSS/RSS ceiling refused |

Failed job GC (pid 5325): 3,315 MB used of 3,598 MB allocated, then
`Ineffective mark-compacts near heap limit`.

## Cause

Not runner size. Not a missing `NODE_OPTIONS` inheritance. The server
webpack worker compiled ~4 MB of Training review object literals under a
4,096 MB heap cap. See
`docs/changelog/2026-12-27-the-training-review-ledger-is-not-parsed-by-webpack.md`.

## Repair

Runtime JSON ledgers with literal paths, tracing includes, law test,
heap-OOM diagnosis in the parity memory sampler. The first reader used
`process.cwd()` plus a dynamic file name; that made nft glob the repo
and fail `__tests__/api-routes-never-trace-static-pages.law.test.mjs`.

Local cold `npm run build:vercel` after the repair (Node 24.12.0, 4 CPUs):
exit 0, compile peak 5,323 MB PSS / 5,397 MB RSS, largest webpack worker
5,213 MB RSS, no heap OOM. The successful CI rerun of the unrepaired tree
had peaked at 5,630 MB PSS with a 5,478 MB worker.
