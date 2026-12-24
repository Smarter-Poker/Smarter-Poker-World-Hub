# One Answer Decides Every Gate

Date: 2026-12-23. Branch: agent/cw-vip/hub-entitlement (on #4642).

## What Was Wrong

World Hub worked out who is VIP in six places. `checkServerFeatureAccess` read
`profiles.is_vip`; five routes read it again for themselves and knew no pass, so a
24-hour pass opened the screen and the route behind it still answered 403. Nothing
knew the free first week, while the pass purchase refuses a player who is on it.

## What Changed

- `checkServerFeatureAccess` asks `fn_vip_entitlement_report` (Club Arena migration
  `20261223065216`): Lifetime, VIP, the free first week, All-Access. It then looks
  for a pass for the one feature. It no longer reads a VIP column.
- These routes go through it now: `gto/generate-scenario` (levels 4-10),
  `jarvis/bankroll-analysis`, `poker/ai-hand-reader`, `poker/venue-activity`. A pass
  that covers the feature now opens them.
- `diamonds/spend` reads the same answer. Only a membership waives a charge; the
  free week and a pass do not.
- A failed read is 503 Try Again on every gated route, never a 403 paywall.
- The browser hooks report `isTrial` and `trialEndsAt`. The free week opens every
  VIP feature and is never reported as VIP.

## Rollout

There is no fallback to the old reading. The pull request is held until the function
is installed in production; CHECK 26 (phantom RPCs) reads the live database and stays
red until then. A fallback would have been the second copy this change removes.

## What Guards It

`__tests__/one-answer-decides-every-gate.law.test.mjs`: no API route may name a VIP
column unless it is listed with the reason it opens nothing.

## Still Open

- `rewards/progress` and `eggVerifiers` read VIP columns for the daily Diamond cap,
  which `award_diamonds_v2` applies from the same columns. Both move together or
  neither does.
- Features gated only on the screen, with no server refusal behind them, are listed
  in `2026-12-22-the-server-decides-every-gate-and-watching-lives-is-free.md`.
