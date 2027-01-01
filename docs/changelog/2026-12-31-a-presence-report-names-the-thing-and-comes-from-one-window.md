# A presence report names the thing, says idle, and comes from one window

Follow-up, the same day, to `2026-12-31-the-hub-says-which-page-a-member-is-on.md`
(PR #5376), for Club Arena Player Management's "Currently Viewing" strip.

## What changed

- **Finer labels.** `hubLocation(pathname)` in `src/lib/presenceLocation.mjs`
  now returns `{ area, page, detail }`. The detail is the kind of thing inside
  the page ("1v1 Match", "ICM Calculator", "Reels", "Waitlist"), read from a
  fixed table (`DETAILS`) keyed by real static routes under `pages/hub`. A
  dynamic segment (a user name, a post id, a venue id, a slug) is never a key
  and never part of a label. `/hub/training/academy` now reads as Poker
  Academy, not Training.
- **Idle.** The hook tracks the last pointer, key, touch, wheel or scroll
  input (passive listeners, removed on cleanup, read at most once a second)
  and reports `p_idle = true` after three minutes without any
  (`isIdle`, `IDLE_AFTER_MS`). Going idle and coming back each count as a
  change and are said within about fifteen seconds and at once.
- **One window reports.** `localStorage` key `sp-presence-location-focus`
  holds `{ id, at }` for the window the person last focused or touched. A
  window reports only when the id is its own or the record is more than five
  minutes old (`windowMayReport`, `FOCUS_STALE_MS`). Club Arena uses the same
  key with the same meaning, since both are served from smarter.poker. The
  reporting window refreshes its claim while it is visible and gives it up
  (`at: 0`) when it is hidden.
- **Works against either writer.** `createLocationSender` sends `p_detail`
  and `p_idle` only when they say something. If the database answers
  PostgREST `PGRST202` (the five-argument function is not installed yet) it
  retries once with the area and page alone and keeps to that short form for
  the session.

## Why the first version could flip between two windows

The first version had one rule about windows: a hidden document does not
report. Every VISIBLE window reported, each on its own two-minute resend
timer and on its own route changes, and the database keeps one row per
person, last writer wins. With the Hub in one window and a table in another,
side by side, both were visible, so the strip showed whichever window had
reported last and changed back at the other window's next resend. Nothing
told a window that the person was looking at a different one. The focus
record is that missing fact, shared between both apps.

It also had no notion of the person having walked away: a visible window kept
saying the same page for as long as it stayed open.

## Proof

`__tests__/presence-location.test.mjs` (labels, idle with an injected clock,
the focus rule, the short-form retry) and
`__tests__/a-presence-report-says-only-a-fixed-label.law.test.mjs` (the rules
are never a static import of `pages/_app.js`; every table entry is a real
static route and an accepted label; no label carries a dynamic segment;
nothing is sent with Active Status off; the short-form fallback exists).

Not proven here: the five-argument function is installed by a separate Club
Arena pull request and was not live when this was written, so the extended
call was exercised against a double, not production.
