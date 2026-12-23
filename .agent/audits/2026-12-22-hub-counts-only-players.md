# The Hub Counts Only Players (2026-12-22)

**Measured.** From December 20 to 22 about 850 throwaway accounts were created
against about 95 real people. They come from Club Arena's own checks:
`PostDeploy...` (`scripts/ci/production-e2e-account.mjs`) and `crest_cert_...`
(`scripts/ci/certify-club-create.mjs`). They open the Hub, take the tour and are
deleted minutes later.

**Why it mattered.** Hub taps are anonymous by design, so nothing downstream
could tell a check from a player. "Most opened", "finished the tour" and the
Monday digest mostly described our own automation.

**The fix is where the tap is counted.** The browser does not count when it is
automated (`navigator.webdriver`) or signed in with an address that
`smarter_private.sp_real_humans` already excludes, team accounts included. The
server still never learns whose tap it was. The tour page carries the same rule
and a test keeps the two lists equal. Reports read from December 24, the first
day that is clean from start to end; the earlier rows cannot be separated.

**New.** `/admin/hub-navigation` shows real new players: joined, saw the tour,
in a club, played a hand, came back another day
(`public.hub_new_player_progress`, migration 20261223030616, totals only,
service role only). "Came back" uses the last day a player was seen, so it means
any later day, not exactly the next one.

Pinned by `__tests__/hub-learns-where-players-stop.test.mjs`.
