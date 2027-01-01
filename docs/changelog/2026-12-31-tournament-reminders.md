# 2026-12-31 - A Player Can Be Reminded Before Late Registration Closes

Every dated tournament on Daily Tournaments, the lobby tab and a room's page has
a Remind Me button. The reminder goes out 30 minutes before late registration
closes when the room states a clock time, otherwise 60 minutes before the start.
It uses the room's own clock, shows in Notifications, and is pushed to devices
that have push turned on.

## What Was Wrong

- The first reminder feature never worked. `user_pwa_alerts.tournament_id` is a
  bigint and tournaments are keyed by uuid, so no reminder could name a
  tournament. No page wrote to it, its sender was on no schedule, and it read
  every start as Eastern time.
- The countdown could not read "Until 4:10 PM". The collector now stores cut-offs
  in that form, so cards showed the text and never counted down.

## Why It Cannot Come Back

- One rule, two implementations, the same cases: `tournamentReminderPlan` (button
  and API) and `smarter_private.pnm_tournament_reminder_due` (sender) are held to
  identical answers by `__tests__/pnm-tournament-reminders.law.test.mjs` and
  `__tests__/pnm-tournament-reminders-postgres.test.mjs`.
- `tournament_id` is a uuid with a foreign key to the tournament.
- The sender runs inside the existing one-minute `pnm-tournament-digests` job, so
  there is no second schedule to forget.
- A reminder that could not be sent (muted, too late, unlisted room) is refused
  when it is asked for. A reminder request never reaches the branch that deletes
  a player's alert preferences.
