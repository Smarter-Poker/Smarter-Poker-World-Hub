# 2026-12-31 - A Room With No Dates Posted Shows Its Usual Weekly Tournaments

99 rooms were marked as running tournaments and showed none. Checked one by one:
the collector was right. PokerAtlas calendars are posted a month at a time, and on
December 30 many rooms had not posted January. The page only said a schedule was
not published, although we had recorded what the room ran every week of December.

A room page with no confirmed date ahead now has a Usual Weekly Tournaments
section: "Usually Tuesdays, 7:00 PM", under "No Date Is Confirmed Yet. Call To
Confirm Before You Go."

Two sources only: the room's own published calendar on at least three of the last
five weeks (same weekday and time, most recently within 14 days), or a weekly
schedule on the room's own website read within 90 days
(`venue_tournament_schedules`). A name or price that changed week to week is left
out rather than guessed.

It is a separate field and a separate section. It never enters dated lists,
counts, calendars, alerts or reminders, and disappears when a date is posted, the
room is marked temporarily closed, or the read fails. Pinned by
`__tests__/pnm-usual-weekly-tournaments.law.test.mjs`.
