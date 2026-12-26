# A pull request waits for its slowest part (December 25, 2026)

Measured on 60 merged pull requests and 60 production deployments.

| What | Before | Cause | Change | Guard |
|---|---|---|---|---|
| Pull request opened to merged, no failure | 12 to 14 min | Four browser parts ran two unrelated suites one after another (6.5 to 8.6 min) | Each suite has its own part | `the-required-browser-gates-always-report.law` |
| A second run of the browser workflow | about 20 min each (#4793, #4812) | The Trivia PWA test hung to its limit at random, last in a 19 minute job. Chromium holds a new worker in "installed" while the old one has a request in flight; the arcade page always has some | The upgrade starts on a document with no scripts, and a stuck worker names its state in 45 s. Poker Near Me left the Trivia job | `trivia-phase-11-ci-hardening` |
| Vercel production build | median 373 s, 103 s of it build tests | One 46 s test file started near the end, alone (Node starts files alphabetically) | Three files that run beside each other | `the-slowest-training-suite-is-three-files.law` |

## Looked at and left alone

- Running the build tests beside `next build`: the build machine has 8 GB and the
  parity gate allows 6,000 MB. An earlier build was killed for memory.
- Dropping the build tests from the deployment: they ran on the pull request, but
  main can move before it merges, and they are the last check before players.
- The 80 s Vercel spends saving its cache after a build: the next queued build
  starts one second after the site is live, so nobody waits for it.
- A bigger or second Vercel build machine: it costs money.
