# Home Games Staff Playbook

What to do when something about Home Games goes wrong in production. Written
2026-12-18. Every page path below is on https://smarter.poker; every alert
named here is real and shipped unless it says **Pending**.

## Where To Look First

| Place | What it shows |
| --- | --- |
| `/hub/admin/home-game-operations` | Staff only. Totals, the player journey, open support reports, delivery figures, Safety And Age Review, and the Feature Switches section. |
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
| `new_groups` | New groups are being created for spam or abuse. | Create Group answers that New Groups is paused. Existing groups and games carry on. |
| `joins` | Join requests are being abused, or a safety problem means growth must stop. | Join answers that Join Requests is paused. Members, seats and scheduled games carry on. |
| `saved_search_alerts` | Saved search alerts announce the wrong games, repeat, or arrive in a burst. | No new alert is created or pushed. Players can still save, open and remove searches; the Saved Searches panel says alerts are paused, and a player can still turn their own alert off. Matches found while paused are announced after Resume. |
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

## Safety Reports And Age Flags (`home-games-safety`)

Every safety report, age flag, listing or host report and help request also
arrives in the owner's Messenger **Report A Bug** chat with a phone push
(critical for an emergency or an unsafe player, high for age, safety and
harassment). The chat is the notice; the page is where it is answered.

Both wait on `/hub/admin/home-game-operations`, in **Safety And Age Review** at
the top. They are the only named items on that page. If the section says it is
unavailable, refresh; never read that as "nothing is waiting".

| Item | Alert | What to do |
| --- | --- | --- |
| A player pressed Report A Problem on game night. | `HomeGameSafetyAlert` (critical) | Read it now; emergencies are listed first. Contact the player through their profile. If anyone may be in danger tell them to call 911: staff do not handle emergencies. If the host is the problem, pause the group from its listing report. **Mark Handled** only after following up; it closes the alert. |
| A host flagged a possible underage player. | `HomeGameAgeFlag` (warning) | The account cannot join any new Home Game until you answer (AGE_REVIEW_PENDING), so answer the same day. Open the profile and read the host's note. **Clear Player** lifts the hold at once. **Confirm Underage** refuses the account in every Home Game (UNDERAGE_ACCOUNT). Both record your account and the time. Never tell the player which host flagged them. |

Nothing here expires or clears itself.

## Refusals Players See

Every Home Games database refusal is answered as a 4xx with words, never
"Internal Server Error" (Commander `homeGamesDbError.js`, World Hub
`dbRefusal.mjs`). A player who reports "Internal Server Error" on a Home Games
page has found a real server fault: get the time and page, and find it in the
Vercel runtime logs.
