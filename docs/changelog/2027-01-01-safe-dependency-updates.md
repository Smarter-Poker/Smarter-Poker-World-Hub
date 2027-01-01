# Safe dependency updates, apart from Next

Dependabot's #4477 put 23 small updates and Next 16.5.3 in one pull request. The Next part needs its own build and
memory proof, so the small ones waited with it since it was opened.

This change carries the small ones at the exact versions #4477 chose, each a patch of the version already in use. The
lock file moves only those and what they require. `next`, `@next/env` and `eslint-config-next` stay at 16.5.1 and go in
a pull request of their own.

The lock file also records the vendored `commander-shared` at its real version, 0.1.14; it still said 0.1.3.

The video conversion worker keeps its Supabase client at 2.50.0. `yt-worker-release-safety` pins that version on
purpose: the worker runs on its own server and changes only with a release of its own. #4477 tried to move it.

**Prevention.** Update Next apart from everything else: it is the one package here that we patch
(`scripts/patch-next.js`) and that decides how much memory a build needs.
