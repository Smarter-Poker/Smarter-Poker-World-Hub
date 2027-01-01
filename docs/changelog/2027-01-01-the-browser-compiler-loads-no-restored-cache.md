# The browser compiler loads no restored cache

Production deployment `dpl_E1fqGmfg7jfj6Waf4mhhTxYX5zv2` (commit `1775148b`, a colour change) was killed at the 8 GB
limit of Vercel's build machine on January 1 at 07:09Z (alert 467051). The next deployment built and went live at
07:15Z. Players kept the previous version throughout.

**Why the pull request passed.** The Vercel Build Parity check warms its build from a cache the same pull request wrote,
and compresses it. Vercel restores an uncompressed cache written by another deployment. The browser compiler was
the process killed.

**Change.** The production browser compiler no longer reads or writes webpack's disk cache. The Node compiler already
worked this way. The parity check now also limits the compile phase to 5,200 MB.

| main `1775148b`, warm from `ed7b3e94` | compile peak PSS | browser worker RSS | whole-build peak PSS | time |
|---|---|---|---|---|
| as it was (run 53105433365) | 5,281 MB | 5,146 MB | 5,444 MB | 373 s |
| no browser cache (run 53105454597) | 4,525 MB | 4,360 MB | 5,609 MB | 335 s |
| 16 modules at once, cache kept (run 53105452898) | 5,339 MB | 5,195 MB | 5,495 MB | 435 s |

One pair of runs. The five compile peaks measured with the cache in use, or writing it, were 5,212 to 5,343 MB.

**Not proved.** GitHub's runner has 16 GB and did not reproduce the kill: the same build peaked at 5.4 GB there. So the
extra memory on Vercel is not measured, only the part this removes. The whole-build peak is now in static generation and
did not fall.
