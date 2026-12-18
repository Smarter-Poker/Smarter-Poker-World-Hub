# Home Games Staff Playbook

What to do when something about Home Games goes wrong in production. Written
2026-12-18. Every page path below is on https://smarter.poker; every alert
named here is real and shipped unless it says **Pending**.

## Where To Look First

| Place | What it shows |
| --- | --- |
| `/hub/admin/home-game-operations` | Staff only. Totals, the player journey, open support reports, delivery figures, and (once World Hub #4280 is live) the Feature Switches section. |
| Production Alerts (`operational_alert_events`, source `home-games-ops`) | The four database checks below. Raised and resolved by `hg_ops_watch` every five minutes; routed to the internal alert inbox by the existing dispatcher, never to the owner. |
| GitHub issues labelled `home-games-live` (World Hub) | The signed-in live check failed, or has not passed in 30 hours. |
| GitHub issues labelled `home-games-live-check` (Commander) | A Commander release could not start the live check. |

## Alerts From The Database (`home-games-ops`)

| Alert | Fires when | First steps | Who to tell |
| --- | --- | --- | --- |
| `HomeGamesSeatClaimFailures` | 15 or more seat claims refused, or 3 or more internal errors, in the current and previous hour. | Open `/hub/admin/home-game-operations`, read the claim failure figures. Internal errors are a code fault: find the route in Vercel runtime logs (`/api/home-games/seats/claim`). Many refusals in one group is usually one host's table setup. | Engineering if internal errors; the host (Message from the group page) if it is their setup. |
| `HomeGamesPushFailureRate` | 25% or more of at least 20 Home Games pushes failed in the last hour. | Check the push provider status. If pushes are failing everywhere, urgent alerts still reach players by email (the fallback). If the email fallback itself misbehaves, pause `alert_email_fallback`. | Engineering. |
| `HomeGamesStuckGame` | A game is in progress 18 hours past its start, or still scheduled 6 hours past its start. | Open the group from the evidence's game id and ask the host to end or cancel it. Stuck games keep arrival details visible longer than intended. | The host. |
| `HomeGamesProbe` | The watch's own test signal. It never fires in production. | None. | None. |

## Feature Switches

On `/hub/admin/home-game-operations`, Feature Switches section. **Pause** asks
for a reason (required, recorded with your account and the time); **Resume**
turns it back on. A switch only pauses its own feature; nothing else changes,
and a missing switch reads as on.

| Switch | Pause it when | What players see while paused |
| --- | --- | --- |
| `fill_my_game` | Fill My Game sends wrong or repeated invitations. | Hosts can preview but not send; a send answers FEATURE_PAUSED ("This Feature Is Paused For A Moment..."). |
| `open_seats_nearby` | The nearby open seats list shows wrong, private or stale games. | The list is hidden. |
| `stream_the_room` | Room cameras misbehave (wrong room, privacy, cost). | No new pairing or publishing; a stream already running can still be stopped. |
| `alert_email_fallback` | Urgent alert emails go wrong (wrong text, repeats, bounces). | Urgent alerts stay in the app and on push; nothing is queued, and on resume only alerts from the last two hours are considered. |

After pausing: open an engineering task with the reason, tell affected hosts if
they will notice (group Message), and resume only after a fix is verified.

## The Signed-In Live Check

World Hub `.github/workflows/home-games-live-check.yml` plays one game night as
`home-games-host@probe.smarter.poker` and `home-games-player@probe.smarter.poker`
in the private group "Home Games QA Table": schedule tomorrow, claim Seat 5,
read both boards, the player's Seat Reserved alert, Stream The Room access,
withdraw, cancel. It runs after every World Hub and Commander Production
deployment and daily at 19:23 UTC.

- **Issue says a step failed:** the step names the broken journey (for
  example `player claims Seat 5: claim returned 403`). Reproduce as a new
  account on the live site; treat it as a production defect.
- **Issue says fixture-missing:** dispatch the workflow with `identity_setup`
  checked. It recreates only what is missing.
- **Issue says it has not passed in 30 hours:** the check stopped running or
  keeps failing. Open the latest run from the issue.
- Never sign in as the fixtures by hand, never give them a password, and never
  add them to a real group.

## Safety Alerts And Age Flags (**Pending**, database lane, round three)

When the database lane ships the safety report and the host's "this person
looked underage" flag:
- A safety report goes to staff at once, not to the normal report queue. Read
  it, contact the reporter, and if anyone may be in danger tell them to call
  911; staff do not handle emergencies.
- An age flag holds the account back from joining other groups
  (AGE_REVIEW_PENDING) until staff review it. Review the profile and the
  host's note; clear or keep the hold, and record why.
This section is completed with exact page paths when those screens ship.

## Refusals Players See

Every Home Games database refusal is answered as a 4xx with words, never
"Internal Server Error" (Commander `homeGamesDbError.js`, World Hub
`dbRefusal.mjs`). A player who reports "Internal Server Error" on a Home Games
page has found a real server fault: get the time and page, and find it in the
Vercel runtime logs.
