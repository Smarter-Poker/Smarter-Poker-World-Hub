# Quiet Hours Are On By Default (2026-12-22)

**Measured.** 75 saved preference rows, none with a quiet window. In 14 days,
about 460 pushes were sent between 10 PM and 8 AM Central: 202 bonus
play-through notices to 14 people, 29 rakeback notices to 19.

**Why.** Quiet hours were built as an opt-in in August 2026. The settings
screen, the columns and the gate all worked; nobody had ever opened the switch.
The text-message backup already had a 10 PM to 8 AM Central default and the
push gate did not share it.

**What changed.**
- `push-prefs.js` holds one default for texts and pushes, used only when a
  player never chose hours, in their saved zone or Central.
- The default holds a named list of routine types. Messages, calls, seats,
  tournaments, cash-outs, security and any unclassified type still arrive.
- Rakeback, weekly statements, welcome-back chips and received Diamonds are
  sent once after 8 AM. Everything else stays in the bell without a push.
- Off is stored as 0 to 0. A player's own window is unchanged.

**Two traps avoided.** Held rows are re-claimed every minute, 300 at a time,
oldest first, and nightly rakeback writes about 150 rows for people with no
device, so only a row with a live device is held. Three older suites would have
failed only between 10 PM and 8 AM; they now say quiet hours are off.

Pinned by `__tests__/quiet-hours-are-on-for-everyone.law.test.mjs`. No
migration.

**First night (2026-12-23).** The same bonus notice that rang at 11:47 PM was
held from 12:08 AM, while tournament reminders and blinding-off alerts still
arrived. One nudge got through at 12:17 AM: `kings_club_reload_ready`, a type
nobody had filed under a switch, so Bonuses off did not stop it either. It and
`kings_club_ad_offer_unlocked` are now Bonuses and wait for morning, and the law
fails on any acquisition notice that is under no switch.
