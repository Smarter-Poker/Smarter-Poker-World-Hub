# World Hub order has its own machine

After the browser parts were split on December 25, the slowest one a pull
request waited for was "World Hub order, one-frame rule and canaries": 323 to
519 seconds over ten runs, against about 300 for the next required part.

**Why.** World Hub order alone takes 170 to 230 seconds. Trivia conversion, the
zero-error canary, first sign-in (57 to 106 seconds) and Meta sign-in ran behind
it on the same machine, each added there because the server was already up.

**Change.** Those four run as "Browser: first sign-in order, canaries and Meta
sign-in". The 32 gate commands are the same before and after. Both parts are
required. Pinned in `the-required-browser-gates-always-report.law.test.mjs`.
